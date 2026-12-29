// India, Market overview: the rupee against 16 currencies and against all its partners together. Data from scripts/in_fx.py.
import { h } from '../charts.js';
import { load, S, at, last, fmt } from '../data.js';
import { viewHead, section, failed, panels, readingCell, note, seg, control, select, table } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { treemap, heatKey } from '../treemap.js';
import { pct } from './ukeconomy.js';
import { withWeeks } from './inpages.js';
import { HZ, CAP, WORD, back, change, T, sg } from './ukpound.js';

const BOE = 'Bank of England', RBI = 'Reserve Bank of India', BIS = 'Bank for International Settlements', P1 = pct(1);
const rs = (v) => `₹${v >= 1000 ? fmt.num(v, 0) : v.toFixed(v >= 10 ? 2 : 3)}`;
const MANY = { JPY: '100 Japanese yen', KRW: '100 South Korean won', CHF: 'a Swiss franc', AED: 'a UAE dirham', EUR: 'a euro', ZAR: 'a South African rand' };
const one = (c) => MANY[c.id] || `a ${c.name}`;
const the = (c) => (c.id === 'EUR' ? 'the euro' : `the ${c.name}`);
// the rupee's own change: how much more or less of the other currency a rupee buys. The file holds what the other currency costs, so it is turned over
const flip = (x) => (x ? { v: (1 / (1 + x.v / 100) - 1) * 100, from: x.from } : null);
const move = (c, k) => flip(change(c, k));

