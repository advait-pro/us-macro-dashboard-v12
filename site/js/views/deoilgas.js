// Germany, Oil and gas: output, trade, refining and stocks, and who uses the gas and how much is in store. Data: scripts/de.py (f_oilgas) and de_site.py,
// from Eurostat's monthly and yearly oil and gas statistics. Oil is in million tonnes and gas in terawatt hours.
import { h } from '../charts.js';
import { load, S, T, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, panels, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';

export const SUBS = [['output', 'Output'], ['trade', 'Imports and exports'], ['refining', 'Refining and fuel'], ['gas', 'Who uses the gas'], ['storage', 'Gas in store']];
const ES = 'Eurostat', P0 = pct(0), P1 = pct(1), Y = 365 * 864e5, MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const mt = (v) => `${v.toFixed(0)} Mt`, mt1 = (v) => `${v.toFixed(1)} Mt`, twh = (v) => `${fmt.num(v)} TWh`, twh1 = (v) => `${v.toFixed(1)} TWh`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const minus = (a, b) => combine(a, [b], (x, y) => x - y, 3), plus = (a, b) => combine(a, [b], (x, y) => x + y, 3), share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);
const INTRO = {
  output: 'How much oil and gas Germany gets out of its own ground, and how small a part of its needs that covers.',
  trade: 'What Germany buys and sells in crude oil, fuel and gas, and which countries are at the other end.',
  refining: 'What German refineries make, what drivers, airlines and homes burn, and the oil kept for an emergency.',
  gas: 'Who burns Germany\'s gas, how that has changed since 1990, and how much power stations use each month.',
  storage: 'How much gas lies in Germany\'s underground stores at the end of each month, against the years before.',
};
const box = (...k) => panels(1, h('section', { class: 'panel' }, ...k)), year = (t) => new Date(t).getUTCFullYear();

