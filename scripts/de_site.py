"""Germany: turns archive/de/*.json (scripts/de.py) into site/data/de.json. Money is in billions of euros."""
import datetime as dt
import json
import os

import common as C
from de import BILL, CAPACITY, EU27, INDUSTRY, FUELTRADE, OILGAS, PLANTS, POWERUSE, TENORS

SRC = os.path.join(C.ROOT, 'archive', 'de')
MILLIONS = ['GDP', 'GDPCASH', 'CONS', 'INVEST', 'EXPORTS', 'IMPORTS', 'EXPG', 'EXPS', 'GOVREV', 'GOVEXP', 'GOVINT', 'GOVBALQ', 'GOVREVQ', 'GOVEXPQ', 'DEBT']
SECTORS = ['A', 'B-E', 'F', 'G-I', 'J', 'K', 'L', 'M_N', 'O-Q', 'R-U']  # manufacturing (C) is part of B-E
POWER = {'wind': ['RA300'], 'solar': ['RA400'], 'coal': ['C0000'], 'gas': ['G3000'], 'water': ['RA100'], 'nuclear': ['N9000'], 'total': ['TOTAL'], 'renew': ['RA000']}
CARS = {'petrol': ['PET_X_HYB'], 'diesel': ['DIE_X_HYB'], 'hybrid': ['ELC_PET_HYB', 'ELC_DIE_HYB'], 'plugin': ['ELC_PET_PI', 'ELC_DIE_PI'], 'electric': ['ELC'], 'total': ['TOTAL']}


def add(t, keys):
    ds = set.intersection(*(set(t[k]) for k in keys if k in t))
    return {d: sum(t[k][d] for k in keys if k in t) for d in sorted(ds)}


def build(at):
    raw = {n: json.load(open(os.path.join(SRC, n + '.json'))) for n in ('eu', 'buba', 'tables')}
    S, T = {**raw['eu']['data'], **raw['buba']['data']}, raw['tables']['data']
    for k in MILLIONS:
        S[k] = {d: v / 1000 for d, v in S[k].items()}
    for k, codes in POWER.items():
        S['POW' + k.upper()] = {d: v / 1000 for d, v in add(T['power'], codes).items()}  # terawatt hours
    for k, codes in CARS.items():
        S['CAR' + k.upper()] = {d: v / 1000 for d, v in add(T['newcars'], codes).items()}  # thousands
    for k, c in (('GASIMP', 'IMP'), ('GASEXP', 'EXP'), ('GASHOMEMADE', 'IPRD'), ('GASUSE', 'IC_OBS')):
        S[k] = {d: v / 1000 for d, v in T['gas'][c].items()}  # billion cubic metres
    for k, c in (('NIGHTS', 'TOTAL'), ('NIGHTSFOR', 'FOR')):
        S[k] = {d: v / 1e6 for d, v in T['nights'][c].items()}
    for k, c in (('JOBS', 'TOTAL'), ('JOBSC', 'C'), ('JOBSO', 'O-Q'), ('JOBSF', 'F'), ('JOBSM', 'M_N')):
        S[k] = {d: v / 1000 for d, v in T['jobs'][c].items()}  # millions
    S['HOURS'] = {d: T['hours']['TOTAL'][d] / T['jobs']['TOTAL'][d] for d in T['jobs']['TOTAL'] if d in T['hours']['TOTAL']}  # hours a worker, a quarter
    for k, c in (('FAIL', 'BKRT/B-S_X_O_S94'), ('START', 'REG/B-S_X_O_S94')):
        S[k] = T['insolvency'][c]
    r = lambda o, n=4: [[d, round(v, n)] for d, v in sorted(o.items()) if v is not None]  # noqa: E731
    years = sorted(set.intersection(*(set(T['industry'][c]) for c in ('A', 'B-E', 'C', 'F', 'TOTAL'))))
    ind = T['industry']
    have = [c for c in SECTORS if c in ind]
    for c, parts in (('G-I', 'GHI'), ('M_N', 'MN'), ('O-Q', 'OPQ'), ('R-U', 'RSTU')):
        if c not in ind and all(p in ind for p in parts):
            ind[c] = add(ind, list(parts))
            have.append(c)
    sectors = {c: {d[:4]: round(ind[c][d] / 1000, 2) for d in years if d in ind[c]} for c in have + ['C', 'TOTAL'] + (['C29'] if 'C29' in ind else [])}
    real = {c: r({d: v / 1000 for d, v in T['industryreal'][c].items()}, 3) for c in T['industryreal']}
    spend = {c: {d[:4]: round(v / 1000, 2) for d, v in T['spend'][c].items()} for c in T['spend'] if len(c) == 4 or c == 'TOTAL'}
    goods = {}
    for k, c in (('food', 'SITC0_1'), ('materials', 'SITC2_4'), ('fuels', 'SITC3'), ('chemicals', 'SITC5'), ('machines', 'SITC7'), ('other', 'SITC6_8'), ('total', 'TOTAL')):
        goods[k] = {f: r({d: v / 1000 for d, v in T['goods'][f'MIO_{n}_VAL/{c}'].items()}, 2) for f, n in (('x', 'EXP'), ('m', 'IMP'))}
    branches = {c: r({d: v / 1000 for d, v in ind[c].items()}, 2) for c in ('C10-C12', 'C20', 'C21', 'C24', 'C25', 'C26', 'C27', 'C28', 'C29') if c in ind}
    return {'generated': at, 'goods': goods, 'branches': branches, 'read': raw['eu']['at'], 'series': {k: r(v) for k, v in S.items()}, 'sectors': sectors, 'real': real, 'spend': spend}


EAST = ['DE4', 'DE8', 'DED', 'DEE', 'DEG']  # Berlin, divided until 1990, is kept apart
WEST = ['DE1', 'DE2', 'DE5', 'DE6', 'DE7', 'DE9', 'DEA', 'DEB', 'DEC', 'DEF']
CENSUS = {'2010', '2022'}  # years in which a census count replaced the running estimate; the correction is not growth or migration
PLAIN = ('gdp', 'gdphead', 'income', 'unemp', 'lowincome', 'poverty', 'degree', 'leavers', 'neet', 'emprate', 'active', 'population', 'births', 'deaths', 'migration', 'medage', 'density', 'life', 'lifef', 'lifem', 'growth', 'research', 'birthrate', 'migrate', 'old', 'young')


