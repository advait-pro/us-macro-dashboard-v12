"""US oil and gas. Builds site/data/oilgas.json (and oilgas-map.json via oilgas_geo, oilgas-wells.json
via oilgas_wells).

Every number here is published by a US government agency; nothing is filled in or modelled.
Where EIA publishes a forecast next to history (the Short-Term Energy Outlook), the forecast months
are kept apart and marked as EIA estimates.

Sources (none needs a key)
  EIA history tables (www.eia.gov/dnav/...xls): crude and gas production by state, rigs, prices,
    stocks, refinery capacity and utilization, imports by origin, exports by destination, LNG exports
    by destination, PADD-to-PADD pipeline movements, weekly gas storage.
  EIA Short-Term Energy Outlook workbook: monthly crude and gas production by region (Permian, Bakken,
    Eagle Ford, Appalachia, Haynesville, Federal Gulf), 2022 onward, history and forecast.
  EIA Drilling Productivity Report (discontinued mid-2024): the same regions plus Anadarko and
    Niobrara, January 2007 to June 2024.
  EIA U.S. Crude Oil and Natural Gas Proved Reserves, year-end 2024: proved (1P) reserves and
    production by shale play, by state and for the federal Gulf.
  EIA Refinery Capacity Report (January 1, 2026): every operable refinery, crude distillation and
    downstream unit capacity.
  EIA U.S. liquefaction capacity workbook: LNG export trains, capacity, status, in-service dates.
  EIA company-level imports: crude imports by port of entry and country.
  EIA state-to-state natural gas pipeline capacity workbook.
  Census Bureau gazetteer files: county and place centres, used only to place LNG terminals and ports
    (which EIA no longer publishes as map points), and labelled as such on the page.
"""
import datetime as dt
import io
import os
import re
import time
import zipfile

import common as C
from common import log, http_get

EIA = 'https://www.eia.gov'
CACHE = os.path.join(C.ARCH, 'oilgas_cache.json')
TODAY = dt.date.today()

# ---------------------------------------------------------------- readers


def dnav(path):
    """All series in an EIA dnav history workbook -> {sourcekey: (description, [[date, value], ...])}."""
    import xlrd
    b = xlrd.open_workbook(file_contents=http_get(f'{EIA}/dnav/{path}', timeout=120))
    out = {}
    for sh in b.sheets():
        if not sh.name.startswith('Data') or sh.nrows < 4:
            continue
        for c in range(1, sh.ncols):
            key, desc = str(sh.cell_value(1, c)).strip(), str(sh.cell_value(2, c)).strip()
            pts = []
            for r in range(3, sh.nrows):
                d, v = sh.cell_value(r, 0), sh.cell_value(r, c)
                if d == '' or v == '' or v is None:
                    continue
                try:
                    day = xlrd.xldate_as_datetime(d, b.datemode).date()
                    pts.append([day.isoformat(), float(v)])
                except Exception:
                    continue
            if key and pts:
                out[key] = (desc, pts)
    return out


def xlsx(url):
    import openpyxl
    return openpyxl.load_workbook(io.BytesIO(http_get(url, timeout=180)), read_only=True, data_only=True)


def monthly(pts):
    """dnav monthly dates are the 15th; store as YYYY-MM-01."""
    return [[p[0][:7] + '-01', p[1]] for p in pts]


def rnd(pts, nd=1):
    return [[t, round(v, nd)] for t, v in pts]


def weekly_cache(cache, name, fn, days=7, offline=False):
    t = cache.get('_t', {}).get(name, 0)
    if cache.get(name) and (offline or (time.time() - t) / 86400 < days):
        return cache[name]
    if offline:
        return cache.get(name)
    try:
        v = fn()
        if not v:
            raise RuntimeError('nothing returned')
        cache[name] = v
        cache.setdefault('_t', {})[name] = time.time()
        log('Oil & gas', name, 'ok')
    except Exception as e:
        log('Oil & gas', name, 'STALE' if name in cache else 'FAILED', f'{type(e).__name__}: {e}')
    return cache.get(name)


# ---------------------------------------------------------------- state lookups
STATES = {'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado',
          'CT': 'Connecticut', 'DE': 'Delaware', 'FL': 'Florida', 'GA': 'Georgia', 'HI': 'Hawaii', 'ID': 'Idaho',
          'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas', 'KY': 'Kentucky', 'LA': 'Louisiana',
          'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts', 'MI': 'Michigan', 'MN': 'Minnesota',
          'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana', 'NE': 'Nebraska', 'NV': 'Nevada',
          'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico', 'NY': 'New York', 'NC': 'North Carolina',
          'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma', 'OR': 'Oregon', 'PA': 'Pennsylvania',
          'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota', 'TN': 'Tennessee', 'TX': 'Texas',
          'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington', 'WV': 'West Virginia',
          'WI': 'Wisconsin', 'WY': 'Wyoming', 'DC': 'District of Columbia'}
BY_NAME = {v.upper(): k for k, v in STATES.items()}


def state_of(desc, then=''):
    """'Texas Field Production of Crude Oil' -> 'TX'. 'then' is the text that must follow the name, so that
    a part of a state ('Alaska South Field Production...') is not taken for the whole state."""
    for name, ab in sorted(BY_NAME.items(), key=lambda x: -len(x[0])):
        if desc.upper().startswith(f'{name} {then}'.upper()):
            return ab
    return None


