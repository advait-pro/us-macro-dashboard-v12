// Market value of the listed companies in an industry: a heatmap, the split by group, and the full list.
// Used by Banking, Oil and gas, and Power and utilities.
import { h } from '../charts.js';
import { load, fmt, T } from '../data.js';
import { section, failed, panel, panels, readingCell, note, table, seg, control } from '../ui.js';
import { controls } from './common.js';
import { treemap, heatKey } from '../treemap.js';

const bn = (v) => (v >= 1000 ? `$${(v / 1000).toFixed(2)} trillion` : v >= 100 ? `$${v.toFixed(0)} billion` : `$${v.toFixed(1)} billion`);
const pc = (v) => (v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`);
const SPANS = [['d1', '1 day'], ['m3', '3 months'], ['y1', '1 year']], CAP = { d1: 4, m3: 25, y1: 60 };

export async function companies(root, key, { params, setParam }, extra = '') {
  let d;
  try { d = (await load('companies.json'))[key]; } catch (e) { root.append(failed('Company values', e)); return; }
  const items = d.items, tot = items.reduce((a, x) => a + x.cap, 0), top5 = items.slice(0, 5).reduce((a, x) => a + x.cap, 0);
  const y = items.filter((x) => x.y1 != null), was = y.reduce((a, x) => a + x.cap / (1 + x.y1 / 100), 0), now = y.reduce((a, x) => a + x.cap, 0);
  const up = y.filter((x) => x.y1 > 0).length;
  root.append(panels(4,
    readingCell({ label: `Market value of ${items.length} companies`, value: bn(tot), when: fmt.date(T(d.asof)) }),
    readingCell({ label: 'Largest', value: items[0].name, deltaText: bn(items[0].cap), delta: 0 }),
    readingCell({ label: 'Share held by the five largest', value: `${((top5 / tot) * 100).toFixed(0)}%`, when: 'calculated' }),
    readingCell({ label: 'Share prices over a year, weighted by size', value: pc((now / was - 1) * 100), deltaText: `${up} of ${y.length} are higher`, delta: 0 })));
  let span = SPANS.some(([k]) => k === params.get('span')) ? params.get('span') : 'y1';
  const box = h('div', {});
  const draw = () => box.replaceChildren(treemap({ groups: true, cap: CAP[span], fmt: pc, label: 'Companies by market value',
    items: items.map((x) => ({ id: x.t, label: x.t, sub: x.name, v: x.cap, c: x[span], group: x.g,
      tip: [['Market value', bn(x.cap)], ['Share price', `$${x.px.toFixed(2)}`], ...SPANS.map(([k, n]) => [n, pc(x[k])]), ['Close', fmt.date(T(x.asof))]] })) }), heatKey(CAP[span], pc, 'Fell', 'Rose'));
  root.append(...section('Who is worth what', 'Each tile is a company. Its size is its market value and its colour is the change in its share price.'),
    controls(control('Change over', seg(SPANS, span, (v) => { span = v; setParam('span', v === 'y1' ? null : v); draw(); }, 'Change over'))), box);
  draw();
  const p = panel('Market value by group, $ billions', 'Prices: Yahoo Finance. Shares: SEC filings · Calculated');
  root.append(...section('Which part of the industry is worth most'), panels(1, p.node));
  const by = Object.fromEntries(d.groups.map((g) => [g, items.filter((x) => x.g === g).reduce((a, x) => a + x.cap, 0)]));
  const gs = d.groups.slice().sort((a, b) => by[b] - by[a]);
  p.body.className = 'pw-bars';
  p.body.append(...gs.map((g) => h('div', { class: 'pw-bar' }, h('span', { class: 'n' }, g), h('span', { class: 't' }, h('i', { style: `width:${(by[g] / by[gs[0]]) * 100}%;background:var(--series-1)` })), h('b', {}, by[g] >= 100 ? Math.round(by[g]).toLocaleString('en-US') : by[g].toFixed(1)))));
  root.append(...section('Every company', 'Largest first.'), table([
    { label: 'Company', get: (x) => x.name }, { label: 'Ticker', get: (x) => x.t }, { label: 'Group', get: (x) => x.g },
    { label: 'Market value, $bn', num: true, get: (x) => x.cap.toFixed(1) }, { label: 'Price, $', num: true, get: (x) => x.px.toFixed(2) },
    ...SPANS.map(([k, n]) => ({ label: n, num: true, get: (x) => pc(x[k]), tone: (x) => (x[k] > 0 ? 'up' : x[k] < 0 ? 'down' : '') })),
    { label: 'Shares counted', get: (x) => fmt.month(T(x.shares_asof)) }], items));
  root.append(note(`Market value = latest close × the common shares on the cover of the company's latest quarterly or annual SEC filing, with all classes of common stock added together (calculated). A utility group reports together with its subsidiaries; only the parent's shares are counted. The groups are assigned by this site. Foreign companies that file no quarterly report with the SEC are left out. ${extra}`));
}
