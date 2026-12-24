# Raios detectados pelo satélite GOES-19 (sensor GLM, NOAA, domínio público) na última hora sobre o Brasil.
import sys,json,io,time,re,urllib.request as U
from concurrent.futures import ThreadPoolExecutor
import h5py,numpy as np
B='https://noaa-goes19.s3.amazonaws.com/'; agora=time.time(); JAN=3600
def ler(u):
    for t in range(3):
        try: return U.urlopen(u,timeout=30).read()
        except Exception:
            if t==2: raise
            time.sleep(2)
def quando(k): m=re.search(r'_s(\d{4})(\d{3})(\d{2})(\d{2})(\d{2})',k); a,d,h,mi,s=map(int,m.groups()); return time.mktime(time.strptime(f'{a} {d}','%Y %j'))-time.timezone+h*3600+mi*60+s
ks=[]
for h in (1,0):
    g=time.gmtime(agora-h*3600); ks+=re.findall(r'<Key>([^<]+)</Key>',ler(f"{B}?list-type=2&prefix=GLM-L2-LCFA/{g.tm_year}/{g.tm_yday:03d}/{g.tm_hour:02d}/").decode())
ks=[(quando(k),k) for k in ks]; ks=[x for x in ks if x[0]>=agora-JAN-600]; ult=max(x[0] for x in ks); ks=[x for x in ks if x[0]>ult-JAN]
def um(x):
    try:
        with h5py.File(io.BytesIO(ler(B+x[1]))) as f: la=f['flash_lat'][:]; lo=f['flash_lon'][:]; q=f['flash_quality_flag'][:]
        ok=(q==0)&(la>-34.5)&(la<6)&(lo>-74.5)&(lo<-34); return x[0],la[ok],lo[ok]
    except Exception as e: return None
with ThreadPoolExecutor(12) as p: R=[r for r in p.map(um,ks) if r]
if len(R)<60: raise SystemExit(f'poucos arquivos: {len(R)}')
c={}
for t,la,lo in R:
    rec=t>ult-1800
    for a,b in zip(np.round(la,1),np.round(lo,1)): v=c.setdefault((float(a),float(b)),[0,0]); v[0]+=1; v[1]+=rec
json.dump({'quando':int(ult*1000),'arquivos':len(R),'g':[[a,b,n,r] for (a,b),(n,r) in c.items()]},open(sys.argv[1],'w'),separators=(',',':')); print('raios',sum(v[0] for v in c.values()),'pontos',len(c),'arquivos',len(R))