def per(a, b, k):
    return {c: {y: round(v / b[c][y] * k, 3) for y, v in a[c].items() if b[c].get(y)} for c in a}


def states(at):
    """{measure: {state: {year: value}}} for the state pages; population is on 1 January"""
    raw = {n: json.load(open(os.path.join(SRC, n + '.json'))) for n in ('states', 'statebooks', 'statemoney')}
    d, names = raw['states']['data'], raw['states']['data']['names']
    codes = list(names) + ['DE']

    def get(k, head=''):
        h = head + '/' if head else ''
        return {c: {y[:4]: v for y, v in d[k][h + c].items()} for c in codes if h + c in d[k]}
    o = {k: get(k) for k in PLAIN}
    o |= {'fertility': get('fertility', 'NR'), 'nights': get('nights', 'TOTAL')}
    pop = o['population']
    o['popgrowth'] = {c: {y: round(v / 10, 3) for y, v in p.items() if y not in CENSUS} for c, p in get('growrt').items()}  # published per 1,000
    for k in ('migration', 'migrate'):
        o[k] = {c: {y: v for y, v in m.items() if y not in CENSUS} for c, m in o[k].items()}
    everyone = get('citizens', 'TOTAL')
    o['foreign'], o['foreigneu'] = per(get('citizens', 'FOR'), everyone, 100), per(get('citizens', 'EU27_2020_FOR'), everyone, 100)
    o['investshare'] = per(get('invest', 'S1'), o['gdp'], 100)
    ages = {b: get('ages', b) for b in {k.split('/')[0] for k in d['ages']} - {'TOTAL', 'UNK', 'Y_GE75', 'Y_GE80'}}
    bands = sorted(ages, key=lambda b: 0 if b == 'Y_LT5' else 85 if b == 'Y_GE85' else int(b[1:].split('-')[0]))
    o['bands'] = {c: {y: [ages[b][c].get(y) for b in bands] for y in ages['Y_LT5'][c] if all(ages[b][c].get(y) is not None for b in bands) and y not in ('2011', '2012')} for c in codes}  # for these two years this table and Eurostat's published age shares disagree in the states
    j = {k: get('jobs', k) for k in SECTORS + ['C', 'TOTAL']}
    j['BDE'] = {c: {y: round(v - j['C'][c][y], 2) for y, v in j['B-E'][c].items() if y in j['C'][c]} for c in j['B-E']}
    o['jobs'] = {c: {y: {k: j[k][c].get(y) for k in ['A', 'C', 'BDE'] + SECTORS[2:]} for y in j['TOTAL'][c] if all(y in j[k][c] for k in ['C', 'BDE'] + SECTORS)} for c in codes}
    o['jobstotal'] = j['TOTAL']

    # east and west: totals of the states' own figures, or averages weighted by the people they describe
    def years(k, cs):
        return sorted(set.intersection(*(set(o[k].get(c, {})) for c in cs)))

    def mean(k, w, cs):
        return {y: round(sum(o[k][c][y] * w[c][y] for c in cs) / sum(w[c][y] for c in cs), 3) for y in years(k, cs) if all(y in w[c] for c in cs)}

    def group(cs):
        head = {c: {y: v / o['gdphead'][c][y] for y, v in o['gdp'][c].items()} for c in cs}  # residents behind GDP per person, thousands
        people = {y: sum(pop[c][y] for c in cs) for y in years('population', cs)}
        aged = {y: [sum(o['bands'][c][y][i] for c in cs) for i in range(len(bands))] for y in years('bands', cs)}
        return {'gdphead': {y: round(sum(o['gdp'][c][y] for c in cs) / sum(head[c][y] for c in cs)) for y in years('gdp', cs)}, 'gdp': {y: round(sum(o['gdp'][c][y] for c in cs), 1) for y in years('gdp', cs)},
                'income': mean('income', pop, cs), 'unemp': mean('unemp', o['active'], cs), 'population': people, 'old': {y: round(sum(v[13:]) / sum(v) * 100, 3) for y, v in aged.items()},
                'migrate': {y: round(sum(o['migration'][c][y] for c in cs) / (people[y] + people[str(int(y) + 1)]) * 2000, 3) for y in years('migration', cs)}}
    o['sides'] = {'east': group(EAST), 'west': group(WEST), 'berlin': group(['DE3'])}
    o['books'] = {k: {y: v if k == 'debtpct' else round(v / 1000, 3) for y, v in t.items()} for k, t in raw['statebooks']['data'].items()}
    m = {}
    for k, v in raw['statemoney']['data'].items():
        m.setdefault(k.split('/')[0], {})[k.split('/')[1]] = v

    def year(k, c):  # full years only
        q = {}
        for t, v in m[k][c].items():
            q.setdefault(t[:4], []).append(v)
        return {y: sum(v) / 1e6 for y, v in q.items() if len(v) == 4}  # billions of euros
    eq, st, tw = ({c: year(k, c) for c in names} for k in ('equalise', 'statetax', 'towntax'))
    o['equalise'] = {c: {y: round(v, 4) for y, v in t.items()} for c, t in eq.items()}
    o['equalisehead'] = {c: {y: round(v * 1e9 / pop[c][y], 1) for y, v in t.items() if y in pop[c]} for c, t in eq.items()}
    o['taxhead'] = {c: {y: round((v + tw[c][y]) * 1e9 / pop[c][y], 1) for y, v in t.items() if y in pop[c] and y in tw[c]} for c, t in st.items()}
    o['statetax'] = {y: round(sum(t[y] for t in st.values()), 3) for y in st['DE1']}
    o['debt'] = {c: [[t, v / 1000] for t, v in m['debt'][c].items()] for c in names}
    o['debthead'] = {c: [[t, v] for t, v in m['debthead'][c].items()] for c in names}
    o['debtgdp'] = {c: {t[:4]: round(v / o['gdp'][c][t[:4]] * 100, 2) for t, v in m['debt'][c].items() if t[5:7] == '10' and t[:4] in o['gdp'][c]} for c in names}
    return {'generated': at, 'read': raw['states']['at'], 'names': {**names, 'DE': 'Germany'}, **o}


