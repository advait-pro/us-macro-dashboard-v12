"""India: the rural jobs scheme (MGNREGS), by state and financial year, from the district file that scripts/govdata_big.py
adds up into archive/in/govbig/jobs.json. Writes site/data/in_work.json. The figures run up from April, so March is the year."""
import json
import os

import common as C

SRC = os.path.join(C.ROOT, 'archive', 'in', 'govbig', 'jobs.json')
# Ministry of Rural Development, printed in the Economic Survey: table VI.22 of 2022-23, VII.8 of 2023-24
SURVEY = {'days': {'2018-19': 2679, '2019-20': 2654, '2020-21': 3891, '2021-22': 3633, '2022-23': 2938, '2023-24': 3092},  # million days
          'perhome': {'2018-19': 50.9, '2019-20': 48.4, '2020-21': 51.5, '2021-22': 50.1, '2022-23': 47.8, '2023-24': 52.1},
          'women': {'2018-19': 54.6, '2019-20': 54.8, '2020-21': 53.2, '2021-22': 54.7, '2022-23': 57.5, '2023-24': 58.9}}
DAYS, WOMEN, SC, ST, HOMES, PEOPLE, HUNDRED, ACTIVE, WAGES = range(9)  # columns of jobs.json


def fy(m):
    y = int(m[:4]) - (m[5:] < '04')
    return f'{y}-{(y + 1) % 100:02d}'


def undouble(A):
    """The file holds several readings of each district in a month, and the summary uses the largest. In March 2026 one reading
    has every Madhya Pradesh figure exactly twice what it should be. Where the kept district rows prove that for every
    district (its budget is exactly twice the budget in all its other readings), the state's sums are halved."""
    out = []
    for m, o in A.items():
        d = {}
        for r in o.get('parts') or []:
            d.setdefault(r[0], []).append(r)
        two = []
        for rs in d.values():
            big = max(rs, key=lambda r: r[2])
            two.append(len(rs) > 1 and all(big[5] == 2 * r[5] for r in rs if r is not big))
        if two and all(two):
            x = o['by']['MADHYA PRADESH']
            o['by']['MADHYA PRADESH'] = [v / 2 for v in x[:-1]] + x[-1:]  # the last item counts districts
            out.append([m, 'MP'])
    return out


def measures(x):
    """one row of sums -> what the page shows; small places are left out where a ratio would mean little"""
    o = {'days': x[DAYS] / 1e6, 'homes': x[HOMES] / 1e6}
    if x[HOMES] >= 1000:
        o.update(perhome=x[DAYS] / x[HOMES], women=x[WOMEN] / x[DAYS] * 100, hundred=x[HUNDRED] / x[HOMES] * 100, scst=(x[SC] + x[ST]) / x[DAYS] * 100)
    if x[DAYS] >= 1e7:  # wages are booked when paid, so in small places they can belong to other years' work
        o['pay'] = x[WAGES] * 1e5 / x[DAYS]
    return o


def build(at, code, pop, cpi):
    if not os.path.exists(SRC):
        return None
    A = json.load(open(SRC))['at']
    halved = undouble(A)
    st, nat, odd, missing, sums = {}, {}, [], {}, {}
    before = {}
    for m in sorted(k for k in A if k[5:] == '03'):
        y, rows = fy(m), {code(s): v for s, v in A[m]['by'].items()}
        assert None not in rows, f'unknown state in {m}'
        for c in list(rows):  # registered workers do not double in a year: a state total has been read as a district
            if before.get(c) and rows[c][ACTIVE] > 1.6 * before[c][ACTIVE] and rows[c][ACTIVE] > 1e6:
                odd.append([y, c])
                del rows[c]
        before = {**before, **rows}
        for c, x in rows.items():
            for k, v in measures(x).items():
                st.setdefault(k, {}).setdefault(c, {})[y] = v
            p = (pop.get(c) or {}).get(y)
            if p:
                st.setdefault('head', {}).setdefault(c, {})[y] = x[DAYS] / (p * 1e6) * 100
        t = [sum(x[i] for x in rows.values()) for i in range(9)]
        n = measures(t)
        n.update(sc=t[SC] / t[DAYS] * 100, st=t[ST] / t[DAYS] * 100, people=t[PEOPLE] / 1e6, hundreds=t[HUNDRED] / 1e6, wages=t[WAGES] / 1e4)  # wages in billions of rupees
        whole = 'TG' in rows and not any(o[0] == y for o in odd)
        if not whole:
            missing[y] = 'TG' if 'TG' not in rows else odd[-1][1]
        for k, v in n.items():
            if whole or k in ('pay', 'sc', 'st', 'scst', 'hundred'):
                nat.setdefault(k, {})[y] = v
        sums[y] = {k: n[k] for k in ('days', 'perhome', 'women', 'people', 'hundreds')} if whole else None
    for k, o in SURVEY.items():  # the ministry's own totals where it prints them
        nat[k] = {**nat.get(k, {}), **o}
    for y in ('2018-19', '2019-20'):
        nat['homes'][y] = SURVEY['days'][y] / SURVEY['perhome'][y]
    # pay at the prices of the newest year, using consumer prices averaged over each financial year
    px = {}
    for d, v in cpi.items():
        px.setdefault(fy(d[:7]), []).append(v)
    px = {y: sum(v) / 12 for y, v in px.items() if len(v) == 12}
    if nat.get('pay'):
        z = max(y for y in nat['pay'] if y in px)
        nat['payreal'] = {y: v * px[z] / px[y] for y, v in nat['pay'].items() if y in px}
    # work in each month: the running total less the month before's
    mon, ks = {}, sorted(A)
    for a in ks:
        d = sum(x[DAYS] for x in A[a]['by'].values()) / 1e6
        y, m = int(a[:4]), int(a[5:])
        p = f'{y}-{m - 1:02d}' if m > 1 else f'{y - 1}-12'
        if any(o[0] == fy(a) for o in odd) and m == 3:
            continue
        if m == 4:
            mon[a + '-01'] = d
        elif p in A:
            mon[a + '-01'] = d - sum(x[DAYS] for x in A[p]['by'].values()) / 1e6
    mon.pop(max(ks) + '-01', None)  # the newest month in the file may have been cut short
    first = min(mon) if mon else None
    if first:  # only the unbroken run of months up to the newest
        run, k = [], max(mon)
        while k in mon:
            run.append(k)
            y, m = int(k[:4]), int(k[5:7])
            k = f'{y}-{m - 1:02d}-01' if m > 1 else f'{y - 1}-12-01'
        mon = {k: mon[k] for k in sorted(run)}
    r = lambda o: {k: r(v) for k, v in o.items()} if isinstance(o, dict) else round(o, 3) if isinstance(o, float) else o  # noqa: E731
    return r({'generated': at, 'states': st, 'nation': {k: dict(sorted(v.items())) for k, v in nat.items()}, 'months': mon, 'sums': sums, 'incomplete': missing, 'halved': halved, 'last': max(A)})
