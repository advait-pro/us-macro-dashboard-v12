// Small SVG chart kit: time lines and bars, category lines, horizontal bars, and a Sankey.
// Colours come from CSS variables, so the light and dark themes restyle every chart.

const NS = 'http://www.w3.org/2000/svg';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if ((k === 'href' || k === 'src') && /^\s*(javascript|data|vbscript):/i.test(String(v))) continue; // links come from data files: never let one run script
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return e;
}

export function niceTicks(lo, hi, n = 5) {
  if (!isFinite(lo) || !isFinite(hi)) return [0];
  if (lo === hi) { lo -= 1; hi += 1; }
  const span = hi - lo;
  const step0 = span / n;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

function niceStep(raw) {
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw) || 10 * mag;
}

function timeTicks(t0, t1) {
  const years = (t1 - t0) / (365.25 * 864e5);
  const d0 = new Date(t0), d1 = new Date(t1);
  const out = [];
  if (years > 2.5) {
    const stepY = years > 12 ? 3 : years > 6 ? 2 : 1;
    for (let y = d0.getUTCFullYear(); y <= d1.getUTCFullYear(); y++) {
      if (y % stepY) continue;
      const t = Date.UTC(y, 0, 1);
      if (t >= t0 && t <= t1) out.push([t, String(y)]);
    }
  } else {
    const stepM = years > 1.2 ? 3 : years > 0.4 ? 2 : 1;
    let y = d0.getUTCFullYear(), m = d0.getUTCMonth() + 1;
    while (Date.UTC(y, m, 1) <= t1) {
      if (m > 11) { y++; m = 0; }
      const t = Date.UTC(y, m, 1);
      if (t >= t0 && t <= t1 && m % stepM === 0) out.push([t, m === 0 ? String(y) : `${MON[m]} ${String(y).slice(2)}`]);
      m++;
    }
  }
  return out;
}

const fmtDefault = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

export function fmtDate(t, freq) {
  const d = new Date(t);
  if (freq === 'q') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;
  if (freq === 'm') return `${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  if (freq === 'y') return String(d.getUTCFullYear());
  return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function observe(container, draw) {
  let w = 0;
  const ro = new ResizeObserver(() => {
    const nw = container.clientWidth;
    if (Math.abs(nw - w) > 2) { w = nw; draw(); }
  });
  ro.observe(container);
  draw();
}

// Axis labels that never misstate their line: when a format rounds 22.5% to 23%, show the decimal instead.
function tickLabels(ticks, f) {
  const txt = ticks.map(f), num = txt.map((s) => (/^[−-]?[\d.]+%?$/.test(s) ? parseFloat(s.replace('−', '-')) : NaN));
  const off = ticks.map((v, i) => Math.abs(num[i] - v));
  if (!off.some((d) => d > 1e-6) || !off.every((d) => d <= 0.5)) return txt;
  const d = [1, 2, 3].find((k) => ticks.every((v) => Math.abs(+v.toFixed(k) - v) < 1e-6)) ?? 3;
  return ticks.map((v, i) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${txt[i].endsWith('%') ? '%' : ''}`);
}

export function legend(items) {
  return h('ul', { class: 'legend' }, items.map((s) => h('li', { 'data-name': s.key || s.name },
    h('span', { class: `sw${s.box ? ' box' : ''}${s.dash ? ' dash' : ''}`, style: s.dash ? `color:${s.color}` : `background:${s.color}` }),
    s.name)));
}

function tooltip(container) {
  let tip = container.querySelector('.tooltip');
  if (!tip) { tip = h('div', { class: 'tooltip', hidden: true }); container.append(tip); container.classList.add('has-tip'); }
  return tip;
}

// Hover for mouse and finger alike. A finger pressed on a chart and slid sideways keeps showing
// the value under it (the pointer is captured, so it does not drop when the finger leaves the plot);
// an up-or-down swipe still scrolls the page. After the finger lifts, the reading stays until the next
// tap somewhere else.
export function scrub(target, move, hide) {
  target.style.touchAction = 'pan-y';
  target.style.webkitTapHighlightColor = 'transparent';
  let touch = false;
  target.addEventListener('pointerdown', (ev) => {
    touch = ev.pointerType !== 'mouse';
    if (touch) { try { target.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers */ } move(ev); }
  });
  target.addEventListener('pointermove', (ev) => move(ev));
  target.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') hide(); });
  target.addEventListener('pointercancel', () => hide()); // the browser took the gesture as a scroll
  const away = (ev) => { if (touch && !target.contains(ev.target)) { touch = false; hide(); } };
  document.addEventListener('pointerdown', away, { passive: true });
}

