"""Long history for the Stories pages: monthly values since 1990 for every FRED series the site uses,
plus a few long-run series the stories need (effective fed funds rate, NBER recession months, Moody's Baa
spread, the 10y-2y spread) and the S&P 500's monthly close (Yahoo Finance).

Daily and weekly series become monthly averages; monthly series stay as they are; quarterly series keep
their quarterly dates. The main pages keep their own ten-year daily files; only the Stories pages load this.
"""
import datetime as dt
import statistics
import urllib.parse

import common as C
import subprime
import wealth

START = dt.date(1990, 1, 1)
# extra FRED series used only by stories: id -> (title, units, source)
EXTRA = {
    'FEDFUNDS': ('Effective federal funds rate, monthly', '%', 'Federal Reserve'),
    'USREC': ('NBER recession months (1 = recession)', 'flag', 'NBER via FRED'),
    'BAA10Y': ("Moody's Baa corporate yield minus 10-year Treasury", 'pts', "Moody's via FRED"),
    'T10Y2Y': ('10-year minus 2-year Treasury yield', 'pts', 'Federal Reserve Bank of St. Louis'),
}


def monthly(ser):
    """ser: {date: value}. Returns [[YYYY-MM-DD, v]] from START, monthly (or quarterly if the source is)."""
    pts = sorted((d, v) for d, v in ser.items() if v is not None and d >= START)
    if len(pts) < 3:
        return []
    gap = statistics.median((b[0] - a[0]).days for a, b in zip(pts, pts[1:]))
    if gap >= 28:   # monthly or quarterly already
        return [[d.isoformat(), C.clean(v, 4)] for d, v in pts]
    by = {}
    for d, v in pts:
        by.setdefault(d.replace(day=1), []).append(v)
    return [[m.isoformat(), C.clean(sum(vs) / len(vs), 4)] for m, vs in sorted(by.items())]


def local_extras(states):
    """Series the site already downloads elsewhere: EIA monthly oil and gas from the last oilgas.json, and
    each state's share of the sum of state GDPs (BEA via FRED, calculated here) from the archive."""
    out = {}
    og = C.read_json('oilgas.json') or {}
    prod, trade = og.get('prod') or {}, og.get('trade') or {}
    for sid, pts, meta in [
        ('EIA_CRUDE_PROD', (prod.get('crude') or {}).get('US'), ('US crude oil production', 'thousand b/d', 'EIA')),
        ('EIA_GAS_PROD', (prod.get('gas') or {}).get('US'), ('US marketed natural gas production', 'billion cu ft/d', 'EIA')),
        ('EIA_CRUDE_IMP', trade.get('crude_imp'), ('US crude oil imports', 'thousand b/d', 'EIA')),
        ('EIA_CRUDE_EXP', trade.get('crude_exp'), ('US crude oil exports', 'thousand b/d', 'EIA')),
    ]:
        if pts:
            out[sid] = ([[d, v] for d, v in pts if d >= START.isoformat() and v is not None], {'t': meta[0], 'u': meta[1], 's': meta[2]})
    gsp = {st: C.read_series(f'{st}NGSP') for st in states}
    years = sorted({d for ser in gsp.values() for d, v in ser.items() if v is not None})
    tot = {d: sum(ser.get(d) or 0 for ser in gsp.values()) for d in years if all(ser.get(d) is not None for ser in gsp.values())}
    for st, name in states.items():
        pts = [[d.isoformat(), round(gsp[st][d] / tot[d] * 100, 3)] for d in sorted(tot)]
        if pts:
            out[f'{st}_GDP_SHARE'] = (pts, {'t': f'{name}: share of US GDP (calculated)', 'u': '%', 's': 'BEA via FRED; share calculated as the state over the sum of all states and DC'})
    return out


def spx_monthly():
    # range=max returns quarterly bars; an explicit window keeps them monthly
    p1 = int(dt.datetime(START.year, START.month, 1, tzinfo=dt.timezone.utc).timestamp())
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?period1={p1}&period2={int(C.now_utc().timestamp())}&interval=1mo'
    r = C.get_json(url, tries=3, timeout=40)['chart']['result'][0]
    out = []
    for t, c in zip(r.get('timestamp') or [], r['indicators']['quote'][0]['close']):
        if c is None:
            continue
        d = dt.datetime.fromtimestamp(t, dt.timezone.utc).date().replace(day=1)
        if d >= START:
            if out and out[-1][0] == d.isoformat():
                out[-1][1] = round(c, 2)
            else:
                out.append([d.isoformat(), round(c, 2)])
    return out


def build(F, catalogue, offline, fetch, states=None):
    """F: {id: {date: value}} already downloaded; catalogue: FRED dict; fetch: update_fred_ids."""
    extra = fetch(list(EXTRA), offline, kind='FRED') if EXTRA else {}
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'series': {}, 'meta': {}}
    for sid, meta in list(catalogue.items()) + list(EXTRA.items()):
        ser = F.get(sid) if sid in F else extra.get(sid)
        pts = monthly(ser or {})
        if pts:
            out['series'][sid] = pts
            out['meta'][sid] = {'t': meta[0], 'u': meta[1], 's': meta[2]}
    for sid, (pts, meta) in local_extras(states or {}).items():
        if pts:
            out['series'][sid] = pts
            out['meta'][sid] = meta
    prev = C.read_json('history.json') or {}
    # series and regression results worked out for the case studies; if one fails, its last results stay
    out['stats'] = dict(prev.get('stats') or {})
    long = fetch(list(wealth.FRED), offline, kind='FRED', start=wealth.START)
    for name, make in (('Low scores and late mortgages', lambda: subprime.build(C.read_json('banking.json'))),
                       ('Household wealth, prices and debt', lambda: wealth.build(C.read_json('households.json'), long))):
        try:
            got, stats = make()
            if not got:
                raise ValueError('inputs missing')
            for sid, (pts, meta) in got.items():
                out['series'][sid], out['meta'][sid] = pts, meta
            out['stats'].update(stats)
            C.log('History', name, 'ok', f'{len(got)} series')
        except Exception as e:
            C.log('History', name, 'FAILED', f'{type(e).__name__}: {e}; last results kept')
    for sid in ('MTG_SUB620', 'MTG_NEW90', 'MTG_FIT', 'MTG_FIT09', 'HH_EQ_SHARE', 'HH_RE_SHARE', 'HH_DEBT_ASSETS', 'HH_DEBT_INCOME',
                'HH_DEBT', 'HH_ASSETS', 'REAL_STOCKS', 'REAL_HOMES', 'STOCKS_10Y', 'HOMES_10Y'):
        if sid not in out['series'] and sid in (prev.get('series') or {}):
            out['series'][sid], out['meta'][sid] = prev['series'][sid], prev['meta'][sid]
    try:
        if offline:
            raise RuntimeError('offline')
        out['series']['SPX'] = spx_monthly()
        C.log('History', 'S&P 500 monthly', 'ok', f"{len(out['series']['SPX'])} months")
    except Exception as e:
        if 'SPX' in (prev.get('series') or {}):
            out['series']['SPX'] = prev['series']['SPX']
        C.log('History', 'S&P 500 monthly', 'FAILED' if not offline else 'skipped', str(e))
    out['meta']['SPX'] = {'t': 'S&P 500, monthly close', 'u': 'index', 's': 'S&P Dow Jones Indices via Yahoo Finance'}
    C.log('History', 'history.json', 'ok', f"{len(out['series'])} series")
    return out
