"""Perturbações do ONS desde 2007 e quedas súbitas de usinas (disponibilidade sincronizada e geração, hora a hora)."""
import json, subprocess, os, io, pandas as pd, numpy as np
os.makedirs('s',exist_ok=True)
def g(x):
    r=subprocess.run(['curl','-sSfL','--retry','6','--retry-all-errors','-m','400',x],capture_output=True); return r.stdout if r.returncode==0 else b''
b=g('https://ons-aws-prod-opendata.s3.amazonaws.com/dataset/interrupcao_carga/INTERRUPCAO_CARGA.csv'); open('s/perturbacoes.csv','wb').write(b); d=pd.read_csv(io.BytesIO(b),sep=';'); print(d.shape); print(d.tail(5).to_string()); d['y']=d.din_interrupcaocarga.str[:4]; print(d.groupby('y').agg(n=('cod_perturbacao','nunique'),mw=('val_cargainterrompida_mw','sum')).to_string()); print(d.groupby(['id_estado']).cod_perturbacao.nunique().sort_values(ascending=False).head(30).to_dict()); print(d.flg_envolveuredebasica.value_counts().to_dict())
open('s/dfd.csv','wb').write(g('https://ons-aws-prod-opendata.s3.amazonaws.com/dataset/ind_qualid_dfd_evento/IND_QUALID_DFD_EVENTO.csv'))
T=[]; G=[]
r=json.loads(g('https://dados.ons.org.br/api/3/action/package_show?id=disponibilidade_usina'))['result']['resources']; U=[x['url'] for x in r if x['format'].lower()=='csv']; print(len(U),U[0])
for x in U:
    b=g(x)
    if len(b)<500: print('vazio',x); continue
    try:
        d=pd.read_csv(io.BytesIO(b),sep=';'); d.columns=[c.strip().lower() for c in d.columns]; d['h']=pd.to_datetime(d.din_instante); d=d.sort_values(['id_ons','h']); q=d.groupby('id_ons'); d['a']=q.val_dispsincronizada.shift(1); d['op']=q.val_dispoperacional.shift(1); d['dh']=(d.h-q.h.shift(1)).dt.total_seconds()/3600
        # desligamento forçado: some potência sincronizada e também a disponível, de uma hora para a outra
        k=d[(d.dh==1)&(d.a-d.val_dispsincronizada>=100)&(d.op-d.val_dispoperacional>=100)]; T.append(k[['id_subsistema','id_estado','nom_usina','id_tipousina','h','a','val_dispsincronizada','op','val_dispoperacional']])
    except Exception as e: print(x,repr(e)[:120])
t=pd.concat(T); t.to_csv('s/quedas_usinas.csv',index=False); print(len(t)); print(t.id_tipousina.value_counts().to_dict(),t.h.min(),t.h.max()); print(t.tail(8).to_string())
