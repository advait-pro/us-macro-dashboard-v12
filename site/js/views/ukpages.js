// United Kingdom: every page except Economy (ukeconomy.js). Data from scripts/uk.py.
import { h, timeChart, legend } from '../charts.js';
import { load, S, T, yoy, yoyQ, rolling, combine, ratio, at, last, percentile, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, readingCell, note, seg, control, select, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { explorer } from './explorer.js';
import { barChart } from '../bars.js';
import { renderScroll } from '../scrollstory.js';
import { scale } from './demographics.js';
import { page, pageCards, write } from './groups.js';
import { pct, gbp, gbn, K, pts, tileRow, sector } from './ukeconomy.js';

const ONS = 'Office for National Statistics', BOE = 'Bank of England';
const DAY = 864e5, P1 = pct(1), P2 = pct(2);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const sg = (v, d = 1, u = '%') => { const r = Number(v.toFixed(d)); return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${u}`; };
const uk = () => load('uk.json');
const yearPts = (o, m = 6) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y.slice(0, 4), m, 1), o[y]]).filter((p) => p[1] != null);

// ---------------------------------------------------------------- nations and regions: map, ranking and history for any measure
const GRID = { SCO: [1, 0], NI: [0, 1], NE: [2, 1], NW: [1, 2], YH: [2, 2], WAL: [0, 3], WM: [1, 3], EM: [2, 3], EE: [3, 3], SW: [1, 4], LON: [2, 4], SE: [3, 4] };
const SHORT = { SCO: 'Scotland', NI: 'N. Ireland', NE: 'North East', NW: 'North West', YH: 'Yorkshire', WAL: 'Wales', WM: 'W. Midlands', EM: 'E. Midlands', EE: 'East', SW: 'South West', LON: 'London', SE: 'South East' };
const CODES = Object.keys(GRID);

// a measure: { label, short, f, src, about, hist(code) -> [[time, value]], per(time) -> its name, freq, cuts, noUK, change: 'pct' for a % change }
// Years are picked from the history, so every measure can be compared with an earlier year, as on the US pages.
const yOf = (t) => String(new Date(t).getUTCFullYear());
function regionExplorer(root, R, metrics, params, setParam, { extra, keep = {} } = {}) {
  const keys = Object.keys(metrics);
  let m = metrics[params.get('m')] ? params.get('m') : keys[0];
  let sel = keep.sel || (CODES.includes(params.get('rg')) ? params.get('rg') : 'LON');
  let show = (keep.show || params.get('show')) === 'chg' ? 'chg' : 'lvl';
  let D, ts, t, b;
  const load1 = (first) => {
    const H = Object.fromEntries(['UK', ...CODES].map((c) => [c, metrics[m].hist(c) || []]));
    const long = Object.values(H).reduce((a, x) => (x.length > a.length ? x : a), []), mon = new Date(last(long)[0]).getUTCMonth();
    D = Object.fromEntries(Object.entries(H).map(([c, x]) => [c, new Map(x)]));
    ts = long.map(([x]) => x).filter((x) => new Date(x).getUTCMonth() === mon && CODES.filter((c) => D[c].get(x) != null).length > 10); // one reading a year, the same month each time
    const find = (y) => ts.find((x) => yOf(x) === y);
    const wantY = first ? params.get('y') : keep.y, wantB = first ? params.get('b') : keep.b;
    t = find(keep.y || wantY) ?? ts[ts.length - 1];
    b = find(keep.b || wantB) ?? find(String(+yOf(t) - 10)) ?? ts[0];
  };
  const pick = keys.length > 5
    ? select(Object.entries(metrics).map(([k, v]) => [k, v.label]), m, (v) => pickM(v), 'Measure')
    : seg(Object.entries(metrics).map(([k, v]) => [k, v.short]), m, (v) => pickM(v), 'Measure');
  const pickM = (v) => { m = v; setParam('m', v); keep.y = null; keep.b = null; setParam('y', null); setParam('b', null); load1(false); selects(); draw(); };
  const yearBox = h('span'), baseBox = h('span'), readBox = h('div', { class: 'panels readings' }), about = h('p', { class: 'note' });
  const mapP = h('section', { class: 'panel' }), rankP = panel('', ' '), histP = panel('', '', { cls: 'span-all' }), heatP = h('section', { class: 'panel span-all' }), more = h('div', { style: 'margin-top:var(--space-md)' });
  rankP.body.classList.remove('chart');
  const name = (x) => (metrics[m].per || yOf)(x);
  const selects = () => {
    const o = ts.slice().reverse().map((x) => [yOf(x), name(x)]), at1 = (y) => ts.find((x) => yOf(x) === y);
    yearBox.replaceChildren(control('Year', select(o, yOf(t), (v) => { t = at1(v); keep.y = v; setParam('y', v); draw(); }, 'Year')));
    baseBox.replaceChildren(control('Compare with', select(o, yOf(b), (v) => { b = at1(v); keep.b = v; setParam('b', v); draw(); }, 'Compare with')));
  };
  root.append(controls(keys.length > 1 ? control('Measure', pick) : null, yearBox, baseBox, control('Map shows', seg([['lvl', 'Level'], ['chg', 'Change']], show, (v) => { show = v; keep.show = v; setParam('show', v === 'lvl' ? null : v); draw(); }, 'Map shows'))),
    about, readBox, panels(2, mapP, rankP.node, histP.node), panels(1, heatP), more);
  const legendRow = (sc) => h('div', { class: 'scale', style: 'margin-top:var(--space-sm);flex-wrap:wrap' }, sc.legend.map(([c, l]) => h('span', { style: 'display:inline-flex;align-items:center;gap:4px' }, h('i', { style: `background:${c}` }), l)));
  const draw = () => {
    const M = metrics[m], val = (c, x) => D[c].get(x) ?? null, pctUnit = M.f(1).includes('%');
    const chg = (c) => { const v = val(c, t), w = val(c, b); return v == null || w == null ? null : M.change === 'pct' ? (v / w - 1) * 100 : v - w; };
    const cf = M.cf || (M.change === 'pct' ? (v) => sg(v) : (v) => sg(v, M.cd ?? 1, pctUnit ? ' pts' : ''));
    const rows = CODES.map((c) => ({ c, v: val(c, t), b: val(c, b), ch: chg(c) })).filter((r) => r.v != null).sort((x, y) => y.v - x.v);
    const small = window.innerWidth < 600; // on a phone: short names and no rank number, so the change fits
    const byCh = rows.filter((r) => r.ch != null).sort((x, y) => y.ch - x.ch), now = name(t), was = name(b), same = t === b;
    about.textContent = `${M.about} Source: ${M.src}.`;
    const cell = (label, value, when) => h('div', { class: 'reading-cell' }, h('span', { class: 'label' }, label), h('span', { class: 'reading' }, value), h('span', { class: 'when' }, when));
    const lead = M.noUK || val('UK', t) == null ? sel : 'UK', lc = chg(lead);
    readBox.replaceChildren(
      cell(`${R.names[lead]}, ${now}`, val(lead, t) == null ? 'n/a' : M.f(val(lead, t)), same ? 'pick an earlier year to compare' : lc == null ? `no figure for ${was}` : `${M.f(val(lead, b))} in ${was}: ${cf(lc)}`),
      cell(`Highest, ${now}`, M.f(rows[0].v), R.names[rows[0].c]), cell(`Lowest, ${now}`, M.f(rows[rows.length - 1].v), R.names[rows[rows.length - 1].c]),
      ...(byCh.length && !same ? [cell(`${byCh[0].ch < 0 ? 'Smallest fall' : 'Biggest rise'} since ${was}`, cf(byCh[0].ch), `${R.names[byCh[0].c]}: ${M.f(byCh[0].b)} to ${M.f(byCh[0].v)}`)] : []));
    const lvl = scale(CODES.flatMap((c) => ts.map((x) => val(c, x))), M.cuts, M.f), cv = byCh.map((r) => r.ch), up = cv.filter((v) => v > 0).length, dn = cv.filter((v) => v < 0).length;
    const q = (p) => { const x = cv.map(Math.abs).sort((i, j) => i - j); return x[Math.min(x.length - 1, Math.floor(p * x.length))] || 1e-9; };
    const sc = show === 'chg' ? scale(cv, Math.min(up, dn) >= 2 ? [-q(0.7), -q(0.25), q(0.25), q(0.7)] : null, cf) : scale(rows.map((r) => r.v), M.cuts, M.f); // the map compares places within the year; the table below colours all years together
    mapP.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, show === 'chg' ? `${M.short}: change, ${was} to ${now}` : `${M.label}, ${now}`), h('span', { class: 'src' }, 'select a region')),
      h('div', { class: 'tilemap uk-map' }, CODES.map((c) => {
        const v = show === 'chg' ? chg(c) : val(c, t), txt = v == null ? 'n/a' : show === 'chg' ? cf(v) : M.f(v);
        const el = h('button', { type: 'button', class: `tile${v == null ? ' na' : sc.strong(v) ? ' dark-text' : ''}`, 'aria-pressed': String(c === sel), 'aria-label': `${R.names[c]}: ${v == null ? 'no figure' : txt}`,
          style: `grid-column:${GRID[c][0] + 1};grid-row:${GRID[c][1] + 1};${v == null ? '' : `background:${sc.fill(v)}`}` }, SHORT[c], h('small', {}, txt));
        el.addEventListener('click', () => choose(c));
        return el;
      })), legendRow(sc));
    rankP.head.querySelector('h3').textContent = `From highest to lowest in ${now}`;
    rankP.head.querySelector('.src').textContent = same ? '' : `change since ${was}`;
    rankP.body.replaceChildren(h('div', { class: 'table-wrap' }, table([{ label: '#', num: true, get: (r) => String(rows.indexOf(r) + 1) }, { label: 'Nation or region', get: (r) => (small ? SHORT : R.names)[r.c] },
      { label: was, num: true, get: (r) => (r.b == null ? 'n/a' : M.f(r.b)) }, { label: now, num: true, get: (r) => M.f(r.v) },
      { label: 'Change', num: true, get: (r) => (r.ch == null ? 'n/a' : cf(r.ch)), tone: (r) => (r.ch == null ? '' : r.ch > 0 ? 'up' : r.ch < 0 ? 'down' : '') }].filter((_, i) => (!same || (i !== 2 && i !== 4)) && !(small && (i === 0 || i === 2))), rows, { onRow: (r) => choose(r.c), selected: rows.findIndex((r) => r.c === sel) })));
    const hs = M.hist(sel) || [], hu = M.noUK ? [] : M.hist('UK') || [];
    histP.node.hidden = hs.length < 2;
    if (hs.length > 1) {
      histP.head.querySelector('h3').textContent = `${R.names[sel]}: ${M.label.charAt(0).toLowerCase()}${M.label.slice(1)}`.replace(/: gDP/, ': GDP');
      histP.head.querySelector('.src')?.remove();
      histP.head.append(h('span', { class: 'src' }, M.src));
      const series = [line(R.names[sel], hs, C.accent, { dots: hs.length < 6 }), ...(hu.length > 1 ? [line('United Kingdom', hu, C.ref, { dots: hu.length < 6 })] : [])];
      const lg = legend(series); if (histP.head.nextSibling?.classList?.contains('legend')) histP.head.nextSibling.replaceWith(lg); else histP.head.after(lg);
      timeChart(histP.body, { series, yFmt: M.f, freq: M.freq || 'y', zero: !!M.cuts, label: M.label });
    }
    // every nation and region, every year
    const xs = ts.length > 14 ? ts.filter((x, i) => (ts.length - 1 - i) % 2 === 0 || x === b || x === t) : ts;
    const row = (c) => h('tr', { class: c === 'UK' ? 'us' : '' }, h('th', { scope: 'row' }, R.names[c]), xs.map((x) => {
      const v = val(c, x), td = h('td', { class: v == null ? 'na' : lvl.strong(v) ? 'dark-text' : '', style: v == null ? null : `background:${lvl.fill(v)}`, 'aria-selected': String(c === sel && x === t), tabindex: '0', title: `${R.names[c]}, ${name(x)}` }, v == null ? 'n/a' : M.f(v));
      const go = () => { if (c !== 'UK') { sel = c; keep.sel = c; setParam('rg', c); } t = x; keep.y = yOf(x); setParam('y', yOf(x)); selects(); draw(); };
      td.addEventListener('click', go);
      td.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      return td;
    }));
    heatP.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `${M.label}: every nation and region, every year`), h('span', { class: 'src' }, `${xs.length < ts.length ? 'every other year; ' : ''}select a cell`)),
      h('div', { class: 'table-wrap' }, h('table', { class: 'heat' }, h('thead', {}, h('tr', {}, h('th', {}, 'Nation or region'), xs.map((x) => h('th', { class: 'year', scope: 'col' }, name(x))))),
        h('tbody', {}, !M.noUK && ts.some((x) => val('UK', x) != null) ? row('UK') : null, rows.map((r) => row(r.c)), CODES.filter((c) => !rows.some((r) => r.c === c)).map((c) => row(c))))));
    more.replaceChildren(...(extra ? [extra(sel, { y: yOf(t), b: yOf(b), now, was, same })].flat().filter(Boolean) : []));
  };
  const choose = (c) => { sel = c; keep.sel = c; setParam('rg', c); draw(); };
  load1(true); selects(); draw();
}

const DEMO_SUBS = [['population', 'Population'], ['age', 'Age and births'], ['income', 'Income and work'], ['education', 'Education'], ['industries', 'Jobs by industry']];
export const ukdemographics = { SUBS: DEMO_SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  const intro = { population: 'Who lives where in the UK, how fast each nation and region is growing, and how much of that comes from births and how much from people moving.', age: 'How old each nation and region is, how many babies are born and how long people live.', income: 'What people earn, what households have left to spend, how many live on a low income and how many work.',
    education: 'The share of adults with a degree-level qualification, in each nation and region.', industries: 'What people do for work in each nation and region, and where it differs from the country as a whole.' }[sub];
  let R, u;
  try { [R, u] = await Promise.all([load('uk_regions.json'), uk()]); } catch (e) { root.append(viewHead('Demographics', intro), failed('UK demographics', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Demographics', intro));
  const P = R.people, N = R.nomis;
  const F = (c, k) => R.flows?.[c]?.[k] || {};
  const p1 = (v) => `${v.toFixed(1)}%`, per = (a, b, k = 1) => (a == null || !b ? null : (a / b) * k);
  const series = (c, k, fn) => yearPts(Object.fromEntries(Object.entries(F(c, k)).map(([y, v]) => [y, fn(v, F(c, 'population')[y])])));
  if (sub === 'population') {
    const pop = pts([]).concat(yearPts(P.UK.pops));
    const mig = u.migration || { net: [], in: [], out: [] };
    const tiles = tileRow([[pop.map(([t, v]) => [t, v / 1e6]), 'People in the UK', (v) => `${v.toFixed(2)}M`, 'mid-year'], [pts(mig.net, 1e-3), 'Net migration, last 12 months', K, 'year ending'], [yearPts(F('UK', 'natchange')).length ? yearPts(F('UK', 'natchange')) : yearPts(Object.fromEntries(Object.entries(F('UK', 'births')).map(([y, v]) => [y, (v - F('UK', 'deaths')[y]) / 1000]))), 'Births minus deaths', K, 'year to June']]);
    regionExplorer(root, R, {
      pop: { label: 'Population, millions', short: 'Population', f: (v) => `${v.toFixed(1)}M`, src: ONS, noUK: true, change: 'pct', about: 'Everyone usually living there in the middle of the year.', hist: (c) => yearPts(P[c].pops).map(([t, v]) => [t, v / 1e6]) },
      growth: { label: 'Population growth in the year', short: 'Growth', f: (v) => `${v.toFixed(2)}%`, cd: 2, src: ONS, about: 'Change in the number of people between one middle of the year and the next. For growth over a longer time, pick Population and set the map to Change.', hist: (c) => { const a = yearPts(P[c].pops); return a.slice(1).map(([t, v], i) => [t, (v / a[i][1] - 1) * 100]); } },
      density: { label: 'People per square kilometre', short: 'Density', f: (v) => fmt.num(v), src: ONS, change: 'pct', about: 'People divided by land area.', hist: (c) => yearPts(P[c].pops).map(([t, v]) => [t, v / P[c].area]) },
      intl: { label: 'Net migration from abroad, per 1,000 people', short: 'From abroad', f: (v) => v.toFixed(1), src: ONS, about: 'People arriving from other countries to live for a year or more, minus those leaving, for every 1,000 residents.', hist: (c) => series(c, 'international_net', (v, p) => per(v, p, 1000)) },
      moves: { label: 'Net moves within the UK, per 1,000 people', short: 'Within the UK', f: (v) => sg(v, 1, ''), cuts: [-4, -1, 1, 4], noUK: true, src: ONS, about: 'People moving in from the rest of the UK minus people moving out to it, for every 1,000 residents. Orange loses people to other regions, green gains them.', hist: (c) => series(c, 'internal_net', (v, p) => per(v, p, 1000)) },
    }, params, setParam);
    const gr = chartGrid([
      chart('Net migration to the UK, 12 months to each quarter', ONS, 'q', (v) => `${v.toFixed(0)}K`, [line('Arrivals', pts(mig.in, 1e-3)), line('Departures', pts(mig.out, 1e-3), C.s3), line('Net migration', pts(mig.net, 1e-3), C.accent)], { zero: true }),
      chart('Why the population changes, a year', `${ONS}, years to June`, 'y', (v) => `${v.toFixed(0)}K`, [line('Births minus deaths', yearPts(Object.fromEntries(Object.entries(F('UK', 'births')).map(([y, v]) => [y, (v - F('UK', 'deaths')[y]) / 1000]))), C.s1, { type: 'bar', stack: true }), line('Net migration', yearPts(F('UK', 'international_net')).map(([t, v]) => [t, v / 1000]), C.accent, { type: 'bar', stack: true })]),
    ], undefined);
    root.append(...section('Migration and births', 'Migration has added more people than births for years. The newest migration figures are provisional and are revised as more travel records arrive.', tiles, h('div', { style: 'height:var(--space-md)' }), gr.node));
  } else if (sub === 'age') {
    const L = (c) => R.life?.[c], lp = (t) => `${+yOf(t) - 1}–${String(+yOf(t) + 1).slice(2)}`;
    const ag = (k) => (c) => yearPts(Object.fromEntries(Object.entries(P[c].agey).map(([y, a]) => [y, (a[k] / a.pop) * 100])));
    const lh = (s) => (c) => Object.entries(L(c)?.[s] || {}).map(([k, v]) => [Date.UTC(+k.slice(0, 4) + 1, 6, 1), v]);
    regionExplorer(root, R, {
      med: { label: 'Median age', short: 'Median age', f: (v) => v.toFixed(1), src: ONS, about: 'Half of people are older than this and half are younger.', hist: (c) => yearPts(P[c].medage) },
      old: { label: 'Aged 65 and over, % of people', short: '65 and over', f: p1, src: ONS, about: 'Share of residents aged 65 or more.', hist: ag('o65') },
      young: { label: 'Under 16, % of people', short: 'Under 16', f: p1, src: ONS, about: 'Share of residents under 16.', hist: ag('u16') },
      births: { label: 'Births per 1,000 people', short: 'Births', f: (v) => v.toFixed(1), src: ONS, about: 'Live births in the year for every 1,000 residents.', hist: (c) => series(c, 'births', (v, p) => per(v, p, 1000)) },
      lifef: { label: 'Life expectancy at birth, women', short: 'Life, women', f: (v) => v.toFixed(1), src: ONS, per: lp, noUK: true, about: 'Years a girl born today would live at current death rates, averaged over three years. The Office for National Statistics publishes this table for Great Britain, so Northern Ireland is blank.', hist: lh('f') },
      lifem: { label: 'Life expectancy at birth, men', short: 'Life, men', f: (v) => v.toFixed(1), src: ONS, per: lp, noUK: true, about: 'Years a boy born today would live at current death rates, averaged over three years. Northern Ireland is not in this table.', hist: lh('m') },
    }, params, setParam, { extra: (c, x) => {
      const ok = (y) => (P[c].agey[y] ? y : P.asof), y1 = ok(x.y), y0 = P[c].agey[x.b] ? x.b : Object.keys(P[c].agey).sort()[0];
      const bands = P.UK.agey[y1].bands.map((_, i, a) => (i === a.length - 1 ? '85+' : `${i * 5}–${i * 5 + 4}`));
      const mix = (k, y) => Object.fromEntries(bands.map((n, i) => [n, (P[k].agey[y].bands[i] / P[k].agey[y].pop) * 100]));
      const two = (title, sr) => { const p = panel(title, ONS, { cls: 'span-all', chartCls: 'tall' }); p.head.after(legend(sr.map((s) => ({ name: s.name, color: s.color, box: true })))); requestAnimationFrame(() => barChart(p.body, { cats: bands, series: sr, yFmt: p1, label: title })); return p.node; };
      return panels(1, two(`${R.names[c]}: share of people by age, ${y0} and ${y1}`, [{ name: y0, color: C.ref, values: mix(c, y0) }, { name: y1, color: C.s1, values: mix(c, y1) }]),
        two(`${R.names[c]} against the UK, share of people by age, ${y1}`, [{ name: R.names[c], color: C.accent, values: mix(c, y1) }, { name: R.names.UK, color: C.ref, values: mix('UK', y1) }]));
    } });
  } else if (sub === 'income') {
    const mo = R.money, py = R.poverty, mp = (t) => fmt.month(t), fy3 = (t) => `${+yOf(t) - 3}/${String(+yOf(t) - 2).slice(2)}–${+yOf(t) - 1}/${yOf(t).slice(2)}`;
    const hp = (box) => (c) => Object.entries(py?.[box]?.[c] || {}).map(([k, v]) => { const y = +k.slice(-2); return [Date.UTC(y > 90 ? 1900 + y : 2000 + y, 0, 1), v]; });
    const nq = (k) => (c) => pts(Object.entries(N[k][c] || {}).sort());
    regionExplorer(root, R, {
      pay: { label: 'Full-time pay, median a year', short: 'Pay', f: (v) => `£${(v / 1000).toFixed(1)}K`, src: `${ONS}, Annual Survey of Hours and Earnings`, change: 'pct', about: 'Half of full-time employees living there earn more than this and half earn less, before tax. Not adjusted for inflation.', hist: (c) => yearPts(N.pay[c], 3) },
      gdhi: { label: 'Disposable household income per person', short: 'Income', f: (v) => `£${(v / 1000).toFixed(1)}K`, src: ONS, change: 'pct', about: 'What households have left to spend or save after tax and benefits, divided by everyone who lives there. Not adjusted for inflation.', hist: (c) => yearPts(mo.gdhihead[c]) },
      gdp: { label: 'GDP per person', short: 'GDP', f: (v) => `£${(v / 1000).toFixed(1)}K`, src: ONS, change: 'pct', about: 'Output divided by residents, not adjusted for inflation. London\'s figure is lifted by people who work there but live elsewhere.', hist: (c) => yearPts(mo.gdphead[c]) },
      lowincome: { label: 'People in relative low income after housing costs', short: 'Low income', f: p1, src: 'Department for Work and Pensions', per: fy3, about: 'Share of people in households with less than 60% of the middle UK income, after paying for housing. Three-year averages.', hist: hp('ahc') },
      emp: { label: 'Employment rate, ages 16 to 64', short: 'Employed', f: p1, src: `${ONS}, Annual Population Survey`, per: mp, about: 'Share of people aged 16 to 64 with a job, over the twelve months to the date shown.', hist: nq('employment'), freq: 'q' },
      act: { label: 'Working or looking for work, ages 16 to 64', short: 'Participation', f: p1, src: `${ONS}, Annual Population Survey`, per: mp, about: 'Share of people aged 16 to 64 who are in work or looking for it, over the twelve months to the date shown.', hist: nq('activity'), freq: 'q' },
    }, params, setParam);
  } else if (sub === 'education') {
    regionExplorer(root, R, {
      deg: { label: 'Degree-level qualification, % of ages 16 to 64', short: 'Degree level', f: p1, src: `${ONS}, Annual Population Survey`, about: 'Share of people aged 16 to 64 with a qualification at level 4 or above: a degree, a higher diploma or the equivalent.', hist: (c) => yearPts(N.degree[c], 11) },
    }, params, setParam);
    root.append(note('The survey changed how it groups qualifications in 2022, so the line starts there. The US page also shows the share of people living in cities; the UK\'s four nations each define urban areas their own way, so there is no single figure to match it.'));
  } else jobsView(root, R, params, setParam);
} };

function jobsView(root, R, params, setParam) {
  const J = R.jobs, ys = Object.keys(J.UK.jobs).sort(), keys = Object.keys(J.UK.jobs[ys[0]]), mo = J.UK.asof.slice(0, 3), keep = {};
  const tot = (c, y) => keys.reduce((a, k) => a + (J[c].jobs[y][k] || 0), 0), sh = (c, k, y) => ((J[c].jobs[y][k] || 0) / tot(c, y)) * 100;
  const topOf = (c, y) => keys.slice().sort((a, b) => J[c].jobs[y][b] - J[c].jobs[y][a])[0];
  let ind = keys.includes(params.get('ind')) ? params.get('ind') : 'K';
  const box = h('div');
  root.append(controls(control('Industry', select(keys.map((k) => [k, R.sections[k]]), ind, (v) => { ind = v; setParam('ind', v); draw(); }, 'Industry'))), box);
  const src = `${ONS}, workforce jobs, ${{ Mar: 'March', Jun: 'June', Sep: 'September', Dec: 'December' }[mo]} of each year`;
  const draw = () => {
    box.replaceChildren();
    regionExplorer(box, R, { share: { label: `${R.sections[ind]}: share of jobs`, short: 'Share of jobs', f: P1, src, about: 'Jobs in this industry as a share of all jobs there, including the self-employed.', hist: (c) => ys.map((y) => [Date.UTC(+y, 8, 1), sh(c, ind, y)]) } }, params, setParam, { keep, extra: (c, x) => {
      const p = panel(`${R.names[c]}: how the mix of jobs changed, ${x.b} to ${x.y}`, src, { cls: 'span-all' });
      p.body.classList.remove('chart');
      const rows = keys.map((k) => ({ n: R.sections[k], j: J[c].jobs[x.y][k], j0: J[c].jobs[x.b][k], s: sh(c, k, x.y), s0: sh(c, k, x.b), d: sh(c, k, x.y) - sh('UK', k, x.y) })).sort((a, b) => b.j - a.j);
      const ud = (f) => (r) => (f(r) >= 0 ? 'up' : 'down');
      p.body.append(table([{ label: 'Industry', get: (r) => r.n }, { label: `Jobs, ${x.b}`, num: true, get: (r) => K(r.j0) }, { label: `Jobs, ${x.y}`, num: true, get: (r) => K(r.j) }, { label: 'Change', num: true, tone: ud((r) => r.j - r.j0), get: (r) => (r.j0 >= 5 ? sg((r.j / r.j0 - 1) * 100, 0) : 'n/a') },
        { label: `Share, ${x.b}`, num: true, get: (r) => P1(r.s0) }, { label: `Share, ${x.y}`, num: true, get: (r) => P1(r.s) }, { label: 'Change in share', num: true, tone: ud((r) => r.s - r.s0), get: (r) => sg(r.s - r.s0, 1, ' pts') }, { label: `Against the UK, ${x.y}`, num: true, tone: ud((r) => r.d), get: (r) => sg(r.d, 1, ' pts') }], rows));
      const big = panel(`Largest employer in each nation and region, ${x.b} and ${x.y}`, src, { cls: 'span-all' });
      big.body.classList.remove('chart');
      big.body.append(table([{ label: 'Nation or region', get: (k) => R.names[k] }, { label: x.b, get: (k) => `${R.sections[topOf(k, x.b)]} (${P1(sh(k, topOf(k, x.b), x.b))})` }, { label: x.y, get: (k) => `${R.sections[topOf(k, x.y)]} (${P1(sh(k, topOf(k, x.y), x.y))})` }], ['UK', ...CODES]));
      return panels(1, p.node, big.node);
    } });
  };
  draw();
}

// ---------------------------------------------------------------- Nations and regions
export const ukregions = { SUBS: [['finances', 'Public finances'], ['gdp', 'Share of UK GDP']], async render(root, params, { setParam, sub, isCurrent }) {
  let R;
  const intro = sub === 'gdp' ? 'How UK output is spread across the nations and regions, and how each one\'s share has moved.' : 'What the government raises and spends in each nation and region, against the size of its economy. ';
  try { R = await load('uk_regions.json'); } catch (e) { root.append(viewHead('Nations and regions', intro), failed('Regional data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Nations and regions', intro));
  if (sub === 'gdp') return regionGdp(root, R, params, setParam);
  const Fi = R.finance, G = R.money.gdp, yr = Fi.UK.year, gdpOf = (c, y) => G[c]?.[String(+y - 1)], popOf = (c, y) => R.flows?.[c]?.population?.[String(+y - 1)];
  const sharePts = (k) => (c) => yearPts(Object.fromEntries(Object.entries(Fi[c]?.[k] || {}).filter(([y]) => gdpOf(c, y)).map(([y, v]) => [y, ((k === 'nfb' ? -v : v) / gdpOf(c, y)) * 100])), 2);
  const src = `${ONS}, country and regional public finances`;
  const srcY = `${src}, years to March`;
  const pp = (v) => sg(v, 1), plus = CODES.filter((c) => Fi[c].nfb[yr] < 0).sort((a, b) => Fi[a].nfb[yr] - Fi[b].nfb[yr]).map((c) => (c === 'LON' || c === 'SCO' || c === 'WAL' || c === 'NI' ? '' : 'the ') + R.names[c]);
  if (plus.length) root.querySelector('.view-head p')?.append(` In the year to March ${yr}, ${plus.length > 1 ? `${plus.slice(0, -1).join(', ')} and ${plus[plus.length - 1]}` : plus[0]} paid in more than was spent there.`);
  regionExplorer(root, R, {
    bal: { label: 'Balance of taxes and spending, % of GDP', short: 'Balance', f: pp, cuts: [-15, -5, 0, 5], src: srcY, about: 'Money raised there minus money spent there or on its behalf, divided by its GDP. Negative means more is spent than raised. Regions do not run deficits of their own: the UK government borrows for the whole country.', hist: sharePts('nfb') },
    rev: { label: 'Taxes and other receipts, % of GDP', short: 'Receipts', f: P1, src: srcY, about: 'All public sector receipts raised there, divided by its GDP.', hist: sharePts('receipts') },
    out: { label: 'Public spending, % of GDP', short: 'Spending', f: P1, src: srcY, about: 'All public spending there or on its behalf, divided by its GDP.', hist: sharePts('spend') },
    head: { label: 'Balance per person', short: 'Per person', f: (v) => `${v < 0 ? '−' : '+'}£${fmt.num(Math.abs(v))}`, cuts: [-6000, -3000, 0, 3000], src: srcY, about: 'Money raised minus money spent for every resident.', cf: (v) => `${v < 0 ? '−' : '+'}£${fmt.num(Math.abs(v))}`, hist: (c) => yearPts(Object.fromEntries(Object.entries(Fi[c].nfb).filter(([y]) => popOf(c, y)).map(([y, v]) => [y, (-v * 1e6) / popOf(c, y)])), 2) },
  }, params, setParam, { extra: (c, x) => {
    const f = Fi[c], a = f.receipts, z = f.spend;
    const tb = (title, o, tt, key) => { const p = panel(title, `share of the total, years to March ${x.b} and ${x.y}`); p.body.classList.remove('chart');
      const rows = Object.entries(o).filter(([, v]) => v[x.y] != null).map(([n, v]) => ({ n, v: v[x.y], s: (v[x.y] / tt[x.y]) * 100, s0: v[x.b] == null ? null : (v[x.b] / tt[x.b]) * 100 })).sort((i, j) => j.v - i.v);
      const add = (k) => rows.reduce((i, r) => i + (r[k] || 0), 0);
      rows.push({ n: 'Everything else', v: tt[x.y] - add('v'), s: 100 - add('s'), s0: rows.some((r) => r.s0 == null) ? null : 100 - add('s0') });
      p.body.append(table([{ label: key, get: (r) => r.n }, { label: `£ billion, ${x.y}`, num: true, get: (r) => gbn(r.v / 1000, 1) }, { label: `Share, ${x.b}`, num: true, get: (r) => (r.s0 == null ? 'n/a' : P1(r.s0)) }, { label: `Share, ${x.y}`, num: true, get: (r) => P1(r.s) }, { label: 'Change', num: true, tone: (r) => (r.s0 == null ? '' : r.s >= r.s0 ? 'up' : 'down'), get: (r) => (r.s0 == null ? 'n/a' : sg(r.s - r.s0, 1, ' pts')) }], rows)); return p.node; };
    const yy = Object.keys(a).filter((y) => z[y] != null), hp = panel(`${R.names[c]}: receipts and spending, £ billion`, srcY, { cls: 'span-all' }), sr = [line('Receipts', yearPts(Object.fromEntries(yy.map((y) => [y, a[y] / 1000])), 2)), line('Spending', yearPts(Object.fromEntries(yy.map((y) => [y, z[y] / 1000])), 2), C.accent)];
    hp.head.after(legend(sr));
    requestAnimationFrame(() => timeChart(hp.body, { series: sr, yFmt: (v) => gbn(v), freq: 'y', label: 'Receipts and spending' }));
    return section(`${R.names[c]} in detail`, `In the year to March ${x.y}, receipts were ${gbn(a[x.y] / 1000)} against spending of ${gbn(z[x.y] / 1000)}.`, panels(1, hp.node, tb('What is raised there', f.tax, a, 'Tax'), tb('What is spent there', f.spendby, z, 'Area')));
  } });
  root.append(note('North Sea oil and gas revenue is given to regions by geography. The GDP used here leaves out offshore output, so Scotland\'s receipts look a little larger against its economy than they are. Years run April to March; they are divided by GDP of the calendar year they mostly fall in. The Office for National Statistics publishes these figures once a year.'));
} };

function regionGdp(root, R, params, setParam) {
  const G = R.money.gdp, ys = Object.keys(G.LON).sort(), sum = (y) => CODES.reduce((a, c) => a + G[c][y], 0), src = `${ONS}, offshore oil and gas left out`;
  regionExplorer(root, R, {
    share: { label: 'Share of UK GDP', short: 'Share', f: P1, cd: 2, src, noUK: true, about: 'Each nation\'s and region\'s share of their combined GDP, before inflation.', hist: (c) => ys.map((y) => [Date.UTC(+y, 6, 1), (G[c][y] / sum(y)) * 100]) },
    size: { label: 'GDP, £ billion', short: 'Size', f: (v) => gbn(v), src, noUK: true, change: 'pct', about: 'What each nation and region produced in the year, before inflation.', hist: (c) => ys.map((y) => [Date.UTC(+y, 6, 1), G[c][y] / 1000]) },
    grow: { label: 'GDP growth on a year, before inflation', short: 'Growth', f: P1, src, about: 'Change in output on the year before, in cash terms, so it includes rising prices.', hist: (c) => { const v = (y) => (c === 'UK' ? sum(y) : G[c][y]); return ys.slice(1).map((y, i) => [Date.UTC(+y, 6, 1), (v(y) / v(ys[i]) - 1) * 100]); } },
  }, params, setParam);
}

// ---------------------------------------------------------------- Public finances and debt
const MIXC = [C.s1, C.accent, C.s3, C.ok, C.s2, 'var(--color-cool-soft)', C.ref, 'var(--color-rule-2)', 'var(--color-bad-soft)', 'var(--color-cool)', 'var(--color-ok-soft)'];
export const ukfiscal = { SUBS: [['budget', 'Budget'], ['mix', 'Revenue and spending mix'], ['plan', 'Budgeted vs actual'], ['debt', 'Debt']], async render(root, params, { setParam, sub, isCurrent }) {
  const H = 'Public finances and debt';
  let u, p;
  try { [u, p] = await Promise.all([uk(), load('uk_public.json')]); } catch (e) { root.append(viewHead(H), failed('UK public finances', e)); return; }
  if (!isCurrent()) return;
  if (sub === 'mix') return ukMix(root, p, params, setParam);
  if (sub === 'plan') return ukPlan(root, p);
  root.append(viewHead(H, 'What the UK government collects, spends and borrows, and the debt it has built up. Figures cover the whole public sector except the state-owned banks. The year runs April to March.'));
  const s = (id, k = 1) => S(u, id, k);
  const bor = s('PSNB', -1e-3), debt = s('DEBT'), gdp = s('GDPCASH', 1e-3), fy = (t) => { const d = new Date(t); return d.getUTCFullYear() - (d.getUTCMonth() < 3 ? 1 : 0); };
  const end = last(bor)[0], now = fy(end), run = bor.filter(([t]) => fy(t) === now), was = bor.filter(([t]) => fy(t) === now - 1).slice(0, run.length), sum = (a) => a.reduce((x, q) => x + q[1], 0);
  const nm = (y) => `${y}-${String(y + 1).slice(2)}`;
  const gdp12 = rolling(gdp, 4), share12 = (a) => ratio(a, gdp12);
  const b12 = rolling(bor, 12), i12 = rolling(s('DEBTINT', 1e-3), 12), r12 = rolling(s('RECEIPTS', 1e-3), 12), t12 = rolling(s('TME', 1e-3), 12);
  const dy = at(debt, last(debt)[0] - 365 * DAY);
  if (sub === 'budget') root.append(panels(3,
    readingCell({ label: `${nm(now)} borrowing so far (${run.length} months)`, value: gbn(sum(run)), big: true, delta: -(sum(run) - sum(was)), deltaText: `${gbn(sum(was))} in the same months of ${nm(now - 1)}`, when: `through ${fmt.month(end)}` }),
    readingCell({ label: 'Public sector net debt', value: gbn(last(debt)[1]), big: true, delta: dy ? -(last(debt)[1] - dy[1]) : null, deltaText: dy ? `${sg(last(debt)[1] - dy[1], 0, 'B').replace(/([+−])/, '$1£')} in a year` : null, when: fmt.month(last(debt)[0]) }),
    readingCell({ label: 'Last full year\'s borrowing', value: gbn(sum(bor.filter(([t]) => fy(t) === now - 1))), big: true, when: `${nm(now - 1)}, April to March` })));
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const yrs = [...new Set(bor.map(([t]) => fy(t)))].filter((y) => y >= 2000);
  const bn = (v) => gbn(v);
  const g = sub === 'budget' ? chartGrid([
    chart('Borrowing by financial year', `${ONS} (latest year is the year so far)`, 'y', bn, [line('Borrowing', yrs.map((y) => [Date.UTC(y + 1, 2, 31), sum(bor.filter(([t]) => fy(t) === y))]).map(([t, v]) => [Math.min(t, end), v]), C.s1, { type: 'bar' })]),
    chart('Borrowing, last 12 months, % of GDP', ONS, 'm', P1, [line('12-month borrowing / GDP', share12(b12))]),
    chart('Receipts and spending, last 12 months', ONS, 'm', bn, [line('Spending', t12), line('Receipts', r12, C.s3)]),
    chart('Monthly borrowing', `${ONS} (negative is a surplus month)`, 'm', bn, [line('Borrowing', bor, C.s1, { type: 'bar' })]),
    chart('Debt interest, last 12 months', ONS, 'm', bn, [line('Interest paid by central government', i12, C.accent)]),
    chart('Day-to-day deficit and investment, last 12 months', ONS, 'm', bn, [line('Current budget deficit', rolling(s('CURBAL', -1e-3), 12), C.accent), line('Net investment', rolling(s('NETINV', -1e-3), 12))], { zero: true }),
  ], rc.x0) : chartGrid([
    chart('Public sector net debt', `${ONS}, monthly`, 'm', bn, [line('Net debt', debt)]),
    chart('Public sector net debt, % of GDP', ONS, 'm', pct(0), [line('Net debt / GDP', s('DEBTPCT'))], { tipFmt: P1 }),
    ...(u.series.DEBTHH ? [chart('Debt by sector, % of GDP', 'Bank for International Settlements', 'q', pct(0), [line('Government', s('DEBTGOV')), line('Households', s('DEBTHH'), C.s3), line('Companies outside finance', s('DEBTCO'), C.s2)], { tipFmt: P1 })] : []),
    chart('Household debt, % of disposable income', ONS, 'y', pct(0), [line('Household debt to income', s('DEBTINC'))], { tipFmt: P1 }),
    chart('Debt interest, % of receipts, last 12 months', ONS, 'm', P1, [line('Interest / receipts', ratio(i12, r12), C.accent)]),
  ], rc.x0);
  grids.push(g);
  root.append(...(sub === 'budget' ? section('Budget', 'Borrowing is spending minus receipts. The 12-month sums remove seasonal swings such as January\'s income tax payments.', g.node) : section('Debt', 'Net debt is what the public sector owes minus the cash and other assets it could sell quickly.', g.node)));
  root.append(note(sub === 'budget' ? 'Debt interest jumps around because about a quarter of UK government debt is linked to RPI inflation: when prices rise, the amount owed rises with them.' : 'The US page also shows the stock market\'s value against GDP. The UK has no open series that matches it, so household debt against income and interest against receipts are shown instead.'));
} };

function ukMix(root, p, params, setParam) {
  root.append(viewHead('Public finances and debt', 'What the UK government collects and spends, by category, over the last ten full financial years.'));
  let mode = params.get('mode') === 'share' ? 'share' : 'gbp';
  const R = p.spend.rows, iy = (y) => p.spend.years.indexOf(y);
  const interest = 'of which: public sector debt interest';
  const out = [['Pensions and benefits', ['Social protection']], ['Health', ['Health']], ['Education', ['Education']], ['Debt interest', [interest]], ['Economy and transport', ['Economic affairs']], ['Defence', ['Defence']], ['Police, courts and prisons', ['Public order and safety']], ['Housing and environment', ['Housing and community amenities', 'Environment protection']]];
  const spend = (y) => { const tot = R['Total Managed Expenditure'][iy(y)], o = Object.fromEntries(out.map(([n, k]) => [n, k.reduce((a, x) => a + (R[x]?.[iy(y)] ?? 0), 0)])); o['Everything else'] = tot - Object.values(o).reduce((a, b) => a + b, 0); return { tot, o }; };
  const merged = { 'Income tax': ['Income tax (PAYE)', 'Income tax (self assessment)'], 'National insurance': ['National insurance'], VAT: ['VAT'], 'Corporation tax': ['Corporation tax'], 'Council tax and business rates': ['Council tax', 'Business rates'], 'Fuel, alcohol and tobacco duties': ['Fuel, alcohol and tobacco duties'], 'Property, shares and capital gains': ['Stamp duty (property and shares)', 'Capital gains and inheritance tax'], 'Interest and dividends': ['Interest and dividends'] };
  const rec = (y) => { const tot = p.total[y], o = Object.fromEntries(Object.entries(merged).map(([n, k]) => [n, k.reduce((a, x) => a + (p.receipts[x]?.[y] ?? 0), 0)])); o['Everything else'] = tot - Object.values(o).reduce((a, b) => a + b, 0); return { tot, o }; };
  const sides = [['Where the money comes from', ONS, rec, Object.keys(p.total).sort().slice(-10)], ['Where it goes', 'HM Treasury, Public Expenditure Statistical Analyses', spend, p.spend.years.slice(-10)]];
  const boxes = sides.map(([t, src, fn, ys]) => { const b = panel(t, src, { chartCls: 'tall' }); const names = Object.keys(fn(ys[0]).o); b.head.after(legend(names.map((n, i) => ({ name: n, color: MIXC[i], box: true })))); return { b, fn, ys, names, t }; });
  const draw = () => boxes.forEach(({ b, fn, ys, names, t }) => { const D = Object.fromEntries(ys.map((y) => [y, fn(y)]));
    barChart(b.body, { cats: ys, stacked: true, series: names.map((n, i) => ({ name: n, color: MIXC[i], values: Object.fromEntries(ys.map((y) => [y, mode === 'share' ? (D[y].o[n] / D[y].tot) * 100 : D[y].o[n]])) })), yFmt: mode === 'share' ? pct(0) : (v) => gbn(v), label: t }); });
  const rows = boxes.flatMap(({ fn, ys, names }, k) => { const a = fn(ys[0]), b = fn(ys[ys.length - 1]); return names.map((n) => ({ side: k ? 'Spending' : 'Receipts', n, a: a.o[n], b: b.o[n], sa: (a.o[n] / a.tot) * 100, sb: (b.o[n] / b.tot) * 100 })); });
  const [ya, yb] = [boxes[0].ys[0], boxes[0].ys[boxes[0].ys.length - 1]];
  root.append(controls(control('Show', seg([['gbp', '£ billions'], ['share', 'Share of total']], mode, (v) => { mode = v; setParam('mode', v === 'gbp' ? null : v); draw(); }, 'Units'))), panels(2, ...boxes.map((x) => x.b.node)),
    ...section('How the mix changed', `The latest full financial year against the first one shown.`, table([{ label: '', get: (r) => r.side }, { label: 'Category', get: (r) => r.n }, { label: `${ya}, £B`, num: true, get: (r) => fmt.num(r.a) }, { label: `${yb}, £B`, num: true, get: (r) => fmt.num(r.b) }, { label: `Share ${ya}`, num: true, get: (r) => P1(r.sa) }, { label: `Share ${yb}`, num: true, get: (r) => P1(r.sb) }, { label: 'Share change', num: true, tone: (r) => (r.sb > r.sa ? 'up' : 'down'), get: (r) => `${fmt.signed(r.sb - r.sa)} pts` }], rows)),
    note('Receipts are added up from the monthly figures for each tax. Everything else in receipts includes VAT refunds, vehicle and insurance taxes, fees and pension contributions; in spending it includes culture, overseas aid, running costs and accounting adjustments.'));
  draw();
}

function ukPlan(root, p) {
  root.append(viewHead('Public finances and debt', 'What the official forecast said before each financial year began, the estimate made during it, and what actually happened. Hover a bar for its value.'));
  const Fc = p.forecasts, names = { receipts: 'Receipts', spend: 'Spending', psnb: 'Borrowing' };
  const all = Object.keys(Fc.psnb).sort(), y1 = +Object.keys(p.actual.psnb).sort().pop().slice(0, 4) + 1, ys = Array.from({ length: 10 }, (_, i) => y1 - 9 + i), lab = (y) => `${y}-${String(y + 1).slice(2)}`;
  const mon = (d) => fmt.month(T(d));
  const pickV = (y) => ({ bud: all.filter((d) => d < `${y}-04` && Fc.psnb[d][lab(y)] != null).pop(), revd: all.filter((d) => d >= `${y}-08` && d < `${y + 1}-02` && Fc.psnb[d][lab(y)] != null).pop() });
  const data = ys.map((y) => { const v = pickV(y), L = lab(y); return { L, v, get: (k, c) => (c === 'act' ? p.actual[k][L] : v[c] ? Fc[k][v[c]]?.[L] : null) }; });
  const cols = [['bud', 'Budgeted', C.s2], ['revd', 'Revised', C.s1], ['act', 'Actual', C.accent]];
  const ps = Object.keys(names).map((k) => { const b = panel(names[k], '£ billions'); b.head.after(legend(cols.map(([, n, c]) => ({ name: n, color: c, box: true }))));
    requestAnimationFrame(() => barChart(b.body, { cats: data.map((d) => d.L), series: cols.map(([c, n, color]) => ({ name: n, color, values: Object.fromEntries(data.map((d) => [d.L, d.get(k, c) ?? null])) })), yFmt: (v) => gbn(v), label: names[k] })); return b.node; });
  const full = data.filter((d) => d.get('psnb', 'act') != null);
  root.append(panels(3, ...ps), ...section('Misses', 'Actual against the forecast made before the year began. A positive borrowing miss means the government borrowed more than planned.', table([{ label: 'Year', get: (d) => d.L },
    ...Object.keys(names).map((k) => ({ label: `${names[k]} miss`, num: true, get: (d) => { const a = d.get(k, 'act'), b = d.get(k, 'bud'); return b == null ? 'n/a' : `${sg(a - b, 0, 'B').replace(/([+−]|^)(\d)/, '$1£$2')} (${sg(((a - b) / b) * 100)})`; } }))], full)),
  ...section('Where the numbers come from', '', table([{ label: 'Year', get: (d) => d.L }, { label: 'Budgeted', get: (d) => (d.v.bud ? `OBR forecast, ${mon(d.v.bud)}` : 'n/a') }, { label: 'Revised', get: (d) => (d.v.revd ? `OBR forecast, ${mon(d.v.revd)}` : 'none that autumn') }, { label: 'Actual', get: (d) => (d.get('psnb', 'act') == null ? 'year not over' : `${ONS}, latest`) }], data)),
  note('Forecasts are from the Office for Budget Responsibility\'s database. Definitions have changed since some of them were made (student loans and pensions moved in 2019, for example), so part of a miss in older years is a change in what is counted.'));
}

// ---------------------------------------------------------------- Balance of payments and trade
export const ukexternal = { SUBS: [['bop', 'Balance of payments'], ['trade', 'Trade in goods']], async render(root, params, { setParam, sub, isCurrent }) {
  const H = 'Balance of payments and trade', intro = 'The current, capital and financial accounts and reserves, then goods trade with the largest partners and what is traded.';
  let u, tr;
  try { [u, tr] = await Promise.all([uk(), sub === 'trade' ? load('uk_trade.json') : null]); } catch (e) { root.append(viewHead(H, intro), failed('UK trade data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, intro));
  if (sub === 'trade') return ukTrade(root, tr, params, setParam);
  let freq = params.get('f') === 'a' ? 'a' : 'q', unit = params.get('u') === 'gdp' ? 'gdp' : 'gbp';
  const rc = rangeControl(params, setParam, (v) => { x0 = v; draw(); });
  let x0 = rc.x0;
  root.append(controls(rc.node, control('Frequency', seg([['q', 'Quarterly'], ['a', 'Yearly']], freq, (v) => { freq = v; setParam('f', v === 'q' ? null : v); draw(); }, 'Frequency')), control('Units', seg([['gbp', '£ billions'], ['gdp', '% of GDP']], unit, (v) => { unit = v; setParam('u', v === 'gbp' ? null : v); draw(); }, 'Units'))));
  const q = (id, k = 1e-3) => S(u, id, k), gdp = q('GDPCASH');
  const CA = [['GDSBAL', 'Goods', C.s1], ['SVSBAL', 'Services', C.s2], ['PRIBAL', 'Primary income', C.s3], ['SECBAL', 'Secondary income', C.s4]];
  // the source counts money flowing in as positive; turned round here so that positive means the UK lent abroad on net, as on the US page
  const FA = [['FDI', 'Direct investment', C.s1], ['PORT', 'Portfolio', C.s2], ['OTHINV', 'Other investment', C.s3], ['DERIV', 'Derivatives', C.s4], ['RESFLOW', 'Reserve assets', C.accent]];
  const byY = (p) => { const o = {}; for (const [t, v] of p) (o[new Date(t).getUTCFullYear()] ||= []).push(v); return Object.fromEntries(Object.entries(o).filter(([, v]) => v.length === 4).map(([y, v]) => [y, v.reduce((a, b) => a + b, 0)])); };
  const gY = byY(gdp);
  const tf = (p) => (freq === 'q' ? (unit === 'gbp' ? p : ratio(p, gdp)) : Object.entries(byY(p)).map(([y, v]) => [Date.UTC(+y, 6, 1), unit === 'gbp' ? v : gY[y] ? (v / gY[y]) * 100 : null]).filter((z) => z[1] != null));
  const pCA = panel('Current account and its mix', ONS, { cls: 'span-2', chartCls: 'tall' }), pFA = panel('Financial account by type', `${ONS}, not seasonally adjusted (positive means the UK lent abroad on net)`, { cls: 'span-2', chartCls: 'tall' }), pK = panel('Capital account', ONS), pR = panel('Reserves: change and level', ONS);
  pCA.head.after(legend([...CA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Current account balance', color: C.accent }]));
  pFA.head.after(legend([...FA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Net lending or borrowing', color: 'var(--color-ink-2)' }]));
  pR.head.after(legend([{ name: 'Change in reserve assets', color: C.s1, box: true }, { name: 'Reserve assets, level', color: C.accent }]));
  const tbl = h('div');
  root.append(...section('Balance of payments', 'The current account plus the capital account roughly equals the financial account; the gap is errors and omissions.', panels(2, pCA.node, pFA.node, pK.node, pR.node), tbl));
  function draw() {
    const x1 = Date.now(), yF = unit === 'gdp' ? P1 : (v) => gbn(v), tipFmt = unit === 'gdp' ? P2 : (v) => gbn(v, 1), fr = freq === 'q' ? 'q' : 'y', o = { tipFmt, freq: fr, x0, x1 };
    timeChart(pCA.body, { ...o, yFmt: yF, series: [...CA.map(([id, n, c]) => line(n, tf(q(id)), c, { type: 'bar', stack: true })), line('Current account', tf(q('CABAL')), C.accent)], label: 'Current account mix' });
    timeChart(pFA.body, { ...o, yFmt: yF, series: [...FA.map(([id, n, c]) => line(n, tf(q(id, -1e-3)), c, { type: 'bar', stack: true })), line('Net lending or borrowing', tf(q('FANET', -1e-3)), 'var(--color-ink-2)')], label: 'Financial account mix' });
    timeChart(pK.body, { ...o, yFmt: unit === 'gdp' ? P2 : (v) => gbn(v, 1), series: [line('Capital account', tf(q('CAPBAL')), C.s1, { type: 'bar' })], label: 'Capital account' });
    timeChart(pR.body, { ...o, yFmt: yF, series: [line('Change in reserve assets', tf(q('RESFLOW', -1e-3)), C.s1, { type: 'bar' }), line('Reserve assets, level', unit === 'gbp' ? q('RESLEVEL') : ratio(q('RESLEVEL'), rolling(gdp, 4)), C.accent)], label: 'Reserves' });
    const Y = Object.fromEntries([['ca', 'CABAL', 1], ['g', 'GDSBAL', 1], ['s', 'SVSBAL', 1], ['pi', 'PRIBAL', 1], ['si', 'SECBAL', 1], ['k', 'CAPBAL', 1], ['fa', 'FANET', -1], ['ra', 'RESFLOW', -1], ['eo', 'EO', 1]].map(([k, id, sgn]) => [k, byY(q(id, 1e-3 * sgn))]));
    const b = (k) => (y) => (Y[k][y] == null ? 'n/a' : fmt.num(Y[k][y])), tone = (k) => (y) => (Y[k][y] > 0 ? 'pos' : Y[k][y] < 0 ? 'neg' : '');
    const box = panel('Yearly totals, £ billions', ONS, { cls: 'span-all' }); box.body.classList.remove('chart');
    box.body.append(table([{ label: 'Year', get: (y) => y }, { label: 'Current account', num: true, tone: tone('ca'), get: b('ca') }, { label: 'Goods', num: true, get: b('g') }, { label: 'Services', num: true, get: b('s') }, { label: 'Primary income', num: true, get: b('pi') }, { label: 'Secondary income', num: true, get: b('si') }, { label: 'Capital account', num: true, get: b('k') }, { label: 'Financial account', num: true, tone: tone('fa'), get: b('fa') }, { label: 'Change in reserves', num: true, get: b('ra') }, { label: 'Errors and omissions', num: true, get: b('eo') }, { label: 'Current account, % GDP', num: true, get: (y) => (gY[y] ? P1((Y.ca[y] / gY[y]) * 100) : 'n/a') }], Object.keys(Y.ca).sort().slice(-10).reverse()));
    tbl.replaceChildren(h('div', { style: 'margin-top:var(--space-md)' }, panels(1, box.node)));
  }
  draw();
} };

function ukTrade(root, tr, params, setParam) {
  let sel = tr.top.includes(params.get('tc')) ? params.get('tc') : null, sp = tr.products.some((p) => p.name === params.get('tp')) ? params.get('tp') : null;
  const nm = (c) => tr.names[c].replace(' incl. Puerto Rico', ''), ys = Object.keys(tr.annual.W1).sort(), roll = `12 months to ${fmt.month(T(tr.to))}`;
  let per = ys.includes(params.get('y')) ? params.get('y') : '12';
  const part = h('section', { class: 'panel' }), prod = h('section', { class: 'panel' }), hist = panel('', `${ONS}, yearly`, { cls: 'span-all' }), ph = panel('', `${ONS}, yearly`, { cls: 'span-all' });
  const bars = (mx) => (r) => h('div', { class: 'bar-cell' }, h('i', { style: `width:${Math.max(2, (r.x / mx) * 90)}px` }), h('i', { class: 'm', style: `width:${Math.max(2, (r.m / mx) * 90)}px` }));
  const ch = (a, b) => (b ? (a / b - 1) * 100 : null), chCol = (label, a, b) => ({ label, num: true, tone: (r) => (ch(r[a], r[b]) == null ? '' : r[a] >= r[b] ? 'up' : 'down'), get: (r) => (ch(r[a], r[b]) == null ? 'n/a' : sg(ch(r[a], r[b]), 0)) });
  const cols = (first, rows, total) => { const mx = Math.max(...rows.map((r) => Math.max(r.x, r.m))); return [{ label: first, get: (r) => r.n }, { label: 'Exports', num: true, get: (r) => gbn(r.x, 1) }, chCol('On a year', 'x', 'x0'), { label: 'Imports', num: true, get: (r) => gbn(r.m, 1) }, chCol('On a year', 'm', 'm0'), { label: 'Balance', num: true, tone: (r) => (r.x >= r.m ? 'pos' : 'neg'), get: (r) => gbn(r.x - r.m, 1) }, { label: 'Share of trade', num: true, get: (r) => P1(((r.x + r.m) / total) * 100) }, { label: '', get: bars(mx) }]; };
  const two = (c, back) => (per === '12' ? (back ? tr.prev12 : tr.year12)[c] : tr.annual[c]?.[String(+per - back)]) || [null, null];
  const row = (c) => ({ c, n: nm(c), x: two(c, 0)[0] / 1000, m: two(c, 0)[1] / 1000, x0: two(c, 1)[0] / 1000, m0: two(c, 1)[1] / 1000 });
  const total = (p, back) => { const v = per === '12' ? p.slice(back ? -24 : -12, back ? -12 : undefined) : p.filter(([d]) => d.slice(0, 4) === String(+per - back)); return v.length === 12 ? v.reduce((a, [, x]) => a + x, 0) / 1000 : null; };
  const lgd = () => legend([{ name: 'Exports', color: 'var(--color-cool)', box: true }, { name: 'Imports', color: 'var(--series-3)', box: true }]);
  const history = (p, title, x, m) => {
    p.head.querySelector('h3').textContent = title;
    if (!p.head.nextSibling?.classList?.contains('legend')) p.head.after(legend([{ name: 'Exports', color: C.s1 }, { name: 'Imports', color: C.s3 }, { name: 'Balance', color: C.accent, box: true }]));
    timeChart(p.body, { series: [line('Balance', x.map(([t, v], i) => [t, v - m[i][1]]), C.accent, { type: 'bar' }), line('Exports', x), line('Imports', m, C.s3)], yFmt: (v) => gbn(v), freq: 'y', label: 'Trade history' });
  };
  const yearly = (p) => { const o = {}; for (const [d, v] of p) (o[d.slice(0, 4)] ||= []).push(v); return Object.entries(o).filter(([, v]) => v.length === 12).map(([y, v]) => [Date.UTC(+y, 6, 1), v.reduce((a, b) => a + b, 0) / 1000]); };
  const lead = h('p', { class: 'note' });
  const draw = () => {
    const W = two('W1', 0), eu = two('B5', 0), tot = (W[0] + W[1]) / 1000, when = per === '12' ? roll : per;
    lead.textContent = eu[0] ? `In ${per === '12' ? `the ${roll}` : per} the European Union took ${P1((eu[0] / W[0]) * 100)} of UK goods exports and supplied ${P1((eu[1] / W[1]) * 100)} of its imports. Services, where the UK runs a surplus, are under Economy.` : '';
    const rows = tr.top.map(row).filter((r) => r.x + r.m > 0).sort((a, b) => (b.x + b.m) - (a.x + a.m)).slice(0, 20);
    part.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `Top 20 partners, ${when}`), h('span', { class: 'src' }, `UK total: exports ${gbn(W[0] / 1000)}, imports ${gbn(W[1] / 1000)}`)), lgd(),
      table(cols('Partner', rows, tot), rows, { selected: sel ? rows.findIndex((r) => r.c === sel) : -1, onRow: (r) => { sel = sel === r.c ? null : r.c; setParam('tc', sel); draw(); } }), note('Select a partner to see its history below.'));
    const pr = tr.products.map((p) => ({ n: p.name, x: total(p.x, 0), m: total(p.m, 0), x0: total(p.x, 1), m0: total(p.m, 1) })).sort((a, b) => (b.x + b.m) - (a.x + a.m));
    prod.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `What the UK trades, ${when}`), h('span', { class: 'src' }, ONS)), lgd(),
      table(cols('Product', pr, tot), pr, { selected: sp ? pr.findIndex((r) => r.n === sp) : -1, onRow: (r) => { sp = r.n; setParam('tp', sp); draw(); } }), note('Select a product to see its history below.'));
    const A = tr.annual[sel || 'W1'], p = (i) => ys.filter((y) => A[y]).map((y) => [Date.UTC(+y, 6, 1), A[y][i] / 1000]);
    history(hist, `${sel ? nm(sel) : 'All partners'}: exports, imports and balance`, p(0), p(1));
    const one = tr.products.find((x) => x.name === (sp || pr[0].n));
    history(ph, `${one.name}: exports, imports and balance`, yearly(one.x), yearly(one.m));
  };
  root.append(...section('Trade in goods', '', controls(control('Period', select([['12', roll], ...ys.slice().reverse().map((y) => [y, y])], per, (v) => { per = v; setParam('y', v === '12' ? null : v); draw(); }, 'Period'))), lead, panels(1, part, hist.node, prod, ph.node)),
    note('Seasonally adjusted, on a balance of payments basis, before inflation. Gold and other precious metals are in the partner totals and can move a single month sharply. What the UK trades with each partner, product by product, is on the ', h('a', { href: '#worldtrade?s=countries' }, 'Global trade'), ' page.'));
  draw();
}

// ---------------------------------------------------------------- Rates and credit
export const ukrates = { SUBS: [['yields', 'Yields and the curve'], ['history', 'Policy, spreads and credit']], async render(root, params, { setParam, sub, isCurrent }) {
  const H = 'Rates and credit', intro = 'Bank Rate, the gilt curve on any day since 2016, term spreads, real yields, and what homeowners and companies pay to borrow.';
  let u, cv;
  try { [u, cv] = await Promise.all([uk(), sub === 'yields' ? load('uk_curve.json') : null]); } catch (e) { root.append(viewHead(H, intro), failed('UK rates', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, intro));
  const s = (id, k = 1) => S(u, id, k);
  if (sub === 'yields') {
    root.append(panels(4, ...[['BANKRATE', 'Bank Rate'], ['SPOT2', '2-year gilt'], ['SPOT10', '10-year gilt'], ['SPOT30', '30-year gilt']].map(([id, n]) => { const p = s(id), b = last(p), a = at(p, b[0] - 30 * DAY); const d = a ? (b[1] - a[1]) * 100 : null; return readingCell({ label: n, value: P2(b[1]), delta: d, deltaText: d == null ? null : `${sg(d, 0, ' bp')} in a month`, when: fmt.date(b[0]) }); })));
    const lab = cv.tenors.map((t) => (t < 1 ? `${t * 12}M` : `${t}Y`)), row = Object.fromEntries(cv.dates.map((d, i) => [d, cv.nominal[i]]));
    const ex = explorer({ levels: true, compare: '3,6,12', title: 'Gilt yield curve', src: `${BOE}, daily close`, key: 'yc', dates: cv.dates, curveOn: (d) => ({ values: Object.fromEntries(lab.map((l, i) => [l, row[d]?.[i] ?? null])) }), catsOf: () => lab.filter((l, i) => cv.nominal[cv.nominal.length - 1][i] != null), catFmt: Object.assign((c) => c, { header: 'Maturity' }), yFmt: P2, diffFmt: (v) => sg(v * 100, 0, ' bp'), params, setParam });
    root.append(...section('Yield curve', 'The latest yields against 3 months, 6 months and a year ago. Pick any other date to see the curve on that day.', panels(1, ex.node)),
      note('Zero-coupon yields fitted by the Bank of England from gilt prices, published a few working days later. The 2-year has run about 0.1 to 0.2 of a point below the benchmark-bond yield quoted in the news since early 2025; the 10-year is close to it. There is no free live feed of gilt yields, so this page shows closes, not intraday quotes. The Bank leaves the six-month point out on days when no gilt is close enough to it.'));
    return;
  }
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const d10 = s('SPOT10'), d2 = s('SPOT2'), d5 = s('SPOT5'), be = s('BE10'), br = s('BANKRATE');
  const bp = (v) => `${v.toFixed(0)} bp`, gap = (a, b, lag = 40) => combine(a, [b], (x, y) => (x - y) * 100, lag);
  // a monthly rate against the average gilt yield of the same month
  const month = (p) => { const m = new Map(); for (const [t, v] of p) { const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); (m.get(k) || m.set(k, []).get(k)).push(v); } return [...m].map(([t, v]) => [t, v.reduce((a, b) => a + b, 0) / v.length]); };
  const term = gap(d10, d2, 5), real = combine(d10, [be], (a, b) => a - b, 5);
  const specs = [
    chart('Policy and market rates', BOE, 'd', P1, [line('Bank Rate', br, C.accent), line('SONIA overnight rate', s('SONIA'), C.ref), line('2-year gilt', d2, C.s3), line('10-year gilt', d10)], { span: true, tall: true, tipFmt: P2 }),
    chart('Term spreads', `${BOE} (negative means inverted)`, 'd', bp, [line('10-year minus 2-year', term), line('10-year minus Bank Rate', gap(d10, br, 5), C.s3)], { zero: true }),
    chart('10-year real yield and breakeven inflation', `${BOE} (RPI)`, 'd', P1, [line('Real yield', real), line('Breakeven inflation', be, C.s3)], { tipFmt: P2, zero: true }),
    chart('Mortgage rates and the five-year gilt', BOE, 'd', P1, [line('Two-year fix', s('MORT2'), C.accent), line('Five-year fix', s('MORT5')), line('Five-year gilt', d5, C.ref)], { tipFmt: P2 }),
    chart('What borrowers pay over gilts', `${BOE}, calculated from monthly averages`, 'm', bp, [line('Five-year mortgage over the 5-year gilt', gap(s('MORT5'), month(d5), 5)), line('New business loan over the 2-year gilt', gap(s('BIZLOAN'), month(d2), 5), C.accent)], { zero: true }),
  ];
  const g = chartGrid(specs, rc.x0); grids.push(g);
  root.append(...section('History', 'Gilts are daily closes. Loan rates are monthly averages, and so are mortgage rates since February 2019; before that they are month-end rates.', g.node));
  const cp = combinePanel([chart('Bank Rate', '', 'd', P1, [line('Bank Rate', br)]), chart('2-year gilt', '', 'd', P1, [line('2-year gilt', d2)]), chart('10-year gilt', '', 'd', P1, [line('10-year gilt', d10)]), chart('10-year minus 2-year', '', 'd', bp, [line('Term spread', term)]), chart('Real 10-year', '', 'd', P1, [line('Real 10-year', real)]), chart('Two-year fixed mortgage', '', 'm', P1, [line('Two-year fix', s('MORT2'))]), chart('Pound against the dollar', '', 'd', (v) => `$${v.toFixed(2)}`, [line('GBP/USD', s('GBPUSD'))]), chart('FTSE 100', '', 'd', (v) => fmt.num(v), [line('FTSE 100', s('FTSE100'))])], rc.x0, { pick: [2, 3] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any two to four of these on one chart.', cp.node)); }
  root.append(note('Gilt yields here are zero-coupon yields. The 2-year has run about 0.1 to 0.2 of a point below the benchmark quoted in the news since early 2025, which makes the gap between 10 and 2 years look wider by the same amount. Sterling corporate bond spreads are owned by index providers and are not free to republish, so what homeowners and companies pay over gilts is shown in their place. UK index-linked gilts follow RPI, which runs above CPI, so these real yields sit lower than US ones.'));
} };

// ---------------------------------------------------------------- Liquidity
export const ukliquidity = { async render(root, params, { setParam, isCurrent }) {
  root.append(viewHead('Liquidity', 'How much central-bank money UK banks hold: the reserves created when the Bank of England buys bonds or lends to banks.'));
  let u; try { u = await uk(); } catch (e) { root.append(failed('UK liquidity', e)); return; }
  if (!isCurrent()) return;
  const s = (id, k = 1) => S(u, id, k), B = (id) => s(id, 1e-3), res = B('RESERVES'), [t1, v1] = last(res), d = new Date(t1), four = Date.UTC(d.getUTCFullYear() - 4, d.getUTCMonth(), d.getUTCDate());
  const win = res.filter((p) => p[0] >= four), vals = win.map((p) => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), m1 = at(res, t1 - 30 * DAY), rk = percentile(vals, v1);
  const lead = panel('Bank reserves, last four years', `${BOE}, weekly`, { chartCls: 'tall' });
  const cell = readingCell({ label: 'Reserves at the Bank of England', value: gbn(v1), big: true, delta: m1 ? v1 - m1[1] : null, deltaText: m1 ? `${v1 < m1[1] ? '−' : '+'}£${Math.abs(v1 - m1[1]).toFixed(0)}B in a month` : null, when: fmt.date(t1) });
  cell.append(h('p', { class: 'context' }, `${rk < 1 ? 'The lowest of any week' : `Higher than ${rk}% of weeks`} in the last four years. The four-year range is ${gbn(lo)} to ${gbn(hi)}.`));
  lead.head.after(legend([{ name: 'Reserves', color: C.s1 }, { name: 'Four-year low and high', color: C.ref, dash: true }]));
  root.append(h('div', { class: 'panels lead-reading' }, cell, lead.node));
  timeChart(lead.body, { series: [line('Reserves', win), line('Four-year high', [[four, hi], [t1, hi]], C.ref, { dash: true, thin: true }), line('Four-year low', [[four, lo], [t1, lo]], C.ref, { dash: true, thin: true })], yFmt: (v) => gbn(v), freq: 'd', x0: four, x1: t1, label: 'Bank reserves, four years' });
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)), '5Y');
  root.append(controls(rc.node));
  const bn = (v) => gbn(v), repo = combine(B('ILTR'), [B('STREPO')], (a, b) => a + b, 8);
  const gspec = [
    chart('What creates the reserves', BOE, 'd', bn, [line('Gilts bought (quantitative easing), at cost', B('APFGILTS'), C.accent), line('Repo loans to banks', repo), line('Term Funding Scheme loans', B('TFSME'), C.s3)], { span: true, tall: true }),
    chart('Banknotes in circulation', BOE, 'd', bn, [line('Notes', B('NOTES'))]),
    chart('M4 money supply, year over year', BOE, 'm', P1, [line('M4 growth', s('M4Y'))], { zero: true }),
    chart('Sterling trade-weighted index', `${BOE}, January 2005 = 100`, 'd', (v) => v.toFixed(0), [line('Sterling index', s('STERLING'))], { tipFmt: (v) => v.toFixed(1) }),
    chart('Overnight rate against Bank Rate', BOE, 'd', (v) => `${v.toFixed(0)} bp`, [line('SONIA minus Bank Rate', combine(s('SONIA'), [s('BANKRATE')], (a, b) => (a - b) * 100, 4))], { zero: true, tipFmt: (v) => `${v.toFixed(1)} bp` }),
  ];
  const g = chartGrid(gspec, rc.x0); grids.push(g);
  root.append(...section('Drivers', 'The Bank of England is running down the gilts it bought, which drains reserves. Banks are replacing part of them by borrowing through its weekly and six-month repo loans.', g.node));
  const cp = combinePanel([chart('Reserves', '', 'd', bn, [line('Reserves', res)]), ...gspec, chart('FTSE 100', '', 'd', (v) => fmt.num(v), [line('FTSE 100', s('FTSE100'))]), chart('10-year gilt', '', 'd', P1, [line('10-year gilt', s('SPOT10'))])], rc.x0, { pick: [0, 1] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Reserves against what creates them, the pound or markets.', cp.node)); }
  root.append(note('The US page subtracts the Treasury\'s cash and reverse repo from the Fed\'s assets. The Bank of England publishes its assets in full only with a delay, so reserves, which it publishes every week, are the direct measure here. No official body publishes a UK financial conditions index.'));
} };

// ---------------------------------------------------------------- the two scroll pages
const HREF = (v, s) => `#${v}${s ? `?s=${s}` : ''}`;
async function files(names) { return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await load(`uk${n ? `_${n}` : ''}.json`).catch(() => null)]))); }
const upDown = (d, eps = 0.05) => (d > eps ? 'up' : d < -eps ? 'down' : 'about the same');

