import requests,json,time,io,duckdb,traceback
S=requests.Session(); S.headers['User-Agent']='SGIP-Clima pesquisa (github.com/golliasblack/sgip-clima)'
def passo(n,f):
    print('\n=====',n,flush=True)
    try: f()
    except Exception as e: traceback.print_exc()
A='https://dadosabertos.aneel.gov.br/api/3/action/'
def pk(id):
    r=S.get(A+'package_show',params=dict(id=id),timeout=90).json()['result']
    print('##',r['name'],r.get('title'))
    for x in r['resources']: print('  ',x['name'],x['format'],x.get('size'),x['last_modified'],x['url'])
    return r
def aneel():
    global I; I=pk('interrupcoes-de-energia-eletrica-nas-redes-de-distribuicao')
    l=S.get(A+'package_list',timeout=90).json()['result']; print(l)
    for n in l:
        if any(k in n for k in ('continuidade','indqual','conjunto','ocorrencias','conformidade','tensao')): pk(n)
def parq():
    for ano in ('2025','2026'):
        u=[x['url'] for x in I['resources'] if ano in x['name'] and 'parquet' in (x['format']+x['url']).lower()]
        print(ano,u); 
        if not u: continue
        f=f'/tmp/{ano}.parquet'; open(f,'wb').write(S.get(u[0],timeout=900).content)
        c=duckdb.connect(); print(c.sql(f"describe select * from '{f}'").df().to_string()); print(c.sql(f"select * from '{f}' limit 4").df().T.to_string()); print(c.sql(f"select count(*) from '{f}'"))
def meteo():
    v='temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,wind_gusts_10m,cape,weather_code,surface_pressure,soil_moisture_0_to_7cm,lightning_potential,convective_inhibition,lifted_index,wind_direction_10m'
    for b in ('https://historical-forecast-api.open-meteo.com/v1/forecast','https://api.open-meteo.com/v1/forecast'):
        p=dict(latitude='-22,-30',longitude='-44,-55',hourly=v,wind_speed_unit='kmh',timezone='America/Sao_Paulo')
        if 'hist' in b: p.update(start_date='2025-01-10',end_date='2025-01-11')
        r=S.get(b,params=p,timeout=60); print(r.status_code); d=r.json(); print({k:(sum(x is not None for x in y),y[14:17]) for k,y in d[0]['hourly'].items()} if isinstance(d,list) else d)
def onsf():
    b='https://sig.ons.org.br/server/rest/services/SINDAT/MAP_FT/MapServer/0'; print([ (f['name'],f['type']) for f in S.get(b+'?f=json',timeout=60).json()['fields']]); j=S.get(b+'/query?where=1%3D1&outFields=*&resultRecordCount=3&outSR=4326&f=json',timeout=60).json(); print(json.dumps(j['features'])[:2500]); print(S.get(b+'/query?where=1%3D1&returnCountOnly=true&f=json',timeout=60).text)
    r=S.get('https://dados.ons.org.br/api/3/action/package_list',timeout=60).json()['result']; print(r)
def glm():
    t=time.gmtime(time.time()-3600); r=S.get('https://noaa-goes19.s3.amazonaws.com/',params={'list-type':2,'prefix':f'GLM-L2-LCFA/{t.tm_year}/{t.tm_yday:03d}/{t.tm_hour:02d}/'},timeout=60).text; print(r.count('<Key>'),r[:900])
for n,f in (('aneel',aneel),('parquet',parq),('meteo',meteo),('ons',onsf),('glm',glm)): passo(n,f)
