"""German case studies: the series that the German stories quote and draw, in one small file.
Writes site/data/de_history.json from the German pages' own files, so nothing is downloaded here. Run after them (scripts/fetch_data.py does).

Daily and weekly series are turned into monthly averages, as in history.py. A name ending in _Y is the sum of a full calendar year, and a year with
a missing month is left out; a name ending in _D is kept day by day for a few weeks."""
import datetime as dt

import common as C
from history import monthly
from uk_history import years

BUBA, ECB, EURO = 'Deutsche Bundesbank', 'European Central Bank', 'Eurostat'
DAX = 'STOXX, via Yahoo Finance'
GAS = {'GASIN': ('GIMP', 'Gas brought into Germany'), 'GASOUT': ('GEXP', 'Gas sent on to other countries'), 'GASUSE': ('GUSE', 'Gas used in Germany'), 'GASMADE': ('GPROD', 'Gas produced in Germany'),
       'GASLNG': ('GLNG', 'Liquefied gas unloaded in Germany')}
ISSUED, DUE = dt.date(2019, 8, 21), dt.date(2050, 8, 15)  # the 30-year federal bond that pays no interest: day of sale, day of repayment


def between(xs, ys, x):
    """The value at x on the straight lines through the points"""
    for (a, p), (b, q) in zip(zip(xs, ys), zip(xs[1:], ys[1:])):
        if a <= x <= b:
            return p + (q - p) * (x - a) / (b - a)
    return ys[-1]


def zero_bond(curve):
    """What 100 euros repaid in August 2050 was worth each day, at the yield the Bundesbank's curve gives for the years still to run"""
    out = {}
    for d, row in zip(curve['dates'], curve['nominal']):
        day = dt.date.fromisoformat(d)
        if day < ISSUED or any(v is None for v in row):
            continue
        left = (DUE - day).days / 365.25
        out[day] = 100 / (1 + between(curve['tenors'], row, left) / 100) ** left
    return out


def averages(pts, n):
    """{year: average} of the years with all n values"""
    by = {}
    for d, v in pts:
        if v is not None:
            by.setdefault(d[:4], []).append(v)
    return {y: sum(v) / n for y, v in sorted(by.items()) if len(v) == n}


