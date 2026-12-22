"""Sea routes for the Transport map: site/data/sea-routes.json.

Shortest routes between ports over the marnet shipping network in the `searoute` package
(Apache-2.0, https://github.com/genthalili/searoute-py), which follows Eurostat's SeaRoute and the
Oak Ridge National Laboratory global shipping lane network. Run by hand after `pip install searoute`:
    python tools/trade/build_sea_routes.py
Distances are along the network, in nautical miles. They are what the page shows, marked as calculated.
"""
import ast
import json
import math
import os
import re
import warnings

from searoute import searoute

warnings.filterwarnings('ignore')
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'site', 'data', 'sea-routes.json')
P = {'sha': (122.2, 31.0), 'rot': (3.9, 52.0), 'lax': (-118.2, 33.6), 'nyc': (-73.9, 40.4), 'gulf': (50.4, 26.9), 'ras': (51.7, 25.95), 'gog': (6.5, 3.8),
     'hou': (-94.5, 29.2), 'pri': (28.4, 60.2), 'sik': (69.6, 22.5), 'fut': (139.8, 35.2), 'sab': (-93.8, 29.5), 'phd': (118.5, -20.2), 'tub': (-40.1, -20.3),
     'new': (151.9, -32.9), 'ode': (30.9, 46.3), 'alx': (29.8, 31.3), 'jub': (50.0, 27.1), 'san': (-46.3, -24.1), 'sin': (103.8, 1.2)}
NW = ['northwest']
LANES = {  # id: from, to, passages to avoid
    'ae': ('sha', 'rot', []), 'ac': ('sha', 'rot', ['suez', 'panama']), 'tp': ('sha', 'lax', []), 'te': ('sha', 'nyc', ['suez']), 'ta': ('rot', 'nyc', []),
    'gc': ('jub', 'sha', []), 'ge': ('jub', 'rot', []), 'wc': ('gog', 'sha', ['suez', 'panama']), 'uc': ('hou', 'sha', ['panama', 'suez']), 'ri': ('pri', 'sik', []),
    'qj': ('ras', 'fut', []), 'ul': ('sab', 'rot', []), 'up': ('hou', 'fut', []), 'ac2': ('phd', 'sha', []), 'bc': ('tub', 'sha', ['panama', 'suez', 'malacca']),
    'ug': ('hou', 'fut', []), 'nc': ('new', 'fut', []), 'bk': ('ode', 'alx', [])}


def unwrap(cs):
    out = [list(cs[0])]
    for lo, la in cs[1:]:
        while lo - out[-1][0] > 180:
            lo -= 360
        while lo - out[-1][0] < -180:
            lo += 360
        if [lo, la] != out[-1]:
            out.append([lo, la])
    return out


def nm(a, b):
    la1, la2, d = math.radians(a[1]), math.radians(b[1]), math.radians(b[0] - a[0])
    return 3440.065 * 2 * math.asin(math.sqrt(math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(d / 2) ** 2))


def chokes():
    with open(os.path.join(os.path.dirname(__file__), '..', '..', 'scripts', 'transport.py')) as f:
        return ast.literal_eval(re.search(r'CHOKE_LL = (\{.*?\})', f.read(), re.S)[1])


def passes(c, near=0.6):
    """the PortWatch chokepoints a route goes through, in order"""
    hit = {}
    for k, (lo, la) in chokes().items():
        for i, ((a, b), (e, f)) in enumerate(zip(c, c[1:])):
            for t in range(11):
                d = math.hypot((((a + (e - a) * t / 10) - lo + 180) % 360 - 180) * math.cos(math.radians(la)), b + (f - b) * t / 10 - la)
                if d < near and d < hit.get(k, (9, 0))[0]:
                    hit[k] = (d, i + t / 10)
    return sorted(hit, key=lambda k: hit[k][1])


def main():
    out = {}
    for k, (a, b, no) in LANES.items():
        f = searoute(list(P[a]), list(P[b]), units='naut', restrictions=NW + no, append_orig_dest=True, return_passages=True)
        c = unwrap(f['geometry']['coordinates'])
        out[k] = {'nm': round(sum(nm(x, y) for x, y in zip(c, c[1:]))), 'c': passes(c), 'p': [[round(x, 2), round(y, 2)] for x, y in c]}
        print(k, out[k]['nm'], out[k]['c'], sorted(f['properties'].get('traversed_passages', [])))
    with open(OUT, 'w') as f:
        json.dump({'source': 'Shortest sea routes over the marnet network (searoute, Eurostat SeaRoute, Oak Ridge National Laboratory)', 'lanes': out}, f, separators=(',', ':'))
    print(os.path.getsize(OUT))


main()
