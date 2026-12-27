"""Focos de queimada do INPE desde o início da série, a até 2 e 5 km das linhas do ONS, por dia e célula."""
import subprocess, re, io, os, zipfile, json, numpy as np, pandas as pd
from scipy.spatial import cKDTree
os.makedirs('s',exist_ok=True); B='https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/'
def g(x):
    r=subprocess.run(['curl','-sSfL','--retry','6','--retry-all-errors','-m','600',x],capture_output=True); return r.stdout if r.returncode==0 else b''
L=json.loads(g('https://raw.githubusercontent.com/golliasblack/sgip-clima/dados/rede.json'))['linhas']; P=[];I=[]
for i,l in enumerate(L):
    q=np.array(l.get('g') or [[l['lat1'],l['lon1']],[l['lat2'],l['lon2']]],float)
    for a,b in zip(q[:-1],q[1:]):
        n=max(1,int(np.hypot(*(b-a))/.008)); s=np.linspace(0,1,n+1)[:,None]; P.append(a+(b-a)*s); I+=[i]*(n+1)
P=np.concatenate(P); I=np.array(I); K=cKDTree(P); print('pontos',len(P))
lk=lambda u:[u+x for x in re.findall(r'href="([^"?/]+\.(?:zip|csv))"',g(u).decode('utf8','replace'))]
A=lk(B+'anual/Brasil_sat_ref/'); T=lk(B+'anual/Brasil_todos_sats/'); M=lk(B+'mensal/Brasil/'); print(len(A),A[:2],A[-2:]); print(len(T),T[-3:]); print(len(M)); H=[]; R=[]
def ler(x):
    b=g(x)
    if x.endswith('.zip'): z=zipfile.ZipFile(io.BytesIO(b)); b=z.read(z.namelist()[0])
    d=pd.read_csv(io.BytesIO(b),low_memory=False); d.columns=[c.lower() for c in d.columns]; la=next(c for c in d if c in('lat','latitude')); lo=next(c for c in d if c in('lon','longitude')); dt=next(c for c in d if c.startswith('data')); e=next((c for c in d if c.startswith('estado')),None); s=next((c for c in d if c.startswith('satelite')),None); f=next((c for c in d if c=='frp'),None)
    return pd.DataFrame(dict(la=d[la],lo=d[lo],q=pd.to_datetime(d[dt],errors='coerce'),uf=d[e] if e else '',sat=d[s] if s else '',frp=d[f] if f else np.nan)).dropna(subset=['q'])
for x in A:
    try: d=ler(x)
    except Exception as e: print(x,repr(e)[:100]); continue
    v,_=K.query(d[['la','lo']].values); d['p']=v<.018; H.append([os.path.basename(x),len(d),int(d.p.sum()),str(d.q.min()),str(d.q.max())]); print(H[-1],flush=True)
pd.DataFrame(H,columns=['arq','focos','ate2km','de','ate']).to_csv('s/fogo_serie.csv',index=False)
for x in [t for t in T if re.search('20(1[7-9]|2[0-9])',os.path.basename(t))]+M:
    try: d=ler(x)
    except Exception as e: print(x,repr(e)[:100]); continue
    v,j=K.query(d[['la','lo']].values); d['l']=I[j]; d['v']=v*111; d['h']=(d.q-pd.Timedelta(hours=3)).dt.floor('h'); d['cla']=np.floor(d.la+.5).astype(int); d['clo']=np.floor(d.lo+.5).astype(int)
    R.append(d.groupby(['cla','clo','uf','h']).agg(n=('v','size'),n2=('v',lambda x:(x<2).sum()),n5=('v',lambda x:(x<5).sum()),f2=('frp',lambda x:x[d.loc[x.index,'v']<2].clip(lower=0).sum())).reset_index()); print(os.path.basename(x),len(d),int((d.v<2).sum()),flush=True)
r=pd.concat(R).groupby(['cla','clo','uf','h']).max().reset_index(); r.to_parquet('s/fogo_hora.parquet',compression='zstd'); print(len(r),r.h.min(),r.h.max())
