"""A carga por estado do ONS (verificada / programada) antecipa ou confirma falta de energia? Validação cruzada por semanas, julho a outubro de 2026."""
import pandas as pd, numpy as np, lightgbm as lgb, json, sys
d = pd.read_parquet('/tmp/d.parquet'); d['p'] = np.load('/tmp/pred2.npz')['c']; d = d[d.h >= '2026-07-01']
cid = {c[0]: c for c in json.load(open('cidades.json'))}; m = json.load(open('municipios.json'))['m']
R = [(int(np.floor(cid[x[0]][3] + .5)), int(np.floor(cid[x[0]][4] + .5)), cid[x[0]][2], x[4]) for x in m if x[0] in cid]
uf = pd.DataFrame(R, columns=['cla', 'clo', 'uf', 'n']).groupby(['cla', 'clo', 'uf']).n.sum().reset_index().sort_values('n').drop_duplicates(['cla', 'clo'], keep='last')
AR = dict(RJ='RJ', SP='SP', MG='MG', ES='ES', GO='GO', DF='DF', MT='MT', MS='MS', AC='AC', RO='RO', PR='PR', SC='SC', RS='RS', BA='BASE', SE='BASE', AL='ALPE', PE='ALPE', PB='PBRN', RN='PBRN', CE='CE', PI='PI', PA='PA', MA='MA', TO='TON', AM='AM', AP='AP', RR='RR')
d = d.merge(uf[['cla', 'clo', 'uf']], on=['cla', 'clo']); d['a'] = d.uf.map(AR); d['f'] = d.y * d.t; d['e'] = d.p * d.t; d['b'] = d.groupby(['cla', 'clo']).y.transform('mean') * d.t
g = d.groupby(['a', 'h'])[['f', 'e', 'b', 't']].sum().reset_index()
c = pd.read_csv('/tmp/carga.csv.gz', names=['k', 'a', 'r', 'v', 's', 'co']); c['r'] = pd.to_datetime(c.r) - pd.Timedelta(hours=3); c['h'] = (c.r - pd.Timedelta(minutes=1)).dt.floor('h')
w = c.drop_duplicates(['k', 'a', 'r']).pivot_table(index=['a', 'r', 'h'], columns='k', values='v').reset_index(); w = w[(w.v > 0) & (w.p > 0)]; w['x'] = np.log(w.v / w.p).clip(-.6, .6); w = w.sort_values(['a', 'r']); G = w.groupby('a').x
w['x0'] = w.x - G.transform(lambda s: s.shift(2).rolling(8, min_periods=3).median()); w['q1'] = w.x - G.shift(1); w['q2'] = w.x - G.shift(2); w['dia'] = w.x - G.shift(48); w['min3'] = G.transform(lambda s: s.diff().rolling(6, min_periods=2).min())
hx = w.groupby(['a', 'h']).agg(x=('x', 'last'), x0=('x0', 'last'), q1=('q1', 'min'), q2=('q2', 'min'), dia=('dia', 'last'), min3=('min3', 'last')).reset_index(); g = g.merge(hx, on=['a', 'h'], how='inner').sort_values(['a', 'h']); F = ['x', 'x0', 'q1', 'q2', 'dia', 'min3']
print(len(g), g.a.nunique(), 'áreas'); g['razao'] = g.f / g.e
print('correlação (postos) com excesso sobre a previsão:', {k: round(g[k].corr(np.log(g.razao.clip(.05, 50)), method='spearman'), 3) for k in F})
g['wk'] = g.h.dt.dayofyear // 7
g['x7'] = np.nan
med = w.groupby('a').x.transform(lambda s: s.shift(1).rolling(336, min_periods=48).median()); dp = w.groupby('a').x.transform(lambda s: (s - s.shift(1).rolling(336, min_periods=48).median()).abs().shift(1).rolling(336, min_periods=48).median()); w['x7'] = w.x - med; w['z7'] = w.x7 / (1.48 * dp + .01)
q = w.groupby(['a', 'h']).agg(x7=('x7', 'last'), z7=('z7', 'last')).reset_index(); g = g.drop(columns='x7').merge(q, on=['a', 'h']); F = ['x0', 'q1', 'q2', 'x7', 'z7', 'min3']
DV = lambda y, q, t: t * 2 * (np.where(y > 0, y * np.log(np.maximum(y, 1e-12) / q), 0) - (y - q))
def prova(z, H, nome):
    z = z.copy()
    for k in F: z[k] = z.groupby('a')[k].shift(H)
    z = z.dropna(subset=F); y, q, t, b = (z.f / z.t).values, (z.e / z.t).values, np.minimum(z.t.values, 5e6), (z.b / z.t).values; o = np.zeros(len(z)); pb = o.copy()
    for k in range(5):
        tr, te = (z.wk % 5 != k).values, (z.wk % 5 == k).values; s = np.sum((t * y)[tr]) / np.sum((t * q)[tr]); pb[te] = q[te] * s
        M = lgb.train(dict(objective='poisson', num_leaves=6, learning_rate=.03, min_data_in_leaf=200, lambda_l2=20, verbose=-1, seed=1, monotone_constraints=[-1, -1, -1, -1, -1, -1]), lgb.Dataset(z[F][tr], (y / (q * s))[tr], weight=(t * q)[tr]), 150); o[te] = pb[te] * M.predict(z[F][te])
    A, B, C = DV(y, pb, t), DV(y, o, t), DV(y, b, t); T = pd.DataFrame(dict(wk=z.wk.values, A=A, B=B, C=C)).groupby('wk').sum(); r = np.random.default_rng(1); bs = [(lambda S: 100 * (S.A.sum() - S.B.sum()) / S.C.sum())(T.iloc[r.integers(0, len(T), len(T))]) for _ in range(800)]
    print(f'{nome:34s} {H} h  clima {100*(1-A.sum()/C.sum()):5.1f}%  com carga {100*(1-B.sum()/C.sum()):5.1f}%  ganho {100*(A.sum()-B.sum())/C.sum():5.2f} pontos, intervalo 90% [{np.quantile(bs,.05):.2f}; {np.quantile(bs,.95):.2f}], semanas melhores {int((T.B<T.A).sum())}/{len(T)}')
