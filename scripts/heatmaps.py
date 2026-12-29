"""Inputs for the Global markets heatmaps (equities, Treasuries, currencies).

Everything here is public data:
  * prices: Yahoo Finance daily closes (the same source as the index charts)
  * equity size: closing price x shares outstanding from the company's latest SEC filing
  * Treasury size: marketable debt outstanding from the Monthly Statement of the Public Debt
    (Treasury Fiscal Data, table 3), bucketed by remaining maturity
  * FX size: average daily turnover by currency pair, North American FX Committee
    turnover survey (Federal Reserve Bank of New York)
Sector groupings of the stocks are assigned by this site, not taken from a licensed classification.
"""
import functools
import datetime as dt
import io
import json
import re
import time
import urllib.parse

import common as C

SEC_UA = 'us-macro-dashboard research bot admin@example.org'

# ticker shown, Yahoo symbol for price, SEC CIK, short name, sector (this site's grouping)
STOCKS = [
    ('NVDA', 'NVDA', 1045810, 'Nvidia', 'Technology'),
    ('AAPL', 'AAPL', 320193, 'Apple', 'Technology'),
    ('MSFT', 'MSFT', 789019, 'Microsoft', 'Technology'),
    ('AVGO', 'AVGO', 1730168, 'Broadcom', 'Technology'),
    ('ORCL', 'ORCL', 1341439, 'Oracle', 'Technology'),
    ('PLTR', 'PLTR', 1321655, 'Palantir', 'Technology'),
    ('AMD', 'AMD', 2488, 'AMD', 'Technology'),
    ('CSCO', 'CSCO', 858877, 'Cisco', 'Technology'),
    ('IBM', 'IBM', 51143, 'IBM', 'Technology'),
    ('MU', 'MU', 723125, 'Micron', 'Technology'),
    ('CRM', 'CRM', 1108524, 'Salesforce', 'Technology'),
    ('INTU', 'INTU', 896878, 'Intuit', 'Technology'),
    ('NOW', 'NOW', 1373715, 'ServiceNow', 'Technology'),
    ('QCOM', 'QCOM', 804328, 'Qualcomm', 'Technology'),
    ('LRCX', 'LRCX', 707549, 'Lam Research', 'Technology'),
    ('AMAT', 'AMAT', 6951, 'Applied Materials', 'Technology'),
    ('TXN', 'TXN', 97476, 'Texas Instruments', 'Technology'),
    ('ADBE', 'ADBE', 796343, 'Adobe', 'Technology'),
    ('INTC', 'INTC', 50863, 'Intel', 'Technology'),
    ('GOOGL', 'GOOGL', 1652044, 'Alphabet', 'Communication'),
    ('META', 'META', 1326801, 'Meta', 'Communication'),
    ('NFLX', 'NFLX', 1065280, 'Netflix', 'Communication'),
    ('TMUS', 'TMUS', 1283699, 'T-Mobile US', 'Communication'),
    ('DIS', 'DIS', 1744489, 'Disney', 'Communication'),
    ('T', 'T', 732717, 'AT&T', 'Communication'),
    ('VZ', 'VZ', 732712, 'Verizon', 'Communication'),
    ('AMZN', 'AMZN', 1018724, 'Amazon', 'Consumer discretionary'),
    ('TSLA', 'TSLA', 1318605, 'Tesla', 'Consumer discretionary'),
    ('HD', 'HD', 354950, 'Home Depot', 'Consumer discretionary'),
    ('MCD', 'MCD', 63908, "McDonald's", 'Consumer discretionary'),
    ('BKNG', 'BKNG', 1075531, 'Booking', 'Consumer discretionary'),
    ('LOW', 'LOW', 60667, "Lowe's", 'Consumer discretionary'),
    ('UBER', 'UBER', 1543151, 'Uber', 'Industrials'),
    ('WMT', 'WMT', 104169, 'Walmart', 'Consumer staples'),
    ('COST', 'COST', 909832, 'Costco', 'Consumer staples'),
    ('PG', 'PG', 80424, 'Procter & Gamble', 'Consumer staples'),
    ('KO', 'KO', 21344, 'Coca-Cola', 'Consumer staples'),
    ('PM', 'PM', 1413329, 'Philip Morris', 'Consumer staples'),
    ('PEP', 'PEP', 77476, 'PepsiCo', 'Consumer staples'),
    ('BRK', 'BRK-A', 1067983, 'Berkshire Hathaway', 'Financials'),
    ('JPM', 'JPM', 19617, 'JPMorgan Chase', 'Financials'),
    ('V', 'V', 1403161, 'Visa', 'Financials'),
    ('MA', 'MA', 1141391, 'Mastercard', 'Financials'),
    ('BAC', 'BAC', 70858, 'Bank of America', 'Financials'),
    ('WFC', 'WFC', 72971, 'Wells Fargo', 'Financials'),
    ('MS', 'MS', 895421, 'Morgan Stanley', 'Financials'),
    ('GS', 'GS', 886982, 'Goldman Sachs', 'Financials'),
    ('AXP', 'AXP', 4962, 'American Express', 'Financials'),
    ('C', 'C', 831001, 'Citigroup', 'Financials'),
    ('SCHW', 'SCHW', 316709, 'Charles Schwab', 'Financials'),
    ('BLK', 'BLK', 2012383, 'BlackRock', 'Financials'),
    ('SPGI', 'SPGI', 64040, 'S&P Global', 'Financials'),
    ('LLY', 'LLY', 59478, 'Eli Lilly', 'Health care'),
    ('JNJ', 'JNJ', 200406, 'Johnson & Johnson', 'Health care'),
    ('ABBV', 'ABBV', 1551152, 'AbbVie', 'Health care'),
    ('UNH', 'UNH', 731766, 'UnitedHealth', 'Health care'),
    ('MRK', 'MRK', 310158, 'Merck', 'Health care'),
    ('ABT', 'ABT', 1800, 'Abbott', 'Health care'),
    ('TMO', 'TMO', 97745, 'Thermo Fisher', 'Health care'),
    ('ISRG', 'ISRG', 1035267, 'Intuitive Surgical', 'Health care'),
    ('AMGN', 'AMGN', 318154, 'Amgen', 'Health care'),
    ('PFE', 'PFE', 78003, 'Pfizer', 'Health care'),
    ('GILD', 'GILD', 882095, 'Gilead', 'Health care'),
    ('DHR', 'DHR', 313616, 'Danaher', 'Health care'),
    ('GE', 'GE', 40545, 'GE Aerospace', 'Industrials'),
    ('CAT', 'CAT', 18230, 'Caterpillar', 'Industrials'),
    ('RTX', 'RTX', 101829, 'RTX', 'Industrials'),
    ('BA', 'BA', 12927, 'Boeing', 'Industrials'),
    ('HON', 'HON', 773840, 'Honeywell', 'Industrials'),
    ('UNP', 'UNP', 100885, 'Union Pacific', 'Industrials'),
    ('XOM', 'XOM', 34088, 'Exxon Mobil', 'Energy'),
    ('CVX', 'CVX', 93410, 'Chevron', 'Energy'),
    ('COP', 'COP', 1163165, 'ConocoPhillips', 'Energy'),
    ('LIN', 'LIN', 1707925, 'Linde', 'Materials'),
    ('NEE', 'NEE', 753308, 'NextEra Energy', 'Utilities'),
]

