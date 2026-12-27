import pandas as pd,numpy as np
from scipy.optimize import minimize
d=pd.read_parquet('/tmp/m5.parquet',columns=['cla','clo','h','raj','chuva','cape','cod','temp','at','fg2_24','li','hr','mes']); d['ano']=d.h.dt.year; g=d.groupby(['cla','clo'],sort=False)
F=pd.DataFrame(dict(raj=np.maximum(0,(d.raj-40)/25),ch=np.minimum(3,d.chuva/10),cape=np.minimum(3,d.cape/1500),tr=(d.cod>=95)*1.,cal=np.maximum(0,(d.temp-33)/5),fogo=np.minimum(3,np.log1p(d.fg2_24/10)))); X0=F.values
# falta registrada pode cair na hora seguinte: média da hora e da anterior
Xl=np.column_stack([np.maximum(F[c],F[c].groupby([d.cla,d.clo]).shift(1).fillna(0)) for c in F]).astype(float); X0=Xl
y=np.minimum(d['at'].values,1).astype(float); u=(d.groupby(['cla','clo']).at.transform('sum') if 0 else d.groupby(['cla','clo'])['at'].transform('mean')).values; ok=u>0; X=X0[ok]; y=y[ok]; u=u[ok]; h=d.h[ok]; print('eventos',y.sum(),'horas',len(y))
B0=np.array([1.1,.5,.3,1.6,.3,0]); PR=np.array([.6,.6,.3,.6,.6,.6]); m0=np.array([1.,.5,.3,.6,.3,.3])
def fit(s,pr=1.):
    f=lambda t:(lambda q:np.sum(u[s]*q-y[s]*np.log(q))+pr*np.sum(((t[1:]-m0)/PR)**2)/2)(np.exp(np.clip(t[0]+X[s]@t[1:],-6,6))); return minimize(f,np.r_[0,m0],method='L-BFGS-B',bounds=[(-3,3)]+[(0,4)]*6).x
dev=lambda y,q:2*np.sum(np.where(y>0,y*np.log(np.maximum(y,1e-12)/q),0)-(y-q))
P=[]; 
for a,b in(('2024-03-01','2024-12-31'),('2025-03-01','2025-12-31'),('2026-01-01','2026-05-31'),('2026-06-01','2026-10-31')):
    te=((h>=a)&(h<=b+' 23:00')).values; t=fit(~te); q=u*np.exp(np.clip(X@t[1:],-6,6)); q0=u*np.exp(np.clip(X@B0,-4,6)); z=lambda q:100*(1-dev(y[te],q[te]*y[te].sum()/q[te].sum())/dev(y[te],u[te]*y[te].sum()/u[te].sum())); o=lambda q:100*y[te][np.argsort(-(q/u)[te])[:int(.05*te.sum())]].sum()/y[te].sum(); print(a,int(y[te].sum()),'premissa %.1f%% top5 %.0f | medido %.1f%% top5 %.0f'%(z(q0),o(q0),z(q),o(q)),t.round(2))
t=fit(np.ones(len(y),bool)); print('final',dict(zip(['b0']+list(F),t.round(2)))); rs=np.random.default_rng(1); w=h.dt.strftime('%Y-%W').values; U=np.unique(w); ix={k:np.flatnonzero(w==k) for k in U}; B=np.array([fit(np.concatenate([ix[k] for k in rs.choice(U,len(U))])) for _ in range(12)]); print('desvio',B.std(0).round(2))
