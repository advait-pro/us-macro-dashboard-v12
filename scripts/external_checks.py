"""Compare the numbers this site calculates with figures published by someone else.

Every check states how independent it is:
  1 independent   another organisation, or a separate survey or dataset, measuring the same thing
  2 published     the publisher's own version of the number (a rate or total it calculates itself)
  3 recalculated  no published version exists: the parts are re-added or the sum is done another way
Level 1 comparisons rarely match exactly, so each has a tolerance that reflects the known difference in coverage.

Writes archive/external_checks.json (every result) and archive/external_checks.md (readable summary).
A failed check never stops the update. Run on its own: python3 scripts/external_checks.py
FRED checks need FRED_API_KEY, so they are skipped locally.
"""
import csv
import datetime as dt
import glob
import html
import io
import json
import os
import re
import subprocess
import time
import urllib.parse
import zipfile

import common as C

KEY = os.environ.get('FRED_API_KEY', '').strip()
SEC_UA = 'us-macro-dashboard research bot admin@example.org'
OUT = []
_cache = {}
_down = set()  # sites that failed to answer: not asked again in this run
BUDGET = 600  # seconds; checks not started by then are listed as not run

# numbers with no outside equivalent, and why
UNCOVERED = [
    ('Japan', 'Draft budget, first budgets by purpose since 1975, interest bill and average rate on the debt', 'copied from the Finance Ministry; nobody else publishes them. Revenue and spending must add up in every year'),
    ('Japan', 'Who holds government bonds, and what government owns and owes', 'one source, the Bank of Japan\'s flow of funds; the holders are checked against its total'),
    ('Japan', 'Projection of people, births and deaths to 2070', 'copied from the national population institute; other projections, such as the United Nations one, make their own assumptions'),
    ('Japan', 'Income per person, minimum wage, jobs open, degrees and studying on, by prefecture', 'copied as published; no second source breaks them down by prefecture'),
    ('India', 'Listed companies: revenue, net profit and each sector\'s share', 'one yearly source; the exchanges and the Reserve Bank publish totals only for samples of companies. The sectors must add up to the source\'s own totals or the update stops, and total market value is checked against the World Bank'),
    ('India', 'Reservoirs: level against usual, and by river basin', 'the usual level is this site\'s own average, and the bulletins print basins on another list'),
    ('India', 'Rural jobs scheme: wages per day, work by state, and years after 2023-24', 'added up from the ministry\'s district file; its own totals are on a site that refuses automated downloads. National days, homes and people are checked up to 2023-24'),
    ('India', 'Payroll additions, e-way bills, port cargo and AAA yields by month, bond issues, milk, fish, eggs, and food per person', 'copied from the Economic Survey, the only open source for them; four yearly editions are read against each other and the differences are the revisions'),
    ('India', 'Rupee against 40 currencies', 'copied from the Economic Survey; the BIS index uses other partners and weights'),
    ('Commodities', 'Stocks against usual, price against five years, and the link between them', 'the comparison is this site\'s own. The stocks, use and prices that go into it are checked'),
    ('Commodities', 'Years of oil, gas, coal and metal reserves', 'one USGS or EIA figure divided by another; they print neither the ratio nor a second estimate'),
    ('Transport', 'Ships through chokepoints, weekly and four-week averages', 'sums of IMF PortWatch daily counts; no other free source counts the same ships. The sums are checked against PortWatch\'s own totals'),
    ('Transport', 'Length of each sea route and the days it takes', 'calculated along a published shipping-lane network at an example speed; real distances depend on the ports and the path taken'),
    ('Transport', 'Tanker and dry bulk futures prices', 'calculated from the holdings of two funds; the exchanges\' own prices are licensed. The Gulf to China price is read against the Shanghai Shipping Exchange spot rate shown beside it'),
    ('Rates', 'Today\'s curve between the quoted maturities', 'an intraday estimate, replaced each evening by the Treasury\'s official figures'),
    ('Liquidity', 'Net liquidity (Fed assets less Treasury cash and reverse repo)', 'a market convention; no agency publishes it. The three inputs are Fed and Treasury figures as published'),
    ('Power and utilities', 'Owners grouped under a parent, and the share of the largest', 'the groups are assigned by this site from company names in EIA\'s files; EIA publishes no ranking by parent'),
    ('Power and utilities', 'Home price by county', 'an average of the utilities that serve a county, weighted by their customers in the state; nobody publishes prices by county. Prices by state are checked'),
    ('Power and utilities', 'Length of the high-voltage lines, by voltage and owner', 'measured on the public HIFLD map, whose own length field is in map units; no other open source lists lines one by one'),
    ('Power and utilities', 'Data centers: number, ground covered, operators, and sums by state and county', 'counted from the one open map, made by volunteers; company lists are sold, not published. Electricity sold to businesses is checked'),
    ('Power and utilities', 'Water and sewer bills in 29 cities, and their averages by region', 'copied by hand from the City of Phoenix\'s yearly comparison; checked when copied against the report\'s own totals and its water-only and sewer-only tables'),
    ('Power and utilities', 'Planned plants in the PJM area', 'added up from the only public list of planned plants; the auction figures in the case study are typed from PJM\'s own report'),
    ('Power and utilities', 'Miles of high-voltage line', 'measured on the public map, which has gaps; the industry\'s own count is not free'),
    ('Company values', 'Total by group, and price change weighted by size', 'added up by this site for its own groups; the share counts of the largest are checked'),
    ('Oil and gas', 'Regional groupings of trade partners', 'the groups are defined by this site; country figures add up to the EIA total, which is checked'),
    ('Oil and gas', 'Pennsylvania well totals', 'the state publishes wells, not a statewide unconventional total by month'),
    ('Banking', 'Incremental loan-to-deposit ratio', 'defined by this site; its loan and deposit inputs are checked'),
    ('India', 'Fuel use, refinery output, rail freight, tolls, renewable power, startups, small firms, loans written off, village taps and time at the ports', 'the ministries are the only source, through data.gov.in. Years a table leaves unfinished are found by comparing it with a later table, and left out'),
    ('India', 'Foreign investment by industry since the last March', 'the difference between two running totals the department publishes; no other source splits those months'),
    ('Stories', 'Regression of mortgage delinquency on the earlier share of loans to low scores', 'calculated by this site; both inputs are New York Fed figures as published'),
    ('Stories', 'Household shares against later price growth, and the asset-fall calculator', 'calculated by this site; the inputs are Federal Reserve, OECD, BIS and BLS figures as published'),
    ('Banking', 'Deposit and loan betas', 'every analyst picks different dates and rates; the deposit cost, loan yield and Fed funds rate behind them are published or checked'),
    ('Banking', 'Card limits and balances per adult in today\'s dollars', 'no agency publishes them; they divide New York Fed totals by the BLS adult population and restate them with the CPI, all as published'),
    ('Banking', 'Typical (median) noninterest share by bank size, and any single bank\'s mix', 'calculated by this site from each bank\'s FDIC call report as published'),
    ('Banking', 'Big-ten and big-five fee shares', 'shares of banks chosen by this site; each bank\'s fee total is checked'),
    ('Japan', 'Tankan survey, consumer confidence, retail sales, homes started, machinery orders, services index and bankruptcies', 'one publisher each; no other free source measures the same thing. Latest values are read against press reports when a page is changed'),
    ('Japan', 'Government debt against the International Monetary Fund\'s figure', 'not the same thing: the site shows bonds and loans at face value (BIS), while the IMF also counts debt between parts of government and other liabilities, about 40 points of GDP more'),
    ('Japan', 'Digital services, currency interventions, reserves, income by country and companies owned abroad', 'published by the Finance Ministry and the Bank of Japan only. The days of each intervention must add up to the ministry\'s quarterly total or the update stops'),
    ('Japan', 'Fuel bill at the 2019 exchange rate, and value per car', 'worked out by this site from customs values, customs volumes and the average rate; each of those is checked'),
    ('Japan', 'Real pay as an index', 'joined up by this site from the labour ministry\'s published yearly rates, because its index jumps when the workplaces surveyed change'),
    ('Japan', 'Foreign nationals entering, and nights in hotels and inns', 'counted by the immigration and tourism agencies only; the tourist board counts visitors without returning residents'),
    ('Japan', 'Household spending by kind, shares of factory value added, and share of nights by guests from abroad', 'published amounts divided by their published total by this site'),
    ('Germany', 'Shares of electricity by source, and totals over 12 months', 'sums and shares of Eurostat\'s monthly figures; the national figures use another definition of output'),
    ('Germany', 'States: taxes and equalisation per resident, debt against GDP, and shares of jobs', 'published totals divided by Eurostat\'s population, output or jobs by this site; the totals themselves are checked'),
    ('Germany', 'Public finances: shares of revenue and spending by category, share of debt by holder, and debt due within a year', 'published amounts divided by their published total by this site; the totals themselves are checked'),
    ('Germany', 'Federal budgets: planned, revised and actual amounts, and the special funds', 'read by hand from the Federal Court of Audit\'s reports, which are the source; their own sums are checked, and every document is linked on the page'),
    ('Germany', 'Trade: shares by country, product, supplier and engine, and sums over 12 months', 'published amounts added up or divided by their published total by this site; the totals themselves are checked'),
    ('Germany', 'Gas imports by country', 'Eurostat is the only open source. Its months follow the border the gas crossed and include gas passing through, its years name the producer and leave part of it without a country, so the two cannot be compared'),
    ('Germany', 'Energy imports: everything else, mostly gas', 'what is left of the energy bill after oil, fuels, coal and power, because the value of gas is confidential'),
    ('Germany', 'Stress in financial markets', 'the European Central Bank calculates the index and is the only publisher'),
    ('Germany', 'Banknotes put into circulation, and Germany\'s share of banks\' money in the euro area', 'two lines of the same balance sheet added or divided by this site; the balance sheets are checked'),
    ('Germany', 'House prices after inflation, hours per person, and output since 2019', 'one published index divided by another by this site'),
    ('Neutral rate', 'Each central bank\'s r*, except the Fed\'s', 'read by hand in the bank\'s own publication, which is the only source; the page links to each one. New Zealand and South Korea were read second hand, and the page says so'),
    ('Neutral rate', 'Restrictive or accommodative', 'this site\'s own comparison of the policy rate, inflation and r*, by the rule printed on the page'),
    ('Neutral rate', 'r* from models since 1961', 'copied from the New York Fed and the Reserve Bank of Australia, the only publishers'),
    ('World rates', 'Policy rate decisions added by hand', 'newer than the BIS file; each carries its source on the page and gives way to the BIS figure when it arrives'),
    ('Global markets', 'Lines rebased to 100', 'plain rescaling of prices; the price changes are checked'),
    ('Stories', 'Differences and extremes quoted in the text', 'taken from series on the site by code; the calculated series behind them (growth rates, spreads, state shares) are checked'),
    ('Global trade', 'Balance with a single partner', 'sellers and buyers record different countries for goods that pass through, so official balances differ too; exports, imports and their sum are checked'),
    ('2027 outlook', 'Scorecard: which past forecasts count as right', 'the margins are this site\'s own. Every forecast links to its source, and each outcome is a published figure or a yearly average of daily closes'),
    ('2027 outlook', 'Medians of bank forecasts, by country and for commodities', 'a plain median of the published figures shown in the charts below, every one linked to its source; no agency publishes the same median'),
    ('UK', 'Mortgage and business loan rates over gilts', 'calculated here from Bank of England monthly rates and the monthly average of its daily gilt yields; no agency publishes the gap'),
    ('UK', 'Share of jobs, taxes and spending by nation and region, per person and as % of GDP', 'the Office for National Statistics publishes the amounts, not these shares; that the regions add up to the UK totals is checked'),
    ('UK', 'What each industry added to growth', 'growth times share, an approximation labelled as such on the page'),
    ('India', 'Fund houses\' share of inflows', 'calculated by this site from the Reserve Bank\'s table; the industry body ranks houses by assets, not by new money. The houses add up to the total, which is checked'),
    ('India', 'Vehicles registered per 1,000 people, by state', 'registrations over population, both as published; no agency publishes the rate. The states add up to India, which is checked'),
    ('Global markets', 'Median and quarter of country risk premiums', 'a plain median of the figures in the source file for the countries it has covered throughout'),
    ('Global markets', 'Odds of holding a big winner', 'arithmetic on the study\'s counts, with every company equally likely to be picked'),
    ('India', 'Population by state', 'state net domestic product over the same per person, both as published; that the states add up to the national figure is checked'),
    ('India', 'What each sector added to growth', 'growth times share, an approximation labelled as such on the page'),
    ('India', 'State budget balance, taxes, spending and debt as % of state GDP', 'the inputs are published by the Reserve Bank; it prints the ratios on other GDP estimates, so small gaps are expected'),
    ('India', 'Net cash parked at the Reserve Bank', 'the sum the Reserve Bank prints for the day, with weekends and holidays before April 2022 left out'),
    ('India', 'Reserves in months of imports', 'reserves over the average of 12 months of goods imports; the Reserve Bank uses imports on another basis'),
    ('Front page', 'Counts and rankings of countries in the text', 'sorted by code from the IMF and central bank figures shown in the chart next to the text'),
    ('States', 'Budget balance and debt as % of state GDP', 'no agency publishes the ratio by state; tax receipts and state GDP, two of its inputs, are checked'),
]


def add(area, name, ours, theirs, source, level, tol, unit='%', asof='', rel=False, note=''):
    """tol is absolute in the unit, or a fraction of theirs when rel is True."""
    if ours is None or theirs is None:
        OUT.append(dict(area=area, name=name, ours=ours, theirs=theirs, source=source, level=level, status='no data', asof=asof, unit=unit, note=note))
        return
    gap = ours - theirs
    lim = abs(theirs) * tol if rel else tol
    OUT.append(dict(area=area, name=name, ours=round(ours, 4), theirs=round(theirs, 4), gap=round(gap, 4), tol=round(lim, 4), source=source,
                    level=level, status='ok' if abs(gap) <= lim + 1e-9 else 'REVIEW', asof=str(asof), unit=unit, note=note))


def series(area, name, ours, theirs, source, level, tol, unit='%', rel=False, n=12, note=''):
    """Compare two {date: value} series on their last n common dates and report the worst one."""
    days = sorted(d for d in set(ours) & set(theirs) if ours[d] is not None and theirs[d] is not None)[-n:]
    if not days:
        return add(area, name, None, None, source, level, tol, unit, note='no common dates')
    f = lambda d: abs(ours[d] - theirs[d]) / ((abs(theirs[d]) or 1) if rel else 1)  # noqa: E731
    w = max(days, key=f)
    add(area, name, ours[w], theirs[w], source, level, tol, unit, w, rel, (note + '; ' if note else '') + f'worst of {len(days)} dates to {days[-1]}')


def get(url, ua=None, timeout=90):
    host = urllib.parse.urlsplit(url).netloc
    if host in _down:
        raise C.SiteSkipped(f'{host} did not answer earlier in this run')
    if url not in _cache:
        first = min(timeout, 40 if 'gov' in host else 15)
        for wait in (first, 45):  # one slow answer is not a dead site: ask again, more patiently, before giving up on it
            try:
                _cache[url] = C.http_get(url, tries=1, timeout=wait, headers={'User-Agent': ua} if ua else {'User-Agent': 'Mozilla/5.0', 'Accept': '*/*'})
                break
            except (TimeoutError, OSError) as e:
                if getattr(e, 'code', None) in (400, 404):  # a missing page is not a dead site
                    raise
                if wait != first:
                    _down.add(host)
                    raise
    return _cache[url]


class NoKey(Exception):
    pass


def fred(sid, units='lin', start='2010-01-01', **kw):
    if not KEY:
        raise NoKey('needs FRED_API_KEY')
    time.sleep(0.55)
    q = dict(series_id=sid, units=units, observation_start=start, file_type='json', api_key=KEY, **kw)
    d = json.loads(C.http_get('https://api.stlouisfed.org/fred/series/observations?' + urllib.parse.urlencode(q), tries=2, timeout=15))
    return {o['date']: float(o['value']) for o in d['observations'] if o['value'] != '.'}


def text(b):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', b.decode('utf-8', 'replace')))).replace('\u2212', '-')


def J(name):
    return C.read_json(name) or {}


# ------------------------------------------------------------------ economy, rates, fiscal, external
def growth_rates(P):
    names = {'CPIAUCSL': 'CPI inflation', 'CPILFESL': 'Core CPI inflation', 'PCEPI': 'PCE inflation', 'PCEPILFE': 'Core PCE inflation', 'INDPRO': 'Industrial production growth',
             'TOTALSL': 'Consumer credit growth', 'RSAFS': 'Retail sales growth', 'PCEC96': 'Real consumption growth', 'NEWORDER': 'Core capital goods orders growth', 'DSPIC96': 'Real disposable income growth',
             'CUSR0000SETA01': 'New vehicle prices', 'CUSR0000SETA02': 'Used vehicle prices', 'CSUSHPINSA': 'Case-Shiller home prices', 'CES0500000003': 'Hourly earnings growth', 'M2SL': 'M2 growth',
             'OPHNFB': 'Productivity growth', 'ECIWAG': 'Employment cost index growth', 'ULCNFB': 'Unit labour cost growth', 'PNFIC1': 'Business investment growth', 'GDP': 'Nominal GDP growth', 'GDPC1': 'Real GDP growth on a year'}
    for sid, nm in names.items():
        yield lambda sid=sid, nm=nm: series('Economy', f'{nm}, % on a year', dict(P[f'yoy:{sid}']), fred(sid, 'pc1'), f'FRED\'s own percent-change calculation ({sid})', 2, 0.06)
    yield lambda: series('Economy', 'Monthly change in payrolls', dict(P['chg:PAYEMS']), fred('PAYEMS', 'chg'), 'FRED\'s own change calculation (PAYEMS)', 2, 0.6, 'thousand')
    yield lambda: series('Economy', 'Real GDP growth on a year (BEA)', dict(P['yoy:GDPC1']), fred('A191RO1Q156NBEA'), 'BEA, published growth on a year (A191RO1Q156NBEA)', 2, 0.06)

    def cpi_bls():
        body = json.loads(get('https://api.bls.gov/publicAPI/v1/timeseries/data/CUUR0000SA0').decode())
        v = {f"{x['year']}-{x['period'][1:]}-01": float(x['value']) for x in body['Results']['series'][0]['data'] if x['period'] != 'M13' and x['value'] not in ('-', '')}
        th = {d: (v[d] / v[f'{int(d[:4]) - 1}{d[4:]}'] - 1) * 100 for d in v if f'{int(d[:4]) - 1}{d[4:]}' in v}
        series('Economy', 'CPI inflation against the headline (unadjusted) rate', dict(P['yoy:CPIAUCSL']), th, 'BLS public API, unadjusted CPI', 2, 0.15, note='the site uses the seasonally adjusted index')
    yield cpi_bls


