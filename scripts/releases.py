"""When every source publishes, and a watcher that fetches each release as soon as it is out.

  python scripts/releases.py               write site/data/releases.json (the timetable on the Data sources page)
  python scripts/releases.py due 90        what was published in the last 90 minutes
  python scripts/releases.py watch 330     run for 330 minutes: fetch, check, save and publish each release as it comes out

Dates come from the publishers' own calendars. Where a publisher has none that can be read, the date follows its stated rule
("every Thursday"), and the timetable says so. Where there is no fixed time at all, the timetable says that too.
"""
import datetime as dt
import html
import json
import os
import re
import subprocess
import sys
import time
from zoneinfo import ZoneInfo

import common as C
import keep_newer

UTC = dt.timezone.utc
NY, LON, BER, IND, PAR, TOK = (ZoneInfo(z) for z in ('America/New_York', 'Europe/London', 'Europe/Berlin', 'Asia/Kolkata', 'Europe/Paris', 'Asia/Tokyo'))
OUT = os.path.join(C.ROOT, 'site', 'data', 'releases.json')
KEEP = os.path.join(C.ROOT, 'archive', 'release_calendars.json')  # the last good copy of each calendar
LOG = os.path.join(C.ROOT, 'archive', 'release_log.csv')
UA = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
TRIES = (1, 5, 12, 25, 45, 90, 120, 180, 300)  # minutes after the release: FRED can take two hours to pass a figure on
MON, TUE, WED, THU, FRI = range(5)

