"""Commodity inventories, spare capacity and reserves, with the prices they are read against.

  EIA        weekly US stocks (crude, Cushing, strategic reserve, gasoline, distillate, gas); monthly OECD stocks,
             OPEC capacity and spare capacity (Short-Term Energy Outlook); coal reserves by country
  JODI       month-end crude stocks reported by about 50 governments
  USDA PSD   stocks, use and output of grains, oilseeds, sugar, coffee and cotton, by country and crop year
  USGS       Mineral Commodity Summaries: mine output, capacity, reserves by country, US stocks
  OWID       Our World in Data's copy of the EIA's proved oil and gas reserves by country (OPEC's own site refuses automated reading)
  FRED       monthly world prices (IMF) and US consumer prices, to express old prices in today's dollars
LME, COMEX and Shanghai warehouse stocks are not read: those exchanges block automated reading of their pages.
"""
import csv
import datetime as dt
import io
import json
import os
import re
import urllib.parse
import zipfile

import common as C

DIR = os.path.join(C.ARCH, 'inventories')
BOT = {'User-Agent': 'us-macro-dashboard research bot (+https://github.com/advait-pro/us-macro-dashboard-v12)', 'Accept': '*/*'}
JODI = 'https://www.jodidata.org/_resources/files/downloads/oil-data/annual-csv/primary/'
PRICE = {'copper': 'PCOPPUSDM', 'aluminium': 'PALUMUSDM', 'nickel': 'PNICKUSDM', 'zinc': 'PZINCUSDM', 'lead': 'PLEADUSDM', 'tin': 'PTINUSDM', 'ironore': 'PIORECRUSDM',
         'wheat': 'PWHEAMTUSDM', 'corn': 'PMAIZMTUSDM', 'soybeans': 'PSOYBUSDM', 'rice': 'PRICENPQUSDM', 'cotton': 'PCOTTINDUSDM', 'sugar': 'PSUGAISAUSDM', 'coffee': 'PCOFFOTMUSDM',
         'brent': 'POILBREUSDM', 'henryhub': 'MHHNGSP', 'coal': 'PCOALAUUSDM', 'cpi': 'CPIAUCSL'}
WEEKLY = {'crude': ('pet', 'WCESTUS1w'), 'cushing': ('pet', 'W_EPC0_SAX_YCUOK_MBBLw'), 'spr': ('pet', 'WCSSTUS1w'), 'gasoline': ('pet', 'WGTSTUS1w'), 'distillate': ('pet', 'WDISTUS1w'),
          'gas': ('ng', 'NW2_EPG0_SWO_R48_BCFw')}
STEO = {'oecd': 'PASC_OECD_T3', 'spare': 'COPS_OPEC', 'capacity': 'COPC_OPEC', 'use': 'PATC_WORLD', 'useOecd': 'PATC_OECD', 'draw': 'T3_STCHANGE_WORLD', 'output': 'PAPR_WORLD', 'brent': 'BREPUUS'}


def get(url, **kw):
    return C.http_get(url, headers=BOT, **kw)


def path(name):
    return os.path.join(C.ensure(DIR), name)


def weekly():
    import xlrd
    out = {}
    for k, (d, f) in WEEKLY.items():
        s = xlrd.open_workbook(file_contents=get(f'https://www.eia.gov/dnav/{d}/hist_xls/{f}.xls', timeout=60)).sheet_by_index(1)
        v = []
        for i in range(3, s.nrows):
            a, b = s.row_values(i)[:2]
            if a and b != '':
                v.append([(dt.date(1899, 12, 30) + dt.timedelta(int(a))).isoformat(), round(b / (1 if k == 'gas' else 1000), 1)])
        out[k] = v[-52 * 16:]
    C.log('Inventories', 'EIA weekly stocks', 'ok', f'{len(out)} series to {out["crude"][-1][0]}')
    return out


def lines(url, want):
    """the series in an EIA bulk file whose id passes want()"""
    z = zipfile.ZipFile(io.BytesIO(get(url, timeout=120)))
    for ln in z.open(z.namelist()[0]):
        m = re.match(rb'\{"series_id":"([^"]+)"', ln)
        if m and want(m.group(1).decode()):
            yield json.loads(ln)


def steo():
    ids = {f'STEO.{v}.M': k for k, v in STEO.items()}
    out, upd = {}, ''
    for d in lines('https://www.eia.gov/opendata/bulk/STEO.zip', lambda i: i in ids or re.match(r'STEO\.COP[SC]_(SA|AE|TC|IZ|KU|IR|LY|NI|VE)\.M$', i)):
        upd = max(upd, d['last_updated'][:10])
        k = ids.get(d['series_id']) or d['series_id'][5:-2]
        out[k] = [[f'{p[:4]}-{p[4:]}', round(float(v), 3)] for p, v in reversed(d['data']) if v not in ('NA', '--', None) and p >= '200301']
    if len(out.get('oecd', [])) < 100:
        raise ValueError('STEO series missing')
    C.log('Inventories', 'EIA Short-Term Energy Outlook', 'ok', f'published {upd}')
    # the month it was published in, and every later one, is a forecast
    return {'published': upd, **out}