// keep the tooltip clear of a fingertip: above the touch point, not under it
let lastTouch = false;
addEventListener('pointerdown', (e) => { lastTouch = e.pointerType !== 'mouse'; }, { capture: true, passive: true });
addEventListener('pointermove', (e) => { lastTouch = e.pointerType !== 'mouse'; }, { capture: true, passive: true });

// Touch screens never show SVG <title> hover text, so a tap (or a slide) on a bar, dot or tile that
// carries one shows it in a small floating label instead.
(() => {
  let box = null;
  const hide = () => { if (box) box.hidden = true; };
  const show = (e) => {
    if (e.pointerType === 'mouse') return;
    const at = document.elementFromPoint(e.clientX, e.clientY);
    let host = at && at.closest ? at.closest('svg *, .tile, .heat td') : null, t = '';
    while (host && !t) {
      t = host.querySelector?.(':scope > title')?.textContent || host.getAttribute?.('title') || '';
      if (t || host.tagName === 'svg' || host.matches?.('.tile, .heat td')) break;
      host = host.parentNode;
    }
    const svg = at && at.closest ? at.closest('svg') : null;
    if (!t && svg && !svg.closest('.has-tip')) { // a fingertip is wide: take the nearest marked shape within 22px
      let best = 22 * 22;
      for (const ti of svg.querySelectorAll('title')) {
        const shapes = ti.parentNode.tagName === 'g' ? ti.parentNode.querySelectorAll('rect,circle,path') : [ti.parentNode];
        for (const sh of shapes) {
          const r = sh.getBoundingClientRect();
          const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
          if (dx * dx + dy * dy < best) { best = dx * dx + dy * dy; t = ti.textContent; host = sh; }
        }
      }
    }
    if (!t || host.closest('.has-tip')) { hide(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'touch-tip'; document.body.append(box); }
    box.textContent = t;
    box.hidden = false;
    const w = box.offsetWidth, hgt = box.offsetHeight;
    box.style.left = `${Math.min(Math.max(8, e.clientX - w / 2), innerWidth - w - 8)}px`;
    box.style.top = `${Math.max(8, e.clientY - hgt - 24)}px`;
  };
  addEventListener('pointerdown', show, { passive: true });
  addEventListener('pointermove', (e) => { if (box && !box.hidden) show(e); }, { passive: true });
  addEventListener('scroll', hide, { passive: true });
})();

function placeTip(container, tip, x, y) {
  const w = container.clientWidth;
  tip.hidden = false;
  const tw = tip.offsetWidth;
  tip.style.left = `${Math.min(Math.max(0, x + 14), w - tw)}px`;
  tip.style.top = `${Math.max(0, lastTouch ? y - tip.offsetHeight - 28 : y - 10)}px`;
  if (x + 14 + tw > w) tip.style.left = `${Math.max(0, x - tw - 14)}px`;
}

// ---------------------------------------------------------------------------
// Time chart: series of {name, color, points: [[t, v], ...], type: 'line'|'bar', dash, stack}
// ---------------------------------------------------------------------------
// the Overlay lab listens here to learn which series a page holds
export const tap = { on: null };

export function timeChart(container, cfg) {
  tap.on?.('chart', cfg);
  const { series, yFmt = fmtDefault, tipFmt, freq, x0, x1, zero = false, yMin, yMax, markers = [], label, y2Fmt = yFmt, y2Zero = false, endLabels = false, notes = [], animate = false, endFmt, bands = [], onBand } = cfg;
  let firstDraw = true;
  container.replaceChildren();
  container.setAttribute('role', 'img');
  if (label) container.setAttribute('aria-label', label);
  const all = series.flatMap((s) => s.points);
  if (!all.length) { container.append(empty('No data in this range yet.')); return; }
  const draw = () => {
    [...container.querySelectorAll('svg')].forEach((s) => s.remove());
    const W = container.clientWidth || 600, H = container.clientHeight || 260;
    const m = { l: 44, r: 12, t: 10, b: 24 };
    let t0 = x0 ?? Math.min(...all.map((p) => p[0])), t1 = x1 ?? Math.max(...all.map((p) => p[0]));
    const vis = series.map((s) => ({ ...s, pts: s.points.filter((p) => p[0] >= t0 && p[0] <= t1 && p[1] !== null) }));
    // room for half a bar at each end, so the first and last are not cut
    const bt = [...new Set(vis.filter((s) => s.type === 'bar').flatMap((s) => s.pts.map((p) => p[0])))].sort((a, b) => a - b);
    if (bt.length > 1) { const half = Math.min(...bt.slice(1).map((t, i) => t - bt[i])) / 2; t0 = Math.min(t0, bt[0] - half); t1 = Math.max(t1, bt[bt.length - 1] + half); }
    // stacked bars: sum positives and negatives per date
    const stacks = {};
    for (const s of vis) if (s.type === 'bar' && s.stack) for (const [t, v] of s.pts) {
      const k = stacks[t] || (stacks[t] = { pos: 0, neg: 0 });
      if (v >= 0) k.pos += v; else k.neg += v;
    }
    let vals = vis.filter((s) => !s.right).flatMap((s) => (s.type === 'bar' && s.stack ? [] : s.pts.map((p) => p[1])));
    // secondary (right) axis
    const rightS = vis.filter((s) => s.right);
    let Y2 = null, ticks2 = [];
    const vals2 = rightS.flatMap((s) => s.pts.map((p) => p[1]));
    if (rightS.some((s) => s.type === 'bar') || y2Zero) vals2.push(0);
    for (const k of Object.values(stacks)) vals.push(k.pos, k.neg);
    if (vis.some((s) => s.type === 'bar') || zero) vals.push(0);
    if (!vals.length) vals = vals2.length ? [...vals2] : [0, 1];
    let lo = yMin ?? Math.min(...vals), hi = yMax ?? Math.max(...vals);
    const pad = (hi - lo) * 0.06 || 1;
    if (yMin === undefined && lo !== 0) lo -= pad;
    if (yMax === undefined) hi += pad;
    const ticks = niceTicks(lo, hi, Math.max(3, Math.round(H / 60)));
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    m.l = Math.max(36, 10 + 6.5 * Math.max(...tickLabels(ticks, yFmt).map((s) => s.length)));
    if (vals2.length) {
      let lo2 = Math.min(...vals2), hi2 = Math.max(...vals2);
      const pad2 = (hi2 - lo2) * 0.06 || 1;
      if (lo2 !== 0) lo2 -= pad2;
      hi2 += pad2;
      // as many ticks as the left axis, so both line up with the same grid lines
      // the n steps must cover lo2..hi2; when the floor of lo2 leaves the top short, move to the next nice step
      const n = ticks.length - 1;
      let step = niceStep((hi2 - lo2) / n), b = Math.floor(lo2 / step) * step;
      for (let k = 0; k < 3 && b + n * step < hi2; k++) { step = niceStep(step * 1.01); b = Math.floor(lo2 / step) * step; }
      let a2, z2;
      if (n >= 2 && b + n * step >= hi2) {
        ticks2 = Array.from({ length: n + 1 }, (_, i) => b + i * step);
        a2 = ticks2[0]; z2 = ticks2[ticks2.length - 1];
      } else {
        // too few left grid lines to share: the right axis gets its own ticks
        ticks2 = niceTicks(lo2, hi2, Math.max(3, Math.round(H / 60)));
        a2 = Math.min(lo2, ticks2[0]); z2 = Math.max(hi2, ticks2[ticks2.length - 1]);
      }
      Y2 = (v) => m.t + (1 - (v - a2) / (z2 - a2)) * (H - m.t - m.b);
      m.r = Math.max(36, 10 + 6.5 * Math.max(...tickLabels(ticks2, y2Fmt).map((s) => s.length)));
    }
    if (endLabels && !Y2) m.r = Math.max(m.r, 14 + 6.2 * Math.max(...vis.filter((s) => s.type !== 'bar' && s.pts.length).map((s) => (s.short || s.name).length + (endFmt ? endFmt(s.pts[s.pts.length - 1][1]).length + 1 : 0))));
    const X = (t) => m.l + ((t - t0) / Math.max(1, t1 - t0)) * (W - m.l - m.r);
    const Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const YY = (s) => (s.right && Y2 ? Y2 : Y);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
    const g = el('g', { class: 'grid' }, svg);
    const ax = el('g', { class: 'axis' }, svg);
    for (const v of ticks) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, g);
      el('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, ax).textContent = tickLabels(ticks, yFmt)[ticks.indexOf(v)];
    }
    if (Y2) for (const v of ticks2) el('text', { x: W - m.r + 6, y: Y2(v) + 4, 'text-anchor': 'start', class: 'y2' }, ax).textContent = tickLabels(ticks2, y2Fmt)[ticks2.indexOf(v)];
    // drop labels that would sit closer than they are wide (narrow screens)
    let lastX = -1e9;
    for (const [t, lab] of timeTicks(t0, t1)) {
      if (X(t) - lastX < lab.length * 7 + 10) continue;
      lastX = X(t);
      el('text', { x: X(t), y: H - 6, 'text-anchor': 'middle' }, ax).textContent = lab;
    }
    if (lo < 0 && hi > 0) el('line', { class: 'zero', x1: m.l, x2: W - m.r, y1: Y(0), y2: Y(0) }, svg);
    // shaded periods (recessions, story chapters): behind the lines; a band can be clicked when onBand is set
    for (const bd of bands) {
      const a = Math.max(bd.t0, t0), b = Math.min(bd.t1, t1);
      if (b <= a) continue;
      const r = el('rect', { x: X(a), y: m.t, width: Math.max(1, X(b) - X(a)), height: H - m.b - m.t, class: `band${bd.active ? ' active' : ''}${bd.kind ? ` ${bd.kind}` : ''}` }, svg);
      if (bd.label) { const tt = el('title', {}, r); tt.textContent = bd.label; }
      if (onBand && bd.id != null) { r.style.cursor = 'pointer'; r.addEventListener('click', () => onBand(bd.id)); }
    }
    for (const mk of markers) {
      if (mk.t < t0 || mk.t > t1) continue;
      el('line', { x1: X(mk.t), x2: X(mk.t), y1: m.t, y2: H - m.b, style: 'stroke:var(--color-accent);stroke-width:1' }, svg);
      if (mk.label) el('text', { class: 'mark-label', x: X(mk.t) + 4, y: m.t + 10 }, svg).textContent = mk.label;
    }
    // annotations: a faint dashed rule and a short note at the top of the plot
    const anim = animate && firstDraw && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rowEnd = [-1e9, -1e9]; // labels go on one of two rows; a label that would overlap both is left off (the rule stays)
    notes.forEach((n) => {
      if (n.t < t0 || n.t > t1) return;
      const x = X(n.t);
      el('line', { class: 'note-rule', x1: x, x2: x, y1: m.t + 14, y2: H - m.b }, svg);
      const w = n.label.length * 5.6 + 6, right = x + w > W - m.r; // a label must not run into the right-hand axis numbers
      const a = right ? x - w : x, row = rowEnd.findIndex((e) => a > e + 6);
      if (row < 0) return;
      rowEnd[row] = a + w;
      el('text', { class: 'note-label', x: right ? x - 4 : x + 4, y: m.t + 9 + row * 12, 'text-anchor': right ? 'end' : 'start' }, svg).textContent = n.label;
    });
    // bars
    const barSeries = vis.filter((s) => s.type === 'bar');
    if (barSeries.length) {
      const times = [...new Set(barSeries.flatMap((s) => s.pts.map((p) => p[0])))].sort((a, b) => a - b);
      const gap = times.length > 1 ? Math.min(...times.slice(1).map((t, i) => X(t) - X(times[i]))) : 40;
      const stacked = barSeries.some((s) => s.stack);
      const groups = stacked ? 1 : barSeries.length;
      const bw = Math.max(1, Math.min(24, (gap * 0.72) / groups));
      const base = {};
      barSeries.forEach((s, si) => {
        for (const [t, v] of s.pts) {
          let y0 = 0;
          if (stacked) {
            const b = base[t] || (base[t] = { pos: 0, neg: 0 });
            if (v >= 0) { y0 = b.pos; b.pos += v; } else { y0 = b.neg; b.neg += v; }
          }
          const x = X(t) - (bw * groups) / 2 + (stacked ? 0 : si * bw);
          const ya = YY(s)(y0), yb = YY(s)(y0 + v);
          el('rect', { x, y: Math.min(ya, yb), width: Math.max(1, bw - (groups > 1 ? 1 : 0)), height: Math.max(0.5, Math.abs(yb - ya)), style: `fill:${s.color}`, class: anim ? 'grow' : null, 'data-name': s.name }, svg);
        }
      });
    }
    // lines
    for (const s of vis.filter((s) => s.type !== 'bar')) {
      if (!s.pts.length) continue;
      let d = '', pen = false, prevT = null;
      const maxGap = s.maxGap || Infinity;
      for (const [t, v] of s.pts) {
        const brk = prevT !== null && t - prevT > maxGap;
        d += `${!pen || brk ? 'M' : 'L'}${X(t).toFixed(1)},${YY(s)(v).toFixed(1)}`;
        pen = true; prevT = t;
      }
      el('path', { class: `line${s.thin ? ' thin' : ''}${anim && !s.dash ? ' draw' : ''}`, pathLength: anim && !s.dash ? 1 : null, 'data-name': s.name, d, style: `stroke:${s.color}${s.dash ? ';stroke-dasharray:5 4' : ''}${s.opacity ? `;opacity:${s.opacity}` : ''}` }, svg);
      if (s.dots) for (const [t, v] of s.pts) el('circle', { cx: X(t), cy: YY(s)(v), r: s.dots === true ? 3 : s.dots, style: `fill:${s.color}${s.opacity ? `;opacity:${s.opacity}` : ''}` }, svg);
    }
    // labels at the end of each line, nudged apart so they do not overlap
    if (endLabels) {
      const labs = vis.filter((s) => s.type !== 'bar' && s.pts.length).map((s) => { const p = s.pts[s.pts.length - 1]; return { s, x: X(p[0]), y: YY(s)(p[1]), v: p[1] }; }).sort((a, b) => a.y - b.y);
      for (let i = 1; i < labs.length; i++) if (labs[i].y - labs[i - 1].y < 12) labs[i].y = labs[i - 1].y + 12;
      const over = labs.length ? labs[labs.length - 1].y - (H - m.b) : 0;
      if (over > 0) labs.forEach((l) => { l.y -= over; });
      for (const l of labs) el('text', { class: 'end-label', x: l.x + 6, y: l.y + 4, style: `fill:${l.s.labelColor || l.s.color}`, 'data-name': l.s.name }, svg).textContent = `${l.s.short || l.s.name}${endFmt ? ` ${endFmt(l.v)}` : ''}`;
    }
    firstDraw = false;
    // hover
    const hl = el('line', { class: 'hover-line', y1: m.t, y2: H - m.b, visibility: 'hidden' }, svg);
    const dots = vis.map((s) => el('circle', { class: 'hover-dot', r: 4, visibility: 'hidden', style: `fill:${s.color}` }, svg));
    const hit = el('rect', { x: m.l, y: m.t, width: Math.max(0, W - m.l - m.r), height: Math.max(0, H - m.t - m.b), fill: 'transparent' }, svg);
    const tip = tooltip(container);
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      const t = t0 + ((px - m.l) / (W - m.l - m.r)) * (t1 - t0);
      let best = null;
      const rows = [];
      vis.forEach((s, i) => {
        if (!s.pts.length) { dots[i].setAttribute('visibility', 'hidden'); return; }
        let lo_ = 0, hi_ = s.pts.length - 1;
        while (hi_ - lo_ > 1) { const mid = (lo_ + hi_) >> 1; if (s.pts[mid][0] < t) lo_ = mid; else hi_ = mid; }
        const p = Math.abs(s.pts[lo_][0] - t) < Math.abs(s.pts[hi_][0] - t) ? s.pts[lo_] : s.pts[hi_];
        if (!best || Math.abs(p[0] - t) < Math.abs(best - t)) best = p[0];
        rows.push([s, p]);
        dots[i].setAttribute('cx', X(p[0])); dots[i].setAttribute('cy', YY(s)(p[1]));
        dots[i].setAttribute('visibility', s.type === 'bar' ? 'hidden' : 'visible');
      });
      if (best === null) return;
      hl.setAttribute('x1', X(best)); hl.setAttribute('x2', X(best)); hl.setAttribute('visibility', 'visible');
      tip.replaceChildren(h('div', { class: 't' }, fmtDate(best, freq)),
        ...rows.filter(([, p]) => Math.abs(p[0] - best) < 40 * 864e5 || freq === 'd').map(([s, p]) => h('div', { class: 'row' },
          h('span', {}, h('i', { class: 'sw', style: `background:${s.color}` }), s.name), h('span', {}, (s.fmt || (s.right ? y2Fmt : (tipFmt || yFmt)))(p[1])))));
      placeTip(container, tip, (X(best) / W) * r.width, ((ev.clientY - r.top)));
    };
    scrub(hit, move, () => { tip.hidden = true; hl.setAttribute('visibility', 'hidden'); dots.forEach((d) => d.setAttribute('visibility', 'hidden')); });
    container.prepend(svg);
  };
  observe(container, draw);
}

