"""India: banks, non-bank lenders, mutual funds, vehicle registrations and auction yields. Called by india_site.build(); reads archive/in/.
Money is in billions of rupees. Yearly bank figures are at the end of March."""
import re

SHORT = {m: i + 1 for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}


def nums(r, num):
    """Every number in a row after its label, skipping growth and share figures in brackets"""
    return [num(c) for c in r[1:] if num(c) is not None and not str(c).strip().startswith('(')]


def when(c):
    m = re.search(r'(March|Mar|Sept?|September|December)\b.*?(20\d\d)', str(c))
    return m and f"{m[2]}-{dict(M='03-31', S='09-30', D='12-31')[m[1][0]]}"


def dates(T):
    """Dates over the columns of a table: written whole in one cell, or split into 'End-March' above and the year below"""
    for i, r in enumerate(T[:8]):
        d = [when(c) for c in r if when(c)]
        if len(d) >= 2:
            return d
        h = [c for c in r if re.search('March|September', str(c))]
        if len(h) >= 2 and i + 1 < len(T):
            y = [c for c in T[i + 1] if re.fullmatch(r'20\d\d', str(c).strip())]
            if len(y) >= len(h):
                return [when(f'{a} {b}') for a, b in zip(h, y)]
    return []


LOANS = {'farm': r'(1\. ?)?Agriculture', 'industry': r'2\. ?Industry', 'services': r'3\. ?Services', 'retail': r'4\. ?Retail Loans', 'other': r'5\. ?Other', 'total': r'(I\. ?)?Gross Advances',
         'vehicle': r'4\.\d+ ?Vehicle', 'gold': r'4\.\d+ ?Advances to Individuals against Gold', 'micro': r'4\.\d+ ?Micro', 'house': r'4\.\d+ ?Housing'}
FUNDS = {'bonds': r'\d\. ?Debentures', 'banks': r'\d\. ?Bank borrow', 'institutions': r'\d\. ?Borrowings from FIs', 'companies': r'\d\. ?Inter-corp', 'paper': r'\d\. ?Commercial paper', 'government': r'\d\. ?Borrowings from gov', 'sub': r'\d\. ?Subordinated', 'other': r'\d\. ?Other borrow', 'total': r'(\d\. ?)?Total borrow'}
BOOK = {'assets': r'Total Liab', 'loans': r'1\. ?Loans and Adv', 'deposits': r'2\. ?Public Dep', 'bankborrow': r'4\. ?Bank Borr'}

HFC = {'assets': 'Total Liab', 'loans': 'Loans and adv', 'deposits': 'Public dep', 'bonds': 'Debentures', 'bankborrow': 'Bank borr'}


