// India, Banking: banks, who borrows, non-bank lenders and mutual funds. Data: scripts/india_banks.py and scripts/india_profit.py, from Reserve Bank of India tables.
// Money is in billions of rupees. Points dated March 31 are the end of the financial year.
import { h, timeChart, legend } from '../charts.js';
import { load, S, T, yoy, combine, last, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, readingCell, note, control, select, seg, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { barChart, swatchLegend } from '../bars.js';
import { pct, pts } from './ukeconomy.js';
import { RBI, inr, rs, fyName, line, chart, fyPts, tileRow, mix, toShare } from './ineconomy.js';
import { sg } from './regions.js';
import { stateExplorer, withMap } from './inpages.js';
import { wealth } from './inwealth.js';

export const SUBS = [['banks', 'Banks'], ['profit', 'Profit'], ['borrowers', 'Who borrows'], ['nonbank', 'Non-bank lenders'], ['funds', 'Mutual funds'], ['households', 'Household wealth'], ['places', 'State by state']];
const P1 = pct(1), P0 = pct(0), rupee = (v) => inr(v);
const HB = `${RBI}, Handbook of Statistics`, TP = `${RBI}, Report on Trend and Progress of Banking`;
const of = (o) => pts(Object.entries(o || {}).sort());
// growth against the reading a year earlier to the day: these figures come twice a year, not every month
const yearOn = (p) => { const m = new Map(p.map(([t, v]) => [new Date(t).toISOString().slice(0, 7), v])); return p.map(([t, v]) => { const d = new Date(t).toISOString(), b = m.get(`${+d.slice(0, 4) - 1}${d.slice(4, 7)}`); return b ? [t, (v / b - 1) * 100] : null; }).filter(Boolean); };
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);
const when = (d) => fmt.month(T(d));
const PAL = [C.s1, C.accent, C.s3, C.ok, 'var(--ind-prof)', 'var(--ind-fin)', 'var(--ind-info)', C.ref];

const box = (...k) => panels(1, h('section', { class: 'panel' }, ...k));

function layout(root, page, params, setParam) {
  const grids = [];
  root.append(tileRow(page.tiles));
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  for (const [title, sub, specs, extra] of page.groups.filter((x) => x[3] || x[2].some((c) => c.series.some((q) => q.points.length)))) {
    const g = specs.length ? chartGrid(specs.filter((s) => s.series.some((q) => q.points.length)), rc.x0) : null;
    if (g) grids.push(g);
    root.append(...section(title, sub, ...[g?.node, ...(extra || [])].filter(Boolean).flatMap((n, i) => (i ? [h('div', { style: 'height:var(--space-md)' }), n] : [n]))));
  }
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick || [0, 1] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node)); }
  root.append(note(page.note));
}

// tables read from data.gov.in, in billions of rupees a financial year
const govLines = (G) => { const g = (id) => pts(G?.series?.[id] || []), src = 'via data.gov.in', y = { zero: true, full: true };
  return {
    off: ['Loans written off', 'Writing off a loan takes it out of a bank\'s accounts after years without payment. The borrower still owes the money, and the bank can go on collecting it.', [
      chart('Written off by commercial banks, by sector, a year', `${RBI}, ${src}`, 'y', rupee, [line('Large industry', g('WOIND'), C.s1), line('Large services', g('WOSERV'), C.accent), line('Farming', g('WOFARM'), C.ok)], y),
      chart('Public sector banks: written off and later recovered, a year', `Ministry of Finance, ${src}`, 'y', rupee, [line('Written off', g('PSBOFF'), C.s1), line('Recovered from loans already written off', g('PSBBACK'), C.accent)], y),
    ]],
    mudra: ['Loans to very small businesses', 'Mudra is a government-backed programme since 2015 for shopkeepers, craftspeople and other small traders who have little to pledge against a loan.', [
      chart('Mudra loans paid out, by size of loan, a year', `Ministry of Finance, ${src}`, 'y', rupee, [line('Up to ₹50,000', g('MUDRAS'), C.s1), line('₹50,000 to ₹500,000', g('MUDRAK'), C.accent), line('Above ₹500,000', g('MUDRAT'), C.s3)], y),
      chart('Mudra loans paid out in total, a year', `Ministry of Finance, ${src}`, 'y', rupee, [line('All Mudra loans', g('MUDRA'), C.s1, { type: 'bar' })], { full: true }),
    ]],
  }; };

