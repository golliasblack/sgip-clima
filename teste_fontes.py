import urllib.request as u, urllib.parse as p, json, gzip, time, subprocess
UA={'user-agent':'sgip-clima (github.com/golliasblack/sgip-clima)'}
def g(x,data=None,t=300,n=4):
    for i in range(n):
        try: return u.urlopen(u.Request(x,headers=UA,data=data),timeout=t).read()
        except Exception as e: er=e; time.sleep(20*(i+1))
    print('ERRO',x[:120],er)
def sv(f,b): 
    if b: open('s/'+f+'.gz','wb').write(gzip.compress(b)); print(f,len(b))
for h in ['https://sigel.aneel.gov.br/arcgis/rest/services?f=json','https://sigel.aneel.gov.br/arcgis/rest/services/PORTAL?f=json','https://sigel.aneel.gov.br/arcgis/rest/services/PORTAL/WFS/MapServer?f=json']:
    b=g(h,n=2,t=60); print(h,b and b[:3500].decode('utf8','replace'))
r=subprocess.run(['curl','-sSL','--retry','8','--retry-all-errors','-C','-','-A',UA['user-agent'],'-o','siga.csv','https://dadosabertos.aneel.gov.br/dataset/6d90b77c-c5f5-4d81-bdec-7bc619494bb9/resource/11ec447d-698d-4ab8-977f-b424d5deee6a/download/siga-empreendimentos-geracao.csv']); 
try: b=open('siga.csv','rb').read(); print(b[:900]); sv('siga.csv',b)
except Exception as e: print(e)
Q=['[out:json][timeout:280];area["ISO3166-1"="BR"][admin_level=2]->.a;(nwr["power"="plant"](area.a););out tags center;',
'[out:json][timeout:280];area["ISO3166-1"="BR"][admin_level=2]->.a;(nwr["landuse"="industrial"]["name"](area.a);nwr["man_made"="works"]["name"](area.a);nwr["industrial"]["name"](area.a););out tags center;',
'[out:json][timeout:280];area["ISO3166-1"="BR"][admin_level=2]->.a;(nwr["power"="generator"]["generator:source"~"biomass|gas|oil|diesel|coal|waste|biogas|hydro"](area.a););out tags center;']
for i,q in enumerate(Q):
    for s in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']:
        b=g(s,p.urlencode({'data':q}).encode(),n=2)
        if b and b[:1]==b'{': sv(f'osm{i}.json',b); break
