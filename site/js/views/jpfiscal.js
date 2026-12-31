// Japan: public finances and debt. Data: site/data/jp_public.json (Finance Ministry budgets, the Cabinet Office's government accounts,
// the Bank of Japan's treasury and money-flow figures, the BIS), built by scripts/jp.py and jp_site.py, and yields from jp.json.
import { h, legend } from '../charts.js';
import { load, S, T, fmt, last, at, rolling, ratio, combine } from '../data.js';
import { viewHead, section, failed, panel, panels, note, control, seg, table, readingCell } from '../ui.js';
import { controls, rangeControl, C } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';

const H = 'Public finances and debt', CO = 'Cabinet Office, annual accounts', MF = 'Ministry of Finance', BJ = 'Bank of Japan', BIS = 'Bank for International Settlements';
const MIXC = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)', 'var(--series-2)', '#8a6fb0', '#c08a3e', '#5f9ea0', 'var(--color-neutral-400, #9aa3ad)'];
const neg = (v) => (v < 0 ? '−' : '');
const Yn = (v) => (v === 0 ? '¥0' : Math.abs(v) < 1 ? `${neg(v)}¥${(Math.abs(v) * 1000).toFixed(0)}B` : `${neg(v)}¥${fmt.num(Math.abs(v), 0)}T`);
const Y1 = (v) => (Math.abs(v) < 1 ? Yn(v) : `${neg(v)}¥${fmt.num(Math.abs(v), 1)}T`);
const P0 = (v) => `${neg(v)}${Math.abs(v).toFixed(0)}%`, P1 = (v) => `${neg(v)}${Math.abs(v).toFixed(1)}%`;
const pts = (rows, k = 1) => (rows || []).map(([d, v]) => [T(d), v * k]);
const mid = (y) => Date.UTC(+y, 6, 1); // inside the calendar year a fiscal year starts in
const yrs = (o, pick = (v) => v) => Object.keys(o || {}).sort().map((y) => [mid(y), pick(o[y], y)]).filter(([, v]) => v != null && Number.isFinite(v));
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
// yearly figures are always drawn from the first year there is; the range buttons are for monthly and quarterly ones
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, full: freq === 'y', ...more });
const bars = (name, points, color = C.s1) => line(name, points, color, { type: 'bar' });
const r12 = (p) => rolling(p, 12);
const apart = (node) => { node.style.marginTop = '20px'; return node; }; // space between two rows of charts in one section
const a = (url, t) => h('a', { href: url, target: '_blank', rel: 'noopener' }, t);
const sgn = (v, f = Y1) => (v > 0 ? `+${f(v)}` : f(v));
// a bar chart by fiscal year, for plans that run past today
const byYear = (title, src, cats, series, yFmt = Yn, more = {}) => { const b = panel(title, src, more.tall ? { chartCls: 'tall' } : {});
  if (series.length > 1) b.head.after(legend(series.map(([name, color]) => ({ name, color, box: true }))));
  requestAnimationFrame(() => barChart(b.body, { cats, label: title, yFmt, stacked: !!more.stacked, series: series.map(([name, color, get]) => ({ name, color, values: Object.fromEntries(cats.map((y) => [y, get(y) ?? null])) })) })); return b.node; };

const SUBS = [['budget', 'Budget'], ['mix', 'Revenue and spending mix'], ['plan', 'Budgeted vs actual'], ['debt', 'Debt'], ['interest', 'Interest and ageing']];
const INTRO = {
  budget: 'What Japanese governments collect, spend and borrow. Fiscal years start in April, so 2025 is the year from April 2025 to March 2026.',
  mix: 'What all levels of Japanese government collect and spend, by category, over the last ten full years, and what the central budget has paid for since 1975.',
  plan: 'What each central government budget planned, how extra budgets changed it during the year, and what actually happened. Hover a bar for its value.',
  debt: 'What the Japanese government owes, who holds its bonds, what it owns in return, and how that compares with other countries.',
  interest: 'For two decades the debt grew while the interest bill did not. Rates are now rising. This page follows the cost of the debt, and the pensions, health and care that take the largest share of the budget.',
};

