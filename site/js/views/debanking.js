// Germany, Banking: lending, deposits, what banks charge and pay, bad loans, profit and household wealth. Data: scripts/de.py (f_banks) and
// de_site.py, from the European Central Bank, the Bundesbank and Eurostat. Money arrives in millions of euros and is shown in billions or trillions.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load, S, T, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, table, panel, panels, seg, control } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { tileRow } from './ukeconomy.js';
import { sg } from './regions.js';
import { mortgagePage } from './demortgages.js';

const BB = 'Bundesbank', EZB = 'European Central Bank', ES = 'Eurostat', Y = 365 * 864e5;
const neg = (v) => (v < 0 ? '−' : ''), pct = (d) => (v) => `${neg(+v.toFixed(d))}${Math.abs(v).toFixed(d)}%`, P0 = pct(0), P1 = pct(1), P2 = pct(2);
const euro = (d) => (v) => (Math.abs(v) >= 1000 ? `${neg(v)}€${(Math.abs(v) / 1000).toFixed(2)}T` : `${neg(+v.toFixed(d))}€${Math.abs(v).toFixed(d)}B`), bn = euro(0), bn1 = euro(1), tn = (d) => (v) => `${neg(v)}€${Math.abs(v).toFixed(d)}T`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3), minus = (a, b) => combine(a, [b], (x, y) => x - y, 3), flip = (p) => p.map(([t, v]) => [t, -v]);
const months = (p) => { const by = new Map(); for (const [t, v] of p) { const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); (by.get(k) || by.set(k, []).get(k)).push(v); } return [...by].map(([t, v]) => [t, v.reduce((a, b) => a + b, 0) / v.length]); };

export const SUBS = [['lending', 'Lending'], ['deposits', 'Deposits'], ['rates', 'What banks charge and pay'], ['mortgages', 'Mortgages'], ['quality', 'Bad loans'], ['profit', 'Profit'], ['households', 'Household wealth']];
const INTRO = {
  lending: 'What people and companies in Germany owe to banks, which industries borrow, which banks lend for homes, and how strict banks say they are.',
  deposits: 'Where households and companies keep their money, how long it is tied up, and how it is growing.',
  rates: 'What German banks charge borrowers and pay savers, and how much of each change in the European Central Bank\'s rate reaches them.',
  mortgages: 'How many home loans are agreed, how long the rate is fixed and what it costs, how buying compares with renting, and who owns a home.',
  quality: 'Loans that are unlikely to be repaid in full, companies going bankrupt, and what banks set aside.',
  profit: 'What banks in Germany earn from interest and fees, what they spend, and how savings banks, cooperative banks and the big banks compare.',
  households: 'What households in Germany own and owe, and how that wealth is spread between them.',
};
const BRANCH = [['HOUSING', 'Housing companies'], ['PROPERTY', 'Other property companies'], ['FIN', 'Finance and insurance, banks left out'], ['TECH', 'IT, research and other business services'], ['POWER', 'Energy, water and mining'], ['TRADE', 'Shops, wholesale and car repair'], ['MANUF', 'Manufacturing'],
  ['HEALTH', 'Health and social work'], ['BUILD', 'Construction'], ['HOLDING', 'Holding companies'], ['FARM', 'Farming, forestry and fishing'], ['TRANS', 'Transport, storage and communication'], ['OTHER', 'Other services'], ['HOTEL', 'Hotels and restaurants'], ['RENTAL', 'Hiring out machines and vehicles']];
const KIND = [['SAVINGS', 'Savings banks (Sparkassen)', 'Savings banks'], ['COOP', 'Cooperative banks', 'Cooperative banks'], ['BIG', 'Big banks', 'Big banks'], ['REGIONAL', 'Regional and other commercial banks', 'Regional and other commercial banks'], ['LANDES', 'Landesbanken, the regional state-owned banks', 'Landesbanken'], ['MORTGAGE', 'Mortgage banks', 'Mortgage banks']];

