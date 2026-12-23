"""Two long-run views of stock markets, each from its author's own files. Builds site/data/crp.json and site/data/stockwealth.json.

Country risk premiums: Aswath Damodaran, NYU Stern. One workbook a year since the end of 2000, plus the latest mid-year update.
A year's file is read once and kept in archive/crp.json; new files are found on his archive and current-data pages.

Lifetime returns and wealth created by each US stock: Hendrik Bessembinder, Arizona State University, from CRSP prices. The site
publishes shares and totals worked out from his spreadsheets and the names at the top, not the company list.
"""
import io
import json
import os
import re
import statistics
import sys
import warnings

import common as C

warnings.filterwarnings('ignore', module='openpyxl')
BOT = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
NYU = 'https://pages.stern.nyu.edu/~adamodar'
ASU = 'https://wpcarey.asu.edu'
ASU_PAGE = ASU + '/department-finance/faculty-research/do-stocks-outperform-treasury-bills'
ARC = os.path.join(C.ROOT, 'archive')
RATING = re.compile(r'(Aaa|Aa[1-3]?|A[1-3]?|Baa[1-3]?|Ba[1-3]?|B[1-3]?|Caa[1-3]?|Ca|C)$')
# one name for a country across 26 years of files
SAME = {'Alderny': 'Alderney', 'Korea': 'South Korea', 'Korea, Republic': 'South Korea', 'Korea, D.P.R.': None, 'Macau': 'Macao', 'Trinidad & Tobago': 'Trinidad and Tobago', 'Russian Federation': 'Russia', 'Slovak Republic': 'Slovakia', 'Czech': 'Czech Republic', 'Viet Nam': 'Vietnam',
        'Turkiye': 'Turkey', 'Türkiye': 'Turkey', 'UAE': 'United Arab Emirates', 'UK': 'United Kingdom', 'USA': 'United States', 'United States of America': 'United States', 'Papua New Guniea': 'Papua New Guinea',
        "Cote d'Ivoire": 'Ivory Coast', "Côte d'Ivoire": 'Ivory Coast', 'Swaziland': 'Eswatini', 'Macedonia, Republic of': 'Macedonia', 'FYR Macedonia': 'Macedonia', 'Fiji Islands': 'Fiji', 'Congo (Democratic Republic of)': 'Congo, Democratic Republic', 'Congo (Republic of)': 'Congo, Republic', 'St. Vincent & the Grenadines': 'St. Vincent', 'Bosnia and Herzegovina': 'Bosnia & Herzegovina'}


def get(u):
    return C.http_get(u, timeout=120, headers=BOT)


def book(raw):
    """[(sheet name, rows)] of an .xls or .xlsx workbook"""
    if raw[:4] == b'PK\x03\x04':
        import openpyxl
        w = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        return [(s.title, [list(r) for r in s.iter_rows(values_only=True)]) for s in w]
    import xlrd
    return [(s.name, [s.row_values(i) for i in range(s.nrows)]) for s in xlrd.open_workbook(file_contents=raw).sheets()]


def premiums(raw):
    """{country: [rating, default spread %, equity risk premium %, country risk premium %]} and the premium for a mature market"""
    B = dict(book(raw))
    name = next((n for n in ('ERPs by country', 'Country premiums', 'Sheet1') if n in B), None) or next(iter(B))
    out, base = {}, []
    for r in B[name]:
        n = re.sub(r'\s*(\[\d+\]|\((Principality|States|Emirate) of\))$', '', re.sub(r'\s+', ' ', str(r[0] or '')).strip())
        j = next((i for i in (1, 2) if len(r) > i + 3 and isinstance(r[i], str) and RATING.match(r[i].strip())), None)
        if not n or j is None or not all(isinstance(x, (int, float)) for x in r[j + 1:j + 4]):
            continue
        sp, erp, crp = r[j + 1:j + 4]
        sp = sp / 100 if sp > 1.5 else sp * 100  # basis points up to 2010, then a fraction
        n = SAME.get(n, n)
        if n:
            out[n] = [r[j].strip(), round(sp, 3), round(erp * 100, 3), round(crp * 100, 3)]
            base.append(round((erp - crp) * 100, 2))
    return out, statistics.mode(base)


