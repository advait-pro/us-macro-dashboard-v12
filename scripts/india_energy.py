"""India, Energy flows: where India's energy comes from and who uses it, by financial year since 2012-13.
Writes site/data/in_energy.json. Run after india.py (scripts/fetch_data.py calls both); `python india_energy.py --offline` rebuilds from the archive.

All from the statistics ministry's open data service (api.mospi.gov.in), Energy Statistics: the supply and the consumption side of the energy balance,
and two of its indicators. The figures come out once a year, in March, so they are asked for again only when the stored copy is 25 days old. Everything is
in million tonnes of oil equivalent. The ministry's service has no figures for the fuel that goes into power stations: see the page for how that is shown."""
import concurrent.futures as cf
import datetime as dt
import json
import os
import sys
import time

import common as C
import india as I

STORE = os.path.join(I.OUT, 'energyflows.json')
PATH = 'energy/getEnergyRecords'
OILS = ('Liquified Petroleum Gas (LPG)', 'Naphtha', 'Kerosene', 'Diesel (High-Speed Diesel + Light Diesel Oil)', 'Fuel Oil', 'Lubricants', 'Bitumin', 'Petrol/Motor Spirit', 'Aviation Turbine Fuel', 'Petroleum Coke', 'Other Petroleum Products')
FUEL = {'Coal': 'coal', 'Lignite': 'coal', 'Crude Oil': 'oil', 'Oil Products': 'oil', 'Natural Gas': 'gas', 'Nuclear Power': 'nuc', 'Hydro Power': 'hydro', 'Solar Power, Wind Power, others': 'ren', 'Electricity': 'elec', **{k: 'oil' for k in OILS}}
FLOW = {'Production': 'prod', 'Import': 'imp', 'Export': 'exp', 'Stock changes': 'stock', 'Total primary supply': 'supply'}
USE = {('Industry', ''): 'ind', ('Transport', ''): 'tra', ('Other', 'Residential'): 'res', ('Other', 'Commercial and public services'): 'serv', ('Other', 'Agriculture/forestry'): 'farm', ('Other', 'Non-specified (other)'): 'rest', ('Non-energy use', ''): 'raw', ('Final consumption', ''): 'final'}


def pages(flow):
    """Every record of one side of the balance: 200 a page, and more pages than india.ask allows"""
    def go(n):
        for k in range(3):
            try:
                j = json.loads(I.text(f'{I.API}{PATH}?types_of_flow_of_energy_code={flow}&limit=200&page={n}', timeout=60))
                time.sleep(.3)
                return j
            except Exception:
                if k == 2:
                    raise
                time.sleep(3)
    one = go(1)
    m = one['meta_data']
    with cf.ThreadPoolExecutor(3) as ex:
        rows = one['data'] + [r for j in ex.map(go, range(2, int(m['totalPages']) + 1)) for r in j['data']]
    if len(rows) != int(m['totalRecords']):
        raise ValueError(f"{len(rows)} of {m['totalRecords']} records")
    return [r for r in rows if r['unit'] == 'KToE']


def fetch():
    s, f = lambda x: (x or '').strip(), lambda v: float(v or 0) / 1000
    out, printed = {}, {}
    for r in pages(2):
        y, k, c = r['financial_year'][:7], FLOW.get(s(r['types_of_flow'])), s(r['commodity'])
        if k and c == 'Total':
            printed.setdefault(y, {})[k] = round(f(r['value']), 3)
        elif k:
            o = out.setdefault(y, {}).setdefault(FUEL[c], {})
            o[k] = round(o.get(k, 0) + f(r['value']), 3)
            if (k, c) == ('imp', 'Crude Oil'):
                o['crude'] = round(f(r['value']), 3)
    for r in pages(3):
        y, k, c = r['financial_year'][:7], USE.get((s(r['major_consuming_sector']), s(r['sub_sector']))), s(r['commodity'])
        if k and c == 'Total':
            printed.setdefault(y, {})[k] = round(f(r['value']), 3)
        elif k:
            o = out.setdefault(y, {}).setdefault(FUEL[c], {})
            o[k] = round(o.get(k, 0) + f(r['value']), 3)
    ind = {}
    for code, name in ((1, 'head'), (11, 'depend')):
        t = I.ask(PATH, types_of_flow_of_energy_code=1, indicator_code=code)
        for r in t['rows']:
            r = {**t['same'], **dict(zip(t['cols'], r))}
            if r['value'] not in (None, ''):
                ind.setdefault(name, {}).setdefault(s(r['category']), {})[r['financial_year'][:7]] = float(r['value'])
    if len(out) < 13 or any(set(x) < {'coal', 'oil', 'gas', 'nuc', 'hydro', 'ren', 'elec'} for x in out.values()):
        raise ValueError('the balance is not complete')
    return {'years': dict(sorted(out.items())), 'printed': dict(sorted(printed.items())), 'indicators': ind}


def build(offline=False):
    old = None
    if os.path.exists(STORE):
        with open(STORE, encoding='utf-8') as f:
            old = json.load(f)
    if not offline and (not old or time.time() - dt.datetime.fromisoformat(old['at']).timestamp() > 25 * 86400):
        try:
            old = {'at': C.now_utc().isoformat(timespec='minutes'), 'data': fetch()}
            with open(STORE, 'w', encoding='utf-8') as f:
                json.dump(old, f, ensure_ascii=False, separators=(',', ':'))
        except Exception as e:
            C.log('India', 'energy flows', 'FAILED', f'{type(e).__name__}: {str(e)[:140]}' + ('; last result kept' if old else ''))
    if old:
        C.write_json('in_energy.json', {'generated': C.now_utc().isoformat(timespec='minutes'), **old['data']})
        C.log('India', 'energy flows', 'ok', f"{len(old['data']['years'])} years to {max(old['data']['years'])}, asked {old['at'][:10]}")


if __name__ == '__main__':
    build('--offline' in sys.argv)
