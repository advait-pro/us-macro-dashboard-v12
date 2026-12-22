"""Country shapes for the Transport map: site/data/geo/50m.json and 10m.json.

Natural Earth (public domain) as packed in the `world-atlas` npm package 2.0.2 (ISC). Run by hand:
    npm pack world-atlas@2 && tar xzf world-atlas-2.0.2.tgz
    python tools/trade/build_geo.py package
Drops Antarctica (below the map's edge) and arcs nothing uses, and swaps the numeric ids for the ISO3 codes the site uses.
"""
import json
import os
import sys

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'site', 'data')
SAME = {'Antigua and Barb.': 'ATG', 'Aruba': 'ABW', 'Anguilla': 'AIA', 'Bahrain': 'BHR', 'Barbados': 'BRB', 'Bermuda': 'BMU', 'British Virgin Is.': 'VGB', 'Cabo Verde': 'CPV',
        'Cayman Is.': 'CYM', 'Comoros': 'COM', 'Curaçao': 'CUW', 'Dominica': 'DMA', 'Faeroe Is.': 'FRO', 'Fr. Polynesia': 'PYF', 'Gibraltar': 'GIB', 'Grenada': 'GRD', 'Guam': 'GUM',
        'Hong Kong': 'HKG', 'Kiribati': 'KIR', 'Macao': 'MAC', 'Maldives': 'MDV', 'Malta': 'MLT', 'Marshall Is.': 'MHL', 'Mauritius': 'MUS', 'Micronesia': 'FSM', 'Montserrat': 'MSR',
        'Nauru': 'NRU', 'Palau': 'PLW', 'Saint Lucia': 'LCA', 'Samoa': 'WSM', 'Seychelles': 'SYC', 'Singapore': 'SGP', 'St. Kitts and Nevis': 'KNA', 'St. Vin. and Gren.': 'VCT',
        'São Tomé and Principe': 'STP', 'Tonga': 'TON', 'Turks and Caicos Is.': 'TCA', 'Tuvalu': 'TUV', 'U.S. Virgin Is.': 'VIR', 'American Samoa': 'ASM', 'N. Mariana Is.': 'MNP',
        'Cook Is.': 'COK', 'Jersey': 'JEY', 'Guernsey': 'GGY', 'Isle of Man': 'IMN', 'Saint Helena': 'SHN', 'St. Pierre and Miquelon': 'SPM', 'Sint Maarten': 'SXM'}


def ids(a):
    for x in a:
        if isinstance(x, list):
            yield from ids(x)
        else:
            yield x if x >= 0 else ~x


def renum(a, m):
    return [renum(x, m) if isinstance(x, list) else (m[x] if x >= 0 else ~m[~x]) for x in a]


def main(pkg):
    with open(os.path.join(DATA, 'world-map.json')) as f:
        code = {p[1]: p[0] for p in json.load(f)['paths']}
    code.update(SAME)
    os.makedirs(os.path.join(DATA, 'geo'), exist_ok=True)
    for res in ('50m', '10m'):
        with open(os.path.join(pkg, f'countries-{res}.json')) as f:
            d = json.load(f)
        g = [x for x in d['objects']['countries']['geometries'] if x['properties']['name'] != 'Antarctica' and x.get('arcs')]
        used = sorted({i for x in g for i in ids(x['arcs'])})
        m = {o: n for n, o in enumerate(used)}
        shapes = [[code.get(x['properties']['name']) or '', x['properties']['name'], renum([x['arcs']] if x['type'] == 'Polygon' else x['arcs'], m)] for x in g]
        p = os.path.join(DATA, 'geo', f'{res}.json')
        with open(p, 'w') as f:
            json.dump({'source': 'Natural Earth via world-atlas 2.0.2', 'scale': d['transform']['scale'], 'translate': d['transform']['translate'],
                       'shapes': shapes, 'arcs': [d['arcs'][o] for o in used]}, f, separators=(',', ':'), ensure_ascii=False)
        print(res, len(shapes), len(used), os.path.getsize(p))


main(sys.argv[1])
