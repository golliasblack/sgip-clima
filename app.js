import { CAPITAIS, REPO } from "./dados.js";
import * as C from "./calculos.js";
import * as A from "./agora.js";
import { est, $, esc, n, avisar, coord, num } from "./base.js";
import { telaMaster, aoMudar } from "./master.js";
import * as R from "./relatos.js";
import { FAIXAS_KV, SEM_KV, faixaKv, TIPOS, comoImagem, comoUrl, abrirTraco, DENSIDADE } from "./icones.js";
const API = "https://api.open-meteo.com/v1/forecast", VALIDADE = 15 * 60e3, HORAS = 48, FUSO = "America/Sao_Paulo", DADOS = `https://raw.githubusercontent.com/${REPO}/dados/`;

/* Cada variável: classes [valor mínimo, cor, texto, rótulo da legenda] */
const NCOR = [["#a5e3c4", "#04182a"], ["#ffe28a", "#241a00"], ["#f5842c", "#241000"], ["#d61f45", "#fff"]];
const VARS = {
  falta: { nome: "Falta de energia", un: "vezes o comum", d: 1, faixas: [[0,"#a5e3c4","#04182a","comum"],[1.5,"#d8eca0","#1a2400","1,5×"],[3,"#ffe28a","#241a00","3×"],[6,"#f5842c","#241000","6×"],[12,"#d61f45","#fff","12×"]] },
  temp:  { nome: "Temperatura", un: "°C", d: 0, faixas: [[-99,"#7cb7f2","#04182a","<15°"],[15,"#9be0d0","#04182a","15°"],[20,"#ffe28a","#241a00","20°"],[27,"#ffab4d","#241000","27°"],[33,"#e5482d","#fff","33°"]] },
  chuva: { nome: "Chuva", un: "mm/h", d: 1, faixas: [[0,"#dfe7f3","#15203a","0"],[.1,"#a9d5fb","#04182a","0,1"],[2.5,"#4f9df0","#04182a","2,5"],[10,"#2356c5","#fff","10"],[30,"#5b1fa8","#fff","30 mm"]] },
  raj:   { nome: "Rajadas", un: "km/h", d: 0, faixas: [[0,"#dfe7f3","#15203a","0"],[25,"#a5e3c4","#04182a","25"],[45,"#ffd45e","#241a00","45"],[65,"#f5842c","#241000","65"],[90,"#c81e4a","#fff","90 km/h"]] },
  sev:   { nome: "Tempestade", un: "%", d: 0, faixas: [[0,"#a5e3c4","#04182a","baixa"],[20,"#ffe28a","#241a00","20"],[40,"#ffab4d","#241000","40"],[60,"#e5482d","#fff","60"],[80,"#9b1150","#fff","80%"]] }
};
const cor = (v, x) => x == null ? [0,"#8a95a8","#04182a"] : VARS[v].faixas.filter((f) => x >= f[0]).pop();
/* Índice SSI do SGIP (mathematical_suite.py) sem raios: pesos 0,30 / 0,20 / 0,15 divididos por 0,65 */
function ssi(ventoKmh, rajKmh, chuva, cape) {
  if ([ventoKmh, rajKmh, chuva, cape].some((x) => x == null)) return null;
  const c = (x) => Math.min(1, Math.max(0, x)), v = c(ventoKmh / 3.6 / 30), r = c(rajKmh / 3.6 / 40);
  return 100 * (.30 * Math.max(v, .8 * r + .2 * v) + .20 * c(chuva / 80) + .15 * c(cape / 3000)) / .65;
}

/* Tudo do usuário fica só neste navegador. Sem "lembrar", vale até fechar a aba. Nada disso vai para o GitHub nem aparece para outra pessoa. */
const naAba = () => { try { return sessionStorage.getItem("so:sgip") === "1"; } catch { return false; } }, onde = () => naAba() ? sessionStorage : localStorage;
const guardado = (k, p) => { try { return JSON.parse(onde().getItem(k)) ?? p; } catch { return p; } }, guardar = (k, v) => { try { onde().setItem(k, JSON.stringify(v)); } catch {} };
const MINHAS = ["perfil:sgip", "linhas:sgip", "cargas:sgip", "aviso:sgip", "so:sgip", "diario:sgip"], apagarTudo = () => { for (const s of [localStorage, sessionStorage]) for (const k of Object.keys(s)) if (MINHAS.includes(k) || k.startsWith("sgip:")) s.removeItem(k); };
est.perfil = guardado("perfil:sgip", null); let minhas = guardado("linhas:sgip", []), cargas = guardado("cargas:sgip", {});
let cidades = [], porId = new Map(), base = null, MU = new Map(), vtcd = null, barraDe = new Map(); const pontos = CAPITAIS.map(([nome, uf, lat, lon]) => ({ nome, uf, lat, lon }));
const chao = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), comoCidade = (c) => ({ id: c[0], nome: c[1], uf: c[2], lat: c[3], lon: c[4] });
const maisPerto = (la, lo) => { let b = null, d = 1e9; for (const c of cidades) { const x = C.distKm([la, lo], [c[3], c[4]]); if (x < d) { d = x; b = c; } } return b && { ...comoCidade(b), km: d }; };
const HORARIAS = "temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,cape,weather_code";
const url = (lat, lon) => `${API}?latitude=${lat}&longitude=${lon}&hourly=${HORARIAS}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max&wind_speed_unit=kmh&timezone=${encodeURIComponent(FUSO)}&forecast_days=7`;
async function pedir(u) {
  const chave = "sgip:" + u; let salvo = null;
  try { salvo = JSON.parse(localStorage.getItem(chave)); } catch {}
  if (salvo && Date.now() - salvo.t < VALIDADE) return { ...salvo, velho: false };
  try {
    const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
    if (r.status === 429) throw new Error("limite");
    if (!r.ok) throw new Error("http " + r.status);
    const d = await r.json(); if (d.error) throw new Error(/limit/i.test(d.reason) ? "limite" : d.reason);
    const novo = { t: Date.now(), d };
    try { limparCache(); localStorage.setItem(chave, JSON.stringify(novo)); } catch {}
    return { ...novo, velho: false };
  } catch (e) {
    if (salvo && Date.now() - salvo.t < 12 * 3600e3) return { ...salvo, velho: true };
    throw e;
  }
}
function limparCache() {
  for (const k of Object.keys(localStorage)) if (k.startsWith("sgip:")) {
    try { if (Date.now() - JSON.parse(localStorage.getItem(k)).t > 12 * 3600e3) localStorage.removeItem(k); } catch { localStorage.removeItem(k); }
  }
}
/* Hora atual em Brasília, no formato da API: 2026-12-24T09:00 */
const horaAtual = () => new Date().toLocaleString("sv-SE", { timeZone: FUSO }).replace(" ", "T").slice(0, 13) + ":00";
function serie(d) {
  const H = d.hourly, i = Math.max(0, H.time.indexOf(horaAtual())), f = (k) => H[k].slice(i, i + HORAS);
  return { t: f("time"), temp: f("temperature_2m"), chuva: f("precipitation"), prob: f("precipitation_probability"), vento: f("wind_speed_10m"), raj: f("wind_gusts_10m"), cape: f("cape"), cod: f("weather_code") };
}
const hm = (t) => { const d = new Date(t), hoje = d.toDateString() === new Date().toDateString(); return (hoje ? "às " : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " às ") + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };


