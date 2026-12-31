// United Kingdom, Banking: lending, deposits, what banks charge and pay, bad debts and profit. Data: scripts/uk_banking.py, from the Bank of England's Database.
// Money is stored in millions of pounds and shown in billions.
import { h } from '../charts.js';
import { load, S, T, yoy, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, gbn, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';
import { wealth } from './ukwealth.js';
import { mortgagePage } from './ukmortgages.js';

export const SUBS = [['lending', 'Lending'], ['deposits', 'Deposits'], ['rates', 'What banks charge and pay'], ['mortgages', 'Mortgages'], ['quality', 'Bad debts'], ['profit', 'Profit'], ['households', 'Household wealth']];
const BOE = 'Bank of England', P0 = pct(0), P1 = pct(1), P2 = pct(2), Y = 365 * 864e5;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const add = (a, b) => a + b, bn = (v) => gbn(v), bn1 = (v) => gbn(v, 1);
const sum = (...p) => p.slice(1).reduce((a, b) => combine(a, [b], add, 3), p[0]);
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);
const INTRO = {
  lending: 'What people and businesses in the UK owe to banks and other lenders: mortgages, credit cards, personal loans and business loans.',
  deposits: 'Where households and companies in the UK keep their money, how much of it earns interest, and how it is growing.',
  rates: 'What UK banks charge borrowers and pay savers, and how much of each change in Bank Rate reaches them.',
  mortgages: 'How many home loans are agreed, at what rate, what they cost a month, how house prices compare with pay, and how many homes are taken back.',
  quality: 'Loans that UK banks have given up collecting, by type of loan, in pounds and against what they lent.',
  profit: 'What banks in the UK earn from interest and fees, what they spend, what they lose on bad loans and what is left.',
  households: 'What households in the UK own and owe: homes, pensions, deposits, shares and debts, and how much of their income they save.',
};
const INDUSTRY = [['IREAL', 'Real estate and business services'], ['IRETAIL', 'Wholesale and retail'], ['ITRANS', 'Transport, storage and communication'], ['IMANU', 'Manufacturing'], ['IPOWER', 'Electricity, gas and water'], ['IBUILD', 'Construction'],
  ['IHOTEL', 'Hotels and restaurants'], ['IHEALTH', 'Health and social work'], ['IAGRI', 'Farming, forestry and fishing'], ['IPUBLIC', 'Public administration and defence'], ['ILEISURE', 'Leisure and personal services'], ['IEDU', 'Education'], ['IMINE', 'Mining and quarrying']];