# ---------------------------------------------------------------- production by state
def production_by_state():
    crude = dnav('pet/xls/PET_CRD_CRPDN_ADC_MBBLPD_M.xls')
    gas = dnav('ng/xls/NG_PROD_SUM_A_EPG0_VGM_MMCF_M.xls')
    out = {'crude': {}, 'gas': {}, 'crude_name': 'Field production of crude oil, thousand barrels a day',
           'gas_name': 'Marketed natural gas production, billion cubic feet a day'}
    for key, (desc, pts) in crude.items():
        if 'Field Production of Crude Oil' not in desc:
            continue
        if desc.startswith('U.S.'):
            out['crude']['US'] = rnd(monthly(pts), 0)
        elif 'Federal Offshore--Gulf' in desc:
            out['crude']['GOM'] = rnd(monthly(pts), 0)
        else:
            st = state_of(desc, 'Field Production of Crude Oil')
            if st:
                out['crude'][st] = rnd(monthly(pts), 0)
    for key, (desc, pts) in gas.items():
        if 'Marketed Production' not in desc or 'MMcf' not in desc and 'Million Cubic Feet' not in desc:
            continue
        mp = []
        for t, v in monthly(pts):  # MMcf a month -> Bcf a day
            y, m = int(t[:4]), int(t[5:7])
            days = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.date(y, m, 1)).days
            mp.append([t, round(v / days / 1000, 3)])
        if desc.startswith('U.S.'):
            out['gas']['US'] = mp
        elif 'Federal Offshore--Gulf' in desc or 'Federal Offshore Gulf' in desc:
            out['gas']['GOM'] = mp
        else:
            st = state_of(desc)
            if st:
                out['gas'][st] = mp
    return out


# ---------------------------------------------------------------- basins
BASINS = [
    # key, name, STEO region code, DPR sheet, reserves play (table 2/4 basin label), states, note
    ('permian', 'Permian', 'PM', 'Permian Region', 'Permian', ['TX', 'NM']),
    ('bakken', 'Bakken / Williston', 'BK', 'Bakken Region', 'Williston', ['ND', 'MT']),
    ('eagleford', 'Eagle Ford', 'EF', 'Eagle Ford Region', 'Western Gulf', ['TX']),
    ('appalachia', 'Appalachian (Marcellus, Utica)', 'AP', 'Appalachia Region', 'Appalachian', ['PA', 'WV', 'OH']),
    ('haynesville', 'Haynesville', 'HA', 'Haynesville Region', 'TX-LA-MS Salt', ['LA', 'TX']),
    ('anadarko', 'Anadarko', None, 'Anadarko Region', 'Anadarko', ['OK', 'TX']),
    ('dj', 'Denver-Julesburg (Niobrara)', None, 'Niobrara Region', 'Denver-Julesburg', ['CO', 'WY']),
    ('powder', 'Powder River', None, None, None, ['WY']),
    ('gom', 'Gulf of Mexico (federal offshore)', 'GLF', None, None, []),
]


def steo():
    """STEO regional production: history months and forecast months, kept apart."""
    wb = xlsx(f'{EIA}/outlooks/steo/xls/STEO_m.xlsx')
    dates = {r[0]: r[3] for r in wb['Dates'].iter_rows(values_only=True) if r and r[0]}
    last_hist = str([v for k, v in dates.items() if str(k).startswith('Last Historical Month')][0])
    first = str([v for k, v in dates.items() if str(k).startswith('Table Beginning Month')][0])
    lh = f'{last_hist[:4]}-{last_hist[4:6]}-01'
    y0, m0 = int(first[:4]), int(first[4:6])
    want = {'COPR': 'crude', 'NGMP': 'gas', 'PAPR': 'crude', 'RIGS': 'rigs', 'NWC': 'completions',
            'DUCS': 'ducs', 'CONWR': 'newwell_oil_per_rig', 'NGNWR': 'newwell_gas_per_rig'}
    out = {'last_hist': lh, 'forecast_from': None, 'series': {}, 'vintage': str(dates.get('Forecast Month -', ''))}
    for tab in ('4atab', '5atab', '10atab'):
        for r in wb[tab].iter_rows(values_only=True):
            code = r[0] if r else None
            if not isinstance(code, str):
                continue
            pre = next((p for p in sorted(want, key=len, reverse=True) if code.startswith(p)), None)
            if not pre:
                continue
            reg = code[len(pre):]
            if pre == 'PAPR' and reg != 'GLF':
                continue
            if pre == 'NGMP' and reg not in ('AP', 'BK', 'EF', 'HA', 'PM', 'R48', 'PGLF'):
                continue
            reg = 'GLF' if reg in ('PGLF',) else reg
            hist, fc = [], []
            for i, v in enumerate(r[2:]):
                if not isinstance(v, (int, float)):
                    continue
                y, m = y0 + (m0 - 1 + i) // 12, (m0 - 1 + i) % 12 + 1
                t = f'{y:04d}-{m:02d}-01'
                (hist if t <= lh else fc).append([t, v])
            if hist:
                out['series'][f'{want[pre]}_{reg}'] = {'hist': hist, 'fc': fc}
    return out


