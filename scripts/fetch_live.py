#!/usr/bin/env python3
"""
US Macro Dashboard v12: the intraday update (GitHub Actions runs it every 15 minutes in US trading hours).

Writes site/data/live.json: the latest quotes (Yahoo Finance, about 10 minutes delayed) for crude, gas,
Treasury yields, the dollar and equities, today's intraday path for each, and today's futures curves.
"""
import datetime as dt
import os
import sys
import time
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
from common import log, get_json  # noqa: E402

QUOTES = {
    'CL=F': ('wti', 'WTI crude, front month', '$/bbl'),
    'BZ=F': ('brent', 'Brent crude, front month', '$/bbl'),
    'NG=F': ('ng', 'Henry Hub gas, front month', '$/MMBtu'),
    'RB=F': ('rbob', 'RBOB gasoline, front month', '$/gal'),
    '^IRX': ('ust13w', '13-week Treasury bill yield', '%'),
    '^FVX': ('ust5y', '5-year Treasury yield', '%'),
    '^TNX': ('ust10y', '10-year Treasury yield', '%'),
    '^TYX': ('ust30y', '30-year Treasury yield', '%'),
    'DX-Y.NYB': ('dxy', 'US dollar index', 'index'),
    'GC=F': ('gold', 'Gold, front-month COMEX futures', '$/oz'),
    '^NDX': ('ndx', 'Nasdaq-100', 'index'),
    '^N225': ('n225', 'Nikkei 225', 'index'),
    '^KS11': ('kospi', 'KOSPI', 'index'),
    '^GSPC': ('spx', 'S&P 500', 'index'),
    '^VIX': ('vix', 'VIX', 'index'),
    '^FTSE': ('ftse', 'FTSE 100', 'index'),
    '^GDAXI': ('dax', 'DAX', 'index'),
    '^STOXX50E': ('stoxx', 'Euro Stoxx 50', 'index'),
    '000001.SS': ('shanghai', 'Shanghai Composite', 'index'),
    '^HSI': ('hsi', 'Hang Seng', 'index'),
    '^NSEI': ('nifty', 'Nifty 50', 'index'),
    '^FTMC': ('ftse250', 'FTSE 250', 'index'),
    'GBPUSD=X': ('gbpusd', 'US dollars per pound', '$'),
    'GBPEUR=X': ('gbpeur', 'Euros per pound', '€'),
    '^MDAXI': ('mdax', 'MDAX', 'index'),
    'EURUSD=X': ('eurusd', 'US dollars per euro', '$'),
    'EURGBP=X': ('eurgbp', 'Pounds per euro', '£'),
    '^BSESN': ('sensex', 'Sensex', 'index'),
    '^NSEBANK': ('niftybank', 'Nifty Bank', 'index'),
    '^INDIAVIX': ('indiavix', 'India VIX', 'index'),
    'INR=X': ('usdinr', 'Indian rupees per US dollar', '₹'),
    'EURINR=X': ('eurinr', 'Indian rupees per euro', '₹'),
}
CURVES = {'wti': 'CL', 'brent': 'BZ', 'ng': 'NG'}
MONTH_CODES = 'FGHJKMNQUVXZ'
MONTHS_AHEAD = 36


def spark(symbols, rng='1d', interval='5m'):
    out = {}
    for i in range(0, len(symbols), 20):
        chunk = symbols[i:i + 20]
        url = 'https://query1.finance.yahoo.com/v7/finance/spark?' + urllib.parse.urlencode(
            {'symbols': ','.join(chunk), 'range': rng, 'interval': interval})
        js = get_json(url, tries=3, timeout=25)
        for r in (js.get('spark') or {}).get('result') or []:
            resp = (r.get('response') or [None])[0]
            if resp:
                out[r['symbol']] = resp
        time.sleep(0.5)
    return out


def tz_time(ts, gmt):
    return dt.datetime.fromtimestamp(ts + gmt, dt.timezone.utc).strftime('%Y-%m-%dT%H:%M')


def close_before(r, t):
    """The close of the session before the one that time t falls in, or None if that day's close is missing."""
    if not r or not t:
        return None
    m = r.get('meta') or {}
    day = C.bar_day(m)
    cl = ((r.get('indicators') or {}).get('quote') or [{}])[0].get('close') or []
    got = {day(x): c for x, c in zip(r.get('timestamp') or [], cl) if c is not None}
    for d, c in C.seen_closes(m.get('symbol')).items():
        got.setdefault(dt.date.fromisoformat(d), c)
    before = max((d for d in got if d < day(t)), default=None)
    if before is None:
        return None
    # a weekday in between is a holiday or a day Yahoo left out; it can't be told which, so keep Yahoo's own figure
    skipped = [before + dt.timedelta(days=i) for i in range(1, (day(t) - before).days)]
    return None if any(d.weekday() < 5 for d in skipped) else got[before]