TAXES = {'Social insurance contributions': ['D61'], 'Income tax': ['D51A_C1'], 'Value added tax': ['D211'], 'Taxes on company profits': ['D51B_C2'], 'Energy, tobacco and alcohol duties': ['D214A', 'D2122C']}
PURPOSE = {'Pensions and benefits': ['GF10'], 'Health': ['GF07'], 'Education': ['GF09'], 'Economy and transport': ['GF04'], 'Defence': ['GF02'], 'Police, courts and prisons': ['GF03'], 'Interest and debt costs': ['GF0107'], 'Housing and environment': ['GF05', 'GF06']}
HOLDERS = {'abroad': 'S2', 'bundesbank': 'S121', 'banks': 'S122_S123', 'funds': 'S124-S129', 'others': 'S11_S14_S15'}


def public(at):
    """Public finances: billions of euros unless the name says otherwise"""
    raw = {n: json.load(open(os.path.join(SRC, n + '.json'))) for n in ('public', 'tables')}
    d, t = raw['public']['data'], raw['tables']['data']
    bn = lambda o: [[k, round(v / 1000, 3)] for k, v in sorted(o.items())]  # noqa: E731
    pts = lambda o: [[k, round(v, 3)] for k, v in sorted(o.items())]  # noqa: E731
    level = {'S13': 'all', 'S1311': 'federal', 'S1312': 'states', 'S1313': 'towns', 'S1314': 'social'}
    o = {k: {} for k in ('year', 'quarter', 'debt')}
    for k, src in (('year', 'levels'), ('quarter', 'levelsq')):
        for c, v in d[src].items():
            s, item = c.split('/')
            o[k].setdefault(level[s], {})[item] = bn(v)
    o['debt'] = {level[s]: bn(v) for s, v in d['debtlevels'].items()}
    o['share'] = {k: pts(v) for k, v in d['share'].items()}
    o['gdp'] = bn(d['gdp']['B1GQ'])
    o['purposepct'] = {k: pts(v) for k, v in d['purpose'].items()}
    o['neighbours'] = {k: pts(v) for k, v in d['neighbours'].items()}
    o['bis'] = {k: pts(v) for k, v in d['bis'].items()} if 'bis' in d else {}
    if 'due' in d:
        q = d['due']
        o['duesoon'] = pts({k: (q['sec1'][k] + q['loan1'][k]) / sum(q[x][k] for x in q) * 100 for k in q['sec1'] if all(k in q[x] for x in q)})
    g = t['govdebt']
    o['holders'] = {n: pts({y: v / sum(g[f'{x}/S13/TOTAL'][y] for x in HOLDERS.values()) * 100 for y, v in g[f'{c}/S13/TOTAL'].items() if all(y in g[f'{x}/S13/TOTAL'] for x in HOLDERS.values())}) for n, c in HOLDERS.items()}

    def mix(table, groups, total):
        years = sorted(set.intersection(set(total), *(set(table[c]) for cs in groups.values() for c in cs)))[-10:]
        rows = {n: [round(sum(table[c][y] for c in cs) / 1000, 2) for y in years] for n, cs in groups.items()}
        tot = [round(total[y] / 1000, 2) for y in years]
        rows['Everything else'] = [round(a - sum(v[i] for v in rows.values()), 2) for i, a in enumerate(tot)]
        return {'years': [y[:4] for y in years], 'rows': rows, 'total': tot}
    o['revenue'] = mix(t['taxes'], TAXES, d['levels']['S13/TR'])
    o['spending'] = mix(t['function'], PURPOSE, t['function']['TOTAL'])
    o['budget'] = json.load(open(os.path.join(SRC, 'budget.json')))
    return {'generated': at, 'read': raw['public']['at'], **o}



CHAPTER = {  # the 97 chapters of the customs tariff in plain words
    1: 'Live animals', 2: 'Meat', 3: 'Fish and seafood', 4: 'Dairy, eggs and honey', 5: 'Other animal products', 6: 'Plants and flowers', 7: 'Vegetables', 8: 'Fruit and nuts', 9: 'Coffee, tea and spices', 10: 'Cereals',
    11: 'Flour, malt and starch', 12: 'Oilseeds and hops', 13: 'Gums and resins', 14: 'Other plant products', 15: 'Fats and oils', 16: 'Meat and fish preparations', 17: 'Sugar and sweets', 18: 'Cocoa and chocolate', 19: 'Baked goods and pasta', 20: 'Preserved fruit and vegetables',
    21: 'Sauces, soups and other foods', 22: 'Drinks', 23: 'Animal feed', 24: 'Tobacco', 25: 'Salt, stone and cement', 26: 'Ores and slag', 27: 'Oil, gas, coal and power', 28: 'Inorganic chemicals', 29: 'Organic chemicals', 30: 'Medicines',
    31: 'Fertilisers', 32: 'Dyes, paints and inks', 33: 'Perfume and cosmetics', 34: 'Soap, wax and polish', 35: 'Glues and enzymes', 36: 'Explosives and matches', 37: 'Photographic goods', 38: 'Other chemicals', 39: 'Plastics', 40: 'Rubber and tyres',
    41: 'Hides and leather', 42: 'Bags and leather goods', 43: 'Furs', 44: 'Wood', 45: 'Cork', 46: 'Basketwork', 47: 'Wood pulp', 48: 'Paper and board', 49: 'Books and print', 50: 'Silk', 51: 'Wool', 52: 'Cotton', 53: 'Other plant fibres', 54: 'Synthetic yarn', 55: 'Synthetic fibres',
    56: 'Wadding, felt and rope', 57: 'Carpets', 58: 'Lace and special fabrics', 59: 'Coated textiles', 60: 'Knitted fabric', 61: 'Knitted clothing', 62: 'Other clothing', 63: 'Household textiles', 64: 'Shoes', 65: 'Hats', 66: 'Umbrellas', 67: 'Feathers and artificial flowers',
    68: 'Stone and cement goods', 69: 'Ceramics', 70: 'Glass', 71: 'Gold, silver and jewellery', 72: 'Iron and steel', 73: 'Iron and steel goods', 74: 'Copper', 75: 'Nickel', 76: 'Aluminium', 78: 'Lead', 79: 'Zinc', 80: 'Tin', 81: 'Other metals', 82: 'Tools and cutlery', 83: 'Other metal goods',
    84: 'Machines and computers', 85: 'Electrical goods and electronics', 86: 'Railway vehicles', 87: 'Cars, trucks and parts', 88: 'Aircraft', 89: 'Ships', 90: 'Medical and measuring instruments', 91: 'Clocks and watches', 92: 'Musical instruments', 93: 'Weapons and ammunition',
    94: 'Furniture and lighting', 95: 'Toys and sports goods', 96: 'Other manufactured goods', 97: 'Art and antiques', 98: 'Industrial plant', 99: 'Not sorted by product'}
