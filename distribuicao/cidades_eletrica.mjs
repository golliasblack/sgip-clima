// Oscilações por ano na média tensão de cada cidade: média dos alimentadores a até 6 km da sede, com a rede e as faltas reais. Uso: node cidades_eletrica.mjs PASTA_ELETRICA vtcd.json
import fs from "node:fs"; import * as E from "../eletrica.js"; import * as C from "../calculos.js";
const D = process.argv[2] + "/c/", barras = Object.values(JSON.parse(fs.readFileSync(process.argv[3])).barras), M = JSON.parse(fs.readFileSync("municipios.json")), cid = new Map(JSON.parse(fs.readFileSync("cidades.json")).map((c) => [c[0], c])), cache = new Map(), ler = (k) => { if (!cache.has(k)) { cache.set(k, fs.existsSync(D + k + ".json") ? JSON.parse(fs.readFileSync(D + k + ".json")) : null); if (cache.size > 400) cache.delete(cache.keys().next().value); } return cache.get(k); };
let ok = 0; const soma = [0, 0], V = [];
M.m.sort((a, b) => { const p = cid.get(a[0]), q = cid.get(b[0]); return p && q ? Math.floor(p[3]) - Math.floor(q[3]) || p[4] - q[4] : 0; });
for (const m of M.m) {
  const c = cid.get(m[0]); m.length = 7; if (!c) continue; const la = c[3], lo = c[4], B = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const z = ler((Math.floor(la * 4) + i) + "_" + (Math.floor(lo * 4) + j)); if (z) B.push(z); }
  for (const raio of [6, 25]) {
    const A = new Map(); for (const z of B) z.f.forEach((f, i) => { if (f[4] >= 30 || !(f[7] > 0)) return; for (const q of (z.pts ??= [])[i] ??= E.abrirPontos(z.p[i])) { if (Math.abs(q[0] - la) > raio / 110 || C.distKm(q, [la, lo]) > raio) continue; const k = f[2] + "|" + f[1], o = A.get(k) || { z, f, n: 0, q: [] }; o.n++; if (o.n % 7 === 1) o.q.push(q); A.set(k, o); } });
    let w = 0, s = [0, 0]; for (const { z, f, q } of A.values()) { const b = z.b[f[3]]; let d = 1e9, x = null; for (const y of barras) if (Math.abs(y[0] - la) < 3) { const k = C.distKm([b[1] ?? la, b[2] ?? lo], y); if (k < d) { d = k; x = y; } } for (const p of q.slice(0, 6)) { const pt = E.acharPonto([z], p, f[0], 1); if (!pt) continue; const r = E.porAno(pt, E.fonte(pt.barra, x && { mva: x[3], km: d })), g = f[7] / Math.min(6, q.length); w += g; s[0] += g * r.v90; s[1] += g * r.v70; } }
    if (w > 0) { m[7] = [+(s[0] / w).toFixed(1), +(s[1] / w).toFixed(1)]; ok++; soma[0] += m[4] * m[7][0]; soma[1] += m[4]; V.push(m[7][0]); break; }
  }
}
M.m.sort((a, b) => a[0] - b[0]); V.sort((a, b) => a - b); fs.writeFileSync("municipios.json", JSON.stringify(M)); console.log("cidades com rede", ok, "de", M.m.length, "média por cliente", (soma[0] / soma[1]).toFixed(1), "p5/50/95", V[Math.floor(.05 * ok)], V[Math.floor(.5 * ok)], V[Math.floor(.95 * ok)]);
