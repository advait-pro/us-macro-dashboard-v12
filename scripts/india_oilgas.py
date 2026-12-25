"""India, Oil and gas: output, trade, refining and who sells India its oil and gas.
Writes site/data/in_oilgas.json from files that the site already keeps, so nothing is downloaded here:
  archive/in/gov/      the petroleum ministry's monthly files on data.gov.in (Government Open Data License - India)
  in.json              crude oil imported and pumped at home by year, from the Reserve Bank's Handbook
  in_energy.json       natural gas by financial year, from the statistics ministry's Energy Statistics
  world-energy.json    who sells to whom by calendar year, from CEPII's BACI (Etalab Open Licence 2.0)
Run after india_gov.py and india_energy.py (scripts/fetch_data.py does). Oil is in million tonnes, gas in million tonnes of oil equivalent."""
import re

import common as C
from india_gov import f, file, months

# the ministry's row for each refinery -> (name, state, company)
REFINERY = {
    'IOCL-MATHURA': ('Mathura', 'Uttar Pradesh', 'Indian Oil'), 'IOCL-GUWAHATI': ('Guwahati', 'Assam', 'Indian Oil'), 'IOCL-BONGAIGAON': ('Bongaigaon', 'Assam', 'Indian Oil'),
    'IOCL-DIGBOI': ('Digboi', 'Assam', 'Indian Oil'), 'IOCL-PANIPAT': ('Panipat', 'Haryana', 'Indian Oil'), 'IOCL-BARAUNI': ('Barauni', 'Bihar', 'Indian Oil'),
    'IOCL-HALDIA': ('Haldia', 'West Bengal', 'Indian Oil'), 'IOCL-KOYALI': ('Koyali', 'Gujarat', 'Indian Oil'), 'IOCL-PARADIP': ('Paradip', 'Odisha', 'Indian Oil'),
    'CPCL-MANALI': ('Manali, Chennai', 'Tamil Nadu', 'Chennai Petroleum'), 'NRL-NUMALIGARH': ('Numaligarh', 'Assam', 'Numaligarh Refinery'),
    'BPCL-KOCHI': ('Kochi', 'Kerala', 'Bharat Petroleum'), 'BPCL-MUMBAI': ('Mumbai (Bharat Petroleum)', 'Maharashtra', 'Bharat Petroleum'),
    'BPCL-BINA': ('Bina', 'Madhya Pradesh', 'Bharat Petroleum'), 'BORL-BINA': ('Bina', 'Madhya Pradesh', 'Bharat Petroleum'),  # one plant, renamed when its owner merged into Bharat Petroleum
    'HPCL-VISAKH': ('Visakhapatnam', 'Andhra Pradesh', 'Hindustan Petroleum'), 'HPCL-MUMBAI': ('Mumbai (Hindustan Petroleum)', 'Maharashtra', 'Hindustan Petroleum'),
    'HMEL-GGSR': ('Bathinda', 'Punjab', 'HPCL-Mittal Energy'), 'HRRL': ('Pachpadra', 'Rajasthan', 'HPCL Rajasthan'),
    'MRPL-MANGALORE': ('Mangaluru', 'Karnataka', 'ONGC'), 'ONGC-TATIPAKA': ('Tatipaka', 'Andhra Pradesh', 'ONGC'),
    'NEL-VADINAR': ('Vadinar', 'Gujarat', 'Nayara Energy'), 'RIL-(SEZ)': ('Jamnagar, export zone', 'Gujarat', 'Reliance'), 'RIL': ('Jamnagar', 'Gujarat', 'Reliance'),
}
OUTPUT = {'ONGC': 'ONGC', 'ONGC (Nomination)': 'ONGC', 'Nomination Blocks-ONGC': 'ONGC', 'OIL': 'OILINDIA', 'OIL (Nomination)': 'OILINDIA', 'Nomination Blocks-OIL': 'OILINDIA',
          'JVC/ Private': 'SHARED', 'PSC/RSC Regime': 'SHARED', 'PSC/RSC -PSU/Pvt/JV': 'SHARED', 'Condensate': 'CONDENSATE', 'Total ( Crude oil + Condensate)': 'WELLS'}
FUEL = {'LPG': 'Cooking gas (LPG)', 'MS': 'Petrol', 'NAPHTHA': 'Naphtha', 'ATF': 'Jet fuel', 'SKO': 'Kerosene', 'HSD': 'Diesel', 'LOBS/ LUBE OIL': 'Lubricants', 'FUEL OIL': 'Fuel oil', 'BITUMEN': 'Bitumen',
        'PETCOKE': 'Petroleum coke', 'PETCOKE / CBFS': 'Petroleum coke', 'LDO': 'Light diesel', 'OTHERS': 'Other'}
MON = {m: i + 1 for i, m in enumerate('January February March April May June July August September October November December'.split())}


