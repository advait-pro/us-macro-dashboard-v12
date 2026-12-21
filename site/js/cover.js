// A cover for a sub-tab, in the manner of the Overview hero: a large two-part title, a line written from the
// latest data, and behind it the sub-tab's own history drawn as faint lines, with the lead series in orange.
import { h, el } from './charts.js';
import { scene as drawScene } from './scenes.js';

// cfg: { kicker, title: [plain, accent], sub, old: [points...], now: points, shared: bool, cap }
// points are [[t, v], ...]. With shared=false each line is scaled to its own range, so different units can sit together.
export function cover({ kicker, title, sub, old = [], now = [], shared = false, cap, scene, seed }) {
  const art = h('div', { class: `cover-art${scene ? ' ill' : ''}`, 'aria-hidden': 'true' });
  const node = h('header', { class: 'cover' }, art,
    h('div', { class: 'cover-text' },
      kicker ? h('p', { class: 'cover-kicker' }, kicker) : null,
      h('h2', { class: 'cover-title' }, title[0], title[1] ? h('em', {}, title[1]) : null),
      sub ? h('p', { class: 'cover-sub' }, sub, cap ? h('span', { class: 'cover-cap' }, ` ${cap}`) : null) : null));
  if (scene) { art.innerHTML = drawScene(scene, seed); node.classList.add('has-ill'); return node; } // markup is built in code from fixed values
  const lines = old.filter((p) => p && p.length > 1);
  if (!lines.length && !(now && now.length > 1)) return node;
  const all = [...lines, now].filter((p) => p && p.length > 1);
  const t0 = Math.min(...all.map((p) => p[0][0])), t1 = Math.max(...all.map((p) => p[p.length - 1][0]));
  const vs = all.flatMap((p) => p.map((x) => x[1]));
  const gLo = Math.min(...vs), gHi = Math.max(...vs);
  let firstDraw = true;
  const draw = () => {
    const W = art.clientWidth, H = art.clientHeight;
    if (!W || !H) return;
    art.replaceChildren();
    const anim = firstDraw && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    firstDraw = false;
    const X = (t) => 8 + ((t - t0) / (t1 - t0 || 1)) * (W - 16);
    const path = (pts) => {
      const v = pts.map((p) => p[1]);
      const lo = shared ? gLo : Math.min(...v), hi = shared ? gHi : Math.max(...v);
      const Y = (x) => H - 12 - ((x - lo) / (hi - lo || 1)) * (H - 36);
      return pts.map(([t, x], i) => `${i ? 'L' : 'M'}${X(t).toFixed(1)},${Y(x).toFixed(1)}`).join('');
    };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    lines.forEach((p, i) => el('path', { d: path(p), class: `old${anim ? ' draw' : ''}`, pathLength: anim ? 1 : null,
      style: `opacity:${(0.18 + 0.42 * ((i + 1) / lines.length)).toFixed(2)};animation-delay:${i * 40}ms` }, svg));
    if (now && now.length > 1) el('path', { d: path(now), class: `now${anim ? ' draw' : ''}`, pathLength: anim ? 1 : null, style: `animation-delay:${200 + lines.length * 40}ms` }, svg);
    art.append(svg);
  };
  requestAnimationFrame(draw);
  let w = 0;
  const ro = new ResizeObserver(() => { if (!node.isConnected) { ro.disconnect(); return; } if (art.clientWidth !== w) { w = art.clientWidth; draw(); } });
  ro.observe(art);
  return node;
}
