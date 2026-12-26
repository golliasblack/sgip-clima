"""Estações automáticas do INMET: horas por célula de 1 grau (2017 em diante) e extremos anuais por estação (desde 2000)."""
import sys, zipfile, io, subprocess, pandas as pd, numpy as np, re, os, unicodedata
anos=[int(x) for x in sys.argv[1].split(',')]; os.makedirs('s',exist_ok=True); S=[]
ch=lambda s:''.join(x for x in unicodedata.normalize('NFD',s) if not unicodedata.combining(x)).upper()
for y in anos:
    if subprocess.run(['curl','-sSfL','--retry','8','--retry-all-errors','-C','-','-o','z.zip',f'https://portal.inmet.gov.br/uploads/dadoshistoricos/{y}.zip']).returncode: print('falhou',y); continue
    z=zipfile.ZipFile('z.zip'); W=[]
    for n in z.namelist():
        if not n.upper().endswith('.CSV'): continue
        try:
            t=z.read(n).decode('latin1').splitlines(); H=dict((ch(l.split(';')[0]).strip(' :'),l.split(';')[1]) for l in t[:8] if ';' in l); f=lambda k:float(next(v for a,v in H.items() if a.startswith(k)).replace(',','.')); la,lo=f('LATITUDE'),f('LONGITUDE'); cod=next(v for a,v in H.items() if a.startswith('CODIGO')); uf=next(v for a,v in H.items() if a=='UF')
            d=pd.read_csv(io.StringIO('\n'.join(t[8:])),sep=';',decimal=',',na_values=['-9999','-9999.0'],low_memory=False); N=[ch(c) for c in d.columns]; g=lambda *k:pd.to_numeric(d.iloc[:,next(i for i,c in enumerate(N) if all(x in c for x in k))],errors='coerce')
            hh=d.iloc[:,1].astype(str).str.replace(r'\D','',regex=True).str[:4].str.zfill(4); q=pd.to_datetime(d.iloc[:,0].astype(str).str.replace('/','-')+' '+hh.str[:2]+':00',errors='coerce')-pd.Timedelta(hours=3)
            o=pd.DataFrame(dict(h=q,ch=g('PRECIPITA'),pr=g('PRESSAO','NIVEL'),t=g('BULBO SECO'),tx=g('TEMPERATURA MAX'),ur=g('UMIDADE RELATIVA'),dir=g('DIRECAO'),raj=g('RAJADA')*3.6,ven=g('VELOCIDADE')*3.6)).dropna(subset=['h']); o.loc[(o.raj>220),'raj']=np.nan; o.loc[(o.t>47)|(o.t<-12),'t']=np.nan; o.loc[(o.tx>47)|(o.tx<-12),'tx']=np.nan; o.loc[o.ch>150,'ch']=np.nan
            S.append([y,cod,uf,la,lo,int(o.t.notna().sum()),o.tx.max(),o.tx.quantile(.999),o.raj.max(),o.raj.quantile(.999),o.ch.sum(),o.ch.max(),int((o.raj>=60).sum()),int((o.tx>=35).sum())]); 
            if y>=2017: o['cla']=int(np.floor(la+.5)); o['clo']=int(np.floor(lo+.5)); o['uf']=uf; W.append(o)
        except Exception as e: print(n,repr(e)[:90])
    if W:
        w=pd.concat(W); a=w.groupby(['cla','clo','h']).agg(ch=('ch','mean'),chx=('ch','max'),pr=('pr','mean'),t=('t','mean'),tx=('tx','max'),ur=('ur','mean'),raj=('raj','max'),rajm=('raj','mean'),ven=('ven','mean'),n=('t','count')).reset_index().astype({k:'float32' for k in('ch','chx','pr','t','tx','ur','raj','rajm','ven')}); a.to_parquet(f's/inmet_{y}.parquet',compression='zstd'); print(y,len(a),a.raj.describe().round(1).to_dict(),flush=True)
        b=w.groupby(['uf','h']).agg(ch=('ch','mean'),ch10=('ch',lambda x:(x>=10).mean()),raj=('raj','mean'),rajx=('raj','max'),r50=('raj',lambda x:(x>=50).mean()),t=('t','mean'),tx=('tx','max'),t35=('tx',lambda x:(x>=35).mean()),ur=('ur','mean'),n=('t','count')).reset_index(); b.to_parquet(f's/inmetuf_{y}.parquet')
    os.remove('z.zip')
pd.DataFrame(S,columns='ano cod uf la lo n txmax tx999 rajmax raj999 chano chmax h60 h35'.split()).to_csv(f's/estacoes_{anos[0]}.csv',index=False)