def nbfc(N, num):
    out = {'loans': {}, 'funds': {}, 'book': {}, 'profit': {}, 'hfc': {}, 'types': {}, 'system': {}, 'retail': {}, 'industry': {}, 'fundshare': {}, 'layers': {}, 'src': []}

    def put(box, rows, D, step=1):
        """rows: {name: pattern}. A later report replaces an earlier one for the same date"""
        for T in rows:
            for k, pat in D[1].items():
                r = next((r for r in T if re.match(pat, r[0].strip(), re.I)), None)
                if not r:
                    continue
                v = nums(r, num)
                for i, d in enumerate(D[0]):
                    if i * step < len(v):
                        box.setdefault(k, {})[d] = v[i * step] / 100

    for key in sorted((k for k in N if k.startswith('report')), key=lambda k: k[6:]):
        for T in N[key]['tables']:
            h = ' '.join(c for r in T[:3] for c in r)
            if re.search('Sectoral Credit', h):
                put(out['loans'], [T], (dates(T), LOANS))
            elif re.search('Sources of Borrowings of NBFCs', h) and 'ND-SI' not in h:
                put(out['funds'], [T], (dates(T), FUNDS))
            elif re.search('Abridged Balance Sheet of NBFCs', h):
                put(out['book'], [T], (dates(T), BOOK), 3)
            elif re.search('Consolidated Balance Sheet of HFCs', h, re.I):
                y = []
                for c in (c for r in T[:4] for c in r[1:]):
                    m = re.fullmatch(r'(?:At end-March )?(20\d\d)', c.strip())
                    if m and m[1] not in y:
                        y.append(m[1])
                # with a split into size layers, the numbering row marks the column that adds the others up: '2(3+4)' or '4(2+3)'
                col = [int(re.match(r'\d+', c)[0]) - 2 for r in T[:6] for c in r if re.fullmatch(r'\d+\(\d+\+\d+\)', c.strip())] or list(range(len(y)))
                for r in T:
                    n = r[1:] if re.fullmatch(r'\d+', r[0].strip()) else r
                    lab = re.sub(r'^\d+\.? ?', '', n[0].strip())
                    k = next((k for k, pat in HFC.items() if re.match(pat, lab, re.I)), None)
                    if k:
                        for d, i in zip(y, col):
                            if i + 1 < len(n) and num(n[i + 1]) is not None:
                                out['hfc'].setdefault(k, {})[f'{d}-03-31'] = num(n[i + 1]) / 100
            elif re.search('Financial Parameters of the NBFC', h):
                y = [c.strip() for r in T[:6] for c in r if re.fullmatch(r'20\d\d-\d\d', c.strip())][:2]
                rr = [r for r in T if any(re.search('Net Profit', str(c)) for c in r[:2])]
                if len(rr) >= 2 and len(y) == 2:
                    v = [num(c) for c in rr[-1][1:] if num(c) is not None]
                    for i, d in enumerate(y):
                        if i * 3 < len(v):
                            out['profit'][f'{int(d[:4]) + 1}-03-31'] = v[i * 3]
            elif re.search('Composition of NBFCs', h):
                d = next((when(c) for r in T[:4] for c in r if when(c)), None)
                out['layers'] = {'date': d, 't': [[r[0], num(r[-2]), num(r[-1])] for r in T if r[0].startswith('NBFC-') and num(r[-1]) is not None]}
        out['src'].append([N[key]['title'], N[key]['url']])
    for key in sorted((k for k in N if k.startswith('review')), key=lambda k: int(k[6:])):
        for T in N[key]['tables']:
            h = ' '.join(c for r in T[:5] for c in r)
            y = next(([c.strip() for c in r if re.fullmatch(r'20\d\d', c.strip())] for r in T[:9] if sum(bool(re.fullmatch(r'20\d\d', c.strip())) for c in r) >= 3), [])
            y = y[:next((i for i, a in enumerate(y) if a in y[:i]), len(y))]  # years repeated further right are the growth columns
            if 'end-March' in h or 'End-March' in h:
                y = [f'{a}-03-31' for a in y]
                rows = [(re.sub(r'^\d+(\.\d+)?\.? ?', '', r[0]).strip(), nums(r, num)) for r in T if len(nums(r, num)) >= 3 and re.search('[A-Za-z]', r[0])]
                tab = lambda k: {n: {d: v[i] / k for i, d in enumerate(y[:len(v)])} for n, v in rows}  # noqa: E731
                if re.search('Abridged Balance', h):
                    A = tab(100)
                    for k, pat in (('assets', 'Total liab'), ('loans', 'Loans and adv'), ('deposits', 'Public dep'), ('bankborrow', r'a\. ?Bank borr'), ('borrow', 'Total borr')):
                        r = next((v for n, v in A.items() if re.match(pat, n, re.I)), None)
                        if r:
                            out['book'].setdefault(k, {}).update({d: r[d] for d in y[:3]})
                elif re.search('Sources of Borr', h):
                    out['fundshare'] = tab(1)
                elif re.search('Credit to Industry', h):
                    out['industry'] = {n: {d: v[d] for d in y[:3]} for n, v in tab(100).items()}
                elif re.search('Retail Credit', h):
                    out['retail'] = {n: {d: v[d] for d in y[:3]} for n, v in tab(100).items()}
                elif re.search('Structure of Indian Financial System', h):
                    out['system'] = tab(1)
        out['src'].append([N[key]['title'], N[key]['url']])
    # industry and 'other' as one line: government-owned power and infrastructure lenders moved from one to the other between reports
    L = out['loans']
    L['indother'] = {d: v + L['other'].get(d, 0) for d, v in L.get('industry', {}).items()}
    return out


