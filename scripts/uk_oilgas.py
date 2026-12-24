"""UK, Oil and gas: what the North Sea produces, what the UK buys and sells, what refineries make and who uses the gas.
Writes site/data/uk_oilgas.json. Run after uk.py (scripts/fetch_data.py calls both).

All from the Department for Energy Security and Net Zero under the Open Government Licence: Energy Trends (monthly, oil in thousand
tonnes and gas in gigawatt hours) and its historical tables (yearly). `python uk_oilgas.py --offline` rebuilds from archive/uk/oilgas.json."""
import io
import json
import os
import re
import sys

import common as C
import uk

GOV = 'https://www.gov.uk/api/content/government/'
OIL, GAS = GOV + 'statistics/oil-and-oil-products-section-3-energy-trends', GOV + 'statistics/gas-section-4-energy-trends'
OLDOIL, OLDGAS = (GOV + 'statistical-data-sets/' + p for p in ('crude-oil-and-petroleum-production-imports-and-exports', 'historical-gas-data-gas-production-and-consumption-and-fuel-input'))
MONTHS = {m: i + 1 for i, m in enumerate('January February March April May June July August September October November December'.split())}

# name: heading of the column in the table's Month sheet
OILCOLS = {
    '3.10': {'CRUDE': 'Total#1', 'CRUDEIN': 'Imports of crude and NGLs', 'CRUDEOUT': 'Exports of crude and NGLs', 'FEEDIN': 'Imports of process oils', 'FEEDOUT': 'Exports of process oils', 'FUELIN': 'Imports of petroleum products', 'FUELOUT': 'Exports of petroleum products'},
    '3.11': {'STOCKOIL': 'Total primary stocks', 'STOCKFUEL': 'Total product stocks', 'STOCKALL': 'Total stocks'},
    '3.12': {'THROUGH': 'Throughput of primary oils', 'MADE': 'Total', 'MADEPETROL': 'Petrol', 'MADEDIESEL': 'White diesel', 'MADEJET': 'Jet fuel', 'MADEFUELOIL': 'Fuel oil'},
    '3.13': {'USED': 'Total', 'USEPETROL': 'Petrol', 'USEDIESEL': 'White diesel', 'USEJET': 'Jet fuel', 'USERED': 'Red diesel (Gas oil)', 'USEHEAT': 'Burning oil'},
}
GASCOLS = {
    '4.2': {'GAS': 'Gross production', 'GASIN': 'Imports', 'GASOUT': 'Exports', 'GASPOWER': 'Electricity generation', 'GASHOMES': 'Domestic', 'GASIND': 'Industrial', 'GASSERV': 'Services', 'GASDEMAND': 'Demand', 'BIOGAS': 'Biomethane to grid'},
    '4.3': {'NORPIPE': 'Total Norwegian pipeline', 'BELPIPE': 'Interconnector UK (IUK)', 'NLPIPE': 'Bacton Balgzand Line (BBL)', 'LNG': 'Total LNG'},
    # the pipe from Moffat in Scotland to Ireland; the second Moffat column is the Isle of Man
    '4.4': {'OUTBE': 'Interconnector UK (IUK)', 'OUTNL': 'Bacton Balgzand Line (BBL)', 'OUTIE': 'Moffat#1'},
}


def label(c):
    return re.sub(r'\s*\[[^\]]*\]', '', re.sub(r'\s+', ' ', str(c or ''))).strip()


def files(page):
    """{table number or file name: link}"""
    d = json.loads(C.http_get(page, headers=uk.PLAIN))
    out = {}
    for a in d['details']['attachments']:
        m = re.search(r'\(ET (\d\.\d+) ', a.get('title', ''))
        if re.search(r'\.xlsx?$', a['url']):
            out.setdefault(m[1] if m else 'old', a['url'].replace('http://', 'https://'))
    return out


def sheet(book, name):
    """The rows of one sheet, stopping where the table ends: some sheets are formatted for a million empty rows"""
    out, blank = [], 0
    for r in book[name].iter_rows(values_only=True):
        if any(c is not None for c in r):
            out.append(r)
            blank = 0
        else:
            blank += 1
            if blank > 15:
                break
    return out


def month(r):
    """'October 2026 [provisional]', '[provisional] October 2026' or a month and a year in two cells"""
    m = re.match(r'(\w+)(?: (\d{4}))?$', label(r[0]))
    if not m or m[1] not in MONTHS:
        return None
    y = m[2] or label(r[1])
    return f'{int(float(y))}-{MONTHS[m[1]]:02d}-01' if re.match(r'\d{4}', y) else None


