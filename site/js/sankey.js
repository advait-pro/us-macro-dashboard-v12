// A small Sankey diagram: nodes in columns, links drawn as bands whose width is the flow.
// sankey(container, { nodes: [{id, label, col, color}], links: [{from, to, v}], fmt, unit, label, firstLabels })
// A node may carry `tip` (its hover text) and `quiet: true` (no label beside it, for a node the title already names)
// or `bare: true` (its label leaves out the value, which stays in the hover text).
// Columns run left to right. Nodes keep the order given within a column. Hover a band or node for its value.
import { el, h } from './charts.js';

export function sankey(container, { nodes, links, fmt = (v) => v.toFixed(0), unit = '', label = 'Flows', firstLabels = false }) {
  const tip = h('div', { class: 'tooltip sk-tip', hidden: true });
  container.style.position = 'relative';
  const draw = () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 800, narrow = W < 560;
    const cols = Math.max(...nodes.map((n) => n.col)) + 1;
    const N = Object.fromEntries(nodes.map((n) => [n.id, { ...n, in: 0, out: 0, ins: [], outs: [] }]));
    const L = links.filter((l) => l.v > 0 && N[l.from] && N[l.to]).map((l) => ({ ...l }));
    for (const l of L) { N[l.from].out += l.v; N[l.to].in += l.v; N[l.from].outs.push(l); N[l.to].ins.push(l); }
    const val = (n) => Math.max(n.in, n.out);
    const byCol = Array.from({ length: cols }, (_, c) => nodes.filter((n) => n.col === c).map((n) => N[n.id]).filter((n) => val(n) > 0));
    const gap = 10, padT = 6;
    const maxN = Math.max(...byCol.map((c) => c.length));
    const H = Math.max(260, Math.min(620, 40 + maxN * (narrow ? 30 : 34)));
    const k = Math.min(...byCol.map((c) => (H - padT * 2 - gap * (c.length - 1)) / c.reduce((a, n) => a + val(n), 0)));
    const nw = 12;
    // wide: labels sit outside the first and last columns, as wide as the longest needs; narrow: labels sit inside, on a small plain plate
    const lw = (c) => Math.max(0, ...nodes.filter((n) => n.col === c).map((n) => (n.label.length + 1 + fmt(val(N[n.id])).length) * 6.4)) + 10;
    const labW0 = narrow ? 4 : lw(0), labW1 = narrow ? 4 : lw(cols - 1);
    const x0 = labW0, x1 = W - labW1;
    const X = (c) => x0 + (cols === 1 ? 0 : (c / (cols - 1)) * (x1 - x0 - nw));
    for (const col of byCol) {
      const tot = col.reduce((a, n) => a + val(n) * k, 0) + gap * (col.length - 1);
      let y = padT + (H - padT * 2 - tot) / 2;
      for (const n of col) { n.x = X(n.col); n.y = y; n.h = Math.max(1.5, val(n) * k); y += n.h + gap; }
    }
    // order each node's bands by the position of the node at the other end, so bands do not cross needlessly
    for (const n of Object.values(N)) {
      n.outs.sort((a, b) => N[a.to].y - N[b.to].y); n.ins.sort((a, b) => N[a.from].y - N[b.from].y);
      let yo = n.y; for (const l of n.outs) { l.y0 = yo; yo += l.v * k; }
      let yi = n.y; for (const l of n.ins) { l.y1 = yi; yi += l.v * k; }
    }
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'sankey', role: 'img', 'aria-label': label });
    const show = (e, txt) => { tip.hidden = false; tip.textContent = txt; const r = container.getBoundingClientRect(); tip.style.left = `${Math.min(e.clientX - r.left + 12, W - 220)}px`; tip.style.top = `${e.clientY - r.top + 12}px`; };
    const hide = () => { tip.hidden = true; svg.classList.remove('hl'); svg.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); };
    for (const l of L) {
      const a = N[l.from], b = N[l.to], w = l.v * k;
      const xa = a.x + nw, xb = b.x, xm = (xa + xb) / 2;
      const d = `M${xa},${l.y0}C${xm},${l.y0} ${xm},${l.y1} ${xb},${l.y1}L${xb},${l.y1 + w}C${xm},${l.y1 + w} ${xm},${l.y0 + w} ${xa},${l.y0 + w}Z`;
      const p = el('path', { d, class: 'sk-link', style: `fill:${l.color || a.color || b.color}`, 'data-from': l.from, 'data-to': l.to }, svg);
      const t = `${a.label} → ${b.label}: ${fmt(l.v)}${unit}${l.note ? ` (${l.note})` : ''}`;
      p.addEventListener('mousemove', (e) => { svg.classList.add('hl'); p.classList.add('on'); show(e, t); });
      p.addEventListener('mouseleave', hide);
    }
    for (const n of Object.values(N)) {
      if (n.x == null) continue;
      const r = el('rect', { x: n.x, y: n.y, width: nw, height: n.h, rx: 2, class: 'sk-node', style: `fill:${n.color || 'var(--color-ink-2)'}` }, svg);
      const t = n.tip || `${n.label}: ${fmt(val(n))}${unit}`;
      r.addEventListener('mousemove', (e) => { svg.classList.add('hl'); svg.querySelectorAll(`[data-from="${CSS.escape(n.id)}"],[data-to="${CSS.escape(n.id)}"]`).forEach((x) => x.classList.add('on')); show(e, t); });
      r.addEventListener('mouseleave', hide);
      const left = n.col === 0, right = n.col === cols - 1;
      const outside = !narrow;
      const toLeft = outside ? !right : !left; // on a phone, labels sit just left of their node (the first column's to the right)
      const tx = toLeft ? n.x - 6 : n.x + nw + 6;
      if ((n.h >= 9 || !narrow) && !n.quiet && !(narrow && left && cols > 2 && !firstLabels)) { // on a phone, a three-column diagram's source is usually named in the title
        const txt = el('text', { x: tx, y: n.y + n.h / 2 + 4, 'text-anchor': toLeft ? 'end' : 'start', class: `sk-label${narrow || n.bare || (!left && !right) ? ' plate' : ''}` }, svg);
        txt.append(document.createTextNode(n.label));
        if (n.bare) continue;
        const s2 = el('tspan', { class: 'sk-val' }, txt); s2.textContent = ` ${fmt(val(n))}`;
      }
    }
    container.prepend(svg);
    svg.querySelectorAll('.sk-label.plate').forEach((t) => { if (t.getBBox().x < 4) t.querySelector('.sk-val')?.remove(); const b = t.getBBox(); // a label too long for a phone drops its figure
      if (b.width) { const r = el('rect', { x: b.x - 4, y: b.y - 0.5, width: b.width + 8, height: b.height + 1, rx: 4, class: 'sk-plate' }, svg); t.before(r); } });
  };
  container.append(tip);
  draw();
  let w = container.clientWidth;
  const ro = new ResizeObserver(() => { if (!container.isConnected) { ro.disconnect(); return; } if (container.clientWidth !== w) { w = container.clientWidth; draw(); } });
  ro.observe(container);
}