def banks(R, B, num, fy):
    """Lending, deposits and borrowings of scheduled commercial banks by month; other bank groups by year"""
    rows = lambda k: [r for t in R[k]['tables'] for r in t]  # noqa: E731
    S, y = {}, None
    for r in rows('h167'):
        m = re.fullmatch(r'20\d\d', r[0].strip())
        if m:
            y = m[0]
        elif y and r[0].strip()[:3] in SHORT and len(r) >= 16:
            d = f'{y}-{SHORT[r[0].strip()[:3]]:02d}-01'
            for k, c in (('BKDEP', 3), ('BKRBI', 4), ('BKINV', 9), ('BKFOOD', 10), ('BKNONFOOD', 11), ('BKLOAN', 12)):
                if num(r[c]) is not None:
                    S.setdefault(k, {})[d] = num(r[c]) / 100
    # the monthly Bulletin's table 14 for the months after the yearly table, and for borrowings
    PAT = {'BKDEP': r'2\.1 Aggregate Dep', 'BKBOR': r'2\.2 Borrowings', 'BKRBI': r'3\. Borrowings from Reserve', 'BKINV': r'6\. Investment', 'BKLOAN': r'7\. Bank Credit', 'BKFOOD': r'7a'}
    for k in sorted(x for x in B if x != 'asked'):
        T = [r for t in ((B[k].get('banks') or {}).get('tables') or []) for r in t]
        mo = next((r for r in T if len(r) >= 6 and all(re.match(r'[A-Z][a-z]{2}\.?$', c.strip()) for c in r[:6])), None)
        if not mo:
            continue
        mo, iy, im = [SHORT[c.strip()[:3]] for c in mo[3:6]], int(k[:4]), int(k[5:])
        at = [f'{iy - (m > im)}-{m:02d}-01' for m in mo[1:]]
        at = [f'{int(at[1][:4]) - 1}-{mo[0]:02d}-01'] + at
        for n, pat in PAT.items():
            r = next((r for r in T if re.match(pat, r[0].strip())), None)
            if r and len(r) >= 9:
                for d, c in zip(at, r[6:9]):
                    if num(c) is not None:
                        S.setdefault(n, {})[d] = num(c) / 100
    S['BKCD'] = {d: v / S['BKDEP'][d] * 100 for d, v in S['BKLOAN'].items() if d in S['BKDEP']}
    # since 1990, end of March
    old = {}
    for r in rows('h41'):
        m = re.match(r'(\d{4}-\d\d)$', r[0].strip())
        if m and len(r) in (7, 10):
            for k, c in ((('dep', 3),) if len(r) == 7 else (('inv', 3), ('loan', 6))):
                if num(r[c]):
                    old.setdefault(k, {})[fy(m[1], 'end')] = num(r[c]) / 100
    S['BKCDY'] = {d: v / old['dep'][d] * 100 for d, v in old['loan'].items() if d in old['dep']}
    S['BKLOANY'], S['BKDEPY'] = old['loan'], old['dep']
    # balance sheet: what banks owe and own
    sheet = {'dep': {}, 'bor': {}, 'cap': {}, 'loan': {}, 'inv': {}}
    for r in rows('h49'):
        m = re.match(r'(\d{4}-\d\d)$', r[0].strip())
        if m and len(r) == 6:
            for k, v in (('dep', num(r[3])), ('bor', num(r[4])), ('cap', (num(r[1]) or 0) + (num(r[2]) or 0))):
                sheet[k][fy(m[1], 'end')] = v / 100
        elif m and len(r) == 8:
            sheet['inv'][fy(m[1], 'end')], sheet['loan'][fy(m[1], 'end')] = num(r[3]) / 100, num(r[4]) / 100
    npa, g = {}, None
    for r in rows('h50'):
        if re.match(r'(Scheduled|Public|Private|Foreign|Small)', r[0]) and not any(r[1:]):
            g = {'S': 'all', 'P': 'public', 'F': 'foreign'}.get(r[0][0], '')
            g = 'private' if r[0].startswith('Priv') else 'small' if r[0].startswith('Small') else g
        elif g and re.match(r'\d{4}-\d\d', r[0]) and len(r) >= 9:
            d = fy(r[0][:7], 'end')
            npa.setdefault(g, {})[d] = num(r[4])
            npa.setdefault('L' + g, {})[d] = (num(r[1]) or 0) / 100
    for r in rows('h56'):
        if re.match(r'\d{4}-\d\d', r[0]) and num(r[1]) is not None:
            npa.setdefault('urban', {})[fy(r[0][:7], 'end')] = num(r[1])
            npa.setdefault('state', {})[fy(r[0][:7], 'end')] = num(r[2])
    other = {'rrbdep': {}, 'rrbloan': {}, 'coopdep': {}, 'cooploan': {}}
    for k, t, c in (('rrbdep', 'h53', 3), ('rrbloan', 'h53', 4), ('coopdep', 'h54', 1), ('cooploan', 'h54', 9)):
        for r in rows(t):
            if re.match(r'\d{4}-\d\d', r[0]) and len(r) > c and num(r[c]) is not None:
                other[k][fy(r[0][:7], 'end')] = num(r[c]) / 100
    # all lending to companies and people by where it comes from (Bulletin table 18b)
    flow = {}
    F = {'bank': r'1\. ?Non-Food Bank', 'bonds': r'2\.1\.1', 'paper': r'2\.1\.2', 'hfc': r'2\.1\.3', 'aifi': r'2\.1\.4', 'nbfc': r'2\.1\.5', 'ecb': r'2\.2\.1', 'trade': r'2\.2\.2', 'total': r'3\. ?Total'}
    for k in sorted(x for x in B if x != 'asked'):
        T = [r for t in ((B[k].get('commercial') or {}).get('tables') or []) for r in t]
        hd = next((r for r in T if any('As on' in c for c in r)), None)
        yr = next((r for r in T if sum(bool(re.match(r'20\d\d( P)?$', c.strip())) for c in r) >= 6), None)
        if not hd or not yr:
            continue
        m = re.search(r'As on (\w{3})\w* (\d+)', ' '.join(hd))
        at = [f'{c.strip()[:4]}-03-31' for c in yr[:3]] + [f'{c.strip()[:4]}-{SHORT[m[1]]:02d}-{int(m[2]):02d}' for c in yr[3:6]]
        for n, pat in F.items():
            r = next((r for r in T if re.match(pat, r[0].strip())), None)
            if r:
                for d, c in zip(at, r[1:7]):
                    if num(c) is not None:
                        flow.setdefault(n, {})[d] = num(c) / 100
    flow = {k: {d: v for d, v in s.items() if d in flow['ecb'] and d in flow['nbfc']} for k, s in flow.items()}  # a first look at a month has bank loans only
    return S, {'sheet': sheet, 'npa': npa, 'other': other, 'flow': flow}


