"""Map geometry for the Oil & Gas view. Builds site/data/oilgas-map.json.

Everything is projected here, once, to a 975 x 610 SVG frame (Albers equal-area conic for the
lower 48, with Alaska and Hawaii moved to insets), simplified, and written as SVG path strings, so
the page draws the map without a mapping library or tiles.

Sources (all public downloads, no keys)
  Census Bureau cartographic boundary file, states, 1:20m (2023).
  EIA map layers (www.eia.gov/maps/map_data): crude oil, natural gas, HGL and petroleum product
    pipelines; refineries; gas processing plants; underground gas storage; gas trading hubs; product
    terminals; crude-by-rail terminals; the Strategic Petroleum Reserve; sedimentary basins and
    tight oil and shale gas plays. EIA last refreshed most of these files in 2020 or 2021 and no
    longer publishes newer infrastructure layers openly, so each layer carries its vintage.
"""
import io
import math
import zipfile

import common as C
from common import http_get

W, H = 975, 610
EIA_MAP = 'https://www.eia.gov/maps/map_data/{}.zip'
STATES_URL = 'https://www2.census.gov/geo/tiger/GENZ2023/shp/cb_2023_us_state_20m.zip'


# ---------------------------------------------------------------- projection
def _albers(lat0, lon0, p1, p2):
    r = math.radians
    n = (math.sin(r(p1)) + math.sin(r(p2))) / 2
    c = math.cos(r(p1)) ** 2 + 2 * n * math.sin(r(p1))
    rho0 = math.sqrt(c - 2 * n * math.sin(r(lat0))) / n

    def f(lon, lat):
        rho = math.sqrt(max(c - 2 * n * math.sin(r(lat)), 0)) / n
        th = n * r(lon - lon0)
        return rho * math.sin(th), rho0 - rho * math.cos(th)
    return f


_L48 = _albers(37.5, -96, 29.5, 45.5)
_AK = _albers(50, -154, 55, 65)
_HI = _albers(3, -157, 8, 18)
# frame: lower 48 spans about x -0.40..0.40, y -0.24..0.26 in unit-sphere Albers
_S = 1070
_OX, _OY = W / 2 + 10, H / 2 + 4


def project(lon, lat):
    """lon/lat (degrees) to frame pixels; None outside the three areas we draw."""
    if lat > 50 and lon < -129:  # Alaska (islands west of 180 are left off)
        x, y = _AK(lon, lat)
        return round(140 + x * _S * 0.36, 1), round(612 - y * _S * 0.36, 1)
    if lat < 23 and lon < -150:  # Hawaii
        x, y = _HI(lon, lat)
        return round(312 + x * _S, 1), round(898 - y * _S, 1)
    if 23 < lat < 50 and -126 < lon < -65:
        x, y = _L48(lon, lat)
        return round(_OX + x * _S, 1), round(_OY - y * _S, 1)
    if 22 < lat < 31 and -98 < lon < -80:  # Gulf of Mexico waters
        x, y = _L48(lon, lat)
        return round(_OX + x * _S, 1), round(_OY - y * _S, 1)
    return None


