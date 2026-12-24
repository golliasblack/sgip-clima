"""Confere a posição de cada usina do cadastro da ANEEL e corrige as que estão no lugar errado.
Fontes: SIGA (nome, dono, município), OpenStreetMap (usinas, indústrias, limites municipais) e BDGD (ponto de conexão, pelo código CEG)."""
import json, gzip, csv, io, re, math, glob, unicodedata, collections, shapely, numpy as np
ch = lambda s: ''.join(x for x in unicodedata.normalize('NFD', s or '') if not unicodedata.combining(x)).lower()
km = lambda a, b: 111.2 * math.hypot(a[0] - b[0], (a[1] - b[1]) * math.cos(math.radians(a[0])))
arq = json.load(open('usinas.json')); U = arq['u']; ant = {k: v for k, v in arq.get('orig', {}).items()}
for u in U:
    if u[0] in ant: u[6], u[7] = ant[u[0]]
S = {r['IdeNucleoCEG']: r for r in csv.DictReader(io.StringIO(gzip.open('/tmp/siga.csv.gz').read().decode('utf8', 'replace').lstrip('\ufeff')), delimiter=';')}
cid = json.load(open('cidades.json')); sede = {(ch(c[1]), c[2]): (c[3], c[4]) for c in cid}; codsede = {str(c[0]): (c[3], c[4]) for c in cid}; codn = {(ch(c[1]), c[2]): str(c[0]) for c in cid}
mun = {}
for g, n, w in json.load(gzip.open('/tmp/mun.json.gz')):
    p = shapely.from_wkt(w)
    if not g:
        k = [c for c in cid if ch(c[1]) == ch(n) and p.contains(shapely.Point(c[4], c[3]))]; g = str(k[0][0]) if k else None
    if g: mun[g] = p if g not in mun else mun[g].union(p)
PARA = set('ute uhe pch cgh ufv eol utn uta usina usinas termica termeletrica termoeletrica hidreletrica solar fotovoltaica eolica eolico parque complexo central geradora antiga antigo de da do das dos e em para com a o s sa ltda me epp eireli cia companhia industria industrial industrias comercio comercial brasil brasileira energia energetica energias eletrica geracao gerador geradores participacoes grupo unidade fabrica filial matriz ltd spe i ii iii iv v vi vii viii ix x reg ape pie apecom agroindustrial agricola alimentos cooperativa produtos sociedade empresa servicos norte sul leste oeste nova novo santa santo sao rio brasileiro municipio prefeitura engenharia transportes aterro sanitario biogas bio acucar alcool etanol papel celulose madeiras madeira mineracao minerio hospital shopping center centro supermercados supermercado distribuicao distribuidora nacional internacional importacao exportacao'.split())
tok = lambda s: {t for t in re.findall(r'[a-z0-9]+', ch(s)) if t not in PARA and len(t) > 2 and not t.isdigit()}
O = json.load(gzip.open('/tmp/osm.json.gz')); F = []
if glob.glob('/tmp/osm2.json.gz'): O += [x[:4] + [{**x[4], 'extra': 1}] for x in json.load(gzip.open('/tmp/osm2.json.gz'))]
for i, la, lo, tam, p in O:
    if str(i).startswith('w') and False: continue
    fonte = p.get('plant:source') or p.get('generator:source') or ''; tipo = {'hydro': 0, 'wind': 3, 'solar': 4, 'nuclear': 2}.get(fonte.split(';')[0], 1 if fonte else None); us = p.get('power') in ('plant', 'generator')
    ind = us or p.get('landuse') == 'industrial' or p.get('man_made') == 'works' or p.get('building') == 'industrial' or 'industrial' in p or 'extra' in p
    if 'extra' in p:
        n0 = ch(p.get('name')); cat = 'compra' if p.get('shop') in ('mall', 'supermarket', 'wholesale', 'department_store') or 'shopping' in n0 else 'hosp' if p.get('amenity') == 'hospital' else 'ind' if p.get('landuse') in ('industrial', 'quarry', 'landfill') or p.get('man_made') in ('works', 'wastewater_plant', 'water_works') or p.get('building') in ('industrial', 'factory') or p.get('office') == 'company' or re.search(r'\b(usina|ute|mina|mineracao|fabrica|frigorifico|siderurgica|laticinios?|industria)\b', n0) else None
        if not cat or re.search(r'\b(estrada|vila|bairro|condominio|residencial|loteamento|rua|avenida|escola|igreja|estacao|praca|pousada|hotel|ponte|posto|pedagio|cemiterio|clube|campo de|assentamento|casa d)', n0): continue
    else: cat = 'ind'
    if not ind and not re.search(r'\b(usina|ute|aterro)\b', ch(p.get('name'))): continue
    nm = ' '.join(str(p.get(k, '')) for k in ('name', 'alt_name', 'official_name', 'old_name', 'short_name')); F.append((la, lo, tam, tok(nm), tok(str(p.get('operator', '')) + ' ' + str(p.get('owner', ''))), tipo, us, p.get('name') or '', ch(nm), 'extra' in p, cat))
