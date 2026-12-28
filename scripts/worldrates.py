"""World interest rates: 10-year government bond yields and central bank policy rates since December 2015.
Builds site/data/worldrates.json.

Yields come straight from each country's own publisher where it gives daily figures away (US Treasury via FRED,
ECB, Bundesbank, Bank of England, Japan's Ministry of Finance, Bank of Canada, Reserve Bank of Australia, Sveriges Riksbank, Banco de España) and are
OECD monthly figures via FRED elsewhere, India included. China's 10-year yield has no free official download.

Policy rates: Bank for International Settlements (BIS), daily, except the euro area, where the ECB's deposit rate is
used throughout (the BIS changes from the main refinancing rate to the deposit rate in September 2024, which looks
like a 0.75-point cut). The BIS runs days to weeks behind, so policy_updates.json lists decisions it does not have
yet, each with its source. An entry stops counting once the BIS data reach its date; one dated in the future is
shown as announced.
"""
import csv
import datetime as dt
import io
import json
import os

import common as C

START = '2015-12-01'
BOT = {'User-Agent': 'us-macro-dashboard research bot admin@example.org', 'Accept': 'application/vnd.sdmx.data+csv, text/csv, */*'}
BIS = 'https://stats.bis.org/api/v2/data/dataflow/BIS/'

# area: name, kind of figure (daily or monthly), source
YIELDS = {
    'US': ('United States', 'd', 'US Treasury, 10-year par yield'),
    'XM': ('Euro area', 'd', 'European Central Bank, 10-year spot rate, all euro area government bonds'),
    'DE': ('Germany', 'd', 'Deutsche Bundesbank, current 10-year federal bond'),
    'FR': ('France', 'm', 'OECD via FRED, monthly'),
    'IT': ('Italy', 'm', 'OECD via FRED, monthly'),
    'ES': ('Spain', 'd', 'Banco de España, 10-year government bond, secondary market'),
    'GB': ('United Kingdom', 'd', 'Bank of England, 10-year par yield'),
    'JP': ('Japan', 'd', 'Ministry of Finance, 10-year constant maturity'),
    'IN': ('India', 'm', 'OECD via FRED, monthly'),
    'CA': ('Canada', 'd', 'Bank of Canada, 10-year benchmark bond'),
    'AU': ('Australia', 'd', 'Reserve Bank of Australia, 10-year bond'),
    'KR': ('South Korea', 'm', 'OECD via FRED, monthly'),
    'CH': ('Switzerland', 'm', 'OECD via FRED, monthly'),
    'SE': ('Sweden', 'd', 'Sveriges Riksbank, 10-year government bond'),
    'MX': ('Mexico', 'm', 'OECD via FRED, monthly'),
    'ZA': ('South Africa', 'm', 'OECD via FRED, monthly'),  # daily at the Reserve Bank, whose terms bar copying without written consent
}
REGION = {'US': 'Americas', 'CA': 'Americas', 'MX': 'Americas', 'JP': 'Asia, Pacific and Africa', 'IN': 'Asia, Pacific and Africa',
          'KR': 'Asia, Pacific and Africa', 'AU': 'Asia, Pacific and Africa', 'ZA': 'Asia, Pacific and Africa'}  # the rest: Europe
FRED_ID = {'IN': 'INDIRLTLT01STM'}

# area: country, central bank, the rate
POLICY = {
    'US': ('United States', 'Federal Reserve', 'middle of the federal funds target range'),
    'XM': ('Euro area', 'European Central Bank', 'deposit facility rate'),
    'GB': ('United Kingdom', 'Bank of England', 'Bank Rate'),
    'JP': ('Japan', 'Bank of Japan', 'overnight call rate guideline'),
    'IN': ('India', 'Reserve Bank of India', 'repo rate'),
    'CN': ('China', "People's Bank of China", '1-year loan prime rate; 1-year benchmark lending rate before August 2019'),
    'CA': ('Canada', 'Bank of Canada', 'overnight rate target'),
    'AU': ('Australia', 'Reserve Bank of Australia', 'cash rate target'),
    'KR': ('South Korea', 'Bank of Korea', 'base rate'),
    'CH': ('Switzerland', 'Swiss National Bank', 'policy rate; middle of the target range before June 2019'),
    'SE': ('Sweden', 'Sveriges Riksbank', 'policy rate'),
    'NO': ('Norway', 'Norges Bank', 'deposit rate'),
    'NZ': ('New Zealand', 'Reserve Bank of New Zealand', 'official cash rate'),
    'BR': ('Brazil', 'Central Bank of Brazil', 'Selic target'),
    'MX': ('Mexico', 'Bank of Mexico', 'overnight rate target'),
    'ZA': ('South Africa', 'South African Reserve Bank', 'repo rate'),
    'ID': ('Indonesia', 'Bank Indonesia', 'BI-Rate'),
    'TR': ('Turkey', 'Central Bank of Turkey', 'one-week repo rate'),
}


