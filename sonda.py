import subprocess,json,re,os,glob,pyogrio,pandas as pd,sys
sys.path.insert(0,'distribuicao'); os.environ['GITHUB_OUTPUT']='/tmp/o'
import listar
for alvo in ('Enel_RJ','DMED'):
    v=next((x for x in listar.V if alvo.lower() in x[2].lower()),None); print('=====',v)
    if not v: continue
    os.system('rm -rf gdb; mkdir gdb'); subprocess.run(['curl','-sSfL','--retry','5','--retry-all-errors','-o','gdb/e.zip',f'https://www.arcgis.com/sharing/rest/content/items/{v[1]}/data']); subprocess.run('cd gdb && unzip -q e.zip',shell=True); g=glob.glob('gdb/**/*.gdb',recursive=True)[0]
    L=[x[0] for x in pyogrio.list_layers(g)]; print(L)
    for k in L:
        if k.upper() in ('SEGCON','CTMT','UNTRAT','UNTRS','UNTRAS','EQTRAT','EQTRS','UNCRMT','UNREMT','EQREMT','UNSEMT','SSDMT','UNTRMT','UNTRD','CONJ','SUB','BAR'):
            i=pyogrio.read_info(g,layer=k,force_feature_count=True); d=pyogrio.read_dataframe(g,layer=k,read_geometry=False,max_features=4000); print('\n##',k,i['features'],list(d.columns)); print(d.head(2).T.to_string(max_colwidth=40)[:2600])
            for c in ('TIP_REGU','P_N_OPE','TIP_UNID','POT_NOM','BANC','SIT_ATIV'):
                if c in d: print(c,d[c].value_counts().head(8).to_dict())
