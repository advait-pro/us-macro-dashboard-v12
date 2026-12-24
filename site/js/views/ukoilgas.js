// United Kingdom, Oil and gas: North Sea output, trade, refining and fuel, and who uses the gas. Data: scripts/uk_oilgas.py, from Energy Trends.
// Oil is stored in thousand tonnes and shown in million tonnes; gas is stored in gigawatt hours and shown in terawatt hours.
import { h } from '../charts.js';
import { load, S, T, yoy, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, panels, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';

export const SUBS = [['output', 'North Sea output'], ['trade', 'Imports and exports'], ['refining', 'Refining and fuel'], ['gas', 'Who uses the gas']];
const ET = 'Energy Trends', OLD = 'Historical energy tables', P0 = pct(0), P1 = pct(1), Y = 365 * 864e5;
const mt = (v) => `${v.toFixed(0)} Mt`, mt1 = (v) => `${v.toFixed(1)} Mt`, twh = (v) => `${fmt.num(v)} TWh`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const add = (a, b) => a + b, minus = (a, b) => combine(a, [b], (x, y) => x - y, 3), share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);
const INTRO = {
  output: 'How much oil and gas the UK gets out of the ground, nearly all of it from under the North Sea, and how far that has fallen since the peak.',
  trade: 'What the UK buys and sells in oil, fuel and gas, and which countries are at the other end.',
  refining: 'What British refineries make, what drivers, airlines and homes burn, and how much of it now has to be bought in ready made.',
  gas: 'How much gas the UK burns, who burns it, and how much of it comes from abroad.',
};
const box = (...k) => panels(1, h('section', { class: 'panel' }, ...k));