// [title, subtitle, charts, extra nodes]
const PAGES = {
  mortgages: mortgagePage,
  lending(s) {
    const B = (k) => s(k, 1e-3), mort = B('LMORT'), card = B('LCARD'), other = B('LOTHER'), people = sum(mort, card, other), biz = B('LBIZ'), all = B('IALL');
    const t1 = last(all)[0], ten = at(B('IREAL'), t1 - 10 * Y), when = (t) => fmt.month(t);
    const rows = INDUSTRY.map(([k, n]) => { const p = B(k), a = last(p), b = at(p, ten[0]), y = at(p, a[0] - Y); return { n, v: a[1], sh: (a[1] / last(all)[1]) * 100, y: (a[1] / y[1] - 1) * 100, d: (a[1] / b[1] - 1) * 100 }; }).sort((a, b) => b.v - a.v);
    return {
      tiles: [[mort, 'Mortgages owed', bn, 'end of month'], [sum(card, other), 'Cards and personal loans owed', bn, 'end of month'], [biz, 'Business loans from banks', bn, 'end of month']],
      groups: [
        ['What people owe', 'Everything individuals owe to banks, building societies and other lenders, apart from student loans.', [
          chart('Mortgages', `${BOE}, end of month`, 'm', bn, [line('Mortgages', mort)]),
          chart('Credit cards and personal loans', `${BOE}, end of month`, 'm', bn, [line('Credit cards', card, C.accent), line('Personal loans, car finance and overdrafts', other)], { zero: true }),
          chart('Lending to people, year over year', `${BOE}, calculated`, 'm', P1, [line('Mortgages', yoy(mort)), line('Credit cards', yoy(card), C.accent), line('Personal loans, car finance and overdrafts', yoy(other), C.s3)], { zero: true }),
          chart('Mortgages, share of what people owe', `${BOE}, calculated`, 'm', P0, [line('Mortgages', share(mort, people))], { tipFmt: P1 }),
        ]],
        ['What businesses owe', 'Loans and overdrafts from banks and building societies, in pounds and other currencies. Finance companies are left out.', [
          chart('Loans to businesses, by size of business', `${BOE}, end of month`, 'm', bn, [line('Large businesses', B('LBIG')), line('Small and medium-sized businesses', B('LSME'), C.accent)], { zero: true }),
          chart('Loans to businesses, year over year', `${BOE}, calculated`, 'm', P1, [line('Large businesses', yoy(B('LBIG'))), line('Small and medium-sized businesses', yoy(B('LSME')), C.accent)], { zero: true }),
        ]],
        ['Which industries borrow', `Bank loans outstanding in ${when(t1)}, largest first. The property and business services line is mostly loans to companies that buy, let and manage buildings.`, [], [
          table([{ label: 'Industry', get: (r) => r.n }, { label: 'Owed', num: true, get: (r) => bn1(r.v) }, { label: 'Share of the total', num: true, get: (r) => P1(r.sh) }, { label: 'Over a year', num: true, get: (r) => sg(r.y, 1) }, { label: `Since ${when(ten[0])}`, num: true, get: (r) => sg(r.d, 0) }], rows),
        ]],
      ],
      note: 'The US page also shows credit scores, applications and refusals, the terms of new cards and lending by state. The Bank of England does not publish those in its open database, and lending by postcode comes from a trade body that does not allow it to be republished. A business counts as small or medium-sized if its yearly turnover is £25 million or less. Growth rates are changes in the amount owed, so they also move when a loan is sold or written off.',
    };
  },
  deposits(s) {
    const B = (k) => s(k, 1e-3), free = B('DHFREE'), sight = B('DHSIGHT'), time = B('DHTIME'), isa = B('DHISA'), hh = sum(sight, time, isa, free), co = sum(B('DCSIGHT'), B('DCTIME'), B('DCFREE'));
    return {
      tiles: [[hh, 'Household deposits', bn, 'end of month'], [share(free, hh), 'Share that earns no interest', P1, 'end of month'], [co, 'Company deposits', bn, 'end of month']],
      groups: [
        ['Where households keep their money', 'Deposits in pounds at banks and building societies. An ISA is a savings account whose interest is free of tax.', [
          chart('Household deposits by type', `${BOE}, end of month`, 'm', bn, [line('Easy access, paying interest', sight), line('Cash ISAs', isa, C.accent), line('Earning no interest', free, C.ref), line('Fixed term or notice', time, C.s3)], { zero: true }),
          chart('Household deposits by type, % of the total', `${BOE}, calculated`, 'm', P0, [line('Easy access, paying interest', share(sight, hh)), line('Cash ISAs', share(isa, hh), C.accent), line('Earning no interest', share(free, hh), C.ref), line('Fixed term or notice', share(time, hh), C.s3)], { zero: true, tipFmt: P1 }),
          chart('Household deposits, year over year', `${BOE}, calculated`, 'm', P1, [line('Household deposits', yoy(hh))], { zero: true }),
          chart('Banknotes and coins held by households', `${BOE}, end of month`, 'm', bn, [line('Notes and coins', B('NOTESH'))]),
        ]],
        ['Companies, and loans against deposits', 'Companies here are private and outside finance.', [
          chart('Company deposits by type', `${BOE}, end of month`, 'm', bn, [line('Easy access, paying interest', B('DCSIGHT')), line('Earning no interest', B('DCFREE'), C.ref), line('Fixed term or notice', B('DCTIME'), C.s3)], { zero: true }),
          chart('What banks lend to people for every £100 households deposit', `${BOE}, calculated`, 'm', (v) => `£${v.toFixed(0)}`, [line('Loans to people per £100 of household deposits', share(B('BANKIND'), hh))]),
        ]],
      ],
      note: 'The split by type starts in 2008. In a few months, such as January 2018 and October 2022, tens of billions move between deposits that pay interest and deposits that do not, in opposite directions. That looks like accounts being counted under the other heading, not like customers moving money. Deposits by type have added up to within 0.3% of the Bank\'s own total for household money in recent months, once notes and coins are counted. The US page also shows deposits above the insurance limit and deposits bought through brokers, which the Bank of England does not publish.',
    };
  },
  rates(s, bank) {
    const mort = s('RMORT'), save = s('RSIGHT'), gap = combine(mort, [s('RTIME')], (a, b) => a - b, 3), step = (from, to) => (p) => at(p, T(to))[1] - at(p, T(from))[1];
    // two moves in Bank Rate, measured from the month before each began to the month it ended
    const A = ['2021-11-01', '2023-08-01'], now = new Date(last(mort)[0]).toISOString().slice(0, 10), rows = [['Bank Rate', bank], ['New mortgages', s('RMORTNEW')], ['All mortgages', mort], ['Business loans', s('RBIZ')], ['Credit cards that charge interest', s('RCARD')], ['Easy-access savings', save], ['Cash ISAs', s('RISA')], ['New fixed-term savings', s('RTIMENEW')]];
    const up = step(...A), since = step(A[1], now), up0 = up(bank);
    return {
      tiles: [[mort, 'Average rate on all mortgages', P2, 'month average'], [save, 'Easy-access savings', P2, 'month average'], [s('RCARD'), 'Card balances that charge interest', P2, 'month average']],
      groups: [
        ['What borrowers pay', 'The average rate on every loan outstanding, old and new.', [
          chart('Mortgages: all outstanding and newly made', `${BOE}, average of the month`, 'm', P1, [line('New mortgages', s('RMORTNEW'), C.accent), line('All mortgages', mort), line('Bank Rate', bank, C.ref, { dash: true })], { tipFmt: P2 }),
          chart('Cards, overdrafts and personal loans', `${BOE}, average of the month`, 'm', P0, [line('Credit card balances that charge interest', s('RCARD'), C.accent), line('Overdrafts', s('ROVER'), C.s3), line('Personal loans', s('RLOAN'))], { tipFmt: P2, zero: true }),
          chart('Business loans', `${BOE}, average of the month`, 'm', P1, [line('All companies outside finance', s('RBIZ')), line('Small and medium-sized businesses', s('RSME'), C.accent), line('Bank Rate', bank, C.ref, { dash: true })], { tipFmt: P2 }),
        ]],
        ['What savers get', 'Money that can be taken out at any time earns much less than money that is tied up.', [
          chart('Household savings rates', `${BOE}, average of the month`, 'm', P1, [line('New fixed-term deposits', s('RTIMENEW'), C.accent), line('Cash ISAs', s('RISA'), C.s3), line('Easy access', save), line('Bank Rate', bank, C.ref, { dash: true })], { tipFmt: P2, zero: true }),
          chart('What savers give up: Bank Rate minus easy-access savings', `${BOE}, calculated`, 'm', (v) => `${v.toFixed(1)} pts`, [line('Bank Rate minus easy access', combine(bank, [save], (a, b) => a - b, 3), C.accent)], { zero: true, tipFmt: (v) => `${v.toFixed(2)} pts` }),
          chart('Mortgage rate minus fixed-term savings rate, everything outstanding', `${BOE}, calculated`, 'm', (v) => `${v.toFixed(1)} pts`, [line('Average mortgage minus average fixed-term deposit', gap)], { zero: true, tipFmt: (v) => `${v.toFixed(2)} pts` }),
          chart('Company deposits', `${BOE}, average of the month`, 'm', P1, [line('Fixed term', s('RCTIME'), C.accent), line('Easy access', s('RCSIGHT'))], { tipFmt: P2, zero: true }),
        ]],
        ['How much of each change got through', `The monthly average of Bank Rate went up ${up0.toFixed(2)} points between ${fmt.month(T(A[0]))} and ${fmt.month(T(A[1]))}, and has moved ${sg(since(bank), 2, ' points')} since. The share is each rate's change divided by the change in Bank Rate, which this site calculates.`, [], [
          table([{ label: 'Rate', get: (r) => r[0] }, { label: `Change, ${fmt.month(T(A[0]))} to ${fmt.month(T(A[1]))}`, num: true, get: (r) => sg(up(r[1]), 2, ' pts') }, { label: 'Share of the rise', num: true, get: (r) => (r[1] === bank ? '' : `${((up(r[1]) / up0) * 100).toFixed(0)}%`) }, { label: `Change since, to ${fmt.month(last(mort)[0])}`, num: true, get: (r) => sg(since(r[1]), 2, ' pts') }, { label: 'Now', num: true, get: (r) => P2(last(r[1])[1]) }], rows),
        ]],
      ],
      note: 'These are averages of what banks and building societies really charged and paid in the month, weighted by the money involved, so they differ from advertised rates. Most UK mortgages are fixed for two or five years, which is why the average on all mortgages follows Bank Rate so slowly. Card and ISA figures start in 2016 and leave out cards that are paid off in full or on a 0% offer.',
    };
  },
  quality(s) {
    const y4 = (k) => rolling(s(k, 1e-3), 4), lentM = combine(s('BANKIND'), [s('BANKCC')], (a, b) => (a - b) / 1000, 1), cc = s('BANKCC', 1e-3), wc = combine(y4('WCARD'), [y4('WOTHER')], add, 4);
    return {
      tiles: [[y4('WALL'), 'Written off, last four quarters', bn1, 'sum of four quarters'], [y4('WCARD'), 'Credit cards', bn1, 'sum of four quarters'], [y4('WMORT'), 'Mortgages', (v) => gbn(v, 2), 'sum of four quarters']],
      groups: [
        ['Loans given up as lost', 'A bank writes a loan off when it no longer expects to be repaid. It can still try to collect. Pounds only.', [
          chart('Written off, by type of loan, last four quarters', `${BOE}, calculated`, 'q', (v) => gbn(v, 2), [line('Credit cards', y4('WCARD'), C.accent), line('Other loans to people', y4('WOTHER'), C.s3), line('Companies outside finance', y4('WBIZ')), line('Mortgages', y4('WMORT'), C.ref)], { zero: true, span: true, tall: true }),
          chart('Cards and personal loans written off, % of what was owed', `${BOE}, last four quarters, calculated`, 'q', P1, [line('Cards and personal loans', share(wc, cc), C.accent)], { zero: true, tipFmt: P2 }),
          chart('Mortgages written off, % of what was owed', `${BOE}, last four quarters, calculated`, 'q', P2, [line('Mortgages', share(y4('WMORT'), lentM))], { zero: true, tipFmt: pct(3) }),
        ]],
        ['What banks set aside', 'Banks put money aside when they expect losses, before any loan is written off.', [
          chart('Set aside for bad loans in the year', `${BOE}, yearly`, 'y', bn1, [line('Provisions, less amounts released', s('YPROV', 1e-3), C.accent, { type: 'bar' })], { full: true, zero: true }),
        ]],
      ],
      note: 'The two percentages divide a year of write-offs by what people owed to banks and building societies in the last of those quarters, not to other lenders. The US page also shows loans that are behind on payments. The UK figures for that are published by the Bank of England and the Financial Conduct Authority in a workbook that needs their permission to republish, so write-offs, which come later, are shown in their place.',
    };
  },
  profit(s) {
    const B = (k) => s(k, 1e-3), y4 = (k) => rolling(B(k), 4), inc = B('YINC'), cost = B('YCOST'), pre = B('YPRE'), yr = { full: true, zero: true };
    return {
      tiles: [[pre, 'Profit before tax', bn1, 'the year'], [share(cost, inc), 'Costs, % of income', P1, 'the year'], [y4('QNII'), 'Interest earned less interest paid', bn1, 'sum of four quarters']],
      groups: [
        ['What banks make', 'All banks and building societies operating in the UK, including the UK offices of foreign banks.', [
          chart('Profit before tax', `${BOE}, yearly`, 'y', bn, [line('Profit before tax', pre, C.s1, { type: 'bar' })], yr),
          chart('Income, costs and bad loans', `${BOE}, yearly`, 'y', bn, [line('Income', inc), line('Costs', cost, C.accent), line('Set aside for bad loans', B('YPROV'), C.s3)], yr),
          chart('Costs, % of income', `${BOE}, yearly, calculated`, 'y', P0, [line('Costs as a share of income', share(cost, inc), C.accent)], { full: true, tipFmt: P1 }),
          chart('Tax on profit', `${BOE}, yearly`, 'y', bn1, [line('Tax', B('YTAX'), C.s1, { type: 'bar' })], yr),
        ]],
        ['Where the money comes from', 'Interest is what banks earn on loans and bonds less what they pay on deposits and borrowing.', [
          chart('Interest, fees and trading', `${BOE}, yearly`, 'y', bn, [line('Net interest', B('YNII')), line('Trading', B('YDEAL'), C.accent), line('Net fees', B('YFEES'), C.s3)], yr),
          chart('Net interest, fees and costs, last four quarters', `${BOE}, calculated`, 'q', bn, [line('Costs', y4('QCOST'), C.accent), line('Net interest', y4('QNII')), line('Net fees', y4('QFEES'), C.s3)], { zero: true }),
          chart('Interest received and paid, last four quarters', `${BOE}, calculated`, 'q', bn, [line('Received', y4('QIN')), line('Paid', y4('QOUT'), C.accent)], { zero: true }),
          chart('Staff and other costs', `${BOE}, yearly`, 'y', bn, [line('Staff', B('YSTAFF'), C.s1, { type: 'bar', stack: true }), line('Other costs', B('YOTHER'), C.s3, { type: 'bar', stack: true })], yr),
        ]],
      ],
      note: 'These cover business booked in the UK, not the worldwide profits that HSBC, Barclays and other groups report. Income also takes in dividends and other items, so it is more than interest, fees and trading together. Profit is after some one-off gains and losses that are not shown, so it is not exactly income less costs and bad loans. Yearly figures come out once a year. The US page also shows profit against assets, interest margins, bank by bank results and investment banking fees; the Bank of England publishes no such figures for the UK in its open database, and its table of bank capital needs permission to republish.',
    };
  },
};

export async function render(root, params, { setParam, sub, isCurrent }) {
  if (sub === 'households') { root.append(viewHead('Banking', INTRO[sub])); await wealth(root, params, setParam, isCurrent); return; }
  let D, u, M;
  try { [D, u, M] = await Promise.all([load('uk_banking.json'), load('uk.json'), sub === 'mortgages' ? load('uk_mortgages.json') : null]); } catch (e) { root.append(viewHead('Banking', INTRO[sub]), failed('UK banking', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Banking', INTRO[sub]));
  // Bank Rate is daily: average it by month to match the other rates
  const by = new Map(); for (const [t, v] of S(u, 'BANKRATE')) { const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); (by.get(k) || by.set(k, []).get(k)).push(v); }
  const s = (id, k = 1) => S(D, id, k), end = last(s('RMORT'))[0], bank = [...by].filter(([t]) => t <= end).map(([t, v]) => [t, v.reduce(add) / v.length]);
  const page = PAGES[sub](s, bank, u, M), grids = [];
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
