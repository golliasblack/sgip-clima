import pandas as pd,numpy as np
a=pd.read_parquet('/tmp/alim.parquet'); F=pd.read_parquet('/tmp/F.parquet'); t=a.groupby('emp').apply(lambda g:g.n100[g.i.notna()].sum()/max(1,g.n100.sum()),include_groups=False); ok=t[t>=.75].index; a=a[a.emp.isin(ok)&a.i.notna()]; F=F[F.emp.isin(ok)&(F.km>.3)&F.h].copy(); print(len(ok),'empresas',len(F),'alimentadores')
a['tr']=a.mes<'2026-01'; g=a.groupby(['emp','i','tr']).n100.sum().unstack(fill_value=0); F=F.merge(g.rename(columns={True:'h0',False:'h1'}).reset_index(),on=['emp','i'],how='left').fillna({'h0':0,'h1':0}); F['ka']=F.km*(1-F['sub'])+.15*F.km*F['sub']
F['chb']=F.emp+'|'+F.se+'|'+F.barra
for nome,ch in(('alimentador',['emp','i']),('barra',['chb'])):
    d=F.groupby(ch).agg(h0=('h0','sum'),h1=('h1','sum'),ka=('ka','sum'),nt=('nt','sum'),cj=('cj','first'),emp_=('emp','first')).reset_index(); y=d.h1.values; m=10/24
    c=d.groupby(['emp_','cj']); tot=c.h0.transform('sum'); n=c.h0.transform('size'); A=tot/n; B=tot*d.ka/c.ka.transform('sum'); 
    dev=lambda q:2*np.sum(np.where(y>0,y*np.log(np.maximum(y,1e-9)/q),0)-(y-q)); s=lambda q:np.maximum(q,.05)*y.sum()/np.maximum(q,.05).sum(); base=dev(s(A.values))
    r=[f'média do conjunto por {nome}: MAE {abs(y-s(A.values)).mean():.1f}',f'km {100*(1-dev(s(B.values))/base):.0f}% MAE {abs(y-s(B.values)).mean():.1f}']
    for k in (3,6,12,25): q=(d.h0+k*B/B.mean()*1)/(1) if 0 else (d.h0+k)/(B+k)*B; r.append(f'histórico k={k}: {100*(1-dev(s(q.values))/base):.0f}% MAE {abs(y-s(q.values)).mean():.1f} corr {np.corrcoef(y,q)[0,1]:.2f}')
    print(nome,len(d),y.mean(),'\n  '+'\n  '.join(r))