/* ---------- dados do robô ---------- */
const baixar = async (f, min = 5) => { const r = await fetch(f.startsWith("http") ? f : DADOS + f + "?h=" + Math.floor(Date.now() / (min * 6e4)), { signal: AbortSignal.timeout(40000) }); if (!r.ok) throw new Error("http " + r.status); return r.json(); };
let grade = null, fogoIx = null;
async function carregar() {
  try {
    const pub = await baixar("publico.json"); if (est.pub?.quando === pub.quando && est.malha?.t.indexOf(horaAtual()) === est.i0) return idadeDados();
    const [len, malha] = await Promise.all([baixar("lento.json"), baixar("malha.json")]); if (!malha.c?.length || !malha.fx) throw new Error("sem malha");
    const i0 = malha.t.indexOf(horaAtual()); if (i0 < 0) throw new Error("dados vencidos"); C.abrirMalha(malha); est.pub = { ...len, ...pub, fontes: { ...len.fontes, ...pub.fontes } }; est.malha = malha; est.i0 = i0; if (len.curva?.v) C.usarCurva(len.curva.v);
    est.faltas = new Map((pub.faltas || []).map((f) => [f[0], f])); fogoIx = C.indiceFogo(len.fogo || []); grade = null; idadeDados();
  } catch (e) { console.error(e); avisar(est.pub ? "Sem conexão. Mostrando os últimos dados." : "Não foi possível carregar os dados. Tente de novo em alguns minutos."); if (!est.pub) $("#atualizado").textContent = "Sem dados"; }
  [est.rel, est.hist, est.carga] = await Promise.all([baixar("relatos.json").catch(() => est.rel || null), baixar("historico.json").catch(() => est.hist || null), baixar("carga.json").catch(() => est.carga || null)]); est.pronto = true; calcularLinhas(); acompanharDiario(); pintar(); telas(); notificar();
}
function idadeDados() { const m = (Date.now() - est.pub.quando) / 6e4; $("#atualizado").textContent = "Atualizado " + (m < 60 ? (m < 2 ? "agora" : `há ${Math.round(m)} min`) : hm(est.pub.quando)); avisar(m > 60 ? `Os dados têm ${m < 120 ? Math.round(m) + " minutos" : Math.round(m / 60) + " horas"}. O GitHub atrasou a coleta automática.` : ""); }
async function carregarRede() { try { est.rede = await baixar("rede.json", 360); est.rede.linhas.forEach((l) => { l.nome = nomeLinha(l.nome); }); est.rede.subestacoes.forEach((s) => { s[0] = nomeLinha(s[0]); }); tensoesSE(); vtcd = await baixar("vtcd.json", 360).catch(() => null); barraDe = new Map(vtcd?.mun || []); } catch (e) { console.error(e); est.rede = { linhas: [], subestacoes: [], falhou: true }; } calcularLinhas(); desenharRede(); pintar(); telas(); }
/* Cadastro de usinas (ANEEL) e geração das últimas 24 horas publicadas (ONS) */
let usinas = [], ger = null, regional = null, regPerto = null;
async function carregarUsinas() {
  try { const [c, g] = await Promise.all([fetch("usinas.json").then((r) => r.json()), baixar("geracao.json", 60).catch(() => null)]); ger = g; est.cadastro = c.origem;
    usinas = c.u.map(([id, nm, t, uf, mun, mw, lat, lon, ano, reg, ser], i) => { const h = g?.h[ser] || g?.h[id] || null, disp = t < 3 ? g?.d[id] ?? null : null, f = disp == null ? 1 : disp / mw; return { i, id, nome: nm.replace(/\( +/g, "("), t, uf, mun, mw, lat, lon, ano, reg, ser, h, disp, loc: c.loc?.[id], conj: ser && ser !== id, e: f <= .01 ? "x" : f <= .8 ? "a" : "n" }; });
  } catch (e) { console.error(e); usinas = []; est.usinasFalhou = true; } desenharUsinas(); telas();
}
function desenharUsinas() { const mesmo = new Map(); por("usinas", usinas.map((u) => {
  /* várias usinas no mesmo ponto: abre em volta dele, uns 250 m, para dar para tocar em todas */
  const k = u.lat + "_" + u.lon, q = mesmo.get(k) || 0; mesmo.set(k, q + 1); const r = q ? .0024 * Math.ceil(q / 6) : 0, g = q * Math.PI / 3; return geo("Point", [u.lon + r * Math.cos(g), u.lat + r * Math.sin(g)], { i: u.i, t: u.t, mw: u.mw, e: u.e, p: u.loc?.[0] === "a" ? 1 : 0 }); })); }
/* Linhas de 69 a 230 kV: traçado do OpenStreetMap, baixado só quando alguém pede */
let pedeReg = null;
/* Rede de distribuição (ANEEL, BDGD): blocos de 0,25 grau, baixados conforme a pessoa aproxima o mapa */
const MT = `https://raw.githubusercontent.com/${REPO}/mt/`, blocos = new Map(); let ixMT = null, pedeMT = null, naTela = "";
const pedirMT = () => pedeMT ??= fetch(MT + "indice.json").then((r) => { if (!r.ok) throw new Error("http " + r.status); return r.json(); }).then((d) => { ixMT = { ...d, tem: new Set(d.blocos) }; if (est.aba === "rede" && !$("#rede").hidden) telaRede(); carregarMT(); }).catch((e) => { console.error(e); pedeMT = null; });
function lerBloco(k) { const o = blocos.get(k); if (o) { blocos.delete(k); blocos.set(k, o); return o; } const p = fetch(`${MT}c/${k}.json`).then((r) => { if (!r.ok) throw new Error("http " + r.status); return r.json(); }).then((d) => {
  const L = d.l.map(([c, t]) => { const [nome, sub, kv, at, e] = d.c[c]; return geo("LineString", abrirTraco(t, 1e5).map((q) => [q[1], q[0]]), { f: kv ? faixaKv(kv) : at ? 4 : SEM_KV, kv, at, e, nome, sub, a: nome ? `${e}|${nome}|${sub}` : "-" }); }), S = d.s.map(([nome, la, lo, kvs, e]) => geo("Point", [lo, la], { nome, kvs: kvs.join(";"), kv: kvs[0] || 0, f: kvs.length ? faixaKv(kvs[0]) : SEM_KV, e })); return { L, S }; }).catch((e) => { console.error(e); blocos.delete(k); return { L: [], S: [] }; }); blocos.set(k, p); if (blocos.size > 60) blocos.delete(blocos.keys().next().value); return p; }
async function carregarMT() {
  if (!mapa?.getLayer?.("mt") || !(naMalha() || mostra.size)) return; if (!ixMT) return void pedirMT(); if (mapa.getZoom() < 10) return; const b = mapa.getBounds(), v = []; for (let a = Math.floor(b.getSouth() * 4); a <= Math.floor(b.getNorth() * 4); a++) for (let o = Math.floor(b.getWest() * 4); o <= Math.floor(b.getEast() * 4); o++) if (ixMT.tem.has(a + "_" + o)) v.push(a + "_" + o);
  const id = v.join(); if (id === naTela) return; naTela = id; const D = await Promise.all(v.slice(0, 40).map(lerBloco)); if (id !== naTela) return; por("mt", D.flatMap((x) => x.L)); por("semt", D.flatMap((x) => x.S));
}
function carregarRegional() { return pedeReg ??= fetch("regional.json").then((r) => r.json()).then((v) => { regional = v.map(([k, t], i) => ({ i, kv: k, f: faixaKv(k), g: abrirTraco(t) })); por("reg", regional.map((l) => geo("LineString", l.g.map((q) => [q[1], q[0]]), { f: l.f }, l.i))); filtrarLinhas(); }).catch((e) => { console.error(e); pedeReg = null; }); }
function tensoesSE() { const P = new Map(), k = (la, lo) => Math.round(la * 20) + "_" + Math.round(lo * 20); est.rede.subestacoes.forEach((s) => { s.kvs = new Set(); const a = k(s[1], s[2]); P.set(a, [...(P.get(a) || []), s]); }); for (const l of est.rede.linhas) for (const q of l.g ? [l.g[0], l.g.at(-1)] : [[l.lat1, l.lon1], [l.lat2, l.lon2]]) for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const s of P.get(k(q[0] + i / 20, q[1] + j / 20)) || []) if (C.distKm(q, [s[1], s[2]]) < 1.5) s.kvs.add(l.kv); est.rede.subestacoes.forEach((s) => { s.kvs = [...s.kvs].sort((a, b) => b - a); s.kv = s.kvs[0] || 0; }); }
/* "TERMINAL RIO / RESENDE C 1 RJ" vira "Terminal Rio / Resende, circuito 1 (RJ)" */
const nomeLinha = (t) => { const m = t.replace(/^CC \d+ kV /i, "").match(/^(.*?)(?:\s+C\s+(\w+))?(?:\s+([A-Z]{2}(?:\/[A-Z]{2})?))?$/), nome = m[1].toLowerCase().replace(/(^|[\s/.\-(])(\p{L})/gu, (_, x, y) => x + y.toUpperCase()).replace(/ (D[aeo]s?|E) /g, (x) => x.toLowerCase()).replace(/(^|\s)(Ii|Iii|Iv|Vi|Vii|Viii)(?=[\s/,]|$)/g, (x) => x.toUpperCase()); return nome + (m[2] ? ", circuito " + m[2] : "") + (m[3] ? ` (${m[3]})` : ""); };
/* Série e risco por hora de um lugar */
const serieDe = (la, lo) => est.malha && C.serieCelula(est.malha, la, lo, est.i0, HORAS);
const idDe = (p) => p.id ?? (p.perto ??= maisPerto(p.lat, p.lon))?.id, riscoDe = (p) => { const c = porId.get(idDe(p)), k = c && est.malha?.ix.get(C.chaveCelula(c[3], c[4])); return k == null ? null : A.preverMunicipio(MU.get(c[0]), k, est.malha, est.pub.modelo, est.i0, HORAS); };
const sagDe = (p, h) => { const m = MU.get(idDe(p)), b = vtcd?.barras[barraDe.get(idDe(p))], off = todas.length - (est.rede?.linhas.length || 0); return m && h && A.afundamentos(m, h, b?.[4], (i) => todas[off + i]?.risco?.lam, est.pub.modelo.expNova, A.ajusteOsc(est.pub.modelo.osc, idDe(p))); };
const raiosPerto = (p, km = 40) => (est.pub?.raios?.g || []).reduce((s, x) => Math.abs(x[0] - p.lat) < .5 && Math.abs(x[1] - p.lon) < .6 && C.distKm([x[0], x[1]], [p.lat, p.lon]) <= km ? s + x[2] : s, 0);

/* ---------- linhas ---------- */
let todas = [], indice = new Map();
const comoLinha = (l) => ({ ...l, g: l.g || [[l.lat1, l.lon1], [l.lat2, l.lon2]] });
function calcularLinhas() {
  todas = [...minhas.map((l) => ({ ...comoLinha(l), grupo: "minha" })), ...(est.cofre?.linhas || []).map((l) => ({ ...comoLinha(l), grupo: "cofre" })), ...(est.rede?.linhas || [])]; indice = new Map();
  todas.forEach((l, i) => { l.i = i; indice.set(String(l.id), l); if (est.malha) { const m = l.grupo === "cofre" ? est.priv?.modelo : undefined; l.risco = C.riscoLinha(l, est.malha, est.i0, fogoIx, HORAS, m || undefined); l.nivel = l.risco ? C.nivelVezes(l.risco.vezes) : null; const c = C.completar(l); l.comum = c.falhas * l.km / 100 / 8760; } });
}
const nivelHora = (l, h) => l.risco ? C.nivelVezes((l.risco.lam[h] ?? 0) / l.comum) : 0;
const distLinha = (l, p) => { let d = 1e9; for (const q of l.g) d = Math.min(d, Math.abs(q[0] - p.lat) > 3 ? 999 : C.distKm(q, [p.lat, p.lon])); if (l.g.length < 8) for (const q of C.amostrar(l.g, 8)) d = Math.min(d, C.distKm(q, [p.lat, p.lon])); return d; };
const pc = (x, d = 1) => n(100 * x, d) + "%", kv = (l) => n(l.kv, l.kv % 1 ? 1 : 0) + " kV";

/* ---------- mapa ---------- */
const VAZIO = { type: "FeatureCollection", features: [] }, tela = Object.assign(document.createElement("canvas"), { width: 294, height: 300 });
const raster = (tiles, attribution, maxzoom = 18) => ({ type: "raster", tiles, tileSize: 256, maxzoom, attribution }), ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
const CX = [-75, -33.5, 6.5, -35], my = (la) => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)), latDe = (y) => (Math.atan(Math.exp(y)) * 360 / Math.PI) - 90;
const largura = (a, b) => ["interpolate", ["linear"], ["zoom"], 3, a, 9, b], VISTA = { padding: { top: 64, bottom: 130, left: 20, right: 20 } };
const corKv = ["match", ["get", "f"], ...FAIXAS_KV.flatMap((f, i) => i < SEM_KV ? [i, f[1]] : []), "#c9d6ea"], corRisco = ["match", ["coalesce", ["feature-state", "n"], 0], 1, NCOR[1][0], 2, NCOR[2][0], 3, NCOR[3][0], "#7fe0b0"], tamanho = (a, b, c) => ["interpolate", ["linear"], ["zoom"], 3, a, 7, b, 10, c];
let mapa = null, mkCidade = null, novoPonto = null;
try {
  mapa = new maplibregl.Map({
    container: "mapa", center: [-52, -15], zoom: 3.6, minZoom: 2, maxZoom: 17, attributionControl: { compact: false },
    style: { version: 8,
      sources: {
        sat: raster([ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}"], "Esri, Vantor, Earthstar Geographics"), nomes: raster([ESRI + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"], "Esri"),
        rua: raster([ESRI + "World_Street_Map/MapServer/tile/{z}/{y}/{x}"], "Esri, HERE, Garmin, OpenStreetMap"),
        nuvens: raster(["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png"], "NASA GIBS", 6),
        previsao: { type: "canvas", canvas: tela, animate: false, coordinates: [[CX[0], CX[2]], [CX[1], CX[2]], [CX[1], CX[3]], [CX[0], CX[3]]] },
        ...Object.fromEntries(["linhas", "reg", "mt", "semt", "usinas", "rios", "se", "faltas", "avisos", "fogo", "cam", "raios", "relatos"].map((k) => [k, { type: "geojson", data: VAZIO, ...({ linhas: { attribution: "Rede: ONS" }, reg: { attribution: "Linhas regionais © OpenStreetMap" }, mt: { attribution: "Distribuição: ANEEL" }, usinas: { attribution: "Usinas: ANEEL" } }[k] || {}) }]))
      },
      layers: [
        { id: "fundo", type: "background", paint: { "background-color": "#16233f" } },
        { id: "sat", type: "raster", source: "sat", paint: { "raster-brightness-max": .85 } }, { id: "rua", type: "raster", source: "rua", layout: { visibility: "none" } },
        { id: "previsao", type: "raster", source: "previsao", paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], 4, .5, 9, .16], "raster-fade-duration": 0 } },
        { id: "nuvens", type: "raster", source: "nuvens", layout: { visibility: "none" }, paint: { "raster-opacity": .6 } }, { id: "nomes", type: "raster", source: "nomes" },
        { id: "avisosF", type: "fill", source: "avisos", paint: { "fill-color": "#c084fc", "fill-opacity": .18 } }, { id: "avisosL", type: "line", source: "avisos", paint: { "line-color": "#d8b4fe", "line-width": 1.5 } },
        { id: "raios", type: "circle", source: "raios", paint: { "circle-radius": largura(2, 6), "circle-color": "#ffe45c", "circle-opacity": .85, "circle-stroke-color": "#5a4300", "circle-stroke-width": .5 } },
        { id: "mt0", type: "line", source: "mt", minzoom: 10, paint: { "line-color": "#0b0f1a", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.600, 15, 5], "line-opacity": .55 } },
        { id: "mt", type: "line", source: "mt", minzoom: 10, layout: { "line-sort-key": ["-", 0, ["get", "f"]] }, paint: { "line-color": corKv, "line-width": ["interpolate", ["linear"], ["zoom"], 10, ["match", ["get", "f"], 7, .7, 1.500], 15, ["match", ["get", "f"], 7, 2.400, 3.600]] } },
        { id: "mtS", type: "line", source: "mt", minzoom: 10, filter: ["==", ["get", "a"], ""], paint: { "line-color": "#4cc3ff", "line-width": largura(3, 5) } },
        { id: "mtC", type: "line", source: "mt", minzoom: 11, paint: { "line-color": "#000", "line-opacity": 0, "line-width": 10 } },
        { id: "reg", type: "line", source: "reg", minzoom: 6.500, paint: { "line-color": corKv, "line-width": largura(.8, 2.400), "line-opacity": .95 } },
        { id: "regC", type: "line", source: "reg", minzoom: 8, paint: { "line-color": "#000", "line-opacity": 0, "line-width": 10 } },
        { id: "lt0", type: "line", source: "linhas", paint: { "line-color": "#0b0f1a", "line-width": largura(2, 6), "line-opacity": .7 } },
        { id: "lt", type: "line", source: "linhas", paint: { "line-color": corKv, "line-width": largura(1.200, 3.500) } },
        { id: "ltS", type: "line", source: "linhas", filter: ["==", ["id"], -1], paint: { "line-color": "#fff", "line-width": largura(4, 7) } },
        { id: "ltC", type: "line", source: "linhas", paint: { "line-color": "#000", "line-opacity": 0, "line-width": largura(7, 16) } },
        { id: "fogo", type: "symbol", source: "fogo", layout: { "icon-image": "fogo", "icon-size": tamanho(.35, .6, .9), "icon-allow-overlap": true } },
        { id: "se", type: "symbol", source: "se", minzoom: 7.500, layout: { "icon-image": ["concat", "se|", ["get", "f"]], "icon-size": tamanho(.4, .68, 1), "symbol-sort-key": ["-", 0, ["get", "kv"]] } },
        { id: "semt", type: "symbol", source: "semt", minzoom: 10, layout: { "icon-image": ["concat", "se|", ["get", "f"]], "icon-size": .8, "symbol-sort-key": ["-", 0, ["get", "kv"]] } },
        { id: "usinas", type: "symbol", source: "usinas", layout: { "icon-image": ["concat", "us|", ["get", "t"], "|", ["get", "e"]], "icon-size": tamanho(.6, .75, 1), "icon-padding": 1, "symbol-sort-key": ["-", 0, ["get", "mw"]] }, paint: { "icon-opacity": ["case", ["==", ["get", "p"], 1], .6, 1] } },
        { id: "rios", type: "symbol", source: "rios", layout: { "icon-image": ["concat", "rio|", ["get", "q"]], "icon-size": tamanho(.55, .75, 1), "symbol-sort-key": ["-", 0, ["get", "q"]] } },
        { id: "cam", type: "symbol", source: "cam", minzoom: 6, layout: { "icon-image": "cam", "icon-size": tamanho(.6, .75, 1) } },
        { id: "relatos", type: "symbol", source: "relatos", layout: { "icon-image": ["get", "icone"], "icon-anchor": "top", "icon-size": tamanho(.85, .95, 1.100), "icon-allow-overlap": true } },
        { id: "faltas", type: "symbol", source: "faltas", filter: [">=", ["get", "n"], ["step", ["zoom"], 300, 5, 50, 6.500, 1]], layout: { "icon-image": ["get", "icone"], "icon-anchor": "bottom", "icon-size": tamanho(.85, .95, 1.100), "icon-padding": 0, "symbol-sort-key": ["-", 0, ["get", "n"]] } }
      ] }
  });
  mapa.on("styleimagemissing", (e) => { const im = comoImagem(e.id); if (im && !mapa.hasImage(e.id)) mapa.addImage(e.id, im, { pixelRatio: DENSIDADE }); });
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right"); mapa.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), "top-right");
  mapa.addControl({ onAdd() { const d = document.createElement("div"); d.className = "maplibregl-ctrl maplibregl-ctrl-group"; d.innerHTML = '<button type="button" class="br" title="Ver o Brasil inteiro" aria-label="Ver o Brasil inteiro">BR</button>'; d.firstChild.onclick = () => mapa.fitBounds([[-74, -34], [-34, 5.500]], VISTA); return this.d = d; }, onRemove() { this.d.remove(); } }, "top-right"); mapa.addControl(new maplibregl.GeolocateControl({}), "top-right");
  mapa.fitBounds([[-74, -34], [-34, 5.5]], { ...VISTA, animate: false });
  const criarPonto = (p) => { const b = document.createElement("button"); b.type = "button"; b.className = "pt"; b.innerHTML = "<i></i>"; b.onclick = (e) => { e.stopPropagation(); const c = maisPerto(p.lat, p.lon); abrirLugar(c && c.km < 30 ? c : p); }; p.el = b; new maplibregl.Marker({ element: b }).setLngLat([p.lon, p.lat]).addTo(mapa); }; pontos.forEach(criarPonto); novoPonto = criarPonto;
  mapa.on("load", () => { desenharRede(); desenharUsinas(); pintar(); pintarFontes(); marcarCidade(); }); mapa.on("zoomend", arrumar); mapa.on("moveend", carregarMT); mapa.on("resize", arrumar);
  const TOQUE = ["relatos", "faltas", "cam", "usinas", "rios", "se", "semt", "ltC", "regC", "mtC", "avisosF"]; for (const k of TOQUE) { mapa.on("mouseenter", k, () => { mapa.getCanvas().style.cursor = "pointer"; }); mapa.on("mouseleave", k, () => { mapa.getCanvas().style.cursor = ""; }); }
  mapa.on("click", (e) => {
    const r = 4, f = mapa.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: TOQUE }).sort((a, b) => TOQUE.indexOf(a.layer.id) - TOQUE.indexOf(b.layer.id))[0], k = f?.layer.id;
    if (k === "cam") return abrirCamera(f.properties.i); if (k === "faltas" || k === "relatos") return abrirLugar(comoCidade(porId.get(f.properties.id))); if (k === "se") return abrirSE(f.properties.i); if (k === "usinas") return abrirUsina(f.properties.i); if (k === "rios") return abrirRio(f.properties.i); if (k === "regC") return abrirRegional(f.id); if (k === "semt") return abrirSEMT(f.properties); if (k === "mtC") return abrirAlimentador(f.properties, e.lngLat); if (k === "ltC") return abrirLinha(todas[f.id].id); if (k) return abrirAviso(f.properties.id);
    const la = +e.lngLat.lat.toFixed(4), lo = +e.lngLat.lng.toFixed(4), c = maisPerto(la, lo); abrirLugar({ nome: c && c.km < 60 ? "Perto de " + c.nome : "Ponto no mapa", uf: c?.uf, lat: la, lon: lo, perto: c });
  });
} catch (e) { console.error(e); $("#mapa").textContent = "Este navegador não conseguiu abrir o mapa (WebGL). As listas ao lado continuam funcionando."; }
/* Evita sobreposição entre as capitais */
/* Estações de aeroporto (METAR): temperatura e rajada medidas */
function estacoes() {
  if (!novoPonto || !cidades.length) return; for (const p of pontos) p.med = null;
  for (const [la, lo, t, raj, quando, nome] of est.pub?.estacoes || []) { let p = pontos.find((x) => C.distKm([x.lat, x.lon], [la, lo]) < 35); if (!p) { const c = maisPerto(la, lo); p = { nome: c?.nome || nome, uf: c?.uf, lat: la, lon: lo, extra: true }; pontos.push(p); novoPonto(p); } p.med = { t, raj, quando, nome }; }
}
const medido = (p) => est.h === 0 && est.v === "temp" && p.med && Date.now() - p.med.quando < 2 * 36e5 ? p.med : null;
function arrumar() { if (!mapa) return; const ok = []; for (const p of pontos) { const a = mapa.project([p.lon, p.lat]), bate = ok.some((b) => Math.abs(a.x - b.x) < 46 && Math.abs(a.y - b.y) < 26); p.el.classList.toggle("mini", bate); if (!bate) ok.push(a); } }
const por = (k, f) => mapa?.getSource?.(k)?.setData({ type: "FeatureCollection", features: f }), geo = (type, coordinates, properties, id) => ({ type: "Feature", id, properties, geometry: { type, coordinates } });
function desenharRede() { if (!mapa?.getSource?.("linhas")) return; mapa.removeFeatureState({ source: "linhas" }); todas.forEach((l) => { l.pint = 0; }); por("linhas", todas.map((l) => geo("LineString", l.g.map((q) => [q[1], q[0]]), { f: faixaKv(l.kv) }, l.i))); por("se", (est.rede?.subestacoes || []).map((s, i) => geo("Point", [s[2], s[1]], { i, kv: s.kv || 0, f: s.kv ? faixaKv(s.kv) : SEM_KV }))); }
/* Linhas no mapa: nenhuma por padrão; só as do lugar escolhido, ou todas se a camada for ligada */
let mostra = new Set();
const naMalha = () => est.aba === "rede" || $("#cRede").checked, naUsina = () => est.aba === "usinas" || $("#cUsinas").checked;
function filtrarLinhas() {
  if (!mapa?.getLayer?.("lt")) return; const M = naMalha(), t = est.fx == null ? null : ["==", ["get", "f"], est.fx], f = M ? t : ["in", ["id"], ["literal", [...mostra]]]; for (const k of ["lt0", "lt", "ltC"]) mapa.setFilter(k, f);
  const zr = ["step", ["zoom"], ["==", ["get", "f"], 4], 8, true]; for (const k of ["reg", "regC"]) mapa.setFilter(k, M ? (t ? ["all", zr, t] : zr) : ["in", ["id"], ["literal", mostra.size && regPerto || []]]); if (M && !regional) carregarRegional();
  const vm = M || mostra.size; for (const k of ["mt0", "mt", "mtC", "semt"]) { mapa.setLayoutProperty(k, "visibility", vm ? "visible" : "none"); mapa.setFilter(k, M ? t : null); } if (!vm) mapa.setFilter("mtS", ["==", ["get", "a"], ""]); carregarMT();
  mapa.setFilter("se", M && t ? t : null); mapa.setLayerZoomRange("se", M ? 2 : 7.500, 24); mapa.setPaintProperty("lt", "line-color", est.cl === "risco" ? corRisco : corKv); mapa.setFilter("usinas", est.tu == null ? null : ["==", ["get", "t"], est.tu]);
}
function botaoLinhas(D, ls) {
  const b = D.querySelector("[data-linhas]"); if (!b) return; const ids = ls.map((l) => l.i), on = () => ids.length && ids.every((i) => mostra.has(i)), txt = () => { b.textContent = on() ? "Ocultar linhas do mapa" : `Mostrar ${ids.length === 1 ? "a linha" : `as ${ids.length} linhas`} no mapa`; b.setAttribute("aria-pressed", on()); };
  b.onclick = async () => { mostra = on() ? new Set() : new Set(ids); filtrarLinhas(); txt(); if (mostra.size && D.centro) carregarRegional().then(() => { regPerto = (regional || []).filter((l) => l.g.some((q) => Math.abs(q[0] - D.centro[0]) < .55 && Math.abs(q[1] - D.centro[1]) < .6)).map((l) => l.i); filtrarLinhas(); }); if (mostra.size && mapa) { const q = ls.flatMap((l) => l.g).filter((x) => Math.abs(x[0] - D.centro?.[0]) < 1.2 && Math.abs(x[1] - D.centro?.[1]) < 1.2); if (q.length) mapa.fitBounds([[Math.min(...q.map((x) => x[1])), Math.min(...q.map((x) => x[0]))], [Math.max(...q.map((x) => x[1])), Math.max(...q.map((x) => x[0]))]], { padding: { top: 70, bottom: 150, left: 50, right: 50 }, maxZoom: 11 }); } }; txt();
}
function marcarCidade() { mkCidade?.remove(); const c = minhaCidade(); if (!mapa || !c) return; const e = document.createElement("button"), f = est.faltas?.get(c.id); e.type = "button"; e.className = "casa"; e.textContent = c.nome; if (f?.[1] > 0) { const im = new Image(); im.src = comoUrl(iconeFalta(f)); im.alt = `${n(f[1])} clientes sem luz`; e.append(im); } e.onclick = (x) => { x.stopPropagation(); irAba("cidade"); }; mkCidade = new maplibregl.Marker({ element: e, anchor: "bottom" }).setLngLat([c.lon, c.lat]).addTo(mapa); }
/* Etiqueta de falta: número de clientes, cor pela parte da cidade atingida */
const parte = (f) => f[2] ? f[1] / f[2] : null, curtoN = (x) => x < 1000 ? String(x) : x < 1e5 ? n(x / 1000, x < 1e4 ? 1 : 0) + " mil" : n(x / 1000) + " mil", iconeFalta = (f) => { const p = parte(f); return `falta|${curtoN(f[1])}|${p == null ? (f[1] >= 5000 ? 2 : f[1] >= 500 ? 1 : 0) : p >= .05 ? 2 : p >= .01 ? 1 : 0}`; };