// ---------------------------------------------------------------------------
// Category chart: x is an ordered list of labels (tenors, contract months)
// series: {name, color, values: {label: v}, dash, thin, emphasis}
// ---------------------------------------------------------------------------
export function categoryChart(container, cfg) {
  const { cats, series, yFmt = fmtDefault, catFmt = (c) => c, label, xLabelEvery } = cfg;
  container.replaceChildren();
  container.setAttribute('role', 'img');
  if (label) container.setAttribute('aria-label', label);
  const vals = series.flatMap((s) => cats.map((c) => s.values[c]).filter((v) => v !== undefined && v !== null));
  if (!vals.length) { container.append(empty('No curve for this date.')); return; }
  const draw = () => {
    [...container.querySelectorAll('svg')].forEach((s) => s.remove());
    const W = container.clientWidth || 600, H = container.clientHeight || 260;
    const m = { l: 44, r: 12, t: 10, b: 24 };
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || 0.5; lo -= pad; hi += pad;
    const ticks = niceTicks(lo, hi, Math.max(3, Math.round(H / 60)));
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    m.l = Math.max(36, 10 + 6.5 * Math.max(...tickLabels(ticks, yFmt).map((s) => s.length)));
    const X = (i) => m.l + (cats.length > 1 ? (i / (cats.length - 1)) : 0.5) * (W - m.l - m.r);
    const Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
    const g = el('g', { class: 'grid' }, svg), ax = el('g', { class: 'axis' }, svg);
    for (const v of ticks) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, g);
      el('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, ax).textContent = tickLabels(ticks, yFmt)[ticks.indexOf(v)];
    }
    const every = xLabelEvery || Math.max(1, Math.ceil(cats.length / Math.max(2, Math.floor(W / 64))));
    cats.forEach((c, i) => { if (i % every === 0) el('text', { x: X(i), y: H - 6, 'text-anchor': 'middle' }, ax).textContent = catFmt(c); });
    for (const s of series) {
      let d = '', pen = false;
      cats.forEach((c, i) => {
        const v = s.values[c];
        if (v === undefined || v === null) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true;
      });
      el('path', { class: `line${s.thin ? ' thin' : ''}`, d, style: `stroke:${s.color}${s.dash ? ';stroke-dasharray:5 4' : ''}` }, svg);
      if (s.dots) cats.forEach((c, i) => { const v = s.values[c]; if (v != null) el('circle', { cx: X(i), cy: Y(v), r: 2.5, style: `fill:${s.color}` }, svg); });
    }
    const hl = el('line', { class: 'hover-line', y1: m.t, y2: H - m.b, visibility: 'hidden' }, svg);
    const hit = el('rect', { x: m.l - 8, y: m.t, width: Math.max(0, W - m.l - m.r + 16), height: Math.max(0, H - m.t - m.b), fill: 'transparent' }, svg);
    const tip = tooltip(container);
    scrub(hit, (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      const i = Math.max(0, Math.min(cats.length - 1, Math.round(((px - m.l) / (W - m.l - m.r)) * (cats.length - 1))));
      hl.setAttribute('x1', X(i)); hl.setAttribute('x2', X(i)); hl.setAttribute('visibility', 'visible');
      tip.replaceChildren(h('div', { class: 't' }, catFmt(cats[i], true)),
        ...series.filter((s) => s.values[cats[i]] != null).map((s) => h('div', { class: 'row' },
          h('span', {}, h('i', { class: 'sw', style: `background:${s.color}` }), s.name), h('span', {}, yFmt(s.values[cats[i]])))));
      placeTip(container, tip, (X(i) / W) * r.width, ev.clientY - r.top);
    }, () => { tip.hidden = true; hl.setAttribute('visibility', 'hidden'); });
    container.prepend(svg);
  };
  observe(container, draw);
}

