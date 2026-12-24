"""UK, Energy flows: where the UK's energy comes from, what turns it into power, and who uses it.
Writes site/data/uk_energy.json. Run after uk.py (scripts/fetch_data.py calls both); `python uk_energy.py --offline` rebuilds from archive/uk/energyflows.json.

All from the Department for Energy Security and Net Zero under the Open Government Licence: the yearly energy balances and long tables of the Digest
of UK Energy Statistics (DUKES chapter 1), and Energy Trends table 1.2 for the monthly figures. Everything is stored in terawatt hours."""
import json
import os
import re
import sys

import common as C
import uk

GOV = 'https://www.gov.uk/api/content/government/statistics/'
DUKES, TRENDS = GOV + 'energy-chapter-1-digest-of-united-kingdom-energy-statistics-dukes', GOV + 'total-energy-section-1-energy-trends'
MTOE, KTOE = 11.63, 0.01163  # terawatt hours in a million and in a thousand tonnes of oil equivalent
MONTHS = {m: i + 1 for i, m in enumerate('January February March April May June July August September October November December'.split())}
# our fuel: columns of the balance
FUELS = {'coal': ('Coal', 'Manufactured fuel'), 'oil': ('Primary oils', 'Petroleum products'), 'gas': ('Natural gas',), 'bio': ('Bioenergy & waste',), 'prim': ('Primary electricity',), 'elec': ('Electricity',), 'heat': ('Heat sold',)}
# our item: row of the balance
ITEMS = {'prod': 'Production', 'imp': 'Imports', 'exp': 'Exports', 'bunk': 'Marine bunkers', 'stock': 'Stock change', 'supply': 'Primary supply', 'demand': 'Primary demand', 'moved': 'Transfers', 'power': 'Electricity generation',
         'plant': 'Heat generation', 'own': 'Energy industry use', 'lost': 'Losses', 'final': 'Final consumption', 'ind': 'Industry', 'tra': 'Transport', 'res': 'Domestic', 'other': 'Other', 'raw': 'Non energy use'}


def label(c):
    """A heading without its notes: 'Coal [note 1]' and 'Natural gas(2)' become 'Coal' and 'Natural gas'"""
    return re.sub(r'\s*(\[[^\]]*\]|\(\d+\))', '', re.sub(r'\s+', ' ', str(c or ''))).strip()


def number(v):
    return float(v) if isinstance(v, (int, float)) else None


def files(page):
    """{table number: link}"""
    d = json.loads(C.http_get(page, headers=uk.PLAIN))
    return {m[1]: a['url'].replace('http://', 'https://') for a in d['details']['attachments'] if (m := re.search(r'\((?:DUKES|ET) ([\d.]+[a-z]*)', a.get('title', ''))) and a['url'].endswith('.xlsx')}


def balance(rows):
    """One year of the balance: {fuel: {item: TWh}}"""
    i = next(k for k, r in enumerate(rows) if label(r[1]) == 'Coal')
    if not any('Terawatt hours' in str(c) for r in rows[:i + 2] for c in r):
        raise ValueError('the balance is not in terawatt hours')
    head, by = [label(c) for c in rows[i]], {}
    for r in rows[i + 1:]:
        by.setdefault(label(r[0]), []).append(r)
    # "Electricity generation" and "Other" come up more than once: the first is fuel burned to make power, the last "Other" is the users
    pick = {k: by[n][-1 if k == 'other' else 0] for k, n in ITEMS.items()}
    return {f: {k: round(sum(number(r[head.index(c)]) or 0 for c in cols), 3) for k, r in pick.items()} for f, cols in FUELS.items() if cols[0] in head}


def across(rows, names, k):
    """A table with a year in each column"""
    i = next(i for i, r in enumerate(rows) if sum(bool(re.match(r'^(19|20)\d\d', str(c or ''))) for c in r) > 10)
    by = {label(r[0]): r for r in rows[i + 1:]}
    return {n: {f'{str(y)[:4]}-01-01': round(v * k, 2) for y, c in zip(rows[i][1:], by[h][1:]) if (v := number(c)) is not None} for n, h in names.items()}


