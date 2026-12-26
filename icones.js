// Ícones próprios do SGIP Clima, desenhados em vetor na hora, para ficarem nítidos em qualquer tela.
export const FAIXAS_KV = [[600, "#ff6fae", "600 a 800 kV"], [500, "#ff9f45", "500 e 525 kV"], [345, "#ffe05c", "345 a 440 kV"], [230, "#55c7ff", "230 kV"], [80, "#86e8a8", "88 a 220 kV"], [60, "#cdb0ff", "69 kV"], [20, "#ff6b5e", "23, 33 e 34,5 kV"], [0, "#f5f0dc", "13,8 kV e menores"], [0, "#c9d6ea", "Sem dado"]];
export const SEM_KV = 8, faixaKv = (kv) => kv >= 600 ? 0 : kv >= 500 ? 1 : kv >= 345 ? 2 : kv >= 230 ? 3 : kv >= 80 ? 4 : kv >= 60 ? 5 : kv >= 20 ? 6 : 7;
export const TIPOS = [["Hidrelétrica", "#1689d6"], ["Térmica", "#d9622b"], ["Nuclear", "#8a56d8"], ["Eólica", "#16a394"], ["Solar", "#e0a100"]];
const P = {
  raio: "M13.5 1.5 4.5 13.5h6L9 22.500 19 9.500h-6.500z", gota: "M12 2.500C8.500 7.500 6 10.800 6 14.300a6 6 0 0 0 12 0C18 10.800 15.500 7.500 12 2.500z",
  chama: "M12 2c.6 3.600 5.500 6 5.500 11.300A5.600 5.600 0 0 1 12 19a5.600 5.600 0 0 1-5.500-5.700c0-2.300 1.200-3.900 2.400-5.300.3 1.600 1 2.500 1.900 2.900C10.500 7.600 10.700 4.500 12 2z", fabrica: "M3 20V11l5 3v-3l5 3V4h3.200l.8 10h4v6z"
};
const linha = (c, d, w = 2) => { c.lineWidth = w; c.stroke(new Path2D(d)); }, cheio = (c, d) => c.fill(new Path2D(d));
const GLIFO = {
  se: (c) => { c.lineWidth = 2.700; for (const x of [8.700, 15.300]) { c.beginPath(); c.arc(x, 12, 5.400, 0, 7); c.stroke(); } linha(c, "M0.500 12h2.500M21 12h2.500", 2.700); },
  us0: (c) => { cheio(c, "M4 3.500h16v3H4z"); for (const x of [5, 10.300, 15.600]) cheio(c, `M${x} 7.500h3.400v7H${x}z`); linha(c, "M3 18c2-1.800 4-1.800 6 0s4 1.800 6 0 4-1.800 6 0M3 21.800c2-1.800 4-1.800 6 0s4 1.800 6 0 4-1.800 6 0", 1.700); },
  us1: (c) => { cheio(c, P.fabrica); }, us2: (c) => { c.beginPath(); c.arc(12, 12, 2.200, 0, 7); c.fill(); for (const a of [0, 60, 120]) { c.save(); c.translate(12, 12); c.rotate(a * Math.PI / 180); c.lineWidth = 1.600; c.beginPath(); c.ellipse(0, 0, 9.500, 3.800, 0, 0, 7); c.stroke(); c.restore(); } },
  us3: (c) => { linha(c, "M12 11v11.500", 2.200); for (const a of [0, 120, 240]) { c.save(); c.translate(12, 10); c.rotate(a * Math.PI / 180); cheio(c, "M-1.300 0C-2 -4 -.8 -7.500 .4 -9.300 1.600 -6 1.700 -3 1.200 0z"); c.restore(); } },
  us4: (c) => { cheio(c, "M4.500 11h15l2.500 9.500H2z"); c.globalCompositeOperation = "destination-out"; linha(c, "M8.800 11 7.600 20.500M15.200 11l1.200 9.500M3 15.600h18", 1.200); c.globalCompositeOperation = "source-over"; c.beginPath(); c.arc(12, 5, 2.600, 0, 7); c.fill(); linha(c, "M5.500 5h2.300M16.200 5h2.300", 1.500); },
  cam: (c) => { cheio(c, "M2.500 7h12v10h-12zM15.500 11l6-3.500v9l-6-3.500z"); }, fogo: (c) => cheio(c, P.chama), rio: (c) => linha(c, "M2.500 8c3-2.800 6-2.800 9.500 0s6.500 2.800 9.500 0M2.500 13c3-2.800 6-2.800 9.500 0s6.500 2.800 9.500 0M2.500 18c3-2.800 6-2.800 9.500 0s6.500 2.800 9.500 0", 2.200), aviso: (c) => { linha(c, "M12 3 22 20.500H2z", 2.200); linha(c, "M12 9.500v5M12 17v.8", 2.200); }
};
const E = 2; // densidade
function tela(w, h) { const t = document.createElement("canvas"); t.width = w * E; t.height = h * E; const c = t.getContext("2d"); c.scale(E, E); c.lineJoin = c.lineCap = "round"; return [t, c]; }
function glifo(c, k, x, y, s, cor) { const [t, g] = tela(24, 24); g.fillStyle = g.strokeStyle = cor; GLIFO[k](g); c.drawImage(t, x - s / 2, y - s / 2, s, s); }
function placa(fundo, borda, k, cor, { redondo = false, selo = null, tam = 32 } = {}) {
  const m = 4, [t, c] = tela(tam + 2 * m + 4, tam + 2 * m + 4), a = m + 1, q = redondo ? tam / 2 : 8; c.save(); c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = 5; c.shadowOffsetY = 1.500; c.fillStyle = fundo; c.beginPath(); c.roundRect(a, a, tam, tam, q); c.fill(); c.restore(); c.lineWidth = 2.200; c.strokeStyle = borda; c.beginPath(); c.roundRect(a, a, tam, tam, q); c.stroke(); glifo(c, k, a + tam / 2, a + tam / 2, tam * .68, cor);
  if (selo) { const x = a + tam - 2, y = a + 2; c.fillStyle = selo; c.strokeStyle = "#fff"; c.lineWidth = 1.500; c.beginPath(); c.arc(x, y, 6.500, 0, 7); c.fill(); c.stroke(); c.strokeStyle = "#fff"; c.lineWidth = 2; c.beginPath(); if (selo === "#c8102e") { c.moveTo(x - 3, y); c.lineTo(x + 3, y); } else { c.moveTo(x, y - 3.200); c.lineTo(x, y + .6); c.moveTo(x, y + 3.200); c.lineTo(x, y + 3.300); } c.stroke(); } return t;
}
const ONDA = "M1.500 12h4l3-8 4.500 16 4-11 1.500 3h4";
function pilula(texto, fundo, cor, onda) {
  const F = "700 13px Inter, 'Segoe UI', system-ui, sans-serif", [, m] = tela(1, 1); m.font = F; const w = Math.ceil(m.measureText(texto).width) + 27, h = 22, [t, c] = tela(w + 8, h + 8); c.save(); c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = 5; c.shadowOffsetY = 1.500; c.fillStyle = fundo; c.beginPath(); c.roundRect(4, 3, w, h, 11); c.fill(); c.restore(); c.lineWidth = 1.800; c.strokeStyle = "#fff"; c.beginPath(); c.roundRect(4, 3, w, h, 11); c.stroke(); c.save(); c.translate(7, 5.500); c.scale(.72, .72); if (onda) { c.strokeStyle = cor; c.lineWidth = 3; c.lineJoin = "round"; c.stroke(new Path2D(ONDA)); } else { c.fillStyle = cor; c.fill(new Path2D(P.raio)); } c.restore(); c.font = F; c.fillStyle = cor; c.textBaseline = "middle"; c.fillText(texto, 23, h / 2 + 4); return t;
}
export const COR_FALTA = [["#ffd84a", "#2a1f00"], ["#ff8f3c", "#2a1200"], ["#d61f45", "#ffffff"]];
/* id: se|faixa, us|tipo|estado, falta|texto|cor, cam, fogo, rio|nível, aviso */
export function desenhar(id) {
  const [k, a, b] = id.split("|"); if (k === "se") return placa(FAIXAS_KV[a][1], "#0b1224", "se", "#0b1224"); if (k === "us") return placa(b === "x" ? "#3b4254" : TIPOS[a][1], "#fff", "us" + a, "#fff", { redondo: true, selo: b === "x" ? "#c8102e" : b === "a" ? "#e08a00" : null }); if (k === "falta") return pilula(a, ...COR_FALTA[b]);
  if (k === "onda") return pilula(a, "#7b2ff2", "#fff", true);
  if (k === "cam") return placa("#fff", "#1f8fd0", "cam", "#0d1529", { tam: 26 }); if (k === "fogo") return placa("#ff6a2b", "#fff", "fogo", "#fff", { redondo: true, tam: 24 }); if (k === "rio") return placa(["#1aa3b8", "#5f7d8c", "#e08a00", "#e8590c", "#c8102e"][a], "#fff", "rio", "#fff", { redondo: true, tam: 26 }); if (k === "aviso") return placa("#7c3aed", "#fff", "aviso", "#fff", { tam: 28 }); return null;
}
export const comoImagem = (id) => { const t = desenhar(id); if (!t) return null; const c = t.getContext("2d"); return { width: t.width, height: t.height, data: new Uint8Array(c.getImageData(0, 0, t.width, t.height).data.buffer) }; };
export const comoUrl = (id) => desenhar(id)?.toDataURL();
export const DENSIDADE = E;
/* Traçado compactado (polyline, 4 casas) */
export function abrirTraco(s, P = 1e4) { const o = []; let i = 0, a = 0, b = 0; const n = () => { let r = 0, k = 0, x; do { x = s.charCodeAt(i++) - 63; r |= (x & 31) << k; k += 5; } while (x >= 32); return r & 1 ? ~(r >> 1) : r >> 1; }; while (i < s.length) { a += n(); b += n(); o.push([a / P, b / P]); } return o; }
