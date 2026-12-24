"""The neutral rate (r*) page: every central bank's own estimate, set beside its policy rate and inflation.

Writes site/data/rstar.json from
  rstar_estimates.json  the estimates, read by hand in each bank's own publication, with date and link
  rstar_rba.json        two histories from the Reserve Bank of Australia (its suite of models, read from its chart file,
                        and one method applied to seven economies, from the data file of its speech of 25 November 2026)
  FRED                  the Fed's longer-run funds rate, renewed at every projections round
  New York Fed          the Holston-Laubach-Williams and Laubach-Williams models, renewed every quarter
  BIS                   policy rates by month and consumer price inflation; the ECB for the deposit rate
Calculated here: real policy rate = policy rate - inflation over 12 months; r* = neutral policy rate - inflation target
where a bank publishes only the policy rate; and the stance, which compares the two.
"""
import csv
import datetime as dt
import io
import json
import os

import common as C
from worldrates import POLICY, _get

HERE = os.path.dirname(os.path.abspath(__file__))
NYF = 'https://www.newyorkfed.org/medialibrary/media/research/economists/williams/data/'
START = '2000-01'
BAND = 0.5  # a bank that names one figure counts as neutral within half a point of it (this site's rule)


def _json(name):
    with open(os.path.join(HERE, name), encoding='utf-8') as f:
        return json.load(f)


def models():
    """r* each quarter from the New York Fed's two published models"""
    import openpyxl
    out = {}
    for f, sheet, cols in (('Holston_Laubach_Williams_current_estimates.xlsx', 'HLW Estimates', None), ('Laubach_Williams_current_estimates.xlsx', 'data', None)):
        ws = openpyxl.load_workbook(io.BytesIO(C.http_get(NYF + f, timeout=90)), data_only=True, read_only=True)[sheet]
        rows = list(ws.iter_rows(values_only=True))
        k = next(i for i, r in enumerate(rows) if r and r[0] == 'Date')
        if sheet == 'data':
            top = next(i for i, v in enumerate(rows[k - 1]) if v and str(v).startswith('One-Sided'))
            cols = {'US_LW': top}
            assert rows[k][top] == 'rstar'
        else:
            top = next(i for i, v in enumerate(rows[k - 1]) if v and str(v).startswith('Natural Rate'))
            cols = {a: top + j for j, a in enumerate(('US', 'CA', 'XM'))}
            assert [str(rows[k][top + j]).strip() for j in range(3)] == ['US', 'Canada', 'Euro Area']
        for a, c in cols.items():
            out[a] = [[r[0].strftime('%Y-%m-%d'), round(float(r[c]), 3)] for r in rows[k + 1:] if hasattr(r[0], 'strftime') and isinstance(r[c], (int, float))]
    return out


def fed():
    """The longer-run funds rate in the Fed's projections: median and central tendency"""
    import fetch_data
    g = {k: fetch_data.fred_download(f'FEDTAR{k}', '2012-01-01') for k in ('MDLR', 'CTLLR', 'CTHLR')}
    out = []
    for d, v in sorted(g['MDLR'].items()):
        if v is None:
            continue
        e = {'d': d.isoformat(), 'mid': v, 'basis': 'nominal', 'src': f'Summary of Economic Projections, {d:%B %Y}', 'url': f'https://www.federalreserve.gov/monetarypolicy/fomcprojtabl{d:%Y%m%d}.htm'}
        lo, hi = g['CTLLR'].get(d), g['CTHLR'].get(d)
        if lo is not None and hi is not None:
            e.update(lo=lo, hi=hi)
        out.append(e)
    return out


def rates():
    """Policy rate at each month end, and consumer price inflation over 12 months"""
    areas = [a for a in POLICY if a != 'XM']
    pol = {c['REF_AREA']: {d: v for d, v in s.items() if START <= d} for c, s in C.bis_bulk('WS_CBPOL', FREQ='M', REF_AREA=areas)}
    ecb = {}
    for r in csv.DictReader(io.StringIO(_get(f'https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?format=csvdata&startPeriod={START}-01'))):
        if r['OBS_VALUE']:
            ecb[r['TIME_PERIOD'][:7]] = float(r['OBS_VALUE'])  # days come in order, so the last of the month stays
    pol['XM'] = ecb
    cpi = {c['REF_AREA']: {d: v for d, v in s.items() if START <= d} for c, s in C.bis_bulk('WS_LONG_CPI', FREQ='M', UNIT_MEASURE='771', REF_AREA=list(POLICY))}
    return pol, cpi


