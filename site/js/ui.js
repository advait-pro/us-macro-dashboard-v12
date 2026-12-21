// Building blocks for the views: headings, panels, segmented controls, readings and tables.
import { h, empty } from './charts.js';

export function viewHead(title, sub) {
  return h('div', { class: 'view-head' }, h('div', {}, h('h1', {}, title), sub ? h('p', {}, sub) : null));
}

export function section(title, sub, ...kids) {
  return [h('div', { class: 'section-title' }, h('h2', {}, title), sub ? h('p', {}, sub) : null), ...kids];
}

// a panel with a title, a source line and a body; returns {node, body}
export function panel(title, src, { cls = '', chartCls = '' } = {}) {
  const body = h('div', { class: `chart ${chartCls}` });
  const node = h('section', { class: `panel ${cls}` },
    h('div', { class: 'panel-head' }, h('h3', {}, title), src ? h('span', { class: 'src' }, src) : null), body);
  return { node, body, head: node.firstChild };
}

export function panels(cols, ...kids) {
  return h('div', { class: `panels cols-${cols}` }, ...kids);
}

export function seg(options, value, onChange, label) {
  const wrap = h('div', { class: 'seg', role: 'group', 'aria-label': label });
  const btns = options.map(([v, text]) => {
    const b = h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => {
      btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      onChange(v);
    } }, text);
    return b;
  });
  wrap.append(...btns);
  return wrap;
}

export function control(label, input) {
  return h('label', { class: 'control' }, label, input);
}

export function select(options, value, onChange, label) {
  const s = h('select', { 'aria-label': label, onchange: (e) => onChange(e.target.value) },
    options.map(([v, text]) => h('option', { value: v, selected: v === value }, text)));
  return s;
}

export function readingCell({ label, value, delta, deltaText, when, big = false }) {
  const cls = delta === undefined || delta === null ? 'flat' : delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  return h('div', { class: 'reading-cell' },
    h('span', { class: 'label' }, label),
    h('span', { class: `reading${big ? ' lg' : ''}` }, value),
    deltaText ? h('span', { class: `delta ${cls}` }, deltaText) : null,
    when ? h('span', { class: 'when' }, when) : null);
}

export function table(cols, rows, { onRow, selected } = {}) {
  const t = h('table', { class: 'data' },
    h('thead', {}, h('tr', {}, cols.map((c) => h('th', { class: c.num ? 'num' : '', scope: 'col' }, c.label)))),
    h('tbody', {}, rows.map((r, i) => {
      const tr = h('tr', { class: onRow ? 'clickable' : '', 'aria-selected': selected !== undefined ? String(selected === i) : null, tabindex: onRow ? '0' : null },
        cols.map((c) => {
          const v = c.get(r);
          const cls = [c.num ? 'num' : '', c.tone ? c.tone(r) : ''].join(' ').trim();
          return h('td', { class: cls }, v);
        }));
      if (onRow) {
        tr.addEventListener('click', () => onRow(r, i));
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRow(r, i); } });
      }
      return tr;
    })));
  return h('div', { class: 'table-wrap' }, t);
}

export function loading() {
  return h('div', { class: 'skeleton', 'aria-label': 'Loading' });
}

export function failed(what, err) {
  return empty(`${what} could not be loaded.`, `${err?.message || err}. The next scheduled update will try again.`);
}

export function note(...text) {
  return h('p', { class: 'note' }, ...text);
}
