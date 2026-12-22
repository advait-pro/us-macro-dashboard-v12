// Global trade: who ships oil and gas to whom, and any large country's goods trade by partner and product.
// Data: CEPII's BACI database (UN Comtrade, reconciled between buyer and seller), once a year; see tools/trade/.
import { h, el, legend } from '../charts.js';
import { load, fmt } from '../data.js';
import { viewHead, section, panel, panels, readingCell, table, note, seg, control, select, failed } from '../ui.js';
import { controls } from './common.js';
import { chartGrid } from './grid.js';
import { sankey } from '../sankey.js';
import { cover } from '../cover.js';
import { transport } from './transport.js';

export const SUBS = [['energy', 'Oil and gas flows'], ['goods', 'Goods by country'], ['transport', 'Transport']];

const FUEL = { crude: ['Crude oil', 'crude oil'], products: ['Refined products', 'refined products'], lng: ['LNG', 'liquefied gas'] };
const REGIONS = [['me', 'Middle East', 'var(--ind-health)'], ['cis', 'Russia and Central Asia', 'var(--ind-info)'], ['na', 'North America', 'var(--ind-mfg)'], ['af', 'Africa', 'var(--ind-prof)'],
  ['la', 'Latin America', 'var(--ind-leis)'], ['ap', 'Asia and Pacific', 'var(--ind-trade)'], ['eu', 'Europe', 'var(--ind-other)']];
const IN = {
  me: 'SAU ARE IRQ KWT QAT OMN IRN BHR YEM ISR JOR SYR LBN PSE', cis: 'RUS KAZ AZE TKM UZB BLR GEO ARM KGZ TJK', na: 'USA CAN MEX', af: 'NGA AGO DZA LBY EGY GNQ GAB COG COD GHA TCD SDN SSD CMR MOZ ZAF CIV TUN MAR SEN KEN TZA NER MRT MRC TGO NAM BEN DJI MDG MUS UGA ZMB ZWE BWA ETH GIN LBR MLI BFA RWA MWI SWZ LSO CAF GMB SOM SYC CPV BDI',
  la: 'BRA VEN COL GUY ARG ECU TTO PER BOL CUB BHS PAN CHL ABW CUW SUR DOM JAM URY GTM HND NIC CRI SLV PRY BRB HTI LCA VGB CYM BLZ VCT ATG DMA TCA BMU SXM BES', ap: 'CHN JPN KOR IND SGP MYS IDN AUS THA VNM TWN PHL BRN PNG PAK BGD MMR LKA HKG KHM NZL MNG LAO NPL MAC TLS FJI MHL GUM NCL PYF SLB MDV PRK AFG BTN',
};
const REG = Object.fromEntries(Object.entries(IN).flatMap(([r, s]) => s.split(' ').map((c) => [c, r])));
const reg = (c) => REG[c] || 'eu';
const rc = (c) => REGIONS.find(([k]) => k === reg(c))[2];
const BBL = 7.33; // barrels in a tonne of average crude
const days = (y) => ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365);
const mbd = (mt, y) => (mt * BBL) / days(+y);
const mt = (v) => `${v >= 100 ? fmt.num(v) : v.toFixed(1)} Mt`;
const pc = (v, d = 0) => `${v.toFixed(d)}%`;
const sg = (v, d = 0) => { const s = Math.abs(v).toFixed(d); return `${+s === 0 ? '' : v > 0 ? '+' : '−'}${s}%`; };
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const the = (n) => (/^(United|Netherlands|Philippines|Bahamas|Czech|Dominican Rep)/.test(n) ? `the ${n}` : n);

export async function render(root, params, ctx) {
  const hd = viewHead('Global trade', ctx.sub === 'transport' ? 'Ships, chokepoints and ports, what freight costs, and what futures say it will cost.' : ctx.sub === 'goods' ? 'Pick a country and a year to see what it sells and buys, and who is on the other side.' : 'Every large flow of crude oil, fuel and liquefied gas between countries, year by year.');
  hd.querySelector('h1').append(' ', h('span', { class: 'beta' }, 'Beta'));
  root.append(hd);
  await (ctx.sub === 'goods' ? goods : ctx.sub === 'transport' ? transport : energy)(root, params, { ...ctx, reg });
}

