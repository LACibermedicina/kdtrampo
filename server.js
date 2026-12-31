// KD.trampo — servidor sem dependências (Node 18+).
// Serve o app (public/) e uma API pequena: login por email, registro de interesse, reservas e painel master.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const PORT = +process.env.PORT || 3107;
const HOST = process.env.HOST || '127.0.0.1';
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const PUB = path.join(__dirname, 'public');
const MASTER = process.env.MASTER_TOKEN || '';
if (!MASTER || MASTER.length < 16) console.warn('[kdtrampo] MASTER_TOKEN ausente ou curto: o painel /master fica desligado.');
fs.mkdirSync(DATA, { recursive: true });

// ---------- armazenamento em arquivos ----------
const F = { users: path.join(DATA, 'users.json'), sess: path.join(DATA, 'sessions.json'), res: path.join(DATA, 'reservas.json'), ev: path.join(DATA, 'eventos.jsonl') };
const ler = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const grava = (f, o) => { const t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, f); };
const users = ler(F.users, {});          // email -> {criado, ultimo}
const sess = ler(F.sess, {});            // hash(token) -> email
let reservas = ler(F.res, {});           // 'ibge-ecr' -> n
const eventos = [];                      // {e,t,ibge,ecr,p,on,ts}
try { for (const l of fs.readFileSync(F.ev, 'utf8').split('\n')) if (l) eventos.push(JSON.parse(l)); } catch {}
let sujo = false; setInterval(() => { if (sujo) { sujo = false; grava(F.users, users); grava(F.sess, sess); } }, 5000).unref();

const hash = t => crypto.createHash('sha256').update(t).digest('hex');
const OKK = /^\d{6}-[01]$/, TIPOS = new Set(['entrada', 'busca', 'ficha', 'o1', 'o2']);
const igual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ---------- limite de requisições por IP ----------
const baldes = new Map();
function limita(ip, chave, max, janelaMs) {
  const k = chave + ip, agora = Date.now(), b = baldes.get(k) || { n: 0, t: agora };
  if (agora - b.t > janelaMs) { b.n = 0; b.t = agora; }
  b.n++; baldes.set(k, b); return b.n > max;
}
setInterval(() => { const a = Date.now(); for (const [k, b] of baldes) if (a - b.t > 600000) baldes.delete(k); }, 600000).unref();

