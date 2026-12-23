"""India: series built from the data.gov.in files that scripts/govdata.py keeps in archive/in/gov/. Writes site/data/in_gov.json.

Series: {key: [[date, value], ...]}. Months are dated the first, financial years (April to March) 1 October.
"""
import glob
import json
import os
import re

import common as C

DIR = os.path.join(C.ROOT, 'archive', 'in', 'gov')
MON = {m: i for i, m in enumerate('January February March April May June July August September October November December'.split(), 1)}


def f(x):
    try:
        return float(str(x).replace(',', '').strip())
    except ValueError:
        return None


def file(pre):
    p = glob.glob(os.path.join(DIR, pre + '*.json'))
    return json.load(open(p[0])) if p else None


def months(pre, item=2, val=3):
    """{item: {month: value}} for the petroleum files, a row for each month and item"""
    out = {}
    for r in (file(pre) or {'rows': []})['rows']:
        v = f(r[val])
        if v is not None:
            out.setdefault(r[item].strip(), {})[f'{r[1]}-{MON[r[0]]:02d}-01'] = v
    return out


def total(o, names=None):
    """Sum by month, only where every item reports"""
    parts = [o[n] for n in (names or o) if n in o]
    return {d: sum(p[d] for p in parts) for d in sorted(set.union(*map(set, parts)) if parts else ()) if all(d in p for p in parts)}


def fuel_trade(S):
    """Oil imports and exports: each month has three blocks of rows in one order, weight, then rupees, then dollars"""
    names = {'CRUDE OIL': 'CRUDEIM', 'PRODUCT IMPORT*': 'FUELIM', 'TOTAL PRODUCT EXPORT': 'FUELEX', 'NET IMPORT': 'NETIM', 'TOTAL IMPORT': 'OILIM'}
    for r in (file('518e560e') or {'rows': []})['rows']:
        k = names.get(re.sub(r'\s+', ' ', r[2]).strip())
        if k:
            for col, u in ((4, 'T'), (6, 'D')):
                v = f(r[col])
                if v is not None:
                    S.setdefault(k + u, {})[f'{r[1]}-{MON[r[0]]:02d}-01'] = v / 1000  # million tonnes; billions of dollars


def years(pre, cols, div=1):
    """{column number: {financial year: value}} for a table with a row for each year; part years are left out"""
    out = {c: {} for c in cols}
    for r in (file(pre) or {'rows': []})['rows']:
        y = str(r[0]).strip()
        if re.fullmatch(r'\d{4}-\d\d', y):
            for c in cols:
                if f(r[c]) is not None:
                    out[c][f'{y[:4]}-10-01'] = f(r[c]) / div
    return out


def calendar(pre, cols):
    out = {c: {} for c in cols}
    for r in (file(pre) or {'rows': []})['rows']:
        if re.fullmatch(r'\d{4}', str(r[0]).strip()):
            for c in cols:
                if f(r[c]) is not None:
                    out[c][f'{str(r[0]).strip()}-07-01'] = f(r[c])
    return out


def travel(S):
    """Railways, tolls, flights, visitors and road deaths. A last year is left out where another table shows it is unfinished."""
    S['RAIL'] = years('5fb06', (1,))[1]
    S['TOLL'] = years('207bb', (3,), 100)[3]
    fly = years('3cedd', (1, 2), 1e6)
    S['FLYHOME'], S['FLYAWAY'] = ({d: v for d, v in fly[c].items() if d < '2024-10'} for c in (1, 2))
    vis = calendar('1f600', (1, 3))
    S['VISIT'], S['VISITNRI'] = vis[1], vis[3]
    S['TRIPS'] = {d: v / 1e6 for d, v in calendar('146c04', (1,))[1].items()}
    S['TRIPS'] = {d: v for d, v in S['TRIPS'].items() if d >= '2011'}
    S['VISIT'] = {d: v for d, v in S['VISIT'].items() if d >= '2011'}
    road = calendar('14144', (2, 10, 11))
    S['ROADDEATHS'], S['ROADHEAD'], S['ROADCAR'] = ({d: v / k for d, v in road[c].items()} for c, k in ((2, 1000), (10, 1), (11, 1)))


def power(S):
    """Electricity by source from the state table's all-India row, and the highest demand of the year"""
    t = file('680a7')
    r = next((x for x in (t or {'rows': []})['rows'] if str(x[1]).strip() == 'All India Total'), None)
    if r:
        n = {re.sub(r'\s+', ' ', a).strip(): f(v) or 0 for a, v in zip(t['names'], r)}
        for y in range(2020, 2025):  # the source marks 2025-26 as running to February only
            h, d = f'{y}-{(y + 1) % 100:02d} - ', f'{y}-10-01'
            green = n[h + 'Renewable - Total Renewable Energy']
            big = {'Hydro': n[h + 'Renewable - Large Hydro'], 'Solar': n[h + 'Renewable - Solar'], 'Wind': n[h + 'Renewable - Wind']}
            coal = n[h + 'Thermal - Coal'] + n[h + 'Thermal - Lignite']
            for k, v in {'Coal': coal, 'Gas and oil': n[h + 'Total Thermal'] - coal, 'Nuclear': n[h + 'Nuclear'], **big, 'Biomass and small hydro': green - sum(big.values())}.items():
                S.setdefault('P:' + k, {})[d] = v / 1000
            S.setdefault('PALL', {})[d] = n[h + 'Grand Total'] / 1000
    a, b = years('a5cbf', (1, 6), 1), years('e7cbb', (5, 7), 1)
    S['PEAK'] = {d: v / 1000 for d, v in {**a[1], **{d: v for d, v in b[5].items() if d < '2025-10'}}.items()}
    S['PEAKGAP'] = a[6]


