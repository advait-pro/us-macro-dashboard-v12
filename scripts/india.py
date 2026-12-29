"""India: official figures for the country pages. Statistics ministry (MoSPI, api.mospi.gov.in), Reserve Bank of India web pages,
Controller General of Accounts, World Bank; no key needed. Each download is kept in archive/in/<name>.json.

python3 scripts/india.py               ask for everything
python3 scripts/india.py national,cga  only those parts
Not part of the daily update until the pages exist. The RBI's file server (rbidocs) refuses automated requests, so only
its ordinary web pages are read, slowly."""
import concurrent.futures as cf
import datetime as dt
import html
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

import common as C

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'archive', 'in')
API = 'https://api.mospi.gov.in/api/'
RBI = 'https://www.rbi.org.in/Scripts/'
CGA = 'https://cga.nic.in/writereaddata/MonthAccount/'
PLAIN = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
FAILED = []
NOW = dt.date.today()


def text(url, timeout=60):
    r = C.http_get(url, headers=PLAIN, timeout=timeout)
    return r if isinstance(r, str) else r.decode('utf-8', 'replace')


def ask(path, **q):
    """Every record of one MoSPI table (100 or 200 a page). Raises if the record count does not match what the service says."""
    size = 100 if path == 'cpi/getCPIData' else 200

    def page(n):
        for k in range(3):
            try:
                o = json.loads(text(API + path + '?' + urllib.parse.urlencode(dict(q, limit=size, page=n))))
                if not o.get('data') and o.get('message'):
                    raise ValueError(o['message'])
                return o
            except Exception:
                if k == 2:
                    raise
                time.sleep(2)
    o = page(1)
    m = o.get('meta_data') or o.get('meta') or {}
    rows, pages = list(o.get('data') or []), int(m.get('totalPages') or 1)
    if pages > 60:
        raise ValueError(f'{path}: {pages} pages, narrow it')
    for n in range(2, pages + 1):
        rows += page(n)['data']
    if m.get('totalRecords') and len(rows) != int(m['totalRecords']):
        raise ValueError(f"{path}: {len(rows)} of {m['totalRecords']} records")
    if not rows:
        raise ValueError(f'{path}: empty')
    return pack(rows)


def pack(rows):
    """Columns once, constant columns apart: a fifth of the size"""
    cols = list(rows[0])
    same = {c: rows[0].get(c) for c in cols if len({json.dumps(r.get(c)) for r in rows}) == 1}
    cols = [c for c in cols if c not in same]
    return {'same': same, 'cols': cols, 'rows': [[r.get(c) for c in cols] for r in rows]}


def many(jobs, workers=3):
    def go(j):
        name, path, q = j
        try:
            return name, ask(path, **q)
        except Exception as e:
            FAILED.append(name)
            print(f'FAILED {name}: {type(e).__name__}: {str(e)[:120]}')
            return name, None
    with cf.ThreadPoolExecutor(workers) as ex:
        return {k: v for k, v in ex.map(go, jobs) if v}


def part(name, fn):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, name + '.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    new = fn()
    if not new:
        return old
    out = {**{k: v for k, v in old.items() if k not in ('asked',)}, **new, 'asked': NOW.isoformat()}
    json.dump(out, open(p, 'w'), ensure_ascii=False, separators=(',', ':'))
    return out


def f_national():
    """Output by industry and spending, quarterly and yearly (2011-12 and 2022-23 base years)"""
    J = []
    for base in ('2022-23', '2011-12'):
        for f, n in ((2, 'q'), (1, 'a')):
            for i in range(1, 23):
                if f == 2 and i in (3, 4, 6, 7, 8, 16, 17, 18, 19, 20):
                    continue
                J.append((f'{n}{i}_{base[:4]}', 'nas/getNASData', dict(base_year=base, series='Current', frequency_code=f, indicator_code=i)))
    return many(J)


def f_prices():
    """Consumer prices by state (all items) and by group for India; wholesale prices, main groups"""
    J = [(f'state{y}', 'cpi/getCPIIndex', dict(base_year=2012, series='Current', year=y, group_code=0)) for y in range(2013, 2026)]
    J += [(f'group{y}', 'cpi/getCPIIndex', dict(base_year=2012, series='Current', year=y, state_code=99)) for y in range(2013, 2026)]
    J += [(f'wpi{y}', 'wpi/getWpiRecords', dict(base_year='2022-23', year=y, major_group_code=1000000000)) for y in range(2023, NOW.year + 1)]
    J += [(f'wpiold{y}', 'wpi/getWpiRecords', dict(base_year='2011-12', year=y, major_group_code=1000000000)) for y in range(2012, 2026)]
    return many(J)


def f_newprices():
    """Consumer prices on the 2024 base, all items, India and every state"""
    out = many([(f'new{y}', 'cpi/getCPIData', dict(base_year=2024, series='Current', year=y, division_code=0)) for y in range(2025, NOW.year + 1)]
               + [(f'back{y}', 'cpi/getCPIData', dict(base_year=2024, series='Back', year=y)) for y in range(2013, 2025)])
    # by kind of spending, all India: one request a month, keeping divisions, groups and classes and leaving out single items
    months = [(y, m) for y in range(2025, NOW.year + 1) for m in range(1, 13) if (y, m) < (NOW.year, NOW.month)]
    kinds = many([(f'kind{y}-{m:02d}', 'cpi/getCPIData', dict(base_year=2024, series='Current', year=y, month_code=m, state_code=1, sector_code=3)) for y, m in months])
    for k, t in kinds.items():
        c = t['cols']
        i = [c.index(x) if x in c else None for x in ('code', 'index', 'inflation')]
        nm = [c.index(x) for x in ('class', 'group', 'division') if x in c]
        out[k] = {(r[i[0]] or '0'): [next(r[n] for n in nm if r[n]), r[i[1]], None if i[2] is None else r[i[2]]] for r in t['rows'] if len(r[i[0]] or '0') <= 6 and 'sub_class' in c and not r[c.index('sub_class')] and not r[c.index('item')]}
    return out


def f_industry():
    return many([(f'iip{b[:4]}_{y}', 'iip/getIIPMonthly', dict(base_year=b, year=y)) for b, ys in (('2011-12', range(2012, 2026)), ('2022-23', range(2023, NOW.year + 1))) for y in ys])


