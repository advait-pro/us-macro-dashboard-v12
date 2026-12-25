// Demographics by state: who lives where, how old they are, what they earn, what they learned and where they work.
import { h, el, timeChart, legend, empty } from '../charts.js';
import { barChart } from '../bars.js';
import { load, fmt } from '../data.js';
import { viewHead, failed, panel, panels, seg, control, select, note, table } from '../ui.js';
import { C } from './common.js';
import { GRID } from './states.js';

export const SUBS = [['population', 'Population'], ['age', 'Age and births'], ['income', 'Income and work'], ['education', 'Education and cities'], ['industries', 'Jobs by industry']];

const pc = (d) => (v) => `${v.toFixed(d)}%`;
const signed = (d, unit = '') => (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${unit}`;
const usd = (v) => `$${(v / 1000).toFixed(1)}K`;

// change: 'pts' (difference) or 'pct' (percent change)
export const METRICS = {
  pop: { label: 'Population', short: 'Population', words: ['larger', 'smaller', 'rise'], f: (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}M` : `${Math.round(v / 1000)}K`), change: 'pct', src: 'Census Bureau population estimates', about: 'Resident population on July 1 of each year.' },
  share: { label: 'Share of the US population', short: 'Share of US', f: pc(2), change: 'pts', src: 'Census Bureau population estimates', about: 'The state\'s residents as a share of the 50 states and DC.' },
  growth: { label: 'Population growth, % a year', short: 'Growth', f: signed(2, '%'), diverging: [-0.5, 0, 0.5, 1.2], change: 'pts', cd: 2, words: ['faster', 'slower', 'speed-up'], src: 'Census Bureau population estimates', about: 'How fast the population grew in that one year (July 1 to July 1). The change view compares two years\' growth rates: a state that grew 1.0% in one year and 0.4% in the other grew 0.6 percentage points slower, though it still grew. To see how much a state grew over the whole period, pick Population and then Change. Growth for 2020 is measured within one Census series, so the re-basing on the 2020 census does not show up as a jump.' },
  density: { label: 'People per square mile', short: 'Density', f: (v) => (v >= 100 ? v.toFixed(0) : v.toFixed(1)), change: 'pct', src: 'Census Bureau population estimates and 2020 land area', about: 'Population divided by land area (water excluded). DC is a city, so its density is off the scale of the states.' },
  dommig: { label: 'Net domestic migration per 1,000 residents', short: 'Domestic migration', f: signed(1), diverging: [-4, -1, 1, 4], change: 'pts', cu: ' per 1,000', src: 'Census Bureau population estimates (components of change)', about: 'People moving in from other states minus people moving out to other states, in the year to July 1, per 1,000 residents. Published from 2011.' },
  intlmig: { label: 'Net international migration per 1,000 residents', short: 'International migration', f: signed(1), change: 'pts', cu: ' per 1,000', src: 'Census Bureau population estimates (components of change)', about: 'Arrivals from abroad minus departures, in the year to July 1, per 1,000 residents. Published from 2011.' },
  medage: { label: 'Median age, years', short: 'Median age', words: ['older', 'younger', 'rise'], f: (v) => v.toFixed(1), change: 'pts', cu: ' years', src: 'Census Bureau population estimates by age', about: 'Half the population is older than this and half younger. Civilian population.' },
  life: { label: 'Life expectancy at birth, years', short: 'Life expectancy', words: ['longer', 'shorter', 'rise'], cu: ' years', f: (v) => v.toFixed(1), change: 'pts', src: 'CDC National Center for Health Statistics, state life tables', about: 'How long a baby born that year would live if death rates stayed as they were that year. CDC publishes state figures from 2018 on, about two years behind. The drop in 2020 and 2021 is mostly COVID-19, plus drug overdoses. A state figure for children per woman (the total fertility rate) is not published in a form this site can fetch, so the Fertility measure here is births per 1,000 women aged 15 to 44.' },
  working: { label: 'Working-age share (15 to 64), %', short: 'Working age', f: pc(1), change: 'pts', src: 'Census Bureau population estimates by age', about: 'People aged 15 to 64 as a share of all residents, the usual international definition of working age.' },
  old: { label: 'Aged 65 and over, % of residents', short: '65 and over', f: pc(1), change: 'pts', src: 'Census Bureau population estimates by age', about: 'People aged 65 and over as a share of all residents.' },
  young: { label: 'Children under 15, % of residents', short: 'Under 15', f: pc(1), change: 'pts', src: 'Census Bureau population estimates by age', about: 'Children under 15 as a share of all residents.' },
  oadr: { label: 'People 65+ per 100 of working age', short: 'Old-age ratio', f: (v) => v.toFixed(1), change: 'pts', src: 'Census Bureau population estimates by age', about: 'Residents aged 65 and over for every 100 aged 15 to 64. A rough gauge of how many retirees each worker supports.' },
  gfr: { label: 'Births per 1,000 women aged 15 to 44', short: 'Fertility', f: (v) => v.toFixed(1), change: 'pts', cu: ' per 1,000 women', src: 'Census Bureau estimates of births and of women by age', about: 'The general fertility rate: births in the year to July 1, per 1,000 women aged 15 to 44 the July before. It moves with the total fertility rate (children per woman over a lifetime) but is not the same measure; a level near 60 is roughly 1.8 children per woman. Published from 2011.' },
  birthrate: { label: 'Births per 1,000 residents', short: 'Birth rate', f: (v) => v.toFixed(1), change: 'pts', cu: ' per 1,000', src: 'Census Bureau population estimates (components of change)', about: 'Births in the year to July 1 per 1,000 residents. Published from 2011.' },
  incR: { label: 'Median household income, today\'s dollars', short: 'Income (real)', f: usd, change: 'pct', src: 'Census Bureau, Current Population Survey, via FRED', about: 'Half of households earn more and half less, adjusted for inflation to the prices of the latest year. State figures come from a survey and move around from year to year; read the trend, not one year.' },
  inc: { label: 'Median household income, current dollars', short: 'Income (nominal)', f: usd, change: 'pct', src: 'Census Bureau, Current Population Survey, via FRED', about: 'Half of households earn more and half less, in the dollars of each year (not adjusted for inflation).' },
  pov: { label: 'Poverty rate, % of people', short: 'Poverty', f: pc(1), change: 'pts', src: 'Census Bureau, Small Area Income and Poverty Estimates, via FRED', about: 'People living in households with income below the official poverty line.' },
  lfpr: { label: 'Labour force participation, % of people 16+', short: 'Participation', f: pc(1), change: 'pts', src: 'BLS Local Area Unemployment Statistics, via FRED', about: 'People working or looking for work as a share of the civilian population aged 16 and over, annual average. An older population pulls this down.' },
  ba: { label: 'Bachelor\'s degree or higher, % of adults 25+', short: 'Bachelor\'s+', f: pc(1), change: 'pts', src: 'Census Bureau, American Community Survey, via FRED', about: 'Adults aged 25 and over with at least a four-year college degree.' },
  hs: { label: 'High school diploma or higher, % of adults 25+', short: 'High school+', f: pc(1), change: 'pts', src: 'Census Bureau, American Community Survey, via FRED', about: 'Adults aged 25 and over who finished high school or an equivalent.' },
  urban: { label: 'Urban share of the population, %', short: 'Urban share', f: pc(1), change: 'pts', src: 'Census Bureau, 2010 and 2020 censuses', about: 'Residents living in Census-defined urban areas. Counted only at each census; the 2020 definition raised the bar for an urban area, which pulls the 2020 share down slightly.' },
};

