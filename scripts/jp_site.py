"""Japan: turns archive/jp/*.json (scripts/jp.py) into site/data/jp.json. Yen are in trillions, people in millions."""
import json
import os

import common as C

SRC = os.path.join(C.ROOT, 'archive', 'jp')
# numbers of the industries in the national accounts
SECTORS = {'1': 'farm', '2': 'mining', '3': 'factories', '4': 'utilities', '5': 'building', '6': 'shops', '7': 'transport', '8': 'hotels', '9': 'info', '10': 'finance', '11': 'estate', '12': 'professional', '13': 'public', '14': 'education', '15': 'health', '16': 'other'}
BRANCHES = {'Food products and beverages': 'food', 'Chemicals': 'chemicals', 'Basic metal': 'metals', 'Fabricated metal products': 'metalgoods', 'General-purpose, production and business oriented machinery': 'machinery', 'Electronic components and devices': 'chips',
            'Electrical machinery, equipment and supplies': 'electrical', 'Information and communication electronics equipment': 'electronics', 'Transport equipment': 'vehicles', 'Petroleum and coal products': 'fuels', 'Textile products': 'textiles'}
SCALE = {  # what turns the published unit into the page's
    1e-3: ('RETAIL',),  # billions of yen to trillions
    1e-6: ('BIRTHS', 'DEATHS', 'DEPT', 'SUPER', 'CONV', 'MACHORD', 'FAILDEBT', 'NIGHTS', 'NIGHTSFOR', 'ARRIVALS', 'JPOUT', 'POP', 'CARS'),  # millions of yen to trillions; people and cars to millions
    1e-4: ('CURRENT', 'GOODSBAL', 'SERVBAL', 'INCOMEBAL', 'HHLOANS', 'HHASSETS'),  # hundreds of millions of yen to trillions
    1e-2: ('EMPLOYED', 'REGULAR', 'NONREGULAR', 'HHSAVINGS', 'HHDEBTS'),  # ten thousands to millions (of people, or of yen)
}


def data(n):
    with open(os.path.join(SRC, n + '.json'), encoding='utf-8') as f:
        return json.load(f)


def r(o, n=4):
    return [[d, round(v, n)] for d, v in sorted(o.items()) if v is not None]


def build(at):
    raw = {n: data(n) for n in ('estat', 'boj', 'gdp', 'output', 'accounts', 'cpi', 'mood', 'customs', 'yields', 'energy', 'homes')}
    d = {n: v['data'] for n, v in raw.items()}
    S = {**d['estat'], **d['boj'], **d['mood'], **d['homes'], **d['yields']}
    for k, ids in SCALE.items():
        for i in ids:
            S[i] = {t: v * k for t, v in S[i].items()}
    for k, v in d['gdp']['real'].items():
        S[k] = {t: x / 1000 for t, x in v.items()}
    for k, v in d['gdp']['cash'].items():
        S[k + 'CASH'] = {t: x / 1000 for t, x in v.items()}
    S |= {k: {t: x / 1000 for t, x in v.items()} for k, v in d['gdp']['pay'].items()}
    S |= {k: {t: x / 1e9 for t, x in v.items()} for k, v in (('CUSTEXP', d['customs']['EXP']), ('CUSTIMP', d['customs']['IMP']))}  # thousands of yen
    S |= {'PX' + k: v for k, v in d['cpi']['index'].items()} | {'CPI' + k: v for k, v in d['cpi']['year'].items()}
    S |= {'E' + k: {y + '-01-01': v / 1000 if k == 'OILUSE' else v for y, v in o.items()} for k, o in d['energy'].items()}  # oil in millions of barrels a day
    # these long daily series are thinned before 2015 to the last day of each month, which the charts cannot tell apart
    for k in [k for k in S if k.startswith('JGB') or k == 'CALL']:
        ends = {}
        for t in sorted(S[k]):
            ends[t[:7]] = t
        S[k] = {t: v for t, v in S[k].items() if t >= '2015' or ends[t[:7]] == t}
    ind, sectors, branches = d['accounts']['industry'], {}, {}
    for n, o in ind.items():
        head, _, name = n.partition(' ')
        if head.rstrip('.') in SECTORS and head.endswith('.'):
            sectors[SECTORS[head.rstrip('.')]] = {y: round(v / 1000, 3) for y, v in o.items()}
        elif name in BRANCHES:
            branches[BRANCHES[name]] = {y: round(v / 1000, 3) for y, v in o.items()}
    if len(sectors) != len(SECTORS) or len(branches) != len(BRANCHES):
        raise ValueError(f'{len(sectors)} industries, {len(branches)} factory industries: {sorted(set(BRANCHES.values()) - set(branches))}')
    sectors['TOTAL'] = {y: round(v / 1000, 3) for y, v in ind['Gross domestic product'].items()}
    real = {SECTORS.get(k, k): r({t: v / 1000 for t, v in o.items()}, 3) for k, o in d['output'].items()}
    spend = {('TOTAL' if n.startswith('Domestic') else n.split('.')[0]): {y: round(v / 1000, 3) for y, v in o.items()} for n, o in d['accounts']['spend'].items()}
    return {'generated': at, 'read': min(v['at'] for v in raw.values()), 'series': {k: r(v) for k, v in S.items()}, 'weights': d['cpi']['weights'], 'sectors': sectors, 'branches': branches, 'real': real, 'spend': spend}


