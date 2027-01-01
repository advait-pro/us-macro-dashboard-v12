#!/usr/bin/env python3
"""
US Macro Dashboard v12: the full data update (run once each weekday evening by GitHub Actions).

Downloads, archives in ./archive and writes the files the page reads in ./site/data:

  macro.json     FRED series (inflation, labor, housing, GDP, rates, credit, liquidity, debt, balance of payments)
  fiscal.json    Treasury: monthly receipts / outlays / deficit, Debt to the Penny, daily cash balance (TGA)
  futures-<m>.json  daily settlement curves for WTI, Brent and Henry Hub gas, one curve per trading day
  states.json    state budget balance and debt as % of state GDP, own taxes as % of general revenue
  trade.json     goods trade with the top 20 partners and by product (HS chapter)
  energy.json    US energy flows: production and imports by fuel, use by sector (EIA Monthly Energy Review)
  status.json    when each source last updated, for the Data sources panel

Keys (GitHub: Settings > Secrets and variables > Actions):
  FRED_API_KEY    required for FRED
  CENSUS_API_KEY  trade by partner and product
  EIA_API_KEY     energy flows and the 10-year history of front-month futures

Usage:
  python scripts/fetch_data.py               everything
  python scripts/fetch_data.py --only fred,states   just some sections
  python scripts/fetch_data.py --offline     rebuild site/data from the archive without downloading
  python scripts/fetch_data.py --backfill-curves   also pull ~2 years of daily closes per live futures contract
"""
import argparse
import csv
import datetime as dt
import functools
import gzip
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.parse
import zipfile
import zoneinfo

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
import sep as SEP  # noqa: E402
import demo as DEMO  # noqa: E402
import banking as BANK  # noqa: E402
import households as HH  # noqa: E402
import gdpind as GDPIND  # noqa: E402
import sectormix as SECMIX  # noqa: E402
import oilgas as OG  # noqa: E402
from common import log, http_get, get_json, clean  # noqa: E402

TODAY = dt.date.today()
EXPORT_START = dt.date(TODAY.year - 11, 1, 1)  # 10 years on screen, plus a year so YoY rates start on time

FRED_API_KEY = os.environ.get('FRED_API_KEY', '').strip()
CENSUS_API_KEY = os.environ.get('CENSUS_API_KEY', '').strip()
EIA_API_KEY = os.environ.get('EIA_API_KEY', '').strip()

# ---------------------------------------------------------------------------
# FRED catalogue: id -> (title, units shown, source agency)
# ---------------------------------------------------------------------------
FRED = {
    # Inflation
    'CPIAUCSL': ('CPI, all items', 'index', 'BLS'),
    'CPILFESL': ('Core CPI', 'index', 'BLS'),
    'PCEPI': ('PCE price index', 'index', 'BEA'),
    'PCEPILFE': ('Core PCE price index', 'index', 'BEA'),
    # Labor
    'UNRATE': ('Unemployment rate', '%', 'BLS'),
    'PAYEMS': ('Nonfarm payrolls', 'thousands', 'BLS'),
    'ICSA': ('Initial jobless claims', 'claims', 'DOL'),
    'JTSJOL': ('Job openings (JOLTS)', 'thousands', 'BLS'),
    'CES0500000003': ('Average hourly earnings', '$', 'BLS'),
    'ECIWAG': ('Employment cost index, wages and salaries', 'index', 'BLS'),
    'FRBATLWGT3MMAUMHWGO': ('Atlanta Fed wage growth tracker', '%', 'Federal Reserve Bank of Atlanta'),
    'OPHNFB': ('Nonfarm business labor productivity', 'index', 'BLS'),
    'PRS85006092': ('Nonfarm business productivity growth', '% annualized', 'BLS'),
    'ULCNFB': ('Nonfarm business unit labor costs', 'index', 'BLS'),
    # Housing and consumer
    'EXHOSLUSM495S': ('Existing home sales', 'units, SAAR', 'NAR'),
    'HSN1F': ('New home sales', 'thousands, SAAR', 'Census'),
    'MSPNHSUS': ('Median new home price', '$', 'Census'),
    'TOTALSA': ('Light vehicle sales', 'millions, SAAR', 'BEA'),
    'PSAVERT': ('Personal saving rate', '%', 'BEA'),
    'DRCCLACBS': ('Credit card delinquency rate', '%', 'Federal Reserve'),
    'RSAFS': ('Retail sales', '$ millions', 'Census'),
    'UMCSENT': ('Consumer sentiment (Michigan)', 'index', 'University of Michigan'),
    # Output
    'A191RL1Q225SBEA': ('Real GDP growth', '% SAAR', 'BEA'),
    'GDP': ('Nominal GDP', '$ billions, SAAR', 'BEA'),
    'INDPRO': ('Industrial production', 'index', 'Federal Reserve'),
    # Energy spot
    'DCOILWTICO': ('WTI crude, Cushing spot', '$/bbl', 'EIA'),
    'DCOILBRENTEU': ('Brent crude, Europe spot', '$/bbl', 'EIA'),
    'DHHNGSP': ('Henry Hub natural gas spot', '$/MMBtu', 'EIA'),
    'GASREGW': ('Regular gasoline, retail', '$/gal', 'EIA'),
    # Policy rate and Treasury curve
    'DFEDTARU': ('Fed funds target, upper', '%', 'Federal Reserve'),
    'DFEDTARL': ('Fed funds target, lower', '%', 'Federal Reserve'),
    'SOFR': ('SOFR', '%', 'New York Fed'),
    'DGS1MO': ('Treasury 1-month', '%', 'Treasury'),
    'DGS3MO': ('Treasury 3-month', '%', 'Treasury'),
    'DGS6MO': ('Treasury 6-month', '%', 'Treasury'),
    'DGS1': ('Treasury 1-year', '%', 'Treasury'),
    'DGS2': ('Treasury 2-year', '%', 'Treasury'),
    'DGS3': ('Treasury 3-year', '%', 'Treasury'),
    'DGS5': ('Treasury 5-year', '%', 'Treasury'),
    'DGS7': ('Treasury 7-year', '%', 'Treasury'),
    'DGS10': ('Treasury 10-year', '%', 'Treasury'),
    'DGS20': ('Treasury 20-year', '%', 'Treasury'),
    'DGS30': ('Treasury 30-year', '%', 'Treasury'),
    'MORTGAGE30US': ('30-year mortgage rate', '%', 'Freddie Mac'),
    'DFII10': ('10-year real yield (TIPS)', '%', 'Treasury'),
    'T10YIE': ('10-year breakeven inflation', '%', 'Federal Reserve Bank of St. Louis'),
    # Credit
    'BAMLH0A0HYM2': ('High-yield OAS', '%', 'ICE BofA'),
    'BAMLC0A0CM': ('Investment-grade OAS', '%', 'ICE BofA'),
    'BAMLC0A1CAAA': ('AAA OAS', '%', 'ICE BofA'),
    'BAMLC0A4CBBB': ('BBB OAS', '%', 'ICE BofA'),
    # Liquidity and conditions
    'WALCL': ('Fed balance sheet, total assets', '$ millions', 'Federal Reserve'),
    'WTREGEN': ('Treasury General Account (weekly)', '$ millions', 'Federal Reserve'),
    'RRPONTSYD': ('Overnight reverse repo', '$ billions', 'New York Fed'),
    'WRESBAL': ('Bank reserves at the Fed', '$ millions', 'Federal Reserve'),
    'M2SL': ('M2 money supply', '$ billions', 'Federal Reserve'),
    'NFCI': ('Chicago Fed financial conditions', 'index', 'Chicago Fed'),
    'DTWEXBGS': ('Trade-weighted dollar (broad)', 'index', 'Federal Reserve'),
    'SP500': ('S&P 500 index', 'index', 'S&P Dow Jones Indices'),
    # Under-the-radar signals used by the story
    'SAHMREALTIME': ('Sahm rule recession indicator (real time)', 'pct pts', 'Federal Reserve Bank of St. Louis'),
    'TEMPHELPS': ('Temporary help services employment', 'thousands', 'BLS'),
    'THREEFYTP10': ('10-year Treasury term premium (Kim-Wright)', '%', 'Federal Reserve Board'),
    'DRTSCILM': ('Banks tightening standards on C&I loans to large and middle-market firms', 'net %', 'Federal Reserve Senior Loan Officer Survey'),
    # Debt and valuation
    'CMDEBT': ('Household debt', '$ millions', 'Federal Reserve Z.1'),
    'BCNSDODNS': ('Nonfinancial corporate debt', '$ millions', 'Federal Reserve Z.1'),
    'FGSDODNS': ('Federal government debt securities', '$ millions', 'Federal Reserve Z.1'),
    'NCBEILQ027S': ('Market value of corporate equities', '$ millions', 'Federal Reserve Z.1'),
    'GFDEBTN': ('Federal debt, total public', '$ millions', 'Treasury'),
    'GFDEGDQ188S': ('Federal debt to GDP', '%', 'OMB / Federal Reserve Bank of St. Louis'),
    'A091RC1Q027SBEA': ('Federal interest payments, annual rate', '$ billions', 'BEA'),
    'FYFSD': ('Federal surplus or deficit, fiscal year', '$ millions', 'OMB'),
    'FYFSGDA188S': ('Federal surplus or deficit to GDP', '%', 'OMB'),
    # Balance of payments (BEA international transactions, quarterly, $ millions, seasonally adjusted)
    'IEABC': ('Current account balance', '$ millions', 'BEA'),
    'IEABCG': ('Balance on goods', '$ millions', 'BEA'),
    'IEABCS': ('Balance on services', '$ millions', 'BEA'),
    'IEAXSTV': ('Exports of services: travel, for all purposes including education', '$ millions', 'BEA'),
    'IEAMSTV': ('Imports of services: travel, for all purposes including education', '$ millions', 'BEA'),
    'IEABCPI': ('Balance on primary income', '$ millions', 'BEA'),
    'IEABCSI': ('Balance on secondary income', '$ millions', 'BEA'),
    'IEABCP': ('Capital account balance', '$ millions', 'BEA'),
    'IEANLF': ('Financial account, net lending (+) or borrowing (-)', '$ millions', 'BEA'),
    'IEAFD': ('Financial derivatives, net', '$ millions', 'BEA'),
    'IEAADI': ('Direct investment assets acquired', '$ millions', 'BEA'),
    'IEAIDI': ('Direct investment liabilities incurred', '$ millions', 'BEA'),
    'IEAAPI': ('Portfolio investment assets acquired', '$ millions', 'BEA'),
    'IEAIPI': ('Portfolio investment liabilities incurred', '$ millions', 'BEA'),
    'IEAAOI': ('Other investment assets acquired', '$ millions', 'BEA'),
    'IEAIOI': ('Other investment liabilities incurred', '$ millions', 'BEA'),
    'IEAAR': ('Reserve assets acquired (change in reserves)', '$ millions', 'BEA'),
    'IEASD': ('Statistical discrepancy', '$ millions', 'BEA'),
    'TRESEGUSM052N': ('US official reserves excluding gold', '$ millions', 'IMF'),
    # Added for the sub-tabs
    'GDPC1': ('Real GDP', '$ billions, 2017 dollars', 'BEA'),
    'GDPNOW': ('GDPNow estimate of current-quarter real GDP growth', '% annualized', 'Federal Reserve Bank of Atlanta'),
    'CFNAI': ('Chicago Fed National Activity Index', 'index', 'Federal Reserve Bank of Chicago'),
    'GACDFSA066MSFRBPHI': ('Philadelphia Fed manufacturing activity', 'diffusion index', 'Federal Reserve Bank of Philadelphia'),
    'GACDISA066MSFRBNY': ('Empire State manufacturing conditions', 'diffusion index', 'Federal Reserve Bank of New York'),
    'CIVPART': ('Labor force participation rate', '%', 'BLS'),
    'LNS12300060': ('Prime-age (25-54) employment to population', '%', 'BLS'),
    'JTSQUR': ('Quits rate', '%', 'BLS'),
    'U6RATE': ('U-6 underemployment rate', '%', 'BLS'),
    'CCSA': ('Continuing jobless claims', 'people', 'Department of Labor'),
    'CORESTICKM159SFRBATL': ('Sticky-price core CPI', '% year over year', 'Federal Reserve Bank of Atlanta'),
    'T5YIFR': ('5-year, 5-year forward inflation expectation', '%', 'Federal Reserve Bank of St. Louis'),
    'MICH': ('Michigan 1-year inflation expectation', '%', 'University of Michigan'),
    'HOUST': ('Housing starts', 'thousands, SAAR', 'Census'),
    'PERMIT': ('Building permits', 'thousands, SAAR', 'Census'),
    'CSUSHPINSA': ('Case-Shiller national home price index', 'index', 'S&P Cotality'),
    'MSACSR': ('Months supply of new houses', 'months', 'Census'),
    'CUSR0000SETA01': ('CPI new vehicles', 'index', 'BLS'),
    'CUSR0000SETA02': ('CPI used cars and trucks', 'index', 'BLS'),
    'TERMCBAUTO48NS': ('48-month new car loan rate', '%', 'Federal Reserve'),
    'IPG3361T3S': ('Motor vehicle and parts production', 'index', 'Federal Reserve'),
    'PCEC96': ('Real personal consumption', '$ billions, 2017 dollars', 'BEA'),
    'DSPIC96': ('Real disposable personal income', '$ billions, 2017 dollars', 'BEA'),
    'TOTALSL': ('Consumer credit outstanding', '$ billions', 'Federal Reserve'),
    'TCU': ('Capacity utilization', '%', 'Federal Reserve'),
    'DGORDER': ('Durable goods orders', '$ millions', 'Census'),
    'NEWORDER': ('Core capital goods orders', '$ millions', 'Census'),
    'ANXAVS': ('Core capital goods shipments', '$ millions', 'Census'),
    'PNFIC1': ('Real nonresidential fixed investment', '$ billions, 2017 dollars', 'BEA'),
    'A008RL1Q225SBEA': ('Real nonresidential fixed investment growth', '% annualized', 'BEA'),
    'Y033RL1Q225SBEA': ('Real equipment investment growth', '% annualized', 'BEA'),
    'A009RL1Q225SBEA': ('Real structures investment growth', '% annualized', 'BEA'),
    'Y001RL1Q225SBEA': ('Real intellectual property investment growth', '% annualized', 'BEA'),
}

