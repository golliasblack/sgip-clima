// SGIP Clima: cálculos elétricos, estatísticos e aprendizado. Módulo puro, usado no navegador e no servidor.
// Valores marcados como PREMISSA são estimativas de partida. Troque pelos dados reais da sua linha.
const lim = (x, a, b) => Math.min(b, Math.max(a, x));

/* PREMISSAS por classe de tensão: x ohm/km, b uS/km, n condutores por fase, cabo, falhas por 100 km por ano */
export const CLASSES = {
  "13.8": { x: .42, b: 3.9, n: 1, cabo: "Penguin", falhas: 30 }, "34.5": { x: .43, b: 3.8, n: 1, cabo: "Linnet", falhas: 15 },
  "69": { x: .45, b: 3.7, n: 1, cabo: "Linnet", falhas: 8 }, "138": { x: .49, b: 3.4, n: 1, cabo: "Hawk", falhas: 5 },
  "230": { x: .50, b: 3.3, n: 1, cabo: "Drake", falhas: 3 }, "345": { x: .37, b: 4.5, n: 2, cabo: "Drake", falhas: 2 },
  "500": { x: .32, b: 5.2, n: 4, cabo: "Drake", falhas: 1.2 }, "750": { x: .34, b: 4.9, n: 4, cabo: "Drake", falhas: 1 }
};
/* Cabos CAA: r20 ohm/km (CA, aproximado), diâmetro m */
export const CABOS = { Penguin: { r: .27, d: .01431 }, Linnet: { r: .170, d: .01829 }, Hawk: { r: .120, d: .02178 }, Drake: { r: .0728, d: .02814 } };
export const classe = (kv) => Object.keys(CLASSES).reduce((a, k) => Math.abs(Math.log(k / kv)) < Math.abs(Math.log(a / kv)) ? k : a);
/* R, X em % e susceptância em MVAr (base 100 MVA), como o ONS publica, para ohm/km e uS/km. R do ONS tratado como a 50 °C */
export function doONS(l) {
  const zb = l.kv ** 2 / 100, n = CLASSES[classe(l.kv)].n, o = {};
  if (l.R > 0) o.r = l.R / 100 * zb / l.km * n / (1 + .00403 * 30); if (l.X > 0) o.x = l.X / 100 * zb / l.km; if (l.S > 0) o.b = l.S / l.kv ** 2 * 1e6 / l.km; return o;
}
/* Carga de partida quando não há medição: 60% da potência natural da linha, limitada a 70% da corrente nominal */
export function cargaEstimada(l) { const c = completar({ ...l, carga: 0, comp: 0 }), sil = l.kv ** 2 / Math.sqrt(c.x / (c.b * 1e-6)); return Math.min(.6 * sil, l.amp > 0 ? .7 * Math.sqrt(3) * l.kv * l.amp / 1000 : Infinity); }
export function completar(l) {
  const c = CLASSES[classe(l.kv)], cabo = CABOS[l.cabo || c.cabo] || CABOS.Drake;
  return { carga: 0, fp: l.kv >= 69 ? .98 : .95, vs: 1.03, scc: l.kv >= 440 ? 20000 : l.kv >= 230 ? 8000 : l.kv >= 69 ? 2500 : 200, tmax: 75, ...l, x: l.x ?? c.x, b: (l.b ?? c.b) * (1 - (l.comp ?? (l.kv >= 345 && l.km > 200 ? .7 : 0))), n: l.n ?? c.n, r: l.r ?? cabo.r, d: l.d ?? cabo.d, falhas: l.falhas ?? c.falhas };
}