// Scatter with an optional straight line. points: {x, y, color, title, rows: [[name, value]]}; line: [intercept, slope]
export function scatterChart(container, cfg) {
  const { points, line, lineColor, xFmt = fmtDefault, yFmt = fmtDefault, xName, label } = cfg;
  container.replaceChildren();
  container.setAttribute('role', 'img');
  if (label) container.setAttribute('aria-label', label);
  if (!points.length) { container.append(empty('No points for this choice.')); return; }
  const draw = () => {
    [...container.querySelectorAll('svg')].forEach((s) => s.remove());
    const W = container.clientWidth || 600, H = container.clientHeight || 260;
    const m = { l: 40, r: 14, t: 10, b: 40 };
    const axis = (vals, n) => { const lo = Math.min(0, ...vals) * 1.04, hi = Math.max(...vals) * 1.04, t = niceTicks(lo, hi, n); return [t, Math.min(t[0], lo), Math.max(t[t.length - 1], hi)]; };
    const [tx, x0, x1] = axis(points.map((p) => p.x), Math.max(4, Math.round(W / 110)));
    const [ty, y0, y1] = axis(points.map((p) => p.y), Math.max(3, Math.round(H / 60)));
    const X = (v) => m.l + ((v - x0) / (x1 - x0)) * (W - m.l - m.r), Y = (v) => m.t + (1 - (v - y0) / (y1 - y0)) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
    const g = el('g', { class: 'grid' }, svg), ax = el('g', { class: 'axis' }, svg);
    for (const v of ty) { el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, g); el('text', { x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, ax).textContent = yFmt(v); }
    for (const v of tx) el('text', { x: X(v), y: H - m.b + 16, 'text-anchor': 'middle' }, ax).textContent = xFmt(v);
    if (xName) el('text', { x: (m.l + W - m.r) / 2, y: H - 5, 'text-anchor': 'middle' }, ax).textContent = xName;
    for (const p of points) el('circle', { cx: X(p.x), cy: Y(p.y), r: 4, style: `fill:${p.color};fill-opacity:.75` }, svg);
    if (line) {
      // keep the line inside the plot, and only over the range the points cover
      let a = Math.min(...points.map((p) => p.x)), b = Math.max(...points.map((p) => p.x));
      const at = (v) => line[0] + line[1] * v;
      const cut = (y0 - line[0]) / line[1], cut2 = (y1 - line[0]) / line[1];
      if (line[1] > 0) { a = Math.max(a, cut); b = Math.min(b, cut2); } else if (line[1] < 0) { b = Math.min(b, cut); a = Math.max(a, cut2); }
      if (b > a) el('path', { class: 'line', d: `M${X(a)},${Y(at(a))}L${X(b)},${Y(at(b))}`, style: `stroke:${lineColor}` }, svg);
    }
    const ring = el('circle', { r: 6.5, fill: 'none', style: 'stroke:var(--color-ink);stroke-width:1.5', visibility: 'hidden' }, svg);
    const hit = el('rect', { x: m.l, y: m.t, width: Math.max(0, W - m.l - m.r), height: Math.max(0, H - m.t - m.b), fill: 'transparent' }, svg);
    const tip = tooltip(container);
    scrub(hit, (ev) => {
      const r = svg.getBoundingClientRect(), px = ((ev.clientX - r.left) / r.width) * W, py = ((ev.clientY - r.top) / r.height) * H;
      const p = points.reduce((q, z) => (Math.hypot(X(z.x) - px, Y(z.y) - py) < Math.hypot(X(q.x) - px, Y(q.y) - py) ? z : q));
      ring.setAttribute('cx', X(p.x)); ring.setAttribute('cy', Y(p.y)); ring.setAttribute('visibility', 'visible');
      tip.replaceChildren(h('div', { class: 't' }, p.title), ...p.rows.map(([k, v]) => h('div', { class: 'row' }, h('span', {}, k), h('span', {}, v))));
      placeTip(container, tip, (X(p.x) / W) * r.width, ev.clientY - r.top);
    }, () => { tip.hidden = true; ring.setAttribute('visibility', 'hidden'); });
    container.prepend(svg);
  };
  observe(container, draw);
}

