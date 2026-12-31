// India, Power and utilities: what makes the electricity, every large power station, what has been built, need against supply, coal in the yards and plants
// out of order, the grid, and who uses it. Data: scripts/india_power.py, from the Central Electricity Authority and Grid India by way of the India Data Portal.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load, S, T, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, panel, panels, table, control, select } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct } from './ukeconomy.js';
import { line, chart, fyPts, fyName, tileRow } from './ineconomy.js';
import { stateExplorer, withMap } from './inpages.js';
import { sg } from './regions.js';

export const SUBS = [['made', 'How it is made'], ['stations', 'Power stations'], ['capacity', 'What has been built'], ['states', 'State by state'], ['need', 'Need and supply'], ['coal', 'Coal and breakdowns'], ['grid', 'The grid'], ['use', 'Use and prices']];
const CEA = 'Central Electricity Authority, via the India Data Portal', GI = 'Grid India, via the India Data Portal', ES = 'Ministry of Statistics, Energy Statistics', MO = 'Ministry of Statistics', HB = 'Reserve Bank of India, Handbook of Statistics on Indian States';
const P0 = pct(0), P1 = pct(1), twh = (v) => `${fmt.num(v)} TWh`, twh1 = (v) => `${v.toFixed(1)} TWh`, gw = (v) => `${v.toFixed(0)} GW`, gw1 = (v) => `${v.toFixed(1)} GW`, mt = (v) => `${v.toFixed(0)} Mt`, mt1 = (v) => `${v.toFixed(1)} Mt`, n0 = (v) => Math.round(v).toLocaleString('en-US');
const sum = (...ps) => combine(ps[0], ps.slice(1), (...v) => v.reduce((a, b) => a + b, 0), 6), minus = (a, b) => combine(a, [b], (x, y) => x - y, 6), share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 6);
const val = (p) => last(p)[1], year = (t) => new Date(t).getUTCFullYear(), big = (p) => p.reduce((a, b) => (b[1] > a[1] ? b : a)), small = (p) => p.reduce((a, b) => (b[1] < a[1] ? b : a));
// twelve months added up, only where all twelve are there: the spring of 2020 is missing
const r12 = (p) => p.flatMap(([t, v], i) => (i > 10 && (t - p[i - 11][0]) / 864e5 < 340 ? [[t, p.slice(i - 11, i + 1).reduce((a, x) => a + x[1], 0)]] : []));
const ago = (p, months) => { const d = new Date(last(p)[0]); return at(p, Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 28)); };
const box = (title, src, ...k) => panels(1, h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, title), h('span', { class: 'src' }, src)), ...k));
const bars = (title, src, cats, series, yFmt, label, more = {}) => {
  const p = panel(title, src);
  if (series.length > 1) p.head.after(legend(series.map((x) => ({ ...x, box: true }))));
  if (more.tall) p.body.classList.add('tall');
  requestAnimationFrame(() => barChart(p.body, { cats, series, yFmt, label, ...more }));
  return panels(1, p.node);
};
const KIND = { COAL: 'Coal and lignite', GAS: 'Gas', OIL: 'Diesel', NUC: 'Nuclear', HYDRO: 'Rivers and dams' }, OWN = { C: 'Central government', S: 'State', P: 'Private' };
const INTRO = {
  made: 'Where India\'s electricity comes from, month by month, from the daily reports of every large power station.',
  stations: 'The coal, gas, nuclear and hydro stations on India\'s grid: how big each is, what it made in the last year and how hard it ran.',
  capacity: 'What India could make if everything ran at once, and how fast sun and wind are being added.',
  states: 'What each state has built, how much power it needs, and how much is lost on the way to the customer.',
  need: 'How much electricity India asks for, how much it gets, and the highest demand on the hottest days.',
  coal: 'How much coal lies in the yards of the power stations, which of them are running short, and how many plants are out of order.',
  grid: 'New high-voltage lines, power lost on the way, and trade with the countries next door.',
  use: 'Who uses India\'s electricity, and how its price has moved.',
};

