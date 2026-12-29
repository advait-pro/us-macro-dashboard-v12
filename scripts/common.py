"""Shared helpers for the dashboard updaters: downloads, the run log and the series archive."""
import contextlib
import csv
import datetime as dt
import fcntl
import io
import json
import os
import re
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import zoneinfo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARCH = os.path.join(ROOT, 'archive')
SITE_DATA = os.path.join(ROOT, 'site', 'data')

# Yahoo Finance refuses requests without a browser-like user agent; the other sources accept any.
PLAIN_UA = 'us-macro-dashboard/12 (+https://github.com/advait-pro/us-macro-dashboard-v12) python-urllib'
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

LOG = []
LOG_TO = ''  # a file for the lines of the log, when this process is one part of a larger update
QUIET = False


def now_utc():
    return dt.datetime.now(dt.timezone.utc)


def log(kind, name, status, note=''):
    note = scrub(str(note))
    LOG.append([now_utc().isoformat(timespec='seconds'), kind, name, status, note])
    if LOG_TO:
        with open(LOG_TO, 'a', encoding='utf-8') as f:
            f.write(json.dumps(LOG[-1]) + '\n')
    if not QUIET or status != 'ok':
        print(f'  [{status:7}] {kind:9} {name:22} {note}', flush=True)


def ensure(path):
    os.makedirs(path, exist_ok=True)
    return path


HOST_FAILS = {}
HOST_GIVE_UP = 4


class SiteSkipped(Exception):
    pass


def scrub(text):
    """Remove API key values from text that goes into logs."""
    for k in ('FRED_API_KEY', 'CENSUS_API_KEY', 'EIA_API_KEY', 'FDIC_API_KEY', 'DATA_GOV_IN_KEY'):
        v = os.environ.get(k, '').strip()
        if v:
            text = text.replace(v, '***')
    return re.sub(r'(api_key|key)=[A-Za-z0-9]+', r'\1=***', text)


@contextlib.contextmanager
def only_one(name):
    """Holds a lock shared by every updater process on this machine; yields the lock's own small file"""
    with open(os.path.join(tempfile.gettempdir(), f'macro-{name}.lock'), 'a+') as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield f
        finally:
            f.flush()
            fcntl.flock(f, fcntl.LOCK_UN)


def fred_turn(gap=0.52):
    """FRED allows 120 requests a minute for one key, and several updater processes share it: each request books the next free moment"""
    with only_one('fred') as f:
        f.seek(0)
        now = time.time()
        try:
            at = float(f.read())
        except ValueError:
            at = 0
        at = at if now < at < now + 60 else now
        f.seek(0)
        f.truncate()
        f.write(repr(at + gap))
    time.sleep(max(0, at - time.time()))


def http_get(url, tries=3, timeout=30, headers=None):
    host = urllib.parse.urlsplit(url).netloc
    if HOST_FAILS.get(host, 0) >= HOST_GIVE_UP:
        raise SiteSkipped(f'{host} failed {HOST_GIVE_UP} times in a row this run')
    last = None
    for k in range(tries):
        if host == 'api.stlouisfed.org':
            fred_turn()
        try:
            # EIA's and the CFPB's firewalls refuse browser-like agents from cloud hosts
            ua = PLAIN_UA if host.endswith(('eia.gov', 'cfpb.gov', 'consumerfinance.gov')) else UA
            h = {'User-Agent': ua, 'Accept': 'application/json, */*'}
            h.update(headers or {})
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                data = r.read()
            HOST_FAILS[host] = 0
            return data
        except urllib.error.HTTPError as e:
            try:
                body = e.read()[:300].decode('utf-8', 'replace')
            except Exception:
                body = ''
            e.msg = f'{e.msg} {scrub(body)}'.strip()
            last = e
            if e.code in (400, 401, 403, 404):
                break
            wait = (e.headers.get('Retry-After') or '') if e.code == 429 and e.headers else ''
            time.sleep(min(int(wait) + 1, 65) if wait.isdigit() else 2 * (k + 1))  # too many requests: wait as long as the site asks
        except Exception as e:
            last = e
            time.sleep(2 * (k + 1))
    if not (isinstance(last, urllib.error.HTTPError) and last.code in (400, 404)):
        HOST_FAILS[host] = HOST_FAILS.get(host, 0) + 1
    raise last


