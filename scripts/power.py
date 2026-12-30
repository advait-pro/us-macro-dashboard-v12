"""US power and utilities. Builds site/data/power.json (totals, owners, rates, reliability, history),
site/data/power-map.json (plants, planned units), site/data/power-lines.json (high-voltage lines) and site/data/power-areas.json
(counties and the utilities that serve them).

Every number is published by EIA, except the ones worked out here and labelled so on the page:
  plant load factor = a plant's net generation in the year / (its net summer capacity x hours in the year), the way EIA works it out,
  owners' capacity  = each unit's nameplate capacity x the share EIA lists for that owner.

Sources (none needs a key)
  EIA-860M, monthly: every generator of 1 MW or more, operating, planned and retired, with coordinates.
  EIA-860, yearly: owners of jointly owned units.
  EIA-923, yearly: net generation by plant.
  EIA-861, yearly: utilities, the counties they serve, prices by state, outages by state.
  EIA-861M, monthly: electricity sold to businesses, by state.
  IM3 Data Center Atlas (Pacific Northwest National Laboratory, from OpenStreetMap; ODbL): data centers.
  City of Phoenix: water and sewer bills in 29 cities, once a year.
  EIA Monthly Energy Review: generation by source, sales and prices, month by month.
  HIFLD (US government) transmission lines, last edited 2023. Census Bureau county outlines.
"""
import calendar
import collections
import csv
import datetime as dt
import io
import json
import math
import re
import time
import unicodedata
import urllib.parse
import zipfile

import common as C
from common import log, http_get

EIA = 'https://www.eia.gov'
B = EIA + '/electricity/data'
LINES = 'https://services1.arcgis.com/Hp6G80Pky0om7QvQ/arcgis/rest/services/Electric_Power_Transmission_Lines/FeatureServer/0'
COUNTIES = 'https://www2.census.gov/geo/tiger/GENZ2021/shp/cb_2021_us_county_20m.zip'
FUELS = ['gas', 'coal', 'nuclear', 'wind', 'solar', 'hydro', 'storage', 'oil', 'other']
MONTHS = [m.lower() for m in calendar.month_name[1:]]


def fuel(tech):
    t = (tech or '').lower()
    for k, words in (('storage', ('batter', 'pumped', 'flywheel', 'compressed air')), ('gas', ('natural gas',)), ('coal', ('coal',)), ('nuclear', ('nuclear',)),
                     ('wind', ('wind',)), ('solar', ('solar',)), ('hydro', ('hydro',)), ('oil', ('petroleum',))):
        if any(w in t for w in words):
            return k
    return 'other'


def num(v):
    return v if isinstance(v, (int, float)) else None


def table(ws, key):
    """Rows of a sheet as dicts, from the first row that holds the column name `key`."""
    head = None
    for r in ws.iter_rows(values_only=True):
        if head is None:
            names = [re.sub(r'\s+', ' ', str(x)).strip() if x is not None else '' for x in r]
            if key in names:
                head = names
            continue
        if r and r[0] is not None:
            yield dict(zip(head, r))


def book(data):
    import openpyxl
    return openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)


def page_links(form):
    h = http_get(f'{B}/{form}/', timeout=60).decode('utf-8', 'replace')
    return re.findall(r'href="([^"]+\.(?:xlsx|zip))"', h)


def latest_month():
    """The newest monthly inventory that is really there: EIA links the next file before it exists."""
    found = []
    for u in page_links('eia860m'):
        m = re.search(r'/([a-z]+)_generator(\d{4})\.xlsx', u)
        if m and m.group(1) in MONTHS:
            found.append((int(m.group(2)), MONTHS.index(m.group(1)) + 1, u))
    for y, mo, u in sorted(found, reverse=True)[:4]:
        try:
            data = http_get(EIA + u, tries=1, timeout=120)
            if data[:2] == b'PK':
                return f'{y}-{mo:02d}', data
        except Exception:
            pass
    raise RuntimeError('no monthly generator file could be read')


def latest_zip(form, pat):
    """The newest final yearly file: (year, zip)."""
    ys = sorted({(int(m.group(1)), u) for u in page_links(form) for m in [re.search(pat, u)] if m}, reverse=True)
    for y, u in ys[:3]:
        try:
            z = zipfile.ZipFile(io.BytesIO(http_get(f'{B}/{form}/{u}', tries=2, timeout=180)))
            if form != 'eia923' or any('_12_' in n and 'Final' in n for n in z.namelist()):
                return y, z
        except Exception:
            pass
    raise RuntimeError(f'no yearly file could be read for {form}')


def member(z, start):
    return book(z.read(next(n for n in z.namelist() if n.split('/')[-1].startswith(start) and n.endswith('.xlsx'))))


