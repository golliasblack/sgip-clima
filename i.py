import zipfile,gzip,io,pandas as pd,numpy as np,os,re
z=zipfile.ZipFile('z.zip'); os.makedirs('s',exist_ok=True); mf=pd.read_csv(z.open(next(n for n in z.namelist() if n.endswith('manifest/manifest.csv')))); mf['arq']=mf.file.str.split(r'[\\/]').str[-1]; mf=mf.drop_duplicates('arq').set_index('arq'); N={n.rsplit('/',1)[-1]:n for n in z.namelist() if n.endswith('.csv.gz')}; W=[];S=[]; print(len(N),len(mf))
for j,(a,n) in enumerate(N.items()):
    try:
        d=pd.read_csv(io.BytesIO(gzip.decompress(z.read(n))),low_memory=False)
        if j==0: print(d.columns.tolist()); print(d.dropna(thresh=6).head(3).T.to_string())
        L={c:re.sub('[^a-z0-9]','',c.lower()) for c in d.columns}; f=lambda *k:next((c for q in k for c,v in L.items() if re.search(q,v)),None)
        ct=f('^datetime','^timestamp','^time','data'); C=dict(ch=f('^prec','precip'),t=f('^tempbulb','^tempair','^tempdry','^temp(?!.*(max|min|dew))','^temp'),tx=f('tempmax','temp.*max'),ur=f('humidity(?!.*(max|min))','^rh','umid'),raj=f('gust','rajada'),ven=f('windspeed','ventovel'),pr=f('pressure(?!.*(max|min))'))
        if j==0: print(ct,C)
        o=pd.DataFrame({k:pd.to_numeric(d[c],errors='coerce') if c else np.nan for k,c in C.items()}); o['h']=pd.to_datetime(d[ct],errors='coerce',utc=True).dt.tz_localize(None)-pd.Timedelta(hours=3); r=mf.loc[a]; o=o.dropna(subset=['h'])
        o['tx']=o.tx.fillna(o.t); o['raj']*=3.6; o.loc[(o.raj>200)|(o.raj<0),'raj']=np.nan; o.loc[(o.tx>46)|(o.tx<-12),'tx']=np.nan; o.loc[(o.t>46)|(o.t<-12),'t']=np.nan; o.loc[(o.ch>150)|(o.ch<0),'ch']=np.nan
        g=o.groupby(o.h.dt.year); s=pd.DataFrame(dict(n=g.t.count(),nr=g.raj.count(),txmax=g.tx.max(),rajmax=g.raj.max(),h60=g.raj.agg(lambda x:(x>=60).sum()),h35=g.tx.agg(lambda x:(x>=35).sum()),chmax=g.ch.max(),h20=g.ch.agg(lambda x:(x>=20).sum()),tm=g.t.mean())); s['cod']=r.STATION_CODE; s['uf']=r.uf; s['la']=r.LAT; s['lo']=r.LON; S.append(s.reset_index())
        q=o[o.h>='2007-01-01'].copy(); q['uf']=r.uf; q['cla']=int(np.floor(r.LAT+.5)); q['clo']=int(np.floor(r.LON+.5)); W.append(q.astype({k:'float32' for k in C}))
    except Exception as e: print(a,repr(e)[:120])
pd.concat(S).to_csv('s/estacoes.csv',index=False); w=pd.concat(W); del W; print(len(w),w.describe().round(1).to_string())
w['x10']=(w.ch>=10).astype('float32'); w['r50']=(w.raj>=50).astype('float32'); w['r70']=(w.raj>=70).astype('float32'); w['t33']=np.maximum(0,(w.tx-33)/5).astype('float32'); w['r40']=np.maximum(0,(w.raj-40)/25).astype('float32'); w['c10']=np.minimum(3,w.ch/10).astype('float32')
b=w.groupby(['uf','h'])[['ch','x10','r50','r70','t33','r40','c10','raj','t','tx','ur']].mean(); b['n']=w.groupby(['uf','h']).size(); b.astype('float32').reset_index().to_parquet('s/inmetuf.parquet',compression='zstd'); print(b.shape)
w=w[w.h>='2017-01-01']; a=w.groupby(['cla','clo','h']).agg(ch=('ch','mean'),t=('t','mean'),tx=('tx','max'),ur=('ur','mean'),raj=('raj','max'),n=('t','count')).reset_index()
for y,g in a.groupby(a.h.dt.year): g.to_parquet(f's/inmetcel_{y}.parquet',compression='zstd')
print(os.listdir('s'))
