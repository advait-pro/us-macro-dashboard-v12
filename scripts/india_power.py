"""India, Power and utilities: what makes the electricity, every large power station, what has been built, need against supply, coal in the yards and
plants out of order, the grid and who uses it.
Writes site/data/in_power.json. Run after india.py and india_energy.py (scripts/fetch_data.py calls all three); `python india_power.py --offline` rebuilds from archive/in/power.json.

Daily and monthly reports of the Central Electricity Authority and Grid India, as kept in tables by the India Data Portal of the Indian School of Business
(Open Data Commons Attribution License): output of every unit, sun and wind by state, capacity, need and supply, coal stocks, outages and new lines.
Prices are the statistics ministry's (api.mospi.gov.in). Power lost on the way is from the Reserve Bank's Handbook of Statistics on Indian States, which may be
reproduced if it is named as the source. Energy is stored in terawatt hours (a billion units), capacity in gigawatts and coal in million tonnes."""
import calendar
import concurrent.futures as cf
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.parse

import common as C
import india as I

STORE, FROZEN = os.path.join(I.OUT, 'power.json'), os.path.join(I.OUT, 'power_oldprices.json')
SET = {'gen': '158415c9-13d8-4f9c-bbfa-0c0c3ce3947b', 'green': 'f009766a-c8b1-4322-91dd-f13dd653b45b', 'need': 'c8defaeb-6bba-4c6e-b330-4c7b5bb0a568', 'cap': '4ef9b444-470e-45d6-914d-88e036e14d10',
       'coal': '956efdc2-f940-4a65-9abc-9e5ea4906a15', 'out': 'abd6d0f5-b948-4c2e-9ca8-459721ee888d', 'lines': '507f6aab-3057-4670-8a31-66c466b053ae'}
KIND = {'Thermal': 'COAL', 'Thermal (Gas Turbine)': 'GAS', 'Thermal (Diesel)': 'OIL', 'Nuclear': 'NUC', 'Hydro': 'HYDRO', None: 'BHUTAN'}
DOWN = {'Planned Outage': 'PLANNED', 'Short Duration Outage': 'BROKEN', 'Long Duration Outage': 'LONG'}
STATE = {'Jammu And Kashmir And Ladakh': 'JK', 'The Dadra And Nagar Haveli And Daman And Diu': 'DN', 'Dadra And Nagar Haveli And Daman And Diu': 'DN', 'Dadra And Nagar Haveli': 'DN', 'Daman And Diu': 'DN', 'Orissa': 'OD', 'Pondicherry': 'PY', 'Uttaranchal': 'UK'}
LOSSES = 23597  # the page of the Handbook of Statistics on Indian States 2024-25 with the table of losses; its title is checked. The 2025-26 edition gives its tables only as PDF files that can't be fetched by a program
MON = {m: i for i, m in enumerate(calendar.month_name) if m}


def codes():
    from india_site import STATES
    return {**{n.lower(): c for c, n in STATES.items()}, **{k.lower(): v for k, v in STATE.items()}}


def sql(q):
    for k in range(3):
        try:
            r = json.loads(I.text(I.VAHAN + 'datastore_search_sql?' + urllib.parse.urlencode({'sql': q}), 150))['result']
            break
        except Exception:
            if k == 2:
                raise
            time.sleep(5)
    if r.get('records_truncated') or len(r['records']) >= 32000:
        raise ValueError('answer cut short')
    return r['records']


def f(v):
    return None if v in (None, '') else float(v)


def whole(d, days, end):
    """Days in the month if it is over and enough of them are there to stand for all of it"""
    n = calendar.monthrange(int(d[:4]), int(d[5:7]))[1]
    return n if days >= 0.8 * n and end >= f'{d[:7]}-{n - 1}' else None


