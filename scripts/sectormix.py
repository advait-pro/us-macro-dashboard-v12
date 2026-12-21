"""Sector mix of US-listed companies from SEC filings (XBRL frames), annual since 2015.

For each calendar year the universe is every company that reported a public float (market value of
shares held by non-affiliates) on its 10-K cover, so firms that later delisted still count. Revenue and
net income are each company's reported annual figures (SEC frames align fiscal years to the nearest
calendar year). Sectors are grouped from SEC SIC codes into eleven groups that approximate GICS.

Writes site/data/sector_mix.json. SIC codes are cached in archive/sec_sic.json, so after the first run
only new companies are looked up.
"""
import datetime as dt
import json
import os
import time

import common as C

UA = 'us-macro-dashboard research bot admin@example.org'
FIRST = 2015
TOP = 8
FRAME = 'https://data.sec.gov/api/xbrl/frames/{tax}/{tag}/USD/{period}.json'
REV_TAGS = ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax',
            'SalesRevenueNet', 'SalesRevenueGoodsNet', 'RevenuesNetOfInterestExpense']
BANK_REV = ['InterestAndDividendIncomeOperating', 'NoninterestIncome']  # revenue for lenders that report no total
NI_TAGS = ['NetIncomeLoss', 'ProfitLoss']
LOOKUP_SECONDS = int(os.environ.get('SEC_SIC_SECONDS', '600'))
SIC_CACHE = os.path.join(C.ROOT, 'archive', 'sec_sic.json')
# sanity caps: values above these are filing errors (wrong scale), not real companies
CAP = {'rev': 1.5e12, 'ni': 6e11, 'float': 1.2e13}

SECTORS = ['Information technology', 'Financials', 'Health care', 'Consumer discretionary', 'Communication services',
           'Industrials', 'Consumer staples', 'Energy', 'Real estate', 'Materials', 'Utilities', 'Unclassified']


# Real companies whose market value is a very large multiple of sales (checked by hand, not filing errors)
REAL_HIGH_MULTIPLE = {1050446}  # Strategy (MicroStrategy): valued on its bitcoin

# Large companies whose SIC code puts them in a different sector from the one investors use (GICS).
OVERRIDE = {
    'Financials': [1403161, 1141391, 1633917, 798354, 1136893, 1123360, 1512673, 64040, 1059556, 1408198],
    'Communication services': [1652044, 1288776, 1326801, 1065280, 1744489, 1001039, 1418091, 1506293, 1564408, 712515, 718877, 891103, 1011006],
    'Consumer discretionary': [320187, 1075531, 1559720, 1065088, 1099590, 884887, 1792789],
    'Information technology': [1467373, 24741, 1050446],
    'Health care': [313616, 97745, 64803, 1532063, 1110803],
    'Industrials': [4281, 40545, 1996810, 936468, 1133421, 75362, 723254, 815556, 66740, 32604, 8670],
    'Consumer staples': [55785],
    'Materials': [89800, 31462, 1755672],
    'Energy': [3570],
}
# Public floats that are clearly wrong and cannot be rescaled (far above any price the shares traded at)
BAD_FLOAT = {(1333141, 2015), (1575434, 2019), (1783328, 2022), (1398702, 2015)}
# Public float as printed on the 10-K cover page, where the filing's data tag is zero or carries the wrong date
READ_BY_HAND = {
    (1652044, 2015): 311.0e9,  # Alphabet, 0001652044-16-000012 (tagged zero)
    (2488, 2024): 261.4e9,     # AMD, 0000002488-25-000012
    (2488, 2025): 232.3e9,     # AMD, 0000002488-26-000018 (tagged June 2024)
    (80424, 2017): 231e9,      # Procter & Gamble, 0000080424-18-000055
    (80424, 2018): 226e9,      # Procter & Gamble, 0000080424-19-000050 (tagged December 2017)
    (922224, 2023): 19.50e9,   # PPL, 0000922224-24-000008 (later 10-Ks repeat the June 2023 date)
    (922224, 2024): 20.40e9,   # PPL, 0000922224-25-000009 (tagged June 2023)
    (922224, 2025): 25.06e9,   # PPL, 0000922224-26-000008 (tagged June 2023)
    (935703, 2024): 20.18e9,   # Dollar Tree, 0000935703-25-000015 (the next 10-K repeats the August 2024 date)
    (935703, 2025): 21.90e9,   # Dollar Tree, 0000935703-26-000025 (tagged August 2024)
    (63754, 2025): 19.50e9,    # McCormick, 0000063754-26-000037, voting plus non-voting shares (not in SEC's data)
    (21076, 2025): 12.2e9,     # Clorox, 0000021076-26-000034 (not in SEC's data)
    (1755672, 2024): 37.4e9,   # Corteva, 0001755672-25-000005 (tagged in the wrong scale)
}
BY_CIK = {c: s for s, cs in OVERRIDE.items() for c in cs}


