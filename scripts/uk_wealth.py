"""UK, Banking, Household wealth: what households in the UK own and owe.
Writes site/data/uk_wealth.json. Run after uk.py (scripts/fetch_data.py calls both); `python uk_wealth.py --offline` rebuilds from archive/uk/wealth.json.

Every figure is from the Office for National Statistics (Open Government Licence): the quarterly UK Economic Accounts for money, debts, income and
saving, and the yearly National Balance Sheet, table 9.11, for homes, land and net worth. Both cover households alone, without charities. Money is in
millions of pounds, at the end of the quarter or year."""
import csv
import datetime as dt
import io
import json
import os
import sys

import common as C
import uk

ACCOUNTS = uk.ONS + '/file?uri=/economy/grossdomesticproductgdp/datasets/unitedkingdomeconomicaccounts/current/ukea.csv'
SHEET = 'economy/nationalaccounts/uksectoraccounts/datasets/thenationalbalancesheetestimates'
QUARTER = {
    'FIN': 'NITF', 'DEPOSITS': 'NIRV', 'PENSIONS': 'M9SM', 'LIFE': 'M9RX', 'EQUITY': 'NITY', 'LISTED': 'NIUD', 'FOREIGN': 'NIUI', 'FUNDSUK': 'NIUM', 'FUNDSROW': 'NIUN',
    'DEBTS': 'NIWJ', 'LOANS': 'NIWK', 'MORTGAGES': 'NIWV', 'LOANSNP': 'NNRE',  # LOANSNP also counts charities: only for the check against the BIS
    'INCOME': 'HABN', 'SAVING': 'DGD8',
}
YEAR = {'YHOMES': 'E46V', 'YLAND': 'E44N', 'YPHYS': 'E45Y', 'YFIN': 'NITF', 'YDEP': 'NIRV', 'YEQUITY': 'NITY', 'YINS': 'NPXP', 'YDEBTS': 'NIWJ', 'YNET': 'E45V'}


def number(v):
    try:
        return float(v)
    except (TypeError, ValueError):  # blanks and #N/A
        return None


def fetch():
    out = {}
    uk.ons_turn()
    rows = list(csv.reader(io.StringIO(C.http_get(ACCOUNTS, headers=uk.PLAIN, timeout=180).decode('utf-8-sig', 'replace'))))
    for k, code in QUARTER.items():
        i = rows[1].index(code)
        out[k] = {d: number(r[i]) for r in rows[2:] if i < len(r) and (d := uk.quarter_of(r[0]))}
    sheet = next(t for w in [uk.book(uk.ons_file(SHEET))] for s in w.sheetnames for t in [list(w[s].iter_rows(values_only=True))] if t and str(t[0][0]).strip() == '9.11')
    head = next(i for i, r in enumerate(sheet) if 'E45V' in [str(c).strip() for c in r])
    codes = [str(c).strip() for c in sheet[head]]
    for k, code in YEAR.items():
        i = codes.index(code)
        out[k] = {dt.date(int(str(r[0]).strip()), 1, 1): number(r[i]) for r in sheet[head + 1:] if str(r[0] or '').strip().isdigit() and len(str(r[0]).strip()) == 4}
    out = {k: uk.iso(s) for k, s in out.items()}
    if not all(out.values()):
        raise ValueError('empty: ' + ', '.join(k for k, s in out.items() if not s))
    return out


def build(offline=False):
    if offline:
        with open(os.path.join(uk.STORE, 'wealth.json'), encoding='utf-8') as f:
            d = json.load(f)['data']
    else:
        d = uk.part('wealth', fetch)
    if d:
        C.write_json('uk_wealth.json', {'generated': C.now_utc().isoformat(timespec='minutes'), 'series': d})


if __name__ == '__main__':
    build('--offline' in sys.argv)
