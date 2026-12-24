"""UK, Banking: what banks and building societies in the UK lend, hold in deposits, charge, pay, write off and earn.
Writes site/data/uk_banking.json. Run after uk.py (scripts/fetch_data.py calls both); `python uk_banking.py --offline` rebuilds from the archive.

Every figure is from the Bank of England's Database, whose terms allow reuse under the Open Government Licence. Its workbooks on mortgage
arrears (published with the Financial Conduct Authority) and on bank capital are not covered by that licence, so they are left out."""
import datetime as dt
import sys

import common as C
import uk

# name: code. Money is in millions of pounds, rates in % a year.
CODES = {
    'm': {  # amounts outstanding, seasonally adjusted (tables A5.2, A5.6, A6.1, A8.1)
        'LMORT': 'LPMVTXK', 'LCARD': 'LPMVZRJ', 'LOTHER': 'LPMB4TS', 'LSME': 'RPMZM88', 'LBIG': 'RPMZM8G', 'LBIZ': 'RPMZLTQ',
        'BANKIND': 'LPMB3RE', 'BANKCC': 'LPMVVYI',  # lent to people by banks and building societies alone: all of it, and cards and personal loans
        'DHFREE': 'LPMBF88', 'DHSIGHT': 'LPMZ3TH', 'DHTIME': 'LPMZ3TN', 'DHISA': 'LPMB4F6', 'NOTESH': 'LPMVRWI',
        'DCFREE': 'LPMBF92', 'DCSIGHT': 'LPMZ3TL', 'DCTIME': 'LPMZ3TR',
        # average rates on everything outstanding and on new business (table G1.4)
        'RMORT': 'CFMHSDE', 'RMORTNEW': 'CFMBJ95', 'RCARD': 'CFMZ6IR', 'ROVER': 'CFMHSDH', 'RLOAN': 'CFMHSDI', 'RBIZ': 'CFMHSDC', 'RSME': 'CFMZ6LN',
        'RSIGHT': 'CFMHSCV', 'RCURR': 'CFMZ6IU', 'RTIME': 'CFMHSCW', 'RTIMENEW': 'CFMBJ74', 'RISA': 'CFMZ6I3', 'RCSIGHT': 'CFMHSCT', 'RCTIME': 'CFMHSCU'},
    'ind': {  # loans by industry, not seasonally adjusted (table A8.1)
        'IAGRI': 'RPMZKR6', 'IMINE': 'RPMZKR9', 'IMANU': 'RPMZKS4', 'IPOWER': 'RPMZKS7', 'IBUILD': 'RPMZKT2', 'IRETAIL': 'RPMZKT8', 'IHOTEL': 'RPMZKU3',
        'ITRANS': 'RPMZKU6', 'IREAL': 'RPMZKU9', 'IPUBLIC': 'RPMZKW2', 'IEDU': 'RPMZKW5', 'IHEALTH': 'RPMZKW8', 'ILEISURE': 'RPMZKX3', 'IALL': 'RPMZ8YJ'},
    'q': {  # written off (C2.1); income and costs (B3.1)
        'WMORT': 'RPQTFHD', 'WCARD': 'RPQTFHE', 'WOTHER': 'RPQTFHF', 'WBIZ': 'RPQTFHB', 'WALL': 'RPQTFHA',
        'QNII': 'GFQB68F', 'QFEES': 'GFQB74F', 'QCOST': 'GFQB76F', 'QIN': 'GFQTGEF', 'QOUT': 'GFQTGEK'},
    'y': {  # yearly profit and loss (B3.2)
        'YNII': 'GFAB68F', 'YFEES': 'GFAB74F', 'YDEAL': 'GFAB5RF', 'YINC': 'GFAB5RG', 'YSTAFF': 'GFAB5RH', 'YOTHER': 'GFAB5RI', 'YCOST': 'GFAB76F',
        'YPROV': 'GFAB5RO', 'YPRE': 'GFAB5RL', 'YTAX': 'GFAB5RM'},
}


def stamp(d, fr):
    """The first day of the month, quarter or year a figure belongs to."""
    return d.replace(day=1) if fr in ('m', 'ind') else dt.date(d.year, d.month - 2, 1) if fr == 'q' else dt.date(d.year, 1, 1)


def build(offline=False):
    got, failed = {}, []
    for fr, group in CODES.items() if not offline else ():
        names = {c: k for k, c in group.items()}
        try:
            res = uk.boe_csv(list(names))
        except Exception:  # one wrong code fails a whole request: ask one by one
            res = {}
            for c in names:
                try:
                    res.update(uk.boe_csv([c]))
                except Exception as e:
                    failed.append(names[c])
                    C.log('UK', f'BoE {names[c]}', 'FAILED', f'{type(e).__name__}: {str(e)[:120]}')
        for c, s in res.items():
            if s:
                got[names[c]] = {stamp(d, fr): v for d, v in s.items()}
    ids = [k for g in CODES.values() for k in g]
    S = {k: C.merge_series('UKB_' + k, got[k]) if k in got else C.read_series('UKB_' + k) for k in ids}
    C.write_json('uk_banking.json', {'generated': C.now_utc().isoformat(timespec='minutes'), 'series': {k: uk.iso(s) for k, s in S.items() if s}})
    C.log('UK', 'banking', 'partial' if failed else 'ok', f'{sum(bool(s) for s in S.values())} of {len(ids)} series')


if __name__ == '__main__':
    build('--offline' in sys.argv)
