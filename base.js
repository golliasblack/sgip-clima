// Estado e utilidades comuns às telas.
export const est = { pub: null, rede: null, malha: null, priv: null, sessao: null, cofre: null, acesso: undefined, aba: "cidade", v: "falta", h: 0, i0: 0, perfil: null };
export const $ = (s) => document.querySelector(s);
export const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
export const n = (v, d = 0) => v == null || Number.isNaN(v) ? "–" : v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });
export function avisar(m) { $("#aviso").hidden = !m; $("#aviso").textContent = m || ""; }
export const coord = (t) => { const m = t.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)$/); if (!m) throw new Error("Use latitude, longitude. Exemplo: -22.47, -44.45"); const v = [m[1], m[2]].map((x) => +x.replace(",", ".")); if (Math.abs(v[0]) > 90 || Math.abs(v[1]) > 180) throw new Error("Coordenada inválida."); return v; };
export const num = (f, k, a, b, vazio) => { const t = f[k].value.trim().replace(",", "."); if (!t) { if (vazio) return undefined; throw new Error("Preencha todos os campos obrigatórios."); } const x = +t; if (!(x >= a && x <= b)) throw new Error(`Valor fora do limite em "${f[k].closest("label").firstChild.textContent.trim()}".`); return x; };
