import duckdb,json,pandas as pd,numpy as np,sys
D=sys.argv[1]; c=duckdb.connect(); c.execute("set threads=2; set memory_limit='4GB'")
cid=pd.DataFrame(json.load(open('/home/claude/novo/cidades.json'))); cid=cid.iloc[:,:5]; cid.columns=['mu','nome','uf','la','lo']; c.register('cid',cid)
FU="case when uf='AC' then 2 when uf in('AM','RR','RO','MT','MS') then 1 else 0 end"
c.execute(f"""create table cc as with s as (select cj,mu,w/sum(w) over(partition by cj) s from '{D}/cjmu.parquet'), g as (select cj,sum(s*la)/sum(s) la,sum(s*lo)/sum(s) lo,arg_max(uf,s) uf from s join cid using(mu) group by cj) select cj,la,lo,uf,floor(la+.5)::int cla,floor(lo+.5)::int clo,{FU} fz from g""")
print(c.sql("select count(*),count(distinct (cla,clo)) from cc")); c.execute("copy cc to '/tmp/cc.parquet'")
c.execute(f"""create table e as select cc.cj,cla,clo,uf,h+to_hours(fz) h,g,n100::int n1,n::int n,n500::int n5,amax,try_cast(nv as double) v from read_parquet('{D}/falhas_20*.parquet') f join cc on cc.cj=try_cast(f.cj as bigint) where h>='2017-01-01'""")
c.execute("copy (select cla,clo,h,g,sum(n1)::int n1,sum(n)::int n,sum(n5)::int n5 from e where v between 1000 and 44000 or (v is null and n1>0) group by all) to '/tmp/mt.parquet'")
c.execute("copy (select cla,clo,uf,h,g,sum(n)::int n,sum(n5)::int n5,max(amax)::int amax,count(distinct cj)::int ncj from e where v between 60000 and 800000 or g='ext' group by all) to '/tmp/at.parquet'")
c.execute("copy (select cj,sum(n1) filter(h>='2026-01-01' and h<'2026-11-01')::int n26,count(distinct year(h)) anos from e where v between 1000 and 44000 or (v is null and n1>0) group by 1) to '/tmp/cjr.parquet'")
print(c.sql("select year(h) y,sum(n1) n1,sum(n) n,count(distinct (cla,clo)) cel from '/tmp/mt.parquet' group by 1 order by 1").df().to_string())
print(c.sql("select g,sum(n1) n1,sum(n) n from '/tmp/mt.parquet' where year(h)>=2018 group by 1 order by 2 desc").df().to_string())
