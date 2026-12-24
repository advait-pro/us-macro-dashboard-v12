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


if __name__ == '__main__':
    out = build(C.now_utc().isoformat(timespec='minutes'))
    C.write_json('de.json', out)
    for k, v in out['series'].items():
        print(f'{k:12}{len(v):6} {v[0][0]} {v[0][1]:>12} … {v[-1][0]} {v[-1][1]:>12}')
