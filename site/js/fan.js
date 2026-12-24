// The moving picture behind a page title: many past curves as faint lines, the newest one in orange.
import { el } from './charts.js';

// curves: oldest first, each a list of values, one per label ('' = no label there); short: labels for narrow screens
export function curveFan(container, labels, curves, short = labels) {
  if (!curves.length) return;
  const draw = () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 900, H = container.clientHeight || 360, all = curves.flat();
    // curves that all sit far above zero get a scale of their own, with its values marked, so they spread out
    const min = Math.min(...all), max = Math.max(...all), fit = min > max / 2, pad = (max - min) * 0.06;
    const lo = fit ? min - pad : Math.min(0, min), hi = fit ? max + pad : max + 0.4, small = W / labels.length < 58, narrow = W / labels.length < 23;
    const L = fit ? 46 : 26, X = (i) => L + (i / (labels.length - 1)) * (W - 26 - L), Y = (v) => H - 28 - ((v - lo) / (hi - lo)) * (H - 48);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'fan', 'aria-hidden': 'true' });
    if (fit) for (let v = Math.ceil(lo * 2) / 2; v <= hi; v += 0.5) {
      el('line', { x1: 40, x2: W - 14, y1: Y(v), y2: Y(v), class: 'fan-grid' }, svg);
      el('text', { x: 34, y: Y(v) + 4, 'text-anchor': 'end', class: 'fan-lab' }, svg).textContent = `${v.toFixed(1)}%`;
    }
    curves.forEach((vals, n) => {
      const now = n === curves.length - 1;
      el('path', { d: vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(''), class: now ? 'now' : 'old', style: now ? '' : `opacity:${(0.08 + 0.5 * (n / curves.length)).toFixed(2)};animation-delay:${n * 12}ms` }, svg);
    });
    (small ? short : labels).forEach((l, i) => { if (l && (!narrow || i % 2 === 0 || labels.includes(''))) el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle', class: 'fan-lab' }, svg).textContent = l; });
    container.prepend(svg);
  };
  requestAnimationFrame(draw);
  let w = 0;
  new ResizeObserver(() => { if (container.clientWidth !== w) { const first = !w; w = container.clientWidth; if (!first) draw(); } }).observe(container);
}
