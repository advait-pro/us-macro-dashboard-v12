// A zoomable world map drawn on canvas: sharp coastlines at any zoom, sea lanes with ships sailing along them,
// port badges by what each port handles, chokepoints, and live ships where an open feed exists.
import { h } from './charts.js';
import { load } from './data.js';

const DPR = () => Math.min(3, window.devicePixelRatio || 1);
const RAD = Math.PI / 180;
// Natural Earth projection, 1000 units wide: the same one scripts/transport.py uses for ports
const PR = (lo, la) => { const x = lo * RAD, p = la * RAD, q = p * p; return [x * (0.8707 - 0.131979 * q + q ** 4 * (-0.013791 + q * (0.003971 - 0.001529 * q))), p * (1.007226 + q * (0.015085 + q ** 3 * (-0.044475 + 0.028874 * q - 0.005916 * q * q)))]; };
const SC = 1000 / (2 * PR(180, 0)[0]), TOP = PR(0, 84)[1], HT = 445;
export const proj = (lo, la) => { const [x, y] = PR(lo, la); return [500 + x * SC, (TOP - y) * SC]; };
const nm = (a, b) => { const d = (b[0] - a[0]) * RAD, p = a[1] * RAD, q = b[1] * RAD; return 6880.13 * Math.asin(Math.sqrt(Math.min(1, Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(d / 2) ** 2))); };

// ---------------------------------------------------------------- shapes
const geo = {};
async function shapes(res) {
  if (geo[res]) return geo[res];
  const d = await load(`geo/${res}.json`), [sx, sy] = d.scale, [tx, ty] = d.translate;
  // x is linear in longitude in this projection, so a shape that crosses the date line is drawn whole on both edges and clipped
  const FULL = 1000, P = (lo, la) => { const [x, y] = proj(0, la), e = proj(180, la)[0] - x; return [x + (lo / 180) * e, y]; };
  const turn = (a) => { let k = 0; return a.map((p, i) => { if (i) { const g = p[0] - a[i - 1][0]; if (g > 180) k -= 360; else if (g < -180) k += 360; } return [p[0] + k, p[1]]; }); };
  const arcs = d.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
  const uses = new Array(arcs.length).fill(0), out = { land: [], lines: [] };
  const grow = (b, q) => { b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); };
  const trace = (pts, path, b, close) => { // returns the box of the main copy
    const lo = pts.reduce((m, q) => Math.min(m, q[0]), 1e9), hi = pts.reduce((m, q) => Math.max(m, q[0]), -1e9), main = [1e9, 1e9, -1e9, -1e9];
    for (const k of [0, lo < -180 ? 360 : null, hi > 180 ? -360 : null]) {
      if (k === null || hi + k <= -180 || lo + k >= 180) continue; // that copy is off the map
      const one = [1e9, 1e9, -1e9, -1e9];
      pts.forEach((q, i) => { const c = P(q[0] + k, q[1]); if (i) path.lineTo(...c); else path.moveTo(...c); const v = [Math.max(0, Math.min(FULL, c[0])), c[1]]; grow(b, v); grow(one, v); });
      if (close) path.closePath();
      if (one[2] - one[0] > main[2] - main[0]) main.splice(0, 4, ...one);
    }
    return main;
  };
  for (const [id, name, polys] of d.shapes) {
    const path = new Path2D(), b = [1e9, 1e9, -1e9, -1e9]; let big = 0, mid = null;
    for (const poly of polys) for (const ring of poly) {
      const pts = [];
      for (const i of ring) { const k = i < 0 ? ~i : i, a = i < 0 ? arcs[k].slice().reverse() : arcs[k]; uses[k]++; for (let j = pts.length ? 1 : 0; j < a.length; j++) pts.push(a[j]); }
      const m = trace(turn(pts), path, b, true), sz = (m[2] - m[0]) * (m[3] - m[1]);
      if (sz > big) { big = sz; mid = [(m[0] + m[2]) / 2, (m[1] + m[3]) / 2, m[2] - m[0]]; }
    }
    out.land.push({ id, name, path, b, mid });
  }
  arcs.forEach((a, i) => { const path = new Path2D(), b = [1e9, 1e9, -1e9, -1e9]; trace(turn(a), path, b, false); out.lines.push({ path, b, border: uses[i] > 1 }); }); // each line once, so shared borders are not drawn twice
  return (geo[res] = out);
}

