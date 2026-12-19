// The Fed's Summary of Economic Projections: dot plots for every meeting since 2022, compared
// with an earlier meeting and with what actually happened.
import { h, el, timeChart, legend } from '../charts.js';
import { load, S, T, yoy, fmt } from '../data.js';
import { section, panel, panels, seg, control, select, table, note, failed } from '../ui.js';
import { C } from './common.js';

const VARS = [
  ['ffr', 'Fed funds rate'], ['gdp', 'Real GDP growth'], ['unemp', 'Unemployment'], ['pce', 'PCE inflation'], ['core', 'Core PCE inflation'],
];
const DESC = {
  ffr: 'Each dot is one participant\'s view of the right policy rate at the end of each year.',
  gdp: 'Each dot is one participant\'s forecast of real GDP growth, fourth quarter over fourth quarter.',
  unemp: 'Each dot is one participant\'s forecast of the unemployment rate in the fourth quarter.',
  pce: 'Each dot is one participant\'s forecast of PCE inflation, fourth quarter over fourth quarter.',
  core: 'Each dot is one participant\'s forecast of core PCE inflation, fourth quarter over fourth quarter.',
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const label = (d) => `${MON[+d.slice(4, 6) - 1]} ${d.slice(0, 4)}`;

// participants per level for one meeting and variable: {year: [[level, count]]}
function dotsOf(m, v) {
  const out = {};
  if (v === 'ffr') {
    if (!m.dots) return null;
    for (const [lvl, yi, n] of m.dots.points) (out[m.dots.years[yi]] ||= []).push([lvl, n]);
    return out;
  }
  const hst = m.hist[v];
  if (!hst) return null;
  hst.years.forEach((y, i) => {
    for (const b of hst.bins) if (b[2 + i]) (out[y] ||= []).push([+((b[0] + b[1]) / 2).toFixed(2), b[2 + i]]);
  });
  return out;
}

function medianOf(m, v, y) {
  const t = m.table[v];
  if (!t) return null;
  const i = t.years.indexOf(y);
  return i < 0 ? null : t.median[i];
}

// the dot plot itself, drawn as SVG: one column per year, the chosen meeting filled, the comparison hollow
function dotPlot(container, cur, cmp, v) {
  const a = dotsOf(cur, v), b = cmp ? dotsOf(cmp, v) : null;
  container.replaceChildren();
  if (!a) { container.append(h('p', { class: 'note' }, 'This meeting has no distribution for this measure.')); return; }
  const years = [...new Set([...(b ? Object.keys(b) : []), ...Object.keys(a)])].sort((x, y) => (x === 'LR') - (y === 'LR') || x.localeCompare(y));
  const all = [a, b].filter(Boolean).flatMap((d) => Object.values(d).flat().map(([l]) => l));
  let lo = Math.min(...all), hi = Math.max(...all);
  const pad = Math.max(0.25, (hi - lo) * 0.08); lo -= pad; hi += pad;
  const step = v === 'ffr' ? 0.125 : 0.1;
  const draw = () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 640, H = container.clientHeight || 380;
    const m = { l: 48, r: 12, t: 12, b: 30 };
    const cw = (W - m.l - m.r) / years.length;
    const Y = (x) => m.t + (1 - (x - lo) / (hi - lo)) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'dotplot' });
    // y grid
    const span = hi - lo, tick = span > 4 ? 1 : span > 2 ? 0.5 : 0.25;
    for (let t = Math.ceil(lo / tick) * tick; t <= hi; t += tick) {
      el('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, svg);
      el('text', { class: 'tick', x: m.l - 6, y: Y(t) + 4, 'text-anchor': 'end' }, svg).textContent = `${t.toFixed(tick < 0.5 ? 2 : 1)}%`;
    }
    // dots shrink so the widest row stays inside its column on narrow screens
    const maxN = Math.max(1, ...[a, b].filter(Boolean).flatMap((d) => Object.values(d).flat().map(([, n]) => n)));
    const fitR = ((b ? cw / 2 : cw) * 0.94) / (2.3 * maxN);
    const r = Math.max(1.2, Math.min(4.2, fitR, Math.max(2.4, ((H - m.t - m.b) / ((hi - lo) / step)) / 2.4)));
    years.forEach((y, i) => {
      const x0 = m.l + i * cw;
      if (i) el('line', { class: 'col-rule', x1: x0, x2: x0, y1: m.t, y2: H - m.b }, svg);
      el('text', { class: 'tick', x: x0 + cw / 2, y: H - 10, 'text-anchor': 'middle' }, svg).textContent = y === 'LR' ? 'Longer run' : y;
      const half = b ? cw / 2 : cw;
      const groups = [[b, x0, 'cmp'], [a, b ? x0 + half : x0, 'cur']];
      for (const [d, gx, cls] of groups) {
        if (!d || !d[y]) continue;
        const cx = gx + half / 2;
        for (const [lvl, n] of d[y]) {
          const g = el('g', { class: `dots ${cls}` }, svg);
          el('title', {}, g).textContent = `${y === 'LR' ? 'Longer run' : y}: ${n} participant${n > 1 ? 's' : ''} at ${lvl.toFixed(v === 'ffr' ? 3 : 1)}%${cls === 'cmp' ? ' (earlier meeting)' : ''}`;
          for (let k = 0; k < n; k++) el('circle', { cx: cx + (k - (n - 1) / 2) * r * 2.3, cy: Y(lvl), r }, g);
        }
        const med = medianOf(cls === 'cur' ? cur : cmp, v, y);
        if (med != null) el('line', { class: `median ${cls}`, x1: cx - half * 0.42, x2: cx + half * 0.42, y1: Y(med), y2: Y(med) }, svg);
      }
    });
    container.prepend(svg);
  };
  draw();
  container._draw = draw;
  if (!container._ro) {
    let w = container.clientWidth;
    container._ro = new ResizeObserver(() => { if (container.clientWidth !== w) { w = container.clientWidth; container._draw(); } });
    container._ro.observe(container);
  }
}

