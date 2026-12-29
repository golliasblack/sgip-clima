"""Desligamentos de média tensão por alimentador e mês, com causa que indica curto-circuito, mais as faltas externas, 2024 a 2026 (ANEEL)."""
import duckdb, json, subprocess, sys, os, time, re
ano = sys.argv[1]; os.makedirs("saida", exist_ok=True)
for t in range(20):
    try: d = json.loads(subprocess.run(["curl", "-sSfL", "-m", "60", "https://dadosabertos.aneel.gov.br/api/3/action/package_show?id=interrupcoes-de-energia-eletrica-nas-redes-de-distribuicao"], capture_output=True).stdout)["result"]; break
    except Exception: time.sleep(20)
url = [r["url"] for r in d["resources"] if r["format"].upper() == "PARQUET" and r["name"].startswith(f"interrupcoes-energia-eletrica-{ano}")][0]
for t in range(60):
    if subprocess.run(["curl", "-sSfL", "--connect-timeout", "30", "--speed-limit", "2000", "--speed-time", "60", "-C", "-", "-o", "a.parquet", url]).returncode == 0: break
    time.sleep(15)
c = duckdb.connect(); C = [x[0] for x in c.sql("describe select * from 'a.parquet'").fetchall()]; print(C)
if "CodInterrupcao" in C: cj, al, cl, ca, tp, i = "CodConjUnidadeConsumidora", "CodAlimentador", "QtdConsumidoresAfetados", "concat_ws(';',DscFatoGeradorOrigem,DscFatoGeradorTipo,DscFatoGeradorCausa,DscFatoGeradorDetalhe)", "DscFatoGeradorTipo", "DatInicioInterrupcao"
else: cj, al, cl, ca, tp, i = "IdeConjuntoUnidadeConsumidora", next(x for x in C if "Alimentador" in x), "NumUnidadeConsumidora", "DscFatoGeradorInterrupcao", "DscTipoInterrupcao", "DatInicioInterrupcao"
NV = next(x for x in C if re.search("NivelTensao|Tensao", x)); print(al, NV)
c.execute(f"""create table e as select {cj} cj, upper(trim({al}::varchar)) al, date_trunc('minute',try_cast({i} as timestamp)) m, max(try_cast({cl} as double)) a, any_value(strip_accents(lower({ca}))) ca from 'a.parquet' where {tp} like 'N%' and (try_cast({NV} as double) is null or try_cast({NV} as double) between 1000 and 44000) group by all""")
c.execute("""copy (select cj, al, strftime(m,'%Y-%m') mes, count(*)::int n, sum((a>=100)::int)::int n100 from e where not (ca like '%transmiss%' or ca like 'extern%' or ca like '%manuten%' or ca like '%seguranca%' or ca like '%operac%' or ca like '%ampliacao%' or ca like '%melhoria%' or ca like '%mal executado%' or ca like '%defeito interno%' or ca like '%roubo%' or ca like '%clandestina%') group by all) to 'saida/alim_ANO.parquet' (format parquet, compression zstd)""".replace('ANO', ano))
print(c.sql(f"select count(*), sum(n), sum(n100), count(distinct (cj,al)), sum((al is null or al='')::int*n) semnome from 'saida/alim_{ano}.parquet'"))