def dpr():
    """Drilling Productivity Report history (EIA stopped it in mid-2024)."""
    wb = xlsx(f'{EIA}/petroleum/drilling/xls/dpr-data.xlsx')
    out = {}
    for ws in wb.worksheets:
        if 'Region' not in ws.title or ws.title == 'RegionCounties':
            continue
        oil, gas, rigs = [], [], []
        for r in ws.iter_rows(min_row=3, values_only=True):
            if not isinstance(r[0], dt.datetime):
                continue
            t = r[0].date().isoformat()
            if isinstance(r[4], (int, float)):
                oil.append([t, round(r[4] / 1000, 1)])  # bbl/d -> thousand bbl/d
            if isinstance(r[7], (int, float)):
                gas.append([t, round(r[7] / 1e6, 3)])  # Mcf/d -> Bcf/d
            if isinstance(r[1], (int, float)):
                rigs.append([t, r[1]])
        out[ws.title] = {'crude': oil, 'gas': gas, 'rigs': rigs}
    return out


def reserves():
    """Proved reserves, year-end 2024 report (tables 2, 4, 5, 6, 7, 8)."""
    url = f'{EIA}/naturalgas/crudeoilreserves/'
    page = http_get(url).decode('utf-8', 'replace')
    m = re.search(r'excel/ARR_(\d{4})_TABLES_ALL\.xlsx', page)
    year = m.group(1)
    wb = xlsx(f'{url}excel/ARR_{year}_TABLES_ALL.xlsx')

    def play_table(name, unit):
        rows = list(wb[name].iter_rows(values_only=True))
        hdr = next(i for i, r in enumerate(rows) if r and r[0] == 'Basin')
        years = sorted({v for rr in rows[hdr - 1:hdr + 2] for v in rr if isinstance(v, int) and 2000 < v < 2100})
        out = []
        for r in rows[hdr + 1:]:
            if not r or not isinstance(r[3], (int, float)):
                if r and r[0] and str(r[0]).startswith(('Notes', 'Source')):
                    break
                continue
            if not r or not r[0] or str(r[0]).startswith(('Notes', 'Source')):
                if out and not r[0]:
                    continue
                if r and r[0] and str(r[0]).startswith(('Notes', 'Source')):
                    break
                continue
            vals = [v for v in r[3:9]]
            out.append({'basin': str(r[0]).strip(), 'play': (r[1] or '').strip(), 'states': (r[2] or '').strip(),
                        'prod_prev': vals[0], 'res_prev': vals[1], 'prod': vals[2], 'res': vals[3]})
        return {'unit': unit, 'years': years, 'rows': out}

    def state_table(name):
        """Columns: proved reserves at the start of the year, revisions, extensions, divestitures,
        acquisitions, production, proved producing, proved nonproducing, proved reserves at year end."""
        out = []
        for r in wb[name].iter_rows(values_only=True):
            if not r or not isinstance(r[0], str) or r[0].startswith(('(', 'Notes', 'Source', 'Return', 'Table', 'State')):
                continue
            v = [c if isinstance(c, (int, float)) else None for c in r[1:10]]
            if v[0] is None and v[8] is None:
                continue
            out.append({'area': r[0].strip(), 'sub': r[0].startswith(' '), 'res_prev': v[0], 'prod': v[5],
                        'producing': v[6], 'nonproducing': v[7], 'res': v[8]})
        return out

    def history(name):
        rows = list(wb[name].iter_rows(values_only=True))
        out = []
        for r in rows:
            if r and isinstance(r[0], int) and 2000 < r[0] < 2100:
                nums = [c for c in r[1:] if isinstance(c, (int, float))]
                out.append([r[0]] + nums)
        hdr_i = next(i for i, r in enumerate(rows) if r and r[0] in ('Year',))
        hdr = [str(c or '').replace('\n', ' ').strip() for c in rows[hdr_i] if c]
        return {'header': hdr, 'rows': out}

    return {'year': int(year), 'url': f'{url}',
            'oil_plays': play_table('2', 'million barrels'), 'gas_plays': play_table('4', 'trillion cubic feet'),
            'oil_states': state_table('6'), 'gas_states': state_table('8'),
            'oil_hist': history('5'), 'gas_hist': history('7')}


# ---------------------------------------------------------------- refineries
DOWNSTREAM = {
    'VACUUM DISTILLATION': 'Vacuum distillation',
    'CAT CRACKING: FRESH FEED': 'Catalytic cracking',
    'CAT HYDROCRACKING': 'Hydrocracking',
    'THERM CRACKING, DELAYED COKING': 'Coking', 'THERM CRACKING, FLUID COKING': 'Coking',
    'CAT REFORMING': 'Catalytic reforming',
    'DESULFURIZATION': 'Hydrotreating',
    'ALKYLATES': 'Alkylation',
}


def refineries():
    page = http_get(f'{EIA}/petroleum/refinerycapacity/').decode('utf-8', 'replace')
    f = re.search(r'href="(refcap\d\d)\.xlsx"', page).group(1)
    wb = xlsx(f'{EIA}/petroleum/refinerycapacity/{f}.xlsx')
    sites = {}
    for r in wb.active.iter_rows(min_row=2, values_only=True):
        corp, _, per, co, rdist, state, site, padd, prod, supply, q = r[:11]
        k = (co, site, state)
        s = sites.setdefault(k, {'corp': corp, 'co': co, 'site': site, 'state': state, 'padd': str(padd),
                                 'district': rdist, 'oper': 0, 'idle': 0, 'cd': 0, 'down': {}})
        q = q or 0
        if supply.startswith('Atmospheric Crude Distillation Capacity (barrels per calendar day)'):
            if prod == 'OPERATING CAPACITY':
                s['oper'] = q
            elif prod == 'IDLE CAPACITY':
                s['idle'] = q
            elif prod == 'TOTAL OPERABLE CAPACITY':
                s['cd'] = q
        elif supply.startswith('Downstream Charge Capacity, Current Year (barrels per calendar day)'):
            for pre, lab in DOWNSTREAM.items():
                if prod.startswith(pre):
                    s['down'][lab] = s['down'].get(lab, 0) + q
        elif supply.startswith('Production Capacity, Current Year') and prod == 'ALKYLATES':
            s['down']['Alkylation'] = s['down'].get('Alkylation', 0) + q
    out = [s for s in sites.values() if s['cd'] or s['oper'] or s['idle']]
    for s in out:
        s['status'] = 'Operating' if s['oper'] and not s['idle'] else ('Idle' if s['idle'] and not s['oper'] else 'Partly idle')
    return {'asof': f'January 1, 20{f[-2:]}', 'file': f'{f}.xlsx', 'sites': out}