def fuels(prod):
    """proved oil (billion barrels) and gas (trillion cubic metres) reserves, with the EIA's output for each country"""
    out = {}
    for k, slug, div, unit in (('oil', 'oil-proved-reserves', 1e9 / 6.28981, 'bn barrels'), ('gas', 'natural-gas-proved-reserves', 1e12, 'tn cubic metres')):
        t = get(f'https://ourworldindata.org/grapher/{slug}.csv?csvType=full&useColumnShortNames=true', timeout=60).decode()
        rows = [r for r in csv.reader(io.StringIO(t))][1:]
        y = max(int(r[2]) for r in rows if r[1] == 'OWID_WRL' and r[3])
        v = []
        for r in rows:
            if int(r[2]) == y and r[3] and (len(r[1]) == 3 or r[1] == 'OWID_WRL') and float(r[3]) > 0:
                p = prod[k].get('WORL' if r[1] == 'OWID_WRL' else r[1])
                v.append([r[0], round(float(r[3]) / div, 3), round(p[1] * (0.365e-3 if k == 'oil' else 1e-3), 4) if p else None])
        out[k] = {'year': y, 'unit': unit, 'src': 'EIA, through Our World in Data', 'outYear': prod[k]['WORL'][0], 'rows': sorted(v, key=lambda r: -r[1])[:26]}
    C.log('Inventories', 'Oil and gas reserves', 'ok', f'{out["oil"]["year"]}, world {out["oil"]["rows"][0][1]:.0f} bn barrels')
    return out


def coal():
    res, prod, liq = {}, {}, {'oil': {}, 'gas': {}}
    for d in lines('https://www.eia.gov/opendata/bulk/INTL.zip', lambda i: re.match(r'INTL\.(7-(6-\w+-MST|1-\w+-MT)|57-1-\w+-TBPD|26-1-\w+-BCM)\.A$', i)):
        v = [[int(y), float(x)] for y, x in d['data'] if C.clean(x) is not None]
        if v:
            code = d['series_id'].split('-')[2]
            fl = {'57': 'oil', '26': 'gas'}.get(d['series_id'].split('.')[1].split('-')[0])
            if fl:
                liq[fl][code] = v[0]
                continue
            name = re.sub(r'^Coal (reserves|production), |, Annual$', '', d['name'])
            (res if '-6-' in d['series_id'] else prod)[code] = [name, v[0][0], v[0][1] * (0.90718474 if '-6-' in d['series_id'] else 0.001)]
    keep = [k for k in res if len(k) == 3 or k == 'WORL']
    out = sorted(([res[k][0], round(res[k][2]), round(prod[k][2], 1) if k in prod else None] for k in keep if res[k][2] > 0), key=lambda r: -r[1])
    C.log('Inventories', 'EIA coal reserves', 'ok', f'{len(out)} countries')
    return {'year': res['WORL'][1], 'rows': out[:26], 'liq': liq}


def jodi():
    """crude stocks at the end of each month, thousand barrels, by country code"""
    p = path('jodi_crude_stocks.csv')
    have = {}
    if os.path.exists(p):
        with open(p) as f:
            have = {(a, m): float(v) for a, m, v in list(csv.reader(f))[1:]}
    y1 = C.now_utc().year
    held = {m[:4] for _, m in have}
    for y in range(2015, y1 + 1):
        if str(y) in held and y < y1 - 1:
            continue
        for name in ([f'{y}.csv', f'primaryyear{y}.csv'] if y < y1 else [f'primaryyear{y}.csv', f'{y}.csv']):
            try:
                txt = get(JODI + name, tries=2, timeout=90).decode('utf-8-sig')
                break
            except Exception:
                txt = None
        if not txt:
            continue
        for r in csv.DictReader(io.StringIO(txt)):
            if r['ENERGY_PRODUCT'] == 'CRUDEOIL' and r['FLOW_BREAKDOWN'] == 'CLOSTLV' and r['UNIT_MEASURE'] == 'KBBL':
                v = C.clean(r['OBS_VALUE'], 1)
                if v:
                    have[(r['REF_AREA'], r['TIME_PERIOD'])] = v
    if not have:
        raise ValueError('nothing read')
    with open(p, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['country', 'month', 'thousand barrels'])
        w.writerows([a, m, v] for (a, m), v in sorted(have.items()))
    months = sorted({m for _, m in have})
    out = {}
    for (a, m), v in have.items():
        out.setdefault(a, {})[m] = v
    C.log('Inventories', 'JODI crude stocks', 'ok', f'{len(out)} countries to {months[-1]}')
    return {'months': months, 'c': {a: [round(v[m] / 1000, 2) if m in v else None for m in months] for a, v in sorted(out.items())}}


