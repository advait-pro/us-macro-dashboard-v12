// US power and utilities: what makes the electricity, who owns it, how it reaches people and what they pay.
// Public data only: EIA (generators, output, owners, utilities, prices, outages), HIFLD (transmission lines),
// Census (county outlines), BLS (consumer prices) and SEC filings (company values).
import { h, el, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load, T, at, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, readingCell, note, table, seg, control, select } from '../ui.js';
import { rangeControl, controls } from './common.js';
import { chartGrid } from './grid.js';
import { sankey } from '../sankey.js';
import { cover } from '../cover.js';
import { miniMap } from './oilgas.js';
import { companies } from './companies.js';

export const SUBS = [['snapshot', 'Snapshot'], ['plants', 'Power plants map'], ['coming', 'Coming online'], ['grid', 'Grid map'], ['owners', 'Who owns it'],
  ['rates', 'Utilities and rates'], ['companies', 'Companies'], ['connect', 'How it connects']];

const F = { gas: ['Gas', 'var(--og-gas)'], coal: ['Coal', 'var(--og-ref)'], nuclear: ['Nuclear', 'var(--og-hgl)'], wind: ['Wind', 'var(--og-lng)'], solar: ['Solar', 'var(--og-prod)'],
  hydro: ['Hydro', 'var(--og-stor)'], storage: ['Storage', 'var(--og-port)'], oil: ['Oil', 'var(--og-crude)'], other: ['Other', 'var(--og-proc)'] };
