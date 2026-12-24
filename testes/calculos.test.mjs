import test from "node:test"; import assert from "node:assert/strict"; import * as C from "../calculos.js";
const perto = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t, `${m || ""} ${a} != ${b}`);
test("IEEE 738: cabo Drake, 40 °C, 0,61 m/s, 100 °C dá cerca de 1.000 A", () => {
  const q = C.trocaTermica(100, 40, .61, .02814, 90, 1000, .5, .5); perto(q.conv, 82, 4, "conv"); perto(q.rad, 24.4, 3, "rad");
  const I = Math.sqrt((q.conv + q.rad - q.solar) / 9.39e-5); perto(I, 994, 45, "I");
});
test("temperatura do condutor inverte a ampacidade", () => { const I = C.ampacidade(.0728, .02814, 75, 30, 1, 90, 800); perto(C.tempCondutor(I, .0728, .02814, 30, 1, 90, 800), 75, .1); });
test("queda de tensão bate com a fórmula RP+XQ em linha curta", () => {
  const l = C.completar({ kv: 13.8, km: 5, carga: 4, fp: .92, b: 0, vs: 1 }), f = C.fluxo(l, 4, 50), R = l.r * (1 + .00403 * 30) * 5, X = l.x * 5, Q = 4 * Math.tan(Math.acos(.92));
  perto(f.queda, 100 * (R * 4 + X * Q) / 13.8 ** 2, .5);
});
test("carga impossível é sinalizada como colapso", () => { assert.equal(C.fluxo(C.completar({ kv: 13.8, km: 60 }), 40).ok, false); });
test("linha longa sem carga sobe a tensão (efeito Ferranti)", () => { assert.ok(C.fluxo(C.completar({ kv: 500, km: 300, vs: 1, comp: 0 }), 0).v > 1.01); assert.equal(C.faixaTensao(500, 1.22), "crítica"); });
test("afundamento: falta perto é pior que longe; monofásica é mais branda", () => { const l = C.completar({ kv: 138, km: 80 }); assert.ok(C.afundamento(l, .1, "3f") < C.afundamento(l, .9, "3f")); assert.ok(C.afundamento(l, .5, "1f") > C.afundamento(l, .5, "3f")); });
test("treino recupera o peso da trovoada e sem dados mantém o inicial", () => {
  const r = C.sorteio(3), d = []; for (let i = 0; i < 1500; i++) { const t = r() < .3 ? 1 : 0, mu = .02 * Math.exp(3 * t); d.push({ x: [0, 0, 0, t, 0, 0], base: .02, y: r() < 1 - Math.exp(-mu) ? 1 : 0 }); }
  const m = C.treinar(d); perto(m.beta[3], 2.9, .4); assert.ok(m.brier < m.brierInicial); C.treinar([]).beta.forEach((b, i) => perto(b, C.BETA0[i], .01));
});
test("tempestade aumenta a probabilidade e o nível", () => {
  const s = (raj, ch, cape, cod) => ({ t: Array.from({ length: 48 }, (_, i) => `2026-12-${24 + Math.floor(i / 24)}T${String(i % 24).padStart(2, "0")}:00`), temp: Array(48).fill(28), chuva: Array(48).fill(ch), vento: Array(48).fill(10), raj: Array(48).fill(raj), cape: Array(48).fill(cape), cod: Array(48).fill(cod) });
  const l = { kv: 138, km: 60, carga: 50 }, a = C.analisar(l, s(15, 0, 0, 0)), b = C.analisar(l, s(90, 20, 2500, 95)); assert.ok(a.p24 < b.p24 && b.p24 < 1); assert.equal(C.nivelRede(b), 3); assert.equal(C.nivelRede(a), 0, JSON.stringify([a.vezes, a.horas[a.pior].queda, a.horas[a.pior].uso]));
  const h = a.horas[18]; assert.ok(h.mc.p10 <= h.mc.p50 && h.mc.p50 <= h.mc.p90);
});
