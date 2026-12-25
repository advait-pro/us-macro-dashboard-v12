"""Germany: turns archive/de/*.json (scripts/de.py) into site/data/de.json. Money is in billions of euros."""
import json
import os

import common as C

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


if __name__ == '__main__':
    C.write_json('de_public.json', public(C.now_utc().isoformat(timespec='minutes')))
    C.write_json('de_states.json', states(C.now_utc().isoformat(timespec='minutes')))
    out = build(C.now_utc().isoformat(timespec='minutes'))
    C.write_json('de.json', out)
    for k, v in out['series'].items():
        print(f'{k:12}{len(v):6} {v[0][0]} {v[0][1]:>12} … {v[-1][0]} {v[-1][1]:>12}')