const PAGES = {
  made(s) {
    const m = (k) => s(`M${k}`), all = sum(m('COAL'), m('GAS'), m('OIL'), m('NUC'), m('HYDRO'), m('WIND'), m('SUN'), m('OTHER')), y = (k) => r12(k === 'ALL' ? all : m(k).filter(([t]) => t >= all[0][0])), sh = (k) => share(y(k), y('ALL')), end = last(all)[0], K = [['COAL', 'Coal and lignite', C.ref], ['SUN', 'Sun', C.accent], ['HYDRO', 'Rivers and dams', C.s1], ['WIND', 'Wind', C.ok], ['NUC', 'Nuclear', C.s4], ['GAS', 'Gas', C.s3]];
    const rows = [...K, ['OTHER', 'Small hydro, biomass and other'], ['OIL', 'Diesel']].map(([k, n]) => ({ n, v: val(y(k)), b: at(y(k), end - 3 * 365.25 * 864e5)[1] })).sort((a, b) => b.v - a.v), tot = val(y('ALL')), b3 = at(y('ALL'), end - 3 * 365.25 * 864e5);
    rows.push({ n: 'All sources', v: tot, b: b3[1] });
    const year1 = m('WIND').slice(-12), wt = big(year1), wl = small(year1), sun0 = first12(y('SUN')), green = share(sum(m('HYDRO').filter(([t]) => t >= all[0][0]), m('WIND'), m('SUN'), m('OTHER')), all), gt = big(green), sy = y('SUN'), hy = y('HYDRO'), pass = sy.find(([t, v]) => at(hy, t) && v > at(hy, t)[1]);
    return {
      tiles: [[y('ALL'), 'Electricity made', twh, 'last 12 months'], [sh('COAL'), 'From coal and lignite', P1, 'last 12 months, calculated'], [sh('SUN'), 'From the sun', P1, 'last 12 months, calculated'], [sh('WIND'), 'From wind', P1, 'last 12 months, calculated'], [sh('HYDRO'), 'From rivers and dams', P1, 'last 12 months, calculated'], [sh('NUC'), 'From nuclear', P1, 'last 12 months, calculated']],
      points: [
        `Coal made ${P0(val(sh('COAL')))} of India's electricity in the 12 months to ${fmt.month(end)}. Three years earlier it was ${P0(at(sh('COAL'), end - 3 * 365.25 * 864e5)[1])}.`,
        `The sun gave ${twh(val(sy))} in the same months, ${(val(sy) / sun0[1]).toFixed(1)} times what it did in the 12 months to ${fmt.month(sun0[0])}.${pass && pass[0] > sy[0][0] && val(sy) > val(hy) ? ` Counted over 12 months, it passed rivers and dams in ${fmt.month(pass[0])}.` : ''}`,
        `Wind follows the monsoon. In the last 12 months it was strongest in ${fmt.month(wt[0])}, at ${twh1(wt[1])}, and weakest in ${fmt.month(wl[0])}, at ${twh1(wl[1])}.`,
        `Water, sun, wind and the other renewable sources together gave their largest share of a month's power in ${fmt.month(gt[0])}, at ${P0(gt[1])}. In ${fmt.month(end)} it was ${P0(val(green))}.`,
      ],
      groups: [
        ['Month by month', 'Added up from daily reports. Rivers are fullest from July to September, wind blows hardest from June to August, and the sun is at its best in spring.', [
          chart('Electricity made, by source, a month', `${CEA}, calculated`, 'm', twh, K.map(([k, n, c]) => line(n, m(k), c)), { zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Sun and wind, a month', `${GI}, calculated`, 'm', twh, [line('Sun', m('SUN'), C.accent), line('Wind', m('WIND'), C.ok)], { zero: true, tipFmt: twh1 }),
          chart('Water, sun, wind and other renewables, share of the month\'s power', `${CEA}, calculated`, 'm', P0, [line('Renewable sources', green, C.ok)], { zero: true, tipFmt: P1 }),
        ], [box(`Where it came from, 12 months to ${fmt.month(end)}`, `${CEA}, calculated`, table([{ label: 'Source', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => x.v.toFixed(1) }, { label: 'Share', num: true, get: (x) => P1((x.v / tot) * 100) }, { label: '3 years earlier, TWh', num: true, get: (x) => x.b.toFixed(1) }, { label: 'Change', num: true, get: (x) => sg((x.v / x.b - 1) * 100, 0) }], rows))]],
        ['How hard the plants run', 'What a plant made as a share of what it could have made running flat out.', [
          chart('Load factors, a month', `${CEA}, calculated`, 'm', P0, [line('Nuclear', s('LNUC'), C.s4), line('Coal and lignite', s('LCOAL'), C.ref), line('Gas', s('LGAS'), C.s3)], { zero: true, span: true, tipFmt: P1 }),
        ]],
      ],
      pick: [0, 1],
      note: 'Days without a report are filled with the average of the month\'s other days. From 19 March to 31 May 2020 there are no reports from coal, gas, hydro and nuclear stations, so those months are left out and the lines run straight across them. Sun and wind are what the grid operators see in their daily reports. Set against the government\'s yearly count, that is about 7% too little for the sun and 5% for wind, probably because panels on roofs and small farms are missed, and less than half for biomass and small hydro, so coal\'s share comes out about one point too high here. Output is counted before what the plants use themselves. Power bought from Bhutan is left out. The government\'s own yearly count is under Energy on the Economy page.',
    };
  },
  stations(s, D) {
    const A = D.stations.list, tot = A.reduce((a, r) => a + r[4], 0), of = (k, i = 3) => A.filter((r) => r[i] === k), cap = (a) => a.reduce((x, r) => x + r[4], 0), out = (a) => a.reduce((x, r) => x + r[5], 0), top = A[0], best = A.filter((r) => r[3] === 'COAL' && r[4] >= 1000 && r[6] != null), hi = best.reduce((a, b) => (b[6] > a[6] ? b : a)), lo = best.reduce((a, b) => (b[6] < a[6] ? b : a)), gas = of('GAS'), idle = gas.filter((r) => r[6] != null && r[6] < 5), most = A.reduce((a, b) => (b[5] > a[5] ? b : a));
    const names = D.R.names, hold = h('div', {}), count = h('span', { class: 'og-count' }), st = { k: '', s: '', q: '', by: 'size' };
    const draw = () => {
      const list = A.filter((r) => (!st.k || r[3] === st.k) && (!st.s || r[1] === st.s) && (!st.q || r[0].toLowerCase().includes(st.q))).sort((a, b) => (st.by === 'made' ? b[5] - a[5] : st.by === 'lf' ? (b[6] ?? -1) - (a[6] ?? -1) : b[4] - a[4]));
      count.textContent = `${n0(list.length)} stations, ${gw1(cap(list) / 1000)}, ${twh(out(list))} in the year${list.length > 40 ? '; the first 40 are shown' : ''}`;
      hold.replaceChildren(table([{ label: 'Station', get: (r) => r[0] }, { label: 'MW', num: true, get: (r) => n0(r[4]) }, { label: 'Made, TWh', num: true, get: (r) => r[5].toFixed(1) }, { label: 'Load factor', num: true, get: (r) => (r[6] == null ? 'new' : P0(r[6])) }, { label: 'Runs on', get: (r) => KIND[r[3]] }, { label: 'State', get: (r) => names[r[1]] }, { label: 'Owner', get: (r) => OWN[r[2]] || '' }], list.slice(0, 40)));
    };
    const find = h('input', { type: 'search', class: 'og-search', placeholder: 'Station', 'aria-label': 'Find a station' });
    find.addEventListener('input', () => { st.q = find.value.trim().toLowerCase(); draw(); });
    draw();
    const own = Object.keys(OWN).map((k) => ({ n: OWN[k], a: A.filter((r) => r[2] === k) })), kinds = Object.keys(KIND).map((k) => ({ n: KIND[k], a: of(k) })), rowsOf = (x) => [...x.filter((r) => r.a.length), { n: 'All together', a: A }];
    const cols = (lab) => [{ label: lab, get: (r) => r.n }, { label: 'Stations', num: true, get: (r) => n0(r.a.length) }, { label: 'Capacity, GW', num: true, get: (r) => (cap(r.a) / 1000).toFixed(1) }, { label: 'Made, TWh', num: true, get: (r) => out(r.a).toFixed(1) }, { label: 'Share of output', num: true, get: (r) => P1((out(r.a) / out(A)) * 100) }];
    return {
      points: [
        `${top[0]} in ${names[top[1]]} is the largest, at ${n0(top[4])} MW.${most === top ? ` It also made the most, ${twh1(top[5])} in the year to ${fmt.date(T(D.stations.to))}.` : ` ${most[0]} made the most, ${twh1(most[5])} in the year to ${fmt.date(T(D.stations.to))}.`}`,
        `Of the coal stations of 1,000 MW and over, ${hi[0]} in ${names[hi[1]]} ran hardest, at ${P0(hi[6])} of its limit, and ${lo[0]} in ${names[lo[1]]} least, at ${P0(lo[6])}.`,
        `Gas plants stand nearly idle. The ${gas.length} on this list made ${P0((out(gas) * 1e6) / (cap(gas) * 8760) * 100)} of what they could have; ${idle.length} of them made less than 5%. The gas they need is mostly shipped in and costs more than coal.`,
        `The central government's own companies run ${P0((out(A.filter((r) => r[2] === 'C')) / out(A)) * 100)} of the output here, the states ${P0((out(A.filter((r) => r[2] === 'S')) / out(A)) * 100)} and private firms ${P0((out(A.filter((r) => r[2] === 'P')) / out(A)) * 100)}.`,
      ],
      lead: ['Find a station', `Every coal, gas, diesel, nuclear and large hydro station that reports each day, ${gw(tot / 1000)} in all. Output is for the year to ${fmt.date(T(D.stations.to))}.`, [
        controls(control('Runs on', select([['', 'Everything'], ...Object.entries(KIND)], '', (v) => { st.k = v; draw(); }, 'Runs on')), control('State', select([['', 'All states'], ...[...new Set(A.map((r) => r[1]))].sort((a, b) => names[a].localeCompare(names[b])).map((c) => [c, names[c]])], '', (v) => { st.s = v; draw(); }, 'State')), control('Order', select([['size', 'Largest first'], ['made', 'Most made first'], ['lf', 'Hardest run first']], 'size', (v) => { st.by = v; draw(); }, 'Order')), control('Find', find)), count, box('Power stations', `${CEA}, load factor calculated`, hold)]],
      groups: [
        ['By fuel and by owner', 'Sun and wind farms do not report one by one and are not here.', [], [box('By what they run on', `${CEA}, calculated`, table(cols('Runs on'), rowsOf(kinds))), box('By owner', `${CEA}, calculated`, table(cols('Owner'), rowsOf(own)))]],
      ],
      note: 'A station can appear more than once when its stages report on their own. Pumped-storage plants are with rivers and dams. The load factor is what a station made over what it could have made running flat out all year; it is left out for stations that have reported for less than 300 days. The reports give the state but not the exact place, so there is no map of single plants, as there is for the US and the UK.',
    };
  },
  capacity(s) {
    const c = (k) => s(`C${k}`), all = c('ALL'), clean = sum(c('GREEN'), c('HYDRO')), end = last(all)[0], pass = c('GREEN').find(([t, v]) => v > at(c('SOLID'), t)[1]), K = [['SOLID', 'Coal and lignite', C.ref], ['GREEN', 'Sun, wind and other renewables', C.accent], ['HYDRO', 'Large hydro', C.s1], ['GAS', 'Gas', C.s3], ['NUC', 'Nuclear', C.s4]];
    const y12 = (k) => val(c(k)) - ago(c(k), 12)[1], ends = all.map(([t]) => t).filter((t) => new Date(t).getUTCMonth() === 2), add = (k) => Object.fromEntries(ends.slice(1).map((t, i) => [fyEnd(t), at(c(k), t)[1] - at(c(k), ends[i])[1]])), rows = [...K, ['OIL', 'Diesel']].map(([k, n]) => ({ n, v: val(c(k)), a: ago(c(k), 12)[1], b: ago(c(k), 60)[1] }));
    rows.push({ n: 'All together', v: val(all), a: ago(all, 12)[1], b: ago(all, 60)[1] });
    return {
      tiles: [[all, 'All power stations', gw, 'end of the month'], [c('GREEN'), 'Sun, wind and other renewables', gw, 'end of the month'], [c('SOLID'), 'Coal and lignite', gw, 'end of the month'], [c('HYDRO'), 'Large hydro', gw, 'end of the month'], [c('NUC'), 'Nuclear', gw1, 'end of the month'], [share(sum(clean, c('NUC')), all), 'Not burning fuel, nuclear included', P0, 'calculated']],
      points: [
        `India added ${gw(y12('GREEN'))} of sun, wind and other renewables in the 12 months to ${fmt.month(end)}, and ${gw1(y12('SOLID'))} of coal and lignite, after taking off what was shut.`,
        ...(pass ? [`Sun, wind and the smaller renewables passed coal in size in ${fmt.month(pass[0])}. They still make far less power: the sun shines for only part of the day and the wind comes and goes, while a coal plant can run around the clock.`] : []),
        `Large dams and nuclear plants grow slowly: ${gw1(y12('HYDRO'))} and ${gw1(y12('NUC'))} in the last 12 months.`,
      ],
      groups: [
        ['Month by month', 'The most each kind of plant could make at one moment.', [
          chart('Capacity by source', CEA, 'm', gw, K.map(([k, n, col]) => line(n, c(k), col)), { full: true, zero: true, span: true, tall: true, tipFmt: gw1 }),
          chart('All power stations', CEA, 'm', gw, [line('All sources', all, C.accent)], { full: true, zero: true, tipFmt: gw1 }),
          chart('Share that burns no fuel', `${CEA}, calculated`, 'm', P0, [line('Renewables, large hydro and nuclear', share(sum(clean, c('NUC')), all), C.ok)], { full: true, zero: true, tipFmt: P1 }),
        ], [bars('Added in the financial year, less what was shut down', `${CEA}, calculated`, ends.slice(1).map(fyEnd), [['GREEN', 'Sun, wind and other renewables', C.accent], ['SOLID', 'Coal and lignite', C.ref], ['HYDRO', 'Large hydro', C.s1]].map(([k, name, color]) => ({ name, color, values: add(k) })), gw1, 'Capacity added each year', { tall: true }),
          box(`Capacity at the end of ${fmt.month(end)}`, `${CEA}, calculated`, table([{ label: 'Source', get: (x) => x.n }, { label: 'GW', num: true, get: (x) => x.v.toFixed(1) }, { label: 'Share', num: true, get: (x) => P1((x.v / val(all)) * 100) }, { label: 'A year earlier', num: true, get: (x) => x.a.toFixed(1) }, { label: '5 years earlier', num: true, get: (x) => x.b.toFixed(1) }], rows))]],
      ],
      note: 'These are plants tied to the grid. The large generators that factories keep for themselves are left out. The reports do not part sun from wind; the yearly table under Energy on the Economy page does. Coal and lignite are kept together because they were filed as one until 2022. A list of plants still being built, which the US and UK pages have, is not in these tables.',
    };
  },
  need(s, D) {
    const need = s('NEED'), got = s('GIVEN'), peak = s('PEAK'), met = s('PEAKMET'), n12 = r12(need), g12 = r12(got), short = combine(n12, [g12], (a, b) => (1 - b / a) * 100, 4), rec = big(met), end = last(need)[0], grow = n12.slice(12).map(([t, v], i) => [t, (v / n12[i][1] - 1) * 100]), s0 = short[0], ps = combine(peak, [met], (a, b) => (1 - b / a) * 100, 4), wp = ps.filter(([t]) => t > end - 366 * 864e5).reduce((a, b) => (b[1] > a[1] ? b : a));
    const F = Object.entries(D.states.need).map(([c, o]) => { const y = Object.keys(o).pop(), b = `${+y.slice(0, 4) - 5}-${String(+y.slice(0, 4) - 4).slice(2)}`; return { c, y, v: o[y], b: o[b] }; }).filter((x) => x.b).sort((a, b) => b.v[0] - a.v[0]), Y0 = F[0].y, all = F.reduce((a, x) => a + x.v[0], 0);
    return {
      tiles: [[n12, 'Electricity needed', twh, 'last 12 months'], [grow, 'Growth on the year before', P1, 'last 12 months, calculated'], [short, 'Not supplied, share of the need', pct(2), 'last 12 months, calculated']],
      points: [
        `India needed ${twh(val(n12))} in the 12 months to ${fmt.month(end)}, ${P0((val(n12) / ago(n12, 120)[1] - 1) * 100)} more than ten years earlier.`,
        `Shortages have nearly gone. In the 12 months to ${fmt.month(s0[0])} India went without ${P1(s0[1])} of the power it asked for; in the latest 12 months it was ${pct(2)(val(short))}. Cuts caused by faults in local wires are not in these figures.`,
        `The most ever supplied at one moment is ${gw1(rec[1])}, in ${fmt.month(rec[0])}. Demand is usually highest from May to September, when air conditioners and farm pumps run together.`,
        ...(wp[1] > 0.05 ? [`In the last year the widest gap at the peak was in ${fmt.month(wp[0])}, when ${pct(1)(wp[1])} of the demand could not be met.`] : []),
      ],
      groups: [
        ['Need and supply', 'What customers would have used if there had been no cuts, against what they got.', [
          chart('Electricity needed and supplied, a month', CEA, 'm', twh, [line('Needed', need, C.accent), line('Supplied', got)], { span: true, tall: true, tipFmt: twh1 }),
          chart('Not supplied, share of the need, last 12 months', `${CEA}, calculated`, 'm', P1, [line('Shortage', short, C.accent)], { full: true, zero: true, tipFmt: pct(2) }),
          chart('Growth of the need, last 12 months on the 12 before', `${CEA}, calculated`, 'm', P0, [line('Growth', grow, C.s1)], { full: true, zero: true, tipFmt: P1 }),
          chart('Highest demand in the month, asked for and met', CEA, 'm', gw, [line('Asked for', peak, C.accent), line('Met', met)], { span: true, tipFmt: gw1 }),
        ], [box(`The states that need the most, ${Y0}`, `${CEA}, calculated`, table([{ label: 'State', get: (x) => D.R.names[x.c] }, { label: 'Needed, TWh', num: true, get: (x) => x.v[0].toFixed(1) }, { label: 'Share', num: true, get: (x) => P1((x.v[0] / all) * 100) }, { label: 'Change in 5 years', num: true, get: (x) => sg((x.v[0] / x.b[0] - 1) * 100, 0) }, { label: 'Highest demand met, GW', num: true, get: (x) => x.v[2].toFixed(1) }], F.slice(0, 15)))]],
      ],
      pick: [0, 3],
      note: 'The need is the authority\'s own estimate: what was supplied plus what it reckons was cut. It leaves out villages with a weak supply and people who have learned to do without. The highest demand comes from the hour of the month when the whole country drew the most.',
    };
  },
  coal(s, D) {
    const st = s('STOCK'), days = s('STOCKDAYS'), norm = s('STOCKNORM'), sh = s('SHORT'), yards = s('YARDS'), watched = s('WATCHED'), part = (k) => share(s(`D${k}`), watched), down = share(sum(s('DPLANNED'), s('DBROKEN'), s('DLONG')), watched), y1 = [T(D.yard.yearago[0]), D.yard.yearago[1]], tot = val(yards), lowN = small(norm), hiN = big(norm), end = last(st)[0];
    return {
      tiles: [[st, 'Coal in the yards', mt1, 'latest report'], [norm, 'Against what they should hold', P0, 'calculated'], [sh, 'Stations with too little', (v) => `${n0(v)}`, `of ${tot} stations`], [days, 'Days it would last at normal use', (v) => `${v.toFixed(0)} days`, 'calculated'], [down, 'Coal plants out of order or under repair', P1, 'share of capacity, average of the month, calculated'], [part('BROKEN'), 'Of which sudden breakdowns', P1, 'share of capacity, average of the month, calculated']],
      points: [
        `On ${fmt.date(end)} the coal stations held ${mt1(val(st))}, against ${mt1(y1[1])} on ${fmt.date(y1[0])}. That is ${P0(val(norm))} of what they are meant to keep.`,
        `${n0(val(sh))} of the ${tot} stations were marked critical, which means that they hold less than a quarter of their target. Since April 2022 the stocks have been between ${P0(lowN[1])} of the target (${fmt.month(lowN[0])}) and ${P0(hiN[1])} (${fmt.month(hiN[0])}).`,
        'Stocks run down every year from June to October, when rain slows the mines and the trains, and are built up again before summer.',
        `Fewer coal plants stand idle than before. In ${fmt.month(watched[0][0])} ${P0(down[0][1])} of the coal capacity was out on an average day; in ${fmt.month(last(down)[0])} it was ${P0(val(down))}. Most of the change is in plants that had been out for a long time.`,
      ],
      groups: [
        ['Coal in the yards', 'The last report of each month. The target is lowered during the rains.', [
          chart('Coal at the power stations', CEA, 'm', mt, [line('Coal in stock', st, C.ref)], { full: true, zero: true, span: true, tall: true, tipFmt: mt1 }),
          chart('Stock against the target', `${CEA}, calculated`, 'm', P0, [line('Share of the target', norm, C.accent)], { full: true, zero: true }),
          chart('Stations with less than a quarter of their target', CEA, 'm', (v) => n0(v), [line('Stations', sh, C.accent, { type: 'bar' })], { full: true, zero: true }),
        ], [box(`The largest stations short of coal, ${fmt.date(T(D.yard.to))}`, CEA, table([{ label: 'Station', get: (r) => r[0] }, { label: 'State', get: (r) => r[1] }, { label: 'MW', num: true, get: (r) => n0(r[2]) }, { label: 'Coal held, thousand tonnes', num: true, get: (r) => n0(r[3]) }, { label: 'Share of the target', num: true, get: (r) => P0(r[4]) }, { label: 'Days it would last', num: true, get: (r) => (r[5] == null ? '' : r[5].toFixed(1)) }], D.yard.short.slice(0, 15)))]],
        ['Plants out of order', 'Coal and lignite capacity that could not run, as a share of all of it, on an average day of the month.', [
          chart('Coal capacity out of use, by reason', `${CEA}, calculated`, 'm', P0, [line('Sudden breakdowns', part('BROKEN'), C.accent), line('Planned repairs', part('PLANNED')), line('Out for a long time', part('LONG'), C.ref)], { full: true, zero: true, span: true, tipFmt: P1 }),
        ]],
      ],
      pick: [0, 3],
      note: 'The report grew in March 2022, when plants of factories, at ports and at mine mouths were added, so stocks before and after are not quite alike and the target is shown from April 2022. How long the coal would last is worked out from the daily need the authority uses, for a plant running at 85% of its limit. Breakdowns include plants that were stopped because nobody wanted their power that day.',
    };
  },
  grid(s, D) {
    const L = D.lines, ys = Object.keys(L.years), full = ys.slice(0, -1), y1 = full[full.length - 1], tot = (y) => Object.values(L.years[y]).reduce((a, b) => a + b, 0), V = [['765', '765 kV', C.accent], ['400', '400 kV', C.s1], ['220', '220 and 230 kV', C.s3], ['dc', 'Direct current', C.ok]], loss = fyPts(D.losses.IN), top = full.reduce((a, b) => (tot(b) > tot(a) ? b : a));
    const N = D.neighbours, ny = Object.keys(N), n1 = ny[ny.length - 1], add = (o) => Object.values(o).reduce((a, b) => a + b, 0), WHO = ['Bhutan', 'Nepal', 'Bangladesh', 'Myanmar'], bal = (y, w) => (N[y].in[w] || 0) - (N[y].out[w] || 0), months = (() => { const e = new Date(`${L.to}-01`); return ((e.getUTCMonth() + 9) % 12) + 1; })(), y2 = ys[ys.length - 1], LS = Object.entries(D.losses).filter(([c, o]) => c !== 'IN' && o[Object.keys(D.losses.IN).pop()] != null).map(([c, o]) => ({ c, v: o[Object.keys(D.losses.IN).pop()] })).sort((a, b) => b.v - a.v), ly = Object.keys(D.losses.IN).pop();
    return {
      points: [
        `India strung ${n0(tot(y1))} km of high-voltage line in ${y1}, against ${n0(tot(top))} km in ${top}, the most in these figures. ${months} month${months === 1 ? '' : 's'} into ${y2} it had added ${n0(tot(y2))} km.`,
        'Many of the longest new lines carry power out of the deserts of Rajasthan and Gujarat and the plateau of Andhra Pradesh, where the big solar and wind parks are, to the cities.',
        `Of the power sent out, ${P0(val(loss))} was lost or not paid for in ${ly}, against ${P0(loss[0][1])} in ${fyName(loss[0][0])}. Part of it is heat in the wires and part is theft and bad meters. A normal figure in a rich country is under 10%.`,
        `India buys hydropower from Bhutan and Nepal and sells to Bangladesh. In ${n1} it bought ${twh1(add(N[n1].in))} and sold ${twh1(add(N[n1].out))}; in ${ny[0]} it had bought ${twh1(add(N[ny[0]].in))} and sold ${twh1(add(N[ny[0]].out))}.`,
      ],
      groups: [
        ['New lines', 'Circuit kilometres finished: a line that carries two circuits counts twice.', [], [bars('New high-voltage lines by financial year, thousand km', `${CEA}, calculated`, full, V.map(([k, name, color]) => ({ name, color, values: Object.fromEntries(full.map((y) => [y, (L.years[y][k] || 0) / 1000])) })), (v) => v.toFixed(0), 'High-voltage lines finished each year', { stacked: true, tall: true }),
          box(`The longest lines finished in the year to ${fmt.month(T(`${L.to}-01`))}`, CEA, table([{ label: 'Line', get: (r) => short(r[1]) }, { label: 'Built by', get: (r) => ({ PGCIL: 'Power Grid Corporation', MSETCL: 'Maharashtra state' })[r[2]] || r[2] }, { label: 'kV', num: true, get: (r) => String(r[3]) }, { label: 'Circuit km', num: true, get: (r) => n0(r[4]) }, { label: 'Finished', get: (r) => fmt.month(T(`${r[0]}-01`)) }], L.big))]],
        ['Lost on the way', 'Power sent out that no customer paid for.', [chart('Electricity lost, share of what was sent out', HB, 'y', P0, [line('India', loss, C.accent)], { full: true, zero: true, span: true, tipFmt: P1 })], [box(`The states that lose the most and the least, ${ly}`, HB, table([{ label: 'State', get: (x) => D.R.names[x.c] }, { label: 'Lost', num: true, get: (x) => P1(x.v) }], [...LS.slice(0, 6), ...LS.slice(-6)]))]],
        ['Trade with neighbours', 'Bhutan and Nepal sell India hydropower; Bangladesh buys.', [], [box('Bought from and sold to neighbours, TWh', 'Ministry of Power, via data.gov.in', table([{ label: 'Year', get: (y) => y }, { label: 'Bought', num: true, get: (y) => add(N[y].in).toFixed(1) }, { label: 'Sold', num: true, get: (y) => add(N[y].out).toFixed(1) }, ...WHO.slice(0, 3).map((w) => ({ label: `${w}, bought less sold`, num: true, get: (y) => sg1(bal(y, w)) }))], [...ny].reverse()))]],
      ],
      note: `Lines of 220 kilovolts and over, and direct-current links. The state figures for losses stop in ${ly}: a newer edition of the handbook gives its tables only as files that can't be read automatically. A map of the lines, which the US page has, would need the grid companies' own drawings.`,
    };
  },
  use(s, D) {
    const U = [['ind', 'Industry', C.s1], ['res', 'Homes', C.accent], ['farm', 'Farms', C.ok], ['serv', 'Shops, offices and public services', C.s3], ['tra', 'Railways and other transport', C.s4], ['rest', 'Not specified', C.ref]], ys = Object.keys(D.use), y1 = ys[ys.length - 1], y0 = ys[0], u = (k) => fyPts(Object.fromEntries(ys.map((y) => [y, D.use[y][k]]))), fin = u('final'), rows = [...U.map(([k, n]) => ({ n, v: D.use[y1][k], b: D.use[y0][k] })), { n: 'All users', v: D.use[y1].final, b: D.use[y0].final }];
    const P = D.prices, pt = (o) => Object.keys(o).sort().map((d) => [T(d), o[d]]), cpi = pt(P.cpi), all = S(D.india, 'CPI'), c0 = cpi[0], a0 = at(all, c0[0]), base = (p, b) => p.map(([t, v]) => [t, (v / b) * 100]), allIn = all.filter(([t]) => t >= c0[0] && t <= last(cpi)[0]), up = (val(cpi) / c0[1] - 1) * 100, upA = (last(allIn)[1] / a0[1] - 1) * 100;
    const w = pt(P.wpi), wold = pt(P.wpiold), kind = (k) => pt(P.kinds[k] || {});
    return {
      tiles: [...U.slice(0, 5).map(([k, n]) => [u(k), n, twh, 'the year']), [fin, 'All users', twh, 'the year']],
      points: [
        `Industry uses ${P0((D.use[y1].ind / D.use[y1].final) * 100)} of the electricity that reaches customers, homes ${P0((D.use[y1].res / D.use[y1].final) * 100)} and farms ${P0((D.use[y1].farm / D.use[y1].final) * 100)}. Farms use it to pump water, and in many states pay little or nothing for it.`,
        `All use grew by ${P0((D.use[y1].final / D.use[y0].final - 1) * 100)} between ${y0} and ${y1}. Homes used ${(D.use[y1].res / D.use[y0].res).toFixed(1)} times as much at the end as at the start.`,
        `What homes pay for a unit rose by ${P0(up)} between ${fmt.month(c0[0])} and ${fmt.month(last(cpi)[0])}, while all consumer prices rose by ${P0(upA)}. States set the price, and many hold it down with public money.`,
      ],
      groups: [
        ['Who uses it', 'What reaches customers, by financial year.', [
          chart('Electricity used, by user', ES, 'y', twh, U.slice(0, 5).map(([k, n, c]) => line(n, u(k), c)), { full: true, zero: true, span: true, tall: true, tipFmt: twh }),
        ], [box(`Electricity used, ${y1}`, `${ES}, calculated`, table([{ label: 'User', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => n0(x.v) }, { label: 'Share', num: true, get: (x) => P1((x.v / D.use[y1].final) * 100) }, { label: `In ${y0}, TWh`, num: true, get: (x) => n0(x.b) }, { label: 'Change', num: true, get: (x) => sg((x.v / x.b - 1) * 100, 0) }], rows))]],
        ['Prices', 'India publishes how prices move, not one average price, because each state sets its own.', [
          chart(`Price of a unit for homes, and all consumer prices (${fmt.month(c0[0])} = 100)`, `${MO}, 2012 index, calculated`, 'm', (v) => v.toFixed(0), [line('Electricity', base(cpi, c0[1]), C.accent), line('All consumer prices', base(allIn, a0[1]), C.ref)], { full: true, span: true, tipFmt: (v) => v.toFixed(1) }),
          chart('Wholesale price of electricity (2022-23 = 100)', MO, 'm', (v) => v.toFixed(0), [line('All sources', w, C.accent), line('Coal and gas plants', kind('Thermal Electricity'), C.ref), line('Sun', kind('Solar'), C.ok), line('Wind', kind('Wind'), C.s3)], { full: true, tipFmt: (v) => v.toFixed(1) }),
          chart('Wholesale price of electricity, older index (2011-12 = 100)', MO, 'm', (v) => v.toFixed(0), [line('All sources', wold)], { full: true, tipFmt: (v) => v.toFixed(1) }),
        ]],
      ],
      pick: [0, 1],
      note: 'The figures by user take in the power that factories make for themselves, so they come to more than the grid alone supplies; the newest year is provisional. The consumer price of electricity on the 2012 base ended in December 2025; the new index has not been joined to it here. Average prices by state and by kind of customer, which the US page has, are published by the authority only as documents.',
    };
  },
};
const gwS = (v) => (v >= 10 ? gw(v) : v >= 1 ? gw1(v) : `${v.toFixed(2)} GW`), sg1 = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`, fyEnd = (t) => `${year(t) - 1}-${String(year(t)).slice(2)}`, first12 = (p) => p[0];
const short = (t) => t.replace(/\s*(under|associated)?\s*[-(]?\s*(under )?project\b.*$/i, '').replace(/\s*\((Transmission|SPV).*$/i, '').replace(/\s*(under )?Project:.*$/i, '').replace(/\bS\/s\b/g, '').replace(/\s+/g, ' ').trim();

function states(root, D, params, setParam) {
  const st = D.states, C0 = st.cap, N = st.need, G = st.green, pop = (c) => new Map(fyPts(D.R.t.pop?.[c])), IN = 'IN', capOf = (c, f) => (c === IN ? null : Object.entries(C0[c] || {}).map(([d, v]) => [T(d), f(v)]).filter((p) => p[1] != null)), fy = (o, f) => fyPts(Object.fromEntries(Object.entries(o || {}).map(([y, v]) => [y, f(v)]).filter((p) => p[1] != null)));
  const codes = Object.keys(C0), whole = (f, g) => { const o = {}; for (const c of codes) for (const [d, v] of Object.entries(C0[c])) { const x = (o[d] ||= [0, 0, 0, 0, 0]); v.forEach((q, i) => { x[i] += q; }); } return Object.entries(o).sort().map(([d, v]) => [T(d), f(v)]); };
  const cap = (f) => (c) => (c === IN ? whole(f) : capOf(c, f)), S1 = (k) => S(D, k), months = `end of ${fmt.month(last(S1('CALL'))[0]).split(' ')[0]}`;
  const national = r12(S1('NEED')).filter(([t]) => new Date(t).getUTCMonth() === 2).map(([t, v]) => [Date.UTC(year(t) - 1, 9, 1), v]);
  stateExplorer(root, D.R, {
    cap: { label: 'Capacity of all power stations, GW', short: 'Capacity', f: gwS, src: CEA, cd: 1, least: 30, about: `What the power stations in each state could make at once, at the ${months} each year.`, hist: cap((v) => v[4]) },
    clean: { label: 'Sun, wind and other renewables, share of capacity', short: 'Renewables', f: P0, src: `${CEA}, calculated`, least: 30, about: 'Share of each state\'s capacity that is sun, wind, small hydro or biomass. Large dams are left out.', hist: cap((v) => (v[4] ? (v[0] / v[4]) * 100 : null)) },
    green: { label: 'Sun, wind and other renewables, GW', short: 'Renewables, GW', f: gwS, src: CEA, cd: 1, least: 30, about: `Capacity at the ${months} each year.`, hist: cap((v) => v[0]) },
    sun: { label: 'Electricity from the sun, TWh a year', short: 'Sun', f: (v) => twh1(v), src: `${GI}, calculated`, per: fyName, least: 8, noUK: true, about: 'What solar farms in each state sent to the grid in the financial year. States that made less than 0.05 TWh are left out.', hist: (c) => fy(G[c], (v) => (v[1] >= 0.05 ? v[1] : null)) },
    wind: { label: 'Electricity from wind, TWh a year', short: 'Wind', f: (v) => twh1(v), src: `${GI}, calculated`, per: fyName, least: 5, noUK: true, about: 'What wind farms in each state sent to the grid in the financial year. Only eight or so states have wind enough.', hist: (c) => fy(G[c], (v) => (v[0] >= 0.05 ? v[0] : null)) },
    need: { label: 'Electricity needed, TWh a year', short: 'Need', f: (v) => (v >= 10 ? twh(v) : twh1(v)), src: CEA, change: 'pct', per: fyName, least: 30, about: 'What customers in each state would have used in the financial year if there had been no cuts.', hist: (c) => (c === IN ? national : fy(N[c], (v) => v[0])) },
    each: { label: 'Electricity supplied per person, units a year', short: 'Per person', f: (v) => fmt.num(v), src: `${CEA} and Reserve Bank of India, calculated`, change: 'pct', per: fyName, least: 25, noUK: true, about: 'Kilowatt-hours supplied in the financial year for each resident, before losses on the way. The number of people is an official estimate, since the last census was in 2011.', hist: (c) => { const P = pop(c); return fy(N[c], (v) => v[1]).filter(([t]) => P.get(t)).map(([t, v]) => [t, (v * 1000) / P.get(t)]); } },
    peak: { label: 'Highest demand met in the year, GW', short: 'Peak', f: gw1, src: CEA, change: 'pct', per: fyName, least: 30, noUK: true, about: 'The most power each state drew at one moment in the financial year. States peak at different hours, so they do not add up to the national figure.', hist: (c) => fy(N[c], (v) => v[2]) },
    lost: { bad: true, label: 'Electricity lost on the way, share of what is sent out', short: 'Losses', f: P1, src: HB, per: fyName, least: 25, about: 'Power that no customer paid for: heat in the wires, theft and faulty meters.', hist: (c) => fyPts(D.losses[c]) },
  }, params, setParam);
  root.append(note('Power stations are counted in the state they stand in, whoever uses the power. The Damodar Valley Corporation, which supplies parts of Jharkhand and West Bengal on its own, is left out of both. Sources: Central Electricity Authority and Grid India, by way of the India Data Portal; Reserve Bank of India.'));
}

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D;
  try { const [a, R, india] = await Promise.all([load('in_power.json'), ['states', 'stations', 'need', 'grid'].includes(sub) ? withMap() : null, sub === 'use' ? load('in.json') : null]); D = { ...a, R, india }; } catch (e) { root.append(viewHead('Power and utilities', INTRO[sub]), failed('India electricity', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Power and utilities', [INTRO[sub], ...(sub === 'made' ? [' For all energy, not only power, see ', h('a', { href: '#in-energyflows' }, 'Energy flows'), '.'] : [])]));
  if (sub === 'states') { states(root, D, params, setParam); return; }
  const page = PAGES[sub]((id) => S(D, id), D), grids = [];
  if (page.tiles) root.append(tileRow(page.tiles));
  root.append(...section('What the numbers say', '', h('ul', { class: 'insights' }, page.points.map((x) => h('li', {}, x)))));
  if (page.lead) root.append(...section(page.lead[0], page.lead[1], ...page.lead[2]));
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  if (page.groups.some((g) => g[2].some((c) => !c.full))) root.append(controls(rc.node));
  for (const [title, about, specs, extra] of page.groups) {
    const g = specs.length ? chartGrid(specs, rc.x0) : null;
    if (g) grids.push(g);
    root.append(...section(title, about, ...[g?.node, ...(extra || [])].filter(Boolean).flatMap((n, i) => (i ? [h('div', { style: 'height:var(--space-md)' }), n] : [n]))));
  }
  const specs = page.groups.flatMap((g) => g[2]), cp = specs.length > 1 ? combinePanel(specs, rc.x0, { pick: page.pick || [0, 1] }) : null;
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node)); }
  root.append(note(`${page.note} Sources: Central Electricity Authority and Grid India, by way of the India Data Portal (Open Data Commons Attribution License)${sub === 'use' ? ', and the Ministry of Statistics' : sub === 'grid' ? '; Reserve Bank of India; Ministry of Power' : ''}.`));
}