function banks(u, B, gov) {
  const s = (id) => S(u, id), sh = B.sheet, N = B.npa, O = B.other;
  const G = [['all', 'All scheduled commercial banks', C.ref], ['public', 'Public sector', C.s1], ['private', 'Private', C.accent], ['foreign', 'Foreign', C.s3], ['small', 'Small finance', C.ok]];
  const at = Object.keys(sh.dep).sort(), yr = last(of(N.all))[0], y0 = new Date(yr).toISOString().slice(0, 10), ten = Object.keys(N.all).sort()[0];
  const wide = [['Deposits', C.s1, sh.dep], ['Borrowings', C.accent, sh.bor], ['Shareholders\' funds', C.s3, sh.cap]];
  const rows = G.slice(1).map(([k, n]) => ({ n, loans: N[`L${k}`][y0], bad: N[k][y0], was: N[k][ten] }));
  const all = N.Lall[y0];
  return {
    tiles: [[s('BKLOAN'), 'Loans outstanding', rupee, RBI], [s('BKDEP'), 'Deposits', rupee, RBI], [s('BKCD'), 'Loans as a share of deposits', P1, 'calculated']],
    groups: [
      ['Lending and deposits, month by month', 'India\'s scheduled commercial banks: public, private and foreign banks, small finance banks, payments banks and regional rural banks.', [
        chart('Loans and deposits, year over year', RBI, 'm', P1, [line('Loans', yoy(s('BKLOAN')), C.accent), line('Deposits', yoy(s('BKDEP')))], { zero: true, span: true, tall: true }),
        chart('Loans and deposits outstanding', RBI, 'm', rupee, [line('Loans', s('BKLOAN'), C.accent), line('Deposits', s('BKDEP'))]),
        chart('Loans as a share of deposits', `${RBI}, calculated`, 'm', P0, [line('Loans over deposits', s('BKCD'))], { tipFmt: P1 }),
        chart('Bonds and other investments, as a share of deposits', `${RBI}, calculated`, 'm', P0, [line('Investments over deposits', share(s('BKINV'), s('BKDEP')), C.s3)], { tipFmt: P1 }),
        chart('Borrowed from the Reserve Bank', RBI, 'm', rupee, [line('Borrowing from the Reserve Bank', s('BKRBI'), C.accent)], { zero: true }),
      ]],
      ['Since 1990', 'End of March each year.', [
        chart('Loans and deposits, year over year', HB, 'y', P1, [line('Loans', yearOn(s('BKLOANY')), C.accent), line('Deposits', yearOn(s('BKDEPY')))], { zero: true, full: true }),
        chart('Loans as a share of deposits', `${HB}, calculated`, 'y', P0, [line('Loans over deposits', s('BKCDY'))], { full: true, tipFmt: P1 }),
      ]],
      ['What banks borrow and what it funds', 'Deposits pay for most of what Indian banks lend. The rest is borrowed in the market and from the Reserve Bank, or put up by shareholders.', [
        chart('Banks\' own borrowings outstanding', `${HB}, end of March`, 'y', rupee, [line('Borrowings', of(sh.bor), C.accent)]),
        chart('Borrowings and capital, against deposits', `${HB}, calculated`, 'y', P1, [line('Borrowings', share(of(sh.bor), of(sh.dep)), C.accent), line('Shareholders\' funds', share(of(sh.cap), of(sh.dep)))]),
      ], [mix('What funds the banks, end of March', `${HB}, calculated; other liabilities left out`, at, toShare(at, wide))]],
      ['Loans that are not being repaid', 'Gross non-performing assets: loans with payments more than 90 days late, as a share of all loans. They peaked after lenders were made to recognise bad debts in full from 2015.', [
        chart('Bad loans by type of bank', HB, 'y', P0, G.map(([k, n, c]) => line(n, of(N[k]), c)), { span: true, tall: true, zero: true, tipFmt: P1 }),
      ], [box(table([{ label: 'Type of bank', get: (r) => r.n }, { label: `Loans, ${when(y0)}`, num: true, get: (r) => rupee(r.loans) }, { label: 'Share of loans', num: true, get: (r) => P1((r.loans / all) * 100) },
        { label: 'Bad loans', num: true, get: (r) => P1(r.bad) }, { label: `Bad loans, ${when(ten)}`, num: true, get: (r) => (r.was == null ? 'n/a' : P1(r.was)) }], rows.sort((a, b) => b.loans - a.loans)))]],
      govLines(gov).off,
      ['Rural and co-operative banks', 'Regional rural banks are part of the totals above. Co-operative banks are owned by their members and counted separately.', [
        chart('Regional rural banks', `${HB}, end of March`, 'y', rupee, [line('Loans', of(O.rrbloan), C.accent), line('Deposits', of(O.rrbdep))]),
        chart('State co-operative banks', HB, 'y', rupee, [line('Loans', of(O.cooploan), C.accent), line('Deposits', of(O.coopdep))]),
        chart('Bad loans at co-operative banks', HB, 'y', P0, [line('Urban co-operative banks', of(N.urban), C.accent), line('State co-operative banks', of(N.state))], { zero: true, tipFmt: P1 }),
      ]],
    ],
    note: 'All from tables the Reserve Bank publishes in its monthly Bulletin and yearly Handbook of Statistics. Monthly figures are the last reporting Friday or fortnight of the month. HDFC, a housing lender, merged into HDFC Bank on July 1, 2023: that moved its loans into the bank totals and lifted loan growth until June 2024.',
  };
}

