// Robô do SGIP Clima: roda no GitHub Actions a cada hora. Coleta as fontes, calcula o risco, grava os dados e envia alertas.
import fs from "node:fs"; import { CAPITAIS, SUBESTACOES, LINHAS, REPO } from "../dados.js"; import * as C from "../calculos.js"; import { abrirJson, cifrarJson } from "../cofre.js";
import { inpe, defesaCivil, ons, separar, desvios, extremosDia, linhasDemo } from "./fontes.mjs"; import { enviar, texto } from "./avisos.mjs";
const DIR = process.argv[2] || "saida", E = process.env, agora = Date.now(); fs.mkdirSync(DIR, { recursive: true });
const ler = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const antigo = ler(DIR + "/publico.json") || { fontes: {} };
async function baixar(u, seg = 40) { const r = await fetch(u, { signal: AbortSignal.timeout(seg * 1000), headers: { "User-Agent": `SGIP-Clima (github.com/${REPO})` } }); if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }
async function tentar(f, n = 3) { for (let i = 1; ; i++) try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise((k) => setTimeout(k, i * 8000)); } }
const HORARIAS = "temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,cape,weather_code";
async function previsao(pts, extra = "", vars = HORARIAS) {
  const saida = []; for (let i = 0; i < pts.length; i += 40) {
    const g = pts.slice(i, i + 40), d = JSON.parse(await tentar(() => baixar(`https://api.open-meteo.com/v1/forecast?latitude=${g.map((p) => p[0].toFixed(3))}&longitude=${g.map((p) => p[1].toFixed(3))}&hourly=${vars}&wind_speed_unit=kmh&timezone=America%2FSao_Paulo&forecast_days=4${extra}`)));
    saida.push(...(Array.isArray(d) ? d : [d]));
  } return saida;
}
const pub = { quando: agora, fontes: {} };
/* Cada fonte falha sozinha: em caso de erro mantém o dado anterior por até 24 h, marcado como atrasado */
async function fonte(nome, f, validade = 24) {
  try { const d = await f(); pub[nome] = d; pub.fontes[nome] = { ok: true, itens: d.length, quando: agora }; }
  catch (e) { const a = antigo.fontes[nome], serve = a && agora - a.quando < validade * 36e5; pub[nome] = serve ? antigo[nome] : []; pub.fontes[nome] = { ok: false, itens: pub[nome].length, quando: a?.quando ?? null, erro: String(e.message).slice(0, 120) }; console.log("::warning::" + nome + ": " + e.message); }
}
let privado = null, historico = null;
if (E.COFRE_CHAVE && fs.existsSync("dados/cofre.json")) try { privado = await abrirJson(E.COFRE_CHAVE, ler("dados/cofre.json")); try { historico = await abrirJson(E.COFRE_CHAVE, ler(DIR + "/privado.json")); } catch { console.log("Sem histórico privado legível, começando do zero."); } } catch { console.log("::error::COFRE_CHAVE não abre o cofre. Copie a chave atual na tela Conta do site."); }
const demo = linhasDemo(SUBESTACOES, LINHAS), minhas = privado?.linhas || [], todas = [...demo, ...minhas], meio = (l) => [(l.lat1 + l.lat2) / 2, (l.lon1 + l.lon2) / 2];
const pontos = [...CAPITAIS.map((p) => [p[2], p[3]]), ...SUBESTACOES.map((p) => [p[2], p[3]])]; let series = [], sig = [];
await Promise.all([
  fonte("pontos", async () => {
    const pm = todas.map(meio), d = await previsao([...pontos, ...pm]); series = d.slice(pontos.length).map(separar);
    try { sig = (await previsao(pm, "&models=ecmwf_ifs025,gfs_seamless,icon_seamless", "temperature_2m,wind_speed_10m")).map(desvios); pub.fontes.modelos = { ok: true, itens: sig.length, quando: agora }; } catch (e) { pub.fontes.modelos = { ok: false, itens: 0, quando: null, erro: String(e.message).slice(0, 120) }; }
    return d.slice(0, pontos.length).map(separar);
  }, 6),
  fonte("fogo", async () => { const dia = (n) => new Date(agora - n * 864e5).toISOString().slice(0, 10).replaceAll("-", ""), r = await Promise.allSettled([0, 1].map((n) => baixar(`https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/focos_diario_br_${dia(n)}.csv`, 60))), ok = r.filter((x) => x.status === "fulfilled"); if (!ok.length) throw r[0].reason; return ok.flatMap((x) => inpe(x.value, agora)); }),
  fonte("avisos", async () => defesaCivil(await baixar("https://idapfile.mdr.gov.br/idap/api/rss/cap", 170), agora), 3),
  fonte("ons", async () => { const j = JSON.parse(await baixar("https://dados.ons.org.br/api/3/action/package_show?id=interrupcao_carga")), us = j.result.resources.filter((x) => /csv/i.test(x.format) && x.url.startsWith("https://ons-aws-prod-opendata.s3.amazonaws.com/")).map((x) => x.url).sort().reverse(); for (const u of us.slice(0, 2)) { const l = ons(await baixar(u, 60)); if (l.length) return l; } throw new Error("sem registros"); }, 24 * 30)
]);
/* Risco por linha */
const hoje = new Date(agora - 3 * 36e5).toISOString(), h0 = +hoje.slice(11, 13), dia = hoje.slice(0, 10), hist = historico?.dias || {};
const eventoNoDia = new Set((privado?.eventos || []).map((e) => e.linha + e.quando.slice(0, 10)));
const treino = Object.entries(hist).flatMap(([id, ds]) => Object.entries(ds).filter(([d]) => d < dia).map(([d, v]) => ({ x: v.x, base: v.base, y: eventoNoDia.has(id + d) ? 1 : 0 })));
const modelo = C.treinar(treino), analises = [], fogos = pub.fogo;
todas.forEach((l, i) => {
  const s = series[i]; if (!s) return; const cortado = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.slice(h0, h0 + 48)]));
  const pts = Array.from({ length: 41 }, (_, k) => k / 40).map((f) => [l.lat1 + (l.lat2 - l.lat1) * f, l.lon1 + (l.lon2 - l.lon1) * f]), fogoKm = fogos.length ? Math.min(...fogos.map((f) => Math.min(...pts.map((p) => C.distKm(p, f))))) : null;
  const a = C.analisar(l, cortado, { fogoKm, sig: sig[i] || undefined, modelo, n: 40 }), q = a.pior == null ? null : a.horas[a.pior];
  analises.push({ l, a, r: { id: l.id, nome: l.nome, s, fogoKm: fogoKm == null ? null : +fogoKm.toFixed(1), sig: sig[i] || null, nivel: C.nivelRede(a), p24: a.p24, vezes: a.vezes, queda: q && +q.queda.toFixed(2), v: q && +q.v.toFixed(4), faixa: q?.faixa ?? null, uso: q ? +Math.max(...a.horas.map((o) => o.uso)).toFixed(3) : null, pAfund90: a.pAfund90, quando: a.horas[a.pico].t, causa: a.contrib[0]?.nome ?? null } });
  if (!l.demo) { const x = extremosDia(s); (hist[l.id] ??= {})[dia] = { x: C.fatores(x, fogoKm), base: C.completar(l).falhas * l.km / 100 / 365, p: a.p24 }; }
});
pub.linhas = analises.filter((o) => o.l.demo).map((o) => o.r); if (!pub.linhas.length && antigo.linhas && pub.pontos.length) pub.linhas = antigo.linhas;
const arred = (o) => JSON.stringify(o, (k, v) => typeof v === "number" && !Number.isInteger(v) ? +v.toFixed(5) : v);
fs.writeFileSync(DIR + "/publico.json", arred(pub));
if (privado) {
  for (const id of Object.keys(hist)) { if (!minhas.some((l) => l.id === id)) delete hist[id]; else for (const d of Object.keys(hist[id]).sort().slice(0, -730)) delete hist[id][d]; }
  const estado = historico?.estado || {}, mudou = [];
  for (const { l, a, r } of analises.filter((o) => !o.l.demo)) { const e = estado[l.id] || { nivel: 0, t: 0 }, min = privado.config?.nivel ?? 2; if (r.nivel >= min && (r.nivel > e.nivel || agora - e.t > 12 * 36e5)) { mudou.push({ l, a, r }); estado[l.id] = { nivel: r.nivel, t: agora }; } else if (r.nivel < min) estado[l.id] = { nivel: r.nivel, t: e.t }; }
  if (mudou.length) await enviar(texto(mudou, C.NIVEIS), mudou, E);
  fs.writeFileSync(DIR + "/privado.json", JSON.stringify(await cifrarJson(E.COFRE_CHAVE, { quando: agora, linhas: analises.filter((o) => !o.l.demo).map((o) => o.r), dias: hist, estado, modelo })));
} else fs.rmSync(DIR + "/privado.json", { force: true });
if (E.TESTAR_AVISO === "true") await enviar("SGIP Clima: mensagem de teste. Se você recebeu, o canal está funcionando.", null, E);
console.log(JSON.stringify(pub.fontes, null, 1), "linhas:", analises.length, "dias de treino:", treino.length);
if (!pub.pontos.length) { console.log("::error::Sem previsão do tempo."); process.exitCode = 1; }