// ---------------------------------------------------------------- the map
function flowMap(box, map, { flows, names, pick, onPick, tip }) {
  const t = h('div', { class: 'tooltip', hidden: true });
  const W = map.w, H = map.h, svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'wmap', role: 'img', 'aria-label': 'World map of flows between countries' });
  const land = el('g', { class: 'land' }, svg), arcs = el('g', { class: 'arcs' }, svg), dots = el('g', { class: 'dots' }, svg);
  for (const [c, n, d] of map.paths) {
    const p = el('path', { d, class: `ctry${c && c === pick ? ' on' : ''}` }, land);
    el('title', {}, p).textContent = n;
    if (c && names[c]) p.addEventListener('click', () => onPick(c === pick ? '' : c));
  }
  const place = (e) => { const r = box.getBoundingClientRect(); t.hidden = false; const w = t.offsetWidth; t.style.left = `${Math.max(0, Math.min(e.clientX - r.left + 14, r.width - w - 4))}px`; t.style.top = `${e.clientY - r.top + 14}px`; };
  const max = Math.max(...flows.map((f) => f[2]), 1), tot = {};
  for (const [a, b, q] of flows) { tot[a] = (tot[a] || 0) + q; tot[b] = (tot[b] || 0) + q; }
  for (const f of flows.slice().reverse()) { // the largest are drawn last, on top
    const p = map.points[f[0]], q = map.points[f[1]];
    if (!p || !q) continue;
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), k = Math.min(0.28, 0.16 + 14 / (len + 40));
    const cx = (p[0] + q[0]) / 2 + dy * k * (dx < 0 ? 1 : -1) * -1, cy = (p[1] + q[1]) / 2 - Math.abs(dx) * k - Math.abs(dy) * 0.05;
    const w = Math.max(0.5, (f[2] / max) * 11), d = `M${p[0]},${p[1]}Q${cx.toFixed(1)},${cy.toFixed(1)} ${q[0]},${q[1]}`;
    const g = el('g', { class: 'arc' }, arcs);
    el('path', { d, style: `stroke:${rc(f[0])};stroke-width:${w.toFixed(2)}` }, g);
    el('path', { d, class: 'run', style: `stroke-width:${Math.max(0.6, w * 0.34).toFixed(2)}` }, g); // moving dashes show the direction
    const hit = el('path', { d, class: 'hit', style: `stroke-width:${Math.max(9, w)}` }, g);
    const show = (e) => { t.replaceChildren(h('div', { class: 't' }, `${names[f[0]]} → ${names[f[1]]}`), ...tip(f).map(([a, b]) => h('div', { class: 'row' }, h('span', {}, a), h('span', {}, b)))); place(e); g.classList.add('on'); svg.classList.add('hl'); };
    const hide = () => { t.hidden = true; g.classList.remove('on'); svg.classList.remove('hl'); };
    hit.addEventListener('pointermove', show); hit.addEventListener('pointerdown', show); hit.addEventListener('pointerleave', hide);
  }
  const big = Object.entries(tot).sort((a, b) => b[1] - a[1]).filter(([c]) => map.points[c]), mx = big[0]?.[1] || 1, labs = el('g', {}, svg);
  const rad = (v) => Math.max(1.6, Math.sqrt(v / mx) * 9);
  const taken = big.slice(0, 40).map(([c, v]) => { const p = map.points[c], r = rad(v); return [p[0] - r, p[1] - r, 2 * r, 2 * r]; }); // labels keep clear of dots and of each other
  let shown = 0;
  for (const [c, v] of big) {
    const p = map.points[c];
    if (!p) continue;
    const r = rad(v), g = el('g', { class: 'dot' }, dots);
    const ci = el('circle', { cx: p[0], cy: p[1], r, style: `fill:${rc(c)}` }, g);
    el('title', {}, ci).textContent = names[c];
    g.addEventListener('click', () => onPick(c === pick ? '' : c));
    // beside the dot on the right, or on the left, below or above it where that is taken
    const w = names[c].length * 5.2 + 3, free = (x) => !taken.some((b) => x[0] < b[0] + b[2] && x[0] + x[2] > b[0] && x[1] < b[1] + b[3] && x[1] + x[3] > b[1]);
    const spot = [[p[0] + r + 2, p[1] - 5], [p[0] - r - 2 - w, p[1] - 5], [p[0] - w / 2, p[1] + r + 1], [p[0] - w / 2, p[1] - r - 11]].map(([x, y]) => [x, y, w, 10]).find(free);
    if (spot && shown < 26) { shown += 1; taken.push(spot); el('text', { x: spot[0] + 1, y: spot[1] + 8.5, class: 'lab' }, labs).textContent = names[c]; }
  }
  box.replaceChildren(svg, t);
  // on a phone the map is wider than the screen: start at the chosen country, or at the busiest part of the map
  if (box.scrollWidth > box.clientWidth) { const p = map.points[pick] || [600, 0]; box.scrollLeft = (p[0] / W) * box.scrollWidth - box.clientWidth / 2; }
}

