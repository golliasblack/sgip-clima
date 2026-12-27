// Previsor de clientes sem luz: árvores de decisão (LightGBM) treinadas com as interrupções da ANEEL.
// Usado pelo robô. O resultado é um multiplicador sobre a média de cada município.
const erf = (x) => { const t = 1 / (1 + .3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
/* Fragilidade mecânica: chance relativa de poste, cabo ou árvore ceder com a rajada (lognormal, mediana 90 km/h) */
export const fragilidade = (raj) => .5 * (1 + erf(Math.log(Math.max(raj, 1) / 90) / .30 / Math.SQRT2));
export const CAMPOS = ["raj", "raj3", "raj6", "raj12", "raj24", "chuva", "ch3", "ch6", "ch24", "ch72", "cape", "cape6", "tr", "tr6", "tr24", "tmx", "temp", "ur", "li", "li6", "pr", "dp3", "dp24", "solo", "frag", "frage6", "frage24", "tre6", "ds", "dc", "hr", "mes", "cla", "clo", "lu"];
/* Uma linha de atributos por hora da série. s: { t, temp, ur, chuva, raj, dir, cape, cod, pr, solo, li }; lu: log da média local */
export function atributos(s, la, lo, lu) {
  const N = s.t.length, tr = s.cod.map((c) => c >= 95 ? 1 : 0), fr = s.raj.map((v) => fragilidade(v ?? 0)), num = (v) => v == null ? NaN : v;
  const jan = (a, i, n, f, z) => { let o = z; for (let k = Math.max(0, i - n + 1); k <= i; k++) if (a[k] != null) o = f(o, a[k]); return o; }, mx = (a, i, n) => { const v = jan(a, i, n, Math.max, -Infinity); return v === -Infinity ? NaN : v; }, mn = (a, i, n) => { const v = jan(a, i, n, Math.min, Infinity); return v === Infinity ? NaN : v; }, so = (a, i, n) => jan(a, i, n, (x, y) => x + y, 0);
  const estoque = (v, T) => { const a = Math.exp(-1 / T), o = []; let e = v[0]; for (let i = 0; i < N; i++) { if (i) e = a * e + (1 - a) * v[i]; o.push(e / (1 - a)); } return o; }, e6 = estoque(fr, 6), e24 = estoque(fr, 24), t6 = estoque(tr, 6);
  return s.t.map((t, i) => { const r = (s.dir[i] ?? 0) * Math.PI / 180; return [num(s.raj[i]), mx(s.raj, i, 3), mx(s.raj, i, 6), mx(s.raj, i, 12), mx(s.raj, i, 24), num(s.chuva[i]), so(s.chuva, i, 3), so(s.chuva, i, 6), so(s.chuva, i, 24), so(s.chuva, i, 72), num(s.cape[i]), mx(s.cape, i, 6), tr[i], so(tr, i, 6), so(tr, i, 24), mx(s.temp, i, 24), num(s.temp[i]), num(s.ur[i]), num(s.li[i]), mn(s.li, i, 6), num(s.pr[i]), i >= 3 ? num(s.pr[i]) - num(s.pr[i - 3]) : NaN, i >= 24 ? num(s.pr[i]) - num(s.pr[i - 24]) : NaN, num(s.solo[i]), fr[i], e6[i], e24[i], t6[i], Math.sin(r), Math.cos(r), +t.slice(11, 13), +t.slice(5, 7), la, lo, lu]; });
}
/* Árvore: f = atributo, c = corte, e/d = filhos (negativo = folha), v = valores, z = para onde vai o dado ausente */
export function pontuar(m, x) { let s = 0; for (const a of m.arvores) { let n = 0; if (!a.f.length) { s += a.v[0]; continue; } while (n >= 0) { const v = Math.fround(x[a.f[n]]); n = (Number.isNaN(v) ? a.z[n] : v <= a.c[n]) ? a.e[n] : a.d[n]; } s += a.v[~n]; } return s; }
/* As árvores preveem log(1 + multiplicador) */
export function multiplicadores(m, s, la, lo, lu) { return atributos(s, la, lo, lu).map((x) => Math.min(60, m.cal * (m.saida === "exp" ? Math.exp(pontuar(m, x)) : Math.max(.02, Math.exp(pontuar(m, x)) - .98)))); }
