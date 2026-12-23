// Bar charts over categories: grouped or stacked, vertical or horizontal; plus a range ("dumbbell") chart.
import { el, h, niceTicks, empty } from './charts.js';

function redrawOnResize(container, draw) {
  container._draw = draw;
  draw();
  if (container._ro) return;
  let w = container.clientWidth;
  container._ro = new ResizeObserver(() => { if (container.clientWidth !== w) { w = container.clientWidth; container._draw(); } });
  container._ro.observe(container);
}

// cfg: {cats, series: [{name, color, values: {cat: v}, hollow}], stacked, yFmt, catFmt, label, highlight(cat) -> bool}
export function barChart(container, cfg) {
  const { cats, series, stacked = false, yFmt = (v) => v.toFixed(1), catFmt = (c) => c, label, highlight, refLine, animate = false, allLabels = false } = cfg;
  let firstDraw = true;
  container.replaceChildren();
  container.setAttribute('role', 'img');
  if (label) container.setAttribute('aria-label', label);
  const vals = [];
  for (const c of cats) {
    if (stacked) {
      let p = 0, n = 0;
      for (const s of series) { const v = s.values[c]; if (v > 0) p += v; else if (v < 0) n += v; }
      vals.push(p, n);
    } else for (const s of series) if (s.values[c] != null) vals.push(s.values[c]);
  }
  if (!vals.length) { container.append(empty('No data.')); return; }
  vals.push(0);
  if (refLine != null) vals.push(refLine);
  redrawOnResize(container, () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 600, H = container.clientHeight || 280;
    const anim = animate && firstDraw && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    firstDraw = false;
    // crowded names take turns on two rows, or three when two would still touch
    const rows = allLabels ? Math.min(3, Math.ceil((Math.max(...cats.map((c) => String(catFmt(c)).length)) * 6.6 + 8) / ((W - 62) / cats.length))) : 1;
    const m = { l: 52, r: 10, t: 10, b: rows > 1 ? 14 + 16 * rows : 34 };
    const ticks = niceTicks(Math.min(...vals), Math.max(...vals), 5);
    const stp = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
    while (ticks[ticks.length - 1] < Math.max(...vals) - stp * 0.002) ticks.push(+(ticks[ticks.length - 1] + stp).toFixed(10)); // the axis must cover the tallest bar
    while (ticks[0] > Math.min(...vals) + 1e-9) ticks.unshift(+(ticks[0] - stp).toFixed(10));
    const lo = ticks[0], hi = ticks[ticks.length - 1];
    const Y = (v) => m.t + (1 - (v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    const cw = (W - m.l - m.r) / cats.length;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'bars' });
    for (const t of ticks) {
      el('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t) }, svg);
      el('text', { class: 'tick', x: m.l - 6, y: Y(t) + 4, 'text-anchor': 'end' }, svg).textContent = yFmt(t);
    }
    el('line', { class: 'zero', x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0) }, svg);
    if (refLine != null) el('line', { class: 'ref', x1: m.l, x2: W - m.r, y1: Y(refLine), y2: Y(refLine) }, svg);
    const every = allLabels ? 1 : Math.ceil(cats.length / Math.max(1, Math.floor((W - m.l) / 70)));
    cats.forEach((c, i) => {
      const x0 = m.l + i * cw + cw * 0.14, bw = cw * 0.72;
      if (i % every === 0) el('text', { class: 'tick', x: m.l + i * cw + cw / 2, y: H - (rows > 1 ? 8 + 16 * (rows - 1 - (i % rows)) : 12), 'text-anchor': 'middle' }, svg).textContent = catFmt(c);
      const dim = highlight && !highlight(c);
      if (stacked) {
        let p = 0, n = 0;
        for (const s of series) {
          const v = s.values[c];
          if (v == null || v === 0) continue;
          const a = v > 0 ? p : n, b = a + v;
          if (v > 0) p = b; else n = b;
          const r = el('rect', { x: x0, width: bw, y: Math.min(Y(a), Y(b)), height: Math.abs(Y(a) - Y(b)), style: `fill:${s.color}${dim ? ';opacity:.45' : ''}`, class: anim ? 'grow' : null, 'data-name': s.name }, svg);
          el('title', {}, r).textContent = `${catFmt(c)}, ${s.name}: ${yFmt(v)}`;
        }
      } else {
        const live = series.filter((s) => s.values[c] != null);
        const sw = bw / Math.max(1, series.length);
        series.forEach((s, k) => {
          const v = s.values[c];
          if (v == null) return;
          const r = el('rect', { x: x0 + k * sw, width: Math.max(1, sw - 2), y: Math.min(Y(0), Y(v)), height: Math.abs(Y(0) - Y(v)), class: anim ? 'grow' : null, 'data-name': s.name,
            class: s.hollow ? 'hollow' : '', style: s.hollow ? `stroke:${s.color}` : `fill:${s.color}${dim ? ';opacity:.45' : ''}` }, svg);
          el('title', {}, r).textContent = `${catFmt(c)}, ${s.name}: ${yFmt(v)}`;
        });
        void live;
      }
    });
    container.prepend(svg);
  });
}

