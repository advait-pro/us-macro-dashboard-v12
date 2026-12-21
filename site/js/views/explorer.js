// Any-day curve explorer: pick a date, see the curve then and 1, 3, 6 and 12 months earlier.
import { h, categoryChart, legend } from '../charts.js';
import { iso, T, monthsBefore, fmt } from '../data.js';
import { panel, table, note } from '../ui.js';
import { C } from './common.js';

export const OFFSETS = [[1, '1 month earlier', C.s2], [3, '3 months earlier', C.s1], [6, '6 months earlier', C.s3], [12, '1 year earlier', C.ref]];

// dates: sorted ISO dates with data; curveOn(iso) -> {values: {cat: v}}; cats(curves) -> ordered labels
export function explorer({ title, src, dates, curveOn, catsOf, catFmt, yFmt, diffFmt, params, setParam, key, liveLabel, levels = false, compare = '1,3,6,12', extraControls = [], onDate }) {
  const minD = dates[0], maxD = dates[dates.length - 1];
  let sel = params.get(`${key}d`);
  if (!sel || sel < minD || sel > maxD) sel = maxD;
  let on = new Set((params.get(`${key}c`) || compare).split(',').filter(Boolean).map(Number));

  const p = panel(title, src, { cls: 'span-all', chartCls: 'tall' });
  const dateIn = h('input', { type: 'date', min: minD, max: maxD, value: sel, 'aria-label': 'Curve date' });
  const latestBtn = h('button', { class: 'btn', type: 'button' }, liveLabel || 'Latest');
  const toggles = h('div', { class: 'seg', role: 'group', 'aria-label': 'Compare with' }, OFFSETS.map(([n, label]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(on.has(n)) }, label.replace(' earlier', ''));
    b.addEventListener('click', () => {
      if (on.has(n)) on.delete(n); else on.add(n);
      b.setAttribute('aria-pressed', String(on.has(n)));
      const c = [...on].sort((a, b_) => a - b_).join(',') || '0'; setParam(`${key}c`, c === compare ? null : c);
      draw();
    });
    return b;
  }));
  const ctrl = h('div', { class: 'controls' },
    ...extraControls,
    h('label', { class: 'control' }, 'Date', dateIn), latestBtn,
    h('span', { class: 'control' }, 'Compare with', toggles));
  const legendBox = h('div', {});
  const tableBox = h('div', {});
  const noteBox = h('div', {});
  p.head.after(ctrl, legendBox);
  p.node.append(tableBox, noteBox);

  const nearest = (d) => {
    // the last date with data on or before d
    let lo = 0, hi = dates.length - 1, best = null;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (dates[m] <= d) { best = dates[m]; lo = m + 1; } else hi = m - 1; }
    return best;
  };

  function draw() {
    const d0 = nearest(sel) || maxD;
    const curves = [{ label: d0 === maxD && liveLabel ? `${fmt.date(T(d0))} (${liveLabel.toLowerCase()})` : fmt.date(T(d0)), date: d0, color: C.accent, curve: curveOn(d0), main: true }];
    for (const [n, label, color] of OFFSETS) {
      if (!on.has(n)) continue;
      const d = nearest(iso(monthsBefore(T(d0), n)));
      if (!d) continue;
      curves.push({ label: `${label}, ${fmt.date(T(d))}`, short: label, date: d, color, curve: curveOn(d) });
    }
    const cats = catsOf(curves.map((c) => c.curve));
    legendBox.replaceChildren(legend(curves.map((c) => ({ name: c.label, color: c.color }))));
    categoryChart(p.body, { cats, catFmt, yFmt, series: curves.map((c) => ({ name: c.short || 'Selected date', color: c.color, values: c.curve.values, thin: !c.main, dots: c.main })), label: title });
    const main = curves[0];
    tableBox.replaceChildren(table([
      { label: 'Contract', get: (c) => catFmt(c, true) },
      { label: levels && main.date === maxD && liveLabel ? 'Today' : fmt.date(T(main.date)), num: true, get: (c) => (main.curve.values[c] != null ? yFmt(main.curve.values[c]) : 'n/a') },
      ...curves.slice(1).flatMap((cv) => [...(levels ? [{ label: cv.short.replace('earlier', 'ago'), num: true, get: (c) => (cv.curve.values[c] != null ? yFmt(cv.curve.values[c]) : 'n/a') }] : []), { label: levels ? 'Change' : `vs ${cv.short}`, num: true,
        tone: (c) => { const a = main.curve.values[c], b = cv.curve.values[c]; return a == null || b == null ? '' : a - b > 0 ? 'pos' : a - b < 0 ? 'neg' : ''; },
        get: (c) => { const a = main.curve.values[c], b = cv.curve.values[c]; return a == null || b == null ? 'n/a' : diffFmt(a - b); } }]),
    ], cats));
    tableBox.firstChild.firstChild.querySelector('th').textContent = catFmt.header || 'Point';
    const partial = curves.filter((c) => c.curve.partial);
    noteBox.replaceChildren(...(partial.length ? [note(partial[0].curve.partial)] : []));
    if (onDate) onDate(d0);
  }
  dateIn.addEventListener('change', () => { if (dateIn.value) { sel = dateIn.value; setParam(`${key}d`, sel === maxD ? null : sel); draw(); } });
  latestBtn.addEventListener('click', () => { sel = maxD; dateIn.value = maxD; setParam(`${key}d`, null); draw(); });
  draw();
  return { node: p.node, redraw: draw, setDates: null };
}
