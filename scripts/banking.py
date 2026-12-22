"""Banking and financial services. Builds site/data/banking.json.

Sources
  FDIC BankFind Suite API (api.fdic.gov): call report totals for every FDIC-insured bank and savings
    institution, summed by quarter. Loans by type, deposits by type, income and expense, past-due and
    nonaccrual loans, allowances, charge-offs. An FDIC API key is used when FDIC_API_KEY is set.
  FRED: FDIC national deposit rates, H.8 bank credit and deposits (monthly), G.19 revolving credit and
    card APRs, delinquency and charge-off rates, the Fed's loan officer survey, the Philadelphia Fed's
    large-bank credit card data, the FHFA house price index and the 30-year mortgage rate.
  New York Fed Household Debt and Credit report (quarterly workbook).
  CFPB Consumer Credit Trends: credit card inquiries, credit tightness and originations (monthly CSVs),
    plus a few totals from the CFPB's 2025 credit card market report (entered by hand, cited).
  HMDA data browser API (ffiec.cfpb.gov): applications, originations and denials, nationally and by state.
  FHFA National Mortgage Database aggregate files: new mortgages, outstanding mortgages, performance.

The slow parts (HMDA by state, the NMDB and NY Fed files) are refreshed at most once a week; between
refreshes the archived copy is used.
"""
import csv
import datetime as dt
import io
import json
import os
import re
import time
import urllib.parse
import zipfile
import xml.etree.ElementTree as ET

import common as C
import ib as IB
from common import log, http_get

CACHE = os.path.join(C.ARCH, 'bank_cache.json')
FIRST_Q = '20051231'  # one year before the twenty-year window, so growth rates start on time
START = '2005-01-01'
FDIC = 'https://api.fdic.gov/banks/financials'

# call report fields summed across all institutions ($ thousands)
FDIC_FIELDS = ['ASSET', 'LNLSGR', 'LNRE', 'LNRERES', 'LNRELOC', 'LNRECONS', 'LNREMULT', 'LNRENRES', 'LNREAG',
               'LNCI', 'LNCON', 'LNCRCD', 'LNAUTO', 'LNAG', 'LNMUNI', 'LNDEP', 'LNNDEPD',
               'DEP', 'DEPDOM', 'DEPI', 'DEPNI', 'TRN', 'NTRTIME', 'DEPINS', 'DEPUNINS', 'BRO',
               'ERNAST', 'EQ', 'FREPP', 'OTHBRF', 'SUBND', 'LNATRES', 'P3LNLS', 'P9LNLS', 'NALNLS',
               'P3CRCD', 'P9CRCD', 'NTCRCDQ',
               'ILNDOMQ', 'ILNFORQ', 'EDEPDOMQ', 'EDEPFORQ', 'EINTXQ', 'NIMQ', 'NONIIQ', 'NONIXQ', 'ELNATQ',
               'NETINCQ', 'NTLNLSQ',
               # noninterest income detail
               'IFIDUCQ', 'ISERCHGQ', 'IGLTRDQ', 'IINVFEEQ', 'IVENCAPQ', 'ISERFEEQ', 'ISECZQ', 'IINSCOMQ', 'IINSUNDQ']