// Horizontal "dumbbell": one row per item, a dot (or a range bar) on a shared axis, with optional reference markers.
// rows: [{label, v, lo, hi, bull, bear, color, note, emphasis}], refs: [{v, label}]
export function dotRows(container, cfg) {
  const { rows, fmt = (v) => v.toFixed(1), refs = [], label, now } = cfg;
  container.replaceChildren();
  container.setAttribute('role', 'img'); container.classList.add('dots');
  if (label) container.setAttribute('aria-label', label);
  const vals = rows.flatMap((r) => [r.v, r.lo, r.hi, r.bull, r.bear]).concat(refs.map((r) => r.v), now != null ? [now] : []).filter((v) => v != null);
  if (!vals.length) { container.append(empty('No published figures.')); return; }
  const rowH = 34;
  container.style.height = `${rows.length * rowH + 40}px`;
  redrawOnResize(container, () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 600, H = rows.length * rowH + 40;
    const longest = Math.max(...rows.map((r) => String(r.label).length));
    const m = { l: Math.min(longest * 6.6 + 22, W * 0.42), r: 22, t: 8, b: 28 };
    const vmin = Math.min(...vals), vmax = Math.max(...vals);
    const pad = (vmax - vmin || Math.abs(vmax) || 1) * 0.04;
    let ticks = niceTicks(vmin - pad, vmax + pad, 8); // generous grid; labels are thinned below if they would touch
    const lo = Math.min(ticks[0], vmin - pad), hi = Math.max(ticks[ticks.length - 1], vmax + pad);
    ticks = ticks.filter((t) => t >= lo && t <= hi);
    const exact = ticks.filter((t) => Math.abs(Number(fmt(t).replace(/[^\d.-]/g, '')) - t) < 1e-6); // a gridline at 77.5 must not be labelled 78
    if (exact.length > 1) ticks = exact;
    const seen = new Set();
    ticks = ticks.filter((t) => { const k = fmt(t); if (seen.has(k)) return false; seen.add(k); return true; });
    const X = (v) => m.l + ((v - lo) / (hi - lo || 1)) * (W - m.l - m.r);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'dotrows' });
    const gap = ticks.length > 1 ? X(ticks[1]) - X(ticks[0]) : 1e9;
    const every = Math.max(1, Math.ceil((Math.max(...ticks.map((t) => fmt(t).length)) * 7 + 10) / gap)); // label every n-th tick so labels never touch
    ticks.forEach((t, i) => {
      el('line', { class: 'grid', x1: X(t), x2: X(t), y1: m.t, y2: H - m.b }, svg);
      if (i % every === 0) el('text', { class: 'tick', x: X(t), y: H - 8, 'text-anchor': 'middle' }, svg).textContent = fmt(t);
    });
    for (const r of refs) {
      el('line', { class: 'refline', x1: X(r.v), x2: X(r.v), y1: m.t, y2: H - m.b }, svg);
      el('text', { class: 'reflabel', x: X(r.v) + 4, y: m.t + 10 }, svg).textContent = r.label;
    }
    if (now != null) {
      el('line', { class: 'nowline', x1: X(now), x2: X(now), y1: m.t, y2: H - m.b }, svg);
      const t = `Now ${fmt(now)}`, flip = X(now) + 8 + t.length * 6.6 > W; // near the right edge the label goes on the left of the line
      el('text', { class: 'reflabel now', x: X(now) + (flip ? -4 : 4), y: H - m.b - 4, 'text-anchor': flip ? 'end' : 'start' }, svg).textContent = t;
    }
    rows.forEach((r, i) => {
      const y = m.t + i * rowH + rowH / 2;
      const g = el('g', { class: `drow${r.emphasis ? ' em' : ''}${r.anchor ? ' anchor' : ''}` }, svg);
      // a label wider than the gutter goes on two lines (split before a bracket, else at a space near the middle)
      const lab = String(r.label), room = Math.floor((m.l - 14) / 6.4);
      const tl = el('text', { class: 'rlabel', x: m.l - 10, y: y + 4, 'text-anchor': 'end' }, g);
      if (lab.length <= room) tl.textContent = lab;
      else {
        let cut = lab.indexOf(' (');
        if (cut < 1 || cut > room) { const sp = [...lab.matchAll(/ /g)].map((x) => x.index).filter((i) => i <= room); cut = sp.length ? sp[sp.length - 1] : room; }
        const a = lab.slice(0, cut).trim(), b = lab.slice(cut).trim();
        el('tspan', { x: m.l - 10, dy: '-0.35em' }, tl).textContent = a;
        el('tspan', { x: m.l - 10, dy: '1.15em', class: 'rlabel-2' }, tl).textContent = b.length > room ? `${b.slice(0, room - 1)}…` : b;
      }
      if (r.bear != null && r.bull != null) el('line', { class: 'span', x1: X(r.bear), x2: X(r.bull), y1: y, y2: y }, g);
      if (r.lo != null && r.hi != null) el('rect', { class: 'range', x: X(r.lo), y: y - 6, width: Math.max(4, X(r.hi) - X(r.lo)), height: 12, rx: 6 }, g);
      const v = r.v ?? (r.lo != null && r.hi != null ? (r.lo + r.hi) / 2 : null);
      if (v != null) el('circle', { class: 'pt', cx: X(v), cy: y, r: 6 }, g);
      if (r.bear != null) el('circle', { class: 'case', cx: X(r.bear), cy: y, r: 3 }, g);
      if (r.bull != null) el('circle', { class: 'case', cx: X(r.bull), cy: y, r: 3 }, g);
      if (cfg.onPick) { el('rect', { x: 0, y: y - rowH / 2, width: W, height: rowH, fill: 'transparent' }, g); g.style.cursor = 'pointer'; g.addEventListener('click', () => cfg.onPick(r)); }
      const t = el('title', {}, g);
      t.textContent = `${r.label}: ${r.lo != null ? `${fmt(r.lo)} to ${fmt(r.hi)}` : fmt(v)}${r.bear != null ? ` (bear ${fmt(r.bear)}, bull ${fmt(r.bull)})` : ''}${r.note ? `. ${r.note}` : ''}`;
    });
    container.prepend(svg);
  });
}

export function swatchLegend(items) {
  return h('div', { class: 'legend' }, items.map((s) => h('span', { class: 'item' }, h('span', { class: 'sw box', style: `background:${s.color}` }), s.name)));
}