RENAME = {'IE': 'Ireland', 'KR': 'South Korea', 'RU': 'Russia', 'VN': 'Vietnam', 'WORLD': 'All partners', 'EU': 'European Union', 'UK': 'United Kingdom', 'TW': 'Taiwan', 'CN_X_HK': 'China'}
ISO = {'Netherlands': 'NL', 'United States': 'US', 'France': 'FR', 'Poland': 'PL', 'China': 'CN', 'Italy': 'IT', 'Austria': 'AT', 'Switzerland': 'CH', 'United Kingdom': 'GB', 'Belgium': 'BE', 'Czechia': 'CZ', 'Spain': 'ES', 'Hungary': 'HU', 'Turkey': 'TR', 'Sweden': 'SE', 'Denmark': 'DK', 'Romania': 'RO', 'Slovakia': 'SK', 'Japan': 'JP', 'Korea, Republic of': 'KR', 'Ireland': 'IE', 'Norway': 'NO'}
NICE = {'Turkey': 'Türkiye', 'Korea, Republic of': 'South Korea', 'Viet-Nam': 'Vietnam', 'Russian Federation': 'Russia'}
SERVICE = {'SJ': 'Business services', 'SD': 'Travel', 'SC': 'Transport', 'SI': 'Computer and telecom services', 'SG': 'Financial services', 'SH': 'Licences and patents', 'SF': 'Insurance and pensions', 'SA': 'Processing goods for others', 'SB': 'Repair and maintenance', 'SE': 'Construction', 'SK': 'Culture and recreation', 'SL': 'Government services'}
ENGINE = {'petrol': ['870321', '870322', '870323', '870324'], 'diesel': ['870331', '870332', '870333'], 'hybrid': ['870340', '870350'], 'plugin': ['870360', '870370'], 'electric': ['870380']}
RELY = {'2846': 'Rare earth compounds', '8507': 'Batteries', '8541': 'Solar cells and diodes', '8471': 'Computers', '8517': 'Phones and network equipment', '2941': 'Antibiotics', '2504': 'Graphite', '8504': 'Transformers and chargers', '8542': 'Computer chips', '8112': 'Gallium, germanium and other rare metals', '9403': 'Furniture', '8703': 'Cars'}


