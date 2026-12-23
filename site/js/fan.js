// The moving picture behind a page title: many past curves as faint lines, the newest one in orange.
import { el } from './charts.js';

// curves: oldest first, each a list of values, one per label; short: labels for narrow screens
export function curveFan(container, labels, curves, short = labels) {
  if (!curves.length) return;
  const draw = () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 900, H = container.clientHeight || 360, all = curves.flat();
    const lo = Math.min(0, ...all), hi = Math.max(...all) + 0.4, small = W / labels.length < 58, narrow = W / labels.length < 23;
    const X = (i) => 26 + (i / (labels.length - 1)) * (W - 52), Y = (v) => H - 28 - ((v - lo) / (hi - lo)) * (H - 48);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'fan', 'aria-hidden': 'true' });
    curves.forEach((vals, n) => {
      const now = n === curves.length - 1;
      el('path', { d: vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(''), class: now ? 'now' : 'old', style: now ? '' : `opacity:${(0.08 + 0.5 * (n / curves.length)).toFixed(2)};animation-delay:${n * 12}ms` }, svg);
    });
    (small ? short : labels).forEach((l, i) => { if (!narrow || i % 2 === 0) el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle', class: 'fan-lab' }, svg).textContent = l; });
    container.prepend(svg);
  };
  requestAnimationFrame(draw);
  let w = 0;
  new ResizeObserver(() => { if (container.clientWidth !== w) { const first = !w; w = container.clientWidth; if (!first) draw(); } }).observe(container);
}