// Inline sparkline (no axes, no grid). With `xs` and `span` each point sits at its own time in the trading day;
// `base` draws a dashed line at that level (the previous close).
export function sparkline(container, values, color = 'var(--color-cool)', { xs, span, base } = {}) {
  container.replaceChildren();
  const pts = values.filter((v) => v !== null && v !== undefined);
  if (pts.length < 2) return;
  const W = 200, H = 32;
  const all = base == null ? pts : [...pts, base], lo = Math.min(...all), hi = Math.max(...all);
  const X = (i) => (xs && span ? ((xs[i] - span[0]) / (span[1] - span[0] || 1)) * W : (i / (pts.length - 1)) * W), Y = (v) => H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 4);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, container);
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  if (base != null) el('line', { x1: 0, x2: W, y1: Y(base).toFixed(1), y2: Y(base).toFixed(1), style: 'stroke:var(--color-muted);stroke-width:1;stroke-dasharray:2 3;opacity:0.6', 'vector-effect': 'non-scaling-stroke' }, svg);
  el('path', { d, fill: 'none', style: `stroke:${color};stroke-width:1.5`, 'vector-effect': 'non-scaling-stroke' }, svg);
}

export function empty(msg, detail) {
  return h('div', { class: 'state-msg' }, h('strong', {}, msg), detail ? h('span', {}, detail) : null);
}

