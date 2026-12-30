// Industries (beta): US oil and natural gas, from the wellhead to export. Public data only: EIA (prices,
// production, reserves, refining, trade, LNG capacity and its public map layers), Census place files for
// locations, and the Pennsylvania DEP for well-level production. Every panel names its source and the
// latest date, and says whether a number is reported, calculated by us, or an EIA estimate or forecast.
import { h, el, legend, niceTicks } from '../charts.js';
import { barChart } from '../bars.js';
import { load, T, at, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, readingCell, note, table, seg, control, select } from '../ui.js';
import { rangeControl, controls } from './common.js';
import { chartGrid } from './grid.js';
import { sankey } from '../sankey.js';
import { cover } from '../cover.js';
import { liveCells } from './overview.js';
import { companies } from './companies.js';

export const SUBS = [['snapshot', 'Snapshot'], ['map', 'Infrastructure map'], ['basins', 'Basins'], ['wells', 'Well decline curves'],
  ['refining', 'Refining'], ['trade', 'LNG and trade'], ['markets', 'Markets'], ['companies', 'Companies']];

const P = ['var(--ind-trade)', 'var(--ind-health)', 'var(--ind-mfg)', 'var(--ind-cons)', 'var(--ind-info)', 'var(--ind-fin)',
  'var(--ind-prof)', 'var(--ind-mine)', 'var(--ind-gov)', 'var(--ind-leis)', 'var(--ind-other)'];
const KIND = { r: 'Reported', c: 'Calculated', e: 'EIA estimate', f: 'Forecast' };
const src = (who, kind, last) => `${who} · ${KIND[kind] || kind}${last ? ` · to ${last}` : ''}`;
const iso = (d) => (d.length === 4 ? `${d}-01-01` : d);
const pts = (arr, k = 1) => (arr || []).filter((p) => p[1] != null).map(([d, v]) => [T(iso(d)), v * k]);
const lastOf = (arr) => (arr && arr.length ? arr[arr.length - 1] : null);
const mon = (arr) => { const l = lastOf(arr); return l ? fmt.month(T(iso(l[0]))) : 'n/a'; };
const day = (arr) => { const l = lastOf(arr); return l ? fmt.date(T(iso(l[0]))) : 'n/a'; };
const yr = (arr) => { const l = lastOf(arr); return l ? String(l[0]).slice(0, 4) : 'n/a'; };
const n0 = (v) => (v == null ? 'n/a' : Math.round(v).toLocaleString('en-US'));
const n1 = (v) => (v == null ? 'n/a' : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const n2 = (v) => (v == null ? 'n/a' : v.toFixed(2));
const sg = (d = 1, u = '') => (v) => (v == null ? 'n/a' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${u}`);
const usd = (d = 2) => (v) => `$${v.toFixed(d)}`;
const kbd = (v) => `${Math.round(v).toLocaleString('en-US')}`;
const mbd = (v) => `${v.toFixed(1)}`;
const bcf = (v) => `${v.toFixed(1)}`;
const mmb = (v) => `${Math.round(v)}`;
const bullet = (items) => h('ul', { class: 'insights' }, items.filter(Boolean).map((x) => h('li', {}, x)));
const ROMAN = { 1: 'East Coast', 2: 'Midwest', 3: 'Gulf Coast', 4: 'Rocky Mountain', 5: 'West Coast' };
const padd = (p) => `PADD ${p} (${ROMAN[p] || ''})`;

export async function render(root, params, { setParam, sub }) {
  const head = viewHead('', 'The US oil and natural gas industry from basin to export: where the pipelines, refineries and terminals are, what each basin produces and holds in reserve, how wells decline, and the market numbers that move prices.');
  head.querySelector('h1').replaceWith(h('h1', {}, 'Oil and gas'));
  head.querySelector('p')?.append(' For crude and gas prices through the day and futures curves, see ', h('a', { href: '#energy?s=prices' }, 'Energy'), '; for where US energy comes from and goes, see ', h('a', { href: '#energyflows' }, 'Energy flows'), '.');
  root.append(head);
  let o;
  try { o = await load('oilgas.json'); } catch (e) { root.append(failed('Oil and gas data', e)); return; }
  const ctx = { o, params, setParam };
  try { root.append(cover(OG_COVERS[sub] ? OG_COVERS[sub](o) : OG_COVERS.snapshot(o))); } catch (e) { console.error(e); }
  const draw = { snapshot, map: mapSub, basins, wells, refining, trade, markets, companies: (r, c) => companies(r, 'oilgas', c, 'Shell, BP, TotalEnergies and other foreign majors are listed here too but are not in this table. Pipeline partnerships are counted by their units.') }[sub] || snapshot;
  await draw(root, ctx);
  root.append(note('Labels: Reported = as published by the agency. Calculated = our arithmetic on reported numbers (shares, growth, ratios, sums). EIA estimate = EIA\'s modelled figure where nothing is reported yet (basin output, weekly production). Forecast = EIA Short-Term Energy Outlook projection. Nothing on these pages is filled in where data are missing. This section is in beta: tell us what is missing or wrong.'));
}

// ---------------------------------------------------------------- shared helpers
function grid(root, ctx, specs, def = '10Y', ranges = [['1Y', '1Y'], ['5Y', '5Y'], ['10Y', '10Y'], ['Max', 'Max']]) {
  const gs = [];
  const rc = rangeControl(ctx.params, ctx.setParam, (x0) => gs.forEach((g) => g.draw(x0)), def, ranges);
  root.append(controls(rc.node));
  const g = chartGrid(specs, rc.x0);
  gs.push(g);
  root.append(g.node);
  return { add: (more) => { const g2 = chartGrid(more, rc.x0); gs.push(g2); return g2.node; } };
}
function cell(label, arr, f, { months = 12, chg = 'pct', when = 'm', word = 'a year', dec = 1, unit = '' } = {}) {
  const p = pts(arr);
  const l = lastOf(p);
  if (!l) return readingCell({ label, value: 'n/a' });
  const back = at(p, l[0] - (months / 12) * 365.25 * 864e5 + 4 * 864e5);
  let delta = null, txt = null;
  if (back && Math.abs(back[0] - (l[0] - (months / 12) * 365.25 * 864e5)) < 40 * 864e5) {
    delta = l[1] - back[1];
    txt = chg === 'pct' ? `${sg(1)((l[1] / back[1] - 1) * 100)}% in ${word}` : `${sg(dec)(delta)}${unit} in ${word}`;
  }
  return readingCell({ label, value: f(l[1]), delta, deltaText: txt, when: when === 'd' ? fmt.date(l[0]) : fmt.month(l[0]) });
}
const yearAgo = (p) => { const l = lastOf(p); if (!l) return null; const b = at(p, l[0] - 365.25 * 864e5 + 4 * 864e5); return b && Math.abs(b[0] - (l[0] - 365.25 * 864e5)) < 40 * 864e5 ? b : null; };
const steo = (o, key) => o.steo?.series?.[key] || { hist: [], fc: [] };

// a small chart for non-time x values (months on production); optional log scale
function xyChart(container, { series, xFmt = (x) => x, yFmt = (y) => y, log = false, xLabel = '' }) {
  container.replaceChildren();
  const all = series.flatMap((s) => s.points).filter((p) => p[1] != null && (!log || p[1] > 0));
  if (!all.length) { container.append(h('p', { class: 'note' }, 'No data for this selection.')); return; }
  const draw = () => {
    container.querySelectorAll('svg,.tooltip').forEach((x) => x.remove());
    const W = container.clientWidth || 600, H = container.clientHeight || 280;
    const m = { l: 52, r: 12, t: 10, b: 34 };
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const tf = log ? Math.log10 : (v) => v;
    let lo = log ? Math.floor(Math.log10(Math.min(...ys))) : Math.min(0, ...ys), hi = log ? Math.ceil(Math.log10(Math.max(...ys))) : Math.max(...ys);
    const ticks = log ? Array.from({ length: hi - lo + 1 }, (_, i) => lo + i) : niceTicks(lo, hi, 5);
    if (!log) { lo = ticks[0]; hi = ticks[ticks.length - 1]; }
    const X = (x) => m.l + ((x - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
    const Y = (y) => m.t + (1 - (tf(y) - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'xy' });
    for (const t of ticks) {
      const v = log ? 10 ** t : t;
      el('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, svg);
      el('text', { class: 'tick', x: m.l - 6, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = yFmt(v);
    }
    for (const t of niceTicks(x0, x1, 6)) if (t >= x0 && t <= x1) el('text', { class: 'tick', x: X(t), y: H - 16, 'text-anchor': 'middle' }, svg).textContent = xFmt(t);
    if (xLabel) el('text', { class: 'tick', x: W - m.r, y: H - 2, 'text-anchor': 'end' }, svg).textContent = xLabel;
    for (const s of series) {
      const ok = s.points.filter((p) => p[1] != null && (!log || p[1] > 0));
      if (!ok.length) continue;
      el('path', { d: ok.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(''), fill: 'none',
        style: `stroke:${s.color};stroke-width:${s.width || 1.8};${s.dash ? 'stroke-dasharray:5 4;' : ''}${s.faint ? 'opacity:.45;' : ''}` }, svg);
    }
    const tip = h('div', { class: 'tooltip', hidden: true });
    const cross = el('line', { class: 'grid', y1: m.t, y2: H - m.b, style: 'stroke:var(--color-rule-2)', visibility: 'hidden' }, svg);
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      const x = x0 + ((e.clientX - r.left - m.l) / (W - m.l - m.r)) * (x1 - x0);
      const xr = Math.round(x);
      if (xr < x0 || xr > x1) return;
      cross.setAttribute('x1', X(xr)); cross.setAttribute('x2', X(xr)); cross.setAttribute('visibility', 'visible');
      tip.replaceChildren(h('div', { class: 't' }, xFmt(xr)), ...series.filter((s) => !s.faint).map((s) => {
        const p = s.points.find((q) => q[0] === xr);
        return p && p[1] != null ? h('div', { class: 'row' }, h('span', {}, h('i', { class: 'sw', style: `background:${s.color}` }), s.name), h('span', {}, yFmt(p[1]))) : null;
      }));
      tip.hidden = false;
      const left = Math.min(e.clientX - r.left + 14, W - 180);
      tip.style.left = `${left}px`; tip.style.top = `${Math.max(0, e.clientY - r.top - 20)}px`;
    });
    svg.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
    container.append(svg, tip);
  };
  draw();
  if (!container._ro) {
    let w = container.clientWidth;
    container._ro = new ResizeObserver(() => { if (container.clientWidth !== w) { w = container.clientWidth; container._draw(); } });
    container._ro.observe(container);
  }
  container._draw = draw;
}

// ---------------------------------------------------------------- snapshot
function snapshot(root, { o, params, setParam }) {
  const m = o.market || {}, tr = o.trade || {};
  const crudeUS = steo(o, 'crude_PUS');
  // prices: the latest front-month futures quotes (15-minute updates); EIA's spot prices, which EIA posts about
  // a week late, stand in until the quotes load or if they cannot
  const spot = [cell('WTI crude, $ a barrel', m.wti, usd(2), { when: 'd' }),
    cell('Brent crude, $ a barrel', m.brent, usd(2), { when: 'd' }),
    cell('Henry Hub gas, $ per MMBtu', m.hh, usd(2), { when: 'd' })];
  const LIVEK = [['wti', 'WTI crude, $ a barrel', usd(2)], ['brent', 'Brent crude, $ a barrel', usd(2)], ['ng', 'Henry Hub gas, $ per MMBtu', usd(3)]];
  let slots = spot;
  const putLive = (l) => {
    if (!slots[0].isConnected) return false;
    const cells = liveCells(l, LIVEK);
    cells.forEach((c, i) => { if (l?.quotes?.[LIVEK[i][0]]?.price != null) { slots[i].replaceWith(c); slots[i] = c; } });
    return true;
  };
  load('live.json', { fresh: true }).then(putLive).catch(() => {});
  const onLive = (e) => { if (!putLive(e.detail)) window.removeEventListener('live', onLive); };
  window.addEventListener('live', onLive);
  root.append(panels(4,
    ...spot,
    cell('Crude output, million b/d (monthly)', (o.prod?.crude?.US || []).map(([d, v]) => [d, v / 1000]), mbd.bind(null), {}),
    cell('Marketed gas output, Bcf/d', o.prod?.gas?.US, bcf, {}),
    cell('Oil rigs (Baker Hughes, via EIA)', m.rigs_oil, n0, {}),
    cell('Commercial crude stocks, million bbl', m.crude_stocks, n1, { when: 'd', chg: 'abs', dec: 1 }),
    cell('Gas in storage, Bcf (Lower 48)', m.gas_storage, n0, { when: 'd' }),
    cell('Refinery utilisation, % (weekly)', m.util_w, (v) => `${v.toFixed(1)}%`, { when: 'd', chg: 'abs', unit: ' pts' }),
    cell('Crude exports, thousand b/d', tr.crude_exp, n0, {}),
    cell('Crude imports, thousand b/d', tr.crude_imp, n0, {}),
    cell('LNG exports, Bcf/d', tr.lng_total, n2, {}),
  ));
  // a few observations computed from the data
  const pm = lastOf(steo(o, 'crude_PM').hist), us = lastOf(crudeUS.hist);
  const gAp = lastOf(steo(o, 'gas_AP').hist);
  const lngA = pts(tr.lng_total), lngY = yearAgo(lngA);
  const res = o.reserves || {};
  const oilTot = (res.oil_hist?.rows || []).slice(-1)[0], gasTot = (res.gas_hist?.rows || []).slice(-1)[0];
  const ref = (o.refineries?.sites || []);
  const cap = ref.reduce((a, r) => a + (r.oper || 0), 0);
  root.append(...section('What the numbers say', 'Each line is computed from the data on this page; dates are the latest available for each source.'));
  root.append(bullet([
    pm && us ? `The Permian produced about ${pm[1].toFixed(2)} million barrels a day of crude in ${fmt.month(T(pm[0]))}, ${Math.round((pm[1] / us[1]) * 100)}% of US output (EIA estimates, Short-Term Energy Outlook).` : null,
    gAp ? `Appalachia (Marcellus and Utica) is the largest gas region at ${gAp[1].toFixed(1)} Bcf a day of marketed gas (EIA estimate, ${fmt.month(T(gAp[0]))}).` : null,
    lngY ? `LNG exports averaged ${lastOf(lngA)[1].toFixed(1)} Bcf a day in ${fmt.month(lastOf(lngA)[0])}, ${sg(0)((lastOf(lngA)[1] / lngY[1] - 1) * 100)}% on a year earlier (reported).` : null,
    oilTot ? `Proved (1P) reserves at the end of ${oilTot[0]}: ${(oilTot[5] / 1000).toFixed(1)} billion barrels of crude and condensate and ${gasTot ? (gasTot[5] / 1000).toFixed(0) : 'n/a'} trillion cubic feet of wet gas; at ${oilTot[0]}'s production that is ${(oilTot[5] / oilTot[4]).toFixed(0)} years of oil (calculated).` : null,
    cap ? `${ref.filter((r) => r.oper > 0).length} refineries had ${(cap / 1e6).toFixed(2)} million barrels a calendar day of operating distillation capacity on ${o.refineries.asof} (reported).` : null,
  ]));
  const g = grid(root, { params, setParam }, [
    { title: 'Crude prices, $ a barrel', src: src('EIA spot prices', 'r', day(m.wti)), series: [
      { name: 'WTI (Cushing)', color: P[0], points: pts(m.wti) }, { name: 'Brent', color: P[1], points: pts(m.brent) }], yFmt: usd(0) },
    { title: 'Henry Hub natural gas, $ per MMBtu', src: src('EIA spot prices', 'r', day(m.hh)), series: [{ name: 'Henry Hub', color: P[2], points: pts(m.hh) }], yFmt: usd(0) },
  ], '5Y');
  void g;
}

