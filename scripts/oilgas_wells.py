"""Well-level production and decline curves. Builds site/data/oilgas-wells.json.

Source: Pennsylvania Department of Environmental Protection, Oil and Gas Production Reports
(greenport.pa.gov/ReportExtracts/OG/OilGasWellProdReport), the monthly reports for unconventional
wells (Marcellus and Utica). Operators report every well every month: gas in thousand cubic feet,
days on production, oil and condensate in barrels.

Pennsylvania is the one large producing state whose regulator publishes complete well-by-well
monthly production as a free, scriptable download. Texas publishes a multi-gigabyte database dump,
North Dakota sells well-level data by subscription, and New Mexico's needs an interactive session,
so the decline curves here cover the Appalachian basin's Pennsylvania wells only.

Method (observed, nothing projected)
  Month 1 is a well's first month with reported gas. Wells spudded more than three years before that
  month are left out, as they probably produced earlier. Rates are reported volume divided by days in
  the calendar month (Mcf a day). Curves average the wells still reporting at each month on line;
  the count at each point is published with it. Wells already producing in January 2017, when
  monthly reporting began (earlier reports are semi-annual), are left out because their true month on line is unknown.
"""
import csv
import datetime as dt
import gzip
import io
import json
import os
import re
import statistics as stx
import time
import urllib.request
import http.cookiejar
import urllib.parse

import common as C
from common import log

URL = 'https://greenport.pa.gov/ReportExtracts/OG/OilGasWellProdReport'
EXPORT = 'https://greenport.pa.gov/ReportExtracts/OG/ExportOGProdReport'
CACHE = os.path.join(C.ARCH, 'pa_wells.json.gz')
BASE = (2014, 7)  # first monthly unconventional report


def midx(y, m):
    return (y - BASE[0]) * 12 + (m - BASE[1])


def mlabel(i):
    y, m = BASE[0] + (BASE[1] - 1 + i) // 12, (BASE[1] - 1 + i) % 12 + 1
    return f'{y:04d}-{m:02d}'


def days_in(i):
    y, m = BASE[0] + (BASE[1] - 1 + i) // 12, (BASE[1] - 1 + i) % 12 + 1
    return (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.date(y, m, 1)).days


MONTHS = {m: i + 1 for i, m in enumerate(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])}


class Session:
    def __init__(self):
        self.cj = http.cookiejar.CookieJar()
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj))
        self.op.addheaders = [('User-Agent', C.UA)]
        self.token = None

    def periods(self):
        html = self.op.open(URL, timeout=60).read().decode('utf-8', 'replace')
        self.token = re.search(r'name="__RequestVerificationToken" type="hidden" value="([^"]+)"', html).group(1)
        out = {}
        for pid, lab in re.findall(r'<option value="(\d+)"[^>]*>([^<]+)<', html):
            m = re.match(r'(\w{3}) (\d{4}) \(PRODUCTION: Unconventional wells\)', lab)
            if m and m.group(1) in MONTHS:
                out[pid] = midx(int(m.group(2)), MONTHS[m.group(1)])
        return out

    def export(self, pid):
        """POST the export form. The site answers 400 now and then; start a fresh session and retry."""
        for k in range(4):
            try:
                if k:
                    self.__init__()
                self.periods()  # fresh cookie and anti-forgery token
                body = urllib.parse.urlencode({'__RequestVerificationToken': self.token, 'RptPeriodsid': pid}).encode()
                return self.op.open(urllib.request.Request(EXPORT, data=body), timeout=180).read()
            except Exception:
                if k == 3:
                    raise
                time.sleep((10, 30, 60)[k])


CACHE_DIR = os.path.join(C.ARCH, 'pa_wells')  # meta.json.gz plus one small file per month


def _gzwrite(path, text):
    """Byte-identical output for identical content (mtime 0), so unchanged months never show as git changes."""
    raw = text.encode()
    if os.path.exists(path):
        try:
            with gzip.open(path, 'rb') as f:
                if f.read() == raw:
                    return
        except OSError:
            pass
    with open(path, 'wb') as fh, gzip.GzipFile(fileobj=fh, mode='wb', compresslevel=9, mtime=0) as f:
        f.write(raw)