STATES = {
    'AL': 'Alabama', 'AK': 'Alaska', 'AZ': 'Arizona', 'AR': 'Arkansas', 'CA': 'California', 'CO': 'Colorado',
    'CT': 'Connecticut', 'DE': 'Delaware', 'DC': 'District of Columbia', 'FL': 'Florida', 'GA': 'Georgia',
    'HI': 'Hawaii', 'ID': 'Idaho', 'IL': 'Illinois', 'IN': 'Indiana', 'IA': 'Iowa', 'KS': 'Kansas',
    'KY': 'Kentucky', 'LA': 'Louisiana', 'ME': 'Maine', 'MD': 'Maryland', 'MA': 'Massachusetts',
    'MI': 'Michigan', 'MN': 'Minnesota', 'MS': 'Mississippi', 'MO': 'Missouri', 'MT': 'Montana',
    'NE': 'Nebraska', 'NV': 'Nevada', 'NH': 'New Hampshire', 'NJ': 'New Jersey', 'NM': 'New Mexico',
    'NY': 'New York', 'NC': 'North Carolina', 'ND': 'North Dakota', 'OH': 'Ohio', 'OK': 'Oklahoma',
    'OR': 'Oregon', 'PA': 'Pennsylvania', 'RI': 'Rhode Island', 'SC': 'South Carolina', 'SD': 'South Dakota',
    'TN': 'Tennessee', 'TX': 'Texas', 'UT': 'Utah', 'VT': 'Vermont', 'VA': 'Virginia', 'WA': 'Washington',
    'WV': 'West Virginia', 'WI': 'Wisconsin', 'WY': 'Wyoming',
}
STATE_BY_NAME = {v: k for k, v in STATES.items()}


# ---------------------------------------------------------------------------
# FRED
# ---------------------------------------------------------------------------
def fred_download(sid, start='1990-01-01'):
    if FRED_API_KEY:
        url = 'https://api.stlouisfed.org/fred/series/observations?' + urllib.parse.urlencode(
            {'series_id': sid, 'observation_start': start, 'file_type': 'json', 'api_key': FRED_API_KEY})
        obs = json.loads(http_get(url, timeout=40)).get('observations') or []
        out = {}
        for o in obs:
            try:
                d = dt.date.fromisoformat(o['date'][:10])
            except (KeyError, ValueError):
                continue
            v = str(o.get('value', '')).strip()
            out[d] = None if v in ('.', '', 'NA') else float(v)
    else:
        url = 'https://fred.stlouisfed.org/graph/fredgraph.csv?' + urllib.parse.urlencode({'id': sid, 'cosd': start})
        rows = list(csv.reader(io.StringIO(http_get(url).decode('utf-8-sig'))))
        out = {}
        for r in rows[1:]:
            try:
                out[dt.date.fromisoformat(r[0][:10])] = None if r[1].strip() in ('.', '', 'NA') else float(r[1])
            except (ValueError, IndexError):
                continue
    if not out:
        raise ValueError('no observations')
    return out


def update_fred_ids(ids, offline, kind='FRED', start='1990-01-01'):
    data = {}
    for sid in ids:
        if offline:
            data[sid] = C.read_series(sid)
            continue
        try:
            new = fred_download(sid, start)
            data[sid] = C.merge_series(sid, new)
            last = max(d for d, v in new.items() if v is not None)
            log(kind, sid, 'ok', f'{len(new)} obs, latest {last}')
        except Exception as e:
            data[sid] = C.read_series(sid)
            log(kind, sid, 'FAILED', f'{type(e).__name__}: {e}; using archive ({len(data[sid])} obs)')
        time.sleep(0.55 if FRED_API_KEY else 0.3)  # the API allows 120 requests a minute
    return data


TREASURY_PAR = {'DGS1MO': '1 Mo', 'DGS3MO': '3 Mo', 'DGS6MO': '6 Mo', 'DGS1': '1 Yr', 'DGS2': '2 Yr', 'DGS3': '3 Yr',
                'DGS5': '5 Yr', 'DGS7': '7 Yr', 'DGS10': '10 Yr', 'DGS20': '20 Yr', 'DGS30': '30 Yr'}


def fill_treasury_par(F, offline):
    """FRED's daily Treasury yields (DGS*) are Treasury's own par yield curve, posted a day late. Add the days
    Treasury has already published and FRED has not, so the yield curve is current. Only the exported copy
    gets them; the archive stays FRED's, and FRED's figure replaces these once it arrives."""
    if offline:
        return F
    rows = []
    today = dt.date.today()
    for y in sorted({today.year, (today - dt.timedelta(days=10)).year}):
        url = ('https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/'
               f'{y}/all?type=daily_treasury_yield_curve&field_tdr_date_value={y}&page&_format=csv')
        try:
            rows += list(csv.DictReader(io.StringIO(http_get(url, timeout=40).decode('utf-8-sig'))))
        except Exception as e:
            log('Treasury', 'par yield curve', 'FAILED', f'{type(e).__name__}: {e}')
            return F
    y, real = today.year, []
    try:  # the inflation-protected curve: FRED is two or three days behind on it
        real = list(csv.DictReader(io.StringIO(http_get('https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/'
                                                        f'{y}/all?type=daily_treasury_real_yield_curve&field_tdr_date_value={y}&page&_format=csv', timeout=40).decode('utf-8-sig'))))
    except Exception as e:
        log('Treasury', 'real yield curve', 'FAILED', f'{type(e).__name__}: {e}')
    out, added = dict(F), 0
    for sid, col in [*TREASURY_PAR.items(), ('DFII10', '10 YR')]:
        ser = dict(F.get(sid) or {})
        last = max((d for d, v in ser.items() if v is not None), default=dt.date.min)
        for r in real if sid == 'DFII10' else rows:
            try:
                d = dt.datetime.strptime(r['Date'], '%m/%d/%Y').date()
                v = float(r[col])
            except (KeyError, ValueError, TypeError):
                continue
            if d > last:
                ser[d] = v
                added += 1
        out[sid] = ser
    log('Treasury', 'par yield curve', 'ok', f'{added} newer points than FRED')
    return out


def series_points(ser, start=EXPORT_START, nd=4):
    return [[d.isoformat(), clean(v, nd)] for d, v in sorted(ser.items()) if d >= start and v is not None]


def build_macro(F):
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'series': {}, 'meta': {}}
    for sid, (title, units, src) in FRED.items():
        pts = series_points(F.get(sid, {}))
        if not pts:
            continue
        out['series'][sid] = pts
        out['meta'][sid] = {'t': title, 'u': units, 's': src}
    return out


# ---------------------------------------------------------------------------
# Treasury Fiscal Data (keyless)
# ---------------------------------------------------------------------------
TREASURY = 'https://api.fiscaldata.treasury.gov/services/api/fiscal_service'


def fiscal_pages(endpoint, params):
    rows, page = [], 1
    while True:
        q = dict(params)
        q['page[size]'] = '10000'
        q['page[number]'] = str(page)
        js = get_json(TREASURY + endpoint + '?' + urllib.parse.urlencode(q, safe='[]:,-'))
        rows.extend(js.get('data', []))
        if page >= int((js.get('meta') or {}).get('total-pages', 1) or 1):
            return rows
        page += 1


def read_rows(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding='utf-8') as f:
        return [json.loads(line) for line in f if line.strip()]


def write_rows(path, rows):
    with open(path, 'w', encoding='utf-8') as f:
        for r_ in rows:
            f.write(json.dumps(r_, sort_keys=True) + '\n')


def update_treasury(offline):
    tdir = C.ensure(os.path.join(C.ARCH, 'treasury'))
    start = f'{TODAY.year - 12}-01-01'
    jobs = {
        'mts_table_1': ('/v1/accounting/mts/mts_table_1', {'filter': f'record_date:gte:{start}', 'sort': '-record_date'},
                        ('record_date', 'src_line_nbr')),
        'debt_to_penny': ('/v2/accounting/od/debt_to_penny', {'filter': f'record_date:gte:{start}', 'sort': '-record_date'},
                          ('record_date',)),
        'dts_cash': ('/v1/accounting/dts/operating_cash_balance',
                     {'filter': f'record_date:gte:{TODAY.year - 5}-01-01', 'sort': '-record_date',
                      'fields': 'record_date,account_type,open_today_bal,close_today_bal'},
                     ('record_date', 'account_type')),
    }
    out = {}
    for name, (ep, params, key) in jobs.items():
        path = os.path.join(tdir, name + '.jsonl')
        old = read_rows(path)
        if offline:
            out[name] = old
            continue
        try:
            rows = fiscal_pages(ep, params)
            if not rows:
                raise ValueError('empty response')
            merged = {tuple(r.get(k) for k in key): r for r in old}
            merged.update({tuple(r.get(k) for k in key): r for r in rows})
            allrows = sorted(merged.values(), key=lambda r: tuple(str(r.get(k)) for k in key), reverse=True)
            write_rows(path, allrows)
            out[name] = allrows
            log('Treasury', name, 'ok', f'{len(rows)} rows, latest {rows[0].get("record_date")}')
        except Exception as e:
            out[name] = old
            log('Treasury', name, 'FAILED', f'{type(e).__name__}: {e}; using archive ({len(old)} rows)')
    return out


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


# ---------------------------------------------------------------------------
# Fiscal mix: MTS Table 9, receipts by source and outlays by function
# ---------------------------------------------------------------------------
REV_GROUPS = [('Individual income tax', ['Individual Income Taxes']),
              ('Payroll (social insurance)', ['Employment and General Retirement', 'Unemployment Insurance', 'Other Retirement']),
              ('Corporate income tax', ['Corporation Income Taxes']),
              ('Customs duties (tariffs)', ['Customs Duties']),
              ('Excise, estate and other', ['Excise Taxes', 'Estate and Gift Taxes', 'Miscellaneous Receipts'])]
OUT_GROUPS = [('Social Security', ['Social Security']), ('Medicare', ['Medicare']),
              ('Health incl. Medicaid', ['Health']), ('Net interest', ['Net Interest']),
              ('Defense', ['National Defense']), ('Income security', ['Income Security']),
              ('Veterans', ['Veterans Benefits and Services'])]


