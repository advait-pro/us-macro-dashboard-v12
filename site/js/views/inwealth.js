// India, Banking, Household wealth: the money and investments households hold and what they owe. Data: scripts/india_wealth.py, from Reserve Bank of India
// Bulletin tables 52(a) and 52(b) and the statistics ministry's survey of 2019. Money is in billions of rupees; survey figures are rupees per household.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load, combine, last, fmt } from '../data.js';
import { section, failed, panel, panels, note, table, seg, control, select } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, pts } from './ukeconomy.js';
import { RBI, MOSPI, inr, rs, line, chart, tileRow } from './ineconomy.js';
import { sg } from './regions.js';

const P0 = pct(0), P1 = pct(1), rupee = (v) => inr(v), BT = `${RBI}, Bulletin`;
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3), minus = (a, b) => combine(a, [b], (x, y) => x - y, 3), plus = (...p) => p.slice(1).reduce((a, b) => combine(a, [b], (x, y) => x + y, 3), p[0]);
const KINDS = [['dep', 'Deposits', C.s1], ['equity', 'Shares', C.accent], ['life', 'Life insurance', C.s3], ['funds', 'Mutual funds', C.s2], ['cash', 'Cash', C.ok], ['gov', 'Small savings schemes and PPF', C.s4], ['pension', 'Pension funds', 'var(--ind-fin)'], ['rest', 'Bonds and other investments', C.ref]];

