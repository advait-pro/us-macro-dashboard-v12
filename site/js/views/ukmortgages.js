// United Kingdom, Banking, Mortgages. Data: scripts/uk_mortgages.py (Bank of England, Office for National Statistics, Ministry of Justice).
import { S, T, rolling, combine, at, last, fmt } from '../data.js';
import { table } from '../ui.js';
import { C } from './common.js';
import { pct, gbn } from './ukeconomy.js';

const BOE = 'Bank of England', ONS = 'Office for National Statistics', MOJ = 'Ministry of Justice, England and Wales', P0 = pct(0), P1 = pct(1), P2 = pct(2), Y = 365.25 * 864e5;
const NAMES = { ENG: 'England', WAL: 'Wales', NE: 'North East', NW: 'North West', YH: 'Yorkshire and the Humber', EM: 'East Midlands', WM: 'West Midlands', EE: 'East of England', LON: 'London', SE: 'South East', SW: 'South West' };
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const bn = (v) => gbn(v); // the chart passes a second argument, which must not become the number of decimals
const pounds = (v) => `£${Math.round(v).toLocaleString('en-US')}`, k = (v) => `£${(v / 1000).toFixed(0)}k`, n0 = (v) => Math.round(v).toLocaleString('en-US'), thou = (v) => `${(v / 1000).toFixed(0)}k`, x1 = (v) => `${v.toFixed(1)}×`;
const pts = (o) => Object.entries(o).sort().map(([d, v]) => [T(d), v]), yrs = (o) => Object.entries(o).sort().map(([y, v]) => [Date.UTC(+y, 0, 1), v]);
const TERM = 25;
// what a loan costs a month when it is paid off in equal payments over 25 years
const monthly = (loan, rate) => { const m = rate / 1200; return m ? (loan * m) / (1 - (1 + m) ** (-12 * TERM)) : loan / (12 * TERM); };
const later = (p, years) => p.map(([t, v]) => { const d = new Date(t); return [Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), 1), v]; });

