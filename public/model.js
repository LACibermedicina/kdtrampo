// Modelo de alocação do 46º ciclo. Sem dependências; usado pela página e pelos testes.
const MODEL = (() => {
  // Médicos por mil habitantes, Demografia Médica 2025 (FMUSP)
  const DENS = {DF:6.28,RJ:4.20,SP:3.76,ES:3.55,MG:3.49,RS:3.45,PR:3.26,SC:3.19,PB:3.09,MS:3.04,GO:3.00,TO:2.81,RO:2.64,SE:2.63,PI:2.48,RN:2.42,PE:2.41,MT:2.38,AL:2.30,CE:2.25,BA:2.07,AC:1.82,RR:1.77,AM:1.58,AP:1.46,PA:1.37,MA:1.27};
  // Vagas de Saúde da Família por UF: 45º ciclo (abril/2026, tabela publicada pelo Estratégia MED) e abertas no 46º (17/12/2026)
  const V45 = {AC:7,AL:30,AM:34,AP:8,BA:118,CE:130,DF:13,ES:25,GO:40,MA:67,MG:116,MS:15,MT:21,PA:62,PB:22,PE:49,PI:37,PR:66,RJ:110,RN:50,RO:16,RR:4,RS:96,SC:56,SE:18,SP:119,TO:22};
  const V46 = {AC:2,AL:13,AM:22,AP:8,BA:58,CE:55,DF:0,ES:10,GO:24,MA:26,MG:67,MS:3,MT:6,PA:56,PB:10,PE:42,PI:26,PR:51,RJ:24,RN:9,RO:7,RR:7,RS:44,SC:44,SE:12,SP:100,TO:8};
  const reabre = uf => V46[uf]/V45[uf];
  const FATORES = [
    ['rec','Vagas que voltam ao edital'],
    ['ens','Pouco ensino superior na região'],['med','Longe de curso de Medicina'],['urb','Pouco interesse urbano na região'],
    ['hosp','Poucos hospitais e longe de UTI'],['igr','Poucas igrejas católicas'],
    ['porte','Cidade pequena'],['dist','Distância da capital'],['ivs','Vulnerabilidade social (IVS)'],
    ['dens','Poucos médicos no estado'],['amaz','Amazônia Legal'],['front','Faixa de fronteira'],['ecr','Consultório na Rua']];
  // PREMISSA: quanto cada perfil evita cada característica (0 a 10). Ajustável na tela.
  const PESOS = {
    1:{rec:5,ens:6,med:7,urb:8,hosp:6,igr:1,porte:5,dist:5,ivs:6,dens:4,amaz:4,front:2,ecr:4},
    2:{rec:5,ens:4,med:4,urb:6,hosp:4,igr:1,porte:4,dist:4,ivs:5,dens:3,amaz:3,front:0,ecr:4},
    3:{rec:5,ens:3,med:3,urb:5,hosp:3,igr:1,porte:3,dist:4,ivs:5,dens:2,amaz:3,front:0,ecr:4}};
  const R = 5;            // dispersão da procura entre cidades parecidas
  const BETA = 5.0;       // calibrado para o 38º ciclo: 95% das vagas com CRM
  const SEGUNDA = 0.9;    // PREMISSA: fração que indica uma 2ª opção
  const MORA = 0.6, NASCEU_MORA = 0.75, NASCEU_FORA = 0.15; // PREMISSA: origem de quem escolhe uma cidade
  const COTA = {et:0.15, pcd:0.02};                         // PREMISSA: fração de cotistas entre inscritos
  // PREMISSA: distribuição de pontos no barema
  const PTS = {
    1:{0:.50,10:.07,20:.13,30:.12,40:.03,50:.05,60:.01,80:.02,100:.02,120:.02,130:.01,150:.01,180:.01},
    2:{0:.58,10:.07,20:.14,30:.10,40:.03,50:.05,60:.01,80:.02},
    3:{0:.75,10:.05,20:.08,30:.07,40:.02,50:.02,60:.005,80:.005}};
  const clamp = x => Math.max(0, Math.min(1, x));
  // urb: milhares de habitantes ao redor (peso cai com a distância, 40 km); ens: matrículas presenciais ao redor, mesma regra
  // hosp: metade pelo melhor hospital da cidade, metade pela distância até um hospital com UTI
  // igr: sem registro na base conta como 1, pois a base não cobre todas as cidades
  // rec: metade pela reabertura no estado (vagas do 46º / vagas do 45º), metade se a cidade já tinha vaga no 38º ciclo
  const partes = l => ({
    rec: .5*clamp(reabre(l.uf)) + .5*(l.v24 > 0 ? 1 : 0),
    hosp: .5*(l.hU ? 0 : l.hM ? .4 : l.hB ? .7 : 1) + .5*clamp(l.kmUti/200),
    igr: clamp(1 - Math.log(Math.max(1,l.igr))/Math.log(20)),
    ens: clamp(1 - Math.log(Math.max(1,l.ens)/1000)/Math.log(150)), med: clamp(l.kmMed/200),
    urb: clamp(1 - Math.log(Math.max(1,l.urb)/60)/Math.log(100)),
    porte: clamp(1 - Math.log(l.pop/5000)/Math.log(100)),
    dist: clamp(l.km/500), ivs: clamp(l.ivs/0.6), dens: clamp((4.2-DENS[l.uf])/2.93),
    amaz: l.amaz, front: l.front, ecr: l.ecr ? 1 : 0});
  function rejeicao(l, w) {
    const p = l.P || (l.P = partes(l)); let s = 0, t = 0; const c = {};
    for (const [k] of FATORES) { t += w[k]; c[k] = p[k]*w[k]; s += c[k]; }
    return {r: t ? s/t : 0, c, p};
  }
  // Vagas reservadas pela regra do edital (itens 4.1 e 4.2), quando o quadro não as informa
  const reserva = v => ({et: v < 2 ? 0 : v === 2 ? 1 : Math.ceil(v*.2 - 1e-9), pcd: v < 3 ? 0 : v <= 10 ? 1 : Math.ceil(v*.09)});
  // Quadratura da gama (média 1, forma R)
  const Q = (() => { const a = []; let s = 0; for (let i = 0; i < 60; i++) { const g = (i+.5)*.06; const w = Math.exp((R-1)*Math.log(g) - R*g); a.push([g,w]); s += w; } return a.map(([g,w]) => [g, w/s]); })();
  function pois(m, v) { if (v <= 0) return 0; let t = Math.exp(-m), s = t; for (let k = 1; k < v; k++) { t *= m/k; s += t; } return Math.min(1, s); } // P(X<v)
  const media = (f) => Q.reduce((s,[g,w]) => s + w*f(g), 0);
  // Intenções informadas por outros usuários: c['ibge-ecr'] = {1:[1ª,2ª],2:[..],3:[..]}. Média bayesiana com o modelo:
  // A_OBS intenções "imaginárias" seguem o modelo; cada intenção real puxa a procura da cidade para o observado.
  const A_OBS = 40; let OBS = null; const setObs = o => { OBS = o; };
  function procura(locs, pesos, razao, base = locs) { // razao = {1,2,3}: inscritos por vaga; base: vagas que repartem os inscritos
    const V = base.reduce((s,l) => s + l.v, 0), peso = (l,k) => l.v*Math.exp(-BETA*rejeicao(l, pesos[k]).r);
    const g = (l,k,j) => ((OBS && OBS[l.ibge+'-'+l.ecr] || {})[k] || [0,0])[j];
    const d = {}, e = {};
    for (const k of [1,2,3]) {
      const a = locs.map(l => peso(l,k)), t = base.reduce((x,l) => x + peso(l,k), 0);
      let s1 = a.map(x => x/t), s2 = s1;
      if (OBS) {
        const N1 = base.reduce((s,l) => s + g(l,k,0), 0), N2 = base.reduce((s,l) => s + g(l,k,1), 0);
        if (N1) s1 = locs.map((l,i) => (A_OBS*a[i]/t + g(l,k,0))/(A_OBS + N1));
        s2 = N2 ? locs.map((l,i) => (A_OBS*a[i]/t + g(l,k,1))/(A_OBS + N2)) : s1;
      }
      d[k] = s1.map(x => x*razao[k]*V); e[k] = s2.map(x => x*razao[k]*V);
    }
    const f1 = Math.max(0, 1 - 1/razao[1]) * SEGUNDA;
    return locs.map((l,i) => ({1:[d[1][i], e[1][i]*f1], 2:[d[2][i], e[2][i]*SEGUNDA], 3:[d[3][i], e[3][i]*SEGUNDA]}));
  }
  // Probabilidade de um concorrente do mesmo perfil ficar à sua frente numa cidade desta UF
  function aFrente(c, uf) {
    let mais = 0; for (const [p,f] of Object.entries(PTS[c.perfil])) if (+p > c.pontos) mais += f;
    const igual = PTS[c.perfil][c.pontos] || 0;
    const t = [MORA*NASCEU_MORA, MORA*(1-NASCEU_MORA), (1-MORA)*NASCEU_FORA, (1-MORA)*(1-NASCEU_FORA)];
    const i = c.mora === uf ? (c.nasceu === uf ? 0 : 1) : (c.nasceu === uf ? 2 : 3);
    let e = 0; for (let j = 0; j < i; j++) e += t[j];
    return mais + igual*(e + t[i]*Math.exp(-c.anos/5)); // formados antes ficam na frente
  }
  function chance(l, d, c, op) { // op 0 = 1ª opção, 1 = 2ª opção
    let sup = 0, ant = 0;
    for (let k = 1; k < c.perfil; k++) ant += d[k][0] + d[k][1];
    const q = aFrente(c, l.uf);
    sup = ant + (op ? d[c.perfil][0] + d[c.perfil][1]*q : d[c.perfil][0]*q);
    const todos = [1,2,3].slice(0, c.perfil).reduce((s,k) => s + d[k][0] + d[k][1], 0);
    const ampla = l.v - l.et - l.pcd, tipo = c.cota === 'et' ? 'et' : c.cota === 'pcd' ? 'pcd' : null;
    return media(g => {
      let livre = 0; // reserva sem candidato apto volta para a ampla
      for (const t of ['et','pcd']) if (l[t]) livre += l[t]*Math.exp(-g*todos*COTA[t]);
      const a = pois(g*sup, ampla), b = pois(g*sup, ampla + Math.max(1, Math.round(livre)));
      const pa = livre > 0 ? a + (b-a)*Math.min(1, livre) : a;
      if (tipo && l[tipo]) return pa + (1-pa)*pois(g*sup*COTA[tipo], l[tipo]);
      return pa;
    });
  }
  // Cenários de pesos: cada peso varia de 40% a 160% do valor escolhido (sorteio fixo, para o resultado se repetir)
  function cenarios(w, n) {
    let x = 20261219; const u = () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ x >>> 15, 1 | x); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0)/4294967296; };
    return Array.from({length:n}, () => { const f = {}; for (const [k] of FATORES) f[k] = .4 + 1.2*u(); const o = {}; for (const p of [1,2,3]) { o[p] = {}; for (const [k] of FATORES) o[p][k] = w[p][k]*f[k]; } return o; });
  }
  const MIX = {1:.56, 2:.367, 3:.073}; // inscritos por perfil em maio de 2025
  const baixa = (l, w) => 100*(MIX[1]*rejeicao(l,w[1]).r + MIX[2]*rejeicao(l,w[2]).r + MIX[3]*rejeicao(l,w[3]).r);
  // Índice de baixa intenção: média dos cenários; firmeza: em quantos deles a cidade fica entre as 10% menos procuradas
  function indice(locs, w, n = 200) {
    const s = new Float64Array(locs.length), q = new Float64Array(locs.length);
    for (const c of cenarios(w, n)) { const v = locs.map(l => baixa(l, c)), corte = [...v].sort((a,b) => b-a)[Math.max(0, Math.ceil(locs.length*.1)-1)]; v.forEach((x,i) => { s[i] += x; if (x >= corte) q[i]++; }); }
    return locs.map((_,i) => ({i: s[i]/n, f: q[i]/n}));
  }
  // Chance média nos cenários de pesos e de concorrência, com a faixa de 80% deles
  function avalia(locs, w, razoes, c, base = locs, n = 8) {
    const P = locs.map(() => []), S = locs.map(() => 0); let T = 0;
    for (const z of cenarios(w, n)) for (const r of razoes) { const d = procura(locs, z, r, base); T++; locs.forEach((l,i) => { P[i].push(chance(l, d[i], c, 0)); S[i] += chance(l, d[i], c, 1); }); }
    return P.map((a,i) => { const o = [...a].sort((x,y) => x-y), k = Math.floor(o.length*.1); return {p: a.reduce((x,y) => x+y, 0)/T, p2: S[i]/T, lo: o[k], hi: o[o.length-1-k]}; });
  }
  // Vagas que sobram depois do perfil k (para calibrar)
  function ocupacao(locs, dem) {
    const E = m => (l) => media(g => { let s = 0; for (let j = 1; j <= l.v; j++) s += 1 - pois(g*m, j); return s; });
    let o = [0,0,0], V = 0;
    locs.forEach((l,i) => { let m = 0, ant = 0; V += l.v; for (const k of [1,2,3]) { m += dem[i][k][0]+dem[i][k][1]; const e = E(m)(l); o[k-1] += e-ant; ant = e; } });
    return o.map(x => x/V);
  }
  return {setObs,A_OBS,DENS,V45,V46,FATORES,indice,avalia,baixa,cenarios,PESOS,PTS,BETA,rejeicao,partes,reserva,procura,aFrente,chance,ocupacao};
})();
if (typeof module !== 'undefined') module.exports = MODEL;