def funds(R, num):
    """Mutual funds: assets each March, and net money in by fund house each year (Reserve Bank Handbook tables 68 and 62)"""
    aum = {f'{r[0].strip()}-03-31': num(r[1]) / 100 for t in R['h68']['tables'] for r in t if re.fullmatch(r'(19|20)\d\d', r[0].strip()) and num(r[1])}
    yrs, H, tot = None, {}, {}
    for t in R['h62']['tables']:
        for r in t:
            if re.search('Mutual Fund/Year', r[0]):
                yrs = [c.strip() for c in r[1:]]
            elif yrs and len(r) == len(yrs) + 1 and not re.fullmatch(r'\d+', r[0].strip()) and r[0].strip():
                v = {y: num(c) / 100 for y, c in zip(yrs, r[1:]) if num(c) is not None}
                if r[0].strip() == 'Total':
                    tot = v
                elif v:
                    H[re.sub(r'\s*Mutual Fund.*$', '', r[0]).strip()] = v
    last = max(tot)
    return {'aum': aum, 'flow': tot, 'last': last, 'houses': H}


KINDS = {'two': r'M-?Cycle|Moped|Motorised Cycle|Motor Cycle', 'three': r'Three Wheeler|E-Rickshaw', 'car': r'Motor Car$|Motor Cab$|Maxi Cab$|Luxury Cab$', 'tractor': r'Agricultural Tractor$',
         'goods': r'Goods Carrier$|Articulated|Dumper|Tractor \(Commercial\)', 'bus': r'Bus$|Educational|Omni Bus|Private Service Vehicle$'}
