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


def euro(ds, geo='DE', since='2000', **f):
    """{(codes of every dimension with more than one value): {date: value}} from one Eurostat table"""
    q = [('format', 'JSON'), ('lang', 'EN'), ('sinceTimePeriod', since)] + [('geo', g) for g in ([geo] if isinstance(geo, str) else geo)]
    q += [(k, v) for k, vs in f.items() for v in (vs if isinstance(vs, (list, tuple)) else [vs])]
    o = json.loads(C.http_get(EURO + ds + '?' + urllib.parse.urlencode(q), headers=PLAIN, timeout=90))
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


def f_buba():
    out = {}
    for sid, key in BUNDESBANK.items():
        rows = list(csv.reader(io.StringIO(C.http_get(f'{BUBA}{key}?format=csv&lang=en&startPeriod=2000-01-01', headers=PLAIN, timeout=90).decode('utf-8-sig'))))
        s = {}
        for r in rows:
            try:
                s[r[0] if len(r[0]) == 10 else dt.date.fromisoformat(r[0] + '-01').isoformat()] = float(r[1])
            except (ValueError, IndexError):
                continue
        if not s:
            raise ValueError(f'{sid}: nothing read')
        out[sid] = s
    return out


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


if __name__ == '__main__':
    want = sys.argv[1].split(',') if len(sys.argv) > 1 else ['eu', 'buba', 'states', 'statebooks', 'statemoney', 'tables', 'public']
    for n in want:
        d = part(n, globals()['f_' + n])
        print(n, len(d or {}), 'parts')
    print('failed:', FAILED or 'none')