# ---------------------------------------------------------------- LNG
def lng_capacity():
    page = http_get(f'{EIA}/naturalgas/data.php').decode('utf-8', 'replace')
    files = re.findall(r'liquefactioncapacity/(U\.S\.liquefactioncapacity_(\d{4})_Q?(\d)Q?\.xlsx)', page)
    f, y, q = sorted(files, key=lambda x: (x[1], x[2]))[-1]
    wb = xlsx(f'{EIA}/naturalgas/importsexports/liquefactioncapacity/{f}')
    ws = wb[[n for n in wb.sheetnames if n.startswith('Existing')][0]]
    trains, cur = [], None
    for r in ws.iter_rows(min_row=4, values_only=True):
        if not r or (r[0] is None and r[1] is None):
            continue
        if isinstance(r[0], str) and r[0].strip().startswith(('Total', 'Note', 'Source', '1', '*')):
            if r[0].strip().startswith(('Note', 'Source')):
                break
            continue
        name = (r[0] or cur or '').strip()
        cur = name
        if not isinstance(r[2], (int, float)):
            continue
        d = r[8] if isinstance(r[8], dt.datetime) else None
        trains.append({'project': name, 'train': (r[1] or '').strip() if isinstance(r[1], str) else str(r[1] or ''),
                       'bcfd': round(r[2], 3), 'mtpa': r[3] if isinstance(r[3], (int, float)) else None,
                       'peak_bcfd': r[4] if isinstance(r[4], (int, float)) else None,
                       'status': (r[7] or '').strip(), 'inservice': d.date().isoformat() if d else (str(r[8]) if r[8] else None),
                       'state': (r[10] or '').strip() if isinstance(r[10], str) else ''})
    ws = wb[[n for n in wb.sheetnames if n.startswith('Approved')][0]]
    approved = []
    for r in ws.iter_rows(min_row=5, values_only=True):
        if not r or not isinstance(r[0], str) or r[0].startswith(('Note', 'Source', 'Total')):
            continue
        cap = r[5] if isinstance(r[5], (int, float)) else None
        approved.append({'project': r[0].strip(), 'op': (r[1] or '').strip() if isinstance(r[1], str) else '',
                         'bcfd': cap, 'status': (r[7] or '').strip() if isinstance(r[7], str) else '',
                         'state': (r[8] or '').strip() if isinstance(r[8], str) else ''})
    # drop the sheet's footnote rows, and footnote letters stuck to a status ("Under constructionH")
    approved = [a for a in approved if len(a['project']) < 70 and (a['status'] or a['bcfd'])]
    for x in trains + approved:
        x['status'] = re.sub(r'(?<=[a-z])[A-H]$', '', x['status'] or '').strip().capitalize()
        x['project'] = re.sub(r'(?<=LNG)[A-H]$', '', x['project'])
    return {'file': f, 'asof': f'{y} Q{q}', 'trains': trains, 'approved': approved}


# Facilities EIA lists, with the county or parish each sits in (from the projects' FERC filings).
# The page places each at the Census centre of that county and says so.
LNG_SITES = {
    'Sabine Pass': ('Cameron', 'LA', 'Cheniere Energy'), 'Cove Point': ('Calvert', 'MD', 'Berkshire Hathaway Energy'),
    'Corpus Christi': ('San Patricio', 'TX', 'Cheniere Energy'), 'Cameron': ('Cameron', 'LA', 'Sempra, TotalEnergies, Mitsui, MUFG'),
    'Freeport': ('Brazoria', 'TX', 'Freeport LNG'), 'Elba Island': ('Chatham', 'GA', 'Kinder Morgan'),
    'Calcasieu Pass': ('Cameron', 'LA', 'Venture Global'), 'Plaquemines': ('Plaquemines', 'LA', 'Venture Global'),
    'Golden Pass': ('Jefferson', 'TX', 'QatarEnergy, ExxonMobil'), 'Port Arthur': ('Jefferson', 'TX', 'Sempra'),
    'Rio Grande': ('Cameron', 'TX', 'NextDecade'), 'CP2': ('Cameron', 'LA', 'Venture Global'),
    'Woodside Louisiana': ('Calcasieu', 'LA', 'Woodside Energy'), 'Driftwood': ('Calcasieu', 'LA', 'Woodside Energy'),
    'Lake Charles': ('Calcasieu', 'LA', 'Energy Transfer'), 'Commonwealth': ('Cameron', 'LA', 'Commonwealth LNG'),
    'Texas LNG': ('Cameron', 'TX', 'Glenfarne'), 'Delfin': ('Cameron', 'LA', 'Delfin Midstream'),
    'Magnolia': ('Calcasieu', 'LA', 'Glenfarne'), 'Kenai': ('Kenai Peninsula', 'AK', 'Marathon Petroleum'),
    'Alaska': ('Kenai Peninsula', 'AK', 'Glenfarne'), 'Gulfstream': ('Plaquemines', 'LA', 'Gulfstream LNG'),
    'Cheniere Corpus': ('San Patricio', 'TX', 'Cheniere Energy'),
}


