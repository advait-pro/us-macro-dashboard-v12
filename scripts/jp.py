"""Japan: official figures for the country pages, no key needed. The Statistics Bureau's dashboard and e-Stat, the Cabinet Office,
the Bank of Japan, the Ministry of Finance, Japan Customs, plus the US Energy Information Administration and the Bank for
International Settlements where no Japanese office offers an open file. Each download is kept in archive/jp/<name>.json.

python3 scripts/jp.py            ask for everything
python3 scripts/jp.py boj,cpi    only those parts"""
import concurrent.futures as cf
import csv
import io
import json
import os
import re
import sys
import urllib.parse
import zipfile

import common as C

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'archive', 'jp')
PLAIN = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
DASH = 'https://dashboard.e-stat.go.jp/api/1.0/Json/getData?'
BOJ = 'https://www.stat-search.boj.or.jp/api/v1/getDataCode?'
ESRI = 'https://www.esri.cao.go.jp'
MOF = 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/'
FAILED = []

# id: (indicator, 1 month 2 quarter 3 year, 1 as counted 2 adjusted for the season)
DASHBOARD = {
    'UNEMP': ('0301010000020020010', 1, 2), 'EMPLOYED': ('0301010000010010010', 1, 2), 'EMPRATE': ('0301010000010120010', 1, 1), 'EMPRATE65': ('0301010000010120110', 1, 1),
    'EMPRATEF': ('0301010002010020000', 1, 1), 'EMPRATEM': ('0301010001010020000', 1, 1), 'JOBSPER': ('0301020001000010010', 1, 2), 'NEWJOBSPER': ('0301020002000010010', 1, 2),
    'REALWAGE': ('0302030201010090010', 1, 1), 'WAGE': ('0302030202010090010', 1, 1), 'REALWAGEY': ('0302030201010030010', 1, 1), 'WAGEY': ('0302030202010030010', 1, 1), 'EARN': ('0302020000000010000', 1, 1), 'HOURS': ('0302010000000010000', 1, 1),
    'REGULAR': ('0303010000000010010', 2, 1), 'NONREGULAR': ('0303020000000010010', 2, 1), 'NONREGPCT': ('0303020000000020010', 2, 1),
    'PROD': ('0502070301000090010', 1, 2), 'SHIP': ('0502070302000090010', 1, 2), 'STOCKS': ('0502070304000090010', 1, 2), 'OPRATE': ('0502070306000090010', 1, 2),
    'RETAIL': ('0601010201010010000', 1, 1), 'DEPT': ('0601010201010010010', 1, 1), 'SUPER': ('0601010201010010020', 1, 1), 'CONV': ('0601010201010010030', 1, 1),
    'SERVICES': ('0603100300000090010', 1, 2), 'MACHORD': ('0701030000000010010', 1, 2), 'FAIL': ('0701060100000010010', 1, 1), 'FAILDEBT': ('0701060200000010010', 1, 1),
    'HHSPENDREAL': ('0704010101000290000', 1, 2), 'HHSPEND': ('0704010101000010000', 1, 1), 'DISPOSABLE': ('0704010203000010010', 1, 1), 'PROPENSITY': ('0704010230000020010', 1, 2),
    'CONSTREND': ('0704050300000290000', 1, 1), 'HHSAVINGS': ('0704020100000010000', 2, 1), 'HHDEBTS': ('0704030100000010000', 2, 1),
    'STARTS': ('0802010103000010000', 1, 2), 'STARTSOWN': ('0802010103010010010', 1, 2), 'STARTSRENT': ('0802010103010010020', 1, 2), 'STARTSSALE': ('0802010103010010030', 1, 2),
    'NIGHTS': ('1003010201000010000', 1, 1), 'NIGHTSFOR': ('1003010201000110000', 1, 1), 'ARRIVALS': ('0204030003000010010', 1, 1), 'JPOUT': ('0204040002000010010', 1, 1),
    'CURRENT': ('1601010100000010000', 1, 1), 'GOODSBAL': ('1601010101000010020', 1, 1), 'SERVBAL': ('1601010101000010030', 1, 1), 'INCOMEBAL': ('1601010102000010010', 1, 1),
    'TFR': ('0203010010000020010', 3, 1), 'MARRIAGES': ('0203070000000010010', 3, 1), 'BIRTHSALL': ('0203100000000010010', 1, 1), 'DEATHSALL': ('0203200000000010000', 1, 1),
    'POPJP': ('0201020000000010000', 1, 1), 'NETMOVE': ('0204050000000010020', 1, 1), 'NETMOVEJP': ('0204050000000010010', 1, 1), 'FOREIGNRES': ('0201120001000010000', 3, 1),
    'LIFEM': ('0203090101000010010', 3, 1), 'LIFEF': ('0203090201000010010', 3, 1), 'AGE0': ('0201010010000020010', 3, 1), 'AGE15': ('0201010010000020020', 3, 1), 'AGE65': ('0201010010000020030', 3, 1),
    'HOUSEHOLDS': ('0202010000000010010', 3, 1), 'ALONE': ('0202010103000010020', 3, 1), 'OLDALONE': ('0202010203000010010', 3, 1), 'STUDENTS': ('1201050800000010000', 3, 1),
    'BIRTHS': ('0203010000000010000', 1, 1), 'DEATHS': ('0203020000000010000', 1, 1), 'USDJPY': ('0702020401000010010', 1, 1),
    'POP': ('0201010000000010000', 1, 1), 'POP65': ('0201010010000020030', 1, 1), 'NIKKEI': ('0702020501000010010', 1, 1), 'LANDHOME': ('0703020000000030010', 3, 1), 'CARS': ('1001040101000010010', 3, 1),
}
# id: (database, series, first date)
BANK = {
    'TKLM': ('CO', 'TK99F1000601GCQ01000', '1980'), 'TKLN': ('CO', 'TK99F2000601GCQ01000', '1983'), 'TKSM': ('CO', 'TK99F1000601GCQ03000', '1980'), 'TKSN': ('CO', 'TK99F2000601GCQ03000', '1983'),
    'TKLMF': ('CO', 'TK99F1000601GCQ11000', '1980'), 'TKLNF': ('CO', 'TK99F2000601GCQ11000', '1983'), 'TKCAR': ('CO', 'TK99F1180601GCQ01000', '1980'),
    'EXPECT1': ('CO', 'TK99F0000204HCQ00000', '2014'), 'EXPECT5': ('CO', 'TK99F0000206HCQ00000', '2014'),
    'PPI': ('PR01', 'PRCG20_2200000000', '1980'), 'IMPORTPX': ('PR01', 'PRCG20_2600000000', '1980'), 'IMPORTPXC': ('PR01', 'PRCG20_2500000000', '1980'), 'SPPI': ('PR02', 'PRCS20_5200000000', '1985'),
    'CALL': ('FM01', 'STRDCLUCON', '1998'), 'HHLOANS': ('FF', 'FOF_FFAS430L200', '1997'), 'HHASSETS': ('FF', 'FOF_FFAS430A900', '1997'),
}
GDP = {'GDP(ExpenditureApproach)': 'GDP', 'PrivateConsumption': 'CONS', 'PrivateResidentialInvestment': 'HOMES', 'PrivateNon-Resi.Investment': 'CAPEX', 'GovernmentConsumption': 'GOV', 'PublicInvestment': 'PUBINV', 'NetExports': 'NX', 'Exports': 'EXPORTS', 'Imports': 'IMPORTS'}  # headings of the quarterly tables
POWER = {'ALL': 2, 'COAL': 30, 'GAS': 31, 'OIL': 32, 'NUC': 27, 'WATER': 33, 'WIND': 37, 'SUN': 116, 'BIO': 38, 'GEO': 35, 'PUMP': 82}