def _get(url):
    return C.http_get(url, timeout=90, headers=BOT).decode('utf-8-sig', 'replace').replace('\0', '')


def _num(v):
    try:
        x = float(v)
        return x if x == x else None
    except (TypeError, ValueError):
        return None


def _rows(text, date_col, val_col, delim=','):
    out = {}
    for r in csv.DictReader(io.StringIO(text), delimiter=delim):
        v = _num(r.get(val_col))
        if v is not None:
            out[dt.date.fromisoformat(r[date_col])] = v
    return out


def _dated(text, fmt, col, delim=','):
    """rows whose first cell is a date in the given format"""
    out = {}
    for r in csv.reader(io.StringIO(text), delimiter=delim):
        try:
            d = dt.datetime.strptime(r[0].strip(), fmt).date()
        except (IndexError, ValueError):
            continue
        v = _num(r[col]) if len(r) > col else None
        if v is not None:
            out[d] = v
    return out


def _ecb(key):
    return _rows(_get(f'https://data-api.ecb.europa.eu/service/data/{key}?format=csvdata&startPeriod={START}'), 'TIME_PERIOD', 'OBS_VALUE')


def _japan():
    base = 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/'
    out = {}
    for f in ('historical/jgbcme_all.csv', 'jgbcme.csv'):  # all past months, then the current month
        t = _get(base + f)
        head = next(r for r in csv.reader(io.StringIO(t)) if r and r[0] == 'Date')
        out.update(_dated(t, '%Y/%m/%d', head.index('10Y')))
    return out


def _australia():
    t = _get('https://www.rba.gov.au/statistics/tables/csv/f2-data.csv')
    ids = next(r for r in csv.reader(io.StringIO(t)) if r and r[0] == 'Series ID')
    return _dated(t, '%d-%b-%Y', ids.index('FCMYGBAG10D'))


SPAIN = ('ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC')


def _spain():
    rows = list(csv.reader(io.StringIO(C.http_get('https://www.bde.es/webbe/es/estadisticas/compartido/datos/csv/ti_1_3.csv', timeout=90, headers=BOT).decode('latin-1'))))
    col = next(i for i, x in enumerate(rows[3]) if 'no segregados. 10 A' in x)
    out = {}
    for r in rows:
        p = r[0].split() if r else []
        if len(p) == 3 and p[1] in SPAIN and p[2].isdigit() and len(r) > col and _num(r[col]) is not None:
            out[dt.date(int(p[2]), SPAIN.index(p[1]) + 1, int(p[0]))] = _num(r[col])
    return out


def _riksbank(sid, start):
    return {dt.date.fromisoformat(x['date']): _num(x['value']) for x in json.loads(_get(f'https://api.riksbank.se/swea/v1/Observations/{sid}/{start}/{C.now_utc().date()}'))}


def _yield(a):
    import fetch_data
    if a == 'US':
        return {dt.date.fromisoformat(d): v for d, v in C.read_json('macro.json')['series']['DGS10'] if v is not None}
    if a == 'XM':
        return _ecb('YC/B.U2.EUR.4F.G_N_C.SV_C_YM.SR_10Y')
    if a == 'DE':
        return _rows(_get(f'https://api.statistiken.bundesbank.de/rest/data/BBSSY/D.REN.EUR.A630.000000WT1010.A?startPeriod={START}'), 'TIME_PERIOD', 'OBS_VALUE', ';')
    if a == 'GB':
        return _dated(_get('https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=01/Dec/2015&Dateto=now&SeriesCodes=IUDMNPY&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N'), '%d %b %Y', 1)
    if a == 'JP':
        return _japan()
    if a == 'CA':
        return _dated(_get(f'https://www.bankofcanada.ca/valet/observations/BD.CDN.10YR.DQ.YLD/csv?start_date={START}'), '%Y-%m-%d', 1)
    if a == 'AU':
        return _australia()
    if a == 'ES':
        return _spain()
    if a == 'SE':
        return _riksbank('SEGVB10YC', START)
    return fetch_data.fred_download(FRED_ID.get(a, f'IRLTLT01{a}M156N'), START)


