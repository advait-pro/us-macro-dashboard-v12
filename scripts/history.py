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
    steo = (og.get('steo') or {}).get('series') or {}   # monthly output by region, history only, no forecasts
    for sid, k, nm, u in (('EIA_GAS_AP', 'gas_AP', 'Natural gas output, Appalachia', 'billion cu ft/d'), ('EIA_GAS_PM', 'gas_PM', 'Natural gas output, Permian', 'billion cu ft/d'),
                          ('EIA_GAS_HA', 'gas_HA', 'Natural gas output, Haynesville', 'billion cu ft/d'), ('EIA_OIL_PM', 'crude_PM', 'Crude oil output, Permian', 'million b/d')):
        p = (steo.get(k) or {}).get('hist') or []
        if p:
            out[sid] = ([[d, round(v, 3)] for d, v in p if v is not None], {'t': nm, 'u': u, 's': 'EIA Short-Term Energy Outlook'})
    if trade.get('lng_total'):
        out['EIA_LNG_EXP'] = ([[d, v] for d, v in trade['lng_total'] if v is not None], {'t': 'US exports of liquefied natural gas', 'u': 'billion cu ft/d', 's': 'EIA'})
    pw = C.read_json('power.json') or {}
    sales = (pw.get('hist') or {}).get('T07.06') or {}
    for sid, k, nm in (('PWR_BIZ', 'ESCCPUS', 'commercial customers, which include most data centers'), ('PWR_HOME', 'ESRCPUS', 'homes'), ('PWR_IND', 'ESICPUS', 'industry')):
        a = sales.get(k) or []
        if len(a) > 12:
            out[sid] = ([[a[i][0][:7] + '-01', round(sum(v for _, v in a[i - 11:i + 1]) / 1000, 1)] for i in range(11, len(a))],
                        {'t': f'US electricity sold to {nm}, 12 months (calculated)', 'u': 'TWh', 's': 'EIA Monthly Energy Review, Table 7.6; 12-month sums calculated here'})
    made = (pw.get('hist') or {}).get('T07.02A') or {}
    for sid, ks, nm in (('PWR_COAL', ('CLETPUS',), 'from coal'), ('PWR_GASGEN', ('NGETPUS',), 'from natural gas'), ('PWR_GREEN', ('WYETPUS', 'SOETPUS'), 'from wind and large solar plants'), ('PWR_ALL', ('ELETPUS',), 'from all sources')):
        p = [dict(made.get(k) or []) for k in ks]
        days = sorted(d for d in p[0] if all(d in q for q in p))
        if len(days) > 12:
            out[sid] = ([[days[i][:7] + '-01', round(sum(q[d] for q in p for d in days[i - 11:i + 1]) / 1000, 1)] for i in range(11, len(days))],
                        {'t': f'US electricity made {nm}, 12 months (calculated)', 'u': 'TWh', 's': 'EIA Monthly Energy Review, Table 7.2a; 12-month sums calculated here'})
    gone, run = [(y, v.get('coal') or 0) for y, v in sorted((pw.get('retired') or {}).items()) if y < str(pw.get('asof', ''))[:4]], 0
    if gone:
        out['PWR_COALOUT'] = ([[f'{y}-01-01', round(v / 1000, 2)] for y, v in gone], {'t': 'US coal power plants closed in the year', 'u': 'GW', 's': 'EIA, Form EIA-860M, by the size on the nameplate; added up here'})
        out['PWR_COALGONE'] = ([[f'{y}-01-01', round((run := run + v) / 1000, 2)] for y, v in gone], {'t': f'US coal power plants closed since {gone[0][0]}, running total', 'u': 'GW', 's': 'EIA, Form EIA-860M, by the size on the nameplate; added up here'})
    for sid, fs, nm in (('PWR_PJM_GAS', ('gas',), 'gas'), ('PWR_PJM_SUN', ('solar', 'wind'), 'solar and wind'), ('PWR_PJM_BATT', ('storage',), 'batteries and other storage'),
                        ('PWR_PJM_REST', ('coal', 'nuclear', 'hydro', 'oil', 'other'), 'other fuels')):
        p = pw.get('planned_pjm') or {}
        if p:
            out[sid] = ([[f'{y}-01-01', round(sum(p[y][f] for f in fs) / 1000, 2)] for y in sorted(p) if y <= '2031'],
                        {'t': f'Planned power plants in the PJM region by opening year: {nm}', 'u': 'GW', 's': 'EIA, Form EIA-860M; added up here'})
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
    planned = (C.read_json('power.json') or {}).get('planned_pjm') or {}
    # series and regression results worked out for the case studies; if one fails, its last results stay
    out['stats'] = dict(prev.get('stats') or {})
    if planned:   # GW due to open in the PJM region by the end of 2029
        soon = [v for y, v in planned.items() if y <= '2029']
        out['stats']['PJM_GAS_2029'] = round(sum(v['gas'] for v in soon) / 1000, 1)
        out['stats']['PJM_ALL_2029'] = round(sum(sum(v.values()) for v in soon) / 1000, 1)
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
