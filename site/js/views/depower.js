// Germany, Power and utilities: how electricity is made month by month, what has been built, trade with the neighbours, who uses it and what it costs.
// Data: scripts/de.py (f_power) and de_site.py, from Eurostat, which carries the figures of the Federal Statistical Office and the Federal Network Agency.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load, S, T, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, panel, panels, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';

export const SUBS = [['made', 'How it is made'], ['capacity', 'What has been built'], ['trade', 'Trade with neighbours'], ['use', 'Who uses it'], ['prices', 'Prices']];
const ES = 'Eurostat', P0 = pct(0), P1 = pct(1), Y = 365 * 864e5;
const twh = (v) => `${fmt.num(v)} TWh`, twh1 = (v) => `${v.toFixed(1)} TWh`, gw = (v) => `${v.toFixed(0)} GW`, gw1 = (v) => `${v.toFixed(1)} GW`, ct = (v) => `${v.toFixed(0)}¢`, ct1 = (v) => `${v.toFixed(1)}¢`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const sum = (...ps) => combine(ps[0], ps.slice(1), (...v) => v.reduce((a, b) => a + b, 0), 6), minus = (a, b) => combine(a, [b], (x, y) => x - y, 6), share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 6);
const year = (t) => new Date(t).getUTCFullYear(), first = (p) => p[0][1], val = (p) => last(p)[1];
const box = (title, src, ...k) => panels(1, h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, title), h('span', { class: 'src' }, src)), ...k));
const NAMES = { AT: 'Austria', CH: 'Switzerland', CZ: 'Czechia', DK: 'Denmark', FR: 'France', LU: 'Luxembourg', NL: 'Netherlands', PL: 'Poland', SE: 'Sweden', DE: 'Germany', BE: 'Belgium', IT: 'Italy', ES: 'Spain', EU: 'European Union' };
const INTRO = {
  made: 'Where Germany\'s electricity comes from, month by month, and how the winter and summer halves of the year fit together.',
  capacity: 'What Germany could make if everything ran at once: wind, sun, coal, gas and the last reactors, year by year, and how hard each kind works.',
  trade: 'How much power Germany buys from and sells to its neighbours, and which way it flows.',
  use: 'Who uses Germany\'s electricity: homes, shops and offices, factories and transport, and which industries take the most.',
  prices: 'What homes and factories pay for a kilowatt-hour, what is in the price, and how it compares with other countries.',
};
const bars = (title, src, cats, series, yFmt, label, more = {}) => {
  const p = panel(title, src);
  if (series.length > 1) p.head.after(legend(series.map((x) => ({ ...x, box: true }))));
  if (more.tall) p.body.classList.add('tall');
  requestAnimationFrame(() => barChart(p.body, { cats, series, yFmt, label, ...more }));
  return panels(1, p.node);
};

