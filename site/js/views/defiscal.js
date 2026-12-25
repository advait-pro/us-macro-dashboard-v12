// Germany: public finances and debt. Data: site/data/de_public.json (Eurostat, the Bundesbank, the BIS, and the federal
// budget as the Federal Court of Audit reports it to parliament) and de.json, built by scripts/de.py and de_site.py.
import { h, legend } from '../charts.js';
import { load, T, fmt, last, at, rolling, ratio } from '../data.js';
import { viewHead, section, failed, panel, panels, note, control, seg, table, readingCell } from '../ui.js';
import { controls, rangeControl, C } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';

const H = 'Public finances and debt', ES = 'Eurostat', BB = 'Bundesbank', AUDIT = 'Federal Court of Audit';
const MIXC = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)', 'var(--series-2)', '#8a6fb0', '#c08a3e', '#5f9ea0', 'var(--color-neutral-400, #9aa3ad)'];
const neg = (v) => (v < 0 ? '−' : '');
const bn = (v) => (Math.abs(v) >= 1000 ? `${neg(v)}€${(Math.abs(v) / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 2)}T` : `${neg(v)}€${fmt.num(Math.abs(v), Math.abs(v) < 10 && Math.abs(v) > 0 ? 1 : 0)}B`);
const b1 = (v) => (Math.abs(v) >= 1000 ? bn(v) : `${neg(v)}€${Math.abs(v).toFixed(1)}B`);
const P0 = (v) => `${neg(v)}${Math.abs(v).toFixed(0)}%`, P1 = (v) => `${neg(v)}${Math.abs(v).toFixed(1)}%`;
const S = (a, k = 1) => (a || []).map(([d, v]) => [T(d), v * k]);
const Y = (o) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y, 6, 1), o[y]]);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const bars = (name, points, color = C.s1, more = {}) => line(name, points, color, { type: 'bar', ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const level = (points, v, name) => line(name, points.map(([t]) => [t, v]), C.ref, { dash: true, ref: true });
const a = (url, t) => h('a', { href: url, target: '_blank', rel: 'noopener' }, t);

const SUBS = [['budget', 'Budget'], ['mix', 'Revenue and spending mix'], ['plan', 'Budgeted vs actual'], ['debt', 'Debt'], ['brake', 'Debt brake and special funds']];
const INTRO = {
  budget: 'What German governments collect, spend and borrow. Figures cover the federal government, the 16 states, the towns and social insurance together.',
  mix: 'What German governments collect and spend, by category, over the last ten full years, and how the main purposes have moved since 1995.',
  plan: 'What each federal budget planned, the changes parliament made during the year, and what actually happened. Hover a bar for its value.',
  debt: 'What German governments owe, who they owe it to, and how that compares with neighbours.',
  brake: 'Since 2011 the constitution has limited how much the federal government may borrow. In 2025 defence was partly exempted and a large investment fund was set up outside the limit.',
};

export const defiscal = { SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  let P, D;
  try { [P, D] = await Promise.all([load('de_public.json'), load('de.json')]); } catch (e) { root.append(viewHead(H, INTRO[sub]), failed('German public finances', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, INTRO[sub]));
  ({ budget, mix, plan, debt, brake })[sub](root, P, D, params, setParam);
} };

// ---------------------------------------------------------------- Budget
function budget(root, P, D, params, setParam) {
  const q = (who, k) => S(P.quarter[who][k]), y = (who, k) => S(P.year[who][k]).map(([t, v]) => [Date.UTC(new Date(t).getUTCFullYear(), 6, 1), v]);
  const bal = q('all', 'B9'), gdp12 = rolling(S(P.gdp), 4), r12 = (p) => rolling(p, 4), share = ratio(r12(bal), gdp12);
  const ye = y('all', 'B9'), [t1, v1] = last(ye), pct = Object.fromEntries(P.share.B9.map(([d, v]) => [d.slice(0, 4), v])), yr = new Date(t1).getUTCFullYear();
  const now = last(r12(bal)), was = at(r12(bal), now[0] - 365 * 864e5), word = (v) => (v < 0 ? 'deficit' : 'surplus');
  const N = P.budget, plan1 = Object.keys(N.plan.borrowing.bud).sort().pop();
  root.append(panels(3,
    readingCell({ label: `Last four quarters: ${word(now[1])}`, value: b1(Math.abs(now[1])), big: true, delta: was ? now[1] - was[1] : null, deltaText: was ? `${b1(Math.abs(was[1]))} ${word(was[1])} a year earlier` : null, when: `through ${fmt.quarter(now[0])}, ${P1(Math.abs(last(share)[1]))} of GDP` }),
    readingCell({ label: `Last full year: ${word(v1)}`, value: b1(Math.abs(v1)), big: true, when: `${yr}, ${P1(Math.abs(pct[yr]))} of GDP` }),
    readingCell({ label: `Federal budget for ${plan1}: planned borrowing`, value: b1(N.plan.borrowing.bud[plan1]), big: true, when: `on spending of ${b1(N.plan.spending.bud[plan1])}` })));
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const four = [['all', 'All levels', C.s1], ['federal', 'Federal', C.accent], ['states', 'States', C.s3], ['towns', 'Towns and districts', C.s2], ['social', 'Social insurance', C.ok]];
  const g1 = chartGrid([
    chart('Surplus or deficit by year', `${ES} (below zero is a deficit)`, 'y', bn, [bars('Surplus or deficit', ye)], { tipFmt: b1 }),
    chart('Surplus or deficit, last four quarters, % of GDP', `${ES}; the EU treaties set a limit of 3%`, 'q', P1, [line('Surplus or deficit / GDP', share), level(share, -3, 'EU limit')]),
    chart('Revenue and spending, last four quarters', ES, 'q', bn, [line('Spending', r12(q('all', 'TE')), C.accent), line('Revenue', r12(q('all', 'TR')))]),
    chart('Surplus or deficit by quarter', `${ES} (below zero is a deficit)`, 'q', bn, [bars('Surplus or deficit', bal)], { tipFmt: b1 }),
    chart('Revenue and spending, % of GDP', ES, 'y', P1, [line('Spending', S(P.share.TE), C.accent), line('Revenue', S(P.share.TR))]),
    chart('Interest and public investment, a year', ES, 'y', bn, [line('Public investment', y('all', 'P51G')), line('Interest paid', y('all', 'D41PAY'), C.accent)], { tipFmt: b1 }),
  ], rc.x0);
  const g2 = chartGrid([
    chart('Surplus or deficit by level of government, last four quarters', `${ES} (below zero is a deficit)`, 'q', bn, four.slice(1).map(([k, n, c]) => line(n, r12(q(k, 'B9')), c)), { span: true, tall: true, zero: true, tipFmt: b1 }),
    chart('Spending by level of government, last four quarters', ES, 'q', bn, four.slice(1).map(([k, n, c]) => line(n, r12(q(k, 'TE')), c))),
    chart('Public investment by level of government, a year', ES, 'y', bn, four.slice(1, 4).map(([k, n, c]) => line(n, y(k, 'P51G'), c)), { tipFmt: b1 }),
  ], rc.x0);
  grids.push(g1, g2);
  root.append(...section('Budget', 'Sums over four quarters remove the seasonal swings in tax payments.', g1.node),
    ...section('Who spends and who borrows', 'Pensions, health and unemployment insurance have their own budgets, and more than half of public investment is made by the states and towns. Money passed from one level to another is counted at both, so the levels add up to more than the total.', g2.node),
    note('Eurostat\'s national accounts, the figures used for the EU\'s budget rules. They include special funds such as the armed forces fund, so the federal deficit here differs from the federal budget on the "Budgeted vs actual" page.'));
}

// ---------------------------------------------------------------- Revenue and spending mix
function mix(root, P, D, params, setParam) {
  let mode = params.get('mode') === 'share' ? 'share' : 'eur';
  const boxes = [['Where the money comes from', P.revenue, 'Revenue'], ['Where it goes', P.spending, 'Spending']].map(([t, m, side]) => {
    const b = panel(t, ES, { chartCls: 'tall' }), names = Object.keys(m.rows), col = (i) => (names[i] === 'Everything else' ? MIXC[8] : MIXC[i]);
    b.head.after(legend(names.map((n, i) => ({ name: n, color: col(i), box: true }))));
    return { b, m, names, t, side, col };
  });
  const draw = () => boxes.forEach(({ b, m, names, t, col }) => barChart(b.body, { cats: m.years, stacked: true, label: t, yFmt: mode === 'share' ? P0 : bn,
    series: names.map((n, i) => ({ name: n, color: col(i), values: Object.fromEntries(m.years.map((y, j) => [y, mode === 'share' ? (m.rows[n][j] / m.total[j]) * 100 : m.rows[n][j]])) })) }));
  const tbl = ({ m, names }) => { const n = m.years.length - 1, [ya, yb] = [m.years[0], m.years[n]];
    const rows = names.map((k) => ({ k, a: m.rows[k][0], b: m.rows[k][n], sa: (m.rows[k][0] / m.total[0]) * 100, sb: (m.rows[k][n] / m.total[n]) * 100 }));
    return table([{ label: 'Category', get: (r) => r.k }, { label: `${ya}, €B`, num: true, get: (r) => fmt.num(r.a) }, { label: `${yb}, €B`, num: true, get: (r) => fmt.num(r.b) }, { label: `Share ${ya}`, num: true, get: (r) => P1(r.sa) }, { label: `Share ${yb}`, num: true, get: (r) => P1(r.sb) },
      { label: 'Share change', num: true, tone: (r) => (r.sb > r.sa ? 'up' : 'down'), get: (r) => `${fmt.signed(r.sb - r.sa)} pts` }], rows); };
  const U = P.purposepct, yy = (k, o = U) => S(o[k]);
  const g = chartGrid([
    chart('Defence, % of GDP', ES, 'y', P1, [line('Defence', yy('GF02'), C.accent)], { zero: true, full: true }),
    chart('Public investment and interest, % of GDP', ES, 'y', P1, [line('Public investment', yy('P51G', P.share)), line('Interest', yy('D41PAY', P.share), C.accent)], { zero: true, full: true }),
    chart('Pensions and benefits, % of GDP', ES, 'y', P1, [line('Pensions and benefits', yy('GF10')), line('of which old age', yy('GF1002'), C.accent)], { full: true }),
    chart('Health, education and the economy, % of GDP', ES, 'y', P1, [line('Health', yy('GF07')), line('Education', yy('GF09'), C.accent), line('Economy and transport', yy('GF04'), C.s3)], { full: true }),
  ], undefined);
  root.append(controls(control('Show', seg([['eur', '€ billions'], ['share', 'Share of total']], mode, (v) => { mode = v; setParam('mode', v === 'eur' ? null : v); draw(); }, 'Units'))), panels(2, ...boxes.map((x) => x.b.node)),
    ...section('How the mix changed: revenue', 'The latest full year against the first one shown.', tbl(boxes[0])), ...section('How the mix changed: spending', `Spending by purpose is published about a year later than revenue, so it ends in ${P.spending.years[P.spending.years.length - 1]}.`, tbl(boxes[1])),
    ...section('Three decades of spending', 'Each purpose as a share of GDP. The jump in economy and transport in 1995 is the debt of the agency that sold East Germany\'s state companies, which the government took over.', g.node),
    note('All levels of government together, including social insurance. Everything else in revenue is fees, sales, dividends and smaller taxes; in spending it is running costs, foreign aid, culture and payments to the EU. Energy duties include the renewable energy levy on power bills, which ended in July 2022. Defence is counted when equipment is delivered, so it runs behind the orders placed.'));
  draw();
}

// ---------------------------------------------------------------- Budgeted vs actual
function plan(root, P) {
  const N = P.budget, names = { revenue: 'Revenue', spending: 'Spending', borrowing: 'New borrowing' }, cols = [['bud', 'Budgeted', C.s2], ['revd', 'Revised', C.s1], ['act', 'Actual', C.accent]];
  const ys = Object.keys(N.plan.spending.bud).sort(), shown = ys.slice(-10);
  const ps = Object.keys(names).map((k) => { const b = panel(names[k], '€ billions'); b.head.after(legend(cols.map(([, n, c]) => ({ name: n, color: c, box: true }))));
    requestAnimationFrame(() => barChart(b.body, { cats: shown, label: names[k], yFmt: bn, series: cols.map(([c, n, color]) => ({ name: n, color, values: Object.fromEntries(shown.map((y) => [y, N.plan[k][c][y] ?? null])) })) })); return b.node; });
  const done = ys.filter((y) => N.plan.spending.act[y] != null).map((y) => ({ y, v: (k, c) => N.plan[k][c][y] }));
  const sg = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}€${Math.abs(v).toFixed(1)}B`, miss = (k) => (r) => { const x = r.v(k, 'act'), p = r.v(k, 'bud'), d = Math.round((x - p) * 10) / 10; return p ? `${sg(d)} (${fmt.signed(((x - p) / p) * 100)}%)` : sg(d); };
  const bal = (r) => N.balance[r.y];
  const more = [['interest', 'Interest'], ['investment', 'Investment']].map(([k, n]) => { const b = panel(`Federal ${n.toLowerCase()}`, '€ billions'); b.head.after(legend(cols.map(([, m, c]) => ({ name: m, color: c, box: true }))));
    requestAnimationFrame(() => barChart(b.body, { cats: shown, label: `Federal ${n.toLowerCase()}`, yFmt: bn, series: cols.map(([c, m, color]) => ({ name: m, color, values: Object.fromEntries(shown.map((y) => [y, N.plan[k][c][y] ?? null])) })) })); return b.node; });
  root.append(panels(3, ...ps),
    ...section('Misses', 'Actual against the budget first passed for that year. A positive borrowing miss means the government borrowed more than planned.', table([{ label: 'Year', get: (r) => r.y },
      ...Object.keys(names).map((k) => ({ label: `${names[k]} miss`, num: true, get: miss(k) })), { label: 'Surplus or deficit', num: true, get: (r) => sg(bal(r)) }], done)),
    ...section('Interest and investment', 'Two lines of the budget where the plan and the result often part ways.', panels(2, ...more)),
    ...section('Where the numbers come from', '', table([{ label: 'Year', get: (y) => y }, { label: 'Source', get: (y) => a(N.sources[y][1], N.sources[y][0]) }, { label: 'Changed during the year', get: (y) => (N.plan.spending.revd[y] != null ? 'yes, by a supplementary budget' : N.plan.spending.act[y] == null ? 'not audited yet' : 'no') }], ys)),
    note('This page is about the federal budget alone, which is a little over a fifth of all public spending. Revenue leaves out borrowing and money taken from reserves; spending leaves out money put into reserves. That is why a year could end with a surplus, or start with a planned deficit, and still show no new borrowing. The planned revenue for budgets that have not been audited yet is left blank. The documents are in German.'));
}

// ---------------------------------------------------------------- Debt
function debt(root, P, D, params, setParam) {
  const all = S(P.debt.all), [t, v] = last(all), y = at(all, t - 365 * 864e5), pct = S(D.series.DEBTPCT), fed = last(S(P.debt.federal));
  const soon = S(P.duesoon), hold = P.holders;
  root.append(panels(3,
    readingCell({ label: 'Public debt, all levels', value: bn(v), big: true, delta: y ? -(v - y[1]) : null, deltaText: y ? `${v >= y[1] ? '+' : '−'}${b1(Math.abs(v - y[1]))} in a year` : null, when: fmt.quarter(t) }),
    readingCell({ label: 'Public debt, % of GDP', value: P1(last(pct)[1]), big: true, when: `${fmt.quarter(last(pct)[0])}; the EU treaties set a guide of 60%` }),
    readingCell({ label: 'Owed by the federal government', value: bn(fed[1]), big: true, when: `${P0((fed[1] / v) * 100)} of the total, ${fmt.quarter(fed[0])}` })));
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const N = P.neighbours, B = P.bis, i4 = S(P.year.all.D41PAY), r4 = S(P.year.all.TR), fi = S(P.year.federal.D41PAY), fr = S(P.year.federal.TR);
  const g = chartGrid([
    chart('Public debt by level of government', ES, 'q', bn, [line('Federal', S(P.debt.federal), C.accent), line('States', S(P.debt.states), C.s3), line('Towns and districts', S(P.debt.towns), C.s2)], { zero: true }),
    chart('Public debt, % of GDP', `${ES}; the EU treaties set a guide of 60%`, 'q', P0, [line('Debt / GDP', pct), level(pct, 60, 'EU guide')], { tipFmt: P1 }),
    chart('Public debt against neighbours, % of GDP', ES, 'q', P0, [line('Germany', S(N.DE), C.accent), line('France', S(N.FR)), line('Italy', S(N.IT), C.s3), line('Euro area', S(N.EA20), C.ref)], { tipFmt: P1 }),
    ...(B.G ? [chart('Debt by sector, % of GDP', 'Bank for International Settlements; government debt is at face value', 'q', P0, [line('Government', S(B.G), C.accent), line('Households', S(B.H), C.s3), line('Companies outside finance', S(B.N))], { tipFmt: P1 })] : []),
    chart('Interest, % of revenue', ES, 'y', P1, [line('All levels', ratio(i4, r4)), line('Federal government', ratio(fi, fr), C.accent)], { zero: true }),
    ...(soon.length ? [chart('Debt due within a year, % of all public debt', BB, 'q', P0, [line('Due within a year', soon)], { tipFmt: P1 })] : []),
  ], rc.x0);
  const g2 = chartGrid([chart('Who holds German public debt, % of the total', ES, 'y', P0, [line('Investors abroad', S(hold.abroad), C.accent), line('Bundesbank', S(hold.bundesbank)), line('Banks in Germany', S(hold.banks), C.s3), line('German insurers and funds', S(hold.funds), C.s2), line('Companies and households', S(hold.others), C.ref)], { span: true, tall: true, tipFmt: P1, zero: true })], rc.x0);
  grids.push(g, g2);
  root.append(...section('Debt', 'Gross debt at face value, by the definition used for the EU\'s budget rules.', g.node),
    ...section('Who holds the debt', 'The Bundesbank\'s share grew as it bought bonds for the European Central Bank between 2015 and 2022, and has shrunk as those bonds fall due.', g2.node),
    note('Debt one level of government owes to another is left out of the total but counted at each level, so the levels add up to slightly more. The US page also shows the stock market\'s value against GDP; Germany has no open series that matches it, so the holders of the debt are shown instead. Each state\'s debt is on the States page.'));
}

// ---------------------------------------------------------------- Debt brake and special funds
function brake(root, P) {
  const N = P.budget, K = N.brake, W = N.borrow, L = Object.keys(K.counted).sort().pop(), p1 = Object.keys(W.plan).sort().pop(), tot = (y) => W.plan[y] + W.planexempt[y], nx = Object.keys(N.plan.borrowing.bud).sort().pop();
  const over = K.counted[L] - K.allowed[L], F = N.funds, IP = N.interest;
  root.append(panels(3,
    readingCell({ label: `Federal borrowing counted under the debt brake, ${L}`, value: b1(K.counted[L]), big: true, when: `limit ${b1(K.allowed[L])}, ${over > 0 ? `${b1(over)} over` : `${b1(-over)} under`}` }),
    readingCell({ label: `Borrowing exempted for defence and security, ${L}`, value: b1(W.exempt[L]), big: true, when: `${b1(W.planexempt[nx])} planned for ${nx}` }),
    readingCell({ label: `Planned federal borrowing in ${p1}`, value: b1(tot(p1)), big: true, when: `${b1(W.actual[L] + W.exempt[L])} was borrowed in ${L}` })));
  const src = `${AUDIT}, government financial plan`;
  // plans run past today, so these are drawn year by year rather than on the time axis
  const yearly = (title, series, from) => { const cats = [...new Set(series.flatMap(([, , o]) => Object.keys(o)))].sort().filter((y) => y >= from), b = panel(title, src);
    b.head.after(legend(series.map(([name, color]) => ({ name, color, box: true }))));
    requestAnimationFrame(() => barChart(b.body, { cats, stacked: true, label: title, yFmt: bn, series: series.map(([name, color, o]) => ({ name, color, values: Object.fromEntries(cats.map((y) => [y, o[y] ?? null])) })) })); return b.node; };
  const future = panels(2, yearly(`New federal borrowing, with plans to ${p1}`, [['Borrowed', C.s1, W.actual], ['Borrowed, defence and security exemption', C.accent, W.exempt], ['Planned', C.s3, W.plan], ['Planned, defence and security exemption', C.s2, W.planexempt]], '2016'),
    yearly(`Federal interest bill, with plans to ${p1}`, [['Paid', C.s1, IP.actual], ['Planned', C.s3, IP.plan]], '2016'));
  const g = chartGrid([
    chart('Borrowing that counts, against the limit', `${AUDIT} (below zero is a surplus)`, 'y', bn, [line('Counted under the debt brake', Y(K.counted), C.accent), line('Limit for that year', Y(K.allowed))], { span: true, tall: true, zero: true, tipFmt: b1 }),
  ], undefined);
  const yrs = Object.keys(K.counted).sort().slice(-10).reverse(), sus = new Set(K.suspended), sv = (v) => `${v > 0 ? '' : neg(v)}€${Math.abs(v).toFixed(1)}B`;
  const how = table([{ label: 'Year', get: (y) => y }, { label: '0.35% of GDP', num: true, get: (y) => sv(K.limit[y]) }, { label: 'Added for a weak economy', num: true, get: (y) => sv(-K.cycle[y]) }, { label: 'Added for loans and stakes', num: true, get: (y) => sv(-K.finance[y]) }, { label: 'Limit', num: true, get: (y) => sv(K.allowed[y]) },
    { label: 'Borrowing that counts', num: true, get: (y) => sv(K.counted[y]) }, { label: 'Status', get: (y) => (sus.has(y) ? 'emergency, limit lifted' : K.counted[y] > K.allowed[y] ? `${sv(K.counted[y] - K.allowed[y])} over, charged to a running account` : 'within the limit') }], yrs);
  const fy = F.flatMap((f) => [...new Set([...Object.keys(f.plan), ...Object.keys(f.spent)])].sort().map((y) => ({ f, y })));
  const cell = (o, y) => (o[y] == null ? '' : sv(o[y]));
  const funds = table([{ label: 'Fund', get: (r) => r.f.name }, { label: 'Year', get: (r) => r.y }, { label: 'Planned spending', num: true, get: (r) => cell(r.f.plan, r.y) }, { label: 'Spent', num: true, get: (r) => cell(r.f.spent, r.y) }, { label: 'Debt at year end', num: true, get: (r) => cell(r.f.debt, r.y) }, { label: 'Share of the fund spent so far', num: true, get: (r) => { const s = Object.keys(r.f.spent).filter((y) => y <= r.y).reduce((z, y) => z + r.f.spent[y], 0); return r.f.spent[r.y] == null ? '' : P0((s / r.f.size) * 100); } }], fy);
  const E = N.exempt, exr = [...E.rows, ['Together', ...E.total]];
  root.append(...section('Borrowing and interest, with the plans', `What the federal government borrowed and paid in interest, and what it plans up to ${p1}. The two special funds borrow on top of this.`, future),
    ...section('Borrowing and the limit', `The limit was lifted for the pandemic and the energy crisis from 2020 to 2023. In 2022 the borrowing that counts includes a €200 billion fund to cushion energy prices, most of which was never spent.`, g.node),
    ...section('How the limit is worked out', 'The rule allows borrowing of 0.35% of GDP, from 2016 on. The government may borrow more when the economy is weak and must borrow less when it is strong. Money lent out or used to buy stakes does not count, because it can come back.', how),
    ...section('What the defence exemption covers', `Since 2025, spending on these purposes above 1% of GDP can be paid for with debt that does not count. ${E.year}, € billions.`, table([{ label: 'Purpose', get: (r) => r[0] }, { label: 'Budgeted', num: true, get: (r) => r[1].toFixed(1) }, { label: 'Spent', num: true, get: (r) => r[2].toFixed(1) }], exr)),
    ...section('Special funds outside the limit', 'The armed forces fund may borrow up to €100 billion and is meant to be used up by the end of 2027. The infrastructure and climate fund may borrow up to €500 billion for investments approved over twelve years, €100 billion of it for the states and towns and €100 billion for the climate fund.', funds),
    note('Sources: ', a(N.sources[L][1], `${AUDIT}, ${N.sources[L][0].split(', ')[1]}`), '; ', a(N.sources['2026'][1], 'government financial plan 2026 to 2030'), '; ', a(N.sources[nx][1], `budget for ${nx} as passed by the Bundestag`), `. Figures for ${nx} are from the budget as passed; those after it are the government's plan from summer 2026. Planned interest includes the interest on the infrastructure fund, and from 2028 on the armed forces fund. Plan figures for the funds in 2026 were not in these documents, so that year is left out.`));
}
