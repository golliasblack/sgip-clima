// Robô do SGIP Clima, no GitHub Actions. A cada hora coleta tudo; nas execuções intermediárias só atende o Telegram.
import fs from "node:fs"; import { CAPITAIS, REPO } from "../dados.js"; import * as C from "../calculos.js"; import { abrirJson, cifrarJson } from "../cofre.js";
import * as F from "./fontes.mjs"; import { enviar, texto } from "./avisos.mjs"; import * as T from "./telegram.mjs";
const DIR = process.argv[2] || "saida", E = process.env, agora = Date.now(), H = 36e5; fs.mkdirSync(DIR, { recursive: true });
const ler = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } }, gravar = (f, o) => fs.writeFileSync(DIR + "/" + f, typeof o === "string" ? o : JSON.stringify(o));
const antigo = ler(DIR + "/publico.json") || { fontes: {} }, cidades = ler("cidades.json"), pausa = (ms) => new Promise((k) => setTimeout(k, ms));
async function baixar(u, seg = 40, op = {}) { const r = await fetch(u, { signal: AbortSignal.timeout(seg * 1000), ...op, headers: { "User-Agent": `SGIP-Clima (github.com/${REPO})`, ...op.headers } }); if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }
async function tentar(f, n = 3) { for (let i = 1; ; i++) try { return await f(); } catch (e) { if (i >= n) throw e; await pausa(i * 9000); } }
const h0 = +new Date(agora - 3 * H).toISOString().slice(11, 13), dia = new Date(agora - 3 * H).toISOString().slice(0, 10);

/* ---------- Telegram ---------- */
async function telegram(malha, modelo) {
  const tk = E.TELEGRAM_BOT_TOKEN; if (!tk) { fs.rmSync(DIR + "/inscritos.json", { force: true }); return { bot: null, n: 0 }; }
  try { const { bot, d } = await T.sincronizar(tk, ler(DIR + "/inscritos.json"), cidades); if (malha) { const i0 = Math.max(0, malha.t.indexOf(`${dia}T${String(h0).padStart(2, "0")}:00`)); console.log("Avisos no Telegram:", await T.avisar(tk, d, (c) => { const s = c && C.serieCelula(malha, c[3], c[4], i0, 24); return s && C.preverCidade(s, modelo, 24); }, cidades)); } gravar("inscritos.json", await T.guardar(tk, d)); return { bot, n: Object.keys(d.gente).length }; }
  catch (e) { console.log("::warning::Telegram: " + e.message); return { bot: antigo.bot || null, n: antigo.inscritos || 0 }; }
}
const manual = E.GITHUB_EVENT_NAME && E.GITHUB_EVENT_NAME !== "schedule";
if (!manual && antigo.quando && agora - antigo.quando < 50 * 6e4) { const m = ler(DIR + "/malha.json"), t = await telegram(m && C.abrirMalha(m), antigo.modelo); if (t.bot !== (antigo.bot || null) || t.n !== antigo.inscritos) { antigo.bot = t.bot; antigo.inscritos = t.n; gravar("publico.json", antigo); } console.log("Execução rápida, só Telegram."); process.exit(0); }