def refineries():
    out, all_ = {}, {}
    for row, pts in months('8d3b6596').items():
        if row == 'GRAND TOTAL':
            all_ = pts
        if 'TOTAL' in row:
            continue
        key = re.split(r'[,]', row)[0].strip()
        if key not in REFINERY:
            raise ValueError(f'refinery not known: {row}')
        name, state, firm = REFINERY[key]
        o = out.setdefault(name, {'state': state, 'firm': firm, 'pts': {}})
        for d, v in pts.items():
            o['pts'][d] = o['pts'].get(d, 0) + v / 1000
    # a month is kept only where the plants add up to the ministry's own total
    good = [d for d, v in sorted(all_.items()) if abs(sum(o['pts'].get(d, 0) for o in out.values()) - v / 1000) < 0.01]
    if len(good) < 0.9 * len(all_):
        raise ValueError(f'refineries add up in {len(good)} of {len(all_)} months')
    return good, [{'name': n, 'state': o['state'], 'firm': o['firm'], 'v': [round(o['pts'].get(d, 0), 4) if d in o['pts'] else None for d in good]} for n, o in out.items()]


def fuels():
    """{'in' or 'out': {fuel: {month: [million tonnes, billion dollars]}}}. Each month's rows come in one order: imports, their total, exports, their total; first by weight,
    then the same again in dollars. A block that does not add up to its own total is left out."""
    side = {'in': {}, 'out': {}}
    rows = {}
    for r in (file('518e560e') or {'rows': []})['rows']:
        rows.setdefault(f'{r[1]}-{MON[r[0]]:02d}-01', []).append(r)
    bad = []
    for d, rs in rows.items():
        for col, at, div in ((4, 0, 1000), (6, 1, 1000)):
            got = []
            for r in rs:
                name, v = re.sub(r'\s+', ' ', r[2]).strip().upper(), f(r[col])
                if v is None or name in ('CRUDE OIL', 'TOTAL IMPORT', 'NET IMPORT'):
                    continue
                if name in ('PRODUCT IMPORT*', 'TOTAL PRODUCT EXPORT'):
                    w = 'in' if name.startswith('PRODUCT') else 'out'
                    if abs(sum(x for _, x in got) - v) > max(1, 0.005 * v):
                        bad.append((d, w, at))
                    else:
                        for n, x in got:
                            side[w].setdefault(n, {}).setdefault(d, [0, 0])[at] += x / div
                    got = []
                    continue
                k = FUEL.get(re.sub(r'[*!$#&%@^]', '', name).strip())
                if not k:
                    raise ValueError(f'fuel not known: {name}')
                got.append((k, v))
    return side, bad


def build(offline=False):
    I, E, W = C.read_json('in.json')['series'], C.read_json('in_energy.json'), C.read_json('world-energy.json')
    S = {}
    for row, pts in months('7932c3ed').items():
        if row in OUTPUT:
            S.setdefault(OUTPUT[row], {}).update(pts)
    S['CRUDEINY'], S['CRUDEOUTY'] = dict(map(tuple, I['CRUDEIN'])), dict(map(tuple, I['CRUDEOUT']))
    for k, q in (('GASY', 'prod'), ('GASINY', 'imp')):
        S[k] = {f'{y[:4]}-10-01': v['gas'][q] for y, v in E['years'].items()}
    when, plants = refineries()
    side, bad = fuels()
    dates = sorted({d for w in side.values() for o in w.values() for d in o})
    # partners: a year is used only if the crude in it comes to at least 85% of what the Reserve Bank counts; the customs records of early years have large holes
    home = {d[:4]: v for d, v in S['CRUDEINY'].items()}
    ok = [str(y) for y in W['years'] if home.get(str(y)) and W['fuels']['crude'][str(y)]['imports'].get('IND', 0) > 0.85 * home[str(y)]]
    ok = [y for y in ok if all(str(z) in ok for z in range(int(y), int(ok[-1]) + 1))]
    who = {}
    for k, fuel, a, b, tot in (('crude', 'crude', 1, 0, 'imports'), ('lng', 'lng', 1, 0, 'imports'), ('fuelout', 'products', 0, 1, 'exports')):
        who[k] = {y: {'total': W['fuels'][fuel][y][tot]['IND'], 'by': [[x[b], x[2], x[3]] for x in W['fuels'][fuel][y]['flows'] if x[a] == 'IND']} for y in ok}
    names = {c: W['names'][c] for o in who.values() for y in o.values() for c, *_ in y['by']}
    C.write_json('in_oilgas.json', {
        'series': {k: [[d, C.clean(v, 4)] for d, v in sorted(p.items())] for k, p in S.items()},
        'plants': {'dates': when, 'rows': plants},
        'fuels': {'dates': dates, **{w: {n: [([round(x, 4) for x in o[d]] if d in o else None) for d in dates] for n, o in side[w].items()} for w in side}},
        'who': who, 'names': names, 'baci': W['version'],
    })
    C.log('India', 'in_oilgas.json', 'ok', f'{len(plants)} refineries to {when[-1][:7]}; trade by country {ok[0]}-{ok[-1]}' + (f'; {len(bad)} trade blocks left out' if bad else ''))


if __name__ == '__main__':
    build()