// what banks earn: the Reserve Bank's yearly report, financial years dated at their end
function profit(u, D) {
  const A = D.profit.all, G = D.glance, F = D.funds, K = D.capital, R = D.returns, days = Object.keys(A.net).sort(), y = days[days.length - 1], fy = `${+y.slice(0, 4) - 1}-${y.slice(2, 4)}`;
  const from = (o, d = '2016') => of(Object.fromEntries(Object.entries(o || {}).filter(([k]) => k >= d)));  // two years are missing before March 2016
  const yr = { full: true }, z = { full: true, zero: true };
  const who = [['public', 'Public sector', C.s1], ['private', 'Private', C.accent], ['foreign', 'Foreign', C.s3], ['small', 'Small finance', C.ok]];
  const lines = (o, d) => who.map(([k, n, c]) => line(n, from(o(k), d), c));
  const row = (n, k, minus) => ({ n, v: (g) => D.profit[g]?.[k]?.[y], minus });
  const rows = [row('Interest earned', 'interest'), row('Interest paid', 'paid', true), row('Fees and other income', 'other'), row('Running costs', 'costs', true), row('Set aside for risks and tax', 'setaside', true), row('Net profit', 'net')];
  const cell = (r, g) => { const v = r.v(g); return v == null ? 'n/a' : `${r.minus ? '−' : ''}${rupee(v)}`; };
  return {
    tiles: [[of(A.net), 'Net profit in the year', rupee, 'financial year, all banks'], [of(R.roa.all), 'Profit, % of assets', P1, 'return on assets'], [of(K.all), 'Capital, % of risk-weighted assets', P1, 'end of March']],
    pick: [0, 1],
    groups: [
      ['What banks make', 'All scheduled commercial banks apart from regional rural banks. India\'s financial year ends in March, so 2025 is the year from April 2024 to March 2025.', [
        chart('Net profit, a year', TP, 'y', rupee, [line('Net profit', of(A.net), C.s1, { type: 'bar' })], z),
        chart('Net profit by type of bank', TP, 'y', rupee, lines((k) => D.profit[k]?.net, '2019'), z),
        chart('Profit as a share of assets', `${TP}, return on assets`, 'y', P1, [line('Return on assets', of(R.roa.all))], { ...z, tipFmt: pct(2) }),
        chart('Profit as a share of shareholders\' money', `${TP}, return on equity`, 'y', P0, [line('Return on equity', of(R.roe.all), C.accent)], { ...z, tipFmt: P1 }),
      ]],
      ['Where the money comes from and goes', `Income and spending in ${fy}, by type of bank.`, [
        chart('Net interest, other income and running costs', TP, 'y', rupee, [line('Interest earned less interest paid', from(A.nii)), line('Running costs', from(A.costs), C.accent), line('Fees and other income', from(A.other), C.s3)], z),
        chart('Set aside for bad loans, tax and other risks', TP, 'y', rupee, [line('Set aside in the year', from(A.setaside), C.accent, { type: 'bar' })], z),
        chart('Running costs, % of income', `${TP}, calculated`, 'y', P0, lines((k) => D.costratio[k], '2019'), { ...yr, tipFmt: P1 }),
        chart('What banks keep from interest, % of assets', `${TP}, calculated`, 'y', P1, [line('Net interest margin', from(D.margin, '2018'))], { ...yr, tipFmt: pct(2) }),
      ], [box(h('div', { class: 'panel-head' }, h('h3', {}, `Income and spending, ${fy}`), h('span', { class: 'src' }, TP)), table([{ label: '', get: (r) => r.n }, ...[['all', 'All banks'], ...who].map(([k, n]) => ({ label: n, num: true, get: (r) => cell(r, k) }))], rows))]],
      ['What banks charge and what they pay', 'Interest received over loans and interest paid over deposits, for everything outstanding in the year, old and new.', [
        chart('Loans and deposits, average rate', TP, 'y', P1, [line('Earned on loans', from(F.all.loans), C.accent), line('Earned on bonds and other investments', from(F.all.bonds), C.s3), line('Paid on deposits', from(F.all.deposits))], z),
        chart('Average rate on loans, by type of bank', TP, 'y', P0, lines((k) => F[k]?.loans), { ...yr, tipFmt: P1 }),
        chart('Average rate on deposits, by type of bank', TP, 'y', P0, lines((k) => F[k]?.deposits), { ...yr, tipFmt: P1 }),
        chart('Earned on all funds less paid on all funds', `${TP}, percentage points`, 'y', (v) => `${v.toFixed(1)} pts`, lines((k) => F[k]?.spread), { ...yr }),
      ]],
      ['Bad loans and the cushion against them', 'Capital is the owners\' money that takes the first losses. The rule in India is at least 9% of risk-weighted assets, and 11.5% with the buffer that banks are expected to hold.', [
        chart('Loans that turned bad in the year, % of good loans', TP, 'y', P1, [line('Slippage ratio', from(G.slippage, '2017'), C.accent)], z),
        chart('Bad loans covered by money set aside, %', `${TP}, provision coverage`, 'y', P0, [line('Covered by money set aside', from(G.covered, '2017'))], { ...z, tipFmt: P1 }),
        chart('Capital, % of risk-weighted assets', `${TP}, end of March`, 'y', P0, who.slice(0, 3).map(([k, n, c]) => line(n, from(K[k]), c)), { ...yr, span: true, tipFmt: P1 }),
      ]],
      ['Cards in issue', `Cards, not people: one person can have several. India has about ${Math.round(last(of(G.debit))[1] / last(of(G.credit))[1])} debit cards for every credit card.`, [
        chart('Credit cards', `${TP}, end of March`, 'y', (v) => `${v.toFixed(0)}M`, [line('Credit cards', from(G.credit, '2017'), C.accent)], z),
        chart('Debit cards', `${TP}, end of March`, 'y', (v) => `${fmt.num(v)}M`, [line('Debit cards', from(G.debit, '2017'))], z),
      ]],
    ],
    note: `From the Reserve Bank's Report on Trend and Progress of Banking in India, which comes out each December. Its reports for 2013-14 to 2015-16 left out most of these tables, so net profit has no bars for the two years to March 2015 and the lines start after them. The Reserve Bank changed how it works out the net interest margin in its 2023 report, so the margin here is calculated the same way for every year: net interest over the average of assets at the start and the end of the year. In 2022-23 HDFC, a lender for homes, was still separate; it joined HDFC Bank on July 1, 2023, which adds to every figure from 2023-24. The US page is quarterly and also shows results for each kind of loan, bank by bank, and fees from investment banking; the Reserve Bank does not publish those in its report.`,
  };
}