const PAGES = {
  population: { intro: 'Where Americans live and how that is shifting: each state\'s population and share of the total, how fast it is growing, how crowded it is, and how many people move in from other states.', metrics: ['share', 'pop', 'growth', 'density', 'dommig', 'intlmig'] },
  age: { intro: 'How old each state is and how fast it is ageing: median age, life expectancy, the working-age share, older and younger residents, and how many babies are born.', metrics: ['medage', 'life', 'working', 'old', 'young', 'oadr', 'gfr', 'birthrate'], ages: true },
  income: { intro: 'What households earn, how many people are poor, and how many take part in the labour market.', metrics: ['incR', 'inc', 'pov', 'lfpr'] },
  education: { intro: 'How much schooling adults have, and how much of each state lives in towns and cities.', metrics: ['ba', 'hs', 'urban'] },
};

export async function render(root, params, { setParam, sub }) {
  const page = PAGES[sub] ? sub : sub === 'industries' ? 'industries' : 'population';
  root.append(viewHead('Demographics', page === 'industries' ? 'Which industries employ people in each state, how concentrated jobs are, and how the mix has changed.' : PAGES[page].intro));
  let d;
  try { d = await load('demo.json'); } catch (e) { root.append(failed('Demographics', e)); return; }
  const names = (await load('states.json').catch(() => ({ names: {} }))).names;
  if (!Object.keys(names).length) Object.keys(GRID).forEach((c) => { names[c] = c; });
  // derived: share of US population
  const P = d.metrics.pop || {};
  d.metrics.share = {};
  for (const [st, ys] of Object.entries(P)) if (st !== 'US') for (const [y, v] of Object.entries(ys)) if (P.US?.[y]) (d.metrics.share[st] ||= {})[y] = (v / P.US[y]) * 100;
  if (page === 'industries') return industries(root, d, names, params, setParam);
  explorer(root, d, names, PAGES[page], params, setParam);
}