def money(S):
    """Loans written off by sector and small-business loans under the Mudra scheme, in billions of rupees"""
    for r in (file('ccaae') or {'rows': []})['rows']:
        k = {'Large Industries': 'WOIND', 'Large Services': 'WOSERV', 'Agriculture and Allied Activities': 'WOFARM'}.get(r[1])
        if k and re.fullmatch(r'\d{4}-\d\d', str(r[2]).strip()):
            S.setdefault(k, {})[f'{r[2][:4]}-10-01'] = f(r[3]) / 100
    m, w = years('ef8aa', (2, 4, 6, 8), 100), years('e57b7', (1, 2), 100)
    S['MUDRAS'], S['MUDRAK'], S['MUDRAT'], S['MUDRA'] = m[2], m[4], m[6], m[8]
    S['PSBOFF'], S['PSBBACK'] = w[1], w[2]


def visitors():
    """Foreign tourists by country of nationality, thousands"""
    t = file('3ca2e')
    return {n: {str(r[0]): round(f(r[i]) / 1000, 1) for r in t['rows'] if f(r[i]) is not None} for i, n in enumerate(t['names']) if i} if t else {}


def by_state(code, pre, first, ys, name=1, div=1, skip=('total', 'grand total', 'state not indicated', 'other territory', 'centre jurisdiction', 'gst collection (domestic)', 'imports', 'total gst collection')):
    """{state: {year: value}}; two rows for one present state (Dadra and Nagar Haveli, Daman and Diu) are added together"""
    out, lost = {}, []
    for r in (file(pre) or {'rows': []})['rows']:
        n = re.sub(r'\s+', ' ', str(r[name])).strip().upper()
        c = code.get(re.sub(r'^THE ', '', n)) or ('DN' if n in ('DADRA AND NAGAR HAVELI', 'DAMAN AND DIU') else None)
        if not c:
            if n.lower() not in skip:
                lost.append(n)
            continue
        o = out.setdefault(c, {})
        for i, y in enumerate(ys):
            v = f(r[first + i])
            if v is not None:
                o[y] = round(o.get(y, 0) + v / div, 4)
    return out, lost