# currency, Yahoo symbol, True when the symbol is quoted as USD per unit of the currency
FX = [
    ('EUR', 'Euro', 'EURUSD=X', True), ('JPY', 'Japanese yen', 'JPY=X', False),
    ('GBP', 'British pound', 'GBPUSD=X', True), ('CAD', 'Canadian dollar', 'CAD=X', False),
    ('AUD', 'Australian dollar', 'AUDUSD=X', True), ('CHF', 'Swiss franc', 'CHF=X', False),
    ('MXN', 'Mexican peso', 'MXN=X', False), ('CNY', 'Chinese yuan', 'CNY=X', False),
    ('SGD', 'Singapore dollar', 'SGD=X', False), ('HKD', 'Hong Kong dollar', 'HKD=X', False),
    ('NZD', 'New Zealand dollar', 'NZDUSD=X', True), ('ZAR', 'South African rand', 'ZAR=X', False),
    ('BRL', 'Brazilian real', 'BRL=X', False), ('SEK', 'Swedish krona', 'SEK=X', False),
    ('TRY', 'Turkish lira', 'TRY=X', False), ('NOK', 'Norwegian krone', 'NOK=X', False),
    ('KRW', 'Korean won', 'KRW=X', False), ('CLP', 'Chilean peso', 'CLP=X', False),
    ('INR', 'Indian rupee', 'INR=X', False),
]
# survey row label -> currency code
FX_SURVEY_ROWS = {
    'Euro': 'EUR', 'Japanese Yen': 'JPY', 'British Pound': 'GBP', 'Canadian Dollar': 'CAD',
    'Swiss Franc': 'CHF', 'Australian Dollar': 'AUD', 'Brazilian Real': 'BRL', 'Chilean Peso': 'CLP',
    'Mexican Peso': 'MXN', 'Chinese Yuan': 'CNY', 'New Zealand Dollar': 'NZD',
    'Hong Kong Dollar': 'HKD', 'Singapore Dollar': 'SGD', 'Turkish Lira': 'TRY', 'Korean Won': 'KRW',
    'Swedish Krona': 'SEK', 'South African Rand': 'ZAR', 'Indian Rupee': 'INR', 'Norwegian Krone': 'NOK',
}