/* Mancha da previsão: interpola a malha de 1 grau e pinta por classe */
function valores(v) {
  if (!est.malha) return null; grade ??= {}; if (grade[v]) return grade[v]; const m = est.malha;
  return grade[v] = m.c.map(([la, lo]) => { const s = C.serieCelula(m, la, lo, est.i0, HORAS); return v === "falta" ? m.fx[m.ix.get(la + "_" + lo)].slice(est.i0, est.i0 + HORAS).map((x) => x / 100) : v === "sev" ? s.t.map((_, i) => ssi(s.vento[i], s.raj[i], s.chuva[i], s.cape[i])) : s[v]; });
}
function pintarMancha() {
  const V = valores(est.v), x = tela.getContext("2d"), W = tela.width, H = tela.height, im = x.createImageData(W, H), liga = $("#cPrev").checked; if (V && liga) {
    const m = est.malha, G = new Float32Array(60 * 60).fill(NaN), k = (la, lo) => (la + 45) * 60 + lo + 85; m.c.forEach(([la, lo], i) => { G[k(la, lo)] = V[i][est.h] ?? NaN; }); const a = my(CX[2]), b = my(CX[3]), F = VARS[est.v].faixas.map((f) => [f[0], parseInt(f[1].slice(1, 3), 16), parseInt(f[1].slice(3, 5), 16), parseInt(f[1].slice(5), 16)]), semCor = est.v !== "temp";
    for (let j = 0; j < H; j++) { const la = latDe(a + (b - a) * (j + .5) / H), l0 = Math.floor(la), fy = la - l0; for (let i = 0; i < W; i++) { const lo = CX[0] + (CX[1] - CX[0]) * (i + .5) / W, o0 = Math.floor(lo), fx = lo - o0; let s = 0, w = 0; for (const [dy, dx, p] of [[0, 0, (1 - fy) * (1 - fx)], [0, 1, (1 - fy) * fx], [1, 0, fy * (1 - fx)], [1, 1, fy * fx]]) { const g = G[k(l0 + dy, o0 + dx)]; if (g === g) { s += p * g; w += p; } } if (w < .5) continue; s /= w; let c = 0; for (let q = 1; q < F.length; q++) if (s >= F[q][0]) c = q; const z = 4 * (j * W + i); im.data[z] = F[c][1]; im.data[z + 1] = F[c][2]; im.data[z + 2] = F[c][3]; im.data[z + 3] = c === 0 && semCor ? 0 : 255; } }
  }
  x.putImageData(im, 0, 0); const f = mapa?.getSource?.("previsao"); if (f) { f.play(); f.pause(); mapa.triggerRepaint(); }
}
function rotulo(h) {
  const t = est.malha?.t[est.i0 + h]; if (!t) return "Sem dados"; if (!h) return "Agora, " + t.slice(11, 13) + "h";
  return new Date(t + ":00Z").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }) + ", " + t.slice(11, 13) + "h";
}
function pintar() {
  const V = VARS[est.v], vs = valores(est.v), m = est.malha; $("#hora").textContent = rotulo(est.h); $("#legenda").innerHTML = V.faixas.map((f) => `<span style="background:${f[1]};color:${f[2]}">${f[3]}</span>`).join(""); $("#legenda").title = V.nome + " (" + V.un + ")"; pintarMancha();
  for (const p of pontos) if (p.el) { const i = m?.ix.get(C.chaveCelula(p.lat, p.lon)), md = medido(p), x = md ? md.t : i == null ? null : vs?.[i][est.h], c = cor(est.v, x), e = p.el.firstChild; e.style.background = c[1]; e.style.color = c[2]; e.textContent = n(x, V.d) + ({ temp: "°", sev: "%", falta: "×" }[est.v] || ""); p.el.title = p.nome + (md ? `: ${n(md.t)} °C medidos ${hm(md.quando)}` : ""); p.el.setAttribute("aria-label", `${p.nome}: ${n(x, V.d)} ${V.un}${md ? ", medido" : ", previsto"}`); p.el.style.display = $("#cCapitais").checked && !["usinas", "rede"].includes(est.aba) ? "" : "none"; }
  $(".tempo").hidden = est.aba === "usinas" || est.aba === "rede" && est.cl !== "risco";
  arrumar(); if (!mapa?.getSource?.("linhas") || !mapa.getLayer("se")) return; const ver = (id, on) => (Array.isArray(id) ? id : [id]).forEach((k) => mapa.setLayoutProperty(k, "visibility", on ? "visible" : "none"));
  filtrarLinhas(); ver("se", ($("#cSe").checked && est.aba !== "usinas") || est.aba === "rede"); ver("usinas", naUsina()); ver("rios", $("#cRios").checked); for (const l of todas) { const v = nivelHora(l, est.h); if (v !== l.pint) { mapa.setFeatureState({ source: "linhas", id: l.i }, { n: v }); l.pint = v; } }
  ver("nuvens", $("#cNuvens").checked); ver("relatos", $("#cRel").checked && !["usinas", "rede"].includes(est.aba)); ver("faltas", $("#cFaltas").checked && !["usinas", "rede"].includes(est.aba)); ver(["avisosF", "avisosL"], $("#cAvisos").checked); ver("fogo", $("#cFogo").checked); ver("cam", $("#cCam").checked && !["usinas", "rede"].includes(est.aba)); ver("raios", $("#cRaios").checked);
}
let desenhado = null;
function pintarFontes() { const np = pontos.length; estacoes(); if (np !== pontos.length || !pintarFontes.t) { pintarFontes.t = 1; pintar(); }
  const p = est.pub; if (!p || !mapa?.getSource?.("linhas") || !porId.size) return; const cams = cameras(), chave = p.quando + "|" + cams.length + "|" + (est.rel?.quando || 0); if (desenhado === chave) return; desenhado = chave; marcarCidade(); const meu = minhaCidade()?.id;
  por("faltas", p.faltas.filter((f) => f[1] > 0 && porId.has(f[0]) && f[0] !== meu).map((f) => { const c = porId.get(f[0]); return geo("Point", [c[4], c[3]], { id: f[0], n: f[1], icone: iconeFalta(f) }); })); { const m = new Map(); for (const x of est.rel?.u || []) if (x[1] > Date.now() - 6 * HR) m.set(x[0], (m.get(x[0]) || 0) + x[2]); por("relatos", [...m].filter(([k]) => porId.has(k)).map(([k, q]) => { const c = porId.get(k); return geo("Point", [c[4], c[3]], { id: k, icone: "onda|" + q }); })); $("#cRelS").textContent = m.size ? `${n(m.size)} cidades nas últimas 6 h` : "Nenhum nas últimas 6 h"; } por("rios", (p.rios || []).map((x, i) => geo("Point", [x[1], x[0]], { i, q: x[2] }))); $("#cRiosS").textContent = p.rios?.length ? `${n(p.rios.length)} estações, ${n(p.rios.filter((x) => x[2] > 1).length)} acima do normal` : "Sem dado agora"; por("fogo", p.fogo.map((f) => geo("Point", [f[1], f[0]], {}))); por("cam", cams.map((x, i) => geo("Point", [x.lon, x.lat], { i })));
  por("avisos", p.avisos.map((x) => geo("MultiPolygon", x.pol.map((q) => [[...q, q[0]].map((z) => [z[1], z[0]])]), { id: x.id })));
  por("raios", (p.raios?.g || []).map((x) => geo("Point", [x[1], x[0]], {}))); $("#cRaiosS").textContent = p.raios?.g ? `Satélite: ${n(p.raios.g.reduce((s, x) => s + x[2], 0))} na última hora` : "Satélite sem dado agora"; $("#cAvisosS").textContent = `Defesa Civil: ${p.avisos.length} em vigor`; $("#cFogoS").textContent = `INPE: ${n(p.fogo.length)} focos em 24 h`; $("#cCamS").textContent = `${cams.length} públicas`; $("#cFaltasS").textContent = `${n(p.faltas.reduce((s, f) => s + f[1], 0))} clientes (Enel, CPFL, RGE, Copel, Cemig)`; if (est.rede?.linhas.length) $("#cRedeS").textContent = `ONS: ${n(est.rede.linhas.length)} linhas, em todo o mapa`;
}
const cameras = () => [...(est.pub?.cameras || []), ...(est.cofre?.cameras || []).map((c) => ({ ...c, link: c.url, img: /\.(jpe?g|png|webp|gif|cgi)(\?|$)/i.test(c.url) ? c.url : null, fonte: "Cofre" }))];

