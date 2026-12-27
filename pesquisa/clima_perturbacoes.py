import pandas as pd,numpy as np
from sklearn.linear_model import PoissonRegressor
b=pd.read_parquet('/home/claude/im/inmetuf.parquet'); b['h']=pd.to_datetime(b.h); p=pd.read_csv('/home/claude/hd/perturbacoes.csv',sep=';'); p['h']=pd.to_datetime(p.din_interrupcaocarga).dt.floor('h')
Y=p.groupby(['id_estado','h']).agg(y=('cod_perturbacao','nunique'),mw=('val_cargainterrompida_mw','sum')).reset_index().rename(columns={'id_estado':'uf'}); b=b[b.n>=1].merge(Y,on=['uf','h'],how='left'); b['y']=b.y.fillna(0); b['ano']=b.h.dt.year; b['mes']=b.h.dt.month; b['hr']=b.h.dt.hour
# falhas às vezes aparecem na hora seguinte: usa o pior de duas horas
b=b.sort_values(['uf','h']); g=b.groupby('uf')
for k in('r40','c10','t33','r50','x10','r70'): b[k]=np.maximum(b[k].fillna(0),g[k].shift(1).fillna(0))
print('horas-estado',len(b),'perturbações',b.y.sum(),b.h.min(),b.h.max()); e=b.groupby(['uf','ano']).y.transform('mean')*(b.groupby(['mes','hr']).y.transform('mean')/b.y.mean()); b['e']=e; e1=b.groupby(['uf','ano']).y.transform('mean'); b['e1']=e1
def tab(c,cut): q=pd.cut(b[c],cut); print(b.groupby(q).agg(h=('y','size'),y=('y','sum'),e=('e','sum'),e1=('e1','sum')).assign(razao=lambda t:(t.y/t.e).round(2),bruta=lambda t:(t.y/t.e1).round(2))[['h','y','razao','bruta']].to_string())
print('fração das estações com rajada >=50'); tab('r50',[-1,0,.05,.1,.2,.4,1]); print('fração com chuva >=10 mm/h'); tab('x10',[-1,0,.05,.1,.2,1]); 
b['tc']=b.groupby('uf').tx.transform(lambda x:x.rank(pct=True)); print('calor: temperatura média do estado (percentil)'); tab('tc',[0,.5,.8,.95,.99,.999,1])
q=b[(b.r50==0)&(b.x10==0)]; q=q.assign(c=pd.cut(q.tx,[-9,20,25,30,33,35,37,45])); print('só horas sem vento nem chuva forte'); print(q.groupby('c').agg(h=('y','size'),y=('y','sum'),e=('e','sum'),e1=('e1','sum')).assign(r=lambda t:t.y/t.e,bruta=lambda t:t.y/t.e1).round(2).to_string())
X=b[['r40','c10','t33']].values; tr=(b.ano<=2021).values; ok=(b.e1>0).values; m=PoissonRegressor(alpha=1e-6,max_iter=500).fit(X[tr&ok],(b.y/b.e1)[tr&ok],sample_weight=b.e1[tr&ok]); print('beta estado r40,c10,t33',m.coef_.round(2))
d=lambda y,q:2*np.sum(np.where(y>0,y*np.log(np.maximum(y,1e-12)/q),0)-(y-q)); t=(~tr)&ok; y=b.y.values[t]; print('desvio teste 2022-25: ganho %',100*(1-d(y,b.e1.values[t]*m.predict(X[t]))/d(y,b.e1.values[t])),'premissa',100*(1-d(y,(lambda z:z*y.sum()/z.sum())(b.e1.values[t]*np.exp(X[t]@[1.1,.5,.3])))/d(y,b.e1.values[t])))
s=pd.read_csv('/home/claude/im/estacoes.csv'); s=s[s.h.notna()] if 'h' in s else s; c=s.columns[0]; s=s[(s.n>=7000)]; s['q']=pd.cut(s[c],[1999,2005,2010,2015,2020,2025]); print(s.groupby('q')[['n','tm','h35','h60','h20','txmax','rajmax']].mean().round(2).to_string())
L=s.groupby('cod')[c].agg(['min','max','count']); L=L[(L['min']<=2009)&(L['count']>=13)].index; z=s[s.cod.isin(L)]; print('estações fixas',len(L)); print(z.groupby('q')[['tm','h35','h60','h20']].mean().round(2).to_string())
