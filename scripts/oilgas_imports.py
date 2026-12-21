"""Crude oil imports by country of origin and region (PADD) of entry, month by month, for the trade Sankeys.

Source: EIA company-level imports (form EIA-814), one spreadsheet per month at
  https://www.eia.gov/petroleum/imports/companylevel/archive/YYYY/YYYY_MM/data/import.xlsx
(.xls for older months). These are reported figures; this module only sums them by origin and
PADD and converts monthly thousand barrels to thousand barrels a day (calculated).

Each finished month is kept in archive/crude_imports.json.gz, so a run only downloads new months.
"""
import datetime as dt
import gzip
import io
import json
import os
import re

import common as C

EIA = 'https://www.eia.gov'
BASE = f'{EIA}/petroleum/imports/companylevel'
ARCH = os.path.join(C.ARCH, 'crude_imports.json.gz')
YEARS = 10


def log(*a):
    C.log(*a) if hasattr(C, 'log') else print(*a)


def load_cache():
    try:
        with gzip.open(ARCH, 'rt') as f:
            return json.load(f)
    except Exception:
        return {'months': {}}


def save_cache(c):
    with gzip.open(ARCH, 'wt') as f:
        json.dump(c, f, separators=(',', ':'), sort_keys=True)


def wanted(latest):
    """Every month from January ten years before the latest reported month's year, up to it."""
    y, m = map(int, latest.split('-'))
    out, yy, mm = [], y - YEARS, 1
    while (yy, mm) <= (y, m):
        out.append(f'{yy}-{mm:02d}')
        yy, mm = (yy + 1, 1) if mm == 12 else (yy, mm + 1)
    return out


def rows_of(y, m):
    """The month's rows as dicts, from .xlsx or the older .xls."""
    url = f'{BASE}/archive/{y}/{y}_{m}/data/import'
    try:
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(C.http_get(url + '.xlsx', timeout=180)), read_only=True, data_only=True)
        it = wb.worksheets[0].iter_rows(values_only=True)
        hdr = [str(x).strip() for x in next(it)]
        for r in it:
            yield dict(zip(hdr, r))
        return
    except Exception as e:
        if 'zip' not in str(e).lower() and '404' not in str(e):
            raise
    import xlrd
    sh = xlrd.open_workbook(file_contents=C.http_get(url + '.xls', timeout=180)).sheet_by_index(0)
    hdr = [str(x).strip() for x in sh.row_values(0)]
    for i in range(1, sh.nrows):
        yield dict(zip(hdr, sh.row_values(i)))


def month(ym):
    y, m = ym.split('-')
    days = ((dt.date(int(y) + (m == '12'), int(m) % 12 + 1, 1)) - dt.date(int(y), int(m), 1)).days
    acc = {}
    for r in rows_of(y, m):
        if 'CRUDE' not in str(r.get('PROD_NAME', '')).upper():
            continue
        try:
            padd = int(float(str(r.get('PORT_PADD')).strip()))
        except ValueError:
            continue
        c = re.sub(r'\s+', ' ', str(r.get('CNTRY_NAME', '')).strip()).title().replace(' And ', ' and ')
        q = float(r.get('QUANTITY') or 0)  # thousand barrels in the month
        acc[(c, padd)] = acc.get((c, padd), 0) + q
    if not acc:
        raise ValueError(f'no crude rows for {ym}')
    return sorted(([c, p, round(v / days, 2)] for (c, p), v in acc.items() if v), key=lambda x: -x[2])


def update(max_new=200, offline=False):
    c = load_cache()
    if offline:
        return c
    try:
        page = C.http_get(f'{BASE}/').decode('utf-8', 'replace')
        listed = sorted({f'{y}-{m}' for y, _, m in re.findall(r'archive/(\d{4})/(\d{4})_(\d\d)/data/import\.xlsx', page)})
        latest = listed[-1]
    except Exception as e:
        log('Oil & gas', 'crude imports by origin', 'STALE', f'{type(e).__name__}: {e}')
        return c
    # the latest two months are re-read: EIA sometimes revises them in the following release
    todo = [ym for ym in wanted(latest) if ym not in c['months'] or ym in listed[-2:]][-max_new:]
    got = 0
    for ym in todo:
        try:
            c['months'][ym] = month(ym)
            got += 1
        except Exception as e:
            log('Oil & gas', f'crude imports {ym}', 'STALE', f'{type(e).__name__}: {e}')
    keep = set(wanted(latest))
    c['months'] = {k: v for k, v in c['months'].items() if k in keep}
    c['latest'] = latest
    save_cache(c)
    log('Oil & gas', 'crude imports by origin', 'ok', f'{got} months read, {len(c["months"])} held')
    return c


def build(c):
    """Site file: countries listed once, each month as [country index, PADD, thousand b/d]."""
    ms = sorted(c.get('months', {}))
    if not ms:
        return None
    names = sorted({r[0] for k in ms for r in c['months'][k]})
    ix = {n: i for i, n in enumerate(names)}
    return {
        'generated': C.now_utc().isoformat(timespec='seconds'),
        'source': 'EIA company-level imports (EIA-814), crude oil; thousand barrels a day, calculated from monthly totals',
        'countries': names,
        'months': {k: [[ix[r[0]], r[1], r[2]] for r in c['months'][k]] for k in ms},
    }