/* ---------- lugar: cidade escolhida ou ponto do mapa ---------- */
function tempo(c) {
  if (c == null) return ["Sem dado", "nuvem"]; if (c === 0) return ["Céu limpo", "sol"]; if (c <= 2) return ["Parcialmente nublado", "sol-nuvem"]; if (c === 3) return ["Nublado", "nuvem"];
  if (c <= 48) return ["Neblina", "nuvem"]; if (c <= 57) return ["Garoa", "chuva"]; if (c <= 67) return ["Chuva", "chuva"]; if (c <= 77) return ["Neve", "chuva"]; if (c <= 82) return ["Pancadas de chuva", "chuva"]; if (c <= 86) return ["Neve", "chuva"]; return ["Trovoadas", "raio"];
}
function icone(k) {
  const sol = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffc94d"/>`, nuv = '<path d="M17 45a10 10 0 0 1 1-20 14 14 0 0 1 27-1 10.500 10.500 0 0 1 1 21z" fill="#c9d6ea"/>';
  const g = { sol: sol(32, 32, 15), "sol-nuvem": sol(42, 21, 11) + nuv, nuvem: nuv, chuva: nuv + '<path d="M22 50l-3 8M33 50l-3 8M44 50l-3 8" stroke="#4cc3ff" stroke-width="3.500" stroke-linecap="round"/>', raio: nuv + '<path d="M34 42l-8 11h7l-3 9 10-13h-7l4-7z" fill="#ffc94d"/>' };
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${g[k]}</svg>`;
}
let pedido = 0;
const minhaCidade = () => { const c = est.perfil && porId.get(est.perfil.id); return c ? comoCidade(c) : null; };
const quandoH = (t) => (t.slice(0, 10) === horaAtual().slice(0, 10) ? "hoje às " : "amanhã às ") + t.slice(11, 13) + "h", diaH = (t) => { const d = Math.round((Date.parse(t.slice(0, 10)) - Date.parse(horaAtual().slice(0, 10))) / 864e5); return d <= 1 ? quandoH(t) : rotuloDe(t); };
function blocoRisco(p) {
  const h = riscoDe(p), mu = MU.get(idDe(p)); if (!h?.length) return est.pronto ? "<p class='dica'>Sem previsão de rede para este ponto.</p>" : "<p class='dica'>Carregando previsão da rede…</p>";
  const pico = h.reduce((a, x) => x.vezes > a.vezes ? x : a), nv = pico.nivel, dia = 1 - h.slice(0, 24).reduce((s, x) => s * (1 - x.pNova), 1), f = est.faltas?.get(idDe(p)), sg = sagDe(p, h), meu = meuAjuste(idDe(p)), s24 = sg && 1 - Math.exp(-sg.slice(0, 24).reduce((s, x) => s + x.leve, 0)), g24 = sg && 1 - Math.exp(-sg.slice(0, 24).reduce((s, x) => s + x.grave, 0)), ra = raiosPerto(p), s0 = serieDe(p.lat, p.lon), ip = h.indexOf(pico), porque = !s0 ? [] : [[Math.max(...s0.raj.slice(Math.max(0, ip - 3), ip + 1)) >= 45, "rajadas"], [s0.cod.slice(Math.max(0, ip - 3), ip + 1).some((c) => c >= 95), "trovoadas"], [s0.chuva.slice(Math.max(0, ip - 3), ip + 1).reduce((x, y) => x + (y || 0), 0) >= 10, "chuva forte"]].filter((x) => x[0]).map((x) => x[1]), e = mu && base.empresas[mu[5]], ce = cargaDe(porId.get(idDe(p))?.[2]), cd = est.pub?.cemigDet?.[idDe(p)];
  return `<div class="sev" style="background:${NCOR[nv][0]};color:${NCOR[nv][1]}"><b>${["Risco normal de faltar energia", "Atenção: risco maior de faltar energia", "Risco alto de faltar energia", "Risco crítico de faltar energia"][nv]}</b><small>${pico.vezes < 1.5 ? "Nenhuma hora fora do comum nas próximas 48 horas." : `Pico ${diaH(pico.t)}: ${n(pico.vezes, 1)} vezes o comum daqui${porque.length ? ", com " + porque.join(" e ") : ""}.`}</small></div>
    ${ra ? `<p class="alerta">${ra === 1 ? "1 raio" : n(ra) + " raios"} a até 40 km na última hora, por satélite.</p>` : ""}
    ${ce?.al ? `<p class="alerta">${textoQueda(ce)}</p>` : ""}
    ${grafico("Clientes sem luz, hora a hora", "por 10 mil", h.map((x) => x.sem10mil), 0, "", true, h.map((x) => cor("falta", x.vezes)[1]))}
    ${historico24(est.hist?.m[idDe(p)], "Medido nas últimas 24 h")}
    <dl><div><dt>Agora, medido</dt><dd>${f ? (f[2] ? `${n(f[1])} de ${n(f[2])}` : n(f[1])) : "Sem dado aberto"}<small>${f ? `clientes sem luz${f[2] ? `, ${n(1e4 * f[1] / f[2], 1)} por 10 mil` : ""}` : "ao vivo desta distribuidora"}</small></dd></div>${cd && f?.[1] ? `<div><dt>Atendimento da Cemig</dt><dd>${cd[1] === 1 ? "1 equipe" : n(cd[1]) + " equipes"}<small>${cd[0] === 1 ? "1 ocorrência" : n(cd[0]) + " ocorrências"}, em média ${n(cd[2], cd[2] < 10 ? 1 : 0)} h sem luz</small></dd></div>` : ""}<div><dt>Próxima hora, previsto</dt><dd>${n((h[1] || h[0]).sem10mil)} por 10 mil<small>faixa provável: ${n((h[1] || h[0]).p10)} a ${n((h[1] || h[0]).p90)}</small></dd></div><div><dt>Faltar na sua casa em 24 h</dt><dd>${pc(dia, 1)}</dd></div>${sg ? `<div><dt>Oscilação de tensão em 24 h</dt><dd>${pc(s24, 0)}<small>forte, que desliga máquinas: ${pc(g24, 0)}</small>${meu ? `<small>pelos seus relatos: <b>${pc(1 - (1 - s24) ** meu.f, 0)}</b></small>` : ""}</dd></div>` : ""}</dl>
    ${blocoRelatos(p)}
    ${sg ? grafico("Chance de oscilação, hora a hora", "%", sg.map((x) => 100 * x.p), 1, "#ffab4d", true) : ""}
    ${ce ? `<div data-carga>${grafico(`Consumo: ${ce.nome}`, "MW", ce.s.map((x) => x[1]), 0, "#8fe0b8", false, null, ["há 24 h", "há 12 h", hm(ce.s.at(-1)[0] * 6e4)])}<p class="dica">${n(ce.v)} MW agora, ${Math.abs(ce.dp) < 1 ? "como programado pelo ONS" : `${n(Math.abs(ce.dp), 0)}% ${ce.dp < 0 ? "abaixo" : "acima"} do programado pelo ONS`}.</p></div>` : ""}
    <details><summary>Ver todas as horas</summary><table class="tab horas"><thead><tr><th>Hora</th><th>Nível</th><th>Sem luz em 10 mil</th><th>Oscila&shy;ção</th><th>Rajada</th><th>Chuva</th></tr></thead><tbody>${h.map((x, i) => `<tr><td>${rotuloDe(x.t)}</td><td><i style="background:${cor("falta", x.vezes)[1]}"></i>${C.NIVEIS[x.nivel]}</td><td>${n(x.sem10mil)}</td><td>${sg ? pc(sg[i].p, 0) : "–"}</td><td>${n(s0?.raj[i])}</td><td>${n(s0?.chuva[i], 1)}</td></tr>`).join("")}</tbody></table></details>
    ${mu ? `<details><summary>Histórico de ${esc(porId.get(mu[0])[1])}</summary><dl><div><dt>Sem luz por ano</dt><dd>${n(mu[1] * 8.76e-3, 1)} h<small>Brasil: ${n(base.brasil * 8.76e-3, 1)} h</small></dd></div><div><dt>Interrupções por ano</dt><dd>${n(mu[2], 1)}<small>por cliente</small></dd></div></dl>${mu[6].length ? `<p class="dica">Causas que mais pesam: ${mu[6].map(([c, q]) => `${base.causas[c].toLowerCase()} (${q}%)`).join(", ")}.</p>` : ""}<p class="dica">Registros da ANEEL, novembro de 2025 a outubro de 2026.</p></details>` : ""}
    ${e ? `<p class="dica">Distribuidora: <b>${esc(e[0])}</b>${e[1] ? `. <a target="_blank" rel="noopener" href="${esc(e[1])}">Ver faltas de energia no site dela</a>` : ""}</p>` : ""}`;
}
const itemLinha = (l, extra = "") => `<li><button type="button" data-l="${esc(l.id)}"><span><b>${esc(l.nome)}</b><small>${kv(l)}, ${n(l.km)} km${extra}${l.risco ? `. Falha em 24 h: ${pc(l.risco.p24)}` : ""}</small></span>${l.nivel == null ? "" : `<span class="selo" style="flex:none;background:${NCOR[l.nivel][0]};color:${NCOR[l.nivel][1]}">${C.NIVEIS[l.nivel]}</span>`}</button></li>`;
const linhasPerto = (p, km = 60) => todas.map((l) => [l, distLinha(l, p)]).filter((x) => x[1] <= km).sort((a, b) => (b[0].nivel ?? 0) - (a[0].nivel ?? 0) || a[1] - b[1]);
async function desenharLugar(D, p, meu, inicio) {
  const ehMinha = p.id && p.id === est.perfil?.id, perto = linhasPerto(p), cams = cameras().map((c, i) => [c, i, C.distKm([c.lat, c.lon], [p.lat, p.lon])]).filter((x) => x[2] < 80).sort((a, b) => a[2] - b[2]).slice(0, 4), us = usinas.filter((u) => u.mw >= 5 && C.distKm([u.lat, u.lon], [p.lat, p.lon]) <= 50).slice(0, 4), uf = p.uf, txt = `Risco de falta de energia em ${p.nome}, hora a hora`, link = location.origin + location.pathname + (p.id ? "?cidade=" + p.id : "");
  D.innerHTML = `${inicio ? "" : '<button class="voltar" type="button">← Voltar</button>'}<div class="dt"><div class="topo"><div><h2>${esc(p.nome)}</h2><p>${esc(uf ? NOMEUF[uf] || uf : `${n(p.lat, 2)}, ${n(p.lon, 2)}`)}</p></div>${inicio ? '<button type="button" class="leve" data-trocar>Trocar cidade</button>' : p.id && !ehMinha ? '<button type="button" class="leve" data-minha>Usar como minha cidade</button>' : ""}</div>
    ${blocoRisco(p)}<div data-tempo><p class="dica">Carregando o tempo…</p></div>
    <h2 class="h">Linhas de transmissão a até 60 km</h2>${perto.length ? `<button type="button" class="leve larga" data-linhas></button><ol class="lista">${perto.slice(0, 6).map(([l, d]) => itemLinha(l, `, a ${n(d)} km`)).join("")}</ol>${perto.length > 6 ? `<p class="dica">E mais ${perto.length - 6}. Veja todas na aba Malha.</p>` : ""}` : `<p class="dica">${est.rede ? "Nenhuma linha da rede básica." : "Carregando a rede do ONS…"}</p>`}
    ${us.length ? `<h2 class="h">Usinas a até 50 km</h2><ol class="lista">${us.map((u) => itemUsina(u)).join("")}</ol>` : ""}
    ${cams.length ? `<h2 class="h">Câmeras perto</h2><ol class="lista">${cams.map(([c, i, d]) => `<li><button type="button" data-c="${i}"><span><b>${esc(c.nome)}</b><small>${esc(c.fonte)}, a ${n(d)} km</small></span></button></li>`).join("")}</ol>` : ""}
    <h2 class="h">Ver no Google</h2><div class="botoes"><a target="_blank" rel="noopener" href="https://www.google.com/maps/@${p.lat},${p.lon},13z">Google Maps</a><a target="_blank" rel="noopener" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lon}">Street View</a><a target="_blank" rel="noopener" href="https://www.google.com/maps/@${p.lat},${p.lon},13z/data=!5m1!1e1">Trânsito</a></div>
    <h2 class="h">Compartilhar</h2><div class="botoes"><a target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(txt + ": " + link)}">WhatsApp</a><a target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(txt)}">Telegram</a></div></div>`;
  const h = riscoDe(p); if (h) ligar(D, h); ligarH(D); D.centro = [p.lat, p.lon]; botaoLinhas(D, perto.map((x) => x[0])); const T = D.querySelector("[data-tempo]");
  D.querySelector("[data-trocar]")?.addEventListener("click", () => boasVindas()); D.querySelector("[data-minha]")?.addEventListener("click", () => { salvarPerfil({ ...est.perfil, id: p.id }); irAba("cidade"); });
  try {
    const { d, velho, t } = await pedir(url(p.lat, p.lon)); if (!T.isConnected || meu !== undefined && meu !== pedido) return; const s = serie(d), w = tempo(s.cod[0]), dd = d.daily, dia = (x, i) => i === 0 ? "Hoje" : new Date(x + "T12:00Z").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", timeZone: "UTC" });
    T.innerHTML = `<h2 class="h">Tempo</h2>${velho ? `<p class="dica">Previsão obtida ${hm(t)}, sem conexão agora.</p>` : ""}<div class="agora">${icone(w[1])}<strong>${n(s.temp[0])}°</strong><span>${w[0]}<br>Chuva ${n(s.prob[0])}%, rajada ${n(s.raj[0])} km/h</span></div>${grafico("Temperatura", "°C", s.temp, 0, "#ffab4d")}${grafico("Chuva", "mm/h", s.chuva, 1, "#4cc3ff", true)}${grafico("Rajadas", "km/h", s.raj, 0, "#8fe0b8")}
      <details><summary>Próximos 7 dias</summary><table class="dias"><tbody>${dd.time.map((x, i) => `<tr><td>${dia(x, i)}</td><td title="${tempo(dd.weather_code[i])[0]}">${icone(tempo(dd.weather_code[i])[1])}</td><td>${n(dd.precipitation_sum[i], 1)} mm</td><td class="mn">${n(dd.temperature_2m_min[i])}°</td><td>${n(dd.temperature_2m_max[i])}°</td></tr>`).join("")}</tbody></table></details>`; ligar(T, s);
  } catch (e) { if (T.isConnected) T.innerHTML = `<p class="dica">${e.message === "limite" ? "O limite de consultas da Open-Meteo foi atingido. Tente mais tarde." : "O tempo detalhado não carregou. A previsão de falta de energia continua valendo."}</p>`; }
}
const NOMEUF = { AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins" };
const detalhe = () => { pedido++; mostrar("detalhe"); $("#detalhe").scrollTop = 0; if (innerWidth <= 760) $("#painel").scrollIntoView({ behavior: "smooth" }); return $("#detalhe"); };
let lugar = null;
function abrirLugar(p, z) { const D = detalhe(); if (mostra.size) { mostra = new Set(); filtrarLinhas(); } if (z && mapa) mapa.flyTo({ center: [p.lon, p.lat], zoom: Math.max(mapa.getZoom(), z) }); desenharLugar(D, p, pedido); lugar = est.malha && est.rede ? null : { p, pedido }; }
function telaCidade() {
  const c = minhaCidade(); if (c) return desenharLugar($("#cidade"), c, undefined, true);
  const top = est.malha && pontos.map((p) => { const h = riscoDe(p); return h && { p, x: h.slice(0, 24).reduce((a, b) => b.vezes > a.vezes ? b : a) }; }).filter(Boolean).sort((a, b) => b.x.vezes - a.x.vezes).slice(0, 8);
  $("#cidade").innerHTML = `<h2>Escolha a sua cidade</h2><p class="dica">Você vê o risco de faltar energia a cada hora, o tempo e as linhas por perto.</p><button type="button" class="cheio" data-trocar>Escolher cidade</button>${top ? `<h2>Capitais com maior risco em 24 h</h2><ol class="lista">${top.map(({ p, x }) => `<li><button type="button" data-cap="${pontos.indexOf(p)}"><span><b>${esc(p.nome)}</b><small>Pico ${diaH(x.t)}</small></span><span class="selo" style="flex:none;background:${cor("falta", x.vezes)[1]};color:${cor("falta", x.vezes)[2]}">${n(x.vezes, 1)}×</span></button></li>`).join("")}</ol>` : ""}`;
  $("#cidade [data-trocar]").onclick = () => boasVindas();
}
const rotuloDe = (t) => new Date(t + ":00Z").toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }) + " " + t.slice(11, 13) + "h";
function grafico(nome, un, a, d, corL, barras, cores, eixo = ["agora", "+24 h", "+48 h"]) {
  const v = a.map((x) => x ?? 0), mx = Math.max(...v), mn = barras ? 0 : Math.min(...v), tp = cores ? mx : barras ? Math.max(mx, 2) : mx, amp = tp - mn || 1;
  const X = (i) => 4 + i * 302 / (v.length - 1), Y = (x) => 62 - (x - mn) / amp * 50;
  const corpo = barras ? v.map((x, i) => x > 0 ? `<rect x="${Math.max(0, X(i) - 115 / v.length)}" y="${Y(x)}" width="${230 / v.length}" height="${62 - Y(x)}" fill="${cores ? cores[i] : corL}"/>` : "").join("") : `<polyline points="${v.map((x, i) => X(i).toFixed(1) + "," + Y(x).toFixed(1)).join(" ")}" fill="none" stroke="${corL}" stroke-width="2" stroke-linejoin="round"/>`;
  return `<figure class="gr" data-d="${d}" data-un="${un}" data-v="${v.join()}"><figcaption>${nome}<span>${barras ? `máx. ${n(mx, d)}` : `${n(mn, d)} a ${n(mx, d)}`} ${un}</span></figcaption><svg viewBox="0 0 310 78" preserveAspectRatio="none" role="img" aria-label="${nome}, de ${eixo[0]} a ${eixo[2]}, máximo ${n(mx, d)} ${un}"><path d="M4 62H306" stroke="#3a4970"/>${corpo}<path class="cz" stroke="#fff" stroke-opacity=".7"/><text x="4" y="75">${eixo[0]}</text><text x="155" y="75" text-anchor="middle">${eixo[1]}</text><text x="306" y="75" text-anchor="end">${eixo[2]}</text></svg></figure>`;
}
function ligar(D, s) {
  D.querySelectorAll(".gr").forEach((f) => {
    const g = f.querySelector("svg"), leg = f.querySelector("figcaption span"), orig = leg.textContent, v = f.dataset.v.split(",").map(Number);
    g.onpointermove = (e) => { const r = g.getBoundingClientRect(), i = Math.max(0, Math.min(v.length - 1, Math.round(((e.clientX - r.left) / r.width * 310 - 4) / 302 * (v.length - 1)))), x = 4 + i * 302 / (v.length - 1); g.querySelector(".cz").setAttribute("d", `M${x} 8V62`); leg.textContent = `${rotuloDe(s.t[i])}: ${n(v[i], +f.dataset.d)} ${f.dataset.un}`; };
    g.onpointerleave = () => { g.querySelector(".cz").removeAttribute("d"); leg.textContent = orig; };
  });
}


/* ---------- linhas: lista e detalhe ---------- */
let filtro = "";
function telaRede() {
  const R = $("#rede"), c = minhaCidade(), o = est.pub?.ons || [], proprias = todas.filter((l) => l.grupo), q = chao(filtro.trim()), lista = (v) => `<ol class="lista">${v.join("")}</ol>`;
  const achou = q.length > 1 ? todas.filter((l) => chao(`${l.nome} ${l.kv} ${l.ag || ""}`).includes(q)).sort((a, b) => (b.risco?.vezes ?? 0) - (a.risco?.vezes ?? 0)) : null, perto = c ? linhasPerto(c, 80) : [], pior = [...todas].filter((l) => l.risco).sort((a, b) => b.risco.vezes - a.risco.vezes).slice(0, 8);
  R.innerHTML = `${achou ? "" : topoMalha()}<label class="campo">Buscar linha<input type="search" id="fl" value="${esc(filtro)}" placeholder="Subestação, tensão ou empresa" autocomplete="off"></label><div id="listas">${achou ? `<h2>${n(achou.length)} encontradas</h2>${lista(achou.slice(0, 40).map((l) => itemLinha(l)))}` : `
    ${!est.rede ? "<p class='dica'>Carregando a rede do ONS…</p>" : est.rede.falhou ? "<p class='alerta'>A rede do ONS não carregou. Recarregue a página.</p>" : ""}${c ? `<h2>Perto de ${esc(c.nome)}</h2>${perto.length ? lista(perto.slice(0, 15).map(([l, d]) => itemLinha(l, `, a ${n(d)} km`))) : "<p class='dica'>Nenhuma linha da rede básica a até 80 km.</p>"}` : ""}
    ${pior.length ? `<h2>Maior risco no Brasil, 24 h</h2>${lista(pior.map((l) => itemLinha(l)))}` : ""}
    ${maioresSE()}
    <h2>Minhas linhas</h2>${proprias.length ? lista(proprias.map((l) => itemLinha(l))) : "<p class='dica'>Cadastre uma linha que não está no mapa do ONS, como um alimentador de 13,8 kV. Ela fica salva só neste aparelho.</p>"}
    <details><summary>Adicionar linha</summary><form id="fNova"><label>Nome<input name="nome" required maxlength="80"></label><div class="dois"><label>Tensão (kV)<input name="kv" inputmode="decimal" required></label><label>Carga máxima (MW)<input name="carga" inputmode="decimal"></label></div><label>Início (latitude, longitude)<input name="a" required placeholder="-22.47, -44.45"></label><label>Fim (latitude, longitude)<input name="b" required></label><label>Extensão (km), se souber<input name="km" inputmode="decimal"></label><button class="cheio" type="submit">Salvar linha</button><p class="erro" role="alert"></p></form></details>
    ${o.length ? `<h2>Interrupções na rede do ONS</h2><p class="dica">Últimos registros publicados. Não são em tempo real.</p><table class="tab"><tbody>${o.slice(0, 6).map((x) => `<tr><td><b>${esc(x.uf || x.sis)}</b><small>${esc(x.ag)}, ${esc(x.t.slice(8, 10) + "/" + x.t.slice(5, 7) + " " + x.t.slice(11, 16))}</small></td><td>${n(x.mw)} MW${x.min != null ? `<small>${n(x.min)} min</small>` : ""}</td></tr>`).join("")}</tbody></table>` : ""}`}</div>`;
  $("#fl").oninput = (e) => { filtro = e.target.value; clearTimeout(telaRede.t); telaRede.t = setTimeout(() => { telaRede(); const i = $("#fl"); i.focus(); i.setSelectionRange(filtro.length, filtro.length); }, 250); };
  const f = $("#fNova"); if (f) f.onsubmit = (e) => { e.preventDefault(); try { const a = coord(f.a.value), b = coord(f.b.value), l = { id: "m" + Date.now().toString(36), nome: f.nome.value.trim(), kv: num(f, "kv", 1, 1000), carga: num(f, "carga", 0, 10000, true) ?? 0, km: num(f, "km", .1, 600, true) ?? +Math.max(.1, C.distKm(a, b) * 1.1).toFixed(1), g: [a, b] }; if (l.km > 600) throw new Error("O limite é 600 km por linha."); minhas.push(l); refazer(); abrirLinha(l.id, true); } catch (x) { f.querySelector(".erro").textContent = x.message; } };
}
function refazer() { guardar("linhas:sgip", minhas); desenhado = null; calcularLinhas(); desenharRede(); pintar(); pintarFontes(); telaRede(); }
function abrirLinha(id, voar) {
  const l = indice.get(String(id)); if (!l) return; const D = detalhe(), meu = pedido; if (mapa?.getLayer?.("ltS")) mapa.setFilter("ltS", ["==", ["id"], l.i]); if (!mostra.has(l.i)) { mostra = new Set([l.i]); filtrarLinhas(); }
  if (voar && mapa) { const y = l.g.map((q) => q[0]), x = l.g.map((q) => q[1]); mapa.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: { top: 90, bottom: 150, left: 70, right: 70 }, maxZoom: 11 }); }
  const q = { ...l, ...C.doONS(l) }, estim = !l.grupo && !cargas[l.id]; if (!l.grupo) q.carga = l.cc ? 0 : cargas[l.id] || C.cargaEstimada(q); q.s = undefined;
  const topo = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(l.nome)}</h2><p>${kv(l)}, ${n(l.km, l.km < 10 ? 1 : 0)} km${l.ag ? ", " + esc(l.ag) : ""}${l.cc ? " (corrente contínua)" : ""}</p>`, meio = C.amostrar(l.g, 12), pm = meio[Math.floor(meio.length / 2)], s = serieDe(...pm) || serieDe(...meio[0]);
  if (!s || !l.risco) { D.innerHTML = topo + `<p>${est.pronto ? "Sem previsão para esta linha agora." : "Carregando previsão…"}</p></div>`; return; }
  D.innerHTML = topo + "<p>Calculando…</p></div>";
  setTimeout(() => {
    if (meu !== pedido) return; const modelo = l.grupo === "cofre" ? est.priv?.modelo : undefined, a = C.analisar(q, s, { risco: l.risco, modelo: modelo || undefined, n: 100 }), nv = C.nivelRede(a, estim || l.cc), w = a.pior == null ? null : a.horas[a.pior], H = a.horas, uso = w && Math.max(...H.map((o) => o.uso)), dl = (t, v, x = "") => `<div><dt>${t}</dt><dd>${v}${x ? `<small>${x}</small>` : ""}</dd></div>`, resumo = `${l.nome} (${kv(l)}): ${C.FRASES[nv].toLowerCase()}. Chance de falha em 24 h: ${pc(a.p24)}. Estimativa do SGIP Clima`, link = location.origin + location.pathname;
    D.innerHTML = topo + `<div class="sev" style="background:${NCOR[nv][0]};color:${NCOR[nv][1]}"><b>${C.FRASES[nv]}</b><small>${pc(a.p24)} de chance de desligamento em 24 h, ${n(a.vezes, 1)} vezes um dia comum. Pico: ${rotuloDe(H[a.pico].t)}.${!estim && w && w.faixa !== "adequada" ? ` A tensão prevista entra na faixa ${w.faixa}.` : ""}</small></div>
      ${grafico("Chance de falha, hora a hora", "%", H.map((o) => 100 * (1 - Math.exp(-o.lam))), 3, "", true, H.map((_, i) => NCOR[nivelHora(l, i)][0]))}
      <h2 class="h">O que está pesando</h2>${a.contrib.length ? `<ul class="barras">${a.contrib.map((c) => `<li><span>${c.nome}</span><i style="width:${Math.min(100, 100 * c.peso / 3)}%"></i><em>×${n(Math.exp(c.peso), 1)}</em></li>`).join("")}</ul>` : "<p class='dica'>Nenhum fator de clima relevante nas próximas 48 horas.</p>"}${l.risco.fogoKm != null && l.risco.fogoKm < 5 ? `<p class="dica">Foco de queimada a ${n(l.risco.fogoKm, 1)} km do traçado.</p>` : ""}
      ${w ? `<h2 class="h">Tensão prevista</h2>${estim ? `<p class="alerta">A carga real desta linha não é pública. Os números abaixo supõem ${n(q.carga)} MW no pico. Informe a carga para ajustar.</p>` : ""}<dl>${dl("Pior queda", n(w.queda, 1) + "%", `Faixa 10–90%: ${n(w.mc.p10, 1)} a ${n(w.mc.p90, 1)}%`)}${dl("Tensão no fim da linha", n(w.v, 3) + " pu", `Faixa ${w.faixa}, ${rotuloDe(w.t)}`)}${dl("Uso da capacidade", pc(uso, 0), l.amp ? `Nominal ${n(l.amp)} A` : "Limite térmico")}${dl("Condutor", "até " + n(Math.max(...H.map((o) => o.tc))) + " °C")}</dl>${grafico("Queda de tensão", "%", H.map((o) => o.queda), 1, "#ffab4d")}` : `<p class="dica">${l.cc ? "O cálculo de queda de tensão vale só para corrente alternada." : "Informe a carga da linha para calcular a queda de tensão."}</p>`}
      ${l.cc ? "" : `<form id="fCarga" class="emlinha"><label>Carga máxima (MW)<input name="carga" inputmode="decimal" value="${estim ? "" : n(q.carga, 1).replace(/\./g, "")}" placeholder="${n(q.carga)}"></label><button class="cheio" type="submit">Calcular</button><p class="erro" role="alert"></p></form>`}
      ${l.cc ? "" : `<h2 class="h">Se a linha falhar</h2><p class="dica">Supondo ${n(a.linha.scc)} MVA de curto-circuito na origem.</p><dl>${dl("Afundamento abaixo de 90%", pc(a.vtcd.abaixo90, 0), "das faltas, na barra de origem")}${dl("Abaixo de 70%", pc(a.vtcd.abaixo70, 0), "costuma desarmar contatores e inversores")}</dl>`}
      <p class="dica">${l.grupo ? "Parâmetros elétricos típicos da classe de tensão, salvo os que você informou." : `${l.X ? "Traçado e dados elétricos publicados" : "Traçado publicado"} pelo ONS. Clima avaliado ao longo do traçado.`} A taxa de falha de partida é uma estimativa típica da classe.${l.km > 300 && w ? " Em linhas longas, a queda de tensão calculada é menos precisa." : ""}</p>
      <h2 class="h">Compartilhar</h2><div class="botoes"><a target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(resumo + ": " + link)}">WhatsApp</a><a target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(resumo)}">Telegram</a><button type="button" data-csv>Baixar CSV</button>${l.grupo === "minha" ? '<button type="button" data-apagar>Remover linha</button>' : ""}</div></div>`;
    ligar(D, { t: H.map((o) => o.t) });
    const f = $("#fCarga"); if (f) f.onsubmit = (e) => { e.preventDefault(); try { const v = num(f, "carga", 0, 10000, true); if (l.grupo === "minha") { minhas.find((x) => x.id === l.id).carga = v ?? 0; refazer(); } else if (l.grupo === "cofre") throw new Error("Altere esta linha na área do master."); else { if (v) cargas[l.id] = v; else delete cargas[l.id]; guardar("cargas:sgip", cargas); } abrirLinha(l.id); } catch (x) { f.querySelector(".erro").textContent = x.message; } };
    const ap = D.querySelector("[data-apagar]"); if (ap) ap.onclick = () => { if (ap.dataset.ok !== "1") { ap.dataset.ok = "1"; ap.textContent = "Confirmar?"; return; } minhas = minhas.filter((x) => x.id !== l.id); refazer(); irAba("rede"); };
    D.querySelector("[data-csv]").onclick = () => baixarArquivo("linha.csv", "\uFEFFhora;chance_falha_pct;queda_pct;tensao_pu;condutor_C;uso_pct;rajada_kmh;chuva_mm\n" + H.map((o) => [o.t, 100 * (1 - Math.exp(-o.lam)), o.queda, o.v, o.tc, 100 * o.uso, o.h.raj, o.h.chuva].map((v) => typeof v === "number" ? (Number.isNaN(v) ? "" : String(+v.toFixed(4)).replace(".", ",")) : v ?? "").join(";")).join("\n"), "text/csv");
  }, 30);
}
function baixarArquivo(nome, txt, tipo) { const u = URL.createObjectURL(new Blob([txt], { type: tipo })), a = document.createElement("a"); a.href = u; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
function abrirAviso(id) { const x = est.pub.avisos.find((v) => v.id === id); if (!x) return; detalhe().innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(x.nome)}</h2><p>${esc(x.area)}</p><p class="txt">${esc(x.texto)}</p><p>Vale até ${hm(x.fim)}. Fonte: ${esc(x.orgao)}.</p></div>`; }
function abrirSE(i) { const s = est.rede.subestacoes[i], p = { lat: s[1], lon: s[2] }, v = todas.filter((l) => [l.g[0], l.g.at(-1)].some((q) => C.distKm(q, [s[1], s[2]]) < 1.5)), D = detalhe(); if (mostra.size) { mostra = new Set(); filtrarLinhas(); } D.innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>SE ${esc(s[0])}</h2><p>${s.kvs?.length ? `Subestação de ${s.kvs.map((k) => n(k)).join(" e ")} kV` : "Subestação, tensão não informada"}. ${[...new Set(v.map((l) => l.ag).filter(Boolean))].slice(0, 3).map(esc).join(", ")}</p>${fogoSE(s) ? `<p class="alerta">${focos(fogoSE(s))} de queimada a até 2 km nas últimas 24 horas.</p>` : ""}${blocoRisco(p)}<h2 class="h">Linhas ligadas a ela</h2>${v.length ? `<button type="button" class="leve larga" data-linhas></button><ol class="lista">${v.map((l) => itemLinha(l)).join("")}</ol>` : "<p class='dica'>Nenhuma linha da rede básica termina aqui.</p>"}<div class="botoes"><a target="_blank" rel="noopener" href="https://www.google.com/maps/@${s[1]},${s[2]},17z/data=!3m1!1e3">Google Maps</a></div></div>`; const h = riscoDe(p); if (h) ligar(D, h); ligarH(D); D.centro = [s[1], s[2]]; botaoLinhas(D, v); }
function abrirCamera(i) {
  const x = cameras()[i]; if (!x) return; const D = detalhe(), meu = pedido, src = x.yt ? "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(x.yt) : x.canal ? "https://www.youtube-nocookie.com/embed/live_stream?channel=" + encodeURIComponent(x.canal) : x.windy?.startsWith("https://webcams.windy.com/") ? x.windy : null, abre = x.link || (x.yt ? "https://www.youtube.com/watch?v=" + x.yt : x.canal ? `https://www.youtube.com/channel/${x.canal}/live` : null);
  D.innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(x.nome)}</h2><p>${esc(x.fonte)}</p>${x.fora ? "<p class='alerta'>Esta câmera não respondeu na última verificação.</p>" : ""}${src ? `<iframe class="cam video" title="Câmera ${esc(x.nome)}" src="${esc(src)}" allow="encrypted-media; picture-in-picture; fullscreen" referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe>` : x.img ? `<img class="cam" alt="Imagem atual da câmera ${esc(x.nome)}" referrerpolicy="no-referrer" src="${esc(x.img)}">` : ""}<div class="botoes">${abre ? `<a target="_blank" rel="noopener noreferrer" href="${esc(abre)}">${src || x.img ? "Abrir na origem" : "Abrir câmera"}</a>` : ""}<button type="button" data-ir>Ver previsão daqui</button></div><p class="dica">${src || x.img ? "A imagem serve para conferência visual e não entra no cálculo." : "Esta câmera só abre no site de quem a mantém."}</p></div>`;
  D.querySelector("[data-ir]").onclick = () => abrirLugar(maisPerto(x.lat, x.lon) || x); const im = D.querySelector("img.cam"); if (im) { im.onerror = () => im.remove(); const t = setInterval(() => { if (meu !== pedido || !im.isConnected) return clearInterval(t); im.src = x.img + (x.img.includes("?") ? "&" : "?") + "t=" + Date.now(); }, 30000); }
}

/* ---------- agora, usinas, malha e rios ---------- */
const imagens = new Map(), figura = (id) => { if (!imagens.has(id)) imagens.set(id, comoUrl(id)); return `<img class="fig" alt="" src="${imagens.get(id)}">`; };
const item = (attr, fig, a, b, c = "") => `<li><button type="button" ${attr}>${fig}<span><b>${a}</b><small>${b}</small></span>${c ? `<strong>${c}</strong>` : ""}</button></li>`, listar = (v) => `<ol class="lista">${v.join("")}</ol>`;
const EIXO24 = ["há 24 h", "há 12 h", "agora"];
const historico24 = (a, nome, un = "clientes") => a?.filter((x) => x != null).length > 1 ? `<div data-h24>${grafico(nome, un, a, 0, "#ffd84a", true, null, EIXO24)}</div>` : "", ligarH = (D) => { D.querySelectorAll("[data-h24]").forEach((x) => ligar(x, { t: est.hist.t })); const u = D.querySelector("[data-carga]"); if (u) { const a = Object.values(est.carga.a).find((o) => o.s.map((x) => x[1]).join() === u.querySelector(".gr").dataset.v); if (a) ligar(u, { t: a.s.map((x) => new Date(x[0] * 6e4 - 3 * 36e5).toISOString().slice(0, 16)) }); } };
/* Consumo por estado, ONS a cada meia hora */
const AREA = { BA: "BASE", SE: "BASE", AL: "ALPE", PE: "ALPE", PB: "PBRN", RN: "PBRN", TO: "TON" }, NOMEA = { BASE: "Bahia e Sergipe", ALPE: "Alagoas e Pernambuco", PBRN: "Paraíba e Rio Grande do Norte", TON: "Tocantins" };
function cargaDe(uf, area = AREA[uf] || uf) { const o = est.carga?.a[area]; if (!o || Date.now() / 6e4 - o.s.at(-1)[0] > 180) return null; const [t, v, p] = o.s.at(-1); return { ...o, area, v, t, dp: 100 * (v / p - 1), nome: NOMEA[area] || NOMEUF[area] || area }; }
const textoQueda = (o) => `O consumo caiu de forma atípica em ${o.nome}: ${n(-o.d)}% abaixo do habitual, ${hm(o.t * 6e4)}. Em 6 de cada 10 quedas assim, havia pelo menos o dobro de faltas de energia.`;
const fogoSE = (s) => (est.pub?.fogo || []).filter((f) => Math.abs(f[0] - s[1]) < .02 && C.distKm([f[0], f[1]], [s[1], s[2]]) <= 2).length;
const focos = (x) => x === 1 ? "1 foco" : n(x) + " focos", mwT = (x) => !x ? "0 MW" : x >= 1000 ? n(x / 1000, x >= 1e4 ? 1 : 2) + " GW" : n(x, x < 100 ? 1 : 0) + " MW";
const itemUsina = (u) => item(`data-u="${u.i}"`, figura(`us|${u.t}|${u.e}`), esc(u.nome), `${esc(u.mun)}, ${u.uf}${u.e === "x" ? ". Indisponível" : u.e === "a" ? `. Com restrição: ${mwT(u.disp)} disponíveis` : ""}`, mwT(u.mw));
let ordemF = "n", verF = 8;
function telaAgora() {
  const A0 = $("#agora"), p = est.pub; if (!p || !porId.size) { A0.innerHTML = "<p class='dica'>Carregando…</p>"; return; }
  const F = p.faltas.filter((f) => f[1] > 0 && porId.has(f[0])), tot = F.reduce((s, f) => s + f[1], 0), v = ordemF === "n" ? [...F].sort((a, b) => b[1] - a[1]) : F.filter((f) => f[2] >= 1000).sort((a, b) => parte(b) - parte(a));
  const av = [...p.avisos].sort((a, b) => ["Extreme", "Severe"].includes(b.sev) - ["Extreme", "Severe"].includes(a.sev) || b.ini - a.ini), R = new Map(), rg = new Map(); for (const [a, b, q] of p.raios?.g || []) { const k = Math.round(a * 4) + "_" + Math.round(b * 4), o = rg.get(k) || [a, b, 0]; o[2] += q; rg.set(k, o); }
  for (const x of [...rg.values()].sort((a, b) => b[2] - a[2]).slice(0, 30)) { const c = maisPerto(x[0], x[1]); if (c && c.km < 40) { const o = R.get(c.id) || { c, n: 0 }; o.n += x[2]; R.set(c.id, o); } }
  const ra = [...R.values()].sort((a, b) => b.n - a.n), ri = (p.rios || []).map((x, i) => ({ x, i })).filter((o) => o.x[2] > 1).sort((a, b) => b.x[2] - a.x[2]), us = usinas.filter((u) => u.e !== "n" && u.mw >= 30).sort((a, b) => (b.e === "x") - (a.e === "x") || (b.mw - b.disp) - (a.mw - a.disp));
  const rl = (est.rel?.u || []).filter((x) => x[1] > Date.now() - 6 * HR && porId.has(x[0]));
  const qd = Object.keys(est.carga?.a || {}).map((k) => cargaDe(null, k)).filter((o) => o?.al);
  const top = pontos.filter((q) => !q.extra).map((q) => { const h = riscoDe(q); return h && { q, x: h.slice(0, 24).reduce((a, b) => b.vezes > a.vezes ? b : a) }; }).filter((o) => o?.x.vezes >= 1.5).sort((a, b) => b.x.vezes - a.x.vezes).slice(0, 4);
  A0.innerHTML = `<p class="grande"><strong>${n(tot)}</strong> clientes sem luz agora<small>${n(F.length)} cidades. ${hm(p.quando)}. Enel, CPFL, RGE, Copel e Cemig</small></p>${historico24(est.hist?.br, "Total nas últimas 24 h")}
    <h2>Cidades sem luz</h2><div class="escolha" role="group" aria-label="Ordem"><button type="button" data-of="n" aria-pressed="${ordemF === "n"}">Mais clientes</button><button type="button" data-of="p" aria-pressed="${ordemF === "p"}">Maior parte da cidade</button></div>${F.length ? listar(v.slice(0, verF).map((f) => { const c = porId.get(f[0]), q = parte(f); return item(`data-cid="${f[0]}"`, "", `${esc(c[1])}, ${c[2]}`, `${esc(f[3])}${q ? `, ${q < .001 ? "menos de 0,1%" : pc(q)} dos clientes` : ""}`, n(f[1])); })) : "<p class='dica'>Nenhuma falta publicada agora.</p>"}${v.length > verF ? '<button type="button" class="leve larga" data-mais>Ver mais cidades</button>' : ""}
    ${rl.length ? `<h2>Oscilações relatadas em 6 h</h2>${listar(rl.slice(0, 6).map((x) => item(`data-cid="${x[0]}"`, figura("onda|" + x[2]), `${esc(porId.get(x[0])[1])}, ${porId.get(x[0])[2]}`, `${quandoRel(x[1])}, ${HIPC[x[4]?.[0]] || "em análise"}`, gente(x[2]))))}` : ""}
    ${qd.length ? `<h2>Queda atípica de consumo</h2>${qd.map((o) => `<p class="alerta">${textoQueda(o)}</p>`).join("")}` : ""}
    ${top.length ? `<h2>Capitais com risco acima do comum</h2>${listar(top.map(({ q, x }) => item(`data-cap="${pontos.indexOf(q)}"`, "", esc(q.nome), "Pico " + diaH(x.t), n(x.vezes, 1) + "×")))}` : ""}
    ${av.length ? `<h2>Alertas da Defesa Civil</h2>${listar(av.slice(0, 4).map((x) => item(`data-av="${esc(x.id)}"`, figura("aviso"), esc(x.nome[0] + x.nome.slice(1).toLowerCase()), `${esc(x.area)}, até ${hm(x.fim)}`)))}` : ""}
    ${ra.length ? `<h2>Raios na última hora</h2>${listar(ra.slice(0, 4).map((o) => item(`data-cid="${o.c.id}"`, "", `${esc(o.c.nome)}, ${o.c.uf}`, "Vistos por satélite", n(o.n))))}` : ""}
    ${ri.length ? `<h2>Rios acima do normal</h2>${listar(ri.slice(0, 5).map((o) => item(`data-rio="${o.i}"`, figura("rio|" + o.x[2]), esc(o.x[3]), RIO[o.x[2]])))}` : ""}
    ${us.length ? `<h2>Usinas com menos potência disponível</h2>${listar(us.slice(0, 4).map(itemUsina))}` : ""}`; ligarH(A0);
}
let filtroU = "", verU = 25;
function telaUsinas() {
  const U = $("#usinas"); if (!usinas.length) { U.innerHTML = `<p class="dica">${est.usinasFalhou ? "As usinas não carregaram. Recarregue a página." : "Carregando usinas…"}</p>`; return; }
  const q = chao(filtroU.trim()), v = usinas.filter((u) => (est.tu == null || u.t === est.tu) && (q.length < 2 || chao(`${u.nome} ${u.mun} ${u.uf}`).includes(q))), lim = q.length > 1 ? v : [...v].sort((a, b) => (b.e !== "n" && b.mw >= 100) - (a.e !== "n" && a.mw >= 100) || b.mw - a.mw), T = TIPOS.map(([nome, c], t) => ({ nome, c, t, mw: usinas.reduce((s, u) => s + (u.t === t ? u.mw : 0), 0), g: 0 })), vis = new Set(), S = est.pub?.sistema && Date.now() - est.pub.sistema.t < 2 * 36e5 ? est.pub.sistema : null, sv = S && S.g.map((x, i) => [i < 5 ? TIPOS[i][0] : "Solar em telhados", x, i < 5 ? TIPOS[i][1] : "#f3cf5b"]).sort((a, b) => b[1] - a[1]), sg = S && S.g.reduce((a, b) => a + b, 0);
  if (ger) for (const u of usinas) { const k = u.ser || u.id; if (u.h && !vis.has(k)) { vis.add(k); T[u.t].g += [...u.h].reverse().find((x) => x != null) || 0; } } const tg = T.reduce((s, x) => s + x.g, 0);
  U.innerHTML = `<div class="fichas" role="group" aria-label="Tipo de usina">${T.map((x) => `<button type="button" data-tu="${x.t}" aria-pressed="${est.tu === x.t}">${figura(`us|${x.t}|n`)}<span>${x.nome}<small>${mwT(x.mw)}</small></span></button>`).join("")}</div>
    ${sv ? `<h2>De onde vem a energia agora</h2><ul class="barras">${sv.map((x) => `<li><span>${x[0]}, ${mwT(x[1])}</span><i style="width:${100 * x[1] / sg}%;background:${x[2]}"></i><em>${pc(x[1] / sg, 0)}</em></li>`).join("")}</ul><h2>Consumo por região</h2><table class="tab"><tbody>${Object.entries(S.r).map(([k, x]) => `<tr><td><b>${SIS[k]}</b><small>${Math.abs(x[2]) < 50 ? "Equilibrado" : (x[2] > 0 ? "Recebe " : "Envia ") + mwT(Math.abs(x[2]))}</small></td><td>${mwT(x[0])}</td></tr>`).join("")}</tbody></table><p class="dica">ONS ao vivo, ${hm(S.t)}.</p>` : tg ? `<h2>De onde vem a energia</h2><ul class="barras">${[...T].sort((a, b) => b.g - a.g).map((x) => `<li><span>${x.nome}, ${mwT(x.g)}</span><i style="width:${100 * x.g / tg}%;background:${x.c}"></i><em>${pc(x.g / tg, 0)}</em></li>`).join("")}</ul><p class="dica">Usinas acompanhadas pelo ONS, ${dataH(ger.ate)}.</p>` : ""}
    <label class="campo">Buscar usina<input type="search" id="fu" value="${esc(filtroU)}" placeholder="Nome, cidade ou estado" autocomplete="off"></label><h2>${n(v.length)} usinas${q.length < 2 ? ", restrições primeiro" : ""}</h2>${listar(lim.slice(0, verU).map(itemUsina))}${lim.length > verU ? '<button type="button" class="leve larga" data-maisu>Ver mais usinas</button>' : ""}<p class="dica">${esc(est.cadastro)}, a partir de 1 MW. Disponibilidade e geração do ONS.</p>`;
  $("#fu").oninput = (e) => { filtroU = e.target.value; clearTimeout(telaUsinas.t); telaUsinas.t = setTimeout(() => { telaUsinas(); const i = $("#fu"); i.focus(); i.setSelectionRange(filtroU.length, filtroU.length); }, 250); };
}
const dataH = (t) => `${t.slice(8, 10)}/${t.slice(5, 7)} às ${t.slice(11, 13)}h`, SIS = { N: "Norte", NE: "Nordeste", S: "Sul", SE: "Sudeste e Centro-Oeste" };
function textoLocal(u) {
  const l = u.loc; if (!l) return ""; if (l[0] !== "a") return `<p class="dica">Posição corrigida: o cadastro da ANEEL apontava ${n(l[1], l[1] < 10 ? 1 : 0)} km fora. ${{ o: "Local conferido no OpenStreetMap.", d: "Local do ponto de conexão no cadastro da distribuidora.", v: "Local estimado pelas usinas vizinhas do mesmo parque." }[l[0]]}</p>`;
  return `<p class="alerta">Posição aproximada. ${l[1] === "m" ? `O ponto do cadastro da ANEEL cai fora do município informado, ${esc(u.mun)}.` : "O cadastro da ANEEL aponta o centro da cidade, e não o local da usina."}</p>`;
}
function abrirUsina(i, voar) {
  const u = usinas[i]; if (!u) return; const D = detalhe(), k = u.h ? u.h.findLastIndex((x) => x != null) : -1, g = k < 0 ? null : u.h[k], c = maisPerto(u.lat, u.lon), ls = linhasPerto(u, 30), S = est.pub?.sistema, dem = S && S.r[u.reg] && Date.now() - S.t < 2 * 36e5 ? [hm(S.t), S.r[u.reg][0]] : est.pub?.curva?.reg?.[u.reg] ? [dataH(est.pub.curva.reg[u.reg][0]), est.pub.curva.reg[u.reg][1]] : null, dl = (t, v, x = "") => `<div><dt>${t}</dt><dd>${v}${x ? `<small>${x}</small>` : ""}</dd></div>`;
  if (mostra.size) { mostra = new Set(); filtrarLinhas(); } if (voar) mapa?.flyTo({ center: [u.lon, u.lat], zoom: Math.max(mapa.getZoom(), 11) });
  D.innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><div class="topo"><div><h2>${esc(u.nome)}</h2><p>${TIPOS[u.t][0]} em ${esc(u.mun)}, ${NOMEUF[u.uf] || u.uf}</p></div>${figura(`us|${u.t}|${u.e}`)}</div>${u.e !== "n" ? `<p class="alerta">${u.e === "x" ? "Usina indisponível" : `${pc(1 - u.disp / u.mw, 0)} da potência está indisponível`}, segundo o ONS em ${dataH(ger.dispEm)}.</p>` : ""}
    <dl>${dl("Potência", mwT(u.mw), "cadastro da ANEEL")}${u.disp != null ? dl("Disponível", mwT(u.disp), dataH(ger.dispEm)) : ""}${g != null ? dl(u.conj ? "Geração do conjunto" : "Gerando", mwT(g), dataH(ger.t[k])) : ""}${u.ano ? dl("Em operação desde", u.ano) : ""}${dem ? dl("Consumo da região", mwT(dem[1]), `${SIS[u.reg]}, ${dem[0]}`) : ""}</dl>
    ${u.h ? `<div data-ger>${grafico(u.conj ? "Geração do conjunto, 24 h" : "Geração em 24 h", "MW", u.h, u.mw < 100 ? 1 : 0, TIPOS[u.t][1], true, null, [ger.t[0].slice(11, 13) + "h", ger.t[12].slice(11, 13) + "h", ger.t[23].slice(11, 13) + "h"])}</div>${u.conj ? "<p class='dica'>O ONS publica a geração somada das usinas deste conjunto.</p>" : ""}` : "<p class='dica'>O ONS não publica a geração desta usina.</p>"}
    ${ls.length ? `<h2 class="h">Linhas a até 30 km</h2><button type="button" class="leve larga" data-linhas></button>${listar(ls.slice(0, 5).map(([l, d]) => itemLinha(l, `, a ${n(d)} km`)))}` : ""}
    ${textoLocal(u)}
    <div class="botoes">${c ? `<button type="button" data-cid="${c.id}">Previsão em ${esc(c.nome)}</button>` : ""}<a target="_blank" rel="noopener" href="https://github.com/${REPO}/issues/new?title=${encodeURIComponent(`Posição da usina ${u.nome} (${u.id})`)}&body=${encodeURIComponent("Latitude e longitude corretas: ")}">Informar posição certa</a><a target="_blank" rel="noopener" href="https://www.google.com/maps/@${u.lat},${u.lon},15z/data=!3m1!1e3">Google Maps</a></div></div>`;
  D.centro = [u.lat, u.lon]; botaoLinhas(D, ls.map((x) => x[0])); const G = D.querySelector("[data-ger]"); if (G) ligar(G, { t: ger.t.map((t) => t.replace(" ", "T").slice(0, 16)) });
}
const RIO = ["Normal", "Sem classificação", "Acima da cota de alerta", "Acima da cota de alerta", "Acima da cota de inundação"];
function abrirRio(i, voar) { const x = est.pub?.rios?.[i]; if (!x) return; if (voar) { $("#cRios").checked = true; pintar(); mapa?.flyTo({ center: [x[1], x[0]], zoom: Math.max(mapa.getZoom(), 9) }); } const c = maisPerto(x[0], x[1]); detalhe().innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(x[3])}</h2><p>Estação de nível de rio</p><p class="${x[2] > 1 ? "alerta" : "txt"}">Situação: ${RIO[x[2]]}</p><p class="dica">Classificação do Serviço Geológico do Brasil, pela cor da estação no SACE.</p><div class="botoes">${c ? `<button type="button" data-cid="${c.id}">Previsão em ${esc(c.nome)}</button>` : ""}<a target="_blank" rel="noopener" href="https://sace.sgb.gov.br/">Abrir o SACE</a></div></div>`; }
function abrirRegional(i) { const l = regional?.[i]; if (!l) return; let km = 0; for (let k = 1; k < l.g.length; k++) km += C.distKm(l.g[k - 1], l.g[k]); detalhe().innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>Linha regional de ${n(l.kv)} kV</h2><p>Trecho mapeado de ${n(km, 1)} km</p><p class="dica">Traçado do OpenStreetMap, feito por colaboradores. Pode faltar trecho, e a situação de operação não é informada. O cálculo de risco usa só as linhas publicadas pelo ONS.</p></div>`; }
const empMT = (e) => ixMT?.emp[e] || ["Distribuidora", "", 0], kvsT = (t) => String(t).split(";").filter(Boolean).map((x) => n(+x, +x % 1 ? 1 : 0)).join(", ");
async function abrirAlimentador(p, q) {
  const [emp, ano] = empMT(p.e), c = maisPerto(q.lat, q.lng), D = detalhe(), meu = pedido; if (p.nome) mapa.setFilter("mtS", ["==", ["get", "a"], p.a]);
  D.innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${p.at ? "Linha de alta tensão da distribuidora" : `Alimentador ${esc(p.nome)}`}</h2><p>${p.kv ? n(p.kv, p.kv % 1 ? 1 : 0) + " kV" : p.at ? "Entre 69 e 138 kV, tensão não informada no cadastro" : "Tensão não informada"}. ${esc(emp)}</p><dl>${p.sub ? `<div><dt>Sai da subestação</dt><dd>${esc(p.sub)}</dd></div>` : ""}${p.nome ? "<div><dt>Extensão nesta região</dt><dd data-km>…</dd></div>" : ""}</dl>${c ? blocoRisco(comoCidade(porId.get(c.id))) : ""}<p class="dica">O risco acima é o de ${c ? esc(c.nome) : "sua região"}; não há histórico público por alimentador. Traçado do cadastro que a ${esc(emp)} entregou à ANEEL (${ano}). Obras recentes podem não aparecer.</p></div>`;
  if (c) { const h = riscoDe(c); if (h) ligar(D, h); ligarH(D); } if (!p.nome) return; const B = await Promise.all(naTela.split(",").filter(Boolean).map(lerBloco)); if (meu !== pedido) return; let km = 0; for (const x of B) for (const l of x.L) if (l.properties.a === p.a) { const g = l.geometry.coordinates; for (let i = 1; i < g.length; i++) km += C.distKm([g[i - 1][1], g[i - 1][0]], [g[i][1], g[i][0]]); } D.querySelector("[data-km]").textContent = n(km, 1) + " km";
}
async function abrirSEMT(p) {
  const [emp, ano] = empMT(p.e), D = detalhe(), meu = pedido; D.innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>SE ${esc(p.nome)}</h2><p>Subestação de distribuição, ${kvsT(p.kvs)} kV. ${esc(emp)}</p><div data-al></div><p class="dica">Cadastro da ANEEL (${ano}).</p></div>`; const B = await Promise.all(naTela.split(",").filter(Boolean).map(lerBloco)), A = new Map(); if (meu !== pedido) return;
  for (const x of B) for (const l of x.L) if (l.properties.sub === p.nome && l.properties.e === p.e) A.set(l.properties.nome, l.properties.kv); if (A.size) { D.querySelector("[data-al]").innerHTML = `<h2 class="h">Alimentadores</h2>${listar([...A].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, v]) => item(`data-alim="${esc(`${p.e}|${k}|${p.nome}`)}"`, `<i class="cor" style="background:${FAIXAS_KV[faixaKv(v)][1]}"></i>`, esc(k), n(v, v % 1 ? 1 : 0) + " kV")))}<p class="dica">Toque em um alimentador para destacá-lo no mapa.</p>`; }
}
/* Topo da aba Malha: cores, filtro por tensão e queimadas perto da rede */
function topoMalha() {
  const q = todas.filter((l) => l.risco?.fogoKm != null && l.risco.fogoKm <= 2).sort((a, b) => a.risco.fogoKm - b.risco.fogoKm), S = (est.rede?.subestacoes || []).map((s, i) => [s, i]).filter(([s]) => s.kv), sf = S.filter(([s]) => fogoSE(s));
  return `<div class="kvs" role="group" aria-label="Filtrar por tensão">${FAIXAS_KV.slice(0, SEM_KV).map((f, i) => `<button type="button" data-fx="${i}" aria-pressed="${est.fx === i}"><i style="background:${f[1]}"></i>${f[2]}</button>`).join("")}</div><div class="escolha" role="group" aria-label="Cor das linhas"><button type="button" data-cl="kv" aria-pressed="${est.cl !== "risco"}">Cor por tensão</button><button type="button" data-cl="risco" aria-pressed="${est.cl === "risco"}">Cor por risco</button></div>
    <p class="dica">${n(est.rede?.linhas.length)} linhas e ${n(est.rede?.subestacoes.length)} subestações do ONS${ixMT ? `, mais ${n(Object.values(ixMT.km).reduce((a, b) => a + b, 0) / 1e6, 1)} milhões de km de rede de ${ixMT.emp.length} distribuidoras` : ""}. De 69 a 220 kV, aproxime até ver as cidades; 13,8 e 33 kV aparecem mais de perto.</p>${mapa ? `<button type="button" class="leve larga" data-perto>Ver toda a rede ${minhaCidade() ? "em " + esc(minhaCidade().nome) : "no centro do mapa"}</button>` : ""}${q.length + sf.length ? `<h2>Queimadas a até 2 km da rede</h2>${listar([...sf.slice(0, 3).map(([s, i]) => item(`data-se="${i}"`, figura("fogo"), "SE " + esc(s[0]), focos(fogoSE(s)) + " em 24 h")), ...q.slice(0, 5).map((l) => item(`data-l="${esc(l.id)}"`, figura("fogo"), esc(l.nome), `${kv(l)}, foco a ${n(l.risco.fogoKm, 1)} km do traçado`))])}` : ""}`;
}
const maioresSE = () => { const S = est.rede?.subestacoes || [], g = S.map((s, i) => [s, i]).filter(([s]) => s.kv && (est.fx == null || faixaKv(s.kv) === est.fx)).sort((a, b) => b[0].kv - a[0].kv).slice(0, 8); return g.length ? `<h2>Subestações de maior tensão</h2>${listar(g.map(([s, i]) => item(`data-se="${i}"`, figura("se|" + faixaKv(s.kv)), esc(s[0]), s.kvs.map((k) => n(k)).join(", ") + " kV")))}` : ""; };