# ---------------------------------------------------------------- gazetteer (for placing points)
def gazetteer():
    base = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2023_Gazetteer/'
    out = {'county': {}, 'place': {}}
    for kind, f in (('county', '2023_Gaz_counties_national.zip'), ('place', '2023_Gaz_place_national.zip')):
        z = zipfile.ZipFile(io.BytesIO(http_get(base + f, timeout=120)))
        txt = z.read(z.namelist()[0]).decode('latin-1').splitlines()
        hdr = [h.strip() for h in txt[0].split('\t')]
        iu, iname, ilat, ilon = hdr.index('USPS'), hdr.index('NAME'), hdr.index('INTPTLAT'), hdr.index('INTPTLONG')
        for line in txt[1:]:
            c = line.split('\t')
            name = c[iname].strip()
            if kind == 'county':
                name = re.sub(r' (County|Parish|Borough|Census Area|City and Borough|Municipality)$', '', name)
            else:
                name = re.sub(r' (city|town|CDP|village|borough|municipality)$', '', name)
            out[kind][f'{name.upper()}|{c[iu]}'] = [float(c[ilon]), float(c[ilat])]
    return out


# ---------------------------------------------------------------- trade
def imports_by_port():
    """Crude imports by port of entry and origin, last 12 reported months (EIA company-level imports)."""
    page = http_get(f'{EIA}/petroleum/imports/companylevel/').decode('utf-8', 'replace')
    links = re.findall(r'archive/(\d{4})/(\d{4})_(\d\d)/data/import\.xlsx', page)
    months = sorted({(y, m) for y, _, m in links})[-12:]
    ports, periods = {}, []
    for y, m in months:
        wb = xlsx(f'{EIA}/petroleum/imports/companylevel/archive/{y}/{y}_{m}/data/import.xlsx')
        rows = wb.worksheets[0].iter_rows(values_only=True)
        hdr = list(next(rows))
        ix = {h: i for i, h in enumerate(hdr)}
        periods.append(f'{y}-{m}')
        for r in rows:
            if not r or 'CRUDE' not in str(r[ix['PROD_NAME']]).upper():
                continue
            city = str(r[ix['PORT_CITY']]).strip()
            p = ports.setdefault(city, {'port': city, 'padd': r[ix['PORT_PADD']], 'kb': 0, 'by': {}})
            q = r[ix['QUANTITY']] or 0  # thousand barrels in the month
            p['kb'] += q
            ctry = str(r[ix['CNTRY_NAME']]).strip().title()
            p['by'][ctry] = p['by'].get(ctry, 0) + q
    days = sum((dt.date(int(y) + (int(m) == 12), int(m) % 12 + 1, 1) - dt.date(int(y), int(m), 1)).days for y, m in months)
    for p in ports.values():
        p['kbd'] = round(p['kb'] / days, 1)
        p['by'] = sorted(([k, round(v / days, 1)] for k, v in p['by'].items()), key=lambda x: -x[1])[:6]
        del p['kb']
    return {'from': periods[0], 'to': periods[-1], 'ports': sorted(ports.values(), key=lambda p: -p['kbd'])}


def pipeline_capacity():
    """EIA state-to-state gas pipeline capacity: max capacity of each major interstate pipeline, the
    states it crosses, and region-to-region capacity."""
    wb = xlsx(f'{EIA}/naturalgas/pipelines/EIA-StatetoStateCapacity.xlsx')
    rows = [r[1:] if r and r[0] is None else r for r in wb['Major Pipeline Summary'].iter_rows(values_only=True)]
    hdr = next(r for r in rows if r and r[0] == 'Pipeline')
    year = next(v for v in hdr if isinstance(v, int))
    pipes = {}
    for r in rows:
        if not r or not r[0] or r[0] == 'Pipeline' or not isinstance(r[0], str) or len(r) < 5:
            continue
        name = r[0].strip()
        if name.startswith(('Major Pipeline', 'Note', 'Source')):
            continue
        p = pipes.setdefault(name, {'name': name, 'states': [], 'max': None})
        if r[2] == 'Max Capacity':
            p['max'] = r[4] if isinstance(r[4], (int, float)) else None
        elif isinstance(r[2], str) and isinstance(r[3], str):
            for st in (r[2], r[3]):
                if st not in p['states']:
                    p['states'].append(st)
    reg = []
    for r in wb['Region to Region Capacity Map'].iter_rows(min_row=3, values_only=True):
        r = r[1:] if r and r[0] is None else r
        if r and isinstance(r[0], str) and isinstance(r[1], str) and isinstance(r[2], (int, float)):
            reg.append([r[0].strip(), r[1].strip(), r[2]])
    return {'year': year, 'pipelines': [p for p in pipes.values() if p['max']], 'regions': reg}


PADDS = {'1': 'East Coast', '2': 'Midwest', '3': 'Gulf Coast', '4': 'Rocky Mountain', '5': 'West Coast'}