FRED = {
    # FDIC national rates (monthly, April 2021 onward under the current method)
    # annual average exchange rates, to show Barclays and Deutsche Bank fees in dollars
    'fx_gbp': 'AEXUSUK', 'fx_eur': 'AEXUSEU',
    'r_sav': 'SNDR', 'r_chk': 'ICNDR', 'r_mm': 'MMNDR', 'r_cd1': 'NDR1MCD', 'r_cd3': 'NDR3MCD',
    'r_cd6': 'NDR6MCD', 'r_cd12': 'NDR12MCD', 'r_cd24': 'NDR24MCD', 'ffr': 'FEDFUNDS',
    # H.8, all commercial banks, monthly, seasonally adjusted ($ billions)
    'h8_loans': 'LOANS', 'h8_dep': 'DPSACBM027SBOG', 'h8_ci': 'BUSLOANS', 'h8_re': 'REALLN',
    'h8_cre': 'CREACBM027SBOG', 'h8_resid': 'CRLACBM027SBOG', 'h8_heloc': 'RHEACBM027SBOG',
    'h8_cons': 'CONSUMER', 'h8_card': 'CCLACBM027SBOG', 'h8_auto': 'CARACBM027SBOG', 'h8_nondep': 'LNFACBM027SBOG',
    'h8_ltd': 'LTDACBM027SBOG',
    # G.19 and cards
    'revol': 'REVOLSL', 'apr_all': 'TERMCBCCALLNS', 'apr_int': 'TERMCBCCINTNS', 'pl_rate': 'TERMCBPER24NS',
    'sloos_card': 'DRTSCLCC', 'sloos_card_dem': 'DEMCC', 'sloos_ci': 'DRTSCILM', 'sloos_cons_dem': 'DEMOTHCONS',
    'pf_util50': 'RCCCBACTIVEUTILPCT50', 'pf_util75': 'RCCCBACTIVEUTILPCT75', 'pf_util90': 'RCCCBACTIVEUTILPCT90',
    'pf_newacc': 'RCCCONUMACT', 'pf_neworig': 'RCCCOORG', 'pf_apr_gp': 'RCCCBAPRAVGPCTGP', 'pf_apr_pl': 'RCCCBAPRAVGPCTPL',
    'pf_min': 'RCCCBSHRMIN', 'pf_full': 'RCCCBSHRFULL', 'pf_dpd30': 'RCCCBBALDPD30P', 'pf_nco': 'RCCCBNCOPCT',
    'pf_sub660': 'RCCCOACTPCTSCORELT660', 'pf_cli': 'RCCCBPCTCLINC', 'pf_cld': 'RCCCBPCTCLDEC',
    # delinquency and charge-off rates, all commercial banks, seasonally adjusted
    'dq_all': 'DRALACBS', 'dq_card': 'DRCCLACBS', 'dq_cons': 'DRCLACBS', 'dq_bus': 'DRBLACBS',
    'dq_cre': 'DRCRELEXFACBS', 'dq_mtg': 'DRSFRMACBS',
    'co_all': 'CORALACBS', 'co_card': 'CORCCACBS', 'co_cons': 'CORCACBS', 'co_bus': 'CORBLACBS',
    'co_cre': 'CORCREXFACBS', 'co_mtg': 'CORSFRMACBS',
    # adults (civilian, 16 and over, thousands) and consumer prices, for card limits and balances per adult
    'adults': 'CNP16OV', 'cpi': 'CPIAUCSL',
    # housing
    'mort30': 'MORTGAGE30US', 'hpi_m': 'HPIPONM226S', 'hpi_q': 'USSTHPI', 'mtg_debt': 'HHMSDODNS',
}
FRED_FREQ = {'mort30': 'm'}  # weekly series sampled to monthly averages

ABBR = ['AK', 'AL', 'AR', 'AZ', 'CA', 'CO', 'CT', 'DC', 'DE', 'FL', 'GA', 'HI', 'IA', 'ID', 'IL', 'IN', 'KS', 'KY',
        'LA', 'MA', 'MD', 'ME', 'MI', 'MN', 'MO', 'MS', 'MT', 'NC', 'ND', 'NE', 'NH', 'NJ', 'NM', 'NV', 'NY', 'OH',
        'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VA', 'VT', 'WA', 'WI', 'WV', 'WY']

# CFPB, The Consumer Credit Card Market (October 2025), executive summary and sections 3.3 and 6.2.2
CFPB_REPORT = {
    'src': ['CFPB: The Consumer Credit Card Market, 2025',
            'https://www.consumerfinance.gov/data-research/research-reports/the-consumer-credit-card-market-2025/'],
    'interest': {'2022': 105, '2024': 160},  # $ billions of interest charges assessed
    'fees': {'2022': 25.4, '2024': 31.3},  # $ billions of fees
    'late_fees': {'2024': 17.0},
    'util': {'2014': 22, '2015': 22, '2016': 22, '2017': 22, '2018': 22, '2019': 23, '2020': 20, '2021': 20,
             '2022': 22, '2023': 23},  # average utilization, general purpose cards, %
    'tcc': {'2024Q3': 20.4, '2024Q4': 19.9},  # total cost of credit, general purpose, % of balances
}