PREFECTURES = """Hokkaido Aomori Iwate Miyagi Akita Yamagata Fukushima Ibaraki Tochigi Gunma Saitama Chiba Tokyo Kanagawa Niigata Toyama Ishikawa Fukui Yamanashi Nagano Gifu Shizuoka Aichi Mie Shiga Kyoto Osaka Hyogo Nara Wakayama Tottori Shimane Okayama Hiroshima Yamaguchi Tokushima Kagawa Ehime Kochi Fukuoka Saga Nagasaki Kumamoto Oita Miyazaki Kagoshima Okinawa""".split()  # in the order of the official codes, 01 to 47
SECTIONS = ('farm', 'fish', 'mining', 'building', 'factories', 'utilities', 'info', 'transport', 'shops', 'finance', 'estate', 'professional', 'hotels', 'personal', 'education', 'health', 'postcoop', 'other', 'public')


def places(at):
    """The 47 prefectures, the ages of the people at each census, and the official projection to 2070"""
    raw = {n: data(n) for n in ('places', 'placejobs', 'ages', 'future')}
    P, J, A, F = (raw[n]['data'] for n in ('places', 'placejobs', 'ages', 'future'))
    codes = ['JP'] + [f'{i:02d}' for i in range(1, 48)]
    whole = lambda o: {c: {y: int(v) if v == int(v) else round(v, 2) for y, v in ys.items()} for c, ys in o.items()}
    out = {'generated': at, 'names': dict(zip(codes, ['Japan'] + PREFECTURES)), 'places': {k: whole(o) for k, o in P.items()}}
    # thousands of people in work, by industry; 'unable to classify' is left out of every share
    out['jobs'] = {c: {y: [round((J[f'{i:02d}'][c].get(y) or 0) / 1000, 2) for i in range(1, 20)] for y in J['01'][c]} for c in codes}
    out['jobkeys'] = SECTIONS
    out['ages'] = {c: {y: [round((A[g][c].get(y) or 0) / 1000, 1) for g in sorted(A)] for y in sorted(A['01'][c]) if y >= '1950' and A['20'][c].get(y) is not None} for c in codes}
    out['future'] = F
    return out


def public(at):
    """Government money: budgets, the accounts of every level of government, and debt. Trillions of yen; years are fiscal years from April"""
    raw = {n: data(n) for n in ('budget', 'govt', 'debt', 'gdp')}
    B, G, D = (raw[n]['data'] for n in ('budget', 'govt', 'debt'))
    with open(os.path.join(SRC, 'budget_book.json'), encoding='utf-8') as f:
        K = json.load(f)
    q, gdp = raw['gdp']['data']['cash']['GDP'], {}
    for y in range(1994, 2100):  # the four quarters from April, each published at a yearly rate
        four = [q.get(t) for t in (f'{y}-04-01', f'{y}-07-01', f'{y}-10-01', f'{y + 1}-01-01')]
        if None not in four:
            gdp[str(y)] = round(sum(four) / 4000, 2)
    past = max(B['settled'])
    plans = {y: {'tax': o['tax'], 'spending': o['spending'], 'bonds': o['bonds']} for y, o in K['budgets'].items()}
    now = {y: {'tax': o['tax'], 'spending': o['total'], 'bonds': o['bonds']} for y, o in B['revised'].items()}
    x = K['extra']
    # the ministry's own table lists a budget once parliament has passed it; until then it is the cabinet's proposal
    waiting = {'extra': now.get(x['year'], {}).get('spending', 0) < x['spending'] - 0.01, 'draft': K['draft']['year'] not in now}
    if waiting['extra']:
        now[x['year']] = {k: x[k] for k in ('tax', 'spending', 'bonds')}
    done = {y: {'tax': o['tax'], 'spending': B['spent'][y]['TOTAL'], 'bonds': o['bonds']} for y, o in B['settled'].items() if y in B['spent']}
    tr = lambda o, k=1e-4, n=3: r({t: v * k for t, v in o.items()}, n)
    hold = {k[2:]: tr(v) for k, v in D.items() if k.startswith('H_')}
    return {'generated': at, 'read': min(v['at'] for n, v in raw.items() if n != 'gdp'), 'last': past, 'waiting': waiting, 'gdp': gdp, 'plan': plans, 'revised': now, 'actual': done, 'spent': B['spent'], 'book': K, 'levels': G['levels'], 'functions': G['functions'],
            'owed': {k: r(v, 3) for k, v in B['owed'].items()}, 'holders': hold, 'bills': {k[2:]: tr(v) for k, v in D.items() if k.startswith('T_')},
            'net': {'ASSETS': tr(D['GOVASSETS']), 'NET': tr(D['GOVNET']), 'FUND': tr(D['PENSIONFUND'])}, 'month': {k: tr(D[k], n=4) for k in ('DEBT', 'BYBOJ', 'TAXIN', 'SOCIALOUT', 'DEFENCEOUT', 'WORKSOUT', 'LOCALOUT')}, 'bis': {k: r(v, 1) for k, v in D['bis'].items()}}


if __name__ == '__main__':
    C.write_json('jp_public.json', public(C.now_utc().isoformat(timespec='minutes')))
    C.write_json('jp_places.json', places(C.now_utc().isoformat(timespec='minutes')))
    C.write_json('jp.json', build(C.now_utc().isoformat(timespec='minutes')))