def sector(sic, cik=None):
    """SEC SIC code -> one of eleven GICS-like sectors (an approximation: SIC predates GICS)."""
    if cik in BY_CIK:
        return BY_CIK[cik]
    if not sic:
        return 'Unclassified'
    s = int(sic)
    r = lambda a, b: a <= s <= b  # noqa: E731
    if s in (6770, 6221):
        return None  # blank-check companies (SPACs) and commodity or crypto trusts: not operating businesses
    if r(1300, 1399) or r(2900, 2999) or r(4610, 4619) or s in (4922, 4923, 5171, 5172):
        return 'Energy'
    if r(4950, 4959):
        return 'Industrials'  # waste collection and disposal
    if r(4900, 4999):
        return 'Utilities'
    if r(6500, 6599) or s == 6798:
        return 'Real estate'
    if s == 6324:
        return 'Health care'  # health insurers
    if s in (3021, 3100, 3873, 4400, 4700):
        return 'Consumer discretionary'  # footwear, leather goods, watches; cruise lines; travel booking
    if r(6000, 6799) or s == 6199:
        return 'Financials'
    if r(2830, 2836) or r(3840, 3851) or r(8000, 8099) or s in (5047, 5122, 8731, 8734):
        return 'Health care'
    if r(3570, 3579) or r(3600, 3629) or r(3660, 3699) or r(3810, 3829) or r(7370, 7379) or s in (3559, 3861, 5045, 5065):  # 3559 is mostly chip-making equipment
        return 'Information technology'
    if r(4800, 4899) or r(2710, 2799) or r(7810, 7841) or s in (7383,):
        return 'Communication services'
    if r(2000, 2199) or r(2840, 2844) or r(5140, 5149) or r(5400, 5499) or s in (5180, 5190, 5912, 5331, 5399):
        return 'Consumer staples'
    if (r(2200, 2399) or r(2500, 2599) or r(3630, 3659) or r(3710, 3716) or r(3750, 3799) or r(3900, 3999) or r(3140, 3149)
            or r(5200, 5999) or r(7000, 7099) or r(7200, 7299) or r(7500, 7599) or r(7900, 7999) or r(8200, 8299) or r(5010, 5015)
            or s in (5090, 5094, 5099, 6794)):
        return 'Consumer discretionary'
    if r(1000, 1299) or r(1400, 1499) or r(2400, 2499) or r(2600, 2699) or r(2800, 2829) or r(2850, 2899) or r(3000, 3139) or r(3150, 3399):
        return 'Materials'
    if r(1500, 1799) or r(3400, 3569) or r(3580, 3599) or r(3720, 3749) or r(3760, 3769) or r(3830, 3839) or r(4000, 4599) or r(4700, 4799) or r(5000, 5099) or r(7300, 7369) or r(7380, 7389) or r(8700, 8799) or r(5100, 5199) or r(8100, 8199) or r(8300, 8999) or r(100, 999):
        return 'Industrials'
    return 'Unclassified'


def _get(url):
    time.sleep(0.12)  # SEC asks for no more than 10 requests a second
    return json.loads(C.http_get(url, timeout=90, headers={'User-Agent': UA, 'Accept-Encoding': 'identity'}))


def _frame(tax, tag, period):
    cache = os.environ.get('SEC_FRAME_CACHE')  # development only: keep downloaded frames on disk
    if cache:
        p = os.path.join(cache, f'{tag}_{period}.json')
        if os.path.exists(p):
            return {int(k): v for k, v in json.load(open(p)).items()}
    try:
        out = {d['cik']: d for d in _get(FRAME.format(tax=tax, tag=tag, period=period))['data']}
        if cache:
            os.makedirs(cache, exist_ok=True)
            json.dump(out, open(os.path.join(cache, f'{tag}_{period}.json'), 'w'))
        return out
    except Exception as e:
        if '404' in str(e):
            return {}
        raise