# World stock indexes: Yahoo symbol, short label, index name, country, region
WORLD = [
    ('^GSPC', 'S&P 500', 'S&P 500', 'United States', 'Americas'), ('^IXIC', 'Nasdaq', 'Nasdaq Composite', 'United States', 'Americas'),
    ('^DJI', 'Dow', 'Dow Jones Industrial Average', 'United States', 'Americas'), ('^RUT', 'Russell 2000', 'Russell 2000 (US small caps)', 'United States', 'Americas'),
    ('^GSPTSE', 'TSX', 'S&P/TSX Composite', 'Canada', 'Americas'), ('^BVSP', 'Bovespa', 'Ibovespa', 'Brazil', 'Americas'),
    ('^MXX', 'IPC', 'S&P/BMV IPC', 'Mexico', 'Americas'),
    ('^FTSE', 'FTSE 100', 'FTSE 100', 'United Kingdom', 'Europe, Middle East and Africa'), ('^GDAXI', 'DAX', 'DAX 40', 'Germany', 'Europe, Middle East and Africa'),
    ('^FCHI', 'CAC 40', 'CAC 40', 'France', 'Europe, Middle East and Africa'), ('^STOXX50E', 'Euro Stoxx 50', 'Euro Stoxx 50', 'Euro area', 'Europe, Middle East and Africa'),
    ('FTSEMIB.MI', 'FTSE MIB', 'FTSE MIB', 'Italy', 'Europe, Middle East and Africa'), ('^IBEX', 'IBEX 35', 'IBEX 35', 'Spain', 'Europe, Middle East and Africa'),
    ('^AEX', 'AEX', 'AEX', 'Netherlands', 'Europe, Middle East and Africa'), ('^SSMI', 'SMI', 'Swiss Market Index', 'Switzerland', 'Europe, Middle East and Africa'),
    ('XU100.IS', 'BIST 100', 'BIST 100', 'Turkey', 'Europe, Middle East and Africa'), ('^TA125.TA', 'TA-125', 'TA-125', 'Israel', 'Europe, Middle East and Africa'),
    ('^J203.JO', 'JSE All Share', 'FTSE/JSE All Share', 'South Africa', 'Europe, Middle East and Africa'),
    ('^N225', 'Nikkei 225', 'Nikkei 225', 'Japan', 'Asia-Pacific'), ('000001.SS', 'Shanghai', 'Shanghai Composite', 'China', 'Asia-Pacific'),
    ('^HSI', 'Hang Seng', 'Hang Seng Index', 'Hong Kong', 'Asia-Pacific'), ('^NSEI', 'Nifty 50', 'Nifty 50', 'India', 'Asia-Pacific'),
    ('^BSESN', 'Sensex', 'BSE Sensex', 'India', 'Asia-Pacific'), ('^KS11', 'KOSPI', 'KOSPI', 'South Korea', 'Asia-Pacific'),
    ('^TWII', 'TAIEX', 'TAIEX', 'Taiwan', 'Asia-Pacific'), ('^AXJO', 'ASX 200', 'S&P/ASX 200', 'Australia', 'Asia-Pacific'),
    ('^STI', 'STI', 'Straits Times Index', 'Singapore', 'Asia-Pacific'), ('^JKSE', 'Jakarta', 'Jakarta Composite', 'Indonesia', 'Asia-Pacific'),
    ('^KLSE', 'KLCI', 'FTSE Bursa Malaysia KLCI', 'Malaysia', 'Asia-Pacific'), ('^NZ50', 'NZX 50', 'S&P/NZX 50', 'New Zealand', 'Asia-Pacific'),
]
# US sectors: the Select Sector SPDR funds, each holding one S&P 500 sector
SECTORS = [('XLK', 'Technology'), ('XLF', 'Financials'), ('XLV', 'Health care'), ('XLY', 'Consumer discretionary'),
           ('XLC', 'Communication services'), ('XLI', 'Industrials'), ('XLP', 'Consumer staples'), ('XLE', 'Energy'),
           ('XLU', 'Utilities'), ('XLRE', 'Real estate'), ('XLB', 'Materials')]