// colour scale: quintiles of all values, or fixed cuts for a measure that changes sign
export function scale(values, cuts, f) {
  if (cuts) {
    const fills = ['var(--color-bad)', 'var(--color-bad-soft)', 'var(--color-paper-3)', 'var(--color-ok-soft)', 'var(--color-ok)'];
    const idx = (v) => cuts.filter((c) => v > c).length;
    return { fill: (v) => fills[idx(v)], strong: (v) => idx(v) === 0 || idx(v) === 4,
      legend: fills.map((c, i) => [c, i === 0 ? `below ${f(cuts[0])}` : i === 4 ? `above ${f(cuts[3])}` : `${f(cuts[i - 1])} to ${f(cuts[i])}`]) };
  }
  const xs = values.filter((v) => v != null && isFinite(v)).sort((a, b) => a - b);
  const q = (p) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
  const qs = [q(0.2), q(0.4), q(0.6), q(0.8)];
  const idx = (v) => qs.filter((c) => v > c).length;
  return { fill: (v) => `var(--heat-${idx(v)})`, strong: (v) => idx(v) >= 3,
    legend: [0, 1, 2, 3, 4].map((i) => [`var(--heat-${i})`, i === 0 ? `under ${f(qs[0])}` : i === 4 ? `over ${f(qs[3])}` : `${f(qs[i - 1])} to ${f(qs[i])}`]).filter(([, l], i) => { const [a, b] = l.split(' to '); return a !== b && (i < 4 || xs[xs.length - 1] > qs[3]); }) };
}

export function tileMap(codes, { value, label, fill, strong, selected, onPick, icon }) {
  return h('div', { class: 'tilemap', style: 'grid-template-columns:repeat(11,minmax(0,1fr))' }, codes.filter((c) => GRID[c]).map((c) => {
    const v = value(c);
    const b = h('button', { class: `tile${v == null ? ' na' : strong && strong(v) ? ' dark-text' : ''}`, type: 'button', 'aria-pressed': String(c === selected),
      title: label(c), 'aria-label': label(c), style: `grid-column:${GRID[c][0] + 1};grid-row:${GRID[c][1] + 1};${v == null || !fill ? '' : `background:${fill(v)}`}` },
    icon ? icon(c) : null, c, icon ? null : h('small', {}, v == null ? '' : v.text ?? ''));
    b.addEventListener('click', () => onPick(c));
    return b;
  }));
}

