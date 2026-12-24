"""India: how full the large reservoirs are, on the first of each month, from archive/in/govbig/reservoirs.json (which
scripts/govdata_big.py reads from data.gov.in). Only the Central Water Commission's own list is used: it covers the whole
country, while the state lists in the same file cover Gujarat and Andhra Pradesh alone. Writes site/data/in_water.json.

Not every reservoir reports every month, so a month is used only when those that did report
  - hold at least 70% of the capacity of the list, and
  - are usually about as full at that time of year as the whole list is (within 3 points of capacity)."""
import collections
import json
import os
import statistics

import common as C

SRC = os.path.join(C.ROOT, 'archive', 'in', 'govbig', 'reservoirs.json')
BASINS = {'ganga': 'Ganga Basin', 'narmada': 'Narmada Basin', 'indus': 'Indus (Up to border) Basin', 'krishna': 'Krishna Basin', 'godavari': 'Godavari Basin', 'cauvery': 'Cauvery Basin'}


def build(at):
    if not os.path.exists(SRC):
        return None
    A = json.load(open(SRC))['at']
    W = {m: {r: v for r, v in o['by'].items() if v[3] == 'CWC' and v[1] > 0} for m, o in A.items()}
    seen = collections.defaultdict(list)
    for o in W.values():
        for r, v in o.items():
            seen[r].append(v[1])
    core = {r: statistics.median(c) for r, c in seen.items() if len(c) >= 40}  # the list as it was for most of these years
    basin = {r: v[2] for o in W.values() for r, v in o.items()}
    use = collections.defaultdict(list)
    for m, o in W.items():
        for r, v in o.items():
            use[r, m[5:]].append(v[0])
    usual = {k: sum(v) / len(v) for k, v in use.items() if len(v) >= 5}

    def read(m, names):
        """(share full, share of its usual level) for these reservoirs in month m, or None when too few report"""
        k = m[5:]
        here = [r for r in names if r in W[m] and (r, k) in usual]
        want = [r for r in names if (r, k) in usual]
        cap, full = sum(core[r] for r in here), sum(core[r] for r in names)
        if cap < 0.7 * full:
            return None
        norm = sum(usual[r, k] for r in here)
        if abs(norm / cap - sum(usual[r, k] for r in want) / sum(core[r] for r in want)) > 0.03:
            return None
        s = sum(W[m][r][0] for r in here)
        return s / cap * 100, s / norm * 100, cap / full * 100

    full, vs, cover, by = {}, {}, {}, {b: {} for b in BASINS}
    for m in sorted(W):
        x = read(m, list(core))
        if x:
            full[m + '-01'], vs[m + '-01'], cover[m] = round(x[0], 2), round(x[1], 2), round(x[2], 1)
        if m[5:] == '10':
            for b, name in BASINS.items():
                y = read(m, [r for r in core if basin[r] == name])
                if y:
                    by[b][m[:4]] = round(y[0], 2)
    n = {b: sum(basin[r] == name for r in core) for b, name in BASINS.items()}
    return {'generated': at, 'count': len(core), 'capacity': round(sum(core.values()), 2), 'full': full, 'usual': vs, 'cover': cover, 'october': by, 'inbasin': n}
