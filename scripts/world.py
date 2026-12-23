"""Comparable yearly figures for the front page: IMF World Economic Outlook, through the IMF DataMapper.
Writes site/data/world.json. A measure that cannot be downloaded keeps its last good copy."""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'site', 'data', 'world.json')
UA = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
API = 'https://www.imf.org/external/datamapper/api/v1/'
MEASURES = {'size': 'NGDPD', 'growth': 'NGDP_RPCH', 'inflation': 'PCPIPCH', 'unemployment': 'LUR', 'balance': 'GGXCNL_NGDP', 'debt': 'GGXWDG_NGDP', 'current': 'BCA_NGDPD'}
COUNTRIES = {'US': ('USA', 'United States'), 'GB': ('GBR', 'United Kingdom'), 'XM': ('EURO', 'Euro area'), 'DE': ('DEU', 'Germany'), 'FR': ('FRA', 'France'), 'IT': ('ITA', 'Italy'), 'ES': ('ESP', 'Spain'),
             'JP': ('JPN', 'Japan'), 'CN': ('CHN', 'China'), 'IN': ('IND', 'India'), 'CA': ('CAN', 'Canada'), 'AU': ('AUS', 'Australia'), 'KR': ('KOR', 'South Korea'), 'BR': ('BRA', 'Brazil'), 'MX': ('MEX', 'Mexico'),
             'AR': ('ARG', 'Argentina'), 'ZA': ('ZAF', 'South Africa'), 'TR': ('TUR', 'Turkey'), 'ID': ('IDN', 'Indonesia'), 'CH': ('CHE', 'Switzerland'), 'SE': ('SWE', 'Sweden'), 'WORLD': ('WEOWORLD', 'World')}


def get(path):
    for n in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(API + path, headers=UA), timeout=60) as r:
                return json.load(r)
        except Exception:
            if n == 2:
                raise
            time.sleep(4 * (n + 1))


def build(offline=False):
    old = json.load(open(OUT)) if os.path.exists(OUT) else {'data': {}, 'vintage': ''}
    if offline:
        return []
    failed, data, vintage = [], dict(old['data']), old['vintage']
    try:
        vintage = get('indicators')['indicators']['NGDPD']['source']
    except Exception as e:
        failed.append(('vintage', str(e)))
    year = datetime.now(timezone.utc).year
    for name, code in MEASURES.items():
        try:
            v = get(code)['values'][code]
            rows = {c: {y: x for y, x in sorted(v.get(iso, {}).items()) if 2000 <= int(y) <= year and x is not None} for c, (iso, _) in COUNTRIES.items()}
            if len(rows['US']) < 20:
                raise ValueError('too few years')
            data[name] = {c: r for c, r in rows.items() if r}
        except Exception as e:
            failed.append((name, str(e)))
    json.dump({'generated': datetime.now(timezone.utc).isoformat(timespec='minutes'), 'vintage': vintage, 'year': max(map(int, data['size']['US'])), 'names': {c: n for c, (_, n) in COUNTRIES.items()}, 'data': data}, open(OUT, 'w'), separators=(',', ':'))
    return failed


if __name__ == '__main__':
    bad = build('--offline' in sys.argv)
    print('failed:', bad or 'none')
