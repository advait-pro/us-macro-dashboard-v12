"""Japan's money and goods across the border, for scripts/jp.py: the balance of payments and what Japan owns abroad (Ministry of Finance),
trade by country and by product (Japan Customs; the product tables come as one file a year on e-Stat), and the yen (Bank of Japan and
Ministry of Finance). Yen are in hundreds of millions in the balance of payments and in billions everywhere else."""
import csv
import html
import io
import re
from datetime import datetime

FLOW = 'https://www.mof.go.jp/policy/international_policy/reference/balance_of_payments/bp_trend/'
IIP = 'https://www.mof.go.jp/policy/international_policy/reference/iip/'
CUSTOMS = 'https://www.customs.go.jp/toukei/suii/html/data/d42ma0%02d.csv'
ESTAT = 'https://www.e-stat.go.jp'
LIST = ESTAT + '/en/stat-search/files?page=1&layout=datalist&toukei=00350300&tstat=000001013141&cycle=1&tclass1=000001013195&tclass2=00000101%s&tclass3val=0&metadata=1&data=1'
FX = 'https://www.mof.go.jp/english/policy/international_policy/reference/feio/'
RESERVES = 'https://www.mof.go.jp/policy/international_policy/reference/official_reserve_assets/historical.csv'
MONTHS = dict(zip('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(), range(1, 13)))

# monthly tables: what each column after the month holds
COLUMNS = {
    'main': ('bpnet/sbp/s-1/6s-1-4.csv', 'CA GS GOODS GOODSX GOODSM SERV PRIM SEC CAP FIN FDI PORT DERIV OTHER RES ERR', ('Current account (a+b+c)', 'Net errors & omissions')),
    'services': ('bpnet/sbp/s-2/6s-2-4.csv', 'S_ALL S_TRANSPORT S_TRAVEL S_OTHER S_MAKING S_REPAIR S_BUILD S_INSURE S_FINANCE S_IP S_IT S_BUSINESS S_CULTURE S_GOV', ('Charges for the use of intellectual property n.i.e.', 'Government goods and services, n.i.e.')),
    'income': ('bpnet/sbp/s-3/6s-3-4.csv', 'P_ALL P_PAY P_INVEST P_FDI P_FDIDIV P_FDIKEPT P_FDIINT P_PORT P_PORTDIV P_PORTINT P_OTHER P_ELSE', ('Reinvested earnings', 'Direct Investment')),
}
# the Bank of Japan's "digital-related" services (Bank of Japan Review 2023-E-8): three lines of the services account
DIGITAL = {'D_COPYRIGHT': 'BPBP6JYNSN9062', 'D_COMPUTER': 'BPBP6JYNSN9072', 'D_CONSULT': 'BPBP6JYNSN9082'}


def number(x):
    x = str(x).replace(',', '').replace('△', '-').strip()
    return float(x) if re.fullmatch(r'-?\d+(\.\d+)?', x) else None


def sheet(jp, url):
    return list(csv.reader(io.StringIO(jp.get(url).decode('cp932', 'replace'))))


def flows(jp):
    """The balance of payments by month since 1996, and the current account and income by country since 2014"""
    def table(path, keys, heads):
        rows, keys, out, year = sheet(jp, FLOW + path), keys.split(), {}, None
        top = [re.sub(r'\s+', ' ', c).strip() for r in rows[:36] for c in r]
        if any(h not in top for h in heads):
            raise ValueError(f'{path}: the headings have changed')
        for r in rows:
            m = re.match(r'([A-Z][a-z]{2})', r[3].strip()) if len(r) > 4 else None
            year = r[2].strip() if len(r) > 4 and re.fullmatch(r'\d{4}', r[2].strip()) else year
            if m and m.group(1) in MONTHS and year and number(r[4]) is not None:
                for k, v in zip(keys, r[4:]):
                    if number(v) is not None:
                        out.setdefault(k, {})[f'{year}-{MONTHS[m.group(1)]:02d}-01'] = number(v)
        if len(out) != len(keys):
            raise ValueError(f'{path}: {len(out)} of {len(keys)} columns')
        return out

    def area(n):
        rows, out = sheet(jp, FLOW + f'bparea/rbp/a-1/6a-{n}.csv'), {}
        top = next(i for i, r in enumerate(rows) if 'P.R.China' in r)
        names = [a or b for a, b in zip(rows[top], rows[top - 2])]
        for r in rows[top:]:
            m = re.fullmatch(r'(\d{4})C\.Y\.', r[2].strip()) if len(r) > 5 else None
            if m:
                for k, v in zip(names[5:], r[5:]):
                    if k.strip() and number(v) is not None:
                        out.setdefault(re.sub(r'\s+', ' ', k).strip(), {})[m.group(1)] = number(v)
        return out
    jobs = {k: (lambda a=a: table(*a)) for k, a in COLUMNS.items()}
    jobs |= {'byca': lambda: area(1), 'byincome': lambda: area(5)}
    jobs |= {k: (lambda c=c: jp.boj('BP01', c, '2014')) for k, c in DIGITAL.items()}
    jobs |= {'TRAVELIN': lambda: jp.boj('BP01', 'BPBP6JYNSC2', '1996'), 'TRAVELOUT': lambda: jp.boj('BP01', 'BPBP6JYNSD2', '1996')}
    return jp.each('balance of payments', jobs, 3)


def wealth(jp):
    """What Japan owns and owes abroad: each year end since 1996, each quarter since 2015, and where its companies' investments are"""
    import xlrd

    def yearly():
        s, out = xlrd.open_workbook(file_contents=jp.get(IIP + '6IIP.xls')).sheets()[0], {}
        for i in range(s.nrows):
            v = [x for x in s.row_values(i) if x != '']
            m = re.match(r'End of (\d{4})', str(v[1])) if len(v) > 12 else None
            if m:  # assets and their five kinds, liabilities and their four, net; billions of yen
                out[m.group(1)] = dict(zip('A A_FDI A_PORT A_DERIV A_OTHER A_RES L L_FDI L_PORT L_DERIV L_OTHER NET'.split(), map(float, v[2:])))
                if abs(out[m.group(1)]['A'] - out[m.group(1)]['L'] - out[m.group(1)]['NET']) > 3:
                    raise ValueError(f'{m.group(1)}: assets less liabilities is not the net figure')
        return out

    def quarterly():
        b, out = xlrd.open_workbook(file_contents=jp.get(IIP + 'qiipm6.xls')), {}
        for k, name in (('A', 'Assets'), ('L', 'Liabilities')):
            s, year = b.sheet_by_name(name), None
            for i in range(12, s.nrows):
                v = [x for x in s.row_values(i) if x != '' and not (isinstance(x, str) and '月' in x)]
                if v and re.match(r'(\d{4})/', str(v[0])):
                    year, v = str(v[0])[:4], v[1:]
                if year and len(v) > 5 and number(v[0]) in (3, 6, 9, 12) and number(v[1]):
                    out.setdefault(f'{year}-{int(number(v[0])) - 2:02d}-01', {})[k] = round(number(v[1]), 1)
        return {q: o for q, o in out.items() if len(o) == 2}

    def places():
        page = jp.get('https://www.mof.go.jp/english/policy/international_policy/reference/iip/index.htm').decode('utf-8', 'replace')
        year, url = max((y, u) for u, y in re.findall(r'href="[^"]*?/iip/((?:data/)?rdip_all(\d{4})\.xlsx?)"', page))
        s, out = xlrd.open_workbook(file_contents=jp.get(IIP + url)).sheets()[0], {}
        for i in range(s.nrows):
            v = [x for x in s.row_values(i) if x != '']
            if len(v) >= 6 and isinstance(v[1], float) and isinstance(v[-1], str):
                out[re.sub(r'\s+', ' ', v[-1]).strip()] = round(v[1] / 10, 1)  # hundreds of millions to billions
        if 'Total' not in out or len(out) < 40:
            raise ValueError(f'{len(out)} countries')
        return {'year': year, 'rows': out}
    return jp.each('wealth abroad', {'year': yearly, 'quarter': quarterly, 'places': places}, 3)


# Japan Customs: the region's file, the country's number and the short name printed above its column
PARTNERS = {'KR': (1, '103', 'R KOREA'), 'CN': (1, '105', 'CHINA'), 'TW': (1, '106', 'TAIWAN'), 'HK': (1, '108', 'HG KONG'), 'VN': (1, '110', 'VIETNAM'), 'TH': (1, '111', 'THAILND'), 'SG': (1, '112', 'SNGAPOR'), 'MY': (1, '113', 'MALYSIA'),
            'PH': (1, '117', 'PHILPIN'), 'ID': (1, '118', 'INDNSIA'), 'IN': (1, '123', 'INDIA'), 'AU': (2, '601', 'AUSTRAL'), 'CA': (3, '302', 'CANADA'), 'US': (3, '304', 'USA'), 'MX': (4, '305', 'MEXICO'), 'BR': (4, '410', 'BRAZIL'),
            'GB': (5, '205', 'U KING'), 'NL': (5, '207', 'NETHLDS'), 'FR': (5, '210', 'FRANCE'), 'DE': (5, '213', 'GERMANY'), 'IT': (5, '220', 'ITALY'), 'CH': (5, '215', 'SWITZLD'), 'RU': (6, '224', 'RUSSIA'), 'SA': (7, '137', 'SU ARAB'), 'KW': (7, '138', 'KUWAIT'), 'QA': (7, '140', 'QATAR'), 'AE': (7, '147', 'U ARB E')}
REGIONS = {1: 'ASIA', 2: 'OCEANIA', 3: 'NAMERICA', 4: 'LATAM', 5: 'WEUROPE', 6: 'EEUROPE', 7: 'MIDEAST', 8: 'AFRICA', 10: 'EU', 12: 'ASEAN'}


def partners(jp):
    """Exports and imports by country and region, every month since 1979, in billions of yen"""
    def region(n):
        rows, out = sheet(jp, CUSTOMS % n), {}
        i = next(i for i, r in enumerate(rows) if r and r[0].startswith('Years'))
        head, names = rows[i], rows[i + 1]
        want = {REGIONS[n]: (1, 2)}
        for k, (at, code, name) in PARTNERS.items():
            if at == n:
                a, b = head.index('Exp-' + code), head.index('Imp-' + code)
                if not names[a].strip().startswith(name[:5]):
                    raise ValueError(f'column {code} is {names[a]}, not {name}')
                want[k] = (a, b)
        for r in rows[i + 2:]:
            m = re.match(r'(\d{4})/(\d\d)', r[0]) if r else None
            if m and len(r) == len(head) and number(r[1]):
                for k, (a, b) in want.items():
                    out.setdefault(k, {})[f'{m.group(1)}-{m.group(2)}'] = [round(number(r[a]) / 1e6, 2), round(number(r[b]) / 1e6, 2)]
        return out
    got = jp.each('trade by country', {str(n): (lambda n=n: region(n)) for n in REGIONS}, 3)
    return {k: v for o in got.values() for k, v in o.items()}


# Principal commodity codes of Japan Customs; '-' takes a part out of the line before it. Each set adds up to all trade.
SELL = {'cars': '7050301', 'parts': '70505', 'vehicles': '70503 -7050301 70507', 'othermove': '705 -70503 -70505 -70507', 'chips': '70323', 'chipmach': '70131', 'machines': '701 -70131', 'electrical': '703 -70323',
        'chemicals': '5', 'steel': '611', 'materials': '6 -611', 'instruments': '811', 'food': '0 1', 'raw': '2 3 4', 'gold': '903', 'other': '8 -811 9 -903'}
BUY = {'crude': '30301', 'lng': '3050103', 'coal': '30101', 'fuels': '3 -30301 -3050103 -30101', 'food': '0 1', 'raw': '2 4', 'medicines': '507', 'chemicals': '5 -507', 'clothing': '807', 'materials': '6', 'chips': '70311', 'computers': '70105',
       'phones': '70307', 'electrical': '703 -70311 -70307', 'machines': '701 -70105', 'vehicles': '70501 70503 70504', 'othermove': '705 -70501 -70503 -70504', 'other': '8 -807 9'}
# goods followed country by country, with the quantity: what they are measured in
FOLLOW = {'X': {'cars': '7050301', 'chips': '70323', 'chipmach': '70131', 'steel': '611', 'food': '0 1'}, 'M': {'crude': '30301', 'lng': '3050103', 'coal': '30101', 'chips': '70311', 'phones': '70307', 'computers': '70105', 'cars': '7050101', 'food': '0 1', 'medicines': '507', 'clothing': '807'}}
MONTHLY = {'X': ('cars', 'chips', 'chipmach'), 'M': ('crude', 'lng', 'coal')}
CODE = {v[1]: k for k, v in PARTNERS.items()}
GULF = {'133', '134', '135', '136', '137', '138', '140', '141', '142', '143', '144', '145', '146', '147', '148', '149', '158'}  # the customs office's Middle East


def rule(text):
    return {c.lstrip('-'): -1 if c[0] == '-' else 1 for c in text.split()}


def products(jp, old):
    """Every year's file of products by country, added up into the site's groups. Earlier years are kept and not asked for again."""
    out = {k: old.get(k) or {} for k in ('files', 'world', 'pairs', 'goods', 'month')}
    for side, sub in (('X', '3196'), ('M', '3197')):
        years = {}
        for u in re.findall(r'href="([^"]*year=\d{4}0[^"]*)"', jp.get(LIST % sub).decode('utf-8', 'replace')):
            years[re.search(r'year=(\d{4})', u).group(1)] = ESTAT + html.unescape(u)
        if len(years) < 30:
            raise ValueError(f'{len(years)} years listed')
        for y in sorted(years)[-2:]:
            ids = list(dict.fromkeys(re.findall(r'statInfId=(\d+)&(?:amp;)?fileKind=1', jp.get(years[y]).decode('utf-8', 'replace'))))
            if not ids:
                raise ValueError(f'{y}: no file')
            if y == max(years) or out['files'].get(side + y) != ids:
                add_year(out, side, y, [jp.get(f'{ESTAT}/en/stat-search/file-download?statInfId={i}&fileKind=1') for i in ids])
                out['files'][side + y] = ids
    return out


def add_year(out, side, year, files):
    """Adds one year of one direction of trade to the summary"""
    groups = {k: rule(v) for k, v in (SELL if side == 'X' else BUY).items()}
    follow = {k: rule(v) for k, v in FOLLOW[side].items()}
    use, track = {}, {}
    for k, o in groups.items():
        for c, sign in o.items():
            use.setdefault(c, []).append((k, sign))
    for k, o in follow.items():
        for c, sign in o.items():
            track.setdefault(c, []).append((k, sign))
    world, total, pair, goods = {k: [0] * 12 for k in groups}, [0] * 12, {c: dict.fromkeys(groups, 0) for c in ('US', 'CN')}, {k: {} for k in follow}
    for blob in files:
        rows = csv.reader(io.StringIO(blob.decode('utf-8-sig', 'replace')))
        head = next(rows)
        if head[:7] != ['Exp or Imp', 'Year', 'Commodity', 'Country', 'Unit', 'Quantity-Year', 'Value-Year'] or len(head) < 31:
            raise ValueError(f'{year}: the columns have changed')
        for r in rows:
            if len(r) < 31:  # the last line of some files is only an end mark
                continue
            c = r[2].strip("' ")
            if c not in use and c not in track and len(c) > 1:
                continue
            if r[1] != year or r[0] != ('1' if side == 'X' else '2'):
                raise ValueError(f'asked for {side}{year}, got {r[:3]}')
            v, q = [int(x or 0) for x in r[8:31:2]], [int(x or 0) for x in r[7:31:2]]
            place = CODE.get(r[3].strip("' "))
            if len(c) == 1:
                total = [a + b for a, b in zip(total, v)]
            for k, sign in use.get(c, ()):
                world[k] = [a + sign * b for a, b in zip(world[k], v)]
                if place in pair:
                    pair[place][k] += sign * sum(v)
            for k, sign in track.get(c, ()):
                o = goods[k].setdefault(r[3].strip("' "), [[0] * 12, [0] * 12])
                o[0], o[1] = [a + sign * b for a, b in zip(o[0], v)], [a + sign * b for a, b in zip(o[1], q)]
    if [sum(world[k][m] for k in world) for m in range(12)] != total:
        raise ValueError(f'{side}{year}: the groups do not add up to all trade')
    last = max(m for m in range(12) if total[m]) + 1
    bn = lambda x: round(x / 1e6, 2)
    for k, v in world.items():
        o = out['world'].setdefault(side, {}).setdefault(k, {})
        for m in range(last):
            o[f'{year}-{m + 1:02d}'] = bn(v[m])
    for p, o in pair.items():
        out['pairs'].setdefault(side, {}).setdefault(p, {})[year] = {k: bn(v) for k, v in o.items()}
    for k, places in goods.items():
        # every place with at least a hundredth of the year's trade by name; the sum of all of them is always kept
        whole = sum(sum(o[0]) for o in places.values()) or 1
        rows = {c: [bn(sum(o[0])), sum(o[1])] for c, o in places.items() if sum(o[0]) >= whole / 100}
        add = lambda some: [[sum(o[i][m] for o in some) for m in range(12)] for i in (0, 1)]
        every, gulf = add(list(places.values())), add([o for c, o in places.items() if c in GULF])
        rows['ALL'], rows['MIDEAST'] = ([bn(sum(o[0])), sum(o[1])] for o in (every, gulf))
        out['goods'].setdefault(side, {}).setdefault(k, {})[year] = rows
        if k in MONTHLY[side] and year >= '2000':
            keep = out['month'].setdefault(side, {}).setdefault(k, {})
            for c, o in {**{c: places[c] for c in rows if c in places}, 'ALL': every, 'MIDEAST': gulf}.items():
                for m in range(last):
                    keep.setdefault(c, {})[f'{year}-{m + 1:02d}'] = [bn(o[0][m]), o[1][m]]


def yen(jp, old):
    """The yen against the dollar and against all partners, what the government spent to steer it, and the reserves it holds"""
    def steps():
        rows, out, year, month, last = sheet(jp, FX + 'foreign_exchange_intervention_operations.csv'), {}, None, None, None
        for r in rows:
            if len(r) < 9:
                continue
            q = re.match(r'([A-Z][a-z]+) - ([A-Z][a-z]+) (\d{4})', r[3].strip())
            if q:  # the total of a quarter: the day-by-day amounts above it must come to the same
                last = f'{q.group(3)}-{MONTHS[q.group(2)[:3]]:02d}'
                mine = sum(a for d, a, _ in out.values() if f'{q.group(3)}-{MONTHS[q.group(1)[:3]]:02d}' <= d[:7] <= last)
                if number(r[6]) is not None and abs(mine - number(r[6])) > 5:
                    raise ValueError(f'{r[3]}: {mine} against {r[6]}')
                continue
            year = r[3].strip() if re.fullmatch(r'\d{4}', r[3].strip()) else year
            month = MONTHS.get(r[4].strip()[:3], month) if r[4].strip() else month
            if year and month and number(r[5]) and number(r[6]) is not None and '(' in r[8]:
                out[len(out)] = (f'{year}-{month:02d}-{int(number(r[5])):02d}', number(r[6]), re.sub(r'\s+', ' ', r[8]).strip())
        return {'to': last, 'rows': list(out.values())}

    def since():
        """Each monthly notice gives only the sum for about four weeks; earlier notices are kept until the quarter's own table covers them"""
        u = jp.link(FX + 'index.html', r'feio/monthly/\d+e\.html')
        t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', jp.get(u).decode('utf-8', 'replace'))))
        m = re.search(r'([A-Z][a-z]+ \d{1,2}, \d{4}) ?(?:-|–|through|to) ?([A-Z][a-z]+ \d{1,2}, \d{4}).{0,200}?([\d,.]+) ?(billion|million|trillion)? ?yen', t, re.I) or re.search(r'([A-Z][a-z]+ \d{1,2}, \d{4}) ?(?:-|–|through|to) ?([A-Z][a-z]+ \d{1,2}, \d{4}).{0,200}?(?:¥|￥|\\) ?([\d,.]+) ?(billion|million|trillion)?', t, re.I)
        if not m:
            raise ValueError('the notice reads differently: ' + t[:200])
        kept = {n['to']: n for n in old.get('since') or []}
        kept[m.group(2)] = {'from': m.group(1), 'to': m.group(2), 'billions': number(m.group(3)) * {'million': 1e-3, 'billion': 1, 'trillion': 1e3, None: 1e-9}[m.group(4) and m.group(4).lower()]}
        return sorted(kept.values(), key=lambda n: datetime.strptime(n['to'], '%B %d, %Y'))[-4:]

    def reserves():
        rows, out, year = sheet(jp, RESERVES), {}, None
        for r in rows:
            era = re.fullmatch(r'令和(\d+)年', r[0].strip()) if r else None  # recent rows give the year only as a year of the Reiwa era
            year = r[2].strip() if len(r) > 8 and re.fullmatch(r'\d{4}', r[2].strip()) else str(2018 + int(era.group(1))) if era else year
            m = MONTHS.get(r[3].strip()[:3]) if len(r) > 8 else None
            if year and m and number(r[4]):  # millions of dollars: everything, foreign money, of which securities
                out[f'{year}-{m:02d}-01'] = [number(r[4]), number(r[5]), number(r[6])]
        return out
    return jp.each('the yen', {'USDJPYD': lambda: jp.boj('FM08', 'FXERD04', '1998'), 'USDJPYM': lambda: jp.boj('FM08', 'FXERM07', '1973'), 'NOMINAL': lambda: jp.boj('FM09', 'FX180110001', '1970'), 'REAL': lambda: jp.boj('FM09', 'FX180110002', '1970'), 'steps': steps, 'since': since, 'reserves': reserves}, 3)
