"""Transport: ships through chokepoints, port calls, freight rates, forward freight and air cargo.

Every figure comes from a page or file its publisher leaves open without a login:
  IMF PortWatch      ships through 28 chokepoints and calls at about 2,000 ports, from ship transponders (AIS)
  UNCTADstat         fleet by ship type, connectivity by country and port, time in port, container throughput
  Shanghai Shipping Exchange   container, tanker and dry-bulk indexes and rates shown without a login
  Freightos          today's FBX and FAX values, quoted with credit and a link as its data terms allow
  INE (Shanghai)     daily settlement prices of the China-Europe container futures
  Amplify ETFs       published holdings of two funds that own freight futures; price = value / quantity
  IATA               headline growth and load factors from the monthly air cargo report
  FRED               official US price and volume series for sea and air freight
The Baltic Exchange, CME and SGX refuse automated reading or license their numbers, so they are not read; the
page says so and links to them. Sources that publish only today's value build up a history here day by day.
"""
import csv
import datetime as dt
import html
import io
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor

import common as C

DIR = os.path.join(C.ARCH, 'transport')
BOT = {'User-Agent': 'us-macro-dashboard research bot (+https://github.com/advait-pro/us-macro-dashboard-v12)'}
TYPES = ['container', 'dry_bulk', 'general_cargo', 'roro', 'tanker']
HUB = 'https://hub.arcgis.com/api/v3/datasets/{}_0/downloads/data?format=csv&spatialRefId=4326&where=1%3D1'
CHOKE_ID, PORTDB_ID = '3da2b9ca97684916b75c4013f95d18ab', 'acc668d199d1472abaaf2467133d4ca4'
PORTS_Q = 'https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Ports_Data/FeatureServer/0/query?'
CHOKE_LL = {1: (32.4, 30.5), 2: (-79.7, 9.1), 3: (29.1, 41.1), 4: (43.3, 12.6), 5: (101.0, 2.9), 6: (56.5, 26.6), 7: (18.5, -35.2), 8: (-5.6, 35.95),
            9: (1.4, 51.0), 10: (12.7, 55.9), 11: (119.8, 24.6), 12: (129.6, 34.6), 13: (140.5, 41.4), 14: (121.0, 20.2), 15: (115.8, -8.7), 16: (125.0, -8.5),
            17: (120.9, 38.5), 18: (142.2, -10.6), 19: (105.8, -6.0), 20: (118.3, -1.5), 21: (-70.8, -53.5), 22: (-85.8, 21.7), 23: (-74.0, 20.0),
            24: (-67.9, 18.4), 25: (117.0, 7.6), 26: (-169.0, 65.8), 27: (120.5, 12.5), 28: (36.5, 45.3)}
FRED = {'PCU483111483111': 'Deep sea freight, US producer price index', 'PCU481112481112': 'Air freight, US producer price index',
        'IC131': 'Air freight into the US, price index', 'AIRRTMFM': 'Freight and mail flown by US airlines, revenue ton-miles',
        'DJFUELUSGULF': 'Jet fuel, US Gulf Coast, $ a gallon', 'PCOALAUUSDM': 'Coal, Australia, $ a tonne', 'FRGSHPUSM649NCIS': 'Cass freight shipments index'}


def path(name):
    return os.path.join(C.ensure(DIR), name)


def get(url, **kw):
    return C.http_get(url, headers=BOT, **kw)


def proj(lon, lat):
    """the Natural Earth projection of site/data/world-map.json (tools/trade/build_world_trade.py)"""
    def f(lo, la):
        x, p = math.radians(lo), math.radians(la)
        q = p * p
        return (x * (0.8707 - 0.131979 * q + q ** 4 * (-0.013791 + q * (0.003971 - 0.001529 * q))),
                p * (1.007226 + q * (0.015085 + q ** 3 * (-0.044475 + 0.028874 * q - 0.005916 * q * q))))
    k = 1000 / (2 * f(180, 0)[0])
    x, y = f(lon, lat)
    return [round(500 + x * k, 2), round((f(0, 84)[1] - y) * k, 2)]