def day(p):
    """The first day of a period written 20261100, 2026CY00, 20263Q00, 202611 or 2026-Q3"""
    m = re.match(r'^(\d{4})-?(?:(\d)Q|Q(\d)|(?:CY|FY)|(\d{2}))?', p)
    q = m.group(2) or m.group(3)
    return f'{m.group(1)}-{int(q) * 3 - 2 if q else int(m.group(4) or 1):02d}-01'


def num(x):
    x = str(x if x is not None else '').replace(',', '').strip()
    return float(x) if re.fullmatch(r'-?\d+(\.\d+)?([eE]-?\d+)?', x) else None


def get(url, **kw):
    return C.http_get(url, headers=PLAIN, timeout=90, **kw)


def book(url):
    import openpyxl
    return openpyxl.load_workbook(io.BytesIO(get(url)), read_only=True, data_only=True)


def link(page, pattern):
    """The address of the first link on a page that matches"""
    m = re.search(r'href="([^"]*' + pattern + r'[^"]*)"', get(page).decode('utf-8', 'replace'))
    if not m:
        raise ValueError(f'{page}: no link like {pattern}')
    return urllib.parse.urljoin(page, m.group(1))


def each(name, jobs, workers=4):
    """Run several requests; one that fails is named and leaves its earlier figures alone"""
    out = {}
    with cf.ThreadPoolExecutor(workers) as ex:
        for k, job in {k: ex.submit(f) for k, f in jobs.items()}.items():
            try:
                v = job.result()
                if not v:
                    raise ValueError('no values')
                out[k] = v
            except Exception as e:
                FAILED.append(f'{name} {k}')
                print(f'FAILED {name} {k}: {type(e).__name__}: {str(e)[:130]}')
    return out