def two_year(today):
    """The 2-year Treasury yield now. Yahoo has no index of it, and the exchange's 2-year yield future goes days without a
    trade, so this is an estimate: the Treasury's last official yield, moved by the change since in the 2-year note future
    (its price falls about 1.85 points when the yield rises by one percentage point)."""
    m = next((q for q in (3, 6, 9, 12) if q > today.month), 15)
    y, m = (today.year + 1, 3) if m == 15 else (today.year, m)
    sym = f'ZT{MONTH_CODES[m - 1]}{y % 100:02d}.CBT'
    day5, now = spark([sym], '10d', '1d')[sym], spark([sym])[sym]
    meta = now['meta']
    t, on = meta['regularMarketTime'], C.bar_day(day5['meta'])
    px = {on(x).isoformat(): c for x, c in zip(day5['timestamp'], day5['indicators']['quote'][0]['close']) if c is not None}
    official = [(d, v) for d, v in C.read_json('macro.json')['series']['DGS2'] if v is not None and d < on(t).isoformat() and d in px]
    d0, y0 = official[-1]
    est = lambda p: round(y0 - (p - px[d0]) / 1.85, 3)  # noqa: E731
    gmt = meta.get('gmtoffset', -21600)
    path = [[tz_time(x, gmt)[11:], est(c)] for x, c in zip(now.get('timestamp') or [], now['indicators']['quote'][0].get('close') or []) if c is not None]
    return {'name': '2-year Treasury yield, estimated from 2-year note futures', 'unit': '%', 'symbol': sym, 'price': est(meta['regularMarketPrice']),
            'prev': y0, 'time': tz_time(t, gmt), 'tz': meta.get('exchangeTimezoneName'), 'path': path, 'estimate': True}


