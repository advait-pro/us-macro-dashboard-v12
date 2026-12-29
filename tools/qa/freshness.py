#!/usr/bin/env python3
"""What on the site is older than it should be: reads the output of freshness.js.
    python3 tools/qa/freshness.py <out.json> [site folder]
A line is judged by its own rhythm (the usual gap between its last points). Exits 1 if anything is flagged."""
import collections
import datetime as dt
import json
import os
import re
import sys

out = json.load(open(sys.argv[1], encoding='utf-8'))
site = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../site')
today = dt.datetime.now(dt.timezone.utc).date()
# usual gap between points (days, up to) -> how old the last one may be, in days
AGE = [(4, 5), (9, 13), (16, 40), (45, 125), (100, 280)]
# what the source itself publishes later than that: pattern on "chart title | line | source" -> (days, why)
SLOW = [
    (r'discontinued|which ended in|PADD \d → \d', 9999, 'the series has ended'),
    (r'^(Crude prices|WTI and Brent crude|Brent minus WTI|Oil costs)', 9, 'EIA publishes spot prices once a week'),
    (r'^Wholesale gas|System price|system price', 20, 'the Office for National Statistics publishes the week with a delay, and pauses over holidays'),
    (r'^(Crude oil spot|Oil markets|Combined chart)[^|]*\| (Brent|WTI) \||Henry Hub natural gas', 9, 'EIA publishes spot prices once a week'),
    (r'PortWatch|Suez|Hormuz', 14, 'IMF PortWatch runs a week behind'),
    (r'Trade-weighted dollar', 11, 'the Federal Reserve publishes the week on the following Monday'),
    (r'CFPB', 290, 'the CFPB and the Philadelphia Fed publish card figures six to nine months late'),
    (r'FHFA National Mortgage Database', 330, 'new mortgages come out about nine months after the quarter'),
    (r'liquefaction capacity', 9999, 'dated by when each plant came into service'),
    (r'\| (Spain|Sweden) \|', 9, 'their central banks publish the yields a day or two late, and pause over holidays'),
    (r'^Combined chart \| 10-year minus 2-year', 14, 'the Bank of England publishes gilt yields days late over holidays'),
    (r'Continuing jobless claims', 20, 'published a week after new claims'),
    (r'Case-Shiller', 125, 'published on the last Tuesday, two months after the month'),
    (r'One method for all', 9999, 'a study that ends in early 2025'),
    (r'[Gg]ilt|RPI|^(10-year real yield|Term spreads).*Bank of England|\| United Kingdom \|', 14, 'the Bank of England publishes gilt yields days late over holidays'),
    (r'\| Australia \|', 14, 'the Reserve Bank of Australia publishes bond yields once a week'),
    (r'Treasury bills|Government bonds', 40, 'Indian auctions: not every maturity is sold every week'),
    (r'Cash parked at the Reserve Bank', 100, 'daily figures printed in a monthly bulletin, two months late'),
    (r'SONIA|Bank Rate|[Ss]terling|GBP', 8, 'the Bank of England pauses over holidays'),
]
seen, slow = collections.defaultdict(set), collections.defaultdict(set)
for route, page in out.items():
    if 'stories' in route:
        continue
    named = {c['title'] for c in page['charts'] if c['src']}  # each chart is reported twice, the second time without its source
    for c in page['charts']:
        if not c['src'] and c['title'] in named:
            continue
        ends = [x['last'] for x in c['lines'] if x['last']]
        for x in c['lines']:
            gap = x.get('gap')
            if not x['last'] or not gap or gap > 100 or c['freq'] == 'y' or (len(ends) > 1 and re.search(r'high|low|average', x['name'], re.I)):
                continue
            age = (today - dt.date.fromisoformat(x['last'])).days
            allowed = next(a for g, a in AGE if gap <= g)
            if age <= allowed:
                continue
            what = f"{c['title']} | {x['name']} | {c['src']}"
            why = next((w for p, d, w in SLOW if re.search(p, what) and age <= d), None)
            (slow if why else seen)[(x['last'], age, round(gap), what[:150], why)].add(route)
for title, rows in (('OLDER THAN EXPECTED', seen), ('Late at the source', slow)):
    print(f'{title}: {len(rows)}')
    for (last, age, gap, what, why), routes in sorted(rows.items(), key=lambda x: (x[0][2], -x[0][1])):
        print(f"  {last} ({age} d, a point every {gap} d) {what} [{', '.join(sorted(routes)[:2])}]" + (f': {why}' if why else ''))
live = json.load(open(os.path.join(site, 'data/live.json'), encoding='utf-8'))
newest = max(q['time'] for q in live['quotes'].values() if q.get('time'))[:10]
stuck = [f"{k} {q['time']}" for k, q in live['quotes'].items() if (dt.date.fromisoformat(newest) - dt.date.fromisoformat(q['time'][:10])).days > 4]
print('Quotes that stopped moving:', ', '.join(stuck) or 'none')
sys.exit(1 if seen or stuck else 0)