def load_cache():
    c = {'done': [], 'wells': {}, 'touched': set()}
    meta = os.path.join(CACHE_DIR, 'meta.json.gz')
    if not os.path.exists(meta):
        if os.path.exists(CACHE):  # older single-file layout
            with gzip.open(CACHE, 'rt') as f:
                old = json.load(f)
            old['touched'] = set(int(k) for w in old['wells'].values() for k in w.get('g', {}))
            return old
        return c
    with gzip.open(meta, 'rt') as f:
        m = json.load(f)
    c['done'] = m['done']
    c['wells'] = {k: dict(v) for k, v in m['wells'].items()}
    for fn in sorted(os.listdir(CACHE_DIR)):
        mm = re.match(r'(\d{4})-(\d{2})\.csv\.gz$', fn)
        if not mm:
            continue
        i = str(midx(int(mm.group(1)), int(mm.group(2))))
        with gzip.open(os.path.join(CACHE_DIR, fn), 'rt') as f:
            for line in f:
                permit, g, o = line.rstrip('\n').split(',')
                w = c['wells'].setdefault(permit, {})
                w.setdefault('g', {})[i] = int(g)
                if o:
                    w.setdefault('o', {})[i] = int(o)
    return c


def save_cache(c):
    os.makedirs(CACHE_DIR, exist_ok=True)
    meta = {'done': sorted(c['done'], key=int),
            'wells': {k: {f: w[f] for f in ('op', 'county', 'cfg', 'farm', 'spud', 'll') if f in w}
                      for k, w in sorted(c['wells'].items())}}
    _gzwrite(os.path.join(CACHE_DIR, 'meta.json.gz'), json.dumps(meta, separators=(',', ':'), sort_keys=True))
    for i in sorted(c.get('touched', ())):
        k = str(i)
        rows = [f"{p},{w['g'][k]},{w.get('o', {}).get(k, '')}" for p, w in sorted(c['wells'].items()) if k in w.get('g', {})]
        _gzwrite(os.path.join(CACHE_DIR, f'{mlabel(i)}.csv.gz'), '\n'.join(rows) + '\n')
    c['touched'] = set()


def ingest(cache, i, blob):
    cache.setdefault('touched', set()).add(i)
    rows = csv.DictReader(io.StringIO(blob.decode('utf-8', 'replace')))
    n = 0
    for r in rows:
        permit = r['PERMIT_NUM']
        try:
            g = float(r['GAS_QUANTITY'] or 0)
        except ValueError:
            g = 0
        try:
            o = float(r['OIL_QUANTITY'] or 0) + float(r['CONDENSATE_QUANTITY'] or 0)
        except ValueError:
            o = 0
        w = cache['wells'].setdefault(permit, {})
        w['op'] = r['CLIENT'].strip()
        w['county'] = r['COUNTY'].strip()
        w['cfg'] = r['CONFIG_CODE'].strip()
        w['farm'] = f"{r['FARM'].strip()} {r['WELL_NO'].strip()}".strip()
        w['spud'] = r['SPUD_DATE'].strip()
        try:
            w['ll'] = [round(float(r['LONGITUDE_DECIMAL']), 4), round(float(r['LATITUDE_DECIMAL']), 4)]
        except ValueError:
            pass
        w.setdefault('g', {})[str(i)] = round(g)
        if o:
            w.setdefault('o', {})[str(i)] = round(o)
        n += 1
    return n


def update(max_new=6, offline=False, pause=20, backoff=120):
    cache = load_cache()
    if offline:
        return cache
    try:
        s = Session()
        per = s.periods()
        todo = sorted((i, pid) for pid, i in per.items() if pid not in cache['done'])
        # always refresh the two latest months (late reports and corrections)
        latest = sorted(per.items(), key=lambda x: -x[1])[:2]
        # (once a week, so the daily job makes few requests to the site)
        redo = [(i, pid) for pid, i in latest if pid in cache['done']] if dt.date.today().weekday() == 0 else []
        # oldest missing months first, so the loaded history has no holes and decline curves stay continuous
        todo = todo[:max_new] + redo
        fails = 0
        for i, pid in todo:
            try:
                n = ingest(cache, i, s.export(pid))
            except Exception as e:
                fails += 1
                log('Oil & gas', f'PA wells {mlabel(i)}', 'STALE', f'{type(e).__name__}: {e}')
                if fails >= 3:
                    break
                time.sleep(backoff)  # the site rate-limits; back off before the next month
                continue
            fails = 0
            if pid not in cache['done']:
                cache['done'].append(pid)
            save_cache(cache)
            log('Oil & gas', f'PA wells {mlabel(i)}', 'ok', f'{n} wells')
            time.sleep(pause)
        missing = len([1 for pid in per if pid not in cache['done']])
        if missing:
            log('Oil & gas', 'PA wells backlog', 'ok', f'{missing} months still to load')
    except Exception as e:
        log('Oil & gas', 'PA wells', 'STALE', f'{type(e).__name__}: {e}')
    return cache