/* ---------- 1. Térmica do condutor, regime permanente (método IEEE 738) ---------- */
export function trocaTermica(Tc, Ta, vento, d, ang = 90, sol = 1000, emis = .5, absor = .5, alt = 0) {
  const Tf = (Tc + Ta) / 2, mu = 1.458e-6 * (Tf + 273) ** 1.5 / (Tf + 383.4), ro = (1.293 - 1.525e-4 * alt + 6.379e-9 * alt * alt) / (1 + .00367 * Tf);
  const k = 2.424e-2 + 7.477e-5 * Tf - 4.407e-9 * Tf * Tf, Re = d * ro * vento / mu, f = ang * Math.PI / 180, dT = Tc - Ta;
  const Ka = 1.194 - Math.cos(f) + .194 * Math.cos(2 * f) + .368 * Math.sin(2 * f);
  const conv = Math.max(Ka * (1.01 + 1.35 * Re ** .52) * k * dT, Ka * .754 * Re ** .6 * k * dT, 3.645 * Math.sqrt(ro) * d ** .75 * Math.sign(dT) * Math.abs(dT) ** 1.25);
  const rad = 17.8 * d * emis * (((Tc + 273) / 100) ** 4 - ((Ta + 273) / 100) ** 4);
  return { conv, rad, solar: absor * sol * d };
}
const rTemp = (r20, T) => r20 / 1000 * (1 + .00403 * (T - 20));
export function ampacidade(r20, d, Tc, Ta, vento, ang, sol) {
  const q = trocaTermica(Tc, Ta, vento, d, ang, sol); return Math.sqrt(Math.max(0, q.conv + q.rad - q.solar) / rTemp(r20, Tc));
}
export function tempCondutor(I, r20, d, Ta, vento, ang, sol) {
  let a = Ta - 5, b = 400;
  for (let i = 0; i < 45; i++) { const T = (a + b) / 2, q = trocaTermica(T, Ta, vento, d, ang, sol); if (q.conv + q.rad - q.solar - I * I * rTemp(r20, T) > 0) b = T; else a = T; }
  return (a + b) / 2;
}

/* ---------- 2. Queda de tensão em regime: modelo pi nominal, tensão fixa na origem ---------- */
const cx = { mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]], add: (a, b) => [a[0] + b[0], a[1] + b[1]], div: (a, b) => { const m = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / m, (a[1] * b[0] - a[0] * b[1]) / m]; }, abs: (a) => Math.hypot(...a) };
export function fluxo(linha, MW, Tc = 50, vs = linha.vs ?? 1) {
  const l = linha, zb = l.kv ** 2 / 100, R = rTemp(l.r, Tc) * 1000 / l.n * l.km / zb, X = l.x * l.km / zb, B2 = l.b * 1e-6 * l.km * zb / 2;
  const P = MW / 100, Q = P * Math.tan(Math.acos(lim(l.fp, .5, 1)));
  let v = [vs, 0], ok = false, I = [0, 0];
  for (let i = 0; i < 200; i++) {
    const s = cx.div([P, -Q], [v[0], -v[1]]); I = cx.add(s, cx.mul([0, B2], v));
    const novo = cx.sub([vs, 0], cx.mul([R, X], I)), e = cx.abs(cx.sub(novo, v)); v = novo;
    if (!Number.isFinite(e) || cx.abs(v) < .3) break; if (e < 1e-7) { ok = true; break; }
  }
  const V = cx.abs(v), amp = cx.abs(I) * 1e5 / (Math.sqrt(3) * l.kv);
  return ok ? { ok, v: V, queda: 100 * (vs - V) / vs, amp, perdas: 100 * cx.abs(I) ** 2 * R } : { ok, v: 0, queda: 100, amp, perdas: null };
}
/* Faixas adequada / precária / crítica (referência: PRODIST Módulo 8; confirme a revisão vigente) */
export function faixaTensao(kv, v) {
  const [a, c] = kv >= 230 ? [.95, .93] : kv >= 69 ? [.95, .90] : [.93, .90], [sa, sc] = kv >= 69 ? [1.05, 1.07] : [1.05, 1.06];
  return v >= a && v <= sa ? "adequada" : v >= c && v <= sc ? "precária" : "crítica";
}
/* PREMISSA: curva horária e sensibilidade da carga à temperatura */
const CURVA = [.72, .69, .67, .66, .67, .71, .78, .85, .91, .95, .97, .98, .96, .97, .99, .99, .98, .98, 1, .99, .95, .89, .82, .76];
let curva = CURVA;
/* Troca a curva genérica pela carga horária real do ONS */
export const usarCurva = (v) => { if (Array.isArray(v) && v.length === 24 && v.every((x) => x > 0 && x <= 1)) curva = v; };
export const cargaHora = (MW, hora, T) => MW * curva[hora] * (1 + .012 * Math.max(0, T - 24));

