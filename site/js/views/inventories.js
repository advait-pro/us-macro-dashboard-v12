// Global markets > Commodities > Inventories and reserves: how much is stored, how much more could be produced, how much is left
// in the ground, and how each has gone with the price. Data: scripts/inventories.py.
import { h, legend, timeChart, scatterChart } from '../charts.js';
import { load, fmt, MON } from '../data.js';
import { section, panel, panels, readingCell, table, note, seg, control, select, failed } from '../ui.js';
import { controls } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';
import { cover } from '../cover.js';

const DAY = 864e5;
const S1 = 'var(--series-1)', AC = 'var(--color-accent)', S3 = 'var(--series-3)', MUTE = 'var(--color-muted)';
const mt = (m) => Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 1);
const mname = (m) => `${MON[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (v, d = 0) => { const s = Math.abs(v).toFixed(d); return `${+s === 0 ? '' : v > 0 ? '+' : '−'}${s}%`; };
const link = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener' }, text);
const cut = (v) => (v === 0 ? '0' : v >= 100 ? fmt.num(v) : v.toFixed(v >= 10 ? 0 : 1));
let NAMES;
const cname = (iso) => { NAMES ??= new Intl.DisplayNames(['en'], { type: 'region' }); try { return NAMES.of(iso); } catch { return iso; } };

// what can be opened in the "one at a time" part: [id, name, price series, price unit]
const LIST = [
  ['oecd', 'Oil, rich countries (OECD)', 'brent', '$ a barrel, Brent'], ['crude', 'Crude oil, United States', 'brent', '$ a barrel, Brent'], ['cushing', 'Crude oil, Cushing hub', 'brent', '$ a barrel, Brent'],
  ['gasoline', 'Gasoline, United States', 'brent', '$ a barrel, Brent'], ['distillate', 'Diesel and heating oil, US', 'brent', '$ a barrel, Brent'], ['gas', 'Natural gas, United States', 'henryhub', '$ per mmBtu, Henry Hub'],
  ['wheat', 'Wheat, world', 'wheat', '$ a tonne'], ['corn', 'Corn, world', 'corn', '$ a tonne'], ['soybeans', 'Soybeans, world', 'soybeans', '$ a tonne'], ['rice', 'Rice, world', 'rice', '$ a tonne'],
  ['cotton', 'Cotton, world', 'cotton', 'cents a pound'], ['sugar', 'Sugar, world', 'sugar', 'cents a pound'], ['coffee', 'Coffee, world', 'coffee', 'cents a pound'],
];
const METAL = [['copper', 'Copper'], ['aluminium', 'Aluminium'], ['nickel', 'Nickel'], ['zinc', 'Zinc'], ['lead', 'Lead'], ['tin', 'Tin'], ['ironore', 'Iron ore'], ['lithium', 'Lithium'], ['cobalt', 'Cobalt'], ['gold', 'Gold'], ['silver', 'Silver']];

// ---- each commodity in one shape: how much is held (level), how long it would last (cover), how far that is from usual
function build(d) {
  const cpi = new Map(d.price.cpi), cpiLast = d.price.cpi.at(-1)[1];
  // prices in today's dollars; months newer than the latest CPI use the latest CPI
  const real = Object.fromEntries(Object.entries(d.price).filter(([k]) => k !== 'cpi').map(([k, p]) => [k, new Map(p.map(([m, v]) => [m, (v * cpiLast) / (cpi.get(m) ?? cpiLast)]))]));
  const out = {};
  const dev = (now, past) => { const a = avg(past); return a ? (now / a - 1) * 100 : null; };
  // price against its own previous five years, both in today's dollars
  const pdevM = (k, m) => {
    const now = real[k].get(m); if (now == null) return null;
    const past = [], y = +m.slice(0, 4), mm = +m.slice(5, 7);
    for (let i = 1; i <= 60; i++) { const t = new Date(Date.UTC(y, mm - 1 - i, 1)); const v = real[k].get(t.toISOString().slice(0, 7)); if (v != null) past.push(v); }
    return past.length >= 48 ? dev(now, past) : null;
  };
  // OECD oil: days the stocks would last at the next three months' use
  const s = d.steo, fc = s.published.slice(0, 7), use = new Map(s.useOecd), world = new Map(s.use);
  const cover = s.oecd.map(([m, v]) => { const y = +m.slice(0, 4), q = +m.slice(5, 7); const nx = [0, 1, 2].map((i) => use.get(new Date(Date.UTC(y, q + i, 1)).toISOString().slice(0, 7))); return [m, nx.every((x) => x) ? v / avg(nx) : null, v]; }).filter((r) => r[1]);
  const seas = (rows, i) => { // the same month in each of the five years before
    const r = rows[i], past = rows.filter((x) => x[0].slice(5) === r[0].slice(5) && x[0] < r[0] && +r[0].slice(0, 4) - +x[0].slice(0, 4) <= 5).map((x) => x[1]);
    return past.length === 5 ? past : null;
  };
  {
    const hist = cover.filter(([m]) => m < fc);
    const pts = hist.map((r, i) => { const p = seas(hist, i); return p ? { m: r[0], x: dev(r[1], p), y: pdevM('brent', r[0]) } : null; }).filter((p) => p && p.y != null);
    const l = hist.at(-1), p5 = seas(hist, hist.length - 1);
    out.oecd = { when: mname(l[0]), level: `${fmt.num(l[2])} m barrels`, cover: `${l[1].toFixed(0)} days`, coverV: l[1], dev: dev(l[1], p5), pts, kind: 'm', cov: hist, fc: cover.filter(([m]) => m >= hist.at(-1)[0]), coverName: 'Days of use', unit: 'days', usual: avg(p5) };
  }
  // weekly US stocks
  for (const [k, u] of [['crude', 'm barrels'], ['cushing', 'm barrels'], ['gasoline', 'm barrels'], ['distillate', 'm barrels'], ['gas', 'bn cubic feet'], ['spr', 'm barrels']]) {
    const rows = d.weekly[k].map(([w, v]) => [Date.parse(w), v, w]);
    const near = (t) => { let b = null; for (const r of rows) if (Math.abs(r[0] - t) <= 4 * DAY && (!b || Math.abs(r[0] - t) < Math.abs(b[0] - t))) b = r; return b?.[1]; };
    const past = (r) => { const o = []; for (let y = 1; y <= 5; y++) { const x = new Date(r[0]); x.setUTCFullYear(x.getUTCFullYear() - y); const v = near(+x); if (v != null) o.push(v); } return o.length === 5 ? o : null; };
    const l = rows.at(-1), pk = LIST.find((x) => x[0] === k)?.[2];
    const ends = rows.filter((r, i) => i === rows.length - 1 || rows[i + 1][2].slice(0, 7) !== r[2].slice(0, 7));
    const pts = pk ? ends.map((r) => { const p = past(r), y = pdevM(pk, r[2].slice(0, 7)); return p && y != null ? { m: r[2].slice(0, 7), x: dev(r[1], p), y } : null; }).filter(Boolean) : [];
    const p5 = past(l);
    out[k] = { when: fmt.date(l[0]), level: `${l[1] >= 100 ? fmt.num(l[1]) : l[1].toFixed(1)} ${u}`, dev: dev(l[1], p5), pts, kind: 'w', rows, past, unit: u, usual: avg(p5), coverName: 'Stocks' };
  }
  // crops: what is left at the end of the season as a share of the year's use
  for (const [k, c] of Object.entries(d.psd)) {
    const r = c.years.map((y, i) => ({ y, v: (c.s[i] / c.u[i]) * 100, xc: (c.xs[i] / c.xu[i]) * 100 }));
    const season = (y) => { const v = []; for (let i = 0; i < 12; i++) { const m = new Date(Date.UTC(y, 8 + i, 1)).toISOString().slice(0, 7), z = real[k]?.get(m); if (z != null) v.push(z); } return v.length ? avg(v) : null; };
    const P = new Map(c.years.map((y) => [y, season(y)]));
    const pts = r.map((x, i) => { if (i < 5) return null; const pr = r.slice(i - 5, i).map((q) => P.get(q.y)); return P.get(x.y) != null && pr.every((q) => q != null) ? { m: String(x.y), x: dev(x.v, r.slice(i - 5, i).map((q) => q.v)), y: dev(P.get(x.y), pr) } : null; }).filter(Boolean);
    const l = r.at(-1), p5 = r.slice(-6, -1).map((q) => q.v), bales = /Bales/i.test(c.unit), bags = /BAGS/i.test(c.unit);
    const mtn = (v) => (bales ? v * 0.217724 : bags ? v * 0.06 : v) / 1000;
    out[k] = { when: `${l.y}/${String(l.y + 1).slice(2)} season`, level: `${mtn(c.s.at(-1)).toFixed(mtn(c.s.at(-1)) < 10 ? 1 : 0)} m tonnes`, cover: `${((l.v / 100) * 365).toFixed(0)} days`, coverV: (l.v / 100) * 365, dev: dev(l.v, p5), pts, kind: 'y', r, P, c, mtn, coverName: 'Left over, % of a year\'s use', unit: '%', usual: avg(p5) };
  }
  for (const [id, name, pk] of LIST) {
    const o = out[id]; o.name = name;
    const lp = d.price[pk].at(-1);
    o.price = lp; o.pdev = pdevM(pk, lp[0]);
  }
  return { X: out, fc, world };
}
const short1 = (n) => n.replace(/, world$/, '');
const read = (v) => (v == null ? ['n/a', ''] : v <= -5 ? ['Tight', 'neg'] : v >= 5 ? ['Ample', 'pos'] : ['Near usual', '']);
// what stocks and price say when put together
function sense(s, p) {
  if (s == null || p == null) return '';
  const a = s <= -5 ? 'l' : s >= 5 ? 'h' : 'm', b = p >= 10 ? 'h' : p <= -10 ? 'l' : 'm';
  return { lh: 'Low stocks and a high price: the usual pairing', lm: 'Low stocks, ordinary price: little cushion if supply slips', ll: 'Low stocks but a low price: weak demand, or a glut expected later',
    mh: 'High price without low stocks: something else is driving it, such as fear of lost supply or costs', mm: 'Both close to usual', ml: 'Low price with ordinary stocks: demand or costs are down',
    hh: 'High price despite ample stocks: worry about future supply, or stocks in the wrong place', hm: 'Ample stocks, ordinary price: a cushion against shocks', hl: 'Ample stocks and a low price: the usual pairing' }[a + b];
}
function fit(p) {
  const n = p.length, mx = avg(p.map((q) => q.x)), my = avg(p.map((q) => q.y));
  let xy = 0, xx = 0, yy = 0; for (const q of p) { xy += (q.x - mx) * (q.y - my); xx += (q.x - mx) ** 2; yy += (q.y - my) ** 2; }
  return { n, b: xy / xx, a: my - (xy / xx) * mx, r: xy / Math.sqrt(xx * yy) };
}

export async function inventories(root, params, { setParam }) {
  let d;
  try { d = await load('inventories.json'); } catch (e) { root.append(failed('Inventories', e)); return; }
  const { X, fc } = build(d);
  const spare = d.steo.spare.filter(([m]) => m < fc), sp = spare.at(-1), brent = d.price.brent;
  const M = d.metals, cu = M.copper;

  root.append(cover({ kicker: 'Global markets · Commodities', title: ['What is in store, and ', 'what is left'], scene: 'tankfarm', seed: 6, sub: 'Stocks, spare capacity and reserves of oil, gas, grains and metals, and how to read them against the price.', old: [], now: [], cap: null }));
  root.append(panels(3,
    readingCell({ label: 'Oil in commercial storage, rich countries', value: X.oecd.cover, delta: X.oecd.dev, deltaText: `${pct(X.oecd.dev, 1)} against the usual ${X.oecd.usual.toFixed(0)} days`, when: `${X.oecd.level}, ${X.oecd.when}` }),
    readingCell({ label: 'US crude oil in tanks', value: X.crude.level, delta: X.crude.dev, deltaText: `${pct(X.crude.dev, 1)} against the usual for the week`, when: `week to ${X.crude.when}` }),
    readingCell({ label: 'OPEC\'s unused capacity, barrels a day', value: `${sp[1].toFixed(2)} m`, deltaText: `average since 2003: ${avg(spare.map((x) => x[1])).toFixed(1)} m`, when: mname(sp[0]) }),
    readingCell({ label: 'US natural gas in storage, cubic feet', value: `${fmt.num(d.weekly.gas.at(-1)[1])} bn`, delta: X.gas.dev, deltaText: `${pct(X.gas.dev, 1)} against the usual for the week`, when: `week to ${X.gas.when}` }),
    readingCell({ label: 'World wheat left over', value: `${X.wheat.r.at(-1).v.toFixed(0)}%`, deltaText: `of a year's use; ${X.wheat.r.at(-1).xc.toFixed(0)}% without China`, when: X.wheat.when }),
    readingCell({ label: 'Copper in the ground', value: `${(cu.res._ / cu.prod._).toFixed(0)} years`, deltaText: 'reserves at the present rate of mining', when: `USGS, ${cu.year}` })));

  // ---- how to read it
  const step = (t, when, body, now) => h('article', { class: 'panel spaced' }, h('div', { class: 'panel-head' }, h('h3', {}, t), h('span', { class: 'src' }, when)), h('p', {}, body), h('p', { class: 'note' }, h('strong', {}, 'Now: '), now));
  const low = LIST.filter(([k]) => X[k].dev <= -5), top = [...low].sort((a, b) => X[a[0]].dev - X[b[0]].dev)[0];
  const lith = METAL.map(([k, n]) => [n, rp(M[k])]).sort((a, b) => a[1] - b[1]);
  root.append(...section('How stocks move prices', 'A commodity has three cushions against a shortage. Each works at its own speed, so each says something about prices at a different distance.'),
    panels(3,
      step('1. What is in storage', 'Moves prices in weeks', 'Stocks fill any gap between what is produced and what is used. While tanks and silos are full, a lost shipment is a nuisance. When they run low, buyers bid against each other for what is left, and the price can jump on small news. Judge stocks by how long they would last and against the usual level for the time of year, not by the raw number.',
        low.length ? `${low.length} of the ${LIST.length} below ${low.length === 1 ? 'is' : 'are'} at least 5% under the usual level. The lowest is ${short1(top[1]).replace(/^./, (c) => c.toLowerCase())}, ${pct(X[top[0]].dev)}.` : 'None of those below is 5% or more under its usual level.'),
      step('2. What could be switched on', 'Moves prices in months', 'Spare capacity is output that could start within about 30 days and be kept up for 90. Plenty of it caps prices, because a shortage can be met. With none left, only higher prices that make people use less can balance the market.',
        `OPEC could add ${sp[1].toFixed(2)} million barrels a day in ${mname(sp[0])}, ${((sp[1] / d.steo.use.find(([m]) => m === sp[0])[1]) * 100).toFixed(2)}% of world use. Aluminium smelters ran at ${((M.aluminium.prod._ / M.aluminium.cap._) * 100).toFixed(0)}% of capacity in ${M.aluminium.year}.`),
      step('3. What is left in the ground', 'Moves prices over decades', 'Reserves are the part of a deposit that pays to dig at today\'s prices. They are not a countdown: a higher price turns more rock into reserves, and exploration adds to them. They matter for where future supply comes from and who controls it.',
        `At today's pace, reserves run from ${lith[0][1].toFixed(0)} years for ${lith[0][0].toLowerCase()} to ${fmt.num(lith.at(-1)[1])} for ${lith.at(-1)[0].toLowerCase()}. A low figure mostly means miners have not needed to prove more.`)));

  // ---- all of them at once
  const all = LIST.map(([k, n, , pu]) => ({ k, n, pu, ...X[k] }));
  root.append(...section('Stocks and prices side by side', 'Usual means the average of the five years before: the same week or month for energy, the season for crops. Prices are compared with their own last five years, in today\'s dollars. Calculated.'),
    table([
      { label: 'Commodity', get: (r) => h('button', { class: 'linkish nowrap', type: 'button', onclick: () => { pick(r.k); one.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, short1(r.n)) },
      { label: 'In storage', num: true, get: (r) => h('span', { class: 'nowrap' }, r.level) },
      { label: 'Would last', num: true, get: (r) => r.cover || '' },
      { label: 'Vs usual', num: true, get: (r) => pct(r.dev, 1), tone: (r) => read(r.dev)[1] },
      { label: 'Reading', get: (r) => h('span', { class: 'nowrap' }, read(r.dev)[0]) },
      { label: 'Price vs 5 years', num: true, get: (r) => (r.pdev == null ? 'n/a' : pct(r.pdev)) },
      { label: 'Taken together', get: (r) => h('span', { class: 'wide-cell' }, sense(r.dev, r.pdev)) },
      { label: 'As of', get: (r) => h('span', { class: 'nowrap' }, r.when) }], all),
    note('Tight is 5% or more below usual, ample 5% or more above. These lines are this page\'s own, to sort the list; they are not forecasts. "Would last" is stocks divided by use, as if nothing more were produced.'));

  // ---- one commodity
  const one = h('div'), body = h('div');
  let cur = LIST.some(([k]) => k === params.get('c')) ? params.get('c') : 'oecd';
  const sel = select(LIST.map(([k, n]) => [k, n]), cur, (v) => pick(v), 'Commodity');
  root.append(one); one.append(...section('One commodity at a time', 'How its stocks have moved, and what its price did when they were high or low.'), controls(control('Commodity', sel)), body);
  function pick(k) { cur = k; (sel.matches?.('select') ? sel : sel.querySelector('select')).value = k; setParam('c', k === 'oecd' ? null : k); draw(); }
  function draw() {
    const o = X[cur], [, name, pk, pu] = LIST.find((x) => x[0] === cur), pf = (v) => (pu.startsWith('$') ? `$${cut(v)}` : cut(v));
    body.replaceChildren();
    const price = { name: `Price, ${pu}`, color: AC, right: true, points: d.price[pk].map(([m, v]) => [mt(m), v]) };
    const specs = [];
    if (o.kind === 'w') {
      specs.push({ title: `${name}: stocks and price`, src: 'EIA weekly; price: IMF via FRED, monthly', freq: 'd', series: [{ name: `Stocks, ${o.unit}`, color: S1, points: o.rows.map((r) => [r[0], r[1]]) }, price], yFmt: (v) => fmt.num(v), y2Fmt: pf });
      const yr = new Date(o.rows.at(-1)[0]).getUTCFullYear(), rows = o.rows.filter((r) => r[0] >= Date.UTC(yr - 1, 0, 1)), p = rows.map((r) => [r[0], o.past(r)]).filter((r) => r[1]);
      const dv = o.unit.startsWith('bn') || o.usual >= 100 ? 0 : 1;
      specs.push({ title: 'Against the last five years', src: 'Same week in each of the five years before; calculated', freq: 'd', minX: rows[0][0], series: [{ name: 'Now', color: S1, points: rows.map((r) => [r[0], r[1]]) }, { name: 'Five-year average', color: MUTE, points: p.map(([t, v]) => [t, avg(v)]) }, { name: 'Highest', color: MUTE, dash: 'dash', points: p.map(([t, v]) => [t, Math.max(...v)]) }, { name: 'Lowest', color: MUTE, dash: 'dash', points: p.map(([t, v]) => [t, Math.min(...v)]) }], yFmt: (v) => fmt.num(v, dv) });
    } else if (o.kind === 'm') {
      const fut = o.fc.map(([m, v]) => [mt(m), v]);
      specs.push({ title: `${name}: days of use and price`, src: 'EIA; price: IMF via FRED, monthly', freq: 'm', series: [{ name: 'Days of use in storage', color: S1, points: o.cov.map(([m, v]) => [mt(m), v]) }, price], yFmt: (v) => v.toFixed(0), y2Fmt: pf });
      specs.push({ title: 'What the EIA expects next', src: `Short-Term Energy Outlook, ${mname(fc)}`, freq: 'm', minX: Date.UTC(+fc.slice(0, 4) - 4, 0, 1), x1: fut.at(-1)[0], series: [{ name: 'Days of use', color: S1, points: o.cov.map(([m, v]) => [mt(m), v]) }, { name: 'EIA forecast', color: S1, dash: 'dash', points: fut }], yFmt: (v) => v.toFixed(0) });
    } else {
      const Y = (y) => Date.UTC(y, 8, 1);
      specs.push({ title: `${name}: left over at the end of the season, and price`, src: 'USDA; price: IMF via FRED, monthly', freq: 'y', series: [{ name: 'Left over, % of a year\'s use', color: S1, points: o.r.map((x) => [Y(x.y), x.v]) }, price], yFmt: (v) => `${v.toFixed(0)}%`, y2Fmt: pf });
      specs.push({ title: 'With and without China', src: 'USDA; share calculated', freq: 'y', series: [{ name: 'World', color: S1, points: o.r.map((x) => [Y(x.y), x.v]) }, { name: 'World without China', color: S3, points: o.r.map((x) => [Y(x.y), x.xc]) }], yFmt: (v) => `${v.toFixed(0)}%` });
    }
    body.append(chartGrid(specs, Date.UTC(2003, 0, 1)).node);
    // stocks against price
    const P = o.pts, sc = panel('When stocks were low, was the price high?', `Each dot is ${o.kind === 'y' ? 'a season' : 'a month'}; the line is the best straight fit (calculated)`);
    const f = P.length > 6 ? fit(P) : null, nw = (m) => +m.slice(0, 4) >= new Date().getUTCFullYear();
    const lowP = P.filter((q) => q.x <= -5), hiP = P.filter((q) => q.x >= 5);
    const say = (g, w) => (g.length ? `In the ${g.length} ${o.kind === 'y' ? (g.length === 1 ? 'season' : 'seasons') : 'months'} when stocks were at least 5% ${w} usual, the price averaged ${pct(avg(g.map((q) => q.y)))} against its own five-year average.` : `Stocks were never 5% ${w} usual in this period.`);
    const link2 = f && (Math.abs(f.r) < 0.2 ? 'almost no link' : `${Math.abs(f.r) >= 0.6 ? 'a strong' : Math.abs(f.r) >= 0.4 ? 'a clear' : 'a weak'} link, ${f.r < 0 ? 'in the expected direction: lower stocks, higher price' : 'the wrong way round: stocks and price rose together'}`);
    const words = h('article', { class: 'panel spaced' }, h('div', { class: 'panel-head' }, h('h3', {}, 'What the past shows'), h('span', { class: 'src' }, `${P[0]?.m.length === 7 ? mname(P[0].m) : P[0]?.m} to ${P.at(-1)?.m.length === 7 ? mname(P.at(-1).m) : P.at(-1)?.m}`)),
      h('p', {}, say(lowP, 'below')), h('p', {}, say(hiP, 'above')),
      f ? h('p', {}, `Across all ${f.n} dots there is ${link2} (correlation ${f.r < 0 ? '−' : ''}${Math.abs(f.r).toFixed(2)}, where −1 is a perfect opposite move and 0 is none).`) : null,
      h('p', { class: 'note' }, o.kind === 'y' ? 'The price is the average from September to the following August. The latest season is USDA\'s forecast, and its price covers only the months so far.' : 'A link in the past is not a rule. Prices also react to news about future supply before any barrel leaves a tank, and dots close in time are not independent of each other.'));
    body.append(h('div', { class: 'gap-top' }, panels(2, sc.node, words)));
    sc.head.after(legend([{ name: 'Earlier', color: MUTE }, { name: o.kind === 'y' ? 'This season' : 'This year', color: AC }]));
    scatterChart(sc.body, { points: P.map((q) => ({ x: q.x, y: q.y, color: nw(q.m) ? AC : MUTE, title: q.m.length === 7 ? mname(q.m) : `${q.m}/${String(+q.m + 1).slice(2)} season`, rows: [['Stocks against usual', pct(q.x, 1)], ['Price against its 5 years', pct(q.y, 1)]] })), line: f ? [f.a, f.b] : null, lineColor: S1, xFmt: (v) => pct(v), yFmt: (v) => pct(v), xName: 'Stocks against usual; up is price against its own five years', label: `${name}: stocks against price` });
    if (o.c) {
      const c = o.c, tot = c.s.at(-1);
      body.append(h('div', { class: 'gap-top' }, table([{ label: 'Who holds it', get: (r) => r[0] }, { label: 'Stocks, m tonnes', num: true, get: (r) => o.mtn(r[1]).toFixed(1) }, { label: 'Share of world', num: true, get: (r) => `${((r[1] / tot) * 100).toFixed(0)}%` }, { label: 'Of a year\'s use at home', num: true, get: (r) => (r[2] ? `${((r[1] / r[2]) * 100).toFixed(0)}%` : 'n/a') }, { label: 'Grown, m tonnes', num: true, get: (r) => o.mtn(r[3]).toFixed(1) }], c.top.slice(0, 8))));
    }
  }
  draw();

  // ---- oil: spare capacity and who holds crude
  const cap = Object.keys(d.steo).filter((k) => /^COPC_/.test(k)).map((k) => { const c = k.slice(5), a = d.steo[k].filter(([m]) => m < fc).at(-1), b = (d.steo[`COPS_${c}`] || []).filter(([m]) => m < fc).at(-1); return { n: { SA: 'Saudi Arabia', AE: 'United Arab Emirates', TC: 'United Arab Emirates', IZ: 'Iraq', KU: 'Kuwait', IR: 'Iran', LY: 'Libya', NI: 'Nigeria', VE: 'Venezuela' }[c], m: a[0], cap: a[1], sp: b?.[1] ?? null }; }).filter((r) => r.n).sort((a, b) => b.cap - a.cap);
  root.append(...section('Spare capacity to pump oil', 'Only a few producers keep wells idle on purpose. Capacity shut in by war, sanctions or a blocked route does not count as spare, because it cannot reach buyers.'),
    chartGrid([{ title: 'OPEC spare capacity and the oil price', src: 'EIA; Brent: IMF via FRED', freq: 'm', series: [{ name: 'Spare capacity, m barrels a day', color: S1, points: spare.map(([m, v]) => [mt(m), v]) }, { name: 'Brent, $ a barrel', color: AC, right: true, points: brent.map(([m, v]) => [mt(m), v]) }], zero: true, yFmt: (v) => v.toFixed(1), y2Fmt: (v) => `$${v.toFixed(0)}` },
      { title: 'What OPEC could pump', src: 'EIA Short-Term Energy Outlook', freq: 'm', series: [{ name: 'Capacity, m barrels a day', color: S3, points: d.steo.capacity.filter(([m]) => m < fc).map(([m, v]) => [mt(m), v]) }, { name: 'In use', color: S1, points: d.steo.capacity.filter(([m]) => m < fc).map(([m, v]) => [mt(m), v - (new Map(d.steo.spare).get(m) ?? 0)]) }], yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2) }], Date.UTC(2003, 0, 1)).node,
    h('div', { class: 'gap-top' }, table([{ label: 'Producer', get: (r) => r.n }, { label: 'Can pump, m barrels a day', num: true, get: (r) => r.cap.toFixed(2) }, { label: 'Pumps', num: true, get: (r) => (r.sp == null ? 'n/a' : (r.cap - r.sp).toFixed(2)) }, { label: 'Spare', num: true, get: (r) => (r.sp == null ? 'n/a' : r.sp.toFixed(2)) }, { label: 'As of', get: (r) => mname(r.m) }], cap)),
    note('Spare capacity is output that could start within 30 days and last at least 90. The totals follow the EIA\'s present list of members, which leaves out the United Arab Emirates for every year. The latest months are the EIA\'s estimates.'));

  const J = d.jodi, li = J.months.length - 1;
  const jr = Object.entries(J.c).map(([c, v]) => { let i = li; while (i > li - 6 && !v[i]) i--; return v[i] ? { c, n: cname(c), v: v[i], m: J.months[i], y: v[i - 12] ? (v[i] / v[i - 12] - 1) * 100 : null, h: v } : null; }).filter(Boolean).sort((a, b) => b.v - a.v);
  const phone = innerWidth < 700, jt = jr.slice(0, 15), jc = jt.slice(0, phone ? 6 : 15), miss = ['CN', 'IN', 'RU', 'AE', 'IR', 'IQ', 'BR', 'ZA'].filter((c) => !jr.some((r) => r.c === c)).map(cname);
  const jb = panel('Crude oil in storage, million barrels', `JODI, latest month reported by each, to ${mname(J.months[li])}`, { chartCls: 'tall' });
  root.append(...section('Who holds the crude', 'Month-end stocks that governments report to the Joint Organisations Data Initiative. For most countries this includes government emergency stocks.'), panels(1, jb.node),
    h('div', { class: 'gap-top' }, table([{ label: 'Country', get: (r) => r.n }, { label: 'Million barrels', num: true, get: (r) => fmt.num(r.v, 1) }, { label: 'Against a year before', num: true, get: (r) => (r.y == null ? 'n/a' : pct(r.y, 1)), tone: (r) => (r.y > 0 ? 'pos' : r.y < 0 ? 'neg' : '') }, { label: 'Month', get: (r) => mname(r.m) }], jt)),
    note(`Not reporting stocks in the past six months: ${miss.join(', ')}. China's are thought to be among the largest in the world, so any world total from this source would be far too low; none is shown. The US figure includes the government\'s strategic reserve. It runs below the EIA\'s own total for commercial and strategic stocks together.`));
  barChart(jb.body, { cats: jc.map((r) => r.c), catFmt: (c) => cname(c).replace('United States', 'US').replace('United Kingdom', 'UK').replace('Saudi Arabia', 'Saudi').replace('South Korea', 'Korea').replace('Netherlands', 'Neth.'), allLabels: true, series: [{ name: 'Crude', color: S1, values: Object.fromEntries(jc.map((r) => [r.c, r.v])) }], yFmt: (v) => fmt.num(v), label: 'Crude oil stocks by country' });

  // ---- metals and minerals
  metals(root, params, setParam, d);

  root.append(...section('What is not free', 'These are the stock figures traders watch daily. Their owners sell them or block automatic reading, so this page names them and does not show numbers for them.'),
    table([{ label: 'Figure', get: (r) => r[0] }, { label: 'What it adds', get: (r) => r[1] }, { label: 'Where', get: (r) => link(r[3], r[2]) }], [
      ['LME warehouse stocks', 'Copper, aluminium, zinc, nickel, lead and tin held against futures, daily', 'London Metal Exchange', 'https://www.lme.com/en/market-data/reports-and-data/warehouse-and-stocks-reports'],
      ['COMEX vault stocks', 'Gold, silver and copper in New York vaults, daily. The table above has the year-end figure for silver', 'CME Group', 'https://www.cmegroup.com/markets/metals.html'],
      ['Shanghai warehouse stocks', 'Metals held in China, weekly', 'Shanghai Futures Exchange', 'https://www.shfe.com.cn/eng/'],
      ['OPEC\'s oil and gas reserves', 'Newer reserves by country, once a year; free to read, but the site refuses automatic reading', 'OPEC Annual Statistical Bulletin', 'https://asb.opec.org/'],
      ['Oil at sea and in China\'s tanks', 'Estimated from satellites and ship tracking', 'Kpler', 'https://www.kpler.com/'],
      ['Metal supply and demand balances', 'World surplus or shortage of copper and other metals', 'International Copper Study Group', 'https://icsg.org/']]),
    note('Sources: ', link('https://www.eia.gov/outlooks/steo/', 'EIA Short-Term Energy Outlook'), ', ', link('https://www.eia.gov/petroleum/supply/weekly/', 'EIA weekly petroleum'), ' and ', link('https://www.eia.gov/naturalgas/storage/', 'gas storage'), ', ', link('https://www.jodidata.org/', 'JODI'), ', ', link('https://apps.fas.usda.gov/psdonline/', 'USDA Production, Supply and Distribution'), ', ', link('https://www.usgs.gov/centers/national-minerals-information-center/mineral-commodity-summaries', 'USGS Mineral Commodity Summaries'), ', IMF primary commodity prices through FRED.'));
}

