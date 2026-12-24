"""India, Banking, Household wealth: the money and investments Indian households hold, what they owe, and what they add each quarter.
Writes site/data/in_wealth.json. Run after india.py, which saves the Bulletin tables this reads (scripts/fetch_data.py calls both).

Quarterly figures: Reserve Bank of India, Bulletin tables 52(a) and 52(b). The Bulletin prints four years at a time, so older quarters are kept in
archive/in/wealth.json. The Reserve Bank allows its website's material to be reproduced accurately if it is named as the source.
Homes and land: the statistics ministry's All India Debt and Investment Survey of 2019, from its press note, read once. The ministry has not
published a newer round. Money is in billions of rupees; survey figures are rupees per household."""
import json
import os
import re
import subprocess
import tempfile

import common as C
import india as I

STORE = os.path.join(I.OUT, 'wealth.json')
NOTE = 'https://www.mospi.gov.in/sites/default/files/press_release/press_note-AIDIS-240821.pdf'
MON = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}
STOCK = {'all': r'^Financial Assets', 'dep': r'^\(a\) Bank Deposits', 'otherdep': r'^Other Financial Institutions', 'life': r'^\(c\) Life Insurance', 'cash': r'^\(d\) Currency', 'inv': r'^\(e\) Investments', 'funds': r'^\(i\) Mutual', 'equity': r'^\(ii\) Equity',
         'ppf': r'^\(f\) Public Provident', 'pension': r'^\(g\) Pension', 'small': r'^\(h\) Small Savings', 'debt': r'^Financial Liabilities', 'bank': r'^\(a\) Banking Sector', 'nonbank': r'^\(b\) Other Financial Institutions', 'nbfc': r'^i\. Non-Banking Financial', 'hfc': r'^ii\. Housing Finance'}
FLOW = {'net': r'^Net Financial Assets', 'all': r'^I\. Financial Assets', 'dep': r'^\(a\) Bank Deposits', 'otherdep': r'^\(b\) Non-Bank Deposits', 'life': r'^2\. Life Insurance', 'pension': r'^3\. Provident', 'cash': r'^4\. Currency', 'inv': r'^5\. Investments', 'funds': r'^\(a\) Mutual', 'equity': r'^\(b\) Equity', 'small': r'^6\. Small Savings', 'debt': r'^II\. Financial Liabilities'}


def num(c):
    c = str(c).replace(',', '').replace('−', '-').strip()
    return float(c) if re.fullmatch(r'-?\d+(\.\d+)?', c) else None


def read(rows, want, days, n):
    """{line: {date: value}}. "Per cent of GDP" belongs to the line above it. A line that comes up twice under one side is taken the first time, except
    the two lenders, which are also deposit takers further up the table."""
    out, above, owed = {}, None, False
    for r in rows:
        name, v = r[0].strip(), [num(c) for c in r[1:]]
        owed = owed or bool(re.match(r'^(II\. )?Financial Liabilities', name))
        if len(v) != n:
            continue
        key = next((k for k, p in want.items() if re.match(p, name) and (k not in ('nbfc', 'hfc', 'bank', 'nonbank') or owed) and (k not in ('dep', 'funds', 'equity', 'otherdep') or not owed)), None)
        if name.startswith('Per cent') and above:
            key, above = above + 'gdp', None
        elif key in ('all', 'debt', 'net'):
            above = key
        if key and key not in out:
            out[key] = {d: x for d, x in zip(days, v) if x is not None}
    return out


def merge(into, new):
    for k, s in new.items():
        k_gdp = k.endswith('gdp')
        into.setdefault(k, {}).update({d: v if k_gdp else round(v / 100, 2) for d, v in s.items()})