def real(e, target):
    """An estimate as r*: taken as published, or the neutral policy rate less the inflation target"""
    off = target if e['basis'] == 'nominal' else 0
    return {k: round(e[k] - off, 2) for k in ('lo', 'hi', 'mid') if e.get(k) is not None}


def stance(rate, r):
    """Where a rate stands against a range, or against one figure give or take BAND: -1 below, 0 inside, 1 above; and the distance to the edge"""
    lo, hi = (r['lo'], r['hi']) if 'lo' in r else (r['mid'] - BAND, r['mid'] + BAND)
    rate, lo, hi = round(rate, 2), round(lo, 2), round(hi, 2)
    return (1, round(rate - hi, 2)) if rate > hi else (-1, round(rate - lo, 2)) if rate < lo else (0, 0)


def build(offline=False):
    prev = C.read_json('rstar.json') or {}
    E, rba, W = _json('rstar_estimates.json'), _json('rstar_rba.json'), C.read_json('worldrates.json')
    got = {'fed': prev.get('fed'), 'models': prev.get('models'), 'raw': None}
    if not offline:
        for k, fn in (('fed', fed), ('models', models), ('raw', rates)):
            try:
                got[k] = fn()
                C.log('Neutral rate', k, 'ok')
            except Exception as e:
                C.log('Neutral rate', k, 'FAILED', f'{type(e).__name__}: {e}; last figures kept')
    if got['raw']:
        def own(f):
            return {d[:7]: v for d, v in (((C.read_json(f) or {}).get('series') or {}).get('CPIY') or []) if v is not None and d[:7] >= START}
        cpi = got['raw'][1]
        cpi['GB'] = {**cpi.get('GB', {}), **own('uk.json')}  # the ONS's published rate, as on the UK pages; the BIS works its own out from a later index and can differ by 0.1
        if cpi.get('IN'):  # the site's copy of India's index from MoSPI can be a month ahead of the BIS file
            top = max(cpi['IN'])
            cpi['IN'] = {**cpi['IN'], **{d: v for d, v in own('in.json').items() if d > top}}
    if not (got['fed'] and got['models'] and (got['raw'] or prev.get('banks'))):
        return None
    out = {}
    for a, (name, bank, rate) in POLICY.items():
        b = dict(E['banks'][a])
        t = b['target']
        if a == 'US':
            b['est'] = got['fed']
        b['est'] = [{**e, 'r': real(e, t)} for e in b['est']]
        old = (prev.get('banks') or {}).get(a, {})
        if got['raw']:
            pol, cpi = dict(got['raw'][0].get(a, {})), got['raw'][1].get(a, {})
            for d in cpi:  # the BIS file can stop earlier than inflation: then use the rate in force at that month's end
                if d > max(pol):
                    pol[d] = [v for x, v in W['policy'][a]['steps'] if x[:7] <= d][-1]
            b['cpi'] = [[f'{d}-01', round(v, 2)] for d, v in sorted(cpi.items())]
            b['real'] = [[f'{d}-01', round(pol[d] - cpi[d], 2)] for d in sorted(cpi) if d in pol]
        else:
            b['cpi'], b['real'] = old.get('cpi', []), old.get('real', [])
        p = W['policy'][a]
        infl = b['cpi'][-1]
        b.update(name=name, bank=bank, rate=rate, policy=p['steps'][-1][1], policyFrom=p['steps'][-1][0], infl=infl[1], inflAt=infl[0], realNow=round(p['steps'][-1][1] - infl[1], 2))
        if b['est']:
            r = b['est'][-1]['r']
            b['now'], b['gap'] = stance(b['realNow'], r)
            if t is not None:  # the second test: the policy rate against r* plus the target, so temporary inflation drops out
                n = dict(zip(('lo', 'hi'), b['est'][-1]['nom'])) if 'nom' in b['est'][-1] else {k: round(v + t, 2) for k, v in r.items()}  # the bank's own nominal range where it gives one
                b['nominal'] = n
                b['atTarget'], b['gapTarget'] = stance(b['policy'], n)
        out[a] = b
    return {'generated': C.now_utc().isoformat(timespec='minutes'), 'read': E['read'], 'band': BAND, 'banks': out, 'fed': got['fed'], 'models': got['models'], 'rba': rba}


if __name__ == '__main__':
    d = build()
    C.write_json('rstar.json', d)
    for a, b in d['banks'].items():
        print(a, b['policy'], b['infl'], b['inflAt'], 'real', b['realNow'], b['est'][-1]['r'] if b['est'] else None, b.get('now'), b.get('gap'), '|', b.get('nominal'), b.get('atTarget'), b.get('gapTarget'), len(b['real']))