def update_mts9(offline):
    path = os.path.join(C.ensure(os.path.join(C.ARCH, 'treasury')), 'mts_table_9.json')
    old = {}
    if os.path.exists(path):
        with open(path) as f:
            old = json.load(f)
    if offline:
        return old
    try:
        start = f'{TODAY.year - 12}-09-01'
        url = (f'{TREASURY}/v1/accounting/mts/mts_table_9?filter=record_date:gte:{start}'
               '&fields=record_date,classification_desc,parent_id,classification_id,current_fytd_rcpt_outly_amt,sequence_level_nbr,record_fiscal_year'
               '&page[size]=10000&sort=record_date')
        rows = get_json(url, timeout=90).get('data') or []
        data = {}
        outlay_ids = {x['classification_id'] for x in rows if x['classification_desc'] == 'Net Outlays'}
        for r in rows:
            v = num(r.get('current_fytd_rcpt_outly_amt'))
            if v is None:
                continue
            data.setdefault(r['record_date'], {})
            side = 'out' if r.get('parent_id') in outlay_ids else 'rev'
            data[r['record_date']][f"{side}|{r['classification_desc']}"] = round(v / 1e9, 2)
        if data:
            old = data
            with open(path, 'w') as f:
                json.dump(old, f, separators=(',', ':'))
        log('Treasury', 'MTS table 9', 'ok', f'{len(data)} months')
    except Exception as e:
        log('Treasury', 'MTS table 9', 'FAILED', f'{type(e).__name__}: {e}; using archive')
    return old


def build_mix(D):
    if not D:
        return None
    dates = sorted(D)
    ends = [d for d in dates if d[5:7] == '09']
    latest = dates[-1]
    cols = ends[-10:] + ([latest] if latest not in ends else [])

    def grp(d, side, groups, total_key):
        row = D[d]
        vals = [sum(row.get(f'{side}|{n}', 0) for n in names) for _, names in groups]
        tot = row.get(total_key)
        if side == 'out' and tot is not None:
            vals.append(round(tot - sum(vals), 2))
        return [round(v, 1) for v in vals], tot

    out = {'cols': [], 'rev': {'labels': [g for g, _ in REV_GROUPS], 'vals': [], 'total': []},
           'out': {'labels': [g for g, _ in OUT_GROUPS] + ['All other'], 'vals': [], 'total': []}}
    for d in cols:
        fy = int(d[:4]) + (1 if int(d[5:7]) >= 10 else 0)
        partial = d[5:7] != '09'
        out['cols'].append({'date': d, 'fy': fy, 'partial': partial})
        rv, rt = grp(d, 'rev', REV_GROUPS, 'rev|Total')
        ov, ot = grp(d, 'out', OUT_GROUPS, 'out|Total')
        out['rev']['vals'].append(rv)
        out['rev']['total'].append(rt)
        out['out']['vals'].append(ov)
        out['out']['total'].append(ot)
    return out


def build_fiscal(T):
    out = {'generated': C.now_utc().isoformat(timespec='minutes')}
    # Monthly totals: MTS table 1 rows for each month (record_type_cd MTH), latest vintage per month
    months = {}
    rows = T.get('mts_table_1', [])
    # Each report lists the months of the prior and the current fiscal year under 'FY 2026'-style parent rows
    fy_of = {}
    for r in rows:
        desc = (r.get('classification_desc') or '').strip()
        if desc.startswith('FY ') and desc[3:].isdigit():
            fy_of[(r.get('record_date'), r.get('classification_id'))] = int(desc[3:])
    for r in rows:
        if r.get('record_type_cd') != 'MTH' or r.get('sequence_level_nbr') not in ('2', 2):
            continue
        desc = (r.get('classification_desc') or '').strip()
        fy = fy_of.get((r.get('record_date'), r.get('parent_id')), 0)
        mi = {m: i for i, m in enumerate(['October', 'November', 'December', 'January', 'February', 'March', 'April',
                                          'May', 'June', 'July', 'August', 'September'])}.get(desc)
        if mi is None or not fy:
            continue
        cy = fy - 1 if mi < 3 else fy
        cm = (mi + 9) % 12 + 1
        k = f'{cy}-{cm:02d}'
        rd = r.get('record_date', '')
        if k in months and months[k]['rd'] >= rd:
            continue
        rc, ou, df = num(r.get('current_month_gross_rcpt_amt')), num(r.get('current_month_gross_outly_amt')), num(r.get('current_month_dfct_sur_amt'))
        if rc is None or ou is None:
            continue
        months[k] = {'rd': rd, 'fy': fy, 'r': rc / 1e9, 'o': ou / 1e9, 'd': (df if df is not None else ou - rc) / 1e9}
    ks = sorted(months)
    out['monthly'] = [[k, months[k]['fy'], round(months[k]['r'], 1), round(months[k]['o'], 1), round(months[k]['d'], 1)] for k in ks]
    # Debt to the penny (daily)
    debt = sorted(((r['record_date'], num(r.get('tot_pub_debt_out_amt')), num(r.get('debt_held_public_amt')))
                   for r in T.get('debt_to_penny', []) if r.get('record_date')), key=lambda x: x[0])
    out['debt'] = [[d, round(t / 1e12, 4), round(p / 1e12, 4) if p else None] for d, t, p in debt if t]
    # Treasury General Account closing balance, daily ($ billions)
    tga = {}
    for r in T.get('dts_cash', []):
        at = (r.get('account_type') or '')
        d = r.get('record_date')
        if 'Closing Balance' in at and 'Treasury General Account' in at:
            v = num(r.get('open_today_bal'))  # DTS reports the TGA closing balance in this column
        elif at.startswith('Total Operating Balance'):
            v = num(r.get('close_today_bal'))
        else:
            continue
        if v is not None and d:
            tga[d] = v / 1000  # $ millions -> $ billions
    out['tga'] = [[d, round(v, 1)] for d, v in sorted(tga.items())]
    return out


# ---------------------------------------------------------------------------
# Futures curves: Yahoo daily closes per contract, and EIA's front four contracts for older dates
# ---------------------------------------------------------------------------
MONTH_CODES = 'FGHJKMNQUVXZ'
MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
FUT = {'wti': ('CL', 'Light sweet crude (WTI), NYMEX'), 'brent': ('BZ', 'Brent crude, NYMEX'), 'ng': ('NG', 'Henry Hub natural gas, NYMEX')}
FUT_MONTHS_AHEAD = 36


def fut_path():
    return os.path.join(C.ensure(os.path.join(C.ARCH, 'futures')), 'futures_daily.csv')


def read_futures():
    rows = {}
    if os.path.exists(fut_path()):
        with open(fut_path(), newline='') as f:
            for r in csv.DictReader(f):
                rows[(r['date'], r['market'], r['contract'])] = r
    return rows


def write_futures(rows):
    with open(fut_path(), 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['date', 'market', 'contract', 'ticker', 'close', 'source'])
        w.writeheader()
        for k in sorted(rows):
            w.writerow(rows[k])


def contract_months(start, n):
    y, m = start.year, start.month
    for _ in range(n):
        yield y, m
        m += 1
        if m > 12:
            y, m = y + 1, 1


def contract_label(y, m):
    return f'{y:04d}-{m:02d}'


def update_futures(offline, backfill):
    rows = read_futures()
    if offline:
        return rows
    rng = '2y' if backfill else '1mo'
    for mkt, (root, _) in FUT.items():
        okm = 0
        for (y, m) in contract_months(TODAY, FUT_MONTHS_AHEAD):
            ticker = f'{root}{MONTH_CODES[m - 1]}{str(y)[2:]}.NYM'
            url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(ticker)}?range={rng}&interval=1d'
            try:
                res = (get_json(url, tries=2, timeout=20).get('chart') or {}).get('result') or []
                if not res:
                    continue
                r0 = res[0]
                ts = r0.get('timestamp') or []
                closes = ((r0.get('indicators') or {}).get('quote') or [{}])[0].get('close') or []
                day = C.bar_day(r0.get('meta') or {})
                for t_, c in zip(ts, closes):
                    if c is None:
                        continue
                    if day(t_).weekday() > 4:  # Sunday evening's first trades: Monday's bar will hold the close
                        continue
                    d = day(t_).isoformat()
                    lab = contract_label(y, m)
                    rows[(d, mkt, lab)] = {'date': d, 'market': mkt, 'contract': lab, 'ticker': ticker,
                                           'close': round(float(c), 4), 'source': 'yahoo'}
                okm += 1
            except Exception:
                pass  # not listed yet, or briefly unavailable
            time.sleep(0.35)
        log('Futures', mkt, 'ok' if okm else 'FAILED', f'{okm} contracts read' if okm else 'no contracts returned')
    write_futures(rows)
    return rows


def migrate_futures_labels(rows):
    """v11 stored contracts as 'Jan 27'; v12 uses '2027-01'."""
    out = {}
    for (d, mkt, lab), r in rows.items():
        if len(lab) == 6 and lab[:3] in MON:
            y = 2000 + int(lab[-2:])
            lab = contract_label(y, MON.index(lab[:3]) + 1)
            r = dict(r, contract=lab)
        out[(d, mkt, lab)] = r
    return out


def migrate_futures_dates(rows):
    """Until December 2026 Yahoo's daily bars were dated with the winter clock all year, which put every summer close on the day before
    (Monday's on Sunday, none on Friday). Moves them to their own day. A summer without a Sunday row is right already."""
    zone = zoneinfo.ZoneInfo('America/New_York')
    nxt = lambda d: dt.date.fromisoformat(d) + dt.timedelta(days=1)  # noqa: E731
    summer = lambda d: bool(dt.datetime.combine(nxt(d), dt.time(0), zone).dst())  # noqa: E731
    wrong = {d[:4] for (d, _, _), r in rows.items() if r['source'] == 'yahoo' and dt.date.fromisoformat(d).weekday() == 6 and summer(d)}
    out = {}
    for (d, mkt, lab), r in rows.items():
        if r['source'] == 'yahoo':
            if d[:4] in wrong and summer(d):
                d = nxt(d).isoformat()
                r = dict(r, date=d)
            if dt.date.fromisoformat(d).weekday() > 4:
                continue
        out[(d, mkt, lab)] = r
    return out


