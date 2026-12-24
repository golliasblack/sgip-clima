from modelos import *
trv,vav=tr.values,va.values; r=Y/U; SL=[f for f in FT if f not in('cla','clo','mes')]; w=np.sqrt(W*U)
P=dict(objective='l2',learning_rate=.05,num_leaves=31,min_data_in_leaf=800,feature_fraction=.5,bagging_fraction=.6,bagging_freq=1,lambda_l2=20,verbose=-1,num_threads=2,seed=1)
f=lambda z:np.maximum(.02,np.exp(z)-.98); D=lambda y,q,w,uu:1-np.sum(w*2*(np.where(y>0,y*np.log(np.maximum(y,1e-12)/q),0)-(y-q)))/np.sum(w*2*(np.where(y>0,y*np.log(np.maximum(y,1e-12)/uu),0)-(y-uu)))
a=lgb.Dataset(d[SL][tr],np.log(r[trv]+1),weight=w[trv]); m=lgb.train(P,a,900,[lgb.Dataset(d[SL][va],np.log(r[vav]+1),weight=w[vav],reference=a)],callbacks=[lgb.early_stopping(60,verbose=False)]); q=f(m.predict(d[SL])); q*=np.sum((W*Y)[vav])/np.sum((W*q*U)[vav]); s=nota(f'final, teste ({m.num_trees()})',q*U)
print('na validação: log',D(Y[vav],(q*U)[vav],W[vav],U[vav]),' poisson',D(Y[vav],np.load('/tmp/pred2.npz')['b'][vav],W[vav],U[vav]))
fb=[]; 
for lo,hi in((0,.7),(.7,1),(1,1.5),(1.5,3),(3,99)): k=T&(q>=lo)&(q<hi); fb.append([lo]+[float(x) for x in np.quantile(r[k]/q[k],[.1,.9]).round(2)])
rr=q[T]; o=np.argsort(-rr); cw=(W[T]*Y[T])[o].cumsum(); top=100*cw[np.searchsorted(W[T][o].cumsum(),.05*W[T].sum())]/cw[-1]
u2=d.groupby(['cla','clo']).y.transform('mean').values.astype(float); d['lu']=np.log(u2).astype('float32'); r2=Y/u2; M=lgb.train(P,lgb.Dataset(d[SL],np.log(r2+1),weight=np.sqrt(W*u2)),m.num_trees()); z=M.predict(d[SL]); g=f(z); cal=float(np.sum(W*Y)/np.sum(W*g*u2)); print('cal',cal)
def arv(t):
    F,Cc,E,Dd,V,Z=[],[],[],[],[],[]
    def no(n):
        if 'leaf_value' in n: V.append(round(n['leaf_value'],5)); return ~(len(V)-1)
        i=len(F); F.append(FT.index(SL[n['split_feature']])); Cc.append(float('%.10g'%n['threshold'])); E.append(0); Dd.append(0); mt=n['missing_type']; Z.append(int(n['default_left']) if mt=='NaN' else int(0<=n['threshold'])); E[i]=no(n['left_child']); Dd[i]=no(n['right_child']); return i
    no(t['tree_structure']); return dict(f=F,c=Cc,e=E,d=Dd,v=V,z=Z)
pesos=[1,1,.95,.9,.85,.82,.8,.75,.7,.68,.65,.62,.6,.58,.57,.55,.53,.52,.5,.48,.47,.45,.43,.42,.4,.38,.37,.35,.33,.32,.3,.28,.27,.25,.23,.22,.2,.19,.18,.18,.17,.16,.15,.14,.13,.12,.12,.11,.1]
J=dict(versao='2026-12-24',treino=dict(horas=len(d),celulas=int(d.groupby(['cla','clo']).ngroups),periodo='jan a out de 2026'),teste=dict(periodo='setembro e outubro de 2026',ganho=round(100*s,1),top5=round(top,1),umaHora=84.7,antigo=2.9),cal=cal,pesos=pesos,faixas=fb,expNova=1,arvores=[arv(t) for t in M.dump_model()['tree_info']])
json.dump(J,open('/home/claude/novo/modelo.json','w'),separators=(',',':'),ensure_ascii=False)
c0=d[(d.cla==-23)&(d.clo==-44)]; c0=c0 if len(c0) else d[(d.cla==d.cla.iloc[0])&(d.clo==d.clo.iloc[0])]; la,lo=int(c0.cla.iloc[0]),int(c0.clo.iloc[0]); ii=c0.index
w0=pd.read_parquet('/tmp/d3/clima.parquet'); w0=w0[(w0.cla==la)&(w0.clo==lo)].sort_values('time'); nn=lambda x:[None if pd.isna(v) else float(v) for v in x]
json.dump(dict(la=la,lo=lo,lu=float(c0.lu.iloc[0]),s=dict(t=[str(x)[:16].replace(' ','T') for x in w0.time],temp=nn(w0.temperature_2m),ur=nn(w0.relative_humidity_2m),chuva=nn(w0.precipitation),raj=nn(w0.wind_gusts_10m),dir=nn(w0.wind_direction_10m),cape=nn(w0.cape),cod=nn(w0.weather_code),pr=nn(w0.surface_pressure),solo=nn(w0.soil_moisture_0_to_7cm),li=nn(w0.lifted_index)),h=[str(x)[:16].replace(' ','T') for x in c0.h],q=[float(x) for x in g[ii]*cal]),open('/tmp/par.json','w')); import os; print(os.path.getsize('/home/claude/novo/modelo.json'),J['teste'],fb)