PSD = {'wheat': ('grains_pulses', 'Wheat'), 'corn': ('grains_pulses', 'Corn'), 'rice': ('grains_pulses', 'Rice, Milled'), 'soybeans': ('oilseeds', 'Oilseed, Soybean'),
       'cotton': ('cotton', 'Cotton'), 'sugar': ('sugar', 'Sugar, Centrifugal'), 'coffee': ('coffee', 'Coffee, Green')}



def psd():
    out, zips = {}, {}
    for k, (f, name) in PSD.items():
        if f not in zips:
            z = zipfile.ZipFile(io.BytesIO(get(f'https://apps.fas.usda.gov/psdonline/downloads/psd_{f}_csv.zip', timeout=90)))
            zips[f] = list(csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]), encoding='utf-8')))
        rows = [r for r in zips[f] if r['Commodity_Description'] == name and int(r['Market_Year']) >= 2000]
        attrs = {r['Attribute_Description'] for r in rows}
        use = 'Domestic Consumption' if 'Domestic Consumption' in attrs else next(a for a in ('Domestic Use', 'Total Use', 'Human Dom. Consumption') if a in attrs)
        A = {'Ending Stocks': 's', use: 'u', 'Production': 'p'}
        d, stamp, unit = {}, '', ''
        for r in rows:
            a = A.get(r['Attribute_Description'])
            if a:
                d.setdefault(int(r['Market_Year']), {}).setdefault(r['Country_Name'], {})[a] = float(r['Value'])
                stamp, unit = max(stamp, f'{r["Calendar_Year"]}-{r["Month"]}'), r['Unit_Description']
        years = sorted(d)
        tot = lambda y, a, skip=(): sum(v.get(a, 0) for c, v in d[y].items() if c not in skip)  # noqa: E731
        ly = years[-1]
        top = sorted(d[ly], key=lambda c: -d[ly][c].get('s', 0))[:10]
        out[k] = {'unit': unit.strip('()'), 'stamp': stamp, 'years': years, 's': [round(tot(y, 's')) for y in years], 'u': [round(tot(y, 'u')) for y in years], 'p': [round(tot(y, 'p')) for y in years],
                  'xs': [round(tot(y, 's', ('China',))) for y in years], 'xu': [round(tot(y, 'u', ('China',))) for y in years],
                  'top': [[c, round(d[ly][c].get('s', 0)), round(d[ly][c].get('u', 0)), round(d[ly][c].get('p', 0))] for c in top]}
    C.log('Inventories', 'USDA PSD', 'ok', f'{len(out)} crops, {out["wheat"]["stamp"]}')
    return out


METALS = {'copper': ('COPPER', 'Mine production'), 'aluminium': ('ALUMINUM', 'Smelter production'), 'nickel': ('NICKEL', 'Mine production'), 'zinc': ('ZINC', 'Mine production'), 'lead': ('LEAD', 'Mine production'),
          'tin': ('TIN', 'Mine production'), 'ironore': ('IRON ORE', 'Iron content'), 'lithium': ('LITHIUM', 'Mine production'), 'cobalt': ('COBALT', 'Mine production'), 'gold': ('GOLD', 'Mine production'), 'silver': ('SILVER', 'Mine production')}


def mval(s):
    s = re.sub(r'[>,\s]', '', s or '')
    if s in ('\u2014', '\u2013', '-'):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return None