const PAGES = {
  output(s) {
    const o12 = rolling(s('CRUDE'), 12), g12 = rolling(s('GAS'), 12), oy = s('CRUDEY'), gy = s('GASY'), top = (p) => p.reduce((a, b) => (b[1] > a[1] ? b : a)), po = top(oy), pg = top(gy), yr = (p) => new Date(p[0]).getUTCFullYear();
    return {
      tiles: [[o12, 'Oil produced', mt1, 'last 12 months'], [g12, 'Gas produced', twh, 'last 12 months'], [share(g12, rolling(combine(s('GAS'), [s('GASIN'), s('GASOUT')], (a, b, c) => a + b - c, 3), 12)), 'UK gas, share of what is available', P0, 'last 12 months, calculated']],
      pick: [2, 3],
      groups: [
        ['From nothing to a flood, and back', `Oil output peaked in ${yr(po)} at ${mt(po[1])} a year and gas in ${yr(pg)} at ${twh(pg[1])}. In ${yr(last(oy))} they were ${P0((1 - last(oy)[1] / po[1]) * 100)} and ${P0((1 - last(gy)[1] / pg[1]) * 100)} lower.`, [
          chart('Oil output, a year', OLD, 'y', mt, [line('Crude oil and natural gas liquids', oy, C.accent, { type: 'bar' })], { full: true, zero: true, tipFmt: mt1 }),
          chart('Gas output, a year', OLD, 'y', twh, [line('Natural gas', gy, C.s1, { type: 'bar' })], { full: true, zero: true }),
        ]],
        ['Month by month', 'Output dips most summers, when platforms stop for repairs.', [
          chart('Oil output, a month', ET, 'm', mt1, [line('Crude oil and natural gas liquids', s('CRUDE'), C.accent)], { zero: true, tipFmt: (v) => `${v.toFixed(2)} Mt` }),
          chart('Gas output, a month', ET, 'm', twh, [line('Natural gas', s('GAS'))], { zero: true }),
          chart('Output over the last 12 months, year over year', `${ET}, calculated`, 'm', P0, [line('Oil', yoy(o12), C.accent), line('Gas', yoy(g12))], { zero: true, tipFmt: P1 }),
          chart('Gas made from waste and crops, a month', `${ET}, put into the gas grid`, 'm', (v) => `${v.toFixed(1)} TWh`, [line('Biomethane', s('BIOGAS'), C.ok)], { zero: true, tipFmt: (v) => `${v.toFixed(2)} TWh` }),
        ]],
      ],
      note: 'Oil is counted in tonnes in the UK; a tonne of crude is about seven and a half barrels. Oil here is crude oil and the liquids that come up with gas, onshore and offshore. Gas is counted by the energy in it: a terawatt hour is a billion kilowatt hours, and a typical British home uses about 11,500 kilowatt hours a year. The US page also shows wells, drilling rigs, basins, decline curves and a map of pipelines. The regulator, the North Sea Transition Authority, publishes wells and fields separately, and they are not on this page yet.',
    };
  },
  trade(s, D) {
    const net = minus(rolling(combine(s('CRUDEIN'), [s('FEEDIN')], add, 3), 12), rolling(combine(s('CRUDEOUT'), [s('FEEDOUT')], add, 3), 12)), fuel = minus(rolling(s('FUELIN'), 12), rolling(s('FUELOUT'), 12)), gas = minus(rolling(s('GASIN'), 12), rolling(s('GASOUT'), 12));
    const days = s('LNG').map((p) => p[0]), to = new Map(Object.entries(D.lng).map(([n, o]) => [n, days.map((t) => [t, (o[new Date(t).toISOString().slice(0, 10)] || 0) / 1000])]));
    const got = [...to].map(([n, p]) => [n, rolling(p, 12)]).sort((a, b) => last(b[1])[1] - last(a[1])[1]), main = got.slice(0, 3), rest = got.slice(3).map((x) => x[1]), others = rest[0].map((p, i) => [p[0], rest.reduce((a, q) => a + q[i][1], 0)]);
    const when = fmt.month(T(D.from.to));
    const list = (w, k) => { const A = Object.entries(D[w].by).filter(([n, o]) => o.last && !/^Total|^Other/.test(n)).map(([n, o]) => ({ n: n.replace(", People's Republic of", ''), v: o.last[k] / 1000 })).filter((r) => r.v >= 0.05).sort((a, b) => b.v - a.v).slice(0, 8), t = D[w].by[w === 'from' ? 'Total imports' : 'Total exports'].last[k] / 1000; return { A, t }; };
    const tab = (title, w, k) => { const { A, t } = list(w, k), all = [...A, { n: 'Everyone else', v: t - A.reduce((a, r) => a + r.v, 0) }]; return box(h('div', { class: 'panel-head' }, h('h3', {}, `${title}, 12 months to ${when}`), h('span', { class: 'src' }, ET)), table([{ label: 'Country', get: (r) => r.n }, { label: 'Million tonnes', num: true, get: (r) => r.v.toFixed(1) }, { label: 'Share', num: true, get: (r) => P0((r.v / t) * 100) }], all)); };
    return {
      tiles: [[net, 'Crude oil bought, less sold', mt1, 'last 12 months'], [fuel, 'Petrol, diesel and other fuel bought, less sold', mt1, 'last 12 months'], [gas, 'Gas bought, less sold', twh, 'last 12 months']],
      pick: [2, 3],
      groups: [
        ['Buying more than it sells', 'Above zero the UK buys more than it sells. It was a seller of both oil and gas around 2000.', [
          chart('Crude oil: imports less exports, a year', `${OLD}, calculated`, 'y', mt, [line('Imports less exports', minus(s('CRUDEINY'), s('CRUDEOUTY')), C.accent, { type: 'bar' })], { full: true, zero: true, tipFmt: mt1 }),
          chart('Gas: imports less exports, last 12 months', `${ET}, calculated`, 'm', twh, [line('Imports less exports', gas)], { full: true, zero: true }),
          chart('Crude oil bought and sold, last 12 months', `${ET}, calculated`, 'm', mt, [line('Imports', rolling(s('CRUDEIN'), 12), C.accent), line('Exports', rolling(s('CRUDEOUT'), 12))], { zero: true, tipFmt: mt1 }),
          chart('Fuels bought and sold, last 12 months', `${ET}, calculated`, 'm', mt, [line('Imports', rolling(s('FUELIN'), 12), C.accent), line('Exports', rolling(s('FUELOUT'), 12))], { zero: true, tipFmt: mt1 }),
        ]],
        ['Where the gas comes from', 'Most comes by pipe from Norway. The rest arrives by ship as a liquid at −162 °C. Pipes to Belgium and the Netherlands work in both directions.', [
          chart('Gas imports by route, last 12 months', `${ET}, calculated`, 'm', twh, [line('Pipes from Norway', rolling(s('NORPIPE'), 12)), line('Ships (LNG)', rolling(s('LNG'), 12), C.accent), line('Pipes from Belgium and the Netherlands', rolling(combine(s('BELPIPE'), [s('NLPIPE')], add, 3), 12), C.s3)], { zero: true, span: true, tall: true }),
          chart('Gas by ship: who sends it, last 12 months', `${ET}, calculated`, 'm', twh, [...main.map(([n, p], i) => line(n === 'USA' ? 'United States' : n, p, [C.accent, C.s1, C.s3][i])), line('Everyone else', others, C.ref)], { zero: true }),
          chart('Gas exports by route, last 12 months', `${ET}, calculated`, 'm', twh, [line('To Ireland', rolling(s('OUTIE'), 12), C.ok), line('To Belgium', rolling(s('OUTBE'), 12)), line('To the Netherlands', rolling(s('OUTNL'), 12), C.s3)], { zero: true }),
        ]],
        ['Who sells the UK its oil, and who buys it', 'Crude oil first, then finished fuels such as diesel and jet fuel.', [], [tab('Crude oil imports', 'from', 0), tab('Fuel imports', 'from', 1), tab('Crude oil exports', 'to', 0), tab('Fuel exports', 'to', 1)]],
      ],
      note: 'Trade by country starts in 2018. The Netherlands is high on several lists because Rotterdam is a hub: fuel is recorded by where it was shipped from or to, which may not be where it was made or burned. Gas trade is counted by physical flow only from 2000, and shipments of liquefied gas by cargo from 2016, so there are small breaks in those years. The UK sells much of its own crude and buys other kinds, because its refineries were built for a different mix. The US page also shows the price of exported gas and export terminals; the UK has no plant that turns gas into liquid for export.',
    };
  },
  refining(s) {
    const r = (k) => rolling(s(k), 12), gap = (a, b) => share(r(a), r(b));
    return {
      tiles: [[r('THROUGH'), 'Oil processed by refineries', mt1, 'last 12 months'], [r('USED'), 'Fuel and other oil products used', mt1, 'last 12 months'], [gap('MADEJET', 'USEJET'), 'Jet fuel made here, % of what is used', P0, 'last 12 months, calculated']],
      pick: [1, 2],
      groups: [
        ['Refineries', 'The oil that goes in, and the main fuels that come out.', [
          chart('Oil processed, a year', OLD, 'y', mt, [line('Refinery throughput', s('THROUGHY'), C.s1, { type: 'bar' })], { full: true, zero: true, tipFmt: mt1 }),
          chart('What refineries make, last 12 months', `${ET}, calculated`, 'm', mt, [line('Petrol', r('MADEPETROL'), C.accent), line('Diesel for road use', r('MADEDIESEL')), line('Jet fuel', r('MADEJET'), C.s3), line('Fuel oil', r('MADEFUELOIL'), C.ref)], { zero: true, tipFmt: mt1 }),
        ]],
        ['What gets burned', 'Deliveries to filling stations, airports, farms, factories and homes.', [
          chart('Petrol, diesel and jet fuel used, last 12 months', `${ET}, calculated`, 'm', mt, [line('Diesel for road use', r('USEDIESEL')), line('Jet fuel', r('USEJET'), C.s3), line('Petrol', r('USEPETROL'), C.accent)], { zero: true, tipFmt: mt1 }),
          chart('Made here, % of what is used', `${ET}, last 12 months, calculated`, 'm', P0, [line('Petrol', gap('MADEPETROL', 'USEPETROL'), C.accent), line('Diesel for road use', gap('MADEDIESEL', 'USEDIESEL')), line('Jet fuel', gap('MADEJET', 'USEJET'), C.s3)], { zero: true, tipFmt: P1 }),
        ]],
        ['In the tanks', 'Oil and fuel held at refineries, terminals and by companies for the UK, some of it abroad. Until the end of 2020 the EU\'s rules made UK companies hold more; those rules stopped applying on January 1, 2021.', [
          chart('Stocks at the end of the month', ET, 'm', mt1, [line('Crude oil and part-refined oil', s('STOCKOIL'), C.accent), line('Finished fuels', s('STOCKFUEL'))], { zero: true, tipFmt: mt1 }),
          chart('How long the stocks would last', `${ET}, days of use at the pace of the last 12 months, calculated`, 'm', (v) => `${v.toFixed(0)} days`, [line('All oil and fuel in stock', combine(s('STOCKALL'), [r('USED')], (a, b) => (a / b) * 365, 3))], {}),
        ]],
      ],
      note: 'Road diesel is the kind sold at filling stations. Red diesel, for farms, trains and building sites, is left out of the charts by fuel. Above 100% the UK makes more of a fuel than it uses and sells the rest. The days of stock are a simple division, not the measure used for the international rule on emergency stocks, which is based on net imports. The US page also shows each refinery, its capacity and how full it runs; the UK tables give no capacity by month.',
    };
  },
  gas(s) {
    const all = combine(s('GAS'), [s('GASIN'), s('GASOUT')], (a, b, c) => a + b - c, 3), r = (k) => rolling(s(k), 12), use = r('GASDEMAND'), end = last(use)[0], yr = `12 months to ${fmt.month(end)}`;
    const rows = [['Homes', 'GASHOMES'], ['Power stations', 'GASPOWER'], ['Shops, offices and public services', 'GASSERV'], ['Industry', 'GASIND']].map(([n, k]) => { const p = r(k), a = last(p), b = at(p, a[0] - Y); return { n, v: a[1], y: b ? (a[1] / b[1] - 1) * 100 : null }; }).sort((a, b) => b.v - a.v);
    const tot = last(use)[1], was = at(use, end - Y); rows.push({ n: 'Oil and gas companies, losses and other', v: tot - rows.reduce((a, x) => a + x.v, 0), y: null }, { n: 'All gas used', v: tot, y: was ? (tot / was[1] - 1) * 100 : null });
    return {
      tiles: [[use, 'Gas used', twh, 'last 12 months'], [share(r('GASHOMES'), use), 'Burned in homes', P0, 'last 12 months'], [share(minus(r('GASIN'), r('GASOUT')), rolling(all, 12)), 'Net imports, share of what is available', P0, 'last 12 months, calculated']],
      groups: [
        ['Who burns it', 'Homes use most of theirs in winter, for heating. Power stations fill in when the wind drops.', [
          chart('Gas used, a month', ET, 'm', twh, [line('Homes', s('GASHOMES'), C.accent), line('Power stations', s('GASPOWER')), line('Shops, offices and public services', s('GASSERV'), C.s3), line('Industry', s('GASIND'), C.ok)], { zero: true, span: true, tall: true, full: true }),
        ], [box(h('div', { class: 'panel-head' }, h('h3', {}, `Gas used, ${yr}`), h('span', { class: 'src' }, `${ET}, calculated`)), table([{ label: '', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => fmt.num(x.v) }, { label: 'Share', num: true, get: (x) => P0((x.v / tot) * 100) }, { label: 'Over a year', num: true, get: (x) => (x.y == null ? '' : sg(x.y, 1)) }], rows))]],
        ['How much is home grown', 'What is available is UK output plus imports less exports.', [
          chart('Gas available in the UK, last 12 months', `${ET}, calculated`, 'm', twh, [line('Available', rolling(all, 12)), line('Produced in the UK', r('GAS'), C.accent)], { zero: true }),
          chart('Net imports, share of what is available', `${ET}, last 12 months, calculated`, 'm', P0, [line('Bought from abroad', share(minus(r('GASIN'), r('GASOUT')), rolling(all, 12)), C.accent)], { zero: true, tipFmt: P1 }),
          chart('Gas output, imports and exports, a year', OLD, 'y', twh, [line('Produced in the UK', s('GASY'), C.accent), line('Imports', s('GASINY')), line('Exports', s('GASOUTY'), C.s3)], { full: true, zero: true, span: true }),
        ]],
      ],
      note: 'Monthly figures by kind of user start in 2023 and the government still calls them statistics in development. Gas taken into or out of storage is not counted in what is available, so one month can differ from what was used. The UK has little gas storage. The US page also shows basins, wells and prices along the futures curve; UK wholesale prices are on the Economy page under Energy bills.',
    };
  },
};

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D;
  try { D = await load('uk_oilgas.json'); } catch (e) { root.append(viewHead('Oil and gas', INTRO[sub]), failed('UK oil and gas', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Oil and gas', INTRO[sub]));
  const page = PAGES[sub]((id) => S(D, id, 1e-3), D), grids = [];
  root.append(tileRow(page.tiles));
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  for (const [title, about, specs, extra] of page.groups) {
    const g = specs.length ? chartGrid(specs, rc.x0) : null;
    if (g) grids.push(g);
    root.append(...section(title, about, ...[g?.node, ...(extra || [])].filter(Boolean).flatMap((n, i) => (i ? [h('div', { style: 'height:var(--space-md)' }), n] : [n]))));
  }
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick || [0, 1] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node)); }
  root.append(note(`${page.note} Source: Department for Energy Security and Net Zero, under the Open Government Licence.`));
}
