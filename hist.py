import urllib.request as u, urllib.parse as p, json, re
UA={'user-agent':'sgip-clima (github.com/golliasblack/sgip-clima)'}
def g(x,t=90,n=None):
    for i in range(3):
        try: return u.urlopen(u.Request(x,headers=UA),timeout=t).read(n) if n else u.urlopen(u.Request(x,headers=UA),timeout=t).read()
        except Exception as e: er=e
    print('ERRO',x[:140],er); return b''
print('== ONS'); L=json.loads(g('https://dados.ons.org.br/api/3/action/package_list') or '{"result":[]}')['result']; print(len(L)); print(L)
for k in L:
    if re.search('interrup|pertur|deslig|disponib|transf|falha|taxa|robust|confiab|ccal|dreq|freq|tensao|restri|sobrecarga|carregamento|atend|severid|ocorr',k):
        d=json.loads(g('https://dados.ons.org.br/api/3/action/package_show?id='+k) or '{}').get('result')
        if not d: continue
        r=[x for x in d['resources'] if x['format'].lower()=='csv']; print('\n##',k,'|',d['title'],'|',(d.get('notes') or '')[:260].replace('\n',' '),'|',len(r)); 
        if r: print(r[-1]['url']); print(g(r[-1]['url'],n=900)[:900].decode('utf8','replace'))
print('== ANEEL')
for q in ['interrupcao','tensao','desligamento','transmissao','qualidade','vtcd','perturbacao','indisponibilidade']:
    d=json.loads(g('https://dadosabertos.aneel.gov.br/api/3/action/package_search?rows=40&q='+q) or '{"result":{"results":[]}}')['result']['results']; print(q,[(x['name'],x['title'],len(x['resources'])) for x in d])
print('== INPE'); 
for x in ['https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/','https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/mensal/Brasil/','https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/anual/']: print(x,re.findall(r'href="([^"?]+)"',g(x).decode('utf8','replace'))[-25:])
print('== INMET'); 
for y in (2025,2026):
    try: r=u.urlopen(u.Request(f'https://portal.inmet.gov.br/uploads/dadoshistoricos/{y}.zip',method='HEAD',headers=UA),timeout=60); print(y,r.status,r.headers.get('content-length'))
    except Exception as e: print(y,e)