def rates(P):
    yield lambda: series('Rates', '10-year minus 2-year spread', dict(P['spread:10y2y']), fred('T10Y2Y', start='2020-01-01'), 'St. Louis Fed, published spread (T10Y2Y)', 2, 0.011, 'pts', n=1000)
    yield lambda: series('Rates', '10-year minus 3-month spread', dict(P['spread:10y3m']), fred('T10Y3M', start='2020-01-01'), 'St. Louis Fed, published spread (T10Y3M)', 2, 0.011, 'pts', n=1000)

    def treasury():
        y = C.now_utc().year
        th2, th3 = {}, {}
        for yy in (y - 1, y):
            u = (f'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/{yy}/all'
                 f'?type=daily_treasury_yield_curve&field_tdr_date_value={yy}&page&_format=csv')
            for r in csv.DictReader(io.StringIO(get(u).decode())):
                d = dt.datetime.strptime(r['Date'], '%m/%d/%Y').date().isoformat()
                if r.get('10 Yr') and r.get('2 Yr'):
                    th2[d] = float(r['10 Yr']) - float(r['2 Yr'])
                if r.get('10 Yr') and r.get('3 Mo'):
                    th3[d] = float(r['10 Yr']) - float(r['3 Mo'])
        series('Rates', '10-year minus 2-year spread, from the Treasury', dict(P['spread:10y2y']), th2, 'US Treasury daily par yields', 2, 0.011, 'pts', n=400)
        series('Rates', '10-year minus 3-month spread, from the Treasury', dict(P['spread:10y3m']), th3, 'US Treasury daily par yields', 2, 0.011, 'pts', n=400)
    yield treasury

    def sep():
        m = J('sep.json')['meetings'][-1]
        yrs, t = m['dots']['years'], m['table']['ffr']
        for i, y in enumerate(yrs):
            v = sorted(x for r, k, n in m['dots']['points'] if k == i for x in [r] * n)
            if v:
                med = (v[(len(v) - 1) // 2] + v[len(v) // 2]) / 2
                add('Economy', f'Median Fed funds dot, {"longer run" if y == "LR" else y}', med, t['median'][t['years'].index(y)], 'Federal Reserve, published median in the projections table', 2, 0.051, '%', m['date'])
    yield sep


def fiscal(P):
    fy = {k: {d[:4]: v for d, v in P[f'fy:{k}']} for k in 'rod'}
    yr = lambda s, k=1e-3, sg=1: {d[:4]: sg * v * k for d, v in s.items()}  # noqa: E731
    yield lambda: series('Fiscal', 'Fiscal-year deficit', fy['d'], yr(fred('FYFSD'), sg=-1), 'OMB budget history (FYFSD)', 1, 0.01, '$bn', True)
    yield lambda: series('Fiscal', 'Fiscal-year receipts', fy['r'], yr(fred('FYFR')), 'OMB budget history (FYFR)', 1, 0.005, '$bn', True)
    yield lambda: series('Fiscal', 'Fiscal-year outlays', fy['o'], yr(fred('FYONET')), 'OMB budget history (FYONET)', 1, 0.005, '$bn', True)

    def share():
        th = {d[:4]: -v for d, v in fred('FYFSGDA188S').items()}
        series('Fiscal', 'Deficit over 12 months, % of GDP (at each fiscal year end)', {d[:4]: v for d, v in P['deficit12:gdp'] if d[5:7] == '09'}, th, 'OMB / St. Louis Fed (FYFSGDA188S)', 1, 0.35, note='the site divides by the latest quarter\'s GDP, OMB by the fiscal year\'s')
    yield share

    def mix():
        m = J('fiscal.json')['mix']
        for side, nm in (('rev', 'Receipts'), ('out', 'Outlays')):
            ours = {c['date'][:4]: m[side]['total'][i] for i, c in enumerate(m['cols']) if not c['partial']}
            parts = {c['date'][:4]: sum(m[side]['vals'][i]) for i, c in enumerate(m['cols']) if not c['partial']}
            series('Fiscal', f'{nm} by category add up to the total', parts, ours, 'Treasury Monthly Statement totals', 3, 0.001, '$bn', True)
            if KEY:
                series('Fiscal', f'{nm} by category, total against OMB', ours, yr(fred('FYFR' if side == 'rev' else 'FYONET')), 'OMB budget history', 1, 0.005, '$bn', True)
    yield mix

    def debt():
        d = {x[0]: x[1] for x in J('fiscal.json')['debt']}
        th = {}
        for k, v in fred('GFDEBTN').items():  # quarter start -> last day of that quarter
            q = dt.date.fromisoformat(k)
            end = (dt.date(q.year + (q.month == 10), (q.month + 2) % 12 + 1, 1) - dt.timedelta(days=1))
            near = [(end - dt.timedelta(days=i)).isoformat() for i in range(5)]
            hit = next((n for n in near if n in d), None)
            if hit:
                th[hit] = v / 1e6
        series('Fiscal', 'Total public debt at quarter ends', d, th, 'Treasury Bulletin via FRED (GFDEBTN)', 2, 0.002, '$tn', True)
    yield debt
    yield lambda: series('Fiscal', 'Household debt, % of GDP', dict(P['gdp:CMDEBT']), fred('HDTGPDUSQ163N'), 'International Monetary Fund (HDTGPDUSQ163N)', 1, 6, n=8, note='definitions differ slightly')
    yield lambda: series('Fiscal', 'Company debt, % of GDP', dict(P['gdp:BCNSDODNS']), fred('QUSNAM770A'), 'Bank for International Settlements (QUSNAM770A)', 1, 35, n=8, note='BIS counts all nonfinancial businesses, the site only corporations, so BIS is higher')

    def federal_debt():
        # Z.1 counts the Treasuries held by federal employee pension funds; debt held by the public does not.
        # Take them out (Z.1 FL343069245) and compare with the Treasury's figure over the same quarter's GDP.
        z = zipfile.ZipFile(io.BytesIO(get('https://www.federalreserve.gov/releases/z1/current/z1_csv_files.zip')))
        pension = {}
        for n in z.namelist():
            if n.endswith('.csv'):
                rows = csv.reader(io.TextIOWrapper(z.open(n), 'utf-8'))
                head = next(rows, [])
                if 'FL343069245.Q' in head:
                    k = head.index('FL343069245.Q')
                    pension = {f'{r[0][:4]}-{int(r[0][-1]) * 3 - 2:02d}-01': float(r[k]) for r in rows if r[k] not in ('', 'ND', 'NA')}
                    break
        gdp = fred('GDP', start='2015-01-01')
        ours = {d: v - pension[d] / gdp[d] / 10 for d, v in P['gdp:FGSDODNS'] if d[5:7] == '07' and d in pension and d in gdp}
        th = {d: v / gdp[d] / 10 for d, v in fred('FYGFDPUN', start='2015-01-01').items() if d in gdp}
        series('Fiscal', 'Federal debt less federal pension funds\' holdings, % of GDP (at each fiscal year end)', ours, th, 'US Treasury, debt held by the public (FYGFDPUN)', 1, 1, n=5,
               note='the site\'s line also includes Treasuries held by federal employee pension funds, about 9% of GDP; they are taken out here. Quarters inside a debt-limit standoff differ by up to 2 points, because the Treasury stops issuing securities to those funds')
    yield federal_debt
    yield lambda: series('Fiscal', 'Stock market value, % of GDP', {d[:4]: v for d, v in P['gdp:NCBEILQ027S'] if d[5:7] == '10'}, {d[:4]: v for d, v in fred('DDDM01USA156NWDB').items()}, 'World Bank, market capitalisation to GDP', 1, 45, n=5, note='the World Bank covers listed companies including financials')


def external(P):

    def world_bank_ca():
        yr = {}
        for d, v in P['ca:gdp']:
            yr.setdefault(d[:4], []).append(v)
        series('Trade', 'Current account, % of GDP, yearly', {y: sum(v) / 4 for y, v in yr.items() if len(v) == 4}, wb('BN.CAB.XOKA.GD.ZS'), 'World Bank', 1, 0.2, n=8)
    yield world_bank_ca

    def country_tables():
        h = J('trade.json')['history']
        for code, nm in (('2010', 'Mexico'), ('1220', 'Canada'), ('5700', 'China'), ('5880', 'Japan'), ('4280', 'Germany'), ('4120', 'United Kingdom'), ('5830', 'Taiwan'), ('5800', 'South Korea')):
            t = text(get(f'https://www.census.gov/foreign-trade/balance/c{code}.html'))
            th = {m[0]: tuple(float(x.replace(',', '')) / 1000 for x in m[1:]) for m in re.findall(r'TOTAL (\d{4}) ([\d,.]+) ([\d,.]+) (-?[\d,.]+)', t)}
            for i, side in enumerate(('exports to', 'imports from')):
                series('Trade', f'Goods {side} {nm}', {y: h[y][code][i] for y in h if code in h[y]}, {y: v[i] for y, v in th.items()}, 'Census Bureau, published country tables', 2, 0.01, '$bn', True)
            series('Trade', f'Goods balance with {nm}', {y: h[y][code][0] - h[y][code][1] for y in h if code in h[y]}, {y: v[2] for y, v in th.items()}, 'Census Bureau, published country tables', 2, 0.02, '$bn', True)
    yield country_tables

    def total():
        h, m = J('trade.json')['history'], J('macro.json')['series']['IEABCG']
        yr = {}
        for d, v in m:
            yr.setdefault(d[:4], []).append(v / 1000)
        series('Trade', 'Goods balance, all countries', {y: h[y]['_total'][0] - h[y]['_total'][1] for y in h}, {y: sum(v) for y, v in yr.items() if len(v) == 4}, 'BEA balance of payments (a separate accounting basis)', 1, 0.05, '$bn', True)
    yield total


def wb(ind, iso='USA'):
    d = json.loads(get(f'https://api.worldbank.org/v2/country/{iso}/indicator/{ind}?format=json&per_page=80').decode())
    return {x['date']: x['value'] for x in d[1] if x['value'] is not None}


# ------------------------------------------------------------------ states and people
def states():
    def gdp():
        z = zipfile.ZipFile(io.BytesIO(get('https://apps.bea.gov/regional/zip/SAGDP.zip', timeout=180)))
        nm = next(n for n in z.namelist() if n.startswith('SAGDP2__ALL_AREAS'))
        bea, us = {}, {}
        for r in csv.DictReader(io.StringIO(z.read(nm).decode('latin1'))):
            if (r.get('LineCode') or '').strip() != '1':
                continue
            name = r['GeoName'].replace('*', '').strip()
            v = {y: float(r[y]) / 1000 for y in r if y and y.isdigit() and r[y] not in ('', '(NA)')}
            (us if name == 'United States' else bea.setdefault(name, {})).update(v)
        s = J('states.json')
        rows, names = s['rows'], s['names']
        A, B, a, b = {}, {}, {}, {}
        for y in s['years']:
            tot = sum(rows[c][y]['gsp'] for c in names if rows[c].get(y, {}).get('gsp'))
            for c, n in names.items():
                v = rows[c].get(y, {}).get('gsp')
                if v and y in bea.get(n, {}):
                    A[f'{n} {y}'], B[f'{n} {y}'] = v, bea[n][y]
                    a[f'{n} {y}'], b[f'{n} {y}'] = v / tot * 100, bea[n][y] / us[y] * 100
        series('States', 'State GDP, every state and year', A, B, 'BEA regional accounts, direct download', 2, 0.005, '$bn', True, n=9999)
        series('States', 'State share of US GDP, every state and year', a, b, 'BEA state GDP over BEA\'s US total', 2, 0.12, 'pts', n=9999, note='BEA\'s US total includes overseas activity (about 0.6%) that belongs to no state; the site divides by the sum of the states')
        th = {y: us[y] for y in s['years'] if y in us}
        series('States', 'Sum of state GDP', {y: sum(rows[c][y].get('gsp') or 0 for c in names) for y in th}, th, 'BEA, published US total', 2, 0.008, '$bn', True, note='BEA\'s total includes overseas activity, about 0.6%')
    yield gdp

    def taxes():
        s = J('states.json')
        A, B = {}, {}
        for c in ('CA', 'TX', 'NY', 'FL', 'IL', 'PA', 'OH', 'MI', 'GA', 'WA'):
            th = fred(f'{c}TOTLTAX', start='2015-01-01')
            for d, v in th.items():
                o = s['rows'][c].get(d[:4], {}).get('taxesB')
                if o:
                    A[f'{c} {d[:4]}'], B[f'{c} {d[:4]}'] = o, v / 1e6
        series('States', 'State tax receipts, ten largest states', A, B, 'Census Annual Survey of State Tax Collections (a separate survey)', 1, 0.06, '$bn', True, n=9999)
    yield taxes


def people():
    M = J('demo.json')['metrics']
    U = lambda k: {y: v for y, v in M[k]['US'].items()}  # noqa: E731
    for k, ind, nm, tol in (('growth', 'SP.POP.GROW', 'Population growth', 0.35), ('old', 'SP.POP.65UP.TO.ZS', 'Share aged 65 and over', 1.2), ('young', 'SP.POP.0014.TO.ZS', 'Share under 15', 0.8),
                            ('working', 'SP.POP.1564.TO.ZS', 'Working-age share', 1.0), ('oadr', 'SP.POP.DPND.OL', 'People 65+ per 100 of working age', 2.0)):
        yield lambda k=k, ind=ind, nm=nm, tol=tol: series('Demographics', nm, U(k), wb(ind), f'World Bank ({ind}, from UN estimates)', 1, tol, n=8, note='Census raised its count of older people in its 2025 release; the UN figures predate that' if k in ('old', 'oadr') else '')

    def birthrate():
        # the World Bank's are calendar years; ours end in June, so compare with the average of the two calendar years
        w = wb('SP.DYN.CBRT.IN')
        series('Demographics', 'Birth rate per 1,000', U('birthrate'), {y: (v + w[str(int(y) - 1)]) / 2 for y, v in w.items() if w.get(str(int(y) - 1)) is not None and v is not None},
               'World Bank (SP.DYN.CBRT.IN, from UN estimates), average of the two calendar years', 1, 0.3, n=8)
    yield birthrate
    yield lambda: series('Demographics', 'Life expectancy at birth', U('life'), wb('SP.DYN.LE00.IN'), 'World Bank (SP.DYN.LE00.IN)', 1, 0.6, 'years', n=99)
    yield lambda: series('Demographics', 'Population density, people per square mile', U('density'), {y: v * 2.58999 for y, v in wb('EN.POP.DNST').items()}, 'World Bank (EN.POP.DNST)', 1, 0.03, '', True, n=5)
    yield lambda: series('Demographics', 'US population (sum of states)', U('pop'), {d[:4]: v * 1000 for d, v in fred('POPTHM').items() if d[5:7] == '07'}, 'BEA monthly population, July (POPTHM)', 1, 0.012, 'people', True, n=6)

    def census_ages():
        rows = None
        for y in range(C.now_utc().year, 2023, -1):
            try:
                rows = list(csv.DictReader(io.StringIO(get(f'https://www2.census.gov/programs-surveys/popest/datasets/2020-{y}/national/asrh/nc-est{y}-agesex-res.csv').decode('latin1'))))
                break
            except Exception:
                continue
        rows = [r for r in rows if r['SEX'] == '0' and int(r['AGE']) <= 100]
        yrs = [k for k in rows[0] if k.startswith('POPESTIMATE')]
        for k, lo, hi, nm in (('old', 65, 100, 'Share aged 65 and over'), ('young', 0, 14, 'Share under 15'), ('working', 15, 64, 'Working-age share')):
            th = {y[11:]: sum(float(r[y]) for r in rows if lo <= int(r['AGE']) <= hi) / sum(float(r[y]) for r in rows) * 100 for y in yrs}
            series('Demographics', f'{nm}, against the national file', U(k), th, 'Census national estimates (a separate file, all residents)', 2, 0.15, note='the site uses the state file, which leaves out the armed forces, about 0.3% of residents and all of working age')
    yield census_ages

    def cdc():
        rows = json.loads(get("https://data.cdc.gov/resource/76vv-a7x8.json?$limit=5000").decode())
        th = {}
        for r in rows:
            if 'fertility' in (r.get('topic', '') + r.get('topic_subgroup', '') + r.get('indicator', '')).lower() and 'general' in (r.get('topic', '') + r.get('topic_subgroup', '') + r.get('indicator', '')).lower() \
                    and r.get('race_ethnicity', '').lower().startswith('all') and r['year_and_quarter'].endswith('Q2'):
                th[r['year_and_quarter'][:4]] = float(r['rate'])
        series('Demographics', 'Births per 1,000 women aged 15 to 44', U('gfr'), th, 'CDC National Vital Statistics, year ending in June', 1, 1.5, '', n=4)
    yield cdc

    def cdc_annual():
        # calendar-year rates; our years end in June, so compare with the average of the two calendar years
        r = {x['year']: float(x['general_fertility_rate']) for x in json.loads(get('https://data.cdc.gov/resource/e6fc-ccez.json?$order=year%20DESC&$limit=20').decode())}
        th = {y: (v + r[str(int(y) - 1)]) / 2 for y, v in r.items() if str(int(y) - 1) in r}
        series('Demographics', 'Births per 1,000 women aged 15 to 44, earlier years', U('gfr'), th, 'CDC National Vital Statistics, average of the two calendar years', 1, 1.5, '', n=99)
    yield cdc_annual

    def births_smooth():
        # a year that covers only part of the births or moves stands far away from its neighbours
        g = U('gfr')
        mid = {y: (g[str(int(y) - 1)] + g[str(int(y) + 1)]) / 2 for y in g if str(int(y) - 1) in g and str(int(y) + 1) in g}
        series('Demographics', 'Births per 1,000 women, each year against its two neighbours', g, mid, 'our own series, to catch a part-year count', 3, 3, '', n=99)
    yield births_smooth

    def state_pop():
        A, B = {}, {}
        for c in ('CA', 'TX', 'FL', 'NY', 'WY', 'UT'):
            for d, v in fred(f'{c}POP', start='2015-01-01').items():
                if M['pop'][c].get(d[:4]):
                    A[f'{c} {d[:4]}'], B[f'{c} {d[:4]}'] = M['pop'][c][d[:4]], v * 1000
        series('Demographics', 'State populations, six states', A, B, 'Census via FRED (separate release)', 2, 0.012, 'people', True, n=999)
    yield state_pop


# ------------------------------------------------------------------ banking and households
def fed_table(url):
    """Fed charge-off and delinquency tables -> {quarter end: [numbers]}"""
    out = {}
    for y, q, rest in re.findall(r'(\d{4}):([1-4])((?: -?\d+\.\d+){11})', text(get(url))):
        out.setdefault(f"{y}-{('03-31', '06-30', '09-30', '12-31')[int(q) - 1]}", [float(x) for x in rest.split()])
    return out


def banking():
    b = J('banking.json')
    f = b['fdic']
    R = lambda *ks: {d: sum(f['rt'][k][i] for k in ks) for i, d in enumerate(f['dates']) if all(f['rt'][k][i] is not None for k in ks)}  # noqa: E731

    def fed():
        co = fed_table('https://www.federalreserve.gov/releases/chargeoff/chgallsa.htm')
        dq = fed_table('https://www.federalreserve.gov/releases/chargeoff/delallsa.htm')
        s = 'Federal Reserve, charge-off and delinquency rates at commercial banks'
        series('Banking', 'Loans written off, all loans', R('nco_rate'), {d: v[10] for d, v in co.items()}, s, 1, 0.12, note='the Fed adjusts for the season and leaves out savings institutions')
        series('Banking', 'Loans written off, credit cards', R('card_nco'), {d: v[5] for d, v in co.items()}, s, 1, 0.6)
        series('Banking', 'Loans 30+ days late or not accruing', R('pd30_rate', 'pd90_rate', 'nonacc_rate'), {d: v[10] for d, v in dq.items()}, s, 1, 0.2)
        series('Banking', 'Card balances 30+ days late', R('card_pd30', 'card_pd90'), {d: v[5] for d, v in dq.items()}, s, 1, 0.35)
    yield fed

    def h8():
        for k, h, nm in (('loans', 'h8_loans', 'Total bank loans'), ('deposits', 'h8_dep', 'Total bank deposits'), ('l_ci', 'h8_ci', 'Business loans'), ('l_card', 'h8_card', 'Credit card loans')):
            wk = {d[:7]: v for d, v in b['fred'][h]}
            series('Banking', f'{nm} (sum of all insured banks)', {d: v for d, v in zip(f['dates'], f['lv'][k])}, {d: wk[d[:7]] for d in f['dates'] if d[:7] in wk}, 'Federal Reserve H.8 survey of banks', 1, 0.2, '$bn', True, note='H.8 covers domestic offices of commercial banks and US branches of foreign banks')
    yield h8

    def fdic_own():
        d = f['dates'][-1].replace('-', '')
        rows, off = [], 0
        while True:
            q = urllib.parse.urlencode(dict(filters=f'REPDTE:{d}', fields='ASSET,ERNAST,EQ,LNLSGR,ROAQ,ROEQ,NIMYQ,NTLNLSQR,EEFFQR,NONIIQ,NIMQ,ASSET2,EQ2', limit=10000, offset=off, format='json'))
            j = json.loads(get(f'https://api.fdic.gov/banks/financials?{q}').decode())
            rows += [x['data'] for x in j['data']]
            off += 10000
            if off >= j['meta']['total']:
                break
        w = lambda k, wt: sum((r.get(k) or 0) * (r.get(wt) or 0) for r in rows) / sum(r.get(wt) or 0 for r in rows if r.get(k) is not None)  # noqa: E731
        s = 'FDIC\'s own ratio for each bank, averaged by size'
        for k, field, wt, nm, tol in (('roa', 'ROAQ', 'ASSET', 'Return on assets', 0.06), ('roe', 'ROEQ', 'EQ', 'Return on equity', 0.6), ('nim', 'NIMYQ', 'ERNAST', 'Net interest margin', 0.08), ('nco_rate', 'NTLNLSQR', 'LNLSGR', 'Loans written off', 0.06)):
            add('Banking', nm, f['rt'][k][-1], w(field, wt), s, 2, tol, '%', f['dates'][-1])
    yield fdic_own
    for k, sid, nm, tol in (('nim', 'USNIM', 'Net interest margin, full years', 0.25), ('roa', 'USROA', 'Return on assets, full years', 0.12), ('roe', 'USROE', 'Return on equity, full years', 1.0)):
        def hist(k=k, sid=sid, nm=nm, tol=tol):
            # from 2012: before that our totals include large savings institutions, which the FFIEC leaves out
            # the FFIEC ratio runs from January, so its fourth quarter is the whole year: compare it with our four-quarter average
            q = {d[:4]: v for d, v in fred(sid).items() if d[5:7] == '10'}
            by = {}
            for d, v in R(k).items():
                by.setdefault(d[:4], []).append(v)
            series('Banking', nm, {y: sum(v) / 4 for y, v in by.items() if len(v) == 4 and y >= '2012'}, q, f'Federal bank examiners (FFIEC) via FRED ({sid}), to 2020', 1, tol, n=20)
        yield hist

    def ib():
        tag = {}
        for y in range(2018, C.now_utc().year):
            for t in ('InvestmentBankingRevenue',):
                try:
                    for x in json.loads(get(f'https://data.sec.gov/api/xbrl/frames/us-gaap/{t}/USD/CY{y}.json', SEC_UA).decode())['data']:
                        tag[(x['cik'], str(y))] = x['val'] / 1e6
                except Exception:
                    pass
        for bk, cik in (('JPM', 19617), ('GS', 886982), ('MS', 895421), ('BAC', 70858), ('C', 831001)):
            S = b['ib']['banks'][bk]['series']
            d = {k: {str(y): v for y, v in S.get(k, [])} for k in ('adv', 'ecm', 'dcm', 'uw')}
            ours = {y: v + (d['ecm'].get(y, 0) + d['dcm'].get(y, 0) or d['uw'].get(y, 0)) for y, v in d['adv'].items()}
            series('Banking', f'{b["ib"]["banks"][bk]["name"]}: investment banking fees (advisory + underwriting)', ours, {y: v for (c, y), v in tag.items() if c == cik}, 'The bank\'s own tagged total in its SEC filing', 2, 0.1, '$m', True, note='the tag covers the whole firm; the site shows the investment-banking division')
    yield ib

    def income_mix():
        import bankmix
        g = J('bankmix.json')['groups']
        for k in ('JPM', 'BAC', 'C', 'PNC', 'COF'):
            rev = bankmix.tagged(bankmix.GROUPS[k][0], 'Revenues')
            series('Banking', f'{g[k]["name"]}: net interest plus noninterest income', {str(y): i + n for y, i, n in g[k]['v']}, {str(y): v for y, v in rev.items()}, 'The bank\'s own tagged total revenue (SEC)', 2, 0.005, '$m', True)
    yield income_mix

    def hpi():
        rows = list(csv.reader(io.StringIO(get('https://www.fhfa.gov/hpi/download/quarterly_datasets/hpi_at_state.csv').decode())))
        S = {}
        for r in rows:
            if len(r) >= 4 and r[1].isdigit():
                S.setdefault(r[0], {})[(int(r[1]), int(r[2]))] = float(r[3])
        A, B = {}, {}
        for st, o in b['hpiState'].items():
            y, q = int(o['date'][:4]), (int(o['date'][5:7]) + 2) // 3
            if (y, q) in S.get(st, {}) and (y - 1, q) in S[st]:
                A[st], B[st] = o['yoy'], (S[st][(y, q)] / S[st][(y - 1, q)] - 1) * 100
        series('Banking', 'House price growth by state, all states', A, B, 'FHFA index, direct download', 2, 0.15, n=99)
    yield hpi


def inventories():
    I = J('inventories.json')

    def energy_stocks():  # month-end weekly figures against the monthly statistics, a separate EIA survey
        import zipfile
        z = zipfile.ZipFile(io.BytesIO(C.http_get('https://www.eia.gov/opendata/bulk/STEO.zip', headers={'User-Agent': 'us-macro-dashboard research bot (+https://github.com/advait-pro/us-macro-dashboard-v12)'}, timeout=120)))
        want = {'COSXPUS': 'crude', 'COSQPUS': 'spr', 'MGTSPUS': 'gasoline', 'DFPSPUS': 'distillate', 'NGWGPUS': 'gas'}
        for ln in z.open(z.namelist()[0]):
            m = re.match(rb'\{"series_id":"STEO\.(\w+)\.M"', ln)
            k = want.get(m.group(1).decode()) if m else None
            if not k:
                continue
            W = {}
            for d, v in I['weekly'][k]:
                W[dt.date.fromisoformat(d)] = v
            A, B = {}, {}
            cut = (dt.date.fromisoformat(I['steo']['published']).replace(day=1) - dt.timedelta(75)).strftime('%Y%m')  # older than this is measured, not estimated
            for p, v in json.loads(ln)['data']:
                if '202401' <= p <= cut and v not in ('NA', None):
                    e = (dt.date(int(p[:4]), int(p[4:]), 28) + dt.timedelta(4)).replace(day=1) - dt.timedelta(1)
                    lo, hi = max((d for d in W if d <= e), default=None), min((d for d in W if d >= e), default=None)
                    if lo and hi:
                        t = (e - lo).days / max(1, (hi - lo).days)
                        A[p], B[p] = round(W[lo] + (W[hi] - W[lo]) * t, 1), float(v)
            series('Commodities', f'US {k} stocks at month end', A, B, 'EIA monthly statistics', 2, 0.04, 'bn cu ft' if k == 'gas' else 'm barrels', True, n=6, note='Ours is read between two weekly surveys.')
    yield energy_stocks

    def crops():  # rebuild each world total from the other columns of the same table
        import zipfile
        T = {}
        for f, names in (('grains_pulses', {'Wheat': 'wheat', 'Corn': 'corn'}), ('oilseeds', {'Oilseed, Soybean': 'soybeans'})):
            z = zipfile.ZipFile(io.BytesIO(get(f'https://apps.fas.usda.gov/psdonline/downloads/psd_{f}_csv.zip', timeout=120)))
            for r in csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]), encoding='utf-8')):
                k, sg = names.get(r['Commodity_Description']), {'Beginning Stocks': 1, 'Production': 1, 'Imports': 1, 'Exports': -1, 'Domestic Consumption': -1}.get(r['Attribute_Description'])
                if k and sg and int(r['Market_Year']) >= 2016:
                    T.setdefault(k, {}).setdefault(r['Market_Year'], 0)
                    T[k][r['Market_Year']] += sg * float(r['Value'])
        for k, y in T.items():
            series('Commodities', f'World {k} left over at the end of the season', {str(q): v for q, v in zip(I['psd'][k]['years'], I['psd'][k]['s'])}, y, 'USDA PSD, rebuilt from opening stocks, crop, trade and use', 3, 0.002, 'k tonnes', True, n=8)
    yield crops


def transport():
    def calls():
        ck, L = J('transport-chokes.json'), {}
        ids = ('1', '2', '4', '5', '6', '7')
        txt = get('https://hub.arcgis.com/api/v3/datasets/3da2b9ca97684916b75c4013f95d18ab_0/downloads/data?format=csv&spatialRefId=4326&where=1%3D1', timeout=90).decode('utf-8-sig')
        for r in csv.DictReader(io.StringIO(txt)):
            i = r['portid'].replace('chokepoint', '')
            if i in ids:
                L[(i, r['date'].replace('/', '-')[:10])] = float(r['n_total'] or 0)
        W = ck['weeks'][-8:]
        A, B = {}, {}
        for i in ids:
            for k, w in enumerate(W):
                e = dt.date.fromisoformat(w)
                A[f'{ck["c"][i]["name"]} {w}'] = sum(t[len(ck['weeks']) - 8 + k] or 0 for t in ck['c'][i]['n'])
                B[f'{ck["c"][i]["name"]} {w}'] = sum(L.get((i, (e - dt.timedelta(j)).isoformat()), 0) for j in range(7))
        series('Transport', 'Ships a week at six chokepoints, five types added up', A, B, 'IMF PortWatch, its own daily total', 2, 0.02, 'ships', True, n=99)
    yield calls
    yield lambda: series('Transport', 'Containers handled at the world\'s ports', {str(y): v for y, v in J('transport-unctad.json')['teu']['world']}, {y: v / 1e6 for y, v in wb('IS.SHP.GOOD.TU', 'WLD').items()}, 'World Bank (IS.SHP.GOOD.TU)', 2, 0.05, 'm TEU', True, n=6)


def households():
    h = J('households.json')
    qs = h['quarters']
    ours = lambda a: {q: v for q, v in zip(qs, a)}  # noqa: E731
    A = {a['key']: a['values'] for a in h['assets']}
    L = {a['key']: a['values'] for a in h['liabs']}

    def dfa():
        z = zipfile.ZipFile(io.BytesIO(get('https://www.federalreserve.gov/releases/z1/dataviz/download/zips/dfa.zip')))
        T = {}
        for r in csv.DictReader(io.StringIO(z.read('dfa-networth-levels.csv').decode())):
            y, q = r['Date'].split(':Q')
            k = f'{y}-{int(q) * 3 - 2:02d}-01'
            for c, v in r.items():
                if c not in ('Date', 'Category') and v:
                    T.setdefault(c, {}).setdefault(k, 0)
                    T[c][k] += float(v) / 1000
        s = 'Fed Distributional Financial Accounts, all wealth groups added up'
        nt = 'these accounts leave out nonprofits, the site\'s totals include them'
        series('Household wealth', 'Net worth', ours(h['networth']), T['Net worth'], s, 1, 0.09, '$bn', True, note=nt)
        series('Household wealth', 'Total assets', ours(h['total_assets']), T['Assets'], s, 1, 0.09, '$bn', True, note=nt)
        series('Household wealth', 'Home mortgages', ours(L['mortgages']), T['Home mortgages'], s, 1, 0.03, '$bn', True)
        series('Household wealth', 'Consumer credit', ours(L['consumer']), T['Consumer credit'], s, 1, 0.03, '$bn', True)
        rs = lambda n, d: {q: n[q] / d[q] * 100 for q in n if d.get(q)}  # noqa: E731
        series('Household wealth', 'Real estate, share of assets', rs(ours(A['realestate']), ours(h['total_assets'])), rs(T['Real estate'], T['Assets']), s, 1, 3, note=nt)
        series('Household wealth', 'Stocks and mutual funds, share of assets', rs({q: a + c for q, a, c in zip(qs, A['stocks'], A['funds'])}, ours(h['total_assets'])), rs(T['Corporate equities and mutual fund shares'], T['Assets']), s, 1, 3, note=nt)
        series('Household wealth', 'Debt, share of assets', rs(ours(h['total_liabs']), ours(h['total_assets'])), rs(T['Liabilities'], T['Assets']), s, 1, 1.2, note=nt)
    yield dfa
    yield lambda: series('Household wealth', 'Net worth against disposable income', ours(h['nw_dpi']), fred('HNONWPDPI'), 'St. Louis Fed (HNONWPDPI)', 2, 0.01, '%', True)

    def nyfed():
        p = J('banking.json')['hhdc']['pages']['debt']
        q = lambda s: {f'{d[:4]}-{((int(d[5:7]) - 1) // 3) * 3 + 1:02d}-01': v * 1000 for d, v in s}  # noqa: E731
        series('Household wealth', 'Home mortgage debt against credit reports', ours(L['mortgages']), {k: v + q(p['HE Revolving']).get(k, 0) for k, v in q(p['Mortgage']).items()}, 'New York Fed panel of credit reports', 1, 0.07, '$bn', True)
        tot = q(p['Total'])
        parts = {}
        for k, s in p.items():
            if k != 'Total':
                for d, v in q(s).items():
                    parts[d] = parts.get(d, 0) + v
        series('Household wealth', 'Household debt by type adds up to the total', parts, tot, 'New York Fed, published total', 2, 0.01, '$bn', True)
    yield nyfed


# ------------------------------------------------------------------ GDP by industry, sector mix
def industry():
    g = J('gdp_industry.json')
    A = g['annual']
    rows = {r['line']: r for r in A['rows']}
    per = A['periods']

    def shares():
        sec = [r for r in A['rows'] if r['level'] == 2]
        series('GDP by industry', 'Sector shares add up to 100%', {y: sum(r['share'][i] for r in sec) for i, y in enumerate(per)}, {y: 100.0 for y in per}, 'Definition', 3, 0.35, n=99)
        q = g['quarterly']
        S = [r for r in q['rows'] if r['level'] == 2]
        series('GDP by industry', 'Sector contributions add up to real GDP growth', {p: sum(r['contrib'][i] or 0 for r in S) for i, p in enumerate(q['periods']) if S[0]['contrib'][i] is not None},
               {p: v for p, v in zip(q['periods'], q['rows'][0]['growth']) if v is not None}, 'BEA, published real GDP growth', 2, 0.15, 'pts', n=99)
    yield shares

    def growth():
        q = g['quarterly']
        th = {f'{d[:4]}Q{(int(d[5:7]) + 2) // 3}': v for d, v in J('macro.json')['series']['A191RL1Q225SBEA']}
        series('GDP by industry', 'Real GDP growth, quarterly', dict(zip(q['periods'], q['rows'][0]['growth'])), th, 'BEA national accounts (a separate release)', 2, 0.35, n=20)
    yield growth

    def fred_shares(which=None):
        for line, sid in ((12, 'VAPGDPMA'), (6, 'VAPGDPM'), (11, 'VAPGDPC'), (49, 'VAPGDPI'), (54, 'VAPGDPFIRL'), (35, 'VAPGDPR'), (34, 'VAPGDPW')):
            if which not in (None, line):
                continue
            th = {}
            for d, v in fred(sid).items():
                th.setdefault(d[:4], []).append(v)
            series('GDP by industry', f'{rows[line]["name"]}, share of GDP', dict(zip(per, rows[line]['share'])), {y: sum(v) / len(v) for y, v in th.items() if len(v) == 4 or len(v) == 1}, f'BEA via FRED ({sid})', 2, 0.15)
    for ln in (12, 6, 11, 49, 54, 35, 34):  # one at a time, so a series FRED has dropped does not stop the others
        yield lambda ln=ln: fred_shares(ln)

    def world_bank():
        series('GDP by industry', 'Manufacturing, share of GDP', dict(zip(per, rows[12]['share'])), wb('NV.IND.MANF.ZS'), 'World Bank (NV.IND.MANF.ZS)', 1, 1.0, n=6)
        series('GDP by industry', 'Farming, share of GDP', dict(zip(per, rows[3]['share'])), wb('NV.AGR.TOTL.ZS'), 'World Bank (NV.AGR.TOTL.ZS)', 1, 0.4, n=6)
    yield world_bank


# S&P 500 sector weights at 30 June as reported to the SEC by Vanguard's 500 Index Fund (accession number)
INDEX_WEIGHTS = {
    '2020': ('0001104659-20-100524', {'Communication services': 10.8, 'Consumer discretionary': 10.8, 'Consumer staples': 7.0, 'Energy': 2.8, 'Financials': 10.0, 'Health care': 14.7, 'Industrials': 8.0,
                                      'Information technology': 27.5, 'Materials': 2.5, 'Real estate': 2.8, 'Utilities': 3.1}),
    '2025': ('0001104659-25-083923', {'Communication services': 9.8, 'Consumer discretionary': 10.4, 'Consumer staples': 5.5, 'Energy': 3.0, 'Financials': 13.9, 'Health care': 9.3, 'Industrials': 8.6,
                                      'Information technology': 33.1, 'Materials': 1.9, 'Real estate': 2.0, 'Utilities': 2.4}),
}
# Fed Z.1 LM883164115, public corporate equities issued by all US sectors, $ trillions at 30 June
FED_EQUITIES = {'2015': 26.7, '2016': 26.1, '2017': 30.2, '2018': 33.9, '2019': 35.7, '2020': 37.3, '2021': 54.8, '2022': 46.7, '2023': 53.6, '2024': 64.6, '2025': 74.7}