# ---------------------------------------------------------------- plants
def plants():
    import oilgas_geo as G
    asof, data = latest_month()
    b = book(data)
    P, units, plan, retire, gone = {}, [], {}, collections.defaultdict(float), collections.defaultdict(float)
    for sheet in ('Operating', 'Operating_PR'):
        for r in table(b[sheet], 'Plant ID'):
            mw = num(r.get('Nameplate Capacity (MW)'))
            if mw is None:
                continue
            f, pid = fuel(r['Technology']), r['Plant ID']
            p = P.setdefault(pid, {'id': pid, 'n': r['Plant Name'], 'st': r['Plant State'], 'co': r['County'], 'op': r['Entity Name'], 'ba': r.get('Balancing Authority Code'),
                                   'll': (num(r['Longitude']), num(r['Latitude'])), 'mw': collections.defaultdict(float), 'old': 0.0, 'y0': None})
            p['mw'][f] += mw
            y = r.get('Operating Year')
            if isinstance(y, int):
                p['y0'] = min(p['y0'] or y, y)
            units.append((pid, str(r['Generator ID']).strip(), r['Entity Name'], mw, f, y if isinstance(y, int) else None, num(r.get('Net Summer Capacity (MW)')) or mw))
            ry = r.get('Planned Retirement Year')
            if isinstance(ry, int):
                retire[ry, f] += mw
    for sheet in ('Planned', 'Planned_PR'):
        for r in table(b[sheet], 'Plant ID'):
            mw, y, m = num(r.get('Nameplate Capacity (MW)')), r.get('Planned Operation Year'), r.get('Planned Operation Month')
            if mw is None or not isinstance(y, int):
                continue
            f = fuel(r['Technology'])
            built = '(U)' in str(r['Status']) or '(V)' in str(r['Status']) or '(TS)' in str(r['Status'])
            k = (r['Plant ID'], f, y, m, built)
            q = plan.setdefault(k, {'n': r['Plant Name'], 'st': r['Plant State'], 'co': r['County'], 'op': r['Entity Name'], 'ba': r.get('Balancing Authority Code'), 'f': f, 'mw': 0.0,
                                    'on': f'{y}-{m:02d}' if isinstance(m, int) else str(y), 'b': int(built), 'll': (num(r['Longitude']), num(r['Latitude']))})
            q['mw'] += mw
    for r in table(b['Retired'], 'Plant ID'):
        mw, y = num(r.get('Nameplate Capacity (MW)')), r.get('Retirement Year')
        if mw is not None and isinstance(y, int):
            gone[y, fuel(r['Technology'])] += mw
    xy = lambda ll: G.project(*ll) if None not in ll else None
    for p in list(P.values()) + list(plan.values()):
        p['xy'] = xy(p.pop('ll'))
    return asof, P, units, list(plan.values()), retire, gone


def generation():
    """Net generation by plant (MWh) in the latest final year."""
    y, z = latest_zip('eia923', r'f923_(\d{4})\.zip')
    g = collections.defaultdict(float)
    ws = book(z.read(next(n for n in z.namelist() if 'Schedules_2_3_4_5' in n)))['Page 1 Generation and Fuel Data']
    head = None
    for r in ws.iter_rows(values_only=True):
        if head is None:
            if r and r[0] == 'Plant Id':
                head = next(i for i, x in enumerate(r) if x and re.sub(r'\s+', ' ', str(x)).startswith('Net Generation (Megawatthours)'))
            continue
        if num(r[head]) is not None and r[0] != 99999:   # 99999 is EIA's estimate for plants not in the sample
            g[r[0]] += r[head]
    return y, g


def shares():
    """{(plant, unit): [(owner, share)]} for jointly owned units."""
    y, z = latest_zip('eia860', r'(?<!archive/)xls/eia860(\d{4})\.zip')
    own = collections.defaultdict(list)
    for r in table(member(z, '4___Owner')['Ownership'], 'Ownership ID'):
        if num(r['Percent Owned']) is not None and r['Owner Name']:
            own[r['Plant Code'], str(r['Generator ID']).strip()].append((r['Owner Name'].strip(), r['Percent Owned']))
    return y, own


# ---------------------------------------------------------------- utilities
def norm(s):
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode()
    s = re.sub(r'[^a-z]', '', re.sub(r'\b(county|parish|borough|census area|municipality|city and)\b', '', str(s).lower().replace('saint ', 'st ').replace('ste. ', 'ste ')))
    return s


