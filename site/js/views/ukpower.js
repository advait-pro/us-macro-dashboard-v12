// UK, Power and utilities: how electricity is made, every large power station on a map, what is planned, the cables to other countries, who uses it and what it costs.
// Data: scripts/uk_power.py, from the Department for Energy Security and Net Zero.
import { h, el, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load, S, T, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, note, panel, panels, readingCell, table, control, select } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { miniMap } from './oilgas.js';
import { pct, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';

export const SUBS = [['made', 'How it is made'], ['plants', 'Power stations map'], ['capacity', 'What has been built'], ['coming', 'What is planned'], ['links', 'Links with neighbours'], ['use', 'Who uses it'], ['prices', 'Prices']];
const DK = 'Digest of UK Energy Statistics', ET = 'Energy Trends', QEP = 'Quarterly Energy Prices', P0 = pct(0), P1 = pct(1), Y = (y) => Date.UTC(y, 0, 1);
const twh = (v) => `${fmt.num(v)} TWh`, twh1 = (v) => `${v.toFixed(1)} TWh`, gw = (v) => `${v.toFixed(0)} GW`, gw1 = (v) => `${v.toFixed(1)} GW`, p = (v) => `${v.toFixed(0)}p`, p1 = (v) => `${v.toFixed(1)}p`, gbp = (v) => `£${fmt.num(v)}`, n0 = (v) => Math.round(v).toLocaleString('en-US');
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const sum = (...ps) => combine(ps[0], ps.slice(1), (...v) => v.reduce((a, b) => a + b, 0), 6), minus = (a, b) => combine(a, [b], (x, y) => x - y, 6), share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 6);
const year = (t) => new Date(t).getUTCFullYear(), first = (a) => a[0][1], val = (a) => last(a)[1], big = (a) => a.reduce((x, y) => (y[1] > x[1] ? y : x)), add = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const box = (title, src, ...k) => panels(1, h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, title), h('span', { class: 'src' }, src)), ...k));
const F = { sea: ['Wind at sea', 'var(--og-lng)'], land: ['Wind on land', 'var(--og-spr)'], sun: ['Sun', 'var(--og-prod)'], gas: ['Gas', 'var(--og-gas)'], nuc: ['Nuclear', 'var(--og-hgl)'], bio: ['Wood, biogas and waste', 'var(--og-rail)'], batt: ['Batteries', 'var(--og-port)'], store: ['Pumped water and other stores', 'var(--og-stor)'], hydro: ['Rivers and dams', 'var(--og-crude)'], tide: ['Tides and waves', 'var(--og-hub)'], oil: ['Oil', 'var(--og-ref)'], other: ['Other', 'var(--og-proc)'] };
const INTRO = {
  made: 'Where the UK\'s electricity comes from, by the quarter and by the year, since coal made two-fifths of it.',
  plants: 'The power stations, wind farms and solar farms run by the UK\'s large generators: where each is, what it runs on, how big it is and who runs it.',
  capacity: 'What the UK could make if everything ran at once, how hard each kind of plant works, and the batteries that have been added.',
  coming: 'Wind farms, solar farms and batteries in the planning system: what is being built, what has permission and what is still waiting for it.',
  links: 'The cables under the sea to France, Norway, Belgium, the Netherlands, Denmark and Ireland, and which way the power flows.',
  use: 'Who uses the UK\'s electricity: homes, shops and offices, factories and transport, and how much a home uses in each region.',
  prices: 'What homes and firms pay for electricity, how it differs from region to region, and how it compares with the European Union.',
};
const bars = (title, src, cats, series, yFmt, label, more = {}) => {
  const q = panel(title, src);
  if (series.length > 1) q.head.after(legend(series.map((x) => ({ ...x, box: true }))));
  if (more.tall) q.body.classList.add('tall');
  requestAnimationFrame(() => barChart(q.body, { cats, series, yFmt, label, ...more }));
  return panels(1, q.node);
};
const rowBars = (title, src, rows, max, note1) => box(title, src, ...rows.map((r) => h('div', { class: 'pw-bar' }, h('span', { class: 'n' }, r.n), h('span', { class: 't' }, ...Object.keys(F).filter((k) => r.by[k]).map((k) => h('i', { title: `${F[k][0]}: ${gw1(r.by[k] / 1000)}`, style: `width:${(r.by[k] / max) * 100}%;background:${F[k][1]}` }))), h('b', {}, (r.v / 1000).toFixed(1)))), note1 && h('p', { class: 'note' }, note1));