# Commodity futures (front month, continuous contract on Yahoo): symbol, label, name, group, price unit
COMMODITIES = [
    ('GC=F', 'Gold', 'Gold, COMEX', 'Metals', '$/troy oz'), ('SI=F', 'Silver', 'Silver, COMEX', 'Metals', '$/troy oz'),
    ('PL=F', 'Platinum', 'Platinum, NYMEX', 'Metals', '$/troy oz'), ('PA=F', 'Palladium', 'Palladium, NYMEX', 'Metals', '$/troy oz'),
    ('HG=F', 'Copper', 'Copper, COMEX', 'Metals', '$/lb'), ('ALI=F', 'Aluminium', 'Aluminium, COMEX', 'Metals', '$/tonne'),
    ('TIO=F', 'Iron ore', 'Iron ore 62% Fe, COMEX', 'Metals', '$/dry tonne'),
    ('CL=F', 'WTI crude', 'WTI crude oil, NYMEX', 'Energy', '$/bbl'), ('BZ=F', 'Brent crude', 'Brent crude oil, ICE', 'Energy', '$/bbl'),
    ('NG=F', 'Natural gas', 'Henry Hub natural gas, NYMEX', 'Energy', '$/MMBtu'), ('RB=F', 'Gasoline', 'RBOB gasoline, NYMEX', 'Energy', '$/gal'),
    ('HO=F', 'Heating oil', 'ULSD heating oil, NYMEX', 'Energy', '$/gal'),
    ('ZC=F', 'Corn', 'Corn, CBOT', 'Agriculture', 'cents/bu'), ('ZW=F', 'Wheat', 'Wheat, CBOT', 'Agriculture', 'cents/bu'),
    ('ZS=F', 'Soybeans', 'Soybeans, CBOT', 'Agriculture', 'cents/bu'), ('KC=F', 'Coffee', 'Arabica coffee, ICE', 'Agriculture', 'cents/lb'),
    ('SB=F', 'Sugar', 'Raw sugar No. 11, ICE', 'Agriculture', 'cents/lb'), ('CC=F', 'Cocoa', 'Cocoa, ICE', 'Agriculture', '$/tonne'),
    ('CT=F', 'Cotton', 'Cotton No. 2, ICE', 'Agriculture', 'cents/lb'),
    ('LE=F', 'Live cattle', 'Live cattle, CME', 'Livestock', 'cents/lb'), ('HE=F', 'Lean hogs', 'Lean hogs, CME', 'Livestock', 'cents/lb'),
]

# front-month symbols with no history on Yahoo: contract root, exchange and delivery months
CONTRACTS = {'CC=F': ('CC', 'NYB', {3: 'H', 5: 'K', 7: 'N', 9: 'U', 12: 'Z'})}
THIN = {'ALI=F', 'TIO=F', 'PL=F', 'PA=F'}

HORIZONS = [('d1', 1), ('m3', 91), ('m6', 182), ('y1', 365)]


def _sec(url):
    return json.loads(C.http_get(url, tries=2, timeout=60,
                                 headers={'User-Agent': SEC_UA, 'Accept-Encoding': 'identity'}))


NO_D1 = set()  # closes with a missing day before them: the change since the close before that is not a one-day change


@functools.lru_cache(maxsize=None)  # a symbol used twice shows the same price in both places
def closes(sym, rng='2y', vol=False):
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval=1d'
    r = C.get_json(url, tries=3, timeout=30)['chart']['result'][0]
    pts = C.daily_bars(r)
    if sym.endswith('=X'):
        pts = C.fx_ends(sym, pts)
    if len(pts) > 1 and C.blank_day(r, pts[-2][0], pts[-1][0]):
        NO_D1.add((pts[-2][0], pts[-1][0], pts[-1][1]))
    return pts if vol else [p[:2] for p in pts]


def changes(pts, mode='pct'):
    """Move from the close on or before each horizon to the latest close."""
    if len(pts) < 2:
        return {}
    last_d, last_v = pts[-1]
    t_last = dt.date.fromisoformat(last_d)
    out = {}
    for key, days in HORIZONS:
        if key == 'd1':
            if (pts[-2][0], last_d, last_v) in NO_D1:
                continue
            base = pts[-2]
        else:
            cut = (t_last - dt.timedelta(days=days)).isoformat()
            base = next((p for p in reversed(pts) if p[0] <= cut), None)
        if not base or base[1] in (None, 0):
            continue
        out[key] = round((last_v / base[1] - 1) * 100, 2) if mode == 'pct' else round((last_v - base[1]) * 100, 1)
        out[key + '_from'] = base[0]
    return out


# Share classes counted per company, with the weight that turns each class into the class whose
# price is used. Default: every class at 1 (e.g. Alphabet A, B and C; Meta A and B).
CLASS_WEIGHTS = {
    1067983: {'CommonClassAMember': 1, 'CommonClassBMember': 1 / 1500},   # Berkshire, in Class A equivalents
    1403161: {'CommonClassAMember': 1},   # Visa: Class A only; convertible B and C series left out
}


QUICK = False  # set by the 15-minute update: figures that change once a quarter at most are carried over, not read again