def bulletin(old):
    with open(os.path.join(I.OUT, 'rbi.json'), encoding='utf-8') as f:
        R = json.load(f)
    for t in R['b52b']['tables']:
        head = next(([c for c in r[1:] if re.match(r'^[A-Z][a-z]{2}-20\d\d$', c)] for r in t if any(re.match(r'^[A-Z][a-z]{2}-20\d\d$', c) for c in r)), None)
        if head:
            merge(old['stock'], read(t, STOCK, [f'{c[4:]}-{MON[c[:3]]:02d}-01' for c in head], len(head)))
    for t in R['b52a']['tables']:
        y = next((int(c[:4]) for r in t for c in r[1:] if re.match(r'^20\d\d-\d\d$', c)), None)
        if y:
            got = read(t, FLOW, [f'{y}-06-01', f'{y}-09-01', f'{y}-12-01', f'{y + 1}-03-01', f'{y}-{str(y + 1)[2:]}'], 5)
            merge(old['flow'], {k: {a: v for a, v in s.items() if len(a) == 10} for k, s in got.items()})
            merge(old['year'], {k: {a: v for a, v in s.items() if len(a) == 7} for k, s in got.items()})
    return old


def survey():
    with tempfile.NamedTemporaryFile(suffix='.pdf') as f:
        f.write(C.http_get(NOTE, headers=I.PLAIN, timeout=60))
        f.flush()
        t = re.sub(r'\s+', ' ', subprocess.run(['pdftotext', '-layout', f.name, '-'], capture_output=True, timeout=40).stdout.decode('utf-8', 'replace'))
    one = lambda p: re.search(p, t, re.I)  # noqa: E731
    rs = lambda s: float(s.replace(',', ''))  # noqa: E731
    a = {k: rs(one(rf'Average value of asset per household was Rs\. ([\d,]+) in {n} India')[1]) for k, n in (('rural', 'Rural'), ('urban', 'Urban'))}
    f = one(r'physical asset per household was Rs\. ([\d,]+) and average value for financial asset was Rs\. ([\d,]+) in Rural'), one(r'physical asset per household was Rs\. ([\d,]+) and Average value of financial asset per household was Rs\. ([\d,]+) in Urban')
    s = one(r'land having (\d+)% share and buildings (\d+)% share followed by deposits \((\d+)%\) and other assets \((\d+)%\)'), one(r'around (\d+)% in Urban India followed by building \((\d+) ?%\), deposits \((\d+)%\) and other assets \((\d+)%\)')
    d = one(r'Average amount of debt was Rs\. ([\d,]+) among rural households'), one(r'Average amount of debt was Rs\. ([\d,]+) among urban households')
    i = one(r'Indebtedness was about (\d+)% in Rural India .{0,90}compared to ([\d.]+)% in Urban')
    out = {k: {'assets': a[k], 'physical': rs(f[n][1]), 'financial': rs(f[n][2]), 'debt': rs(d[n][1]), 'indebted': float(i[n + 1]), **dict(zip(('land', 'buildings', 'deposits', 'other'), map(int, s[n].groups())))} for n, k in enumerate(('rural', 'urban'))}
    for k, x in out.items():
        if abs(x['physical'] + x['financial'] - x['assets']) > 2 or x['land'] + x['buildings'] + x['deposits'] + x['other'] != 100:
            raise ValueError(f'the survey note does not add up for {k}')
    return {'date': '2018-06-30', 'url': NOTE, **out}


def build(offline=False):
    old = {'stock': {}, 'flow': {}, 'year': {}, 'survey': None}
    if os.path.exists(STORE):
        with open(STORE, encoding='utf-8') as f:
            old = json.load(f)
    bulletin(old)
    if not old['survey'] and not offline:
        try:
            old['survey'] = survey()
        except Exception as e:
            C.log('India', 'household asset survey', 'FAILED', f'{type(e).__name__}: {str(e)[:120]}')
    for part in ('stock', 'flow', 'year'):
        old[part] = {k: dict(sorted(s.items())) for k, s in old[part].items()}
    with open(STORE, 'w', encoding='utf-8') as f:
        json.dump(old, f, separators=(',', ':'))
    C.write_json('in_wealth.json', {'generated': C.now_utc().isoformat(timespec='minutes'), **old})
    C.log('India', 'household wealth', 'ok' if old['survey'] else 'partial', f"{len(old['stock']['all'])} quarters to {max(old['stock']['all'])}")


if __name__ == '__main__':
    build()