def dashboard(code, cycle, season):
    q = {'Lang': 'EN', 'IndicatorCode': code, 'Cycle': cycle, 'RegionalRank': 2, 'IsSeasonalAdjustment': season}
    rows = [r['VALUE'] for r in json.loads(get(DASH + urllib.parse.urlencode(q)))['GET_STATS']['STATISTICAL_DATA']['DATA_INF']['DATA_OBJ']]
    # the filter is asked for above and checked here: a mix of adjusted and unadjusted figures would look like a jagged line
    rows = [r for r in rows if r['@isSeasonal'] == str(season) and r['@cycle'] == str(cycle)]
    return dict(sorted((day(r['@time']), float(r['$'])) for r in rows if num(r['$']) is not None))


def f_estat():
    return each('statistics bureau', {k: (lambda a=a: dashboard(*a)) for k, a in DASHBOARD.items()})


def boj(db, code, since):
    r = json.loads(get(BOJ + urllib.parse.urlencode({'format': 'json', 'lang': 'en', 'db': db, 'code': code, 'startDate': since + '01'})))['RESULTSET'][0]
    out, f = {}, r['FREQUENCY']
    for t, v in zip(r['VALUES']['SURVEY_DATES'], r['VALUES']['VALUES']):
        t = str(t)
        if v is not None:
            out[f'{t[:4]}-{int(t[4:6]) * 3 - 2:02d}-01' if f.startswith('QUARTER') else f'{t[:4]}-{t[4:6]}-{t[6:8] or "01"}'] = float(v)
    return out


def f_boj():
    return each('Bank of Japan', {k: (lambda a=a: boj(*a)) for k, a in BANK.items()}, 3)


def quarters(text, columns):
    """Rows named 1994/ 1- 3. and then 4- 6. to {column's name: {quarter: value}}. Columns are numbers, or headings to look for"""
    rows, y = list(csv.reader(io.StringIO(text))), None
    if not all(isinstance(c, int) for c in columns):
        found = {}
        for r in rows[:8]:
            for i, c in enumerate(r):
                n = columns.get(re.sub(r'\s+', '', c))
                if n and n not in found:  # the first one, since the same words can come back in a later block
                    found[n] = i
        if set(found) != set(columns.values()):
            raise ValueError(f'the quarterly GDP table has no column for {set(columns.values()) - set(found)}')
        columns = {i: n for n, i in found.items()}
    out = {n: {} for n in columns.values()}
    for r in rows:
        m = re.match(r'^(?:(\d{4})/)?\s*(\d+)-\s*\d+\.', r[0] if r else '')
        if not m:
            continue
        y = m.group(1) or y
        for i, n in columns.items():
            v = num(r[i])
            if v is not None:
                out[n][f'{y}-{int(m.group(2)):02d}-01'] = v
    return out