def shares(cik):
    """Shares outstanding from the company's latest SEC filing (cover page). Falls back to the
    diluted weighted-average count of the latest quarter when no cover-page count can be read."""
    today = dt.date.today()
    base = f'https://data.sec.gov/api/xbrl/companyconcept/CIK{cik:010d}'
    if cik not in CLASS_WEIGHTS:
        try:
            u = _sec(f'{base}/dei/EntityCommonStockSharesOutstanding.json')['units']['shares']
            last = max(x['filed'] for x in u)
            rows = [x for x in u if x['filed'] == last]
            end = max(x['end'] for x in rows)
            if (today - dt.date.fromisoformat(end)).days < 200:
                return sum({x['val'] for x in rows if x['end'] == end}), end, 'cover page shares outstanding'
        except Exception:
            pass
    time.sleep(0.15)
    try:
        return cover_by_class(cik)
    except Exception as e:
        C.log('Heatmap', f'CIK {cik}', 'warn', f'cover page by class unread: {type(e).__name__}: {e}')
    time.sleep(0.15)
    u = _sec(f'{base}/us-gaap/WeightedAverageNumberOfDilutedSharesOutstanding.json')['units']['shares']
    x = max(_quarters(u) or u, key=lambda x: (x['end'], x['filed']))
    return x['val'], x['end'], 'diluted weighted-average shares, latest quarter'


def cover_by_class(cik):
    """Read the share counts by class from the inline-XBRL cover page of the latest 10-Q or 10-K."""
    rec = _sec(f'https://data.sec.gov/submissions/CIK{cik:010d}.json')['filings']['recent']
    i = next(k for k, f in enumerate(rec['form']) if f in ('10-Q', '10-K'))
    url = (f"https://www.sec.gov/Archives/edgar/data/{cik}/{rec['accessionNumber'][i].replace('-', '')}/"
           f"{rec['primaryDocument'][i]}")
    time.sleep(0.15)
    h = C.http_get(url, tries=2, timeout=90, headers={'User-Agent': SEC_UA, 'Accept-Encoding': 'identity'}).decode('utf-8', 'replace')
    weights = CLASS_WEIGHTS.get(cik)
    total, seen = 0.0, set()
    for m in re.finditer(r'<ix:nonFraction[^>]*name="dei:EntityCommonStockSharesOutstanding"[^>]*>([^<]*)<', h):
        tag = m.group(0)
        ctx = re.search(r'contextRef="([^"]+)"', tag).group(1)
        cm = re.search(r'<xbrli:context id="' + re.escape(ctx) + r'".*?</xbrli:context>', h, re.S)
        mem = re.findall(r'>\s*(?:[\w-]+:)?(\w+Member)\s*<', cm.group(0)) if cm else []
        cls = mem[0] if mem else 'all'
        if cls in seen:
            continue
        seen.add(cls)
        sc = re.search(r'scale="(-?\d+)"', tag)
        val = float(m.group(1).replace(',', '')) * 10 ** int(sc.group(1) if sc else 0)
        w = (weights or {}).get(cls, 0 if weights else 1)
        total += val * w
    if not total:
        raise ValueError('no cover-page share counts')
    end = rec['reportDate'][i] or rec['filingDate'][i]
    basis = 'cover page shares outstanding, all classes' if not weights else (
        'cover page shares outstanding in Class A equivalents' if cik == 1067983 else 'cover page Class A shares outstanding')
    return round(total), end, basis


def _quarters(u):
    return [x for x in u if x.get('start') and
            80 <= (dt.date.fromisoformat(x['end']) - dt.date.fromisoformat(x['start'])).days <= 100]


def equities(prev):
    pc = {i['t']: i for i in (prev or {}).get('items', [])}
    items = []
    for t, sym, cik, name, sector in STOCKS:
        try:
            pts = closes(sym)
            try:
                if QUICK and t in pc:
                    sh, sh_end, sh_basis = pc[t]['shares'], pc[t]['shares_asof'], pc[t]['shares_basis']
                else:
                    sh, sh_end, sh_basis = shares(cik)
            except Exception as e:
                if t not in pc:
                    raise
                sh, sh_end, sh_basis = pc[t]['shares'], pc[t]['shares_asof'], pc[t]['shares_basis']
                C.log('Heatmap', t, 'warn', f'shares kept from last run: {e}')
            last_d, last_v = pts[-1]
            items.append({'t': t, 'name': name, 'sector': sector, 'symbol': sym, 'px': round(last_v, 2),
                          'asof': last_d, 'shares': sh, 'shares_asof': sh_end, 'shares_basis': sh_basis,
                          'cap': round(last_v * sh / 1e9, 1), **changes(pts)})
        except Exception as e:
            if t in pc:
                items.append(pc[t])
            C.log('Heatmap', t, 'FAILED', f'{type(e).__name__}: {e}')
        time.sleep(0.08 if QUICK else 0.25)
    items.sort(key=lambda i: -i['cap'])
    return {'items': items, 'asof': max((i['asof'] for i in items), default=None),
            'size': 'Market capitalisation: latest close x shares outstanding from the latest SEC filing',
            'src': 'Prices: Yahoo Finance. Shares: SEC EDGAR company filings. Sector groups assigned by this site.'}