function rateChapters(u) {
  const s = (id, k = 1) => S(u, id, k), Y = 365 * DAY;
  return {
    boe: () => { const br = s('BANKRATE'), now = last(br), was = at(br, now[0] - Y), cpi = last(s('CPIY')); const d = now[1] - was[1];
      return { kicker: 'The Bank of England', title: d < -0.01 ? 'Bank Rate is lower than a year ago' : d > 0.01 ? 'Bank Rate is higher than a year ago' : 'Bank Rate has not moved in a year', body: [`Bank Rate is ${P2(now[1])}, against ${P2(was[1])} a year ago. Inflation is ${P1(cpi[1])}, ${cpi[1] > 2.1 ? `${(cpi[1] - 2).toFixed(1)} points above` : cpi[1] < 1.9 ? `${(2 - cpi[1]).toFixed(1)} points below` : 'close to'} the 2% target.`], link: [HREF('uk-economy', 'boe'), 'Bank of England forecasts'], chartTitle: 'Bank Rate and CPI inflation, %', chart: { freq: 'd', yFmt: P1, x0: now[0] - 10 * Y, series: [line('Bank Rate', br, C.accent), line('CPI inflation', s('CPIY'))] } }; },
    gilts: () => { const g10 = s('SPOT10'), g2 = s('SPOT2'), a = last(g10), b = last(g2), a0 = at(g10, a[0] - Y), d = (a[1] - a0[1]) * 100, sp = (a[1] - b[1]) * 100;
      return { kicker: 'Gilts', title: Math.abs(d) < 10 ? 'Government borrowing costs are where they were a year ago' : d > 0 ? 'The government pays more to borrow' : 'The government pays less to borrow', body: [`The 10-year gilt yields ${P2(a[1])}, ${Math.abs(d).toFixed(0)} basis points ${d >= 0 ? 'more' : 'less'} than a year ago. The 2-year yields ${P2(b[1])}, so the curve ${sp >= 0 ? 'slopes up' : 'is inverted'} by ${Math.abs(sp).toFixed(0)} basis points.`], link: [HREF('uk-rates', 'yields'), 'Yields and the curve'], chartTitle: 'Gilt yields, %', chart: { freq: 'd', yFmt: P1, tipFmt: P2, series: [line('10-year', g10, C.accent), line('2-year', g2)] } }; },
  };
}