def trade(at):
    """Balance of payments, wealth abroad, and goods trade by country and product"""
    raw = json.load(open(os.path.join(SRC, 'trade.json')))
    d, pub = raw['data'], json.load(open(os.path.join(SRC, 'public.json')))['data']
    bn = lambda o, n=2: [[k, round(v / 1000, n)] for k, v in sorted(o.items()) if v is not None]  # noqa: E731
    pts = lambda o, n=1: [[k, round(v, n)] for k, v in sorted(o.items()) if v is not None]  # noqa: E731
    name = lambda c: RENAME.get(c) or d['names'].get(c, c).split(' (')[0]  # noqa: E731
    o = {'bop': {k: bn(v) for k, v in {**d['bal'], **{k.replace('FA__', ''): v for k, v in d['fin'].items()}, 'R': d['resflow']['FA__R__F']}.items()}, 'gdp': bn(pub['gdp']['B1GQ'])}
    o['month'] = {k: bn(v) for k, v in d['month'].items()}
    o['income'] = {k: bn(v, 1) for k, v in d['income'].items()}
    o['reserves'] = {'level': bn(d['reserves']['FA__R__F'], 1), 'gold': bn(d['reserves']['FA__R__F11'], 1)}
    o['wealth'] = {k.replace('FA__', ''): bn(v, 1) for k, v in d['wealth'].items() if k.endswith('N_LE') or k.startswith('FA/')}
    s = d['services']
    ys = sorted(set.intersection(*(set(s[f'{c}/{f}']) for c in ('S', 'SC', 'SD', 'SJ') for f in ('CRE', 'DEB'))))
    o['services'] = {'years': [y[:4] for y in ys], 'rows': {n: [[None if s.get(f'{c}/{f}', {}).get(y) is None else round(s[f'{c}/{f}'][y] / 1000, 2) for y in ys] for f in ('CRE', 'DEB')] for c, n in SERVICE.items()}, 'total': [[round(s[f'S/{f}'][y] / 1000, 2) for y in ys] for f in ('CRE', 'DEB')]}
    inv = d['invest']
    iy = max(y for y in inv['DO__D__F/WRL_REST'] if y in inv['DI__D__F/WRL_REST'])
    lands = sorted({k.split('/')[1] for k in inv if (len(k.split('/')[1]) == 2 or k.endswith('CN_X_HK')) and k.split('/')[1] not in ('EA', 'EU')}, key=lambda c: -max(inv.get(f'{i}__D__F/{c}', {}).get(iy) or 0 for i in ('DO', 'DI')))[:15]
    o['invest'] = {'year': iy[:4], 'rows': [{'c': c, 'n': name(c), 'out': pts({y[:4]: (v or 0) / 1000 for y, v in inv.get(f'DO__D__F/{c}', {}).items()}), 'in': pts({y[:4]: (v or 0) / 1000 for y, v in inv.get(f'DI__D__F/{c}', {}).items()})} for c in lands],
                   'total': {k: pts({y[:4]: v / 1000 for y, v in inv[f'{i}__D__F/WRL_REST'].items()}) for k, i in (('out', 'DO'), ('in', 'DI'))}}
    o['terms'] = {k: pts(d['terms'][k]) for k in ('RT_IVU', 'IVOL_EXP', 'IVOL_IMP')}

    # goods, in millions of euros; flow 1 is imports and 2 is exports
    M = lambda v: None if v is None else round(v / 1e6)  # noqa: E731
    tot, mon, org = d['cx_total'], d['cx_totalm'], d['origin']
    to = max(set(mon['WORLD/TOTAL/1']) & set(mon['WORLD/TOTAL/2']))
    years = sorted(y for y in tot['WORLD/TOTAL/2'] if y in tot['WORLD/TOTAL/1'])
    months = sorted(m for m in mon['WORLD/TOTAL/2'] if m <= to)
    o.update(to=to[:7], years=[y[:4] for y in years], months=[m[:7] for m in months], customs=[[M(mon[f'WORLD/TOTAL/{f}'].get(m)) for m in months] for f in '21'])
    # by country: the Federal Statistical Office's figures, in thousands of euros, with imports under the country that made the goods
    eu = {f: {m: sum(org[n][f].get(m, 0) for n in EU27 if f in org[n]) for m in org['TOTAL'][f]} for f in 'xm'}
    land = {'WORLD': org['TOTAL'], 'EU': eu, **{ISO.get(n, n): v for n, v in org.items() if n != 'TOTAL' and 'not specified' not in n and 'Stores' not in n}}
    cm_ = sorted(m for m in org['TOTAL']['x'] if m in org['TOTAL']['m'])
    cy_ = sorted(y for y in {m[:4] for m in cm_} if sum(m[:4] == y for m in cm_) == 12)
    K = lambda v: None if v is None else round(v / 1000)  # noqa: E731
    year = lambda s, y: K(sum(v for m, v in s.items() if m[:4] == y)) if any(m[:4] == y for m in s) else None  # noqa: E731
    big = sorted((c for c in land if c not in ('WORLD', 'EU')), key=lambda c: -sum(sum(land[c].get(f, {}).get(m, 0) for m in cm_[-12:]) for f in 'xm'))[:40]
    keep = ['WORLD', 'EU', *big, *(c for c in ('Russian Federation', 'Ukraine') if c not in big)]
    show = [m for m in cm_ if m >= '2015']
    o.update(cto=cm_[-1][:7], cyears=cy_, cmonths=[m[:7] for m in show], names={c: {'WORLD': 'All partners', 'EU': 'European Union'}.get(c) or next((NICE.get(n, n) for n, i in ISO.items() if i == c), NICE.get(c, c)) for c in keep})
    o['annual'] = {c: [[year(land[c].get(f, {}), y) for y in cy_] for f in 'xm'] for c in keep}
    o['monthly'] = {c: [[K(land[c].get(f, {}).get(m, 0)) for m in show] for f in 'xm'] for c in keep}
    o['chapters'] = {f'{k:02d}': v for k, v in CHAPTER.items()}
    hs, hm, m24 = d['cx_hs'], d['cx_hsm'], months[-24:]
    o['hs'] = {c: [[M(hs.get(f'WORLD/{c}/{f}', {}).get(y)) for y in years] for f in '21'] for c in o['chapters'] if f'WORLD/{c}/2' in hs}
    # sums over twelve months, only where every month is there
    twelve = lambda s, ms: M(sum(s[m] for m in ms)) if all(m in s for m in ms) else None  # noqa: E731
    o['hs12'] = {c: [twelve(hm.get(f'WORLD/{c}/{f}', {}), ms) for ms in (m24[12:], m24[:12]) for f in '21'] for c in o['hs']}
    car = d['cx_cars']
    cy = sorted(y for y in car['WORLD/8703/2'] if y >= '2017')  # cars by engine are counted the present way since 2017
    o['cars'] = {'years': [y[:4] for y in cy], 'engine': {p: {e: [[M(sum(car.get(f'{p}/{c}/{f}', {}).get(y) or 0 for c in cs)) for y in cy] for f in '21'] for e, cs in ENGINE.items()} for p in ('WORLD', 'CN', 'US')},
                 'total': {p: [[M(car.get(f'{p}/8703/{f}', {}).get(y)) for y in cy] for f in '21'] for p in ('WORLD', 'CN', 'US')}}
    cm = d['cx_carsm']
    o['cars']['monthly'] = {f'{p}/{k}': [[M(cm.get(f'{p}/{c}/{f}', {}).get(m)) for m in months] for f in '21'] for p in ('WORLD', 'CN', 'US') for k, c in (('cars', '8703'), ('electric', '870380'), ('batteries', '8507'))}
    by, ym = d['cx_carsby'], sorted(d['cx_carsby']['US/8703/2'])
    top = sorted({k.split('/')[0] for k in by if len(k.split('/')[0]) == 2 and k[0] != 'Q'}, key=lambda c: -sum(by.get(f'{c}/8703/{f}', {}).get(ym[-1]) or 0 for f in '12'))[:20]
    o['cars']['by'] = {'years': [y[:4] for y in ym], 'names': {c: name(c) for c in top}, 'rows': {c: [[M(by.get(f'{c}/{p}/{f}', {}).get(y) or 0) for y in ym] for p in ('8703', '870380') for f in '21'] for c in top}}
    rel = d['cx_rely']
    ry = sorted(rel['WORLD/8507/1'])
    o['rely'] = {'years': [y[:4] for y in ry], 'rows': {n: {p: [M(rel.get(f'{p}/{c}/1', {}).get(y)) for y in ry] for p in ('WORLD', 'CN')} for c, n in RELY.items()}}
    o['fuel'] = {k: [[M(d['cx_fuel'].get(f'WORLD/{c}/{f}', {}).get(m)) for m in months] for f in '21'] for k, c in (('all', '27'), ('coal', '2701'), ('crude', '2709'), ('products', '2710'), ('power', '2716'))}

    def suppliers(t, n, k=1000):  # the largest suppliers over the period, and the rest
        T = t['TOTAL']
        real = {c: v for c, v in t.items() if len(c) == 2 and c not in ('EA', 'EU') and any(v.values())}
        big = sorted(real, key=lambda c: -max((v or 0) / T[y] for y, v in real[c].items() if T.get(y)))[:n]
        # a month whose published total is smaller than its own parts is an error in the source, and is left out
        days = sorted(y for y, v in T.items() if v and sum(r.get(y) or 0 for r in real.values()) <= v * 1.02)
        rows = {name(c): [round((real[c].get(y) or 0) / k, 3) for y in days] for c in big}
        rows['All others and not stated'] = [round(T[y] / k - sum(r[i] for r in rows.values()), 3) for i, y in enumerate(days)]
        return {'days': days, 'rows': rows, 'total': [round(T[y] / k, 3) for y in days]}
    o['supply'] = {k: suppliers(d[k], n) for k, n in (('gas', 6), ('gasm', 7), ('oil', 7), ('oilm', 7), ('coal', 6))}
    detail = {}
    for k in d:
        if k.startswith('cx_by'):
            for key, v in d[k].items():
                p, c, f = key.split('/')
                detail.setdefault(p, {}).setdefault(c, [None, None])[0 if f == '2' else 1] = v
    dy = sorted({y for v in detail.values() for p in v.values() for f in p if f for y in f})
    small = {'generated': at, 'years': [y[:4] for y in dy], 'names': {p: name(p) for p in detail}, 'total': {p: [[M(tot.get(f'{p}/TOTAL/{f}', {}).get(y)) for y in dy] for f in '21'] for p in detail}, 'by': {p: {c: [[M((f or {}).get(y) or 0) for y in dy] for f in v] for c, v in sorted(t.items()) if max((x or 0) for f in v for x in (f or {0: 0}).values()) >= 2e7} for p, t in detail.items()}}
    return {'generated': at, 'read': raw['at'], **o}, small