def _thin(ser):
    """every day for the last 400 days, then the last reading of each week: enough for a ten-year chart"""
    cut = max(ser) - dt.timedelta(days=400)
    week = {}
    for d in sorted(ser):
        if d <= cut:
            week[d.isocalendar()[:2]] = d
    keep = set(week.values())
    return {d: v for d, v in ser.items() if d > cut or d in keep}


def yields(offline):
    out = {}
    t0 = dt.date.fromisoformat(START)
    for a, (name, freq, src) in YIELDS.items():
        sid = f'WORLD10Y_{a}'
        if not offline:
            try:
                new = {d: v for d, v in _yield(a).items() if d >= t0 and v is not None}
                if len(new) < 100:
                    raise ValueError(f'only {len(new)} readings')
                kept = C.merge_series(sid, new)
                if freq == 'd':  # Spain and Sweden were monthly averages dated the 1st until December 2026: not daily readings
                    C.write_series(sid, {d: v for d, v in kept.items() if d in new or d.day != 1 or d < min(new)})
                C.log('World rates', f'10-year yield {a}', 'ok', f'{len(new)} readings, latest {max(new)}')
            except Exception as e:
                C.log('World rates', f'10-year yield {a}', 'FAILED', f'{type(e).__name__}: {e}')
        ser = {d: v for d, v in C.read_series(sid).items() if v is not None}
        if ser:
            pts = _thin(ser) if freq == 'd' else ser
            out[a] = {'name': name, 'region': REGION.get(a, 'Europe'), 'freq': freq, 'src': src, 'points': [[d.isoformat(), round(pts[d], 3)] for d in sorted(pts)]}
    return out


def _direct(a):
    """the policy rate from the central bank itself, where it gives a daily file: it runs to yesterday, the BIS file does not"""
    since = (C.now_utc() - dt.timedelta(days=60)).date()
    if a == 'US':
        return {dt.date.fromisoformat(d): v - 0.125 for d, v in C.read_json('macro.json')['series']['DFEDTARU'][-60:] if v is not None}
    if a == 'GB':
        import uk
        return {d if isinstance(d, dt.date) else dt.date.fromisoformat(d): v for d, v in uk.boe_csv(['IUDBEDR'], since.strftime('%d/%b/%Y'))['IUDBEDR'].items()}
    if a == 'CA':
        return _dated(_get(f'https://www.bankofcanada.ca/valet/observations/V39079/csv?start_date={since}'), '%Y-%m-%d', 1)
    if a == 'AU':
        t = _get('https://www.rba.gov.au/statistics/tables/csv/f1-data.csv')
        ids = next(r for r in csv.reader(io.StringIO(t)) if r and r[0] == 'Series ID')
        return {d: v for d, v in _dated(t, '%d-%b-%Y', ids.index('FIRMMCRTD')).items() if d >= since}
    if a == 'SE':
        return _riksbank('SECBREPOEFF', since)
    if a == 'CH':
        return {dt.date.fromisoformat(r[0]): _num(r[2]) for r in csv.reader(io.StringIO(_get(f'https://data.snb.ch/api/cube/snbgwdzid/data/csv/en?fromDate={since}')), delimiter=';') if len(r) == 3 and r[1] == 'LZ'}
    if a == 'NO':
        return _rows(C.http_get(f'https://data.norges-bank.no/api/data/IR/B.KPRA.SD.R?format=csv&startPeriod={since}').decode('utf-8-sig'), 'TIME_PERIOD', 'OBS_VALUE', ';')
    if a == 'BR':
        return {dt.datetime.strptime(x['data'], '%d/%m/%Y').date(): float(x['valor']) for x in json.loads(_get(f'https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial={since:%d/%m/%Y}&dataFinal={C.now_utc():%d/%m/%Y}'))}