def usgs():
    Y, item = C.now_utc().year, None
    for y in (Y + 1, Y, Y - 1):
        q = urllib.parse.quote(f'mineral commodity summaries {y} data release commodity salient')
        d = C.get_json(f'https://www.sciencebase.gov/catalog/items?q={q}&format=json&max=10', headers=BOT)
        item = next((i['id'] for i in d['items'] if str(y) in i['title'] and 'Commodity Salient' in i['title']), None)
        if item:
            break
    files = C.get_json(f'https://www.sciencebase.gov/catalog/item/{item}?format=json', headers=BOT)['files']
    raw = get(next(f['url'] for f in files if f['name'].lower().endswith('.csv')), timeout=90)
    rows = list(csv.DictReader(io.StringIO(raw.decode('cp1252').lstrip('\ufeff').lstrip('ï»¿'))))
    ch = next(k for k in rows[0] if 'chapter' in k)
    out = {}
    for k, (chap, pick) in METALS.items():
        R = [r for r in rows if r[ch].strip() == chap]
        W = [r for r in R if r['Section'].startswith('World')]
        ly = max(r['Year'] for r in W if r['Year'].isdigit())
        o = {'year': int(ly), 'unit': '', 'prod': {}, 'prev': {}, 'cap': {}, 'res': {}, 'resUnit': '', 'stocks': {}}
        for r in W:
            v, c, t = mval(r['Value']), r['Country'], r['Statistics_detail']
            if v is None:
                continue
            if r['Statistics'] == 'Production' and pick.lower() in t.lower():
                if r['Year'] in (ly, str(int(ly) - 1)):
                    o['prod' if r['Year'] == ly else 'prev'][c] = v
                    o['unit'] = r['Unit']
            elif r['Statistics'] == 'Capacity' and r['Year'] == ly:
                o['cap'][c] = v
            elif r['Statistics'] == 'Reserves' and (k != 'ironore' or 'Iron content' in t):
                o['res'][c], o['resUnit'] = v, r['Unit']
        for r in R:
            if r['Statistics'] == 'Stock' and mval(r['Value']) is not None:
                o['stocks'].setdefault(re.sub(r'^Stocks,? ?', '', r['Statistics_detail']).strip(), {})[r['Year']] = mval(r['Value'])
                o['stockUnit'] = r['Unit']
        # everything in thousand tonnes
        f = {'thousand metric tons': 1, 'metric tons': 0.001, 'million metric tons': 1000}
        for key, u in (('prod', 'unit'), ('prev', 'unit'), ('cap', 'unit'), ('res', 'resUnit')):
            o[key] = {c.replace('World total', '_'): round(v * f[o[u]], 4) for c, v in o[key].items()} if o[u] else {}
        o['stocks'] = {n: {y: round(v * f[o['stockUnit']], 4) for y, v in s.items()} for n, s in o['stocks'].items()}
        o.pop('unit'), o.pop('resUnit'), o.pop('stockUnit', None)
        out[k] = o
    # aluminium is made from bauxite, so its ore has the reserves
    bx = {r['Country']: mval(r['Value']) for r in rows if r[ch].strip().startswith('BAUXITE') and r['Statistics'] == 'Reserves' and mval(r['Value']) is not None}
    bu = next((r['Unit'] for r in rows if r[ch].strip().startswith('BAUXITE') and r['Statistics'] == 'Reserves'), 'thousand metric tons')
    bp = {r['Country']: mval(r['Value']) for r in rows if r[ch].strip().startswith('BAUXITE') and r['Statistics'] == 'Production' and 'auxite' in r['Statistics_detail'] and r['Section'].startswith('World') and r['Year'] == str(out['aluminium']['year']) and mval(r['Value']) is not None}
    m = 1000 if 'million' in bu else 1 if 'thousand' in bu else 0.001
    out['aluminium']['res'] = {c.replace('World total', '_'): v * m for c, v in bx.items()}
    out['aluminium']['ore'] = {c.replace('World total', '_'): v for c, v in bp.items()}
    if not out['copper']['res'].get('_') or not out['copper']['prod'].get('_'):
        raise ValueError('world totals missing')
    C.log('Inventories', 'USGS mineral summaries', 'ok', f'{len(out)} metals, {out["copper"]["year"]}')
    return out


def build(offline=False, fred=None):
    old = C.read_json('inventories.json', {})
    if offline:
        return None
    out = dict(old)
    for key, name, f in (('weekly', 'EIA weekly stocks', weekly), ('steo', 'EIA Short-Term Energy Outlook', steo), ('coal', 'EIA coal reserves', coal), ('jodi', 'JODI', jodi), ('psd', 'USDA PSD', psd), ('metals', 'USGS', usgs)):
        try:
            out[key] = f()
        except Exception as e:
            C.log('Inventories', name, 'FAILED', f'{type(e).__name__}: {str(e)[:160]}; last figures kept')
        if key == 'coal' and (liq := out.get('coal', {}).pop('liq', None)):
            try:
                out['fuels'] = fuels(liq)
            except Exception as e:
                C.log('Inventories', 'Oil and gas reserves', 'FAILED', f'{type(e).__name__}: {str(e)[:160]}; last figures kept')
    if fred:
        P = fred(list(PRICE.values()), False, 'Inventories', '1990-01-01')
        out['price'] = {k: [[d.isoformat()[:7], round(v, 4)] for d, v in sorted(P[s].items()) if v is not None and d.year >= 2000] for k, s in PRICE.items()}
    out['generated'] = C.now_utc().isoformat(timespec='minutes')
    C.write_json('inventories.json', out)
    return out
