// United Kingdom, Market overview: the pound against 25 currencies and against all its partners together. Data from scripts/uk_fx.py.
import { h } from '../charts.js';
import { load, S, at, last, fmt } from '../data.js';
import { viewHead, section, failed, panels, readingCell, note, seg, control, select, table } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { treemap, heatKey } from '../treemap.js';
import { pct } from './ukeconomy.js';

const BOE = 'Bank of England', BIS = 'Bank for International Settlements', DAY = 864e5, P1 = pct(1);
export const T = (p) => p.map(([d, v]) => [Date.parse(d), v]);
export const sg = (v, d = Math.abs(v) >= 100 ? 0 : 1) => { const x = Math.abs(v).toFixed(d); return `${+x === 0 ? '' : v > 0 ? '+' : '−'}${x}%`; };
const MANY = { CNY: 'Chinese yuan', NOK: 'Norwegian kroner', DKK: 'Danish kroner', SEK: 'Swedish kronor', PLN: 'Polish zlotys', JPY: 'Japanese yen', KRW: 'South Korean won', ZAR: 'South African rand', THB: 'Thai baht', CZK: 'Czech koruny', TRY: 'Turkish lira', EUR: 'euros', HUF: 'Hungarian forints' };
const many = (c) => MANY[c.id] || `${c.name}s`;
// how much a pound buys, to four figures or so
const buys = (v) => (v >= 1000 ? fmt.num(v, 0) : v >= 100 ? v.toFixed(1) : v >= 10 ? v.toFixed(2) : v.toFixed(3));
export const HZ = [['d1', '1 day'], ['w1', '1 week'], ['m1', '1 month'], ['m3', '3 months'], ['y1', '1 year'], ['y5', '5 years'], ['y10', '10 years']];
export const CAP = { d1: 1, w1: 2, m1: 4, m3: 6, y1: 12, y5: 25, y10: 40 };
export const WORD = { d1: 'one day', w1: 'one week', m1: 'one month', m3: 'three months', y1: 'one year', y5: 'five years', y10: 'ten years' };
export const back = (t, k) => { const d = new Date(t); if (k === 'm1') d.setUTCMonth(d.getUTCMonth() - 1); else if (k === 'm3') d.setUTCMonth(d.getUTCMonth() - 3); else d.setUTCFullYear(d.getUTCFullYear() - (k === 'y1' ? 1 : k === 'y5' ? 5 : 10)); return +d; };

// change in what a pound buys. Up to a year: day against day. Five and ten years: latest day against that month's average, as daily rates that old are not kept
export function change(c, k) {
  const b = last(c.day);
  const a = k === 'd1' ? c.day[c.day.length - 2] : k === 'w1' ? at(c.day, b[0] - 7 * DAY) : k === 'y5' || k === 'y10' ? at(c.month, back(b[0], k)) : at(c.day, back(b[0], k));
  return a ? { v: (b[1] / a[1] - 1) * 100, from: a[0] } : null;
}