def _sic(ciks, offline):
    cache = json.load(open(SIC_CACHE)) if os.path.exists(SIC_CACHE) else {}
    todo = [c for c in ciks if str(c) not in cache]
    if offline or not todo:
        return cache

    def save():
        os.makedirs(os.path.dirname(SIC_CACHE), exist_ok=True)
        with open(SIC_CACHE, 'w') as f:
            json.dump(cache, f, separators=(',', ':'), sort_keys=True)
    t0, done, fails = time.time(), 0, 0
    for c in todo:
        if time.time() - t0 > LOOKUP_SECONDS:  # keep the nightly run short; the rest is looked up next run
            break
        try:
            d = _get(f'https://data.sec.gov/submissions/CIK{c:010d}.json')
            cache[str(c)] = [d.get('sic') or '', d.get('name') or '', (d.get('tickers') or [''])[0]]
            done += 1
            if done % 200 == 0:
                save()
        except Exception:
            fails += 1
            if fails > 50:
                break
    if done:
        save()
    return cache


def _fill_gaps(raw, years):
    """Large companies with earnings but no public float for a year: read the company's full filing history.
    Some 10-Ks carry the wrong date for the figure, so a filing also counts for the year about eight months
    before it was filed (the float is measured at mid fiscal year, the 10-K is filed after year end)."""
    for (c, y), v in READ_BY_HAND.items():
        if y in raw:
            raw[y]['float'][c] = v
            raw[y]['name'].setdefault(c, '')
    peak = {}
    for y in years:
        for c, v in raw[y]['float'].items():
            peak[c] = max(peak.get(c, 0), v)
    gaps = {}
    for y in years:
        for c, v in raw[y]['ni'].items():
            if c not in raw[y]['float'] and c in peak and (peak[c] > 1e10 or abs(v) > 1e9):
                gaps.setdefault(c, []).append(y)
    n = 0
    for c, ys in gaps.items():
        try:
            d = _get(f'https://data.sec.gov/api/xbrl/companyconcept/CIK{c:010d}/dei/EntityPublicFloat.json')
        except Exception:
            continue
        rows = [r for r in d['units'].get('USD', []) if r['val'] and 0 < r['val'] < CAP['float'] and r['form'].startswith('10-K')]
        for y in ys:
            hit = [r for r in rows if r['end'][:4] == str(y)]
            if not hit:
                hit = [r for r in rows if (dt.date.fromisoformat(r['filed']) - dt.timedelta(days=243)).year == y
                       and not any(r['val'] == raw[o]['float'].get(c) for o in years)]
            v = max(hit, key=lambda r: r['filed'])['val'] if hit else None
            if v:
                raw[y]['float'][c] = v
                raw[y]['name'].setdefault(c, d['entityName'])
                n += 1
    return n


def _review(raw, years):
    """Values that passed the checks but deserve a look, written to archive/sector_mix_review.json.
    A real boom can be on this list; a value goes into BAD_FLOAT or READ_BY_HAND only after reading the filing."""
    out = []
    hist = {}
    for y in years:
        for c, v in raw[y]['float'].items():
            hist.setdefault(c, {})[y] = v
    names = {c: v for y in years for c, v in raw[y]['name'].items() if v}
    for c, h in hist.items():
        ys = sorted(h)
        for i, y in enumerate(ys):
            near = [h[k] for k in ys[max(0, i - 1):i] + ys[i + 1:i + 2]]
            if near and h[y] > 1.5e10 and h[y] > 3.5 * max(near):
                out.append([y, c, names.get(c, ''), 'market value over 3.5x its neighbouring years', round(h[y] / 1e9, 1)])
            elif near and min(near) > 3e10 and h[y] < min(near) / 3.5:
                out.append([y, c, names.get(c, ''), 'market value under a third of its neighbouring years', round(h[y] / 1e9, 1)])
    for y in years:
        for c, v in raw[y]['ni'].items():
            if c in hist and c not in raw[y]['float'] and max(hist[c].values()) > 2e10:
                out.append([y, c, names.get(c, ''), 'large company with no market value this year', None])
    with open(os.path.join(C.ROOT, 'archive', 'sector_mix_review.json'), 'w') as f:
        json.dump({'generated': C.now_utc().isoformat(timespec='minutes'), 'columns': ['year', 'cik', 'name', 'why', 'value_bn'], 'rows': sorted(out, key=lambda r: (-r[0], r[2]))}, f, indent=1)
    return len(out)