def rows_of(name):
    p = path(name)
    if not os.path.exists(p):
        return []
    with open(p, newline='', encoding='utf-8') as f:
        return list(csv.reader(f))[1:]


def save_rows(name, head, rows, key):
    """merge rows into an archive file; the first `key` columns identify a row and a newer value wins"""
    d = {tuple(r[:key]): r for r in rows_of(name)}
    for r in rows:
        d[tuple(str(x) for x in r[:key])] = [str(x) for x in r]
    with open(path(name), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(head)
        w.writerows(d[k] for k in sorted(d))
    return [d[k] for k in sorted(d)]


# ---------- ships through chokepoints ----------
def chokes():
    text = get(HUB.format(CHOKE_ID), timeout=90).decode('utf-8-sig')
    names, day = {}, {}
    for r in csv.DictReader(io.StringIO(text)):
        i, d = int(r['portid'].replace('chokepoint', '')), r['date'].replace('/', '-')
        names[i] = r['portname']
        day.setdefault(i, {})[d] = ([int(float(r['n_' + t] or 0)) for t in TYPES], [float(r['capacity_' + t] or 0) for t in TYPES])
    if len(names) < 20:
        raise ValueError(f'only {len(names)} chokepoints')
    last = max(max(v) for v in day.values())
    # weeks end on the weekday of the last reading, so the newest week is always a full one
    end, weeks = dt.date.fromisoformat(last), []
    while end - dt.timedelta(6) >= dt.date(2019, 1, 1):
        weeks.append(end)
        end -= dt.timedelta(7)
    weeks.reverse()
    out = {}
    for i, v in sorted(day.items()):
        n, cap = [[] for _ in TYPES], [[] for _ in TYPES]
        for w in weeks:
            got = [v[k] for k in ((w - dt.timedelta(j)).isoformat() for j in range(7)) if k in v]
            for t in range(5):
                n[t].append(sum(g[0][t] for g in got) if len(got) >= 6 else None)
                cap[t].append(round(sum(g[1][t] for g in got) / 1e6, 2) if len(got) >= 6 else None)
        days = sorted(v)[-60:]
        out[str(i)] = {'name': names[i], 'xy': proj(*CHOKE_LL[i]) if i in CHOKE_LL else None, 'n': n, 'cap': cap, 'days': [[d, v[d][0]] for d in days]}
    C.log('Transport', 'PortWatch chokepoints', 'ok', f'{len(out)} chokepoints to {last}')
    return {'last': last, 'types': TYPES, 'weeks': [w.isoformat() for w in weeks], 'c': out}


# ---------- port calls ----------
def port_list():
    text = get(HUB.format(PORTDB_ID), timeout=60).decode('utf-8-sig')
    rows = [[r['portid'], r['portname'], r['country'], r['ISO3'], round(float(r['lon']), 3), round(float(r['lat']), 3), r['LOCODE'].replace(' ', ''),
             *(int(float(r[k] or 0)) for k in ('vessel_count_container', 'vessel_count_dry_bulk', 'vessel_count_general_cargo', 'vessel_count_RoRo', 'vessel_count_tanker')),
             *(r[k].strip() for k in ('industry_top1', 'industry_top2', 'industry_top3'))] for r in csv.DictReader(io.StringIO(text))]
    if len(rows) < 1500:
        raise ValueError(f'only {len(rows)} ports')
    return save_rows('ports.csv', ['id', 'name', 'country', 'iso', 'lon', 'lat', 'locode', *TYPES, 'top1', 'top2', 'top3'], rows, 1)


FIELDS = [f'{a}_{t}' for a in ('portcalls', 'import', 'export') for t in TYPES]


def month_file(y, m):
    return os.path.join(C.ensure(path('port_months')), f'{y}-{m:02d}.csv')


def write_month(y, m, rows):
    with open(month_file(y, m), 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['portid', *FIELDS])
        for r in sorted(rows, key=lambda r: r[0]):
            if any(r[1:]):
                w.writerow([r[0].replace('port', ''), *(int(v) for v in r[1:])])


def port_months(last, budget):
    """Monthly totals by port. PortWatch's server has a shared per-minute limit and is often full, so this asks
    slowly (a request longer than 2,048 characters is answered "not found"), keeps what it gets, and picks up the missing months on the next run."""
    stats = json.dumps([{'statisticType': 'sum', 'onStatisticField': f, 'outStatisticFieldName': f's{i}'} for i, f in enumerate(FIELDS)], separators=(',', ':'))
    y, m = int(last[:4]), int(last[5:7])
    want, now = [], (y, m)
    while (y, m) >= (2019, 1):
        # the newest two months are still filling in
        fresh = os.path.exists(month_file(y, m)) and not ((now[0] - y) * 12 + now[1] - m < 2)
        if not fresh:
            want.append((y, m))
        y, m = (y - 1, 12) if m == 1 else (y, m - 1)
    t0, got = time.time(), 0
    for y, m in want:
        rows, off = [], 0
        while time.time() - t0 < budget:
            try:
                d = json.loads(get(PORTS_Q + urllib.parse.urlencode({'where': f'year={y} AND month={m}', 'groupByFieldsForStatistics': 'portid', 'outStatistics': stats,
                                                                       'orderByFields': 'portid', 'resultOffset': off, 'resultRecordCount': 1000, 'cacheHint': 'true', 'f': 'json'}, safe='{}[]:,'), tries=1, timeout=60))
            except Exception as e:
                d = {'error': str(e)}
            if 'error' in d:
                time.sleep(20)
                continue
            f = [x['attributes'] for x in d['features']]
            rows += [[x['portid'], *(round(x[f's{i}'] or 0) for i in range(len(FIELDS)))] for x in f]
            off += len(f)
            if len(f) < 1000:
                write_month(y, m, rows)
                got += 1
                break
            time.sleep(1.5)
        if time.time() - t0 >= budget:
            break
    have = len([x for x in os.listdir(C.ensure(path('port_months'))) if x.endswith('.csv')])
    C.log('Transport', 'PortWatch port calls', 'ok' if got or not want else 'stale', f'{got} of {len(want)} wanted months read, {have} held')


def ports(meta, pl):
    """one file per country, and an index with the last year against the year before"""
    files = sorted(x[:-4] for x in os.listdir(C.ensure(path('port_months'))) if x.endswith('.csv'))
    # only the unbroken run of months up to the newest one
    run = files[-1:]
    for f in reversed(files[:-1]):
        y, m = map(int, run[0].split('-'))
        if f != (f'{y - 1}-12' if m == 1 else f'{y}-{m - 1:02d}'):
            break
        run.insert(0, f)
    n = len(run)
    by = {}
    for i, f in enumerate(run):
        with open(os.path.join(path('port_months'), f + '.csv'), newline='') as fh:
            for r in list(csv.reader(fh))[1:]:
                by.setdefault('port' + r[0], [[0] * n for _ in FIELDS])
                for k, v in enumerate(r[1:]):
                    by['port' + r[0]][k][i] = int(v)
    # the newest month is complete only when the daily data runs past its end
    last = meta['last']
    full = n if n and run[-1] < last[:7] else n - 1
    index, country = [], {}
    for p in pl:
        s = by.get(p[0])
        calls = [int(x) for x in p[7:12]]
        yr = prv = tyr = tpr = None
        if s and full >= 12:
            tot = lambda a, b, ks: sum(sum(s[k][a:b]) for k in ks)  # noqa: E731
            yr, tyr = tot(full - 12, full, range(5)), tot(full - 12, full, range(5, 15))
            if full >= 24:
                prv, tpr = tot(full - 24, full - 12, range(5)), tot(full - 24, full - 12, range(5, 15))
            calls = [sum(s[k][full - 12:full]) for k in range(5)]
        index.append([p[0].replace('port', ''), p[1], p[3], *proj(float(p[4]), float(p[5])), calls, yr, prv, None if tyr is None else round(tyr / 1e6, 2), None if tpr is None else round(tpr / 1e6, 2), p[6], [x for x in p[12:15] if x]])
        if s:
            country.setdefault(p[3], {})[p[0].replace('port', '')] = [s[k] if k < 5 else [round(v / 1000) for v in s[k]] for k in range(15)]
    C.ensure(os.path.join(C.SITE_DATA, 'transport'))
    for iso, ps in country.items():
        C.write_json(f'transport/{iso}.json', {'m0': run[0], 'n': n, 'full': full, 'ports': ps})
    names = {p[3]: p[2] for p in pl}
    world = [[sum(s[k][i] for s in by.values()) for i in range(n)] for k in range(15)] if n else None
    if world:
        world = [w if k < 5 else [round(v / 1e6, 1) for v in w] for k, w in enumerate(world)]
    return {'m0': run[0] if run else None, 'n': n, 'full': full if n else 0, 'counted': 'the last 12 full months' if full >= 12 else 'PortWatch\'s port list', 'countries': names, 'ports': sorted(index, key=lambda r: -sum(r[5])), 'world': world}


# ---------- UNCTAD ----------
def unctad(code):
    base = f'https://unctadstat-api.unctad.org/api/reportMetadata/{code}/'
    f = C.get_json(base + 'bulkDownloadFiles')[0]
    raw = get(f'{base}bulkfile/{f["fileId"]}', timeout=90)
    with tempfile.TemporaryDirectory() as tmp:
        a = os.path.join(tmp, 'a.7z')
        open(a, 'wb').write(raw)
        exe = shutil.which('7z') or shutil.which('7za')
        if exe:
            subprocess.run([exe, 'x', '-y', f'-o{tmp}/x', a], check=True, capture_output=True)
        else:
            import py7zr
            with py7zr.SevenZipFile(a) as z:
                z.extractall(tmp + '/x')
        name = next(x for x in os.listdir(tmp + '/x') if x.endswith('.csv'))
        with open(f'{tmp}/x/{name}', encoding='utf-8-sig') as fh:
            return list(csv.DictReader(fh))


def num(v, nd=2):
    try:
        return round(float(v), nd)
    except (TypeError, ValueError):
        return None


def connectivity():
    idx = 'Index (average Q1 2023 = 100)'
    out = {}
    L = [r for r in unctad('US.LSCI') if r['Economy'].isdigit() and len(r['Economy']) == 3]
    q = sorted({r['Quarter'] for r in L})
    q = [x for x in q if x >= '2015Q01']
    s = {}
    for r in L:
        if r['Quarter'] in q:
            s.setdefault(r['Economy Label'], {})[r['Quarter']] = num(r[idx], 1)
    top = sorted((k for k in s if s[k].get(q[-1])), key=lambda k: -s[k][q[-1]])
    out['lsci'] = {'q': q, 's': {k: [s[k].get(x) for x in q] for k in top[:60]}}
    P = [r for r in unctad('US.PLSCI') if r['Quarter'] >= '2019Q01']
    qp, port = sorted({r['Quarter'] for r in P}), {}
    for r in P:
        port.setdefault(r['Port'], {})[r['Quarter']] = num(r[idx], 1)
    out['plsci'] = {'q': qp, 's': {k: [v.get(x) for x in qp] for k, v in port.items() if v.get(qp[-1])}}
    fleet = {}
    for r in unctad('US.MerchantFleet'):
        if r['Economy Label'] == 'World' and int(r['Year']) >= 2005:
            fleet.setdefault(r['ShipType Label'], []).append([int(r['Year']), num(r['Thousands of dead weight tons'], 0), num(r['Number of ships'], 0), num(r['Average age of vessels (years)'], 1)])
    out['fleet'] = {k: sorted(v) for k, v in fleet.items()}
    tip = {}
    for r in unctad('US.PortCalls'):
        v = num(r['Median time in port (days)'], 3)
        if v is not None:
            tip.setdefault(r['Economy Label'], {}).setdefault(r['CommercialMarket Label'], []).append([int(r['Year']), v])
    out['timeInPort'] = tip
    teu, wt = {}, []
    for r in unctad('US.ContPortThroughput'):
        v = num(r['TEU (Twenty foot Equivalent Unit)'], 0)
        if v is None:
            continue
        if r['Economy Label'] == 'World':
            wt.append([int(r['Year']), round(v / 1e6, 1)])
        elif len(r['Economy']) == 3:
            teu.setdefault(r['Economy Label'], []).append([int(r['Year']), round(v / 1e6, 2)])
    out['teu'] = {'world': sorted(wt), 'top': dict(sorted(((k, sorted(v)) for k, v in teu.items()), key=lambda x: -x[1][-1][1])[:15])}
    sea = {}
    for r in unctad('US.SeaborneTrade'):
        if r['Economy Label'] == 'World' and r['CargoType'] in ('11', '12', '13'):
            sea.setdefault(r['CargoType Label'], []).append([int(r['Year']), num(float(r['Metric tons in thousands'] or 0) / 1000, 0)])
    out['sea'] = {k: sorted(v) for k, v in sea.items()}
    if not (out['fleet'] and out['teu']['world'] and out['sea']):
        raise ValueError('a UNCTAD table no longer has a World row')
    C.log('Transport', 'UNCTAD maritime tables', 'ok', f'connectivity to {q[-1]}, {len(out["plsci"]["s"])} ports')
    return out


# ---------- freight rates ----------
SSE = {'scfi': 'SCFI', 'ccfi': 'CCFI', 'scfis': 'SCFIS', 'ctfi': 'CTFI', 'cdfi': 'CDFI', 'fdi': 'FDI', 'cicfi': 'CICFI', 'seafi': 'SEAFI', 'cbfi': 'CBFI'}


def sse():
    rows, meta, dead = [], C.read_json('transport-rates.json', {}).get('sseMeta') or {}, []
    for k in SSE:
        try:
            d = C.get_json('https://en.sse.net.cn/currentIndex?indexName=' + k, headers=BOT)['data']
        except Exception:
            dead.append(k)
            continue
        for x in d['lineDataList']:
            p, code = x['properties'], x['dataItemTypeName']
            meta[code] = {'i': k, 'n': re.sub(r'\s+', ' ', p.get('lineName_EN') or p.get('lineName_ZH') or code).strip(), 'u': p.get('unit_EN') or 'Point', 'ship': p.get('shipType_EN') or '', 'size': p.get('cargoVolume_EN') or '',
                          'w': x['currentContent'] is None}
            for day, v in ((d['lastDate'], x['lastContent']), (d['currentDate'], x['currentContent'])):
                if v is not None and day:
                    rows.append([code, day, round(v, 4)])
    if not rows:
        raise ValueError('nothing read')
    allr = save_rows('sse.csv', ['item', 'date', 'value'], rows, 2)
    s = {}
    for c, d, v in allr:
        s.setdefault(c, []).append([d, float(v)])
    C.log('Transport', 'Shanghai Shipping Exchange', 'ok', f'{len(s)} rates' + (f'; not read: {", ".join(dead)}' if dead else ''))
    return s, meta


FBX = {'FBX': ('freightos-baltic-index-global-container-pricing-index', 'Global container index'), 'FBX01': ('fbx-01-china-to-north-america-west-coast', 'China/East Asia to US West Coast'),
       'FBX02': ('fbx-02-north-america-west-coast-to-china', 'US West Coast to China/East Asia'), 'FBX03': ('fbx-03-china-to-north-america-east-coast', 'China/East Asia to US East Coast'),
       'FBX04': ('fbx-04-north-america-east-coast-to-china', 'US East Coast to China/East Asia'), 'FBX11': ('fbx-11-china-to-northern-europe', 'China/East Asia to North Europe'),
       'FBX12': ('fbx-12-northern-europe-to-china', 'North Europe to China/East Asia'), 'FBX13': ('fbx-13-china-to-mediterranean', 'China/East Asia to Mediterranean'),
       'FBX14': ('fbx-14-mediterranean-to-china', 'Mediterranean to China/East Asia'), 'FBX21': ('fbx-21-north-america-east-coast-to-northern-europe', 'US East Coast to North Europe'),
       'FBX22': ('fbx-22-northern-europe-to-north-american-east-coast', 'North Europe to US East Coast'), 'FBX24': ('fbx-24-europe-to-south-america-east-coast', 'Europe to South America East Coast'),
       'FBX26': ('fbx-26-europe-to-south-america-west-coast', 'Europe to South America West Coast'), 'FAX': ('fax-global-freightos-air-index', 'Global air freight index')}


def freightos():
    why = []

    def one(k):
        base = 'https://terminal.freightos.com/' if k == 'FBX' else 'https://www.freightos.com/enterprise/terminal/'
        url = base + FBX[k][0] + '/'
        try:
            t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<(script|style).*?</\1>|<[^>]+>', ' ', get(url, tries=2).decode('utf-8', 'ignore'), flags=re.S)))
            v = re.search(r'Current F[BA]X\s*\$\s*([\d,]+\.?\d*)', t)
            if not v:
                why.append(f'no price on a page of {len(t)} characters')
            return k, url, float(v.group(1).replace(',', '')) if v else None
        except Exception as e:
            why.append(f'{type(e).__name__}: {str(e)[:80]}')
            return k, url, None
    with ThreadPoolExecutor(3) as ex:
        got = list(ex.map(one, FBX))
    day = C.now_utc().date().isoformat()
    ok = [[k, day, v] for k, _, v in got if v]
    if len(ok) < 5:
        raise ValueError(f'only {len(ok)} lanes read ({why[0] if why else "no reason given"})')
    s = {}
    for c, d, v in save_rows('freightos.csv', ['item', 'date', 'value'], ok, 2):
        s.setdefault(c, []).append([d, float(v)])
    C.log('Transport', 'Freightos FBX and FAX', 'ok', f'{len(ok)} of {len(FBX)} read')
    return {k: {'name': FBX[k][1], 'url': u, 'v': s[k]} for k, u, _ in got if k in s}


# ---------- forward curves ----------
def ine(budget):
    """China-Europe container futures (EC), $ settled on the SCFIS Europe index; index points"""
    have = {r[0] for r in rows_of('ine_ec.csv')} | {r[0] for r in rows_of('ine_closed.csv')}
    today, d, want = C.now_utc().date(), dt.date(2023, 8, 18), []
    while d <= today:
        if d.weekday() < 5 and (d.isoformat() not in have or (today - d).days < 2):
            want.append(d)
        d += dt.timedelta(1)

    def one(day):
        try:
            j = C.get_json(f'https://www.ine.cn/data/tradedata/future/dailydata/kx{day:%Y%m%d}.dat', headers=BOT, tries=1)
            return day, [[day.isoformat(), '20' + x['DELIVERYMONTH'][:2] + '-' + x['DELIVERYMONTH'][2:], x['SETTLEMENTPRICE'], x['OPENINTEREST'] or 0, x['VOLUME'] or 0]
                         for x in j['o_curinstrument'] if x['PRODUCTGROUPID'].strip() == 'ec' and re.fullmatch(r'\d{4}', x['DELIVERYMONTH']) and x['SETTLEMENTPRICE'] not in ('', None)]
        except Exception as e:
            return day, 'closed' if getattr(e, 'code', 0) == 404 else None
    t0, rows, closed = time.time(), [], []
    want.sort(reverse=True)
    for i in range(0, len(want), 30):
        if time.time() - t0 > budget:
            break
        with ThreadPoolExecutor(3) as ex:
            for day, r in ex.map(one, want[i:i + 30]):
                if r and r != 'closed':
                    rows += r
                elif r == 'closed' and (today - day).days > 5:
                    closed.append([day.isoformat()])
        C.HOST_FAILS.pop('www.ine.cn', None)
    if closed:
        save_rows('ine_closed.csv', ['date'], closed, 1)
    allr = save_rows('ine_ec.csv', ['date', 'month', 'settle', 'oi', 'volume'], rows, 2)
    if not allr:
        raise ValueError('no curve')
    by = {}
    for d, m, p, oi, v in allr:
        by.setdefault(d, []).append([m, float(p), int(float(oi))])
    days = sorted(by)
    C.log('Transport', 'INE container futures', 'ok', f'{len(days)} days to {days[-1]}')
    return by


FUNDS = {'BWET': ('bwet', 1000, '$ a tonne'), 'BDRY': ('bdry', 1, '$ a day')}
MON = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}


