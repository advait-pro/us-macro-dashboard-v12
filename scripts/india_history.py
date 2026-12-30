"""India case studies: the series that the India stories quote and draw, in one small file.
Writes site/data/in_history.json from in.json, in_banks.json, in_profit.json and in_gov.json, so nothing is downloaded here. Run after india_site.py (scripts/fetch_data.py does).

Values by day become monthly averages, as in history.py. Money in rupees is in trillions (one trillion is one lakh crore); money in dollars is in
billions. Rates that the Reserve Bank sets are listed on the days they changed."""
import json
import os
import datetime as dt

import common as C
from history import monthly

MOSPI, RBI, TRADE = 'Ministry of Statistics and Programme Implementation', 'Reserve Bank of India', 'Ministry of Commerce and Industry via Reserve Bank of India'
SERIES = {  # name in in.json: (title, units, source, divide by)
    'USDM': ('Rupees to the dollar', '₹', RBI, 1),
    'FXRES': ('Foreign exchange reserves', '$ billion', RBI, 1), 'RBIUSD': ('Dollars bought (or sold) by the Reserve Bank, a month', '$ billion', RBI, 1),
    'NRI': ('Deposits of Indians abroad in Indian banks', '$ billion', RBI, 1),
    'BOPCAN': ('Current account balance, a quarter', '$ billion', RBI, 1),
    'GX': ('Goods exports, a month', '$ billion', TRADE, 1), 'GM': ('Goods imports, a month', '$ billion', TRADE, 1), 'OILM': ('Oil imports, a month', '$ billion', TRADE, 1),
    'CALLM': ('Overnight rate between banks', '%', 'OECD', 1), 'RATE3M': ('Three-month rate', '%', 'OECD', 1), 'Y10M': ('10-year government bond yield', '%', 'OECD', 1),
    'REPO': ('Repo rate, on the days it changed', '%', RBI, 1), 'MSF': ('Emergency lending rate (MSF), on the days it changed', '%', RBI, 1),
    'CONSY': ('Household spending after inflation, change over a year', '%', MOSPI, 1), 'FOODY': ('Food prices, change over a year', '%', MOSPI, 1), 'UPIN': ('UPI payments, a month', 'billion', RBI, 1),
    'CPIY': ('Consumer prices, change over a year', '%', MOSPI, 1), 'GDPY': ('Real GDP, change over a year', '%', MOSPI, 1),
    'GDPR': ('Real GDP, a quarter', '₹ trillion', MOSPI, 1000),
    'IIPY': ('Industrial output, change over a year', '%', MOSPI, 1), 'IIPBIKEY': ('Output of two-wheelers, trains, ships and aircraft, change over a year', '%', MOSPI, 1),
    'CURRENCY': ('Cash in circulation, end of March', '₹ trillion', RBI, 1000), 'CASHGDP': ('Cash in circulation, share of GDP (calculated)', '%', f'{RBI}; {MOSPI}', 1),
    'BKDEPY': ('Bank deposits, end of March', '₹ trillion', RBI, 1000), 'BKLOANY': ('Bank loans, end of March', '₹ trillion', RBI, 1000),
    'UPIV': ('UPI payments, a month', '₹ trillion', RBI, 1000), 'CARDSV': ('Credit card payments, a month', '₹ trillion', RBI, 1000),
}


