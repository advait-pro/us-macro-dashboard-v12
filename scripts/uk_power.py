"""UK, Power and utilities: how electricity is made, every large power station, what is planned, the cables to other countries, who uses it and what it costs.
Writes site/data/uk_power.json and uk_power_map.json. Run after uk.py (scripts/fetch_data.py calls both); `python uk_power.py --offline` rebuilds from archive/uk/power.json.

All from the Department for Energy Security and Net Zero under the Open Government Licence: the Digest of UK Energy Statistics (chapters 5 and 6, yearly), Energy Trends
(sections 5 and 6, monthly and quarterly), Quarterly Energy Prices, the Renewable Energy Planning Database and the figures by region. The outline of the map is the Office for
National Statistics' (the same licence; contains OS data, Crown copyright and database right). Energy is stored in terawatt hours, capacity in gigawatts on the page and megawatts on the maps."""
import csv
import io
import json
import os
import re
import sys

import common as C
import uk
from uk_energy import down, files, label, number

STAT, SETS = 'https://www.gov.uk/api/content/government/statistics/', 'https://www.gov.uk/api/content/government/statistical-data-sets/'
DUKES5, DUKES6 = (STAT + p + '-digest-of-united-kingdom-energy-statistics-dukes' for p in ('electricity-chapter-5', 'renewable-sources-of-energy-chapter-6'))
TRENDS5, TRENDS6 = STAT + 'electricity-section-5-energy-trends', STAT + 'energy-trends-section-6-renewables'
HOMES, HOMES_EU, FIRMS, FIRMS_EU = (SETS + p for p in ('annual-domestic-energy-price-statistics', 'international-domestic-energy-prices', 'gas-and-electricity-prices-in-the-non-domestic-sector', 'international-non-domestic-energy-prices'))
PLANS = 'https://www.gov.uk/api/content/government/publications/renewable-energy-planning-database-quarterly-extract'
BY_REGION = STAT + 'regional-and-local-authority-electricity-consumption-statistics'
OUTLINE = 'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/International_Territorial_Level_1_January_2021_UK_BUC_2022/FeatureServer/0/query?where=1%3D1&outFields=ITL121NM&f=geojson&outSR=27700'

ALL = 'All generating companies'
MADE = {'COAL': 'Coal', 'OIL': 'Oil', 'GAS': 'Gas', 'NUC': 'Nuclear', 'HYDRO': 'Hydro (natural flow)', 'WIND': 'Total wind', 'LAND': 'Onshore wind', 'SEA': 'Offshore wind', 'TIDE': 'Shoreline wave / tidal', 'SUN': 'Solar', 'BIO': 'Thermal renewables', 'OTHER': 'Other fuels',
        'STORE': 'Energy storage', 'ALL': 'Total all generating companies', 'REN': 'Total renewable generation', 'LOW': 'Total low carbon generation', 'FOSSIL': 'Total fossil fuel generation'}
QUARTER = {'COAL': 'Coal', 'GAS': 'Gas', 'NUC': 'Nuclear', 'HYDRO': 'Hydro (natural flow)', 'WIND': 'Total wind', 'LAND': 'Onshore wind', 'SEA': 'Offshore wind', 'SUN': 'Solar', 'BIO': 'Bioenergy', 'ALL': 'Total all generating companies'}
USE = {'GENERATORS': 'Major power producers', 'OTHERS': 'Other generators', 'IMPORTS': 'Imports', 'EXPORTS': 'Exports', 'SUPPLY': 'Total supply', 'DEMAND': 'Total demand', 'OWN': 'Energy industry use', 'LOST': 'Losses', 'FINAL': 'Final consumption', 'INDUSTRY': 'Industry', 'STEEL': 'Iron and steel',
       'METAL': 'Non-ferrous metals', 'MINERAL': 'Mineral products', 'CHEM': 'Chemicals', 'MECH': 'Mechanical engineering, etc', 'ELEC': 'Electrical engineering, etc', 'CARS': 'Vehicles', 'FOOD': 'Food, beverages, etc', 'TEXTILE': 'Textiles, leather, etc',
       'PAPER': 'Paper, printing, etc', 'OTHERIND': 'Other manufacturing, etc', 'BUILD': 'Construction', 'MOVE': 'Transport', 'RAIL': 'Rail', 'ROAD': 'Road', 'HOME': 'Domestic', 'PUBLIC': 'Public administration', 'SHOPS': 'Commercial', 'POST': 'Post and telecommunications', 'FARM': 'Agriculture'}