T = shapely.STRtree([shapely.Point(f[1], f[0]) for f in F]); df = collections.Counter(t for f in F for t in f[3] | f[4]); N = len(F); idf = lambda t: math.log(N / (1 + df[t]))
ug = {}
for f in glob.glob('/tmp/ug/*.json'):
    for r in json.load(open(f))[0]:
        m = re.search(r'\.(\d{6})-', r[0])
        if m and r[2]: ug.setdefault(m[1], []).append(r)
def municipios(u):
    r = S.get(u[0]); L = [codn.get((ch(a.rsplit(' - ', 1)[0]), a.rsplit(' - ', 1)[1][:2])) for a in re.split(r',\s*|;\s*', r['DscMuninicpios']) if ' - ' in a] if r else []
    return [c for c in dict.fromkeys(L + [codn.get((ch(u[4]), u[3]))]) if c]
ROM = dict(zip('i ii iii iv v vi vii viii ix x'.split(), range(1, 11)))
nums = lambda s: {ROM.get(t, int(t) if t.isdigit() else 0) for t in re.findall(r'[a-z0-9]+', ch(re.sub(r'\(.*?\)', '', s))) if t.isdigit() or t in ROM} - {1}
# coincidências de nome conferidas à mão que não são a mesma usina
NAO = {('Cargil Três Lagoas', 'Usina Termelétrica Luis Carlos Prestes'), ('Santa Rosa', 'Rosa S/A'), ('MA AUTOMOTIVE', 'BENTELER AUTOMOTIVE'), ('Santo Antônio do Jacuí', 'Pequena Central Hidrelétrica Cotovelo do Jacuí'), ('Shopping Nova Iguaçu', 'Niturvia'), ('Shopping Nova América', 'Città Office Mall')}
def nomes(u):
    r = S.get(u[0]) or {}; return tok(u[1]) | tok(' '.join(re.findall(r'para (.*?)(?:\(|;|$)', r.get('DscPropriRegimePariticipacao', ''))))
res = {}; cont = collections.Counter(); linhas = []
for u in U:
    pos = (u[6], u[7]); r = S.get(u[0]) or {}; ms = municipios(u); P = [mun[m] for m in ms if m in mun]; area = shapely.union_all(P) if P else None; pt = shapely.Point(pos[1], pos[0]); fora = area.distance(pt) * 108 if area is not None else 0
    ds = min([km(pos, codsede[m]) for m in ms if m in codsede] or [99]); raio = 6 if u[2] in (0, 3) else 3
    nome = tok(re.sub(r'\(.*?\)', '', u[1])) | tok(' '.join(re.findall(r'\((?:antig[ao])?(.*?)\)', u[1], re.I))); dono = tok(' '.join(re.findall(r'para (.*?)(?:\(|;|$)', r.get('DscPropriRegimePariticipacao', ''))))
    # dentro de uma área industrial/usina mapeada?
    perto = [F[i] for i in T.query(pt.buffer(.06)) if km(pos, F[i][:2]) <= max(.35, F[i][2] * .6)]; em_ind = any(f[6] and (f[5] is None or f[5] == u[2]) or f[2] > .15 and u[2] == 1 and not f[9] for f in perto)
    motivo = 'municipio' if fora > (12 if u[2] in (0, 3) else 5) else 'centro' if u[2] in (1, 4) and ds < 2.5 and not em_ind else None
    tm = {t for m0 in ms for t in tok(next((c[1] for c in cid if str(c[0]) == m0), ''))} if ms else set()
    cand = []
    if area is not None:
        for i in T.query(area.buffer(raio / 108)):
            f = F[i]
            if f[6] and f[5] is not None and f[5] != u[2]: continue
            if not f[6] and u[2] != 1: continue
            if u[2] != 0 and re.search(r'\b(pch|uhe|cgh|hidreletrica)\b', f[8]) or u[2] not in (3, 4) and re.search(r'\b(ufv|solar|eolic|fotovoltaic)', f[8]): continue
            if re.search(r'\b(transportes?|viacao|expresso|tower|office tower|logistica|ceagesp|polo industrial|estacao)\b', f[8]) or (u[1], f[7]) in NAO: continue
            if re.search(r'shopping|hospital', ch(u[1])) and f[10] == 'ind': continue
            if f[10] == 'compra' and not re.search(r'shop|mercad|atacad|carrefour|walmart|extra|sonda|plaza|mall', ch(u[1])) or f[10] == 'hosp' and 'hosp' not in ch(u[1]): continue
            if u[2] == 0 and (nums(u[1]) != nums(f[7]) or u[1] == 'Lageado'): continue
            comum = nome & f[3]; us = f[6] or re.search(r'\b(usina|ute|termeletrica|termoeletrica|destilaria)\b', f[8]); comum = comum if us or comum - tm else set(); cd = (dono & (f[3] | f[4])) - comum; pn = sum(map(idf, nome)) or 1; po = sum(map(idf, dono)) or 1; a = sum(map(idf, comum)); b = sum(map(idf, cd)); sc = max(a / pn if a > 5 else 0, .9 * b / po if b > 5 else 0) + (.15 if f[6] and f[5] == u[2] else 0) + (.1 if comum and cd else 0)
            if area.distance(shapely.Point(f[1], f[0])) * 108 > raio: continue
            if not comum and (f[9] or not motivo): continue
            if sc >= .5: cand.append((sc, f))
    cand.sort(key=lambda x: (-round(x[0], 2), km(pos, x[1][:2]))); C = cand[0] if cand else None
    b = None
    for x in ug.get(u[0], []):
        q = shapely.Point(x[2][1], x[2][0])
        if area is not None and area.distance(q) * 108 <= 2: b = tuple(x[2]); break
    db = min([km(b, codsede[m]) for m in ms if m in codsede] or [99]) if b else None
    novo = src = None
    if C and C[0] >= (.6 if motivo == 'municipio' else .75) and not (motivo is None and (em_ind or km(pos, C[1][:2]) < max(1.2, C[1][2]))) and (motivo or u[2] == 1 or u[2] == 0 and C[1][6] and km(pos, C[1][:2]) > 4 or u[2] == 4 and km(pos, C[1][:2]) > max(10, 3 * C[1][2])):
        # havendo mais de um lugar com o mesmo nome, só vale se um for claramente melhor ou o ponto de conexão apontar
        riv = [c for c in cand[1:] if c[0] > C[0] - .1 and km(c[1][:2], C[1][:2]) > 1.5]
        if riv and b: C = min([C] + riv, key=lambda c: km(b, c[1][:2])); riv = [] if km(b, C[1][:2]) < 3 else riv
        if not riv: novo, src = C[1][:2], 'osm:' + C[1][7]
    if not novo and motivo and b and (db > 1.2 or motivo == 'municipio') and km(pos, b) > .5: novo, src = b, 'bdgd'
    if novo and km(pos, novo) < .5: novo = None
    est = 'ok' if not motivo and not novo else 'corrigida' if novo else 'aproximada'; cont[(u[2], est)] += 1
    if est != 'ok': res[u[0]] = [est, novo, src, motivo, round(km(pos, novo), 1) if novo else None, round(ds, 1), round(fora, 1), round(C[0], 2) if C else None]; linhas.append((u, res[u[0]]))
