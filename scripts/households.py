"""Household wealth: what American households (and nonprofits) own and owe, every quarter since 1952.

Source: Federal Reserve Z.1 Financial Accounts of the United States, table B.101 (Balance Sheet of Households
and Nonprofit Organizations). FRED does not carry these lines, so they are read from the Fed's Data Download
Program package when a new quarter is due and kept in archive/series (files named BOGZ1<code>Q.csv). Values
are end-of-quarter amounts in $ millions, dated by the first day of the quarter.

The asset mix uses the B.101 lines a saver would recognise. 'Other' is total assets minus the named lines
(loans made by households, miscellaneous assets, hedge and private debt fund shares, and nonprofits' own
equipment and software), so the shares add up to 100%. Shares and the residual are calculated here.
"""
import datetime as dt

import common as C

START = '1952-01-01'
FRED = lambda code: f'BOGZ1{code}Q'  # noqa: E731  archive file name (FRED-style), though the data come from the Fed directly

# key, Z.1 code, name, group
ASSETS = [
    ('realestate', 'LM155035005', 'Real estate', 'Real assets'),
    ('durables', 'LM155111005', 'Cars, furniture and other durables', 'Real assets'),
    ('deposits', 'FL154000005', 'Cash and bank deposits', 'Cash and safe assets'),
    ('mmf', 'FL153034005', 'Money market funds', 'Cash and safe assets'),
    ('bonds', 'LM154022005', 'Bonds and other debt securities', 'Cash and safe assets'),
    ('stocks', 'LM153064105', 'Stocks held directly', 'Market investments'),
    ('funds', 'LM153064205', 'Mutual funds', 'Market investments'),
    ('business', 'LM152090205', 'Private business equity', 'Market investments'),
    ('pensions', 'FL153050005', 'Pensions and retirement plans', 'Retirement and insurance'),
    ('life', 'FL153040005', 'Life insurance', 'Retirement and insurance'),
]
LIABS = [
    ('mortgages', 'FL153165105', 'Home mortgages'),
    ('consumer', 'FL153166000', 'Consumer credit'),
]
TOTALS = {
    'assets': 'FL152000005',        # total assets
    'liabs': 'FL154190005',         # total liabilities
    'networth': 'FL152090005',      # net worth
    'nw_dpi': 'FL152090006',        # net worth as % of disposable personal income
    'fin': 'FL154090005',           # total financial assets
    'equity_all': 'LM153064475',    # corporate equities held directly and indirectly (funds, pensions, insurance)
}