def f_gdp():
    page = link(ESRI + '/en/sna/sokuhou/sokuhou_top.html', 'gdemenuea')
    text = {k: get(link(page, f'/{k}')).decode('cp932') for k in ('gaku-mk', 'gaku-jk', 'kshotoku-q')}
    out = {'cash': quarters(text['gaku-mk'], GDP), 'real': quarters(text['gaku-jk'], GDP), 'pay': quarters(text['kshotoku-q'], {3: 'PAY', 7: 'REALPAY'}), 'release': {'page': page}}
    c = out['cash']
    t = max(c['GDP'])
    parts = sum(c[k][t] for k in ('CONS', 'HOMES', 'CAPEX', 'GOV', 'PUBINV', 'NX')) / c['GDP'][t]
    if not 0.97 < parts < 1.03 or abs(c['EXPORTS'][t] - c['IMPORTS'][t] - c['NX'][t]) > 1:
        raise ValueError(f'the parts of GDP add up to {parts:.3f} of it')  # stock building is the small part left out
    return out


def f_output():
    """Value added by industry each quarter, after inflation and adjusted for the season"""
    text = get(link(ESRI + '/en/sna/valueadded/valueadded_top.html', 'gaku-jkf')).decode('cp932')
    rows = list(csv.reader(io.StringIO(text)))
    head = next(i for i, r in enumerate(rows) if any(c.startswith('1. Agriculture') for c in r))
    cols = {}
    for i, c in enumerate(rows[head]):
        m = re.match(r'^(\d+)\.\s', c)
        if m:
            cols[i] = m.group(1)
        elif c.startswith('Gross domestic product (not'):
            cols[i] = 'ALL'
    sub = next(r for r in rows[head:head + 4] if any('輸送用機械' in c for c in r))
    cols[next(i for i, c in enumerate(sub) if '輸送用機械' in c)] = 'CARS'
    out = {v: {} for v in cols.values()}
    for r in rows[head + 1:]:
        m = re.fullmatch(r'(\d{4})Q(\d)', r[2].strip()) if len(r) > 2 else None
        if m:
            for i, n in cols.items():
                if num(r[i]) is not None:
                    out[n][f'{m.group(1)}-{int(m.group(2)) * 3 - 2:02d}-01'] = num(r[i])
    if len(out) != 18 or len(out['ALL']) < 100:
        raise ValueError(f'value added: {len(out)} columns, {len(out["ALL"])} quarters')
    return out


def table(ws, keep):
    """A yearly table with the years across the top: {name of the row: {year: value}}"""
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    top = next(r for r in rows if sum(num(c) is not None and 1950 < num(c) < 2100 for c in r) > 10)
    out = {}
    for r in rows:
        n = re.sub(r'\s+', ' ', str(r[0] or '')).strip()
        if keep(n) and n not in out:
            out[n] = {str(int(num(y))): num(v) for y, v in zip(top[1:], r[1:]) if num(y) and num(v) is not None}
    return {k: v for k, v in out.items() if v}


def f_accounts():
    """The annual accounts: size of each industry and what households buy, both in yen of the day"""
    base = link(ESRI + '/en/sna/kakuhou/kakuhou_top.html', 'annual_report_e')
    by, use = book(link(base, r'fcm3n_en')), book(link(base, r's12n_en'))
    ind = table(by['Amount'], lambda n: re.match(r'^(\d+\.|\(\d+\)|Gross domestic product)', n))
    buy = table(use['C.Year'], lambda n: re.match(r'^(\d+\.|Domestic final)', n))
    if len(ind) < 25 or len(buy) < 14:
        raise ValueError(f'annual accounts: {len(ind)} industries, {len(buy)} kinds of spending')
    return {'industry': ind, 'spend': buy, 'release': {'page': base}}


