// Every indicator on the site, for the Overlay lab. A page is drawn off screen and its charts say what they hold: the series, their
// names, units and history. Charts are not listed by hand, so a new page or a new country is offered as soon as it is in the menu.
// Figures a page shows one at a time (a trade partner, a country, an industry) come from the page's own data file: see MORE.
import { h, tap } from './charts.js';
import { load, S, T, fmt } from './data.js';

const SKIP = new Set(['overlay', 'guide', 'sources', 'overview', 'outlook', 'econhome', 'usmarkets', 'globalmarkets', 'industries']); // tools, forecasts, and overviews that repeat other pages
const skip = (v) => SKIP.has(v) || /-(home|markets|industries)$/.test(v);
const LONG = { 'nav-us': ['US', 'history.json'], 'nav-uk': ['UK', 'uk_history.json'], 'nav-in': ['IN', 'in_history.json'], 'nav-de': ['DE', 'de_history.json'] }; // the longer histories the case studies use

// ---- formats ----
const n = (d) => (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const P = (d) => (v) => `${n(d)(v)}%`;
const cash = (cur, d, unit) => (v) => `${v < 0 ? '−' : ''}${cur}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}${unit}`;
const usd = cash('$', 1, 'B');
// a unit given in words, as in the data files' own notes on each series
function byUnit(u = '') {
  if (/^%/.test(u)) return P(2);
  const m = /^([$£₹€¥]) ?(thousand|million|billion|bn|trillion)/.exec(u); // money in the unit it is stored in, shown in thousands, millions, billions or trillions
  if (m) {
    const x = { thousand: 1e3, million: 1e6, billion: 1e9, bn: 1e9, trillion: 1e12 }[m[2]];
    return (v) => { const a = Math.abs(v * x), [k, s] = a >= 1e12 ? [1e12, 'T'] : a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : [1e3, 'K']; return `${v < 0 ? '−' : ''}${m[1]}${(a / k).toFixed(a / k < 10 ? 2 : a / k < 100 ? 1 : 0)}${s}`; };
  }
  if (/^[$£₹€¥]/.test(u)) return (v) => `${v < 0 ? '−' : ''}${u[0]}${Math.abs(v) < 100 ? Math.abs(v).toFixed(2) : fmt.num(Math.abs(v))}`;
  return (v) => (Math.abs(v) < 100 ? n(2)(v) : fmt.num(v));
}

// ---- years to points ----
const yr = (o, get = (x) => x, m = 6) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y.slice(0, 4), m, 1), get(o[y])]).filter((p) => p[1] != null && Number.isFinite(p[1]));
const fy = (o, get) => yr(o, get, 9); // a financial year from April: the middle of it
const same = (names) => names.map((x) => [x, x]);

