import requests,time
V='temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,wind_direction_10m,cape,weather_code,surface_pressure,soil_moisture_0_to_7cm,lifted_index'
def g(h,a,o,i,f,v=V):
    t=time.time()
    try: z=requests.get(f'https://{h}',params=dict(latitude=a,longitude=o,hourly=v,wind_speed_unit='kmh',timezone='America/Sao_Paulo',start_date=i,end_date=f),timeout=100); r=(z.status_code,len(z.content),z.text[:120] if z.status_code!=200 else '')
    except Exception as e: r=repr(e)[:60]
    print(h[:28],a,i,f,len(v.split(',')),r,round(time.time()-t,1),flush=True); time.sleep(4)
H='historical-forecast-api.open-meteo.com/v1/forecast'
for i,f in(('2025-11-01','2025-11-07'),('2025-11-01','2025-11-30'),('2025-09-01','2025-11-30'),('2023-01-01','2023-01-31'),('2026-11-01','2026-11-30')): g(H,-23,-47,i,f)
g(H,-23,-47,'2025-11-01','2025-11-30','temperature_2m'); g(H,-23,-47,'2025-11-01','2025-11-30','cape'); g(H,'-23,-22,-20','-47,-43,-44','2025-11-01','2025-11-30')
A='archive-api.open-meteo.com/v1/archive'
g(A,-23,-47,'2023-01-01','2023-12-31','temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,wind_direction_10m,weather_code,surface_pressure,soil_moisture_0_to_7cm')