def utilities():
    y, z = latest_zip('eia861', r'f861(\d{4})\.zip')
    U = {}
    # the second file has the wire companies of Texas, whose customers buy from separate sellers
    rows = [r for f, s in (('Sales_Ult_Cust_2', 'States'), ('Delivery_Companies', 'Delivery Companies')) for r in member(z, f)[s].iter_rows(min_row=4, values_only=True)]
    for r in rows:
        if not r or not isinstance(r[1], (int, float)) or r[1] in (99999, 88888):
            continue
        if r[4] not in ('Bundled', 'Delivery'):   # each customer once: energy-only sellers use another firm's wires
            continue
        u = U.setdefault((int(r[1]), r[6]), {'id': int(r[1]), 'n': r[2], 'st': r[6], 'own': r[7], 'rr': 0, 'rs': 0, 'cust': 0, 'mwh': 0, 'deliv': 0, 'ba': r[8]})
        u['cust'] += num(r[23]) or 0
        u['mwh'] += num(r[22]) or 0
        if r[4] == 'Bundled':
            u['rr'] += num(r[9]) or 0
            u['rs'] += num(r[10]) or 0
        else:
            u['deliv'] = 1
    # small utilities fill in a short form: totals only, no split by kind of customer
    for r in table(member(z, 'Short_Form').worksheets[0], 'Utility Number'):
        if num(r['Total Customers']) and (int(r['Utility Number']), r['State']) not in U:
            U[int(r['Utility Number']), r['State']] = {'id': int(r['Utility Number']), 'n': r['Utility Name'], 'st': r['State'], 'own': r['Ownership'], 'rr': 0, 'rs': 0,
                                                       'cust': r['Total Customers'], 'mwh': num(r['Total Sales (MWh)']) or 0, 'deliv': 0, 'ba': r['BA Code']}
    names = {}
    for r in table(member(z, 'Service_Territory')['Counties_States'], 'Utility Number'):
        names.setdefault((r['State'], norm(r['County'])), set()).add((int(r['Utility Number']), r['Utility Name']))
    bills = {}
    ab = member(z, 'Average_Bill')
    for k in ('Residential', 'Commercial', 'Industrial'):
        for r in table(ab[k], 'State'):
            v = [num(x) for x in list(r.values())[1:5]]
            if v[2] is not None:
                bills.setdefault(r['State'].strip(), {})[k[:3].lower()] = [round(v[0]), round(v[1], 1), round(v[2], 2), round(v[3], 2)]
    rel = {}
    for r in member(z, 'Reliability')['State Totals'].iter_rows(min_row=4, values_only=True):
        if r and isinstance(r[1], str) and len(r[1]) == 2 and num(r[13]) is not None:
            rel[r[1]] = [round(r[13], 1), round(num(r[14]) or 0, 2)]
    return y, U, names, bills, rel


# ---------------------------------------------------------------- history
def mer(tbl):
    t = http_get(f'{EIA}/totalenergy/data/browser/csv.php?tbl={tbl}', timeout=60).decode('utf-8', 'replace')
    out, desc = {}, {}
    for r in csv.DictReader(io.StringIO(t)):
        ym = r['YYYYMM']
        try:
            v = float(r['Value'])
        except ValueError:
            continue
        if ym[4:] != '13':
            out.setdefault(r['MSN'], []).append([f'{ym[:4]}-{ym[4:]}', v])
            desc[r['MSN']] = f"{r['Description']} | {r['Unit']}"
    return out, desc


# ---------------------------------------------------------------- lines and counties
KEEP = {'AEP', 'JEA', 'PPL', 'PECO', 'ITC', 'LLC', 'LP', 'NY', 'NH', 'NC', 'SC', 'LA', 'MO', 'MT', 'OH', 'OR', 'WA', 'WI', 'II', 'III', 'IV', 'USBR', 'TXU', 'LCRA', 'CPS', 'AIC', 'WAPA', 'PSEG', 'EPB', 'MEAG', 'G', 'T', 'BC', 'PUD', 'NV', 'UGI', 'UNS', 'REA'}
NAMED = {'WAPA': 'Western Area Power Administration', 'Ladwp': 'Los Angeles Department of Water & Power', 'Sce&G': 'South Carolina Electric & Gas', 'Comed': 'Commonwealth Edison', 'AEP': 'American Electric Power',
         'Dayton Power and Light': 'Dayton Power & Light', 'El Paso Electric Power': 'El Paso Electric', 'Otter Tail': 'Otter Tail Power', 'Tri-State G & T Association': 'Tri-State Generation & Transmission', 'Cleco Cor': 'Cleco Power',
         'Kcp&L Greater Missouri Operations': 'KCP&L Greater Missouri Operations', 'Black Hills/Colorado Electricutil': 'Black Hills Colorado Electric', 'Pacificorp': 'PacifiCorp', 'Midamerican Energy': 'MidAmerican Energy', 'AIC': 'Ameren Illinois',
         'Centerpoint Energy Houston Electric': 'CenterPoint Energy Houston Electric', 'Centerpoint Energy': 'CenterPoint Energy', 'Northwestern Energy': 'NorthWestern Energy', 'Ducan Valley Electric Cooperative': 'Duncan Valley Electric Cooperative',
         'Dixie Escalante R E A': 'Dixie Escalante REA', 'Consolidated Edison Co-NY': 'Consolidated Edison', 'Consolidated Edison Co-Ny': 'Consolidated Edison', 'Entergy Gulf States - LA': 'Entergy Gulf States Louisiana', 'Nstar Electric': 'NSTAR Electric'}


def tidy(s):
    """A name in capitals as people write it: 'GEORGIA POWER CO' to 'Georgia Power'."""
    s = re.sub(r'^WAPA-- ?', '', re.sub(r'\s+', ' ', str(s or '')).strip().upper()).replace('ELECTIRC', 'ELECTRIC')
    s = re.sub(r'(?<=\w)&(?=\w\w)', ' & ', s)
    s = re.sub(r'[ ,]+-? ?\([A-Z]{2}\)$', '', s)
    s = re.sub(r'([ ,]+(LLC|L\.L\.C\.|INC|CO|CORP|COMPANY|CORPORATION|INCORPORATED|LTD|LP|L\.P\.)\.?)+$', '', s)
    for x, y in (('ELEC', 'ELECTRIC'), ('PUB', 'PUBLIC'), ('SERV', 'SERVICE'), ('DIST', 'DISTRICT'), ('ASSN', 'ASSOCIATION'), ('LT', 'LIGHT'), ('COOP', 'COOPERATIVE'), ('COMM', 'COMMISSION')):
        s = re.sub(rf'\b{x}\b\.?', y, s)
    out = [w if re.sub(r'\W', '', w) in KEEP else w.lower() if w in ('OF', 'AND', 'THE') and i else re.sub(r"[A-Z]+('S)?", lambda m: m.group(0).capitalize(), w) for i, w in enumerate(s.split(' '))]
    s = re.sub(r'(\d) ?Kv\b', r'\1 kV', ' '.join(out))
    return NAMED.get(s, s)


