#!/usr/bin/env python3
"""India's Economic Survey: read tables of the Statistical Appendix into archive/in/survey.json.

The Survey is a PDF published once a year, and its site refuses automated downloads, so this is run by hand:
  for y in 2022-23 2023-24 2024-25 2025-26; do pdftotext -layout <appendix PDF> $DIR/${y}_Stat_Appendix.txt; done
  python3 tools/survey/read.py $DIR
A row is used only when it has exactly the columns its table should have. The newest edition wins; where an older one
prints a different figure for the same year, the difference is reported, so that a misread shows up beside true revisions.
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# id: (table, number of columns after the year, {position: name}); positions count from 0
YEARLY = {
    'income': ('1.1', 6, {4: 'percap_now', 5: 'percap_real'}),
    'growth': ('1.2', 6, {1: 'gni_real', 5: 'percap_real'}),
    'gva_real': ('1.3', 6, {0: 'farm', 1: 'industry', 2: 'trade', 3: 'finance', 4: 'public', 5: 'all'}),
    'gva_now': ('1.4', 6, {0: 'farm', 1: 'industry', 2: 'trade', 3: 'finance', 4: 'public', 5: 'all'}),
    'gdp_now': ('1.6', 9, {0: 'cons', 1: 'gov', 2: 'gfcf', 5: 'exp', 6: 'imp', 8: 'gdp'}),
    'gdp_real': ('1.7', 9, {8: 'gdp'}),
    'saving': ('1.9', 16, {0: 'house', 1: 'corp', 2: 'public', 3: 'total', 6: 'gfcf', 13: 'gcf'}),
    'eat': ('1.21', 9, {0: 'oil', 2: 'sugar', 5: 'cloth', 6: 'tea', 7: 'coffee', 8: 'power'}),
    'animal': ('1.23', 3, {0: 'milk', 1: 'eggs', 2: 'fish'}),
    'coal': ('1.24', 7, {4: 'coal', 5: 'lignite', 6: 'all'}),
    'plant': ('1.25A', 7, {0: 'hydro', 1: 'thermal', 2: 'renew', 3: 'nuclear', 4: 'utilities', 5: 'own', 6: 'all'}),
    'power': ('1.25B', 7, {0: 'hydro', 1: 'thermal', 2: 'renew', 3: 'nuclear', 4: 'utilities', 5: 'own', 6: 'all'}),
    'equity': ('3.8', 10, {1: 'public', 3: 'rights', 5: 'qip', 7: 'pref', 9: 'all', 0: 'n'}),
    'bonds': ('3.9', 6, {1: 'public', 3: 'private', 5: 'all'}),
    'reserves': ('5.1B', 8, {0: 'gold', 3: 'currency', 4: 'all'}),
    'reer': ('5.5', 4, {2: 'neer', 3: 'reer'}),
    'trade': ('6.1B', 5, {0: 'exp', 1: 'imp', 2: 'bal'}),
    'terms': ('6.6', 7, {0: 'exp_price', 1: 'imp_price', 2: 'exp_vol', 3: 'imp_vol', 5: 'terms'}),
}
MONTHLY = {
    'hfi1': ('9.1', 8, {0: 'power', 1: 'eway', 2: 'gst', 6: 'rail', 7: 'ports'}),
    'hfi2': ('9.2', 7, {0: 'aircargo', 3: 'core8', 4: 'tractors', 5: 'cars', 6: 'bikes'}),
    'hfi3': ('9.3', 9, {0: 'g10', 1: 'aaa10'}),
    'epfo': ('9.5', 4, {0: 'new', 1: 'left', 2: 'back', 3: 'net'}),
}
MON = {m: i for i, m in enumerate('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(), 1)}
TOKEN = re.compile(r'^\(?-?[\d,]*\.?\d+\)?[$*#@a-z]{0,2}$|^(na|n\.a\.|NA|N\.A\.|\.\.\.?|…|--?|–)$')
FLAG = re.compile(r'^\s*(\((?:[^()]{1,14})\)|[#*@$P](?=\s)|PE|RE|AE|\d(?:st|nd|rd) (?:RE|AE))')


def value(t):
    t = re.sub(r'[$*#@a-z]+$', '', t.strip('()').replace(',', ''))
    try:
        return float(t)
    except ValueError:
        return None


def pages(text):
    """{table: text of its pages}. A page belongs to the table named in its first lines."""
    out = {}
    for p in text.split('\f'):
        for m in re.finditer(r'(?:Table|TABLE)\s*:?\s*(\d{1,2}\.\d{1,2})\s?\(?([A-D]?)\b\)?\s*[.:]*\s*[A-Z]', '\n'.join(p.split('\n')[:9])):
            out.setdefault(m[1] + m[2], []).append(p)
            break
    return {k: '\n'.join(v) for k, v in out.items()}


def cells(rest, n):
    while True:  # marks such as (PE) or # stand between the year and the first figure
        m = FLAG.match(rest)
        if not m:
            break
        rest = rest[m.end():]
    t = [re.sub(r'\(P\)$', '', x) for x in rest.split()]
    return [value(x) for x in t] if len(t) == n and all(TOKEN.match(x) for x in t) else None


def yearly(text, n):
    good, bad = {}, []
    for line in text.split('\n'):
        m = re.match(r'^\s*((?:19|20)\d\d)-(\d\d)\b(.*)', line)
        if not m or not re.search(r'\d', m[3]) or '(Apr' in line or '(up' in line.lower() or m[3].startswith('#'):  # years not finished
            continue
        if (int(m[1]) + 1) % 100 != int(m[2]):
            bad.append(line.strip()[:110])
            continue
        c = cells(m[3], n)
        if c:
            good[f'{m[1]}-{m[2]}'] = c
        else:
            bad.append(re.sub(r'\s+', ' ', line.strip())[:110])
    return good, bad


def monthly(text, n):
    good, bad = {}, []
    for line in text.split('\n'):
        m = re.match(r'^\s*([A-Z][a-z]{2})[a-z]*-(\d\d)\b(.*)', line)
        if not m or m[1] not in MON:
            continue
        c = cells(m[3], n)
        if c:
            good[f'20{m[2]}-{MON[m[1]]:02d}'] = c
        else:
            bad.append(re.sub(r'\s+', ' ', line.strip())[:110])
    return good, bad


def literacy(text):
    out = {}
    for line in text.split('\n'):
        m = re.match(r'^\s*([A-Z][A-Za-z&. ]+?)\s{2,}((?:(?:\d+\.\d+|na|\d+|a)\s*){7})$', line)
        if m:
            out[m[1].strip()] = [value(x) for x in m[2].split()]
    return out


# Tables with the years across the top: id: (words on its pages, {column: (row starts with, section it stands in)})
ACROSS = {
    'general': (r'Table 2\.7: Receipts and Disb', {
        'rev': (r'A\. Revenue Receipts', 'General Government'), 'tax': (r'1\. ?Tax Receipts', 'General Government'), 'spend': (r'II\. ?Total Disbursements', 'General Government'),
        'run': (r'a\) ?Revenue', 'General Government'), 'build': (r'b\) ?Capital', 'General Government'), 'lend': (r'c\) ?Loans and adv', 'General Government'), 'gap': (r'IV\. ?Gross Fiscal', 'General Government'),
        'srev': (r'A\. Revenue Receipts', 'State Governments'), 'sspend': (r'II\. ?Total Disbursements', 'State Governments'), 'sbuild': (r'b\) ?Capital', 'State Governments')}),
    'owed': (r"7\.2 ?\(B\)\. India's External", {
        'multi': (r'I\. +Multilateral', None), 'bi': (r'II\. +Bilateral', None), 'imf': (r'III\. +IMF', None), 'credit': (r'IV\. +Trade Credit', None), 'firms': (r'V\. +Commercial', None),
        'nri': (r'VI\. +NRI', None), 'rupee': (r'VII\. +Rupee', None), 'long': (r'VIII\. +Total Long', None), 'short': (r'IX\. +Short-Term', None), 'all': (r'X\. +Grand Total', None)}),
    'money': (r"7\.4 ?:? ?India's External Debt: Curr", {'usd': (r'US Dollar', None), 'inr': (r'Indian Rupee', None), 'jpy': (r'Japanese Yen', None), 'sdr': (r'SDR', None), 'eur': (r'Euro', None), 'gbp': (r'Pound', None), 'other': (r'Others', None)}),
}


def across(text, head, rows):
    """{column: {year: figure}}. Years as printed on top (2017-18, or 2014 for the end of March); a last column without a year of
    its own on that line is the end of September of the newest year."""
    out = {}
    for page in text.split('\f'):
        page = re.sub('[\u2018\u2019]', "'", page)
        if not re.search(head, '\n'.join(page.split('\n')[:9])):
            continue
        years, part = [], None
        for line in page.split('\n'):
            y = re.findall(r'(?<![\d,.])(20[012]\d(?:-\d\d)?)(?![\d,.])', line)
            if len(y) >= 6:
                years = y
                continue
            t = line.strip()
            if t in ('State Governments', 'General Government'):
                part = t
            for col, (start, sec) in rows.items():
                if col in out or (sec and sec != part) or not re.match(start, t):
                    continue
                v = []
                for x in reversed(t.split()):
                    if not re.match(r'^-?[\d,]+(\.\d+)?$', x):
                        break
                    v.append(value(x))
                v = v[::-1]
                if len(v) == len(years) + 1 and '-' not in years[0]:
                    ks = years + [years[-1] + '-09']
                elif len(v) == len(years):
                    ks = years if years[-1] != years[-2] else years[:-1] + [years[-1] + '-09']
                else:
                    print('   not read:', head[:12], col, len(v), 'figures for', len(years), 'years')
                    continue
                out[col] = dict(zip(ks, v))
    return out


def by_state(text):
    """table 3.3: deposits and bank credit by state at the end of March, in crore"""
    out, years = {}, []
    for page in text.split('\f'):
        if 'State-wise Deposit and Bank Credit' not in '\n'.join(page.split('\n')[:9]):
            continue
        for line in page.split('\n'):
            y = re.findall(r'\b20[12]\d\b', line)
            if len(y) >= 8 and y[:len(y) // 2] == y[len(y) // 2:]:
                years = y[:len(y) // 2]
                continue
            m = re.match(r'^\s*([A-Z][A-Za-z& ]+?)\s{2,}([\d][\d,\s]*)$', line)
            if m and years:
                v = [value(x) for x in m[2].split()]
                if len(v) == 2 * len(years):
                    out[m[1].replace('&', 'and')] = [dict(zip(years, v)), dict(zip(years, v[len(years):]))]
                else:
                    print('   not read: 3.3', m[1], len(v))
    return out


def main(d):
    eds = sorted(os.path.basename(p)[:7] for p in glob.glob(os.path.join(d, '*_Stat_Appendix.txt')))
    T = {e: pages(open(os.path.join(d, f'{e}_Stat_Appendix.txt')).read()) for e in eds}
    out = {'editions': eds, 'yearly': {}, 'monthly': {}}
    for kind, spec, read in (('yearly', YEARLY, yearly), ('monthly', MONTHLY, monthly)):
        for name, (tab, n, cols) in spec.items():
            got, src, bads = {}, {}, []
            for e in reversed(eds):  # newest first
                text = T[e].get(tab, '')
                if name == 'reer':  # the older half of the table is on other bases and cannot be joined to it
                    text = text.split('Base Year: 2015-16', 1)[-1]
                g, bad = read(text, n)
                if e == eds[-1]:
                    bads = bad
                for k, c in g.items():
                    for i, col in cols.items():
                        old = got.setdefault(col, {}).get(k)
                        if c[i] is None:
                            continue
                        if old is None:
                            got[col][k], src[col, k] = c[i], e
                        elif abs(old - c[i]) > .02 * max(abs(old), 1):
                            print(f'  differs  {name}.{col} {k}: {old} in {src[col, k]}, {c[i]} in {e}')
            ks = sorted({k for o in got.values() for k in o})
            print(f'{name:9} {tab:6} {len(ks):3} {ks[0] if ks else "-"} to {ks[-1] if ks else "-"}', '| not read:' if bads else '', bads[:6])
            out[kind][name] = {c: dict(sorted(o.items())) for c, o in got.items()}
    raw = {e: open(os.path.join(d, f'{e}_Stat_Appendix.txt')).read() for e in eds}
    out['across'], out['banked'] = {}, {}
    for name, (head, rows) in ACROSS.items():
        got = {}
        for e in reversed(eds):
            for col, o in across(raw[e], head, rows).items():
                for k, v in o.items():
                    if k.endswith('-09') and e != eds[-1]:
                        continue  # only the newest half-year reading
                    old = got.setdefault(col, {}).setdefault(k, v)
                    if abs(old - v) > max(.02 * abs(old), .35) and k < '2021':
                        print(f'  differs  {name}.{col} {k}: {old} now, {v} in {e}')
        print(name, {c: (len(o), min(o), max(o)) for c, o in got.items()}, '| missing', sorted(set(rows) - set(got)))
        out['across'][name] = {c: dict(sorted(o.items())) for c, o in got.items()}
    for e in reversed(eds):
        for n, pair in by_state(raw[e]).items():
            o = out['banked'].setdefault(n, [{}, {}])
            for i in (0, 1):
                for k, v in pair[i].items():
                    o[i].setdefault(k, v)
    out['banked'] = {n: [dict(sorted(x.items())) for x in o] for n, o in out['banked'].items()}
    print('banked', len(out['banked']), {n: (min(o[0]), max(o[0]), len(o[0])) for n, o in out['banked'].items() if n in ('ALL INDIA', 'Telangana', 'Ladakh')})
    out['literacy'] = literacy(T[eds[-1]].get('8.5', ''))
    print('literacy', len(out['literacy']))
    json.dump(out, open(os.path.join(ROOT, 'archive', 'in', 'survey.json'), 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1])
