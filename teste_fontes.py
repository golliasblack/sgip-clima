import subprocess, json, gzip, time, shapely
from shapely.geometry import shape, mapping
def r(*a): print(a[:4]); subprocess.run(a,check=True)
r('sudo','apt-get','install','-yq','osmium-tool')
x='https://download.openstreetmap.fr/extracts/south-america/brazil-latest.osm.pbf'
for k in range(6):
    if subprocess.run(['curl','-sSfL','--connect-timeout','30','-C','-','-o','br.pbf',x]).returncode==0: break
    time.sleep(30)
r('osmium','tags-filter','br.pbf','r/admin_level=8','-o','f.pbf','-O'); r('osmium','export','f.pbf','--geometry-types=polygon','-f','geojsonseq','-o','f.seq','-O')
o=[]
for l in open('f.seq',encoding='utf8'):
    d=json.loads(l.strip('\x1e\n')); p=d['properties']
    if p.get('admin_level')!='8' or p.get('boundary')!='administrative': continue
    g=shapely.set_precision(shapely.simplify(shape(d['geometry']),.0015),.0001); o.append([p.get('IBGE:GEOCODIGO') or p.get('ref:IBGE') or p.get('ref:ibge'),p.get('name'),g.wkt])
print('municipios',len(o),sum(1 for x in o if x[0])); open('s/mun.json.gz','wb').write(gzip.compress(json.dumps(o,ensure_ascii=False).encode()))
