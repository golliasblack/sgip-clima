from modelos import *
P=np.load('/tmp/pred2.npz')['c']; d['p']=P; d['r']=(Y/U); d['q']=P/U; C=15.
esp=d.t*d.u; obs=(d.fora+C)/(esp*d.q+C); g=d.groupby(['cla','clo'],sort=False); d['ob']=np.clip(obs,.04,25); G=d.groupby(['cla','clo'],sort=False)
print('horizonte: peso ótimo (validação) e ganho no teste; só clima x clima+medição'); ws=[]
D=lambda y,q,w,uu:1-np.sum(w*2*(np.where(y>0,y*np.log(np.maximum(y,1e-12)/q),0)-(y-q)))/np.sum(w*2*(np.where(y>0,y*np.log(np.maximum(y,1e-12)/uu),0)-(y-uu)))
V=va.values
for h in(1,2,3,4,6,8,12,18,24,36,48):
    o=G.ob.shift(h).values; ok=~np.isnan(o); best=max((D(Y[V&ok],(P*o**w)[V&ok]*np.sum((W*Y)[V&ok])/np.sum((W*P*o**w)[V&ok]),W[V&ok],U[V&ok]),w) for w in np.arange(0,1.01,.05)); w=best[1]; k=T&ok; per=G.r.shift(h).values
    pp=np.maximum(1e-7,(P*o**w)[k]); y,uu=Y[k],U[k]; ev=y>=3*uu; ws.append((h,round(w,2))); print(f"{h:3d} h  peso {w:.2f}  clima {100*D(y,P[k],W[k],uu):.1f}%  com medição {100*D(y,pp,W[k],uu):.1f}%  AUC {roc_auc_score(ev,pp/uu):.3f}  MAE {1e4*np.average(abs(y-pp),weights=W[k]):.2f} (média {1e4*np.average(abs(y-uu),weights=W[k]):.2f})")
H=np.array(ws); print(np.round(np.interp(range(49),H[:,0],H[:,1]),2).tolist())
q=d.q.values[T]; y=d.r.values[T]/np.maximum(q,1e-6); print('faixas 10-90 por classe'); 
for a,b in((0,.7),(.7,1),(1,1.5),(1.5,3),(3,99)): k=(q>=a)&(q<b); print(a,k.sum(),np.quantile(y[k],[.1,.5,.9]).round(2),'média',(np.sum(d.y.values[T][k])/np.sum((d.q*d.u).values[T][k])).round(2))
z=(d.yn/d.groupby(['cla','clo']).yn.transform('mean')).values; b=pd.qcut(d.q[T],25,duplicates='drop'); t=pd.DataFrame(dict(b=b,q=d.q[T],z=z[T])).groupby('b').mean(); print('expoente novas interrupções',np.polyfit(np.log(t.q),np.log(t.z),1))
