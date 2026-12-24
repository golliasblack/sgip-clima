import requests,re,json,subprocess,duckdb,pandas as pd,io,traceback,urllib.robotparser as rp
from baixar import baixar
S=requests.Session(); S.headers['User-Agent']='SGIP-Clima pesquisa (github.com/golliasblack/sgip-clima)'
def passo(n,f):
    print('\n=====',n,flush=True)
    try: f()
    except Exception: print(traceback.format_exc()[-700:])
def raios(): subprocess.run('pip install -q h5py numpy && time python robo/raios.py saida/raios.json',shell=True); print(open('saida/raios.json').read()[:300])
def metar():
    r=S.get('https://aviationweather.gov/api/data/metar',params=dict(bbox='-34,-74,6,-34',format='json'),timeout=60); j=r.json(); b=[x for x in j if re.match('S[BDNISW]',x['icaoId'])]; print(r.status_code,len(j),len(b),b[:2])
def ons():
    for d in('capacidade-geracao','capacidade-transformacao'):
        r=S.get('https://dados.ons.org.br/api/3/action/package_show?id='+d,timeout=60).json()['result']['resources']; u=[x['url'] for x in r if x['format'].upper()=='CSV']; print(u); t=S.get(u[-1],timeout=120).content; df=pd.read_csv(io.BytesIO(t),sep=';',encoding='utf-8'); print(df.shape); print(df.head(2).T.to_string()); df.to_csv(f'saida/{d}.csv',index=False)
def pag(u):
    h='/'.join(u.split('/')[:3]); r=S.get(h+'/robots.txt',timeout=30); print('\n#',u,'robots',r.status_code,r.text[:200].replace('\n','|') if 'html' not in r.headers.get('content-type','') else 'html'); p=rp.RobotFileParser(); p.parse(r.text.splitlines() if r.ok and 'html' not in r.headers.get('content-type','') else []); 
    if not p.can_fetch(S.headers['User-Agent'],u): print('robots nega'); return
    t=S.get(u,timeout=40); x=t.text; print(t.status_code,len(x)); print(sorted(set(re.findall(r'(?:src|href|url|iframe[^>]*)=?["\'(]([^"\'()\s]+(?:\.js|json|api|mapa|radar|geo|interrup)[^"\'()\s]*)',x)))[:40]); print(set(re.findall(r'https?://[^"\'\s<>]+(?:api|json|rest|geoserver|mapa|radar|ajax)[^"\'\s<>]*',x))); return x
def dist():
    for u in('https://celgeoweb.celesc.com.br/desktop.html','https://www.cemig.com.br/mapa-de-fornecimento-de-energia/','https://www.ambarenergia-am.com.br/interrupcoes-de-energia/'):
        try: x=pag(u); print((x or '')[:1500].replace('\n',' '))
        except Exception as e: print(u,str(e)[:200])
def mt():
    baixar(('2026',)); c=duckdb.connect(); c.execute("set memory_limit='10GB'")
    df=c.sql("""with e as (select CodMunicipioIBGE mu,CodConjUnidadeConsumidora cj,DatInicioInterrupcao i,sum(QtdConsumidoresAfetados) a from 'cache/2026.parquet' where DscFatoGeradorTipo like 'N%' and DscFatoGeradorOrigem='Interna' and NumNivelTensao between 1000 and 69000 and date_diff('minute',DatInicioInterrupcao,DatFimInterrupcao)>=3 group by all),
     j as (select cj,date_trunc('minute',i) i,sum(a) a from e group by all having sum(a)>=100), n as (select cj,count(*)*365.0/304 n from j group by cj), s as (select mu,cj,sum(sqrt(a)) s from e group by all) select mu,sum(s*n)/sum(s) nmt from s join n using(cj) group by mu""").df(); print(df.describe()); df.round(1).to_json('saida/faltas_mt.json',orient='values')
    print(c.sql("select NumNivelTensao,count(*) n,sum(QtdConsumidoresAfetados) a from 'cache/2026.parquet' group by 1 order by 3 desc limit 12"))
for n,f in(('raios',raios),('metar',metar),('ons',ons),('dist',dist),('mt',mt)): passo(n,f)
