"""Falhas por conjunto elétrico e hora, com grupo de causa e nível de tensão. Um ano por execução."""
import duckdb, sys, json, subprocess, os, time, re
ano=int(sys.argv[1]); os.makedirs('s',exist_ok=True)
def curl(x,o,n=30):
    for t in range(n):
        if subprocess.run(['curl','-sSfL','--connect-timeout','30','--speed-limit','2000','--speed-time','60','-C','-','-o',o,x]).returncode==0: return True
        time.sleep(20)
    return False
for t in range(20):
    try: assert curl('https://dadosabertos.aneel.gov.br/api/3/action/package_show?id=interrupcoes-de-energia-eletrica-nas-redes-de-distribuicao','p.json',3); d=json.load(open('p.json'))['result']; break
    except Exception as e: print(e); os.path.exists('p.json') and os.remove('p.json'); time.sleep(20)
url=[r['url'] for r in d['resources'] if r['format'].upper()=='PARQUET' and r['name'].startswith(f'interrupcoes-energia-eletrica-{ano}')][0]; print(url); assert curl(url,'a.parquet',60)
c=duckdb.connect(); c.execute("set memory_limit='12GB'; set threads=4"); C=[x[0] for x in c.sql("describe select * from 'a.parquet'").fetchall()]; print(C); print(c.sql("select * from 'a.parquet' limit 2").df().T.to_string())
novo='CodInterrupcao' in C; ac=lambda *k:next((x for x in C if x in k),None)
niv=next((x for x in C if re.search('Nivel.*Tensao|Tensao.*Nivel|NumNivel',x)),None); print('nivel',niv)
if niv: print(c.sql(f"select {niv} n,count(*) q from 'a.parquet' group by 1 order by 2 desc limit 25").df().to_string())
if novo:
    cj,i,f,a,ord_='CodConjUnidadeConsumidora','DatInicioInterrupcao','DatFimInterrupcao','QtdConsumidoresAfetados','CodInterrupcao'; tipo="DscFatoGeradorTipo like 'N%'"; causa="concat_ws(';',DscFatoGeradorOrigem,DscFatoGeradorTipo,DscFatoGeradorCausa,DscFatoGeradorDetalhe)"; mu='CodMunicipioIBGE'
else:
    cj,i,f,a,ord_='IdeConjuntoUnidadeConsumidora','DatInicioInterrupcao','DatFimInterrupcao','NumUnidadeConsumidora','NumOrdemInterrupcao'; tipo="DscTipoInterrupcao like 'N%'"; causa='DscFatoGeradorInterrupcao'; mu='0'
al=ac('DscAlimentadorSubestacao','CodAlimentador','DscAlimentador','IdeAlimentador') or "''"; se=ac('DscSubestacaoDistribuicao','CodSubestacao','DscSubestacao','IdeSubestacao') or "''"; print('alim',al,se)
c.execute(f"""create table e as select {cj} cj,{ord_} o,try_cast({i} as timestamp) i,try_cast({f} as timestamp) f,max(try_cast({a} as double)) a,any_value(strip_accents(lower({causa}))) ca,any_value({niv or "''"}::varchar) nv,any_value({mu}) mu,any_value({al}::varchar) al,any_value({se}::varchar) se
 from 'a.parquet' where {tipo} and {i} is not null group by 1,2,3,4""")
t=c.sql("select ca,count(*) q,sum(a) af,median(date_diff('minute',i,f)) dur from e group by 1 order by 2 desc"); D=t.df(); print(D.head(70).to_string()); D.to_csv(f's/causas_{ano}.csv',index=False)
g="""case when ca like '%transmiss%' or ca like 'extern%' then 'ext' when ca like '%queima%' or ca like '%incendio%' then 'fogo' when ca like '%descarga%' then 'raio' when ca like '%vento%' then 'vento' when ca like '%arvore%' or ca like '%vegeta%' then 'arv' when ca like '%anima%' then 'animal'
 when ca like '%manuten%' or ca like '%seguranca%' or ca like '%operac%' or ca like '%ampliacao%' or ca like '%melhoria%' or ca like '%mal executado%' then 'manut' when ca like '%defeito interno%' or ca like '%roubo%' or ca like '%clandestina%' or ca like '%subtensao%' then 'cliente' when ca like '%sobrecarga%' or ca like '%alivio%' then 'carga' when ca like '%abalroa%' or ca like '%objeto%' or ca like '%acidente%' then 'batida' when ca like '%terceiro%' or ca like '%vandal%' then 'terc'
 when ca like '%inunda%' or ca like '%eros%' then 'agua' when ca like '%corros%' or ca like '%polui%' or ca like '%falha de material%' or ca like '%equipamento%' then 'equip' when ca like '%nao identific%' or ca like '%nao classif%' then 'nid' else 'outro' end"""
# janela de um minuto no mesmo alimentador vira uma falha só
c.execute(f"create table k as select cj,{g} g,nv,al,se,date_trunc('minute',i) m,date_trunc('hour',i) h,max(a) a,min(date_diff('second',i,f)) dur from e group by all")
c.execute(f"copy (select cj,h,g,nv,count(*)::int n,sum((a>=100)::int)::int n100,sum((a>=500)::int)::int n500,sum((a>=500 and dur<=600)::int)::int nc,sum(a)::int a,max(a)::int amax from k group by all order by cj,h) to 's/falhas_{ano}.parquet' (format parquet, compression zstd)")
print(c.sql(f"select count(*),sum(n),sum(n100),sum(n500),min(h),max(h) from 's/falhas_{ano}.parquet'")); print(c.sql(f"select nv,g,sum(n) n,sum(n500) n5 from 's/falhas_{ano}.parquet' group by 1,2 order by 3 desc limit 40").df().to_string())
if novo: c.execute("copy (select cj,mu,sum(sqrt(a)) w,count(*) n from e where a>0 group by 1,2) to 's/cjmu.parquet' (format parquet)")
print(os.listdir('s'),[os.path.getsize('s/'+x) for x in os.listdir('s')])