def _clean(raw, years):
    """Drop values that are almost certainly filing errors of scale (dollars tagged as thousands or the reverse).
    Each test compares a company's figures with its own other figures. Large sales with a small float are kept:
    Fannie Mae, or a company just after its IPO, really looks like that."""
    import statistics
    med = {}
    for k in ('float', 'rev'):
        h = {}
        for y in years:
            for c, v in raw[y][k].items():
                h.setdefault(c, []).append(v)
        med[k] = {c: statistics.median(v) for c, v in h.items() if len(v) >= 3}
    n = {'float': 0, 'rev': 0, 'ni': 0, 'rescaled': 0}
    for c, y in BAD_FLOAT:
        if y in raw:
            n['float'] += raw[y]['float'].pop(c, None) is not None
    for y in years:
        F, V, N = raw[y]['float'], raw[y]['rev'], raw[y]['ni']
        for c in list(V):
            if V[c] > 2e10 and c in med['rev'] and V[c] > 20 * med['rev'][c]:
                del V[c]
                n['rev'] += 1
        for c in list(F):
            f, v, p = F[c], V.get(c), abs(N.get(c) or 0)
            # a figure given in thousands or the reverse: rescale when that makes it fit the company's sales
            if v and c not in REAL_HIGH_MULTIPLE:
                if f > 5e10 and f / v > 150 and 0.05 < f / 1000 / v < 60:
                    F[c] = f = f / 1000
                    n['rescaled'] += 1
                elif f < 1e9 and v > 5e9 and f / v < 0.005 and 0.1 < f * 1000 / v < 30 and med['float'].get(c, 0) > 5e9:
                    F[c] = f = f * 1000
                    n['rescaled'] += 1
            no_sales = f > 3e9 and v is None and (not p or f / p > 500)
            tiny_sales = f > 5e10 and v is not None and f / v > 150 and c not in REAL_HIGH_MULTIPLE
            thin = f > 1e10 and v is not None and p and f / v > 30 and f / p > 1000 and c not in REAL_HIGH_MULTIPLE
            jump = f > 5e9 and c in med['float'] and f > 25 * med['float'][c] and c not in REAL_HIGH_MULTIPLE
            if no_sales or tiny_sales or thin or jump:
                del F[c]
                n['float'] += 1
        for c in list(N):
            p, v = abs(N[c]), V.get(c)
            if (v is not None and p > 5e9 and p > 5 * v) or (v is None and p > 5e9 and p > (F.get(c) or 0)):
                del N[c]
                n['ni'] += 1
    return n