def sector_mix():
    s = J('sector_mix.json')
    if not s:
        return
    Y = s['by_year']
    Y0 = json.loads(json.dumps(Y))
    tot = lambda y, k: sum(v[k] for v in Y0[y].values())  # noqa: E731

    def fed():
        A, B = {}, {}
        for y, v in FED_EQUITIES.items():
            if y in Y:
                A[y], B[y] = tot(y, 'float') / 1000 / v * 100, 82.0
        series('US sector mix', 'Our total market value as % of the Fed\'s total for US-listed shares', A, B, 'Federal Reserve Z.1, public corporate equities', 1, 8, n=99, note='float leaves out insider holdings, so a steady 74-90% is expected')
    yield fed

    def weights():
        for y, (acc, w) in INDEX_WEIGHTS.items():
            if y < '2023':  # card and payment companies were in technology, not financials, until March 2023
                w = {**w, 'Technology and financials together': w['Information technology'] + w['Financials']}
                w.pop('Information technology'), w.pop('Financials')
                Y[y] = dict(Y[y])
                Y[y]['Technology and financials together'] = {'float': Y[y]['Information technology']['float'] + Y[y]['Financials']['float']}
            total = sum(v['float'] for k, v in Y[y].items() if not k.startswith('Technology and'))
            for k, v in w.items():
                add('US sector mix', f'{k}, share of market value {y}', Y[y][k]['float'] / total * 100, v, f'S&P 500 index fund report to the SEC, {acc}', 1, 3.5, '%', f'{y}-06-30', note='the S&P 500 covers the 500 largest companies only')
    yield weights

    def profits():
        A, B = {}, {}
        yr = {}
        for d, v in fred('CPATAX').items():
            yr.setdefault(d[:4], []).append(v)
        # Two years together: companies book write-downs and loan-loss provisions at once and often reverse them
        # the year after (2020, then 2021), while BEA leaves capital losses and bad debts out of profits.
        for y in Y:
            p = str(int(y) - 1)
            if p in Y and len(yr.get(y, [])) == 4 and len(yr.get(p, [])) == 4:
                A[f'{p}-{y}'], B[f'{p}-{y}'] = (tot(p, 'ni') + tot(y, 'ni')) / ((sum(yr[p]) + sum(yr[y])) / 4) * 100, 62.0
        series('US sector mix', 'Listed companies\' net income as % of all US corporate profits, two years together', A, B, 'BEA corporate profits after tax (CPATAX)', 1, 15, n=99,
               note='62% is a typical share, not a published figure. BEA includes private companies and leaves out write-downs and loan-loss provisions, which cut reported 2020 profits')
    yield profits


def india_mix():
    d = J('in_mix.json')
    if not d:
        return

    def world_bank():
        cap = {str(int(y) - 1): sum(v['cap'] for v in b.values()) / 1000 for y, b in d['by_year'].items()}  # a January file is the end of the year before
        # nearly every company is listed on both Indian exchanges; in some years (2018, 2025) the World Bank adds the two together
        bank = {y: v / 1e12 for y, v in wb('CM.MKT.LCAP.CD', 'IND').items()}
        bank = {y: v / 2 if y in cap and 1.9 < v / cap[y] < 2.1 else v for y, v in bank.items()}
        for name, tol, keep, why in (('since 2018', 0.03, lambda y: y >= '2018', 'halved in the years when the World Bank counts both exchanges'), ('before 2018', 0.15, lambda y: y < '2018', 'the source covered fewer companies then, so it runs 7-13% below')):
            series('India sector mix', f'Market value of all listed companies, {name}', {y: v for y, v in cap.items() if keep(y)}, bank, 'World Bank (World Federation of Exchanges)', 1, tol, '$T', rel=True, n=99, note=why)
    yield world_bank


# ------------------------------------------------------------------ markets
H10 = {'EUR': 'eu', 'JPY': 'ja', 'GBP': 'uk', 'CNY': 'ch', 'CAD': 'ca', 'AUD': 'al', 'MXN': 'mx', 'CHF': 'sz', 'INR': 'in', 'KRW': 'ko', 'BRL': 'bz', 'SEK': 'sd', 'NOK': 'no', 'NZD': 'nz', 'SGD': 'si', 'ZAR': 'sf', 'TWD': 'ta', 'HKD': 'hk', 'THB': 'th', 'DKK': 'dn'}


def markets():
    H = J('markets.json').get('heat', {})

    def fx():
        A, B = {}, {}
        for x in H['forex']['items']:
            code = H10.get(x['c'])
            if not code:
                continue
            t = text(get(f'https://www.federalreserve.gov/releases/h10/hist/dat00_{code}.htm'))
            v = {dt.datetime.strptime(d.title(), '%d-%b-%y').date().isoformat(): float(n) for d, n in re.findall(r'(\d{1,2}-[A-Za-z]{3}-\d{2}) (\d+\.\d+)', t)}
            for h in ('m3', 'm6', 'y1'):
                day = x.get(f'{h}_from')
                if day in v and x.get(h) is not None:
                    quoted_usd = x['symbol'].endswith('USD=X')
                    base = x['px'] / (1 + x[h] / 100) if quoted_usd else x['px'] * (1 + x[h] / 100)
                    A[f'{x["c"]} {day}'], B[f'{x["c"]} {day}'] = base, v[day]
        ratio = {k: A[k] / B[k] * 100 for k in A}
        series('Global markets', 'Exchange rates behind the 3, 6 and 12-month changes', ratio, {k: 100.0 for k in ratio}, 'Federal Reserve H.10 noon rates', 1, 1.6, '% of Fed rate', n=999, note='close against noon rate; the site already puts the noon rate in place of closes more than 1.5% from it')
    yield fx

    def fx_day():
        # the one-day moves, from the European Central Bank's rates of the last two days: a wrong previous close shows up as a gap of a day's move
        X = {x['c']: x for x in H['forex']['items'] if x['symbol'].endswith('=X') and x['c'] != 'EUR'}
        r = get('https://data-api.ecb.europa.eu/service/data/EXR/D.' + '+'.join(['USD', *X]) + '.EUR.SP00.A?lastNObservations=30&format=csvdata', timeout=40)
        E = {}
        for x in csv.DictReader(io.StringIO(r.decode())):
            if x['OBS_VALUE']:
                E.setdefault(x['CURRENCY'], {})[x['TIME_PERIOD']] = float(x['OBS_VALUE'])
        gaps = {}
        for c, x in X.items():
            d, day = E.get(c, {}), x.get('d1_from')
            if day in d and day in E['USD'] and x.get('d1') is not None:
                usd = x['symbol'].endswith('USD=X')
                ours = x['px'] / (1 + x['d1'] / 100) if usd else x['px'] * (1 + x['d1'] / 100)  # the previous close the move is measured from
                theirs = E['USD'][day] / d[day] if usd else d[day] / E['USD'][day]
                gaps[c] = abs(ours / theirs - 1) * 100
        if gaps:
            add('Global markets', f'Previous close behind the one-day currency moves, average gap of {len(gaps)}', sum(gaps.values()) / len(gaps), 0, 'European Central Bank, 2.15 p.m. in Frankfurt', 1, 0.4, '%', max(E['USD']), note='close against an afternoon rate, so a gap of part of a day\'s move is normal')
    yield fx_day

    def indexes():
        W = {x['symbol']: x for x in H['world']['items']}
        for sym, sid, nm in (('^GSPC', 'SP500', 'S&P 500'), ('^N225', 'NIKKEI225', 'Nikkei 225'), ('^IXIC', 'NASDAQCOM', 'Nasdaq Composite')):
            x = W.get(sym)
            if not x:
                continue
            th = fred(sid, start=(C.now_utc().date() - dt.timedelta(days=500)).isoformat())
            for h, w in (('m3', '3 months'), ('m6', '6 months'), ('y1', '12 months')):
                if x[f'{h}_from'] in th:
                    last = max(d for d in th if d <= x['asof'])
                    base = x['px'] / (1 + x[h] / 100)
                    add('Global markets', f'{nm}: level at the start of the {w} change', base, th[x[f'{h}_from']], f'{sid} via FRED (index owner)', 2, 0.002, 'points', x[f'{h}_from'], True, note=f'FRED has data to {last}')
    yield indexes

    def caps():
        top = J('sector_mix.json')['top']
        y = max(top)
        F = {r['ticker'].upper().replace('-', '.'): r['float'] for rows in top[y].values() for r in rows if r['ticker']}
        for x in H['equities']['items']:
            f = F.get(x['t'].replace('-', '.'))
            if f:
                add('Global markets', f'{x["name"]}: market value against its reported public float', x['cap'], f, f'The company\'s 10-K, {y}', 1, 2.0, '$bn', H['equities']['asof'], True, note='dates differ and float leaves out insiders; this catches errors of scale')
    yield caps

    def commodities():
        X = {x['symbol']: x for x in H['commodities']['items']}
        now = C.now_utc().date().isoformat()
        for sym, sid, nm in (('CL=F', 'DCOILWTICO', 'WTI crude'), ('BZ=F', 'DCOILBRENTEU', 'Brent crude')):
            x = X.get(sym)
            if x and x.get('y1') is not None:
                th = {d: v for d, v in J('macro.json')['series'][sid]}
                day = x['y1_from']
                add('Global markets', f'{nm}: price a year ago', x['px'] / (1 + x['y1'] / 100), th.get(day), 'EIA spot price', 1, 0.12, '$', day, True, note=f'futures against spot; {now}')
    yield commodities

    def natural_gas():
        # Spot gas can sit far from futures for weeks (cold snaps, holidays), so a day's futures price is not
        # comparable with a day's spot price. The IMF's monthly US price follows futures: compare month with month.
        x = next((i for i in H['commodities']['items'] if i['symbol'] == 'NG=F'), None)
        if x and x.get('y1') is not None:
            import heatmaps
            day, base = x['y1_from'], x['px'] / (1 + x['y1'] / 100)
            pts = dict(heatmaps.closes('NG=F'))
            month = [v for d, v in pts.items() if d[:7] == day[:7]]
            if abs(base / pts.get(day, 1e9) - 1) > 0.005:  # the page's figure must be the futures price of that day
                month = [base]
            th = {str(d)[:7]: v for d, v in dict(fred('PNGASUSUSDM')).items()}
            add('Global markets', 'Natural gas: price a year ago, average of that month', sum(month) / len(month), th.get(day[:7]), 'IMF monthly average US gas price (PNGASUSUSDM)', 1, 0.05, '$', day[:7], True,
                note='front-month futures in both; the page shows the price on ' + day)
    yield natural_gas

    def cocoa():
        x = next((i for i in H['commodities']['items'] if i['symbol'] == 'CC=F'), None)
        if x and x.get('y1') is not None:
            day = x['y1_from']
            th = {str(d)[:7]: v for d, v in dict(fred('PCOCOUSDM')).items()}
            add('Global markets', 'Cocoa: price a year ago', x['px'] / (1 + x['y1'] / 100), th.get(day[:7]), 'IMF monthly average cocoa price (PCOCOUSDM)', 1, 0.12, '$/tonne', day, True, note='one futures contract against a month\'s average')
    yield cocoa


def world_rates():
    W = J('worldrates.json')
    if not W:
        return
    monthly = {'US': 'United States', 'DE': 'Germany', 'GB': 'United Kingdom', 'JP': 'Japan', 'CA': 'Canada', 'AU': 'Australia', 'ES': 'Spain', 'SE': 'Sweden'}
    for a, nm in monthly.items():
        def avg(a=a, nm=nm):
            by = {}
            for d, v in C.read_series(f'WORLD10Y_{a}').items():
                if a == 'SE' and d.isoformat() < '2016-02':
                    continue  # the OECD's file repeats February's figure for January 2016
                by.setdefault(d.isoformat()[:7] + '-01', []).append(v)
            end = a == 'JP'  # the OECD's figure for Japan is the last of the month, not an average
            series('World rates', f'{nm}: 10-year yield, {"last" if end else "average"} of the month', {d: v[-1] if end else sum(v) / len(v) for d, v in list(by.items())[1:-1]}, fred(f'IRLTLT01{a}M156N', start='2015-12-01'),
                   f'OECD via FRED (IRLTLT01{a}M156N)', 1, 0.2, n=132, note='the OECD may use a different benchmark bond')
        yield avg

    def on(a):
        steps, out, r = W['policy'][a]['steps'], {}, None
        day, end = dt.date.fromisoformat(steps[0][0]), dt.date.fromisoformat(W['policy'][a]['asof'])
        ch = dict(steps)
        while day <= end:
            r = ch.get(day.isoformat(), r)
            out[day.isoformat()] = r
            day += dt.timedelta(days=1)
        return out

    def fed_target():
        up, lo = fred('DFEDTARU', start='2015-12-01'), fred('DFEDTARL', start='2015-12-01')
        # the BIS dates a change to the day of the decision or the day after, so compare month ends
        ends = lambda s: {d: v for d, v in s.items() if d[8:] == '28'}  # noqa: E731
        series('World rates', 'Fed policy rate (middle of the target range)', ends(on('US')), ends({d: (up[d] + lo[d]) / 2 for d in up if d in lo}), 'Federal Reserve via FRED (DFEDTARU, DFEDTARL)', 2, 0.001, n=200)
    yield fed_target

    def ecb_rate():
        series('World rates', 'ECB deposit facility rate', on('XM'), fred('ECBDFR', start='2015-12-01'), 'ECB via FRED (ECBDFR)', 2, 0.001, n=5000)
    yield ecb_rate


def neutral_rate():
    B = (J('rstar.json') or {}).get('banks')
    if not B:
        return

    def fed_longer_run():
        for k, j, nm in (('mid', 'median', 'median'), ('lo', 'ctLo', 'bottom of the central range'), ('hi', 'ctHi', 'top of the central range')):
            page = {}
            for m in J('sep.json')['meetings']:
                r = m['table'].get('ffr') or m['table'].get('fedfunds') or {}
                if 'LR' in r.get('years', []):
                    page[f"{m['date'][:4]}-{m['date'][4:6]}-{m['date'][6:]}"] = r[j][r['years'].index('LR')]
            series('Neutral rate', f'Fed longer-run rate, {nm}', {e['d']: e.get(k) for e in B['US']['est']}, page, 'Federal Reserve, the projections page of each meeting', 2, 0.001, n=60)
    yield fed_longer_run

    for a, sid, nm, src in (('US', 'CPIAUCNS', 'US', 'BLS'), ('XM', 'CP0000EZ19M086NEST', 'euro area', 'Eurostat')):
        yield lambda a=a, sid=sid, nm=nm, src=src: series('Neutral rate', f'Inflation used for the {nm}', dict(B[a]['cpi']), fred(sid, 'pc1'), f'{src} via FRED ({sid})', 2, 0.11, n=120, note='the BIS euro area follows its changing membership' if a == 'XM' else '')

    def uk_cpi():
        ix = dict(J('uk.json')['series']['CPI'])
        theirs = {d: (v / ix[f'{int(d[:4]) - 1}{d[4:]}'] - 1) * 100 for d, v in ix.items() if f'{int(d[:4]) - 1}{d[4:]}' in ix}
        series('Neutral rate', 'Inflation used for the UK', dict(B['GB']['cpi']), theirs, 'worked out from the ONS index', 2, 0.15, n=120, note='the index is published to one decimal, which moves the rate by up to 0.1, and the published rate is rounded')
    yield uk_cpi

    def fed_real():
        ff, p = fred('FEDFUNDS'), fred('CPIAUCNS', 'pc1')
        series('Neutral rate', 'US policy rate after inflation', dict(B['US']['real']), {d: ff[d] - p[d] for d in ff if d in p}, 'Fed funds rate (FEDFUNDS) less CPI inflation (CPIAUCNS), FRED', 3, 0.8, n=120, note='a month-end target against a monthly average of the market rate, so months with a rate change differ')
    yield fed_real


def german_rates():
    import de
    D = J('de_rates.json')
    if not D:
        return
    sr, Y = {k: dict(v) for k, v in D['series'].items()}, {k: dict(v) for k, v in J('de.json')['series'].items() if k in ('BUND10Q', 'BUND10')}

    def months(s):  # whole months only
        by = {}
        for d, v in s.items():
            by.setdefault(d[:7] + '-01', []).append(v)
        return {d: sum(v) / len(v) for d, v in list(sorted(by.items()))[1:-1]}

    def ecb(key, since='2015-01-01'):
        rows = csv.DictReader(io.StringIO(get(f'{de.ECB}{key}?format=csvdata&detail=dataonly&startPeriod={since}').decode('utf-8-sig')))
        return {(r['TIME_PERIOD'] + '-01')[:10]: float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}

    def linked(k, isin, end, coupon):  # the yield that makes the bond's price add up, before inflation
        px, out = de.bundesbank(f'BBSSY/D.KCP.EUR.{isin}.A', (dt.date.today() - dt.timedelta(400)).isoformat()), {}
        for d, p in px.items():
            t = (dt.date.fromisoformat(end) - dt.date.fromisoformat(d)).days / 365.25
            lo, hi = -0.05, 0.15
            for _ in range(50):
                y = (lo + hi) / 2
                worth = sum(coupon * (1 + y) ** -(t - j) for j in range(int(t) + 1)) + 100 * (1 + y) ** -t - coupon * (1 - t % 1)
                lo, hi = (y, hi) if worth > p else (lo, y)
            out[d] = y * 100
        series('Germany', f'Real yield of the inflation-linked bond due in {end[:4]}', sr[k], out, 'worked out from the bond\'s price (Bundesbank)', 3, 0.02, n=200)
    for a in (('REAL30', 'A630.DE0001030559', '2030-04-15', 0.5), ('REAL33', 'A630.DE0001030583', '2033-04-15', 0.1), ('REAL46', 'A640.DE0001030575', '2046-04-15', 0.1)):
        yield lambda a=a: linked(*a)

    def breakeven():
        N = {t: de.bundesbank(f'BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R{t:02d}XX.R.A.A._Z._Z.A', (dt.date.today() - dt.timedelta(150)).isoformat()) for t in (6, 7, 8)}
        got = {}
        for d, r in sr['REAL33'].items():
            t = (dt.date(2033, 4, 15) - dt.date.fromisoformat(d)).days / 365.25
            a = int(t)
            if a in N and a + 1 in N and d in N[a] and d in N[a + 1]:
                got[d] = N[a][d] + (N[a + 1][d] - N[a][d]) * (t - a) - r
        series('Germany', 'Breakeven inflation to 2033', sr['BE33'], got, 'worked out from the Bundesbank\'s yields for every whole year', 3, 0.05, n=60)
    yield breakeven

    def dax():
        def step(m):
            ds = sorted(m)
            return {b: (m[b] / m[a] - 1) * 100 for a, b in zip(ds, ds[1:])}
        series('Germany', 'German shares without dividends, monthly average, change on the month before', step(months(dict(J('de_stocks.json')['series']['DAXPRICE']))), step(fred('SPASTT01DEM661N')), 'OECD via FRED (SPASTT01DEM661N)', 2, 1.5, n=24, note='the OECD follows a wider set of shares')
    yield dax
    yield lambda: series('Germany', 'ECB deposit rate', sr['DEPOSIT'], fred('ECBDFR'), 'FRED (ECBDFR)', 2, 0.005, n=250)
    yield lambda: series('Germany', 'Overnight rate, €STR', sr['ESTR'], fred('ECBESTRVOLWGTTRMDMNRT'), 'FRED', 2, 0.005, n=250)
    yield lambda: series('Germany', 'Yield of the newest 10-year Bund, monthly average', months(Y['BUND10Q']), ecb('IRS/M.DE.L.L40.CI.0000.EUR.N.Z'), 'European Central Bank, long-term interest rates', 1, 0.1, n=36)
    for k, nm, c in (('LONGIT', 'Italy', 'IT'), ('LONGFR', 'France', 'FR'), ('LONGES', 'Spain', 'ES')):
        yield lambda k=k, nm=nm, c=c: series('Germany', f'{nm}\'s 10-year yield, beside Germany\'s', sr[k], fred(f'IRLTLT01{c}M156N'), f'OECD via FRED (IRLTLT01{c}M156N)', 2, 0.15, n=36, note='the OECD may use a different benchmark bond')
    for k, nm, c in (('MORT10', 'Home loan fixed for 5 to 10 years', 'A2C.O.R.A.2250'), ('MORT15', 'Home loan fixed for over 10 years', 'A2C.P.R.A.2250'), ('MORT1', 'Home loan at a floating rate', 'A2C.F.R.A.2250'), ('BIZLOAN', 'New business loans', 'A2A.A.R.A.2240'), ('BIZSMALL', 'Business loans up to €1 million', 'A2A.F.R.0.2240')):
        yield lambda k=k, nm=nm, c=c: series('Germany', nm, sr[k], ecb(f'MIR/M.DE.B.{c}.EUR.N'), 'European Central Bank, its own copy', 2, 0.011, n=36)
    for k, nm, c in (('CORP', 'Company bonds', 'X2000.B.A.A'), ('FEDERAL', 'Federal bonds', 'S1311.B.A604.A'), ('PFAND', 'Mortgage-backed bonds', 'MFISX.B.X100.A'), ('BANKBOND', 'Bank bonds', 'S122.B.A.A'), ('LAENDER', 'Bonds of the federal states', 'S1312.B.A.A')):
        yield lambda k=k, nm=nm, c=c: series('Germany', f'{nm}: average of the daily yields', months(sr[k]), de.bundesbank(f'BBSIS/M.I.UMR.RD.EUR.{c}.R.A.A._Z._Z.A', '2015-01-01'), 'Bundesbank, its own monthly average', 2, 0.03, n=36)


def german_banks():
    import de
    D, W = J('de_banks.json'), J('de_wealth.json')
    if not D or not W:
        return
    s, w = {k: dict(v) for k, v in D['series'].items()}, {k: dict(v) for k, v in W['series'].items()}
    ratio = lambda a, b, k=100: {d: a[d] / b[d] * k for d in a if b.get(d)}  # noqa: E731

    def eu(ds, since='2010', **f):
        r = de.euro(ds, since=since, **f)
        if len(r) != 1:
            raise ValueError(f'{ds}: {len(r)} series')
        return next(iter(r.values()))
    for k, nm, c in (('RHOMESNEW', 'New home loans', 'A2C.A.R.A.2250'), ('RSIGHT', 'Household money available at any time', 'L21.A.R.A.2250'), ('RSAVE', 'Savings accounts', 'L23.D.R.A.2250'), ('RFIRMSNEW', 'New company loans', 'A2A.A.R.A.2240'), ('RCARD', 'Card balances that charge interest', 'A2Z3.A.R.A.2250'), ('ROVER', 'Overdrafts', 'A2Z1.A.R.A.2250')):
        yield lambda k=k, nm=nm, c=c: series('Germany', f'{nm}, rate', s[k], de.bundesbank(f'BBIM1/M.DE.B.{c}.EUR.N', '2015-01-01'), 'Bundesbank, its own copy', 2, 0.011, n=36)
    for k, nm, c in (('STDHOMES', 'Banks making home loans harder to get', 'Z.H.H.B3.ST.S'), ('STDFIRMS', 'Banks making company loans harder to get', 'O.E.Z.B3.ST.S'), ('DEMHOMES', 'Banks seeing more demand for home loans', 'Z.H.H.B3.ZZ.D')):
        yield lambda k=k, nm=nm, c=c: series('Germany', nm, s[k], de.bundesbank(f'BBBU2/Q.DE.ALL.{c}.FNET', '2015-01-01'), 'Bundesbank, its own copy', 2, 0.02, n=24)

    def industries():
        parts = ('MANUF', 'POWER', 'BUILD', 'TRADE', 'FARM', 'TRANS', 'FIN', 'HOUSING', 'HOLDING', 'PROPERTY', 'HOTEL', 'TECH', 'HEALTH', 'RENTAL', 'OTHER')
        series('Germany', 'Business loans: the industries in the table added up', {d: sum(s['I' + k][d] for k in parts) for d in list(s['IALL'])[-40:]}, s['IALL'], 'Bundesbank, its own total', 1, 0.001, '€bn', True, n=40)
        series('Germany', 'Home loans, growth over a year, all borrowers', s['G1HLOANS'], {d[:4] + f'-{int(d[5:7]) - 2:02d}-01': v for d, v in s['GHOMES'].items() if int(d[5:7]) % 3 == 0}, 'European Central Bank, households only', 2, 1.5, n=16, note='ours counts loans to companies too')
    yield industries

    def accounts():
        for g, nm, c in (('', 'all banks', 'BGD'), ('_SAVINGS', 'savings banks', 'SK'), ('_COOP', 'cooperative banks', 'GN'), ('_BIG', 'big banks', 'GB')):
            own = {d: -v for d, v in de.bundesbank(de.ACCOUNTS.format(c, 'S050.X.X.Z5.0000.Z0Z.PO')).items()}
            series('Germany', f'Costs, share of operating income, {nm}', ratio(s['YCOSTS' + g], s['YOPINC' + g]), own, 'Bundesbank, its own ratio', 1, 0.06, n=20)
        series('Germany', 'Losses on loans and securities, share of operating income', ratio(s['YBADDEBT'], s['YOPINC']), de.bundesbank(de.ACCOUNTS.format('BGD', 'S072.X.X.Z5.0000.Z0Z.PO')), 'Bundesbank, its own ratio', 1, 0.06, n=20)
    yield accounts

    def trouble():
        series('Germany', 'Troubled loans, share of all loans', s['NPL'], de.bundesbank('BBBK12/Q.TQ7044', '2015-01-01'), 'Bundesbank, financial soundness indicators', 2, 0.6, n=12, note='the Bundesbank counts a wider set of banks')
    yield trouble

    def wealth():
        ten = lambda k: {d: v for d, v in w[k].items()}  # noqa: E731
        series('Germany', 'Share of net worth held by the richest tenth', ratio(ten('WNETT10'), ten('WNET')), w['WTOP10'], 'European Central Bank, its own share', 2, 0.15, n=40, note='both are survey-based estimates; the small gaps go both ways')
        series('Germany', 'Share of net worth held by the poorer half', ratio(ten('WNETB50'), ten('WNET')), w['WLOW50'], 'European Central Bank, its own share', 2, 0.15, n=40, note='both are survey-based estimates; the small gaps go both ways')
        kinds = ('HOMES', 'BIZ', 'OWN', 'DEP', 'BONDS', 'SHARES', 'FUNDS', 'LIFE', 'MORT', 'LOANS')
        series('Germany', 'Household net worth: the kinds in the chart less loans', {d: sum(w['W' + k][d] for k in kinds) / 1e6 for d in w['WNET']}, {d: v / 1e6 for d, v in w['WNET'].items()}, 'European Central Bank, its own total', 2, 0.005, '€tn', True, n=40)
        inc, debt = w['WINCOME'], {d: -w['WMORT'][d] - w['WLOANS'][d] for d in w['WMORT']}
        q = sorted(inc)
        year = {q[i]: sum(inc[x] for x in q[i - 3:i + 1]) for i in range(3, len(q))}
        ours = {d[:4] + '-01-01': debt[d] / year[d] * 100 for d in debt if d[5:7] == '10' and d in year}
        series('Germany', 'Household loans, share of a year\'s disposable income', ours, eu('nasa_10_ki', na_item='DIR_S14_S15'), 'Eurostat, its own yearly ratio', 1, 2, n=10, note='Eurostat adds a pension item to income and counts charities\' loans')
    yield wealth


def german_money():
    import de
    D = J('de_money.json')
    if not D:
        return
    s = {k: dict(v) for k, v in D['series'].items()}
    bn = lambda m: {d: v / 1000 for d, v in m.items()}  # noqa: E731

    def ecb(key, when, since='2015-01-01'):
        rows = csv.DictReader(io.StringIO(get(f'{de.ECB}{key}?format=csvdata&detail=dataonly&startPeriod={since}').decode('utf-8-sig')))
        return {when(r['TIME_PERIOD']): float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}
    end = lambda p: ((dt.date.fromisoformat(p + '-01') + dt.timedelta(31)).replace(day=1) - dt.timedelta(1)).isoformat()  # noqa: E731
    friday = lambda p: dt.date.fromisocalendar(int(p[:4]), int(p[-2:]), 5).isoformat()  # noqa: E731
    # the weekly and monthly balance sheets can be compared where a month ended on a balance sheet day
    for k, nm, c in (('RESERVES', 'Banks\' money at the Bundesbank', 'L020000'), ('BONDS', 'Bonds the Bundesbank bought for monetary policy', 'A070100'), ('LOANS', 'Bundesbank loans to banks', 'A050000'), ('GOVCASH', 'Government cash at the Bundesbank', 'L050100')):
        yield lambda k=k, nm=nm, c=c: series('Germany', nm, bn(s[k]), bn(ecb(f'ILM/M.DE.N.{c}.U2.EUR', end)), 'European Central Bank, monthly balance sheets', 1, 0.6, '€bn', n=12)
    # the monthly balance sheets stop at the last weekly one, so only months whose last working day is a Friday say the same thing
    whole = lambda m: {d: v for d, v in m.items() if dt.date.fromisoformat(d).weekday() >= 4}  # noqa: E731
    yield lambda: series('Germany', 'Owed to the Bundesbank through TARGET', bn(whole(s['TARGET'])), bn(ecb('ILM/M.DE.N.A090400.U2.EUR', end)), 'European Central Bank, monthly balance sheets', 1, 0.1, '€bn', n=16)
    for k, nm, c in (('XRESERVES', 'Banks\' money across the euro area', 'L020000'), ('XBONDS', 'Bonds euro central banks bought for monetary policy', 'A070100'), ('XLOANS', 'Euro central banks\' loans to banks', 'A050000')):
        yield lambda k=k, nm=nm, c=c: series('Germany', nm, bn(s[k]), bn(ecb(f'ILM/W.U2.C.{c}.U2.EUR', friday)), 'European Central Bank, weekly balance sheets', 1, 0.1, '€bn', n=52)
    yield lambda: series('Germany', 'Euro against the currencies of trading partners', s['EUROINDEX'], de.bundesbank('BBEE1/D.I10.AAA.XZE022.A.AABAN.M00', '2025-01-01'), 'Bundesbank, its own copy', 2, 0.001, 'index', n=200)

    def supply():
        for k, nm, c in (('M1Y', 'Cash and money in current accounts (M1)', 'M10'), ('M3Y', 'Broad money (M3)', 'M30')):
            lv, fl = (ecb(f'BSI/M.U2.Y.V.{c}.X.{x}.U2.2300.Z01.E', lambda p: p + '-01') for x in (1, 4))
            ds = sorted(set(lv) & set(fl))
            idx = {ds[0]: 1.0}
            for a, b in zip(ds, ds[1:]):
                idx[b] = idx[a] * (1 + fl[b] / lv[a])
            series('Germany', f'{nm}, growth over a year', s[k], {d: (v / idx[p] - 1) * 100 for d, v in idx.items() if (p := f'{int(d[:4]) - 1}{d[4:]}') in idx}, 'worked out from the European Central Bank\'s monthly amounts and flows', 3, 0.05, n=24)
    yield supply


