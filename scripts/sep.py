"""Federal Reserve Summary of Economic Projections (SEP).

Reads the accessible HTML version of each SEP (four a year) from federalreserve.gov:
  Table 1      medians, central tendencies and ranges for growth, unemployment, inflation and the policy rate
  Figure 2     the 'dot plot': how many participants put the federal funds rate at each level
  Figure 3.A-D how participants' projections for growth, unemployment and inflation are spread out

Each meeting is archived once in archive/sep/<yyyymmdd>.json; a published SEP does not change.
"""
import html
import json
import os
import re

import common as C

BASE = 'https://www.federalreserve.gov/monetarypolicy/'
VARS = {'Change in real GDP': 'gdp', 'Unemployment rate': 'unemp', 'PCE inflation': 'pce',
        'Core PCE inflation': 'core', 'Federal funds rate': 'ffr'}
FIGS = {'3.A': 'gdp', '3.B': 'unemp', '3.C': 'pce', '3.D': 'core'}


def _cells(row):
    return [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', c))).strip()
            for c in re.findall(r'<t[hd][^>]*>(.*?)</t[hd]>', row, re.S)]


def _tables(s):
    out = []
    for m in re.finditer(r'<table.*?</table>', s, re.S):
        before = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s[max(0, m.start() - 1500):m.start()])))
        out.append((before, [_cells(r) for r in re.findall(r'<tr.*?</tr>', m.group(0), re.S)]))
    return out


def _num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def _span(x):
    """'2.2–2.5' -> (2.2, 2.5); '4.1' -> (4.1, 4.1)."""
    if not x:
        return None, None
    x = x.replace('\u2212', '-').replace(' ', '')
    m = re.fullmatch(r'(-?\d+(?:\.\d+)?)(?:[\u2013-](-?\d+(?:\.\d+)?))?', x)
    if not m:
        return None, None
    lo = float(m.group(1))
    return lo, float(m.group(2)) if m.group(2) else lo


def _years(row):
    return [('LR' if 'longer' in c.lower() else c) for c in row if re.fullmatch(r'\d{4}|[Ll]onger [Rr]un', c)]


def parse(page):
    T = _tables(page)
    out = {'table': {}, 'dots': None, 'hist': {}}
    # Table 1: the first table whose header row has Median / Central tendency / Range
    for before, rows in T:
        if rows and rows[0] and rows[0][0].startswith('Variable') and len(rows) > 3:
            years = _years(rows[1])
            n = len(years) // 3 if len(years) % 3 == 0 and len(years) >= 3 else len(years)
            years = years[:n]
            for r in rows[2:]:
                if not r:
                    continue
                name = re.sub(r'\s*\d+$', '', r[0]).strip()
                key = VARS.get(name)
                if not key or len(r) < 1 + 3 * n:
                    continue
                med = [_num(x) for x in r[1:1 + n]]
                ct = [_span(x) for x in r[1 + n:1 + 2 * n]]
                rg = [_span(x) for x in r[1 + 2 * n:1 + 3 * n]]
                out['table'][key] = {'years': years, 'median': med,
                                     'ctLo': [a for a, _ in ct], 'ctHi': [b for _, b in ct],
                                     'lo': [a for a, _ in rg], 'hi': [b for _, b in rg]}
            break
    for before, rows in T:
        tail = before[-700:]
        if out['dots'] is None and 'Figure 2' in tail and 'federal funds rate' in tail.lower() and rows:
            years = _years(rows[0])
            pts = []
            for r in rows[1:]:
                lvl = _num(r[0]) if r else None
                if lvl is None:
                    continue
                for i, c in enumerate(r[1:1 + len(years)]):
                    if _num(c):
                        pts.append([lvl, i, int(_num(c))])
            out['dots'] = {'years': years, 'points': pts}
        m = re.search(r'Figure (3\.[A-D])\. Distribution of participants', tail)
        if m and FIGS[m.group(1)] not in out['hist'] and len(rows) > 2:
            years = _years(rows[0])
            sub = rows[1]
            # columns come in pairs (previous, current) when a previous SEP is shown
            pairs = len(sub) >= 2 * len(years) and any('projection' in c.lower() for c in sub)
            bins = []
            for r in rows[2:] if pairs else rows[1:]:
                if not r:
                    continue
                lo, hi = _span(r[0].replace(' ', ''))
                if lo is None:
                    continue
                vals = r[1:]
                cur = [int(_num(vals[2 * i + 1]) or 0) if 2 * i + 1 < len(vals) else 0 for i in range(len(years))] if pairs \
                    else [int(_num(v) or 0) for v in vals[:len(years)]]
                bins.append([lo, hi] + cur)
            out['hist'][FIGS[m.group(1)]] = {'years': years, 'bins': bins}
    return out


def meetings(cal_html):
    return sorted(set(re.findall(r'fomcprojtabl(\d{8})\.htm', cal_html)))


def update(offline, first_year):
    """Archive every SEP since first_year and return {date: parsed}."""
    d = C.ensure(os.path.join(C.ARCH, 'sep'))
    have = {f[:8] for f in os.listdir(d) if f.endswith('.json')}
    if not offline:
        try:
            cal = C.http_get(BASE + 'fomccalendars.htm', timeout=60).decode('utf-8', 'replace')
            todo = [x for x in meetings(cal) if int(x[:4]) >= first_year and x not in have]
            for x in todo:
                try:
                    page = C.http_get(f'{BASE}fomcprojtabl{x}.htm', timeout=60).decode('utf-8', 'replace')
                    p = parse(page)
                    if not p['table'] or not p['dots']:
                        raise ValueError('tables not found')
                    with open(os.path.join(d, f'{x}.json'), 'w') as f:
                        json.dump(p, f, separators=(',', ':'))
                    C.log('Fed', f'SEP {x}', 'ok', f"{len(p['table'])} variables, {len(p['hist'])} histograms")
                except Exception as e:
                    C.log('Fed', f'SEP {x}', 'FAILED', f'{type(e).__name__}: {e}')
            if not todo:
                C.log('Fed', 'SEP', 'ok', 'no new projections')
        except Exception as e:
            C.log('Fed', 'SEP calendar', 'FAILED', f'{type(e).__name__}: {e}')
    out = {}
    for f in sorted(os.listdir(d)):
        if f.endswith('.json') and int(f[:4]) >= first_year:
            with open(os.path.join(d, f)) as fh:
                out[f[:8]] = json.load(fh)
    return out
