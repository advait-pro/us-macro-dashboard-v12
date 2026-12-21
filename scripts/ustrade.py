"""US goods trade newer than BACI, for the Global trade tab: Census Bureau figures by partner and product group, laid out
like the BACI files (site/data/trade/USA.json) and written to site/data/trade/USA-census.json.

Periods: the last full year and the year before it, and the current year to date with the same months a year earlier.
"""
import calendar
import re

import common as C

# HS chapters of each product group, in the order of `groups` in trade/index.json (see tools/trade/build_world_trade.py).
# Chapters 98 and 99 (goods returned to the US, low-value and special items) go to "other".
CHAPTERS = {'food': range(1, 25), 'ores': range(25, 27), 'fuel': range(27, 28), 'chem': [28, 29, *range(31, 39)], 'pharma': [30], 'plastic': range(39, 41),
            'wood': range(41, 50), 'textile': range(50, 68), 'gold': [71], 'metal': [68, 69, 70, *range(72, 84)], 'machine': [84], 'elec': [85],
            'cars': [87], 'transport': [86, 88, 89], 'other': range(90, 100)}
# Census country names that differ from the site's
ALIAS = {'korea, south': 'KOR', 'burma': 'MMR', 'turkey': 'TUR', 'turkiye': 'TUR', 'macau': 'MAC', 'czech republic': 'CZE', 'congo (kinshasa)': 'COD', 'democratic republic of the congo': 'COD', 'congo (brazzaville)': 'COG',
         'republic of the congo': 'COG', 'congo': 'COG', "cote d'ivoire": 'CIV', 'cote divoire': 'CIV', 'curacao': 'CUW', 'russia': 'RUS', 'trinidad and tobago': 'TTO', 'serbia': 'SRB', 'brunei': 'BRN', 'slovakia': 'SVK',
         'macedonia': 'MKD', 'north macedonia': 'MKD', 'united arab emirates': 'ARE', 'hong kong': 'HKG', 'taiwan': 'TWN', 'vietnam': 'VNM', 'laos': 'LAO', 'syria': 'SYR', 'bolivia': 'BOL', 'venezuela': 'VEN', 'tanzania': 'TZA', 'moldova': 'MDA'}
N_TOP = 20


def period(census, is_country, time_, keys, code_of):
    """{'exp': {iso3: [$ millions by group]}, 'imp': ...}, the total in $ billions, and the share of trade with no country match."""
    group = {ch: i for i, k in enumerate(keys) for ch in CHAPTERS[k]}
    raw, lost, total = {}, 0, 0
    for side, flow, com, val in (('exp', 'exports', 'E_COMMODITY', 'ALL_VAL_YR'), ('imp', 'imports', 'I_COMMODITY', 'GEN_VAL_YR')):
        m = raw[side] = {}
        rows = census(flow, {'get': f'CTY_CODE,CTY_NAME,{com},{val}', 'time': time_, 'COMM_LVL': 'HS2'})
        if not rows:
            raise ValueError(f'no {flow} for {time_}')
        for r in rows:
            if not is_country(r['CTY_CODE']) or not r[com].isdigit():
                continue
            v = float(r[val] or 0)
            iso = code_of.get(re.sub(r'\s+', ' ', (r['CTY_NAME'] or '').strip().lower()))
            total += v
            if not iso:
                lost += v
            m.setdefault(iso or '_', [0.0] * len(keys))[group.get(int(r[com]), len(keys) - 1)] += v
    if not total:
        raise ValueError(f'nothing for {time_}')
    size = lambda *sides: sorted({k for s in sides for k in raw[s] if k != '_'}, key=lambda k: -sum(sum(raw[s].get(k, [0])) for s in sides))[:N_TOP]  # noqa: E731
    top = {*size('exp'), *size('imp'), *size('exp', 'imp')}
    out = {}
    for side, m in raw.items():
        rest = [sum(v[i] for k, v in m.items() if k not in top) for i in range(len(keys))]
        out[side] = {k: [round(x / 1e6) for x in m[k]] for k in sorted((k for k in m if k in top), key=lambda k: -sum(m[k]))}
        out[side]['_'] = [round(x / 1e6) for x in rest]
    return out, total / 1e9, lost / total


def update(census, is_country, latest):
    """latest: 'YYYY-MM', the newest month the Census Bureau has."""
    ix, old = C.read_json('trade/index.json'), C.read_json('trade/USA-census.json')
    if old and old.get('latest') == latest and len(old['years']) == len(old['labels']):
        C.log('Census', 'US trade by partner and product', 'kept', f'latest {latest}')
        return old
    keys = [k for k, _ in ix['groups']]
    code_of = {**{n.lower(): c for c, n in ix['names'].items()}, **ALIAS}
    y, m = int(latest[:4]), int(latest[5:])
    full = y if m == 12 else y - 1
    want = [(str(full - 1), f'{full - 1}-12', str(full - 1), None), (str(full), f'{full}-12', str(full), str(full - 1))]
    if m < 12:
        lab = f'Jan–{calendar.month_abbr[m]}' if m > 1 else 'Jan'
        want += [(f'{y - 1}ytd', f'{y - 1}-{m:02d}', f'{lab} {y - 1}', None), (f'{y}ytd', f'{y}-{m:02d}', f'{lab} {y}', f'{y - 1}ytd')]
    out = {'iso': 'USA', 'name': ix['names']['USA'], 'source': 'U.S. Census Bureau, international trade by HS chapter', 'latest': latest, 'years': {}, 'labels': {}, 'prev': {}, 'totals': {}}
    for key, time_, label, prev in want:
        out['years'][key], out['totals'][key], lost = period(census, is_country, time_, keys, code_of)
        out['labels'][key], out['prev'][key] = label, prev
        out['totals'][key] = round(out['totals'][key], 1)
        if lost > 0.003:
            C.log('Census', f'US trade {label}', 'note', f'{lost:.1%} of trade is with places the site has no name for')
    C.write_json('trade/USA-census.json', out)
    C.log('Census', 'US trade by partner and product', 'ok', f'latest {latest}, total {out["totals"]}')
    return out