export const jpfiscal = { SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  let P, D;
  try { [P, D] = await Promise.all([load('jp_public.json'), load('jp.json')]); } catch (e) { root.append(viewHead(H, INTRO[sub]), failed('Japanese public finances', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, INTRO[sub]));
  ({ budget, mix, plan, debt, interest })[sub](root, P, D, params, setParam);
} };

const draft = (P) => P.book.draft.year;
const planned = (P) => `The ${draft(P)} budget is the draft the cabinet approved on ${fmt.date(T(P.book.draft.decided))}. ${P.waiting.draft ? 'Parliament has not voted on it yet.' : 'Parliament has since voted on the budget.'}`;

// ---------------------------------------------------------------- Budget
function budget(root, P, D, params, setParam) {
  const L = P.levels, y = (k, who) => yrs(L[k][who]), g = yrs(P.gdp), out = (who) => combine(y('EXPENSE', who), [y('INVEST', who)], (x, z) => x + z);
  const bal = y('BALANCE', 'all'), share = ratio(bal, g), [t1, v1] = last(bal), fy = new Date(t1).getUTCFullYear(), n = draft(P), pn = P.plan[n], p0 = P.plan[n - 1];
  const M = Object.fromEntries(Object.entries(P.month).map(([k, v]) => [k, pts(v)])), tax = r12(M.TAXIN), tn = last(tax), tb = at(tax, Date.UTC(new Date(tn[0]).getUTCFullYear() - 1, new Date(tn[0]).getUTCMonth(), 1));
  root.append(panels(3,
    readingCell({ label: `All levels of government, ${v1 < 0 ? 'deficit' : 'surplus'}`, value: Y1(Math.abs(v1)), big: true, when: `fiscal year ${fy}, ${P1(Math.abs(last(share)[1]))} of GDP` }),
    readingCell({ label: `Central budget for ${n}, draft`, value: Y1(pn.spending), big: true, when: `${P0((pn.spending / p0.spending - 1) * 100)} more than the first budget for ${n - 1}; ${Y1(pn.bonds)} of it borrowed` }),
    readingCell({ label: 'Tax paid to the treasury, last 12 months', value: Y1(tn[1]), big: true, delta: tn[1] - tb[1], deltaText: `${sgn(tn[1] - tb[1])} on a year earlier`, when: fmt.month(tn[0]) })));
  const rc = rangeControl(params, setParam, (x0) => g3.draw(x0));
  const three = [['central', 'Central government', C.accent], ['local', 'Prefectures and towns', C.s3], ['social', 'Social security funds', C.s1]];
  const g1 = chartGrid([
    chart('Surplus or deficit, all levels', `${CO} (below zero is a deficit)`, 'y', Yn, [bars('Surplus or deficit', bal)], { tipFmt: Y1 }),
    chart('Surplus or deficit, % of GDP', `${CO}, calculated`, 'y', P1, [line('Surplus or deficit / GDP', share)], { zero: true }),
    chart('Revenue and spending, all levels', CO, 'y', Yn, [line('Spending', out('all'), C.accent), line('Revenue', y('REV', 'all'))], { tipFmt: Y1 }),
    chart('Revenue and spending, % of GDP', `${CO}, calculated`, 'y', P1, [line('Spending', ratio(out('all'), g), C.accent), line('Revenue', ratio(y('REV', 'all'), g))]),
  ], rc.x0);
  const g2 = chartGrid([
    chart('Surplus or deficit by level of government', `${CO} (below zero is a deficit)`, 'y', Yn, three.map(([k, m, c]) => line(m, y('BALANCE', k), c)), { span: true, tall: true, zero: true, tipFmt: Y1 }),
    chart('Taxes by level of government', CO, 'y', Yn, three.slice(0, 2).map(([k, m, c]) => line(m, y('TAX', k), c)), { tipFmt: Y1, zero: true }),
    chart('Spending by level of government', CO, 'y', Yn, three.map(([k, m, c]) => line(m, out(k), c)), { tipFmt: Y1, zero: true }),
  ], rc.x0);
  const g3 = chartGrid([
    chart('Tax paid to the treasury, last 12 months', BJ, 'm', Yn, [line('Tax', tax)], { tipFmt: Y1 }),
    chart('Paid out by the treasury, last 12 months', BJ, 'm', Yn, [line('Social security', r12(M.SOCIALOUT), C.accent), line('Grants to prefectures and towns', r12(M.LOCALOUT), C.s3), line('Defence', r12(M.DEFENCEOUT)), line('Public works', r12(M.WORKSOUT), C.s2)], { tipFmt: Y1, zero: true }),
  ], rc.x0);
  root.append(...section('Budget', 'Central government, prefectures, towns and the social security funds together. Payments from one to another are left out.', g1.node),
    ...section('Who runs the deficit', 'The central government borrows, then passes much of it on to prefectures, towns and the social security funds. Those transfers are counted at both ends here, so the levels add up to more than the total. The jump in 1998 is railway and forestry debt the central government took over.', g2.node),
    ...section('Month by month', 'Money moving in and out of the treasury\'s account at the central bank. It is the earliest sign of how the year is going. Tax arrives unevenly, so each point adds up twelve months.', controls(rc.node), g3.node),
    note(`The top charts use the national accounts, which count income when it is earned and leave out borrowing and repayments. Spending includes investment after wear and tear. The central government's own budget, on the next pages, is a different set of books: it covers the general account only and counts repaying old bonds as spending. ${planned(P)}`));
}

