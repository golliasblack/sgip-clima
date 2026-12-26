// Lado do robô: guarda 24 h de raios, confere cada relato, junta por cidade e aprende. Nada que identifique a pessoa sai do arquivo cifrado.
import * as R from "../relatos.js";
const H = 36e5, DIA = 24 * H;
export function arquivarRaios(ctx, g, agora) { const c = ctx?.r ? ctx : { r: {} }; if (g) { const k = R.horaDe(agora - H / 2), o = c.r[k] ??= {}, s = {}; for (const [a, b, n] of g) { const q = R.celRaio(a, b); s[q] = (s[q] || 0) + n; } for (const [q, n] of Object.entries(s)) o[q] = Math.max(o[q] || 0, n); } const min = R.horaDe(agora - 27 * H); for (const k of Object.keys(c.r)) if (k < min) delete c.r[k]; c.quando = agora; return c; }
export const raiosNaHora = (ctx, h) => ctx?.r?.[h] ? Object.entries(ctx.r[h]).map(([k, n]) => { const [a, b] = k.split("_"); return [a / 4, b / 4, n]; }) : null;
/* Aceita ou recusa um relato. gente = d.rel do arquivo cifrado */
export function registrar(rel, id, x, agora) {
  const g = rel[id] ??= { r: [], c: {} }; g.r = g.r.filter((y) => y[0] > agora - 400 * DIA).slice(-300); if (g.r.filter((y) => y[3] > agora - DIA).length >= 12) return "limite"; if (g.r.some((y) => y[1] === x.cidade && Math.abs(y[0] - x.t) < 10 * 6e4)) return "repetido";
  const c = g.c[x.cidade], novaHora = !g.r.some((y) => y[1] === x.cidade && R.CONTA.has(y[2]) && R.horaDe(y[0]) === R.horaDe(x.t));
  /* O primeiro relato só liga o relógio: contá-lo inflaria o resultado, porque a pessoa só veio relatar por causa dele */
  if (!c) g.c[x.cidade] = { ini: x.t, ult: agora, e: [0, 0], k: [0, 0], uso: agora }; else { c.uso = agora; if (R.CONTA.has(x.tipo) && novaHora && x.t >= c.ini) c.k[x.forte ? 1 : 0]++; }
  g.r.push([x.t, x.cidade, x.tipo, agora]); return "ok";
}
/* Tempo de observação de cada pessoa. Quem some por 45 dias deixa de contar */
export function acompanhar(rel, taxa, agora) { for (const g of Object.values(rel)) for (const [cid, c] of Object.entries(g.c)) { const ate = Math.min(agora, c.uso + 45 * DIA); if (ate <= c.ult) continue; const q = taxa(+cid); if (q) c.e[q.forte ? 1 : 0] += q.leve * Math.min(24, (ate - c.ult) / H); c.ult = ate; } }
export const MIN_CIDADE = 3, MIN_BR = 30, MIN_PESSOAS = 10;
export function aprender(rel) {
  const cid = {}, br = { k: [0, 0], e: [0, 0], p: 0, n: 0 }; for (const g of Object.values(rel)) { br.p++; br.n += g.r.length; for (const [id, c] of Object.entries(g.c)) { const o = cid[id] ??= { p: 0, k: 0, e: 0 }, e = c.e[0] + c.e[1], teto = 3 + 5 * e, k = c.k[0] + c.k[1], w = k > teto ? teto / k : 1; /* uma pessoa sozinha não puxa a cidade */ o.p++; o.k += w * k; o.e += e; for (const i of [0, 1]) { br.k[i] += w * c.k[i]; br.e[i] += c.e[i]; } } }
  const f = {}; for (const [id, o] of Object.entries(cid)) if (o.p >= MIN_CIDADE) f[id] = +R.fator(o.k, o.e, 8).toFixed(2);
  const pronto = br.k[0] + br.k[1] >= MIN_BR && br.p >= MIN_PESSOAS; return { f, br: pronto ? [0, 1].map((i) => +R.fator(br.k[i], br.e[i], 15).toFixed(2)) : null, pessoas: br.p, relatos: br.n, faltam: [Math.max(0, Math.ceil(MIN_BR - br.k[0] - br.k[1])), Math.max(0, MIN_PESSOAS - br.p)] };
}
/* Público: por cidade e meia hora, só a contagem de pessoas e os sinais encontrados */
export function publicar(rel, analise, antes, agora) { const m = new Map(), velho = new Map((antes || []).map((x) => [x[0] + "|" + x[1], x])); for (const g of Object.values(rel)) { const visto = new Set(); for (const [t, c, tipo] of g.r) { const b = Math.floor(t / 18e5) * 18e5, k = c + "|" + b; if (t < agora - 7 * DIA || visto.has(k)) continue; visto.add(k); const o = m.get(k) || [c, b, 0, 0]; o[2]++; o[3] = Math.max(o[3], tipo); m.set(k, o); } } return [...m.values()].sort((a, b) => b[1] - a[1]).slice(0, 400).map((o) => { const v = velho.get(o[0] + "|" + o[1]); return [...o, o[1] > agora - 3 * H || !v ? analise(o[0], o[1] + 9e5) : v[4]]; }); }