def end_name(s):
    """A substation's name, or '' where the publisher made one up for a point it could not name."""
    return '' if not s or re.match(r'(UNKNOWN|TAP|DEAD ?END|RISER|NOT AVAILABLE|NONE|NULL)\d*', str(s).strip().upper()) else tidy(s)


def lines():
    """Every line at 230 kV and over: {'miles': {class: miles}, 'owners': [...], 'lines': [[kV, owner, end, end, miles, kind, path]]}.
    owner is a place in `owners` or -1; kind 'o' overhead, 'u' underground, 'd' direct current, '' not given; path is whole
    numbers in tenths of a map unit, the first point and then each step, with ';' between separate stretches."""
    import oilgas_geo as G
    rows, miles, off = [], collections.defaultdict(float), 0
    while True:
        q = urllib.parse.urlencode({'where': "VOLTAGE>=230 AND STATUS IN ('IN SERVICE','NOT AVAILABLE')", 'outFields': 'OBJECTID,OWNER,VOLTAGE,TYPE,SUB_1,SUB_2', 'outSR': 4326, 'geometryPrecision': 4,
                                    'maxAllowableOffset': 0.004, 'resultOffset': off, 'resultRecordCount': 2000, 'orderByFields': 'OBJECTID', 'f': 'json'})
        d = json.loads(http_get(f'{LINES}/query?{q}', timeout=90))
        if 'error' in d:
            raise RuntimeError(str(d['error'])[:120])
        fs = d.get('features', [])
        for f in fs:
            a, long, paths = f['attributes'], 0.0, []
            for path in (f.get('geometry') or {}).get('paths', []):
                for (x0, y0), (x1, y1) in zip([c[:2] for c in path], [c[:2] for c in path[1:]]):
                    long += 69.05 * math.hypot(y1 - y0, (x1 - x0) * math.cos(math.radians((y0 + y1) / 2)))
                pts = [(round(p[0] * 10), round(p[1] * 10)) for p in G._dp([p for p in (G.project(*c[:2]) for c in path) if p], 0.12)]
                step = [pts[0]] + [(x1 - x0, y1 - y0) for (x0, y0), (x1, y1) in zip(pts, pts[1:]) if (x1, y1) != (x0, y0)] if pts else []
                if len(step) > 1:
                    paths.append(' '.join(f'{x},{y}' for x, y in step))
            kv, ty = a['VOLTAGE'], a.get('TYPE') or ''
            own = '' if (a.get('OWNER') or 'NOT AVAILABLE') == 'NOT AVAILABLE' else tidy(a['OWNER'])
            if paths:   # a few lines lie outside the area the map draws
                miles['230' if kv < 345 else '345' if kv < 500 else '500' if kv < 735 else '765'] += long
                rows.append([kv, own, end_name(a.get('SUB_1')), end_name(a.get('SUB_2')), long, 'd' if 'DC' in ty else 'u' if 'UNDERGROUND' in ty else 'o' if 'OVERHEAD' in ty else '', ';'.join(paths)])
        off += len(fs)
        if not d.get('exceededTransferLimit') or not fs:
            break
    if len(rows) < 5000:
        raise RuntimeError(f'only {len(rows)} lines')
    owners = sorted({r[1] for r in rows if r[1]})
    at = {o: i for i, o in enumerate(owners)}
    return {'miles': {k: round(v) for k, v in miles.items()}, 'owners': owners, 'lines': [[round(r[0]), at.get(r[1], -1), r[2], r[3], round(r[4], 1), r[5], r[6]] for r in sorted(rows, key=lambda r: r[0])]}


def counties(names):
    import oilgas_geo as G
    r = G._reader(http_get(COUNTIES, timeout=90))[0]
    out, hit = [], set()
    for sr in r.iterShapeRecords():
        a = sr.record.as_dict()
        st, key = a['STUSPS'], (a['STUSPS'], norm(a['NAME']))
        if a['NAMELSAD'].endswith(' city'):   # an independent city: never the county of the same name
            key = (st, norm(a['NAMELSAD']))
        us = names.get(key)
        if us:
            hit.add(key)
        d = G._path(G._parts(sr.shape), 0.25, close=True)
        if d:
            out.append({'f': a['GEOID'], 'n': a['NAMELSAD'], 'st': st, 'd': d, 'u': sorted(i for i, _ in us or [])})
    return out, sorted(set(names) - hit)