def main():
    C.QUIET = '--quiet' in sys.argv
    live = {'generated': C.now_utc().isoformat(timespec='seconds'), 'quotes': {}, 'curves': {}}
    # Futures: quote the named front-month contract, not Yahoo's rolling symbol. The rolling symbol can move
    # to the next contract early while its "previous close" still belongs to the old one, which makes the
    # daily change mix two contracts. A named contract's previous close is always its own.
    from fetch_data import add_months, front_month  # noqa: E402
    today = dt.date.today()
    named, label, following, first = {}, {}, {}, {}
    for gen, (mkt, root) in {'CL=F': ('wti', 'CL'), 'BZ=F': ('brent', 'BZ'), 'NG=F': ('ng', 'NG'), 'RB=F': ('rbob', 'RB')}.items():
        y, m = front_month(mkt, today)
        named[gen] = f'{root}{MONTH_CODES[m - 1]}{str(y)[2:]}.NYM'
        label[gen] = dt.date(y, m, 1).strftime('%b %Y')
        first[mkt] = f'{y:04d}-{m:02d}'
        ny, nm = add_months(y, m, 1)
        following[gen] = (f'{root}{MONTH_CODES[nm - 1]}{str(ny)[2:]}.NYM', dt.date(ny, nm, 1).strftime('%b %Y'), mkt, f'{ny:04d}-{nm:02d}')
    try:
        data = spark(list(QUOTES) + list(named.values()) + [f[0] for f in following.values()])
        # Safety net for a last trading day the calendar gets wrong: if the next contract has traded more than
        # 12 hours after the named one last did, the named one has expired, so quote the next.
        traded = lambda s: ((data.get(s) or {}).get('meta') or {}).get('regularMarketTime') or 0
        for gen, (nxt, lab, mkt, ym) in following.items():
            if traded(named[gen]) and traded(nxt) - traded(named[gen]) > 12 * 3600:
                log('Live', f'{mkt} front month', 'ok', f'{named[gen]} has stopped trading; quoting {nxt}')
                named[gen], label[gen], first[mkt] = nxt, lab, ym
        # Yahoo's "previous close" of an index can be a day too old overnight: read it off the daily closes instead
        daily = spark([s for s in QUOTES if s not in named and not s.endswith(('=F', '=X'))], '5d', '1d')  # its daily closes of currencies are wrong (common.fx_ends)
        for sym, (key, name, unit) in QUOTES.items():
            r = data.get(named.get(sym)) if named.get(sym) in data else data.get(sym)
            if not r:
                continue
            if sym in named and named[sym] in data:
                name = f"{name.split(',')[0]}, {label[sym]} contract"
                sym = named[sym]
            m = r.get('meta') or {}
            price = m.get('regularMarketPrice')
            prev = m.get('chartPreviousClose') or m.get('previousClose')
            prev = close_before(daily.get(sym), m.get('regularMarketTime')) or prev
            ts = r.get('timestamp') or []
            closes = ((r.get('indicators') or {}).get('quote') or [{}])[0].get('close') or []
            gmt = m.get('gmtoffset', -18000)
            path = [[tz_time(t, gmt)[11:], C.clean(c, 4)] for t, c in zip(ts, closes) if c is not None]
            if sym == '^IRX':
                # Yahoo's ^IRX is the bill's discount rate; the other maturities are yields. Convert to the
                # bond-equivalent yield of a 91-day bill, the basis Treasury's own yield curve uses (calculated).
                bey = lambda d: None if d is None else round(36500 * (d / 100) / (360 - 91 * d / 100), 3)
                price, prev = bey(price), bey(prev)
                closes = [bey(c) for c in closes]
            live['quotes'][key] = {'name': name, 'unit': unit, 'symbol': sym, 'price': C.clean(price, 4), 'prev': C.clean(prev, 4),
                                   'time': tz_time(m['regularMarketTime'], gmt) if m.get('regularMarketTime') else None,
                                   'tz': m.get('exchangeTimezoneName'), 'path': path}
            # the hours of the trading day, so a chart drawn just after the open does not fill the whole width
            reg = (m.get('currentTradingPeriod') or {}).get('regular') or {}
            if reg.get('start') and reg.get('end') and not sym.endswith('.NYM') and not sym.endswith('=F'):
                live['quotes'][key]['hours'] = [tz_time(reg['start'], gmt)[11:], tz_time(reg['end'], gmt)[11:]]
        try:
            live['quotes']['ust2y'] = two_year(today)
        except Exception as e:
            log('Live', '2-year yield', 'FAILED', f'{type(e).__name__}: {e}')
        # overnight Yahoo sometimes hands back an earlier day's price: keep the newer one already published
        for key, was in ((C.read_json('live.json') or {}).get('quotes') or {}).items():
            q = live['quotes'].get(key)
            if q and was.get('time') and q.get('time') and was['symbol'] == q['symbol'] and was['time'] > q['time']:
                live['quotes'][key] = was
        log('Live', 'quotes', 'ok', f'{len(live["quotes"])} of {len(QUOTES)}')
    except Exception as e:
        log('Live', 'quotes', 'FAILED', f'{type(e).__name__}: {e}')

    for mkt, root in CURVES.items():
        syms, labels = [], {}
        y, m = today.year, today.month
        for _ in range(MONTHS_AHEAD):
            s = f'{root}{MONTH_CODES[m - 1]}{str(y)[2:]}.NYM'
            syms.append(s)
            labels[s] = f'{y:04d}-{m:02d}'
            m += 1
            if m > 12:
                y, m = y + 1, 1
        try:
            data = spark(syms, rng='1d', interval='1d')
            pts, latest = [], None
            for s in syms:
                r = data.get(s)
                if not r:
                    continue
                meta = r.get('meta') or {}
                p = meta.get('regularMarketPrice')
                t = meta.get('regularMarketTime')
                if p is None or not t:
                    continue
                if (time.time() - t) > 10 * 86400 or labels[s] < first[mkt]:
                    continue  # expired, or past its last trading day
                pts.append([labels[s], C.clean(p, 3), C.clean(meta.get('chartPreviousClose'), 3)])
                latest = max(latest or 0, t)
            live['curves'][mkt] = {'points': pts, 'time': dt.datetime.fromtimestamp(latest, dt.timezone.utc).isoformat(timespec='minutes') if latest else None}
            log('Live', f'curve {mkt}', 'ok' if pts else 'FAILED', f'{len(pts)} contracts')
        except Exception as e:
            log('Live', f'curve {mkt}', 'FAILED', f'{type(e).__name__}: {e}')

    if not live['quotes'] and not any(c.get('points') for c in live['curves'].values()):
        print('Nothing downloaded; keeping the previous live.json')
        sys.exit(0)
    C.write_json('live.json', live)
    print(f'live.json written: {len(live["quotes"])} quotes, ' + ', '.join(f'{k} {len(v["points"])}' for k, v in live['curves'].items()))


if __name__ == '__main__':
    main()