LINKS = {'FR': 'France', 'NI': 'Northern Ireland', 'NL': 'Netherlands', 'IE': 'Wales', 'BE': 'Belgium', 'NO': 'Norway', 'DK': 'Denmark'}
FIRM = {'XS': 'Electricity: Very Small', 'S': 'Electricity: Small (', 'M': 'Electricity: Medium', 'L': 'Electricity: Large', 'XL': 'Electricity: Extra Large', 'ALL': 'Electricity: Average'}
STAGE = {'Under Construction': 'b', 'Awaiting Construction': 'g', 'Application Submitted': 'a'}  # being built, granted, applied for


def fuel(tech, burns):
    if tech == 'Wind':
        return 'sea' if burns == 'Offshore' else 'land'
    return {'Solar': 'sun', 'Nuclear': 'nuc', 'Pumped Hydro': 'store', 'Hydro': 'hydro', 'Bioenergy': 'bio'}.get(tech) or ('gas' if burns == 'Natural Gas' else 'oil')


PLANFUEL = {'Battery': 'batt', 'Wind Offshore': 'sea', 'Wind Onshore': 'land', 'Solar Photovoltaics': 'sun', 'Pumped Storage Hydroelectricity': 'store', 'Large Hydro': 'hydro', 'Small Hydro': 'hydro', 'Tidal Stream': 'tide', 'Shoreline Wave': 'tide', 'Tidal Lagoon': 'tide',
            'Liquid Air Energy Storage': 'store', 'Compressed Air Energy Storage': 'store', 'Flywheels': 'store', 'EfW Incineration': 'bio', 'Biomass (dedicated)': 'bio', 'Biomass (co-firing)': 'bio', 'Advanced Conversion Technologies': 'bio', 'Anaerobic Digestion': 'bio', 'Landfill Gas': 'bio',
            'Sewage Sludge Digestion': 'bio', 'Geothermal': 'other', 'Hot Dry Rocks (HDR)': 'other', 'Unknown': 'other'}  # hydrogen makers use power and are left out


def rows(book, sheet):
    return [tuple(r) for r in book[sheet].iter_rows(values_only=True)]


def named(page):
    """{file name without its month: link}, for the pages whose titles carry no table number"""
    d = json.loads(C.http_get(page, headers=uk.PLAIN))
    return {re.sub(r'\W', '', a['url'].split('/')[-1].split('.')[0].lower()): a['url'].replace('http://', 'https://') for a in d['details']['attachments'] if a.get('url', '').endswith('.xlsx')}


def book(url):
    return uk.book(C.http_get(url, headers=uk.PLAIN, timeout=120))


def clean(c):
    return re.sub(r'\s+', ' ', label(c)).strip().lower()


def part_of(R, title):
    """The rows of one of several tables on a sheet: its heading row and those below, up to the next empty row or title"""
    i = next(k for k, r in enumerate(R) if str(r[0] or '').startswith(title)) + 1
    out = [R[i]]
    for r in R[i + 1:]:
        if r[0] is None or re.match(r'Table \d', str(r[0])):
            break
        out.append(r)
    return out


def period(c):
    """2025 or 'Quarter 3 2026' as a date"""
    s = label(c)
    if m := re.match(r'Quarter (\d) (\d{4})', s):
        return f'{m[2]}-{int(m[1]) * 3 - 2:02d}-01'
    return f'{s[:4]}-01-01' if re.match(r'(19|20)\d\d\b', s) else None


