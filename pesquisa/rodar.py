import duckdb
from baixar import baixar
baixar(('2026',)); c=duckdb.connect(); c.execute("set memory_limit='10GB'")
df=c.sql("""with e as (select CodMunicipioIBGE mu,CodConjUnidadeConsumidora cj,DatInicioInterrupcao i,sum(QtdConsumidoresAfetados) a from 'cache/2026.parquet' where DscFatoGeradorTipo like 'N%' and DscFatoGeradorOrigem='Interna' and (NumNivelTensao is null or NumNivelTensao between 1000 and 60000) and date_diff('minute',DatInicioInterrupcao,DatFimInterrupcao)>=3 group by all),
 j as (select cj,date_trunc('minute',i) i,sum(a) a from e group by all having sum(a)>=100), n as (select cj,count(*)*365.0/304 n from j group by cj), s as (select mu,cj,sum(sqrt(a)) s from e group by all) select mu,sum(s*n)/sum(s) nmt from s join n using(cj) group by mu""").df(); print(df.describe(),df[df.mu.isin([3304201,3550308])]); df.round(1).to_json('saida/faltas_mt.json',orient='values')