// ---------------------------------------------------------------- drawings, each made once and scaled
const mem = new Map();
const pic = (key, w, ht, fn) => { if (!mem.has(key)) { const c = document.createElement('canvas'); c.width = w * 3; c.height = ht * 3; const x = c.getContext('2d'); x.scale(3, 3); fn(x); mem.set(key, c); } return mem.get(key); };
const box = (x, a, b, w, ht, f) => { x.fillStyle = f; x.fillRect(a, b, w, ht); };
const hull = (x, f, deck) => { // seen from above, bow to the right; 48 by 14
  for (const [c, i] of [['rgba(255,255,255,.95)', 0], [f, 0.7], [deck, 2.6]]) { x.fillStyle = c; x.beginPath(); x.moveTo(2 + i, i); x.lineTo(38 - i * 0.3, i); x.quadraticCurveTo(45 - i, 2.5 + i * 0.5, 48 - i * 1.6, 7); x.quadraticCurveTo(45 - i, 11.5 - i * 0.5, 38 - i * 0.3, 14 - i); x.lineTo(2 + i, 14 - i); x.quadraticCurveTo(i, 7, 2 + i, i); x.fill(); }
};
const BOXES = ['#d9483b', '#2f6fb5', '#e0a32e', '#3b9a5f', '#8a5bb0', '#e8e4da'];
const SHIP = {
  container: (x) => { hull(x, '#23395d', '#3a5480'); for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) box(x, 9 + i * 5, 3.2 + j * 2.6, 4.4, 2.2, BOXES[(i * 5 + j * 2 + i * j) % 6]); box(x, 4, 3, 3.4, 8, '#f4f2ec'); },
  tanker: (x) => { hull(x, '#a8321f', '#c9573f'); box(x, 11, 6.3, 27, 1.4, '#f0ddd6'); for (let i = 0; i < 4; i++) { box(x, 14 + i * 6, 3.6, 0.9, 6.8, '#f0ddd6'); } box(x, 4, 3, 4.4, 8, '#f4f2ec'); },
  gas: (x) => { hull(x, '#5b3f8c', '#7a5fae'); for (let i = 0; i < 4; i++) { x.fillStyle = '#f7f3ea'; x.beginPath(); x.arc(15 + i * 7.2, 7, 3.3, 0, 7); x.fill(); x.fillStyle = 'rgba(0,0,0,.16)'; x.beginPath(); x.arc(15 + i * 7.2, 7, 1.1, 0, 7); x.fill(); } box(x, 4, 3, 4.4, 8, '#f4f2ec'); },
  dry_bulk: (x) => { hull(x, '#7a5a12', '#b38a2c'); for (let i = 0; i < 5; i++) { box(x, 11 + i * 5.6, 3.8, 4.2, 6.4, '#efe3bd'); box(x, 13 + i * 5.6, 3.8, 0.5, 6.4, '#9c7a26'); } box(x, 4, 3, 4.4, 8, '#f4f2ec'); },
  cargo: (x) => { hull(x, '#2d5d62', '#4c868c'); for (let i = 0; i < 3; i++) box(x, 12 + i * 8.6, 3.8, 7, 6.4, '#d9e7e6'); box(x, 4, 3, 4.6, 8, '#f4f2ec'); },
  ferry: (x) => { hull(x, '#45679a', '#f4f6fa'); box(x, 9, 4, 24, 6, '#b9c9e2'); box(x, 35, 4.5, 3, 5, '#45679a'); },
  other: (x) => { hull(x, '#5c6570', '#8d96a1'); box(x, 9, 4, 8, 6, '#f4f2ec'); },
};
export const ship = (k) => pic(`s${k}`, 48, 14, SHIP[k] || SHIP.other);
const GLYPH = { // 20 by 20, white on a coloured badge
  container: ['#2f5fa8', (x) => { x.lineWidth = 1.5; x.beginPath(); x.moveTo(6, 16); x.lineTo(6, 5); x.moveTo(10.5, 16); x.lineTo(10.5, 5); x.moveTo(3.5, 5); x.lineTo(17, 5); x.moveTo(14.5, 5); x.lineTo(14.5, 9); x.stroke(); x.fillRect(12.2, 9, 4.8, 3); x.fillRect(12.2, 13, 4.8, 3); }],
  tanker: ['#b5402c', (x) => { x.beginPath(); x.moveTo(10, 3.5); x.bezierCurveTo(13, 8, 15, 10, 15, 12.6); x.arc(10, 12.6, 5, 0, Math.PI); x.bezierCurveTo(5, 10, 7, 8, 10, 3.5); x.fill(); }],
  dry_bulk: ['#94701a', (x) => { x.beginPath(); x.moveTo(3, 15.5); x.lineTo(8, 6.5); x.lineTo(11.3, 12); x.lineTo(13, 9.6); x.lineTo(17, 15.5); x.fill(); }],
  general_cargo: ['#3d6f73', (x) => { x.lineWidth = 1.5; x.strokeRect(4.5, 6, 11, 9); x.beginPath(); x.moveTo(4.5, 10); x.lineTo(15.5, 10); x.moveTo(10, 6); x.lineTo(10, 10); x.stroke(); }],
  roro: ['#6b56a3', (x) => { x.beginPath(); x.moveTo(3.5, 13.5); x.lineTo(3.5, 10.3); x.lineTo(6, 9.8); x.lineTo(7.8, 6.6); x.lineTo(13, 6.6); x.lineTo(15, 9.8); x.lineTo(16.5, 10.3); x.lineTo(16.5, 13.5); x.fill(); x.beginPath(); x.arc(6.7, 13.8, 1.7, 0, 7); x.arc(13.3, 13.8, 1.7, 0, 7); x.fill(); }],
};
export const badge = (k) => pic(`b${k}`, 20, 20, (x) => { const [c, f] = GLYPH[k]; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(0, 0, 20, 20, 6); x.fill(); x.fillStyle = c; x.beginPath(); x.roundRect(1.2, 1.2, 17.6, 17.6, 5); x.fill(); x.fillStyle = x.strokeStyle = '#fff'; x.lineCap = x.lineJoin = 'round'; f(x); });
export const icon = (src, w) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); c.style.cssText = `width:${w}px;height:${Math.round((w * src.height) / src.width)}px`; c.setAttribute('aria-hidden', 'true'); return c; };

