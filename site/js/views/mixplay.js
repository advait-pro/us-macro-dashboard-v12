// The sector mix, played through the years: one row per sector, one column of bars per measure, all moving together.
// Used by the US and India sector mix pages.
import { h } from '../charts.js';
import { control } from '../ui.js';

const pc = (v) => (v == null ? 'n/a' : `${v < -0.05 ? '−' : ''}${Math.abs(v).toFixed(1)}%`);

// frames: [{ id, label }]. blocks: [{ title, cols: [{ key, name }], rows: [{ key, name, color }], val(col, row, frame id) -> share in % or null, foot(frame id) -> text }]
export function mixPlay({ frames, blocks, start, onFrame }) {
  const n = frames.length - 1;
  let i = Math.max(0, start == null ? n : frames.findIndex((f) => String(f.id) === String(start))), timer = 0;
  if (start != null && !frames.some((f) => String(f.id) === String(start))) i = n;
  const cells = [], feet = [];
  const grids = blocks.map((b) => {
    // one scale per column for all years, so a longer bar always means a larger share
    const lim = Object.fromEntries(b.cols.map((c) => { const v = b.rows.flatMap((r) => frames.map((f) => b.val(c.key, r.key, f.id))).filter((x) => x != null); return [c.key, [Math.min(0, ...v), Math.max(0, ...v)]]; }));
    const foot = h('p', { class: 'mxp-foot' });
    feet.push([foot, b]);
    return h('div', { class: 'mxp-block', style: `--n:${b.cols.length}` }, h('h3', {}, b.title),
      h('div', { class: 'mxp-grid' },
        h('div', { class: 'mxp-row mxp-head', 'aria-hidden': 'true' }, h('span'), b.cols.map((c) => h('span', {}, c.name))),
        b.rows.map((r) => h('div', { class: 'mxp-row' }, h('span', { class: 'mxp-name' }, h('i', { style: `background:${r.color}` }), h('span', {}, r.name.replace('Communication', 'Communi\u00ADcation'))),
          b.cols.map((c) => {
            const [lo, hi] = lim[c.key], w = (v) => ((v - lo) / (hi - lo)) * 100, first = b.val(c.key, r.key, frames[0].id);
            const bar = h('i', { class: 'mxp-bar', style: `background:${r.color}` }), txt = h('b');
            cells.push((id) => { const v = b.val(c.key, r.key, id); bar.style.left = `${w(Math.min(0, v || 0))}%`; bar.style.width = `${w(Math.max(0, v || 0)) - w(Math.min(0, v || 0))}%`; bar.classList.toggle('neg', v < 0); txt.textContent = pc(v); });
            return h('span', { class: 'mxp-cell', 'aria-label': `${r.name}, ${c.name}` }, h('span', { class: 'mxp-track' }, bar, first == null ? null : h('i', { class: 'mxp-first', style: `left:${w(first)}%`, title: `${frames[0].label}: ${pc(first)}` })), txt);
          })))), foot);
  });
  const stamp = h('output', { class: 'mxp-year', 'aria-live': 'off' });
  const slide = h('input', { type: 'range', min: 0, max: n, step: 1, value: i, 'aria-label': 'Year shown', oninput: (e) => { stop(); go(+e.target.value); } });
  const btn = h('button', { type: 'button', class: 'chip mxp-play', onclick: () => (timer ? stop() : play()) }, '▶ Play the years');
  const go = (k) => { i = k; const f = frames[i]; stamp.textContent = f.label; slide.value = i; slide.setAttribute('aria-valuetext', f.label); cells.forEach((c) => c(f.id)); feet.forEach(([p, b]) => { p.textContent = b.foot ? b.foot(f.id) : ''; }); };
  const stop = () => { clearInterval(timer); timer = 0; btn.textContent = '▶ Play the years'; onFrame?.(i === n ? null : frames[i].id); };
  const play = () => { if (i === n) go(0); btn.textContent = '❚❚ Pause'; timer = setInterval(() => { if (!node.isConnected) { clearInterval(timer); return; } go(i + 1); if (i === n) stop(); }, 1300); };
  slide.addEventListener('change', () => onFrame?.(i === n ? null : frames[i].id));
  const node = h('div', { class: 'mxp' }, h('div', { class: 'mxp-bar-top' }, btn, slide, stamp), h('div', { class: 'mxp-blocks' }, grids),
    h('p', { class: 'mxp-key' }, h('i', { class: 'mxp-first' }), ` where each sector stood in ${frames[0].label}. Bars to the left of zero are losses.`));
  go(i);
  return node;
}
