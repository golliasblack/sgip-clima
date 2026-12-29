"""Junta o resumo elétrico das distribuidoras com o histórico de faltas da ANEEL e grava blocos de 0,25 grau. Uso: juntar_eletrica.py PASTA_E PASTA_ALIM SAIDA"""
import gzip, json, glob, os, sys, collections, re, shutil
import pandas as pd, numpy as np
E, A, S = sys.argv[1:4]; KVAR = {0: 0, 1: 45, 2: 75, 3: 100, 4: 150, 5: 200, 6: 300, 7: 400, 8: 450, 9: 500, 10: 600, 11: 900, 12: 1200, 13: 1512, 14: 1800, 15: 2016, 16: 2400, 17: 3000, 18: 3600, 29: 4500, 19: 4800, 20: 5400, 21: 6000, 22: 7200, 23: 8400, 24: 9000, 30: 10000, 25: 10500, 26: 14000, 27: 15000, 31: 18000, 32: 21000, 28: 30000, 33: 36000}  # tabela TPOTRTV da ANEEL, via bdgd2opendss
norm = lambda s: re.sub(r"[^A-Z0-9]", "", str(s or "").upper()); abre = lambda f: json.load(gzip.open(f) if f.endswith(".gz") else open(f)); J = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
D = [abre(f) for f in sorted(glob.glob(E + "/e*.json*"))]; F = pd.DataFrame([dict(d=k, i=i, cod=norm(f["c"]), nome=norm(f["n"]), cj=f["cj"], ka=f["km"] * (1 - f["sub"]) + .15 * f["km"] * f["sub"], ok=f["h"] is not None and f["km"] > .3) for k, d in enumerate(D) for i, f in enumerate(d["F"])])
a = pd.concat([pd.read_parquet(f) for f in glob.glob(A + "/alim_*.parquet")]); v = a.groupby("mes").n100.sum(); a = a[a.mes.isin(v[v > .4 * v.median()].index)]; meses = a.mes.nunique(); a["cj"] = a.cj.astype("Int64").astype(str); a["k"] = a.al.map(norm); a["d"] = a.cj.map(F.groupby("cj").d.agg(lambda s: s.value_counts().index[0])); a = a.dropna(subset=["d"]); a = a.groupby(["d", "cj", "k"]).n100.sum().reset_index()
M = pd.concat([F[["d", "cod", "cj", "i"]].rename(columns=dict(cod="k")).assign(p=0), F[["d", "nome", "cj", "i"]].rename(columns=dict(nome="k")).assign(p=1)]); M = M[M.k != ""]; m = a.merge(M, on=["d", "k"], suffixes=("", "_f")); m["mesmo"] = m.cj == m.cj_f; m = m.sort_values(["mesmo", "p"], ascending=[False, True]).drop_duplicates(["d", "cj", "k"]); a = a.merge(m[["d", "cj", "k", "i"]], on=["d", "cj", "k"], how="left")
casou = a.groupby("d").apply(lambda g: g.n100[g.i.notna()].sum() / max(1, g.n100.sum()), include_groups=False); h = a.dropna(subset=["i"]).groupby(["d", "i"]).n100.sum().rename("h").reset_index(); F = F.merge(h, on=["d", "i"], how="left"); F["h"] = F.h.fillna(0); tot = a.groupby("cj").n100.sum()
g = F[F.ok].groupby("cj"); F["B"] = F.cj.map(tot).fillna(0) * F.ka / F.cj.map(g.ka.sum()); F["bom"] = F.d.map(casou).fillna(0) >= .75; F.loc[~F.ok, "B"] = 0; F["B"] = F.B.fillna(0).replace(np.inf, 0)
F["lam"] = np.where(F.bom, (F.h + 6) / (F.B + 6) * F.B, F.B) * 12 / meses; F.loc[~F.ok, "lam"] = 0; print("meses", meses, "faltas/ano", round(F.lam.sum()), "empresas com histórico por alimentador", int((casou >= .75).sum()))
L = {(r.d, r.i): (round(r.lam, 1), int(r.bom)) for r in F.itertuples()}; cel = collections.defaultdict(lambda: {"f": [], "b": [], "p": []}); emp = []; nb = 0; SES = {}
for k, d in enumerate(D):
    emp.append([d["emp"], int(d["ano"])]); bar = collections.defaultdict(list)
    for i, f in enumerate(d["F"]):
        bar[(f["s"], f["t"] or f["b"], f["kv"])].append(i)
    de = {i: b for b, v in bar.items() for i in v}; info = {}
    def barra(b):
        if b not in info:
            s = d["se"].get(b[0], [b[0], None, None]); v = [i for i in bar[b] if d["F"][i]["h"] and L[(k, i)][0] > 0]; v and s[1] and SES.setdefault((k, b[0]), [s[0], s[1], s[2], k, set()])[4].add(b[2]); info[b] = [s[0], s[1], s[2], b[2], d["pri"].get(b[1], 0) or 0, d["tr"].get(b[1], 0) or 0, round(sum(d["F"][i]["mw"] for i in bar[b]), 1), sum(KVAR.get(int(c), 0) for i in bar[b] for c in d["F"][i]["cap"] if str(c).isdigit()), [[d["F"][i]["n"], *L[(k, i)], [round(x * 100) for q in d["F"][i]["h"] for x in q]] for i in v]]
        return info[b]
    for c, v in d["cel"].items():
        Z = cel[c]; ib = {}
        for i, t in v:
            f = d["F"][i]; b = de[i]
            if b not in ib: ib[b] = len(Z["b"]); Z["b"].append(barra(b))
            Z["f"].append([f["n"], f["c"], k, ib[b], f["kv"], f["mw"], f["km"], round(f["kva"]), f["nt"], sum(KVAR.get(int(x), 0) for x in f["cap"] if str(x).isdigit()), f["reg"], f["al"], f["sc"], *L[(k, i)]]); Z["p"].append(t)
    nb += len(bar)
shutil.rmtree(S, ignore_errors=True); os.makedirs(S + "/c"); T = []
for c, z in cel.items(): t = J(z); open(f"{S}/c/{c}.json", "w").write(t); T.append(len(t))
open(S + "/indice.json", "w").write(J(dict(fonte="ANEEL: BDGD e interrupções de energia", meses=int(meses), emp=emp, blocos=sorted(cel)))); open(S + "/subestacoes.json", "w").write(J([x[:4] + [sorted(x[4], reverse=True)] for x in SES.values()])); open(S + "/LEIA-ME.md", "w").write("Resumo elétrico da média tensão por bloco de 0,25 grau: impedância da subestação até cada trecho, carga, capacitores e faltas por ano de cada alimentador. Fonte: ANEEL (BDGD e interrupções). Gerado por distribuicao/ no ramo principal.\n")
print(len(D), "distribuidoras", nb, "barras", len(T), "blocos", round(sum(T) / 1e6), "MB, maior", max(T) // 1024, "KB")