const SEAS = [['Pacific Ocean', -145, 8], ['Atlantic Ocean', -42, 28], ['Indian Ocean', 78, -20], ['South Atlantic', -14, -28], ['South Pacific', -118, -30], ['Arabian Sea', 64, 15], ['Bay of Bengal', 88.5, 13.5], ['South China Sea', 114, 13.5], ['Mediterranean Sea', 18.5, 34.2], ['Red Sea', 37.6, 21], ['Persian Gulf', 51.6, 27.4], ['Black Sea', 34.5, 43.2], ['Baltic Sea', 19.5, 57.2], ['North Sea', 3.2, 56.2], ['Caribbean Sea', -75.5, 14.6], ['Gulf of Mexico', -90.5, 25.3], ['Gulf of Aden', 48, 12.4], ['East China Sea', 125.3, 29.2], ['Java Sea', 111, -5]];

/* opts: { lanes: [{ id, type, pts }], ports(), chokes(), flow(lane) ships to draw, laneOn(lane), laneShown(lane), sel(), onPick(sel), tip(kind, id) -> [title, rows], label } */
export function shipMap(opts) {
  const base = h('canvas', { class: 'sm-base', 'aria-hidden': 'true' }), over = h('canvas', { class: 'sm-over', 'aria-hidden': 'true' }), top = h('canvas', { class: 'sm-top', tabindex: '0', role: 'img', 'aria-label': opts.label }), tip = h('div', { class: 'tooltip', hidden: true }), hint = h('div', { class: 'sm-hint', hidden: true }, 'Hold Ctrl or ⌘ and scroll to zoom');
  const btn = (t, l, f) => h('button', { type: 'button', 'aria-label': l, title: l, onclick: f }, t);
  const play = btn('❚❚', 'Stop the ships', () => { moving = !moving; sync(); wake(); });
  const root = h('div', { class: 'shipmap' }, base, top, over, h('div', { class: 'sm-btns' }, btn('+', 'Zoom in', () => zoomBy(1.8)), btn('−', 'Zoom out', () => zoomBy(1 / 1.8)), btn('⤢', 'Whole world', () => home(true)), play), tip, hint);
  let W = 0, H = 0, S = 1, cx = 500, cy = 200, minS = 1, res = '50m', land = null, moving = !matchMedia('(prefers-reduced-motion: reduce)').matches, seen = true, raf = 0, last = 0, dirty = true, hits = [], C = {}, live = [], placed = false, fly = null, hintT = 0;
  const sync = () => { play.textContent = moving ? '❚❚' : '▶'; play.title = moving ? 'Stop the ships' : 'Start the ships'; play.setAttribute('aria-label', play.title); };
  sync();
  const zoom = () => S / minS;
  const css = () => { const g = getComputedStyle(root); C = Object.fromEntries(['sea', 'land', 'edge', 'coast', 'grid', 'seatext', 'ink', 'muted', 'halo', 'pick', 'up', 'down', 'flat', 'container', 'tanker', 'gas', 'bulk'].map((k) => [k, g.getPropertyValue(`--m-${k}`).trim()])); C.font = getComputedStyle(document.body).fontFamily; };
  const X = (x) => (x - cx) * S + W / 2, Y = (y) => (y - cy) * S + H / 2;
  const clampView = () => {
    S = Math.max(minS, Math.min(90 * Math.max(1, minS), S));
    const hx = W / 2 / S, hy = H / 2 / S;
    cx = hx * 2 >= 1000 ? 500 : Math.max(hx, Math.min(1000 - hx, cx)); cy = hy * 2 >= HT ? HT / 2 - 12 : Math.max(hy - 8, Math.min(HT - hy, cy));
    top.style.touchAction = zoom() > 1.05 ? 'none' : 'pan-y';
  };
  const visible = (b) => X(b[2]) > 0 && X(b[0]) < W && Y(b[3]) > 0 && Y(b[1]) < H;

  // lanes: each edge cut into short steps so it bends with the projection
  const lanes = opts.lanes.map((l) => {
    const segs = [[]], line = []; let total = 0, prev = null;
    l.pts.forEach((p, i) => {
      if (!i) { prev = p; line.push([p, 0]); return; }
      const d = nm(prev, p), n = Math.max(1, Math.ceil(d / 90));
      for (let k = 1; k <= n; k++) line.push([[prev[0] + ((p[0] - prev[0]) * k) / n, prev[1] + ((p[1] - prev[1]) * k) / n], total + (d * k) / n]);
      total += d; prev = p;
    });
    const wrap = (lo) => ((((lo + 180) % 360) + 360) % 360) - 180;
    const pts = line.map(([p, d]) => { const lo = wrap(p[0]); return { d, xy: proj(lo, p[1]), lo }; });
    pts.forEach((p, i) => { if (i && Math.abs(p.lo - pts[i - 1].lo) > 180) segs.push([]); segs[segs.length - 1].push(p); });
    return { ...l, pts, segs, total, at: Math.random() * total };
  });
  const along = (l, d) => { // where a ship d miles into the lane is, and which way it points
    const p = l.pts; let a = 0, b = p.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (p[m].d <= d) a = m; else b = m; }
    if (Math.abs(p[a].lo - p[b].lo) > 180) return null;
    const f = (d - p[a].d) / (p[b].d - p[a].d || 1); return [p[a].xy[0] + (p[b].xy[0] - p[a].xy[0]) * f, p[a].xy[1] + (p[b].xy[1] - p[a].xy[1]) * f];
  };

  const text = (g, s, x, y, o = {}) => { g.font = `${o.w || 500} ${o.size || 11}px ${C.font}`; g.textAlign = o.align || 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = C.halo; if (!o.bare) g.strokeText(s, x, y); g.fillStyle = o.color || C.ink; g.fillText(s, x, y); };
  function drawBase() {
    const r = DPR(), z = zoom(); let g = base.getContext('2d');
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = C.sea; g.fillRect(0, 0, W, H);
    g.setTransform(r * S, 0, 0, r * S, r * (W / 2 - cx * S), r * (H / 2 - cy * S));
    g.strokeStyle = C.grid; g.lineWidth = 0.6 / S;
    const step = z > 12 ? 2 : z > 5 ? 5 : z > 2 ? 10 : 30;
    g.beginPath();
    for (let lo = -180; lo <= 180; lo += step) for (let la = -60; la <= 80; la += 5) { const p = proj(lo, la); if (la === -60) g.moveTo(...p); else g.lineTo(...p); }
    for (let la = -60; la <= 80; la += step) { g.moveTo(...proj(-180, la)); g.lineTo(...proj(180, la)); }
    g.stroke();
    if (land) {
      let edge = false; // clip to the map's outline only when it is in view; past 84 degrees north the projection folds back on itself
      for (let la = -62; la <= 84 && !edge; la += 2) { const [e, y] = proj(180, la); edge = Y(y) > -40 && Y(y) < H + 40 && (X(e) < W || X(1000 - e) > 0); }
      g.save(); g.beginPath(); if (edge) for (let la = -62; la <= 84; la += 2) g.lineTo(...proj(-180, la)); if (edge) for (let la = 84; la >= -62; la -= 2) g.lineTo(...proj(180, la)); if (edge) g.clip();
      const s = opts.sel();
      for (const c of land.land) if (visible(c.b)) { g.fillStyle = c.id && s === `n${c.id}` ? C.pick : C.land; g.fill(c.path, 'evenodd'); }
      for (const [border, col, w] of [[true, C.edge, 0.7], [false, C.coast, 0.8]]) { g.strokeStyle = col; g.lineWidth = w / S; g.lineJoin = 'round'; for (const l of land.lines) if (l.border === border && visible(l.b)) g.stroke(l.path); }
      g.restore();
    }
    g.setTransform(r, 0, 0, r, 0, 0);
    const used = [], fits = (x, y, w, t) => x > 2 && x + w < W - 2 && y > 2 && y + t < H - 2 && !used.some((b) => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + t > b[1]), wide = (s, size, w = 500) => { g.font = `${w} ${size}px ${C.font}`; return g.measureText(s).width; };
    hits = [];
    // lanes
    const shown = lanes.filter((l) => opts.laneShown(l)), any = shown.some((l) => opts.laneOn(l));
    for (const l of shown.slice().sort((a, b) => opts.laneOn(a) - opts.laneOn(b))) {
      const on = opts.laneOn(l); g.strokeStyle = C[l.type === 'dry_bulk' ? 'bulk' : l.type]; g.globalAlpha = on ? 0.95 : any ? 0.22 : 0.5; g.lineWidth = on ? 2.6 : 1.3; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); for (const s of l.segs) s.forEach((p, i) => { if (i) g.lineTo(X(p.xy[0]), Y(p.xy[1])); else g.moveTo(X(p.xy[0]), Y(p.xy[1])); }); g.stroke();
    }
    g.globalAlpha = 1;
    // chokepoints first: they keep their place, ports fit around them
    const cs = opts.chokes().map((c) => ({ ...c, x: X(c.xy[0]), y: Y(c.xy[1]) })).filter((c) => c.x > -20 && c.x < W + 20 && c.y > -20 && c.y < H + 20);
    for (const c of cs) { c.r = Math.min(13, 4.5 + Math.sqrt(c.v) / 6 + Math.min(3, (z - 1) * 0.5)); used.push([c.x - c.r, c.y - c.r, c.r * 2, c.r * 2]); hits.push({ s: `c${c.id}`, x: c.x, y: c.y, r: c.r + 4 }); }
    const later = [];
    cs.sort((a, b) => b.on - a.on || b.main - a.main || b.v - a.v).forEach((c) => {
      if (!c.on && !c.main && z < 2.2) return;
      const w = Math.max(wide(c.name, 11.5, 600), wide(c.sub, 10.5)) + 6, t = 28;
      const spot = [[c.x + c.r + 5, c.y - t / 2], [c.x - c.r - 5 - w, c.y - t / 2], [c.x - w / 2, c.y + c.r + 3], [c.x - w / 2, c.y - c.r - 3 - t]].find(([x, y]) => fits(x, y, w, t));
      if (spot) { used.push([...spot, w, t]); later.push(() => { text(g, c.name, spot[0], spot[1] + 8, { w: 600, size: 11.5 }); text(g, c.sub, spot[0], spot[1] + 21, { size: 10.5, color: C[c.tone] }); }); }
    });
    // ports: badges for the busiest that fit, dots for the rest
    const list = opts.ports(), most = W < 600 ? 14 : 34, room = Math.min(live.length ? 60 : 260, Math.round(most * z ** 1.1)); let shownBadges = 0;
    list.forEach((p, i) => {
      const x = X(p.x), y = Y(p.y); if (x < -10 || x > W + 10 || y < -10 || y > H + 10) return;
      const q = Math.round(Math.min(24, 12 + 6 * Math.sqrt(p.v / list[0].v) + Math.min(6, z * 0.5)));
      if (p.on || (shownBadges < room && !used.some((b) => x - q / 2 < b[0] + b[2] && x + q / 2 > b[0] && y - q / 2 < b[1] + b[3] && y + q / 2 > b[1]))) {
        shownBadges++; used.push([x - q / 2, y - q / 2, q, q]); hits.push({ s: `p${p.id}`, x, y, r: q / 2 + 2 });
        later.push(() => { g.drawImage(badge(p.kind), x - q / 2, y - q / 2, q, q); if (p.on) { g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.roundRect(x - q / 2 - 2, y - q / 2 - 2, q + 4, q + 4, 7); g.stroke(); } });
        if (p.on || z > 2.6) { const w = wide(p.name, 11) + 4, s = [[x + q / 2 + 3, y - 7], [x - q / 2 - 3 - w, y - 7], [x - w / 2, y + q / 2 + 1]].find(([a, b]) => fits(a, b, w, 14)); if (s) { used.push([...s, w, 14]); later.push(() => text(g, p.name, s[0], s[1] + 7)); } }
      } else if (i < 60 * z ** 1.5) { hits.push({ s: `p${p.id}`, x, y, r: 5, low: true }); g.fillStyle = C.muted; g.globalAlpha = 0.65; g.beginPath(); g.arc(x, y, z > 4 ? 2.6 : 1.7, 0, 7); g.fill(); g.globalAlpha = 1; }
    });
    // names of seas and countries, only where nothing else is
    for (const [s, lo, la] of SEAS) { const p = proj(lo, la), x = X(p[0]), y = Y(p[1]), sz = s.endsWith('Ocean') ? 13 : 11, w = wide(s, sz, 'italic 500'); if ((s.endsWith('Ocean') || z > 2) && fits(x - w / 2, y - 7, w, 14)) { used.push([x - w / 2, y - 7, w, 14]); text(g, s, x, y, { align: 'center', size: sz, w: 'italic 500', color: C.seatext, bare: true }); } }
    if (land && z > 1.9) for (const c of land.land.filter((q) => q.id && q.mid && visible(q.b)).sort((a, b) => b.mid[2] - a.mid[2])) { const w = wide(c.name, 10.5), x = X(c.mid[0]), y = Y(c.mid[1]); if (c.mid[2] * S > w * 1.1 && fits(x - w / 2, y - 7, w, 14)) { used.push([x - w / 2, y - 7, w, 14]); text(g, c.name, x, y, { align: 'center', size: 10.5, color: C.muted, bare: true }); } }
    g = over.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H);
    for (const f of later) f();
    for (const c of cs) { g.save(); g.translate(c.x, c.y); g.rotate(Math.PI / 4); g.fillStyle = C[c.tone]; g.strokeStyle = c.on ? C.ink : '#fff'; g.lineWidth = c.on ? 2.5 : 1.5; const q = c.r * 0.72; g.beginPath(); g.roundRect(-q, -q, q * 2, q * 2, 2); g.fill(); g.stroke(); g.restore(); }
  }

  let sprites = [];
  function drawShips(dt) {
    const r = DPR(), g = top.getContext('2d'), z = zoom(); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); sprites = [];
    const L = Math.min(40, (W < 600 ? 20 : 25) + 5 * Math.log2(Math.max(1, z))), any = lanes.some((l) => opts.laneShown(l) && opts.laneOn(l));
    const put = (k, x, y, a, len, dim, tail) => { g.save(); g.translate(x, y); g.rotate(a); g.globalAlpha = dim ? 0.55 : 1; if (tail) { g.strokeStyle = C.halo; g.globalAlpha *= 0.8; g.lineWidth = 1; g.beginPath(); g.moveTo(-len / 2, -1.5); g.lineTo(-len * 0.95, -3.5); g.moveTo(-len / 2, 1.5); g.lineTo(-len * 0.95, 3.5); g.stroke(); g.globalAlpha = dim ? 0.55 : 1; } g.drawImage(ship(k), -len / 2, -len * 0.146, len, len * 0.292); g.restore(); };
    for (const l of lanes) {
      if (!opts.laneShown(l)) continue;
      const n = opts.flow(l), dim = any && !opts.laneOn(l); l.at = (l.at + dt * 55 / Math.max(1, z * 0.8)) % l.total;
      for (let i = 0; i < n; i++) {
        const back = i % 2 === 1; let d = (l.at + (i * l.total) / n) % l.total; if (back) d = l.total - d;
        const gap = 14 / S * 3, p = along(l, d); if (!p) continue;
        const f = along(l, Math.min(l.total, d + gap * 12)), b = along(l, Math.max(0, d - gap * 12)); if (!f || !b) continue;
        const a = Math.atan2(f[1] - b[1], f[0] - b[0]) + (back ? Math.PI : 0), side = L * 0.2, x = X(p[0]) - Math.sin(a) * side, y = Y(p[1]) + Math.cos(a) * side;
        if (x < -L || x > W + L || y < -L || y > H + L) continue;
        put(l.type, x, y, a, L, dim, moving); sprites.push({ s: `l${l.id}`, x, y, r: L * 0.4 });
      }
    }
    const now = Date.now(), Lv = Math.min(38, 7 + 4.2 * Math.log2(Math.max(1, z)));
    for (const v of live) {
      const h0 = v.t && v.sog > 0.4 && v.sog < 40 && v.cog < 360 ? (Math.min(now - v.t, 6e5) / 36e5) * v.sog : 0, la = v.la + (h0 / 60) * Math.cos(v.cog * RAD), lo = v.lo + ((h0 / 60) * Math.sin(v.cog * RAD)) / Math.cos(v.la * RAD), p = proj(lo, la), x = X(p[0]), y = Y(p[1]);
      if (x < -9 || x > W + 9 || y < -9 || y > H + 9) continue;
      if (v.sog < 0.5) { const q = Math.min(4, 1.2 + 0.5 * Math.log2(Math.max(1, z))); g.globalAlpha = 0.85; g.fillStyle = { tanker: C.tanker, cargo: C.up, ferry: C.container }[v.kind] || C.flat; g.strokeStyle = C.halo; g.lineWidth = 1; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.stroke(); g.globalAlpha = 1; sprites.push({ v, x, y, r: 6 }); continue; }
      const w = v.head < 360 ? v.head : v.cog < 360 ? v.cog : 90;
      put(v.kind, x, y, (w - 90) * RAD, Lv, false, false); sprites.push({ v, x, y, r: Math.max(6, Lv * 0.4) });
    }
  }
  const frame = (t) => {
    raf = 0; if (!root.isConnected) return;
    const dt = Math.min(0.1, (t - last) / 1000 || 0); last = t;
    if (fly) { const f = Math.min(1, (t - fly.t) / 900), e = f < 0.5 ? 2 * f * f : 1 - (2 - 2 * f) ** 2 / 2; S = Math.exp(Math.log(fly.S0) + (Math.log(fly.S1) - Math.log(fly.S0)) * e); const m = Math.abs(fly.S1 - fly.S0) < 1e-6 ? e : (1 / fly.S0 - 1 / S) / (1 / fly.S0 - 1 / fly.S1); cx = fly.x0 + (fly.x1 - fly.x0) * m; cy = fly.y0 + (fly.y1 - fly.y0) * m; dirty = true; if (f === 1) { S = fly.S1; cx = fly.x1; cy = fly.y1; fly = null; } clampView(); }
    if (dirty) { dirty = false; detailCheck(); drawBase(); drawShips(0); }
    if (seen && moving) drawShips(dt);
    if (fly || dirty || (seen && moving && !document.hidden)) raf = requestAnimationFrame(frame);
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  const redraw = () => { dirty = true; wake(); };
  const detailCheck = () => { const want = S > 5 ? '10m' : '50m'; if (geo[want]) land = geo[want]; else if (res !== want) { res = want; shapes(want).then(redraw, () => { res = '50m'; }); } };
  const size = () => {
    const w = root.clientWidth, ht = root.clientHeight; if (!w || !ht) return;
    const z = zoom(), r = DPR(); W = w; H = ht; for (const c of [base, top, over]) { c.width = Math.round(W * r); c.height = Math.round(H * r); }
    minS = Math.min(W / 1000, H / (HT - 20)); if (!placed) { placed = true; home(false); } else { S = minS * z; clampView(); }
    redraw();
  };
  function to(x, y, s, anim = true) {
    s = Math.max(minS, s); if (!anim || matchMedia('(prefers-reduced-motion: reduce)').matches) { cx = x; cy = y; S = s; fly = null; clampView(); redraw(); return; }
    fly = { t: performance.now(), x0: cx, y0: cy, S0: S, x1: x, y1: y, S1: s }; wake();
  }
  // a phone starts on the busiest half of the map, big enough to read
  function home(anim) { if (W < 600) to(705, 165, H / 385, anim); else to(500, HT / 2 - 12, minS, anim); }
  const zoomBy = (f, x = W / 2, y = H / 2) => { fly = null; const wx = cx + (x - W / 2) / S, wy = cy + (y - H / 2) / S; S *= f; S = Math.max(minS, Math.min(90 * Math.max(1, minS), S)); cx = wx - (x - W / 2) / S; cy = wy - (y - H / 2) / S; clampView(); redraw(); };

  // ---------------- pointer, wheel and keys
  const at = (e) => { const r = top.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const near = (x, y) => {
    const best = (a) => a.map((q) => [Math.hypot(q.x - x, q.y - y), q]).filter(([d, q]) => d <= q.r).sort((a1, b1) => a1[0] - b1[0])[0]?.[1];
    const v = best(sprites.filter((q) => q.v)); if (v) return v;
    const p = best(hits.filter((q) => !q.low)) || best(sprites) || best(hits); if (p) return p;
    let m = 6, l0 = null; for (const l of lanes) if (opts.laneShown(l)) for (const s of l.segs) for (let i = 1; i < s.length; i++) { const ax = X(s[i - 1].xy[0]), ay = Y(s[i - 1].xy[1]), bx = X(s[i].xy[0]) - ax, by = Y(s[i].xy[1]) - ay, t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1))), d = Math.hypot(ax + bx * t - x, ay + by * t - y); if (d < m) { m = d; l0 = l; } }
    if (l0) return { s: `l${l0.id}` };
    if (land) { const g = base.getContext('2d'), wx = cx + (x - W / 2) / S, wy = cy + (y - H / 2) / S; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); const c = land.land.find((q) => q.id && wx >= q.b[0] && wx <= q.b[2] && wy >= q.b[1] && wy <= q.b[3] && g.isPointInPath(q.path, wx, wy, 'evenodd')); g.restore(); if (c) return { s: `n${c.id}` }; }
    return null;
  };
  const showTip = (e) => {
    const [x, y] = at(e), q = near(x, y), t = q && (q.v ? opts.liveTip(q.v) : opts.tip(q.s)); top.style.cursor = q && (q.v || t) ? 'pointer' : 'grab';
    if (!t) { tip.hidden = true; return; }
    tip.replaceChildren(h('div', { class: 't' }, t[0]), ...t[1].map(([a, b]) => h('div', { class: 'row' }, h('span', {}, a), h('span', {}, b)))); tip.hidden = false;
    tip.style.left = `${Math.max(4, Math.min(x + 14, W - tip.offsetWidth - 4))}px`; tip.style.top = `${y + 16 + tip.offsetHeight > H ? Math.max(4, y - tip.offsetHeight - 12) : y + 16}px`;
  };
  const pts = new Map(); let moved = 0, pinch = 0;
  top.addEventListener('pointerdown', (e) => { pts.set(e.pointerId, at(e)); moved = 0; fly = null; top.setPointerCapture(e.pointerId); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  top.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) { showTip(e); return; }
    const p = at(e), o = pts.get(e.pointerId); pts.set(e.pointerId, p);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoomBy(d / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = d; moved = 99; return; }
    moved += Math.hypot(p[0] - o[0], p[1] - o[1]); if (moved < 5) return;
    tip.hidden = true; top.style.cursor = 'grabbing'; cx -= (p[0] - o[0]) / S; cy -= (p[1] - o[1]) / S; clampView(); redraw();
  });
  const up = (e) => { const had = pts.delete(e.pointerId); pinch = 0; if (e.type === 'pointerup' && had && moved < 5 && !pts.size) { showTip(e); const q = near(...at(e)); if (q && !q.v && opts.tip(q.s)) opts.onPick(q.s); } if (moved >= 5) moved = 99; };
  top.addEventListener('pointerup', up); top.addEventListener('pointercancel', up); top.addEventListener('pointerleave', () => { tip.hidden = true; });
  top.addEventListener('dblclick', (e) => zoomBy(2, ...at(e)));
  top.addEventListener('wheel', (e) => { // plain scrolling keeps moving the page
    if (!e.ctrlKey && !e.metaKey) { hint.hidden = false; clearTimeout(hintT); hintT = setTimeout(() => { hint.hidden = true; }, 1100); return; }
    e.preventDefault(); zoomBy(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.012), ...at(e));
  }, { passive: false });
  top.addEventListener('keydown', (e) => { const k = { ArrowLeft: [-60, 0], ArrowRight: [60, 0], ArrowUp: [0, -60], ArrowDown: [0, 60] }[e.key]; if (k) { cx += k[0] / S; cy += k[1] / S; clampView(); redraw(); } else if (e.key === '+' || e.key === '=') zoomBy(1.5); else if (e.key === '-') zoomBy(1 / 1.5); else if (e.key === '0') home(true); else return; e.preventDefault(); });

  new ResizeObserver(size).observe(root);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(root);
  document.addEventListener('visibilitychange', wake);
  const mo = new MutationObserver(() => { if (!root.isConnected) { mo.disconnect(); return; } css(); redraw(); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const ready = shapes('50m').then((s) => { land = s; css(); redraw(); });
  document.fonts?.ready.then(redraw);
  return {
    node: root, ready, redraw, home, scale: () => S, world: (x, y) => [cx + (x - W / 2) / S, cy + (y - H / 2) / S], at: (lo, la) => { const p = proj(lo, la); return [X(p[0]), Y(p[1])]; }, setLive: (v) => { live = v; redraw(); },
    go: (lo, la, z) => { const p = proj(lo, la); to(p[0], p[1], Math.max(1, Math.max(W / 1000, minS)) * z); },
    goXY: (x, y, z) => to(x, y, Math.max(W / 1000, minS) * z),
    fit: (b) => { const w = Math.max(8, b[2] - b[0]), t = Math.max(6, b[3] - b[1]); to((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, Math.min(40, (W * 0.84) / w, (H * 0.8) / t)); },
    laneBox: (id) => { const b = [1e9, 1e9, -1e9, -1e9]; for (const p of lanes.find((l) => l.id === id).pts) { b[0] = Math.min(b[0], p.xy[0]); b[1] = Math.min(b[1], p.xy[1]); b[2] = Math.max(b[2], p.xy[0]); b[3] = Math.max(b[3], p.xy[1]); } return b; },
    countryBox: (id) => { const c = land?.land.find((q) => q.id === id); return c ? (c.b[2] - c.b[0] > 700 && c.mid ? [c.mid[0] - c.mid[2] / 2, c.b[1], c.mid[0] + c.mid[2] / 2, c.b[3]] : c.b) : null; },
  };
}
