import sys, os, glob, json, subprocess, shutil, traceback, pandas as pd, pyogrio, shapely, re
R=[]; falhou=[]
def baixar(item):
    for i in range(6):
        subprocess.run(["curl","-sSfL","--retry","3","--retry-all-errors","-C","-","-o","gdb/e.zip",f"https://www.arcgis.com/sharing/rest/content/items/{item}/data"])
        if subprocess.run(["unzip","-tq","gdb/e.zip"],stdout=-3,stderr=-3).returncode==0: return
    raise RuntimeError("download")
for item,tit in json.loads(os.environ["GRUPO"]):
    try:
        shutil.rmtree("gdb",ignore_errors=True); os.makedirs("gdb"); baixar(item); subprocess.run(["unzip","-q","gdb/e.zip","-d","gdb"],check=True); os.remove("gdb/e.zip"); g=glob.glob("gdb/**/*.gdb",recursive=True)[0]
        L={x[0].upper():x[0] for x in pyogrio.list_layers(g)}; T=[]
        for k in("UGAT_TAB","UGMT_TAB","UGAT","UGMT"):
            if k not in L: continue
            i=list(pyogrio.read_info(g,layer=L[k])["fields"]); d=pyogrio.read_dataframe(g,layer=L[k],columns=[c for c in i if re.match(r"(COD_ID|CEG.*|PN_CON|PAC|SUB|MUN|POT_INST|CTMT|CTAT)$",c)],read_geometry=False)
            cc=[c for c in d if c.startswith("CEG")]; print(tit,k,len(d),i[:40] if len(R)<40 else "",d.head(2).to_dict("records") if len(R)<40 else "",flush=True)
            if not cc: continue
            d["ceg"]=d[cc[0]].astype(str); d=d[d.ceg.str.contains(r"\d{6}")&~d.ceg.str.upper().str.startswith("GD")]; d["k"]=k; T.append(d)
        if not T: continue
        d=pd.concat(T); print("   com CEG de usina:",len(d))
        if not len(d): continue
        pn=set(d.PN_CON.astype(str)) if "PN_CON" in d else set(); xy={}
        l=sorted(x for x in pn if x and x not in("None","0","nan"))
        for a in range(0,len(l),200):
            q="COD_ID IN ("+",".join("'"+x.replace("'","")+"'" for x in l[a:a+200])+")"; z=pyogrio.read_dataframe(g,layer=L["PONNOT"],columns=["COD_ID"],where=q)
            for c,p in zip(z.COD_ID,z.geometry):
                if p is not None and not p.is_empty: xy[str(c)]=(round(p.centroid.y,5),round(p.centroid.x,5))
        S=pyogrio.read_dataframe(g,layer=L["SUB"],columns=["COD_ID","NOME"]); sb={str(a):(round(p.centroid.y,5),round(p.centroid.x,5),str(n)) for a,n,p in zip(S.COD_ID,S.NOME,S.geometry) if p is not None and not p.is_empty}
        for x in d.to_dict("records"):
            p=xy.get(str(x.get("PN_CON"))); s=sb.get(str(x.get("SUB"))); R.append([x["ceg"],x["k"],p,s,x.get("POT_INST"),str(x.get("MUN")),tit.split("_20")[0]])
    except Exception as e: traceback.print_exc(); falhou.append(tit)
os.makedirs("saida",exist_ok=True); json.dump([R,falhou],open(f"saida/ug-{os.environ['N']}.json","w"),ensure_ascii=False)
