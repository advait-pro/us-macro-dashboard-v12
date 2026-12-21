"""World trade data for the Global trade tab, from CEPII's BACI database (UN Comtrade, reconciled between the two sides
of each trade). BACI comes out once a year, usually in late January, so this is run by hand, not in the nightly update.

    pip install polars
    python3 tools/trade/build_world_trade.py BACI_HS12_V202601.zip path/to/world-atlas/package

BACI: https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37 (Etalab Open Licence 2.0: free use with credit).
Outlines: world-atlas on npm (Natural Earth, public domain).

Writes site/data/world-energy.json (crude oil, refined products and LNG between countries), site/data/trade/<ISO3>.json
(each large trading country's goods trade by partner and product group), site/data/trade/index.json and site/data/world-map.json.
"""
import io
import json
import math
import os
import re
import sys
import zipfile

import polars as pl

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'site', 'data')
GROUPS = [('food', 'Food and farm goods', range(1, 25)), ('ores', 'Ores and minerals', range(25, 27)), ('fuel', 'Oil, gas and other fuels', range(27, 28)),
          ('chem', 'Chemicals', [28, 29, *range(31, 39)]), ('pharma', 'Medicines', [30]), ('plastic', 'Plastics and rubber', range(39, 41)),
          ('wood', 'Wood, paper and leather', range(41, 50)), ('textile', 'Clothing, textiles and shoes', range(50, 68)), ('gold', 'Gold, gems and jewellery', [71]),
          ('metal', 'Metals, glass and stone', [68, 69, 70, *range(72, 84)]), ('machine', 'Machinery and computers', [84]), ('elec', 'Electronics and electrical', [85]),
          ('cars', 'Cars and other vehicles', [87]), ('transport', 'Planes, ships and trains', [86, 88, 89]), ('other', 'Instruments, furniture and other', range(90, 100))]
FUELS = {'crude': ['270900'], 'products': None, 'lng': ['271111']}  # products: every code under 2710
N_COUNTRIES, N_PARTNERS = 70, 20
NAMES = {'CUW': 'Curaçao', 'BLM': 'Saint Barthélemy', 'DEU': 'Germany', 'BEL': 'Belgium', 'SDN': 'Sudan', 'LUX': 'Luxembourg', 'USA': 'United States', 'KOR': 'South Korea', 'RUS': 'Russia', 'VNM': 'Vietnam', 'IRN': 'Iran', 'S19': 'Taiwan', 'TWN': 'Taiwan', 'GBR': 'United Kingdom', 'VEN': 'Venezuela', 'BOL': 'Bolivia', 'TZA': 'Tanzania',
         'COD': 'DR Congo', 'COG': 'Congo', 'LAO': 'Laos', 'SYR': 'Syria', 'MDA': 'Moldova', 'BRN': 'Brunei', 'TUR': 'Türkiye', 'CZE': 'Czechia', 'ARE': 'United Arab Emirates', 'NLD': 'Netherlands', 'HKG': 'Hong Kong', 'MAC': 'Macao', 'CIV': "Côte d'Ivoire",
         'PRK': 'North Korea', 'DOM': 'Dominican Republic', 'MKD': 'North Macedonia', 'BIH': 'Bosnia and Herzegovina', 'PNG': 'Papua New Guinea', 'TTO': 'Trinidad and Tobago', 'SAU': 'Saudi Arabia', 'CHN': 'China', 'PSE': 'Palestine'}


# In these years BACI filled in the tonnes of US crude trade from the world average price, which undercounts it (by a third
# for heavily discounted Canadian crude). EIA measures the barrels, so its figures are used for US crude in these years.
EIA_YEARS = (2014, 2017, 2018, 2019)
EIA_NAMES = {'Korea': 'South Korea', 'China': 'China', 'Bahama Islands': 'Bahamas', 'Netherlands': 'Netherlands'}


