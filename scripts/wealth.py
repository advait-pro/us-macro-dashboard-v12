"""Household wealth against later prices, and household debt against assets (Stories: Global markets, Banking).

Inputs: household assets and debts (Federal Reserve Z.1, already in households.json), US share prices (OECD
via FRED, quarterly average since 1957), consumer prices (BLS via FRED) and real home prices (BIS via FRED,
since 1970). Real share prices are share prices over consumer prices. Everything below is calculated here.
"""
import subprime as S

FRED = {   # id: (title, units, source); fetched from 1957, which the site's other series are not
    'SPASTT01USQ661N': ('US share prices, OECD index', 'index', 'OECD via FRED'),
    'CPIAUCNS': ('Consumer price index, not seasonally adjusted', 'index', 'BLS via FRED'),
    'QUSR628BIS': ('Real home prices, US', 'index', 'BIS via FRED'),
}
START = '1957-01-01'
LAG = 40   # ten years


def quarterly(ser):
    by = {}
    for d, v in ser.items():
        if v is not None:
            by.setdefault(S.start(d.isoformat()), []).append(v)
    return {q: sum(v) / len(v) for q, v in by.items()}


def fall(p, top_from, top_to):
    """largest fall in p from its high between two quarters, before that high is regained: (% fall, low quarter)"""
    top = max((q for q in p if top_from <= q <= top_to), key=p.get)
    low = top
    for q in sorted(p):
        if q > top:
            if p[q] >= p[top]:
                break
            if p[q] < p[low]:
                low = q
    return (p[low] / p[top] - 1) * 100, low


def build(hh, F):
    """hh: households.json; F: {id: {date: value}}. Returns ({id: (points, meta)}, stats) or ({}, {})."""
    if not hh or not all(F.get(k) for k in FRED):
        return {}, {}
    q = [S.start(d) for d in hh['quarters']]
    col = lambda a: {k: v for k, v in zip(q, a) if v is not None}
    ta, tl, fin, eq = (col(hh[k]) for k in ('total_assets', 'total_liabs', 'fin', 'equity_all'))
    nw, nwi = col(hh['networth']), col(hh['nw_dpi'])
    home = col(next(a for a in hh['assets'] if a['key'] == 'realestate')['values'])
    div = lambda a, b: {k: a[k] / b[k] * 100 for k in a if b.get(k)}
    eqs, res, lev = div(eq, fin), div(home, ta), div(tl, ta)
    dti = {k: tl[k] / nw[k] * nwi[k] for k in tl if nw.get(k) and nwi.get(k)}   # debt as % of disposable income
    px, cpi = quarterly(F['SPASTT01USQ661N']), quarterly(F['CPIAUCNS'])
    base = px['2000-01-01'] / cpi['2000-01-01']
    stocks = {k: px[k] / cpi[k] / base * 100 for k in px if cpi.get(k)}
    raw = quarterly(F['QUSR628BIS'])
    homes = {k: v / raw['2000-01-01'] * 100 for k, v in raw.items()}
    decade = lambda p: {k: ((v / p[S.shift(k, -LAG)]) ** 0.1 - 1) * 100 for k, v in p.items() if S.shift(k, -LAG) in p}
    s10, h10 = decade(stocks), decade(homes)

    def fit(x, y, since='0'):
        k = [d for d in sorted(x) if d >= since and S.shift(d, LAG) in y]
        c, r2 = S.ols([[x[d]] for d in k], [y[S.shift(d, LAG)] for d in k])
        return c, r2 * 100, len(k)
    (_, sb), sr, sn = fit(eqs, s10)
    _, sr90, _ = fit(eqs, s10, '1990')
    (_, hb), hr, hn = fit(res, h10)
    end = max(lev)
    top = max(lev, key=lev.get)
    st = {'WL_S_R2': sr, 'WL_S_SLOPE10': abs(sb) * 10, 'WL_S_N': sn, 'WL_S_R2_90': sr90, 'WL_H_R2': hr, 'WL_H_SLOPE10': abs(hb) * 10, 'WL_H_N': hn,
          'WL_PASS07': next(int(d[:4]) for d in sorted(eqs) if d > '2010' and eqs[d] > max(v for k, v in eqs.items() if '2005' < k < '2009')),
          'WL_PASS00': next(int(d[:4]) for d in sorted(eqs) if d > '2010' and eqs[d] > max(v for k, v in eqs.items() if k < '2003')),
          'WL_FALL_TO_PEAK': (1 - lev[end] / lev[top]) * 100}
    for k, p, a, b in (('S68', stocks, '1968-01', '1969-12'), ('S00', stocks, '2000-01', '2000-12'), ('S07', stocks, '2007-01', '2007-12'),
                       ('H89', homes, '1988-01', '1990-12'), ('H05', homes, '2005-01', '2007-12'), ('H22', homes, '2022-01', '2022-12')):
        f, low = fall(p, a, b)
        st[f'WL_{k}'], st[f'WL_{k}_LOW'] = f, int(low[:4])
    z1, calc = 'Federal Reserve Z.1', 'calculated by this site'
    r = lambda d, n=4: [[k, round(v, n)] for k, v in sorted(d.items())]
    out = {
        'HH_EQ_SHARE': (r(eqs), {'t': 'Stocks as a share of household financial assets, including funds and pensions (calculated)', 'u': '%', 's': z1}),
        'HH_RE_SHARE': (r(res), {'t': 'Real estate as a share of all household assets (calculated)', 'u': '%', 's': z1}),
        'HH_DEBT_ASSETS': (r(lev), {'t': 'Household debt as a share of assets (calculated)', 'u': '%', 's': z1}),
        'HH_DEBT_INCOME': (r(dti), {'t': 'Household debt as a share of a year\'s disposable income (calculated)', 'u': '%', 's': z1}),
        'HH_DEBT': (r(tl, 1), {'t': 'Household debt', 'u': '$bn', 's': z1}),
        'HH_ASSETS': (r(ta, 1), {'t': 'Household assets', 'u': '$bn', 's': z1}),
        'REAL_STOCKS': (r(stocks, 2), {'t': 'US share prices after inflation (Q1 2000 = 100, calculated)', 'u': 'index', 's': 'OECD and BLS via FRED'}),
        'REAL_HOMES': (r(homes, 2), {'t': 'US home prices after inflation (Q1 2000 = 100)', 'u': 'index', 's': 'BIS via FRED'}),
        'STOCKS_10Y': (r(s10), {'t': 'Share prices after inflation, growth a year over the past ten years (calculated)', 'u': '%', 's': 'OECD and BLS via FRED'}),
        'HOMES_10Y': (r(h10), {'t': 'Home prices after inflation, growth a year over the past ten years (calculated)', 'u': '%', 's': 'BIS via FRED'}),
    }
    return out, {k: round(v, 4) for k, v in st.items()}
