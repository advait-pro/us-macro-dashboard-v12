import { h, sankey } from '../charts.js';
import { load, S, T, fmt, yoy, contractLabel } from '../data.js';
import { viewHead, section, failed, panel, panels, table, seg, control, select, note, loading } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { explorer } from './explorer.js';
import { liveCells } from './overview.js';

const MARKETS = [['wti', 'WTI crude'], ['brent', 'Brent crude'], ['ng', 'Henry Hub gas']];

export const SUBS = [['prices', 'Live and spot prices'], ['curves', 'Futures curves']];

// where US energy comes from and goes: a page of its own under US
export const energyflows = { render: (root, params, ctx) => render(root, params, { ...ctx, sub: 'flows' }) };

export async function render(root, params, ctx) {
  const { setParam, sub } = ctx;
  const sink = document.createElement('div');
  const R = (id) => (sub === id ? root : sink);
  const eh = sub === 'flows' ? viewHead('Energy flows', 'Where US energy comes from and where it goes, by fuel and by use.')
    : viewHead('Energy', 'Crude and gas prices through the day, the futures curve on any date, and ten years of spot prices.');
  // the industry behind the prices lives in Oil and gas; point to the sub-tab that matches this one
  const og = { prices: ['markets', 'Markets'], curves: ['markets', 'Markets'], flows: ['trade', 'LNG and trade'] }[sub] || ['snapshot', 'the industry'];
  eh.querySelector('p')?.append(' For basins, wells, pipelines, refineries and LNG terminals, see ', h('a', { href: '#oilgas?s=snapshot' }, 'Oil and gas'), ...(og[0] !== 'snapshot' ? [', or go straight to its ', h('a', { href: `#oilgas?s=${og[0]}` }, og[1]), ' tab'] : []), '.');
  root.append(eh);
  const liveBox = h('div', { class: 'panels readings' }, loading());
  R('prices').append(liveBox);
  const keys = [['wti', 'WTI crude, front month', (v) => fmt.usd(v)], ['brent', 'Brent crude, front month', (v) => fmt.usd(v)], ['ng', 'Henry Hub gas, front month', (v) => fmt.usd(v, 3)], ['rbob', 'RBOB gasoline, front month', (v) => fmt.usd(v, 4)]];
  let live = null;
  try { live = await load('live.json', { fresh: true }); liveBox.replaceChildren(...liveCells(live, keys)); } catch (e) { liveBox.replaceChildren(failed('Live quotes', e)); }

  // ---------------- futures curve explorer ----------------
  let mkt = params.get('mkt') || 'wti';
  if (!MARKETS.some(([k]) => k === mkt)) mkt = 'wti';
  const exBox = h('div', {}, loading());
  R('curves').append(...section('Futures curves', 'Pick a market and any date. The orange curve is that day; the others show how the curve sat 1, 3, 6 and 12 months earlier.', exBox));

  async function drawExplorer() {
    exBox.replaceChildren(loading());
    let fut;
    try { fut = await load(`futures-${mkt}.json`); } catch (e) { exBox.replaceChildren(failed('Futures curves', e)); return; }
    const curves = { ...fut.curves };
    const lc = live?.curves?.[mkt];
    let liveDate = null;
    if (lc?.points?.length && lc.time) {
      liveDate = lc.time.slice(0, 10);
      curves[liveDate] = lc.points.map(([lab, v]) => [lab, v, 0]);
    }
    const dates = Object.keys(curves).sort();
    const curveOn = (d) => {
      const pts = curves[d] || [];
      const values = Object.fromEntries(pts.map(([lab, v]) => [lab, v]));
      const eia = pts.filter((p) => p[2]).length;
      let partial = null;
      const mi = (x) => +x.slice(0, 4) * 12 + +x.slice(5, 7);
      if (pts.length && mi(pts[0][0]) - mi(d) > 2) partial = 'This curve starts later than the front month: Yahoo keeps history only for contracts still trading, so months that have expired since are missing from older dates.';
      if (eia && pts.length <= 4) partial = 'Before December 2024 the archive holds the first four contracts only (EIA daily settlements); later months were not recorded.';
      return { values, partial };
    };
    const catsOf = (cs) => [...new Set(cs.flatMap((c) => Object.keys(c.values)))].sort();
    const mktSeg = control('Market', seg(MARKETS, mkt, (v) => { mkt = v; setParam('mkt', v === 'wti' ? null : v); drawExplorer(); }, 'Market'));
    const ex = explorer({
      title: `${MARKETS.find((x) => x[0] === mkt)[1]} futures curve`, src: liveDate ? 'NYMEX via Yahoo Finance; latest curve is intraday' : 'NYMEX via Yahoo Finance, daily closes', key: 'fc',
      dates, curveOn, catsOf, catFmt: Object.assign((c) => contractLabel(c), { header: 'Contract month' }),
      yFmt: (v) => `$${v.toFixed(mkt === 'ng' ? 3 : 2)}`, diffFmt: (v) => `${v > 0 ? '+' : '−'}$${Math.abs(v).toFixed(mkt === 'ng' ? 3 : 2)}`,
      params, setParam, liveLabel: liveDate ? 'Live' : 'Latest', extraControls: [mktSeg],
    });
    exBox.replaceChildren(panels(1, ex.node));
  }
  if (sub === 'curves') await drawExplorer();

  // ---------------- spot history ----------------
  let m;
  if (sub !== 'prices' && sub !== 'flows') return;
  try { m = await load('macro.json'); } catch (e) { root.append(failed('Spot prices', e)); return; }
  // spot prices are published days late: the front-month future carries each chart on to now, as a dashed line of its own
  const mk = await load('markets.json').catch(() => null);
  const since = (id, k) => { const l = S(m, id).at(-1), p = (mk?.series?.[k] || []).map(([d, v]) => [T(d), v]); return l ? p.filter(([t]) => t >= l[0]) : []; };
  const fut = (name, color, id, k) => { const points = since(id, k); return points.length > 1 ? [{ name: `${name} futures since then`, color, dash: true, points }] : []; };
  const rc = rangeControl(params, setParam, (x0) => { g.draw(x0); cp?.draw(x0); });
  const g = chartGrid([
    { title: 'Crude oil spot prices', src: 'EIA', span: true, tall: true, freq: 'd', yFmt: (v) => `$${v.toFixed(0)}`, tipFmt: (v) => `$${v.toFixed(2)}`, series: [
      { name: 'Brent', color: C.s3, points: S(m, 'DCOILBRENTEU') }, { name: 'WTI', color: C.s1, points: S(m, 'DCOILWTICO') },
      ...fut('Brent', C.s3, 'DCOILBRENTEU', 'brent'), ...fut('WTI', C.s1, 'DCOILWTICO', 'crude')] },
    { title: 'Henry Hub natural gas spot', src: 'EIA', freq: 'd', yFmt: (v) => `$${v.toFixed(1)}`, tipFmt: (v) => `$${v.toFixed(2)}`, series: [{ name: 'Spot, $/MMBtu', color: C.s1, points: S(m, 'DHHNGSP') }, ...fut('Henry Hub', C.s1, 'DHHNGSP', 'natgas')] },
    { title: 'Retail gasoline', src: 'EIA, weekly', freq: 'd', yFmt: (v) => `$${v.toFixed(2)}`, series: [{ name: 'Regular, $/gal', color: C.s1, points: S(m, 'GASREGW') }] },
  ], rc.x0);
  const cp = combinePanel([
    { title: 'Brent', yFmt: (v) => `$${v.toFixed(0)}`, freq: 'd', series: [{ name: 'Brent, $/bbl', points: S(m, 'DCOILBRENTEU') }] },
    { title: 'WTI', yFmt: (v) => `$${v.toFixed(0)}`, freq: 'd', series: [{ name: 'WTI, $/bbl', points: S(m, 'DCOILWTICO') }] },
    { title: 'Henry Hub', yFmt: (v) => `$${v.toFixed(1)}`, freq: 'd', series: [{ name: 'Henry Hub gas, $/MMBtu', points: S(m, 'DHHNGSP') }] },
    { title: 'Retail gasoline', yFmt: (v) => `$${v.toFixed(2)}`, freq: 'd', series: [{ name: 'Gasoline, $/gal', points: S(m, 'GASREGW') }] },
    { title: 'CPI energy', yFmt: (v) => `${v.toFixed(0)}%`, freq: 'm', series: [{ name: 'Headline CPI, yoy %', points: yoy(S(m, 'CPIAUCSL')) }] },
  ], rc.x0, { pick: [1, 3] });
  R('prices').append(...section('Spot prices', 'Official daily spot prices, which the EIA publishes up to a week late. The dashed ends are front-month futures from the last spot price to now, so they can start at a different level.', controls(rc.node), g.node));
  if (cp) R('prices').append(...section('Put them together', 'Crude, gas, pump prices and inflation on one chart.', cp.node));

  // ---------------- Sankey ----------------
  if (sub !== 'flows') return;
  const sBox = h('div', {});
  root.append(...section('US energy flow', 'Primary energy by source, split into domestic production and imports, flowing to the sectors that use it. Quadrillion Btu a year.', sBox));
  let en;
  try { en = await load('energy.json'); } catch (e) {
    sBox.replaceChildren(panels(1, h('div', { class: 'panel' }, failed('Energy flows', new Error('they arrive with the first full update that has the EIA key'))))); return;
  }
  const years = Object.keys(en.years).sort();
  let yr = params.get('ey') && en.years[params.get('ey')] ? params.get('ey') : years[years.length - 1];
  const p = panel('Sources and uses', 'EIA Monthly Energy Review', { chartCls: '' });
  p.body.style.height = 'auto';
  const tbl = h('div', {});
  const yrSel = control('Year', select(years.slice().reverse().map((y) => [y, y]), yr, (v) => { yr = v; setParam('ey', v === years[years.length - 1] ? null : v); drawSankey(); }, 'Year'));
  p.head.after(h('div', { class: 'controls' }, yrSel), h('ul', { class: 'legend' },
    h('li', {}, h('span', { class: 'sw box', style: 'background:var(--color-cool)' }), 'Produced in the US'),
    h('li', {}, h('span', { class: 'sw box', style: 'background:var(--color-accent)' }), 'Imported')));
  p.node.append(tbl);
  sBox.replaceChildren(panels(1, p.node));
  function drawSankey() {
    const v = en.years[yr];
    const g_ = (c) => Math.max(0, v[c] || 0);
    const nodes = [
      { id: 'pcoal', name: 'Coal, US', col: 0, cls: 'dom' }, { id: 'icoal', name: 'Coal, imported', col: 0, cls: 'imp' },
      { id: 'pgas', name: 'Natural gas, US', col: 0, cls: 'dom' }, { id: 'igas', name: 'Natural gas, imported', col: 0, cls: 'imp' },
      { id: 'pcrude', name: 'Crude oil, US', col: 0, cls: 'dom' }, { id: 'pngl', name: 'Gas liquids, US', col: 0, cls: 'dom' }, { id: 'ipet', name: 'Petroleum, imported', col: 0, cls: 'imp' },
      { id: 'pnuc', name: 'Nuclear, US', col: 0, cls: 'dom' }, { id: 'pren', name: 'Renewables, US', col: 0, cls: 'dom' },
      { id: 'coal', name: 'Coal', col: 1 }, { id: 'gas', name: 'Natural gas', col: 1 }, { id: 'pet', name: 'Petroleum', col: 1 }, { id: 'nuc', name: 'Nuclear', col: 1 }, { id: 'ren', name: 'Renewables', col: 1 },
      { id: 'elec', name: 'Electric power', col: 2 }, { id: 'exp', name: 'Exports', col: 2, cls: 'out' },
      { id: 'res', name: 'Residential', col: 3 }, { id: 'com', name: 'Commercial', col: 3 }, { id: 'ind', name: 'Industrial', col: 3 }, { id: 'tra', name: 'Transportation', col: 3 }, { id: 'loss', name: 'Conversion losses', col: 3, cls: 'out' },
    ];
    const L = (source, target, code, cls = 'mix') => ({ source, target, value: g_(code), cls });
    const links = [
      L('pcoal', 'coal', 'CLPRBUS', 'dom'), L('icoal', 'coal', 'CLIMBUS', 'imp'),
      L('pgas', 'gas', 'NGPRBUS', 'dom'), L('igas', 'gas', 'NGIMBUS', 'imp'),
      L('pcrude', 'pet', 'PAPRBUS', 'dom'), L('pngl', 'pet', 'NLPRBUS', 'dom'), L('ipet', 'pet', 'PAIMBUS', 'imp'),
      L('pnuc', 'nuc', 'NUETBUS', 'dom'), L('pren', 'ren', 'REPRBUS', 'dom'),
      L('coal', 'com', 'CLCCBUS'), L('coal', 'ind', 'CLICBUS'), L('coal', 'elec', 'CLEIBUS'), L('coal', 'exp', 'CLEXBUS'),
      L('gas', 'res', 'NNRCBUS'), L('gas', 'com', 'NNCCBUS'), L('gas', 'ind', 'NNICBUS'), L('gas', 'tra', 'NNACBUS'), L('gas', 'elec', 'NNEIBUS'), L('gas', 'exp', 'NGEXBUS'),
      L('pet', 'res', 'PARCBUS'), L('pet', 'com', 'PACCBUS'), L('pet', 'ind', 'PAICBUS'), L('pet', 'tra', 'PAACBUS'), L('pet', 'elec', 'PAEIBUS'), L('pet', 'exp', 'PAEXBUS'),
      L('nuc', 'elec', 'NUETBUS'),
      L('ren', 'res', 'RERCBUS'), L('ren', 'com', 'RECCBUS'), L('ren', 'ind', 'REICBUS'), L('ren', 'tra', 'REACBUS'), L('ren', 'elec', 'REEIBUS'),
      L('elec', 'res', 'ESRCBUS'), L('elec', 'com', 'ESCCBUS'), L('elec', 'ind', 'ESICBUS'), L('elec', 'tra', 'ESACBUS'), L('elec', 'loss', 'LOTCBUS'),
    ].filter((l) => l.value > 0.005);
    const used = new Set(links.flatMap((l) => [l.source, l.target]));
    sankey(p.body, { nodes: nodes.filter((n) => used.has(n.id)), links, fmt: (x) => x.toFixed(1), height: 560, label: `US energy flow, ${yr}` });
    const rows = [
      ['Coal', 'CLPRBUS', 'CLIMBUS', 'CLEXBUS'], ['Natural gas', 'NGPRBUS', 'NGIMBUS', 'NGEXBUS'],
      ['Petroleum (crude and gas liquids)', ['PAPRBUS', 'NLPRBUS'], 'PAIMBUS', 'PAEXBUS'], ['Nuclear', 'NUETBUS', null, null], ['Renewables', 'REPRBUS', null, null],
    ].map(([name, pc, ic, ec]) => {
      const prod = [].concat(pc).reduce((a, c) => a + g_(c), 0), imp = ic ? g_(ic) : 0, exp = ec ? g_(ec) : 0;
      return { name, prod, imp, exp, share: prod + imp ? (imp / (prod + imp)) * 100 : 0 };
    });
    const tot = { name: 'All energy', prod: g_('TEPRBUS'), imp: g_('TEIMBUS'), exp: g_('TEEXBUS') };
    tot.share = (tot.imp / (tot.prod + tot.imp)) * 100;
    tbl.replaceChildren(table([
      { label: 'Source', get: (r) => r.name },
      { label: 'US production', num: true, get: (r) => r.prod.toFixed(2) },
      { label: 'Imports', num: true, get: (r) => r.imp.toFixed(2) },
      { label: 'Imported share of supply', num: true, get: (r) => `${r.share.toFixed(0)}%` },
      { label: 'Exports', num: true, get: (r) => r.exp.toFixed(2) },
      { label: 'Net imports', num: true, tone: (r) => (r.imp - r.exp < 0 ? 'pos' : ''), get: (r) => (r.imp - r.exp).toFixed(2) },
    ], [...rows, tot]), note('Quadrillion Btu. A negative net import figure means the US exports more of that fuel than it imports. Flows into a fuel and out of it can differ by stock changes and refinery gains.'));
  }
  drawSankey();
}