export function mortgagePage(s, bank, u, M) {
  const m = (id, f = 1) => S(M, id, f), q = M.courts.quarter, A = M.afford;
  const newRate = s('RMORTNEW'), all = s('RMORT'), buy = m('NBUY'), remo = m('NREMO');
  const loan = combine(rolling(m('BUYVAL'), 12), [rolling(m('BUYRAW'), 12)], (a, b) => (a * 1e6) / b, 0); // a year's loans, so the season does not show
  const cost = combine(loan, [newRate], monthly, 2), pay = S(u, 'MEDPAY'), burden = combine(cost, [pay], (a, b) => (a / b) * 100, 3);
  const f5 = m('F5'), old5 = later(f5, 5).filter(([t]) => t <= last(f5)[0]), f2 = m('F2'), old2 = later(f2, 2).filter(([t]) => t <= last(f2)[0]);
  const now5 = last(f5)[1], was5 = last(old5)[1], more = monthly(1e5, now5) - monthly(1e5, was5);
  const taken = pts(q.taken), claims = pts(q.claims), y4 = (p) => rolling(p, 4);
  const ratio = (a) => yrs(A.ratio[a]), ry = Object.keys(A.ratio.EW).sort(), y1 = ry[ry.length - 1], y0 = ry[0];
  const peak = (p) => p.reduce((a, b) => (b[1] > a[1] ? b : a)), py = peak(yrs(M.courts.year.claims)), c4 = last(y4(claims)), t4 = last(y4(taken));
  const rows = Object.keys(NAMES).filter((a) => a !== 'ENG' && A.ratio[a]).map((a) => ({ a, price: A.price[a][y1], pay: A.pay[a][y1], r: A.ratio[a][y1], r0: A.ratio[a][y0], c: M.courts.area[a] })).sort((x, z) => z.r - x.r);
  const qn = (t) => fmt.quarter(t);
  return {
    pick: [0, 7],
    tiles: [[buy, 'Loans agreed to buy a home', n0, 'the month'], [newRate, 'Average rate on new mortgages', P2, 'month average'], [cost, 'Monthly cost of the average new loan', pounds, `over ${TERM} years, calculated`]],
    groups: [
      ['New lending', 'Lenders agree a loan some weeks before the money is paid out, so approvals move first.', [
        chart('Mortgages agreed, a month', `${BOE}, seasonally adjusted`, 'm', thou, [line('To buy a home', buy), line('To move a loan to a new lender', remo, C.accent), line('Other', m('NOTHER'), C.ref)], { zero: true, tipFmt: n0 }),
        chart('Paid out and paid back, a month', `${BOE}, three-month average, calculated`, 'm', bn, [line('New lending', rolling(m('GROSS', 1e-3), 3).map(([t, v]) => [t, v / 3])), line('Repayments', rolling(combine(m('GROSS', 1e-3), [m('NET', 1e-3)], (a, b) => a - b, 3), 3).map(([t, v]) => [t, v / 3]), C.accent)], { zero: true, tipFmt: (v) => gbn(v, 1) }),
        chart('Average loan agreed to buy a home', `${BOE}, last 12 months, calculated`, 'm', k, [line('Average loan', loan)], { zero: true, tipFmt: pounds }),
        chart('Buying a home as a share of loans agreed', `${BOE}, last 12 months, calculated`, 'm', P0, [line('To buy a home', combine(rolling(buy, 12), [rolling(remo, 12), rolling(m('NOTHER'), 12)], (a, b, c) => (a / (a + b + c)) * 100, 3))], { tipFmt: P1 }),
      ]],
      ['What a new loan charges', 'Rates that lenders advertise, for a loan of three quarters of the home\'s price unless it says otherwise. Most UK loans are fixed for two or five years, then move to a higher rate unless the owner takes a new deal.', [
        chart('Fixed for two, five and ten years', `${BOE}, end of month`, 'm', P1, [line('Two years', f2, C.accent), line('Five years', f5), line('Ten years', m('F10'), C.s3), line('Bank Rate', bank, C.ref, { dash: true })], { tipFmt: P2, zero: true }),
        chart('Two-year fix, by size of deposit', `${BOE}, end of month`, 'm', P1, [line('5% deposit', m('F2D5'), C.accent), line('10% deposit', m('F2D10'), C.s3), line('25% deposit', f2), line('40% deposit', m('F2D40'), C.ok)], { tipFmt: P2, zero: true }),
        chart('Rate once the fixed term ends, and the rate on a two-year fix', `${BOE}, end of month`, 'm', P1, [line('After the fixed term ends', m('REVERT'), C.accent), line('Two-year fix', f2)], { tipFmt: P2, zero: true }),
        chart('A home to live in or to let, two-year fix', `${BOE}, end of month`, 'm', P1, [line('To let', m('LET2'), C.accent), line('To live in', f2)], { tipFmt: P2, zero: true }),
      ]],
      ['When the fixed term runs out', `A five-year fix taken five years ago charged ${P2(was5)}. A new one now charges ${P2(now5)}. On every £100,000 paid off over ${TERM} years that is ${pounds(Math.abs(more))} a month ${more >= 0 ? 'more' : 'less'}.`, [
        chart('Five-year fix: the deal running out and the one replacing it', `${BOE}, calculated`, 'm', P1, [line('Rate taken five years before', old5), line('Rate on a new deal', f5, C.accent)], { tipFmt: P2, zero: true }),
        chart('Two-year fix: the deal running out and the one replacing it', `${BOE}, calculated`, 'm', P1, [line('Rate taken two years before', old2), line('Rate on a new deal', f2, C.accent)], { tipFmt: P2, zero: true }),
        chart('New mortgage rate minus the average on all mortgages', `${BOE}, calculated`, 'm', (v) => `${v.toFixed(1)} pts`, [line('New minus all', combine(newRate, [all], (a, b) => a - b, 3))], { zero: true, tipFmt: (v) => `${v.toFixed(2)} pts` }),
        chart('Average rate on all loans: fixed and variable', `${BOE}, banks, average of the month`, 'm', P1, [line('Variable', m('OLDFLOAT'), C.accent), line('Fixed', m('OLDFIX'))], { tipFmt: P2, zero: true }),
      ]],
      ['What it costs, against pay', `The average new loan paid off over ${TERM} years at the average rate on new mortgages, which this site calculates. Pay is the middle monthly pay of employees across the UK before tax.`, [
        chart('Monthly payment on the average new loan', `${BOE}, calculated`, 'm', pounds, [line('Monthly payment', cost, C.accent)], { zero: true }),
        chart('That payment as a share of one person\'s pay', `${BOE} and HM Revenue & Customs, calculated`, 'm', P0, [line('Share of middle pay before tax', burden, C.accent)], { zero: true, tipFmt: P1 }),
        chart('House price as a multiple of yearly pay', `${ONS}, middle price over middle full-time pay`, 'y', (v) => `${v.toFixed(0)}×`, [line('England', ratio('ENG')), line('Wales', ratio('WAL'), C.ok), line('London', ratio('LON'), C.accent), line('North East', ratio('NE'), C.s3)], { zero: true, full: true, tipFmt: x1 }),
        chart('Middle house price and ten years of middle pay', `${ONS}, England and Wales, calculated`, 'y', k, [line('Middle house price', yrs(A.price.EW), C.accent), line('Ten years of full-time pay', yrs(A.pay.EW).map(([t, v]) => [t, v * 10]))], { zero: true, full: true, tipFmt: pounds }),
      ]],
      ['Homes taken back', `A lender goes to court when a borrower falls far behind. Most cases end before anyone loses the home. In the year to ${qn(c4[0])} lenders in England and Wales started ${n0(c4[1])} cases and bailiffs took back ${n0(t4[1])} homes. The most cases in a calendar year since 1987 was ${n0(py[1])}, in ${new Date(py[0]).getUTCFullYear()}.`, [
        chart('Court cases started by mortgage lenders, a year', MOJ, 'y', thou, [line('Cases started', yrs(M.courts.year.claims), C.s1, { type: 'bar' })], { full: true, zero: true, tipFmt: n0 }),
        chart('Cases, court orders and homes taken back, a quarter', MOJ, 'q', thou, [line('Cases started', claims), line('Orders to leave, some suspended', combine(pts(q.orders), [pts(q.suspended)], (a, b) => a + b, 0), C.s3), line('Homes taken back by bailiffs', taken, C.accent)], { zero: true, tipFmt: n0 }),
        chart('Homes taken back by bailiffs, last four quarters', `${MOJ}, calculated`, 'q', thou, [line('Homes taken back', y4(taken), C.accent)], { zero: true, tipFmt: n0 }),
        chart('Weeks from the first court paper to losing the home', `${MOJ}, middle case`, 'q', (v) => v.toFixed(0), [line('Weeks', pts(M.courts.wait))], { zero: true }),
      ]],
      ['Region by region', `The middle house price and middle full-time yearly pay in ${y1}, and court cases by mortgage lenders in the four quarters to ${qn(c4[0])}. Highest price against pay first.`, [], [
        table([{ label: 'Region', get: (r) => NAMES[r.a] }, { label: 'House price', num: true, get: (r) => pounds(r.price) }, { label: 'Yearly pay', num: true, get: (r) => pounds(r.pay) }, { label: 'Price over pay', num: true, get: (r) => x1(r.r) }, { label: `In ${y0}`, num: true, get: (r) => x1(r.r0) },
          { label: 'Court cases', num: true, get: (r) => (r.c ? n0(r.c.claims) : 'n/a') }, { label: 'Homes taken back', num: true, get: (r) => (r.c ? n0(r.c.taken) : 'n/a') }], rows),
      ]],
    ],
    note: 'Advertised rates are averages across lenders at the end of the month; the average rate on new mortgages is what lenders really charged, weighted by the size of the loans. The average loan counts loans agreed, some of which are never taken up. Prices, pay and court figures are for England and Wales only: Scotland and Northern Ireland have their own courts and publish on another basis. Pay by region is that of people who work there, wherever they live. Bailiff figures leave out homes that owners hand back without a court visit. Between March 2020 and April 2021 lenders paused taking homes back, and bailiffs were stopped from visiting for part of that time, so those quarters are close to zero. The time taken is left out for quarters with fewer than 50 homes taken back. The US page also shows credit scores, refusals, late payments and lending by state. The UK figures on late payments are in a workbook of the Bank of England and the Financial Conduct Authority whose terms do not allow open reuse, and lenders\' credit scores and refusals are not published.',
  };
}
