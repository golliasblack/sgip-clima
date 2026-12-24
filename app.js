import { CAPITAIS, SUBESTACOES, LINHAS, REPO, MASTER } from "./dados.js";
import * as C from "./calculos.js";
import * as K from "./cofre.js";
import { linhasDemo } from "./robo/fontes.mjs";
const API = "https://api.open-meteo.com/v1/forecast";
const GEO = "https://geocoding-api.open-meteo.com/v1/search";
const VALIDADE = 15 * 60e3, HORAS = 48, FUSO = "America/Sao_Paulo";
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const n = (v, d = 0) => v == null || Number.isNaN(v) ? "–" : v.toLocaleString("pt-BR", { maximumFractionDigits: d, minimumFractionDigits: d });

/* Cada variável: limites de cor [valor mínimo, fundo, texto, rótulo da legenda] */
const VARS = {
  temp:  { nome: "Temperatura", un: "°C", d: 0, dest: "Mais quentes", faixas: [[-99,"#7cb7f2","#04182a","<15"],[15,"#9be0d0","#04182a","15"],[20,"#ffe28a","#241a00","20"],[27,"#ffab4d","#241000","27"],[33,"#e5482d","#fff","33+"]] },
  chuva: { nome: "Chuva", un: "mm/h", d: 1, dest: "Mais chuva", faixas: [[0,"#dfe7f3","#15203a","0"],[.1,"#a9d5fb","#04182a","0,1"],[2.5,"#4f9df0","#04182a","2,5"],[10,"#2356c5","#fff","10"],[30,"#5b1fa8","#fff","30+"]] },
  raj:   { nome: "Rajadas", un: "km/h", d: 0, dest: "Rajadas mais fortes", faixas: [[0,"#dfe7f3","#15203a","0"],[25,"#a5e3c4","#04182a","25"],[45,"#ffd45e","#241a00","45"],[65,"#f5842c","#241000","65"],[90,"#c81e4a","#fff","90+"]] },
  sev:   { nome: "Tempestade", un: "%", d: 0, dest: "Maior severidade", faixas: [[0,"#a5e3c4","#04182a","Baixa"],[20,"#ffe28a","#241a00","20"],[40,"#ffab4d","#241000","40"],[60,"#e5482d","#fff","60"],[80,"#9b1150","#fff","80+"]] }
};
const cor = (v, x) => x == null ? [0,"#8a95a8","#04182a"] : VARS[v].faixas.filter((f) => x >= f[0]).pop();
const nivel = (x) => x >= 80 ? "crítica" : x >= 60 ? "alta" : x >= 40 ? "média" : x >= 20 ? "moderada" : "baixa";

/* Índice SSI do SGIP (mathematical_suite.py) sem raios: pesos 0,30 / 0,20 / 0,15 divididos por 0,65 */
function ssi(ventoKmh, rajKmh, chuva, cape) {
  if ([ventoKmh, rajKmh, chuva, cape].some((x) => x == null)) return null;
  const c = (x) => Math.min(1, Math.max(0, x)), v = c(ventoKmh / 3.6 / 30), r = c(rajKmh / 3.6 / 40);
  return 100 * (.30 * Math.max(v, .8 * r + .2 * v) + .20 * c(chuva / 80) + .15 * c(cape / 3000)) / .65;
}

const pontos = [
  ...CAPITAIS.map(([nome, uf, lat, lon]) => ({ tipo: "cap", nome, sub: uf, lat, lon })),
  ...SUBESTACOES.map(([id, nome, lat, lon]) => ({ tipo: "se", id, nome, sub: "Rede de demonstração", lat, lon }))
];
const DADOS = `https://raw.githubusercontent.com/${REPO}/dados/`;
const demo = linhasDemo(SUBESTACOES, LINHAS);
const est = { pub: null, priv: null, sessao: null, cofre: null, acesso: undefined, aba: "visao", v: "temp", h: 0, inicio: null, quando: null, aberto: null };

const HORARIAS = "temperature_2m,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,cape,weather_code";
function url(lat, lon, dias, extra = "") {
  return `${API}?latitude=${lat}&longitude=${lon}&hourly=${HORARIAS}${extra}&wind_speed_unit=kmh&timezone=${encodeURIComponent(FUSO)}&forecast_days=${dias}`;
}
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
  const s = { t: f("time"), temp: f("temperature_2m"), chuva: f("precipitation"), prob: f("precipitation_probability"), vento: f("wind_speed_10m"), raj: f("wind_gusts_10m"), cape: f("cape"), cod: f("weather_code") };
  s.sev = s.t.map((_, j) => ssi(s.vento[j], s.raj[j], s.chuva[j], s.cape[j]));
  return s;
}
function avisar(m) { $("#aviso").hidden = !m; $("#aviso").textContent = m || ""; }
const motivo = (e) => e.message === "limite" ? "O limite de consultas da Open-Meteo foi atingido. Tente mais tarde." : "Não foi possível obter a previsão. Verifique a conexão.";

async function carregar() {
  try {
    const r = await fetch(DADOS + "publico.json?h=" + Math.floor(Date.now() / 3e5), { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error("http " + r.status);
    const d = await r.json(); if (d.pontos?.length !== pontos.length) throw new Error("dados incompletos");
    const i0 = Math.max(0, d.pontos[0].t.indexOf(horaAtual())), corta = (s) => { const o = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.slice(i0, i0 + HORAS)])); o.sev = o.t.map((_, j) => ssi(o.vento[j], o.raj[j], o.chuva[j], o.cape[j])); return o; };
    if (d.pontos[0].t.length - i0 < 6) throw new Error("dados vencidos");
    d.pontos.forEach((s, i) => { pontos[i].s = corta(s); }); d.linhas.forEach((l) => { l.s = corta(l.s); Object.assign(l, demo.find((x) => x.id === l.id)); });
    est.pub = d; est.corta = corta; est.inicio = pontos[0].s.t; est.quando = d.quando;
    const idade = (Date.now() - d.quando) / 36e5; $("#atualizado").textContent = "Atualizado " + hm(d.quando);
    avisar(idade > 3 ? `Os dados têm ${Math.round(idade)} horas. A coleta automática pode estar atrasada.` : "");
  } catch (e) { console.error(e); avisar(est.pub ? "Sem conexão. Mostrando os últimos dados." : "Não foi possível carregar os dados do robô. Tente em alguns minutos."); if (!est.pub) $("#atualizado").textContent = "Sem dados"; }
  if (est.sessao) await lerPrivado(); pintar(); if (est.aba === "rede") telaRede();
}
const hm = (t) => { const d = new Date(t), hoje = d.toDateString() === new Date().toDateString(); return (hoje ? "às " : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " às ") + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };

/* ---------- mapa ---------- */
const VAZIO = { type: "FeatureCollection", features: [] };
const raster = (tiles, attribution) => ({ type: "raster", tiles, tileSize: 256, maxzoom: 18, attribution });
let mapa = null;
try {
  mapa = new maplibregl.Map({
    container: "mapa", center: [-52, -15], zoom: 3.6, minZoom: 2, maxZoom: 15, attributionControl: { compact: false },
    style: { version: 8,
      sources: {
        sat: raster(["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], "Imagens: Esri, Vantor, Earthstar Geographics"),
        rua: raster(["a", "b", "c"].map((s) => `https://${s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png`), "© OpenStreetMap © CARTO"),
        nuvens: { ...raster(["https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png"], "NASA GIBS"), maxzoom: 6 },
        ...Object.fromEntries(["linhas", "avisos", "fogo", "cam"].map((k) => [k, { type: "geojson", data: VAZIO }]))
      },
      layers: [
        { id: "fundo", type: "background", paint: { "background-color": "#16233f" } },
        { id: "sat", type: "raster", source: "sat", paint: { "raster-brightness-max": .82 } },
        { id: "rua", type: "raster", source: "rua", layout: { visibility: "none" } },
        { id: "nuvens", type: "raster", source: "nuvens", layout: { visibility: "none" }, paint: { "raster-opacity": .6 } },
        { id: "avisosF", type: "fill", source: "avisos", paint: { "fill-color": "#c084fc", "fill-opacity": .22 } },
        { id: "avisosL", type: "line", source: "avisos", paint: { "line-color": "#d8b4fe", "line-width": 1.5 } },
        { id: "fogo", type: "circle", source: "fogo", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 1.8, 9, 6], "circle-color": "#ff6a2b", "circle-stroke-color": "#4a1500", "circle-stroke-width": .5 } },
        { id: "lt0", type: "line", source: "linhas", paint: { "line-color": "#0b0f1a", "line-width": 5, "line-opacity": .6 } },
        { id: "lt", type: "line", source: "linhas", paint: { "line-color": ["get", "cor"], "line-width": 3 } },
        { id: "ltC", type: "line", source: "linhas", paint: { "line-color": "#000", "line-opacity": 0, "line-width": 16 } },
        { id: "cam", type: "circle", source: "cam", paint: { "circle-radius": 7, "circle-color": "#fff", "circle-stroke-color": "#0d1529", "circle-stroke-width": 3 } }
      ] }
  });
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  mapa.addControl(new maplibregl.GeolocateControl({}), "top-right");
  mapa.fitBounds([[-74, -34], [-34, 5.5]], { padding: { top: 64, bottom: 120, left: 20, right: 20 }, animate: false });
  for (const p of pontos) {
    const b = document.createElement("button"); b.type = "button"; b.className = "pt " + p.tipo; b.innerHTML = "<i></i><em></em>";
    b.lastChild.textContent = p.nome; b.onclick = (e) => { e.stopPropagation(); abrir(p); };
    p.el = b; p.mk = new maplibregl.Marker({ element: b, offset: p.id === "SE-005" ? [20, 24] : [0, 0] }).setLngLat([p.lon, p.lat]).addTo(mapa);
  }
  mapa.on("load", pintar); mapa.on("zoomend", arrumar); mapa.on("resize", arrumar);
  for (const k of ["ltC", "cam", "avisosF"]) { mapa.on("mouseenter", k, () => { mapa.getCanvas().style.cursor = "pointer"; }); mapa.on("mouseleave", k, () => { mapa.getCanvas().style.cursor = ""; }); }
  mapa.on("click", (e) => { const f = mapa.queryRenderedFeatures(e.point, { layers: ["cam", "ltC", "avisosF"] })[0]; if (f?.layer.id === "ltC") return abrirLinha(f.properties.id); if (f?.layer.id === "cam") return abrirCamera(f.properties.id); if (f) return abrirAviso(f.properties.id); abrir({ nome: "Ponto no mapa", sub: `${n(e.lngLat.lat, 2)}, ${n(e.lngLat.lng, 2)}`, lat: +e.lngLat.lat.toFixed(3), lon: +e.lngLat.lng.toFixed(3) }); });
} catch { $("#mapa").textContent = "Este navegador não conseguiu abrir o mapa (WebGL). A lista ao lado continua funcionando."; }

/* Evita sobreposição: a capital menos prioritária vira um ponto pequeno */
function arrumar() {
  if (!mapa) return; const ok = [];
  for (const p of pontos) if (p.tipo === "cap") {
    const a = mapa.project([p.lon, p.lat]), bate = ok.some((b) => Math.abs(a.x - b.x) < 74 && Math.abs(a.y - b.y) < 38);
    p.el.classList.toggle("mini", bate); if (!bate) ok.push(a);
  }
}
function rotulo(h) {
  const t = est.inicio?.[h]; if (!t) return "Sem dados"; if (!h) return "Agora, " + t.slice(11, 13) + "h";
  return new Date(t + ":00Z").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" }) + ", " + t.slice(11, 13) + "h";
}
function pintar() {
  const V = VARS[est.v], valor = (p) => p.s?.[est.v][est.h];
  $("#hora").textContent = rotulo(est.h);
  $("#legenda").innerHTML = V.faixas.map((f) => `<span style="background:${f[1]};color:${f[2]}">${f[3]}</span>`).join("");
  $("#legenda").title = V.nome + " (" + V.un + ")";
  const cap = $("#cCapitais").checked, rede = $("#cRede").checked;
  for (const p of pontos) if (p.el) {
    const x = valor(p), c = cor(p.tipo === "se" ? "sev" : est.v, p.tipo === "se" ? p.s?.sev[est.h] : x), i = p.el.firstChild;
    i.style.background = c[1]; i.style.color = c[2]; i.textContent = n(x, V.d) + (est.v === "temp" ? "°" : est.v === "sev" ? "%" : "");
    p.el.setAttribute("aria-label", `${p.nome}: ${n(x, V.d)} ${V.un}`); p.el.style.display = (p.tipo === "se" ? rede : cap) ? "" : "none";
  }
  arrumar();
  const por = (k, f) => mapa?.getSource?.(k)?.setData({ type: "FeatureCollection", features: f }), geo = (type, coordinates, properties) => ({ type: "Feature", properties, geometry: { type, coordinates } });
  por("linhas", !rede ? [] : linhasTodas().map((l) => geo("LineString", [[l.lon1, l.lat1], [l.lon2, l.lat2]], { id: l.id, cor: NCOR[l.nivel ?? 0][0] })));
  por("avisos", !$("#cAvisos").checked ? [] : (est.pub?.avisos || []).map((x) => geo("MultiPolygon", x.pol.map((p) => [[...p, p[0]].map((q) => [q[1], q[0]])]), { id: x.id })));
  por("fogo", !$("#cFogo").checked ? [] : (est.pub?.fogo || []).map((f) => geo("Point", [f[1], f[0]], {})));
  por("cam", !$("#cCam").checked ? [] : (est.cofre?.cameras || []).map((x) => geo("Point", [x.lon, x.lat], { id: x.id })));
  if (mapa?.getLayer?.("nuvens")) mapa.setLayoutProperty("nuvens", "visibility", $("#cNuvens").checked ? "visible" : "none");
  if (est.pub) { $("#cAvisosS").textContent = `Defesa Civil: ${est.pub.avisos.length} em vigor`; $("#cFogoS").textContent = `INPE: ${n(est.pub.fogo.length)} focos em 24 h`; }
  if (est.cofre) $("#cCamS").textContent = `${est.cofre.cameras.length} cadastradas`;
  $("#tDestaques").textContent = V.dest;
  const top = pontos.filter((p) => p.tipo === "cap" && valor(p) != null).sort((a, b) => valor(b) - valor(a)).slice(0, 5);
  const semChuva = est.v === "chuva" && top.length && valor(top[0]) < .1;
  $("#destaques").innerHTML = !top.length ? "<li>Sem previsão disponível.</li>" : semChuva ? "<li>Sem chuva prevista nas capitais neste horário.</li>" : top.map((p) => {
    const c = cor(est.v, valor(p)); return `<li><button type="button" data-i="${pontos.indexOf(p)}"><span><b>${esc(p.nome)}</b><small>${tempo(p.s.cod[est.h])[0]}</small></span><span class="selo" style="flex:none;background:${c[1]};color:${c[2]}">${n(valor(p), V.d)} ${V.un}</span></button></li>`;
  }).join("");
}