// ---------------------------------------------------------------- Revenue and spending mix
const FN = { oldage: 'Old age', othersocial: 'Other benefits and family support', health: 'Health', economy: 'Economy and transport', education: 'Education', general: 'Running government and interest', defence: 'Defence', safety: 'Police, fire and courts' };
const PUR = [['social', 'Social security', MIXC[0]], ['local', 'Grants to prefectures and towns', MIXC[2]], ['debt', 'Interest and repayments', MIXC[1]], ['works', 'Public works', MIXC[6]], ['education', 'Education and science', MIXC[3]], ['defence', 'Defence', MIXC[5]], ['rest', 'Everything else', MIXC[8]]];
const rest = (o) => o.TOTAL - PUR.slice(0, 6).reduce((s, [k]) => s + o[k], 0);
function mix(root, P, D, params, setParam) {
  let mode = params.get('mode') === 'share' ? 'share' : 'yen';
  const L = P.levels, F = P.functions, R = (k) => (y) => L[k].all[y];
  const rev = [['Pension, health and care contributions', R('CONTRIB')], ['Income tax on people', R('PEOPLE')], ['Consumption tax', R('VAT')], ['Tax on company profits', (y) => R('INCOME')(y) - R('PEOPLE')(y)], ['Property and inheritance taxes', R('PROPERTY')], ['Fuel, alcohol, car and other goods taxes', (y) => R('GOODS')(y) - R('VAT')(y)]];
  const spend = Object.entries(FN).map(([k, n]) => [n, (y) => (k === 'othersocial' ? F.social[y] - F.oldage[y] : F[k][y])]);
  const make = (title, src, list, total) => { const years = Object.keys(total).sort().slice(-10), rows = Object.fromEntries(list.map(([n, f]) => [n, years.map(f)])); rows['Everything else'] = years.map((y, i) => total[y] - list.reduce((s, [n]) => s + rows[n][i], 0));
    const names = Object.keys(rows), col = (i) => (names[i] === 'Everything else' ? MIXC[8] : MIXC[i]), b = panel(title, src, { chartCls: 'tall' }); b.head.after(legend(names.map((n, i) => ({ name: n, color: col(i), box: true }))));
    return { b, names, col, title, m: { years, rows, total: years.map((y) => total[y]) } }; };
  const boxes = [make('Where the money comes from', CO, rev, L.REV.all), make('Where it goes', CO, spend, F.TOTAL)];
  const draw = () => boxes.forEach(({ b, m, names, title, col }) => barChart(b.body, { cats: m.years, stacked: true, label: title, yFmt: mode === 'share' ? P0 : Yn,
    series: names.map((n, i) => ({ name: n, color: col(i), values: Object.fromEntries(m.years.map((y, j) => [y, mode === 'share' ? (m.rows[n][j] / m.total[j]) * 100 : m.rows[n][j]])) })) }));
  const tbl = ({ m, names }) => { const n = m.years.length - 1, [ya, yb] = [m.years[0], m.years[n]];
    const rows = names.map((k) => ({ k, a: m.rows[k][0], b: m.rows[k][n], sa: (m.rows[k][0] / m.total[0]) * 100, sb: (m.rows[k][n] / m.total[n]) * 100 }));
    return table([{ label: 'Category', get: (r) => r.k }, { label: `${ya}, ¥T`, num: true, get: (r) => r.a.toFixed(1) }, { label: `${yb}, ¥T`, num: true, get: (r) => r.b.toFixed(1) }, { label: `Share ${ya}`, num: true, get: (r) => P1(r.sa) }, { label: `Share ${yb}`, num: true, get: (r) => P1(r.sb) },
      { label: 'Share change', num: true, get: (r) => `${fmt.signed(r.sb - r.sa)} pts` }], rows); };
  const all = Object.keys(P.spent).sort(), of = (k) => yrs(P.spent, (o) => ((k === 'rest' ? rest(o) : o[k]) / o.TOTAL) * 100);
  const gp = (k) => ratio(yrs(F[k]), yrs(P.gdp));
  const long = byYear('The central budget by purpose, % of the total', `${MF}, results at the end of each year`, all, PUR.map(([k, n, c]) => [n, c, (y) => ((k === 'rest' ? rest(P.spent[y]) : P.spent[y][k]) / P.spent[y].TOTAL) * 100]), P0, { stacked: true, tall: true });
  const g = chartGrid([
    chart('Social security and public works, % of the central budget', `${MF}, calculated`, 'y', P0, [line('Social security', of('social')), line('Public works', of('works'), C.accent)], { zero: true, full: true, tipFmt: P1 }),
    chart('Defence, central budget', `${MF}, results`, 'y', Yn, [line('Defence', yrs(P.spent, (o) => o.defence), C.accent)], { zero: true, full: true, tipFmt: Y1 }),
    chart('Old age and health, all levels, % of GDP', `${CO}, calculated`, 'y', P1, [line('Old age', gp('oldage')), line('Health', gp('health'), C.accent)], { zero: true, full: true }),
    chart('Education, economy and transport, all levels, % of GDP', `${CO}, calculated`, 'y', P1, [line('Economy and transport', gp('economy'), C.s3), line('Education', gp('education'))], { zero: true, full: true }),
  ], undefined);
  const dr = P.book.draft, pr = dr.purpose, names = { social: 'Social security', debt: 'Interest and repayments', local: 'Grants to prefectures and towns', defence: 'Defence', works: 'Public works', education: 'Education and science', food: 'Food supply', smes: 'Small companies', energy: 'Energy', aid: 'Foreign aid', reserve: 'Reserves for emergencies', other: 'Everything else' };
  const tx = { income: 'Income tax', corporation: 'Corporation tax', consumption: 'Consumption tax', inheritance: 'Inheritance tax', other: 'Other taxes and stamp duty' };
  const chg = (x, y) => (y ? `${fmt.signed((x / y - 1) * 100, 0)}%` : 'new');
  const py = +dr.year - 1, moved = (o) => Object.keys(o), col = (o, k, i) => (k === 'sum' ? Object.values(o).reduce((s, x) => s + x[i], 0) : o[k][i]);
  root.append(controls(control('Show', seg([['yen', '¥ trillions'], ['share', 'Share of total']], mode, (v) => { mode = v; setParam('mode', v === 'yen' ? null : v); draw(); }, 'Units'))), panels(2, ...boxes.map((x) => x.b.node)),
    ...section('How the mix changed: revenue', 'The latest full year against the first one shown.', tbl(boxes[0])),
    ...section('How the mix changed: spending', `Spending by purpose is published after the other accounts, so it ends in ${last(boxes[1].m.years)}.`, tbl(boxes[1])),
    ...section('Half a century of the central budget', `In ${all[0]} public works took nearly as much as social security. In ${last(all)} social security took ${(P.spent[last(all)].social / P.spent[last(all)].works).toFixed(1)} times as much.`, panels(1, long), apart(g.node)),
    ...section(`What the draft budget for ${dr.year} would change`, `First budget for ${py} against the draft for ${dr.year}, trillions of yen. Revised means after the second extra budget. ${planned(P)}`, panels(2,
      table([{ label: 'Spending', get: (k) => (k === 'sum' ? 'Together' : names[k]) }, { label: String(py), num: true, get: (k) => col(pr, k, 0).toFixed(1) }, { label: dr.year, num: true, get: (k) => col(pr, k, 1).toFixed(1) }, { label: 'Change', num: true, get: (k) => chg(col(pr, k, 1), col(pr, k, 0)) }], [...moved(names), 'sum']),
      table([{ label: 'Tax', get: (k) => (k === 'sum' ? 'Together' : tx[k]) }, { label: `${py}`, num: true, get: (k) => col(dr.tax, k, 0).toFixed(1) }, { label: `${py} revised`, num: true, get: (k) => col(dr.tax, k, 1).toFixed(1) }, { label: dr.year, num: true, get: (k) => col(dr.tax, k, 2).toFixed(1) }], [...moved(tx), 'sum']))),
    note('The first charts and tables cover every level of government. Everything else in revenue is interest and dividends earned, fees and smaller taxes; in spending it is the environment, housing and culture. The revenue and spending tables come from two releases of the accounts and use slightly different rules, so their totals should not be subtracted from each other. Economy and transport jumped in 2020 with support for firms during the pandemic. Defence in 2023 includes about ¥3.4T put into a fund for later years. The draft for ', dr.year, ' includes a temporary cut in the consumption tax on food, and spreads a new investment programme over several lines. Sources for the draft: ', a(P.book.sources.draft, 'spending by purpose'), ', ', a(P.book.sources.tax, 'taxes'), ' (in Japanese).'));
  draw();
}