def daily():
    """What was made in each month: days without a report are filled at the average of the days with one"""
    S, months = {}, {}
    end = min(sql(f'SELECT max(date) d FROM "{SET[k]}"')[0]['d'][:10] for k in ('gen', 'green', 'out'))  # the months are cut where the first of the three reports stops
    rows = sql(f"SELECT date_trunc('month',date) m, station_type t, count(distinct date) d, sum(todays_gen_act) g, sum(monitored_capacity) c FROM \"{SET['gen']}\" GROUP BY 1, 2")
    for r in rows:
        if not (n := whole(r['m'], int(r['d']), end)):
            continue
        d, k = r['m'][:7] + '-01', KIND[r['t']]
        months[d] = int(r['d'])
        S.setdefault('M' + k, {})[d] = f(r['g'] or 0) / int(r['d']) * n / 1000
        if k in ('COAL', 'GAS', 'NUC'):
            S.setdefault('L' + k, {})[d] = f(r['g']) * 1000 / (f(r['c']) * 24) * 100
        if k == 'COAL':
            S.setdefault('WATCHED', {})[d] = f(r['c']) / int(r['d']) / 1000
    for r in sql(f"SELECT date_trunc('month',date) m, count(distinct date) d, sum(wind_energy) w, sum(solar_energy) s, sum(other_renewable_energy) o FROM \"{SET['green']}\" WHERE state_name = 'All India' GROUP BY 1"):
        if n := whole(r['m'], int(r['d']), end):
            for k, c in (('WIND', 'w'), ('SUN', 's'), ('OTHER', 'o')):
                S.setdefault('M' + k, {})[r['m'][:7] + '-01'] = f(r[c] or 0) / int(r['d']) * n / 1000
    down = {}
    for r in sql(f"SELECT date_trunc('month',date) m, outage_type o, sum(cap_under_outage) c FROM \"{SET['out']}\" WHERE station_type = 'Thermal' AND outage_type IS NOT NULL GROUP BY 1, 2"):
        d = r['m'][:7] + '-01'
        if r['o'] in DOWN and d in months:
            down.setdefault(DOWN[r['o']], {})[d] = f(r['c'] or 0) / months[d] / 1000
    for k in DOWN.values():
        S['D' + k] = {d: down[k].get(d, 0) for d in S['WATCHED']}
    return S


def green_states(at):
    """Sun and wind by state and financial year; years with fewer than 300 days of reports are left out"""
    out, n = {}, {}
    for r in sql(f"SELECT date_trunc('month',date) m, state_name s, count(distinct date) d, sum(wind_energy) w, sum(solar_energy) p FROM \"{SET['green']}\" WHERE state_name <> 'All India' AND state_name NOT LIKE 'Damodar%' GROUP BY 1, 2"):
        c, y = at[r['s'].lower()], int(r['m'][:4]) - (int(r['m'][5:7]) < 4)
        n.setdefault((c, y), 0)
        n[c, y] += int(r['d'])
        o = out.setdefault(c, {}).setdefault(y, [0, 0])
        o[0] += f(r['w'] or 0) / 1000
        o[1] += f(r['p'] or 0) / 1000
    fy = lambda y: 366 if calendar.isleap(y + 1) else 365  # noqa: E731
    return {c: {f'{y}-{(y + 1) % 100:02d}': [round(v / n[c, y] * fy(y), 4) for v in o] for y, o in sorted(ys.items()) if n[c, y] >= 300} for c, ys in out.items()}


KEEP = {'NTPL', 'JSW', 'IB', 'II', 'III', 'IV', 'DVC', 'NLC', 'OP', 'GMR', 'ITPCL', 'DPL', 'SGPL', 'DSPM', 'CFBC', 'RBPH', 'PSP', 'RB', 'LB', 'CCGT'}
CALLED = {'Dadri (Nctpp)': 'Dadri', 'Chandrapur(Maharashtra)': 'Chandrapur', 'Rajasthan A.P.S': 'Rajasthan (Rawatbhata)', 'Madras A.P.S': 'Madras (Kalpakkam)', 'Narora A.P.S': 'Narora', 'JSW Mahanadi Power Company Limited': 'Mahanadi (JSW)', 'JSW Energy Utkal Limited': 'Utkal (JSW)', 'S Sarovar RBPH': 'Sardar Sarovar', 'Telangana Ph-1': 'Telangana'}


def tidy(s):
    """'VINDHYACHAL STPS' as 'Vindhyachal', 'ADANI POWER LIMITED TIRODA TPP' as 'Tiroda (Adani)'"""
    s = re.sub(r'\b(STPS|STPP|UMTPP|UMPP|TPS|TPP|HPS|HEP|CCPP|GPS|APS|PSS)\b\.?', '', s.strip())
    s = re.sub(r"[A-Za-z][A-Za-z']*", lambda m: m[0] if m[0] in KEEP or len(m[0]) == 1 else m[0].capitalize(), s)
    s = re.sub(r'\s+', ' ', s).strip(' ,-')
    s = re.sub(r'^Adani Power Limited (.*)$', r'\1 (Adani)', s)
    return CALLED.get(s, s)


