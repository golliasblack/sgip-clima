import json,os,time,requests,pandas as pd,sys
b=pd.read_parquet('saida/base.parquet',columns=['cla','clo','t']).drop_duplicates(['cla','clo']).sort_values('t',ascending=False)
# 60 células com mais clientes + 45 espalhadas pelo restante do país
top=pd.concat([b.head(60),b.iloc[60:400].sample(45,random_state=4)]); print('clientes cobertos',round(top.t.sum()/b.t.sum(),3),flush=True)
P=dict(hourly='temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,wind_direction_10m,cape,weather_code,surface_pressure,soil_moisture_0_to_7cm,lifted_index',wind_speed_unit='kmh',timezone='America/Sao_Paulo',start_date='2025-12-29',end_date='2026-10-31')
W=[]; ini=time.time()
def salva():
    w=pd.concat(W); w['time']=pd.to_datetime(w.time)
    for k in w.columns:
        if w[k].dtype=='float64': w[k]=w[k].astype('float32')
    w.to_parquet('saida/clima.parquet',compression='zstd'); print('salvo',len(W),round(time.time()-ini),'s',flush=True)
for r in top.itertuples():
    z=None
    for t in range(5):
        try: z=requests.get('https://historical-forecast-api.open-meteo.com/v1/forecast',params=dict(latitude=r.cla,longitude=r.clo,**P),timeout=(15,90))
        except Exception as e: print('falha',str(e)[:80],flush=True); time.sleep(12); continue
        if z.status_code!=429: break
        print(len(W),z.text[:160],flush=True)
        if 'inute' in z.text: time.sleep(65)
        else: salva(); sys.exit(0)
    if z is None or not z.ok: print('pulou',r.cla,r.clo); continue
    d=pd.DataFrame(z.json()['hourly']); d['cla']=r.cla; d['clo']=r.clo; W.append(d); time.sleep(3)
    if len(W)%20==0: salva()
salva()
