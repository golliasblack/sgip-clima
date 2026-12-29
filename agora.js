// Previsão final por município: média local x clima x calibração ao vivo. Usado no robô e no navegador.
import { nivelVezes } from "./calculos.js";
/* mu = [id, média x 1e6, interrupções/ano, faltas de média tensão/ano por conjunto, clientes, empresa, causas, [oscilações abaixo de 90% e de 70% por ano na média tensão]] */
export function preverMunicipio(mu, k, malha, mod, i0, n = 48) {
  const fd = malha.fd?.[k], fx = malha.fx?.[k]; if (!fx || !mu) return null; const u = mu[1] / 1e6, cal = mod.empresas?.[mu[5]] ?? 1, ag = mod.agora?.[malha.c[k][0] + "_" + malha.c[k][1] + "|" + mu[5]], T0 = mod.hora ? malha.t.indexOf(mod.hora) : i0, o = [];
  for (let i = 0; i < n && i0 + i < fx.length; i++) {
    const h = i0 + i - T0, w = ag && h >= 0 ? (mod.pesos?.[Math.min(h, mod.pesos.length - 1)] ?? 0) : 0, v = Math.min(80, fx[i0 + i] / 100 * cal * (w ? ag ** w : 1)), p = Math.min(.9, u * v), f = faixa(mod, v);
    o.push({ t: malha.t[i0 + i], vezes: v, sem10mil: 1e4 * p, p10: 1e4 * p * f[0], p90: Math.min(9999, 1e4 * p * f[1]), nivel: nivelVezes(v), pNova: 1 - Math.exp(-mu[2] / 8760 * v ** (mod.expNova ?? 1)), ...(fd?.[i0 + i] != null && { faltas: Math.min(60, fd[i0 + i] / 100 * (ag && h >= 0 ? (cal * ag) ** (mod.pesosFaltas?.[h] ?? 0) : 1)) }) });
  } return o;
}
/* Faixa 10-90% medida no teste, por classe de multiplicador previsto */
export function faixa(mod, v) { const q = mod.faixas; if (!q?.length) return [.2, 2.2]; let b = q[0]; for (const x of q) if (v >= x[0]) b = x; return [b[1], b[2]]; }
/* Afundamentos de tensão (VTCD) por hora: faltas na média tensão da própria subestação + faltas nas linhas do ONS que alcançam a barra */
export const CURTO = .65; // ANEEL 2018-2026: 48% das faltas de média tensão têm causa externa conhecida (raio, vento, árvore, animal, batida, fogo) e 17% são falha de equipamento
export function sagLocal(sccMVA = 180, kv = 13.8, z = .5, km = 12) { const zs = kv * kv / sccMVA; let a = 0, b = 0; const N = 60; for (let i = 0; i < N; i++) { const zf = z * km * (i + .5) / N, r = zs / (zs + zf); a += .8 * (1 - .5 * r < .9) + .2 * (1 - r < .9); b += .8 * (1 - .5 * r < .7) + .2 * (1 - r < .7); } return [a / N, b / N]; }
export function afundamentos(mu, prev, barra, riscoDaLinha, expNova = 1, ajuste = null) {
  const L = sagLocal(), base = mu[3] / 8760 * CURTO;
  const y9 = mu[7] ? mu[7][0] / 8760 : base * L[0], y7 = mu[7] ? mu[7][1] / 8760 : base * L[1]; // mu[7]: oscilações por ano na média tensão, calculadas com a rede real (eletrica.js)
  return prev.map((x, i) => { const m = x.faltas ?? x.vezes ** expNova; let t9 = 0, t7 = 0; for (const [l, q9, q7] of barra || []) { const lam = riscoDaLinha(l)?.[i] ?? 0; t9 += lam * q9 / 100; t7 += lam * q7 / 100; } const aj = ajuste?.(x) ?? 1, e = aj * (m * y9 + t9), s = aj * (m * y7 + t7); return { t: x.t, leve: e, grave: s, p: 1 - Math.exp(-e), pGrave: 1 - Math.exp(-s), rede: t9 }; });
}
/* Ajuste aprendido com os relatos: o da cidade, se houver gente suficiente; senão, o do país por tipo de hora (calma ou com tempo ruim) */
export const ajusteOsc = (osc, id) => osc?.f?.[id] ? () => osc.f[id] : osc?.br ? (x) => osc.br[x.vezes >= 3 ? 1 : 0] : null;