def padd_moves():
    """Crude oil moved by pipeline between PADDs, monthly (thousand barrels -> thousand b/d)."""
    out = []
    for a in '12345':
        for b in '12345':
            if a == b:
                continue
            try:
                ser = dnav(f'pet/xls/PET_MOVE_PIPE_DC_R{a}0-R{b}0_MBBL_M.xls')
            except Exception:
                continue
            for k, (desc, pts) in ser.items():
                if desc.endswith('of Crude Oil (Thousand Barrels)'):
                    mp = []
                    for t, v in monthly(pts):
                        y, m = int(t[:4]), int(t[5:7])
                        days = (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.date(y, m, 1)).days
                        mp.append([t, round(v / days, 1)])
                    out.append({'from': a, 'to': b, 'pts': mp[-180:]})
    return out


# ---------------------------------------------------------------- market and flows
def pick(tables, key, nd=2, conv=None, mon=False, since=None):
    for t in tables:
        if key in t:
            pts = monthly(t[key][1]) if mon else t[key][1]
            if since:
                pts = [p for p in pts if p[0] >= since]
            if conv:
                pts = [[p[0], conv(p[1])] for p in pts]
            return rnd(pts, nd)
    return []


def market():
    T = {}
    T['spot'] = dnav('pet/xls/PET_PRI_SPT_S1_D.xls')
    T['hh'] = dnav('ng/xls/NG_PRI_FUT_S1_D.xls')
    T['stk'] = dnav('pet/xls/PET_STOC_WSTK_DCU_NUS_W.xls')
    T['cush'] = dnav('pet/xls/PET_STOC_WSTK_DCU_YCUOK_W.xls')
    T['ngs'] = dnav('ng/xls/NG_STOR_WKLY_S1_W.xls')
    T['util'] = dnav('pet/xls/PET_PNP_WIUP_DCU_NUS_W.xls')
    T['rigs'] = dnav('pet/xls/PET_CRD_DRILL_S1_M.xls')
    T['wprod'] = dnav('pet/xls/PET_SUM_SNDW_DCUS_NUS_W.xls')
    T['ngprod'] = dnav('ng/xls/NG_PROD_SUM_DC_NUS_MMCF_M.xls')
    m = {}
    m['wti'] = pick([T['spot']], 'RWTC')
    m['brent'] = pick([T['spot']], 'RBRTE')
    m['hh'] = pick([T['hh']], 'RNGWHHD', 3)
    m['crude_stocks'] = pick([T['stk']], 'WCESTUS1', 1, lambda v: v / 1000)  # million barrels
    m['spr_stocks'] = pick([T['stk']], 'WCSSTUS1', 1, lambda v: v / 1000)
    m['gasoline_stocks'] = pick([T['stk']], 'WGTSTUS1', 1, lambda v: v / 1000)
    m['distillate_stocks'] = pick([T['stk']], 'WDISTUS1', 1, lambda v: v / 1000)
    m['cushing'] = pick([T['cush']], 'W_EPC0_SAX_YCUOK_MBBL', 1, lambda v: v / 1000)
    m['gas_storage'] = pick([T['ngs']], 'NW2_EPG0_SWO_R48_BCF', 0)
    m['util_w'] = pick([T['util']], 'WPULEUS3', 1)
    m['rigs_oil'] = pick([T['rigs']], 'E_ERTRRO_XR0_NUS_C', 0, mon=True)
    m['rigs_gas'] = pick([T['rigs']], 'E_ERTRRG_XR0_NUS_C', 0, mon=True)
    m['rigs_all'] = pick([T['rigs']], 'E_ERTRR0_XR0_NUS_C', 0, mon=True)
    m['crude_w'] = pick([T['wprod']], 'WCRFPUS2', 0)
    # dry gas production, MMcf a month -> Bcf/d
    for k, (desc, pts) in T['ngprod'].items():
        if desc.startswith('U.S. Dry Natural Gas Production'):
            mp = []
            for t, v in monthly(pts):
                y, mo = int(t[:4]), int(t[5:7])
                days = (dt.date(y + (mo == 12), mo % 12 + 1, 1) - dt.date(y, mo, 1)).days
                mp.append([t, round(v / days / 1000, 2)])
            m['drygas'] = mp
    # five-year range for storage and stocks (same week of year)
    return m


def refining_tables():
    cap = {'US': dnav('pet/xls/PET_PNP_CAP1_DCU_NUS_A.xls')}
    util = {'US': dnav('pet/xls/PET_PNP_UNC_DCU_NUS_M.xls')}
    for p in '12345':
        cap[p] = dnav(f'pet/xls/PET_PNP_CAP1_DCU_R{p}0_A.xls')
        util[p] = dnav(f'pet/xls/PET_PNP_UNC_DCU_R{p}0_M.xls')
    out = {'cap': {}, 'util': {}, 'count': []}
    for k, t in cap.items():
        for key, (desc, pts) in t.items():
            if 'Operable Atmospheric Crude Oil Distillation Capacity' in desc and '(Barrels per Calendar Day)' in desc:
                out['cap'][k] = [[p[0][:4], round(p[1] / 1000, 0)] for p in pts]  # thousand b/cd
            if k == 'US' and desc.startswith('U.S. Number of Operable Refineries'):
                out['count'] = [[p[0][:4], p[1]] for p in pts]
    for k, t in util.items():
        for key, (desc, pts) in t.items():
            if 'Percent Utilization of Refinery Operable Capacity' in desc:
                out['util'][k] = rnd(monthly(pts), 1)
    return out


