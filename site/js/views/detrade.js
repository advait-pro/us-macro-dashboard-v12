// Germany: balance of payments and trade. Data: site/data/de_trade.json and de_trade_by.json (Eurostat's balance of payments,
// customs and energy tables, and the Bundesbank), built by scripts/de.py and de_site.py.
import { h, timeChart, legend } from '../charts.js';
import { load, T, fmt, last, at, rolling, ratio, combine } from '../data.js';
import { viewHead, section, failed, panel, panels, note, control, seg, select, table, readingCell } from '../ui.js';
import { controls, rangeControl, C } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';

const H = 'Balance of payments and trade', ES = 'Eurostat', BB = 'Bundesbank', CUST = 'Eurostat customs data', FSO = 'Federal Statistical Office';
const MIXC = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)', 'var(--series-2)', '#8a6fb0', '#c08a3e', 'var(--color-neutral-400, #9aa3ad)'];
const neg = (v) => (v < 0 ? '−' : '');
const bn = (v) => (Math.abs(v) >= 1000 ? `${neg(v)}€${(Math.abs(v) / 1000).toFixed(2)}T` : `${neg(v)}€${fmt.num(Math.abs(v), Math.abs(v) < 10 && Math.abs(v) > 0 ? 1 : 0)}B`);
const b1 = (v) => (Math.abs(v) >= 1000 ? bn(v) : `${neg(v)}€${Math.abs(v).toFixed(1)}B`);
const P0 = (v) => `${neg(v)}${Math.abs(v).toFixed(0)}%`, P1 = (v) => `${neg(v)}${Math.abs(v).toFixed(1)}%`;
const S = (a, k = 1) => (a || []).map(([d, v]) => [T(d), v * k]);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const bars = (name, points, color = C.s1, more = {}) => line(name, points, color, { type: 'bar', ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const sumBy = (p) => { const o = {}; for (const [t, v] of p) (o[new Date(t).getUTCFullYear()] ||= []).push(v); return Object.fromEntries(Object.entries(o).filter(([, v]) => v.length === 4).map(([y, v]) => [y, v.reduce((a, b) => a + b, 0)])); };
const minus = (a, b) => combine(a, [b], (x, y) => x - y);
const mid = (y) => Date.UTC(+y, 6, 1);
// customs figures come as plain lists in millions, one value for each month or year
const monthly = (D, arr) => D.months.map((m, i) => [T(m), arr[i]]).filter((p) => p[1] != null).map(([t, v]) => [t, v / 1000]);
const cmon = (D, arr) => D.cmonths.map((m, i) => [T(m), arr[i]]).filter((p) => p[1] != null).map(([t, v]) => [t, v / 1000]); // countries
const yearly = (ys, arr) => ys.map((y, i) => [mid(y), arr[i]]).filter((p) => p[1] != null).map(([t, v]) => [t, v / 1000]);
const r12 = (p) => rolling(p, 12);
const upto = (D) => `12 months to ${fmt.month(T(D.to))}`;
const cupto = (D) => `12 months to ${fmt.month(T(D.cto))}`;
const pct = (now, then) => (then ? (now / then - 1) * 100 : null);
const flowLegend = () => legend([{ name: 'Exports', color: 'var(--color-cool)', box: true }, { name: 'Imports', color: 'var(--series-3)', box: true }]);
const twoBars = (mx) => (r) => h('div', { class: 'bar-cell' }, h('i', { style: `width:${Math.max(2, (r.x / mx) * 90)}px` }), h('i', { class: 'm', style: `width:${Math.max(2, (r.m / mx) * 90)}px` }));
const stacked = (title, src, cats, rows, yFmt, colorOf = (n, i) => MIXC[i]) => {
  const b = panel(title, src, { chartCls: 'tall' });
  b.head.after(legend(Object.keys(rows).map((n, i) => ({ name: n, color: colorOf(n, i), box: true }))));
  requestAnimationFrame(() => barChart(b.body, { cats, stacked: true, label: title, yFmt, series: Object.keys(rows).map((n, i) => ({ name: n, color: colorOf(n, i), values: Object.fromEntries(cats.map((y, j) => [y, rows[n][j]])) })) }));
  return b.node;
};

const SUBS = [['bop', 'Balance of payments'], ['trade', 'Trade in goods'], ['cars', 'Cars'], ['uschina', 'United States and China'], ['energy', 'Energy imports'], ['abroad', 'Services and wealth abroad']];
const INTRO = {
  bop: 'The current, capital and financial accounts and reserves. Germany has earned more abroad than it pays out every year since 2002, and lends the difference to other countries.',
  trade: 'Goods trade with the largest partners, and what is traded.',
  cars: 'Cars are Germany\'s best-known export. This page follows how many euros of them cross the border, with which engine, and where they go.',
  uschina: 'Germany\'s two largest trading partners. It sells far more to the United States than it buys, and with China it is the other way round.',
  energy: 'Germany buys nearly all of its oil, gas and hard coal abroad. Russia was its largest supplier until 2022, when it invaded Ukraine; since then others have taken its place.',
  abroad: 'What Germany earns and pays for services, and what decades of surpluses have built up in other countries.',
};

export const detrade = { SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  let D, By;
  try { [D, By] = await Promise.all([load('de_trade.json'), ['trade', 'uschina'].includes(sub) ? load('de_trade_by.json') : null]); } catch (e) { root.append(viewHead(H, INTRO[sub]), failed('German trade data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, INTRO[sub]));
  ({ bop, trade, cars, uschina, energy, abroad })[sub](root, D, params, setParam, By);
} };

// ---------------------------------------------------------------- Balance of payments
function bop(root, D, params, setParam) {
  let freq = params.get('f') === 'q' ? 'q' : 'a', unit = params.get('u') === 'gdp' ? 'gdp' : 'eur';
  const q = (k) => S(D.bop[k]), gdp = S(D.gdp), gY = sumBy(gdp), m = (k) => S(D.month[k]), ca12 = r12(m('CA')), [t1, v1] = last(ca12), was = at(ca12, t1 - 365 * 864e5);
  const share = ratio(rolling(q('CA'), 4), rolling(gdp, 4)), W = S(D.wealth['FA/N_LE']);
  root.append(panels(3,
    readingCell({ label: `Current account, 12 months to ${fmt.month(t1)}`, value: b1(v1), big: true, delta: was ? v1 - was[1] : null, deltaText: was ? `${b1(was[1])} a year earlier` : null, when: `surplus, ${P1(last(share)[1])} of GDP in the four quarters to ${fmt.quarter(last(share)[0])}` }),
    readingCell({ label: `Goods surplus, 12 months to ${fmt.month(t1)}`, value: b1(last(r12(m('G')))[1]), big: true, when: `services ${b1(last(r12(m('S')))[1])}, income from abroad ${b1(last(r12(m('IN1')))[1])}` }),
    readingCell({ label: 'Net wealth held abroad', value: bn(last(W)[1]), big: true, when: `${P0(last(ratio(W, rolling(gdp, 4)))[1])} of GDP, ${fmt.quarter(last(W)[0])}` })));
  const rc = rangeControl(params, setParam, (v) => { x0 = v; draw(); });
  let x0 = rc.x0;
  root.append(controls(rc.node, control('Frequency', seg([['a', 'Yearly'], ['q', 'Quarterly']], freq, (v) => { freq = v; setParam('f', v === 'a' ? null : v); draw(); }, 'Frequency')), control('Units', seg([['eur', '€ billions'], ['gdp', '% of GDP']], unit, (v) => { unit = v; setParam('u', v === 'eur' ? null : v); draw(); }, 'Units'))));
  const CA = [['G', 'Goods', C.s1], ['S', 'Services', C.s2], ['IN1', 'Primary income', C.s3], ['IN2', 'Secondary income', C.s4]];
  const FA = [['D__F', 'Direct investment', C.s1], ['P__F', 'Portfolio', C.s2], ['O__F', 'Other investment', C.s3], ['F__F7', 'Derivatives', C.s4], ['R', 'Reserve assets', C.accent]];
  const tf = (p) => (freq === 'q' ? (unit === 'eur' ? p : ratio(p, gdp)) : Object.entries(sumBy(p)).map(([y, v]) => [mid(y), unit === 'eur' ? v : gY[y] ? (v / gY[y]) * 100 : null]).filter((z) => z[1] != null));
  const pCA = panel('Current account and its mix', ES, { cls: 'span-2', chartCls: 'tall' }), pFA = panel('Financial account by type', `${ES} (positive means Germany lent abroad on net)`, { cls: 'span-2', chartCls: 'tall' }), pK = panel('Capital account', ES), pR = panel('Reserves: change and level', `${ES}, Bundesbank reserves with gold`);
  pCA.head.after(legend([...CA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Current account balance', color: C.accent }]));
  pFA.head.after(legend([...FA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Net lending or borrowing', color: 'var(--color-ink-2)' }]));
  pR.head.after(legend([{ name: 'Change in reserve assets', color: C.s1, box: true }, { name: 'Reserve assets, level', color: C.accent }, { name: 'of which gold', color: C.s3 }]));
  const tbl = h('div');
  root.append(...section('Balance of payments', 'Not adjusted for the season, so quarters swing more than years. The current and capital accounts together should equal the financial account; what does not match is shown as errors, and in some years it is large.', panels(2, pCA.node, pFA.node, pK.node, pR.node), tbl));
  function draw() {
    const yF = unit === 'gdp' ? P1 : bn, o = { tipFmt: unit === 'gdp' ? P1 : b1, freq: freq === 'q' ? 'q' : 'y', x0, x1: Date.now() };
    timeChart(pCA.body, { ...o, yFmt: yF, series: [...CA.map(([id, n, c]) => bars(n, tf(q(id)), c, { stack: true })), line('Current account', tf(q('CA')), C.accent)], label: 'Current account mix' });
    timeChart(pFA.body, { ...o, yFmt: yF, series: [...FA.map(([id, n, c]) => bars(n, tf(q(id)), c, { stack: true })), line('Net lending or borrowing', tf(q('FA')), 'var(--color-ink-2)')], label: 'Financial account mix' });
    timeChart(pK.body, { ...o, yFmt: yF, series: [bars('Capital account', tf(q('KA')))], label: 'Capital account' });
    const lv = (k) => (unit === 'eur' ? S(D.reserves[k]) : ratio(S(D.reserves[k]), rolling(gdp, 4)));
    timeChart(pR.body, { ...o, yFmt: yF, series: [bars('Change in reserve assets', tf(q('R'))), line('Reserve assets, level', lv('level'), C.accent), line('of which gold', lv('gold'), C.s3)], label: 'Reserves' });
  }
  const Y = Object.fromEntries(['CA', 'G', 'S', 'IN1', 'IN2', 'KA', 'FA', 'R', 'EO'].map((k) => [k, sumBy(q(k))])), c = (label, k, tone) => ({ label, num: true, tone: tone ? (y) => (Y[k][y] > 0 ? 'pos' : Y[k][y] < 0 ? 'neg' : '') : undefined, get: (y) => (Y[k][y] == null ? 'n/a' : `${Y[k][y] <= -0.5 ? '−' : ''}${fmt.num(Math.abs(Y[k][y]), 0)}`) });
  const box = panel('Yearly totals, € billions', ES, { cls: 'span-all' }); box.body.classList.remove('chart');
  box.body.append(table([{ label: 'Year', get: (y) => y }, c('Current account', 'CA', 1), c('Goods', 'G'), c('Services', 'S'), c('Primary', 'IN1'), c('Secondary', 'IN2'), c('Capital', 'KA'), c('Financial', 'FA', 1), c('Reserves', 'R'), c('Errors', 'EO'),
    { label: '% of GDP', num: true, get: (y) => P1((Y.CA[y] / gY[y]) * 100) }], Object.keys(Y.CA).sort().slice(-10).reverse()));
  tbl.append(h('div', { style: 'margin-top:var(--space-md)' }, panels(1, box.node)));
  const g = chartGrid([
    chart('Current account, last four quarters, % of GDP', ES, 'q', P1, [line('Current account', share, C.accent)], { zero: true }),
    chart('Current account by month, 12-month sum', BB, 'm', bn, [line('Current account', ca12, C.accent), line('Goods', r12(m('G'))), line('Services', r12(m('S')), C.s2), line('Primary income', r12(m('IN1')), C.s3)], { tipFmt: b1, zero: true }),
  ], undefined);
  root.append(...section('The long view', 'Since 1999. The euro area\'s largest economy ran small deficits at the start of the euro.', g.node),
    note('Primary income is mostly profit and interest earned on what Germans own abroad. Secondary income is money sent without anything in return, such as payments to the EU budget and by migrants to their families. Most of the reserves are gold, so their value moves with its price.'));
  draw();
}

// ---------------------------------------------------------------- Trade in goods
function trade(root, D, params, setParam, By) {
  const last12 = cupto(D), ys = D.cyears, codes = Object.keys(D.annual).filter((c) => c !== 'EU' && c !== 'WORLD');
  let per = ys.includes(params.get('y')) ? params.get('y') : '12', sel = D.annual[params.get('tc')] ? params.get('tc') : null, ch = D.hs[params.get('tp')] ? params.get('tp') : null;
  const sum = (a) => (a.length === 12 && a.every((v) => v != null) ? a.reduce((x, y) => x + y, 0) / 1000 : null);
  const two = (c, back) => { if (per === '12') return D.monthly[c].map((a) => sum(a.slice(back ? -24 : -12, back ? -12 : undefined))); const i = ys.indexOf(per) - back; return D.annual[c].map((a) => (a[i] == null ? null : a[i] / 1000)); };
  const chg = (label, a, b) => ({ label, num: true, tone: (r) => (r[b] ? (r[a] >= r[b] ? 'up' : 'down') : ''), get: (r) => (r[b] ? `${fmt.signed(pct(r[a], r[b]), 0)}%` : 'n/a') });
  const cols = (first, rows, total) => { const mx = Math.max(...rows.map((r) => Math.max(r.x, r.m))); return [{ label: first, get: (r) => r.n }, { label: 'Exports', num: true, get: (r) => b1(r.x) }, chg('On a year', 'x', 'x0'), { label: 'Imports', num: true, get: (r) => b1(r.m) }, chg('On a year', 'm', 'm0'), { label: 'Balance', num: true, tone: (r) => (r.x >= r.m ? 'pos' : 'neg'), get: (r) => b1(r.x - r.m) }, { label: 'Share of trade', num: true, get: (r) => P1(((r.x + r.m) / total) * 100) }, { label: '', get: twoBars(mx) }]; };
  const part = h('section', { class: 'panel' }), prod = h('section', { class: 'panel' }), hist = panel('', `${FSO}, yearly`, { cls: 'span-all' }), ph = panel('', `${CUST}, yearly`, { cls: 'span-all' }), lead = h('p', { class: 'note' });
  const history = (p, title, years, x, m) => {
    p.head.querySelector('h3').textContent = title;
    if (!p.head.nextSibling?.classList?.contains('legend')) p.head.after(legend([{ name: 'Exports', color: C.s1 }, { name: 'Imports', color: C.s3 }, { name: 'Balance', color: C.accent, box: true }]));
    const X = yearly(years, x), M = yearly(years, m);
    timeChart(p.body, { series: [bars('Balance', minus(X, M), C.accent), line('Exports', X), line('Imports', M, C.s3)], yFmt: bn, tipFmt: b1, freq: 'y', label: 'Trade history' });
  };
  const draw = () => {
    const w = two('WORLD', 0), eu = two('EU', 0), when = per === '12' ? last12 : per, tot = w[0] + w[1];
    lead.textContent = `In ${per === '12' ? `the ${last12}` : per} Germany sold goods worth ${b1(w[0])} abroad and bought ${b1(w[1])}. The rest of the European Union took ${P0((eu[0] / w[0]) * 100)} of the exports and supplied ${P0((eu[1] / w[1]) * 100)} of the imports.`;
    const rows = codes.map((c) => { const [x, m] = two(c, 0), [x0, m0] = two(c, 1); return { c, n: D.names[c], x, m, x0, m0 }; }).filter((r) => r.x != null && r.m != null).sort((a, b) => (b.x + b.m) - (a.x + a.m)).slice(0, 20);
    part.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `Top 20 partners, ${when}`), h('span', { class: 'src' }, `${FSO}; Germany's total: exports ${bn(w[0])}, imports ${bn(w[1])}`)), flowLegend(),
      table(cols('Partner', rows, tot), rows, { selected: rows.findIndex((r) => r.c === sel), onRow: (r) => { sel = sel === r.c ? null : r.c; setParam('tc', sel); draw(); } }), note('Select a partner to see its history and what is traded with it.'));
    const A = D.annual[sel || 'WORLD'];
    history(hist, `${sel ? D.names[sel] : 'All partners'}: exports, imports and balance`, ys, A[0], A[1]);
    // products: all partners for any period, one partner by full year
    const one = sel && By.by[sel], byY = per !== '12' && By.years.includes(per) ? per : last(By.years), i = one ? By.years.indexOf(byY) : D.years.indexOf(per), k = (v) => (v == null ? null : v / 1000);
    const src = one || D.hs, pr = Object.keys(src).map((c) => {
      const v = !one && per === '12' ? D.hs12[c] : [src[c][0][i], src[c][1][i], src[c][0][i - 1], src[c][1][i - 1]];
      return { c, n: D.chapters[c], x: k(v[0]) || 0, m: k(v[1]) || 0, x0: k(v[2]), m0: k(v[3]) };
    }).sort((a, b) => (b.x + b.m) - (a.x + a.m)).slice(0, 25);
    const pt = one ? By.total[sel].reduce((z, a) => z + a[i] / 1000, 0) : pr.length && per === '12' ? Object.values(D.hs12).reduce((z, v) => z + ((v[0] || 0) + (v[1] || 0)) / 1000, 0) : tot, title = sel ? `What is shipped between Germany and ${D.names[sel]}, ${byY}` : `What Germany trades, ${per === '12' ? upto(D) : per}`;
    prod.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, title), sel ? h('button', { class: 'btn', type: 'button', onclick: () => { sel = null; setParam('tc', null); draw(); } }, 'Show all partners') : h('span', { class: 'src' }, `${CUST}, largest 25 of 97 product groups`)), flowLegend(),
      ...(sel && !one ? [note('Products are kept for the 20 largest partners only.')] : [table(cols('Product', pr, pt), pr, { selected: pr.findIndex((r) => r.c === ch), onRow: (r) => { ch = r.c; setParam('tp', ch); draw(); } }), note(one ? `Imports here are what was shipped straight from ${D.names[sel]}: ${b1(By.total[sel][1][i] / 1000)}, against ${b1(D.annual[sel][1][ys.indexOf(byY)] / 1000)} made there. Select a product to see its history below.` : 'Select a product to see its history below.')]));
    const c = ch && src[ch] ? ch : pr[0].c;
    history(ph, `${D.chapters[c]}${one ? `, trade with ${D.names[sel]}` : ''}: exports, imports and balance`, one ? By.years : D.years, src[c][0], src[c][1]);
  };
  const m = (c, f) => cmon(D, D.monthly[c][f]), W = [0, 1].map((f) => r12(m('WORLD', f))), of = (c, f) => ratio(r12(m(c, f)), W[f]);
  const g = chartGrid([
    chart('Exports and imports, 12-month sum', FSO, 'm', bn, [line('Exports', W[0]), line('Imports', W[1], C.accent)], { tipFmt: b1 }),
    chart('Goods surplus, 12-month sum', FSO, 'm', bn, [bars('Exports minus imports', minus(W[0], W[1]))], { tipFmt: b1, zero: true }),
    chart('Share of exports by country, last 12 months', FSO, 'm', P1, [line('United States', of('US', 0), C.accent), line('France', of('FR', 0)), line('Netherlands', of('NL', 0), C.s2), line('Poland', of('PL', 0), C.s3), line('China', of('CN', 0), C.ok)], { zero: true }),
    chart('Share of imports by country, last 12 months', FSO, 'm', P1, [line('Netherlands', of('NL', 1), C.s2), line('China', of('CN', 1), C.ok), line('Poland', of('PL', 1), C.s3), line('United States', of('US', 1), C.accent), line('Italy', of('IT', 1))], { zero: true }),
    chart('Export and import volumes, 2021 = 100', `${ES}, after price changes`, 'y', (v) => v.toFixed(0), [line('Exports', S(D.terms.IVOL_EXP)), line('Imports', S(D.terms.IVOL_IMP), C.accent)], { tipFmt: (v) => v.toFixed(1) }),
    chart('Terms of trade, 2021 = 100', `${ES}: export prices against import prices`, 'y', (v) => v.toFixed(0), [line('Terms of trade', S(D.terms.RT_IVU), C.accent)], { tipFmt: (v) => v.toFixed(1) }),
  ], undefined);
  root.append(...section('Trade in goods', '', controls(control('Period', select([['12', last12], ...ys.slice().reverse().filter((y) => y >= '2003').map((y) => [y, y])], per, (v) => { per = v; setParam('y', v === '12' ? null : v); draw(); }, 'Period'))), lead, panels(1, part, hist.node, prod, ph.node)),
    ...section('How it has moved', 'Terms of trade fall when imports, above all energy, get dearer faster than exports.', g.node),
    note('Before inflation and not adjusted for the season. Country totals are from the Federal Statistical Office, which books imports under the country that made the goods. Products come from Eurostat, which books them under the country they were shipped from, so Chinese goods landed in Rotterdam count as Dutch there; the totals for all countries differ by less than 0.5% since 2007. Country figures come out about a month before products.'));
  draw();
}

// ---------------------------------------------------------------- Cars
function cars(root, D, params, setParam) {
  const K = D.cars, mm = (k, f) => monthly(D, K.monthly[k][f]), X = r12(mm('WORLD/cars', 0)), M = r12(mm('WORLD/cars', 1)), EX = r12(mm('WORLD/electric', 0)), EM = r12(mm('WORLD/electric', 1)), t = last(X)[0], ago = (p) => at(p, t - 365 * 864e5);
  root.append(panels(3,
    readingCell({ label: `Cars sold abroad, ${upto(D)}`, value: b1(last(X)[1]), big: true, delta: last(X)[1] - ago(X)[1], deltaText: `${fmt.signed(pct(last(X)[1], ago(X)[1]))}% on a year`, when: `${P0((last(X)[1] / last(r12(monthly(D, D.customs[0])))[1]) * 100)} of all goods exports` }),
    readingCell({ label: 'Electric share of car exports', value: P0((last(EX)[1] / last(X)[1]) * 100), big: true, when: `${upto(D)}, by value; ${P0((ago(EX)[1] / ago(X)[1]) * 100)} a year earlier` }),
    readingCell({ label: `Cars bought from abroad, ${upto(D)}`, value: b1(last(M)[1]), big: true, delta: null, when: `${P0((last(EM)[1] / last(M)[1]) * 100)} of them electric, by value` })));
  const E = K.engine.WORLD, names = { petrol: 'Petrol', diesel: 'Diesel', hybrid: 'Hybrid', plugin: 'Plug-in hybrid', electric: 'Electric' }, col = { Petrol: MIXC[0], Diesel: MIXC[7], Hybrid: MIXC[4], 'Plug-in hybrid': MIXC[2], Electric: MIXC[3] };
  const eng = (f) => Object.fromEntries(Object.entries(names).map(([k, n]) => [n, E[k][f].map((v) => v / 1000)]));
  const cn = [0, 1].map((f) => r12(mm('CN/cars', f))), us = r12(mm('US/cars', 0));
  const grids = chartGrid([
    chart('Cars: exports and imports, 12-month sum', CUST, 'm', bn, [line('Exports', X), line('Imports', M, C.accent)], { tipFmt: b1, zero: true }),
    chart('Electric cars: exports and imports, 12-month sum', CUST, 'm', bn, [line('Exports', EX), line('Imports', EM, C.accent)], { tipFmt: b1, zero: true }),
    chart('Cars sold to the United States and China, 12-month sum', CUST, 'm', bn, [line('United States', us, C.accent), line('China', cn[0], C.ok)], { tipFmt: b1, zero: true }),
    chart('Cars traded directly with China, 12-month sum', `${CUST}; includes German and other brands built in China`, 'm', bn, [line('Sold to China', cn[0]), line('Bought from China', cn[1], C.accent)], { tipFmt: b1, zero: true }),
    chart('Batteries bought from abroad, 12-month sum', `${CUST}; China is what was shipped directly`, 'm', bn, [line('All countries', r12(mm('WORLD/batteries', 1))), line('China', r12(mm('CN/batteries', 1)), C.accent)], { tipFmt: b1, zero: true }),
    chart('Electric share of car exports and imports, by value', CUST, 'm', P0, [line('Exports', ratio(EX, X)), line('Imports', ratio(EM, M), C.accent)], { tipFmt: P1, zero: true }),
  ], undefined);
  const R = K.by, i = R.years.length - 1, o = R.years.indexOf('2017'), rows = Object.keys(R.rows).map((c) => { const v = R.rows[c].map((a) => a.map((z) => z / 1000)); return { n: R.names[c], x: v[0][i], x0: v[0][o], m: v[1][i], m0: v[1][o], e: v[0][i] ? (v[2][i] / v[0][i]) * 100 : 0 }; }).sort((a, b) => b.x - a.x);
  const mx = Math.max(...rows.map((r) => Math.max(r.x, r.m))), yr = R.years[i];
  root.append(...section('Exports and imports', 'Values, so a move can come from more cars or from dearer ones.', grids.node),
    ...section('By engine', 'Values in € billions.', panels(2, stacked('Cars sold abroad, by engine', CUST, K.years, eng(0), bn, (n) => col[n]), stacked('Cars bought from abroad, by engine', CUST, K.years, eng(1), bn, (n) => col[n]))),
    ...section('Where the cars go and come from', `The 20 largest partners in ${yr}, against 2017.`, flowLegend(), table([{ label: 'Country', get: (r) => r.n }, { label: 'Exports 2017', num: true, get: (r) => b1(r.x0) }, { label: `Exports ${yr}`, num: true, get: (r) => b1(r.x) }, { label: 'Change', num: true, tone: (r) => (r.x >= r.x0 ? 'up' : 'down'), get: (r) => (r.x0 ? `${fmt.signed(pct(r.x, r.x0), 0)}%` : 'n/a') }, { label: 'Electric share of exports', num: true, get: (r) => P0(r.e) },
      { label: 'Imports 2017', num: true, get: (r) => b1(r.m0) }, { label: `Imports ${yr}`, num: true, get: (r) => b1(r.m) }, { label: '', get: twoBars(mx) }], rows)),
    note('Passenger cars, new and used, by the country they are shipped to. Cars that German brands build in other countries and sell there never cross the German border, so they are not counted. Imports are under the country they were shipped from, so a car made in China and landed in a Belgian port counts as Belgian. The number of new cars registered in Germany by engine is on the Economy page.'));
}

// ---------------------------------------------------------------- United States and China
function uschina(root, D, params, setParam, By) {
  const m = (c, f) => r12(cmon(D, D.monthly[c][f])), us = [m('US', 0), m('US', 1)], cn = [m('CN', 0), m('CN', 1)], bal = { US: minus(...us), CN: minus(...cn) }, t = last(us[0])[0], ago = (p) => at(p, t - 365 * 864e5);
  const cell = (n, c) => { const [x, y] = [last(bal[c])[1], ago(bal[c])[1]]; return readingCell({ label: `Goods balance with ${n}`, value: b1(x), big: true, delta: x - y, deltaText: `${b1(y)} a year earlier`, when: cupto(D) }); };
  const W0 = m('WORLD', 0);
  root.append(panels(3, cell('the United States', 'US'), cell('China', 'CN'), readingCell({ label: 'Share of German exports they take', value: P1(((last(us[0])[1] + last(cn[0])[1]) / last(W0)[1]) * 100), big: true, when: `United States ${P1((last(us[0])[1] / last(W0)[1]) * 100)}, China ${P1((last(cn[0])[1] / last(W0)[1]) * 100)}` })));
  const by = (c) => yearly(D.cyears, D.annual[c][0]), bm = (c) => yearly(D.cyears, D.annual[c][1]), one = (c) => cmon(D, D.monthly[c][0]);
  const g = chartGrid([
    chart('Trade with the United States, 12-month sum', FSO, 'm', bn, [line('Exports', us[0]), line('Imports', us[1], C.accent)], { tipFmt: b1, zero: true }),
    chart('Trade with China, 12-month sum', FSO, 'm', bn, [line('Exports', cn[0]), line('Imports', cn[1], C.accent)], { tipFmt: b1, zero: true }),
    chart('Goods balance, 12-month sum', FSO, 'm', bn, [line('With the United States', bal.US, C.accent), line('With China', bal.CN, C.ok)], { tipFmt: b1, zero: true }),
    chart('Exports by month', FSO, 'm', bn, [line('To the United States', one('US'), C.accent), line('To China', one('CN'), C.ok)], { tipFmt: b1, zero: true }),
    chart('Goods balance by year since 2000', FSO, 'y', bn, [line('With the United States', minus(by('US'), bm('US')), C.accent), line('With China', minus(by('CN'), bm('CN')), C.ok)], { tipFmt: b1, zero: true }),
    chart('Share of German exports by year since 2000', FSO, 'y', P1, [line('United States', ratio(by('US'), by('WORLD')), C.accent), line('China', ratio(by('CN'), by('WORLD')), C.ok)], { zero: true }),
  ], undefined);
  const Y = By.years, i = Y.length - 1, a = Y.indexOf('2019'), tab = (c, f, verb) => {
    const rows = Object.entries(By.by[c]).map(([k, v]) => ({ n: D.chapters[k], a: v[f][a] / 1000, b: v[f][i] / 1000 })).sort((x, y) => y.b - x.b).slice(0, 10), b = panel(verb, `${CUST}, € billions`); b.body.classList.remove('chart');
    b.body.append(table([{ label: 'Product', get: (r) => r.n }, { label: Y[a], num: true, get: (r) => r.a.toFixed(1) }, { label: Y[i], num: true, get: (r) => r.b.toFixed(1) }, { label: 'Change', num: true, tone: (r) => (r.b >= r.a ? 'up' : 'down'), get: (r) => (r.a ? `${fmt.signed(pct(r.b, r.a), 0)}%` : 'n/a') }], rows)); return b.node; };
  const R = D.rely, n = R.years.length - 1, z = R.years.indexOf('2015'), sh = (r, j) => (r.WORLD[j] ? ((r.CN[j] || 0) / r.WORLD[j]) * 100 : null);
  const rel = Object.entries(R.rows).map(([k, r]) => ({ n: k, a: sh(r, z), m: sh(r, R.years.indexOf('2020')), b: sh(r, n), v: r.WORLD[n] })).sort((x, y) => y.b - x.b);
  root.append(...section('Two partners', 'Sums over twelve months, so a single busy month does not stand out.', g.node),
    ...section('What is traded', `The ten largest product groups in ${Y[i]}, against ${Y[a]}, the last year before the pandemic. What Germany bought is counted here only if it was shipped straight from the country: ${b1(By.total.CN[1][i] / 1000)} of the ${b1(D.annual.CN[1][D.cyears.indexOf(Y[i])] / 1000)} made in China, and ${b1(By.total.US[1][i] / 1000)} of the ${b1(D.annual.US[1][D.cyears.indexOf(Y[i])] / 1000)} made in the United States.`, panels(2, tab('US', 0, 'Sold to the United States'), tab('US', 1, 'Shipped straight from the United States'), tab('CN', 0, 'Sold to China'), tab('CN', 1, 'Shipped straight from China'))),
    ...section('How much comes straight from China', 'Chosen goods: China\'s share of what Germany buys from abroad, by value. These are the least it could be, because goods landed in another EU country first are not in them.', table([{ label: 'Goods', get: (r) => r.n }, { label: 'Share 2015', num: true, get: (r) => P0(r.a) }, { label: 'Share 2020', num: true, get: (r) => P0(r.m) }, { label: `Share ${R.years[n]}`, num: true, get: (r) => P0(r.b) }, { label: `All imports ${R.years[n]}`, num: true, get: (r) => (r.v >= 1000 ? b1(r.v / 1000) : `€${r.v}M`) }], rel)),
    note('Totals and balances are from the Federal Statistical Office, which books imports under the country that made the goods. It has no open table of products by country, so the product tables use Eurostat\'s customs data, which go by the country the goods were shipped from. Neither sees the Chinese or American parts inside other products.'));
}

// ---------------------------------------------------------------- Energy imports
function energy(root, D, params, setParam) {
  const Q = D.supply, f = (k, i) => monthly(D, D.fuel[k][i]).map(([t, v]) => [t, v]), net = r12(minus(f('all', 1), f('all', 0))), imp = r12(f('all', 1)), peak = imp.reduce((a, b) => (b[1] > a[1] ? b : a));
  const share = (t, n, y) => { const i = t.days.findIndex((d) => d.slice(0, 4) === y); return i < 0 ? null : (t.rows[n][i] / t.total[i]) * 100; }, G = Q.gas, O = Q.oil, K = Q.coal, gy = last(G.days).slice(0, 4), lead = Object.keys(G.rows).filter((n) => !n.startsWith('All')).sort((a, b) => last(G.rows[b]) - last(G.rows[a]))[0];
  root.append(panels(3,
    readingCell({ label: `Bill for imported energy, ${upto(D)}`, value: b1(last(imp)[1]), big: true, when: `highest: ${b1(peak[1])} in the 12 months to ${fmt.month(peak[0])}` }),
    readingCell({ label: 'Russia\'s share of gas imports, 2021', value: P0(share(G, 'Russia', '2021')), big: true, when: `${P0(share(O, 'Russia', '2021'))} of crude oil, ${P0(share(K, 'Russia', '2021'))} of hard coal` }),
    readingCell({ label: `Russia's share of gas imports, ${gy}`, value: P0(share(G, 'Russia', gy)), big: true, when: `${lead} is the largest gas supplier, with ${P0(share(G, lead, gy))}` })));
  const bcm = (v) => `${v.toFixed(0)} bcm`, mt = (v) => `${v.toFixed(0)} Mt`, cats = (t) => t.days.map((d) => d.slice(0, 4)), one = (t, n) => t.days.map((d, i) => [T(d), t.rows[n][i]]);
  const p = (t) => { const c = Object.fromEntries(Object.keys(t.rows).map((n, i) => [n, n === 'Russia' ? MIXC[1] : n.startsWith('All') ? MIXC[7] : [MIXC[0], MIXC[2], MIXC[3], MIXC[4], MIXC[5], MIXC[6]][i - 1] || MIXC[6]])); return (n) => c[n]; };
  const rest = combine(f('all', 1), [f('crude', 1), f('products', 1), f('coal', 1), f('power', 1)], (a, ...b) => a - b.reduce((x, y) => x + y, 0));
  const g = chartGrid([
    chart('Energy: imports and imports less exports, 12-month sum', CUST, 'm', bn, [line('Imports', imp), line('Imports less exports', net, C.accent)], { tipFmt: b1, zero: true }),
    chart('Imports by fuel, 12-month sum', `${CUST}; gas is not published on its own`, 'm', bn, [line('Crude oil', r12(f('crude', 1))), line('Fuels and oil products', r12(f('products', 1)), C.s2), line('Everything else, mostly gas', r12(rest), C.accent), line('Electricity', r12(f('power', 1)), C.ok), line('Coal', r12(f('coal', 1)), C.ref)], { tipFmt: b1, zero: true }),
  ], undefined);
  const g2 = chartGrid([
    chart('Gas arriving by country, a month', `${ES}, billion cubic metres`, 'm', (v) => `${v.toFixed(1)}`, [line('Russia', one(Q.gasm, 'Russia'), C.accent), line('Norway', one(Q.gasm, 'Norway')), line('Netherlands', one(Q.gasm, 'Netherlands'), C.s3), line('Belgium', one(Q.gasm, 'Belgium'), C.ok)], { tipFmt: (v) => `${v.toFixed(2)} bcm`, zero: true }),
    chart('Crude oil by country, a month', `${ES}, million tonnes`, 'm', (v) => `${v.toFixed(1)}`, [line('Russia', one(Q.oilm, 'Russia'), C.accent), line('United States', one(Q.oilm, 'United States')), line('Norway', one(Q.oilm, 'Norway'), C.s3), line('Kazakhstan', one(Q.oilm, 'Kazakhstan'), C.ok)], { tipFmt: (v) => `${v.toFixed(2)} Mt`, zero: true }),
  ], undefined);
  root.append(...section('What it costs', 'Oil, gas, coal and electricity from abroad.', g.node),
    ...section('Who supplies it, by year', 'Volumes, by the origin importers report. From 2016 to 2022 much of the gas was filed without a country, so the shares of Norway and the Netherlands were higher than shown in those years.', panels(1, stacked('Natural gas by country', `${ES}, billion cubic metres`, cats(G), G.rows, bcm, p(G))), panels(2, stacked('Crude oil by country', `${ES}, million tonnes`, cats(O), O.rows, mt, p(O)), stacked('Hard coal by country', `${ES}, million tonnes`, cats(K), K.rows, mt, p(K)))),
    ...section('Month by month since 2019', '', g2.node),
    note('The monthly gas figures show the country the pipeline comes in from, not where the gas was produced: before 2022 much of what arrived through Czechia and Poland was Russian too. Gas from the Netherlands and Belgium includes liquefied gas shipped there from elsewhere. March 2024 is left out for gas because the published total is smaller than its own parts. Customs keep the value of gas imports confidential. The months also include gas on its way through Germany to other countries, so they add up to more than the yearly figures. Yearly volumes come out about a year late.'));
}

// ---------------------------------------------------------------- Services and wealth abroad
function abroad(root, D, params, setParam) {
  const V = D.services, n = V.years.length - 1, y = V.years[n], W = S(D.wealth['FA/N_LE']), g12 = rolling(S(D.gdp), 4), I = D.invest, inc = rolling(S(D.bop.IN1), 4);
  const tr = V.rows.Travel;
  root.append(panels(3,
    readingCell({ label: `Services balance, ${y}`, value: b1(V.total[0][n] - V.total[1][n]), big: true, when: `sold ${b1(V.total[0][n])}, bought ${b1(V.total[1][n])}` }),
    readingCell({ label: `Travel balance, ${y}`, value: b1(tr[0][n] - tr[1][n]), big: true, when: `Germans spent ${b1(tr[1][n])} abroad, visitors spent ${b1(tr[0][n])} in Germany` }),
    readingCell({ label: 'Income from abroad, last four quarters', value: b1(last(inc)[1]), big: true, when: `net, through ${fmt.quarter(last(inc)[0])}` })));
  const rows = Object.entries(V.rows).map(([k, [x, m]]) => ({ n: k, x: x[n], m: m[n], b0: x[0] == null || m[0] == null ? null : x[0] - m[0] })).sort((a, b) => (b.x + b.m) - (a.x + a.m)), mx = Math.max(...rows.map((r) => Math.max(r.x, r.m)));
  const sv = (k) => V.years.map((yy, i) => [mid(yy), V.rows[k][0][i] == null || V.rows[k][1][i] == null ? null : V.rows[k][0][i] - V.rows[k][1][i]]).filter((p) => p[1] != null);
  const sq = (k) => rolling(S(D.income[k]), 4), qs = (k) => rolling(S(D.bop[k]), 4);
  const g = chartGrid([
    chart('Services sold and bought, last four quarters', ES, 'q', bn, [line('Sold', sq('S/CRE')), line('Bought', sq('S/DEB'), C.accent)], { tipFmt: b1 }),
    chart('Balance by type of service, a year', ES, 'y', bn, [line('Travel', sv('Travel'), C.accent), line('Business services', sv('Business services')), line('Licences and patents', sv('Licences and patents'), C.ok), line('Transport', sv('Transport'), C.s3), line('Computer and telecom', sv('Computer and telecom services'), C.s2)], { tipFmt: b1, zero: true }),
  ], undefined);
  const w = (k) => S(D.wealth[`${k}/N_LE`]);
  const g2 = chartGrid([
    chart('What Germany owns abroad, less what it owes', ES, 'q', bn, [line('Net wealth abroad', W, C.accent)], { zero: true }),
    chart('Net wealth abroad, % of GDP', ES, 'q', P0, [line('Net wealth abroad / GDP', ratio(W, g12), C.accent)], { tipFmt: P1, zero: true }),
    chart('Owned abroad and owed abroad', ES, 'q', bn, [line('Owned', S(D.wealth['FA/A_LE'])), line('Owed', S(D.wealth['FA/L_LE']), C.accent)], { zero: true }),
    chart('Net wealth abroad by type', `${ES}; reserves are on the first page`, 'q', bn, [line('Direct investment', w('D__F')), line('Shares and bonds', w('P__F'), C.accent), line('Loans and deposits', w('O__F'), C.s3)], { zero: true }),
    chart('Income from abroad, net, last four quarters', ES, 'q', bn, [line('Direct investment', qs('D4P__D__F')), line('Shares and bonds', qs('D4P__P__F'), C.accent), line('Loans and deposits', qs('D4P__O__F'), C.s3)], { tipFmt: b1, zero: true }),
    chart('Trading goods that never enter Germany, net, last four quarters', `${ES} (merchanting)`, 'q', bn, [line('Net earnings', qs('G2'))], { tipFmt: b1, zero: true }),
  ], undefined);
  const val = (a, yy) => a.find((p) => p[0] === yy)?.[1], fd = I.rows.map((r) => ({ n: r.n, o0: val(r.out, '2013'), o: val(r.out, I.year), i0: val(r.in, '2013'), i: val(r.in, I.year) })).sort((a, b) => (b.o || 0) - (a.o || 0)), v1 = (k) => (r) => (r[k] == null ? 'n/a' : b1(r[k]).replace('−€0.0B', '€0.0B'));
  root.append(...section('Services', 'Germany buys more services than it sells, mostly because Germans spend so much on travel abroad.', g.node),
    ...section(`Services by type, ${y}`, '', legend([{ name: 'Sold', color: 'var(--color-cool)', box: true }, { name: 'Bought', color: 'var(--series-3)', box: true }]), table([{ label: 'Service', get: (r) => r.n }, { label: 'Sold', num: true, get: (r) => b1(r.x) }, { label: 'Bought', num: true, get: (r) => b1(r.m) }, { label: 'Balance', num: true, tone: (r) => (r.x >= r.m ? 'pos' : 'neg'), get: (r) => b1(r.x - r.m) }, { label: `Balance ${V.years[0]}`, num: true, get: (r) => (r.b0 == null ? 'n/a' : b1(r.b0)) }, { label: '', get: twoBars(mx) }], rows)),
    ...section('Wealth abroad', 'Years of surpluses have made Germany one of the world\'s largest net lenders.', g2.node),
    ...section('Companies owned across borders', `Direct investment at the end of ${I.year}, with 2013 for comparison. All countries: Germans own ${b1(last(I.total.out)[1])} abroad, and foreigners own ${b1(last(I.total.in)[1])} in Germany.`, table([{ label: 'Country', get: (r) => r.n }, { label: 'Owned there by Germans, 2013', num: true, get: v1('o0') }, { label: I.year, num: true, get: v1('o') }, { label: 'Owned in Germany from there, 2013', num: true, get: v1('i0') }, { label: I.year, num: true, get: v1('i') }], fd)),
    note('Direct investment is a lasting stake of 10% or more in a company. It is booked under the first country the money goes to, so the Netherlands and Luxembourg, home to many holding companies, look larger than they are. China does not include Hong Kong.'));
}
