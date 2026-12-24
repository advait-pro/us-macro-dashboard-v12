#!/usr/bin/env python3
"""Summaries of the five data.gov.in datasets that are too large to keep whole (up to 3.9 million rows).

Each is read one date or month at a time, added up here, and only the totals are kept, in archive/in/govbig/:
  prices      farm prices at wholesale markets: the middle price of each crop each day, for India and each state
  grain       food grain held by the Food Corporation of India, by region and grain, once a month
  reservoirs  water stored in each reservoir, once a month
  jobs        the rural jobs scheme by state and month (figures run up from April within each year)
  services    online government transactions on the 15th of each month, by state or ministry and by kind (a day takes half a minute
              to read and there are 5,000 of them, so this is a sample, not a total)
Needs DATA_GOV_IN_KEY; without it nothing is read. A run reads the newest dates first and works backwards until its time
is up, and the next run carries on. `got` in each file lists what has been read and how many rows it had.
A reply is used only when every row in it is for the date asked for and no row is missing.
"""
import concurrent.futures as cf
import datetime as dt
import json
import os
import statistics
import sys
import time
import urllib.parse

import common as C

KEY = os.environ.get('DATA_GOV_IN_KEY', '').strip()
OUT = os.path.join(C.ROOT, 'archive', 'in', 'govbig')
API = 'https://api.data.gov.in/resource/'
PAGE = 1000
C.HOST_GIVE_UP = 15
NOW = dt.datetime.now(dt.timezone.utc)
TODAY = NOW.date()
IDS = {'prices': '9ef84268-d588-465a-a308-a864a43d0070', 'grain': '60eed46c-190a-45e1-9807-c5b37f960fff',
       'reservoirs': '1fc2148c-fc41-46f5-a364-bdc03f77053f', 'jobs': 'ee03643a-ee4c-48c2-ac30-9f2ff26ab722', 'services': '3b703c15-a41e-4545-82e5-4b743a7f62d8'}


class Ignored(Exception):
    """the site answered, but not for the date asked for"""


def num(x):
    try:
        return float(str(x).replace(',', '').strip())
    except ValueError:
        return None


def ask(rid, want, offset=0, limit=PAGE, style='filters[{}]'):
    q = [('api-key', KEY), ('format', 'json'), ('offset', offset), ('limit', limit)] + [(style.format(k), v) for k, v in want.items()]
    r = json.loads(C.http_get(f'{API}{rid}?{urllib.parse.urlencode(q)}', tries=2, timeout=30))
    if r.get('status') != 'ok' or 'records' not in r:
        raise ValueError(C.scrub(str(r.get('message') or r.get('error') or 'no records'))[:120])
    return r


STYLE = {}  # dataset -> the form of filter it obeys


def pull(rid, want, style):
    got, total = [], 1
    while len(got) < total:
        r = ask(rid, want, len(got), style=style)
        total, new = int(r.get('total') or 0), r['records']
        if any(str(x.get(k)) != v for x in new for k, v in want.items()):
            raise Ignored(f'asked for {want}, got other rows')
        got += new
        if not new and len(got) < total:
            raise ValueError(f'{len(got)} of {total} rows')
    return got


def rows(rid, want):
    """Every row that matches `want`, or an error. No rows is a fair answer once the filter is known to work."""
    return pull(rid, want, STYLE[rid])


KNOWN = {'grain': ['Date'], 'reservoirs': ['Date'], 'jobs': ['fin_year', 'month'], 'services': ['date']}


def learn(name):
    """Find the form of filter this dataset obeys, by asking for a date it is known to have: the one in its sample rows"""
    rid = IDS[name]
    s = json.load(open(os.path.join(C.ROOT, 'archive', 'in', 'gov', rid + '.json')))
    want = {k: str(s['rows'][0][s['cols'].index(k)]) for k in KNOWN[name]}
    why = ''
    for style in ('filters[{}]', 'filters[{}.keyword]'):
        try:
            if pull(rid, want, style):
                STYLE[rid] = style
                return
            why = f'no rows for {want}'
        except Exception as e:
            why = C.scrub(f'{type(e).__name__}: {e}')
    raise Ignored(why)