def eia_crude(names):
    """{(year, seller, buyer): tonnes} for US crude trade, from the EIA figures the site already keeps."""
    t = json.load(open(os.path.join(OUT, 'oilgas.json')))['trade']
    code = {v.lower(): k for k, v in names.items()}
    out = {}
    for key, sell in (('imp_by', False), ('exp_all', True)):
        for n, s in t[key].items():
            c = code.get(EIA_NAMES.get(n, n).lower())
            for y in EIA_YEARS:
                v = [x for d, x in s if d.startswith(str(y))]
                if c and len(v) == 12:
                    # barrels to the tonne: heavy Canadian crude 6.85, light US crude 7.6, others 7.33 (from years when both sources agree)
                    out[(y, 'USA', c) if sell else (y, c, 'USA')] = sum(v) / 12 * 365 * 1000 / (7.6 if sell else 6.85 if c == 'CAN' else 7.33)
    return out


def write(name, obj):
    p = os.path.join(OUT, name)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{name}: {os.path.getsize(p) / 1024:.0f} KB')


def main(baci, atlas):
    z = zipfile.ZipFile(baci)
    ver = re.search(r'V(\d{6})', baci).group(1)
    cc = pl.read_csv(z.read(next(n for n in z.namelist() if 'country_codes' in n)), infer_schema_length=0)
    iso = {int(r['country_code']): (r['country_iso3'] if r['country_iso3'] != 'S19' else 'TWN') for r in cc.iter_rows(named=True)}
    names = {}
    for r in cc.iter_rows(named=True):  # a former state shares its code with today's country: keep today's name
        c = iso[int(r['country_code'])]
        if c not in names or '(...' in names[c]:
            names[c] = r['country_name']
    for c, n in names.items():
        for a, b in ((r' \(\.\.\.\d+\)', ''), (r'\bIsds\b', 'Islands'), (r'^Br\. ', 'British '), (r'\bRep\.', 'Republic'), (r'\bDem\.', 'Democratic'), (r'\bN\. ', 'Northern ')):
            n = re.sub(a, b, n)
        names[c] = n
    names.update({k: v for k, v in NAMES.items() if k in names})
    eia = eia_crude(names)
    grp = {ch: k for k, _, chs in GROUPS for ch in chs}
    years, en, goods = [], {}, []
    for n in sorted(x for x in z.namelist() if re.search(r'_Y\d{4}_', x)):
        y = int(re.search(r'_Y(\d{4})_', n).group(1))
        years.append(y)
        d = pl.read_csv(z.read(n), schema_overrides={'k': pl.Utf8, 'q': pl.Utf8, 'v': pl.Utf8}).with_columns(
            pl.col('k').str.zfill(6), pl.col('v').str.strip_chars().cast(pl.Float64, strict=False), pl.col('q').str.strip_chars().cast(pl.Float64, strict=False))
        for f, codes in FUELS.items():
            s = d.filter(pl.col('k').is_in(codes) if codes else pl.col('k').str.starts_with('2710')).group_by('i', 'j').agg(pl.col('v').sum(), pl.col('q').sum()).filter((pl.col('q') > 0) & (pl.col('v') > 0))
            # Reported tonnes are sometimes wrong by a factor of ten or more, which shows as an impossible price per tonne.
            # There the tonnes are worked out from the value at the year's typical price (the median, weighted by value).
            u = s.with_columns((pl.col('v') / pl.col('q')).alias('p')).sort('p')
            typical = u.with_columns(pl.col('v').cum_sum().alias('c')).filter(pl.col('c') >= u['v'].sum() / 2)['p'][0]
            wrong = (pl.col('v') / pl.col('q') < typical / 5) | (pl.col('v') / pl.col('q') > typical * 8)
            fixed = s.filter(wrong)
            s = s.with_columns(pl.when(wrong).then(pl.col('v') / typical).otherwise(pl.col('q')).alias('q')).sort('q', descending=True)
            if f == 'crude' and y in EIA_YEARS:
                s = s.with_columns(pl.Series('q', [eia.get((y, iso[r['i']], iso[r['j']]), r['q']) for r in s.iter_rows(named=True)])).filter(pl.col('q') > 0).sort('q', descending=True)
            tot = s['q'].sum()
            keep = s.filter(pl.col('q') >= max(100_000, tot * 0.0003))
            ex = {iso[r[0]]: round(r[1] / 1e6, 2) for r in s.group_by('i').agg(pl.col('q').sum()).sort('q', descending=True).iter_rows() if r[1] >= 2e5}
            im = {iso[r[0]]: round(r[1] / 1e6, 2) for r in s.group_by('j').agg(pl.col('q').sum()).sort('q', descending=True).iter_rows() if r[1] >= 2e5}
            # [exporter, importer, million tonnes, $ billions]
            en.setdefault(f, {})[str(y)] = {'total': round(tot / 1e6, 1), 'value': round(s['v'].sum() / 1e6, 1), 'shown': round(keep['q'].sum() / tot, 4), 'price': round(typical * 1000), 'fixed': round(fixed['v'].sum() / s['v'].sum(), 4), 'exports': ex, 'imports': im,
                                            'flows': [[iso[r['i']], iso[r['j']], round(r['q'] / 1e6, 2), round(r['v'] / 1e6, 2)] for r in keep.iter_rows(named=True)]}
        g = d.with_columns(pl.col('k').str.slice(0, 2).cast(pl.Int32).replace_strict(grp, default='other').alias('g')).group_by('i', 'j', 'g').agg(pl.col('v').sum()).with_columns(pl.lit(y).alias('y'))
        goods.append(g)
        print(y, d.height, 'rows; EIA pairs', sum(k[0] == y for k in eia), '; crude', en['crude'][str(y)]['total'], 'Mt', flush=True)
    G = pl.concat(goods)
    src = f'CEPII, BACI {ver} (HS 2012), from UN Comtrade'
    write('world-energy.json', {'source': src, 'version': ver, 'years': years, 'names': {k: names[k] for k in sorted({x for f in en.values() for r in f.values() for q in r['flows'] for x in q[:2]} | {k for f in en.values() for r in f.values() for k in (*r['exports'], *r['imports'])})}, 'fuels': en})
    last = G.filter(pl.col('y') == years[-1])
    size = pl.concat([last.select(pl.col('i').alias('c'), 'v'), last.select(pl.col('j').alias('c'), 'v')]).group_by('c').agg(pl.col('v').sum()).sort('v', descending=True).head(N_COUNTRIES)
    index = []
    gk = [k for k, *_ in GROUPS]
    for c, v in size.iter_rows():
        o = {'iso': iso[c], 'name': names[iso[c]], 'years': {}}
        for y in years:
            yo = {}
            sides = {}
            for side, me, other in (('exp', 'i', 'j'), ('imp', 'j', 'i')):
                sides[side] = G.filter((pl.col('y') == y) & (pl.col(me) == c)).select(pl.col(other).alias('p'), 'g', 'v')
            # the same partners on both sides, so that exports and imports can be added up partner by partner: the largest
            # customers, the largest suppliers and the largest by both together
            rank = lambda t: t.group_by('p').agg(pl.col('v').sum()).sort('v', descending=True).head(N_PARTNERS)['p'].to_list()  # noqa: E731
            top = {*rank(sides['exp']), *rank(sides['imp']), *rank(pl.concat(list(sides.values())))}
            for side, s in sides.items():
                m = {}
                for r in s.iter_rows(named=True):
                    k = iso[r['p']] if r['p'] in top else '_'
                    m.setdefault(k, [0.0] * len(gk))[gk.index(r['g'])] += r['v']
                # partner -> $ millions by product group, largest partner first, the rest under "_"
                yo[side] = {k: [round(x / 1000) for x in m[k]] for k in [*sorted((k for k in m if k != '_'), key=lambda k: -sum(m[k])), *(['_'] if '_' in m else [])]}
            o['years'][str(y)] = yo
        write(f'trade/{iso[c]}.json', o)
        index.append([iso[c], names[iso[c]], round(v / 1e6)])
    world = G.group_by('y').agg(pl.col('v').sum()).sort('y')
    bg = G.group_by('y', 'g').agg(pl.col('v').sum())
    write('trade/index.json', {'source': src, 'version': ver, 'years': years, 'groups': [[k, n] for k, n, _ in GROUPS], 'countries': sorted(index, key=lambda x: x[1]),
                               'names': {iso[c]: names[iso[c]] for c in sorted({*G['i'].unique().to_list(), *G['j'].unique().to_list()})},
                               'world': {str(r['y']): round(r['v'] / 1e6) for r in world.iter_rows(named=True)},
                               'worldGroups': {str(y): [round((bg.filter((pl.col('y') == y) & (pl.col('g') == k))['v'].sum() or 0) / 1e6) for k in gk] for y in years}})
    world_map(atlas, {v: k for k, v in iso.items()}, iso)