# Pages of the Federal Reserve's H.10 release, which has an official noon rate for each day, quoted the same way round as Yahoo's
H10 = {'EUR': 'eu', 'JPY': 'ja', 'GBP': 'uk', 'CNY': 'ch', 'CAD': 'ca', 'AUD': 'al', 'MXN': 'mx', 'CHF': 'sz', 'INR': 'in', 'KRW': 'ko', 'BRL': 'bz',
       'SEK': 'sd', 'NOK': 'no', 'NZD': 'nz', 'SGD': 'si', 'ZAR': 'sf', 'HKD': 'hk'}


def mend(c, pts):
    """Put the Fed's noon rate in place of a past Yahoo close that is more than 1.5% away from it: Yahoo's daily close is
    sometimes the day's first quote or a stray one, which would make a 3, 6 or 12-month change wrong by as much."""
    if c not in H10:
        return pts
    try:
        t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', C.http_get(f'https://www.federalreserve.gov/releases/h10/hist/dat00_{H10[c]}.htm', tries=2).decode('utf-8', 'replace')))
        fed = {dt.datetime.strptime(d.title(), '%d-%b-%y').date().isoformat(): float(v) for d, v in re.findall(r'(\d{1,2}-[A-Za-z]{3}-\d{2}) (\d+\.\d+)', t)}
    except Exception as e:
        C.log('Heatmap', f'{c} H.10', 'review', f'closes not compared with the Fed: {type(e).__name__}')
        return pts
    return [[d, fed[d]] if d in fed and v and i < len(pts) - 1 and abs(v / fed[d] - 1) > 0.015 else [d, v] for i, (d, v) in enumerate(pts)]


def fx(prev):
    pc = {i['c']: i for i in (prev or {}).get('items', [])}
    vol, survey = fx_turnover(prev)
    items = []
    for c, name, sym, usd_per in FX:
        try:
            pts = mend(c, closes(sym))
            # move of the currency against the US dollar (positive = currency stronger)
            pts_c = [[d, v if usd_per else 1 / v] for d, v in pts if v]
            items.append({'c': c, 'name': name, 'symbol': sym, 'px': round(pts[-1][1], 4),
                          'asof': pts[-1][0], 'vol': vol.get(c), **changes(pts_c)})
        except Exception as e:
            if c in pc:
                items.append(pc[c])
            C.log('Heatmap', c, 'FAILED', f'{type(e).__name__}: {e}')
        time.sleep(0.08 if QUICK else 0.25)
    return {'items': items, 'asof': max((i['asof'] for i in items), default=None), 'survey': survey,
            'size': 'Average daily turnover against the US dollar (spot, forwards, FX swaps and options), North America',
            'src': f'Prices: Yahoo Finance; where a past close is more than 1.5% from the Federal Reserve\'s noon rate that day, the Fed\'s rate is used. Turnover: {survey}, Federal Reserve Bank of New York.'}


def fx_turnover(prev):
    """Average daily volume by currency pair vs USD from the latest NY Fed FX Committee survey."""
    if QUICK and (prev or {}).get('items'):
        return {i['c']: i.get('vol') for i in prev['items']}, prev['survey']
    try:
        import openpyxl
        page = C.http_get('https://www.newyorkfed.org/fxc/volumesurvey').decode('utf-8', 'replace')
        links = re.findall(r'href="(/medialibrary/[^"]*?(apr|oct)fxsurvey(\d{4})xlsx?\.xlsx)"', page, re.I)
        if not links:
            raise ValueError('no survey workbook link')
        best = max(links, key=lambda m: (int(m[2]), m[1].lower() == 'oct'))
        survey = f"North American FX Committee turnover survey, {'April' if best[1].lower() == 'apr' else 'October'} {best[2]}"
        wb = openpyxl.load_workbook(io.BytesIO(C.http_get('https://www.newyorkfed.org' + best[0], timeout=60)),
                                    data_only=True, read_only=True)
        vol = {}
        for sheet in ('2.A', '2.B', '2.C', '2.D'):   # spot, outright forwards, FX swaps, options
            block = False
            for row in wb[sheet].iter_rows(values_only=True):
                lab = (row[0] or '').strip() if isinstance(row[0], str) else ''
                if lab.upper().endswith('VERSUS'):
                    block = lab.upper().startswith('U.S. DOLLAR')
                    continue
                if block and lab in FX_SURVEY_ROWS and isinstance(row[5], (int, float)):
                    vol[FX_SURVEY_ROWS[lab]] = vol.get(FX_SURVEY_ROWS[lab], 0) + row[5]
        if len(vol) < 10:
            raise ValueError(f'only {len(vol)} pairs parsed')
        C.log('Heatmap', 'FX turnover', 'ok', survey)
        return vol, survey
    except Exception as e:
        C.log('Heatmap', 'FX turnover', 'FAILED', f'{type(e).__name__}: {e}')
        p = prev or {}
        return {i['c']: i.get('vol') for i in p.get('items', [])}, p.get('survey', 'FX Committee turnover survey')