# ---- the timetable ----
# (name, place, pages, source, zone, time, how, groups)
# how: ('fed', title) ('ny', title) ('bea', title) ('census', title) ('ons', title) ('eu', title): a regular expression on the publisher's calendar
#      ('fomc',) ('mpc',): the meeting dates on the Fed's and the Bank of England's pages
#      ('mospi', kind): the ministry's calendar for 2026-27, copied below    ('week', day)    ('work',) every working day
#      ('month', day): that day of the month or the next working day         ('free', words): no fixed time
# groups: the parts of fetch_data.py that hold it; 'india:prices' runs one part of a country's data
R = [
    # United States
    ('Jobs report: payrolls, unemployment, pay', 'US', 'Economy: Labour', 'Bureau of Labor Statistics', NY, '08:30', ('bls', r'^Employment Situation|^Employment Cost Index'), 'fred'),
    ('Consumer prices (CPI)', 'US', 'Economy: Inflation', 'Bureau of Labor Statistics', NY, '08:30', ('bls', r'^Consumer Price Index'), 'fred'),
    ('Producer prices (PPI)', 'US', 'Economy: Inflation', 'Bureau of Labor Statistics', NY, '08:30', ('bls', r'^Producer Price Index'), 'fred'),
    ('Job openings (JOLTS)', 'US', 'Economy: Labour', 'Bureau of Labor Statistics', NY, '10:00', ('bls', r'^Job Openings'), 'fred'),
    ('Productivity and labour costs', 'US', 'Economy: Labour', 'Bureau of Labor Statistics', NY, '08:30', ('bls', r'^Productivity and Costs'), 'fred'),
    ('Unemployment by state', 'US', 'States', 'Bureau of Labor Statistics', NY, '10:00', ('bls', r'^State Employment'), 'fred,states'),
    ('Jobless claims', 'US', 'Economy: Labour', 'Department of Labor', NY, '08:30', ('week', THU), 'fred'),
    ('GDP, profits and state GDP', 'US', 'Economy: Growth, GDP by industry; States', 'Bureau of Economic Analysis', NY, '08:30', ('bea', r'^GDP'), 'fred,industry,states'),
    ('Personal income, spending and PCE prices', 'US', 'Economy: Consumer, Inflation', 'Bureau of Economic Analysis', NY, '08:30', ('bea', r'^Personal Income and Outlays'), 'fred'),
    ('Balance of payments', 'US', 'Balance of payments and trade', 'Bureau of Economic Analysis', NY, '08:30', ('bea', r'^U\.?S\.? International Transactions'), 'fred'),
    ('Trade in goods and services, by partner and product', 'US', 'Balance of payments and trade; Global trade', 'Census Bureau and BEA', NY, '08:30', ('census', r'^U\.S\. International Trade in Goods and Services'), 'fred,trade'),
    ('Retail sales', 'US', 'Economy: Consumer', 'Census Bureau', NY, '08:30', ('census', r'^Advance Monthly Sales for Retail'), 'fred'),
    ('Housing starts and permits', 'US', 'Economy: Housing', 'Census Bureau', NY, '08:30', ('census', r'^New Residential Construction'), 'fred'),
    ('New home sales', 'US', 'Economy: Housing', 'Census Bureau', NY, '10:00', ('census', r'^New Residential Sales'), 'fred'),
    ('Durable goods orders', 'US', 'Economy: Business', 'Census Bureau', NY, '08:30', ('census', r'^Advance Report on Durable Goods'), 'fred'),
    ('Factory orders and inventories', 'US', 'Economy: Business', 'Census Bureau', NY, '10:00', ('census', r'Manufacturers\' Shipments, Inventories and Orders$|^Manufacturing and Trade'), 'fred'),
    ('Construction spending', 'US', 'Economy: Business', 'Census Bureau', NY, '10:00', ('census', r'^Construction Spending'), 'fred'),
    ('Existing home sales', 'US', 'Economy: Housing', 'National Association of Realtors', NY, '10:00', ('ny', r'^NAR Existing Home Sales'), 'fred'),
    ('Consumer sentiment', 'US', 'Economy: Consumer', 'University of Michigan', NY, '10:00', ('ny', r'^Michigan Consumer Survey'), 'fred'),
    ('Factory surveys: New York and Philadelphia', 'US', 'Economy: Business', 'New York and Philadelphia Feds', NY, '08:30', ('ny', r'^Empire State|^Philadelphia Fed Manufacturing'), 'fred'),
    ('Factory survey: Dallas', 'US', 'Economy: Business', 'Dallas Fed', NY, '10:30', ('ny', r'^Dallas Fed Manufacturing'), 'fred'),
    ('Industrial production', 'US', 'Economy: Growth', 'Federal Reserve G.17', NY, '09:15', ('fed', r'^G\.17'), 'fred'),
    ('Consumer credit', 'US', 'Banking', 'Federal Reserve G.19', NY, '15:00', ('fed', r'^G\.19'), 'fred,bank'),
    ('Bank loans and deposits', 'US', 'Banking', 'Federal Reserve H.8', NY, '16:15', ('fed', r'^H\.8'), 'fred,bank'),
    ('Money supply', 'US', 'Liquidity', 'Federal Reserve H.6', NY, '13:00', ('fed', r'^H\.6'), 'fred'),
    ('The Fed\'s balance sheet and bank reserves', 'US', 'Liquidity', 'Federal Reserve H.4.1', NY, '16:30', ('fed', r'^H\.4\.1'), 'fred'),
    ('Household wealth and debts of every sector', 'US', 'Banking: Household wealth; Federal fiscal and debt', 'Federal Reserve Z.1', NY, '12:00', ('fed', r'^Z\.1'), 'fred,bank'),
    ('Treasury yields', 'US', 'Rates and credit', 'Federal Reserve H.15 and US Treasury', NY, '16:15', ('fed', r'^H\.15'), 'fred'),
    ('The Fed\'s decision and projections', 'US', 'Rates and credit; Economy: Fed projections', 'Federal Reserve', NY, '14:00', ('fomc',), 'fred,sep,worldrates'),
    ('Overnight rates (SOFR and the Fed funds rate)', 'US', 'Rates and credit; Liquidity', 'New York Fed', NY, '09:00', ('work',), 'fred'),
    ('Mortgage rates', 'US', 'Economy: Housing', 'Freddie Mac', NY, '12:00', ('week', THU), 'fred'),
    ('Oil, gasoline and refinery weekly report', 'US', 'Oil and gas', 'Energy Information Administration', NY, '10:30', ('eia',), 'oil'),
    ('Natural gas in storage', 'US', 'Oil and gas', 'Energy Information Administration', NY, '10:30', ('week', THU), 'oil'),
    ('Power plants, planned units, electricity output, sales and prices', 'US', 'Power and utilities', 'Energy Information Administration', NY, None, ('free', 'monthly, near the end of the month; the site looks every day'), 'power'),
    ('Utilities, power rates, outages and output by plant', 'US', 'Power and utilities', 'Energy Information Administration', NY, None, ('free', 'once a year, in the autumn; the site looks every day'), 'power'),
    ('Federal receipts, spending and deficit', 'US', 'Federal fiscal and debt', 'US Treasury, Monthly Treasury Statement', NY, '14:00', ('month8',), 'treasury'),
    ('Debt to the penny', 'US', 'Federal fiscal and debt', 'US Treasury', NY, '15:30', ('work',), 'treasury'),
    ('Credit spreads', 'US', 'Rates and credit', 'ICE BofA indexes, via FRED', NY, '09:30', ('work',), 'fred'),
    ('Bank results', 'US', 'Banking', 'FDIC call reports', NY, None, ('free', 'about two months after each quarter; the site looks every evening'), 'bank'),
    ('Household debt and late payments', 'US', 'Banking: Credit cards, Asset quality', 'New York Fed', NY, None, ('free', 'about six weeks after each quarter; the site looks every evening'), 'bank'),
    ('State population, income and finances', 'US', 'Demographics; States', 'Census Bureau', NY, None, ('free', 'once a year, on a date set each year; the site looks every evening'), 'states,demo'),
    # United Kingdom
    ('Consumer and producer prices', 'UK', 'Economy: Inflation', 'Office for National Statistics', LON, '07:00', ('ons', r'^Consumer price inflation, UK: [^:]*\d{4}$'), 'uk'),
    ('Monthly GDP, output and trade', 'UK', 'Economy: Growth, Services; Balance of payments and trade', 'Office for National Statistics', LON, '07:00', ('ons', r'^GDP monthly estimate, UK: [^:]*\d{4}$'), 'uk'),
    ('Quarterly GDP', 'UK', 'Economy: Growth', 'Office for National Statistics', LON, '07:00', ('ons', r'^GDP (first )?quarterly (estimate|national accounts), UK: .*\d{4}$|^Quarterly national accounts'), 'uk'),
    ('Jobs, pay and unemployment', 'UK', 'Economy: Labour', 'Office for National Statistics', LON, '07:00', ('ons', r'^UK Labour Market'), 'uk'),
    ('Retail sales', 'UK', 'Economy: Consumer', 'Office for National Statistics', LON, '07:00', ('ons', r'^Retail Sales; Great Britain[:,] .*\d{4}$'), 'uk'),
    ('Public finances', 'UK', 'Public finances and debt', 'Office for National Statistics', LON, '07:00', ('ons', r'^Public sector finances, UK: [^:]*\d{4}$'), 'uk'),
    ('Rents and house prices', 'UK', 'Economy: Housing', 'Office for National Statistics and HM Land Registry', LON, '09:30', ('ons', r'^Private rent and house prices'), 'uk'),
    ('Business investment', 'UK', 'Economy: Business', 'Office for National Statistics', LON, '09:30', ('ons', r'^Business investment in the UK'), 'uk'),
    ('Balance of payments', 'UK', 'Balance of payments and trade', 'Office for National Statistics', LON, '07:00', ('ons', r'^Balance of payments, UK'), 'uk'),
    ('The Bank of England\'s decision', 'UK', 'Rates and credit; Economy: Bank of England', 'Bank of England', LON, '12:00', ('mpc',), 'uk,worldrates'),
    ('Homes taken back by lenders', 'UK', 'Banking: Mortgages', 'Ministry of Justice', LON, None, ('free', 'the second week of February, May, August and November; the site looks every evening'), 'uk'),
    ('House prices against pay', 'UK', 'Banking: Mortgages', 'Office for National Statistics', LON, None, ('free', 'once a year, in March; the site looks every evening'), 'uk'),
    ('Mortgages, lending, deposits and money', 'UK', 'Banking; Liquidity', 'Bank of England, Money and Credit', LON, '09:30', ('monthend',), 'uk'),
    ('Gilt yields', 'UK', 'Rates and credit', 'Bank of England', LON, '12:30', ('work',), 'uk'),
    ('Energy, fuel use, vehicles, benefits and tax statistics', 'UK', 'Energy flows; Oil and gas; Power and utilities; Economy: Autos, Health', 'UK government departments', LON, '09:30', ('week', THU), 'uk'),
    # Germany
    ('First estimate of inflation', 'Germany', 'Economy: Inflation', 'Eurostat', BER, '11:00', ('eu', r'^Flash estimate inflation'), 'germany'),
    ('Inflation, all items', 'Germany', 'Economy: Inflation', 'Eurostat', BER, '11:00', ('eu', r'^Inflation \(HICP\)'), 'germany'),
    ('GDP and employment', 'Germany', 'Economy: Growth, GDP by industry, Labour', 'Eurostat', BER, '11:00', ('eu', r'GDP'), 'germany'),
    ('Unemployment', 'Germany', 'Economy: Labour', 'Eurostat', BER, '11:00', ('eu', r'^Unemployment$'), 'germany'),
    ('Factory output', 'Germany', 'Economy: Factories and exports', 'Eurostat', BER, '11:00', ('eu', r'^Industrial production'), 'germany'),
    ('Producer prices', 'Germany', 'Economy: Inflation', 'Eurostat', BER, '11:00', ('eu', r'^Industrial producer prices'), 'germany'),
    ('Retail sales', 'Germany', 'Economy: Consumer', 'Eurostat', BER, '11:00', ('eu', r'^Retail trade'), 'germany'),
    ('Trade in goods', 'Germany', 'Economy: Factories and exports; Balance of payments and trade', 'Eurostat', BER, '11:00', ('eu', r'^International trade in goods'), 'germany'),
    ('Construction and building permits', 'Germany', 'Economy: Housing', 'Eurostat', BER, '11:00', ('eu', r'^Production in construction|^Building permits'), 'germany'),
    ('Balance of payments', 'Germany', 'Balance of payments and trade', 'Eurostat', BER, '11:00', ('eu', r'^Balance of payments$'), 'germany'),
    ('Monthly current account, goods trade by country and product, energy suppliers', 'Germany', 'Balance of payments and trade', 'Bundesbank, Federal Statistical Office through DBnomics, Eurostat', BER, None, ('free', 'monthly, without a published hour for these files; the site looks every evening'), 'germany'),
    ('Bundesbank forecasts of growth, inflation and unemployment', 'Germany', 'Economy: Bundesbank forecasts', 'European Central Bank', BER, None, ('free', 'June and December; the figures for single countries follow the euro area forecast by about two weeks, without a published hour; the site looks every evening'), 'germany'),
    ('Bank lending, deposits and what banks charge and pay', 'Germany', 'Banking; Rates and credit', 'European Central Bank and Bundesbank', BER, None, ('free', 'monthly, about five weeks after the month ends; the site looks every evening'), 'germany'),
    ('House prices', 'Germany', 'Economy: Housing', 'Eurostat', BER, '11:00', ('eu', r'^House price index'), 'germany'),
    ('Business and consumer confidence', 'Germany', 'Economy: Business, Consumer', 'European Commission', BER, '11:00', ('eu', r'^Economic Sentiment Indicator'), 'germany'),
    ('Government debt and deficit', 'Germany', 'Public finances and debt; Economy: Growth', 'Eurostat', BER, '11:00', ('eu', r'^Government (debt|deficit)'), 'germany'),
    ('Electricity, gas, oil and energy balances', 'Germany', 'Power and utilities; Oil and gas; Energy flows', 'Eurostat', BER, None, ('free', 'monthly to yearly, without a published hour; the site looks every evening'), 'germany'),
    ('State budgets, population, income and jobs by state', 'Germany', 'Demographics; States', 'Eurostat, the Bundesbank and the Federal Statistical Office', BER, None, ('free', 'quarterly or once a year, without a published hour; the site looks every evening'), 'germany'),
    ('Federal budget results and the debt brake', 'Germany', 'Public finances and debt: Budgeted vs actual, Debt brake', 'Federal Court of Audit and the Bundestag', BER, None, ('free', 'once a year: the budget in November or December, the audited result in December; added by hand from the documents'), 'germany'),
    # India
    ('Consumer prices', 'India', 'Economy: Inflation, Monsoon and food', 'Ministry of Statistics', IND, '16:00', ('mospi', 'cpi'), 'india:newprices,national,oecd'),
    ('Industrial output', 'India', 'Economy: GDP by industry', 'Ministry of Statistics', IND, '16:00', ('mospi', 'iip'), 'india:industry'),
    ('GDP', 'India', 'Economy: Growth', 'Ministry of Statistics', IND, '16:00', ('mospi', 'gdp'), 'india:national'),
    ('Jobs survey', 'India', 'Economy: Labour', 'Ministry of Statistics', IND, '16:00', ('mospi', 'plfs'), 'india:jobs'),
    ('Wholesale prices', 'India', 'Economy: Inflation', 'Ministry of Commerce and Industry', IND, '12:00', ('month', 14), 'india:newprices,rbi'),
    ('Trade in goods', 'India', 'Balance of payments and trade', 'Ministry of Commerce and Industry', IND, '17:30', ('month', 15), 'india:external,rbi'),
    ('Reserves, bank credit and deposits, weekly', 'India', 'Liquidity; Rates and credit', 'Reserve Bank of India', IND, '17:00', ('week', FRI), 'india:rbi'),
    ('Central government accounts', 'India', 'Public finances and debt', 'Controller General of Accounts', IND, '16:00', ('lastday',), 'india:cga'),
    ('The Reserve Bank\'s decision', 'India', 'Rates and credit', 'Reserve Bank of India', IND, None, ('free', 'at 10:00 in India on decision days, about six a year; the site looks every evening'), 'india:policy'),
    ('Government bond auctions', 'India', 'Rates and credit', 'Reserve Bank of India', IND, '16:00', ('week', FRI), 'india:auctions'),
    ('Vehicles, state accounts, bank tables and surveys', 'India', 'Economy: Autos; States; Banking', 'Ministries, the Reserve Bank and the audit office', IND, None, ('free', 'monthly to yearly, without a published hour; the site looks every one to thirty days'), 'india'),
    ('Power station output, need and supply, coal stocks and capacity', 'India', 'Power and utilities', 'Central Electricity Authority and Grid India, through the India Data Portal', IND, None, ('free', 'daily and monthly reports, passed on in batches a few weeks later; the site looks every day'), 'india'),
    ('Farm, power, travel and firm statistics', 'India', 'Economy: Farms, Energy, Travel, Business', 'data.gov.in', IND, None, ('free', 'monthly or later, without a published hour; the site looks every day'), ''),
    # Japan
    ('Consumer prices', 'Japan', 'Economy: Inflation', 'Statistics Bureau of Japan', TOK, None, ('free', 'at 8:30 in Tokyo on a Friday around the 20th of the month; the site looks every evening'), 'japan'),
    ('Jobs, factory output and shop sales', 'Japan', 'Economy: Labour, Factories and exports, Consumer', 'Statistics Bureau of Japan and the ministries', TOK, None, ('free', 'in the last days of the month; the site looks every evening'), 'japan'),
    ('GDP', 'Japan', 'Economy: Growth, Factories and exports', 'Cabinet Office', TOK, None, ('free', 'at 8:50 in Tokyo about six weeks after each quarter, with a second estimate three weeks later; the site looks every evening'), 'japan'),
    ('Tankan survey of firms', 'Japan', 'Economy: Factories and exports, Business', 'Bank of Japan', TOK, None, ('free', 'at 8:50 in Tokyo at the start of April, July and October and in mid-December; the site looks every evening'), 'japan'),
    ('Pay, household spending, balance of payments and producer prices', 'Japan', 'Economy: Labour, Consumer, Inflation; Balance of payments and trade', 'Labour ministry, Statistics Bureau of Japan, Bank of Japan and Ministry of Finance', TOK, None, ('free', 'in the first half of the month; the site looks every evening'), 'japan'),
    ('Exports and imports of goods', 'Japan', 'Economy: Factories and exports; Balance of payments and trade', 'Ministry of Finance, Japan Customs', TOK, None, ('free', 'at 8:50 in Tokyo around the 20th of the month, with products by country about ten days later; the site looks every evening'), 'japan'),
    ('Currency interventions and foreign reserves', 'Japan', 'Balance of payments and trade: The yen', 'Ministry of Finance', TOK, None, ('free', 'at the end of each month and early in the next; the days of each intervention once a quarter; the site looks every evening'), 'japan'),
    ('Wealth held abroad', 'Japan', 'Balance of payments and trade: Income and wealth abroad', 'Ministry of Finance', TOK, None, ('free', 'quarterly, about ten weeks after the quarter; the yearly figures in May; the site looks every evening'), 'japan'),
    ('Government bond yields', 'Japan', 'Economy: Housing', 'Ministry of Finance', TOK, None, ('free', 'every working day; the site looks every evening'), 'japan'),
    ('Population, births, deaths and migration', 'Japan', 'Demographics', 'Statistics Bureau of Japan and the labour ministry', TOK, None, ('free', 'monthly estimates around the 20th; figures by prefecture once a year; the site looks every evening'), 'japan'),
    ('Government debt, tax receipts and treasury payments', 'Japan', 'Public finances and debt: Budget, Debt', 'Bank of Japan and Ministry of Finance', TOK, None, ('free', 'every month: receipts early in the next month, debt somewhat later; the site looks every evening'), 'japan'),
    ('Who holds government bonds', 'Japan', 'Public finances and debt: Debt', 'Bank of Japan', TOK, None, ('free', 'at 8:50 in Tokyo in the second half of March, June, September and December; the site looks every evening'), 'japan'),
    ('Budgets, results and the accounts of all levels of government', 'Japan', 'Public finances and debt', 'Ministry of Finance and Cabinet Office', TOK, None, ('free', 'the draft budget in late December, results in the summer and the government accounts in December; the draft budget is copied by hand'), 'japan'),
    ('Yearly accounts, energy and cars on the road', 'Japan', 'Economy: GDP by industry, Energy, Autos', 'Cabinet Office, US Energy Information Administration and the land ministry', TOK, None, ('free', 'once a year, the yearly accounts in December; the site looks every evening'), 'japan'),
    # The world
    ('Share prices, currencies, gold, metals, oil and grains', 'Global markets', 'Equities; World indexes; Commodities; Forex', 'Yahoo Finance', NY, None, ('free', 'every 15 minutes in US trading hours; daily closes after 17:00 in New York'), 'markets'),
    ('Futures curves for oil and gas', 'Global markets', 'Energy', 'Yahoo Finance, NYMEX and ICE closes', NY, '18:00', ('work',), 'futures,energy,markets'),
    ('10-year yields', 'Global markets', 'Rates', 'National central banks and OECD', NY, None, ('free', 'daily for the large markets, monthly for the rest; the site looks every evening'), 'worldrates'),
    ('Policy rates of 18 central banks', 'Global markets', 'Rates', 'Bank for International Settlements', NY, None, ('free', 'weekly, a few days behind each decision; the site looks every evening'), 'worldrates'),
    ('Neutral rate (r*)', 'Global markets', 'Neutral rate (r*)', 'Central banks', NY, None, ('free', 'when each central bank updates its estimate; the US models follow each quarter\'s GDP'), 'rstar'),
    ('Ships through straits and canals', 'Global markets', 'Global trade: Transport', 'IMF PortWatch', NY, '09:00', ('week', TUE), 'transport'),
    ('Freight rates', 'Global markets', 'Global trade: Transport', 'Shanghai Shipping Exchange and Freightos', NY, None, ('free', 'weekly, on Fridays in China; the site looks every evening'), 'transport'),
    ('Oil, metal and grain stocks', 'Global markets', 'Commodities', 'JODI, USDA and USGS', NY, None, ('free', 'monthly to yearly; the site looks every evening'), 'inventories'),
    ('World Economic Outlook', 'Global markets', 'Overlay lab: major economies compared', 'International Monetary Fund', NY, None, ('free', 'each April and October, with updates in January and July'), 'world'),
    ('Country risk premiums and long-run stock returns', 'Global markets', 'Country risk premiums; Long-run stock returns', 'Aswath Damodaran; Hendrik Bessembinder', NY, None, ('free', 'once or twice a year, when the authors update their files'), 'lessons'),
]
# from the ministry's Advance Release Calendar for 2026-27 (updated to November 2026); a holiday moves a release to the next working day
MOSPI = {'cpi': ['2027-01-12', '2027-02-12', '2027-03-12'], 'iip': ['2026-12-28', '2027-01-28', '2027-02-28', '2027-03-28'],
         'gdp': ['2027-01-07', '2027-02-26'], 'plfs': ['2027-01-15', '2027-02-10', '2027-02-15', '2027-03-15']}