/* ---------- 3. Probabilidade de falha: Poisson com clima, aprendizado bayesiano ---------- */
export const FATORES = ["Rajada", "Chuva", "Instabilidade (CAPE)", "Trovoada", "Calor", "Queimada próxima"];
/* MEDIDO: desligamentos em 69 a 230 kV com 500 clientes ou mais (ANEEL, 2024-2026) x previsão do tempo e focos do INPE; b0 mantém a média anual de cada linha */
export const BETA0 = [1.4, 1.15, .45, 0, .5, .45], B00 = -.3;
/* Um foco isolado quase não muda o risco; dezenas de detecções junto à linha mudam muito */
export const fatorFogo = (n) => Math.min(3, Math.log1p((n || 0) / 10));
const DP = [.5, .4, .4, .6, .3, .6];
export const fatores = (h, fogoKm = null) => [Math.max(0, (h.raj - 40) / 25), Math.min(3, h.chuva / 10), Math.min(3, h.cape / 1500), h.cod >= 95 ? 1 : 0, Math.max(0, (h.temp - 33) / 5), fogoKm != null && fogoKm < 3.5 ? fatorFogo(1) : 0];
export const lambdaHora = (linha, x, m = { b0: B00, beta: BETA0 }) => linha.falhas * linha.km / 100 / 8760 * Math.exp(lim(m.b0 + x.reduce((s, v, i) => s + v * m.beta[i], 0), -4, 6));
export const probabilidade = (lambdas) => 1 - Math.exp(-lambdas.reduce((a, b) => a + b, 0));
/* Regressão de Poisson bayesiana (MAP). dias: [{ x:[6], base: falhas esperadas no dia sem clima, y: falhas }] */
export function treinar(dias, ini = BETA0) {
  const th = [B00, ...ini], dp = [.8, ...DP], pri = [B00, ...ini], G = Array(7).fill(0);
  for (let it = 0; it < 1500; it++) {
    const g = th.map((t, j) => -(t - pri[j]) / dp[j] ** 2);
    for (const d of dias) { const mu = d.base * Math.exp(lim(th[0] + d.x.reduce((s, v, i) => s + v * th[i + 1], 0), -4, 6)), e = d.y - mu; g[0] += e; d.x.forEach((v, i) => { g[i + 1] += e * v; }); }
    g.forEach((v, j) => { G[j] += v * v; th[j] += .2 * v / (Math.sqrt(G[j]) + 1e-9); if (j) th[j] = Math.max(0, th[j]); });
  }
  const m = { b0: th[0], beta: th.slice(1) }, y = dias.reduce((s, d) => s + d.y, 0);
  const brier = (mm) => dias.length ? dias.reduce((s, d) => { const p = 1 - Math.exp(-d.base * Math.exp(lim(mm.b0 + d.x.reduce((q, v, i) => q + v * mm.beta[i], 0), -4, 6))); return s + (p - Math.min(1, d.y)) ** 2; }, 0) / dias.length : null;
  return { ...m, n: dias.length, eventos: y, brier: brier(m), brierInicial: brier({ b0: B00, beta: BETA0 }), maduro: dias.length >= 60 && y >= 5 };
}

/* ---------- 4. Afundamento (VTCD) na barra de origem quando a linha falha: divisor de impedâncias ---------- */
export function afundamento(linha, frac, tipo) {
  const Zs = linha.kv ** 2 / linha.scc, Zf = Math.max(1e-6, linha.x * linha.km * frac);
  return tipo === "1f" ? 5 * Zf / (3 * Zs + 5 * Zf) : Zf / (Zs + Zf); // 1f: Z0 da linha = 3 Z1, Z0 da fonte = Z1
}