LINKED = {'33': dt.date(2033, 4, 15), '46': dt.date(2046, 4, 15)}  # inflation-linked Federal bonds, by the day they are repaid


def rates(at):
    """Yields, spreads and loan rates; and the breakeven inflation rate, which is worked out here: the ordinary yield for the
    same number of years (read off the Bundesbank's curve, straight lines between its points) less the inflation-linked bond's."""
    raw = json.load(open(os.path.join(SRC, 'rates.json')))
    d = raw['data']
    N = [d[f'N{t:g}'] for t in TENORS]
    days = sorted(set(N[TENORS.index(10)]) & set(N[TENORS.index(2)]))

    def nominal(day, years):
        for (a, sa), (b, sb) in zip(zip(TENORS, N), list(zip(TENORS, N))[1:]):
            if a <= years <= b and day in sa and day in sb:
                return sa[day] + (sb[day] - sa[day]) * (years - a) / (b - a)
    S = {k: v for k, v in d.items() if not (k[0] == 'N' and k[1:].replace('.', '').isdigit())}
    for k, end in LINKED.items():
        S['BE' + k] = {x: round(n - r, 3) for x, r in S['REAL' + k].items() if (n := nominal(x, (end - dt.date.fromisoformat(x)).days / 365.25)) is not None}
    curve = {'generated': at, 'tenors': TENORS, 'dates': days, 'nominal': [[s.get(x) for s in N] for x in days]}
    return curve, {'generated': at, 'read': raw['at'], 'series': {k: [[x, round(v, 3)] for x, v in sorted(s.items())] for k, s in S.items()}}


def stocks(at):
    raw = json.load(open(os.path.join(SRC, 'stocks.json')))
    return {'generated': at, 'series': {k: [[d, v] for d, v in sorted(s.items())] for k, s in raw['data'].items()}}


def energy(at):
    """Yearly balances by fuel in terawatt hours, and the lines that go with them"""
    raw = json.load(open(os.path.join(SRC, 'energy.json')))
    d = raw['data']
    lines = {**d['power'], **{k: v for k, v in d.items() if k not in ('years', 'power')}}
    return {'generated': at, 'read': raw['at'], 'years': d['years'], 'series': {k: [[x, round(v, 3)] for x, v in sorted(s.items())] for k, s in lines.items()}}


PLACE = {'NO': 'Norway', 'NL': 'Netherlands', 'BE': 'Belgium', 'RU': 'Russia', 'DK': 'Denmark', 'FR': 'France', 'AT': 'Austria', 'CH': 'Switzerland', 'CZ': 'Czechia', 'PL': 'Poland', 'LU': 'Luxembourg', 'US': 'United States', 'KZ': 'Kazakhstan', 'UK': 'United Kingdom', 'LY': 'Libya',
         'GY': 'Guyana', 'NG': 'Nigeria', 'BR': 'Brazil', 'IQ': 'Iraq', 'AZ': 'Azerbaijan', 'CA': 'Canada', 'SA': 'Saudi Arabia', 'AE': 'United Arab Emirates', 'DZ': 'Algeria', 'EG': 'Egypt', 'AO': 'Angola', 'VE': 'Venezuela', 'SE': 'Sweden', 'FI': 'Finland', 'ES': 'Spain', 'IT': 'Italy',
         'IN': 'India', 'HU': 'Hungary', 'SK': 'Slovakia', 'LT': 'Lithuania', 'IE': 'Ireland', 'KW': 'Kuwait', 'QA': 'Qatar', 'TR': 'Türkiye', 'CO': 'Colombia', 'MX': 'Mexico', 'SY': 'Syria', 'OM': 'Oman', 'SN': 'Senegal', 'GQ': 'Equatorial Guinea', 'CI': 'Ivory Coast', 'CM': 'Cameroon', 'GA': 'Gabon',
         'CG': 'Congo', 'TN': 'Tunisia', 'AR': 'Argentina', 'KR': 'South Korea', 'CN': 'China', 'SG': 'Singapore', 'PT': 'Portugal', 'EL': 'Greece', 'RO': 'Romania', 'HR': 'Croatia', 'SI': 'Slovenia', 'LV': 'Latvia', 'EE': 'Estonia', 'BG': 'Bulgaria'}  # Eurostat's codes for the countries that oil and gas are traded with