def german_energy():
    D = J('de_energy.json')
    if not D:
        return
    Y, s = D['years'], {k: dict(v) for k, v in D['series'].items()}
    yr = lambda fn: {y + '-01-01': fn(v) for y, v in Y.items()}  # noqa: E731
    x = lambda v, f, i: v.get(f, {}).get(i, 0)  # noqa: E731
    fuels = ('lig', 'coal', 'oil', 'gas', 'nuc', 'ren', 'bio', 'elec', 'heat')

    def adds_up():
        series('Germany', 'Energy used: the fuels added up', yr(lambda v: sum(x(v, f, 'supply') for f in fuels)), yr(lambda v: x(v, 'all', 'supply')), 'Eurostat, its own total', 1, 0.001, 'TWh', True, n=36)
        series('Germany', 'Energy by user, added up over fuels and users', yr(lambda v: sum(x(v, f, u) for f in fuels for u in ('ind', 'tra', 'res', 'serv'))), yr(lambda v: x(v, 'all', 'final')), 'Eurostat, its own total', 1, 0.001, 'TWh', True, n=36)
        series('Germany', 'Electricity made: the sources added up', {d: sum(s[k][d] for k in ('PLIG', 'PCOAL', 'PGAS', 'PNUC', 'PWIND', 'PSUN', 'PWATER', 'PBIO', 'POIL', 'PSTORE', 'PREST')) for d in s['PALL']}, s['PALL'], 'Eurostat, its own total', 1, 0.01, 'TWh', True, n=36)
        series('Germany', 'Net imports of energy, share of energy used', s['DEPEND'], yr(lambda v: (x(v, 'all', 'imp') - x(v, 'all', 'exp')) / x(v, 'all', 'supply') * 100), 'worked out from the energy balance', 3, 0.2, n=30)
        gas = {}
        for d, v in s['MGAS'].items():
            gas.setdefault(d[:4] + '-01-01', []).append(v / 3600 * 0.9025)
        series('Germany', 'Natural gas used: twelve months added up, without the heat of the steam', {d: sum(v) for d, v in gas.items() if len(v) == 12}, yr(lambda v: x(v, 'gas', 'supply')), 'Eurostat, yearly energy balance', 1, 0.05, 'TWh', True, n=8)
    yield adds_up

    def others():
        rows = [r for r in csv.DictReader(io.StringIO(get('https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv', timeout=120).decode('utf-8-sig'))) if r['country'] == 'Germany']
        their = lambda c: {r['year'] + '-01-01': float(r[c]) for r in rows if r[c]}  # noqa: E731
        for nm, ours, c, tol in (('Electricity from wind', s['PWIND'], 'wind_electricity', 0.05), ('Electricity from the sun', s['PSUN'], 'solar_electricity', 0.1), ('Electricity from coal, without steelworks\' gases', {d: v + s['PCOAL'][d] - s['PCOALGAS'][d] for d, v in s['PLIG'].items()}, 'coal_electricity', 0.12), ('Electricity from nuclear plants', s['PNUC'], 'nuclear_electricity', 0.08)):
            t = {d: v for d, v in their(c).items() if v > 1}
            series('Germany', nm, ours, t, 'Ember and the Energy Institute, via Our World in Data', 2, tol, 'TWh', True, n=8, note='theirs can leave out the power that plants use themselves')
        for nm, k, c, tol in (('Natural gas used', ('gas',), 'gas_consumption', 0.06), ('Coal used', ('lig', 'coal'), 'coal_consumption', 0.08)):
            series('Germany', f'{nm}, the year', yr(lambda v: sum(x(v, f, 'supply') for f in k)), their(c), 'Energy Institute, via Our World in Data', 2, tol, 'TWh', True, n=8)
    yield others

    def fossil():
        ours = yr(lambda v: sum(x(v, f, 'supply') for f in ('lig', 'coal', 'oil', 'gas')) / x(v, 'all', 'supply') * 100)
        series('Germany', 'Coal, oil and gas, share of energy used', ours, {(y if len(y) > 4 else y + '-01-01'): v for y, v in wb('EG.USE.COMM.FO.ZS', 'DEU').items()}, 'International Energy Agency, via the World Bank', 2, 3, 'pts', n=8, note='theirs leaves out fuel for flights abroad and ships')
    yield fossil


def german_oilgas():
    import de
    D = J('de_oilgas.json')
    if not D:
        return
    s, P = {k: dict(v) for k, v in D['series'].items()}, D['partners']

    def years(k, n=12):  # whole years only
        by = {}
        for d, v in s[k].items():
            by.setdefault(d[:4] + '-01-01', []).append(v)
        return {d: sum(v) for d, v in by.items() if len(v) == n}

    def yearly():
        for nm, m, y, tol in (('Gas output', 'GPROD', 'YGPROD', 0.1), ('Crude oil output', 'OPROD', 'YOPROD', 0.05), ('Crude oil imports', 'OIMP', 'YOIMP', 0.03), ('Crude oil processed', 'OINTAKE', 'YOINTAKE', 0.03), ('Oil products used', 'FUSE', 'YFUSE', 0.05)):
            series('Germany', f'{nm}: twelve months added up', years(m), s[y], 'Eurostat, yearly tables', 1, tol, 'TWh' if m[0] == 'G' else 'Mt', True, n=8, note='the monthly gas figures are early ones, as the page says' if m == 'GPROD' else '')
        b = {k[0]: v for k, v in de.euro('nrg_bal_c', since='2012', unit='TJ', siec='G3000', nrg_bal=['GAE', 'TO_BNG', 'STATDIFF', 'TI_E', 'TI_EHG_E', 'INTMARB']).items()}
        at = lambda k, d: (b.get(k, {}).get(d) or 0) / 3600  # noqa: E731
        series('Germany', 'Gas used: the users added up', s['USUM'], {d: at('GAE', d) + at('TO_BNG', d) - at('STATDIFF', d) - at('INTMARB', d) - (at('TI_E', d) - at('TI_EHG_E', d)) for d in b['GAE']}, 'Eurostat: gas supplied, biogas added, less the difference between its surveys', 1, 0.005, 'TWh', True, n=12)
        for k, nm, m in (('gasin', 'Gas imports', 'GIMP'), ('gasout', 'Gas exports', 'GEXP'), ('oilin', 'Crude oil imports', 'OIMP'), ('fuelin', 'Fuel imports', 'FIMP'), ('fuelout', 'Fuel exports', 'FEXP')):
            t = P[k]
            add('Germany', f'{nm} by country, total of 12 months', t['total'], sum(sorted(((d, v) for d, v in s[m].items() if d <= t['to']))[i][1] for i in range(-12, 0)), 'Eurostat, monthly balance', 1, 0.02, 'TWh' if k[:3] == 'gas' else 'Mt', t['to'], True)
        moved = {}
        ds = sorted(s['GSTOCK'])
        raw = next(iter(de.euro('nrg_cb_gasm', since='2023-01', unit='TJ_GCV', nrg_bal='STK_CHG_MG').values()))
        for a, b in zip(ds, ds[1:]):
            if b in raw:
                moved[b] = s['GSTOCK'][b] - s['GSTOCK'][a]
        series('Germany', 'Gas put into store, a month', moved, {d: v / 3600 for d, v in raw.items()}, 'Eurostat, stock change in the monthly balance', 2, 4, 'TWh', n=24)
    yield yearly

    def others():
        rows = [r for r in csv.DictReader(io.StringIO(get('https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv', timeout=120).decode('utf-8-sig'))) if r['country'] == 'Germany']
        gas = {r['year'] + '-01-01': float(r['gas_production']) for r in rows if r['gas_production']}
        series('Germany', 'Gas output, a year', {d: v * 0.9025 for d, v in s['YGPROD'].items()}, gas, 'Energy Institute, via Our World in Data', 2, 0.05, 'TWh', True, n=7, note='without the heat of the steam; from 2018, because Eurostat\'s earlier years run 10% to 20% higher in places, as the page says')
    yield others


def german_power():
    import de
    D = J('de_power.json')
    if not D:
        return
    s, E = {k: dict(v) for k, v in D['series'].items()}, {k: dict(v) for k, v in (J('de_energy.json') or {'series': {}})['series'].items()}

    def years(*ks):  # whole years only
        by = {}
        for k in ks:
            for d, v in s[k].items():
                by.setdefault(d[:4] + '-01-01', []).append(v)
        return {d: sum(v) for d, v in by.items() if len(v) == 12 * len(ks)}

    def yearly():
        for nm, ks, k, tol in (('wind on land', ('MLAND',), 'YLAND', 0.09), ('wind at sea', ('MSEA',), 'YSEA', 0.09), ('the sun', ('MSUN',), 'YSUN', 0.09)):
            series('Germany', f'Electricity from {nm}: twelve months added up', years(*ks), s[k], 'Eurostat, yearly tables', 1, tol, 'TWh', True, n=8, note='monthly figures leave out some small plants')
        series('Germany', 'Electricity from wind: on land and at sea added up', {d: s['YLAND'][d] + s['YSEA'][d] for d in s['YLAND']}, s['YWIND'], 'Eurostat, yearly balance', 1, 0.01, 'TWh', True, n=12)
        for nm, m, k in (('Power bought from abroad', 'MIN', 'in'), ('Power sold abroad', 'MOUT', 'out')):
            series('Germany', f'{nm}: twelve months added up', years(m), {y + '-01-01': v['TOTAL'] for y, v in D['trade'][k].items()}, 'Eurostat, yearly trade by country', 1, 0.02, 'TWh', True, n=12)
        series('Germany', 'Solar panels: the sizes added up', {d: s['SROOF'][d] + s['SBARN'][d] + s['SFIELD'][d] for d in s['SROOF']}, s['CSUN'], 'Eurostat, its own total', 1, 0.005, 'GW', True, n=6)
        home = {d: v for d, v in D['prices']['home']['full']['DE']}
        both = {y: (home[f'{y}-01-01'] + home[f'{y}-07-01']) / 2 for y in {d[:4] for d in home} if f'{y}-01-01' in home and f'{y}-07-01' in home}
        series('Germany', 'Price of power for homes: the parts added up', {d: sum(s[k][d] for k in ('BENERGY', 'BWIRES', 'BLEVIES', 'BVAT')) for d in s['BVAT']}, {y + '-01-01': v for y, v in both.items()}, 'average of the two half-years, from another table', 2, 1.5, 'cents', n=7, note='the parts are weighted by how much was used')
    yield yearly

    def others():
        rows = [r for r in csv.DictReader(io.StringIO(get('https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv', timeout=120).decode('utf-8-sig'))) if r['country'] == 'Germany']
        their = lambda c: {r['year'] + '-01-01': float(r[c]) for r in rows if r[c]}  # noqa: E731
        series('Germany', 'Electricity from wind: twelve months added up', years('MLAND', 'MSEA'), their('wind_electricity'), 'Ember and the Energy Institute, via Our World in Data', 2, 0.05, 'TWh', True, n=8)
        bought, sold = years('MIN'), years('MOUT')
        series('Germany', 'Power bought from abroad, less sold', {d: v - sold[d] for d, v in bought.items() if d in sold}, their('net_elec_imports'), 'Ember, via Our World in Data', 2, 6, 'TWh', n=10, note='theirs counts trade agreed in the market in some years and flows over the wires in others')
    yield others


def german_mortgages():
    import de
    D = J('de_mortgages.json')
    if not D:
        return
    s, B = {k: dict(map(tuple, v)) for k, v in D['series'].items()}, {k: dict(map(tuple, v)) for k, v in J('de_banks.json')['series'].items() if k in ('VHOMES', 'RHOMESNEW')}

    def adds_up():
        parts = lambda *ks: {d: sum(s[k][d] for k in ks) / 1000 for d in s[ks[0]] if all(d in s[k] for k in ks)}  # noqa: E731
        whole = {d: v / 1000 for d, v in B['VHOMES'].items()}
        series('Germany', 'Home loans agreed: the lengths of fixed term added up', parts('VFLOAT', 'VTO5', 'VTO10', 'VOVER10'), whole, 'European Central Bank, published total', 1, 0.002, '€bn', True, n=60)
        series('Germany', 'Home loans agreed: new ones plus old ones on new terms', parts('VNEW', 'VCHANGED'), whole, 'European Central Bank, published total', 1, 0.002, '€bn', True, n=60)
        mix = {d: (s['VNEW'][d] * s['RNEW'][d] + s['VCHANGED'][d] * s['RCHANGED'][d]) / (s['VNEW'][d] + s['VCHANGED'][d]) for d in s['RNEW'] if d in s['RCHANGED']}
        series('Germany', 'Rate on new home loans, from its two parts', mix, B['RHOMESNEW'], 'European Central Bank, its own average', 1, 0.02, n=60)
        own = D['tenure']
        y = max(own['OWN']['DE'])
        series('Germany', f'People who own and people who rent, by country, {y[:4]}', {c: own['OWN'][c][y] + own['RENT'][c][y] for c in own['OWN'] if y in own['OWN'][c]}, {c: 100 for c in own['OWN']}, 'everybody', 3, 0.15)
        series('Germany', 'Owners with and without a loan, added up', {d: own['OWN_L']['DE'][d] + own['OWN_NL']['DE'][d] for d in own['OWN']['DE']}, own['OWN']['DE'], 'Eurostat, its own total', 1, 0.15, n=20)
    yield adds_up

    def rents():
        series('Germany', 'Rents, change over a year', {d: (v / s['RENT'][f'{int(d[:4]) - 1}{d[4:]}'] - 1) * 100 for d, v in s['RENT'].items() if f'{int(d[:4]) - 1}{d[4:]}' in s['RENT']}, next(iter(de.euro('prc_hicp_minr', since='2020', unit='RCH_A', coicop18='CP041').values())), 'Eurostat, its own rate', 1, 0.06, n=24)
    yield rents


def german_forecasts():
    import re
    import subprocess
    import tempfile
    import de
    D = J('de_forecast.json')
    if not D:
        return
    R, A = D['rounds'], D['actual']
    W = 'https://www.ecb.europa.eu'

    def printed():  # the table the ECB publishes as a PDF, for the newest round with single countries
        made = max(R)[:7].replace('-', '')
        page = get(f'{W}/press/projections/html/index.en.html').decode('utf-8', 'replace')
        page = get(W + re.search(rf'"(/press/projections/html/ecb\.projections{made}_[^"#]+)"', page)[1]).decode('utf-8', 'replace')
        with tempfile.NamedTemporaryFile(suffix='.pdf') as f:
            f.write(get(W + re.search(rf'"(/pub/pdf/other/[^"]*breakdown{made}[^"]*\.pdf)"', page)[1]))
            f.flush()
            text = subprocess.run(['pdftotext', '-layout', f.name, '-'], capture_output=True, timeout=40).stdout.decode('utf-8', 'replace')
        head = re.search(r'^\s*((?:20\d\d\s+)+)$', text, re.M)[1].split()
        n = len(head) // 3
        for c, nm in (('DE', 'Germany'), ('EA', 'euro area'), ('FR', 'France'), ('IT', 'Italy'), ('ES', 'Spain'), ('NL', 'The Netherlands'), ('AT', 'Austria')):
            v = [float(x) for x in re.search(rf'^\s*{nm}((?:\s+-?\d+\.\d)+)\s*$', text, re.M)[1].split()]
            theirs = {f'{k} {y}': v[i * n + j] for i, k in enumerate(('gdp', 'cpi', 'jobless')) for j, y in enumerate(head[:n])}
            series('Germany', f'Forecasts of the central banks: {"the euro area" if c == "EA" else nm.replace("The ", "the ")}', {f'{k} {y}': x for k in ('gdp', 'cpi', 'jobless') for y, x in D['peers'][c][k].items()}, theirs, 'European Central Bank, the table it prints', 1, 0.001)
    yield printed

    def outcomes():
        eu = lambda ds, **f: next(iter(de.euro(ds, since='2000', **f).values()))  # noqa: E731
        yr = lambda s: {y + '-01-01': v for y, v in s.items()}  # noqa: E731
        q = {}
        for d, v in eu('namq_10_gdp', s_adj='SCA', unit='CLV_PCH_SM', na_item='B1GQ').items():
            q.setdefault(d[:4] + '-01-01', []).append(v)
        series('Germany', 'Growth in the calendar year', yr(A['gdp']), {d: sum(v) / 4 for d, v in q.items() if len(v) == 4}, 'Eurostat, the average of its growth on a year before', 1, 0.15, n=20)
        rows = csv.DictReader(io.StringIO(get(f'{de.ECB}MPD/A.DE.URX.F.G{max(R)[2:4]}+A{max(R)[2:4]}.?format=csvdata').decode('utf-8-sig')))
        series('Germany', 'Unemployment in the calendar year', yr(A['jobless']), {r['TIME_PERIOD'] + '-01-01': float(r['OBS_VALUE']) for r in rows if r['OBS_STATUS'] == 'A' and r['OBS_VALUE']}, 'European Central Bank, past years in the newest forecast', 1, 0.11, n=20)
        series('Germany', 'Inflation in the calendar year', yr(A['cpi']), eu('prc_hicp_ainr', unit='RCH_A_AVG', coicop18='TOTAL'), 'Eurostat, its own yearly rate', 1, 0.11, n=20)
    yield outcomes


def uk_power():
    D, M = J('uk_power.json'), J('uk_power_map.json')
    if not D:
        return
    s, K, U = {k: dict(v) for k, v in D['series'].items()}, (J('uk.json') or {}).get('series', {}), 'United Kingdom'

    def total(k, n):  # whole years only
        by = {}
        for d, v in s[k].items():
            by.setdefault(d[:4] + '-01-01', []).append(v)
        return {d: sum(v) for d, v in by.items() if len(v) == n}

    def adds_up():
        for nm, k in (('all sources', 'ALL'), ('wind', 'WIND'), ('gas', 'GAS'), ('nuclear', 'NUC'), ('the sun', 'SUN')):
            series('UK', f'Electricity from {nm}: four quarters added up', total('Q' + k, 4), s['Y' + k], 'DESNZ, Digest of UK Energy Statistics 5.6', 1, 0.02, 'TWh', True, n=8, note='the quarterly tables are revised more often')
        series('UK', 'Electricity made: the sources added up', {d: sum(s['Y' + k][d] for k in ('COAL', 'OIL', 'GAS', 'NUC', 'HYDRO', 'WIND', 'TIDE', 'SUN', 'BIO', 'OTHER', 'STORE')) for d in s['YALL']}, s['YALL'], 'DESNZ, its own total', 1, 0.002, 'TWh', True, n=30)
        series('UK', 'Solar panels: the monthly table in December', {d[:4] + '-01-01': v for d, v in s['MSUN'].items() if d[5:7] == '12'}, s['CSUN'], 'DESNZ, Digest of UK Energy Statistics 6.2', 1, 0.02, 'GW', True, n=3, note='for some earlier years the department has revised the monthly table and not the yearly one, by up to 3%; the page says so')
        series('UK', 'Solar panels: the sizes added up', {d: s['SROOF'][d] + s['SMID'][d] + s['SBIG'][d] for d in s['SROOF']}, s['MSUN'], 'DESNZ, its own total', 1, 0.005, 'GW', True, n=24)
        for nm, k, y in (('bought from', 'QIN', 'LIN'), ('sold', 'QOUT', 'LOUT')):
            series('UK', f'Power {nm} abroad: four quarters added up', total(k, 4), s[y], 'DESNZ, Digest of UK Energy Statistics 5.13', 1, 0.02, 'TWh', True, n=10)
        for nm, i, y in (('bought from', 0, 'LIN'), ('sold', 1, 'LOUT')):
            series('UK', f'Power {nm} abroad: the neighbours added up', {f'{x}-01-01': sum(o[x][i] for o in D['links'].values() if x in o) for x in D['links']['FR']}, s[y], 'DESNZ, its own total', 1, 0.005, 'TWh', True, n=20)
        series('UK', 'Power used by homes: twelve months of sales', total('DHOME', 12), s['UHOME'], 'DESNZ, Digest of UK Energy Statistics 5.2', 1, 0.04, 'TWh', True, n=8, note='the yearly figure adds the power homes make for themselves')
        series('UK', 'Power used by industry: the industries added up', {d: sum(s['U' + k][d] for k in ('STEEL', 'METAL', 'MINERAL', 'CHEM', 'MECH', 'ELEC', 'CARS', 'FOOD', 'TEXTILE', 'PAPER', 'OTHERIND', 'BUILD')) for d in s['UINDUSTRY']}, s['UINDUSTRY'], 'DESNZ, its own total', 1, 0.002, 'TWh', True, n=20)
        y = max(D['use'])
        add('UK', 'Power used, Great Britain: the regions added up', sum(v[2] for n, v in D['use'][y].items() if n != 'Great Britain'), D['use'][y]['Great Britain'][2], 'DESNZ, its own total', 1, 0.02, 'TWh', y, True, 'the total holds sales that could not be placed')
        add('UK', 'Power stations on the map, added up', sum(r[6] for r in M['plants']) / 1000, D['stations']['summary']['Major power producer|Total'] / 1000, 'DESNZ, its own total (5.11)', 1, 0.002, 'GW', D['stations']['asof'], True)
        sea = sum(r[6] for r in M['plants'] if r[5] == 'sea') / 1000
        add('UK', 'Wind farms at sea on the map, added up', sea, max(s['CSEA'].items())[1], 'DESNZ, Digest of UK Energy Statistics 6.2, end of the year before', 1, 0.06, 'GW', D['stations']['asof'], True)
        yr, (unit, bill) = max(D['region'][U].items())
        add('UK', "A year's electricity bill for 3,400 kWh", s['BILL'][yr + '-01-01'], unit * 34, 'pence a kWh for the same use, table 2.2.3', 3, 1.5, 'pounds', yr)
    yield adds_up

    def others():
        rows = [r for r in csv.DictReader(io.StringIO(get('https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv', timeout=120).decode('utf-8-sig'))) if r['country'] == U]
        their = lambda c: {r['year'] + '-01-01': float(r[c]) for r in rows if r[c]}  # noqa: E731
        for nm, k, c, tol in (('wind', 'YWIND', 'wind_electricity', 0.05), ('gas', 'YGAS', 'gas_electricity', 0.06), ('nuclear', 'YNUC', 'nuclear_electricity', 0.12), ('the sun', 'YSUN', 'solar_electricity', 0.08)):
            series('UK', f'Electricity from {nm}', s[k], their(c), 'Ember and the Energy Institute, via Our World in Data', 2, tol, 'TWh', True, n=8, note='theirs can leave out the power that plants use themselves')
        series('UK', 'Power bought from abroad, less sold', {d: v - s['LOUT'][d] for d, v in s['LIN'].items()}, their('net_elec_imports'), 'Ember, via Our World in Data', 2, 2.5, 'TWh', n=8)
    yield others

    def germany_in_pence():
        P, X = J('de_power.json'), {d[:10]: v for d, v in K.get('GBPEUR', [])}
        if not P or not X:
            return
        for nm, k in (('homes', 'home'), ('mid-sized firms', 'firm')):
            ours, theirs = dict(D['eu'][k]['full']['Germany']), {}
            for d, v in P['prices'][k]['full']['DE']:
                a, b = (d, d[:4] + '-07-01') if d[5:7] == '01' else (d, d[:4] + '-12-31')
                fx = [x for t, x in X.items() if a <= t < b]
                if fx:
                    theirs[d] = v / (sum(fx) / len(fx))
            series('UK', f'Price of power for German {nm}, in pence', ours, theirs, "Eurostat's price in euros, at the half-year's average pound", 3, 0.03, 'pence', True, n=4)
    yield germany_in_pence


def india_power():
    D = J('in_power.json')
    if not D:
        return
    s, G = {k: dict(v) for k, v in D['series'].items()}, (J('in_gov.json') or {}).get('series', {})

    def total(*ks):  # whole financial years, dated as the government's yearly file is
        by = {}
        for k in ks:
            for d, v in s[k].items():
                by.setdefault(f"{int(d[:4]) - (d[5:7] < '04')}-10-01", []).append(v)
        return {d: sum(v) for d, v in by.items() if len(v) == 12 * len(ks)}

    def adds_up():
        for nm, ks, k, tol in (('coal and lignite', ('MCOAL',), 'P:Coal', 0.02), ('nuclear', ('MNUC',), 'P:Nuclear', 0.02), ('rivers and dams', ('MHYDRO',), 'P:Hydro', 0.03)):
            series('India', f'Electricity from {nm}: daily reports added up', total(*ks), dict(G.get(k, [])), 'Ministry of Power, yearly by source, via data.gov.in', 2, tol, 'TWh', True, n=4, note='the daily reports are not revised')
        # the daily reports miss roofs and small farms, so sun and wind are compared by how fast they grow
        up = lambda x: {d: (v / x[p] - 1) * 100 for d, v in x.items() if (p := f'{int(d[:4]) - 1}{d[4:]}') in x}  # noqa: E731
        series('India', 'Growth of sun and wind power on the year before', up(total('MSUN', 'MWIND')), up({d: v + dict(G['P:Wind'])[d] for d, v in G.get('P:Solar', [])}), 'Ministry of Power, yearly by source, via data.gov.in', 2, 2, '%', n=3, note='from 2022-23: in their first year the daily reports covered less, so growth in 2021-22 comes out 2 points too high')
        c = {d: s['CSOLID'][d] + s['CGAS'][d] + s['COIL'][d] + s['CHYDRO'][d] + s['CNUC'][d] + s['CGREEN'][d] for d in s['CALL']}
        series('India', 'Capacity: the sources added up', c, s['CALL'], 'Central Electricity Authority, its own total', 1, 0.001, 'GW', True, n=60)
        last = max(s['CALL'])
        add('India', 'Capacity: the states added up', sum(o[last][4] for o in D['states']['cap'].values() if last in o), s['CALL'][last], 'Central Electricity Authority, its own total', 1, 0.001, 'GW', last, True)
        need = {}
        for o in D['states']['need'].values():
            for y, v in o.items():
                need[y] = need.get(y, 0) + v[0]
        nat = total('NEED')
        series('India', 'Electricity needed: the states added up', {f'{y[:4]}-10-01': v for y, v in need.items()}, nat, 'Central Electricity Authority, its own total', 1, 0.03, 'TWh', True, n=5, note='the Damodar Valley Corporation is not a state and is left out')
        coal = sum(r[4] for r in D['stations']['list'] if r[3] == 'COAL') / 1000
        add('India', 'Coal stations in the list, added up', coal, s['CSOLID'][last], 'Central Electricity Authority, capacity by source', 1, 0.02, 'GW', D['stations']['to'], True)
        peak = {}
        for d, v in s['PEAK'].items():
            y = f"{int(d[:4]) - (d[5:7] < '04')}-10-01"
            peak[y] = max(peak.get(y, 0), v)
        series('India', 'Highest demand in the year', {y: v for y, v in peak.items() if y in nat}, dict(G.get('PEAK', [])), 'Ministry of Power, yearly peak demand, via data.gov.in', 2, 0.01, 'GW', True, n=5)
    yield adds_up

    def others():
        rows = [r for r in csv.DictReader(io.StringIO(get('https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv', timeout=120).decode('utf-8-sig'))) if r['country'] == 'India']
        their = lambda c: {r['year'] + '-01-01': float(r[c]) for r in rows if r[c]}  # noqa: E731

        def cal(k):
            by = {}
            for d, v in s[k].items():
                by.setdefault(d[:4] + '-01-01', []).append(v)
            return {d: sum(v) for d, v in by.items() if len(v) == 12}
        series('India', 'Electricity from nuclear plants in the calendar year', cal('MNUC'), their('nuclear_electricity'), 'Ember and the Energy Institute, via Our World in Data', 2, 0.05, 'TWh', True, n=4, note='their coal, sun and wind take in factories and roofs, so only nuclear is alike')
    yield others

    def each():
        t = (J('in_states.json') or {}).get('t', {})
        y = max(set(t['power']['MH']) & set(t['pop']['MH']) & set(D['states']['need']['MH']))
        ours = {c: o[y][1] * 1000 / t['pop'][c][y] for c, o in D['states']['need'].items() if y in o and t['pop'].get(c, {}).get(y, 0) > 10}
        series('India', f'Electricity supplied per person, large states, {y}', ours, {c: o[y] for c, o in t['power'].items() if o.get(y)}, 'Reserve Bank of India, Handbook of Statistics on Indian States', 2, 0.08, 'units', True, n=40, note='the two use slightly different counts of people')
    yield each

    def prices():  # the old index against the new one
        P = D['prices']
        both = {d: v for d, v in P['wpi'].items() if d in P['wpiold']}
        up = lambda x: {d: (v / x[p] - 1) * 100 for d, v in x.items() if (p := f'{int(d[:4]) - 1}{d[4:]}') in x}  # noqa: E731
        series('India', 'Wholesale price of electricity, change on the year, on the two indexes', up(both), up(P['wpiold']), 'Ministry of Statistics, 2011-12 index', 1, 5, '%', n=6, note='the new index weighs sun and wind, which the old one did not')
    yield prices


