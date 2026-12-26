import urllib.request as u, json, re, subprocess, io, csv, os
UA={'user-agent':'sgip-clima (github.com/golliasblack/sgip-clima)'}
def g(x,t=120):
    for i in range(6):
        r=subprocess.run(['curl','-sSfL','--retry','4','--retry-all-errors','-m',str(t),'-A',UA['user-agent'],x],capture_output=True)
        if r.returncode==0: return r.stdout
    print('ERRO',x[:140],r.stderr[:200]); return b''
for k in ['ind_qualid_dfd_evento','classificacao-evt','ind_qualid_dfd_meano','ind_confiarb_ciper','ind_confiarb_energianaosuprida','ind_confiarb_atls']:
    d=json.loads(g('https://dados.ons.org.br/api/3/action/package_show?id='+k) or b'{}').get('result')
    if not d: continue
    r=[x for x in d['resources'] if x['format'].lower()=='csv']; print('\n##',k,'|',(d.get('notes') or '')[:400].replace('\n',' '),len(r)); b=g(r[-1]['url']); print(len(b),b.count(b'\n')); print(b[:900].decode('utf8','replace')); print(b[-500:].decode('utf8','replace'))
for k in ['desempenho-das-concessionarias-de-transmissao','ocorrencias-emergenciais-nas-redes-de-distribuicao','evento-situacao-de-emergencia','interrupcoes-de-energia-eletrica-nas-redes-de-distribuicao','indicadores-de-conformidade-do-nivel-de-tensao-em-regime-permanente']:
    d=json.loads(g('https://dadosabertos.aneel.gov.br/api/3/action/package_show?id='+k) or b'{}').get('result')
    if not d: continue
    print('\n##',k,(d.get('notes') or '')[:500].replace('\n',' '))
    for r in d['resources']: print('  ',r['format'],r['name'],r.get('size'),r['url'])
    for r in d['resources']:
        if 'desempenho' in k and r['format'].upper()=='CSV':
            b=g(r['url'],300); open('/tmp/x_'+r['name'][:20].replace('/','_')+'.csv','wb').write(b); print(r['name'],len(b),b.count(b'\n')); print(b[:2500].decode('latin1')); print(b[-1500:].decode('latin1'))