const FK = Object.keys(F);
const n0 = (v) => (v == null ? 'n/a' : Math.round(v).toLocaleString('en-US'));
const n1 = (v) => (v == null ? 'n/a' : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const gw = (mw, d = 1) => `${(mw / 1000).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })} GW`;
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const sg = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const pts = (a, s = 1) => (a || []).map(([d, v]) => [T(d), v * s]);
const last = (a) => a[a.length - 1];
const STATE = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
// the regional operators that run the wholesale markets
const RTO = { PJM: ['PJM', 'var(--og-gas)'], MISO: ['MISO', 'var(--og-lng)'], ERCO: ['ERCOT (Texas)', 'var(--og-crude)'], SWPP: ['Southwest Power Pool', 'var(--og-prod)'], CISO: ['California ISO', 'var(--og-hgl)'], NYIS: ['New York ISO', 'var(--og-port)'], ISNE: ['New England ISO', 'var(--og-stor)'] };
const box = (names) => legend(names.map(([name, color]) => ({ name, color, box: true })));
// twelve-month sums of a monthly series
const year12 = (a) => a.slice(11).map(([t], i) => [t, a.slice(i, i + 12).reduce((s, p) => s + p[1], 0)]);

const COVERS = {
  snapshot: (o) => ({ title: ['Keeping ', 'the lights on'], scene: 'power', seed: 7, sub: `${n0(o.totals.plants)} power plants can make ${gw(o.totals.mw, 0)} of electricity between them.` }),
  plants: (o) => ({ title: ['Every plant ', 'on one map'], scene: 'windsolar', seed: 12, sub: `What each plant burns or catches, how big it is, and how hard it worked in ${o.gen_year}.` }),
  coming: (o) => ({ title: ['What is ', 'being built'], scene: 'build', seed: 9, sub: `Developers have told the government about ${gw(o.totals.planned_mw, 0)} of new capacity. ${Math.round((o.totals.building_mw / o.totals.planned_mw) * 100)}% of it is being built or tested.` }),
  grid: () => ({ title: ['The lines ', 'in between'], scene: 'power', seed: 21, sub: 'The high-voltage lines, and the operators who balance supply and demand on them every second.' }),
  owners: (o) => ({ title: ['Who owns ', 'the power'], scene: 'skyline', seed: 31, sub: `${n0(o.owner_count)} owners, from federal dams to a single solar field.` }),
  rates: () => ({ title: ['What people ', 'pay'], scene: 'suburb', seed: 14, sub: 'Which utilities serve which county, what they charge, and how often the power goes out.' }),
  companies: () => ({ title: ['The listed ', 'companies'], scene: 'tickerboard', seed: 41, sub: 'What the market says the companies that make, carry and sell power are worth.' }),
  connect: () => ({ title: ['From fuel ', 'to socket'], scene: 'pipeline', seed: 27, sub: 'How fuel, plants, wires, utilities and customers fit together.' }),
};

export async function render(root, params, { setParam, sub }) {
  const head = viewHead('', 'How the US makes, moves and pays for its electricity: every plant, what is coming next, who owns it, which utility serves which county, and what customers are charged.');
  head.querySelector('h1').replaceWith(h('h1', {}, 'Power and utilities'));
  root.append(head);
  let o;
  try { o = await load('power.json'); } catch (e) { root.append(failed('Power data', e)); return; }
  const k = COVERS[sub] ? sub : 'snapshot';
  root.append(cover({ kicker: `Power and utilities · ${SUBS.find(([x]) => x === k)[1]}`, ...COVERS[k](o) }));
  const ctx = { o, params, setParam };
  await { snapshot, plants, coming, grid, owners, rates, companies: (r, c) => companies(r, 'power', c, 'Berkshire Hathaway, which owns PacifiCorp, MidAmerican and NV Energy, is not listed here because most of its value lies elsewhere.'), connect }[k](root, ctx);
}

// ---------------------------------------------------------------- snapshot
const GEN = [['NGETPUS', 'gas'], ['CLETPUS', 'coal'], ['NUETPUS', 'nuclear'], ['WYETPUS', 'wind'], ['SOETPUS', 'solar'], ['HVETPUS', 'hydro']];
function snapshot(root, { o, params, setParam }) {
  const g = o.hist['T07.02A'], s = o.hist['T07.06'], p = o.hist['T09.08'];
  const g12 = Object.fromEntries([...GEN, ['ELETPUS', 'all']].map(([k, f]) => [f, year12(pts(g[k], 0.001))]));
  const all = last(g12.all), sales = year12(pts(s.ESTCPUS, 0.001)), was = at(sales, last(sales)[0] - 365 * 864e5 + 4 * 864e5);
  const res = pts(p.ESRCUUS), rWas = at(res, last(res)[0] - 365 * 864e5 + 4 * 864e5), low = o.totals.mw;
  const clean = ['wind', 'solar'].reduce((a, f) => a + last(g12[f])[1], 0);
  root.append(panels(4,
    readingCell({ label: 'Capacity to generate', value: gw(low, 0), when: `${n0(o.totals.plants)} plants, ${fmt.month(T(o.asof))}` }),
    readingCell({ label: 'Electricity made in 12 months', value: `${n0(all[1])} TWh`, when: `to ${fmt.month(all[0])}` }),
    readingCell({ label: 'Electricity sold in 12 months', value: `${n0(last(sales)[1])} TWh`, delta: 0, deltaText: `${sg((last(sales)[1] / was[1] - 1) * 100)}% on a year`, when: `to ${fmt.month(last(sales)[0])}` }),
    readingCell({ label: 'Average home price', value: `${last(res)[1].toFixed(1)}¢ a kWh`, delta: 0, deltaText: `${sg((last(res)[1] / rWas[1] - 1) * 100)}% on a year`, when: fmt.month(last(res)[0]) })));
  const top = GEN.map(([, f]) => [f, last(g12[f])[1]]).sort((a, b) => b[1] - a[1]);
  root.append(...section('What the numbers say'), h('ul', { class: 'insights' }, [
    `${F[top[0][0]][0]} made ${((top[0][1] / all[1]) * 100).toFixed(0)}% of US electricity in the 12 months to ${fmt.month(all[0])}, and ${F[top[1][0]][0].toLowerCase()} ${((top[1][1] / all[1]) * 100).toFixed(0)}%. Wind and solar together made ${((clean / all[1]) * 100).toFixed(0)}%.`,
    `Capacity is not output. Nuclear plants are ${((o.fuel_mw.nuclear / low) * 100).toFixed(0)}% of capacity but made ${((last(g12.nuclear)[1] / all[1]) * 100).toFixed(0)}% of the power, because they ran at ${o.plf.nuclear.toFixed(0)}% of their limit in ${o.gen_year}. Solar plants ran at ${o.plf.solar.toFixed(0)}%.`,
    `Developers plan ${gw(o.totals.planned_mw, 0)} more, equal to ${((o.totals.planned_mw / low) * 100).toFixed(0)}% of what exists. ${gw(o.totals.building_mw, 0)} of it is under construction or being tested.`,
  ].map((x) => h('li', {}, x))));
  let gs = null;
  const rc = rangeControl(params, setParam, (x0) => gs.draw(x0), 'Max', [['5Y', '5Y'], ['10Y', '10Y'], ['Max', 'Max']]);
  gs = chartGrid([
    { title: 'Electricity made by source, TWh over 12 months', src: 'EIA Monthly Energy Review, Table 7.2a · Calculated sums', hero: true, span: true, freq: 'm', zero: true, yFmt: (v) => n0(v), series: GEN.map(([, f]) => ({ name: F[f][0], color: F[f][1], points: g12[f] })) },
    { title: 'Electricity sold by kind of customer, TWh over 12 months', src: 'EIA Monthly Energy Review, Table 7.6 · Calculated sums', freq: 'm', yFmt: (v) => n0(v),
      series: [['ESRCPUS', 'Homes', 'var(--series-1)'], ['ESCCPUS', 'Businesses, including data centers', 'var(--color-accent)'], ['ESICPUS', 'Industry', 'var(--series-3)']].map(([k, name, color]) => ({ name, color, points: year12(pts(s[k], 0.001)) })) },
    { title: 'Average price, cents a kWh', src: 'EIA Monthly Energy Review, Table 9.8 · Reported', freq: 'm', yFmt: (v) => `${v.toFixed(0)}¢`, tipFmt: (v) => `${v.toFixed(2)}¢`,
      series: [['ESRCUUS', 'Homes', 'var(--series-1)'], ['ESCMUUS', 'Businesses', 'var(--color-accent)'], ['ESICUUS', 'Industry', 'var(--series-3)']].map(([k, name, color]) => ({ name, color, points: pts(p[k]) })) },
  ], rc.x0);
  root.append(controls(rc.node), gs.node);
  const a = panel('Capacity by source, GW', `EIA-860M, ${fmt.month(T(o.asof))} · Reported`), b = panel('How hard plants ran, % of their limit', `EIA-923 and EIA-860M, ${o.gen_year} · Calculated`);
  root.append(panels(2, a.node, b.node));
  const c1 = FK.slice().sort((x, y) => o.fuel_mw[y] - o.fuel_mw[x]), c2 = FK.filter((f) => o.plf[f] != null).sort((x, y) => o.plf[y] - o.plf[x]);
  barChart(a.body, { cats: c1, catFmt: (f) => F[f][0], series: [{ name: 'Capacity', color: 'var(--series-1)', values: Object.fromEntries(c1.map((f) => [f, o.fuel_mw[f] / 1000])) }], yFmt: (v) => v.toFixed(0), allLabels: true, label: 'Capacity by source' });
  barChart(b.body, { cats: c2, catFmt: (f) => F[f][0], series: [{ name: 'Plant load factor', color: 'var(--color-accent)', values: Object.fromEntries(c2.map((f) => [f, o.plf[f]])) }], yFmt: (v) => `${v.toFixed(0)}%`, allLabels: true, label: 'Plant load factor by source' });
  root.append(note(`Plant load factor (PLF), also called the capacity factor, is what a plant made in the year divided by what it could have made running flat out all year at its summer capacity, the way EIA works it out. It is calculated for plants whose units all ran for the whole of ${o.gen_year}, grouped by each plant's main source. A low figure is not a fault: oil and many gas plants are kept for the hours of highest demand, and wind and solar depend on the weather. Storage is left out because it gives back power made elsewhere. Capacity counts units of 1 MW or more, so most rooftop solar is not included.`));
}

// ---------------------------------------------------------------- maps
async function base(p) { try { const [g, m] = await Promise.all([load('oilgas-map.json'), load('power-map.json')]); return { g, m }; } catch (e) { p.append(failed('Map', e)); return null; } }
const stateBox = (g, svg, st) => { const i = g.states.findIndex((s) => s.st === st); return i < 0 ? null : svg.querySelectorAll('.og-states path')[i].getBBox(); };
const kv = (rows) => h('table', { class: 'og-kv' }, rows.filter((r) => r && r[1] != null && r[1] !== '').map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v))));
function chips(keys, off, draw) {
  return h('div', { class: 'og-chips' }, keys.map((k) => { const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!off.has(k)), style: `--c:${F[k][1]}` }, h('i', { class: 'sw', style: `background:${F[k][1]}` }), F[k][0]);
    b.addEventListener('click', () => { if (off.has(k)) off.delete(k); else off.add(k); b.setAttribute('aria-pressed', String(!off.has(k))); draw(); }); return b; }));
}
// a map of sites with source buttons, a state picker, a name search and a details box. rows: [name, state, county, operator, x, y, source, mw, ...]
async function siteMap(root, { params, setParam }, { rows, g, fuels, title, lines, info, tip, hollow, empty }) {
  const off = new Set(), svgs = {}, dots = [];
  const mapBox = h('div', {}), detail = h('div', { class: 'og-detail' }, h('p', { class: 'note' }, empty)), count = h('span', { class: 'og-count' });
  let q = '', st = params.get('st') || '', minMw = 0;
  const paint = () => {
    let n = 0, mw = 0;
    rows.forEach((r, i) => { const show = !off.has(FK[r[6]]) && (!st || r[1] === st) && r[7] >= minMw && (!q || `${r[0]} ${r[3]}`.toLowerCase().includes(q)); dots[i].style.display = show ? '' : 'none'; if (show) { n++; mw += r[7]; } });
    count.textContent = `${n0(n)} shown, ${gw(mw)}`;
  };
  const search = h('input', { type: 'search', class: 'og-search', placeholder: 'Plant or operator', 'aria-label': 'Find a plant or operator' });
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); paint(); });
  let api = null;
  const sts = [...new Set(rows.map((r) => r[1]))].filter((s) => STATE[s]).sort((a, b) => STATE[a].localeCompare(STATE[b]));
  const pick = (v) => { st = v; setParam('st', v || null); api.zoomTo(v ? stateBox(g, api.svg, v) : null); paint(); };
  root.append(...section(title), controls(control('State', select([['', 'All states'], ...sts.map((s) => [s, STATE[s]])], st, pick, 'State')),
    control('Size', select([[0, 'All sizes'], [100, '100 MW and over'], [500, '500 MW and over'], [1000, '1,000 MW and over']], 0, (v) => { minMw = +v; paint(); }, 'Size')), control('Find', search), count),
  chips(fuels, off, paint), h('div', { class: 'og-wrap' }, h('div', { class: 'og-main' }, mapBox), detail));
  mapBox.className = 'og-mini';
  api = miniMap(mapBox, g, (svg, { show, hide }) => {
    if (lines) { const l = el('g', { class: 'pw-back' }, svg); for (const d of lines) el('path', { d }, l); }
    const gr = el('g', { class: 'pw-dots' }, svg);
    rows.forEach((r, i) => { const c = el('circle', { cx: r[4], cy: r[5], r: 1 + Math.sqrt(r[7]) * 0.13, class: hollow && !hollow(r) ? 'hollow' : '', style: `--c:${F[FK[r[6]]][1]}` }, gr); c.dataset.i = i; dots.push(c); });
    const of = (e) => { const c = e.target.closest('.pw-dots circle'); return c && rows[+c.dataset.i]; };
    svg.addEventListener('mousemove', (e) => { const r = of(e); if (r) show(e, tip(r)); else hide(); });
    svg.addEventListener('mouseleave', hide);
    svg.addEventListener('click', (e) => { const r = of(e); if (!r) return; svgs.on?.classList.remove('picked'); svgs.on = e.target.closest('circle'); svgs.on.classList.add('picked'); detail.replaceChildren(h('h3', {}, r[0]), kv(info(r)));
      if (window.innerWidth < 960) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  });
  paint();
  if (st) requestAnimationFrame(() => api.zoomTo(stateBox(g, api.svg, st)));
}
const place = (r) => [r[2] && `${r[2]} County`, STATE[r[1]] || r[1]].filter(Boolean).join(', ').replace(/(Parish|city|Borough) County/, '$1');

async function plants(root, ctx) {
  const { o } = ctx, b = await base(root);
  if (!b) return;
  const { g, m } = b;
  await siteMap(root, ctx, { rows: m.plants, g, fuels: FK, title: 'Power plants of 5 MW and over', empty: 'Point at a plant for its name. Click or tap it for its details. Drag to move the map; scroll, pinch or use the buttons to zoom.',
    tip: (r) => [r[0], `${F[FK[r[6]]][0]}, ${n0(r[7])} MW`, r[9] == null ? '' : `Ran at ${r[9]}% of its limit in ${o.gen_year}`].filter(Boolean),
    info: (r) => [['Main source', F[FK[r[6]]][0]], ['Capacity', `${n1(r[7])} MW`], ['Operator', r[3]], ['Place', place(r)], ['First unit started', r[10]], [`Output in ${o.gen_year}`, r[8] == null ? 'not reported' : `${n0(r[8])} GWh`], [`Plant load factor, ${o.gen_year}`, r[9] == null ? 'not calculated' : `${r[9]}%`]] });
  root.append(note(`EIA-860M, ${fmt.month(T(o.asof))}; output from EIA-923, ${o.gen_year}. The size of a circle follows the plant's capacity and its colour its main source. ${n0(m.small.n)} plants under 5 MW, ${gw(m.small.mw)} together, are counted in the totals but not drawn. The load factor is calculated, and only for plants whose units all ran for the whole year. Puerto Rico's plants are in the totals but not on the map.`));
  const S = Object.entries(o.states).filter(([s]) => STATE[s]).map(([s, v]) => ({ s, ...v, tot: sum(v.mw), main: Object.entries(v.mw).sort((x, y) => y[1] - x[1])[0] })).sort((x, y) => y.tot - x.tot);
  const p = panel('Capacity by state, GW', `EIA-860M, ${fmt.month(T(o.asof))} · Reported`, { chartCls: 'tall' });
  p.head.after(box(FK.map((f) => F[f])));
  root.append(...section('Which states have the most'), panels(1, p.node));
  const cs = S.slice(0, 20).map((x) => x.s);
  barChart(p.body, { cats: cs, stacked: true, series: FK.map((f) => ({ name: F[f][0], color: F[f][1], values: Object.fromEntries(S.slice(0, 20).map((x) => [x.s, (x.mw[f] || 0) / 1000])) })), yFmt: (v) => v.toFixed(0), label: 'Capacity by state' });
  root.append(table([{ label: 'State', get: (x) => STATE[x.s] }, { label: 'Plants', num: true, get: (x) => n0(x.n) }, { label: 'Capacity, GW', num: true, get: (x) => n1(x.tot / 1000) }, { label: 'Largest source', get: (x) => `${F[x.main[0]][0]}, ${((x.main[1] / x.tot) * 100).toFixed(0)}%` },
    { label: `Output ${o.gen_year}, TWh`, num: true, get: (x) => n1(x.gwh / 1000) }, { label: 'Load factor, %', num: true, get: (x) => n1(x.plf) }], S));
}

async function coming(root, ctx) {
  const { o } = ctx, yrs = Object.keys(o.planned).filter((y) => sum(o.planned[y]) >= 100), now = +o.asof.slice(0, 4);
  const b = await base(root);
  const f = Object.fromEntries(FK.map((k) => [k, yrs.reduce((a, y) => a + o.planned[y][k], 0)])), by = FK.slice().sort((x, y) => f[y] - f[x]), tot = sum(f);
  root.append(panels(4, readingCell({ label: 'Planned', value: gw(o.totals.planned_mw, 0), when: fmt.month(T(o.asof)) }), readingCell({ label: 'Under construction or in testing', value: gw(o.totals.building_mw, 0), when: `${((o.totals.building_mw / o.totals.planned_mw) * 100).toFixed(0)}% of the plans` }),
    readingCell({ label: `Largest source in the plans`, value: F[by[0]][0], when: `${((f[by[0]] / tot) * 100).toFixed(0)}% of planned capacity` }), readingCell({ label: `Set to close, ${now} to ${now + 4}`, value: gw([0, 1, 2, 3, 4].reduce((a, i) => a + sum(o.retiring[now + i]), 0), 0), when: 'announced retirements' })));
  const p = panel('Planned to start, by year, GW', 'EIA-860M · Reported by developers', { chartCls: 'tall' }), q = panel('Added and closed each year, GW', 'EIA-860M · Reported', { chartCls: 'tall' });
  p.head.after(box(FK.map((k) => F[k])));
  q.head.after(box([['Added', 'var(--series-1)'], ['Closed', 'var(--color-accent)']]));
  root.append(...section('What is planned, and what has been built'), panels(2, p.node, q.node));
  barChart(p.body, { cats: yrs, stacked: true, series: FK.map((k) => ({ name: F[k][0], color: F[k][1], values: Object.fromEntries(yrs.map((y) => [y, o.planned[y][k] / 1000])) })), yFmt: (v) => v.toFixed(0), label: 'Planned capacity by year' });
  const past = Object.keys(o.added).filter((y) => +y >= 2010);
  barChart(q.body, { cats: past, series: [{ name: 'Added', color: 'var(--series-1)', values: Object.fromEntries(past.map((y) => [y, sum(o.added[y]) / 1000])) }, { name: 'Closed', color: 'var(--color-accent)', values: Object.fromEntries(past.map((y) => [y, sum(o.retired[y]) / 1000])) }], yFmt: (v) => v.toFixed(0), label: 'Added and closed by year' });
  root.append(note(`A plan is not a plant. Developers report these to EIA and many are delayed, shrunk or dropped, above all the ones where building has not begun. ${now} covers what was added up to ${fmt.month(T(o.asof))} in the right-hand chart and what is still due in the left-hand one. The capacity added counts units that are still open today.`));
  if (!b) return;
  await siteMap(root, ctx, { rows: b.m.planned, g: b.g, fuels: FK, title: 'Where they are planned', hollow: (r) => r[9], empty: 'A filled circle is under construction or in testing. A hollow one is planned but not started. Click or tap one for its details.',
    tip: (r) => [r[0], `${F[FK[r[6]]][0]}, ${n0(r[7])} MW`, `${r[9] ? 'Being built' : 'Planned'}, due ${r[8].length > 4 ? fmt.month(T(r[8])) : r[8]}`],
    info: (r) => [['Source', F[FK[r[6]]][0]], ['Capacity', `${n1(r[7])} MW`], ['Developer', r[3]], ['Place', place(r)], ['Due', r[8].length > 4 ? fmt.month(T(r[8])) : r[8]], ['Stage', r[9] ? 'under construction or in testing' : 'planned, not started']] });
  root.append(...section('The 25 largest plans'), table([{ label: 'Plant', get: (r) => r[0] }, { label: 'State', get: (r) => STATE[r[1]] || r[1] }, { label: 'Developer', get: (r) => r[3] }, { label: 'Source', get: (r) => F[FK[r[6]]][0] }, { label: 'MW', num: true, get: (r) => n0(r[7]) },
    { label: 'Due', get: (r) => (r[8].length > 4 ? fmt.month(T(r[8])) : r[8]) }, { label: 'Stage', get: (r) => (r[9] ? 'Being built' : 'Not started') }], b.m.planned.slice(0, 25)), note('A plant built in stages appears once for each stage.'));
}

// ---------------------------------------------------------------- grid
const VOLT = [['230', '230 kV', 0.7, 'var(--og-stor)'], ['345', '345 kV', 0.9, 'var(--og-gas)'], ['500', '500 kV', 1.3, 'var(--og-prod)'], ['765', '735 kV and over', 1.9, 'var(--og-crude)']];
const klass = (kv) => VOLT[kv < 345 ? 0 : kv < 500 ? 1 : kv < 735 ? 2 : 3][0];
const KINDS = { o: 'overhead', u: 'underground', d: 'overhead, direct current' };
// every line can be pointed at, clicked, and picked out by voltage or owner
function lineMap(root, { g, m, L }) {
  // a line: kv, owner, ends a and b, miles, kind, parts (lists of points in map units), d (the drawn path)
  const lines = L.lines.map(([kv, own, a, b, miles, kind, path]) => {
    const parts = path.split(';').map((s) => { let x = 0, y = 0; return s.split(' ').map((p) => { const [dx, dy] = p.split(',').map(Number); x += dx; y += dy; return [x / 10, y / 10]; }); });
    return { kv, k: klass(kv), own, a, b, miles, kind, parts, d: parts.map((p) => `M${p.map((c) => c.join(',')).join('L')}`).join('') };
  });
  const owner = (l) => L.owners[l.own] || null, S = sum(L.miles);
  const name = (l) => (l.a && l.b ? (l.a === l.b ? `Line at ${l.a}` : `${l.a} to ${l.b}`) : l.a || l.b ? `Line at ${l.a || l.b}` : `${l.kv} kV line`);
  const long = (l) => (l.miles < 1 ? 'under a mile' : `${n0(l.miles)} mile${Math.round(l.miles) === 1 ? '' : 's'}`);
  root.append(panels(4, ...VOLT.map(([k, n]) => readingCell({ label: `Lines at ${n}`, value: `${n0(L.miles[k])} miles`, when: 'calculated from the map' }))));
  const off = new Set(), big = m.plants.filter((r) => r[7] >= 1000);
  let own = -1, on = null, api, drawn = {}, ownPath = {}, dots;
  const count = h('span', { class: 'og-count' }), hint = () => h('p', { class: 'note' }, 'Point at a line to see what it is. Click or tap it for its owner, voltage, ends and length. Drag to move the map; scroll, pinch or use the buttons to zoom.');
  const detail = h('div', { class: 'og-detail', 'aria-live': 'polite' }, hint()), mapBox = h('div', { class: 'og-mini' });
  const byOwner = L.owners.map((n, i) => ({ n, i, miles: 0, top: 0, c: 0, by: {} }));
  for (const l of lines) if (l.own >= 0) { const w = byOwner[l.own]; w.miles += l.miles; w.c++; w.top = Math.max(w.top, l.kv); w.by[l.k] = (w.by[l.k] || 0) + l.miles; }
  const shown = (l) => !off.has(l.k) && (own < 0 || l.own === own);
  const paint = () => {
    for (const [k] of VOLT) {
      drawn[k].style.display = off.has(k) ? 'none' : '';
      drawn[k].style.opacity = own < 0 ? '' : '.16';
      ownPath[k].setAttribute('d', own < 0 || off.has(k) ? '' : lines.filter((l) => l.own === own && l.k === k).map((l) => l.d).join(''));
    }
    const v = lines.filter(shown);
    count.textContent = `${n0(v.length)} lines, ${n0(v.reduce((a, l) => a + l.miles, 0))} miles`;
    if (on && !shown(on)) mark(null);
  };
  let sel, hot;
  const mark = (l) => { on = l; sel.setAttribute('d', l ? l.d : ''); if (!l) detail.replaceChildren(hint()); };
  const boxOf = (ls) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const l of ls) for (const p of l.parts) for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { x: x0, y: y0, width: Math.max(x1 - x0, 60), height: Math.max(y1 - y0, 40) }; };
  const pickOwner = (i, move = true) => { own = i; ownSel.value = String(i); paint(); if (move) api.zoomTo(i < 0 ? null : boxOf(lines.filter((l) => l.own === i))); };
  const tell = (l) => {
    mark(l);
    const w = byOwner[l.own];
    detail.replaceChildren(h('h3', {}, name(l)), kv([['Voltage', `${l.kv.toLocaleString('en-US')} kV`], ['Owner', owner(l) || 'not given'], ['One end', l.a || 'not named'], ['Other end', l.b || 'not named'], ['Length', long(l)], ['Type', KINDS[l.kind] || 'not given']]),
      w ? h('div', {}, h('h4', {}, w.n), h('p', {}, `${n0(w.c)} line${w.c === 1 ? '' : 's'} and ${n0(w.miles)} miles on this map, up to ${n0(w.top)} kV.`), h('button', { type: 'button', class: 'btn', onclick: () => pickOwner(own === l.own ? -1 : l.own) }, own === l.own ? 'Show every owner' : 'Show only this owner')) : '');
    if (window.innerWidth < 960) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };
  const ownSel = select([['-1', 'All owners'], ...byOwner.filter((w) => w.c).sort((a, b) => a.n.localeCompare(b.n)).map((w) => [String(w.i), w.n])], '-1', (v) => pickOwner(+v), 'Owner');
  const states = g.states.map((s) => s.st).filter((s) => STATE[s]).sort((a, b) => STATE[a].localeCompare(STATE[b]));
  const plantBtn = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', style: '--c:var(--color-ink)', onclick: () => { const v = plantBtn.getAttribute('aria-pressed') !== 'true'; plantBtn.setAttribute('aria-pressed', String(v)); dots.style.display = v ? '' : 'none'; } }, 'Plants of 1,000 MW and over');
  const volts = VOLT.map(([k, n, , c]) => { const x = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', style: `--c:${c}`, onclick: () => { if (off.has(k)) off.delete(k); else off.add(k); x.setAttribute('aria-pressed', String(!off.has(k))); paint(); } }, h('i', { class: 'sw', style: `background:${c}` }), n); return x; });
  root.append(...section('The lines', 'Every line at 230 kV and over in the public map. Pick a voltage, an owner or a state, or choose a line.'),
    controls(control('Owner', ownSel), control('State', select([['', 'All states'], ...states.map((s) => [s, STATE[s]])], '', (v) => api.zoomTo(v ? stateBox(g, api.svg, v) : null), 'State')), count),
    h('div', { class: 'og-chips' }, volts, plantBtn), h('div', { class: 'og-wrap' }, h('div', { class: 'og-main' }, mapBox), detail));
  // where the lines are, in squares of 8 map units, so the nearest one is found quickly
  const C = 8, grid = new Map(), put = (k, v) => { const a = grid.get(k); if (a) a.push(v); else grid.set(k, [v]); };
  lines.forEach((l, i) => l.parts.forEach((p, j) => { for (let s = 1; s < p.length; s++) { const [x0, y0] = p[s - 1], [x1, y1] = p[s];
    for (let gx = Math.floor(Math.min(x0, x1) / C); gx <= Math.floor(Math.max(x0, x1) / C); gx++) for (let gy = Math.floor(Math.min(y0, y1) / C); gy <= Math.floor(Math.max(y0, y1) / C); gy++) put(`${gx},${gy}`, [i, j, s]); } }));
  const nearest = (e, reach) => { // the closest visible line within `reach` screen pixels; the higher voltage wins a near tie
    const M = api.svg.getScreenCTM(), x = (e.clientX - M.e) / M.a, y = (e.clientY - M.f) / M.d, r = Math.min(reach / M.a, C);
    let best = null, bd = Infinity;
    for (let gx = Math.floor((x - r) / C); gx <= Math.floor((x + r) / C); gx++) for (let gy = Math.floor((y - r) / C); gy <= Math.floor((y + r) / C); gy++) for (const [i, j, s] of grid.get(`${gx},${gy}`) || []) {
      const l = lines[i];
      if (!shown(l)) continue;
      const [x0, y0] = l.parts[j][s - 1], [x1, y1] = l.parts[j][s], vx = x1 - x0, vy = y1 - y0, t = Math.max(0, Math.min(1, ((x - x0) * vx + (y - y0) * vy) / (vx * vx + vy * vy || 1)));
      const d = Math.hypot(x - x0 - t * vx, y - y0 - t * vy);
      if (d <= r && d < bd - (best && l.kv < best.kv ? 1 / M.a : 0)) { bd = d; best = l; }
    }
    return best;
  };
  api = miniMap(mapBox, g, (svg, { show, hide }) => {
    svg.classList.add('pw-pick');
    for (const [k, , w, c] of VOLT) drawn[k] = el('path', { d: lines.filter((l) => l.k === k).map((l) => l.d).join(''), class: 'pw-line', style: `stroke:${c};stroke-width:${w}` }, svg);
    for (const [k, , w, c] of VOLT) ownPath[k] = el('path', { class: 'pw-line', style: `stroke:${c};stroke-width:${w + 0.9}` }, svg);
    hot = el('path', { class: 'pw-line', style: 'stroke:var(--color-ink);stroke-width:2.4;opacity:.65' }, svg);
    sel = el('path', { class: 'pw-line', style: 'stroke:var(--color-ink);stroke-width:3.4' }, svg);
    dots = el('g', { class: 'pw-dots', style: 'display:none' }, svg);
    big.forEach((r, i) => { const c = el('circle', { cx: r[4], cy: r[5], r: 1 + Math.sqrt(r[7]) * 0.07, style: `--c:${F[FK[r[6]]][1]}` }, dots); c.dataset.i = i; });
    const plant = (e) => { const c = e.target.closest('.pw-dots circle'); return c && big[+c.dataset.i]; };
    const clear = () => { hot.setAttribute('d', ''); hide(); svg.style.cursor = ''; };
    svg.addEventListener('mousemove', (e) => {
      if (e.buttons) return;
      const r = plant(e), l = !r && nearest(e, 7);
      if (r) { hot.setAttribute('d', ''); show(e, [r[0], `${F[FK[r[6]]][0]} plant, ${n0(r[7])} MW`, r[3]]); } else if (l) { hot.setAttribute('d', l.d); svg.style.cursor = 'pointer'; show(e, [name(l), `${l.kv.toLocaleString('en-US')} kV, ${long(l)}`, owner(l) || 'Owner not given']); } else clear();
    });
    svg.addEventListener('mouseleave', clear);
    let from = null;
    svg.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; });
    svg.addEventListener('click', (e) => {
      if (from && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 5) return; // the map was being moved
      const r = plant(e);
      if (r) { mark(null); detail.replaceChildren(h('h3', {}, r[0]), kv([['Main source', F[FK[r[6]]][0]], ['Capacity', `${n1(r[7])} MW`], ['Operator', r[3]], ['Place', place(r)], ['First unit started', r[10]]])); return; }
      const l = nearest(e, e.pointerType === 'touch' ? 16 : 8);
      if (l) tell(l);
    });
  });
  paint();
  const none = lines.reduce((a, l) => a + (l.own < 0 ? l.miles : 0), 0);
  root.append(note(`HIFLD transmission lines, last updated by its publisher in 2023. ${n0(S)} miles of line in all. The higher the voltage, the less power is lost on the way, so the highest-voltage lines carry power the furthest. Three grids run side by side, east, west and Texas, and only small links join them. Lines built since 2023 are missing, and lines marked as inactive or not yet built are left out. Owners and ends are as the publisher recorded them: ${((none / S) * 100).toFixed(0)}% of the miles have no owner named, some names are out of date after mergers, and a few look wrong (a small city utility, Azusa, is listed for lines across Southern California). Lengths are calculated from the map, and a long route is often recorded as several lines. The one line at 1,000 kV is the direct-current link from Oregon to Los Angeles, whose two wires run at 500 kV above and below zero.`));
  const top = byOwner.filter((w) => w.n !== 'Azusa Light & Power').sort((a, b) => b.miles - a.miles).slice(0, 15), p = panel('The 15 owners with the most miles of line', 'HIFLD, 2023 · Calculated · Choose a name to see its lines on the map');
  p.head.after(box(VOLT.map(([, n, , c]) => [n, c])));
  p.body.className = 'pw-bars';
  p.body.append(...top.map((w) => h('div', { class: 'pw-bar' }, h('button', { type: 'button', class: 'n pw-own', onclick: () => { pickOwner(w.i); mapBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, w.n),
    h('span', { class: 't' }, ...VOLT.filter(([k]) => w.by[k]).map(([k, n, , c]) => h('i', { title: `${n}: ${n0(w.by[k])} miles`, style: `width:${(w.by[k] / top[0].miles) * 100}%;background:${c}` }))), h('b', {}, n0(w.miles)))));
  root.append(panels(1, p.node));
}
async function grid(root, { o }) {
  const b = await base(root);
  if (!b) return;
  let A;
  try { A = await load('power-areas.json'); } catch (e) { root.append(failed('Counties', e)); return; }
  const { g, m } = b;
  let L;
  try { L = await load('power-lines.json'); } catch (e) { root.append(failed('Power lines', e)); }
  if (L) lineMap(root, { g, m, L });
  const q = panel('Who runs the grid, by county', `EIA-861, ${A.year} · The operator of the largest utility that serves each county`);
  q.head.after(box([...Object.values(RTO), ['Run by utilities and others', 'var(--color-rule-2)']]));
  q.body.className = 'og-mini';
  root.append(...section('The operators'), panels(1, q.node));
  countyMap(q.body, g, A, (c) => { const u = A.utilities[biggest(A, c, (x) => x?.[5] && x[5] !== 'NA') || biggest(A, c)]; return { fill: RTO[u?.[5]]?.[1] || 'var(--color-rule-2)', lines: [`${c.n}, ${c.st}`, u ? `Grid operator: ${RTO[u[5]]?.[0] || (u[5] && u[5] !== 'NA' ? `${u[5]} (balancing authority)` : 'not reported')}` : 'No utility reported', u ? `Largest utility: ${u[0]}` : ''].filter(Boolean) }; });
  q.body.after(note('Seven regional operators run the wholesale markets, where power is bought and sold hour by hour, for about two thirds of the country. Elsewhere, mostly in the Southeast and the West, a utility balances its own area and trades with its neighbours directly. A county can lie in more than one area; the map uses the largest utility that serves it.'));
  const ops = Object.entries(o.operators).filter(([k]) => k !== '?' && k !== 'NA').map(([k, v]) => ({ k, v, t: sum(v) })).sort((x, y) => y.t - x.t).slice(0, 12);
  const r = panel('Capacity by grid operator, GW', `EIA-860M, ${fmt.month(T(o.asof))} · Reported`, { chartCls: 'tall' });
  r.head.after(box(FK.map((f) => F[f])));
  root.append(...section('What each operator can call on'), panels(1, r.node));
  const NM = { ...Object.fromEntries(Object.entries(RTO).map(([k, v]) => [k, v[0].replace(' (Texas)', '').replace('Southwest Power Pool', 'SPP').replace(' ISO', '')])), SOCO: 'Southern', FPL: 'Florida P&L', DUK: 'Duke', BPAT: 'Bonneville', PACE: 'PacifiCorp E', SRP: 'Salt River', TVA: 'TVA' };
  barChart(r.body, { cats: ops.map((x) => x.k), catFmt: (k) => NM[k] || k, stacked: true, series: FK.map((f) => ({ name: F[f][0], color: F[f][1], values: Object.fromEntries(ops.map((x) => [x.k, (x.v[f] || 0) / 1000])) })), yFmt: (v) => v.toFixed(0), allLabels: true, label: 'Capacity by grid operator' });
}
const biggest = (A, c, ok = () => true) => c.u.filter((i) => ok(A.utilities[i])).slice().sort((x, y) => (A.utilities[y]?.[2] || 0) - (A.utilities[x]?.[2] || 0))[0];
function countyMap(container, g, A, paint, onPick) {
  const els = [];
  const api = miniMap(container, g, (svg, { show, hide }) => {
    const gr = el('g', { class: 'pw-counties' }, svg);
    A.counties.forEach((c, i) => { const p = el('path', { d: c.d }, gr); p.dataset.i = i; els.push(p); });
    const st = el('g', { class: 'pw-borders' }, svg);
    for (const s of g.states) el('path', { d: s.d }, st);
    const of = (e) => { const p = e.target.closest('.pw-counties path'); return p && A.counties[+p.dataset.i]; };
    svg.addEventListener('mousemove', (e) => { const c = of(e); if (c) show(e, api.paint(c).lines); else hide(); });
    svg.addEventListener('mouseleave', hide);
    svg.addEventListener('click', (e) => { const c = of(e); if (c && onPick) { gsel(e.target); onPick(c); } });
    const gsel = (t) => { gr.querySelector('.picked')?.classList.remove('picked'); t.classList.add('picked'); };
  });
  api.paint = paint;
  api.redraw = (f) => { api.paint = f; A.counties.forEach((c, i) => { els[i].style.fill = f(c).fill; }); };
  api.redraw(paint);
  return api;
}

// ---------------------------------------------------------------- owners
function owners(root, { o }) {
  const G = o.groups, tot = o.totals.mw, ten = G.slice(0, 10).reduce((a, x) => a + x.mw, 0);
  root.append(panels(4, readingCell({ label: 'Owners', value: n0(o.owner_count), when: 'companies, cities, cooperatives and agencies' }), readingCell({ label: 'Largest group', value: G[0].n, when: `${gw(G[0].mw)}, ${((G[0].mw / tot) * 100).toFixed(1)}% of US capacity` }),
    readingCell({ label: 'Share held by the ten largest', value: `${((ten / tot) * 100).toFixed(0)}%`, when: 'calculated' }), readingCell({ label: 'Largest nuclear owner', ...(() => { const x = G.slice().sort((a, b) => (b.by.nuclear || 0) - (a.by.nuclear || 0))[0]; return { value: x.n, when: gw(x.by.nuclear) }; })() })));
  const p = panel('The 20 largest owners, GW by source', `EIA-860M, ${fmt.month(T(o.asof))}; shares of jointly owned units from EIA-860, ${o.owner_year} · Calculated`);
  p.head.after(box(FK.map((f) => F[f])));
  const mx = G[0].mw;
  p.body.className = 'pw-bars';
  p.body.append(...G.slice(0, 20).map((x) => h('div', { class: 'pw-bar' }, h('span', { class: 'n' }, x.n), h('span', { class: 't' }, ...FK.filter((f) => x.by[f]).map((f) => h('i', { title: `${F[f][0]} ${gw(x.by[f])}`, style: `width:${(x.by[f] / mx) * 100}%;background:${F[f][1]}` }))), h('b', {}, n1(x.mw / 1000)))));
  root.append(...section('The largest owners'), panels(1, p.node));
  root.append(note('EIA records the company that holds each unit, which is often a subsidiary. This site has grouped the companies whose names show which group they belong to. Wind, solar and storage projects are often held by a company named after the project, and those are counted on their own, so the groups that build a lot of them are larger than shown here.'));
  const K = Object.entries(o.kinds).filter(([k]) => !/Marketer|Behind/.test(k)).map(([k, v]) => ({ k: { 'Investor Owned': 'Owned by investors', Municipal: 'City or town', Cooperative: 'Cooperative, owned by its customers', 'Political Subdivision': 'Public district', State: 'State', Federal: 'Federal' }[k] || k, n: v[0], c: v[1], t: v[2] })).sort((x, y) => y.c - x.c);
  const tc = K.reduce((a, x) => a + x.c, 0);
  root.append(...section('Who owns the utilities people buy from', `The companies that deliver power to homes and businesses, ${o.util_year}.`), table([{ label: 'Kind of owner', get: (x) => x.k }, { label: 'Utilities', num: true, get: (x) => n0(x.n) }, { label: 'Customers, million', num: true, get: (x) => (x.c < 1e5 ? (x.c / 1e6).toFixed(2) : n1(x.c / 1e6)) }, { label: 'Share of customers', num: true, get: (x) => (x.c / tc < 0.005 ? 'under 1%' : `${((x.c / tc) * 100).toFixed(0)}%`) }, { label: 'Power delivered, TWh', num: true, get: (x) => n0(x.t / 1000) }], K),
    note(`EIA-861, ${o.util_year}. A utility that works in two states is counted once in each. Sellers that use another company's wires, and power made and used on one site, are left out.`));
}

// ---------------------------------------------------------------- utilities and rates
const blue = (t) => `color-mix(in oklab, var(--series-1) ${Math.round(12 + 88 * Math.max(0, Math.min(1, t)))}%, var(--color-paper-2))`;
async function rates(root, { o, params, setParam }) {
  let A, g;
  try { [A, g] = await Promise.all([load('power-areas.json'), load('oilgas-map.json')]); } catch (e) { root.append(failed('Counties', e)); return; }
  const U = A.utilities, B = Object.fromEntries(Object.entries(STATE).map(([s, n]) => [s, o.bills[n]]).filter(([, b]) => b)), us = o.bills['U.S. Total'];
  const R = Object.entries(B).map(([s, b]) => ({ s, b, out: o.outages[s] })).sort((x, y) => y.b.res[2] - x.b.res[2]);
  const hi = R[0], lo = last(R), bill = R.slice().sort((x, y) => y.b.res[3] - x.b.res[3])[0];
  root.append(panels(4, readingCell({ label: 'Average home price', value: `${us.res[2].toFixed(1)}¢ a kWh`, when: `${o.util_year}` }), readingCell({ label: 'Average monthly home bill', value: `$${us.res[3].toFixed(0)}`, when: `${n0(us.res[1])} kWh a month` }),
    readingCell({ label: 'Highest and lowest price', value: `${STATE[hi.s]}, ${STATE[lo.s]}`, when: `${hi.b.res[2].toFixed(1)}¢ and ${lo.b.res[2].toFixed(1)}¢ a kWh` }), readingCell({ label: 'Highest average bill', value: STATE[bill.s], when: `$${bill.b.res[3].toFixed(0)} a month` })));
  // price for homes at the utilities that serve the county: average weighted by customers, full-service utilities only
  const price = (c) => { let a = 0, w = 0; for (const i of c.u) { const u = U[i]; if (u?.[3] && u[2]) { a += u[3] * u[2]; w += u[2]; } } return w ? a / w : null; };
  const detail = h('div', { class: 'og-detail' }, h('p', { class: 'note' }, 'Click or tap a county to see the utilities that serve it and what homes pay.'));
  const mapBox = h('div', { class: 'og-mini' });
  const KIND = { 'Investor Owned': 'var(--og-gas)', Municipal: 'var(--og-prod)', Cooperative: 'var(--og-lng)', 'Political Subdivision': 'var(--og-hgl)', Federal: 'var(--og-hgl)', State: 'var(--og-hgl)' };
  const show = { price: (c) => { const v = price(c); return { fill: v == null ? 'var(--color-paper-3)' : blue((v - 9) / 22), lines: [`${c.n}, ${c.st}`, v == null ? 'No full-service price reported' : `${v.toFixed(1)}¢ a kWh for homes`, `${c.u.length} ${c.u.length === 1 ? 'utility' : 'utilities'}`] }; },
    kind: (c) => { const u = U[biggest(A, c)]; return { fill: KIND[u?.[1]] || 'var(--color-paper-3)', lines: [`${c.n}, ${c.st}`, u ? u[0] : 'No utility reported', u?.[1] || ''].filter(Boolean) }; } };
  const key = h('div', {});
  let mode = params.get('show') === 'kind' ? 'kind' : 'price';
  const keys = () => key.replaceChildren(mode === 'price' ? h('div', { class: 'pw-key' }, h('span', {}, '9¢ or less'), h('i', { style: `background:linear-gradient(90deg, ${[0, 0.25, 0.5, 0.75, 1].map(blue).join(', ')})` }), h('span', {}, '31¢ or more'))
    : box([['Owned by investors', KIND['Investor Owned']], ['City or town', KIND.Municipal], ['Cooperative', KIND.Cooperative], ['Public district, state or federal', KIND.State]]));
  root.append(...section('Which utility serves which county'), controls(control('Show', seg([['price', 'Home price'], ['kind', 'Kind of utility']], mode, (v) => { mode = v; setParam('show', v === 'price' ? null : v); api.redraw(show[v]); keys(); }, 'Show')),
    control('State', select([['', 'All states'], ...Object.entries(STATE).map(([k, v]) => [k, v])], params.get('st') || '', (v) => { setParam('st', v || null); api.zoomTo(v ? stateBox(g, api.svg, v) : null); }, 'State'))), key, h('div', { class: 'og-wrap' }, h('div', { class: 'og-main' }, mapBox), detail));
  const api = countyMap(mapBox, g, A, show[mode], (c) => { const us2 = c.u.map((i) => U[i]).filter(Boolean).sort((x, y) => (y[2] || 0) - (x[2] || 0));
    detail.replaceChildren(h('h3', {}, `${c.n}, ${STATE[c.st] || c.st}`), h('p', { class: 'note' }, `${us2.length} ${us2.length === 1 ? 'utility serves' : 'utilities serve'} some part of it.`), h('table', { class: 'og-kv' }, us2.slice(0, 14).map((u) => h('tr', {}, h('th', { scope: 'row' }, u[0]), h('td', {}, [u[3] ? `${u[3].toFixed(1)}¢ a kWh` : u[4] ? 'delivers power bought from others' : 'home price not reported', u[2] ? `${n0(u[2])} customers in all` : ''].filter(Boolean).join(', '))))));
    if (window.innerWidth < 960) detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
  keys();
  if (params.get('st')) requestAnimationFrame(() => api.zoomTo(stateBox(g, api.svg, params.get('st'))));
  root.append(note(`EIA-861, ${A.year}. The price is what full-service utilities charged homes, revenue divided by power sold, averaged over the utilities in a county by their total number of customers (calculated). It leaves out customers who buy their power from a separate seller, which is common in Texas, Ohio, Pennsylvania, Illinois and the Northeast. Small utilities report no price for homes alone.`));
  const p = panel('What homes pay, cents a kWh', `EIA-861, ${o.util_year} · Reported`, { chartCls: 'tall' }), q = panel('Average monthly home bill, $', `EIA-861, ${o.util_year} · Reported`, { chartCls: 'tall' });
  root.append(...section('Price and bill by state', 'A high price and a high bill are not the same thing: homes in hot states with cheap power use much more of it.'), panels(1, p.node, q.node));
  const v = (rows, i) => Object.fromEntries(rows.map((x) => [x.s, x.b.res[i]])), byBill = R.slice().sort((x, y) => y.b.res[3] - x.b.res[3]);
  barChart(p.body, { cats: R.map((x) => x.s), series: [{ name: 'Price', color: 'var(--series-1)', values: v(R, 2) }], yFmt: (x) => `${x.toFixed(0)}¢`, refLine: us.res[2], label: 'Home price by state' });
  barChart(q.body, { cats: byBill.map((x) => x.s), series: [{ name: 'Bill', color: 'var(--color-accent)', values: v(byBill, 3) }], yFmt: (x) => `$${x.toFixed(0)}`, refLine: us.res[3], label: 'Home bill by state' });
  root.append(note('The dashed line is the US average.'), ...section('State by state', 'Prices in cents a kWh. Hours out is the time an average customer went without power in the year.'), table([{ label: 'State', get: (x) => STATE[x.s] }, { label: 'Homes', num: true, get: (x) => x.b.res[2].toFixed(1) }, { label: 'Businesses', num: true, get: (x) => x.b.com[2].toFixed(1) }, { label: 'Industry', num: true, get: (x) => (x.b.ind ? x.b.ind[2].toFixed(1) : 'n/a') },
    { label: 'kWh a month', num: true, get: (x) => n0(x.b.res[1]) }, { label: 'Bill, $ a month', num: true, get: (x) => x.b.res[3].toFixed(0) }, { label: 'Hours out', num: true, get: (x) => (x.out ? (x.out[0] / 60).toFixed(1) : 'n/a') }, { label: 'Outages per customer', num: true, get: (x) => (x.out ? x.out[1].toFixed(1) : 'n/a') }], R),
  note(`Outages are the average for a customer in ${o.util_year}, including storms, as reported by utilities to EIA. One severe storm can put a state at the top for a year.`));
}

// ---------------------------------------------------------------- how it connects
async function connect(root, { o }) {
  const g = o.hist['T07.02A'], s = o.hist['T07.06'], Y = String(o.gen_year), yr = (a) => (a || []).filter(([d]) => d.startsWith(Y)).reduce((x, p) => x + p[1], 0) / 1000;
  const made = Object.fromEntries(GEN.map(([k, f]) => [f, yr(g[k])])), total = yr(g.ELETPUS), other = total - sum(made);
  const use = { Homes: yr(s.ESRCPUS), Businesses: yr(s.ESCCPUS), Industry: yr(s.ESICPUS), Transport: yr(s.ESACPUS), 'Used on site': yr(s.ELDUPUS) }, lost = total - sum(use);
  const p = panel(`From source to customer, TWh, ${Y}`, 'EIA Monthly Energy Review, Tables 7.2a and 7.6 · Reported; losses calculated');
  p.body.className = '';
  root.append(panels(1, p.node));
  const nodes = [...Object.keys(made).sort((a, b) => made[b] - made[a]).map((f) => ({ id: f, label: F[f][0], col: 0, color: F[f][1] })), { id: 'o', label: 'Other', col: 0, color: F.other[1] }, { id: 'grid', label: 'Grid', col: 1, color: 'var(--color-ink-2)' },
    ...Object.keys(use).map((k) => ({ id: k, label: k, col: 2, color: 'var(--series-1)' })), { id: 'lost', label: 'Lost on the way and net trade', col: 2, color: 'var(--color-rule-2)' }];
  sankey(p.body, { nodes, links: [...Object.entries(made).map(([f, v]) => ({ from: f, to: 'grid', v })), { from: 'o', to: 'grid', v: other }, ...Object.entries(use).map(([k, v]) => ({ from: 'grid', to: k, v })), { from: 'grid', to: 'lost', v: lost }], fmt: (v) => n0(v), unit: ' TWh', label: 'Electricity from source to customer', firstLabels: true });
  root.append(note(`Losses are what was made minus what was used (calculated). The small trade in power with Canada and Mexico is not shown apart, so it is inside this figure. Power is used the instant it is made, or stored for a few hours, so the two sides have to match every second.`));
  let C = null;
  try { C = (await load('companies.json')).power; } catch (e) { console.error(e); }
  const co = (grp, n = 4) => (C ? C.items.filter((x) => x.g === grp).slice(0, n).map((x) => x.name).join(', ') : ''), val = (grp) => (C ? `$${n0(C.items.filter((x) => x.g === grp).reduce((a, x) => a + x.cap, 0))} billion listed value` : '');
  const step = (title, does, who, worth, link) => h('div', { class: 'pw-step' }, h('h3', {}, title), h('p', {}, does), who ? h('p', { class: 'who' }, who) : null, worth ? h('p', { class: 'worth' }, worth) : null, link ? h('a', { href: link[0] }, link[1]) : null);
  root.append(...section('Who does what', 'The chain from fuel to socket, with the largest listed companies at each step.'), h('div', { class: 'pw-chain' },
    step('Fuel', 'Gas, coal and uranium are bought on markets. Wind, sun and water are free once the plant is built.', `Nuclear: ${co('Nuclear fuel and new reactors')}`, val('Nuclear fuel and new reactors'), ['#oilgas?s=map', 'Gas pipelines map']),
    step('Equipment', 'Turbines, transformers, cables and solar panels, and the crews that install them.', co('Grid equipment and builders'), val('Grid equipment and builders'), ['#power?s=coming', 'What is being built']),
    step('Power producers', 'Own plants and sell the output at market prices. They earn more when power is scarce.', co('Power producers'), val('Power producers'), ['#power?s=owners', 'Who owns the plants']),
    step('Grid operators', 'Run no plants of their own. They choose which plants run each hour, cheapest first, and keep supply equal to demand.', 'PJM, MISO, ERCOT, SPP, California, New York, New England', 'Non-profit, not listed', ['#power?s=grid', 'Grid map']),
    step('Utilities', 'Own the wires to the door, and in many states the plants too. State regulators set what they may charge and earn.', co('Utilities'), val('Utilities'), ['#power?s=rates', 'Utilities and rates']),
    step('Customers', `Homes used ${((use.Homes / sum(use)) * 100).toFixed(0)}% of the power in ${Y}, businesses ${((use.Businesses / sum(use)) * 100).toFixed(0)}% and industry ${((use.Industry / sum(use)) * 100).toFixed(0)}%. Data centers count as businesses.`, co('Data center landlords'), val('Data center landlords'), ['#power?s=companies', 'All companies'])));
  root.append(...section('How a change in one place reaches another'), h('ul', { class: 'insights' }, [
    `Gas sets the price. Gas plants made ${((made.gas / total) * 100).toFixed(0)}% of the power in ${Y} and are often the last ones switched on, so in market regions their cost tends to set the price every plant is paid.`,
    'A regulated utility earns a set return on what it builds. New lines and plants raise its profit, and customers\' bills, for decades.',
    'New demand arrives faster than new supply. A data center can be built in two or three years; a long transmission line often takes ten or more. The gap shows up first in the price paid to keep plants on standby.',
    'Water links in twice: it turns hydro turbines, and it cools gas, coal and nuclear plants. A dry year cuts one and can limit the other.',
  ].map((x) => h('li', {}, x))));
}