// what happened: the measure as it is defined in the SEP, ending each year
function actual(macro, v) {
  if (v === 'ffr') {
    const u = S(macro, 'DFEDTARU'), l = S(macro, 'DFEDTARL');
    const lm = new Map(l.map(([t, x]) => [t, x]));
    return u.filter(([t]) => lm.has(t)).map(([t, x]) => [t, (x + lm.get(t)) / 2]);
  }
  if (v === 'unemp') return S(macro, 'UNRATE');
  if (v === 'gdp') { const g = S(macro, 'GDPC1'); return g.slice(4).map(([t, x], i) => [t + 75 * 864e5, (x / g[i][1] - 1) * 100]); }
  return yoy(S(macro, v === 'pce' ? 'PCEPI' : 'PCEPILFE'));
}

export async function sepSection(root, params, setParam) {
  let sep, macro;
  try { [sep, macro] = await Promise.all([load('sep.json'), load('macro.json')]); } catch (e) { root.append(failed('Fed projections', e)); return; }
  const ms = sep.meetings;
  const dates = ms.map((m) => m.date);
  let cur = dates.includes(params.get('sep')) ? params.get('sep') : dates[dates.length - 1];
  let cmp = params.get('vs') === 'none' ? 'none' : dates.includes(params.get('vs')) ? params.get('vs') : dates[dates.indexOf(cur) - 1] || 'none';
  let v = VARS.some(([k]) => k === params.get('sv')) ? params.get('sv') : 'ffr';
  const byDate = Object.fromEntries(ms.map((m) => [m.date, m]));

  const dotBody = h('div', { class: 'chart dotplot-box' });
  const dotPanel = panel('Dot plot', 'Federal Reserve, Summary of Economic Projections');
  dotPanel.body.replaceWith(dotBody);
  const dotLegend = h('div');
  dotPanel.head.after(dotLegend);
  const tblBox = h('div');
  const pathPanel = panel('Projections against what happened', 'Median projection of each meeting since 2022; actual data from BEA, BLS and the Federal Reserve');
  pathPanel.body.classList.add('tall');
  const pathLegend = h('div');
  pathPanel.head.after(pathLegend);
  const descBox = h('p', { class: 'note' });

  const meetingOpts = dates.slice().reverse().map((d) => [d, label(d)]);
  const draw = () => {
    const a = byDate[cur], b = cmp === 'none' ? null : byDate[cmp];
    descBox.textContent = DESC[v];
    dotPanel.head.querySelector('h3').textContent = `${VARS.find(([k]) => k === v)[1]}: ${label(cur)}${b ? ` against ${label(cmp)}` : ''}`;
    dotLegend.replaceChildren(legend([{ name: label(cur), color: C.accent }, ...(b ? [{ name: `${label(cmp)} (hollow)`, color: C.ref }] : []), { name: 'Median: the bar across each column', color: C.s1, box: true }]));
    dotPlot(dotBody, a, b, v);
    // median table
    const ys = a.table[v]?.years || [];
    const rows = ys.map((y) => ({ y, now: medianOf(a, v, y), then: b ? medianOf(b, v, y) : null }));
    tblBox.replaceChildren(table([
      { label: 'Year', get: (r) => (r.y === 'LR' ? 'Longer run' : r.y) },
      { label: `Median, ${label(cur)}`, num: true, get: (r) => (r.now == null ? '' : `${r.now.toFixed(v === 'ffr' ? 2 : 1)}%`) },
      ...(b ? [{ label: `Median, ${label(cmp)}`, num: true, get: (r) => (r.then == null ? '' : `${r.then.toFixed(v === 'ffr' ? 2 : 1)}%`) },
        { label: 'Change', num: true, get: (r) => (r.now == null || r.then == null ? '' : `${r.now - r.then >= 0 ? '+' : ''}${(r.now - r.then).toFixed(2)}`),
          tone: (r) => (r.now == null || r.then == null || r.now === r.then ? '' : r.now > r.then ? 'up' : 'down') }] : []),
      { label: 'Central tendency', num: true, get: (r) => { const t = a.table[v], i = t.years.indexOf(r.y); return t.ctLo[i] == null ? '' : t.ctLo[i] === t.ctHi[i] ? `${t.ctLo[i]}%` : `${t.ctLo[i]} to ${t.ctHi[i]}%`; } },
      { label: 'Range', num: true, get: (r) => { const t = a.table[v], i = t.years.indexOf(r.y); return t.lo[i] == null ? '' : `${t.lo[i]} to ${t.hi[i]}%`; } },
    ], rows));
    // spaghetti: every meeting's median path, chosen ones on top
    const act = actual(macro, v);
    const paths = ms.map((m) => {
      const t = m.table[v];
      if (!t) return null;
      const pts = t.years.filter((y) => y !== 'LR').map((y, i) => [Date.UTC(+y, 11, 31), t.median[i]]).filter((p) => p[1] != null);
      const on = m.date === cur || m.date === cmp;
      return { name: label(m.date), color: m.date === cur ? C.accent : m.date === cmp ? C.s1 : C.ref, points: pts, thin: !on, dots: on ? 3.5 : 2, opacity: on ? null : 0.45 };
    }).filter(Boolean);
    paths.sort((x, y) => (x.thin ? 0 : 1) - (y.thin ? 0 : 1));
    const actName = v === 'ffr' ? 'Actual: target range midpoint' : v === 'unemp' ? 'Actual unemployment rate' : 'Actual, year over year';
    timeChart(pathPanel.body, { series: [...paths, { name: actName, color: 'var(--color-ink)', points: act }], freq: v === 'ffr' ? 'd' : 'm',
      x0: Date.UTC(2021, 0, 1), x1: Date.UTC(new Date().getUTCFullYear() + 3, 11, 31), yFmt: (x) => `${x.toFixed(1)}%`, label: 'Projections against actual' });
    pathLegend.replaceChildren(legend([{ name: actName, color: 'var(--color-ink)' }, { name: label(cur), color: C.accent }, ...(cmp !== 'none' ? [{ name: label(cmp), color: C.s1 }] : []), { name: 'Other meetings', color: C.ref }]));
  };

  const sel1 = select(meetingOpts, cur, (x) => { cur = x; setParam('sep', x); draw(); }, 'Meeting');
  const sel2 = select([['none', 'None'], ...meetingOpts], cmp, (x) => { cmp = x; setParam('vs', x); draw(); }, 'Compare with');
  const varSeg = seg(VARS, v, (x) => { v = x; setParam('sv', x === 'ffr' ? null : x); draw(); }, 'Measure');
  root.append(...section('Fed projections: the dot plots', 'Four times a year each Fed policymaker writes down where they expect growth, unemployment, inflation and the policy rate to be at the end of each year. Pick a meeting, compare it with any earlier one since 2022, and see how past projections turned out.',
    h('div', { class: 'controls' }, control('Measure', varSeg), control('Meeting', sel1), control('Compare with', sel2)),
    descBox,
    panels(1, dotPanel.node),
    h('div', { class: 'sep-table' }, tblBox),
    panels(1, pathPanel.node),
    note('Dots for growth, unemployment and inflation are drawn at the middle of each 0.2-point range the Fed reports them in. A meeting\'s projections for a year are compared with the actual value at the end of that year: thin lines are other meetings, so you can see how far forecasts drifted as each year approached.')));
  draw();
}
