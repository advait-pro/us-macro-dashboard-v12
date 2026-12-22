"""Interest and noninterest income: the mix for every insured bank and for the largest whole bank groups.

Two views, because they answer different questions:
  banks   every FDIC-insured bank and savings institution, one row per charter, from the year-end call reports
          (FDIC BankFind). Covers what is booked inside the insured bank only.
  groups  the largest listed US bank groups, from the figures tagged in their 10-K annual reports (SEC EDGAR).
          Covers the whole group, including the securities firm.
Revenue here is net interest income plus noninterest income, the usual way banks report it. Shares are
calculated by the page. The files are large and change once a quarter, so they are read again only when the
FDIC has a new quarter or the last read is over a week old.
"""
import datetime as dt
import json
import os
import statistics
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import common as C
from ib import sec_get

FDIC = 'https://api.fdic.gov/banks/financials'
FIRST = 2016
GROUPS = {'JPM': (19617, 'JPMorgan Chase'), 'BAC': (70858, 'Bank of America'), 'C': (831001, 'Citigroup'), 'WFC': (72971, 'Wells Fargo'),
          'GS': (886982, 'Goldman Sachs'), 'MS': (895421, 'Morgan Stanley'), 'USB': (36104, 'U.S. Bancorp'), 'PNC': (713676, 'PNC'),
          'TFC': (92230, 'Truist'), 'COF': (927628, 'Capital One'), 'BK': (1390777, 'BNY'), 'STT': (93751, 'State Street'),
          'SCHW': (316709, 'Charles Schwab'), 'AXP': (4962, 'American Express'), 'FITB': (35527, 'Fifth Third'), 'CFG': (759944, 'Citizens'),
          'KEY': (91576, 'KeyCorp'), 'RF': (1281761, 'Regions'), 'HBAN': (49196, 'Huntington'), 'MTB': (36270, 'M&T Bank'),
          'NTRS': (73124, 'Northern Trust'), 'SYF': (1601712, 'Synchrony')}
SIZES = [('over $250 billion', 250e6), ('$50 to $250 billion', 50e6), ('$10 to $50 billion', 10e6), ('$1 to $10 billion', 1e6), ('under $1 billion', 0)]


def fdic_year(date):
    q = {'filters': f'REPDTE:{date}', 'fields': 'CERT,NAME,CITY,STALP,ASSET,NIM,NONII,EINTEXP', 'limit': 10000, 'format': 'json'}
    key = os.environ.get('FDIC_API_KEY', '').strip()
    if key:
        q['api_key'] = key
    d = json.loads(C.http_get(FDIC + '?' + urllib.parse.urlencode(q), timeout=90))
    rows = [x['data'] for x in d['data']]
    if len(rows) < 3000 or d['meta']['total'] > len(rows):
        raise ValueError(f'{date}: {len(rows)} banks of {d["meta"]["total"]}')
    return rows


def tagged(cik, tag):
    """full calendar years of one tagged figure, $ millions; the latest filing wins"""
    try:
        d = json.loads(sec_get(f'https://data.sec.gov/api/xbrl/companyconcept/CIK{cik:010d}/us-gaap/{tag}.json'))
    except Exception:
        return {}
    out = {}
    for x in sorted(d['units'].get('USD', []), key=lambda x: x['filed']):
        s, e = x.get('start', ''), x['end']
        if x['form'].startswith('10-K') and s[5:] == '01-01' and e[5:] == '12-31' and s[:4] == e[:4] and int(e[:4]) >= FIRST:
            out[int(e[:4])] = x['val'] / 1e6
    return out


def group(item):
    k, (cik, name) = item
    ni, nn = tagged(cik, 'InterestIncomeExpenseNet'), tagged(cik, 'NoninterestIncome')
    if not nn:   # Schwab tags total net revenue, not noninterest income
        rev = tagged(cik, 'Revenues')
        nn = {y: rev[y] - ni[y] for y in rev if y in ni}
    return k, {'name': name, 'v': [[y, round(ni[y]), round(nn[y])] for y in sorted(ni) if y in nn]}


def build(latest):
    """latest: last quarter in banking.json (YYYY-MM-DD). Returns the new file, or None if nothing is due."""
    prev = C.read_json('bankmix.json') or {}
    if prev.get('asof') == latest and prev.get('read') and (dt.date.today() - dt.date.fromisoformat(prev['read'])).days < 7:
        return None
    y1, part = int(latest[:4]), latest[5:7] != '12'
    dates = [f'{y}1231' for y in range(FIRST, y1 if part else y1 + 1)] + ([latest.replace('-', '')] if part else [])
    with ThreadPoolExecutor(3) as ex:
        data = dict(zip(dates, ex.map(fdic_year, dates)))
    ok = lambda r: r.get('NIM') is not None and r.get('NONII') is not None
    totals, sizes = [], {n: [] for n, _ in SIZES}
    for d in dates:
        rows = [r for r in data[d] if ok(r)]
        totals.append([sum(r['NIM'] for r in rows) / 1e6, sum(r['NONII'] for r in rows) / 1e6, sum(r.get('EINTEXP') or 0 for r in rows) / 1e6])
        hi = float('inf')
        for n, lo in SIZES:
            g = [r for r in rows if lo <= (r['ASSET'] or 0) < hi]
            hi = lo
            rev = sum(r['NIM'] + r['NONII'] for r in g)
            sh = [r['NONII'] / (r['NIM'] + r['NONII']) * 100 for r in g if r['NIM'] > 0 and r['NONII'] >= 0 and r['NIM'] + r['NONII'] > 0]
            sizes[n].append([len(g), round(sum(r['NONII'] for r in g) / rev * 100, 2) if rev else None, round(statistics.median(sh), 2) if sh else None])
    by = {}
    for i, d in enumerate(dates):
        for r in data[d]:
            if ok(r):
                by.setdefault(r['CERT'], [None] * len(dates))[i] = [round(r['NIM']), round(r['NONII'])]
    last = sorted((r for r in data[dates[-1]] if ok(r)), key=lambda r: -(r['ASSET'] or 0))
    banks = [[r['CERT'], r['NAME'], r['CITY'], r['STALP'], round(r['ASSET'] / 1000), by[r['CERT']]] for r in last]
    with ThreadPoolExecutor(4) as ex:
        groups = dict(ex.map(group, GROUPS.items()))
    short = [k for k, g in groups.items() if len(g['v']) < 8]
    for k in short:   # keep what we had rather than a gap
        if (prev.get('groups') or {}).get(k):
            groups[k] = prev['groups'][k]
    C.log('Banking', 'Interest and noninterest income mix', 'ok', f'{len(banks)} banks, {len(groups)} groups, latest {latest}' + (f'; short: {", ".join(short)}' if short else ''))
    return {'asof': latest, 'read': dt.date.today().isoformat(), 'periods': [f'{d[:4]}-{d[4:6]}-{d[6:]}' for d in dates], 'partial': part,
            'totals': [[round(v, 3) for v in t] for t in totals], 'sizes': [[n, sizes[n]] for n, _ in SIZES],
            'groups': {k: g for k, g in groups.items() if g['v']}, 'banks': banks}