// ---------- agregados para o master ----------
function interesse() {
  const m = {}, ult = {};               // ult[email] = {o1:{k,p}, o2:{k,p}}
  for (const v of eventos) {
    if (!v.ibge) continue;
    const x = m[v.ibge] || (m[v.ibge] = { u: new Set(), b: 0, f: 0, o1: 0, o2: 0 });
    x.u.add(v.e);
    if (v.t === 'busca') x.b++; else if (v.t === 'ficha') x.f++;
    else if (v.t === 'o1' || v.t === 'o2') { const u = ult[v.e] || (ult[v.e] = {}); u[v.t] = v.on ? { k: v.ibge + '-' + (v.ecr || 0), p: v.p || 1 } : null; }
  }
  const obs = {};
  for (const u of Object.values(ult)) for (const [j, o] of [[0, u.o1], [1, u.o2]]) {
    if (!o) continue; const ib = +o.k.split('-')[0];
    if (m[ib]) m[ib][j ? 'o2' : 'o1']++;
    const c = obs[o.k] || (obs[o.k] = { 1: [0, 0], 2: [0, 0], 3: [0, 0] }); if (c[o.p]) c[o.p][j]++;
  }
  const out = {}; for (const [k, x] of Object.entries(m)) out[k] = { u: x.u.size, b: x.b, f: x.f, o1: x.o1, o2: x.o2 };
  return { m: out, obs: Object.keys(obs).length ? obs : null, users: Object.keys(users).length, ev: eventos.length };
}
function usuariosDe(ib) {
  const p = {};
  for (const v of eventos) if (v.ibge === ib) { const x = p[v.e] || (p[v.e] = { email: v.e, acoes: new Set(), ultimo: v.ts }); x.acoes.add({ busca: 'buscou', ficha: 'abriu a ficha', o1: '1ª opção', o2: '2ª opção' }[v.t] || v.t); if (v.ts > x.ultimo) x.ultimo = v.ts; }
  return Object.values(p).map(x => ({ ...x, acoes: [...x.acoes] })).sort((a, b) => b.ultimo.localeCompare(a.ultimo));
}
const csvCel = s => { s = String(s ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const SEG = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', 'x-frame-options': 'SAMEORIGIN', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' };
const json = (res, st, o) => { res.writeHead(st, { ...SEG, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
function corpo(req, max = 16384) {
  return new Promise((ok, falha) => { let s = ''; req.on('data', c => { s += c; if (s.length > max) { falha(Object.assign(new Error('grande'), { st: 413 })); req.destroy(); } }); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { falha(Object.assign(new Error('json'), { st: 400 })); } }); });
}
const ipDe = req => (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;
function emailDe(req) { const t = req.headers['x-sessao']; return t && sess[hash(String(t))] || null; }
function ehMaster(req, ip) { if (!MASTER || MASTER.length < 16) return false; if (limita(ip, 'm', 120, 60000)) return false; return igual(req.headers['x-master'] || '', MASTER); }

async function api(req, res, p, url) {
  const ip = ipDe(req);
  if (p === 'login' && req.method === 'POST') {
    if (limita(ip, 'l', 10, 60000)) return json(res, 429, { erro: 'muitas tentativas' });
    const { email } = await corpo(req, 1024), em = String(email || '').trim().toLowerCase();
    if (em.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return json(res, 400, { erro: 'email inválido' });
    const tk = crypto.randomBytes(24).toString('hex'), agora = new Date().toISOString();
    users[em] = { criado: users[em]?.criado || agora, ultimo: agora }; sess[hash(tk)] = em; sujo = true;
    return json(res, 200, { token: tk });
  }
  if (p === 'evento' && req.method === 'POST') {
    const em = emailDe(req); if (!em) return json(res, 401, { erro: 'sem sessão' });
    if (limita(ip, 'e', 240, 60000)) return json(res, 429, { erro: 'muitos registros' });
    const { ev } = await corpo(req), ts = new Date().toISOString(); let n = 0, linhas = '';
    for (const v of (Array.isArray(ev) ? ev : []).slice(0, 50)) {
      if (!TIPOS.has(v.t)) continue; const ib = +v.ibge || 0;
      if (v.t !== 'entrada' && !/^\d{6}$/.test(String(ib))) continue;
      const r = { e: em, t: v.t, ibge: ib || undefined, ecr: v.ecr ? 1 : 0, p: [1, 2, 3].includes(+v.p) ? +v.p : 1, on: v.on !== false, ts };
      eventos.push(r); linhas += JSON.stringify(r) + '\n'; n++;
    }
    if (linhas) fs.appendFileSync(F.ev, linhas);
    users[em] && (users[em].ultimo = ts, sujo = true);
    return json(res, 200, { ok: n });
  }
  if (p === 'reservas' && req.method === 'GET') return json(res, 200, { reservas });
  if (p.startsWith('master')) {
    if (!ehMaster(req, ip)) return json(res, 403, { erro: 'código master inválido' });
    if (p === 'master/ping') return json(res, 200, { ok: true });
    if (p === 'master/interesse') return json(res, 200, interesse());
    if (p === 'master/usuarios') { const ib = +url.searchParams.get('ibge'); return json(res, 200, { usuarios: /^\d{6}$/.test(String(ib)) ? usuariosDe(ib) : [] }); }
    if (p === 'master/reservas' && req.method === 'PUT') {
      const { k, n } = await corpo(req, 1024); if (!OKK.test(String(k))) return json(res, 400, { erro: 'chave inválida' });
      const v = Math.max(0, Math.min(99, n | 0)); if (v) reservas[k] = v; else delete reservas[k];
      grava(F.res, reservas); return json(res, 200, { reservas });
    }
    if (p === 'master/export.csv') {
      res.writeHead(200, { ...SEG, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="kdtrampo-registros.csv"', 'cache-control': 'no-store' });
      res.write('\ufeffdata;email;acao;ibge;rua;perfil;ligado\n');
      for (const v of eventos) res.write([v.ts, v.e, v.t, v.ibge || '', v.ecr, v.p, v.on ? 1 : 0].map(csvCel).join(';') + '\n');
      return res.end();
    }
  }
  return json(res, 404, { erro: 'não encontrado' });
}

function estatico(req, res, p) {
  if (p === '/master/') { res.writeHead(301, { location: '/master' }); return res.end(); }
  let f = (p === '/' || p === '/master') ? '/index.html' : p;
  const abs = path.join(PUB, path.normalize(decodeURIComponent(f)).replace(/^(\.\.[/\\])+/, ''));
  if (!abs.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(abs, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404, { ...SEG, 'content-type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
    const ext = path.extname(abs), cache = ext === '.html' ? 'no-cache' : 'public, max-age=3600';
    res.writeHead(200, { ...SEG, 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': cache, 'content-length': st.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(abs).pipe(res);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  try {
    if (p === '/saude') return json(res, 200, { ok: true });
    if (p.startsWith('/api/')) return await api(req, res, p.slice(5), url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    estatico(req, res, p);
  } catch (e) { json(res, e.st || 500, { erro: e.st ? e.message : 'erro interno' }); if (!e.st) console.error(e); }
}).listen(PORT, HOST, () => console.log(`[kdtrampo] ouvindo em http://${HOST}:${PORT}`));