def stations(at):
    """Each station over the last 365 days with a report: output, what it can make and how hard it ran"""
    end = sql(f"SELECT max(date) d FROM \"{SET['gen']}\"")[0]['d'][:10]
    start = (dt.date.fromisoformat(end) - dt.timedelta(364)).isoformat()
    out = []
    for r in sql(f"SELECT power_station p, state_name s, sector x, station_type t, count(distinct date) d, sum(todays_gen_act) g, sum(monitored_capacity) c, sum(CASE WHEN date = '{end}' THEN monitored_capacity ELSE 0 END) e FROM \"{SET['gen']}\" WHERE date >= '{start}' AND station_type IS NOT NULL GROUP BY 1, 2, 3, 4"):
        g, c, e = f(r['g'] or 0), f(r['c'] or 0), f(r['e'] or 0)
        if e > 0:
            out.append([tidy(r['p']), at[r['s'].lower()], (r['x'] or '')[0:1], KIND[r['t']], round(e), round(g / 1000, 3), round(g * 1000 / (c * 24) * 100, 1) if c and int(r['d']) >= 300 else None])
    return {'from': start, 'to': end, 'list': sorted(out, key=lambda x: (-x[4], x[0]))}


def capacity(at):
    S, st = {}, {}
    cols = {'COAL': 'coal_cap', 'LIG': 'lignite_cap', 'GAS': 'gas_cap', 'OIL': 'diesel_cap', 'HYDRO': 'hydro_cap', 'NUC': 'nuclear_cap', 'GREEN': 'res_cap', 'THERMAL': 'thermal_cap', 'ALL': 'total_cap'}
    for r in sql(f'SELECT date d, {", ".join(f"sum({c}) {k.lower()}" for k, c in cols.items())} FROM "{SET["cap"]}" GROUP BY 1'):
        d = r['d'][:7] + '-01'
        for k in cols:
            S.setdefault('C' + k, {})[d] = f(r[k.lower()] or 0) / 1000
        # lignite was counted with coal until 2022, so the two are kept together
        S.setdefault('CSOLID', {})[d] = S['CTHERMAL'][d] - S['CGAS'][d] - S['COIL'][d]
    last = max(S['CALL'])
    ends = sorted({d for d in S['CALL'] if d[5:7] == last[5:7]})
    for d in ends:
        for r in sql(f"SELECT state_name s, sum(res_cap) g, sum(hydro_cap) h, sum(thermal_cap) t, sum(nuclear_cap) n, sum(total_cap) a FROM \"{SET['cap']}\" WHERE date >= '{d}' AND date <= '{d[:7]}-{calendar.monthrange(int(d[:4]), int(d[5:7]))[1]}' GROUP BY 1"):
            o = st.setdefault(at[r['s'].lower()], {}).setdefault(d, [0.0] * 5)
            for i, k in enumerate('ghtna'):
                o[i] = round(o[i] + f(r[k] or 0) / 1000, 4)
    for k in ('LIG', 'COAL'):
        S.pop('C' + k)
    return S, st


def need(at):
    S, st = {}, {}
    for r in sql(f'SELECT date d, level l, state_name s, energy_requirement r, energy_supplied e, peak_demand p, peak_met m FROM "{SET["need"]}" WHERE level <> \'Region\''):
        d = r['d'][:7] + '-01'
        if r['l'] == 'All India':
            for k, c, u in (('NEED', 'r', 1000), ('GIVEN', 'e', 1000), ('PEAK', 'p', 1000), ('PEAKMET', 'm', 1000)):
                if f(r[c]) is not None:
                    S.setdefault(k, {})[d] = f(r[c]) / u
        elif r['s'].lower() in at and f(r['r']) is not None:
            y = f'{int(d[:4]) - (d[5:7] < "04")}'
            o = st.setdefault(at[r['s'].lower()], {}).setdefault(y, [0, 0.0, 0.0, 0.0])
            o[0] += 1
            o[1] += f(r['r']) / 1000
            o[2] += f(r['e'] or 0) / 1000
            o[3] = max(o[3], f(r['m'] or 0) / 1000)
    return S, {c: {f'{y}-{(int(y) + 1) % 100:02d}': [round(x, 4) for x in o[1:]] for y, o in sorted(ys.items()) if o[0] == 12} for c, ys in st.items()}


