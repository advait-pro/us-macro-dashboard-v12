// India, Oil and gas: output at home, trade and who is at the other end, refineries and fuel, natural gas. Data: scripts/india_oilgas.py and the
// petroleum ministry's monthly files (scripts/india_gov.py). Oil is in million tonnes; gas in million tonnes of oil equivalent (Mtoe).
import { h } from '../charts.js';
import { load, S, T, yoy, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, panels, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct } from './ukeconomy.js';
import { line, chart, tileRow } from './ineconomy.js';
import { sg } from './regions.js';

export const SUBS = [['output', 'Output at home'], ['trade', 'Imports and exports'], ['refining', 'Refining and fuel'], ['gas', 'Natural gas']];
const MIN = 'Ministry of Petroleum', RBI = 'Reserve Bank of India', ES = 'Ministry of Statistics, Energy Statistics', CEPII = 'CEPII, BACI', Y = 365 * 864e5, GAP = 70 * 864e5;
const P0 = pct(0), P1 = pct(1), mt = (v) => `${fmt.num(v)} Mt`, mt1 = (v) => `${v.toFixed(1)} Mt`, mt2 = (v) => `${v.toFixed(2)} Mt`, toe = (v) => `${v.toFixed(0)} Mtoe`, toe1 = (v) => `${v.toFixed(1)} Mtoe`, usd = (v) => `$${v.toFixed(0)}B`, usd1 = (v) => `$${v.toFixed(1)}B`;
const INTRO = {
  output: 'How much crude oil India pumps itself, who pumps it, and how small a part of its needs that has become.',
  trade: 'What India pays for oil, which countries sell it, and who buys the fuel that its refineries send abroad.',
  refining: 'What each refinery processes, what drivers, kitchens and airlines burn, and how much fuel is left to sell.',
  gas: 'How much natural gas India produces and how much it ships in, and from where.',
};
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);
const box = (title, src, ...k) => panels(1, h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, title), h('span', { class: 'src' }, src)), ...k));
const fy = (t) => { const y = new Date(t).getUTCFullYear(); return `${y}-${String(y + 1).slice(2)}`; };
const NAME = { USA: 'United States', ARE: 'UAE', KOR: 'South Korea', RUS: 'Russia', VEN: 'Venezuela', IRN: 'Iran' };

// one country's part of a yearly trade table, as points; and the leading countries of the newest year with everyone else
function partners(D, k, shown) {
  const w = D.who[k], ys = Object.keys(w).sort(), n = (c) => NAME[c] || D.names[c], of = (c, i = 1) => ys.map((y) => [T(`${y}-07-01`), w[y].by.find((x) => x[0] === c)?.[i] || 0]);
  const rest = ys.map((y) => [T(`${y}-07-01`), w[y].total - w[y].by.filter((x) => shown.includes(x[0])).reduce((a, x) => a + x[1], 0)]);
  const y = ys.at(-1), was = ys.at(-2), top = w[y].by.slice().sort((a, b) => b[1] - a[1]).slice(0, 10), rows = top.map(([c, v, usd_]) => ({ n: n(c), v, u: usd_, p: w[was].by.find((x) => x[0] === c)?.[1] }));
  rows.push({ n: 'Everyone else', v: w[y].total - top.reduce((a, x) => a + x[1], 0), u: null, p: null });
  const tab = table([{ label: 'Country', get: (r) => r.n }, { label: 'Million tonnes', num: true, get: (r) => r.v.toFixed(1) }, { label: 'Share', num: true, get: (r) => P0((r.v / w[y].total) * 100) }, { label: 'Value', num: true, get: (r) => (r.u == null ? '' : usd1(r.u)) }, { label: `In ${was}`, num: true, get: (r) => (r.p == null ? '' : r.p.toFixed(1)) }], rows);
  return { n, of, rest, year: y, tab, total: ys.map((q) => [T(`${q}-07-01`), w[q].total]) };
}

