import { h, timeChart, legend } from '../charts.js';
import { load, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, seg, control, select, note } from '../ui.js';
import { C } from './common.js';

const METRICS = {
  bal: { label: 'Budget balance, % of state GDP', short: 'Balance', diverging: true, f: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`, about: 'General revenue minus general spending, divided by state GDP. Negative means the state spent more than it took in that fiscal year; states cover gaps from reserves or borrowing, so this is not a legal deficit.' },
  debt: { label: 'Debt, % of state GDP', short: 'Debt', f: (v) => v.toFixed(1), about: 'State government debt outstanding at the end of the fiscal year (not local governments), divided by state GDP.' },
  tax: { label: 'Own taxes, % of general revenue', short: 'Own taxes', f: (v) => v.toFixed(0), about: 'Taxes the state collects itself as a share of general revenue. The rest is mostly federal transfers, plus fees and charges.' },
  fed: { label: 'Federal transfers, % of general revenue', short: 'Federal transfers', f: (v) => v.toFixed(0), about: 'Money from the federal government (Medicaid, highways, education) as a share of general revenue.' },
};

const GRID = {
  ME: [10, 0], WI: [5, 1], VT: [9, 1], NH: [10, 1],
  WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], MI: [6, 2], NY: [8, 2], MA: [9, 2],
  OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3], RI: [10, 3],
  CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4],
  AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5],
  OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6],
  HI: [0, 7], AK: [1, 7], TX: [3, 7], FL: [8, 7],
};

function scaleFor(metric, values) {
  if (METRICS[metric].diverging) {
    const cuts = [-2, -0.5, 0.5, 2];
    const fills = ['var(--color-bad)', 'var(--color-bad-soft)', 'var(--color-paper-3)', 'var(--color-ok-soft)', 'var(--color-ok)'];
    const idx = (v) => cuts.filter((c) => v > c).length;
    return { fill: (v) => fills[idx(v)], strong: (v) => idx(v) === 0 || idx(v) === 4, legend: ['below −2', '−2 to −0.5', '−0.5 to 0.5', '0.5 to 2', 'above 2'].map((l, i) => [fills[i], l]) };
  }
  const xs = values.filter((v) => v != null).sort((a, b) => a - b);
  const q = (p) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
  const cuts = [q(0.2), q(0.4), q(0.6), q(0.8)];
  const fills = [0, 1, 2, 3, 4].map((i) => `var(--heat-${i})`);
  const idx = (v) => cuts.filter((c) => v > c).length;
  const f = METRICS[metric].f;
  return { fill: (v) => fills[idx(v)], strong: (v) => idx(v) >= 3, legend: fills.map((c, i) => [c, i === 0 ? `under ${f(cuts[0])}` : i === 4 ? `over ${f(cuts[3])}` : `${f(cuts[i - 1])} to ${f(cuts[i])}`]) };
}

export async function render(root, params, { setParam }) {
  root.append(viewHead('States', 'State government finances against the size of each state\'s economy: the budget balance and debt as a share of state GDP, and how much of their revenue states raise in their own taxes.'));
  let s;
  try { s = await load('states.json'); } catch (e) { root.append(failed('State finances', e)); return; }
  const years = s.years.filter((y) => Object.values(s.rows).some((r) => r[y]?.bal !== undefined || r[y]?.tax !== undefined));
  let metric = METRICS[params.get('m')] ? params.get('m') : 'bal';
  let year = years.includes(params.get('y')) ? params.get('y') : years[years.length - 1];
  let state = s.names[params.get('st')] ? params.get('st') : 'CA';
  const codes = Object.keys(s.names).filter((c) => years.some((y) => s.rows[c]?.[y]?.tax !== undefined));

  const ctl = h('div', { class: 'controls' },
    control('Measure', seg(Object.entries(METRICS).map(([k, v]) => [k, v.short]), metric, (v) => { metric = v; setParam('m', v === 'bal' ? null : v); draw(); }, 'Measure')),
    control('Year', select(years.slice().reverse().map((y) => [y, y]), year, (v) => { year = v; setParam('y', v === years[years.length - 1] ? null : v); draw(); }, 'Year')));
  const mapPanel = h('section', { class: 'panel' });
  const detail = panel('', 'Census Annual Survey of State Government Finances, BEA');
  const heatPanel = h('section', { class: 'panel span-all' });
  root.append(ctl, panels(2, mapPanel, detail.node, heatPanel), note('State fiscal years mostly end June 30; state GDP is for the calendar year. Census publishes each fiscal year about 18 months after it ends.'));

  function draw() {
    const M = METRICS[metric];
    const val = (st, y) => s.rows[st]?.[y]?.[metric];
    const all = codes.flatMap((c) => years.map((y) => val(c, y)));
    const sc = scaleFor(metric, all);
    // map
    const tiles = codes.filter((c) => GRID[c]).map((c) => {
      const v = val(c, year);
      const b = h('button', { class: `tile${v == null ? ' na' : sc.strong(v) ? ' dark-text' : ''}`, type: 'button', 'aria-pressed': String(c === state),
        'aria-label': `${s.names[c]}: ${v == null ? 'no data' : M.f(v)}`, style: `grid-column:${GRID[c][0] + 1};grid-row:${GRID[c][1] + 1};${v == null ? '' : `background:${sc.fill(v)}`}` },
      c, h('small', {}, v == null ? '' : M.f(v)));
      b.addEventListener('click', () => { state = c; setParam('st', c); draw(); });
      return b;
    });
    const us = val('US', year);
    mapPanel.replaceChildren(
      h('div', { class: 'panel-head' }, h('h3', {}, `${M.label}, ${year}`), h('span', { class: 'src' }, `All states: ${us == null ? 'n/a' : M.f(us)}`)),
      h('div', { class: 'tilemap', style: 'grid-template-columns:repeat(11,minmax(0,1fr))' }, tiles),
      h('div', { class: 'scale', style: 'margin-top:var(--space-sm);flex-wrap:wrap' }, sc.legend.map(([c, l]) => h('span', { style: 'display:inline-flex;align-items:center;gap:4px' }, h('i', { style: `background:${c}` }), l))),
      h('p', { class: 'note', style: 'margin-top:var(--space-sm)' }, M.about));
    // detail for one state
    detail.head.querySelector('h3').textContent = `${s.names[state]} against all states`;
    const pts = (st, k) => years.map((y) => [Date.UTC(+y, 5, 30), s.rows[st]?.[y]?.[k]]).filter((p) => p[1] != null);
    const r = s.rows[state]?.[year] || {};
    const lg = legend([{ name: s.names[state], color: C.accent }, { name: 'All states', color: C.ref }]);
    detail.head.nextSibling?.classList?.contains('legend') ? detail.head.nextSibling.replaceWith(lg) : detail.head.after(lg);
    timeChart(detail.body, { series: [{ name: s.names[state], color: C.accent, points: pts(state, metric) }, { name: 'All states', color: C.ref, points: pts('US', metric) }],
      yFmt: (v) => M.f(v), freq: 'y', zero: M.diverging, label: `${M.label}, ${s.names[state]}` });
    let facts = detail.node.querySelector('.facts');
    if (!facts) { facts = h('div', { class: 'facts' }); detail.node.append(facts); }
    facts.replaceChildren(h('p', { class: 'note', style: 'margin-top:var(--space-sm)' },
      `${year}: general revenue ${fmt.bn(r.genRevB, 1)}, general spending ${fmt.bn(r.genExpB, 1)}, debt ${fmt.bn(r.debtB, 1)}, own taxes ${fmt.bn(r.taxesB, 1)}, state GDP ${fmt.bn(r.gsp, 0)}.`));
    // heatmap: states by year
    const order = codes.slice().sort((a, b) => (val(b, year) ?? -1e9) - (val(a, year) ?? -1e9));
    const row = (c, cls = '') => h('tr', { class: cls }, h('th', { scope: 'row' }, c === 'US' ? 'All states' : s.names[c]), years.map((y) => {
      const v = val(c, y);
      const td = h('td', { class: v == null ? 'na' : sc.strong(v) ? 'dark-text' : '', style: v == null ? null : `background:${sc.fill(v)}`, 'aria-selected': String(c === state && y === year), tabindex: '0', title: `${c === 'US' ? 'All states' : s.names[c]}, ${y}` }, v == null ? 'n/a' : M.f(v));
      const pick = () => { if (c !== 'US') { state = c; setParam('st', c); } year = y; setParam('y', y === years[years.length - 1] ? null : y); ctl.querySelector('select').value = y; draw(); };
      td.addEventListener('click', pick);
      td.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
      return td;
    }));
    heatPanel.replaceChildren(
      h('div', { class: 'panel-head' }, h('h3', {}, `${M.label}, every state and year`), h('span', { class: 'src' }, `sorted by ${year}; select a cell to see that state`)),
      h('div', { class: 'table-wrap' }, h('table', { class: 'heat' },
        h('thead', {}, h('tr', {}, h('th', {}, 'State'), years.map((y) => h('th', { class: 'year', scope: 'col' }, y)))),
        h('tbody', {}, row('US', 'us'), order.map((c) => row(c))))));
  }
  draw();
}
