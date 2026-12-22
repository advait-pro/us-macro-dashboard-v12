"""Investment banking detail for ten large banks, read from their annual reports (10-K, 20-F) on SEC EDGAR.

The split of investment banking fees into advisory, equity underwriting and debt underwriting, and markets
revenue (fixed income and equities sales and trading), is not tagged in the banks' XBRL data, so it is read
from the tables in each 10-K. Each 10-K holds three years (Bank of America two); for every year the latest
filing wins, so restated figures replace the originals. Goldman Sachs and Morgan Stanley also publish the
deal volumes credited to them (from Dealogic and LSEG), which are read the same way.

Parsed results are kept in archive/ib_cache.json by accession number, so a run downloads only 10-Ks it has
not read before: about five a year, each February.
"""
import datetime as dt
import html as H
import json
import os
import re
import urllib.request
from html.parser import HTMLParser

import common as C
from common import log

CACHE = os.path.join(C.ARCH, 'ib_cache.json')
SEC_UA = 'us-macro-dashboard research bot admin@example.org'  # SEC asks automated clients for a contact string
FIRST_FY = 2016
BANKS = {'JPM': (19617, 'JPMorgan Chase'), 'GS': (886982, 'Goldman Sachs'), 'MS': (895421, 'Morgan Stanley'),
         'BAC': (70858, 'Bank of America'), 'C': (831001, 'Citigroup'),
         'BCS': (312069, 'Barclays'), 'DB': (1159508, 'Deutsche Bank'), 'JEF': (96223, 'Jefferies'), 'EVR': (1360901, 'Evercore'),
         'UBS': (1610520, 'UBS')}
# reporting currency and the unit of the tables (values are stored in millions of that currency)
CUR = {'BCS': 'GBP', 'DB': 'EUR'}
THOUSANDS = {'JEF', 'EVR'}
FORMS = ('10-K', '20-F')


def sec_get(url):
    req = urllib.request.Request(url, headers={'User-Agent': SEC_UA, 'Accept-Encoding': 'identity'})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


# ---------- HTML tables to rows of (label, numbers) ----------
class _P(HTMLParser):
    def __init__(self):
        super().__init__(); self.tables = []; self.t = None; self.row = None; self.cell = None

    def handle_starttag(self, tag, a):
        if tag == 'table': self.t = []
        elif tag == 'tr' and self.t is not None: self.row = []
        elif tag in ('td', 'th') and self.row is not None: self.cell = ''

    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self.cell is not None and self.row is not None:
            self.row.append(self.cell.strip()); self.cell = None
        elif tag == 'tr' and self.row is not None and self.t is not None:
            if any(self.row): self.t.append(self.row)
            self.row = None
        elif tag == 'table' and self.t is not None:
            self.tables.append(self.t); self.t = None

    def handle_data(self, d):
        if self.cell is not None: self.cell += d


def _num(c):
    c = c.replace('\xa0', ' ').strip()
    if c in ('—', '-', '–'): return 0.0
    m = re.fullmatch(r'\(?\$?\s*\(?([\d,]+(?:\.\d+)?)\)?\s*%?\)?', c)
    if not m: return None
    g = m.group(1).replace(',', '')
    if not g.strip('.'): return None
    v = float(g)
    return -v if c.startswith('(') or c.endswith(')') else v


def tables(text):
    p = _P(); p.feed(text)
    out = []
    for t in p.tables:
        tr = []
        for r in t:
            cells = [re.sub(r'\s+', ' ', H.unescape(c)).strip() for c in r]
            cells = [c for c in cells if c not in ('', '$', ')', '%')]
            if cells:
                tr.append((cells[0], [n for n in (_num(c) for c in cells[1:]) if n is not None]))
        out.append(tr)
    return out


