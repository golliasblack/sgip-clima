import pandas as pd,numpy as np
f=pd.read_parquet('/home/claude/hd3/fogo_hora.parquet'); f['h']=pd.to_datetime(f.h); f=f[f.h>='2018-01-01']; c=f.groupby(['cla','clo','h'])[['n','n2','n5']].sum().reset_index()
m=pd.read_parquet('/tmp/mt.parquet'); m['h']=pd.to_datetime(m.h); a=pd.read_parquet('/tmp/at.parquet'); a['h']=pd.to_datetime(a.h)
def alvo(d,v): return d[d.h>='2018-01-01'].groupby(['cla','clo','h'])[v].sum()
A={'MT causa queimada':alvo(m[m.g=='fogo'],'n1'),'MT todas as causas':alvo(m[~m.g.isin(['manut','cliente'])],'n1'),'MT sem queimada, vento, raio':alvo(m[m.g.isin(['equip','nid','animal'])],'n1'),'AT causa queimada (>=500)':alvo(a[a.g=='fogo'],'n5').clip(upper=1),'AT/externa todas (>=500)':alvo(a,'n5').clip(upper=1)}
def ev(x,nome):
    print(nome,len(x))
    for k,s in A.items():
        g=lambda dt:s.reindex(pd.MultiIndex.from_arrays([x.cla,x.clo,x.h+pd.Timedelta(hours=dt)])).fillna(0).sum()
        b=np.mean([g(24*w) for w in(-14,-7,7,14)]); print(f'   {k:32s}',' '.join(f'{L:+d}h {g(L)/max(b,.25):.2f}x' for L in(-2,-1,0,1,2,3)),f'base {b:.0f}')
for lo,hi in((1,3),(3,10),(10,40),(40,9999)): ev(c[(c.n2>=lo)&(c.n2<hi)],f'focos a menos de 2 km de linha: {lo} a {hi-1}')
ev(c[(c.n>=10)&(c.n2==0)],'>=10 focos na célula, nenhum perto de linha')
p=pd.read_csv('/home/claude/hd/perturbacoes.csv',sep=';'); p['d']=pd.to_datetime(p.din_interrupcaocarga).dt.floor('D'); p=p[p.d>='2017-01-01']; r=pd.date_range('2017-01-01','2026-12-20')
uf={x:y for x,y in zip(['ACRE','ALAGOAS','AMAPÁ','AMAZONAS','BAHIA','CEARÁ','DISTRITO FEDERAL','ESPÍRITO SANTO','GOIÁS','MARANHÃO','MATO GROSSO','MATO GROSSO DO SUL','MINAS GERAIS','PARÁ','PARAÍBA','PARANÁ','PERNAMBUCO','PIAUÍ','RIO DE JANEIRO','RIO GRANDE DO NORTE','RIO GRANDE DO SUL','RONDÔNIA','RORAIMA','SANTA CATARINA','SÃO PAULO','SERGIPE','TOCANTINS'],'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split())}
f=pd.read_parquet('/home/claude/hd3/fogo_hora.parquet'); f['uf']=f.uf.str.upper().map(uf); print('sem uf',f.uf.isna().mean()); f['d']=pd.to_datetime(f.h).dt.floor('D'); F=f.groupby(['uf','d']).n2.sum(); Y=p.groupby(['id_estado','d']).cod_perturbacao.nunique()
I=pd.MultiIndex.from_product([sorted(set(p.id_estado.dropna())&set(uf.values())),r]); z=pd.DataFrame(dict(f=F.reindex(I).fillna(0).values,y=Y.reindex(I).fillna(0).values),index=I).reset_index(names=['uf','d']); z['mes']=z.d.dt.month
z['e']=z.groupby(['uf','mes']).y.transform('mean'); z['q']=pd.cut(z.f,[-1,0,5,20,50,150,400,1e9]); print(z.groupby('q').agg(dias=('y','size'),y=('y','sum'),esperado=('e','sum')).assign(r=lambda t:(t.y/t.esperado).round(2)))
