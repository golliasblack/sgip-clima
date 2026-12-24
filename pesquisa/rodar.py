import requests,duckdb,json
S=requests.Session(); S.headers['User-Agent']='SGIP-Clima pesquisa (github.com/golliasblack/sgip-clima)'
R=S.get('https://dadosabertos.aneel.gov.br/api/3/action/package_show',params=dict(id='interrupcoes-de-energia-eletrica-nas-redes-de-distribuicao'),timeout=90).json()['result']['resources']
U={a:next(x['url'] for x in R if a in x['name'] and x['format']=='PARQUET') for a in('2025','2026')}
c=duckdb.connect()
import subprocess,os
os.makedirs('cache',exist_ok=True)
for a,u in U.items():
    if not os.path.exists(f'cache/{a}.parquet'):
        for t in range(8):
            if subprocess.run(['curl','-sSfL','-C','-','-o',f'cache/{a}.tmp',u]).returncode==0: os.rename(f'cache/{a}.tmp',f'cache/{a}.parquet'); break
def q(t,s): print('\n##',t); print(c.sql(s).df().to_string()[:6000],flush=True)
f="'cache/2026.parquet'"
q('meses 26',f"select date_trunc('month',DatInicioInterrupcao) m,count(*) n,count(distinct SigAgente) ag,count(distinct CodMunicipioIBGE) mu,sum(QtdConsumidoresAfetados) a from {f} group by 1 order by 1")
q('tipo/causa',f"select DscFatoGeradorOrigem o,DscFatoGeradorTipo t,DscFatoGeradorCausa ca,count(*) n,sum(QtdConsumidoresAfetados) a from {f} group by all order by n desc limit 20")
q('detalhe',f"select DscFatoGeradorDetalhe d,count(*) n,sum(QtdConsumidoresAfetados) a,sum(QtdConsumidoresAfetados*least(48,date_diff('minute',DatInicioInterrupcao,DatFimInterrupcao)/60.0)) ch from {f} where DscFatoGeradorTipo like 'N%' group by 1 order by ch desc limit 25")
q('Resende',f"select CodInterrupcao,CodOcorrencia,CodConjUnidadeConsumidora cj,DscConjuntoUnidadeConsumidora nc,CodAlimentador,DatInicioInterrupcao i,DatFimInterrupcao fi,QtdConsumidoresAfetados a,QtdConsumidoresAtivos at,DscTipoElementoInterrompido e,DscFatoGeradorDetalhe d from {f} where CodMunicipioIBGE=3304201 order by a desc limit 25")
q('dup',f"select count(*) n,count(distinct CodInterrupcao||SigAgente) d,count(distinct CodInterrupcao||SigAgente||CodMunicipioIBGE||CodConjUnidadeConsumidora) d2 from {f}")
q('dec anual equivalente por agente',f"with x as (select SigAgente s,CodConjUnidadeConsumidora cj,max(QtdConsumidoresAtivos) at,sum(QtdConsumidoresAfetados*date_diff('minute',DatInicioInterrupcao,DatFimInterrupcao)/60.0) ch,min(DatInicioInterrupcao) a,max(DatInicioInterrupcao) b from {f} group by all) select s,count(*) cj,sum(at) uc,sum(ch)/sum(at) dec,min(a) a,max(b) b from x group by s order by uc desc limit 30")
f5="'cache/2025.parquet'"
q('25 meses',f"select date_trunc('month',DatInicioInterrupcao) m,count(*) n,sum(NumUnidadeConsumidora) a from {f5} group by 1 order by 1")
q('25 dup',f"select count(*) n,(select count(*) from (select distinct * from {f5})) d")
q('conj comuns',f"select count(distinct a.i) from (select distinct IdeConjuntoUnidadeConsumidora i from {f5}) a join (select distinct CodConjUnidadeConsumidora i from {f}) b using(i)")
q('conj 25',f"select count(distinct IdeConjuntoUnidadeConsumidora) from {f5}")
