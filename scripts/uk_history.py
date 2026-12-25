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


def build(offline=False):
    uk, og = C.read_json('uk.json'), C.read_json('uk_oilgas.json')
    series, meta = {}, {}

    def add(sid, pts, title, unit, src):
        if not pts:
            raise ValueError(f'{sid}: no data')
        series[sid], meta[sid] = pts, {'t': title, 'u': unit, 's': src}

    for sid, (title, unit, src) in FROM_UK.items():
        add(sid, monthly({dt.date.fromisoformat(d): v for d, v in uk['series'][sid]}), title, unit, src)
    for sid in DAILY:
        title, unit, src = FROM_UK[sid]
        add(f'{sid}_D', [[d, v] for d, v in uk['series'][sid] if WINDOW[0] <= d <= WINDOW[1] and v is not None], f'{title}, day by day in late 2022', unit, src)
    bank = C.read_json('uk_banking.json')['series']
    for sid, (title, unit, k) in BANK.items():
        add(sid, [[d, round(v / k, 4)] for d, v in bank[sid] if v is not None], title, unit, BOE)
    # what easy-access savers would have earned in a year at Bank Rate, less what they were paid: the balance times the gap between the two rates
    rate, base = dict(map(tuple, series['RSIGHT'])), dict(map(tuple, series['BANKRATE']))
    add('SAVERSGAP', [[d, round(v * (base[d] - rate[d]) / 100, 3)] for d, v in series['DHSIGHT'] if d in base and d in rate], 'Bank Rate less the rate paid, on all easy-access savings (calculated)', '£ billion a year', BOE)
    add('RATEGAP', [[d, round(base[d] - v, 3)] for d, v in series['RSIGHT'] if d in base], 'Bank Rate less the rate on easy-access savings (calculated)', '%', BOE)
    for sid, title in GAS.items():
        pts = [[d, round(v / 1000, 4)] for d, v in og['series'][sid] if v is not None]
        add(sid, pts, title, 'TWh a month', DES)
        add(f'{sid}_Y', years(pts), f'{title}, by year', 'TWh a year', DES)
    months = [d for d, _ in og['series']['LNG']]
    for who, (sid, name) in SENDERS.items():  # a month in which a country sent nothing is not in the file: it counts as nought
        got = og['lng'][who]
        add(f'{sid}_Y', years([[d, got.get(d, 0) / 1000] for d in months]), f'Liquefied gas from {name}, by year', 'TWh a year', DES)
    C.write_json('uk_history.json', {'series': series, 'meta': meta, 'stats': {}})
    C.log('UK', 'uk_history.json', 'ok', f'{len(series)} series')


if __name__ == '__main__':
    build()
