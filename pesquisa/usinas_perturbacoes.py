import pandas as pd,numpy as np
D='/home/claude/hd/'; p=pd.read_csv(D+'perturbacoes.csv',sep=';'); p['h']=pd.to_datetime(p.din_interrupcaocarga).dt.floor('h'); p=p[p.h>='2015-01-01']; print(p.columns.tolist())
u=pd.read_csv(D+'quedas_usinas.csv'); u['h']=pd.to_datetime(u.h); u['mw']=u.a-u.val_dispsincronizada
print(u.groupby('id_tipousina').mw.describe().round(0).to_string()); print('hora do dia das quedas',u.h.dt.hour.value_counts().sort_index().to_dict())
print(u[u.id_tipousina=='UTN'].tail(12)[['nom_usina','h','mw']].to_string())
rng=pd.date_range('2015-01-01','2026-12-22 23:00',freq='h'); UF=sorted(set(p.id_estado.dropna())); rs=np.random.default_rng(1)
Y={s:pd.Series(0,rng).add(g.groupby('h').cod_perturbacao.nunique(),fill_value=0).reindex(rng).fillna(0).values for s,g in p.groupby('id_estado')}
def razao(x,nome,lags=(-3,-2,-1,0,1,2,3)):
    x=x[(x.h>=rng[5])&(x.h<rng[-5])].drop_duplicates(['id_estado','h']); i=((x.h-rng[0]).dt.total_seconds()/3600).astype(int).values; o=[]
    for L in lags:
        a=sum(Y[s][k+L] for s,k in zip(x.id_estado,i) if s in Y); b=[]
        for w in(-14,-7,7,14): b.append(sum(Y[s][k+L+24*w] for s,k in zip(x.id_estado,i) if s in Y and 0<=k+L+24*w<len(rng)))
        o.append(f'{L:+d}h {int(a)}/{np.mean(b):.1f}')
    print(f'{nome:40s} n={len(x)}',' | '.join(o))
for t in('UHE','UTE','UTN'):
    for m in(100,300,600): 
        x=u[(u.id_tipousina==t)&(u.mw>=m)&(u.h.dt.hour!=0)]
        if len(x)>15: razao(x,f'{t} queda >= {m} MW')
dz=u[u.h.dt.hour!=0].groupby(['id_estado','h']).agg(n=('nom_usina','nunique'),mw=('mw','sum')).reset_index(); razao(dz[dz.n>=2],'2+ usinas no estado na mesma hora'); razao(dz[dz.n>=3],'3+ usinas')
# faltas de alta tensao e externas da ANEEL
a=pd.read_parquet('/tmp/at.parquet'); a['h']=pd.to_datetime(a.h); a=a[a.h>='2018-01-01']; r2=pd.date_range('2018-01-01','2026-10-31 23:00',freq='h')
a['blackout']=(a.n5>0).astype(int); b=a[a.n5>0].groupby(['uf','h']).cla.nunique().rename('c').reset_index(); rng=r2; Y={s:g.set_index('h').c.reindex(r2).fillna(0).values for s,g in b.groupby('uf')}
print('ANEEL: células com desligamento em alta tensão ou externo >=500 clientes')
for t in('UHE','UTE','UTN'): razao(u[(u.id_tipousina==t)&(u.mw>=300)&(u.h.dt.hour!=0)],t+' >=300 MW')
razao(dz[dz.n>=2],'2+ usinas')
d=pd.read_csv(D+'dfd.csv',sep=';'); print(d.tail(4).to_string(),len(d))
