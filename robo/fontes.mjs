import { distKm } from "../calculos.js";
// Leitura e validação de cada fonte pública. Funções puras, cobertas por testes.
export const separar = (d) => { const h = d.hourly; if (!h?.time?.length) throw new Error("previsão sem horas"); return { t: h.time, temp: h.temperature_2m, chuva: h.precipitation, vento: h.wind_speed_10m, raj: h.wind_gusts_10m, cape: h.cape, cod: h.weather_code }; };
/* Divergência entre ECMWF, GFS e ICON vira a incerteza do Monte Carlo */
export function desvios(d) {
  const h = d.hourly, ks = (p) => Object.keys(h).filter((k) => k.startsWith(p + "_") && k !== p), dp = (v) => { const a = v.filter((x) => x != null); if (a.length < 2) return null; const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
  const media = (p, f) => { const k = ks(p), v = h.time.slice(0, 48).map((_, i) => f(k.map((x) => h[x][i]))).filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const t = media("temperature_2m", dp), v = media("wind_speed_10m", (a) => dp(a.map((x) => x == null ? null : Math.log(Math.max(1, x)))));
  return { t: Math.max(.5, +(t ?? 1.5).toFixed(2)), v: Math.max(.1, +(v ?? .3).toFixed(2)), c: .08 };
}
export function inpe(csv, agora) {
  const L = csv.trim().split(/\r?\n/), c = L[0].split(","), i = (n) => c.indexOf(n), la = i("lat"), lo = i("lon"), dt = i("data_hora_gmt"), mu = i("municipio"); if (la < 0 || lo < 0 || dt < 0) throw new Error("INPE mudou o formato");
  const vistos = new Set(), out = []; for (const r of L.slice(1)) { const p = r.split(","), t = Date.parse(p[dt]?.replace(" ", "T") + "Z"), a = +p[la], b = +p[lo]; if (!a || !b || !(t > agora - 864e5 && t <= agora)) continue; const k = a.toFixed(2) + b.toFixed(2); if (vistos.has(k)) continue; vistos.add(k); out.push([+a.toFixed(3), +b.toFixed(3), t, p[mu] || ""]); } return out;
}
const dec = (s) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&quot;|&#34;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").trim();
export function defesaCivil(xml, agora) {
  if (!xml.includes("<feed")) throw new Error("Defesa Civil mudou o formato"); const out = [], troca = new Set();
  for (const a of xml.split("<entry>").slice(1)) {
    const f = (k) => { const m = a.match(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`)); return m ? dec(m[1]) : ""; }; if (f("status") !== "Actual" || f("scope") !== "Public") continue;
    const tipo = f("msgType"); if (tipo === "Update" || tipo === "Cancel") f("references").split(/\s+/).forEach((x) => troca.add(x.split(",")[1])); if (tipo !== "Update" && tipo !== "Alert") continue;
    const fim = Date.parse(f("expires")), ini = Date.parse(f("onset") || f("sent")); if (!(fim > agora && ini <= agora)) continue;
    const pol = [...a.matchAll(/<polygon>([^<]+)<\/polygon>/g)].map((m) => [...m[1].matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((x) => [+(+x[1]).toFixed(3), +(+x[2]).toFixed(3)]).filter((p) => Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)).filter((p) => p.length > 2).map((p) => p.filter((_, i) => i % Math.ceil(p.length / 80) === 0 || i === p.length - 1));
    if (pol.length) out.push({ id: f("identifier"), nome: f("event").split(" - ").pop().slice(0, 80), area: f("areaDesc").slice(0, 160), texto: (f("description") || f("headline")).slice(0, 400), orgao: f("senderName").slice(0, 100), sev: f("severity"), ini, fim, pol });
  } return out.filter((x) => !troca.has(x.id)).slice(0, 300);
}
export function ons(csv) {
  const L = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((r) => r.split(";")), c = L[0].map((x) => x.trim().toLowerCase()), n = (x) => x == null || x === "" ? null : +String(x).replace(",", "."), ach = (re) => c.findIndex((k) => re.test(k));
  const k = { dt: ach(/^din_/), sis: ach(/nom_subsistema/), uf: ach(/estado|_uf/), ag: ach(/nom_agente/), mw: ach(/carga.*interrompida|mw/), min: ach(/tempo|dura/) }; if (k.dt < 0 || k.mw < 0) throw new Error("ONS mudou o formato: " + c.join(","));
  return L.slice(1).map((r) => ({ t: r[k.dt], sis: r[k.sis] || "", uf: r[k.uf] || "", ag: r[k.ag] || "", mw: n(r[k.mw]), min: k.min < 0 ? null : n(r[k.min]) })).filter((o) => o.t && o.mw > 0).sort((a, b) => b.t < a.t ? -1 : 1).slice(0, 30);
}
export function extremosDia(s) { const m = (v) => Math.max(...v.slice(0, 24).map((x) => x ?? 0)); return { raj: m(s.raj), chuva: m(s.chuva), cape: m(s.cape), cod: m(s.cod), temp: m(s.temp) }; }

/* ---------- rede do ONS (SINDAT) ---------- */
const R4 = (x) => +x.toFixed(4);
export function linhasONS(js, cc = false) {
  const vistos = new Set(), hoje = Date.now();
  return (js.features || []).map((f) => {
    const a = f.attributes, tr = (f.geometry?.paths || []).filter((p) => p.length > 1); if (!tr.length || !(a.VN > 0)) return null; if (a.DTENTRADA && a.DTENTRADA > hoje) return null;
    const g = tr.reduce((x, y) => y.length > x.length ? y : x).map(([x, y]) => [R4(y), R4(x)]), id = String(a.EQP_ID || a.OBJECTID).replace(/\s+/g, " ").trim(); if (vistos.has(id)) return null; vistos.add(id);
    const geo = g.slice(1).reduce((s, p, i) => s + distKm(g[i], p), 0), km = a.EXT > 0 ? a.EXT : geo; if (!(km > .1)) return null;
    const m = String(a.NOMELONGO || "").replace(/\s+/g, " ").trim(), o = { id, nome: m.replace(/^LT\s+[\d.,]+\s*kV\s*/i, "") || id, kv: a.VN, km: +km.toFixed(1), ag: String(a.AGE_NOME || "").trim(), g }; if (cc) o.cc = true;
    if (a.R > 0) o.R = a.R; if (a.X > 0) o.X = a.X; if (a.S > 0) o.S = a.S; if (a.VAL_CAPACOPERLD > 0) o.amp = a.VAL_CAPACOPERLD; return o;
  }).filter(Boolean);
}
/* Curva de carga horária real: média de cada hora nos últimos 14 dias publicados, dividida pelo pico */
export function curvaONS(csv) {
  const L = csv.trim().split(/\r?\n/).slice(1).map((r) => r.split(";")).filter((r) => /SUDESTE/i.test(r[1]) && +r[3] > 0).slice(-336); if (L.length < 168) throw new Error("curva incompleta");
  const s = Array(24).fill(0), n = Array(24).fill(0); for (const r of L) { const h = +r[2].slice(11, 13); s[h] += +r[3]; n[h]++; } const m = s.map((x, i) => x / n[i]), p = Math.max(...m); if (m.some((x) => !(x > 0))) throw new Error("curva com horas vazias"); return { v: m.map((x) => +(x / p).toFixed(4)), ate: L.at(-1)[2].slice(0, 10) };
}
/* ---------- distribuidoras. Formato dos dados conforme o projeto Geowatch (Apache 2.0) ---------- */
const brT = (s) => { const m = String(s).match(/(\d\d)\/(\d\d)\/(\d{4})\D+(\d\d):(\d\d)/); if (m) return Date.parse(`${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00-03:00`); const t = Date.parse(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : s + "-03:00"); return Number.isFinite(t) ? t : null; };
const chao = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
export function enel(html, nome) { const m = html.match(/id="faltaEnergiaTableData"\s+value="([^"]+)"/); if (!m) throw new Error("Enel mudou o formato"); const d = JSON.parse(dec(m[1])), t = brT(d.Operacao.DataDaAtualizacao); return d.MapaClientes.map((c) => ({ id: +c.IdMunicipio, n: +c.ClientesSemLuz || 0, total: +c.ClientesTotais || 0, emp: "Enel " + nome, t })).filter((o) => o.id && o.total > 0); }
export function cpfl(txt) { const d = JSON.parse(txt).dados[0], t = brT(d.ultimaAtualizacao); return d.cidades.map((c) => ({ id: +c.codIbge, n: c.bairros.reduce((s, b) => s + (+b.totalEmergencias || 0), 0), total: +c.quantidadeClientesAtivos || 0, emp: c.idDistribuidora === "RGE" ? "RGE" : "CPFL", t })).filter((o) => o.id && o.total > 0); }
export function copel(txt, cidades, agora) { const ix = new Map(cidades.filter((c) => c[2] === "PR").map((c) => [chao(c[1]), c[0]])), g = new Map(); for (const e of JSON.parse(txt).ocorrencias) { const id = ix.get(chao(e.municipio)); if (!id || e.tipo_evento !== "INTERRUPCAO (Confirmado)" || e.eh_programada) continue; const o = g.get(id) || { id, n: 0, total: 0, emp: "Copel", t: agora }; o.n += +e.qtd_consumidores || 0; g.set(id, o); } return [...g.values()]; }