function borrowers(u, B, G) {
  const s = (id) => S(u, id), F = B.flow, days = Object.keys(F.total).sort(), end = days[days.length - 1], ago = `${+end.slice(0, 4) - 1}${end.slice(4)}`;
  const ds = [...new Set([...days.filter((d) => d.endsWith('-03-31')), ago, end])].filter((d) => F.total[d]).sort();
  const src = [['bank', 'Bank loans', C.s1], ['nbfc', 'Non-bank finance companies', C.accent], ['bonds', 'Company bonds', C.s3], ['trade', 'Trade credit from abroad', 'var(--ind-prof)'], ['ecb', 'Loans from abroad', C.ok], ['hfc', 'Housing finance companies', 'var(--ind-fin)'], ['aifi', 'Development banks', 'var(--ind-info)'], ['paper', 'Commercial paper', C.ref]];
  const known = src.filter(([k]) => F[k]);
  const main = [['LPERS', 'People', C.accent], ['LSERV', 'Services', C.s1], ['LIND', 'Industry', C.s3], ['LAGRI', 'Farming', C.ok]];
  const ppl = [['LHOME', 'Homes', C.s1], ['LCAR', 'Vehicles', C.accent], ['LGOLD', 'Gold jewellery', C.s3], ['LCARD', 'Credit cards', C.ok], ['LEDU', 'Education', 'var(--ind-info)']];
  const tb = [...main, ...ppl, ['LCRE', 'Commercial property'], ['LNBFC', 'Non-bank finance companies']].map(([k, n], i) => { const p = s(k), b = last(p), y = last(yoy(p)); return { n: i >= 4 ? `– ${n}` : n, v: b[1], y: y[1] }; });
  const tot = last(s('LTOTAL'));
  return {
    tiles: [[s('LTOTAL'), 'Bank loans outstanding', rupee, RBI], [yoy(s('LPERS')), 'Loans to people, year over year', P1, RBI], [yoy(s('LIND')), 'Loans to industry, year over year', P1, RBI]],
    groups: [
      ['Bank loans by borrower', 'The Reserve Bank\'s monthly survey of banks that make about 95% of all bank loans.', [
        chart('Growth by borrower, year over year', RBI, 'm', P1, main.map(([k, n, c]) => line(n, yoy(s(k)), c)), { zero: true, span: true, tall: true }),
        chart('Loans outstanding by borrower', RBI, 'm', rupee, main.map(([k, n, c]) => line(n, s(k), c))),
        chart('Loans to people, by purpose, year over year', RBI, 'm', P1, ppl.map(([k, n, c]) => line(n, yoy(s(k)), c)), { zero: true }),
        chart('Loans to non-bank lenders and to property companies, year over year', RBI, 'm', P1, [line('Non-bank finance companies', yoy(s('LNBFC')), C.accent), line('Commercial property', yoy(s('LCRE')))], { zero: true }),
      ], [box(h('div', { class: 'panel-head' }, h('h3', {}, `Where bank loans go, ${fmt.month(tot[0])}`), h('span', { class: 'src' }, RBI)), table([{ label: 'Borrower', get: (r) => r.n }, { label: 'Outstanding', num: true, get: (r) => rupee(r.v) }, { label: 'Share of bank loans', num: true, get: (r) => P1((r.v / tot[1]) * 100) }, { label: 'On a year', num: true, tone: (r) => (r.y >= 0 ? 'pos' : 'neg'), get: (r) => sg(r.y) }], tb))]],
      govLines(G).mudra,
      ['Beyond the banks', 'Everything companies and households owe to lenders, at home and abroad, and in the bond market. The two non-bank lines leave out what those lenders borrowed from banks, so nothing is counted twice.', [], [
        mix('Who provides the credit', `${RBI}, share of the total`, ds, known.map(([k, n, c]) => [n, c, Object.fromEntries(ds.map((d) => [d, (F[k][d] / F.total[d]) * 100]))])),
        box(h('div', { class: 'panel-head' }, h('h3', {}, `Credit by source, ${when(end)}`), h('span', { class: 'src' }, RBI)), table([{ label: 'Source', get: (r) => r[1] }, { label: 'Outstanding', num: true, get: (r) => rupee(F[r[0]][end]) }, { label: 'Share', num: true, get: (r) => P1((F[r[0]][end] / F.total[end]) * 100) },
          { label: 'On a year', num: true, tone: (r) => (F[r[0]][end] >= F[r[0]][ago] ? 'pos' : 'neg'), get: (r) => sg((F[r[0]][end] / F[r[0]][ago] - 1) * 100) }], [...known, ['total', 'All sources']]))]],
    ],
    note: 'Lines under people, services and industry are parts of them, so they do not add up with the rows above. In the wider count the bank figure leaves out co-operative banks, and some sources lag: bonds and loans from abroad are a month behind the banks, and non-bank finance companies are updated once a quarter. The merger of HDFC into HDFC Bank lifted growth in home loans between July 2023 and June 2024.',
  };
}

