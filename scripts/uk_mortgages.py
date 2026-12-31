"""UK, Banking, Mortgages: how many home loans are agreed and at what rate, what they cost a month, how prices compare with pay, and homes taken back.
Writes site/data/uk_mortgages.json. Run after uk.py and uk_banking.py; `python uk_mortgages.py --offline` rebuilds from the archive.

Sources: Bank of England Database, Office for National Statistics (affordability tables) and Ministry of Justice (possession statistics), all under the
Open Government Licence. The workbook on mortgages in arrears, which the Bank publishes with the Financial Conduct Authority, is not covered by it."""
import csv
import datetime as dt
import io
import json
import re
import sys
import zipfile

import common as C
import uk
import uk_banking

CODES = {
    'NBUY': 'LPMVTVX', 'NREMO': 'LPMB4B3', 'NOTHER': 'LPMB4B4',  # loans agreed in the month, seasonally adjusted
    'BUYRAW': 'LPMVTVU', 'BUYVAL': 'LPMB3C2', 'REMOVAL': 'LPMB4B6',  # number and value (GBP million) agreed for buying, not adjusted; value for remortgaging
    'GROSS': 'LPMVTVC', 'NET': 'LPMVTVJ',  # GBP million paid out, and that less repayments
    'F2': 'IUMBV34', 'F3': 'IUMBV37', 'F5': 'IUMBV42', 'F10': 'IUMBV45', 'F2D40': 'IUMZICQ', 'F2D10': 'IUMB482', 'F2D5': 'IUM2WTL', 'F5D5': 'IUM5WTL',  # advertised: fixed for 2, 3, 5, 10 years; D: deposit
    'REVERT': 'IUMTLMV', 'LET2': 'IUMZID4',  # the rate after the fixed term, and buy to let
    'OLDFIX': 'CFMZ6KA', 'OLDFLOAT': 'CFMZ6K8',  # all loans outstanding, banks only
}
MOJ = 'https://www.gov.uk/api/content/government/collections/mortgage-and-landlord-possession-statistics'
AFFORD = 'peoplepopulationandcommunity/housing/datasets/ratioofhousepricetoworkplacebasedearningslowerquartileandmedian'
AREAS = {'England and Wales': 'EW', 'England': 'ENG', 'Wales': 'WAL', 'North East': 'NE', 'North West': 'NW', 'Yorkshire and The Humber': 'YH', 'East Midlands': 'EM', 'West Midlands': 'WM', 'East of England': 'EE', 'East': 'EE',
         'London': 'LON', 'South East': 'SE', 'South West': 'SW'}
STEPS = {'Claims': 'claims', 'Outright_Orders': 'orders', 'Suspended_Orders': 'suspended', 'Warrants': 'warrants', 'Repossessions': 'taken'}