def bis_bulk(flow, **want):
    """Series from the bulk files of the Bank for International Settlements, for when its data service is down.
    `want` picks rows by column, for example FREQ='D'. Returns [(row's columns, {period: value})]."""
    z = zipfile.ZipFile(io.BytesIO(http_get(f'https://data.bis.org/static/bulk/{flow}_csv_col.zip', timeout=120)))
    out = []
    with z.open(z.namelist()[0]) as f:
        rows = csv.reader(io.TextIOWrapper(f, 'utf-8-sig', newline=''))
        head = next(rows)
        n = head.index('Series') + 1
        for r in rows:
            c = dict(zip(head[:n], r))
            if all(c[k] in (v if isinstance(v, (set, tuple, list)) else (v,)) for k, v in want.items()):
                out.append((c, {t: float(x) for t, x in zip(head[n:], r[n:]) if x not in ('', 'NaN')}))
    return out


def get_json(url, **kw):
    return json.loads(http_get(url, **kw))


def write_log():
    p = os.path.join(ensure(ARCH), 'run_log.csv')
    new = not os.path.exists(p)
    with open(p, 'a', newline='') as f:
        w = csv.writer(f)
        if new:
            w.writerow(['time', 'kind', 'name', 'status', 'note'])
        w.writerows(LOG)
    # keep the log to the last ~20,000 lines
    with open(p) as f:
        lines = f.readlines()
    if len(lines) > 20000:
        with open(p, 'w') as f:
            f.writelines(lines[:1] + lines[-19000:])


# ---------------------------------------------------------------------------
# Series archive: archive/series/<ID>.csv, one date,value row per observation
# ---------------------------------------------------------------------------
def series_path(sid):
    return os.path.join(ensure(os.path.join(ARCH, 'series')), sid + '.csv')


def read_series(sid):
    p = series_path(sid)
    out = {}
    if os.path.exists(p):
        with open(p, newline='') as f:
            for r in csv.reader(f):
                if len(r) < 2 or r[0] == 'date':
                    continue
                try:
                    out[dt.date.fromisoformat(r[0])] = float(r[1]) if r[1] != '' else None
                except ValueError:
                    continue
    return out


def write_series(sid, ser):
    p = series_path(sid)
    tmp = f'{p}.{os.getpid()}.tmp'  # swapped in whole: another process may be reading it
    with open(tmp, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['date', 'value'])
        for d in sorted(ser):
            v = ser[d]
            w.writerow([d.isoformat(), '' if v is None else repr(v)])
    os.replace(tmp, p)


def merge_series(sid, new):
    """Merge a fresh download into the archive. A fresh value wins; a blank never erases a stored value."""
    old = read_series(sid)
    merged = dict(old)
    merged.update({d: v for d, v in new.items() if v is not None or d not in old})
    write_series(sid, merged)
    return merged


def write_json(name, obj):
    p = os.path.join(ensure(SITE_DATA), name)
    tmp = p + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(obj, f, separators=(',', ':'), allow_nan=False)
    os.replace(tmp, p)
    return p


def read_json(name, default=None):
    p = os.path.join(SITE_DATA, name)
    if not os.path.exists(p):
        return default
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def clean(v, nd=4):
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float('inf'), float('-inf')):
        return None
    return round(f, nd)


def bar_day(m):
    """How to date the bars of a Yahoo chart: the calendar day on the exchange's own clock at that moment.
    Yahoo's gmtoffset is only today's offset. A currency or future whose day starts at midnight falls on the day before for half the year if it is used."""
    try:
        zone = zoneinfo.ZoneInfo(m['exchangeTimezoneName'])
        return lambda t: dt.datetime.fromtimestamp(t, zone).date()
    except (KeyError, ValueError, zoneinfo.ZoneInfoNotFoundError):
        return lambda t: dt.datetime.fromtimestamp(t + m.get('gmtoffset', 0), dt.timezone.utc).date()


RUNNING = False  # keep the price so far today of a market that is open (markets.json)
OPEN = set()  # the symbols that were open


