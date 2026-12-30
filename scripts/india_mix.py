"""India: sector mix of listed companies by market value, revenue and net profit, every January since 2014.

Source: Aswath Damodaran, NYU Stern School of Business, industry totals for listed Indian companies (raw data from S&P Capital IQ).
From January 2021 his "Dollar" file gives the totals. Before that, market value and net income come from his dividend files, and revenue
is market value divided by his price-to-sales ratio (calculated; the same sum reproduces the totals of January 2021 exactly).
There is no market value or revenue file for January 2015, so that year is missing.
Industries are grouped into the eleven sectors by this site. Money is in millions of dollars in the files and billions here.

Writes site/data/in_mix.json. Past years are kept in archive/in/listedmix.json and read once."""
import datetime as dt
import json
import os
import re

import common as C
import stocklessons as SL

KEEP = os.path.join(C.ROOT, 'archive', 'in', 'listedmix.json')
ARCH, NOW = SL.NYU + '/pc/archives/', SL.NYU + '/pc/datasets/DollarIndia.xls'
SECTORS = {
    'Information technology': 'Computer Services|Computer Software|Computers/Peripherals|Software (System & Application)|Semiconductor|Semiconductor Equip|Electronics|Electronics (General)|Telecom. Equipment',
    'Financials': 'Bank|Bank (Money Center)|Banks (Regional)|Brokerage & Investment Banking|Financial Svcs.|Financial Svcs. (Non-bank & Insurance)|Insurance (General)|Insurance (Life)|Insurance (Prop/Cas.)|Investment Co.|Investments & Asset Management|Reinsurance|Thrift',
    'Health care': 'Biotechnology|Drugs (Biotechnology)|Drugs (Pharmaceutical)|Pharma & Drugs|Healthcare Equipment|Healthcare Facilities|Healthcare Products|Healthcare Services|Healthcare Support Services|Heathcare Information and Technology|Hospitals/Healthcare Facilities',
    'Consumer discretionary': 'Apparel|Auto & Truck|Auto Parts|Rubber& Tires|Electronics (Consumer & Office)|Furn/Home Furnishings|Hotel/Gaming|Recreation|Restaurant|Restaurant/Dining|Retail (Automotive)|Retail (Building Supply)|Retail (General)|Retail (Internet)|Retail (Online)|Retail (Special Lines)|Shoe|Education|Educational Services|Homebuilding',
    'Communication services': 'Advertising|Broadcasting|Cable TV|Entertainment|Publishing & Newspapers|Publshing & Newspapers|Software (Entertainment)|Software (Internet)|Internet software and services|Telecom (Wireless)|Telecom. Services',
    'Industrials': 'Aerospace/Defense|Air Transport|Building Materials|Business & Consumer Services|Construction|Diversified|Electrical Equipment|Engineering|Engineering/Construction|Environmental & Waste Services|Heavy Construction|Information Services|Machinery|Office Equipment & Services|Railroad|Retail (Distributors)|Shipbuilding & Marine|Tranportation|Transportation|Transportation (Railroads)|Trucking',
    'Consumer staples': 'Beverage|Beverage (Alcoholic)|Beverage (Soft)|Farming/Agriculture|Food Processing|Food Wholesalers|Household Products|Retail (Grocery and Food)|Tobacco',
    'Energy': 'Coal & Related Energy|Oil/Gas (Integrated)|Oil/Gas (Production and Exploration)|Oil/Gas Distribution|Oilfield Svcs/Equip.',
    'Real estate': 'R.E.I.T.|Real Estate|Real Estate (Development)|Real Estate (General/Diversified)|Real Estate (Operations & Services)|Retail (REITs)',
    'Materials': 'Chemical (Basic)|Chemical (Diversified)|Chemical (Specialty)|Construction Supplies|Metals & Mining|Packaging & Container|Paper/Forest Products|Precious Metals|Steel',
    'Utilities': 'Green & Renewable Energy|Power|Utility (General)|Utility (Water)',
}
OF = {i: s for s, v in SECTORS.items() for i in v.split('|')}


def sheet(url):
    """{industry: {column heading in lower case: value}} and the date printed on the sheet"""
    rows = max((r for _, r in SL.book(SL.get(url))), key=lambda r: len(r) if r and len(r[0]) > 4 else 0)
    at = next(i for i, r in enumerate(rows[:25]) if str(r[0]).strip().lower().startswith('industry'))
    head = [re.sub(r'\s+', ' ', str(x)).strip().lower() for x in rows[at]]
    day = next((r[1] for r in rows[:at] if str(r[0]).lower().startswith('date') and isinstance(r[1], float)), None)
    return {re.sub(r'\s+', ' ', str(r[0])).strip(): dict(zip(head, r)) for r in rows[at + 1:] if str(r[0]).strip()}, day and dt.date(1899, 12, 30) + dt.timedelta(int(day))


