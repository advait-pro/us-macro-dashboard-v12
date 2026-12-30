"""Market value of the listed companies in each US industry page: Banking, Oil and gas, Power and utilities.
Market value = latest close (Yahoo Finance) x shares outstanding on the cover of the latest SEC filing.
Only companies that file quarterly reports (10-Q) with the SEC: foreign groups listed here file no US share count each quarter.
The groups are assigned by this site."""
import concurrent.futures as cf
import datetime as dt
import json
import re
import time

import common as C
import heatmaps as H

GROUPS = {
    'power': {
        'Utilities': 'NEE SO DUK AEP D EXC XEL SRE ED PEG WEC ETR EIX PCG DTE ES PPL AEE FE CMS CNP NI EVRG LNT PNW OGE IDA POR HZN HE TXNM MGEE OTTR AVA',
        'Power producers': 'CEG VST NRG TLN ORA CWEN',
        'Grid equipment and builders': 'GEV ETN HUBB PWR POWL MYRG NVT VRT PRIM MTZ',
        'Solar, storage and fuel cells': 'FSLR ENPH NXT SEDG FLNC ARRY RUN BE',
        'Nuclear fuel and new reactors': 'LEU UEC SMR OKLO BWXT',
        'Water utilities': 'AWK WTRG AWR CWT HTO MSEX YORW',
        'Data center landlords': 'EQIX DLR',
    },
    'banking': {
        'Largest banks': 'JPM BAC WFC C GS MS',
        'Large regional banks': 'USB PNC TFC COF FITB HBAN RF KEY CFG MTB FHN EWBC ZION CFR WAL BOKF WTFC CBSH PNFP SSB',
        'Custody banks': 'BNY STT NTRS',
        'Cards and brokers': 'AXP SCHW IBKR SYF ALLY RJF SF LPLA SOFI',
        'Advisory firms': 'EVR LAZ PJT MC HLI PIPR',
    },
    'oilgas': {
        'Integrated majors': 'XOM CVX',
        'Producers': 'COP EOG OXY FANG DVN EQT EXE APA AR RRC PR OVV MTDR CHRD SM CNX CRC MGY',
        'Pipelines, storage and LNG': 'WMB KMI ET EPD OKE TRGP MPLX PAA LNG DTM AM WES HESM VG KNTK',
        'Refiners': 'MPC PSX VLO DINO PBF DK CVI',
        'Services and drilling': 'SLB BKR HAL FTI NOV WFRD RIG HP PTEN NE LBRT',
    },
}


def tickers():
    d = json.loads(C.http_get('https://www.sec.gov/files/company_tickers.json', tries=3, timeout=60,
                              headers={'User-Agent': H.SEC_UA, 'Accept-Encoding': 'identity'}))
    return {r['ticker']: (r['cik_str'], r['title']) for r in d.values()}


NOT_COMMON = re.compile(r'Preferred|Depos|Notes?\d|Notes?(Due|Member)|Senior|Debenture|Warrant|Right', re.I)
SMALL = {'and', 'of', 'the', 'for'}
KEEP = {'AEP', 'BWX', 'BWXT', 'CMS', 'CNX', 'CVR', 'DT', 'DTE', 'EOG', 'EQT', 'FTI', 'HF', 'HCI', 'LP', 'LPL', 'M&T', 'MGE', 'MSC', 'NOV', 'NRG', 'OGE', 'ONEOK', 'PBF', 'PG&E', 'PJT', 'PNC', 'PPL', 'SM', 'U.S.', 'US', 'WEC', 'AT&T',
        'APA', 'PNM', 'TXNM', 'CF', 'BOK', 'II', 'SOFI', 'CRC', 'DTM', 'LNG', 'SLB', 'KKR', 'BNY'}

NAMES = {'NEE': 'NextEra Energy', 'CNP': 'CenterPoint Energy', 'FE': 'FirstEnergy', 'NI': 'NiSource', 'MTZ': 'MasTec', 'IDA': 'IDACORP', 'MYRG': 'MYR Group', 'HTO': 'H2O America', 'SEDG': 'SolarEdge', 'SMR': 'NuScale Power', 'JPM': 'JPMorgan Chase', 'SCHW': 'Charles Schwab', 'USB': 'US Bancorp', 'KEY': 'KeyCorp', 'ZION': 'Zions Bancorporation', 'CFR': 'Cullen/Frost Bankers', 'COP': 'ConocoPhillips', 'PTEN': 'Patterson-UTI Energy', 'MPLX': 'MPLX', 'SLB': 'SLB', 'NVT': 'nVent Electric', 'GS': 'Goldman Sachs', 'PNC': 'PNC Financial', 'PEG': 'PSEG', 'ED': 'Consolidated Edison', 'WMB': 'Williams', 'SO': 'Southern Company', 'EVRG': 'Evergy', 'CMS': 'CMS Energy'}


def tidy(n):
    """The SEC's name for the company without its legal ending, in ordinary capitals."""
    n = re.sub(r'\s*/[A-Z]{2,3}/?$|\s*/(NEW|DE|MN|OH|FI|MA)/?.*$', '', n)
    n = re.sub(r',?\s+(incorporated|inc|corp|corporation|co|company|ltd|limited|plc|n\.?v\.?|l\.?p\.?|llc|holdings?|cos|& co)\b\.?', '', n, flags=re.I) if len(n.split()) > 2 else re.sub(r',?\s+(inc|corp|ltd|plc|n\.?v\.?|l\.?p\.?|llc|co)\.?$', '', n, flags=re.I)
    if n.isupper():
        n = ' '.join(w if w in KEEP else w.lower() if w.lower() in SMALL and i else '-'.join(p.capitalize() for p in w.split('-')) for i, w in enumerate(n.split()))
    return n.strip(' ,&')


