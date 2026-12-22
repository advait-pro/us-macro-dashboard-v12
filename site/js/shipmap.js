// A zoomable world map drawn on canvas: sharp coastlines at any zoom, sea lanes with ships sailing along them,
// port badges by what each port handles, chokepoints, and live ships where an open feed exists.
import { h } from './charts.js';
import { load } from './data.js';

const OVER = () => Math.min(3, window.devicePixelRatio || 1); // the layer with the lettering matches the screen exactly, so letters stay crisp
const DPR = () => Math.min(3, Math.max(2, window.devicePixelRatio || 1)); // drawn at twice the size even on ordinary screens, for cleaner lines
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

// ---------------------------------------------------------------- drawings: one flat colour and one simple mark each
const mem = new Map();
const pic = (key, w, ht, px, fn) => { const k = Math.max(2, Math.ceil((px / w) * 4)) / 4, id = `${key}${k}`; if (!mem.has(id)) { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(ht * k); const x = c.getContext('2d'); x.scale(k, k); fn(x); mem.set(id, c); } return mem.get(id); }; // redrawn for each size, so small ones stay sharp
const TINT = { container: '#2f6bd8', tanker: '#e0523a', gas: '#8257d6', dry_bulk: '#c08a16', cargo: '#1f8a8a', ferry: '#4b8fd6', other: '#7b8794' };
const dots = (x, at, r) => { for (const a of at) { x.beginPath(); x.arc(a, 7, r, 0, 7); x.fill(); } };
const bars = (x, at, w, ht) => { for (const a of at) { x.beginPath(); x.roundRect(a, 7 - ht / 2, w, ht, 0.8); x.fill(); } };
const MARK = { // white, on a plain hull seen from above with the bow to the right; 48 by 14
  container: (x) => bars(x, [8, 16, 24, 32], 6, 5.6), tanker: (x) => bars(x, [8], 29, 2.4), gas: (x) => dots(x, [12, 22, 32], 3), dry_bulk: (x) => bars(x, [8, 21], 10, 5.6), cargo: (x) => bars(x, [8], 12, 5.6), ferry: (x) => bars(x, [8], 26, 5.6), other: () => {},
};
export const ship = (k, px = 144) => pic(`s${k}`, 48, 14, px, (x) => {
  x.beginPath(); x.moveTo(4, 1); x.lineTo(33, 1); x.quadraticCurveTo(42, 1.4, 47, 7); x.quadraticCurveTo(42, 12.6, 33, 13); x.lineTo(4, 13); x.quadraticCurveTo(1, 13, 1, 10); x.lineTo(1, 4); x.quadraticCurveTo(1, 1, 4, 1); x.closePath();
  x.fillStyle = TINT[k] || TINT.other; x.fill(); x.fillStyle = '#fff'; (MARK[k] || MARK.other)(x);
});
const GLYPH = { // white line marks on a plain disc, 20 by 20
  container: ['container', (x) => { x.strokeRect(5.2, 7, 9.6, 6); x.beginPath(); x.moveTo(8.4, 7); x.lineTo(8.4, 13); x.moveTo(11.6, 7); x.lineTo(11.6, 13); x.stroke(); }],
  tanker: ['tanker', (x) => { x.beginPath(); x.moveTo(10, 4.8); x.bezierCurveTo(12, 7.8, 13.6, 9.4, 13.6, 11.6); x.arc(10, 11.6, 3.6, 0, Math.PI); x.bezierCurveTo(6.4, 9.4, 8, 7.8, 10, 4.8); x.fill(); }],
  dry_bulk: ['dry_bulk', (x) => { x.beginPath(); x.moveTo(10, 6); x.lineTo(15, 13.4); x.lineTo(5, 13.4); x.closePath(); x.fill(); }],
  general_cargo: ['cargo', (x) => { x.strokeRect(6.2, 6.2, 7.6, 7.6); x.beginPath(); x.moveTo(6.2, 10); x.lineTo(13.8, 10); x.stroke(); }],
  roro: ['ferry', (x) => { x.beginPath(); x.moveTo(5.4, 7.4); x.lineTo(14.6, 7.4); x.stroke(); x.beginPath(); x.arc(7.2, 11.8, 1.7, 0, 7); x.arc(12.8, 11.8, 1.7, 0, 7); x.fill(); }],
};
export const badge = (k, px = 60) => pic(`b${k}`, 20, 20, px, (x) => { const [c, f] = GLYPH[k]; x.fillStyle = TINT[c]; x.beginPath(); x.arc(10, 10, 9.6, 0, 7); x.fill(); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 1.5; x.lineCap = x.lineJoin = 'round'; f(x); });
export const icon = (src, w) => { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); c.style.cssText = `width:${w}px;height:${Math.round((w * src.height) / src.width)}px`; c.setAttribute('aria-hidden', 'true'); return c; };