def german_overview():
    """The figures the two German overview pages work out for themselves"""
    import de
    D, B, R = J('de.json'), J('de_trade.json'), J('de_states.json')
    names = {'B-E': 'industry and energy', 'F': 'construction', 'G-I': 'shops, transport and hotels', 'J': 'information and communication', 'K': 'finance and insurance', 'L': 'real estate', 'M_N': 'professional and support services', 'O-Q': 'public services, schools and health', 'TOTAL': 'all industries'}

    def growth():
        pub = {k[0]: v for k, v in de.euro('namq_10_a10', since='2014', unit='CLV_PCH_SM', s_adj='SCA', na_item='B1G', nace_r2=list(names)).items()}
        for k, n in names.items():
            lv = dict(D['real'][k])
            series('Germany', f'Real output on a year earlier, {n}', {d: (v / b - 1) * 100 for d, v in lv.items() if (b := lv.get(f'{int(d[:4]) - 1}{d[4:]}'))}, pub[k], 'Eurostat, its own growth rate', 1, 0.06, n=24)
    yield growth

    def shares():
        W = D['sectors']
        y = max(W['TOTAL'])
        add('Germany', 'Shares of the economy: the ten industries added up', sum(W[k][y] for k in ('A', 'B-E', 'F', 'G-I', 'J', 'K', 'L', 'M_N', 'O-Q', 'R-U')) / W['TOTAL'][y] * 100, 100, 'Eurostat, its own total', 1, 0.05, asof=y)
        j = R['jobs']['DE']
        y = max(j)
        add('Germany', 'People in work: the industries added up', sum(j[y].values()) / 1000, R['jobstotal']['DE'][y] / 1000, 'Eurostat, its own total', 1, 0.02, 'million', y)
    yield shares

    def account():
        def four(p):
            return {d: sum(x[1] for x in p[i - 3:i + 1]) for i, (d, _) in enumerate(p) if i > 2}
        ca, gdp = four(B['bop']['CA']), four(B['gdp'])
        ours = {d[:4] + '-01-01': v / gdp[d] * 100 for d, v in ca.items() if d[5:7] == '10' and d in gdp}
        series('Germany', 'Current account, share of GDP', ours, {y + '-01-01' if len(y) == 4 else y: v for y, v in wb('BN.CAB.XOKA.GD.ZS', 'DEU').items()}, 'International Monetary Fund, via the World Bank', 2, 0.5, n=8)
    yield account


def germany():
    import de
    D = J('de.json')
    if not D:
        return
    sr = {k: dict(v) for k, v in D['series'].items()}

    def growth(s, lag, months):  # change on `lag` periods of `months` months before
        out = {}
        for d, v in s.items():
            m = int(d[:4]) * 12 + int(d[5:7]) - 1 - lag * months
            b = s.get(f'{m // 12}-{m % 12 + 1:02d}-01')
            if b:
                out[d] = (v / b - 1) * 100
        return out

    def eu(ds, **f):
        r = de.euro(ds, since='2014', **f)
        if len(r) != 1:
            raise ValueError(f'{ds}: {len(r)} series')
        return next(iter(r.values()))
    ES = 'Eurostat, its own published growth rate'
    sca = dict(s_adj='SCA')
    for k, nm, item in (('GDP', 'Real GDP', 'B1GQ'), ('CONS', 'Household spending', 'P31_S14_S15'), ('INVEST', 'Investment', 'P51G')):
        yield lambda k=k, nm=nm, item=item: series('Germany', f'{nm}, year over year', growth(sr[k], 4, 3), eu('namq_10_gdp', unit='CLV_PCH_SM', na_item=item, **sca), ES, 2, 0.06, n=40)
    yield lambda: series('Germany', 'Real GDP, quarter on quarter', growth(sr['GDP'], 1, 3), eu('namq_10_gdp', unit='CLV_PCH_PRE', na_item='B1GQ', **sca), ES, 2, 0.06, n=40)
    for k, nm, ds, f in (('MANUF', 'Factory output', 'sts_inpr_m', dict(indic_bt='PRD', nace_r2='C')), ('CARS', 'Output of cars and parts', 'sts_inpr_m', dict(indic_bt='PRD', nace_r2='C29'))):
        yield lambda k=k, nm=nm, ds=ds, f=f: series('Germany', f'{nm}, year over year', growth(sr[k], 12, 1), eu(ds, s_adj='CA', unit='PCH_SM', **f), ES, 2, 1.0, n=36, note='Eurostat works this out before adjusting for the season')
    yield lambda: series('Germany', 'Producer prices, year over year', growth(sr['PPI'], 12, 1), eu('sts_inppd_m', s_adj='NSA', unit='PCH_SM', nace_r2='B-E36'), ES, 2, 0.1, n=60)
    yield lambda: series('Germany', 'House prices, year over year', sr['HOUSEPRICEY'], growth(sr['HOUSEPRICE'], 4, 3), 'worked out from Eurostat\'s index', 2, 0.15, n=36, note='the index has one decimal, which moves the rate by up to 0.1, and the published rate is rounded')

    def exports():
        gdp = eu('namq_10_gdp', unit='PC_GDP', na_item='P6', **sca)
        series('Germany', 'Exports, share of GDP', {d: v / sr['GDPCASH'][d] * 100 for d, v in sr['EXPORTS'].items() if d in sr['GDPCASH']}, gdp, 'Eurostat, its own published share', 2, 0.06, n=40)
    yield exports

    def industries():
        parts = ('A', 'B-E', 'F', 'G-I', 'J', 'K', 'L', 'M_N', 'O-Q', 'R-U')
        t = D['sectors']['TOTAL']
        series('Germany', 'The ten industries add up to the economy', {f'{y}-01-01': sum(D['sectors'][p][y] for p in parts) for y in t if all(y in D['sectors'][p] for p in parts)}, {f'{y}-01-01': v for y, v in t.items()}, 'Eurostat, published total', 2, 0.001, '€bn', True, n=30)
    yield industries

    def cars():
        ks = ('CARPETROL', 'CARDIESEL', 'CARHYBRID', 'CARPLUGIN', 'CARELECTRIC')
        series('Germany', 'New cars by engine add up to all new cars', {d: sum(sr[k][d] for k in ks) for d in sr['CARPETROL'] if all(d in sr[k] for k in ks)}, sr['CARTOTAL'], 'Eurostat, published total', 2, 0.02, 'thousand', True, n=9, note='gas-powered and other cars, under 2%, are not shown')
    yield cars

    def bund():
        by = {}
        for d, v in sr['BUND10'].items():
            by.setdefault(d[:7] + '-01', []).append(v)
        series('Germany', '10-year Bund, monthly average', {d: sum(v) / len(v) for d, v in list(by.items())[1:-1]}, fred('IRLTLT01DEM156N'), 'OECD via FRED (IRLTLT01DEM156N)', 2, 0.2, n=60, note='the OECD may use a different benchmark bond')
    yield bund


# ------------------------------------------------------------------ energy

    F = J('de_public.json')
    if F:
        yr = lambda o: {f'{y}-01-01': v for y, v in o.items()}  # noqa: E731
        gdpq, qs = dict(F['gdp']), sorted(d for d, _ in F['gdp'])
        gdpy = {y: sum(gdpq[f'{y}-{m}-01'] for m in ('01', '04', '07', '10')) for y in {q[:4] for q in qs} if all(f'{y}-{m}-01' in gdpq for m in ('01', '04', '07', '10'))}
        four = {q: sum(gdpq[x] for x in qs[i - 3:i + 1]) for i, q in enumerate(qs) if i > 2}

        def purse():
            Y_, PUB = F['year'], 'Eurostat, its own published share of GDP'
            for k, nm in (('B9', 'Surplus or deficit'), ('TR', 'Public revenue'), ('TE', 'Public spending'), ('P51G', 'Public investment'), ('D41PAY', 'Public interest paid')):
                series('Germany', f'{nm}, % of GDP', {d: v / gdpy[d[:4]] * 100 for d, v in Y_['all'][k] if d[:4] in gdpy}, dict(F['share'][k]), PUB, 2, 0.08, n=26)
            series('Germany', 'Deficits of the four levels of government add up', {d: sum(dict(Y_[x]['B9'])[d] for x in ('federal', 'states', 'towns', 'social')) for d, _ in Y_['all']['B9']}, dict(Y_['all']['B9']), 'Eurostat, published total', 2, 0.01, '€bn', n=31)
            series('Germany', 'Public debt, % of GDP', {d: v / four[d] * 100 for d, v in F['debt']['all'] if d in four}, sr['DEBTPCT'], PUB, 2, 0.15, n=60)
            if F.get('bis'):
                series('Germany', 'Public debt, % of GDP, a second source', sr['DEBTPCT'], dict(F['bis']['G']), 'Bank for International Settlements', 2, 0.6, n=60)
        yield purse

        def federal():
            N = F['budget']
            p, b, A = N['plan'], N['brake'], 'Federal Court of Audit, the figure it prints itself'
            series('Germany', 'Federal budget: revenue less spending', yr({y: v - p['spending']['act'][y] for y, v in p['revenue']['act'].items()}), yr(N['balance']), A, 1, 0.15, '€bn', n=10, note='rounded to €0.1 billion in the reports')
            series('Germany', 'Debt brake: limit from its parts', yr({y: v - b['cycle'][y] - b['finance'][y] for y, v in b['limit'].items()}), yr(b['allowed']), A, 1, 0.25, '€bn', n=15, note='rounded to €0.1 billion in the reports')
            series('Germany', 'Debt brake: structural borrowing from its parts', yr({y: v + b['cycle'][y] + b['finance'][y] for y, v in b['counted'].items()}), yr(b['structural']), A, 1, 0.25, '€bn', n=15, note='rounded to €0.1 billion in the reports')
        yield federal
    X = J('de_trade.json')
    if X:
        import csv
        import io
        BP, PT = X['bop'], 'Eurostat, published total'
        mn = lambda k: dict(BP[k])  # noqa: E731
        ann = lambda years, a, s=1000: {f'{y}-01-01': v / s for y, v in zip(years, a) if v is not None}  # noqa: E731

        def account():
            p = {k: mn(k) for k in ('G', 'S', 'IN1', 'IN2', 'CA', 'KA', 'EO', 'FA')}
            series('Germany', 'Current account from its four parts', {d: sum(p[k][d] for k in ('G', 'S', 'IN1', 'IN2')) for d in p['CA']}, p['CA'], PT, 1, 0.01, '€bn', n=60)
            series('Germany', 'Current account, capital account and errors equal the financial account', {d: p['CA'][d] + p['KA'][d] + p['EO'][d] for d in p['FA']}, p['FA'], PT, 1, 0.01, '€bn', n=60)
            r = C.http_get('https://data-api.ecb.europa.eu/service/data/BPS/Q.N.DE.W1.S1.S1.T.B.CA._Z._Z._Z.EUR._T._X.N.ALL?format=csvdata', timeout=40)
            ecb = {f"{x['TIME_PERIOD'][:4]}-{int(x['TIME_PERIOD'][-1]) * 3 - 2:02d}-01": float(x['OBS_VALUE']) / 1000 for x in csv.DictReader(io.StringIO(r.decode())) if x['OBS_VALUE']}
            series('Germany', 'Current account', p['CA'], ecb, 'European Central Bank', 1, 0.1, '€bn', n=60)
            q = {}
            for d, v in X['month']['CA']:
                q.setdefault(f'{d[:4]}-{(int(d[5:7]) - 1) // 3 * 3 + 1:02d}-01', []).append(v)
            series('Germany', 'Current account, three months added up', {d: sum(v) for d, v in q.items() if len(v) == 3}, p['CA'], 'Eurostat, by quarter', 1, 0.3, '€bn', n=60, note='the monthly figures are the Bundesbank\'s and can be revised first')
        yield account

        def goods():
            pub = de.euro('ext_lt_intertrd', partner='WORLD', sitc06='TOTAL', indic_et=['MIO_EXP_VAL', 'MIO_IMP_VAL'])
            for f, nm, k in ((0, 'exports', 'MIO_EXP_VAL'), (1, 'imports', 'MIO_IMP_VAL')):
                tot = {d: v / 1000 for d, v in pub[(k,)].items()}
                series('Germany', f'Goods {nm}, all countries added up', ann(X['cyears'], X['annual']['WORLD'][f]), {d: v for d, v in tot.items() if d >= '2007'}, 'Eurostat, from its own customs data', 1, 0.005, '€bn', True, n=19, note='the countries are the Federal Statistical Office\'s. From 2007: in 2005 and 2006 the two offices published totals up to 1.7% apart')
                series('Germany', f'Goods {nm}, 97 product groups add up', {f'{y}-01-01': sum((v[f][i] or 0) for v in X['hs'].values()) / 1000 for i, y in enumerate(X['years'])}, tot, PT, 1, 0.002, '€bn', True, n=20)
        yield goods

        def engines():
            c = X['cars']
            for f, nm in ((0, 'sold abroad'), (1, 'bought from abroad')):
                series('Germany', f'Cars {nm}, by engine, against all cars', {f'{y}-01-01': sum((v[f][i] or 0) for v in c['engine']['WORLD'].values()) / 1000 for i, y in enumerate(c['years'])}, ann(c['years'], c['total']['WORLD'][f]), 'Eurostat, all passenger cars', 1, 0.01, '€bn', True, n=7, note='a few cars have another kind of engine')
            s = X['services']
            for f, nm in ((0, 'sold'), (1, 'bought')):
                series('Germany', f'Services {nm}, twelve types add up', {f'{y}-01-01': sum(v[f][i] for v in s['rows'].values()) for i, y in enumerate(s['years']) if all(v[f][i] is not None for v in s['rows'].values())}, {f'{y}-01-01': v for y, v in zip(s['years'], s['total'][f])}, PT, 1, 0.01, '€bn', True, n=10, note='years when every type was published')
        yield engines

        def supply():
            for k, m, nm, u in (('oil', 'oilm', 'Crude oil', 'million tonnes'),):
                a, b, by = X['supply'][k], X['supply'][m], {}
                for i, d in enumerate(b['days']):
                    if b['rows']['Norway'][i] is not None:
                        by.setdefault(d[:4], []).append(b['rows']['Norway'][i])
                series('Germany', f'{nm} from Norway, twelve months added up', {f'{y}-01-01': sum(v) for y, v in by.items() if len(v) == 12}, dict(zip(a['days'], a['rows']['Norway'])), 'Eurostat, its separate yearly survey', 1, 0.05, u, True, n=5, note='two separate Eurostat surveys')
        yield supply
    B = J('de_states.json')
    if not B:
        return
    ST = [c for c in B['names'] if c != 'DE']
    day = lambda o: {f'{y}-01-01': v for y, v in o.items()}  # noqa: E731

    def total(k):  # the sixteen states against the national figure
        return {y: sum(B[k][c][y] for c in ST) for y in B[k]['DE'] if all(y in B[k][c] for c in ST)}
    for k, nm, unit, scale, tol in (('gdp', 'GDP of the 16 states adds up to Germany', '€bn', 1000, 0.001), ('population', 'Population of the 16 states adds up to Germany', 'million', 1e6, 0.0001), ('births', 'Births in the 16 states add up to Germany', 'thousand', 1000, 0.001)):
        yield lambda k=k, nm=nm, unit=unit, scale=scale, tol=tol: series('Germany', nm, day({y: v / scale for y, v in total(k).items()}), day({y: v / scale for y, v in B[k]['DE'].items()}), 'Eurostat, published total', 2, tol, unit, True, n=26)

    def jobs():
        for c in ('DE', 'DEA', 'DE2', 'DE5'):
            series('Germany', f"Jobs by industry add up, {B['names'][c]}", day({y: sum(v.values()) for y, v in B['jobs'][c].items()}), day(B['jobstotal'][c]), 'Eurostat, published total', 2, 0.001, 'thousand', True, n=24)
    yield jobs

    def aged():
        for c in ('DE', 'DEE', 'DE6'):
            series('Germany', f"Aged 65 and over, {B['names'][c]}", day({y: sum(v[13:]) / sum(v) * 100 for y, v in B['bands'][c].items()}), day(B['old'][c]), 'Eurostat, its own published share', 2, 0.06, n=26)
        series('Germany', 'Births per 1,000 people', day({y: v / (B['population']['DE'][y] + B['population']['DE'][str(int(y) + 1)]) * 2000 for y, v in B['births']['DE'].items() if str(int(y) + 1) in B['population']['DE'] and y not in ('2010', '2022')}), day(B['birthrate']['DE']), 'Eurostat, its own published rate', 2, 0.06, '', n=26)
    yield aged

    def sides():
        S, src = B['sides'], 'Eurostat, national figure'
        w = {y: [(S[g]['income'][y], S[g]['population'][y]) for g in S] for y in S['east']['income']}
        series('Germany', 'East, west and Berlin average to national income per person', day({y: sum(a * b for a, b in v) / sum(b for _, b in v) for y, v in w.items()}), day(B['income']['DE']), src, 2, 0.01, '€', True, n=12)
        ys = [y for y in S['east']['unemp'] if y in S['west']['unemp'] and y in S['berlin']['unemp']]
        act = {g: {y: sum(B['active'][c][y] for c in cs) for y in ys} for g, cs in (('east', ['DE4', 'DE8', 'DED', 'DEE', 'DEG']), ('berlin', ['DE3']))}
        act['west'] = {y: sum(B['active'][c][y] for c in ST) - act['east'][y] - act['berlin'][y] for y in act['east']}
        series('Germany', 'East, west and Berlin average to national unemployment', day({y: sum(S[g]['unemp'][y] * act[g][y] for g in S) / sum(act[g][y] for g in S) for y in act['east']}), day(B['unemp']['DE']), src, 2, 0.15, n=26)
        head = {y: sum(S[g]['gdp'][y] for g in S) / sum(S[g]['gdp'][y] / S[g]['gdphead'][y] for g in S) for y in S['east']['gdp']}
        series('Germany', 'East, west and Berlin average to national GDP per person', day(head), day(B['gdphead']['DE']), src, 2, 0.005, '€', True, n=25)
    yield sides

    def books():
        b = B['books']
        series('Germany', 'State budgets: revenue less spending', day({y: b['rev'][y] - b['exp'][y] for y in b['bal']}), day(b['bal']), 'Bundesbank, its own published balance', 2, 0.01, '€bn', n=27)
    yield books

    def equalisation():  # what some states give up is what the others receive
        q = B['equalise']
        ys = [y for y in q['DE1'] if all(y in q[c] for c in ST)]
        series('Germany', 'Equalisation: paid in equals paid out', day({y: sum(-q[c][y] for c in ST if q[c][y] < 0) for y in ys}), day({y: sum(q[c][y] for c in ST if q[c][y] > 0) for y in ys}), 'Federal Statistical Office, the other side of the same payments', 2, 0.03, '€bn', True, n=30)
    yield equalisation

    def debts():
        for c in ('DE2', 'DE5', 'DEA'):
            pop, last = B['population'][c], max(B['population'][c])
            series('Germany', f"Debt per resident, {B['names'][c]}", dict(B['debthead'][c]), {t: v * 1e9 / pop[t[:4]] for t, v in B['debt'][c] if t[:4] <= last and not '2022' <= t < '2024-10'}, 'Total debt divided by Eurostat\'s population', 2, 0.02, '€', True, n=40, note='2022 to September 2024 left out: the office still divided by the population from before the 2022 census')
    yield debts