ITEMS = {'ALL': 'All items', 'NOFRESH': 'All items, less fresh food', 'CORECORE': 'All items, less fresh food and energy', 'WEST': 'All items, less food (less alcoholic beverages) and energy', 'FOOD': 'Food', 'FOODX': 'Food, less fresh food', 'EATOUT': 'Meals outside the home', 'HOUSING': 'Housing',
         'RENT': 'Rent', 'FUEL': 'Fuel, light & water charges', 'POWER': 'Electricity', 'GAS': 'Gas', 'HOUSEHOLD': 'Furniture & household utensils', 'CLOTHES': 'Clothes & footwear', 'MEDICAL': 'Medical care', 'TRANSPORT': 'Transportation & communication', 'PHONE': 'Communication',
         'EDUCATION': 'Education', 'LEISURE': 'Culture & recreation', 'MISC': 'Miscellaneous', 'ENERGY': 'Energy'}
KINDS = {'GOODS': 'Goods', 'SERVICES': 'Services', 'RICE': 'Rice', 'PUBLIC': 'Public services', 'GENERAL': 'General services', 'PETROL': 'Petroleum products'}
CPIBASE, CPILIST = 'tstat=000001243876', 'tclass1=000001243880&tclass2=000001243881&tclass3=000001243883&tclass4=000001243886'  # the 2025-based index, its long series, Japan, monthly


def f_cpi():
    """Consumer prices item by item since 1970: the index and the published change on a year. The files carry new numbers after
    some releases, so they are found on e-Stat's list each time and told apart by what is in them. The base changes every five
    years, next with the figures for July 2031; the numbers in CPIBASE and CPILIST then need changing"""
    page = get(f'https://www.e-stat.go.jp/en/stat-search/files?page=1&toukei=00200573&{CPIBASE}&cycle=0&{CPILIST}&layout=datalist&tclass5val=0').decode('utf-8', 'replace')
    ids = list(dict.fromkeys(re.findall(r'file-download\?statInfId=(\d+)&(?:amp;)?fileKind=1', page)))
    if not 10 <= len(ids) <= 20:
        raise ValueError(f'consumer prices: {len(ids)} files on the list')
    out = {'index': {}, 'year': {}, 'weights': {}}
    for i in ids:
        rows = list(csv.reader(io.StringIO(get(f'https://www.e-stat.go.jp/stat-search/file-download?statInfId={i}&fileKind=1').decode('cp932'))))
        head, months = [c.strip() for c in rows[1]], [r for r in rows if re.fullmatch(r'\d{6}', r[0])]
        names = ITEMS if 60 < len(head) < 120 else KINDS if 30 < len(head) <= 60 else None
        if not names:
            continue
        first = next(num(r[1]) for r in months if num(r[1]) is not None)
        start = next(r[0] for r in months if num(r[1]) is not None)
        kind = 'year' if start == '197101' else 'index' if start == '197001' and first > 10 else None  # the third kind is the change on a month
        if not kind:
            continue
        for k, n in names.items():
            c = head.index(n)
            out[kind][k] = {f'{r[0][:4]}-{r[0][4:]}-01': num(r[c]) for r in months if num(r[c]) is not None}
            out['weights'][k] = num(next(r for r in rows if r[0].startswith('ウエイト１万分比'))[c])
    a, b = out['index'].get('ALL', {}), out['year'].get('ALL', {})
    t = max(a, default='')
    if len(a) < 600 or set(out['index']) != {*ITEMS, *KINDS} or set(out['year']) != set(out['index']) or abs((a[t] / a[f'{int(t[:4]) - 1}{t[4:]}'] - 1) * 100 - b[t]) > 0.11:
        raise ValueError('consumer prices: the files are not what they were')
    return out


def f_mood():
    """Consumer confidence. Until March 2004 it was asked once a quarter"""
    out = {}
    for ws in book(ESRI + '/en/stat/shouhi/shouhi2.xlsx'):  # shouhi1 is the same before the seasonal adjustment
        for r in ws.iter_rows(values_only=True):
            m = re.fullmatch(r'(\d{4})\d{4}(\d{2})', str(r[0] or ''))
            v = next((num(c) for c in r[3:6] if num(c) is not None), None)
            if m and v is not None:
                out[f'{m.group(1)}-{m.group(2)}-01'] = v
        break
    if len(out) < 250:
        raise ValueError(f'consumer confidence: {len(out)} months')
    return {'CONSCONF': out}