/* ---------- detalhe ---------- */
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
async function abrir(p) {
  const meu = ++pedido; est.aberto = p; const D = $("#detalhe"); mostrar("detalhe"); D.scrollTop = 0;
  const topo = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(p.nome)}</h2><p>${esc(p.sub)}</p>`;
  D.innerHTML = topo + "<p>Carregando previsão…</p></div>";
  if (innerWidth <= 760) $("#painel").scrollIntoView({ behavior: "smooth" });
  try {
    const { d, velho, t } = await pedir(url(p.lat, p.lon, 7, "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_gusts_10m_max"));
    if (meu !== pedido) return;
    const s = serie(d), w = tempo(s.cod[0]), pico = s.sev.reduce((m, x, i) => x > s.sev[m] ? i : m, 0), c = cor("sev", s.sev[pico]), dd = d.daily;
    const dia = (x, i) => i === 0 ? "Hoje" : new Date(x + "T12:00Z").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", timeZone: "UTC" });
    D.innerHTML = topo + (velho ? `<p>Previsão obtida às ${new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}, sem conexão agora.</p>` : "") +
      `<div class="agora">${icone(w[1])}<strong>${n(s.temp[0])}°</strong><span>${w[0]}<br>previsto para esta hora</span></div>
      <dl><div><dt>Chuva</dt><dd>${n(s.chuva[0], 1)} mm/h</dd></div><div><dt>Chance de chuva</dt><dd>${n(s.prob[0])}%</dd></div><div><dt>Vento</dt><dd>${n(s.vento[0])} km/h</dd></div><div><dt>Rajadas</dt><dd>${n(s.raj[0])} km/h</dd></div></dl>
      <div class="sev" style="background:${c[1]};color:${c[2]}"><b>Severidade ${nivel(s.sev[pico])}: ${n(s.sev[pico])}%</b><small>Pico em 48 h: ${rotuloDe(s.t[pico])}. Rajada ${n(s.raj[pico])} km/h, chuva ${n(s.chuva[pico], 1)} mm/h, CAPE ${n(s.cape[pico])} J/kg.</small></div>
      <h2 style="font-size:15px;margin:18px 0 9px">Próximas 48 horas</h2>${grafico("Temperatura", "°C", s.temp, 0, "#ffab4d")}${grafico("Chuva", "mm/h", s.chuva, 1, "#4cc3ff", true)}${grafico("Rajadas", "km/h", s.raj, 0, "#8fe0b8")}
      <h2 style="font-size:15px;margin:18px 0 4px">7 dias</h2><table class="dias"><tbody>${dd.time.map((x, i) => `<tr><td>${dia(x, i)}</td><td title="${tempo(dd.weather_code[i])[0]}">${icone(tempo(dd.weather_code[i])[1])}</td><td>${n(dd.precipitation_sum[i], 1)} mm</td><td class="mn">${n(dd.temperature_2m_min[i])}°</td><td>${n(dd.temperature_2m_max[i])}°</td></tr>`).join("")}</tbody></table></div>`;
    ligar(D, s);
  } catch (e) { if (meu === pedido) D.innerHTML = topo + `<p>${esc(motivo(e))}</p></div>`; }
}
const rotuloDe = (t) => new Date(t + ":00Z").toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }) + " " + t.slice(11, 13) + "h";
function grafico(nome, un, a, d, corL, barras) {
  const v = a.map((x) => x ?? 0), mx = Math.max(...v), mn = barras ? 0 : Math.min(...v), tp = barras ? Math.max(mx, 2) : mx, amp = tp - mn || 1;
  const X = (i) => 4 + i * 302 / (v.length - 1), Y = (x) => 62 - (x - mn) / amp * 50;
  const corpo = barras ? v.map((x, i) => x > 0 ? `<rect x="${X(i) - 2.4}" y="${Y(x)}" width="4.800" height="${62 - Y(x)}" fill="${corL}"/>` : "").join("") : `<polyline points="${v.map((x, i) => X(i).toFixed(1) + "," + Y(x).toFixed(1)).join(" ")}" fill="none" stroke="${corL}" stroke-width="2" stroke-linejoin="round"/>`;
  return `<figure class="gr" data-d="${d}" data-un="${un}" data-v="${v.join()}"><figcaption>${nome}<span>${barras ? `máx. ${n(mx, d)}` : `${n(mn, d)} a ${n(mx, d)}`} ${un}</span></figcaption><svg viewBox="0 0 310 78" preserveAspectRatio="none" role="img" aria-label="${nome} nas próximas 48 horas, máximo ${n(mx, d)} ${un}"><path d="M4 62H306" stroke="#3a4970"/>${corpo}<path class="cz" stroke="#fff" stroke-opacity=".7"/><text x="4" y="75">agora</text><text x="155" y="75" text-anchor="middle">+24 h</text><text x="306" y="75" text-anchor="end">+48 h</text></svg></figure>`;
}
function ligar(D, s) {
  D.querySelectorAll(".gr").forEach((f) => {
    const g = f.querySelector("svg"), leg = f.querySelector("figcaption span"), orig = leg.textContent, v = f.dataset.v.split(",").map(Number);
    g.onpointermove = (e) => { const r = g.getBoundingClientRect(), i = Math.max(0, Math.min(v.length - 1, Math.round(((e.clientX - r.left) / r.width * 310 - 4) / 302 * (v.length - 1)))), x = 4 + i * 302 / (v.length - 1); g.querySelector(".cz").setAttribute("d", `M${x} 8V62`); leg.textContent = `${rotuloDe(s.t[i])}: ${n(v[i], +f.dataset.d)} ${f.dataset.un}`; };
    g.onpointerleave = () => { g.querySelector(".cz").removeAttribute("d"); leg.textContent = orig; };
  });
}

/* ---------- controles ---------- */
$("#variaveis").innerHTML = Object.entries(VARS).map(([k, v]) => `<button type="button" role="radio" data-v="${k}" aria-checked="${k === est.v}">${v.nome}</button>`).join("");
$("#variaveis").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; est.v = b.dataset.v; document.querySelectorAll("#variaveis button").forEach((x) => x.setAttribute("aria-checked", x === b)); pintar(); };
for (const k of ["Capitais", "Rede", "Avisos", "Fogo", "Nuvens", "Cam"]) $("#c" + k).onchange = pintar;
$("#faixa").oninput = (e) => { est.h = +e.target.value; pintar(); };
let anim = 0;
$("#tocar").onclick = () => {
  if (anim) { clearInterval(anim); anim = 0; } else anim = setInterval(() => { est.h = (est.h + 1) % HORAS; $("#faixa").value = est.h; pintar(); }, 700);
  $("#tocar").textContent = anim ? "❚❚" : "▶"; $("#tocar").setAttribute("aria-label", anim ? "Pausar animação" : "Animar previsão");
};
document.querySelector(".base").onclick = (e) => { const b = e.target.dataset.base; if (!b || !mapa) return; for (const k of ["sat", "rua"]) mapa.setLayoutProperty(k, "visibility", k === b ? "visible" : "none"); document.querySelectorAll(".base button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.base === b)); };
const irPara = (p, z) => { mapa?.flyTo({ center: [p.lon, p.lat], zoom: Math.max(mapa.getZoom(), z) }); abrir(p); };
$("#destaques").onclick = (e) => { const b = e.target.closest("button"); if (b) irPara(pontos[b.dataset.i], 5.5); };
$("#detalhe").onclick = (e) => { if (e.target.closest(".voltar")) { pedido++; est.aberto = null; mostrar(est.aba); } };
$("#bFontes").onclick = () => {
  const N = { pontos: ["Previsão", "Open-Meteo, CC BY 4.0"], modelos: ["Comparação de modelos", "ECMWF, GFS e ICON"], fogo: ["Queimadas", "INPE"], avisos: ["Alertas oficiais", "Defesa Civil"], ons: ["Interrupções", "ONS"] };
  $("#estadoFontes").innerHTML = `<table class="tab"><tbody>${Object.entries(N).map(([k, v]) => { const f = est.pub?.fontes[k]; return `<tr><td><b>${v[0]}</b><small>${v[1]}</small></td><td>${!f ? "Sem dados" : f.ok ? "Atualizado " + hm(f.quando) : f.quando ? "Atrasado, de " + hm(f.quando) : "Fora do ar"}</td></tr>`; }).join("")}</tbody></table>`; $("#fontes").showModal();
};
$("#abas").onclick = (e) => { const b = e.target.closest("button"); if (b) irAba(b.dataset.aba); };
let espera, achados = [], nb = 0;
async function buscar() {
  const q = $("#q").value.trim(), R = $("#resultados"), meu = ++nb; if (q.length < 3) { R.hidden = true; achados = []; return; }
  try {
    const r = await fetch(`${GEO}?name=${encodeURIComponent(q)}&count=6&language=pt&countryCode=BR`); if (!r.ok) throw 0; const d = await r.json(); if (meu !== nb) return;
    achados = (d.results || []).map((x) => ({ nome: x.name, sub: x.admin1 || "Brasil", lat: x.latitude, lon: x.longitude }));
    R.innerHTML = achados.map((x, i) => `<li><button type="button" data-i="${i}">${esc(x.nome)}, ${esc(x.sub)}</button></li>`).join("") || '<li class="vazio">Nenhuma cidade encontrada.</li>';
  } catch { if (meu !== nb) return; achados = []; R.innerHTML = '<li class="vazio">A busca não respondeu.</li>'; }
  R.hidden = false;
}
const escolher = (i) => { if (!achados[i]) return; $("#resultados").hidden = true; $("#q").value = achados[i].nome; irPara(achados[i], 8); };
$("#q").oninput = () => { clearTimeout(espera); espera = setTimeout(buscar, 350); };
$("#busca").onsubmit = async (e) => { e.preventDefault(); clearTimeout(espera); await buscar(); escolher(0); };
$("#resultados").onclick = (e) => { const b = e.target.closest("button"); if (b) escolher(b.dataset.i); };
document.addEventListener("click", (e) => { if (!e.target.closest("#busca")) $("#resultados").hidden = true; });
setInterval(() => { if (!document.hidden) carregar(); }, VALIDADE);
document.addEventListener("visibilitychange", () => { if (!document.hidden && est.quando && Date.now() - est.quando > VALIDADE) carregar(); });

/* ---------- abas ---------- */
function mostrar(id) { for (const k of ["visao", "rede", "conta", "detalhe"]) $("#" + k).hidden = k !== id; }
function irAba(k) { pedido++; est.aba = k; document.querySelectorAll("#abas button").forEach((b) => b.setAttribute("aria-selected", b.dataset.aba === k)); mostrar(k); if (k === "rede") telaRede(); if (k === "conta") telaConta(); }

/* ---------- rede ---------- */
const NCOR = [["#a5e3c4", "#04182a"], ["#ffe28a", "#241a00"], ["#f5842c", "#241000"], ["#d61f45", "#fff"]];
const linhasTodas = () => [...(est.priv?.linhas || []).map((l) => ({ ...l, ...(est.cofre?.linhas.find((x) => x.id === l.id) || {}) })), ...(est.cofre?.linhas || []).filter((l) => !est.priv?.linhas.some((x) => x.id === l.id)).map((l) => ({ ...l, pendente: true })), ...(est.pub?.linhas || (est.pub ? [] : demo))].filter((l) => l.lat1 != null);
const pc = (x, d = 1) => n(100 * x, d) + "%";
function telaRede() {
  const bloco = (t, v) => v.length ? `<h2>${t}</h2><ol class="lista">${v.sort((a, b) => (b.nivel ?? -1) - (a.nivel ?? -1) || (b.vezes ?? 0) - (a.vezes ?? 0)).map((l) => `<li><button type="button" data-l="${esc(l.id)}"><span><b>${esc(l.nome)}</b><small>${l.pendente || l.p24 == null ? "Aguardando a próxima coleta" : `Falha em 24 h: ${pc(l.p24)}${l.queda != null ? `. Queda: ${n(l.queda, 1)}%` : ""}`}</small></span>${l.nivel == null ? "" : `<span class="selo" style="flex:none;background:${NCOR[l.nivel][0]};color:${NCOR[l.nivel][1]}">${C.NIVEIS[l.nivel]}</span>`}</button></li>`).join("")}</ol>` : "";
  const T = linhasTodas(), o = est.pub?.ons || [];
  $("#rede").innerHTML = (est.sessao ? bloco("Minhas linhas", T.filter((l) => !l.demo)) || "<p class='dica'>Nenhuma linha cadastrada. O master cadastra na aba Conta.</p>" : "") + bloco("Linhas de demonstração", T.filter((l) => l.demo)) +
    (o.length ? `<h2>Interrupções na rede do ONS</h2><p class="dica">Últimos registros publicados. Não são em tempo real.</p><table class="tab"><tbody>${o.slice(0, 8).map((x) => `<tr><td><b>${esc(x.uf || x.sis)}</b><small>${esc(x.ag)}, ${esc(x.t.slice(8, 10) + "/" + x.t.slice(5, 7) + " " + x.t.slice(11, 16))}</small></td><td>${n(x.mw)} MW${x.min != null ? `<small>${n(x.min)} min</small>` : ""}</td></tr>`).join("")}</tbody></table>` : "");
}
$("#rede").onclick = (e) => { const b = e.target.closest("[data-l]"); if (b) abrirLinha(b.dataset.l, true); };
function abrirLinha(id, voar) {
  const l = linhasTodas().find((x) => x.id === id), D = $("#detalhe"); if (!l) return; pedido++; mostrar("detalhe"); D.scrollTop = 0; if (innerWidth <= 760 && !voar) $("#painel").scrollIntoView({ behavior: "smooth" });
  if (voar && mapa) mapa.fitBounds([[Math.min(l.lon1, l.lon2), Math.min(l.lat1, l.lat2)], [Math.max(l.lon1, l.lon2), Math.max(l.lat1, l.lat2)]], { padding: { top: 90, bottom: 150, left: 70, right: 70 }, maxZoom: 10 });
  const topo = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(l.nome)}</h2><p>${n(l.kv, l.kv % 1 ? 1 : 0)} kV, ${n(l.km)} km${l.carga ? `, ${n(l.carga, l.carga < 10 ? 1 : 0)} MW` : ""}${l.demo ? ". Demonstração" : ""}</p>`;
  if (!l.s) { D.innerHTML = topo + "<p>O robô calcula esta linha na próxima coleta, em até 1 hora.</p></div>"; return; }
  D.innerHTML = topo + "<p>Calculando…</p></div>";
  setTimeout(() => {
    const a = C.analisar(l, l.s, { fogoKm: l.fogoKm, sig: l.sig || undefined, modelo: l.demo ? undefined : est.priv?.modelo, n: 150 }), nv = C.nivelRede(a), q = a.pior == null ? null : a.horas[a.pior], uso = q && Math.max(...a.horas.map((o) => o.uso)), H = a.horas, dl = (t, v, s = "") => `<div><dt>${t}</dt><dd>${v}${s ? `<small>${s}</small>` : ""}</dd></div>`;
    const resumo = `${l.nome} (${l.kv} kV): risco ${C.NIVEIS[nv].toLowerCase()}. Chance de falha em 24 h: ${pc(a.p24)}${q ? `. Queda de tensão até ${n(q.queda, 1)}%` : ""}. Estimativa do SGIP Clima`, link = location.origin + location.pathname, m = est.priv?.modelo;
    D.innerHTML = topo + `<div class="sev" style="background:${NCOR[nv][0]};color:${NCOR[nv][1]}"><b>Risco ${C.NIVEIS[nv].toLowerCase()}</b><small>${pc(a.p24)} de chance de desligamento em 24 h, ${n(a.vezes, 1)} vezes um dia sem mau tempo. Pico: ${rotuloDe(H[a.pico].t)}.${q && q.faixa !== "adequada" ? ` A tensão prevista entra na faixa ${q.faixa}.` : ""}${uso > .9 ? " O cabo passa de 90% da capacidade térmica." : ""}</small></div>
      <h2 class="h">O que está pesando</h2>${a.contrib.length ? `<ul class="barras">${a.contrib.map((c) => `<li><span>${c.nome}</span><i style="width:${Math.min(100, 100 * c.peso / 3)}%"></i><em>×${n(Math.exp(c.peso), 1)}</em></li>`).join("")}</ul>` : "<p class='dica'>Nenhum fator de clima relevante nas próximas 48 horas.</p>"}
      ${q ? `<h2 class="h">Tensão prevista</h2><dl>${dl("Pior queda", n(q.queda, 1) + "%", `Faixa 10–90%: ${n(q.mc.p10, 1)} a ${n(q.mc.p90, 1)}%`)}${dl("Tensão no fim da linha", n(q.v, 3) + " pu", `Faixa ${q.faixa}, ${rotuloDe(q.t)}`)}${dl("Uso térmico do cabo", pc(uso, 0), `Condutor até ${n(Math.max(...H.map((o) => o.tc)))} °C`)}${dl("Chance fora da faixa", pc(q.mc.fora, 0), "Na pior hora")}</dl>${grafico("Queda de tensão", "%", H.map((o) => o.queda), 1, "#ffab4d")}` : "<p class='dica'>Informe a carga da linha para calcular a queda de tensão.</p>"}
      ${grafico("Chance de falha por hora", "%", H.map((o) => 100 * (1 - Math.exp(-o.lam))), 3, "#ff7d95")}
      <h2 class="h">Se a linha falhar</h2><dl>${dl("Afundamento abaixo de 90%", pc(a.vtcd.abaixo90, 0), "das faltas, na barra de origem")}${dl("Abaixo de 70%", pc(a.vtcd.abaixo70, 0), "costuma desarmar contatores e inversores")}</dl>
      <p class="dica">${l.demo ? "Carga e parâmetros são ilustrativos." : m?.maduro ? `Modelo ajustado com ${m.n} dias e ${m.eventos} falhas registradas.` : `Pesos ainda são estimativas: ${m?.n ?? 0} dias e ${m?.eventos ?? 0} falhas registradas. Com cerca de 60 dias e 5 falhas, passam a refletir a sua linha.`}</p>
      <h2 class="h">Compartilhar</h2><div class="botoes"><a target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(resumo + ": " + link)}">WhatsApp</a><a target="_blank" rel="noopener" href="https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(resumo)}">Telegram</a><a href="mailto:?subject=${encodeURIComponent("Risco na rede: " + l.nome)}&body=${encodeURIComponent(resumo + "\n" + link)}">E-mail</a>${navigator.share ? "<button type='button' data-comp>Outros</button>" : ""}<button type="button" data-csv>Baixar CSV</button></div></div>`;
    ligar(D, { t: H.map((o) => o.t) });
    const cp = D.querySelector("[data-comp]"); if (cp) cp.onclick = () => navigator.share({ title: "SGIP Clima", text: resumo, url: link }).catch(() => {});
    D.querySelector("[data-csv]").onclick = () => baixarArquivo("linha.csv", "\uFEFFhora;chance_falha_pct;queda_pct;tensao_pu;condutor_C;uso_termico_pct;rajada_kmh;chuva_mm\n" + H.map((o) => [o.t, 100 * (1 - Math.exp(-o.lam)), o.queda, o.v, o.tc, 100 * o.uso, o.h.raj, o.h.chuva].map((v) => typeof v === "number" ? String(+v.toFixed(4)).replace(".", ",") : v ?? "").join(";")).join("\n"), "text/csv");
  }, 30);
}
function baixarArquivo(nome, txt, tipo) { const u = URL.createObjectURL(new Blob([txt], { type: tipo })), a = document.createElement("a"); a.href = u; a.download = nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
function abrirAviso(id) { const x = est.pub.avisos.find((v) => v.id === id); if (!x) return; pedido++; mostrar("detalhe"); $("#detalhe").innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(x.nome)}</h2><p>${esc(x.area)}</p><p class="txt">${esc(x.texto)}</p><p>Vale até ${hm(x.fim)}. Fonte: ${esc(x.orgao)}.</p></div>`; }
function abrirCamera(id) {
  const x = est.cofre?.cameras.find((c) => c.id === id); if (!x) return; pedido++; mostrar("detalhe"); const img = /\.(jpe?g|png|webp|gif|cgi)(\?|$)/i.test(x.url);
  $("#detalhe").innerHTML = `<button class="voltar" type="button">← Voltar</button><div class="dt"><h2>${esc(x.nome)}</h2><p>${n(x.lat, 3)}, ${n(x.lon, 3)}</p>${img ? `<img class="cam" alt="Imagem atual da câmera ${esc(x.nome)}" referrerpolicy="no-referrer" src="${esc(x.url)}">` : ""}<div class="botoes"><a target="_blank" rel="noopener noreferrer" href="${esc(x.url)}">Abrir câmera</a></div><p class="dica">A imagem serve para conferência visual. Ela ainda não entra no cálculo.</p></div>`;
  const i = $("#detalhe .cam"); if (i) { i.onerror = () => { i.replaceWith(Object.assign(document.createElement("p"), { textContent: "A imagem não carregou aqui. Use o botão abaixo." })); }; const m = pedido, t = setInterval(() => { if (m !== pedido || !i.isConnected) return clearInterval(t); i.src = x.url + (x.url.includes("?") ? "&" : "?") + "t=" + Date.now(); }, 30000); }
}

/* ---------- conta ---------- */
const NOVO = () => ({ linhas: [], eventos: [], cameras: [], config: { nivel: 2 } }), CT = "sgip:token", uid = () => crypto.randomUUID().slice(0, 8);
const lerLocal = async (f) => { const r = await fetch(`${f}?t=${Date.now()}`, { cache: "no-store" }); if (r.status === 404) return null; if (!r.ok) throw new Error("http " + r.status); return r.json(); };
async function lerPrivado() { try { const r = await fetch(DADOS + "privado.json?h=" + Math.floor(Date.now() / 3e5)); if (!r.ok) return; const p = await K.abrirJson(est.sessao.chave, await r.json()); if (est.corta) p.linhas.forEach((l) => { l.s = est.corta(l.s); }); est.priv = p; } catch { est.priv = null; } }
const erro = (f, m) => { f.querySelector(".erro").textContent = m; };
const ocupado = async (f, fn) => { const b = f.querySelector("[type=submit]"), t = b.textContent; b.disabled = true; b.textContent = "Aguarde…"; erro(f, ""); try { await fn(); } catch (e) { erro(f, e.message); } finally { b.disabled = false; b.textContent = t; } };
async function telaConta() {
  const M = $("#conta"); if (est.sessao) return painelConta();
  if (est.acesso === undefined) { M.innerHTML = "<p>Carregando…</p>"; try { est.acesso = await lerLocal("dados/acesso.json"); } catch { M.innerHTML = "<p>Não foi possível verificar os acessos. Tente de novo.</p>"; est.acesso = undefined; return; } }
  if (est.acesso) {
    M.innerHTML = `<h2>Entrar</h2><form><label>E-mail<input name="email" type="email" autocomplete="username" required></label><label>Senha<input name="senha" type="password" autocomplete="current-password" required></label><button class="cheio" type="submit">Entrar</button><p class="erro" role="alert"></p></form><p class="dica">Os acessos são criados pelo master. Sem entrar, você vê o clima, os alertas e as linhas de demonstração.</p>`;
    const f = M.querySelector("form"); f.onsubmit = (e) => { e.preventDefault(); ocupado(f, async () => { const s = await K.entrar(est.acesso, f.email.value, f.senha.value); await abrirSessao(s); }); };
  } else {
    M.innerHTML = `<h2>Primeiro acesso do master</h2><p class="dica">Escolha uma senha que você não use em nenhum outro lugar. Ela não é enviada a ninguém e não pode ser recuperada.</p><form><label>E-mail do master<input name="email" type="email" autocomplete="username" required></label><label>Nova senha<input name="senha" type="password" autocomplete="new-password" minlength="12" required></label><label>Repita a senha<input name="s2" type="password" autocomplete="new-password" required></label><label>Token do GitHub<input name="token" type="password" autocomplete="off" required></label><button class="cheio" type="submit">Criar acesso</button><p class="erro" role="alert"></p></form>${ajudaToken}`;
    const f = M.querySelector("form"); f.onsubmit = (e) => { e.preventDefault(); ocupado(f, async () => {
      if (await K.idDe(f.email.value) !== MASTER) throw new Error("Este e-mail não é o do master."); const ruim = K.senhaForte(f.senha.value); if (ruim) throw new Error(ruim); if (f.senha.value !== f.s2.value) throw new Error("As senhas não são iguais.");
      const tk = f.token.value.trim(); if (await K.lerDoRepo(REPO, tk, "dados/acesso.json")) { est.acesso = undefined; throw new Error("O acesso do master já foi criado. Recarregue a página em 1 minuto."); }
      const chave = K.novaChave(), [id, u] = await K.criarUsuario(f.email.value, f.senha.value, { nome: "Master", papel: "master", email: f.email.value.trim() }, chave), acesso = { v: 1, usuarios: { [id]: u } }, cofre = NOVO();
      await K.gravar(REPO, tk, { "dados/acesso.json": acesso, "dados/cofre.json": await K.cifrarJson(chave, cofre) }, "Primeiro acesso do master"); est.acesso = acesso; const s = await K.entrar(acesso, f.email.value, f.senha.value); await K.guardarToken(s, CT, tk); est.sessao = s; est.cofre = cofre; est.token = tk; entrou();
    }); };
  }
}
const ajudaToken = `<details><summary>Como criar o token</summary><ol class="passos"><li>Abra <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a>.</li><li>Em Repository access, escolha <b>Only select repositories</b> e marque <b>sgip-clima</b>.</li><li>Em Permissions, adicione <b>Contents</b> como <b>Read and write</b>.</li><li>Gere, copie e cole aqui. O token fica só neste navegador, protegido pela sua senha.</li></ol></details>`;
async function abrirSessao(s) {
  let c = null; est.token = s.perfil.papel === "master" ? await K.lerToken(s, CT) : null;
  if (est.token) try { const a = await K.lerDoRepo(REPO, est.token, "dados/acesso.json"); c = await K.lerDoRepo(REPO, est.token, "dados/cofre.json"); if (a) est.acesso = a; } catch { c = null; }
  try { est.cofre = await K.abrirJson(s.chave, c || await lerLocal("dados/cofre.json")); } catch { throw new Error("Os dados mudaram há pouco. Recarregue a página em 1 minuto."); } est.sessao = s; entrou();
}
async function entrou() { document.querySelector('[data-aba="conta"]').textContent = "Conta"; $("#cCam").checked = est.cofre.cameras.length > 0; await lerPrivado(); painelConta(); pintar(); }
async function salvar(msg, extra = {}) {
  if (!est.token) throw new Error("Cole o token do GitHub em Segurança para poder salvar.");
  await K.gravar(REPO, est.token, { "dados/cofre.json": await K.cifrarJson(est.sessao.chave, est.cofre), ...extra }, msg); pintar();
}
const coord = (t) => { const m = t.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)$/); if (!m) throw new Error("Use latitude, longitude. Exemplo: -22.47, -44.45"); const v = [m[1], m[2]].map((x) => +x.replace(",", ".")); if (Math.abs(v[0]) > 90 || Math.abs(v[1]) > 180) throw new Error("Coordenada inválida."); return v; };
const num = (f, k, a, b, vazio) => { const t = f[k].value.trim().replace(",", "."); if (!t) { if (vazio) return undefined; throw new Error("Preencha todos os campos obrigatórios."); } const x = +t; if (!(x >= a && x <= b)) throw new Error(`Valor fora do limite em "${f[k].closest("label").firstChild.textContent.trim()}".`); return x; };
async function painelConta() {
  const M = $("#conta"), s = est.sessao, master = s.perfil.papel === "master", c = est.cofre, item = (t, sub, k, i) => `<li><span><b>${esc(t)}</b><small>${esc(sub)}</small></span>${master ? `<button type="button" class="tirar" data-del="${k}" data-i="${esc(i)}" aria-label="Remover ${esc(t)}">Remover</button>` : ""}</li>`;
  const nomeL = (id) => c.linhas.find((l) => l.id === id)?.nome || "Linha removida", pess = []; if (master) for (const [id, u] of Object.entries(est.acesso.usuarios)) { const p = await K.abrirJson(s.chave, u.perfil).catch(() => ({ nome: "?", email: "" })); pess.push([id, p]); }
  const F = (id, t, corpo, b, ab) => `<details ${ab ? "open" : ""}><summary>${t}</summary><form data-f="${id}">${corpo}<button class="cheio" type="submit">${b}</button><p class="erro" role="alert"></p></form></details>`, I = (n, t, x = "") => `<label>${t}<input name="${n}" ${x}></label>`;
  M.innerHTML = `<div class="quem"><span><b>${esc(s.perfil.nome)}</b><small>${master ? "Master" : "Leitor"}</small></span><button type="button" data-sair>Sair</button></div>
    ${master && !est.token ? `<p class="alerta">Cole o token do GitHub em Segurança para poder salvar alterações.</p>` : ""}
    <h2>Linhas</h2><ul class="itens">${c.linhas.map((l) => item(l.nome, `${n(l.kv, l.kv % 1 ? 1 : 0)} kV, ${n(l.km, 1)} km`, "linhas", l.id)).join("") || "<li class='dica'>Nenhuma linha.</li>"}</ul>
    ${master ? F("linha", "Adicionar linha", I("nome", "Nome", "required maxlength=80") + `<div class="dois">${I("kv", "Tensão (kV)", "inputmode=decimal required")}${I("carga", "Carga máxima (MW)", "inputmode=decimal")}</div>` + I("a", "Início (latitude, longitude)", "required placeholder='-22.47, -44.45'") + I("b", "Fim (latitude, longitude)", "required") + `<details><summary>Dados elétricos (opcional)</summary><div class="dois">${I("km", "Extensão (km)", "inputmode=decimal")}${I("fp", "Fator de potência", "inputmode=decimal")}${I("scc", "Curto-circuito na origem (MVA)", "inputmode=decimal")}${I("falhas", "Falhas por 100 km/ano", "inputmode=decimal")}${I("r", "R a 20 °C (ohm/km)", "inputmode=decimal")}${I("x", "X (ohm/km)", "inputmode=decimal")}</div><p class="dica">Em branco, o site usa valores típicos da classe de tensão.</p></details>`, "Salvar linha") : ""}
    <h2>Falhas registradas</h2><p class="dica">É com elas que o modelo aprende. Registre também as que ocorreram sem mau tempo.</p><ul class="itens">${[...c.eventos].sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, 15).map((e) => item(nomeL(e.linha), `${e.quando.slice(8, 10)}/${e.quando.slice(5, 7)}/${e.quando.slice(0, 4)} ${e.quando.slice(11, 16)}, ${e.tipo}${e.causa ? ", " + e.causa : ""}`, "eventos", e.id)).join("") || "<li class='dica'>Nenhuma falha.</li>"}</ul>
    ${master && c.linhas.length ? F("evento", "Registrar falha", `<label>Linha<select name="linha">${c.linhas.map((l) => `<option value="${esc(l.id)}">${esc(l.nome)}</option>`).join("")}</select></label><label>Tipo<select name="tipo"><option>desligamento</option><option>afundamento</option><option>subtensão</option></select></label>` + I("quando", "Data e hora", "type=datetime-local required") + I("causa", "Causa (opcional)", "maxlength=120"), "Salvar falha") : ""}
    <h2>Câmeras</h2><ul class="itens">${c.cameras.map((x) => item(x.nome, new URL(x.url).hostname, "cameras", x.id)).join("") || "<li class='dica'>Nenhuma câmera.</li>"}</ul>
    ${master ? F("camera", "Adicionar câmera", I("nome", "Nome", "required maxlength=80") + I("url", "Endereço (https)", "type=url required placeholder='https://'") + I("a", "Posição (latitude, longitude)", "required") + "<p class='dica'>Cadastre só câmeras públicas ou que você tem autorização para usar.</p>", "Salvar câmera") : ""}
    ${master ? `<h2>Pessoas</h2><ul class="itens">${pess.map(([id, p]) => id === s.id ? `<li><span><b>${esc(p.nome)} (você)</b><small>${esc(p.email)}</small></span></li>` : item(p.nome, p.email, "pessoas", id)).join("")}</ul>${F("pessoa", "Dar acesso a alguém", I("nome", "Nome", "required maxlength=60") + I("email", "E-mail", "type=email required"), "Gerar acesso")}<div id="novo"></div>
    <h2>Alertas</h2>${F("nivel", "Quando avisar", `<label>Nível mínimo<select name="nivel">${[1, 2, 3].map((i) => `<option value="${i}" ${c.config.nivel === i ? "selected" : ""}>${C.NIVEIS[i]}</option>`).join("")}</select></label>`, "Salvar")}<p class="dica">Os canais (WhatsApp, Telegram, celular) são ligados nos segredos do repositório. <a target="_blank" rel="noopener" href="https://github.com/${REPO}#alertas">Ver o passo a passo</a>.</p>
    <h2>Segurança</h2>${F("token", "Token do GitHub", I("token", "Novo token", "type=password autocomplete=off required") + ajudaToken, "Guardar token")}<details><summary>Chave para o robô</summary><p class="dica">Cole em <a target="_blank" rel="noopener" href="https://github.com/${REPO}/settings/secrets/actions/new">novo segredo do repositório</a> com o nome <b>COFRE_CHAVE</b>. Quem tem esta chave lê os dados privados. Ao remover uma pessoa, a chave muda e precisa ser atualizada lá.</p><button type="button" class="cheio" data-chave>Copiar chave</button></details>` : ""}`;
  M.querySelector("[data-sair]").onclick = () => location.reload();
  const ck = M.querySelector("[data-chave]"); if (ck) ck.onclick = async () => { await navigator.clipboard.writeText(s.chave); ck.textContent = "Copiada"; };
  const A = {
    linha: async (f) => { const a = coord(f.a.value), b = coord(f.b.value), l = { id: uid(), nome: f.nome.value.trim(), kv: num(f, "kv", 1, 1000), carga: num(f, "carga", 0, 10000, true) ?? 0, lat1: a[0], lon1: a[1], lat2: b[0], lon2: b[1], km: num(f, "km", .1, 600, true) ?? +Math.max(.1, C.distKm(a, b) * 1.1).toFixed(1) }; for (const [k, i, x] of [["fp", .5, 1], ["scc", 1, 100000], ["falhas", .01, 200], ["r", .001, 5], ["x", .01, 2]]) { const v = num(f, k, i, x, true); if (v !== undefined) l[k] = v; } if (l.km > 600) throw new Error("O limite é 600 km por linha."); c.linhas.push(l); try { await salvar("Atualiza cofre"); } catch (e) { c.linhas.pop(); throw e; } },
    evento: async (f) => { const q = f.quando.value; if (new Date(q) > new Date()) throw new Error("A data está no futuro."); c.eventos.push({ id: uid(), linha: f.linha.value, tipo: f.tipo.value, quando: q, causa: f.causa.value.trim() }); try { await salvar("Atualiza cofre"); } catch (e) { c.eventos.pop(); throw e; } },
    camera: async (f) => { const u = new URL(f.url.value); if (u.protocol !== "https:") throw new Error("O endereço precisa começar com https."); if (u.username || u.password) throw new Error("Não use endereço com usuário e senha."); const a = coord(f.a.value); c.cameras.push({ id: uid(), nome: f.nome.value.trim(), url: u.href, lat: a[0], lon: a[1] }); try { await salvar("Atualiza cofre"); } catch (e) { c.cameras.pop(); throw e; } },
    nivel: async (f) => { const v = c.config.nivel; c.config.nivel = +f.nivel.value; try { await salvar("Atualiza cofre"); } catch (e) { c.config.nivel = v; throw e; } },
    token: async (f) => { const t = f.token.value.trim(); await K.lerDoRepo(REPO, t, "dados/acesso.json"); await K.guardarToken(s, CT, t); est.token = t; },
    pessoa: async (f) => { const senha = K.gerarSenha(), email = f.email.value.trim(), [id, u] = await K.criarUsuario(email, senha, { nome: f.nome.value.trim(), papel: "leitor", email }, s.chave); if (est.acesso.usuarios[id]) throw new Error("Esta pessoa já tem acesso."); const novo = { ...est.acesso, usuarios: { ...est.acesso.usuarios, [id]: u } }; await salvar("Novo acesso", { "dados/acesso.json": novo }); est.acesso = novo; await painelConta(); $("#novo").innerHTML = `<p class="alerta">Senha de ${esc(email)}: <b>${senha}</b><br>Anote agora, ela não aparece de novo. Entregue por um canal privado. O acesso vale em cerca de 1 minuto.</p>`; return true; }
  };
  M.querySelectorAll("form[data-f]").forEach((f) => { f.onsubmit = (e) => { e.preventDefault(); e.stopPropagation(); ocupado(f, async () => { if (!await A[f.dataset.f](f)) await painelConta(); }); }; });
  M.querySelectorAll("[data-del]").forEach((b) => { b.onclick = async () => {
    if (b.dataset.ok !== "1") { b.dataset.ok = "1"; b.textContent = "Confirmar?"; setTimeout(() => { if (b.isConnected && !b.disabled) { b.dataset.ok = ""; b.textContent = "Remover"; } }, 4000); return; } b.disabled = true; b.textContent = "Removendo…"; const k = b.dataset.del, i = b.dataset.i;
    try { if (k === "pessoas") { const r = await K.remover(est.acesso, s.chave, i); if (!est.token) throw new Error("Falta o token do GitHub."); await K.gravar(REPO, est.token, { "dados/acesso.json": r.acesso, "dados/cofre.json": await K.cifrarJson(r.chave, c) }, "Remove acesso e troca a chave"); est.acesso = r.acesso; s.chave = r.chave; await painelConta(); $("#novo").innerHTML = "<p class='alerta'>Acesso removido e chave trocada. Atualize o segredo COFRE_CHAVE em Segurança, senão o robô para de calcular suas linhas.</p>"; }
      else { const v = c[k], ev = c.eventos; c[k] = v.filter((x) => x.id !== i); if (k === "linhas") c.eventos = c.eventos.filter((e) => e.linha !== i); try { await salvar("Atualiza cofre"); } catch (e) { c[k] = v; c.eventos = ev; throw e; } await painelConta(); }
    } catch (e) { b.disabled = false; b.textContent = "Remover"; avisar(e.message); } }; });
}
pintar(); carregar();
