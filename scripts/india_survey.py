"""India: long series from the Statistical Appendix of the Economic Survey, kept in archive/in/survey.json by
tools/survey/read.py (run by hand once a year, when a new Survey comes out). Writes site/data/in_survey.json."""
import json
import os

import common as C

SRC = os.path.join(C.ROOT, 'archive', 'in', 'survey.json')
# growth the chapters of each Survey expected for the financial year after it, in %
SAID = [['2023-24', '2022-23', 6.0, 6.8], ['2024-25', '2023-24', 6.5, 7.0], ['2025-26', '2024-25', 6.3, 6.8], ['2026-27', '2025-26', 6.8, 7.2]]


def fy(y):
    return f'{y}-{(y + 1) % 100:02d}'


def years(s):
    """Sums of four quarters, by financial year."""
    o = {}
    for d, v in s.items():
        o.setdefault(int(d[:4]) - (d[5:7] < '04'), []).append(v)
    return {y: sum(v) for y, v in o.items() if len(v) == 4 and None not in v}


def build(at, S, code, ratios):
    if not os.path.exists(SRC):
        return None
    V = json.load(open(SRC))
    Y, M = V['yearly'], V['monthly']
    N, G = Y['gdp_now'], Y['gdp_real']['gdp']
    out = {}
    ks = sorted(G)
    out['GROWTH'] = {k: (G[k] / G[p] - 1) * 100 for p, k in zip(ks, ks[1:]) if k <= '2022-23'}
    real, now = years(S['GDPR']), years(S['GDPC'])  # the accounts moved to a 2022-23 base in 2026; the Survey still has the old one
    for y in sorted(real):
        if y >= 2023 and y - 1 in real:
            out['GROWTH'][fy(y)] = (real[y] / real[y - 1] - 1) * 100
    for k, col, own in (('INVEST', 'gfcf', 'GFCFC'), ('EXP', 'exp', 'EXPTC'), ('IMP', 'imp', 'IMPTC')):
        out[k] = {y: v / N['gdp'][y] * 100 for y, v in N[col].items() if y <= '2021-22'}
        out[k].update({fy(y): v / now[y] * 100 for y, v in years(S.get(own) or {}).items() if y >= 2022 and y in now})
    sv = Y['saving']
    out.update(SAVE=sv['total'], SAVEH=sv['house'], SAVEC=sv['corp'], SAVEG=sv['public'], INCOME=Y['income']['percap_real'])
    g = Y['gva_now']
    parts = ('farm', 'industry', 'trade', 'finance', 'public')
    # shares of the sum of the five, because for early years the printed parts do not add up to the printed total
    out.update({'MIX' + p: {y: g[p][y] / sum(g[q][y] for q in parts) * 100 for y in g['all']} for p in parts})
    out.update({'EAT' + k: Y['eat'][k] for k in ('oil', 'sugar', 'power')})
    out.update({k.upper(): v for k, v in Y['animal'].items()})
    out['EGGS'] = {y: v / 1000 for y, v in out['EGGS'].items()}  # billions
    out['FISH'] = {y: v / 1000 for y, v in out['FISH'].items()}  # million tonnes
    out.update(COAL=Y['coal']['coal'])
    out.update({'CAP' + k: Y['plant'][k] for k in ('hydro', 'thermal', 'renew', 'nuclear', 'utilities')})
    out['GENERATED'] = Y['power']['utilities']
    out['RESERVES'] = {y: v / 1000 for y, v in Y['reserves']['all'].items()}
    out['COVER'] = {y: v / Y['trade']['imp'][y] * 12 for y, v in Y['reserves']['all'].items() if Y['trade']['imp'].get(y)}
    out.update(REER=Y['reer']['reer'], NEER=Y['reer']['neer'])
    out.update({'EQ' + k: {y: v / 100 for y, v in Y['equity'][k].items()} for k in ('public', 'rights', 'qip', 'pref', 'all')})  # crore to billions
    out.update({'BD' + k: {y: v / 100 for y, v in Y['bonds'][k].items()} for k in ('public', 'private', 'all')})
    out = {k: {y: round(v, 4) for y, v in s.items() if v is not None} for k, s in out.items()}
    mon = {'PAYROLL': (M['epfo']['net'], .1), 'NEWEPF': (M['epfo']['new'], .1), 'PORTS': (M['hfi1']['ports'], .1), 'EWAY': (M['hfi1']['eway'], 10), 'AAA': (M['hfi3']['aaa10'], 1), 'G10': (M['hfi3']['g10'], 1)}
    fix = {'Manipur a': 'Manipur', 'Jammu & Kashmir': 'Jammu and Kashmir', 'A & N Islands': 'Andaman and Nicobar Islands'}
    lit = {('All India' if k.startswith('All India') else fix.get(k, k)): v for k, v in V['literacy'].items()}
    A = V['across']
    owed = {k: {y: round(v / 1000, 3) for y, v in o.items()} for k, o in A['owed'].items()}  # billions of dollars, end of March
    money = {k: o for k, o in A['money'].items()}
    # against a year's output: the debt at the end of March over the four quarters just ended, in dollars at each month's rate
    usd = S['USDM']
    gdp = {}
    for d, v in S['GDPC'].items():
        y, m = int(d[:4]), int(d[5:7])
        r = [usd[f'{y}-{k:02d}-01'] for k in range(m, m + 3) if f'{y}-{k:02d}-01' in usd]
        if len(r) == 3:
            gdp.setdefault(y - (m < 4), []).append(v / (sum(r) / 3))
    owed['gdp'] = {y: round(v / sum(gdp[int(y) - 1]) * 100, 3) for y, v in owed['all'].items() if len(y) == 4 and len(gdp.get(int(y) - 1, [])) == 4}
    banked = {}
    for n, (dep, crd) in V['banked'].items():
        c = 'IN' if n == 'ALL INDIA' else code('Dadra and Nagar Haveli and Daman and Diu' if n.startswith('Dadra') else n) if not n.isupper() else None
        if c:
            banked[c] = {'dep': {y: v / 100 for y, v in dep.items()}, 'crd': {y: v / 100 for y, v in crd.items()}}  # crore to billions
        elif not n.isupper():
            raise SystemExit(f'no state called {n}')
    # the Survey's loans by state for March 2022 are on another basis than its other years; the Reserve Bank's own ratio of
    # loans to deposits agrees with the Survey in every other year, so loans for that date are deposits times that ratio
    odd = sorted({y for c, b in banked.items() for y, v in b['crd'].items() if ratios.get(c, {}).get(y) and abs(v / b['dep'][y] * 100 - ratios[c][y]) > 0.5})
    for y in odd:
        for c, b in banked.items():
            if c != 'IN' and y in b['crd']:
                b['crd'][y] = round(b['dep'][y] * ratios[c][y] / 100, 2) if ratios.get(c, {}).get(y) else None
    return {'generated': at, 'edition': V['editions'][-1], 'y': out, 'general': A['general'], 'owed': owed, 'money': money, 'banked': banked, 'redone': odd, 'm': {k: [[d + '-01', round(v * m, 3)] for d, v in s.items()] for k, (s, m) in mon.items()}, 'literacy': lit, 'said': [[*r, out['GROWTH'].get(r[0])] for r in SAID]}