@functools.lru_cache(maxsize=None)
def futures_holidays(year, london=False):
    """Weekdays that don't count as business days when working out a contract's last trading day."""
    def nth_monday(m, n):
        d = dt.date(year, m, 1)
        return d + dt.timedelta(days=(7 - d.weekday()) % 7 + 7 * (n - 1))

    def last_monday(m):
        d = dt.date(year, m, 31)
        return d - dt.timedelta(days=d.weekday())

    # Easter Sunday (anonymous Gregorian method); Good Friday is two days earlier
    a, b, c = year % 19, year // 100, year % 100
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    k = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    q = h + k - 7 * ((a + 11 * h + 22 * k) // 451) + 114
    out = {dt.date(year, q // 31, q % 31 + 1) - dt.timedelta(days=2)}
    fixed = [(1, 1), (12, 25)]
    if london:
        out |= {last_monday(5), last_monday(8)}
    else:
        thanksgiving = dt.date(year, 11, 1) + dt.timedelta(days=(3 - dt.date(year, 11, 1).weekday()) % 7 + 21)
        out |= {nth_monday(1, 3), nth_monday(2, 3), last_monday(5), nth_monday(9, 1), thanksgiving}
        fixed += [(7, 4)] + ([(6, 19)] if year >= 2022 else [])
    for m, day in fixed:
        d = dt.date(year, m, day)
        if d.weekday() == 5:
            if (m, day) == (1, 1) or london:
                continue  # a Saturday New Year's Day is not moved to the Friday
            d -= dt.timedelta(days=1)
        elif d.weekday() == 6:
            d += dt.timedelta(days=1)
        out.add(d)
    return frozenset(out)


def is_business_day(d, london=False):
    return d.weekday() < 5 and d not in futures_holidays(d.year, london)


def business_days_before(d, n, london=False):
    while n > 0:
        d -= dt.timedelta(days=1)
        if is_business_day(d, london):
            n -= 1
    return d


def last_business_day(y, m, london=False):
    return business_days_before(dt.date(y + (m == 12), m % 12 + 1, 1), 1, london)


def front_month(mkt, d):
    """The contract month that is front month on date d, from the exchange's last-trading-day rules."""
    y, m = d.year, d.month
    if mkt in ('brent', 'rbob'):
        # Brent: trading ends on the last London business day of the second month before delivery (for the
        # February contract, the one before that); RBOB: on the last business day of the month before delivery
        lag = 2 if mkt == 'brent' else 1
        last = last_business_day(y, m, mkt == 'brent')
        if mkt == 'brent' and m == 12:
            last = business_days_before(last, 1, True)
        if d > last:
            y, m = (y, m + 1) if m < 12 else (y + 1, 1)
        t = y * 12 + (m - 1) + lag
        return t // 12, t % 12 + 1
    for _ in range(3):
        ny, nm = (y, m + 1) if m < 12 else (y + 1, 1)  # delivery month candidate
        if mkt == 'wti':
            # trading ends 3 business days before the 25th of the month before delivery, or before the
            # last business day ahead of the 25th when the 25th is a weekend or holiday
            t25 = dt.date(y, m, 25)
            while not is_business_day(t25):
                t25 -= dt.timedelta(days=1)
            last = business_days_before(t25, 3)
        else:
            # Henry Hub: 3 business days before the first calendar day of the delivery month
            last = business_days_before(dt.date(ny, nm, 1), 3)
        if d <= last:
            return ny, nm
        y, m = ny, nm
    return y, m


def add_months(y, m, k):
    t = y * 12 + (m - 1) + k
    return t // 12, t % 12 + 1


EIA_FRONT = {'wti': ('petroleum/pri/fut', ['RCLC1', 'RCLC2', 'RCLC3', 'RCLC4']),
             'ng': ('natural-gas/pri/fut', ['RNGC1', 'RNGC2', 'RNGC3', 'RNGC4'])}


def update_eia_front(rows, offline):
    """Daily NYMEX contracts 1-4 from EIA, mapped to contract months, to give older dates a front curve."""
    if offline or not EIA_API_KEY:
        if not EIA_API_KEY and not offline:
            log('EIA', 'front contracts', 'SKIPPED', 'no EIA_API_KEY')
        return rows
    start = f'{TODAY.year - 11}-01-01'
    for mkt, (route, series) in EIA_FRONT.items():
        got = 0
        for k, sid in enumerate(series):
            try:
                pts = eia_route(route, {'frequency': 'daily', 'data[0]': 'value', 'facets[series][]': sid, 'start': start})
                # drop this series' earlier rows for the same dates, so a corrected contract month leaves no stray behind
                again = {p['period'][:10] for p in pts if num(p.get('value')) is not None}
                for key in [x for x, r in rows.items() if r.get('ticker') == sid and x[0] in again]:
                    del rows[key]
                for p in pts:
                    d = dt.date.fromisoformat(p['period'][:10])
                    v = num(p.get('value'))
                    if v is None:
                        continue
                    fy, fm = front_month(mkt, d)
                    cy, cm = add_months(fy, fm, k)
                    lab = contract_label(cy, cm)
                    key = (d.isoformat(), mkt, lab)
                    if key in rows and rows[key].get('source') == 'yahoo':
                        continue  # keep Yahoo's value where both exist
                    rows[key] = {'date': d.isoformat(), 'market': mkt, 'contract': lab, 'ticker': sid, 'close': v, 'source': 'eia'}
                    got += 1
            except Exception as e:
                log('EIA', f'{mkt} {sid}', 'FAILED', f'{type(e).__name__}: {e}')
        log('EIA', f'{mkt} front contracts', 'ok' if got else 'FAILED', f'{got} daily points')
    write_futures(rows)
    return rows


def build_futures(rows):
    for mkt, (root, name) in FUT.items():
        bydate = {}
        for (d, m_, lab), r in rows.items():
            if m_ != mkt:
                continue
            v = num(r.get('close'))
            if v is None or v <= 0 and mkt != 'wti':
                continue
            if lab < d[:7]:
                continue  # a contract that had already expired on that date (bad mapping)
            bydate.setdefault(d, {})[lab] = (round(v, 3), r.get('source'))
        dates = sorted(x for x in bydate if x >= EXPORT_START.isoformat())
        out = {'market': mkt, 'name': name, 'generated': C.now_utc().isoformat(timespec='minutes'), 'curves': {}}
        for d in dates:
            items = sorted(bydate[d].items())
            out['curves'][d] = [[lab, v, 1 if src == 'eia' else 0] for lab, (v, src) in items]
        C.write_json(f'futures-{mkt}.json', out)
        log('Build', f'futures-{mkt}', 'ok', f'{len(dates)} dates')


# ---------------------------------------------------------------------------
# EIA API v2
# ---------------------------------------------------------------------------
def eia_route(route, params):
    q = dict(params)
    q['api_key'] = EIA_API_KEY
    q.setdefault('length', '5000')
    out, offset = [], 0
    while True:
        q['offset'] = str(offset)
        url = f'https://api.eia.gov/v2/{route}/data/?' + urllib.parse.urlencode(q, safe='[]')
        js = get_json(url, timeout=60)
        resp = js.get('response') or {}
        data = resp.get('data') or []
        out.extend(data)
        total = int(resp.get('total') or 0)
        offset += len(data)
        if not data or offset >= total:
            return out


# Monthly Energy Review codes (quadrillion Btu, annual)
MER = {
    # production
    'CLPRBUS': 'prod coal', 'NGPRBUS': 'prod gas', 'PAPRBUS': 'prod crude', 'NLPRBUS': 'prod ngpl',
    'NUETBUS': 'nuclear', 'REPRBUS': 'prod renewables', 'TEPRBUS': 'prod total',
    # imports and exports
    'CLIMBUS': 'imp coal', 'NGIMBUS': 'imp gas', 'PAIMBUS': 'imp petroleum', 'TEIMBUS': 'imp total',
    'CLEXBUS': 'exp coal', 'NGEXBUS': 'exp gas', 'PAEXBUS': 'exp petroleum', 'TEEXBUS': 'exp total',
    # consumption by fuel and sector
    'CLRCBUS': 'coal res', 'CLCCBUS': 'coal com', 'CLICBUS': 'coal ind', 'CLEIBUS': 'coal elec',
    'NNRCBUS': 'gas res', 'NNCCBUS': 'gas com', 'NNICBUS': 'gas ind', 'NNACBUS': 'gas tra', 'NNEIBUS': 'gas elec',
    'PARCBUS': 'pet res', 'PACCBUS': 'pet com', 'PAICBUS': 'pet ind', 'PAACBUS': 'pet tra', 'PAEIBUS': 'pet elec',
    'RERCBUS': 'ren res', 'RECCBUS': 'ren com', 'REICBUS': 'ren ind', 'REACBUS': 'ren tra', 'REEIBUS': 'ren elec',
    'CLTCBUS': 'coal total', 'NNTCBUS': 'gas total', 'PMTCBUS': 'pet total', 'RETCBUS': 'ren total', 'TETCBUS': 'cons total',
    # electricity retail sales by sector, and losses
    # alternative codes, used when the main code is not published
    'PMIMBUS': 'alt', 'CRIMBUS': 'alt', 'PPIMBUS': 'alt', 'PMEXBUS': 'alt', 'CREXBUS': 'alt', 'PPEXBUS': 'alt',
    'NGACBUS': 'alt',
    'ESRCBUS': 'elec res', 'ESCCBUS': 'elec com', 'ESICBUS': 'elec ind', 'ESACBUS': 'elec tra', 'LOTCBUS': 'elec losses',
}


def fill_energy_gaps(data):
    """Fill codes the MER does not publish under the names the Sankey uses."""
    years = sorted(data.get('TEPRBUS', {}))

    def get(c, y):
        return data.get(c, {}).get(y)

    def first(y, *alts):
        for a in alts:
            if isinstance(a, tuple):
                vals = [get(c, y) for c in a]
                if all(v is not None for v in vals):
                    return sum(vals)
            elif get(a, y) is not None:
                return get(a, y)
        return None

    for y in years:
        for code, alts in (
            ('PAIMBUS', ('PMIMBUS', ('CRIMBUS', 'PPIMBUS'))),
            ('PAEXBUS', ('PMEXBUS', ('CREXBUS', 'PPEXBUS'))),
            ('NNACBUS', ('NGACBUS',)),
        ):
            if get(code, y) is None:
                v = first(y, *alts)
                if v is not None:
                    data.setdefault(code, {})[y] = v
        # last resort: petroleum trade is total trade less coal and gas
        for code, tot, cl, ng in (('PAIMBUS', 'TEIMBUS', 'CLIMBUS', 'NGIMBUS'), ('PAEXBUS', 'TEEXBUS', 'CLEXBUS', 'NGEXBUS')):
            if get(code, y) is None and None not in (get(tot, y), get(cl, y), get(ng, y)):
                data.setdefault(code, {})[y] = round(get(tot, y) - get(cl, y) - get(ng, y), 3)
        # gas used in transport (pipelines and vehicles) is the total less the other sectors
        if get('NNACBUS', y) is None:
            parts = [get(c, y) for c in ('NNTCBUS', 'NNRCBUS', 'NNCCBUS', 'NNICBUS', 'NNEIBUS')]
            if None not in parts:
                data.setdefault('NNACBUS', {})[y] = round(parts[0] - sum(parts[1:]), 3)
        # coal is no longer used in homes; EIA stopped the series
        if get('CLRCBUS', y) is None:
            data.setdefault('CLRCBUS', {})[y] = 0.0


def update_energy(offline):
    path = os.path.join(C.ensure(os.path.join(C.ARCH, 'eia')), 'mer_annual.json')
    old = {}
    if os.path.exists(path):
        with open(path) as f:
            old = json.load(f)
    if offline:
        return old
    if not EIA_API_KEY:
        log('EIA', 'energy flows', 'SKIPPED', 'no EIA_API_KEY')
        return old
    data = dict(old)
    try:
        # EIA reads repeated facets[msn][] keys; build the query by hand
        q = {'frequency': 'annual', 'data[0]': 'value', 'start': str(TODAY.year - 12), 'api_key': EIA_API_KEY, 'length': '5000'}
        url = 'https://api.eia.gov/v2/total-energy/data/?' + urllib.parse.urlencode(q, safe='[]') + ''.join(
            '&facets[msn][]=' + c for c in MER)
        js = get_json(url, timeout=60)
        rows = (js.get('response') or {}).get('data') or []
        for r in rows:
            v = num(r.get('value'))
            if v is None:
                continue
            data.setdefault(r['msn'], {})[str(r['period'])[:4]] = v
        fill_energy_gaps(data)
        missing = [c for c, n in MER.items() if n != 'alt' and c not in data]
        with open(path, 'w') as f:
            json.dump(data, f, sort_keys=True, indent=0)
        log('EIA', 'energy flows', 'ok', f'{len(rows)} values' + (f'; missing {",".join(missing)}' if missing else ''))
    except Exception as e:
        log('EIA', 'energy flows', 'FAILED', f'{type(e).__name__}: {e}')
    return data


def build_energy(D):
    if not D:
        return None
    D = {c: dict(v) for c, v in D.items()}
    fill_energy_gaps(D)
    years = sorted({y for c in D.values() for y in c})
    full = [y for y in years if all(y in D.get(c, {}) for c in ('TEPRBUS', 'TEIMBUS', 'TETCBUS'))]
    if not full:
        return None
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'units': 'quadrillion Btu', 'years': {}}
    for y in full[-11:]:
        g = lambda c: D.get(c, {}).get(y)  # noqa: E731
        # the API gives trillion Btu; the page shows quadrillion
        out['years'][y] = {code: round(g(code) / 1000, 3) for code in MER if MER[code] != 'alt' and g(code) is not None}
    return out


# ---------------------------------------------------------------------------
# States: Census Annual Survey of State Government Finances + BEA state GDP (via FRED)
# ---------------------------------------------------------------------------
CENSUS_STATE_TS = 'https://www2.census.gov/programs-surveys/state/data/api_dataset/GOVSSTATEFINTIMESERIES.zip'
STATE_ITEMS = {'SF0001': 'rev', 'SF0002': 'genRev', 'SF0003': 'intergov', 'SF0036': 'taxes', 'SF0133': 'genExp',
               'SF0132': 'exp', 'SF0455': 'debt'}


def update_states(offline):
    path = os.path.join(C.ensure(os.path.join(C.ARCH, 'states')), 'state_finances.json')
    old = {}
    if os.path.exists(path):
        with open(path) as f:
            old = json.load(f)
    fin = old
    if not offline:
        try:
            z = zipfile.ZipFile(io.BytesIO(http_get(CENSUS_STATE_TS, timeout=120)))
            name = next(n for n in z.namelist() if n.endswith('.dat'))
            fin = {}
            with z.open(name) as f:
                header = f.readline().decode().lstrip('#').strip().split('|')
                ix = {h: i for i, h in enumerate(header)}
                for line in f:
                    p = line.decode('utf-8', 'replace').rstrip('\n').split('|')
                    if p[ix['GEOTYPE']] not in ('01', '02'):
                        continue
                    item = STATE_ITEMS.get(p[ix['AGG_DESC']])
                    if not item:
                        continue
                    st = 'US' if p[ix['GEOTYPE']] == '01' else STATE_BY_NAME.get(p[ix['GEO_LABEL']].strip())
                    v = num(p[ix['AMOUNT']])
                    if not st or v is None:
                        continue
                    fin.setdefault(st, {}).setdefault(p[ix['YEAR']], {})[item] = v  # $ thousands
            with open(path, 'w') as f:
                json.dump(fin, f, sort_keys=True)
            yrs = sorted({y for s in fin.values() for y in s})
            log('Census', 'state finances', 'ok', f'{len(fin)} areas, {yrs[0]}-{yrs[-1]}')
        except Exception as e:
            log('Census', 'state finances', 'FAILED', f'{type(e).__name__}: {e}; using archive')
    ids = [f'{s}NGSP' for s in STATES]
    gsp = update_fred_ids(ids, offline, kind='FRED GSP')
    return fin, gsp


def build_states(fin, gsp):
    if not fin:
        return None
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'names': STATES, 'years': [], 'rows': {}}
    years = {y for s in fin.values() for y in s}
    # state GDP often comes out a year before the finances; keep those years for the GDP mix
    years |= {str(d.year) for k, v in gsp.items() if k.endswith('NGSP') for d, x in v.items() if x is not None}
    out['years'] = sorted(years)[-11:]
    for st in list(STATES) + ['US']:
        g = {}
        if st == 'US':
            for s in STATES:
                for d, v in gsp.get(f'{s}NGSP', {}).items():
                    if v is not None:
                        g[str(d.year)] = g.get(str(d.year), 0) + v
        else:
            g = {str(d.year): v for d, v in gsp.get(f'{st}NGSP', {}).items() if v is not None}
        rec = {}
        for y in out['years']:
            f = fin.get(st, {}).get(y) or {}
            gdp = g.get(y)  # $ millions
            if not f and not gdp:
                continue
            row = {}
            if gdp:
                gk = gdp * 1000  # to $ thousands, the unit Census uses
                if 'genRev' in f and 'genExp' in f:
                    row['bal'] = round((f['genRev'] - f['genExp']) / gk * 100, 2)
                if 'debt' in f:
                    row['debt'] = round(f['debt'] / gk * 100, 2)
                row['gsp'] = round(gdp / 1000, 1)  # $ billions
            if 'taxes' in f and f.get('genRev'):
                row['tax'] = round(f['taxes'] / f['genRev'] * 100, 1)
            if 'intergov' in f and f.get('genRev'):
                row['fed'] = round(f['intergov'] / f['genRev'] * 100, 1)
            for k in ('genRev', 'genExp', 'debt', 'taxes'):
                if k in f:
                    row[k + 'B'] = round(f[k] / 1e6, 2)  # $ billions
            rec[y] = row
        out['rows'][st] = rec
    return out


# ---------------------------------------------------------------------------
# Trade: Census international trade API
# ---------------------------------------------------------------------------
CENSUS_TRADE = 'https://api.census.gov/data/timeseries/intltrade'


def census(flow, params):
    q = dict(params)
    if CENSUS_API_KEY:
        q['key'] = CENSUS_API_KEY
    url = f'{CENSUS_TRADE}/{flow}/hs?' + urllib.parse.urlencode(q, safe=',')
    raw = http_get(url, timeout=60, tries=2)
    if not raw.strip():
        return []
    try:
        js = json.loads(raw)
    except ValueError:
        raise ValueError('not JSON: ' + C.scrub(raw[:200].decode('utf-8', 'replace')))
    head, rows = js[0], js[1:]
    return [dict(zip(head, r)) for r in rows]


def is_country(code):
    return code.isdigit() and len(code) == 4 and int(code) >= 1000


def latest_trade_month():
    """Find the newest month the API has (about 5 to 6 weeks behind)."""
    y, m = TODAY.year, TODAY.month
    err = 'empty answers'
    for _ in range(8):
        y, m = add_months(y, m, -1)
        try:
            if census('exports', {'get': 'ALL_VAL_MO', 'time': f'{y}-{m:02d}'}):
                return y, m
        except Exception as e:
            err = f'{type(e).__name__}: {e}'
        time.sleep(0.3)
    raise ValueError('no recent month found (' + C.scrub(err)[:250] + ')')


def update_trade(offline):
    path = os.path.join(C.ensure(os.path.join(C.ARCH, 'trade')), 'trade.json')
    old = None
    if os.path.exists(path):
        with open(path) as f:
            old = json.load(f)
    if offline:
        return old
    if not CENSUS_API_KEY:
        log('Census', 'trade', 'SKIPPED', 'no CENSUS_API_KEY')
        return old
    try:
        ly, lm = latest_trade_month()
        full_year = ly if lm == 12 else ly - 1
        # The API needs up to 12 minutes for the tables below. They change once a month, so they are read again only for a new month,
        # when a part was missing last time, or after a week (to pick up revisions).
        if old and old.get('complete') and old['latest'] == f'{ly}-{lm:02d}':
            age = (C.now_utc() - dt.datetime.fromisoformat(old['generated'])).total_seconds() / 86400
            if age < 7:
                log('Census', 'trade', 'ok', f'latest {old["latest"]}, read on {old["generated"][:10]}')
                return old
        missed = 0
        out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'latest': f'{ly}-{lm:02d}', 'fullYear': full_year,
               'partners': {}, 'products': {}, 'history': {}}

        def by_country(time_):
            ex = census('exports', {'get': 'CTY_CODE,CTY_NAME,ALL_VAL_YR', 'time': time_})
            im = census('imports', {'get': 'CTY_CODE,CTY_NAME,GEN_VAL_YR', 'time': time_})
            c = {}
            for r in ex:
                if is_country(r['CTY_CODE']):
                    c.setdefault(r['CTY_CODE'], {'name': (r['CTY_NAME'] or r['CTY_CODE']).title(), 'x': 0, 'm': 0})['x'] = num(r['ALL_VAL_YR']) or 0
            for r in im:
                if is_country(r['CTY_CODE']):
                    c.setdefault(r['CTY_CODE'], {'name': (r['CTY_NAME'] or r['CTY_CODE']).title(), 'x': 0, 'm': 0})['m'] = num(r['GEN_VAL_YR']) or 0
            return c

        def by_product(time_, cty=None):
            pe = {'get': 'E_COMMODITY,E_COMMODITY_SDESC,ALL_VAL_YR', 'time': time_, 'COMM_LVL': 'HS2'}
            pi = {'get': 'I_COMMODITY,I_COMMODITY_SDESC,GEN_VAL_YR', 'time': time_, 'COMM_LVL': 'HS2'}
            if cty:
                pe['CTY_CODE'] = pi['CTY_CODE'] = cty
            p = {}
            for r in census('exports', pe):
                p.setdefault(r['E_COMMODITY'], {'name': r['E_COMMODITY_SDESC'], 'x': 0, 'm': 0})['x'] = num(r['ALL_VAL_YR']) or 0
            for r in census('imports', pi):
                p.setdefault(r['I_COMMODITY'], {'name': r['I_COMMODITY_SDESC'], 'x': 0, 'm': 0})['m'] = num(r['GEN_VAL_YR']) or 0
            return p

        def pack_products(p, n=15):
            items = sorted(p.items(), key=lambda kv: -(kv[1]['x'] + kv[1]['m']))
            return [[k, v['name'], round(v['x'] / 1e9, 2), round(v['m'] / 1e9, 2)] for k, v in items[:n]] + (
                [['other', 'All other products', round(sum(v['x'] for _, v in items[n:]) / 1e9, 2),
                  round(sum(v['m'] for _, v in items[n:]) / 1e9, 2)]] if len(items) > n else [])

        # Partners: the latest full year and the latest year to date
        for label, time_ in (('full', f'{full_year}-12'), ('ytd', f'{ly}-{lm:02d}')):
            if label == 'ytd' and lm == 12:
                continue
            c = by_country(time_)
            top = sorted(c.items(), key=lambda kv: -(kv[1]['x'] + kv[1]['m']))[:20]
            out['partners'][label] = {'period': time_, 'rows': [[k, v['name'], round(v['x'] / 1e9, 2), round(v['m'] / 1e9, 2)] for k, v in top],
                                      'totalX': round(sum(v['x'] for v in c.values()) / 1e9, 1),
                                      'totalM': round(sum(v['m'] for v in c.values()) / 1e9, 1)}
            out['products'][label] = pack_products(by_product(time_))
            time.sleep(0.3)
        # Product mix for each top-20 partner (latest full year)
        out['partnerProducts'] = {}
        for k, _, _, _ in out['partners']['full']['rows']:
            try:
                out['partnerProducts'][k] = pack_products(by_product(f'{full_year}-12', k), 8)
            except Exception as e:
                was = ((old or {}).get('partnerProducts') or {}).get(k) if (old or {}).get('fullYear') == full_year else None
                if was:  # the same year's figures from an earlier update
                    out['partnerProducts'][k] = was
                missed += 1
                log('Census', f'trade products {k}', 'FAILED', f'{type(e).__name__}: {e}' + ('; last figures kept' if was else ''))
            time.sleep(0.3)
        # Ten years of yearly totals for the top 20
        keys = [k for k, *_ in out['partners']['full']['rows']]
        for y in range(full_year - 9, full_year + 1):
            try:
                c = by_country(f'{y}-12')
                out['history'][str(y)] = {k: [round(c[k]['x'] / 1e9, 2), round(c[k]['m'] / 1e9, 2)] for k in keys if k in c}
                out['history'][str(y)]['_total'] = [round(sum(v['x'] for v in c.values()) / 1e9, 1),
                                                    round(sum(v['m'] for v in c.values()) / 1e9, 1)]
            except Exception as e:
                was = ((old or {}).get('history') or {}).get(str(y))
                if was:
                    out['history'][str(y)] = was
                missed += 1
                log('Census', f'trade {y}', 'FAILED', f'{type(e).__name__}: {e}' + ('; last figures kept' if was else ''))
            time.sleep(0.3)
        out['complete'] = missed == 0
        with open(path, 'w') as f:
            json.dump(out, f)
        log('Census', 'trade', 'ok', f'latest {out["latest"]}, {len(keys)} partners')
        return out
    except Exception as e:
        log('Census', 'trade', 'FAILED', f'{type(e).__name__}: {e}; using archive')
        return old


