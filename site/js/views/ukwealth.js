// United Kingdom, Banking, Household wealth: what households own and owe. Data: scripts/uk_wealth.py, from the Office for National Statistics.
// Money is stored in millions of pounds and shown in billions or trillions.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load, S, T, rolling, combine, last, fmt } from '../data.js';
import { section, failed, panel, panels, note, table, seg, control, select } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';

const ONS = 'Office for National Statistics', P0 = pct(0), P1 = pct(1), Q4 = 9; // Q4: October, the month a fourth quarter starts
const tn = (d) => (v) => `£${v.toFixed(d)}tn`, times = (d) => (v) => `${v.toFixed(d)}×`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, full: true, ...more });
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3), minus = (a, ...b) => combine(a, b, (x, ...y) => x - y.reduce((p, q) => p + q, 0), 3);
const KINDS = [['land', 'Land, mostly under homes', C.s1], ['homes', 'Home buildings', C.s2], ['ins', 'Pensions and life insurance', C.accent], ['dep', 'Cash and deposits', C.s3], ['eq', 'Shares, funds and own businesses', C.s4], ['other', 'Everything else', C.ref]];

export async function wealth(root, params, setParam, isCurrent) {
  let D;
  try { D = await load('uk_wealth.json'); } catch (e) { root.append(failed('UK household wealth', e)); return; }
  if (!isCurrent()) return;
  const s = (id, k = 1e-6) => S(D, id, k);
  // yearly, from the National Balance Sheet
  const net = s('YNET'), phys = s('YPHYS'), fin = s('YFIN'), assets = combine(phys, [fin], (a, b) => a + b, 3), debts = s('YDEBTS');
  const A = { land: s('YLAND'), homes: s('YHOMES'), ins: s('YINS'), dep: s('YDEP'), eq: s('YEQUITY') };
  A.other = combine(assets, Object.values(A), (t, ...x) => t - x.reduce((p, q) => p + q, 0), 3);
  const V = Object.fromEntries(Object.entries({ ...A, total: assets }).map(([k, p]) => [k, new Map(p.map(([t, v]) => [new Date(t).getUTCFullYear(), v]))]));
  const years = assets.map(([t]) => new Date(t).getUTCFullYear()), y0 = years[0], y1 = years[years.length - 1], sh = (k, y) => (V[k].get(y) / V.total.get(y)) * 100;
  // quarterly, from the UK Economic Accounts
  const income = rolling(s('INCOME'), 4), qfin = s('FIN'), loans = s('LOANS'), mort = s('MORTGAGES'), otherLoans = minus(loans, mort), qdebt = s('DEBTS');
  const eq = s('EQUITY'), funds = combine(s('FUNDSUK'), [s('FUNDSROW')], (a, b) => a + b, 3);
  const listed = s('LISTED').filter((p) => p[1] > 0); // split out from 1990
  const foreign = s('FOREIGN'), own = minus(eq, listed, foreign, funds);
  const saving = S(D, 'SAVING'), yearInc = income.filter(([t]) => new Date(t).getUTCMonth() === Q4).map(([t, v]) => [Date.UTC(new Date(t).getUTCFullYear(), 0, 1), v]);
  const mult = combine(net, [yearInc], (a, b) => a / b, 3), gearing = share(debts, assets), loanInc = share(loans, income), avg = (p, a, b) => { const x = p.filter(([t]) => t >= T(`${a}-01-01`) && t < T(`${b + 1}-01-01`)).map((q) => q[1]); return x.reduce((m, v) => m + v, 0) / x.length; };

  root.append(tileRow([[net, 'Household net worth', tn(1), 'end of year'], [mult, 'Net worth as a multiple of a year\'s disposable income (calculated)', times(2), 'end of year'], [gearing, 'Debts as a share of what households own (calculated)', P1, 'end of year'],
    [share(combine(A.land, [A.homes], (a, b) => a + b, 3), assets), 'Homes and land as a share of what households own (calculated)', P1, 'end of year'], [qfin, 'Money, pensions and investments', tn(2), 'end of quarter'], [saving, 'Share of disposable income saved', P1, 'quarter']]));

  const N = Object.fromEntries(KINDS.map(([k, n]) => [k, n.toLowerCase()])), moves = KINDS.filter(([k]) => k !== 'other').map(([k]) => [k, sh(k, y1) - sh(k, y0)]).sort((a, b) => b[1] - a[1]), up = moves[0], dn = moves[moves.length - 1], pk = loanInc.reduce((m, p) => (p[1] > m[1] ? p : m)), hi = mult.reduce((m, p) => (p[1] > m[1] ? p : m)), yr = (t) => new Date(t).getUTCFullYear();
  root.append(...section('What the numbers say', 'Written from the latest data each time the page updates.', h('ul', { class: 'insights' }, ...[
    `Households in the UK owned ${tn(1)(last(assets)[1])} at the end of ${y1} and owed ${tn(1)(last(debts)[1])}, which leaves ${tn(1)(last(net)[1])} of net worth. At the end of ${y0} it was ${tn(1)(net[0][1])}, not adjusted for inflation.`,
    `Since ${y0} the biggest gain in share has been ${N[up[0]]} (${sg(up[1], 1, '')} points, to ${P1(sh(up[0], y1))} of what households own). The biggest fall has been ${N[dn[0]]} (${sg(dn[1], 1, '')} points, to ${P1(sh(dn[0], y1))}).`,
    `Net worth was ${last(mult)[1].toFixed(1)} times a year's disposable income at the end of ${y1}${last(mult)[0] === hi[0] ? ', the most since the figures begin' : `, against a high of ${hi[1].toFixed(1)} in ${yr(hi[0])}`}.`,
    `Mortgages and other loans came to ${P0(last(loanInc)[1])} of a year's disposable income in ${fmt.quarter(last(loanInc)[0])}, against a high of ${P0(pk[1])} in ${fmt.quarter(pk[0])}.`,
    `Households saved ${P1(last(saving)[1])} of their disposable income in ${fmt.quarter(last(saving)[0])}, against an average of ${P1(avg(saving, 2010, 2019))} in the 2010s and ${P1(avg(saving, 1990, 1999))} in the 1990s.`,
  ].map((t) => h('li', {}, t)))));

  let mode = params.get('m') === 'gbp' ? 'gbp' : 'share';
  const mix = panel('What households own, by kind', `${ONS}, end of each year`);
  mix.head.after(legend(KINDS.map(([, name, color]) => ({ name, color, box: true }))));
  mix.body.classList.add('tall');
  const drawMix = () => barChart(mix.body, { cats: years.map(String), stacked: true, label: 'What UK households own, by kind', yFmt: mode === 'share' ? P0 : tn(0),
    series: KINDS.map(([k, name, color]) => ({ name, color, values: Object.fromEntries(years.map((y) => [y, mode === 'share' ? sh(k, y) * 0.99999 : V[k].get(y)])) })) }); // 0.99999: rounding must not push the stack past 100%
  root.append(controls(control('Show', seg([['share', 'Share of the total'], ['gbp', '£ trillions']], mode, (v) => { mode = v; setParam('m', v === 'share' ? null : v); drawMix(); }, 'Show'))), panels(1, mix.node));
  drawMix();

  const past = years.slice(0, -1);
  let base = past.includes(+params.get('b')) ? +params.get('b') : y0;
  const box = h('div');
  const drawCmp = () => box.replaceChildren(table([
    { label: 'Kind', get: (r) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${r[2]}` }), r[1]) },
    { label: `Share ${base}`, num: true, get: (r) => P1(sh(r[0], base)) }, { label: `Share ${y1}`, num: true, get: (r) => P1(sh(r[0], y1)) },
    { label: 'Change', num: true, get: (r) => sg(sh(r[0], y1) - sh(r[0], base), 1, ' pts') },
    { label: `£ ${base}`, num: true, get: (r) => tn(2)(V[r[0]].get(base)) }, { label: `£ ${y1}`, num: true, get: (r) => tn(2)(V[r[0]].get(y1)) },
    { label: 'Growth a year', num: true, get: (r) => `${sg(((V[r[0]].get(y1) / V[r[0]].get(base)) ** (1 / (y1 - base)) - 1) * 100, 1)}` },
  ], KINDS.slice().sort((a, b) => sh(b[0], y1) - sh(a[0], y1))));
  root.append(...section('Then and now', `Pick a year to compare with ${y1}. Shares and growth are calculated. Pounds are not adjusted for inflation.`,
    controls(control('Compare with', select(past.slice().reverse().map((y) => [String(y), String(y)]), String(base), (v) => { base = +v; setParam('b', base === y0 ? null : v); drawCmp(); }, 'Compare with'))), box));
  drawCmp();

  const groups = [
    ['Wealth and debt over time', `Net worth and property are yearly, since ${y0}. Debts are quarterly, since ${yr(qdebt[0][0])}.`, [
      chart('Net worth', `${ONS}, end of year`, 'y', tn(0), [line('Net worth', net)], { tipFmt: tn(2), zero: true }),
      chart('Net worth as a multiple of a year\'s disposable income', `${ONS}, calculated`, 'y', times(1), [line('Net worth ÷ disposable income', mult, C.accent)], { tipFmt: times(2) }),
      chart('What households owe', `${ONS}, end of quarter`, 'q', tn(1), [line('Mortgages', mort), line('Other loans, student loans included (calculated)', otherLoans, C.accent), line('Bills and other amounts due (calculated)', minus(qdebt, loans), C.s3)], { tipFmt: tn(2), zero: true }),
      chart('Loans, % of a year\'s disposable income', `${ONS}, calculated`, 'q', P0, [line('All loans', loanInc, C.accent), line('Mortgages', share(mort, income))], { tipFmt: P1, zero: true }),
      chart('Debts, % of what households own', `${ONS}, calculated`, 'y', P0, [line('Debts ÷ assets', gearing, C.accent)], { tipFmt: P1, zero: true }),
      chart('Share of disposable income saved', `${ONS}, seasonally adjusted`, 'q', P0, [line('Households\' saving ratio', saving)], { tipFmt: P1, zero: true }),
    ]],
    ['Money, pensions and investments', 'What households hold apart from homes and other goods, each quarter.', [
      chart('Pensions, deposits, shares and life insurance', `${ONS}, end of quarter`, 'q', tn(1), [line('Workplace and personal pensions', s('PENSIONS'), C.accent), line('Cash and deposits', s('DEPOSITS'), C.s3), line('Shares, funds and own businesses', eq), line('Life insurance and annuities', s('LIFE'), C.ref)], { tipFmt: tn(2), zero: true }),
      chart('Shares and funds, by kind', `${ONS}, end of quarter`, 'q', tn(1), [line('Own businesses and other unlisted UK shares (calculated)', own, C.ref), line('Investment funds', funds, C.accent), line('UK shares on a stock exchange', listed), line('Foreign shares', foreign, C.s3)], { tipFmt: tn(2), zero: true }),
      chart('Shares, funds and own businesses, % of money, pensions and investments', `${ONS}, calculated`, 'q', P0, [line('All shares and funds held directly', share(eq, qfin)), line('Listed UK shares, foreign shares and funds', share(minus(eq, own), qfin), C.accent)], { tipFmt: P1, zero: true }),
      chart('Deposits and pensions, % of money, pensions and investments', `${ONS}, calculated`, 'q', P0, [line('Pensions', share(s('PENSIONS'), qfin), C.accent), line('Cash and deposits', share(s('DEPOSITS'), qfin), C.s3)], { tipFmt: P1, zero: true }),
    ]],
  ];
  for (const [title, about, specs] of groups) root.append(...section(title, about, chartGrid(specs, null).node));
  const cp = combinePanel(groups.flatMap((g) => g[2]), null, { pick: [0, 1] });
  if (cp) root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node));
  root.append(note('Source: Office for National Statistics, UK Economic Accounts (quarterly) and National Balance Sheet, table 9.11 (yearly). Both count households alone, while the US page also counts charities and universities, which the Federal Reserve does not separate each quarter. Property is at market value. The statistics office splits it into the land and the buildings on it, so a home\'s price is shared between the first two lines. Pensions are what schemes have promised or saved. The value of a promised pension falls when long-term interest rates rise, which is why the total dropped so sharply in 2022, without anyone\'s pension being cut. The State Pension and the pensions the government pays from taxes, such as those of nurses, teachers and civil servants, are not counted. "Everything else" is money owed to households, bonds, vehicles used for work and other small items; cars and household goods are left out. The two sources are revised at different times, so year-end figures can differ slightly. The US page also counts the shares held inside pensions and funds; the statistics office does not publish that split for households, so only shares held directly are shown.'));
}