def f_external():
    """The RBI's external tables as the statistics ministry carries them"""
    T = {4: 'bopq', 8: 'bopkey', 9: 'invisibles', 11: 'direction', 12: 'trademonth', 22: 'bopshare', 27: 'debtq', 28: 'rbidollar', 33: 'rupee', 40: 'nri', 42: 'oiltrade', 44: 'exports', 46: 'imports', 47: 'reserves'}
    return many([(n, 'rbi/getRbiRecords', dict(sub_indicator_code=c)) for c, n in T.items()])


def f_people():
    G = {1: 'population', 2: 'sexratio', 4: 'agemix', 10: 'fertility', 15: 'infant', 16: 'infantstate', 18: 'lifeyear', 19: 'lifestate', 21: 'maternal', 55: 'literacy'}
    J = [(n, 'gender/getGenderRecords', dict(indicator_code=c)) for c, n in G.items()]
    J += [(f'nfhs{c}', 'nfhs/getNfhsRecords', dict(indicator_code=c)) for c in (1, 3, 4, 14)]
    J += [(f'spend{c}', 'hces/getHcesRecords', dict(indicator_code=c)) for c in (1, 3, 9)]
    J += [('rain', 'env/getEnvStatsRecords', dict(indicator_code=3))]
    return many(J)


def f_jobs():
    J = [(f'm{c}', 'plfs/getData', dict(indicator_code=c, frequency_code=3)) for c in (1, 2, 3)]
    J += [(f'q{c}', 'plfs/getData', dict(indicator_code=c, frequency_code=2)) for c in (1, 2, 3)]
    return many(J)


HANDBOOK = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 16, 17, 23, 25, 29, 32, 35, 36, 39, 40, 41, 42, 43, 44, 49, 50, 53, 54, 56, 62, 63, 58, 59, 68, 85, 86, 87, 89, 90, 91, 93, 94, 96, 98, 99, 100, 101, 103, 104, 105, 106, 107, 113, 115, 119, 128, 130, 134, 139, 143, 144, 145, 149, 162, 163, 165, 166, 167, 174, 175, 177, 178, 181, 183, 186, 187, 189, 190, 191, 193, 195, 203, 205, 207, 208, 210, 211, 226, 227, 237, 238, 239, 240, 241, 244, 245]


def links(s):
    L = re.findall(r'(?is)<a[^>]+href=["\']?((?:PublicationsView|BS_ViewBulletin)\.aspx\?[Ii]d=\d+)[^>]*>(.*?)</a>', s)
    return [(h, clean(t)) for h, t in L]


def clean(x):
    return html.unescape(re.sub(r'\s+', ' ', re.sub('<[^>]+>', ' ', x))).strip()


def tables(s):
    out = []
    for tb in re.findall(r'(?is)<table[^>]*class="?tablebg"?[^>]*>(.*?)</table>', s):
        rows = []
        for r in re.findall(r'(?is)<tr[^>]*>(.*?)(?=<tr|$)', tb):
            c = []
            for a, x in re.findall(r'(?is)<t[dh]([^>]*)>(.*?)(?=<t[dh]|</tr|$)', r):
                sp = re.search(r'colspan=["\']?(\d+)', a)
                c += [clean(x)] + [''] * (int(sp[1]) - 1 if sp else 0)
            if any(c):
                rows.append(c)
        if rows:
            out.append(rows)
    return out


def f_rbi():
    """Handbook of Statistics on Indian Economy (chosen tables) and every table of the latest monthly Bulletin, as printed"""
    J = []
    for h, t in links(text(RBI + 'AnnualPublications.aspx?head=Handbook%20of%20Statistics%20on%20Indian%20Economy')):
        m = re.match(r'Table (\d+)', t)
        if m and int(m[1]) in HANDBOOK:
            J.append((f'h{m[1]}', h, t))
    for h, t in links(text(RBI + 'BS_ViewBulletin.aspx')):
        m = re.match(r'(\d+)\s*(?:\(?([a-zA-Z])\)?)?[. ]', t)
        if m and not re.match(r'\d{4}', t):
            J.append((f"b{m[1]}{(m[2] or '').lower()}", h, t))

    def go(j):
        k, h, t = j
        try:
            T = tables(text(RBI + h))
            time.sleep(.7)
            if not T:
                raise ValueError('no table on the page')
            return k, {'title': t, 'url': RBI + h, 'tables': T}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED rbi {k}: {type(e).__name__}: {str(e)[:100]}')
            return k, None
    with cf.ThreadPoolExecutor(3) as ex:
        return {k: v for k, v in ex.map(go, J) if v}


CGA_ROWS = {'revenue': 'Revenue Receipts', 'tax': 'Tax Revenue (Net)', 'nontax': 'Non-Tax Revenue', 'nondebt': 'Non-Debt Capital Receipts', 'receipts': 'Total Receipts', 'revexp': 'Revenue Expenditure', 'interest': 'Interest Payments', 'capex': 'Capital Expenditure', 'spending': 'Total Expenditure', 'deficit': 'Fiscal Deficit', 'revdeficit': 'Revenue Deficit', 'primary': 'Primary Deficit'}


def printed_pair(x):
    """[budget, actual] from '2 674661 2623264 98.1% (97.8%)'. The pages have stray spaces inside numbers, so a pair is
    accepted only if it gives the percentage printed next to it."""
    m = re.search(r'(-?\d+(?:\.\d+)?)\s*%', x)
    if not m:
        return None
    w = re.findall(r'-?\d+(?:\.\d+)?', re.sub(r'\([^)]*\)', ' ', x[:m.start()]).replace(',', ''))
    for i in range(1, len(w)):
        a, b = float(''.join(w[:i])), float(''.join(w[i:]))
        if a and abs(b / a * 100 - float(m[1])) <= .6:
            return [round(a), round(b)]
    return None