def col(row, name):
    return next((v for k, v in (row or {}).items() if k.startswith(name) and isinstance(v, float)), 0.0)


def group(rows, total):
    """rows: {industry: [companies, market value, revenue, net income]}, adding up to the file's own total"""
    lost = [i for i in rows if i not in OF and i != 'Unclassified']
    if lost:
        raise RuntimeError(f'industries with no sector: {lost}')
    out = {s: [0.0] * 4 for s in SECTORS}
    for i, v in rows.items():
        if i in OF:
            out[OF[i]] = [a + b for a, b in zip(out[OF[i]], v)]
    # the file of January 2025 leaves the revenue of banks, brokers and general insurers out of the rows but not out of its totals
    gap = total[2] - sum(v[2] for v in out.values())
    blank = {OF.get(i) for i, v in rows.items() if v[1] > 5000 and not v[2]}
    if gap > 0.02 * total[2] and blank == {'Financials'}:
        out['Financials'][2] += gap
    for k in (1, 2, 3):
        gap = abs(sum(v[k] for v in out.values()) - total[k])
        if gap > 0.005 * abs(total[k]):
            raise RuntimeError(f'sectors do not add up to the total: column {k}, {gap:.0f} of {total[k]:.0f}')
    return {'sectors': {s: {'n': round(v[0]), 'cap': round(v[1] / 1e3, 3), 'rev': round(v[2] / 1e3, 3), 'ni': round(v[3] / 1e3, 3)} for s, v in out.items()},
            'industries': {i: [round(v[0])] + [round(x / 1e3, 3) for x in v[1:]] for i, v in rows.items() if v[1] > 0}}


def dollar(url):
    t, day = sheet(url)
    f = lambda r: [col(r, 'number'), col(r, 'market cap'), col(r, 'revenues'), col(r, 'net income')]
    return day, group({i: f(r) for i, r in t.items() if not i.startswith('Total')}, f(t['Total Market']))


def older(yy):
    cap, ni, ps = (sheet(f'{ARCH}{n}India{yy}.xls')[0] for n in ('divfund', 'divfcfe', 'ps'))

    def f(i):
        c, p = col(cap.get(i), 'market cap'), col(ps.get(i), 'price/sales')
        return [col(ni[i], 'number'), c, c / p if p else 0.0, col(ni[i], 'net income')]
    return group({i: f(i) for i in ni if not i.startswith('Total')}, f('Total Market')) | {'calc': True}


def build(offline=False):
    keep = json.load(open(KEEP)) if os.path.exists(KEEP) else {}
    if not offline:
        for yy in range(13, 20):  # the file named 13 is dated January 2014
            if yy != 14 and str(2001 + yy) not in keep:
                keep[str(2001 + yy)] = older(yy)
        for yy in range(20, dt.date.today().year % 100):
            if str(2001 + yy) not in keep:
                try:
                    keep[str(2001 + yy)] = dollar(f'{ARCH}DollarIndia{yy}.xls')[1]
                except Exception as e:  # noqa: BLE001  the archive copy appears some time after the current file
                    C.log('India listed companies', f'DollarIndia{yy}.xls', 'missing', str(e)[:100])
        day, x = dollar(NOW)
        keep[str(day.year)] = x | {'asof': day.isoformat()}
        with open(KEEP, 'w') as f:
            json.dump(keep, f, separators=(',', ':'), sort_keys=True)
    ys = sorted(keep)
    if not ys:
        return 'nothing'
    C.write_json('in_mix.json', {'generated': dt.datetime.now(dt.timezone.utc).isoformat(timespec='minutes'), 'source': 'Aswath Damodaran, NYU Stern (raw data: S&P Capital IQ)',
                                 'sectors': list(SECTORS), 'of': OF, 'years': [int(y) for y in ys], 'asof': keep[ys[-1]].get('asof'), 'calc': [int(y) for y in ys if keep[y].get('calc')],
                                 'by_year': {y: keep[y]['sectors'] for y in ys}, 'industries': {y: keep[y]['industries'] for y in ys}})
    return f'{ys[0]} to {ys[-1]}, {len(ys)} years'


if __name__ == '__main__':
    print(build())