function rp(m) { return m.res._ / (m.ore ? m.ore._ : m.prod._); }

function metals(root, params, setParam, d) {
  const M = d.metals, y = M.copper.year;
  const rows = METAL.map(([k, n]) => ({ k, n, m: M[k], rp: rp(M[k]) })).sort((a, b) => a.rp - b.rp);
  const big = (o) => Object.entries(o).filter(([c]) => c !== '_' && !/other/i.test(c)).sort((a, b) => b[1] - a[1]);
  const t = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} bn` : v >= 1000 ? `${(v / 1000).toFixed(v >= 1e4 ? 0 : 1)} m` : v >= 1 ? `${fmt.num(v, v < 10 ? 1 : 0)} k` : fmt.num(v * 1000));
  const rpn = panel('Years of reserves at the present pace', `USGS reserves divided by ${y} output; calculated`, { chartCls: 'tall' });
  root.append(...section('Reserves in the ground: metals', 'How many years the known, payable deposits would last if mining stayed at last year\'s pace, and how much sits in the largest holder.'), panels(1, rpn.node),
    h('div', { class: 'gap-top' }, table([{ label: 'Metal', get: (r) => r.n }, { label: `Output in ${y}, tonnes`, num: true, get: (r) => t(r.m.prod._) }, { label: 'Reserves, tonnes', num: true, get: (r) => t(r.m.res._) }, { label: 'Years', num: true, get: (r) => fmt.num(r.rp) },
      { label: 'Largest reserves', get: (r) => { const b = big(r.m.res)[0]; return `${b[0]}, ${((b[1] / r.m.res._) * 100).toFixed(0)}%`; } }, { label: 'Largest producer', get: (r) => { const b = big(r.m.prod)[0]; return `${b[0]}, ${((b[1] / r.m.prod._) * 100).toFixed(0)}%`; } }], rows)),
    note('Iron ore is measured by its iron content. Aluminium\'s output is smelted metal, but its reserves and years are for bauxite, the ore it is made from. For gold, nearly all the metal ever mined still exists in vaults and jewellery, so its price follows investors and central banks far more than mines or reserves.'));
  barChart(rpn.body, { cats: rows.map((r) => r.n), catFmt: (c) => (innerWidth < 700 ? { Aluminium: 'Alum.', 'Iron ore': 'Iron', Lithium: 'Lith.' }[c] || c : c), allLabels: true, series: [{ name: 'Years', color: S1, values: Object.fromEntries(rows.map((r) => [r.n, r.rp])) }], yFmt: (v) => fmt.num(v), label: 'Years of reserves by metal' });

  const fuels = d.fuels || {}, F = [];
  if (fuels.oil) F.push(['oil', 'Crude oil', fuels.oil]);
  if (fuels.gas) F.push(['gas', 'Natural gas', fuels.gas]);
  if (d.coal) F.push(['coal', 'Coal', { year: d.coal.year, unit: 'm tonnes', src: 'EIA', rows: d.coal.rows }]);
  const opts = [...F.map(([k, n]) => [k, n]), ...METAL];
  let cur = opts.some(([k]) => k === params.get('m')) ? params.get('m') : opts[0][0];
  const box = h('div');
  root.append(...section('Which countries hold it', 'Pick a commodity to see who has the reserves and who does the producing. Where the two differ, supply can shift in future.'), controls(control('Commodity', select(opts, cur, (v) => { cur = v; setParam('m', v); draw(); }, 'Commodity'))), box);
  const draw = () => {
    const f = F.find(([k]) => k === cur);
    let name, rows, world, unit, src, res, prod, stocks = null;
    if (f) { name = f[1]; const w = f[2].rows.find((r) => r[0] === 'World'); world = w; rows = f[2].rows.filter((r) => r[0] !== 'World'); unit = f[2].unit; src = `${f[2].src}, ${f[2].year}${f[2].outYear ? `; output EIA, ${f[2].outYear}` : ''}`; res = (v) => fmt.num(v, v < 100 ? 1 : 0); prod = (v) => (v < 0.1 ? v.toFixed(3) : v < 10 ? v.toFixed(2) : fmt.num(v)); } else {
      name = METAL.find(([k]) => k === cur)[1]; const m = M[cur], p = m.ore || m.prod; rows = big(m.res).map(([c, v]) => [c, v, p[c] ?? null]); world = ['World', m.res._, p._]; unit = 'tonnes'; src = `USGS, ${m.year}`; res = t; prod = t; stocks = m.stocks;
      if (m.cap?._) stocks = { ...stocks, 'World capacity to make it, end of year': { [m.year]: m.cap._ } };
    }
    const top = rows.slice(0, 10), pn = panel(`${name}: share of the world's reserves and output, %`, src, { chartCls: 'tall' });
    pn.head.after(legend([{ name: 'Reserves', color: S1, box: true }, { name: 'Output', color: AC, box: true }]));
    const short = (c) => c.replace('United States', 'US').replace('Congo (Kinshasa)', 'DR Congo').replace('United Arab Emirates', 'UAE').replace('Saudi Arabia', 'Saudi');
    box.replaceChildren(panels(1, pn.node), h('div', { class: 'gap-top' }, table([{ label: 'Country', get: (r) => r[0] }, { label: `Reserves, ${unit}`, num: true, get: (r) => res(r[1]) }, { label: 'Share', num: true, get: (r) => `${((r[1] / world[1]) * 100).toFixed(0)}%` }, { label: 'Output a year', num: true, get: (r) => (r[2] == null ? 'n/a' : prod(r[2])) }, { label: 'Years left at that pace', num: true, get: (r) => (r[2] ? fmt.num(r[1] / r[2]) : 'n/a') }], [...top, world])));
    if (f?.[2].outYear) box.append(note(`The EIA no longer publishes reserves by country in its open files, so these are its last figures, for ${f[2].year}. Reserves change slowly. Venezuela's count is large because it includes very heavy oil that is costly to produce.`));
    if (stocks && Object.keys(stocks).length) {
      const yrs = [...new Set(Object.values(stocks).flatMap((s) => Object.keys(s)))].sort();
      box.append(h('div', { class: 'gap-top' }, table([{ label: 'Stocks and capacity, thousand tonnes', get: ([n]) => `${/World/.test(n) ? '' : 'US: '}${n.replace(/^yearend: /, '')}` }, ...yrs.map((q) => ({ label: q, num: true, get: ([, s]) => (s[q] == null ? '' : fmt.num(s[q], s[q] < 100 ? 2 : 0)) }))], Object.entries(stocks))),
        note('Stock figures are for the end of each year, in the United States only: USGS does not publish world stocks. The latest year is an estimate.'));
    }
    barChart(pn.body, { cats: top.slice(0, innerWidth < 700 ? 6 : 10).map((r) => r[0]), catFmt: short, allLabels: true, series: [{ name: 'Reserves', color: S1, values: Object.fromEntries(top.map((r) => [r[0], (r[1] / world[1]) * 100])) }, { name: 'Output', color: AC, values: Object.fromEntries(top.filter((r) => r[2] != null).map((r) => [r[0], (r[2] / world[2]) * 100])) }], yFmt: (v) => `${v.toFixed(0)}%`, label: `${name}: reserves and output by country` });
  };
  draw();
}
