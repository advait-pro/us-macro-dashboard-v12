"""India: what banks earn, charge, pay and set aside, from the Reserve Bank's yearly Report on Trend and Progress of Banking.
Writes site/data/in_profit.json. The tables it needs from each report are kept in archive/in/bankprofit.json and read once.

The Reserve Bank allows its website's material to be reproduced accurately if it is named as the source (rbi.org.in, Copyright Policy).
Each report gives two years. A later report replaces an earlier one for the same year. The reports of 2014 to 2016 had no income
tables, so 2013-14 and 2014-15 are missing everywhere except in the return on assets and on equity.
Money is in billions of rupees; years are financial years, dated at their end (2025-03-31 is 2024-25)."""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

import common as C
import india as I

RAW = os.path.join(I.OUT, 'bankprofit.json')
LIST = I.RBI + 'AnnualPublications.aspx?head=Trend%20and%20Progress%20of%20Banking%20in%20India'
WANT = {'income': r'Trends in Income and Expenditure of Scheduled', 'returns': r'^.{0,30}(Return on Assets and Return on Equity|ROA and ROE|SCBs.{0,3} return on assets and)',
        'funds': r'Cost of Funds and Returns? on Funds', 'capital': r'Component-wise Capital Adequacy', 'glance': r'Banking Sector at a Glance'}
GROUPS = [('public', r'public|PSBs'), ('private', r'private|PVBs'), ('foreign', r'foreign|FBs'), ('small', r'small fin|SFBs'), ('payments', r'payments? b|PBs'), ('all', r'SCBs|scheduled')]


def tables(s):
    """Every innermost table, as rows of cells"""
    out = []
    for tb in re.findall(r'(?is)<table[^>]*>((?:(?!<table).)*?)</table>', s):
        rows = [[I.clean(x) for x in re.findall(r'(?is)<t[dh][^>]*>(.*?)(?=<t[dh]|</tr|$)', r)] for r in re.findall(r'(?is)<tr[^>]*>(.*?)(?=<tr|$)', tb)]
        rows = [r for r in rows if any(r)]
        if len(rows) > 4:
            out.append(rows)
    return out


def num(c):
    c = str(c).replace(',', '').replace('−', '-').strip()
    return float(c) if re.fullmatch(r'-?\d+(\.\d+)?', c) else None


def nums(r):
    return [v for v in map(num, r) if v is not None]