// ---------------------------------------------------------------- Budgeted vs actual
function plan(root, P) {
  const names = { spending: 'Spending', tax: 'Tax', bonds: 'New borrowing' }, cols = [['plan', 'First budget', C.s2], ['revised', 'After extra budgets', C.s1], ['actual', 'Actual', C.accent]];
  const ys = Object.keys(P.plan).sort(), shown = ys.slice(-12), done = ys.filter((y) => P.actual[y] && P.revised[y]).slice(-20).reverse();
  const v = (c, k, y) => P[c][y]?.[k], miss = (k) => (y) => { const d = v('actual', k, y) - v('plan', k, y); return `${sgn(d)} (${fmt.signed((d / v('plan', k, y)) * 100, 0)}%)`; };
  const X = P.book.extra, D = P.book.draft;
  const g = chartGrid([
    chart('Added by extra budgets, % of the first budget', `${MF}, calculated`, 'y', P0, [bars('Added during the year', yrs(P.revised, (o, y) => (P.plan[y] ? (o.spending / P.plan[y].spending - 1) * 100 : null)))], { tipFmt: P1, full: true }),
    chart('Tax: actual against the first budget', `${MF}, calculated (above zero is more than planned)`, 'y', P0, [bars('Difference', yrs(P.actual, (o, y) => (P.plan[y] ? (o.tax / P.plan[y].tax - 1) * 100 : null)))], { tipFmt: P1, full: true }),
  ], undefined);
  const long = byYear('First budgets: tax and borrowing', `${MF}; ${D.year} is a draft`, ys, [['Tax', C.s1, (y) => P.plan[y].tax], ['New borrowing', C.accent, (y) => P.plan[y].bonds], ['Other income', C.ref, (y) => P.plan[y].spending - P.plan[y].tax - P.plan[y].bonds]], Yn, { stacked: true, tall: true });
  const pb = byYear('Primary balance in the first budget', `${MF} (below zero is a deficit before the cost of the debt)`, ys, [['Primary balance', C.s1, (y) => P.book.budgets[y].primary]], Yn);
  const dep = byYear('Share of the first budget that is borrowed', MF, ys, [['Borrowed', C.accent, (y) => P.book.budgets[y].dependency]], P0);
  root.append(panels(3, ...Object.entries(names).map(([k, n]) => byYear(n, '¥ trillions', shown, cols.map(([c, m, color]) => [m, color, (y) => v(c, k, y)])))),
    ...section('Misses', 'Actual against the first budget for that year. A positive borrowing miss means the government borrowed more than first planned.', table([{ label: 'Fiscal year', get: (y) => y }, ...Object.entries(names).map(([k, n]) => ({ label: `${n} miss`, num: true, get: miss(k) })), { label: 'Added by extra budgets', num: true, get: (y) => sgn(v('revised', 'spending', y) - v('plan', 'spending', y)) }], done)),
    ...section('Extra budgets', 'Japan nearly always passes at least one extra budget during the year. They were largest in 2020, during the pandemic.', g.node),
    ...section('Every first budget since 1975', 'Before any extra budgets.', panels(1, long), apart(panels(2, pb, dep))),
    note(`The central government's general account only. Actual spending is often below the revised budget because money left at the end of a year can be carried into the next. ${X.year} includes the second extra budget, worth ${Y1(X.size)}, which the cabinet approved on ${fmt.date(T(X.decided))}${P.waiting.extra ? ' and parliament has not voted on yet' : ''}. ${planned(P)} A few special bonds in 1994 to 1996, 2012 and 2013 are not in the first-budget borrowing figures, and appear as other income. Sources: `, a('https://www.mof.go.jp/policy/budget/reference/statistics/data.htm', 'budgets and results since 1868'), '; ', a(P.book.sources.state, 'first budgets since 1975'), '; ', a(P.book.sources.extra, `extra budget for ${X.year}`), ' (in Japanese).'));
}

