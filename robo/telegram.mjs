// Inscrições pelo Telegram, sem servidor: o robô lê as mensagens novas do bot a cada execução.
// O início vem do botão do site: /start c3304201_2 (código IBGE da cidade e nível mínimo).
import { createHash } from "node:crypto"; import { abrirJson, cifrarJson } from "../cofre.js";
export const chaveTg = (token) => createHash("sha256").update("sgip|" + token).digest("base64");
const NOME = ["", "atenção", "alto", "crítico"];
export function interpretar(txt) { const m = String(txt || "").trim().match(/^\/(start|parar|stop|nivel|cidade)(?:@\w+)?(?:\s+(.*))?$/i); if (!m) return null; const c = m[1].toLowerCase(), a = (m[2] || "").trim(); if (c === "parar" || c === "stop") return { acao: "parar" }; const s = a.match(/^c(\d{7})_([123])$/); return s ? { acao: "assinar", cidade: +s[1], nivel: +s[2] } : { acao: "ajuda" }; }
export async function api(token, metodo, corpo, f = fetch) { const r = await f(`https://api.telegram.org/bot${token}/${metodo}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo || {}), signal: AbortSignal.timeout(25000) }), j = await r.json().catch(() => ({})); if (!j.ok) { const e = new Error("Telegram " + (j.error_code || r.status)); e.codigo = j.error_code; throw e; } return j.result; }
export async function sincronizar(token, guardado, cidades, f = fetch) {
  let d = { offset: 0, gente: {} }; if (guardado) try { d = await abrirJson(chaveTg(token), guardado); } catch { console.log("Bot trocado: lista de inscritos recomeça vazia."); }
  const bot = (await api(token, "getMe", {}, f)).username, nomes = new Map(cidades.map((c) => [c[0], c[1] + "/" + c[2]]));
  const ups = await api(token, "getUpdates", { offset: d.offset, limit: 100, timeout: 0, allowed_updates: ["message"] }, f);
  for (const u of ups) {
    d.offset = u.update_id + 1; const id = u.message?.chat?.id, p = interpretar(u.message?.text); if (!id || u.message.chat.type !== "private") continue; let resp;
    if (p?.acao === "assinar" && nomes.has(p.cidade)) { d.gente[id] = { c: p.cidade, n: p.nivel, u: 0, un: 0 }; resp = `Pronto! Você vai receber avisos de risco de falta de energia em ${nomes.get(p.cidade)}, a partir do nível ${NOME[p.nivel]}.\nPara parar, envie /parar.`; }
    else if (p?.acao === "parar") { delete d.gente[id]; resp = "Avisos desligados e seus dados foram apagados."; }
    else resp = "Para escolher a cidade, abra o SGIP Clima, toque em Alertas e depois em Receber no Telegram.\nhttps://golliasblack.github.io/sgip-clima/";
    try { await api(token, "sendMessage", { chat_id: id, text: resp, disable_web_page_preview: true }, f); } catch (e) { if (e.codigo === 403) delete d.gente[id]; }
  }
  return { bot, d };
}
export const guardar = (token, d) => cifrarJson(chaveTg(token), d);
/* Um aviso por cidade a cada 6 h, ou antes se o nível subir */
export async function avisar(token, d, prever, cidades, f = fetch, agora = Date.now()) {
  const nomes = new Map(cidades.map((c) => [c[0], c])), cache = new Map(); let n = 0;
  for (const [id, g] of Object.entries(d.gente)) {
    if (!cache.has(g.c)) cache.set(g.c, prever(nomes.get(g.c))); const h = cache.get(g.c); if (!h?.length) continue; const pico = h.slice(0, 12).reduce((a, x) => x.vezes > a.vezes ? x : a);
    if (pico.nivel < g.n) { g.un = 0; continue; } if (agora - g.u < 6 * 36e5 && pico.nivel <= g.un) continue;
    const c = nomes.get(g.c), txt = `⚡ Risco ${NOME[pico.nivel]} de falta de energia em ${c[1]}/${c[2]}\nPico às ${pico.t.slice(11, 13)}h: ${Math.round(pico.vezes)} vezes um horário comum.\n\nPróximas horas:\n${h.slice(0, 8).map((x) => `${x.t.slice(11, 13)}h  ${["normal", "atenção", "alto", "crítico"][x.nivel]}  (${Math.round(x.sem10mil)} de cada 10 mil sem luz)`).join("\n")}\n\nEstimativa estatística. Em emergência, siga a Defesa Civil e a sua distribuidora.\nPara parar: /parar`;
    try { await api(token, "sendMessage", { chat_id: id, text: txt }, f); g.u = agora; g.un = pico.nivel; n++; } catch (e) { if (e.codigo === 403) delete d.gente[id]; else console.log("::warning::" + e.message); }
  } return n;
}