const PAGES = {
  output({ s, u }) {
    const oy = s('CRUDEOUTY'), iy = s('CRUDEINY'), sum = combine(oy, [iy], (a, b) => a + b, 3), home = share(oy, sum), w12 = rolling(s('WELLS'), 12), top = oy.reduce((a, b) => (b[1] > a[1] ? b : a));
    return {
      tiles: [[w12, 'Crude oil and condensate pumped', mt1, 'last 12 months'], [home, 'Home-pumped crude, share of supply', P0, 'calculated'], [share(rolling(s('ONGC'), 12), w12), 'From ONGC\'s own fields', P0, 'last 12 months, calculated']],
      pick: [0, 1],
      groups: [
        ['A small producer with a large thirst', `Output peaked at ${mt(top[1])} in ${fy(top[0])} and was ${mt(last(oy)[1])} in ${fy(last(oy)[0])}. Imports went from ${mt(iy[0][1])} in ${fy(iy[0][0])} to ${mt(last(iy)[1])}. Years run from April to March.`, [
          chart('Crude oil: bought abroad and pumped at home', `${RBI}, by financial year`, 'y', mt, [line('Imported', iy, C.accent), line('Pumped in India', oy)], { zero: true, full: true }),
          chart('Home-pumped crude, share of supply', `${RBI}, calculated`, 'y', P0, [line('Output / output and imports', home)], { zero: true, full: true, tipFmt: P1 }),
        ]],
        ['Who pumps it', 'ONGC and Oil India are owned by the government. Shared fields are run under contracts between the state and other companies, such as the ones in Rajasthan; ONGC and Oil India hold stakes in some of them.', [
          chart('Oil output by operator, a month', MIN, 'm', mt1, [line('ONGC\'s own fields', s('ONGC')), line('Shared and private fields', s('SHARED'), C.accent), line('Oil India\'s own fields', s('OILINDIA'), C.s3), line('Condensate (from gas wells)', s('CONDENSATE'), C.ref)], { zero: true, span: true, tipFmt: mt2 }),
          chart('All crude oil and condensate, a month', MIN, 'm', mt1, [line('Output', s('WELLS'))], { tipFmt: mt2 }),
          chart('Output over the last 12 months, year over year', `${MIN}, calculated`, 'm', P1, [line('ONGC\'s own fields', yoy(rolling(s('ONGC'), 12))), line('Shared and private fields', yoy(rolling(s('SHARED'), 12)), C.accent), line('Oil India\'s own fields', yoy(rolling(s('OILINDIA'), 12)), C.s3)], { zero: true }),
        ]],
      ],
      note: 'A tonne of crude is about seven and a third barrels. The yearly figures leave out condensate, the light oil that comes up with gas; the monthly total counts it. They start in 1998-99: the Reserve Bank\'s table goes back to 1990-91, but its first eight rows repeat the figures of ten years later, so they are left out. The US page also shows basins, wells, drilling rigs, decline curves and a map of pipelines. Those are not among the petroleum ministry\'s open data files, so they are not here.',
    };
  },
  trade({ s, u, g, D }) {
    const cr = partners(D, 'crude', ['RUS', 'IRQ', 'SAU', 'ARE', 'USA']), fu = partners(D, 'fuelout', ['ARE', 'NLD', 'SGP', 'USA', 'AUS']), F = D.fuels, ds = F.dates.map(T), n = ds.length;
    const full = ds.slice(-12)[11] - ds.slice(-12)[0] < 340 * 864e5 && n >= 24 && ds.slice(-24)[23] - ds.slice(-24)[0] < 705 * 864e5; // no missing month in the last two years
    const sum = (o, a, b, i) => (o || []).slice(a, b).reduce((q, x) => q + (x ? x[i] : 0), 0), rows = [...new Set([...Object.keys(F.out), ...Object.keys(F.in)])].map((k) => ({ k, i: sum(F.in[k], -12, undefined, 0), o: sum(F.out[k], -12, undefined, 0), iu: sum(F.in[k], -12, undefined, 1), ou: sum(F.out[k], -12, undefined, 1), p: sum(F.out[k], -24, -12, 0) })).filter((r) => r.i + r.o > 0.3).sort((a, b) => b.o - a.o);
    const pts = (w, k) => F.dates.map((d, i) => [ds[i], F[w][k][i]?.[0] ?? null]).filter((p) => p[1] != null), yr = `12 months to ${fmt.month(ds.at(-1))}`, ru = cr.of('RUS'), share1 = ru.map((p, i) => [p[0], (p[1] / cr.total[i][1]) * 100]);
    const was = share1.find((p) => new Date(p[0]).getUTCFullYear() === 2021)?.[1], px = g('CRUDEPX');
    return {
      tiles: [[g('CRUDEIMD'), 'Paid for crude oil', usd1, 'in the month'], [px, 'Average price of a barrel bought', (v) => `$${v.toFixed(0)}`, 'calculated'], [combine(rolling(u('OILM'), 12), [rolling(u('OILX'), 12)], (a, b) => a - b, 3), 'Oil bought, less fuel sold', usd, 'last 12 months']],
      pick: [0, 2],
      groups: [
        ['Who sells India its crude', `Russia supplied ${P0(was)} in 2021 and ${P0(last(share1)[1])} in ${cr.year}. After it invaded Ukraine, European countries largely stopped buying and it sold at a discount. These figures come from customs records on both sides of each trade, by calendar year, and arrive a year late.`, [
          chart('Crude oil bought, by country', CEPII, 'y', mt, [line('Russia', ru, C.bad), line('Iraq', cr.of('IRQ')), line('Saudi Arabia', cr.of('SAU'), C.ok), line('UAE', cr.of('ARE'), C.s3), line('United States', cr.of('USA'), C.accent), line('Everyone else', cr.rest, C.ref)], { zero: true, full: true, span: true, tall: true, tipFmt: mt1 }),
        ], [box(`Crude oil imports in ${cr.year}`, CEPII, cr.tab)]],
        ['Month by month', 'India refines more fuel than it uses. The ministry\'s file has no months from April 2023 to March 2024, so those lines have a gap.', [
          chart('Crude oil bought and fuel sold, a month', MIN, 'm', mt1, [line('Crude oil imported', g('CRUDEIMT'), C.accent, { maxGap: GAP }), line('Fuel exported', g('FUELEXT'), C.s1, { maxGap: GAP })], { zero: true, tipFmt: mt2 }),
          chart('What India pays for a barrel of imported crude', `${MIN}, calculated at 7.33 barrels a tonne`, 'm', (v) => `$${v.toFixed(0)}`, [line('Import bill / barrels', px, C.accent, { maxGap: GAP })], { tipFmt: (v) => `$${v.toFixed(1)}` }),
          chart('Fuel sold abroad, by kind', MIN, 'm', mt1, [line('Diesel', pts('out', 'Diesel'), C.s1, { maxGap: GAP }), line('Petrol', pts('out', 'Petrol'), C.accent, { maxGap: GAP }), line('Jet fuel', pts('out', 'Jet fuel'), C.s3, { maxGap: GAP })], { zero: true, tipFmt: mt2 }),
          chart('Cooking gas bought abroad, share of what is used', `${MIN}, calculated`, 'm', P0, [line('LPG imports / LPG used', share(pts('in', 'Cooking gas (LPG)'), g('LPG')), C.accent, { maxGap: GAP })], { zero: true, tipFmt: P1 }),
        ], [box(`Fuels bought and sold, ${yr}`, MIN, table([{ label: 'Fuel', get: (r) => r.k }, { label: 'Sold, Mt', num: true, get: (r) => r.o.toFixed(1) }, ...(full ? [{ label: 'Over a year', num: true, get: (r) => (r.p > 0.3 ? sg((r.o / r.p - 1) * 100, 0) : '') }] : []), { label: 'Sold for', num: true, get: (r) => usd1(r.ou) }, { label: 'Bought, Mt', num: true, get: (r) => r.i.toFixed(1) }, { label: 'Bought for', num: true, get: (r) => usd1(r.iu) }], rows))]],
        ['Who buys India\'s fuel', 'The Netherlands and the UAE are hubs: much of what lands there is stored and sold on.', [
          chart('Fuel sold, by country', CEPII, 'y', mt, [line('UAE', fu.of('ARE'), C.s3), line('Netherlands', fu.of('NLD'), C.accent), line('Singapore', fu.of('SGP')), line('United States', fu.of('USA'), C.bad), line('Australia', fu.of('AUS'), C.ok)], { zero: true, full: true, span: true, tipFmt: mt1 }),
        ], [box(`Fuel exports in ${fu.year}`, CEPII, fu.tab)]],
      ],
      note: 'India\'s open data files do not split its oil trade by country, so the tables by country use BACI, which the French research centre CEPII builds from the United Nations\' customs records. It counts calendar years and leaves out very small flows; records for 2012 miss most of India\'s crude, so the charts start in 2013. The dollar figures by month are the petroleum ministry\'s and are provisional.',
    };
  },
  refining({ g, D, jodi }) {
    const A = D.plants, ds = A.dates.map(T), r12 = (v) => rolling(ds.map((t, i) => [t, v[i]]).filter((p) => p[1] != null), 12), all = ds.map((t, i) => [t, A.rows.reduce((a, r) => a + (r.v[i] || 0), 0)]), a12 = rolling(all, 12);
    const firm = (...f) => rolling(ds.map((t, i) => [t, A.rows.filter((r) => f.includes(r.firm)).reduce((a, r) => a + (r.v[i] || 0), 0)]), 12), BIG = ['Reliance', 'Indian Oil', 'Bharat Petroleum', 'Hindustan Petroleum', 'Nayara Energy'], others = [...new Set(A.rows.map((r) => r.firm))].filter((f) => !BIG.includes(f));
    const tot = last(a12)[1], sum = (v, a, b) => v.slice(a, b).reduce((q, x) => q + (x || 0), 0), rows = A.rows.map((r) => ({ ...r, y: sum(r.v, -12), p: r.v.slice(-24, -12).every((x) => x != null) ? sum(r.v, -24, -12) : null })).sort((a, b) => b.y - a.y), yr = `12 months to ${fmt.month(ds.at(-1))}`;
    const st = Object.entries(rows.reduce((o, r) => { o[r.state] = (o[r.state] || 0) + r.y; return o; }, {})).sort((a, b) => b[1] - a[1]), u12 = (k) => rolling(g(k), 12), youngest = rows.filter((r) => r.v.findIndex((x) => x > 0) > 24)[0];
    return {
      tiles: [[a12, 'Crude oil refined', mt1, 'last 12 months'], [u12('FUEL'), 'Fuel and other oil products used', mt1, 'last 12 months'], [share(u12('MADEDIESEL'), u12('DIESEL')), 'Diesel made, % of what is used', P0, 'last 12 months, calculated']],
      pick: [1, 2],
      groups: [
        ['The refineries', `${st[0][0]} has ${P0((st[0][1] / tot) * 100)} of the country's refining, most of it in one place: Reliance's two plants at Jamnagar.${youngest ? ` The newest is ${youngest.name} in ${youngest.state}, which began to report in ${fmt.month(ds[youngest.v.findIndex((x) => x > 0)])}.` : ''}`, [
          chart('Crude oil refined by company, last 12 months', `${MIN}, calculated`, 'm', mt, [line('Indian Oil', firm('Indian Oil'), C.accent), line('Reliance', firm('Reliance')), line('Bharat Petroleum', firm('Bharat Petroleum'), C.s3), line('Hindustan Petroleum', firm('Hindustan Petroleum'), C.ok), line('Nayara Energy', firm('Nayara Energy'), C.bad), line('Others', firm(...others), C.ref)], { zero: true, full: true, span: true, tall: true, tipFmt: mt1 }),
          chart('All crude oil refined, a month', MIN, 'm', mt1, [line('All refineries', all)], { tipFmt: mt2 }),
          chart('Crude oil refined over the last 12 months, year over year', `${MIN}, calculated`, 'm', P1, [line('All refineries', yoy(a12))], { zero: true }),
        ], [box(`Every refinery, ${yr}`, MIN, table([{ label: 'Refinery', get: (r) => r.name }, { label: 'State', get: (r) => r.state }, { label: 'Company', get: (r) => r.firm }, { label: 'Million tonnes', num: true, get: (r) => (r.y < 0.1 ? r.y.toFixed(2) : r.y.toFixed(1)) }, { label: 'Share', num: true, get: (r) => P1((r.y / tot) * 100) }, { label: 'Over a year', num: true, get: (r) => (r.p ? sg((r.y / r.p - 1) * 100, 0) : 'new') }], rows))]],
        ['What gets burned', 'Diesel moves trucks, tractors and buses. Cooking gas is used mostly in homes.', [
          chart('Fuel used, last 12 months', `${MIN}, calculated`, 'm', mt, [line('Diesel', u12('DIESEL')), line('Petrol', u12('PETROL'), C.accent), line('Cooking gas (LPG)', u12('LPG'), C.ok), line('Jet fuel', u12('JET'), C.s3)], { zero: true, tipFmt: mt1 }),
          chart('Made in India, % of what is used', `${MIN}, last 12 months, calculated`, 'm', P0, [line('Petrol', share(u12('MADEPETROL'), u12('PETROL')), C.accent), line('Diesel', share(u12('MADEDIESEL'), u12('DIESEL'))), line('Jet fuel', share(u12('MADEJET'), u12('JET')), C.s3), line('Cooking gas (LPG)', share(u12('MADELPG'), u12('LPG')), C.ok)], { zero: true, tipFmt: P1 }),
        ]],
      ],
      note: 'Above 100% India makes more of a fuel than it uses and sells the rest; below it, the rest is bought in. "Over a year" compares with the 12 months before. A plant that closes for repairs for a few weeks shows a fall. The US page also shows each refinery\'s capacity and how full it runs; the ministry\'s open files give what goes in, not capacity. Stocks of fuel are not in them either.',
    };
  },
  gas({ s, D }) {
    const p = s('GASY'), i = s('GASINY'), all = combine(p, [i], (a, b) => a + b, 3), lng = partners(D, 'lng', ['QAT', 'USA', 'ARE', 'NGA', 'OMN']), w = D.who.lng, bill = Object.keys(w).sort().map((y) => [T(`${y}-07-01`), w[y].by.reduce((a, x) => a + x[2], 0)]), dep = share(i, all), q = lng.of('QAT').map((x, k) => [x[0], (x[1] / lng.total[k][1]) * 100]);
    return {
      tiles: [[all, 'Natural gas available', toe, 'produced and imported'], [dep, 'Brought in by ship, share', P0, 'calculated'], [q, 'Share of shipped gas from Qatar', P0, 'calculated']],
      pick: [0, 2],
      groups: [
        ['Pumped and shipped', `India has no gas pipeline from another country, so every import comes by ship as a liquid. In ${fy(p[0][0])} ships brought ${P0(dep[0][1])} of the gas. In ${fy(last(dep)[0])} they brought ${P0(last(dep)[1])}.`, [
          chart('Natural gas: produced and imported', `${ES}, by financial year`, 'y', toe, [line('Produced in India', p), line('Imported as liquid (LNG)', i, C.accent)], { zero: true, full: true, tipFmt: toe1 }),
          chart('Imports, share of all gas', `${ES}, calculated`, 'y', P0, [line('Imports / production and imports', dep, C.accent)], { zero: true, full: true, tipFmt: P1 }),
        ]],
        ['Who sends it', 'By calendar year, from customs records.', [
          chart('Liquefied gas bought, by country', CEPII, 'y', mt, [line('Qatar', lng.of('QAT')), line('United States', lng.of('USA'), C.accent), line('UAE', lng.of('ARE'), C.s3), line('Nigeria', lng.of('NGA'), C.ok), line('Oman', lng.of('OMN'), C.bad), line('Everyone else', lng.rest, C.ref)], { zero: true, full: true, tipFmt: mt1 }),
          chart('What India paid for liquefied gas', `${CEPII}, listed countries added up`, 'y', usd, [line('Value', bill, C.accent, { type: 'bar' })], { zero: true, full: true, tipFmt: usd1 }),
        ], [box(`Liquefied gas imports in ${lng.year}`, CEPII, lng.tab)]],
      ],
      note: 'One Mtoe is about 1.1 billion cubic metres of gas. Who uses the gas is not charted by year, because the published figures for transport repeat exactly the same number in several years and cannot be right in all of them; the Energy flows page shows each year as published. Monthly gas output, pipelines and city gas networks are not in the ministry\'s open data files. India has no national price of gas to set beside the US one: much of the gas produced at home is sold at a price that the government sets.',
    };
  },
};

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D, U, G;
  try { [D, U, G] = await Promise.all([load('in_oilgas.json'), load('in.json'), load('in_gov.json')]); } catch (e) { root.append(viewHead('Oil and gas', INTRO[sub]), failed('India oil and gas', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Oil and gas', INTRO[sub]));
  const page = PAGES[sub]({ D, s: (id) => S(D, id), u: (id) => S(U, id), g: (id) => S(G, id) }), grids = [];
  root.append(tileRow(page.tiles));
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((x) => x.draw(x0)));
  root.append(controls(rc.node));
  for (const [title, about, specs, extra] of page.groups) {
    const x = chartGrid(specs, rc.x0);
    grids.push(x);
    root.append(...section(title, about, ...[x.node, ...(extra || [])].flatMap((n, i) => (i ? [h('div', { style: 'height:var(--space-md)' }), n] : [n]))));
  }
  const cp = combinePanel(page.groups.flatMap((x) => x[2]), rc.x0, { pick: page.pick });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node)); }
  root.append(note(`${page.note} Sources: Ministry of Petroleum and Natural Gas via data.gov.in, under the Government Open Data License - India; ${RBI}; Ministry of Statistics; CEPII's BACI, under the Etalab Open Licence 2.0.`));
}