FUEL = {'petrol': r'Petrol(\(E20\))?$|Petrol(\(E20\))?/LPG|Petrol/(Ethanol|Methanol)|Ethanol', 'diesel': r'Diesel$|Diesel/Hybrid|Dual Diesel', 'gas': r'CNG|LPG|LNG|Petrol(\(E20\))?/CNG', 'ev': r'Pure EV|Electric', 'hybrid': r'Hybrid|Plug-in'}
VAHAN = {'Ut Of Dnh And Dd': 'DN', 'Jammu And Kashmir': 'JK', 'Andaman & Nicobar Island': 'AN'}


def vehicles(V, states):
    """Registrations a month, thousands, by kind and fuel; and by state"""
    def group(box, G, first=()):
        out, tot = {}, {}
        for n, s in box.items():
            k = next((k for k in (*first, *G) if re.match(G[k], n) or (k == 'hybrid' and 'Hybrid' in n)), 'other')
            for d, v in s.items():
                out.setdefault(k, {})[d + '-01'] = out.get(k, {}).get(d + '-01', 0) + v / 1000
                tot[d + '-01'] = tot.get(d + '-01', 0) + v / 1000
        return out, tot
    if not V.get('class'):
        return None
    kind, tot = group(V['class'], KINDS)
    fuel, ft = group(V['fuel'], FUEL, ('hybrid', 'ev'))
    name = {**{n.lower(): c for c, n in states.items()}, **{k.lower(): v for k, v in VAHAN.items()}}
    st = {}
    for n, box in V['states'].items():
        g, t = group(box, KINDS)
        st[name[n.lower()]] = {'all': t, 'two': g.get('two', {}), 'car': g.get('car', {}), 'tractor': g.get('tractor', {})}
    end = max(tot)[:7]
    ago = f'{int(end[:4]) - 1}{end[4:]}'
    mk = []
    for n, s in V['maker'].items():
        mk.append([n, sum(v for d, v in s.items() if end[:4] <= d <= end), sum(v for d, v in s.items() if ago[:4] <= d <= ago)])  # this year so far, and the same months a year before
    mk.sort(key=lambda r: -r[1])
    return {'kind': kind, 'total': tot, 'fuel': fuel, 'fueltotal': ft, 'states': st, 'makers': mk[:25], 'end': end}


def auctions(A, num):
    """[[date, 'T-bill' or bond name, years to run, yield %]], oldest first. Years to run for a bond: the year it is repaid less the year of sale, so within a year of the truth"""
    out = []
    for k, a in A.items():
        if not isinstance(a, dict) or 'date' not in a:
            continue
        cols = [c for c in a['cols'][1:] if re.search(r'\d', c)]
        ys = [re.search(r'(\d{1,2}\.\d+) ?%', c) for c in a['yields'] if re.search(r'\d\.\d+ ?%', c) or re.fullmatch(r'(NA|NIL|-|N\.?A\.?)', c.strip(), re.I)]
        if len(ys) != len(cols):
            continue
        for c, y in zip(cols, ys):
            d, b = re.match(r'(\d+)-? ?Day', c), re.search(r'(20\d\d)', c)
            if y and re.search('SGrB|FRB|Floating|Green', c) is None and (d or b):
                out.append([a['date'], f'{d[1]}-day bill' if d else re.sub(r'\s+', ' ', c).strip('* '), round(int(d[1]) / 365, 3) if d else int(b[1]) - int(a['date'][:4]), float(y[1])])
    return sorted(out)