/* ---------- relatos de oscilação ---------- */
/* Diário deste aparelho: { cidade: { ini, ult, e, k, prev: { hora: esperado }, r: [[quando, tipo, hipótese, sinais]] } } */
const diario = () => guardado("diario:sgip", {}), HR = 36e5;
function esperadoDe(cid) { const c = porId.get(+cid), p = c && comoCidade(c), h = p && riscoDe(p), sg = h && sagDe(p, h); return sg ? Object.fromEntries(sg.map((x) => [x.t, +x.leve.toFixed(5)])) : null; }
function acompanharDiario() { const d = diario(); let mudou = false; for (const [cid, o] of Object.entries(d)) { const novo = esperadoDe(cid); if (!novo) continue; const v = Object.values(novo), media = v.reduce((a, b) => a + b, 0) / v.length, ag = Date.now(); if (ag > o.ult) { o.e = +(o.e + R.esperado(o.ult, ag, { ...novo, ...o.prev }, media)).toFixed(4); o.ult = ag; } o.prev = novo; mudou = true; } if (mudou) guardar("diario:sgip", d); }
/* Só mostra o ajuste depois de um dia de acompanhamento, para não reagir a um relato isolado */
function meuAjuste(cid) { const o = diario()[cid]; return o && o.r.length > 1 && Date.now() - o.ini > 24 * HR ? { f: R.fator(o.k, o.e), k: o.k, e: o.e } : null; }
let contexto = null, pedidoRel = 0;
async function sinaisAqui(p, t) {
  if (!contexto || Date.now() - contexto.lido > 6 * 6e4) contexto = await baixar("contexto.json").then((x) => ({ ...x, lido: Date.now() })).catch(() => ({ r: {}, lido: Date.now() })); const h = R.horaDe(t), guard = contexto.r[h], vivo = est.pub?.raios && Math.abs(Date.now() - t) < HR ? est.pub.raios.g : null, uf = porId.get(p.id)?.[2];
  const raios = vivo || (guard ? Object.entries(guard).map(([k, q]) => { const [a, b] = k.split("_"); return [a / 4, b / 4, q]; }) : null), tempo = (hh) => { const i = est.malha?.t.indexOf(hh); if (!(i >= 0)) return null; const x = C.serieCelula(est.malha, p.lat, p.lon, i, 1); return x && { raj: x.raj[0], chuva: x.chuva[0], cod: x.cod[0] }; };
  return R.sinais({ p, t, raios, tempo, hist: est.hist, total: MU.get(p.id)?.[4], carga: cargaDe(uf), outros: (est.rel?.u || []).map((x) => { const c = porId.get(x[0]); return c && { cidade: x[0], t: x[1] + 9e5, lat: c[3], lon: c[4], nome: c[1] }; }).filter(Boolean) });
}
const quandoRel = (t) => { const h = local(t), hoje = local(Date.now()).slice(0, 10); return `${h.slice(0, 10) === hoje ? "hoje" : h.slice(8, 10) + "/" + h.slice(5, 7)}, ${h.slice(11, 16)}`; }, local = (t) => new Date(t - 3 * HR).toISOString().slice(0, 16), gente = (q) => q === 1 ? "1 pessoa" : n(q) + " pessoas";
function blocoRelatos(p) {
  const id = idDe(p), v = (est.rel?.u || []).filter((x) => x[0] === id && x[1] > Date.now() - 24 * HR), q = v.reduce((a, x) => a + x[2], 0);
  return `<div class="relato"><div><b>Sentiu uma oscilação?</b><small>${q ? `${q === 1 ? "1 relato" : n(q) + " relatos"} aqui em 24 h, o último ${quandoRel(v[0][1])}` : "Conte ao SGIP e veja o que ele captou na mesma hora."}</small></div><button type="button" data-relatar="${id}">Relatar</button></div>`;
}
function abrirRelato(cid) {
  const c = porId.get(+cid), D = $("#relato"); if (!c) return; const p = comoCidade(c), ag = Date.now(); let tipo = 0, t = ag;
  D.innerHTML = `<h2>O que aconteceu em ${esc(p.nome)}?</h2><div class="tipos" role="group" aria-label="Tipo">${R.TIPOS_REL.slice(1).map((x, i) => `<button type="button" data-t="${i + 1}" aria-pressed="false"><b>${x[0]}</b><small>${x[1]}</small></button>`).join("")}</div><h3>Quando?</h3><div class="escolha" role="group" aria-label="Quando">${[["Agora", 0], ["Há 15 min", 15], ["Há 1 h", 60]].map(([x, m], i) => `<button type="button" data-m="${m}" aria-pressed="${!i}">${x}</button>`).join("")}<button type="button" data-m="x" aria-pressed="false">Outra hora</button></div><label class="campo" id="relHora" hidden>Data e hora<input type="datetime-local" min="${local(ag - 24 * HR)}" max="${local(ag)}" value="${local(ag)}"></label><p class="erro" role="alert"></p><button type="button" class="cheio" data-ok disabled>Ver o que o SGIP captou</button><button type="button" class="leve larga" data-fecha>Cancelar</button>`;
  D.onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; if ("fecha" in b.dataset) return D.close(); if (b.dataset.t) { tipo = +b.dataset.t; D.querySelectorAll("[data-t]").forEach((x) => x.setAttribute("aria-pressed", x === b)); D.querySelector("[data-ok]").disabled = false; return; }
    if (b.dataset.m) { D.querySelectorAll("[data-m]").forEach((x) => x.setAttribute("aria-pressed", x === b)); $("#relHora").hidden = b.dataset.m !== "x"; t = b.dataset.m === "x" ? null : Date.now() - b.dataset.m * 6e4; return; }
    if (!("ok" in b.dataset)) return; let q = t ?? Date.parse($("#relHora input").value + ":00-03:00"); if (!(q > Date.now() - 24.5 * HR && q <= Date.now() + 6e4)) { D.querySelector(".erro").textContent = "Escolha um horário nas últimas 24 horas."; return; } b.disabled = true; b.textContent = "Conferindo…"; const meu = ++pedidoRel, l = R.leitura(await sinaisAqui(p, q)); if (meu !== pedidoRel || !D.open) return; guardarRelato(p, q, tipo, l); resultado(p, q, tipo, l);
  }; D.showModal();
}
function guardarRelato(p, t, tipo, l) {
  const d = diario(), prev = esperadoDe(p.id) || {}, novo = !d[p.id], o = d[p.id] ??= { ini: t, ult: Date.now(), e: 0, k: 0, prev, r: [] }; if (o.r.some((x) => Math.abs(x[0] - t) < 10 * 6e4)) return;
  if (!novo && R.CONTA.has(tipo) && t >= o.ini && !o.r.some((x) => R.CONTA.has(x[1]) && R.horaDe(x[0]) === R.horaDe(t))) o.k++; o.r.unshift([t, tipo, l.hip[0], l.v.map((v) => v[0])]); o.r = o.r.slice(0, 200); guardar("diario:sgip", d); telas();
}
function resultado(p, t, tipo, l) {
  const bot = est.pub?.bot, D = $("#relato"); D.innerHTML = `<h2>${esc(p.nome)}, ${quandoRel(t)}</h2><p>${R.TIPOS_REL[tipo][0]}.</p><h3>O que o SGIP captou nessa hora</h3>${l.v.length ? `<ul class="sinais">${l.v.map((x) => `<li>${esc(x[1])}</li>`).join("")}</ul>` : ""}<p class="hip">${esc(l.hip[1])}</p>${bot ? `<a class="cheio" target="_blank" rel="noopener" href="https://t.me/${esc(bot)}?start=${R.codificar(p.id, tipo, t)}">Enviar pelo Telegram e ajudar a prever</a><p class="nota">Abre o Telegram; toque em Iniciar. No site aparecem só a cidade, a hora e quantas pessoas relataram, em cerca de 6 minutos.</p>` : ""}<button type="button" class="leve larga" data-fecha>${bot ? "Guardar só neste aparelho" : "Fechar"}</button><p class="nota">Cheiro de queimado, faísca ou fio caído? Afaste-se e chame a distribuidora ou os bombeiros (193).</p>`;
}
const HIPC = { regional: "parece regional", cidade: "rede da cidade", tempo: "tempo ruim", nenhum: "sem sinal externo" };
function diarioTela() {
  const d = Object.entries(diario()).filter(([k]) => porId.has(+k)); if (!d.length) return `<h2>Seus relatos de oscilação</h2><p class="dica">Nenhum ainda. Quando a luz piscar, toque em Relatar na tela da cidade.</p>`;
  return `<h2>Seus relatos de oscilação</h2>${d.map(([id, o]) => { const a = meuAjuste(id), semS = o.r.filter((x) => R.CONTA.has(x[1]) && x[2] === "nenhum").length; return `<h3>${esc(porId.get(+id)[1])}</h3><p class="dica">Acompanhando desde ${quandoRel(o.ini)}. ${a ? `Eram esperadas ${n(o.e, 1)} oscilações e você relatou ${n(o.k)} depois da primeira.` : "O ajuste pessoal começa após um dia e pelo menos dois relatos."}</p>${semS >= 3 && semS > o.r.length / 2 ? "<p class='alerta'>A maioria dos seus relatos não teve sinal externo. Vale pedir a um eletricista para verificar conexões, aterramento e partida de motores.</p>" : ""}<ul class="hist">${o.r.slice(0, 8).map((x) => `<li><b>${quandoRel(x[0])}</b> ${R.TIPOS_REL[x[1]][0].toLowerCase()}, ${HIPC[x[2]]} <button type="button" class="leve" data-delrel="${id}|${x[0]}">Apagar</button></li>`).join("")}</ul>`; }).join("")}<p class="dica">${est.rel?.br ? `A previsão já usa os relatos de ${gente(est.rel.pessoas)}.` : est.rel?.faltam ? `Para ajustar a previsão do país faltam ${n(est.rel.faltam[0])} oscilações relatadas e ${gente(est.rel.faltam[1])}. Uma cidade se ajusta a partir de 3 pessoas.` : ""}</p>`;
}
function apagarRelato(k) { const [id, t] = k.split("|"), d = diario(), o = d[id]; if (!o) return; const x = o.r.find((y) => y[0] === +t); o.r = o.r.filter((y) => y !== x); if (!o.r.length) delete d[id]; else if (x && R.CONTA.has(x[1]) && x[0] > o.ini) o.k = Math.max(0, o.k - 1); guardar("diario:sgip", d); telaPerfil(); }