// ---------------------------------------------------------------------------
// Sankey: nodes [{id, name, col, cls}], links [{source, target, value, cls}]
// ---------------------------------------------------------------------------
export function sankey(container, cfg) {
  const { nodes, links, fmt = fmtDefault, height = 520, label } = cfg;
  container.replaceChildren();
  container.setAttribute('role', 'img');
  if (label) container.setAttribute('aria-label', label);
  const draw = () => {
    [...container.querySelectorAll('svg')].forEach((s) => s.remove());
    const W = Math.max(560, container.clientWidth || 900), H = height;
    const cols = Math.max(...nodes.map((n) => n.col)) + 1;
    const nodeW = 12, padY = 10, labelW = 150;
    const byId = Object.fromEntries(nodes.map((n) => [n.id, { ...n, in: 0, out: 0 }]));
    for (const l of links) { byId[l.source].out += l.value; byId[l.target].in += l.value; }
    for (const n of Object.values(byId)) n.v = Math.max(n.in, n.out);
    const colNodes = Array.from({ length: cols }, (_, c) => Object.values(byId).filter((n) => n.col === c && n.v > 0));
    const k = Math.min(...colNodes.map((ns) => (H - padY * (ns.length - 1) - 20) / (ns.reduce((a, n) => a + n.v, 0) || 1)));
    const xOf = (c) => labelW + (c / (cols - 1)) * (W - 2 * labelW - nodeW);
    colNodes.forEach((ns, c) => {
      const tot = ns.reduce((a, n) => a + n.v * k, 0) + padY * (ns.length - 1);
      let y = (H - tot) / 2;
      for (const n of ns) { n.x = xOf(c); n.y = y; n.h = Math.max(1, n.v * k); y += n.h + padY; n.oy = n.y; n.iy = n.y; }
    });
    const svg = el('svg', { class: 'sankey', viewBox: `0 0 ${W} ${H}`, width: '100%', height: H });
    const lg = el('g', {}, svg);
    const tip = tooltip(container);
    const sorted = [...links].sort((a, b) => byId[a.source].col - byId[b.source].col || byId[a.target].y - byId[b.target].y);
    for (const l of sorted) {
      const s = byId[l.source], t = byId[l.target];
      if (!s.h || !t.h || l.value <= 0) continue;
      const w = l.value * k;
      const y0 = s.oy + w / 2, y1 = t.iy + w / 2;
      s.oy += w; t.iy += w;
      const x0 = s.x + nodeW, x1 = t.x, xm = (x0 + x1) / 2;
      const p = el('path', { class: `link ${l.cls || 'mix'}`, d: `M${x0},${y0}C${xm},${y0} ${xm},${y1} ${x1},${y1}`, 'stroke-width': Math.max(1, w) }, lg);
      p.addEventListener('pointerdown', (ev) => p.dispatchEvent(new PointerEvent('pointermove', ev)));
      p.addEventListener('pointermove', (ev) => {
        const r = container.getBoundingClientRect();
        tip.replaceChildren(h('div', { class: 't' }, `${s.name} to ${t.name}`), h('div', { class: 'row' }, h('span', {}, 'Flow'), h('span', {}, fmt(l.value))));
        placeTip(container, tip, ev.clientX - r.left, ev.clientY - r.top);
      });
      p.addEventListener('pointerleave', () => { tip.hidden = true; });
    }
    const ng = el('g', {}, svg);
    for (const n of Object.values(byId)) {
      if (!n.h) continue;
      const g = el('g', { class: `node ${n.cls || ''}` }, ng);
      el('rect', { x: n.x, y: n.y, width: nodeW, height: n.h, rx: 2 }, g);
      const left = n.col === 0;
      const tx = el('text', { x: left ? n.x - 8 : n.x + nodeW + 8, y: n.y + n.h / 2 + 4, 'text-anchor': left ? 'end' : 'start' }, g);
      el('tspan', {}, tx).textContent = n.name + ' ';
      el('tspan', { class: 'v' }, tx).textContent = fmt(n.v);
    }
    container.prepend(svg);
  };
  observe(container, draw);
}