HMDA = 'https://ffiec.cfpb.gov/v2/data-browser-api/view/'
NMDB = 'https://www.fhfa.gov/document/d/nmdb/'
HHDC = 'https://www.newyorkfed.org/medialibrary/interactives/householdcredit/data/xls/HHD_C_Report_{}.xlsx'
CFPB = 'https://files.consumerfinance.gov/data/consumer-credit-trends/credit-cards/{}.csv'


def r(v, nd=3):
    return None if v is None else round(v, nd)


# ---------------------------------------------------------------- FDIC call reports
def fdic_totals():
    # insured institutions without US branches of foreign banks: the population of the FDIC's Quarterly Banking Profile
    q = {'filters': f'REPDTE:[{FIRST_Q} TO 20991231] AND INSFDIC:1 AND NOT BKCLASS:OI', 'agg_by': 'REPDTE', 'agg_sum_fields': ','.join(FDIC_FIELDS),
         'agg_limit': 200, 'limit': 1, 'format': 'json'}
    key = os.environ.get('FDIC_API_KEY', '').strip()
    if key:
        q['api_key'] = key
    d = json.loads(http_get(FDIC + '?' + urllib.parse.urlencode(q), timeout=120))
    rows = sorted((x['data'] for x in d['data']), key=lambda x: x['REPDTE'])
    return rows