ev = (g.a == 'RJ') & (g.h >= '2026-07-27') & (g.h < '2026-08-06')
for H in (0, 1, 3): prova(g, H, 'tudo'); prova(g[~ev], H, 'sem a tempestade do RJ')
# regra simples: carga muito abaixo do programado e do habitual
for lim in (-.06, -.1, -.15, -.2):
    for zl in (-3, -5): k = (g.x7 < lim) & (g.z7 < zl); print(f'queda > {-100*lim:.0f}% e z < {zl}: {k.sum()} horas, {g[k].a.nunique()} áreas, excesso médio sobre a previsão {g[k].f.sum()/g[k].e.sum():.2f} (mediana {g[k].razao.median():.2f}), sem o RJ de julho {g[k&~ev].f.sum()/max(1,g[k&~ev].e.sum()):.2f}')
print('referência: razão geral', round(g.f.sum()/g.e.sum(),2))
g['cl'] = g.e / g.b; g['real'] = g.f / g.b; print('acima de 3x a média em', round(100 * (g.real >= 3).mean(), 1), '% das horas')
for lim in (-.1, -.15, -.2):
    for zl in (-2, -3, -4):
        for cl in (0, 1.2, 2):
            k = (g.x7 < lim) & (g.z7 < zl) & (g.cl >= cl) & (g.h.dt.month > 0); c0 = (g.cl >= cl); dias = g[k].groupby([g.a, g.h.dt.date]).size()
            if k.sum() >= 10: print(f'queda>{-100*lim:.0f}% z<{zl} clima>={cl}: {k.sum()} h em {len(dias)} dias-área; >=2x {100*(g[k].real>=2).mean():.0f}%, >=3x {100*(g[k].real>=3).mean():.0f}% (só clima: {100*(g[c0].real>=2).mean():.0f}%, {100*(g[c0].real>=3).mean():.0f}%); áreas {g[k].a.value_counts().head(5).to_dict()}')