export async function wealth(root, params, setParam, isCurrent) {
  let D;
  try { D = await load('in_wealth.json'); } catch (e) { root.append(failed('India household wealth', e)); return; }
  if (!isCurrent()) return;
  const of = (o) => pts(Object.entries(o || {}).sort()), s = (k) => of(D.stock[k]), f = (k) => of(D.flow[k]);
  const all = s('all'), debt = s('debt'), net = minus(all, debt);
  const K = { dep: plus(s('dep'), s('otherdep')), equity: s('equity'), life: s('life'), funds: s('funds'), cash: s('cash'), gov: plus(s('small'), s('ppf')), pension: s('pension'), rest: minus(minus(s('inv'), s('funds')), s('equity')) };
  const mkt = share(plus(K.equity, K.funds), all), yearNet = Object.entries(D.year.netgdp).sort().map(([y, v]) => [Date.UTC(+y.slice(0, 4), 9, 1), v]);
  const n = all.length - 1, val = (k, i) => K[k][i][1], sh = (k, i) => (val(k, i) / all[i][1]) * 100, q = (i) => fmt.month(all[i][0]);

  root.append(tileRow([[all, 'Money and investments', rupee, 'end of quarter'], [debt, 'Debts', rupee, 'end of quarter'], [net, 'Money and investments less debts (calculated)', rupee, 'end of quarter'],
    [share(debt, all), 'Debts, share of money and investments (calculated)', P1, 'end of quarter'], [mkt, 'Shares and mutual funds, share of money and investments (calculated)', P1, 'end of quarter'], [yearNet, 'New financial saving less new debt, share of GDP', P1, 'financial year']]));

  const moves = KINDS.filter(([k]) => k !== 'rest').map(([k, name]) => ({ name: name.replace(/^(?!PPF)./, (c) => c.toLowerCase()), k, d: sh(k, n) - sh(k, 0) })).sort((a, b) => b.d - a.d), up = moves[0], dn = moves[moves.length - 1];
  const dg = s('debtgdp'), ag = s('allgdp'), hiM = mkt.reduce((a, b) => (b[1] > a[1] ? b : a)), V = D.survey, prop = (a) => a.land + a.buildings;
  root.append(...section('What the numbers say', 'Written from the latest data each time the page updates.', h('ul', { class: 'insights' }, ...[
    `Indian households held ${inr(last(all)[1])} in money and investments at the end of ${q(n)}, or ${P0(last(ag)[1])} of GDP, and owed ${inr(last(debt)[1])}, or ${P0(last(dg)[1])} of GDP. Homes, land and gold are not in these figures.`,
    `Since ${q(0)} debts have grown ${P0((last(debt)[1] / debt[0][1] - 1) * 100)} and money and investments ${P0((last(all)[1] / all[0][1] - 1) * 100)}, before inflation.`,
    `Over that time the biggest gain in share has been ${up.name} (${sg(up.d, 1, '')} points, to ${P1(sh(up.k, n))}), and the biggest fall ${dn.name} (${sg(dn.d, 1, '')} points, to ${P1(sh(dn.k, n))}).`,
    `Shares and mutual funds are ${P1(last(mkt)[1])} of the total${last(mkt)[0] === hiM[0] ? ', the most in these figures' : `, against a high of ${P1(hiM[1])} in ${fmt.month(hiM[0])}`}. Their value moves with the stock market, so this can change without anyone buying or selling.`,
    V && `When the statistics ministry last asked, in 2019, land and buildings were ${prop(V.rural)}% of what a rural household owned and ${prop(V.urban)}% of what an urban one did.`,
  ].filter(Boolean).map((t) => h('li', {}, t)))));

  let mode = params.get('m') === 'inr' ? 'inr' : 'share';
  const cats = all.map((p, i) => q(i)), mix = panel('Money and investments, by kind', `${BT}, end of quarter`);
  mix.head.after(legend(KINDS.map(([, name, color]) => ({ name, color, box: true }))));
  mix.body.classList.add('tall');
  const drawMix = () => barChart(mix.body, { cats, stacked: true, label: 'What Indian households hold, by kind', yFmt: mode === 'share' ? P0 : (v) => `₹${v.toFixed(0)}T`,
    series: KINDS.map(([k, name, color]) => ({ name, color, values: Object.fromEntries(cats.map((c, i) => [c, mode === 'share' ? sh(k, i) * 0.99999 : val(k, i) / 1000])) })) }); // 0.99999: rounding must not push the stack past 100%
  root.append(controls(control('Show', seg([['share', 'Share of the total'], ['inr', '₹ trillions']], mode, (v) => { mode = v; setParam('m', v === 'share' ? null : v); drawMix(); }, 'Show'))), panels(1, mix.node));
  drawMix();

  const key = (i) => new Date(all[i][0]).toISOString().slice(0, 7), at = all.findIndex((p, i) => key(i) === params.get('b') && i < n);
  let base = Math.max(0, at);
  const box = h('div');
  const drawCmp = () => box.replaceChildren(table([
    { label: 'Kind', get: (r) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${r[2]}` }), r[1]) },
    { label: `Share ${q(base)}`, num: true, get: (r) => P1(sh(r[0], base)) }, { label: `Share ${q(n)}`, num: true, get: (r) => P1(sh(r[0], n)) }, { label: 'Change', num: true, get: (r) => sg(sh(r[0], n) - sh(r[0], base), 1, ' pts') },
    { label: q(base), num: true, get: (r) => inr(val(r[0], base), 1) }, { label: q(n), num: true, get: (r) => inr(val(r[0], n), 1) }, { label: 'Growth', num: true, get: (r) => sg((val(r[0], n) / val(r[0], base) - 1) * 100, 0) },
  ], KINDS.slice().sort((a, b) => sh(b[0], n) - sh(a[0], n))));
  root.append(...section('Then and now', `Pick a quarter to compare with ${q(n)}. Shares and growth are calculated, before inflation. PPF is the Public Provident Fund, a tax-free long-term savings account.`,
    controls(control('Compare with', select(cats.slice(0, -1).map((c, i) => [key(i), c]).reverse(), key(base), (v) => { base = all.findIndex((p, i) => key(i) === v); setParam('b', base ? v : null); drawCmp(); }, 'Compare with'))), box));
  drawCmp();

  const z = { zero: true, full: true }, T1 = { ...z, tipFmt: (v) => inr(v, 1) }, z1 = { ...z, tipFmt: P1 };
  const groups = [
    ['What households own and owe', `Every quarter since ${q(0)}. ₹1 trillion is ₹1 lakh crore.`, [
      chart('Money and investments, and debts', BT, 'q', rupee, [line('Money and investments', all), line('Debts', debt, C.accent)], T1),
      chart('Money and investments, and debts, % of GDP', BT, 'q', P0, [line('Money and investments', ag), line('Debts', dg, C.accent)], z1),
      chart('Who households owe', BT, 'q', rupee, [line('Banks', s('bank')), line('Non-bank finance companies', s('nbfc'), C.accent), line('Housing finance companies', s('hfc'), C.s3)], T1),
      chart('Shares and mutual funds, % of money and investments', `${BT}, calculated`, 'q', P0, [line('Shares and mutual funds', mkt, C.accent), line('Deposits', share(K.dep, all))], z1),
    ]],
    ['What they add each quarter', 'New money put in or borrowed in the quarter, leaving out changes in prices. The quarter to March is usually the largest, as the tax year ends.', [
      chart('New financial saving and new debt, % of GDP', BT, 'q', P0, [line('New financial saving', f('allgdp')), line('New debt', f('debtgdp'), C.accent), line('Saving less debt', f('netgdp'), C.s3)], z1),
      chart('New saving by kind', BT, 'q', rupee, [line('Bank deposits', f('dep')), line('Provident and pension funds', f('pension'), C.s3), line('Life insurance', f('life'), C.ref), line('Mutual funds', f('funds'), C.accent)], T1),
    ]],
  ];
  for (const [title, about, specs] of groups) root.append(...section(title, about, chartGrid(specs, null).node));
  if (V) {
    const row = (name, k) => ({ name, get: (a) => [rs(Math.round((a.assets * a[k]) / 1e5) * 1000), `${a[k]}%`] });
    const rows = [row('Land', 'land'), row('Buildings', 'buildings'), row('Deposits', 'deposits'), row('Vehicles, animals, tools, shares and other', 'other'), { name: 'Everything owned', get: (a) => [rs(a.assets), '100%'] }, { name: 'Debts', get: (a) => [rs(a.debt), P1((a.debt / a.assets) * 100)] }, { name: 'Households in debt', get: (a) => ['', P1(a.indebted)] }];
    root.append(...section('Homes and land', 'The average household on June 30, 2018, from a survey of about 116,000 homes held in 2019. No newer round has been published. The rupees for each kind are calculated from rounded shares.',
      table([{ label: 'Per household', get: (r) => r.name }, ...[['rural', 'Villages'], ['urban', 'Cities and towns']].flatMap(([k, name]) => [{ label: name, num: true, get: (r) => r.get(V[k])[0] }, { label: 'Share', num: true, get: (r) => r.get(V[k])[1] }])], rows)));
  }
  const cp = combinePanel(groups.flatMap((g) => g[2]), null, { pick: [0, 1] });
  if (cp) root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node));
  root.append(note(`Source: ${RBI}, Bulletin tables 52(a) and 52(b), and ${MOSPI}, All India Debt and Investment Survey, 2019. The US and UK pages show net worth with homes and land included. India publishes no regular figure for those, so this page cannot show net worth; the survey is the nearest official substitute, and it asks people what they own and does not add up to the Reserve Bank's totals. Households include small businesses that are not companies. In July 2023 the largest housing finance company merged into its bank, HDFC, which moved its loans and deposits from one line to another. The Bank for International Settlements puts Indian household debt a few points of GDP higher than the Reserve Bank does.`));
}