# ---------------------------------------------------------------- parents
# EIA lists the company that holds each unit, not the group above it. These are the large groups whose companies carry
# names that show it; project companies with other names stay on their own, so wind and solar groups are understated.
PARENTS = [
    ('NextEra Energy', r'florida power & light|nextera|^fpl |esi '), ('Duke Energy', r'^duke energy|piedmont natural'), ('Southern Company', r'^(georgia|alabama|mississippi|southern) power co|^southern power'),
    ('Dominion Energy', r'^virginia electric|^dominion|^coastal virginia'), ('Constellation', r'^constellation|^calpine|^exelon (nuclear|power|generation)'), ('Vistra', r'^luminant|^vistra|^dynegy|^energy harbor|^la ?frontera'),
    ('American Electric Power', r'^(appalachian|indiana michigan|kentucky|ohio) power co|^public service co of oklahoma|^southwestern electric power|^aep |^wheeling power'),
    ('Berkshire Hathaway Energy', r'^pacificorp|^midamerican|^nevada power|^sierra pacific power|^bhe |^calenergy'), ('Entergy', r'^entergy|^system energy res'), ('Xcel Energy', r'^northern states power|^public service co of colorado|^southwestern public service'),
    ('NRG Energy', r'^nrg '), ('Ameren', r'^union electric|^ameren'), ('DTE Energy', r'^dte '), ('AES', r'^aes |^indianapolis power|^dayton power'), ('PPL', r'^kentucky utilities|^louisville gas|^ppl '),
    ('Evergy', r'^evergy|^westar|^kansas city power'), ('Alliant Energy', r'^interstate power|^wisconsin power & light'), ('WEC Energy', r'^wisconsin electric|^wisconsin public service|^we power'),
    ('US Army Corps of Engineers', r'^usace'), ('US Bureau of Reclamation', r'^u ?s bureau of rec'), ('CMS Energy', r'^consumers energy|^cms '), ('PSEG', r'^pseg'), ('Talen Energy', r'^talen'),
    ('Tennessee Valley Authority', r'^tennessee valley auth'), ('Avangrid (Iberdrola)', r'^avangrid'), ('RWE', r'^rwe'), ('Invenergy', r'^invenergy'), ('Pacific Gas & Electric', r'^pacific gas & elec'),
    ('EDP Renewables', r'^edp |^edpr'), ('Enel', r'^enel '), ('Clearway Energy', r'^clearway'), ('Ørsted', r'^orsted|^ørsted'), ('Brookfield', r'^brookfield|^great river hydro'), ('ENGIE', r'^engie'),
    ('FirstEnergy', r'^firstenergy|^monongahela power'), ('OGE Energy', r'^oklahoma gas & elec'), ('Emera', r'^tampa electric'), ('Pinnacle West', r'^arizona public service'),
]


def parent(n):
    return next((p for p, rx in PARENTS if re.search(rx, n, re.I)), n)


