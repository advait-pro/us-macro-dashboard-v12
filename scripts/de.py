"""Germany: official figures for the country pages. Eurostat (which carries the Federal Statistical Office's numbers)
and the Deutsche Bundesbank; no key needed. Each download is kept in archive/de/<name>.json.

python3 scripts/de.py            ask for everything
python3 scripts/de.py eu,states  only those parts"""
import concurrent.futures as cf
import csv
import datetime as dt
import io
import json
import os
import sys
import time
import urllib.parse

import common as C

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'archive', 'de')
EURO = 'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/'
BUBA = 'https://api.statistiken.bundesbank.de/rest/data/'
PLAIN = {'User-Agent': 'us-macro-dashboard research bot admin@example.org'}
STATES = {'DE1': 'Baden-Württemberg', 'DE2': 'Bavaria', 'DE3': 'Berlin', 'DE4': 'Brandenburg', 'DE5': 'Bremen', 'DE6': 'Hamburg', 'DE7': 'Hesse', 'DE8': 'Mecklenburg-Western Pomerania', 'DE9': 'Lower Saxony',
          'DEA': 'North Rhine-Westphalia', 'DEB': 'Rhineland-Palatinate', 'DEC': 'Saarland', 'DED': 'Saxony', 'DEE': 'Saxony-Anhalt', 'DEF': 'Schleswig-Holstein', 'DEG': 'Thuringia'}


def day(p):
    """2026-Q3, 2026-S1, 2026-10 or 2026 -> the first day of that period"""
    if '-Q' in p:
        return f'{p[:4]}-{int(p[-1]) * 3 - 2:02d}-01'
    if '-S' in p:
        return f'{p[:4]}-{int(p[-1]) * 6 - 5:02d}-01'
    return (p + '-01-01')[:10] if len(p) == 4 else p + '-01'


def euro(ds, geo='DE', since='2000', base=None, **f):
    """{(codes of every dimension with more than one value): {date: value}} from one Eurostat table"""
    q = [('format', 'JSON'), ('lang', 'EN'), ('sinceTimePeriod', since)] + [('geo', g) for g in ([geo] if isinstance(geo, str) else geo or [])]
    q += [(k, v) for k, vs in f.items() for v in (vs if isinstance(vs, (list, tuple)) else [vs])]
    o = json.loads(C.http_get((base or EURO) + ds + '?' + urllib.parse.urlencode(q), headers=PLAIN, timeout=110))
    ids, size = o['id'], o['size']
    codes = [sorted(o['dimension'][i]['category']['index'], key=o['dimension'][i]['category']['index'].get) for i in ids]
    out = {}
    for n, v in o['value'].items():
        n, key = int(n), []
        for c, s in zip(reversed(codes), reversed(size)):
            key.append(c[n % s])
            n //= s
        key.reverse()
        t = key[ids.index('time')]
        out.setdefault(tuple(k for k, i, s in zip(key, ids, size) if i != 'time' and s > 1), {})[day(t)] = v
    if not out:
        raise ValueError(f'{ds}: no values')
    return {k: dict(sorted(v.items())) for k, v in out.items()}


Q = dict(s_adj='SCA')
I21 = dict(s_adj='SCA', unit='I21')
# id: (table, filters)
SERIES = {
    'GDP': ('namq_10_gdp', dict(Q, unit='CLV20_MEUR', na_item='B1GQ')), 'GDPCASH': ('namq_10_gdp', dict(Q, unit='CP_MEUR', na_item='B1GQ')),
    'CONS': ('namq_10_gdp', dict(Q, unit='CLV20_MEUR', na_item='P31_S14_S15')), 'INVEST': ('namq_10_gdp', dict(Q, unit='CLV20_MEUR', na_item='P51G')),
    'EXPORTS': ('namq_10_gdp', dict(Q, unit='CP_MEUR', na_item='P6')), 'IMPORTS': ('namq_10_gdp', dict(Q, unit='CP_MEUR', na_item='P7')),
    'EXPG': ('namq_10_gdp', dict(Q, unit='CP_MEUR', na_item='P61')), 'EXPS': ('namq_10_gdp', dict(Q, unit='CP_MEUR', na_item='P62')),
    'PROD': ('sts_inpr_m', dict(I21, indic_bt='PRD', nace_r2='B-D')), 'MANUF': ('sts_inpr_m', dict(I21, indic_bt='PRD', nace_r2='C')),
    'CARS': ('sts_inpr_m', dict(I21, indic_bt='PRD', nace_r2='C29')), 'CHEM': ('sts_inpr_m', dict(I21, indic_bt='PRD', nace_r2='C20')),
    'MACH': ('sts_inpr_m', dict(I21, indic_bt='PRD', nace_r2='C28')), 'ELEC': ('sts_inpr_m', dict(I21, indic_bt='PRD', nace_r2='C27')), 'METAL': ('sts_inpr_m', dict(I21, indic_bt='PRD', nace_r2='C24')),
    'CONSTR': ('sts_copr_m', dict(I21, indic_bt='PRD', nace_r2='F')), 'RETAIL': ('sts_trtu_m', dict(I21, indic_bt='VOL_SLS', nace_r2='G47')),
    'UNEMP': ('une_rt_m', dict(s_adj='SA', age='TOTAL', sex='T', unit='PC_ACT')), 'YOUTH': ('une_rt_m', dict(s_adj='SA', age='Y_LT25', sex='T', unit='PC_ACT')),
    'EMPRATE': ('lfsi_emp_q', dict(s_adj='SA', sex='T', age='Y20-64', unit='PC_POP', indic_em='EMP_LFS')), 'JOBVAC': ('jvs_q_r21', dict(s_adj='SA', sizeclas='TOTAL', nace_r2_1='B-T', indic_em='JVR')),
    'WAGES': ('lc_lci_r2_q', dict(s_adj='SCA', unit='PCH_SM', nace_r2='B-S', lcstruct='D11')), 'LABCOST': ('lc_lci_r2_q', dict(s_adj='SCA', unit='PCH_SM', nace_r2='B-S', lcstruct='D1_D4_MD5')),
    'PRODY': ('namq_10_lp_ulc', dict(s_adj='SCA', unit='PCH_SM', na_item='RLPR_HW')), 'ULC': ('namq_10_lp_ulc', dict(s_adj='SCA', unit='PCH_SM', na_item='NULC_HW')),
    'CPI': ('prc_hicp_minr', dict(unit='RCH_A', coicop18='TOTAL')), 'CORE': ('prc_hicp_minr', dict(unit='RCH_A', coicop18='TOT_X_NRG_FOOD')),
    'CPIX': ('prc_hicp_minr', dict(unit='I25', coicop18='TOTAL')), 'CPISERV': ('prc_hicp_minr', dict(unit='RCH_A', coicop18='SERV')), 'CPIGOODS': ('prc_hicp_minr', dict(unit='RCH_A', coicop18='IGD_NNRG')), 'CPIFOOD': ('prc_hicp_minr', dict(unit='RCH_A', coicop18='FOOD')), 'CPIENERGY': ('prc_hicp_minr', dict(unit='RCH_A', coicop18='NRG')),
    'PPI': ('sts_inppd_m', dict(s_adj='NSA', unit='I21', nace_r2='B-E36')), 'HOUSEPRICEY': ('prc_hpi_q', dict(unit='RCH_A', purchase='TOTAL')), 'HOUSEPRICE': ('prc_hpi_q', dict(unit='I15_Q', purchase='TOTAL')), 'PERMITS': ('sts_cobp_m', dict(I21, indic_bt='BPRM_DW', cpa2_1='CPA_F41001_X_410014')),
    'CONSCONF': ('ei_bsco_m', dict(s_adj='SA', indic='BS-CSMCI', unit='BAL')), 'INDCONF': ('ei_bsin_m_r2', dict(s_adj='SA', indic='BS-ICI', unit='BAL')), 'CAPUSE': ('ei_bsin_q_r2', dict(s_adj='SA', indic='BS-ICU-PC')),
    'SAVING': ('nasq_10_ki', dict(s_adj='SCA', na_item='SRG_S14_S15', sector='S14_S15')), 'HHDEBT': ('nasa_10_f_bs', dict(unit='PC_GDP', sector='S14_S15', na_item='F4', finpos='LIAB', co_nco='CO')),
    'GOVBAL': ('gov_10a_main', dict(unit='PC_GDP', sector='S13', na_item='B9')), 'GOVREV': ('gov_10a_main', dict(unit='MIO_EUR', sector='S13', na_item='TR')), 'GOVEXP': ('gov_10a_main', dict(unit='MIO_EUR', sector='S13', na_item='TE')), 'GOVINT': ('gov_10a_main', dict(unit='MIO_EUR', sector='S13', na_item='D41PAY')),
    'GOVBALQ': ('gov_10q_ggnfa', dict(unit='MIO_EUR', sector='S13', s_adj='NSA', na_item='B9')), 'GOVREVQ': ('gov_10q_ggnfa', dict(unit='MIO_EUR', sector='S13', s_adj='NSA', na_item='TR')), 'GOVEXPQ': ('gov_10q_ggnfa', dict(unit='MIO_EUR', sector='S13', s_adj='NSA', na_item='TE')),
    'DEBTPCT': ('gov_10q_ggdebt', dict(unit='PC_GDP', sector='S13', na_item='GD')), 'DEBT': ('gov_10q_ggdebt', dict(unit='MIO_EUR', sector='S13', na_item='GD')),
    'POWERHOME': ('nrg_pc_204', dict(currency='EUR', tax='I_TAX', nrg_cons='KWH2500-4999', unit='KWH')), 'GASHOME': ('nrg_pc_202', dict(currency='EUR', tax='I_TAX', nrg_cons='GJ20-199', unit='KWH')), 'POWERIND': ('nrg_pc_205', dict(currency='EUR', tax='X_VAT', nrg_cons='MWH2000-19999', unit='KWH')),
    'LIFE': ('demo_mlexpec', dict(age='Y_LT1', sex='T', unit='YR')), 'FERTILITY': ('demo_find', dict(indic_de='TOTFERRT')),
}
STATEBOOKS = {'rev': 'BJ3140', 'exp': 'BJ3150', 'bal': 'BJ3160', 'debt': 'BJ9066', 'debtpct': 'BJ8066'}  # all sixteen states together
BUNDESBANK = {
    'BUND2': 'BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R02XX.R.A.A._Z._Z.A', 'BUND5': 'BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R05XX.R.A.A._Z._Z.A', 'BUND10': 'BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A',
    'BUND30': 'BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R30XX.R.A.A._Z._Z.A', 'BUND10Q': 'BBSSY/D.REN.EUR.A630.000000WT1010.A', 'EURUSD': 'BBEX3/D.USD.EUR.BB.AC.000', 'MORTGAGE': 'BBIM1/M.DE.B.A2C.A.R.A.2250.EUR.N',
}
# Rates and credit: the yield curve by years to maturity, what other borrowers pay, inflation-linked bonds and loan rates
TENORS = [0.5, 1, 2, 3, 5, 7, 10, 15, 20, 25, 30]
OUTSTANDING, LOANS = 'BBSIS/D.I.UMR.RD.EUR.{}.R.A.A._Z._Z.A', 'BBIM1/M.DE.B.{}.EUR.N'
RATES = {
    'FEDERAL': OUTSTANDING.format('S1311.B.A604.A'), 'CORP': OUTSTANDING.format('X2000.B.A.A'), 'BANKBOND': OUTSTANDING.format('S122.B.A.A'), 'PFAND': OUTSTANDING.format('MFISX.B.X100.A'), 'LAENDER': OUTSTANDING.format('S1312.B.A.A'),
    'REAL30': 'BBSSY/D.REN.EUR.A630.DE0001030559.A', 'REAL33': 'BBSSY/D.REN.EUR.A630.DE0001030583.A', 'REAL46': 'BBSSY/D.REN.EUR.A640.DE0001030575.A',
    'MORTALL': LOANS.format('A2C.A.R.A.2250'), 'MORT1': LOANS.format('A2C.F.R.A.2250'), 'MORT5': LOANS.format('A2C.I.R.A.2250'), 'MORT10': LOANS.format('A2C.O.R.A.2250'), 'MORT15': LOANS.format('A2C.P.R.A.2250'), 'BIZLOAN': LOANS.format('A2A.A.R.A.2240'), 'BIZSMALL': LOANS.format('A2A.F.R.0.2240'),
    **{f'N{t:g}': f"BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.{'R005X' if t == 0.5 else f'R{t:02d}XX'}.R.A.A._Z._Z.A" for t in TENORS},
}
ECB = 'https://data-api.ecb.europa.eu/service/data/'
ECBRATES = {'DEPOSIT': 'FM/D.U2.EUR.4F.KR.DFR.LEV', 'ESTR': 'EST/B.EU000A2X2A25.WT', **{f'LONG{c}': f'IRS/M.{c}.L.L40.CI.0000.EUR.N.Z' for c in ('DE', 'FR', 'IT', 'ES')}}
FAILED = []


