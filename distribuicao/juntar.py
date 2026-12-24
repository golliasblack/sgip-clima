"""Junta as distribuidoras em um arquivo por bloco do mapa."""
import json, glob, os, collections
E, km, falhas = [], collections.Counter(), []; os.makedirs("mt/c", exist_ok=True); partes = "partes"; os.makedirs(partes, exist_ok=True); J = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
for f in sorted(glob.glob("saida/**/*.json", recursive=True)):
    d = json.load(open(f))
    if isinstance(d, list): falhas += d; continue
    if not d["seg"]: continue
    i = len(E); E.append([d["emp"], int(d["ano"]), sum(d["km"].values())])
    for k, v in d["km"].items(): km[k] += v
    for k, z in d["cel"].items(): open(f"{partes}/{k}", "a").write(J([i, z]) + "\n")
N, tam = {}, 0
for k in sorted(os.listdir(partes)):
    o = {"c": [], "l": [], "s": []}
    for r in open(f"{partes}/{k}"):
        i, z = json.loads(r); b = len(o["c"]); o["c"] += [c + [i] for c in z["c"]]; o["l"] += [[a + b, t] for a, t in z["l"]]; o["s"] += [s[:4] + [i] for s in z["s"]]
    t = J(o); open(f"mt/c/{k}.json", "w").write(t); N[k] = len(t) // 1024 + 1; tam += len(t)
json.dump({"fonte": "ANEEL, Base de Dados Geográfica da Distribuidora (BDGD)", "emp": E, "km": dict(km), "falhas": falhas, "blocos": list(N)}, open("mt/indice.json", "w"), ensure_ascii=False, separators=(",", ":"))
open("mt/LEIA-ME.md", "w").write("Rede de distribuição em blocos de 0,25 grau. Fonte: ANEEL, BDGD, dados abertos. Gerado por distribuicao/ no ramo principal.\n")
print(len(E), "distribuidoras,", len(N), "blocos,", round(tam / 1e6), "MB; maior bloco", max(N.values()), "KB; km", sum(km.values()), dict(km.most_common(25)), "falhas", falhas)
