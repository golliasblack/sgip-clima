from modelos import *
from sklearn.neural_network import MLPRegressor; from sklearn.preprocessing import StandardScaler; from sklearn.linear_model import Ridge
trv,vav=tr.values,va.values; r=Y/U; S={}
def cal(p): return p*np.sum((W*Y)[vav])/np.sum((W*p)[vav])
def tre(nome,F,seed=1,obj='poisson',lr=.03,leaves=31,md=800,l2=20,**k):
    P=dict(objective=obj,learning_rate=lr,num_leaves=leaves,min_data_in_leaf=md,feature_fraction=.5,bagging_fraction=.6,bagging_freq=1,lambda_l2=l2,verbose=-1,num_threads=2,seed=seed,**k)
    a=lgb.Dataset(d[F][tr],r[trv],weight=(W*U)[trv]*1e3); v=lgb.Dataset(d[F][va],r[vav],weight=(W*U)[vav]*1e3,reference=a); m=lgb.train(P,a,900,[v],callbacks=[lgb.early_stopping(80,verbose=False)]); p=cal(m.predict(d[F])*U); nota(f'{nome} ({m.num_trees()})',p); return m,p
SL=[f for f in FT if f not in('cla','clo','mes')]
m1,S['a']=tre('Poisson suave',FT); m2,S['b']=tre('Poisson sem lat/lon/mês',SL); 
ml,pl=None,None
# alvo em log: menos sensível a eventos gigantes
c=1.0; a=lgb.Dataset(d[SL][tr],np.log(r[trv]+c),weight=np.sqrt(W*U)[trv]); v=lgb.Dataset(d[SL][va],np.log(r[vav]+c),weight=np.sqrt(W*U)[vav],reference=a); m3=lgb.train(dict(objective='l2',learning_rate=.03,num_leaves=31,min_data_in_leaf=800,feature_fraction=.5,bagging_fraction=.6,bagging_freq=1,lambda_l2=20,verbose=-1,num_threads=2),a,900,[v],callbacks=[lgb.early_stopping(80,verbose=False)])
z=m3.predict(d[SL]); b1=np.polyfit(z[vav],np.log(np.maximum(1e-3,1)) + z[vav],1); g=lambda k:np.maximum(.02,np.exp(k*z)-c+.02)*U; ks=np.linspace(1,2.4,15); dev=[np.sum((W*2*(np.where(Y>0,Y*np.log(np.maximum(Y,1e-12)/cal(g(k))),0)-(Y-cal(g(k)))))[vav]) for k in ks]; k=ks[int(np.argmin(dev))]; S['c']=cal(g(k)); nota(f'Alvo em log, expoente {k:.1f} ({m3.num_trees()})',S['c'])
nota('Conjunto a+b+c',cal(np.exp((np.log(S['a'])+np.log(S['b'])+np.log(S['c']))/3)))
# amostra para redes e quântico
rs=np.random.RandomState(0); i=rs.choice(np.where(trv)[0],60000,replace=False); X0=d[SL].fillna(d[SL].median()).values.astype(float); X0[:,[SL.index(q) for q in('chuva','ch3','ch6','ch24','ch72')]]=np.log1p(X0[:,[SL.index(q) for q in('chuva','ch3','ch6','ch24','ch72')]]); sc=StandardScaler().fit(X0[i]); X=np.clip(sc.transform(X0),-4,4)
def fecha(nome,z):
    from scipy.optimize import minimize_scalar
    f=lambda k:np.sum((W*2*(np.where(Y>0,Y*np.log(np.maximum(Y,1e-12)/cal(np.exp(k*z)*U)),0)-(Y-cal(np.exp(k*z)*U))))[vav]); k=minimize_scalar(f,bounds=(.1,3),method='bounded').x; p=cal(np.exp(k*z)*U); nota(nome,p); return p
t=time.time(); n=MLPRegressor(hidden_layer_sizes=(96,48),alpha=1e-2,early_stopping=True,max_iter=40,random_state=0).fit(X[i],np.log(r[i]+1)); S['mlp']=fecha(f'Rede neural 96-48',n.predict(X))
# reservatório quântico simulado: 8 qubits, codificação por ângulo + emaranhamento ZZ + X fixo; saída <Z>, <ZZ>
from sklearn.decomposition import PCA
q=8; pc=PCA(q).fit(X[i]); A=pc.transform(X); A=A/A[i].std(0)
def quant(A):
    n=len(A); psi=np.zeros((n,)+(2,)*q,np.complex64); psi[(slice(None),)+(0,)*q]=1; R=np.random.RandomState(3); J=R.uniform(-1,1,(q,q)); bits=((np.arange(2**q)[:,None]>>np.arange(q)[::-1])&1)*-2+1; ZZ=sum(J[a,b]*bits[:,a]*bits[:,b] for a in range(q) for b in range(a)); out=[]
    for cam in range(3):
        for k in range(q):
            th=(A[:,k]*.8+cam*.4)[:,None]/2; psi=np.moveaxis(psi,k+1,-1); s=psi.shape; p=psi.reshape(n,-1,2); co,si=np.cos(th),np.sin(th); a0=co*p[...,0]-si*p[...,1]; a1=si*p[...,0]+co*p[...,1]; psi=np.moveaxis(np.stack([a0,a1],-1).astype(np.complex64).reshape(s),-1,k+1)
        psi=(psi.reshape(n,-1)*np.exp(-1j*ZZ).astype(np.complex64)).reshape((n,)+(2,)*q); P=np.abs(psi.reshape(n,-1))**2; Zs=P@bits; ZZs=np.stack([P@(bits[:,a]*bits[:,b]) for a in range(q) for b in range(a)],1); out+=[Zs,ZZs]
    return np.concatenate(out,1).astype('float32')
t=time.time(); Q=np.concatenate([quant(A[k:k+20000]) for k in range(0,len(A),20000)]); print('quântico simulado',Q.shape,round(time.time()-t),'s')
S['q']=fecha('Reservatório quântico (8 qubits)',Ridge(10).fit(Q[i],np.log(r[i]+1)).predict(Q))
R=np.random.RandomState(1); B=R.normal(0,.6,(q,Q.shape[1])); ph=R.uniform(0,6.28,Q.shape[1]); C=np.cos(A@B+ph).astype('float32'); S['rff']=fecha('Clássico de mesmo tamanho',Ridge(10).fit(C[i],np.log(r[i]+1)).predict(C))
S['lin']=fecha('Regressão linear, mesmas 8 entradas',Ridge(10).fit(A[i],np.log(r[i]+1)).predict(A))
for w in(.15,.3): nota(f'LightGBM + {w:.0%} rede neural',cal(np.exp((1-w)*np.log(S["a"])+w*np.log(S["mlp"])))); nota(f'LightGBM + {w:.0%} quântico',cal(np.exp((1-w)*np.log(S["a"])+w*np.log(S["q"]))))
np.savez_compressed('/tmp/pred2.npz',**S); m1.save_model('/tmp/m1.txt'); m2.save_model('/tmp/m2.txt'); m3.save_model('/tmp/m3.txt')