def first_days(year):
    """The first of each month from this month back to January of `year`"""
    y, m = TODAY.year, TODAY.month
    while y >= year:
        yield dt.date(y, m, 1)
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)


def near_first(rid, field, day):
    """Rows for the first of the month, or for one of the next few days when that one is missing"""
    for k in range(5):
        d = day + dt.timedelta(k)
        if d > TODAY:
            break
        r = rows(rid, {field: d.isoformat()})
        if r:
            return d.isoformat(), r
    return None, []


# ---- each dataset: units(have) lists what to read, take(unit) returns {'n': rows, ...} to be put into the file by keep()
def grain_units(have):
    return [d.isoformat() for d in first_days(2011) if d.isoformat()[:7] not in have['got']]


def grain_take(u):
    day, rs = near_first(IDS['grain'], 'Date', dt.date.fromisoformat(u))
    by, seen, stated, again = {}, {}, {}, 0
    for r in rs:
        k, v = (r['Code'], r['District_code'], r['District_name'], r['Commodity_Id'], r['Commodity_name']), num(r['Stock'])
        if v is None:
            continue
        if k in seen:  # listed twice: counted once, and noted when the two differ
            again += seen[k] != v
            continue
        seen[k] = v
        reg, g = str(r['Code']).replace('Region Name:', '').strip(), str(r['Commodity_name']).strip()
        by.setdefault(reg, {})[g] = by.setdefault(reg, {}).get(g, 0) + v
        stated.setdefault(reg, {})[g] = num(r['Total_stock'])  # the source's own total, kept so the sum can be checked
    return u[:7], len(rs), {'day': day, 'again': again, 'by': {a: {g: round(v) for g, v in o.items()} for a, o in by.items()}, 'stated': {a: {g: round(v) for g, v in o.items() if v is not None} for a, o in stated.items()}}


def reservoir_units(have):
    return [d.isoformat() for d in first_days(2000) if d.isoformat()[:7] not in have['got']]


def reservoir_take(u):
    day, rs = near_first(IDS['reservoirs'], 'Date', dt.date.fromisoformat(u))
    by = {}
    for r in rs:
        s, cap = num(r['Storage']), num(r['Live_capacity_FRL'])
        if s is not None and cap:
            by[str(r['Reservoir_name']).strip()] = [round(s, 4), round(cap, 4), str(r['Basin']).strip(), str(r['Agency_name']).strip()]
    return u[:7], len(rs), {'day': day, 'by': by}


ADD = ['Persondays_of_Central_Liability_so_far', 'Women_Persondays', 'SC_persondays', 'ST_persondays', 'Total_Households_Worked', 'Total_Individuals_Worked',
       'Total_No_of_HHs_completed_100_Days_of_Wage_Employment', 'Total_No_of_Active_Workers', 'Wages', 'Total_Exp', 'Approved_Labour_Budget', 'Number_of_Completed_Works']
JOBMONTHS = {}  # how the source spells each month


def job_units(have):
    out, y, m = [], TODAY.year, TODAY.month
    while y >= 2018:
        k = f'{y}-{m:02d}'
        redo = k in ('2026-02', '2026-03') and 'parts' not in have['at'].get(k, {})  # Madhya Pradesh doubles between the two: keep its districts to see why
        if k not in have['got'] or redo or (TODAY - dt.date(y, m, 1)).days < 62:  # recent months are still being filled in
            out.append(k)
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
    return sorted(out, key=lambda k: (k not in ('2026-02', '2026-03'), k[5:] != '03'))  # March first: the figures run up from April, so March holds the whole year