# ---------------------------------------------------------------------------
# Status for the Data sources panel
# ---------------------------------------------------------------------------
SOURCES = [
    ('FRED', 'Federal Reserve Bank of St. Louis (FRED), which republishes series from BLS (jobs, prices), BEA (GDP, income, state GDP, balance of payments), Census (housing, retail, orders), the Federal Reserve Board (rates, output, credit, balance sheet), the Atlanta, Chicago, New York and Philadelphia Feds, Treasury, EIA, ICE BofA (credit spreads, three years only), Freddie Mac, University of Michigan, S&P Dow Jones Indices and S&P Cotality Case-Shiller', 'https://fred.stlouisfed.org'),
    ('Fed', 'Federal Reserve Board: Summary of Economic Projections (dot plots), every meeting since June 2022', 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'),
    ('Treasury', 'US Treasury Fiscal Data: Monthly Treasury Statement, Debt to the Penny, Daily Treasury Statement', 'https://fiscaldata.treasury.gov'),
    ('Live', 'Yahoo Finance: 15-minute quotes for the S&P 500, VIX, dollar index, Treasury yield indexes and NYMEX futures (unofficial, about 10 minutes delayed)', 'https://finance.yahoo.com'),
    ('Futures', 'NYMEX futures curves via Yahoo Finance, daily closes (unofficial)', 'https://finance.yahoo.com'),
    ('EIA', 'US Energy Information Administration: Monthly Energy Review and NYMEX front-month history', 'https://www.eia.gov/opendata/'),
    ('Census', 'US Census Bureau: Annual Survey of State Government Finances and international trade', 'https://www.census.gov'),
    ('Demographics', 'Census Bureau population estimates (state totals, births, migration, single-year age, 2000 onwards), 2020 gazetteer land area and 2010/2020 urban counts; CDC/NCHS state life tables (life expectancy, 2018 onwards); via FRED: Census CPS median household income, SAIPE poverty, ACS educational attainment, BLS LAUS participation and BLS CES jobs by supersector', 'https://www.census.gov/programs-surveys/popest.html'),
    ('Banking', 'FDIC call reports for all insured banks (BankFind Suite API); FDIC national deposit rates, Fed H.8 bank credit, G.19 revolving credit and card APRs, delinquency and charge-off rates, the senior loan officer survey, Philadelphia Fed large-bank card data and FHFA house prices, via FRED; New York Fed Household Debt and Credit report; CFPB Consumer Credit Trends and the 2025 credit card market report; HMDA data browser; FHFA National Mortgage Database', 'https://banks.data.fdic.gov/'),
    ('US-listed companies by sector', 'SEC EDGAR XBRL frames from 10-K filings: public float (market value of shares held by non-affiliates), revenue and net income for every company reporting a public float, annual since 2015; sectors grouped from SEC SIC codes', 'https://www.sec.gov/search-filings/edgar-application-programming-interfaces'),
    ('World trade', 'CEPII, BACI database: UN Comtrade records of goods trade between countries, reconciled between seller and buyer, yearly since 2012 (Etalab Open Licence 2.0); country outlines from Natural Earth', 'https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37'),
    ('GDP by industry', 'U.S. Bureau of Economic Analysis, GDP by industry: value added, share of GDP, real growth and contributions to real GDP growth for 97 industries, annual since 1997 and quarterly since 2005', 'https://www.bea.gov/data/gdp/gdp-industry'),
    ('Household wealth', 'Federal Reserve Z.1 Financial Accounts of the United States, table S1M.b (formerly B.101): households and nonprofit organizations, quarterly since 1952, from the tables published with each release; personal saving rate (BEA, via FRED)', 'https://www.federalreserve.gov/releases/z1/'),
    ('Investment banking', 'Annual reports (10-K) of JPMorgan Chase, Goldman Sachs, Morgan Stanley, Bank of America and Citigroup on SEC EDGAR: investment banking fees by activity and markets revenue', 'https://www.sec.gov/edgar/search/'),
    ('Oil and gas', 'EIA: spot prices, weekly petroleum and gas storage reports, monthly production, imports and exports by country, refinery capacity report, refinery utilisation, PADD pipeline movements, company-level crude imports, U.S. crude oil and natural gas proved reserves, Short-Term Energy Outlook regional production, Drilling Productivity Report (to June 2024), U.S. liquefaction capacity, state-to-state gas pipeline capacity and EIA public map layers; Census Gazetteer files for place locations; Pennsylvania DEP oil and gas production reports for well-level data', 'https://www.eia.gov/'),
    ('Power and utilities', 'EIA: monthly inventory of generators (EIA-860M) for plants, planned units and retirements; owners of jointly owned units (EIA-860); output by plant (EIA-923); utilities, the counties they serve, prices, bills and outages (EIA-861); generation, sales and prices by month (Monthly Energy Review); electricity sold to businesses by state (EIA-861M). Data centers: IM3 Open Source Data Center Atlas, Pacific Northwest National Laboratory, from OpenStreetMap (© OpenStreetMap contributors, Open Database License). Water bills in 29 cities: City of Phoenix, once a year. High-voltage lines: Homeland Infrastructure Foundation-Level Data, last updated in 2023. County outlines: Census Bureau. Consumer prices: BLS through FRED', 'https://www.eia.gov/electricity/data.php'),
    ('Company values', 'Market value of listed companies in Banking, Oil and gas, and Power and utilities: Yahoo Finance daily closes (unofficial) times the common shares on the cover of each company\'s latest quarterly or annual report on SEC EDGAR', 'https://www.sec.gov/edgar/search/'),
    ('Markets', 'Yahoo Finance daily closes (unofficial) for the S&P 500, Nasdaq-100, Nikkei 225, KOSPI, VIX, COMEX gold, the ICE dollar index and the dollar against the Indian rupee, ten years', 'https://finance.yahoo.com'),
    ('World economy', 'International Monetary Fund, World Economic Outlook, through the IMF DataMapper: GDP in dollars, growth, inflation, unemployment, government balance and debt, and current account, yearly since 2000 for 21 economies and the world; the current year is an IMF estimate', 'https://www.imf.org/external/datamapper/'),
    ('UK statistics', 'Office for National Statistics: GDP, house prices against pay, output by industry, labour market, prices, retail sales, household accounts, public sector finances, balance of payments, trade in goods and services, regional accounts, population, migration, life expectancy and the UK House Price Index; Nomis for regional labour market and pay (Open Government Licence)', 'https://www.ons.gov.uk'),
    ('UK money and rates', 'Bank of England: Bank Rate, SONIA, gilt yield curves, mortgage, loan and savings rates, credit, money supply, reserves, exchange rates, the Decision Maker Panel, the Inflation Attitudes Survey and Monetary Policy Report projections', 'https://www.bankofengland.co.uk/boeapps/database/'),
    ('UK government', 'HM Treasury public spending analyses, Office for Budget Responsibility forecast database, Ministry of Justice mortgage possession statistics, HM Revenue and Customs, Department for Work and Pensions, Ministry of Housing and the energy department\'s weekly road fuel prices (Open Government Licence)', 'https://www.gov.uk/search/research-and-statistics'),
    ('UK energy and power', 'Department for Energy Security and Net Zero: Digest of UK Energy Statistics, Energy Trends, Quarterly Energy Prices, the list of large power stations, the Renewable Energy Planning Database, electricity use by region, and oil and gas trade (Open Government Licence); outline of the UK map from the Office for National Statistics (contains OS data, Crown copyright and database right)', 'https://www.gov.uk/government/organisations/department-for-energy-security-and-net-zero/about/statistics'),
    ('UK markets and sentiment', 'FTSE 100 and FTSE 250 daily closes from Yahoo Finance (unofficial); consumer confidence from the OECD', 'https://finance.yahoo.com'),
    ('India statistics', 'Ministry of Statistics and Programme Implementation (MoSPI): national accounts, consumer prices, industrial production, the Periodic Labour Force Survey, the Household Consumption Expenditure Survey, and through it the Census of India, the Sample Registration System, the National Family Health Survey and rainfall from the India Meteorological Department; wholesale prices from the Office of the Economic Adviser', 'https://www.mospi.gov.in'),
    ('India money, trade and states', 'Reserve Bank of India: Bulletin, Handbook of Statistics on the Indian Economy, Handbook of Statistics on Indian States and policy statements, for interest rates, bank credit, money, payments, reserves, the balance of payments, goods trade by partner and product, crops, state finances and state accounts', 'https://www.rbi.org.in'),
    ('India government accounts', 'Controller General of Accounts, monthly accounts of the central government; Comptroller and Auditor General of India, monthly accounts of the states; Union Budget figures through the Reserve Bank', 'https://cga.nic.in'),
    ('India markets and comparisons', 'National Stock Exchange and BSE indexes and the rupee from Yahoo Finance (unofficial); 10-year yield, short rates, house prices and confidence from the OECD; population and life expectancy from the United Nations through the World Bank', 'https://finance.yahoo.com'),
    ('India share options', 'Securities and Exchange Board of India: SEBI Bulletin, trends in the equity derivatives segment at the National Stock Exchange and BSE', 'https://www.sebi.gov.in'),
    ('India banks, funds and vehicles', 'Reserve Bank of India: Bulletin tables on banks and commercial credit, Handbook tables on bank balance sheets, bad loans and mutual funds, the Report on Trend and Progress of Banking for non-bank lenders, and auction results for bills and bonds. Vehicle registrations are from VAHAN, the register of the Ministry of Road Transport and Highways, through the India Data Portal of the Indian School of Business. State outlines: MapSVG, CC BY 4.0', 'https://www.rbi.org.in'),
    ('India electricity', 'Central Electricity Authority and Grid India: daily output of every large station, sun and wind by state, capacity, need and supply, coal stocks, outages and new lines, through the India Data Portal of the Indian School of Business (Open Data Commons Attribution License); electricity by user and prices from the Ministry of Statistics; losses by state from the Reserve Bank', 'https://ckandev.indiadataportal.com/dataset/power'),
    ('India energy, travel and firms', 'Open Government Data platform of India (data.gov.in): fuel use, refining, crude output and oil trade from the Ministry of Petroleum; renewable power from the Central Electricity Authority; rail freight; tolls and road safety from the Ministry of Road Transport; airline passengers; tourism; foreign direct investment and startups from the Department for Promotion of Industry; small firms from the Ministry of MSME; and goods and services tax by state', 'https://www.data.gov.in'),
    ('Stock studies', 'Country risk premiums: Aswath Damodaran, NYU Stern School of Business, his yearly files since 2000. Market value, revenue and net profit of listed Indian companies by industry: his yearly files since 2014. Long-run stock returns: Hendrik Bessembinder, Arizona State University, the data published with his papers', 'https://pages.stern.nyu.edu/~adamodar/'),
    ('Germany statistics', 'Eurostat, which carries the Federal Statistical Office\'s figures: GDP, output by industry, prices, labour market, housing, trade, customs data by product, balance of payments, energy balances, electricity, oil and gas, households, population and the states; Deutsche Bundesbank and European Central Bank: new home loans by length of fixed term; Deutsche Bundesbank: current account by month, loans, deposits, state debt and population; Federal Statistical Office tables through DBnomics, including goods trade by country; credit by sector from the Bank for International Settlements; federal budgets, results and the debt brake from the Federal Court of Audit\'s yearly reports to the Bundestag, the government\'s financial plan and the budget as passed; the Bundesbank\'s forecasts since 2001 from the European Central Bank\'s Macroeconomic Projection Database', 'https://ec.europa.eu/eurostat'),
    ('Japan statistics', 'Statistics Bureau of Japan: its Statistics Dashboard, which also carries the figures of the labour, industry, land and tourism ministries, and the consumer price index on e-Stat; Cabinet Office: GDP, value added by industry, yearly accounts, consumer confidence; Bank of Japan: Tankan survey, producer and import prices, overnight rate, balance of payments, exchange rates of the yen, household assets and debts, government debt, who holds it, and the treasury\'s receipts and payments; Ministry of Finance: balance of payments, wealth abroad, currency interventions and reserves, bond yields, customs trade by country and product (Trade Statistics of Japan, via e-Stat), budgets and their results, and the bond issuance plan; Cabinet Office government accounts by level and purpose; US Energy Information Administration: electricity, gas and oil; Bank for International Settlements: house prices and debt by sector; National Institute of Population and Social Security Research: population projection of 2023; outlines of the prefectures: MapSVG via svg-maps (CC BY 4.0)', 'https://dashboard.e-stat.go.jp/en/'),
    ('Neutral rate', 'Each central bank\'s own latest estimate of its neutral rate, with the New York Fed\'s models', 'https://www.newyorkfed.org/research/policy/rstar'),
    ('The rupee', 'Calculated from Bank of England daily spot rates; the dollar by month from the Reserve Bank of India. Bank for International Settlements: effective exchange rate of India, broad basket, nominal and real. Trade by partner from the Ministry of Commerce', 'https://data.bis.org/topics/EER'),
    ('The pound', 'Bank of England: daily spot rates of the pound against 25 currencies. Bank for International Settlements: effective exchange rate of the UK, narrow basket, nominal and real', 'https://www.bankofengland.co.uk/boeapps/database/'),
    ('World rates', 'Global markets, Rates: 10-year government bond yields, daily from the US Treasury (via FRED), European Central Bank, Deutsche Bundesbank, Bank of England, Japan\'s Ministry of Finance, Bank of Canada, Reserve Bank of Australia, Sveriges Riksbank and Banco de España, and monthly from the OECD (via FRED) for France, Italy, India, South Korea, Switzerland, Mexico and South Africa; central bank policy rates, daily, from the Bank for International Settlements, with the euro area from the European Central Bank, the latest days from eight central banks\' own files and the latest decisions added by hand until the BIS has them', 'https://data.bis.org/topics/CBPOL'),
    ('Heatmap', 'Global markets heatmaps: Yahoo Finance daily closes for 75 large US stocks, 30 world stock indexes, the 11 Select Sector SPDR funds (with their volumes), 21 commodity futures and 19 currencies; shares outstanding from each company\'s latest SEC filing (EDGAR); the ICE dollar index; currency turnover from the New York Fed\'s North American FX Committee survey', 'https://www.newyorkfed.org/fxc/volumesurvey'),
    ('History', 'Stories: monthly history since 1990 of the FRED series above, plus the effective fed funds rate, NBER recession dates, Moody\'s Baa spread and the 10-year minus 2-year spread (FRED); the S&P 500 monthly close (Yahoo Finance, unofficial); EIA monthly crude oil production, imports and exports and marketed gas production; each state\'s share of the sum of state GDPs (BEA via FRED, calculated); US share prices since 1957 (OECD via FRED); and real home prices since 1970 (BIS via FRED)', 'https://fred.stlouisfed.org'),
    ('Outlook', 'Bank 2027 outlooks: compiled by hand from public summaries and press coverage of each bank\'s published outlook; links on the 2027 outlook tab; today\'s STOXX Europe 600, CSI 300, Argentine peso and Bitcoin levels there are Yahoo Finance closes (unofficial)', 'https://advait-pro.github.io/us-macro-mindmap/#outlook'),
    ('JODI', 'Joint Organisations Data Initiative: crude oil stocks by country, monthly', 'https://www.jodidata.org/oil/'),
    ('USDA', 'US Department of Agriculture, Production, Supply and Distribution: world stocks, use and output of crops', 'https://apps.fas.usda.gov/psdonline/'),
    ('USGS', 'US Geological Survey, Mineral Commodity Summaries: mine output, capacity and reserves by country', 'https://www.usgs.gov/centers/national-minerals-information-center/mineral-commodity-summaries'),
    ('IMF prices', 'International Monetary Fund primary commodity prices, monthly, through FRED', 'https://www.imf.org/en/Research/commodity-prices'),
    ('PortWatch', 'IMF PortWatch: ships through chokepoints and calls at ports, from ship transponder signals. Source: International Monetary Fund', 'https://portwatch.imf.org'),
    ('Digitraffic', 'Live ship positions in the Baltic, read by your browser when you ask for them. Source: Fintraffic / digitraffic.fi, licence CC BY 4.0', 'https://www.digitraffic.fi/en/marine-traffic/'),
    ('Sea routes', 'Shortest routes between ports over the marnet shipping network in the searoute package (Apache-2.0), after Eurostat SeaRoute and the Oak Ridge National Laboratory lane network; distances calculated', 'https://github.com/genthalili/searoute-py'),
    ('Map shapes', 'Natural Earth coastlines and borders (public domain), packed by world-atlas; borders are drawn as Natural Earth shows them', 'https://www.naturalearthdata.com'),
    ('UNCTAD', 'UNCTADstat: world fleet, shipping connectivity, time in port, container throughput and seaborne trade', 'https://unctadstat.unctad.org'),
    ('Freight rates', 'Shanghai Shipping Exchange: SCFI, CCFI, SCFIS, CTFI, CDFI and FDI, the readings shown without a login', 'https://en.sse.net.cn'),
    ('Freight rates', 'Freightos Baltic Index (FBX) and Freightos Air Index (FAX), latest public values', 'https://terminal.freightos.com'),
    ('Freight futures', 'Shanghai International Energy Exchange: container freight futures, daily settlement prices', 'https://www.ine.cn/eng/'),
    ('Freight futures', 'Amplify ETFs: published holdings of BWET and BDRY; prices are calculated from value and quantity', 'https://amplifyetfs.com'),
    ('Air cargo', 'IATA Air Cargo Market Analysis, headline growth and load factors', 'https://www.iata.org/en/publications/economics/'),
]


def build_status(whole=True):
    st = C.read_json('status.json', {}) or {}
    latest = {}
    for t, kind, name, status, note in C.LOG:
        k = kind.split()[0]
        if k in ('Build',):
            continue
        rec = latest.setdefault(k, {'ok': 0, 'failed': 0, 'skipped': 0})
        rec['ok' if status == 'ok' else 'failed' if status == 'FAILED' else 'skipped'] += 1
        if status == 'ok':
            rec['last'] = t
    prev = st.get('sources', {})
    for k, rec in latest.items():
        if 'last' not in rec and prev.get(k, {}).get('last'):
            rec['last'] = prev[k]['last']
    st['sources'] = {**prev, **latest}
    st['catalogue'] = [{'key': k, 'text': t, 'url': u} for k, t, u in SOURCES]
    if whole or 'fullUpdate' not in st:  # a run of one or two sections is not a full update
        st['fullUpdate'] = C.now_utc().isoformat(timespec='minutes')
    C.write_json('status.json', st)


# ---------------------------------------------------------------------------
def build_oil(offline=False):
    """Industries > Oil & gas: market and industry data, the infrastructure map, PA well curves."""
    import time
    import oilgas_geo as GEO
    import oilgas_wells as WELLS
    o = OG.build(offline)
    if o and o.get('market'):
        C.write_json('oilgas.json', o)
    # Map layers: EIA's public shapefiles change once a year at most, so rebuild monthly.
    # (A fresh checkout resets file times, so the build date is stored inside the file.)
    prev = C.read_json('oilgas-map.json') or {}
    if not offline and (time.time() - prev.get('built_ts', 0) > 30 * 86400 or not prev.get('crude')):
        try:
            g = GEO.build()
            if g.get('crude') and g.get('states'):
                g['built_ts'] = int(time.time())
                C.write_json('oilgas-map.json', g)
                log('Oil & gas', 'map layers', 'ok')
        except Exception as e:
            log('Oil & gas', 'map layers', 'STALE', f'{type(e).__name__}: {e}')
    cache = WELLS.update(max_new=4, offline=offline)
    w = WELLS.build(cache)
    if w:
        C.write_json('oilgas-wells.json', w)
    # crude imports by origin and region of entry, month by month for ten years (trade Sankeys)
    import oilgas_imports as IMP
    try:
        im = IMP.build(IMP.update(offline=offline))
        if im:
            C.write_json('oilgas-imports.json', im)
    except Exception as e:
        log('Oil & gas', 'crude imports by origin', 'STALE', f'{type(e).__name__}: {e}')


# ---------------------------------------------------------------------------
# Global markets: ten years of daily closes (Yahoo Finance), for the Global markets view
# ---------------------------------------------------------------------------
MARKETS = {
    '^GSPC': ('spx', 'S&P 500', 'index points', 'S&P Dow Jones Indices via Yahoo Finance'),
    '^NDX': ('ndx', 'Nasdaq-100', 'index points', 'Nasdaq via Yahoo Finance'),
    '^N225': ('n225', 'Nikkei 225', 'index points (yen)', 'Nikkei Inc. via Yahoo Finance'),
    '^KS11': ('kospi', 'KOSPI', 'index points (won)', 'Korea Exchange via Yahoo Finance'),
    '^VIX': ('vix', 'VIX', 'index points', 'Cboe via Yahoo Finance'),
    'GC=F': ('gold', 'Gold, front-month COMEX futures', '$ per troy ounce', 'CME COMEX via Yahoo Finance'),
    'DX-Y.NYB': ('dxy', 'US dollar index (ICE)', 'index points', 'ICE via Yahoo Finance'),
    'INR=X': ('usdinr', 'Indian rupees per US dollar', 'rupees per $', 'Yahoo Finance'),
    'SI=F': ('silver', 'Silver, front-month COMEX futures', '$ per troy ounce', 'CME COMEX via Yahoo Finance'),
    'HG=F': ('copper', 'Copper, front-month COMEX futures', '$ per pound', 'CME COMEX via Yahoo Finance'),
    'ALI=F': ('aluminium', 'Aluminium, front-month COMEX futures', '$ per tonne', 'CME COMEX via Yahoo Finance'),
    'TIO=F': ('ironore', 'Iron ore 62% Fe, front-month COMEX futures', '$ per dry tonne', 'CME COMEX via Yahoo Finance'),
    'CL=F': ('crude', 'WTI crude, front-month NYMEX futures', '$ per barrel', 'CME NYMEX via Yahoo Finance'),
    'BZ=F': ('brent', 'Brent crude, front-month futures', '$ per barrel', 'CME NYMEX via Yahoo Finance'),
    'NG=F': ('natgas', 'Natural gas, front-month NYMEX futures', '$ per million Btu', 'CME NYMEX via Yahoo Finance'),
    'ZW=F': ('wheat', 'Wheat, front-month CBOT futures', 'cents per bushel', 'CME CBOT via Yahoo Finance'),
    'ZC=F': ('corn', 'Corn, front-month CBOT futures', 'cents per bushel', 'CME CBOT via Yahoo Finance'),
}


def build_markets(offline, quick=False):
    """Price histories and heat maps. A market that is open gets its price so far today as the last point, marked 'open'.
    quick: the 15-minute update, which carries the share counts and currency turnover over instead of reading them again."""
    prev = C.read_json('markets.json') or {}
    if offline:
        return prev or None
    C.RUNNING = True
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'series': {}, 'meta': {}}
    for sym, (key, name, unit, src) in MARKETS.items():
        try:
            url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=10y&interval=1d'
            r = get_json(url, tries=3, timeout=30)['chart']['result'][0]
            bars = C.daily_bars(r)
            pts = [[d, clean(c, 3)] for d, c, _ in (C.fx_ends(sym, bars) if sym.endswith('=X') else bars)]
            # a download never takes the series back in time
            pts += [p for p in (prev.get('series') or {}).get(key, []) if pts and p[0] > pts[-1][0]][-5:]
            if sym in ('ALI=F', 'TIO=F'):  # hardly traded: a price during the day can be one small trade, so settlements only
                pts = [p for p in pts if p[0] < TODAY.isoformat()]
            if len(pts) < 200:
                raise ValueError(f'only {len(pts)} closes')
            out['series'][key] = pts
            out['meta'][key] = {'name': name, 'unit': unit, 'src': src, 'symbol': sym, **({'open': True} if sym in C.OPEN else {})}
            log('Markets', key, 'ok', f'{len(pts)} closes, latest {pts[-1][0]}')
        except Exception as e:
            if key in (prev.get('series') or {}):
                out['series'][key] = prev['series'][key]
                out['meta'][key] = prev['meta'][key]
            log('Markets', key, 'FAILED', f'{type(e).__name__}: {e}')
        time.sleep(0.1 if quick else 0.4)
    try:
        import heatmaps
        heatmaps.QUICK = quick
        out['heat'] = heatmaps.build(prev.get('heat'))
    except Exception as e:
        if prev.get('heat'):
            out['heat'] = prev['heat']
        log('Markets', 'heatmaps', 'FAILED', f'{type(e).__name__}: {e}')
    C.RUNNING = False
    C.save_closes()
    return out if out['series'] else None


