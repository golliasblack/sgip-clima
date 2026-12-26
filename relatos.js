// Relatos de oscilação de tensão: códigos, cruzamento com o que o SGIP já captura e aprendizado. Usado no navegador e no robô.
import { distKm } from "./calculos.js";
export const TIPOS_REL = [null, ["A luz piscou", "Voltou ao normal em seguida"], ["Aparelho ou máquina desligou", "Mas a energia não faltou"], ["Luz fraca ou forte demais", "Durou mais que alguns segundos"], ["Faltou energia", "Ficou sem luz"]];
/* Só estes contam como afundamento de curta duração no aprendizado */
export const CONTA = new Set([1, 2]);
export const codificar = (cidade, tipo, t) => `o${cidade}_${tipo}_${Math.floor(t / 6e4).toString(36)}`;
export function decodificar(s, agora = Date.now()) { const m = String(s || "").match(/^o(\d{7})_([1-4])_([0-9a-z]{4,7})$/); if (!m) return null; const t = parseInt(m[3], 36) * 6e4; return t > agora - 26 * 36e5 && t < agora + 5 * 6e4 ? { cidade: +m[1], tipo: +m[2], t } : null; }
export const horaDe = (t) => new Date(t - 3 * 36e5).toISOString().slice(0, 13) + ":00";
export const celRaio = (la, lo) => Math.round(la * 4) + "_" + Math.round(lo * 4);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
/* Junta os sinais externos na hora do relato. Cada fonte pode faltar: null quer dizer "sem dado", e não "nada aconteceu" */
export function sinais({ p, t, raios, tempo, hist, total, carga, outros }) {
  const h = horaDe(t), o = { h, raios: null, km: null, raj: null, chuva: null, trov: null, falta: null, antes: null, carga: null, viz: [] };
  if (raios) { o.raios = 0; for (const [la, lo, n] of raios) { if (Math.abs(la - p.lat) > .5 || Math.abs(lo - p.lon) > .6) continue; const d = distKm([la, lo], [p.lat, p.lon]); if (d <= 40) { o.raios += n; o.km = Math.min(o.km ?? 99, Math.round(d)); } } }
  const w = tempo?.(h); if (w) Object.assign(o, { raj: w.raj ?? null, chuva: w.chuva ?? null, trov: w.cod == null ? null : w.cod >= 95 });
  const i = hist ? hist.t.indexOf(h) : -1, m = hist?.m?.[p.id]; if (i >= 0 && m) { o.falta = Math.max(m[i] ?? 0, m[i + 1] ?? 0); const a = m.slice(Math.max(0, i - 3), i).filter((x) => x != null); o.antes = a.length ? Math.min(...a) : null; } o.total = total || null;
  if (carga?.s?.length > 12) { const r = carga.s.map((x) => x[1] / x[2]), k = carga.s.findIndex((x) => x[0] * 6e4 >= t); if (k >= 0) o.carga = +(100 * (Math.min(r[k], r[k + 1] ?? 9) / med(r) - 1)).toFixed(1); }
  if (outros) o.viz = [...new Set(outros.filter((x) => x.cidade !== p.id && Math.abs(x.t - t) <= 30 * 6e4 && distKm([x.lat, x.lon], [p.lat, p.lon]) <= 200).map((x) => x.nome))];
  return o;
}
const f0 = (x, d = 0) => x.toLocaleString("pt-BR", { maximumFractionDigits: d });
/* Traduz os sinais em frases e em uma hipótese. É compatibilidade no tempo e no espaço, não laudo */
export function leitura(o) {
  const v = [], pulo = o.falta != null && o.antes != null && o.falta >= Math.max(30, 2 * o.antes, (o.total || 0) * 5e-4);
  if (o.raios > 0) v.push(["raios", `${o.raios === 1 ? "1 raio" : f0(o.raios) + " raios"} a até 40 km, o mais perto a cerca de ${o.km} km`]); if (o.raj >= 45) v.push(["vento", `Rajadas de ${f0(o.raj)} km/h previstas para a hora`]); if (o.trov && !(o.raios > 0)) v.push(["trovoada", "Trovoada prevista para a hora"]); if (o.chuva >= 5) v.push(["chuva", `Chuva forte, ${f0(o.chuva, 1)} mm na hora`]);
  if (pulo) v.push(["falta", `Clientes sem luz na cidade subiram de ${f0(o.antes)} para ${f0(o.falta)}`]); if (o.carga <= -6) v.push(["carga", `Consumo do estado caiu ${f0(-o.carga)}% abaixo do habitual`]); if (o.viz.length) v.push(["vizinhos", `Também relatado em ${o.viz.slice(0, 3).join(", ")}${o.viz.length > 3 ? " e outras" : ""}`]);
  const tem = (k) => v.some((x) => x[0] === k), semDado = [o.raios == null && "raios", o.raj == null && "tempo", o.falta == null && "clientes sem luz", o.carga == null && "consumo do estado"].filter(Boolean);
  const hip = o.viz.length > 1 || tem("carga") ? ["regional", "Parece regional: compatível com defeito na transmissão ou em uma subestação grande."] : tem("falta") ? ["cidade", "Compatível com defeito na rede da distribuidora na sua cidade."] : tem("vizinhos") ? ["regional", "Pode ser regional: outra cidade relatou na mesma hora. Mais relatos ajudam a confirmar."] : tem("raios") || tem("vento") || tem("trovoada") ? ["tempo", "Compatível com curto passageiro na rede por causa do tempo."] : ["nenhum", `Nenhum sinal externo encontrado${semDado.length ? ` (sem dado de ${semDado.join(", ")})` : ""}. Pode ter sido um defeito rápido na rua ou algo na própria instalação, como partida de motor ou mau contato.`];
  return { v, hip, semDado };
}
/* Aprendizado: relatos observados contra os esperados no período acompanhado (gama-Poisson). PESO segura o ajuste enquanto há poucos relatos */
export const PESO = 4; export const fator = (k, e, peso = PESO) => Math.min(5, Math.max(.2, (peso + k) / (peso + e)));
/* Soma o esperado das horas entre dois instantes; onde não há previsão guardada, usa a taxa média */
export function esperado(de, ate, prev, media) { let s = 0; for (let t = de; t < ate; t += 36e5) { const f = Math.min(1, (ate - t) / 36e5); s += f * (prev?.[horaDe(t)] ?? media); } return s; }