function explorer(root, d, names, page, params, setParam) {
  const codes = Object.keys(GRID).filter((c) => d.metrics.pop?.[c]);
  const yearsOf = (m) => d.years.filter((y) => codes.filter((c) => d.metrics[m]?.[c]?.[y] != null).length > 40);
  const avail = page.metrics.filter((m) => yearsOf(m).length);
  let metric = avail.includes(params.get('m')) ? params.get('m') : avail[0];
  let state = GRID[params.get('st')] ? params.get('st') : 'CA';
  let show = params.get('show') === 'chg' ? 'chg' : 'lvl';
  let years, year, base;
  const pickYears = (keep) => {
    years = yearsOf(metric);
    year = keep && years.includes(params.get('y')) ? params.get('y') : years[years.length - 1];
    const b0 = years.includes(String(+year - 10)) ? String(+year - 10) : years[0];
    base = keep && years.includes(params.get('b')) ? params.get('b') : b0;
  };
  pickYears(true);

  const yearBox = h('span'), baseBox = h('span');
  const ctl = h('div', { class: 'controls' },
    control('Measure', seg(avail.map((m) => [m, METRICS[m].short]), metric, (v) => { metric = v; setParam('m', v === avail[0] ? null : v); setParam('y', null); setParam('b', null); pickYears(false); selects(); draw(); }, 'Measure')),
    yearBox, baseBox,
    control('Map shows', seg([['lvl', 'Level'], ['chg', 'Change']], show, (v) => { show = v; setParam('show', v === 'lvl' ? null : v); draw(); }, 'Map shows')));
  const selects = () => {
    const opts = years.slice().reverse().map((y) => [y, y]);
    yearBox.replaceChildren(control('Year', select(opts, year, (v) => { year = v; setParam('y', v); draw(); }, 'Year')));
    baseBox.replaceChildren(control('Compare with', select(opts, base, (v) => { base = v; setParam('b', v); draw(); }, 'Compare with')));
  };
  selects();
  const readBox = h('div', { class: 'panels readings' });
  const mapPanel = h('section', { class: 'panel' });
  const linePanel = panel('', '');
  const agePanel = page.ages ? panel('', 'Census Bureau population estimates by age') : null;
  const rankPanel = panel('', ' ');
  const heatPanel = h('section', { class: 'panel span-all' });
  const aboutBox = h('p', { class: 'note' });
  root.append(ctl, aboutBox, readBox, panels(2, mapPanel, linePanel.node), agePanel ? panels(2, agePanel.node, rankPanel.node) : panels(1, rankPanel.node), panels(1, heatPanel));

  function draw() {
    const M = METRICS[metric], D = d.metrics[metric];
    const val = (c, y) => D?.[c]?.[y] ?? null;
    const chg = (c) => {
      const a = val(c, year), b = val(c, base);
      if (a == null || b == null) return null;
      return M.change === 'pct' ? (a / b - 1) * 100 : a - b;
    };
    const pctUnit = M.f(1).includes('%');
    const cf = M.change === 'pct' ? signed(1, '%') : signed(M.cd ?? (metric === 'share' ? 2 : 1), M.cu ?? (pctUnit ? ' pts' : ''));
    const [upW, downW, riseW] = M.words || ['higher', 'lower', 'rise'];
    // a change in words: "0.58 pts slower" / "6.0% larger"
    const say = (ch) => (Math.abs(ch) < 1e-9 ? 'no change' : `${cf(Math.abs(ch)).replace(/^\+/, '')} ${ch > 0 ? upW : downW}`);
    const fromTo = (b, a) => `${M.f(b)} in ${base} to ${M.f(a)} in ${year}`;
    aboutBox.textContent = `${M.about} Source: ${M.src}.`;
    const rows = codes.map((c) => ({ c, v: val(c, year), b: val(c, base), ch: chg(c) })).filter((r) => r.v != null);
    rows.sort((a, b) => b.v - a.v);
    const us = metric === 'share' ? null : val('US', year), usB = metric === 'share' ? null : val('US', base);
    const byCh = rows.filter((r) => r.ch != null).sort((a, b) => b.ch - a.ch);
    const first = us != null ? ['United States', us, usB] : [names[state], val(state, year), val(state, base)];
    const firstCh = first[1] != null && first[2] != null ? (M.change === 'pct' ? (first[1] / first[2] - 1) * 100 : first[1] - first[2]) : null;
    readBox.replaceChildren(
      h('div', { class: 'reading-cell' }, h('span', { class: 'label' }, `${first[0]}, ${year}`), h('span', { class: 'reading' }, first[1] != null ? M.f(first[1]) : 'n/a'),
        h('span', { class: 'when' }, firstCh != null ? `${M.f(first[2])} in ${base}: ${say(firstCh)}` : `no figure for ${base}`)),
      h('div', { class: 'reading-cell' }, h('span', { class: 'label' }, `Highest, ${year}`), h('span', { class: 'reading' }, M.f(rows[0].v)), h('span', { class: 'when' }, names[rows[0].c])),
      h('div', { class: 'reading-cell' }, h('span', { class: 'label' }, `Lowest, ${year}`), h('span', { class: 'reading' }, M.f(rows[rows.length - 1].v)), h('span', { class: 'when' }, names[rows[rows.length - 1].c])),
      byCh.length ? h('div', { class: 'reading-cell' }, h('span', { class: 'label' }, `${byCh[0].ch < 0 ? 'Smallest fall' : `Biggest ${riseW}`}, ${base} to ${year}`), h('span', { class: 'reading' }, M.change === 'pct' ? cf(byCh[0].ch) : [signed(M.cd ?? (metric === 'share' ? 2 : 1))(byCh[0].ch), h('small', { class: 'unit' }, M.cu ?? (pctUnit ? ' pts' : ''))]),
        h('span', { class: 'when' }, `${names[byCh[0].c]}: ${fromTo(byCh[0].b, byCh[0].v)}`)) : null);
    // map
    const all = codes.flatMap((c) => years.map((y) => val(c, y)));
    const lvl = scale(all, M.diverging, M.f);
    const chVals = byCh.map((r) => r.ch);
    // change colours: two-sided around zero when states moved both ways, otherwise plain fifths
    const neg = chVals.filter((v) => v < 0).length, pos = chVals.filter((v) => v > 0).length;
    const absQ = (p) => { const xs = chVals.map(Math.abs).sort((a, b) => a - b); return xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] || 1e-9; };
    const chScale = scale(chVals, Math.min(neg, pos) >= chVals.length * 0.15 ? [-absQ(0.7), -absQ(0.25), absQ(0.25), absQ(0.7)] : null, cf);
    const sc = show === 'chg' ? chScale : lvl;
    const v2 = (c) => (show === 'chg' ? chg(c) : val(c, year));
    mapPanel.replaceChildren(
      h('div', { class: 'panel-head' }, h('h3', {}, show === 'chg' ? (M.change === 'pct' ? `${M.short}: % change, ${base} to ${year}` : `${M.short}: ${year} minus ${base}${pctUnit ? ', percentage points' : ''}`) : `${M.label}, ${year}`), h('span', { class: 'src' }, 'select a state')),
      tileMap(codes, { value: (c) => { const v = v2(c); return v == null ? null : { n: v, text: show === 'chg' ? cf(v) : M.f(v) }; },
        fill: (o) => sc.fill(o.n), strong: (o) => sc.strong(o.n), selected: state,
        label: (c) => (val(c, year) == null ? `${names[c]}: no data` : chg(c) != null ? `${names[c]}: ${fromTo(val(c, base), val(c, year))} (${say(chg(c))})` : `${names[c]}: ${M.f(val(c, year))} in ${year}`),
        onPick: (c) => { state = c; setParam('st', c); draw(); } }),
      h('div', { class: 'scale', style: 'margin-top:var(--space-sm);flex-wrap:wrap' }, sc.legend.map(([c, l]) => h('span', { style: 'display:inline-flex;align-items:center;gap:4px' }, h('i', { style: `background:${c}` }), l))));
    // one state against the US
    const pts = (c) => years.map((y) => [Date.UTC(+y, 6, 1), val(c, y)]).filter((p) => p[1] != null);
    linePanel.head.querySelector('h3').textContent = `${names[state]}${metric === 'share' ? '' : ' against the US'}`;
    linePanel.head.querySelector('.src')?.remove();
    const ser = [{ name: names[state], color: C.accent, points: pts(state), dots: years.length < 6 }];
    if (metric !== 'share' && D?.US) ser.push({ name: 'United States', color: C.ref, points: pts('US'), dots: years.length < 6 });
    const lg = legend(ser.map((s) => ({ name: s.name, color: s.color })));
    linePanel.node.querySelector('.legend')?.remove();
    linePanel.head.after(lg);
    timeChart(linePanel.body, { series: ser, yFmt: M.f, freq: 'y', zero: !!M.diverging, label: `${M.label}, ${names[state]}` });
    // age bands for the state
    if (agePanel) {
      const ay = Object.keys(d.ages[state] || {}).sort();
      const yA = ay.includes(year) ? year : ay[ay.length - 1], bA = ay.includes(base) ? base : ay[0];
      agePanel.head.querySelector('h3').textContent = `${names[state]}: share of residents by age, ${bA} and ${yA}`;
      const vals = (yy) => Object.fromEntries(d.ageBands.map((b, i) => [b, d.ages[state]?.[yy]?.[i]]));
      agePanel.node.querySelector('.legend')?.remove();
      agePanel.head.after(legend([{ name: bA, color: C.ref, box: true }, { name: yA, color: C.s1, box: true }]));
      barChart(agePanel.body, { cats: d.ageBands, series: [{ name: bA, color: C.ref, values: vals(bA) }, { name: yA, color: C.s1, values: vals(yA) }], yFmt: pc(0), label: `Age mix of ${names[state]}` });
    }
    // ranking with change
    rankPanel.head.querySelector('h3').textContent = `Every state, ranked by ${M.short.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())} in ${year}`;
    rankPanel.head.querySelector('.src').textContent = `change since ${base}`;
    rankPanel.body.classList.remove('chart');
    rankPanel.body.replaceChildren(h('div', { class: 'table-wrap rank-wrap' }, table([
      { label: '#', num: true, get: (r) => String(rows.indexOf(r) + 1) },
      { label: 'State', get: (r) => names[r.c] },
      { label: base, num: true, get: (r) => (r.b == null ? 'n/a' : M.f(r.b)) },
      { label: year, num: true, get: (r) => M.f(r.v) },
      { label: M.change === 'pct' ? 'Change, %' : pctUnit ? 'Change, pts' : 'Change', num: true, get: (r) => (r.ch == null ? 'n/a' : cf(r.ch)), tone: (r) => (r.ch == null ? '' : r.ch > 0 ? 'up' : r.ch < 0 ? 'down' : '') },
    ], rows, { onRow: (r) => { state = r.c; setParam('st', r.c); draw(); }, selected: rows.findIndex((r) => r.c === state) })));
    // heat table: every state and year
    const ys = years.length > 14 ? years.filter((y, i) => (years.length - 1 - i) % 2 === 0 || y === base) : years;
    const order = rows.map((r) => r.c);
    const row = (c, cls = '') => h('tr', { class: cls }, h('th', { scope: 'row' }, c === 'US' ? 'United States' : names[c]), ys.map((y) => {
      const v = val(c, y);
      const td = h('td', { class: v == null ? 'na' : lvl.strong(v) ? 'dark-text' : '', style: v == null ? null : `background:${lvl.fill(v)}`, 'aria-selected': String(c === state && y === year), tabindex: '0', title: `${c === 'US' ? 'United States' : names[c]}, ${y}` }, v == null ? 'n/a' : M.f(v));
      const pick = () => { if (c !== 'US') { state = c; setParam('st', c); } year = y; setParam('y', y); selects(); draw(); };
      td.addEventListener('click', pick);
      td.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
      return td;
    }));
    heatPanel.replaceChildren(
      h('div', { class: 'panel-head' }, h('h3', {}, `${M.label}: every state and year`), h('span', { class: 'src' }, `${years.length > 14 ? 'every other year; ' : ''}select a cell`)),
      h('div', { class: 'table-wrap' }, h('table', { class: 'heat' },
        h('thead', {}, h('tr', {}, h('th', {}, 'State'), ys.map((y) => h('th', { class: 'year', scope: 'col' }, y)))),
        h('tbody', {}, metric !== 'share' && D?.US ? row('US', 'us') : null, order.map((c) => row(c))))));
  }
  draw();
}

