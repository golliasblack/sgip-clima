"""Lê a base geográfica (BDGD) de uma distribuidora, publicada pela ANEEL, e gera a rede de média e alta tensão em blocos de 0,25 grau.
Só entram traçado, tensão, alimentador e subestação. As tabelas de consumidores (UCBT, UCMT, UCAT) nem são abertas."""
import sys, os, glob, json, subprocess, shutil, time, collections
import numpy as np, shapely, pyogrio, pandas as pd
import re
TTEN = dict(zip(range(28, 100), [3848, 3985, 4160, 4200, 4207, 4368, 4560, 5000, 6000, 6600, 6930, 7960, 8670, 11400, 11900, 12000, 12600, 12700, 13200, 13337, 13530, 13800, 13860, 14140, 14190, 14400, 14835, 15000, 15200, 19053, 19919, 21000, 21500, 22000, 23000, 23100, 23827, 24000, 24200, 25000, 25800, 27000, 30000, 33000, 34500, 36000, 38000, 40000, 44000, 45000, 45400, 48000, 60000, 66000, 69000, 72500, 88000, 88200, 92000, 100000, 120000, 121000, 123000, 131600, 131630, 131635, 138000, 145000, 230000, 345000, 500000, 750000]))
P = 1e5; TOL = 8e-5; CEL = 4
def kv(c):
    try: return round(TTEN.get(int(float(c)), 0) / 1000, 1)
    except (ValueError, TypeError): return 0
def poli(a):  # polyline com 5 casas
    d = np.diff(a, axis=0, prepend=np.zeros((1, 2), a.dtype)).ravel(); out = []
    for v in d.tolist():
        v = ~(v << 1) if v < 0 else v << 1
        while v >= 32: out.append((32 | (v & 31)) + 63); v >>= 5
        out.append(v + 63)
    return bytes(out).decode()
def ler(g, camada, col):
    """Devolve códigos de circuito e segmentos, em lotes, para caber na memória"""
    cods, geos = [], []
    with pyogrio.open_arrow(g, layer=camada, columns=[col], batch_size=65536, use_pyarrow=True) as (meta, r):
        gi = meta["geometry_name"] or "wkb_geometry"
        for b in r:
            w = b.column(gi).to_numpy(zero_copy_only=False); k = np.array([x is not None for x in w]); t = np.array(b.column(col).to_pylist(), dtype=object)
            x = shapely.force_2d(shapely.from_wkb(w[k])); cods.append(t[k]); geos.append(x)
    if not cods: return np.array([]), np.array([])
    c, x = np.concatenate(cods), np.concatenate(geos); p, i = shapely.get_parts(x, return_index=True); return c[i], p