/* Busca única: cidade, CEP, usina, subestação e linha */
let achados = [];
async function buscarTudo(q) {
  const k = chao(q.trim()), cep = q.replace(/\D/g, ""), v = [];
  if (/^\d{5}-?\d{3}$/.test(q.trim())) { try { const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(8000) }), d = await r.json(), c = porId.get(+d.ibge); if (c) v.push([`${d.logradouro ? d.logradouro + ", " : ""}${c[1]}, ${c[2]}`, "CEP " + d.cep, "", () => abrirLugar(comoCidade(c), 10)]); } catch { v.push(["Não foi possível consultar o CEP agora", "Digite o nome da cidade", "", () => {}]); } return v; }
  for (const c of acharCidades(q, 5)) v.push([`${c[1]}, ${c[2]}`, "Cidade", "", () => abrirLugar(comoCidade(c), 9)]); if (k.length < 3) return v;
  for (const u of usinas.filter((u) => chao(u.nome).includes(k)).sort((a, b) => chao(b.nome).startsWith(k) - chao(a.nome).startsWith(k) || b.mw - a.mw).slice(0, 4)) v.push([u.nome, `${TIPOS[u.t][0]}, ${mwT(u.mw)}, ${u.mun}, ${u.uf}`, `us|${u.t}|${u.e}`, () => { irAba("usinas"); abrirUsina(u.i, true); }]);
  (est.rede?.subestacoes || []).map((s, i) => [s, i]).filter(([s]) => chao(s[0]).includes(k)).sort((a, b) => (b[0].kv || 0) - (a[0].kv || 0)).slice(0, 4).forEach(([s, i]) => v.push(["SE " + s[0], s.kvs?.length ? s.kvs.map((x) => n(x)).join(", ") + " kV" : "Subestação", "se|" + (s.kv ? faixaKv(s.kv) : SEM_KV), () => irSE(i)])); return v;
}
function irSE(i) { const s = est.rede.subestacoes[i]; mapa?.flyTo({ center: [s[2], s[1]], zoom: Math.max(mapa.getZoom(), 11) }); abrirSE(i); }
{ const q = $("#q"), R = $("#resultados"); let vez = 0; const ir = (i) => { const a = achados[i]; if (!a) return; R.hidden = true; q.value = a[0]; a[3](); }, faz = async () => { const m = ++vez, t = q.value; if (t.trim().length < 2) { R.hidden = true; return; } const v = await buscarTudo(t); if (m !== vez) return; achados = v; R.innerHTML = v.map((a, i) => `<li><button type="button" data-i="${i}">${a[2] ? figura(a[2]) : ""}<span>${esc(a[0])}<small>${esc(a[1])}</small></span></button></li>`).join("") || '<li class="vazio">Nada encontrado.</li>'; R.hidden = false; };
  q.oninput = faz; q.onkeydown = async (e) => { if (e.key === "Enter") { e.preventDefault(); await faz(); ir(0); } if (e.key === "Escape") R.hidden = true; }; R.onclick = (e) => { const b = e.target.closest("button"); if (b) ir(b.dataset.i); }; }