# ---------------------------------------------------------------- analysis
def series(w, start=30):
    """Monthly gas rate (Mcf/d) from month 1 on line, or None if the first month is unknown."""
    g = {int(k): v for k, v in w.get('g', {}).items()}
    on = sorted(k for k, v in g.items() if v > 0)
    if not on or on[0] <= start:  # producing already in the first monthly report: start unknown
        return None, None
    first = on[0]
    last = max(g)
    rates = [round(g.get(k, 0) / days_in(k), 1) if k in g else None for k in range(first, last + 1)]
    return first, rates


def build(cache):
    start = min(int(k) for w in cache['wells'].values() for k in w.get('g', {}))
    wells = []
    for permit, w in cache['wells'].items():
        if 'horizontal' not in w.get('cfg', '').lower():
            continue
        first, r = series(w, start)
        if first is None or not r:
            continue
        # a well spudded long before its first reported month was probably producing earlier (shut in
        # during January 2017, or reported only in the older semi-annual files): its start is unknown
        m = re.match(r'(\d{1,2})/\d{1,2}/(\d{4})', w.get('spud') or '')
        if m and first - midx(int(m.group(2)), int(m.group(1))) > 36:
            continue
        wells.append((permit, w, first, r))
    if not wells:
        return None
    last_month = max(int(k) for w in cache['wells'].values() for k in w.get('g', {}))
    by_vint = {}
    for p, w, first, r in wells:
        by_vint.setdefault(mlabel(first)[:4], []).append((p, w, first, r))

    def curve(group, max_m=120):
        pts = []
        for k in range(max_m):
            vals = [r[k] for _, _, first, r in group if k < len(r) and r[k] is not None and first + k <= last_month]
            vals = [v for v in vals if v > 0]
            if len(vals) < 10:
                break
            pts.append([k + 1, round(stx.mean(vals)), round(stx.median(vals)), len(vals)])
        return pts

    def stats(group):
        ip, d1, c12, c60 = [], [], [], []
        for _, _, first, r in group:
            rr = [v or 0 for v in r]
            if len(rr) >= 3:
                ip.append(max(rr[:3]))
            if len(rr) >= 13 and max(rr[:3]) > 0:
                pk = rr.index(max(rr[:3]))
                if pk + 12 < len(rr):
                    d1.append(100 * (1 - rr[pk + 12] / rr[pk]))
            if len(rr) >= 12:
                c12.append(sum(v * days_in(first + k) for k, v in enumerate(rr[:12])) / 1e6)  # Bcf
            if len(rr) >= 60:
                c60.append(sum(v * days_in(first + k) for k, v in enumerate(rr[:60])) / 1e6)
        med = lambda x: round(stx.median(x), 2) if x else None
        return {'n': len(group), 'ip': med(ip), 'decline1': med(d1), 'cum12': med(c12), 'cum60': med(c60),
                'n12': len(c12), 'n60': len(c60)}

    vint = {}
    for y, g in sorted(by_vint.items()):
        if int(y) < 2015 and len(g) < 50:
            continue
        vint[y] = {'curve': curve(g), 'stats': stats(g)}
    ops = {}
    for p, w, first, r in wells:
        ops.setdefault(w['op'], []).append((p, w, first, r))
    top_ops = sorted(ops, key=lambda o: -len(ops[o]))[:12]
    opv = {}
    for o in top_ops:
        g = ops[o]
        opv[o] = {'curve': curve(g), 'stats': stats(g),
                  'vint': {y: stats([x for x in g if mlabel(x[2])[:4] == y]) for y in sorted({mlabel(x[2])[:4] for x in g})}}
    # individual wells: the 30 largest by cumulative output in each vintage, plus counties
    picks = []
    for y, g in by_vint.items():
        g2 = sorted(g, key=lambda x: -sum(v or 0 for v in x[3]))[:30]
        for p, w, first, r in g2:
            picks.append({'id': p, 'name': w.get('farm', ''), 'op': w['op'], 'county': w['county'], 'first': mlabel(first),
                          'r': r[:144], 'cum': round(sum((v or 0) * days_in(first + k) for k, v in enumerate(r)) / 1e6, 2)})
    picks.sort(key=lambda x: x['first'])
    total = {}
    for w in cache['wells'].values():
        for k, v in w.get('g', {}).items():
            total[int(k)] = total.get(int(k), 0) + v
    tot = [[mlabel(k), round(v / days_in(k) / 1e6, 2)] for k, v in sorted(total.items())]
    return {'source': URL, 'through': mlabel(last_month), 'wells_total': len(cache['wells']), 'wells_used': len(wells),
            'vintages': vint, 'operators': opv, 'wells': picks, 'total': tot,
            'loaded_months': len(cache['done'])}