def dollar(prev):
    """The dollar itself: the ICE dollar index, and rupees per dollar. Up means a stronger dollar."""
    pc = {i['c']: i for i in prev or []}
    out = []
    for c, name, sym in (('DXY', 'US dollar index (ICE)', 'DX-Y.NYB'), ('USD/INR', 'Indian rupees per US dollar', 'INR=X')):
        try:
            pts = closes(sym)
            out.append({'c': c, 'name': name, 'symbol': sym, 'px': round(pts[-1][1], 4), 'asof': pts[-1][0], **changes(pts)})
        except Exception as e:
            if c in pc:
                out.append(pc[c])
            C.log('Heatmap', c, 'FAILED', f'{type(e).__name__}: {e}')
    return out


def world(prev):
    pc = {i['symbol']: i for i in (prev or {}).get('items', [])}
    items = []
    for sym, lab, name, country, region in WORLD:
        try:
            pts = closes(sym)
            if len(pts) < 30:
                raise ValueError(f'only {len(pts)} closes')
            items.append({'symbol': sym, 't': lab, 'name': name, 'country': country, 'region': region,
                          'px': round(pts[-1][1], 2), 'asof': pts[-1][0], **changes(pts)})
        except Exception as e:
            if sym in pc:
                items.append(pc[sym])
            C.log('Heatmap', lab, 'FAILED', f'{type(e).__name__}: {e}')
        time.sleep(0.08 if QUICK else 0.25)
    return {'items': items, 'asof': max((i['asof'] for i in items), default=None),
            'size': 'Equal tiles: there is no free, comparable daily source for each market\'s total value',
            'src': 'Index closes: Yahoo Finance (unofficial), local currency, price indexes without dividends.'}


def sectors(prev):
    pc = {i['t']: i for i in (prev or {}).get('items', [])}
    items = []
    for sym, name in SECTORS:
        try:
            pts = closes(sym, vol=True)
            last20 = [p for p in (pts[:-1] if sym in C.OPEN else pts)[-20:] if p[2]]  # whole sessions only
            tv = sum(p[1] * p[2] for p in last20) / len(last20) / 1e6 if last20 else None
            items.append({'t': sym, 'name': name, 'px': round(pts[-1][1], 2), 'asof': pts[-1][0],
                          'tv': round(tv, 1) if tv else None, **changes([p[:2] for p in pts])})
        except Exception as e:
            if sym in pc:
                items.append(pc[sym])
            C.log('Heatmap', sym, 'FAILED', f'{type(e).__name__}: {e}')
        time.sleep(0.08 if QUICK else 0.25)
    return {'items': items, 'asof': max((i['asof'] for i in items), default=None),
            'size': 'Average daily value traded in each sector fund over the last 20 sessions (close x volume, calculated)',
            'src': 'Select Sector SPDR funds (each holds one S&P 500 sector), daily closes and volumes from Yahoo Finance (unofficial).'}


def last_quote(sym):
    url = f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range=1d&interval=1d'
    return C.get_json(url, tries=2, timeout=30)['chart']['result'][0]['meta'].get('regularMarketPrice')


def by_contract(sym, px):
    """Daily closes of the single contract behind a front-month symbol that Yahoo keeps no history for: the
    nearest one whose latest close or last quote equals the front-month price. The two differ after settlement,
    when the daily close is the settlement price and the front month still shows the last trade."""
    root, exch, months = CONTRACTS[sym]
    today = dt.date.today()
    names = [(y, m) for y in (today.year, today.year + 1) for m in sorted(months) if (y, m) >= (today.year, today.month)]
    for y, m in names[:6]:
        try:
            pts = closes(f'{root}{months[m]}{y % 100:02d}.{exch}')
        except Exception:
            continue
        same = lambda v: v and abs(v / px - 1) < 0.001  # noqa: E731
        if len(pts) >= 30 and (same(pts[-1][1]) or same(last_quote(f'{root}{months[m]}{y % 100:02d}.{exch}'))):
            return pts, f'{months[m]}{y % 100:02d}'
    raise ValueError(f'no single contract matches the front-month price {px}')