def over(T, names, k=1.0, col=0):
    """Years or quarters across the top; names give the row, found in column `col`"""
    by = {}
    for r in T[1:]:
        by.setdefault(clean(r[col]), r)
    out = {}
    for n, h in names.items():
        r = by[h.lower()]
        out[n] = {d: round(v * k, 4) for y, c in zip(T[0], r) if (d := period(y)) and (v := number(c)) is not None}
    return out


def tables():
    d5, d6, t5, t6 = files(DUKES5), files(DUKES6), files(TRENDS5), files(TRENDS6)
    S = {}
    pre = lambda p, o: {p + k: v for k, v in o.items()}  # noqa: E731
    only = lambda T: [T[0]] + [r for r in T[1:] if label(r[0]) == ALL]  # noqa: E731
    S |= pre('Y', over(only(part_of(rows(book(d5['5.6']), '5.6'), 'Table 5.6.B')), MADE, 1e-3, 1))
    S |= pre('Q', over(only(part_of(rows(book(t5['5.1']), 'Quarter'), 'Table 5.1b')), QUARTER, 1, 1))
    w = rows(book(d5['5.14']), '5.14')
    S |= pre('CO2', over(w[next(i for i, r in enumerate(w) if label(r[0]) == 'Fuel'):], {'GAS': 'Gas', 'ALL': 'All fuels (including nuclear and renewables)'}))
    # capacity: turbines, panels and biomass at their full rating (chapter 6), the rest from chapter 5, which also shrinks wind and sun to what they can be counted on for
    w = rows(book(d6['6.2']), '6.2')
    T = w[next(i for i, r in enumerate(w) if str(r[0]).startswith('Installed Capacity')):]
    S |= pre('C', over(T[:next(i for i, r in enumerate(T) if clean(r[0]).startswith('total installed'))], {'LAND': 'Onshore', 'SEAFIX': 'Offshore wind', 'SEAFLOAT': 'Floating offshore wind', 'SUN': 'Solar photovoltaics', 'HYDRO': 'Hydro:', 'WOOD': 'Solid biomass:', 'BIOGAS': 'Biogas:', 'WASTE': 'Energy from waste'}, 1e-3))
    S['CSEA'] = {a: round(v + S['CSEAFLOAT'].get(a, 0), 4) for a, v in S.pop('CSEAFIX').items()}
    S.pop('CSEAFLOAT')
    S |= pre('C', over(only(part_of(rows(book(d5['5.7']), '5.7'), 'Table 5.7.A')), {'COAL': 'Coal fired', 'OIL': 'Oil fired', 'GAS': 'Gas fired', 'MIXED': 'Mixed or dual fuelled', 'NUC': 'Nuclear stations', 'PUMP': 'Pumped hydro'}, 1e-3, 1))
    S |= pre('C', over(part_of(rows(book(d5['5.16']), '5.16'), 'Table 5.16.C'), {'BATT': 'Battery storage - grid scale'}, 1e-3))
    w = rows(book(d6['6.3']), '6.3')
    S |= pre('L', over(w[next(i for i, r in enumerate(w) if str(r[0]).startswith('Load factors - based')):][:18], {'LAND': 'Onshore', 'SEA': 'Offshore', 'SUN': 'Solar photovoltaics', 'HYDRO': 'Hydro'}))
    w = book(d5['5.10'])
    S |= pre('L', over(part_of(rows(w, '5.10.B and 5.10.C'), 'Table 5.10.B'), {'GAS': 'Combined cycle gas turbine stations', 'NUC': 'Nuclear stations'}))
    T = rows(w, '5.10.A')
    i = next(k for k, r in enumerate(T) if label(r[0]) == 'Indicator')
    S |= over([T[i], next(r for r in T if str(r[0]).startswith('Simultaneous maximum') and r[1] == 'Total')], {'PEAK': 'Total'}, 1e-3, 1)
    # solar and wind to the latest month or quarter
    T = rows(book(t6['6.3']), 'Table_1_by_Capacity')
    i, j = (next(k for k, r in enumerate(T) if str(r[0]).startswith(x)) for x in ('CUMULATIVE CAPACITY', 'UK'))
    mon = {m[:3]: n for n, m in enumerate('January February March April May June July August September October November December'.split(), 1)}
    when = [f'{m[2]}-{mon[m[1]]:02d}-01' if (m := re.match(r'([A-Z][a-z]{2})[a-z]*\s+(\d{4})', str(c or ''))) else None for c in T[i]]
    sun = {}
    for r in T[j + 1:]:
        sun[str(r[0]).strip()] = {a: round(v / 1000, 4) for a, c in zip(when, r) if a and (v := number(c)) is not None}
        if str(r[0]).startswith('TOTAL'):
            break
    S['MSUN'] = sun['TOTAL']
    small, mid, big = ([k for k in sun if any(k.startswith(x) or x in k for x in xs)] for xs in (('0 to < 4 kW', '4 ≤ to < 10 kW'), ('10 ≤ to < 50 kW', '50 kW ≤ to < 5 MW'), ('5 ≤ to < 25 MW', '≥ 25 MW')))
    if [len(x) for x in (small, mid, big)] != [2, 2, 2]:
        raise ValueError(f'solar sizes changed: {list(sun)}')
    for n, ks in (('SROOF', small), ('SMID', mid), ('SBIG', big)):
        S[n] = {a: round(sum(sun[k].get(a, 0) for k in ks), 4) for a in sun['TOTAL']}
    # monthly demand
    S |= down(rows(book(t5['5.5']), 'Month'), {'DIND': 'Industrial sales', 'DHOME': 'Domestic sales', 'DOTHER': 'Other sales', 'DALL': 'Total electricity consumption'})
    # who uses it
    w = rows(book(d5['5.2']), '5.2')
    i = next(k for k, r in enumerate(w) if label(r[0]) == 'Category')
    head = {m[1]: k for k, c in enumerate(w[i]) if (m := re.match(r'Total \((\d{4})\)', str(c or '')))}
    by = {}
    for r in w[i + 1:]:
        by.setdefault(clean(r[0]), r)
    for n, h in USE.items():
        r = by[h.lower()]
        S['U' + n] = {f'{y}-01-01': round(v / 1000, 4) for y, k in head.items() if (v := number(r[k])) is not None}
    w = rows(book(d5['5.1.2']), '5.1.2')
    S |= down(w, {'OLDIND': 'Industrial consumption', 'OLDHOME': 'Domestic consumption', 'OLDOTHER': 'Other users consumption', 'OLDFINAL': 'Total consumption by final users'})
    # the cables
    b = book(d5['5.13'])
    w = rows(b, '5.13')
    links = {}
    i = next(k for k, r in enumerate(w) if label(r[0]) == 'Year')
    for c, name in LINKS.items():
        # a block of four columns: in, out, net, how much of the cable was used
        k = next(k for k, h in enumerate(w[i]) if str(h).startswith('Imports (') and name in str(h) and ('Ireland' in str(h)) == (c in ('NI', 'IE')))
        links[c] = {str(r[0])[:4]: [round(number(r[k]) / 1000, 3), round(number(r[k + 1]) / 1000, 3), round(number(r[k + 3]) * 100, 1)] for r in w[i + 1:] if r[0] and number(r[k]) is not None and number(r[k + 3]) is not None}
    S |= down(w, {'LIN': 'Total Imports', 'LOUT': 'Total Exports', 'SCOTOUT': 'Transfers to England', 'SCOTIN': 'Transfers to Scotland (from England)'}, 1e-3)
    w = rows(b, '5.13A')
    i = next(k for k, r in enumerate(w) if str(r[0]).startswith('Interconnector Name'))
    cables = [[label(r[0]), label(r[1]), int(r[2]), int(r[3])] for r in w[i + 1:] if r[0] and number(r[2])]
    w = rows(book(t5['5.6']), 'Quarterly imports and exports')
    i = next(k for k, r in enumerate(w) if label(r[0]) == 'Year')
    for n, k in (('QIN', 2), ('QOUT', 3)):
        S[n] = {f'{r[0]}-{int(q[1]) * 3 - 2:02d}-01': round(v / 1000, 4) for r in w[i + 1:] if r[0] and (q := re.search(r'Quarter (\d)', str(r[1]))) and (v := number(r[k])) is not None}
    return S, links, cables, d5['5.11']