def crp(offline=False):
    p = os.path.join(ARC, 'crp.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    if not offline:
        page = ''.join(get(f'{NYU}/New_Home_Page/{x}.html').decode('utf-8', 'replace') for x in ('dataarchived', 'datacurrent'))
        new = dict(old)
        for u, yy in re.findall(r'href="([^"]*/archives/ctryprem(\d\d)\.xlsx?)"', page):  # file 25 holds the figures of January 2026
            k = f'{2000 + int(yy)}-12-31'
            if k not in new:
                t, b = premiums(get(u))
                new[k] = {'base': b, 't': t, 'file': u.split('/')[-1]}
        # the latest mid-year update, and the January file while the archive does not have it yet
        for u, m, yy in re.findall(r'href="([^"]*/datasets/ctryprem(Jan|Apr|July|Oct)(\d\d)\.xlsx?)"', page):
            k = f"20{yy}-{dict(Jan='01', Apr='04', July='07', Oct='10')[m]}-01"
            if k > max(x for x in new if x.endswith('-12-31')) and k not in new:
                t, b = premiums(get(u))
                new[k] = {'base': b, 't': t, 'file': u.split('/')[-1]}
        for k, v in new.items():  # refuse a file that did not read properly
            if len(v['t']) < 60 or not 2 < v['base'] < 9:
                raise ValueError(f"{v['file']}: {len(v['t'])} countries, base {v['base']}")
        json.dump(new, open(p, 'w'), ensure_ascii=False, separators=(',', ':'))
        old = new
    for v in old.values():  # files read before a name was added to SAME
        v['t'] = {SAME.get(n, n): r for n, r in v['t'].items() if SAME.get(n, n)}
    ends = sorted(k for k in old if k.endswith('-12-31'))
    mid = [k for k in sorted(old) if not k.endswith('-12-31') and k > ends[-1]][-1:]
    dates = ends + mid
    names = sorted({n for d in dates for n in old[d]['t']})
    at = C.now_utc().isoformat(timespec='minutes')
    C.write_json('crp.json', {'generated': at, 'dates': dates, 'files': [old[d]['file'] for d in dates], 'base': [old[d]['base'] for d in dates],
                              'countries': {n: [old[d]['t'].get(n) for d in dates] for n in names if sum(n in old[d]['t'] for d in dates) >= 3}})
    return len(dates), len(names)


def rows(raw, sheet):
    for n, R in book(raw):
        if re.match(sheet, n, re.I):
            return R
    raise ValueError(f'no sheet {sheet}')


def wealth(raw):
    """Shares and totals from one 'wealth creation by company' sheet, in millions of dollars"""
    R = [(str(r[0]).strip(), float(r[1])) for r in rows(raw, r'WealthCreation') if r[0] and isinstance(r[1], (int, float)) and str(r[0]).strip().lower() != 'total']
    R.sort(key=lambda r: -r[1])
    net, cum, half, all_ = sum(v for _, v in R), 0, None, None
    pos = [v for _, v in R if v > 0]
    for i, (_, v) in enumerate(R, 1):
        cum += v
        half = half or (i if cum >= net / 2 else None)
        all_ = all_ or (i if cum >= net else None)
    pts, cum = [], 0
    marks = {1, 2, 3, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 25000, len(R)}
    for i, (_, v) in enumerate(R, 1):
        cum += v
        if i in marks:
            pts.append([i, round(cum / net * 100, 2)])
    return {'firms': len(R), 'net': round(net / 1e6, 3), 'gross': round(sum(pos) / 1e6, 3), 'lost': round((net - sum(pos)) / 1e6, 3), 'positive': len(pos), 'half': half, 'all': all_, 'top5': round(sum(v for _, v in R[:5]) / net * 100, 2), 'curve': pts,
            'top': [[n, round(v / 1e3, 1), round(v / net * 100, 2)] for n, v in R[:15]]}


def lifetimes(raw):
    """Spread of buy-and-hold returns since listing, one row per stock"""
    R = [(str(r[0]).strip(), float(r[3]), float(r[4]), float(r[5]) if isinstance(r[5], (int, float)) else None)  # no yearly rate for a stock listed under a year
         for r in rows(raw, r'BuyHoldRets|CRSPCompound') if r[0] and isinstance(r[3], (int, float)) and isinstance(r[4], (int, float))]
    v = [r[2] for r in R]
    cuts = [(-1.01, -.99), (-.99, -.75), (-.75, -.5), (-.5, 0), (0, 1), (1, 5), (5, 10), (10, 100), (100, 1e12)]
    names = ['Lost 99% or more', 'Lost 75–99%', 'Lost 50–75%', 'Lost up to 50%', 'Up to doubled', '2 to 6 times', '6 to 11 times', '11 to 101 times', 'Over 101 times']
    long_ = sorted((r for r in R if r[1] >= 20), key=lambda r: -r[3])
    return {'stocks': len(R), 'mean': round(statistics.mean(v) * 100, 1), 'median': round(statistics.median(v) * 100, 2), 'negative': sum(x < 0 for x in v), 'years': round(statistics.median(r[1] for r in R), 2),
            'hist': [[n, sum(a <= x < b for x in v)] for n, (a, b) in zip(names, cuts)],
            'best': [[n, round(y, 1), round(c + 1, 0), round(a * 100, 2)] for n, y, c, a in sorted(R, key=lambda r: -r[2])[:12]],
            'fast': [[n, round(y, 1), round(c + 1, 0), round(a * 100, 2)] for n, y, c, a in long_[:12]], 'long': len(long_)}


def world(raw):
    """By market, 1990 to 2022: share of stocks that beat one-month Treasury bills over their life, and wealth created"""
    B = dict(book(raw))
    t3 = next(v for k, v in B.items() if k.startswith('Table3'))
    t8 = next(v for k, v in B.items() if k.startswith('Table8'))
    start = max(i for i, r in enumerate(t3) if str(r[0] or '').startswith('Panel'))  # the last panel: whole life
    out = {'panel': str(t3[start][0]), 'm': {}}
    for r in t3[start + 1:]:
        n = re.sub(r'\s+', ' ', str(r[0] or '')).strip()
        if n and len(r) > 7 and all(isinstance(x, (int, float)) for x in r[1:3]):
            out['m'][n] = {'n': int(r[1]), 'median': round(r[3] * 100, 2), 'pos': round(r[6] * 100, 2), 'bill': round(r[7] * 100, 2), 'index': round(r[8] * 100, 2)}
    for r in t8:
        n = re.sub(r'\s+', ' ', str(r[0] or '')).strip()
        if n in out['m'] and isinstance(r[1], (int, float)):
            f = lambda x: x if isinstance(x, (int, float)) else None  # noqa: E731
            out['m'][n].update({'firms': int(r[1]), 'net': round(r[3], 1), 'gross': round(r[2], 1), 'top1n': int(r[10]), 'top1g': f(r[11])})
    return out


def stocks(offline=False):
    p = os.path.join(ARC, 'stockwealth.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    if not offline:
        page = get(ASU_PAGE).decode('utf-8', 'replace')
        L = list(dict.fromkeys(re.findall(r'href="([^"]+\.xlsx)"', page)))
        for h in L:
            f, u = h.split('/')[-1], h if h.startswith('http') else ASU + h
            if f in old:
                continue
            if re.search('global', f, re.I):
                old[f] = {'kind': 'world', **world(get(u))}
            elif re.search('wealth|WCand|WC', f, re.I):
                raw = get(u)
                y = next(int(m[0]) for n, _ in book(raw) for m in [re.search(r'(19|20)\d\d', n)] if m and 'ealth' in n)
                old[f] = {'kind': 'wealth', 'year': y, **wealth(raw)}
                if any(re.match('BuyHold', n, re.I) for n, _ in book(raw)):
                    old[f]['life'] = lifetimes(raw)
        json.dump(old, open(p, 'w'), ensure_ascii=False, separators=(',', ':'))
    W = sorted((v for v in old.values() if v['kind'] == 'wealth'), key=lambda v: v['year'])
    life = next(v for v in reversed(W) if v.get('life'))
    g = [v for v in old.values() if v['kind'] == 'world'][-1]
    C.write_json('stockwealth.json', {'generated': C.now_utc().isoformat(timespec='minutes'), 'page': ASU_PAGE, 'years': [{k: v for k, v in w.items() if k not in ('kind', 'life')} for w in W],
                                      'life': {'year': life['year'], **life['life']}, 'world': g['m']})
    return [w['year'] for w in W]


def build(offline=False):
    out, bad = [], []
    for n, f in (('crp', crp), ('stocks', stocks)):  # one failing leaves the other's update in place
        try:
            out.append((n, f(offline)))
        except Exception as e:
            bad.append(f'{n}: {type(e).__name__}: {e}')
    if bad:
        raise RuntimeError('; '.join(bad) + (f' (updated: {out})' if out else ''))
    return out


if __name__ == '__main__':
    print(build('--offline' in sys.argv))