def trade():
    imp = dnav('pet/xls/PET_MOVE_IMPCUS_A2_NUS_EPC0_IM0_MBBLPD_M.xls')
    expd = dnav('pet/xls/PET_MOVE_EXPC_A_EPC0_EEX_MBBLPD_M.xls')
    exp = dnav('pet/xls/PET_MOVE_EXP_DC_NUS-Z00_MBBLPD_M.xls')
    impt = dnav('pet/xls/PET_MOVE_IMP_DC_NUS-Z00_MBBLPD_M.xls')
    ngx = dnav('ng/xls/NG_MOVE_EXPC_S1_M.xls')
    out = {'imp_by': {}, 'exp_by': {}, 'lng_by': {}}
    out['crude_imp'] = pick([impt], 'MCRIMUS2', 0, mon=True)
    out['crude_exp'] = pick([exp], 'MCREXUS2', 0, mon=True)
    for key, (desc, pts) in imp.items():
        m = re.match(r'U\.S\. Imports from (.+?) of Crude Oil', desc)
        if m and 'Persian Gulf' not in desc and 'OPEC' not in desc and 'Non-' not in desc:
            out['imp_by'][m.group(1).strip()] = rnd(monthly(pts), 0)
    for key, (desc, pts) in expd.items():
        m = re.match(r'U\.S\. Exports to (.+?) of Crude Oil', desc)
        if m:
            out['exp_by'][m.group(1).strip()] = rnd(monthly(pts), 0)
    for key, (desc, pts) in ngx.items():
        if key == 'N9133US3':
            out['lng_price'] = [[t, round(v, 2)] for t, v in monthly(pts)]  # $/Mcf, export unit value
            continue
        if not (key.startswith('N91') or key.endswith('_MMCF')) or 'Price' in desc:
            continue
        mp = []
        for t, v in monthly(pts):
            y, mo = int(t[:4]), int(t[5:7])
            days = (dt.date(y + (mo == 12), mo % 12 + 1, 1) - dt.date(y, mo, 1)).days
            mp.append([t, round(v / days / 1000, 3)])  # MMcf a month -> Bcf/d
        if key == 'N9133US2':
            out['lng_total'] = mp
        elif key == 'N9132CN2':
            out['pipe_ca'] = mp
        elif key == 'N9132MX2':
            out['pipe_mx'] = mp
        else:
            m = re.search(r'Exports by Vessels? to (.+?)\s*\(', desc)
            if m and '_EVE_' in key:
                out['lng_by'][m.group(1).strip()] = mp
    return out


# ---------------------------------------------------------------- assemble
def build(offline=False):
    import json
    prev = C.read_json('oilgas.json')
    if offline and prev:
        return prev
    cache = {}
    if os.path.exists(CACHE):
        try:
            cache = json.load(open(CACHE))
        except Exception:
            cache = {}
    out = {'generated': C.now_utc().isoformat(timespec='seconds')}

    def step(name, fn):
        try:
            out[name] = fn()
            log('Oil & gas', name, 'ok')
        except Exception as e:
            log('Oil & gas', name, 'FAILED', f'{type(e).__name__}: {e}')
            if prev and name in prev:
                out[name] = prev[name]  # keep the last good copy

    step('prod', production_by_state)
    step('steo', steo)
    out['dpr'] = weekly_cache(cache, 'dpr', dpr, days=90, offline=offline)  # frozen since mid-2024
    step('reserves', reserves)
    step('refineries', refineries)
    step('refining', refining_tables)
    step('lng', lng_capacity)
    step('trade', trade)
    step('market', market)
    step('padd_moves', padd_moves)
    out['ports_imp'] = weekly_cache(cache, 'ports_imp', imports_by_port, days=7, offline=offline)
    out['gaspipes'] = weekly_cache(cache, 'gaspipes', pipeline_capacity, days=30, offline=offline)
    gaz = weekly_cache(cache, 'gaz', gazetteer, days=365, offline=offline)
    out['basins'] = [{'key': k, 'name': n, 'steo': s, 'dpr': d, 'res': r, 'states': st} for k, n, s, d, r, st in BASINS]
    # place LNG terminals and import ports
    out['places'] = place_points(out, gaz)
    json.dump(cache, open(CACHE, 'w'), separators=(',', ':'))
    return slim(out)


# ---------------------------------------------------------------- size control
def to_monthly(pts):
    """Average of the observations in each calendar month (calculated)."""
    acc = {}
    for t, v in pts:
        if v is None:
            continue
        a = acc.setdefault(t[:7], [0, 0])
        a[0] += v
        a[1] += 1
    return [[k + '-01', round(a[0] / a[1], 2)] for k, a in sorted(acc.items())]


def thin(pts, since):
    """Full detail from `since`; monthly averages before it."""
    old = [p for p in pts if p[0] < since]
    return to_monthly(old) + [p for p in pts if p[0] >= since]


def top_partners(d, n, since, unit_nd=0):
    """Keep the n partners with the most volume over the last 12 months; sum the rest as Other."""
    last = max((p[0] for v in d.values() for p in v), default='')
    if not last:
        return d
    cut = f'{int(last[:4]) - 1}{last[4:]}'
    score = {k: sum(x for t, x in v if t > cut and x) for k, v in d.items()}
    keep = sorted(score, key=lambda k: -score[k])[:n]
    out = {k: [p for p in d[k] if p[0] >= since] for k in keep}
    other = {}
    for k, v in d.items():
        if k in keep:
            continue
        for t, x in v:
            if t >= since and x:
                other[t] = other.get(t, 0) + x
    if other:
        out['Other'] = [[t, round(x, max(unit_nd, 3) if unit_nd else 0)] for t, x in sorted(other.items())]
    return out