function nonbank(u, B) {
  const N = B.nbfc, L = N.loans, F = N.funds, K = N.book, H = N.hfc, mar = (o) => Object.keys(o).filter((d) => d.endsWith('-03-31')).sort();
  const ld = [...mar(L.total), ...Object.keys(L.total).sort().slice(-1)].filter((d, i, a) => a.indexOf(d) === i), fd = [...mar(F.total), ...Object.keys(F.total).sort().slice(-1)].filter((d, i, a) => a.indexOf(d) === i);
  const kinds = [['Industry, infrastructure and other', C.s1, L.indother], ['Services', C.s3, L.services], ['People', C.accent, L.retail], ['Farming', C.ok, L.farm]];
  const from = [['Bonds', C.s1, F.bonds], ['Banks', C.accent, F.banks], ['Development banks', C.s3, F.institutions], ['Other companies', C.ok, F.companies], ['Commercial paper', 'var(--ind-info)', F.paper], ['Government', 'var(--ind-fin)', F.government || {}], ['Subordinated debt', 'var(--ind-prof)', F.sub || {}], ['Other, including from abroad', C.ref, F.other]];
  const R = N.retail, rd = Object.keys(R.Total || {}).sort(), r1 = rd[rd.length - 1], r0 = rd[rd.length - 2];
  const tidy = (n) => ({ 'Housing loans (incl. priority sector housing)': 'Homes', 'Vehicle/auto loans': 'Vehicles', 'Advances to individuals against gold': 'Gold jewellery', 'Micro finance loan/SHG loan': 'Microfinance and self-help groups', 'Advances to individuals against shares, bonds, etc.': 'Shares and bonds', 'Education loans': 'Education', Others: 'Other loans to people', Total: 'All loans to people' }[n] || n.replace(/ \(incl\..*$/, ''));
  const sy = N.system, sd = Object.keys(Object.values(sy)[0] || {}).sort(), s0 = sd[0], s1 = sd[sd.length - 1];
  const nm = { 'Banks (1.1 to 1.3)': 'Banks', SCBs: '– Scheduled commercial banks', 'Co-operative banks': '– Co-operative banks', 'NBFIs (2.1 to 2.9)': 'Everyone else', 'NBFCs (including HFCs)': '– Non-bank and housing finance companies', AIFIs: '– Development banks', 'Asset Reconstruction Companies (ARCs)': '– Buyers of bad loans', 'Insurance companies': '– Insurers', 'Pension under NPS': '– National Pension System', 'EPFO (EPF and EPS)': '– Employees\' Provident Fund', 'Mutual funds (including ETFs)': '– Mutual funds', 'Alternative Investment Funds': '– Private funds', 'Real Estate Investment Trusts (REITs) and Infrastructure Investment Trust (InvITs)': '– Property and infrastructure trusts' };
  return {
    tiles: [[of(K.loans), 'Loans by non-bank finance companies', rupee, RBI], [share(of(K.loans).filter(([t]) => new Date(t).getUTCMonth() === 2), S(u, 'BKLOANY')), 'Against bank loans', P1, 'calculated'], [of(N.profit), 'Profit, % of assets', P1, TP]],
    groups: [
      ['Size and growth', 'Non-bank finance companies (NBFCs) lend but mostly may not take deposits. They reach borrowers banks often do not: truck owners, small shops, microfinance groups, and power and road projects.', [
        chart('Loans and total assets', TP, 'y', rupee, [line('Loans', of(K.loans), C.accent), line('Total assets', of(K.assets))]),
        chart('Loans, year over year', `${TP}, calculated`, 'y', P1, [line('Loans', yearOn(of(K.loans)), C.accent)], { zero: true }),
        chart('Profit after tax, % of total assets', TP, 'y', P1, [line('Return on assets', of(N.profit))], { zero: true }),
        chart('Gold loans, microfinance and vehicle loans', TP, 'y', rupee, [line('Vehicles', of(L.vehicle)), line('Gold jewellery', of(L.gold), C.accent), line('Microfinance', of(L.micro), C.s3)]),
      ]],
      ['Who they lend to', 'Two state-owned power lenders and other infrastructure companies make up most of the industry share.', [], [mix('Loans by borrower', `${TP}, share of loans`, ld, toShare(ld, kinds)),
        ...(r1 ? [box(h('div', { class: 'panel-head' }, h('h3', {}, `Loans to people, ${when(r1)}`), h('span', { class: 'src' }, `${RBI}, Bulletin review`)), table([{ label: 'Purpose', get: (r) => tidy(r[0]) }, { label: 'Outstanding', num: true, get: (r) => rupee(r[1][r1]) }, { label: 'Share', num: true, get: (r) => P1((r[1][r1] / R.Total[r1]) * 100) }, { label: 'On a year', num: true, tone: (r) => (r[1][r1] >= r[1][r0] ? 'pos' : 'neg'), get: (r) => sg((r[1][r1] / r[1][r0] - 1) * 100) }],
          Object.entries(R).filter(([, v]) => v[r1] > 10).sort((a, b) => (a[0] === 'Total') - (b[0] === 'Total') || b[1][r1] - a[1][r1])))] : [])]],
      ['Where their money comes from', 'They depend on banks and the bond market. In 2018 the default of IL&FS, a large infrastructure lender, shut many of them out of short-term borrowing for months.', [
        chart('Borrowing from banks and from the bond market', TP, 'y', rupee, [line('Bonds', of(F.bonds)), line('Banks', of(F.banks), C.accent)]),
        chart('Commercial paper outstanding', `${TP}, short-term market borrowing`, 'y', rupee, [line('Commercial paper', of(F.paper), C.s3)], { zero: true }),
      ], [mix('Borrowings by source', `${TP}, share of borrowings`, fd, toShare(fd, from.filter((x) => Object.keys(x[2]).length)))]],
      ['Housing finance companies', 'Specialist home lenders. The fall in the year to March 2024 is HDFC, the largest of them, becoming part of HDFC Bank.', [
        chart('Loans and total assets', `${TP}, end of March`, 'y', rupee, [line('Loans', of(H.loans), C.accent), line('Total assets', of(H.assets))]),
        chart('Where housing finance companies borrow', `${TP}, end of March`, 'y', rupee, [line('Bonds', of(H.bonds)), line('Banks', of(H.bankborrow), C.accent), line('Public deposits', of(H.deposits), C.s3)]),
      ]],
      ...(s1 ? [['Their place in the financial system', 'Share of the assets held by all of India\'s financial institutions, leaving out the Reserve Bank.', [], [box(table([{ label: 'Institution', get: (r) => nm[r[0]] }, { label: when(s0), num: true, get: (r) => P1(r[1][s0]) }, { label: when(s1), num: true, get: (r) => P1(r[1][s1]) }, { label: 'Change', num: true, tone: (r) => (r[1][s1] >= r[1][s0] ? 'up' : 'down'), get: (r) => sg(r[1][s1] - r[1][s0], 1, ' pts') }], Object.entries(sy).filter(([k]) => nm[k])))]]] : []),
    ],
    note: h('span', {}, 'These are the larger companies the Reserve Bank collects returns from (its middle and upper layers), which hold about 95% of the assets of all NBFCs; housing finance companies are shown apart. Figures come out at the end of March and September and are often revised, and the latest report is used for each date. Loans were sorted into groups differently before 2020, which explains the jump that year in loans to people. Sources: ', ...N.src.slice(-3).flatMap(([t, x], i) => [i ? '; ' : '', h('a', { href: x, target: '_blank', rel: 'noopener' }, t)]), '.'),
  };
}

function funds(root, u, B, params, setParam) {
  const F = B.funds, H = F.houses, L = F.last, ys = Object.keys(F.flow).sort(), aum = of(F.aum), flow = fyPts(F.flow), prev = ys[ys.indexOf(L) - 1];
  const M = (v) => rupee(v), names = Object.keys(H).sort(), rank = (y) => names.filter((n) => H[n][y] != null).sort((a, b) => H[b][y] - H[a][y]);
  // what growth in assets the money coming in does not explain: gains or losses on what the funds hold
  const mkt = Object.keys(F.aum).sort().slice(1).map((d) => { const y = `${+d.slice(0, 4) - 1}-${d.slice(2, 4)}`, a = F.aum[`${+d.slice(0, 4) - 1}-03-31`]; return a && F.flow[y] != null ? [Date.UTC(+d.slice(0, 4) - 1, 9, 1), F.aum[d] - a - F.flow[y]] : null; }).filter(Boolean);
  root.append(tileRow([[aum, 'Assets managed by mutual funds', M, RBI], [flow, 'Net money in', M, 'after withdrawals'], [yearOn(aum), 'Assets, year over year', P1, 'calculated']]));
  const g = chartGrid([
    chart('Assets managed by mutual funds', `${HB}, end of March`, 'y', M, [line('Assets', aum, C.accent)], { zero: true }),
    chart('Net money in, each financial year', HB, 'y', M, [line('Money in less money out', flow, C.s1, { type: 'bar' })]),
    chart('Assets, year over year', `${HB}, calculated`, 'y', P1, [line('Assets', yearOn(aum), C.accent)], { zero: true }),
    chart('What moved the assets', `${HB}, calculated`, 'y', M, [line('Net money in', flow.filter(([t]) => t >= mkt[0][0]), C.s1, { type: 'bar', stack: true }), line('Gains or losses on holdings', mkt, C.accent, { type: 'bar', stack: true })]),
  ], undefined);
  root.append(...section('Size and flows', 'Financial years run April to March.', g.node));
  let y = ys.includes(params.get('y')) ? params.get('y') : L, who = names.includes(params.get('amc')) ? params.get('amc') : rank(L)[0];
  const bars = panel('', HB, { cls: 'span-all', chartCls: 'tall' }), tb = h('div'), one = panel('', HB, { chartCls: 'tall' });
  const draw = () => {
    const r = rank(y), top = r.slice(0, 10), out = r.slice(-5).filter((n) => H[n][y] < 0).reverse(), b = ys[ys.indexOf(y) - 1];
    const inflow = r.reduce((a, n) => a + Math.max(0, H[n][y]), 0);
    bars.head.querySelector('h3').textContent = `Net money in by fund house, ${y}: the ten largest${out.length ? ' and the largest withdrawals' : ''}`;
    barChart(bars.body, { cats: [...top, ...out], series: [{ name: 'Net money in', color: C.accent, values: Object.fromEntries([...top, ...out].map((n) => [n, H[n][y]])) }], yFmt: M, allLabels: window.innerWidth > 900, label: `Net flows by fund house, ${y}` });
    tb.replaceChildren(table([{ label: '#', num: true, get: (n) => String(r.indexOf(n) + 1) }, { label: 'Fund house', get: (n) => n }, { label: `Net money in, ${y}`, num: true, tone: (n) => (H[n][y] >= 0 ? 'pos' : 'neg'), get: (n) => M(H[n][y]) }, { label: 'Share of inflows', num: true, get: (n) => (H[n][y] > 0 ? P1((H[n][y] / inflow) * 100) : '–') }, ...(b ? [{ label: b, num: true, get: (n) => (H[n][b] == null ? 'n/a' : M(H[n][b])) }] : [])], r, { onRow: (n) => { who = n; setParam('amc', n); draw(); one.node.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, selected: r.indexOf(who) }));
    one.head.querySelector('h3').textContent = `${who}: net money in, each year`;
    timeChart(one.body, { series: [line(who, fyPts(H[who]), C.accent, { type: 'bar' })], yFmt: M, freq: 'y', label: who });
  };
  root.append(...section('Fund houses', 'Which asset managers took in the most money, after withdrawals. Select a fund house to see its history.', controls(control('Year', select(ys.slice().reverse().map((x) => [x, x]), y, (v) => { y = v; setParam('y', v === L ? null : v); draw(); }, 'Year'))), panels(1, bars.node, h('section', { class: 'panel rank-wrap' }, tb), one.node)),
    note('Assets and flows are the Reserve Bank\'s tables, which it takes from the regulator, SEBI. Net money in is what investors put into funds less what they took out, in every kind of fund, including overnight and money-market ones that companies use to park cash, so it can swing at the end of a year. Gains or losses are the change in assets that the flows do not explain. Share of inflows is a fund house\'s net inflow over the sum of those that had one. The Reserve Bank does not print assets by fund house; the industry body, AMFI, does, and its terms require permission to republish. ICICI Prudential, HDFC and other names are as they stood in the table, so some houses have since merged or been renamed.'));
  draw();
}

const INTRO = { households: 'The money and investments Indian households hold, what they owe, what they add each quarter, and what the last official survey found on homes and land.',
  banks: 'What Indian banks lend, what they collect in deposits and borrow, and how much of it is not being repaid.',
  profit: 'What Indian banks earn, what they pay savers and charge borrowers, what bad loans cost them, and the capital behind it all.', borrowers: 'Where credit goes in India, sector by sector, and how much now comes from outside the banks.',
  nonbank: 'Finance companies that lend without being banks: how big they are, who they lend to and where their own money comes from.', funds: 'How much Indians hold in mutual funds, how much new money goes in each year, and which fund houses it goes to.',
  places: 'Where in India the money in banks comes from and where it is lent, and how both have grown in each state.' };
// deposits and credit by state: Reserve Bank figures printed in the Economic Survey
async function places(root, params, setParam, isCurrent) {
  let R, V;
  try { [R, V] = await Promise.all([withMap(), load('in_survey.json')]); } catch (e) { root.append(viewHead('Banking', INTRO.places), failed('India bank figures by state', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Banking', INTRO.places));
  const B = V.banked, day = (o) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y, 2, 31), o[y]]).filter((p) => p[1] != null), src = `${RBI}, via the Economic Survey 2025-26`, own = `${src}, calculated`, t = R.t;
  const div = (k, f) => (c) => day(Object.fromEntries(Object.entries(B[c]?.[k] || {}).map(([y, v]) => [y, f(c, y, v)])));
  const fyOf = (y) => `${+y - 1}-${y.slice(2)}`; // March 2025 closes 2024-25
  const people = (c, y) => (c === 'IN' ? null : t.pop?.[c]?.[fyOf(y)] ?? null), gdp = (c, y) => (c === 'IN' ? null : t.gsdp?.[c]?.[fyOf(y)] ?? null); // millions; ₹ lakh
  const k = (v) => `₹${fmt.num(v / 1000)}K`, over = (a, b) => (a == null || !b ? null : a / b), tot = (o) => day(B.IN[o]);
  const a = last(tot('dep')), b = last(tot('crd')), yr = String(new Date(a[0]).getUTCFullYear());
  const top = (o) => Object.keys(B).filter((c) => c !== 'IN').sort((x, y) => B[y][o][yr] - B[x][o][yr]).slice(0, 5).reduce((s, c) => s + B[c][o][yr], 0) / B.IN[o][yr] * 100;
  root.append(panels(3, readingCell({ label: 'Money in bank accounts', value: rupee(a[1]), when: `all states, March ${yr}` }), readingCell({ label: 'Bank loans', value: rupee(b[1]), when: `all states, March ${yr}` }), readingCell({ label: 'Held by the five largest states', value: `${P0(top('dep'))} of deposits`, deltaText: `${P0(top('crd'))} of loans`, when: `March ${yr}` })));
  const per = (x) => `Mar ${new Date(x).getUTCFullYear()}`;
  stateExplorer(root, R, {
    ratio: { label: 'Loans for every ₹100 of deposits', short: 'Loans per ₹100', f: (v) => `₹${v.toFixed(0)}`, cd: 0, src: `${RBI}, Handbook of Statistics on Indian States`, per, about: 'Loans over deposits. Below 100, more is saved in the state\'s banks than is lent there. Loans are counted where they were approved, so states with company head offices, such as Maharashtra, look higher.', hist: (c) => day(t.cdratio?.[c]) },
    dephead: { label: 'Bank deposits per person', short: 'Deposits per person', f: k, change: 'pct', noUK: true, src: own, per, about: 'Deposits of people, companies and government bodies, over everyone who lives in the state.', hist: div('dep', (c, y, v) => over(v * 1000, people(c, y))) },
    crdhead: { label: 'Bank loans per person', short: 'Loans per person', f: k, change: 'pct', noUK: true, src: own, per, about: 'Loans to people and companies, over everyone who lives in the state.', hist: div('crd', (c, y, v) => over(v * 1000, people(c, y))) },
    crdgdp: { label: 'Bank loans, % of state GDP', short: 'Loans / GDP', f: P0, noUK: true, src: own, per, about: 'Loans at the end of March over the size of the state\'s economy in the year just ended.', hist: div('crd', (c, y, v) => over(v * 1e6, gdp(c, y))) },
    dep: { label: 'Bank deposits', short: 'Deposits', f: rupee, change: 'pct', noUK: true, src, per, about: 'Deposits in banks in the state, leaving out what banks hold with each other.', hist: div('dep', (c, y, v) => v) },
    crd: { label: 'Bank loans', short: 'Loans', f: rupee, change: 'pct', noUK: true, src, per, about: 'Loans approved by bank branches in the state.', hist: div('crd', (c, y, v) => v) },
  }, params, setParam);
  root.append(note(`Commercial banks only, at the end of March. Ladakh was part of Jammu and Kashmir until 2019 and is shown from 2020. Before inflation.${V.redone?.length ? ` The Survey prints loans for March ${V.redone.join(' and ')} on another basis, so for that date they are worked out from deposits and the Reserve Bank\'s ratio of loans to deposits.` : ''}`));
}
export async function render(root, params, { setParam, sub, isCurrent }) {
  if (sub === 'places') return places(root, params, setParam, isCurrent);
  if (sub === 'households') { root.append(viewHead('Banking', INTRO.households)); return wealth(root, params, setParam, isCurrent); }
  if (sub === 'profit') {
    let D; try { D = await load('in_profit.json'); } catch (e) { root.append(viewHead('Banking', INTRO.profit), failed('India bank profits', e)); return; }
    if (!isCurrent()) return;
    root.append(viewHead('Banking', INTRO.profit));
    return layout(root, profit(null, D), params, setParam);
  }
  let u, B, G;
  try { [u, B, G] = await Promise.all([load('in.json'), load('in_banks.json'), sub === 'banks' || sub === 'borrowers' ? load('in_gov.json').catch(() => null) : null]); } catch (e) { root.append(viewHead('Banking', INTRO[sub]), failed('India banking', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Banking', INTRO[sub]));
  if (sub === 'funds') funds(root, u, B, params, setParam);
  else layout(root, { banks, borrowers, nonbank }[sub](u, B, G), params, setParam);
}