// ---------------------------------------------------------------- infrastructure map
const LAYERS = [
  { k: 'basins', name: 'Sedimentary basins', kind: 'poly', on: true, color: 'var(--og-basin)' },
  { k: 'plays', name: 'Shale and tight plays', kind: 'poly', on: false, color: 'var(--og-play)' },
  { k: 'gas', name: 'Natural gas pipelines', kind: 'line', on: true, color: 'var(--og-gas)' },
  { k: 'crude', name: 'Crude oil pipelines', kind: 'line', on: true, color: 'var(--og-crude)' },
  { k: 'hgl', name: 'NGL / HGL pipelines', kind: 'line', on: false, color: 'var(--og-hgl)' },
  { k: 'products', name: 'Refined product pipelines', kind: 'line', on: false, color: 'var(--og-prod)' },
  { k: 'refineries', name: 'Refineries (sized by capacity)', kind: 'pt', on: true, color: 'var(--og-ref)' },
  { k: 'lng', name: 'LNG export terminals', kind: 'pt', on: true, color: 'var(--og-lng)' },
  { k: 'ports', name: 'Crude import ports of entry', kind: 'pt', on: false, color: 'var(--og-port)' },
  { k: 'spr', name: 'Strategic Petroleum Reserve', kind: 'pt', on: false, color: 'var(--og-spr)' },
  { k: 'processing', name: 'Gas processing plants', kind: 'pt', on: false, color: 'var(--og-proc)' },
  { k: 'storage', name: 'Underground gas storage', kind: 'pt', on: false, color: 'var(--og-stor)' },
  { k: 'hubs', name: 'Gas trading hubs', kind: 'pt', on: false, color: 'var(--og-hub)' },
  { k: 'rail', name: 'Crude-by-rail terminals', kind: 'pt', on: false, color: 'var(--og-rail)' },
];
const BASIN_MAP = { permian: 'Permian', bakken: 'Williston', eagleford: 'Western Gulf', appalachia: 'Appalachian', haynesville: 'Tx-la-ms Salt', anadarko: 'Anadarko', dj: 'Denver', powder: 'Powder River' };
const ST_NAME = {};
const ABBR = { Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Delaware: 'DE', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Pennsylvania: 'PA', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY' };

async function mapSub(root, { o, params, setParam }) {
  let g;
  try { g = await load('oilgas-map.json'); } catch (e) { root.append(failed('Map layers', e)); return; }
  const W = g.frame?.[0] || 975, H = g.frame?.[1] || 610;
  for (const s of g.states || []) ST_NAME[s.st] = s.name;
  const sites = o.refineries?.sites || [];
  const placesRef = o.places?.refineries || {};
  const trains = o.lng?.trains || [];
  const gascap = o.places?.gascap || {};
  // features per layer
  const F = {
    basins: (g.basins?.features || []).map((f) => ({ ...f, title: `${f.name} basin`, op: '' })),
    plays: (g.plays?.features || []).map((f) => ({ ...f, title: `${f.play} (${f.basin})`, op: '' })),
    crude: (g.crude?.features || []).map((f) => ({ ...f, title: f.name || f.op })),
    gas: (g.gas?.features || []).map((f) => ({ ...f, title: f.op })),
    hgl: (g.hgl?.features || []).map((f) => ({ ...f, title: f.name || f.op })),
    products: (g.products?.features || []).map((f) => ({ ...f, title: f.name || f.op })),
    refineries: sites.map((r) => ({ ...r, ...(placesRef[`${r.corp}|${r.site}|${r.state}`] || {}), title: `${r.co} — ${r.site}`, op: r.co })).filter((r) => r.xy),
    lng: (o.places?.lng || []).map((p) => ({ ...p, title: /LNG/.test(p.project) ? p.project : `${p.project} LNG`, trains: trains.filter((t) => t.project === p.project),
      approved: (o.lng?.approved || []).find((a) => a.project === p.project) })),
    ports: (o.places?.ports || []).map((p) => ({ ...p, title: p.port, op: '' })),
    spr: (g.spr?.features || []).map((f) => ({ ...f, title: `SPR: ${f.name}`, op: '' })),
    processing: (g.processing?.features || []).map((f) => ({ ...f, title: f.name })),
    storage: (g.storage?.features || []).map((f) => ({ ...f, title: f.name })),
    hubs: (g.hubs?.features || []).map((f) => ({ ...f, title: f.name, op: '' })),
    rail: (g.rail?.features || []).map((f) => ({ ...f, title: f.name, op: '' })),
  };
  const vint = (k) => (k === 'refineries' ? `capacity ${o.refineries?.asof}; locations EIA ${g.refineries_geo?.vintage || ''}` : k === 'lng' ? `capacity EIA ${o.lng?.asof}` : k === 'ports' ? `imports ${o.ports_imp?.from} to ${o.ports_imp?.to}` : g[k]?.vintage || '');
  const on = new Set((params.get('layers') || LAYERS.filter((l) => l.on).map((l) => l.k).join(',')).split(',').filter(Boolean));

  // ---- controls
  const stateSel = select([['', 'All states'], ...(g.states || []).map((s) => [s.st, s.name]).sort((a, b) => a[1].localeCompare(b[1]))], params.get('st') || '', (v) => { setParam('st', v || null); zoomTo(v ? 'st' : null, v); }, 'Zoom to a state');
  const basinSel = select([['', 'All basins'], ...(o.basins || []).filter((b) => BASIN_MAP[b.key]).map((b) => [b.key, b.name])], params.get('b') || '', (v) => { setParam('b', v || null); zoomTo(v ? 'b' : null, v); }, 'Zoom to a basin');
  const search = h('input', { type: 'search', placeholder: 'Operator or name, e.g. Enbridge', 'aria-label': 'Filter by operator or name', class: 'og-search', value: params.get('q') || '' });
  const count = h('span', { class: 'og-count' });
  root.append(controls(control('State', stateSel), control('Basin', basinSel), control('Operator', search), count));

  const layerBox = h('div', { class: 'og-layers', role: 'group', 'aria-label': 'Map layers' }, LAYERS.map((l) => {
    const n = F[l.k].length;
    const cb = h('input', { type: 'checkbox', checked: on.has(l.k), disabled: !n, onchange: (e) => { if (e.target.checked) on.add(l.k); else on.delete(l.k); setParam('layers', [...on].join(',')); paint(); } });
    return h('label', { class: `og-layer${n ? '' : ' na'}` }, cb, h('i', { class: `og-sw ${l.kind}`, style: `--c:${l.color}` }), l.name, h('small', {}, n ? ` ${n.toLocaleString('en-US')}` : ' none'));
  }));

  // ---- svg
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'og-svg', role: 'img', 'aria-label': 'Map of US oil and gas infrastructure' });
  const base = el('g', { class: 'og-states' }, svg);
  const stEls = {};
  for (const s of g.states || []) { const p = el('path', { d: s.d }, base); stEls[s.st] = p; }
  const groups = {};
  const elsOf = {};
  const order = ['basins', 'plays', 'gas', 'products', 'hgl', 'crude', 'storage', 'processing', 'rail', 'hubs', 'spr', 'ports', 'refineries', 'lng'];
  const maxCap = Math.max(1, ...F.refineries.map((r) => r.oper || 0));
  const maxPort = Math.max(1, ...F.ports.map((p) => p.kbd || 0));
  for (const k of order) {
    const L = LAYERS.find((l) => l.k === k);
    const gr = el('g', { class: `og-l og-${L.kind}`, 'data-k': k, style: `--c:${L.color}` }, svg);
    groups[k] = gr;
    elsOf[k] = F[k].map((f, i) => {
      let e;
      if (L.kind === 'pt') {
        const r0 = k === 'refineries' ? 2 + 7 * Math.sqrt((f.oper || 0) / maxCap) : k === 'ports' ? 2 + 8 * Math.sqrt((f.kbd || 0) / maxPort) : k === 'lng' ? 5.5 : k === 'spr' ? 5 : 2.4;
        e = el(k === 'lng' ? 'rect' : 'circle', k === 'lng' ? { x: f.xy[0] - r0 / 2, y: f.xy[1] - r0 / 2, width: r0, height: r0, transform: `rotate(45 ${f.xy[0]} ${f.xy[1]})` } : { cx: f.xy[0], cy: f.xy[1], r: r0 }, gr);
        e._r = r0;
      } else e = el('path', { d: f.d }, gr);
      if (k === 'gas' && f.type === 'Intrastate') e.classList.add('intra');
      if (k === 'lng' && !f.trains.length) e.classList.add('planned');
      e.dataset.i = i;
      return e;
    });
  }
  const tip = h('div', { class: 'tooltip', hidden: true });
  const detail = h('div', { class: 'og-detail' }, h('p', { class: 'note' }, 'Hover over (or tap) a pipeline, plant or terminal for its name; click it for details. Drag to pan; scroll, pinch or use the buttons to zoom.'));
  const zoomBtns = h('div', { class: 'og-zoom' },
    h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => zoomBy(0.6) }, '+'),
    h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => zoomBy(1 / 0.6) }, '−'),
    h('button', { type: 'button', 'aria-label': 'Reset view', onclick: () => { stateSel.value = ''; basinSel.value = ''; setParam('st', null); setParam('b', null); zoomTo(null); } }, '⟲'));
  const mapBox = h('div', { class: 'og-mapbox' }, svg, tip, zoomBtns);
  root.append(h('div', { class: 'og-wrap' }, h('div', { class: 'og-main' }, mapBox, layerBox), detail));

  // ---- view box, pan and zoom
  let vb = { x: 0, y: 0, w: W, h: H };
  const setVB = () => {
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    const k = Math.sqrt(vb.w / W);
    for (const key of order) if (LAYERS.find((l) => l.k === key).kind === 'pt') for (const e of elsOf[key]) {
      if (e.tagName === 'rect') { const r = e._r * k; const f = F[key][+e.dataset.i]; e.setAttribute('width', r); e.setAttribute('height', r); e.setAttribute('x', f.xy[0] - r / 2); e.setAttribute('y', f.xy[1] - r / 2); } else e.setAttribute('r', e._r * k);
    }
  };
  // the map always fills its frame: no zooming out past the whole country and no panning off the edge
  const clampVB = () => { vb.w = Math.min(W, Math.max(W / 40, vb.w)); vb.h = vb.w * (H / W); vb.x = Math.min(W - vb.w, Math.max(0, vb.x)); vb.y = Math.min(H - vb.h, Math.max(0, vb.y)); };
  // the zoom limits are applied before the view moves, so a press at a limit leaves the map where it is
  const zoomBy = (f, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2) => { const nw = Math.min(W, Math.max(W / 40, vb.w * f)), s = nw / vb.w; if (Math.abs(s - 1) < 1e-9) return; vb.x = cx - (cx - vb.x) * s; vb.y = cy - (cy - vb.y) * s; vb.w = nw; clampVB(); setVB(); };
  function zoomTo(kind, key) {
    base.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    groups.basins.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
    let box = null;
    if (kind === 'st' && stEls[key]) { stEls[key].classList.add('sel'); box = stEls[key].getBBox(); }
    if (kind === 'b') {
      const nm = BASIN_MAP[key];
      const es = F.basins.map((f, i) => [f, elsOf.basins[i]]).filter(([f]) => f.name === nm).map(([, e]) => e);
      if (es.length) {
        if (!on.has('basins')) { on.add('basins'); layerBox.querySelectorAll('input')[0].checked = true; paint(); }
        es.forEach((e) => e.classList.add('sel'));
        const bs = es.map((e) => e.getBBox());
        const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
        box = { x: x0, y: y0, width: Math.max(...bs.map((b) => b.x + b.width)) - x0, height: Math.max(...bs.map((b) => b.y + b.height)) - y0 };
        showDetail('basins', F.basins.indexOf(F.basins.find((f) => f.name === nm)));
      }
    }
    if (!box) { vb = { x: 0, y: 0, w: W, h: H }; setVB(); return; }
    const pad = 0.25;
    let w = Math.max(box.width, box.height * (W / H)) * (1 + pad * 2);
    w = Math.max(w, W / 30);
    vb = { w, h: w * (H / W), x: box.x + box.width / 2 - w / 2, y: box.y + box.height / 2 - (w * (H / W)) / 2 };
    clampVB(); setVB();
  }
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = svg.getBoundingClientRect();
    zoomBy(e.deltaY > 0 ? 1.2 : 1 / 1.2, vb.x + ((e.clientX - r.left) / r.width) * vb.w, vb.y + ((e.clientY - r.top) / r.height) * vb.h);
  }, { passive: false });
  const ptrs = new Map();
  let drag = null, moved = false, pinch = null;
  svg.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y }; moved = false; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), w: vb.w }; drag = null; }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = svg.getBoundingClientRect();
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = vb.x + (((a.x + b.x) / 2 - r.left) / r.width) * vb.w, cy = vb.y + (((a.y + b.y) / 2 - r.top) / r.height) * vb.h;
      zoomBy((pinch.w * (pinch.d / d)) / vb.w, cx, cy);
      moved = true;
    } else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { moved = true; svg.setPointerCapture(e.pointerId); }
      if (moved) { vb.x = drag.vx - (dx / r.width) * vb.w; vb.y = drag.vy - (dy / r.height) * vb.h; clampVB(); setVB(); }
    }
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) drag = null; };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);

  // ---- hover and click
  const hit = (e) => { const t = e.target.closest('.og-l > *'); if (!t) return null; return { k: t.parentNode.dataset.k, i: +t.dataset.i, t }; };
  svg.addEventListener('mousemove', (e) => {
    const x = hit(e);
    if (!x || drag?.active) { tip.hidden = true; return; }
    const f = F[x.k][x.i];
    const L = LAYERS.find((l) => l.k === x.k);
    tip.replaceChildren(h('div', { class: 't' }, f.title), h('div', {}, L.name.replace(/ \(.*\)/, '')), f.op && f.op !== f.title ? h('div', {}, `Operator: ${f.op}`) : null);
    tip.hidden = false;
    const r = mapBox.getBoundingClientRect();
    tip.style.left = `${Math.min(e.clientX - r.left + 14, r.width - 200)}px`;
    tip.style.top = `${e.clientY - r.top + 12}px`;
  });
  svg.addEventListener('mouseleave', () => { tip.hidden = true; });
  svg.addEventListener('click', (e) => { if (moved) return; const x = hit(e); if (x) showDetail(x.k, x.i); });

  const row = (k, v) => (v == null || v === '' ? null : h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v)));
  function showDetail(k, i) {
    svg.querySelectorAll('.picked').forEach((x) => x.classList.remove('picked'));
    elsOf[k][i]?.classList.add('picked');
    const f = F[k][i];
    const L = LAYERS.find((l) => l.k === k);
    const rows = [];
    let extra = null;
    const srcTxt = { crude: 'EIA crude oil pipelines layer', gas: 'EIA natural gas pipelines layer', hgl: 'EIA HGL pipelines layer', products: 'EIA petroleum product pipelines layer', refineries: 'EIA Refinery Capacity Report; location from EIA refinery layer', lng: 'EIA U.S. liquefaction capacity; location: county centre (Census)', ports: 'EIA company-level imports; location: city centre (Census)', basins: 'EIA sedimentary basins layer', plays: 'EIA shale and tight plays layer', spr: 'EIA SPR layer', processing: 'EIA natural gas processing plants layer', storage: 'EIA underground storage layer', hubs: 'EIA trading hubs layer', rail: 'EIA crude rail terminals layer' }[k];
    if (['crude', 'hgl', 'products'].includes(k)) {
      rows.push(row('Name', f.name), row('Operator', f.op), row('Commodity', { crude: 'Crude oil', hgl: 'Hydrocarbon gas liquids (NGLs)', products: 'Refined products' }[k]),
        row('Capacity', 'Not in EIA\'s public layer'), row('Origin / destination', 'Not in EIA\'s public layer; the line shows the route only'));
    } else if (k === 'gas') {
      const c = gascap[f.op];
      rows.push(row('Operator', f.op), row('Type', f.type), row('Status', f.status), row('Commodity', 'Natural gas'),
        row('Capacity', c ? `${(c.max / 1000).toFixed(2)} Bcf/d at its largest state-border crossing (${c.max.toLocaleString('en-US')} MMcf/d), EIA state-to-state capacity, ${o.gaspipes?.year}` : 'Not matched to EIA\'s capacity file'),
        c ? row('States crossed (EIA)', c.states.join(', ')) : null);
    } else if (k === 'refineries') {
      rows.push(row('Company', f.co), row('Site', `${f.site}, ${f.state}`), row('Region', padd(f.padd)), row('Status', f.status),
        row('Crude distillation, operating', `${n0(f.oper)} b/cd`), row('Idle', f.idle ? `${n0(f.idle)} b/cd` : 'none'),
        row('Location', f.how === 'city centre' ? 'approximate (city centre)' : 'EIA refinery layer'));
      const d = Object.entries(f.down || {}).sort((a, b) => b[1] - a[1]);
      if (d.length) extra = h('div', {}, h('h4', {}, 'Downstream units (b/sd, reported)'), h('table', { class: 'og-kv' }, d.map(([u, v]) => row(u, n0(v)))));
    } else if (k === 'lng') {
      const tot = f.trains.reduce((a, t) => a + (t.bcfd || 0), 0);
      const op = f.trains.filter((t) => /operation/i.test(t.status)).reduce((a, t) => a + (t.bcfd || 0), 0);
      rows.push(row('Project', f.project), row('Operator', f.op), row('County', `${f.county} (marker at county centre)`));
      if (f.trains.length) rows.push(row('Baseload capacity, all trains listed', `${tot.toFixed(2)} Bcf/d`), row('Of which in operation', `${op.toFixed(2)} Bcf/d`));
      else if (f.approved) rows.push(row('Stage', 'Approved or proposed; not under construction (hollow marker)'), row('Planned capacity', f.approved.bcfd ? `${f.approved.bcfd.toFixed(2)} Bcf/d` : 'not stated'), row('Status (EIA)', f.approved.status));
      if (f.trains.length) extra = h('div', {}, h('h4', {}, 'Trains (EIA)'), table([
        { label: 'Train', get: (t) => t.train }, { label: 'Bcf/d', num: true, get: (t) => n2(t.bcfd) }, { label: 'Mtpa', num: true, get: (t) => n1(t.mtpa) },
        { label: 'Status', get: (t) => t.status }, { label: 'In service', get: (t) => String(t.inservice || '').slice(0, 7) }], f.trains));
    } else if (k === 'ports') {
      rows.push(row('Port of entry', f.port), row('Region', padd(f.padd)), row('Crude imports', `${n1(f.kbd)} thousand b/d, ${o.ports_imp.from} to ${o.ports_imp.to} average`),
        row('Note', 'Includes pipeline border crossings and inland customs districts, not only seaports. Terminal capacity is not published by EIA.'));
      extra = h('div', {}, h('h4', {}, 'Origins (thousand b/d)'), h('table', { class: 'og-kv' }, (f.by || []).map(([c, v]) => row(c, n1(v)))));
    } else if (k === 'basins' || k === 'plays') {
      rows.push(row(k === 'plays' ? 'Play' : 'Basin', k === 'plays' ? f.play : f.name), k === 'plays' ? row('Basin', f.basin) : null, k === 'plays' ? row('Rock type', f.lith) : null);
      const b = k === 'basins' ? basinData(o).find((x) => BASIN_MAP[x.key] === f.name) : null;
      if (b) {
        rows.push(row('Crude output', b.c != null ? `${b.c.toFixed(2)} million b/d (${fmt.month(b.cT)}, ${b.src.includes('DPR') ? 'EIA DPR' : 'EIA estimate'})` : 'no EIA series'),
          row('Gas output', b.g != null ? `${b.g.toFixed(1)} Bcf/d (${fmt.month(b.gT)})` : 'no EIA series'),
          row(`Oil 1P reserves, shale plays, end-${o.reserves?.year}`, b.oilR ? `${(b.oilR.res / 1000).toFixed(1)} billion bbl` : 'n/a'),
          row(`Gas 1P reserves, shale plays, end-${o.reserves?.year}`, b.gasR ? `${b.gasR.res.toFixed(1)} Tcf` : 'n/a'));
        extra = h('p', { class: 'note' }, h('a', { href: `#oilgas?s=basins&cmp=${b.key}` }, `History and comparisons on the Basins tab`), '. EIA production regions do not follow the geological basin outline exactly.');
      }
    } else if (k === 'processing') rows.push(row('Plant', f.name), row('Operator', f.op), row('State', f.state), row('Capacity', f.cap != null ? `${n0(f.cap)} MMcf/d` : null), row('Average flow', f.flow != null ? `${n0(f.flow)} MMcf/d (${f.year})` : null));
    else if (k === 'storage') rows.push(row('Field', f.name), row('Operator', f.op), row('State', f.state), row('Type', f.type), row('Status', f.status), row('Working gas capacity', f.work != null ? `${n1(f.work)} Bcf` : null));
    else if (k === 'spr') rows.push(row('Site', f.name), row('State', f.state), row('Design capacity', f.cap != null ? `${n0(f.cap)} million barrels` : null));
    else if (k === 'rail') rows.push(row('Terminal', f.name), row('City', `${f.city}, ${f.state}`), row('Handling', f.handling));
    else rows.push(row('Name', f.title));
    detail.replaceChildren(...[h('h3', {}, f.title), h('p', { class: 'og-kind' }, h('i', { class: `og-sw ${L.kind}`, style: `--c:${L.color}` }), L.name),
      h('table', { class: 'og-kv' }, rows.filter(Boolean)), extra, h('p', { class: 'src' }, `Source: ${srcTxt}${vint(k) ? `, ${vint(k)}` : ''}.`)].filter(Boolean));
    if (window.innerWidth < 960 && !detail._quiet) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---- filter and paint
  function paint() {
    const q = search.value.trim().toLowerCase();
    let shown = 0, matched = 0;
    for (const L of LAYERS) {
      const visible = on.has(L.k);
      groups[L.k].style.display = visible ? '' : 'none';
      if (!visible) continue;
      F[L.k].forEach((f, i) => {
        const hitQ = !q || `${f.title} ${f.op || ''} ${f.name || ''} ${f.corp || ''}`.toLowerCase().includes(q);
        elsOf[L.k][i].classList.toggle('dim', !!q && !hitQ);
        shown += 1;
        if (q && hitQ && !['basins', 'plays'].includes(L.k)) matched += 1;
      });
    }
    count.textContent = q ? `${matched.toLocaleString('en-US')} features match “${search.value.trim()}”` : `${shown.toLocaleString('en-US')} features shown`;
  }
  search.addEventListener('input', () => { setParam('q', search.value.trim() || null); paint(); });
  paint();
  requestAnimationFrame(() => { if (params.get('st')) zoomTo('st', params.get('st')); else if (params.get('b')) zoomTo('b', params.get('b')); });

  root.append(note(`Map layers are EIA's public GIS files (pipelines January 2020; refineries ${g.refineries_geo?.vintage}; basins and plays as dated in each layer). EIA's public pipeline layers carry names and operators only: no capacity, origin or destination. Gas pipeline capacity shown in the detail panel comes from EIA's state-to-state capacity file, matched by name. LNG terminals sit at their county centre and import ports at their city centre, so their markers are approximate. Lines show where pipelines run, not which basin supplies which refinery.`));
  // summary tables under the map
  root.append(...section('Largest crude import ports of entry', `Average crude oil imports, ${o.ports_imp?.from} to ${o.ports_imp?.to}, thousand barrels a day (reported by importing companies to EIA). "Ports" are customs ports of entry, which include pipeline crossings from Canada and inland districts.`));
  root.append(table([
    { label: 'Port of entry', get: (p) => p.port }, { label: 'Region', get: (p) => padd(p.padd) },
    { label: 'Thousand b/d', num: true, get: (p) => n1(p.kbd) },
    { label: 'Main origins', get: (p) => (p.by || []).slice(0, 3).map(([c, v]) => `${c} ${n0(v)}`).join(', ') },
  ], (o.ports_imp?.ports || []).slice(0, 15)));
}

