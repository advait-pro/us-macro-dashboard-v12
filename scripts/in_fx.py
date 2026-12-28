"""The rupee: what other currencies cost in rupees, and what the rupee is worth against all of them together.
Writes site/data/in_fx.json.

Bank of England rates of about 4 p.m. in London, already in uk_fx.json, give the price of a pound in rupees and in each other currency; one over
the other is that currency's price in rupees (calculated). The UAE dirham is fixed at 3.6725 to the dollar by its central bank, so its price follows
from the dollar's. Bank for International Settlements: the effective exchange rate, an average against the currencies of 63 economies weighted by
trade, before and after allowing for the difference in inflation. The size of a tile is India's trade in goods with the countries that use the
currency, as the Ministry of Commerce counts it."""

import common as C

CUR = {  # code: (name, units priced, partners in in_trade.json)
    'USD': ('US dollar', 1, ['USA']), 'EUR': ('Euro', 1, ['Belgium', 'France', 'Germany', 'Italy', 'Netherlands']), 'GBP': ('British pound', 1, ['UK']),
    'CNY': ('Chinese yuan', 1, ["People's Republic of China"]), 'AED': ('UAE dirham', 1, ['U A E']), 'SAR': ('Saudi riyal', 1, ['Saudi Arabia']),
    'JPY': ('Japanese yen', 100, ['Japan']), 'KRW': ('South Korean won', 100, ['South Korea']), 'SGD': ('Singapore dollar', 1, ['Singapore']),
    'HKD': ('Hong Kong dollar', 1, ['Hong Kong']), 'CHF': ('Swiss franc', 1, ['Switzerland']), 'THB': ('Thai baht', 1, ['Thailand']),
    'AUD': ('Australian dollar', 1, ['Australia']), 'MYR': ('Malaysian ringgit', 1, ['Malaysia']), 'ZAR': ('South African rand', 1, ['South Africa']),
    'CAD': ('Canadian dollar', 1, ['Canada']),
}
DIRHAM = 3.6725  # to the dollar, Central Bank of the UAE, since 1997


def build(offline=False):
    old, src = C.read_json('in_fx.json') or {}, C.read_json('uk_fx.json') or {}
    if offline:
        return old or None
    F, bad, cur = src.get('cur') or {}, [], {}
    P = (C.read_json('in_trade.json') or {}).get('partners') or {}
    year = max((y for p in P.values() for y in p), default=None)
    for code, (name, unit, where) in CUR.items():
        base, out = 'USD' if code == 'AED' else code, {'name': name, 'unit': unit}
        for k in ('day', 'month'):
            rupee, other = dict(map(tuple, F['INR'][k])), {d: 1 for d, _ in F['INR'][k]} if code == 'GBP' else dict(map(tuple, (F.get(base) or {}).get(k) or []))
            peg = DIRHAM if code == 'AED' else 1
            out[k] = [[d, float(f'{rupee[d] / (other[d] * peg) * unit:.6g}')] for d in sorted(rupee) if other.get(d)]
        if not out['day']:
            bad.append(code)
            continue
        got = [sum(P[c][year]) for c in where if year in P.get(c, {})]
        out['trade'] = round(sum(got)) if got else None
        cur[code] = out
    eer = dict(old.get('eer') or {})
    try:
        for c, s in C.bis_bulk('WS_EER', FREQ='M', REF_AREA='IN', EER_BASKET='B'):
            eer[{'N': 'plain', 'R': 'real'}[c['EER_TYPE']]] = [[f'{m}-01', v] for m, v in sorted(s.items())]
    except Exception as e:
        bad.append(f'BIS: {type(e).__name__}')
    if not cur or not eer.get('real'):
        C.log('India', 'in_fx.json', 'FAILED', f"nothing to show ({', '.join(bad)[:120]}); last file kept")
        return old or None
    out = {'generated': C.now_utc().isoformat(timespec='minutes'), 'cur': cur, 'eer': eer, 'tradeyear': year}
    C.write_json('in_fx.json', out)
    C.log('India', 'in_fx.json', 'partial' if bad else 'ok', f"{len(cur)} currencies to {max(v['day'][-1][0] for v in cur.values())}, {len(eer['real'])} months of the real rate" + (f"; not read: {', '.join(bad)[:120]}" if bad else ''))
    return out


if __name__ == '__main__':
    import sys
    build('--offline' in sys.argv)