const PAGES = {
  output(s) {
    const o = rolling(s('OPROD'), 12), g = rolling(s('GPROD'), 12), oy = s('YOPROD'), gy = s('YGPROD'), top = (p) => p.reduce((a, b) => (b[1] > a[1] ? b : a)), pg = top(gy), po = top(oy);
    return {
      tiles: [[g, 'Gas produced', twh, 'last 12 months'], [o, 'Crude oil produced', mt1, 'last 12 months'], [share(g, rolling(s('GUSE'), 12)), 'German gas, share of what is used', P1, 'last 12 months, calculated']],
      pick: [0, 1],
      groups: [
        ['A small and shrinking business', `Since ${year(gy[0][0])} gas output was highest in ${year(pg[0])}, at ${twh(pg[1])}, and oil output in ${year(po[0])}, at ${mt1(po[1])}. In ${year(last(gy)[0])} they were ${P0((1 - last(gy)[1] / pg[1]) * 100)} and ${P0((1 - last(oy)[1] / po[1]) * 100)} lower. Most of the gas comes from Lower Saxony, and much of the oil from one field off the coast of Schleswig-Holstein.`, [
          chart('Gas output, a year', ES, 'y', twh, [line('Natural gas', gy, C.s1, { type: 'bar' })], { full: true, zero: true }),
          chart('Crude oil output, a year', ES, 'y', mt1, [line('Crude oil', oy, C.accent, { type: 'bar' })], { full: true, zero: true, tipFmt: (v) => `${v.toFixed(2)} Mt` }),
          chart('Gas output, a month', ES, 'm', twh, [line('Natural gas', s('GPROD'))], { zero: true, tipFmt: twh1 }),
          chart('Crude oil output, a month', ES, 'm', (v) => `${v.toFixed(2)} Mt`, [line('Crude oil', s('OPROD'), C.accent)], { zero: true }),
        ]],
        ['How much of its needs that covers', 'German output against everything used in the country.', [
          chart('German output, share of what is used, last 12 months', `${ES}, calculated`, 'm', P0, [line('Gas', share(g, rolling(s('GUSE'), 12))), line('Crude oil, share of what refineries process', share(o, rolling(s('OINTAKE'), 12)), C.accent)], { zero: true, tipFmt: P1 }),
        ]],
      ],
      note: 'The monthly gas figures are early ones, and have come out up to a tenth below the yearly total. In several years before 2018 Eurostat\'s yearly gas output is 10% to 20% above other counts, so the fall since then may look a little steeper than it was. A tonne of crude is about seven and a third barrels. Gas is counted by the energy in it, with the heat of the steam included, as on a gas bill. The US page also shows wells, rigs, basins and reserves. For Germany those are in a yearly report from the state geological office in Hanover, and not in these statistics.',
    };
  },
  trade(s, D) {
    const r = (k) => rolling(s(k), 12), P = D.partners, gnet = minus(r('GIMP'), r('GEXP')), when = (w) => fmt.month(T(w));
    const tab = (title, k, f, unit) => { const t = P[k], A = t.rows.filter((x) => x[1] >= (unit === 'TWh' ? 0.5 : 0.05)).slice(0, 8), rest = t.total - A.reduce((a, x) => a + x[1], 0), all = [...A.map(([n, v]) => ({ n, v })), { n: 'Everyone else, or not stated', v: Math.max(0, rest) }].filter((x) => x.v >= 0.05);
      return box(h('div', { class: 'panel-head' }, h('h3', {}, `${title}, 12 months to ${when(t.to)}`), h('span', { class: 'src' }, `${ES}, calculated`)), table([{ label: 'Country', get: (x) => x.n }, { label: unit, num: true, get: (x) => f(x.v) }, { label: 'Share', num: true, get: (x) => P1((x.v / t.total) * 100) }], all)); };
    return {
      tiles: [[r('OIMP'), 'Crude oil bought', mt1, 'last 12 months'], [minus(r('FIMP'), r('FEXP')), 'Fuels and other oil products bought, less sold', mt1, 'last 12 months'], [gnet, 'Gas bought, less sold', twh, 'last 12 months']],
      pick: [0, 2],
      groups: [
        ['Buying', 'Nearly all the oil and gas is imported. Some of the gas flows straight through to the neighbours, so imports less exports is the better measure of what Germany keeps.', [
          chart('Gas bought and sold, last 12 months', `${ES}, calculated`, 'm', twh, [line('Imports', r('GIMP'), C.accent), line('Exports', r('GEXP')), line('Imports less exports', gnet, C.s3)], { zero: true, span: true, tall: true }),
          chart('Gas landed as a liquid at German ports, a month', `${ES}`, 'm', twh, [line('Liquefied gas by ship', s('GLNG'), C.accent)], { zero: true, tipFmt: twh1 }),
          chart('Crude oil bought, a year', ES, 'y', mt, [line('Imports', s('YOIMP'), C.accent, { type: 'bar' })], { full: true, zero: true, tipFmt: mt1 }),
          chart('Fuels and other oil products bought and sold, last 12 months', `${ES}, calculated`, 'm', mt, [line('Imports', r('FIMP'), C.accent), line('Exports', r('FEXP'))], { zero: true, tipFmt: mt1 }),
          chart('Fuels and other oil products bought and sold, a year', ES, 'y', mt, [line('Imports', s('YFIMP'), C.accent), line('Exports', s('YFEXP'))], { full: true, zero: true, tipFmt: mt1 }),
        ]],
        ['Who sells to Germany, and who buys from it', 'Gas is counted by the country the pipe comes in from, and fuel by where it was shipped from. Neither is always where it was produced: the Netherlands and Belgium pass on a lot that arrives at their ports.', [], [tab('Gas imports', 'gasin', (v) => twh(v), 'TWh'), tab('Gas exports', 'gasout', (v) => twh(v), 'TWh'), tab('Crude oil imports', 'oilin', mt1, 'Million tonnes'), tab('Fuel imports', 'fuelin', mt1, 'Million tonnes'), tab('Fuel exports', 'fuelout', mt1, 'Million tonnes')]],
      ],
      note: 'For what these imports cost, and how suppliers have changed since Russia\'s invasion of Ukraine, see the Energy imports page under Balance of payments and trade. The first German port for liquefied gas opened in December 2022; ships that unload in the Netherlands or Belgium are counted as pipeline gas from there.',
    };
  },
  refining(s) {
    const r = (k) => rolling(s(k), 12), gap = (a, b) => share(r(a), r(b)), st = plus(s('STOIL'), s('STFUEL')), days = combine(st, [r('FUSE')], (a, b) => (a / b) * 365, 3);
    return {
      tiles: [[r('OINTAKE'), 'Crude oil processed by refineries', mt1, 'last 12 months'], [r('FUSE'), 'Fuel and other oil products used', mt1, 'last 12 months'], [gap('MJET', 'UJET'), 'Jet fuel made here, % of what is used', P0, 'last 12 months, calculated']],
      pick: [1, 2],
      groups: [
        ['Refineries', 'The oil that goes in, and the main fuels that come out.', [
          chart('Crude oil processed, a year', ES, 'y', mt, [line('Refinery intake', s('YOINTAKE'), C.s1, { type: 'bar' })], { full: true, zero: true, tipFmt: mt1 }),
          chart('What refineries make, last 12 months', `${ES}, calculated`, 'm', mt, [line('Diesel', r('MDIESEL')), line('Petrol', r('MPETROL'), C.accent), line('Heating oil', r('MHEAT'), C.ref), line('Jet fuel', r('MJET'), C.s3)], { zero: true, tipFmt: mt1 }),
        ]],
        ['What gets burned', 'Deliveries to filling stations, airports, farms, factories and homes, with the biofuel that is mixed in.', [
          chart('Fuel used, last 12 months', `${ES}, calculated`, 'm', mt, [line('Diesel', r('UDIESEL')), line('Petrol', r('UPETROL'), C.accent), line('Heating oil', r('UHEAT'), C.ref), line('Jet fuel', r('UJET'), C.s3)], { zero: true, tipFmt: mt1 }),
          chart('Made here, % of what is used', `${ES}, last 12 months, calculated`, 'm', P0, [line('Petrol', gap('MPETROL', 'UPETROL'), C.accent), line('Diesel', gap('MDIESEL', 'UDIESEL')), line('Heating oil', gap('MHEAT', 'UHEAT'), C.ref), line('Jet fuel', gap('MJET', 'UJET'), C.s3)], { zero: true, tipFmt: P1 }),
          chart('All oil products used, a year', `${ES}, worked out from output, trade and stocks`, 'y', mt, [line('Oil products', s('YFUSE'), C.accent)], { full: true, zero: true, tipFmt: mt1 }),
        ]],
        ['In the tanks', 'German law requires oil to be kept for an emergency. Since 1978 a public body, the Petroleum Stockholding Association, has held it.', [
          chart('Oil and fuel in store at the end of the month', `${ES}, inside Germany`, 'm', mt, [line('Crude oil', s('STOIL'), C.accent), line('Finished fuels and other products', s('STFUEL'))], { zero: true, tipFmt: mt1 }),
          chart('Who holds it', `${ES}, inside Germany, calculated`, 'm', mt, [line('Emergency stock of the public body', plus(s('SHOIL'), s('SHFUEL')), C.s3), line('Oil companies', minus(st, plus(s('SHOIL'), s('SHFUEL'))), C.ref)], { zero: true, tipFmt: mt1 }),
          chart('How long the stocks would last', `${ES}, days of use at the pace of the last 12 months, calculated`, 'm', (v) => `${v.toFixed(0)} days`, [line('All oil and fuel in store', days)], {}),
        ]],
      ],
      note: 'Diesel here is the kind for road vehicles. Above 100% Germany makes more of a fuel than it uses and sells the rest. The days in store are a simple division, not the measure used for the international rule on emergency stocks, and part of the stock is held for other countries. The US page also shows refinery capacity by plant and pump prices by region; for pump and heating prices in Germany, see Energy under Economy.',
    };
  },
  gas(s) {
    const U = [['Industry', 'UIND', C.ok], ['Homes', 'URES', C.accent], ['Power and heat plants', 'UPOW', C.s1], ['Shops, offices, farms and public services', 'USERV', C.s3], ['Made into chemicals', 'URAW', C.s4]], use = s('USUM'), t1 = last(use)[0], y1 = year(t1), y0 = year(use[0][0]), tot = last(use)[1];
    const rows = U.map(([n, k]) => { const p = s(k), a = last(p)[1], b = at(p, t1 - Y - 864e5)[1], o = p[0][1]; return { n, v: a, y: (a / b - 1) * 100, d: (a / o - 1) * 100 }; }).sort((a, b) => b.v - a.v);
    rows.push({ n: 'Gas industry, transport and losses', v: last(s('UREST'))[1], y: null, d: null }, { n: 'All users together', v: tot, y: (tot / at(use, t1 - Y - 864e5)[1] - 1) * 100, d: (tot / use[0][1] - 1) * 100 });
    const m = s('GUSE'), avg = (from, to) => { const p = m.filter(([t]) => t >= T(from) && t <= T(to)); return p.reduce((a, q) => a + q[1], 0) / p.length * 12; }, now = last(rolling(m, 12));
    return {
      tiles: [[rolling(m, 12), 'Gas used', twh, 'last 12 months'], [share(s('URES'), use), 'Burned in homes', P0, 'the year'], [share(s('UPOW'), use), 'Burned in power and heat plants', P0, 'the year']],
      groups: [
        ['Who burns it', `In the 12 months to ${fmt.month(now[0])} Germany used ${twh(now[1])}, ${P0(Math.abs((now[1] / avg('2018-01-01', '2021-12-01') - 1) * 100))} ${now[1] < avg('2018-01-01', '2021-12-01') ? 'less' : 'more'} than the yearly average of 2018 to 2021, before Russia cut its deliveries.`, [
          chart('Gas used, by user', `${ES}, yearly energy balance`, 'y', twh, U.map(([n, k, c]) => line(n, s(k), c)), { full: true, zero: true, span: true, tall: true }),
        ], [box(h('div', { class: 'panel-head' }, h('h3', {}, `Gas used, ${y1}`), h('span', { class: 'src' }, `${ES}, calculated`)), table([{ label: '', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => fmt.num(x.v) }, { label: 'Share', num: true, get: (x) => P0((x.v / tot) * 100) }, { label: 'Over a year', num: true, get: (x) => (x.y == null ? '' : sg(x.y, 1)) }, { label: `Since ${y0}`, num: true, get: (x) => (x.d == null ? '' : sg(x.d, 0)) }], rows))]],
        ['Month by month', 'Heating makes winter use several times that of summer.', [
          chart('Gas used, a month', ES, 'm', twh, [line('All users', m, C.accent), line('Power stations', s('GPOWER'))], { zero: true }),
          chart('Gas used, last 12 months', `${ES}, calculated`, 'm', twh, [line('All users', rolling(m, 12), C.accent)], { zero: true }),
        ]],
      ],
      note: `The yearly figures by user include gas made from crops and waste that is pumped into the pipes. The users add up to ${P0((tot / last(s('UALL'))[1] - 1) * 100)} more than the gas counted as supplied in ${y1}, because the two come from different surveys. Both leave out the heat of the steam that burning gas gives off, and the monthly ones include it, as gas bills do. That makes the monthly figures about a tenth higher. Monthly figures by user are not published, apart from power stations.`,
    };
  },
  storage(s) {
    const st = s('GSTOCK'), [t1, v1] = last(st), mo = new Date(t1).getUTCMonth(), same = st.filter(([t]) => new Date(t).getUTCMonth() === mo), before = same.slice(0, -1), avg = before.slice(-5).reduce((a, p) => a + p[1], 0) / Math.min(5, before.length), rank = before.filter((p) => p[1] < v1).length;
    const usual = st.map(([t]) => { const d = new Date(t), v = [1, 2, 3, 4, 5].map((n) => at(st, Date.UTC(d.getUTCFullYear() - n, d.getUTCMonth(), 1))).filter((p, i) => p && p[0] === Date.UTC(d.getUTCFullYear() - 1 - i, d.getUTCMonth(), 1)).map((p) => p[1]); return v.length === 5 ? [t, v.reduce((a, b) => a + b, 0) / 5] : null; }).filter(Boolean);
    const winter = combine(st, [rolling(s('GUSE'), 12)], (a, b) => (a / b) * 365, 3), rows = same.slice().reverse().slice(0, 12).map(([t, v]) => ({ y: year(t), v }));
    return {
      tiles: [[st, 'Gas in store', twh, 'end of month'], [st.map(([t, v]) => { const u = at(usual, t); return u && u[0] === t ? [t, (v / u[1] - 1) * 100] : null; }).filter(Boolean), 'Against the average of the five years before', (v) => sg(v, 0), 'end of month, calculated'], [winter, 'Days of average use in store', (v) => `${v.toFixed(0)} days`, 'end of month, calculated']],
      groups: [
        ['How full the stores are', `At the end of ${MON[mo]} ${year(t1)} there were ${twh(v1)} in store, ${rank === 0 ? `the least for the time of year since the figures begin in ${year(before[0][0])}` : `more than in ${rank} of the ${before.length} years before`}. The average of the five years before was ${twh(avg)}.`, [
          chart('Gas in store at the end of the month', `${ES}, inside Germany; usual level calculated`, 'm', twh, [line('In store', st, C.accent), line('Average of the five years before', usual, C.ref, { dash: true })], { zero: true, span: true, tall: true }),
          chart('Gas put into store or taken out, a month', `${ES}, calculated`, 'm', twh, [line('Put in (above zero) or taken out', st.slice(1).map(([t, v], i) => [t, v - st[i][1]]), C.s1, { type: 'bar' })], { zero: true }),
          chart('Days of average use in store', `${ES}, calculated`, 'm', (v) => `${v.toFixed(0)} days`, [line('Gas in store ÷ average daily use', winter, C.s3)], { zero: true }),
        ], [box(h('div', { class: 'panel-head' }, h('h3', {}, `Gas in store at the end of ${MON[mo]}`), h('span', { class: 'src' }, ES)), table([{ label: 'Year', get: (x) => String(x.y) }, { label: 'TWh', num: true, get: (x) => fmt.num(x.v) }], rows))]],
      ],
      note: 'Stores are filled in summer and emptied in winter, when a cold day can take several times the average use, so the days in store are not how long the gas would last in a cold spell. Imports keep arriving in winter too. The figures come about two months late. The gas industry\'s own trade body publishes daily levels; these are the official monthly ones.',
    };
  },
};

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D;
  try { D = await load('de_oilgas.json'); } catch (e) { root.append(viewHead('Oil and gas', INTRO[sub]), failed('German oil and gas', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Oil and gas', [INTRO[sub], ...(sub === 'trade' ? [' For the bill, see ', h('a', { href: '#de-external?s=energy' }, 'Energy imports'), '.'] : [])]));
  const page = PAGES[sub]((id) => S(D, id), D), grids = [];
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
  root.append(note(`${page.note} Source: Eurostat, monthly and yearly energy statistics.`));
}