def f_customs():
    out = {'EXP': {}, 'IMP': {}}
    for r in csv.reader(io.StringIO(get('https://www.customs.go.jp/toukei/suii/html/data/d41ma.csv').decode('cp932'))):
        m = re.fullmatch(r'(\d{4})/(\d{2})', (r[0] if r else '').strip())
        for k, i in (('EXP', 1), ('IMP', 2)):
            v = num(r[i]) if m else None
            if v:  # a month that has not come yet is 0 in the file
                out[k][f'{m.group(1)}-{m.group(2)}-01'] = v
    if len(out['EXP']) < 500:
        raise ValueError('customs: too few months')
    return out


def f_yields():
    out, keep = {}, {'2Y', '5Y', '10Y', '20Y', '30Y', '40Y'}
    for f in ('historical/jgbcme_all.csv', 'jgbcme.csv'):
        rows = list(csv.reader(io.StringIO(get(MOF + f).decode('cp932', 'replace'))))
        head = next(r for r in rows if r and r[0] == 'Date')
        for r in rows:
            m = re.fullmatch(r'(\d{4})/(\d+)/(\d+)', r[0] if r else '')
            if m:
                for h, v in zip(head[1:], r[1:]):
                    if h in keep and num(v) is not None:
                        out.setdefault('JGB' + h.rstrip('Y'), {})[f'{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}'] = num(v)
    if len(out.get('JGB10', {})) < 9000:
        raise ValueError('government bond yields: too few days')
    return out


def f_energy():
    """Electricity by source, gas and oil, by year, from the EIA's file on every country"""
    want = {**{f'INTL.{n}-12-JPN-BKWH.A': k for k, n in POWER.items()}, 'INTL.26-3-JPN-BCM.A': 'GASIMP', 'INTL.26-2-JPN-BCM.A': 'GASUSE', 'INTL.5-2-JPN-TBPD.A': 'OILUSE'}
    out = {}
    z = zipfile.ZipFile(io.BytesIO(get('https://www.eia.gov/opendata/bulk/INTL.zip')))
    with z.open(z.namelist()[0]) as f:
        for line in f:
            if b'-JPN-' in line[:80]:
                o = json.loads(line)
                k = want.get(o['series_id'])
                if k:
                    out[k] = {y: float(v) for y, v in sorted(o['data']) if isinstance(v, (int, float))}
    if len(out) != len(want):
        raise ValueError(f'energy: {len(out)} of {len(want)} series')
    return out


def f_homes():
    out = {}
    for c, v in C.bis_bulk('WS_SPP', REF_AREA='JP', UNIT_MEASURE='628'):
        out['REALHOUSE' if c['VALUE'] == 'R' else 'HOUSE'] = {day(q): x for q, x in v.items()}
    if len(out) != 2:
        raise ValueError('house prices')
    return out


# by prefecture: indicator and cycle (3 calendar year, 4 fiscal year); False where only prefectures have a figure
PLACES = {
    'pop': ('0201010000000010000', 3), 'old': ('0201010010000020030', 3), 'young': ('0201010010000020010', 3), 'median': ('0201010060000010010', 3),
    'births': ('0203010000000010000', 3), 'deaths': ('0203020000000010000', 3), 'fertility': ('0203010010000020010', 3),
    'lifem': ('0203090101000010010', 3), 'lifef': ('0203090201000010010', 3), 'foreign': ('0201120001000010000', 3), 'density': ('0201300100000020010', 4),
    'netmove': ('0204060000000020020', 4, False), 'alone': ('0202010103000020020', 4), 'income': ('0705100400020110010', 4), 'gdp': ('0705100401010010000', 4),
    'minwage': ('0302140000000010010', 4), 'jobsper': ('0301020001000010010', 3), 'unemp': ('0301100000020020010', 4),
    'degree': ('1201410400000020020', 4), 'onward': ('1201110500010020010', 3), 'stay': ('1201110500010220010', 4, False),
}
# jobs by industry in the population census, every five years
JOBS = {f'{i:02d}': f'0301100300010010{i:02d}0' for i in range(1, 20)}
# five-year age groups up to 95 to 99; people of 100 and over and those of unknown age are not in them
AGES = {f'{i:02d}': f'0201010020000010{i:02d}0' for i in range(1, 21)}


