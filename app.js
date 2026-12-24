"use strict";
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
const est = { v: "temp", h: 0, inicio: null, quando: null, aberto: null };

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
    const r = await pedir(url(pontos.map((p) => p.lat).join(), pontos.map((p) => p.lon).join(), 4));
    r.d.forEach((d, i) => { pontos[i].s = serie(d); });
    est.inicio = pontos[0].s.t; est.quando = r.t;
    const hm = new Date(r.t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    $("#atualizado").textContent = "Atualizado às " + hm;
    avisar(r.velho ? `Sem conexão com a fonte. Mostrando a previsão obtida às ${hm}.` : "");
  } catch (e) { avisar(motivo(e)); $("#atualizado").textContent = est.quando ? "Dados anteriores" : "Sem dados"; }
  pintar();
}

/* ---------- mapa ---------- */
const raster = (tiles, attribution) => ({ type: "raster", tiles, tileSize: 256, maxzoom: 18, attribution });
let mapa = null;
try {
  mapa = new maplibregl.Map({
    container: "mapa", center: [-52, -15], zoom: 3.6, minZoom: 2, maxZoom: 15, attributionControl: { compact: false },
    style: { version: 8,
      sources: {
        sat: raster(["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"], "Imagens: Esri, Vantor, Earthstar Geographics"),
        rua: raster(["a", "b", "c"].map((s) => `https://${s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png`), "© OpenStreetMap © CARTO"),
        linhas: { type: "geojson", data: { type: "FeatureCollection", features: [] } }
      },
      layers: [
        { id: "fundo", type: "background", paint: { "background-color": "#16233f" } },
        { id: "sat", type: "raster", source: "sat", paint: { "raster-brightness-max": .82 } },
        { id: "rua", type: "raster", source: "rua", layout: { visibility: "none" } },
        { id: "lt0", type: "line", source: "linhas", paint: { "line-color": "#0b0f1a", "line-width": 5, "line-opacity": .6 } },
        { id: "lt", type: "line", source: "linhas", paint: { "line-color": ["get", "cor"], "line-width": 2.5 } }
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
  mapa.on("click", (e) => abrir({ nome: "Ponto no mapa", sub: `${n(e.lngLat.lat, 2)}, ${n(e.lngLat.lng, 2)}`, lat: +e.lngLat.lat.toFixed(3), lon: +e.lngLat.lng.toFixed(3) }));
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
  const fonte = mapa?.getSource?.("linhas");
  if (fonte) {
    const se = Object.fromEntries(pontos.filter((p) => p.id).map((p) => [p.id, p]));
    fonte.setData({ type: "FeatureCollection", features: !rede ? [] : LINHAS.map(([a, b]) => {
      const A = se[a], B = se[b], x = A.s && B.s ? Math.max(A.s.sev[est.h], B.s.sev[est.h]) : null;
      return { type: "Feature", properties: { cor: cor("sev", x)[1] }, geometry: { type: "LineString", coordinates: [[A.lon, A.lat], [B.lon, B.lat]] } };
    }) });
  }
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
  const meu = ++pedido; est.aberto = p; const D = $("#detalhe"); $("#visao").hidden = true; D.hidden = false; D.scrollTop = 0;
  const topo = `<button class="voltar" type="button">← Voltar ao mapa geral</button><div class="dt"><h2>${esc(p.nome)}</h2><p>${esc(p.sub)}</p>`;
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
$("#cCapitais").onchange = $("#cRede").onchange = pintar;
$("#faixa").oninput = (e) => { est.h = +e.target.value; pintar(); };
let anim = 0;
$("#tocar").onclick = () => {
  if (anim) { clearInterval(anim); anim = 0; } else anim = setInterval(() => { est.h = (est.h + 1) % HORAS; $("#faixa").value = est.h; pintar(); }, 700);
  $("#tocar").textContent = anim ? "❚❚" : "▶"; $("#tocar").setAttribute("aria-label", anim ? "Pausar animação" : "Animar previsão");
};
document.querySelector(".base").onclick = (e) => { const b = e.target.dataset.base; if (!b || !mapa) return; for (const k of ["sat", "rua"]) mapa.setLayoutProperty(k, "visibility", k === b ? "visible" : "none"); document.querySelectorAll(".base button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.base === b)); };
const irPara = (p, z) => { mapa?.flyTo({ center: [p.lon, p.lat], zoom: Math.max(mapa.getZoom(), z) }); abrir(p); };
$("#destaques").onclick = (e) => { const b = e.target.closest("button"); if (b) irPara(pontos[b.dataset.i], 5.5); };
$("#detalhe").onclick = (e) => { if (e.target.closest(".voltar")) { pedido++; est.aberto = null; $("#detalhe").hidden = true; $("#visao").hidden = false; } };
$("#bFontes").onclick = () => $("#fontes").showModal();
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
setInterval(() => { if (!document.hidden) carregar(); }, VALIDADE + 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && est.quando && Date.now() - est.quando > VALIDADE) carregar(); });
pintar(); carregar();
