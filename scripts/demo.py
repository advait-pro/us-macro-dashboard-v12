"""Demographics by state: population, age, births, migration, income, poverty, work, education,
urbanisation and jobs by industry. Builds site/data/demo.json.

Sources (none needs an API key except FRED's, which the main update already uses):
  Census population estimates (www2.census.gov): state totals with births and migration, and
    single-year age by state for 2000-2009, 2010-2020 and 2020 onwards
  Census 2020 gazetteer (land area) and the 2010/2020 urban-rural counts
  FRED: Census CPS median household income, Census SAIPE poverty, BLS LAUS participation,
    Census ACS educational attainment, BLS CES employment by supersector
The FRED part is about 900 requests, so it is refreshed at most once a week; the rest of the time
the archived copy is used.
"""
import csv
import datetime as dt
import io
import json
import os
import time
import urllib.parse
import zipfile

import common as C
from common import log, http_get

POPEST = 'https://www2.census.gov/programs-surveys/popest/datasets/'
TOTALS = ['2010-2020/state/totals/nst-est2020-alldata.csv']  # the newest vintage is found at run time
AGE_FILES = ['2000-2009/state/asrh/sc-est2009-agesex-civ.csv', '2010-2020/state/asrh/SC-EST2020-AGESEX-CIV.csv']
GAZ = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2020_Gazetteer/2020_Gaz_counties_national.zip'
URBAN = 'https://www2.census.gov/geo/docs/reference/ua/State_Urban_Rural_Pop_2020_2010.xlsx'
CACHE = os.path.join(C.ARCH, 'demo_fred.json')
FIRST_YEAR = 2000

FIPS = {'01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', '10': 'DE', '11': 'DC',
        '12': 'FL', '13': 'GA', '15': 'HI', '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY',
        '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN', '28': 'MS', '29': 'MO', '30': 'MT',
        '31': 'NE', '32': 'NV', '33': 'NH', '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH',
        '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD', '47': 'TN', '48': 'TX', '49': 'UT',
        '50': 'VT', '51': 'VA', '53': 'WA', '54': 'WV', '55': 'WI', '56': 'WY'}
ABBR = sorted(FIPS.values())

# BLS supersectors as FRED codes them for states ({ST}{code}) and for the nation
SECTORS = [  # key, state code, US series, label
    ('mfg', 'MFG', 'MANEMP', 'Manufacturing'),
    ('cons', 'CONS', 'USCONS', 'Construction'),
    ('trade', 'TRAD', 'USTPU', 'Trade, transport and utilities'),
    ('info', 'INFON', 'USINFO', 'Information'),
    ('fin', 'FIRE', 'USFIRE', 'Financial activities'),
    ('prof', 'PBSV', 'USPBS', 'Professional and business services'),
    ('health', 'EDUH', 'USEHS', 'Education and health'),
    ('leis', 'LEIH', 'USLAH', 'Leisure and hospitality'),
    ('other', 'SRVO', 'USSERV', 'Other services'),
    ('gov', 'GOVT', 'USGOVT', 'Government'),
    ('mine', 'NRMN', 'USMINE', 'Mining and logging'),
]


def fred_annual(sid, key, agg='avg'):
    url = 'https://api.stlouisfed.org/fred/series/observations?' + urllib.parse.urlencode(
        {'series_id': sid, 'observation_start': f'{FIRST_YEAR}-01-01', 'file_type': 'json', 'api_key': key,
         'frequency': 'a', 'aggregation_method': agg})
    obs = json.loads(http_get(url, tries=2, timeout=40)).get('observations') or []
    out = {}
    for o in obs:
        v = str(o.get('value', '')).strip()
        if v not in ('.', '', 'NA'):
            out[o['date'][:4]] = float(v)
    return out