def build(at, names=None):
    S, use = {}, months('7b624b4a')
    if not use:
        return None
    for k, ns in {'PETROL': ['MS'], 'DIESEL': ['HSD'], 'JET': ['ATF'], 'LPG': ['LPG'], 'BITUMEN': ['Bitumen'], 'NAPHTHA': ['Naphtha'], 'PETCOKE': ['Petroleum coke'], 'FUELOIL': ['FO & LSHS'],
                  'KEROSENE': ['SKO'], 'OTHERFUEL': ['Others', 'LDO', 'Lubricants & Greases'], 'FUEL': None}.items():
        S[k] = {d: v / 1000 for d, v in total(use, ns).items()}
    made, run, well = months('8b75d7c2'), months('8d3b6596'), months('7932c3ed')
    for k, ns in {'MADEDIESEL': ['HSD-VI', 'HSD Others'], 'MADEPETROL': ['MS-VI', 'MS Others'], 'MADEJET': ['ATF'], 'MADELPG': ['LPG']}.items():
        S[k] = {d: v / 1000 for d, v in total(made, ns).items()}
    S['REFINED'] = {d: v / 1000 for d, v in run.get('GRAND TOTAL', {}).items()}
    for k, n in {'REFIOC': 'IOCL TOTAL', 'REFBPCL': 'BPCL-TOTAL', 'REFHPCL': 'HPCL-TOTAL', 'REFRIL': 'RIL TOTAL'}.items():
        S[k] = {d: v / 1000 for d, v in run.get(n, {}).items()}
    S['WELLS'] = well.get('Total ( Crude oil + Condensate)', {})
    S['WELLSCRUDE'] = well.get('Total crude oil', {})  # without condensate, which is how the Reserve Bank counts it
    fuel_trade(S)
    # crude: dollars over tonnes, at 7.33 barrels a tonne
    S['CRUDEPX'] = {d: S['CRUDEIMD'][d] * 1000 / (t * 7.33) for d, t in S.get('CRUDEIMT', {}).items() if d in S.get('CRUDEIMD', {}) and t}
    for (c, v), k in zip(years('01079ce8', (1, 2, 5, 6, 8), 1000).items(), ('WIND', 'SUN', 'SMALLHYDRO', 'HYDRO', 'GREEN')):  # million units to billion units
        S[k] = v
    # the table above stops partway through 2024-25 without saying so; the state table's all-India row has that year in full, and replaces it from 2020-21
    st = file('43d2eb43')
    for r in (st or {'rows': []})['rows']:
        if str(r[1]).strip() == 'All India Total':
            for i, y in enumerate(range(2020, 2025)):  # 2025-26 is there too, but is not finished
                for k, c in (('WIND', 0), ('SUN', 1), ('SMALLHYDRO', 4), ('HYDRO', 5), ('GREEN', 7)):
                    S[k][f'{y}-10-01'] = f(r[2 + 8 * i + c]) / 1000
    if not st:
        for k in ('WIND', 'SUN', 'SMALLHYDRO', 'HYDRO', 'GREEN'):
            S[k].pop('2024-10-01', None)
    if S['GREEN']:
        S['BIO'] = {d: v - sum(S[k][d] for k in ('WIND', 'SUN', 'SMALLHYDRO', 'HYDRO')) for d, v in S['GREEN'].items()}
    travel(S)
    power(S)
    money(S)
    S['TOURUSD'] = {d: v / 1000 for d, v in calendar('6e628', (3,))[3].items() if d >= '2011'}
    out = {'generated': at, 'series': {k: [[d, round(v, 4)] for d, v in sorted(s.items())] for k, s in S.items() if s}}
    # foreign direct investment: totals since April 2000, one set of rows for each cut-off date
    fdi = {}
    for n, _, usd, _, _, to in (file('e1c37ff8') or {'rows': []})['rows']:
        d = '-'.join(reversed(to.split('/')))
        fdi.setdefault(re.sub(r'\s+', ' ', n).strip(), {})[d] = usd / 1000
    out['fdi'] = {n: {d: round(v, 3) for d, v in sorted(o.items())} for n, o in fdi.items()}
    code = {re.sub(r'^THE ', '', v.upper()): k for k, v in (names or {}).items()}
    out['states'] = {}
    for k, a in {'roaddeaths': ('17249', 2, range(2020, 2025)), 'startups': ('2f925', 2, range(2020, 2024)),  # 2024 is not finished in the source
                 'fdi': ('174da', 3, ('2020-21', '2021-22', '2022-23', '2023-24')), 'gst': ('5d0b8', 3, ('2020-21', '2021-22', '2022-23', '2023-24'), 2, 100)}.items():
        o, lost = by_state(code, a[0], a[1], [str(y) for y in a[2]], *a[3:])
        if o:
            out['states'][k] = o
        if lost:
            print(f'  data.gov.in {k}: no state for {lost}')
    # village homes with a tap: those there in August 2019, plus the ones added each financial year
    taps = {}
    for r in (file('d60ef') or {'rows': []})['rows']:
        c = 'IN' if str(r[1]).strip() == 'Total' else code.get(re.sub(r'\s+', ' ', str(r[1])).strip().upper())
        if c and f(r[2]):
            have, o = f(r[3]) or 0, {}  # each year ends on March 31; the last one runs to February 6, 2025
            for i, y in enumerate(range(2019, 2024)):
                have += f(r[4 + i]) or 0
                o[f'{y}-{y - 1999}'] = have
            o['2024-25'] = f(r[10])
            taps[c] = {y: round(v / f(r[2]) * 100, 2) for y, v in o.items() if v is not None}
    if taps:
        out['states']['taps'] = taps
    out['visitors'] = visitors()
    t = file('c90b8')
    out['ports'] = {re.sub(r'\s*(Port )?(Authority|Limited)$', '', r[1].strip(), flags=re.I): [f(v) for v in r[2:]] for r in t['rows']} if t else {}
    out['portyears'] = t['names'][2:] if t else []
    # small firms: every district's running count, added up to states
    ms = {}
    for kind, pre in (('all', 'f8cd85a1'), ('make', 'ae789703'), ('serve', 'c3dfe7e6')):
        x = file(pre)
        if x:
            o = ms.setdefault(kind, {'at': x['updated'][:10], 'by': {}})['by']
            for st, _, _, _, med, mic, sm, tot in x['rows']:
                a = o.setdefault(code.get(re.sub(r'^THE ', '', st.strip().upper()), st.strip()), [0, 0, 0, 0])
                for i, v in enumerate((mic, sm, med, tot)):
                    a[i] += int(f(v) or 0)
    out['msme'] = ms
    # the file only ever holds today's count, so each month's is kept to build a history
    if ms.get('all'):
        p = os.path.join(C.ROOT, 'archive', 'in', 'msme_by_month.json')
        kept = json.load(open(p)) if os.path.exists(p) else {}
        kept[ms['all']['at'][:7]] = {k: v[3] for k, v in sorted(ms['all']['by'].items())}
        json.dump(kept, open(p, 'w'), separators=(',', ':'))
        ms['months'] = kept
    out['plans'] = {'at': (file('424d78ab') or {}).get('updated', '')[:10], 'by': {r[0].strip(): r[1:4] for r in (file('424d78ab') or {'rows': []})['rows']}}
    return out