// ---------------------------------------------------------------- Debt
function debt(root, P, D, params, setParam) {
  const M = P.month, all = pts(M.DEBT), [t, v] = last(all), y = at(all, t - 365.25 * 864e5), B = P.bis, G = (c, k = 'N') => pts(B[`${c}_G_${k}`]), jp = G('JP'), H1 = P.holders, tot = pts(H1.TOTAL);
  const hold = (k) => ratio(pts(H1[k]), tot), boj = last(hold('boj')), N = P.net, own = pts(N.ASSETS), nt = pts(N.NET), O = P.owed;
  root.append(panels(3,
    readingCell({ label: 'Central government debt', value: Yn(v), big: true, delta: -(v - y[1]), deltaText: `${sgn(v - y[1])} in a year`, when: fmt.month(t) }),
    readingCell({ label: 'Debt of all levels, % of GDP', value: P0(last(jp)[1]), big: true, when: `${fmt.quarter(last(jp)[0])}, at face value` }),
    readingCell({ label: 'Government bonds held by the Bank of Japan', value: P0(boj[1]), big: true, when: `${fmt.quarter(boj[0])}, at market value` })));
  const gdpq = S(D, 'GDPCASH');
  const g = chartGrid([
    chart('Central government debt', BJ, 'm', Yn, [line('Total', all, C.accent)], { zero: true, full: true, tipFmt: Y1 }),
    chart('Government debt against other countries, % of GDP', `${BIS}, at face value`, 'q', P0, [line('Japan', jp, C.accent), line('US', G('US')), line('UK', G('GB'), C.s3), line('Germany', G('DE'), C.s2), line('France', G('FR'), C.ok), line('Italy', G('IT'), C.ref)], { full: true, tipFmt: P1 }),
    chart('Debt by sector, % of GDP', BIS, 'q', P0, [line('Government', jp, C.accent), line('Companies outside finance', pts(B.JP_N_M)), line('Households', pts(B.JP_H_M), C.s3)], { full: true, tipFmt: P1 }),
    chart('Central government bonds by length', MF, 'q', Yn, [line('10 years or more', pts(O.GEN_LONG), C.accent), line('2 to 5 years', pts(O.GEN_MEDIUM)), line('1 year or less', pts(O.GEN_SHORT), C.s3)], { full: true, tipFmt: Y1, zero: true }),
  ], undefined);
  const g2 = chartGrid([
    chart('Who holds Japanese government bonds, % of the total', `${BJ}, at market value`, 'q', P0, [line('Bank of Japan', hold('boj'), C.accent), line('Banks', hold('banks')), line('Insurers', hold('insurers'), C.s3), line('Public pension funds and other government', hold('public'), C.s2), line('Investors abroad', hold('abroad'), C.ok), line('Company pension funds', hold('pensions'), C.s4), line('Households', hold('households'), C.ref)], { span: true, tall: true, full: true, tipFmt: P1, zero: true }),
    chart('Bonds held by the Bank of Japan', `${BJ}, at market value`, 'q', Yn, [line('Bank of Japan', pts(H1.boj), C.accent)], { zero: true, full: true, tipFmt: Y1 }),
    chart('Share held abroad: bonds and short-term bills', `${BJ}, calculated`, 'q', P0, [line('Short-term bills', ratio(pts(P.bills.abroad), pts(P.bills.TOTAL)), C.accent), line('Bonds', hold('abroad'))], { zero: true, full: true, tipFmt: P1 }),
  ], undefined);
  const g3 = chartGrid([
    chart('What government owns and what it owes', `${BJ}, all levels, financial only, at market value`, 'q', Yn, [line('Owes', combine(own, [nt], (x, z) => x - z), C.accent), line('Owns', own)], { zero: true, full: true, tipFmt: Y1 }),
    chart('Owed less owned, % of GDP', `${BJ} and Cabinet Office, calculated`, 'q', P0, [line('Net debt', ratio(nt.map(([d, x]) => [d, -x]), gdpq), C.accent)], { zero: true, full: true, tipFmt: P1 }),
  ], undefined);
  const I = P.book.issue, pk = hold('boj').reduce((x, z) => (z[1] > x[1] ? z : x));
  root.append(...section('Debt', 'The central government borrows for the general budget, for state loans to companies and local projects, and with short-term bills. The country comparison covers every level of government.', g.node),
    ...section('Who holds the bonds', `The central bank bought bonds on a large scale from 2013 to push rates down. Its share peaked at ${P0(pk[1])} in ${fmt.quarter(pk[0])} and is now ${P0(boj[1])}.`, g2.node),
    ...section('The other side of the balance sheet', `Japan's government also owns a great deal: pension reserves, foreign currency, shares and deposits. The social security funds alone hold ${Yn(last(pts(N.FUND))[1])}. Those savings are promised to future pensioners, so they are not spare money. Part of the fall since 2020 is prices alone: the shares government owns have risen in value, and the bonds it owes are worth less now that yields are higher.`, g3.node),
    ...section('Bonds to be sold', 'Most of what Japan borrows each year replaces bonds that are falling due. Revised means after the second extra budget. Trillions of yen.', table([{ label: 'Purpose', get: (r) => r[0] }, ...I.cols.map((c, i) => ({ label: c, num: true, get: (r) => r[i + 1].toFixed(1) }))], [...I.rows, ['Together', ...I.total], ['of which sold directly to households', ...I.households]])),
    note('Bonds are counted at market value in the holder charts, so rising yields shrink the amounts even when nothing is sold. "Public pension funds and other government" is the social security funds, the central government and local governments. The totals differ from page to page because each covers different borrowers: the central government alone, or all levels together. Source for the bond plan: ', a(I.url || P.book.sources.issue, `${MF}, December 25, 2026`), '.'));
}