def daily_bars(r):
    """A Yahoo daily chart as [date, close, volume] rows, finished sessions only.
    - While a stock market is open its last bar is a running price, not a close, so it is left out. Futures and
      currencies trade round the clock: all their bars count, except one dated on a weekend, which is the start of Monday's.
    - Overnight Yahoo blanks the close of the session just finished; its last price is that close, so it fills the gap.
    With RUNNING set, the price so far today is kept as the last row of an open market, and its symbol is noted in OPEN."""
    m = r.get('meta') or {}
    q = r['indicators']['quote'][0]
    ts, close = r.get('timestamp') or [], q.get('close') or []
    vol = q.get('volume') or [None] * len(close)
    stock = m.get('instrumentType') in ('INDEX', 'EQUITY', 'ETF')
    now = (m.get('currentTradingPeriod') or {}).get('regular') or {}
    is_open = stock and now.get('start') and now['start'] <= time.time() < now['end']
    if is_open and RUNNING:
        OPEN.add(m.get('symbol'))
    on = bar_day(m)
    day = lambda t: on(t).isoformat()  # noqa: E731
    out, seen = [], _closes().setdefault(m.get('symbol') or '', {}) if stock else {}
    for i, (t, c, v) in enumerate(zip(ts, close, vol)):
        if (is_open and t >= now['start'] and not RUNNING) or (not stock and m.get('instrumentType') != 'CRYPTOCURRENCY' and on(t).weekday() > 4):
            continue
        if c is None and stock and i == len(ts) - 1 and m.get('regularMarketPrice') and day(m.get('regularMarketTime') or 0) == day(t):
            c = m['regularMarketPrice']
        if c is None:
            c = seen.get(day(t))
        if c is None:
            continue
        if out and out[-1][0] == day(t):
            out[-1][1:] = [c, v]
        else:
            out.append([day(t), c, v])
    if stock:
        seen.update({d: c for d, c, _ in out[-10:] if not (is_open and d >= day(now['start']))})  # a running price is not a close
        for d in sorted(seen)[:-10]:
            del seen[d]
    return out


def fx_ends(sym, pts):
    """The same [date, price, ...] rows of a currency pair with the last month's prices put right. Once a day is over Yahoo replaces its
    close with that day's first quote, which makes the next day's move wrong by a whole day. The last hourly price of each day is the close."""
    try:
        r = get_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1mo&interval=1h', tries=2, timeout=30)['chart']['result'][0]
        on, last = bar_day(r['meta']), {}
        for t, v in zip(r['timestamp'], r['indicators']['quote'][0]['close']):
            if v is not None:
                last[on(t).isoformat()] = v
        first = min(last)  # may start in the middle of a day, which does no harm: only its last price is used
    except Exception as e:
        log('Markets', sym, 'review', f'closes not checked against hourly prices: {type(e).__name__}')
        return pts
    return [[p[0], last.get(p[0], p[1]) if p[0] >= first else p[1], *p[2:]] for p in pts]


# The last ten closes seen for each stock and index. Yahoo sometimes leaves a day blank for good once the next one starts.
CLOSES = {}


def _closes():
    p = os.path.join(ARCH, 'market_closes.json')
    if not CLOSES and os.path.exists(p):
        with open(p, encoding='utf-8') as f:
            CLOSES.update(json.load(f))
    return CLOSES


def seen_closes(sym):
    return _closes().get(sym or '') or {}


def save_closes():
    p = os.path.join(ARCH, 'market_closes.json')
    with only_one('closes'):  # two processes keep closes here: add to what the other one saved
        both = {}
        if os.path.exists(p):
            with open(p, encoding='utf-8') as f:
                both = json.load(f)
        for k, v in CLOSES.items():
            both[k] = {**both.get(k, {}), **v}
        with open(p + '.tmp', 'w', encoding='utf-8') as f:
            json.dump({k: dict(sorted(v.items())) for k, v in sorted(both.items()) if k and v}, f, indent=0)
        os.replace(p + '.tmp', p)


def blank_day(r, after, before):
    """A date between two closes when the market traded but Yahoo has no close for it, or None."""
    m = r['meta']
    on = bar_day(m)
    day = lambda t: on(t).isoformat()  # noqa: E731
    blank = [day(t) for t, c in zip(r['timestamp'], r['indicators']['quote'][0]['close']) if c is None and after < day(t) < before and on(t).weekday() < 5]
    if not blank or m.get('instrumentType') not in ('INDEX', 'EQUITY', 'ETF'):
        return None
    h = get_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(m["symbol"])}?range=5d&interval=1h', tries=2, timeout=20)['chart']['result'][0]
    traded = {day(t) for t, c in zip(h['timestamp'], h['indicators']['quote'][0]['close']) if c is not None}
    return next((d for d in blank if d in traded), None)  # no trades: a holiday, so nothing is missing
