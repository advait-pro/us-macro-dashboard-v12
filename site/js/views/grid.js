// A grid of time charts described by specs, all following one range control,
// and a panel that puts any of the grid's series on one chart.
import { timeChart, legend, h, tap } from '../charts.js';
import { panel, panels, seg, control, note } from '../ui.js';

const axisName = (x) => (x.right ? `${x.name} (right axis)` : x.name);

// spec: {title, src, series: [{name, color, points, type, dash, right}], yFmt, y2Fmt, freq, span, tall,
//        views: [[label, {fields that replace the spec's own}]...] for a switch inside the panel}
export function chartGrid(specs, x0, cols = 2) {
  const cells = specs.reduce((a, s) => a + (s.span ? 2 : 1), 0); // two columns with an odd number of cells: the last chart takes the full row
  const items = specs.map((s, i) => {
    const wide = s.span || (cols === 2 && cells % 2 && i === specs.length - 1);
    const p = panel(s.title, s.src, { cls: `${wide ? 'span-2' : ''}${s.hero ? ' hero-chart' : ''}`, chartCls: s.tall ? 'tall' : '' });
    if ((s.series.length > 1 || s.legend) && !s.noLegendRow) p.head.after(legend(s.legendItems || s.series.filter((x) => !x.noLegend).map((x) => ({ name: axisName(x), color: x.color, dash: x.dash, box: x.type === 'bar' }))));
    const it = { s: s.views?.length ? { ...s, ...s.views[0][1] } : s, p };
    if (s.views?.length > 1) p.body.before(h('div', { class: 'controls' }, control('Show', seg(s.views.map(([label], i) => [i, label]), 0, (i) => { it.s = { ...s, ...s.views[i][1] }; draw(from); }, `Show: ${s.title}`))));
    return it;
  });
  if (tap.on) for (const s of specs) for (const [label, v] of s.views?.length ? s.views : [[null, {}]]) tap.on('chart', { ...s, ...v, title: label && s.views.length > 1 ? `${s.title}: ${label}` : s.title });
  let from = x0;
  const draw = (start) => { from = start; items.forEach(({ s, p }) => timeChart(p.body, { title: s.title, series: s.series, yFmt: s.yFmt, y2Fmt: s.y2Fmt, tipFmt: s.tipFmt, freq: s.freq, x0: s.full ? undefined : s.minX && s.minX > (start ?? 0) && s.minX < Date.now() ? s.minX : start, x1: s.x1 ?? Date.now(), zero: s.zero, label: s.title, endLabels: s.endLabels, endFmt: s.endFmt, notes: s.notes, animate: s.animate })); };
  draw(x0);
  return { node: panels(cols, ...items.map((i) => i.p.node)), draw };
}

const PALETTE = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)'];
const SCALES = [['own', 'Own units, two axes'], ['index', 'Indexed to 100'], ['z', 'Z-score']];

// Every series from the specs, once each, with the format of the chart it came from.
function pool(specs) {
  const out = [], seen = new Set();
  for (const s of specs) for (const x of s.series) {
    if (x.ref || x.dash === 'ref' || !x.points?.length) continue;
    const key = `${s.title}|${x.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const name = s.series.length > 1 ? x.name : s.title;
    out.push({ key, name, chart: s.title, points: x.points, fmt: x.right ? (s.y2Fmt || s.yFmt) : s.yFmt, freq: s.freq });
  }
  const times = out.reduce((a, o) => ({ ...a, [o.name]: (a[o.name] || 0) + 1 }), {});
  for (const o of out) if (times[o.name] > 1 && o.name !== o.chart) o.name = `${o.name}: ${o.chart.charAt(0).toLowerCase()}${o.chart.slice(1)}`; // the same name on two charts
  return out;
}

// A panel to pick up to four series from a sub-tab and see them together.
export function combinePanel(specs, x0, { pick = [0, 1] } = {}) {
  const all = pool(specs);
  if (all.length < 2) return null;
  let chosen = pick.filter((i) => i < all.length).map((i) => all[i].key);
  let scale = 'own', start = x0;
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Series to combine' });
  const p = panel('Your combined chart', 'Pick up to four series below the chart');
  p.body.classList.add('tall');
  const leg = h('div');
  p.head.after(leg);
  const ctl = h('div', { class: 'controls' }, control('Scale', seg(SCALES, scale, (v) => { scale = v; draw(); }, 'Scale')));
  const foot = note('');
  const draw = (s0 = start) => {
    start = s0;
    chips.replaceChildren(...all.map((x) => {
      const on = chosen.includes(x.key);
      const i = chosen.indexOf(x.key);
      return h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on), style: on ? `--chip:${PALETTE[i]}` : '', title: x.chart,
        onclick: () => {
          if (on) chosen = chosen.filter((k) => k !== x.key);
          else { chosen.push(x.key); if (chosen.length > 4) chosen.shift(); }
          draw();
        } }, x.name);
    }));
    const sel = chosen.map((k) => all.find((x) => x.key === k));
    // own units: the first series' units go left; a series in different units goes right
    const probe = (f) => (f ? `${f(1.234)}|${f(1234)}` : '');
    const leftFmt = sel[0]?.fmt;
    const series = sel.map((x, i) => {
      let pts = x.points.filter((q) => q[0] >= (start ?? 0) && q[1] != null);
      if (scale === 'index' && pts.length) { const b = pts[0][1]; pts = b ? pts.map(([t, v]) => [t, (v / b) * 100]) : pts; }
      if (scale === 'z' && pts.length) {
        const vs = pts.map((q) => q[1]); const mu = vs.reduce((a, b) => a + b, 0) / vs.length;
        const sd = Math.sqrt(vs.reduce((a, b) => a + (b - mu) ** 2, 0) / vs.length) || 1;
        pts = pts.map(([t, v]) => [t, (v - mu) / sd]);
      }
      const right = scale === 'own' && i > 0 && probe(x.fmt) !== probe(leftFmt);
      return { name: x.name, color: PALETTE[i], points: pts, right, fmt: scale === 'own' ? x.fmt : undefined };
    });
    const rightFmt = series.find((s) => s.right)?.fmt;
    leg.replaceChildren(legend(series.map((s) => ({ name: axisName(s), color: s.color }))));
    const yFmt = scale === 'z' ? (v) => `${v.toFixed(1)}σ` : scale === 'index' ? (v) => v.toFixed(0) : leftFmt;
    timeChart(p.body, { series, yFmt, y2Fmt: rightFmt || yFmt, freq: sel.some((x) => x.freq === 'd') ? 'd' : sel[0]?.freq || 'm', x0: Math.max(start ?? 0, Math.min(...sel.map((x) => x.points[0][0]), Date.now())) || undefined, x1: Date.now(), zero: scale === 'z', label: 'Combined chart' });
    foot.textContent = scale === 'own' ? 'A series in different units from the first one gets the right-hand axis. Two axes can make unrelated lines look linked; the Z-score view puts everything on one scale.'
      : scale === 'index' ? 'Each series is set to 100 at the start of the range, so the lines show percentage moves.'
        : 'Each series is shown as standard deviations from its own average over the range, so shapes can be compared directly.';
  };
  draw();
  return { node: h('div', { class: 'combine' }, panels(1, p.node), ctl, chips, foot), draw };
}