def world_map(atlas, code_of, iso):
    """Country outlines in the Natural Earth projection as SVG paths, and a point for each country."""
    def proj(lon, lat):
        l, p = math.radians(lon), math.radians(lat)
        p2 = p * p
        x = l * (0.8707 - 0.131979 * p2 + p2 * p2 * p2 * p2 * (-0.013791 + p2 * (0.003971 - 0.001529 * p2)))
        y = p * (1.007226 + p2 * (0.015085 + p2 * p2 * p2 * (-0.044475 + 0.028874 * p2 - 0.005916 * p2 * p2)))
        return x, y
    k = 1000 / (2 * proj(180, 0)[0])
    top = proj(0, 84)[1]
    P = lambda q: (round(500 + proj(*q)[0] * k, 1), round((top - proj(*q)[1]) * k, 1))  # noqa: E731

    def read(name):
        t = json.load(open(os.path.join(atlas, name)))
        (sx, sy), (tx, ty) = t['transform']['scale'], t['transform']['translate']
        arcs = []
        for a in t['arcs']:
            x = y = 0
            pts = []
            for dx, dy in a:
                x, y = x + dx, y + dy
                pts.append((x * sx + tx, y * sy + ty))
            arcs.append(pts)

        def ring(ids):
            out = []
            for i in ids:
                a = arcs[i] if i >= 0 else arcs[~i][::-1]
                out += a[1:] if out else a
            return out
        for g in t['objects']['countries']['geometries']:
            polys = [g['arcs']] if g['type'] == 'Polygon' else g.get('arcs', [])
            yield g.get('id'), g['properties']['name'], [[ring(r) for r in poly] for poly in polys]

    def area_c(r):
        a = cx = cy = 0
        for (x0, y0), (x1, y1) in zip(r, r[1:] + r[:1]):
            w = x0 * y1 - x1 * y0
            a, cx, cy = a + w, cx + (x0 + x1) * w, cy + (y0 + y1) * w
        return (abs(a / 2), cx / (3 * a), cy / (3 * a)) if a else (0, r[0][0], r[0][1])
    paths, pts = [], {}
    num = {f'{c:03d}': i for c, i in iso.items()}
    num.update({'840': 'USA', '250': 'FRA', '578': 'NOR', '756': 'CHE', '356': 'IND', '158': 'TWN'})
    for i, n, polys in read('countries-110m.json'):
        if n == 'Antarctica':
            continue
        s = ''
        for poly in polys:
            for r in poly:
                # a coast that crosses the date line is drawn as two pieces, one at each edge of the map
                wraps = max(p[0] for p in r) - min(p[0] for p in r) > 300
                for part in ([[p for p in r if p[0] >= 0], [p for p in r if p[0] < 0]] if wraps else [r]):
                    q = [P(p) for p in part]
                    if len(q) > 2:
                        s += 'M' + 'L'.join(f'{x:g},{y:g}' for x, y in q) + 'Z'
        paths.append([num.get(i, ''), n, s])
    for i, n, polys in read('countries-50m.json'):
        if i in num and polys:
            _, x, y = max((area_c(p[0]) for p in polys), key=lambda t: t[0])
            pts[num[i]] = P((x, y))
    # where most of the trade happens, rather than the middle of the land
    for c, q in {'RUS': (45, 56), 'CAN': (-105, 54), 'USA': (-96, 38), 'CHN': (112, 33), 'BRA': (-46, -18), 'AUS': (134, -26), 'KAZ': (60, 47), 'NOR': (8, 61), 'IDN': (107, -4), 'MYS': (102.5, 4), 'CHL': (-71, -33)}.items():
        pts[c] = P(q)
    h = max(y for _, _, s in paths for y in [float(v) for v in re.findall(r',(-?[\d.]+)', s)])
    write('world-map.json', {'w': 1000, 'h': round(h + 6), 'source': 'Natural Earth', 'paths': paths, 'points': pts})


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