// ---------------------------------------------------------------- basins
const SHORT = { permian: 'Permian', bakken: 'Bakken', eagleford: 'Eagle Ford', appalachia: 'Appalachia', haynesville: 'Haynesville', anadarko: 'Anadarko', dj: 'DJ (Niobrara)', powder: 'Powder River', gom: 'Gulf (federal)' };
const OIL_RES = { permian: 'Permian', bakken: 'Williston', eagleford: 'Western Gulf', appalachia: 'Appalachian', anadarko: 'Anadarko', dj: 'Denver-Julesburg' };
const GAS_RES = { permian: 'Permian', bakken: 'Williston', eagleford: 'Western Gulf', appalachia: 'Appalachian', haynesville: 'Texas-Louisiana Salt', anadarko: 'Anadarko' };


// ---------------------------------------------------------------- covers: an original illustration and a line from the data
const OG_COVERS = {
  companies: () => ({ kicker: 'Oil and gas · Companies', title: ['The listed ', 'companies'], scene: 'tickerboard', seed: 19, sub: 'What the market says US producers, pipelines, refiners and service companies are worth.' }),
  snapshot: (o) => { const c = lastOf(steo(o, 'crude_PUS').hist); return { kicker: 'Oil and gas · Snapshot', title: ['From the well ', 'to the world'], scene: 'oilfield', seed: 11,
    sub: c ? `The US pumps about ${Number(c[1]).toFixed(1)} million barrels of crude a day (EIA estimate, ${fmt.month(T(iso(c[0])))}).` : 'The US oil and gas industry from basin to export.' }; },
  map: () => ({ kicker: 'Oil and gas · Infrastructure map', title: ['The pipes, plants ', 'and ports'], scene: 'pipeline', seed: 5,
    sub: 'Every major pipeline, refinery, processing plant, storage field and export terminal, on one map.' }),
  basins: (o) => ({ kicker: 'Oil and gas · Basins', title: ['What lies ', 'beneath'], scene: 'strata', seed: 3,
    sub: `${(o.basins || []).length} basins, from the Permian to the Gulf of Mexico: where they are, what they produce and how much they hold.` }),
  wells: () => ({ kicker: 'Oil and gas · Well decline curves', title: ['How fast ', 'wells fade'], scene: 'wells', seed: 29,
    sub: 'A shale well gives most of its oil in its first two years. Pennsylvania\'s well-by-well records show the curve.' }),
  refining: (o) => { const cap = (o.refineries?.sites || []).reduce((a, s2) => a + (s2.oper || 0), 0); return { kicker: 'Oil and gas · Refining', title: ['Crude in, ', 'fuel out'], scene: 'refinery', seed: 13,
    sub: `${(cap / 1e6).toFixed(1)} million barrels a day of crude distillation capacity at ${(o.refineries?.sites || []).filter((s2) => s2.oper > 0).length} refineries (${o.refineries?.asof}).` }; },
  trade: (o) => { const l = lastOf(o.trade?.lng_total); return { kicker: 'Oil and gas · LNG and trade', title: ['Shipped ', 'abroad'], scene: 'harbor', seed: 17,
    sub: l ? `US LNG exports ran at ${Number(l[1]).toFixed(1)} Bcf a day in ${fmt.month(T(iso(l[0])))} (EIA).` : 'Where US crude, gas and LNG go.' }; },
  markets: () => ({ kicker: 'Oil and gas · Markets', title: ['Stocks, rigs ', 'and runs'], scene: 'tankfarm', seed: 23,
    sub: 'The weekly numbers traders watch: inventories, rig counts, refinery runs and prices.' }),
};

