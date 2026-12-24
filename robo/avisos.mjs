// Envio de alertas. Cada canal só é usado se os segredos dele existirem no GitHub (Settings > Secrets and variables > Actions).
const pct = (x) => (100 * x).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
export function texto(itens, NIVEIS) {
  return ["⚡ SGIP Clima: risco na rede elétrica", ...itens.map(({ l, r }) => `\n${NIVEIS[r.nivel].toUpperCase()}: ${l.nome} (${l.kv} kV)\nChance de falha em 24 h: ${pct(r.p24)} (${r.vezes.toFixed(1).replace(".", ",")}x um dia comum)${r.queda != null ? `\nQueda de tensão prevista: até ${String(r.queda).replace(".", ",")}% (faixa ${r.faixa})` : ""}${r.causa ? `\nPrincipal fator: ${r.causa}` : ""}\nPico: ${r.quando.slice(8, 10)}/${r.quando.slice(5, 7)} às ${r.quando.slice(11, 13)}h`), "\nEstimativa estatística. Confirme com a operação antes de agir."].join("\n");
}
export async function enviar(msg, itens, E, f = fetch) {
  const site = `https://${(E.GITHUB_REPOSITORY || "golliasblack/sgip-clima").replace("/", ".github.io/")}/`, post = async (nome, u, corpo, h = {}) => { try { const r = await f(u, { method: "POST", headers: { "Content-Type": "application/json", ...h }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error("HTTP " + r.status); console.log("Aviso enviado: " + nome); return true; } catch (e) { console.log(`::warning::Aviso falhou (${nome}): ${e.message}`); return false; } };
  const alto = !itens || itens.some((i) => i.r.nivel >= 3), res = {};
  if (E.TELEGRAM_BOT_TOKEN && E.TELEGRAM_CHAT_ID) for (const id of E.TELEGRAM_CHAT_ID.split(",")) res.telegram = await post("telegram", `https://api.telegram.org/bot${E.TELEGRAM_BOT_TOKEN}/sendMessage`, { chat_id: id.trim(), text: msg + "\n" + site, disable_web_page_preview: true });
  if (E.WHATSAPP_TOKEN && E.WHATSAPP_PHONE_ID && E.WHATSAPP_PARA) for (const para of E.WHATSAPP_PARA.split(",")) res.whatsapp = await post("whatsapp", `https://graph.facebook.com/v23.0/${E.WHATSAPP_PHONE_ID}/messages`, { messaging_product: "whatsapp", to: para.replace(/\D/g, ""), type: "template", template: { name: E.WHATSAPP_MODELO || "alerta_rede", language: { code: "pt_BR" }, components: [{ type: "body", parameters: [{ type: "text", text: msg.replace(/\s*\n+\s*/g, " | ").slice(0, 900) }] }] } }, { Authorization: "Bearer " + E.WHATSAPP_TOKEN });
  if (E.NTFY_TOPICO) res.ntfy = await post("ntfy", "https://ntfy.sh/", { topic: E.NTFY_TOPICO, title: "SGIP Clima", message: msg, priority: alto ? 5 : 4, click: site });
  // Issue sem nome da linha, porque o repositório é público. Quem segue o repositório recebe e-mail e notificação do GitHub.
  if (E.AVISAR_ISSUE === "true" && E.GITHUB_TOKEN && itens) res.issue = await post("issue", `https://api.github.com/repos/${E.GITHUB_REPOSITORY}/issues`, { title: `Alerta de rede: nível ${alto ? "crítico" : "alto"} em ${itens.length} linha(s)`, body: `Entre em ${site} para ver os detalhes.` }, { Authorization: "Bearer " + E.GITHUB_TOKEN });
  return res;
}