def build(offline):
    old = C.read_json('sector_mix.json')
    if offline:
        C.log('SEC', 'sector_mix.json', 'kept' if old else 'FAILED', 'offline')
        return old
    # annual figures change slowly: rebuild once a week, or sooner while SIC codes are still being filled in
    if old and not old.get('unmapped') and (C.now_utc() - dt.datetime.fromisoformat(old['generated'])).days < 7:
        C.log('SEC', 'sector_mix.json', 'kept', 'rebuilt weekly')
        return old
    try:
        today = C.now_utc().date()
        last = today.year - 1 if today.month >= 7 else today.year - 2  # a year is complete once nearly all 10-Ks are in
        years = list(range(FIRST, last + 1))
        raw = {}
        # key each public float by the year of its own date: SEC's quarterly frames can put a mid-February
        # date in the year before. The latest date in a year wins.
        floats = {}
        for y in years + [last + 1]:
            for q in (1, 2, 3, 4):
                if (y, q) > (today.year, (today.month - 1) // 3 + 1):
                    continue
                for cik, d in _frame('dei', 'EntityPublicFloat', f'CY{y}Q{q}I').items():
                    yy = int(d['end'][:4])
                    if d['val'] and 0 < d['val'] < CAP['float']:
                        cur = floats.setdefault(yy, {})
                        if cik not in cur or d['end'] > cur[cik]['end']:
                            cur[cik] = d
        for y in years:
            fl = floats.get(y, {})
            rev, ni = {}, {}
            for tag in REV_TAGS:
                for cik, d in _frame('us-gaap', tag, f'CY{y}').items():
                    if cik not in rev and 0 < d['val'] < CAP['rev']:
                        rev[cik] = d['val']
            bank = [_frame('us-gaap', t, f'CY{y}') for t in BANK_REV]
            for cik, d in bank[0].items():
                v = d['val'] + (bank[1].get(cik, {}).get('val') or 0)
                if cik not in rev or rev[cik] < v / 2:  # some banks tag only their fee income as revenue
                    if 0 < v < CAP['rev']:
                        rev[cik] = v
            for tag in NI_TAGS:
                for cik, d in _frame('us-gaap', tag, f'CY{y}').items():
                    if cik not in ni and abs(d['val']) < CAP['ni']:
                        ni[cik] = d['val']
            raw[y] = {'float': {c: d['val'] for c, d in fl.items()}, 'name': {c: d['entityName'] for c, d in fl.items()}, 'rev': rev, 'ni': ni}
        filled = _fill_gaps(raw, years)
        dropped = _clean(raw, years)
        review = _review(raw, years)
        ciks = sorted({c for y in years for c in raw[y]['float']}, key=lambda c: -max(raw[y]['float'].get(c, 0) for y in years))
        sic = _sic(ciks, offline)
        out = {'generated': C.now_utc().isoformat(timespec='minutes'),
               'source': 'SEC EDGAR XBRL frames (10-K filings): public float, revenue, net income; SEC SIC codes',
               'years': years, 'sectors': SECTORS, 'by_year': {}, 'top': {}, 'unmapped': 0, 'dropped': dropped, 'filled': filled}
        for y in years:
            R = raw[y]
            agg = {s: {'n': 0, 'float': 0.0, 'rev': 0.0, 'ni': 0.0, 'n_rev': 0, 'n_ni': 0, 'loss': 0} for s in SECTORS}
            rows = []
            for c, fv in R['float'].items():
                info = sic.get(str(c))
                sec = sector(info[0] if info else '', c)
                if sec is None:
                    continue
                a = agg[sec]
                a['n'] += 1
                a['float'] += fv
                if c in R['rev']:
                    a['rev'] += R['rev'][c]
                    a['n_rev'] += 1
                if c in R['ni']:
                    a['ni'] += R['ni'][c]
                    a['n_ni'] += 1
                    a['loss'] += R['ni'][c] < 0
                rows.append((c, sec, fv))
            out['by_year'][str(y)] = {s: {k: (round(v / 1e9, 2) if k in ('float', 'rev', 'ni') else v) for k, v in a.items()} for s, a in agg.items()}
            if y == years[-1] or y == years[0]:
                top = {}
                for s in SECTORS:
                    best = sorted([r for r in rows if r[1] == s], key=lambda r: -r[2])[:TOP]
                    top[s] = [{'name': (sic.get(str(c)) or ['', R['name'].get(c, '')])[1] or R['name'].get(c, ''),
                               'ticker': (sic.get(str(c)) or ['', '', ''])[2], 'float': round(fv / 1e9, 1),
                               'rev': round(R['rev'][c] / 1e9, 1) if c in R['rev'] else None,
                               'ni': round(R['ni'][c] / 1e9, 2) if c in R['ni'] else None} for c, _, fv in best]
                out['top'][str(y)] = top
        out['unmapped'] = sum(1 for c in ciks if str(c) not in sic)
        n = sum(v['n'] for v in out['by_year'][str(years[-1])].values())
        C.log('SEC', 'sector_mix.json', 'ok', f'{len(years)} years, {n} companies in {years[-1]}, {out["unmapped"]} without SIC yet, {review} values to review')
        return out
    except Exception as e:
        C.log('SEC', 'sector_mix.json', 'FAILED', f'{type(e).__name__}: {e}' + ('; kept last good file' if old else ''))
        return old


if __name__ == '__main__':
    r = build(False)
    if r:
        C.write_json('sector_mix.json', r)
