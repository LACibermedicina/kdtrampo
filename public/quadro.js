// Lê o quadro de vagas oficial (qualquer aba com coluna IBGE e colunas de vagas).
// abas: [{nome, linhas:[[...]]}] -> [{ibge, ecr, v, et, pcd, temCota}]
const lerQuadro = abas => {
  const n = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
  const out = new Map(), esp = [];
  for (const {nome, linhas} of abas) {
    const h = linhas.findIndex(r => (r||[]).some(c => /IBGE/.test(n(c)) && n(c).length < 40));
    if (h < 0) continue;
    const num = x => { const v = typeof x === 'number' ? x : parseInt(String(x ?? '').replace(/\D/g,''),10); return Number.isFinite(v) ? v : 0; };
    let cI = linhas[h].findIndex(c => /IBGE/.test(n(c)));
    const ok = r => { const k = String(num((r||[])[cI])); return k.length === 6 || k.length === 7; };
    let d = h+1; while (d < linhas.length && !ok(linhas[d])) d++;
    const W = Math.max(...linhas.slice(h, d).map(r => r.length));
    const H = Array.from({length:W}, (_,i) => linhas.slice(h, d).map(r => n(r[i])).join(' ').trim());
    const ach = re => H.findIndex(x => re.test(x));
    const cD = ach(/DSEI|DISTRITO/), cM = ach(/MUNICIPIO/), cE = ach(/EQUIPE/), cP = ach(/PCD|DEFICIEN/), cR = ach(/ETNIC|RACIA|NEGR/), cA = ach(/AMPLA/);
    let cT = ach(/TOTAL/); if (cT < 0) cT = H.findIndex((x,i) => /VAGA/.test(x) && ![cP,cR,cA].includes(i) && typeof (linhas[d]||[])[i] === 'number');
    if (cT < 0 && cA < 0) continue;
    for (const r of linhas.slice(d)) {
      if (!ok(r)) continue;
      const eq = cE >= 0 && n(r[cE]) ? n(r[cE]) : n(nome);
      const ibge = +String(num(r[cI])).slice(0,6);
      if (/EMSI|DSEI|INDIGEN|EAPP|PRISION/.test(eq)) { // modalidades especiais: guarda só a contagem
        const t = /EAPP|PRISION/.test(eq) ? 'eapp' : 'emsi', vv = cT >= 0 ? num(r[cT]) : num(r[cA]) + (cR >= 0 ? num(r[cR]) : 0) + (cP >= 0 ? num(r[cP]) : 0);
        if (vv > 0 && vv < 100) esp.push({t, ibge, v: vv, nome: String((cD >= 0 && r[cD]) || (cM >= 0 && r[cM]) || eq)});
        continue;
      }
      const ecr = /ECR|RUA/.test(eq) ? 1 : 0;
      const et = cR >= 0 ? num(r[cR]) : 0, pcd = cP >= 0 ? num(r[cP]) : 0;
      const v = cT >= 0 ? num(r[cT]) : num(r[cA]) + et + pcd;
      if (v <= 0 || v > 500) continue;
      const k = ibge+'-'+ecr, o = out.get(k) || {ibge, ecr, v:0, et:0, pcd:0, temCota: cR >= 0 || cP >= 0};
      o.v += v; o.et += et; o.pcd += pcd; out.set(k, o);
    }
  }
  const res = [...out.values()]; res.esp = esp; return res;
};
if (typeof module !== 'undefined') module.exports = lerQuadro;
// Conta por município um arquivo de edital anterior: soma vagas se houver coluna de total; senão conta uma linha por médico.
// Guarda só a contagem; nomes e documentos das pessoas são ignorados.
const contaAnterior = (abas, acha) => {
  const n = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
  const c = {}; let tipo = null, total = 0;
  for (const {linhas} of abas) {
    const h = linhas.findIndex(r => (r||[]).some(x => /IBGE|MUNICIPIO/.test(n(x)) && n(x).length < 40) && r.filter(x => x != null && x !== '').length >= 3);
    if (h < 0) continue;
    const H = linhas[h].map(n), cI = H.findIndex(x => /IBGE/.test(x)), cU = H.findIndex(x => /^UF\b|ESTADO/.test(x));
    const cM = H.findIndex(x => /MUNICIPIO/.test(x) && !/IBGE|NASC|RESID/.test(x)), cT = H.findIndex(x => /TOTAL/.test(x) && /VAGA/.test(x));
    const cS = H.findIndex(x => /SITUACAO|RESULTADO|STATUS/.test(x)); // linhas de quem não foi alocado não contam
    for (const r of linhas.slice(h+1)) {
      const d = cI >= 0 ? String(r[cI] ?? '').replace(/\D/g,'') : '';
      const id = d.length === 6 || d.length === 7 ? +d.slice(0,6) : cM >= 0 && r[cM] ? acha(n(r[cM]), cU >= 0 ? n(r[cU]) : '') : 0;
      if (!id) continue;
      if (cT < 0 && cS >= 0 && /\bNAO\b|INDEFER|DESCLASS|ELIMIN|INAPT/.test(n(r[cS]))) continue;
      const q = cT >= 0 ? (+r[cT] || 0) : 1; if (!q) continue;
      c[id] = (c[id]||0) + q; total += q; tipo = cT >= 0 ? 'vagas' : 'médicos';
    }
  }
  return {tipo, total, c};
};
if (typeof module !== 'undefined') module.exports.contaAnterior = contaAnterior;