def japan():
    D = J('jp.json')
    if not D:
        return
    s = {k: dict(v) for k, v in D['series'].items()}
    yr = lambda m: {f'{y}-01-01': v for y, v in m.items()}  # noqa: E731
    up = lambda m, n: {d: (v / m[p] - 1) * 100 for d, v in m.items() if (p := f'{int(d[:4]) - n}{d[4:]}') in m}  # noqa: E731

    def years(k):  # whole years only
        by = {}
        for d, v in s[k].items():
            by.setdefault(d[:4], []).append(v)
        return {f'{y}-01-01': sum(v) for y, v in by.items() if len(v) == 12}

    def prices():
        theirs = {p + '-01': v for c, r in C.bis_bulk('WS_LONG_CPI', FREQ='M', REF_AREA='JP', UNIT_MEASURE='771') for p, v in r.items()}
        series('Japan', 'Consumer prices, growth over a year', {d: v for d, v in s['CPIALL'].items() if d >= '2026-01'}, theirs, 'Bank for International Settlements, long price series', 2, 0.15, n=24, note='from 2026: before that Japan\'s published rates come from the older index, and theirs from the new one')
    yield prices

    def index_rates():
        for k, nm in (('ALL', 'all items'), ('FOOD', 'food'), ('ENERGY', 'energy'), ('SERVICES', 'services')):
            series('Japan', f'Consumer prices, {nm}: published rate against the index', s['CPI' + k], up(s['PX' + k], 1), 'worked out from the published index', 3, 0.15, n=10)
    yield index_rates

    def output():
        q = sorted(s['GDP'])
        series('Japan', 'GDP: household, business and public spending, home building and trade against the total', {d: sum(s[k][d] for k in ('CONSCASH', 'HOMESCASH', 'CAPEXCASH', 'GOVCASH', 'PUBINVCASH', 'NXCASH')) for d in q[-24:]}, s['GDPCASH'], 'Cabinet Office, its own total', 1, 0.02, '¥T', True, n=24, note='what goes into stores is not in the sum')
        wbn = yr({y: v / 1e12 for y, v in wb('NY.GDP.MKTP.CN', 'JPN').items()})
        by = {}
        for d, v in s['GDPCASH'].items():
            by.setdefault(d[:4], []).append(v)
        series('Japan', 'GDP in yen of the day, a year', {f'{y}-01-01': sum(v) / 4 for y, v in by.items() if len(v) == 4}, wbn, 'World Bank', 1, 0.03, '¥T', True, n=8, note='the World Bank takes in the yearly accounts later')
    yield output

    def industries():
        sums, tot = {}, {}
        for k, v in D['sectors'].items():
            for y, x in v.items():
                (tot if k == 'TOTAL' else sums)[f'{y}-01-01'] = (tot if k == 'TOTAL' else sums).get(f'{y}-01-01', 0) + x
        by = {}
        for d, v in s['GDPCASH'].items():
            by.setdefault(d[:4], []).append(v)
        series('Japan', 'Industries added up, against GDP', sums, {f'{y}-01-01': sum(v) / 4 for y, v in by.items() if len(v) == 4}, 'Cabinet Office, its own total', 1, 0.03, '¥T', True, n=20, note='import taxes and a statistical gap are not in the sum')
        series('Japan', 'Factories, share of the economy', {d: D['sectors']['factories'][d[:4]] / sums[d] * 100 for d in sums}, yr(wb('NV.IND.MANF.ZS', 'JPN')), 'World Bank', 1, 1.5, 'pts', n=8)
    yield industries

    def people():
        series('Japan', 'Unemployment, average of the year', {d: v / 12 for d, v in years('UNEMP').items()}, yr(wb('SL.UEM.TOTL.NE.ZS', 'JPN')), 'World Bank, national estimate', 1, 0.15, n=8)
        by = {}
        for d, v in s['POP'].items():
            by.setdefault(d[:4], []).append(v)
        series('Japan', 'Population', {f'{y}-01-01': sum(v) / len(v) for y, v in by.items() if len(v) == 12}, yr({y: v / 1e6 for y, v in wb('SP.POP.TOTL', 'JPN').items()}), 'World Bank', 1, 0.5, 'M', n=8)
        pop = wb('SP.POP.TOTL', 'JPN')
        for k, i, nm, tol in (('BIRTHS', 'SP.DYN.CBRT.IN', 'Births', 0.06), ('DEATHS', 'SP.DYN.CDRT.IN', 'Deaths', 0.04)):
            series('Japan', f'{nm} in the year', {d: v * 1000 for d, v in years(k).items()}, yr({y: v * pop[y] / 1e6 for y, v in wb(i, 'JPN').items() if y in pop}), 'World Bank, its rate times its population', 1, tol, 'thousand', True, n=6, note='ours counts Japanese citizens in Japan, theirs everyone living there')
    yield people

    def abroad():
        fx, cur = {}, years('CURRENT')
        for d, v in s['USDJPY'].items():
            fx.setdefault(d[:4], []).append(v)
        fx = {f'{y}-01-01': sum(v) / len(v) for y, v in fx.items() if len(v) == 12}
        their = yr({y: v / 1e12 for y, v in wb('BN.CAB.XOKA.CD', 'JPN').items()})
        series('Japan', 'Current account, a year', cur, {d: v * fx[d] for d, v in their.items() if d in fx}, 'IMF, via the World Bank, in dollars times the average rate', 1, 0.05, '¥T', True, n=8)
        series('Japan', 'Goods exports less imports, a year: customs against the balance of payments', {d: v - years('CUSTIMP')[d] for d, v in years('CUSTEXP').items()}, years('GOODSBAL'), 'Bank of Japan, balance of payments', 1, 5, '¥T', n=8, note='customs counts freight and insurance in imports')
    yield abroad

    def power():
        rows = [r for r in csv.DictReader(io.StringIO(get('https://raw.githubusercontent.com/owid/energy-data/master/owid-energy-data.csv', timeout=120).decode('utf-8-sig'))) if r['country'] == 'Japan']
        last = max(s['EALL'])
        for nm, k, c, tol in (('from nuclear plants', 'ENUC', 'nuclear_electricity', 0.05), ('from the sun', 'ESUN', 'solar_electricity', 0.1), ('in total', 'EALL', 'electricity_generation', 0.08)):
            t = {r['year'] + '-01-01': float(r[c]) for r in rows if r[c]}
            series('Japan', f'Electricity {nm}', {d: v for d, v in s[k].items() if t.get(d, 0) > 2 and d < last}, t, 'Ember and the Energy Institute, via Our World in Data', 1, tol, 'TWh', True, n=6, note='theirs adds the power that plants use themselves; the latest year is left out because both are early estimates')
        for nm, k, c in (('Gas, coal and oil', ('EGAS', 'ECOAL', 'EOIL'), 'fossil_electricity'),):
            t = {r['year'] + '-01-01': float(r[c]) / float(r['electricity_generation']) * 100 for r in rows if r[c] and r['electricity_generation']}
            series('Japan', f'{nm}, share of electricity', {d: sum(s[x][d] for x in k) / s['EALL'][d] * 100 for d in s['EGAS'] if d < last}, t, 'Ember and the Energy Institute, via Our World in Data', 1, 6, 'pts', n=6, note='a steady gap of 3 to 5 points, as the page says: theirs adds gas from steelworks and counts less biomass')
    yield power

    def money():
        theirs = {}
        for c, r in C.bis_bulk('WS_TC', FREQ='Q', BORROWERS_CTY='JP', TC_BORROWERS='H', TC_LENDERS='A', VALUATION='M', UNIT_TYPE='770', TC_ADJUST='A'):
            theirs = {f'{p[:4]}-{int(p[-1]) * 3 - 2:02d}-01': v for p, v in r.items()}
        q = sorted(s['GDPCASH'])
        year = {d: sum(s['GDPCASH'][x] for x in q[i - 3:i + 1]) / 4 for i, d in enumerate(q) if i > 2}
        series('Japan', 'Household debt, share of GDP', {d: v / year[d] * 100 for d, v in s['HHLOANS'].items() if d in year}, theirs, 'Bank for International Settlements', 1, 6, 'pts', n=8, note='the BIS counts a wider group of borrowers')
    yield money

    def fred_ones():
        series('Japan', 'Unemployment rate', s['UNEMP'], fred('LRUNTTTTJPM156S'), 'OECD via FRED (LRUNTTTTJPM156S)', 2, 0.11, n=24)
    yield fred_ones

    def real_gdp():
        series('Japan', 'Real GDP', s['GDP'], {d: v / 1000 for d, v in fred('JPNRGDPEXP').items()}, 'Cabinet Office via FRED (JPNRGDPEXP)', 2, 0.01, '¥T', True, n=20)
    yield real_gdp

    def ten_year():
        by = {}
        for d, v in sorted(s['JGB10'].items()):
            by[d[:7] + '-01'] = v
        series('Japan', '10-year government bond, last of the month', dict(list(by.items())[:-1]), fred('IRLTLT01JPM156N'), 'OECD via FRED (IRLTLT01JPM156N)', 2, 0.1, n=60)
    yield ten_year

    R = J('jp_places.json')
    if not R:
        return
    P = R['places']

    def prefectures():
        for k, nm, f, u in (('pop', 'Population', 1e-6, 'm'), ('births', 'Births', 1e-3, 'k'), ('deaths', 'Deaths', 1e-3, 'k'), ('foreign', 'Residents with another nationality', 1e-3, 'k')):
            tot = {}
            for c, v in P[k].items():
                for y, x in v.items() if c != 'JP' else ():
                    tot.setdefault(y, []).append(x * f)
            series('Japan', f'{nm}: 47 prefectures added up', yr({y: sum(v) for y, v in tot.items() if len(v) == 47}), yr({y: x * f for y, x in P[k]['JP'].items()}), 'the national figure', 3, 0.005, u, True, n=4 if k == 'foreign' else 10, note='people not assigned to a prefecture are only in the national figure' + ('; 2020 is left out: 22 thousand people, 0.75%, had none that year' if k == 'foreign' else ''))
        gdp = {}
        for c, v in P['gdp'].items():
            for y, x in v.items() if c != 'JP' else ():
                gdp[y] = gdp.get(y, 0) + x / 1e6
        q = s['GDPCASH']
        quarters = lambda y: (f'{y}-04-01', f'{y}-07-01', f'{y}-10-01', f'{int(y) + 1}-01-01')  # noqa: E731
        fy = {y: sum(q[d] for d in quarters(y)) / 4 for y in gdp if all(d in q for d in quarters(y))}
        series('Japan', 'Output of the 47 prefectures added up, against GDP', yr(gdp), yr(fy), 'Cabinet Office, quarterly GDP of the same twelve months', 2, 0.05, '¥T', True, n=8, note='each prefecture draws up its own accounts, so the sum does not match exactly')
    yield prefectures

    def ages():
        series('Japan', 'People aged 65 and over', yr(P['old']['JP']), yr(wb('SP.POP.65UP.TO.ZS', 'JPN')), 'World Bank, from the United Nations', 1, 1.0, 'pts', n=8)
        series('Japan', 'Children per woman', s['TFR'], yr(wb('SP.DYN.TFRT.IN', 'JPN')), 'World Bank', 1, 0.06, '', n=8)
        lf, lm = s['LIFEF'], s['LIFEM']
        series('Japan', 'Life expectancy, women', lf, yr(wb('SP.DYN.LE00.FE.IN', 'JPN')), 'World Bank', 1, 0.3, 'years', n=3)
        series('Japan', 'Life expectancy, men', lm, yr(wb('SP.DYN.LE00.MA.IN', 'JPN')), 'World Bank', 1, 0.3, 'years', n=3)
        bands = {y: sum(v[13:]) / sum(v) * 100 for y, v in R['ages']['JP'].items()}
        series('Japan', 'People aged 65 and over, from the census age groups', yr(bands), yr(P['old']['JP']), 'the Statistics Bureau\'s own share', 3, 0.6, 'pts', n=5)
        jobs = {y: sum(v[c][y][i] for c in v if c != 'JP') for i in (4,) for v in (R['jobs'],) for y in R['jobs']['JP']}
        series('Japan', 'People working in factories: 47 prefectures added up', yr(jobs), yr({y: v[4] for y, v in R['jobs']['JP'].items()}), 'the national figure', 3, 0.005, 'k', True, n=3)
    yield ages

    G = J('jp_public.json')
    if not G:
        return
    M, L = {k: dict(v) for k, v in G['month'].items()}, G['levels']

    def treasury():
        total = {d: M['DEBT'].get(f'{d[:5]}{int(d[5:7]) + 2:02d}-01') for d, _ in G['owed']['TOTAL']}
        series('Japan', 'Central government debt', total, dict(G['owed']['TOTAL']), 'Ministry of Finance', 2, 0.001, '¥T', True, n=20)
        cash = {y: [v for d, v in M['TAXIN'].items() if f'{y}-04' <= d < f'{int(y) + 1}-04'] for y in G['actual']}
        series('Japan', 'Tax paid to the treasury over a fiscal year, against the settled budget', yr({y: sum(v) for y, v in cash.items() if len(v) == 12}), yr({y: o['tax'] for y, o in G['actual'].items()}), 'Ministry of Finance, budget results', 2, 0.05, '¥T', True, n=10, note='cash arrives into May of the next year, so the two never match exactly')
        fy = {y: o['spending'] / o['gdppct'] * 100 for y, o in G['book']['budgets'].items() if o.get('gdppct')}
        series('Japan', 'GDP over a fiscal year', yr(G['gdp']), yr(fy), 'Ministry of Finance, from its budget and its share of GDP', 2, 0.006, '¥T', True, n=10)
    yield treasury

    def government():
        f = {y: sum(v[y] for k, v in G['functions'].items() if k not in ('TOTAL', 'oldage')) for y in G['functions']['TOTAL']}
        series('Japan', 'Government spending by purpose adds up', yr(f), yr(G['functions']['TOTAL']), 'Cabinet Office, published total', 3, 0.001, '¥T', True)
        whole = {y: L['EXPENSE']['all'][y] + L['INVEST']['all'][y] for y in L['EXPENSE']['all']}
        series('Japan', 'Government spending, two tables of the accounts', yr(whole), yr(G['functions']['TOTAL']), 'Cabinet Office, spending by purpose', 2, 0.05, '¥T', True, n=8, note='the tables treat interest and sales by government differently')
        series('Japan', 'Deficit of all levels is the sum of the levels', yr({y: sum(L['BALANCE'][k][y] for k in ('central', 'local', 'social')) for y in L['BALANCE']['all']}), yr(L['BALANCE']['all']), 'Cabinet Office, published total', 3, 0.01, '¥T')
        H = {k: dict(v) for k, v in G['holders'].items()}
        series('Japan', 'Seven kinds of holder own nearly all government bonds', {d: sum(H[k][d] for k in H if k != 'TOTAL') / v * 100 for d, v in H['TOTAL'].items()}, {d: 100 for d in H['TOTAL']}, 'Bank of Japan, published total', 3, 6, n=20, note='the rest is state lenders, investment funds, brokers and companies')
    yield government

    def against_imf():
        ours = {}
        for d, v in G['bis']['JP_G_N']:
            if d[5:7] == '10':
                ours[f'{d[:4]}-01-01'] = v
        series('Japan', 'Government debt, % of GDP', ours, {d[:4] + '-01-01': v for d, v in fred('QJPGAN770A').items() if d[5:7] == '10'}, 'Bank for International Settlements via FRED (QJPGAN770A)', 2, 1, 'pts', n=6)
        series('Japan', 'Deficit of all levels, % of GDP', yr({y: v / G['gdp'][y] * 100 for y, v in L['BALANCE']['all'].items()}), fred('GGNLBAJPA188N'), 'International Monetary Fund via FRED (GGNLBAJPA188N)', 1, 1.5, 'pts', n=6, note='calendar years there, fiscal years here')
    yield against_imf

    X = J('jp_trade.json')
    F = {k: dict(v) for k, v in X['flows'].items()}

    def sums(o):
        by = {}
        for d, v in o.items():
            by.setdefault(d[:4], []).append(v)
        return {f'{y}-01-01': sum(v) for y, v in by.items() if len(v) == 12}

    def trade_adds_up():
        m = [d + '-01' for d in X['months']]
        for side, k, nm in (('X', 'CUSTEXP', 'Exports'), ('M', 'CUSTIMP', 'Imports')):
            g = [sum(a[i] for a in X['goods'][side].values()) / 1000 if all(a[i] is not None for a in X['goods'][side].values()) else None for i in range(len(m))]
            series('Japan', f'{nm}: kinds of goods added up', dict(zip(m, g)), dict(J('jp.json')['series'][k]), 'Japan Customs, monthly totals', 2, 0.002, '¥T', True, n=36, note='the newest month of either table can be a provisional figure')
            i = 'XM'.index(side)
            w = {y: [v[y][i] for v in (X['years'][c] for c in ('ASIA', 'OCEANIA', 'NAMERICA', 'LATAM', 'WEUROPE', 'EEUROPE', 'MIDEAST', 'AFRICA')) if y in v] for y in X['years']['US']}
            t = {y: sum(o[y] for o in X['goodsyear'][side].values()) for y in X['goodsyear'][side]['food']}
            series('Japan', f'{nm}: regions added up', {f'{y}-01-01': sum(v) / 1000 for y, v in w.items()}, {f'{y}-01-01': v / 1000 for y, v in t.items()}, 'Japan Customs, total by kind of goods', 2, 0.002, '¥T', True, n=20)
        series('Japan', 'Current account is the sum of its four parts', {d: sum(F[k][d] for k in ('GOODS', 'SERV', 'PRIM', 'SEC')) for d in F['CA']}, F['CA'], 'Ministry of Finance, published total', 3, 1, '¥bn', n=60)
        series('Japan', 'Current account, capital account and errors add up to the financial account', {d: F['CA'][d] + F['CAP'][d] + F['ERR'][d] for d in F['CA']}, F['FIN'], 'Ministry of Finance, published total', 3, 1, '¥bn', n=60)
        series('Japan', 'Net wealth abroad at the end of the year: yearly and quarterly tables', {f'{y}-10-01': o['NET'] / 1000 for y, o in X['wealth'].items()}, {d: (o['A'] - o['L']) / 1000 for d, o in X['quarter'].items()}, 'Ministry of Finance, quarterly table', 3, 0.01, '¥T', True, n=8)
    yield trade_adds_up

    def trade_world_bank():
        s = J('jp.json')['series']
        fx = {d: v / 12 for d, v in sums(dict(X['usd'])).items()}
        for k, c, nm, tol in (('GOODSX', 'BX.GSR.MRCH.CD', 'Goods sold abroad', 0.03), ('GOODSM', 'BM.GSR.MRCH.CD', 'Goods bought from abroad', 0.03), ('PRIM', 'BN.GSR.FCTY.CD', 'Income from abroad, net', 0.05)):
            their = yr({y: v / 1e9 for y, v in wb(c, 'JPN').items()})
            series('Japan', f'{nm}, a year', {d: v / 1000 for d, v in sums(F[k]).items()}, {d: v * fx[d] / 1000 for d, v in their.items() if d in fx}, 'IMF, via the World Bank, in dollars times the average rate', 1, tol, '¥T', True, n=8)
    yield trade_world_bank

    def trade_mirror():
        h, fx = J('trade.json')['history'], {d: v / 12 for d, v in sums(dict(X['usd'])).items()}
        for i, nm in ((0, 'Exports to'), (1, 'Imports from')):
            series('Japan', f'{nm} the United States, a year', {f'{y}-01-01': v[i] / fx[f'{y}-01-01'] for y, v in X['years']['US'].items() if f'{y}-01-01' in fx}, yr({y: h[y]['5880'][1 - i] for y in h if '5880' in h[y]}), 'US Census Bureau, the other side of the same trade', 1, 0.16, '$bn', True, n=8, note='each side counts freight, timing and goods passing through third countries its own way')
    yield trade_mirror

    def yen_and_oil():
        series('Japan', 'Yen to the dollar, monthly', dict(X['usd']), fred('EXJPUS'), 'Federal Reserve via FRED (EXJPUS)', 1, 0.01, '', True, n=36)
        series('Japan', 'Real value of the yen', dict(X['real']), fred('RBJPBIS'), 'Bank for International Settlements via FRED (RBJPBIS)', 2, 1, '', n=36)
        oil, m = X['bymonth']['M']['crude']['ALL'], X['months']
        m, usd = m[len(m) - len(oil):], dict(X['usd'])
        ours = {f'{d}-01': v * 1e9 / (q * 6.2898) / usd[f'{d}-01'] for d, (v, q) in zip(m, oil) if q and f'{d}-01' in usd}
        year = lambda o: {d: v / 12 for d, v in sums(o).items()}
        series('Japan', 'Price of a barrel of imported crude, a year', year(ours), year(fred('POILDUBUSDM')), 'Dubai crude, IMF via FRED (POILDUBUSDM)', 1, 0.1, '$', True, n=8, note='ours has freight in it and follows a month or two later')
    yield yen_and_oil


def energy():
    o = J('oilgas.json')
    e = J('energy.json')['years']
    YR = {y: v for y, v in e.items()}

    def balance():
        tot = {y: v['TEPRBUS'] for y, v in YR.items()}
        series('Energy', 'Energy production by source adds up to the total', {y: sum(v[k] for k in ('CLPRBUS', 'NGPRBUS', 'PAPRBUS', 'NLPRBUS', 'NUETBUS', 'REPRBUS')) for y, v in YR.items()}, tot, 'EIA, published total', 2, 0.005, 'quads', True)
        series('Energy', 'Energy use by sector adds up to the total', {y: v['CLTCBUS'] + v['NNTCBUS'] + v['PMTCBUS'] + v['NUETBUS'] + v['RETCBUS'] for y, v in YR.items()}, {y: v['TETCBUS'] for y, v in YR.items()}, 'EIA, published total', 2, 0.012, 'quads', True, note='the total also counts net electricity imports')
    yield balance

    def partners():
        for k, t, nm in (('imp_by', 'crude_imp', 'Crude imports'), ('exp_by', 'crude_exp', 'Crude exports'), ('lng_by', 'lng_total', 'LNG exports')):
            s = {}
            for c in o['trade'][k].values():
                for d, v in c:
                    s[d] = s.get(d, 0) + (v or 0)
            series('Oil and gas', f'{nm} by country add up to the US total', s, dict(o['trade'][t]), 'EIA, published total', 2, 0.02, '', True)
    yield partners

    def spot():
        for k, sid, nm in (('wti', 'MCOILWTICO', 'WTI'), ('brent', 'MCOILBRENTEU', 'Brent'), ('hh', 'MHHNGSP', 'Henry Hub')):
            by = {}
            for d, v in J('macro.json')['series'][{'wti': 'DCOILWTICO', 'brent': 'DCOILBRENTEU', 'hh': 'DHHNGSP'}[k]]:
                by.setdefault(d[:7] + '-01', []).append(v)
            series('Oil and gas', f'{nm}: monthly average of daily prices', {d: sum(v) / len(v) for d, v in list(by.items())[1:-1]}, fred(sid), f'EIA, published monthly average ({sid})', 2, 0.01, '$', True, n=24)
    yield spot

    def production():
        c = o['prod']['crude']
        us = dict(c['US'])
        s = {}
        for k, v in c.items():
            if k != 'US':
                for d, x in v:
                    s[d] = s.get(d, 0) + (x or 0)
        series('Oil and gas', 'Crude output by state adds up to the US total', s, us, 'EIA, published total', 2, 0.01, 'thousand b/d', True)
    yield production

    def curves():
        for m, sid, nm in (('wti', 'DCOILWTICO', 'WTI'), ('brent', 'DCOILBRENTEU', 'Brent'), ('ng', 'DHHNGSP', 'Henry Hub gas')):
            f = J(f'futures-{m}.json')['curves']
            near = lambda d, c: (int(c[:4]) - int(d[:4])) * 12 + int(c[5:7]) - int(d[5:7]) <= (2 if m == 'brent' else 1)  # noqa: E731  true front month only
            series('Energy', f'{nm} futures curve: nearest contract', {d: v[0][1] for d, v in f.items() if v and near(d, v[0][0])}, dict(J('macro.json')['series'][sid]), 'EIA spot price', 1, 0.5 if m == 'ng' else 0.12, '$', True, n=60, note='futures against spot: gas for delivery next month against gas for delivery tomorrow, so winter contracts can sit well above spot in mild weather' if m == 'ng' else 'futures against spot')
    yield curves


