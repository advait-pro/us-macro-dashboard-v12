"""Render site/data/stories.json with site/data/history.json exactly as site/js/stories.js does, so every
figure in a story can be read and checked before it is published. Usage: python3 tools/stories/check.py [tab]
For a country's stories (uk_stories.json with uk_history.json): python3 tools/stories/check.py uk, or uk-rates; the same with in for India and de for Germany
Exits 1 if any placeholder has no value or a story names a series history.json lacks."""
from decimal import ROUND_HALF_UP, Decimal
import json, os, re, sys, datetime as dt
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'site', 'data') + os.sep
TAB = sys.argv[1] if len(sys.argv) > 1 else ''
PRE = TAB[:2] + '_' if re.match(r'(uk|in|de)(-|$)', TAB) else ''
if len(TAB) == 2: TAB = ''
H = json.load(open(f'{SITE}{PRE}history.json'))
def T(s): return dt.date(int(s[:4]), int(s[5:7]), 1 if len(s) <= 7 else int(s[8:10]))
def ym(d): return f'{d.year}-{d.month:02d}'
def transform(pts, how):
    if not how or how == 'none': return pts
    by = {ym(t): v for t, v in pts}; out = []
    for t, v in pts:
        if how == 'yoy':
            p = by.get(f'{t.year-1}-{t.month:02d}')
            if p: out.append((t, (v / p - 1) * 100))
        if how == 'chg':
            m = dt.date(t.year - (t.month == 1), 12 if t.month == 1 else t.month - 1, 1); p = by.get(ym(m))
            if p is not None: out.append((t, v - p))
    return out
def end_of(a): return T(a) + dt.timedelta(days=27 if len(a) == 7 else 0)
def value_at(pts, a):
    t = T(a); best = None
    for p in pts:
        if p[0] <= t + dt.timedelta(days=5 if len(a) == 7 else 0): best = p
        else: break
    if best and (t - best[0]).days > 100: return None
    return best
MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
def num(v, d): return f'{Decimal(repr(round(float(v), 10))).quantize(Decimal(1).scaleb(-d), ROUND_HALF_UP):,}'  # halves round up, as toLocaleString does in the browser
def fmt(v, f='num1'):
    if f == 'mo': return v
    m = re.match(r'([a-z]+)(\d)?(a)?$', f or 'num1'); k, d = m.group(1), int(m.group(2) if m.group(2) is not None else 1)
    if m.group(3): v = abs(v); return fmt(v, k + str(d)).lstrip('+')
    sg = lambda v: '+' if v > 0 else '−' if v < 0 else ''
    return {'pct': lambda: f'{sg(v) if v < 0 else ""}{abs(v):.{d}f}%', 'spct': lambda: f'{sg(v)}{abs(v):.{d}f}%', 'pp': lambda: f'{sg(v)}{abs(v):.{d}f} points', 'bp': lambda: f'{sg(v)}{abs(round(v*100))} bp',
            'num': lambda: num(v, d), 'usd': lambda: ('−' if v < 0 else '') + '$' + num(abs(v), d), 'k': lambda: num(v, d) + ' thousand', 'x': lambda: f'{v:.{d}f}×',
            'tm': lambda: ('−' if v < 0 else '') + f'${abs(v)/1e6:.{d}f} trillion', 'bm': lambda: ('−' if v < 0 else '') + f'${num(abs(v)/1e3, d)} billion', 'tb': lambda: ('−' if v < 0 else '') + f'${abs(v)/1e3:.{d}f} trillion',
            'y': lambda: str(round(v)), 'mb': lambda: f'{num(v/1e3, d)} million'}[k]().replace('-', '−', 1)
RX = re.compile(r'\{(v|d|pch|max|min|maxd|mind):([A-Za-z0-9_]+)(?::(yoy|chg|none))?@(\d{4}-\d{2}(?:-\d{2})?)(?:\.\.(\d{4}-\d{2}(?:-\d{2})?))?(?:\|([a-z]+\d?a?))?\}')
RS = re.compile(r'\{s:([A-Z0-9_]+)\|([a-z]+\d?a?)\}')
missing = []
def fill(text):
    def rp(m):
        op, sid, tr, a, b, f = m.groups()
        pts = transform([(T(d), v) for d, v in H['series'].get(sid, [])], tr)
        def miss(w): missing.append(f'{m.group(0)}: {w}'); return '<<MISSING>>'
        if not pts: return miss('no data')
        if op == 'v':
            p = value_at(pts, a); return fmt(p[1], f) if p else miss('no value')
        if not b: return miss('range')
        if op in ('d', 'pch'):
            p, q = value_at(pts, a), value_at(pts, b)
            if not p or not q: return miss('no value')
            return fmt(q[1] - p[1], f) if op == 'd' else fmt((q[1] / p[1] - 1) * 100, f or 'spct0')
        win = [p for p in pts if T(a) <= p[0] <= end_of(b)]
        if not win: return miss('empty')
        pick = (max if op.startswith('max') else min)(win, key=lambda p: p[1])
        if op.endswith('d'):
            t = pick[0]
            return str(t.year) if f == 'yr' else f'Q{(t.month-1)//3+1} {t.year}' if f == 'q' else f'{MON[t.month-1]} {t.year}'
        return fmt(pick[1], f)
    def st(m):
        v = H.get('stats', {}).get(m.group(1))
        if v is None: missing.append(f'{m.group(0)}: no such result'); return '<<MISSING>>'
        return fmt(v, m.group(2))
    return RS.sub(st, RX.sub(rp, text))