/* ---------- perfil, alertas e primeira visita ---------- */
function salvarPerfil(p) { est.perfil = p; guardar("perfil:sgip", p); desenhado = null; marcarCidade(); pintarFontes(); }
function acharCidades(q, max = 7) { const k = chao(q.trim().replace(/[,/-]\s*[a-z]{2}$/i, "")), uf = q.match(/[,/-]\s*([a-z]{2})$/i)?.[1].toUpperCase(); if (k.length < 2) return []; const v = cidades.filter((c) => (!uf || c[2] === uf) && chao(c[1]).includes(k)), cap = new Set(CAPITAIS.map((c) => c[0] + c[1])); return v.sort((a, b) => (chao(b[1]) === k) - (chao(a[1]) === k) || chao(b[1]).startsWith(k) - chao(a[1]).startsWith(k) || cap.has(b[1] + b[2]) - cap.has(a[1] + a[2]) || a[1].localeCompare(b[1])).slice(0, max); }
function ligarBusca(i, R, escolher) {
  let v = []; const mostra = () => { v = acharCidades(i.value); R.innerHTML = v.map((c, k) => `<li><button type="button" data-i="${k}">${esc(c[1])}, ${c[2]}</button></li>`).join("") || '<li class="vazio">Nenhuma cidade encontrada.</li>'; R.hidden = i.value.trim().length < 2; }, ok = (k) => { if (!v[k]) return; R.hidden = true; i.value = v[k][1] + ", " + v[k][2]; escolher(comoCidade(v[k])); };
  i.oninput = mostra; i.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); mostra(); ok(0); } if (e.key === "Escape") R.hidden = true; }; R.onclick = (e) => { const b = e.target.closest("button"); if (b) ok(b.dataset.i); };
}
let escolhida = null;
function boasVindas() { const d = $("#entrada"), f = d.querySelector("form"); escolhida = minhaCidade(); f.nome.value = est.perfil?.nome || ""; f.lembrar.checked = !naAba(); f.cidade.value = escolhida ? `${escolhida.nome}, ${escolhida.uf}` : ""; f.querySelector(".erro").textContent = ""; d.querySelector("h2").textContent = est.perfil ? "Trocar cidade" : "Bem-vindo ao SGIP Clima"; if (!d.open) d.showModal(); }
{ const d = $("#entrada"), f = d.querySelector("form"), er = (m) => { f.querySelector(".erro").textContent = m; };
  ligarBusca(f.cidade, $("#entradaR"), (c) => { escolhida = c; er(""); });
  $("#gps").onclick = () => { er("Procurando sua posição…"); navigator.geolocation ? navigator.geolocation.getCurrentPosition((g) => { const c = maisPerto(g.coords.latitude, g.coords.longitude); if (!c || c.km > 150) return er("Sua posição parece fora do Brasil. Digite a cidade."); escolhida = c; f.cidade.value = c.nome + ", " + c.uf; er(""); }, () => er("Não foi possível obter a posição. Digite a cidade."), { timeout: 10000 }) : er("Este navegador não informa a posição."); };
  f.onsubmit = (e) => { e.preventDefault(); if (!escolhida || chao(f.cidade.value) !== chao(`${escolhida.nome}, ${escolhida.uf}`)) { const v = acharCidades(f.cidade.value, 1)[0]; escolhida = v && comoCidade(v); } if (!escolhida) return er("Escolha uma cidade da lista."); if (f.lembrar.checked) sessionStorage.removeItem("so:sgip"); else { localStorage.removeItem("perfil:sgip"); sessionStorage.setItem("so:sgip", "1"); } salvarPerfil({ nivel: 2, ...est.perfil, nome: f.nome.value.trim().slice(0, 60), id: escolhida.id }); d.close(); irAba("cidade"); mapa?.flyTo({ center: [escolhida.lon, escolhida.lat], zoom: 9 }); };
  $("#depois").onclick = () => { if (!est.perfil) guardar("perfil:sgip", est.perfil = { nivel: 2 }); d.close(); }; }