// ---------------------------------------------------------------- small maps for the Basins and Refining tabs
const centre = (d) => { // average of a path's vertices: good enough to place a label
  const n = (d.match(/-?\d+(\.\d+)?/g) || []).map(Number); let x = 0, y = 0, k = 0;
  for (let i = 0; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; k++; }
  return k ? [x / k, y / k] : [0, 0];
};
// a smaller map on the same base as the infrastructure map: filled land, crisp borders, and the same
// zoom (buttons, wheel, pinch) and drag. Text, circles and the key keep their on-screen size when zoomed.
export function miniMap(container, g, paint) {
  const W = g.frame?.[0] || 975, H = g.frame?.[1] || 610;
  container.classList.add('og-mapbox');
  const tip = h('div', { class: 'tooltip', hidden: true });
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'og-svg', role: 'img' });
  const base = el('g', { class: 'og-states' }, svg);
  for (const st of g.states || []) el('path', { d: st.d }, base);
  const show = (e, lines) => {
    if (drag?.moved) return;
    tip.hidden = false; tip.replaceChildren(...lines.map((l, i) => h(i ? 'div' : 'strong', {}, l)));
    const r = container.getBoundingClientRect();
    tip.style.left = `${Math.max(4, Math.min(e.clientX - r.left + 12, r.width - 230))}px`; tip.style.top = `${e.clientY - r.top + 14}px`;
  };
  const hide = () => { tip.hidden = true; };
  paint(svg, { show, hide, W, H });
  // ---- zoom and pan (the map always fills the frame; limits apply before the view moves)
  let vb = { x: 0, y: 0, w: W, h: H }, drag = null, pinch = null;
  const circles = [...svg.querySelectorAll('circle:not(.fixed circle)')].map((c) => [c, +c.getAttribute('r')]);
  const fixed = [...svg.querySelectorAll('.fixed')];
  const setVB = () => {
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    const k = vb.w / W;
    svg.style.setProperty('--k', k);
    for (const [c, r] of circles) c.setAttribute('r', r * Math.sqrt(k));
    for (const f of fixed) f.setAttribute('transform', `translate(${vb.x},${vb.y}) scale(${k})`);
  };
  const clamp = () => { vb.w = Math.min(W, Math.max(W / 12, vb.w)); vb.h = vb.w * (H / W); vb.x = Math.min(W - vb.w, Math.max(0, vb.x)); vb.y = Math.min(H - vb.h, Math.max(0, vb.y)); };
  const zoomBy = (f, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2) => { const nw = Math.min(W, Math.max(W / 12, vb.w * f)), s = nw / vb.w; if (Math.abs(s - 1) < 1e-9) return; vb.x = cx - (cx - vb.x) * s; vb.y = cy - (cy - vb.y) * s; vb.w = nw; clamp(); setVB(); };
  const at = (x, y) => { const r = svg.getBoundingClientRect(); return [vb.x + ((x - r.left) / r.width) * vb.w, vb.y + ((y - r.top) / r.height) * vb.h]; };
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(e.deltaY > 0 ? 1.2 : 1 / 1.2, ...at(e.clientX, e.clientY)); }, { passive: false });
  const ptrs = new Map();
  svg.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y, moved: false };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), w: vb.w }; drag = null; }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = svg.getBoundingClientRect();
    if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; zoomBy((pinch.w * (pinch.d / Math.hypot(a.x - b.x, a.y - b.y))) / vb.w, ...at((a.x + b.x) / 2, (a.y + b.y) / 2)); }
    else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; hide(); svg.setPointerCapture(e.pointerId); }
      if (drag.moved) { vb.x = drag.vx - (dx / r.width) * vb.w; vb.y = drag.vy - (dy / r.height) * vb.h; clamp(); setVB(); }
    }
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (!ptrs.size) drag = null; };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  const zoomBtns = h('div', { class: 'og-zoom' },
    h('button', { type: 'button', 'aria-label': 'Zoom in', onclick: () => zoomBy(0.6) }, '+'),
    h('button', { type: 'button', 'aria-label': 'Zoom out', onclick: () => zoomBy(1 / 0.6) }, '−'),
    h('button', { type: 'button', 'aria-label': 'Reset view', onclick: () => { vb = { x: 0, y: 0, w: W, h: H }; setVB(); } }, '⟲'));
  container.append(svg, tip, zoomBtns);
  setVB();
  // zoom to a box on the map ({x, y, width, height}), or back to the whole country
  return { svg, zoomTo: (b) => { const w = b ? Math.max(b.width, b.height * (W / H)) * 1.3 : W; vb = b ? { w, h: 0, x: b.x + b.width / 2 - w / 2, y: b.y + b.height / 2 - (w * (H / W)) / 2 } : { x: 0, y: 0, w: W, h: H }; clamp(); setVB(); } };
}
async function basinMap(root, o, B) {
  const p = panel('Where the basins are', 'EIA sedimentary basin and shale play boundaries (U.S. Energy Atlas) · Reported; output EIA, see the scorecard below');
  p.body.className = 'og-mini';
  root.append(panels(1, p.node));
  let g;
  try { g = await load('oilgas-map.json'); } catch (e) { p.body.append(failed('Map layers', e)); return; }
  const byPoly = Object.fromEntries(Object.entries(BASIN_MAP).map(([k, v]) => [v, B.find((b) => b.key === k)]).filter(([, b]) => b));
  miniMap(p.body, g, (svg, { show, hide, W }) => {
    const labels = [];
    for (const f of g.basins?.features || []) {
      const b = byPoly[f.name];
      const path = el('path', { d: f.d, class: `bz${b ? ' key' : ''}`, style: b ? `fill:${b.color};stroke:${b.color}` : '' }, svg);
      const [x, y] = centre(f.d);
      if (b) {
        labels.push({ x, y, t: b.short, key: true });
        const txt = [`${b.name}`, `EIA basin outline: ${f.name}`,
          b.c != null ? `Crude ${b.c.toFixed(2)} million b/d (${fmt.month(b.cT)})` : 'Crude: no EIA series', b.g != null ? `Gas ${b.g.toFixed(1)} Bcf/d (${fmt.month(b.gT)})` : 'Gas: no EIA series', b.src];
        path.addEventListener('mousemove', (e) => show(e, txt)); path.addEventListener('mouseleave', hide);
      } else {
        labels.push({ x, y, t: f.name, key: false });
        path.addEventListener('mousemove', (e) => show(e, [`${f.name} basin`, 'Not one of the basins tracked here'])); path.addEventListener('mouseleave', hide);
      }
    }
    for (const f of g.plays?.features || []) el('path', { d: f.d, class: 'play' }, svg);
    // key basins labelled in bold; the rest in small grey type where they do not collide
    const placed = [];
    for (const l of labels.sort((a, b) => b.key - a.key)) {
      const w = l.t.length * (l.key ? 7 : 5.4), box = [l.x - w / 2, l.y - 9, l.x + w / 2, l.y + 4];
      if (placed.some((q) => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) continue;
      placed.push(box);
      el('text', { x: Math.min(Math.max(l.x, w / 2 + 2), W - w / 2 - 2), y: l.y, 'text-anchor': 'middle', class: `blab${l.key ? '' : ' minor'}` }, svg).textContent = l.t;
    }
  });
  p.body.after(note('Coloured: the basins tracked on this page, in the scorecard\'s colours. Grey: other US sedimentary basins. Dashed outlines: EIA\'s shale and tight plays. Eagle Ford sits in the Western Gulf basin and Haynesville in the Texas-Louisiana-Mississippi Salt basin; the federal Gulf of Mexico is offshore and not drawn. Hover a basin for its latest output.'));
}
async function refineryMap(root, o) {
  const sites = (o.refineries?.sites || []).filter((s) => s.oper > 0);
  const places = o.places?.refineries || {};
  const p = panel(`Every operating US refinery, sized by crude distillation capacity, ${o.refineries?.asof}`, `EIA Refinery Capacity Report; locations EIA U.S. Energy Atlas · Reported`);
  p.body.className = 'og-mini';
  root.append(panels(1, p.node));
  let g;
  try { g = await load('oilgas-map.json'); } catch (e) { p.body.append(failed('Map layers', e)); return; }
  const pc = (k) => P[(+k - 1) % P.length];
  p.head.after(legend(['1', '2', '3', '4', '5'].map((k) => ({ name: padd(k), color: pc(k), box: true }))));
  const R = (v) => 1.2 + Math.sqrt(v / 1000) * 1.0; // area proportional to capacity
  let missing = 0;
  miniMap(p.body, g, (svg, { show, hide, W, H }) => {
    const pts2 = sites.map((s) => ({ ...s, xy: places[`${s.corp}|${s.site}|${s.state}`]?.xy })).filter((s) => { if (!s.xy) missing++; return s.xy; }).sort((a, b) => b.oper - a.oper);
    for (const s of pts2) {
      const c = el('circle', { cx: s.xy[0], cy: s.xy[1], r: R(s.oper), class: 'ref', style: `fill:${pc(s.padd)}` }, svg);
      const txt = [`${s.co}`, `${s.site}, ${s.state} · ${padd(s.padd)}`, `${n0(s.oper)} b/cd crude distillation${s.idle ? `, ${n0(s.idle)} idle` : ''}`, s.status];
      c.addEventListener('mousemove', (e) => show(e, txt)); c.addEventListener('mouseleave', hide);
    }
    const key = el('g', { class: 'size-key', transform: `translate(${W - 150},${H - 70})` }, el('g', { class: 'fixed' }, svg));
    let x = 0;
    for (const v of [50000, 250000, 500000]) { const r = R(v); el('circle', { cx: x + r, cy: 40 - r, r }, key); el('text', { x: x + r, y: 54, 'text-anchor': 'middle' }, key).textContent = `${v / 1000}k`; x += 2 * r + 14; }
    el('text', { x: 0, y: 0 }, key).textContent = 'b/cd';
  });
  p.body.after(note(`Circle area is proportional to operating crude distillation capacity (barrels per calendar day). ${missing ? `${missing} small ${missing === 1 ? 'site with no matched location is left off the map but is' : 'sites with no matched location are left off the map but are'} in the table below. ` : ''}Hover a circle for the refinery.`));
}

function basinData(o) {
  const sumRows = (rows, pre) => { const xs = (rows || []).filter((r) => pre && r.basin.startsWith(pre)); return xs.length ? { prod: xs.reduce((a, r) => a + r.prod, 0), res: xs.reduce((a, r) => a + r.res, 0), prod_prev: xs.reduce((a, r) => a + r.prod_prev, 0), res_prev: xs.reduce((a, r) => a + r.res_prev, 0), plays: xs.map((r) => r.play).join('; ') } : null; };
  const usC = steo(o, 'crude_PUS').hist;
  const usG = pts(o.prod?.gas?.US);
  return (o.basins || []).map((b, i) => {
    const out = { ...b, short: SHORT[b.key] || b.name, color: P[i % P.length] };
    if (b.steo) {
      const c = steo(o, `crude_${b.steo}`), gq = steo(o, `gas_${b.steo}`);
      out.crude = pts(c.hist); out.crudeFc = pts(c.fc); out.gas = pts(gq.hist); out.gasFc = pts(gq.fc); out.src = 'EIA STEO';
      if (b.key === 'gom') { out.crude = pts(o.prod?.crude?.GOM, 1 / 1000); out.crudeFc = []; out.src = 'EIA (crude: reported, federal offshore; gas: STEO estimate)'; }
    } else if (b.dpr && o.dpr?.[b.dpr]) {
      out.crude = pts(o.dpr[b.dpr].crude, 1 / 1000); out.gas = pts(o.dpr[b.dpr].gas); out.crudeFc = []; out.gasFc = []; out.src = 'EIA DPR (ended June 2024)';
    } else { out.crude = []; out.gas = []; out.crudeFc = []; out.gasFc = []; out.src = 'no EIA series'; }
    out.dprC = b.dpr && o.dpr?.[b.dpr] ? pts(o.dpr[b.dpr].crude, 1 / 1000) : [];
    out.dprG = b.dpr && o.dpr?.[b.dpr] ? pts(o.dpr[b.dpr].gas) : [];
    const lc = lastOf(out.crude), lg = lastOf(out.gas);
    out.c = lc?.[1]; out.g = lg?.[1]; out.cT = lc?.[0]; out.gT = lg?.[0];
    const yc = yearAgo(out.crude), yg = yearAgo(out.gas);
    out.cG = yc && lc ? (lc[1] / yc[1] - 1) * 100 : null; out.gG = yg && lg ? (lg[1] / yg[1] - 1) * 100 : null;
    // share of the US total in the latest month that both series cover
    const share = (part, whole) => {
      const w = lastOf(whole), pL = lastOf(part);
      if (!w || !pL) return null;
      const t = Math.min(w[0], pL[0]);
      const a = at(part, t), c = at(whole, t);
      return a && c && Math.abs(a[0] - c[0]) < 20 * 864e5 && Math.abs(a[0] - t) < 20 * 864e5 ? { v: (a[1] / c[1]) * 100, t: a[0] } : null;
    };
    const cs = share(out.crude, pts(usC)), gs2 = share(out.gas, usG);
    out.cSh = cs?.v ?? null; out.gSh = gs2?.v ?? null; out.gShT = gs2?.t;
    out.oilR = sumRows(o.reserves?.oil_plays?.rows, OIL_RES[b.key]);
    out.gasR = sumRows(o.reserves?.gas_plays?.rows, GAS_RES[b.key]);
    return out;
  });
}

function basins(root, ctx) {
  const { o, params, setParam } = ctx;
  const B = basinData(o);
  const yr0 = o.reserves?.year;
  root.append(...section('Where the basins are', 'The basins tracked here, on the map. Hover one for its latest crude and gas output.'));
  basinMap(root, o, B);
  root.append(...section('Basin scorecard', `Latest crude (million b/d) and marketed gas (Bcf/d) output, growth on a year earlier, share of the US total, and proved (1P) reserves in each basin's shale and tight plays at end-${yr0}, with reserves divided by that year's production (R/P, years).`));
  root.append(table([
    { label: 'Basin', get: (b) => h('span', { class: 'swname', title: b.name }, h('i', { class: 'sw', style: `background:${b.color}` }), b.short) },
    { label: 'Crude', num: true, get: (b) => (b.c == null ? 'n/a' : b.c.toFixed(2)) },
    { label: 'yoy', num: true, get: (b) => sg(1, '%')(b.cG), tone: (b) => (b.cG > 0 ? 'up' : b.cG < 0 ? 'down' : '') },
    { label: 'US share', num: true, get: (b) => (b.cSh == null ? 'n/a' : `${b.cSh.toFixed(0)}%`) },
    { label: 'Gas', num: true, get: (b) => (b.g == null ? 'n/a' : b.g.toFixed(1)) },
    { label: 'yoy', num: true, get: (b) => sg(1, '%')(b.gG), tone: (b) => (b.gG > 0 ? 'up' : b.gG < 0 ? 'down' : '') },
    { label: 'US share', num: true, get: (b) => (b.gSh == null ? 'n/a' : `${b.gSh.toFixed(0)}%`) },
    { label: `Oil 1P, bn bbl`, num: true, get: (b) => (b.oilR ? (b.oilR.res / 1000).toFixed(1) : 'n/a') },
    { label: 'Oil R/P', num: true, get: (b) => (b.oilR ? (b.oilR.res / b.oilR.prod).toFixed(1) : 'n/a') },
    { label: 'Gas 1P, Tcf', num: true, get: (b) => (b.gasR ? b.gasR.res.toFixed(1) : 'n/a') },
    { label: 'Gas R/P', num: true, get: (b) => (b.gasR ? (b.gasR.res / b.gasR.prod).toFixed(1) : 'n/a') },
    { label: 'As of', get: (b) => (b.cT || b.gT ? `${fmt.month(b.cT || b.gT)}${b.src.includes('DPR') ? ' (DPR)' : ''}` : 'no series') },
  ], B));
  root.append(note(`Output: EIA Short-Term Energy Outlook regional history (EIA estimates, ${o.steo?.vintage} edition) for Permian, Bakken, Eagle Ford, Appalachia, Haynesville and federal Gulf gas; federal Gulf crude is reported monthly production. Anadarko and Denver-Julesburg (Niobrara) come from EIA's Drilling Productivity Report, which EIA stopped in June 2024, so they are older and not comparable with the STEO regions. EIA publishes no production or reserves series for the Powder River basin, so it shows n/a. Shares are calculated against EIA's US totals for the latest month both cover (crude: STEO US total; gas: reported US marketed production, which runs a couple of months behind). Reserves are EIA's proved reserves for shale and tight plays only (Table 2 and 4 of U.S. Crude Oil and Natural Gas Proved Reserves), so conventional reserves in the same basin are not included; R/P is calculated. Appalachian gas sums the Marcellus and Utica plays. 2P and 3P reserves are not published on a comparable public basis, so only 1P is shown.`));

  // comparison
  const avail = B.filter((b) => b.crude.length || b.gas.length);
  let pick = new Set((params.get('cmp') || 'permian,bakken,eagleford,appalachia,haynesville').split(',').filter((k) => avail.some((b) => b.key === k)));
  root.append(...section('Compare basins', 'Pick two or more basins. Solid lines are EIA history; dashed lines are EIA\'s Short-Term Energy Outlook forecast and are estimates, not data.'));
  const chips = h('div', { class: 'og-chips', role: 'group', 'aria-label': 'Basins to compare' }, avail.map((b) => {
    const btn = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(pick.has(b.key)), style: `--c:${b.color}`, onclick: () => {
      if (pick.has(b.key)) pick.delete(b.key); else pick.add(b.key);
      btn.setAttribute('aria-pressed', String(pick.has(b.key)));
      setParam('cmp', [...pick].join(','));
      drawCmp();
    } }, h('i', { class: 'sw', style: `background:${b.color}` }), b.name);
    return btn;
  }));
  root.append(chips);
  const holder = h('div');
  root.append(holder);
  const drawCmp = () => {
    holder.replaceChildren();
    const sel = B.filter((b) => pick.has(b.key));
    const lines = (kind, kfc) => sel.flatMap((b) => [{ name: b.short, color: b.color, points: b[kind] }, ...(b[kfc]?.length ? [{ name: `${b.short}, forecast`, color: b.color, points: b[kfc], dash: true, noLegend: true }] : [])]);
    const key = (ser) => [...ser.filter((x) => !x.noLegend).map((x) => ({ name: x.name, color: x.color })), ...(ser.some((x) => x.dash) ? [{ name: 'Forecast (estimate)', color: 'var(--color-muted)', dash: true }] : [])];
    const last = lastOf(steo(o, 'crude_PM').hist);
    const gridS = chartGrid([
      { title: 'Crude oil output, million barrels a day', src: src('EIA STEO', 'e', last ? fmt.month(T(last[0])) : ''), series: lines('crude', 'crudeFc'), legendItems: key(lines('crude', 'crudeFc')), yFmt: (v) => v.toFixed(1) },
      { title: 'Marketed natural gas output, Bcf a day', src: src('EIA STEO', 'e', last ? fmt.month(T(last[0])) : ''), series: lines('gas', 'gasFc'), legendItems: key(lines('gas', 'gasFc')), yFmt: (v) => v.toFixed(0) },
      { title: 'Longer history: crude, million b/d (Drilling Productivity Report)', src: src('EIA DPR', 'e', 'Jun 2024 (discontinued)'), series: sel.filter((b) => b.dprC.length).map((b) => ({ name: b.short, color: b.color, points: b.dprC })), yFmt: (v) => v.toFixed(1) },
      { title: 'Longer history: gas, Bcf a day (Drilling Productivity Report)', src: src('EIA DPR', 'e', 'Jun 2024 (discontinued)'), series: sel.filter((b) => b.dprG.length).map((b) => ({ name: b.short, color: b.color, points: b.dprG })), yFmt: (v) => v.toFixed(0) },
      ...['rigs', 'completions', 'ducs'].map((k) => ({ title: { rigs: 'Active rigs', completions: 'Wells completed a month', ducs: 'Drilled but uncompleted wells (DUCs)' }[k], src: src('EIA STEO', k === 'rigs' ? 'r' : 'e', last ? fmt.month(T(last[0])) : ''),
        ...(() => { const ser = sel.filter((b) => b.steo && o.steo.series[`${k}_${b.steo}`]).flatMap((b) => [{ name: b.short, color: b.color, points: pts(steo(o, `${k}_${b.steo}`).hist) }, { name: `${b.short}, forecast`, color: b.color, points: pts(steo(o, `${k}_${b.steo}`).fc), dash: true, noLegend: true }]); return { series: ser, legendItems: key(ser) }; })(),
        yFmt: (v) => v.toFixed(0) })),
      { title: 'New-well oil output per rig, thousand b/d', src: src('EIA STEO', 'e', last ? fmt.month(T(last[0])) : ''), series: sel.filter((b) => b.steo && o.steo.series[`newwell_oil_per_rig_${b.steo}`]).map((b) => ({ name: b.short, color: b.color, points: pts(steo(o, `newwell_oil_per_rig_${b.steo}`).hist) })), yFmt: (v) => v.toFixed(1) },
    ], null);
    holder.append(gridS.node);
  };
  drawCmp();

  // rankings
  root.append(...section('Rankings', 'Latest month against a year earlier; reserves at the end of the latest reserves year.'));
  const withC = B.filter((b) => b.c != null && b.src.startsWith('EIA STEO')).sort((a, b) => b.c - a.c);
  const withG = B.filter((b) => b.g != null && b.src.startsWith('EIA STEO')).sort((a, b) => b.g - a.g);
  const pr = panel('Crude output by basin, million b/d', src('EIA STEO', 'e', withC[0]?.cT ? fmt.month(withC[0].cT) : ''));
  const pg = panel('Gas output by basin, Bcf/d', src('EIA STEO', 'e', withG[0]?.gT ? fmt.month(withG[0].gT) : ''));
  const ro = panel(`Oil proved reserves by shale play, billion barrels, end-${yr0}`, src('EIA proved reserves', 'r', String(yr0)));
  const rg = panel(`Gas proved reserves by shale play, Tcf, end-${yr0}`, src('EIA proved reserves', 'r', String(yr0)));
  [pr, pg, ro, rg].forEach((p) => p.head.after(legend([{ name: 'Latest', color: P[0], box: true }, { name: 'Year earlier', color: 'var(--series-ref)', box: true }])));
  root.append(panels(2, pr.node, pg.node, ro.node, rg.node));
  const ya = (arr) => { const y = yearAgo(arr); return y ? y[1] : null; };
  barChart(pr.body, { cats: withC.map((b) => b.short), series: [{ name: 'Latest', color: P[0], values: Object.fromEntries(withC.map((b) => [b.short, b.c])) }, { name: 'Year earlier', color: 'var(--series-ref)', values: Object.fromEntries(withC.map((b) => [b.short, ya(b.crude)])) }], yFmt: (v) => v.toFixed(1) });
  barChart(pg.body, { cats: withG.map((b) => b.short), series: [{ name: 'Latest', color: P[0], values: Object.fromEntries(withG.map((b) => [b.short, b.g])) }, { name: 'Year earlier', color: 'var(--series-ref)', values: Object.fromEntries(withG.map((b) => [b.short, ya(b.gas)])) }], yFmt: (v) => v.toFixed(0) });
  const playRows = (t) => (t?.rows || []).filter((r) => r.play);
  const lab = (r) => r.play.replace(/\*$/, '').split(',')[0].split('/')[0];
  barChart(ro.body, { cats: playRows(o.reserves?.oil_plays).map(lab), series: [{ name: 'Latest', color: P[0], values: Object.fromEntries(playRows(o.reserves?.oil_plays).map((r) => [lab(r), r.res / 1000])) }, { name: 'Year earlier', color: 'var(--series-ref)', values: Object.fromEntries(playRows(o.reserves?.oil_plays).map((r) => [lab(r), r.res_prev / 1000])) }], yFmt: (v) => v.toFixed(0) });
  barChart(rg.body, { cats: playRows(o.reserves?.gas_plays).map(lab), series: [{ name: 'Latest', color: P[0], values: Object.fromEntries(playRows(o.reserves?.gas_plays).map((r) => [lab(r), r.res])) }, { name: 'Year earlier', color: 'var(--series-ref)', values: Object.fromEntries(playRows(o.reserves?.gas_plays).map((r) => [lab(r), r.res_prev])) }], yFmt: (v) => v.toFixed(0) });

  // US reserves history and by state
  const oh = o.reserves?.oil_hist?.rows || [], gh = o.reserves?.gas_hist?.rows || [];
  root.append(...section('US proved reserves', 'All US proved reserves (conventional and shale), year-end, with what changed them. Reserves move with prices: a lower price makes some barrels uneconomic and they drop out as "revisions".'));
  root.append(chartGrid([
    { title: 'Crude and condensate proved reserves, billion barrels', src: src('EIA proved reserves', 'r', String(oh.slice(-1)[0]?.[0] || '')), series: [{ name: 'Proved reserves', color: P[0], points: oh.map((r) => [T(`${r[0]}-12-31`), r[5] / 1000]) }], yFmt: (v) => v.toFixed(0), zero: true },
    { title: 'Natural gas (wet) proved reserves, trillion cubic feet', src: src('EIA proved reserves', 'r', String(gh.slice(-1)[0]?.[0] || '')), series: [{ name: 'Proved reserves', color: P[2], points: gh.map((r) => [T(`${r[0]}-12-31`), r[5] / 1000]) }], yFmt: (v) => v.toFixed(0), zero: true },
  ], null).node);
  const stRows = (rows) => (rows || []).filter((r) => !r.sub && !/Total|Lower 48|Other States/.test(r.area));
  const topOil = stRows(o.reserves?.oil_states).sort((a, b) => b.res - a.res).slice(0, 12);
  const gasBy = Object.fromEntries(stRows(o.reserves?.gas_states).map((r) => [r.area, r]));
  root.append(...section(`Reserves by state, end-${yr0}`, 'Crude oil and lease condensate (million barrels) and wet natural gas (billion cubic feet), with reserves-to-production ratios (calculated).'));
  root.append(table([
    { label: 'State or area', get: (r) => r.area.replace(/\s*\(.*\)/, '') },
    { label: 'Oil reserves', num: true, get: (r) => n0(r.res) }, { label: 'Oil output', num: true, get: (r) => n0(r.prod) }, { label: 'Oil R/P', num: true, get: (r) => (r.prod ? (r.res / r.prod).toFixed(1) : 'n/a') },
    { label: 'Gas reserves', num: true, get: (r) => n0(gasBy[r.area]?.res) }, { label: 'Gas output', num: true, get: (r) => n0(gasBy[r.area]?.prod) },
    { label: 'Gas R/P', num: true, get: (r) => (gasBy[r.area]?.prod ? (gasBy[r.area].res / gasBy[r.area].prod).toFixed(1) : 'n/a') },
  ], topOil));
}