def steps(ser):
    """[[date, rate]...] at the first reading and every change"""
    out = []
    for d in sorted(ser):
        if ser[d] is not None and (not out or ser[d] != out[-1][1]):
            out.append([d.isoformat(), ser[d]])
    return out


def policy(offline):
    if not offline:
        bis = {}
        try:
            areas, new, how = [a for a in POLICY if a != 'XM'], {}, ''
            try:
                t = _get(BIS + f'WS_CBPOL/1.0/D.{"+".join(areas)}?startPeriod={START}')
                for r in csv.DictReader(io.StringIO(t)):
                    v = _num(r['OBS_VALUE'])
                    if v is not None:
                        new.setdefault(r['REF_AREA'], {})[dt.date.fromisoformat(r['TIME_PERIOD'])] = v
            except Exception as e:  # the data service has been down for hours at a time; the bulk file is on another server
                how = f', from the bulk file ({type(e).__name__} from the data service)'
                new = {c['REF_AREA']: {dt.date.fromisoformat(d): v for d, v in ser.items() if len(d) == 10 and d >= START}
                       for c, ser in C.bis_bulk('WS_CBPOL', FREQ='D', REF_AREA=areas)}
            for a, ser in new.items():
                C.merge_series(f'POLICY_{a}', ser)
                bis[a] = max(ser)
            C.log('World rates', 'BIS policy rates', 'ok' if len(new) == len(POLICY) - 1 else 'review', f'{len(new)} central banks{how}')
        except Exception as e:
            C.log('World rates', 'BIS policy rates', 'FAILED', f'{type(e).__name__}: {e}')
        try:
            C.merge_series('POLICY_XM', _ecb('FM/D.U2.EUR.4F.KR.DFR.LEV'))
            C.log('World rates', 'ECB deposit rate', 'ok')
        except Exception as e:
            C.log('World rates', 'ECB deposit rate', 'FAILED', f'{type(e).__name__}: {e}')
        for a in ('US', 'GB', 'CA', 'AU', 'BR', 'SE', 'NO', 'CH'):
            try:
                got = {d: v for d, v in _direct(a).items() if v is not None and d <= C.now_utc().date()}
                # only the days the BIS has not reached: the two can date a change a day apart
                end = bis.get(a) or max(C.read_series(f'POLICY_{a}'))
                C.merge_series(f'POLICY_{a}', {d: v for d, v in got.items() if d > end})
                C.log('World rates', f'policy rate {a}, from its central bank', 'ok', f'latest {max(got)}')
            except Exception as e:
                C.log('World rates', f'policy rate {a}, from its central bank', 'FAILED', f'{type(e).__name__}: {e}')
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'policy_updates.json'), encoding='utf-8') as f:
        extra = json.load(f)
    today = C.now_utc().date()
    out = {}
    for a, (name, bank, rate) in POLICY.items():
        ser = {d: v for d, v in C.read_series(f'POLICY_{a}').items() if v is not None}
        if not ser:
            continue
        src = 'ECB' if a == 'XM' else 'BIS'
        asof, nxt, used = max(ser), None, None
        # the ECB file repeats today's rate every day, so a decided change counts from its own date
        for u in sorted((u for u in extra if u['area'] == a), key=lambda u: u['date']):
            d = dt.date.fromisoformat(u['date'])
            if d > today:
                nxt = {'date': u['date'], 'rate': u['rate'], 'note': u['note'], 'url': u['url']}
            elif d > asof:
                ser[d] = u['rate']
                asof = d
                used = {'note': u['note'], 'url': u['url'], 'date': u['date']}
        out[a] = {'name': name, 'bank': bank, 'rate': rate, 'src': src, 'steps': steps(ser), 'asof': asof.isoformat(), 'update': used, 'next': nxt}
    return out


def build(offline=False):
    prev = C.read_json('worldrates.json') or {}
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'yields': yields(offline) or prev.get('yields'),
           'policy': policy(offline) or prev.get('policy')}
    return out if out['yields'] and out['policy'] else None