// ---- what a page shows one at a time ----
// view.sub -> [{ chart, f, freq, codes: [[code, name]], hist(code) }]
const world = async () => {
  const w = await load('world.json'), codes = Object.entries(w.names);
  const M = [['size', 'Size of the economy, $ trillions', (v) => `$${(v / 1000).toFixed(2)}T`], ['growth', 'Real GDP growth, % a year', P(1)], ['inflation', 'Inflation, yearly average', P(1)], ['unemployment', 'Unemployment rate', P(1)],
    ['balance', 'Government budget balance, % of GDP', P(1)], ['debt', 'Government debt, % of GDP', P(1)], ['current', 'Current account, % of GDP', P(1)]];
  return M.filter(([k]) => w.data[k]).map(([k, chart, f]) => ({ chart, f, freq: 'y', codes, hist: (c) => yr(w.data[k][c]) }));
};
const curve = (file, key, f) => async () => {
  const c = await load(file);
  return [{ chart: 'Government bond yield by maturity', f, freq: file.startsWith('in') ? 'm' : 'd', codes: c.tenors.map((t, i) => [i, `${t} year${t === 1 ? '' : 's'}`]), hist: (i) => c.dates.map((d, j) => [T(d), c[key][j][i]]).filter((p) => p[1] != null) }];
};
const partners = (names, get) => [['Goods exports to', 0], ['Goods imports from', 1], ['Goods trade balance with', 2]].map(([chart, i]) => ({ chart, f: usd, freq: 'y', codes: names, hist: (c) => get(c, (x) => (x ? (i === 2 ? x[0] - x[1] : x[i]) : null)) }));
const MORE = {
  'demographics.population': async () => demo(['pop', 'share', 'growth', 'density', 'dommig', 'intlmig']),
  'demographics.age': async () => demo(['medage', 'life', 'working', 'old', 'young', 'oadr', 'gfr', 'birthrate']),
  'demographics.income': async () => demo(['incR', 'inc', 'pov', 'lfpr']),
  'demographics.education': async () => demo(['ba', 'hs', 'urban']),
  'demographics.industries': async () => {
    const d = await load('demo.json'), N = (await load('states.json')).names, codes = Object.keys(d.emp).filter((c) => N[c]).map((c) => [c, N[c]]);
    return d.sectors.flatMap(([k, name]) => [{ chart: `Jobs in ${name.toLowerCase()}, thousands`, f: n(1), freq: 'y', codes, hist: (c) => yr(d.emp[c], (x) => x[k]) },
      { chart: `${name}: share of the state's jobs`, f: P(1), freq: 'y', codes, hist: (c) => yr(d.emp[c], (x) => (x[k] != null && x.total ? (x[k] / x.total) * 100 : null)) }]);
  },
  'states.finances': async () => {
    const s = await load('states.json'), { METRICS } = await import('./views/states.js'), codes = [['US', 'All states'], ...Object.entries(s.names)];
    return Object.entries(METRICS).map(([k, M]) => ({ chart: M.label, f: (v) => (/%/.test(M.label) ? P(1)(v) : M.f(v)), freq: 'y', codes, hist: (c) => yr(s.rows[c], (x) => x[k], 5) }));
  },
  'states.gdp': async () => {
    const s = await load('states.json'), codes = Object.entries(s.names), all = Object.fromEntries(s.years.map((y) => [y, codes.reduce((a, [c]) => a + (s.rows[c]?.[y]?.gsp || 0), 0)]));
    return [{ chart: 'State GDP', f: (v) => `$${fmt.num(v)}B`, freq: 'y', codes, hist: (c) => yr(s.rows[c], (x) => x.gsp) },
      { chart: 'Share of US GDP', f: P(2), freq: 'y', codes, hist: (c) => Object.keys(s.rows[c] || {}).sort().filter((y) => s.rows[c][y].gsp != null && all[y]).map((y) => [Date.UTC(+y, 6, 1), (s.rows[c][y].gsp / all[y]) * 100]) }];
  },
  'economy.industries': async () => {
    const g = await load('gdp_industry.json'), a = g.annual, codes = a.rows.map((r) => [r.line, r.name]), row = Object.fromEntries(a.rows.map((r) => [r.line, r]));
    const at = (k, x = 1) => (c) => (row[c][k] || []).map((v, i) => [Date.UTC(+a.periods[i], 6, 1), v == null ? null : v * x]).filter((p) => p[1] != null);
    return [{ chart: 'Output by industry', f: (v) => `$${fmt.num(v)}B`, freq: 'y', codes, hist: at('va', 1e-3) }, { chart: 'Share of GDP by industry', f: P(1), freq: 'y', codes, hist: at('share') },
      { chart: 'Real growth by industry', f: P(1), freq: 'y', codes, hist: at('growth') }, { chart: 'Contribution to GDP growth by industry, points', f: n(2), freq: 'y', codes, hist: at('contrib') }];
  },
  'sectormix._': async () => {
    const s = await load('sector_mix.json');
    return [['float', 'Market value of US listed companies by sector'], ['rev', 'Revenue of US listed companies by sector'], ['ni', 'Net income of US listed companies by sector']].map(([k, chart]) => ({ chart, f: (v) => `$${fmt.num(v)}B`, freq: 'y', codes: same(s.sectors), hist: (c) => yr(s.by_year, (x) => x[c]?.[k]) }));
  },
  'in-sectormix._': async () => {
    const s = await load('in_mix.json');
    return [['cap', 'Market value of listed Indian companies by sector'], ['rev', 'Revenue of listed Indian companies by sector'], ['ni', 'Net profit of listed Indian companies by sector']].map(([k, chart]) => ({ chart, f: (v) => `$${fmt.num(v)}B`, freq: 'y', codes: same(s.sectors), hist: (c) => s.years.map((y) => [Date.UTC(y, 0, 1), s.by_year[y][c][k]]) }));
  },
  'fiscal.mix': async () => {
    const m = (await load('fiscal.json')).mix;
    return [['rev', 'Federal revenue by source, fiscal years'], ['out', 'Federal spending by purpose, fiscal years']].map(([k, chart]) => ({ chart, f: (v) => `$${fmt.num(v)}B`, freq: 'y', codes: m[k].labels.map((x, i) => [i, x]), hist: (i) => m.cols.map((c, j) => [Date.UTC(c.fy, 2, 31), c.partial ? null : m[k].vals[j][i]]).filter((p) => p[1] != null) }));
  },
  'external.trade': async () => {
    const t = await load('trade.json'), nm = Object.fromEntries([...t.partners.ytd.rows, ...t.partners.full.rows]);
    return partners(Object.entries(nm).filter(([c]) => Object.values(t.history).some((y) => y[c])), (c, g) => yr(t.history, (x) => g(x[c])));
  },
  'uk-external.trade': async () => {
    const t = await load('uk_trade.json');
    const M = partners(Object.entries(t.names), (c, g) => yr(t.annual[c], g)).map((x) => ({ ...x, f: cash('£', 1, 'B'), hist: (c) => x.hist(c).map(([a, v]) => [a, v / 1000]) }));
    return [...M, ...[['x', 'Exports by product, a month'], ['m', 'Imports by product, a month']].map(([k, chart]) => ({ chart, f: cash('£', 2, 'B'), freq: 'm', codes: t.products.map((p, i) => [i, p.name]), hist: (i) => t.products[i][k].map(([d, v]) => [T(d), v / 1000]) }))];
  },
  'in-external.trade': async () => {
    const t = await load('in_trade.json');
    const M = partners(same(Object.keys(t.partners)), (c, g) => fy(t.partners[c], g)).map((x) => ({ ...x, hist: (c) => x.hist(c).map(([a, v]) => [a, v / 1000]) }));
    return [...M, ...[['x', 'Exports by product, a financial year'], ['m', 'Imports by product, a financial year']].map(([k, chart]) => ({ chart, f: usd, freq: 'y', codes: same(Object.keys(t.goods[k])), hist: (c) => fy(t.goods[k][c], (v) => v / 1000) }))];
  },
  'uk-fiscal.mix': async () => {
    const p = await load('uk_public.json'), B = cash('£', 1, 'B');
    return [{ chart: 'Receipts by tax, financial years', f: B, freq: 'y', codes: same(Object.keys(p.receipts)), hist: (c) => fy(p.receipts[c]) },
      { chart: 'Public spending by purpose, financial years', f: B, freq: 'y', codes: Object.keys(p.spend.rows).map((c) => [c, c.replace('of which: ', '')]), hist: (c) => p.spend.years.map((y, i) => [Date.UTC(+y.slice(0, 4), 9, 1), p.spend.rows[c][i]]).filter((q) => q[1] != null) }];
  },
  'in-fiscal.mix': async () => {
    const H = (await load('in_public.json')).hist;
    const N = { tax: 'Tax revenue', income: 'Income tax', corporate: 'Corporation tax', excise: 'Excise duty', customs: 'Customs duty', gst: 'Goods and services tax', nontax: 'Revenue other than tax', receipts: 'Total receipts', interest: 'Interest payments', subsidies: 'Subsidies', capex: 'Capital spending', spending: 'Total spending', deficit: 'Fiscal deficit' };
    return [{ chart: 'Central government accounts, financial years', f: (v) => `₹${(v / 1000).toFixed(2)}T`, freq: 'y', codes: Object.entries(N).filter(([k]) => H[k]), hist: (c) => fy(H[c]) }];
  },
  'uk-rates.yields': curve('uk_curve.json', 'nominal', P(2)),
  'de-rates.yields': curve('de_curve.json', 'nominal', P(2)),
  'in-rates.yields': curve('in_curve.json', 'yields', P(2)),
  'banking.ib': async () => {
    const b = (await load('bankmix.json')).groups, codes = Object.entries(b).map(([k, x]) => [k, x.name]), at = (g) => (c) => b[c].v.map((x) => [Date.UTC(x[0], 6, 1), g(x)]);
    return [{ chart: 'Net interest income by banking group', f: usd, freq: 'y', codes, hist: at((x) => x[1] / 1000) }, { chart: 'Noninterest income by banking group', f: usd, freq: 'y', codes, hist: at((x) => x[2] / 1000) }];
  },
  'markets.world': async () => {
    const m = await load('markets.json');
    return [{ chart: 'Indexes, metals, energy, grains and currencies, daily', f: byUnit(), freq: 'd', codes: Object.entries(m.meta).map(([k, x]) => [k, x.name]), hist: (c) => S(m, c) }];
  },
  'markets.risk': async () => {
    const c = await load('crp.json'), codes = same(Object.keys(c.countries));
    return [['Country risk premium', 1], ['Equity risk premium', 2], ['Default spread', 3]].map(([chart, i]) => ({ chart, i, codes, f: P(2), freq: 'y', hist: (k) => c.countries[k].map((x, j) => [T(c.dates[j]), x?.[i] ?? null]).filter((p) => p[1] != null) }));
  },
  'worldtrade.transport': async () => {
    const c = await load('transport-chokes.json'), codes = Object.entries(c.c).map(([k, x]) => [k, x.name]);
    return [{ chart: 'Ships a week through each strait or canal', f: n(0), freq: 'd', codes, hist: (k) => c.weeks.map((w, i) => [T(w), c.c[k].n.reduce((a, x) => a + (x[i] || 0), 0)]) },
      ...c.types.map((t, j) => ({ chart: `${{ container: 'Container ships', dry_bulk: 'Dry bulk carriers', general_cargo: 'General cargo ships', roro: 'Vehicle carriers', tanker: 'Tankers' }[t] || t} a week through each strait or canal`, f: n(0), freq: 'd', codes, hist: (k) => c.weeks.map((w, i) => [T(w), c.c[k].n[j][i]]) }))];
  },
};
async function demo(keys) {
  const [d, s, { METRICS }] = await Promise.all([load('demo.json'), load('states.json'), import('./views/demographics.js')]);
  const pop = d.metrics.pop, codes = [['US', 'United States'], ...Object.entries(s.names)];
  return keys.map((k) => ({ chart: METRICS[k].label, f: METRICS[k].f, freq: 'y', codes: k === 'share' ? codes.slice(1) : codes,
    hist: (c) => (k === 'share' ? Object.keys(pop[c] || {}).sort().filter((y) => pop.US?.[y]).map((y) => [Date.UTC(+y, 6, 1), (pop[c][y] / pop.US[y]) * 100]) : yr(d.metrics[k]?.[c])) }));
}