def prices():
    S, home, firm = {}, named(HOMES), named(FIRMS)
    w = rows(book(home['table_221']), '2.2.1')
    i = next(k for k, r in enumerate(w) if label(r[0]) == 'Year')
    k = next(k for k, h in enumerate(w[i]) if str(h).startswith('Overall: All'))
    S['BILL'] = {f'{int(r[0])}-01-01': round(r[k], 2) for r in w[i + 1:] if number(r[0]) and number(r[k])}
    w = rows(book(home['table_223']), '2.2.3')
    i = next(k for k, r in enumerate(w) if label(r[0]) == 'Year')
    j, k = (next(k for k, h in enumerate(w[i]) if str(h).startswith(x)) for x in ('Overall: Unit cost', 'Overall: Bill'))
    region = {}
    for r in w[i + 1:]:
        if number(r[0]) and number(r[k]):
            region.setdefault(label(r[1]), {})[str(int(r[0]))] = [round(r[j], 2), round(r[k], 2)]
    w = rows(book(firm['table_341']), '3.4.2 (incl CCL)')
    i = next(k for k, r in enumerate(w) if label(r[0]) == 'Year')
    for n, h in FIRM.items():
        k = next(k for k, c in enumerate(w[i]) if str(c).startswith(h))
        S['F' + n] = {f'{int(r[0])}-{int(q[0]) * 3 - 2:02d}-01': round(v, 3) for r in w[i + 1:] if number(r[0]) and (q := re.match(r'\d', str(r[1]))) and (v := number(r[k])) is not None}
    eu = {}
    for kind, page, stem in (('home', HOMES_EU, 'table_561'), ('firm', FIRMS_EU, 'table_541')):
        b = book(named(page)[stem])
        for w2, words in (('full', 'incl tax'), ('net', 'excl tax')):
            s = next(x for x in b.sheetnames if '(Medium' in x and words in x)
            w = rows(b, s)
            i = next(k for k, r in enumerate(w) if label(r[0]) == 'Year')
            out = {}
            for k, h in enumerate(w[i][:40]):
                n = label(h)
                if k > 2 and n and not n.startswith(('EU ', 'UK relative')):
                    out[n] = [[f'{int(r[0])}-{"01" if str(r[1]).startswith("Jan") else "07"}-01', round(v, 2)] for r in w[i + 1:] if number(r[0]) and int(r[0]) >= 2008 and (v := number(r[k])) is not None]
            eu.setdefault(kind, {})[w2] = out
    return S, region, eu