// ---------------------------------------------------------------- wells
async function wells(root, { params, setParam }) {
  let w;
  try { w = await load('oilgas-wells.json'); } catch (e) { root.append(failed('Well production data', e)); return; }
  const vy = Object.keys(w.vintages || {}).sort();
  root.append(...section('Pennsylvania Marcellus and Utica horizontal gas wells',
    `Monthly gas output of every unconventional horizontal well in Pennsylvania, as reported by operators to the Pennsylvania Department of Environmental Protection, through ${w.through}. ${n0(w.wells_used)} wells have a known first month of production (first production after January 2017, when monthly reporting began). Rates are Mcf a day: the month's reported gas divided by the days in the month.`));
  if (!vy.length) { root.append(note('The well history is still being loaded; curves appear once at least a year of monthly reports is in.')); return; }
  const ops = Object.keys(w.operators || {});
  let op = ops.includes(params.get('op')) ? params.get('op') : '';
  let stat = params.get('stat') === 'median' ? 'median' : 'mean';
  let scale = params.get('scale') === 'lin' ? 'lin' : 'log';
  const opSel = select([['', 'All operators'], ...ops.map((x) => [x, x])], op, (v) => { op = v; setParam('op', v || null); drawAll(); }, 'Operator');
  root.append(controls(control('Operator', opSel), control('Average', seg([['mean', 'Mean'], ['median', 'Median']], stat, (v) => { stat = v; setParam('stat', v === 'mean' ? null : v); drawAll(); }, 'Average')),
    control('Scale', seg([['log', 'Log'], ['lin', 'Linear']], scale, (v) => { scale = v; setParam('scale', v === 'log' ? null : v); drawAll(); }, 'Scale'))));
  const pv = panel('Type curves by first-production year (vintage), Mcf a day', src('PA DEP', 'c', w.through));
  const pw = panel('One well against its vintage', src('PA DEP', 'r', w.through));
  root.append(panels(1, pv.node, pw.node));
  const wellSel = h('select', { 'aria-label': 'Well' });
  pw.head.after(h('div', { class: 'controls og-wellsel' }, control('Well (the 30 largest of each vintage)', wellSel)));
  const statsBox = h('div');
  root.append(...section('Well metrics by vintage', 'Medians across wells. Initial production (IP) is the best of the first three months. First-year decline is the fall from that peak month to the same month a year later. Cumulative output is over the first 12 and 60 months on production, counting only wells old enough to have them.'), statsBox);
  const totP = panel('Pennsylvania unconventional gas output, Bcf a day', src('PA DEP', 'c', w.through));
  const totHead = section('Statewide output', 'All unconventional wells in the monthly reports, summed (calculated).');
  const idx = stat === 'median' ? 2 : 1;
  const drawAll = () => {
    const k = stat === 'median' ? 2 : 1;
    void idx;
    const src0 = op ? w.operators[op] : null;
    const vint = op ? Object.fromEntries(Object.keys(src0.vint).map((y) => [y, { stats: src0.vint[y] }])) : w.vintages;
    const curves = op ? [{ name: op, color: P[0], points: src0.curve.map((r) => [r[0], r[k]]) }] : vy.map((y, i) => ({ name: y, color: `color-mix(in oklch, var(--og-gas) ${30 + (70 * i) / Math.max(1, vy.length - 1)}%, var(--color-paper-3))`, points: (w.vintages[y].curve || []).map((r) => [r[0], r[k]]) }));
    pv.node.querySelector('.legend')?.remove();
    pv.head.after(legend(curves.map((c) => ({ name: c.name, color: c.color }))));
    xyChart(pv.body, { series: curves, xFmt: (x) => `${x}`, yFmt: (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : v.toFixed(0)), log: scale === 'log', xLabel: 'months on production' });
    // wells list
    const list = (w.wells || []).filter((x) => !op || x.op === op);
    const cur = list.find((x) => x.id === params.get('well')) || list.slice().sort((a, b) => b.cum - a.cum)[0];
    wellSel.replaceChildren(...list.map((x) => h('option', { value: x.id, selected: cur && x.id === cur.id }, `${x.name} (${x.county}, ${x.first}) — ${x.op}`)));
    wellSel.onchange = () => { setParam('well', wellSel.value); drawWell(list.find((x) => x.id === wellSel.value)); };
    drawWell(cur);
    // stats table
    statsBox.replaceChildren(table([
      { label: 'Vintage', get: (r) => r.y }, { label: 'Wells', num: true, get: (r) => n0(r.s.n) },
      { label: 'IP, Mcf/d', num: true, get: (r) => n0(r.s.ip) }, { label: 'First-year decline', num: true, get: (r) => (r.s.decline1 == null ? 'n/a' : `${r.s.decline1.toFixed(0)}%`) },
      { label: '12-month cum, Bcf', num: true, get: (r) => (r.s.cum12 == null ? 'n/a' : r.s.cum12.toFixed(2)) },
      { label: '60-month cum, Bcf', num: true, get: (r) => (r.s.cum60 == null ? 'n/a' : r.s.cum60.toFixed(2)) },
      { label: 'Wells with 60 months', num: true, get: (r) => n0(r.s.n60) },
    ], Object.keys(vint).sort().map((y) => ({ y, s: vint[y].stats })).filter((r) => r.s && r.s.n)));
  };
  const drawWell = (x) => {
    if (!x) { pw.body.replaceChildren(h('p', { class: 'note' }, 'No wells in this selection.')); return; }
    const y = x.first.slice(0, 4);
    const k = stat === 'median' ? 2 : 1;
    const vc = (w.vintages[y]?.curve || []).map((r) => [r[0], r[k]]);
    pw.node.querySelector('.legend')?.remove();
    pw.head.nextSibling.after(legend([{ name: `${x.name}`, color: P[1] }, { name: `${y} vintage ${stat}`, color: 'var(--series-ref)' }]));
    xyChart(pw.body, { series: [{ name: x.name, color: P[1], points: x.r.map((v, i) => [i + 1, v]) }, { name: `${y} ${stat}`, color: 'var(--series-ref)', points: vc }],
      xFmt: (v) => `${v}`, yFmt: (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : v.toFixed(0)), log: scale === 'log', xLabel: 'months on production' });
  };
  drawAll();
  root.append(...totHead, panels(1, totP.node));
  const tot = pts(w.total);
  const g = chartGrid([{ title: '', series: [{ name: 'PA unconventional gas', color: P[2], points: tot }], yFmt: (v) => v.toFixed(0), zero: true }], null, 1);
  totP.body.replaceWith(g.node.querySelector('.chart'));
  root.append(note('Coverage: Pennsylvania is the one large producing state whose regulator publishes every well\'s monthly production as a free download. Texas publishes a database too large to process here, North Dakota sells well data by subscription, and New Mexico requires an interactive session, so Permian, Bakken and Haynesville well curves are not shown. FracFocus is not used. Curves are observed averages, not forecasts; fewer wells reach later months, so the tail of each curve rests on fewer wells (a point needs at least 10). Wells with gaps (shut in for a month) count as missing for that month rather than zero. Month 1 is usually a partial month (the well starts mid-month), which is why curves rise into month 2.'));
}

