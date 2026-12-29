"""Impedância da subestação até cada trecho de média tensão, com o cabo de cada trecho do cadastro (BDGD), e resumo elétrico por alimentador.
Não abre tabelas de consumidores: a carga é a energia total do alimentador, repartida pela potência dos transformadores da distribuidora."""
import sys, os, glob, json, subprocess, shutil, time, re, collections, traceback
import numpy as np, pandas as pd, pyogrio, shapely, pyarrow as pa, pyarrow.compute as pc
from numba import njit
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from extrair import kv, CEL
SUBT = .15  # PREMISSA: rede subterrânea falha 15% do que falha a aérea por km
CODPOT = {}
def baixar(item):
    for i in range(6):
        subprocess.run(["curl", "-sSfL", "--retry", "3", "--retry-all-errors", "-C", "-", "-o", "gdb/e.zip", f"https://www.arcgis.com/sharing/rest/content/items/{item}/data"])
        if subprocess.run(["unzip", "-tq", "gdb/e.zip"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0: break
        if i > 1 and os.path.exists("gdb/e.zip"): os.remove("gdb/e.zip")
        time.sleep(20 * (i + 1))
    else: raise SystemExit("arquivo não baixou inteiro")
    subprocess.run(["unzip", "-q", "gdb/e.zip", "-d", "gdb"], check=True); os.remove("gdb/e.zip"); return glob.glob("gdb/**/*.gdb", recursive=True)[0]
@njit(cache=False)
def descer(ordem, pred, er, ex, r, x):
    for k in range(len(ordem)):
        n = ordem[k]; p = pred[n]
        if p >= 0: r[n] = r[p] + er[n]; x[n] = x[p] + ex[n]
@njit(cache=False)
def subir(ordem, pred, s):
    for k in range(len(ordem) - 1, -1, -1):
        p = pred[ordem[k]]
        if p >= 0: s[p] += s[ordem[k]]
@njit(cache=False)
def quedas(ordem, pred, er, ex, s, dv, fp, ft):
    for k in range(len(ordem)):
        n = ordem[k]; p = pred[n]
        if p >= 0: dv[n] = dv[p] + s[n] * (er[n] * fp + ex[n] * ft)
def cod(v, out):
    v = int(v); v = ~(v << 1) if v < 0 else v << 1
    while v >= 32: out.append((32 | (v & 31)) + 63); v >>= 5
    out.append(v + 63)
txt = lambda s: " ".join(str(s or "").split())[:40]
num = lambda s: pd.to_numeric(s.astype(str).str.replace(",", ".", regex=False), errors="coerce")
def main(item, titulo, saida):
    t0 = time.time(); shutil.rmtree("gdb", ignore_errors=True); os.makedirs("gdb"); g = baixar(item); L = {x[0].upper(): x[0] for x in pyogrio.list_layers(g)}
    tab = lambda k: pyogrio.read_dataframe(g, layer=L[k], read_geometry=False) if k in L else pd.DataFrame(); emp = re.sub(r"_\d+_\d{4}-.*", "", titulo).replace("_", " ")
    C = tab("CTMT"); C["COD_ID"] = C.COD_ID.astype(str); C = C.drop_duplicates("COD_ID"); 
    if not len(C) or "SSDMT" not in L: raise SystemExit("sem alimentadores")
    C["kv"] = C.TEN_NOM.map(kv); en = sum(num(C[f"ENE_{m:02d}"]).clip(lower=0).fillna(0) for m in range(1, 13)); C["mw"] = en / 8760 / 1000; ix = {k: i for i, k in enumerate(C.COD_ID)}
    # cabos: R1 e X1 em ohm/km
    S = tab("SEGCON"); S["COD_ID"] = S.COD_ID.astype(str); S["R1"] = num(S.R1); S["X1"] = num(S.X1); bom = (S.R1 > .02) & (S.R1 < 6) & (S.X1 > .03) & (S.X1 < 1.2); print("cabos com R e X plausíveis", round(bom.mean(), 3)); Rk = dict(zip(S.COD_ID[bom], S.R1[bom])); Xk = dict(zip(S.COD_ID[bom], S.X1[bom]))
    cols = ["CTMT", "PAC_1", "PAC_2", "TIP_CND", "COMP", "TIP_INST", "CONJ"]; P = collections.defaultdict(list); mx, my = [], []
    with pyogrio.open_arrow(g, layer=L["SSDMT"], columns=cols, batch_size=65536, use_pyarrow=True) as (meta, r):
        gi = meta["geometry_name"] or "wkb_geometry"
        for b in r:
            for c in cols: P[c].append(b.column(c).cast(pa.string()) if c != "COMP" else b.column(c))
            w = shapely.force_2d(shapely.from_wkb(b.column(gi).to_numpy(zero_copy_only=False))); q = shapely.get_coordinates(shapely.line_interpolate_point(shapely.get_geometry(w, 0), .5, normalized=True), return_index=True); m = np.full((len(w), 2), np.nan)
            m[q[1]] = q[0]; mx.append(m[:, 0]); my.append(m[:, 1])
    if not mx: raise SystemExit("sem trechos")
    mx, my = np.concatenate(mx), np.concatenate(my); T = {c: pa.chunked_array(v) for c, v in P.items()}; del P
    ct = T["CTMT"].to_pandas().map(ix).fillna(-1).astype("int64").values; comp = pd.to_numeric(T["COMP"].to_pandas(), errors="coerce").fillna(0).clip(.01, 5000).values
    cn = T["TIP_CND"].to_pandas(); r1 = cn.map(Rk).astype(float).values; x1 = cn.map(Xk).astype(float).values; semcabo = np.isnan(r1); r1 = np.where(semcabo, .55, r1); x1 = np.where(semcabo, .42, x1); sub = T["TIP_INST"].to_pandas().fillna("").str.contains("SUB").values
    conj = T["CONJ"].to_pandas().values
    # ligações de comprimento zero: chaves fechadas e reguladores
    E = []
    for k in ("UNSEMT", "UNREMT"):
        d = tab(k)
        if not len(d): continue
        d = d[(d.SIT_ATIV.astype(str) == "AT") & d.PAC_2.notna()]
        if "P_N_OPE" in d: d = d[d.P_N_OPE.astype(str) != "A"]
        E.append(pd.DataFrame(dict(c=d.CTMT.astype(str).map(ix), a=d.PAC_1.astype(str), b=d.PAC_2.astype(str))).dropna()); print(k, len(d))
    E = pd.concat(E) if E else pd.DataFrame(dict(c=[], a=[], b=[])); E["c"] = E.c.astype("int64")
    ns = len(ct); PC = np.concatenate([ct, ct, E.c.values, E.c.values, np.arange(len(C))]); PS = pa.chunked_array([*T["PAC_1"].chunks, *T["PAC_2"].chunks, pa.array(E.a.values, pa.string()), pa.array(E.b.values, pa.string()), pa.array(C.PAC_INI.astype(str).values, pa.string())]).combine_chunks().dictionary_encode()
    pcod = PS.indices.to_numpy(zero_copy_only=False); pcod = np.where(np.isnan(pcod.astype(float)), -1, pcod).astype("int64"); K = (PC + 1) * (int(pcod.max()) + 2) + pcod + 1; U, N = np.unique(K, return_inverse=True); nn = len(U); ne = len(E); dic = PS.dictionary
    a = np.r_[N[:ns], N[2 * ns:2 * ns + ne]]; b = np.r_[N[ns:2 * ns], N[2 * ns + ne:2 * ns + 2 * ne]]; fonte = N[2 * ns + 2 * ne:]; peso = np.r_[comp, np.full(ne, .001)]
    # PAC para nó, usado para transformadores e capacitores
    ok = np.r_[(ct >= 0) & (pcod[:ns] >= 0) & (pcod[ns:2 * ns] >= 0), np.ones(ne, bool)] & (a != b); o = np.flatnonzero(ok); lo, hi = np.minimum(a[o], b[o]), np.maximum(a[o], b[o]); chave = lo * nn + hi; s = np.lexsort((peso[o], chave)); u = s[np.r_[True, chave[s][1:] != chave[s][:-1]]]; o = o[u]; lo, hi = lo[u], hi[u]
    G = coo_matrix((peso[o], (lo, hi)), shape=(nn, nn)).tocsr(); fu = np.unique(fonte); dist, pred, src = dijkstra(G, directed=False, indices=fu, return_predecessors=True, min_only=True); alc = np.isfinite(dist)
    # aresta que liga cada nó ao seu pai
    kk = np.minimum(np.arange(nn), pred) * nn + np.maximum(np.arange(nn), pred); ch = lo * nn + hi; so = np.argsort(ch); z = np.searchsorted(ch[so], kk).clip(0, len(so) - 1); ar = o[so[z]]; temp = (pred >= 0) & (ch[so[z]] == kk); er = np.zeros(nn); ex = np.zeros(nn); seg = temp & (ar < ns); er[seg] = r1[ar[seg]] * comp[ar[seg]] / 1000; ex[seg] = x1[ar[seg]] * comp[ar[seg]] / 1000
    pred = np.where(temp, pred, -1).astype("int64"); ordem = np.argsort(np.where(alc, dist, np.inf))[:int(alc.sum())]; R = np.zeros(nn); X = np.zeros(nn); descer(ordem, pred, er, ex, R, X)
    def no(c, p):  # nó do (alimentador, PAC)
        i = pc.index_in(pa.array(p.astype(str).values, pa.string()), dic).to_numpy(zero_copy_only=False); q = c.values.astype("int64"); f = ~np.isnan(i.astype(float)); k = np.where(f, (q + 1) * (int(pcod.max()) + 2) + np.nan_to_num(i.astype(float)).astype("int64") + 1, -1); j = np.searchsorted(U, k).clip(0, nn - 1); return np.where(f & (U[j] == k), j, -1)
    nc = len(C); kva = np.zeros(nn); D = tab("UNTRMT"); trafos = np.zeros(nc); nt = np.zeros(nc, int)
    if len(D):
        D = D[D.SIT_ATIV.astype(str) == "AT"]; D["c"] = D.CTMT.astype(str).map(ix); D = D.dropna(subset=["c"]); p = num(D.POT_NOM).fillna(0).clip(0, 5000).values; j = no(D.c, D.PAC_1); np.add.at(kva, j[j >= 0], p[j >= 0]); np.add.at(trafos, D.c.astype(int).values, p); np.add.at(nt, D.c.astype(int).values, 1); print("trafos ligados ao grafo", round((j >= 0).mean(), 3))
    segk = np.zeros(nn); cnt = np.flatnonzero((ct >= 0)); segk[:] = 0; cno = np.searchsorted(np.cumsum(np.bincount(((U // (int(pcod.max()) + 2)) - 1).clip(0), minlength=nc)), np.arange(nn), side="right").clip(0, nc - 1) if False else ((U // (int(pcod.max()) + 2)) - 1).astype("int64")
    tk = np.bincount(cno.clip(0), weights=kva * alc, minlength=nc)[:nc]; mw = C.mw.values; kvv = C.kv.values; S0 = np.where(tk > 0, mw / np.where(tk > 0, tk, 1), 0); carga = kva * S0[cno.clip(0)] * alc; subir(ordem, pred, carga); fp, ft = 1.0, .426  # PREMISSA: fator de potência 0,92
    dv = np.zeros(nn); quedas(ordem, pred, er, ex, carga, dv, fp, ft); kn = kvv[cno.clip(0)]; dv = np.where(kn > 0, dv / np.where(kn > 0, kn, 1) ** 2, 0)  # pu, com a carga média
    na, nb = N[:ns], N[ns:2 * ns]; sa = (ct >= 0) & alc[na] & alc[nb]; km = comp / 1000 * np.where(sub, SUBT, 1.); kmt = np.bincount(ct[ct >= 0], weights=comp[ct >= 0] / 1000, minlength=nc); kma = np.bincount(ct[sa], weights=comp[sa] / 1000, minlength=nc); kms = np.bincount(ct[(ct >= 0) & sub], weights=comp[(ct >= 0) & sub] / 1000, minlength=nc); sc = np.bincount(ct[ct >= 0], weights=(comp * semcabo)[ct >= 0] / 1000, minlength=nc)
    Rm, Xm, dm, Dm = (R[na] + R[nb]) / 2, (X[na] + X[nb]) / 2, (dv[na] + dv[nb]) / 2, (np.where(alc[na], dist[na], 0) + np.where(alc[nb], dist[nb], 0)) / 2
    print(f"{emp}: {ns} trechos, alcançados {sa.mean():.3f}, cabo sem dado {semcabo.mean():.3f}", round(time.time() - t0), "s")
    # faltas igualmente prováveis por km: dez posições de mesma quilometragem, da mais perto para a mais longe
    H = [None] * nc; iz = np.flatnonzero(sa); zz = np.hypot(Rm[iz], Xm[iz]); od = iz[np.lexsort((zz, ct[iz]))]; ini = np.flatnonzero(np.r_[True, ct[od][1:] != ct[od][:-1]]) if len(od) else []; fim = np.r_[ini[1:], len(od)].astype(int) if len(od) else []
    for u0, u1 in zip(ini, fim):
        q = od[u0:u1]; w = np.cumsum(km[q]); al = (np.arange(10) + .5) / 10 * w[-1]; k = np.searchsorted(w, al).clip(0, len(q) - 1); H[ct[q[0]]] = [[round(float(Rm[q[i]]), 2), round(float(Xm[q[i]]), 2)] for i in k]
    # capacitores: potência por fase ou total conforme o código da ANEEL (tabela POT_NOM de reativo, em kVAr)
    cap = np.zeros(nc); ncap = np.zeros(nc, int); Q = tab("UNCRMT"); pots = {}
    if len(Q): Q = Q[Q.SIT_ATIV.astype(str) == "AT"]; Q["c"] = Q.CTMT.astype(str).map(ix); pots = Q.POT_NOM.astype(str).value_counts().to_dict(); Qc = Q.dropna(subset=["c"]); np.add.at(ncap, Qc.c.astype(int).values, 1); capcod = Qc.groupby("c").POT_NOM.apply(lambda s: s.astype(str).tolist()).to_dict()
    else: capcod = {}
    Rg = tab("UNREMT"); nr = np.zeros(nc, int)
    if len(Rg): q = Rg[Rg.SIT_ATIV.astype(str) == "AT"].CTMT.astype(str).map(ix).dropna().astype(int).values; np.add.at(nr, q, 1)
    TR = tab("UNTRAT"); tr = {}
    if len(TR): TR = TR[TR.SIT_ATIV.astype(str) == "AT"]; tr = {str(r.COD_ID): float(p) for r, p in zip(TR.itertuples(), num(TR.POT_NOM)) if p == p and .3 <= p <= 600}
    EQ = tab("EQTRAT"); pri = {str(r.UNI_TR_AT): kv(r.TEN_PRI) for r in EQ.itertuples()} if len(EQ) and "TEN_PRI" in EQ else {}
    SB = pyogrio.read_dataframe(g, layer=L["SUB"]) if "SUB" in L else pd.DataFrame(); se = {}
    if len(SB) and "geometry" in SB:
        ctd = shapely.centroid(SB.geometry.values)
        for r, p in zip(SB.itertuples(), ctd):
            if p is not None and not p.is_empty: se[str(r.COD_ID)] = [txt(r.NOME), round(p.y, 4), round(p.x, 4)]
    cj = pd.Series(conj[ct >= 0]).groupby(ct[ct >= 0]).agg(lambda s: s.value_counts().index[0]).to_dict(); F = []
    for i, r in enumerate(C.itertuples()):
        t = str(getattr(r, "UNI_TR_AT", "") or ""); F.append(dict(c=r.COD_ID, n=txt(r.NOME), s=str(r.SUB or ""), b=str(r.BARR or ""), t=t, kv=r.kv, mw=round(float(r.mw), 2), cj=str(cj.get(i, "")), km=round(float(kmt[i]), 1), al=round(float(kma[i] / kmt[i]), 2) if kmt[i] else 0, sub=round(float(kms[i] / kmt[i]), 2) if kmt[i] else 0, sc=round(float(sc[i] / kmt[i]), 2) if kmt[i] else 0, kva=round(float(trafos[i])), nt=int(nt[i]), cap=capcod.get(i, []), reg=int(nr[i]), h=H[i]))
    # amostra de pontos ao longo da rede
    val = sa & np.isfinite(mx) & (mx > -75) & (mx < -28) & (my > -35) & (my < 6.5); q = np.flatnonzero(val); passo = np.where(Dm[q] < 8000, .002, .006); cel = {}
    if len(q):
        d = pd.DataFrame(dict(c=ct[q], a=np.floor(my[q] / passo).astype("int64"), b=np.floor(mx[q] / passo).astype("int64"), p=passo, i=q)); q = d.drop_duplicates(["c", "a", "b", "p"]).i.values; k1 = np.floor(my[q] * CEL).astype("int64"); k2 = np.floor(mx[q] * CEL).astype("int64"); od = np.lexsort((mx[q], my[q], ct[q], k2, k1)); q, k1, k2 = q[od], k1[od], k2[od]; gr = np.r_[True, (k1[1:] != k1[:-1]) | (k2[1:] != k2[:-1]) | (ct[q][1:] != ct[q][:-1])]; ii = np.flatnonzero(gr); ff = np.r_[ii[1:], len(q)]
        V = np.column_stack([np.rint(my[q] * 1e4), np.rint(mx[q] * 1e4), np.rint(Rm[q] * 50), np.rint(Xm[q] * 50), np.rint(dm[q] * 2000)]).clip(-2e9, 2e9).astype("int64")
        for u0, u1 in zip(ii.tolist(), ff.tolist()):
            out = []; ant = [0] * 5
            for v in V[u0:u1].tolist():
                for e in range(5): cod(v[e] - ant[e], out)
                ant = v
            cel.setdefault(f"{k1[u0]}_{k2[u0]}", []).append([int(ct[q[u0]]), bytes(out).decode()])
    os.makedirs(saida, exist_ok=True); cd = re.search(r"_(\d+)_\d{4}-", titulo).group(1); json.dump(dict(emp=emp, dist=cd, ano=re.search(r"_(\d{4})-\d\d-\d\d", titulo).group(1), F=F, tr=tr, pri=pri, se=se, cel=cel, pots=pots, conj=sorted({f["cj"] for f in F})), open(f"{saida}/e{cd}.json", "w"), ensure_ascii=False, separators=(",", ":"))
    zf = np.hypot(Rm[sa], Xm[sa]); print(f"  alimentadores {nc}, km {kmt.sum():.0f}, com histograma {sum(h is not None for h in H)}, pontos {len(q)}, |Z| mediana {np.median(zf) if len(zf) else 0:.1f} ohm, queda mediana {100*np.median(dm[sa]) if sa.any() else 0:.1f}% p99 {100*np.percentile(dm[sa],99) if sa.any() else 0:.1f}%, cap {pots}, trafos SE {len(tr)}, {os.path.getsize(f'{saida}/e{cd}.json')/1e6:.1f} MB, {time.time()-t0:.0f} s", flush=True); shutil.rmtree("gdb", ignore_errors=True)
if __name__ == "__main__":
    falhou = []
    for item, titulo in json.loads(os.environ["GRUPO"]):
        print("=====", titulo, flush=True)
        try: main(item, titulo, "saida")
        except (Exception, SystemExit) as e: traceback.print_exc(); falhou.append([titulo, str(e)[:200]]); print("::warning::" + titulo + ": " + str(e)[:200], flush=True)
    os.makedirs("saida", exist_ok=True); json.dump(falhou, open(f"saida/falhas-{os.environ['N']}.json", "w"))