// ---------- jobs by industry ----------
// simple line icons drawn for this site (24 by 24, stroked)
const ICONS = {
  mfg: 'M3 21V11l5 3V11l5 3V8l5 3V4h3v17z',
  cons: 'M4 18a8 8 0 0 1 16 0M3 18h18M12 10V6M9 7h6',
  trade: 'M2 7h12v9H2zM14 10h4l3 3v3h-7M6 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01',
  info: 'M3 9a13 13 0 0 1 18 0M6 12.5a8 8 0 0 1 12 0M9 16a3.5 3.5 0 0 1 6 0M12 19.5v.01',
  fin: 'M3 9l9-5 9 5M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',
  prof: 'M3 8h18v11H3zM9 8V5h6v3M3 13h18',
  health: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  leis: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M16 3c-2 2-2 7 0 8v10',
  other: 'M14 6a4 4 0 0 0-5 5l-6 6 3 3 6-6a4 4 0 0 0 5-5l-3 3-3-3z',
  gov: 'M4 20h16M5 20v-8M9 20v-8M15 20v-8M19 20v-8M3 12h18M6 12a6 6 0 0 1 12 0M12 6V3',
  mine: 'M4 20l9-9M8 6c4-3 9-2 12 2-4-1-7 0-9 2z',
};
const SECTOR_COLORS = { mfg: 'var(--ind-mfg)', cons: 'var(--ind-cons)', trade: 'var(--ind-trade)', info: 'var(--ind-info)', fin: 'var(--ind-fin)', prof: 'var(--ind-prof)', health: 'var(--ind-health)', leis: 'var(--ind-leis)', other: 'var(--ind-other)', gov: 'var(--ind-gov)', mine: 'var(--ind-mine)' };
function icon(k, size = 18) {
  const s = el('svg', { viewBox: '0 0 24 24', width: size, height: size, class: 'ind-icon', 'aria-hidden': 'true' });
  el('path', { d: ICONS[k], fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, s);
  return s;
}

function pareto(container, items, label) {
  // items: [{k, name, v (share %)}] sorted descending; bars plus a cumulative line on a 0-100 scale
  container.replaceChildren();
  container.setAttribute('role', 'img');
  container.setAttribute('aria-label', label);
  if (!items.length) { container.append(empty('No data.')); return; }
  const draw = () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 600, H = container.clientHeight || 300;
    const narrow = W < 520;
    const m = { l: 40, r: 40, t: 12, b: narrow ? 34 : 54 };
    const cw = (W - m.l - m.r) / items.length;
    const top = Math.ceil(Math.max(...items.map((i) => i.v)) / 5) * 5;
    const Y = (v) => m.t + (1 - v / top) * (H - m.t - m.b), Yc = (v) => m.t + (1 - v / 100) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'bars' });
    for (let t = 0; t <= top; t += top > 20 ? 10 : 5) {
      el('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, svg);
      el('text', { class: 'tick', x: m.l - 6, y: Y(t) + 4, 'text-anchor': 'end' }, svg).textContent = `${t}%`;
    }
    for (const t of [0, 50, 80, 100]) el('text', { class: 'tick y2', x: W - m.r + 6, y: Yc(t) + 4 }, svg).textContent = `${t}%`;
    el('line', { class: 'ref', x1: m.l, x2: W - m.r, y1: Yc(80), y2: Yc(80) }, svg);
    let cum = 0;
    const line = [];
    items.forEach((it, i) => {
      const x = m.l + i * cw;
      const r = el('rect', { x: x + cw * 0.15, width: cw * 0.7, y: Y(it.v), height: Y(0) - Y(it.v), style: `fill:${SECTOR_COLORS[it.k]}` }, svg);
      el('title', {}, r).textContent = `${it.name}: ${it.v.toFixed(1)}% of jobs`;
      cum += it.v;
      line.push([x + cw / 2, Yc(cum)]);
      const g = el('g', { transform: `translate(${x + cw / 2 - 8},${H - m.b + 6})`, style: 'color:var(--color-ink-2)' }, svg);
      const ic = icon(it.k, 16);
      g.append(ic);
      if (!narrow) {
        const t = el('text', { class: 'tick', x: x + cw / 2, y: H - m.b + 38, 'text-anchor': 'middle' }, svg);
        t.textContent = `${it.v.toFixed(0)}%`;
      }
    });
    el('path', { d: line.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(''), fill: 'none', stroke: 'var(--color-ink)', 'stroke-width': 1.5 }, svg);
    line.forEach(([x, y]) => el('circle', { cx: x, cy: y, r: 2.5, style: 'fill:var(--color-ink)' }, svg));
    container.prepend(svg);
  };
  draw();
  if (!container._ro) {
    let w = container.clientWidth;
    container._ro = new ResizeObserver(() => { if (container.clientWidth !== w) { w = container.clientWidth; container._draw(); } });
    container._ro.observe(container);
  }
  container._draw = draw;
}