MOSPI_RULE = {'cpi': 12, 'iip': 28, 'plfs': 15}  # after the dates above run out
CAL = {'bls': 'Bureau of Labor Statistics schedule', 'eia': 'Energy Information Administration schedule', 'fed': 'Federal Reserve calendar', 'ny': 'New York Fed calendar of US releases', 'bea': 'BEA schedule', 'census': 'Census Bureau calendar', 'ons': 'ONS release calendar', 'eu': 'Eurostat release calendar',
       'fomc': 'Federal Reserve meeting calendar', 'mpc': 'Bank of England meeting dates', 'mospi': 'Ministry of Statistics calendar for 2026-27'}


# ---- the publishers' calendars: each gives [[title, time in UTC]] ----
def get(u):
    return C.http_get(u, headers=UA, timeout=40, tries=2).decode('utf-8', 'replace')


def text(s):
    s = re.sub(r'(?s)<(script|style).*?</\1>', '', s)
    return [x for x in (re.sub(r'\s+', ' ', html.unescape(p)).strip() for p in re.sub(r'<[^>]+>', '\n', s).split('\n')) if x]


def at(day, hhmm, tz):
    h, m = map(int, hhmm.split(':'))
    return dt.datetime(day.year, day.month, day.day, h, m, tzinfo=tz).astimezone(UTC)


