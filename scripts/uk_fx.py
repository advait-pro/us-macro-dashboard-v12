"""The pound: what it buys in other currencies, and what it is worth against all of them together.
Writes site/data/uk_fx.json.

Bank of England: the rate of the pound against 25 currencies at about 4 p.m. in London on every working day (daily spot rates; for information, not
the rates of actual deals). Bank for International Settlements: the effective exchange rate, an average against the currencies of Britain's trading
partners, before and after allowing for the difference in inflation; the narrow basket goes back to 1964.
Monthly averages are calculated here. The size of a tile on the page is Britain's trade in goods with the countries that use the currency."""
import datetime as dt
import json
import os

import common as C
import uk as U

CUR = {  # code: (name, Bank of England series, countries that use it, as uk_trade.json calls them)
    'USD': ('US dollar', 'XUDLUSS', ['US']), 'EUR': ('Euro', 'XUDLERS', ['DE', 'NL', 'FR', 'BE', 'IE', 'ES', 'IT', 'AT', 'FI', 'PT', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR', 'BG']),
    'CNY': ('Chinese yuan', 'XUDLBK89', ['CN']), 'NOK': ('Norwegian krone', 'XUDLNKS', ['NO']), 'CHF': ('Swiss franc', 'XUDLSFS', ['CH']),
    'PLN': ('Polish zloty', 'XUDLBK47', ['PL']), 'HKD': ('Hong Kong dollar', 'XUDLHDS', ['HK']), 'TRY': ('Turkish lira', 'XUDLBK95', ['TR']),
    'INR': ('Indian rupee', 'XUDLBK97', ['IN']), 'CAD': ('Canadian dollar', 'XUDLCDS', ['CA']), 'JPY': ('Japanese yen', 'XUDLJYS', ['JP']),
    'SEK': ('Swedish krona', 'XUDLSKS', ['SE']), 'SGD': ('Singapore dollar', 'XUDLSGS', ['SG']), 'KRW': ('South Korean won', 'XUDLBK93', ['KR']),
    'DKK': ('Danish krone', 'XUDLDKS', ['DK']), 'CZK': ('Czech koruna', 'XUDLBK25', ['CZ']), 'AUD': ('Australian dollar', 'XUDLADS', ['AU']),
    'ZAR': ('South African rand', 'XUDLZRS', ['ZA']), 'TWD': ('Taiwan dollar', 'XUDLTWS', ['TW']), 'HUF': ('Hungarian forint', 'XUDLBK33', ['HU']),
    'SAR': ('Saudi riyal', 'XUDLSRS', ['SA']), 'THB': ('Thai baht', 'XUDLBK87', ['TH']), 'ILS': ('Israeli shekel', 'XUDLBK78', ['IL']),
    'MYR': ('Malaysian ringgit', 'XUDLBK83', ['MY']), 'NZD': ('New Zealand dollar', 'XUDLNDS', ['NZ']),
}
KEEP = 400  # days of daily rates kept for the page; older ones are monthly averages


def sig(v):
    return float(f'{v:.6g}')


def rates(old, bad):
    """{code: {'day': ..., 'month': ...}} for every currency; what the last file had where the Bank of England does not answer"""
    by, got = {v[1]: k for k, v in CUR.items()}, {}
    names = list(by)
    for i in range(0, len(names), 6):
        part = names[i:i + 6]
        try:
            res = U.boe_csv(part, '01/Jan/2000')
        except Exception:
            res = {}
            for c in part:
                try:
                    res.update(U.boe_csv([c], '01/Jan/2000'))
                except Exception as e:
                    bad.append(f'{by[c]}: {type(e).__name__}')
        for c, s in res.items():
            if len(s) < 1000:
                bad.append(f'{by[c]}: only {len(s)} days')
                continue
            m = {}
            for d, v in sorted(s.items()):
                m.setdefault(f'{d:%Y-%m}', []).append(v)
            first = max(s) - dt.timedelta(days=KEEP)
            got[by[c]] = {'day': [[d.isoformat(), v] for d, v in sorted(s.items()) if d >= first], 'month': [[f'{k}-01', sig(sum(v) / len(v))] for k, v in m.items()]}
    return {k: got.get(k) or {x: old[k][x] for x in ('day', 'month')} for k in CUR if k in got or k in old}


def trade():
    """{currency: goods sold to and bought from the countries that use it, latest 12 months, £ million}"""
    p = os.path.join(C.ARCH, 'uk', 'trade.json')
    if not os.path.exists(p):
        return {}
    with open(p, encoding='utf-8') as f:
        t = json.load(f)['data']['monthly']
    months = sorted(t['W1']['x'])[-12:]
    return {k: round(sum(t.get(c, {}).get(way, {}).get(m, 0) for c in where for way in 'xm' for m in months)) for k, (_, _, where) in CUR.items()}


def build(offline=False):
    old, bad = C.read_json('uk_fx.json') or {}, []
    if offline:
        return old or None
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'cur': rates(old.get('cur') or {}, bad), 'eer': dict(old.get('eer') or {})}
    try:
        for c, s in C.bis_bulk('WS_EER', FREQ='M', REF_AREA='GB', EER_BASKET='N'):
            out['eer'][{'N': 'plain', 'R': 'real'}[c['EER_TYPE']]] = [[f'{m}-01', v] for m, v in sorted(s.items())]
    except Exception as e:
        bad.append(f'BIS: {type(e).__name__}')
    if not out['cur'] or not out['eer'].get('real'):
        C.log('UK', 'uk_fx.json', 'FAILED', f"nothing to show ({', '.join(bad)[:120]}); last file kept")
        return old or None
    size = trade()
    for k, v in out['cur'].items():
        v.update(name=CUR[k][0], trade=size.get(k))
    C.write_json('uk_fx.json', out)
    newest = max(v['day'][-1][0] for v in out['cur'].values())
    C.log('UK', 'uk_fx.json', 'partial' if bad else 'ok', f"{len(out['cur'])} currencies to {newest}, {len(out['eer']['real'])} months of the real rate" + (f"; not read: {', '.join(bad)[:120]}" if bad else ''))
    return out


if __name__ == '__main__':
    import sys
    build('--offline' in sys.argv)