function industries(root, d, names, params, setParam) {
  const E = d.emp || {};
  const sectors = d.sectors;
  const label = Object.fromEntries(sectors);
  const codes = Object.keys(GRID).filter((c) => E[c]);
  const years = Object.keys(E.US || {}).filter((y) => codes.filter((c) => E[c]?.[y]).length > 45).sort();
  if (!years.length) { root.append(failed('Jobs by industry', new Error('no data yet'))); return; }
  let year = years.includes(params.get('y')) ? params.get('y') : years[years.length - 1];
  let base = years.includes(params.get('b')) ? params.get('b') : years[0];
  let state = GRID[params.get('st')] ? params.get('st') : 'TX';
  let mode = params.get('mode') === 'lq' ? 'lq' : 'top';
  let gov = params.get('gov') === '1';
  const share = (c, y, k) => {
    const r = E[c]?.[y];
    if (!r) return null;
    const tot = sectors.reduce((a, [s]) => a + (r[s] || 0), 0);
    return r[k] == null || !tot ? null : (r[k] / tot) * 100;
  };
  const lq = (c, y, k) => { const a = share(c, y, k), b = share('US', y, k); return a != null && b ? a / b : null; };
  const pick = (c, y) => {
    const ks = sectors.map(([k]) => k).filter((k) => gov || k !== 'gov').filter((k) => share(c, y, k) != null);
    const score = (k) => (mode === 'lq' ? (lq(c, y, k) ?? 0) * (share(c, y, k) > 1 ? 1 : 0) : share(c, y, k));
    return ks.sort((a, b) => score(b) - score(a))[0];
  };
  const opts = years.slice().reverse().map((y) => [y, y]);
  const ctl = h('div', { class: 'controls' },
    control('Map shows', seg([['top', 'Largest employer'], ['lq', 'Most specialised']], mode, (v) => { mode = v; setParam('mode', v === 'top' ? null : v); draw(); }, 'Map shows')),
    control('Government', seg([['0', 'Private only'], ['1', 'Include']], gov ? '1' : '0', (v) => { gov = v === '1'; setParam('gov', gov ? '1' : null); draw(); }, 'Government')),
    control('Year', select(opts, year, (v) => { year = v; setParam('y', v); draw(); }, 'Year')),
    control('Compare with', select(opts, base, (v) => { base = v; setParam('b', v); draw(); }, 'Compare with')));
  const mapPanel = h('section', { class: 'panel' });
  const parPanel = panel('', 'BLS Current Employment Statistics, via FRED', { chartCls: 'pareto' });
  const chgPanel = panel('', ' ');
  const flipPanel = panel('', ' ');
  root.append(ctl, note('Jobs are payroll jobs counted where people work, annual averages, in the eleven BLS supersectors. "Most specialised" picks the industry whose share of jobs is furthest above its national share (the location quotient), which shows what a state is known for rather than what every state has a lot of. About twenty smaller states report mining and logging together with construction, so for them that line sits under Construction.'),
    panels(2, mapPanel, parPanel.node), panels(2, chgPanel.node, flipPanel.node));

  function draw() {
    const counts = {};
    codes.forEach((c) => { const k = pick(c, year); counts[k] = (counts[k] || 0) + 1; });
    mapPanel.replaceChildren(
      h('div', { class: 'panel-head' }, h('h3', {}, `${mode === 'lq' ? 'Most specialised industry' : 'Largest employer'} by state, ${year}`), h('span', { class: 'src' }, gov ? 'government included' : 'private industries')),
      tileMap(codes, { value: (c) => pick(c, year), selected: state,
        label: (c) => { const k = pick(c, year); return `${names[c]}: ${label[k]}, ${share(c, year, k)?.toFixed(1)}% of jobs${mode === 'lq' ? `, ${lq(c, year, k)?.toFixed(1)} times the US share` : ''}`; },
        fill: (k) => `color-mix(in srgb, ${SECTOR_COLORS[k]} 22%, var(--color-paper-2))`,
        icon: (c) => h('span', { class: 'tile-icon', style: `color:${SECTOR_COLORS[pick(c, year)]}` }, icon(pick(c, year), 16)),
        onPick: (c) => { state = c; setParam('st', c); draw(); } }),
      h('div', { class: 'icon-key' }, sectors.filter(([k]) => counts[k]).sort((a, b) => counts[b[0]] - counts[a[0]]).map(([k, n]) =>
        h('span', {}, h('span', { style: `color:${SECTOR_COLORS[k]}` }, icon(k, 16)), `${n} (${counts[k]})`))));
    // pareto for the state
    const items = sectors.map(([k, n]) => ({ k, name: n, v: share(state, year, k) })).filter((i) => i.v != null).sort((a, b) => b.v - a.v);
    let cum = 0; const n80 = items.findIndex((i) => (cum += i.v) >= 80) + 1;
    parPanel.head.querySelector('h3').textContent = `${names[state]}: share of jobs by industry, ${year}`;
    parPanel.node.querySelector('.par-note')?.remove();
    pareto(parPanel.body, items, `Jobs by industry in ${names[state]}`);
    parPanel.node.append(h('p', { class: 'note par-note' }, `Bars are each industry's share of jobs, largest first; the line adds them up. ${n80} of the 11 industries account for 80% of jobs. Largest: ${items[0].name} (${items[0].v.toFixed(1)}%). Total: ${fmt.num(sectors.reduce((a, [k]) => a + (E[state][year][k] || 0), 0) / 1000, 2)} million jobs.`));
    // change in mix for the state
    chgPanel.head.querySelector('h3').textContent = `${names[state]}: how the mix changed, ${base} to ${year}`;
    chgPanel.head.querySelector('.src').textContent = 'share of jobs';
    const rows = sectors.map(([k, n]) => ({ k, n, a: share(state, base, k), b: share(state, year, k), us: share('US', year, k), j0: E[state]?.[base]?.[k], j1: E[state]?.[year]?.[k] }))
      .filter((r) => r.b != null).sort((x, y) => (y.b - (y.a ?? y.b)) - (x.b - (x.a ?? x.b)));
    chgPanel.body.classList.remove('chart');
    chgPanel.body.replaceChildren(h('div', { class: 'table-wrap' }, table([
      { label: 'Industry', get: (r) => h('span', { class: 'ind-cell' }, h('span', { style: `color:${SECTOR_COLORS[r.k]}` }, icon(r.k, 16)), r.n) },
      { label: base, num: true, get: (r) => (r.a == null ? 'n/a' : `${r.a.toFixed(1)}%`) },
      { label: year, num: true, get: (r) => `${r.b.toFixed(1)}%` },
      { label: 'Change', num: true, get: (r) => (r.a == null ? 'n/a' : `${signed(1)(r.b - r.a)} pts`), tone: (r) => (r.a == null ? '' : r.b > r.a ? 'up' : r.b < r.a ? 'down' : '') },
      { label: 'Jobs added', num: true, get: (r) => (r.j0 == null ? 'n/a' : `${signed(0)(r.j1 - r.j0)}K`) },
      { label: `US ${year}`, num: true, get: (r) => (r.us == null ? 'n/a' : `${r.us.toFixed(1)}%`) },
    ], rows)));
    // where the top industry changed
    flipPanel.head.querySelector('h3').textContent = `States whose ${mode === 'lq' ? 'most specialised industry' : 'largest employer'} changed, ${base} to ${year}`;
    flipPanel.head.querySelector('.src').textContent = gov ? 'government included' : 'private industries';
    const flips = codes.map((c) => ({ c, a: pick(c, base), b: pick(c, year) })).filter((r) => r.a && r.b && r.a !== r.b);
    flipPanel.body.classList.remove('chart');
    flipPanel.body.replaceChildren(flips.length ? h('div', { class: 'table-wrap' }, table([
      { label: 'State', get: (r) => names[r.c] },
      { label: base, get: (r) => h('span', { class: 'ind-cell' }, h('span', { style: `color:${SECTOR_COLORS[r.a]}` }, icon(r.a, 16)), label[r.a]) },
      { label: year, get: (r) => h('span', { class: 'ind-cell' }, h('span', { style: `color:${SECTOR_COLORS[r.b]}` }, icon(r.b, 16)), label[r.b]) },
    ], flips, { onRow: (r) => { state = r.c; setParam('st', r.c); draw(); } })) : h('p', { class: 'note' }, `No state changed between ${base} and ${year}.`));
  }
  draw();
}