def by_region():
    """Homes and firms by nation and region, Great Britain only: {code: [homes in thousands, TWh in homes, TWh in all, middle home's kWh]} for the latest year and ten years before"""
    b = book(next(u for n, u in named(BY_REGION).items() if n.startswith('subnational')))
    years, out = sorted(s for s in b.sheetnames if re.fullmatch(r'\d{4}', s)), {}
    for y in (years[-1], str(int(years[-1]) - 10)):
        w = rows(b, y)
        i = next(k for k, r in enumerate(w) if label(r[0]) == 'Code')
        head = [re.sub(r'\s+', ' ', str(c or '')) for c in w[i]]
        ks = [head.index(h) for h in ('Number of meters (thousands): All Domestic', 'Total consumption (GWh): All Domestic', 'Total consumption (GWh): All meters', 'Median consumption (kWh per meter): All Domestic')]
        got = {}
        for r in w[i + 1:]:
            if label(r[2]) == 'All local authorities' and re.match(r'(K03|E12|W92|S92)', str(r[0])):
                got[re.sub(r'\s*\(.*', '', label(r[1]))] = [round(r[ks[0]], 1), round(r[ks[1]] / 1000, 3), round(r[ks[2]] / 1000, 3), round(r[ks[3]])]
        out[y] = got
    return out