async function energy(root, params, { setParam }) {
  let e, map;
  try { [e, map] = await Promise.all([load('world-energy.json'), load('world-map.json')]); } catch (x) { root.append(failed('World trade data', x)); return; }
  const N = e.names, years = e.years.map(String), yN = years[years.length - 1];
  let fuel = FUEL[params.get('f')] ? params.get('f') : 'crude', year = years.includes(params.get('y')) ? params.get('y') : yN, pick = N[params.get('c')] ? params.get('c') : '';
  const R = () => e.fuels[fuel][year];
  const C = e.fuels.crude, r0 = C[yN], sh = (y, a, bs) => { const f = C[y].flows.filter((x) => x[0] === a); return (f.filter((x) => bs.includes(x[1])).reduce((s, x) => s + x[2], 0) / f.reduce((s, x) => s + x[2], 0)) * 100; };
  const topE = Object.entries(r0.exports), topI = Object.entries(r0.imports);
  root.append(cover({ kicker: 'Global trade · Oil and gas flows', title: ['Where the world\'s ', 'oil goes'], scene: 'harbor', seed: 11,
    sub: `${fmt.num(r0.total)} million tonnes of crude, about ${mbd(r0.total, yN).toFixed(0)} million barrels a day, crossed a border in ${yN}. ${N[topE[0][0]]} sold the most and ${N[topI[0][0]]} bought the most.` }));
  const yB = years.includes('2021') ? '2021' : years[0], us = (y) => C[y].exports.USA || 0, asia = ['CHN', 'IND'];
  root.append(...section('What the numbers say', `Crude oil, ${yN}. Figures come from customs records on both sides of each trade.`, h('ul', { class: 'insights' },
    h('li', {}, `The three largest sellers, ${list(topE.slice(0, 3).map(([c]) => N[c]))}, supplied ${pc((topE.slice(0, 3).reduce((s, x) => s + x[1], 0) / r0.total) * 100)} of all crude traded. ${N[topI[0][0]]} alone took ${pc((topI[0][1] / r0.total) * 100)}.`),
    h('li', {}, `Russia sent ${pc(sh(yN, 'RUS', asia))} of its crude exports to China and India in ${yN}, against ${pc(sh(yB, 'RUS', asia))} in ${yB}, the year before it invaded Ukraine and Europe began to cut its purchases.`),
    h('li', {}, `The US exported ${mt(us(yN))} (about ${mbd(us(yN), yN).toFixed(1)} million barrels a day), against ${mt(us('2015'))} in 2015, the last year of its ban on most crude exports.`))));

  const mapBox = h('div', { class: 'wmap-box' }), leg = h('div'), tiles = h('div'), tblBox = h('div'), foot = note(''), heading = h('h3', { class: 'wmap-h' });
  const ySel = select(years.slice().reverse().map((y) => [y, y]), year, (v) => { year = v; setParam('y', v === yN ? null : v); draw(); }, 'Year');
  const byName = Object.keys(N).sort((a, b) => N[a].localeCompare(N[b]));
  const cSel = select([['', 'All countries'], ...byName.map((c) => [c, N[c]])], pick, (v) => setPick(v), 'Country');
  const setPick = (c) => { pick = c; cSel.value = c; setParam('c', c || null); draw(); };
  const play = h('button', { type: 'button', class: 'btn' }, 'Play the years');
  let timer = null;
  const stop = () => { clearInterval(timer); timer = null; play.textContent = 'Play the years'; };
  play.addEventListener('click', () => {
    if (timer) { stop(); return; }
    let i = 0; play.textContent = 'Stop';
    const step = () => { if (!mapBox.isConnected) { stop(); return; } year = years[i]; ySel.value = year; draw(); i += 1; if (i >= years.length) { stop(); setParam('y', null); } };
    step(); timer = setInterval(step, 1300);
  });
  const draw = () => {
    const r = R(), all = r.flows, own = pick ? all.filter((f) => f[0] === pick || f[1] === pick) : all.slice(0, 70), nm = FUEL[fuel][1], crude = fuel === 'crude';
    heading.textContent = pick ? `${N[pick]}: ${nm} bought and sold, ${year}` : `The ${own.length} largest flows of ${nm}, ${year}`;
    flowMap(mapBox, map, { flows: own, names: N, pick, onPick: setPick, tip: (f) => [['Volume', mt(f[2])], ...(crude ? [['About', `${mbd(f[2], year).toFixed(2)} million b/d`]] : []), ['Value', `$${f[3].toFixed(1)}B`],
      [`Share of ${N[f[0]]}'s exports`, r.exports[f[0]] ? pc((f[2] / r.exports[f[0]]) * 100) : 'n/a'], [`Share of ${N[f[1]]}'s imports`, r.imports[f[1]] ? pc((f[2] / r.imports[f[1]]) * 100) : 'n/a']] });
    leg.replaceChildren(legend(REGIONS.filter(([k]) => own.some((f) => reg(f[0]) === k)).map(([, name, color]) => ({ name: `From ${name}`, color, box: true }))));
    const p = e.fuels[fuel][String(+year - 1)], ch = (a, b) => (b ? (a / b - 1) * 100 : null), ex = Object.entries(r.exports), im = Object.entries(r.imports);
    const cell = (label, v, prev, extra) => readingCell({ label, value: mt(v), delta: prev ? v - prev : null, deltaText: prev ? `${sg(ch(v, prev))} on ${+year - 1}` : null, when: extra || year });
    tiles.replaceChildren(pick ? panels(3, cell(`${N[pick]}: exports`, r.exports[pick] || 0, p?.exports[pick]), cell(`${N[pick]}: imports`, r.imports[pick] || 0, p?.imports[pick]),
      (() => { const top = own[0]; return readingCell({ label: 'Largest flow', value: top ? mt(top[2]) : 'none', deltaText: top ? `${N[top[0]]} to ${N[top[1]]}` : null, when: year }); })())
      : panels(3, cell(`World trade in ${nm}`, r.total, p?.total, crude ? `about ${mbd(r.total, year).toFixed(1)} million b/d` : `$${fmt.num(r.value)}B`), cell(`Largest seller: ${N[ex[0][0]]}`, ex[0][1], p?.exports[ex[0][0]]), cell(`Largest buyer: ${N[im[0][0]]}`, im[0][1], p?.imports[im[0][0]])));
    if (pick) {
      const side = (k, o, tot, title) => { const f = own.filter((x) => x[k] === pick).slice(0, 12); return h('div', {}, h('h3', {}, title), f.length ? table([{ label: 'Country', get: (x) => N[x[o]] }, { label: 'Volume', num: true, get: (x) => mt(x[2]) }, { label: 'Share', num: true, get: (x) => pc((x[2] / tot) * 100) }, { label: 'Value', num: true, get: (x) => `$${x[3].toFixed(1)}B` }], f) : note('No flows large enough to list.')); };
      tblBox.replaceChildren(h('div', { class: 'hm-movers' }, side(0, 1, r.exports[pick] || 1, `Sold to, ${year}`), side(1, 0, r.imports[pick] || 1, `Bought from, ${year}`)));
    } else {
      const rank = (es, prev, title) => h('div', {}, h('h3', {}, title), table([{ label: 'Country', get: ([c]) => h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); setPick(c); mapBox.scrollIntoView({ block: 'center' }); } }, N[c]) }, { label: 'Volume', num: true, get: ([, v]) => mt(v) },
        { label: 'Share', num: true, get: ([, v]) => pc((v / r.total) * 100) }, { label: `On ${+year - 1}`, num: true, get: ([c, v]) => (prev?.[c] ? sg(ch(v, prev[c])) : 'n/a'), tone: ([c, v]) => (prev?.[c] ? (v > prev[c] ? 'up' : 'down') : '') }], es.slice(0, 12)));
      tblBox.replaceChildren(h('div', { class: 'hm-movers' }, rank(ex, p?.exports, `Largest sellers, ${year}`), rank(im, p?.imports, `Largest buyers, ${year}`)));
    }
    foot.textContent = `${pick ? 'Flows' : `The map draws the ${own.length} largest flows; pick a country to see all of its own. Flows`} under ${fuel === 'lng' ? '100,000 tonnes a year' : '0.03% of world trade'} are left out: the rest cover ${pc(r.shown * 100)} of the total. Dashes move from seller to buyer. Lines join countries, not ports, and do not follow shipping lanes. In ${pc(r.fixed * 100, 1)} of trade by value the reported tonnes were impossible for the price paid, so the tonnes were worked out from the value (calculated).`;
  };
  root.append(...section('Who ships to whom', 'Line width is volume, colour is where it comes from. Hover or tap a line for its figures; tap a country to see only its trade.'),
    controls(control('Fuel', seg(Object.entries(FUEL).map(([k, v]) => [k, v[0]]), fuel, (v) => { fuel = v; setParam('f', v === 'crude' ? null : v); draw(); trend(); }, 'Fuel')), control('Year', ySel), control('Country', cSel), play),
    tiles, heading, leg, mapBox, foot, tblBox);
  draw();

  const tr = h('div');
  const COLS = ['var(--color-accent)', 'var(--series-1)', 'var(--color-ok)', 'var(--ind-info)', 'var(--ind-leis)', 'var(--ind-other)'];
  const trend = () => {
    const F = e.fuels[fuel], mk = (side) => Object.entries(F[yN][side]).slice(0, 6).map(([c], i) => ({ name: N[c], color: COLS[i], points: years.map((y) => [Date.UTC(+y, 6, 1), F[y][side][c] || 0]) }));
    tr.replaceChildren(chartGrid([{ title: `Largest sellers of ${FUEL[fuel][1]}, million tonnes`, src: e.source, freq: 'y', zero: true, yFmt: (v) => v.toFixed(0), tipFmt: mt, series: mk('exports') },
      { title: `Largest buyers of ${FUEL[fuel][1]}, million tonnes`, src: e.source, freq: 'y', zero: true, yFmt: (v) => v.toFixed(0), tipFmt: mt, series: mk('imports') }], null).node);
  };
  trend();
  root.append(...section('How it has changed', `The six largest of ${yN}, back to ${years[0]}.`, tr));
  root.append(note(`Source: ${e.source}, under the Etalab Open Licence 2.0; outlines from Natural Earth. BACI matches what the seller and the buyer each reported to customs and settles the difference, once a year; ${yN} is the latest year and some countries are still incomplete. Crude is HS 2709, refined products HS 2710 and LNG HS 271111. In 2014 and 2017 to 2019 BACI estimated the tonnes of US crude trade from an average price, which undercounts it, so EIA's measured volumes are used for US crude in those years. Barrels use an average of 7.33 to the tonne; heavier crude, such as Canada's, has fewer. Oil moved under sanctions is under-reported or recorded under another country: Iranian crude in particular often appears as Malaysian. Oil landed in one country and shipped on, for example through the Netherlands or Singapore, is counted on both legs. For US trade month by month see `, h('a', { href: '#oilgas?s=trade' }, 'Oil and gas: LNG and trade'), '.'));
}

