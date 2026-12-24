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
export const linhasDemo = (SE, L) => { const m = Object.fromEntries(SE.map((x) => [x[0], x])); return L.map(([a, b, kv, km, carga], i) => ({ id: "LT-00" + (i + 1), demo: true, nome: `LT ${m[a][1].replace(/^SE | \d+ kV$/g, "")} – ${m[b][1].replace(/^SE | \d+ kV$/g, "")}`, kv, km, carga, lat1: m[a][2], lon1: m[a][3], lat2: m[b][2], lon2: m[b][3] })); };