def funds():
    """Freight futures held by two listed funds. A tanker lot is 1,000 tonnes and a dry-bulk lot is one day,
    so value / (lots x lot size) is the settlement price the fund was valued at."""
    rows = []
    for t, (slug, lot, _) in FUNDS.items():
        s = get(f'https://amplifyetfs.com/{slug}/', tries=2).decode('utf-8', 'ignore')
        s = s[s.find('Top 10 Holdings'):]
        d = re.search(r'Data as of\s*(?:<[^>]+>\s*)*(\d\d)/(\d\d)/(\d{4})', s)
        day = f'{d.group(3)}-{d.group(1)}-{d.group(2)}' if d else C.now_utc().date().isoformat()
        for r in re.findall(r'<tr[^>]*>(.*?)</tr>', s, re.S)[:14]:
            c = [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', x))).strip() for x in re.findall(r'<td[^>]*>(.*?)</td>', r, re.S)]
            m = re.match(r'(TD3C|TD20|Capesize|Panamax|Supramax).* ([A-Z][a-z]{2}) (\d\d)$', c[0]) if len(c) == 6 else None
            if m:
                q, v = float(c[4].replace(',', '')), float(re.sub(r'[$,]', '', c[5]))
                if q > 0:
                    rows.append([day, m.group(1), f'20{m.group(3)}-{MON[m.group(2)]:02d}', round(v / q / lot, 3), int(q)])
    if not rows:
        raise ValueError('no freight futures found on the fund pages')
    by = {}
    for d, c, m, p, q in save_rows('fund_ffa.csv', ['date', 'contract', 'month', 'price', 'lots'], rows, 3):
        by.setdefault(c, {}).setdefault(d, []).append([m, float(p)])
    C.log('Transport', 'Freight futures held by BWET and BDRY', 'ok', f'{len(rows)} contracts')
    return by


def fund_prices():
    out = {}
    for t in FUNDS:
        try:
            d = C.get_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{t}?range=10y&interval=1d')['chart']['result'][0]
            new = {dt.date.fromisoformat(x): round(v, 3) for x, v, _ in C.daily_bars(d)}
            ser = C.merge_series('TRANSPORT_' + t, new)
        except Exception as e:
            C.log('Transport', t + ' fund price', 'stale', str(e)[:100])
            ser = C.read_series('TRANSPORT_' + t)
        out[t] = [[d.isoformat(), v] for d, v in sorted(ser.items()) if v is not None]
    return out


# ---------- air cargo ----------
REGIONS = ['Africa', 'Asia Pacific', 'Europe', 'Latin America and Caribbean', 'Middle East', 'North America']
MONTHS = 'january february march april may june july august september october november december'.split()


def pdf_text(raw):
    # needs poppler's pdftotext: the Python PDF readers lose the layout of the table
    with tempfile.NamedTemporaryFile(suffix='.pdf') as f:
        f.write(raw)
        f.flush()
        return subprocess.run(['pdftotext', '-layout', f.name, '-'], capture_output=True, text=True, check=True).stdout


def iata_table(t):
    """[area, CTK growth, ACTK growth, change in load factor, load factor] for the month: the total and six regions"""
    L = t.split('\n')
    at = [i for i, x in enumerate(L) if re.search(r'\bTOTAL\b', x)]
    if not at:
        return []
    nums = []
    for x in L[at[-1]:at[-1] + 60]:
        n = [float(v) for v in re.findall(r'(?<![\d.])-?\d+\.\d(?!\d)', x)]
        if len(n) >= 5:
            nums.append(n[1:5] if n[0] == 100.0 or len(n) % 2 else n[:4])
    if not nums or not 30 < nums[0][3] < 65:
        return []
    out = [['Total', *nums[0]]]
    if len(nums) >= 8 and all(25 < r[3] < 70 for r in nums[1:7]):
        out += [[a, *r] for a, r in zip(REGIONS, nums[1:7])]
    return out


def iata():
    have = {r[0] for r in rows_of('iata.csv')}
    today, rows = C.now_utc().date(), []
    y, m = 2024, 9
    while (y, m) < (today.year, today.month):
        k = f'{y}-{m:02d}'
        if k not in have:
            for slug in ('air-cargo-market-analysis', 'air-cargo-monthly-analysis'):
                try:
                    raw = get(f'https://www.iata.org/en/iata-repository/publications/economic-reports/{slug}-{MONTHS[m - 1]}-{y}/', tries=1)
                except Exception:
                    continue
                if raw[:4] == b'%PDF':
                    rows += [[k, *r] for r in iata_table(pdf_text(raw))]
                    break
            C.HOST_FAILS.pop('www.iata.org', None)
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    by = {}
    for k, a, *v in save_rows('iata.csv', ['month', 'area', 'ctk_yoy', 'actk_yoy', 'clf_chg', 'clf'], rows, 2):
        by.setdefault(a, []).append([k, *map(float, v)])
    if not by.get('Total'):
        raise ValueError('no report read')
    C.log('Transport', 'IATA air cargo', 'ok', f'{len(by["Total"])} months to {by["Total"][-1][0]}')
    return by


# ---------- everything ----------
def build(offline=False, fred=None, budget=240):
    def step(name, f, *a):
        if offline:
            return None
        try:
            return f(*a)
        except Exception as e:
            C.log('Transport', name, 'FAILED', f'{type(e).__name__}: {str(e)[:160]}; last figures kept')
            return None
    ck = step('PortWatch chokepoints', chokes)
    if ck:
        C.write_json('transport-chokes.json', ck)
    ck = ck or C.read_json('transport-chokes.json')
    pl = step('PortWatch port list', port_list) or rows_of('ports.csv')
    if ck and pl:
        step('PortWatch port calls', port_months, ck['last'], budget)
        C.write_json('transport-ports.json', ports(ck, pl))
    old = C.read_json('transport-rates.json', {})
    un = step('UNCTAD maritime tables', connectivity)
    if un:
        C.write_json('transport-unctad.json', un)
    out = dict(old)
    r = step('Shanghai Shipping Exchange', sse)
    if r:
        out['sse'], out['sseMeta'] = r
    for key, name, f, a in (('fbx', 'Freightos', freightos, ()), ('ec', 'INE container futures', ine, (budget,)), ('ffa', 'Freight futures held by funds', funds, ()), ('iata', 'IATA', iata, ())):
        v = step(name, f, *a)
        if v:
            out[key] = v
    if not offline:
        out['funds'] = fund_prices()
        fr = fred(list(FRED), False, 'Transport', '1988-01-01') if fred else {}
        out['fred'] = {k: {'name': n, 'v': [[d.isoformat(), v] for d, v in sorted((fr.get(k) or C.read_series(k)).items()) if v is not None and d.year >= 1990]} for k, n in FRED.items()}
        # the jet fuel series is daily; one reading a week is enough for the page
        out['fred']['DJFUELUSGULF']['v'] = out['fred']['DJFUELUSGULF']['v'][::-5][::-1]
        out['generated'] = C.now_utc().isoformat(timespec='minutes')
        C.write_json('transport-rates.json', out)
