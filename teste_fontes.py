import subprocess, json, gzip, time, re, unicodedata
ch=lambda s:''.join(x for x in unicodedata.normalize('NFD',s) if not unicodedata.combining(x)).lower()
K=set(json.load(open('tokens.json')))
def r(*a): print(a[:4]); subprocess.run(a,check=True)
r('sudo','apt-get','install','-yq','osmium-tool')
x='https://download.openstreetmap.fr/extracts/south-america/brazil-latest.osm.pbf'
for k in range(6):
    if subprocess.run(['curl','-sSfL','--connect-timeout','30','-C','-','-o','br.pbf',x]).returncode==0: break
    time.sleep(30)
r('osmium','tags-filter','br.pbf','nwr/landuse','nwr/shop','nwr/amenity','nwr/office','nwr/building','nwr/man_made','nwr/healthcare','nwr/tourism','nwr/place=farm,locality,isolated_dwelling','-o','f.pbf','-O')
r('osmium','tags-filter','f.pbf','nwr/name','-o','g.pbf','-O'); r('osmium','export','g.pbf','-f','geojsonseq','-o','f.seq','-O')
o=[]
for l in open('f.seq',encoding='utf8'):
    d=json.loads(l.strip('\x1e\n')); p=d['properties']; n=p.get('name')
    if not n or not (set(re.findall(r'[a-z0-9]+',ch(n+' '+p.get('operator','')+' '+p.get('alt_name','')))) & K): continue
    if p.get('amenity') in('fuel','bank','atm','bus_station','school','kindergarten','place_of_worship','restaurant','bar','cafe','fast_food','pharmacy','parking','townhall','police','post_office','library','clinic','dentist','doctors','community_centre'): continue
    c=[]
    def w(x):
        if isinstance(x[0],(int,float)): c.append(x)
        else: [w(y) for y in x]
    w(d['geometry']['coordinates']); X=[z[0] for z in c]; Y=[z[1] for z in c]
    o.append(['x',round((min(Y)+max(Y))/2,5),round((min(X)+max(X))/2,5),round(max(max(Y)-min(Y),max(X)-min(X))*111,2),{k:v for k,v in p.items() if k in('name','operator','alt_name','landuse','shop','amenity','office','building','man_made','place','tourism')}])
print('nomeados',len(o)); open('s/osm2.json.gz','wb').write(gzip.compress(json.dumps(o,ensure_ascii=False).encode()))