def slim(out):
    m = out.get('market') or {}
    for k in ('wti', 'brent', 'hh'):
        if k in m:
            m[k] = thin(m[k], '2016-01-01')
    for k in ('crude_stocks', 'spr_stocks', 'gasoline_stocks', 'distillate_stocks', 'cushing', 'gas_storage', 'util_w', 'crude_w'):
        if k in m:
            m[k] = thin(m[k], '2010-01-01')
    pr = out.get('prod') or {}
    for c in ('crude', 'gas'):
        for st, v in (pr.get(c) or {}).items():
            if st != 'US':
                pr[c][st] = [p for p in v if p[0] >= '2005-01-01']
    tr = out.get('trade') or {}
    # every partner, ten years back, for the flow diagrams (which can show any past month or year);
    # the charts below keep only today's top partners
    for k, nk in (('lng_by', 'lng_all'), ('exp_by', 'exp_all')):
        if tr.get(k):
            since = f'{dt.date.today().year - 11}-01-01'
            tr[nk] = {c: [p for p in v if p[0] >= since and p[1]] for c, v in tr[k].items() if any(p[0] >= since and p[1] for p in v)}
    if tr.get('imp_by'):
        tr['imp_by'] = top_partners(tr['imp_by'], 15, '2005-01-01')
    if tr.get('exp_by'):
        tr['exp_by'] = top_partners(tr['exp_by'], 15, '2010-01-01')
    if tr.get('lng_by'):
        tr['lng_by'] = top_partners(tr['lng_by'], 15, '2016-01-01', 3)
    for k in ('crude_imp', 'crude_exp'):
        if tr.get(k):
            tr[k] = [p for p in tr[k] if p[0] >= '1973-01-01']
    return out


def place_points(out, gaz):
    import oilgas_geo as G
    pts = {'lng': [], 'ports': []}
    if not gaz:
        return pts
    lng = out.get('lng') or {}
    projects = {}
    for t in lng.get('trains', []):
        projects.setdefault(t['project'], []).append(t)
    for a in lng.get('approved', []):
        projects.setdefault(a['project'], [])
    for name in projects:
        site = next((v for k, v in LNG_SITES.items() if name.lower().startswith(k.lower())), None)
        if not site:
            continue
        county, st, op = site
        ll = gaz['county'].get(f'{county.upper()}|{st}')
        if ll:
            pts['lng'].append({'project': name, 'op': op, 'county': f'{county}, {st}', 'xy': list(G.project(*ll))})
    for p in (out.get('ports_imp') or {}).get('ports', [])[:40]:
        m = re.match(r'(.+?),\s*([A-Z]{2})$', p['port'])
        if not m:
            continue
        city, st = m.group(1).strip().upper(), m.group(2)
        ll = gaz['place'].get(f'{city}|{st}')
        if not ll:
            alt = {'PORT ARTHUR': 'PORT ARTHUR', 'NEW ORLEANS': 'NEW ORLEANS', 'ST. ROSE': 'ST. ROSE'}
            ll = next((v for k, v in gaz['place'].items() if k.endswith('|' + st) and k.split('|')[0].startswith(city[:10])), None)
        if ll:
            q = G.project(*ll)
            if q:
                pts['ports'].append(dict(p, xy=list(q)))
    # refineries in the current capacity report: location from EIA's refinery layer, else the city
    geo = C.read_json('oilgas-map.json') or {}
    feats = (geo.get('refineries_geo') or {}).get('features', [])
    loc = {(f['state'].upper(), f['site'].upper()): f['xy'] for f in feats}
    loc_co = {(f['state'].upper(), f['site'].upper(), f['co'].split()[0].upper()): f['xy'] for f in feats}
    st_abbr = {v.upper(): k for k, v in STATES.items()}
    pts['refineries'] = {}
    for r in (out.get('refineries') or {}).get('sites', []):
        k2 = (r['state'].upper(), r['site'].upper())
        xy, how = loc_co.get(k2 + (r['corp'].split()[0].upper(),)) or loc.get(k2), 'EIA refinery layer'
        if not xy:
            ll = gaz['place'].get(f"{r['site'].upper()}|{st_abbr.get(r['state'].upper(), '')}")
            q = G.project(*ll) if ll else None
            xy, how = (list(q) if q else None), 'city centre'
        if xy:
            pts['refineries'][f"{r['corp']}|{r['site']}|{r['state']}"] = {'xy': xy, 'how': how}
    # published gas pipeline capacity, matched to map operators by name
    def norm(x):
        x = re.sub(r'[^a-z ]', ' ', x.lower())
        x = re.sub(r'\b(co|company|corp|corporation|llc|lp|inc|the|pipeline|pipe|line|gas|transmission|trans|natural|system|transco)\b', ' ', x)
        return ' '.join(x.split())
    # (GTN's cleaned name, "northwest", would collide with Northwest Pipeline, a different company)
    nops = {norm(f['op']): f['op'] for f in (geo.get('gas') or {}).get('features', [])
            if f.get('op') and not f['op'].lower().startswith('gas transmission')}
    pts['gascap'] = {}
    for pl in (out.get('gaspipes') or {}).get('pipelines', []):
        n = norm(pl['name'])
        # exact match on the cleaned name, or a prefix match of at least two words
        hit = nops.get(n) or next((o for k, o in nops.items() if min(len(k.split()), len(n.split())) >= 2
                                   and (k.startswith(n) or n.startswith(k))), None)
        if hit:
            pts['gascap'][hit] = {'name': pl['name'], 'max': pl['max'], 'states': pl['states']}
    return pts
