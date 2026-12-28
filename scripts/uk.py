"""United Kingdom pages: download, archive and publish.

Sources: Office for National Statistics (time series and workbooks), Bank of England (database, yield curves, projections,
Decision Maker Panel, Inflation Attitudes Survey), Office for Budget Responsibility, HM Treasury, HMRC, MHCLG, DESNZ, DWP,
Nomis, OECD and Yahoo Finance. Writes site/data/uk.json (series) and uk_regions, uk_public, uk_trade, uk_curve, uk_mpr .json.
Each part keeps its last good result in archive/uk/, so one source failing never empties a page.
Run on its own: python3 scripts/uk.py [part,part]
"""
import concurrent.futures as cf
import csv
import datetime as dt
import html
import io
import json
import os
import re
import sys
import threading
import time
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile

import common as C

ONS = 'https://www.ons.gov.uk'
BOE = 'https://www.bankofengland.co.uk'
PLAIN = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
STORE = os.path.join(C.ARCH, 'uk')
FAILED = []

GDP = 'economy/grossdomesticproductgdp'
LAB = 'employmentandlabourmarket'
EM = LAB + '/peopleinwork/employmentandemployeetypes'
UN = LAB + '/peoplenotinwork/unemployment'
IA = LAB + '/peoplenotinwork/economicinactivity'
EW = LAB + '/peopleinwork/earningsandworkinghours'
PR = LAB + '/peopleinwork/labourproductivity'
IN = 'economy/inflationandpriceindices'
OU = 'economy/economicoutputandproductivity/output'
PF = 'economy/governmentpublicsectorandtaxes/publicsectorfinance'
BP = 'economy/nationalaccounts/balanceofpayments'
RT = 'businessindustryandtrade/retailindustry'
SA = 'economy/nationalaccounts/satelliteaccounts'

# id on the site -> (ONS path, series, dataset, frequency)
ONS_SERIES = {
    'GDPQ': (GDP, 'ihyq', 'pn2', 'q'), 'GDPY': (GDP, 'ihyr', 'pn2', 'q'), 'GDPCASH': (GDP, 'ybha', 'ukea', 'q'), 'GDPREAL': (GDP, 'abmi', 'ukea', 'q'),
    'GDPM': (GDP, 'ecy2', 'mgdp', 'm'), 'PROD': (OU, 'k222', 'diop', 'm'), 'MOTOR': (OU, 'k23u', 'diop', 'm'), 'SERV': (OU, 's2ku', 'ios1', 'm'),
    'UNRATE': (UN, 'mgsx', 'lms', 'm'), 'EMPRATE': (EM, 'lf24', 'lms', 'm'), 'INACT': (IA, 'lf2s', 'lms', 'm'), 'EMP': (EM, 'mgrz', 'lms', 'm'),
    'REDUND': (LAB + '/peoplenotinwork/redundancies', 'beir', 'lms', 'm'), 'VACS': (EM, 'ap2y', 'lms', 'm'), 'LONGUN': (UN, 'ybwi', 'lms', 'm'),
    'PTWANTFT': (EM, 'ycda', 'lms', 'm'), 'PAYTOT': (EW, 'kac3', 'lms', 'm'), 'PAYREG': (EW, 'kai9', 'lms', 'm'),
    'OPHY': (PR, 'lzvd', 'prdy', 'q'), 'OPH': (PR, 'lzvb', 'prdy', 'q'), 'ULC': (PR, 'dmwn', 'ucst', 'q'),
    'CPI': (IN, 'd7bt', 'mm23', 'm'), 'CPIY': (IN, 'd7g7', 'mm23', 'm'), 'COREY': (IN, 'dko8', 'mm23', 'm'), 'CPIHY': (IN, 'l55o', 'mm23', 'm'),
    'SERVY': (IN, 'd7nn', 'mm23', 'm'), 'GOODSY': (IN, 'd7nm', 'mm23', 'm'), 'RPIY': (IN, 'czbh', 'mm23', 'm'), 'RENTY': (IN, 'd7gq', 'mm23', 'm'),
    'USEDCARY': (IN, 'd7il', 'mm23', 'm'), 'NEWCARY': (IN, 'd7ik', 'mm23', 'm'),
    'RETAIL': (RT, 'j5ek', 'drsi', 'm'), 'HHSPEND': (SA, 'abjr', 'ukea', 'q'), 'SAVING': (GDP, 'dgd8', 'ukea', 'q'), 'RHDI': (GDP, 'nrjr', 'ukea', 'q'),
    'DEBTINC': (GDP, 'cvzh', 'ukea', 'a'), 'BUSINV': (GDP, 'npel', 'cxnv', 'q'), 'GFCF': (GDP, 'npqt', 'ukea', 'q'), 'DWELL': (GDP, 'l62t', 'ukea', 'q'),
    'PLANT': (GDP, 'dlwo', 'ukea', 'q'), 'BUILD': (GDP, 'dlwt', 'ukea', 'q'), 'ICT': (GDP, 'edop', 'cxnv', 'q'), 'IPP': (GDP, 'edra', 'cxnv', 'q'),
    'CAPCT': (BP, 'aa6h', 'pnbp', 'q'), 'GDSPCT': (BP, 'd28j', 'pnbp', 'q'), 'SVSPCT': (BP, 'd28k', 'pnbp', 'q'), 'TRDPCT': (BP, 'd28l', 'pnbp', 'q'),
    'PRIPCT': (BP, 'd28m', 'pnbp', 'q'), 'SECPCT': (BP, 'd28n', 'pnbp', 'q'),
    'GDSBAL': (BP, 'boki', 'pnbp', 'q'), 'SVSBAL': (BP, 'ikbd', 'pnbp', 'q'), 'PRIBAL': (BP, 'hboj', 'pnbp', 'q'), 'SECBAL': (BP, 'ikbp', 'pnbp', 'q'),
    'CABAL': (BP, 'hbop', 'pnbp', 'q'), 'CAPBAL': (BP, 'fnvq', 'pnbp', 'q'), 'GDSX': (BP, 'bokg', 'pnbp', 'q'), 'SVSX': (BP, 'ikbb', 'pnbp', 'q'),
    'GDSM': (BP, 'bokh', 'pnbp', 'q'), 'SVSM': (BP, 'ikbc', 'pnbp', 'q'), 'FDI': (BP, 'mu7m', 'pnbp', 'q'), 'PORT': (BP, 'hhzd', 'pnbp', 'q'),
    'DERIV': (BP, 'zpnn', 'pnbp', 'q'), 'OTHINV': (BP, 'hhyr', 'pnbp', 'q'), 'RESFLOW': (BP, 'ltcv', 'pnbp', 'q'), 'FANET': (BP, 'hbnt', 'pnbp', 'q'),
    'EO': (BP, 'hhdh', 'pnbp', 'q'), 'RESLEVEL': (BP, 'lteb', 'pnbp', 'q'),
    'SICKLONG': (IA, 'lf69', 'lms', 'm'), 'STUDENT': (IA, 'lf63', 'lms', 'm'), 'CARER': (IA, 'lf65', 'lms', 'm'), 'SICKSHORT': (IA, 'lf67', 'lms', 'm'), 'RETIRED': (IA, 'lf6b', 'lms', 'm'),
    'ENERGYY': (IN, 'd7gt', 'mm23', 'm'), 'ELECCPI': (IN, 'd7dt', 'mm23', 'm'), 'GASCPI': (IN, 'd7du', 'mm23', 'm'), 'FOODY': (IN, 'd7g8', 'mm23', 'm'),
    'PSNB': (PF, 'j5ii', 'pusf', 'm'), 'TME': (PF, 'kx5q', 'pusf', 'm'), 'RECEIPTS': (PF, 'jw2o', 'pusf', 'm'), 'DEBTINT': (PF, 'nmfx', 'pusf', 'm'),
    'DEBTPCT': (PF, 'hf6x', 'pusf', 'm'), 'DEBT': (PF, 'hf6w', 'pusf', 'm'), 'NETINV': (PF, 'jw2z', 'pusf', 'm'), 'CURBAL': (PF, 'jw2t', 'pusf', 'm'),
}
# receipts by tax, £m a month, added up over each April to March year
TAXES = [('Income tax (PAYE)', ['ms6w']), ('Income tax (self assessment)', ['lisb']), ('National insurance', ['aiih']), ('VAT', ['nzgf']),
         ('Corporation tax', ['cprn']), ('Council tax', ['nmhm']), ('Business rates', ['cuky']), ('Fuel, alcohol and tobacco duties', ['cudg', 'mf6v', 'gtao']),
         ('Stamp duty (property and shares)', ['mm9f', 'bkst']), ('Capital gains and inheritance tax', ['ms62']), ('Interest and dividends', ['liqp'])]