def f_cga():
    """Union government accounts: running total since April and the year's budget, crore rupees"""
    def go(ym):
        y, m = ym
        fy = y if m >= 4 else y - 1
        u = f'{CGA}{m}{y}/DATA{fy % 100:02d}{(fy + 1) % 100:02d}.htm'
        try:
            t = clean(re.sub(r'(?is)<(script|style|xml).*?</\1>', ' ', text(u)))
        except Exception as e:
            return None if '404' in str(e) else print(f'cga {m}/{y}: {str(e)[:80]}')
        i = t.upper().find('ACCOUNTS AT A GLANCE')
        t, row = t[max(i, 0):], {}
        for k, n in CGA_ROWS.items():
            # the figures after the row's own label, up to the next label: budget (revised budget in March), then actual
            hit = re.search(r'(?<!Non-)(?<!Capital )\b' + re.escape(n).replace(r'\ ', r'\s*') + r'\s*((?:\([^)]*\)\s*|[-\d.,%\s])+)', t)
            v = hit and printed_pair(hit[1])
            if v:
                row[k] = v
        if all(k in row for k in ('spending', 'receipts', 'deficit')) and abs(row['spending'][1] - row['receipts'][1] - row['deficit'][1]) > 3:
            return print(f'cga {m}/{y}: spending less receipts is not the printed deficit, left out')
        return (f'{y}-{m:02d}', row) if len(row) >= 8 else print(f'cga {m}/{y}: only {len(row)} rows read')
    want = [(y, m) for y in range(2015, NOW.year + 1) for m in range(1, 13) if (y, m) < (NOW.year, NOW.month)]
    with cf.ThreadPoolExecutor(4) as ex:
        got = dict(x for x in ex.map(go, want) if x)
    return {'months': got} if got else None


def f_world():
    I = {'population': 'SP.POP.TOTL', 'old': 'SP.POP.65UP.TO.ZS', 'young': 'SP.POP.0014.TO.ZS', 'fertility': 'SP.DYN.TFRT.IN', 'life': 'SP.DYN.LE00.IN', 'urban': 'SP.URB.TOTL.IN.ZS', 'migration': 'SM.POP.NETM', 'remittances': 'BX.TRF.PWKR.CD.DT', 'fdi': 'BX.KLT.DINV.CD.WD', 'birth': 'SP.DYN.CBRT.IN', 'death': 'SP.DYN.CDRT.IN', 'health': 'SH.XPD.CHEX.GD.ZS', 'gini': 'SI.POV.GINI'}
    out = {}
    for k, i in I.items():
        try:
            o = json.loads(text(f'https://api.worldbank.org/v2/country/IND/indicator/{i}?format=json&per_page=90'))
            out[k] = {x['date'] + '-01-01': x['value'] for x in reversed(o[1]) if x['value'] is not None}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED world {k}: {str(e)[:100]}')
    return out


# Handbook of Statistics on Indian States, 2024-25 edition (Dec 11, 2025). The November 2026 edition prints no figures on its
# web pages, only file links on a server that refuses automated requests, so the last edition with full pages is used.
STATEBOOK = {'enrol': 'Gross Enrolment Ratio', 'birth': 'Birth Rate', 'death': 'Death Rate', 'infant': 'Infant Mortality Rate', 'fertility': 'Total Fertility Rate', 'life': 'Life Expectancy', 'unrural': 'Unemployment Rate.*Rural', 'unurban': 'Unemployment Rate.*Urban',
             'poverty': 'Multi-?dimensional Poverty', 'tourists': 'Domestic Tourist', 'doctors': 'Doctors', 'beds': 'Hospitals and Beds', 'healthspend': 'Public Expenditure on Health',
             'percapita': 'Per Capita Net State Domestic Product \\(Current', 'percapitareal': 'Per Capita Net State Domestic Product \\(Constant', 'gsdp': 'Gross State Domestic Product \\(Current', 'gsdpreal': 'Gross State Domestic Product \\(Constant', 'gsva': 'Gross State Value Added \\(Current',
             'agri': 'Gross State Value Added.*Agriculture \\(Current', 'manu': 'Gross State Value Added.*Manufacturing \\(Current', 'constr': 'Gross State Value Added.*Construction \\(Current', 'ind': 'Gross State Value Added.*Industry \\(Current', 'fin': 'Gross State Value Added.*Financial Services \\(Current', 'serv': 'Gross State Value Added.*Activity - Services \\(Current',
             'grain': 'Production of Total Foodgrains', 'rain': 'Annual Rainfall', 'sdg': 'Sustainable Development', 'water': 'Ground Water', 'cpi': 'Inflation \\(CPI\\) - General', 'cpifood': 'Inflation \\(CPI\\) - Food', 'wageconstr': 'Construction Workers', 'wagefarm': 'General Agricultural', 'factoryworkers': 'Number of Workers', 'power': 'Per Capita Availability of Power', 'renewable': 'Renewable Power', 'highways': 'National Highways', 'phones': 'Telephones',
             'branches': 'Offices of Scheduled Commercial', 'cdratio': 'Credit-Deposit Ratio of Scheduled.*Sanction', 'deposits': 'Deposits of Scheduled Commercial', 'credit': 'State-wise Credit of Scheduled Commercial', 'personal': 'Personal Loans by',
             'deficit': 'Gross Fiscal Deficit', 'revdeficit': 'Revenue Deficit', 'revexp': 'Revenue Expenditure', 'primary': 'Primary Deficit', 'owntax': 'Own Tax Revenue', 'nontax': 'Own Non-?\\s?Tax Revenue', 'interest': 'Interest Payments', 'pension': 'State-wise Pension', 'capreceipts': 'Capital Receipts', 'capexp': 'State-wise Capital Expenditure', 'capoutlay': 'Capital Outlay', 'social': 'Social Sector Expenditure', 'liabilities': 'Outstanding Liabilities', 'marketborrow': 'Market Borrowings of State', 'exports': 'State-wise Exports'}
STATEBOOK_AT = range(23450, 23640)


def f_states():
    """The RBI's tables by state, as printed. Kept only if the page holds the figures, not just the title."""
    def go(i):
        for k in range(2):
            try:
                s = text(RBI + f'PublicationsView.aspx?id={i}')
                time.sleep(.6)
                T = [t for t in tables(s) if len(t) > 8 and any(sum(bool(c) for c in r) > 2 for r in t)]
                m = re.search(r'Table\s*(\d+)\s*:?\s*([^<\']{5,140})', re.sub(r'(?i)<br\s*/?>', ' ', s))
                return i, (clean(m[0]) if m else ''), T
            except Exception as e:
                if k:
                    print(f'FAILED states {i}: {type(e).__name__}: {str(e)[:100]}')
        return i, '', []
    with cf.ThreadPoolExecutor(3) as ex:
        got = list(ex.map(go, STATEBOOK_AT))
    out = {}
    for k, pat in STATEBOOK.items():
        hit = [(i, t, T) for i, t, T in got if T and re.search(pat, t)]
        if len(hit) != 1:
            hit = [h for h in hit if re.search(r'Table \d+: ?(State-wise )?(' + pat + ')', h[1])] or hit
        if len(hit) == 1:
            i, t, T = hit[0]
            out[k] = {'title': t, 'url': RBI + f'PublicationsView.aspx?id={i}', 'tables': T}
        else:
            FAILED.append(k)
            print('FAILED states', k, [h[1][:70] for h in hit])
    return out