def part(name, fn):
    try:
        d = fn()
        os.makedirs(OUT, exist_ok=True)
        path = os.path.join(OUT, name + '.json')
        if os.path.exists(path):  # anything that did not answer this time keeps its last figures
            with open(path, encoding='utf-8') as f:
                d = {**json.load(f)['data'], **d}
        with open(os.path.join(OUT, name + '.json'), 'w') as f:
            json.dump({'at': C.now_utc().isoformat(timespec='minutes'), 'data': d}, f, separators=(',', ':'), ensure_ascii=False)
        return d
    except Exception as e:
        FAILED.append(name)
        print(f'FAILED {name}: {type(e).__name__}: {str(e)[:160]}')


def one(sid):
    ds, f = SERIES[sid]
    try:
        r = euro(ds, **f)
        if len(r) != 1:
            raise ValueError(f'{len(r)} series, expected one: {list(r)[:4]}')
        return sid, next(iter(r.values()))
    except Exception as e:
        FAILED.append(sid)
        print(f'FAILED {sid} ({ds}): {type(e).__name__}: {str(e)[:110]}')
        return sid, None


def f_eu():
    with cf.ThreadPoolExecutor(5) as ex:
        return {k: v for k, v in ex.map(one, SERIES) if v}


def f_rates():
    out = {}

    def go(k):
        try:
            if k in RATES:
                return k, bundesbank(RATES[k], '2016-01-01' if k[0] == 'N' else '2000-01-01')
            rows = csv.DictReader(io.StringIO(C.http_get(f'{ECB}{ECBRATES[k]}?format=csvdata&startPeriod=2000-01-01&detail=dataonly', headers=PLAIN, timeout=90).decode('utf-8-sig')))
            s = {(r['TIME_PERIOD'] + '-01')[:10]: float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}
            return k, {d: v for d, v in sorted(s.items()) if k != 'DEPOSIT' or dt.date.fromisoformat(d).weekday() < 5}  # given for weekends too
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED rates {k}: {type(e).__name__}: {str(e)[:110]}')
            return k, None
    with cf.ThreadPoolExecutor(5) as ex:
        for k, v in ex.map(go, [*RATES, *ECBRATES]):
            if v:
                out[k] = v
    return out


