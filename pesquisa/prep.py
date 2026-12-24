import pandas as pd,numpy as np
from scipy.stats import norm
b=pd.read_parquet('/tmp/d3/base.parquet'); w=pd.read_parquet('/tmp/d3/clima.parquet').rename(columns=dict(time='h',temperature_2m='temp',relative_humidity_2m='ur',precipitation='chuva',wind_gusts_10m='raj',wind_direction_10m='dir',weather_code='cod',surface_pressure='pr',soil_moisture_0_to_7cm='solo',lifted_index='li'))
w['h']=pd.to_datetime(w.h); w=w.drop_duplicates(['cla','clo','h']).sort_values(['cla','clo','h']).reset_index(drop=True)
g=w.groupby(['cla','clo'],sort=False)
R=lambda k,n,f: getattr(g[k].rolling(n,min_periods=1),f)().reset_index(level=[0,1],drop=True)
w['tr']=(w.cod>=95).astype('float32'); w['frag']=norm.cdf(np.log(np.maximum(w.raj,1)/90)/.30).astype('float32')
for n in(3,6,12,24): w[f'raj{n}']=R('raj',n,'max')
for n in(3,6,24,72): w[f'ch{n}']=R('chuva',n,'sum')
w['cape6']=R('cape',6,'max'); w['tr6']=R('tr',6,'sum'); w['tr24']=R('tr',24,'sum'); w['tmx']=R('temp',24,'max'); w['li6']=R('li',6,'min')
w['dp3']=w.pr-g.pr.shift(3); w['dp24']=w.pr-g.pr.shift(24)
for k,t in(('frag',6),('frag',24),('tr',6)): # estoque: entra falha, sai com o religamento
    a=np.exp(-1/t); w[f'{k}e{t}']=g[k].transform(lambda s,a=a: s.ewm(alpha=1-a,adjust=False).mean()/(1-a)).astype('float32')
r=np.deg2rad(w.dir); w['ds']=np.sin(r); w['dc']=np.cos(r); w['hr']=w.h.dt.hour; w['mes']=w.h.dt.month; w['fds']=(w.h.dt.dayofweek>=5).astype(int)
t=b.groupby(['cla','clo']).t.first().reset_index(); d=w[(w.h>='2026-01-01')&(w.h<'2026-11-01')].merge(t,on=['cla','clo']).merge(b[['cla','clo','h','fora','novos']],on=['cla','clo','h'],how='left').fillna({'fora':0,'novos':0})
d['y']=d.fora/d.t; d['yn']=d.novos/d.t
for k in d.columns:
    if d[k].dtype=='float64': d[k]=d[k].astype('float32')
d.to_parquet('/tmp/d.parquet'); print(d.shape, d.isna().mean()[lambda x:x>0]); print((1e4*d.y).describe(percentiles=[.5,.9,.99,.999]))