# A full update runs these side by side, each in its own process; within one, the parts run in the order of main().
# (name, parts, what has to finish first because a part reads its files). Parts that ask the same site mostly share a line.
LANES = [
    ('rates', 'fred,worldrates,rstar', None),
    ('uk', 'uk', 'rates'), ('india', 'india', 'rates'), ('banks', 'bank,sectors', 'rates'),
    ('trade', 'trade', None), ('transport', 'transport', None), ('energy', 'energy,oil,inventories,power', None),
    ('germany', 'germany,lessons,world', None), ('japan', 'japan', None), ('markets', 'markets,futures,treasury,sep,industry,companies', None), ('people', 'states,demo', None),
]
LANES_LIMIT = 40 * 60  # seconds for all of them together; whatever is still running is stopped and its last files are kept


def mend(since):
    """A part that was stopped may have left a half-written file: put back the saved copy of any that cannot be read"""
    for top in (C.ARCH, C.SITE_DATA):
        for d, _, files in os.walk(top):
            for n in files:
                p = os.path.join(d, n)
                if n.endswith(('.json', '.json.gz')) and os.path.getmtime(p) >= since:
                    try:
                        with (gzip.open(p, 'rt', encoding='utf-8') if n.endswith('.gz') else open(p, encoding='utf-8')) as f:
                            json.load(f)
                    except Exception:
                        back = subprocess.run(['git', 'checkout', '-q', 'HEAD', '--', p], cwd=C.ROOT).returncode == 0
                        log('Update', os.path.relpath(p, C.ROOT), 'FAILED', 'half written; ' + ('last copy put back' if back else 'no saved copy'))


