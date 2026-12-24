"""Escolhe a versão mais nova da BDGD de cada distribuidora e divide o trabalho em grupos."""
import json, re, urllib.parse as p, urllib.request as u, os, time
def g(x):
    for i in range(5):
        try: return json.loads(u.urlopen(u.Request(x, headers={"user-agent": "sgip-clima (github.com/golliasblack/sgip-clima)"}), timeout=60).read())
        except Exception as e: print(e); time.sleep(10)
    raise SystemExit("ArcGIS fora do ar")
R, i = [], 1
while i > 0: d = g("https://www.arcgis.com/sharing/rest/search?" + p.urlencode({"f": "json", "num": 100, "start": i, "sortField": "title", "q": 'owner:aneel_aneel type:"File Geodatabase"'})); R += d["results"]; i = d["nextStart"]
B = {}
for r in R:
    m = re.search(r"_(\d+)_(\d{4}-\d\d-\d\d)_([MV]\d+)_(\d{8}-\d{4})", r["title"])
    if m and m[3].startswith("V") and (m[1] not in B or (m[2], m[4]) > B[m[1]][0]): B[m[1]] = ((m[2], m[4]), r["id"], r["title"])
G = ["Cemig", "Coelba", "Copel", "Enel_SP", "Equatorial_GO", "Enel_CE", "Celesc", "CPFL_Paulista", "Light", "Pernambuco", "Elektro", "RGE", "Equatorial_PA", "Equatorial_MA", "EMT", "EMS", "EDP_SP", "EDP_ES", "Enel_RJ", "CEEE", "Equatorial_RS", "Cosern", "EPB", "ETO", "Equatorial_PI", "Equatorial_AL", "ESE", "CPFL_Piratininga", "Amazonas", "ERO", "EMR", "Brasilia"]
V = sorted(B.values(), key=lambda v: next((k for k, x in enumerate(G) if x.lower() in v[2].lower()), 99)); N = 18; J = [[] for _ in range(N)]
for k, v in enumerate(V): J[k % N if (k // N) % 2 == 0 else N - 1 - k % N].append([v[1], v[2]])
print(len(R), "arquivos,", len(V), "distribuidoras"); print("\n".join(v[2] for v in V))
open(os.environ["GITHUB_OUTPUT"], "a").write("grupos=" + json.dumps([{"n": k, "v": json.dumps(j)} for k, j in enumerate(J) if j]) + "\n")