// ---------------------------------------------------------------- refining
function refining(root, ctx) {
  const { o, params, setParam } = ctx;
  const R = o.refining || {}, sites = o.refineries?.sites || [];
  const op = sites.filter((s) => s.oper > 0);
  const capTot = sites.reduce((a, s) => a + (s.oper || 0), 0), idle = sites.reduce((a, s) => a + (s.idle || 0), 0);
  root.append(panels(4,
    readingCell({ label: 'Operating distillation capacity', value: `${(capTot / 1e6).toFixed(2)}M b/cd`, when: o.refineries?.asof }),
    readingCell({ label: 'Refineries with operating capacity', value: String(op.length), deltaText: idle ? `${n0(idle)} b/cd idle` : null, when: o.refineries?.asof }),
    cell('Utilisation, monthly', R.util?.US, (v) => `${v.toFixed(1)}%`, { chg: 'abs', unit: ' pts' }),
    cell('Utilisation, weekly', o.market?.util_w, (v) => `${v.toFixed(1)}%`, { when: 'd', chg: 'abs', unit: ' pts' }),
  ));
  root.append(...section('Where the refineries are', 'Each circle is a refinery, coloured by region (PADD) and sized by how much crude it can distill a day. Most capacity sits on the Gulf Coast.'));
  const mapBox = h('div'); root.append(mapBox); refineryMap(mapBox, o);
  // capacity by state and PADD from the site list
  const byState = {}, byPadd = {};
  for (const s of sites) { byState[s.state] = (byState[s.state] || 0) + (s.oper || 0); byPadd[s.padd] = (byPadd[s.padd] || 0) + (s.oper || 0); }
  const topSt = Object.entries(byState).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => [ABBR[k] || k, v]);
  root.append(...section('Capacity', `Where crude distillation capacity sits, from EIA's Refinery Capacity Report (${o.refineries?.asof}), and how it has changed.`));
  const p1 = panel(`Operating capacity by state, thousand b/cd, ${o.refineries?.asof}`, src('EIA Refinery Capacity Report', 'c', ''));
  const p2 = panel(`Operating capacity by region (PADD), thousand b/cd`, src('EIA Refinery Capacity Report', 'c', ''));
  root.append(panels(2, p1.node, p2.node));
  barChart(p1.body, { cats: topSt.map(([s]) => s), series: [{ name: 'Capacity', color: P[0], values: Object.fromEntries(topSt.map(([s, v]) => [s, v / 1000])) }], yFmt: (v) => v.toFixed(0) });
  const pk = Object.keys(byPadd).sort();
  barChart(p2.body, { cats: pk.map((p) => `PADD ${p}`), series: [{ name: 'Capacity', color: P[2], values: Object.fromEntries(pk.map((p) => [`PADD ${p}`, byPadd[p] / 1000])) }], yFmt: (v) => v.toFixed(0) });

  root.append(...section('History and utilisation', 'Annual capacity on January 1 and monthly utilisation by region, as reported to EIA.'));
  grid(root, ctx, [
    { title: 'Distillation capacity on January 1, thousand b/cd', src: src('EIA', 'r', yr(R.cap?.US)), series: ['1', '2', '3', '4', '5'].map((p, i) => ({ name: padd(p), color: P[i], points: pts(R.cap?.[p]) })), yFmt: (v) => n0(v), freq: 'A' },
    { title: 'US distillation capacity and number of refineries', src: src('EIA', 'r', yr(R.cap?.US)), series: [{ name: 'Capacity, thousand b/cd', color: P[0], points: pts(R.cap?.US) }, { name: 'Operable refineries', color: P[1], points: pts(R.count), right: true }], yFmt: (v) => n0(v), y2Fmt: (v) => n0(v), freq: 'A' },
    { title: 'Refinery utilisation by region, %', src: src('EIA', 'r', mon(R.util?.US)), series: [{ name: 'US', color: 'var(--color-ink-2)', points: pts(R.util?.US) }, ...['1', '2', '3', '4', '5'].map((p, i) => ({ name: padd(p), color: P[i], points: pts(R.util?.[p]) }))], yFmt: (v) => `${v.toFixed(0)}%`, span: true },
    { title: 'Crude moved by pipeline between regions, thousand b/d', src: src('EIA', 'r', mon(o.padd_moves?.[0]?.pts)), series: (o.padd_moves || []).filter((m) => (lastOf(m.pts)?.[1] || 0) > 50 || m.pts.some((p) => p[1] > 200)).map((m, i) => ({ name: `PADD ${m.from} → ${m.to}`, color: P[i % P.length], points: pts(m.pts) })), yFmt: (v) => n0(v), span: true },
  ], '10Y', [['5Y', '5Y'], ['10Y', '10Y'], ['Max', 'Max']]);
  root.append(note('Inter-regional pipeline movements are reported totals between PADDs; they do not say which basin\'s crude goes to which refinery, and none is implied. Utilisation is crude runs divided by operable distillation capacity.'));

  // refinery list with filters
  root.append(...section('Every US refinery', `From EIA's Refinery Capacity Report (${o.refineries?.asof}). Capacity in barrels per calendar day (b/cd) for crude distillation; downstream units in barrels per stream day. Filter by state, region or company.`));
  let fs = params.get('rs') || '', fp = params.get('rp') || '', fq = params.get('rq') || '';
  const states = [...new Set(sites.map((s) => s.state))].sort();
  const out = h('div');
  const q = h('input', { type: 'search', class: 'og-search', placeholder: 'Company or site', 'aria-label': 'Company or site', value: fq, oninput: (e) => { fq = e.target.value; setParam('rq', fq || null); draw(); } });
  root.append(controls(control('State', select([['', 'All'], ...states.map((s) => [s, s])], fs, (v) => { fs = v; setParam('rs', v || null); draw(); }, 'State')),
    control('Region', select([['', 'All'], ...['1', '2', '3', '4', '5'].map((p) => [p, padd(p)])], fp, (v) => { fp = v; setParam('rp', v || null); draw(); }, 'Region')), control('Search', q)), out);
  const UNITS = ['Catalytic cracking', 'Hydrocracking', 'Coking', 'Catalytic reforming', 'Alkylation'];
  let all = false;
  const draw = () => {
    const rows0 = sites.filter((s) => (!fs || s.state === fs) && (!fp || s.padd === fp) && (!fq || `${s.co} ${s.corp} ${s.site}`.toLowerCase().includes(fq.toLowerCase()))).sort((a, b) => (b.oper + b.idle) - (a.oper + a.idle));
    const rows = all ? rows0 : rows0.slice(0, 20);
    const more = rows0.length > 20 ? h('button', { type: 'button', class: 'btn-more', onclick: () => { all = !all; draw(); } }, all ? 'Show the 20 largest' : `Show all ${rows0.length}`) : null;
    out.replaceChildren(h('p', { class: 'note' }, `${rows0.length} refineries${rows0.some((s) => !s.oper) ? ` (${rows0.filter((s) => !s.oper).length} idle)` : ''}, ${n0(rows0.reduce((a, s) => a + s.oper, 0))} b/cd operating${rows0.length > rows.length ? `; the ${rows.length} largest shown` : ''}.`), table([
      { label: 'Company', get: (s) => s.co }, { label: 'Site', get: (s) => `${s.site}, ${s.state}` }, { label: 'PADD', get: (s) => s.padd },
      { label: 'Distillation, b/cd', num: true, get: (s) => n0(s.oper) }, { label: 'Idle', num: true, get: (s) => (s.idle ? n0(s.idle) : '') },
      ...UNITS.map((u) => ({ label: u.replace('Catalytic ', 'Cat. '), num: true, get: (s) => (s.down?.[u] ? n0(s.down[u]) : '') })),
      { label: 'Status', get: (s) => s.status },
    ], rows), more);
  };
  draw();
}


