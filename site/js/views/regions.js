// Map, ranking and history of any measure for the parts of a country: shared by the country pages.
import { h, el, timeChart, legend, tap } from '../charts.js';
import { last } from '../data.js';
import { panel, panels, seg, control, select, table } from '../ui.js';
import { controls, C } from './common.js';
import { scale } from './demographics.js';

const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
export const sg = (v, d = 1, u = '%') => { const r = Number(v.toFixed(d)); return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${u}`; };

// place: { grid: code -> [column, row] on the tile map, short: code -> short name, tile: code -> text on its tile, all: code of the
// whole country, whole: its name, first: the place shown first, unit / units: what a place is called, cls: the map's class,
// least: how many places must have a figure for a year to be offered, scroll: a long ranking scrolls beside the map, plain: changes in
// one colour, where up and down are neither good nor bad }
// a measure: { label, short, f, src, about, hist(code) -> [[time, value]], per(time) -> its name, freq, cuts, noUK, change: 'pct' for a % change }
// Years are picked from the history, so every measure can be compared with an earlier year, as on the US pages.
export const yOf = (t) => String(new Date(t).getUTCFullYear());
// a map of real outlines: { box, paths: code -> SVG path, at: code -> label position, dots: codes drawn as a circle because they are too
// small to see (or not in the outlines), tags: codes with room for a label, note }
function outlineMap(G, codes, cell, onPick) {
  const svg = el('svg', { viewBox: G.box, class: 'geo-map', role: 'group', 'aria-label': 'Map: select one' });
  const shape = (c, node) => {
    const x = cell(c);
    node.setAttribute('class', `geo-shape${x.v == null ? ' na' : ''}`); node.dataset.c = c;
    if (x.fill) node.style.fill = x.fill;
    for (const [k, v] of Object.entries({ role: 'button', tabindex: '0', 'aria-pressed': String(x.on), 'aria-label': `${x.name}: ${x.txt}` })) node.setAttribute(k, v);
    el('title', {}, node).textContent = `${x.name}: ${x.txt}`;
    node.addEventListener('click', () => onPick(c));
    node.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(c); } });
  };
  for (const c of codes) if (G.paths[c]) shape(c, el('path', { d: G.paths[c] }, svg));
  for (const c of G.dots) shape(c, el('circle', { cx: G.at[c][0], cy: G.at[c][1], r: 6.5 }, svg));
  const on = svg.querySelector('[aria-pressed="true"]'); // drawn last, so its edge is not covered by a neighbour
  if (on) { if (on.tagName === 'path') svg.insertBefore(on, svg.querySelector('circle')); else svg.append(on); }
  for (const c of G.tags) {
    const x = cell(c), g = el('text', { x: G.at[c][0], y: G.at[c][1], class: `geo-tag${x.dark ? ' dark-text' : ''}`, 'text-anchor': 'middle' }, svg);
    el('tspan', { x: G.at[c][0] }, g).textContent = x.tag;
    if (G.roomy.includes(c)) el('tspan', { x: G.at[c][0], dy: 11, class: 'val' }, g).textContent = x.txt;
  }
  return svg;
}

export const explorerFor = ({ grid: GRID, short: SHORT, all, whole, first, unit, units, tile = SHORT, cls, least = 10, geo = null, scroll = false, plain = false }) => function regionExplorer(root, R, metrics, params, setParam, { extra, keep = {} } = {}) {
  const CODES = Object.keys(GRID);
  const keys = Object.keys(metrics);
  if (tap.on) { // every measure for every place
    for (const M of Object.values(metrics)) tap.on('places', { chart: M.label, f: M.f, freq: M.freq || 'y', hist: M.hist, codes: [...(M.noUK ? [] : [[all, whole]]), ...CODES.map((c) => [c, R.names[c]])] });
    return;
  }
  let m = metrics[params.get('m')] ? params.get('m') : keys[0];
  let sel = keep.sel || (CODES.includes(params.get('rg')) ? params.get('rg') : first);
  let show = (keep.show || params.get('show')) === 'chg' ? 'chg' : 'lvl';
  let D, ts, t, b;
  const load1 = (first) => {
    const H = Object.fromEntries([all, ...CODES].map((c) => [c, metrics[m].hist(c) || []]));
    const long = Object.values(H).reduce((a, x) => (x.length > a.length ? x : a), []), mon = new Date(last(long)[0]).getUTCMonth();
    D = Object.fromEntries(Object.entries(H).map(([c, x]) => [c, new Map(x)]));
    ts = long.map(([x]) => x).filter((x) => new Date(x).getUTCMonth() === mon && CODES.filter((c) => D[c].get(x) != null).length >= (metrics[m].least ?? least)); // one reading a year, the same month each time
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
    const one = ts.length < 2; // a single reading: nothing to compare it with, and no table of years to show
    for (const n of [yearBox, baseBox, showBox, heatP]) n.hidden = one;
    baseBox.replaceChildren(control('Compare with', select(o, yOf(b), (v) => { b = at1(v); keep.b = v; setParam('b', v); draw(); }, 'Compare with')));
  };
  const showBox = control('Map shows', seg([['lvl', 'Level'], ['chg', 'Change']], show, (v) => { show = v; keep.show = v; setParam('show', v === 'lvl' ? null : v); draw(); }, 'Map shows'));
  root.append(controls(keys.length > 1 ? control('Measure', pick) : null, yearBox, baseBox, showBox),
    about, readBox, panels(2, mapP, rankP.node, histP.node), panels(1, heatP), more);
  const legendRow = (sc) => h('div', { class: 'scale', style: 'margin-top:var(--space-sm);flex-wrap:wrap' }, sc.legend.map(([c, l]) => h('span', { style: 'display:inline-flex;align-items:center;gap:4px' }, h('i', { style: `background:${c}` }), l)));
  const draw = () => {
    const M = metrics[m], val = (c, x) => D[c].get(x) ?? null, pctUnit = M.f(1).includes('%');
    const chg = (c) => { const v = val(c, t), w = val(c, b); return v == null || w == null || (M.change === 'pct' && !w) ? null : M.change === 'pct' ? (v / w - 1) * 100 : v - w; };
    if (ts.length < 2) show = 'lvl';
    const cf = M.cf || (M.change === 'pct' ? (v) => sg(v) : (v) => sg(v, M.cd ?? 1, pctUnit ? ' pts' : ''));
    const rows = CODES.map((c) => ({ c, v: val(c, t), b: val(c, b), ch: chg(c) })).filter((r) => r.v != null).sort((x, y) => y.v - x.v);
    const small = window.innerWidth < 600; // on a phone: short names and no rank number, so the change fits
    const byCh = rows.filter((r) => r.ch != null).sort((x, y) => y.ch - x.ch), now = name(t), was = name(b), same = t === b;
    about.textContent = `${M.about} Source: ${M.src}.`;
    const cell = (label, value, when) => h('div', { class: 'reading-cell' }, h('span', { class: 'label' }, label), h('span', { class: 'reading' }, value), h('span', { class: 'when' }, when));
    const lead = M.noUK || val(all, t) == null ? sel : all, lc = chg(lead);
    readBox.replaceChildren(
      cell(`${R.names[lead]}, ${now}`, val(lead, t) == null ? 'n/a' : M.f(val(lead, t)), ts.length < 2 ? 'the only month so far' : same ? 'pick an earlier year to compare' : lc == null ? `no figure for ${was}` : `${M.f(val(lead, b))} in ${was}: ${cf(lc)}`),
      cell(`Highest, ${now}`, M.f(rows[0].v), R.names[rows[0].c]), cell(`Lowest, ${now}`, M.f(rows[rows.length - 1].v), R.names[rows[rows.length - 1].c]),
      ...(byCh.length && !same ? [cell(`${byCh[0].ch < 0 ? 'Smallest fall' : 'Biggest rise'} since ${was}`, cf(byCh[0].ch), `${R.names[byCh[0].c]}: ${M.f(byCh[0].b)} to ${M.f(byCh[0].v)}`)] : []));
    const lvl = scale(CODES.flatMap((c) => ts.map((x) => val(c, x))), M.cuts, M.f), cv = byCh.map((r) => r.ch), up = cv.filter((v) => v > 0).length, dn = cv.filter((v) => v < 0).length;
    const q = (p) => { const x = cv.map(Math.abs).sort((i, j) => i - j); return x[Math.min(x.length - 1, Math.floor(p * x.length))] || 1e-9; };
    const sc = show === 'chg' ? scale(cv, Math.min(up, dn) >= 2 ? [-q(0.7), -q(0.25), q(0.25), q(0.7)] : null, cf) : scale(rows.map((r) => r.v), M.cuts, M.f); // the map compares places within the year; the table below colours all years together
    mapP.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, show === 'chg' ? `${M.short}: change, ${was} to ${now}` : `${M.label}, ${now}`), h('span', { class: 'src' }, `select one`)),
      R.map ? h('div', { class: `geo-box ${cls}-box` }, outlineMap({ ...R.map, ...geo, at: { ...R.map.at, ...geo.at } }, CODES, (c) => {
        const v = show === 'chg' ? chg(c) : val(c, t);
        return { v, on: c === sel, name: R.names[c], tag: tile[c], txt: v == null ? 'no figure' : show === 'chg' ? cf(v) : M.f(v), fill: v == null ? null : sc.fill(v), dark: v != null && sc.strong(v) };
      }, choose), h('p', { class: 'geo-note' }, ...geo.note)) : h('div', { class: `tilemap ${cls}` }, CODES.map((c) => {
        const v = show === 'chg' ? chg(c) : val(c, t), txt = v == null ? 'n/a' : show === 'chg' ? cf(v) : M.f(v);
        const el = h('button', { type: 'button', class: `tile${v == null ? ' na' : sc.strong(v) ? ' dark-text' : ''}`, 'aria-pressed': String(c === sel), 'aria-label': `${R.names[c]}: ${v == null ? 'no figure' : txt}`,
          style: `grid-column:${GRID[c][0] + 1};grid-row:${GRID[c][1] + 1};${v == null ? '' : `background:${sc.fill(v)}`}` }, tile[c], h('small', {}, txt));
        el.addEventListener('click', () => choose(c));
        return el;
      })), legendRow(sc));
    rankP.head.querySelector('h3').textContent = `From highest to lowest in ${now}`;
    rankP.head.querySelector('.src').textContent = `${same ? '' : `change since ${was}`}${scroll ? `${same ? '' : '; '}scroll for all ${rows.length}` : ''}`;
    rankP.body.replaceChildren(h('div', { class: `table-wrap${scroll ? ' rank-scroll' : ''}`, ...(scroll ? { tabindex: '0', role: 'group', 'aria-label': 'Ranking, scrolls' } : {}) }, table([{ label: '#', num: true, get: (r) => String(rows.indexOf(r) + 1) }, { label: unit, get: (r) => (small ? SHORT : R.names)[r.c] },
      { label: was, num: true, get: (r) => (r.b == null ? 'n/a' : M.f(r.b)) }, { label: now, num: true, get: (r) => M.f(r.v) },
      { label: 'Change', num: true, get: (r) => (r.ch == null ? 'n/a' : cf(r.ch)), tone: (r) => (plain || r.ch == null || !r.ch ? '' : (r.ch > 0) !== !!M.bad ? 'up' : 'down') }].filter((_, i) => (!same || (i !== 2 && i !== 4)) && !(small && (i === 0 || i === 2))), rows, { onRow: (r) => choose(r.c), selected: rows.findIndex((r) => r.c === sel) })));
    const hs = M.hist(sel) || [], hu = M.noUK ? [] : M.hist(all) || [];
    histP.node.hidden = hs.length < 2;
    if (hs.length > 1) {
      histP.head.querySelector('h3').textContent = `${R.names[sel]}: ${M.label.charAt(0).toLowerCase()}${M.label.slice(1)}`.replace(/: gDP/, ': GDP');
      histP.head.querySelector('.src')?.remove();
      histP.head.append(h('span', { class: 'src' }, M.src));
      const series = [line(R.names[sel], hs, C.accent, { dots: hs.length < 6 }), ...(hu.length > 1 ? [line(whole, hu, C.ref, { dots: hu.length < 6 })] : [])];
      const lg = legend(series); if (histP.head.nextSibling?.classList?.contains('legend')) histP.head.nextSibling.replaceWith(lg); else histP.head.after(lg);
      timeChart(histP.body, { series, yFmt: M.f, freq: M.freq || 'y', zero: !!M.cuts, label: M.label });
    }
    // every place, every year
    const xs = ts.length > 14 ? ts.filter((x, i) => (ts.length - 1 - i) % 2 === 0 || x === b || x === t) : ts;
    const row = (c) => h('tr', { class: c === all ? 'us' : '' }, h('th', { scope: 'row' }, R.names[c]), xs.map((x) => {
      const v = val(c, x), td = h('td', { class: v == null ? 'na' : lvl.strong(v) ? 'dark-text' : '', style: v == null ? null : `background:${lvl.fill(v)}`, 'aria-selected': String(c === sel && x === t), tabindex: '0', title: `${R.names[c]}, ${name(x)}` }, v == null ? 'n/a' : M.f(v));
      const go = () => { if (c !== all) { sel = c; keep.sel = c; setParam('rg', c); } t = x; keep.y = yOf(x); setParam('y', yOf(x)); selects(); draw(); };
      td.addEventListener('click', go);
      td.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      return td;
    }));
    heatP.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `${M.label}: every ${units}, every year`), h('span', { class: 'src' }, `${xs.length < ts.length ? 'every other year; ' : ''}select a cell`)),
      h('div', { class: 'table-wrap' }, h('table', { class: `heat${scroll ? ' keep' : ''}` }, h('thead', {}, h('tr', {}, h('th', {}, unit), xs.map((x) => h('th', { class: 'year', scope: 'col' }, name(x))))),
        h('tbody', {}, !M.noUK && ts.some((x) => val(all, x) != null) ? row(all) : null, rows.map((r) => row(r.c)), CODES.filter((c) => !rows.some((r) => r.c === c)).map((c) => row(c))))));
    if (scroll) requestAnimationFrame(() => { const w = heatP.querySelector('.table-wrap'); w.scrollLeft = w.scrollWidth; }); // the newest years first
    more.replaceChildren(...(extra ? [extra(sel, { y: yOf(t), b: yOf(b), now, was, same })].flat().filter(Boolean) : []));
  };
  const choose = (c) => { sel = c; keep.sel = c; setParam('rg', c); draw(); };
  load1(true); selects(); draw();
};