def coal():
    S, yard = {}, []
    rows = sorted(sql(f"SELECT date d, count(*) n, sum(total_stock) s, sum(daily_requirement) r, sum(req_normative_stock) q, sum(import_stock) i, sum(CASE WHEN is_critical = 'Critical' THEN 1 ELSE 0 END) k FROM \"{SET['coal']}\" GROUP BY 1"), key=lambda r: r['d'])
    pick = {r['d'][:7]: r for r in rows}  # the last report of each month
    for r in pick.values():
        d, s = r['d'][:10], f(r['s'])
        S.setdefault('STOCK', {})[d] = s / 1000
        S.setdefault('STOCKDAYS', {})[d] = s / f(r['r'])
        if f(r['q']) and d >= '2022-04':  # stations in ports, at mines and of factories were added to the report in March 2022
            S.setdefault('STOCKNORM', {})[d] = s / f(r['q']) * 100
            S.setdefault('SHORT', {})[d] = int(r['k'])
            S.setdefault('YARDS', {})[d] = int(r['n'])
    end = rows[-1]['d'][:10]
    back = max((r for r in rows if r['d'][:10] <= f'{int(end[:4]) - 1}{end[4:]}'), key=lambda r: r['d'])
    for r in sql(f"SELECT power_station_name p, state_name s, capacity c, total_stock t, req_normative_stock q, daily_requirement r, is_critical k FROM \"{SET['coal']}\" WHERE date = '{end}'"):
        if r['k'] == 'Critical' and f(r['q']):
            yard.append([tidy(r['p'].upper()), r['s'], int(r['c'] or 0), round(f(r['t'] or 0), 1), round(f(r['t'] or 0) / f(r['q']) * 100), round(f(r['t'] or 0) / f(r['r']), 1) if f(r['r']) else None])
    return S, {'to': end, 'yearago': [back['d'][:10], round(f(back['s']) / 1000, 3)], 'short': sorted(yard, key=lambda x: -x[2])}


def lines():
    years, big = {}, []
    volt = lambda v: '765' if v == 765 else '400' if v == 400 else '220' if v in (220, 230) else 'dc'  # noqa: E731
    for r in sql(f'SELECT date d, state_name s, executing_agency a, transmission_line t, voltage_level v, circuit_type c, line_length l FROM "{SET["lines"]}"'):
        y = int(r['d'][:4]) - (r['d'][5:7] < '04')
        o = years.setdefault(f'{y}-{(y + 1) % 100:02d}', {})
        k = volt(f(r['v']))
        o[k] = round(o.get(k, 0) + f(r['l'] or 0), 1)
        big.append([r['d'][:7], re.sub(r'\s+', ' ', r['t']).strip(), r['a'], int(f(r['v'])), round(f(r['l'] or 0))])
    end = max(b[0] for b in big)
    since = f'{int(end[:4]) - 1}{end[4:]}'
    years.pop(min(years))  # the first is only a part of a year
    return {'to': end, 'years': dict(sorted(years.items())), 'big': sorted((b for b in big if b[0] > since), key=lambda b: -b[4])[:15]}


def losses(at):
    s = I.text(I.RBI + f'PublicationsView.aspx?id={LOSSES}')
    if not re.search(r'Transmission\s*(&amp;|&|and)\s*Distribution Losses', s):
        raise ValueError('the page of the handbook is not the table of losses')
    out = {}
    for t in I.tables(s):
        i = next((k for k, r in enumerate(t) if re.match(r'(?i)state', r[0])), None)
        if i is None:
            continue
        for r in t[i + 1:]:
            n = re.sub(r'[@#*]', '', r[0]).replace('&', 'and').strip().lower()
            c = 'IN' if n == 'all india' else at.get(n)
            if c:
                for y, v in zip(t[i][1:], r[1:]):
                    if re.fullmatch(r'\d{4}-\d\d', y) and re.fullmatch(r'-?\d+(\.\d+)?', v):
                        out.setdefault(c, {})[y] = float(v)
    if len(out) < 30 or len(out['IN']) < 18:
        raise ValueError(f'losses for {len(out)} places')
    return {c: dict(sorted(v.items())) for c, v in out.items()}