export const uk_home = { async render(root) {
  let D; D = await files(['', 'regions', 'public', 'trade']);
  const u = D[''], R = D.regions, p = D.public;
  if (!u) { root.append(viewHead('Economy overview'), failed('UK data', new Error('not downloaded yet'))); return; }
  const s = (id, k = 1) => S(u, id, k), gy = last(s('GDPY')), un = last(s('UNRATE')), Y = 365 * DAY, rc = rateChapters(u);
  page(root, { title: 'Economy overview', seed: 131, intro: 'Growth, jobs, prices, services, health, homes, regions, the public finances and trade: one line of the story from each UK page.', scene: 'skyline', kicker: 'UK · Economy overview', head: ['The UK economy, ', 'from end to end'], sub: `Real GDP ${gy[1] >= 0 ? 'grew' : 'fell'} ${P1(Math.abs(gy[1]))} on a year and unemployment is ${P1(un[1])}. Scroll for the story, written from the latest data.` });
  renderScroll(root, write([
    () => { const q = last(s('GDPQ')); return { kicker: 'Growth', title: q[1] >= 0.4 ? 'The economy is growing at a fair pace' : q[1] > 0.1 ? 'The economy is growing slowly' : q[1] >= -0.05 ? 'The economy is standing still' : 'The economy is shrinking', body: [`Real GDP ${q[1] >= 0 ? 'rose' : 'fell'} ${P1(Math.abs(q[1]))} in ${fmt.quarter(q[0])} on the quarter before, and is ${P1(Math.abs(gy[1]))} ${gy[1] >= 0 ? 'higher' : 'lower'} than a year earlier.`], link: [HREF('uk-economy', 'growth'), 'Growth'], chartTitle: 'Real GDP, % change on a year', chart: { freq: 'q', yFmt: P1, x0: gy[0] - 12 * Y, series: [line('Real GDP', s('GDPY'), C.s1, { type: 'bar' })] } }; },
    () => { const sh = (k) => sector(u, k, Object.keys(u.gva.weight.TOTAL).sort().pop()), ex = combine(s('SVSX'), [s('GDSX')], (a, b) => (a / (a + b)) * 100), e = last(ex), b = last(s('SVSBAL', 1e-3)), g = last(s('GDSBAL', 1e-3)); return { kicker: 'What the UK sells', title: 'Services pay for much of what the UK buys', body: [`Services make up ${P1(sh('GHIJKLMNOPQRST'))} of the economy and ${P1(e[1])} of exports. Finance and insurance alone is ${P1(sh('K'))} of output.`, `In ${fmt.quarter(b[0])} the UK sold ${gbn(b[1])} more services than it bought, against a shortfall of ${gbn(-g[1])} in goods.`], link: [HREF('uk-economy', 'services'), 'Services and finance'], chartTitle: 'Exports a quarter, £ billions', chart: { freq: 'q', yFmt: (v) => gbn(v), series: [line('Services', s('SVSX', 1e-3), C.accent), line('Goods', s('GDSX', 1e-3))] } }; },
    () => { const a = at(s('UNRATE'), un[0] - Y), v = last(s('VACS')), d = un[1] - a[1]; return { kicker: 'Jobs', title: d > 0.15 ? 'Work is harder to find than a year ago' : d < -0.15 ? 'Unemployment is falling' : 'Unemployment is little changed', body: [`Unemployment is ${P1(un[1])}, against ${P1(a[1])} a year ago. Employers have ${fmt.num(v[1])},000 vacancies.`, `Regular pay is growing ${P1(last(s('PAYREG'))[1])} a year.`], link: [HREF('uk-economy', 'labour'), 'Labour'], chartTitle: 'Unemployment rate, %', chart: { freq: 'm', yFmt: P1, series: [line('Unemployment', s('UNRATE'))] } }; },
    () => { const L = s('SICKLONG', 1e-3), a = last(L), b = at(L, Date.UTC(2020, 0, 1)), st = last(s('STUDENT', 1e-3)); return { kicker: 'Health and work', title: `${a[1].toFixed(1)} million people are not working because of a long-term health condition`, body: [`${a[1].toFixed(2)} million people aged 16 to 64 are neither working nor looking for work because of a long-term health condition, against ${b[1].toFixed(2)} million at the start of 2020. ${a[1] > st[1] ? 'That is more than the number who are out of the workforce to study.' : ''}`], link: [HREF('uk-economy', 'health'), 'Health and work'], chartTitle: 'Out of the workforce by reason, millions', chart: { freq: 'm', yFmt: (v) => `${v.toFixed(1)}M`, series: [line('Long-term health condition', L, C.accent), line('Student', s('STUDENT', 1e-3))] } }; },
    () => { const c = last(s('CPIY')), sv = last(s('SERVY')), en = last(s('ENERGYY')); return { kicker: 'Prices', title: c[1] > 2.5 ? 'Inflation is above target' : c[1] < 1.5 ? 'Inflation is below target' : 'Inflation is close to target', body: [`Consumer prices rose ${P1(c[1])} in the year to ${fmt.month(c[0])}. Services prices rose ${P1(sv[1])} and household energy ${en[1] >= 0 ? 'rose' : 'fell'} ${P1(Math.abs(en[1]))}.`], link: [HREF('uk-economy', 'inflation'), 'Inflation'], chartTitle: 'Consumer prices, % change on a year', chart: { freq: 'm', yFmt: P1, series: [line('CPI', s('CPIY'), C.accent), line('Core CPI', s('COREY'))] } }; },
    rc.boe,
    () => { const m = last(s('MORT2')), hp = pts(u.hpi.price.UK), a = last(hp), g = last(pts(u.hpi.change.UK)); return { kicker: 'Homes', title: `The average home costs ${gbp(Math.round(a[1] / 1000) * 1000)}`, body: [`Prices ${g[1] >= 0 ? 'rose' : 'fell'} ${P1(Math.abs(g[1]))} in the year to ${fmt.month(a[0])}. A two-year fixed mortgage costs ${P2(m[1])}, and lenders approved ${fmt.num(last(s('APPROVALS'))[1])} loans to buy a home in the latest month.`], link: [HREF('uk-economy', 'housing'), 'Housing'], chartTitle: 'Two-year fixed mortgage rate, %', chart: { freq: 'm', yFmt: P1, tipFmt: P2, series: [line('Two-year fix', s('MORT2'), C.accent)] } }; },
    () => { const P = R.people, mg = last(pts(u.migration.net, 1e-3)), pk = pts(u.migration.net, 1e-3).reduce((a, b) => (b[1] > a[1] ? b : a)); return { kicker: 'People', title: mg[1] < pk[1] / 2 ? 'Migration has fallen a long way from its peak' : 'Migration drives population growth', body: [`The UK has ${(P.UK.pop / 1e6).toFixed(1)} million people. Net migration was ${fmt.num(mg[1])},000 in the year to ${fmt.month(mg[0])}, against a peak of ${fmt.num(pk[1])},000 in the year to ${fmt.month(pk[0])}.`], link: [HREF('uk-demographics', 'population'), 'Population'], chartTitle: 'Net migration, 12 months to each quarter, thousands', chart: { freq: 'q', yFmt: (v) => `${v.toFixed(0)}K`, series: [line('Net migration', pts(u.migration.net, 1e-3), C.accent)] } }; },
    () => { const G = R.money.gdp, y = Object.keys(G.LON).sort().pop(), t = CODES.reduce((a, c) => a + G[c][y], 0), r = CODES.map((c) => ({ label: R.names[c], v: (G[c][y] / t) * 100 })).sort((a, b) => b.v - a.v); return { kicker: 'Nations and regions', title: `${r[0].label} makes ${P1(r[0].v)} of UK output`, body: [`${r[0].label} and ${r[1].label === 'South East' ? 'the South East' : r[1].label} together make ${P1(r[0].v + r[1].v)} of UK GDP. Figures are for ${y}.`], link: [HREF('uk-regions', 'gdp'), 'Share of UK GDP'], chartTitle: 'Share of UK GDP, %', rows: r, rowFmt: P1 }; },
    () => { const b = s('PSNB', -1e-3), b12 = last(rolling(b, 12)), dp = last(s('DEBTPCT')), y = Object.keys(p.actual.interest).sort().pop(); return { kicker: 'The public finances', title: `The government owes about ${dp[1].toFixed(0)}% of a year's output`, body: [`It borrowed ${gbn(b12[1])} in the 12 months to ${fmt.month(b12[0])}. Central government paid ${gbn(p.actual.interest[y])} in debt interest in ${y}.`], link: [HREF('uk-fiscal', 'budget'), 'Budget'], chartTitle: 'Public sector net debt, % of GDP', chart: { freq: 'm', yFmt: pct(0), tipFmt: P1, x0: Date.UTC(2000, 0, 1), series: [line('Net debt', s('DEBTPCT'), C.accent)] } }; },
    () => { const c = last(s('CAPCT')); return { kicker: 'Trade and income from abroad', title: c[1] < 0 ? 'The UK spends more abroad than it earns' : 'The UK earns more abroad than it spends', body: [`The current account was in ${c[1] < 0 ? 'deficit' : 'surplus'} by ${P1(Math.abs(c[1]))} of GDP in ${fmt.quarter(c[0])}.`, D.trade ? `${D.trade.names[D.trade.top[0]].replace(' incl. Puerto Rico', '').replace(/^United/, 'The United')} is the largest single partner for goods.` : ''], link: [HREF('uk-external', 'bop'), 'Balance of payments'], chartTitle: 'Current account, % of GDP', chart: { freq: 'q', yFmt: P1, series: [line('Current account', s('CAPCT'), C.s1, { type: 'bar' })] } }; },
  ]));
  root.append(...pageCards([[HREF('uk-economy'), 'Economy', 'Growth, industries, services, jobs, health, prices, energy, forecasts, homes, cars, consumers and business'], [HREF('uk-demographics'), 'Demographics', 'Population, age, income, education and jobs by nation and region'], [HREF('uk-regions'), 'Nations and regions', 'Taxes, spending and output in each'], [HREF('uk-fiscal'), 'Public finances and debt', 'Borrowing, the tax and spending mix, forecasts against outcomes, and debt'], [HREF('uk-external'), 'Balance of payments and trade', 'The current account and goods trade by partner and product']]));
} };

