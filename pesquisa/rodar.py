import duckdb,json,os,time,requests,numpy as np,pandas as pd
from baixar import baixar
print(baixar())
c=duckdb.connect(); c.execute("set threads=4; set memory_limit='11GB'")
cid=pd.DataFrame(json.load(open('cidades.json')),columns=['mu','nome','uf','la','lo']); cid['cla']=np.floor(cid.la+.5).astype(int); cid['clo']=np.floor(cid.lo+.5).astype(int); c.register('cid',cid)
fuso="case when uf='AC' then 2 when uf in('AM','RR','RO','MT','MS') then 1 else 0 end"
dur="least(date_diff('minute',i,f),2880)"
c.execute(f"""create table e26 as select CodMunicipioIBGE mu,CodConjUnidadeConsumidora cj,any_value(SigAgente) ag,DatInicioInterrupcao i,DatFimInterrupcao f,max(QtdConsumidoresAfetados) a,max(QtdConsumidoresAtivos) t,any_value(DscFatoGeradorCausa) ca,any_value(DscFatoGeradorDetalhe) d,any_value(DscFatoGeradorOrigem) o from 'cache/2026.parquet'
 where DscFatoGeradorTipo like 'N%' and DatInicioInterrupcao between '2026-01-01' and '2026-10-31 23:59:59' and DatFimInterrupcao>DatInicioInterrupcao and QtdConsumidoresAfetados>0 group by mu,cj,CodInterrupcao,DatInicioInterrupcao,DatFimInterrupcao""")
# participação de cada município em cada conjunto (eventos ponderados por raiz dos afetados)
c.execute("create table sh as select cj,mu,sum(sqrt(a))/sum(sum(sqrt(a))) over(partition by cj) s from e26 group by cj,mu")
c.execute("create table cjt as select cj,any_value(ag) ag,median(t) t from e26 group by cj")
c.execute("create table mt as select sh.mu,sum(s*t) t,arg_max(ag,s*t) ag from sh join cjt using(cj) group by sh.mu")
print(c.sql("select count(*) n,sum(t) clientes from mt")); print(c.sql("select * from mt where mu in(3304201,3550308,3304557,2304400)"))
c.execute("""create table e25 as select IdeConjuntoUnidadeConsumidora cj,DatInicioInterrupcao i,DatFimInterrupcao f,NumUnidadeConsumidora a,any_value(DscFatoGeradorInterrupcao) d from 'cache/2025.parquet'
 where DscTipoInterrupcao like 'N%' and DatInicioInterrupcao>='2025-08-30' and DatFimInterrupcao>DatInicioInterrupcao and NumUnidadeConsumidora>0 group by cj,NumOrdemInterrupcao,i,f,a""")
print(c.sql("select count(*) from e25"))
c.execute(f"""create table ev as select mu,cla,clo,i+to_hours({fuso}) i,f+to_hours({fuso}) f,a::double a from e26 join cid using(mu) union all select sh.mu,cla,clo,i+to_hours({fuso}),f+to_hours({fuso}),a*s from e25 join sh using(cj) join cid on cid.mu=sh.mu where s>.01""")
print(c.sql("select count(*),min(i),max(i) from ev"))
# clientes sem luz (média na hora) e novos interrompidos, por célula e hora
c.execute(f"""create table cel as with x as (select cla,clo,date_trunc('minute',i) i,date_trunc('minute',i)+to_minutes({dur}) f,sum(a) a from ev group by all),
 y as (select cla,clo,a,i,f,unnest(generate_series(date_trunc('hour',i),f,interval 1 hour)) h from x)
 select cla,clo,h,sum(a*greatest(0,date_diff('second',greatest(i,h),least(f,h+interval 1 hour)))/3600.0) fora,sum(case when date_trunc('hour',i)=h then a else 0 end) novos from y group by all""")
c.execute("create table ct as select cla,clo,sum(t) t from mt join cid using(mu) group by all")
print(c.sql("select count(*),sum(t) from ct")); os.makedirs('saida',exist_ok=True)
base=c.sql("select cla,clo,h,fora,novos,t from cel join ct using(cla,clo) where h>='2025-09-01' and h<'2026-11-01'").df(); base.h=pd.to_datetime(base.h); base.to_parquet('saida/base.parquet'); print(base.describe().to_string())
print('mensal por 10 mil'); g=base.groupby(base.h.dt.to_period('M')); print((1e4*g.fora.sum()/g.t.sum()).to_string())
# estático por município: jan-out/2026 + nov-dez/2025 pelos conjuntos
m=c.sql(f"""with x as (select mu,sum(a*{dur}/60.0) ch,sum(a) a from ev where i>='2025-11-01' group by mu) select x.mu,ch/8760/t u,a/t fec,t,ag from x join mt using(mu)""").df()
ca=c.sql(f"select mu,d,sum(a*{dur}/60.0) ch from e26 group by all").df(); json.dump({'m':m.round(7).values.tolist(),'causas':ca.sort_values('ch',ascending=False).groupby('mu').head(4).assign(ch=lambda x:x.ch.round()).values.tolist()},open('saida/municipios.json','w'),ensure_ascii=False,default=str)
print(m.describe().to_string())
# clima arquivado das previsões, nas 160 células com mais clientes
P=dict(hourly='temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,wind_direction_10m,cape,weather_code,surface_pressure,soil_moisture_0_to_7cm,lifted_index',wind_speed_unit='kmh',timezone='America/Sao_Paulo',start_date='2025-08-29',end_date='2026-10-31')
top=c.sql("select cla,clo,t from ct order by t desc limit 156").df(); print('clientes cobertos',top.t.sum()/float(c.sql('select sum(t) s from ct').df().s[0])); W=[]
if os.path.exists('cache/clima.parquet'): W=[pd.read_parquet('cache/clima.parquet')]
feitos=set() if not W else set(zip(W[0].cla,W[0].clo))
for r in top.itertuples():
    if (r.cla,r.clo) in feitos: continue
    for t in range(6):
        try:
            z=requests.get('https://historical-forecast-api.open-meteo.com/v1/forecast',params=dict(latitude=r.cla,longitude=r.clo,**P),timeout=120)
            if z.status_code==429: print('limite',z.text[:150],flush=True); time.sleep(70 if 'inute' in z.text else 900); continue
            d=pd.DataFrame(z.json()['hourly']); d['cla']=r.cla; d['clo']=r.clo; W.append(d); break
        except Exception as e: print(e); time.sleep(20)
    time.sleep(3.6)
    if len(W)%40==0: print(len(W),flush=True)
w=pd.concat(W); w.to_parquet('cache/clima.parquet'); w['time']=pd.to_datetime(w.time)
for k in w.columns:
    if w[k].dtype=='float64': w[k]=w[k].astype('float32')
w.to_parquet('saida/clima.parquet',compression='zstd'); print(w.shape,w.isna().mean().round(3).to_dict())