def build(offline=False):
    read = lambda f: C.read_json(f)['series']  # noqa: E731
    de, rates, money, gas, stocks = (read(f'de{f}.json') for f in ('', '_rates', '_money', '_oilgas', '_stocks'))
    series, meta = {}, {}

    def add(sid, pts, title, unit, src):
        if not pts:
            raise ValueError(f'{sid}: no data')
        series[sid], meta[sid] = pts, {'t': title, 'u': unit, 's': src}

    def by_month(pts, k=1, nd=4):
        return [[d, round(v / k, nd)] for d, v in monthly({dt.date.fromisoformat(d): v for d, v in pts if v is not None})]

    # yields, and the bond that pays nothing
    for sid, title in (('BUND2', '2-year'), ('BUND10', '10-year'), ('BUND30', '30-year')):
        add(sid, by_month(de[sid]), f'{title} federal bond yield', '%', BUBA)
        add(f'{sid}_D', [[d, v] for d, v in de[sid] if '2019-07-01' <= d <= '2020-12-31' and v is not None], f'{title} federal bond yield, day by day in 2019 and 2020', '%', BUBA)
    add('DEPOSIT', by_month(rates['DEPOSIT']), 'What the ECB pays banks on deposits', '%', ECB)
    add('MORTGAGE', by_month(rates['MORTALL']), 'Interest on new home loans', '%', BUBA)
    add('CPI', by_month(de['CPIX'], nd=3), 'Consumer prices', 'index', EURO)
    add('GOVINT', [[d, round(v, 3)] for d, v in de['GOVINT']], 'Interest paid by all levels of government in the year', '€ billion', EURO)
    zero = zero_bond(C.read_json('de_curve.json'))
    add('ZERO50', [[d, round(v, 2)] for d, v in monthly(zero)], 'Worth of 100 euros due in August 2050 (calculated from the yield curve)', '€', BUBA)
    prices = dict(map(tuple, series['CPI']))
    add('ZEROREAL', [[d, round(v * prices['2019-08-01'] / prices[d], 2)] for d, v in series['ZERO50'] if d in prices], 'The same in the prices of August 2019 (calculated)', '€', f'{BUBA}; {EURO}')

    # TARGET, and what stood behind it
    for sid, k, title, src in (('TARGET', 'TARGET', 'Owed to the Bundesbank through TARGET', ECB), ('EUROLOANS', 'XLOANS', 'Lent to banks by all euro area central banks', ECB),
                               ('EUROBONDS', 'XBONDS', 'Bonds held for monetary policy by all euro area central banks', ECB), ('RESERVES', 'RESERVES', 'Money that banks keep at the Bundesbank', BUBA)):
        add(sid, [[f'{d[:7]}-01', v] for d, v in by_month(money[k], 1000, 3)], title, '€ billion', src)  # TARGET is dated to the end of its month: a story looks a month up by its first day
    germany = dict(map(tuple, rates['LONGDE']))
    for sid, k, who in (('ITGAP', 'LONGIT', 'Italy'), ('ESGAP', 'LONGES', 'Spain')):
        add(sid, [[d, round(v - germany[d], 3)] for d, v in rates[k] if d in germany], f'What {who} pays to borrow for ten years above what Germany pays (calculated)', '%', EURO)

    # the DAX with dividends and without, on one scale from the first month of the second (March 2013)
    with_, without = by_month(stocks['DAX'], nd=1), by_month(stocks['DAXPRICE'], nd=1)
    america = C.read_json('history.json')['series']['SPX']
    add('DAX', with_, 'DAX as quoted, dividends put back in', 'index', DAX)
    add('DAXPRICE', without, 'DAX price index, share prices alone', 'index', DAX)
    base = '2013-03-01'
    for sid, pts, title, src in (('DAX13', with_, 'DAX as quoted, dividends put back in', DAX), ('PRICE13', without, 'DAX, share prices alone', DAX), ('SPX13', america, 'S&P 500, share prices alone, in dollars', 'S&P Dow Jones Indices, via Yahoo Finance')):
        at = next(v for d, v in pts if d[:7] == base[:7])
        add(sid, [[d, round(v / at * 100, 2)] for d, v in pts if d >= base], f'{title}, March 2013 = 100 (calculated)', 'index', src)
    alone = dict(map(tuple, without))
    ratio = {d: v / alone[d] for d, v in with_ if d in alone}
    add('PAYOUT', [[d, round((v / ratio[f'{int(d[:4]) - 1}{d[4:]}'] - 1) * 100, 2)] for d, v in ratio.items() if f'{int(d[:4]) - 1}{d[4:]}' in ratio], 'What dividends added to the DAX over a year (calculated)', '%', DAX)

    # gas: by month, and by full year
    for sid, (k, title) in GAS.items():
        pts = [[d, v] for d, v in gas[k] if v is not None]
        add(sid, pts, title, 'TWh a month', EURO)
        add(f'{sid}_Y', years(pts), f'{title}, by year', 'TWh a year', EURO)
    out = dict(map(tuple, series['GASOUT']))
    kept = [[d, round(v - out[d], 4)] for d, v in series['GASIN'] if d in out]
    add('GASKEPT', kept, 'Gas brought in less gas sent on (calculated)', 'TWh a month', EURO)
    add('GASKEPT_Y', years(kept), 'Gas brought in less gas sent on, by year (calculated)', 'TWh a year', EURO)
    add('GASSTORE', [[d, v] for d, v in gas['GSTOCK'] if v is not None], 'Gas in store at the end of the month', 'TWh', EURO)
    add('GASPRICE', [[d, round(v * 100, 2)] for d, v in de['GASHOME']], 'Price of gas for homes, by half-year', 'cents a kWh', EURO)
    for sid, title, unit in (('CHEM', 'Output of the chemical industry', 'index'), ('PROD', 'Industrial output', 'index'), ('GDP', 'GDP after inflation, a quarter', '€ billion')):
        add(sid, [[d, v] for d, v in de[sid] if v is not None], title, unit, EURO)

    # factories: how much they make, how much they add to the economy, and who works in them
    site, public, trade = C.read_json('de.json'), C.read_json('de_public.json'), C.read_json('de_trade.json')
    for sid, k, title in (('MANUF', 'MANUF', 'Factory output'), ('CARMAKING', 'CARS', 'Output of the car industry'), ('MACHINES', 'MACH', 'Output of the machinery industry')):
        add(sid, [[d, v] for d, v in de[k] if v is not None], title, 'index', EURO)
    add('FACTORYJOBS', [[d, v] for d, v in de['JOBSC'] if v is not None], 'People working in manufacturing', 'million', EURO)
    add('CAREJOBS', [[d, v] for d, v in de['JOBSO'] if v is not None], 'People working in public services, schools and health', 'million', EURO)
    add('ALLJOBS', [[d, v] for d, v in de['JOBS'] if v is not None], 'People in work', 'million', EURO)
    made, added = averages(de['MANUF'], 12), averages(site['real']['C'], 4)
    for sid, by, title in (('MADE18', made, 'What factories make'), ('ADDED18', added, 'What factories add to the economy, after inflation')):
        add(sid, [[f'{y}-01-01', round(v / by['2018'] * 100, 2)] for y, v in by.items()], f'{title}, 2018 = 100 (calculated)', 'index', EURO)

    # public debt: as a share of GDP, in euros, and what the share would be if not a euro had been repaid or borrowed since the end of 2010
    owed, share = dict(map(tuple, public['debt']['all'])), dict(map(tuple, public['neighbours']['DE']))
    add('DEBTPCT', [[d, v] for d, v in public['neighbours']['DE']], 'Public debt, share of GDP', '%', EURO)
    add('DEBTFR', [[d, v] for d, v in public['neighbours']['FR']], 'Public debt of France, share of GDP', '%', EURO)
    add('DEBTEUR', [[d, round(v, 1)] for d, v in sorted(owed.items())], 'Public debt', '€ billion', EURO)
    add('DEBTFROZEN', [[d, round(owed['2010-10-01'] / v * share[d], 2)] for d, v in sorted(owed.items()) if d >= '2010-10-01' and d in share], 'Debt as a share of GDP, had the amount stayed as it was at the end of 2010 (calculated)', '%', EURO)
    for sid, k, title in (('BALANCE', 'B9', 'Public surplus or deficit in the year'), ('INTPCT', 'D41PAY', 'Interest paid on public debt in the year'), ('INVESTPCT', 'P51G', 'Public investment in the year')):
        add(sid, [[d, v] for d, v in public['share'][k]], f'{title}, share of GDP', '%', EURO)

    # trade with China: by year, by the last twelve months, and in cars
    CUSTOMS = f'{EURO} (customs figures)'
    for sid, c, i, title in (('TOCHINA', 'CN', 0, 'Goods sold to China'), ('FROMCHINA', 'CN', 1, 'Goods bought from China'), ('TOUSA', 'US', 0, 'Goods sold to the United States'), ('TOWORLD', 'WORLD', 0, 'Goods sold abroad')):
        add(sid, [[f'{y}-01-01', round(v / 1000, 2)] for y, v in zip(trade['cyears'], trade['annual'][c][i]) if v is not None], f'{title}, by year', '€ billion', CUSTOMS)
    sold = dict(map(tuple, series['TOCHINA']))
    add('CHINAGAP', [[d, round(sold[d] - v, 2)] for d, v in series['FROMCHINA'] if d in sold], 'Goods sold to China less goods bought (calculated)', '€ billion', CUSTOMS)
    world = dict(map(tuple, series['TOWORLD']))
    add('CHINASHARE', [[d, round(v / world[d] * 100, 2)] for d, v in series['TOCHINA'] if d in world], 'China, share of all goods sold abroad (calculated)', '%', CUSTOMS)
    for sid, i, title in (('CARSTOCHINA', 0, 'New cars sold to China'), ('CARSFROMCHINA', 1, 'New cars bought from China')):
        add(sid, [[f'{y}-01-01', round(v / 1000, 3)] for y, v in zip(trade['cars']['years'], trade['cars']['total']['CN'][i])], f'{title}, by year', '€ billion', CUSTOMS)
    kinds = C.read_json('de_trade_by.json')
    for sid, ch, title in (('VEHCHINA', '87', 'Vehicles and their parts'), ('MACHCHINA', '84', 'Machinery'), ('ELECCHINA', '85', 'Electrical goods')):
        add(sid, [[f'{y}-01-01', round(v / 1000, 2)] for y, v in zip(kinds['years'], kinds['by']['CN'][ch][0])], f'{title} sold to China, by year', '€ billion', CUSTOMS)

    # savings that can be drawn at any time, what they earn, and what the same money would earn at the ECB
    banks = read('de_banks.json')
    for sid, k, title in (('SIGHT', 'HHSIGHT', 'Household savings that can be drawn at any time'), ('FIXED', 'HHTIME', 'Household savings locked in for a time'), ('SAVINGS', 'HHDEP', 'All household savings at banks')):
        add(sid, [[d, round(v / 1000, 2)] for d, v in banks[k] if v is not None], title, '€ billion', BUBA)
    for sid, k, title in (('SIGHTRATE', 'RSIGHT', 'Interest on savings that can be drawn at any time'), ('FIXEDRATE', 'RTIMENEW', 'Interest on new savings locked in for a time')):
        add(sid, [[d, v] for d, v in banks[k] if v is not None], title, '%', BUBA)
    at_ecb, paid = dict(map(tuple, series['DEPOSIT'])), dict(map(tuple, series['SIGHTRATE']))
    add('SAVERSGAP', [[d, round(v * (at_ecb[d] - paid[d]) / 100, 2)] for d, v in series['SIGHT'] if d in at_ecb and d in paid], 'ECB deposit rate less the rate paid, on all savings that can be drawn at any time (calculated)', '€ billion a year', f'{BUBA}; {ECB}')
    for sid, k, title in (('BANKINTEREST', 'YNII', 'What banks earned from interest, less what they paid'), ('BANKPROFIT', 'YPRETAX', 'Profit of banks before tax')):
        add(sid, [[d, round(v / 1000, 2)] for d, v in banks[k]], f'{title}, by year', '€ billion', BUBA)
    add('BANKCOUNT', [[d, v] for d, v in banks['YCOUNT']], 'Banks in Germany', 'number', BUBA)

    # people: births, deaths and moves by year, and what they add up to from 2000 on
    states = C.read_json('de_states.json')
    whole = {k: {y: v for y, v in states[k]['DE'].items() if y >= '2000'} for k in ('population', 'births', 'deaths', 'old', 'medage', 'emprate')}
    line = lambda by, k=1, nd=3, at='01-01': [[f'{y}-{at}', round(v / k, nd)] for y, v in sorted(by.items())]  # noqa: E731
    add('PEOPLE', line(whole['population'], 1e6), 'People living in Germany, 1 January', 'million', EURO)
    add('BIRTHS', line(whole['births'], 1e3), 'Births in the year', 'thousand', EURO)
    add('DEATHS', line(whole['deaths'], 1e3), 'Deaths in the year', 'thousand', EURO)
    add('OLDSHARE', line(whole['old']), 'People aged 65 or over, share of everybody', '%', EURO)
    add('MEDAGE', line(whole['medage']), 'Median age', 'years', EURO)
    add('WORKRATE', line(whole['emprate']), 'People aged 20 to 64 in work', '%', EURO)
    add('FERTILITY', [[d, v] for d, v in de['FERTILITY']], 'Children per woman', 'number', EURO)
    total, sums = 0, []
    for y, v in sorted(whole['births'].items()):
        if y in whole['deaths']:
            total += v - whole['deaths'][y]
            sums.append([f'{y}-01-01', round(total / 1e6, 3)])
    add('NATURALSUM', sums, 'Births less deaths since the start of 2000, added up (calculated)', 'million', EURO)

    # east and west without Berlin: output in all, people, and output for each of them
    east, west = states['sides']['east'], states['sides']['west']
    for sid, side, name in (('EAST', east, 'the eastern states'), ('WEST', west, 'the western states')):
        add(f'GDP{sid}', line({y: v / side['gdp']['2000'] * 100 for y, v in side['gdp'].items()}), f'GDP of {name} without Berlin, 2000 = 100 (calculated)', 'index', EURO)
        add(f'POP{sid}', line({y: v / side['population']['2000'] * 100 for y, v in side['population'].items()}), f'People in {name} without Berlin, 2000 = 100 (calculated)', 'index', EURO)
        add(f'HEAD{sid}', line(side['gdphead'], 1000, 2), f'GDP per person in {name} without Berlin (calculated)', '€ thousand', EURO)
        add(f'JOBLESS{sid}', line(side['unemp']), f'Unemployment in {name} without Berlin (calculated)', '%', EURO)
    add('PEOPLEEAST', line(east['population'], 1e6), 'People in the eastern states without Berlin', 'million', EURO)
    for sid, k, title in (('HEADRATIO', 'gdphead', 'GDP per person'), ('INCRATIO', 'income', 'Household income per person')):
        add(sid, line({y: v / west[k][y] * 100 for y, v in east[k].items() if y in west[k]}), f'{title} in the east as a share of the west, without Berlin (calculated)', '%', EURO)

    # electricity by source and year
    power = read('de_energy.json')
    for sid, ks, title in (('NUCLEAR', ('PNUC',), 'Electricity from nuclear power'), ('COAL', ('PLIG', 'PCOAL'), 'Electricity from coal, brown and hard (added up)'), ('WINDSUN', ('PWIND', 'PSUN'), 'Electricity from wind and sun (added up)'),
                           ('GASPOWER', ('PGAS',), 'Electricity from gas'), ('POWERALL', ('PALL',), 'All electricity made in Germany')):
        rows = [dict(map(tuple, power[k])) for k in ks]
        add(sid, [[d, round(sum(r[d] for r in rows), 3)] for d in sorted(rows[0]) if all(d in r for r in rows)], f'{title}, by year', 'TWh a year', EURO)

    # the central bank's growth forecasts, by the year they were made for, against how the year turned out and against a fixed guess
    fc = C.read_json('de_forecast.json')
    grew, said = fc['actual']['gdp'], {}
    for sid, month, title in (('FCDEC', '12', 'December'), ('FCJUN', '06', 'June')):
        said[sid] = {str(int(r[:4]) + 1): v['gdp'][str(int(r[:4]) + 1)] for r, v in fc['rounds'].items() if r[5:7] == month and str(int(r[:4]) + 1) in v['gdp']}
        add(sid, line(said[sid]), f'Growth of German GDP as forecast in the {title} before', '%', f'{BUBA}, via the European Central Bank')
    add('GREW', line({y: v for y, v in grew.items() if y > '2001'}), 'Growth of German GDP as it turned out', '%', EURO)
    for y in ('2009', '2010', '2020'):
        add(f'FOR{y}', [[r, v['gdp'][y]] for r, v in fc['rounds'].items() if y in v['gdp']], f'Growth forecast for {y}, by the month it was made', '%', f'{BUBA}, via the European Central Bank')
    miss = lambda s, f, skip=(): (lambda ys: sum(abs(f(y) - grew[y]) for y in ys) / len(ys))([y for y in s if y in grew and y not in skip])  # noqa: E731
    odd = ('2009', '2010', '2020', '2021')
    contest = {}
    for sid, s in said.items():
        contest[f'{sid}MISS'], contest[f'{sid}FLAT'] = miss(s, lambda y: s[y]), miss(s, lambda y: 1.5)
        contest[f'{sid}FLAT1'], contest[f'{sid}FLAT2'] = miss(s, lambda y: 1), miss(s, lambda y: 2)
        contest[f'{sid}CALM'], contest[f'{sid}CALMFLAT'] = miss(s, lambda y: s[y], odd), miss(s, lambda y: 1.5, odd)
        contest[f'{sid}WON'], contest[f'{sid}ALL'] = sum(abs(s[y] - grew[y]) < abs(1.5 - grew[y]) for y in s if y in grew), sum(y in grew for y in s)

    # electricity bought from and sold to the neighbours, by season, and how much of the time gas and coal stations ran
    pw = C.read_json('de_power.json')
    W = {k: dict(map(tuple, pw['series'][k])) for k in ('MIN', 'MOUT', 'YGAS', 'YCOAL', 'CGAS', 'CCOAL')}
    net = {d: W['MIN'][d] - W['MOUT'][d] for d in W['MIN'] if d in W['MOUT']}
    add('POWERNET', [[d, round(v, 3)] for d, v in sorted(net.items())], 'Electricity bought from neighbours less sold to them (calculated)', 'TWh a month', EURO)
    for sid, months, title in (('POWERSUMMER', range(4, 10), 'April to September'), ('POWERWINTER', (1, 2, 3, 10, 11, 12), 'January to March and October to December'), ('POWERNET_Y', range(1, 13), 'the whole year')):
        by = {}
        for d, v in net.items():
            if int(d[5:7]) in months:
                by.setdefault(d[:4], []).append(v)
        add(sid, line({y: sum(v) for y, v in by.items() if len(v) == len(months)}), f'Electricity bought from neighbours less sold to them, {title} (calculated)', 'TWh', EURO)
    for sid, k, title in (('POWERIN_Y', 'MIN', 'bought from'), ('POWEROUT_Y', 'MOUT', 'sold to')):
        by = {}
        for d, v in W[k].items():
            by.setdefault(d[:4], []).append(v)
        add(sid, line({y: sum(v) for y, v in by.items() if len(v) == 12}), f'Electricity {title} neighbours, by year', 'TWh', EURO)
    add('POWERFRANCE', line({y: v['FR'] - pw['trade']['out'][y]['FR'] for y, v in pw['trade']['in'].items() if 'FR' in v and 'FR' in pw['trade']['out'].get(y, {})}), 'Electricity from France less electricity to France, by year (calculated)', 'TWh', EURO)
    for sid, k, title in (('GASRAN', 'GAS', 'gas'), ('COALRAN', 'COAL', 'coal')):
        add(sid, line({d[:4]: W[f'Y{k}'][d] / (v * 8.76) * 100 for d, v in W[f'C{k}'].items() if d in W[f'Y{k}']}), f'Electricity from {title} stations as a share of what they could make running all year (calculated)', '%', EURO)

    three = ('2023-01-01', '2024-01-01', '2025-01-01')
    for k, sid in (('NETTHREE', 'POWERNET_Y'), ('SUMMERTHREE', 'POWERSUMMER'), ('WINTERTHREE', 'POWERWINTER')):
        contest[k] = sum(v for d, v in series[sid] if d in three)

    last = '2026-11-01'  # the last full month when the story was written
    a, b = dict(map(tuple, series['DAX13'])), dict(map(tuple, series['PRICE13']))
    stats = {'DIVSHARE': round((a[last] - b[last]) / (a[last] - 100) * 100, 2),
             'DIVPACE': round(((ratio[last] / ratio[base]) ** (1 / ((int(last[:4]) - 2013) + (int(last[5:7]) - 3) / 12)) - 1) * 100, 3),
             'ZEROSOLD': round(zero[ISSUED], 2), **{k: round(v, 2) for k, v in contest.items()}}
    C.write_json('de_history.json', {'series': series, 'meta': meta, 'stats': stats})
    C.log('Germany', 'de_history.json', 'ok', f'{len(series)} series')


if __name__ == '__main__':
    build()