// ---------------------------------------------------------------- Sankey diagrams for the LNG and trade tab
const REGION = {
  Europe: ['Netherlands', 'United Kingdom', 'Spain', 'Italy', 'France', 'Germany', 'Poland', 'Belgium', 'Turkiye', 'Turkey', 'Greece', 'Portugal', 'Lithuania', 'Croatia', 'Malta', 'Finland', 'Norway', 'Sweden', 'Denmark', 'Ireland', 'Romania', 'Bulgaria', 'Latvia', 'Estonia', 'Albania', 'Gibraltar', 'Russia', 'Belarus', 'Georgia', 'Ukraine', 'Switzerland', 'Azerbaijan', 'Kazakhstan'],
  Asia: ['Korea', 'South Korea', 'Japan', 'India', 'Taiwan', 'Thailand', 'Singapore', 'China', 'Bangladesh', 'Pakistan', 'Philippines', 'Indonesia', 'Malaysia', 'Vietnam', 'Hong Kong', 'Australia', 'Sri Lanka', 'British Indian Ocean Territory', 'New Zealand', 'Marshall Islands', 'Brunei'],
  'Middle East and Africa': ['Egypt', 'Nigeria', 'Kuwait', 'Jordan', 'Israel', 'United Arab Emirates', 'Saudi Arabia', 'Iraq', 'Libya', 'Ghana', 'Angola', 'Morocco', 'Algeria', 'South Africa', 'Senegal', 'Cameroon', 'Ivory Coast', 'Cote d\'Ivoire', 'Bahrain', 'Mauritania', 'Liberia', 'Togo', 'Chad', 'Congo (Brazzaville)', 'Congo (Kinshasa)', "Cote D'Ivoire (Ivory Coast)", 'Equatorial Guinea', 'Gabon', 'Iran', 'Niger', 'Oman', 'Qatar', 'Republic Of South Sudan', 'South Sudan', 'Sudan', 'Tunisia', 'Yemen'],
  Americas: ['Canada', 'Mexico', 'Brazil', 'Chile', 'Argentina', 'Colombia', 'Panama', 'Dominican Republic', 'Jamaica', 'Puerto Rico', 'Peru', 'Ecuador', 'Guyana', 'Venezuela', 'Trinidad and Tobago', 'Trinidad And Tobago', 'El Salvador', 'Guatemala', 'Bahamas', 'Barbados', 'Uruguay', 'Haiti', 'Honduras', 'Nicaragua', 'Bahama Islands', 'Bahamas, The', 'Curacao', 'Martinique', 'Saint Lucia', 'Virgin Islands', 'Belize', 'Bolivia', 'Trinidad & Tobago'],
};
const regionOf = (c) => Object.keys(REGION).find((r) => REGION[r].includes(c)) || null;
const REG_COL = { Europe: 'var(--series-1)', Asia: 'var(--ind-trade)', 'Middle East and Africa': 'var(--ind-mfg)', Americas: 'var(--ind-health)', 'Other countries': 'var(--series-ref)' };
const avg12 = (arr) => { const l = lastOf(arr); if (!l) return 0; const t1 = T(iso(l[0])), t0 = t1 - 365 * 864e5; const xs = arr.filter(([d]) => T(iso(d)) > t0); return xs.reduce((a, p) => a + (p[1] || 0), 0) / 12; };
// US -> region -> country, from a {country: monthly series} map; "Other" is EIA's remainder and stays unassigned
function exportFlows(by, top = 12, val = avg12) {
  const rows = Object.entries(by || {}).map(([c, a]) => ({ c, v: val(a) })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v);
  const named = rows.filter((r) => r.c !== 'Other' && regionOf(r.c));
  const keep = named.slice(0, top), rest = rows.filter((r) => !keep.includes(r));
  const nodes = [{ id: 'us', label: 'United States', col: 0, color: 'var(--color-accent)' }], links = [];
  const regs = {};
  for (const r of keep) { const g = regionOf(r.c); regs[g] = (regs[g] || 0) + r.v; nodes.push({ id: `c:${r.c}`, label: r.c, col: 2, color: REG_COL[g] }); links.push({ from: `r:${g}`, to: `c:${r.c}`, v: r.v }); }
  const restV = rest.reduce((a, r) => a + r.v, 0);
  if (restV > 0) { regs['Other countries'] = (regs['Other countries'] || 0) + restV; nodes.push({ id: 'c:rest', label: 'All others', col: 2, color: REG_COL['Other countries'] }); links.push({ from: 'r:Other countries', to: 'c:rest', v: restV }); }
  const order = ['Europe', 'Asia', 'Middle East and Africa', 'Americas', 'Other countries'].filter((g) => regs[g]);
  for (const g of order) { nodes.push({ id: `r:${g}`, label: g, col: 1, color: REG_COL[g] }); links.push({ from: 'us', to: `r:${g}`, v: regs[g] }); }
  // countries grouped under their region, largest first
  const cn = nodes.filter((n) => n.col === 2).sort((a, b) => order.indexOf(links.find((l) => l.to === a.id).from.slice(2)) - order.indexOf(links.find((l) => l.to === b.id).from.slice(2)) || links.find((l) => l.to === b.id).v - links.find((l) => l.to === a.id).v);
  return { nodes: [...nodes.filter((n) => n.col < 2).sort((a, b) => a.col - b.col || order.indexOf(a.label) - order.indexOf(b.label)), ...cn], links };
}
// ---- trade Sankeys over a chosen period: the latest 12 months, a calendar year or a single month
const ym = (d) => String(d).slice(0, 7);
const dim = (k) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ymLabel = (k) => `${MON[+k.slice(5) - 1]} ${k.slice(0, 4)}`;
// the months a period covers, given the months a dataset has
function periodMonths(per, have) {
  if (per === '12m') return have.slice(-12);
  if (per[0] === 'y') return have.filter((k) => k.startsWith(per.slice(1)));
  return have.filter((k) => k === per.slice(1));
}
const spanLabel = (ks) => !ks.length ? 'no data' : ks.length === 1 ? ymLabel(ks[0]) : `${ymLabel(ks[0])} to ${ymLabel(ks[ks.length - 1])}`;
// day-weighted average of a monthly series over the given months; a month with no figure for a partner counts as zero
const avgOver = (ks) => { const set = new Set(ks), days = ks.reduce((a, k) => a + dim(k), 0); return (arr) => days ? (arr || []).reduce((a, [d, v]) => a + (set.has(ym(d)) ? (v || 0) * dim(ym(d)) : 0), 0) / days : 0; };
const monthsOf = (by) => [...new Set(Object.values(by || {}).flatMap((a) => a.map(([d]) => ym(d))))].sort();

async function tradeSankeys(root, o, raw, ctx) {
  const t = o.trade || {};
  const { params, setParam } = ctx;
  let imp = null;
  const head = section('Where the flows go', 'Average daily flows over the period you choose, from EIA\'s monthly data, going back ten years. Bands are proportional to volume; hover one for its size. Countries are grouped into regions by this site; the country figures are EIA\'s.');
  const box = h('div', {});
  root.append(...head);
  const ctl = h('div', { class: 'controls' });
  root.append(ctl, box);
  try { imp = await load('oilgas-imports.json'); } catch (e) { imp = null; }
  // the months each dataset covers come from EIA's national totals, which include months with no exports
  const tot = (a) => (a || []).filter(([, v]) => v != null).map(([d]) => ym(d));
  const lngM = t.lng_total?.length ? tot(t.lng_total) : monthsOf(raw.lng), expM = t.crude_exp?.length ? tot(t.crude_exp) : monthsOf(raw.exp);
  const impM = imp ? Object.keys(imp.months).sort() : [];
  const mvM = [...new Set((o.padd_moves || []).flatMap((m) => m.pts.map(([d]) => ym(d))))].sort();
  const latest = [lngM, expM, impM, mvM].map((a) => a[a.length - 1]).filter(Boolean).sort().pop();
  const y1 = +latest.slice(0, 4), y0 = y1 - 10;
  const all = [...new Set([...lngM, ...expM, ...impM, ...mvM])].filter((k) => +k.slice(0, 4) >= y0 && k <= latest).sort();
  const years = [...new Set(all.map((k) => k.slice(0, 4)))].reverse();
  const ok = (v) => v === '12m' || (v[0] === 'y' && years.includes(v.slice(1))) || (v[0] === 'm' && all.includes(v.slice(1)));
  let per = params.get('tp') || '12m'; if (!ok(per)) per = '12m';
  const kind = () => per[0] === 'y' ? 'y' : per[0] === 'm' ? 'm' : '12m';
  const yrOpts = years.map((y) => { const n = all.filter((k) => k.startsWith(y)).length; return [`y${y}`, n < 12 ? `${y} (${n} months so far)` : y]; });
  const mOpts = all.slice().reverse().map((k) => [`m${k}`, ymLabel(k)]);
  const set = (v) => { per = v; setParam('tp', v === '12m' ? null : v); build(); draw(); };
  function build() {
    const k = kind();
    const first = k === 'y' ? per : k === 'm' ? per : null;
    ctl.replaceChildren(
      control('Period', seg([['12m', 'Latest 12 months'], ['y', 'Calendar year'], ['m', 'Single month']], k, (v) => set(v === '12m' ? '12m' : v === 'y' ? yrOpts[0][0] : mOpts[0][0]), 'Period')),
      ...(k === 'y' ? [control('Year', select(yrOpts, first, set, 'Year'))] : k === 'm' ? [control('Month', select(mOpts, first, set, 'Month'))] : []),
    );
  }
  const mk = (title, srcTxt, cfg) => { const p = panel(title, srcTxt, { chartCls: 'sk' }); box.append(panels(1, p.node)); if (cfg.links.length) sankey(p.body, cfg); else p.body.append(h('p', { class: 'note' }, 'No reported flows in this period.')); return p; };
  function draw() {
    box.replaceChildren();
    const kp = per === '12m' ? '12m' : per;
    const pk = (have) => periodMonths(kp, have);
    const avgWord = (ks) => ks.length === 1 ? '' : 'average, ';
    // LNG exports
    let ks = pk(lngM);
    const lf = exportFlows(raw.lng, 14, avgOver(ks));
    mk(`LNG exports by destination, Bcf a day, ${avgWord(ks)}${spanLabel(ks)}`, `EIA U.S. Natural Gas Exports by country · Reported; ${ks.length > 1 ? 'day-weighted average and ' : ''}regions calculated`, { ...lf, fmt: (v) => v.toFixed(2), label: 'LNG exports from the US by region and country' });
    // crude exports
    ks = pk(expM);
    const cf = exportFlows(raw.exp, 12, avgOver(ks));
    mk(`Crude oil exports by destination, thousand b/d, ${avgWord(ks)}${spanLabel(ks)}`, `EIA U.S. Exports of Crude Oil by destination · Reported; ${ks.length > 1 ? 'day-weighted average and ' : ''}regions calculated`, { ...cf, fmt: n0, label: 'US crude exports by region and country' });
    // crude imports: origin country -> region of entry
    if (imp) {
      ks = pk(impM);
      const days = ks.reduce((a, k) => a + dim(k), 0);
      const agg = new Map(), tot = new Map();
      for (const k of ks) for (const [ci, pd, v] of imp.months[k]) { const c = imp.countries[ci], key = `${c}|${pd}`, w = v * dim(k) / days; agg.set(key, (agg.get(key) || 0) + w); tot.set(c, (tot.get(c) || 0) + w); }
      const top = [...tot].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c]) => c);
      const nodes = [], links = [];
      for (const c of top) nodes.push({ id: `o:${c}`, label: c, col: 0, color: REG_COL[regionOf(c) || 'Other countries'] });
      if ([...tot.keys()].some((c) => !top.includes(c))) nodes.push({ id: 'o:rest', label: 'All others', col: 0, color: REG_COL['Other countries'] });
      for (const k of ['1', '2', '3', '4', '5']) nodes.push({ id: `p:${k}`, label: padd(k), col: 1, color: P[(+k - 1) % P.length] });
      const lk = new Map();
      for (const [key, v] of agg) { const [c, pd] = key.split('|'); const id = `${top.includes(c) ? `o:${c}` : 'o:rest'}>p:${pd}`; lk.set(id, (lk.get(id) || 0) + v); }
      for (const [id, v] of lk) { const [from, to] = id.split('>'); if (v > 0.05) links.push({ from, to, v }); }
      mk(`Crude oil imports by origin and the region where they land, thousand b/d, ${avgWord(ks)}${spanLabel(ks)}`, `EIA company-level imports (EIA-814), by port of entry · Reported; ${ks.length > 1 ? 'day-weighted average and ' : ''}regions calculated`,
        { nodes, links, fmt: n0, label: 'US crude imports by origin and region of entry' });
    }
    // crude moved by pipeline between regions
    ks = pk(mvM);
    const av = avgOver(ks);
    const mv = (o.padd_moves || []).map((m) => ({ ...m, v: av(m.pts) })).filter((m) => m.v > 1);
    const nodes = [], links = [];
    for (const k of ['1', '2', '3', '4', '5']) { nodes.push({ id: `f:${k}`, label: padd(k), col: 0, color: P[(+k - 1) % P.length] }); nodes.push({ id: `t:${k}`, label: padd(k), col: 1, color: P[(+k - 1) % P.length] }); }
    for (const m of mv) links.push({ from: `f:${m.from}`, to: `t:${m.to}`, v: m.v });
    mk(`Crude oil moved by pipeline between regions, thousand b/d, ${avgWord(ks)}${spanLabel(ks)}`, `EIA movements by pipeline between PADDs · Reported; ${ks.length > 1 ? 'day-weighted average ' : ''}calculated`,
      { nodes, links, fmt: n0, label: 'Crude moved by pipeline between regions' });
  }
  build(); draw();
  root.append(note('Sankey bands show reported flows only. EIA does not publish which basin\'s crude or which terminal\'s gas goes to which country, so no basin-to-country or terminal-to-country flows are drawn. LNG destinations are where cargoes were first delivered; a cargo can be resold afterwards. "All others" is the smaller partners plus anything EIA does not assign to a country. Each dataset has its own latest month, so a chart shows the months it actually covers.'));
}

