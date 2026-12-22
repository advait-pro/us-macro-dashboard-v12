// 2027 outlook, one page per country and one for commodities: each bank's published forecasts at a glance.
import { h } from '../charts.js';
import { load, last, fmt } from '../data.js';
import { section, panel, panels, note, readingCell, seg, failed } from '../ui.js';
import { controls } from './common.js';
import { dotRows } from '../bars.js';

export const PAGES = [['eu', 'EU'], ['uk', 'UK'], ['india', 'India'], ['china', 'China'], ['japan', 'Japan'], ['brazil', 'Brazil'],
  ['argentina', 'Argentina'], ['canada', 'Canada'], ['commodities', 'Commodities']];
const BANKS = [['gs', 'Goldman Sachs'], ['jpm', 'J.P. Morgan'], ['ms', 'Morgan Stanley'], ['citi', 'Citi'], ['bofa', 'Bank of America'],
  ['wf', 'Wells Fargo'], ['barc', 'Barclays'], ['ubs', 'UBS'], ['hsbc', 'HSBC']];
const LB_PER_TONNE = 2204.6226;

const mid = (c) => (c == null ? null : c.v ?? (c.lo != null && c.hi != null ? (c.lo + c.hi) / 2 : null));
const median = (xs) => { const a = [...xs].sort((p, q) => p - q), k = a.length >> 1; return !a.length ? null : a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };
// thousands separators, with halves rounded up so 2.85 reads 2.9
const num = (v, d) => (Math.round((v + 1e-9) * 10 ** d) / 10 ** d).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtOf = (m) => (v) => (m.unit === '%' ? `${num(v, m.dec)}%` : m.unit === '$' ? `$${num(v, m.dec)}` : num(v, m.dec));
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

// today's level for a measure, where the site has one
function today(key, mk, wr, live) {
  if (!key) return null;
  const [k, ref] = [key.split(':')[0], key.slice(key.indexOf(':') + 1)];
  const heat = mk?.heat || {}, by = (g, f) => { const i = (heat[g]?.items || heat[g] || []).find(f); return i ? { v: i.px, d: i.asof } : null; };
  if (k === 'policy') { const p = wr?.policy?.[ref], s = last(p?.steps || []); return s ? { v: s[1], d: p.asof } : null; }
  if (k === 'yield') { const p = last(wr?.yields?.[ref]?.points || []); return p ? { v: p[1], d: p[0] } : null; }
  if (k === 'idx') return by('world', (i) => i.symbol === ref);
  if (k === 'fx') return by('forex', (i) => (i.name ?? i.t) === ref);
  const lq = { 'Brent crude': 'brent', 'WTI crude': 'wti' }[ref], q = lq && live?.quotes?.[lq]; // the same quote as the US page
  if (k === 'cm' && q?.price) return { v: q.price, d: q.time.slice(0, 10) };
  if (k === 'cm') return by('commodities', (i) => i.t === ref);
  if (k === 'cu') { const c = by('commodities', (i) => i.t === 'Copper'); return c ? { v: c.v * LB_PER_TONNE, d: c.d } : null; }
  if (k === 'q') return by('outlook', (i) => i.c === ref);
  return null;
}