def number_or(v):
    try:
        return float(str(v).replace(',', ''))
    except ValueError:
        return None


def maps(url):
    """Every station of the large generators, and every wind farm, solar farm or battery in the planning system"""
    b = book(url)
    sheet = next(s for s in b.sheetnames if 'Full list' in s)
    w = rows(b, sheet)
    asof = re.search(r'end of (\w+ \d{4})', ' '.join(str(r[0]) for r in rows(b, next(s for s in b.sheetnames if 'Summary' in s))[:5]))[1]
    i = next(k for k, r in enumerate(w) if str(r[0]).startswith('Company Name'))
    c = {label(h): k for k, h in enumerate(w[i]) if h}
    g = lambda r, n: r[c[n]]  # noqa: E731
    tidy = lambda s: re.sub(r'\s+', ' ', str(s or '')).strip()  # noqa: E731
    plants = []
    for r in w[i + 1:]:
        if not r[c['Site Name']] or not number(g(r, 'InstalledCapacity (MW)')):
            continue
        y = re.match(r'(19|20)\d\d', str(g(r, 'Year Commissioned')))
        plants.append([tidy(g(r, 'Site Name')), tidy(g(r, 'Region')).replace('North west', 'North West'), tidy(r[0]).replace('Part of ', ''), round(float(g(r, 'X-Coordinate') or 0)), round(float(g(r, 'Y-Coordinate') or 0)), fuel(tidy(g(r, 'Technology')), tidy(g(r, 'Type')) if tidy(g(r, 'Technology')) == 'Wind' else tidy(g(r, 'Primary Fuel'))), round(float(g(r, 'InstalledCapacity (MW)')), 2), int(y[0]) if y else None])
    summary = {}
    for r in part_of(rows(b, next(s for s in b.sheetnames if 'Summary' in s)), 'Table 5.11.A')[1:]:
        v = [x for x in r if x is not None]
        summary[f'{label(v[0])}|{label(v[1])}'] = round(float(v[2]), 1)
    d = json.loads(C.http_get(PLANS, headers=uk.PLAIN))
    a = next(x for x in d['details']['attachments'] if x['url'].endswith('.csv'))
    R = list(csv.DictReader(io.StringIO(C.http_get(a['url'].replace('http://', 'https://'), headers=uk.PLAIN, timeout=150).decode('cp1252', 'replace'))))
    plans, tot, off, built, late = [], {}, 0, {}, [0, 0.0]
    for r in R:
        f, st, mw = PLANFUEL.get(r['Technology Type'].strip()), STAGE.get(r['Development Status (short)'].strip()), number_or(r['Installed Capacity (MWelec)'])
        if r['Technology Type'].strip() not in PLANFUEL and not re.search('hydrogen', r['Technology Type'], re.I):
            raise ValueError('new kind of plant in the planning database: ' + r['Technology Type'])
        if not f or not mw:
            continue
        if (y := r['Operational'][-4:]).isdigit() and r['Development Status (short)'].strip() in ('Operational', 'Decommissioned'):
            built.setdefault(y, {}).setdefault(f, 0)
            built[y][f] += mw
        if not st:
            continue
        t = tot.setdefault(f, {}).setdefault(st, [0, 0.0])
        t[0] += 1
        t[1] += mw
        end = r['Planning Permission Expired'].split('/')
        if st == 'g' and len(end) == 3 and f'{end[2]}-{end[1]}' < PLANDATE(a['title']):
            late[0] += 1
            late[1] += mw
        if mw < 20:
            off += 1
            continue
        day = {'b': 'Under Construction', 'g': 'Planning Permission  Granted', 'a': 'Planning Application Submitted'}[st]
        p = r[day].split('/')
        plans.append([tidy(r['Site Name']), tidy(r['Region']).replace('Eastern', 'East of England').replace('Yorkshire and Humber', 'Yorkshire and the Humber').replace('Offshore', 'At sea'), tidy(re.sub(r'\s*\(formerly[^)]*\)', '', r['Operator (or Applicant)'])), round(number_or(r['X-coordinate']) or 0), round(number_or(r['Y-coordinate']) or 0), f, round(mw, 1), st, f'{p[2]}-{p[1]}' if len(p) == 3 else None])
    plans.sort(key=lambda x: -x[6])
    return {'asof': asof, 'plants': sorted(plants, key=lambda x: -x[6]), 'summary': summary, 'plans_asof': re.search(r': (\w+ \d{4})', a['title'])[1], 'plans': plans, 'totals': {f: {s: [n, round(m, 1)] for s, (n, m) in o.items()} for f, o in tot.items()}, 'small': off,
            'built': {y: {f: round(v, 1) for f, v in o.items()} for y, o in sorted(built.items()) if y >= '2008'}, 'late': [late[0], round(late[1], 1)]}


