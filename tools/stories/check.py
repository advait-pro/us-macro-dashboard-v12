"""Render site/data/stories.json with site/data/history.json exactly as site/js/stories.js does, so every
figure in a story can be read and checked before it is published. Usage: python3 tools/stories/check.py [tab]
Exits 1 if any placeholder has no value or a story names a series history.json lacks."""
import json, os, re, sys, datetime as dt
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'site', 'data') + os.sep
H = json.load(open(SITE + 'history.json'))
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
def value_at(pts, a):
    t = T(a); best = None
    for p in pts:
        if p[0] <= t + dt.timedelta(days=5): best = p
        else: break
    if best and (t - best[0]).days > 100: return None
    return best
MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
def num(v, d): return f'{v:,.{d}f}'
def fmt(v, f='num1'):
    if f == 'mo': return v
    m = re.match(r'([a-z]+)(\d)?(a)?$', f or 'num1'); k, d = m.group(1), int(m.group(2) if m.group(2) is not None else 1)
    if m.group(3): v = abs(v); return fmt(v, k + str(d)).lstrip('+')
    sg = lambda v: '+' if v > 0 else '−' if v < 0 else ''
    return {'pct': lambda: f'{sg(v) if v < 0 else ""}{abs(v):.{d}f}%', 'spct': lambda: f'{sg(v)}{abs(v):.{d}f}%', 'pp': lambda: f'{sg(v)}{abs(v):.{d}f} points', 'bp': lambda: f'{sg(v)}{abs(round(v*100))} bp',
            'num': lambda: num(v, d), 'usd': lambda: '$' + num(v, d), 'k': lambda: num(v, d) + ' thousand', 'x': lambda: f'{v:.{d}f}×',
            'tm': lambda: f'${v/1e6:.{d}f} trillion', 'bm': lambda: f'${num(v/1e3, d)} billion', 'tb': lambda: f'${v/1e3:.{d}f} trillion',
            'mb': lambda: f'{num(v/1e3, d)} million'}[k]().replace('-', '−', 1)
RX = re.compile(r'\{(v|d|pch|max|min|maxd|mind):([A-Za-z0-9_]+)(?::(yoy|chg|none))?@(\d{4}-\d{2})(?:\.\.(\d{4}-\d{2}))?(?:\|([a-z]+\d?a?))?\}')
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
        win = [p for p in pts if T(a) <= p[0] <= T(b) + dt.timedelta(days=27)]
        if not win: return miss('empty')
        pick = (max if op.startswith('max') else min)(win, key=lambda p: p[1])
        if op.endswith('d'):
            t = pick[0]
            return str(t.year) if f == 'yr' else f'Q{(t.month-1)//3+1} {t.year}' if f == 'q' else f'{MON[t.month-1]} {t.year}'
        return fmt(pick[1], f)
    return RX.sub(rp, text)
if __name__ == '__main__':
    lib = json.load(open(SITE + 'stories.json'))
    for s in lib['stories']:
        if len(sys.argv) > 1 and s['tab'] != sys.argv[1]: continue
        print(f"\n=== {s['tab']}: {s['title']} ({s['from']}..{s['to']})\n{fill(s['dek'])}")
        for sr in s['series']:
            if sr['id'] not in H['series']:
                print('  !! series missing', sr['id']); missing.append(sr['id'])
        for c in s['chapters']:
            print(f"\n  [{c['from']}..{c['to']}] {c['title']}\n  {fill(c['text'])}")
    print('\nMISSING:', missing or 'none')
    from collections import Counter
    print('Stories per tab:', dict(Counter(s['tab'] for s in lib['stories'])), 'total', len(lib['stories']))
    sys.exit(1 if missing else 0)