def _q(d):
    """first day of the quarter holding d"""
    return dt.date(d.year, 3 * ((d.month - 1) // 3) + 1, 1)


DDP = 'https://www.federalreserve.gov/datadownload/Output.aspx?rel=Z1&filetype=zip'


def _ddp(codes):
    """Every quarterly value of the given Z.1 series from the Fed's Data Download Program package
    (a zip of one large SDMX XML file, read as a stream). Returns {code: {quarter start: $ millions}}."""
    import io
    import zipfile
    from xml.etree.ElementTree import iterparse
    want = {f'{c}.Q': c for c in codes}
    out = {c: {} for c in codes}
    z = zipfile.ZipFile(io.BytesIO(C.http_get(DDP, timeout=300)))
    name = next(n for n in z.namelist() if n.lower().endswith('_data.xml'))
    with z.open(name) as f:
        for _, el in iterparse(f, events=('end',)):
            if el.tag.endswith('}Series'):
                c = want.get(el.get('SERIES_NAME'))
                if c:
                    for o in el:
                        if o.tag.endswith('Obs') and o.get('OBS_VALUE') not in (None, '', 'ND', 'NA'):
                            d = dt.date.fromisoformat(o.get('TIME_PERIOD'))
                            out[c][_q(d)] = float(o.get('OBS_VALUE'))
                el.clear()
    return out


def build(offline, fetch=None):
    """fetch is unused (kept for the caller's signature): FRED does not carry these B.101 lines, so the
    archive is refreshed from the Fed's own download when a newer quarter should have been published."""
    codes = [c for _, c, *_ in ASSETS] + [c for _, c, _ in LIABS] + list(TOTALS.values())
    ser = {c: {_q(d): v for d, v in C.read_series(FRED(c)).items() if v is not None} for c in codes}
    have = max(ser[TOTALS['assets']], default=None)
    today = C.now_utc().date()
    # Z.1 comes out about ten weeks after a quarter ends: expect the latest quarter that ended 80+ days ago
    ends = [dt.date(today.year - k, m, 1) for k in (0, 1) for m in (10, 7, 4, 1)]
    expect = next(q for q in sorted(ends, reverse=True) if (dt.date(q.year + (q.month == 10), (q.month + 2) % 12 + 1, 1) - dt.timedelta(days=1)) <= today - dt.timedelta(days=80))
    if not offline and (have is None or have < expect):
        try:
            new = _ddp(codes)
            for c in codes:
                if new[c]:
                    C.merge_series(FRED(c), new[c])
            got = max(new[TOTALS['assets']], default=None)
            C.log('Z.1', 'Fed data download', 'ok' if got and got >= expect else 'stale', f'latest {got}, expected {expect}')
            ser = {c: {_q(d): v for d, v in C.read_series(FRED(c)).items() if v is not None} for c in codes}
        except Exception as e:
            C.log('Z.1', 'Fed data download', 'FAILED', f'{type(e).__name__}: {e}; using archive to {have}')
    if not ser[TOTALS['assets']]:
        C.log('Z.1', 'households.json', 'FAILED', 'no total-assets data')
        return None
    # quarters where every named line and the totals are present
    need = [c for _, c, *_ in ASSETS] + [c for _, c, _ in LIABS] + [TOTALS['assets'], TOTALS['liabs'], TOTALS['networth']]
    qs = sorted(set.intersection(*(set(ser[c]) for c in need)))
    qs = [q for q in qs if q >= dt.date.fromisoformat(START)]
    bn = lambda c, q: C.clean(ser[c][q] / 1e3, 1)  # noqa: E731  $ millions -> $ billions
    assets = []
    for key, code, name, group in ASSETS:
        assets.append({'key': key, 'name': name, 'group': group, 'code': code, 'values': [bn(code, q) for q in qs]})
    other = [C.clean((ser[TOTALS['assets']][q] - sum(ser[c][q] for _, c, *_ in ASSETS)) / 1e3, 1) for q in qs]
    assets.append({'key': 'other', 'name': 'Other assets', 'group': 'Other', 'code': 'calculated', 'values': other})
    liabs = [{'key': k, 'name': n, 'code': c, 'values': [bn(c, q) for q in qs]} for k, c, n in LIABS]
    liabs.append({'key': 'otherdebt', 'name': 'Other debts', 'code': 'calculated',
                  'values': [C.clean((ser[TOTALS['liabs']][q] - sum(ser[c][q] for _, c, _ in LIABS)) / 1e3, 1) for q in qs]})
    opt = lambda c, q, f=1e3: C.clean(ser[c][q] / f, 1) if q in ser[c] else None  # noqa: E731
    saving = C.read_series('PSAVERT')  # personal saving rate, archived by the FRED step
    out = {
        'generated': C.now_utc().isoformat(timespec='minutes'),
        'source': 'Federal Reserve Z.1 Financial Accounts, table B.101 (households and nonprofit organizations); Federal Reserve data download',
        'quarters': [q.isoformat() for q in qs],
        'assets': assets,
        'liabs': liabs,
        'total_assets': [bn(TOTALS['assets'], q) for q in qs],
        'total_liabs': [bn(TOTALS['liabs'], q) for q in qs],
        'networth': [bn(TOTALS['networth'], q) for q in qs],
        'nw_dpi': [opt(TOTALS['nw_dpi'], q, 1) for q in qs],
        'fin': [opt(TOTALS['fin'], q) for q in qs],
        'equity_all': [opt(TOTALS['equity_all'], q) for q in qs],
        'saving_rate': [[d.isoformat(), v] for d, v in sorted(saving.items()) if v is not None and d.year >= 1959],
    }
    C.log('Z.1', 'households.json', 'ok', f'{len(qs)} quarters, latest {qs[-1]}')
    return out