def table(url, cols, sheet_name):
    import openpyxl
    R = sheet(openpyxl.load_workbook(io.BytesIO(C.http_get(url, headers=uk.PLAIN, timeout=90)), read_only=True, data_only=True), sheet_name)
    i = next(k for k, r in enumerate(R) if month(r))
    heads = {}  # the lowest heading over each column, numbered when it repeats
    for r in R[max(0, i - 3):i]:
        for k, c in enumerate(r):
            if label(c) and k:
                heads[k] = label(c)
    names, seen = {}, {}
    for k in sorted(heads):
        seen[heads[k]] = seen.get(heads[k], 0) + 1
        names[f'{heads[k]}#{seen[heads[k]]}'] = k
        names.setdefault(heads[k], k)
    out = {}
    for n, h in cols.items():
        if h not in names:
            raise ValueError(f'{sheet_name}: no column "{h}" in {list(heads.values())[:30]}')
        out[n] = {month(r): round(float(r[names[h]]), 2) for r in R[i:] if month(r) and isinstance(r[names[h]], (int, float))}
    return out, R, i, names


def places(url, crude):
    """Trade by country, last twelve months and each full year: {country: {crude: {...}, fuel: {...}}} in thousand tonnes"""
    import openpyxl
    R = sheet(openpyxl.load_workbook(io.BytesIO(C.http_get(url, headers=uk.PLAIN, timeout=120)), read_only=True, data_only=True), 'Month')
    h = next(k for k, r in enumerate(R) if label(r[0]) == 'Year')
    col = {label(c): k for k, c in enumerate(R[h]) if c}
    rows = [(f'{int(float(r[0]))}-{MONTHS[label(r[1])]:02d}', label(r[2]), float(r[col['Crude and NGLs']] or 0), float(r[col['Total products']] or 0)) for r in R[h + 1:] if r[0] and label(r[1]) in MONTHS and isinstance(r[col['Crude and NGLs']], (int, float))]
    months = sorted({r[0] for r in rows})
    end = months[-12:]
    out = {}
    for m, who, a, b in rows:
        for key in ([m[:4]] if sum(x[:4] == m[:4] for x in months) == 12 else []) + (['last'] if m in end else []):
            p = out.setdefault(who, {}).setdefault(key, [0, 0])
            p[0] += a
            p[1] += b
    return {'to': end[-1] + '-01', 'by': {w: {k: [round(x, 1) for x in v] for k, v in o.items()} for w, o in out.items()}}


def fetch():
    o, g = files(OIL), files(GAS)
    S = {}
    for n, cols in OILCOLS.items():
        S.update(table(o[n], cols, 'Month')[0])
    for n, cols in GASCOLS.items():
        S.update(table(g[n], cols, 'Month (GWh)')[0])
    # which countries sent liquefied gas: one column each, after the LNG total
    _, R, i, names = table(g['4.3'], {'LNG': 'Total LNG'}, 'Month (GWh)')
    a = names['Total LNG']
    lng = {n: {month(r): round(float(r[k]), 1) for r in R[i:] if month(r) and isinstance(r[k], (int, float)) and r[k]} for n, k in names.items() if k > a and '#' not in n}
    import xlrd
    L = {}
    w = xlrd.open_workbook(file_contents=C.http_get(files(OLDOIL)['old'], headers=uk.PLAIN, timeout=90)).sheets()[0]
    head = [label(c) for c in w.row_values(3)]
    for n, h, first in (('CRUDEY', 'Indigenous production', 1960), ('CRUDEINY', 'Imports', 1960), ('CRUDEOUTY', 'Exports', 1960), ('THROUGHY', 'Refinery throughput', 1960)):
        k = head.index(h)
        L[n] = {f'{int(r[0])}-01-01': round(float(r[k]), 1) for r in map(w.row_values, range(5, w.nrows)) if isinstance(r[0], float) and first <= r[0] < 2100 and isinstance(r[k], float)}
    w = xlrd.open_workbook(file_contents=C.http_get(files(OLDGAS)['old'], headers=uk.PLAIN, timeout=90)).sheets()[0]
    top, kind = [label(c) for c in w.row_values(2)], [label(c) for c in w.row_values(4)]
    prod = next(k for k in range(top.index('Production'), len(kind)) if kind[k] == 'Methane')
    for n, k in (('GASY', prod), ('GASINY', top.index('Imports')), ('GASOUTY', top.index('Exports'))):
        L[n] = {f'{int(r[0])}-01-01': round(float(r[k]), 1) for r in map(w.row_values, range(6, w.nrows)) if isinstance(r[0], float) and 1960 <= r[0] < 2100 and isinstance(r[k], float)}
    return {'series': {k: [[d, x] for d, x in sorted(s.items())] for k, s in {**S, **L}.items()}, 'lng': lng, 'from': places(o['3.14'], 1), 'to': places(o['3.15'], 1)}


def build(offline=False):
    if offline:
        d = json.load(open(os.path.join(uk.STORE, 'oilgas.json'), encoding='utf-8'))
    else:
        d = uk.part('oilgas', fetch)
    if not d:
        return
    d = d.get('data', d)
    C.write_json('uk_oilgas.json', {'generated': C.now_utc().isoformat(timespec='minutes'), **d})
    C.log('UK', 'oil and gas', 'ok', f"{len(d['series'])} series to {max(x[-1][0] for x in d['series'].values() if x)}")


if __name__ == '__main__':
    build('--offline' in sys.argv)