// ---------------------------------------------------------------- LNG and trade
async function trade(root, ctx) {
  const { o } = ctx;
  const t = o.trade || {}, lng = o.lng || {};
  const net = pts(t.crude_imp).map(([d, v]) => { const e = at(pts(t.crude_exp), d); return e && e[0] === d ? [d, v - e[1]] : null; }).filter(Boolean);
  root.append(panels(4,
    cell('LNG exports, Bcf/d', t.lng_total, n2),
    cell('Pipeline gas exports to Mexico, Bcf/d', t.pipe_mx, n2),
    cell('Crude exports, thousand b/d', t.crude_exp, n0),
    cell('Net crude imports, thousand b/d', net.map(([d, v]) => [new Date(d).toISOString().slice(0, 10), v]), n0, { chg: 'abs', dec: 0 }),
  ));
  // ten named partners plus "Other", so each gets its own colour (the palette has eleven)
  const top10 = (by) => {
    const names = Object.keys(by || {}).filter((c) => c !== 'Other');
    const keep = names.slice(0, 10), other = new Map();
    for (const c of [...names.slice(10), 'Other']) for (const [d, v] of (by?.[c] || [])) other.set(d, (other.get(d) || 0) + (v || 0));
    const out = Object.fromEntries(keep.map((c) => [c, by[c]]));
    if (other.size) out.Other = [...other].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    return out;
  };
  const raw = { lng: t.lng_all || t.lng_by, exp: t.exp_all || t.exp_by };
  t.imp_by = top10(t.imp_by); t.exp_by = top10(t.exp_by); t.lng_by = top10(t.lng_by);
  const topImp = Object.keys(t.imp_by), topExp = Object.keys(t.exp_by), topLng = Object.keys(t.lng_by);
  // LNG capacity step series from train in-service dates (operating and under construction)
  const svc = (x) => { const m = String(x || '').match(/(\d)H(\d{4})|(\d{4})-(\d{2})|^(\d{4})$/); if (!m) return null; if (m[1]) return Date.UTC(+m[2], m[1] === '1' ? 3 : 9, 1); if (m[3]) return Date.UTC(+m[3], +m[4] - 1, 1); return Date.UTC(+m[5], 6, 1); };
  const tr = (lng.trains || []).map((x) => ({ ...x, t: svc(x.inservice) })).filter((x) => x.t).sort((a, b) => a.t - b.t);
  let cum = 0; const capOp = [], capUc = [];
  const now = Date.now();
  for (const x of tr) {
    cum += x.bcfd || 0;
    (x.t <= now && /operation/i.test(x.status) ? capOp : capUc).push([x.t, cum]);
  }
  if (capOp.length && capUc.length) capUc.unshift(capOp[capOp.length - 1]);
  const g = grid(root, ctx, [
    { title: 'Crude oil imports and exports, thousand b/d', src: src('EIA', 'r', mon(t.crude_imp)), series: [{ name: 'Imports', color: P[1], points: pts(t.crude_imp) }, { name: 'Exports', color: P[0], points: pts(t.crude_exp) }, { name: 'Net imports (calculated)', color: 'var(--series-ref)', points: net, dash: true }], yFmt: n0 },
    { title: 'LNG and pipeline gas exports, Bcf a day', src: src('EIA', 'r', mon(t.lng_total)), series: [{ name: 'LNG', color: P[0], points: pts(t.lng_total) }, { name: 'Pipeline to Mexico', color: P[3], points: pts(t.pipe_mx) }, { name: 'Pipeline to Canada', color: P[2], points: pts(t.pipe_ca) }], yFmt: (v) => v.toFixed(0) },
    { title: 'Crude imports by origin, thousand b/d', src: src('EIA', 'r', mon(t.crude_imp)), series: topImp.map((c, i) => ({ name: c, color: c === 'Other' ? 'var(--series-ref)' : P[i % P.length], points: pts(t.imp_by[c]), type: 'bar', stack: true })), yFmt: n0, span: true, tall: true },
    { title: 'Crude exports by destination, thousand b/d', src: src('EIA', 'r', mon(t.crude_exp)), series: topExp.map((c, i) => ({ name: c, color: c === 'Other' ? 'var(--series-ref)' : P[i % P.length], points: pts(t.exp_by[c]), type: 'bar', stack: true })), yFmt: n0, span: true, tall: true },
    { title: 'LNG exports by destination, Bcf a day', src: src('EIA', 'r', mon(t.lng_total)), series: topLng.map((c, i) => ({ name: c, color: c === 'Other' ? 'var(--series-ref)' : P[i % P.length], points: pts(t.lng_by[c]), type: 'bar', stack: true })), yFmt: (v) => v.toFixed(0), span: true, tall: true },
    { title: 'US liquefaction capacity by in-service date, Bcf a day (baseload)', src: `EIA liquefaction capacity ${lng.asof} · Reported; dashed = under construction, planned dates`, series: [{ name: 'In operation', color: P[0], points: capOp }, { name: 'Under construction (planned)', color: P[0], points: capUc, dash: true }], yFmt: (v) => v.toFixed(0), zero: true },
    { title: 'Average LNG export price, $ per Mcf', src: src('EIA', 'r', mon(t.lng_price)), series: [{ name: 'Export price', color: P[2], points: pts(t.lng_price) }, { name: 'Henry Hub (monthly avg of daily, calculated)', color: 'var(--series-ref)', points: monthlyAvg(pts(o.market?.hh)) }], yFmt: usd(0) },
  ], '10Y');
  void g;
  await tradeSankeys(root, o, raw, ctx);
  root.append(note('Stacked bars show the top 10 partners over the latest 12 months, with the rest summed as "Other" (calculated). Country totals add up to the US total. EIA\'s monthly LNG figures by destination record where cargoes were delivered; a cargo can be resold afterwards.'));
  // terminals table
  const projects = {};
  for (const x of lng.trains || []) (projects[x.project] ||= []).push(x);
  const site = Object.fromEntries((o.places?.lng || []).map((p) => [p.project, p]));
  root.append(...section('LNG export terminals', `EIA's list of US liquefaction trains (${lng.asof}): nameplate baseload capacity in Bcf a day and million tonnes a year, status and in-service date.`));
  root.append(table([
    { label: 'Project', get: (p) => p.name }, { label: 'Operator', get: (p) => site[p.name]?.op || '' }, { label: 'Location', get: (p) => site[p.name]?.county || p.trains[0].state },
    { label: 'Trains', num: true, get: (p) => p.trains.length }, { label: 'Bcf/d', num: true, get: (p) => n2(p.bcfd) }, { label: 'Mtpa', num: true, get: (p) => n1(p.mtpa) },
    { label: 'Status', get: (p) => [...new Set(p.trains.map((x) => x.status))].join('; ') }, { label: 'In service', get: (p) => `${String(p.trains[0].inservice).slice(0, 7)}${p.trains.length > 1 ? ` to ${String(p.trains[p.trains.length - 1].inservice).slice(0, 7)}` : ''}` },
  ], Object.entries(projects).map(([name, ts]) => ({ name, trains: ts, bcfd: ts.reduce((a, x) => a + (x.bcfd || 0), 0), mtpa: ts.reduce((a, x) => a + (x.mtpa || 0), 0) })).sort((a, b) => b.bcfd - a.bcfd)));
  root.append(...section('Approved and announced expansions', 'Projects approved by federal regulators but not yet under construction, as EIA lists them. Capacity is planned, not built.'));
  root.append(table([
    { label: 'Project', get: (p) => p.project }, { label: 'Developer', get: (p) => p.op || '' }, { label: 'State', get: (p) => p.state || '' },
    { label: 'Bcf/d', num: true, get: (p) => n2(p.bcfd) }, { label: 'Status', get: (p) => p.status },
  ], (lng.approved || []).slice().sort((a, b) => (b.bcfd || 0) - (a.bcfd || 0))));
}
function monthlyAvg(p) {
  const m = new Map();
  for (const [t, v] of p) { const d = new Date(t); const k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); (m.get(k) || m.set(k, []).get(k)).push(v); }
  return [...m].map(([k, xs]) => [k, xs.reduce((a, c) => a + c, 0) / xs.length]);
}

// ---------------------------------------------------------------- markets
function markets(root, ctx) {
  const { o } = ctx;
  const m = o.market || {};
  const spread = pts(m.brent).map(([t, v]) => { const w = at(pts(m.wti), t); return w && w[0] === t ? [t, v - w[1]] : null; }).filter(Boolean);
  const us = steo(o, 'crude_PUS');
  grid(root, ctx, [
    { title: 'WTI and Brent crude, $ a barrel', src: src('EIA spot prices', 'r', day(m.wti)), series: [{ name: 'WTI', color: P[0], points: pts(m.wti) }, { name: 'Brent', color: P[1], points: pts(m.brent) }], yFmt: usd(0) },
    { title: 'Brent minus WTI, $ a barrel', src: src('EIA spot prices', 'c', day(m.brent)), series: [{ name: 'Brent − WTI', color: P[4], points: spread }], yFmt: usd(0), zero: true },
    { title: 'Henry Hub natural gas, $ per MMBtu', src: src('EIA spot prices', 'r', day(m.hh)), series: [{ name: 'Henry Hub', color: P[2], points: pts(m.hh) }], yFmt: usd(0) },
    { title: 'US crude oil production, million b/d', src: `EIA · weekly: EIA estimate, to ${day(m.crude_w)}; monthly: reported, to ${mon(o.prod?.crude?.US)}; dashed: STEO forecast`, series: [
      { name: 'Weekly (estimate)', color: P[1], points: pts(m.crude_w, 1 / 1000) }, { name: 'Monthly (reported)', color: P[0], points: pts(o.prod?.crude?.US, 1 / 1000) },
      { name: 'STEO forecast', color: 'var(--color-muted)', points: pts(us.fc), dash: true }], yFmt: (v) => v.toFixed(0) },
    { title: 'US natural gas production, Bcf a day', src: src('EIA', 'r', mon(o.prod?.gas?.US)), series: [{ name: 'Marketed', color: P[2], points: pts(o.prod?.gas?.US) }, { name: 'Dry', color: P[3], points: pts(m.drygas) }], yFmt: (v) => v.toFixed(0) },
    { title: 'Rigs drilling for oil and gas', src: src('Baker Hughes, via EIA', 'r', mon(m.rigs_all)), series: [{ name: 'Oil', color: P[0], points: pts(m.rigs_oil) }, { name: 'Gas', color: P[2], points: pts(m.rigs_gas) }], yFmt: n0 },
    { title: 'Commercial crude stocks (excl. SPR), million barrels', src: src('EIA weekly', 'r', day(m.crude_stocks)), series: [{ name: 'Commercial', color: P[0], points: pts(m.crude_stocks) }], yFmt: n0 },
    { title: 'Strategic Petroleum Reserve, million barrels', src: src('EIA weekly', 'r', day(m.spr_stocks)), series: [{ name: 'SPR', color: P[8], points: pts(m.spr_stocks) }], yFmt: n0 },
    { title: 'Cushing, Oklahoma crude stocks, million barrels', src: src('EIA weekly', 'r', day(m.cushing)), series: [{ name: 'Cushing', color: P[3], points: pts(m.cushing) }], yFmt: n0, zero: true },
    { title: 'Natural gas in storage, Lower 48, Bcf', src: src('EIA weekly', 'r', day(m.gas_storage)), series: [{ name: 'Working gas', color: P[2], points: pts(m.gas_storage) }], yFmt: n0, zero: true },
    { title: 'Refinery utilisation, weekly, %', src: src('EIA weekly', 'r', day(m.util_w)), series: [{ name: 'Utilisation', color: P[5], points: pts(m.util_w) }], yFmt: (v) => `${v.toFixed(0)}%` },
    { title: 'Gasoline and distillate stocks, million barrels', src: src('EIA weekly', 'r', day(m.gasoline_stocks)), series: [{ name: 'Gasoline', color: P[3], points: pts(m.gasoline_stocks) }, { name: 'Distillate', color: P[6], points: pts(m.distillate_stocks) }], yFmt: n0 },
  ], '5Y');
  root.append(note('Prices are EIA daily spot assessments (WTI at Cushing, Brent, Henry Hub); before 2016 the long ranges show monthly averages of the daily prices (calculated) to keep the page light. Weekly crude production is EIA\'s estimate and is revised when monthly survey data arrive. Stocks are end-of-week levels. Rigs are monthly averages of the Baker Hughes count as republished by EIA.'));
}