def fred_ids():
    """Every FRED series this module uses: (group, state or 'US', id)."""
    ids = []
    for st in ABBR:
        fp = next(k for k, v in FIPS.items() if v == st)
        ids += [('pop', st, f'{st}POP'), ('inc', st, f'MEHOINUS{st}A646N'), ('incR', st, f'MEHOINUS{st}A672N'),
                ('pov', st, f'PPAA{st}{fp}000A156NCEN'), ('lfpr', st, f'LBSSA{fp}'),
                ('ba', st, f'GCT1502{st}'), ('hs', st, f'GCT1501{st}')]
        ids += [(f'emp.{k}', st, f'{st}{code}') for k, code, _, _ in SECTORS]
        ids.append(('emp.total', st, f'{st}NA'))
    ids += [('inc', 'US', 'MEHOINUSA646N'), ('incR', 'US', 'MEHOINUSA672N'), ('pov', 'US', 'PPAAUS00000A156NCEN'),
            ('lfpr', 'US', 'CIVPART'), ('ba', 'US', 'GCT1502US'), ('hs', 'US', 'GCT1501US'), ('emp.total', 'US', 'PAYEMS')]
    ids += [(f'emp.{k}', 'US', us) for k, _, us, _ in SECTORS]
    return ids


def update_fred(offline, key):
    cache = {}
    if os.path.exists(CACHE):
        with open(CACHE) as f:
            cache = json.load(f)
    age = (time.time() - cache.get('_t', 0)) / 86400
    if offline or not key or age < 7:
        log('Demographics', 'FRED state series', 'ok' if cache else 'SKIPPED',
            f'using archive from {age:.0f} days ago' if cache else 'no archive and no refresh')
        return cache
    fails = 0
    for grp, st, sid in fred_ids():
        try:
            cache.setdefault(grp, {})[st] = fred_annual(sid, key)
        except Exception as e:  # a state without a series (e.g. DC has no manufacturing line) keeps going
            fails += 1
            if '400' not in str(e):
                log('Demographics', sid, 'FAILED', f'{type(e).__name__}: {e}')
        time.sleep(0.52)
    cache['_t'] = time.time()
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, 'w') as f:
        json.dump(cache, f, separators=(',', ':'))
    log('Demographics', 'FRED state series', 'ok', f'{len(fred_ids()) - fails} series, {fails} not published')
    return cache


def get_csv(path):
    txt = http_get(POPEST + path, timeout=120).decode('latin-1')
    if txt.lstrip().startswith('<'):
        raise ValueError('not a CSV')
    return list(csv.DictReader(io.StringIO(txt)))


def newest_vintage(kind):
    """The newest 2020-20xx vintage folder that has the file we want."""
    for y in range(dt.date.today().year, 2023, -1):
        name = f'2020-{y}/state/totals/NST-EST{y}-ALLDATA.csv' if kind == 'totals' else f'2020-{y}/state/asrh/sc-est{y}-agesex-civ.csv'
        try:
            return name, get_csv(name)
        except Exception:
            continue
    raise ValueError(f'no 2020s {kind} file found')


def totals():
    """Population and components of change by state and year (components from 2010)."""
    out = {}  # st -> year -> dict
    files = [(p, get_csv(p)) for p in TOTALS] + [newest_vintage('totals')]
    for path, rows in files:
        for r in rows:
            st = FIPS.get(r['STATE'].zfill(2))
            if r['SUMLEV'] not in ('040', '40') and r['STATE'] not in ('0', '00'):
                continue
            st = 'US' if r['SUMLEV'] in ('010', '10') else st
            if not st:
                continue
            # growth from two estimates of the same series, so a re-basing between series
            # (the 2020 census) does not show up as a jump in growth
            for k, v in r.items():
                if k.startswith('POPESTIMATE') and k[11:].isdigit() and r.get(f'POPESTIMATE{int(k[11:]) - 1}'):
                    try:
                        out.setdefault(st, {}).setdefault(k[11:], {})['g'] = (float(v) / float(r[f'POPESTIMATE{int(k[11:]) - 1}']) - 1) * 100
                    except ValueError:
                        pass
            for k, v in r.items():
                for pre, name in (('POPESTIMATE', 'pop'), ('BIRTHS', 'births'), ('DEATHS', 'deaths'),
                                  ('DOMESTICMIG', 'dom'), ('INTERNATIONALMIG', 'intl'), ('RDOMESTICMIG', 'rdom'),
                                  ('RBIRTH', 'rbirth'), ('RINTERNATIONALMIG', 'rintl')):
                    if k.startswith(pre) and k[len(pre):].isdigit():
                        y = k[len(pre):]
                        if name != 'pop' and y == '2010' and '2020' in path and 'nst-est2020' in path:
                            continue  # the 2010 components cover only April to July
                        if name != 'pop' and y == '2020' and 'nst-est2020' not in path:
                            continue  # the 2020s files count only April to June 2020; the 2010s file has the full year to June
                        try:
                            out.setdefault(st, {}).setdefault(y, {})[name] = float(v)
                        except ValueError:
                            pass
        log('Demographics', path.split('/')[-1], 'ok', f'{len(rows)} rows')
    return out


