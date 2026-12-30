"""UK case studies: the series that the UK stories quote and draw, in one small file.
Writes site/data/uk_history.json from uk.json, uk_banking.json and uk_oilgas.json, so nothing is downloaded here. Run after both (scripts/fetch_data.py does).

Daily series are turned into monthly averages, as in history.py. For the weeks around the gilt crisis of 2022 three of them are also kept
day by day, under a name ending in _D. Gas trade is turned from gigawatt-hours into terawatt-hours; a name ending in _Y is the sum of a full
calendar year, and a year with a missing month is left out."""
import datetime as dt

import common as C
from history import monthly

ONS, BOE, DES = 'Office for National Statistics', 'Bank of England', 'Department for Energy Security and Net Zero'
FROM_UK = {  # name in uk.json: (title, units, source)
    'BANKRATE': ('Bank Rate', '%', BOE),
    'SPOT2': ('2-year gilt yield', '%', BOE), 'SPOT5': ('5-year gilt yield', '%', BOE),
    'SPOT10': ('10-year gilt yield', '%', BOE), 'SPOT30': ('30-year gilt yield', '%', BOE),
    'MORT2': ('New two-year fixed mortgage, 25% deposit', '%', BOE), 'MORT5': ('New five-year fixed mortgage, 25% deposit', '%', BOE),
    'MORTALL': ('Average rate on all mortgages', '%', BOE), 'SIGHTRATE': ('Interest on instant-access savings', '%', BOE),
    'APPROVALS': ('Mortgages approved for buying a home', 'a month', BOE),
    'GBPUSD': ('Dollars to the pound', '$', BOE),
    'CPIY': ('Consumer prices, change over a year', '%', ONS), 'COREY': ('Core consumer prices, change over a year', '%', ONS),
    'GASCPI': ('Price of gas for homes, 2015 = 100', 'index', ONS), 'UNRATE': ('Unemployment rate', '%', ONS),
    'OPH': ('Output per hour worked', 'index', ONS), 'GDPREAL': ('Real GDP, a quarter', '£ million', ONS), 'EMPRATE': ('Share of people aged 16 to 64 in work', '%', ONS),
    'PAYREG': ('Regular pay, change over a year', '%', ONS), 'BUSINV': ('Business investment, a quarter, after inflation', '£ billion', ONS),
    'RPIY': ('Retail prices (RPI), change over a year', '%', ONS), 'DEBTPCT': ('Public sector debt, share of GDP', '%', ONS),
    'M4Y': ('Money in the economy (M4), change over a year', '%', BOE),
    'STERLING': ('The pound against a basket of currencies', 'index', BOE), 'GDSPCT': ('Balance of trade in goods, share of GDP', '%', ONS), 'SVSPCT': ('Balance of trade in services, share of GDP', '%', ONS),
    'CAPCT': ('Current account balance, share of GDP', '%', ONS), 'GDSX': ('Goods exports, a quarter', '£ billion', ONS), 'GDSM': ('Goods imports, a quarter', '£ billion', ONS),
    'GASWHOLE': ('Wholesale gas, system average price', 'p/kWh', 'National Gas via Office for National Statistics'),
}
BANK = {  # name in uk_banking.json: (title, units, divide by)
    'RSIGHT': ('Interest on easy-access savings', '%', 1), 'RTIMENEW': ('Interest on new fixed-term savings', '%', 1), 'RMORT': ('Average rate on all mortgages', '%', 1),
    'RMORTNEW': ('Interest on new mortgages', '%', 1),
    'DHSIGHT': ('Household savings in easy-access accounts', '£ billion', 1000), 'DHTIME': ('Household savings in fixed-term accounts', '£ billion', 1000), 'DHFREE': ('Household money in accounts that pay nothing', '£ billion', 1000),
}
DAILY = ('SPOT30', 'SPOT10', 'GBPUSD')
WINDOW = ('2022-08-01', '2022-12-31')
GAS = {
    'GAS': 'UK gas output', 'GASIN': 'UK gas imports', 'GASOUT': 'UK gas exports', 'LNG': 'Liquefied gas unloaded in the UK', 'NORPIPE': 'Gas from Norway by pipe',
    'OUTBE': 'Gas sent to Belgium', 'OUTNL': 'Gas sent to the Netherlands', 'OUTIE': 'Gas sent to Ireland',
}
SENDERS = {'USA': ('LNGUS', 'the United States'), 'Qatar': ('LNGQA', 'Qatar'), 'Russia': ('LNGRU', 'Russia')}