def down(rows, names, k=1):
    """A table with a year or month in each row; names give the start of each heading"""
    i = next(i for i, r in enumerate(rows) if label(r[0]) in ('Year', 'Month'))
    head = [label(c) for c in rows[i]]

    def day(c):
        s = str(c or '').strip()
        m = re.match(r'^([A-Z][a-z]+) (\d{4})', s)
        return f'{m[2]}-{MONTHS[m[1]]:02d}-01' if m and m[1] in MONTHS else f'{s[:4]}-01-01' if re.match(r'^(19|20)\d\d(\D|$)', s) else None
    out = {}
    for n, h in names.items():
        j = next(j for j, c in enumerate(head) if c.startswith(h))
        out[n] = {day(r[0]): round(v * k, 3) for r in rows[i + 1:] if day(r[0]) and (v := number(r[j])) is not None}
    return out


def fetch():
    d, t = files(DUKES), files(TRENDS)
    w = uk.book(C.http_get(d['1.1au'], headers=uk.PLAIN, timeout=90))
    years = {s: balance(list(w[s].iter_rows(values_only=True, max_row=80))) for s in w.sheetnames if re.fullmatch(r'\d{4}', s)}
    get = lambda n: uk.book(C.http_get(d[n], headers=uk.PLAIN, timeout=60))  # noqa: E731
    rows = lambda b, s: list(b[s].iter_rows(values_only=True))  # noqa: E731
    S = across(rows(get('1.1.1'), '1.1.1.B'), {'COAL': 'Coal', 'OIL': 'Petroleum', 'GAS': 'Natural gas', 'NUC': 'Nuclear electricity', 'WIND': 'Wind, solar and hydro electricity', 'NETEL': 'Net electricity imports', 'BIO': 'Bioenergy and waste', 'ALL': 'Total'}, MTOE)
    S |= down(rows(get('1.1.3'), '1.1.3'), {'DEPEND': 'Import dependency', 'SURPLUS': 'Export dependency'})
    S |= down(rows(get('1.1.4'), '1.1.4'), {'RATIO': 'Energy ratio'})
    b = get('1.1.5')
    for n, s, h in (('UIND', 'Industry', 'Total'), ('UTRA', 'Transport', 'Total'), ('URES', 'Domestic', 'Total'), ('UOTH', 'Other Final Users', 'Total')):
        S |= down(rows(b, '1.1.5 ' + s), {n: h}, KTOE)
    S |= down(rows(b, '1.1.5 All Final Users'), {'UALL': 'Total', 'UELEC': 'Electricity'}, KTOE)
    S |= down(rows(uk.book(C.http_get(t['1.2'], headers=uk.PLAIN, timeout=90)), 'Month'), {'MALL': 'Unadjusted total', 'MCOAL': 'Coal', 'MOIL': 'Petroleum', 'MGAS': 'Natural gas', 'MBIO': 'Bioenergy', 'MNUC': 'Primary electricity - nuclear', 'MWIND': 'Primary electricity - wind', 'MNETEL': 'Primary electricity - net'}, MTOE)
    if len(years) < 25 or not all(S.values()):
        raise ValueError(f'{len(years)} balances; empty: ' + ', '.join(k for k, s in S.items() if not s))
    return {'years': years, 'series': {k: [[a, v] for a, v in sorted(s.items())] for k, s in S.items()}}


def build(offline=False):
    if offline:
        with open(os.path.join(uk.STORE, 'energyflows.json'), encoding='utf-8') as f:
            d = json.load(f)['data']
    else:
        d = uk.part('energyflows', fetch)
    if d:
        C.write_json('uk_energy.json', {'generated': C.now_utc().isoformat(timespec='minutes'), **d})


if __name__ == '__main__':
    build('--offline' in sys.argv)