def ages():
    """Single-year age by state and year (civilian population), both sexes and women."""
    out = {}  # st -> year -> {'all': [86], 'f': [86]}
    files = [(p, get_csv(p)) for p in AGE_FILES] + [newest_vintage('age')]
    for path, rows in files:
        for r in rows:
            if r['SEX'] not in ('0', '2') or r['AGE'] == '999':
                continue
            st = 'US' if r['STATE'] in ('0', '00') else FIPS.get(r['STATE'].zfill(2))
            if not st:
                continue
            a = int(r['AGE'])
            for k, v in r.items():
                if k.startswith('POPEST') and k.endswith('_CIV'):
                    y = k[6:10]
                    if '2009' in path and y == '2010' or ('2020' in path and 'SC-EST2020' in path.upper() and y == '2020'):
                        continue
                    arr = out.setdefault(st, {}).setdefault(y, {}).setdefault('all' if r['SEX'] == '0' else 'f', [0] * 86)
                    arr[a] = float(v)
        log('Demographics', path.split('/')[-1], 'ok', f'{len(rows)} rows')
    return out


def land_area():
    z = zipfile.ZipFile(io.BytesIO(http_get(GAZ, timeout=120)))
    lines = z.read(z.namelist()[0]).decode('latin-1').splitlines()
    hd = [c.strip() for c in lines[0].split('\t')]
    i = hd.index('ALAND_SQMI')
    out = {}
    for l in lines[1:]:
        p = l.split('\t')
        if p[0] in ABBR:
            out[p[0]] = out.get(p[0], 0) + float(p[i])
    out['US'] = sum(out.values())
    return out


def xlsx_rows(blob):
    """Rows of the first sheet of an .xlsx as {column letter: value}, standard library only."""
    import re
    import xml.etree.ElementTree as ET
    z = zipfile.ZipFile(io.BytesIO(blob))
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', ns):
            shared.append(''.join(t.text or '' for t in si.iter('{%s}t' % ns['m'])))
    sheet = sorted(n for n in z.namelist() if n.startswith('xl/worksheets/sheet'))[0]
    for row in ET.fromstring(z.read(sheet)).iter('{%s}row' % ns['m']):
        out = {}
        for c in row.findall('m:c', ns):
            col = re.match(r'[A-Z]+', c.get('r')).group(0)
            v = c.find('m:v', ns)
            if v is None:
                isv = c.find('m:is', ns)
                out[col] = ''.join(t.text or '' for t in isv.iter('{%s}t' % ns['m'])) if isv is not None else None
            elif c.get('t') == 's':
                out[col] = shared[int(v.text)]
            elif c.get('t') in ('str', 'inlineStr'):
                out[col] = v.text
            else:
                try:
                    out[col] = float(v.text)
                except (TypeError, ValueError):
                    out[col] = v.text
        yield out


def urban():
    out, tot = {}, {'2010': [0, 0], '2020': [0, 0]}
    for r in xlsx_rows(http_get(URBAN, timeout=120)):
        st = r.get('B')
        if st not in ABBR:
            continue
        for y, tp, up in (('2020', 'D', 'E'), ('2010', 'I', 'J')):
            t, u = r.get(tp), r.get(up)
            if isinstance(t, float) and isinstance(u, float) and t:
                out.setdefault(st, {})[y] = round(u / t * 100, 2)
                tot[y][0] += u
                tot[y][1] += t
    out['US'] = {y: round(u / t * 100, 2) for y, (u, t) in tot.items() if t}
    return out


