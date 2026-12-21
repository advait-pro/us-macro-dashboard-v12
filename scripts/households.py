"""Household wealth: what American households (and nonprofits) own and owe, every quarter since 1952.

Source: Federal Reserve Z.1 Financial Accounts of the United States, table B.101 (Balance Sheet of Households
and Nonprofit Organizations), read through FRED, which republishes every Z.1 series as BOGZ1<code>Q. Values
are end-of-quarter amounts in $ millions; FRED dates each quarter by its first day.

The asset mix uses the B.101 lines a saver would recognise. 'Other' is total assets minus the named lines
(loans made by households, miscellaneous assets, hedge and private debt fund shares, and nonprofits' own
equipment and software), so the shares add up to 100%. Shares and the residual are calculated here.
"""
import datetime as dt

import common as C

START = '1952-01-01'
FRED = lambda code: f'BOGZ1{code}Q'  # noqa: E731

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


def build(offline, fetch):
    codes = [c for _, c, *_ in ASSETS] + [c for _, c, _ in LIABS] + list(TOTALS.values())
    data = fetch([FRED(c) for c in codes], offline, kind='Z.1', start=START)
    ser = {c: {_q(d): v for d, v in (data.get(FRED(c)) or {}).items() if v is not None} for c in codes}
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
        'source': 'Federal Reserve Z.1 Financial Accounts, table B.101 (households and nonprofit organizations), via FRED',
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