// ---------------------------------------------------------------- goods
const bn = (m) => (Math.abs(m) >= 1e6 ? `$${(m / 1e6).toFixed(2)}T` : `$${(m / 1000).toFixed(Math.abs(m) < 10000 ? 1 : 0)}B`);
const GC = ['var(--ind-prof)', 'var(--ind-mine)', 'var(--ind-gov)', 'var(--ind-leis)', 'var(--ind-health)', 'var(--ind-other)', 'var(--ind-cons)', 'var(--ind-fin)', 'var(--ind-leis)', 'var(--ind-mine)', 'var(--ind-trade)', 'var(--ind-info)', 'var(--ind-mfg)', 'var(--ind-gov)', 'var(--ind-other)'];
const SHORT = { 'Food and farm goods': 'Food', 'Ores and minerals': 'Ores', 'Oil, gas and other fuels': 'Fuels', 'Plastics and rubber': 'Plastics', 'Wood, paper and leather': 'Wood, paper', 'Clothing, textiles and shoes': 'Clothing', 'Gold, gems and jewellery': 'Gold, gems', 'Metals, glass and stone': 'Metals, glass', 'Machinery and computers': 'Machinery', 'Electronics and electrical': 'Electronics', 'Cars and other vehicles': 'Cars, vehicles', 'Planes, ships and trains': 'Planes, ships', 'Instruments, furniture and other': 'Instruments, other' };
async function goods(root, params, { setParam, isCurrent }) {
  let ix;
  try { ix = await load('trade/index.json'); } catch (x) { root.append(failed('World trade data', x)); return; }
  const years = ix.years.map(String), yN = years[years.length - 1], G = ix.groups, N = ix.names, ids = ix.countries.map((c) => c[0]);
  const cen = await load('trade/USA-census.json').catch(() => null); // newer US figures from the Census Bureau, monthly
  const newer = cen ? Object.keys(cen.years).filter((k) => cen.prev[k] && (+k > +yN || k.endsWith('ytd'))).sort().reverse() : [];
  let c = ids.includes(params.get('c')) ? params.get('c') : 'USA', year = years.includes(params.get('y')) || (c === 'USA' && newer.includes(params.get('y'))) ? params.get('y') : yN, dir = ['imp', 'both'].includes(params.get('d')) ? params.get('d') : 'exp';
  const wg = ix.worldGroups[yN], top = G.map((g, i) => [g[1], wg[i]]).sort((a, b) => b[1] - a[1]);
  root.append(cover({ kicker: 'Global trade · Goods by country', title: ['Who trades ', 'what with whom'], scene: 'port', seed: 5,
    sub: `Countries sold each other $${(ix.world[yN] / 1000).toFixed(1)} trillion of goods in ${yN}. ${top[0][0]} and ${top[1][0].toLowerCase()} were the largest groups.` }));
  const box = h('div');
  const cSel = select(ix.countries.map(([k, n]) => [k, n]), c, (v) => { c = v; setParam('c', v === 'USA' ? null : v); if (c !== 'USA' && !years.includes(year)) { year = yN; setParam('y', null); } fillYears(); draw(); }, 'Country');
  // the US has newer years than the other countries, from a different source
  const ySel = select([[yN, yN]], yN, (v) => { year = v; setParam('y', v === yN ? null : v); draw(); }, 'Year');
  const fillYears = () => { ySel.replaceChildren(...(c === 'USA' ? newer.map((k) => [k, `${cen.labels[k]} (Census Bureau)`]) : []).concat(years.slice().reverse().map((y) => [y, y])).map(([v, l]) => h('option', { value: v }, l))); ySel.value = year; };
  fillYears();
  const latest = h('p', { class: 'note' }), sayLatest = () => { latest.replaceChildren(...(c === 'USA' && newer.length ? [`World figures stop at ${yN}: they are published once a year. For the US, the Year list goes on to ${cen.labels[newer[0]]}, from the Census Bureau.`] : [`${yN} is the latest year: these figures are published once a year, and ${+yN + 1} is due in early ${+yN + 3}.${newer.length ? ' Only the US has newer figures here.' : ''}`])); };
  root.append(...section('Pick a country', `The ${ix.countries.length} largest trading countries, ${years[0]} to ${yN}.`), controls(control('Country', cSel),
    control('Year', ySel),
    control('Show', seg([['exp', 'Exports'], ['imp', 'Imports'], ['both', 'Both']], dir, (v) => { dir = v; setParam('d', v === 'exp' ? null : v); draw(); }, 'Show'))), latest, box);
  const sum = (a) => a.reduce((s, x) => s + x, 0), tot = (Y, d) => sum(Object.values(Y?.[d] || {}).map(sum));
  let token = 0;
  async function draw() {
    const mine = ++token;
    let D;
    try { D = await load(`trade/${c}.json`); } catch (x) { box.replaceChildren(failed('Trade by country', x)); return; }
    if (mine !== token || !isCurrent()) return;
    sayLatest();
    // newer US periods come from the Census file; everything else, and the charts over time, from BACI
    const C = years.includes(year) ? null : cen, V = C ? { Y: C.years[year], P: C.years[C.prev[year]], now: C.labels[year], was: C.labels[C.prev[year]], src: C.source } : { Y: D.years[year], P: D.years[String(+year - 1)], now: year, was: String(+year - 1), src: ix.source };
    if (dir === 'both') { both(D, V); return; }
    const { Y, P, now, was, src } = V, S = Y[dir], sell = dir === 'exp', T1 = tot(Y, dir), name = (k) => (k === '_' ? 'All others' : N[k]);
    const ps = Object.keys(S).filter((k) => k !== '_').sort((a, b) => sum(S[b]) - sum(S[a])).slice(0, 20), show = ps.slice(0, 10), rest = Object.keys(S).filter((k) => !show.includes(k));
    const X = tot(Y, 'exp'), M = tot(Y, 'imp'), chg = (d) => (P ? (tot(Y, d) / tot(P, d) - 1) * 100 : null), g = G.map((_, i) => sum(Object.values(S).map((v) => v[i]))), gi = g.map((v, i) => i).sort((a, b) => g[b] - g[a]);
    const cell = (label, v, d) => readingCell({ label, value: bn(v), delta: chg(d), deltaText: chg(d) == null ? null : `${sg(chg(d))} on ${was}`, when: now });
    const tiles = panels(3, cell(`${D.name}: goods sold abroad`, X, 'exp'), cell(`${D.name}: goods bought abroad`, M, 'imp'), readingCell({ label: X >= M ? 'Goods surplus' : 'Goods deficit', value: bn(Math.abs(X - M)), deltaText: P ? `${bn(Math.abs(tot(P, 'exp') - tot(P, 'imp')))} ${tot(P, 'exp') >= tot(P, 'imp') ? 'surplus' : 'deficit'} in ${was}` : null, when: now }));
    // country -> product groups -> partners (for imports the other way round); small product groups are joined
    const keep = gi.filter((i) => g[i] / T1 > 0.025), small = gi.filter((i) => !keep.includes(i));
    const nodes = [{ id: 'me', label: D.name, col: sell ? 0 : 2, color: 'var(--color-accent)' }, ...keep.map((i) => ({ id: `g${i}`, label: G[i][1], col: 1, color: GC[i] })), ...(small.length ? [{ id: 'gx', label: 'Everything else', col: 1, color: 'var(--color-rule-2)' }] : []),
      ...show.map((k) => ({ id: k, label: N[k], col: sell ? 2 : 0, color: rc(k) })), { id: 'rest', label: 'All others', col: sell ? 2 : 0, color: 'var(--color-rule-2)' }];
    const links = [], link = (a, b, v, color) => links.push(sell ? { from: a, to: b, v: v / 1000, color } : { from: b, to: a, v: v / 1000, color });
    const grp = [...keep.map((i) => [`g${i}`, [i], GC[i]]), ...(small.length ? [['gx', small, 'var(--color-rule-2)']] : [])];
    for (const [id, is, color] of grp) {
      link('me', id, sum(is.map((i) => g[i])), color);
      for (const k of show) link(id, k, sum(is.map((i) => S[k][i])), color);
      link(id, 'rest', sum(rest.map((k) => sum(is.map((i) => S[k][i])))), color);
    }
    const sk = panel(sell ? `What ${the(D.name)} sells, and to whom, ${now}` : `What ${the(D.name)} buys, and from whom, ${now}`, `${src}; $ billions`, { chartCls: 'sk' });
    const first = years[0], F0 = D.years[first][dir], T0 = tot(D.years[first], dir), sh0 = (k) => (F0[k] ? (sum(F0[k]) / T0) * 100 : null);
    const moved = ps.filter((k) => sh0(k) != null).map((k) => ({ k, d: (sum(S[k]) / T1) * 100 - sh0(k) })).sort((a, b) => b.d - a.d);
    box.replaceChildren(tiles,
      h('ul', { class: 'insights' },
        h('li', {}, `${the(D.name).replace(/^t/, 'T')} ${sell ? 'sold most to' : 'bought most from'} ${list(ps.slice(0, 3).map((k) => `${the(N[k])} (${pc((sum(S[k]) / T1) * 100)})`))} in ${now}. ${G[gi[0]][1]} ${sell ? 'was the largest export' : 'was the largest import'}, at ${pc((g[gi[0]] / T1) * 100)}, then ${G[gi[1]][1].toLowerCase()} at ${pc((g[gi[1]] / T1) * 100)}.`),
        !C && year !== first && moved.length > 1 ? h('li', {}, `Since ${first}, ${the(N[moved[0].k])} gained the most share (${moved[0].d >= 0 ? '+' : '−'}${Math.abs(moved[0].d).toFixed(1)} pts) and ${the(N[moved[moved.length - 1].k])} lost the most (${moved[moved.length - 1].d >= 0 ? '+' : '−'}${Math.abs(moved[moved.length - 1].d).toFixed(1)} pts), among today's 20 largest partners.`) : null),
      panels(1, sk.node));
    sankey(sk.body, { nodes, links, fmt: (v) => `$${v >= 10 ? v.toFixed(0) : v.toFixed(1)}B`, label: `${D.name} ${sell ? 'exports' : 'imports'} by product and partner, ${now}` });
    const prevS = P?.[dir];
    box.append(...section(sell ? 'Largest customers' : 'Largest suppliers', `${now}. The main product is the largest of ${G.length} product groups.`, table([
      { label: 'Country', get: (k) => (ids.includes(k) ? h('a', { href: `#worldtrade?s=goods&c=${k}${sell ? '' : '&d=imp'}` }, N[k]) : N[k]) }, { label: 'Value', num: true, get: (k) => bn(sum(S[k])) }, { label: 'Share', num: true, get: (k) => pc((sum(S[k]) / T1) * 100, 1) },
      { label: `On ${was}`, num: true, get: (k) => (prevS?.[k] ? sg((sum(S[k]) / sum(prevS[k]) - 1) * 100) : 'n/a'), tone: (k) => (prevS?.[k] ? (sum(S[k]) > sum(prevS[k]) ? 'up' : 'down') : '') },
      { label: 'Main product', get: (k) => { const i = S[k].indexOf(Math.max(...S[k])); return `${G[i][1]} (${pc((S[k][i] / sum(S[k])) * 100)})`; } }], ps.slice(0, 15))));
    const t = (y) => Date.UTC(+y, 6, 1), COLS = ['var(--color-accent)', 'var(--series-1)', 'var(--color-ok)', 'var(--ind-info)', 'var(--ind-leis)'];
    box.append(...section('Over time', `${years[0]} to ${yN}, not adjusted for inflation.${C ? ' These lines use the yearly world figures, which run a little differently from the Census Bureau\'s.' : ''}`, chartGrid([
      { title: `${D.name}: exports and imports of goods, $ billions`, src: ix.source, freq: 'y', zero: true, yFmt: (v) => fmt.num(v), tipFmt: (v) => `$${fmt.num(v)}B`, series: [{ name: 'Exports', color: 'var(--color-accent)', points: years.map((y) => [t(y), tot(D.years[y], 'exp') / 1000]) }, { name: 'Imports', color: 'var(--series-1)', points: years.map((y) => [t(y), tot(D.years[y], 'imp') / 1000]) }] },
      { title: `Share of ${sell ? 'exports' : 'imports'}: today's largest partners, %`, src: ix.source, freq: 'y', zero: true, yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v, 1), series: ps.slice(0, 5).map((k, i) => ({ name: N[k], color: COLS[i], points: years.filter((y) => D.years[y][dir][k]).map((y) => [t(y), (sum(D.years[y][dir][k]) / tot(D.years[y], dir)) * 100]) })) }], null).node));
  }
  // Exports and imports together: suppliers, product groups, the country, product groups, customers; then each partner's total and balance.
  function both(D, { Y, P, now, was, src }) {
    const C = !years.includes(year), v = (Q, d, k) => (Q?.[d]?.[k] ? sum(Q[d][k]) : 0), two = (Q, k) => v(Q, 'exp', k) + v(Q, 'imp', k), bal = (Q, k) => v(Q, 'exp', k) - v(Q, 'imp', k);
    const X = tot(Y, 'exp'), M = tot(Y, 'imp'), T = X + M, PX = P && tot(P, 'exp'), PM = P && tot(P, 'imp'), Name = the(D.name).replace(/^t/, 'T'), sbn = (x) => (x < 0 ? `−${bn(-x)}` : `+${bn(x)}`);
    const ps = [...new Set([...Object.keys(Y.exp), ...Object.keys(Y.imp)])].filter((k) => k !== '_').sort((a, b) => two(Y, b) - two(Y, a)).slice(0, 20);
    const cell = (label, a, b) => readingCell({ label, value: bn(a), delta: b ? a - b : null, deltaText: b ? `${sg((a / b - 1) * 100)} on ${was}` : null, when: now });
    const tiles = panels(4, cell(`${D.name}: exports plus imports`, T, P && PX + PM), cell('Goods sold abroad', X, PX), cell('Goods bought abroad', M, PM),
      readingCell({ label: X >= M ? 'Goods surplus' : 'Goods deficit', value: bn(Math.abs(X - M)), deltaText: P ? `${bn(Math.abs(PX - PM))} ${PX >= PM ? 'surplus' : 'deficit'} in ${was}` : null, when: now }));

    // One scale for both halves, so the taller side is the larger one. A narrow screen has no room for the product columns.
    const slim = innerWidth < 640, nodes = [{ id: 'me', label: D.name, col: slim ? 1 : 2, color: 'var(--color-accent)', quiet: true, tip: `${D.name}: bought ${bn(M)}, sold ${bn(X)}` }], links = [];
    for (const d of ['imp', 'exp']) {
      const S = Y[d], buy = d === 'imp', T1 = buy ? M : X, link = (a, b, w, color) => links.push({ from: buy ? a : b, to: buy ? b : a, v: w / 1000, color });
      const show = Object.keys(S).filter((k) => k !== '_').sort((a, b) => sum(S[b]) - sum(S[a])).slice(0, 8), rest = Object.keys(S).filter((k) => !show.includes(k)), pcol = buy ? 0 : slim ? 2 : 4;
      nodes.push(...show.map((k) => ({ id: `${d}:${k}`, label: N[k], col: pcol, color: rc(k) })), { id: `${d}:rest`, label: 'All others', col: pcol, color: 'var(--color-rule-2)' });
      if (slim) { for (const k of show) link(`${d}:${k}`, 'me', sum(S[k]), rc(k)); link(`${d}:rest`, 'me', sum(rest.map((k) => sum(S[k]))), 'var(--color-rule-2)'); continue; }
      const g = G.map((_, i) => sum(Object.values(S).map((a) => a[i]))), order = g.map((_, i) => i).sort((a, b) => g[b] - g[a]), keep = order.filter((i) => g[i] / T1 > 0.05), small = order.filter((i) => !keep.includes(i));
      for (const [id, is, label, color] of [...keep.map((i) => [`${d}g${i}`, [i], G[i][1], GC[i]]), ...(small.length ? [[`${d}gx`, small, 'Everything else', 'var(--color-rule-2)']] : [])]) {
        nodes.push({ id, label: SHORT[label] || label, col: buy ? 1 : 3, color, bare: true });
        link(id, 'me', sum(is.map((i) => g[i])), color);
        for (const k of show) link(`${d}:${k}`, id, sum(is.map((i) => S[k][i])), color);
        link(`${d}:rest`, id, sum(rest.map((k) => sum(is.map((i) => S[k][i])))), color);
      }
    }
    const sk = panel(`What ${the(D.name)} buys (left) and sells (right), ${now}`, `${src}; $ billions, both sides on one scale; hover for values`, { chartCls: 'sk' });
    const byBal = ps.slice().sort((a, b) => bal(Y, b) - bal(Y, a)), hi = byBal[0], lo = byBal[byBal.length - 1];
    const gb = G.map((x, i) => [x[1], sum(Object.values(Y.exp).map((a) => a[i])) - sum(Object.values(Y.imp).map((a) => a[i]))]).sort((a, b) => b[1] - a[1]), gp = gb[0], gn = gb[gb.length - 1];
    box.replaceChildren(tiles,
      h('ul', { class: 'insights' },
        h('li', {}, `${Name} traded most with ${list(ps.slice(0, 3).map((k) => `${the(N[k])} (${pc((two(Y, k) / T) * 100)})`))} in ${now}, counting exports and imports together.`),
        h('li', {}, [bal(Y, hi) > 0 ? `Its largest surplus was with ${the(N[hi])} (${bn(bal(Y, hi))})` : null, bal(Y, lo) < 0 ? `${bal(Y, hi) > 0 ? 'its' : 'Its'} largest deficit with ${the(N[lo])} (${bn(-bal(Y, lo))})` : null].filter(Boolean).join(' and ') + ', among its 20 largest partners.'),
        gp[1] > 0 && gn[1] < 0 ? h('li', {}, `By product, it earned the most from ${gp[0].toLowerCase()} (${bn(gp[1])} more sold than bought) and relied most on others for ${gn[0].toLowerCase()} (${bn(-gn[1])} more bought than sold).`) : null),
      panels(1, sk.node));
    sankey(sk.body, { nodes, links, fmt: (x) => `$${x >= 10 ? x.toFixed(0) : x.toFixed(1)}B`, label: `${D.name}: imports and exports by product and partner, ${now}`, firstLabels: true });
    const nm = (k) => (ids.includes(k) ? h('a', { href: `#worldtrade?s=goods&c=${k}&d=both` }, N[k]) : N[k]), tone = (x) => (x >= 0 ? 'up' : 'down');
    box.append(...section('Largest trading partners', `${now}, by exports plus imports. A plus sign means ${the(D.name)} sold more than it bought (all calculated from the source's figures).`, table([
      { label: 'Country', get: nm }, { label: 'Total', num: true, get: (k) => bn(two(Y, k)) }, { label: 'Share', num: true, get: (k) => pc((two(Y, k) / T) * 100, 1) }, { label: 'Sold to', num: true, get: (k) => bn(v(Y, 'exp', k)) }, { label: 'Bought from', num: true, get: (k) => bn(v(Y, 'imp', k)) },
      { label: 'Balance', num: true, get: (k) => sbn(bal(Y, k)), tone: (k) => tone(bal(Y, k)) }, { label: `Total on ${was}`, num: true, get: (k) => (two(P, k) ? sg((two(Y, k) / two(P, k) - 1) * 100) : 'n/a'), tone: (k) => (two(P, k) ? tone(two(Y, k) - two(P, k)) : '') }], ps)),
      C ? note('Census Bureau figures: exports at the port of departure, imports before shipping and duties, by the country goods came from. "Instruments, furniture and other" includes goods returned to the US and small parcels.') : note('Balances with single partners can differ a lot from a country\'s own figures, because many buyers record where goods were made, not where they were shipped from. ', D.iso === 'USA' ? h('span', {}, 'Mexico and Canada do not count goods the US only passes on, so the US deficit with each looks larger here than in the Census Bureau\'s figures, which are under ', h('a', { href: '#external' }, 'Balance of payments and trade'), '.') : ''));
    const t = (y) => Date.UTC(+y, 6, 1), COLS = ['var(--color-accent)', 'var(--series-1)', 'var(--color-ok)', 'var(--ind-info)', 'var(--ind-leis)'], at = (y, d) => tot(D.years[y], d) / 1000;
    box.append(...section('Over time', `${years[0]} to ${yN}, not adjusted for inflation.${C ? ' These lines use the yearly world figures, which run a little differently from the Census Bureau\'s.' : ''}`, chartGrid([
      { title: `${D.name}: exports plus imports, and the balance, $ billions`, src: ix.source, freq: 'y', zero: true, yFmt: (x) => fmt.num(x), tipFmt: (x) => `${x < 0 ? '−' : ''}$${fmt.num(Math.abs(x))}B`, series: [{ name: 'Exports plus imports', color: 'var(--color-accent)', points: years.map((y) => [t(y), at(y, 'exp') + at(y, 'imp')]) }, { name: 'Balance', color: 'var(--series-1)', points: years.map((y) => [t(y), at(y, 'exp') - at(y, 'imp')]) }] },
      { title: 'Share of all goods trade: today\'s largest partners, %', src: ix.source, freq: 'y', zero: true, yFmt: (x) => `${x.toFixed(0)}%`, tipFmt: (x) => pc(x, 1), series: ps.slice(0, 5).map((k, i) => ({ name: N[k], color: COLS[i], points: years.filter((y) => D.years[y].exp[k] && D.years[y].imp[k]).map((y) => [t(y), (two(D.years[y], k) / (tot(D.years[y], 'exp') + tot(D.years[y], 'imp'))) * 100]) })) }], null).node));
  }
  await draw();
  root.append(note(`Source: ${ix.source}, under the Etalab Open Licence 2.0. BACI matches what the seller and the buyer each reported to customs, removes shipping costs from import values and settles the difference, so totals differ a little from each country's own figures. Services are not included. Goods that pass through a port on the way, for example Hong Kong, Singapore or the Netherlands, can be counted there. ${yN} is the latest year and some countries are still incomplete. For US trade month by month see `, h('a', { href: '#external' }, 'Balance of payments and trade'), '.'));
}