# CDC/NCHS life expectancy at birth by state, one file for every year from 2018; the file name ends in the newest year
LIFE = 'https://www.cdc.gov/nchs/data-visualization/state-life-expectancy/data/USLT_State_2018_{}.csv'
BOT = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
LIFE_COPY = os.path.join(C.ROOT, 'archive', 'source', 'cdc_state_life_expectancy_2018_2024.csv')  # used if CDC does not answer
NAMES = {'Alabama': 'AL', 'Alaska': 'AK', 'Arizona': 'AZ', 'Arkansas': 'AR', 'California': 'CA', 'Colorado': 'CO', 'Connecticut': 'CT',
         'Delaware': 'DE', 'District of Columbia': 'DC', 'Florida': 'FL', 'Georgia': 'GA', 'Hawaii': 'HI', 'Idaho': 'ID', 'Illinois': 'IL',
         'Indiana': 'IN', 'Iowa': 'IA', 'Kansas': 'KS', 'Kentucky': 'KY', 'Louisiana': 'LA', 'Maine': 'ME', 'Maryland': 'MD',
         'Massachusetts': 'MA', 'Michigan': 'MI', 'Minnesota': 'MN', 'Mississippi': 'MS', 'Missouri': 'MO', 'Montana': 'MT',
         'Nebraska': 'NE', 'Nevada': 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY',
         'North Carolina': 'NC', 'North Dakota': 'ND', 'Ohio': 'OH', 'Oklahoma': 'OK', 'Oregon': 'OR', 'Pennsylvania': 'PA',
         'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', 'Tennessee': 'TN', 'Texas': 'TX', 'Utah': 'UT',
         'Vermont': 'VT', 'Virginia': 'VA', 'Washington': 'WA', 'West Virginia': 'WV', 'Wisconsin': 'WI', 'Wyoming': 'WY',
         'United States': 'US'}


def life_expectancy():
    """{state: {year: years}}, both sexes, including the national figure."""
    now = dt.date.today().year
    for last in range(now - 1, 2023, -1):
        try:
            txt = http_get(LIFE.format(last), timeout=60, tries=1, headers=BOT).decode('utf-8-sig')
        except Exception:  # not published yet (or no answer): try the year before
            if last > 2024:
                continue
            with open(LIFE_COPY, encoding='utf-8-sig') as f:
                txt = f.read()
        out = {}
        for r in csv.DictReader(io.StringIO(txt)):
            st = NAMES.get((r.get('Location') or r.get('State') or '').strip())  # CDC renamed the columns in 2026
            if st and r.get('Sex') == 'Total':
                try:
                    out.setdefault(st, {})[r['Year']] = float(r.get('Life Expectancy') or r.get('LEB') or '')
                except ValueError:
                    pass
        years = sorted({y for v in out.values() for y in v})
        if len(out) < 52 or not years:
            raise ValueError(f'{len(out)} areas in the file, expected 52')
        log('Demographics', 'CDC life expectancy', 'ok', f'{len(out)} areas, {years[0]} to {years[-1]}')
        return out


AGE_BANDS = [('0-14', 0, 14), ('15-24', 15, 24), ('25-44', 25, 44), ('45-64', 45, 64), ('65-79', 65, 79), ('80+', 80, 85)]


def median_age(arr):
    tot = sum(arr)
    half, run = tot / 2, 0
    for a, n in enumerate(arr):
        if run + n >= half and n:
            return a + (half - run) / n
        run += n
    return None