# ---------- finding the tables ----------
ADV = re.compile(r'^(financial )?advisory( revenues| fees)?$', re.I)
ECM = re.compile(r'^equity( underwriting| issuance| capital markets| origination)?( revenues)?( \(ecm\))?$', re.I)
DCM = re.compile(r'^(debt|fixed income)( underwriting| issuance| capital markets| origination)?( revenues)?( \(dcm\))?(\(a\))?$', re.I)
FEE = re.compile(r'^banking fees$', re.I)   # Barclays before 2019: one figure for all investment banking fees
UW = re.compile(r'^underwriting fees$', re.I)
FIC = re.compile(r'^(fixed income markets|ficc|fixed[- ]income, currenc(y|ies) and commodities( client execution)?|fixed income|fixed income, currency \(fic\) sales & trading|fixed income & currencies \(fic\)|sales & trading \(fic\))$', re.I)
EQM = re.compile(r'^(equity markets|equities|equities client execution|equity|sales & trading \(equity\))$', re.I)
VOL = {'ann': re.compile(r'^announced mergers', re.I), 'cmp': re.compile(r'^completed mergers', re.I),
       'eqo': re.compile(r'^equity and equity-related offerings', re.I), 'dbo': re.compile(r'^(debt|fixed income) offerings', re.I)}


def _clean(l):
    l = re.sub(r'\s*\.{2,}.*$', '', l)                 # dot leaders
    l = re.sub(r'(\s*\(\d\)|(?<=[a-z\)])\d)$', '', l.strip())  # footnote marks: 'Markets1', 'revenues (2)'
    return l.strip()


