import requests,json
S=requests.Session(); S.headers['User-Agent']='SGIP-Clima pesquisa (github.com/golliasblack/sgip-clima)'
b='https://www.cemig.com.br/wp-json/api-form-mapa-fornecimento'
for k in ('-summary','-last-update','-durations',''):
    r=S.post(b+k+'/v1/send-form',timeout=60); t=r.text; print('\n#',k,r.status_code,len(t),t[:900])
    if k=='-summary':
        d=r.json()['dados']; print(len(d),d[:3]); print({x:type(y).__name__ for x,y in d[0].items()})