POLICY_YEARS = range(2019, NOW.year + 2)  # the page is filed by the year a financial year ends


def f_policy():
    """Every monetary policy statement since April 2018 with the sentences that give the RBI's own projections"""
    u = RBI + 'Annualpolicy.aspx'
    s = text(u)
    base = {m[1]: m[2] for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', s)}
    ids = {}
    for y in POLICY_YEARS:
        body = urllib.parse.urlencode({**base, 'hdnYear': str(y), 'UsrFontCntr$btn': ''}).encode()
        t = urllib.request.urlopen(urllib.request.Request(u, data=body, headers=PLAIN), timeout=60).read().decode('utf-8', 'replace')
        for p, name in re.findall(r'(?is)<a[^>]+href=["\']?[^"\' >]*BS_PressReleaseDisplay\.aspx\?prid=(\d+)[^>]*>(.*?)</a>', t):
            if not re.search('Minutes|Transcript', name):
                ids[int(p)] = clean(name)
        time.sleep(.7)

    old = json.load(open(os.path.join(OUT, 'policy.json'))) if os.path.exists(os.path.join(OUT, 'policy.json')) else {}
    ids = {p: n for p, n in ids.items() if str(p) not in old or (p > 60000 and 'msf' not in old[str(p)])}  # a statement does not change once it is out

    def go(p):
        try:
            s = clean(re.sub(r'(?is)<(script|style).*?</\1>', ' ', text(RBI + f'BS_PressReleaseDisplay.aspx?prid={p}')))
            time.sleep(.7)
            d = re.search(r'Date\s*:\s*([A-Z][a-z]{2} \d{1,2}, 20\d\d)', s)
            S = re.split(r'(?<=[a-z\)])\.\s+(?=[A-Z0-9])|;\s+(?=and the risks)', s)
            keep = [x.strip()[:900] for x in S if re.search(r'project|revis', x) and re.search(r'Q[1-4]|20\d\d-\d\d', x) and re.search('GDP|CPI|inflation', x) and 'per cent' in x]
            o = {'date': d and d[1], 'name': ids[p], 'say': keep}
            for k, n in (('sdf', r'standing deposit facility'), ('msf', r'marginal standing facility')):  # the rates announced around the repo rate
                x = re.search(n + r'(?:(?!per cent|standing).){0,120}?(\d\.\d{1,2}) per cent', s, re.I)
                if x:
                    o[k] = float(x[1])
            return p, o
        except Exception as e:
            FAILED.append(str(p))
            print(f'FAILED policy {p}: {str(e)[:100]}')
            return p, None
    with cf.ThreadPoolExecutor(3) as ex:
        return {str(p): v for p, v in ex.map(go, sorted(ids)) if v and v['say']}


def f_work():
    """Labour force survey, yearly by state: rates since 2017-18, industry and kind of work since 2022, earnings"""
    J, all_ = [], dict(frequency_code=1, gender_code=3, sector_code=3)
    for c, n in ((1, 'part'), (2, 'work'), (3, 'unemp')):
        for t in (1, 2):
            for g in (1, 2, 3):
                J.append((f'{n}{t}_{g}', 'plfs/getData', dict(all_, indicator_code=c, year_type_code=t, age_code=1, gender_code=g)))
    J += [(f'mix{k}', 'plfs/getData', dict(all_, indicator_code=4, industry_section_code=k)) for k in range(2, 23)]
    J += [(f'kind{k}', 'plfs/getData', dict(all_, indicator_code=4, broad_status_employment_code=k)) for k in (1, 2, 3, 4, 5)]
    J += [(f'earn{c}_{t}', 'plfs/getData', dict(all_, indicator_code=c, year_type_code=t)) for c in (6, 7, 8) for t in (1, 2)]
    return many(J)


MARKET = {'NIFTY50': '^NSEI', 'SENSEX': '^BSESN', 'NIFTYBANK': '^NSEBANK', 'NIFTYIT': '^CNXIT', 'NIFTYAUTO': '^CNXAUTO', 'NIFTYPHARMA': '^CNXPHARMA', 'NIFTYFMCG': '^CNXFMCG', 'NIFTYMETAL': '^CNXMETAL', 'NIFTYENERGY': '^CNXENERGY', 'NIFTYREALTY': '^CNXREALTY', 'NIFTY500': '^CRSLDX', 'VIX': '^INDIAVIX', 'USDINR': 'INR=X', 'EURINR': 'EURINR=X', 'GBPINR': 'GBPINR=X'}


def f_markets():
    """Ten years of daily closes (Yahoo Finance, unofficial)"""
    out = {}
    for k, y in MARKET.items():
        try:
            r = C.get_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(y)}?range=10y&interval=1d', tries=2, timeout=40)['chart']['result'][0]
            bars = C.daily_bars(r)  # finished sessions, with closes Yahoo blanks overnight filled in
            out[k] = {d: round(c, 4) for d, c, _ in (C.fx_ends(y, bars) if y.endswith('=X') else bars)}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED markets {k}: {str(e)[:100]}')
    C.save_closes()
    return out


OECD = {'house': ('OECD.ECO.MPD,DSD_AN_HOUSE_PRICES@DF_HOUSE_PRICES,1.0/IND.Q..', {'HPI': 'nominal', 'RHP': 'real'}),
        'cli': ('OECD.SDD.STES,DSD_STES@DF_CLI,4.1/IND.M.......', {('LI', 'AA'): 'lead', ('BCICP', 'AA'): 'business', ('CCICP', 'AA'): 'consumer'}),
        'fin': ('OECD.SDD.STES,DSD_STES@DF_FINMARK,4.0/IND.M.......', {'IRLT': 'long', 'IR3TIB': 'short', 'IRSTCI': 'call', 'CCRE': 'reer', 'SHARE': 'shares'})}


