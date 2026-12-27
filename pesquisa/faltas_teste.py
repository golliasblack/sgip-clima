import pandas as pd,numpy as np,lightgbm as lgb,json,sys,gc
from sklearn.metrics import roc_auc_score
FT=["raj","raj3","raj6","raj12","raj24","chuva","ch3","ch6","ch24","ch72","cape","cape6","tr","tr6","tr24","tmx","temp","ur","li","li6","pr","dp3","dp24","solo","frag","frage6","frage24","tre6","ds","dc","hr","mes"]
d=pd.read_parquet('/tmp/m5.parquet',columns=['cla','clo','h','k','fg2_6','fg2_24']+FT); d['ano']=d.h.dt.year; K=d.k.values.astype(float)
# média da própria célula no ano (só com dados anteriores ao teste em 2026)
def base(corte): 
    x=d[d.h<corte]; u=x.groupby(['cla','clo','ano']).k.mean(); n=u.reset_index().sort_values('ano').groupby(['cla','clo']).k.last(); i=pd.MultiIndex.from_frame(d[['cla','clo','ano']]); U=u.reindex(i).values; f=n.reindex(pd.MultiIndex.from_frame(d[['cla','clo']])).values
    return np.maximum(np.where(np.isnan(U)|((d.ano.values==pd.Timestamp(corte).year)&(pd.Timestamp(corte).month<4)),f,U),.02)
dev=lambda y,q:2*np.sum(np.where(y>0,y*np.log(np.maximum(y,1e-12)/q),0)-(y-q))
def nota(n,q,U,T,TV):
    q=np.maximum(q,1e-6); y=K[T]; z=q[T]; uu=U[T]; a=y.sum(); z=z*a/z.sum(); uu=uu*a/uu.sum(); P=1-np.exp(-z); P0=1-np.exp(-uu); e=y>0; ll=lambda P:-np.mean(np.where(e,np.log(P),np.log(1-P))); o=np.argsort(-z/uu)[:int(.05*len(z))]
    s=100*(1-dev(y,z)/dev(y,uu)); print(f"{n:34s} explica {s:5.1f}%  prob. {100*(1-ll(P)/ll(P0)):5.1f}%  AUC(3x) {roc_auc_score(y>=np.maximum(2,3*uu),z/uu):.3f}  5% piores {100*y[o].sum()/a:.1f}%  viés {(q[T].sum())/a:.2f}",flush=True); return s
def velho(X):
    m=json.load(open('/home/claude/novo/modelo.json')); C=["raj","raj3","raj6","raj12","raj24","chuva","ch3","ch6","ch24","ch72","cape","cape6","tr","tr6","tr24","tmx","temp","ur","li","li6","pr","dp3","dp24","solo","frag","frage6","frage24","tre6","ds","dc","hr","mes","cla","clo","lu"]; A=np.column_stack([X[c].values if c in X else np.zeros(len(X)) for c in C]).astype('float32'); 
    s=np.zeros(len(A)); r=np.arange(len(A))
    for a in m['arvores']:
        if not a['f']: s+=a['v'][0]; continue
        f,c,e,dd,z=(np.array(a[k]) for k in('f','c','e','d','z')); n=np.zeros(len(A),int); 
        while True:
            k=n>=0
            if not k.any(): break
            i=n[k]; v=A[r[k],f[i]]; esq=np.where(np.isnan(v),z[i]>0,v<=c[i]); n[k]=np.where(esq,e[i],dd[i])
        s+=np.array(a['v'])[~n]
    return m['cal']*np.maximum(.02,np.exp(s)-.98)
PP=dict(learning_rate=.05,num_leaves=31,min_data_in_leaf=2000,feature_fraction=.5,bagging_fraction=.6,bagging_freq=1,lambda_l2=20,verbose=-1,num_threads=2,seed=1,max_bin=127)
def treina(F,U,tv,n,obj='poisson',**k):
    r=(K/U)[tv]; w=(U/U.mean())[tv]; P={**PP,'objective':obj,**k}
    if obj=='l2': r=np.log1p(r); w=np.sqrt(w)
    m=lgb.train(P,lgb.Dataset(d.loc[tv,F],r,weight=w,free_raw_data=True),n); gc.collect(); return m
if __name__=='__main__':
    lu=json.load(open('/home/claude/novo/municipios.json')); cid={c[0]:c for c in json.load(open('/home/claude/novo/cidades.json'))}; L={}
    for r in lu['m']:
        c=cid.get(r[0]); 
        if c: k=(int(np.floor(c[3]+.5)),int(np.floor(c[4]+.5))); o=L.setdefault(k,[0,0]); o[0]+=r[1]*r[4]; o[1]+=r[4]
    d['lu']=np.log([ (L[k][0]/L[k][1]/1e6) for k in zip(d.cla,d.clo)]).astype('float32')
    for ini,fim,nome in(('2026-09-01','2026-11-01','set-out/2026 (o modelo no ar já viu estes meses)'),('2025-11-01','2026-01-01','nov-dez/2025 (temporada de temporais; nenhum modelo viu)')):
        T=((d.h>=ini)&(d.h<fim)).values; U=base(ini); print('==',nome,T.sum(),'média',K[T].mean()); X=d[T]; v=np.ones(len(d)); v[T]=velho(X); nota('no ar',U*v,U,T,None)
        for n0,y0 in(('últimos 10 meses',None),('desde 2024','2024-01-01')):
            i0=pd.Timestamp(ini)-pd.DateOffset(months=10) if y0 is None else pd.Timestamp(y0); tv=((d.h>=i0)&(d.h<ini)).values
            m=treina(FT,U,tv,450 if y0 is None else 700); q=m.predict(d.loc[T,FT]); p=np.ones(len(d)); p[T]=q; nota(n0,U*p,U,T,None)
        F2=FT+['fg2_6','fg2_24']; m2=treina(F2,U,tv,700); p2=np.ones(len(d)); p2[T]=m2.predict(d.loc[T,F2]); nota('+ queimadas perto de linha',U*p2,U,T,None)
        m3=treina(FT,U,tv,700,'l2'); p3=np.ones(len(d)); p3[T]=np.maximum(.02,np.expm1(m3.predict(d.loc[T,FT]))); nota('log',U*p3,U,T,None); nota('média Poisson+log',U*np.sqrt(p*p3),U,T,None)