function giltFan(cv) {
  const ix = cv.tenors.map((t, i) => [t, i]).filter(([t]) => t >= 1), by = new Map(); // the last full curve of each month
  cv.dates.forEach((d, i) => { const v = ix.map(([, k]) => cv.nominal[i][k]); if (v.every((x) => x != null)) by.set(d.slice(0, 7), v); });
  return [ix.map(([t]) => `${t}Y`), [...by.values()].slice(-121)];
}

export const uk_markets = { async render(root) {
  let u, cv; try { [u, cv] = await Promise.all([uk(), load('uk_curve.json').catch(() => null)]); } catch (e) { root.append(viewHead('Market overview'), failed('UK markets', e)); return; }
  const s = (id, k = 1) => S(u, id, k), Y = 365 * DAY, f = s('FTSE100'), fl = last(f), g10 = last(s('SPOT10')), rc = rateChapters(u);
  page(root, { title: 'Market overview', seed: 77, intro: 'UK stocks, gilts, the Bank of England, lending, money and the pound: what each market is saying, and why it matters.', scene: 'curveroad', kicker: 'UK · Market overview', head: ['What UK markets ', 'are saying'], sub: `The 10-year gilt yields ${P2(g10[1])} and the FTSE 100 closed at ${fmt.num(fl[1])}. Scroll for the story. Behind this text: every month of gilt yield curves for ten years, the latest in orange.`, fan: cv ? giltFan(cv) : null });
  const cell = (id, n, ff, yld) => { const p = s(id), b = last(p), a = p[p.length - 2], d = yld ? (b[1] - a[1]) * 100 : (b[1] / a[1] - 1) * 100; return readingCell({ label: n, value: ff(b[1]), delta: d, deltaText: `${yld ? sg(d, 1, ' bp') : sg(d, 2)} on the day before`, when: fmt.date(b[0]) }); };
  root.append(h('div', { class: 'panels readings ticker' }, cell('FTSE100', 'FTSE 100', (v) => fmt.num(v)), cell('FTSE250', 'FTSE 250', (v) => fmt.num(v)), cell('SPOT10', '10-year gilt', P2, true), cell('SPOT2', '2-year gilt', P2, true), cell('GBPUSD', 'Dollars per pound', (v) => v.toFixed(4)), cell('GBPEUR', 'Euros per pound', (v) => v.toFixed(4))), note('Gilt yields are the Bank of England\'s zero-coupon yields. The 10-year is close to the benchmark yield quoted in the news; the 2-year has run about 0.1 to 0.2 of a point below it since early 2025.'));
  const reb = (p, t0) => { const b = at(p, t0) || p[0]; return p.filter((x) => x[0] >= b[0]).map(([t, v]) => [t, (v / b[1]) * 100]); };
  renderScroll(root, write([
    () => { const m = s('FTSE250'), t0 = fl[0] - 5 * Y, a = at(f, fl[0] - Y), b = last(m), b0 = at(m, b[0] - Y), da = (fl[1] / a[1] - 1) * 100, dm = (b[1] / b0[1] - 1) * 100; return { kicker: 'Stocks', title: da - dm > 3 ? 'Big global companies lead, home-grown ones lag' : dm - da > 3 ? 'Home-grown companies are leading' : 'Large and mid-sized companies are moving together', body: [`The FTSE 100 is ${upDown(da) === 'about the same' ? 'about where it was' : `${upDown(da)} ${P1(Math.abs(da))}`} on a year; the FTSE 250 is ${upDown(dm) === 'about the same' ? 'about where it was' : `${upDown(dm)} ${P1(Math.abs(dm))}`}.`, 'FTSE 100 companies earn most of their money abroad. The FTSE 250 says more about the UK itself.'], link: ['#markets?s=world', 'World indexes'], chartTitle: 'Five years ago = 100', chart: { freq: 'd', yFmt: (v) => v.toFixed(0), x0: t0, series: [line('FTSE 100', reb(f, t0), C.accent), line('FTSE 250', reb(m, t0))] } }; },
    rc.gilts, rc.boe,
    () => { const m = last(s('MORT2')), b = last(s('BIZLOAN')), br = last(s('BANKRATE')), c = last(s('CARDAPR')); return { kicker: 'Lending', title: 'What it costs to borrow', body: [`A two-year fixed mortgage costs ${P2(m[1])}, against Bank Rate of ${P2(br[1])}. Companies pay ${P2(b[1])} on new fixed-rate loans and the average credit card charges ${P1(c[1])}.`], link: [HREF('uk-rates', 'history'), 'Policy, spreads and credit'], chartTitle: 'Rates on new loans, %', chart: { freq: 'm', yFmt: P1, tipFmt: P2, series: [line('Two-year mortgage', s('MORT2'), C.accent), line('Business loan', s('BIZLOAN')), line('Bank Rate', s('BANKRATE'), C.ref)] } }; },
    () => { const r = s('RESERVES', 1e-3), a = last(r), pk = r.reduce((x, y) => (y[1] > x[1] ? y : x)); return { kicker: 'Money', title: a[1] < pk[1] * 0.95 ? 'The Bank of England is draining money' : 'Banks hold close to record reserves', body: [`Banks hold ${gbn(a[1])} of reserves at the Bank of England, against a peak of ${gbn(pk[1])} in ${fmt.month(pk[0])}. It still owns ${gbn(last(s('APFGILTS', 1e-3))[1])} of gilts bought to support the economy.`], link: [HREF('uk-liquidity'), 'Liquidity'], chartTitle: 'Bank reserves, £ billions', chart: { freq: 'd', yFmt: (v) => gbn(v), series: [line('Reserves', r, C.accent)] } }; },
    () => { const p = s('GBPUSD'), a = last(p), b = at(p, a[0] - Y), d = (a[1] / b[1] - 1) * 100, e = last(s('GBPEUR')), e0 = at(s('GBPEUR'), e[0] - Y), de = (e[1] / e0[1] - 1) * 100; return { kicker: 'The pound', title: Math.abs(d) < 2 ? 'The pound is steady against the dollar' : d > 0 ? 'The pound has gained on the dollar' : 'The pound has lost ground to the dollar', body: [`A pound buys $${a[1].toFixed(2)}, ${P1(Math.abs(d))} ${d >= 0 ? 'more' : 'less'} than a year ago, and €${e[1].toFixed(2)}, ${P1(Math.abs(de))} ${de >= 0 ? 'more' : 'less'}.`], link: ['#markets?s=forex', 'Forex'], chartTitle: 'Dollars per pound', chart: { freq: 'd', yFmt: (v) => `$${v.toFixed(2)}`, series: [line('GBP/USD', p, C.accent)] } }; },
    () => { const g = rolling(s('GASWHOLE'), 7, 'mean'), a = last(g), b = at(g, a[0] - Y), d = (a[1] / b[1] - 1) * 100; return { kicker: 'Energy', title: d > 10 ? 'Wholesale gas costs more than a year ago' : d < -10 ? 'Wholesale gas is cheaper than a year ago' : 'Wholesale gas costs about what it did a year ago', body: [`Gas averaged ${a[1].toFixed(1)}p per kWh in the latest week, ${d >= 0 ? 'up' : 'down'} ${pct(0)(Math.abs(d))} on a year. It sets much of what UK homes pay for heat and power.`], link: [HREF('uk-economy', 'energy'), 'Energy bills'], chartTitle: 'Wholesale gas, pence per kWh, seven-day average', chart: { freq: 'd', yFmt: (v) => `${v.toFixed(0)}p`, tipFmt: (v) => `${v.toFixed(1)}p`, series: [line('Gas', g, C.accent)] } }; },
  ]));
  root.append(...pageCards([[HREF('uk-rates'), 'Rates and credit', 'The gilt curve on any day, Bank Rate, spreads, mortgages and business loans'], [HREF('uk-liquidity'), 'Liquidity', 'Bank reserves, gilt holdings, money supply and sterling']]));
} };
