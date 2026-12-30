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

    last = '2026-11-01'  # the last full month when the story was written
    a, b = dict(map(tuple, series['DAX13'])), dict(map(tuple, series['PRICE13']))
    stats = {'DIVSHARE': round((a[last] - b[last]) / (a[last] - 100) * 100, 2),
             'DIVPACE': round(((ratio[last] / ratio[base]) ** (1 / ((int(last[:4]) - 2013) + (int(last[5:7]) - 3) / 12)) - 1) * 100, 3),
             'ZEROSOLD': round(zero[ISSUED], 2)}
    C.write_json('de_history.json', {'series': series, 'meta': meta, 'stats': stats})
    C.log('Germany', 'de_history.json', 'ok', f'{len(series)} series')


if __name__ == '__main__':
    build()