# Banking: loans and deposits, what banks charge and pay, bad loans, capital, the yearly accounts, who borrows, and household wealth
BANKS = {  # asked of the European Central Bank, several lines at a time; '*' marks where the codes on the left go
    'BSI/M.DE.N.A.*.Z01.E': {'HOMES': 'A22.A.1.U6.2250', 'PEOPLE': 'A20.A.1.U6.2250', 'FIRMS': 'A20.A.1.U6.2240', 'HHDEP': 'L20.A.1.U2.2250', 'HHSIGHT': 'L21.A.1.U2.2250', 'HHTIME': 'L22.A.1.U2.2250', 'HHSAVE': 'L23.A.1.U2.2250',
                             'CODEP': 'L20.A.1.U2.2240', 'COSIGHT': 'L21.A.1.U2.2240', 'COTIME': 'L22.A.1.U2.2240'},
    'BSI/M.DE.N.A.*.Z01.A': {'GHOMES': 'A22T.A.I.U6.2250', 'GCONS': 'A21T.A.I.U6.2250', 'GFIRMS': 'A20T.A.I.U6.2240', 'GPEOPLE': 'A20T.A.I.U6.2250', 'GHHDEP': 'L20.A.I.U2.2250', 'GCODEP': 'L20.A.I.U2.2240'},
    'MIR/M.DE.B.*': {'RHOMES': 'A22.A.R.A.2250.EUR.O', 'RHOMESNEW': 'A2C.A.R.A.2250.EUR.N', 'RCONS': 'A2B.A.R.A.2250.EUR.N', 'ROVER': 'A2Z1.A.R.A.2250.EUR.N', 'RCARD': 'A2Z3.A.R.A.2250.EUR.N', 'RFIRMS': 'A20.A.R.A.2240.EUR.O', 'RFIRMSNEW': 'A2A.A.R.A.2240.EUR.N',
                     'RSIGHT': 'L21.A.R.A.2250.EUR.N', 'RTIME': 'L22.A.R.A.2250.EUR.O', 'RTIMENEW': 'L22.A.R.A.2250.EUR.N', 'RSAVE': 'L23.D.R.A.2250.EUR.N', 'RCSIGHT': 'L21.A.R.A.2240.EUR.N', 'RCTIME': 'L22.A.R.A.2240.EUR.N', 'VHOMES': 'A2C.A.B.A.2250.EUR.N', 'VHOMESPURE': 'A2C.A.B.A.2250.EUR.P'},
    'CBD2/Q.DE.W0.67.*': {'NPL': '_Z._Z.A.F.I3632._Z._Z._Z._Z._Z._Z.PC', 'NPLFIRMS': 'S11._Z.A.F.I3632._Z._Z._Z._Z._Z._Z.PC', 'NPLPEOPLE': 'S1M._Z.A.F.I3632._Z._Z._Z._Z._Z._Z.PC', 'CET1': '_Z._Z.A.A.I4008._Z._Z._Z._Z._Z._Z.PC'},
    'BLS/Q.DE.ALL.*': {f'{k}{s}': f'{i}.{b}.B3.{x}.FNET' for k, x in (('STD', 'ST.S'), ('DEM', 'ZZ.D')) for s, i, b in (('FIRMS', 'O', 'E.Z'), ('HOMES', 'Z', 'H.H'), ('CONS', 'Z', 'H.C'))},
    'DWA/Q.DE.S14.*.S.N': {**{f'W{k}{g}': f'{e}.LE.{i}.{c}.EUR' for k, e, i in (('NET', 'N', 'NWA'), ('ASSETS', 'A', 'F_NNA'), ('HOMES', 'A', 'NUN'), ('BIZ', 'A', 'NUB'), ('OWN', 'A', 'F51M'), ('DEP', 'A', 'F2M'), ('BONDS', 'A', 'F3'), ('SHARES', 'A', 'F511'), ('FUNDS', 'A', 'F52'), ('LIFE', 'A', 'F62'), ('MORT', 'L', 'F4B'), ('LOANS', 'L', 'F4X'))
                              for g, c in (('', '_Z'), ('T10', 'D10'), ('B50', 'B50'))}, 'WGINI': '_Z._Z.NWA._Z.GI', 'WTOP10': '_Z._Z.NWA.T10.PT', 'WTOP5': '_Z._Z.NWA.T5.PT', 'WLOW50': '_Z._Z.NWA.B50.PT', 'WMEDIAN': 'N.LE.NWA._Z.EUR_MD', 'WMEAN': 'N.LE.NWA._Z.EUR_MN'},
}
GROUPS = {'BIG': ('GB', 'PQ00', 'C'), 'REGIONAL': ('RB', 'PQ02', 'D'), 'LANDES': ('LB', 'PQ10', 'G'), 'SAVINGS': ('SK', 'PQ12', 'H'), 'COOP': ('GN', 'PQ16', 'L'), 'MORTGAGE': ('RK', 'PQ18', 'M')}  # accounts code, home loans, all loans
ACCOUNTS = 'BBBP1/A.DE.N.{}.{}'
INCOME = {'NII': 'K010.X.1.Z5.0000.Z01.D', 'FEES': 'K020.X.1.Z5.0000.Z01.D', 'TRADING': 'K070.X.1.Z5.0000.Z01.D', 'OPINC': 'K062.X.1.Z5.0000.Z01.E', 'COSTS': 'K050.X.1.Z5.0000.Z01.D', 'STAFF': 'A052.X.1.Z5.0000.Z01.D', 'BADDEBT': 'K072.X.1.Z5.0000.Z01.D',
          'PRETAX': 'K100.X.1.Z5.0000.Z01.D', 'TAX': 'A130.X.1.Z5.0000.Z01.D', 'ASSETS': 'K120.X.X.Z5.0000.Z01.D', 'ROE': 'EK11.X.X.Z5.0000.Z0Z.P0', 'ROENET': 'EK15.X.X.Z5.0000.Z0Z.P0', 'NIM': 'P010.X.X.Z5.0000.Z0Z.KP', 'COUNT': 'K150.X.1.X0.9999.Z0Z.ST',
          'INTIN': 'K011.X.1.Z5.0000.Z01.D', 'INTOUT': 'A010.X.1.Z5.0000.Z01.D'}
INDUSTRY = {'MANUF': 'PQ3020', 'POWER': 'PQ3021', 'BUILD': 'PQ3022', 'TRADE': 'PQ3023', 'FARM': 'PQ3024', 'TRANS': 'PQ3025', 'FIN': 'PQ3026', 'SERV': 'PQ3027', 'HOUSING': 'PQ3185', 'HOLDING': 'PQ3189', 'PROPERTY': 'PQ8076', 'HOTEL': 'PQ8080', 'TECH': 'PQ8084', 'HEALTH': 'PQ8088', 'RENTAL': 'PQ8092', 'OTHER': 'PQ8096',
            'ALL': 'PQ3001', 'SELF': 'PQA358', 'INSTAL': 'PQ3003', 'GIRO': 'PQ3005', 'HLOANS': 'PQ3151'}
BANKBOOKS = {**{f'Y{k}': ACCOUNTS.format('BGD', c) for k, c in INCOME.items()}, **{f'Y{k}_{g}': ACCOUNTS.format(a, INCOME[k]) for g, (a, _, _) in GROUPS.items() for k in ('ROE', 'PRETAX', 'ASSETS', 'COUNT', 'COSTS', 'OPINC')},
             **{f'I{k}': f'BBBK3/Q.{c}' for k, c in INDUSTRY.items()}, **{f'M{k}': f'BBBK3/Q.PB{c[2:]}' for k, c in INDUSTRY.items()},  # M: what borrowers took out less what they repaid, without borrowers being moved to another heading
             **{f'H_{g}': f'BBBK3/Q.{h}41' for g, (_, h, _) in GROUPS.items()}, 'H_BAUSPAR': 'BBBK3/Q.PC3291'}

BANKSTAT = {'WINCOME': ('nasq_10_nf_tr', dict(unit='CP_MEUR', s_adj='NSA', na_item='B6G', sector='S14_S15', direct='RECV')),  # households' disposable income
            **{f'BUST{k}': ('sts_rb_q', dict(indic_bt='BKRT', s_adj='SCA', unit='I21', nace_r2=n)) for k, n in (('ALL', 'B-S_X_O_S94'), ('IND', 'B-E'), ('BUILD', 'F'), ('TRADE', 'G'), ('HOTEL', 'I'))}}


def f_banks():
    out = {}

    def ask(flow):
        want = BANKS[flow]
        parts = [sorted(set(x)) for x in zip(*(c.split('.') for c in want.values()))]
        try:
            rows = csv.DictReader(io.StringIO(C.http_get(f"{ECB}{flow.replace('*', '.'.join('+'.join(p) for p in parts))}?format=csvdata&startPeriod=2000-01&detail=dataonly", headers=PLAIN, timeout=120).decode('utf-8-sig')))
            by = {}
            for r in rows:
                if r['OBS_VALUE']:
                    by.setdefault(r['KEY'], {})[day(r['TIME_PERIOD'])] = float(r['OBS_VALUE'])
        except Exception as e:
            by = {}
            print(f'FAILED banks {flow}: {type(e).__name__}: {str(e)[:110]}')
        got = {k: by.get(flow.replace('/', '.').replace('*', c)) for k, c in want.items()}
        FAILED.extend(k for k, v in got.items() if not v)
        return got

    def book(k):
        try:
            return {k: bundesbank(BANKBOOKS[k])}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED banks {k}: {type(e).__name__}: {str(e)[:110]}')
            return {k: None}

    def stat(k):
        ds, f = BANKSTAT[k]
        try:
            return {k: next(iter(euro(ds, **f).values()))}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED banks {k}: {type(e).__name__}: {str(e)[:110]}')
            return {k: None}
    with cf.ThreadPoolExecutor(5) as ex:
        for got in [*ex.map(ask, BANKS), *ex.map(book, BANKBOOKS), *ex.map(stat, BANKSTAT)]:
            out.update({k: v for k, v in got.items() if v})
    return out


# Liquidity: the weekly balance sheets of the Bundesbank and, with an X, of all euro central banks together; and lines from the European Central Bank
MONEY = {'RESERVES': 101, 'ACCOUNTS': 102, 'FACILITY': 103, 'LOANS': '011', 'BONDS': '036', 'NOTES': 100, 'NOTESOVER': 138, 'GOVCASH': 109, 'XRESERVES': 151, 'XLOANS': '061', 'XBONDS': '085'}
ECBMONEY = {'TARGET': 'TGB/M.DE.N.A094T.U2.EUR.E', 'STRESS': 'CISS/D.DE.Z0Z.4F.EC.SS_CIN.IDX', 'EUROINDEX': 'EXR/D.E03.EUR.EN00.A', 'M1Y': 'BSI/M.U2.Y.V.M10.X.I.U2.2300.Z01.A', 'M3Y': 'BSI/M.U2.Y.V.M30.X.I.U2.2300.Z01.A'}