def PLANDATE(title):
    m = re.search(r': (\w+) (\d{4})', title)
    return f"{m[2]}-{'January February March April May June July August September October November December'.split().index(m[1]) + 1:02d}"


FRAME, KM, LEFT = [760, 860], 860 / 1245, 130  # the map: units, units to a kilometre, and where the grid starts


def xy(e, n):
    return round(LEFT + e / 1000 * KM, 1), round(FRAME[1] - 5 - n / 1000 * KM, 1)


def outline():
    d, out = json.loads(C.http_get(OUTLINE, headers=uk.PLAIN, timeout=90)), []
    for f in d['features']:
        g, path = f['geometry'], []
        for poly in g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]:
            pts = []
            for e, n in poly[0]:
                p = xy(e, n)
                if not pts or abs(p[0] - pts[-1][0]) + abs(p[1] - pts[-1][1]) >= 0.4:
                    pts.append(p)
            if len(pts) > 3:
                path.append('M' + 'L'.join(f'{x},{y}' for x, y in pts) + 'Z')
        n = re.sub(r'\s*\(England\)', '', f['properties']['ITL121NM'])
        out.append({'st': {'East': 'East of England', 'Yorkshire and The Humber': 'Yorkshire and the Humber'}.get(n, n), 'd': ''.join(path)})
    if len(out) != 12:
        raise ValueError(f'{len(out)} regions in the outline')
    return out


def fetch():
    S, links, cables, url = tables()
    P, region, eu = prices()
    S |= P
    if bad := [k for k, s in S.items() if len(s) < 3]:
        raise ValueError('empty: ' + ', '.join(bad))
    return {'series': {k: [[a, v] for a, v in sorted(s.items())] for k, s in S.items()}, 'links': links, 'cables': cables, 'region': region, 'eu': eu, 'use': by_region(), 'map': maps(url)}


def build(offline=False):
    if offline:
        with open(os.path.join(uk.STORE, 'power.json'), encoding='utf-8') as f:
            d = json.load(f)['data']
    else:
        d = uk.part('power', fetch)
    shape = uk.part('poweroutline', outline, days=360)
    if not d or not shape:
        return
    d, now = dict(d), C.now_utc().isoformat(timespec='minutes')
    m = dict(d.pop('map'))
    place = lambda a: [[*r[:3], *xy(r[3], r[4]), *r[5:]] for r in a]  # noqa: E731
    pin = lambda r: r[3] or r[4]  # noqa: E731
    m['plants'], m['plans'], m['noplace'] = place(m['plants']), place([r for r in m['plans'] if pin(r)]), sum(not pin(r) for r in m['plans'])
    d['stations'] = {k: m[k] for k in ('asof', 'summary', 'plans_asof', 'totals', 'built', 'late', 'small')}
    C.write_json('uk_power.json', {'generated': now, **d})
    C.write_json('uk_power_map.json', {'generated': now, 'frame': FRAME, 'states': shape, 'asof': m['asof'], 'plans_asof': m['plans_asof'], 'plants': m['plants'], 'plans': m['plans'], 'noplace': m['noplace']})
    C.log('UK', 'power', 'ok', f"{len(d['series'])} series, {len(m['plants'])} stations, {len(m['plans'])} plans")


if __name__ == '__main__':
    build('--offline' in sys.argv)