// ---- the pages in the left-hand menu, by place: [{ id, name, pages: [{ view, sub, label }] }] ----
export function places(views) {
  const out = [];
  for (const li of document.querySelectorAll('.sidebar .nav-main')) {
    const id = li.querySelector('ol').id, pages = [];
    if (id === 'nav-us') pages.push({ view: 'key', sub: 'US', label: 'Key US series since 2015' });
    for (const a of li.querySelectorAll('ol a')) {
      const [view, q] = a.getAttribute('href').slice(1).split('?'), sub = new URLSearchParams(q || '').get('s'), name = a.firstChild.textContent.trim();
      if (skip(view) || sub === 'stories' || !views[view]) continue;
      for (const [s, label] of sub ? [[sub, null]] : views[view].SUBS || [[null, null]]) if (!NONE.has(`${view}.${s}`)) pages.push({ view, sub: s, label: label ? `${name}: ${label}` : name });
    }
    if (id === 'nav-global') pages.unshift({ view: 'imf', sub: 'world', label: 'Major economies compared (IMF)' });
    if (LONG[id]) pages.push({ view: 'long', sub: LONG[id][0], label: 'Longer histories, used in the case studies' });
    if (pages.length) out.push({ id, name: li.querySelector('.nav-toggle').textContent.trim(), pages });
  }
  return out;
}
const NONE = new Set(['economy.fed', 'uk-economy.boe', 'in-economy.rbi', 'oilgas.map', 'oilgas.wells', 'rates.yields', 'fiscal.plan', 'uk-fiscal.plan', 'in-fiscal.plan', 'energy.curves', 'markets.longrun']); // central bank forecasts, maps, curves on one day and tables: no history of their own to draw

