import subprocess, json, gzip, urllib.request as u, time
def r(*a): print(a[:4]); subprocess.run(a,check=True)
import re
for i in range(4):
    try:
        b=u.urlopen(u.Request('https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?formato=application/vnd.geo+json&intrarregiao=municipio&qualidade=intermediaria',headers={'accept':'application/json'}),timeout=200).read(); b=gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b; open('s/ibge.json.gz','wb').write(gzip.compress(b)); print('ibge',len(b)); break
    except Exception as e: print('ibge',e); time.sleep(20)

r('sudo','apt-get','install','-yq','osmium-tool')
ok=False
for x in ['https://download.openstreetmap.fr/extracts/south-america/brazil-latest.osm.pbf','https://download.geofabrik.de/south-america/brazil-latest.osm.pbf']:
    for k in range(3):
        if subprocess.run(['curl','-sSfL','--connect-timeout','30','-C','-','-o','br.pbf',x]).returncode==0: ok=True; break
        time.sleep(30)
    if ok: print('baixou',x); break
    subprocess.run(['rm','-f','br.pbf'])
r('osmium','tags-filter','br.pbf','nwr/power=plant,generator','nwr/man_made=works','nwr/industrial','nwr/landuse=industrial','nwr/building=industrial','nwr/name=*Usina*,*usina*,*UTE*,*Aterro*,*aterro*','-o','f.pbf','-O')
r('osmium','export','f.pbf','-f','geojsonseq','-o','f.seq','-O','--add-unique-id=type_id')
import re
o=[]
for l in open('f.seq',encoding='utf8'):
    d=json.loads(l.strip('\x1e\n')); p=d['properties']; g=d['geometry']
    if not (p.get('name') or p.get('operator') or p.get('power')): continue
    if p.get('generator:source')=='solar' and not p.get('name'): continue
    if p.get('power')=='generator' and p.get('generator:source')=='wind' and not p.get('name'): continue
    if p.get('highway') or p.get('railway') or p.get('public_transport') or p.get('route'): continue
    c=[]
    def w(x):
        if isinstance(x[0],(int,float)): c.append(x)
        else: [w(y) for y in x]
    w(g['coordinates']); X=[z[0] for z in c]; Y=[z[1] for z in c]
    o.append([d.get('id'),round(sum(Y)/len(Y),5) if len(c)==1 else round((min(Y)+max(Y))/2,5),round((min(X)+max(X))/2,5),round(max(max(Y)-min(Y),max(X)-min(X))*111,2),{k:v for k,v in p.items() if k in('name','operator','owner','power','industrial','man_made','landuse','building','plant:source','generator:source','plant:output:electricity','alt_name','official_name','short_name','product','old_name') or 'aneel' in k.lower() or k.startswith('ref')}])
print(len(o)); open('s/osm.json.gz','wb').write(gzip.compress(json.dumps(o,ensure_ascii=False).encode()))