# ---------------------------------------------------------------- simplify
def _dp(pts, tol):
    """Douglas-Peucker on a list of (x, y)."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    t2 = tol * tol
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy
        best, idx = -1, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            if L == 0:
                d = (px - ax) ** 2 + (py - ay) ** 2
            else:
                t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
                d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if d > best:
                best, idx = d, i
        if best > t2:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


def _path(parts, tol, close=False, min_len=0):
    out = []
    for part in parts:
        pp = [project(x, y) for x, y in part]
        run = []
        for p in pp + [None]:
            if p is not None:
                if not run or (abs(p[0] - run[-1][0]) + abs(p[1] - run[-1][1])) > 0.05:
                    run.append(p)
                continue
            if len(run) >= 2 and (close or max(abs(run[0][0] - q[0]) + abs(run[0][1] - q[1]) for q in run) >= min_len):
                s = _dp(run, tol)
                if close and len(s) < 4:
                    run = []
                    continue
                out.append('M' + 'L'.join(f'{x:g},{y:g}' for x, y in s) + ('Z' if close else ''))
            run = []
    return ''.join(out)


def _parts(shape):
    idx = list(shape.parts) + [len(shape.points)]
    return [shape.points[idx[i]:idx[i + 1]] for i in range(len(idx) - 1)]


# ---------------------------------------------------------------- readers
def _reader(blob):
    import shapefile  # pyshp
    z = zipfile.ZipFile(io.BytesIO(blob))
    shp = [n for n in z.namelist() if n.lower().endswith('.shp')][0]
    b = shp[:-4]
    r = shapefile.Reader(shp=io.BytesIO(z.read(shp)), dbf=io.BytesIO(z.read(b + '.dbf')), shx=io.BytesIO(z.read(b + '.shx')))
    return r, shp


def _eia(name):
    return _reader(http_get(EIA_MAP.format(name), timeout=180))


def _vintage(shp):
    """The vintage EIA puts in the file name (e.g. 202001, 2021, Dec2021)."""
    import re
    m = re.search(r'(20\d\d)(\d\d)?(?!\d)', shp.split('/')[-1])
    mo = re.search(r'(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(20\d\d)', shp)
    if mo:
        return f'{mo.group(1)} {mo.group(2)}'
    if m:
        y, mm = m.group(1), m.group(2)
        return f'{dt_month(int(mm))} {y}' if mm and 1 <= int(mm) <= 12 else y
    return ''


def dt_month(m):
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]


def _pt(lon, lat):
    p = project(lon, lat)
    return list(p) if p else None


def _num(v, nd=1):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else round(v, nd)


# ---------------------------------------------------------------- layers
def states():
    r, _ = _reader(http_get(STATES_URL, timeout=120))
    out = []
    for sr in r.iterShapeRecords():
        st = sr.record['STUSPS']
        if st in ('PR',):
            continue
        d = _path(_parts(sr.shape), 0.35, close=True)
        if d:
            xs = [project(x, y) for x, y in sr.shape.points[::5]]
            xs = [p for p in xs if p]
            out.append({'st': st, 'name': sr.record['NAME'], 'd': d})
    return out


def lines(name, key_fn, tol=0.25, min_len=0):
    """Group polylines by key_fn(record) -> (key, props); one path per key."""
    r, shp = _eia(name)
    groups = {}
    for i in range(len(r)):
        try:
            shape = r.shape(i)
        except Exception:  # EIA's gas file has a few empty records
            continue
        if not shape.points:
            continue
        k, props = key_fn(r.record(i).as_dict())
        d = _path(_parts(shape), tol, min_len=min_len)
        if not d:
            continue
        g = groups.setdefault(k, dict(props, d=[]))
        g['d'].append(d)
    feats = []
    for g in groups.values():
        g['d'] = ''.join(g['d'])
        feats.append(g)
    return {'vintage': _vintage(shp), 'features': feats}


def points(name, fn):
    r, shp = _eia(name)
    feats = []
    for rec in r.records():
        f = fn(rec.as_dict())
        if f and f.get('xy'):
            feats.append(f)
    return {'vintage': _vintage(shp), 'features': feats}


def polys(name, fn, tol=0.6):
    r, shp = _eia(name)
    feats = []
    for sr in r.iterShapeRecords():
        props = fn(sr.record.as_dict())
        if props is None:
            continue
        d = _path(_parts(sr.shape), tol, close=True)
        if d:
            feats.append(dict(props, d=d))
    return {'vintage': _vintage(shp), 'features': feats}


def title(s):
    s = (s or '').strip()
    if s.isupper() and len(s) > 3:
        small = {'LP', 'LLC', 'USA', 'US', 'NGL', 'CO2', 'BP', 'PBF', 'HF', 'CVR', 'ENI', 'II', 'III', 'NA', 'NE', 'WY', 'TX'}
        return ' '.join(w if w in small else w.capitalize() for w in s.split())
    return s


def build():
    out = {'frame': [W, H]}
    out['states'] = states()
    log = C.log

    def safe(key, fn):
        try:
            out[key] = fn()
            n = len(out[key]['features']) if isinstance(out[key], dict) else len(out[key])
            log('Oil & gas', f'map {key}', 'ok', f'{n} features')
        except Exception as e:
            log('Oil & gas', f'map {key}', 'FAILED', f'{type(e).__name__}: {e}')

    safe('crude', lambda: lines('CrudeOil_Pipelines_US_EIA', lambda r: (
        (r['Opername'], r['Pipename']), {'op': title(r['Opername']), 'name': r['Pipename'] or ''}), 0.2))
    safe('gas', lambda: lines('NaturalGas_InterIntrastate_Pipelines_US_EIA', lambda r: (
        (r['Operator'], r['TYPEPIPE'], r['Status']),
        {'op': r['Operator'] or 'Not named', 'type': r['TYPEPIPE'], 'status': r['Status']}), 0.55, 1.5))
    safe('hgl', lambda: lines('HGL_Pipelines_US_EIA', lambda r: (
        (r['Opername'], r['Pipename']), {'op': title(r['Opername']), 'name': r['Pipename'] or ''}), 0.3))
    safe('products', lambda: lines('PetroleumProduct_Pipelines_US_EIA', lambda r: (
        (r['Opername'], r['Pipename']), {'op': title(r['Opername']), 'name': r['Pipename'] or ''}), 0.3))
    safe('refineries_geo', lambda: points('Petroleum_Refineries_US_EIA', lambda r: {
        'site_id': r['site_id'], 'co': r['Company'], 'site': r['Site'], 'state': r['State'],
        'xy': _pt(r['Longitude'], r['Latitude'])}))
    safe('processing', lambda: points('NaturalGas_ProcessingPlants_US_EIA', lambda r: {
        'name': r['Plant_Name'], 'op': r['Operator'], 'state': r['State'], 'cap': _num(r['Cap_MMcfd'], 0),
        'flow': _num(r['Plant_Flow'], 0), 'year': r['Period'], 'xy': _pt(r['Longitude'], r['Latitude'])}))
    safe('storage', lambda: points('NaturalGas_UndergroundStorage_US_EIA', lambda r: {
        'name': title(r['Field']), 'op': title(r['Company']), 'state': r['State'], 'type': r['Field_Type'],
        'status': r['Status'], 'work': _num((r['work_cap'] or 0) / 1e6, 1), 'period': r['Period'],
        'xy': _pt(r['Longitude'], r['Latitude'])}))
    safe('hubs', lambda: points('NaturalGas_TradingHubs_US_EIA', lambda r: {
        'name': r['HubName'], 'xy': _pt(r['Longitude'], r['Latitude'])}))
    safe('spr', lambda: points('SPR_US_EIA', lambda r: {
        'name': r['Name'], 'state': r['State'], 'cap': _num(r['Capacity'], 0), 'period': r['Data_Perio'],
        'xy': _pt(r['POINT_X'], r['POINT_Y'])}))
    safe('rail', lambda: points('CrudeOil_RailTerminals_US_EIA', lambda r: {
        'name': r['Site_Name'], 'city': title(r['CITY']), 'state': r['STATE'], 'handling': r['HANDLING'],
        'xy': _pt(r['LONGITUDE'], r['LATITUDE'])}))
    safe('basins', lambda: polys('SedimentaryBasins_US_EIA', lambda r: {'name': title(r['NAME'])}, 0.6))
    safe('plays', lambda: polys('TightOil_ShaleGas_Plays_Lower48_EIA', lambda r: {
        'basin': r['Basin'].strip(), 'play': r['Shale_play'].strip(), 'lith': r['Lithology']}, 0.5))
    return out
