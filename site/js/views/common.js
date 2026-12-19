import { h } from '../charts.js';
import { seg, control } from '../ui.js';
import { startOf } from '../data.js';

export const RANGES = [['1Y', '1Y'], ['3Y', '3Y'], ['5Y', '5Y'], ['10Y', '10Y']];

// a range control kept in the URL; calls redraw(x0) on change
export function rangeControl(params, setParam, redraw, def = '10Y', ranges = RANGES) {
  let r = params.get('r') || def;
  if (!ranges.some(([v]) => v === r)) r = def;
  const c = control('Range', seg(ranges, r, (v) => { setParam('r', v === def ? null : v); redraw(startOf(v)); }, 'Time range'));
  return { node: c, x0: startOf(r) };
}

export const C = {
  s1: 'var(--series-1)', s2: 'var(--series-2)', s3: 'var(--series-3)', s4: 'var(--series-4)',
  ref: 'var(--series-ref)', accent: 'var(--color-accent)', ok: 'var(--color-ok)', bad: 'var(--color-bad)', cool: 'var(--color-cool)',
};

export function controls(...kids) {
  return h('div', { class: 'controls' }, ...kids);
}