def power():
    o = J('power.json')
    if not o:
        return
    Y = str(o['gen_year'])

    def output():
        tot = sum(v for d, v in o['hist']['T07.02A']['ELETPUS'] if d[:4] == Y) / 1000
        add('Power and utilities', 'Output of every plant added up', o['totals']['gwh'] / 1000, tot, 'EIA Monthly Energy Review, Table 7.2a', 2, 0.015, 'TWh', Y, True, 'EIA adds an estimate for plants it does not survey')
        s = {}
        for k in ('CLETPUS', 'PAETPUS', 'NGETPUS', 'OJETPUS', 'NUETPUS', 'HPETPUS', 'HVETPUS', 'WDETPUS', 'WSETPUS', 'GEETPUS', 'SOETPUS', 'WYETPUS'):
            for d, v in o['hist']['T07.02A'][k]:
                s[d] = s.get(d, 0) + v
        series('Power and utilities', 'Electricity by source adds up to the total', s, dict(o['hist']['T07.02A']['ELETPUS']), 'EIA, published total', 2, 0.01, 'GWh', True)
    yield output

    def factors():
        def year(t, cols):
            for r in re.findall(r'<tr.*?</tr>', get(f'https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_{t}', ua='us-macro-dashboard research bot admin@example.org').decode('utf-8', 'replace'), re.S):
                c = [re.sub(r'<[^>]+>|&nbsp;|[,%\s]', '', x) for x in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', r, re.S)]
                if c and c[0] == Y and len(c) > max(cols.values()):
                    return {k: float(c[i]) for k, i in cols.items()}
            raise ValueError(f'no row for {Y}')
        eia = {**year('6_07_a', {'coal': 2}), **year('6_07_b', {'hydro': 4, 'nuclear': 6, 'solar': 12, 'wind': 16})}
        for k, v in eia.items():
            add('Power and utilities', f'Plant load factor, {k}', o['plf'][k], v, 'EIA Electric Power Monthly, Table 6.07', 2, 2.5, '%', Y, note='ours leaves out plants with a unit that opened during the year')
    yield factors

    def prices():
        m = [v for d, v in o['hist']['T09.08']['ESRCUUS'] if d[:4] == Y]
        add('Power and utilities', 'Average home price of electricity', o['bills']['U.S. Total']['res'][2], sum(m) / len(m), 'EIA Monthly Energy Review, average of the months', 2, 0.02, 'cents', Y, True)
        B = [b['res'] for s, b in o['bills'].items() if s in NAMES]
        add('Power and utilities', 'Home customers, states added up', sum(b[0] for b in B) / 1e6, o['bills']['U.S. Total']['res'][0] / 1e6, 'EIA-861, its own total', 2, 0.001, 'million', Y, True)
        k = o['kinds']
        add('Power and utilities', 'Customers of every kind of utility added up', sum(v[1] for n, v in k.items() if not n.startswith(('Retail', 'Behind'))) / 1e6, sum(o['bills']['U.S. Total'][x][0] for x in ('res', 'com', 'ind')) / 1e6, 'EIA-861, all customers', 2, 0.02, 'million', Y, True)
    NAMES = set('Alabama Alaska Arizona Arkansas California Colorado Connecticut Delaware Florida Georgia Hawaii Idaho Illinois Indiana Iowa Kansas Kentucky Louisiana Maine Maryland Massachusetts Michigan Minnesota Mississippi Missouri Montana Nebraska Nevada Ohio Oklahoma Oregon Pennsylvania Tennessee Texas Utah Vermont Virginia Washington Wisconsin Wyoming'.split()) | {
        'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Rhode Island', 'South Carolina', 'South Dakota', 'West Virginia', 'District of Columbia'}
    yield prices

    def business():   # 12-month sums by state added up, against the national series in another EIA report
        d = (J('power-dc.json') or {}).get('sales')
        if not d:
            return
        mer = {k[:7]: v for k, v in o['hist']['T07.06']['ESCCPUS']}
        us = {m: sum(s['twh'][i] for s in d['states'].values()) for i, m in enumerate(d['months'])}
        ks = sorted(mer)
        full = {m: sum(mer[k] for k in ks[ks.index(m) - 11:ks.index(m) + 1]) / 1000 for m in us if m in ks}
        series('Power and utilities', 'Electricity sold to businesses, states added up over 12 months', us, full, 'EIA Monthly Energy Review, Table 7.6', 2, 0.01, 'TWh', True)
    yield business

    def story():   # the 12-month sums in the case study against the yearly survey of utilities: customers x average use a month
        h, y = J('history.json')['series'], str(o['util_year'])
        for sid, k, nm in (('PWR_BIZ', 'com', 'businesses'), ('PWR_HOME', 'res', 'homes'), ('PWR_IND', 'ind', 'industry')):
            n, use = o['bills']['U.S. Total'][k][:2]
            add('Power and utilities', f'Electricity sold to {nm} in a year', dict(map(tuple, h[sid]))[f'{y}-12-01'], n * use * 12 / 1e9, 'EIA-861, customers times average use', 2, 0.02, 'TWh', y, True)
        add('Power and utilities', 'Planned plants, years added up', sum(sum(v.values()) for v in o['planned'].values()) / 1000, o['totals']['planned_mw'] / 1000, 'total of the same EIA file', 3, 0.001, 'GW', o['asof'], True)
    yield story

    def values():
        d, heat = J('companies.json'), {x['t']: x for x in J('markets.json')['heat']['equities']['items']}
        both = [(x, heat[x['t']]) for k in ('power', 'banking', 'oilgas') for x in d[k]['items'] if x['t'] in heat]
        for x, y in both:
            add('Company values', f"Shares counted: {x['name']}", x['shares'] / 1e6, y['shares'] / 1e6, 'the heatmap\'s own reading of the SEC data service', 2, 0.03, 'million', x['shares_asof'], True)
    yield values


def world_trade():
    W = J('world-energy.json')
    if not W:
        return
    C_ = W['fuels']['crude']
    days = lambda y: 366 if int(y) % 4 == 0 else 365  # noqa: E731

    def eia():
        t = J('oilgas.json')['trade']
        def yearly(s):
            by = {}
            for d, v in s:
                by.setdefault(d[:4], []).append(v)
            return {y: sum(v) / 12 for y, v in by.items() if len(v) == 12}
        kbd = lambda q, y: q * 7.33 / days(y) * 1000  # noqa: E731
        # years in which the site takes US crude volumes from EIA itself prove nothing here
        C_ = {y: r for y, r in W['fuels']['crude'].items() if y not in ('2014', '2017', '2018', '2019')}
        s, nt = 'EIA', 'barrels at an average of 7.33 to the tonne; Canadian crude is heavier, so ours runs high'
        series('Global trade', 'US crude imports', {y: kbd(r['imports'].get('USA', 0), y) for y, r in C_.items()}, yearly(t['crude_imp']), s, 1, 0.14, 'thousand b/d', True, note=nt)
        series('Global trade', 'US crude exports', {y: kbd(r['exports'].get('USA', 0), y) for y, r in C_.items() if y >= '2016'}, yearly(t['crude_exp']), s, 1, 0.14, 'thousand b/d', True, note=nt)
        for c, n in (('CAN', 'Canada'), ('SAU', 'Saudi Arabia'), ('MEX', 'Mexico')):
            series('Global trade', f'US crude imports from {n}', {y: kbd(sum(f[2] for f in r['flows'] if f[0] == c and f[1] == 'USA'), y) for y, r in C_.items()}, yearly(t['imp_by'][n]), s, 1, 0.25, 'thousand b/d', True, note=nt)
    yield eia

    def census():
        h = J('trade.json')['history']
        U = J('trade/USA.json')['years']
        both = lambda y, c=None: sum(sum(v) for s in ('exp', 'imp') for k, v in U[y][s].items() if c in (None, k)) / 1000  # noqa: E731
        for c, code, n in ((None, '_total', 'all partners'), ('CHN', '5700', 'China'), ('MEX', '2010', 'Mexico'), ('CAN', '1220', 'Canada')):
            series('Global trade', f'US goods exports plus imports: {n}', {y: both(y, c) for y in U}, {y: sum(h[y][code]) for y in h}, 'Census Bureau', 1, 0.12 if c is None else 0.15, '$bn', True, note='BACI reconciles both sides and leaves out shipping costs')
        for side, i, nm in (('exp', 0, 'exports'), ('imp', 1, 'imports')):
            # Mexico and Canada record imports by where goods were made, so goods the US only passes on are not counted as American
            series('Global trade', f'US goods {nm}', {y: sum(sum(v) for v in U[y][side].values()) / 1000 for y in U}, {y: h[y]['_total'][i] for y in h}, 'Census Bureau', 1, 0.12, '$bn', True, note='BACI reconciles both sides and leaves out shipping costs')
            for c, code, n in (('CHN', '5700', 'China'), ('MEX', '2010', 'Mexico'), ('CAN', '1220', 'Canada')):
                series('Global trade', f'US goods {nm}: {n}', {y: sum(U[y][side].get(c, [0])) / 1000 for y in U}, {y: h[y][code][i] for y in h}, 'Census Bureau', 1, 0.3 if side == 'exp' and c != 'CHN' else 0.25, '$bn', True, note='Census counts goods the US passes on to its neighbours as exports; BACI mostly does not' if side == 'exp' and c != 'CHN' else '')
    yield census

    def newer():
        t, N = J('trade.json'), J('trade/USA-census.json')
        if not N:
            return
        y = str(t['fullYear'])
        for side, i, nm in (('exp', 0, 'exports'), ('imp', 1, 'imports')):
            f = lambda k, c=None: sum(sum(v) for p, v in N['years'][k][side].items() if c in (None, p)) / 1000  # noqa: E731
            if y in N['years']:
                add('Global trade', f'US goods {nm}, {y}: product groups added up', f(y), t['history'][y]['_total'][i], 'Census Bureau, total over all countries', 2, 0.005, '$bn', y, True)
                add('Global trade', f'US goods {nm}, {y}: Mexico', f(y, 'MEX'), t['history'][y]['2010'][i], 'Census Bureau, total for the country', 2, 0.005, '$bn', y, True)
    yield newer

    def world():
        ix = J('trade/index.json')
        th = {y: v / 1e9 for y, v in wb('TX.VAL.MRCH.CD.WT', 'WLD').items()}
        series('Global trade', 'World goods trade', {y: float(v) for y, v in ix['world'].items()}, th, 'World Bank, merchandise exports (from the WTO)', 1, 0.1, '$bn', True)
    yield world


def india():
    u, st, pub, tr, w = J('in.json'), J('in_states.json'), J('in_public.json'), J('in_trade.json'), J('world.json')
    S = {k: dict(map(tuple, v)) for k, v in u['series'].items()}
    imf = lambda k: {y: v for y, v in w['data'][k]['IN'].items() if int(y) < w['year']}  # noqa: E731  (the IMF dates India's financial year by the year it starts)
    IMF = 'IMF World Economic Outlook, same financial years'

    def fy(k, n):  # {starting year: sum}, full years only
        out = {}
        for d, v in (S[k] if isinstance(k, str) else k).items():
            out.setdefault(str(int(d[:4]) - (d[5:7] < '04')), []).append(v)
        return {y: sum(v) for y, v in out.items() if len(v) == n}

    def bank_profit():
        D = J('in_profit.json')
        A, G, RB = D['profit']['all'], D['glance'], 'Reserve Bank of India'
        series('India', 'Net profit of banks, by year', A['net'], G['netpub'], f'{RB}, its summary table', 1, 0.011, '₹bn', n=8, rel=True)
        series('India', 'Net profit, sum of the types of bank', {d: sum(v['net'].get(d, 0) for g, v in D['profit'].items() if g != 'all') for d in D['profit']['public']['net']}, A['net'], f'{RB}, its total for all banks', 1, 0.001, '₹bn', n=7, rel=True)
        series('India', 'Bank income less interest, costs and provisions', {d: A['income'][d] - A['paid'][d] - A['costs'][d] - A['setaside'][d] for d in A['net']}, A['net'], 'recomputed from the income and spending lines', 3, 1.1, '₹bn', n=10)
        series('India', 'Net interest margin of banks', D['margin'], {d: v for d, v in G['nimpub'].items() if d[:4] not in ('2022', '2023')}, f'{RB}, published margin', 2, 0.12, 'pts', n=8, note='2021-22 and 2022-23 are left out: the published margin was on another basis')
        a = G['assets']
        series('India', 'Return on assets of banks', {d: v / ((a[d] + a[b]) / 2) * 100 for d, v in A['net'].items() for b in [f'{int(d[:4]) - 1}-03-31'] if d in a and b in a}, D['returns']['roa']['all'], f'{RB}, published ratio', 2, 0.12, 'pts', n=8)
        series('India', 'Capital of banks, % of risk-weighted assets', D['capital']['all'], G['crarpub'], f'{RB}, its summary table', 1, 0.11, 'pts', n=8)
    yield bank_profit

    def household_wealth():
        D, RB = J('in_wealth.json'), 'Reserve Bank of India'
        K, F, Y = D['stock'], D['flow'], D['year']
        series('India', 'Household money and investments, sum of the kinds', {d: sum(K[k][d] for k in ('dep', 'otherdep', 'life', 'cash', 'inv', 'ppf', 'pension', 'small')) for d in K['all']}, K['all'], f'{RB}, its published total', 2, 0.001, '₹bn', n=8, rel=True)
        series('India', 'Household debts, sum of the lenders', {d: K['bank'][d] + K['nonbank'][d] for d in K['debt']}, K['debt'], f'{RB}, its published total', 2, 0.001, '₹bn', n=8, rel=True)
        by = {}
        for d, v in F['net'].items():
            by.setdefault(str(int(d[:4]) - (d[5:7] < '04')), []).append(v)
        series('India', 'New financial saving less new debt, quarters added up', {y: sum(v) for y, v in by.items() if len(v) == 4}, {y[:4]: v for y, v in Y['net'].items()}, f'{RB}, its published year', 3, 0.001, '₹bn', n=4, rel=True)
        N = u['house']['save']
        for name, k, line in (('New financial saving of households', 'all', 'Financial saving, gross'), ('New debts of households', 'debt', 'Financial liabilities')):
            series('India', name, Y[k], N[line], 'statistics ministry, national accounts', 1, 0.02, '₹bn', n=3, rel=True)
    yield household_wealth

    def options():
        with open(os.path.join(C.ARCH, 'in', 'options.json'), encoding='utf-8') as f:
            D = json.load(f)
        by = {}
        for m, v in D['months'].items():
            y = int(m[:4]) - (m[5:] < '04')
            by.setdefault(f'{y}-{(y + 1) % 100:02d}', []).append(sum(v) / 1e5)
        series('India', 'Premium on share options, months added up', {y: sum(v) for y, v in by.items() if len(v) == 12}, {y: sum(v) / 1e5 for y, v in D['years'].items()}, 'SEBI Bulletin, its printed year', 2, 0.002, '₹trn', n=3, rel=True)
    yield options

    def sector_growth():
        G, out, tot = u['gva'], {}, {}
        W, y1 = G['weight'], max(G['weight']['TOTAL'])
        for k in W:
            v = sorted(G['index'][k].items())
            for i in range(7, len(v)):
                g = (sum(x for _, x in v[i - 3:i + 1]) / sum(x for _, x in v[i - 7:i - 3]) - 1) * 100
                if k == 'TOTAL':
                    tot[v[i][0]] = g
                else:
                    out[v[i][0]] = out.get(v[i][0], 0) + W[k][y1] / 100 * g
        series('India', 'Growth added by each sector, summed', out, tot, 'Ministry of Statistics, growth of the whole economy', 3, 0.2, 'pts', n=4)
    yield sector_growth

    def energy():
        D, M = J('in_energy.json'), 'Ministry of Statistics, its published total'
        E, P = D['years'], D['printed']
        series('India', 'Energy supplied, sum of the fuels', {y: sum(f.get('supply', 0) for f in e.values()) for y, e in E.items()}, {y: p['supply'] for y, p in P.items()}, M, 3, 0.001, 'Mtoe', n=10, rel=True)
        series('India', 'Energy used, sum of the fuels and users', {y: sum(f.get(k, 0) for f in e.values() for k in ('ind', 'tra', 'res', 'serv', 'farm', 'rest', 'raw')) for y, e in E.items()}, {y: p['final'] for y, p in P.items()}, M, 3, 0.001, 'Mtoe', n=10, rel=True)
        tonnes = {f'{int(d[:4])}-{int(d[2:4]) + 1:02d}': v for d, v in u['series']['CRUDEIN']}
        series('India', 'Crude oil imports', {y: e['oil']['crude'] / 1.023 for y, e in E.items() if 'crude' in e['oil']}, tonnes, 'Reserve Bank of India, crude oil imports in tonnes', 1, 0.02, 'Mt', n=6, rel=True)
        cea = {f'{d[:4]}-{int(d[2:4]) + 1:02d}': v for d, v in J('in_gov.json')['series']['HYDRO']}
        series('India', 'Hydropower', {y: e['hydro']['prod'] * 11.63 for y, e in E.items()}, cea, 'Central Electricity Authority, large hydro', 1, 0.02, 'TWh', n=4, rel=True)
    yield energy

    def half(s):  # {half-year: sum}, full halves only
        out = {}
        for d, v in s.items():
            out.setdefault(d[:5] + ('01' if d[5:7] < '07' else '07'), []).append(v)
        return {h: sum(v) for h, v in out.items() if len(v) == 6}
    g = fy('GDPR', 4)
    yield lambda: series('India', 'Real GDP growth, by financial year', {y: (g[y] / g[str(int(y) - 1)] - 1) * 100 for y in g if str(int(y) - 1) in g}, imf('growth'), IMF, 1, 0.4, 'pts', n=5)
    yield lambda: series('India', 'Consumer price inflation, yearly average', {y: v / 12 for y, v in fy('CPIY', 12).items()}, imf('inflation'), IMF, 1, 0.25, 'pts', n=5)
    yield lambda: series('India', 'Rupees per dollar, monthly average', S['USDM'], fred('EXINUS', start='2019-01-01'), 'Federal Reserve H.10, via FRED', 1, 0.004, '₹', True, n=36)

    def abroad():
        usd = {}
        for d, v in S['USDM'].items():
            usd.setdefault(d[:4], []).append(v)
        ca = fy(dict(map(tuple, u['bop']['CA']['n'])), 4)
        gdp, m = fy('GDPC', 4), fy('USDM', 12)
        series('India', 'Current account, % of GDP', {y: ca[y] / (gdp[y] / (m[y] / 12)) * 100 for y in ca if y in gdp and y in m}, imf('current'), IMF, 1, 0.3, 'pts', n=5)
        B = {k: dict(map(tuple, u['bop'][k]['n'])) for k in ('CA', 'CAP', 'EO', 'RES')}
        series('India', 'Balance of payments: all parts add up to zero', {d: sum(B[k][d] for k in B) for d in B['CA'] if all(d in B[k] for k in B)}, {d: 0 for d in B['CA']}, 'accounting identity', 3, 0.15, '$bn', n=12)
        for k, ind, n in (('GX', 'TX.VAL.MRCH.CD.WT', 'exports'), ('GM', 'TM.VAL.MRCH.CD.WT', 'imports')):
            y = {}
            for d, v in S[k].items():
                y.setdefault(d[:4], []).append(v)
            series('India', f'Goods {n}, calendar year', {a: sum(v) for a, v in y.items() if len(v) == 12}, {a: v / 1e9 for a, v in wb(ind, 'IND').items()}, 'World Bank (from the WTO)', 1, 0.04, '$bn', True, n=4)
            t = {str(int(a[:4])): v / 1000 for a, v in tr['goods'][k[1].lower()]['Total Exports' if k == 'GX' else 'Total Imports'].items()}
            series('India', f'Goods {n}, months added up to financial years', fy(k, 12), t, 'Reserve Bank Handbook, yearly table', 2, 0.03, '$bn', True, n=4)
    yield abroad

    def money():
        series('India', 'Debt of centre and states, % of GDP', {a[:4]: v for a, v in pub['pct']['cdebt'].items()}, imf('debt'), IMF, 1, 5, 'pts', n=3, note='the IMF also counts some borrowing outside the budgets')
        full = {a: o for a, o in pub['plan'].items() if (o['deficit'].get('at') or '').endswith('-03')}
        series('India', 'Central deficit, monthly accounts against the budget papers', {a: o['deficit']['run'] for a, o in full.items()}, pub['hist']['deficit'], 'Union Budget, actual figures', 2, 0.03, '₹bn', True, n=5)
        gd = fy('GDPC', 4)
        series('India', 'Central deficit, % of GDP', {a[:4]: v / gd[a[:4]] * 100 for a, v in pub['hist']['deficit'].items() if a[:4] in gd}, {a[:4]: v for a, v in pub['pct']['deficit'].items()}, 'Union Budget, published ratio', 2, 0.25, 'pts', n=4)
        m = fy('FDEF', 12)
        series('India', 'Central deficit, months added up', m, {a[:4]: o['deficit']['run'] for a, o in full.items()}, 'Controller General of Accounts, running total', 3, 0.5, '₹bn', n=9)
    yield money

    def parts():
        W = u['gva']['weight']
        for y in sorted(W['TRD'])[-4:] + ['2014-15', '2020-21']:
            add('India', 'Sector shares, summed', sum(W[c].get(y, 0) for c in W if c != 'TOTAL'), 100, 'must be 100', 3, 0.1, '%', y)
        P = st['t']['pop']
        y = '2023-24'
        add('India', 'Population of the states, summed', sum(v.get(y) or 0 for v in P.values()) / 1000, wb('SP.POP.TOTL', 'IND')['2023'] / 1e9, 'United Nations, via the World Bank', 1, 0.03, 'billion', y, rel=True, note='the states\' figures are projections from the 2011 census')
        G = st['t']['gsdp']
        gd = fy('GDPC', 4)
        add('India', 'GDP of the states, summed', sum((v.get('2022-23') or 0) for c, v in G.items() if c != 'IN') / 1e7, gd['2022'] / 1000, 'Ministry of Statistics, national GDP', 2, 0.08, '₹ trillion', '2022-23', rel=True, note='states are on the 2011-12 base, the nation on the 2022-23 one')
    yield parts

    def homes():
        o = S['HPIY']
        b = fred('QINN628BIS', start='2015-01-01')
        kb = sorted(b)
        series('India', 'House prices, year over year', o, {d: (b[d] / b[kb[i - 4]] - 1) * 100 for i, d in enumerate(kb) if i >= 4}, 'Bank for International Settlements, via FRED', 2, 0.6, 'pts', n=8)
    yield homes

    B, V, cv = J('in_banks.json'), J('in_autos.json'), J('in_curve.json')

    def lenders():
        series('India', 'Bad loans, % of all bank loans, year to March', {d[:4]: v for d, v in B['npa']['all'].items()}, wb('FB.AST.NPER.ZS', 'IND'), 'International Monetary Fund, via the World Bank', 1, 1.2, 'pts', n=6, note='the IMF nets out some loans between banks and dates some years differently')
        m = {d[:4]: v for d, v in S['BKLOAN'].items() if d[5:7] == '03'}
        series('India', 'Bank loans at the end of March, monthly against yearly table', m, {d[:4]: v for d, v in S['BKLOANY'].items()}, 'Reserve Bank Handbook, yearly table', 2, 0.02, '₹bn', True, n=4)
        n = B['nbfc']
        # total loans is a row of its own in the reports, not a sum made here
        tot, parts = n['book'].get('loans', {}), {}
        for k, v in n['loans'].items():
            for d, x in v.items():
                parts.setdefault(k, {})[d] = x
        big = {d: sum(parts[k].get(d, 0) for k in ('farm', 'industry', 'services', 'retail', 'other') if k in parts) for d in tot}
        series('India', 'Non-bank lenders: loans by borrower add up to total loans', {d: v for d, v in big.items() if v}, tot, 'Reserve Bank, total row of the same report', 3, 0.03, '₹bn', True, n=8)
        f = B['funds']
        by = {y: sum(h.get(y) or 0 for h in f['houses'].values()) for y in f['flow']}
        series('India', 'Mutual funds: flows by fund house add up to the total', by, f['flow'], 'Reserve Bank Handbook, total row', 3, 0.03, '₹bn', True, n=8)
        c = B['flow']
        series('India', 'Credit by source adds up to the total', {d: sum(v[d] for k, v in c.items() if k != 'total' and d in v) for d in c['total']}, c['total'], 'Reserve Bank Bulletin, total row', 3, 0.02, '₹bn', True, n=5)
    yield lenders

    def vehicles():
        yr = lambda k: sum(v for d, v in V['kind'][k].items() if '2025-04' <= d[:7] <= '2026-03') / 1000  # noqa: E731
        nt = 'FADA counts from the same register but leaves out some offices and vehicle types'
        for n, ks, v in (('all vehicles', list(V['kind']), 29.671064), ('two-wheelers', ['two'], 21.420386), ('three-wheelers', ['three'], 1.363412), ('cars', ['car'], 4.705056), ('goods vehicles and buses', ['goods', 'bus'], 1.060906), ('tractors', ['tractor'], 1.050077)):
            add('India', f'Vehicles registered, {n}', sum(yr(k) for k in ks), v, 'Federation of Automobile Dealers Associations, 2025-26, as reported in the press', 1, 0.11, 'million', '2025-26', rel=True, note=nt)
        for k, t in (('kind', 'total'), ('fuel', 'fueltotal')):
            series('India', f'Vehicles registered, by {"type" if k == "kind" else "fuel"}, add up', {d: sum(v.get(d, 0) for v in V[k].values()) for d in V[t]}, V[t], 'total of the same file', 3, 0.001, 'thousand', True, n=24)
        series('India', 'Vehicles registered, states add up to India', {d: sum(v['all'].get(d, 0) for v in V['states'].values()) for d in V['total']}, V['total'], 'total of the same file', 3, 0.001, 'thousand', True, n=24)
    yield vehicles

    if os.path.exists(os.path.join(C.ROOT, 'site', 'data', 'in_gov.json')):
        GV = J('in_gov.json')

        def fuel():
            G = {k: dict(map(tuple, v)) for k, v in GV['series'].items()}
            HB = 'Reserve Bank Handbook, financial years'
            series('India', 'Crude oil imported, months added up', fy(G['CRUDEIMT'], 12), {d[:4]: v for d, v in S['CRUDEIN'].items()}, HB, 2, 0.03, 'Mt', True, n=3)
            series('India', 'Crude oil pumped at home without condensate, months added up', fy(G['WELLSCRUDE'], 12), {d[:4]: v for d, v in S['CRUDEOUT'].items()}, HB, 2, 0.03, 'Mt', True, n=3)
            series('India', 'Oil imports less exports equal net imports', {d: G['OILIMT'][d] - G['FUELEXT'][d] for d in G['NETIMT']}, G['NETIMT'], 'net row of the same file', 3, 0.001, 'Mt', True, n=24)
            b = fred('MCOILBRENTEU', start='2022-01-01')
            q = lambda s: {y: v / 6 for y, v in half(s).items()}  # noqa: E731
            series('India', 'Price paid for imported crude, half-year averages', q(G['CRUDEPX']), q({d: v for d, v in b.items() if d in G['CRUDEPX']}), 'EIA Brent spot price, via FRED', 1, 0.15, '$/barrel', True, n=8, note='India buys heavier and discounted grades, and pays for some cargoes weeks later')
        yield fuel

        def oilgas_page():
            D = J('in_oilgas.json')
            W = D['who']
            rbi = {d[:4]: v for d, v in D['series']['CRUDEINY']}
            # April to March turned into January to December: three quarters of one year and a quarter of the one before
            cal = {y: 0.75 * v + 0.25 * rbi[str(int(y) - 1)] for y, v in rbi.items() if str(int(y) - 1) in rbi}
            series('India', 'Crude oil imports, all sellers', {y: v['total'] for y, v in W['crude'].items()}, cal, 'Reserve Bank Handbook, financial years turned into calendar years', 1, 0.08, 'Mt', True, n=6)
            r = json.load(open(glob.glob(os.path.join(C.ROOT, 'archive', 'in', 'gov', 'af28aebd*.json'))[0]))['rows']
            bcm = {x[0][:4]: x[3] / 1000 for x in r}
            series('India', 'Natural gas imports', {d[:4]: v for d, v in D['series']['GASINY']}, {y: v * 0.9 for y, v in bcm.items()}, 'Petroleum ministry answer to parliament, cubic metres turned into oil equivalent', 1, 0.06, 'Mtoe', True, n=5)
            series('India', 'Liquefied gas imports, all sellers', {y: v['total'] for y, v in W['lng'].items()}, {y: (0.75 * v + 0.25 * bcm[str(int(y) - 1)]) / 1.36 for y, v in bcm.items() if str(int(y) - 1) in bcm}, 'Petroleum ministry answer to parliament, turned into tonnes and calendar years', 1, 0.08, 'Mt', True, n=4)
            P, G = D['plants'], {k: dict(map(tuple, v)) for k, v in GV['series'].items()}
            series('India', 'Crude oil refined, plants add up', {d: sum(x['v'][i] or 0 for x in P['rows']) for i, d in enumerate(P['dates'])}, G['REFINED'], 'total row of the same file', 3, 0.001, 'Mt', True, n=24)
            for w, k in (('out', 'FUELEXT'), ('in', 'FUELIMT')):
                F = D['fuels']
                series('India', f'Fuel {"sold abroad" if w == "out" else "bought abroad"}, kinds add up', {d: sum((o[i] or [0])[0] for o in F[w].values()) for i, d in enumerate(F['dates'])}, G[k], 'total row of the same file', 3, 0.005, 'Mt', True, n=24)
            series('India', 'Crude oil pumped, operators add up', {d: sum(dict(map(tuple, D['series'][k])).get(d, 0) for k in ('ONGC', 'OILINDIA', 'SHARED', 'CONDENSATE')) for d, _ in D['series']['WELLS']}, dict(map(tuple, D['series']['WELLS'])), 'total row of the same file', 3, 0.02, 'Mt', True, n=24)
        yield oilgas_page

        def travel():
            G = {k: dict(map(tuple, v)) for k, v in GV['series'].items()}
            series('India', 'Arrivals from abroad, foreigners and Indians abroad together', {d[:4]: v + G['VISITNRI'][d] for d, v in G['VISIT'].items() if d in G['VISITNRI']}, {y: v / 1e6 for y, v in wb('ST.INT.ARVL', 'IND').items()}, 'UN Tourism, via the World Bank', 1, 0.02, 'million', True, n=2, note='2018 and 2019: the World Bank ends in 2019 and holds older estimates for the years before 2018')
            n = {y: sum(v.get(y, 0) for v in GV['states']['roaddeaths'].values()) for y in ('2020', '2021', '2022', '2023', '2024')}
            series('India', 'Deaths on national highways, states add up', n, {'2020': 50251, '2021': 56007, '2022': 61038, '2023': 63112, '2024': 64772}, 'total row of the same table', 3, 0, 'people', n=5)
            pop = wb('SP.POP.TOTL', 'IND')
            series('India', 'Road deaths per 100,000 people', {d[:4]: v for d, v in G['ROADHEAD'].items()}, {d[:4]: v * 1e8 / pop[d[:4]] for d, v in G['ROADDEATHS'].items() if pop.get(d[:4])}, 'the same deaths over United Nations population', 3, 0.04, 'per 100,000', True, n=4, note='the ministry used lower population figures before 2021, so earlier rates run about 6% above this')
            series('India', 'What foreign visitors spend', {d[:4]: v for d, v in G['TOURUSD'].items()}, {y: v / 1e9 for y, v in wb('ST.INT.TVLR.CD', 'IND').items()}, 'UN Tourism travel receipts, via the World Bank', 1, 0.08, '$bn', True, n=5)
        yield travel

        def power():
            G = {k: dict(map(tuple, v)) for k, v in GV['series'].items()}
            series('India', 'Electricity made, sources add up', {d: sum(v[d] for k, v in G.items() if k.startswith('P:')) for d in G['PALL']}, G['PALL'], 'total of the same table', 3, 0.001, 'TWh', True, n=5)
            for ind, n, ks in (('EG.ELC.NUCL.ZS', 'nuclear', ['P:Nuclear']), ('EG.ELC.HYRO.ZS', 'hydropower', ['HYDRO', 'SMALLHYDRO'])):
                series('India', f'Share of electricity from {n}', {d[:4]: sum(G[k].get(d, 0) for k in ks) / v * 100 for d, v in G['PALL'].items()}, wb(ind, 'IND'), 'International Energy Agency, via the World Bank', 1, 1.5, 'pts', n=3, note='the agency also counts power that factories make for themselves')
        yield power

        def credit():
            G = {k: dict(map(tuple, v)) for k, v in GV['series'].items()}
            series('India', 'Mudra loans, sizes add up', {d: G['MUDRAS'][d] + G['MUDRAK'][d] + G['MUDRAT'][d] for d in G['MUDRA']}, G['MUDRA'], 'total of the same table', 3, 0.001, '₹bn', True, n=8)
        yield credit

    if os.path.exists(os.path.join(C.ROOT, 'site', 'data', 'in_survey.json')):
        SV = J('in_survey.json')

        def survey():
            Y = {k: {y[:4]: v for y, v in s.items()} for k, s in SV['y'].items()}
            WB = 'the same accounts, via the World Bank'
            old = lambda s, a='1960', b='2021': {y: v for y, v in s.items() if a <= y <= b}  # noqa: E731
            series('India', 'Real growth since 1960, before the new base', old(Y['GROWTH']), wb('NY.GDP.MKTP.KD.ZG', 'IND'), WB, 1, 0.5, 'pts', n=60)
            for k, ind, nm in (('INVEST', 'NE.GDI.FTOT.ZS', 'Fixed investment'), ('EXP', 'NE.EXP.GNFS.ZS', 'Exports'), ('IMP', 'NE.IMP.GNFS.ZS', 'Imports')):
                series('India', f'{nm}, share of GDP since 1960', Y[k], wb(ind, 'IND'), WB, 1, 0.5, 'pts', n=60)
            res = {str(int(d[:4]) - 1): v for d, v in S['FXRES'].items() if d[5:7] == '03'}
            series('India', 'Reserves at the end of March, Economic Survey', Y['RESERVES'], res, 'Reserve Bank weekly and monthly tables', 2, 0.01, '$bn', True, n=30)
            imf = {d: v / 1000 for d, v in fred('TRESEGINM052N', start='2015-01-01').items()}
            series('India', 'Foreign exchange reserves without gold, end of month', {d: v - S['FXGOLD'][d] for d, v in S['FXRES'].items() if d in S['FXGOLD'] and d >= '2015'}, imf, 'International Monetary Fund, via FRED', 1, 0.03, '$bn', True, n=140,
                   note='the last Friday of the month against its last day')
            series('India', 'Power stations by type add up', {y: sum(Y['CAP' + k][y] for k in ('hydro', 'thermal', 'renew', 'nuclear')) for y in Y['CAPutilities']}, Y['CAPutilities'], 'total column of the same table', 3, 0.03, 'GW', True, n=45)
            series('India', 'Shares sold by listed companies, types add up', {y: sum(Y['EQ' + k][y] for k in ('public', 'rights', 'qip', 'pref')) for y in Y['EQall']}, Y['EQall'], 'total column of the same table', 3, 0.01, '₹bn', True, n=14)
            series('India', 'Saving by households, companies and government adds up', {y: Y['SAVEH'][y] + Y['SAVEC'][y] + Y['SAVEG'][y] for y in Y['SAVE']}, Y['SAVE'], 'total column of the same table', 3, 0.21, 'pts', n=70)
            if os.path.exists(os.path.join(C.ROOT, 'site', 'data', 'in_gov.json')):
                g = {d[:4]: v for d, v in J('in_gov.json')['series']['PALL']}
                series('India', 'Electricity made by power companies, Economic Survey', Y['GENERATED'], g, 'Central Electricity Authority', 2, 0.005, 'TWh', True, n=5)
            series('India', 'People who can read and write', dict(zip(('1981', '1991', '2001', '2011'), SV['literacy']['All India'][3:])), wb('SE.ADT.LITR.ZS', 'IND'), 'UNESCO, via the World Bank, age 15 and over', 1, 5, 'pts', n=4, note='children who can read lift the census rate for age 7 and over')
        yield survey

        def weekly():
            # the newest months come from the weekly supplement until the Bulletin has them: do the two agree where both exist?
            p = os.path.join(C.ROOT, 'archive', 'in', 'weekly.json')
            with open(p, encoding='utf-8') as f:
                W = json.load(f)
            ends = lambda k, i: {d[:7] + '-01': v[i] / 100 for d, v in W[k].items() if d[8:] >= '28'}  # noqa: E731
            for sid, k, i, nm in (('M3M', 'money', 0, 'Broad money'), ('BKLOAN', 'banks', 1, 'Bank loans'), ('BKDEP', 'banks', 0, 'Bank deposits')):
                series('India', f'{nm}, weekly supplement against the monthly tables', ends(k, i), S[sid], 'Reserve Bank of India, Bulletin', 2, 0.003, '₹bn', True, n=24)
        yield weekly

        def rupee():
            D = J('in_fx.json')['cur']
            ids = [k for k in D if k not in ('EUR', 'SAR', 'AED')]  # the ECB publishes no rate for the riyal and the dirham
            r = get('https://data-api.ecb.europa.eu/service/data/EXR/D.' + '+'.join(['INR', *ids]) + '.EUR.SP00.A?lastNObservations=30&format=csvdata', timeout=40)
            E = {}
            for x in csv.DictReader(io.StringIO(r.decode())):
                if x['OBS_VALUE']:
                    E.setdefault(x['CURRENCY'], {})[x['TIME_PERIOD']] = float(x['OBS_VALUE'])
            worst = {}
            for k in ['EUR', *ids]:
                ours = dict(map(tuple, D[k]['day']))
                theirs = {d: v / (E[k][d] if k != 'EUR' else 1) * D[k]['unit'] for d, v in E['INR'].items() if k == 'EUR' or d in E.get(k, {})}
                days = sorted(set(ours) & set(theirs))[-20:]
                if days:
                    worst[k] = max(abs(ours[d] / theirs[d] - 1) * 100 for d in days)
            k = max(worst, key=worst.get)
            add('India', f'Rupee against {len(worst)} currencies, largest gap ({k})', worst[k], 0, 'European Central Bank, 2.15 p.m. in Frankfurt', 1, 2, '%', 'last 20 days', note='the two are set some two to three hours apart')
            series('India', 'Dollar in rupees, monthly average', dict(map(tuple, D['USD']['month'])), S['USDM'], 'Reserve Bank of India', 1, 0.01, '₹', n=300, rel=True)
        yield rupee

        def owed():
            O, M, G, B = SV['owed'], SV['money'], SV['general'], SV['banked']
            series('India', 'External debt, types add up', {y: sum(O[k][y] for k in ('multi', 'bi', 'imf', 'credit', 'firms', 'nri', 'rupee', 'short')) for y in O['credit']}, O['all'], 'total of the same table', 3, 0.001, '$bn', True, n=15)
            series('India', 'External debt by currency adds up', {y: sum(o[y] for o in M.values()) for y in M['usd']}, {y: 100 for y in M['usd']}, 'total of the same table', 3, 0.21, '%', n=16)
            add('India', 'External debt, % of GDP, March 2024', O['gdp']['2024'], 18.7, 'Economic Survey 2023-24', 2, 1, 'pts', '2024-03', note='the Survey used the accounts before their 2022-23 base')
            ten = [O['gdp'][str(y)] for y in range(2016, 2026)]
            add('India', 'External debt, % of GDP, average of March 2016 to 2025', sum(ten) / 10, 20.2, 'Economic Survey 2025-26', 2, 1, 'pts', '2025-03', note='the same')
            debt = {str(int(y) + 1): v / 1e9 for y, v in wb('DT.DOD.DECT.CD', 'IND').items()}  # December against the March after
            series('India', 'External debt', {y: v for y, v in O['all'].items() if len(y) == 4}, debt, 'World Bank debt statistics, the December before', 1, 0.08, '$bn', True, n=12)
            PU = J('in_public.json')['pct']
            series('India', 'All governments: day-to-day, investment and lending add up to spending', {y: G['run'][y] + G['build'][y] + G['lend'][y] for y in G['spend']}, G['spend'], 'total row of the same table', 3, 0.21, 'pts', n=13)
            series('India', 'Deficit of all governments together, % of GDP', G['gap'], PU['cdeficit'], 'Reserve Bank Handbook', 2, 0.25, 'pts', n=8)
            for k, n in (('dep', 'deposits'), ('crd', 'loans')):
                series('India', f'Bank {n}, states add up to India', {y: sum(b[k].get(y) or 0 for c, b in B.items() if c != 'IN') for y in B['IN'][k]}, B['IN'][k], 'total row of the same table', 3, 0.001, '₹bn', True, n=9)
            t = J('in_states.json')['t']['cdratio']
            gap = [(abs(b['crd'][y] / b['dep'][y] * 100 - t[c][y]), c, y) for c, b in B.items() for y in b['crd'] if b['crd'][y] and y not in SV['redone'] and t.get(c, {}).get(y)]
            add('India', 'Bank loans over deposits, by state', max(gap)[0], 0, 'Reserve Bank Handbook on Indian States', 2, 0.15, 'pts', max(gap)[2], note=f'largest gap over {len(gap)} state-years')
        yield owed
    if os.path.exists(os.path.join(C.ROOT, 'site', 'data', 'in_water.json')):
        WT = J('in_water.json')

        def water():
            # the Commission's weekly bulletins nearest the first of a month
            for d, v, when in (('2016-10-01', 74, '29 September 2016'), ('2020-10-01', 86, '24 September 2020'), ('2024-06-01', 22, '13 June 2024')):
                add('India', f'Reservoirs, share of capacity filled, {d[:7]}', WT['full'][d], v, f'Central Water Commission bulletin, {when}', 2, 3, 'pts', d, note='a different day and list of reservoirs')
        yield water

    if os.path.exists(os.path.join(C.ROOT, 'site', 'data', 'in_work.json')):
        WK = J('in_work.json')

        def scheme():
            import india_gov as IG
            import india_work as IW
            ours = lambda k, to='2023-24': {y[:4]: o[k] for y, o in WK['sums'].items() if o and y <= to}  # noqa: E731
            printed = lambda k: {y[:4]: v for y, v in IW.SURVEY[k].items()}  # noqa: E731
            ES = 'Ministry of Rural Development, in the Economic Survey'
            series('India', 'Rural jobs scheme: days of work, districts add up', ours('days'), printed('days'), ES, 2, 0.01, 'million', True, n=4)
            series('India', 'Rural jobs scheme: days of work per home', ours('perhome'), printed('perhome'), ES, 2, 1, 'days', n=4)
            series('India', 'Rural jobs scheme: share of work done by women', ours('women'), printed('women'), ES, 2, 1, 'pts', n=4)
            rows = lambda k: (IG.file(k) or {'rows': []})['rows']  # noqa: E731
            series('India', 'Rural jobs scheme: people who worked', ours('people'), {r[0][:4]: r[2] / 10 for r in rows('9a992693') if r[0].endswith('Total')}, 'reply to the Rajya Sabha', 2, 0.01, 'million', True, n=4)
            series('India', 'Rural jobs scheme: homes with 100 days', ours('hundreds'), {r[0][:4]: r[1] / 10 for r in rows('28ba9db4')}, 'reply to the Rajya Sabha', 2, 0.01, 'million', True, n=4)
        yield scheme

    def auctions():
        def monthly(ok):
            o = {}
            for d, n, y, v in cv['auctions']:
                if ok(n, y):
                    o.setdefault(d[:7] + '-01', []).append(v)
            return {d: sum(v) / len(v) for d, v in o.items()}
        series('India', '91-day bill yield at auction, monthly average', monthly(lambda n, y: n == '91-day bill'), S['RATE3M'], 'OECD three-month rate', 2, 0.15, 'pts', n=12)
        series('India', 'About ten-year bond yield at auction, monthly average', monthly(lambda n, y: 9 <= y <= 11), S['Y10M'], 'OECD ten-year yield', 1, 0.2, 'pts', n=12, note='an auction is one day, the OECD figure a month')
    yield auctions


# ------------------------------------------------------------------ country risk premiums and long-run stock returns
def lessons():
    c, w = J('crp.json'), J('stockwealth.json')

    def risk():
        n = len(c['dates']) - 1
        bad = [k for k, v in c['countries'].items() if v[n] and abs(v[n][2] - v[n][3] - c['base'][n]) > 0.011] if any(v[n] and len(v[n]) > 3 for v in c['countries'].values()) else []
        add('Global markets', 'Country risk: total premium less country premium is the mature market premium', len(bad), 0, 'Aswath Damodaran, the same file', 3, 0, 'countries that differ', c['dates'][n])
        r = {}
        for v in c['countries'].values():
            if v[n] and v[n][0]:
                r.setdefault(v[n][0], []).append(v[n][3])
        add('Global markets', 'Country risk: countries with one rating share one premium', sum(1 for v in r.values() if max(v) - min(v) > 0.011), 0, 'the method: the premium follows the rating', 3, 3, 'ratings with a spread', c['dates'][n], note='a few countries are read from market prices or another agency')
    yield risk

    def wealth():
        y = {r['year']: r for r in w['years']}
        add('Global markets', 'US stocks to 2016: net wealth created', y[2016]['net'], 34.82, 'Bessembinder (2018), Journal of Financial Economics', 1, 0.02, '$ trillion', '2016')
        add('Global markets', 'US stocks to 2016: companies behind half', y[2016]['half'], 90, 'Bessembinder (2018), Journal of Financial Economics', 1, 1, 'companies', '2016')
        add('Global markets', 'US stocks to 2025: companies behind half', y[2025]['half'], 46, 'Bessembinder (2026), One Hundred Years in the U.S. Stock Markets', 1, 1, 'companies', '2025')
        add('Global markets', 'US stocks to 2025: net wealth created', y[2025]['net'], 91, 'Bessembinder (2026), One Hundred Years in the U.S. Stock Markets', 1, 0.6, '$ trillion', '2025')
    yield wealth

def united_kingdom():
    u, reg, pub, w = J('uk.json'), J('uk_regions.json'), J('uk_public.json'), J('world.json')
    S = {k: dict(map(tuple, v)) for k, v in u['series'].items()}


    def pound():
        D = J('uk_fx.json')['cur']
        ids = [k for k in D if k not in ('EUR', 'SAR', 'TWD')]  # the ECB publishes no rate for these two and none of the euro against itself
        r = get('https://data-api.ecb.europa.eu/service/data/EXR/D.' + '+'.join(['GBP', *ids]) + '.EUR.SP00.A?lastNObservations=30&format=csvdata', timeout=40)
        E = {}
        for x in csv.DictReader(io.StringIO(r.decode())):
            if x['OBS_VALUE']:
                E.setdefault(x['CURRENCY'], {})[x['TIME_PERIOD']] = float(x['OBS_VALUE'])
        pub = {d: 1 / v for d, v in E['GBP'].items()}
        series('UK', 'Pound against the euro', dict(map(tuple, D['EUR']['day'])), pub, 'European Central Bank, 2.15 p.m. in Frankfurt', 1, 0.012, '€', n=20, rel=True)
        worst = {}
        for k in ids:
            ours, theirs = dict(map(tuple, D[k]['day'])), {d: v / E['GBP'][d] for d, v in E.get(k, {}).items() if d in E['GBP']}
            days = sorted(set(ours) & set(theirs))[-20:]
            if days:
                worst[k] = max(abs(ours[d] / theirs[d] - 1) * 100 for d in days)
        k = max(worst, key=worst.get)
        add('UK', f'Pound against {len(worst)} currencies, largest gap ({k})', worst[k], 0, 'European Central Bank, 2.15 p.m. in Frankfurt', 1, 2, '%', 'last 20 days', note='the two are set some two to three hours apart, so a gap of a day\'s move is normal')
    yield pound

    def yearly(k, n=4):
        out = {}
        for d, v in S[k].items():
            out.setdefault(d[:4], []).append(v)
        return {y: sum(v) for y, v in out.items() if len(v) == n}

    def month_avg(k):
        out = {}
        for d, v in S[k].items():
            out.setdefault(d[:7] + '-01', []).append(v)
        return {d: sum(v) / len(v) for d, v in out.items()}

    def trade():
        sx, gx, ca, gdp = yearly('SVSX'), yearly('GDSX'), yearly('CABAL'), yearly('GDPCASH')
        ws, wt = wb('BX.GSR.NFSV.CD', 'GBR'), wb('BX.GSR.GNFS.CD', 'GBR')
        series('UK', 'Services share of exports, by year', {y: sx[y] / (sx[y] + gx[y]) * 100 for y in sx}, {y: ws[y] / wt[y] * 100 for y in ws if y in wt}, 'World Bank (IMF balance of payments)', 1, 2.0, 'pts', n=3)
        series('UK', 'Current account, % of GDP by year', {y: ca[y] / gdp[y] * 100 for y in ca}, {y: v for y, v in w['data']['current']['GB'].items() if int(y) < w['year']}, 'IMF World Economic Outlook', 1, 0.7, 'pts', n=2)
    yield trade
    yield lambda: series('UK', 'Current account, % of GDP by quarter', {d: v / S['GDPCASH'][d] * 100 for d, v in S['CABAL'].items() if d in S['GDPCASH']}, S['CAPCT'], 'Office for National Statistics, published ratio', 2, 0.11, 'pts')
    yield lambda: series('UK', 'Real GDP growth, by year', (lambda g: {y: (g[y] / g[str(int(y) - 1)] - 1) * 100 for y in g if str(int(y) - 1) in g})(yearly('GDPREAL')), {y: v for y, v in w['data']['growth']['GB'].items() if int(y) < w['year']}, 'IMF World Economic Outlook', 1, 0.3, 'pts', n=3)
    yield lambda: series('UK', 'CPI inflation, yearly average', {y: v / 12 for y, v in yearly('CPIY', 12).items()}, {y: v for y, v in w['data']['inflation']['GB'].items() if int(y) < w['year']}, 'IMF World Economic Outlook', 1, 0.15, 'pts', n=5)
    yield lambda: series('UK', 'Unemployment rate, yearly average', {y: v / 12 for y, v in yearly('UNRATE', 12).items()}, {y: v for y, v in w['data']['unemployment']['GB'].items() if int(y) < w['year']}, 'IMF World Economic Outlook', 1, 0.25, 'pts', n=3)
    yield lambda: series('UK', '10-year gilt yield, monthly average', month_avg('SPOT10'), fred('IRLTLT01GBM156N', start='2024-01-01'), 'OECD via FRED (par yield; the site shows the zero-coupon one)', 1, 0.2, 'pts')

    def borrowing():
        fy = {}
        for d, v in S['PSNB'].items():
            y = int(d[:4]) - (d[5:7] < '04')
            fy.setdefault(y, []).append(-v / 1000)
        ours = {f'{y}-{(y + 1) % 100:02d}': sum(v) for y, v in fy.items() if len(v) == 12}
        series('UK', 'Borrowing by financial year', ours, {y: pub['actual']['spend'][y] - pub['actual']['receipts'][y] for y in pub['actual']['psnb']}, 'recomputed as spending minus receipts', 3, 0.6, '£bn', n=5)
        cur = {}
        for a in ('CURBAL', 'NETINV'):
            for d, v in S[a].items():
                cur[d] = cur.get(d, 0) - v / 1000
        series('UK', 'Monthly borrowing', {d: -v / 1000 for d, v in S['PSNB'].items()}, cur, 'recomputed as current deficit plus net investment', 3, 0.02, '£bn', n=24)
        fc = pub['forecasts']['psnb']
        fd = max(d for d in fc if '2025-26' in fc[d] and d < '2026-04')  # the October 2026 row of the OBR file repeats 2024-25 in this cell
        add('UK', 'Borrowing, 2025-26', pub['actual']['psnb']['2025-26'], fc[fd]['2025-26'], f'Office for Budget Responsibility, {fd[:7]}', 1, 0.05, '£bn', '2025-26', rel=True, note='the forecast made in the last weeks of the year')
    yield borrowing

    def banking():
        B = {k: dict(map(tuple, v)) for k, v in J('uk_banking.json')['series'].items()}
        import uk
        pub_ = {c: {d.replace(day=1).isoformat(): v for d, v in s.items()} for c, s in uk.boe_csv(['LPMVVHR', 'LPMBZ2A']).items()}

        def total(*ks):
            return {d: sum(B[k][d] for k in ks) / 1000 for d in B[ks[0]] if all(d in B[k] for k in ks)}
        boe = 'Bank of England, published total'
        series('UK', 'Household deposits by type, plus notes and coins', total('DHFREE', 'DHSIGHT', 'DHTIME', 'DHISA', 'NOTESH'), {d: v / 1000 for d, v in pub_['LPMVVHR'].items()}, boe, 1, 0.005, '£bn', n=6, rel=True)
        series('UK', 'Mortgages, cards and other loans to people', total('LMORT', 'LCARD', 'LOTHER'), {d: v / 1000 for d, v in pub_['LPMBZ2A'].items()}, boe, 1, 0.005, '£bn', n=6, rel=True)
        series('UK', 'Bank loans, sum of the industries', total(*[k for k in B if k[0] == 'I' and k != 'IALL']), total('IALL'), boe, 1, 0.005, '£bn', n=6, rel=True)
        series('UK', 'Bank costs, staff plus other costs', total('YSTAFF', 'YOTHER'), total('YCOST'), boe, 1, 0.005, '£bn', n=5, rel=True)
    yield banking

    def mortgages():
        import uk
        D = J('uk_mortgages.json')
        s, K, A = {k: dict(map(tuple, v)) for k, v in D['series'].items()}, D['courts'], D['afford']
        pub_ = {c: {d.replace(day=1).isoformat(): v for d, v in x.items()} for c, x in uk.boe_csv(['LPMB3C8', 'LPMB4B5']).items()}
        series('UK', 'Mortgages agreed: the purposes added up', {d: sum(s[k][d] for k in ('NBUY', 'NREMO', 'NOTHER')) for d in s['NREMO']}, pub_['LPMB3C8'], 'Bank of England, published total', 1, 0.002, 'loans', n=24, rel=True)
        for k, nm in (('claims', 'Court cases by mortgage lenders'), ('taken', 'Homes taken back by bailiffs')):
            q = K['quarter'][k]
            four = {y: [v for d, v in q.items() if d[:4] == y] for y in K['year'][k]}
            series('UK', f'{nm}: four quarters added up', {y: sum(v) for y, v in four.items() if len(v) == 4}, K['year'][k], 'Ministry of Justice, its own yearly table', 1, 0.005, 'cases', n=26, rel=True)
            add('UK', f'{nm}: the regions added up', sum(a[k] for a in K['area'].values()), sum(list(q.values())[-4:]), 'Ministry of Justice, England and Wales', 1, 0.04, 'cases', K['areafrom'], rel=True, note='a few cases have no address to place them by')
        y = max(A['ratio']['EW'])
        series('UK', f'House price over yearly pay by region, {y}', {a: A['price'][a][y] / A['pay'][a][y] for a in A['price']}, {a: v[y] for a, v in A['ratio'].items()}, 'Office for National Statistics, its own ratio', 1, 0.006, 'x', n=12)
        H = J('uk_regions.json')['house']
        series('UK', 'Middle house price by region, against the average price', {a: A['price'][a][y] for a in H if a in A['price']}, H, 'HM Land Registry, UK House Price Index', 2, 0.15, '£', n=12, rel=True, note='an average of all homes a year later, not the middle sale')
    yield mortgages

    def wealth():
        W = {k: dict(map(tuple, v)) for k, v in J('uk_wealth.json')['series'].items()}
        B = dict(map(tuple, J('uk_banking.json')['series']['LMORT']))
        end = lambda q: f'{q[:5]}{int(q[5:7]) + 2:02d}-01'  # the last month of a quarter  # noqa: E731
        series('UK', 'Mortgages owed by households, end of quarter', {q: v / 1000 for q, v in W['MORTGAGES'].items()}, {q: B[end(q)] / 1000 for q in W['MORTGAGES'] if end(q) in B}, 'Bank of England, mortgages', 3, 0.02, '£bn', n=8, rel=True)
        gdp = [(d, v) for d, v in J('uk.json')['series']['GDPCASH']]
        year = {gdp[i][0]: sum(v for _, v in gdp[i - 3:i + 1]) for i in range(3, len(gdp))}
        series('UK', 'Household loans, share of GDP', {q: v / year[q] * 100 for q, v in W['LOANSNP'].items() if q in year}, fred('QGBHAM770A'), 'BIS via FRED (QGBHAM770A)', 2, 1.0, '% of GDP', n=8)
        series('UK', 'Household net worth, sum of the parts', {y: (W['YPHYS'][y] + W['YFIN'][y] - W['YDEBTS'][y]) / 1000 for y in W['YNET']}, {y: v / 1000 for y, v in W['YNET'].items()}, 'its published total', 3, 0.001, '£bn', n=8, rel=True)
        series('UK', 'Household money and investments, year end', {q[:4]: v / 1000 for q, v in W['FIN'].items() if q[5:7] == '10'}, {y[:4]: v / 1000 for y, v in W['YFIN'].items()}, 'National Balance Sheet, yearly', 3, 0.015, '£bn', n=8, rel=True)
    yield wealth

    def energy():
        D = J('uk_energy.json')
        E, L, desnz = D['years'], {k: {d[:4]: v for d, v in s} for k, s in D['series'].items()}, 'Energy Security and Net Zero, long table'
        gross = {y: e['elec']['power'] + e['elec']['moved'] for y, e in E.items()}
        series('UK', 'Energy used, sum of the fuels in the balance', {y: sum(f['supply'] for f in e.values()) - sum(f['raw'] for f in e.values()) for y, e in E.items()}, L['ALL'], desnz, 3, 0.005, 'TWh', n=10, rel=True)
        series('UK', 'Energy by user, sum of the fuels in the balance', {y: sum(f[k] for f in e.values() for k in ('ind', 'tra', 'other')) for y, e in E.items()}, L['UALL'], desnz, 3, 0.005, 'TWh', n=10, rel=True)
        months = {}
        for d, v in D['series']['MALL']:
            months.setdefault(d[:4], []).append(v)
        series('UK', 'Energy used, months added up', {y: sum(v) for y, v in months.items() if len(v) == 12}, L['ALL'], desnz, 3, 0.01, 'TWh', n=8, rel=True)
        series('UK', 'Electricity lost on the wires, share of output', {y: e['elec']['lost'] / gross[y] * 100 for y, e in E.items()}, wb('EG.ELC.LOSS.ZS', 'GBR'), 'World Bank (EG.ELC.LOSS.ZS)', 1, 0.6, '% of output', n=6)
    yield energy

    def industry_growth():
        W, ix, out, tot = u['gva']['weight'], u['gva']['index'], {}, {}
        y1 = max(W['TOTAL'])
        for k in W:
            v = sorted(ix[k].items())
            for i in range(7, len(v)):
                g = (sum(x for _, x in v[i - 3:i + 1]) / sum(x for _, x in v[i - 7:i - 3]) - 1) * 100
                if k == 'TOTAL':
                    tot[v[i][0]] = g
                else:
                    out[v[i][0]] = out.get(v[i][0], 0) + W[k][y1] / 1000 * g
        series('UK', 'Growth added by each industry, summed', out, tot, 'ONS, growth of all industries together', 3, 0.2, 'pts', n=4)
    yield industry_growth

    def oilgas():
        D = J('uk_oilgas.json')
        O = {k: dict(map(tuple, v)) for k, v in D['series'].items()}
        desnz = 'Energy Security and Net Zero, yearly history'

        def year(*ks):
            out = {}
            for k in ks:
                for d, v in O[k].items():
                    out.setdefault(d[:4], {}).setdefault(k, []).append(v)
            return {y: sum(sum(v) for v in o.values()) / 1000 for y, o in out.items() if all(len(o.get(k, [])) == 12 for k in ks)}
        for name, ks, y, unit in (('Oil output', ('CRUDE',), 'CRUDEY', 'Mt'), ('Crude and feedstock imports', ('CRUDEIN', 'FEEDIN'), 'CRUDEINY', 'Mt'), ('Oil processed by refineries', ('THROUGH',), 'THROUGHY', 'Mt'),
                                  ('Gas output', ('GAS',), 'GASY', 'TWh'), ('Gas imports', ('GASIN',), 'GASINY', 'TWh'), ('Gas exports', ('GASOUT',), 'GASOUTY', 'TWh')):
            series('UK', f'{name}, months added up', year(*ks), {d[:4]: v / 1000 for d, v in O[y].items()}, desnz, 1, 0.01, unit, n=8, rel=True)
        series('UK', 'Gas imports, sum of the routes', {d: (v + O['BELPIPE'][d] + O['NLPIPE'][d] + O['LNG'][d]) / 1000 for d, v in O['NORPIPE'].items()}, {d: v / 1000 for d, v in O['GASIN'].items()}, 'its published total', 3, 0.02, 'TWh', n=24, rel=True)
        for w, t, a, b in (('from', 'Total imports', 'CRUDEIN', 'FUELIN'), ('to', 'Total exports', 'CRUDEOUT', 'FUELOUT')):
            last = sorted(O[a])[-12:]
            for i, k, n in ((0, a, 'crude'), (1, b, 'fuels')):
                add('UK', f'{t[6:].capitalize()} of {n}, sum of the countries', sum(o['last'][i] for c, o in D[w]['by'].items() if c != t and 'last' in o) / 1000, sum(O[k][d] for d in last) / 1000, 'its monthly total', 3, 0.01, 'Mt', D[w]['to'], rel=True)
    yield oilgas

    def regions():
        R = [c for c in reg['names'] if c != 'UK']
        g = reg['money']['gdp']
        y = max(g['LON'])
        add('UK', 'GDP of the 12 nations and regions, summed', sum(g[c][y] for c in R) / 1000, g['UK'][y] / 1000, 'Office for National Statistics, UK total in the same release', 2, 0.015, '£bn', y, rel=True, note='output offshore and abroad belongs to no region')
        f = reg['finance']
        fy = str(f['UK']['year'])
        for k, n in (('receipts', 'Receipts'), ('spend', 'Spending')):
            add('UK', f'{n} of the 12 nations and regions, summed', sum(f[c][k][fy] for c in R) / 1000, f['UK'][k][fy] / 1000, 'Office for National Statistics, UK total', 3, 0.002, '£bn', fy, rel=True)
        p = reg['people']
        py = str(p['asof'])
        wp = wb('SP.POP.TOTL', 'GBR')
        if wp.get(py):
            add('UK', 'Population', p['UK']['pop'] / 1e6, wp[py] / 1e6, 'World Bank', 1, 0.006, 'million', py, rel=True)
        add('UK', 'Population of the 12 nations and regions, summed', sum(p[c]['pop'] for c in R) / 1e6, p['UK']['pop'] / 1e6, 'Office for National Statistics, UK total', 3, 0.0001, 'million', py, rel=True)
        fl = reg['flows']
        for k, q, n in (('births', 'births', 'Births'), ('international_net', 'intl', 'Net migration from abroad'), ('internal_net', 'internal', 'Net moves within the UK')):
            # the English regions are added up from local authorities; the same release prints each region's own total
            worst = max(R, key=lambda c: abs(fl.get(c, {}).get(k, {}).get(py, 1e9) - p[c][q]))
            add('UK', f'{n}, the region furthest from the published total', fl.get(worst, {}).get(k, {}).get(py, 1e9) / 1000, p[worst][q] / 1000, 'Office for National Statistics, regional table', 3, 0.001, 'thousand', f'{py}, {worst}')
        wt = u['gva']['weight']
        y = max(wt['K'])
        add('UK', 'Industry shares, summed', sum(wt[c].get(y, 0) for c in wt if c != 'TOTAL') / 10, 100, 'must be 100', 3, 0.1, '%', y)
        # what each industry added to growth (weight the year before times real growth) against growth of the whole
        ix = {c: {} for c in wt}
        for c in wt:
            for d, v in (u['gva']['index'].get(c) or {}).items():
                ix[c].setdefault(d[:4], []).append(v)
        avg = {c: {yy_: sum(v) / 4 for yy_, v in b.items() if len(v) == 4} for c, b in ix.items()}
        gy = max(avg['TOTAL'])
        for gy in sorted(avg['TOTAL'])[-3:]:
            pv = str(int(gy) - 1)
            parts = sum((wt[c].get(pv) or wt[c][y]) / 1000 * (avg[c][gy] / avg[c][pv] - 1) * 100 for c in wt if c not in ('TOTAL', 'T') and gy in avg[c] and pv in avg[c])
            add('UK', f'Industry contributions to growth, summed, {gy}', parts, (avg['TOTAL'][gy] / avg['TOTAL'][pv] - 1) * 100, 'Office for National Statistics, growth of the whole economy', 3, 0.3, 'pts', gy)
        hp = {d: v for d, v in u['hpi']['price']['UK']}
        hi = {d: v for d, v in u['hpi']['index']['UK']}
        yy = lambda s: {d: (v / s[f'{int(d[:4]) - 1}{d[4:]}'] - 1) * 100 for d, v in s.items() if f'{int(d[:4]) - 1}{d[4:]}' in s}
        series('UK', 'House prices, change on a year', yy(hp), yy(hi), 'recomputed from the UK House Price Index', 3, 0.15, 'pts')
    yield regions

    def front():
        g, t = wb('NY.GDP.MKTP.CD', 'JPN'), w['data']['size']['JP']
        series('Front page', 'GDP of Japan, $bn', {y: v for y, v in t.items() if int(y) < w['year']}, {y: v / 1e9 for y, v in g.items()}, 'World Bank', 1, 0.03, '$bn', rel=True, n=2)
        a, b = wb('NY.GDP.MKTP.CD', 'USA'), w['data']['size']['US']
        series('Front page', 'GDP of the United States, $bn', {y: v for y, v in b.items() if int(y) < w['year']}, {y: v / 1e9 for y, v in a.items()}, 'World Bank', 1, 0.03, '$bn', rel=True, n=2)
    yield front


def run():
    del OUT[:]
    t0 = time.time()
    try:
        P = {k: [tuple(x) for x in v] for k, v in json.loads(subprocess.run(['node', 'tools/qa/page_numbers.mjs'], cwd=C.ROOT, capture_output=True, check=True, timeout=120).stdout).items()}
    except Exception as e:
        P = {}
        C.log('Checks', 'page numbers', 'FAILED', f'{type(e).__name__}: {e}')
    skipped = []
    groups = [(growth_rates, (P,)), (rates, (P,)), (fiscal, (P,)), (external, (P,)), (states, ()), (people, ()), (banking, ()), (households, ()), (transport, ()), (inventories, ()), (lessons, ()), (industry, ()), (sector_mix, ()), (india_mix, ()), (markets, ()), (world_rates, ()), (neutral_rate, ()), (energy, ()), (power, ()), (world_trade, ()), (united_kingdom, ()), (uk_power, ()), (germany, ()), (japan, ()), (german_rates, ()), (german_banks, ()), (german_money, ()), (german_energy, ()), (german_oilgas, ()), (german_power, ()), (german_forecasts, ()), (german_mortgages, ()), (german_overview, ()), (india, ()), (india_power, ())]
    for g, a in groups:
        try:
            for fn in g(*a):
                try:
                    if time.time() - t0 > BUDGET:
                        raise RuntimeError('time limit reached')
                    fn()
                except Exception as e:
                    skipped.append([g.__name__, getattr(fn, '__name__', '?').replace('<lambda>', 'check') + (f' {fn.__defaults__[0]}' if fn.__defaults__ else ''), 'no FRED key here' if isinstance(e, NoKey) else f'{type(e).__name__}: {C.scrub(str(e))[:160]}'])
        except Exception as e:
            skipped.append([g.__name__, 'group', f'{type(e).__name__}: {C.scrub(str(e))[:160]}'])
    rev = [x for x in OUT if x['status'] == 'REVIEW']
    lv = {k: sum(1 for x in OUT if x['level'] == k and x['status'] != 'no data') for k in (1, 2, 3)}
    res = {'generated': C.now_utc().isoformat(timespec='minutes'), 'counts': {'checked': sum(lv.values()), 'independent': lv[1], 'published': lv[2], 'recalculated': lv[3], 'review': len(rev), 'not_run': len(skipped)},
           'checks': OUT, 'not_run': skipped, 'uncovered': UNCOVERED}
    with open(os.path.join(C.ROOT, 'archive', 'external_checks.json'), 'w') as f:
        json.dump(res, f, indent=0, ensure_ascii=False)
    c = res['counts']
    md = ['# External checks', '', f'Run {res["generated"]} UTC. {c["checked"]} numbers compared: {c["independent"]} with an independent source, {c["published"]} with the publisher\'s own figure, {c["recalculated"]} recalculated. '
          f'{c["review"]} outside tolerance, {c["not_run"]} not run.', '', '## Outside tolerance', '']
    md += [f'- **{x["area"]}: {x["name"]}**: ours {x["ours"]}, theirs {x["theirs"]} {x["unit"]} ({x["asof"]}; {x["source"]}; allowed gap {x["tol"]}). {x["note"]}' for x in rev] or ['None.']
    md += ['', '## Not run', ''] + ([f'- {a}, {b}: {e}' for a, b, e in skipped] or ['None.'])
    md += ['', '## No outside figure exists', ''] + [f'- {a}: {b}. {w}' for a, b, w in UNCOVERED]
    md += ['', '## All checks', '', '| Area | Number | Ours | Theirs | Unit | Date | Source | Level | Result |', '|---|---|---|---|---|---|---|---|---|']
    md += [f'| {x["area"]} | {x["name"]} | {x["ours"]} | {x["theirs"]} | {x["unit"]} | {x["asof"]} | {x["source"]} | {x["level"]} | {x["status"]} |' for x in OUT]
    with open(os.path.join(C.ROOT, 'archive', 'external_checks.md'), 'w') as f:
        f.write('\n'.join(md) + '\n')
    C.log('Checks', 'external_checks', 'ok' if not rev else 'review', f'{c["checked"]} compared, {len(rev)} outside tolerance, {len(skipped)} not run')
    return res


if __name__ == '__main__':
    r = run()
    print(open(os.path.join(C.ROOT, 'archive', 'external_checks.md')).read())