SITC = [('Food and live animals', 'bogg', 'bqqr'), ('Drinks and tobacco', 'bqmz', 'bqqw'), ('Crude materials', 'bqox', 'envb'), ('Fuels', 'bopn', 'bqat'),
        ('Oils and fats', 'bqpi', 'ehab'), ('Chemicals', 'endg', 'enga'), ('Material manufactures', 'bqqb', 'ehah'),
        ('Machinery and transport', 'bqqi', 'ehao'), ('Miscellaneous manufactures', 'bqqo', 'ehau'), ('Unspecified goods', 'boql', 'bqaw')]

# exports and imports of services by type, £m a quarter
SERVICES = [('Business services', 'fehh', 'fiwf'), ('Financial services', 'fdyi', 'fity'), ('Insurance and pensions', 'fdtf', 'fipt'), ('Telecoms, computing and information', 'fdyq', 'fiug'),
            ('Travel', 'fapo', 'apql'), ('Transport', 'fkoa', 'fhme'), ('Intellectual property', 'feba', 'fivx')]

BOE_SERIES = {  # daily, weekly, monthly and quarterly codes; one wrong code fails a whole request, so each goes alone if its group fails
    'd': {'Y5': 'IUDSNPY', 'Y10': 'IUDMNPY', 'Y20': 'IUDLNPY', 'BANKRATE': 'IUDBEDR', 'SONIA': 'IUDSOIA', 'GBPUSD': 'XUDLUSS', 'GBPEUR': 'XUDLERS', 'STERLING': 'XUDLBK67'},
    'w': {'NOTES': 'RPWB55A', 'RESERVES': 'RPWB56A', 'STREPO': 'RPWB67A', 'ILTR': 'RPWZ4TJ', 'TFSME': 'RPWZOQ4', 'APFGILTS': 'YWWB9T9', 'CBPS': 'YWWZJ5J'},
    'm': {'APPROVALS': 'LPMVTVX', 'MORTNEW': 'CFMBJ95', 'BIZLOAN': 'CFMBJ84', 'MORT2': 'IUMBV34', 'MORT5': 'IUMBV42', 'MORTALL': 'CFMHSDE', 'SIGHTRATE': 'CFMHSCV', 'BONDRATE': 'CFMZ6JN', 'CCGROWTH': 'LPMB4TC', 'CCFLOW': 'LPMB3PS',
          'M4': 'LPMAUYN', 'M4Y': 'LPMVQJW', 'CARDAPR': 'IUMCCTL', 'LOANAPR': 'IUMBX67'},
    'q': {'CCSTOCK': 'LPQBI2O'},
}
NATIONS = [('E12000001', 'TLC', 'NE', 'North East'), ('E12000002', 'TLD', 'NW', 'North West'), ('E12000003', 'TLE', 'YH', 'Yorkshire and the Humber'),
           ('E12000004', 'TLF', 'EM', 'East Midlands'), ('E12000005', 'TLG', 'WM', 'West Midlands'), ('E12000006', 'TLH', 'EE', 'East of England'),
           ('E12000007', 'TLI', 'LON', 'London'), ('E12000008', 'TLJ', 'SE', 'South East'), ('E12000009', 'TLK', 'SW', 'South West'),
           ('W92000004', 'TLL', 'WAL', 'Wales'), ('S92000003', 'TLM', 'SCO', 'Scotland'), ('N92000002', 'TLN', 'NI', 'Northern Ireland')]