def job_take(u):
    y, m = int(u[:4]), int(u[5:])
    fy = f'{y}-{y + 1}' if m >= 4 else f'{y - 1}-{y}'
    full = dt.date(2000, m, 1).strftime('%B')
    rs = []
    for name in dict.fromkeys([JOBMONTHS.get(m), full[:3], full, 'Sept' if m == 9 else full[:3]]):
        if name:
            rs = rows(IDS['jobs'], {'fin_year': fy, 'month': name})
            if rs:
                JOBMONTHS[m] = name
                break
    best = {}  # the same district can appear several times in a month; the figures only run up, so the largest is the latest
    for r in rs:
        k, v = r['district_code'], num(r[ADD[0]]) or 0
        if k not in best or v > (num(best[k][ADD[0]]) or 0):
            best[k] = r
    best, odd = no_totals(rs, best)
    by = {}
    for r in best.values():
        o = by.setdefault(str(r['state_name']).strip(), [0] * len(ADD) + [0])
        for i, c in enumerate(ADD):
            o[i] += num(r[c]) or 0
        o[-1] += 1
    out = {'by': {s: [round(x, 1) for x in o] for s, o in by.items()}, 'odd': odd}
    if u in ('2026-02', '2026-03'):
        out['parts'] = [[r['district_code'], r['district_name'], *(num(r[c]) for c in (ADD[0], ADD[4], ADD[7], ADD[10]))] for r in rs if str(r['state_name']).strip() == 'MADHYA PRADESH']
    return u, len(rs), out


def no_totals(rs, best):
    """Now and then one district's row holds the total of its whole state, which would count the state twice. Such a row is as
    large as all the other districts together: use the district's own row if there is one, else leave the row out.
    Returns the rows to add up and a note of what was changed."""
    size = lambda r: num(r['Total_No_of_Active_Workers']) or 0  # noqa: E731
    states, odd = {}, {}
    for k, r in best.items():
        states.setdefault(str(r['state_name']).strip(), []).append(k)
    for s, ks in states.items():
        big = max(ks, key=lambda k: size(best[k]))
        rest = sum(size(best[k]) for k in ks if k != big)
        if len(ks) < 6 or size(best[big]) < 0.8 * rest:
            continue
        own = [r for r in rs if r['district_code'] == big and size(r) < 0.5 * rest]
        odd[s] = [str(best[big]['district_name']), round(size(best[big])), round(rest), len(own)]
        if own:
            best[big] = max(own, key=lambda r: num(r[ADD[0]]) or 0)
        else:
            del best[big]
    return best, odd


def service_units(have):
    if 'days' in have:  # left from when every day was read
        for k in ('days', 'by', 'kind', 'again'):
            have.pop(k, None)
        have['got'] = {}
    return [d for d in (f.replace(day=15).isoformat() for f in first_days(2013)) if d not in have['got'] and (TODAY - dt.date.fromisoformat(d)).days >= 7]


def service_take(u):
    rs = rows(IDS['services'], {'date': u})
    by, kind, seen, again = {}, {}, {}, 0
    for r in rs:
        v, k = num(r['eservicetranscountin_no']), (r['ministry_state_central_project'], r['project_name'], r['eservice_code'])
        if v is None:
            continue
        if k in seen:
            again += seen[k] != v
            continue
        seen[k] = v
        a, b = str(k[0]).strip(), str(r['eservice_standardservicename']).strip()
        by[a], kind[b] = by.get(a, 0) + v, kind.get(b, 0) + v
    return u, len(rs), {'by': by, 'kind': kind, 'again': again}


def price_units(have):
    return ['now']


def price_take(u):
    """The whole of today's file: it holds only the current day"""
    rid, rs, total = IDS['prices'], [], 1
    while len(rs) < total:
        r = ask(rid, {}, len(rs))
        total = int(r.get('total') or 0)
        if not r['records']:
            break
        rs += r['records']
    if len(rs) < total * .98:  # rows are added while it is being read
        raise ValueError(f'{len(rs)} of {total} rows')
    day = {}
    for r in rs:
        v = num(r['modal_price'])
        if v and v > 0:
            d = '-'.join(reversed(str(r['arrival_date']).split('/')))
            day.setdefault(d, {}).setdefault(str(r['commodity']).strip(), {}).setdefault(str(r['state']).strip(), {}).setdefault(str(r['market']).strip(), []).append(v)
    out = {}
    for d, crops in day.items():
        for g, st in crops.items():
            mk = {s: [statistics.median(v) for v in m.values()] for s, m in st.items()}  # one price for each market, so that large ones do not count twice
            allm = [x for v in mk.values() for x in v]
            if len(allm) >= 5:  # rupees for 100 kg: [India, markets, {state: [price, markets]}]
                out.setdefault(d, {})[g] = [round(statistics.median(allm)), len(allm), {s: [round(statistics.median(v)), len(v)] for s, v in mk.items() if len(v) >= 3}]
    return 'now', len(rs), {'days': out}