base = lambda u: re.sub(r'[\s\-]+([ivxl]+|\d+)?[\s\-]*[a-z]?$', '', ch(re.sub(r'\(.*?\)', '', u[1])).strip()); irm = collections.defaultdict(list)
for u in U:
    if u[2] in (3, 4): irm[(u[2], base(u))].append(u)
for u, x in linhas:
    if x[0] != 'aproximada' or u[2] not in (3, 4): continue
    v = [z for z in irm[(u[2], base(u))] if z is not u]; aqui = [z for z in v if km((u[6], u[7]), (z[6], z[7])) < 20]; bons = [z for z in v if z[0] not in res and z[3] == u[3]]
    if len(aqui) >= 2 and x[6] < 60: x[0] = 'ok'; del res[u[0]]
    elif bons:
        c = (float(np.median([z[6] for z in bons])), float(np.median([z[7] for z in bons]))); d0 = km((u[6], u[7]), c)
        if d0 > 5: x[:3] = ['corrigida', (round(c[0], 5), round(c[1], 5)), 'irmas:' + bons[0][1]]; x[4] = round(d0, 1)
        else: x[0] = 'ok'; del res[u[0]]
cont = collections.Counter((u[2], res[u[0]][0] if u[0] in res else 'ok') for u in U)
json.dump(sorted({t for u, x in linhas if x[0] == 'aproximada' and u[2] in (0, 1) for t in nomes(u)}), open('/tmp/loc/tokens.json', 'w'))
print(dict(cont)); json.dump(res, open('/tmp/loc/res.json', 'w'), ensure_ascii=False)
if __name__ == '__main__':
    import random, sys
    random.seed(2); k = [x for x in linhas if x[1][0] == 'corrigida']; print(len(k), collections.Counter((x[1][2][:4], x[1][3]) for x in k)); print('MW corrigidos', sum(x[0][5] for x in k))
    if '-v' in sys.argv:
        for u, x in sorted(k, key=lambda z: z[1][7] or 0): print(u[1][:34], '|', u[4], u[3], u[5], 'MW t', u[2], '|', x[2][:44], x[3], x[4:], '|', (S[u[0]]['DscPropriRegimePariticipacao'] if u[0] in S else '')[9:50])

    if '--gravar' in sys.argv:
        arq['orig'] = {}; arq['loc'] = {}
        for u in U:
            x = res.get(u[0])
            if not x: continue
            if x[0] == 'corrigida': arq['orig'][u[0]] = [u[6], u[7]]; u[6], u[7] = round(x[1][0], 4), round(x[1][1], 4); arq['loc'][u[0]] = ['d' if x[2] == 'bdgd' else 'v' if x[2].startswith('irmas') else 'o', x[4]]
            else: arq['loc'][u[0]] = ['a', 'm' if x[3] == 'municipio' else 'c']
        json.dump(arq, open('usinas.json', 'w'), ensure_ascii=False, separators=(',', ':')); print('gravado', len(arq['orig']), 'corrigidas', len(arq['loc']) - len(arq['orig']), 'aproximadas')