// [tiles, groups of [title, about, charts, extra nodes], note]
const PAGES = {
  mortgages: mortgagePage,
  lending(s) {
    const B = (k) => s(k, 1e-3), homes = B('HOMES'), people = B('PEOPLE'), firms = B('FIRMS'), all = s('IALL'), t1 = last(all)[0], ten = at(all, t1 - 10 * Y)[0], q = fmt.quarter;
    const rows = BRANCH.map(([k, n]) => { const p = s('I' + k), a = last(p)[1], y = last(s('G1' + k))[1], d = last(s('G10' + k))[1]; return { n, v: a, sh: (a / last(all)[1]) * 100, y, d }; }).sort((a, b) => b.v - a.v);
    const hall = s('IHLOANS'), lenders = [...KIND.map(([k, n]) => [k, n]), ['BAUSPAR', 'Building societies (Bausparkassen)']].map(([k, n]) => { const p = s('H_' + k), a = last(p)[1], b = at(p, ten)[1]; return { n, v: a, sh: (a / last(hall)[1]) * 100, was: (b / at(hall, ten)[1]) * 100 }; }).sort((a, b) => b.v - a.v);
    return {
      tiles: [[homes, 'Home loans owed by households', bn, 'end of month'], [firms, 'Loans owed by companies outside finance', bn, 'end of month'], [months(s('VHOMES', 1e-3)), 'New home loans agreed in the month', bn1, 'month']],
      groups: [
        ['What people owe', 'Loans from banks in Germany to people who live there, with small charities counted in.', [
          chart('Loans to households', `${EZB}, end of month`, 'm', bn, [line('Home loans', homes), line('Consumer credit and other loans', minus(people, homes), C.accent)], { zero: true }),
          chart('Growth in lending over a year', EZB, 'm', P1, [line('Home loans', s('GHOMES')), line('Consumer credit', s('GCONS'), C.accent), line('Companies outside finance', s('GFIRMS'), C.s3)], { zero: true }),
          chart('New home loans agreed each month', `${EZB}; new agreements, some of them old loans on new terms`, 'm', bn, [line('All new agreements', s('VHOMES', 1e-3), C.ref), line('Without old loans on new terms', s('VHOMESPURE', 1e-3), C.accent)], { zero: true, tipFmt: bn1 }),
          chart('Instalment loans and overdrawn accounts', `${BB}, end of quarter, employees and other individuals`, 'q', bn, [line('Instalment loans', s('IINSTAL')), line('Overdrawn wage and pension accounts', s('IGIRO'), C.accent)], { zero: true, tipFmt: bn1 }),
        ]],
        ['How strict banks are, and who is asking', 'Each quarter the Bundesbank asks banks whether they made loans harder or easier to get, and whether demand rose or fell. Above zero, more banks tightened, or more saw demand rise. The date is the survey\'s; answers cover the three months before it.', [
          chart('Banks making loans harder to get, less those making it easier', `${EZB}, bank lending survey, % of banks`, 'q', P0, [line('Companies', s('STDFIRMS'), C.accent), line('Home loans', s('STDHOMES')), line('Consumer credit', s('STDCONS'), C.s3)], { zero: true }),
          chart('Banks seeing demand rise, less those seeing it fall', `${EZB}, bank lending survey, % of banks`, 'q', P0, [line('Companies', s('DEMFIRMS'), C.accent), line('Home loans', s('DEMHOMES')), line('Consumer credit', s('DEMCONS'), C.s3)], { zero: true }),
        ]],
        ['Which industries borrow', `Bank loans to companies and self-employed people in ${q(t1)}, largest first. They came to ${bn(last(all)[1])}, of which ${bn(last(s('ISELF'))[1])} was owed by the self-employed. Growth is what was borrowed less what was repaid, chained quarter by quarter, which this site calculates.`, [], [
          table([{ label: 'Industry', get: (r) => r.n }, { label: 'Owed', num: true, get: (r) => bn1(r.v) }, { label: 'Share of the total', num: true, get: (r) => P1(r.sh) }, { label: 'Growth over a year', num: true, get: (r) => sg(r.y, 1) }, { label: `Growth since ${q(ten)}`, num: true, get: (r) => sg(r.d, 0) }], rows),
        ]],
        ['Which banks lend for homes', `Home loans to people and companies in ${q(t1)}: ${bn(last(hall)[1])}. Development banks, such as KfW, make up most of what is not listed.`, [], [
          table([{ label: 'Kind of bank', get: (r) => r.n }, { label: 'Home loans', num: true, get: (r) => bn1(r.v) }, { label: 'Share of the total', num: true, get: (r) => P1(r.sh) }, { label: `Share in ${q(ten)}`, num: true, get: (r) => P1(r.was) }], lenders),
        ]],
      ],
      note: 'Growth rates are the European Central Bank\'s own. They leave out the effect of loans being sold or written off, so they can differ from the change in the amounts shown. The growth of each industry\'s loans is built from the changes the Bundesbank reports, not from the amounts, because the amounts jump when borrowers are moved from one industry to another, as many were at the end of 2025. The tables count loans to the self-employed as business loans, while the charts count them with households, so the two do not add up to the same totals. A bank that changes its legal form, or merges, can move from one kind to another. The US page also shows credit scores, card terms and lending by state. No official German source publishes those: credit scores belong to private agencies.',
    };
  },
  deposits(s) {
    const B = (k) => s(k, 1e-3), hh = B('HHDEP'), sight = B('HHSIGHT'), time = B('HHTIME'), save = B('HHSAVE'), co = B('CODEP');
    return {
      tiles: [[hh, 'Household deposits', bn, 'end of month'], [share(sight, hh), 'Share that can be taken out at any time', P1, 'end of month'], [co, 'Company deposits', bn, 'end of month']],
      groups: [
        ['Where households keep their money', 'Deposits at banks in Germany. Savings accounts are the traditional kind, where the bank must be told ahead of a larger withdrawal, usually three months.', [
          chart('Household deposits by type', `${EZB}, end of month`, 'm', bn, [line('Available at any time', sight), line('Savings accounts', save, C.accent), line('Fixed term', time, C.s3)], { zero: true }),
          chart('Household deposits by type, % of the total', `${EZB}, calculated`, 'm', P0, [line('Available at any time', share(sight, hh)), line('Savings accounts', share(save, hh), C.accent), line('Fixed term', share(time, hh), C.s3)], { zero: true, tipFmt: P1 }),
          chart('Household deposits, growth over a year', EZB, 'm', P1, [line('Household deposits', s('GHHDEP'))], { zero: true }),
          chart('What banks lend to households for every €100 they deposit', `${EZB}, calculated`, 'm', (v) => `€${v.toFixed(0)}`, [line('Loans to households per €100 of deposits', share(B('PEOPLE'), hh), C.accent)]),
        ]],
        ['Companies', 'Companies outside finance.', [
          chart('Company deposits by type', `${EZB}, end of month`, 'm', bn, [line('Available at any time', B('COSIGHT')), line('Fixed term', B('COTIME'), C.s3)], { zero: true }),
          chart('Company deposits, growth over a year', EZB, 'm', P1, [line('Company deposits', s('GCODEP'), C.accent)], { zero: true }),
        ]],
      ],
      note: 'Deposits belong to households and companies anywhere in the euro area, because the split by type is only published that way; almost all of the money is held by people in Germany. Banknotes at home are not counted. The US page also shows deposits above the insurance limit and deposits bought through brokers, which are not published for Germany.',
    };
  },
  rates(s, dep) {
    const homes = s('RHOMES'), sight = s('RSIGHT'), pts = (v) => `${v.toFixed(1)} pts`, pts2 = (v) => `${v.toFixed(2)} pts`;
    // measured from the month before the European Central Bank began raising its rate to the first full month at the peak
    const A = ['2022-06-01', '2023-10-01'], end = last(homes)[0], on = (p, t) => at(p, typeof t === 'string' ? T(t) : t)[1], up = (p) => on(p, A[1]) - on(p, A[0]), since = (p) => on(p, end) - on(p, A[1]), m = (d) => fmt.month(T(d));
    const rows = [['ECB deposit rate', dep], ['New home loans', s('RHOMESNEW')], ['All home loans', homes], ['New consumer loans', s('RCONS')], ['Overdrafts', s('ROVER')], ['New company loans', s('RFIRMSNEW')], ['All company loans', s('RFIRMS')], ['Household money available at any time', sight], ['Savings accounts', s('RSAVE')], ['New fixed-term deposits, households', s('RTIMENEW')], ['Company money available at any time', s('RCSIGHT')]];
    return {
      tiles: [[homes, 'Average rate on all home loans', P2, 'month'], [s('RHOMESNEW'), 'Average rate on new home loans', P2, 'month'], [sight, 'Household money available at any time', P2, 'month']],
      groups: [
        ['What borrowers pay', 'Averages of what banks really charged, weighted by the size of each loan.', [
          chart('Home loans: all outstanding and newly agreed', EZB, 'm', P1, [line('New home loans', s('RHOMESNEW'), C.accent), line('All home loans', homes), line('ECB deposit rate', dep, C.ref, { dash: true })], { tipFmt: P2, zero: true }),
          chart('Consumer loans, overdrafts and cards', EZB, 'm', P0, [line('Card balances that charge interest', s('RCARD'), C.accent), line('Overdrafts', s('ROVER'), C.s3), line('New consumer loans', s('RCONS'))], { tipFmt: P2, zero: true }),
          chart('Company loans: all outstanding and newly agreed', EZB, 'm', P1, [line('New loans', s('RFIRMSNEW'), C.accent), line('All loans', s('RFIRMS')), line('ECB deposit rate', dep, C.ref, { dash: true })], { tipFmt: P2, zero: true }),
        ]],
        ['What savers get', 'Money that can be taken out at any time earns much less than money that is tied up.', [
          chart('Household savings rates', EZB, 'm', P1, [line('New fixed-term deposits', s('RTIMENEW'), C.accent), line('Savings accounts', s('RSAVE'), C.s3), line('Available at any time', sight), line('ECB deposit rate', dep, C.ref, { dash: true })], { tipFmt: P2, zero: true }),
          chart('What savers give up: ECB deposit rate minus money available at any time', `${EZB}, calculated`, 'm', pts, [line('ECB deposit rate minus household rate', minus(dep, sight), C.accent)], { zero: true, tipFmt: pts2 }),
          chart('All home loans minus all fixed-term deposits', `${EZB}, calculated`, 'm', pts, [line('Average home loan minus average fixed-term deposit', minus(homes, s('RTIME')))], { zero: true, tipFmt: pts2 }),
          chart('Company deposits', EZB, 'm', P1, [line('New fixed-term deposits', s('RCTIME'), C.accent), line('Available at any time', s('RCSIGHT'))], { tipFmt: P2, zero: true }),
        ]],
        ['How much of each change got through', `The monthly average of the ECB\'s deposit rate went up ${up(dep).toFixed(2)} points between ${m(A[0])} and ${m(A[1])}, and has moved ${sg(since(dep), 2, ' points')} since. The share is each rate\'s change divided by the change in the ECB\'s rate, which this site calculates.`, [], [
          table([{ label: 'Rate', get: (r) => r[0] }, { label: `Change, ${m(A[0])} to ${m(A[1])}`, num: true, get: (r) => sg(up(r[1]), 2, ' pts') }, { label: 'Share of the rise', num: true, get: (r) => (r[1] === dep ? '' : P0((up(r[1]) / up(dep)) * 100)) }, { label: `Change since, to ${fmt.month(end)}`, num: true, get: (r) => sg(since(r[1]), 2, ' pts') }, { label: 'Now', num: true, get: (r) => P2(on(r[1], end)) }], rows),
        ]],
      ],
      note: 'Most German home loans keep the same rate for five years or more, so the average on all of them moves slowly, and new home loans follow long-term bond yields more than the ECB\'s rate. In 2022 those yields rose before the ECB did, so part of the rise in new home loans came before the first month measured here. Overdraft and card rates start in 2010. The ECB\'s deposit rate is what banks earn on money they leave at the central bank, which makes it a fair measure of what they could pay savers.',
    };
  },
  quality(s) {
    const bad = flip(s('YBADDEBT', 1e-3)), base = (k) => s('BUST' + k);
    return {
      tiles: [[s('NPL'), 'Loans unlikely to be repaid in full, % of all loans', P2, 'end of quarter'], [s('NPLFIRMS'), 'Loans to companies outside finance', P2, 'end of quarter'], [s('NPLPEOPLE'), 'Loans to households', P2, 'end of quarter']],
      groups: [
        ['Loans in trouble', 'A loan counts here once payments are more than 90 days late, or when the bank no longer expects to get all its money back.', [
          chart('Troubled loans, % of loans', `${EZB}, German banking groups, end of quarter`, 'q', P1, [line('Companies outside finance', s('NPLFIRMS'), C.accent), line('All loans', s('NPL')), line('Households', s('NPLPEOPLE'), C.s3)], { zero: true, span: true, tall: true, tipFmt: P2 }),
          chart('Losses on loans and securities each year', `${BB}, less amounts recovered`, 'y', bn, [line('Losses', bad, C.accent, { type: 'bar' })], { full: true, zero: true, tipFmt: bn1 }),
          chart('Those losses, % of banks\' operating income', `${BB}, calculated`, 'y', P0, [line('Losses ÷ operating income', share(bad, s('YOPINC', 1e-3)), C.accent)], { full: true, zero: true, tipFmt: P1 }),
        ]],
        ['Companies going bankrupt', 'More bankruptcies usually mean more loans that are not repaid.', [
          chart('Bankruptcies, 2021 = 100', `${ES}, seasonally adjusted`, 'q', (v) => v.toFixed(0), [line('All companies', base('ALL'), C.s1), line('Industry', base('IND'), C.s3), line('Construction', base('BUILD'), C.accent)], { tipFmt: (v) => v.toFixed(1) }),
          chart('Bankruptcies in shops and restaurants, 2021 = 100', `${ES}, seasonally adjusted`, 'q', (v) => v.toFixed(0), [line('Shops, wholesale and car repair', base('TRADE')), line('Hotels and restaurants', base('HOTEL'), C.accent)], { tipFmt: (v) => v.toFixed(1) }),
        ]],
        ['The cushion against losses', 'The highest-quality capital a bank holds, mostly shareholders\' money, measured against its loans and other assets after weighing them by risk.', [
          chart('Core capital, % of risk-weighted assets', `${EZB}, German banking groups, end of quarter`, 'q', P1, [line('Common equity Tier 1 ratio', s('CET1'))], { full: true, tipFmt: P2 }),
        ]],
      ],
      note: 'The share of troubled loans covers banks that send the ECB full reports, and includes their branches and subsidiaries in other countries. Yearly losses also count bonds and shares held as a reserve, so a year of falling bond prices, such as 2022, raises them without any borrower failing. During the pandemic companies did not have to file for bankruptcy for part of 2020 and 2021, which is why 2021 was low and later years look high beside it. The US page also shows late payments by type of loan, which are not published for Germany.',
    };
  },
  profit(s) {
    const B = (k) => s(k, 1e-3), inc = B('YOPINC'), cost = B('YCOSTS'), yr = { full: true, zero: true }, K = (k, g) => s(`Y${k}_${g}`), y1 = new Date(last(inc)[0]).getUTCFullYear(), v1 = (p) => last(p)[1];
    const rows = KIND.map(([g, n]) => ({ n, c: v1(K('COUNT', g)), c0: K('COUNT', g)[0][1], a: v1(K('ASSETS', g)) / 1000, p: v1(K('PRETAX', g)) / 1000, r: v1(K('ROE', g)), k: (v1(K('COSTS', g)) / v1(K('OPINC', g))) * 100 })).sort((a, b) => b.a - a.a), y0 = new Date(s('YCOUNT')[0][0]).getUTCFullYear();
    return {
      tiles: [[B('YPRETAX'), 'Profit before tax', bn1, 'the year'], [share(cost, inc), 'Costs, % of operating income', P1, 'the year'], [s('YROE'), 'Profit before tax, % of capital', P1, 'the year']],
      groups: [
        ['What banks make', 'All banks in Germany together, from the yearly accounts each one files.', [
          chart('Profit before tax', `${BB}, yearly`, 'y', bn, [line('Profit before tax', B('YPRETAX'), C.s1, { type: 'bar' })], { ...yr, tipFmt: bn1 }),
          chart('Profit, % of capital', `${BB}, yearly`, 'y', P0, [line('Before tax', s('YROE')), line('After tax', s('YROENET'), C.accent)], { ...yr, tipFmt: P1 }),
          chart('Income, costs and losses', `${BB}, yearly`, 'y', bn, [line('Operating income', inc), line('Costs', cost, C.accent), line('Losses on loans and securities', flip(B('YBADDEBT')), C.s3)], { ...yr, tipFmt: bn1 }),
          chart('Costs, % of operating income', `${BB}, yearly, calculated`, 'y', P0, [line('Costs ÷ operating income', share(cost, inc), C.accent)], { full: true, tipFmt: P1 }),
        ]],
        ['Where the money comes from', 'Net interest is what banks earn on loans and bonds, with dividends counted in, less what they pay on deposits and borrowing.', [
          chart('Interest, fees and trading', `${BB}, yearly`, 'y', bn, [line('Net interest', B('YNII')), line('Net fees', B('YFEES'), C.s3), line('Trading', B('YTRADING'), C.accent)], { ...yr, tipFmt: bn1 }),
          chart('Net interest, % of all assets', `${BB}, yearly`, 'y', P1, [line('Net interest margin', s('YNIM'))], { full: true, tipFmt: P2 }),
          chart('Interest received and paid', `${BB}, yearly`, 'y', bn, [line('Received, with dividends', B('YINTIN')), line('Paid', B('YINTOUT'), C.accent)], { ...yr, tipFmt: bn1 }),
          chart('Staff and other costs', `${BB}, yearly`, 'y', bn, [line('Staff', B('YSTAFF'), C.s1, { type: 'bar', stack: true }), line('Other costs', minus(cost, B('YSTAFF')), C.s3, { type: 'bar', stack: true })], { ...yr, tipFmt: bn1 }),
        ]],
        ['Kinds of bank compared', `Savings banks belong to their town or district, and cooperative banks to their members. The table shows ${y1}, largest first.`, [
          chart('Profit before tax, % of capital', `${BB}, yearly`, 'y', P0, [line('Savings banks', K('ROE', 'SAVINGS'), C.accent), line('Cooperative banks', K('ROE', 'COOP'), C.s3), line('Big banks', K('ROE', 'BIG'))], { ...yr, tipFmt: P1 }),
          chart('Number of banks', `${BB}, yearly`, 'y', (v) => v.toFixed(0), [line('All banks', s('YCOUNT')), line('Cooperative banks', K('COUNT', 'COOP'), C.s3), line('Savings banks', K('COUNT', 'SAVINGS'), C.accent)], yr),
        ], [
          table([{ label: 'Kind of bank', get: (r) => r.n }, { label: 'Banks', num: true, get: (r) => fmt.num(r.c) }, { label: `Banks in ${y0}`, num: true, get: (r) => fmt.num(r.c0) }, { label: 'Assets', num: true, get: (r) => bn(r.a) }, { label: 'Profit before tax', num: true, get: (r) => bn1(r.p) }, { label: '% of capital', num: true, get: (r) => P1(r.r) }, { label: 'Costs, % of income', num: true, get: (r) => P1(r.k) }], rows),
        ]],
      ],
      note: 'These come from each bank\'s own accounts under German rules, so subsidiaries abroad and the group profits that Deutsche Bank and others report to shareholders are not in them. Profit is after some one-off gains and losses that are not shown. The figures come out once a year, in the autumn. The kinds in the table leave out building societies and development banks, so they do not add up to all banks. The US page also shows results by quarter and investment banking fees, which are not published for Germany.',
    };
  },
};