// Hovering (or tapping) a legend entry fades every other series in the same panel.
export function legendHighlight(scope) {
  // hover or tap a legend entry or a line's end label: that series stays, the rest fade
  const SEL = '.legend li[data-name], svg .end-label[data-name]';
  const set = (t) => {
    const panel = t?.closest('.panel');
    if (!panel) return;
    const name = t.dataset.name;
    panel.classList.add('hl');
    panel.querySelectorAll('svg [data-name], .legend li[data-name]').forEach((e) => e.classList.toggle('on', e.dataset.name === name));
  };
  const clear = (panel) => { panel?.classList.remove('hl'); panel?.querySelectorAll('.on').forEach((e) => e.classList.remove('on')); };
  scope.addEventListener('mouseover', (e) => { const t = e.target.closest(SEL); if (t) set(t); });
  scope.addEventListener('mouseout', (e) => { const t = e.target.closest(SEL); if (t && !t.contains(e.relatedTarget)) clear(t.closest('.panel')); });
  scope.addEventListener('click', (e) => { const t = e.target.closest(SEL); if (!t) return; const p = t.closest('.panel'); if (t.classList.contains('on') && p.classList.contains('hl')) clear(p); else set(t); });
}

// Count a reading up from zero to its value once, keeping its prefix and suffix ("$38.2B").
export function countUp(node, ms = 900) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const txt = node.textContent;
  const m = /^([^\d\-−]*)([\d,]+(?:\.\d+)?)(.*)$/.exec(txt);
  if (!m) return;
  const target = parseFloat(m[2].replace(/,/g, '')), dec = (m[2].split('.')[1] || '').length, comma = m[2].includes(',');
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms), e = 1 - (1 - k) ** 3;
    const v = (target * e).toFixed(dec);
    node.textContent = m[1] + (comma ? Number(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : v) + m[3];
    if (k < 1) requestAnimationFrame(step); else node.textContent = txt;
  };
  requestAnimationFrame(step);
}