export async function renderPound(root, params, { setParam, isCurrent }) {
  const H = 'The pound', intro = 'What a pound buys in 25 other currencies, which way it has moved against each, and what it is worth against all of Britain\'s trading partners together, with and without inflation.';
  let d, u;
  try { [d, u] = await Promise.all([load('uk_fx.json'), load('uk.json')]); } catch (e) { root.append(viewHead(H, intro), failed('The pound', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, intro));
  const cur = Object.entries(d.cur).map(([id, c]) => ({ id, name: c.name, trade: c.trade, day: T(c.day), month: T(c.month) }));
  const get = (id) => cur.find((c) => c.id === id), real = T(d.eer.real), plain = T(d.eer.plain), index = S(u, 'STERLING');
  const mean = (p) => p.reduce((a, x) => a + x[1], 0) / p.length;

  // tiles
  const tile = (id, label, f) => { const c = get(id), y = change(c, 'y1'); return readingCell({ label, value: f(last(c.day)[1]), delta: y.v, deltaText: `${sg(y.v)} on a year`, when: fmt.date(last(c.day)[0]) }); };
  const ib = last(index), ia = at(index, back(ib[0], 'y1')), iv = (ib[1] / ia[1] - 1) * 100, rb = last(real), long = mean(real), rv = (rb[1] / long - 1) * 100;
  root.append(panels(4, tile('USD', 'A pound buys, in dollars', (v) => `$${v.toFixed(4)}`), tile('EUR', 'In euros', (v) => `€${v.toFixed(4)}`),
    readingCell({ label: 'Against a basket, January 2005 = 100', value: ib[1].toFixed(1), delta: iv, deltaText: `${sg(iv)} on a year`, when: fmt.date(ib[0]) }),
    readingCell({ label: 'After inflation, against its average since 1964', value: sg(rv, 0), delta: rv, deltaText: rv < -2 ? 'cheaper than usual' : rv > 2 ? 'dearer than usual' : 'about usual', when: fmt.month(rb[0]) })));

  // map of the moves
  let hz = HZ.some(([k]) => k === params.get('h')) ? params.get('h') : 'y1';
  const box = h('div', {}), draw = () => {
    const cap = CAP[hz], items = cur.map((c) => { const x = change(c, hz); return { id: c.id, label: c.id, sub: c.name, v: c.trade || 1, c: x ? x.v : null,
      tip: [['Pound against it', x ? sg(x.v) : 'n/a'], ['Since', x ? (hz === 'y5' || hz === 'y10' ? `${fmt.month(x.from)} average` : fmt.date(x.from)) : 'n/a'], ['A pound buys', buys(last(c.day)[1])], ['UK trade in goods', c.trade ? `£${fmt.num(c.trade / 1000, 1)} billion a year` : 'n/a']] }; });
    const known = items.filter((x) => x.c != null).sort((a, b) => b.c - a.c), up = known.filter((x) => x.c > 0).length, top = known[0], low = known[known.length - 1];
    box.replaceChildren(
      h('p', {}, `Over ${WORD[hz]} the pound has gained on ${up} of the ${known.length} and lost to ${known.filter((x) => x.c < 0).length}. ${top.c > 0 ? `It has gained most on the ${top.sub} (${sg(top.c)})` : `It has held up best against the ${top.sub} (${sg(top.c)})`} and done worst against the ${low.sub} (${sg(low.c)}).`),
      treemap({ items, cap, fmt: (v) => sg(v), aspect: 0.5, label: `Heatmap of the pound against ${known.length} currencies, coloured by its change over ${WORD[hz]}` }),
      heatKey(cap, (v) => sg(v, 0), 'Pound weaker', 'Pound stronger'),
      note(`Size: goods that the UK sells to and buys from the countries that use the currency, latest 12 months. Colour: change in how much of it a pound buys, so green means a stronger pound. The euro stands for the 21 countries that use it. ${BOE} rates at about 4 p.m. in London; five and ten years compare with a monthly average.`));
  };
  root.append(...section('Against each currency', 'Hover over or tap a tile for the rate.', controls(control('Move over', seg(HZ, hz, (v) => { hz = v; setParam('h', v === 'y1' ? null : v); draw(); }, 'Period of the move'))), box));
  draw();

  // one currency since 2000
  let pick = get(params.get('c')) ? params.get('c') : 'USD';
  const one = h('div', {}), drawOne = () => {
    const c = get(pick), b = last(c.day), ten = c.month.filter((p) => p[0] > back(b[0], 'y10')), m10 = mean(ten), hi = c.month.reduce((x, y) => (y[1] > x[1] ? y : x)), lo = c.month.reduce((x, y) => (y[1] < x[1] ? y : x)), gap = (b[1] / m10 - 1) * 100;
    one.replaceChildren(chartGrid([{ title: `How many ${many(c)} a pound buys`, src: `${BOE}, monthly average (calculated from daily rates)`, freq: 'm', yFmt: buys, tall: true, span: true,
      series: [{ name: 'Monthly average', color: C.accent, points: c.month }, { name: 'Average of the past ten years', color: C.ref, points: ten.map((p) => [p[0], m10]) }] }]).node,
      note(`A pound buys ${buys(b[1])}, ${Math.abs(gap) < 1 ? 'about its average of the past ten years' : `${P1(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than its average of the past ten years`}. Since ${fmt.month(c.month[0][0])} the highest month was ${fmt.month(hi[0])} (${buys(hi[1])}) and the lowest ${fmt.month(lo[0])} (${buys(lo[1])}).`));
  };
  root.append(...section('One currency since 2000', 'Some start in 2003 or 2005, when the Bank of England began to publish them.', controls(control('Currency', select([...cur].sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, c.name]), pick, (v) => { pick = v; setParam('c', v === 'USD' ? null : v); drawOne(); }, 'Currency'))), one));
  drawOne();

  // everything together
  const hi = real.reduce((x, y) => (y[1] > x[1] ? y : x)), lo = real.reduce((x, y) => (y[1] < x[1] ? y : x));
  root.append(...section('Against everybody at once', '', chartGrid([{ title: 'The pound against its trading partners since 1964, 2020 = 100', src: `${BIS}, monthly, narrow basket`, freq: 'm', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), tall: true, span: true, series: [{ name: 'After inflation', color: C.accent, points: real }, { name: 'Before inflation', color: C.s1, points: plain }, { name: 'Average after inflation', color: C.ref, points: real.map((p) => [p[0], long]) }] }]).node,
    note(`Each partner's currency counts by how much Britain trades with it. Before inflation the pound has lost ${P1((1 - last(plain)[1] / plain[0][1]) * 100)} of its value since January 1964. Much of that only made up for British prices rising faster than other people's. After allowing for this it has lost ${P1((1 - rb[1] / real[0][1]) * 100)}. It was dearest in ${fmt.month(hi[0])} and cheapest in ${fmt.month(lo[0])}. When this line is low, Britain is a cheap place to visit and an expensive one to leave.`)));

  // all of them in a table
  const cell = (k) => ({ label: HZ.find((x) => x[0] === k)[1], num: true, get: (c) => { const x = change(c, k); return x ? sg(x.v) : ''; }, tone: (c) => { const x = change(c, k); return x ? (x.v > 0 ? 'up' : x.v < 0 ? 'down' : '') : ''; } });
  root.append(...section('All of them', 'Change in what a pound buys, with the largest trading partners first.', h('div', { class: 'table-wrap' }, table([
    { label: 'Currency', get: (c) => c.name }, { label: 'A pound buys', num: true, get: (c) => buys(last(c.day)[1]) }, cell('m1'), cell('y1'), cell('y5'), cell('y10')], [...cur].sort((a, b) => (b.trade || 0) - (a.trade || 0)))),
    note(`${BOE}, latest rate ${fmt.date(Math.max(...cur.map((c) => last(c.day)[0])))}. Changes are calculated. The rates are for information; a bank or an airport will give you less.`)));
}