def f_oecd():
    """House prices, leading indicator, confidence and interest rates as the OECD carries them"""
    import csv
    import io
    out = {}
    for k, (path, want) in OECD.items():
        try:
            for r in csv.DictReader(io.StringIO(text(f'https://sdmx.oecd.org/public/rest/data/{path}?startPeriod=2000&format=csv&dimensionAtObservation=AllDimensions'))):
                n = want.get(r['MEASURE']) or want.get((r['MEASURE'], r.get('ADJUSTMENT')))
                if n and r['OBS_VALUE']:
                    p = r['TIME_PERIOD']
                    d = f"{p[:4]}-{int(p[6]) * 3 - 2:02d}-01" if 'Q' in p else p + '-01'
                    out.setdefault(n, {})[d] = round(float(r['OBS_VALUE']), 4)
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED oecd {k}: {str(e)[:100]}')
    return {k: dict(sorted(v.items())) for k, v in out.items()}


HOMES = ['62283', '62833', '63436', '64079']  # press releases on the house price index; later ones are found on the list of the month's releases


def f_homes():
    """The all-India house price index (2022-23 = 100, 18 cities) from the Reserve Bank's press releases, fresher than the OECD's copy"""
    p = os.path.join(OUT, 'homes.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    t = text(RBI + 'BS_PressReleaseDisplay.aspx')
    ids = HOMES + re.findall(r'prid=(\d+)[^>]*>\s*All-India House Price Index', t)
    out = {}
    for i in dict.fromkeys(ids):
        if i in old:
            continue
        s = clean(re.sub(r'(?is)<(script|style).*?</\1>', ' ', text(RBI + f'BS_PressReleaseDisplay.aspx?prid={i}')))
        time.sleep(.7)
        s = s[s.find('Highlights'):]
        q = re.search(r'Q([1-4]):(20\d\d)-\d\d', s)
        v = re.search(r'(?:stood at|rose to|fell to|declined to|decreased to|increased to) (\d{2,3}\.\d+)', s)
        g = re.search(r'(?:annual growth of|registered as|grew by|increased by) (\d+\.\d+) per cent(?: \(y-o-y\)| year-on-year| in Q\d:\d{4}-\d\d, (?:compared|same|as compared))', s)
        if q and v:
            m = {1: 4, 2: 7, 3: 10, 4: 1}[int(q[1])]
            out[i] = {'date': f'{int(q[2]) + (m == 1)}-{m:02d}-01', 'index': float(v[1]), 'yoy': float(g[1]) if g else None}
    return out or ({'checked': len(old)} if old else {})


BACK = {'liquidity': 'Liquidity Operations by RBI', 'credit': 'Deployment of (Gross )?(Non-food )?Bank Credit by Major', 'payments': 'Payment System Indicators', 'remit': 'Liberalised Remittance', 'cpi': r'Consumer Price Index \(Base: 2024=100\): Combined',
        'banks': r'Business in India', 'commercial': r'Outstanding Credit to Commercial Sector',
        'reserves': r'Foreign Exchange Reserves', 'reservemoney': r'Reserve Money.*Components', 'money': r'Money Stock Measures',
        'dollars': r'Purchase of U\.?S\.? Dollar', 'nri': r'Non-Resident Deposits'}
NEW = {'cpi': '2026-03', 'banks': '2026-05', 'commercial': '2026-05', **{k: '2025-07' for k in ('reserves', 'reservemoney', 'money', 'dollars', 'nri')}}  # tables that only exist from a certain issue


def f_bulletins(years=None):
    """Four monthly tables from every Bulletin since January 2021: each issue prints only the latest few months"""
    u = RBI + 'BS_ViewBulletin.aspx'
    s = text(u)
    base = {m[1]: m[2] for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', s)}
    p = os.path.join(OUT, 'bulletins.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    now = f'{NOW.year}-{NOW.month:02d}'
    want = [f'{y}-{m:02d}' for y in (years or range(2021, NOW.year + 1)) for m in range(1, 13) if f'{y}-{m:02d}' <= now]

    def lacks(k):
        return [n for n in BACK if n not in (old.get(k) or {}) and k >= NEW.get(n, '')]

    def go(k):
        try:
            y, m = k.split('-')
            body = urllib.parse.urlencode({**base, 'hdnYear': y, 'hdnMonth': str(int(m)), 'UsrFontCntr$btn': ''}).encode()
            t = urllib.request.urlopen(urllib.request.Request(u, data=body, headers=PLAIN), timeout=60).read().decode('utf-8', 'replace')
            time.sleep(.6)
            o = dict(old.get(k) or {})
            for h, name in links(t):
                for n, pat in BACK.items():
                    if n in lacks(k) and re.search(pat, name) and n not in o:
                        T = tables(text(RBI + h))
                        time.sleep(.6)
                        if T:
                            o[n] = {'title': name, 'url': RBI + h, 'tables': T}
            return k, o
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED bulletins {k}: {str(e)[:100]}')
            return k, None
    with cf.ThreadPoolExecutor(3) as ex:
        return {k: v for k, v in ex.map(go, [k for k in want if lacks(k)]) if v}


def f_nbfc():
    """Non-bank lenders: the NBFC chapter of each year's Report on Trend and Progress of Banking, and the Bulletin's yearly review of the sector.
    Both are found by title, so next year's are picked up on their own"""
    p = os.path.join(OUT, 'nbfc.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    out = {}

    def page(u, **k):
        s = text(u)
        base = {m[1]: m[2] for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', s)}
        body = urllib.parse.urlencode({**base, **k, 'UsrFontCntr$btn': ''}).encode()
        time.sleep(.6)
        return urllib.request.urlopen(urllib.request.Request(u, data=body, headers=PLAIN), timeout=60).read().decode('utf-8', 'replace')

    def keep(k, h, title):
        if k in old:
            return
        T = [x for x in tables(text(RBI + h)) if len(x) > 3]
        time.sleep(.6)
        if T:
            out[k] = {'title': title, 'url': RBI + h, 'tables': T}
    u = RBI + 'AnnualPublications.aspx?head=Trend%20and%20Progress%20of%20Banking%20in%20India'
    for y in range(2019, NOW.year + 1):
        if f'report{y}' in old:
            continue
        for h, name in links(page(u, hdnYear=str(y))):
            if re.search(r'^(?:Chapter [IVX]+\W+)?Non-?\s?Banking Financial Institutions', name, re.I):
                keep(f'report{y}', h, name)
                break
    u = RBI + 'BS_ViewBulletin.aspx'
    for y, m in [(NOW.year - (NOW.month - i <= 0), (NOW.month - i - 1) % 12 + 1) for i in range(4)]:  # the last four issues
        for h, name in links(page(u, hdnYear=str(y), hdnMonth=str(m))):
            if re.search(r'NBFC|Non-?\s?Banking Financ', name) and re.search(r'review|performance', name, re.I):
                keep('review' + re.search(r'\d+$', h)[0], h, name)
    return out or ({'checked': len(old)} if old else {})


VAHAN = 'https://ckandev.indiadataportal.com/api/3/action/'  # India Data Portal's copy of the VAHAN register, Open Data Commons Attribution License
VSET = {'cat': 'f9381a4d-7fc9-4a13-8e11-31e5790c2bc7', 'fuel': 'c9d109c7-8190-4a67-8166-0be1487db419', 'class': 'cc32d3e2-7ea3-4b6b-94ab-85e57f6a0a3a', 'maker': 'fdbcf474-cef2-474c-993f-00c18134bfc8'}
COPY = 'HR207'  # an inspection centre in Haryana whose rows repeat the whole country's registrations up to May 2024


def f_vehicles():
    """Vehicle registrations by month from the VAHAN register: by class, fuel and maker for India, and by class for every state"""
    def sql(q):
        r = json.loads(text(VAHAN + 'datastore_search_sql?' + urllib.parse.urlencode({'sql': q}), 100))['result']
        if r.get('records_truncated'):
            raise ValueError('cut short')
        return r['records']
    w = f"WHERE rto_code <> '{COPY}'"
    out = {}
    for k, f in (('class', 'registration_type'), ('fuel', 'registration_type'), ('maker', 'registration_type')):
        rows = {}
        for r in sql(f'SELECT date d, {f} t, sum(registrations) n FROM "{VSET[k]}" {w} ' + ("AND date >= '2025-01-01' " if k == 'maker' else '') + 'GROUP BY 1, 2'):
            rows.setdefault(r['t'], {})[r['d'][:7]] = int(r['n'])
        out[k] = {n: dict(sorted(v.items())) for n, v in rows.items()}
    st = {}
    for y in range(2022, NOW.year + 1):  # year by year: the portal cuts an answer at 32,000 rows
        for r in sql(f'SELECT date d, state_name s, registration_type t, sum(registrations) n FROM "{VSET["class"]}" {w} AND date >= \'{y}-01-01\' AND date <= \'{y}-12-31\' GROUP BY 1, 2, 3'):
            o = st.setdefault(r['s'], {}).setdefault(r['t'], {})
            o[r['d'][:7]] = int(r['n'])
    out['states'] = st
    return out


def f_auctions():
    """Yields set at the Reserve Bank's sales of Treasury bills and central government bonds since January 2025, from its press releases"""
    p = os.path.join(OUT, 'auctions.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    u, t0 = RBI + 'BS_PressReleaseDisplay.aspx', time.time()
    s = text(u)
    base = {m[1]: m[2] for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', s)}
    now, out, read = f'{NOW.year}-{NOW.month:02d}', {}, set(old.get('months') or [])
    last = f'{NOW.year - (NOW.month == 1)}-{(NOW.month - 2) % 12 + 1:02d}'
    months = [f'{y}-{m:02d}' for y in range(2025, NOW.year + 1) for m in range(1, 13) if f'{y}-{m:02d}' <= now]
    for k in reversed(months):
        if (k in read and k < last) or time.time() - t0 > 150:  # this month and last are looked at again; older ones once
            continue
        y, m = k.split('-')
        body = urllib.parse.urlencode({**base, 'hdnYear': y, 'hdnMonth': str(int(m)), 'UsrFontCntr$btn': ''}).encode()
        t = urllib.request.urlopen(urllib.request.Request(u, data=body, headers=PLAIN), timeout=60).read().decode('utf-8', 'replace')
        ok = True
        for i, name in re.findall(r'prid=(\d+)[^>]*>\s*(.*?)</a>', t, re.S):
            name = clean(name)
            if i in old or not re.search(r'cut-?\s?off', name, re.I) or not re.search(r'T-Bill|Treasury Bill|Government Stock|Government of India', name, re.I) or re.search('State|SDL|Switch', name):
                continue
            time.sleep(.5)
            try:
                T = [r for x in tables(text(u + f'?prid={i}')) for r in x]
            except Exception:
                ok = False
                continue
            d = next((c for r in T for c in r if c.startswith('Date :')), '')
            hd = next((r for r in T if sum(bool(re.search(r'\d+-? ?Day|G\.?S\.?\b.*20\d\d|20\d\d', c)) for c in r[1:]) >= 1 and not re.search('Cut', ' '.join(r[:2]))), None)
            yl = next((r for r in T if re.search('cut-? ?off', ' '.join(r[:2]), re.I) and re.search(r'\d\.\d+ ?%', ' '.join(r))), None)
            if d and hd and yl:
                out[i] = {'date': dt.datetime.strptime(d[7:].strip(), '%b %d, %Y').date().isoformat(), 'cols': hd, 'yields': yl}
        if ok:
            read.add(k)
    return {**out, 'months': sorted(read)}


CAG = {64: 'AP', 65: 'AR', 66: 'AS', 67: 'BR', 68: 'CT', 71: 'GJ', 72: 'HR', 73: 'HP', 75: 'JH', 76: 'KA', 77: 'KL', 78: 'MP', 79: 'MH', 80: 'MN', 81: 'ML', 82: 'MZ', 83: 'NL', 84: 'OD', 85: 'PB', 86: 'RJ', 87: 'SK', 88: 'TN', 89: 'TR', 90: 'UP', 91: 'UK', 92: 'WB', 93: 'TG'}
CAGROW = {'revenue': r'Revenue Receipts?', 'tax': r'Tax Revenue', 'gst': r'(SGST|GST|State Goods|Goods and Services)', 'share': r'State.{0,3}s? ?.{0,3}share of Union', 'revexp': r'Revenue Expenditure', 'interest': r'Expenditure on Interest', 'wages': r'Expenditure on Salar', 'pension': r'Expenditure on Pension', 'capex': r'Capital Expenditure', 'spending': r'Total Expenditure'}


def cag_rows(t):
    """{line: [budget for the year, spent or received so far]}. A line is kept only if the printed percentage is one over the other."""
    o = {}
    for ln in t.splitlines():
        x = re.sub(r'^[\s(]*(?:\d{1,2}|[ivx]+|[a-f€])?[).\s]*', '', ln)
        for k, p in CAGROW.items():
            if k in o or not re.match(p, x, re.I):
                continue
            n = [float(v.replace(',', '')) for v in re.findall(r'(?<![\w.])-?[\d,]*\.?\d+(?![\w)])', re.sub(r'\([^)]*\)', ' ', re.sub(p, '', x, count=1, flags=re.I))) if re.search(r'\d', v)]
            for i in range(len(n) - 2):
                b, a, c = n[i:i + 3]
                if b > 50 and abs(a / b * 100 - c) < .06:
                    o[k] = [b, a]
                    break
            break
    return o


def f_cag():
    """Each state's own monthly account, from the Comptroller and Auditor General: this year so far against the budget"""
    import html
    import subprocess
    import tempfile
    MN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
    p = os.path.join(OUT, 'cag.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    y0 = NOW.year - (NOW.month < 5)
    since = dt.datetime(y0, 5, 1).timestamp()

    def go(i):
        c, had = CAG[i], dict(old.get(CAG[i]) or {})
        try:
            t = text(f'https://cag.gov.in/en/state-accounts-report?defuat_state_id={i}')
            seen = {}
            for u in dict.fromkeys(html.unescape(x) for x in re.findall(r'href="(https?://d1jmc0u14z2tmp\.cloudfront\.net[^"]*\.pdf)"', t)):
                n = urllib.parse.unquote(u.split('/')[-1])
                at = re.search(r'-0(6[0-9a-f]{7})[0-9a-f]{6}-', n)  # the file's name carries the moment it was put up
                q = re.sub(r'-0?6[0-9a-f]{13}.*', '', n.lower())
                if not re.search(r'mki|indicator|mp-[a-z]', n, re.I) or not at or int(at[1], 16) < since:
                    continue
                m = re.search(r'jan|feb|mar(?!a)|apr|may|jun|jul|aug|sep|oct|nov|dec', q)
                k = MN.index(m[0]) + 1 if m else next((int(x[1]) for x in [re.search(r'(?:mki|indicator)[-_ ]*(\d\d)[-_ ]', q + '-')] if x), 0)
                if 1 <= k <= 12:
                    up = dt.datetime.fromtimestamp(int(at[1], 16))  # the last month of that name before the file went up
                    month = f'{up.year - (k > up.month)}-{k:02d}'
                    if month >= f'{y0}-04':
                        seen[month] = u
            if had.get('month', '') < f'{y0}-04':
                had = {}
            for month, u in sorted(seen.items(), reverse=True):  # the latest month whose file can be read
                if had.get('month') == month and had.get('rows'):
                    break
                r = urllib.request.Request(urllib.parse.quote(u, safe=':/%'), headers=PLAIN)
                with tempfile.NamedTemporaryFile(suffix='.pdf') as f:
                    f.write(urllib.request.urlopen(r, timeout=40).read())
                    f.flush()
                    w = subprocess.run(['pdftotext', '-layout', f.name, '-'], capture_output=True, timeout=40).stdout.decode('utf-8', 'replace')
                time.sleep(.5)
                o = cag_rows(w)
                if len(o) >= 5 and 'revenue' in o:
                    had = {'month': month, 'url': u, 'rows': o}
                    break
        except Exception as e:
            FAILED.append(c)
            print(f'FAILED cag {c}: {str(e)[:100]}')
        return c, had
    with cf.ThreadPoolExecutor(4) as ex:
        return {k: v for k, v in ex.map(go, CAG) if v}


MONTH_NO = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}


def num_of(x):
    m = re.match(r'\s*(-?[\d,]+(?:\.\d+)?)', x)
    return float(m[1].replace(',', '')) if m else None


def f_releases(budget=150):
    """From the Reserve Bank's press releases since July 2026: the net cash it lent to or took from banks each day, and services trade
    each month. The Bulletin and the Handbook print the same figures months later."""
    p, t0 = os.path.join(OUT, 'releases.json'), time.time()
    old = json.load(open(p)) if os.path.exists(p) else {}
    liq, serv, read = dict(old.get('liquidity') or {}), dict(old.get('services') or {}), set(old.get('read') or [])
    u = RBI + 'BS_PressReleaseDisplay.aspx'
    base = {m[1]: m[2] for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', text(u))}
    months = [f'{y}-{m:02d}' for y in range(2026, NOW.year + 1) for m in range(1, 13) if '2026-07' <= f'{y}-{m:02d}' <= f'{NOW.year}-{NOW.month:02d}']
    names = lambda t: [(i, clean(n)) for i, n in re.findall(r'prid=(\d+)[^>]*>\s*(.*?)</a>', t, re.S)]  # noqa: E731
    todo = []
    for k in reversed(months):
        if k in read and k < months[-1]:
            continue
        y, m = k.split('-')
        body = urllib.parse.urlencode({**base, 'hdnYear': y, 'hdnMonth': str(int(m)), 'UsrFontCntr$btn': ''}).encode()
        L = names(urllib.request.urlopen(urllib.request.Request(u, data=body, headers=PLAIN), timeout=60).read().decode('utf-8', 'replace'))
        want = [(i, n, k) for i, n in L if i not in read and re.search(r'^Money Market Operations as on|International Trade in Services', n)]
        todo += want
        if L and not want and k < months[-1]:
            read.add(k)

    def go(x):
        i, n, _ = x
        if time.time() - t0 > budget:
            return x, None
        try:
            s = text(u + f'?prid={i}')
            time.sleep(.5)
            if 'Services' in n:
                o, T = {}, [r for t in tables(s) for r in t]
                fy = next((int(c[:4]) for r in T for c in reversed(r) if re.fullmatch(r'20\d\d-\d\d', c)), None)
                for r in T:  # 'July – 2026 | exports | imports', or 'October P | exports a year ago, now | imports a year ago, now'
                    q, w = re.match(r'([A-Z][a-z]+) ?[–-] ?(20\d\d)$', r[0]), re.match(r'([A-Z][a-z]+) (?:PR|P|R)$', r[0])
                    if q and q[1][:3] in MONTH_NO and len(r) >= 3:
                        o[f'{q[2]}-{MONTH_NO[q[1][:3]]:02d}-01'] = [num_of(r[1]), num_of(r[2])]
                    elif w and fy and w[1][:3] in MONTH_NO and len(r) == 5:
                        n = MONTH_NO[w[1][:3]]
                        o[f'{fy + (n < 4)}-{n:02d}-01'] = [num_of(r[2]), num_of(r[4])]
                return x, {'services': o}
            c = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', s))
            v = re.search(r'Net liquidity injected from today.*?\]\*? *(-?[\d,.]+)', c)
            d = dt.datetime.strptime(n.split(' as on ')[1].strip(), '%B %d, %Y').date().isoformat()
            return x, {'liquidity': {d: float(v[1].replace(',', ''))}} if v else None
        except Exception as e:
            print(f'FAILED releases {i}: {type(e).__name__}: {str(e)[:80]}')
            return x, None
    with cf.ThreadPoolExecutor(3) as ex:
        for (i, _, _), got in reversed(list(ex.map(go, todo))):  # oldest first, so that a revised figure replaces the first one
            if got and any(got.values()):
                read.add(i)
                liq.update(got.get('liquidity') or {})
                for d, v in (got.get('services') or {}).items():
                    if None not in v:
                        serv[d] = v
    return {'liquidity': dict(sorted(liq.items())), 'services': dict(sorted(serv.items())), 'read': sorted(read)}


def f_weekly():
    """The Reserve Bank's Weekly Statistical Supplement, the short version it prints every Friday, since July 2026: reserves by week, and by
    fortnight the money stock and what all scheduled commercial banks lend and hold in deposits"""
    p = os.path.join(OUT, 'weekly.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    out, read = {k: dict(old.get(k) or {}) for k in ('fx', 'money', 'banks')}, set(old.get('read') or [])
    d, days = dt.date(2026, 7, 3), []
    while d <= NOW:
        days.append(d)
        d += dt.timedelta(days=7)
    day = lambda x: dt.datetime.strptime(re.sub(r'^([A-Z][a-z]{2})[a-z]*\.?', r'\1', x), '%b %d, %Y').date().isoformat()  # noqa: E731

    def go(d):
        t = tables(text(RBI + f'BS_viewWssExtract.aspx?SelectedDate={d:%m/%d/%Y}'))
        time.sleep(.5)
        got = {}
        for x in t:
            head = x[0][0] if x and x[0] else ''
            row = lambda p, x=x: next((r for r in x if re.match(p, r[0])), None)  # noqa: E731
            if 'Foreign Exchange Reserves' in head:
                on = re.search(r'As on ([A-Z][a-z]+\.? \d{1,2}, \d{4})', ' '.join(c for r in x[:3] for c in r))
                v = [row(p) for p in (r'1\.? Total', r'1\.1 Foreign', r'1\.2 Gold')]
                if on and all(v):
                    got['fx'] = {day(on[1]): [num_of(r[2]) for r in v]}
            elif 'Scheduled Commercial Banks - Business' in head:
                on = re.search(r'Outstanding as on ([A-Z][a-z]+\.? \d{1,2}, \d{4})', ' '.join(c for r in x[:4] for c in r))
                v = [row(p) for p in (r'2\.1 Aggregate', r'7\.? Bank Credit')]
                if on and all(v):
                    got['banks'] = {day(on[1]): [num_of(r[1]) for r in v]}
            elif 'Money Stock' in head:
                ds = next((r for r in x if len(r) > 1 and all(re.match(r'[A-Z][a-z]{2}\.? \d', c) for c in r[:2])), None)
                y = next((re.match(r'20\d\d$', r[0]) for r in x[1:5] if re.match(r'20\d\d$', r[0])), None)
                v = [row(p) for p in (r'M3', r'1\.1 Currency')]
                if ds and y and all(v):
                    on = day(f'{ds[1]}, {y[0]}')
                    if on > d.isoformat():  # a fortnight in December, printed in January
                        on = f'{int(on[:4]) - 1}{on[4:]}'
                    got['money'] = {on: [num_of(r[2]) for r in v]}
        return d, got
    todo = [d for d in days if d.isoformat() not in read]
    with cf.ThreadPoolExecutor(3) as ex:
        for f in [ex.submit(go, d) for d in todo]:
            try:
                d, got = f.result()
            except Exception as e:
                print(f'FAILED weekly: {type(e).__name__}: {str(e)[:80]}')
                continue
            for k, v in got.items():
                out[k].update(v)
            if len(got) == 3 or (NOW - d).days > 21:
                read.add(d.isoformat())
    return {**{k: dict(sorted(v.items())) for k, v in out.items()}, 'read': sorted(read)}


# how many days each part may age before the full update asks for it again
EVERY = {'markets': 0, 'policy': 1, 'rbi': 1, 'newprices': 1, 'industry': 1, 'jobs': 1, 'cga': 1, 'oecd': 1, 'homes': 1, 'nbfc': 3, 'vehicles': 3, 'auctions': 1, 'releases': 1, 'weekly': 1, 'bulletins': 3, 'cag': 2, 'national': 2, 'external': 4, 'prices': 14, 'world': 14, 'states': 21, 'people': 30, 'work': 30}


def refresh(budget=240):
    """Download what is due, longest overdue first, three parts at a time; nothing new starts once the budget is spent"""
    t0, due = time.time(), []
    for n, days in EVERY.items():
        try:
            asked = dt.datetime.fromisoformat(json.load(open(os.path.join(OUT, n + '.json')))['asked'])
            age = (NOW - asked).total_seconds() / 86400
        except Exception:
            age = 999
        if age >= days - .2:
            due.append((age - days, n))
    done, bad = [], []

    def go(n):
        if time.time() - t0 > budget and n != 'markets':
            return
        try:
            part(n, globals()['f_' + n])
            done.append(n)
        except Exception as e:
            bad.append(n)
            print(f'FAILED india {n}: {type(e).__name__}: {str(e)[:120]}')
    names = [n for _, n in sorted(due, reverse=True) if n != 'markets']
    if os.environ.get('WATCH_PARTS'):  # a release has just come out: only the parts that hold it, whenever they were last read
        list(map(go, [n for n in os.environ['WATCH_PARTS'].split(',') if n in EVERY]))
        return done, bad + FAILED
    with cf.ThreadPoolExecutor(3) as ex:
        list(ex.map(go, ['markets'] + names))
    return done, bad + FAILED


if __name__ == '__main__':
    want = sys.argv[1].split(',') if len(sys.argv) > 1 else ['national', 'prices', 'newprices', 'industry', 'jobs', 'people', 'external', 'rbi', 'cga', 'world', 'states', 'policy', 'work', 'markets', 'oecd', 'homes', 'nbfc', 'vehicles', 'auctions', 'bulletins', 'cag']
    for n in want:
        d = part(n, globals()['f_' + n])
        print(n, len(d or {}), 'parts')
    print('failed:', FAILED or 'none')