export async function renderRupee(root, params, { setParam, isCurrent }) {
  const H = 'The rupee', intro = 'What other currencies cost in rupees, which way the rupee has moved against each, what it is worth against all of India\'s trading partners together, and how the Reserve Bank leans against the moves.';
  let d, u;
  try { [d, u] = await Promise.all([load('in_fx.json'), load('in.json')]); } catch (e) { root.append(viewHead(H, intro), failed('The rupee', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, intro));
  const s = (id, k = 1) => S(u, id, k), cur = Object.entries(d.cur).map(([id, c]) => ({ id, ...c, day: T(c.day), month: T(c.month) }));
  const get = (id) => cur.find((c) => c.id === id), real = T(d.eer.real), plain = T(d.eer.plain), mean = (p) => p.reduce((a, x) => a + x[1], 0) / p.length;

  // tiles: the dollar and the euro from the latest market close, which is newer than the London rates
  const tile = (id, label) => { const p = s(id), b = last(p), a = at(p, back(b[0], 'y1')), v = (b[1] / a[1] - 1) * 100; return readingCell({ label, value: rs(b[1]), delta: -v, deltaText: `${sg(v)} on a year`, when: fmt.date(b[0]) }); };
  const pb = last(plain), pa = at(plain, back(pb[0], 'y1')), pv = (pb[1] / pa[1] - 1) * 100, rb = last(real), long = mean(real), rv = (rb[1] / long - 1) * 100;
  root.append(panels(4, tile('USDINR', 'A dollar costs'), tile('EURINR', 'A euro costs'),
    readingCell({ label: 'Against 63 partners, 2020 = 100', value: pb[1].toFixed(1), delta: pv, deltaText: `${sg(pv)} on a year`, when: fmt.month(pb[0]) }),
    readingCell({ label: 'After inflation, against its average since 1994', value: sg(rv, 0), delta: rv, deltaText: rv < -2 ? 'cheaper than usual' : rv > 2 ? 'dearer than usual' : 'about usual', when: fmt.month(rb[0]) })));

  // map of the moves
  let hz = HZ.some(([k]) => k === params.get('h')) ? params.get('h') : 'y1';
  const box = h('div', {}), draw = () => {
    const cap = CAP[hz], items = cur.map((c) => { const x = move(c, hz); return { id: c.id, label: c.id, sub: c.name, c0: c, v: c.trade || 1, c: x ? x.v : null,
      tip: [['Rupee against it', x ? sg(x.v) : 'n/a'], ['Since', x ? (hz === 'y5' || hz === 'y10' ? `${fmt.month(x.from)} average` : fmt.date(x.from)) : 'n/a'], [`Price of ${one(c)}`, rs(last(c.day)[1])], ['India\'s trade in goods', c.trade ? `$${fmt.num(c.trade / 1000, 1)} billion a year` : 'n/a']] }; });
    const known = items.filter((x) => x.c != null).sort((a, b) => b.c - a.c), up = known.filter((x) => x.c > 0).length, down = known.filter((x) => x.c < 0).length, top = known[0], low = known[known.length - 1];
    box.replaceChildren(
      h('p', {}, `Over ${WORD[hz]} the rupee has ${up ? `gained on ${up} of the ${known.length} and lost to ${down}` : `lost to all ${known.length}`}. ${top.c > 0 ? `It has gained most on ${the(top.c0)} (${sg(top.c)})` : `It has held up best against ${the(top.c0)} (${sg(top.c)})`} and done worst against ${the(low.c0)} (${sg(low.c)}).`),
      treemap({ items, cap, fmt: (v) => sg(v), aspect: 0.5, label: `Heatmap of the rupee against ${known.length} currencies, coloured by its change over ${WORD[hz]}` }),
      heatKey(cap, (v) => sg(v, 0), 'Rupee weaker', 'Rupee stronger'),
      note(`Size: goods India sells to and buys from the countries that use the currency, ${d.tradeyear} (Ministry of Commerce). Colour: change in how much of it a rupee buys, so green means a stronger rupee. The euro stands for Germany, the Netherlands, France, Italy and Belgium, the members listed on their own. The UAE dirham and the Saudi riyal are fixed to the dollar, so they move with it. Rates to ${fmt.date(last(get('USD').day)[0])}, calculated from the ${BOE}'s rates of about 4 p.m. in London; five and ten years compare with a monthly average.`));
  };
  root.append(...section('Against each currency', 'Hover over or tap a tile for the rate.', controls(control('Move over', seg(HZ, hz, (v) => { hz = v; setParam('h', v === 'y1' ? null : v); draw(); }, 'Period of the move'))), box));
  draw();

  // one currency over time
  let pick = get(params.get('c')) ? params.get('c') : 'USD';
  const single = h('div', {}), drawOne = () => {
    const c = get(pick), us = pick === 'USD', p = us ? s('USDM') : c.month, b = us ? last(s('USDINR')) : last(c.day), ten = p.filter((x) => x[0] > back(b[0], 'y10')), m10 = mean(ten), hi = p.reduce((x, y) => (y[1] > x[1] ? y : x)), lo = p.reduce((x, y) => (y[1] < x[1] ? y : x)), gap = (b[1] / m10 - 1) * 100;
    single.replaceChildren(chartGrid([{ title: `The price of ${one(c)}, in rupees`, src: us ? `${RBI}, monthly average` : `${BOE}, monthly average (calculated from two daily rates)`, freq: 'm', yFmt: (v) => `₹${v.toFixed(v >= 10 ? 0 : 1)}`, tipFmt: rs, tall: true, span: true,
      series: [{ name: 'Monthly average', color: C.accent, points: p }, { name: 'Average of the past ten years', color: C.ref, points: ten.map((x) => [x[0], m10]) }] }]).node,
      note(`${one(c).charAt(0).toUpperCase()}${one(c).slice(1)} costs ${rs(b[1])} (${fmt.date(b[0])}), ${Math.abs(gap) < 1 ? 'about the average of the past ten years' : `${P1(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than the average of the past ten years`}. Since ${fmt.month(p[0][0])} the dearest month was ${fmt.month(hi[0])} (${rs(hi[1])}) and the cheapest ${fmt.month(lo[0])} (${rs(lo[1])}). A rising line means a weaker rupee.`));
  };
  root.append(...section('One currency over time', 'The dollar since 1992, the others since 2005.', controls(control('Currency', select([...cur].sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, c.name]), pick, (v) => { pick = v; setParam('c', v === 'USD' ? null : v); drawOne(); }, 'Currency'))), single));
  drawOne();

  // everything together
  const hi = real.reduce((x, y) => (y[1] > x[1] ? y : x)), lo = real.reduce((x, y) => (y[1] < x[1] ? y : x)), rc = (rb[1] / real[0][1] - 1) * 100;
  root.append(...section('Against everybody at once', '', chartGrid([{ title: 'The rupee against its trading partners since 1994, 2020 = 100', src: `${BIS}, monthly, 64 economies`, freq: 'm', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), tall: true, span: true, series: [{ name: 'After inflation', color: C.accent, points: real }, { name: 'Before inflation', color: C.s1, points: plain }, { name: 'Average after inflation', color: C.ref, points: real.map((p) => [p[0], long]) }] }]).node,
    note(`Each partner's currency counts by how much India trades with it. Before inflation the rupee has lost ${P1((1 - pb[1] / plain[0][1]) * 100)} of its value since January 1994. ${Math.abs(rc) < 5 ? `That only made up for Indian prices rising faster than other people's: after allowing for this it is worth about what it was (${sg(rc)}).` : `Much of that made up for Indian prices rising faster than other people's: after allowing for this it has ${rc < 0 ? 'lost' : 'gained'} ${P1(Math.abs(rc))}.`} It was dearest in ${fmt.month(hi[0])} and cheapest in ${fmt.month(lo[0])}. A low line makes Indian goods cheap abroad and imported oil dear at home.`)));

  // the Reserve Bank's hand
  const buy = s('RBIUSD'), res = withWeeks(s('FXRES'), s('FXWEEK')), yr = buy.slice(-12), sum = yr.reduce((a, x) => a + x[1], 0), usd = (v) => `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(0)}B`, x0 = Date.UTC(new Date().getUTCFullYear() - 10, 0, 1);
  root.append(...section('The Reserve Bank\'s hand', 'It says it aims to calm sharp moves, not to hold a level. It buys dollars when they pour in and sells them when the rupee falls fast.', chartGrid([
    { title: 'Dollars the Reserve Bank bought or sold, a month', src: `${RBI} (negative is selling)`, freq: 'm', yFmt: usd, tipFmt: (v) => `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(1)}B`, zero: true, series: [{ name: 'Net purchases', color: C.s1, type: 'bar', points: buy.filter((p) => p[0] >= x0) }] },
    { title: 'Foreign exchange reserves, with gold', src: `${RBI}, end of month; by week since the last one`, freq: 'd', yFmt: usd, zero: true, series: [{ name: 'Reserves', color: C.accent, points: res.filter((p) => p[0] >= x0) }] }], undefined).node,
    note(`In the 12 months to ${fmt.month(last(buy)[0])} the Reserve Bank ${sum >= 0 ? 'bought' : 'sold'} ${usd(Math.abs(sum))} more than it ${sum >= 0 ? 'sold' : 'bought'} in the market. Promises to buy or sell later are not counted here. It held ${usd(last(res)[1])} of reserves on ${fmt.date(last(res)[0])}; they also move with the price of gold and of the other currencies in them.`)));

  // all of them in a table
  const cell = (k) => ({ label: HZ.find((x) => x[0] === k)[1], num: true, get: (c) => { const x = move(c, k); return x ? sg(x.v) : ''; }, tone: (c) => { const x = move(c, k); return x ? (x.v > 0 ? 'up' : x.v < 0 ? 'down' : '') : ''; } });
  root.append(...section('All of them', 'Change in what a rupee buys, with the largest trading partners first.', h('div', { class: 'table-wrap' }, table([
    { label: 'Currency', get: (c) => (c.unit > 1 ? `${c.name} (${c.unit})` : c.name) }, { label: 'Costs', num: true, get: (c) => rs(last(c.day)[1]) }, cell('m1'), cell('y1'), cell('y5'), cell('y10')], [...cur].sort((a, b) => (b.trade || 0) - (a.trade || 0)))),
    note(`Calculated from ${BOE} rates, latest ${fmt.date(Math.max(...cur.map((c) => last(c.day)[0])))}. The rates are for information; a bank or an airport will give you less.`)));
}