/* ---------- 5. Monte Carlo ---------- */
export function sorteio(semente = 7) { let s = semente >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
export const quantil = (v, q) => { const a = [...v].sort((x, y) => x - y), i = q * (a.length - 1), k = Math.floor(i); return a[k] + (a[Math.min(k + 1, a.length - 1)] - a[k]) * (i - k); };
export function monteCarloTensao(l, h, hora, n = 300, sig = { t: 1.5, v: .3, c: .08 }, semente = 7) {
  const r = sorteio(semente), q = []; let fora = 0;
  for (let i = 0; i < n; i++) {
    const T = h.temp + sig.t * normal(r), w = Math.max(.3, h.vento / 3.6 * Math.exp(sig.v * normal(r))), MW = cargaHora(l.carga, hora, T) * Math.max(.2, 1 + sig.c * normal(r));
    const f0 = fluxo(l, MW, 50), Tc = tempCondutor(Math.min(f0.amp / l.n, 3000), l.r, l.d, T, w, 45, h.sol ?? 0), f = fluxo(l, MW, Math.min(Tc, 150));
    q.push(f.queda); if (faixaTensao(l.kv, f.v) !== "adequada") fora++;
  }
  return { p10: quantil(q, .1), p50: quantil(q, .5), p90: quantil(q, .9), fora: fora / n };
}
export function monteCarloVTCD(l, n = 4000, semente = 11) {
  const r = sorteio(semente); let a = 0, b = 0;
  for (let i = 0; i < n; i++) { const v = afundamento(l, r(), r() < .8 ? "1f" : "3f"); if (v < .9) a++; if (v < .7) b++; } // PREMISSA: 80% das faltas são monofásicas
  return { abaixo90: a / n, abaixo70: b / n };
}

/* ---------- 6. Análise completa de uma linha ---------- */
export function analisar(linhaCrua, s, opc = {}) {
  const l = completar(linhaCrua), m = opc.modelo || { b0: B00, beta: BETA0 }, N = Math.min(s.t.length, 48), horas = [];
  for (let i = 0; i < N; i++) {
    const hora = +s.t[i].slice(11, 13), h = { temp: s.temp[i] ?? 25, chuva: s.chuva[i] ?? 0, vento: s.vento[i] ?? 5, raj: s.raj[i] ?? 0, cape: s.cape[i] ?? 0, cod: s.cod[i] ?? 0, sol: 900 * Math.max(0, Math.sin((hora - 6) * Math.PI / 12)) };
    const x = opc.risco?.x[i] ?? fatores(h, opc.fogoKm), lam = opc.risco?.lam[i] ?? lambdaHora(l, x, m), o = { t: s.t[i], h, x, lam };
    if (l.carga > 0) {
      const MW = cargaHora(l.carga, hora, h.temp), w = Math.max(.3, h.vento / 3.6), f0 = fluxo(l, MW, 50);
      o.tc = Math.min(250, tempCondutor(Math.min(f0.amp / l.n, 3000), l.r, l.d, h.temp, w, 45, h.sol)); const f = fluxo(l, MW, Math.min(o.tc, 150));
      o.mw = MW; o.v = f.v; o.queda = f.queda; o.ok = f.ok; o.amp = f.amp; o.capacidade = ampacidade(l.r, l.d, l.tmax, h.temp, w, 45, h.sol) * l.n;
      o.uso = o.amp / (l.amp > 0 ? Math.min(l.amp, o.capacidade) : o.capacidade); o.faixa = f.ok ? faixaTensao(l.kv, f.v) : "crítica"; o.mc = monteCarloTensao(l, h, hora, opc.n ?? 120, opc.sig, 7 + i);
    }
    horas.push(o);
  }
  const p24 = probabilidade(horas.slice(0, 24).map((o) => o.lam)), p48 = probabilidade(horas.map((o) => o.lam)), vt = monteCarloVTCD(l), p = (k) => 1 - Math.exp(-horas.slice(0, 24).reduce((a, o) => a + o.lam, 0) * vt[k]);
  const pico = horas.reduce((a, o, i) => o.lam > horas[a].lam ? i : a, 0), xp = horas[pico].x, contrib = xp.map((v, i) => ({ nome: FATORES[i], peso: v * m.beta[i] })).filter((c) => c.peso > .01).sort((a, b) => b.peso - a.peso);
  const pior = l.carga > 0 ? horas.reduce((a, o, i) => Math.abs(o.v - 1) > Math.abs(horas[a].v - 1) ? i : a, 0) : null;
  const normalDia = 1 - Math.exp(-l.falhas * l.km / 100 / 365 * Math.exp(m.b0));
  return { linha: l, horas, p24, p48, vtcd: vt, pAfund90: p("abaixo90"), pAfund70: p("abaixo70"), pico, contrib, pior, normalDia, vezes: p24 / normalDia };
}
/* Nível de alerta: combina risco relativo de falha, tensão e carregamento térmico */
export function nivelRede(a, soFalha = false) {
  if (soFalha) return nivelVezes(a.vezes);
  const q = a.pior == null ? null : a.horas[a.pior], uso = Math.max(0, ...a.horas.map((o) => o.uso ?? 0));
  const f = nivelVezes(a.vezes); return q?.faixa === "crítica" || uso > 1 ? 3 : Math.max(f, q?.faixa === "precária" || uso > .9 ? 2 : 0);
}
export const FRASES = ["Risco normal", "Atenção: risco acima do comum", "Risco alto", "Risco crítico"];
export const NIVEIS = ["Normal", "Atenção", "Alto", "Crítico"];
export function distKm(a, b) { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); }