def side_by_side(backfill):
    t0, live, done, waiting, broken = time.time(), {}, set(), list(LANES), False
    with tempfile.TemporaryDirectory() as tmp:
        while waiting or live:
            for x in [x for x in waiting if x[2] is None or x[2] in done]:
                waiting.remove(x)
                cmd = [sys.executable, os.path.abspath(__file__), '--only', x[1], '--log-to', os.path.join(tmp, x[0] + '.jsonl')]
                out = open(os.path.join(tmp, x[0] + '.txt'), 'w+', encoding='utf-8')
                live[x[0]] = (subprocess.Popen(cmd + ['--quiet'] * C.QUIET + ['--backfill-curves'] * backfill, cwd=C.ROOT, stdout=out, stderr=subprocess.STDOUT), out, time.time())
            time.sleep(1)
            late = time.time() - t0 > LANES_LIMIT
            for n, (p, out, began) in list(live.items()):
                if p.poll() is None and not late:
                    continue
                stopped = p.poll() is None
                if stopped:
                    p.kill()
                    p.wait()
                del live[n]
                done.add(n)
                out.seek(0)
                print(f'== {n}: {time.time() - began:.0f} s, finished {time.time() - t0:.0f} s after the start\n{out.read().rstrip()}', flush=True)
                out.close()
                path = os.path.join(tmp, n + '.jsonl')
                if os.path.exists(path):
                    with open(path, encoding='utf-8') as f:
                        for line in f:
                            try:
                                C.LOG.append(json.loads(line))
                            except ValueError:
                                pass  # cut off while writing its last line
                if stopped or p.returncode:
                    log('Update', n, 'FAILED', 'stopped at the time limit; last files kept' if stopped else f'ended early, code {p.returncode}; last files kept')
                    broken = True
    if broken:  # only now: until the last part has ended, a file may simply be in the middle of being written
        mend(t0)
    C.LOG.sort(key=lambda r: r[0])