def _years(t):
    for lab, n in t[:6]:
        if re.fullmatch(r'20\d\d', lab.strip()):
            n = [float(lab.strip())] + list(n)
        n = [v // 10 if 20000 < v < 20310 else v for v in n]  # a footnote digit stuck to the year
        if len(n) >= 2 and all(float(v).is_integer() and 2000 <= v <= 2030 for v in n):
            ys = []
            for v in n:
                if int(v) in ys: break
                ys.append(int(v))
            ok = len(n) % len(ys) == 0 and all(int(n[i]) == ys[i % len(ys)] for i in range(len(n)))
            return ys, (len(n) // len(ys) if ok else 1)
    return None, None


def _vals(n, ys):
    # Jefferies prints each year's amount followed by its % of revenue: take every other column
    if len(n) >= 2 * len(ys) and all(abs(n[2 * i + 1]) < 100 and n[2 * i] > 1000 for i in range(len(ys))):
        return [n[2 * i] for i in range(len(ys))]
    return None


def _pick(n, ys, g):
    v = _vals(n, ys)
    if v: return v
    # Bank of America shows Global Banking, then the total corporation: take the last group
    return n[len(ys) * (g - 1):len(ys) * g] if g > 1 and len(n) >= len(ys) * g else n[:len(ys)]


def parse(text, bank, T=None):
    T = T if T is not None else tables(text)
    found = {}
    last = (None, None)
    for t in T:
        ys, g = _years(t)
        if ys: last = (ys, g)
        elif last[0]: ys, g = last  # a table continued below its header
        else: continue
        labs = [_clean(r[0]) for r in t]
        if 'ib' not in found:
            for i, (lab, n) in enumerate(t):
                if ADV.match(labs[i]) and len(n) >= len(ys):
                    o = {'adv': _pick(n, ys, g)}
                    for j in list(range(i + 1, min(len(t), i + 5))) + list(range(i - 1, max(-1, i - 4), -1)):
                        l2, n2 = labs[j], t[j][1]
                        if len(n2) < len(ys): continue
                        if 'ecm' not in o and ECM.match(l2): o['ecm'] = _pick(n2, ys, g)
                        elif 'dcm' not in o and DCM.match(l2): o['dcm'] = _pick(n2, ys, g)
                        elif 'uw' not in o and bank == 'EVR' and UW.match(l2): o['uw'] = _pick(n2, ys, g)
                        elif bank == 'JEF' and 'ecm' not in o and l2.lower() == 'equities' and j < i: o['ecm'] = _pick(n2, ys, g)  # 2016-17 layout
                        elif bank == 'JEF' and 'dcm' not in o and l2.lower() == 'debt' and j < i: o['dcm'] = _pick(n2, ys, g)
                    if len(o) == 3 or (bank == 'EVR' and 'uw' in o):
                        found['ib'] = (ys, {k: v for k, v in o.items() if k in ('adv', 'uw')} if bank == 'EVR' else o); break
        if 'mk' not in found:
            fi = [i for i, l in enumerate(labs) if FIC.match(l) and len(t[i][1]) >= len(ys)]
            eq = [i for i, l in enumerate(labs) if EQM.match(l) and len(t[i][1]) >= len(ys)]
            ok = True
            if bank == 'MS':
                k = next((i for i, l in enumerate(labs) if l.lower().startswith('total investment banking')), None)
                low = [l.lower() for l in labs]
                if k is not None: fi = [i for i in fi if i > k]; eq = [i for i in eq if i > k]
                elif not ('other' in low and 'total' in low and len(t) <= 8): ok = False
            if bank in ('JPM', 'C') and not any('markets' in labs[i].lower() for i in fi): ok = False
            if bank == 'EVR': ok = False
            te = [i for i, l in enumerate(labs) if l.lower() == 'total equities']
            tf = [i for i, l in enumerate(labs) if l.lower().startswith('total fixed income markets')]
            eq = te or eq; fi = tf or fi
            if ok and fi and eq:
                a = _pick(t[fi[0]][1], ys, g); b = _pick(t[eq[0]][1], ys, g)
                if min(a + b) > (1000 if bank not in THOUSANDS else 1e5): found['mk'] = (ys, {'fic': a, 'eqm': b})
            elif ok and fi and bank == 'DB':  # Deutsche Bank left equities trading in 2019
                a = _pick(t[fi[0]][1], ys, g)
                if min(a) > 1000: found['mk'] = (ys, {'fic': a})
        if 'vol' not in found and bank in ('GS', 'MS') and any(VOL['cmp'].match(r[0]) for r in t):
            ys2, g2 = _years(t)
            if ys2:
                o = {}
                for lab, n in t:
                    for k, p in VOL.items():
                        if p.match(lab) and k not in o and len(n) >= len(ys2): o[k] = _pick(n, ys2, g2)
                found['vol'] = (ys2, o)
    if bank == 'BCS' and 'ib' not in found:
        for t in T:
            r = next((n for lab, n in t if FEE.match(_clean(lab)) and len(n) >= 3), None)
            if r:   # the report's year and the two before it; the caller supplies the year
                found['fee'] = (['y0', 'y1', 'y2'], {'fee': r[:3]})
                break
    out = {}
    div = 1000 if bank in THOUSANDS else 1
    for kind, (ys, o) in found.items():
        for k, vals in o.items():
            for y, v in zip(ys, vals):
                out.setdefault(k, {})[str(y)] = round(v / div, 3) if kind != 'vol' else v
    return out


def ubs(cik, acc, fy):
    """UBS's 20-F is about 30 MB, so its fee note is read from the small data page SEC makes for each note.
    UBS split underwriting into equity and debt until 2020; since then it gives one figure (uw)."""
    base = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/"
    out = {}
    for r in re.findall(r'<Report[^>]*>.*?</Report>', sec_get(base + 'FilingSummary.xml').decode('utf-8', 'ignore'), re.S):
        name, page = re.search(r'<ShortName>(.*?)</ShortName>', r), re.search(r'<HtmlFileName>(.*?)</HtmlFileName>', r)
        if not (name and page and re.match(r'net fee and commission income \(detail', name.group(1), re.I)):
            continue
        # rows are read directly: footnotes in these pages are tables inside the table
        text = sec_get(base + page.group(1)).decode('utf-8', 'ignore')
        for lab, cells in re.findall(r'<a class="a"[^>]*>([^<]*)</a></td>(.*?)</tr>', text, re.S):
            lab = H.unescape(lab).strip()
            n = [v for v in (_num(re.sub(r'<[^>]+>', '', H.unescape(c)).strip()) for c in re.findall(r'<td class="num[p]?">(.*?)</td>', cells, re.S)) if v is not None]
            k = ('uw' if re.match(r'(total )?underwriting fees', lab, re.I) else 'adv' if re.match(r'm&a and corporate finance', lab, re.I)
                 else 'ecm' if re.search(r'equity underwriting', lab, re.I) else 'dcm' if re.search(r'debt underwriting', lab, re.I) else None)
            if k and k not in out and len(n) >= 3:   # the first block is the group; later ones are its bank subsidiary
                out[k] = {str(fy - i): v for i, v in enumerate(n[:3])}
    return out


# ---------- filings ----------
def ten_ks(cik):
    d = json.loads(sec_get(f'https://data.sec.gov/submissions/CIK{cik:010d}.json'))
    out = []

    def add(r):
        for i, f in enumerate(r['form']):
            if f in FORMS and int(r['reportDate'][i][:4]) >= FIRST_FY:
                out.append((r['reportDate'][i], r['accessionNumber'][i], r['primaryDocument'][i], r['filingDate'][i]))
    add(d['filings']['recent'])
    if min((int(x[0][:4]) for x in out), default=9999) > FIRST_FY:
        for f in d['filings'].get('files', []):
            add(json.loads(sec_get('https://data.sec.gov/submissions/' + f['name'])))
    return sorted(set(out))


def doc_url(cik, acc, doc):
    return f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/{doc}"


def update(offline=False, fetch=None):
    cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {'filings': {}}
    if offline:
        return cache
    fetch = fetch or (lambda bank, fy, url: sec_get(url).decode('utf-8', 'ignore'))
    for bank, (cik, name) in BANKS.items():
        try:
            fl = ten_ks(cik)
        except Exception as e:
            log('Banking', f'IB {bank} filings', 'STALE', f'{type(e).__name__}: {e}')
            continue
        for rep, acc, doc, filed in fl:
            if acc in cache['filings']:
                continue
            url = doc_url(cik, acc, doc)
            try:
                if bank == 'UBS':
                    if int(rep[:4]) < 2018:   # francs; the 2018 report restates 2016 and 2017 in dollars
                        continue
                    got = ubs(cik, acc, int(rep[:4]))
                else:
                    got = parse(fetch(bank, rep[:4], url), bank)
                if 'fee' in got:
                    got['fee'] = {str(int(rep[:4]) - i): got['fee'][f'y{i}'] for i in range(3)}
            except Exception as e:
                log('Banking', f'IB {bank} 10-K {rep[:4]}', 'STALE', f'{type(e).__name__}: {e}')
                continue
            cache['filings'][acc] = {'bank': bank, 'fy': int(rep[:4]), 'filed': filed, 'url': url, 'data': got}
            log('Banking', f'IB {bank} 10-K {rep[:4]}', 'ok' if got else 'STALE', ', '.join(sorted(got)) or 'no tables found')
    with open(CACHE, 'w') as f:
        json.dump(cache, f, indent=0, sort_keys=True)
    return cache


def build(cache):
    out = {'built': dt.date.today().isoformat(), 'banks': {}}
    for bank, (cik, name) in BANKS.items():
        fl = sorted((f for f in cache['filings'].values() if f['bank'] == bank), key=lambda f: f['fy'])
        series = {}
        for f in fl:  # later filings overwrite earlier ones: restated figures win
            for k, d in f['data'].items():
                for y, v in d.items():
                    if int(y) >= FIRST_FY:
                        series.setdefault(k, {})[y] = v
        last = fl[-1] if fl else None
        out['banks'][bank] = {
            'name': name, 'cur': CUR.get(bank, 'USD'),
            'series': {k: [[int(y), d[y]] for y in sorted(d)] for k, d in series.items()},
            'latest_fy': last['fy'] if last else None, 'filed': last['filed'] if last else None,
            'url': last['url'] if last else None,
        }
    return out