ROLLS = {'CL=F': 'CL', 'BZ=F': 'BZ', 'NG=F': 'NG', 'HO=F': 'HO', 'RB=F': 'RB'}  # energy: a contract for every month


def one_contract_day(sym, last):
    """The 1-day move of an energy future on the day the front month changes. The front-month history then has today's price
    of the new contract next to yesterday's of the old one, so the move is read off the new contract alone. None on other days."""
    today, best = dt.date.today(), None
    for k in range(4):
        y, m = today.year + (today.month - 1 + k) // 12, (today.month - 1 + k) % 12 + 1
        try:
            pts = closes(f"{ROLLS[sym]}{'FGHJKMNQUVXZ'[m - 1]}{y % 100:02d}.NYM", '1mo')
        except Exception:
            continue
        if len(pts) > 1 and pts[-1][0] == last[-1][0] and (best is None or abs(pts[-1][1] - last[-1][1]) < abs(best[-1][1] - last[-1][1])):
            best = pts
    if not best or abs(best[-1][1] / last[-1][1] - 1) > 0.005 or best[-2][0] != last[-2][0] or abs(best[-2][1] / last[-2][1] - 1) < 0.0005:
        return None
    return round((best[-1][1] / best[-2][1] - 1) * 100, 2)


def commodities(prev):
    pc = {i['symbol']: i for i in (prev or {}).get('items', [])}
    items = []
    for sym, lab, name, group, unit in COMMODITIES:
        try:
            pts, contract = closes(sym), None
            if len(pts) < 30 and pts and sym in CONTRACTS:
                pts, contract = by_contract(sym, pts[-1][1])
            # thinly traded contracts: an intraday print can be one small trade, so use settlements only
            if sym in THIN and pts and pts[-1][0] >= dt.date.today().isoformat():
                pts = pts[:-1]
            if len(pts) < 30:
                raise ValueError(f'only {len(pts)} closes')
            moves = changes(pts)
            if sym in ROLLS and 'd1' in moves and (own := one_contract_day(sym, pts)) is not None:
                moves['d1'] = own
            items.append({'symbol': sym, 't': lab, 'name': name, 'group': group, 'unit': unit, 'thin': sym in THIN,
                          'px': round(pts[-1][1], 4), 'asof': pts[-1][0], **({'contract': contract} if contract else {}), **moves})
        except Exception as e:
            if sym in pc:
                items.append(pc[sym])
            C.log('Heatmap', lab, 'FAILED', f'{type(e).__name__}: {e}')
        time.sleep(0.08 if QUICK else 0.25)
    return {'items': items, 'asof': max((i['asof'] for i in items), default=None),
            'size': 'Equal tiles, grouped by type',
            'src': 'Front-month futures, daily settlement or last price, from Yahoo Finance (unofficial). The front month rolls to the next contract near expiry, so 3, 6 and 12-month moves mix contracts; the 1-day move of an energy future compares one contract with itself. Cocoa is the exception: Yahoo keeps no front-month history for it, so its moves follow the one contract that is now nearest.'}


def outlook_quotes(prev):
    """Today's level for the measures on the 2027 outlook tab that no other page carries."""
    pc = {i['c']: i for i in prev or []}
    out = []
    for c, name, sym in (('STOXX600', 'STOXX Europe 600', '^STOXX'), ('CSI300', 'CSI 300', '000300.SS'),
                         ('USD/ARS', 'Argentine pesos per US dollar, official', 'ARS=X'), ('BTC', 'Bitcoin, US dollars', 'BTC-USD')):
        try:
            pts = closes(sym, '1mo')
            if not pts and c in pc:  # its market is open and Yahoo has no earlier day: the last close stands
                out.append(pc[c])
                continue
            out.append({'c': c, 'name': name, 'symbol': sym, 'px': round(pts[-1][1], 2), 'asof': pts[-1][0]})
        except Exception as e:
            if c in pc:
                out.append(pc[c])
            C.log('Heatmap', c, 'FAILED', f'{type(e).__name__}: {e}')
    return out


def build(prev):
    prev = prev or {}
    out = {'equities': equities(prev.get('equities')), 'forex': fx(prev.get('forex')),
            'world': world(prev.get('world')), 'sectors': sectors(prev.get('sectors')),
            'commodities': commodities(prev.get('commodities')),
            'dollar': dollar(prev.get('dollar')), 'outlook': outlook_quotes(prev.get('outlook'))}
    for g in out.values():  # which prices are running ones, from a market that was still open
        items = g['items'] if isinstance(g, dict) else g
        for i in items:
            i.pop('open', None)
            if (i.get('symbol') or i.get('t')) in C.OPEN:
                i['open'] = True
        if isinstance(g, dict):
            g['open'] = sum('open' in i for i in items)
    return out
