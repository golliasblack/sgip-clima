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
export function completar(l) {
  const c = CLASSES[classe(l.kv)], cabo = CABOS[l.cabo || c.cabo] || CABOS.Drake;
  return { carga: 0, fp: l.kv >= 69 ? .98 : .95, vs: 1.03, scc: l.kv >= 230 ? 8000 : l.kv >= 69 ? 2500 : 200, tmax: 75, ...l, x: l.x ?? c.x, b: (l.b ?? c.b) * (1 - (l.comp ?? (l.kv >= 345 && l.km > 200 ? .7 : 0))), n: l.n ?? c.n, r: l.r ?? cabo.r, d: l.d ?? cabo.d, falhas: l.falhas ?? c.falhas };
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
export const cargaHora = (MW, hora, T) => MW * CURVA[hora] * (1 + .012 * Math.max(0, T - 24));

/* ---------- 3. Probabilidade de falha: Poisson com clima, aprendizado bayesiano ---------- */
export const FATORES = ["Rajada", "Chuva", "Instabilidade (CAPE)", "Trovoada", "Calor", "Queimada próxima"];
export const BETA0 = [1.1, .5, .6, 1.6, .3, 1.4]; // PREMISSA: pesos iniciais, corrigidos pelos eventos registrados
const DP = [.5, .4, .4, .6, .3, .6];
export const fatores = (h, fogoKm = null) => [Math.max(0, (h.raj - 40) / 25), Math.min(3, h.chuva / 10), Math.min(3, h.cape / 1500), h.cod >= 95 ? 1 : 0, Math.max(0, (h.temp - 33) / 5), fogoKm != null && fogoKm < 5 ? 1 - fogoKm / 5 : 0];
export const lambdaHora = (linha, x, m = { b0: 0, beta: BETA0 }) => linha.falhas * linha.km / 100 / 8760 * Math.exp(lim(m.b0 + x.reduce((s, v, i) => s + v * m.beta[i], 0), -4, 6));
export const probabilidade = (lambdas) => 1 - Math.exp(-lambdas.reduce((a, b) => a + b, 0));
/* Regressão de Poisson bayesiana (MAP). dias: [{ x:[6], base: falhas esperadas no dia sem clima, y: falhas }] */
export function treinar(dias) {
  const th = [0, ...BETA0], dp = [.8, ...DP], pri = [0, ...BETA0], G = Array(7).fill(0);
  for (let it = 0; it < 1500; it++) {
    const g = th.map((t, j) => -(t - pri[j]) / dp[j] ** 2);
    for (const d of dias) { const mu = d.base * Math.exp(lim(th[0] + d.x.reduce((s, v, i) => s + v * th[i + 1], 0), -4, 6)), e = d.y - mu; g[0] += e; d.x.forEach((v, i) => { g[i + 1] += e * v; }); }
    g.forEach((v, j) => { G[j] += v * v; th[j] += .08 * v / (Math.sqrt(G[j]) + 1e-9); if (j) th[j] = Math.max(0, th[j]); });
  }
  const m = { b0: th[0], beta: th.slice(1) }, y = dias.reduce((s, d) => s + d.y, 0);
  const brier = (mm) => dias.length ? dias.reduce((s, d) => { const p = 1 - Math.exp(-d.base * Math.exp(lim(mm.b0 + d.x.reduce((q, v, i) => q + v * mm.beta[i], 0), -4, 6))); return s + (p - Math.min(1, d.y)) ** 2; }, 0) / dias.length : null;
  return { ...m, n: dias.length, eventos: y, brier: brier(m), brierInicial: brier({ b0: 0, beta: BETA0 }), maduro: dias.length >= 60 && y >= 5 };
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
  const l = completar(linhaCrua), m = opc.modelo || { b0: 0, beta: BETA0 }, N = Math.min(s.t.length, 48), horas = [];
  for (let i = 0; i < N; i++) {
    const hora = +s.t[i].slice(11, 13), h = { temp: s.temp[i] ?? 25, chuva: s.chuva[i] ?? 0, vento: s.vento[i] ?? 5, raj: s.raj[i] ?? 0, cape: s.cape[i] ?? 0, cod: s.cod[i] ?? 0, sol: 900 * Math.max(0, Math.sin((hora - 6) * Math.PI / 12)) };
    const x = fatores(h, opc.fogoKm), lam = lambdaHora(l, x, m), o = { t: s.t[i], h, x, lam };
    if (l.carga > 0) {
      const MW = cargaHora(l.carga, hora, h.temp), w = Math.max(.3, h.vento / 3.6), f0 = fluxo(l, MW, 50);
      o.tc = Math.min(250, tempCondutor(Math.min(f0.amp / l.n, 3000), l.r, l.d, h.temp, w, 45, h.sol)); const f = fluxo(l, MW, Math.min(o.tc, 150));
      o.mw = MW; o.v = f.v; o.queda = f.queda; o.ok = f.ok; o.amp = f.amp; o.capacidade = ampacidade(l.r, l.d, l.tmax, h.temp, w, 45, h.sol) * l.n;
      o.uso = o.amp / o.capacidade; o.faixa = f.ok ? faixaTensao(l.kv, f.v) : "crítica"; o.mc = monteCarloTensao(l, h, hora, opc.n ?? 120, opc.sig, 7 + i);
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
export function nivelRede(a) {
  const q = a.pior == null ? null : a.horas[a.pior], uso = Math.max(0, ...a.horas.map((o) => o.uso ?? 0));
  if (a.vezes >= 12 || q?.faixa === "crítica" || uso > 1) return 3; if (a.vezes >= 5 || q?.faixa === "precária" || uso > .9) return 2; return a.vezes >= 2 ? 1 : 0;
}
export const NIVEIS = ["Normal", "Atenção", "Alto", "Crítico"];
export function distKm(a, b) { const r = Math.PI / 180, h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); }