def months(now, n=4):
    y, m = now.year, now.month
    for _ in range(n):
        yield dt.date(y, m, 1)
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def clock(s):
    m = re.match(r'(\d+):(\d+) ?([ap])\.?m', s.lower())
    return f'{int(m[1]) % 12 + (12 if m[3] == "p" else 0):02d}:{m[2]}'


def c_fed(now):
    out = []
    for d in months(now):
        t = text(get(f'https://www.federalreserve.gov/newsevents/{d:%Y}-{d:%B}.htm'.lower()))
        for i, x in enumerate(t[:-2]):
            if re.fullmatch(r'\d+:\d+ [ap]\.m\.', x) and re.fullmatch(r'[\d, ]+', t[i + 2]):
                out += [[t[i + 1], at(d.replace(day=int(k)), clock(x), NY)] for k in re.findall(r'\d+', t[i + 2])]
    return out


def c_ny(now):
    out = []
    for d in months(now):
        try:
            t = text(get('https://www.newyorkfed.org/research/calendars/' + (f'i-{d:%b%y}.html'.lower() if d.month != now.month else 'nationalecon_cal.html')))
        except Exception:
            if out:
                break  # the month after next is often not up yet
            raise
        day = None
        for i, x in enumerate(t):
            if re.fullmatch(r'\d\d', x):
                day = int(x)
            m = re.fullmatch(r'\((\d\d):(\d\d)\)', x)
            if m and day:
                out.append([t[i - 1], at(d.replace(day=day), f'{m[1]}:{m[2]}', NY)])
    return out