/* ---------- 7. Malha nacional de previsão: uma célula por grau ---------- */
export const nivelVezes = (v) => v >= 12 ? 3 : v >= 6 ? 2 : v >= 3 ? 1 : 0;
export const chaveCelula = (la, lo) => Math.round(la) + "_" + Math.round(lo);
export function abrirMalha(m) { m.ix = new Map(m.c.map((c, i) => [c[0] + "_" + c[1], i])); return m; }
export function serieCelula(m, la, lo, i0 = 0, n = 48) {
  const i = m.ix.get(chaveCelula(la, lo)); if (i == null) return null; const f = (k, d = 1) => m[k][i].slice(i0, i0 + n).map((x) => x == null ? null : x / d);
  return { t: m.t.slice(i0, i0 + n), temp: f("temp"), chuva: f("chuva", 10), vento: f("vento"), raj: f("raj"), cape: f("cape"), cod: f("cod") };
}
/* Pontos ao longo do traçado, cerca de um a cada passo km */
export function amostrar(g, passo = 12) {
  const o = [g[0]]; for (let i = 1; i < g.length; i++) { const d = distKm(g[i - 1], g[i]), n = Math.max(1, Math.ceil(d / passo)); for (let k = 1; k <= n; k++) o.push([g[i - 1][0] + (g[i][0] - g[i - 1][0]) * k / n, g[i - 1][1] + (g[i][1] - g[i - 1][1]) * k / n]); } return o;
}
/* Índice de focos por quadrícula de 0,1 grau, para achar o foco mais próximo sem varrer todos */
export function indiceFogo(f) { const m = new Map(); for (const p of f) { const k = Math.floor(p[0] * 10) + "_" + Math.floor(p[1] * 10); m.has(k) ? m.get(k).push(p) : m.set(k, [p]); } return m; }
export function fogoPerto(m, pts) { let b = null; for (const p of pts) { const a = Math.floor(p[0] * 10), c = Math.floor(p[1] * 10); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of m.get((a + i) + "_" + (c + j)) || []) { const d = distKm(p, q); if (b == null || d < b) b = d; } } return b; }
/* Focos até R km de um ponto */
export function fogosAte(m, p, R) { const o = [], a = Math.floor(p[0] * 10), c = Math.floor(p[1] * 10); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of m.get((a + i) + "_" + (c + j)) || []) if (distKm(p, q) <= R) o.push(q); return o; }
/* Taxa de falha hora a hora somada trecho por trecho */
export function riscoLinha(lin, malha, i0, fogo, n = 48, m = { b0: B00, beta: BETA0 }) {
  const l = completar(lin), pts = amostrar(lin.g, 6), peso = new Map(), quente = new Map(); let fk = null;
  for (const p of pts) { const k = chaveCelula(...p), d = fogo ? fogoPerto(fogo, [p]) : null, qt = d != null && d < 3.5 ? fogosAte(fogo, p, 3.5) : null; if (d != null && (fk == null || d < fk)) fk = d; if (malha.ix.has(k)) { peso.set(k, (peso.get(k) || 0) + 1); if (qt) { const c = quente.get(k) || new Set(); for (const q of qt) c.add(q); quente.set(k, c); } } }
  const tot = [...peso.values()].reduce((a, b) => a + b, 0); if (!tot) return null; const lam = Array(n).fill(0), x = Array.from({ length: n }, () => Array(6).fill(0)); let usado = 0;
  for (const [k, w] of peso) { const [a, b] = k.split("_").map(Number), s = serieCelula(malha, a, b, i0, n); for (let i = 0; i < s.t.length; i++) { const v = fatores({ raj: s.raj[i] ?? 0, chuva: s.chuva[i] ?? 0, cape: s.cape[i] ?? 0, cod: s.cod[i] ?? 0, temp: s.temp[i] ?? 25 }); v[5] = fatorFogo(quente.get(k)?.size); lam[i] += lambdaHora(l, v, m) * w / tot; v.forEach((y, j) => { x[i][j] += y * w / tot; }); usado = Math.max(usado, i + 1); } }
  const s24 = lam.slice(0, 24), p24 = probabilidade(s24), nd = 1 - Math.exp(-l.falhas * l.km / 100 / 365 * Math.exp(m.b0));
  return { lam: lam.slice(0, usado), x: x.slice(0, usado), p24, vezes: p24 / nd, fogoKm: fk, prox: lam[0], pico: s24.indexOf(Math.max(...s24)) };
}

