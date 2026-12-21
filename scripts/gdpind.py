"""GDP by industry from BEA's industry accounts (ValueAdded.xlsx, no API key needed).

Writes site/data/gdp_industry.json: value added in dollars, share of GDP, real growth and
contribution to real GDP growth for every industry BEA publishes, annual from 1997 and
quarterly from 2005. If the download fails the last good file is kept.
"""
import io
import re

import common as C

URL = 'https://apps.bea.gov/industry/Release/XLS/GDPxInd/ValueAdded.xlsx'
# sheet code -> field name in the output
TABLES = {'TVA105': 'va', 'TVA110': 'share', 'TVA101': 'growth', 'TVA102': 'contrib'}


def _num(x):
    if x is None or isinstance(x, str):
        try:
            return float(str(x).replace(',', '')) if x not in (None, '') and not str(x).startswith('.') else None
        except ValueError:
            return None
    return float(x)


def _sheet(ws):
    rows = list(ws.iter_rows(values_only=True))
    head = next(i for i, r in enumerate(rows) if r and r[0] == 'Line')
    cols = [(j, str(c)) for j, c in enumerate(rows[head]) if j >= 2 and c is not None]
    periods = [p for _, p in cols]
    published = next((str(r[0]) for r in rows[:head] if r and r[0] and str(r[0]).startswith('Data published')), '')
    out = {}
    for r in rows[head + 1:]:
        if not r or r[0] is None or not str(r[0]).strip().isdigit():
            continue
        line = int(r[0])
        raw = str(r[1] or '')
        name = re.sub(r'\\\d+\\', '', raw).strip()
        spaces = len(raw) - len(raw.lstrip(' '))
        level = 0 if line == 1 else 1 if line >= 98 else 1 + spaces // 2  # 98-99 are the goods/services addenda
        out[line] = {'name': name, 'level': level, 'values': {p: _num(r[j]) if j < len(r) else None for j, p in cols}}
    return periods, out, published


def build(offline):
    old = C.read_json('gdp_industry.json')
    if offline:
        C.log('BEA', 'gdp_industry.json', 'kept' if old else 'FAILED', 'offline')
        return old
    try:
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(C.http_get(URL, timeout=180)), read_only=True, data_only=True)
        res = {'generated': C.now_utc().isoformat(timespec='minutes'),
               'source': 'U.S. Bureau of Economic Analysis, GDP by industry (value added by industry)', 'url': URL}
        for freq, key in (('A', 'annual'), ('Q', 'quarterly')):
            per, rows = None, {}
            for code, field in TABLES.items():
                periods, tab, published = _sheet(wb[f'{code}-{freq}'])
                if field == 'va':
                    per, res['published'] = periods, published.replace('Data published', '').strip()
                for line, row in tab.items():
                    if line == 100:  # ICT-producing addendum: no values in this release
                        continue
                    r = rows.setdefault(line, {'line': line, 'name': row['name'], 'level': row['level']})
                    r[field] = [row['values'].get(p) for p in per] if per else []
            nz = lambda v, d: None if v is None else round(v, d)  # noqa: E731
            for r in rows.values():
                r['va'] = [nz(v, 0) for v in r.get('va', [])]
                for f, d in (('share', 2), ('growth', 1), ('contrib', 2)):
                    r[f] = [nz(v, d) for v in r.get(f, [None] * len(per))]
            res[key] = {'periods': per, 'rows': [rows[k] for k in sorted(rows)]}
        gdp = res['annual']['rows'][0]
        if gdp['name'] != 'Gross domestic product' or not res['quarterly']['periods']:
            raise ValueError('unexpected layout')
        C.log('BEA', 'gdp_industry.json', 'ok', f"{len(res['annual']['rows'])} industries, latest {res['quarterly']['periods'][-1]}")
        return res
    except Exception as e:
        C.log('BEA', 'gdp_industry.json', 'FAILED', f'{type(e).__name__}: {e}' + ('; kept last good file' if old else ''))
        return old
