import requests,pandas as pd,time
C=[(-30, -51), (-29, -51), (-28, -49), (-27, -49), (-26, -49), (-25, -49), (-24, -47), (-24, -46), (-23, -52), (-23, -51), (-23, -48), (-23, -47), (-23, -46), (-23, -45), (-23, -44), (-23, -43), (-23, -42), (-22, -51), (-22, -49), (-22, -48), (-22, -47), (-22, -45), (-22, -43), (-21, -50), (-21, -49), (-21, -48), (-21, -47), (-21, -44), (-21, -43), (-21, -42), (-21, -41), (-20, -55), (-20, -45), (-20, -44), (-20, -43), (-20, -40), (-19, -48), (-17, -49), (-16, -56), (-16, -49), (-16, -48), (-13, -39), (-13, -38), (-12, -39), (-11, -37), (-10, -37), (-10, -36), (-9, -41), (-9, -36), (-8, -36), (-8, -35), (-7, -39), (-7, -36), (-7, -35), (-6, -35), (-5, -43), (-4, -39), (-3, -60), (-3, -44), (-1, -48)]
V='temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,wind_direction_10m,cape,weather_code,surface_pressure,soil_moisture_0_to_7cm,lifted_index'
for y in (2025,2024,2023,2022):
    W=[]
    for a,o in C:
        for t in range(8):
            try:
                z=requests.get('https://historical-forecast-api.open-meteo.com/v1/forecast',params=dict(latitude=a,longitude=o,hourly=V,wind_speed_unit='kmh',timezone='America/Sao_Paulo',start_date=f'{y}-01-01',end_date=f'{y}-12-31'),timeout=120)
                if z.status_code!=200: print(z.status_code,z.text[:150],flush=True); time.sleep(70 if 'inute' in z.text else 900 if z.status_code==429 else 20); continue
                d=pd.DataFrame(z.json()['hourly']); d['cla']=a; d['clo']=o; W.append(d); break
            except Exception as e: print(e,flush=True); time.sleep(20)
        time.sleep(17)
    w=pd.concat(W); w['time']=pd.to_datetime(w.time)
    for k in w.columns:
        if w[k].dtype=='float64': w[k]=w[k].astype('float32')
    w.to_parquet(f's/clima_{y}.parquet',compression='zstd'); print(y,w.shape,w.isna().mean().round(3).to_dict(),w.wind_gusts_10m.mean(),w.cape.mean(),flush=True)