def c_bea(now):
    s = re.sub(r'\r?\n[ \t]', '', get('https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics'))
    return [[m[1].replace('\\', ''), dt.datetime.strptime(m[2], '%Y%m%dT%H%M%SZ').replace(tzinfo=UTC)] for m in re.finditer(r'SUMMARY:([^\r\n]*)[\s\S]*?DTSTART:(\d{8}T\d{6}Z)', s)]


def c_census(now):
    t = text(get('https://www.census.gov/economic-indicators/calendar-listview.html'))
    out = []
    for i, x in enumerate(t[:-1]):
        if re.fullmatch(r'[A-Z][a-z]+ \d+, \d{4}', x) and re.match(r'\d+:\d+ [AP]M', t[i + 1]):
            j = i - 1  # a long title runs over several lines, back to the sort code of the row before
            while not re.fullmatch(r'A\d{6,}|Period Covered', t[j - 1]) and i - j < 5:
                j -= 1
            out.append([' '.join(t[j:i]), at(dt.datetime.strptime(x, '%B %d, %Y').date(), clock(t[i + 1]), NY)])
    return out


def c_bls(now):
    out = []
    for d in months(now):
        try:
            t = text(get(f'https://www.bls.gov/schedule/{d:%Y}/{d:%m}_sched_list.htm'))
        except Exception:
            if out:
                break
            raise
        for i, x in enumerate(t[:-2]):
            if re.fullmatch(r'[A-Z][a-z]+day, [A-Z][a-z]+ \d+, \d{4}', x) and re.fullmatch(r'\d+:\d+ [AP]M', t[i + 1]):
                out.append([t[i + 2], at(dt.datetime.strptime(x.split(', ', 1)[1], '%B %d, %Y').date(), clock(t[i + 1]), NY)])
    return out