def build_fdic(rows):
    """Quarterly levels ($ billions) and ratios (%) from summed call reports."""
    dates = [f"{x['REPDTE'][:4]}-{x['REPDTE'][4:6]}-{x['REPDTE'][6:]}" for x in rows]
    g = lambda x, k: (x.get('sum_' + k) or 0) / 1e6  # $ thousands to $ billions
    lv = {}

    def put(k, fn):
        lv[k] = [r(fn(x), 2) for x in rows]

    put('assets', lambda x: g(x, 'ASSET'))
    put('loans', lambda x: g(x, 'LNLSGR'))
    # loan mix: residential includes home equity lines; CRE is construction, multifamily and nonfarm nonresidential
    put('l_resid', lambda x: g(x, 'LNRERES'))
    put('l_cre', lambda x: g(x, 'LNRECONS') + g(x, 'LNREMULT') + g(x, 'LNRENRES'))
    put('l_farmre', lambda x: g(x, 'LNREAG'))
    put('l_ci', lambda x: g(x, 'LNCI'))
    put('l_card', lambda x: g(x, 'LNCRCD'))
    # auto loans are reported on their own from March 2011 and loans to nonbank lenders from March 2010; before that
    # they sit inside other consumer loans and everything else, so they are blank here, not zero
    put('l_auto', lambda x: g(x, 'LNAUTO') or None)
    put('l_ocons', lambda x: g(x, 'LNCON') - g(x, 'LNCRCD') - g(x, 'LNAUTO'))
    put('l_nondep', lambda x: g(x, 'LNNDEPD') or None)
    put('l_other', lambda x: g(x, 'LNLSGR') - g(x, 'LNRERES') - g(x, 'LNRECONS') - g(x, 'LNREMULT') - g(x, 'LNRENRES')
        - g(x, 'LNREAG') - g(x, 'LNCI') - g(x, 'LNCON') - g(x, 'LNNDEPD'))
    put('deposits', lambda x: g(x, 'DEP'))
    put('d_trn', lambda x: g(x, 'TRN'))
    put('d_time', lambda x: g(x, 'NTRTIME'))
    put('d_sav', lambda x: g(x, 'DEPDOM') - g(x, 'TRN') - g(x, 'NTRTIME'))
    put('d_for', lambda x: g(x, 'DEP') - g(x, 'DEPDOM'))
    put('d_ib', lambda x: g(x, 'DEPI'))
    put('d_nib', lambda x: g(x, 'DEPNI'))
    put('d_ins', lambda x: g(x, 'DEPINS'))
    put('d_unins', lambda x: g(x, 'DEPUNINS'))
    put('d_bro', lambda x: g(x, 'BRO'))
    put('equity', lambda x: g(x, 'EQ'))
    put('allow', lambda x: g(x, 'LNATRES'))
    put('pd30', lambda x: g(x, 'P3LNLS'))
    put('pd90', lambda x: g(x, 'P9LNLS'))
    put('nonacc', lambda x: g(x, 'NALNLS'))
    put('nii', lambda x: g(x, 'NIMQ'))
    put('nonii', lambda x: g(x, 'NONIIQ'))
    # noninterest income by source; 'other' is the remainder (net gains on sales of loans and assets, card and other fees)
    put('ni_fid', lambda x: g(x, 'IFIDUCQ'))
    put('ni_svc', lambda x: g(x, 'ISERCHGQ'))
    put('ni_trd', lambda x: g(x, 'IGLTRDQ'))
    put('ni_ib', lambda x: g(x, 'IINVFEEQ'))
    put('ni_srv', lambda x: g(x, 'ISERFEEQ') + g(x, 'ISECZQ'))
    put('ni_ins', lambda x: g(x, 'IINSCOMQ') + g(x, 'IINSUNDQ'))
    put('ni_oth', lambda x: g(x, 'NONIIQ') - sum(g(x, k) for k in ['IFIDUCQ', 'ISERCHGQ', 'IGLTRDQ', 'IINVFEEQ', 'IVENCAPQ', 'ISERFEEQ', 'ISECZQ', 'IINSCOMQ', 'IINSUNDQ']))
    put('nonix', lambda x: g(x, 'NONIXQ'))
    put('prov', lambda x: g(x, 'ELNATQ'))
    put('netinc', lambda x: g(x, 'NETINCQ'))
    put('nco', lambda x: g(x, 'NTLNLSQ'))
    put('loaninc', lambda x: g(x, 'ILNDOMQ') + g(x, 'ILNFORQ'))
    put('intinc', lambda x: g(x, 'NIMQ') + g(x, 'EINTXQ'))
    put('intexp', lambda x: g(x, 'EINTXQ'))
    put('depexp', lambda x: g(x, 'EDEPDOMQ') + g(x, 'EDEPFORQ'))

    n = len(rows)
    rt = {}

    def avg(k, i, fn=None):
        a = fn(rows[i]) if fn else g(rows[i], k)
        b = (fn(rows[i - 1]) if fn else g(rows[i - 1], k)) if i > 0 else a
        return (a + b) / 2

    def ratio(name, num, den_key=None, den_fn=None, ann=True, avg_den=True):
        out = []
        for i in range(n):
            if avg_den and i == 0:  # no earlier quarter to average with
                out.append(None)
                continue
            d = avg(den_key, i, den_fn) if avg_den else (den_fn(rows[i]) if den_fn else g(rows[i], den_key))
            if den_key == 'LNCRCD' and rows[i]['REPDTE'] == '20100331':
                # securitised cards came onto bank balance sheets on 1 January 2010, so the balance at the end of 2009 is not comparable
                d = g(rows[i], den_key)
            v = num(rows[i]) * (4 if ann else 1)
            out.append(r(v / d * 100) if d else None)
        rt[name] = out

    ibl = lambda x: g(x, 'DEPI') + g(x, 'FREPP') + g(x, 'OTHBRF') + g(x, 'SUBND')
    ratio('loan_yield', lambda x: g(x, 'ILNDOMQ') + g(x, 'ILNFORQ'), 'LNLSGR')
    ratio('ea_yield', lambda x: g(x, 'NIMQ') + g(x, 'EINTXQ'), 'ERNAST')
    ratio('dep_cost_ib', lambda x: g(x, 'EDEPDOMQ') + g(x, 'EDEPFORQ'), 'DEPI')
    ratio('dep_cost', lambda x: g(x, 'EDEPDOMQ') + g(x, 'EDEPFORQ'), 'DEP')
    ratio('fund_cost', lambda x: g(x, 'EINTXQ'), den_fn=ibl)
    ratio('nim', lambda x: g(x, 'NIMQ'), 'ERNAST')
    ratio('roa', lambda x: g(x, 'NETINCQ'), 'ASSET')
    ratio('roe', lambda x: g(x, 'NETINCQ'), 'EQ')
    ratio('prov_rate', lambda x: g(x, 'ELNATQ'), 'LNLSGR')
    ratio('nco_rate', lambda x: g(x, 'NTLNLSQ'), 'LNLSGR')
    ratio('card_nco', lambda x: g(x, 'NTCRCDQ'), 'LNCRCD')
    ratio('eff', lambda x: g(x, 'NONIXQ'), den_fn=lambda x: g(x, 'NIMQ') + g(x, 'NONIIQ'), ann=False, avg_den=False)
    pt = lambda k, den='LNLSGR': [r(g(x, k) / g(x, den) * 100) if g(x, den) else None for x in rows]
    rt['ldr'] = pt('LNLSGR', 'DEP')
    rt['pd30_rate'] = pt('P3LNLS')
    rt['pd90_rate'] = pt('P9LNLS')
    rt['nonacc_rate'] = pt('NALNLS')
    rt['allow_rate'] = pt('LNATRES')
    rt['card_pd30'] = pt('P3CRCD', 'LNCRCD')
    rt['card_pd90'] = pt('P9CRCD', 'LNCRCD')
    rt['nib_share'] = pt('DEPNI', 'DEP')
    rt['unins_share'] = pt('DEPUNINS', 'DEP')
    rt['eq_assets'] = pt('EQ', 'ASSET')
    rt['coverage'] = [r(g(x, 'LNATRES') / (g(x, 'P9LNLS') + g(x, 'NALNLS')) * 100) if (g(x, 'P9LNLS') + g(x, 'NALNLS')) else None
                      for x in rows]
    # incremental loan-to-deposit ratio: new loans per dollar of new deposits over the past year
    inc = [None] * n
    for i in range(4, n):
        dl = g(rows[i], 'LNLSGR') - g(rows[i - 4], 'LNLSGR')
        dd = g(rows[i], 'DEP') - g(rows[i - 4], 'DEP')
        inc[i] = r(dl / dd * 100) if abs(dd) > 1 else None
    rt['ldr_inc'] = inc
    lv['dloans4'] = [None] * 4 + [r(g(rows[i], 'LNLSGR') - g(rows[i - 4], 'LNLSGR'), 1) for i in range(4, n)]
    lv['ddep4'] = [None] * 4 + [r(g(rows[i], 'DEP') - g(rows[i - 4], 'DEP'), 1) for i in range(4, n)]
    counts = [x.get('count') for x in rows]
    return {'dates': dates, 'lv': lv, 'rt': rt, 'banks': counts}


