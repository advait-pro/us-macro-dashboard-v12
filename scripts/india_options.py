"""India: what is paid for share options, by month, from the SEBI Bulletin.
Writes archive/in/options.json, which india_history.py reads. The bulletin may be reproduced if SEBI is named as the source.

Each month's Excel annexure has one table for each exchange, "Trends in Equity Derivatives Segment at BSE" and "at NSE". Both give the premium
(what buyers pay) on calls and puts, on indices and on single shares, in crores of rupees, by month of the current financial year. The eight are
added up here. A later bulletin replaces a month that an earlier one also gives. The files begin with June 2025.

  python3 scripts/india_options.py          read what is new
"""
import datetime as dt
import io
import json
import os
import re
import urllib.parse

import common as C

OUT = os.path.join(C.ARCH, 'in', 'options.json')
LIST = 'https://www.sebi.gov.in/sebiweb/home/HomeAction.do?doListing=yes&sid=4&ssid=80&smid=0'
FILE = r"https://www\.sebi\.gov\.in/sebi_data/commondocs/([a-z]{3})-(20\d\d)/[^'\" ]+\.xlsx"
MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
EXCEL0 = dt.date(1899, 12, 30)


def month(v):
    """'2026-09', from a date, 'Sep 26', 'April 26' or an Excel day number; None for anything else, such as a year's total"""
    if isinstance(v, (dt.datetime, dt.date)):
        return f'{v:%Y-%m}'
    if isinstance(v, (int, float)) and 40000 < v < 60000:
        return f'{EXCEL0 + dt.timedelta(days=int(v)):%Y-%m}'
    m = re.fullmatch(r"\s*([A-Za-z]{3})[a-z]*[\s\-']+(?:20)?(\d\d)\s*", str(v or ''))
    return f'20{m[2]}-{MONTHS.index(m[1].lower()) + 1:02d}' if m and m[1].lower() in MONTHS else None


def year(v):
    """'2025-26' for the printed total of a finished year; None for the year under way, which has a $ after it"""
    m = re.fullmatch(r'\s*(20\d\d-\d\d)\s*', str(v or ''))
    return m and m[1]


def premiums(rows):
    """{month or finished year: premium on all options, ₹ crore} from one exchange's table, finding the columns headed Premium.
    Bulletins up to April 2026 have a fifth one, the total, which the other four must add up to."""
    top = next((i for i, r in enumerate(rows) if sum(str(c or '').strip().lower() == 'premium' for c in r) >= 4), None)
    if top is None:
        return {}
    cols = [j for j, c in enumerate(rows[top]) if str(c or '').strip().lower() == 'premium']
    if len(cols) not in (4, 5):
        return {}
    out = {}
    for r in rows[top + 1:]:
        k = (month(r[0]) or year(r[0])) if r else None
        v = [r[j] if j < len(r) else None for j in cols]
        if k and all(isinstance(x, (int, float)) for x in v):
            if len(v) == 5 and abs(sum(v[:4]) - v[4]) > 0.002 * v[4]:
                raise ValueError(f'{k}: the parts add to {sum(v[:4]):.0f}, the printed total is {v[4]:.0f}')
            out[k] = round(sum(v[:4]), 1)
    return out


def read(data):
    import openpyxl
    book, got = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True), {}
    for sheet in book.worksheets:
        rows = list(sheet.iter_rows(values_only=True, max_row=45))
        head = ' '.join(str(c) for r in rows[:2] for c in r if c)
        m = re.search(r'Trends in Equity Derivatives Segment at (BSE|NSE)', head)
        if m:
            got[m[1]] = premiums(rows)
    if set(got) != {'BSE', 'NSE'} or not all(got.values()):
        raise ValueError(f'tables not found: {({k: len(v) for k, v in got.items()})}')
    return got


def build(offline=False):
    old = json.load(open(OUT)) if os.path.exists(OUT) else {'files': {}}
    if offline:
        return old
    try:
        page = C.http_get(LIST, timeout=40).decode('utf-8', 'replace')
        found, bad = {}, []
        for m in re.finditer(FILE, page):
            y, mo = int(m[2]), MONTHS.index(m[1])
            found.setdefault(y - (mo < 4), {})[m[0]] = (y, mo)  # a bulletin out in May 2026 to April 2027 covers the year that began in April 2026
        for fy, files in sorted(found.items()):
            for url in sorted(files, key=files.get, reverse=True)[:2]:  # each repeats its year so far, so the newest is enough; one more in case it can't be read
                name = urllib.parse.unquote(url.split('commondocs/')[1])
                if name in old['files']:
                    break
                try:
                    old['files'][name] = read(C.http_get(url, tries=2, timeout=60))
                    break
                except Exception as e:
                    bad.append(f'{name}: {type(e).__name__} {str(e)[:60]}')
        month_total, year_total = {}, {}
        for name in sorted(old['files'], key=lambda n: (n[4:8], MONTHS.index(n[:3]))):
            got = old['files'][name]
            for k in set(got['BSE']) & set(got['NSE']):
                (month_total if int(k[5:]) <= 12 and f'{int(k[2:4]) + 1:02d}' != k[5:] else year_total)[k] = [got['NSE'][k], got['BSE'][k]]
        old['months'], old['years'] = dict(sorted(month_total.items())), dict(sorted(year_total.items()))
        old['bad'] = bad
        with open(OUT, 'w', encoding='utf-8') as f:
            json.dump(old, f, ensure_ascii=False, separators=(',', ':'))
        C.log('India', 'share options', 'ok' if old['months'] else 'FAILED', f"{len(old['months'])} months to {max(old['months'], default='none')}" + (f'; not read: {len(bad)}' if bad else ''))
    except Exception as e:
        C.log('India', 'share options', 'FAILED', f'{type(e).__name__}: {str(e)[:120]}; last file kept')
    return old


if __name__ == '__main__':
    d = build()
    print(json.dumps(d.get('months')), *d.get('bad', []), sep='\n')