def prices():
    """What homes pay (consumer prices) and what power stations are paid (wholesale prices). The series on the 2012 base have ended, so they are asked for once"""
    if os.path.exists(FROZEN):
        with open(FROZEN, encoding='utf-8') as fh:
            old = json.load(fh)
    else:
        def one(j):
            y, m = j
            for k in range(3):
                try:
                    o = json.loads(I.text(f'{I.API}cpi/getItemIndex?limit=200&year={y}&month_code={m}&base_year=2012&page=1', timeout=60))
                    r = next((r for r in o['data'] if r['item'].startswith('Electricity (std')), None)
                    return f'{y}-{m:02d}-01', r and float(r['index'])
                except Exception:
                    if k == 2:
                        raise
                    time.sleep(3)
        with cf.ThreadPoolExecutor(3) as ex:
            old = {'cpi': {d: v for d, v in ex.map(one, [(y, m) for y in range(2014, 2026) for m in range(1, 13)]) if v}, 'wpi': {}}
        for y in range(2012, 2027):
            for r in wholesale('2011-12', y):
                old['wpi'][f"{y}-{MON[r['month']]:02d}-01"] = float(r['index_value'])
        if len(old['cpi']) < 130 or len(old['wpi']) < 160:
            raise ValueError(f"{len(old['cpi'])} and {len(old['wpi'])} months of prices")
        with open(FROZEN, 'w', encoding='utf-8') as fh:
            json.dump(old, fh)
    new, kinds = {}, {}
    for y in range(2023, C.now_utc().year + 1):
        for r in wholesale('2022-23', y, True):
            d = f"{y}-{MON[r['month']]:02d}-01"
            (new if not r['sub_group'] else kinds.setdefault(r['sub_group'], {}))[d] = float(r['index_value'])
    return {'cpi': old['cpi'], 'wpiold': old['wpi'], 'wpi': new, 'kinds': kinds}


def wholesale(base, y, parts=False):
    try:
        t = I.ask('wpi/getWpiRecords', base_year=base, year=y, major_group_code=1200000000)
    except ValueError as e:
        if 'empty' in str(e) or 'No ' in str(e):
            return []
        raise
    rows = [{**t['same'], **dict(zip(t['cols'], r))} for r in t['rows']]
    return [r for r in rows if r['group'] == 'Electricity' and not r['item'] and (parts or not (r.get('sub_group') or r.get('subgroup')))]


def fetch():
    at = codes()
    S, st = daily(), {}
    c, st['cap'] = capacity(at)
    n, st['need'] = need(at)
    k, yard = coal()
    S |= c | n | k
    st['green'] = green_states(at)
    d = {'series': {k: [[a, round(v, 4)] for a, v in sorted(s.items())] for k, s in S.items()}, 'states': st, 'stations': stations(at), 'yard': yard, 'lines': lines(), 'losses': losses(at), 'prices': prices()}
    if bad := [k for k, s in d['series'].items() if len(s) < 40]:
        raise ValueError('too short: ' + ', '.join(bad))
    return d


def neighbours():
    """Power bought from and sold to the countries next door, from the government's open data file"""
    p = os.path.join(I.OUT, 'gov', '39ebc5ab-4881-47c7-9cbd-3f3b1da8dcea.json')
    with open(p, encoding='utf-8') as fh:
        t = json.load(fh)
    names = [re.sub(r'.*- ', '', n) for n in t['names']]
    way = ['in' if 'Import' in n else 'out' for n in t['names']]
    return {r[0]: {w: {names[i]: round(float(r[i]) / 1000, 3) for i in range(1, len(r)) if way[i] == w} for w in ('in', 'out')} for r in sorted(t['rows'])}


def build(offline=False):
    old = None
    if os.path.exists(STORE):
        with open(STORE, encoding='utf-8') as fh:
            old = json.load(fh)
    if not offline and (not old or time.time() - dt.datetime.fromisoformat(old['at']).timestamp() > 20 * 3600):
        try:
            old = {'at': C.now_utc().isoformat(timespec='minutes'), 'data': fetch()}
            with open(STORE, 'w', encoding='utf-8') as fh:
                json.dump(old, fh, ensure_ascii=False, separators=(',', ':'))
        except Exception as e:
            C.log('India', 'power', 'FAILED', f'{type(e).__name__}: {str(e)[:140]}' + ('; last result kept' if old else ''))
    if old:
        E = C.read_json('in_energy.json')['years']
        use = {y: {k: round(o['elec'][k] * 11.63, 2) for k in ('ind', 'res', 'serv', 'farm', 'tra', 'rest', 'final')} for y, o in E.items()}
        C.write_json('in_power.json', {'generated': C.now_utc().isoformat(timespec='minutes'), **old['data'], 'use': use, 'neighbours': neighbours()})
        C.log('India', 'power', 'ok', f"{len(old['data']['series'])} series, {len(old['data']['stations']['list'])} stations to {old['data']['stations']['to']}")


if __name__ == '__main__':
    build('--offline' in sys.argv)