# ---------------------------------------------------------------- FRED
def fred(sid, key, freq=None):
    q = {'series_id': sid, 'observation_start': START, 'file_type': 'json', 'api_key': key}
    if freq:
        q.update({'frequency': freq, 'aggregation_method': 'avg'})
    obs = json.loads(http_get('https://api.stlouisfed.org/fred/series/observations?' + urllib.parse.urlencode(q),
                              tries=2, timeout=40)).get('observations') or []
    return [[o['date'], float(o['value'])] for o in obs if str(o.get('value', '')).strip() not in ('.', '', 'NA')]


def state_hpi(key):
    out = {}
    for st in ABBR:
        try:
            s = fred(f'{st}STHPI', key)
        except Exception:
            continue
        if len(s) > 4:
            out[st] = {'yoy': r((s[-1][1] / s[-5][1] - 1) * 100, 2), 'y5': r((s[-1][1] / s[-21][1] - 1) * 100, 1) if len(s) > 20 else None,
                       'date': s[-1][0]}
        time.sleep(0.4)
    return out


# ---------------------------------------------------------------- NY Fed household debt
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}


def xlsx_sheets(blob):
    z = zipfile.ZipFile(io.BytesIO(blob))
    shared = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
            shared.append(''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])))
    rels = {x.get('Id'): x.get('Target') for x in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    out = {}
    for s in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', NS):
        t = rels[s.get('{%s}id' % NS['r'])].lstrip('/')
        t = t if t.startswith('xl/') else 'xl/' + t
        rows = []
        for row in ET.fromstring(z.read(t)).iter('{%s}row' % NS['m']):
            o = {}
            for c in row.findall('m:c', NS):
                col = re.match(r'[A-Z]+', c.get('r')).group(0)
                v = c.find('m:v', NS)
                if v is None:
                    continue
                if c.get('t') == 's':
                    o[col] = shared[int(v.text)]
                else:
                    try:
                        o[col] = float(v.text)
                    except (TypeError, ValueError):
                        o[col] = v.text
            rows.append(o)
        out[s.get('name')] = rows
    return out


def hhdc_table(rows):
    """{column header: [[quarter end date, value], ...]} from a 'Page N Data' sheet."""
    qre = re.compile(r'^(\d\d):Q([1-4])$')
    data = [x for x in rows if isinstance(x.get('A'), str) and qre.match(x['A'].strip())]
    if not data:
        return {}
    cols = sorted({c for x in data for c in x if c != 'A'}, key=lambda c: (len(c), c))
    first = rows.index(data[0])
    head = {}
    for x in rows[:first][::-1]:  # the nearest row above the data that names the columns
        names = {c: str(x[c]).strip() for c in cols if isinstance(x.get(c), str) and x[c].strip()}
        if len(names) >= max(1, len(cols) - 1):
            head = names
            break
    out = {}
    for c in cols:
        name = head.get(c)
        if not name:
            continue
        ser = []
        for x in data:
            m = qre.match(x['A'].strip())
            y, q = 2000 + int(m.group(1)), int(m.group(2))
            v = x.get(c)
            if isinstance(v, float):
                ser.append([f'{y}-{[3, 6, 9, 12][q - 1]:02d}-01', round(v, 4)])
        out[name] = ser
    return out


def hhdc():
    today = dt.date.today()
    tried = []
    for back in range(0, 4):
        y, q = today.year, (today.month - 1) // 3 + 1
        q -= back
        while q < 1:
            q += 4
            y -= 1
        tag = f'{y}Q{q}'
        tried.append(tag)
        try:
            blob = http_get(HHDC.format(tag), tries=2, timeout=120)
        except Exception:
            continue
        if not blob.startswith(b'PK'):  # an unpublished quarter answers with a web page, not a workbook
            continue
        sh = xlsx_sheets(blob)
        pages = {}
        for n, rows in sh.items():
            m = re.match(r'Page (\d+) Data', n)
            if m:
                pages[int(m.group(1))] = hhdc_table(rows)
        keep = {'debt': pages.get(3, {}), 'accounts': pages.get(4, {}), 'newacc': pages.get(5, {}),
                'mtg_orig': pages.get(6, {}), 'limits': pages.get(10, {}), 'dq90': pages.get(12, {}),
                'new_dq30': pages.get(13, {}), 'new_dq90': pages.get(14, {}),
                'mtg_tr_cur': pages.get(15, {}), 'mtg_tr_late': pages.get(16, {}), 'fc_bk': pages.get(17, {})}
        return {'report': tag, 'pages': keep}
    raise RuntimeError('no NY Fed household debt workbook found for ' + ', '.join(tried))


# ---------------------------------------------------------------- CFPB
def cfpb():
    out = {}
    for name, f, col in (('inquiry', 'inq_data_CRC', 'inquiry_index'), ('tight', 'crt_data_CRC', 'tightness_index'),
                         ('orig_n', 'num_data_CRC', 'num'), ('orig_v', 'vol_data_CRC', 'vol')):
        txt = http_get(CFPB.format(f), timeout=60).decode('utf-8', 'replace')
        ser = []
        for row in csv.DictReader(io.StringIO(txt)):
            try:
                v = float(row[col])
            except (KeyError, ValueError, TypeError):
                continue
            if name == 'orig_n':
                v /= 1e6  # millions of accounts
            if name == 'orig_v':
                v /= 1e9  # $ billions of new credit limits
            ser.append([row['date'] + '-01', round(v, 3)])
        out[name] = ser
    return out


# ---------------------------------------------------------------- HMDA
ACTIONS = {'1': 'orig', '2': 'approved', '3': 'denied', '4': 'withdrawn', '5': 'incomplete', '6': 'purchased'}
PURPOSES = {'1': 'purchase', '31': 'refi', '32': 'cashout', '2': 'improve', '4': 'other', '5': 'na'}
LTYPES = {'1': 'conventional', '2': 'fha', '3': 'va', '4': 'usda'}


def hmda_year(y, states=True):
    """National counts and $ by action and purpose; loan type mix; and by state for originations/denials."""
    nat = json.loads(http_get(HMDA + f'nationwide/aggregations?years={y}&actions_taken=1,2,3,4,5,6&loan_purposes=1,2,31,32,4,5',
                              timeout=180))
    out = {'n': {}, 'type': {}, 'st': {}}
    for a in nat['aggregations']:
        out['n'].setdefault(ACTIONS[a['actions_taken']], {})[PURPOSES[a['loan_purposes']]] = [a['count'], round(a['sum'] / 1e9, 2)]
    lt = json.loads(http_get(HMDA + f'nationwide/aggregations?years={y}&actions_taken=1&loan_types=1,2,3,4', timeout=180))
    for a in lt['aggregations']:
        out['type'][LTYPES[a['loan_types']]] = [a['count'], round(a['sum'] / 1e9, 2)]
    if states:
        for st in ABBR:
            try:
                d = json.loads(http_get(HMDA + f'aggregations?years={y}&states={st}&actions_taken=1,2,3&loan_purposes=1',
                                        tries=2, timeout=120))
            except Exception:
                continue
            row = {}
            for a in d['aggregations']:
                row[ACTIONS[a['actions_taken']]] = [a['count'], round(a['sum'] / 1e9, 3)]
            out['st'][st] = row
            time.sleep(0.2)
    return out


def hmda(cache):
    have = cache.get('hmda', {})
    this = dt.date.today().year
    for y in range(2018, this + 1):
        ys = str(y)
        latest = y >= this - 2
        if ys in have and not latest:
            continue
        try:
            have[ys] = hmda_year(y)
        except Exception as e:
            if '400' in str(e) or '404' in str(e):
                continue  # not released yet
            log('Banking', f'HMDA {y}', 'FAILED', f'{type(e).__name__}: {e}')
    return have


# ---------------------------------------------------------------- FHFA National Mortgage Database
NMDB_FILES = {
    'new': 'nmdb-new-mortgage-statistics-national-census-areas-quarterly',
    'out': 'nmdb-outstanding-mortgage-statistics-national-census-areas-quarterly',
    'perf': 'nmdb-mortgage-performance-statistics-national-census-areas-quarterly',
}
NMDB_KEEP = {
    'new': ['TOT_ORIG', 'TOT_LOANAMT', 'AVE_INTRATE', 'AVE_LOANAMT', 'AVE_VANTAGESCR', 'AVE_DTI', 'AVE_LTV', 'PCT_FTHB',
            'PCT_REFI', 'PCT_CASHOUT', 'PCT_GOVERNMENT', 'PCT_ENTERPRISE', 'PCT_ARM', 'PCT_DTI_GE44', 'AVE_PAYMENT', 'AVE_PROPVAL'],
    'out': ['TOT_UPB', 'TOT_LOANS', 'AVE_INTRATE', 'PCT_INTRATE_LT_3', 'PCT_INTRATE_3_4', 'PCT_INTRATE_4_5',
            'PCT_INTRATE_5_6', 'PCT_INTRATE_GE_6', 'AVE_MTMLTV', 'PCT_MTMLTV_GT100', 'AVE_PAYMENT'],
    'perf': ['P3089DL', 'P90DL', 'PFORB', 'PFORECL'],
}
NMDB_MARKETS = {'All Mortgages': 'all', 'All Mortgages (Home Purchase)': 'purchase', 'All Mortgages (Refinance)': 'refi',
                'Enterprise Acquisitions': 'gse', 'Government / Non-Conventional': 'gov', 'Other Conventional Market': 'oth'}


def nmdb():
    out = {}
    for k, f in NMDB_FILES.items():
        z = zipfile.ZipFile(io.BytesIO(http_get(NMDB + f + '.zip', timeout=300)))
        name = next(n for n in z.namelist() if n.endswith('.csv'))
        res = {}
        with z.open(name) as fh:
            for row in csv.DictReader(io.TextIOWrapper(fh, 'utf-8', errors='replace')):
                if row['GEOLEVEL'] != 'National' or row['SERIESID'] not in NMDB_KEEP[k]:
                    continue
                mk = NMDB_MARKETS.get(row['MARKET'])
                if not mk or row.get('SUPPRESSED') == '1':
                    continue
                try:
                    v = float(row['VALUE1'])
                except (TypeError, ValueError):
                    continue
                y, q = int(row['YEAR']), int(row['QUARTER'])
                if y < 2005:
                    continue
                res.setdefault(row['SERIESID'], {}).setdefault(mk, []).append([f'{y}-{[3, 6, 9, 12][q - 1]:02d}-01', v])
        for s in res.values():
            for m in s.values():
                m.sort()
        out[k] = res
    return out


# ---------------------------------------------------------------- build
def load_cache():
    if os.path.exists(CACHE):
        with open(CACHE) as f:
            return json.load(f)
    return {}


def save_cache(c):
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    with open(CACHE, 'w') as f:
        json.dump(c, f, separators=(',', ':'))


def weekly(cache, name, fn, offline):
    """Use the archived copy unless it is a week old; on failure keep the archived copy."""
    t = cache.get('_t', {}).get(name, 0)
    age = (time.time() - t) / 86400
    if cache.get(name) and (offline or age < 7):
        return cache[name]
    if offline:
        return cache.get(name)
    try:
        v = fn()
        if not v:
            raise RuntimeError('nothing returned')
        cache[name] = v
        cache.setdefault('_t', {})[name] = time.time()
        log('Banking', name, 'ok')
    except Exception as e:
        log('Banking', name, 'FAILED' if name not in cache else 'STALE', f'{type(e).__name__}: {e}')
    return cache.get(name)


def build(offline=False, key=''):
    prev = C.read_json('banking.json')
    if offline and prev:
        return prev
    out = {'generated': C.now_utc().isoformat(timespec='seconds'), 'cfpbReport': CFPB_REPORT}
    try:
        out['fdic'] = build_fdic(fdic_totals())
        log('Banking', 'FDIC call reports', 'ok', f"{len(out['fdic']['dates'])} quarters to {out['fdic']['dates'][-1]}")
    except Exception as e:
        log('Banking', 'FDIC call reports', 'FAILED', f'{type(e).__name__}: {e}')
        if prev and prev.get('fdic'):
            out['fdic'] = prev['fdic']
    f = {}
    if key:
        for k, sid in FRED.items():
            try:
                f[k] = fred(sid, key, FRED_FREQ.get(k))
            except Exception as e:
                log('Banking', sid, 'FAILED', f'{type(e).__name__}: {e}')
                if prev and prev.get('fred', {}).get(k):
                    f[k] = prev['fred'][k]
            time.sleep(0.3)
    elif prev:
        f = prev.get('fred', {})
    out['fred'] = f
    cache = load_cache()
    if key:
        out['hpiState'] = weekly(cache, 'hpi_state', lambda: state_hpi(key), offline)
    else:
        out['hpiState'] = cache.get('hpi_state')
    out['hhdc'] = weekly(cache, 'hhdc', hhdc, offline)
    out['cfpb'] = weekly(cache, 'cfpb', cfpb, offline)
    out['nmdb'] = weekly(cache, 'nmdb', nmdb, offline)
    out['hmda'] = weekly(cache, 'hmda', lambda: hmda(cache), offline)
    try:
        out['ib'] = IB.build(IB.update(offline))
    except Exception as e:
        log('Banking', 'IB detail (SEC 10-K)', 'STALE', f'{type(e).__name__}: {e}')
        out['ib'] = (prev or {}).get('ib')
    save_cache(cache)
    return out
