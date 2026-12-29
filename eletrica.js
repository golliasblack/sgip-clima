// Especialista elétrico: do cadastro da distribuidora (impedância de cada trecho, trafo, capacitor, carga) e das faltas por alimentador até a oscilação esperada em um ponto da rede.
import { distKm } from "./calculos.js";
/* Pontos da rede: lat, lon, R e X desde a subestação (ohm) e queda de tensão com a carga média (pu) */
export function abrirPontos(t) { const o = []; let i = 0, a = [0, 0, 0, 0, 0]; while (i < t.length) { for (let k = 0; k < 5; k++) { let r = 0, m = 1, c; do { c = t.charCodeAt(i++) - 63; r += (c & 31) * m; m *= 32; } while (c >= 32); a[k] += r % 2 ? -(r + 1) / 2 : r / 2; } o.push([a[0] / 1e4 + .00005, a[1] / 1e4 + .00005, a[2] / 50, a[3] / 50, a[4] / 2000]); } return o; }
/* Trecho mais próximo. nome: alimentador já identificado pelo traçado, para não confundir ruas vizinhas */
export function acharPonto(blocos, p, nome = null, raio = 3) {
  let b = null; const perto = new Map();
  for (const z of blocos) z.f.forEach((f, i) => { const tem = nome == null || f[0] === nome || f[1] === nome; for (const q of (z.pts ??= [])[i] ??= abrirPontos(z.p[i])) { if (Math.abs(q[0] - p[0]) > .03 || Math.abs(q[1] - p[1]) > .035) continue; const d = distKm(p, q); if (d > raio) continue; if (!(perto.get(f[0]) <= d)) perto.set(f[0], d); if (tem && (!b || d < b.d)) b = { d, z, i, q }; } });
  if (!b) return nome == null ? null : acharPonto(blocos, p, null, raio);
  const r = montar(b.z, b.i, b.q, b.d); r.vizinhos = [...perto].sort((x, y) => x[1] - y[1]).filter((x) => x[0] !== r.al.nome).slice(0, 3); return r;
}
function montar(z, i, q, d) {
  const f = z.f[i], B = z.b[f[3]];
  return { km: d, R: q[2], X: q[3], dv: q[4], lat: q[0], lon: q[1], vizinhos: [], al: { nome: f[0], cod: f[1], emp: f[2], kv: f[4], mw: f[5], km: f[6], kva: f[7], trafos: f[8], kvar: f[9], reg: f[10], alcance: f[11], semCabo: f[12], faltas: f[13], medido: !!f[14] }, barra: { nome: B[0], lat: B[1], lon: B[2], kv: B[3], kvAlta: B[4], mva: B[5], mw: B[6], kvar: B[7], al: B[8].map((x) => ({ nome: x[0], faltas: x[1], medido: !!x[2], z: Array.from({ length: x[3].length / 2 }, (_, k) => [x[3][2 * k] / 100, x[3][2 * k + 1] / 100]) })) } };
}
/* Barra de média tensão de uma subestação: o ponto fica na própria barra (R = X = 0). Com mais de um trafo, usa o de mais alimentadores */
export function acharBarra(blocos, p, raio = 1) {
  let m = null; for (const z of blocos) z.f.forEach((f, i) => { const B = z.b[f[3]]; if (B[1] == null || !B[8].length) return; const d = distKm(p, [B[1], B[2]]); if (d <= raio && (!m || d < m.d - .05 || d < m.d + .05 && B[8].length > m.B[8].length)) m = { d, z, i, B }; });
  if (!m) return null; const r = montar(m.z, m.i, [p[0], p[1], 0, 0, 0], m.d); r.al = { nome: null, emp: r.al.emp, kv: r.barra.kv, reg: 0, faltas: r.barra.al.reduce((s, x) => s + x.faltas, 0), medido: r.barra.al.every((x) => x.medido) }; return r;
}
/* Sem trafo no cadastro: divide a carga da subestação em trafos de até 40 MVA e reparte os alimentadores entre eles */
/* PREMISSAS: impedância percentual típica do trafo pela potência (o cadastro não traz), X/R 20; linha de 69 a 138 kV com 0,48 ohm/km e traçado 20% maior que a reta */
export const xTrafo = (mva) => mva < 5 ? .07 : mva < 12 ? .08 : mva < 28 ? .10 : .12;
/* Impedância equivalente até a barra de média tensão, em ohm. alta = { mva: curto na barra do ONS mais próxima, km } */
export function fonte(b, alta) {
  const kv = b.kv || 13.8, estim = !(b.mva > 0), tot = Math.max(10, 1.6 * (b.mw || 0)), n = estim ? Math.ceil(tot / 40) : 1, S = estim ? tot / n : b.mva, at = b.kvAlta >= 60 ? b.kvAlta : 138, zt = kv * kv / S * xTrafo(S), zl = alta ? .48 * 1.2 * Math.min(alta.km, 80) * (kv / at) ** 2 : 0, za = kv * kv / Math.max(200, alta?.mva || 2500), X = zt + zl + za, R = X / 20;
  return { R, X, mva: kv * kv / Math.hypot(R, X), trafo: S, estim, trafos: n, partes: { trafo: zt / X, linha: zl / X, sistema: za / X } };
}
const mod = (a) => Math.hypot(a[0], a[1]), soma = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
/* PREMISSAS: 80% das faltas são monofásicas e, entre fases, derrubam metade do que derruba a trifásica */
const MONO = .8, PROF = .5;
/* Tensão que resta no ponto (pu) para falta em zf. Fora do alimentador do ponto vale a barra; dentro, o trecho comum aos dois caminhos (PREMISSA: metade do menor) */
export function resta(zs, zf, zp = null) { const c = zp ? (mod(zf) < mod(zp) ? zf : zp).map((x) => x * .5) : [0, 0]; return mod(sub(zf, c)) / mod(soma(zs, zf)); }
export const LIM = [.9, .7, .5];
/* Fração das faltas de cada alimentador que leva o ponto abaixo de 90, 70 e 50% */
export function fracoes(pt, F, v0 = 1) { const zs = [F.R, F.X], zp = [pt.R, pt.X]; return pt.barra.al.map((a) => { const meu = a.nome === pt.al.nome, o = [0, 0, 0]; for (const z of a.z) { const v = resta(zs, z, meu ? zp : null); LIM.forEach((L, k) => { o[k] += (MONO * (v0 * (1 - PROF * (1 - v)) < L) + (1 - MONO) * (v0 * v < L)) / a.z.length; }); } return { nome: a.nome, faltas: meu ? a.faltas : a.faltas / (F.trafos || 1), medido: a.medido, meu, q: o }; }); }
/* CURTO: parte das faltas do histórico por alimentador que é curto-circuito provável (o histórico já exclui manutenção, cliente e transmissão) */
export const CURTO_AL = .72;
export function tensaoAntes(pt, carga = 1) { const q = pt.dv * carga; return pt.al.reg ? 1 : Math.min(1, Math.max(.95, 1.03 - q)); }
/* Oscilação esperada por ano, só da média tensão */
export function porAno(pt, F, carga = 1) { const f = fracoes(pt, F, tensaoAntes(pt, carga)), o = LIM.map((_, k) => CURTO_AL * f.reduce((s, x) => s + x.faltas * x.q[k], 0)); return { v90: o[0], v70: o[1], v50: o[2], al: f.map((x) => ({ ...x, n: CURTO_AL * x.faltas * x.q[0] })).sort((a, b) => b.n - a.n) }; }
/* Hora a hora: faltas do alimentador x multiplicador do clima e da medição + linhas do ONS que alcançam a subestação */
export function oscilacaoPonto(pt, F, prev, barraONS, riscoDaLinha, ajuste = null, carga = 1) {
  const a = porAno(pt, F, carga);
  return prev.map((x, i) => { const m = (x.faltas ?? x.vezes) / 8760; let t9 = 0, t7 = 0; for (const [l, q9, q7] of barraONS || []) { const lam = riscoDaLinha(l)?.[i] ?? 0; t9 += lam * q9 / 100; t7 += lam * q7 / 100; } const aj = ajuste?.(x) ?? 1, e = aj * (a.v90 * m + t9), s = aj * (a.v70 * m + t7); return { t: x.t, leve: e, grave: s, p: 1 - Math.exp(-e), pGrave: 1 - Math.exp(-s), rede: t9 }; });
}
/* Curto-circuito no ponto, X/R e triagem de ressonância: ordem = raiz(curto na barra / capacitores ligados à barra) */
export function noPonto(pt, F) {
  const z = [F.R + pt.R, F.X + pt.X], kv = pt.al.kv || pt.barra.kv, q = pt.barra.kvar / 1000, h = q > 0 ? Math.sqrt(F.mva / q) : null, perto = h && [5, 7, 11, 13].map((k) => [k, Math.abs(h - k) / k]).sort((a, b) => a[1] - b[1])[0];
  return { mva: kv * kv / mod(z), ka: kv / Math.sqrt(3) / mod(z), xr: z[1] / z[0], R: z[0], X: z[1], L: z[1] / (2 * Math.PI * 60) * 1000, ordem: h, risco: perto && perto[1] < .1 ? perto[0] : null, mvar: q };
}
/* Queda ao partir um motor direto na rede: corrente de partida de 6 vezes, fator de potência 0,3 */
export const partida = (np, cv) => { const S = 6 * cv * .7355 / .9 / .87 / 1000, kv2 = np.mva * Math.hypot(np.R, np.X); return S * (np.R * .3 + np.X * .954) / kv2; };