def routes():
    # view -> set of sub ids, read from the site code, so a link to a page that does not exist is caught
    js = os.path.join(SITE, '..', 'js')
    app = open(os.path.join(js, 'app.js')).read()
    views = re.search(r'const VIEWS = \{([^}]*)\}', app).group(1).replace(' ', '').split(',')
    out = {}
    for v in views:
        f = os.path.join(js, 'views', v + '.js')
        src = open(f).read() if os.path.exists(f) else ''
        m = re.search(r'export const SUBS = \[(.*?)\];', src, re.S)
        out[v] = set(re.findall(r"\['([a-z0-9-]+)',", m.group(1))) if m else set()
        out[v].add('stories')
    # the countries' views: 'uk-rates': ukrates, defined in a file of its own or in one that holds several
    code = {f: open(os.path.join(js, 'views', f)).read() for f in os.listdir(os.path.join(js, 'views')) if f.endswith('.js')}
    for v, name in re.findall(r"'([a-z]{2}-[a-z]+)': (\w+)", re.search(r'const VIEWS = \{(.*?)\};', app, re.S).group(1)):
        src = code.get(name + '.js', '')
        m = re.search(r'export const SUBS = \[(.*?)\];', src, re.S) or next((m for m in (re.search(r'export const ' + name + r' = \{ (?:SUBS: (?:\[(.*?)\]\],|(\w+),)|(SUBS),)', c, re.S) for c in code.values()) if m), None)
        text = (m.group(1) or '') if m else ''
        if m and (m.lastindex or 0) >= 2:  # the list is kept under a name of its own in the same file
            text = next((x.group(1) for x in (re.search(r'const ' + m.group(m.lastindex) + r' = \[(.*?)\];', c, re.S) for c in code.values() if c == m.string) if x), '')
        out[v] = set(re.findall(r"\['([a-z0-9-]+)',", text))
        out[v].add('stories')
    return out

def check_link(href, R):
    m = re.match(r'#([a-z-]+)(?:\?s=([a-z0-9-]+))?$', href)
    if not m or m.group(1) not in R or (m.group(2) and m.group(2) not in R[m.group(1)]):
        missing.append(f'bad link {href}'); return '  !! bad link ' + href
    return ''

if __name__ == '__main__':
    lib = json.load(open(f'{SITE}{PRE}stories.json'))
    R = routes()
    for s in lib['stories']:
        if TAB and s['tab'] != TAB: continue
        print(f"\n=== {s['tab']}: {s['title']} ({s['from']}..{s['to']}){' [case study]' if s.get('kind') == 'case' else ''}\n{fill(s['dek'])}")
        if s.get('kind') == 'case':
            for x in s.get('stats', []): print(f"  STAT {fill(x['value'])} | {fill(x['label'])}")
            for n, sec in enumerate(s['sections'], 1):
                print(f"\n  {n:02d} {sec['title']}")
                for para in sec['body']: print('  ' + fill(para))
                if sec.get('quote'): print('  > ' + fill(sec['quote']))
                c = sec.get('chart')
                if c:
                    bars = c.get('kind') == 'bars'
                    for sr in c['series']:
                        if bars and 'values' in sr:   # typed from the source named under the chart
                            print(f"  BARS {sr['name']}: {dict(zip(c['cats'], sr['values']))}")
                            if len(sr['values']) != len(c['cats']) or not c.get('src'): missing.append(f"bars need one value per name, and a src: {sr['name']}")
                            continue
                        if sr['id'] not in H['series']: print('  !! series missing', sr['id']); missing.append(sr['id'])
                    print(f"  [chart {c['from']}..{c['to']}] {fill(c['title'])}\n  NOTICE: {fill(c.get('caption', ''))}{check_link(c['link'][0], R) if c.get('link') else '  !! chart has no full-chart link'}")
                    for sr in c['series']:  # the reader adds "(right axis)" to the legend itself
                        for k in set(sr) - ({'id', 'name', 'fmt', 'color', 'right', 'scale', 't'} | ({'values'} if bars else set())): print('  !! unknown setting', k, 'on', sr['name']); missing.append(f"unknown setting {k}: {sr['name']}")
                        if sr.get('right') and '(right' in sr['name']: print('  !! the name repeats the axis:', sr['name']); missing.append(f"axis in name: {sr['name']}")
                    if not c.get('link'): missing.append(f"no link: {sec['title']}")
            ls = s.get('lessons', [])
            for n, l in enumerate(ls, 1): print(f"  LESSON {n}: {l['title']}\n    {fill(l['body'])}\n    RESEARCH: {l['cite']}")
            if len(ls) != 3: print(f'  !! needs 3 lessons, has {len(ls)}'); missing.append(f"lessons: {s['id']}")
            print('  SOURCES: ' + fill(s.get('sources', '')))
            continue
        for sr in s['series']:
            if sr['id'] not in H['series']:
                print('  !! series missing', sr['id']); missing.append(sr['id'])
            if sr.get('link'): print(check_link(sr['link'][0], R), end='')
        for c in s['chapters']:
            print(f"\n  [{c['from']}..{c['to']}] {c['title']}\n  {fill(c['text'])}")
    print('\nMISSING:', missing or 'none')
    from collections import Counter
    print('Stories per tab:', dict(Counter(s['tab'] for s in lib['stories'])), 'case studies', sum(1 for s in lib['stories'] if s.get('kind') == 'case'), 'total', len(lib['stories']))
    sys.exit(1 if missing else 0)