def years(pts):
    """[[date, v]] by month -> yearly sums of the years with all twelve months, dated 1 January."""
    by = {}
    for d, v in pts:
        if v is not None:
            by.setdefault(d[:4], []).append(v)
    return [[f'{y}-01-01', round(sum(vs), 4)] for y, vs in sorted(by.items()) if len(vs) == 12]


def full_years(pts):
    """[[date, v]] by month -> sums of the financial years (April to March) with all twelve months, dated 1 October"""
    by = {}
    for d, v in pts:
        if v is not None:
            by.setdefault(int(d[:4]) - (int(d[5:7]) < 4), []).append(v)
    return [[f'{y}-10-01', round(sum(v), 4)] for y, v in sorted(by.items()) if len(v) == 12]


def old_path(oph):
    """Where output per hour would be if it had kept growing as it did from 2000 to 2007: the yearly rate between those two years' averages, carried on from mid-2007"""
    mean = lambda y: sum(v for d, v in oph if d[:4] == str(y)) / 4  # noqa: E731
    a, b = mean(2000), mean(2007)
    g, at = (b / a) ** (1 / 7), lambda d: int(d[:4]) + (int(d[5:7]) - 1) / 12 + 0.125
    return g, [[d, round(b * g ** (at(d) - 2007.5), 3)] for d, _ in oph if d >= '2000']