def build(offline=False):
    S = C.read_json('in.json')['series']
    series, meta = {}, {}
    for sid, (title, unit, src, k) in SERIES.items():
        pts = {dt.date.fromisoformat(d[:10]): v / k for d, v in S[sid] if v is not None}
        if sid.startswith('IIP'):  # growth over 60% in the spring of 2021 only says that factories were shut a year before (the site's charts leave it out too)
            pts = {d: v for d, v in pts.items() if not (dt.date(2021, 3, 1) <= d <= dt.date(2021, 7, 1) and abs(v) > 60)}
        # a rate that changes only now and then is not averaged: it holds from one change to the next
        series[sid] = [[d.isoformat(), v] for d, v in sorted(pts.items())] if sid in ('REPO', 'MSF') else monthly(pts)
        if not series[sid]:
            raise ValueError(f'{sid}: no data')
        meta[sid] = {'t': title, 'u': unit, 's': src}
    UN = 'United Nations World Population Prospects, via the World Bank'
    for sid, title, unit, k in (('TFR', 'Children per woman', 'children', 1), ('POP', 'Population', 'billion', 1e9), ('YOUNG', 'Aged under 15, share of the population', '%', 1), ('OLD', 'Aged 65 and over, share of the population', '%', 1), ('LIFE', 'Life expectancy at birth', 'years', 1)):
        series[sid], meta[sid] = [[d, round(v / k, 5)] for d, v in S[sid] if v is not None], {'t': title, 'u': unit, 's': UN}
    people = dict(map(tuple, series['POP']))
    series['BABIES'], meta['BABIES'] = [[d, round(v * people[d], 3)] for d, v in S['BIRTH'] if d in people], {'t': 'Babies born in the year (calculated from the birth rate)', 'u': 'million', 's': UN}
    states = C.read_json('in_states.json')
    for c in ('BR', 'UP', 'KL', 'TN', 'WB'):  # the government's own yearly sample of births, by state
        series[f'TFR_{c}'] = [[f'{y}-07-01', v] for y, v in sorted(states['t']['fertility'][c].items()) if v is not None]
        meta[f'TFR_{c}'] = {'t': f"Children per woman, {states['names'][c]}", 'u': 'children', 's': 'Sample Registration System, via the Reserve Bank of India'}
    # crude oil by seller and fuel by buyer, calendar years, from the site's own oil and gas file; a barrel is a tonne over 7.33
    oil = C.read_json('in_oilgas.json')['who']
    CEPII, EU = 'CEPII, BACI', set('AUT BEL BGR HRV CYP CZE DNK EST FIN FRA DEU GRC HUN IRL ITA LVA LTU LUX MLT NLD POL PRT ROU SVK SVN ESP SWE GBR'.split())
    out = {k: [] for k in ('RUSOIL', 'RUSSHARE', 'IRQOIL', 'SAUOIL', 'USAOIL', 'RUSPRICE', 'RESTPRICE', 'RUSSAVED')}
    for y, w in sorted(oil['crude'].items()):
        d, by, tot = f'{y}-07-01', {c: (t, usd) for c, t, usd in w['by']}, w['total']
        rt, ru = by.get('RUS', (0, 0))
        out['RUSOIL'].append([d, rt]); out['RUSSHARE'].append([d, round(rt / tot * 100, 2)])
        for c in ('IRQ', 'SAU', 'USA'):
            out[f'{c}OIL'].append([d, by.get(c, (0, 0))[0]])
        t, usd = sum(v[0] for c, v in by.items() if c != 'RUS'), sum(v[1] for c, v in by.items() if c != 'RUS')
        rest = usd * 1000 / (t * 7.33)
        out['RESTPRICE'].append([d, round(rest, 2)])
        if rt > 20:  # a few cargoes do not make a price
            mine = ru * 1000 / (rt * 7.33)
            out['RUSPRICE'].append([d, round(mine, 2)]); out['RUSSAVED'].append([d, round((rest - mine) * rt * 7.33 / 1000, 2)])
    NAMES = {'RUSOIL': ('Crude oil bought from Russia', 'million tonnes'), 'RUSSHARE': ('Russia, share of crude oil imports (calculated)', '%'), 'IRQOIL': ('Crude oil bought from Iraq', 'million tonnes'), 'SAUOIL': ('Crude oil bought from Saudi Arabia', 'million tonnes'),
             'USAOIL': ('Crude oil bought from the United States', 'million tonnes'), 'RUSPRICE': ('Average price of a barrel from Russia (calculated)', '$'), 'RESTPRICE': ('Average price of a barrel from everyone else (calculated)', '$'), 'RUSSAVED': ('What the lower Russian price was worth in the year (calculated)', '$ billion')}
    for sid, pts in out.items():
        series[sid], meta[sid] = pts, {'t': NAMES[sid][0], 'u': NAMES[sid][1], 's': CEPII}
    series['EUFUEL'] = [[f'{y}-07-01', round(sum(t for c, t, _ in w['by'] if c in EU), 3)] for y, w in sorted(oil['fuelout'].items())]
    meta['EUFUEL'] = {'t': 'Fuel sold to the European Union and Britain', 'u': 'million tonnes', 's': CEPII}
    series['CRUDEPX'], meta['CRUDEPX'] = [[d, round(v, 2)] for d, v in C.read_json('in_gov.json')['series']['CRUDEPX']], {'t': 'Average price paid for a barrel of imported crude (calculated)', 'u': '$', 's': 'Ministry of Petroleum and Natural Gas'}
    # income and wages by state; both in the money of the time unless the name says otherwise
    HB = "Reserve Bank of India, Handbook of Statistics on Indian States"
    T = states['t']
    for c in ('BR', 'UP', 'KA', 'KL', 'TN'):
        name = states['names'][c]
        series[f'INC_{c}'] = [[f'{y[:4]}-10-01', round(v / 1000, 3)] for y, v in sorted(T['percapitareal'][c].items()) if v is not None]
        meta[f'INC_{c}'] = {'t': f'Output per person in {name}, in 2011-12 prices', 'u': '₹ thousand', 's': HB}
        series[f'POP_{c}'] = [[f'{y[:4]}-10-01', round(v, 3)] for y, v in sorted(T['pop'][c].items()) if v is not None]
        meta[f'POP_{c}'] = {'t': f'Population of {name}', 'u': 'million', 's': HB}
    for c in ('IN', 'BR', 'UP', 'KL', 'TN', 'MP'):
        for k, sid, job in (('wageconstr', 'WAGE', 'building worker'), ('wagefarm', 'FARMWAGE', 'farm worker')):
            series[f'{sid}_{c}'] = [[f'{y[:4]}-10-01', v] for y, v in sorted(T[k][c].items()) if v is not None]
            meta[f'{sid}_{c}'] = {'t': f"Daily wage of a male {job} in a village, {states['names'][c]}", 'u': '₹ a day', 's': HB}
    rich, poor = dict(map(tuple, series['INC_KA'])), dict(map(tuple, series['INC_BR']))
    series['INCGAP'], meta['INCGAP'] = [[d, round(v / poor[d], 3)] for d, v in sorted(rich.items()) if d in poor], {'t': 'Output per person in Karnataka over that in Bihar (calculated)', 'u': 'times', 's': HB}
    # what savers and lenders were paid once inflation is taken off
    prices = dict(map(tuple, series['CPIY']))
    for k, sid, name in (('RATE3M', 'REAL3M', 'Three-month rate'), ('Y10M', 'REAL10', '10-year government bond yield')):
        series[sid] = [[d, round(v - prices[d], 3)] for d, v in series[k] if d in prices]
        meta[sid] = {'t': f'{name} less consumer price inflation (calculated)', 'u': '%', 's': 'OECD; Ministry of Statistics and Programme Implementation'}
    series['DEPRATE'] = S['DEPRATE']
    meta['DEPRATE'] = {'t': 'Average interest on bank term deposits, end of the period', 'u': '%', 's': 'Reserve Bank of India'}
    # share prices, and the money that households put into funds and shares, in trillions of rupees
    NSE, RBIH = 'National Stock Exchange of India, via Yahoo Finance', 'Reserve Bank of India'
    for sid, title in (('NIFTY50', 'Nifty 50 share index'), ('VIX', 'India VIX, the price of insurance against big moves in shares')):
        days = [[d, v] for d, v in S[sid] if v is not None]
        series[sid], meta[sid] = monthly({dt.date.fromisoformat(d): v for d, v in days}), {'t': f'{title}, monthly average', 'u': 'index', 's': NSE}
        series[f'{sid}_D'], meta[f'{sid}_D'] = [p for p in days if '2020-01-01' <= p[0] <= '2020-12-31'], {'t': f'{title}, day by day in 2020', 'u': 'index', 's': NSE}
    series['AUM'], meta['AUM'] = [[d, round(v / 1000, 3)] for d, v in S['AUM']], {'t': 'Money managed by mutual funds, end of March', 'u': '₹ trillion', 's': RBIH}
    wealth = C.read_json('in_wealth.json')
    for k, name in (('funds', 'mutual funds'), ('equity', 'shares held directly')):
        series[f'HH{k.upper()}'] = [[d, round(v / 1000, 3)] for d, v in sorted(wealth['stock'][k].items())]
        meta[f'HH{k.upper()}'] = {'t': f"What households own in {name}", 'u': '₹ trillion', 's': RBIH}
        series[f'PUT{k.upper()}'] = [[f'{y[:4]}-10-01', round(v / 1000, 3)] for y, v in sorted(wealth['year'][k].items())]
        meta[f'PUT{k.upper()}'] = {'t': f"Net purchases by households of {name}, by financial year", 'u': '₹ trillion', 's': RBIH}
    # the crisis of 1991: the two parts of the reserves, and how many weeks of imports the foreign money would have paid for
    for sid, title in (('FXCUR', 'Foreign money held by the Reserve Bank'), ('FXGOLD', "The Reserve Bank's gold")):
        series[sid], meta[sid] = monthly({dt.date.fromisoformat(d): v for d, v in S[sid] if v is not None}), {'t': title, 'u': '$ billion', 's': 'Reserve Bank of India'}
    bought = [(d, v) for d, v in series['GM']]
    year = {bought[n][0]: sum(v for _, v in bought[max(0, n - 11):n + 1]) / len(bought[max(0, n - 11):n + 1]) for n in range(8, len(bought))}
    series['WEEKS'] = [[d, round(v / year[d] * 52 / 12, 2)] for d, v in series['FXCUR'] if d in year]
    meta['WEEKS'] = {'t': 'Foreign money in hand, weeks of goods imports at the pace of the past year (calculated)', 'u': 'weeks', 's': 'Reserve Bank of India; Ministry of Commerce'}
    growth = C.read_json('in_survey.json')['y']['GROWTH']
    series['GROWTHY'], meta['GROWTHY'] = [[f'{y[:4]}-10-01', round(v, 2)] for y, v in sorted(growth.items())], {'t': 'Real GDP, change over the financial year', 'u': '%', 's': 'Economic Survey 2025-26'}
    # crude oil: what India pumps, what it buys, and the share that it buys
    oil = C.read_json('in_oilgas.json')['series']
    home, abroad = dict(map(tuple, oil['CRUDEOUTY'])), dict(map(tuple, oil['CRUDEINY']))
    for sid, by, title in (('PUMPED', home, 'Crude oil produced in India'), ('BOUGHT', abroad, 'Crude oil imported')):
        series[sid], meta[sid] = [[d, v] for d, v in sorted(by.items())], {'t': f'{title}, by financial year', 'u': 'million tonnes', 's': 'Reserve Bank of India'}
    series['OILSHARE'] = [[d, round(v / (v + home[d]) * 100, 2)] for d, v in sorted(abroad.items()) if d in home]
    meta['OILSHARE'] = {'t': "Imports, share of India's crude oil (calculated)", 'u': '%', 's': 'Reserve Bank of India'}
    # work: the government's yearly survey (a year to June until 2021-22, then the calendar year) and its quarterly one for towns
    PLFS = 'Periodic Labour Force Survey, Ministry of Statistics and Programme Implementation'
    jobs = states['work']
    for c in ('IN', 'BR', 'HP', 'KL', 'DL', 'JH', 'OD'):
        series[f'WOMEN_{c}'] = [[d, v] for d, v in sorted(jobs['fpart'][c].items()) if v is not None]
        meta[f'WOMEN_{c}'] = {'t': f"Women aged 15 and over working or looking for work, {states['names'][c]}", 'u': '%', 's': PLFS}
    series['MEN_IN'], meta['MEN_IN'] = [[d, v] for d, v in sorted(jobs['mpart']['IN'].items())], {'t': 'Men aged 15 and over working or looking for work, India', 'u': '%', 's': PLFS}
    series['WOMENTOWN'], meta['WOMENTOWN'] = [[d, v] for d, v in S['PARTQF']], {'t': 'Women aged 15 and over working or looking for work, towns and cities, by the past week', 'u': '%', 's': PLFS}
    series['SALARY'], meta['SALARY'] = [[d, v] for d, v in sorted(jobs['wage']['IN'].items())], {'t': 'Average earnings of people with a regular job', 'u': '₹ a month', 's': PLFS}
    # the two kinds of pay in the prices of the newest survey year, each year set against the average price level of its own twelve months
    def level(d):
        y = int(d[:4])
        months = [f'{y}-{m:02d}-01' for m in range(7, 13)] + [f'{y + 1}-{m:02d}-01' for m in range(1, 7)] if d.endswith('12-31') else [f'{y}-{m:02d}-01' for m in range(1, 13)]
        got = [index[m] for m in months if m in index]
        return sum(got) / len(got)
    index = dict(map(tuple, S['CPI']))
    for k, sid, title in (('wage', 'SALARYR', 'Average monthly earnings of people with a regular job'), ('daily', 'CASUALR', 'Average daily pay of casual labourers')):
        paid = {d: v for d, v in sorted(jobs[k]['IN'].items()) if v is not None}
        now = level(max(paid))
        series[sid], meta[sid] = [[d, round(v * now / level(d), 1)] for d, v in paid.items()], {'t': f'{title}, after inflation (calculated, in the prices of the newest year)', 'u': '₹', 's': PLFS}
        first = series[sid][0][1]
        series[f'{sid}X'], meta[f'{sid}X'] = [[d, round(v / first * 100, 2)] for d, v in series[sid]], {'t': f'{title}, after inflation, 2017-18 = 100 (calculated)', 'u': 'index', 's': PLFS}
    # growth since 1950: the average of the ten years to each one, income per person, and farming's share
    long, SURVEY = C.read_json('in_survey.json')['y'], 'Ministry of Statistics and Programme Implementation, via the Economic Survey 2025-26'
    meta['GROWTHY']['s'] = SURVEY
    years = sorted(growth.items())
    series['GROWTH10'] = [[f'{years[n][0][:4]}-10-01', round(sum(v for _, v in years[n - 9:n + 1]) / 10, 3)] for n in range(9, len(years))]
    meta['GROWTH10'] = {'t': 'Real GDP growth, average of the ten years to that one (calculated)', 'u': '%', 's': SURVEY}
    for k, sid, title, unit, by in (('INCOME', 'INCOMEP', 'Income per person, in 2011-12 prices', '₹ thousand', 1000), ('MIXfarm', 'FARMSHARE', 'Farming, share of the economy', '%', 1), ('INVEST', 'INVESTY', 'Investment, share of GDP', '%', 1)):
        series[sid], meta[sid] = [[f'{y[:4]}-10-01', round(v / by, 3)] for y, v in sorted(long[k].items()) if v is not None], {'t': title, 'u': unit, 's': SURVEY}
    # what state governments raise for themselves, and what they get from the centre: receipts are day-to-day spending less the revenue deficit
    T, STATEBOOK = states['t'], 'Reserve Bank of India, Handbook of Statistics on Indian States'
    for c in ('BR', 'UP', 'TN', 'KA', 'KL', 'MH'):
        name, own, sent = states['names'][c], {}, {}
        for y, run in T['revexp'][c].items():
            if run is None or any(T[k][c].get(y) is None for k in ('revdeficit', 'owntax', 'nontax')):
                continue
            got, mine = run - T['revdeficit'][c][y], T['owntax'][c][y] + T['nontax'][c][y]
            own[y] = mine / got * 100
            if T['pop'][c].get(y):
                sent[y] = (got - mine) / T['pop'][c][y] / 100  # ₹ crore over millions of people, in thousands of rupees each
        series[f'OWN_{c}'], meta[f'OWN_{c}'] = [[f'{y[:4]}-10-01', round(v, 2)] for y, v in sorted(own.items())], {'t': f'Share of its income that the state government raises itself, {name} (calculated)', 'u': '%', 's': STATEBOOK}
        series[f'SENT_{c}'], meta[f'SENT_{c}'] = [[f'{y[:4]}-10-01', round(v, 3)] for y, v in sorted(sent.items())], {'t': f'Money from the central government per person, {name} (calculated)', 'u': '₹ thousand', 's': STATEBOOK}
    for c in ('BR', 'TN'):
        series[f'PERHEAD_{c}'], meta[f'PERHEAD_{c}'] = [[f'{y[:4]}-10-01', round(v / 1000, 3)] for y, v in sorted(T['percapita'][c].items()) if v is not None], {'t': f"Income per person, {states['names'][c]}, in the money of the time", 'u': '₹ thousand', 's': STATEBOOK}
    # borrowing against jewellery, and the gold price turned into rupees for the ten grams that Indian jewellers quote (before import duty and tax)
    for k, sid, title in (('LGOLD', 'GOLDLOAN', 'Bank loans against gold jewellery'), ('LCARD', 'CARDLOAN', 'Owed to banks on credit cards'), ('LPERS', 'PEOPLELOAN', 'All bank loans to people')):
        series[sid], meta[sid] = [[d, round(v / 1000, 4)] for d, v in S[k] if v is not None], {'t': title, 'u': '₹ trillion', 's': 'Reserve Bank of India'}
    ounce, rupee, held, days = C.read_json('markets.json')['series']['gold'], dict(map(tuple, S['USDINR'])), None, {}
    for d, v in ounce:
        held = rupee.get(d) or held
        if held and v:
            days[dt.date.fromisoformat(d)] = v * held / 31.1035 * 10 / 1000
    series['GOLDRS'], meta['GOLDRS'] = monthly(days), {'t': 'Gold, ten grams, before duty and tax (calculated from the dollar price)', 'u': '₹ thousand', 's': 'CME COMEX and exchange rates, via Yahoo Finance'}
    # the rate in force at the end of each month, for charts: the list of changes alone would be drawn as slopes between them
    months = [d for d, _ in series['CPIY'] if d >= '2014'] + [m for m in (series['GOLDRS'][-1][0],) if m > series['CPIY'][-1][0]]
    series['REPOMONTH'] = [[m, [v for d, v in series['REPO'] if d[:7] <= m[:7]][-1]] for m in months]
    meta['REPOMONTH'] = {'t': 'Repo rate at the end of the month', 'u': '%', 's': RBI}
    # phone payments are in billions a month and trillions of rupees, so the average is in thousands of rupees until multiplied out
    count = dict(map(tuple, series['UPIN']))
    series['UPIAVG'] = [[d, round(v / count[d] * 1000, 1)] for d, v in series['UPIV'] if count.get(d)]
    meta['UPIAVG'] = {'t': 'Average payment by UPI (calculated)', 'u': '₹', 's': RBI}
    series['DEBITV'] = [[d, round(v / 1000, 4)] for d, v in S['DEBITV'] if v is not None]
    meta['DEBITV'] = {'t': 'Paid with debit cards, a month', 'u': '₹ trillion', 's': RBI}
    # what buyers paid for share options, on both exchanges; read by india_options.py
    path = os.path.join(C.ARCH, 'in', 'options.json')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            series['OPTPAID'] = [[f'{m}-01', round(sum(v) / 1e5, 3)] for m, v in json.load(f)['months'].items()]
        meta['OPTPAID'] = {'t': 'Premium turnover of share options, a month, both exchanges (added up)', 'u': '₹ trillion', 's': 'Securities and Exchange Board of India'}
    npa, roa = C.read_json('in_banks.json')['npa'], C.read_json('in_profit.json')['returns']['roa']
    for sid, o, title in (('NPA', npa['all'], 'Bad loans, share of all bank loans'), ('NPAPUB', npa['public'], 'Bad loans, share of loans, government-owned banks'), ('NPAPRIV', npa['private'], 'Bad loans, share of loans, private banks'),
                          ('ROA', roa['all'], 'Bank profit, share of assets'), ('ROAPUB', roa['public'], 'Bank profit, share of assets, government-owned banks'), ('ROAPRIV', roa['private'], 'Bank profit, share of assets, private banks')):
        series[sid], meta[sid] = [[d, v] for d, v in sorted(o.items())], {'t': title, 'u': '%', 's': RBI}
    gov, stats = C.read_json('in_gov.json')['series'], {}
    for sid, k in (('OFF5', 'PSBOFF'), ('BACK5', 'PSBBACK')):  # five financial years, April 2020 to March 2025, in trillions
        got = [v for d, v in gov[k] if '2020' <= d[:4] <= '2024']
        if len(got) == 5:
            stats[sid] = round(sum(got) / 1000, 4)
    # days of work paid for by the rural jobs scheme, by financial year. Telangana has no figures for the first two years, so it is left out of every year
    days = C.read_json('in_work.json')['states']['days']
    ys = sorted(y for y in days['UP'] if all(y in o for k, o in days.items() if k in ('UP', 'BR', 'RJ', 'TN', 'WB')))
    series['JOBDAYS'] = [[f'{y[:4]}-10-01', round(sum(o.get(y) or 0 for k, o in days.items() if k != 'TG') / 1000, 4)] for y in ys]
    meta['JOBDAYS'] = {'t': 'Days of work under the rural jobs scheme, without Telangana (added up)', 'u': 'billion a year', 's': 'Ministry of Rural Development'}
    # the central government's money by financial year, in trillions of rupees. The monthly accounts, added up, where all twelve months are in; the Reserve Bank's Handbook before that
    pub, old = C.read_json('in_public.json'), C.read_json('in_public.json')['hist']
    MOF, year = 'Ministry of Finance (Controller General of Accounts); Reserve Bank of India', lambda d: int(d[:4]) - (int(d[5:7]) < 4)
    first = None
    for sid, k, h, title in (('CAPEX', 'FCAP', 'capex', 'Central government investment spending'), ('INTPAID', 'FINT', 'interest', 'Interest paid by the central government'), ('GOVREV', 'FREC', None, 'Central government receipts without borrowing'), ('GOVEXP', 'FEXP', 'spending', 'All central government spending')):
        by = {}
        for d, v in S[k]:
            by.setdefault(year(d), []).append(v)
        got = {y: sum(v) / 1000 for y, v in by.items() if len(v) == 12}
        first = min(got)
        out = {**({int(y[:4]): v / 1000 for y, v in old[h].items() if int(y[:4]) < first} if h else {}), **got}
        series[sid], meta[sid] = [[f'{y}-10-01', round(v, 4)] for y, v in sorted(out.items())], {'t': f'{title}, by financial year', 'u': '₹ trillion', 's': MOF}
    gdp = {int(d[:4]): v / 1000 for d, v in S['GDPYEAR']}
    done = {int(d[:4]) for d, _ in series['CAPEX']}
    pct = lambda sid: [[d, round(v / gdp[int(d[:4])] * 100, 3)] for d, v in series[sid] if int(d[:4]) in gdp]  # noqa: E731
    for sid, base, title in (('CAPEXGDP', 'CAPEX', 'Central government investment spending, share of GDP (calculated)'), ('INTREV', None, 'Interest, share of central government receipts (calculated)')):
        rev = dict(map(tuple, series['GOVREV']))
        series[sid] = pct(base) if base else [[d, round(v / rev[d] * 100, 2)] for d, v in series['INTPAID'] if d in rev]
        meta[sid] = {'t': title, 'u': '%', 's': MOF}
    spent = dict(map(tuple, series['GOVEXP']))
    series['INTSPENT'] = [[d, round(v / spent[d] * 100, 2)] for d, v in series['INTPAID'] if d in spent]
    meta['INTSPENT'] = {'t': 'Interest, share of all central government spending (calculated)', 'u': '%', 's': f'{MOF}; Reserve Bank of India'}
    series['DEFICIT'] = [[f'{y[:4]}-10-01', v] for y, v in sorted(pub['pct']['deficit'].items()) if int(y[:4]) in done]
    meta['DEFICIT'] = {'t': 'Central government deficit, share of GDP', 'u': '%', 's': MOF}
    # subsidies are not in the monthly accounts; the Handbook's newest years are a budget and an estimate, so the last full year used is 2024-25 or later once final
    series['SUBSIDY'] = [[f'{y[:4]}-10-01', round(v / 1000, 4)] for y, v in sorted(old['subsidies'].items()) if int(y[:4]) <= max(done) - 1]
    meta['SUBSIDY'] = {'t': 'Central government subsidies, by financial year', 'u': '₹ trillion', 's': RBI}
    series['GFCFSH'], meta['GFCFSH'] = [[d, v] for d, v in S['GFCFSH']], {'t': 'All investment, share of GDP', 'u': '%', 's': MOSPI}
    for sid, t, u in (('RAIL', 'Freight carried by the railways, by financial year', 'million tonnes'), ('TOLL', 'Tolls collected on national highways, by financial year', '₹ billion')):
        series[sid], meta[sid] = [[d, v] for d, v in gov[sid]], {'t': t, 'u': u, 's': 'Ministry of Railways' if sid == 'RAIL' else 'Ministry of Road Transport and Highways'}
    # energy by source, by financial year (April to March), dated at its middle
    es = C.read_json('in_energy.json')
    ES, mid = 'Ministry of Statistics, Energy Statistics', lambda y: f'{y[:4]}-10-01'  # noqa: E731
    for sid, k, title in (('COALUSE', 'coal', 'Coal'), ('OILUSE', 'oil', 'Oil'), ('RENEWUSE', 'ren', 'Sun, wind and other renewables')):
        series[sid] = [[mid(y), v[k]['supply']] for y, v in sorted(es['years'].items())]
        meta[sid] = {'t': f'{title} used in India, by financial year', 'u': 'million tonnes of oil equivalent', 's': ES}
    series['ENERGYUSE'] = [[mid(y), v['supply']] for y, v in sorted(es['printed'].items())]
    meta['ENERGYUSE'] = {'t': 'All energy used in India, by financial year', 'u': 'million tonnes of oil equivalent', 's': ES}
    every = dict(map(tuple, series['ENERGYUSE']))
    for sid, k, title in (('COALPART', 'COALUSE', 'Coal'), ('RENEWPART', 'RENEWUSE', 'Sun, wind and other renewables')):
        series[sid] = [[d, round(v / every[d] * 100, 2)] for d, v in series[k]]
        meta[sid] = {'t': f'{title}, share of all energy used in India (calculated)', 'u': '%', 's': ES}
    for sid, kind, k, title, u in (('POWERHEAD', 'head', 'Electricity', 'Electricity used per person', 'kWh a year'), ('COALBOUGHT', 'depend', 'Coal', 'Coal bought from abroad, share of all coal used', '%'), ('OILBOUGHT', 'depend', 'Crude Oil', 'Crude oil bought from abroad, share of all crude used', '%')):
        series[sid] = [[mid(y), v] for y, v in sorted(es['indicators'][kind][k].items())]
        meta[sid] = {'t': f'{title}, by financial year', 'u': u, 's': ES}
    C.write_json('in_history.json', {'series': series, 'meta': meta, 'stats': stats})
    C.log('India', 'in_history.json', 'ok', f'{len(series)} series')


if __name__ == '__main__':
    build()