def main():
    ap = argparse.ArgumentParser(description='US Macro Dashboard v12 data update')
    ap.add_argument('--offline', action='store_true')
    ap.add_argument('--only', default='', help='comma-separated: fred,world,uk,germany,japan,india,worldrates,rstar,lessons,industry,treasury,sep,futures,states,trade,energy,demo,bank,oil,power,companies,markets')
    ap.add_argument('--backfill-curves', action='store_true')
    ap.add_argument('--quick', action='store_true', help='with --only markets: the 15-minute update')
    ap.add_argument('--quiet', action='store_true')
    ap.add_argument('--one-by-one', action='store_true', help='a full update without running parts side by side')
    ap.add_argument('--log-to', default='', help=argparse.SUPPRESS)  # set by side_by_side(): the caller keeps the log and the status
    a = ap.parse_args()
    C.QUIET, C.LOG_TO = a.quiet, a.log_to
    only = set(x.strip() for x in a.only.split(',') if x.strip())
    whole = not only
    if whole and not a.offline and not a.one_by_one:
        side_by_side(a.backfill_curves)
        only = {'releases', 'checks'}  # these read what the others wrote
    run = lambda k: not only or k in only  # noqa: E731

    if run('fred'):
        F = update_fred_ids(list(FRED), a.offline)
        C.write_json('macro.json', build_macro(fill_treasury_par(F, a.offline)))
        try:
            import history
            C.write_json('history.json', history.build(F, FRED, a.offline, update_fred_ids, STATES))
        except Exception as e:
            log('History', 'history.json', 'FAILED', f'{type(e).__name__}: {e}')
    if run('worldrates'):
        try:
            import worldrates
            wr = worldrates.build(a.offline)
            if wr:
                C.write_json('worldrates.json', wr)
        except Exception as e:
            log('World rates', 'worldrates.json', 'FAILED', f'{type(e).__name__}: {e}')
    if run('rstar'):  # after the policy rates, which it reads
        try:
            import rstar
            rs = rstar.build(a.offline)
            if rs:
                C.write_json('rstar.json', rs)
        except Exception as e:
            log('Neutral rate', 'rstar.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('power') and not a.offline:
        try:
            import power
            power.run(fred=lambda sid, start: fred_download(sid, start))
        except Exception as e:
            log('Power', 'power.json', 'FAILED', f'{type(e).__name__}: {e}; last files kept')
    if run('companies') and not a.offline:  # market value of the listed companies in Banking, Oil and gas, and Power
        try:
            import companies
            companies.run()
        except Exception as e:
            log('Companies', 'companies.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('lessons'):  # country risk premiums and long-run stock returns, from the authors' own files
        try:
            import stocklessons
            C.log('Stock studies', 'crp.json', 'ok', str(stocklessons.build(a.offline))[:200])
        except Exception as e:
            log('Stock studies', 'crp.json', 'FAILED', f'{type(e).__name__}: {e}; last files kept')
        try:
            import india_mix
            C.log('India listed companies', 'in_mix.json', 'ok', india_mix.build(a.offline))
        except Exception as e:
            log('India listed companies', 'in_mix.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('world'):
        try:
            import world
            bad = world.build(a.offline)
            log('IMF', 'world.json', 'FAILED' if bad else 'ok', '; '.join(f'{k}: {e}' for k, e in bad)[:200])
        except Exception as e:
            log('IMF', 'world.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('uk'):
        try:
            import uk
            uk.build(a.offline)
            import uk_banking
            uk_banking.build(a.offline)
            import uk_mortgages
            uk_mortgages.build(a.offline)
            import uk_oilgas
            uk_oilgas.build(a.offline)
            import uk_wealth
            uk_wealth.build(a.offline)
            import uk_energy
            uk_energy.build(a.offline)
            import uk_power
            uk_power.build(a.offline)
            import uk_fx
            uk_fx.build(a.offline)
            import uk_history
            uk_history.build(a.offline)
        except Exception as e:
            log('UK', 'uk.json', 'FAILED', f'{type(e).__name__}: {e}; last files kept')
    if run('germany'):
        try:
            import de
            import de_site
            import german_history
            bad = [] if a.offline else [n for n in ('eu', 'buba', 'states', 'statebooks', 'statemoney', 'tables', 'public', 'trade', 'rates', 'stocks', 'banks', 'money', 'energy', 'oilgas', 'power', 'forecast', 'mortgages') if not de.part(n, getattr(de, 'f_' + n))]
            C.write_json('de.json', de_site.build(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_states.json', de_site.states(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_public.json', de_site.public(C.now_utc().isoformat(timespec='minutes')))
            for n, v in zip(('de_trade.json', 'de_trade_by.json'), de_site.trade(C.now_utc().isoformat(timespec='minutes'))):
                C.write_json(n, v)
            for n, v in zip(('de_curve.json', 'de_rates.json'), de_site.rates(C.now_utc().isoformat(timespec='minutes'))):
                C.write_json(n, v)
            for n, v in zip(('de_banks.json', 'de_wealth.json'), de_site.banks(C.now_utc().isoformat(timespec='minutes'))):
                C.write_json(n, v)
            C.write_json('de_oilgas.json', de_site.oilgas(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_power.json', de_site.power(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_mortgages.json', de_site.mortgages(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_forecast.json', de_site.forecast(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_energy.json', de_site.energy(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_money.json', de_site.money(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('de_stocks.json', de_site.stocks(C.now_utc().isoformat(timespec='minutes')))
            german_history.build(a.offline)
            C.log('Germany', 'de.json', 'partial' if bad or de.FAILED else 'ok', f"not refreshed: {', '.join(dict.fromkeys(bad + de.FAILED))}"[:200] if bad or de.FAILED else '')
        except Exception as e:
            log('Germany', 'de.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('japan'):
        try:
            import jp
            import jp_site
            if not a.offline:
                for n in jp.PARTS:
                    jp.part(n)
            C.write_json('jp.json', jp_site.build(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('jp_places.json', jp_site.places(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('jp_public.json', jp_site.public(C.now_utc().isoformat(timespec='minutes')))
            C.write_json('jp_trade.json', jp_site.trade(C.now_utc().isoformat(timespec='minutes')))
            C.log('Japan', 'jp.json', 'partial' if jp.FAILED else 'ok', f"not refreshed: {', '.join(dict.fromkeys(jp.FAILED))}"[:200] if jp.FAILED else '')
        except Exception as e:
            log('Japan', 'jp.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('india'):
        try:
            import india
            import india_site
            done, bad = ([], []) if a.offline else india.refresh()
            o = india_site.build()
            import india_profit
            india_profit.build(a.offline)
            import india_wealth
            india_wealth.build(a.offline)
            import india_energy
            india_energy.build(a.offline)
            import india_power
            india_power.build(a.offline)
            import india_oilgas
            india_oilgas.build(a.offline)
            import india_options
            india_options.build(a.offline)
            import india_history
            india_history.build(a.offline)
            import in_fx
            in_fx.build(a.offline)
            C.log('India', 'in.json', 'partial' if bad else 'ok', f"{len(o['series'])} series; refreshed {', '.join(done) or 'nothing'}" + (f"; failed: {', '.join(map(str, bad))[:120]}" if bad else ''))
        except Exception as e:
            log('India', 'in.json', 'FAILED', f'{type(e).__name__}: {e}; last files kept')
    if run('industry'):
        gi = GDPIND.build(a.offline)
        if gi:
            C.write_json('gdp_industry.json', gi)
    if run('sectors'):
        sm = SECMIX.build(a.offline)
        if sm:
            C.write_json('sector_mix.json', sm)
    if run('markets'):
        mk = build_markets(a.offline, a.quick)
        if mk:
            C.write_json('markets.json', mk)
    if run('treasury'):
        fis = build_fiscal(update_treasury(a.offline))
        fis['mix'] = build_mix(update_mts9(a.offline))
        C.write_json('fiscal.json', fis)
    if run('sep'):
        meets = SEP.update(a.offline, TODAY.year - 4)
        if meets:
            C.write_json('sep.json', {'generated': C.now_utc().isoformat(timespec='minutes'),
                                      'meetings': [dict(date=k, **v) for k, v in sorted(meets.items())]})
    if run('futures'):
        rows = migrate_futures_dates(migrate_futures_labels(read_futures()))
        write_futures(rows)
        rows = update_futures(a.offline, a.backfill_curves)
        rows = update_eia_front(rows, a.offline)
        build_futures(rows)
    if run('states'):
        s = build_states(*update_states(a.offline))
        if s:
            C.write_json('states.json', s)
    if run('trade'):
        t = update_trade(a.offline)
        if t:
            C.write_json('trade.json', t)
        if t and not a.offline and CENSUS_API_KEY:
            try:
                import ustrade
                ustrade.update(census, is_country, t['latest'])
            except Exception as e:
                log('Census', 'US trade by partner and product', 'FAILED', f'{type(e).__name__}: {C.scrub(str(e))}; keeping the last file')
    if run('energy'):
        e = build_energy(update_energy(a.offline))
        if e:
            C.write_json('energy.json', e)
    if run('demo'):
        d = DEMO.build(a.offline, FRED_API_KEY)
        if d and d.get('metrics'):
            C.write_json('demo.json', d)
    if run('bank'):
        b = BANK.build(a.offline, FRED_API_KEY)
        if b and b.get('fdic'):
            C.write_json('banking.json', b)
            try:
                import bankmix
                mix = None if a.offline else bankmix.build(b['fdic']['dates'][-1])
                if mix:
                    C.write_json('bankmix.json', mix)
            except Exception as e:
                log('Banking', 'bankmix.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
        try:
            hh = HH.build(a.offline, update_fred_ids)
            if hh:
                C.write_json('households.json', hh)
        except Exception as e:
            log('Z.1', 'households.json', 'FAILED', f'{type(e).__name__}: {e}')
    if run('transport'):
        try:
            import transport
            transport.build(a.offline, update_fred_ids, budget=100)
        except Exception as e:
            log('Transport', 'transport files', 'FAILED', f'{type(e).__name__}: {e}; last files kept')
    if run('inventories'):
        try:
            import inventories
            inventories.build(a.offline, update_fred_ids)
        except Exception as e:
            log('Inventories', 'inventories.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('oil'):
        build_oil(a.offline)
    if run('releases') and not a.offline:
        try:
            import releases
            releases.build()
        except Exception as e:
            log('Timetable', 'releases.json', 'FAILED', f'{type(e).__name__}: {e}; last file kept')
    if run('checks') and not a.offline:
        try:
            # in its own process with a hard limit, so a site that never answers cannot stop the site from publishing
            r = subprocess.run([sys.executable, os.path.join(C.ROOT, 'scripts', 'external_checks.py')], cwd=C.ROOT, capture_output=True, text=True, timeout=660)
            log('Checks', 'external_checks', 'ok' if r.returncode == 0 else 'FAILED', (r.stdout.splitlines() or [''])[0][:200] if r.returncode == 0 else r.stderr[-200:])
        except Exception as e:
            log('Checks', 'external_checks', 'FAILED', f'{type(e).__name__}: {e}')
    if a.log_to:
        return
    build_status(whole=whole)
    C.write_log()
    failed = [f'{k} {n}' for _, k, n, s, _ in C.LOG if s == 'FAILED']
    print(f'Done. {len(C.LOG)} steps, {len(failed)} failed.' + (' Failed: ' + ', '.join(failed[:20]) if failed else ''))


if __name__ == '__main__':
    main()