def c_eia(now):  # Wednesdays at 10:30, but for the weeks the agency lists: data week, new date, day, new time, holiday
    t = text(get('https://www.eia.gov/petroleum/supply/weekly/schedule.php'))
    day = lambda x: dt.datetime.strptime(x, '%B %d, %Y').date()  # noqa: E731
    other = {}
    for i, x in enumerate(t[:-4]):
        if re.fullmatch(r'[A-Z][a-z]+ \d+, \d{4}', x) and re.fullmatch(r'[A-Z][a-z]+ \d+, \d{4}', t[i + 1]):
            other[day(x) + dt.timedelta(5)] = at(day(t[i + 1]), clock(t[i + 3]), NY)
    if not other:
        raise ValueError('no exceptions listed')
    first = now.date() - dt.timedelta(now.weekday() + 5)
    return [['Weekly Petroleum Status Report', other.get(d) or at(d, '10:30', NY)] for d in (first + dt.timedelta(7 * i) for i in range(18))]


def c_ons(now):
    j = json.loads(get('https://api.beta.ons.gov.uk/v1/search/releases?release-type=type-upcoming&limit=400'))
    return [[r['description']['title'].strip(), dt.datetime.fromisoformat(r['description']['release_date'].replace('Z', '+00:00'))] for r in j['releases'] if not r['description'].get('cancelled')]


def c_eu(now):  # the feed gives the day; Eurostat publishes at 11:00 in Luxembourg
    j = json.loads(get(f'https://ec.europa.eu/eurostat/o/calendars/eventsJson?start={now:%Y-%m-%d}T00:00:00Z&end={now + dt.timedelta(80):%Y-%m-%d}T00:00:00Z&timeZone=UTC'))
    return [[r['title'], at(dt.date.fromisoformat(r['start'][:10]), '11:00', BER)] for r in j if r.get('euroind')]


def c_fomc(now):
    s, out = get('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm'), []
    for y, block in re.findall(r'(\d{4}) FOMC Meetings([\s\S]*?)(?=\d{4} FOMC Meetings|$)', s):
        t = text('<p>' + block)
        for i, x in enumerate(t[:-1]):
            m, d = re.match(r'([A-Z][a-z]{2})[a-z]*(?:/([A-Z][a-z]{2})[a-z]*)?$', x), re.match(r'(\d+)-(\d+)\*?$', t[i + 1])
            if m and d:
                out.append(['FOMC', at(dt.datetime.strptime(f'{y} {m[2] or m[1]} {d[2]}', '%Y %b %d').date(), '14:00', NY)])
    return out


def c_mpc(now):
    s, out = get('https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates'), []
    year = None
    for x in text(s):
        y = re.search(r'(20\d\d)', x)
        if y and re.search(r'dates', x, re.I):
            year = int(y[1])
        m = re.match(r'(?:Thursday|Wednesday|Tuesday) (\d+) ([A-Z][a-z]+)\b', x)
        if m and year:
            out.append(['MPC', at(dt.datetime.strptime(f'{year} {m[2]} {m[1]}', '%Y %B %d').date(), '12:00', LON)])
    return out