# ---------------------------------------------------------------- build
def fred_csv(sid, start):
    t = http_get(f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={start}', timeout=40).decode()
    return {dt.date.fromisoformat(d): float(v) if v not in ('', '.') else None for d, v in (x.strip().split(',')[:2] for x in t.splitlines()[1:])}


def build(fred=fred_csv):
    asof, P, units, plan, retire, gone = plants()
    log('Power', 'generators', 'ok', f'{len(P)} plants, to {asof}')
    gy, gen = generation()
    oy, own = shares()
    uy, U, names, bills, rel = utilities()
    hours = 8784 if calendar.isleap(gy) else 8760

    # capacity in service all year, for the plant load factor
    full = collections.defaultdict(float)
    for pid, _, _, _, _, y, summer in units:
        if y and y < gy:
            full[pid] += summer
    rows, by_state, plf = [], {}, collections.defaultdict(lambda: [0.0, 0.0])
    owners = collections.defaultdict(lambda: collections.defaultdict(float))
    for pid, unit, op, mw, f, _, _ in units:
        for o, s in own.get((pid, unit)) or [(op, 1)]:
            owners[o][f] += mw * s
    newer = {pid for pid, _, _, _, _, y, _ in units if y and y >= gy}
    for p in P.values():
        mw = sum(p['mw'].values())
        main = max(p['mw'], key=p['mw'].get)
        g = gen.get(p['id'])
        # only for plants whose units all ran the whole year, and not for storage, which gives back what it takes
        lf = g / (full[p['id']] * hours) * 100 if g is not None and full[p['id']] and p['id'] not in newer and main != 'storage' else None
        if lf is not None and not -5 <= lf <= 110:
            lf = None
        s = by_state.setdefault(p['st'], {'mw': collections.defaultdict(float), 'gwh': 0.0, 'n': 0})
        s['n'] += 1
        for f, v in p['mw'].items():
            s['mw'][f] += v
        s['gwh'] += (g or 0) / 1000
        if lf is not None:
            plf[main][0] += g
            plf[main][1] += full[p['id']] * hours
            s['lf'] = [a + b for a, b in zip(s.get('lf', (0, 0)), (g, full[p['id']] * hours))]
        if p['xy']:
            rows.append([p['n'], p['st'], p['co'], p['op'], p['xy'][0], p['xy'][1], FUELS.index(main), round(mw, 1), None if g is None else round(g / 1000, 1),
                         None if lf is None else round(lf, 1), p['y0']])
    rows.sort(key=lambda r: -r[7])

    years = range(2000, max([int(q['on'][:4]) for q in plan] + [int(asof[:4])]) + 1)
    hist, desc = {}, {}
    for t in ('T07.02A', 'T07.06', 'T09.08'):
        h, d = mer(t)
        hist[t], desc[t] = {k: [x for x in v if x[0] >= '1990'] for k, v in h.items()}, d

    groups = collections.defaultdict(lambda: [collections.defaultdict(float), set()])
    for o, v in owners.items():
        g = groups[parent(o)]
        g[1].add(o)
        for f, x in v.items():
            g[0][f] += x
    gtop = sorted(groups.items(), key=lambda kv: -sum(kv[1][0].values()))
    bas = collections.defaultdict(lambda: collections.defaultdict(float))
    for p in P.values():
        for f, v in p['mw'].items():
            bas[p['ba'] or '?'][f] += v
    prices = {}
    for sid, k in (('CUSR0000SEHG', 'water'), ('CUSR0000SEHF01', 'power'), ('CPIAUCSL', 'all')):   # consumer price indexes, BLS via FRED
        try:
            prices[k] = [[d.isoformat()[:7], v] for d, v in sorted(fred(sid, '2000-01-01').items()) if v is not None]
        except Exception as e:
            log('Power', sid, 'STALE', f'{type(e).__name__}: {e}')
            prices[k] = ((C.read_json('power.json') or {}).get('prices') or {}).get(k)
    top = sorted(owners.items(), key=lambda kv: -sum(kv[1].values()))
    kinds = collections.defaultdict(lambda: [0, 0, 0.0])
    for u in U.values():
        k = kinds[u['own']]
        k[0] += 1
        k[1] += u['cust']
        k[2] += u['mwh']
    total = sum(r[7] for r in rows)
    out = {
        'asof': asof, 'gen_year': gy, 'owner_year': oy, 'util_year': uy, 'fuels': FUELS,
        'totals': {'plants': len(P), 'mw': round(sum(sum(p['mw'].values()) for p in P.values())), 'mapped_mw': round(total),
                   'planned_mw': round(sum(q['mw'] for q in plan)), 'building_mw': round(sum(q['mw'] for q in plan if q['b'])), 'gwh': round(sum(gen.values()) / 1000)},
        'fuel_mw': {f: round(sum(p['mw'].get(f, 0) for p in P.values())) for f in FUELS},
        'plf': {f: round(a / b * 100, 1) for f, (a, b) in plf.items() if b},
        'states': {s: {'n': v['n'], 'mw': {f: round(x) for f, x in v['mw'].items() if x >= 0.5}, 'gwh': round(v['gwh']), 'plf': round(v['lf'][0] / v['lf'][1] * 100, 1) if v.get('lf') else None} for s, v in by_state.items()},
        'planned': {str(y): {f: round(sum(q['mw'] for q in plan if q['f'] == f and q['on'][:4] == str(y))) for f in FUELS} for y in years if y >= int(asof[:4])},
        # the same for the largest wholesale market, which the case study on power deals uses
        'planned_pjm': {str(y): {f: round(sum(q['mw'] for q in plan if q['ba'] == 'PJM' and q['f'] == f and q['on'][:4] == str(y))) for f in FUELS} for y in years if y >= int(asof[:4])},
        'retiring': {str(y): {f: round(retire.get((y, f), 0)) for f in FUELS} for y in range(int(asof[:4]), int(asof[:4]) + 10)},
        'retired': {str(y): {f: round(gone.get((y, f), 0)) for f in FUELS} for y in range(2005, int(asof[:4]) + 1)},
        'added': {str(y): {f: round(sum(u[3] for u in units if u[4] == f and u[5] == y)) for f in FUELS} for y in range(2005, int(asof[:4]) + 1)},
        'owners': [{'n': o, 'mw': round(sum(v.values())), 'by': {f: round(x) for f, x in v.items() if x >= 0.5}} for o, v in top[:60]],
        'groups': [{'n': g, 'mw': round(sum(v.values())), 'cos': len(c), 'by': {f: round(x) for f, x in v.items() if x >= 0.5}} for g, (v, c) in gtop[:40]],
        'operators': {b: {f: round(x) for f, x in v.items() if x >= 0.5} for b, v in bas.items()},
        'owner_count': len(owners),
        'bills': bills, 'outages': rel, 'kinds': {k: [a, round(b), round(c / 1000)] for k, (a, b, c) in kinds.items()},
        'prices': prices, 'hist': hist, 'hist_names': desc,
    }
    mp = {'asof': asof, 'cols': ['name', 'state', 'county', 'operator', 'x', 'y', 'fuel', 'mw', 'gwh', 'plf', 'since'], 'plants': [r for r in rows if r[7] >= 5],
          'small': {'n': sum(r[7] < 5 for r in rows), 'mw': round(sum(r[7] for r in rows if r[7] < 5))},
          'planned': sorted([[q['n'], q['st'], q['co'], q['op'], *q['xy'], FUELS.index(q['f']), round(q['mw'], 1), q['on'], q['b']] for q in plan if q['xy']], key=lambda r: -r[7])}
    cs, missed = counties(names)
    if missed:
        log('Power', 'counties without an outline', 'warn', f'{len(missed)}: {missed[:12]}')
    # each utility by state: a firm with millions of customers next door may serve a handful of homes in this one
    ids = {f"{c['st']}{i}" for c in cs for i in c['u']}
    for c in cs:
        c['u'] = [f"{c['st']}{i}" for i in c['u']]
    label = {f'{k[0]}{i}': n for k, v in names.items() for i, n in v}
    big = collections.defaultdict(lambda: {'cust': 0, 'mwh': 0, 'rr': 0, 'rs': 0, 'own': '', 'deliv': 0, 'ba': ''})
    for u in U.values():
        b = big[f"{u['st']}{u['id']}"]
        for k in ('cust', 'mwh', 'rr', 'rs'):
            b[k] += u[k]
        b['ba'] = u['ba']
        b['own'], b['deliv'] = u['own'], max(b['deliv'], u['deliv'])
    areas = {'year': uy, 'counties': cs, 'utilities': {i: [label[i], big[i]['own'] if i in big else '', round(big[i]['cust']) if i in big else None,
             round(big[i]['rr'] / big[i]['rs'] * 100, 2) if i in big and big[i]['rs'] else None, big[i]['deliv'] if i in big else 0, big[i]['ba'] if i in big else ''] for i in sorted(ids)}}
    return out, mp, areas


# ---------------------------------------------------------------- data centers
ATLAS = 'https://immm-sfa.github.io/datacenter-atlas/im3_datacenter_centroids.geojson'
SALES = B + '/eia861m/xls/sales_revenue.xlsx'
# the map writes some companies in several ways, and leaves the operator blank where only the name of the site shows it
DC_OPS = [(r'amazon|\baws\b', 'Amazon'), (r'google', 'Google'), (r'microsoft', 'Microsoft'), (r'\bmeta\b|facebook', 'Meta'), (r'quality technology|\bqts\b', 'QTS'), (r'digital realty', 'Digital Realty'),
          (r'equinix', 'Equinix'), (r'\bstack infra', 'Stack Infrastructure'), (r'^vantage', 'Vantage'), (r'^aligned', 'Aligned'), (r'century ?link|lumen', 'Lumen'), (r'^stream\b', 'Stream'), (r'^h5\b', 'H5 Data Centers'),
          (r'cyrusone', 'CyrusOne'), (r'flexential', 'Flexential'), (r'coresite', 'CoreSite'), (r'^apple\b', 'Apple'), (r'verizon', 'Verizon'), (r'^ntt\b', 'NTT'), (r'cloudhq', 'CloudHQ'), (r'edgeconnex', 'EdgeConneX'), (r'iron mountain', 'Iron Mountain'), (r'^xai\b', 'xAI'), (r'^ovh', 'OVHcloud')]


def dc_op(op, name):
    for s in (op, name):
        for pat, n in DC_OPS:
            if s and re.search(pat, s, re.I):
                return n
    return re.sub(r',? (Inc\.?|LLC|Incorporated)$', '', op.split(';')[0]).strip() if op else ''


def dc_sites():
    """Data centers on the public map: {'ops': [...], 'rows': [[x, y, operator or -1, name, county, state, thousand sq ft, kind]]}.
    kind 'b' a building (its ground area), 'c' a campus with no building drawn yet (its land area), 'p' a point with no size."""
    import oilgas_geo as G
    raw = json.loads(http_get(ATLAS, timeout=90))['features']
    rows = []
    for f in raw:
        a, xy = f['properties'], G.project(*f['geometry']['coordinates'][:2])
        if not xy:
            continue
        op, name = dc_op(a.get('operator'), a.get('name')), a.get('name') or ''
        rows.append([round(xy[0], 2), round(xy[1], 2), op, name, a.get('county') or '', a.get('state_abb') or '', round(a['sqft'] / 1000) if a.get('sqft') else None, a['type'][0]])
    if len(rows) < 1200:
        raise RuntimeError(f'only {len(rows)} data centers')
    ops = sorted({r[2] for r in rows if r[2]})
    at = {o: i for i, o in enumerate(ops)}
    rows.sort(key=lambda r: -(r[6] or 0))
    return {'n': len(raw), 'ops': ops, 'rows': [[*r[:2], at.get(r[2], -1), *r[3:]] for r in rows]}


def business_sales():
    """Electricity sold to businesses, 12-month sums in TWh by state, and the latest 12-month average price."""
    ws = book(http_get(SALES, timeout=120))['Monthly-States']
    m = collections.defaultdict(dict)
    for r in ws.iter_rows(values_only=True, min_row=4):
        if isinstance(r[0], int) and r[0] >= 2018 and isinstance(r[9], (int, float)):
            m[r[2]][(r[0], r[1])] = (r[9], r[8])
    months = sorted(max(m.values(), key=len))
    keep = [i for i in range(11, len(months)) if months[i] >= (2019, 12)]
    out = {}
    for s, v in m.items():
        if len(v) != len(months):
            continue
        w = [v[k] for k in months]
        e = w[-12:]
        out[s] = {'twh': [round(sum(x[0] for x in w[i - 11:i + 1]) / 1e6, 3) for i in keep], 'price': round(sum(x[1] for x in e) / sum(x[0] for x in e) * 100, 2)}
    if len(out) != 51:
        raise RuntimeError(f'{len(out)} states')
    return {'months': [f'{y}-{q:02d}' for y, q in (months[i] for i in keep)], 'states': out}


# ---------------------------------------------------------------- water
# Read by hand from Table 5 of the City of Phoenix's yearly comparison, which has no data file. Dollars a month for water and for
# sewer at each city's own rates, for one pattern of use: a Phoenix home that takes 182 hundred cubic feet a year.
WATER = {'asof': '2026-04', 'src': 'https://www.phoenix.gov/content/dam/phoenix/financesite/documents/investor-info/WATER-AND-WASTEWATER-UTILITY-BILL-COMPARISON-2026.pdf', 'cities': [
    ('Albuquerque', 'NM', 35.08, -106.65, 43.79, 17.88), ('Austin', 'TX', 30.27, -97.74, 135.38, 88.62), ('Charlotte', 'NC', 35.23, -80.84, 77.83, 96.63), ('Chandler', 'AZ', 33.31, -111.84, 34.10, 31.80),
    ('Chicago', 'IL', 41.88, -87.63, 55.37, 47.75), ('Columbus', 'OH', 39.96, -83.00, 84.83, 86.44), ('Dallas', 'TX', 32.78, -96.80, 57.01, 46.01), ('Detroit', 'MI', 42.33, -83.05, 70.31, 63.53),
    ('El Paso', 'TX', 31.76, -106.49, 76.07, 39.03), ('Fort Worth', 'TX', 32.76, -97.33, 66.76, 46.21), ('Glendale', 'AZ', 33.54, -112.19, 58.67, 42.30), ('Houston', 'TX', 29.76, -95.37, 134.27, 126.40),
    ('Indianapolis', 'IN', 39.77, -86.16, 63.49, 74.57), ('Jacksonville', 'FL', 30.33, -81.66, 48.84, 67.60), ('Los Angeles', 'CA', 34.05, -118.24, 189.83, 80.02), ('Memphis', 'TN', 35.15, -90.05, 36.29, 40.05),
    ('Mesa', 'AZ', 33.42, -111.83, 72.24, 31.15), ('New York', 'NY', 40.71, -74.01, 76.59, 105.01), ('Oklahoma City', 'OK', 35.47, -97.52, 91.25, 50.90), ('Peoria', 'AZ', 33.58, -112.24, 63.27, 25.71),
    ('Philadelphia', 'PA', 39.95, -75.17, 119.04, 67.57), ('Phoenix', 'AZ', 33.45, -112.07, 66.65, 26.65), ('San Antonio', 'TX', 29.42, -98.49, 76.79, 27.91), ('San Diego', 'CA', 32.72, -117.16, 170.11, 61.62),
    ('San Francisco', 'CA', 37.77, -122.42, 205.33, 226.09), ('San Jose', 'CA', 37.34, -121.89, 194.57, 50.42), ('Scottsdale', 'AZ', 33.49, -111.92, 46.86, 27.09), ('Tempe', 'AZ', 33.43, -111.94, 61.32, 25.97), ('Tucson', 'AZ', 32.22, -110.97, 100.74, 52.02)]}


def water():
    import oilgas_geo as G
    return {'asof': WATER['asof'], 'src': WATER['src'], 'cities': [[n, s, *(round(v, 1) for v in G.project(lon, lat)), w, d] for n, s, lat, lon, w, d in WATER['cities']]}


def run(offline=False, fred=fred_csv):
    prev = C.read_json('power.json') or {}
    if offline or time.time() - prev.get('built_ts', 0) < 20 * 3600:
        return
    try:
        o, m, a = build(fred)
    except Exception as e:
        log('Power', 'power and utilities', 'STALE', f'{type(e).__name__}: {e}')
        return
    try:   # the public line map changes rarely: read again every 90 days
        if time.time() - (C.read_json('power-lines.json') or {}).get('ts', 0) > 90 * 86400:
            C.write_json('power-lines.json', {'ts': int(time.time()), **lines()})
    except Exception as e:
        log('Power', 'transmission lines', 'STALE', f'{type(e).__name__}: {e}')
    d = C.read_json('power-dc.json') or {}
    for key, get, days in (('sites', dc_sites, 30), ('sales', business_sales, 0)):   # the map of data centers changes a few times a year
        try:
            if time.time() - (d.get(key) or {}).get('ts', 0) > days * 86400:
                d[key] = {'ts': int(time.time()), **get()}
        except Exception as e:
            log('Power', f'data centers: {key}', 'STALE', f'{type(e).__name__}: {e}')
    if d:
        C.write_json('power-dc.json', d)
    o['water'] = water()
    o['built_ts'] = int(time.time())
    C.write_json('power.json', o)
    C.write_json('power-map.json', m)
    C.write_json('power-areas.json', a)
    log('Power', 'power and utilities', 'ok')


if __name__ == '__main__':
    run()