def f_money():
    out = {}

    def go(k):
        try:
            if k in MONEY:
                return k, bundesbank(f'BBBK11/D.TTA{MONEY[k]}')
            rows = csv.DictReader(io.StringIO(C.http_get(f'{ECB}{ECBMONEY[k]}?format=csvdata&startPeriod=2000-01-01&detail=dataonly', headers=PLAIN, timeout=90).decode('utf-8-sig')))
            return k, {(r['TIME_PERIOD'] + '-01')[:10]: float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED money {k}: {type(e).__name__}: {str(e)[:110]}')
            return k, None
    with cf.ThreadPoolExecutor(5) as ex:
        for k, v in ex.map(go, [*MONEY, *ECBMONEY]):
            if v:
                out[k] = v
    return out


# Energy flows: Eurostat's energy balance, in terawatt hours. Each fuel here is a sum of Eurostat's products; '-' takes one away again
FUELS = {'lig': ['C0220', 'C0330'], 'coal': ['C0000X0350-0370', 'C0350-0370', 'P1000', '-C0220', '-C0330'], 'oil': ['O4000XBIO'], 'gas': ['G3000'], 'nuc': ['N900H'], 'ren': ['RA100', 'RA300', 'RA420'],
         'bio': ['RA000', 'W6100_6220', '-RA100', '-RA300', '-RA420'], 'elec': ['E7000'], 'heat': ['H8000'], 'all': ['TOTAL']}
BALANCE = {'prod': ['PPRD', 'RCV_RCY'], 'imp': ['IMP'], 'exp': ['EXP'], 'bunk': ['INTMARB'], 'supply': ['GAE'], 'power': ['TI_EHG_E'], 'made': ['TO_EHG'], 'grid': ['TI_BNG_E'], 'own': ['NRG_E'], 'raw': ['FC_NE'], 'ind': ['FC_IND_E'],
           'tra': ['FC_TRA_E', 'INTAVI'], 'res': ['FC_OTH_HH_E'], 'serv': ['FC_OTH_E', '-FC_OTH_HH_E'], 'final': ['FC_E', 'INTAVI']}
POWER = {'PLIG': ['C0220', 'C0330'], 'PCOAL': ['C0000X0350-0370', 'C0350-0370', 'P1000', '-C0220', '-C0330'], 'PGAS': ['G3000'], 'PNUC': ['N900H'], 'PWIND': ['RA300'], 'PSUN': ['RA420'], 'PWATER': ['RA100'], 'PBIO': ['BIOE', 'W6100_6220'], 'POIL': ['O4000XBIO'], 'PALL': ['TOTAL'], 'PSTORE': ['RA130'], 'PCOALGAS': ['C0350-0370'], 'PREST': ['X9900']}  # PSTORE: given back by pumped storage
ENERGY = {'DEPEND': ('nrg_ind_id', dict(siec='TOTAL')), 'GREEN': ('nrg_ind_ren', dict(unit='PC', nrg_bal='REN')), 'GREENEL': ('nrg_ind_ren', dict(unit='PC', nrg_bal='REN_ELC')), 'GREENHEAT': ('nrg_ind_ren', dict(unit='PC', nrg_bal='REN_HEAT_CL')), 'GREENTRA': ('nrg_ind_ren', dict(unit='PC', nrg_bal='REN_TRA')),
          'INTENSITY': ('nrg_ind_ei', dict(nrg_bal='EI_GDP_CLV15')), 'MGAS': ('nrg_cb_gasm', dict(nrg_bal='IC_OBS', unit='TJ_GCV')), 'MPOWER': ('nrg_cb_em', dict(nrg_bal='AIM')),
          'MOIL': ('nrg_cb_oilm', dict(nrg_bal='GID_OBS', siec='O4600', unit='THS_T')), 'MHARD': ('nrg_cb_sffm', dict(nrg_bal='GID_CAL', siec='C0100')), 'MLIG': ('nrg_cb_sffm', dict(nrg_bal='GID_CAL', siec='C0200'))}


def f_energy():
    def total(d, plan):  # {year: TWh}
        out = {}
        for c in plan:
            for y, v in d.get(c.lstrip('-'), {}).items():
                out[y[:4]] = out.get(y[:4], 0) + (-v if c[0] == '-' else v) / 1000
        return out
    codes = lambda plans: sorted({c.lstrip('-') for p in plans.values() for c in p})  # noqa: E731
    raw = {}

    def ask(bal):
        r = euro('nrg_bal_c', since='1990', unit='GWH', nrg_bal=bal, siec=codes(FUELS))
        return {(bal, k[0]): v for k, v in r.items()}
    with cf.ThreadPoolExecutor(5) as ex:
        for d in ex.map(ask, codes(BALANCE)):
            raw.update(d)
    years = {}
    for f, products in FUELS.items():
        for item, rows in BALANCE.items():
            for b in rows:
                for y, v in total({c: raw.get((b.lstrip('-'), c), {}) for c in codes(FUELS)}, products).items():
                    cell = years.setdefault(y, {}).setdefault(f, {})
                    cell[item] = round(cell.get(item, 0) + (-v if b[0] == '-' else v), 3)
    out = {'years': {y: years[y] for y in sorted(years)}}
    p = {k[0]: v for k, v in euro('nrg_bal_peh', since='1990', unit='GWH', nrg_bal='GEP', siec=codes(POWER)).items()}
    out['power'] = {k: {y + '-01-01': round(v, 3) for y, v in sorted(total(p, plan).items())} for k, plan in POWER.items()}
    for k, (ds, f) in ENERGY.items():
        try:
            out[k] = next(iter(euro(ds, since='1990', **f).values()))
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED energy {k}: {type(e).__name__}: {str(e)[:110]}')
    return out


# Oil and gas: {our name: (table, codes)}. Gas in terajoules (with the heat of the steam, except the balance), oil in thousand tonnes
def _og(ds, names, **f):
    return {k: (ds, dict(f, **c)) for k, c in names.items()}


def _oil(flow, **k):
    return {n: dict(nrg_bal=flow, siec=c) for n, c in k.items()}


OILGAS = {
    **_og('nrg_cb_gasm', {'GPROD': dict(nrg_bal='IPRD'), 'GIMP': dict(nrg_bal='IMP'), 'GEXP': dict(nrg_bal='EXP'), 'GUSE': dict(nrg_bal='IC_OBS'), 'GPOWER': dict(nrg_bal='TI_EHG_MAP')}, unit='TJ_GCV'),
    'GLNG': ('nrg_ti_gasm', dict(unit='TJ_GCV', siec='G3200', partner='TOTAL')), 'GSTOCK': ('nrg_stk_gasm', dict(unit='TJ_GCV', stk_flow='STKCL_NAT')),
    **_og('nrg_cb_oilm', {**{n: dict(nrg_bal=b, siec='O4100_TOT') for n, b in (('OPROD', 'IPRD'), ('OIMP', 'IMP'), ('OINTAKE', 'RI_OBS'))}, **{n: dict(nrg_bal=b, siec='O4600') for n, b in (('FIMP', 'IMP'), ('FEXP', 'EXP'), ('FUSE', 'GID_OBS'))},
                          **_oil('TO_RPI_RO', MPETROL='O4652', MDIESEL='O46711', MJET='O4661', MHEAT='O46712'), **_oil('GID_OBS', UPETROL='O4652', UDIESEL='O46711', UJET='O4661', UHEAT='O46712')}, unit='THS_T'),
    **_og('nrg_stk_oilm', {'STOIL': dict(siec='O4100_TOT', stk_flow='STKCL_NAT'), 'STFUEL': dict(siec='O4600', stk_flow='STKCL_NAT'), 'SHOIL': dict(siec='O4100_TOT', stk_flow='STKCL_NAT_SHO'), 'SHFUEL': dict(siec='O4600', stk_flow='STKCL_NAT_SHO')}, unit='THS_T'),
    **_og('nrg_cb_oil', {**{n: dict(nrg_bal=b, siec='O4100_TOT') for n, b in (('YOPROD', 'IPRD'), ('YOIMP', 'IMP'), ('YOINTAKE', 'RI_OBS'))}, **{n: dict(nrg_bal=b, siec='O4600') for n, b in (('YFIMP', 'IMP'), ('YFEXP', 'EXP'), ('YFUSE', 'GID_CAL'))}}, unit='THS_T'),
    'YGPROD': ('nrg_cb_gas', dict(unit='TJ_GCV', siec='G3000', nrg_bal='IPRD')),
    **_og('nrg_bal_c', {n: dict(nrg_bal=b) for n, b in (('UALL', 'GAE'), ('UIND', 'FC_IND_E'), ('URES', 'FC_OTH_HH_E'), ('UOTH', 'FC_OTH_E'), ('UPOW', 'TI_EHG_E'), ('URAW', 'FC_NE'), ('UOWN', 'NRG_E'), ('UTRA', 'FC_TRA_E'), ('ULOST', 'DL'))}, siec='G3000', unit='TJ'),
}
FUELTRADE = {'gasin': ('nrg_ti_gasm', dict(unit='TJ_GCV', siec='G3000')), 'gasout': ('nrg_te_gasm', dict(unit='TJ_GCV', siec='G3000')), 'oilin': ('nrg_ti_oilm', dict(unit='THS_T', siec='O4100_TOT')),
            'fuelin': ('nrg_ti_oilm', dict(unit='THS_T', siec='O4600')), 'fuelout': ('nrg_te_oilm', dict(unit='THS_T', siec='O4600'))}


def f_oilgas():
    def go(k):
        ds, f = OILGAS.get(k) or FUELTRADE[k]
        try:
            if k in FUELTRADE:  # the last three years are enough for a table of 12 months
                return k, {c[0]: v for c, v in euro(ds, since=f'{dt.date.today().year - 2}-01', **f).items()}
            r = euro(ds, since='1990' if k[0] in 'YU' and ds[-1] != 'm' else '2008-01', **f)
            if len(r) != 1:
                raise ValueError(f'{len(r)} series, expected one')
            return k, next(iter(r.values()))
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED oil and gas {k}: {type(e).__name__}: {str(e)[:110]}')
            return k, None
    with cf.ThreadPoolExecutor(5) as ex:
        return {k: v for k, v in ex.map(go, [*OILGAS, *FUELTRADE]) if v}


STOCKS = {'DAX': '^GDAXI', 'DAXPRICE': '^GDAXIP', 'MDAX': '^MDAXI', 'SDAX': '^SDAXI', 'TECDAX': '^TECDAX'}


def f_stocks():
    """Daily closes of the German share indexes (Yahoo Finance, unofficial). All but DAXPRICE count dividends as if they were reinvested."""
    out = {}
    for k, y in STOCKS.items():
        try:
            r = C.get_json(f'https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(y)}?interval=1d&period1=946684800&period2={int(time.time())}', tries=2, timeout=40)['chart']['result'][0]
            out[k] = {d: round(c, 2) for d, c, _ in C.daily_bars(r) if dt.date.fromisoformat(d).weekday() < 5}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED stocks {k}: {str(e)[:100]}')
    C.save_closes()
    return out


def bundesbank(key, start='2000-01-01'):
    rows = list(csv.reader(io.StringIO(C.http_get(f'{BUBA}{key}?format=csv&lang=en&startPeriod={start}', headers=PLAIN, timeout=90).decode('utf-8-sig'))))
    s = {}
    for r in rows:
        if not r or not r[0][:4].isdigit():  # the lines that describe the series
            continue
        try:
            s[r[0] if len(r[0]) == 10 else day(r[0])] = float(r[1])
        except (ValueError, IndexError):
            continue
    if not s:
        raise ValueError(f'{key}: nothing read')
    return s


def f_buba():
    return {sid: bundesbank(key) for sid, key in BUNDESBANK.items()}


def f_statebooks():
    out = {}
    for k, sid in STATEBOOKS.items():
        rows = list(csv.DictReader(io.StringIO(C.http_get(f'{BUBA}BBGFS1/A.{sid}?format=sdmx_csv&lang=en&startPeriod=1991', headers=PLAIN, timeout=60).decode('utf-8-sig'))))
        out[k] = {r['TIME_PERIOD']: float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}
        if not out[k]:
            raise ValueError(f'{sid}: nothing read')
    return out


def f_statemoney():
    """Tax, equalisation and debt of each state: the Federal Statistical Office's own tables, through DBnomics, which allows only a few requests a minute"""
    land = dict(zip(('08', '09', '11', '12', '04', '02', '06', '13', '03', '05', '07', '10', '14', '15', '01', '16'), STATES))
    out = {}
    for table, keep in (('71211LV002', {'STEUERNVL10': 'statetax', 'STEUERNVK10': 'towntax', 'STEUERNVL71': 'equalise'}), ('71311LV001', {'SLD016': 'debt'}), ('71311LV009', {'SLD017': 'debthead'})):
        for go in range(5):
            time.sleep(4 if not go else 16)
            try:
                o = json.loads(C.http_get(f'https://api.db.nomics.world/v22/series/DESTATIS/{table}?observations=1&limit=1000', headers=PLAIN, timeout=60))
            except Exception as e:
                o = {'error': str(e)[:100]}
            if 'series' in o:
                break
        else:
            raise ValueError(f"{table}: {o.get('error')}")
        for s in o['series']['docs']:
            code = s['series_code'].split('.')
            if code[1] in keep:
                out[f'{keep[code[1]]}/{land[code[0]]}'] = {day(p): v for p, v in zip(s['period'], s['value']) if isinstance(v, (int, float))}
    if len(out) != 80:
        raise ValueError(f'{len(out)} series, expected 80')
    return out


def f_states():
    g = list(STATES) + ['DE']
    T = {
        'gdp': ('nama_10r_2gdp', dict(unit='MIO_EUR')), 'gdphead': ('nama_10r_2gdp', dict(unit='EUR_HAB')), 'income': ('nama_10r_2hhinc', dict(unit='EUR_HAB', direct='BAL', na_item='B6N')),
        'unemp': ('lfst_r_lfu3rt', dict(unit='PC', age='Y15-74', sex='T', isced11='TOTAL')), 'lowincome': ('ilc_li41', {}), 'life': ('demo_r_mlifexp', dict(sex='T', age='Y_LT1', unit='YR')), 'degree': ('edat_lfse_04', dict(sex='T', age='Y25-64', isced11='ED5-8', unit='PC')),
        'population': ('demo_r_gind3', dict(indic_de='JAN')), 'births': ('demo_r_gind3', dict(indic_de='LBIRTH')), 'deaths': ('demo_r_gind3', dict(indic_de='DEATH')), 'migration': ('demo_r_gind3', dict(indic_de='CNMIGRAT')), 'medage': ('demo_r_pjanind2', dict(indic_de='MEDAGEPOP', unit='YR')),
        'jobs': ('nama_10r_3empers', dict(wstatus='EMP', unit='THS')),
        'growth': ('nama_10r_2gvagr', dict(na_item='B1GQ', unit='PCH_PRE')), 'realgdp': ('nama_10r_2gvagr', dict(na_item='B1GQ', unit='I20')), 'invest': ('nama_10r_2gfcf', dict(currency='MIO_EUR', nace_r2='TOTAL')),
        'research': ('rd_e_gerdreg', dict(sectperf='TOTAL', unit='PC_GDP')), 'emprate': ('lfst_r_lfe2emprt', dict(sex='T', age='Y20-64', unit='PC')), 'fertility': ('demo_r_find2', dict(indic_de='TOTFERRT')),
        'nights': ('tour_occ_nin2', dict(unit='P_THAB', nace_r2='I551-I553')), 'ages': ('demo_r_pjangroup', dict(sex='T', unit='NR')), 'lifef': ('demo_r_mlifexp', dict(sex='F', age='Y_LT1', unit='YR')), 'lifem': ('demo_r_mlifexp', dict(sex='M', age='Y_LT1', unit='YR')),
        'birthrate': ('demo_r_gind3', dict(indic_de='GBIRTHRT')), 'migrate': ('demo_r_gind3', dict(indic_de='CNMIGRATRT')),
        'growrt': ('demo_r_gind3', dict(indic_de='GROWRT')), 'old': ('demo_r_pjanind2', dict(indic_de='PC_Y65_MAX', unit='PC')), 'young': ('demo_r_pjanind2', dict(indic_de='PC_Y0_14', unit='PC')),
        'active': ('lfst_r_lfp2act', dict(sex='T', age='Y15-74')), 'density': ('demo_r_d3dens', {}), 'leavers': ('edat_lfse_16', dict(sex='T')), 'neet': ('edat_lfse_22', dict(sex='T', age='Y18-24')), 'poverty': ('ilc_peps11n', {}),
        'citizens': ('lfst_r_lfsd2pwn', dict(sex='T', age='Y15-74', wstatus='POP', unit='THS_PER', citizen=['FOR', 'TOTAL', 'EU27_2020_FOR'])),
    }

    def go(k):
        ds, f = T[k]
        try:
            return k, {'/'.join(key): v for key, v in euro(ds, geo=g, **f).items()}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED states {k} ({ds}): {type(e).__name__}: {str(e)[:110]}')
            return k, None
    with cf.ThreadPoolExecutor(4) as ex:
        return {k: v for k, v in ex.map(go, T) if v} | {'names': STATES}


def f_tables():
    """Tables with many lines: output by industry, spending by function, balance of payments, electricity, cars by fuel"""
    T = {
        'industry': ('nama_10_a64', dict(unit='CP_MEUR', na_item='B1G')), 'industryreal': ('namq_10_a10', dict(Q, unit='CLV20_MEUR', na_item='B1G')), 'industrycash': ('namq_10_a10', dict(Q, unit='CP_MEUR', na_item='B1G')),
        'function': ('gov_10a_exp', dict(unit='MIO_EUR', sector='S13', na_item='TE')), 'taxes': ('gov_10a_taxag', dict(unit='MIO_EUR', sector='S13_S212')),
        'bop': ('bop_c6_q', dict(currency='MIO_EUR', bop_item=['CA', 'G', 'S', 'IN1', 'IN2', 'KA', 'FA'], stk_flow='BAL', sector10='S1', sectpart='S1', partner='WRL_REST')),
        'power': ('nrg_cb_pem', dict(unit='GWH')), 'newcars': ('road_eqr_carpda', {}), 'insolvency': ('sts_rb_q', dict(s_adj='SCA', unit='I21')),
        'age': ('demo_pjanbroad', dict(sex='T')), 'citizens': ('migr_pop1ctz', dict(sex='T', age='TOTAL', citizen=['TOTAL', 'DE', 'TR', 'UA', 'SY', 'RO', 'PL'])),
        'arrive': ('migr_imm8', dict(agedef='REACH', age='TOTAL', unit='NR', sex='T')), 'leave': ('migr_emi2', dict(agedef='REACH', age='TOTAL', unit='NR', sex='T')),
        'spend': ('nama_10_co3_p3', dict(unit='CP_MEUR')), 'wealth': ('nasa_10_f_bs', dict(unit='MIO_EUR', sector='S14_S15', finpos='ASS', co_nco='CO')),
        'goods': ('ext_lt_intertrd', dict(partner='WORLD')), 'gas': ('nrg_cb_gasm', dict(unit='MIO_M3')), 'jobs': ('namq_10_a10_e', dict(s_adj='SCA', unit='THS_PER', na_item='EMP_DC')),
        'hours': ('namq_10_a10_e', dict(s_adj='SCA', unit='THS_HW', na_item='EMP_DC')), 'nights': ('tour_occ_nim', dict(c_resid=['TOTAL', 'DOM', 'FOR'], unit='NR', nace_r2='I551-I553')),
        'govdebt': ('gov_10dd_ggd', dict(unit='PC_GDP', na_item='GD')),
    }

    def go(k):
        ds, f = T[k]
        try:
            return k, {'/'.join(key): v for key, v in euro(ds, **f).items()}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED table {k} ({ds}): {type(e).__name__}: {str(e)[:110]}')
            return k, None
    with cf.ThreadPoolExecutor(4) as ex:
        return {k: v for k, v in ex.map(go, T) if v}


def f_public():
    """The public purse in more detail: each level of government, debt by holder and against neighbours, and spending as a share of GDP since 1995"""
    lv = ['S13', 'S1311', 'S1312', 'S1313', 'S1314']  # all, federal, states, towns, social insurance
    T = {
        'levels': ('gov_10a_main', dict(unit='MIO_EUR', sector=lv, na_item=['B9', 'TR', 'TE', 'D41PAY', 'P51G']), 'DE', '1995'),
        'share': ('gov_10a_main', dict(unit='PC_GDP', sector='S13', na_item=['B9', 'TR', 'TE', 'D41PAY', 'P51G']), 'DE', '1995'),
        'levelsq': ('gov_10q_ggnfa', dict(unit='MIO_EUR', s_adj='NSA', sector=lv, na_item=['B9', 'TR', 'TE']), 'DE', '2002'),
        'debtlevels': ('gov_10q_ggdebt', dict(unit='MIO_EUR', na_item='GD', sector=lv), 'DE', '2000'),
        'gdp': ('namq_10_gdp', dict(unit='CP_MEUR', s_adj='NSA', na_item=['B1GQ', 'P3']), 'DE', '1995'),  # not adjusted for the season, as in the published shares
        'neighbours': ('gov_10q_ggdebt', dict(unit='PC_GDP', na_item='GD', sector='S13'), ['DE', 'FR', 'IT', 'EA20'], '2000'),
        'purpose': ('gov_10a_exp', dict(unit='PC_GDP', sector='S13', na_item='TE', cofog99=['GF02', 'GF04', 'GF07', 'GF09', 'GF10', 'GF1002']), 'DE', '1995'),
    }

    def go(k):
        ds, f, geo, since = T[k]
        try:
            return k, {'/'.join(key): v for key, v in euro(ds, geo=geo, since=since, **f).items()}
        except Exception as e:
            FAILED.append(k)
            print(f'FAILED public {k} ({ds}): {type(e).__name__}: {str(e)[:110]}')
            return k, None
    with cf.ThreadPoolExecutor(4) as ex:
        out = {k: v for k, v in ex.map(go, T) if v}
    try:  # credit to each part of the economy, % of GDP; the data service is down for hours at a time, and the bulk file is on another server
        try:
            t = C.http_get('https://stats.bis.org/api/v1/data/WS_TC/Q.DE.H+N+G.A.M+N.770.A/all?format=csv&startPeriod=1995', headers=PLAIN, timeout=60, tries=1).decode('utf-8-sig')
            got = [(r['TC_BORROWERS'], r['VALUATION'], r['TIME_PERIOD'], float(r['OBS_VALUE'])) for r in csv.DictReader(io.StringIO(t)) if r['OBS_VALUE']]
        except Exception:
            got = [(c['TC_BORROWERS'], c['VALUATION'], q, v) for c, ser in C.bis_bulk('WS_TC', FREQ='Q', BORROWERS_CTY='DE', TC_BORROWERS=['H', 'N', 'G'], TC_LENDERS='A', VALUATION=('M', 'N'), UNIT_TYPE='770', TC_ADJUST='A')
                   for q, v in ser.items() if q >= '1995' and v is not None]
        bis = {}
        for who, kind, q, v in got:
            if (kind == 'N') == (who == 'G'):  # government debt at face value, the others at market value
                bis.setdefault(who, {})[day(q)] = v
        if set(bis) != {'H', 'N', 'G'}:
            raise ValueError(f'BIS sectors {sorted(bis)}')
        out['bis'] = bis
    except Exception as e:
        FAILED.append('bis')
        print(f'FAILED public bis: {type(e).__name__}: {str(e)[:110]}')
    due = {}
    for k, sid in (('sec1', 'BQ0981'), ('loan1', 'BQ0982'), ('secl', 'BQ0983'), ('loanl', 'BQ0984')):  # Bundesbank: debt by time left to run
        try:
            rows = csv.DictReader(io.StringIO(C.http_get(f'{BUBA}BBGFS1/Q.{sid}?format=sdmx_csv&lang=en&startPeriod=2000-Q1', headers=PLAIN, timeout=60).decode('utf-8-sig')))
            due[k] = {day(r['TIME_PERIOD']): float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}
        except Exception as e:
            FAILED.append(sid)
            print(f'FAILED public {sid}: {type(e).__name__}: {str(e)[:110]}')
    if len(due) == 4:
        out['due'] = due
    return out



COMEXT = 'https://ec.europa.eu/eurostat/api/comext/dissemination/statistics/1.0/data/'  # customs figures by country and product
PARTNERS = 'NL US FR PL CN IT AT CH GB BE CZ ES HU TR SE DK RO SK JP KR RU NO IE IN MX UA FI PT TW VN BR ZA'.split()
EU27 = ['France', 'Netherlands', 'Italy', 'Ireland', 'Denmark', 'Greece', 'Portugal', 'Spain', 'Sweden', 'Finland', 'Austria', 'Malta', 'Estonia', 'Latvia', 'Lithuania', 'Poland', 'Czechia', 'Slovakia', 'Hungary', 'Romania', 'Bulgaria', 'Slovenia', 'Croatia', 'Cyprus', 'Belgium', 'Luxembourg']  # the others, without Germany
CHAPTERS = [f'{i:02d}' for i in range(1, 100) if i != 77]
ENGINES = ['870321', '870322', '870323', '870324', '870331', '870332', '870333', '870340', '870350', '870360', '870370', '870380']
RELY = ['8471', '8517', '8507', '8541', '8542', '2846', '2941', '8112', '2504', '8504', '9403', '8703']  # goods whose main supplier matters


def customs(products, since, freq='A', partner=None, flow=('1', '2')):
    """{(partner, product, flow): {date: euros}}, always with all three codes in the key"""
    f = dict(freq=freq, reporter='DE', product=list(products), flow=list(flow), indicators='VALUE_IN_EUROS')
    if partner:
        f['partner'] = partner
    r = euro('DS-045409', geo=None, since=since, base=COMEXT, **f)
    one = [None if not partner else partner[0] if len(partner) == 1 else '', products[0] if len(products) == 1 else '', flow[0] if len(flow) == 1 else '']
    out = {}
    for key, v in r.items():
        key = list(key)
        out[tuple(x if x else key.pop(0) for x in one)] = v
    return out


def f_trade():
    """Balance of payments, wealth abroad, and goods trade by country and product"""
    old, path = {}, os.path.join(OUT, 'trade.json')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            old = json.load(f)['data']
    S1, bal = dict(currency='MIO_EUR', sector10='S1', sectpart='S1', partner='WRL_REST'), ['CA', 'G', 'S', 'IN1', 'IN2', 'KA', 'G2', 'D1', 'D4P__D__F', 'D4P__P__F', 'D4P__O__F']
    fa = ['FA', 'FA__D__F', 'FA__P__F', 'FA__F__F7', 'FA__O__F', 'EO']
    T = {
        'bal': lambda: euro('bop_c6_q', since='1999', stk_flow='BAL', bop_item=bal, **S1), 'fin': lambda: euro('bop_c6_q', since='1999', stk_flow='NET', bop_item=fa, **S1),
        'income': lambda: euro('bop_c6_q', since='1999', stk_flow=['CRE', 'DEB'], bop_item=['IN1', 'S'], **S1),
        'wealth': lambda: euro('bop_iip6_q', since='1999', freq='Q', stk_flow=['A_LE', 'L_LE', 'N_LE'], bop_item=['FA', 'FA__D__F', 'FA__P__F', 'FA__F__F7', 'FA__O__F'], **S1),
        # the reserves are filed under the central bank
        'reserves': lambda: euro('bop_iip6_q', since='1999', freq='Q', stk_flow='A_LE', bop_item=['FA__R__F', 'FA__R__F11'], **{**S1, 'sector10': 'S121'}),
        'resflow': lambda: {('FA__R__F',): next(iter(euro('bop_c6_q', since='1999', stk_flow='ASS', bop_item='FA__R__F', **{**S1, 'sector10': 'S121'}).values()))},
        'services': lambda: euro('bop_its6_det', currency='MIO_EUR', partner='WRL_REST', since='2010', stk_flow=['CRE', 'DEB'], bop_item=['S', 'SA', 'SB', 'SC', 'SD', 'SE', 'SF', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL']),
        'invest': lambda: euro('bop_fdi6_geo', currency='MIO_EUR', since='2013', indic_bp='STOCKS'),
        'terms': lambda: euro('ext_lt_intertrd', partner='WORLD', sitc06='TOTAL', indic_et=['RT_IVU', 'IVOL_EXP', 'IVOL_IMP', 'MIO_EXP_VAL', 'MIO_IMP_VAL']),
        'gas': lambda: euro('nrg_ti_gas', since='2010', siec='G3000', unit='MIO_M3'), 'gasm': lambda: euro('nrg_ti_gasm', since='2019-01', siec='G3000', unit='MIO_M3'),
        'oil': lambda: euro('nrg_ti_oil', since='2010', siec='O4100_TOT', unit='THS_T'), 'oilm': lambda: euro('nrg_ti_oilm', since='2019-01', siec='O4100_TOT', unit='THS_T'),
        'coal': lambda: euro('nrg_ti_sff', since='2010', siec='C0100', unit='THS_T'),
    }
    year = C.now_utc().year
    try:
        stamp = json.loads(C.http_get(COMEXT + 'DS-045409?freq=A&reporter=DE&partner=US&product=87&flow=2&indicators=VALUE_IN_EUROS&time=' + str(year - 2), headers=PLAIN, timeout=60))['updated']
    except Exception as e:
        stamp = None
        FAILED.append('customs')
        print(f'FAILED trade customs release date: {type(e).__name__}: {str(e)[:110]}')
    CX = {
        'cx_total': lambda: customs(['TOTAL'], '2002'), 'cx_totalm': lambda: customs(['TOTAL'], '2015-01', 'M', ['WORLD']),
        'cx_hs': lambda: customs(CHAPTERS, '2002', partner=['WORLD']), 'cx_hsm': lambda: customs(CHAPTERS, f'{year - 3}-01', 'M', ['WORLD']),
        'cx_cars': lambda: customs(['8703', '8708', '8507', *ENGINES], '2015', partner=['WORLD', 'CN', 'US']), 'cx_carsm': lambda: customs(['8703', '870380', '8507'], '2015-01', 'M', ['WORLD', 'CN', 'US']),
        'cx_carsby': lambda: customs(['8703', '870380'], '2015'), 'cx_rely': lambda: customs(RELY, '2010', partner=['WORLD', 'CN', 'US', 'TW'], flow=('1',)),
        'cx_fuel': lambda: customs(['27', '2701', '2709', '2710', '2716'], '2015-01', 'M', ['WORLD']),
    }
    for i in range(0, 20, 4):  # what is traded with each of the largest partners; these are the slowest, so four countries at a time
        CX[f'cx_by{i // 4}'] = lambda p=PARTNERS[i:i + 4]: customs(CHAPTERS, '2015', partner=p)
    # the customs database changes once a month: nothing is downloaded again until it does
    if stamp and (stamp != old.get('stamp') or any(k not in old for k in CX)):
        T.update(CX)
    out, bad = {}, []

    def go(k):
        try:
            return k, {'/'.join(key): v for key, v in T[k]().items()}
        except Exception as e:
            bad.append(k)
            FAILED.append(k)
            print(f'FAILED trade {k}: {type(e).__name__}: {str(e)[:110]}')
            return k, None
    with cf.ThreadPoolExecutor(5) as ex:
        out = {k: v for k, v in ex.map(go, T) if v}
    if stamp and not any(k.startswith('cx_') for k in bad):
        out['stamp'] = stamp
    try:
        q = {'format': 'JSON', 'freq': 'A', 'reporter': 'DE', 'product': 'TOTAL', 'flow': '2', 'indicators': 'VALUE_IN_EUROS', 'time': str(year - 2)}
        out['names'] = json.loads(C.http_get(COMEXT + 'DS-045409?' + urllib.parse.urlencode(q), headers=PLAIN, timeout=60))['dimension']['partner']['category']['label']
    except Exception as e:
        print(f'names kept from last time: {type(e).__name__}')
    try:  # goods trade by country from the Federal Statistical Office, through DBnomics. Imports are under the country that made the goods;
        # Eurostat's customs data put anything landed in a Dutch or Belgian port under the Netherlands or Belgium
        q = {'limit': 1000, 'observations': 1, 'dimensions': '{"ind":["WERTA","WERTE"]}'}
        r = json.loads(C.http_get('https://api.db.nomics.world/v22/series/DESTATIS/51000BM002?' + urllib.parse.urlencode(q), headers=PLAIN, timeout=90))
        lab, by = dict(r['dataset']['dimensions_values_labels']['STLAH']), {}
        for s in r['series']['docs']:
            c, _, i = s['series_code'].split('.')
            by.setdefault(lab[c].split(' (')[0], {})['x' if i == 'WERTA' else 'm'] = {day(p): v for p, v in zip(s['period'], s['value']) if isinstance(v, (int, float))}
        if len(by) < 200 or r['series']['num_found'] > 1000:
            raise ValueError(f'{len(by)} countries')
        every = {f: {} for f in 'xm'}
        for v in by.values():
            for f in v:
                for t, n in v[f].items():
                    every[f][t] = every[f].get(t, 0) + n
        big = sorted(by, key=lambda n: -sum(sum(list(by[n].get(f, {}).values())[-24:]) for f in 'xm'))[:60]
        out['origin'] = {'TOTAL': every, **{n: by[n] for n in {*big, *EU27, 'Russian Federation', 'Ukraine'}}}
    except Exception as e:
        FAILED.append('origin')
        print(f'FAILED trade by country of origin: {type(e).__name__}: {str(e)[:110]}')
    m = {}
    for k in ('CA', 'G', 'S', 'IN1', 'IN2'):  # the Bundesbank has these by month
        try:
            rows = csv.DictReader(io.StringIO(C.http_get(f'{BUBA}BBFBOPV/M.N.DE.W1.S1.S1.T.B.{k}._Z._Z._Z.EUR._T._X.N.ALL?format=sdmx_csv&lang=en&startPeriod=2000-01', headers=PLAIN, timeout=60).decode('utf-8-sig')))
            m[k] = {day(r['TIME_PERIOD']): float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}
        except Exception as e:
            FAILED.append('bopm' + k)
            print(f'FAILED trade monthly {k}: {type(e).__name__}: {str(e)[:110]}')
    if len(m) == 5:
        out['month'] = m
    return out


# Power: made each month, capacity by year, trade with each neighbour, who uses it, and prices with their parts, here and in other countries
PLANTS = {'COAL': 'C0000', 'GAS': 'G3000', 'NUC': 'N9000', 'LAND': 'RA310', 'SEA': 'RA320', 'SUN': 'RA420', 'WATER': 'RA100', 'BIO': 'CF_R', 'ALL': 'TOTAL'}
CAPACITY = {'COAL': 'C0000', 'GAS': 'G3000', 'NUC': 'N9000', 'WATER': 'RA100', 'BIO': 'R5000_W6000', 'OIL': 'O4000', 'SUN': 'RA420', 'SUNDC': 'RA420DC'}
POWERUSE = {'HOME': 'FC_OTH_HH_E', 'SHOP': 'FC_OTH_CP_E', 'INDUSTRY': 'FC_IND_E', 'MOVE': 'FC_TRA_E', 'RAIL': 'FC_TRA_RAIL_E', 'ROAD': 'FC_TRA_ROAD_E', 'FARM': 'FC_OTH_AF_E', 'FINAL': 'FC', 'CHEM': 'FC_IND_CPC_E', 'METAL': 'FC_IND_IS_E', 'OTHERMETAL': 'FC_IND_NFM_E', 'ENGINEER': 'FC_IND_MAC_E',
            'CARS': 'FC_IND_TE_E', 'FOOD': 'FC_IND_FBT_E', 'PAPER': 'FC_IND_PPP_E', 'GLASS': 'FC_IND_NMM_E', 'LOST': 'LOSS'}
BILL = {'ENERGY': 'NRG_SUP', 'WIRES': 'NETC', 'LEVIES': 'TAX_FEE_LEV_CHRG', 'VAT': 'VAT', 'GREEN': 'TAX_RNW'}
ABROAD = ['DE', 'FR', 'NL', 'BE', 'AT', 'PL', 'CZ', 'DK', 'SE', 'IT', 'ES', 'EU27_2020']


def f_power():
    G, kwh = dict(unit='GWH'), dict(unit='KWH', currency='EUR')
    ask = {
        'made': lambda: euro('nrg_cb_pem', since='2017', siec=list(PLANTS.values()), **G),
        'flow': lambda: euro('nrg_cb_em', since='2008', nrg_bal=['IMP', 'EXP'], **G),
        'cap': lambda: euro('nrg_inf_epc', since='2010', unit='MW', plant_tec='CAP_NET_ELC', operator='TOTAL', siec=list(CAPACITY.values())),
        'wind': lambda: euro('nrg_inf_epcrw', since='2010', unit='MW', plant_tec='CAP_NET_ELC', siec=['RA310', 'RA320']),
        'yearwind': lambda: euro('nrg_ind_pehnf', since='2010', nrg_bal='GEP', plants='TOTAL', operator='TOTAL', siec=['RA310', 'RA320'], **G),
        'roof': lambda: euro('nrg_inf_epcrw', since='2021', unit='MW', plant_tec='CAP_NET_ELC_DC', siec=['RA420KW_LT30', 'RA420KW30-1000', 'RA420MW_GT1']),
        'use': lambda: euro('nrg_cb_e', since='2000', nrg_bal=list(POWERUSE.values()), **G),
        'in': lambda: euro('nrg_ti_eh', since='2003', siec='E7000', **G), 'out': lambda: euro('nrg_te_eh', since='2003', siec='E7000', **G),
        'home': lambda: euro('nrg_pc_204', geo=ABROAD, since='2008', nrg_cons='KWH2500-4999', tax=['I_TAX', 'X_TAX'], **kwh),
        'firm': lambda: euro('nrg_pc_205', geo=ABROAD, since='2008', nrg_cons='MWH2000-19999', tax=['X_VAT', 'X_TAX'], **kwh),
        'bill': lambda: euro('nrg_pc_204_c', since='2019', currency='EUR', nrg_cons='KWH2500-4999', nrg_prc=list(BILL.values())),
    }
    out = {}
    with cf.ThreadPoolExecutor(5) as ex:
        for k, job in {k: ex.submit(f) for k, f in ask.items()}.items():
            try:
                out[k] = {'|'.join(c): v for c, v in job.result().items() if any(v.values())}
            except Exception as e:
                FAILED.append(k)
                print(f'FAILED power {k}: {type(e).__name__}: {str(e)[:110]}')
    return out


# Home loans: agreed each month by how long the rate is fixed, new against renegotiated, and who owns, rents and struggles to pay
LIVING = ['DE', 'FR', 'IT', 'ES', 'NL', 'AT', 'PL', 'EU27_2020']


def f_mortgages():
    out = {}
    head = 'MIR/M.DE.B.A2C.'
    asks = {'VNEW': 'A.B.A.2250.EUR.P', 'VCHANGED': 'A.B.A.2250.EUR.R', 'RNEW': 'A.R.A.2250.EUR.P', 'RCHANGED': 'A.R.A.2250.EUR.R', 'RALLIN': 'A.C.A.2250.EUR.N'}

    def ecb(code):
        rows = csv.DictReader(io.StringIO(C.http_get(f'{ECB}{head}{code}?format=csvdata&detail=dataonly', headers=PLAIN, timeout=90).decode('utf-8-sig')))
        return {r['TIME_PERIOD'] + '-01': float(r['OBS_VALUE']) for r in rows if r['OBS_VALUE']}
    jobs = {**{k: (lambda c=c: ecb(c)) for k, c in asks.items()},
            **{f'V{n}': (lambda c=c: bundesbank(f'BBIM1/M.DE.B.A2C.{c}.B.A.2250.EUR.N')) for n, c in (('FLOAT', 'F'), ('TO5', 'I'), ('TO10', 'O'), ('OVER10', 'P'))},
            'tenure': lambda: euro('ilc_lvho02', geo=LIVING, since='2005', rskpovth='TOTAL', hhcomp='TOTAL', tenure=['OWN', 'OWN_L', 'OWN_NL', 'RENT']),
            'heavy': lambda: euro('ilc_lvho07c', since='2005', unit='PC'), 'behind': lambda: euro('ilc_mdes06', geo=LIVING, since='2005', rskpovth='TOTAL', hhcomp='TOTAL'),
            'toincome': lambda: euro('tipsho60', geo=LIVING[:-1], since='2000', unit='PTIR_LT_AVG'), 'rent': lambda: euro('prc_hicp_minr', since='2000', unit='I25', coicop18='CP041')}
    with cf.ThreadPoolExecutor(5) as ex:
        for k, job in {k: ex.submit(f) for k, f in jobs.items()}.items():
            try:
                v = job.result()
                out[k] = v if k[0] in 'VR' else {'|'.join(c): x for c, x in v.items()}
            except Exception as e:
                FAILED.append(k)
                print(f'FAILED mortgages {k}: {type(e).__name__}: {str(e)[:110]}')
    return out


# Forecasts: every June and December since 2001 the euro area's central banks publish where they see each country going; the Bundesbank makes Germany's
FORECAST = {'YER': 'gdp', 'HIC': 'cpi', 'URX': 'jobless', 'STN': 'rate'}


def f_forecast():
    def ask(key, since=''):
        rows = csv.DictReader(io.StringIO(C.http_get(f'{ECB}MPD/{key}?format=csvdata{since}', headers=PLAIN, timeout=120).decode('utf-8-sig')))
        return [r for r in rows if r['OBS_VALUE'] and r['PD_ITEM'] in FORECAST and r['PD_ORIGIN'] == '0000']
    out = {'DE': {}, 'peers': {}, 'euro': {}}
    this = C.now_utc().year % 100

    def when(code):  # A: December, G: June, W: March, S: September, then the year
        y = int(code[1:])
        return f"{(1900 if y > this else 2000) + y}-{dict(A='12', G='06', W='03', S='09')[code[0]]}-01"

    def put(to, r):
        # F marks a forecast, A a figure already known when it was made
        to.setdefault(when(r['PD_SEAS_EX']), {}).setdefault(FORECAST[r['PD_ITEM']], {})[r['TIME_PERIOD']] = [float(r['OBS_VALUE']), r['OBS_STATUS']]
    with cf.ThreadPoolExecutor(3) as ex:
        a, b, c = [ex.submit(ask, *k) for k in (('A.DE....',), ('A.FR+IT+ES+NL+AT....', '&startPeriod=2020'), ('A.U2.YER+HIC+URX+STN.A+F+I..',))]
        for r in a.result():
            put(out['DE'], r)
        for r in b.result():
            put(out['peers'].setdefault(r['REF_AREA'], {}), r)
        for r in c.result():
            put(out['euro'], r)
    if len(out['DE']) < 40:
        raise ValueError(f"{len(out['DE'])} rounds for Germany, expected about 50")
    return out


if __name__ == '__main__':
    want = sys.argv[1].split(',') if len(sys.argv) > 1 else ['eu', 'buba', 'states', 'statebooks', 'statemoney', 'tables', 'public', 'trade', 'rates', 'stocks', 'banks', 'money', 'energy', 'oilgas', 'power', 'forecast', 'mortgages']
    for n in want:
        d = part(n, globals()['f_' + n])
        print(n, len(d or {}), 'parts')
    print('failed:', FAILED or 'none')