def by_place(code, cycle, national=True):
    """{'JP': {year: value}, '01': {...}, ... '47': {...}}"""
    out = {}
    for rank in (3, 2) if national else (3,):
        q = {'Lang': 'EN', 'IndicatorCode': code, 'Cycle': cycle, 'RegionalRank': rank, 'IsSeasonalAdjustment': 1}
        for o in json.loads(get(DASH + urllib.parse.urlencode(q)))['GET_STATS']['STATISTICAL_DATA']['DATA_INF']['DATA_OBJ']:
            r = o['VALUE']
            if num(r['$']) is not None and r['@cycle'] == str(cycle):
                out.setdefault('JP' if rank == 2 else r['@regionCode'][:2], {})[r['@time'][:4]] = float(r['$'])
    if len(out) != 47 + national:
        raise ValueError(f'{len(out)} places, expected 47 prefectures' + ' and Japan' * national)
    return out


def f_places():
    return each('prefecture', {k: (lambda a=a: by_place(*a)) for k, a in PLACES.items()})


def f_placejobs():
    return each('prefecture jobs', {k: (lambda a=a: by_place(a, 3)) for k, a in JOBS.items()})


def f_ages():
    """People by five-year age group at each census"""
    census = lambda o: {c: {y: v for y, v in ys.items() if int(y) % 5 == 0} for c, ys in o.items()}
    return each('age group', {k: (lambda a=a: census(by_place(a, 3))) for k, a in AGES.items()})


def f_future():
    """The National Institute of Population and Social Security Research's 2023 projection, middle case"""
    base = 'https://www.ipss.go.jp/pp-zenkoku/j/zenkoku2023/db_zenkoku2023/s_tables/'
    out = {'PEOPLE': {}, 'YOUNG': {}, 'WORKING': {}, 'OLD': {}, 'BIRTHS': {}, 'DEATHS': {}}
    for f, keys in (('1-1', ('PEOPLE', 'YOUNG', 'WORKING', 'OLD')), ('1-8', ('BIRTHS', 'DEATHS'))):
        for r in book(base + f + '.xlsx').worksheets[0].iter_rows(values_only=True):
            year = next((int(c) for c in r[:3] if isinstance(c, (int, float)) and 2015 < c < 2100), None)
            v = [c for c in r[r.index(year) + 1:] if isinstance(c, (int, float))] if year else []
            if len(v) >= len(keys):
                for k, x in zip(keys, v):
                    out[k][str(year)] = round(x, 1)  # thousands
    if any(max(v) != '2070' for v in out.values()):
        raise ValueError('projection tables changed')
    return out


def part(name):
    try:
        d = globals()['f_' + name]()
        os.makedirs(OUT, exist_ok=True)
        path = os.path.join(OUT, name + '.json')
        if os.path.exists(path):  # anything that did not answer this time keeps its last figures
            with open(path, encoding='utf-8') as f:
                d = {**json.load(f)['data'], **d}
        with open(path, 'w', encoding='utf-8') as f:
            json.dump({'at': C.now_utc().isoformat(timespec='minutes'), 'data': d}, f, separators=(',', ':'), ensure_ascii=False)
        return d
    except Exception as e:
        FAILED.append(name)
        print(f'FAILED {name}: {type(e).__name__}: {str(e)[:160]}')


PARTS = ('estat', 'boj', 'gdp', 'output', 'accounts', 'cpi', 'mood', 'customs', 'yields', 'energy', 'homes', 'places', 'placejobs', 'ages', 'future')

if __name__ == '__main__':
    for n in sys.argv[1].split(',') if len(sys.argv) > 1 else PARTS:
        print(n, len(part(n) or {}), 'parts')
    print('failed:', FAILED or 'none')
