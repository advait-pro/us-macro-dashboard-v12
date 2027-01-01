// Japan: balance of payments and trade. Data: site/data/jp_trade.json (Ministry of Finance, Japan Customs, Bank of Japan),
// built by scripts/jp_trade.py and jp_site.py. Amounts are in billions of yen.
import { h, timeChart, legend } from '../charts.js';
import { load, T, fmt, last, at, rolling, ratio, combine } from '../data.js';
import { viewHead, section, failed, panel, panels, note, control, seg, select, table, readingCell } from '../ui.js';
import { controls, rangeControl, C } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';

const H = 'Balance of payments and trade', MF = 'Ministry of Finance', CU = 'Japan Customs', BJ = 'Bank of Japan';
const MIXC = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)', 'var(--series-2)', '#8a6fb0', '#c08a3e', 'var(--color-neutral-400, #9aa3ad)'];
const neg = (v) => (v < 0 ? '−' : '');
const Y0 = (v) => (Math.abs(v) >= 1000 ? `${neg(v)}¥${(Math.abs(v) / 1000).toFixed(Math.abs(v) >= 1e5 ? 0 : 1).replace(/\.0$/, '')}T` : `${neg(Math.round(v))}¥${Math.abs(v).toFixed(0)}B`);
const Y1 = (v) => (Math.abs(v) >= 1000 ? `${neg(v)}¥${(Math.abs(v) / 1000).toFixed(Math.abs(v) >= 1e5 ? 1 : 2)}T` : `${neg(Math.round(v))}¥${Math.abs(v).toFixed(0)}B`);
const P0 = (v) => `${neg(Math.round(v))}${Math.abs(v).toFixed(0)}%`, P1 = (v) => `${neg(v)}${Math.abs(v).toFixed(1)}%`, D1 = (v) => v.toFixed(1), D0 = (v) => v.toFixed(0);
const S = (a, k = 1) => (a || []).map(([d, v]) => [T(d), v * k]);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const bars = (name, points, color = C.s1, more = {}) => line(name, points, color, { type: 'bar', ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const r12 = (p) => rolling(p, 12), mid = (y) => Date.UTC(+y, 6, 1);
const minus = (a, b) => combine(a, [b], (x, y) => x - y);
const byYear = (p) => { const o = {}; for (const [t, v] of p) (o[new Date(t).getUTCFullYear()] ||= []).push(v); return Object.fromEntries(Object.entries(o).filter(([, v]) => v.length === 12).map(([y, v]) => [y, v.reduce((a, b) => a + b, 0)])); };
const mon = (D, arr) => arr.map((v, i) => [T(`${D.months[D.months.length - arr.length + i]}-01`), v]).filter((p) => p[1] != null);
const pct = (now, then) => (then ? (now / then - 1) * 100 : null);
const upto = (p) => `12 months to ${fmt.month(last(p)[0])}`;
const before = (p, n = 1) => at(p, last(p)[0] - n * 365.25 * 864e5);
const signed = (v, d = 0) => `${fmt.signed(v, d)}%`;
const stacked = (title, src, cats, rows, yFmt, colors = MIXC, tall = true) => {
  const b = panel(title, src, tall ? { chartCls: 'tall' } : {});
  b.head.after(legend(Object.keys(rows).map((n, i) => ({ name: n, color: colors[i], box: true }))));
  requestAnimationFrame(() => barChart(b.body, { cats, stacked: true, label: title, yFmt, series: Object.keys(rows).map((n, i) => ({ name: n, color: colors[i], values: Object.fromEntries(cats.map((y) => [y, rows[n](y)])) })) }));
  return b.node;
};

const PARTNER = { US: 'United States', CN: 'China', KR: 'South Korea', TW: 'Taiwan', HK: 'Hong Kong', AU: 'Australia', TH: 'Thailand', VN: 'Vietnam', DE: 'Germany', SG: 'Singapore', AE: 'United Arab Emirates', SA: 'Saudi Arabia', MY: 'Malaysia', ID: 'Indonesia', PH: 'Philippines', IN: 'India', GB: 'United Kingdom', NL: 'Netherlands', FR: 'France', IT: 'Italy', CH: 'Switzerland', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', RU: 'Russia', QA: 'Qatar', KW: 'Kuwait' };
const BLOC = { ASEAN: 'ASEAN', EU: 'European Union', MIDEAST: 'Middle East', LATAM: 'Latin America', AFRICA: 'Africa' };
const SOLD = { cars: 'Passenger cars', machines: 'Machinery', electrical: 'Electrical goods, without chips', chemicals: 'Chemicals and medicines', chips: 'Chips and other semiconductors', materials: 'Metals, glass, paper, textiles and the like', chipmach: 'Chip-making machines', steel: 'Iron and steel', parts: 'Car parts', gold: 'Gold', raw: 'Raw materials and fuels', instruments: 'Scientific and optical instruments', vehicles: 'Trucks, buses and motorcycles', othermove: 'Ships, aircraft and rail', food: 'Food and drink', other: 'Everything else' };
const BOUGHT = { crude: 'Crude oil', food: 'Food and drink', materials: 'Metals, textiles and other materials', electrical: 'Electrical goods, without chips and phones', raw: 'Ores, wood and other raw materials', machines: 'Machinery, without computers', chemicals: 'Chemicals, without medicines', lng: 'Liquefied natural gas', medicines: 'Medicines', phones: 'Phones and network gear', computers: 'Computers and parts', chips: 'Chips and other semiconductors', clothing: 'Clothing', vehicles: 'Cars, trucks and parts', fuels: 'Oil products and other fuels', coal: 'Coal', othermove: 'Ships, aircraft and rail', other: 'Everything else' };

const SUBS = [['bop', 'Balance of payments'], ['trade', 'Trade in goods'], ['cars', 'Cars and chips'], ['uschina', 'United States and China'], ['energy', 'Energy imports'], ['abroad', 'Income and wealth abroad'], ['yen', 'The yen']];
const INTRO = {
  bop: 'Everything Japan earns from and pays to other countries. The surplus no longer comes from selling goods: it comes from what Japanese companies and savers own abroad.',
  trade: 'Who Japan trades with and what it buys and sells, from 1979.',
  cars: 'Two industries carry much of what Japan sells abroad: cars, and the machines and materials the world needs to make chips.',
  uschina: 'Japan\'s two largest trading partners. It sells far more to the United States than it buys there, and with China it is the other way round.',
  energy: 'Japan has almost no oil, gas or coal of its own. This page follows what it pays for them, who supplies them, and how much the exchange rate adds to the bill.',
  abroad: 'Japan owns far more in other countries than it owes them. This page shows what that wealth earns, and how travel and digital services pull in opposite directions.',
  yen: 'What the yen buys, how far it has fallen against all trading partners together, and how the government has stepped in.',
};

export const jptrade = { SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  let D;
  try { D = await load('jp_trade.json'); } catch (e) { root.append(viewHead(H, INTRO[sub]), failed('Japanese trade data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, INTRO[sub]));
  ({ bop, trade, cars, uschina, energy, abroad, yen })[sub](root, D, params, setParam);
} };
const flow = (D) => (k) => S(D.flows[k]);
const gdpYear = (D) => { const g = S(D.gdp); return rolling(g, 4).map(([t, v]) => [t + 62 * 864e5, v / 4]); }; // quarters are published at a yearly rate
const perGdp = (D, sum) => gdpYear(D).map(([t, v]) => { const p = at(sum, t); return p && Math.abs(p[0] - t) < 20 * 864e5 ? [p[0], (p[1] / v) * 100] : null; }).filter(Boolean);

// ---------------------------------------------------------------- Balance of payments
function bop(root, D, params, setParam) {
  const q = flow(D), s = (k) => r12(q(k)), ca = s('CA'), was = before(ca), g = perGdp(D, ca), inc = s('PRIM'), goods = s('GOODS');
  root.append(panels(3,
    readingCell({ label: `Current account, ${upto(ca)}`, value: Y1(last(ca)[1]), big: true, delta: last(ca)[1] - was[1], deltaText: `${Y1(was[1])} a year earlier`, when: `surplus, ${P1(last(g)[1])} of GDP in the year to ${fmt.month(last(g)[0])}` }),
    readingCell({ label: `Income from abroad, ${upto(inc)}`, value: Y1(last(inc)[1]), big: true, when: 'net: interest, dividends and profits earned abroad, less what foreigners earn in Japan' }),
    readingCell({ label: `Goods and services balance, ${upto(goods)}`, value: Y1(last(s('GS'))[1]), big: true, when: `goods ${Y1(last(goods)[1])}, services ${Y1(last(s('SERV'))[1])}` })));
  let freq = params.get('f') === 'm' ? 'm' : 'a', x0;
  const rc = rangeControl(params, setParam, (v) => { x0 = v; draw(); }); x0 = rc.x0;
  root.append(controls(rc.node, control('Frequency', seg([['a', 'Yearly'], ['m', '12-month sum']], freq, (v) => { freq = v; setParam('f', v === 'a' ? null : v); draw(); }, 'Frequency'))));
  const CA = [['GOODS', 'Goods', C.s1], ['SERV', 'Services', C.s2], ['PRIM', 'Income from abroad', C.s3], ['SEC', 'Transfers', C.s4]];
  const FA = [['FDI', 'Companies', C.s1], ['PORT', 'Shares and bonds', C.s2], ['OTHER', 'Loans and deposits', C.s3], ['DERIV', 'Derivatives', C.s4], ['RES', 'Government reserves', C.accent]];
  const tf = (k) => (freq === 'm' ? r12(q(k)) : Object.entries(byYear(q(k))).map(([y, v]) => [mid(y), v]));
  const pCA = panel('Current account and its mix', MF, { chartCls: 'tall' }), pFA = panel('Where the money went', `${MF}; above zero means Japan put money abroad on net`, { chartCls: 'tall' });
  pCA.head.after(legend([...CA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Current account', color: C.accent }]));
  pFA.head.after(legend([...FA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Total', color: 'var(--color-ink-2)' }]));
  const draw = () => {
    const o = { yFmt: Y0, tipFmt: Y1, freq: freq === 'm' ? 'm' : 'y', x0, x1: Date.now() };
    timeChart(pCA.body, { ...o, series: [...CA.map(([k, n, c]) => bars(n, tf(k), c, { stack: true })), line('Current account', tf('CA'), C.accent)], label: 'Current account mix' });
    timeChart(pFA.body, { ...o, series: [...FA.map(([k, n, c]) => bars(n, tf(k), c, { stack: true })), line('Total', tf('FIN'), 'var(--color-ink-2)')], label: 'Financial account mix' });
  };
  const Y = Object.fromEntries(['CA', 'GOODS', 'SERV', 'PRIM', 'SEC', 'CAP', 'FIN', 'RES', 'ERR'].map((k) => [k, byYear(q(k))])), ys = Object.keys(Y.CA).sort(), gy = Object.fromEntries(gdpYear(D).filter(([t]) => new Date(t).getUTCMonth() >= 10).map(([t, v]) => [new Date(t).getUTCFullYear(), v]));
  const c = (label, k, tone) => ({ label, num: true, tone: tone ? (y) => (Y[k][y] > 0 ? 'pos' : 'neg') : undefined, get: (y) => `${neg(Y[k][y])}${Math.abs(Y[k][y] / 1000).toFixed(1)}` });
  const turn = ys.find((y) => Y.PRIM[y] > Y.GOODS[y] && ys.filter((z) => z >= y).every((z) => Y.PRIM[z] > Y.GOODS[z]));
  const grid = chartGrid([
    chart('Current account, % of GDP', `${MF}, Cabinet Office`, 'q', P1, [line('Current account', g, C.accent)], { zero: true }),
    chart('Goods: sold and bought, 12-month sum', MF, 'm', Y0, [line('Exports', s('GOODSX')), line('Imports', s('GOODSM'), C.accent)], { tipFmt: Y1 }),
    chart('Goods surplus and income from abroad, 12-month sum', MF, 'm', Y0, [line('Goods', goods), line('Income from abroad', inc, C.accent)], { tipFmt: Y1, zero: true }),
    chart('Errors, 12-month sum', `${MF}; what the accounts cannot match`, 'm', Y0, [bars('Errors and omissions', s('ERR'))], { tipFmt: Y1, zero: true }),
  ], undefined);
  // who the balance is with: the two latest full years against the first
  const A = D.places.byca, I = D.places.byincome, yr = last(Object.keys(A.Total).sort()), first = '2019', lab = { 'U.S.A.': 'United States', 'P.R.China': 'China', 'Hong Kong': 'Hong Kong', Taiwan: 'Taiwan', 'R.Korea': 'South Korea', ASEAN: 'ASEAN countries', India: 'India', EU: 'European Union', 'U.K.': 'United Kingdom', 'Cayman Islands': 'Cayman Islands', Australia: 'Australia', 'Middle East': 'Middle East' };
  const rows = Object.entries(lab).filter(([k]) => A[k] && I[k]).map(([k, n]) => ({ n, a: A[k][first], b: A[k][yr], i: I[k][yr] })).sort((x, y) => y.b - x.b);
  root.append(...section('Balance of payments', '', panels(2, pCA.node, pFA.node)),
    ...section('Yearly totals', `¥ trillions. Income from abroad has been larger than the goods balance in every year since ${turn}.`, table([{ label: 'Year', get: (y) => y }, c('Current account', 'CA', 1), c('Goods', 'GOODS', 1), c('Services', 'SERV'), c('Income', 'PRIM'), c('Transfers', 'SEC'), c('Put abroad', 'FIN'), c('Reserves', 'RES'), c('Errors', 'ERR'), { label: '% of GDP', num: true, get: (y) => (gy[y] ? P1((Y.CA[y] / gy[y]) * 100) : 'n/a') }], ys.slice(-12).reverse())),
    ...section('The long view', '', grid.node),
    ...section('Who the surplus is with', `Current account by country. Trade, services and income together, so a country Japan buys a lot from can still show a surplus if Japanese companies earn well there.`, table([{ label: 'Partner', get: (r) => r.n }, { label: `Current account ${first}`, num: true, tone: (r) => (r.a >= 0 ? 'pos' : 'neg'), get: (r) => Y1(r.a) }, { label: `Current account ${yr}`, num: true, tone: (r) => (r.b >= 0 ? 'pos' : 'neg'), get: (r) => Y1(r.b) }, { label: `of which income from there, ${yr}`, num: true, get: (r) => Y1(r.i) }], rows)),
    note('Before inflation and not adjusted for the season. Income from abroad is what the official tables call primary income; transfers, or secondary income, are payments with nothing given in return, such as aid, and money sent home by foreign workers. The last months are provisional. The Cayman Islands stand out because many investment funds are registered there.'));
  draw();
}

// ---------------------------------------------------------------- Trade in goods
function trade(root, D, params, setParam) {
  const ALLX = Object.values(D.goods.X), ALLM = Object.values(D.goods.M), tot = (G) => mon(D, D.months.map((_, i) => (G.every((a) => a[i] != null) ? G.reduce((z, a) => z + a[i], 0) : null)));
  const WX = tot(ALLX), WM = tot(ALLM), X = r12(WX), M = r12(WM), lastX = last(X), now = upto(X), bal = minus(X, M);
  const totY = (s) => { const o = {}; for (const g of Object.values(D.goodsyear[s])) for (const [y, v] of Object.entries(g)) o[y] = (o[y] || 0) + v; return o; }, tx = totY('X'), tm = totY('M'), years = Object.keys(tx).sort();
  root.append(panels(3,
    readingCell({ label: `Exports of goods, ${now}`, value: Y1(lastX[1]), big: true, delta: lastX[1] - before(X)[1], deltaText: `${signed(pct(lastX[1], before(X)[1]), 1)} on a year earlier` }),
    readingCell({ label: `Imports of goods, ${now}`, value: Y1(last(M)[1]), big: true, when: `${signed(pct(last(M)[1], before(M)[1]), 1)} on a year earlier` }),
    readingCell({ label: `Trade balance, ${now}`, value: Y1(last(bal)[1]), big: true, when: `${Y1(before(bal)[1])} a year earlier; imports include freight and insurance` })));
  let per = years.includes(params.get('y')) ? params.get('y') : '12', sel = PARTNER[params.get('tc')] || BLOC[params.get('tc')] ? params.get('tc') : null;
  const sum = (a, back) => { const n = a.length - 12 * back, v = a.slice(n - 12, n); return v.every((z) => z != null) ? v.reduce((x, y) => x + y, 0) : null; };
  const two = (c, back) => (per === '12' ? D.partners[c].map((a) => sum(a, back)) : D.years[c][String(per - back)] || [null, null]);
  const part = h('section', { class: 'panel' }), hist = panel('', `${CU}, yearly`, { cls: 'span-all' }), goods = h('div');
  const chg = (label, a, b) => ({ label, num: true, tone: (r) => (r[b] ? (r[a] >= r[b] ? 'up' : 'down') : ''), get: (r) => (r[b] ? signed(pct(r[a], r[b])) : 'n/a') });
  const twoBars = (mx) => (r) => h('div', { class: 'bar-cell' }, h('i', { style: `width:${Math.max(2, (r.x / mx) * 90)}px` }), h('i', { class: 'm', style: `width:${Math.max(2, (r.m / mx) * 90)}px` }));
  const draw = () => {
    const wx = per === '12' ? lastX[1] : tx[per], wm = per === '12' ? last(M)[1] : tm[per], when = per === '12' ? now : per;
    const names = { ...PARTNER, ...BLOC }, rows = Object.keys(names).filter((c) => D.partners[c]).map((c) => { const [x, m] = two(c, 0), [x0, m0] = two(c, 1); return { c, n: names[c], x, m, x0, m0, b: !!BLOC[c] }; }).filter((r) => r.x != null).sort((a, b) => a.b - b.b || (b.x + b.m) - (a.x + a.m)), shown = [...rows.filter((r) => !r.b).slice(0, 20), ...rows.filter((r) => r.b)];
    const mx = Math.max(...shown.map((r) => Math.max(r.x, r.m)));
    part.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `Largest partners, ${when}`), h('span', { class: 'src' }, `${CU}; all countries: exports ${Y1(wx)}, imports ${Y1(wm)}`)), legend([{ name: 'Exports', color: 'var(--color-cool)', box: true }, { name: 'Imports', color: 'var(--series-3)', box: true }]),
      table([{ label: 'Partner', get: (r) => r.n }, { label: 'Exports', num: true, get: (r) => Y1(r.x) }, chg('On a year', 'x', 'x0'), { label: 'Imports', num: true, get: (r) => Y1(r.m) }, chg('On a year', 'm', 'm0'), { label: 'Balance', num: true, tone: (r) => (r.x >= r.m ? 'pos' : 'neg'), get: (r) => Y1(r.x - r.m) }, { label: 'Share of trade', num: true, get: (r) => P1(((r.x + r.m) / (wx + wm)) * 100) }, { label: '', get: twoBars(mx) }], shown, { selected: shown.findIndex((r) => r.c === sel), onRow: (r) => { sel = sel === r.c ? null : r.c; setParam('tc', sel); draw(); } }), note('Select a partner to see its history from 1979. The groups at the bottom overlap with the countries above them.'));
    hist.head.querySelector('h3').textContent = `${sel ? names[sel] : 'All countries'}: exports, imports and balance`;
    if (!hist.head.nextSibling?.classList?.contains('legend')) hist.head.after(legend([{ name: 'Exports', color: C.s1 }, { name: 'Imports', color: C.s3 }, { name: 'Balance', color: C.accent, box: true }]));
    const ser = (i) => (sel ? Object.entries(D.years[sel]).map(([y, v]) => [mid(y), v[i]]) : Object.entries(i ? tm : tx).map(([y, v]) => [mid(y), v])), a = ser(0), b = ser(1);
    timeChart(hist.body, { series: [bars('Balance', minus(a, b), C.accent), line('Exports', a), line('Imports', b, C.s3)], yFmt: Y0, tipFmt: Y1, freq: 'y', label: 'Trade history' });
    const old = per === '12' ? null : String(per - 1);
    const tab = (s, label, title) => {
      const v = (k, back) => (per === '12' ? sum(D.goods[s][k], back) : D.goodsyear[s][k][back ? old : per]), all = s === 'X' ? wx : wm, list = Object.keys(label).map((k) => ({ k, n: label[k], v: v(k, 0), p: v(k, 1), y19: D.goodsyear[s][k]['2019'] })).sort((x, y) => (x.k === 'other') - (y.k === 'other') || y.v - x.v), b = panel(title, `${CU}, ${when}`, {}); b.body.classList.remove('chart');
      const top = Math.max(...list.map((r) => r.v));
      b.body.append(table([{ label: 'Goods', get: (r) => r.n }, { label: 'Value', num: true, get: (r) => Y1(r.v) }, { label: 'Share', num: true, get: (r) => P1((r.v / all) * 100) }, chg('On a year', 'v', 'p'), { label: '', get: (r) => h('div', { class: 'bar-cell' }, h('i', { style: `width:${Math.max(2, (r.v / top) * 70)}px` })) }], list)); return b.node; };
    goods.replaceChildren(panels(2, tab('X', SOLD, 'What Japan sells'), tab('M', BOUGHT, 'What Japan buys')));
  };
  const of = (c, i, W) => ratio(r12(mon(D, D.partners[c][i])), W), g = (s, k) => ratio(Object.entries(D.goodsyear[s][k]).map(([y, v]) => [mid(y), v]), Object.entries(s === 'X' ? tx : tm).map(([y, v]) => [mid(y), v])), add = (...a) => combine(a[0], a.slice(1), (...v) => v.reduce((x, y) => x + y, 0));
  const pies = (i, t) => (c) => Object.entries(D.years[c]).filter(([y]) => t[y]).map(([y, v]) => [mid(y), (v[i] / t[y]) * 100]), px = pies(0, tx), pm = pies(1, tm);
  const grid = chartGrid([
    chart('Exports and imports, 12-month sum', CU, 'm', Y0, [line('Exports', X), line('Imports', M, C.accent)], { tipFmt: Y1 }),
    chart('Trade balance by month', CU, 'm', Y0, [bars('Exports less imports', minus(WX, WM))], { tipFmt: Y1, zero: true }),
    chart('Share of exports by partner', `${CU}, yearly since 1988`, 'y', P0, [line('United States', px('US'), C.accent), line('China', px('CN'), C.ok), line('ASEAN', px('ASEAN')), line('European Union', px('EU'), C.s3)], { tipFmt: P1, zero: true }),
    chart('Share of imports by partner', `${CU}, yearly since 1988`, 'y', P0, [line('United States', pm('US'), C.accent), line('China', pm('CN'), C.ok), line('ASEAN', pm('ASEAN')), line('Middle East', pm('MIDEAST'), C.s3)], { tipFmt: P1, zero: true }),
    chart('Share of exports by kind', `${CU}, yearly since 1988`, 'y', P0, [line('Cars, trucks and parts', add(g('X', 'cars'), g('X', 'parts'), g('X', 'vehicles')), C.accent), line('Electrical goods and chips', add(g('X', 'electrical'), g('X', 'chips'))), line('Machinery', add(g('X', 'machines'), g('X', 'chipmach')), C.s3), line('Chemicals and medicines', g('X', 'chemicals'), C.ok)], { tipFmt: P1, zero: true }),
    chart('Share of imports by kind', `${CU}, yearly since 1988`, 'y', P0, [line('Oil, gas and coal', add(g('M', 'crude'), g('M', 'lng'), g('M', 'coal'), g('M', 'fuels')), C.accent), line('Food and drink', g('M', 'food'), C.ok), line('Chips, phones, computers and electrical goods', add(g('M', 'electrical'), g('M', 'chips'), g('M', 'phones'), g('M', 'computers'))), line('Medicines', g('M', 'medicines'), C.s3)], { tipFmt: P1, zero: true }),
  ], undefined);
  root.append(...section('Trade in goods', '', controls(control('Period', select([['12', now], ...years.slice().reverse().map((y) => [y, y])], per, (v) => { per = v; setParam('y', v === '12' ? null : v); draw(); }, 'Period'))), panels(1, part, hist.node)), ...section('What is traded', '', goods), ...section('How it has moved', '', grid.node),
    note('Values in yen, before inflation and not adjusted for the season, so a weaker yen raises both sides. Exports are valued at the Japanese port, imports with freight and insurance. Imports are booked under the country that made the goods, exports under their final destination. The latest month of imports is provisional. The European Union and ASEAN are the customs office\'s own totals. Everything else includes gold on the import side and re-exports on the export side.'));
  draw();
}

// ---------------------------------------------------------------- Cars and chips
function cars(root, D) {
  const B = D.bymonth.X, v = (k, c, i = 0) => mon(D, B[k][c].map((p) => p[i])), sumv = (k, c, i) => r12(v(k, c, i)), carV = sumv('cars', 'ALL'), carN = sumv('cars', 'ALL', 1), usV = sumv('cars', 'United States'), usN = sumv('cars', 'United States', 1), mach = (c) => r12(v('chipmach', c).filter(([t]) => t >= Date.UTC(2007, 0, 1))), chipM = mach('ALL'), chX = sumv('chips', 'ALL');
  const W = r12(mon(D, D.months.map((_, i) => Object.values(D.goods.X).reduce((z, a) => z + (a[i] ?? NaN), 0))).filter((p) => !Number.isNaN(p[1]))), rate = S(D.usd);
  // the average price of a car sent to the United States: value over number, three months together because single months jump about
  const r3 = (p) => rolling(p, 3), priceY = combine(r3(v('cars', 'United States')), [r3(v('cars', 'United States', 1))], (a, n) => (n ? (a / n) * 1000 : null)), price$ = combine(r3(combine(v('cars', 'United States'), [rate], (a, x) => a / x)), [r3(v('cars', 'United States', 1))], (a, n) => (n ? (a / n) * 1e9 : null));
  const usShare = (usV.at(-1)[1] / carV.at(-1)[1]) * 100, cn = mach('China');
  root.append(panels(3,
    readingCell({ label: `Passenger cars sold abroad, ${upto(carV)}`, value: Y1(last(carV)[1]), big: true, when: `${(last(carN)[1] / 1e6).toFixed(2)} million cars, new and used; ${P1((last(carV)[1] / last(W)[1]) * 100)} of all exports` }),
    readingCell({ label: 'Share of car exports going to the United States', value: P0(usShare), big: true, when: `by value; ${(last(usN)[1] / 1e6).toFixed(2)} million cars in the ${upto(usN)}` }),
    readingCell({ label: `Chip-making machines sold abroad, ${upto(chipM)}`, value: Y1(last(chipM)[1]), big: true, when: `${P0((last(cn)[1] / last(chipM)[1]) * 100)} of them to China` })));
  const k$ = (x) => `$${(x / 1000).toFixed(0)}K`, yM = (x) => `¥${x.toFixed(1)}M`, mil = (x) => `${x.toFixed(1)}M`;
  const g1 = chartGrid([
    chart('Passenger cars sold abroad, 12-month sum', CU, 'm', Y0, [line('All countries', carV), line('United States', usV, C.accent)], { tipFmt: Y1, zero: true }),
    chart('Number of cars sold abroad, 12-month sum', `${CU}, millions; new and used`, 'm', mil, [line('All countries', carN.map(([t, x]) => [t, x / 1e6])), line('United States', usN.map(([t, x]) => [t, x / 1e6]), C.accent)], { tipFmt: (x) => `${x.toFixed(2)}M`, zero: true }),
    chart('Average value of a car sent to the United States, in yen', `${CU}, three-month average`, 'm', yM, [line('Value per car', priceY)], { tipFmt: (x) => `¥${x.toFixed(2)}M` }),
    chart('The same, in dollars', `${CU}, ${BJ}; three-month average`, 'm', k$, [line('Value per car', price$, C.accent)], { tipFmt: (x) => `$${fmt.num(Math.round(x))}` }),
  ], undefined);
  const g2 = chartGrid([
    chart('Chips and chip-making machines, 12-month sum', `${CU}; chips include other semiconductors`, 'm', Y0, [line('Chips sold abroad', chX), line('Chips bought from abroad', r12(mon(D, D.goods.M.chips)), C.accent), line('Chip-making machines sold abroad', chipM, C.ok)], { tipFmt: Y1, zero: true }),
    chart('Chip-making machines by buyer, 12-month sum', CU, 'm', Y0, [line('China', cn, C.accent), line('Taiwan', mach('Taiwan')), line('South Korea', mach('South Korea'), C.ok), line('United States', mach('United States'), C.s3)], { tipFmt: Y1, zero: true }),
    chart('China\'s share of chip-making machines sold', CU, 'm', P0, [line('Last 12 months', ratio(cn, chipM), C.accent)], { tipFmt: P1, zero: true }),
    chart('Cars and chip-related goods, share of exports', `${CU}, 12-month sum`, 'm', P0, [line('Passenger cars', ratio(carV, W), C.accent), line('Chips and chip-making machines', ratio(combine(chX, [chipM], (a, b) => a + b), W))], { tipFmt: P1, zero: true }),
  ], undefined);
  const yr = D.full, tab = (s, k, title, unit) => { const now = D.by[s][k][yr], then = D.by[s][k]['2019'], list = Object.keys(now).filter((n) => n !== 'ALL' && n !== 'MIDEAST' && !/^\d/.test(n)).sort((a, b) => now[b][0] - now[a][0]).slice(0, 10), b = panel(title, `${CU}, ${yr}`); b.body.classList.remove('chart');
    b.body.append(table([{ label: 'Country', get: (n) => n }, { label: '2019', num: true, get: (n) => (then[n] ? Y1(then[n][0]) : 'n/a') }, { label: yr, num: true, get: (n) => Y1(now[n][0]) }, { label: 'Share', num: true, get: (n) => P0((now[n][0] / now.ALL[0]) * 100) }, ...(unit ? [{ label: 'Cars', num: true, get: (n) => `${fmt.num(Math.round(now[n][1] / 1000))}K` }, { label: 'Value per car', num: true, get: (n) => `¥${((now[n][0] / now[n][1]) * 1000).toFixed(1)}M` }] : [])], list)); return b.node; };
  root.append(...section('Cars', 'The United States raised its tariff on cars from Japan to 27.5% in April 2025 and lowered it to 15% that September. The value per car shows how much of it exporters took on themselves: it falls when they cut prices, or when cheaper models make up more of the shipment.', g1.node),
    ...section('Chips, and the machines that make them', 'Japan makes a smaller share of the world\'s chips than it did in the 1980s, but its machines and materials are used in chip factories everywhere.', g2.node),
    ...section(`Where they went in ${yr}`, '', panels(2, tab('X', 'cars', 'Passenger cars sold abroad', true), tab('X', 'chipmach', 'Chip-making machines sold abroad'), tab('X', 'chips', 'Chips sold abroad'), tab('M', 'chips', 'Chips bought from abroad'))),
    note('Values are those at the Japanese port, before any tariff. Value per car covers new and used cars together, which is why it is low for some countries. Cars that Japanese brands build in the United States, Thailand or elsewhere are never shipped from Japan, so they are not counted. Chip-making machines have had their own line in the customs tables since 2007; before that they were part of machinery. Hong Kong passes much of what it buys on to other places.'));
}

// ---------------------------------------------------------------- United States and China
function uschina(root, D) {
  const m = (c, f) => r12(mon(D, D.partners[c][f])), us = [m('US', 0), m('US', 1)], cn = [m('CN', 0), m('CN', 1)], bal = { US: minus(...us), CN: minus(...cn) };
  const W = r12(mon(D, D.months.map((_, i) => Object.values(D.goods.X).reduce((z, a) => z + (a[i] ?? NaN), 0))).filter((p) => !Number.isNaN(p[1])));
  const cell = (n, c) => { const x = last(bal[c])[1], y = before(bal[c])[1]; return readingCell({ label: `Goods balance with ${n}`, value: Y1(x), big: true, delta: x - y, deltaText: `${Y1(y)} a year earlier`, when: upto(bal[c]) }); }, sh = (p) => (last(p)[1] / last(W)[1]) * 100;
  root.append(panels(3, cell('the United States', 'US'), cell('China', 'CN'), readingCell({ label: 'Share of Japanese exports they take', value: P1(sh(us[0]) + sh(cn[0])), big: true, when: `United States ${P1(sh(us[0]))}, China ${P1(sh(cn[0]))}` })));
  const y = (c, i) => Object.entries(D.years[c]).map(([a, v]) => [mid(a), v[i]]);
  const g = chartGrid([
    chart('Trade with the United States, 12-month sum', CU, 'm', Y0, [line('Exports', us[0]), line('Imports', us[1], C.accent)], { tipFmt: Y1, zero: true }),
    chart('Trade with China, 12-month sum', CU, 'm', Y0, [line('Exports', cn[0]), line('Imports', cn[1], C.accent)], { tipFmt: Y1, zero: true }),
    chart('Goods balance by year since 1979', CU, 'y', Y0, [line('With the United States', minus(y('US', 0), y('US', 1)), C.accent), line('With China', minus(y('CN', 0), y('CN', 1)), C.ok)], { tipFmt: Y1, zero: true }),
    chart('Exports by month', CU, 'm', Y0, [line('To the United States', mon(D, D.partners.US[0]), C.accent), line('To China', mon(D, D.partners.CN[0]), C.ok)], { tipFmt: Y1, zero: true }),
  ], undefined);
  const yr = D.full, tab = (c, s, label, title) => { const a = D.pairs[s][c]['2019'], b = D.pairs[s][c][yr], rows = Object.keys(label).filter((k) => k !== 'other').map((k) => ({ n: label[k], a: a[k], b: b[k] })).sort((x, z) => z.b - x.b).slice(0, 10), p = panel(title, `${CU}, ¥ billions`); p.body.classList.remove('chart');
    p.body.append(table([{ label: 'Goods', get: (r) => r.n }, { label: '2019', num: true, get: (r) => fmt.num(Math.round(r.a)) }, { label: yr, num: true, get: (r) => fmt.num(Math.round(r.b)) }, { label: 'Change', num: true, tone: (r) => (r.b >= r.a ? 'up' : 'down'), get: (r) => (r.a >= 1 ? signed(pct(r.b, r.a)) : 'n/a') }], rows)); return p.node; };
  const part = (k, z) => { const t = D.goodsyear.M[k][z], c = D.pairs.M.CN[z]; return t && c ? (c[k] / t) * 100 : null; };
  const rel = Object.keys(BOUGHT).filter((k) => !['other', 'crude', 'lng'].includes(k)).map((k) => ({ n: BOUGHT[k], a: part(k, '2000'), m: part(k, '2010'), c: part(k, '2019'), b: part(k, yr), v: D.goodsyear.M[k][yr] })).sort((x, z) => z.b - x.b);
  root.append(...section('Two partners', '', g.node),
    ...section('What is traded', `The ten largest kinds of goods in ${yr}, against 2019, the last year before the pandemic. The yen was about 109 to the dollar then and about ${Math.round(S(D.usd).filter(([t]) => new Date(t).getUTCFullYear() === +yr).reduce((z, p, _, a) => z + p[1] / a.length, 0))} in ${yr}, which lifts every value in yen.`, panels(2, tab('US', 'X', SOLD, 'Sold to the United States'), tab('US', 'M', BOUGHT, 'Bought from the United States'), tab('CN', 'X', SOLD, 'Sold to China'), tab('CN', 'M', BOUGHT, 'Bought from China'))),
    ...section('How much of Japan\'s imports China supplies', 'China\'s share of what Japan buys from abroad, by value.', table([{ label: 'Goods', get: (r) => r.n }, { label: '2000', num: true, get: (r) => P0(r.a) }, { label: '2010', num: true, get: (r) => P0(r.m) }, { label: '2019', num: true, get: (r) => P0(r.c) }, { label: yr, num: true, get: (r) => P0(r.b) }, { label: `All imports ${yr}`, num: true, get: (r) => Y1(r.v) }], rel)),
    note('Imports are booked under the country that made the goods, even when they arrive by way of another one. China does not include Hong Kong, Taiwan or Macau, which customs count separately. Parts made in one country and built into goods shipped from another are not visible in these figures.'));
}

// ---------------------------------------------------------------- Energy imports
function energy(root, D) {
  const B = D.bymonth.M, v = (k, c, i = 0) => mon(D, B[k][c].map((p) => p[i])), G = D.goods.M, fuel = combine(mon(D, G.crude), ['lng', 'coal', 'fuels'].map((k) => mon(D, G[k])), (...a) => a.reduce((x, y) => x + y, 0)), bill = r12(fuel), peak = bill.reduce((a, b) => (b[1] > a[1] ? b : a)), rate = S(D.usd);
  const days = (t) => { const d = new Date(t); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); };
  const bpd = (c) => v('crude', c, 1).map(([t, x]) => [t, (x * 6.2898) / days(t) / 1e6]), lngT = (c) => v('lng', c, 1).map(([t, x]) => [t, x / 1e6]);
  const gulf = ratio(v('crude', 'MIDEAST', 1), v('crude', 'ALL', 1)), g12 = ratio(r12(v('crude', 'MIDEAST', 1)), r12(v('crude', 'ALL', 1)));
  const barrelY = combine(v('crude', 'ALL'), [v('crude', 'ALL', 1)], (a, q) => (a * 1e9) / (q * 6.2898)), barrel$ = combine(barrelY, [rate], (a, x) => a / x);
  const base = rate.filter(([t]) => new Date(t).getUTCFullYear() === 2019).reduce((z, p, _, a) => z + p[1] / a.length, 0), same = r12(combine(fuel, [rate], (a, x) => (a * base) / x)), extra = last(bill)[1] - last(same)[1];
  const Wm = r12(mon(D, D.months.map((_, i) => Object.values(G).reduce((z, a) => z + (a[i] ?? NaN), 0))).filter((p) => !Number.isNaN(p[1])));
  const low = bpd('ALL').filter(([t]) => t >= Date.UTC(2026, 0, 1)).reduce((a, b) => (b[1] < a[1] ? b : a));
  root.append(panels(3,
    readingCell({ label: `Bill for imported fuel, ${upto(bill)}`, value: Y1(last(bill)[1]), big: true, when: `${P0((last(bill)[1] / last(Wm)[1]) * 100)} of all imports; highest: ${Y1(peak[1])} in the 12 months to ${fmt.month(peak[0])}` }),
    readingCell({ label: 'Added by the weaker yen', value: Y1(extra), big: true, when: `calculated: the same fuel at the 2019 average of ¥${base.toFixed(0)} to the dollar would have cost ${Y1(last(same)[1])}` }),
    readingCell({ label: `Crude oil from the Middle East, ${fmt.month(last(gulf)[0])}`, value: P0(last(gulf)[1]), big: true, when: `of the volume; ${P0(at(gulf, T('2025-11-01'))[1])} in Nov 2025` })));
  const cats = (k) => Object.keys(D.by.M[k]).sort(), vol = (k, n, d) => (y) => { const r = D.by.M[k][y]; return ((r[n] || [0, 0])[1]) / d; };
  const split = (k, names, d) => { const o = {}; for (const n of names) o[n] = vol(k, n, d); o['All others'] = (y) => { const r = D.by.M[k][y]; return (r.ALL[1] - names.reduce((z, n) => z + (r[n] || [0, 0])[1], 0)) / d; }; return o; };
  const full = (k) => cats(k), ykl = (x) => `${x.toFixed(0)}M kL`, ymt = (x) => `${x.toFixed(0)} Mt`, cur = Object.keys(D.by.M.crude).sort().at(-1), partYear = cur !== D.full ? ` ${cur} covers January to ${new Date(T(D.to)).toLocaleString('en', { month: 'long', timeZone: 'UTC' })}.` : '';
  const col = (n) => [...MIXC.slice(0, n), MIXC[7]], OIL = ['Saudi Arabia', 'United Arab Emirates', 'Kuwait', 'Qatar', 'Iran', 'United States', 'Russia'], LNG = ['Australia', 'Malaysia', 'Qatar', 'Russia', 'United States', 'Indonesia', 'Brunei'], COAL = ['Australia', 'Indonesia', 'Canada', 'Russia', 'United States', 'China'];
  const b$ = (x) => `$${x.toFixed(0)}`, bY = (x) => `¥${fmt.num(Math.round(x))}`, mb = (x) => x.toFixed(1);
  const g = chartGrid([
    chart('Bill by fuel, 12-month sum', CU, 'm', Y0, [line('Crude oil', r12(mon(D, G.crude)), C.accent), line('Liquefied natural gas', r12(mon(D, G.lng))), line('Coal', r12(mon(D, G.coal)), C.ref), line('Oil products and other fuels', r12(mon(D, G.fuels)), C.s3)], { tipFmt: Y1, zero: true }),
    chart('The bill, and the bill at the 2019 exchange rate', `${CU}, ${BJ}; 12-month sum, calculated`, 'm', Y0, [line('What Japan paid', bill, C.accent), line(`At ¥${base.toFixed(0)} to the dollar`, same)], { tipFmt: Y1, zero: true }),
    chart('Price of a barrel of imported crude, in dollars', `${CU}, ${BJ}; with freight`, 'm', b$, [line('Dollars', barrel$)], { tipFmt: (x) => `$${x.toFixed(1)}`, zero: true }),
    chart('The same barrel, in yen', `${CU}; with freight`, 'm', bY, [line('Yen', barrelY, C.accent)], { tipFmt: bY, zero: true }),
  ], undefined);
  const g2 = chartGrid([
    chart('Crude oil arriving, million barrels a day', CU, 'm', mb, [line('All countries', bpd('ALL')), line('Middle East', bpd('MIDEAST'), C.accent), line('United States', bpd('United States'), C.ok)], { tipFmt: (x) => `${x.toFixed(2)} mb/d`, zero: true }),
    chart('Middle East share of crude oil', `${CU}, by volume`, 'm', P0, [line('Month', gulf, C.ref), line('Last 12 months', g12, C.accent)], { tipFmt: P1 }),
    chart('Liquefied natural gas by supplier', `${CU}, million tonnes a month`, 'm', mb, [line('Australia', lngT('Australia')), line('Malaysia', lngT('Malaysia'), C.ok), line('Russia', lngT('Russia'), C.s3), line('Qatar', lngT('Qatar'), C.accent), line('United States', lngT('United States'), C.ref)], { tipFmt: (x) => `${x.toFixed(2)} Mt`, zero: true }),
  ], undefined);
  root.append(...section('What it costs', '', g.node),
    ...section('Who supplies it, month by month', `In the spring of 2026, conflict involving Iran cut shipments through the Strait of Hormuz, which most of Japan's oil passes. Arrivals fell to ${low[1].toFixed(2)} million barrels a day in ${fmt.month(low[0])}, from ${at(bpd('ALL'), T('2026-01-01'))[1].toFixed(2)} million in January, and the United States became a large supplier for the first time.`, g2.node),
    ...section('Who supplies it, by year', `Volumes since 1988.${partYear}`, panels(1, stacked('Crude oil by country', `${CU}, million kilolitres`, full('crude'), split('crude', OIL, 1e6), ykl, col(7))), panels(2, stacked('Liquefied natural gas by country', `${CU}, million tonnes`, full('lng'), split('lng', LNG, 1e6), ymt, col(7)), stacked('Coal by country', `${CU}, million tonnes`, full('coal'), split('coal', COAL, 1e6), ymt, col(6)))),
    note('Countries with less than 1% of a year\'s value are in all others. The price of a barrel is the value of the month\'s imports divided by their volume, with freight and insurance; oil bought earlier at other prices is in it, so it follows the market with a delay of a month or more. The bill at the 2019 exchange rate assumes all fuel is priced in dollars, as nearly all of it is. Japan also holds large stocks of oil, so a month of low arrivals is not a month of low use.'));
}

// ---------------------------------------------------------------- Income and wealth abroad
function abroad(root, D) {
  const q = flow(D), s = (k) => r12(q(k)), W = D.wealth, wy = Object.keys(W).sort(), L = W[last(wy)], Wp = (k, sign = 1) => wy.map((y) => [Date.UTC(+y, 11, 31), W[y][k] * sign]), qn = Object.entries(D.quarter).sort(([a], [b]) => (a < b ? -1 : 1)), net = qn.map(([d, o]) => [T(d), o.A - o.L]), g = gdpYear(D);
  const dig = r12(combine(q('D_COPYRIGHT'), [q('D_COMPUTER'), q('D_CONSULT')], (a, b, c) => a + b + c)), travel = s('S_TRAVEL'), inc = s('PRIM'), kept = s('P_FDIKEPT'), gW = g.find(([t]) => new Date(t).getUTCFullYear() === +last(wy) && new Date(t).getUTCMonth() >= 10);
  root.append(panels(3,
    readingCell({ label: `Net wealth held abroad, end of ${last(wy)}`, value: Y1(L.NET), big: true, when: `${P0((L.NET / gW[1]) * 100)} of GDP; ${Y1(last(net)[1])} at the end of ${fmt.quarter(last(net)[0])}` }),
    readingCell({ label: `Income from abroad, ${upto(inc)}`, value: Y1(last(inc)[1]), big: true, when: `net; ${Y1(last(kept)[1])} of it is profit that Japanese companies left in their businesses abroad` }),
    readingCell({ label: `Travel and digital services, ${upto(travel)}`, value: Y1(last(travel)[1] + last(dig)[1]), big: true, when: `travel ${Y1(last(travel)[1])}, digital services ${Y1(last(dig)[1])}` })));
  const g1 = chartGrid([
    chart('Income from abroad by kind, 12-month sum', `${MF}; net`, 'm', Y0, [line('Companies owned abroad', s('P_FDI')), line('Shares and bonds', s('P_PORT'), C.accent), line('Loans and deposits', s('P_OTHER'), C.s3)], { tipFmt: Y1, zero: true }),
    chart('Profits of companies abroad: paid out or left there', `${MF}; net, 12-month sum`, 'm', Y0, [line('Paid to the Japanese owner', s('P_FDIDIV')), line('Left in the business abroad', kept, C.accent)], { tipFmt: Y1, zero: true }),
  ], undefined);
  const g2 = chartGrid([
    chart('Travel and digital services, 12-month sum', `${MF}, ${BJ}; net`, 'm', Y0, [line('Travel', travel, C.ok), line('Digital services', dig, C.accent)], { tipFmt: Y1, zero: true }),
    chart('Digital services by kind, 12-month sum', `${BJ}; net`, 'm', Y0, [line('Cloud and other computer services', s('D_COMPUTER')), line('Advertising, consulting and management', s('D_CONSULT'), C.accent), line('Copyright: software, music and film', s('D_COPYRIGHT'), C.s3)], { tipFmt: Y1, zero: true }),
    chart('What visitors spend in Japan, and Japanese abroad', `${MF}; 12-month sum`, 'm', Y0, [line('Visitors in Japan', s('TRAVELIN'), C.ok), line('Japanese abroad', s('TRAVELOUT'), C.accent)], { tipFmt: Y1, zero: true }),
    chart('Other large services, 12-month sum', `${MF}; net`, 'm', Y0, [line('Patents, brands and copyright', s('S_IP'), C.ok), line('Insurance and pensions', s('S_INSURE'), C.accent), line('Transport', s('S_TRANSPORT'), C.s3), line('Finance', s('S_FINANCE'))], { tipFmt: Y1, zero: true }),
  ], undefined);
  const g3 = chartGrid([
    chart('What Japan owns abroad, less what it owes', `${MF}, each year end`, 'y', Y0, [line('Net wealth abroad', Wp('NET'), C.accent)], { tipFmt: Y1, zero: true }),
    chart('Net wealth abroad, % of GDP', `${MF}, Cabinet Office`, 'y', P0, [line('Net wealth abroad', wy.map((y) => { const a = g.find(([t]) => new Date(t).getUTCFullYear() === +y && new Date(t).getUTCMonth() >= 10); return a ? [Date.UTC(+y, 11, 31), (W[y].NET / a[1]) * 100] : null; }).filter(Boolean), C.accent)], { tipFmt: P1, zero: true }),
    chart('Owned abroad by kind', `${MF}, each year end`, 'y', Y0, [line('Companies', Wp('A_FDI')), line('Shares and bonds', Wp('A_PORT'), C.accent), line('Loans and deposits', Wp('A_OTHER'), C.s3), line('Government reserves', Wp('A_RES'), C.ok)], { tipFmt: Y1, zero: true }),
    chart('Owned in Japan by foreigners, by kind', `${MF}, each year end`, 'y', Y0, [line('Companies', Wp('L_FDI')), line('Shares and bonds', Wp('L_PORT'), C.accent), line('Loans and deposits', Wp('L_OTHER'), C.s3)], { tipFmt: Y1, zero: true }),
  ], undefined);
  const O = D.owned, areas = ['Asia', 'North America', 'Central and South America', 'Oceania', 'Europe', 'Middle East', 'Africa', 'Total'], short = { 'People’s Republic of China': 'China', 'United States of America': 'United States', 'Republic of Korea': 'South Korea', 'Viet Nam': 'Vietnam' }, top = Object.entries(O.rows).filter(([n]) => !areas.includes(n)).sort((a, b) => b[1] - a[1]).slice(0, 15), I = D.places.byincome, key = { 'People’s Republic of China': 'P.R.China', 'United States of America': 'U.S.A.', 'Republic of Korea': 'R.Korea', 'United Kingdom': 'U.K.' }, iy = last(Object.keys(I.Total).sort());
  root.append(...section('What it earns', 'Interest, dividends and profits. The part companies leave in their businesses abroad counts as income here, but it is never changed into yen.', g1.node),
    ...section('Services: visitors and the digital bill', 'Travel now brings in the largest surplus of any service. Cloud computing, online advertising and software bought from foreign companies take out a similar amount.', g2.node),
    ...section('What Japan owns', '', g3.node),
    ...section(`Companies owned abroad, end of ${O.year}`, `Direct investment of ${Y1(O.rows.Total)} in all, the 15 largest places.`, table([{ label: 'Place', get: ([n]) => short[n] || n }, { label: 'Owned there', num: true, get: ([, v]) => Y1(v) }, { label: 'Share', num: true, get: ([, v]) => P1((v / O.rows.Total) * 100) }, { label: `All income from there, ${iy}`, num: true, get: ([n]) => { const r = I[key[n] || n]; return r ? Y1(r[iy]) : 'n/a'; } }, { label: '', get: ([, v]) => h('div', { class: 'bar-cell' }, h('i', { style: `width:${Math.max(2, (v / top[0][1]) * 110)}px` })) }], top)),
    note('Digital services are the three lines the Bank of Japan groups under that name: copyright, computer services, and professional and management consulting, which is where online advertising is booked. They also hold some things that are not digital. Direct investment is a stake of 10% or more, booked under the first country the money goes to, so the Netherlands, Switzerland and Singapore look larger than they are. Income from a place is net: it includes interest on bonds, and what people there earn in Japan is taken off. Wealth abroad moves with share prices and the yen as well as with new investment.'));
}

// ---------------------------------------------------------------- The yen
function yen(root, D) {
  const u = S(D.usd), R = S(D.real), N = S(D.plain), peak = R.reduce((a, b) => (b[1] > a[1] ? b : a)), low = R.reduce((a, b) => (b[1] < a[1] ? b : a)), ST = D.steps, rows = ST.rows.map(([d, v, c]) => ({ d, v, c })), yr = (y) => rows.filter((r) => r.d.startsWith(y)).reduce((z, r) => z + r.v, 0), yrs = Array.from({ length: +ST.to.slice(0, 4) - 1990 }, (_, i) => String(1991 + i)), [dd, dv] = D.usdday, RS = S(D.reserves.ALL), ly = ST.to.slice(0, 4);
  const quiet = ST.since.billions === 0 ? `Nothing was spent between ${ST.since.from} and ${ST.since.to}.` : `${Y1(ST.since.billions)} was spent between ${ST.since.from} and ${ST.since.to}.`;
  root.append(panels(3,
    readingCell({ label: 'Yen to the dollar', value: `¥${dv.toFixed(2)}`, big: true, when: `${fmt.date(T(dd))}, 5pm in Tokyo; ¥${u.filter(([t]) => new Date(t).getUTCFullYear() === 2019).reduce((z, p, _, a) => z + p[1] / a.length, 0).toFixed(0)} on average in 2019` }),
    readingCell({ label: `Real value of the yen, ${fmt.month(last(R)[0])}`, value: last(R)[1].toFixed(1), big: true, when: `2020 = 100, against all partners and after inflation; ${P0((1 - last(R)[1] / peak[1]) * 100)} below the high of ${fmt.month(peak[0])}` }),
    readingCell({ label: `Spent on buying yen in ${ly}`, value: Y1(yr(ly)), big: true, when: `through ${fmt.month(T(`${ST.to}-01`))}. ${quiet}` })));
  const y0 = (v) => `¥${v.toFixed(0)}`, kd = (v) => `$${(v / 1000).toFixed(1)}T`;
  const g = chartGrid([
    chart('Yen to the dollar', `${BJ}, monthly average; higher means a weaker yen`, 'm', y0, [line('Yen to the dollar', u)], { tipFmt: (v) => `¥${v.toFixed(1)}` }),
    chart('The yen against all trading partners', `${BJ}, 2020 = 100; lower means a weaker yen`, 'm', D0, [line('After inflation', R, C.accent), line('Before inflation', N, C.ref)], { tipFmt: D1 }),
  ], undefined);
  const g2 = chartGrid([
    chart('Foreign currency reserves', `${MF}, $ billions`, 'm', kd, [line('All reserves', RS), line('of which bonds', S(D.reserves.BONDS), C.accent)], { tipFmt: (v) => `$${fmt.num(Math.round(v))}B`, zero: true }),
    chart('Yen and real value since 2015', `${BJ}, 2020 = 100`, 'm', D0, [line('After inflation', R.filter(([t]) => t >= Date.UTC(2015, 0, 1)), C.accent), line('Before inflation', N.filter(([t]) => t >= Date.UTC(2015, 0, 1)), C.ref)], { tipFmt: D1 }),
  ], undefined);
  const b = panel('Yen bought and sold by the government', `${MF}; above zero means it bought yen, below means it sold`, { chartCls: 'tall' });
  requestAnimationFrame(() => barChart(b.body, { cats: yrs, label: 'Currency interventions by year', yFmt: Y0, stacked: true, series: [{ name: 'Yen bought', color: 'var(--color-accent)', values: Object.fromEntries(yrs.map((y) => [y, Math.max(0, yr(y))])) }, { name: 'Yen sold', color: 'var(--series-1)', values: Object.fromEntries(yrs.map((y) => [y, Math.min(0, yr(y))])) }] }));
  const recent = rows.filter((r) => r.d >= '2022').reverse();
  root.append(...section('What the yen is worth', `After inflation the yen's value against all partners was ${last(R)[1].toFixed(1)} in ${fmt.month(last(R)[0])}. The lowest since 1970 is ${low[1].toFixed(1)}, in ${fmt.month(low[0])}.`, g.node),
    ...section('When the government steps in', 'The Finance Ministry decides and the Bank of Japan carries it out. Until 2011 it mostly sold yen to hold the currency down. Since 2022 it has bought yen to hold it up, paying with dollars from its reserves.', panels(1, b.node), g2.node),
    ...section('Each day it bought yen since 2022', '', table([{ label: 'Day', get: (r) => fmt.date(T(r.d)) }, { label: 'Yen bought', num: true, get: (r) => Y1(r.v) }, { label: 'Average rate that month', num: true, get: (r) => `¥${at(u, T(`${r.d.slice(0, 7)}-01`))[1].toFixed(1)}` }], recent)),
    note('The real effective rate compares the yen with the currencies of all important partners, weighted by trade, and takes out differences in inflation. The ministry names the days of each intervention about a month after the end of each quarter, and gives a total every month. The chart nets purchases against sales within a year and leaves out a few trades that did not involve the yen.'));
}