const PAGES = {
  made(s) {
    const y = (k) => s(`Y${k}`), all = y('ALL'), clean = sum(y('WIND'), y('SUN'), y('WATER'), y('BIO')), KIND = [['WIND', 'Wind', C.ok], ['SUN', 'Sun', C.accent], ['COAL', 'Coal', C.ref], ['GAS', 'Gas', C.s1], ['NUC', 'Nuclear', C.s4], ['BIO', 'Biogas, wood and waste', C.s3]];
    const [t1, total] = last(all), y1 = year(t1), Y5 = Date.UTC(y1 - 5, 0, 1), from = Date.UTC(2000, 0, 1), cut = (p) => p.filter(([t]) => t >= from), named = sum(...KIND.map(([k]) => y(k)), y('WATER'), y('STORE'));
    const rows = [...KIND.map(([k, n]) => [n, y(k)]), ['Water', y('WATER')], ['Given back by pumped storage', y('STORE')], ['Works\' gases, oil and the rest', minus(all, named)]].map(([n, p]) => ({ n, v: at(p, t1)[1], b: at(p, Y5)[1] })).sort((a, b) => b.v - a.v);
    rows.push({ n: 'All sources', v: total, b: at(all, Y5)[1] });
    const m = s('MSUN'), w = sum(s('MLAND'), s('MSEA')), grid = s('MALL'), mean = (p, months) => { const q = p.slice(-36).filter(([t]) => months.includes(new Date(t).getUTCMonth())); return q.reduce((a, x) => a + x[1], 0) / q.length; };
    const W = [11, 0, 1], U = [5, 6, 7], best = share(sum(w, m), grid).slice(-12).sort((a, b) => b[1] - a[1]), low = best[best.length - 1], top = all.reduce((a, b) => (b[1] > a[1] ? b : a));
    return {
      tiles: [[all, 'Electricity made', twh, 'the year'], [share(clean, all), 'From wind, sun, water, plants and waste', P1, 'the year, calculated'], [share(y('WIND'), all), 'From wind', P1, 'the year, calculated'], [share(y('SUN'), all), 'From the sun', P1, 'the year, calculated'], [share(y('COAL'), all), 'From coal', P1, 'the year, calculated'], [share(y('GAS'), all), 'From gas', P1, 'the year, calculated']],
      points: [
        `Over the last three years wind made ${twh1(mean(w, W))} in an average winter month and ${twh1(mean(w, U))} in a summer one. The sun did the opposite: ${twh1(mean(m, W))} and ${twh1(mean(m, U))}. Together they are steadier than either alone.`,
        `In the last 12 months wind and sun made the largest share of the power in the public grid in ${fmt.month(best[0][0])}, at ${P0(best[0][1])}, and the smallest in ${fmt.month(low[0])}, at ${P0(low[1])}. The rest has to come from somewhere every hour, which is what coal and gas plants and the neighbours are for.`,
        `Germany made ${twh(total)} of electricity in ${y1}, ${P0(Math.max(0, 1 - total / top[1]) * 100)} less than in ${year(top[0])}, the highest year since these figures begin in ${year(all[0][0])}.`,
      ],
      groups: [
        ['Year by year', 'Everything that is made, small plants and factories\' own power stations included.', [
          chart('Electricity made, by source', ES, 'y', twh, KIND.map(([k, n, c]) => line(n, cut(y(k)), c)), { full: true, zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Coal and gas against wind and sun, share of all', `${ES}, calculated`, 'y', P0, [line('Wind and sun', cut(share(sum(y('WIND'), y('SUN')), all)), C.ok), line('Coal and gas', cut(share(sum(y('COAL'), y('GAS')), all)), C.ref)], { full: true, zero: true, tipFmt: P1 }),
          chart('All electricity made', ES, 'y', twh, [line('All sources', all, C.accent)], { full: true, zero: true, tipFmt: twh1 }),
        ], [box(`Where it came from, ${y1}`, `${ES}, calculated`, table([{ label: 'Source', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => x.v.toFixed(1) }, { label: 'Share', num: true, get: (x) => P1((x.v / total) * 100) }, { label: `In ${y1 - 5}, TWh`, num: true, get: (x) => x.b.toFixed(1) }], rows))]],
        ['Month by month', 'Power fed into the public grid, which is about nine-tenths of the whole. Wind is strongest in winter and the sun in summer.', [
          chart('Wind and sun, a month', ES, 'm', twh, [line('Wind, on land and at sea', w, C.ok), line('Sun', m, C.accent)], { zero: true, tipFmt: twh1 }),
          chart('Coal and gas, a month', `${ES}, public grid only`, 'm', twh, [line('Coal', s('MCOAL'), C.ref), line('Gas', s('MGAS'))], { zero: true, tipFmt: twh1 }),
          chart('Wind and sun, share of the month\'s power', `${ES}, public grid only, calculated`, 'm', P0, [line('Wind and sun', share(sum(w, m), grid), C.ok)], { zero: true, span: true, tipFmt: P1 }),
        ]],
      ],
      pick: [0, 1],
      note: 'The yearly figures count everything the plants generate, before what they use themselves, as on the Energy flows page. The monthly ones, which begin in 2017, count only what is fed into the public grid. They leave out most small biogas plants and the power that factories make for themselves, so they are used here for the seasons and not for the totals. Coal leaves out the gases of steelworks and coke ovens.',
    };
  },
  capacity(s) {
    const c = (k) => s(`C${k}`), sun = c('SUN'), windAll = sum(c('LAND'), c('SEA')), y1 = year(last(sun)[0]), add = (p) => p.slice(1).map(([t, v], i) => [t, v - p[i][1]]), a = add(sun), ab = add(windAll);
    const full = (k, y) => at(s(`Y${k}`), Date.UTC(y, 0, 1))[1], cap = (k, y) => at(c(k), Date.UTC(y, 0, 1))[1];
    const load1 = (k) => (full(k, y1) * 1000) / (((cap(k, y1) + cap(k, y1 - 1)) / 2) * (y1 % 4 ? 8760 : 8784)) * 100;
    const rows = [['LAND', 'Wind on land'], ['SEA', 'Wind at sea'], ['SUN', 'Sun'], ['COAL', 'Coal'], ['GAS', 'Gas']].map(([k, n]) => ({ n, gw: val(c(k)), twh: full(k, y1), l: load1(k), was: at(c(k), Date.UTC(2018, 0, 1))[1] }));
    const rowOf = (n) => rows.find((x) => x.n === n), ys = sun.map(([t]) => year(t)).filter((y) => y > 2010);
    return {
      tiles: [[sun, 'Solar panels', gw, 'end of the year'], [c('LAND'), 'Wind on land', gw, 'end of the year'], [c('SEA'), 'Wind at sea', gw1, 'end of the year'], [c('COAL'), 'Coal', gw, 'end of the year'], [c('GAS'), 'Gas', gw, 'end of the year'], [c('WATER'), 'Water, pumped storage included', gw, 'end of the year']],
      points: [
        `Germany added ${gw1(val(a))} of solar panels in ${y1} and ${gw1(val(ab))} of wind turbines, after taking off those that were shut down.`,
        `A gigawatt is not worth the same everywhere. In ${y1} the average turbine at sea made ${P0(rowOf('Wind at sea').l)} of what it could have made running flat out all year, one on land ${P0(rowOf('Wind on land').l)}, and a solar panel ${P0(rowOf('Sun').l)}.`,
        `Coal plants made ${P0(rowOf('Coal').l)} of what they could have, and gas plants ${P0(rowOf('Gas').l)}. That is mostly by choice: they are switched on when wind and sun fall short or the price is high enough.`,
      ],
      groups: [
        ['Year by year', 'The most each kind of plant could make at one moment, at the end of the year.', [
          chart('Capacity by source', `${ES}, end of the year`, 'y', gw, [line('Sun', sun, C.accent), line('Wind on land', c('LAND'), C.ok), line('Wind at sea', c('SEA'), C.s3), line('Coal', c('COAL'), C.ref), line('Gas', c('GAS')), line('Nuclear', c('NUC'), C.s4)], { full: true, zero: true, span: true, tall: true, tipFmt: gw1 }),
        ], [bars('Added in the year, less what was shut down', `${ES}, calculated`, ys, [{ name: 'Sun', color: C.accent, values: Object.fromEntries(a.map(([t, v]) => [year(t), v])) }, { name: 'Wind', color: C.ok, values: Object.fromEntries(ab.map(([t, v]) => [year(t), v])) }], gw1, 'Solar and wind capacity added each year'),
          box(`How hard each kind works, ${y1}`, `${ES}, calculated`, table([{ label: 'Source', get: (x) => x.n }, { label: 'Capacity, GW', num: true, get: (x) => x.gw.toFixed(1) }, { label: 'In 2018, GW', num: true, get: (x) => x.was.toFixed(1) }, { label: 'Made, TWh', num: true, get: (x) => x.twh.toFixed(1) }, { label: 'Share of the most it could have made', num: true, get: (x) => P0(x.l) }], rows))]],
        ['Whose roof', 'Solar panels by the size of the installation. Those up to 30 kilowatts are mostly on houses.', [
          chart('Solar panels by size', `${ES}, end of the year`, 'y', gw, [line('Up to 30 kW, mostly houses', s('SROOF'), C.accent), line('30 kW to 1 MW, mostly barns, shops and factories', s('SBARN')), line('Over 1 MW, mostly fields', s('SFIELD'), C.ok)], { full: true, zero: true, tipFmt: gw1 }),
        ]],
      ],
      note: 'Eurostat still counts the last three reactors at the end of 2023, though they stopped in April of that year. Coal and gas were not filed apart before 2018. Solar is given by the rating of the panels throughout; since 2022 Eurostat\'s own headline uses the smaller rating of the box that feeds the grid. The share a plant made is worked out from its output and the average of its capacity at the start and end of the year. Output is counted before the plants\' own use, which flatters coal by a point or two. The US page also maps every plant and lists those being planned; neither is on this page yet.',
    };
  },
  trade(s, D) {
    const r = (k) => rolling(s(k), 12), net = minus(r('MIN'), r('MOUT')), T0 = D.trade, ys = Object.keys(T0.in).filter((y) => T0.out[y]).sort(), y1 = ys[ys.length - 1];
    const whole = (k) => ys.map((y) => [Date.UTC(+y, 0, 1), T0[k][y].TOTAL]), who = Object.keys(NAMES).filter((c) => (T0.in[y1][c] || 0) + (T0.out[y1][c] || 0) > 0.05);
    const rows = who.map((c) => ({ n: NAMES[c], i: T0.in[y1][c] || 0, o: T0.out[y1][c] || 0 })), rest = (k) => T0[k][y1].TOTAL - rows.reduce((q, x) => q + x[k === 'in' ? 'i' : 'o'], 0);
    rows.sort((a, b) => b.i + b.o - a.i - a.o); rows.push({ n: 'Not named (Switzerland, Denmark and others)', i: rest('in'), o: rest('out') }, { n: 'All together', i: T0.in[y1].TOTAL, o: T0.out[y1].TOTAL });
    const flip = net.findIndex(([, v], i) => v > 0 && net.slice(i).every((p) => p[1] > 0)), nv = val(net), mnet = minus(s('MIN'), s('MOUT')), sm = mnet.slice(-12), top = sm.reduce((a, b) => (b[1] > a[1] ? b : a)), low = sm.reduce((a, b) => (b[1] < a[1] ? b : a)), way = (v) => `${v < 0 ? 'sold' : 'bought'} ${twh1(Math.abs(v))} more than it ${v < 0 ? 'bought' : 'sold'}`;
    return {
      tiles: [[r('MIN'), 'Power bought', twh, 'last 12 months'], [r('MOUT'), 'Power sold', twh, 'last 12 months'], [net, 'Bought, less sold', twh, 'last 12 months, calculated']],
      pick: [0, 2],
      points: [
        ...(flip > 0 ? [`Germany used to sell more power than it bought. Counting twelve months at a time, that turned round in ${fmt.month(net[flip][0])}, ${year(net[flip][0]) === 2023 ? 'a few months after the last reactors closed' : 'counted to the end of that month'}.`] : []),
        `In the 12 months to ${fmt.month(last(net)[0])} it ${way(nv)}. Buying doesn't mean that Germany couldn't have made it: power is bought when a neighbour's is cheaper at that hour.`,
        `The balance moves with the seasons. In ${fmt.month(top[0])} Germany ${way(top[1])}; in ${fmt.month(low[0])} it ${way(low[1])}.`,
      ],
      groups: [
        ['In and out', 'Power crosses the borders every hour, in both directions.', [
          chart('Power bought and sold, last 12 months', `${ES}, calculated`, 'm', twh, [line('Bought', r('MIN'), C.accent), line('Sold', r('MOUT')), line('Bought, less sold', net, C.s3)], { zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Bought, less sold, a month', `${ES}, calculated`, 'm', twh, [line('Bought (above zero) or sold, net', mnet, C.s1, { type: 'bar' })], { zero: true, tipFmt: twh1 }),
          chart('Power bought and sold, a year', ES, 'y', twh, [line('Bought', whole('in'), C.accent), line('Sold', whole('out'))], { full: true, zero: true, tipFmt: twh1 }),
        ], [box(`Neighbour by neighbour, ${y1}`, ES, table([{ label: 'Country', get: (x) => x.n }, { label: 'Bought from, TWh', num: true, get: (x) => x.i.toFixed(1) }, { label: 'Sold to, TWh', num: true, get: (x) => x.o.toFixed(1) }, { label: 'Bought, less sold', num: true, get: (x) => sg1(x.i - x.o) }], rows))]],
      ],
      note: 'These are flows over the wires, counted at the border. Some of the power only passes through: it goes in from one neighbour and out to the next. Since 2013 the table has not named several of the countries, so they appear only in the total.',
    };
  },
  use(s) {
    const U = [['HOME', 'Homes', C.accent], ['INDUSTRY', 'Industry', C.s1], ['SHOP', 'Shops, offices and public services', C.s3], ['MOVE', 'Trains, trams and cars', C.ok]], tot = sum(...U.map(([k]) => s(`U${k}`))), y1 = year(last(tot)[0]);
    const B = [['CHEM', 'Chemicals and medicines'], ['ENGINEER', 'Machinery and electrical goods'], ['METAL', 'Iron and steel'], ['FOOD', 'Food and drink'], ['PAPER', 'Paper and printing'], ['CARS', 'Cars, trains and aircraft'], ['GLASS', 'Glass, cement and ceramics'], ['OTHERMETAL', 'Aluminium and other metals']], ind = s('UINDUSTRY'), t1 = Date.UTC(y1, 0, 1), i1 = at(ind, t1)[1], b0 = 2015, t0 = Date.UTC(b0, 0, 1);
    const rows = B.map(([k, n]) => ({ n, v: at(s(`U${k}`), t1)[1], b: at(s(`U${k}`), t0)[1] })).sort((a, b) => b.v - a.v), others = (t) => at(ind, t)[1] - B.reduce((q, [k]) => q + at(s(`U${k}`), t)[1], 0);
    rows.push({ n: 'All other industry', v: others(t1), b: others(t0) }, { n: 'All industry', v: i1, b: at(ind, t0)[1] });
    const road = s('UROAD').filter(([, v]) => v > 0), ch = (k) => (at(s(`U${k}`), t1)[1] / at(s(`U${k}`), Date.UTC(2010, 0, 1))[1] - 1) * 100, mv = (v) => `${v < 0 ? 'fell' : 'rose'} by ${P0(Math.abs(v))}`;
    return {
      tiles: [...U.map(([k, n]) => [s(`U${k}`), n, twh, 'the year']), [road, 'Cars, vans, lorries and buses alone', twh1, 'the year'], [share(s('ULOST'), sum(tot, s('ULOST'))), 'Lost in the wires', P1, 'the year, calculated']],
      points: [
        `Between 2010 and ${y1} industry's use of electricity ${mv(ch('INDUSTRY'))} and that of homes ${mv(ch('HOME'))}.`,
        `Electric cars, vans and buses used ${twh1(val(road))} in ${year(last(road)[0])}, against ${twh1(at(road, Date.UTC(2020, 0, 1))[1])} in 2020. That is still ${P1((val(road) / at(tot, last(road)[0])[1]) * 100)} of the power used in Germany.`,
        `One industry stands out. Chemicals and medicines take ${P0((at(s('UCHEM'), t1)[1] / i1) * 100)} of all the electricity that industry uses.`,
      ],
      groups: [
        ['Who uses it', 'What reaches the customer, after losses on the way.', [
          chart('Electricity used, by user', ES, 'y', twh, U.map(([k, n, c]) => line(n, s(`U${k}`), c)), { full: true, zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Electricity used on roads and rails', ES, 'y', twh, [line('Trains and trams', s('URAIL')), line('Cars, vans, lorries and buses', road, C.accent)], { full: true, zero: true, tipFmt: twh1 }),
          chart('Lost in the wires, share of what is sent out', `${ES}, calculated`, 'y', P1, [line('Losses', share(s('ULOST'), sum(tot, s('ULOST'))), C.ref)], { full: true, zero: true }),
        ], [box(`Electricity used by industry, ${y1}`, `${ES}, calculated`, table([{ label: 'Industry', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => x.v.toFixed(1) }, { label: 'Share', num: true, get: (x) => P1((x.v / i1) * 100) }, { label: `Since ${b0}`, num: true, get: (x) => sg((x.v / x.b - 1) * 100, 0) }], rows))]],
      ],
      note: `Power that a home or factory makes on its own roof and uses itself is counted only in part. Refineries and mines are counted with the energy industry and not here. Farms used ${twh1(val(s('UFARM')))} and are left out of the chart. How much each state uses is not in these figures.`,
    };
  },
  prices(s, D) {
    const pr = (k, w, c) => (D.prices[k][w][c] || []).map(([d, v]) => [T(d), v]), hd = pr('home', 'full', 'DE'), fd = pr('firm', 'full', 'DE'), heu = pr('home', 'full', 'EU'), feu = pr('firm', 'full', 'EU'), t1 = last(hd)[0], half = (t) => `${new Date(t).getUTCMonth() < 6 ? 'first' : 'second'} half of ${year(t)}`;
    const cs = Object.keys(D.prices.home.full), rows = cs.map((c) => ({ c, n: NAMES[c], h: at(pr('home', 'full', c), t1), hn: at(pr('home', 'net', c), t1), f: at(pr('firm', 'full', c), t1), fn: at(pr('firm', 'net', c), t1) })).filter((x) => x.h?.[0] === t1 && x.f?.[0] === t1).sort((a, b) => b.h[1] - a.h[1]), rank = rows.filter((x) => x.c !== 'EU').findIndex((x) => x.c === 'DE') + 1, n = rows.filter((x) => x.c !== 'EU').length;
    const PART = [['ENERGY', 'The power itself, and the supplier\'s costs', C.accent], ['WIRES', 'Wires and meters', C.s1], ['LEVIES', 'Taxes and charges on power', C.s3], ['VAT', 'Value added tax', C.ref]], ys = s('BENERGY').map(([t]) => year(t)), b = (k) => s(`B${k}`), y1 = ys[ys.length - 1], tax = (b1) => b1.h[1] - b1.hn[1], de = rows.find((x) => x.c === 'DE');
    const ORD = ['', 'the dearest', 'second dearest', 'third dearest', 'fourth dearest', 'fifth dearest'];
    return {
      tiles: [[hd, 'What homes pay, taxes included', (v) => `${v.toFixed(1)}¢ a kWh`, 'average'], [hd.map(([t, v]) => [t, v * 35]), 'A year\'s bill for 3,500 kWh', (v) => `€${fmt.num(v)}`, 'calculated'], [fd, 'What larger factories pay, before value added tax', (v) => `${v.toFixed(1)}¢ a kWh`, 'average'], [combine(hd, [heu], (x, y) => (x / y - 1) * 100, 3), 'German homes against the EU average', (v) => sg(v, 0), 'calculated'], [combine(fd, [feu], (x, y) => (x / y - 1) * 100, 3), 'German factories against the EU average', (v) => sg(v, 0), 'calculated'], [combine(hd, [pr('home', 'net', 'DE')], (x, y) => ((x - y) / x) * 100, 3), 'Taxes and charges, share of what homes pay', P0, 'calculated']],
      points: [
        `In the ${half(t1)} German homes paid ${ct1(val(hd))} a kilowatt-hour, ${ORD[rank] || `number ${rank}`} of the ${n} countries here. Taxes and charges were ${ct1(tax(de))} of it.`,
        `The charge that paid for new wind and solar plants was ${ct1(first(b('GREEN')))} a kilowatt-hour in ${ys[0]}. Since July 2022 it has been paid from the federal budget instead, so it left the bill without leaving the taxpayer.`,
        `Wires and meters cost ${ct1(val(b('WIRES')))} in ${y1}, against ${ct1(first(b('WIRES')))} in ${ys[0]}. New lines have to be built to carry wind power from the north to the factories of the south.`,
      ],
      groups: [
        ['Germany', 'Cents a kilowatt-hour, by half-year. Homes are those using 2,500 to 5,000 a year, factories those using 2 to 20 million.', [
          chart('What homes pay', `${ES}, taxes included`, 'q', ct, [line('Germany', hd, C.accent), line('European Union', heu, C.ref), line('France', pr('home', 'full', 'FR')), line('Poland', pr('home', 'full', 'PL'), C.s3)], { full: true, zero: true, tipFmt: ct1 }),
          chart('What larger factories pay', `${ES}, before value added tax`, 'q', ct, [line('Germany', fd, C.accent), line('European Union', feu, C.ref), line('France', pr('firm', 'full', 'FR')), line('Poland', pr('firm', 'full', 'PL'), C.s3)], { full: true, zero: true, tipFmt: ct1 }),
          chart('German homes and factories, with and without taxes and charges', ES, 'q', ct, [line('Homes', hd, C.accent), line('Homes, without', pr('home', 'net', 'DE'), C.accent, { dash: true }), line('Factories', fd), line('Factories, without', pr('firm', 'net', 'DE'), C.s1, { dash: true })], { full: true, zero: true, tipFmt: ct1 }),
        ]],
        ['What is in the price', 'A home\'s price by the year, cut into its parts.', [], [bars('What homes pay for, cents a kWh', ES, ys, PART.map(([k, name, color]) => ({ name, color, values: Object.fromEntries(b(k).map(([t, v]) => [year(t), v])) })), ct, 'The parts of the price of electricity for homes', { stacked: true, tall: true })]],
        ['Against other countries', `Cents a kilowatt-hour in the ${half(t1)}.`, [], [box(`Prices for homes and factories, ${half(t1)}`, ES, table([{ label: 'Country', get: (x) => (x.c === 'DE' ? h('strong', {}, x.n) : x.n) }, { label: 'Homes', num: true, get: (x) => x.h[1].toFixed(1) }, { label: 'Homes, without taxes', num: true, get: (x) => x.hn[1].toFixed(1) }, { label: 'Factories', num: true, get: (x) => x.f[1].toFixed(1) }, { label: 'Factories, without taxes', num: true, get: (x) => x.fn[1].toFixed(1) }], rows))]],
      ],
      note: 'Prices are averages over the half-year, as billed. Factories\' prices leave out value added tax, which firms get back, and don\'t show the rebates that some of the heaviest users receive. The parts are averages for the whole year, so they don\'t add up exactly to either half. Where a price without taxes is the higher one, as it can be in the Netherlands, the state gives back more than it takes. Prices by state or by supplier, which the US page has, are not in these figures. For wholesale prices and gas bills, see Energy under Economy.',
    };
  },
};
const sg1 = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D;
  try { D = await load('de_power.json'); } catch (e) { root.append(viewHead('Power and utilities', INTRO[sub]), failed('German electricity', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Power and utilities', [INTRO[sub], ...(sub === 'made' ? [' For all energy, not only power, see ', h('a', { href: '#de-energyflows' }, 'Energy flows'), '.'] : [])]));
  const page = PAGES[sub]((id) => S(D, id), D), grids = [];
  root.append(tileRow(page.tiles), ...section('What the numbers say', '', h('ul', { class: 'insights' }, page.points.map((x) => h('li', {}, x)))));
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  if (page.groups.some((g) => g[2].some((c) => !c.full))) root.append(controls(rc.node));
  for (const [title, about, specs, extra] of page.groups) {
    const g = specs.length ? chartGrid(specs, rc.x0) : null;
    if (g) grids.push(g);
    root.append(...section(title, about, ...[g?.node, ...(extra || [])].filter(Boolean).flatMap((n, i) => (i ? [h('div', { style: 'height:var(--space-md)' }), n] : [n]))));
  }
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick || [0, 1] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node)); }
  root.append(note(`${page.note} Source: Eurostat, energy statistics.`));
}
