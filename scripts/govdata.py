#!/usr/bin/env python3
"""Indian government datasets from data.gov.in, kept as published in archive/in/gov/.

The list is scripts/govdata_sets.json. Needs DATA_GOV_IN_KEY (a repository secret); without it nothing is read.
Each run reads what is due, oldest first, until its time is up, and carries on next time. A dataset that fails,
or comes back empty or much shorter than before, keeps its last good copy.
"""
import concurrent.futures as cf
import datetime as dt
import json
import os
import sys
import time
import urllib.parse

import common as C

KEY = os.environ.get('DATA_GOV_IN_KEY', '').strip()
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(C.ROOT, 'archive', 'in', 'gov')
API = 'https://api.data.gov.in/resource/'
EVERY = {'live': 2, 'big': 30, 'table': 60}  # days between readings
PAGE, MOST = 1000, 20000
C.HOST_GIVE_UP = 15  # a few withdrawn datasets in a row do not mean the site is down


def ask(rid, offset, limit):
    q = urllib.parse.urlencode({'api-key': KEY, 'format': 'json', 'offset': offset, 'limit': limit})
    r = json.loads(C.http_get(f'{API}{rid}?{q}', tries=2, timeout=45))
    if r.get('status') != 'ok' or 'records' not in r:
        raise ValueError(C.scrub(str(r.get('message') or r.get('error') or 'no records'))[:120])
    return r


def read(s):
    first = ask(s['id'], 0, 5 if s['kind'] == 'big' else PAGE)
    rows, total = first['records'], int(first.get('total') or 0)
    if s['kind'] != 'big':
        if total > MOST:
            raise ValueError(f'{total} rows, too many to keep')
        while len(rows) < total:
            more = ask(s['id'], len(rows), PAGE)['records']
            if not more:
                break
            rows += more
        if not rows or len(rows) < total:
            raise ValueError(f'{len(rows)} of {total} rows')
    cols = [f['id'] for f in first.get('field') or []] or sorted({k for r in rows for k in r})
    return {'title': first.get('title') or s['t'], 'by': s['by'], 'kind': s['kind'], 'updated': first.get('updated_date'), 'total': total,
            'names': [f['name'] for f in first.get('field') or []] or cols, 'cols': cols, 'rows': [[r.get(c) for c in cols] for r in rows]}


def refresh(budget=600):
    if not KEY:
        return 'no DATA_GOV_IN_KEY: nothing read', []
    os.makedirs(OUT, exist_ok=True)
    now, t0, due, sets = dt.datetime.now(dt.timezone.utc), time.time(), [], json.load(open(os.path.join(HERE, 'govdata_sets.json')))['sets']
    for s in sets:
        try:
            age = (now - dt.datetime.fromisoformat(json.load(open(os.path.join(OUT, s['id'] + '.json')))['asked'])).total_seconds() / 86400
        except Exception:
            age = 999
        if age >= EVERY[s['kind']] - .2:
            due.append((s['kind'] != 'live', -age, s['id'], s))
    done, bad = [], []

    def go(x):
        s, p = x[3], os.path.join(OUT, x[2] + '.json')
        if time.time() - t0 > budget:
            return
        try:
            new = read(s)
            old = json.load(open(p)) if os.path.exists(p) else None
            if old and s['kind'] != 'big' and len(new['rows']) < .7 * len(old['rows']):
                raise ValueError(f"{len(new['rows'])} rows against {len(old['rows'])} before")
            new['asked'] = now.isoformat(timespec='seconds')
            json.dump(new, open(p + '.part', 'w'), ensure_ascii=False, separators=(',', ':'))
            os.replace(p + '.part', p)
            done.append(s['id'])
        except Exception as e:
            bad.append((s['id'], s['t'][:70], C.scrub(f'{type(e).__name__}: {e}')[:140]))
    with cf.ThreadPoolExecutor(3) as ex:
        list(ex.map(go, sorted(due, key=lambda x: x[:3])))
    return f'{len(done)} of {len(due)} due read, {len(sets)} on the list, {len(bad)} failed, {time.time() - t0:.0f}s', bad


if __name__ == '__main__':
    msg, bad = refresh(int(sys.argv[1]) if len(sys.argv) > 1 else 600)
    print(msg)
    for b in bad:
        print('  failed', *b, sep=' | ')
    C.log('India government data', 'data.gov.in', 'partial' if bad else 'ok', msg)