def shares(cik):
    """Common shares of the company itself on the cover of its latest quarterly or annual report. A utility group files one
    report with its subsidiaries, whose shares (all held by the parent) are on the same cover, as are listed bonds and
    preferred shares of some companies: those are left out. Classes of common stock are added together."""
    rec = H._sec(f'https://data.sec.gov/submissions/CIK{cik:010d}.json')['filings']['recent']
    i = next(k for k, f in enumerate(rec['form']) if f in ('10-Q', '10-K'))
    time.sleep(0.15)
    h = C.http_get(f"https://www.sec.gov/Archives/edgar/data/{cik}/{rec['accessionNumber'][i].replace('-', '')}/{rec['primaryDocument'][i]}",
                   tries=2, timeout=90, headers={'User-Agent': H.SEC_UA, 'Accept-Encoding': 'identity'}).decode('utf-8', 'replace')
    got = {}
    for m in re.finditer(r'<ix:nonFraction[^>]*name="dei:EntityCommonStockSharesOutstanding"[^>]*>(.*?)</ix:nonFraction>', h, re.S):
        ctx = re.search(r'contextRef="([^"]+)"', m[0])[1]
        cm = re.search(r'<xbrli:context[^>]* id="' + re.escape(ctx) + r'".*?</xbrli:context>', h, re.S)
        dims = re.findall(r'dimension="[\w-]+:(\w+)">\s*[\w-]+:(\w+)', cm[0]) if cm else []
        num = re.sub(r'<[^>]+>|[,\s]', '', m[1])
        if any(a != 'StatementClassOfStockAxis' or NOT_COMMON.search(v) for a, v in dims) or not re.fullmatch(r'[\d.]+', num):
            continue
        sc = re.search(r'scale="(-?\d+)"', m[0])
        got[dims[0][1] if dims else 'all'] = float(num) * 10 ** int(sc[1] if sc else 0)
    total = got.get('all') or sum(got.values())
    if total < 1e6:
        raise ValueError('no share count on the cover')
    return round(total), rec['reportDate'][i], 'cover page' + (f', {len(got)} classes added' if len(got) > 1 and 'all' not in got else '')


def one(t, group, ids, old):
    if t not in ids:
        raise ValueError('ticker not in the SEC list')
    cik, name = ids[t]
    pts = H.closes(t)
    if (dt.date.today() - dt.date.fromisoformat(pts[-1][0])).days > 10:
        raise ValueError(f'last close {pts[-1][0]}')
    fresh = old and old.get('read') and (dt.date.today() - dt.date.fromisoformat(old['read'])).days < 7   # filings come once a quarter
    read = old['read'] if fresh else dt.date.today().isoformat()
    try:
        sh, end, basis = (old['shares'], old['shares_asof'], old['shares_basis']) if fresh else shares(cik)
        if (dt.date.today() - dt.date.fromisoformat(end)).days > 200:
            raise ValueError(f'share count is from {end}')
    except Exception:
        if not old:
            raise
        sh, end, basis, read = old['shares'], old['shares_asof'], old['shares_basis'], old.get('read')
    return {'t': t, 'name': NAMES.get(t) or tidy(name), 'g': group, 'cik': cik, 'px': round(pts[-1][1], 2), 'asof': pts[-1][0], 'shares': sh,
            'shares_asof': end, 'shares_basis': basis, 'read': read, 'cap': round(pts[-1][1] * sh / 1e9, 2),
            **{k: v for k, v in H.changes(pts).items() if not k.endswith('_from')}}


def build(prev=None):
    prev = prev or {}
    ids = tickers()
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'src': 'Prices: Yahoo Finance. Shares: SEC EDGAR filings.'}
    for ind, groups in GROUPS.items():
        old = {x['t']: x for x in (prev.get(ind) or {}).get('items', [])}
        jobs, items, lost = [(t, g) for g, ts in groups.items() for t in ts.split()], [], []
        with cf.ThreadPoolExecutor(3) as ex:
            fs = {ex.submit(one, t, g, ids, old.get(t)): t for t, g in jobs}
            for f in cf.as_completed(fs):
                try:
                    items.append(f.result())
                except Exception as e:
                    lost.append(f'{fs[f]} ({type(e).__name__}: {str(e)[:50]})')
                    if fs[f] in old and (dt.date.today() - dt.date.fromisoformat(old[fs[f]]['asof'])).days <= 10:
                        items.append(old[fs[f]])
        items.sort(key=lambda x: -x['cap'])
        out[ind] = {'items': items, 'groups': list(groups), 'asof': max((x['asof'] for x in items), default=None)}
        C.log('Companies', ind, 'ok' if not lost else 'warn', f'{len(items)} of {len(jobs)}' + (f'; not read: {", ".join(lost)}' if lost else ''))
        if len(items) < len(jobs) * 0.8:
            raise ValueError(f'{ind}: only {len(items)} of {len(jobs)} companies')
    return out


def run():
    C.write_json('companies.json', build(C.read_json('companies.json')))


if __name__ == '__main__':
    run()