function wealth(root, params, setParam, D) {
  const s = (id, k = 1e-6) => S(D, id, k), G = (id, g) => s(`W${id}${g}`), net = s('WNET'), q = fmt.quarter;
  const add = (...p) => p.slice(1).reduce((a, b) => combine(a, [b], (x, y) => x + y, 3), p[0]);
  const KINDS = [['HOMES', 'Homes and land', C.s1], ['OWN', 'Own businesses', C.s2], ['DEP', 'Deposits', C.s3], ['SHARES', 'Listed shares, funds and bonds', C.accent], ['LIFE', 'Life insurance and private pensions', C.s4]];
  const own = (g) => ({ HOMES: G('HOMES', g), OWN: add(G('OWN', g), G('BIZ', g)), DEP: G('DEP', g), SHARES: add(G('SHARES', g), G('FUNDS', g), G('BONDS', g)), LIFE: G('LIFE', g) });
  const debt = (g) => flip(add(G('MORT', g), G('LOANS', g))), A = own(''), total = add(...Object.values(A)), debts = debt(''), income = rolling(s('WINCOME'), 4), mult = combine(net, [income], (a, b) => a / b, 3), debtInc = share(debts, income);
  const top = s('WTOP10', 1), low = s('WLOW50', 1), n = (k) => last(s(k, 1))[1], first = (p) => p[0][1], t1 = last(net)[0], t0 = net[0][0], money = (v) => `€${(Math.round(v / 1000) * 1000).toLocaleString('en-US')}`;
  root.append(tileRow([[net, 'Household net worth', tn(1), 'end of quarter'], [s('WMEDIAN', 1), 'Net worth of the household in the middle', money, 'end of quarter'], [top, 'Share held by the richest tenth', P1, 'end of quarter'],
    [low, 'Share held by the poorer half', P1, 'end of quarter'], [mult, 'Net worth as a multiple of a year\'s disposable income (calculated)', (v) => `${v.toFixed(2)}×`, 'end of quarter'], [debtInc, 'Loans, % of a year\'s disposable income (calculated)', P1, 'end of quarter']]));
  const sh = (k, p = A, t = total) => last(share(p[k], t))[1], T10 = own('T10'), B50 = own('B50'), tT = add(...Object.values(T10)), tB = add(...Object.values(B50));
  root.append(...section('What the numbers say', 'Written from the latest data each time the page updates.', h('ul', { class: 'insights' }, ...[
    `Households in Germany owned ${tn(1)(last(s('WASSETS'))[1])} in ${q(t1)} and owed ${tn(1)(last(debts)[1])}, which leaves ${tn(1)(last(net)[1])}. In ${q(t0)} it was ${tn(1)(net[0][1])}, not adjusted for inflation.`,
    `The average household had ${money(n('WMEAN'))}, but the one in the middle had ${money(n('WMEDIAN'))}: a few very large fortunes pull the average up.`,
    `The richest tenth held ${P1(last(top)[1])} of all net worth, against ${P1(first(top))} in ${q(t0)}. The poorer half held ${P1(last(low)[1])}, against ${P1(first(low))}.`,
    `Homes and land made up ${P0(sh('HOMES'))} of what households own. For the poorer half, deposits were ${P0(sh('DEP', B50, tB))} of it; for the richest tenth, ${P0(sh('DEP', T10, tT))}.`,
  ].map((t) => h('li', {}, t)))));
  let who = ['T10', 'B50'].includes(params.get('g')) ? params.get('g') : '';
  const mix = panel('What households own, by kind, % of the total', `${EZB}, last quarter of each year and the latest, calculated`);
  mix.head.after(legend(KINDS.map(([, name, color]) => ({ name, color, box: true })))); mix.body.classList.add('tall');
  const draw = () => {
    const p = own(who), t = add(...Object.values(p)), ts = t.map((x) => x[0]).filter((x, i, a) => new Date(x).getUTCMonth() === 9 || i === a.length - 1), lab = (x) => (new Date(x).getUTCMonth() === 9 ? String(new Date(x).getUTCFullYear()) : q(x));
    barChart(mix.body, { cats: ts.map(lab), stacked: true, label: 'What German households own, by kind', yFmt: P0, series: KINDS.map(([k, name, color]) => { const m = new Map(share(p[k], t)); return { name, color, values: Object.fromEntries(ts.map((x) => [lab(x), m.get(x) * 0.99999])) }; }) }); // 0.99999: rounding must not push the stack past 100%
  };
  root.append(controls(control('Whose', seg([['', 'All households'], ['T10', 'Richest tenth'], ['B50', 'Poorer half']], who, (v) => { who = v; setParam('g', v || null); draw(); }, 'Whose'))), panels(1, mix.node)); draw();
  const o = { full: true }, groups = [
    ['Wealth and debt', 'Each quarter since 2011.', [
      chart('Net worth', `${EZB}, end of quarter`, 'q', tn(0), [line('Net worth', net)], { ...o, zero: true, tipFmt: tn(2) }),
      chart('What households own', `${EZB}, end of quarter`, 'q', tn(0), KINDS.map(([k, name, c]) => line(name, A[k], c)), { ...o, zero: true, tipFmt: tn(2) }),
      chart('What households owe', `${EZB}, end of quarter`, 'q', tn(1), [line('Home loans', flip(s('WMORT'))), line('Other loans', flip(s('WLOANS')), C.accent)], { ...o, zero: true, tipFmt: tn(2) }),
      chart('Loans, % of a year\'s disposable income', `${EZB} and ${ES}, calculated`, 'q', P0, [line('Loans ÷ disposable income', debtInc, C.accent)], { ...o, tipFmt: P1 }),
    ]],
    ['Who holds it', 'Households lined up by net worth. The richest tenth and the poorer half are not the same people from one quarter to the next.', [
      chart('Share of all net worth', EZB, 'q', P0, [line('Richest tenth', top, C.accent), line('Richest twentieth', s('WTOP5', 1), C.s3), line('Poorer half', low)], { ...o, zero: true, tipFmt: P1 }),
      chart('Net worth of the average household and the one in the middle', EZB, 'q', (v) => `€${v.toFixed(0)}K`, [line('Average', s('WMEAN', 1e-3), C.ref), line('In the middle', s('WMEDIAN', 1e-3), C.accent)], { ...o, zero: true }),
      chart('Inequality of wealth (Gini index)', `${EZB}; 0 is equal, 100 is all held by one`, 'q', (v) => v.toFixed(1), [line('Gini index', s('WGINI', 1))], o),
      chart('Loans, % of what each group owns', `${EZB}, calculated`, 'q', P0, [line('Poorer half', share(debt('B50'), tB), C.accent), line('All households', share(debts, total)), line('Richest tenth', share(debt('T10'), tT), C.s3)], { ...o, zero: true, tipFmt: P1 }),
    ]],
  ];
  for (const [title, about, specs] of groups) root.append(...section(title, about, chartGrid(specs, null).node));
  const cp = combinePanel(groups.flatMap((g) => g[2]), null, { pick: [0, 3] }); if (cp) root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node));
  root.append(note('Source: European Central Bank, Distributional Wealth Accounts, which spread the national totals over households with the help of a wealth survey taken every few years. The totals are measured each quarter; how they are shared out between surveys is an estimate, and the ECB calls the accounts experimental. Property is at market value. Claims on the state pension and civil service pensions are not counted, and most Germans rely on those in old age, so these figures understate what many people without much property can count on. Company pension promises, cash at home, cars and other goods are left out too. The US page uses the Federal Reserve\'s own version of the same idea, with pension rights included, so the two should not be compared number by number.'));
}

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D, R, H, M;
  try { [D, R, H, M] = await Promise.all(sub === 'households' ? [load('de_wealth.json')] : [load('de_banks.json'), sub === 'rates' || sub === 'mortgages' ? load('de_rates.json') : null, ...(sub === 'mortgages' ? [load('de.json'), load('de_mortgages.json')] : [])]); } catch (e) { root.append(viewHead('Banking', INTRO[sub]), failed('German banking', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Banking', INTRO[sub]));
  if (sub === 'households') { wealth(root, params, setParam, D); return; }
  const s = (id, k = 1) => S(D, id, k), dep = R && months(S(R, 'DEPOSIT')).filter(([t]) => t <= last(s('RHOMES'))[0]), page = PAGES[sub](s, dep, { rates: R, main: H, M }), grids = [];
  root.append(tileRow(page.tiles));
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  for (const [title, about, specs, extra] of page.groups) {
    const g = specs.length ? chartGrid(specs, rc.x0) : null;
    if (g) grids.push(g);
    root.append(...section(title, about, ...[g?.node, ...(extra || [])].filter(Boolean).flatMap((n, i) => (i ? [h('div', { style: 'height:var(--space-md)' }), n] : [n]))));
  }
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick || [0, 1] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node)); }
  root.append(note(page.note));
}