export async function worldOutlook(root, params, setParam, id) {
  let w, mk, wr, live;
  try { w = await load('outlook_world.json'); } catch (e) { root.append(failed('Country outlooks', e)); return; }
  [mk, wr, live] = await Promise.all(['markets.json', 'worldrates.json', 'live.json'].map((f) => load(f).catch(() => null)));
  const P = w.pages[id], avg = id === 'commodities' && params.get('h') === 'avg';
  const { metrics, f, refs } = avg ? P.avg : P;
  const keys = Object.keys(metrics), src = w.sources;
  const now = Object.fromEntries(keys.map((k) => [k, today(metrics[k].now, mk, wr, live)]));
  const groups = [['Global banks', BANKS], ['Local banks, brokers and research houses', P.local], ['Other houses', P.other]]
    .map(([t, g]) => [t, (g || []).filter(([b]) => f[b])]).filter(([, g]) => g.length);
  const banks = groups.flatMap(([, g]) => g), silent = BANKS.filter(([b]) => !f[b]).map(([, n]) => n);
  // medians use only forecasts made on the column's own basis: b marks a different one, y a nearby date (shown in the charts with a star)
  const med = Object.fromEntries(keys.map((k) => {
    const vs = banks.map(([b, n]) => [n, f[b][k]]).filter(([, c]) => c && !c.b && !c.y && mid(c) != null);
    return [k, { v: median(vs.map(([, c]) => mid(c))), n: vs.length, who: vs[0]?.[0] }];
  }));

  if (id === 'commodities') {
    root.append(controls(seg([['end', 'End of 2027'], ['avg', '2027 average']], avg ? 'avg' : 'end', (v) => setParam('h', v === 'end' ? null : v), 'Forecast for')));
  }

  root.append(panels(3, ...keys.filter((k) => metrics[k].card !== 0).map((k) => {
    const m = metrics[k], g = fmtOf(m), { v, n, who } = med[k], t = now[k];
    const others = banks.filter(([b]) => f[b][k]).length;
    let gap = null;
    if (v != null && t) {
      gap = m.unit === '%' ? `${v >= t.v ? '+' : '−'}${Math.abs(v - t.v).toFixed(2)} points from ${g(t.v)} now`
        : `${v >= t.v ? '+' : '−'}${Math.abs((v / t.v - 1) * 100).toFixed(1)}% from ${g(t.v)} now`;
    }
    return readingCell({
      label: m.label, value: v == null ? (others ? 'See table' : 'None found') : g(v), deltaText: gap,
      when: v == null ? (others ? 'No house gives a level on this basis' : 'No public figure found from any house') : n === 1 ? `${who} only` : `Median of ${n} houses`,
    });
  })));

  const cell = (c, k) => {
    if (!c) return h('td', { class: 'num na' }, '–');
    const g = fmtOf(metrics[k]), s = src[c.s];
    const txt = c.txt ?? (c.lo != null ? `${g(c.lo)} to ${g(c.hi)}` : g(c.v));
    const tip = [c.note, c.bull != null ? `Bull case ${g(c.bull)}` : null, c.bear != null ? `Worst case ${g(c.bear)}` : null, `Source: ${s[0]}`].filter(Boolean).join('. ');
    return h('td', { class: 'num' }, h('a', { href: s[1], target: '_blank', rel: 'noopener', title: tip }, txt), c.b || c.y ? h('small', {}, c.b || c.y) : null);
  };
  const row = (name, fs, cls = '') => h('tr', { class: cls }, h('th', { scope: 'row' }, name), keys.map((k) => cell(fs[k], k)));
  const tbl = h('div', { class: 'table-wrap' }, h('table', { class: 'data matrix calls' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'House'), keys.map((k) => h('th', { class: 'num', scope: 'col' }, metrics[k].short)))),
    h('tbody', {}, groups.flatMap(([t, g]) => [groups.length > 1 ? h('tr', { class: 'group-row' }, h('th', { colspan: keys.length + 1, scope: 'rowgroup' }, t)) : null, ...g.map(([b, n]) => row(n, f[b]))]),
      h('tr', { class: 'median-row' }, h('th', { scope: 'row' }, 'Median of houses'), keys.map((k) => h('td', { class: 'num' }, med[k].v == null ? '–' : fmtOf(metrics[k])(med[k].v)))),
      refs.map((r) => row(r.name, r.f, 'anchor-row')),
      keys.some((k) => now[k]) ? h('tr', { class: 'anchor-row' }, h('th', { scope: 'row' }, 'Latest'), keys.map((k) => h('td', { class: 'num' }, now[k] ? [fmtOf(metrics[k])(now[k].v), h('small', {}, fmt.date(Date.parse(now[k].d)))] : '–'))) : null)));
  root.append(...section(`House by house on ${P.name}`, 'Every number links to where it was published. A dash means no public figure was found, not that the house has no view.', tbl,
    note(`${silent.length ? `No public ${avg ? '2027 averages' : '2027 forecasts'} found from ${list(silent)}. ` : ''}Small text under a number marks a different date or measure from the rest of its column; those are left out of the median. ${P.note}`)));

  // one dot panel per measure that has at least two figures to compare
  const dots = keys.map((k) => {
    const m = metrics[k], g = fmtOf(m);
    const pick = (n, c, anchor) => (c && !c.b && mid(c) != null ? [{ label: c.y ? `${n}*` : n, v: c.v ?? null, lo: c.lo, hi: c.hi, bull: c.bull, bear: c.bear, note: [c.y, c.note].filter(Boolean).join('. ') || null, anchor }] : []);
    const at = (r) => r.v ?? (r.lo + r.hi) / 2;
    const rows = [...banks.flatMap(([b, n]) => pick(n, f[b][k])).sort((p, q) => at(q) - at(p)), ...refs.flatMap((r) => pick(r.name, r.f[k], true))];
    if (rows.length < 2) return null;
    const star = rows.some((r) => r.label.endsWith('*')), cases = rows.some((r) => r.bull != null || r.bear != null);
    const p = panel(m.label, cases ? 'Small circles are a house\'s high and low cases' : star ? '* A nearby date or fiscal year; tap for which' : 'Dots are forecasts, bars are ranges');
    dotRows(p.body, { rows, fmt: g, now: now[k]?.v, label: m.label });
    return p.node;
  }).filter(Boolean);
  if (dots.length) {
    const grid = panels(2, ...dots); grid.classList.add('fill-last');
    root.append(...section('Every call, measure by measure', 'Highest at the top. The orange line is the latest level, where there is one. Grey italic rows are surveys and central banks, for comparison.', grid));
  }

  const used = [...new Set([...banks.flatMap(([b]) => Object.values(f[b])), ...refs.flatMap((r) => Object.values(r.f))].map((c) => c.s))];
  root.append(...section('Sources', `Compiled by hand on ${fmt.date(Date.parse(w.asOf))}. Banks sell their full reports to clients, so most figures come from press coverage or public summaries. They do not update by themselves; the latest levels do.`,
    h('ul', { class: 'src-list cols' }, used.map((s) => h('li', {}, h('a', { href: src[s][1], target: '_blank', rel: 'noopener' }, src[s][0]), src[s][2] ? `, ${src[s][2].length > 7 ? fmt.date(Date.parse(src[s][2])) : fmt.month(Date.parse(`${src[s][2]}-01`))}` : '')))));
}