/* ---------- fontes ---------- */
const pub = { quando: agora, fontes: {} };
async function fonte(nome, f, validade = 24, onde = pub) {
  try { const d = await f(); onde[nome] = d; pub.fontes[nome] = { ok: true, itens: Array.isArray(d) ? d.length : 1, quando: agora }; }
  catch (e) { const a = antigo.fontes[nome], serve = a?.quando && agora - a.quando < validade * H; onde[nome] = serve ? antigo[nome] ?? [] : []; pub.fontes[nome] = { ok: false, itens: onde[nome]?.length ?? 0, quando: a?.quando ?? null, erro: String(e.message).slice(0, 120) }; console.log("::warning::" + nome + ": " + e.message); }
}
const manter = (nome, horas) => { const a = antigo.fontes[nome]; if (a?.ok && antigo[nome] != null && agora - a.quando < horas * H) { pub[nome] = antigo[nome]; pub.fontes[nome] = a; return true; } return false; };
const HORARIAS = "temperature_2m,precipitation,wind_speed_10m,wind_gusts_10m,cape,weather_code";
async function previsao(pts, extra = "", vars = HORARIAS, dias = 4) {
  const o = []; for (let i = 0; i < pts.length; i += 100) { const g = pts.slice(i, i + 100); if (i) await pausa(13000); const d = JSON.parse(await tentar(() => baixar(`https://api.open-meteo.com/v1/forecast?latitude=${g.map((p) => +p[0].toFixed(3))}&longitude=${g.map((p) => +p[1].toFixed(3))}&hourly=${vars}&wind_speed_unit=kmh&timezone=America%2FSao_Paulo&forecast_days=${dias}${extra}`, 60))); o.push(...(Array.isArray(d) ? d : [d])); } return o;
}
/* Rede do ONS: atualiza uma vez por semana */
let rede = ler(DIR + "/rede.json");
if (!rede?.linhas?.length || agora - rede.quando > 7 * 24 * H) try {
  const base = "https://sig.ons.org.br/server/rest/services/SINDAT/MAP_FT/MapServer/", pg = async (cam, campos, tol = .002) => { const o = { features: [] }; for (let i = 0; ; i += 500) { const j = JSON.parse(await tentar(() => baixar(`${base}${cam}/query?where=1%3D1&outFields=${campos}&orderByFields=OBJECTID&outSR=4326&geometryPrecision=5&maxAllowableOffset=${tol}&resultOffset=${i}&resultRecordCount=500&f=json`, 90))); if (j.error) throw new Error("ONS " + j.error.message); o.features.push(...j.features); if (j.features.length < 500) return o; } };
  const linhas = F.linhasONS(await pg(2, "OBJECTID,EQP_ID,NOMELONGO,AGE_NOME,DTENTRADA,VAL_CAPACOPERLD,R,X,S,EXT,VN")); let cc = []; try { cc = F.linhasONS(await pg(3, "*"), true); } catch (e) { console.log("::warning::Corrente contínua: " + e.message); }
  const ses = (await pg(1, "INS_ID,NOMELONGO,AGE_PRIN_NOM,OBJECTID")).features.filter((f) => f.attributes.NOMELONGO && f.geometry).map((f) => [f.attributes.NOMELONGO.replace(/\s+/g, " ").trim().replace(/^SUB /, ""), +f.geometry.y.toFixed(4), +f.geometry.x.toFixed(4)]);
  if (linhas.length < 1000) throw new Error("poucas linhas: " + linhas.length); rede = { quando: agora, linhas: [...linhas, ...cc], subestacoes: ses }; gravar("rede.json", rede); pub.fontes.rede = { ok: true, itens: rede.linhas.length, quando: agora };
} catch (e) { console.log("::warning::rede: " + e.message); pub.fontes.rede = { ok: false, itens: rede?.linhas?.length || 0, quando: rede?.quando ?? null, erro: String(e.message).slice(0, 120) }; } else pub.fontes.rede = { ok: true, itens: rede.linhas.length, quando: rede.quando };
/* Dados privados do master */
let privado = null, historico = null; if (E.COFRE_CHAVE && fs.existsSync("dados/cofre.json")) try { privado = await abrirJson(E.COFRE_CHAVE, ler("dados/cofre.json")); try { historico = await abrirJson(E.COFRE_CHAVE, ler(DIR + "/privado.json")); } catch {} } catch { console.log("::error::COFRE_CHAVE não abre o cofre. Copie a chave atual na aba Perfil do site."); }
const minhas = privado?.linhas || []; let series = [], sig = [];
await Promise.all([
  (async () => { // Open-Meteo em sequência, para respeitar o limite por minuto
    await fonte("pontos", async () => { const pm = minhas.map((l) => [(l.lat1 + l.lat2) / 2, (l.lon1 + l.lon2) / 2]), d = await previsao([...CAPITAIS.map((p) => [p[2], p[3]]), ...pm]); series = d.slice(CAPITAIS.length).map(F.separar); if (pm.length) try { sig = (await previsao(pm, "&models=ecmwf_ifs025,gfs_seamless,icon_seamless", "temperature_2m,wind_speed_10m")).map(F.desvios); } catch {} return d.slice(0, CAPITAIS.length).map(F.separar); }, 6);
  })(),
  fonte("fogo", async () => { const d = (n) => new Date(agora - n * 864e5).toISOString().slice(0, 10).replaceAll("-", ""), r = await Promise.allSettled([0, 1].map((n) => baixar(`https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/focos_diario_br_${d(n)}.csv`, 60))), ok = r.filter((x) => x.status === "fulfilled"); if (!ok.length) throw r[0].reason; return ok.flatMap((x) => F.inpe(x.value, agora)); }),
  fonte("avisos", async () => F.defesaCivil(await baixar("https://idapfile.mdr.gov.br/idap/api/rss/cap", 170), agora), 3),
  manter("ons", 6) || fonte("ons", async () => { const j = JSON.parse(await baixar("https://dados.ons.org.br/api/3/action/package_show?id=interrupcao_carga")), us = j.result.resources.filter((x) => /csv/i.test(x.format) && x.url.startsWith("https://ons-aws-prod-opendata.s3.amazonaws.com/")).map((x) => x.url).sort().reverse(); for (const u of us.slice(0, 2)) { const l = F.ons(await baixar(u, 60)); if (l.length) return l; } throw new Error("sem registros"); }, 720),
  manter("curva", 24) || fonte("curva", async () => { const a = +dia.slice(0, 4); for (const y of [a, a - 1]) try { return F.curvaONS(await baixar(`https://ons-aws-prod-opendata.s3.amazonaws.com/dataset/curva-carga-ho/CURVA_CARGA_${y}.csv`, 90)); } catch (e) { if (y !== a) throw e; } }, 720),
  ...[["enelsp", "SP", "pt-saopaulo"], ["enelrj", "RJ", "pt"], ["enelce", "CE", "pt-ceara"]].map(([k, n, p]) => fonte(k, async () => F.enel(await baixar(`https://www.enel.com.br/content/enel-br/${p}/megamenu/Informativos/mapa-falta-de-luz.html`), n), 0)),
  fonte("cpfl", async () => F.cpfl(await baixar("https://www.cpfl.com.br/monitoramento-interrupcoes-fornecimento/dados")), 0), fonte("copel", async () => F.copel(await baixar("https://cdn.copel.com/aneel-informacoes/api/portal/mapa_poligonos_data"), cidades, agora), 0),
  manter("cameras", 6) || fonte("cameras", async () => {
    const base = ler("cameras.json"), o = await Promise.all(base.map(async (c) => { if (!c.yt) return c; try { await baixar(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + c.yt)}`, 15); return c; } catch { return { ...c, fora: true }; } }));
    if (E.WINDY_KEY) try { for (let i = 0; i < 1000; i += 50) { const j = JSON.parse(await baixar(`https://api.windy.com/webcams/api/v3/webcams?countries=BR&limit=50&offset=${i}&include=location,player`, 30, { headers: { "x-windy-api-key": E.WINDY_KEY } })); for (const w of j.webcams) if (w.status === "active" && w.player?.day) o.push({ nome: w.title.slice(0, 80), fonte: "Windy", lat: +w.location.latitude.toFixed(4), lon: +w.location.longitude.toFixed(4), windy: w.player.day }); if (j.webcams.length < 50) break; } } catch (e) { console.log("::warning::Windy: " + e.message); }
    return o; }, 168)
]);
/* Malha nacional: uma célula por grau sobre municípios e linhas, renovada a cada 3 horas */
let malha = ler(DIR + "/malha.json");
if (!malha || agora - malha.quando > 2.8 * H) try {
  const ks = new Set(cidades.map((c) => C.chaveCelula(c[3], c[4]))); for (const l of rede?.linhas || []) for (const p of C.amostrar(l.g, 40)) ks.add(C.chaveCelula(...p)); const c = [...ks].map((k) => k.split("_").map(Number));
  await pausa(20000); const d = (await previsao(c)).map(F.separar), N = 78, corte = (k, m = 1) => d.map((s) => s[k].slice(0, N).map((x) => x == null ? null : Math.round(x * m))); malha = { quando: agora, t: d[0].t.slice(0, N), c, temp: corte("temp"), chuva: corte("chuva", 10), vento: corte("vento"), raj: corte("raj"), cape: corte("cape"), cod: corte("cod") }; gravar("malha.json", malha); pub.fontes.malha = { ok: true, itens: c.length, quando: agora };
} catch (e) { console.log("::warning::malha: " + e.message); pub.fontes.malha = { ok: false, itens: malha?.c?.length || 0, quando: malha?.quando ?? null, erro: String(e.message).slice(0, 120) }; } else pub.fontes.malha = { ok: true, itens: malha.c.length, quando: malha.quando };
if (malha) C.abrirMalha(malha);
/* Faltas de energia agora e aprendizado com o que as distribuidoras mediram */
const XY = new Map(cidades.map((c) => [c[0], c])), faltas = ["enelsp", "enelrj", "enelce", "cpfl", "copel"].flatMap((k) => pub[k] || []); for (const k of ["enelsp", "enelrj", "enelce", "cpfl", "copel"]) delete pub[k];
pub.faltas = faltas.filter((f) => XY.has(f.id)).map((f) => [f.id, f.n, f.total, f.emp]);
let treino = ler(DIR + "/treino.json") || { linhas: [], placar: null }; const agoraH = malha ? malha.t.indexOf(`${dia}T${String(h0).padStart(2, "0")}:00`) : -1;
if (agoraH >= 0) {
  const g = new Map(); for (const f of faltas) { const c = XY.get(f.id); if (!c || !(f.total > 0) || f.n > f.total) continue; const k = C.chaveCelula(c[3], c[4]) + "|" + f.emp, o = g.get(k) || { c, n: 0, t: 0 }; o.n += f.n; o.t += f.total; g.set(k, o); }
  const novas = []; for (const o of g.values()) { if (o.t < 5000) continue; const ini = Math.max(0, agoraH - 2), s = C.serieCelula(malha, o.c[3], o.c[4], ini, 3); if (!s) continue; const x = C.fatoresCidade(s, agoraH - ini).map((v) => +v.toFixed(3)); novas.push([Math.round(agora / H), +(o.n / o.t).toFixed(6), Math.min(40, Math.round(o.t / 5000)), ...x]); }
  // Placar honesto: erro do modelo anterior em dados que ele ainda não tinha visto, contra a média nacional
  if (novas.length && antigo.modelo) { const er = (f) => novas.reduce((s, r) => s + r[2] * Math.abs(r[1] - f(r)), 0) / novas.reduce((s, r) => s + r[2], 0), p = treino.placar || { n: 0, modelo: 0, media: 0 }, w = Math.min(p.n, 200); treino.placar = { n: p.n + 1, modelo: (p.modelo * w + er((r) => C.U0 * C.vezesCidade(r.slice(3), antigo.modelo))) / (w + 1), media: (p.media * w + er(() => C.U0)) / (w + 1) }; }
  if (h0 % 3 === 0 || manual || treino.linhas.length < 200) treino.linhas.push(...novas); treino.linhas = treino.linhas.filter((r) => r[0] > agora / H - 45 * 24).slice(-24000);
  const m = C.treinar(treino.linhas.map((r) => ({ x: r.slice(3), base: r[2] * C.U0, y: r[2] * r[1] })), C.BETA_CID); pub.modelo = { b0: +m.b0.toFixed(4), beta: m.beta.map((b) => +b.toFixed(4)), n: treino.linhas.length, desde: treino.linhas[0]?.[0] * H || null, placar: treino.placar }; gravar("treino.json", treino);
} else pub.modelo = antigo.modelo || null;
/* Linhas próprias do master */
if (privado) {
  const hist = historico?.dias || {}, ev = new Set((privado.eventos || []).map((e) => e.linha + e.quando.slice(0, 10))), modelo = C.treinar(Object.entries(hist).flatMap(([id, ds]) => Object.entries(ds).filter(([d]) => d < dia).map(([d, v]) => ({ x: v.x, base: v.base, y: ev.has(id + d) ? 1 : 0 })))), ix = C.indiceFogo(pub.fogo), an = [];
  if (pub.curva?.v) C.usarCurva(pub.curva.v);
  minhas.forEach((l, i) => { const s = series[i]; if (!s) return; const cort = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.slice(h0, h0 + 48)])), fogoKm = C.fogoPerto(ix, C.amostrar([[l.lat1, l.lon1], [l.lat2, l.lon2]], 3)), a = C.analisar(l, cort, { fogoKm, sig: sig[i] || undefined, modelo, n: 40 }), q = a.pior == null ? null : a.horas[a.pior]; an.push({ l, r: { id: l.id, s, fogoKm, sig: sig[i] || null, nivel: C.nivelRede(a), p24: a.p24, vezes: a.vezes, queda: q && +q.queda.toFixed(2), faixa: q?.faixa ?? null, quando: a.horas[a.pico].t, causa: a.contrib[0]?.nome ?? null } }); (hist[l.id] ??= {})[dia] = { x: C.fatores(F.extremosDia(s), fogoKm), base: C.completar(l).falhas * l.km / 100 / 365 }; });
  for (const id of Object.keys(hist)) if (!minhas.some((l) => l.id === id)) delete hist[id]; else for (const d of Object.keys(hist[id]).sort().slice(0, -730)) delete hist[id][d];
  const estado = historico?.estado || {}, mudou = []; for (const o of an) { const e = estado[o.l.id] || { nivel: 0, t: 0 }, min = privado.config?.nivel ?? 2; if (o.r.nivel >= min && (o.r.nivel > e.nivel || agora - e.t > 12 * H)) { mudou.push(o); estado[o.l.id] = { nivel: o.r.nivel, t: agora }; } else if (o.r.nivel < min) estado[o.l.id] = { nivel: o.r.nivel, t: e.t }; }
  if (mudou.length) await enviar(texto(mudou, C.NIVEIS), mudou, E); gravar("privado.json", await cifrarJson(E.COFRE_CHAVE, { quando: agora, linhas: an.map((o) => o.r), dias: hist, estado, modelo }));
} else fs.rmSync(DIR + "/privado.json", { force: true });
if (E.TESTAR_AVISO === "true") await enviar("SGIP Clima: mensagem de teste. Se você recebeu, o canal está funcionando.", null, E);
const tg = await telegram(malha, pub.modelo); pub.bot = tg.bot; pub.inscritos = tg.n;
gravar("publico.json", JSON.stringify(pub, (k, v) => typeof v === "number" && !Number.isInteger(v) ? +v.toFixed(6) : v));
console.log(JSON.stringify(pub.fontes, null, 1), JSON.stringify(pub.modelo)); if (!pub.pontos.length) { console.log("::error::Sem previsão do tempo."); process.exitCode = 1; }
