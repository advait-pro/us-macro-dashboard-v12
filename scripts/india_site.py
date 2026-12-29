"""India: turns the downloads in archive/in (scripts/india.py) into the files the pages read.

python3 scripts/india_site.py      writes site/data/in.json, in_states.json, in_public.json, in_curve.json, in_trade.json, in_rbi.json

Money is in billions of rupees unless a name says otherwise (the sources print crore; 100 crore = 1 billion). Financial
years run April to March; a yearly figure is dated October 1, the middle of its year, and a figure "at end-March" March 31."""
import datetime as dt
import calendar
import json
import os
import re

import common as C
import india_banks as IB
import india_gov as IG
import india_survey as IS
import india_water as IR
import india_work as IW
from india import OUT

MON = {m: i + 1 for i, m in enumerate(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'])}
SHORT = {m[:3]: i for m, i in MON.items()}
IND = {'AGR': 'Agriculture, Livestock, Forestry and Fishing', 'MIN': 'Mining and Quarrying', 'MFG': 'Manufacturing', 'UTL': 'Electricity, Gas, Water Supply & Other Utility Services', 'CON': 'Construction',
       'TRD': 'Trade, Hotels, Transport, Communication & Services Related to Broadcasting', 'FIN': 'Financial, Real Estate & Professional Services', 'PUB': 'Public Administration, Defence & Other Services', 'TOTAL': 'Total Gross Value Added'}
SECTIONS = {'AGR': 'Farming, forestry and fishing', 'MIN': 'Mining', 'MFG': 'Manufacturing', 'UTL': 'Electricity, gas and water', 'CON': 'Construction', 'TRD': 'Trade, hotels, transport and communication', 'FIN': 'Finance, real estate and professional services', 'PUB': 'Government and other services', 'TOTAL': 'Whole economy'}
# state codes in the order they are shown; the pages place them on a tile map
STATES = {'AN': 'Andaman and Nicobar Islands', 'AP': 'Andhra Pradesh', 'AR': 'Arunachal Pradesh', 'AS': 'Assam', 'BR': 'Bihar', 'CH': 'Chandigarh', 'CT': 'Chhattisgarh', 'DL': 'Delhi', 'DN': 'Dadra and Nagar Haveli and Daman and Diu', 'GA': 'Goa', 'GJ': 'Gujarat', 'HR': 'Haryana', 'HP': 'Himachal Pradesh', 'JK': 'Jammu and Kashmir', 'JH': 'Jharkhand', 'KA': 'Karnataka', 'KL': 'Kerala', 'LA': 'Ladakh', 'LD': 'Lakshadweep',
          'MP': 'Madhya Pradesh', 'MH': 'Maharashtra', 'MN': 'Manipur', 'ML': 'Meghalaya', 'MZ': 'Mizoram', 'NL': 'Nagaland', 'OD': 'Odisha', 'PY': 'Puducherry', 'PB': 'Punjab', 'RJ': 'Rajasthan', 'SK': 'Sikkim', 'TN': 'Tamil Nadu', 'TG': 'Telangana', 'TR': 'Tripura', 'UP': 'Uttar Pradesh', 'UK': 'Uttarakhand', 'WB': 'West Bengal'}


def L(n):
    p = os.path.join(OUT, n + '.json')
    return json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}


def rows(p):
    return [{**p['same'], **dict(zip(p['cols'], r))} for r in p['rows']]


def num(x):
    """A printed number, or None for a dash, a dot or a blank"""
    x = re.sub(r'[,\s*#@$]', '', str(x if x is not None else '')).replace('−', '-')
    x = re.sub(r'^\((.*)\)$', r'-\1', x)
    return float(x) if re.fullmatch(r'-?\d+(\.\d+)?', x) else None


def fy(y, day='10-01'):
    """'2025-26' as a date: the middle of that financial year, or its last day"""
    s = int(y[:4])
    return f'{s + 1}-03-31' if day == 'end' else f'{s}-{day}'


def qd(y, q):
    s, k = int(y[:4]), int(q[1])
    return f'{s + (k == 4)}-{(4, 7, 10, 1)[k - 1]:02d}-01'


def md(y, m):
    """Month m of the financial year y"""
    s = int(y[:4])
    return f'{s if m >= 4 else s + 1}-{m:02d}-01'


def code(name):
    n = re.sub(r'[^a-z]', '', re.sub(r'\bislands?\b|\band\b|&|\(.*?\)|union territory|\bN\.', ' ', name, flags=re.I).lower())
    if n.startswith(('nctof', 'delhi', 'nctdelhi')):
        return 'DL'
    alias = {'orissa': 'OD', 'odisha': 'OD', 'uttaranchal': 'UK', 'pondicherry': 'PY', 'jammukashmir': 'JK', 'dadranagarhavelidamandiu': 'DN', 'dnhaveliddd': 'DN', 'dnhavelidd': 'DN', 'puducherry': 'PY', 'telengana': 'TG', 'chattisgarh': 'CT', 'andamannicobar': 'AN', 'andaman': 'AN', 'tamilnadu': 'TN', 'allindia': 'IN', 'india': 'IN'}
    if n in alias:
        return alias[n]
    for c, s in STATES.items():
        if re.sub(r'[^a-z]', '', re.sub(r'\bislands\b|\band\b', ' ', s, flags=re.I).lower()) == n:
            return c
    return None


R = L('rbi')
S = {}  # every national series: id -> {date: value}


def tab(k):
    return [r for t in R[k]['tables'] for r in t]


def yearly(k, col, div=1, day='10-01', strict=r'\d{4}-\d\d'):
    out = {}
    for r in tab(k):
        m = re.match(strict, r[0].strip())
        if m and len(r) > col and num(r[col]) is not None:
            out[fy(m[0], day)] = num(r[col]) / div
    return out


def by_month(k, start=0, col=None):
    """Tables with a financial year in the first column and April to March across"""
    out = {}
    for r in tab(k):
        m = re.match(r'(\d{4}-\d\d)', r[0])
        if m and len(r) >= 13:
            for i in range(12):
                v = num(r[1 + i])
                if v is not None:
                    out[md(m[1], (i + 3) % 12 + 1)] = v
    return out


def growth(s, lag=12):
    out = {}
    for d, v in s.items():
        p = f'{int(d[:4]) - 1}{d[4:]}'
        if s.get(p):
            out[d] = (v / s[p] - 1) * 100
    return out


def linked(new, old, quarter=True):
    """The new base-year figures, carried back with the old ones. Each quarter has its own ratio, taken from 2022-23, the first
    year both cover, so growth in the older years stays as it was published."""
    out = dict(new)
    first = {d: v for d, v in new.items() if '2022-04-01' <= d < '2023-04-01'}
    ratio = {d[5:]: v / old[d] for d, v in first.items() if old.get(d)}
    for d, v in old.items():
        if d < min(new) and d[5:] in ratio:
            out[d] = v * ratio[d[5:]]
    return dict(sorted(out.items()))


def national():
    N = L('national')
    price = {'current_price': 'C', 'constant_price': 'R'}

    def q(i, base, pick=lambda r: True):
        o = {'C': {}, 'R': {}}
        for r in rows(N[f'q{i}_{base}']):
            if pick(r):
                for k, s in price.items():
                    v = num(r.get(k))
                    if v is not None:
                        o[s][qd(r['year'], r['quarter'])] = v
        return o
    for i, n in ((5, 'GDP'), (10, 'CONS'), (9, 'GFCF'), (11, 'GOVT'), (14, 'EXPT'), (15, 'IMPT')):
        a, b = q(i, 2022), q(i, 2011)
        for s in 'CR':
            S[n + s] = {d: v / 100 for d, v in linked(a[s], b[s]).items()}
        ga, gb = growth(a['R']), growth(b['R'])
        S[n + 'Y'] = {**{d: v for d, v in gb.items() if d < '2023-04-01'}, **ga}
    pub = {}
    for b in (2011, 2022):
        for r in rows(N[f'q22_{b}']):
            d = qd(r['year'], r['quarter'])
            if num(r['constant_price']) is not None and (b == 2022 or d < '2023-04-01'):
                pub[d] = num(r['constant_price'])
    S['GDPY'] = dict(sorted(pub.items()))  # the published growth rate, one decimal
    S['GDPCY'] = {**{d: v for d, v in growth(q(5, 2011)['C']).items() if d < '2023-04-01'}, **growth(q(5, 2022)['C'])}
    for n in ('CONS', 'GFCF', 'GOVT', 'EXPT', 'IMPT'):
        S[n + 'SH'] = {d: v / S['GDPC'][d] * 100 for d, v in S[n + 'C'].items() if d in S['GDPC']}
    index, now = {}, {}
    for c, name in IND.items():
        a, b = q(1, 2022, lambda r: r['industry'] == name), q(1, 2011, lambda r: r['industry'] == name)
        index[c] = {d: round(v / 100, 1) for d, v in linked(a['R'], b['R']).items()}
        now[c] = {d: round(v / 100, 1) for d, v in a['C'].items()}
    # shares of each year's output, in the prices of that year, as published on each base
    weight, rank = {c: {} for c in IND}, ['First Advance Estimates', 'Second Advance Estimates', 'Provisional Estimates', 'First Revised Estimates', 'Second Revised Estimates', 'Third Revised Estimates', 'Additional Revision', 'Final Estimates']
    fine, split = {}, {'FINANCE': 'Financial Services', 'ESTATE': 'Real Estate, Ownership of Dwelling & Professional Services', 'ADMIN': 'Public Administration and Defence', 'OTHER': 'Other Services'}
    who = {}
    for b in (2011, 2022):
        best = {}
        for r in rows(N[f'a1_{b}']):
            k = (r['year'], r['industry'], r['subindustry'], r['institutional_sector'])
            v = num(r['current_price'])
            if v is not None and (k not in best or rank.index(r['revision']) > best[k][0]):
                best[k] = (rank.index(r['revision']), v)
        # the total and its parts must come from one estimate: the latest that has them all
        for y in {k[0] for k in best}:
            have = {}
            for r in rows(N[f'a1_{b}']):
                if r['year'] == y and not r['subindustry'] and not r['institutional_sector'] and num(r['current_price']) is not None:
                    have.setdefault(rank.index(r['revision']), {})[r['industry']] = num(r['current_price'])
            full = [k for k, o in have.items() if len(o) == max(map(len, have.values()))]
            for k in [k for k in best if k[0] == y and k[1] and not k[2] and not k[3]]:
                del best[k]
            for i, v in have[max(full)].items():
                best[(y, i, None, None)] = (max(full), v)
        g = lambda y, i, s=None, o=None: (best.get((y, i, s, o)) or (0, None))[1]  # noqa: E731
        for y in sorted({k[0] for k in best}):
            if b == 2011 and y >= '2022-23':
                continue
            tot = g(y, IND['TOTAL'])
            for c, name in IND.items():
                v = g(y, name)
                if v is None and c in ('TRD', 'FIN', 'PUB'):
                    p = {'TRD': ['Trade, Repair, Hotels and Restaurants', 'Transport, Storage, Communication & Services Related to Broadcasting'], 'FIN': [split['FINANCE'], split['ESTATE']], 'PUB': [split['ADMIN'], split['OTHER']]}[c]
                    v = sum(g(y, x) for x in p) if all(g(y, x) for x in p) else None
                if v is not None:
                    weight[c][y] = round(v / tot * 100, 3)
            for c, name in split.items():
                if g(y, name):
                    fine.setdefault(c, {})[y] = round(g(y, name) / tot * 100, 3)
            for o in ('Public Non-Financial Corporations', 'Private Non-Financial Corporations', 'Public Financial Corporations', 'Private Financial Corporations', 'General Government', 'Households Including NPISH'):
                if g(y, None, None, o):
                    who.setdefault(o, {})[y] = round(g(y, None, None, o) / tot * 100, 3)
    inv = {}
    for b in (2011, 2022):
        for r in rows(N[f'a9_{b}']):
            o, v = r.get('institutional_sector'), num(r['current_price'])
            if o and v and not (b == 2011 and r['year'] >= '2022-23'):
                inv.setdefault(o, {})[r['year']] = v / 100
    save = {}
    for b in (2011, 2022):
        for r in rows(N.get(f'a20_{b}') or {'same': {}, 'cols': [], 'rows': []}):
            o, v = r.get('institutional_sector'), num(r['current_price'])
            if o and v and not (b == 2011 and r['year'] >= '2022-23'):
                save.setdefault(o, {})[r['year']] = v / 100
    return {'index': index, 'nominal': now, 'weight': weight, 'fine': fine, 'who': who, 'invest': inv, 'saving': save}


CPI12 = {'General-Overall': 'CPI', 'Consumer Food Price-Overall': 'FOODY', 'Fuel and Light-Overall': 'FUELY', 'Housing-Overall': 'RENTY', 'Vegetables': 'VEGY', 'Cereals and Products': 'CERY', 'Pulses and Products': 'PULSEY', 'Oils and Fats': 'OILSY', 'Milk and Products': 'MILKY', 'Clothing and Footwear-Overall': 'CLOTHY', 'Health': 'HEALTHY', 'Education': 'EDUY', 'Transport and Communication': 'TRANSY', 'Personal Care and Effects': 'CAREY'}


def prices():
    N, P, B = L('newprices'), L('prices'), L('bulletins')
    st = {}
    for k, p in N.items():
        if not re.match('(new|back)', k):
            continue
        for r in rows(p):
            d = f"{r['year']}-{MON[r['month']]:02d}-01"
            who = code(r['state'])
            if r['sector'] in ('Combined',) and who:
                st.setdefault(who, {})[d] = (num(r['index']), num(r['inflation']))
            elif who == 'IN':
                S.setdefault('CPI' + r['sector'][0] + 'Y', {})[d] = num(r['inflation'])
    # to 2025, the rates published at the time on the 2012 base: the new index has none for its first year, and for states none before it
    for r in (r for y in range(2014, 2026) for r in rows(P[f'state{y}'])):
        d, w, v = f"{r['year']}-{MON[r['month']]:02d}-01", code(r['state']), num(r['inflation'])
        if w and v is not None and (r['year'] == 2025 or w != 'IN'):
            if r['sector'] == 'Combined':
                st.setdefault(w, {})[d] = ((st[w].get(d) or (None,))[0], v)
            elif w == 'IN':
                S['CPI' + r['sector'][0] + 'Y'][d] = v
    st = {k: dict(sorted(v.items())) for k, v in st.items()}
    S['CPI'] = {d: v[0] for d, v in st['IN'].items()}
    S['CPIY'] = {d: v[1] for d, v in st['IN'].items() if v[1] is not None}
    old = {}
    for y in range(2013, 2026):
        for r in rows(P[f'group{y}']):
            if r['sector'] == 'Combined' and r['subgroup'] in CPI12 or r['subgroup'] == 'Food and Beverages-Overall' and r['sector'] == 'Combined':
                old.setdefault(r['subgroup'], {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['index'])
    old = {k: {d: v for d, v in s.items() if v} for k, s in old.items()}
    # housing is measured in towns only: take the urban row when there is no combined one
    if 'Housing-Overall' not in old:
        old['Housing-Overall'] = {f"{r['year']}-{MON[r['month']]:02d}-01": num(r['index']) for y in range(2013, 2026) for r in rows(P[f'group{y}']) if r['sector'] == 'Urban' and r['subgroup'] == 'Housing-Overall' and num(r['index'])}
    for g, k in CPI12.items():
        if k != 'CPI' and g in old:
            S[k] = growth(old[g])
    # core: everything but food and drink and fuel and light, with the 2012 weights (45.86 and 6.84)
    g, f, e = old['General-Overall'], old['Food and Beverages-Overall'], old['Fuel and Light-Overall']
    S['COREY'] = growth({d: (v * 100 - f[d] * 45.86 - e[d] * 6.84) / 47.30 for d, v in g.items() if d in f and d in e})
    # from January 2026 the kinds of spending are those of the new index
    code_ = {'FOODY': '01.1', 'RENTY': '04.1', 'CLOTHY': '03', 'HEALTHY': '06', 'EDUY': '10', 'TRANSY': '07'}
    new = {k[4:]: v for k, v in N.items() if k.startswith('kind')}
    kinds = {}
    for m, v in sorted(new.items()):
        for c, (nm, ix, yy) in v.items():
            if num(yy) is not None:
                kinds.setdefault(c, {'name': nm, 'y': {}})['y'][m + '-01'] = num(yy)
    # the same split month by month: two bases are never mixed inside one growth rate
    last = max(d for d in S['CPIY'])
    for k, c in code_.items():
        if c in kinds:
            S[k] = {**{d: v for d, v in S[k].items() if d < '2026-01-01'}, **kinds[c]['y']}
    wp = {}
    for k, p in P.items():
        if k.startswith('wpi'):
            for r in rows(p):
                if not r.get('group') and num(r['index_value']):
                    wp.setdefault('old' if 'old' in k else 'new', {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['index_value'])
    a, b = growth(wp['new']), growth(wp.get('old', {}))
    S['WPIY'] = dict(sorted({**{d: v for d, v in b.items() if d not in a}, **a}.items()))
    for m, o in B.items():  # the RBI's own core rate on the new base, from each Bulletin
        if m != 'asked' and 'cpi' in o:
            core(o['cpi']['tables'])
    core(R['b19c']['tables'])
    top = [c for c in kinds if re.fullmatch(r'\d\d', c)]
    return st, {c: kinds[c] for c in sorted(kinds) if c in top or re.fullmatch(r'01\.1\.\d', c)}, last


def core(T):
    head = [r for t in T for r in t if sum(bool(re.match(r'[A-Z][a-z]{2}[a-z]*\.?-\d\d', c)) for c in r) >= 4]
    line = [r for t in T for r in t if re.match(r'Core|CPI excluding food and fuel', r[0], re.I)]
    if head and line:
        m = [re.match(r'([A-Z][a-z]{2})[a-z]*\.?-(\d\d)', c) for c in head[0]][-2:]
        for x, v in zip(m, line[0][-2:]):
            if x and num(v) is not None:
                S['COREY'][f'20{x[2]}-{SHORT[x[1]]:02d}-01'] = num(v)


IIP = {('General', ''): 'IIP', ('Manufacturing', ''): 'IIPMFG', ('Mining', ''): 'IIPMIN', ('Mining & Quarrying', ''): 'IIPMIN', ('Electricity', ''): 'IIPELEC', ('Electricity & Gas Supply', ''): 'IIPELEC', ('Capital Goods', ''): 'IIPCAP', ('Infrastructure/ Construction Goods', ''): 'IIPINFRA', ('Consumer Durables', ''): 'IIPDUR', ('Consumer Non-durables', ''): 'IIPNON',
       ('Manufacturing', 'Manufacture of Motor Vehicles, Trailers and Semi-trailers'): 'IIPCAR', ('Manufacturing', 'Manufacture of Other Transport Equipment'): 'IIPBIKE', ('Manufacturing', 'Manufacture of Other Non-metallic Mineral Products'): 'IIPCEMENT', ('Manufacturing', 'Manufacture of Basic Metals'): 'IIPMETAL'}


def industry():
    new, old = {}, {}
    for k, p in L('industry').items():
        if k == 'asked':
            continue
        for r in rows(p):
            i = IIP.get((r['category'], r['sub_category'] or ''))
            if i:
                box = new if '2022' in r['base_year'][:4] and k.startswith('iip2022') else old
                box.setdefault(i, {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['index'])
    for i in sorted(set(IIP.values())):
        a = growth({d: v for d, v in new.get(i, {}).items() if v})
        b = growth({d: v for d, v in old.get(i, {}).items() if v})
        S[i + 'Y'] = dict(sorted({**{d: v for d, v in b.items() if d not in a}, **a}.items()))
        S[i] = {d: v for d, v in sorted(new.get(i, {}).items()) if v}


def jobs():
    J, W = L('jobs'), L('work')
    for k, n in (('m1', 'PART'), ('m2', 'WORK'), ('m3', 'UNEMP')):
        for r in rows(J[k]):
            if r['AgeGroup'] == '15 years and above':
                s = {'rural + urban': '', 'rural': 'R', 'urban': 'U'}[r['sector']] + {'person': '', 'male': 'M', 'female': 'F'}[r['gender']]
                S.setdefault(n + s, {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['value'])
            elif r['AgeGroup'] == '15-29 years' and r['gender'] == 'person' and r['sector'] == 'rural + urban':
                S.setdefault(n + 'Y15', {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['value'])
    Q = {'Jan-Mar': 1, 'Apr-Jun': 4, 'Jul-Sep': 7, 'Oct-Dec': 10}
    # by quarter for cities, since 2018. The ministry's quarterly worker-ratio table (q2) files men's figures under "person"
    # in some quarters, so it is not used
    for k, n in (('q1', 'PARTQ'), ('q3', 'UNEMPQ')):
        for r in rows(J[k]):
            if r['AgeGroup'] == '15 years and above' and r['sector'] == 'urban' and r['state'] == 'All India':
                d = f"{r['year']}-{Q[r['quarter']]:02d}-01"
                # April to September 2025: the ministry files other figures under men and persons (37% of men at work or
                # looking, against 75% in every other quarter and in its own monthly survey), so those are left out
                if d in ('2025-04-01', '2025-07-01') and r['gender'] != 'female':
                    continue
                S.setdefault(n + {'person': '', 'male': 'M', 'female': 'F'}[r['gender']], {})[d] = num(r['value'])
    st = {'part': {}, 'work': {}, 'unemp': {}, 'fpart': {}, 'mpart': {}, 'regular': {}, 'casual': {}, 'self': {}, 'wage': {}, 'daily': {}}

    def yr(y):  # surveys to 2021-22 run July to June; the calendar year is used from 2022
        return y[5:] + '-07-01' if y.startswith('PLFS') else fy(y, '12-31')
    for n in ('part', 'work', 'unemp'):
        for g, t in ((3, ''), (2, 'f'), (1, 'm')):
            box = {'': n, 'f': 'fpart' if n == 'part' else None, 'm': 'mpart' if n == 'part' else None}[t]
            for typ in (1, 2):
                for r in rows(W.get(f'{n}{typ}_{g}') or {'same': {}, 'cols': [], 'rows': []}):
                    y = r['year']
                    if r['weekly_status'] != 'PS+SS' or r.get('religion') not in (None, 'all') or r.get('socialGroup') not in (None, 'all') or r.get('General_Education') not in (None, 'all') or (typ == 1 and y >= '2022'):
                        continue
                    c, v = code(r['state']), num(r['value'])
                    if c and v is not None:
                        if box:
                            st[box].setdefault(c, {})[yr(y)] = v
                        if c == 'IN':
                            S.setdefault(n.upper() + 'A' + t.upper(), {})[yr(y)] = v
    for k, n in ((4, 'regular'), (5, 'casual'), (3, 'self')):
        for r in rows(W[f'kind{k}']):
            if r['weekly_status'] == 'PS+SS' and r.get('industry') in (None,) or (r['weekly_status'] == 'PS+SS' and (r.get('industry') or '').startswith('total')):
                c = code(r['state'])
                if c and num(r['value']) is not None:
                    st[n].setdefault(c, {})[r['year'][5:] + '-07-01'] = num(r['value'])
    for i, n in ((6, 'wage'), (7, 'daily')):
        for t in (1, 2):
            acc = {}
            for r in rows(W[f'earn{i}_{t}']):
                c, v = code(r['state']), num(r['value'])
                if c and v and not (t == 1 and r['year'] >= '2022'):
                    acc.setdefault((c, yr(r['year'])), []).append(v)
            for (c, d), v in acc.items():
                if t == 2 or len(v) == 4:  # the older surveys give each quarter: average of the four
                    st[n].setdefault(c, {})[d] = round(sum(v) / len(v), 1)
    mix = {}
    for k in range(2, 22):
        p = W.get(f'mix{k}')
        for r in rows(p) if p else []:
            c, v = code(r['state']), num(r['value'])
            if c and v is not None:
                mix.setdefault(c, {}).setdefault(r['year'][5:], {})[r['industry_section'][0]] = v
    return {k: v for k, v in st.items()}, mix


def printed(name, row, unit=None, first=None):
    """{date: value} for one row of a Bulletin table, from every issue kept: the columns are dates or months under their years.
    unit: the value is on the line after the row's own (dollars under rupees). first: the column of the first month, where others follow."""
    out, B = {}, L('bulletins')
    for k in sorted(x for x in B if x != 'asked' and name in B[x]):
        t, ds = max(B[k][name]['tables'], key=len), None
        for i, r in enumerate(t):
            c = []
            for x in r:
                m = re.match(r'([A-Z][a-z]{2})[a-z]*\.?(?: (\d{1,2}))?(?: ?\(P\))?$', x)
                if not m or m[1] not in SHORT:
                    break
                c.append(m)
            if len(c) >= 2:
                y, ys = None, []
                for x in t[i - 1]:
                    y = x if re.fullmatch(r'20\d\d', x) else None if re.fullmatch(r'20\d\d-\d\d', x) else y
                    ys.append(y)
                ys = [x for x in ys if x][:len(c)]
                if len(ys) == len(c):
                    ds = [f"{y}-{SHORT[m[1]]:02d}-{int(m[2] or 1):02d}" for y, m in zip(ys, c)]
                break
        for j, r in enumerate(t):
            if ds and re.match(row, r[0]):
                q = t[j + 1] if unit else r
                for d, x in zip(ds, q[first:] if first else q[-len(ds):]):
                    if num(x) is not None:
                        out[d] = num(x)
                break
    return out


def newer(sid, got, div, ends=True):
    """Carry a monthly line on with the Bulletin's later months. ends: got holds weekly dates, and the last one of a month's final week stands for it"""
    last, m = max(S[sid]), {}
    for d in sorted(got):
        y, mm, dd = (int(x) for x in d.split('-'))
        if not ends or dd >= calendar.monthrange(y, mm)[1] - 6:
            m[d[:7] + '-01'] = got[d] / div
    S[sid].update({d: v for d, v in sorted(m.items()) if d > last})


def monthly_money():
    T = L('external')
    fxv = {}
    for r in rows(T['reserves']):
        if r['foreign_exchange_reserve_currency'] == 'US $ Millions' or 'US' in str(r['foreign_exchange_reserve_currency']):
            k = {'Total': 'FXRES', 'Gold': 'FXGOLD', 'Foreign Currency Assets': 'FXCUR'}.get(r['foreign_exchange_reserve_type'])
            if k and num(r['value']):
                fxv.setdefault(k, {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['value']) / 1000
    y = None
    for r in tab('h210'):
        if re.fullmatch(r'20\d\d', r[0]):
            y = r[0]
        elif y and r[0][:3] in SHORT and len(r) >= 11:
            d = f'{y}-{SHORT[r[0][:3]]:02d}-01'
            for k, c in (('FXRES', 10), ('FXGOLD', 4), ('FXCUR', 6)):
                if num(r[c]):
                    fxv[k][d] = num(r[c]) / 1000
    S.update({k: dict(sorted(v.items())) for k, v in fxv.items()})
    for r in rows(T['rupee']):
        if r['reference_rate'] == 'Average' and num(r['value']):
            k = {'US Dollar': 'USDM', 'Euro': 'EURM', 'Pound Sterling': 'GBPM', 'Japanese Yen': 'JPYM'}.get(r['currency'])
            if k:
                S.setdefault(k, {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['value'])
    # goods trade, US$ billion a month
    K = {'Exports': 'GX', 'Imports': 'GM'}
    for r in rows(T['trademonth']):
        if r['trade'] in K and num(r['value']):
            S.setdefault(K[r['trade']], {})[md(r['year'], MON[r['month']])] = num(r['value']) / 1000
    ys = []
    for r in tab('h191'):
        f = [c for c in r if re.fullmatch(r'\d{4}-\d\d', c)]
        if f and r[0] == 'Month':
            ys = f
        elif r[0] in MON and ys:
            for i, y in enumerate(ys):
                for k, o in (('GX', 1), ('GM', 2)):
                    if num(r[i * 3 + o]):
                        S[k][md(y, MON[r[0]])] = num(r[i * 3 + o]) / 1000
    for r in tab('h190'):
        m = re.fullmatch(r'([A-Z][a-z]+)-(20\d\d).*', r[0])
        if m and m[1] in MON and len(r) >= 3 and num(r[1]):
            d = f'{m[2]}-{MON[m[1]]:02d}-01'
            S.setdefault('SX', {})[d], S.setdefault('SM', {})[d] = num(r[1]) / 1000, num(r[2]) / 1000
    for r in rows(T['oiltrade']):
        if num(r['value']) and r['category'] == 'Oil':
            S.setdefault({'Export': 'OILX', 'Import': 'OILM'}[r['trade']], {})[md(r['year'], MON[r['month']])] = num(r['value']) / 1000
    y = ['', '']
    for r in tab('h193'):
        for side, o in ((0, 0), (1, 5)):
            c = r[o] if len(r) > o else ''
            if re.fullmatch(r'\d{4}-\d\d', c):
                y[side] = c
            elif c[:3] in SHORT and y[side] and len(r) > o + 3 and num(r[o + 1]):
                d = md(y[side], SHORT[c[:3]])
                S['OILX'][d], S['OILM'][d] = num(r[o + 1]) / 1000, num(r[o + 3]) / 1000
    # the newest months are printed in the Bulletin
    foreign(R['b32']['tables'])
    fx(R['b33']['tables'])
    for r in rows(T['nri']):
        if r['NRI_deposits_sub_indicator'] == 'Outstanding' and r['NRI_deposits_category'] == 'NRI Deposits' and num(r['value']):
            S.setdefault('NRI', {})[md(r['year'], MON[r['month']])] = num(r['value']) / 1000
    for r in rows(T['rbidollar']):
        if num(r['value']) is not None and r['transaction'].startswith('Net') and 'US' in r['transaction'] and 'Cumul' not in r['transaction']:
            S.setdefault('RBIUSD', {})[f"{r['year']}-{MON[r['month']]:02d}-01"] = num(r['value']) / 1000
    for d, (x, m) in (L('releases').get('services') or {}).items():  # the Reserve Bank's monthly release, newer than the Handbook
        S['SX'][d], S['SM'][d] = x / 1000, m / 1000
    for k in ('GX', 'GM', 'OILX', 'OILM', 'SX', 'SM', 'NRI', 'RBIUSD'):
        S[k] = dict(sorted(S.get(k, {}).items()))
    week = L('weekly').get('fx') or {}  # the weekly supplement is two weeks behind, the Bulletin two months
    for i, (k, row) in enumerate((('FXRES', r'1\.? Total'), ('FXCUR', r'1\.1 Foreign'), ('FXGOLD', r'1\.2 Gold'))):
        got = {**{d: v[i] for d, v in week.items()}, **printed('reserves', row, unit=True)}
        newer(k, got, 1000)
        if k == 'FXRES':
            S['FXWEEK'] = {d: v / 1000 for d, v in sorted(got.items())}
    newer('RBIUSD', printed('dollars', r'1\.? Net Purch', first=2), 1000, ends=False)
    newer('NRI', printed('nri', r'1\.? NRI', first=2), 1000, ends=False)


def heads(T):
    """Column dates of a Bulletin table: the row of years and the row of months under it, joined"""
    return T


def foreign(T):
    """Bulletin table 32: the latest months of trade"""
    t = max(T, key=len)
    top = next(r for r in t if r[0] == 'Item')
    mon = t[t.index(top) + 1]
    ys = [c for c in top[2:]]
    y, cols = None, []
    for i, c in enumerate(ys):
        y = c or y
        cols.append(y)
    cols = [c for c in cols if re.fullmatch(r'20\d\d', c or '')]
    dates = [f'{c}-{SHORT[m[:3]]:02d}-01' for c, m in zip(cols, mon) if m[:3] in SHORT]
    block = None
    for r in t:
        if re.match(r'\d', r[0]):
            block = r[0]
        if 'US $ Million' in r and block:
            v = r[r.index('US $ Million') + 2:]
            k = next((k for p, k in ((r'1\.? Exports', 'GX'), (r'2\.? Imports', 'GM'), (r'1\.1 Oil', 'OILX'), (r'2\.1 Oil', 'OILM')) if re.match(p, block)), None)
            if k and len(v) == len(dates):
                for d, x in zip(dates, v):
                    if num(x):
                        S[k][d] = num(x) / 1000


def fx(T):
    """Bulletin table 33: reserves on the latest dates"""
    t = max(T, key=len)
    S['FXWEEK'] = {}
    top = next(r for r in t if r[0] == 'Item')
    ys, y = [], None
    for c in top[2:]:
        y = c or y
        ys.append(y)
    ds = t[t.index(top) + 1]
    dates = []
    for y, m in zip(ys, ds):
        x = re.match(r'([A-Z][a-z]{2})[a-z]*\.? (\d+)', m)
        dates.append(f'{y}-{SHORT[x[1]]:02d}-{int(x[2]):02d}' if x else None)
    for i, r in enumerate(t):
        if re.match(r'1\.? Total', r[0]):
            for q in t[i:i + 2]:
                if 'US $ Million' in q:
                    for d, v in zip(dates, q[q.index('US $ Million') + 1:]):
                        if d and num(v):
                            S['FXWEEK'][d] = num(v) / 1000


BOP = {'CA': ('Total current account', r'1\.? Current Account'), 'GOODS': (r'1\. Merchandise', r'1\.1 Merch'), 'SERV': (r'a\) Services', r'1\.2\.1 Serv'), 'TRANS': (r'b\) Transfers', r'1\.2\.2 Transf'), 'INC': (r'c\) Income', r'1\.2\.3 Income'), 'REMIT': (r'ii\) Private', r'1\.2\.2\.2 Private'), 'SOFT': (r'Software services', r'1\.2\.1\.5\.1 Soft'), 'BIZ': (r'Business services', r'1\.2\.1\.5\.2 Bus'),
       'CAP': ('Total capital account', r'2\.? Capital Account'), 'FDI': (r'a\) Foreign direct', r'2\.1\.1 Foreign Direct'), 'PORT': (r'b\) Portfolio', r'2\.1\.2 Portfolio'), 'LOAN': (r'2\. Loans', r'2\.2 Loans'), 'BANK': (r'3\. Banking', r'2\.3 Banking'), 'OTHER': (r'5\. Other', r'2\.5 Other'), 'EO': (r'C\. Errors', r'3\. Errors'), 'RES': (r'ii\) Foreign Exchange Res', r'4\.2 Foreign'), 'TRAVEL': (r'i\) Travel', r'1\.2\.1\.1 Travel'), 'TRANSP': (r'ii\) Transportation', r'1\.2\.1\.2 Transp'), 'FINSV': (r'Financial services', r'1\.2\.1\.5\.3 Fin')}


def bop():
    """Balance of payments by quarter in US$ billion: net, and money in and out for the lines that need it"""
    Q = {k: {'n': {}, 'x': {}, 'm': {}} for k in BOP}
    mq = {'April-June': (1, 0), 'July-September': (2, 0), 'October-December': (3, 0), 'January-March': (4, -1)}
    for t in R['h195']['tables']:
        ds = []
        for r in t:
            f = [re.match(r'([A-Z][a-z]+-[A-Z][a-z]+) (\d{4})', c) for c in r]
            if sum(bool(x) for x in f) >= 1 and not ds:
                ds = [f'{x[2]}-{(4, 7, 10, 1)[mq[x[1]][0] - 1]:02d}-01' for x in f if x and x[1] in mq]
                continue
            for k, (p, _) in BOP.items():
                if ds and re.match(p, r[0]) and len(r) >= 1 + 3 * len(ds) and not (Q[k]['n'].get(ds[0]) is not None):
                    for i, d in enumerate(ds):
                        for j, c in enumerate('xmn'):
                            v = num(r[1 + 3 * i + j])
                            if v is not None:
                                Q[k][c][d] = v / 1000
    ds = ['2025-04-01', '2026-04-01']
    top = [r for r in tab('b40') if r[0] == 'Item'][0]
    ds = [f"{c.split()[1]}-{ {'Jan-Mar': '01', 'Apr-Jun': '04', 'Jul-Sep': '07', 'Oct-Dec': '10'}[c.split()[0]]}-01" for c in top[1:] if c]
    for r in tab('b40'):
        for k, (_, p) in BOP.items():
            if re.match(p, r[0]) and len(r) >= 7:
                for i, d in enumerate(ds):
                    for j, c in enumerate('xmn'):
                        v = num(r[1 + 3 * i + j])
                        if v is not None:
                            Q[k][c][d] = v / 1000
    # longer history of the totals
    long = {}
    for r in rows(L('external')['bopq']):
        if r['transaction_type'].strip() == 'Net' and num(r['value']) is not None:
            k = {'Current Account': 'CA', 'Capital Account': 'CAP', 'Monetary Movements': 'RES'}.get(r['bop_overall'])
            if k:
                long.setdefault(k, {})[qd(r['year'], r['quarter'])] = num(r['value']) / 1000
    for k, v in long.items():
        Q[k]['n'] = {**v, **Q[k]['n']}
    # yearly, since 1990-91, from the key components
    Y = {}
    pick = {'Trade balance (A-B)': 'GOODS'}
    for r in rows(L('external')['bopkey']):
        v = num(r['value'])
        if v is not None:
            Y.setdefault(r['components'] + ('|' + r['sub_components'] if r.get('sub_components') else ''), {})[r['year']] = v / 1000
    I = {}
    for r in rows(L('external')['invisibles']):
        if not r['trade_category'] and num(r['value']) is not None:
            I.setdefault(r['sub_category'] or r['category'], {})[r['year']] = num(r['value']) / 1000
    for k, s in (('GOODS', Y.get(next((x for x in Y if x.startswith('Trade balance')), ''), {})), ('SERV', I.get('Non-factor Services', {})), ('REMIT', I.get('Private Transfers, Net', {})), ('INC', I.get('Income, Net', {})), ('OFFICIAL', I.get('Official Transfers, Net', {}))):
        Q.setdefault(k, {'n': {}, 'x': {}, 'm': {}})['y'] = {y: v for y, v in sorted(s.items()) if y >= '1990'}
    return Q, sorted(Y), sorted(I)


def rates():
    P = L('policy')
    s = {}
    for r in tab('h40'):
        m = re.fullmatch(r'(\d\d)-(\d\d)-(\d{4})', r[0])
        if m and len(r) >= 8:
            d = f'{m[3]}-{m[2]}-{m[1]}'
            for k, c in (('REPO', 2), ('CRR', 6), ('SDF', 4), ('MSF', 5), ('SLR', 7)):
                if num(r[c]) is not None:
                    s.setdefault(k, {})[d] = num(r[c])
    S.update({k: dict(sorted(v.items())) for k, v in s.items()})
    w = json.load(open(os.path.join(C.SITE_DATA, 'worldrates.json'), encoding='utf-8'))['policy']['IN']  # moves since the Handbook, as the Global rates page has them
    S['REPO'].update({d: v for d, v in w['steps'] if d > max(S['REPO'])})
    S['CALL'], y = {}, None  # weighted average rate on overnight loans between banks
    for r in tab('h174'):
        if re.fullmatch(r'\d{4}-\d\d', r[0]):
            y = int(r[0][:4])
        elif r[0] == 'Average' and y:
            for i, v in enumerate(r[1:13]):
                if num(v) is not None:
                    S['CALL'][f'{y + (i > 8)}-{(i + 3) % 12 + 1:02d}-01'] = num(v)
    # since the Handbook: months the Bulletin's daily table covers in full, kept from one Bulletin to the next
    kf = os.path.join(C.ROOT, 'archive', 'in', 'call.json')
    kept, days = json.load(open(kf)) if os.path.exists(kf) else {}, {}
    for r in tab('b27'):
        x = re.fullmatch(r'([A-Z][a-z]{2})[a-z]* (\d\d), (20\d\d)', r[0])
        if x and num(r[-1]) is not None:
            days.setdefault(f'{x[3]}-{SHORT[x[1]]:02d}-01', []).append(num(r[-1]))
    kept.update({m: round(sum(v) / len(v), 3) for m, v in days.items() if len(v) >= 17})
    json.dump(kept, open(kf, 'w'))
    S['CALL'].update({m: v for m, v in kept.items() if m > max(S['CALL'])})
    for p in sorted((k for k in P if k != 'asked'), key=int):  # the band around the repo rate since the Handbook
        for k in ('sdf', 'msf'):
            if P[p].get(k) and P[p]['date']:
                d = f"{P[p]['date'][-4:]}-{SHORT[P[p]['date'][:3]]:02d}-{int(P[p]['date'][4:-6]):02d}"
                if d > max(S[k.upper()]) and P[p][k] != S[k.upper()][max(S[k.upper()])]:
                    S[k.upper()][d] = P[p][k]
    O = L('oecd')
    for k, i in (('long', 'Y10M'), ('short', 'RATE3M'), ('call', 'CALLM'), ('nominal', 'HPI'), ('real', 'RHPI'), ('lead', 'LEAD'), ('business', 'BIZCONF'), ('consumer', 'CONSCONF')):
        S[i] = O[k]
    # quarters the Reserve Bank has released and the OECD has not picked up yet: the OECD level moved by the change in the index
    hp = {v['date']: v for v in L('homes').values() if isinstance(v, dict)}
    link = max((d for d in hp if d in S['HPI']), default=None)
    if link:
        S['HPI'] = {**S['HPI'], **{d: S['HPI'][link] * v['index'] / hp[link]['index'] for d, v in hp.items() if d > max(S['HPI'])}}
    # after inflation, for the quarters the OECD has not worked out yet: the level moved by the index over consumer prices (calculated)
    cpi = lambda d: [S['CPI'].get(f'{d[:5]}{int(d[5:7]) + i:02d}-01') for i in range(3)]  # noqa: E731
    link = max(d for d in S['RHPI'] if d in S['HPI'])
    if None not in cpi(link):
        S['RHPI'] = {**S['RHPI'], **{d: S['RHPI'][link] * (v / S['HPI'][link]) / (sum(cpi(d)) / sum(cpi(link))) for d, v in S['HPI'].items() if d > link and None not in cpi(d)}}
    # growth on a year: as the Reserve Bank published it where this site has its release (earlier quarters get revised), else from the level
    q = sorted(S['HPI'])
    S['HPIY'] = {**{d: (S['HPI'][d] / S['HPI'][q[i - 4]] - 1) * 100 for i, d in enumerate(q) if i >= 4}, **{d: v['yoy'] for d, v in hp.items() if v.get('yoy') is not None}}
    # month-end yields by years to maturity
    curve, y = {}, None
    for r in tab('h178'):
        m = re.match(r'(\d{4}-\d\d)$', r[0])
        if m:
            y = m[1]
        elif y and re.fullmatch(r'\d+', r[0]) and len(r) >= 13 and 1 <= int(r[0]) <= 30:
            if [c for c in r[1:]] == [str(i) for i in range(2, 14)]:
                continue
            for i in range(12):
                v = num(r[1 + i])
                if v:
                    curve.setdefault(md(y, (i + 3) % 12 + 1), {})[int(r[0])] = v
    bill, y = {}, None
    for r in tab('h177'):
        m = re.match(r'(\d{4}-\d\d)$', r[0])
        if m:
            y = m[1]
        elif y and len(r) >= 13 and re.search('day', r[0], re.I):
            for i in range(12):
                if num(r[1 + i]):
                    bill.setdefault(r[0], {})[md(y, (i + 3) % 12 + 1)] = num(r[1 + i])
    S['YTERM'] = {d: c[10] - c[1] for d, c in curve.items() if 10 in c and 1 in c}
    for n in (1, 5, 10, 30):
        S[f'G{n}'] = {d: c[n] for d, c in sorted(curve.items()) if n in c}
    # yearly table of what banks charge and pay
    S['LENDNEW'], S['LENDALL'], S['MCLR'], S['DEPRATE'] = ({} for _ in range(4))
    for r in tab('h59'):
        m = re.match(r'(\d{4}-\d\d)', r[0])
        if m and len(r) >= 12:
            d = fy(m[1], 'end') if '@' not in r[0] else '2026-06-30'
            for k, c in (('LENDALL', 8), ('LENDNEW', 9), ('MCLR', 10), ('DEPRATE', 11)):
                if num(r[c]) is not None:
                    S[k][d] = num(r[c])
    return curve, list(bill)


def projected(s):
    """{quarter start or financial year: rate} from one sentence. The RBI has written both "Q3 at 5.2 per cent" and
    "5.2 per cent in Q3", and "Q1 and Q2 are projected at 6.7 per cent and 6.8 per cent respectively"."""
    s = re.sub(r'\s+', ' ', s)
    s = re.sub(r'(20\d\d)\s?-\s?(\d\d)', r'\1-\2', re.sub(r'(Q[1-4])\s?:\s?', r'\1:', s))
    s = re.split(r'risks|compared with|as compared|Core inflation|as against|\(Chart', s)[0]
    s = re.sub(r'\((?:earlier|revised|from)[^)]*\)', '', s)
    s = re.sub(r'(Q[1-4]) and (Q[1-4]) at (\d{1,2}\.\d) per cent each', r'\1 at \3 per cent; \2 at \3 per cent', s)
    V, W = r'(-?\d{1,2}\.\d) per cent', r'(?:Q[1-4](?::20\d\d-\d\d)?|20\d\d-\d\d)'
    first = len(re.findall(V + r',? (?:in|for|during) ' + W, s))
    after = len(re.findall(W + r'(?: is)?(?: projected)?(?: to be)? (?:at )?\d{1,2}\.\d', s))
    pairs, year = [], None
    tok = [(m.start(), m[0]) for m in re.finditer(r'(?<![\d-])' + W + r'|' + V + r'|respectively', s)]
    names, vals = [], []
    if 'respectively' in s:
        for _, t in tok:
            if t == 'respectively':
                k = len(vals)
                if len(names) >= k:
                    pairs += list(zip(names[-k:], vals))
                names, vals = [], []
            elif 'per cent' in t:
                vals.append(t)
            else:
                if vals:  # an ordinary "name at value" pair came before the list
                    pairs += list(zip(names[-len(vals):], vals))
                    names, vals = [], []
                names.append(t)
        if vals:
            pairs += list(zip(names[-len(vals):], vals))
    elif first > after:
        held = None
        for _, t in tok:
            if 'per cent' in t:
                held = t
            elif held:
                pairs.append((t, held))
                held = None
    else:
        held = None
        for _, t in tok:
            if 'per cent' not in t:
                held = t
            elif held:
                pairs.append((held, t))
                held = None
    out, order = {}, [t for _, t in tok if re.match(W, t)]
    for i, t in enumerate(order):  # a quarter without a year belongs to the year last named, or to the next one named
        y = re.search(r'20\d\d-\d\d', t)
        if y and t[0] == 'Q' or y and not year:
            year = y[0]
        elif y:
            year = y[0]
        elif not year:
            year = next((re.search(r'20\d\d-\d\d', x)[0] for x in order[i:] if re.search(r'20\d\d-\d\d', x)), None)
        for n, v in pairs:
            if n is t or (n == t and t not in out):
                key = qd(year, t[:2]) if t[0] == 'Q' and year else t if t[0] == '2' else None
                if key:
                    out.setdefault(key, float(v.split()[0]))
    whole = re.search(V + r' (?:in|for|during) (20\d\d-\d\d)', s)
    if whole:
        out.setdefault(whole[2], float(whole[1]))
    return out


def forecasts():
    """The RBI's projections, read from its own policy statements since April 2021, when it began to name each quarter"""
    found, src, said = {}, {}, {}
    for pid, o in sorted(((k, v) for k, v in L('policy').items() if k != 'asked' and v.get('date')), key=lambda x: int(x[0])):
        d = dt.datetime.strptime(o['date'], '%b %d, %Y').date().isoformat()
        if d < '2021-04-01':
            continue
        for s in o['say']:
            k = 'gdp' if re.search(r'real GDP growth|GDP growth (for|in|is)', s, re.I) else 'cpi' if re.search(r'CPI (headline )?inflation|headline (CPI )?inflation|\binflation (is|for|in|during|projection)', s, re.I) else None
            if not k or not re.search(r'project', s) or not re.search(r'Q[1-4]', s) or re.search(r'had (been )?projected|was projected|survey|professional|IMF|actual|scenario|baseline|core inflation (for|is)', s, re.I) or re.match(r'\W*Core', s):
                continue
            box = projected(s)
            if box:
                found.setdefault((d, k), []).append((len(box), box, re.sub(r'\s+', ' ', s)[:600], pid))
    out = {}
    for (d, k), v in found.items():
        v.sort(key=lambda x: -x[0])
        o = out.setdefault(d, {}).setdefault(k, {})
        for _, box, s, pid in v:  # the fullest sentence first; others only add quarters it does not cover
            for q, x in box.items():
                if q not in o:
                    o[q] = x
                    said.setdefault((d, k), []).append((q, x, s))
        src.setdefault(d, f'https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid={v[0][3]}')
    return {d: v for d, v in sorted(out.items()) if 'cpi' in v and 'gdp' in v}, src, said


def bulletin_history():
    """Sector credit, payments, liquidity and remittances abroad from every Bulletin since 2021: the last print of each month wins"""
    B = L('bulletins')
    cr, pay, liq, lrs = {}, {}, {}, {}
    CR = {'LTOTAL': r'(I{1,3}\. |3\. |1\. )?Non-?\s?food Credit', 'LIND': r'(2|1\.2|2\.)\.? ?Industry', 'LSERV': r'(3|1\.3)\.? ?Services', 'LAGRI': r'(1|1\.1)\.? ?Agriculture', 'LPERS': r'(4|1\.4)\.? ?Personal Loans', 'LHOME': r'[\d.]+ ?Housing(?! Fin)', 'LCARD': r'[\d.]+ ?Credit Card', 'LCAR': r'[\d.]+ ?Vehicle', 'LEDU': r'[\d.]+ ?Education', 'LGOLD': r'[\d.]+ ?Loans? against gold', 'LNBFC': r'[\d.]+ ?Non-Banking Fin', 'LCRE': r'[\d.]+ ?Commercial Real'}
    PAY = {'UPI': r'[\d.]+ ?UPI', 'CARDS': r'[\d.]+ ?Credit Cards', 'DEBIT': r'[\d.]+ ?Debit Cards', 'RETAIL': r'Total[ -–]+Retail', 'DIGITAL': r'Total Digital', 'IMPS': r'[\d.]+ ?IMPS', 'CHEQUE': r'[A-Z0-9.]*\s?Paper'}
    for m in sorted(k for k in B if k != 'asked') + ['latest']:
        o = B.get(m) or {'credit': R['b15'], 'payments': R['b45'], 'liquidity': R['b3'], 'remit': R['b36']}
        if 'credit' in o:
            credit(o['credit']['tables'], CR, cr)
        if 'payments' in o:
            payments(o['payments']['tables'], PAY, pay)
        if 'remit' in o:
            t = max(o['remit']['tables'], key=len)
            h = next((i for i, r in enumerate(t) if r[0] == 'Item'), None)
            if h is not None:
                y, ys = None, []
                for c in t[h][1:]:
                    if re.fullmatch(r'20\d\d-\d\d', c):
                        ys.append(None)
                    elif re.fullmatch(r'20\d\d', c) or (c == '' and y):
                        y = c or y
                        ys.append(y)
                mon = [c for c in t[h + 1] if c[:3] in SHORT]
                r = next((r for r in t if re.match(r'1\.? Outward', r[0])), [])
                if len(mon) == sum(x is not None for x in ys) and len(r) == 1 + len(ys):
                    it = iter(mon)
                    for z, v in zip(ys, r[1:]):
                        if z and num(v):
                            lrs[f'{z}-{SHORT[next(it)[:3]]:02d}-01'] = num(v) / 1000
        if 'liquidity' in o:
            for t in o['liquidity']['tables']:
                for r in t:
                    x = re.match(r'([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}), (20\d\d)', r[0])
                    if x and len(r) >= 10 and num(r[-1]) is not None:
                        liq[f'{x[3]}-{SHORT[x[1]]:02d}-{int(x[2]):02d}'] = num(r[-1]) / 100
    for k, v in cr.items():
        S[k] = dict(sorted(v.items()))
    for k, v in pay.items():
        S[k + 'N'] = {d: a for d, (a, _) in sorted(v.items()) if a is not None}
        S[k + 'V'] = {d: b for d, (_, b) in sorted(v.items()) if b is not None}
    # until the standing deposit facility opened in April 2022, nothing was dealt on weekends and holidays while the money
    # from the day before stayed put, so those days read near zero: left out
    days, keep = sorted(liq), {}
    for i, d in enumerate(days):
        near = sorted(abs(liq[x]) for x in days[max(0, i - 4):i + 5])
        if d < '2022-04-08' and near[-3] > 1500 and abs(liq[d]) < 0.2 * near[-3]:
            continue
        keep[d] = liq[d]
    # the daily press releases run on from the Bulletin's last day
    last = max(keep, default='')
    keep.update({d: v / 100 for d, v in sorted((L('releases').get('liquidity') or {}).items()) if d > last})
    S['LIQ'] = keep
    S['LRS'] = dict(sorted(lrs.items()))


def credit(T, want, out):
    t = max(T, key=len)
    ds, seen = [], set()
    for i, r in enumerate(t[:14]):
        flat = [c for c in r]
        yrs = [c for c in flat if re.fullmatch(r'20\d\d', c)]
        full = [re.match(r'([A-Z][a-z]{2})[a-z]*\.? ?(\d{1,2}), ?(20\d\d)', c) for c in flat]
        if any(full) or yrs:
            nxt = t[i + 1]
            y, ys = None, []
            for c in flat:
                x = re.match(r'([A-Z][a-z]{2})[a-z]*\.? ?(\d{1,2}), ?(20\d\d)', c)
                if x:
                    ys.append(f'{x[3]}-{SHORT[x[1]]:02d}-01')
                elif re.fullmatch(r'20\d\d', c):
                    y = c
                    ys.append(y)
                elif c == '' and y:
                    ys.append(y)
                else:
                    y = None
            md_ = [re.match(r'([A-Z][a-z]{2})[a-z]*\.? ?(\d{1,2})', c) for c in nxt]
            md_ = [x for x in md_ if x and x[1] in SHORT]
            for z in ys:
                if len(z) > 4:
                    ds.append(z)
                elif md_:
                    x = md_.pop(0)
                    ds.append(f'{z}-{SHORT[x[1]]:02d}-01')
            break
    if not ds:
        return
    for r in t:
        for k, p in want.items():
            if k not in seen and re.match(p, r[0]) and len(r) > len(ds):
                seen.add(k)
                for d, c in zip(ds, r[1:1 + len(ds)]):
                    if num(c):
                        out.setdefault(k, {})[d] = num(c) / 100


def payments(T, want, out):
    seen = set()
    for t in T:
        ds, n = [], 0
        for i, r in enumerate(t[:12]):
            if any(re.match(r'FY', c) for c in r):
                mon = [c for c in t[i + 1] if c[:3] in SHORT]
                y, ys = None, []
                for c in r:
                    if re.match(r'FY', c):
                        ys.append(None)
                        y = None
                    elif re.fullmatch(r'20\d\d', c):
                        y = c
                        ys.append(y)
                    elif y:
                        ys.append(y)
                it = iter(mon)
                ds = [None if z is None else f'{z}-{SHORT[next(it)[:3]]:02d}-01' for z in ys] if sum(z is not None for z in ys) == len(mon) else []
                break
        if not ds or len(ds) % 2:
            continue
        n = len(ds) // 2
        for r in t:
            for k, p in want.items():
                if k not in seen and re.match(p, r[0]) and len(r) >= 1 + 2 * n:
                    seen.add(k)
                    for i in range(n):
                        if ds[i]:
                            a, b = num(r[1 + i]), num(r[1 + n + i])  # lakh; crore
                            out.setdefault(k, {})[ds[i]] = (a and a / 1e4, b and b / 100)  # billions of payments; billions of rupees


def public():
    M = {m: {k: list(x) for k, x in v.items()} for m, v in L('cga')['months'].items() if m >= '2017-04'}  # earlier accounts are printed in another unit, some with rows missing
    # a row the file could not be read for follows from the others: the accounts are sums
    SUMS = [('receipts', 'revenue', 1, 'nondebt'), ('spending', 'revexp', 1, 'capex'), ('deficit', 'spending', -1, 'receipts'), ('revenue', 'tax', 1, 'nontax'), ('primary', 'deficit', -1, 'interest'), ('revdeficit', 'revexp', -1, 'revenue')]
    for v in M.values():
        for _ in range(3):
            for a, b, g, c in SUMS:  # a = b + g*c
                w = [k for k in (a, b, c) if k not in v or None in v[k]]
                if len(w) == 1:
                    f = (lambda i: v[b][i] + g * v[c][i]) if w[0] == a else (lambda i: v[a][i] - g * v[c][i]) if w[0] == b else (lambda i: g * (v[a][i] - v[b][i]))  # noqa: E731, B023
                    v[w[0]] = [f(0), f(1)]
    run = {k: {m: v[k] for m, v in M.items() if k in v and v[k][1] is not None} for k in ('revenue', 'tax', 'receipts', 'revexp', 'interest', 'capex', 'spending', 'deficit')}
    # monthly amounts are the change in the running total, left out where a month is missing
    for k, n in (('deficit', 'FDEF'), ('receipts', 'FREC'), ('spending', 'FEXP'), ('interest', 'FINT'), ('capex', 'FCAP'), ('tax', 'FTAX')):
        s = {}
        for m, (_, a) in sorted(run[k].items()):
            y, q = int(m[:4]), int(m[5:])
            p = f'{y}-{q - 1:02d}' if q > 1 else f'{y - 1}-12'
            if q == 4:
                s[m + '-01'] = a / 100
            elif p in run[k]:
                s[m + '-01'] = (a - run[k][p][1]) / 100
        S[n] = s
    year = lambda m: f"{int(m[:4]) - (m[5:] < '04')}-{(int(m[:4]) - (m[5:] < '04') + 1) % 100:02d}"  # noqa: E731
    plan = {}
    for k in ('receipts', 'spending', 'deficit'):
        for m, (b, a) in sorted(run[k].items()):
            y = plan.setdefault(year(m), {}).setdefault(k, {})
            if b:
                if '05' <= m[5:] <= '12' and 'bud' not in y:
                    y['bud'] = b / 100
                if m[5:] in ('01', '02', '03'):  # the revised estimate replaces the budget in the column from January's or February's account
                    y['rev'] = b / 100
            y['run'], y['at'] = a / 100, m
    H = {}
    for k, t, c in (('deficit', 'h86', 1), ('primary', 'h86', 3), ('revdeficit', 'h86', 5), ('tax', 'h87', 1), ('income', 'h87', 3), ('corporate', 'h87', 4), ('excise', 'h87', 6), ('customs', 'h87', 7), ('gst', 'h87', 8), ('nontax', 'h87', 9), ('revenue', 'h87', 11), ('capreceipts', 'h87', 12), ('receipts', 'h87', 13),
                    ('defrev', 'h89', 2), ('interest', 'h89', 3), ('subsidies', 'h89', 4), ('capex', 'h89', 5), ('loans', 'h89', 6), ('outlay', 'h89', 7), ('defcap', 'h89', 8), ('spending', 'h89', 9), ('economic', 'h90', 2), ('social', 'h90', 3),
                    ('liabilities', 'h104', 10), ('external', 'h104', 9), ('sdeficit', 'h93', 1), ('sreceipts', 'h94', 1), ('sspending', 'h96', 5), ('sinterest', 'h96', 10), ('sliabilities', 'h105', -1), ('gtax', 'h100', 3), ('gdirect', 'h100', 1)):
        H[k] = {}
        for r in tab(t):
            m = re.match(r'(\d{4}-\d\d)', r[0])
            if m and len(r) > 3 and num(r[c]) is not None:
                H[k][m[1]] = num(r[c]) / 100
    P = {}
    for k, t, c in (('deficit', 'h237', 1), ('primary', 'h237', 3), ('revdeficit', 'h237', 5), ('sdeficit', 'h238', 2), ('cdeficit', 'h239', 1), ('debt', 'h240', 3), ('sdebt', 'h240', 4), ('cdebt', 'h240', 6)):
        P[k] = {}
        for r in tab(t):
            m = re.match(r'(\d{4}-\d\d)', r[0])
            if m and len(r) > 3 and num(r[c]) is not None and m[1] not in P[k]:
                P[k][m[1]] = num(r[c])
    own = {}
    for t in R['b47']['tables']:
        pass
    return {'plan': plan, 'hist': H, 'pct': P}


def state_tables():
    """Every state table as {measure: {state: {year: value}}}. Tables are printed in pieces, a few years each."""
    T, out = L('states'), {}
    for k, o in T.items():
        if k in ('asked', 'enrol', 'life', 'unrural', 'unurban', 'poverty', 'doctors', 'beds', 'factoryworkers', 'liabilities', 'marketborrow', 'water', 'rain'):
            continue
        for t in o['tables']:
            ys = []
            for r in t:
                y = [re.match(r'((?:19|20)\d\d(?:-\d\d)?)(?: ?\(?[A-Z]+\)?)?$', c.replace('*', '').strip()) for c in r]
                n = sum(bool(x) for x in y)
                if n >= 2 and n >= len([c for c in r if c]) - 1:
                    ys = [x[1] for x in y if x]
                    continue
                c = code(r[0])
                if c is None and re.match(r'all states', r[0], re.I):
                    c = 'IN'
                if ys and c and len(r) == len(ys) + 1:
                    for a, v in zip(ys, r[1:]):
                        if num(v) is not None:
                            out.setdefault(k, {}).setdefault(c, {})[a] = num(v)
    # life expectancy: three columns (men, women, all) under each period
    life = {'lifem': {}, 'lifef': {}, 'life': {}}
    for t in T['life']['tables']:
        ps = []
        for r in t:
            p = [re.match(r'((?:19|20)\d\d)\s?-\s?(\d{2,4})$', c) for c in r]
            if sum(bool(x) for x in p) >= 1 and not code(r[0]):
                ps = [int(x[1]) + 2 for x in p if x]
                continue
            c = code(r[0])
            if ps and c and len(r) == 1 + 3 * len(ps):
                for i, y in enumerate(ps):
                    for j, k in enumerate(('lifem', 'lifef', 'life')):
                        if num(r[1 + 3 * i + j]) is not None:
                            life[k].setdefault(c, {})[str(y)] = num(r[1 + 3 * i + j])
    out.update(life)
    # what each state owes: one pair of tables a year, oldest first, from end-March 2005, without the year printed on them;
    # each year's total is matched to the RBI's national table (within 3%, which also counts the union
    # territories). The table for 2015 is left out: from one row on, its figures stand against the wrong state
    nat = {str(int(r[0][:4]) + 1): num(r[-1]) for r in tab('h105') if re.match(r'\d{4}-\d\d', r[0])}
    debt = {}
    for y, t in enumerate((t for t in T['liabilities']['tables'] if any(r[-1].startswith('Outstanding') and len(r) == 10 for r in t[:6])), 2005):
        v = {}
        for r in t:
            c = code(r[0]) or ('IN' if re.match(r'all states', r[0], re.I) else None)
            if c and len(r) == 10 and num(r[-1]) is not None:
                v.setdefault(c, num(r[-1]))
        tot = sum(x for c, x in v.items() if c != 'IN')
        if nat.get(str(y)) and abs(tot / nat[str(y)] - 1) < .03 and abs(v.get('IN', 0) / tot - 1) < .001:
            for c, x in v.items():
                debt.setdefault(c, {})[str(y)] = (tot if c == 'IN' else x) / 100
        else:
            print('state debt: no match for', y, tot, nat.get(str(y)))
    out['debt'] = debt
    pov = {}
    for t in T['poverty']['tables']:
        for r in t:
            c = code(r[0])
            if c and len(r) >= 7:
                pov[c] = {'2015-16': num(r[1]), '2019-21': num(r[4])}
    out['poverty'] = {c: {y: v for y, v in p.items() if v is not None} for c, p in pov.items()}
    # net state domestic product and the same per person (RBI Handbook tables 5 and 9, base 2011-12): dividing one by the other
    # gives the population the statistics office used, the only yearly count of people in every state since the 2011 census
    def by_state(k):
        o = {}
        for t in R[k]['tables']:
            cs, on = [], False
            for r in t:
                if r[0].startswith(('State', 'Year')):
                    cs = [code(c) for c in r[1:]]
                elif 'Base' in r[0]:
                    on = '2011-12' in r[0]
                m = re.match(r'\d{4}-\d\d', r[0])
                if on and m and len(r) == len(cs) + 1:
                    for c, v in zip(cs, r[1:]):
                        if c and c != 'IN' and num(v) is not None:
                            o.setdefault(c, {})[m[0]] = num(v)
        return o
    nsdp, head = by_state('h5'), by_state('h9')
    out['percapita'] = {c: {**out['percapita'].get(c, {}), **head.get(c, {})} for c in {*out['percapita'], *head}}
    out['pop'] = {c: {y: v * 10 / head[c][y] for y, v in o.items() if head.get(c, {}).get(y)} for c, o in nsdp.items()}  # millions of people
    # enrolment: only the tables that carry their year
    sec = {}
    for t in T['enrol']['tables']:
        y = next((m[1] for r in t[:4] for m in [re.search(r'RATIO\s*-\s*(\d{4}-\d\d)', r[0], re.I)] if m), None)
        cols = [c for r in t[:5] for c in r if 'Secondary' in c]
        for r in t if y and len(cols) == 1 else []:
            c = code(r[0])
            if c and len(r) == 13 and num(r[12]) is not None:
                sec.setdefault(c, {})[y] = num(r[12])
    out['secondary'] = sec
    # the census, the family health surveys, the household spending surveys and maternal deaths (statistics ministry)
    P = L('people')
    st = lambda r: code(r.get('state/UT') or r.get('state') or '')
    def put(k, r, y):
        if st(r) and num(r['value']) is not None:
            out.setdefault(k, {}).setdefault(st(r), {})[y] = num(r['value'])
    for r in rows(P['sexratio']):
        put('sexratio', r, r['year'])
    for r in rows(P['maternal']):
        put('maternal', r, r['year'])
    for r in rows(P['spend1']):
        if r['imputation_type'] == 'Without Imputation':
            put('spend' + r['sector'].lower(), r, r['year'])
    for t, k, n in (('nfhs1', 'under15', 'Population below age 15'), ('nfhs1', 'girlschool', 'Female population age 6'), ('nfhs1', 'power24', 'Population living in households with electricity'), ('nfhs1', 'toilet', 'Population living in households that use an improved san'), ('nfhs1', 'cleanfuel', 'Households using clean fuel'), ('nfhs3', 'youngbride', 'Women age 20-24')):
        for r in rows(P[t]):
            if r['sub_indicator'].startswith(n) and r['sector'].startswith('Rural +'):
                put(k, r, {'nfhs-4': '2015-16', 'nfhs-5': '2019-21'}[r['survey']])
    return out


def nation():
    """The country as a whole: the census and the official projections made from it"""
    P, o = L('people'), {}
    for r in rows(P['population']):
        if r['gender'] == 'Person':
            o.setdefault('population', {}).setdefault(r['sector'], {})[r['year']] = num(r['value'])
    for r in rows(P['agemix']):
        o.setdefault('ages', {}).setdefault(r['year'], {}).setdefault(r['gender'], {})[r['age_group']] = num(r['value'])
    for r in rows(P['literacy']):
        if r['sector'] == 'Total':
            o.setdefault('literacy', {}).setdefault(r['gender'], {})[r['year']] = num(r['value'])
    for r in rows(P['lifeyear']):
        o.setdefault('life', {}).setdefault(r['gender'], {})[r['year']] = num(r['value'])
    for r in rows(P['infant']):
        o.setdefault('infant', {}).setdefault(r['gender'], {})[r['year']] = num(r['value'])
    return o


def trade():
    """Goods trade by country and by product, US$ million, financial years"""
    E = L('external')
    P, G = {}, {}
    for r in rows(E['direction']):
        n, v = r['countries'], num(r['value'])
        if n and v is not None:
            P.setdefault(n.strip(), {}).setdefault(r['year'], [0, 0])['Export Import'.split().index(r['trade'])] = v
    # the Handbook carries the newest year
    ys = []
    for r in tab('h119'):
        f = [c for c in r if re.match(r'\d{4}-\d\d', c)]
        if len(f) >= 3:
            ys = [c[:7] for c in f]
        elif ys and len(r) == 1 + 2 * len(ys):
            n = re.sub(r'^\s*(\d+(\.\d+)*|[a-zA-Z]|[ivx]+)[\).]\s*', '', r[0]).strip()
            for i, y in enumerate(ys):
                a, b = num(r[1 + 2 * i]), num(r[2 + 2 * i])
                if a is not None and b is not None:
                    G.setdefault(n, {})[y] = [a, b]
    X = {}
    for side, t, k in ((0, 'exports', 'export_commodities'), (1, 'imports', 'import_commodities')):
        for r in rows(E[t]):
            if num(r['value']) is not None:
                X.setdefault('xm'[side], {}).setdefault(r[k].strip(), {})[r['year']] = num(r['value'])
        for r in tab({0: 'h113', 1: 'h115'}[side]):
            f = [c for c in r if re.match(r'\d{4}-\d\d', c)]
            if len(f) >= 3:
                ys = [c[:7] for c in f]
            elif len(r) == 1 + len(ys):
                n = re.sub(r'^\s*(\d+(\.\d+)*|[a-zA-Z]|[ivx]+)[\).]\s*', '', r[0]).strip()
                for y, c in zip(ys, r[1:]):
                    if num(c) is not None:
                        X['xm'[side]].setdefault(n, {})[y] = num(c)
    # the two sources spell some names differently; a row of column numbers is not a product
    for d in (*X.values(), G):
        for k in [k for k in d if re.fullmatch(r'[\d\s.]*', k)]:
            del d[k]
    m = X['m'].pop('Medcnl. & Pharmaceutical products', {})
    X['m']['Medicinal & Pharmaceutical products'] = {**m, **X['m'].get('Medicinal & Pharmaceutical products', {})}
    same = {'U S A': 'USA', 'U.K.': 'UK', 'People’s Republic of China': "People's Republic of China", '1 .Benin': 'Benin'}
    for k, v in G.items():
        k = same.get(k, k)
        if k in P:
            P[k] = {**v, **P[k]}
    return P, G, X


def farm():
    H = {}
    for k, c in (('RICE', 1), ('WHEAT', 2), ('GRAIN', 6), ('PULSES', 5)):
        S[k] = yearly('h16', c, 10)  # lakh tonnes to million tonnes
    for k, c in (('MSPRICE', 1),):
        pass
    msp = {}
    for r in tab('h23'):
        m = re.match(r'(\d{4}-\d\d)', r[0])
        if m and len(r) >= 7:
            msp[m[1]] = [num(c) for c in r[1:]]
    y = {}
    for r in rows(L('people')['rain']):
        y.setdefault(r['year'], {})[r['month'][:3]] = num(r['value'])
    S['MONSOON'] = {f'{a}-07-01': sum(v[m] for m in ('Jun', 'Jul', 'Aug', 'Sep')) for a, v in sorted(y.items()) if all(v.get(m) is not None for m in ('Jun', 'Jul', 'Aug', 'Sep'))}
    S['RAINYEAR'] = {f'{a}-07-01': v['Tot'] for a, v in sorted(y.items()) if v.get('Tot')}
    # the Reserve Bank's table 32 gives 1990-91 to 1997-98 the same four figures as 2000-01 to 2007-08: a copying slip, since imports then fall by two thirds in
    # 1998-99. An older year whose whole row is the same as a later one is left out
    t32 = {r[0]: tuple(r[1:5]) for r in tab('h32') if re.match(r'\d{4}-\d\d', r[0])}
    copied = {f'{y[:4]}-10-01' for y, v in t32.items() if any(z > y and w == v for z, w in t32.items())}
    for k, c in (('CRUDEOUT', 1), ('CRUDEIN', 3)):
        S[k] = {d: v for d, v in yearly('h32', c).items() if d not in copied}
    S['STOCKRICE'], S['STOCKWHEAT'] = yearly('h25', 7), yearly('h25', 8)
    return {'head': [r for r in tab('h23') if r[0].lower().startswith('year') or 'Paddy' in ' '.join(r)][:3], 'rows': msp}


def misc():
    S['CASHGDP'] = {}
    m = yearly('h36', 3, 100, 'end')
    S['CURRENCY'], S['M3'] = m, yearly('h36', 10, 100, 'end')
    # monthly money: table 165 lists months under each year
    y, cur = None, {'CURM': 3, 'M3M': 10, 'RESM': 8}
    for r in tab('h165'):
        x = re.fullmatch(r'(\d{4}-\d\d)', r[0].strip())
        if x:
            y = x[1]
        elif y and r[0][:3] in SHORT and len(r) >= 11:
            for k, c in cur.items():
                if num(r[c]):
                    S.setdefault(k, {})[md(y, SHORT[r[0][:3]])] = num(r[c]) / 100
    newer('RESM', printed('reservemoney', r'Reserve Money'), 100)
    fort = L('weekly').get('money') or {}
    newer('CURM', {**{d: v[1] for d, v in fort.items()}, **printed('money', r'1\.? Currency with')}, 100)
    newer('M3M', {**{d: v[0] for d, v in fort.items()}, **printed('money', r'7\.? M3')}, 100)
    g = {}
    for d, v in S['GDPC'].items():
        a = f"{int(d[:4]) - (d[5:7] < '04')}"
        g.setdefault(a, []).append(v)
    S['GDPYEAR'] = {f'{a}-10-01': sum(v) for a, v in g.items() if len(v) == 4}
    S['CASHGDP'] = {d: v / S['GDPYEAR'][f'{int(d[:4]) - 1}-10-01'] * 100 for d, v in S['CURRENCY'].items() if f'{int(d[:4]) - 1}-10-01' in S['GDPYEAR']}
    npa = {}
    on = False
    for r in tab('h50'):
        if len([c for c in r if c]) == 1:
            on = bool(re.match(r'Scheduled Commercial', r[0]))
        m_ = re.match(r'(\d{4}-\d\d)', r[0])
        if on and m_ and len(r) >= 10:
            npa[fy(m_[1], 'end')] = num(r[4])
    S['NPA'] = npa
    ha, hl = {}, {}
    for t in R['b52b']['tables']:
        ds = next(([c for c in r[1:] if re.match(r'[A-Z][a-z]{2}-20\d\d', c)] for r in t if any(re.match(r'[A-Z][a-z]{2}-20\d\d', c) for c in r)), [])
        side = None
        for r in t:
            if re.match('Financial Assets', r[0]):
                side = ha
            elif re.match('Financial Liab', r[0]):
                side = hl
            if side is not None and ds and len(r) == len(ds) + 1:
                key = re.sub(r'^\(?[a-z]+[\).] ?', '', r[0]).strip() if not re.match('Per cent', r[0]) else '%'
                for d, c in zip(ds, r[1:]):
                    if num(c) is not None:
                        side.setdefault(key, {}).setdefault(f'{d[4:8]}-{SHORT[d[:3]]:02d}-01', num(c))
    S['HHA'], S['HHL'] = ha.get('%', {}), hl.get('%', {})
    S['AUM'] = {f'{r[0]}-03-31': num(r[1]) / 100 for r in tab('h68') if re.fullmatch(r'20\d\d', r[0]) and len(r) > 1 and num(r[1])}
    S['GOLDP'] = yearly('h35', 1)
    S['GROSSAV'], S['GROSINV'] = {}, {}
    hs = {'Currency': 1, 'Bank deposits': 2, 'Life insurance': 4, 'Provident and pension funds': 5, 'Claims on government': 6, 'Shares and debentures': 7}
    # table 12 comes in two parts for the same years: assets (11 columns), then liabilities (6)
    part = lambda n, c: {r[0][:7]: num(r[c]) / 100 for r in tab('h12') if re.match(r'\d{4}-\d\d', r[0]) and len(r) == n and num(r[c]) is not None}
    save = {n: part(11, c) for n, c in hs.items()}
    save['All financial saving'], save['New borrowing'] = part(11, 10), part(6, 5)
    # table 11: what households save in all, on the 2022-23 base from that year
    for r in tab('h11'):
        for n, k in (('Homes and other physical assets', '1.4.2'), ('Gold and silver ornaments', '1.4.3'), ('Financial saving, gross', '1.4.1.1'), ('Financial liabilities', '1.4.1.2')):
            if r[0].startswith(k) and len(r) == 7:
                save[n] = {y: num(r[i]) / 100 for y, i in (('2020-21', 1), ('2021-22', 2), ('2022-23', 4), ('2023-24', 5), ('2024-25', 6))}
    M = L('markets')
    for k in M:
        if k != 'asked':
            S[k] = M[k]
    for k, i in (('SENSEX', 'h183'), ('PE', 'h244'), ('PB', 'h245'), ('BSECAP', 'h186')):
        s = by_month(i)
        if k == 'SENSEX':
            S['SENSEXM'] = s
        else:
            S[k] = {d: v / (100 if k == 'BSECAP' else 1) for d, v in s.items()}
    # the RBI's monthly average stops in August 2025: later months are the average of the daily market closes
    day = {}
    for d, v in M['USDINR'].items():
        day.setdefault(d[:7] + '-01', []).append(v)
    S['USDM'].update({d: sum(v) / len(v) for d, v in day.items() if d > max(S['USDM']) and d < C.now_utc().strftime('%Y-%m-01')})
    W = L('world')
    for k, i in (('population', 'POP'), ('old', 'OLD'), ('young', 'YOUNG'), ('fertility', 'TFR'), ('life', 'LIFE'), ('urban', 'URBAN'), ('birth', 'BIRTH'), ('death', 'DEATH'), ('gini', 'GINI'), ('migration', 'NETMIG')):
        S[i] = {d[:4] + '-07-01': v for d, v in W[k].items()}
    return {'assets': ha, 'liab': hl, 'save': save}


def tidy(s, k=''):
    return [[d, round(v, 1 if abs(v) >= 1000 else 2 if abs(v) >= 100 else 3 if abs(v) >= 1 else 4)] for d, v in sorted(s.items()) if v is not None]


def build():
    S.clear()
    at = C.now_utc().isoformat(timespec='minutes')
    gva = national()
    cpi, kinds, _ = prices()
    industry()
    work, mix = jobs()
    monthly_money()
    curve, bills = rates()
    reps, src, _ = forecasts()
    bulletin_history()
    msp = farm()
    pub = public()
    Q, _, _ = bop()
    ho = misc()
    st = state_tables()
    P, G, X = trade()
    bk, more = IB.banks(R, L('bulletins'), num, fy)
    S.update(bk)
    lent = L('weekly').get('banks') or {}
    newer('BKDEP', {d: v[0] for d, v in lent.items()}, 100)
    newer('BKLOAN', {d: v[1] for d, v in lent.items()}, 100)
    S['BKCD'].update({d: v / S['BKDEP'][d] * 100 for d, v in S['BKLOAN'].items() if d in S['BKDEP'] and d > max(S['BKCD'])})
    veh = IB.vehicles(L('vehicles'), STATES)
    if veh:
        C.write_json('in_autos.json', {'generated': at, **veh, 'names': {'IN': 'India', **STATES}})
    rd = lambda o: {k: rd(v) for k, v in o.items()} if isinstance(o, dict) else round(o, 3) if isinstance(o, float) else o  # noqa: E731
    C.write_json('in_banks.json', rd({'generated': at, **more, 'nbfc': IB.nbfc(L('nbfc'), num) if L('nbfc') else None, 'funds': IB.funds(R, num)}))
    for k in ('CA', 'GOODS', 'SERV', 'REMIT', 'SOFT', 'BIZ'):
        for c in 'xmn':
            if Q[k].get(c):
                S['BOP' + k + c.upper()] = Q[k][c]
    out = {'generated': at, 'series': {k: tidy({d: v for d, v in s.items() if d >= '1990'}) for k, s in S.items() if s}, 'sections': SECTIONS, 'gva': gva, 'kinds': kinds, 'msp': msp, 'house': ho,
           'bop': {k: {c: (tidy(v) if c != 'y' else v) for c, v in o.items() if v} for k, o in Q.items()}}
    C.write_json('in.json', out)
    C.write_json('in_states.json', {'generated': at, 'names': {'IN': 'India', **STATES}, 't': st, 'nation': nation(), 'work': work, 'mix': mix, 'cag': {k: v for k, v in L('cag').items() if k != 'asked'}, 'cpi': {c: {d: v[1] for d, v in s.items() if v[1] is not None} for c, s in cpi.items()}})
    gov = IG.build(at, STATES)
    if gov:
        C.write_json('in_gov.json', gov)
    survey = IS.build(at, S, code, st['cdratio'])
    if survey:
        C.write_json('in_survey.json', survey)
    scheme = IW.build(at, code, st['pop'], S['CPI'])
    if scheme:
        C.write_json('in_work.json', scheme)
    water = IR.build(at)
    if water:
        C.write_json('in_water.json', water)
    C.write_json('in_public.json', {'generated': at, **pub})
    C.write_json('in_curve.json', {'generated': at, 'dates': sorted(curve), 'tenors': list(range(1, 31)), 'yields': [[curve[d].get(t) for t in range(1, 31)] for d in sorted(curve)], 'auctions': IB.auctions(L('auctions'), num)})
    C.write_json('in_trade.json', {'generated': at, 'partners': P, 'groups': G, 'goods': X})
    C.write_json('in_rbi.json', {'generated': at, 'reports': reps, 'source': src})
    return out


if __name__ == '__main__':
    o = build()
    for k, v in sorted(o['series'].items()):
        print(f'{k:10} {len(v):5} {v[0][0]} {v[0][1]:>12} … {v[-1][0]} {v[-1][1]:>12}')
