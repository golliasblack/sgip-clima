// Afundamento de tensão na rede do ONS pelo método das posições de falta (matriz Zbarra, só reatâncias, base 100 MVA).
import { distKm, classe, CLASSES } from "./calculos.js";
const quad = (p) => Math.floor(p[0] * 5) + "_" + Math.floor(p[1] * 5);
function vizinhos(m, p) { const a = Math.floor(p[0] * 5), b = Math.floor(p[1] * 5), o = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) o.push(...(m.get((a + i) + "_" + (b + j)) || [])); return o; }
/* PREMISSAS: transformação de 600 MVA por par de tensões sem cadastro, X = 12%; máquina X'' + trafo elevador = 0,37 pu na própria base; inversores (eólica e solar) não contam */
export const X_MAQ = .37, X_TRAFO = .12, MVA_TRAFO = 600;
export function montar(rede, usinas) {
  const nos = [], ix = new Map(), locais = new Map(), se = [], onde = (p) => { let b = null, d = 3; for (const s of vizinhos(locais, p)) { const x = distKm(s.p, p); if (x < d) { d = x; b = s; } } if (!b) { b = { p, id: se.length, kv: new Map() }; se.push(b); const k = quad(p); locais.has(k) ? locais.get(k).push(b) : locais.set(k, [b]); } return b; };
  for (const s of rede.subestacoes) onde([s[1], s[2]]);
  const no = (p, kv) => { const s = onde(p), c = Math.round(kv); if (!s.kv.has(c)) { s.kv.set(c, nos.length); nos.push({ p: s.p, kv: c, se: s.id }); } return s.kv.get(c); }, lin = [];
  rede.linhas.forEach((l, i) => { if (l.cc) return; const a = no(l.g[0], l.kv), b = no(l.g.at(-1), l.kv); if (a === b) return; const x = l.X > 0 ? l.X / 100 : CLASSES[classe(l.kv)].x * l.km / (l.kv ** 2 / 100); lin.push({ i, a, b, x: Math.max(1e-4, x) }); });
  const n = nos.length, Y = Array.from({ length: n }, () => new Float64Array(n)), liga = (a, b, x) => { const y = 1 / x; Y[a][a] += y; Y[b][b] += y; Y[a][b] -= y; Y[b][a] -= y; };
  for (const l of lin) liga(l.a, l.b, l.x);
  for (const s of se) { const v = [...s.kv].sort((a, b) => b[0] - a[0]); for (let i = 1; i < v.length; i++) liga(v[i - 1][1], v[i][1], X_TRAFO * 100 / MVA_TRAFO); }
  let ger = 0; for (const u of usinas) { let b = null, d = 60; nos.forEach((o, i) => { const x = Math.abs(o.p[0] - u[0]) > .8 ? 999 : distKm(o.p, u); if (x < d - .01) { d = x; b = i; } }); if (b != null) { Y[b][b] += u[2] / 100 / X_MAQ; ger += u[2]; } }
  for (let i = 0; i < n; i++) Y[i][i] += 1e-3; // evita ilha sem fonte
  return { nos, lin, Y, ger, se };
}
/* Inversa de matriz simétrica definida positiva por Cholesky */
export function inverter(A) {
  const n = A.length, L = A.map((r) => Float64Array.from(r));
  for (let j = 0; j < n; j++) { const Lj = L[j]; for (let i = j; i < n; i++) { const Li = L[i]; let s = Li[j]; for (let k = 0; k < j; k++) s -= Li[k] * Lj[k]; if (i === j) { if (s <= 0) throw new Error("matriz singular"); Lj[j] = Math.sqrt(s); } else Li[j] = s / Lj[j]; } }
  const Z = Array.from({ length: n }, () => new Float64Array(n)), y = new Float64Array(n);
  for (let c = 0; c < n; c++) { y.fill(0); for (let i = c; i < n; i++) { const Li = L[i]; let s = i === c ? 1 : 0; for (let k = c; k < i; k++) s -= Li[k] * y[k]; y[i] = s / Li[i]; } for (let i = n - 1; i >= c; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * Z[c][k]; Z[c][i] = s / L[i][i]; } for (let i = c; i < n; i++) Z[i][c] = Z[c][i]; }
  return Z;
}
/* PREMISSA: 80% das faltas são monofásicas, com 35% da profundidade da trifásica depois dos transformadores */
const MONO = .8, PROF = .35;
/* Para cada barra: linhas cuja falta derruba a tensão, com a fração das faltas abaixo de 90% e de 70% */
export function vulnerabilidade({ nos, lin }, Z, barras, pontos = 9) {
  const o = new Map(barras.map((b) => [b, []]));
  for (const l of lin) { const { a, b, x } = l; const pp = Array.from({ length: pontos }, (_, k) => { const f = (k + .5) / pontos; return [f, (1 - f) ** 2 * Z[a][a] + f * f * Z[b][b] + 2 * f * (1 - f) * Z[a][b] + f * (1 - f) * x]; });
    for (const j of barras) { let q9 = 0, q7 = 0; for (const [f, zpp] of pp) { const r = ((1 - f) * Z[a][j] + f * Z[b][j]) / zpp, v3 = 1 - r, v1 = 1 - PROF * r; q9 += (v1 < .9 ? MONO : 0) + (v3 < .9 ? 1 - MONO : 0); q7 += (v1 < .7 ? MONO : 0) + (v3 < .7 ? 1 - MONO : 0); } q9 /= pontos; q7 /= pontos; if (q9 >= .15) o.get(j).push([l.i, Math.round(100 * q9), Math.round(100 * q7)]); } }
  return o;
}
/* Curto-circuito trifásico da barra, em MVA */
export const scc = (Z, i) => 100 / Z[i][i];