def oilgas(at):
    """Gas in terawatt hours and oil in million tonnes, and who the trade of the last 12 months was with"""
    raw = json.load(open(os.path.join(SRC, 'oilgas.json')))
    d = raw['data']
    S = {}
    for k, s in d.items():
        if k in FUELTRADE:
            continue
        gas = OILGAS[k][1].get('unit', '').startswith('TJ')
        first = next((x for x in sorted(s) if s[x]), None)  # the tables open with zeros where nothing was collected yet
        S[k] = {x: v / (3600 if gas else 1000) for x, v in s.items() if first and x >= first}
    S['USERV'] = {x: v - S['URES'][x] for x, v in S.pop('UOTH').items() if x in S['URES']}
    S['GPROD'] = {x: v for x, v in S['GPROD'].items() if x >= '2018'}  # earlier months came out as much as a fifth below the yearly figures
    rest = [S.pop(k) for k in ('UOWN', 'UTRA', 'ULOST')]
    S['UREST'] = {x: sum(r.get(x) or 0 for r in rest) for x in S['UIND']}  # the gas industry itself, transport and losses
    S['USUM'] = {x: sum(S[k][x] for k in ('UIND', 'URES', 'USERV', 'UPOW', 'URAW', 'UREST')) for x in S['UIND'] if all(x in S[k] for k in ('URES', 'USERV', 'UPOW', 'URAW'))}
    by = {}
    for k in FUELTRADE:
        t = d[k]
        days = sorted(x for x, v in t['TOTAL'].items() if v)[-12:]
        unit = 3600 if k.startswith('gas') else 1000
        tot = {c: sum(v.get(x) or 0 for x in days) / unit for c, v in t.items()}
        by[k] = {'to': days[-1], 'total': round(tot['TOTAL'], 3), 'rows': [[PLACE[c], round(v, 3)] for c, v in sorted(tot.items(), key=lambda q: -q[1]) if c in PLACE and v > 0]}
        if k == 'gasin':  # liquefied gas unloaded in German ports is filed without a country
            by[k]['rows'] = sorted(by[k]['rows'] + [['By ship, straight to German ports', round(sum(S['GLNG'].get(x, 0) for x in days), 3)]], key=lambda q: -q[1])
    return {'generated': at, 'read': raw['at'], 'partners': by, 'series': {k: [[x, round(v, 4)] for x, v in sorted(s.items())] for k, s in S.items()}}


def mortgages(at):
    """New home loans, their rates, and who owns and rents. Money in millions of euros"""
    with open(os.path.join(SRC, 'mortgages.json')) as f:
        d = json.load(f)['data']
    two = lambda k: {a: v for a, v in d.get(k, {}).items()}  # noqa: E731
    split = {}
    for k, v in two('tenure').items():  # country and kind, in the order Eurostat lists them
        a, b = k.split('|')
        geo, kind = (a, b) if not a.startswith(('OWN', 'RENT')) else (b, a)
        split.setdefault(kind, {})[geo] = v
    return {'generated': at, 'series': {**{k: sorted(d[k].items()) for k in d if k[0] in 'VR'}, **({'RENT': sorted(d['rent'][''].items())} if '' in d.get('rent', {}) else {})},
            'tenure': split, 'heavy': two('heavy'), 'behind': two('behind'), 'toincome': two('toincome')}


def forecast(at):
    """What the central banks said in every June and December, for Germany and its neighbours, and how each year turned out"""
    with open(os.path.join(SRC, 'forecast.json')) as f:
        d = json.load(f)['data']
    with open(os.path.join(SRC, 'eu.json')) as f:
        eu = json.load(f)['data']
    said = lambda r: {k: {y: v for y, (v, s) in m.items() if s != 'A'} for k, m in r.items()}  # noqa: E731
    new = max(d['DE'])

    def whole(s, n):  # years with every month or quarter
        by = {}
        for t, v in s.items():
            by.setdefault(t[:4], []).append(v)
        return {y: v for y, v in sorted(by.items()) if len(v) == n}
    mean = lambda s, n: {y: round(sum(v) / n, 2) for y, v in whole(s, n).items()}  # noqa: E731
    gdp = {y: sum(v) for y, v in whole(eu['GDP'], 4).items()}
    e = d['euro']
    known = e[max(e)]['rate']  # the interest rate as it turned out, from the newest round
    return {
        'generated': at,
        'rounds': {r: {**said(v), 'rate': said(e[r]).get('rate', {}) if r in e else {}} for r, v in sorted(d['DE'].items())},
        'actual': {'gdp': {y: round((v / gdp[str(int(y) - 1)] - 1) * 100, 2) for y, v in gdp.items() if str(int(y) - 1) in gdp},
                   'cpi': mean(eu['CPI'], 12), 'jobless': mean(eu['UNEMP'], 12), 'rate': {y: v for y, (v, s) in known.items() if s == 'A' and y >= '2000'}},
        'peers': {'DE': said(d['DE'][new]), **{c: said(v[new]) for c, v in d['peers'].items() if new in v}, 'EA': said(e[new])},
        'euro': max(e),
    }


