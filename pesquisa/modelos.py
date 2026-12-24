import pandas as pd,numpy as np,lightgbm as lgb,time,json,warnings; warnings.filterwarnings('ignore')
from sklearn.metrics import roc_auc_score,average_precision_score
d=pd.read_parquet('/tmp/d.parquet'); tr=d.h<'2026-07-01'; va=(d.h>='2026-07-01')&(d.h<'2026-09-01'); te=d.h>='2026-09-01'
u=d[d.h<'2026-09-01'].groupby(['cla','clo']).y.mean().rename('u'); d=d.join(u,on=['cla','clo']); d['lu']=np.log(d.u).astype('float32'); d['wt']=np.minimum(d.t,1.5e6)/2e5
Y=d.y.values.astype(float); U=d.u.values.astype(float); W=d.wt.values.astype(float); T=te.values
def nota(nome,p):
    y,q,w,uu=Y[T],np.maximum(p[T],1e-7),W[T],U[T]; dev=lambda q:np.sum(w*2*(np.where(y>0,y*np.log(np.maximum(y,1e-12)/q),0)-(y-q))); s=1-dev(q)/dev(uu); ev=y>=3*uu; ev6=y>=6*uu; r=q/uu; o=np.argsort(-r); cw=(w*y)[o].cumsum(); k=np.searchsorted(w[o].cumsum(),.05*w.sum())
    al=r>=np.sort(r)[-int(ev.sum())]; csi=(al&ev).sum()/((al|ev).sum())
    print(f"{nome:34s} ganho {100*s:6.1f}%  MAE {1e4*np.average(abs(y-q),weights=w):6.2f}  AUC3x {roc_auc_score(ev,r):.3f}  AP3x {average_precision_score(ev,r):.3f}  AP6x {average_precision_score(ev6,r):.3f}  CSI {csi:.3f}  nas 5% piores horas {100*cw[k]/cw[-1]:.1f}%",flush=True); return s
print('eventos 3x no teste',(Y[T]>=3*U[T]).mean(),'média teste',1e4*np.average(Y[T],weights=W[T]))
nota('Média do Brasil (só 10,6)',np.full(len(d),1.06e-3)); nota('Média local',U)
g=d.groupby(['cla','clo'],sort=False); f0=.9*np.maximum(0,(d.raj-40)/25)+.4*np.minimum(3,d.chuva/10)+.25*np.minimum(3,d.cape/1500)+.9*d.tr+.15*np.maximum(0,(d.temp-33)/5); f=.5*f0+.3*f0.groupby([d.cla,d.clo]).shift(1).fillna(0)+.2*f0.groupby([d.cla,d.clo]).shift(2).fillna(0)
nota('Modelo no ar hoje',1.06e-3*np.exp(f.values.astype(float))); nota('Modelo no ar + média local',U*np.exp(f.values.astype(float))*1)
FT=['raj','raj3','raj6','raj12','raj24','chuva','ch3','ch6','ch24','ch72','cape','cape6','tr','tr6','tr24','tmx','temp','ur','li','li6','pr','dp3','dp24','solo','frag','frage6','frage24','tre6','ds','dc','hr','mes','cla','clo','lu']
if __name__=='__main__':
    trv,vav=tr.values,va.values; res={}
    def L(ob,**k):
        P=dict(objective=ob,learning_rate=.05,num_leaves=47,min_data_in_leaf=400,feature_fraction=.6,bagging_fraction=.7,bagging_freq=1,lambda_l2=5,verbose=-1,num_threads=2,seed=1,**k)
        r=Y/U; a=lgb.Dataset(d[FT][tr],r[trv],weight=(W*U)[trv]*1e3); v=lgb.Dataset(d[FT][va],r[vav],weight=(W*U)[vav]*1e3,reference=a)
        t=time.time(); m=lgb.train(P,a,600,[v],callbacks=[lgb.early_stopping(50,verbose=False)]); p=m.predict(d[FT],num_threads=2)*U; p*=np.sum((W*Y)[vav])/np.sum((W*p)[vav]); return m,p,time.time()-t
    # Poisson linear bayesiano (família do modelo no ar), treinado nos dados reais
    from sklearn.linear_model import PoissonRegressor; from sklearn.preprocessing import StandardScaler
    X=np.column_stack([np.maximum(0,(d.raj3-35)/25),np.maximum(0,(d.raj3-60)/25),np.log1p(d.ch3),np.log1p(d.ch24),np.minimum(3,d.cape6/1500),d.tr6/6,np.maximum(0,(d.tmx-32)/5),d.frage6,d.frage24,d.tre6,d.solo.fillna(.3),np.sin(d.hr*np.pi/12),np.cos(d.hr*np.pi/12)]).astype('float32'); sc=StandardScaler().fit(X[trv]); X=sc.transform(X)
    m=PoissonRegressor(alpha=1e-3,max_iter=200).fit(X[trv],(Y/U)[trv],sample_weight=(W*U)[trv]); pg=m.predict(X)*U; res['glm']=pg; nota('Poisson linear + física',pg)
    for nome,ob,k in(('LightGBM Poisson','poisson',{}),('LightGBM Tweedie 1.5','tweedie',dict(tweedie_variance_power=1.5))):
        m,p,s=L(ob,**k); res[nome]=p; nota(f'{nome} ({m.num_trees()} árv, {s:.0f}s)',p); m.save_model(f'/tmp/{ob}.txt')
        if ob=='poisson': print(pd.Series(m.feature_importance('gain'),FT).sort_values(ascending=False).head(14).pipe(lambda x:(100*x/m.feature_importance('gain').sum()).round(1)).to_dict())
    nota('Conjunto (3 modelos)',np.exp(.25*np.log(res['glm'])+.4*np.log(res['LightGBM Poisson'])+.35*np.log(res['LightGBM Tweedie 1.5'])))
    np.savez_compressed('/tmp/pred.npz',**{k.replace(' ','_'):v for k,v in res.items()})
