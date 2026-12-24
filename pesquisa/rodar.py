import requests,re,json
S=requests.Session(); S.headers['User-Agent']='SGIP-Clima pesquisa (github.com/golliasblack/sgip-clima)'
j=S.get('https://www.cemig.com.br/wp-content/themes/cemig-theme/assets/js/blocks/bloco-mapa-fornecimento-energia.js',timeout=60).text
print(len(j)); 
for m in re.finditer(r'(fetch|ajax|XMLHttpRequest|FormData|append\(|nonce|send-form|JSON\.stringify)',j): pass
i=[m.start() for m in re.finditer(r'fetch\(|\$\.ajax|jQuery\.ajax',j)]; print(i)
for k in i[:8]: print('\n>>',re.sub(r'\s+',' ',j[max(0,k-500):k+700]))
h=S.get('https://www.cemig.com.br/mapa-de-fornecimento-de-energia/',timeout=60).text
for m in re.finditer(r'api-form-mapa-fornecimento',h): print('\n--',re.sub(r'\s+',' ',h[max(0,m.start()-300):m.start()+200])[:500]); break
r=S.get('https://radar.ambarenergia-am.com.br/robots.txt',timeout=30); print(r.status_code,r.text[:200])
a=S.get('https://radar.ambarenergia-am.com.br/interrupcoes-energia',timeout=30); print(a.status_code,len(a.text),a.text[:1500]); 
for s in re.findall(r'src="([^"]+\.js)"',a.text)[:6]:
    u=requests.compat.urljoin(a.url,s); t=S.get(u,timeout=40).text; print(u,len(t),sorted(set(re.findall(r'["\'`](/?(?:api|v1)[^"\'`\s]{2,80})',t)))[:30],sorted(set(re.findall(r'https?://[^"\'`\s]{5,90}',t)))[:20])
