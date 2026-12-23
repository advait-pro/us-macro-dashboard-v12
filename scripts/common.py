"""Shared helpers for the dashboard updaters: downloads, the run log and the series archive."""
import csv
import datetime as dt
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARCH = os.path.join(ROOT, 'archive')
SITE_DATA = os.path.join(ROOT, 'site', 'data')

# Yahoo Finance refuses requests without a browser-like user agent; the other sources accept any.
PLAIN_UA = 'us-macro-dashboard/12 (+https://github.com/advait-pro/us-macro-dashboard-v12) python-urllib'
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

LOG = []
QUIET = False


def now_utc():
    return dt.datetime.now(dt.timezone.utc)


def log(kind, name, status, note=''):
    note = scrub(str(note))
    LOG.append([now_utc().isoformat(timespec='seconds'), kind, name, status, note])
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
    for k in ('FRED_API_KEY', 'CENSUS_API_KEY', 'EIA_API_KEY', 'FDIC_API_KEY'):
        v = os.environ.get(k, '').strip()
        if v:
            text = text.replace(v, '***')
    return re.sub(r'(api_key|key)=[A-Za-z0-9]+', r'\1=***', text)


def http_get(url, tries=3, timeout=30, headers=None):
    host = urllib.parse.urlsplit(url).netloc
    if HOST_FAILS.get(host, 0) >= HOST_GIVE_UP:
        raise SiteSkipped(f'{host} failed {HOST_GIVE_UP} times in a row this run')
    last = None
    for k in range(tries):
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
            time.sleep(2 * (k + 1))
        except Exception as e:
            last = e
            time.sleep(2 * (k + 1))
    if not (isinstance(last, urllib.error.HTTPError) and last.code in (400, 404)):
        HOST_FAILS[host] = HOST_FAILS.get(host, 0) + 1
    raise last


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
    with open(series_path(sid), 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['date', 'value'])
        for d in sorted(ser):
            v = ser[d]
            w.writerow([d.isoformat(), '' if v is None else repr(v)])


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


def daily_bars(r):
    """A Yahoo daily chart as [date, close, volume] rows, finished sessions only.
    - While a stock market is open its last bar is a running price, not a close, so it is left out. Futures and
      currencies trade round the clock: all their bars count.
    - Overnight Yahoo blanks the close of the session just finished; its last price is that close, so it fills the gap."""
    m = r.get('meta') or {}
    q = r['indicators']['quote'][0]
    ts, close = r.get('timestamp') or [], q.get('close') or []
    vol = q.get('volume') or [None] * len(close)
    stock = m.get('instrumentType') in ('INDEX', 'EQUITY', 'ETF')
    now = (m.get('currentTradingPeriod') or {}).get('regular') or {}
    is_open = stock and now.get('start') and now['start'] <= time.time() < now['end']
    day = lambda t: dt.datetime.fromtimestamp(t + m.get('gmtoffset', 0), dt.timezone.utc).date().isoformat()  # noqa: E731
    out = []
    for i, (t, c, v) in enumerate(zip(ts, close, vol)):
        if is_open and t >= now['start']:
            continue
        if c is None and stock and i == len(ts) - 1 and m.get('regularMarketPrice') and day(m.get('regularMarketTime') or 0) == day(t):
            c = m['regularMarketPrice']
        if c is None:
            continue
        if out and out[-1][0] == day(t):
            out[-1][1:] = [c, v]
        else:
            out.append([day(t), c, v])
    return out