const SEAS = [['Pacific Ocean', -145, 8], ['Atlantic Ocean', -42, 28], ['Indian Ocean', 80, -36], ['South Atlantic', -14, -28], ['South Pacific', -118, -30], ['Arabian Sea', 64, 15], ['Bay of Bengal', 88.5, 13.5], ['South China Sea', 114, 13.5], ['Mediterranean Sea', 18.5, 34.2], ['Red Sea', 37.6, 21], ['Persian Gulf', 51.6, 27.4], ['Black Sea', 34.5, 43.2], ['Baltic Sea', 19.5, 57.2], ['North Sea', 3.2, 56.2], ['Caribbean Sea', -75.5, 14.6], ['Gulf of Mexico', -90.5, 25.3], ['Gulf of Aden', 48, 12.4], ['East China Sea', 125.3, 29.2], ['Java Sea', 111, -5]];

/* opts: { lanes: [{ id, type, pts }], ports(), chokes(), flow(lane) ships to draw, laneOn(lane), laneShown(lane), sel(), onPick(sel), tip(kind, id) -> [title, rows], label } */
export function shipMap(opts) {
  const base = h('canvas', { class: 'sm-base', 'aria-hidden': 'true' }), over = h('canvas', { class: 'sm-over', 'aria-hidden': 'true' }), top = h('canvas', { class: 'sm-top', tabindex: '0', role: 'img', 'aria-label': opts.label }), tip = h('div', { class: 'tooltip', hidden: true }), hint = h('div', { class: 'sm-hint', hidden: true }, 'Hold Ctrl or ⌘ and scroll to zoom');
  const btn = (t, l, f) => h('button', { type: 'button', 'aria-label': l, title: l, onclick: f }, t);
  const play = btn('❚❚', 'Stop the ships', () => { moving = !moving; sync(); wake(); });
  const root = h('div', { class: 'shipmap' }, base, top, over, h('div', { class: 'sm-btns' }, btn('+', 'Zoom in', () => zoomBy(1.8)), btn('−', 'Zoom out', () => zoomBy(1 / 1.8)), btn('⤢', 'Whole world', () => home(true)), play), tip, hint);
  let W = 0, H = 0, S = 1, cx = 500, cy = 200, minS = 1, res = '50m', land = null, moving = !matchMedia('(prefers-reduced-motion: reduce)').matches, seen = true, raf = 0, last = 0, dirty = true, hits = [], C = {}, live = [], placed = false, fly = null, hintT = 0;
  if (root.requestFullscreen) root.querySelector('.sm-btns').append(btn('⛶', 'Full screen', () => { if (document.fullscreenElement) document.exitFullscreen(); else root.requestFullscreen().catch(() => {}); }));
  const sync = () => { play.textContent = moving ? '❚❚' : '▶'; play.title = moving ? 'Stop the ships' : 'Start the ships'; play.setAttribute('aria-label', play.title); };
  sync();
  const zoom = () => S / minS;
  const css = () => { const g = getComputedStyle(root); C = Object.fromEntries(['sea', 'land', 'edge', 'coast', 'seatext', 'ink', 'muted', 'pick', 'up', 'down', 'flat', 'container', 'tanker', 'gas', 'bulk'].map((k) => [k, g.getPropertyValue(`--m-${k}`).trim()])); C.font = getComputedStyle(document.body).fontFamily; };
  const X = (x) => (x - cx) * S + W / 2, Y = (y) => (y - cy) * S + H / 2;
  const clampView = () => {
    S = Math.max(minS, Math.min(90 * Math.max(1, minS), S));
    const hx = W / 2 / S, hy = H / 2 / S;
    cx = hx * 2 >= 1000 ? 500 : Math.max(hx, Math.min(1000 - hx, cx)); cy = hy * 2 >= HT ? HT / 2 - 12 : Math.max(hy - 8, Math.min(HT - hy, cy));
    top.style.touchAction = zoom() > 1.05 ? 'none' : 'pan-y';
  };
  const visible = (b) => X(b[2]) > 0 && X(b[0]) < W && Y(b[3]) > 0 && Y(b[1]) < H;

  // lanes: each edge cut into short steps so it bends with the projection
  const round = (p) => { for (let t = 0; t < 3; t++) { const o = [p[0]]; for (let i = 1; i < p.length - 1; i++) { const cut = (q) => { const f = Math.min(0.25, 60 / (nm(p[i], q) || 1)); return [p[i][0] + (q[0] - p[i][0]) * f, p[i][1] + (q[1] - p[i][1]) * f]; }; o.push(cut(p[i - 1]), cut(p[i + 1])); } o.push(p[p.length - 1]); p = o; } return p; }; // soft corners
  const lanes = opts.lanes.map((l0) => {
    const l = { ...l0, pts: round(l0.pts) }, segs = [[]], line = []; let total = 0, prev = null;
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

  const text = (g, s, x, y, o = {}) => { g.font = `${o.w || 500} ${o.size || 11}px ${C.font}`; g.textAlign = o.align || 'left'; g.textBaseline = 'middle'; g.letterSpacing = o.track || '0px'; g.fillStyle = o.color || C.ink; const q = OVER(); g.fillText(s, Math.round(x * q) / q, Math.round(y * q) / q); g.letterSpacing = '0px'; };
  function drawBase() {
    const r = DPR(), z = zoom(); let g = base.getContext('2d');
    g.setTransform(r, 0, 0, r, 0, 0); g.fillStyle = C.sea; g.fillRect(0, 0, W, H);
    g.setTransform(r * S, 0, 0, r * S, r * (W / 2 - cx * S), r * (H / 2 - cy * S));
    if (land) {
      let edge = false; // clip to the map's outline only when it is in view; past 84 degrees north the projection folds back on itself
      for (let la = -62; la <= 84 && !edge; la += 2) { const [e, y] = proj(180, la); edge = Y(y) > -40 && Y(y) < H + 40 && (X(e) < W || X(1000 - e) > 0); }
      g.save(); g.beginPath(); if (edge) for (let la = -62; la <= 84; la += 2) g.lineTo(...proj(-180, la)); if (edge) for (let la = 84; la >= -62; la -= 2) g.lineTo(...proj(180, la)); if (edge) g.clip();
      const s = opts.sel();
      for (const c of land.land) if (visible(c.b)) { g.fillStyle = c.id && s === `n${c.id}` ? C.pick : C.land; g.fill(c.path, 'evenodd'); }
      for (const [border, col, w] of [[true, C.edge, z > 4 ? 1 : 0.7], [false, C.coast, z > 4 ? 0.9 : 0.5]]) { g.strokeStyle = col; g.lineWidth = w / S; g.lineJoin = 'round'; for (const l of land.lines) if (l.border === border && visible(l.b)) g.stroke(l.path); }
      g.restore();
    }
    g.setTransform(r, 0, 0, r, 0, 0);
    const used = [[W - 50, 0, 50, 205]], fits = (x, y, w, t) => x > 2 && x + w < W - 2 && y > 2 && y + t < H - 2 && !used.some((b) => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + t > b[1]), wide = (s, size, w = 500) => { g.font = `${w} ${size}px ${C.font}`; return g.measureText(s).width; };
    hits = [];
    // lanes
    const shown = lanes.filter((l) => opts.laneShown(l)), any = shown.some((l) => opts.laneOn(l));
    for (const l of shown.slice().sort((a, b) => opts.laneOn(a) - opts.laneOn(b))) {
      const on = opts.laneOn(l); g.strokeStyle = C[l.type === 'dry_bulk' ? 'bulk' : l.type]; g.globalAlpha = on ? 1 : any ? 0.18 : 0.45; g.lineWidth = on ? 2.4 : 1.1; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); for (const s of l.segs) s.forEach((p, i) => { if (i) g.lineTo(X(p.xy[0]), Y(p.xy[1])); else g.moveTo(X(p.xy[0]), Y(p.xy[1])); }); g.stroke();
    }
    g.globalAlpha = 1;
    const cells = new Map(); // where the routes run, so labels can keep off them
    for (const l of shown) for (const s of l.segs) for (let i = 1; i < s.length; i++) { const x0 = X(s[i - 1].xy[0]), y0 = Y(s[i - 1].xy[1]), x1 = X(s[i].xy[0]), y1 = Y(s[i].xy[1]); if (Math.max(x0, x1) < 0 || Math.min(x0, x1) > W || Math.max(y0, y1) < 0 || Math.min(y0, y1) > H) continue; const n = Math.min(400, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6)) || 1; for (let k = 0; k <= n; k++) { const c = `${Math.round((x0 + ((x1 - x0) * k) / n) / 6)},${Math.round((y0 + ((y1 - y0) * k) / n) / 6)}`; cells.set(c, 1); } }
    const crossed = (x, y, w, t) => { let n = 0; for (let a = Math.round(x / 6); a <= Math.round((x + w) / 6); a++) for (let b = Math.round(y / 6); b <= Math.round((y + t) / 6); b++) n += cells.has(`${a},${b}`); return n; };
    const spotFor = (opt, w, t, max = 99) => opt.filter(([x, y]) => fits(x, y, w, t)).map((q, i) => [crossed(...q, w, t) + i * 0.4, q, i]).filter(([n, , i]) => n - i * 0.4 <= max).sort((a, b) => a[0] - b[0])[0]?.[1];
    // chokepoints first: they keep their place, ports fit around them
    const cs = opts.chokes().map((c) => ({ ...c, x: X(c.xy[0]), y: Y(c.xy[1]) })).filter((c) => c.x > -20 && c.x < W + 20 && c.y > -20 && c.y < H + 20);
    for (const c of cs) { c.r = Math.min(13, 4.5 + Math.sqrt(c.v) / 6 + Math.min(3, (z - 1) * 0.5)); used.push([c.x - c.r, c.y - c.r, c.r * 2, c.r * 2]); hits.push({ s: `c${c.id}`, x: c.x, y: c.y, r: c.r + 4 }); }
    const later = []; tags = [];
    cs.sort((a, b) => b.on - a.on || b.main - a.main || b.v - a.v).forEach((c) => {
      if (!c.on && !c.main && z < 2.2) return;
      const w = Math.max(wide(c.name, 12.5, 600), wide(c.sub, 11.5)) + 6, t = 30;
      const R = c.x + c.r + 6, Q = c.x - c.r - 6 - w, spot = spotFor([[R, c.y - t / 2], [Q, c.y - t / 2], [R, c.y - t], [R, c.y], [Q, c.y - t], [Q, c.y], [c.x - w / 2, c.y + c.r + 4], [c.x - w / 2, c.y - c.r - 4 - t], [R + 10, c.y + 12], [Q - 10, c.y + 12], [R + 10, c.y - t - 12], [Q - 10, c.y - t - 12]], w, t, c.on ? 99 : c.main ? 4 : 0);
      if (spot) { used.push([...spot, w, t]); tags.push([...spot, w, t]); later.push(() => { text(g, c.name, spot[0], spot[1] + 8, { w: 600, size: 12.5 }); text(g, c.sub, spot[0], spot[1] + 23, { size: 11.5, color: C[c.tone] }); }); }
    });
    // ports: badges for the busiest that fit, dots for the rest
    const list = opts.ports(), most = W < 600 ? 12 : 26, room = Math.min(live.length ? 60 : 260, Math.round(most * z ** 1.1)); let shownBadges = 0;
    list.forEach((p, i) => {
      const x = X(p.x), y = Y(p.y); if (x < -10 || x > W + 10 || y < -10 || y > H + 10) return;
      const q = Math.round(Math.min(24, 11 + 5 * Math.sqrt(p.v / list[0].v) + Math.min(6, z * 0.5)));
      if (p.on || (shownBadges < room && !used.some((b) => x - q / 2 < b[0] + b[2] && x + q / 2 > b[0] && y - q / 2 < b[1] + b[3] && y + q / 2 > b[1]))) {
        shownBadges++; used.push([x - q / 2, y - q / 2, q, q]); hits.push({ s: `p${p.id}`, x, y, r: q / 2 + 2 });
        later.push(() => { g.drawImage(badge(p.kind, q * r), x - q / 2, y - q / 2, q, q); if (p.on) { g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.arc(x, y, q / 2 + 2.5, 0, 7); g.stroke(); } });
        if (p.on || z > 2.6) { const w = wide(p.name, 11.5) + 4, s = spotFor([[x + q / 2 + 4, y - 7], [x - q / 2 - 4 - w, y - 7], [x - w / 2, y + q / 2 + 2], [x - w / 2, y - q / 2 - 16]], w, 14, p.on ? 99 : 0); if (s) { used.push([...s, w, 14]); tags.push([...s, w, 14]); later.push(() => text(g, p.name, s[0], s[1] + 7, { size: 11.5 })); } }
      } else if (i < 60 * z ** 1.5 && !tags.some((b) => x > b[0] - 3 && x < b[0] + b[2] + 3 && y > b[1] - 3 && y < b[1] + b[3] + 3)) { hits.push({ s: `p${p.id}`, x, y, r: 5, low: true }); g.fillStyle = C.muted; g.globalAlpha = 0.65; g.beginPath(); g.arc(x, y, z > 4 ? 2.6 : 1.7, 0, 7); g.fill(); g.globalAlpha = 1; }
    });
    // names of seas and countries, only where nothing else is
    for (const [s, lo, la] of SEAS) { const p = proj(lo, la), x = X(p[0]), y = Y(p[1]), sz = s.endsWith('Ocean') ? 13 : 11, w = wide(s, sz) * 1.1; if ((s.endsWith('Ocean') || z > 2) && fits(x - w / 2, y - 7, w, 14)) { used.push([x - w / 2, y - 7, w, 14]); later.push(() => text(g, s, x, y, { align: 'center', size: sz, track: '.04em', color: C.seatext })); } }
    if (land && z > 1.9) for (const c of land.land.filter((q) => q.id && q.mid && visible(q.b)).sort((a, b) => b.mid[2] - a.mid[2])) { const w = wide(c.name, 11), x = X(c.mid[0]), y = Y(c.mid[1]); if (c.mid[2] * S > w * 1.1 && fits(x - w / 2, y - 7, w, 14)) { used.push([x - w / 2, y - 7, w, 14]); later.push(() => text(g, c.name, x, y, { align: 'center', size: 11, color: C.muted })); } }
    g = over.getContext('2d'); g.setTransform(OVER(), 0, 0, OVER(), 0, 0); g.clearRect(0, 0, W, H);
    for (const f of later) f();
    for (const c of cs) { const q = c.r * 0.72; g.fillStyle = C.land; g.strokeStyle = C[c.tone]; g.lineWidth = c.on ? 4 : 2.6; g.beginPath(); g.arc(c.x, c.y, q, 0, 7); g.fill(); g.stroke(); if (c.on) { g.fillStyle = C[c.tone]; g.beginPath(); g.arc(c.x, c.y, q * 0.4, 0, 7); g.fill(); } }
  }

  let sprites = [], tags = [];
  function drawShips(dt) {
    const r = DPR(), g = top.getContext('2d'), z = zoom(); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, W, H); sprites = [];
    const L = Math.min(36, (W < 600 ? 17 : 20) + 5 * Math.log2(Math.max(1, z))), any = lanes.some((l) => opts.laneShown(l) && opts.laneOn(l));
    // a ship fades as it passes under a name
    const put = (k, x, y, a, len, dim) => { g.save(); g.translate(x, y); g.rotate(a); g.globalAlpha = tags.some((b) => x > b[0] - 8 && x < b[0] + b[2] + 8 && y > b[1] - 5 && y < b[1] + b[3] + 5) ? 0.15 : dim ? 0.35 : 1; g.drawImage(ship(k, len * DPR()), -len / 2, -len * 0.146, len, len * 0.292); g.restore(); };
    for (const l of lanes) {
      if (!opts.laneShown(l)) continue;
      const n = opts.flow(l), dim = any && !opts.laneOn(l); l.at = (l.at + dt * 55 / Math.max(1, z * 0.8)) % l.total;
      for (let i = 0; i < n; i++) {
        const back = i % 2 === 1; let d = (l.at + (i * l.total) / n) % l.total; if (back) d = l.total - d;
        const gap = 14 / S * 3, p = along(l, d); if (!p) continue;
        const f = along(l, Math.min(l.total, d + gap * 12)), b = along(l, Math.max(0, d - gap * 12)); if (!f || !b) continue;
        const a = Math.atan2(f[1] - b[1], f[0] - b[0]) + (back ? Math.PI : 0), side = L * 0.2, x = X(p[0]) - Math.sin(a) * side, y = Y(p[1]) + Math.cos(a) * side;
        if (x < -L || x > W + L || y < -L || y > H + L) continue;
        put(l.type, x, y, a, L, dim); sprites.push({ s: `l${l.id}`, x, y, r: L * 0.4 });
      }
    }
    const now = Date.now(), Lv = Math.min(38, 7 + 4.2 * Math.log2(Math.max(1, z)));
    for (const v of live) {
      const h0 = v.t && v.sog > 0.4 && v.sog < 40 && v.cog < 360 ? (Math.min(now - v.t, 6e5) / 36e5) * v.sog : 0, la = v.la + (h0 / 60) * Math.cos(v.cog * RAD), lo = v.lo + ((h0 / 60) * Math.sin(v.cog * RAD)) / Math.cos(v.la * RAD), p = proj(lo, la), x = X(p[0]), y = Y(p[1]);
      if (x < -9 || x > W + 9 || y < -9 || y > H + 9) continue;
      if (v.sog < 0.5) { const q = Math.min(4, 1.2 + 0.5 * Math.log2(Math.max(1, z))); g.globalAlpha = 0.85; g.fillStyle = { tanker: C.tanker, cargo: C.up, ferry: C.container }[v.kind] || C.flat; g.strokeStyle = C.sea; g.lineWidth = 1; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.stroke(); g.globalAlpha = 1; sprites.push({ v, x, y, r: 6 }); continue; }
      const w = v.head < 360 ? v.head : v.cog < 360 ? v.cog : 90;
      put(v.kind, x, y, (w - 90) * RAD, Lv, false); sprites.push({ v, x, y, r: Math.max(6, Lv * 0.4) });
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
  const detailCheck = () => { const want = S > 2.6 ? '10m' : '50m'; if (geo[want]) land = geo[want]; else if (res !== want) { res = want; shapes(want).then(redraw, () => { res = '50m'; }); } };
  const size = () => {
    const w = root.clientWidth, ht = root.clientHeight; if (!w || !ht) return;
    const z = zoom(), r = DPR(); W = w; H = ht; for (const [c, k] of [[base, r], [top, r], [over, OVER()]]) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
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