def power(at):
    """Electricity in terawatt hours, capacity in gigawatts, prices in cents a kilowatt hour"""
    raw = json.load(open(os.path.join(SRC, 'power.json')))
    d = raw['data']
    back = lambda names: {v: k for k, v in names.items()}  # noqa: E731
    S = {}

    def put(kind, names, head, k):
        for code, name in back(names).items():
            if code in d[kind]:
                S[head + name] = {x: v / k for x, v in d[kind][code].items()}
    put('made', PLANTS, 'M', 1000)
    put('flow', {'IN': 'IMP', 'OUT': 'EXP'}, 'M', 1000)
    put('cap', CAPACITY, 'C', 1000)
    put('wind', {'LAND': 'RA310', 'SEA': 'RA320'}, 'C', 1000)
    put('yearwind', {'LAND': 'RA310', 'SEA': 'RA320'}, 'Y', 1000)
    put('roof', {'ROOF': 'RA420KW_LT30', 'BARN': 'RA420KW30-1000', 'FIELD': 'RA420MW_GT1'}, 'S', 1000)
    put('use', POWERUSE, 'U', 1000)
    put('bill', BILL, 'B', 0.01)
    # until 2021 solar was filed by the rating of the panels, and from 2022 by that of the box that feeds the grid: the panels' rating is used throughout
    dc = {x: v for x, v in S.pop('CSUNDC').items() if v}
    S['CSUN'] = {x: dc.get(x, v) for x, v in S['CSUN'].items() if x in dc or x < min(dc)}
    for k in ('CCOAL', 'CGAS', 'CBIO', 'COIL'):  # nothing was filed by fuel before 2018
        S[k] = {x: v for x, v in S[k].items() if v}
    # the monthly table counts only what is fed into the public grid, about nine tenths of the whole: the yearly balance has everything, by source
    whole = {k: v for k, v in json.load(open(os.path.join(SRC, 'energy.json')))['data']['power'].items()}
    S['YCOAL'] = {x: v + whole['PCOAL'][x] - whole['PCOALGAS'].get(x, 0) for x, v in whole['PLIG'].items()}  # without the gases of steelworks
    for k, name in (('PGAS', 'GAS'), ('PNUC', 'NUC'), ('PWIND', 'WIND'), ('PSUN', 'SUN'), ('PWATER', 'WATER'), ('PBIO', 'BIO'), ('PALL', 'ALL'), ('PSTORE', 'STORE')):
        S['Y' + name] = whole[k]
    S['BLEVIES'] = {x: v - S['BVAT'][x] for x, v in S['BLEVIES'].items() if x in S['BVAT']}
    prices = {}
    for kind in ('home', 'firm'):
        for key, v in d[kind].items():
            tax, c = key.split('|')
            prices.setdefault(kind, {}).setdefault('net' if tax == 'X_TAX' else 'full', {})[c.replace('EU27_2020', 'EU')] = [[x, round(p * 100, 2)] for x, p in sorted(v.items())]
    # trade by neighbour: several have been left out by name since 2013 and are only in the total
    trade = {}
    for kind in ('in', 'out'):
        t = d[kind]
        trade[kind] = {y[:4]: {'TOTAL': round(v / 1000, 3), **{c: round(q[y] / 1000, 3) for c, q in t.items() if c not in ('TOTAL', 'NSP') and q.get(y)}} for y, v in t['TOTAL'].items() if v}
    return {'generated': at, 'read': raw['at'], 'trade': trade, 'prices': prices, 'series': {k: [[x, round(v, 4)] for x, v in sorted(s.items())] for k, s in S.items()}}


def money(at):
    """Balance sheets in millions of euros; end-of-month TARGET balances are dated to the last day of the month"""
    raw = json.load(open(os.path.join(SRC, 'money.json')))
    d = raw['data']
    end = lambda x: ((dt.date.fromisoformat(x) + dt.timedelta(31)).replace(day=1) - dt.timedelta(1)).isoformat()  # noqa: E731
    d['TARGET'] = {end(x): v for x, v in d['TARGET'].items()}
    return {'generated': at, 'read': raw['at'], 'series': {k: [[x, round(v, 4)] for x, v in sorted(s.items())] for k, s in d.items()}}


def banks(at):
    """Banking, and household wealth apart (its lines start with W)"""
    raw = json.load(open(os.path.join(SRC, 'banks.json')))
    d = raw['data']
    for k in INDUSTRY:  # growth in loans over a year and over ten, chained from each quarter's true change: the amounts jump when borrowers are moved to another industry
        lv, mv = d['I' + k], d.pop('M' + k)
        qs = sorted(set(lv) & set(mv))
        idx = {qs[0]: 1.0}
        for a, b in zip(qs, qs[1:]):
            idx[b] = idx[a] * (1 + mv[b] / lv[a])
        for n, back in (('G1', 1), ('G10', 10)):
            d[n + k] = {x: (idx[x] / idx[p] - 1) * 100 for x in qs if (p := f'{int(x[:4]) - back}{x[4:]}') in idx}
    S = {k: [[x, round(v, 3)] for x, v in sorted(s.items())] for k, s in d.items()}
    return [{'generated': at, 'read': raw['at'], 'series': {k: v for k, v in S.items() if (k[0] == 'W') == wealth}} for wealth in (False, True)]


if __name__ == '__main__':
    C.write_json('de_oilgas.json', oilgas(C.now_utc().isoformat(timespec='minutes')))
    C.write_json('de_energy.json', energy(C.now_utc().isoformat(timespec='minutes')))
    C.write_json('de_money.json', money(C.now_utc().isoformat(timespec='minutes')))
    for n, v in zip(('de_banks.json', 'de_wealth.json'), banks(C.now_utc().isoformat(timespec='minutes'))):
        C.write_json(n, v)
    C.write_json('de_stocks.json', stocks(C.now_utc().isoformat(timespec='minutes')))
    for n, v in zip(('de_curve.json', 'de_rates.json'), rates(C.now_utc().isoformat(timespec='minutes'))):
        C.write_json(n, v)
    for n, v in zip(('de_trade.json', 'de_trade_by.json'), trade(C.now_utc().isoformat(timespec='minutes'))):
        C.write_json(n, v)
    C.write_json('de_public.json', public(C.now_utc().isoformat(timespec='minutes')))
    C.write_json('de_states.json', states(C.now_utc().isoformat(timespec='minutes')))
    out = build(C.now_utc().isoformat(timespec='minutes'))
    C.write_json('de.json', out)
    for k, v in out['series'].items():
        print(f'{k:12}{len(v):6} {v[0][0]} {v[0][1]:>12} … {v[-1][0]} {v[-1][1]:>12}')
