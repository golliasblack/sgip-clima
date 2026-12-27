exec(open('/tmp/m5.py').read().split("if __name__")[0])
import os
INI=sys.argv[1]; N=int(sys.argv[2]); info=json.loads(sys.argv[3]); U=base('2026-11-01'); tv=((d.h>=INI)&(d.h<'2026-11-01')).values
m=lgb.train({**PP,'objective':'poisson'},lgb.Dataset(d.loc[tv,FT],(K/U)[tv],weight=(U/U.mean())[tv]),N); q=m.predict(d.loc[tv,FT]); cal=float(K[tv].sum()/(q*U[tv]).sum()); print('cal',cal,tv.sum())
def arv(t):
    F,Cc,E,Dd,V,Z=[],[],[],[],[],[]
    def no(n):
        if 'leaf_value' in n: V.append(round(n['leaf_value'],5)); return ~(len(V)-1)
        i=len(F); F.append(n['split_feature']); Cc.append(float('%.7g'%n['threshold'])); E.append(0); Dd.append(0); Z.append(int(n['default_left']) if n['missing_type']=='NaN' else int(0<=n['threshold'])); E[i]=no(n['left_child']); Dd[i]=no(n['right_child']); return i
    no(t['tree_structure']); return dict(f=F,c=Cc,e=E,d=Dd,v=V,z=Z)
J=dict(versao='2026-12-26',saida='exp',cal=round(cal,4),pesos=[.35,.32,.24,.2,.18,.16,.15,.14,.13,.12,.11,.1,.09,.07,.05,.03],**info,arvores=[arv(t) for t in m.dump_model()['tree_info']])
json.dump(J,open('/home/claude/novo/faltas.json','w'),separators=(',',':'),ensure_ascii=False); print(os.path.getsize('/home/claude/novo/faltas.json'))
# paridade: uma célula, 12 dias
z=pd.read_parquet('/tmp/d5r/clima.parquet'); a,o=-23,-44; k=d[(d.cla==a)&(d.clo==o)]
if not len(k): a,o=int(d.cla.iloc[-1]),int(d.clo.iloc[-1]); k=d[(d.cla==a)&(d.clo==o)]
z=z[(z.cla==a)&(z.clo==o)]; z['time']=pd.to_datetime(z.time); z=z[(z.time>='2026-10-01')&(z.time<'2026-10-13')].sort_values('time'); k=k[(k.h>='2026-10-07')&(k.h<'2026-10-13')].sort_values('h'); nn=lambda x:[None if pd.isna(v) else float(v) for v in x]
json.dump(dict(la=a,lo=o,s=dict(t=[str(x)[:16].replace(' ','T') for x in z.time],temp=nn(z.temperature_2m),ur=nn(z.relative_humidity_2m),chuva=nn(z.precipitation),raj=nn(z.wind_gusts_10m),dir=nn(z.wind_direction_10m),cape=nn(z.cape),cod=nn(z.weather_code),pr=nn(z.surface_pressure),solo=nn(z.soil_moisture_0_to_7cm),li=nn(z.lifted_index)),h=[str(x)[:16].replace(' ','T') for x in k.h],q=[float(x) for x in m.predict(k[FT])*cal]),open('/tmp/parf.json','w'))
