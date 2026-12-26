import requests,pandas as pd,time
C=[(-30, -51), (-29, -51), (-28, -49), (-27, -49), (-26, -49), (-25, -49), (-24, -47), (-24, -46), (-23, -52), (-23, -51), (-23, -48), (-23, -47), (-23, -46), (-23, -45), (-23, -44), (-23, -43), (-23, -42), (-22, -51), (-22, -49), (-22, -48), (-22, -47), (-22, -45), (-22, -43), (-21, -50), (-21, -49), (-21, -48), (-21, -47), (-21, -44), (-21, -43), (-21, -42), (-21, -41), (-20, -55), (-20, -45), (-20, -44), (-20, -43), (-20, -40), (-19, -48), (-17, -49), (-16, -56), (-16, -49), (-16, -48), (-13, -39), (-13, -38), (-12, -39), (-11, -37), (-10, -37), (-10, -36), (-9, -41), (-9, -36), (-8, -36), (-8, -35), (-7, -39), (-7, -36), (-7, -35), (-6, -35), (-5, -43), (-4, -39), (-3, -60), (-3, -44), (-1, -48)]
V='temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,wind_direction_10m,cape,weather_code,surface_pressure,soil_moisture_0_to_7cm,lifted_index'
T0=time.time()
def g(L,i,f,to):
    z=requests.get('https://historical-forecast-api.open-meteo.com/v1/forecast',params=dict(latitude=','.join(str(a) for a,_ in L),longitude=','.join(str(o) for _,o in L),hourly=V,wind_speed_unit='kmh',timezone='America/Sao_Paulo',start_date=i,end_date=f),timeout=to); z.raise_for_status(); j=z.json(); return j if isinstance(j,list) else [j]
for y in (2025,2024,2023,2022):
    for m in (11,9,7,5,3,1):
        i=f'{y}-{m:02d}-01'; f=str((pd.Timestamp(i)+pd.DateOffset(months=2)-pd.Timedelta(days=1)).date())
        if time.time()-T0>75*60: print('tempo',flush=True); break
        try: g(C[:1],i,f,25)
        except Exception as e: print(i,'indisponivel',repr(e)[:80],flush=True); time.sleep(5); continue
        W=[]
        for k in range(0,60,10):
            for t in range(3):
                try:
                    for (a,o),q in zip(C[k:k+10],g(C[k:k+10],i,f,60)): d=pd.DataFrame(q['hourly']); d['cla']=a; d['clo']=o; W.append(d)
                    break
                except Exception as e: print(i,k,repr(e)[:80],flush=True); time.sleep(60)
            time.sleep(25)
        w=pd.concat(W); w['time']=pd.to_datetime(w.time)
        for c in w.columns:
            if w[c].dtype=='float64': w[c]=w[c].astype('float32')
        w.to_parquet(f's/clima_{y}{m:02d}.parquet',compression='zstd'); print(i,w.shape,round(float(w.wind_gusts_10m.mean()),1),round(float(w.cape.mean())),w.isna().mean().max(),flush=True)
