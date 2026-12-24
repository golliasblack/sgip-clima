import requests,time
V='temperature_2m,relative_humidity_2m,precipitation,wind_gusts_10m,wind_direction_10m,cape,weather_code,surface_pressure,soil_moisture_0_to_7cm,lifted_index'
def t(la,lo,a,b,v=V):
    i=time.time(); r=requests.get('https://historical-forecast-api.open-meteo.com/v1/forecast',params=dict(latitude=la,longitude=lo,hourly=v,wind_speed_unit='kmh',timezone='America/Sao_Paulo',start_date=a,end_date=b),timeout=180); print(la,a,b,r.status_code,len(r.content),round(time.time()-i,1),r.text[:160] if not r.ok else '',flush=True)
t(-23,-47,'2026-01-01','2026-01-31'); t(-23,-46,'2025-08-29','2026-10-31'); t('-20,-20,-21,-21','-44,-45,-44,-45','2026-05-01','2026-06-30')