def fetch():
    raw = json.load(open(RAW)) if os.path.exists(RAW) else {}
    for y in range(2010, I.NOW.year + 1):
        if str(y) in raw:
            continue
        try:
            s = I.text(LIST)
            base = {m[1]: m[2] for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', s)}
            body = urllib.parse.urlencode({**base, 'hdnYear': str(y), 'UsrFontCntr$btn': ''}).encode()
            page = urllib.request.urlopen(urllib.request.Request(LIST, data=body, headers=I.PLAIN), timeout=60).read().decode('utf-8', 'replace')
            got = {}
            for h, name in I.links(page):
                if not re.search(r'^(?:Operations? and Performance of (?:Scheduled )?Commercial Banks|Commercial Banks)$|Banking Sector at a Glance', name, re.I):
                    continue
                s = I.text(I.RBI + h)
                for t in tables(s) + I.tables(s):
                    head = ' '.join(c for r in t[:4] for c in r)
                    for k, pat in WANT.items():
                        if k not in got and re.search(pat, head, re.I) and len(head) < 900:
                            got[k] = {'url': I.RBI + h, 'rows': [[c[:90] for c in r] for r in t if len(r) > 1 or len(r[0]) < 90]}
                time.sleep(.6)
            if got:
                raw[str(y)] = got
        except Exception as e:
            C.log('India', f'bank profit report {y}', 'FAILED', f'{type(e).__name__}: {str(e)[:120]}')
    if raw:
        json.dump(raw, open(RAW, 'w'), ensure_ascii=False, separators=(',', ':'))
    return raw


def years(t):
    """The two years a table compares, as the dates they end on. 2024-25, 2024 - 25 and a plain 2025 all mean the year to March 2025"""
    for r in t[:6]:
        y = []
        for c in r:
            m = re.match(r'(20\d\d)(?:\s*-\s*(\d\d))?(?!\d)', c)
            if m:
                e = int(m[1]) + 1 if m[2] else int(m[1])
                if e not in y:
                    y.append(e)
        if len(y) >= 2:
            return [f'{e}-03-31' for e in y[:2]]
    raise ValueError('no years in ' + str(t[0])[:80])


def groups(t):
    """Bank groups in the order of the columns, or only 'all' where a table covers every bank together"""
    for r in t[:4]:
        g = [k for c in r[0 if len(r) > 6 else 1:] for k, p in GROUPS if len(c) < 45 and re.search(p, c, re.I) and not re.search('Table|Item', c)]
        if len(g) >= 3:
            return list(dict.fromkeys(g))
    return ['all']


def scale(t):
    head = ' '.join(c for r in t[:4] for c in r)
    return .01 if 'crore' in head else 1  # 100 crore is a billion


ROWS = {'income': r'(A|1)\.? *Income|Income$', 'interest': r'(a|i)\) *Interest Income', 'other': r'(b|ii)\) *Other Income', 'paid': r'(a|i)\) *Interest Expended', 'costs': r'(b|ii)\) *Operating Exp',
        'wages': r'of which *: *Wage', 'setaside': r'(c|iii)\) *Provisions? and', 'operating': r'(C|3)\.? *Operating Profit|Operating Profit', 'net': r'(D|4)\.? *Net Profit|Net Profit', 'nii': r'(E|5)\.? *Net Interest Income|Net Interest Income'}


def build(offline=False):
    raw = fetch() if not offline else json.load(open(RAW))
    P, R, F, K, G = {}, {'roa': {}, 'roe': {}}, {}, {}, {}
    src = {}
    for y in sorted(raw):
        t = raw[y].get('income')
        if t:
            src[y] = t['url']
            D, g, k = years(t['rows']), groups(t['rows']), scale(t['rows'])
            step = 1 if len(g) > 1 else 2  # one group: each amount is followed by its change in %
            for r in t['rows'][3:]:
                label = re.sub(r'^\d\.$', '', r[0]) or (r[1] if len(r) > 1 else '')
                name = next((n for n, p in ROWS.items() if re.match(p, label, re.I)), None)
                # a loss is printed as -90 in some years and as (90) in others; a dash is a figure that was not given
                v = [num(re.sub(r'^\(([\d,.]+)\)$', r'-\1', c)) if c.strip() not in ('-', '–') else '-' for c in r]
                v = [x for x in v if x is not None]
                if not name:
                    continue
                if len(v) != 2 * len(g) * step:  # a figure is missing or extra, so the columns can't be trusted
                    C.log('India', f'bank profit report {y}', 'SKIPPED', f'{name}: {len(v)} figures for {len(g)} groups')
                    continue
                for i, gr in enumerate(g):
                    for j, d in enumerate(D):
                        x = v[(i * 2 + j) * step]
                        if isinstance(x, float):
                            P.setdefault(gr, {}).setdefault(name, {})[d] = round(x * k, 3)
        t = raw[y].get('returns')
        if t:
            D = years(t['rows'])
            wide = groups(t['rows'])
            for r in t['rows'][2:]:
                v = nums(r[1:] if len(wide) > 1 else r)
                if len(wide) > 1:
                    m = 'roa' if re.match(r'RoA|Return on Assets', r[0], re.I) else 'roe' if re.match(r'RoE|Return on Equity', r[0], re.I) else None
                    v = [num(c) for c in r[1:] if c.strip()]
                    if m and len(v) == 2 * len(wide):
                        for i, gr in enumerate(wide):
                            R[m].setdefault(gr, {}).update({d: x for d, x in zip(D, v[2 * i:2 * i + 2]) if x is not None})
                else:
                    label = ' '.join(c for c in r if num(c) is None).strip()
                    gr = next((k for k, p in (('public', r'^(1 )?public'), ('private', r'^(2 )?private'), ('foreign', r'^(3 )?foreign'), ('all', r'^All SCBs')) if re.match(p, label, re.I)), None)
                    v = v[-4:]
                    if gr and len(v) == 4:
                        R['roa'].setdefault(gr, {}).update(zip(D, v[:2]))
                        R['roe'].setdefault(gr, {}).update(zip(D, v[2:]))
        t = raw[y].get('funds')
        if t:
            gr = None
            for r in t['rows'][3:]:
                label = ' '.join(c for c in r if num(c) is None and not re.match(r'20\d\d', c)).strip()
                if label:
                    gr = next((k for k, p in GROUPS if re.match(rf'(?:\d\.? )?(?:All )?(?:{p})', label, re.I)), None) if not re.search('Old|New|Nationali|SBI|State Bank', label) else None
                m = next((re.match(r'(20\d\d)\s*-\s*(\d\d)', c) for c in r if re.match(r'20\d\d\s*-\s*\d\d', c)), None)
                v = [x for x in nums(r) if x < 60]
                if gr and m and len(v) >= 7:
                    d = f'{int(m[1]) + 1}-03-31'
                    for n, x in zip(('deposits', 'borrowings', 'funds', 'loans', 'bonds', 'earned', 'spread'), v[-7:]):
                        F.setdefault(gr, {}).setdefault(n, {})[d] = x
        t = raw[y].get('capital')
        if t and int(y) >= 2017:  # Basel III figures only
            D, g = years(t['rows']), groups(t['rows'])
            for r in t['rows']:
                if re.match(r'3\. CRAR', r[0]):
                    v = nums(r[1:])
                    for i, gr in enumerate(g):
                        K.setdefault(gr, {}).update(zip(D, v[2 * i:2 * i + 2]))
        t = raw[y].get('glance')
        if t:
            D, k = years(t['rows']), scale(t['rows'])
            for r in t['rows']:
                label = ' '.join(c for c in r if num(c) is None or re.match(r'\d\.\d+$', c) and c == r[0])
                v = nums(r[next((i + 1 for i, c in enumerate(r) if re.search('[a-z]{4}', c)), 0):])
                for n, p, f in (('assets', r'1\.1 .*Total Liab', k), ('roa', r'2\.2 .*Return on Asset', 1), ('roe', r'2\.3 .*Return on Equity', 1), ('netpub', r'2\.1 .*Net profit', k), ('nimpub', r'2\.4 .*Net Interest Margin', 1), ('crarpub', r'3\.[12] .*(?:\(CRAR\) @|Basel II\))', 1), ('slippage', r'4\.\d Slippage', 1), ('covered', r'4\.\d Provision Coverage', 1),
                                ('credit', r'6\.1 .*credit cards', .1 if 'lakh' in ' '.join(r) else 1), ('debit', r'6\.2 .*debit cards', .1 if 'lakh' in ' '.join(r) else 1)):
                    if re.search(p, re.sub(r'\s+', ' ', ' '.join(r)), re.I) and len(v) >= 2:
                        G.setdefault(n, {}).update(zip(D, [round(x * f, 2) for x in v[:2]]))
    for m in ('roa', 'roe'):
        R[m]['all'] = {**G.pop(m, {}), **R[m].get('all', {})}
    # net interest as a share of the assets at the start and the end of the year: the Reserve Bank's own margin changes its basis in the 2023 report
    A, N = G.get('assets', {}), P['all']['nii']
    margin = {d: round(N[d] / ((A[d] + A[b]) / 2) * 100, 2) for d in sorted(N) for b in [f'{int(d[:4]) - 1}-03-31'] if d in A and b in A}
    ratio = {g: {d: round(x['costs'][d] / (x['nii'][d] + x['other'][d]) * 100, 1) for d in sorted(x['costs']) if d in x.get('nii', {}) and d in x['other']} for g, x in P.items() if g != 'payments'}
    order = lambda o: {k: order(v) for k, v in sorted(o.items())} if isinstance(o, dict) else o  # noqa: E731
    C.write_json('in_profit.json', {'generated': C.now_utc().isoformat(timespec='minutes'), 'profit': order(P), 'returns': order(R), 'funds': order(F), 'capital': order(K), 'glance': order(G), 'margin': margin, 'costratio': order(ratio), 'src': src})
    C.log('India', 'bank profit', 'ok', f"{len(raw)} reports, to {max(P['all']['net'])}")


if __name__ == '__main__':
    build('--offline' in sys.argv)