def calendars(now):
    """Every calendar, freshly read; one that does not answer keeps its last copy"""
    try:
        with open(KEEP, encoding='utf-8') as f:
            old = json.load(f)
    except Exception:
        old = {}
    out, bad = {}, []
    for k in ('fed', 'ny', 'bls', 'eia', 'bea', 'census', 'ons', 'eu', 'fomc', 'mpc'):
        try:
            x = globals()['c_' + k](now)
            if not x:
                raise ValueError('nothing found')
            out[k] = sorted({(a, b.astimezone(UTC).strftime('%Y-%m-%dT%H:%M')) for a, b in x if b > now - dt.timedelta(3)}, key=lambda q: q[1])
        except Exception as e:
            bad.append(f'{k}: {type(e).__name__}: {str(e)[:80]}')
            out[k] = old.get(k, [])
    with open(KEEP, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    for b in bad:
        print('calendar kept from last time:', b)
    return {k: [(a, dt.datetime.fromisoformat(b).replace(tzinfo=UTC)) for a, b in v] for k, v in out.items()}


# ---- dates from a rule ----
def work(d):
    return d.weekday() < 5


def uk_holidays(y):
    """Bank holidays in England: a fixed day that falls on a weekend moves to the next free working day"""
    a, b, c = y % 19, y // 100, y % 100  # Easter Sunday, by the usual calendar rule
    h = (19 * a + b - b // 4 - (b - (b + 8) // 25 + 1) // 3 + 15) % 30
    k = (32 + 2 * (b % 4) + 2 * (c // 4) - h - c % 4) % 7
    m = (a + 11 * h + 22 * k) // 451
    easter = dt.date(y, (h + k - 7 * m + 114) // 31, (h + k - 7 * m + 114) % 31 + 1)
    may, june, sept = dt.date(y, 5, 1), dt.date(y, 6, 1), dt.date(y, 9, 1)
    out = {easter - dt.timedelta(2), easter + dt.timedelta(1), may + dt.timedelta(-may.weekday() % 7),
           june - dt.timedelta(june.weekday() or 7), sept - dt.timedelta(sept.weekday() or 7), roll(dt.date(y, 1, 1))}
    for d in (dt.date(y, 12, 25), dt.date(y, 12, 26)):
        while not work(d) or d in out:
            d += dt.timedelta(1)
        out.add(d)
    return out


def roll(d):
    while not work(d):
        d += dt.timedelta(1)
    return d


def by_rule(how, first, last):
    days = [first + dt.timedelta(i) for i in range((last - first).days + 1)]
    k = how[0]
    if k == 'every':
        return days
    if k == 'work':
        return [d for d in days if work(d)]
    if k == 'week':
        return [d for d in days if d.weekday() == how[1]]
    out = set()
    for m in {d.replace(day=1) for d in days}:
        nxt = (m + dt.timedelta(32)).replace(day=1)
        if k == 'month':
            out.add(roll(m.replace(day=how[1])))
        elif k == 'month8':  # the eighth working day
            out.add([d for d in (m + dt.timedelta(i) for i in range(20)) if work(d)][7])
        elif k == 'lastday':
            d = nxt - dt.timedelta(1)
            while not work(d):
                d -= dt.timedelta(1)
            out.add(d)
        elif k == 'monthend':  # Money and Credit: the last working day but one, or a day either side
            w = [d for d in (m + dt.timedelta(i) for i in range(31)) if d < nxt and work(d)]
            out.update(w[-2:] + [roll(nxt)])
    return sorted(d for d in out if first <= d <= last)


def holiday(d, cal, how):
    """US holidays, read off the days the Fed does not publish its daily rates: a daily figure skips them, and a weekly one that
    falls on a holiday comes out the working day before"""
    open_days = {t.astimezone(NY).date() for title, t in cal.get('fed', []) if title.startswith('H.15')}
    if not open_days or not min(open_days) <= d <= max(open_days):
        return d
    if how[0] == 'work':
        return d if d in open_days else None
    return d if d in open_days else d - dt.timedelta(1)


def times(entry, cal, a, b):
    """When this release comes out between a and b, and what the date rests on"""
    name, _, _, _, tz, hhmm, how, _ = entry
    k = how[0]
    if k == 'free':
        return [], 'free'
    if k in cal:
        rx = re.compile(how[1]) if len(how) > 1 else None
        return sorted({t for title, t in cal[k] if a <= t <= b and (rx is None or rx.search(title))}), 'calendar'
    if k == 'mospi':
        ds = [dt.date.fromisoformat(x) for x in MOSPI[how[1]]]
        if a.date() > ds[-1] and how[1] in MOSPI_RULE:
            return [at(d, hhmm, tz) for d in by_rule(('month', MOSPI_RULE[how[1]]), a.date(), b.date())], 'rule'
        return [t for t in (at(roll(d), hhmm, tz) for d in ds) if a <= t <= b], 'calendar'
    ds = by_rule(how, a.date() - dt.timedelta(1), b.date() + dt.timedelta(1))
    if tz is NY and k in ('work', 'week'):
        ds = [holiday(d, cal, how) for d in ds]
    if tz is LON and k == 'work':
        ds = [d for d in ds if d not in uk_holidays(d.year)]
    return sorted({t for t in (at(d, hhmm, tz) for d in ds if d and (d.month, d.day) not in ((1, 1), (12, 25))) if a <= t <= b}), 'rule'


RULE = {'work': 'every working day', 'every': 'every day', 'month8': 'the eighth working day of the month', 'lastday': 'the last working day of the month', 'monthend': 'around the end of each month'}


def table(now, cal):
    rows = []
    for e in R:
        name, place, pages, src, tz, hhmm, how, groups = e
        nx, basis = times(e, cal, now, now + dt.timedelta(110))
        rule = how[1] if basis == 'free' else CAL.get(how[0]) if basis == 'calendar' else RULE.get(how[0]) or (f'every {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"][how[1]]}' if how[0] == 'week' else f'about the {how[1]}th of the month' if len(how) > 1 and isinstance(how[1], int) else 'the usual day of the month')
        rows.append({'name': name, 'place': place, 'pages': pages, 'source': src, 'time': hhmm, 'about': how[0] in ('week', 'work', 'month', 'month8', 'lastday', 'monthend', 'mospi'), 'zone': tz.key, 'basis': basis, 'rule': rule, 'next': [t.strftime('%Y-%m-%dT%H:%MZ') for t in nx[:6]], 'watched': bool(groups) and basis != 'free'})
    return rows


def build(now=None):
    now = now or C.now_utc()
    cal = calendars(now)
    rows = table(now, cal)
    C.write_json('releases.json', {'generated': now.isoformat(timespec='minutes'), 'tries': TRIES, 'rows': rows})
    lost = [r['name'] for r in rows if r['basis'] == 'calendar' and not r['next']]
    C.log('Timetable', 'releases.json', 'ok', f"{len(rows)} releases; {sum(r['basis'] == 'calendar' for r in rows)} from official calendars" + (f"; no date yet: {', '.join(lost)}" if lost else ''))
    return cal, rows


# ---- the watcher ----
def due(cal, a, b):
    """The releases with a try falling between a and b: [(name, released, minutes after, groups)]"""
    out = []
    for e in R:
        if not e[7] or e[6][0] == 'free':
            continue
        for t in times(e, cal, a - dt.timedelta(minutes=TRIES[-1] + 1), b)[0]:
            hit = [m for m in TRIES if a < t + dt.timedelta(minutes=m) <= b]
            if hit:
                out.append((e[0], t, hit[-1], e[7]))
    return out


def split(groups):
    """'fred', 'india:rbi,cga' ... -> the parts for fetch_data.py --only, and the parts of India's data"""
    only, parts = set(), set()
    for g in groups:
        if g.startswith('india:'):
            only.add('india')
            parts.update(g[6:].split(','))
        else:
            only.update(g.split(','))
    return only, parts


STAMPS = {'generated', 'read', 'asked', 'at', 'fullUpdate', 'built_ts', 'updated', 'fetched'}


def bare(x):  # a file's figures, without the note of when it was read
    if isinstance(x, dict):
        return {k: bare(v) for k, v in x.items() if k not in STAMPS}
    return [bare(v) for v in x] if isinstance(x, list) else x


def settled(x, month):
    """A monthly file's figures without the month still running: its average moves with every live price"""
    if isinstance(x, dict):
        return {k: settled(v, month) for k, v in x.items()}
    if isinstance(x, list) and x and isinstance(x[-1], list) and x[-1] and str(x[-1][0])[:7] == month:
        return x[:-1]
    return x


def sh(*a, **k):
    return subprocess.run(a, cwd=C.ROOT, text=True, **k)


def changed():
    """The data files whose figures differ from the ones already published: none if only a live price has moved"""
    names = sh('git', 'diff', '--name-only', '--', 'site/data', capture_output=True).stdout.split()
    out, real, month = [], False, f'{C.now_utc():%Y-%m}'
    for n in names:
        if os.path.basename(n) in ('live.json', 'status.json', 'releases.json') or not n.endswith('.json'):
            continue
        old = sh('git', 'show', f'HEAD:{n}', capture_output=True).stdout
        with open(os.path.join(C.ROOT, n), encoding='utf-8') as f:
            try:
                a, b = bare(json.loads(old)), bare(json.load(f))
                if a != b:
                    out.append(os.path.relpath(n, 'site/data'))
                    real = real or not n.endswith('history.json') or settled(a, month) != settled(b, month)
            except ValueError:
                print('not valid, left out:', n)
                sh('git', 'checkout', '-q', 'HEAD', '--', n)
    return out if real else []


def news(files):
    """The series with new figures, so that the log says what came in and not only what was being looked for"""
    ids = set()
    for n in files:
        old = json.loads(sh('git', 'show', f'HEAD:site/data/{n}', capture_output=True).stdout or '{}')
        with open(os.path.join(C.ROOT, 'site', 'data', n), encoding='utf-8') as f:
            a, b = ((x.get('series') if isinstance(x, dict) else None) or {} for x in (old, json.load(f)))
        if isinstance(a, dict) and isinstance(b, dict) and not n.endswith('history.json'):
            ids |= {k for k in b if a.get(k) != b[k]}
    return sorted(ids)


def publish(files, hits):
    now, ids = C.now_utc(), news(files)
    new = not os.path.exists(LOG)
    with open(LOG, 'a', encoding='utf-8') as f:  # how soon after each release the site had it
        if new:
            f.write('saved,release,released,minutes_after,files,series\n')
        for n, t in sorted({(n, t) for n, t, _, _ in hits}):
            f.write(f'{now:%Y-%m-%dT%H:%MZ},"{n}",{t:%Y-%m-%dT%H:%MZ},{round((now - t).total_seconds() / 60)},{" ".join(files)},{" ".join(ids[:40])}\n')
    if sh('git', 'fetch', '-q', 'origin', 'main').returncode == 0:
        keep_newer.bring_in('origin/main')
    sh('git', 'add', 'archive', 'site/data', check=True)
    sh('git', 'commit', '-q', '-m', 'New data: ' + (', '.join(ids[:8]) + (f' and {len(ids) - 8} more' if len(ids) > 8 else '') + ', in the look for ' if ids else '') + '; '.join(sorted({n for n, _, _, _ in hits}))[:140], check=True)
    for i in range(4):
        if sh('git', 'pull', '-q', '--rebase', '-X', 'theirs', 'origin', 'main').returncode == 0 and sh('git', 'push', '-q', 'origin', 'HEAD:main').returncode == 0:
            break
        sh('git', 'rebase', '--abort', capture_output=True)
        time.sleep(5 * (i + 1))
    else:
        raise RuntimeError('could not save the new data')
    # only the files with new figures, on top of whatever is live: this must never roll back newer pages
    sh('bash', 'scripts/publish_live.sh', *files, 'status.json', check=True, timeout=300)


def clean():
    sh('git', 'reset', '-q', '--hard')
    sh('git', 'clean', '-fdq', 'site/data', 'archive')


def sync():
    """Pick up code and data saved since the last look; true when this program itself has changed"""
    was = sh('git', 'rev-parse', 'HEAD:scripts/releases.py', capture_output=True).stdout
    if sh('git', 'fetch', '-q', 'origin', 'main').returncode == 0:
        sh('git', 'reset', '-q', '--hard', 'origin/main')
    return sh('git', 'rev-parse', 'HEAD:scripts/releases.py', capture_output=True).stdout != was


def fetch(hits):
    only, parts = split(h[3] for h in hits)
    env = {**os.environ, 'WATCH_PARTS': ','.join(sorted(parts))} if parts else dict(os.environ)
    sh(sys.executable, 'scripts/fetch_data.py', '--quiet', '--only', ','.join(sorted(only)), env=env, timeout=1200)


def watch(minutes):
    start = C.now_utc()
    stop, last, cal, read = start + dt.timedelta(minutes=minutes), start - dt.timedelta(minutes=30), None, start
    full, got = None, set()
    while C.now_utc() < stop:
        now = C.now_utc()
        if cal is None or now - read > dt.timedelta(hours=8):
            cal, read = calendars(now), now
            clean()
        # the evening update of everything else: GitHub starts its own timer hours late, so it is started from here
        if work(now.date()) and now.hour == 23 and now.minute >= 30 and full != now.date():
            full = now.date()
            print('starting the full update', sh('gh', 'workflow', 'run', 'full-update.yml', '--ref', 'main').returncode, flush=True)
        hits = [h for h in due(cal, last, now) if h[:2] not in got]
        last = now
        if hits:
            print(f'{now:%H:%M} UTC:', '; '.join(f'{n} (+{m} min)' for n, _, m, _ in hits), flush=True)
            if sync():
                print('the watcher itself was updated: handing over', flush=True)
                break
            try:
                fetch(hits)
                files = changed()
                print('  new figures in', ', '.join(files) or 'nothing yet', flush=True)
                if files:
                    publish(files, hits)
                    # futures trade almost round the clock: the first look after the close is the news, and later ones are only new prices
                    got |= {h[:2] for h in hits if h[3].startswith('futures')}
            except Exception as e:  # one failed look must not end the watch: the next try is minutes away
                print(f'  ::warning::{type(e).__name__}: {str(e)[:200]}', flush=True)
            clean()
        ahead = [t + dt.timedelta(minutes=m) for e in R if e[7] for t in times(e, cal, now - dt.timedelta(minutes=TRIES[-1] + 1), now + dt.timedelta(minutes=30))[0] for m in TRIES]
        if not ahead and not any(times(e, cal, now, now + dt.timedelta(hours=9))[0] for e in R if e[7]) and not (work(now.date()) and now.hour >= 14):
            print('nothing is due for nine hours: stopping until the timer starts the next watch', flush=True)
            open(os.path.join(C.ROOT, '.watch-rest'), 'w').close()
            break
        nxt = min([t for t in ahead if t > C.now_utc()] + [stop, now + dt.timedelta(minutes=10)])
        time.sleep(max(15, min((nxt - C.now_utc()).total_seconds() + 1, 600)))


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'build'
    if what == 'watch':
        watch(float(sys.argv[2]))
    elif what == 'due':
        n = C.now_utc()
        for x in due(calendars(n), n - dt.timedelta(minutes=float(sys.argv[2])), n):
            print(*x)
    else:
        build()