// the map: a button for each kind of plant, a region, a size and a name to look for, and a box with the details of the one picked
function siteMap(g, { rows, mw, tip, info, hollow, empty, what, sizes }) {
  const kinds = Object.keys(F).filter((k) => rows.some((r) => r[5] === k)), off = new Set(), dots = [];
  const mapBox = h('div', { class: 'og-mini' }), detail = h('div', { class: 'og-detail', 'aria-live': 'polite' }, h('p', { class: 'note' }, empty)), count = h('span', { class: 'og-count' });
  let q = '', reg = '', min = 0, api = null, on = null;
  const paint = () => {
    let n = 0, t = 0;
    rows.forEach((r, i) => { const show = !off.has(r[5]) && (!reg || r[1] === reg) && r[mw] >= min && (!q || `${r[0]} ${r[2]}`.toLowerCase().includes(q)); dots[i].style.display = show ? '' : 'none'; if (show) { n++; t += r[mw]; } });
    count.textContent = `${n0(n)} shown, ${gw1(t / 1000)}`;
  };
  const search = h('input', { type: 'search', class: 'og-search', placeholder: `${what} or company`, 'aria-label': `Find a ${what.toLowerCase()} or company` });
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); paint(); });
  const regs = [...new Set(rows.map((r) => r[1]))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const go = (v) => { reg = v; const i = g.states.findIndex((s) => s.st === v); api.zoomTo(i < 0 ? null : api.svg.querySelectorAll('.og-states path')[i].getBBox()); paint(); };
  const chips = kinds.map((k) => { const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', style: `--c:${F[k][1]}`, onclick: () => { if (off.has(k)) off.delete(k); else off.add(k); b.setAttribute('aria-pressed', String(!off.has(k))); paint(); } }, h('i', { class: 'sw', style: `background:${F[k][1]}` }), F[k][0]); return b; });
  api = miniMap(mapBox, g, (svg, { show, hide }) => {
    svg.style.aspectRatio = `${g.frame[0]} / ${g.frame[1]}`;
    svg.setAttribute('aria-label', `Map of the United Kingdom with ${n0(rows.length)} sites`);
    const gr = el('g', { class: 'pw-dots' }, svg);
    rows.forEach((r, i) => { const c = el('circle', { cx: r[3], cy: r[4], r: 1.2 + Math.sqrt(r[mw]) * 0.17, class: hollow && hollow(r) ? 'hollow' : '', style: `--c:${F[r[5]][1]}` }, gr); c.dataset.i = i; dots.push(c); });
    const of = (e) => { const c = e.target.closest('.pw-dots circle'); return c && rows[+c.dataset.i]; };
    svg.addEventListener('mousemove', (e) => { const r = of(e); if (r) show(e, tip(r)); else hide(); });
    svg.addEventListener('mouseleave', hide);
    svg.addEventListener('click', (e) => {
      const r = of(e); if (!r) return;
      on?.classList.remove('picked'); on = e.target.closest('circle'); on.classList.add('picked');
      detail.replaceChildren(h('h3', {}, r[0]), h('table', { class: 'og-kv' }, info(r).filter(([, v]) => v != null && v !== '').map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v)))));
      if (window.innerWidth < 960) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });
  paint();
  return [controls(control('Region', select([['', 'All of the UK'], ...regs.map((r) => [r, r])], '', go, 'Region')), control('Size', select(sizes.map((v) => [v, v ? `${n0(v)} MW and over` : 'All sizes']), 0, (v) => { min = +v; paint(); }, 'Size')), control('Find', search), count),
    h('div', { class: 'og-chips' }, chips), h('div', { class: 'og-wrap' }, h('div', { class: 'og-main' }, mapBox), detail)];
}
const byKind = (rows, key, mw) => { const o = {}; for (const r of rows) { const x = (o[r[key]] ||= { n: r[key], v: 0, c: 0, by: {} }); x.v += r[mw]; x.c++; x.by[r[5]] = (x.by[r[5]] || 0) + r[mw]; } return Object.values(o).sort((a, b) => b.v - a.v); };

const PAGES = {
  made(s) {
    const y = (k) => s(`Y${k}`), all = y('ALL'), q = (k) => s(`Q${k}`), KIND = [['GAS', 'Gas', C.s1], ['WIND', 'Wind', C.ok], ['NUC', 'Nuclear', C.s4], ['BIO', 'Wood, biogas and waste', C.s3], ['SUN', 'Sun', C.accent], ['COAL', 'Coal', C.ref]];
    const [t1, total] = last(all), y1 = year(t1), Y5 = Y(y1 - 5), r12 = (k) => rolling(q(k), 4), rows = [['GAS', 'Gas'], ['SEA', 'Wind at sea'], ['LAND', 'Wind on land'], ['BIO', 'Wood, biogas and waste'], ['NUC', 'Nuclear'], ['SUN', 'Sun'], ['HYDRO', 'Rivers and dams'], ['OTHER', 'Other fuels'], ['STORE', 'Given back by batteries and pumped water'], ['OIL', 'Oil'], ['COAL', 'Coal'], ['TIDE', 'Tides and waves']].map(([k, n]) => ({ n, v: at(y(k), t1)[1], b: at(y(k), Y5)[1] })).sort((a, b) => b.v - a.v);
    rows.push({ n: 'All sources', v: total, b: at(all, Y5)[1] });
    const top = big(all), coal0 = y('COAL')[0], coalEnd = y('COAL').find(([, v]) => v < 0.05), wq = (k, m) => { const a = q(k).slice(-12).filter(([t]) => new Date(t).getUTCMonth() === m); return a.reduce((n, x) => n + x[1], 0) / a.length; };
    const ren = share(y('REN'), all), half = ren.find(([, v]) => v > 50), wg = share(r12('WIND'), r12('ALL')), gg = share(r12('GAS'), r12('ALL')), co = s('CO2ALL');
    return {
      tiles: [[r12('ALL'), 'Electricity made', twh, 'last 12 months'], [wg, 'From wind', P1, 'last 12 months, calculated'], [gg, 'From gas', P1, 'last 12 months, calculated'], [share(r12('NUC'), r12('ALL')), 'From nuclear', P1, 'last 12 months, calculated'], [share(r12('SUN'), r12('ALL')), 'From the sun', P1, 'last 12 months, calculated'], [co, 'Carbon dioxide for each kWh supplied', (v) => `${v.toFixed(0)} g`, 'the year']],
      points: [
        `Coal made ${P0((coal0[1] / first(all)) * 100)} of the UK's electricity in ${year(coal0[0])}.${coalEnd ? ` In ${year(coalEnd[0])} it made none: the last coal plant, Ratcliffe-on-Soar, closed at the end of September 2024.` : ''}`,
        ...(half ? [`Renewable sources first made more than half of the UK's electricity over a whole year in ${year(half[0])}. In ${y1} their share was ${P1(val(ren))}. That counts wood, biogas and part of the waste that is burned, as well as wind, sun and water.`] : []),
        `Over the last three years wind made ${twh1(wq('WIND', 0))} in an average January to March and ${twh1(wq('WIND', 6))} in a July to September. The sun did the opposite: ${twh1(wq('SUN', 0))} and ${twh1(wq('SUN', 6))}.`,
        `The UK made ${twh(total)} in ${y1}, ${P0((1 - total / top[1]) * 100)} less than at the peak in ${year(top[0])}. Appliances and factories use less than they did, and more power is bought from abroad.`,
      ],
      groups: [
        ['Year by year', 'Everything that is made, small plants and factories\' own power stations included.', [
          chart('Electricity made, by source', DK, 'y', twh, KIND.map(([k, n, c]) => line(n, y(k), c)), { full: true, zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Share from renewable, low-carbon and fossil sources', `${DK}, calculated`, 'y', P0, [line('Renewable', ren, C.ok), line('Low-carbon: renewable and nuclear', share(y('LOW'), all), C.s4), line('Coal, oil and gas', share(y('FOSSIL'), all), C.ref)], { full: true, zero: true, tipFmt: P1 }),
          chart('Carbon dioxide for each kWh supplied', `${DK}, estimates`, 'y', (v) => `${v.toFixed(0)} g`, [line('All sources together', co, C.accent), line('Gas plants alone', s('CO2GAS'))], { full: true, zero: true }),
        ], [box(`Where it came from, ${y1}`, `${DK}, calculated`, table([{ label: 'Source', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => x.v.toFixed(1) }, { label: 'Share', num: true, get: (x) => P1((x.v / total) * 100) }, { label: `In ${y1 - 5}, TWh`, num: true, get: (x) => x.b.toFixed(1) }], rows))]],
        ['Quarter by quarter', 'Wind is strongest in winter and the sun in summer. Gas fills in.', [
          chart('Wind and sun, a quarter', ET, 'q', twh, [line('Wind', q('WIND'), C.ok), line('Sun', q('SUN'), C.accent)], { zero: true, tipFmt: twh1 }),
          chart('Gas, nuclear and coal, a quarter', ET, 'q', twh, [line('Gas', q('GAS')), line('Nuclear', q('NUC'), C.s4), line('Coal', q('COAL'), C.ref)], { zero: true, tipFmt: twh1 }),
          chart('Wind and gas, share of the last 12 months', `${ET}, calculated`, 'q', P0, [line('Wind', wg, C.ok), line('Gas', gg)], { zero: true, span: true, tipFmt: P1 }),
        ]],
      ],
      pick: [0, 1],
      note: 'Output is counted before what the plants use themselves. The share from renewable sources is the department\'s own measure and counts only the part of household waste that once grew. Burning wood is counted as renewable, and its carbon dioxide is left out of the grams above; most of the wood is shipped from abroad. The latest quarters are provisional.',
    };
  },
  plants(s, D, M) {
    const A = M.plants, tot = A.reduce((a, r) => a + r[6], 0), own = byKind(A, 2, 6), regs = byKind(A, 1, 6), sm = D.stations.summary, all = sm['All Generators|Total'], top = A[0], old = A.filter((r) => r[5] === 'gas' && r[7] && r[7] < 2001), gas = A.filter((r) => r[5] === 'gas'), five = own.slice(0, 5).reduce((a, x) => a + x.v, 0), nuc = A.filter((r) => r[5] === 'nuc');
    const cap = (a) => a.reduce((x, r) => x + r[6], 0);
    return {
      points: [
        `The list holds ${n0(A.length)} sites with ${gw(tot / 1000)} between them, out of ${gw(all / 1000)} in the whole country. The rest is in small plants, factories and roofs, which are counted but not listed one by one.`,
        `The largest is ${top[0].replace(/ Biomass Units$/, '')} in ${top[1].replace('Yorkshire and the Humber', 'Yorkshire')}, at ${n0(top[6])} MW. It was built for coal and now burns wood pellets.`,
        `${nuc.length} nuclear stations are left, with ${gw1(cap(nuc) / 1000)}. All but Sizewell B opened in the 1980s.`,
        `Of the gas plants on the list, ${P0((cap(old) / cap(gas)) * 100)} by size opened before 2001, so a large part of the country's reserve for still, dark days is more than 25 years old.`,
        `The five companies with the most run ${P0((five / tot) * 100)} of the capacity listed.`,
      ],
      lead: ['Every station of the large generators', `As at the end of ${M.asof}. The size of a circle follows the plant's capacity and its colour what it runs on.`, siteMap(M, { rows: A, mw: 6, what: 'Station', sizes: [0, 50, 100, 500, 1000], empty: 'Point at a station for its name. Click or tap it for its details. Drag to move the map; scroll, pinch or use the buttons to zoom.', tip: (r) => [r[0], `${F[r[5]][0]}, ${n0(r[6])} MW`, r[2]], info: (r) => [['Runs on', F[r[5]][0]], ['Capacity', `${fmt.num(r[6], r[6] < 10 ? 1 : 0)} MW`], ['Company', r[2]], ['Region', r[1]], ['Opened', r[7]]] })],
      groups: [
        ['Who runs them', 'The company that reports the station. It is usually the owner, but it can be one that runs the site for others.', [], [rowBars('The 15 companies with the most capacity, GW', `${DK}, calculated`, own.slice(0, 15), own[0].v),
          box('The 25 largest stations', DK, table([{ label: 'Station', get: (r) => r[0] }, { label: 'Runs on', get: (r) => F[r[5]][0] }, { label: 'MW', num: true, get: (r) => n0(r[6]) }, { label: 'Company', get: (r) => r[2] }, { label: 'Region', get: (r) => r[1] }, { label: 'Opened', num: true, get: (r) => r[7] || '' }], A.slice(0, 25)))]],
        ['Where they are', 'By nation and region. Wind farms at sea are counted with the region their company gave.', [], [rowBars('Capacity by nation and region, GW', `${DK}, calculated`, regs, regs[0].v)]],
      ],
      note: 'The list covers stations of the companies the department calls major power producers, down to the smallest wind turbine they own. The places are as the companies gave them and have not been checked. How much each station made in the year is not published, so the load factors on the US map have no match here; those by kind of plant are under What has been built. Batteries are not on this list. A map of the grid\'s own lines, which the US page has, would need the network companies\' files, which are under licences of their own.',
    };
  },
  capacity(s, D) {
    const c = (k) => s(`C${k}`), from = Y(2000), cut = (a) => a.filter(([t]) => t >= from), wind = sum(c('SEA'), c('LAND')), sun = s('MSUN'), y1 = year(last(c('SUN'))[0]), fossil = sum(c('COAL'), c('GAS'), c('OIL'), c('MIXED')), added = (a) => a.slice(1).map(([t, v], i) => [t, v - a[i][1]]), KIND = [['SEA', 'Wind at sea'], ['LAND', 'Wind on land'], ['SUN', 'Sun'], ['HYDRO', 'Rivers and dams'], ['GAS', 'Gas, large plants'], ['NUC', 'Nuclear']];
    const rows = KIND.map(([k, n]) => ({ n, gw: val(c(k)), was: at(c(k), Y(y1 - 10))[1], l: val(s(`L${k}`)), l10: at(s(`L${k}`), Y(y1 - 10))[1] })), l = (n) => rows.find((r) => r.n === n).l, ys = c('SUN').map(([t]) => year(t)).filter((y) => y > 2009), B = [['Sun', c('SUN'), C.accent], ['Wind at sea', c('SEA'), C.ok], ['Wind on land', c('LAND'), C.s3], ['Batteries', c('BATT'), C.s4]].map(([name, a, color]) => ({ name, color, values: Object.fromEntries(added(a).map(([t, v]) => [year(t), v])) })), peak = s('PEAK'), pk = big(peak), bt = c('BATT');
    return {
      tiles: [[sun, 'Solar panels', gw1, 'end of the month'], [c('SEA'), 'Wind at sea', gw1, 'end of the year'], [c('LAND'), 'Wind on land', gw1, 'end of the year'], [c('GAS'), 'Gas', gw1, 'end of the year'], [c('NUC'), 'Nuclear', gw1, 'end of the year'], [bt, 'Large batteries', gw1, 'end of the year']],
      points: [
        `A gigawatt is not worth the same everywhere. In ${y1} the average turbine at sea made ${P0(l('Wind at sea'))} of what it could have made running flat out all year, one on land ${P0(l('Wind on land'))}, and a solar panel ${P0(l('Sun'))}.`,
        `The large gas plants ran at ${P0(l('Gas, large plants'))} of their limit in ${y1}, against ${P0(first(s('LGAS')))} in ${year(s('LGAS')[0][0])}. They now stand by for the hours when wind and sun fall short.`,
        `Large batteries went from ${gw1(at(bt, Y(y1 - 5))[1])} at the end of ${y1 - 5} to ${gw1(val(bt))} at the end of ${y1}. That is how fast they can give power back, not how long they last.`,
        `The most the country drew at one moment in ${y1} was ${gw1(val(peak))}. The record in these figures is ${gw1(pk[1])}, in ${year(pk[0])}.`,
      ],
      groups: [
        ['Year by year', 'The most each kind of plant could make at one moment, at the end of the year.', [
          chart('Capacity by source', DK, 'y', gw, [line('Gas', cut(c('GAS'))), line('Wind, on land and at sea', cut(wind), C.ok), line('Sun', cut(c('SUN')), C.accent), line('Coal', cut(c('COAL')), C.ref), line('Nuclear', cut(c('NUC')), C.s4), line('Large batteries', cut(bt), C.s3)], { full: true, zero: true, span: true, tall: true, tipFmt: gw1 }),
          chart('Coal, oil and gas against wind and sun', `${DK}, calculated`, 'y', gw, [line('Coal, oil and gas', cut(fossil), C.ref), line('Wind and sun', cut(sum(wind, c('SUN'))), C.ok)], { full: true, zero: true, tipFmt: gw1 }),
          chart('The most drawn at one moment in the year', DK, 'y', gw, [line('Highest demand met', peak, C.accent)], { full: true, zero: true, tipFmt: gw1 }),
        ], [bars('Added in the year, less what was shut down', `${DK}, calculated`, ys, B, gw1, 'Capacity added each year')]],
        ['How hard each kind works', 'What a plant made in the year as a share of what it could have made running flat out.', [
          chart('Load factors', DK, 'y', P0, [line('Nuclear', s('LNUC'), C.s4), line('Gas, large plants', s('LGAS')), line('Wind at sea', s('LSEA'), C.ok), line('Wind on land', s('LLAND'), C.s3), line('Sun', s('LSUN'), C.accent)], { full: true, zero: true, span: true, tall: true, tipFmt: P1 }),
        ], [box(`Capacity and load factors, ${y1}`, DK, table([{ label: 'Source', get: (x) => x.n }, { label: 'Capacity, GW', num: true, get: (x) => x.gw.toFixed(1) }, { label: `In ${y1 - 10}, GW`, num: true, get: (x) => x.was.toFixed(1) }, { label: 'Load factor', num: true, get: (x) => P1(x.l) }, { label: `Load factor in ${y1 - 10}`, num: true, get: (x) => P1(x.l10) }], rows))]],
        ['Solar panels by size', 'Up to 10 kilowatts is mostly on houses; over 5 megawatts is mostly fields.', [
          chart('Solar panels by size', `${ET}, end of the month`, 'm', gw, [line('Up to 10 kW', s('SROOF'), C.accent), line('10 kW to 5 MW', s('SMID')), line('Over 5 MW', s('SBIG'), C.ok)], { zero: true, tipFmt: gw1 }),
        ]],
      ],
      pick: [0, 1],
      note: 'Wind, sun and water are given at their full rating. The department also publishes a smaller figure for them, scaled to what can be counted on, which is not used here. Gas, coal and nuclear are what the plants can send out. Load factors for wind and sun use the average of the capacity at the start and end of the year. Solar capacity for the latest months is provisional and is usually raised later, as more roofs are registered. For some earlier years the monthly table has been revised and the yearly one has not, so they can differ by up to 3%.',
    };
  },
  coming(s, D, M) {
    const R = D.stations, X = R.totals, ST = [['b', 'Being built'], ['g', 'Has permission, not started'], ['a', 'Waiting for permission']], cell = (k, x) => X[k]?.[x]?.[1] || 0, ks = Object.keys(F).filter((k) => X[k]).sort((a, b) => ST.reduce((q, [x]) => q + cell(b, x) - cell(a, x), 0)), of = (x) => ks.reduce((q, k) => q + cell(k, x), 0) / 1000, tot = of('b') + of('g') + of('a');
    const nm = Object.fromEntries(ST), ys = Object.keys(R.built).filter((y) => +y >= 2010 && +y < +R.plans_asof.slice(-4)), P = M.plans, sea = P.filter((r) => r[5] === 'sea' && r[7] === 'b').slice(0, 3), end = Date.parse(`1 ${R.plans_asof} UTC`), day = (r) => (r[8] && T(`${r[8]}-01`) <= end ? fmt.month(T(`${r[8]}-01`)) : '');
    const tab = ks.map((k) => ({ n: F[k][0], ...Object.fromEntries(ST.map(([x]) => [x, cell(k, x) / 1000])), c: ST.reduce((q, [x]) => q + (X[k][x]?.[0] || 0), 0) })); tab.push({ n: 'All together', b: of('b'), g: of('g'), a: of('a'), c: tab.reduce((q, x) => q + x.c, 0) });
    const built = ys.map((y) => add(R.built[y]) / 1000), avg = built.slice(-5).reduce((a, b) => a + b, 0) / 5, regs = byKind(P.filter((r) => r[7] === 'b'), 1, 6);
    return {
      cells: [[`${gw(of('b'))}`, 'Being built', `${P0((of('b') / tot) * 100)} of the plans`], [gw(of('g')), 'Has permission, not started', `${P0((of('g') / tot) * 100)} of the plans`], [gw(of('a')), 'Waiting for permission', `${P0((of('a') / tot) * 100)} of the plans`]],
      points: [
        `The planning system holds ${gw(tot)} of wind farms, solar farms, batteries and other renewable plants, ${(tot / (R.summary['All Generators|Total'] / 1000)).toFixed(1)} times what all the country's power stations can make today. Much of it will never be built: in the last five full years an average of ${gw1(avg)} a year was finished.`,
        `Batteries are the largest group, at ${gw(ST.reduce((q, [x]) => q + cell('batt', x), 0) / 1000)}, but only ${gw1(cell('batt', 'b') / 1000)} of that is being built. A battery stores power and makes none.`,
        ...(sea.length === 3 ? [`The largest wind farms being built at sea are ${sea[0][0]} (${n0(sea[0][6])} MW), ${sea[1][0].replace(/ \(was.*$/, '')} (${n0(sea[1][6])} MW) and ${sea[2][0].replace(/ \(.*$/, '')} (${n0(sea[2][6])} MW). Parts of them may already be sending power ashore.`] : []),
        `Of the projects with permission, ${n0(R.late[0])} with ${gw(R.late[1] / 1000)} have passed the date on which their permission was due to run out. Some of them have made a start that keeps it alive; others are probably dead.`,
      ],
      lead: ['Where they are planned', `Projects of 20 MW and over, as at the end of ${R.plans_asof}. A filled circle is being built. A hollow one has permission or is waiting for it.`, siteMap(M, { rows: P, mw: 6, what: 'Project', sizes: [0, 50, 100, 500, 1000], hollow: (r) => r[7] !== 'b', empty: 'Point at a project for its name. Click or tap it for its details.', tip: (r) => [r[0], `${F[r[5]][0]}, ${n0(r[6])} MW`, nm[r[7]]], info: (r) => [['Kind', F[r[5]][0]], ['Capacity', `${n0(r[6])} MW`], ['Stage', nm[r[7]]], ['Company', r[2]], ['Region', r[1]], [{ b: 'Work began', g: 'Permission given', a: 'Applied' }[r[7]], day(r)]] })],
      groups: [
        ['How much, and how far along', 'By what the plant runs on.', [], [bars('Planned, by kind and stage, GW', 'Renewable Energy Planning Database, calculated', ks.slice(0, 6), ST.map(([x, name], i) => ({ name, color: [C.ok, C.s1, C.ref][i], values: Object.fromEntries(ks.map((k) => [k, cell(k, x) / 1000])) })), gw, 'Planned capacity by kind and stage', { stacked: true, tall: true, catFmt: (k) => ({ store: 'Pumped water', bio: 'Wood, waste' })[k] || F[k][0] }),
          box('The plans in numbers, GW', 'Renewable Energy Planning Database, calculated', table([{ label: 'Kind', get: (x) => x.n }, { label: 'Projects', num: true, get: (x) => n0(x.c) }, ...ST.map(([x, n]) => ({ label: n, num: true, get: (r) => r[x].toFixed(1) }))], tab))]],
        ['What has been finished', 'Projects that started up, by the year they did so.', [], [bars('Finished each year, GW', 'Renewable Energy Planning Database, calculated', ys, [['sea', 'Wind at sea', C.ok], ['land', 'Wind on land', C.s3], ['sun', 'Sun', C.accent], ['batt', 'Batteries', C.s4], ['bio', 'Wood, biogas and waste', C.ref]].map(([k, name, color]) => ({ name, color, values: Object.fromEntries(ys.map((y) => [y, (R.built[y][k] || 0) / 1000])) })), gw1, 'Capacity finished each year', { stacked: true, tall: true })]],
        ['The largest', 'Being built first, then those that have permission.', [], [box('The 15 largest being built', 'Renewable Energy Planning Database', table([{ label: 'Project', get: (r) => r[0] }, { label: 'Kind', get: (r) => F[r[5]][0] }, { label: 'MW', num: true, get: (r) => n0(r[6]) }, { label: 'Company', get: (r) => r[2] }, { label: 'Region', get: (r) => r[1] }, { label: 'Work began', get: day }], P.filter((r) => r[7] === 'b').slice(0, 15))),
          box('The 15 largest with permission', 'Renewable Energy Planning Database', table([{ label: 'Project', get: (r) => r[0] }, { label: 'Kind', get: (r) => F[r[5]][0] }, { label: 'MW', num: true, get: (r) => n0(r[6]) }, { label: 'Company', get: (r) => r[2] }, { label: 'Region', get: (r) => r[1] }, { label: 'Permission given', get: day }], P.filter((r) => r[7] === 'g').slice(0, 15)))]],
      ],
      note: `The database follows renewable plants and stores of 150 kilowatts and over through the planning system. It does not cover gas or nuclear, so Hinkley Point C and Sizewell C, the two nuclear stations being built, are not here. Projects to make hydrogen are left out, because they use power. ${n0(R.small)} plans under 20 MW are counted in the totals but not drawn${M.noplace ? `, and neither are ${M.noplace} larger ones with no place given` : ''}. Developers' dates for starting up, which the US page shows, are not published. The database is updated every three months.`,
    };
  },
  links(s, D) {
    const N = { FR: 'France', NO: 'Norway', DK: 'Denmark', BE: 'Belgium', NL: 'Netherlands', IE2: 'Ireland' }, L = D.links, ys = Object.keys(L.FR).sort(), y1 = ys[ys.length - 1], q = (k) => rolling(s(k), 4), net = minus(q('QIN'), q('QOUT')), pair = (c, y) => (c === 'IE2' ? [0, 1].map((i) => (L.NI[y]?.[i] || 0) + (L.IE[y]?.[i] || 0)) : L[c][y] || [0, 0]);
    const rows = Object.entries(N).map(([c, n]) => { const [i, o] = pair(c, y1); return { n, i, o, u: c === 'IE2' ? null : L[c][y1][2], mw: D.cables.filter((x) => x[1].replace('Republic of ', '') === n).reduce((a, x) => a + x[2], 0) }; }).sort((a, b) => b.i + b.o - a.i - a.o), t = rows.reduce((a, r) => ({ n: 'All together', i: a.i + r.i, o: a.o + r.o, mw: a.mw + r.mw, u: null }), { i: 0, o: 0, mw: 0 });
    const lin = s('LIN'), lout = s('LOUT'), yn = minus(lin, lout), sell = yn.filter(([, v]) => v < 0), fr = ys.filter((y) => L.FR[y][1] > L.FR[y][0]), scot = minus(s('SCOTOUT'), s('SCOTIN')), netY = (c) => ys.map((y) => { const [i, o] = pair(c, y); return [Y(+y), i - o]; }).filter(([, v], i, a) => a.slice(0, i + 1).some((x) => x[1]));
    const capOf = (y) => D.cables.filter((x) => x[1] !== 'within the UK' && x[3] <= y).reduce((a, x) => a + x[2], 0) / 1000, best = rows.reduce((a, b) => (b.i - b.o > a.i - a.o ? b : a)), lowr = rows.reduce((a, b) => (b.i - b.o < a.i - a.o ? b : a));
    return {
      tiles: [[q('QIN'), 'Power bought', twh1, 'last 12 months'], [q('QOUT'), 'Power sold', twh1, 'last 12 months'], [net, 'Bought, less sold', twh1, 'last 12 months, calculated']],
      points: [
        `${best.n} sends the UK the most: ${twh1(best.i)} in ${y1}, less ${twh1(best.o)} going the other way. ${lowr.n} is where the UK sells: ${twh1(lowr.o)} out and ${twh1(lowr.i)} in.`,
        sell.length === 1 ? `Since ${year(yn[0][0])} the UK has sold more than it bought in one year only, ${year(sell[0][0])}, when many French reactors were shut for repairs and it sold France ${twh1(L.FR[year(sell[0][0])][1])}.` : `The UK has sold more than it bought in ${sell.length} of the ${yn.length} years since ${year(yn[0][0])}.`,
        `The cables can carry ${gw1(capOf(+y1))} between the UK and its neighbours, against ${gw1(capOf(2010))} at the end of 2010. Bought power, less what was sold, was ${P1((val(yn) / val(s('UDEMAND'))) * 100)} of all the UK used in ${y1}.`,
        `Scotland makes more than it needs. It sent England ${twh1(val(scot))} more than it took in ${year(last(scot)[0])}.`,
      ],
      pick: [0, 2],
      groups: [
        ['In and out', 'Power flows to where the price is higher, and can turn round within the hour.', [
          chart('Power bought and sold, last 12 months', `${ET}, calculated`, 'q', twh, [line('Bought', q('QIN'), C.accent), line('Sold', q('QOUT')), line('Bought, less sold', net, C.s3)], { zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Bought, less sold, by neighbour', `${DK}, calculated`, 'y', twh, [['FR', C.s1], ['NO', C.ok], ['DK', C.s3], ['BE', C.accent], ['NL', C.s4], ['IE2', C.ref]].map(([c, col]) => line(N[c], netY(c), col)), { full: true, zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Scotland to England, less what came back', `${DK}, calculated`, 'y', twh, [line('Net flow south', scot, C.ok)], { full: true, zero: true, tipFmt: twh1 }),
        ], [box(`Neighbour by neighbour, ${y1}`, `${DK}, calculated`, table([{ label: 'Country', get: (x) => x.n }, { label: 'Bought from, TWh', num: true, get: (x) => x.i.toFixed(1) }, { label: 'Sold to, TWh', num: true, get: (x) => x.o.toFixed(1) }, { label: 'Bought, less sold', num: true, get: (x) => sg1(x.i - x.o) }, { label: 'Cables, MW', num: true, get: (x) => n0(x.mw) }, { label: 'How full they were', num: true, get: (x) => (x.u == null ? '' : P0(x.u)) }], [...rows, t]))]],
        ['The cables', 'Each is a direct-current cable under the sea, except ElecLink, which runs through the Channel Tunnel, and the line between Northern Ireland and the Republic, which runs over land.', [], [box('Every link, by the year it opened', DK, table([{ label: 'Name', get: (x) => x[0] }, { label: 'Joins the UK to', get: (x) => (x[1] === 'within the UK' ? 'Northern Ireland, from Scotland' : x[1] === 'Republic of Ireland' ? 'Ireland' : x[1]) }, { label: 'MW', num: true, get: (x) => n0(x[2]) }, { label: 'Opened', num: true, get: (x) => String(x[3]) }], D.cables))]],
      ],
      note: `These are flows over the wires. Some of the power only passes through on its way to a third country. How full a cable was counts the traffic in both directions against the most it could have carried in the year.${fr.length ? ` The UK sold France more than it bought in ${fr.join(' and ')}.` : ''} Ireland is the Republic, by way of both Northern Ireland and Wales.`,
    };
  },
  use(s, D) {
    const u = (k) => s(`U${k}`), U = [['OLDHOME', 'Homes', C.accent], ['OLDIND', 'Industry', C.s1], ['OLDOTHER', 'Shops, offices, public services, farms and transport', C.s3]], tot = s('OLDFINAL'), y1 = year(last(tot)[0]), t1 = Y(y1), top = big(tot), fin = u('FINAL');
    const B = [['OTHERIND', 'Other factories'], ['CHEM', 'Chemicals'], ['FOOD', 'Food and drink'], ['PAPER', 'Paper and printing'], ['ELEC', 'Electrical goods'], ['MECH', 'Machinery'], ['MINERAL', 'Glass, cement and bricks'], ['METAL', 'Aluminium and other metals'], ['CARS', 'Cars, trains and aircraft'], ['TEXTILE', 'Textiles and leather'], ['STEEL', 'Iron and steel'], ['BUILD', 'Building work']], b0 = 2005, rows = B.map(([k, n]) => ({ n, v: at(u(k), t1)[1], b: at(u(k), Y(b0))[1] })).sort((a, b) => b.v - a.v), ind = u('INDUSTRY');
    rows.push({ n: 'All industry', v: at(ind, t1)[1], b: at(ind, Y(b0))[1] });
    const RY = Object.keys(D.use).sort(), [r0, r1] = RY, R = Object.entries(D.use[r1]).filter(([n]) => n !== 'Great Britain').map(([n, v]) => ({ n: n === 'East' ? 'East of England' : n.replace(' The ', ' the '), v, w: D.use[r0][n] })).sort((a, b) => b.v[3] - a.v[3]), gb = D.use[r1]['Great Britain'], gb0 = D.use[r0]['Great Britain'];
    const road = u('ROAD').filter(([, v]) => v > 0), sales = [['DHOME', 'Homes', C.accent], ['DIND', 'Industry', C.s1], ['DOTHER', 'Everyone else', C.s3]], lost = share(u('LOST'), u('DEMAND')), post = u('POST');
    return {
      tiles: [[u('HOME'), 'Homes', twh, 'the year'], [ind, 'Industry', twh, 'the year'], [u('SHOPS'), 'Shops, offices and other businesses', twh, 'the year'], [u('PUBLIC'), 'Public services', twh, 'the year'], [road, 'Electric cars, vans and buses', twh1, 'the year'], [lost, 'Lost on the way', P1, 'the year, calculated']],
      points: [
        `The UK's use of electricity peaked in ${year(top[0])}. By ${y1} it was ${P0((1 - val(tot) / top[1]) * 100)} lower, with more people and a larger economy.`,
        `The middle home in Great Britain used ${n0(gb[3])} kWh in ${r1}, ${P0((1 - gb[3] / gb0[3]) * 100)} less than in ${r0}. Better lights and appliances and the high prices since 2022 are among the reasons.`,
        `Cars, vans and buses on the road used ${twh1(val(road))} in ${year(last(road)[0])}, against ${twh1(at(road, Y(y1 - 5))[1])} in ${y1 - 5}. That is now ${P1((val(road) / val(fin)) * 100)} of all the power used.`,
        `Post and telecoms, the group that holds the data centres, used ${twh1(val(post))} in ${y1}, ${P1((val(post) / val(fin)) * 100)} of the total. Data centres that firms run for themselves are counted with the industry they serve.`,
      ],
      groups: [
        ['Since 1970', 'What reaches the customer, after losses on the way.', [
          chart('Electricity used, by user', DK, 'y', twh, U.map(([k, n, c]) => line(n, s(k), c)), { full: true, zero: true, span: true, tall: true, tipFmt: twh1 }),
          chart('Electricity used on roads and rails', DK, 'y', twh, [line('Trains, trams and the Underground', u('RAIL').filter(([t]) => t >= Y(2004))), line('Cars, vans and buses', road, C.accent)], { full: true, zero: true, tipFmt: twh1 }),
          chart('Lost on the way, share of all power used', `${DK}, calculated`, 'y', P1, [line('Losses, theft included', lost, C.ref)], { full: true, zero: true }),
        ], [box(`Electricity used by industry, ${y1}`, `${DK}, calculated`, table([{ label: 'Industry', get: (x) => x.n }, { label: 'TWh', num: true, get: (x) => x.v.toFixed(1) }, { label: 'Share', num: true, get: (x) => P1((x.v / val(ind)) * 100) }, { label: `Since ${b0}`, num: true, get: (x) => sg((x.v / x.b - 1) * 100, 0) }], rows))]],
        ['Month by month', 'Homes use most in the dark months. Power is sold by suppliers; what factories make for themselves is left out.', [
          chart('Electricity sold, a month', ET, 'm', twh, sales.map(([k, n, c]) => line(n, s(k), c)), { zero: true, span: true, tipFmt: twh1 }),
        ]],
        ['Region by region', `Great Britain only, ${r1}. The middle home is the one with as many homes above it as below.`, [], [box(`What homes use, ${r1}`, 'Subnational electricity consumption statistics, calculated', table([{ label: 'Region', get: (x) => x.n }, { label: 'Middle home, kWh', num: true, get: (x) => n0(x.v[3]) }, { label: `Since ${r0}`, num: true, get: (x) => sg((x.v[3] / x.w[3] - 1) * 100, 0) }, { label: 'All homes, TWh', num: true, get: (x) => x.v[1].toFixed(1) }, { label: 'Everyone, TWh', num: true, get: (x) => x.v[2].toFixed(1) }, { label: 'Everyone, share', num: true, get: (x) => P1((x.v[2] / gb[2]) * 100) }], [...R, { n: 'Great Britain', v: gb, w: gb0 }]))]],
      ],
      pick: [0, 1],
      note: 'Homes with gas heating use far less electricity than those heated by it, which is part of the difference between regions. The figures by region come from meters and leave out Northern Ireland and some sales that could not be placed. The latest year\'s figures may be revised. Until 2016 electric cars charged at home were counted with homes.',
    };
  },
  prices(s, D) {
    const bill = s('BILL'), fa = s('FALL'), pr = (k, w, c) => (D.eu[k][w][c] || []).map(([d, v]) => [T(d), v]), UK = 'United Kingdom', hu = pr('home', 'full', UK), fu = pr('firm', 'full', UK), t1 = last(hu)[0], half = (t) => `${new Date(t).getUTCMonth() < 6 ? 'first' : 'second'} half of ${year(t)}`;
    const cs = Object.keys(D.eu.home.full), med = (k, t) => { const v = cs.filter((c) => c !== UK).map((c) => at(pr(k, 'full', c), t)).filter((x) => x?.[0] === t).map((x) => x[1]).sort((a, b) => a - b), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }, midOf = (k) => pr(k, 'full', UK).map(([t]) => [t, med(k, t)]), mh = midOf('home'), mf = midOf('firm');
    const rows = cs.map((c) => ({ c, h: at(pr('home', 'full', c), t1), hn: at(pr('home', 'net', c), t1), f: at(pr('firm', 'full', c), t1), fn: at(pr('firm', 'net', c), t1) })).filter((x) => [x.h, x.hn, x.f, x.fn].every((z) => z?.[0] === t1)), rank = (k) => [...rows].sort((a, b) => b[k][1] - a[k][1]).findIndex((x) => x.c === UK) + 1, ord = (n) => ['', 'the dearest', 'the second dearest', 'the third dearest', 'the fourth dearest', 'the fifth dearest'][n] || `number ${n} from the top`;
    rows.sort((a, b) => b.f[1] - a.f[1]);
    const ys = Object.keys(D.region[UK]).sort(), y1 = ys[ys.length - 1], REG = Object.entries(D.region).filter(([n, o]) => n !== UK && o[y1]).map(([n, o]) => ({ n: n === 'Eastern' ? 'East of England' : n === 'Southern' ? 'Central southern England' : n.replace(' & ', ' and '), v: o[y1], b: o[ys[0]] })).sort((a, b) => b.v[1] - a.v[1]), hi = REG[0], lo = REG[REG.length - 1], uk = D.region[UK], bp = big(bill), b5 = at(bill, Y(2021))[1];
    return {
      tiles: [[bill, 'A year\'s bill for 3,400 kWh', gbp, 'average'], [hu, 'What homes pay, taxes included', (v) => `${p1(v)} a kWh`, 'average'], [fa, 'What firms pay, before value added tax', (v) => `${p1(v)} a kWh`, 'average'], [combine(hu, [mh], (x, y) => (x / y - 1) * 100, 3), 'UK homes against the middle EU country', (v) => sg(v, 0), 'calculated'], [combine(fu, [mf], (x, y) => (x / y - 1) * 100, 3), 'UK firms against the middle EU country', (v) => sg(v, 0), 'calculated'], [combine(fu, [pr('firm', 'net', UK)], (x, y) => ((x - y) / x) * 100, 3), 'Taxes and levies, share of what firms pay', P0, 'calculated']],
      points: [
        `In the ${half(t1)} a mid-sized firm in the UK paid ${p1(val(fu))} a kilowatt-hour, ${ord(rank('f'))} of the ${rows.length} countries here and ${(val(fu) / val(mf)).toFixed(1)} times the middle one in the EU. UK homes were ${ord(rank('h'))}, at ${p1(val(hu))}.`,
        `The average bill for 3,400 kWh was ${gbp(val(bill))} in ${year(last(bill)[0])}. It was ${gbp(b5)} in 2021 and ${gbp(bp[1])} at its highest, in ${year(bp[0])}.`,
        `Where you live matters. For the same use, a home in ${hi.n} paid ${gbp(hi.v[1])} in ${y1} and one in ${lo.n === 'London' ? 'London' : `the ${lo.n}`} ${gbp(lo.v[1])}. Part of the difference is what the local wires cost.`,
      ],
      pick: [0, 1],
      groups: [
        ['Homes', 'Bills are for a home that uses 3,400 kWh a year, on a standard meter, value added tax included.', [
          chart('A year\'s electricity bill for 3,400 kWh', QEP, 'y', gbp, [line('UK average', bill, C.accent)], { full: true, zero: true, span: true }),
        ], [box(`The same use, region by region, ${y1}`, `${QEP}, calculated`, table([{ label: 'Region', get: (x) => x.n }, { label: 'Bill', num: true, get: (x) => gbp(x.v[1]) }, { label: 'Pence a kWh, standing charge included', num: true, get: (x) => x.v[0].toFixed(1) }, { label: 'Against the average', num: true, get: (x) => sg((x.v[1] / uk[y1][1] - 1) * 100, 0) }, { label: `Bill in ${ys[0]}`, num: true, get: (x) => gbp(x.b[1]) }], [...REG, { n: 'United Kingdom', v: uk[y1], b: uk[ys[0]] }]))]],
        ['Firms', 'Pence a kilowatt-hour by how much the firm uses in a year, the Climate Change Levy included and value added tax left out.', [
          chart('What firms pay, by size', QEP, 'q', p, [line('Very small, under 20,000 kWh', s('FXS'), C.accent), line('Small, up to 500,000 kWh', s('FS'), C.s3), line('Medium, 2 to 20 million kWh', s('FM')), line('Very large, over 150 million kWh', s('FXL'), C.ref)], { zero: true, span: true, tall: true, tipFmt: p1 }),
          chart('What firms pay on average', QEP, 'q', p, [line('All firms', fa, C.accent)], { zero: true, tipFmt: p1 }),
        ]],
        ['Against the European Union', `Pence a kilowatt-hour, by half-year. Homes are those using 2,500 to 5,000 kWh, firms those using 2 to 20 million.`, [
          chart('What homes pay, taxes included', QEP, 'q', p, [line('United Kingdom', hu, C.accent), line('Middle EU country', mh, C.ref), line('Germany', pr('home', 'full', 'Germany')), line('France', pr('home', 'full', 'France'), C.s3)], { full: true, zero: true, tipFmt: p1 }),
          chart('What mid-sized firms pay, before value added tax', QEP, 'q', p, [line('United Kingdom', fu, C.accent), line('Middle EU country', mf, C.ref), line('Germany', pr('firm', 'full', 'Germany')), line('France', pr('firm', 'full', 'France'), C.s3)], { full: true, zero: true, tipFmt: p1 }),
        ], [box(`Prices for homes and firms, ${half(t1)}, pence a kWh`, QEP, table([{ label: 'Country', get: (x) => (x.c === UK ? h('strong', {}, x.c) : x.c) }, { label: 'Firms', num: true, get: (x) => x.f[1].toFixed(1) }, { label: 'Firms, without taxes', num: true, get: (x) => x.fn[1].toFixed(1) }, { label: 'Homes', num: true, get: (x) => x.h[1].toFixed(1) }, { label: 'Homes, without taxes', num: true, get: (x) => x.hn[1].toFixed(1) }], rows))]],
      ],
      note: 'The bills take in the government\'s Energy Price Guarantee from October 2022, but not the payments made to every household that winter. The regions are those of the old electricity boards, so they are not the same as the nations and regions elsewhere on this site. The latest year\'s bill is provisional. The comparison with the EU turns euro prices into pence at the market rate, so a change in the pound moves it. Firms\' prices don\'t show the rebates that some heavy users of power receive. For the price cap, wholesale prices and pump prices, see Energy under Economy.',
    };
  },
};
const sg1 = (v) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1)}`;

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D, M = null;
  try { [D, M] = await Promise.all([load('uk_power.json'), sub === 'plants' || sub === 'coming' ? load('uk_power_map.json') : null]); } catch (e) { root.append(viewHead('Power and utilities', INTRO[sub]), failed('UK electricity', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Power and utilities', [INTRO[sub], ...(sub === 'made' ? [' For all energy, not only power, see ', h('a', { href: '#uk-energyflows' }, 'Energy flows'), '.'] : [])]));
  const page = PAGES[sub]((id) => S(D, id), D, M), grids = [];
  if (page.tiles?.length) root.append(tileRow(page.tiles));
  if (page.cells) root.append(panels(3, ...page.cells.map(([value, label, when]) => readingCell({ label, value, when }))));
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
  root.append(note(`${page.note} Source: Department for Energy Security and Net Zero, under the Open Government Licence.${page.lead ? ' Outline of the map: Office for National Statistics, under the same licence; contains OS data, Crown copyright and database right.' : ''}`));
}
