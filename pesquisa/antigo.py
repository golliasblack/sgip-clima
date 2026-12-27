"""Séries climáticas mais antigas do Brasil: GHCN diário (NOAA, com dados do INMET e antecessores)."""
import subprocess, io, os, pandas as pd, gzip
os.makedirs('s',exist_ok=True); B='https://www.ncei.noaa.gov/pub/data/ghcn/daily/'
def g(x):
    r=subprocess.run(['curl','-sSfL','--retry','6','--retry-all-errors','-m','900',x],capture_output=True); print(x,r.returncode,len(r.stdout),flush=True); return r.stdout if r.returncode==0 else b''
i=g(B+'ghcnd-inventory.txt').decode(); I=pd.DataFrame([(l[:11],float(l[12:20]),float(l[21:30]),l[31:35],int(l[36:40]),int(l[41:45])) for l in i.splitlines() if l[:2]=='BR'],columns=['id','la','lo','e','de','ate']); st=g(B+'ghcnd-stations.txt').decode(); N={l[:11]:l[41:71].strip() for l in st.splitlines() if l[:2]=='BR'}; I['nome']=I.id.map(N); print(len(I.id.unique()),'estações'); I.to_csv('s/ghcn.csv',index=False)
for e in('PRCP','TMAX','TMIN'): print(e); print(I[I.e==e].sort_values('de').head(12).to_string())
k=pd.concat([I[I.e=='TMAX'].sort_values('de').head(60),I[(I.e=='TMAX')&(I.ate-I.de>=50)],I[I.e=='PRCP'].sort_values('de').head(25)]).id.unique(); R=[]
for x in k[:180]:
    b=g(f'https://www.ncei.noaa.gov/pub/data/ghcn/daily/by_station/{x}.csv.gz')
    if b: d=pd.read_csv(io.BytesIO(gzip.decompress(b)),header=None,usecols=[0,1,2,3,5],names=['id','d','e','v','m','q','s','t'],low_memory=False); d=d[d.q.isna()&d.e.isin(['PRCP','TMAX','TMIN'])]; d['y']=d.d//10000; R.append(d.groupby(['id','e','y']).agg(n=('v','size'),m=('v','mean'),x=('v','max'),mn=('v','min'),q35=('v',lambda z:(z>=350).sum()),r50=('v',lambda z:(z>=500).sum())).reset_index())
r=pd.concat(R); r['nome']=r.id.map(N); r.to_csv('s/antigo.csv',index=False); print(r.y.min(),len(r))