def build(offline=False):
    uk, og = C.read_json('uk.json'), C.read_json('uk_oilgas.json')
    series, meta = {}, {}

    def add(sid, pts, title, unit, src):
        if not pts:
            raise ValueError(f'{sid}: no data')
        series[sid], meta[sid] = pts, {'t': title, 'u': unit, 's': src}

    for sid, (title, unit, src) in FROM_UK.items():
        add(sid, monthly({dt.date.fromisoformat(d): v for d, v in uk['series'][sid]}), title, unit, src)
    for sid in ('GDSX', 'GDSM', 'BUSINV'):  # millions to billions
        series[sid] = [[d, round(v / 1000, 4)] for d, v in series[sid]]
    for sid in DAILY:
        title, unit, src = FROM_UK[sid]
        add(f'{sid}_D', [[d, v] for d, v in uk['series'][sid] if WINDOW[0] <= d <= WINDOW[1] and v is not None], f'{title}, day by day in late 2022', unit, src)
    g, path = old_path(series['OPH'])
    add('OPHPATH', path, 'Output per hour, had it kept its 2000 to 2007 pace (calculated)', 'index', ONS)
    line = dict(map(tuple, path))
    add('OPHGAP', [[d, round((v / line[d] - 1) * 100, 2)] for d, v in series['OPH'] if d in line], 'Output per hour against its 2000 to 2007 path (calculated)', '%', ONS)
    price = dict(map(tuple, series['CPIY']))
    add('REALPAY', [[d, round(v - price[d], 2)] for d, v in series['PAYREG'] if d in price], 'Regular pay less consumer prices, change over a year (calculated)', '%', ONS)
    interest = [[d, round(v / 1000, 4)] for d, v in uk['series']['DEBTINT'] if v is not None]
    add('INTEREST', interest, 'Interest on government debt, a month', '£ billion', ONS)
    add('INTERESTY', full_years(interest), 'Interest on government debt, by financial year', '£ billion', ONS)
    take = dict(map(tuple, full_years([[d, v / 1000] for d, v in uk['series']['RECEIPTS'] if v is not None])))
    add('INTSHARE', [[d, round(v / take[d] * 100, 2)] for d, v in series['INTERESTY'] if d in take], 'Interest, share of everything the government collects (calculated)', '%', ONS)
    pub = C.read_json('uk_public.json')['spend']
    for sid, row, title in (('SPDEF', 'Defence', 'Defence'), ('SPEDU', 'Education', 'Education')):
        add(sid, [[f'{y[:4]}-10-01', v] for y, v in zip(pub['years'], pub['rows'][row]) if v is not None], f'{title}: public spending by financial year', '£ billion', 'HM Treasury')
    bank = C.read_json('uk_banking.json')['series']
    for sid, (title, unit, k) in BANK.items():
        add(sid, [[d, round(v / k, 4)] for d, v in bank[sid] if v is not None], title, unit, BOE)
    # what easy-access savers would have earned in a year at Bank Rate, less what they were paid: the balance times the gap between the two rates
    rate, base = dict(map(tuple, series['RSIGHT'])), dict(map(tuple, series['BANKRATE']))
    add('SAVERSGAP', [[d, round(v * (base[d] - rate[d]) / 100, 3)] for d, v in series['DHSIGHT'] if d in base and d in rate], 'Bank Rate less the rate paid, on all easy-access savings (calculated)', '£ billion a year', BOE)
    add('RATEGAP', [[d, round(base[d] - v, 3)] for d, v in series['RSIGHT'] if d in base], 'Bank Rate less the rate on easy-access savings (calculated)', '%', BOE)
    for sid, new in (('GDSPCT', 'GOODSY'), ('SVSPCT', 'SERVY'), ('CAPCT', 'CURRY')):  # one quarter is noisy: the average of the four quarters of each full year
        by = {}
        for d, v in series[sid]:
            by.setdefault(d[:4], []).append(v)
        add(new, [[f'{y}-01-01', round(sum(v) / 4, 3)] for y, v in sorted(by.items()) if len(v) == 4], f'{FROM_UK[sid][0]}, average of the year (calculated)', '%', ONS)
    for sid, new in (('GBPUSD', 'GBP16_D'), ('STERLING', 'STER16_D')):  # the weeks around the referendum of June 2016
        title, unit, src = FROM_UK[sid]
        add(new, [[d, v] for d, v in uk['series'][sid] if '2016-05-01' <= d <= '2016-10-31' and v is not None], f'{title}, day by day in 2016', unit, src)
    for sid, new, title in (('RESERVES', 'RESERVES', 'Money that banks keep at the Bank of England'), ('STREPO', 'STREPO', 'Lent to banks for a week (short-term repo)'), ('ILTR', 'ILTR', 'Lent to banks for six months (indexed long-term repo)'),
                            ('APFGILTS', 'APF', 'Government bonds held by the Bank of England'), ('TFSME', 'TFSME', 'Pandemic loans to banks (TFSME)')):
        add(new, [[d, round(v / 1000, 3)] for d, v in monthly({dt.date.fromisoformat(d): v for d, v in uk['series'][sid] if v is not None})], title, '£ billion', BOE)
    add('RES07_D', [[d, round(v / 1000, 3)] for d, v in uk['series']['RESERVES'] if '2007-07-11' <= d <= '2008-12-31' and v is not None], 'Money that banks keep at the Bank of England, week by week in 2007 and 2008', '£ billion', BOE)
    six = dict(map(tuple, series['ILTR']))
    add('BANKLOANS', [[d, round(v + six[d], 3)] for d, v in series['STREPO'] if d in six], 'Lent to banks in the regular weekly auctions, both kinds (added up)', '£ billion', BOE)
    # average house prices by nation and region, in thousands of pounds, and London's in the money of the newest month
    homes, cpi = uk['hpi']['price'], dict(map(tuple, uk['series']['CPI']))
    for c, name in (('UK', 'the UK'), ('LON', 'London'), ('NE', 'the North East'), ('NW', 'the North West'), ('NI', 'Northern Ireland')):
        add(f'HP_{c}', [[d, round(v / 1000, 3)] for d, v in homes[c]], f'Average house price, {name}', '£ thousand', 'HM Land Registry')
    newest = max(d for d, _ in homes['LON'] if d in cpi)
    for c, name in (('LON', 'London'), ('UK', 'the UK')):
        add(f'HPREAL_{c}', [[d, round(v / 1000 * cpi[newest] / cpi[d], 3)] for d, v in homes[c] if d in cpi], f'Average house price after inflation, {name} (calculated, in the money of the newest month)', '£ thousand', f'HM Land Registry; {ONS}')
    north = dict(map(tuple, homes['NE']))
    add('HPRATIO', [[d, round(v / north[d], 3)] for d, v in homes['LON'] if d in north], 'Average price in London over the average price in the North East (calculated)', 'times', 'HM Land Registry')
    moves = C.read_json('uk_regions.json')['flows']['LON']['internal_net']
    add('LONLEFT', [[f'{y}-06-01', round(-v / 1000, 2)] for y, v in sorted(moves.items()) if v is not None], 'People who left London for the rest of the UK, less those who came, year to June', 'thousand', ONS)
    # people: long-term moves over twelve months, and births and deaths in years to June, in thousands
    for k, sid, title in (('in', 'MIGIN', 'People who came to live in the UK, year to that month'), ('out', 'MIGOUT', 'People who left the UK to live elsewhere, year to that month'), ('net', 'MIGNET', 'Net migration, year to that month')):
        add(sid, [[d, round(v / 1000, 2)] for d, v in uk['migration'][k]], title, 'thousand', ONS)
    everyone = C.read_json('uk_regions.json')['flows']['UK']
    for k, sid, title in (('births', 'BIRTHSUK', 'Births in the UK, year to June'), ('deaths', 'DEATHSUK', 'Deaths in the UK, year to June'), ('international_net', 'MIGNETY', 'Net migration, year to June'), ('population', 'POPUK', 'Population of the UK, middle of the year')):
        add(sid, [[f'{y}-06-01', round(v / 1000, 2)] for y, v in sorted(everyone[k].items()) if v is not None], title, 'thousand', ONS)
    add('NATURAL', [[f'{y}-06-01', round((v - everyone['deaths'][y]) / 1000, 2)] for y, v in sorted(everyone['births'].items()) if everyone['deaths'].get(y) is not None], 'Births less deaths in the UK, year to June (calculated)', 'thousand', ONS)
    # share prices: monthly averages, London's in the money of the newest month, and three indices on one scale
    shares = {sid: monthly({dt.date.fromisoformat(d): v for d, v in uk['series'][sid] if v is not None}) for sid in ('FTSE100', 'FTSE250')}
    now = [d for d, _ in shares['FTSE100'] if d in cpi][-1]
    add('FTSE100', shares['FTSE100'], 'FTSE 100, monthly average', 'index', 'FTSE Russell, via Yahoo Finance')
    add('FTSEREAL', [[d, round(v * cpi[now] / cpi[d], 1)] for d, v in shares['FTSE100'] if d in cpi], 'FTSE 100 after inflation, without dividends (calculated, in the money of the newest month)', 'index', f'FTSE Russell, via Yahoo Finance; {ONS}')
    america = [p for p in C.read_json('history.json')['series']['SPX'] if p[0] >= '2000-01']
    for sid, pts, name, src in (('IDX100', shares['FTSE100'], 'FTSE 100', 'FTSE Russell, via Yahoo Finance'), ('IDX250', shares['FTSE250'], 'FTSE 250, the middling companies', 'FTSE Russell, via Yahoo Finance'), ('IDXSPX', america, 'S&P 500, in dollars', 'S&P Dow Jones Indices, via Yahoo Finance')):
        add(sid, [[d, round(v / pts[0][1] * 100, 2)] for d, v in pts], f'{name}, January 2000 = 100 (calculated)', 'index', src)
    since = '2021-09-01'  # the FTSE 250's last peak before interest rates rose
    for sid, k, name in (('BIG21', 'FTSE100', 'FTSE 100'), ('MID21', 'FTSE250', 'FTSE 250')):
        at = dict(map(tuple, shares[k]))[since]
        add(sid, [[d, round(v / at * 100, 2)] for d, v in shares[k] if d >= '2019'], f'{name}, September 2021 = 100 (calculated)', 'index', 'FTSE Russell, via Yahoo Finance')
    # the parts of inflation, and where prices would be had they kept to the 2% target since July 2021
    for sid, new, title in (('FOODY', 'FOODP', 'Food and soft drink prices, change over a year'), ('ENERGYY', 'ENERGYP', 'Household energy prices, change over a year'), ('SERVY', 'SERVP', 'Prices of services, change over a year')):
        add(new, [[d, v] for d, v in uk['series'][sid] if v is not None], title, '%', ONS)
    base, start = '2021-07-01', dt.date(2021, 7, 1)
    add('CPILEVEL', [[d, round(v / cpi[base] * 100, 2)] for d, v in uk['series']['CPI'] if v is not None], 'Consumer prices, July 2021 = 100 (calculated)', 'index', ONS)
    add('CPIPATH', [[d, round(100 * 1.02 ** (((int(d[:4]) - start.year) * 12 + int(d[5:7]) - start.month) / 12), 2)] for d, _ in uk['series']['CPI'] if d >= base], 'Prices had they risen by 2% a year since July 2021 (calculated)', 'index', ONS)
    # what the official forecasts said the government would borrow, against what it did borrow; a year is drawn at its middle
    OBR = 'Office for Budget Responsibility; HM Treasury'
    public = C.read_json('uk_public.json')
    borrowed, said = public['actual']['psnb'], public['forecasts']['psnb']
    line = lambda by: [[f'{y[:4]}-10-01', round(v, 2)] for y, v in sorted(by.items())]
    add('BORROWED', line(borrowed), 'What the government borrowed, by financial year', '£ billion', ONS)
    for when, sid in (('2010-06-01', 'FC2010'), ('2015-03-01', 'FC2015'), ('2022-03-01', 'FC2022'), ('2026-10-01', 'FC2026')):
        made = int(when[:4]) - (int(when[5:7]) < 4)  # the years before that were already known
        add(sid, line({y: v for y, v in said[when].items() if int(y[:4]) >= made}), f'Borrowing as forecast in {dt.date.fromisoformat(when):%B %Y}', '£ billion', OBR)
    for ahead, sid in ((1, 'MISS1'), (4, 'MISS4')):  # actual less forecast, for the financial year that many years after the one the forecast was made in
        miss = {}
        for when, by in said.items():
            y = int(when[:4]) - (int(when[5:7]) < 4) + ahead
            fy = f'{y}-{(y + 1) % 100:02d}'
            if fy in by and fy in borrowed:
                miss.setdefault(fy, []).append(borrowed[fy] - by[fy])
        add(sid, line({y: sum(v) / len(v) for y, v in miss.items()}), f"Borrowing above what was forecast {'a year' if ahead == 1 else 'four years'} before (calculated)", '£ billion', f'{ONS}; {OBR}')
    # home loans: how much is owed, what the interest comes to in a year, and what the banks gave up as lost
    owed, rate = dict(map(tuple, bank['LMORT'])), dict(map(tuple, bank['RMORT']))
    add('MORTOWED', [[d, round(v / 1000, 2)] for d, v in sorted(owed.items())], 'Home loans owed', '£ billion', BOE)
    add('MORTBILL', [[d, round(v * rate[d] / 100000, 2)] for d, v in sorted(owed.items()) if d in rate], 'Interest on all home loans at the average rate of the month (calculated)', '£ billion a year', BOE)
    for sid, new, title in (('WMORT', 'LOSTHOME', 'home loans'), ('WCARD', 'LOSTCARD', 'credit cards'), ('WOTHER', 'LOSTOTHER', 'other loans to people')):
        by = {}
        for d, v in bank[sid]:
            by.setdefault(d[:4], []).append(v)
        add(new, [[f'{y}-07-01', round(sum(v))] for y, v in sorted(by.items()) if len(v) == 4], f'Loans written off by banks in the year, {title} (added up)', '£ million', BOE)
    # sixty years of oil: what the UK pumped, bought and sold, in millions of tonnes, and what it sold less what it bought
    DUKES = 'Department for Energy Security and Net Zero, Digest of UK Energy Statistics'
    oil = C.read_json('uk_oilgas.json')['series']
    for k, sid, title in (('CRUDEY', 'OILPUMPED', 'Crude oil produced in the UK'), ('CRUDEINY', 'OILBOUGHT', 'Crude oil imported by the UK'), ('CRUDEOUTY', 'OILSOLD', 'Crude oil exported by the UK')):
        add(sid, [[d, round(v / 1000, 3)] for d, v in oil[k]], f'{title}, by year', 'million tonnes', DUKES)
    came = dict(map(tuple, series['OILBOUGHT']))
    add('OILNET', [[d, round(v - came[d], 3)] for d, v in series['OILSOLD'] if d in came], 'Crude oil exports less imports, by year (calculated)', 'million tonnes', DUKES)
    # what each part of the UK pays in against what is spent there: the balance, and the two sides of it per person
    parts = C.read_json('uk_regions.json')
    for c in ('UK', 'LON', 'SE', 'NE', 'NW', 'EM', 'WAL', 'SCO', 'NI'):
        money, heads = parts['finance'][c], parts['people'][c]['pops']
        name = parts['names'][c]
        add(f'PAYS_{c}', [[f'{int(y) - 1}-10-01', round(-v / 1000, 3)] for y, v in sorted(money['nfb'].items())], f'Tax raised less money spent, {name}', '£ billion', ONS)
        for k, sid, what in (('receipts', 'TAXHEAD', 'Tax and other income raised'), ('spend', 'SPENDHEAD', 'Public spending')):
            add(f'{sid}_{c}', [[f'{int(y) - 1}-10-01', round(v * 1000 / heads[y], 3)] for y, v in sorted(money[k].items()) if y in heads], f'{what} per person, {name} (calculated)', '£ thousand', ONS)
    # what the UK sells abroad, by calendar year: full years only
    def full(pts, k=1000):
        by = {}
        for d, v in pts:
            by.setdefault(d[:4], []).append(v)
        return [[f'{y}-07-01', round(sum(v) / k, 3)] for y, v in sorted(by.items()) if len(v) == 4]
    for k, sid, title in (('SVSX', 'SOLDSERV', 'Services sold abroad'), ('GDSX', 'SOLDGOODS', 'Goods sold abroad'), ('SVSM', 'BOUGHTSERV', 'Services bought from abroad')):
        add(sid, full(uk['series'][k]), f'{title}, by year', '£ billion', ONS)
    kinds = {s['name']: s['x'] for s in uk['services']}
    for name, sid in (('Business services', 'SOLDBIZ'), ('Financial services', 'SOLDFIN'), ('Travel', 'SOLDTRIPS'), ('Telecoms, computing and information', 'SOLDTECH')):
        add(sid, full(kinds[name]), f'{name} sold abroad, by year', '£ billion', ONS)
    goods = dict(map(tuple, series['SOLDGOODS']))
    paid = dict(map(tuple, series['BOUGHTSERV']))
    add('SERVLEFT', [[d, round(v - paid[d], 3)] for d, v in series['SOLDSERV'] if d in paid], 'Services sold abroad less those bought, by year (calculated)', '£ billion', ONS)
    add('SERVSHARE', [[d, round(v / (v + goods[d]) * 100, 2)] for d, v in series['SOLDSERV'] if d in goods], 'Services, share of all exports (calculated)', '%', ONS)
    # life expectancy is published as three-year averages ('2001 to 2003'), dated here at the middle of the middle year
    lives = {c: C.read_json('uk_regions.json')['life'][c] for c in ('NE', 'LON', 'SE', 'SCO')}
    for c, name in (('NE', 'the North East'), ('LON', 'London'), ('SE', 'the South East'), ('SCO', 'Scotland')):
        for k, who in (('m', 'men'), ('f', 'women')):
            add(f'LIFE{k.upper()}_{c}', [[f'{int(y[:4]) + 1}-07-01', v] for y, v in sorted(lives[c][k].items())], f'Life expectancy at birth, {who} in {name}, three-year average', 'years', ONS)
    add('LIFEGAP', [[d, round(v - dict(map(tuple, series['LIFEM_NE']))[d], 2)] for d, v in series['LIFEM_LON']], 'Life expectancy at birth, men: London less the North East (calculated)', 'years', ONS)
    for sid, title in GAS.items():
        pts = [[d, round(v / 1000, 4)] for d, v in og['series'][sid] if v is not None]
        add(sid, pts, title, 'TWh a month', DES)
        add(f'{sid}_Y', years(pts), f'{title}, by year', 'TWh a year', DES)
    months = [d for d, _ in og['series']['LNG']]
    for who, (sid, name) in SENDERS.items():  # a month in which a country sent nothing is not in the file: it counts as nought
        got = og['lng'][who]
        add(f'{sid}_Y', years([[d, got.get(d, 0) / 1000] for d in months]), f'Liquefied gas from {name}, by year', 'TWh a year', DES)
    # fifty years of energy, by fuel and year, in terawatt-hours
    fuel = C.read_json('uk_energy.json')['series']
    for k, sid, title in (('COAL', 'COALUSED', 'Coal used in the UK'), ('GAS', 'GASUSED', 'Gas used in the UK'), ('ALL', 'ENERGYALL', 'All energy used in the UK'), ('NUC', 'NUCUSED', 'Nuclear power'), ('WIND', 'WINDUSED', 'Wind, sun and water power'), ('BIO', 'BIOUSED', 'Energy from wood, waste and plants')):
        add(sid, [[d, v] for d, v in fuel[k] if v is not None], f'{title}, by year', 'TWh a year', DES)
    add('ENERGYRATIO', [[d, v] for d, v in fuel['RATIO'] if v is not None], 'Energy used for each £1 million of GDP after inflation', 'tonnes of oil equivalent', DES)
    every = dict(map(tuple, fuel['ALL']))
    add('COALSHARE', [[d, round(v / every[d] * 100, 2)] for d, v in fuel['COAL'] if every.get(d)], 'Coal, share of all energy used in the UK (calculated)', '%', DES)
    C.write_json('uk_history.json', {'series': series, 'meta': meta, 'stats': {'MISSED': round((path[-1][1] / series['OPH'][-1][1] - 1) * 100, 2), 'OLDPACE': round((g - 1) * 100, 3), 'NEWPACE': round(((lambda y: sum(v for d, v in series['OPH'] if d[:4] == y) / 4)('2025') / (sum(v for d, v in series['OPH'] if d[:4] == '2007') / 4)) ** (1 / 18) * 100 - 100, 3)}})
    C.log('UK', 'uk_history.json', 'ok', f'{len(series)} series')


if __name__ == '__main__':
    build()