def courts():
    """Cases in the county courts of England and Wales: every quarter since 1999, every year since 1987, time taken, and by region"""
    docs = json.loads(C.http_get(MOJ, headers=uk.PLAIN))['links']['documents']
    page = next(d['base_path'] for d in docs if '/statistics/mortgage-and-landlord-possession-statistics-' in d['base_path'])
    files = uk.gov_assets(page.strip('/'))
    z = zipfile.ZipFile(io.BytesIO(C.http_get(next(f for f in files if f.endswith('.zip')), headers=uk.PLAIN, timeout=150)))
    rows = lambda word: csv.DictReader(io.TextIOWrapper(z.open(next(n for n in z.namelist() if word in n.lower())), encoding='utf-8-sig'))  # noqa: E731
    q = {k: {} for k in STEPS.values()}
    for r in rows('court'):
        if r['possession_type'] == 'Mortgage' and r['possession_action'] in STEPS:
            d = f"{r['Year']}-{int(r['Quarter'][1]) * 3 - 2:02d}-01"
            s = q[STEPS[r['possession_action']]]
            s[d] = s.get(d, 0) + int(r['value'] or 0)
    q = {k: {d: s.get(d, 0) for d in sorted(q['claims'])} for k, s in q.items()}  # a quarter without a single case has no rows
    year = sorted(q['claims'])[-4:]  # the last four quarters
    area = {}
    for r in rows('la csv'):
        d = f"{r['year']}-{int(r['quarter'][1]) * 3 - 2:02d}-01"
        if r['possession_type'] == 'Mortgage' and d in year and r['region'] in AREAS and r['possession_action'] in ('Claims', 'Repossessions'):
            a = area.setdefault(AREAS[r['region']], {'claims': 0, 'taken': 0})
            a[STEPS[r['possession_action']]] += int(r['value'] or 0)
    t = uk.ods(C.http_get(next(f for f in files if f.endswith('.ods') and 'ccessible' in f), headers=uk.PLAIN, timeout=90))
    n = lambda v: uk.num(v)  # noqa: E731
    one = next(r for r in t['Table_1'] if 'Claims Issued' in r)
    cols = {k: next(i for i, h in enumerate(one) if h.startswith(w)) for k, w in (('claims', 'Claims Issued'), ('taken', 'Repossessions by county court'))}
    yearly = {k: {r[1]: n(r[c]) for r in t['Table_1'] if len(r) > c and r[2] == 'Annual' and n(r[c]) is not None} for k, c in cols.items()}
    three = next(r for r in t['Table_3'] if 'Order Type' in ' '.join(r))
    c = next(i for i, h in enumerate(three) if h.startswith('Median time between claims and repossessions'))
    many = next(i for i, h in enumerate(three) if h.startswith('Number of repossessions'))
    wait = {f'{r[1]}-{int(r[2][1]) * 3 - 2:02d}-01': n(r[c]) for r in t['Table_3'] if len(r) > c and r[3] == 'All' and re.match(r'Q\d$', r[2]) and n(r[c]) is not None and (n(r[many]) or 0) >= 50}  # the middle of a handful of cases says little
    return {'quarter': q, 'year': yearly, 'wait': wait, 'area': area, 'areafrom': year[0]}


def afford():
    """The middle house price, the middle yearly pay of full-time workers, and one over the other, by region"""
    w = uk.book(uk.ons_file(AFFORD))
    out = {}
    for k, sheet in (('price', '1a'), ('pay', '1b'), ('ratio', '1c')):
        rows = list(w[sheet].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(rows) if r[0] == 'Code')
        years = {j: m[0] for j, h in enumerate(rows[i]) if (m := re.search(r'\d{4}$', str(h or '')))}
        out[k] = {AREAS[r[1]]: {y: uk.num(r[j]) for j, y in years.items() if uk.num(r[j]) is not None} for r in rows[i + 1:] if r[1] in AREAS}
    return out


def build(offline=False):
    got, failed = {}, []
    if not offline:
        names = {c: k for k, c in CODES.items()}
        try:
            res = uk.boe_csv(list(names), '01/Jan/1995')
        except Exception:
            res = {}
            for c in names:
                try:
                    res.update(uk.boe_csv([c], '01/Jan/1995'))
                except Exception as e:
                    failed.append(names[c])
                    C.log('UK', f'BoE {names[c]}', 'FAILED', f'{type(e).__name__}: {str(e)[:120]}')
        got = {names[c]: {uk_banking.stamp(d, 'm'): v for d, v in s.items()} for c, s in res.items() if s}
    S = {k: C.merge_series('UKB_' + k, got[k]) if k in got else C.read_series('UKB_' + k) for k in CODES}
    parts = {}
    for name, fn in (('courts', courts), ('afford', afford)):
        parts[name] = uk.part(name, fn if not offline else (lambda: 1 / 0), 0 if offline else 5)
        if not parts[name]:
            failed.append(name)
    C.write_json('uk_mortgages.json', {'generated': C.now_utc().isoformat(timespec='minutes'), 'series': {k: uk.iso(s) for k, s in S.items() if s}, **parts})
    C.log('UK', 'mortgages', 'partial' if failed else 'ok', f"{sum(bool(s) for s in S.values())} of {len(CODES)} series{', missing: ' + ', '.join(failed) if failed else ''}")


if __name__ == '__main__':
    build('--offline' in sys.argv)