BY_GSS = {a: c for a, _, c, _ in NATIONS} | {'K02000001': 'UK'}
BY_ITL = {b: c for _, b, c, _ in NATIONS} | {'UK': 'UK'}
MON = {m: i for i, m in enumerate('JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(), 1)}
SECTIONS = {'A': 'Agriculture', 'B': 'Mining and quarrying', 'C': 'Manufacturing', 'D': 'Electricity and gas', 'E': 'Water and waste', 'F': 'Construction',
            'G': 'Wholesale and retail', 'H': 'Transport and storage', 'I': 'Hotels and restaurants', 'J': 'Information and communication', 'K': 'Finance and insurance',
            'L': 'Real estate', 'M': 'Professional and scientific', 'N': 'Administrative and support', 'O': 'Public administration', 'P': 'Education',
            'Q': 'Health and social work', 'R': 'Arts and recreation', 'S': 'Other services', 'T': 'Households as employers'}


# ---- helpers ----
def num(v):
    if v is None or isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace(',', '').strip())
    except ValueError:
        return None


def month_of(s):
    """A date from 'July 2014', 'Sep 2026', '2026 SEP', '1997Jan', 'Nov-26' or a datetime; None if it is not a month."""
    if isinstance(s, (dt.datetime, dt.date)):
        return dt.date(s.year, s.month, 1)
    t = re.sub(r'\[.*?\]', '', str(s or '')).strip()
    m = re.match(r'^([A-Za-z]{3})[a-z]*[ -](\d{2}|\d{4})$', t) or None
    if m:
        mon, y = m.groups()
    else:
        m = re.match(r'^(\d{4}) ?([A-Za-z]{3})[a-z]*$', t)
        if not m:
            return None
        y, mon = m.groups()
    k = MON.get(mon.upper())
    y = int(y) + (2000 if len(y) == 2 else 0)
    return dt.date(y, k, 1) if k else None


def quarter_of(s):
    """The first month of a quarter written '2026 Q3' or 'Jul to Sep 2026'."""
    t = str(s or '').strip()
    m = re.match(r'^(\d{4}) Q([1-4])', t)
    if m:
        return dt.date(int(m[1]), int(m[2]) * 3 - 2, 1)
    m = re.match(r'^(Jan|Apr|Jul|Oct)[a-z]* to [A-Z][a-z]+ (\d{4})', t)
    return dt.date(int(m[2]), MON[m[1].upper()], 1) if m else None


def book(data, sheet=None):
    import openpyxl
    w = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    return list(w[sheet].iter_rows(values_only=True)) if sheet else w


def ods(data):
    """Sheets of an OpenDocument spreadsheet as rows of text."""
    T, O, X = ('{urn:oasis:names:tc:opendocument:xmlns:%s:1.0}' % k for k in ('table', 'office', 'text'))
    out = {}
    for t in ET.fromstring(zipfile.ZipFile(io.BytesIO(data)).read('content.xml')).iter(T + 'table'):
        rows = []
        for row in t.iter(T + 'table-row'):
            c = []
            for x in row:
                if x.tag not in (T + 'table-cell', T + 'covered-table-cell'):
                    continue
                n = int(x.get(T + 'number-columns-repeated', '1'))
                v = x.get(O + 'value') or x.get(O + 'date-value') or ' '.join(''.join(p.itertext()) for p in x.iter(X + 'p'))
                c += [v] * (n if n < 200 else 1)
            while c and c[-1] == '':
                c.pop()
            if c:
                rows.append(c)
        out[t.get(T + 'name')] = rows
    return out


def ons_file(page):
    """The newest workbook on an ONS dataset page."""
    ons_turn()
    b = C.http_get(f'{ONS}/{page}', headers=PLAIN, timeout=60).decode('utf-8', 'replace')
    links = re.findall(r'href="(/file\?uri=[^"]+\.(?:xlsx?|csv|zip|ods))"', b)
    if not links:
        raise ValueError(f'no download on {page}')
    ons_turn()
    return C.http_get(ONS + html.unescape(links[0]), headers=PLAIN, timeout=150)


def gov_assets(path):
    """Download links on a gov.uk publication, newest first as listed."""
    b = C.http_get('https://www.gov.uk/api/content/' + path, headers=PLAIN).decode('utf-8', 'replace')
    return list(dict.fromkeys(re.findall(r'https://assets\.publishing\.service\.gov\.uk/[^"\\ <>]+', b)))


def nomis(ds, **q):
    u = f'https://www.nomisweb.co.uk/api/v01/dataset/{ds}.data.csv?' + urllib.parse.urlencode(q, safe=',.*')
    return list(csv.DictReader(io.StringIO(C.http_get(u, headers=PLAIN, timeout=90).decode('utf-8-sig'))))


def part(name, fn, days=0):
    """Run one part; keep its result in archive/uk/<name>.json and fall back to it. With `days`, ask only when that old."""
    p = os.path.join(C.ensure(STORE), name + '.json')
    old = None
    if os.path.exists(p):
        with open(p, encoding='utf-8') as f:
            old = json.load(f)
        if days and time.time() - dt.datetime.fromisoformat(old['at']).timestamp() < days * 86400:
            return old['data']
    try:
        data = fn()
        if not data:
            raise ValueError('nothing returned')
        with open(p, 'w', encoding='utf-8') as f:
            json.dump({'at': C.now_utc().isoformat(timespec='minutes'), 'data': data}, f, separators=(',', ':'))
        C.log('UK', name, 'ok')
        return data
    except Exception as e:
        FAILED.append(name)
        C.log('UK', name, 'FAILED', f'{type(e).__name__}: {str(e)[:160]}' + ('; last result kept' if old else ''))
        return old and old['data']


def iso(ser):
    return [[d.isoformat(), C.clean(ser[d], 1 if abs(ser[d]) >= 1000 else 3 if abs(ser[d]) >= 10 else 4)] for d in sorted(ser) if ser[d] is not None]


# ---- series ----
ONS_GAP = 0.7  # seconds between requests: the ONS allows 15 in ten seconds on busy pages and 200 a minute (developer.ons.gov.uk/bots)
ONS_LOCK, ONS_NEXT = threading.Lock(), [0.0]


def ons_turn():
    with ONS_LOCK:
        at = max(time.time(), ONS_NEXT[0])
        ONS_NEXT[0] = at + ONS_GAP
    time.sleep(max(0, at - time.time()))


def ons_series(path, cdid, ds, freq):
    ons_turn()
    j = json.loads(C.http_get(f'{ONS}/{path}/timeseries/{cdid}/{ds}/data', headers=PLAIN, timeout=60))
    out = {}
    for r in j.get({'m': 'months', 'q': 'quarters', 'a': 'years'}[freq]) or []:
        v = num(r['value'])
        t = r['date'].strip()
        d = month_of(t) if freq == 'm' else quarter_of(t) if freq == 'q' else dt.date(int(t[:4]), 1, 1)
        if d and v is not None:
            out[d] = v
    if not out:
        raise ValueError('no values')
    return out


def london_days(closes, pound):
    """Yahoo's long history of the FTSE indices also holds one bar a quarter, dated on its first or last day whether or not London was open, with
    a price from another day. The Bank of England publishes the pound on every working day, so a date it has no rate for is not a trading day."""
    last = max(pound, default=dt.date.min)
    return {d: c for d, c in closes.items() if d.weekday() < 5 and (d > last or d in pound)}


def boe_csv(codes, start='01/Jan/2000'):
    u = (f'{BOE}/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom={start}&Dateto=now&SeriesCodes={",".join(codes)}'
         '&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N')
    t = C.http_get(u, headers=PLAIN, timeout=90).decode('utf-8', 'replace')
    rows = list(csv.reader(io.StringIO(t)))
    if not rows or rows[0][0] != 'DATE':
        raise ValueError(f'refused {",".join(codes)}')
    out = {c: {} for c in rows[0][1:]}
    for r in rows[1:]:
        d = dt.datetime.strptime(r[0], '%d %b %Y').date()
        for c, v in zip(rows[0][1:], r[1:]):
            if num(v) is not None:
                out[c][d] = num(v)
    return out


def all_series(offline):
    got = {}
    if not offline:
        jobs = dict(ONS_SERIES)
        for _, ids in TAXES:
            jobs.update({'TAX_' + i.upper(): (PF, i, 'pusf', 'm') for i in ids})
        for _, x, m in SITC:
            jobs.update({'SITC_' + i.upper(): (BP, i, 'mret', 'm') for i in (x, m)})

        for _, x, m in SERVICES:
            jobs.update({'SVC_' + i.upper(): (BP, i, 'pnbp', 'q') for i in (x, m)})

        def one(k):
            try:
                return k, ons_series(*jobs[k]), None
            except Exception as e:
                return k, None, f'{type(e).__name__}: {str(e)[:120]}'
        with cf.ThreadPoolExecutor(4) as ex:
            for k, s, err in ex.map(one, jobs):
                if s:
                    got[k] = s
                else:
                    FAILED.append(k)
                    C.log('UK', f'ONS {k}', 'FAILED', err)
        for fr, group in BOE_SERIES.items():
            names = {v: k for k, v in group.items()}
            start = '01/Jan/2000'
            try:
                res = boe_csv(list(names), start)
            except Exception:
                res = {}
                for c in names:
                    try:
                        res.update(boe_csv([c], start))
                    except Exception as e:
                        FAILED.append(names[c])
                        C.log('UK', f'BoE {names[c]}', 'FAILED', f'{type(e).__name__}: {str(e)[:120]}')
            for c, s in res.items():
                if s:
                    got[names[c]] = {(d.replace(day=1) if fr == 'm' else dt.date(d.year, d.month - 2, 1) if fr == 'q' else d): v for d, v in s.items()}
        for k, sym in (('FTSE100', '^FTSE'), ('FTSE250', '^FTMC')):
            try:
                r = C.get_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?interval=1d&period1=946684800&period2={int(time.time())}')['chart']['result'][0]
                got[k] = london_days({dt.date.fromisoformat(d): c for d, c, _ in C.daily_bars(r)}, got.get('GBPUSD') or {})
            except Exception as e:
                FAILED.append(k)
                C.log('UK', f'Yahoo {k}', 'FAILED', f'{type(e).__name__}: {str(e)[:120]}')
        C.log('UK', 'series', 'ok', f'{len(got)} downloaded')
    return got


# ---- workbooks that hold monthly or quarterly series ----
def col(rows, key, c, conv=month_of):
    return {conv(r[key]).isoformat(): num(r[c]) for r in rows if len(r) > c and conv(r[key]) and num(r[c]) is not None}


def f_hpi():
    w = book(ons_file(IN + '/datasets/ukhousepriceindexmonthlypricestatistics'))
    out = {}
    for sh, k in (('1', 'index'), ('2', 'price'), ('3', 'change')):  # the official annual change: Northern Ireland is quarterly and carried forward, so its own prices cannot give it
        R = list(w[sh].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(R) if any('London' == str(v).strip() for v in r))
        for c, name in enumerate(R[i]):
            n = re.sub(r'\[.*', '', str(name or ''), flags=re.S).strip().lower()
            code = {'united kingdom': 'UK', 'uk': 'UK', 'england': 'ENG', 'east': 'EE', 'yorkshire and the humber': 'YH'}.get(n) or next((x[2] for x in NATIONS if x[3].lower() == n), None)
            if code:
                out.setdefault(k, {})[code] = col(R[i + 1:], 0, c)
    if len(out['price']) < 12:
        raise ValueError(f'only {len(out["price"])} areas')
    return out


def f_rti():
    w = book(ons_file(EW + '/datasets/realtimeinformationstatisticsreferencetableseasonallyadjusted'))
    out = {}
    R = list(w['1. Payrolled employees (UK)'].iter_rows(values_only=True))
    out['PAYROLL'] = col(R, 0, 1)
    out['MEDPAY'] = col(list(w['2. Median pay (UK)'].iter_rows(values_only=True)), 0, 1)
    R = list(w['7. Employees (ITL1)'].iter_rows(values_only=True))
    i = next(i for i, r in enumerate(R) if r[1] == 'TLC')
    out['regions'] = {BY_ITL[c]: col(R[i + 2:], 0, k) for k, c in enumerate(R[i]) if c in BY_ITL}
    R = list(w['23. Employees (Industry)'].iter_rows(values_only=True))
    i = next(i for i, r in enumerate(R) if r[1] == 'A')
    out['industry'] = {c: col(R[i + 2:], 0, k) for k, c in enumerate(R[i]) if c in SECTIONS}
    return out


def f_cars():
    w = book(ons_file(OU + '/datasets/uknewvehicleregistrationsandproduction'))
    out = {}
    for sh, want in (('1.RegBySaleType', {'Total cars, SA': 'CARREG', 'Private cars, SA': 'CARPRIV', 'Fleet cars, SA': 'CARFLEET', 'LCVs, SA': 'VANREG', 'Total cars, NSA': 'CARREGNSA'}),
                     ('2.CarRegsByFuelType', {'Petrol cars, SA': 'CARPETROL', 'Diesel cars, SA': 'CARDIESEL', 'BEV cars, SA': 'CARBEV', 'PHEV cars, SA': 'CARPHEV', 'HEV cars, SA': 'CARHEV'}),
                     ('3.VehicleProd', {'Cars total, SA': 'CARPROD', 'CVs total, SA': 'CVPROD', 'Cars exported, SA': 'CARPRODX'})):
        R = list(w[sh].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(R) if r[0] == 'Month')
        for c, n in enumerate(R[i]):
            if n in want:
                out[want[n]] = col(R[i + 1:], 0, c)
    return out


def f_build():
    b = 'businessindustryandtrade/constructionindustry/datasets/'
    rows = list(csv.reader(io.StringIO(ons_file(b + 'outputintheconstructionindustryallworksummary').decode('latin-1'))))
    out = {'CONSTR': col(rows, 0, 1)}
    R = book(ons_file(b + 'newordersintheconstructionindustry'), 'Table 1')
    i = next(i for i, r in enumerate(R) if r[0] == 'Time period')
    for c, n in enumerate(R[i]):
        k = {'All new work': 'NEWORD', 'All new housing': 'NEWORDH', 'Private commercial': 'NEWORDC'}.get(str(n).strip())
        if k:
            out[k] = col(R[i + 1:], 0, c, quarter_of)
    return out


def f_housing():
    a = gov_assets('government/statistical-data-sets/live-tables-on-house-building')
    d = ods(C.http_get(next(x for x in a if re.search(r'LiveTable_?222', x)), headers=PLAIN, timeout=60))
    R = next(v for k, v in d.items() if '222a' in k)
    i = next(i for i, r in enumerate(R) if r[0] == 'Period')
    out = {'STARTS': col(R, 0, R[i].index('All Starts'), quarter_of), 'COMPLETIONS': col(R, 0, R[i].index('All Completions'), quarter_of)}
    a = gov_assets('government/statistics/monthly-property-transactions-completed-in-the-uk-with-value-40000-or-above')
    d = ods(C.http_get(next(x for x in a if x.endswith('.ods')), headers=PLAIN, timeout=60))
    R = d['Residential_monthly']
    i = next(i for i, r in enumerate(R) if r[0] == 'Month and year')
    out['SALES'] = col(R, 0, next(c for c, n in enumerate(R[i]) if 'seasonally' in n))
    return out


def f_fuel():
    a = gov_assets('government/statistics/weekly-road-fuel-prices')
    t = C.http_get(next(x for x in a if x.endswith('.csv') and '2018' in x and '2003' not in x), headers=PLAIN).decode('utf-8-sig')
    out = {'PETROL': {}, 'DIESEL': {}}
    for r in list(csv.reader(io.StringIO(t)))[1:]:
        m = re.match(r'(\d\d)/(\d\d)/(\d{4})', r[0] if r else '')
        if m:
            d = f'{m[3]}-{m[2]}-{m[1]}'
            out['PETROL'][d], out['DIESEL'][d] = num(r[1]), num(r[2])
    return out


def f_energy():
    """Wholesale gas (system average price) and electricity (system price), pence per kWh, daily."""
    base = OU + '/datasets/'
    out = {}
    for page, sheet, k in (('systemaveragepricesapofgas', '1.Daily SAP Gas', 'GASWHOLE'), ('systempriceofelectricity', '1.Daily SP Electricity', 'ELECWHOLE')):
        out[k] = {r[0].date().isoformat(): num(r[1]) for r in book(ons_file(base + page), sheet) if isinstance(r[0], dt.datetime) and num(r[1]) is not None}
    return out


def f_surveys():
    out = {}
    links = {}
    for back in range(0, 4):  # the panel's page carries the month in its address
        d = (C.now_utc().replace(day=1) - dt.timedelta(days=28 * back)).date()
        u = f'{BOE}/decision-maker-panel/{d.year}/{d:%B}-{d.year}'.lower()
        try:
            links = re.findall(r'href="([^"]+monthly-dmp[^"]+\.xlsx)', C.http_get(u, headers=PLAIN, tries=1).decode('utf-8', 'replace'))
        except Exception:
            links = []
        if links:
            break
    w = book(C.http_get(BOE + links[0], headers=PLAIN))
    R = list(w['CPI expectations'].iter_rows(values_only=True))
    out['DMPCPI1'], out['DMPCPI3'] = col(R, 0, 3), col(R, 0, 5)
    R = list(w['Wage growth'].iter_rows(values_only=True))
    out['DMPWAGE'], out['DMPWAGEX'] = col(R, 0, 2), col(R, 0, 5)
    out['DMPPRICE'] = col(list(w['Price growth'].iter_rows(values_only=True)), 0, 2)
    R = book(C.http_get(f'{BOE}/-/media/boe/files/inflation-attitudes-survey/long-run.xlsx', headers=PLAIN), 'LONG-RUN')
    dates, q = R[3], ''
    for r in R:
        a = str(r[0] or '').strip()
        m = re.match(r'^Q\. ?(2a|2b|2c)\b', a)
        if a.startswith('Q'):
            q = m[1] if m else ''
        if a == 'Median' and q:
            out[{'2a': 'IASEXP1', '2b': 'IASEXP2', '2c': 'IASEXP5'}[q]] = {month_of(t).isoformat(): num(v) for t, v in zip(dates[1:], r[1:]) if month_of(t) and num(v) is not None}
    return out


def f_conf():
    t = C.http_get('https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_CS,4.0/GBR.M.......?startPeriod=2000-01&format=csvfile', headers=PLAIN, timeout=90).decode('utf-8-sig')
    out = {}
    for r in csv.DictReader(io.StringIO(t)):
        if r.get('MEASURE') == 'CCICP' and num(r.get('OBS_VALUE')) is not None:
            out.setdefault((r.get('UNIT_MEASURE'), r.get('ADJUSTMENT'), r.get('TRANSFORMATION')), {})[r['TIME_PERIOD'] + '-01'] = num(r['OBS_VALUE'])
    return {'CONSCONF': max(out.values(), key=len)} if out else None


# ---- Bank of England yield curve ----
def curve_book(data):
    """Nominal spot curve rows from one of the Bank's workbooks: {date: [yields at KEEP]}"""
    w = book(data)
    n = next(s for s in w.sheetnames if re.match(r'^4\.\s+(nominal )?spot curve', s.strip().lower()))
    it = w[n].iter_rows(values_only=True)
    head, out, idx = None, {}, None
    for r in it:
        if head is None:
            if r and str(r[0] or '').strip().lower().startswith('years'):
                head = [num(v) for v in r]
                idx = [next((i for i, v in enumerate(head) if v is not None and abs(v - m) < 1e-6), None) for m in KEEP]
            continue
        if isinstance(r[0], dt.datetime):
            v = [C.clean(r[i], 3) if i is not None and i < len(r) else None for i in idx]
            if any(x is not None for x in v):
                out[r[0].date().isoformat()] = v
    return out


KEEP = [0.5, 1, 2, 3, 5, 7, 10, 15, 20, 25, 30]


def f_curve():
    p = os.path.join(C.ensure(STORE), 'curve.json')
    old = {}
    if os.path.exists(p):
        with open(p) as f:
            old = json.load(f)['data']
    base = f'{BOE}/-/media/boe/files/statistics/yield-curves/'
    nom, inf = dict(old.get('nominal') or {}), dict(old.get('inflation') or {})
    z = zipfile.ZipFile(io.BytesIO(C.http_get(base + 'latest-yield-curve-data.zip', headers=PLAIN, timeout=90)))
    fresh_n = curve_book(z.read(next(n for n in z.namelist() if 'nominal' in n.lower())))
    fresh_i = curve_book(z.read(next(n for n in z.namelist() if 'inflation' in n.lower())))
    first = dt.date.fromisoformat(min(fresh_n))
    held = max((d for d in nom if d < first.isoformat()), default=None)
    if not held or (first - dt.date.fromisoformat(held)).days > 6:
        for name, box in (('glcnominalddata.zip', nom), ('glcinflationddata.zip', inf)):
            z = zipfile.ZipFile(io.BytesIO(C.http_get(base + name, headers=PLAIN, timeout=180)))
            for n in z.namelist():
                if re.search(r'2016|present', n):
                    box.update(curve_book(z.read(n)))
    nom.update(fresh_n)
    inf.update(fresh_i)
    return {'tenors': KEEP, 'nominal': nom, 'inflation': inf}


# ---- nations and regions ----
def f_people():
    w = book(ons_file('peoplepopulationandcommunity/populationandmigration/populationestimates/datasets/populationestimatesforukenglandandwalesscotlandandnorthernireland'))
    out = {c: {} for c in BY_GSS.values()}

    def rows(sh):
        R = list(w[sh].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(R) if r[0] == 'Code')
        return R[i], [r for r in R[i + 1:] if r[0] in BY_GSS]
    head, R = rows('MYE2 - Persons')
    for r in R:
        o, ages = out[BY_GSS[r[0]]], [num(v) or 0 for v in r[4:95]]
        o['ages'] = [round(sum(ages[a:a + 5])) for a in range(0, 90, 5)] + [round(ages[90])]
        o['pop'] = num(r[3])
        o['u16'], o['wa'], o['o65'] = sum(ages[:16]), sum(ages[16:65]), sum(ages[65:])
    head, R = rows('MYE5')
    for r in R:
        o = out[BY_GSS[r[0]]]
        o['area'] = num(r[3])
        o['pops'] = {re.search(r'mid-(\d{4})', h)[1]: num(v) for h, v in zip(head, r) if h and 'Population' in str(h)}
        o['density'] = o['pop'] / o['area']
    head, R = rows('MYE6')
    for r in R:
        out[BY_GSS[r[0]]]['medage'] = {re.search(r'(\d{4})', h)[1]: num(v) for h, v in zip(head, r) if h and str(h).startswith('Mid-')}
    head, R = rows('MYE3')
    for r in R:
        d = dict(zip([str(h) for h in head], r))
        o = out[BY_GSS[r[0]]]
        o.update(births=num(d['Births']), deaths=num(d['Deaths']), internal=num(d.get('Internal Migration Net')), intl=num(d['International Migration Net']))
    out['asof'] = max(out['UK']['pops'])
    # the same estimates by five-year age band for every year, from Nomis
    for r in nomis('NM_2002_1', geography='2092957697,TYPE480', gender=0, c_age='1,3...18,210,201,209,200', measures=20100, date=f"2001-{out['asof']}", select='date_name,geography_code,c_age,obs_value'):
        c = BY_GSS.get(r['GEOGRAPHY_CODE'])
        if c and num(r['OBS_VALUE']) is not None:
            out[c].setdefault('byage', {}).setdefault(r['DATE_NAME'], {})[r['C_AGE']] = num(r['OBS_VALUE'])
    for c in BY_GSS.values():
        o = out[c]
        o['agey'] = {}
        for y, a in o.pop('byage').items():
            bands = [a[str(k)] for k in [1] + list(range(3, 19)) + [210]]  # 0-4 to 80-84, then 85 and over
            if abs(sum(bands) - a['200']) > 5:
                raise ValueError(f'{c} {y}: age bands add to {sum(bands)}, total is {a["200"]}')
            o['agey'][y] = {'pop': a['200'], 'u16': a['201'], 'o65': a['209'], 'bands': [round(b) for b in bands]}
        if abs(o['agey'][out['asof']]['pop'] - o['pop']) > 1:
            raise ValueError(f'{c}: Nomis and the ONS table give different populations')
    return out


def f_flows():
    """Births, deaths and migration by year, from the detailed mid-year estimates. The file gives the UK and its nations;
    the English regions are the sum of their local authorities, so moves inside a region cancel out."""
    page = 'peoplepopulationandcommunity/populationandmigration/populationestimates/datasets/populationestimatesforukenglandandwalesscotlandandnorthernireland'
    b = C.http_get(f'{ONS}/{page}', headers=PLAIN, timeout=60).decode('utf-8', 'replace')
    u = re.findall(r'href="(/file\?uri=[^"]+myebtables[^"]+\.xlsx)"', b)
    w = book(C.http_get(ONS + html.unescape(u[0]) if u else f'{ONS}/file?uri=/{page}/mid2011tomid2025/myebtablesuk20112025.xlsx', headers=PLAIN, timeout=240))
    R = list(w['MYEB5'].iter_rows(values_only=True))
    i = next(i for i, r in enumerate(R) if r[0] == 'Code')
    out = {}
    for r in R[i + 1:]:
        if r[0] in BY_GSS:
            o = out.setdefault(BY_GSS[r[0]], {})
            for h, v in zip(R[i], r):
                m = re.match(r'^(births|deaths|internal_net|international_in|international_out|international_net|population)_(\d{4})$', str(h or ''))
                if m and num(v) is not None:
                    o.setdefault(m[1], {})[m[2]] = num(v)
    region = {}
    for k, (gss, _, c, _) in enumerate(NATIONS[:9]):
        for r in nomis('NM_2002_1', geography=f'{2013265921 + k}TYPE424', date='latest', gender=0, c_age=200, measures=20100, select='geography_code'):
            region[r['GEOGRAPHY_CODE']] = c
    R = list(w['MYEB3'].iter_rows(values_only=True))
    i = next(i for i, r in enumerate(R) if str(r[0]).lower().startswith('ladcode'))
    seen = set()
    for r in R[i + 1:]:
        c = region.get(r[0])
        if not c:
            continue
        seen.add(r[0])
        for h, v in zip(R[i], r):
            m = re.match(r'^(births|deaths|internal_net|international_in|international_out|international_net|population)_(\d{4})$', str(h or ''))
            if m and num(v) is not None:
                b = out.setdefault(c, {}).setdefault(m[1], {})
                b[m[2]] = b.get(m[2], 0) + num(v)
    eng = sum(out[x[2]]['population'][max(out['UK']['population'])] for x in NATIONS)
    if abs(eng - out['UK']['population'][max(out['UK']['population'])]) > 1:
        raise ValueError(f'the regions add up to {eng:.0f}, not the UK total ({len(seen)} authorities)')
    return out


def f_migration():
    R = {}
    w = book(ons_file('peoplepopulationandcommunity/populationandmigration/internationalmigration/datasets/longterminternationalmigrationrevisiontriangles'))
    for k in ('in', 'out', 'net'):
        rows = list(w[f'Estimate_{k}_total'].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(rows) if r[0] == 'Publication Date')
        R[k] = {}
        for c, h in enumerate(rows[i]):
            m = re.match(r'^YE ([A-Z][a-z]{2}) (\d\d)\b', str(h or ''))
            vals = [num(r[c]) for r in rows[i + 1:] if len(r) > c and num(r[c]) is not None]
            if m and vals:
                R[k][f'20{m[2]}-{MON[m[1].upper()]:02d}-01'] = vals[-1]  # the newest estimate of each year
    return R


def f_life():
    R = book(ons_file('peoplepopulationandcommunity/healthandsocialcare/healthandlifeexpectancies/datasets/lifeexpectancyforlocalareasofgreatbritain'), '1')
    out = {}
    names = {x[3].lower(): x[2] for x in NATIONS}
    for r in R[6:]:
        c = names.get(str(r[4] or '').lower())
        if c and r[2] in ('Region', 'Country') and str(r[7]) == '1' and num(r[9]) is not None:
            out.setdefault(c, {}).setdefault('m' if r[5] == 'Male' else 'f', {})[r[0]] = round(num(r[9]), 2)
    return out


def itl_table(data, sheet, first=3):
    R = book(data, sheet)
    i = next(i for i, r in enumerate(R) if r[0] == 'ITL')
    return {BY_ITL[r[1]]: {str(h)[:4]: num(v) for h, v in zip(R[i][first:], r[first:]) if h and num(v) is not None} for r in R[i + 1:] if r[1] in BY_ITL and r[0] in ('ITL1', 'UK')}


def f_regmoney():
    g = ons_file('economy/grossdomesticproductgdp/datasets/regionalgrossdomesticproductallnutslevelregions')
    h = ons_file('economy/regionalaccounts/grossdisposablehouseholdincome/datasets/regionalgrossdisposablehouseholdincomegdhi')
    return {'gdp': itl_table(g, 'Table 5'), 'gdphead': itl_table(g, 'Table 7'), 'gdhihead': itl_table(h, 'Table 3')}


def f_poverty():
    pages = json.loads(C.http_get('https://www.gov.uk/api/content/government/collections/households-below-average-income-hbai--2', headers=PLAIN))['links']['documents']
    page = next(x['base_path'] for x in pages if 'for financial years ending' in x['title'].lower() and x['title'].lower().startswith('households below'))
    z = zipfile.ZipFile(io.BytesIO(C.http_get(next(a for a in gov_assets(page.strip('/')) if a.endswith('.zip')), headers=PLAIN, timeout=120)))
    d = ods(z.read(next(n for n in z.namelist() if 'population-hbai-timeseries' in n)))
    R = next(v for v in d.values() if 'relative low income, by region' in ' '.join(r[0] for r in v[:3]) and 'Percentage' in v[0][0])
    head = next(r for r in R if len(r) > 5 and re.match(r'^\d\d/\d\d-\d\d/\d\d$', r[1]))
    names = {x[3].lower(): x[2] for x in NATIONS} | {'east': 'EE', 'all individuals (per cent)': 'UK'}
    out, box = {}, None
    for r in R:
        if r[0].startswith('Before housing'):
            box = out.setdefault('bhc', {})
        elif r[0].startswith('After housing'):
            box = out.setdefault('ahc', {})
        elif box is not None and r[0].lower() in names:
            box[names[r[0].lower()]] = {h: round(num(v), 2) for h, v in zip(head[1:], r[1:]) if num(v) is not None}
    return out


def f_nomis():
    out = {}
    for var, k in ((18, 'activity'), (45, 'employment'), (1902, 'degree')):
        rows = nomis('NM_17_5', geography='TYPE480,2092957697', variable=var, measures=20599, date='latestMINUS16-latest' if k == 'degree' else 'latestMINUS100-latest',
                     select='date,date_name,geography_name,geography_code,obs_value')
        for r in rows:
            c = BY_GSS.get(r['GEOGRAPHY_CODE'])
            if c and num(r['OBS_VALUE']) is not None:
                out.setdefault(k, {}).setdefault(c, {})[r['DATE']] = num(r['OBS_VALUE'])
    # NM_30_1 counts people where they live; NM_99_1 counts them where they work
    for r in nomis('NM_30_1', geography='TYPE480,2092957697', date='latestMINUS30-latest', sex=8, item=2, pay=7, measures=20100, select='date_name,geography_code,obs_value'):
        c = BY_GSS.get(r['GEOGRAPHY_CODE'])
        if c and num(r['OBS_VALUE']) is not None:
            out.setdefault('pay', {}).setdefault(c, {})[r['DATE_NAME'][:4]] = num(r['OBS_VALUE'])
    return out


def f_regfin():
    out, spend = {}, {}
    base = 'economy/governmentpublicsectorandtaxes/publicsectorfinance/datasets/'
    names = {x[3].lower(): x[2] for x in NATIONS} | {'united kingdom': 'UK'}

    def sheets(data):
        w = book(data)
        for s in w.sheetnames:
            c = names.get(s.strip().lower())
            if c:
                yield c, list(w[s].iter_rows(values_only=True))

    def year_row(R):
        i = next(i for i, r in enumerate(R) if re.match(r'^\d{4} to \d{4}', str(r[1] or '')))
        return i, [str(h)[-4:] for h in R[i][1:] if h]
    for c, R in sheets(ons_file(base + 'countryandregionalpublicsectorfinancesnetfiscalbalancetables')):
        i, ys = year_row(R)
        r = next(r for r in R if str(r[0] or '').startswith('Net Fiscal Balance (incl. North Sea oil & gas revenue - geographic') or re.match(r'Net Fiscal Balance \(incl.*geograph', str(r[0] or '')))
        out.setdefault(c, {})['nfb'] = {y: num(v) for y, v in zip(ys, r[1:]) if num(v) is not None}
    for c, R in sheets(ons_file(base + 'countryandregionalpublicsectorfinancesrevenuetables')):
        i, ys = year_row(R)
        tot = [r for r in R if re.match(r'^Total current receipts.*geograph', str(r[0] or ''), re.I)] or [r for r in R if re.match(r'^Total current receipts', str(r[0] or ''), re.I)]
        out[c]['receipts'] = {y: num(v) for y, v in zip(ys, tot[0][1:]) if num(v) is not None}
        tax = {}
        for k, pat in (('Income tax', r'^Income tax'), ('National insurance', r'^(Compulsory )?(social|national insurance) contributions'), ('VAT', r'^Value added tax'), ('Corporation tax', r'^Corporation tax'), ('Council tax', r'^Council tax')):
            r = next((r for r in R[i:] if re.match(pat, str(r[0] or ''), re.I)), None)
            if r:
                tax[k] = {y: num(v) for y, v in zip(ys, r[1:]) if num(v) is not None}
        out[c]['tax'], out[c]['year'] = tax, ys[-1]
    for c, R in sheets(ons_file(base + 'countryandregionalpublicsectorfinancesexpendituretables')):
        i, ys = year_row(R)
        sp = {}
        for r in R[i + 1:]:
            a = str(r[0] or '')
            m = re.match(r'^(\d+)\. (?!of which)(.+)$', a)
            if m:
                sp[re.sub(r'\s*[\[(].*$', '', m[2])] = {y: num(v) for y, v in zip(ys, r[1:]) if num(v) is not None}
            if a.startswith('Total managed expenditure'):
                out[c]['spend'] = {y: num(v) for y, v in zip(ys, r[1:]) if num(v) is not None}
                break
        out[c]['spendby'] = sp
    return out


def f_regjobs():
    import xlrd
    w = xlrd.open_workbook(file_contents=ons_file(EM + '/datasets/workforcejobsbyregionandindustryjobs05'))
    names = {x[3].lower(): x[2] for x in NATIONS} | {'east': 'EE', 'united kingdom': 'UK', 'uk': 'UK'}
    out = {}
    for s in w.sheets():
        c = names.get(re.sub(r'^\d+\.?\s*', '', s.name).strip().lower())
        if not c:
            continue
        head = next(s.row_values(i) for i in range(12) if any('Manufacturing' in str(v) for v in s.row_values(i)))
        rows = [s.row_values(i) for i in range(s.nrows) if re.match(r'^[A-Z][a-z]{2} \d\d', str(s.cell_value(i, 0)))]
        keys = list(SECTIONS)[:19]
        cols = [i for i, v in enumerate(head) if v and i > 1][:19]
        # this workbook merges nothing: one column per industry section, A to S, in order
        lab = lambda r: re.sub(r'\s*\(.*', '', str(r[0])).strip()  # noqa: E731
        out[c] = {'asof': lab(rows[-1]), 'jobs': {}}
        for r in rows:
            if lab(r)[:3] == out[c]['asof'][:3]:  # the latest quarter and the same quarter of every earlier year
                yy = int(lab(r)[-2:])
                out[c]['jobs'][str(1900 + yy if yy > 80 else 2000 + yy)] = {k: num(r[i]) for k, i in zip(keys, cols)}
    return out


# ---- industries ----
def f_gva():
    w = book(ons_file('economy/grossdomesticproductgdp/datasets/ukgdpolowlevelaggregates'))
    out = {}
    for sh, k in (('4', 'weight'), ('2b', 'index')):
        R = list(w[sh].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(R) if str(r[0] or '').startswith('Time period'))
        cols = {}
        for c, h in enumerate(R[i]):
            m = re.match(r'^([A-T])\s+\w', str(h or '').strip())
            if m and m[1] not in cols:
                cols[m[1]] = c
            elif str(h or '').strip().startswith('Total GVA'):
                cols['TOTAL'] = c
        box = out[k] = {s: {} for s in cols}
        for r in R[i + 2:]:
            t = str(r[0] or '').strip()
            d = quarter_of(t).isoformat() if quarter_of(t) else t[:4] if re.match(r'^\d{4}$', t) else None
            if d and (k == 'weight') == (len(d) == 4) or (d and k == 'index'):
                for s, c in cols.items():
                    if num(r[c]) is not None:
                        box[s][d] = num(r[c])
    # the file repeats the last measured weights for the newest years; keep only the measured ones
    W = out['weight']
    while True:
        y = max(max(s) for s in W.values())
        if all(s.get(y) == s.get(str(int(y) - 1)) for s in W.values() if s.get(y) is not None):
            for s in W.values():
                s.pop(y, None)
        else:
            break
    if len(out['weight']) < 19:
        raise ValueError(f'only {len(out["weight"])} sections')
    return out


# ---- trade by country ----
def f_debt():
    """Debt of households, companies and government, % of GDP, from the Bank for International Settlements.

    Government debt is at face value (N): at market value (M) it appears to drop by a third in 2022, when gilt prices fell.
    The BIS has the other two at M only."""
    sector = {'H': 'DEBTHH', 'N': 'DEBTCO', 'G': 'DEBTGOV'}
    try:
        t = C.http_get('https://stats.bis.org/api/v1/data/WS_TC/Q.GB.H+N+G.A.M+N.770.A/all?format=csv&startPeriod=1990', headers=PLAIN, timeout=60).decode('utf-8-sig')
        got = [(r['TC_BORROWERS'], r['VALUATION'], r['TIME_PERIOD'], num(r['OBS_VALUE'])) for r in csv.DictReader(io.StringIO(t))]
    except Exception:  # the data service has been down for hours at a time; the bulk file is on another server
        got = [(c['TC_BORROWERS'], c['VALUATION'], q, v) for c, ser in C.bis_bulk('WS_TC', FREQ='Q', BORROWERS_CTY='GB', TC_BORROWERS=list(sector), TC_LENDERS='A', VALUATION=('M', 'N'), UNIT_TYPE='770', TC_ADJUST='A')
               for q, v in ser.items() if q >= '1990']
    out = {}
    for b, kind, t, v in got:
        if v is not None and kind == ('N' if b == 'G' else 'M'):
            y, q = t.split('-Q')
            out.setdefault(sector[b], {})[f'{y}-{int(q) * 3 - 2:02d}-01'] = v
    if len(out) != 3:
        raise ValueError(f'expected three sectors, found {list(out)}')
    return out


def f_trade():
    w = book(ons_file(BP + '/datasets/uktradeallcountriesseasonallyadjusted'))
    out = {'names': {}, 'annual': {}, 'monthly': {}}
    for sh, k, side in (('1. Annual Exports', 'annual', 'x'), ('2. Annual Imports', 'annual', 'm'), ('5. Monthly Exports', 'monthly', 'x'), ('6. Monthly Imports', 'monthly', 'm')):
        R = list(w[sh].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(R) if r[0] == 'Country Code')
        for r in R[i + 1:]:
            if not r[0]:
                continue
            out['names'][r[0]] = re.sub(r'\s*\[.*', '', str(r[1])).strip()
            v = {}
            for h, x in zip(R[i][2:], r[2:]):
                t = str(h) if k == 'annual' else month_of(h) and month_of(h).isoformat()
                if t and num(x) is not None:
                    v[t] = num(x)
            v = dict(sorted(v.items())[-24:])  # two years of months, 24 years of totals: enough for the page
            out[k].setdefault(r[0], {})[side] = v
    return out


# ---- budget: spending by function, forecasts ----
def f_pesa():
    y = C.now_utc().year
    for yy in (y, y - 1):
        try:
            a = gov_assets(f'government/statistics/public-expenditure-statistical-analyses-{yy}')
            u = next(x for x in a if re.search(r'Chapter_4', x))
            break
        except Exception:
            continue
    R = book(C.http_get(u, headers=PLAIN), '4_2')
    i = next(i for i, r in enumerate(R) if re.match(r'^\d{4}-\d\d$', str(r[1] or '')))
    ys = [(c, str(h)) for c, h in enumerate(R[i]) if re.match(r'^\d{4}-\d\d$', str(h or ''))]
    out = {'years': [y for _, y in ys], 'rows': {}}
    for r in R[i + 1:]:
        n = re.sub(r'\s*\(.*$', '', re.sub(r'^\d+\.\s*', '', str(r[0] or '').strip()))
        if n and num(r[1]) is not None and n not in out['rows']:
            out['rows'][n] = [num(r[c]) for c, _ in ys]
        if n.startswith('Total Managed'):
            break
    return out


def f_obr():
    t = C.http_get('https://obr.uk/data/', headers=PLAIN, timeout=60).decode('utf-8', 'replace')
    u = html.unescape(re.search(r'href="(https://obr\.uk/download/historical-official-forecasts-database[^"]*)"', t)[1])
    w = book(C.http_get(u, headers=PLAIN, timeout=90))
    out = {}
    for sh, k in (('£PSNB', 'psnb'), ('£PSCR', 'receipts'), ('£TME', 'spend')):
        R = list(w[sh].iter_rows(values_only=True))
        i = next(i for i, r in enumerate(R) if re.match(r'^\d{4}-\d\d$', str(r[1] or '')))
        out[k] = {}
        for r in R[i + 1:]:
            d = month_of(r[0])
            if d and d.year >= 2010:
                out[k][d.isoformat()] = {str(h): round(num(v), 2) for h, v in zip(R[i][1:], r[1:]) if h and num(v) is not None}
    return out


def f_mpr():
    want = {'CPI inflation', 'GDP growth', 'Unemployment rate', 'Bank Rate'}
    now = C.now_utc()
    for back in range(0, 5):
        d = (now.replace(day=1) - dt.timedelta(days=28 * back)).date()
        try:
            data = C.http_get(f'{BOE}/-/media/boe/files/monetary-policy-report/{d.year}/{d:%B}/mpr-{d:%B}-{d.year}-charts-slides-and-data.zip'.lower(), headers=PLAIN, timeout=180, tries=1)
            z = zipfile.ZipFile(io.BytesIO(data))
            break
        except Exception:
            z = None
    n = next(n for n in z.namelist() if 'databank csv' in n.lower())
    out = {}
    for r in list(csv.reader(io.StringIO(z.read(n).decode('utf-8-sig', 'replace'))))[1:]:
        if len(r) > 4 and r[2] in want and num(r[4]) is not None and quarter_of(r[1]):
            m = month_of(r[0])
            if m and m.year >= 2019:
                out.setdefault(m.isoformat(), {}).setdefault(r[2], []).append([quarter_of(r[1]).isoformat(), num(r[4])])
    return out


# ---- build ----
def build(offline=False, only=None):
    FAILED.clear()
    go = lambda k: not offline and (not only or k in only)  # noqa: E731

    def P(name, fn, days=0):
        if go(name):
            return part(name, fn, days)
        p = os.path.join(STORE, name + '.json')
        if os.path.exists(p):
            with open(p, encoding='utf-8') as f:
                return json.load(f)['data']
        return None
    got = all_series(not go('series'))
    jobs = {'hpi': (f_hpi, 0.8), 'rti': (f_rti, 0.8), 'cars': (f_cars, 0.8), 'build': (f_build, 0.8), 'housing': (f_housing, 0.8), 'fuel': (f_fuel, 0.8), 'energy': (f_energy, 0.8),
            'surveys': (f_surveys, 0.8), 'conf': (f_conf, 0.8), 'curve': (f_curve, 0), 'people': (f_people, 7), 'flows': (f_flows, 30), 'migration': (f_migration, 7),
            'life': (f_life, 30), 'regmoney': (f_regmoney, 7), 'poverty': (f_poverty, 14), 'nomis': (f_nomis, 3), 'regfin': (f_regfin, 7), 'regjobs': (f_regjobs, 7),
            'gva': (f_gva, 3), 'debt': (f_debt, 3), 'trade': (f_trade, 0.8), 'pesa': (f_pesa, 7), 'obr': (f_obr, 3), 'mpr': (f_mpr, 3)}
    with cf.ThreadPoolExecutor(4) as ex:
        D = dict(zip(jobs, ex.map(lambda k: P(k, *jobs[k]), jobs)))
    for k in ('rti', 'cars', 'build', 'housing', 'fuel', 'energy', 'surveys', 'conf', 'debt'):
        for sid, v in (D[k] or {}).items():
            if sid.isupper():
                got[sid] = {dt.date.fromisoformat(a): b for a, b in v.items() if b is not None}
    cur = D['curve'] or {}
    for box, pre in ((cur.get('nominal'), 'SPOT'), (cur.get('inflation'), 'BE')):
        for m in ((2, 5, 10, 30) if pre == 'SPOT' else (5, 10)):
            if box:
                i = KEEP.index(m)
                got[f'{pre}{m}'] = {dt.date.fromisoformat(d): v[i] for d, v in box.items() if v[i] is not None}

    # every series goes through the archive, so a failed download leaves the last values in place
    ids = list(ONS_SERIES) + ['TAX_' + i.upper() for _, x in TAXES for i in x] + ['SITC_' + i.upper() for _, x, m in SITC for i in (x, m)]
    ids += ['SVC_' + i.upper() for _, x, m in SERVICES for i in (x, m)]
    ids += [k for g in BOE_SERIES.values() for k in g] + ['FTSE100', 'FTSE250'] + [k for k in got]
    S = {k: C.merge_series('UK_' + k, got[k]) if k in got else C.read_series('UK_' + k) for k in dict.fromkeys(ids)}
    for k in ('FTSE100', 'FTSE250'):  # the archive still holds the odd bars of earlier downloads, and merging brings them back
        S[k] = london_days(S[k], S['GBPUSD'])
        C.write_series('UK_' + k, S[k])

    site = {k: s for k, s in S.items() if s and not k.startswith(('TAX_', 'SITC_', 'SVC_'))}
    recent = lambda s: {d: v for d, v in s.items() if d.year >= 2000}  # noqa: E731
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'series': {k: iso(recent(s)) for k, s in site.items()}}
    if D['hpi']:
        out['hpi'] = {k: {c: sorted([d, v] for d, v in s.items()) for c, s in D['hpi'][k].items()} for k in ('index', 'price', 'change') if k in D['hpi']}
    if D['rti']:
        out['payind'] = {c: sorted([d, v] for d, v in s.items()) for c, s in D['rti']['industry'].items()}
    if D['migration']:
        out['migration'] = {k: sorted([d, v] for d, v in s.items()) for k, s in D['migration'].items()}
    out['sections'] = SECTIONS
    out['services'] = [{'name': n, 'x': iso(recent(S['SVC_' + x.upper()])), 'm': iso(recent(S['SVC_' + m.upper()]))} for n, x, m in SERVICES]
    out['gva'] = D['gva'] and {'weight': D['gva']['weight'], 'index': {c: {d: v for d, v in s.items() if len(d) > 4 and d >= '2005'} for c, s in D['gva']['index'].items()}}
    C.write_json('uk.json', out)

    pay = {c: s for c, s in ((D['rti'] or {}).get('regions') or {}).items()}
    C.write_json('uk_regions.json', {'generated': out['generated'], 'names': {'UK': 'United Kingdom'} | {c: n for _, _, c, n in NATIONS}, 'people': D['people'], 'flows': D['flows'], 'life': D['life'],
                                     'money': D['regmoney'], 'poverty': D['poverty'], 'nomis': D['nomis'], 'finance': D['regfin'], 'jobs': D['regjobs'],
                                     'payroll': {c: sorted([d, v] for d, v in s.items() if d >= '2016') for c, s in pay.items()},
                                     'house': {c: s[-1][1] for c, s in (out.get('hpi') or {}).get('price', {}).items()},
                                     'housey': {c: s[-1][1] for c, s in (out.get('hpi') or {}).get('change', {}).items()},
                                     'houseat': ((out.get('hpi') or {}).get('price', {}).get('UK') or [[None]])[-1][0], 'sections': SECTIONS})
    # receipts by tax for each April to March year that has all twelve months
    fy = lambda d: d.year if d.month >= 4 else d.year - 1  # noqa: E731

    def years(s):
        b = {}
        for d, v in s.items():
            b.setdefault(fy(d), []).append(v)
        return {f'{y}-{(y + 1) % 100:02d}': round(sum(v) / 1000, 2) for y, v in b.items() if len(v) == 12 and y >= 2003}
    tot, rec = years(S['RECEIPTS']), {}
    for name, codes in TAXES:
        parts = [years(S['TAX_' + c.upper()]) for c in codes]
        rec[name] = {y: round(sum(p[y] for p in parts), 2) for y in tot if all(y in p for p in parts)}
    rec['Everything else'] = {y: round(tot[y] - sum(r[y] for r in rec.values()), 2) for y in tot if all(y in r for r in rec.values())}
    act = {k: years(S[i]) for k, i in (('psnb', 'PSNB'), ('receipts', 'RECEIPTS'), ('spend', 'TME'), ('interest', 'DEBTINT'))}
    act['psnb'] = {y: -v for y, v in act['psnb'].items()}  # J5II counts borrowing as a negative
    C.write_json('uk_public.json', {'generated': out['generated'], 'receipts': rec, 'total': tot, 'spend': D['pesa'], 'actual': act, 'forecasts': D['obr']})

    t = D['trade']
    if t:
        mall = sorted(t['monthly']['W1']['x'])
        ma, mb = mall[-12:], mall[-24:-12]
        ya = sorted(t['annual']['W1']['x'])[-12:]
        tw = {c: [sum(v['x'].get(m, 0) for m in ma), sum(v.get('m', {}).get(m, 0) for m in ma)] for c, v in t['monthly'].items() if 'x' in v}
        blocs = {c for c, n in t['names'].items() if re.match(r'^(Total|Whole|World|European|EU |Euro|Extra|Non)', n) or re.search(r'\d', c)}
        prev = {c: [sum(v['x'].get(m, 0) for m in mb), sum(v.get('m', {}).get(m, 0) for m in mb)] for c, v in t['monthly'].items() if 'x' in v}
        best = lambda size: sorted((c for c in tw if c not in blocs and c != 'W1'), key=lambda c: -size(c))[:25]  # noqa: E731
        top = best(lambda c: sum(tw[c]))
        ann = lambda c, y: sum(t['annual'].get(c, {}).get(k, {}).get(y, 0) for k in 'xm')  # noqa: E731
        top += sorted({c for y in ya for c in best(lambda c: ann(c, y))} - set(top))
        C.write_json('uk_trade.json', {'generated': out['generated'], 'to': ma[-1], 'from': ma[0], 'names': {c: t['names'][c] for c in top + sorted(blocs)},
                                       'year12': {c: [round(x) for x in tw[c]] for c in top + sorted(blocs) if c in tw}, 'top': top,
                                       'prev12': {c: [round(x) for x in prev[c]] for c in top + sorted(blocs) if c in prev},
                                       'annual': {c: {y: [round(t['annual'][c]['x'].get(y, 0)), round(t['annual'][c].get('m', {}).get(y, 0))] for y in ya} for c in top + sorted(blocs) if c in t['annual']},
                                       'products': [{'name': n, 'x': iso(recent(S['SITC_' + x.upper()])), 'm': iso(recent(S['SITC_' + m.upper()]))} for n, x, m in SITC]})
    if cur:
        dates = sorted(cur['nominal'])
        C.write_json('uk_curve.json', {'generated': out['generated'], 'tenors': KEEP, 'dates': dates, 'nominal': [cur['nominal'][d] for d in dates]})
    if D['mpr']:
        C.write_json('uk_mpr.json', {'generated': out['generated'], 'reports': D['mpr']})
    C.log('UK', 'files', 'ok' if not FAILED else 'partial', f'{len(site)} series' + (f'; failed: {", ".join(FAILED)}' if FAILED else ''))
    return out


if __name__ == '__main__':
    build(only=set(sys.argv[1].split(',')) if len(sys.argv) > 1 else None)