// a short stable code for a series, so a link to a chart stays short: FNV-1a of its chart, name and place
const code = (s) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193) >>> 0; return x.toString(36); };
export const idOf = (page, chart, name, place = '') => `${page}.${code(`${chart}|${name}|${place}`)}`;
export const pageOf = (id) => { if (!id.includes('.')) return { view: 'key', sub: 'US' }; const [view, sub] = id.split('.'); return { view, sub: sub === '_' ? null : sub }; };
const settle = () => new Promise((ok) => { let done = false; const once = () => { if (!done) { done = true; setTimeout(ok, 0); } }; requestAnimationFrame(() => requestAnimationFrame(once)); setTimeout(once, 400); }); // some charts are drawn a frame later

const cache = new Map();
let queue = Promise.resolve();

// the indicators on one page: [{ id, chart, name, place, f, freq, index, points() }]
export function indicators(views, view, sub) {
  const key = `${view}.${sub || '_'}`;
  if (!cache.has(key)) {
    const p = queue.then(() => read(views, view, sub, key));
    queue = p.catch(() => {}); // one page at a time: the charts all report to the same listener
    cache.set(key, p);
    p.catch(() => cache.delete(key)); // a page that failed to load can be tried again
  }
  return cache.get(key);
}

async function named(file, chart, own) { // files that name their own series
  const m = await load(file);
  return Object.keys(m.series).filter((id) => m.meta[id]).map((id) => ({ id: own ? id : idOf(chart, id, ''), chart: '', name: m.meta[id].t, src: m.meta[id].s, place: null, f: byUnit(m.meta[id].u), index: m.meta[id].u === 'index', points: () => S(m, id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function read(views, view, sub, key) {
  if (view === 'key') return named('macro.json', key, true);
  if (view === 'long') return named(Object.values(LONG).find(([c]) => c === sub)[1], key, false);
  let reading = true;
  const out = [], seen = new Set(), at = location.hash.split('?')[0], now = Date.now();
  const add = (chart, name, points, f, freq, place = null) => {
    const id = idOf(key, chart, name, place || '');
    if (!chart || !name || seen.has(id) || points().filter((q) => q[1] != null && q[0] <= now).length < 3) return;
    seen.add(id); out.push({ id, chart, name, place, f, freq, points });
  };
  const all = (x) => { for (const [c, place] of x.codes) add(x.chart, x.chart, () => x.hist(c) || [], x.f, x.freq, place); };
  if (view !== 'imf') {
    tap.on = (kind, x) => {
      if (kind === 'places') { all(x); return; }
      const title = x.title || x.label;
      if (title === 'Combined chart' || title === 'Trade history' || title === 'Product history') return; // shown again under the partner or product by name
      for (const s of x.series || []) {
        if (s.ref || s.dash === 'ref') continue;
        add(title, s.name, () => s.points || [], s.fmt || (s.right ? x.y2Fmt : null) || x.tipFmt || x.yFmt, x.freq);
      }
    };
    try {
      await views[view].render(h('div'), new URLSearchParams(), { setParam: () => {}, sub, isCurrent: () => reading, views });
      await settle();
    } finally { tap.on = null; reading = false; }
    if (location.hash.split('?')[0] !== at) throw new Error('another page was opened while this one was being read');
  }
  const more = view === 'imf' ? world : MORE[key];
  if (more) for (const x of await more()) all(x);
  return out;
}