function telaPerfil() {
  const P = est.perfil || {}, c = minhaCidade(), bot = est.pub?.bot, nv = P.nivel || 2, notif = "Notification" in window;
  $("#perfil").innerHTML = `<h2>${P.nome ? "Olá, " + esc(P.nome) : "Seu perfil"}</h2><p class="dica">${naAba() ? "Nada fica salvo: some ao fechar a aba." : "Fica salvo só neste navegador, para você continuar de onde parou. Outras pessoas não veem."}</p><div class="quem"><span><b>${c ? esc(c.nome) + ", " + c.uf : "Nenhuma cidade escolhida"}</b><small>Sua cidade</small></span><button type="button" data-trocar>${c ? "Trocar" : "Escolher"}</button></div>
    <h2>Receber alertas</h2><label class="campo">Avisar a partir do nível<select id="nivelP">${[1, 2, 3].map((i) => `<option value="${i}" ${i === nv ? "selected" : ""}>${C.NIVEIS[i]} (${[0, 3, 6, 12][i]} vezes o comum)</option>`).join("")}</select></label>
    ${!c ? "<p class='dica'>Escolha a cidade para ligar os alertas.</p>" : bot ? `<a class="cheio" target="_blank" rel="noopener" href="https://t.me/${esc(bot)}?start=c${c.id}_${nv}">Receber no Telegram</a><p class="dica">Abre o Telegram. Toque em Iniciar e aguarde a confirmação, em até 20 minutos. Para parar, envie /parar.</p>` : "<p class='dica'>O alerta por Telegram ainda não foi ligado pelo administrador do site.</p>"}
    ${c && notif ? `<button type="button" class="leve larga" data-notif>${P.notif && Notification.permission === "granted" ? "Desligar avisos neste navegador" : "Avisar neste navegador"}</button><p class="dica">Funciona enquanto a página estiver aberta.</p>` : ""}
    ${diarioTela()}
    <button type="button" class="leve larga" data-apagar>Apagar meus dados deste aparelho</button>
    <details id="dMaster"><summary>Área do administrador</summary><div id="master"></div></details>`;
  $("#perfil [data-trocar]").onclick = () => boasVindas(); $("#nivelP").onchange = (e) => { salvarPerfil({ ...P, nivel: +e.target.value }); telaPerfil(); };
  { const x = $("#perfil [data-apagar]"); x.onclick = () => { if (x.dataset.ok !== "1") { x.dataset.ok = "1"; x.textContent = "Confirmar: apagar cidade, linhas e acesso?"; return; } apagarTudo(); location.href = location.pathname; }; }
  const b = $("#perfil [data-notif]"); if (b) b.onclick = async () => { const liga = !(P.notif && Notification.permission === "granted"); if (liga && await Notification.requestPermission() !== "granted") { b.textContent = "O navegador bloqueou os avisos"; return; } salvarPerfil({ ...est.perfil, notif: liga }); telaPerfil(); if (liga) notificar(); };
  $("#dMaster").ontoggle = (e) => { if (e.target.open) telaMaster($("#master")); }; if (est.sessao) { $("#dMaster").open = true; }
}
function notificar() { const P = est.perfil, c = minhaCidade(); if (!P?.notif || !c || !("Notification" in window) || Notification.permission !== "granted") return; const h = riscoDe(c); if (!h) return; const x = h.slice(0, 12).reduce((a, b) => b.vezes > a.vezes ? b : a), u = guardado("aviso:sgip", { t: 0, n: 0 }); if (x.nivel < P.nivel || Date.now() - u.t < 6 * 36e5 && x.nivel <= u.n) return; guardar("aviso:sgip", { t: Date.now(), n: x.nivel }); try { new Notification(`Risco ${C.NIVEIS[x.nivel].toLowerCase()} de falta de energia em ${c.nome}`, { body: `Pico ${diaH(x.t)}: ${n(x.vezes)} vezes uma hora comum.`, icon: "icone.png" }); } catch {} }

/* ---------- controles ---------- */
$("#variaveis").innerHTML = Object.entries(VARS).map(([k, v]) => `<button type="button" role="radio" data-v="${k}" aria-checked="${k === est.v}">${v.nome}</button>`).join("");
$("#variaveis").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; est.v = b.dataset.v; $("#cPrev").checked = true; document.querySelectorAll("#variaveis button").forEach((x) => x.setAttribute("aria-checked", x === b)); pintar(); };
{ const I = { Se: "se|3", Usinas: "us|0|n", Rede: null, Faltas: "falta|12|1", Rel: "onda|2", Cam: "cam", Avisos: "aviso", Fogo: "fogo", Rios: "rio|0" }; for (const [k, id] of Object.entries(I)) if (id) $("#c" + k).closest(".chave").insertAdjacentHTML("afterbegin", figura(id)); }
$("#ocultar").onclick = () => { document.querySelectorAll("#camadas input[type=checkbox]").forEach((x) => { x.checked = false; }); mostra = new Set(); pintar(); };
for (const k of ["Prev", "Capitais", "Rede", "Se", "Usinas", "Rios", "Faltas", "Rel", "Raios", "Avisos", "Fogo", "Nuvens", "Cam"]) $("#c" + k).onchange = pintar;
$("#faixa").oninput = (e) => { est.h = +e.target.value; pintar(); };
let anim = 0;
$("#tocar").onclick = () => { if (anim) { clearInterval(anim); anim = 0; } else anim = setInterval(() => { est.h = (est.h + 1) % HORAS; $("#faixa").value = est.h; pintar(); }, 700); $("#tocar").textContent = anim ? "❚❚" : "▶"; $("#tocar").setAttribute("aria-label", anim ? "Pausar animação" : "Animar previsão"); };
document.querySelector(".base").onclick = (e) => { const b = e.target.dataset.base; if (!b || !mapa) return; for (const [k, o] of [["sat", "sat"], ["nomes", "sat"], ["rua", "rua"]]) mapa.setLayoutProperty(k, "visibility", o === b ? "visible" : "none"); document.querySelectorAll(".base button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.base === b)); };
$("#painel").addEventListener("click", (e) => { const l = e.target.closest("[data-l]"), c = e.target.closest("[data-c]"), k = e.target.closest("[data-cap]"); if (l) abrirLinha(l.dataset.l, true); else if (c) { const x = cameras()[c.dataset.c]; mapa?.flyTo({ center: [x.lon, x.lat], zoom: Math.max(mapa.getZoom(), 9) }); abrirCamera(c.dataset.c); } else if (k) { const p = pontos[k.dataset.cap]; abrirLugar(maisPerto(p.lat, p.lon) || p, 7); } else if (e.target.closest(".voltar")) irAba(est.aba, true); else cliquesNovos(e); });
function cliquesNovos(e) {
  const b = e.target.closest("button"), d = b?.dataset; if (!d) return;
  if (d.relatar) abrirRelato(d.relatar); else if (d.delrel) apagarRelato(d.delrel); else if (d.cid) abrirLugar(comoCidade(porId.get(+d.cid)), 9); else if (d.u) abrirUsina(+d.u, true); else if (d.se) irSE(+d.se); else if (d.rio) abrirRio(+d.rio, true);
  else if (d.av) { const x = est.pub.avisos.find((v) => v.id === d.av), q = x?.pol.flat(); $("#cAvisos").checked = true; pintar(); if (q?.length) mapa?.fitBounds([[Math.min(...q.map((z) => z[1])), Math.min(...q.map((z) => z[0]))], [Math.max(...q.map((z) => z[1])), Math.max(...q.map((z) => z[0]))]], { ...VISTA, maxZoom: 9 }); abrirAviso(d.av); }
  else if ("perto" in d) { const c = minhaCidade(); mapa.flyTo({ center: c ? [c.lon, c.lat] : mapa.getCenter(), zoom: Math.max(mapa.getZoom(), 12) }); } else if (d.alim) mapa.setFilter("mtS", ["==", ["get", "a"], d.alim]);
  else if (d.of) { ordemF = d.of; verF = 8; telaAgora(); } else if ("mais" in d) { verF += 20; telaAgora(); } else if ("maisu" in d) { verU += 40; telaUsinas(); }
  else if (d.tu) { est.tu = est.tu === +d.tu ? null : +d.tu; verU = 25; telaUsinas(); filtrarLinhas(); } else if (d.fx) { est.fx = est.fx === +d.fx ? null : +d.fx; telaRede(); filtrarLinhas(); } else if (d.cl) { est.cl = d.cl; telaRede(); pintar(); }
}
$("#bPerfil").onclick = () => irAba("perfil");
$("#bFontes").onclick = () => {
  const N = { malha: ["Previsão do tempo", "Open-Meteo, CC BY 4.0"], raios: ["Raios", "Satélite GOES-19, NOAA"], estacoes: ["Temperatura medida", "Aeroportos, METAR"], enelsp: ["Clientes sem luz, SP", "Enel"], enelrj: ["Clientes sem luz, RJ", "Enel"], enelce: ["Clientes sem luz, CE", "Enel"], cpfl: ["Clientes sem luz, SP e RS", "CPFL e RGE"], cemig: ["Clientes sem luz, MG", "Cemig"], copel: ["Clientes sem luz, PR", "Copel"], rede: ["Linhas e subestações", "ONS"], sistema: ["Geração e consumo ao vivo", "ONS"], carga: ["Consumo por estado", "ONS, a cada meia hora"], geracao: ["Geração e disponibilidade das usinas", "ONS, CC BY"], rios: ["Nível dos rios", "Serviço Geológico do Brasil"], curva: ["Curva de carga", "ONS, CC BY"], ons: ["Interrupções da rede básica", "ONS, CC BY"], fogo: ["Queimadas", "INPE"], avisos: ["Alertas oficiais", "Defesa Civil"], cameras: ["Câmeras", "Transmissões públicas"] }, m = est.pub?.modelo, q = Object.entries(m?.placar || {}).filter((x) => x[1].n >= 30);
  $("#estadoFontes").innerHTML = `<table class="tab"><tbody>${Object.entries(N).map(([k, v]) => { const f = est.pub?.fontes[k]; return `<tr><td><b>${v[0]}</b><small>${v[1]}</small></td><td>${!f ? "Sem dados" : f.ok ? "Atualizado " + hm(f.quando) : f.quando ? "Atrasado, de " + hm(f.quando) : "Fora do ar"}</td></tr>`; }).join("")}</tbody></table>`;
  $("#placar").innerHTML = !m ? "" : (m.teste ? `<b>Teste em dados que o modelo não viu</b> (${esc(m.teste.periodo)}): explicou ${n(m.teste.ganho)}% da variação que a média do local não explica. As 5% de horas que ele apontou como piores concentraram ${n(m.teste.top5)}% de toda a energia perdida.` : "") + (q.length ? `</p><table class="tab"><thead><tr><th>Ao vivo, erro por 10 mil</th><th>Modelo</th><th>Só a média</th></tr></thead><tbody>${q.map(([h, x]) => `<tr><td>${h} h antes</td><td>${n(x.modelo, 1)}</td><td>${n(x.media, 1)}</td></tr>`).join("")}</tbody></table><p>` : " O placar ao vivo aparece depois das primeiras horas de comparação."); { const f = m?.testeFaltas; $("#placarF").innerHTML = f ? `<b>Teste das faltas que causam oscilação:</b> em ${esc(f.periodo)}, que o modelo testado não viu, explicou ${n(f.ganho)}% da variação entre as horas; a fórmula anterior explicava ${n(f.antes)}%.` : ""; } $("#fontes").showModal(); $("#fontes").scrollTop = 0;
};
$("#abas").onclick = (e) => { const b = e.target.closest("button"); if (b) irAba(b.dataset.aba); };
$("#busca").onsubmit = (e) => e.preventDefault();
document.addEventListener("click", (e) => { if (!e.target.closest(".procura")) document.querySelectorAll(".procura ul").forEach((u) => { u.hidden = true; }); });
setInterval(() => { if (!document.hidden || est.perfil?.notif) carregar(); }, 3 * 6e4);
document.addEventListener("visibilitychange", () => { if (!document.hidden && est.pub) carregar(); });
function mostrar(id) { for (const k of ["cidade", "agora", "usinas", "rede", "camadas", "perfil", "detalhe"]) $("#" + k).hidden = k !== id; if (id !== "detalhe" && mapa?.getLayer?.("ltS")) { mapa.setFilter("ltS", ["==", ["id"], -1]); mapa.setFilter("mtS", ["==", ["get", "a"], ""]); } }
function telas() { pintarFontes(); if (lugar?.pedido === pedido && !$("#detalhe").hidden) desenharLugar($("#detalhe"), lugar.p, pedido); if (est.aba === "cidade") telaCidade(); if (est.aba === "agora") telaAgora(); if (est.aba === "usinas" && document.activeElement?.id !== "fu") telaUsinas(); if (est.aba === "rede" && document.activeElement?.form?.id !== "fNova") telaRede(); if (est.aba === "perfil" && !$("#dMaster")?.open) telaPerfil(); }
function irAba(k, volta) { pedido++; est.aba = k; document.querySelectorAll("#abas button").forEach((b) => b.setAttribute("aria-selected", b.dataset.aba === k)); $("#bPerfil").setAttribute("aria-pressed", k === "perfil"); mostrar(k); pintar(); if (volta && $("#" + k).innerHTML.length > 200) return; if (k === "cidade") telaCidade(); if (k === "agora") telaAgora(); if (k === "usinas") telaUsinas(); if (k === "rede") telaRede(); if (k === "perfil") telaPerfil(); }
aoMudar(() => { desenhado = null; calcularLinhas(); desenharRede(); pintar(); pintarFontes(); });
(async () => {
  pintar(); try { [cidades, base] = await Promise.all(["cidades.json", "municipios.json"].map((f) => fetch(f).then((r) => r.json()))); porId = new Map(cidades.map((c) => [c[0], c])); MU = new Map(base.m.map((m) => [m[0], m])); } catch { avisar("A lista de cidades não carregou. Recarregue a página."); }
  const link = porId.get(+new URLSearchParams(location.search).get("cidade")); irAba("cidade"); marcarCidade(); const c = minhaCidade(); if (link) abrirLugar(comoCidade(link), 8); else if (c) mapa?.jumpTo({ center: [c.lon, c.lat], zoom: 9 }); else if (!est.perfil) boasVindas(); carregarRede(); carregarUsinas(); await carregar();
})();
