"""India case studies: the series that the India stories quote and draw, in one small file.
Writes site/data/in_history.json from in.json, so nothing is downloaded here. Run after india_site.py (scripts/fetch_data.py does).

Values by day become monthly averages, as in history.py. Money in rupees is in trillions (one trillion is one lakh crore); money in dollars is in
billions. Rates that the Reserve Bank sets are listed on the days they changed."""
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
    'CPIY': ('Consumer prices, change over a year', '%', MOSPI, 1), 'GDPY': ('Real GDP, change over a year', '%', MOSPI, 1),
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
    C.write_json('in_history.json', {'series': series, 'meta': meta, 'stats': {}})
    C.log('India', 'in_history.json', 'ok', f'{len(series)} series')


if __name__ == '__main__':
    build()