def main(item, titulo, saida):
    t0 = time.time(); shutil.rmtree("gdb", ignore_errors=True); os.makedirs("gdb"); ok = False
    for i in range(6):
        subprocess.run(["curl", "-sSfL", "--retry", "3", "--retry-all-errors", "-C", "-", "-o", "gdb/e.zip", f"https://www.arcgis.com/sharing/rest/content/items/{item}/data"])
        if subprocess.run(["unzip", "-tq", "gdb/e.zip"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0: ok = True; break
        if i > 1: os.path.exists("gdb/e.zip") and os.remove("gdb/e.zip")
        time.sleep(20 * (i + 1))
    if not ok: raise SystemExit("arquivo não baixou inteiro")
    tam = os.path.getsize("gdb/e.zip"); subprocess.run(["unzip", "-q", "gdb/e.zip", "-d", "gdb"], check=True); os.remove("gdb/e.zip"); g = glob.glob("gdb/**/*.gdb", recursive=True)[0]
    L = {x[0].upper(): x[0] for x in pyogrio.list_layers(g)}; tab = lambda k, **a: pyogrio.read_dataframe(g, layer=L[k], **a) if k in L else pd.DataFrame()
    emp = re.sub(r"_\d+_\d{4}-.*", "", titulo).replace("_", " "); ano = re.search(r"_(\d{4})-\d\d-\d\d", titulo).group(1); txt = lambda s: " ".join(str(s or "").split())[:60]
    S = tab("SUB"); nomeS = {str(r.COD_ID): txt(r.NOME) for r in S.itertuples()}; kS = collections.defaultdict(set); C = {}
    for k in ("CTMT", "CTAT"):
        d = tab(k, read_geometry=False); print(k, len(d), d.TEN_NOM.value_counts().to_dict() if len(d) else "")
        for r in d.itertuples():
            v = kv(r.TEN_NOM); s = str(getattr(r, "SUB", "") or ""); C[(k, str(r.COD_ID))] = [txt(r.NOME) or str(r.COD_ID), nomeS.get(s, ""), v]
            if v and s: kS[s].add(v)
    B = tab("BAR", read_geometry=False); 
    if len(B): print("BAR", B.TEN_NOM.value_counts().to_dict())
    for r in B.itertuples():
        if kv(r.TEN_NOM) >= 3: kS[str(r.SUB)].add(kv(r.TEN_NOM))
    cel = collections.defaultdict(lambda: {"c": [], "l": [], "s": []}); nv = seg = 0; km = collections.Counter()
    for camada, col, t in (("SSDMT", "CTMT", "CTMT"), ("SSDAT", "CTAT", "CTAT")):
        if camada not in L: continue
        c, x = ler(g, L[camada], col); seg += len(c); print(camada, len(c), round(time.time() - t0), "s")
        if not len(c): continue
        cs = np.array([str(v) for v in c]); o = np.argsort(cs, kind="stable"); cs, x = cs[o], x[o]; ini = np.flatnonzero(np.r_[True, cs[1:] != cs[:-1]]); fim = np.r_[ini[1:], len(cs)]
        for a, b in zip(ini, fim):
            info = C.get((t, cs[a])) or [cs[a] if t == "CTMT" and cs[a] not in ("None", "0") else "", "", 0]; m = shapely.line_merge(shapely.multilinestrings(x[a:b])); m = shapely.simplify(shapely.get_parts(m), TOL); ix = {}
            q, qi = shapely.get_coordinates(m, return_index=True)
            if not len(q): continue
            bons = (q[:, 0] > -75) & (q[:, 0] < -28) & (q[:, 1] > -35) & (q[:, 1] < 6.5)
            if not bons.all(): q, qi = q[bons], qi[bons]
            if len(q) < 2: continue
            z = np.rint(q[:, ::-1] * P).astype(np.int64); ce = np.floor(q[:, ::-1] * CEL).astype(int); troca = np.r_[True, (qi[1:] != qi[:-1])]; muda = np.r_[False, (ce[1:] != ce[:-1]).any(1)] & ~troca
            km[(t, info[2])] += float((np.hypot((q[1:, 0] - q[:-1, 0]) * np.cos(np.radians(q[1:, 1])), q[1:, 1] - q[:-1, 1]) * 111.2)[~troca[1:]].sum())
            cortes = np.flatnonzero(troca | muda); f2 = np.r_[cortes[1:], len(q)]
            for u, w in zip(cortes.tolist(), f2.tolist()):
                u0 = u - 1 if muda[u] else u; pt = z[u0:w]
                if len(pt) < 2: continue
                K = f"{ce[u][0]}_{ce[u][1]}"; Z = cel[K]
                if K not in ix:
                    e = info + [1 if t == "CTAT" else 0]
                    if not e[0] and e in Z["c"]: ix[K] = Z["c"].index(e)
                    else: ix[K] = len(Z["c"]); Z["c"].append(e)
                Z["l"].append([ix[K], poli(pt)]); nv += len(pt)
    if len(S) and "geometry" in S:
        T = S[S.geometry.notna()]; ct = shapely.centroid(T.geometry.values)
        for r, p in zip(T.itertuples(), ct):
            if p.is_empty or not kS.get(str(r.COD_ID)): continue  # sem barra nem alimentador: em geral é instalação de cliente
            K = f"{int(np.floor(p.y * CEL))}_{int(np.floor(p.x * CEL))}"; cel[K]["s"].append([txt(r.NOME), round(p.y, 5), round(p.x, 5), sorted(kS.get(str(r.COD_ID), []), reverse=True), emp])
    os.makedirs(saida, exist_ok=True); cod = re.search(r"_(\d+)_\d{4}-", titulo).group(1); json.dump({"emp": emp, "ano": ano, "km": {f"{a}|{b}": round(v) for (a, b), v in km.items()}, "seg": seg, "cel": cel}, open(f"{saida}/{cod}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"{emp}: {tam/1e6:.0f} MB, {seg} trechos, {nv} vértices, {len(cel)} blocos, {os.path.getsize(f'{saida}/{cod}.json')/1e6:.1f} MB, {time.time()-t0:.0f} s, km {dict(km)}"); shutil.rmtree("gdb", ignore_errors=True); return g
if __name__ == "__main__": main(*sys.argv[1:4])
