import { h, timeChart, legend } from '../charts.js';
import { load, S, at, fmt, startOf } from '../data.js';
import { viewHead, section, failed, panel, panels, seg, control, table, note } from '../ui.js';
import { rangeControl, controls, C } from './common.js';

const CA = [['IEABCG', 'Goods', C.s1], ['IEABCS', 'Services', C.s2], ['IEABCPI', 'Primary income', C.s3], ['IEABCSI', 'Secondary income', C.s4]];

export const SUBS = [['bop', 'Balance of payments'], ['trade', 'Trade in goods']];

export async function render(root, params, { setParam, sub }) {
  const sink = document.createElement('div');
  const R = (id) => (sub === id ? root : sink);
  root.append(viewHead('Balance of payments and trade', 'The current, capital and financial accounts and the change in reserves, then goods trade with the top 20 partners and what is traded.'));
  let m;
  try { m = await load('macro.json'); } catch (e) { root.append(failed('Balance of payments', e)); return; }

  let freq = params.get('f') === 'a' ? 'a' : 'q';
  let unit = params.get('u') === 'gdp' ? 'gdp' : 'usd';
  const rc = rangeControl(params, setParam, (x0) => { x0_ = x0; draw(); });
  let x0_ = rc.x0;
  R('bop').append(controls(rc.node,
    control('Frequency', seg([['q', 'Quarterly'], ['a', 'Yearly']], freq, (v) => { freq = v; setParam('f', v === 'q' ? null : v); draw(); }, 'Frequency')),
    control('Units', seg([['usd', '$ billions'], ['gdp', '% of GDP']], unit, (v) => { unit = v; setParam('u', v === 'usd' ? null : v); draw(); }, 'Units'))));

  const gdp = S(m, 'GDP'); // $B SAAR
  const q = (id) => S(m, id, 1e-3); // $M -> $B per quarter
  const diff = (a, b) => { const B = new Map(q(b)); return q(a).filter(([t]) => B.has(t)).map(([t, v]) => [t, v - B.get(t)]); };
  const FA = [['di', 'Direct investment', C.s1, () => diff('IEAADI', 'IEAIDI')], ['pi', 'Portfolio', C.s2, () => diff('IEAAPI', 'IEAIPI')],
    ['oi', 'Other investment', C.s3, () => diff('IEAAOI', 'IEAIOI')], ['fd', 'Derivatives', C.s4, () => q('IEAFD')], ['ra', 'Reserve assets', C.accent, () => q('IEAAR')]];

  const toFreq = (pts) => {
    if (freq === 'q') return pts;
    const by = {};
    for (const [t, v] of pts) { const y = new Date(t).getUTCFullYear(); (by[y] ||= []).push(v); }
    return Object.entries(by).filter(([, vs]) => vs.length === 4).map(([y, vs]) => [Date.UTC(+y, 6, 1), vs.reduce((a, b) => a + b, 0)]);
  };
  const toUnit = (pts) => {
    if (unit === 'usd') return pts;
    return pts.map(([t, v]) => {
      if (freq === 'q') { const g = at(gdp, t); return g ? [t, ((v * 4) / g[1]) * 100] : null; }
      const y = new Date(t).getUTCFullYear();
      const gs = gdp.filter(([tt]) => new Date(tt).getUTCFullYear() === y);
      return gs.length === 4 ? [t, (v / (gs.reduce((a, b) => a + b[1], 0) / 4)) * 100] : null;
    }).filter(Boolean);
  };
  const tf = (pts) => toUnit(toFreq(pts));
  const yF = () => (unit === 'gdp' ? (v) => `${v.toFixed(1)}%` : (v) => `$${v.toFixed(0)}B`);
  const tF = () => (unit === 'gdp' ? (v) => `${v.toFixed(2)}%` : (v) => `$${v.toFixed(1)}B`);

  const pCA = panel('Current account and its mix', 'BEA international transactions', { cls: 'span-2', chartCls: 'tall' });
  pCA.head.after(legend([...CA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Current account balance', color: C.accent }]));
  const pFA = panel('Financial account by type', 'BEA (positive means the US lent abroad on net)', { cls: 'span-2', chartCls: 'tall' });
  pFA.head.after(legend([...FA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Net lending or borrowing', color: 'var(--color-ink-2)' }]));
  const pK = panel('Capital account', 'BEA');
  const pR = panel('Reserves: change and level', 'BEA, IMF');
  pR.head.after(legend([{ name: 'Change in reserve assets (BEA)', color: C.s1, box: true }, { name: 'Reserves excluding gold, level ($B, IMF)', color: C.accent }]));
  const tbl = h('div', {});
  R('bop').append(...section('Balance of payments', 'Seasonally adjusted. The current account plus the capital account roughly equals the financial account; the gap is the statistical discrepancy.',
    panels(2, pCA.node, pFA.node, pK.node, pR.node), tbl));

  function draw() {
    const x1 = Date.now();
    timeChart(pCA.body, { series: [...CA.map(([id, n, c]) => ({ name: n, color: c, type: 'bar', stack: true, points: tf(q(id)) })), { name: 'Current account', color: C.accent, points: tf(q('IEABC')) }],
      yFmt: yF(), tipFmt: tF(), freq: freq === 'q' ? 'q' : 'y', x0: x0_, x1, label: 'Current account mix' });
    timeChart(pFA.body, { series: [...FA.map(([, n, c, f]) => ({ name: n, color: c, type: 'bar', stack: true, points: tf(f()) })), { name: 'Net lending or borrowing', color: 'var(--color-ink-2)', points: tf(q('IEANLF')) }],
      yFmt: yF(), tipFmt: tF(), freq: freq === 'q' ? 'q' : 'y', x0: x0_, x1, label: 'Financial account mix' });
    timeChart(pK.body, { series: [{ name: 'Capital account', color: C.s1, type: 'bar', points: tf(q('IEABCP')) }], yFmt: unit === 'gdp' ? (v) => `${v.toFixed(2)}%` : (v) => `$${v.toFixed(1)}B`, tipFmt: tF(), freq: freq === 'q' ? 'q' : 'y', x0: x0_, x1, label: 'Capital account' });
    const lvl = S(m, 'TRESEGUSM052N', 1e-3);
    timeChart(pR.body, { series: [{ name: 'Change in reserve assets', color: C.s1, type: 'bar', points: toFreq(q('IEAAR')) }, { name: 'Reserves level, $B', color: C.accent, points: lvl }],
      yFmt: (v) => `$${v.toFixed(0)}B`, freq: freq === 'q' ? 'q' : 'y', x0: x0_, x1, label: 'Reserves' });
    // yearly table
    const yr = (pts) => { const by = {}; for (const [t, v] of pts) { const y = new Date(t).getUTCFullYear(); (by[y] ||= []).push(v); } return Object.fromEntries(Object.entries(by).filter(([, v]) => v.length === 4).map(([y, v]) => [y, v.reduce((a, b) => a + b, 0)])); };
    const cols = { ca: yr(q('IEABC')), g: yr(q('IEABCG')), s: yr(q('IEABCS')), pi: yr(q('IEABCPI')), si: yr(q('IEABCSI')), k: yr(q('IEABCP')), fa: yr(q('IEANLF')), ra: yr(q('IEAAR')), sd: yr(q('IEASD')) };
    const gy = {}; for (const [t, v] of gdp) { const y = new Date(t).getUTCFullYear(); (gy[y] ||= []).push(v); }
    const years = Object.keys(cols.ca).sort().slice(-10).reverse();
    const b = (v) => (v == null ? 'n/a' : fmt.num(v, 0));
    const tone = (k) => (y) => (cols[k][y] > 0 ? 'pos' : cols[k][y] < 0 ? 'neg' : '');
    tbl.replaceChildren(h('div', { class: 'panels', style: 'margin-top:var(--space-md)' }, h('section', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h3', {}, 'Yearly totals, $ billions'), h('span', { class: 'src' }, 'BEA')),
      table([
        { label: 'Year', get: (y) => y },
        { label: 'Current account', num: true, tone: tone('ca'), get: (y) => b(cols.ca[y]) },
        { label: 'Goods', num: true, get: (y) => b(cols.g[y]) }, { label: 'Services', num: true, get: (y) => b(cols.s[y]) },
        { label: 'Primary income', num: true, get: (y) => b(cols.pi[y]) }, { label: 'Secondary income', num: true, get: (y) => b(cols.si[y]) },
        { label: 'Capital account', num: true, get: (y) => b(cols.k[y]) },
        { label: 'Financial account', num: true, tone: tone('fa'), get: (y) => b(cols.fa[y]) },
        { label: 'Change in reserves', num: true, get: (y) => b(cols.ra[y]) },
        { label: 'Discrepancy', num: true, get: (y) => b(cols.sd[y]) },
        { label: 'Current account, % GDP', num: true, get: (y) => (gy[y]?.length === 4 ? `${((cols.ca[y] / (gy[y].reduce((a, c) => a + c, 0) / 4)) * 100).toFixed(1)}%` : 'n/a') },
      ], years))));
  }
  if (sub === 'bop') draw();
  if (sub !== 'trade') return;

  // ---------------- trade ----------------
  const tBox = h('div', {});
  root.append(...section('Trade in goods', 'Census basis, not seasonally adjusted. Top 20 partners by total trade (exports plus imports).', tBox));
  let tr;
  try { tr = await load('trade.json'); } catch (e) {
    tBox.replaceChildren(panels(1, h('section', { class: 'panel' }, failed('Trade data', new Error('it arrives with the first full update that has the Census key'))))); return;
  }
  let period = params.get('tp') === 'ytd' && tr.partners.ytd ? 'ytd' : 'full';
  let sel = params.get('tc') || null;
  const periodLabel = (p) => (p === 'full' ? `${tr.fullYear}` : `${tr.latest.slice(0, 4)} through ${fmt.month(Date.UTC(+tr.latest.slice(0, 4), +tr.latest.slice(5, 7) - 1, 1)).split(' ')[0]}`);
  const pctl = h('div', { class: 'controls' });
  if (tr.partners.ytd) pctl.append(control('Period', seg([['full', periodLabel('full')], ['ytd', periodLabel('ytd')]], period, (v) => { period = v; setParam('tp', v === 'full' ? null : v); drawTrade(); }, 'Period')));
  const partnersP = h('section', { class: 'panel' });
  const productsP = h('section', { class: 'panel' });
  const historyP = panel('', 'Census, yearly');
  tBox.replaceChildren(pctl, panels(1, partnersP, productsP, historyP.node));
  historyP.node.classList.add('span-all');

  function bars(rows, maxV) {
    return (r) => h('div', { class: 'bar-cell' }, h('i', { style: `width:${Math.max(2, (r[2] / maxV) * 90)}px` }), h('i', { class: 'm', style: `width:${Math.max(2, (r[3] / maxV) * 90)}px` }));
  }
  function productTable(rows) {
    const mx = Math.max(...rows.map((r) => Math.max(r[2], r[3])));
    return table([
      { label: 'Product (HS chapter)', get: (r) => (r[0] === 'other' ? r[1] : `${r[0]} ${r[1].toLowerCase().replace(/^./, (c) => c.toUpperCase())}`) },
      { label: 'Exports', num: true, get: (r) => fmt.bn(r[2], 1) }, { label: 'Imports', num: true, get: (r) => fmt.bn(r[3], 1) },
      { label: 'Balance', num: true, tone: (r) => (r[2] - r[3] >= 0 ? 'pos' : 'neg'), get: (r) => fmt.bn(r[2] - r[3], 1) },
      { label: '', get: bars(rows, mx) },
    ], rows);
  }
  function drawTrade() {
    const P = tr.partners[period];
    const tot = P.totalX + P.totalM;
    const rows = P.rows;
    const mx = Math.max(...rows.map((r) => Math.max(r[2], r[3])));
    const si = sel ? rows.findIndex((r) => r[0] === sel) : -1;
    partnersP.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `Top 20 partners, ${periodLabel(period)}`), h('span', { class: 'src' }, `US total: exports ${fmt.bn(P.totalX)}, imports ${fmt.bn(P.totalM)}`)),
      legend([{ name: 'Exports', color: 'var(--color-cool)', box: true }, { name: 'Imports', color: 'var(--series-3)', box: true }]),
      table([
        { label: 'Partner', get: (r) => r[1] },
        { label: 'Exports', num: true, get: (r) => fmt.bn(r[2], 1) }, { label: 'Imports', num: true, get: (r) => fmt.bn(r[3], 1) },
        { label: 'Balance', num: true, tone: (r) => (r[2] - r[3] >= 0 ? 'pos' : 'neg'), get: (r) => fmt.bn(r[2] - r[3], 1) },
        { label: 'Share of trade', num: true, get: (r) => `${(((r[2] + r[3]) / tot) * 100).toFixed(1)}%` },
        { label: '', get: bars(rows, mx) },
      ], rows, { selected: si, onRow: (r) => { sel = sel === r[0] ? null : r[0]; setParam('tc', sel); drawTrade(); } }),
      note('Select a partner to see what the US trades with it.'));
    const name = sel ? rows.find((r) => r[0] === sel)?.[1] : null;
    const prods = sel ? tr.partnerProducts?.[sel] : tr.products[period]; // never the all-country table under one partner's name
    productsP.replaceChildren(h('div', { class: 'panel-head' },
      h('h3', {}, name ? `What the US trades with ${name}, ${tr.fullYear}` : `What the US trades, ${periodLabel(period)}`),
      name ? h('button', { class: 'btn', type: 'button', onclick: () => { sel = null; setParam('tc', null); drawTrade(); } }, 'Show all partners') : h('span', { class: 'src' }, 'Largest chapters by total trade')),
      prods ? productTable(prods) : note('The product figures for this partner could not be downloaded in the last update. They return with the next one.'));
    // history
    const ys = Object.keys(tr.history).sort();
    const pick = (i) => ys.map((y) => [Date.UTC(+y, 6, 1), sel ? tr.history[y][sel]?.[i] : tr.history[y]._total?.[i]]).filter((p) => p[1] != null);
    const xs = pick(0), msr = pick(1);
    const bal = xs.map(([t, v], i) => [t, v - (msr[i]?.[1] ?? 0)]);
    historyP.head.querySelector('h3').textContent = `${name || 'All partners'}: exports, imports and balance over ten years`;
    const lg = legend([{ name: 'Exports', color: C.s1 }, { name: 'Imports', color: C.s3 }, { name: 'Balance', color: C.accent, box: true }]);
    historyP.head.nextSibling?.classList?.contains('legend') ? historyP.head.nextSibling.replaceWith(lg) : historyP.head.after(lg);
    timeChart(historyP.body, { series: [{ name: 'Balance', color: C.accent, type: 'bar', points: bal }, { name: 'Exports', color: C.s1, points: xs }, { name: 'Imports', color: C.s3, points: msr }],
      yFmt: (v) => `$${v.toFixed(0)}B`, freq: 'y', label: 'Trade history' });
  }
  drawTrade();
  void startOf;
}