def price_keep(have, u, new):
    have.setdefault('days', {})
    for d, crops in new['days'].items():  # empty early in the morning in India, before the markets report
        old = have['days'].get(d)
        if not old or sum(v[1] for v in crops.values()) >= sum(v[1] for v in old.values()):  # a day is read again until its file is complete
            have['days'][d] = crops
    months = {}
    for d in sorted(have['days']):
        months.setdefault(d[:7], d)
    for d, crops in have['days'].items():  # after 45 days the states are kept for one day a month, India for every day
        if (TODAY - dt.date.fromisoformat(d)).days > 45 and months[d[:7]] != d:
            have['days'][d] = {g: v[:2] for g, v in crops.items()}


def put(have, u, new):
    have.setdefault('at', {})[u] = new


# grain goes last: it is the slowest, and covers only what the Food Corporation holds itself, less than the official stock figures
JOBS = [('prices', price_units, price_take, price_keep), ('jobs', job_units, job_take, put), ('reservoirs', reservoir_units, reservoir_take, put),
        ('services', service_units, service_take, put), ('grain', grain_units, grain_take, put)]


def settled(name, u, n):
    """Whether a reading can be filed as final: an empty recent date may only be late"""
    if u == 'now':
        return False
    return n > 0 or (TODAY - dt.date.fromisoformat(u if len(u) > 7 else u + '-01')).days > 90


def refresh(budget=1200):
    if not KEY:
        return 'no DATA_GOV_IN_KEY: nothing read', []
    os.makedirs(OUT, exist_ok=True)
    t0, lines, bad = time.time(), [], []
    for i_job, (name, units, take, keep) in enumerate(JOBS):
        until = time.time() + max(0, t0 + budget - time.time()) / (len(JOBS) - i_job)  # an equal share of the time left, so that a slow one cannot use it all
        C.HOST_FAILS.pop('api.data.gov.in', None)
        p = os.path.join(OUT, name + '.json')
        have = json.load(open(p)) if os.path.exists(p) else {'id': IDS[name], 'got': {}}
        todo, ok, fail, t1 = units(have), 0, [], time.time()
        if name in KNOWN and time.time() < until:
            try:
                learn(name)
            except Exception as e:
                todo, fail = [], [(name, 'filter', C.scrub(str(e))[:140])]

        def go(u):
            if time.time() > until:
                return u, None, None
            try:
                return u, take(u), None
            except Exception as e:
                return u, None, C.scrub(f'{type(e).__name__}: {e}')[:140]
        with cf.ThreadPoolExecutor(3) as ex:
            for i in range(0, len(todo), 24):
                if time.time() > until or C.HOST_FAILS.get('api.data.gov.in', 0) >= C.HOST_GIVE_UP:
                    break
                for u, res, err in ex.map(go, todo[i:i + 24]):
                    if err:
                        fail.append((name, u, err))
                    if not res:
                        continue
                    key, n, new = res
                    if n:
                        try:
                            keep(have, key, new)
                        except Exception as e:  # one bad reading must not stop the others
                            fail.append((name, u, f'{type(e).__name__}: {e}'[:140]))
                            continue
                        ok += 1
                    if settled(name, key, n):
                        have['got'][key] = n
        if ok or have['got']:
            have['asked'] = NOW.isoformat(timespec='seconds')
            json.dump(have, open(p + '.part', 'w'), ensure_ascii=False, separators=(',', ':'), sort_keys=True)
            os.replace(p + '.part', p)
        left = len(units(have)) if name != 'prices' else 0
        lines.append(f'{name}: {ok} read, {left} to go, {len(fail)} failed, {time.time() - t1:.0f}s, {os.path.getsize(p) // 1024 if os.path.exists(p) else 0} KB, filter {STYLE.get(IDS[name], "none")}')
        bad += fail
    return '; '.join(lines), bad


if __name__ == '__main__':
    msg, bad = refresh(int(sys.argv[1]) if len(sys.argv) > 1 else 1200)
    print(msg.replace('; ', '\n'))
    for b in bad[:40]:
        print('  failed', *b, sep=' | ')
    C.log('India government summaries', 'data.gov.in', 'partial' if bad else 'ok', msg[:400])