/* ---------- 8. Falta de energia na cidade, hora a hora ---------- */
/* Médias do Brasil em 2025 (ANEEL): 9,30 h sem energia e 4,66 interrupções por consumidor no ano */
export const DEC = 9.30, FEC = 4.66, U0 = DEC / 8760;
/* A rede leva horas para religar, então cada hora herda parte do tempo ruim das duas anteriores */
export function fatoresCidade(s, i) { const f = (k) => fatores({ raj: s.raj[k] ?? 0, chuva: s.chuva[k] ?? 0, cape: s.cape[k] ?? 0, cod: s.cod[k] ?? 0, temp: s.temp[k] ?? 25 }); let o = Array(6).fill(0), w = 0; [.5, .3, .2].forEach((p, d) => { if (i - d >= 0) { w += p; f(i - d).forEach((v, j) => { o[j] += p * v; }); } }); return o.map((v) => v / w); }
export const BETA_CID = [.9, .4, .25, .9, .15, 0]; // PREMISSA inicial, corrigida pelas faltas medidas nas distribuidoras
export const vezesCidade = (x, m) => Math.exp(lim((m?.b0 ?? 0) + x.reduce((s, v, j) => s + v * (m?.beta ?? BETA_CID)[j], 0), -4, 5));
export function preverCidade(s, m, n = 48) { return s.t.slice(0, n).map((t, i) => { const x = fatoresCidade(s, i), v = vezesCidade(x, m); return { t, x, vezes: v, p: 1 - Math.exp(-FEC / 8760 * v), sem10mil: Math.min(1e4, 1e4 * U0 * v), nivel: nivelVezes(v) }; }); }