// ---------------------------------------------------------------- Interest and ageing
function interest(root, P, D, params, setParam) {
  const K = P.book, it = K.interest, rt = K.rate, ys = Object.keys(it).sort(), n = last(ys), done = last(Object.keys(rt).sort()), Bk = K.budgets;
  const j10 = S(D, 'JGB10'), j30 = S(D, 'JGB30'), j2 = S(D, 'JGB2').filter(([t]) => t >= j10[0][0]), so = P.spent;
  root.append(panels(3,
    readingCell({ label: `Interest bill, central government, ${done}`, value: Y1(it[done]), big: true, when: `${Y1(it[n])} in the draft budget for ${n}` }),
    readingCell({ label: 'Average rate on the debt', value: P1(rt[done]), big: true, when: `end of fiscal year ${done}; ${P1(rt['1990'])} in 1990` }),
    readingCell({ label: '10-year government bond yield', value: `${last(j10)[1].toFixed(2)}%`, big: true, when: fmt.date(last(j10)[0]) })));
  const bill = byYear('Interest bill of the central government', `${MF}; ${n - 1} is the revised budget, ${n} a draft`, ys, [['Interest', C.accent, (y) => it[y]]], Yn, { tall: true });
  const stock = byYear('Bonds outstanding', `${MF}, end of each year; ${n - 1} and ${n} are plans`, ys, [['General bonds', C.s1, (y) => Bk[y].debt]], Yn);
  const rate = byYear('Average rate paid on those bonds', `${MF}, end of each year`, Object.keys(rt).sort(), [['Average rate', C.accent, (y) => rt[y]]], P1);
  // what one extra point costs in time: the debt times a point, with the average rate as it stands
  const pt = Bk[done].debt / 100;
  const L = P.levels, g = chartGrid([
    chart('Government bond yields', MF, 'd', P1, [line('30-year', j30, C.s3), line('10-year', j10, C.accent), line('2-year', j2)], { span: true, tall: true, tipFmt: (v) => `${v.toFixed(2)}%`, zero: true, full: true }),
    chart('Interest, % of revenue, all levels', `${CO}, calculated`, 'y', P1, [line('Interest', ratio(yrs(L.INTEREST.all), yrs(L.REV.all)), C.accent)], { zero: true }),
    chart('Interest, % of central government taxes', `${MF}, calculated`, 'y', P1, [line('Interest', yrs(Object.fromEntries(Object.keys(rt).filter((y) => P.actual[y]).map((y) => [y, (it[y] / P.actual[y].tax) * 100]))), C.accent)], { zero: true }),
  ], undefined);
  const ben = yrs(L.BENEFITS.all), con = yrs(L.CONTRIB.all), gdp = yrs(P.gdp), old = S(D, 'AGE65');
  const g2 = chartGrid([
    chart('Benefits paid and contributions collected', CO, 'y', Yn, [line('Pensions, health, care and other benefits', ben, C.accent), line('Contributions from workers and employers', con)], { zero: true, tipFmt: Y1 }),
    chart('Benefits less contributions, % of GDP', `${CO}, calculated; taxes and borrowing cover the gap`, 'y', P1, [line('Gap', ratio(combine(ben, [con], (x, z) => x - z), gdp), C.accent)], { zero: true }),
    chart('Social security in the central budget', `${MF}, results`, 'y', Yn, [line('Social security', yrs(so, (o) => o.social))], { zero: true, tipFmt: Y1 }),
    ...(old.length > 5 ? [chart('People aged 65 and over, % of the population', 'Statistics Bureau of Japan', 'y', P0, [line('65 and over', old)], { tipFmt: P1 })] : []),
  ], undefined);
  root.append(...section('Why the bill stayed small, and why it is growing', `Between 1991 and 2005 the interest bill fell from ${Y1(it['1991'])} to ${Y1(it['2005'])}, although the bonds outstanding tripled, because old bonds were replaced by new ones at lower rates. Now the opposite is happening: bonds sold when rates were near zero are being replaced at today's rates.`, panels(1, bill), apart(panels(2, stock, rate))),
    ...section('What a higher rate means', `With ${Yn(Bk[done].debt)} of bonds, one percentage point on the average rate costs ${Y1(pt)} a year once every bond has been replaced. That takes many years, because most were sold for ten years or longer.`, g.node),
    ...section('Pensions, health and care', 'Contributions cover most of the benefits paid, and tax and borrowing cover the rest. The gap widened until about 2012 as the population aged. Contributions have grown faster than benefits since then, so it has narrowed as a share of GDP.', g2.node),
    note(`Interest is for the central government's general account: results up to ${done}, then the revised budget for ${n - 1} and the draft for ${n}. The first budget for 2026 set aside ¥13.0T, and the second extra budget lowered that. ${planned(P)} Source: `, a(K.sources.state, `${MF}, state of public finances`), ' (in Japanese).'));
}
