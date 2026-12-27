import pandas as pd,numpy as np,glob
from scipy.stats import norm
W=[pd.read_parquet(f) for f in sorted(glob.glob('/home/claude/c5/clima_*.parquet'))]+[pd.read_parquet('/tmp/d5r/clima.parquet')]; cel=W[0][['cla','clo']].drop_duplicates()
w=pd.concat(W).merge(cel,on=['cla','clo']).rename(columns=dict(time='h',temperature_2m='temp',relative_humidity_2m='ur',precipitation='chuva',wind_gusts_10m='raj',wind_direction_10m='dir',weather_code='cod',surface_pressure='pr',soil_moisture_0_to_7cm='solo',lifted_index='li')); del W
w['h']=pd.to_datetime(w.h); w=w.drop_duplicates(['cla','clo','h'],keep='last').sort_values(['cla','clo','h']).reset_index(drop=True); g=w.groupby(['cla','clo'],sort=False)
R=lambda k,n,f: getattr(g[k].rolling(n,min_periods=1),f)().reset_index(level=[0,1],drop=True).astype('float32')
w['tr']=(w.cod>=95).astype('float32'); w['frag']=norm.cdf(np.log(np.maximum(w.raj,1)/90)/.30).astype('float32')
for n in(3,6,12,24): w[f'raj{n}']=R('raj',n,'max')
for n in(3,6,24,72): w[f'ch{n}']=R('chuva',n,'sum')
w['cape6']=R('cape',6,'max'); w['tr6']=R('tr',6,'sum'); w['tr24']=R('tr',24,'sum'); w['tmx']=R('temp',24,'max'); w['li6']=R('li',6,'min'); w['dp3']=w.pr-g.pr.shift(3); w['dp24']=w.pr-g.pr.shift(24)
for k,t in(('frag',6),('frag',24),('tr',6)): a=np.exp(-1/t); w[f'{k}e{t}']=g[k].transform(lambda s,a=a: s.ewm(alpha=1-a,adjust=False).mean()/(1-a)).astype('float32')
r=np.deg2rad(w.dir); w['ds']=np.sin(r).astype('float32'); w['dc']=np.cos(r).astype('float32'); w['hr']=w.h.dt.hour.astype('int8'); w['mes']=w.h.dt.month.astype('int8')
m=pd.read_parquet('/tmp/mt.parquet'); m['h']=pd.to_datetime(m.h); m=m[~m.g.isin(['manut','cliente','ext'])].groupby(['cla','clo','h']).n1.sum().rename('k').reset_index(); w=w.merge(m,on=['cla','clo','h'],how='left'); w['k']=w.k.fillna(0).astype('float32')
v=w.groupby(['cla','clo']).h.diff()>pd.Timedelta(hours=1); w['blc']=v.groupby([w.cla,w.clo]).cumsum(); w['pos']=w.groupby(['cla','clo','blc']).cumcount(); w=w[(w.pos>=48)|(w.h<w.h.min()+pd.Timedelta(hours=1))].drop(columns=['blc','pos']).reset_index(drop=True)
a=pd.read_parquet('/tmp/at.parquet'); a['h']=pd.to_datetime(a.h); a=a[(a.n5>0)&~a.g.isin(['manut','cliente'])].groupby(['cla','clo','h']).g.nunique().rename('at').reset_index(); w=w.merge(a,on=['cla','clo','h'],how='left'); w['at']=w['at'].fillna(0).astype('float32')
f=pd.read_parquet('/home/claude/hd3/fogo_hora.parquet'); f['h']=pd.to_datetime(f.h); f=f.groupby(['cla','clo','h'])[['n','n2']].sum().rename(columns=dict(n='fg',n2='fg2')).reset_index(); w=w.merge(f,on=['cla','clo','h'],how='left'); w[['fg','fg2']]=w[['fg','fg2']].fillna(0).astype('float32'); g=w.groupby(['cla','clo'],sort=False); w['fg2_6']=R('fg2',6,'sum'); w['fg2_24']=R('fg2',24,'sum')
w=w[(w.h<'2026-11-01')]; w.to_parquet('/tmp/m5.parquet'); print(w.shape,w.isna().mean()[lambda x:x>0].round(3).to_dict()); print(w.groupby(w.h.dt.year).agg(k=('k','mean'),at=('at','sum'),raj=('raj','mean'),cape=('cape','mean'),tr=('tr','mean'),chuva=('chuva','mean'),li=('li','mean')).round(3).to_string())
