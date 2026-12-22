// Heatmap treemap: tile area = size, tile colour = move. Plain HTML tiles, so text stays crisp.
// Layout: squarified treemap (Bruls, Huizing and van Wijk), with an optional first level of groups.
import { h } from './charts.js';

function worst(row, w) {
  const s = row.reduce((a, r) => a + r.a, 0);
  let mx = 0, mn = Infinity;
  for (const r of row) { mx = Math.max(mx, r.a); mn = Math.min(mn, r.a); }
  return Math.max((w * w * mx) / (s * s), (s * s) / (w * w * mn));
}

// items: [{v, ...}], v > 0. Returns items with x, y, w, h inside the box.
export function squarify(items, x, y, w, hgt, sort = true) {
  const tot = items.reduce((a, d) => a + d.v, 0);
  if (!tot || w <= 0 || hgt <= 0) return [];
  const list = (sort ? [...items].sort((a, b) => b.v - a.v) : [...items]).map((d) => ({ d, a: (d.v / tot) * w * hgt }));
  const out = [];
  let row = [];
  const lay = (row) => {
    const s = row.reduce((a, r) => a + r.a, 0);
    if (w >= hgt) { // column on the left
      const cw = s / hgt; let yy = y;
      for (const r of row) { const rh = r.a / cw; out.push({ ...r.d, x, y: yy, w: cw, h: rh }); yy += rh; }
      x += cw; w -= cw;
    } else { // row on top
      const rh = s / w; let xx = x;
      for (const r of row) { const rw = r.a / rh; out.push({ ...r.d, x: xx, y, w: rw, h: rh }); xx += rw; }
      y += rh; hgt -= rh;
    }
  };
  for (const r of list) {
    const side = Math.min(w, hgt);
    if (!row.length || worst([...row, r], side) <= worst(row, side)) row.push(r);
    else { lay(row); row = [r]; }
  }
  if (row.length) lay(row);
  return out;
}

// diverging colour: -1..1 -> red ... neutral ... green; fixed (theme-independent) so white text always reads
export function heatColor(t) {
  if (t == null || !isFinite(t)) return 'var(--hm-na)';
  const k = Math.min(1, Math.abs(t));
  const p = Math.round(Math.pow(k, 0.8) * 100);
  return `color-mix(in oklab, ${t >= 0 ? 'var(--hm-pos)' : 'var(--hm-neg)'} ${p}%, var(--hm-mid))`;
}

// cfg: {items:[{id,label,sub,v,c,tip:[[k,v]...],group}], groups:bool, cap, fmt, sort, aspect, height (px, fixed), label}
export function treemap(cfg) {
  const { items, cap, fmt, sort = true, groups = false, label = 'Heatmap' } = cfg;
  const box = h('div', { class: 'treemap', role: 'img', 'aria-label': label });
  const tip = h('div', { class: 'tooltip tm-tip', hidden: true });
  const wrap = h('div', { class: 'treemap-wrap has-tip' }, box, tip);

  const tile = (d, x, y, w, hh) => {
    const big = w > 74 && hh > 46, mid = w > 40 && hh > 26;
    const el = h('div', {
      class: `tm-tile${big ? ' big' : mid ? ' mid' : ' tiny'}`, tabindex: '0',
      style: `left:${x}px;top:${y}px;width:${w}px;height:${hh}px;background:${heatColor(d.c == null ? null : d.c / cap)}`,
      'aria-label': `${d.label}${d.sub ? `, ${d.sub}` : ''}: ${d.c == null ? 'no data' : fmt(d.c)}`,
    },
    mid ? h('span', { class: 'tm-l', style: big ? `font-size:${Math.round(Math.max(12, Math.min(26, Math.sqrt(w * hh) / 6.5)))}px` : null }, d.label) : null,
    mid ? h('span', { class: 'tm-v' }, d.c == null ? 'n/a' : fmt(d.c)) : null,
    big && d.sub ? h('span', { class: 'tm-s' }, d.sub) : null);
    const show = (ev) => {
      tip.replaceChildren(h('div', { class: 't' }, d.label + (d.sub ? ` · ${d.sub}` : '')),
        ...(d.tip || []).map(([k, v]) => h('div', { class: 'row' }, h('span', {}, k), h('span', {}, v))));
      const r = wrap.getBoundingClientRect();
      const px = ev.clientX ?? (r.left + x + w / 2), py = ev.clientY ?? (r.top + y + hh / 2);
      tip.hidden = false;
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let lx = px - r.left + 14; if (lx + tw > r.width) lx = Math.max(0, px - r.left - tw - 14);
      let ly = py - r.top + 14; if (ly + th > r.height) ly = Math.max(0, py - r.top - th - 14);
      tip.style.left = `${lx}px`; tip.style.top = `${ly}px`;
    };
    el.addEventListener('pointermove', show);
    el.addEventListener('pointerdown', show);
    el.addEventListener('focus', show);
    el.addEventListener('pointerleave', () => { tip.hidden = true; });
    el.addEventListener('blur', () => { tip.hidden = true; });
    return el;
  };

  const draw = () => {
    const W = box.clientWidth;
    if (!W) return;
    const H = cfg.height ?? Math.round(Math.max(320, Math.min(W * (W < 640 ? 1.35 : (cfg.aspect ?? 0.6)), 760)));
    box.style.height = `${H}px`;
    if (cfg.height) box.style.minHeight = '0';
    const kids = [];
    const pos = items.filter((d) => d.v > 0);
    if (groups) {
      const g = new Map();
      for (const d of pos) { if (!g.has(d.group)) g.set(d.group, []); g.get(d.group).push(d); }
      const gs = [...g].map(([name, list]) => ({ name, list, v: list.reduce((a, d) => a + d.v, 0) }));
      for (const G of squarify(gs, 0, 0, W, H)) {
        const head = G.w > 60 && G.h > 60 ? 18 : 0;
        kids.push(h('div', { class: 'tm-group', style: `left:${G.x}px;top:${G.y}px;width:${G.w}px;height:${G.h}px` },
          head ? h('span', { class: 'tm-gl' }, G.name) : null));
        for (const d of squarify(G.list, G.x + 1, G.y + head + 1, G.w - 2, G.h - head - 2)) kids.push(tile(d, d.x, d.y, d.w, d.h));
      }
    } else {
      for (const d of squarify(pos, 0, 0, W, H, sort)) kids.push(tile(d, d.x, d.y, d.w, d.h));
    }
    box.replaceChildren(...kids);
  };
  let lastW = 0;
  const ro = new ResizeObserver(() => { if (box.clientWidth !== lastW) { lastW = box.clientWidth; tip.hidden = true; draw(); } });
  ro.observe(box);
  return wrap;
}

// colour key: a gradient bar with the cap at both ends
export function heatKey(cap, fmt, negLabel, posLabel) {
  return h('div', { class: 'tm-key' },
    h('span', {}, negLabel), h('span', { class: 'tm-bar' },
      ...[-1, -0.5, 0, 0.5, 1].map((t) => h('span', { style: `background:${heatColor(t)}` }, t === 0 ? '0' : fmt(t * cap)))),
    h('span', {}, posLabel));
}