def build(offline=False, key=''):
    if offline:
        prev = C.read_json('demo.json')
        if prev:
            return prev
    metrics = {}  # key -> {st: {year: v}}

    def put(m, st, y, v, nd=2):
        if v is not None:
            metrics.setdefault(m, {}).setdefault(st, {})[str(y)] = round(v, nd)

    F = update_fred(offline, key)
    try:
        T = totals()
    except Exception as e:
        log('Demographics', 'population totals', 'FAILED', f'{type(e).__name__}: {e}')
        T = {}
    try:
        A = ages()
    except Exception as e:
        log('Demographics', 'age by state', 'FAILED', f'{type(e).__name__}: {e}')
        A = {}
    try:
        L = land_area()
    except Exception as e:
        log('Demographics', 'land area', 'FAILED', f'{type(e).__name__}: {e}')
        L = {}
    try:
        U = urban()
    except Exception as e:
        log('Demographics', 'urban share', 'FAILED', f'{type(e).__name__}: {e}')
        U = {}
    try:
        LE = life_expectancy()
    except Exception as e:
        log('Demographics', 'CDC life expectancy', 'FAILED', f'{type(e).__name__}: {e}')
        LE = (C.read_json('demo.json') or {}).get('metrics', {}).get('life', {})  # keep the last good copy

    # population: FRED (Census, thousands) for 2000-2009 where the files do not reach, the files after
    for st in ABBR:
        for y, v in (F.get('pop', {}).get(st) or {}).items():
            put('pop', st, y, v * 1000, 0)
    for st, ys in T.items():
        for y, d in ys.items():
            if 'pop' in d:
                put('pop', st, y, d['pop'], 0)
    for y in {y for st in ABBR for y in metrics.get('pop', {}).get(st, {})}:
        vals = [metrics['pop'][st].get(y) for st in ABBR]
        if all(v is not None for v in vals):
            put('pop', 'US', y, sum(vals), 0)
    P = metrics.get('pop', {})
    FP = {st: dict(ys) for st, ys in (F.get('pop') or {}).items()}
    FP['US'] = {y: sum(FP[st][y] for st in ABBR) for y in (FP.get('CA') or {}) if all(y in FP.get(st, {}) for st in ABBR)}
    for st, ys in P.items():
        for y, v in ys.items():
            g = T.get(st, {}).get(y, {}).get('g')
            if g is not None:
                put('growth', st, y, g, 2)
            elif int(y) <= 2010 and FP.get(st, {}).get(y) and FP[st].get(str(int(y) - 1)):  # 2001-2010: FRED's intercensal series
                put('growth', st, y, (FP[st][y] / FP[st][str(int(y) - 1)] - 1) * 100, 2)
            if L.get(st):
                put('density', st, y, v / L[st], 1)
    # components of change, per 1,000 residents
    for st, ys in T.items():
        for y, d in ys.items():
            if int(y) < 2011:
                continue
            if 'rdom' in d and st != 'US':
                put('dommig', st, y, d['rdom'], 2)
            if 'dom' in d and st != 'US':
                put('dommigN', st, y, d['dom'], 0)
            if 'rintl' in d:
                put('intlmig', st, y, d['rintl'], 2)
            if 'rbirth' in d:
                put('birthrate', st, y, d['rbirth'], 2)
    # age structure and fertility
    bands = {}
    for st, ys in A.items():
        for y, d in ys.items():
            arr = d.get('all')
            if not arr or not sum(arr):
                continue
            tot = sum(arr)
            put('medage', st, y, median_age(arr), 1)
            put('working', st, y, sum(arr[15:65]) / tot * 100, 2)
            put('old', st, y, sum(arr[65:]) / tot * 100, 2)
            put('young', st, y, sum(arr[:15]) / tot * 100, 2)
            put('oadr', st, y, sum(arr[65:]) / sum(arr[15:65]) * 100, 1)
            bands.setdefault(st, {})[y] = [round(sum(arr[a:b + 1]) / tot * 100, 2) for _, a, b in AGE_BANDS]
            w = d.get('f')
            births = T.get(st, {}).get(str(int(y) + 1), {}).get('births')  # births from July y to June y+1
            if w and births and int(y) >= 2010:
                put('gfr', st, int(y) + 1, births / sum(w[15:45]) * 1000, 1)
    # FRED groups
    for grp, nd in (('inc', 0), ('incR', 0), ('pov', 1), ('lfpr', 1), ('ba', 1), ('hs', 1)):
        for st, ys in (F.get(grp) or {}).items():
            for y, v in ys.items():
                put(grp, st, y, v, nd)
    for k in ('ba', 'hs'):  # FRED's national ACS line stopped in 2012; show states only
        metrics.get(k, {}).pop('US', None)
    for st, ys in LE.items():
        for y, v in ys.items():
            put('life', st, y, v, 1)
    for st, ys in U.items():
        for y, v in ys.items():
            put('urban', st, y, v, 1)
    # jobs by industry: thousands, annual average
    emp = {}
    for k, _, _, _ in SECTORS:
        for st, ys in (F.get(f'emp.{k}') or {}).items():
            for y, v in ys.items():
                emp.setdefault(st, {}).setdefault(y, {})[k] = round(v, 1)
    for st, ys in (F.get('emp.total') or {}).items():
        for y, v in ys.items():
            if y in emp.get(st, {}):
                emp[st][y]['total'] = round(v, 1)
    this_year = str(dt.date.today().year)
    for st in emp:  # drop a partial current year
        emp[st].pop(this_year, None)

    years = sorted({y for m in metrics.values() for ys in m.values() for y in ys})
    return {
        'generated': C.now_utc().isoformat(timespec='minutes'),
        'years': years,
        'land': {k: round(v) for k, v in L.items()},
        'metrics': metrics,
        'ageBands': [b[0] for b in AGE_BANDS],
        'ages': bands,
        'sectors': [[k, label] for k, _, _, label in SECTORS],
        'emp': emp,
    }
