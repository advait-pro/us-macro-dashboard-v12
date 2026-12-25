// Overlay lab: put any indicator on the site on one chart, rescale them to compare shapes, shift one in time and measure how they move together.
import { h, timeChart, legend } from '../charts.js';
import { yoy, change, fmt, startOf } from '../data.js';
import { viewHead, section, panel, panels, seg, control, select, note, readingCell } from '../ui.js';
import { indicators, places, idOf, pageOf } from '../indicators.js';
import { RANGES } from './common.js';

const COLORS = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)'];
const TX = [['lvl', 'Level'], ['yoy', '% on a year'], ['chg', 'Change']];
const MODES = [['index', 'Indexed to 100'], ['z', 'Z-score'], ['pct', '% change'], ['raw', 'Own units']];
const SPANS = [...RANGES, ['20Y', '20Y'], ['Max', 'All']];

// a series on a page, by the title of its chart and its name there
const at = (page, chart, name, tx = 'lvl') => [idOf(page, chart, name), tx];
const RATE = 'Policy rates: the largest economies, %', TEN = '10-year yields: the largest markets and India, %', CPI = 'Consumer prices, year over year';
// templates: [label, why, [[id, transform], ...], scale, range]
const WORLD_TEMPLATES = [
  ['Inflation in four countries', 'The 2022 surge was shared; how fast it faded was not.', [['CPIAUCSL', 'yoy'], at('uk-economy.inflation', CPI, 'CPI'), at('de-economy.inflation', CPI, 'All items'), at('in-economy.inflation', CPI, 'All prices')], 'raw', '10Y'],
  ['Central bank rates', 'Who raised first, who went furthest and who is cutting.', ['United States', 'United Kingdom', 'Euro area', 'India'].map((x) => at('markets.rates', RATE, x)), 'raw', '10Y'],
  ['10-year yields', 'Long-term borrowing costs tend to move together across markets.', ['United States', 'United Kingdom', 'Germany', 'India'].map((x) => at('markets.rates', TEN, x)), 'raw', '10Y'],
  ['Unemployment: US, UK and Germany', 'The same shocks hit each job market differently.', [['UNRATE', 'lvl'], at('uk-economy.labour', 'Unemployment rate', 'Unemployment, age 16 and over'), at('de-economy.labour', 'Unemployment rate', 'All ages')], 'raw', '10Y'],
  ['UK: gilt yields to mortgages to house prices', 'Fixed mortgage rates follow the five-year gilt; house prices respond later.', [at('uk-economy.housing', 'Mortgage rates and the five-year gilt', 'Five-year gilt'), at('uk-economy.housing', 'Mortgage rates and the five-year gilt', 'Five-year fix'), at('uk-economy.housing', 'House prices, year over year', 'UK average')], 'z', '10Y'],
  ['Germany: factory confidence and output', 'What factories say in surveys, against what they go on to make.', [at('de-economy.factories', 'Factory confidence', 'Balance of answers'), at('de-economy.factories', 'Factory output', 'All factories', 'yoy')], 'z', '20Y'],
  ['Germany: energy costs and chemicals output', 'Energy-hungry industries cut output when energy prices jumped.', [at('de-economy.inflation', 'Food and energy, year over year', 'Energy'), at('de-economy.factories', 'Industries that use the most energy', 'Chemicals')], 'z', '10Y'],
  ['India: food prices to inflation to the repo rate', 'Food is a large part of household spending, so it steers inflation and the Reserve Bank.', [at('in-economy.inflation', CPI, 'Food'), at('in-economy.inflation', CPI, 'All prices'), at('in-rates.history', 'Policy and market rates', 'Repo rate')], 'raw', '10Y'],
  ['India: crude oil and the rupee', 'India imports most of its oil, so a dearer barrel can weigh on the rupee.', [['DCOILBRENTEU', 'lvl'], at('markets.forex', 'USD/INR, Indian rupees per dollar', 'Rupees per dollar')], 'z', '10Y'],
  ['The dollar and gold', 'They often move in opposite directions, but not always.', [at('markets.forex', 'US dollar index (ICE)', 'Dollar index'), at('markets.forex', 'Gold, $ per troy ounce', 'Gold, front-month futures')], 'z', '10Y'],
];
const US_TEMPLATES = [
  ['Oil to inflation to the Fed', 'Crude feeds into headline inflation within months; the Fed reacts to inflation with a lag.', [['DCOILWTICO', 'yoy'], ['PCEPI', 'yoy'], ['DFEDTARU', 'lvl']], 'z'],
  ['10-year to mortgages to homes', 'Mortgage rates track the 10-year Treasury; higher rates cool home sales.', [['DGS10', 'lvl'], ['MORTGAGE30US', 'lvl'], ['HSN1F', 'lvl']], 'z'],
  ['Payrolls, unemployment and claims', 'Claims rise first, payroll growth slows, then unemployment climbs.', [['PAYEMS', 'chg'], ['UNRATE', 'lvl'], ['ICSA', 'lvl']], 'z'],
  ['The Phillips curve', 'A tight labour market tends to push wages up.', [['UNRATE', 'lvl'], ['CES0500000003', 'yoy']], 'z'],
  ['Gasoline and inflation expectations', 'Households\' inflation expectations move with prices at the pump.', [['GASREGW', 'lvl'], ['MICH', 'lvl']], 'z'],
  ['Yield curve and recessions', 'An inverted curve (10-year below 2-year) has preceded past recessions; unemployment rises later.', [['DGS10', 'lvl'], ['DGS2', 'lvl'], ['UNRATE', 'lvl']], 'raw'],
  ['Liquidity and credit spreads', 'More central-bank money in the system tends to go with tighter credit spreads.', [['WALCL', 'lvl'], ['BAMLH0A0HYM2', 'lvl']], 'z'],
  ['Used cars and core inflation', 'Used car prices drove core inflation in 2021 and show up in CPI quickly.', [['CUSR0000SETA02', 'yoy'], ['CPILFESL', 'yoy']], 'raw'],
  ['Dollar and crude', 'A stronger dollar often goes with weaker oil prices.', [['DTWEXBGS', 'lvl'], ['DCOILBRENTEU', 'lvl']], 'z'],
  ['Factory surveys and production', 'Regional Fed surveys lead industrial production by a few months.', [['GACDFSA066MSFRBPHI', 'lvl'], ['INDPRO', 'yoy']], 'z'],
];

// monthly averages, so series of different frequency can be compared
function monthly(pts) {
  const acc = new Map();
  for (const [t, v] of pts) {
    if (v == null) continue;
    const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    const a = acc.get(k) || [0, 0];
    a[0] += v; a[1] += 1; acc.set(k, a);
  }
  return [...acc.entries()].sort((a, b) => a[0] - b[0]).map(([k, [s, n]]) => [k, s / n]);
}
function shiftMonths(pts, n) {
  if (!n) return pts;
  return pts.map(([t, v]) => { const d = new Date(t); return [Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate()), v]; });
}
function corr(a, b) {
  const mb = new Map(b);
  const xs = [], ys = [];
  for (const [t, v] of a) if (mb.has(t)) { xs.push(v); ys.push(mb.get(t)); }
  const n = xs.length;
  if (n < 6) return { r: null, n };
  const mx = xs.reduce((p, q) => p + q, 0) / n, my = ys.reduce((p, q) => p + q, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return { r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : null, n };
}
// how many months apart the readings are: 1, 3 or 12
function step(pts) {
  const g = pts.slice(1).map((p, i) => (p[0] - pts[i][0]) / 864e5).sort((a, b) => a - b), m = g[g.length >> 1] || 30;
  return m > 200 ? 12 : m > 45 ? 3 : 1;
}
// the average of each quarter or calendar year, for comparing with a series that is only published that often; a part-filled one is left out
function every(pts, months, own) {
  if (months === 1) return pts;
  const acc = new Map();
  for (const [t, v] of pts) {
    const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / months) * months, 1), a = acc.get(k) || [0, 0];
    a[0] += v; a[1] += 1; acc.set(k, a);
  }
  return [...acc.entries()].filter(([, [, n]]) => n >= months / own).map(([k, [s, n]]) => [k, s / n]);
}
// % change on a year needs a figure above zero to start from
const yoyOf = (pts) => { const m = monthly(pts), low = new Set(m.filter((p) => p[1] <= 0).map((p) => { const d = new Date(p[0]); return Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), 1); })); return yoy(m).filter((p) => !low.has(p[0])); };
const unit = (f) => [1.234, 1234].map((v) => String(f?.(v) ?? '').replace(/[\d.,\s]/g, '').replace(/[KMBT]$/, 'n')).join('|'), same = (f, g) => unit(f) === unit(g); // the same unit, whatever the decimals

export async function render(root, params, { setParam, views, isCurrent }) {
  root.append(viewHead('Overlay lab', 'Put up to four indicators on one chart, from any country or market on this site. Rescale them to compare their shapes, shift one in time to see which moves first, and check how closely they move together. Start from a template or build your own.'));
  const P = places(views), all = P.flatMap((c) => c.pages.map((g) => ({ ...g, land: c })));
  const pageFor = (view, sub) => all.find((g) => g.view === view && (g.sub || null) === (sub || null));
  // a slot: { land, page, id, tx, it } where it = the indicator once its page has been read
  const EMPTY = () => ({ land: '', page: null, id: '', tx: 'lvl', it: null });
  const slot = ([id, tx]) => { const q = pageOf(id), g = pageFor(q.view, q.sub); return g ? { land: g.land.id, page: g, id, tx: TX.some(([k]) => k === tx) ? tx : 'lvl', it: null } : EMPTY(); };
  const four = (xs) => { const o = xs.slice(0, 4).map(slot); while (o.length < 4) o.push(EMPTY()); return o; };

  const FIRST = WORLD_TEMPLATES[0];
  const asked = (params.get('o') || '').split(',').filter(Boolean).map((x) => x.split(':'));
  let picks = four(asked.length ? asked : FIRST[2]);
  let mode = MODES.some(([k]) => k === params.get('mode')) ? params.get('mode') : (asked.length ? 'z' : FIRST[3]);
  let range = SPANS.some(([k]) => k === params.get('r')) ? params.get('r') : asked.length ? '10Y' : FIRST[4];
  let lag = Math.max(-24, Math.min(24, +params.get('lag') || 0));

  const save = () => {
    setParam('o', picks.filter((p) => p.id).map((p) => `${p.id}:${p.tx}`).join(','));
    setParam('mode', mode);
    setParam('lag', lag || null);
    setParam('r', range === '10Y' ? null : range);
  };

  const tiles = (xs) => h('div', { class: 'templates' }, xs.map(([lab, why, sers, md, r = '10Y']) => h('button', { type: 'button', class: 'tpl', title: why, onclick: () => {
    const to = innerWidth < 700 ? chartP.node : root;
    to.style.scrollMarginTop = '4.5rem';
    to.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    picks = four(sers); mode = md; range = r; lag = 0; save(); build();
  } }, h('b', {}, lab), h('span', {}, why))));

  const pickBox = h('div', { class: 'pickers' });
  const ctlBox = h('div', { class: 'controls' });
  const chartP = panel(' ', ' ');
  chartP.body.classList.add('tall');
  const legBox = h('div'), miss = h('p', { class: 'note', role: 'status' });
  chartP.head.after(legBox);
  const stats = h('div', { class: 'panels readings' });
  root.append(...section('Build your own', 'Choose a country or market, a page and an indicator, or search for it by name.', pickBox, miss, ctlBox), panels(1, chartP.node), stats,
    note('Z-score: how many standard deviations each series sits from its own average over the range, so series with different units share one scale. Indexed: each series set to 100 at the start of the range. Own units: a series in different units from the first gets the right-hand axis. For the correlation, readings are averaged to months, or to quarters or calendar years when one of the two is only published that often.'),
    ...section('Across countries', 'Each one is a relationship worth knowing. Select it, then change anything.', tiles(WORLD_TEMPLATES)),
    ...section('United States', '', tiles(US_TEMPLATES)));

  const landName = (s) => P.find((c) => c.id === s.land)?.name;
  const label = (s) => { // "Germany: Unemployment rate, all ages" or "Bavaria: GDP per person"
    const { chart, name, place } = s.it, where = place || landName(s);
    const what = !chart || chart === name ? name : place ? chart : `${chart}, ${name}`;
    if (where === 'Global markets') return !chart || chart === name ? name : `${name} (${chart.charAt(0).toLowerCase() === chart.charAt(0) || /^[A-Z]{2}/.test(chart) ? chart : chart.charAt(0).toLowerCase() + chart.slice(1)})`.replace(/, %\)$/, ')');
    return `${where}: ${what}`;
  };
  function series(s) {
    const p = s.it.points().filter((q) => q[1] != null && Number.isFinite(q[1]) && q[0] <= Date.now());
    return s.tx === 'yoy' ? yoyOf(p) : s.tx === 'chg' ? change(monthly(p)) : p;
  }
  const pc = (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;

  function draw() {
    const x0 = startOf(range), from = x0 ?? -Infinity;
    const raw = picks.map((s, i) => (s.it ? { s, tx: s.tx, i, pts: series(s), f: s.tx === 'yoy' ? pc : s.it.f || ((v) => fmt.num(v)) } : null)).filter(Boolean);
    const out = raw.map((q) => {
      let pts = q.i === 1 ? shiftMonths(q.pts, lag) : q.pts;
      pts = pts.filter((p) => p[0] >= from);
      if (mode !== 'raw' && pts.length) {
        const vs = pts.map((p) => p[1]), b = vs[0];
        if (mode === 'index') pts = b ? pts.map(([t, v]) => [t, (v / b) * 100]) : [];
        if (mode === 'pct') pts = b ? pts.map(([t, v]) => [t, (v / b - 1) * 100]) : [];
        if (mode === 'z') { const mu = vs.reduce((a, c) => a + c, 0) / vs.length; const sd = Math.sqrt(vs.reduce((a, c) => a + (c - mu) ** 2, 0) / vs.length) || 1; pts = pts.map(([t, v]) => [t, (v - mu) / sd]); }
      }
      const right = mode === 'raw' && q !== raw[0] && !same(q.f, raw[0].f);
      const txl = q.tx === 'lvl' ? '' : q.tx === 'yoy' ? ', change on a year' : ', change on the reading before';
      return { name: `${label(q.s)}${txl}${q.i === 1 && lag ? ` (shifted ${lag > 0 ? 'later' : 'earlier'} ${Math.abs(lag)} mo)` : ''}${right ? ' (right axis)' : ''}`, color: COLORS[q.i], points: pts, right, fmt: mode === 'raw' ? q.f : undefined, dots: pts.length < 6 };
    });
    chartP.head.querySelector('h3').textContent = out.length ? 'Your chart' : 'Pick an indicator';
    chartP.head.querySelector('.src').textContent = MODES.find(([k]) => k === mode)[1];
    legBox.replaceChildren(legend(out.map((s) => ({ name: s.name, color: s.color }))));
    const own = raw[0]?.f, y2 = out.find((s) => s.right)?.fmt;
    const yFmt = mode === 'z' ? (v) => `${v.toFixed(1)}σ` : mode === 'pct' ? (v) => `${v.toFixed(0)}%` : mode === 'index' ? (v) => v.toFixed(0) : own;
    timeChart(chartP.body, { series: out, x0: x0 ?? undefined, x1: Date.now(), yFmt, y2Fmt: y2, freq: raw.length && raw.every((q) => step(q.pts) === 12) ? 'y' : raw.length && raw.every((q) => step(q.pts) >= 3) ? 'q' : 'm', zero: mode === 'z' || mode === 'pct', label: 'Overlay' });
    const gone = out.filter((s) => !s.points.length);
    miss.textContent = gone.length ? `No figures in this range for ${gone.map((s) => s.name).join('; ')}. Try a longer range${mode === 'index' || mode === 'pct' ? ' or another scale' : ''}.` : '';
    miss.hidden = !gone.length;

    // statistics for the first two series
    const cells = [];
    if (out.length >= 2) {
      const sa = step(raw[0].pts), sb = step(raw[1].pts), k = Math.max(sa, sb), word1 = { 1: 'month', 3: 'quarter', 12: 'year' }[k];
      const cut = (p) => p.filter((q) => q[0] >= from), a = every(cut(monthly(raw[0].pts)), k, sa), b0 = monthly(raw[1].pts), moved = (m) => corr(a, every(cut(monthly(shiftMonths(b0, m))), k, sb));
      const c = moved(raw[1].i === 1 ? lag : 0);
      let best = { lag: 0, r: null };
      const far = k === 12 ? 36 : 18;
      for (let m = -far; m <= far; m += k) { const ck = moved(m); if (ck.r != null && (best.r == null || Math.abs(ck.r) > Math.abs(best.r))) best = { lag: m, r: ck.r }; }
      const word = (r) => (Math.abs(r) > 0.7 ? 'strong' : Math.abs(r) > 0.4 ? 'moderate' : 'weak');
      const dir = (r) => (r > 0 ? 'together' : 'in opposite directions');
      cells.push(readingCell({ label: 'Correlation, series 1 and 2', value: c.r == null ? 'n/a' : c.r.toFixed(2).replace('-', '−'), deltaText: c.r == null ? 'not enough overlap' : `${word(c.r)}: they move ${dir(c.r)}`, when: `${c.n} ${word1}${c.n === 1 ? '' : 's'}${lag && raw[1].i === 1 ? `, series 2 shifted ${lag} mo` : ''}` }));
      cells.push(readingCell({ label: 'Strongest lead or lag', value: best.r == null ? 'n/a' : `${best.lag > 0 ? '+' : best.lag < 0 ? '−' : ''}${Math.abs(best.lag)} mo`, deltaText: best.r == null ? '' : best.lag === 0 ? 'strongest with no shift' : `series 2 ${best.lag > 0 ? 'shifted later' : 'shifted earlier'} by ${Math.abs(best.lag)} month${Math.abs(best.lag) === 1 ? '' : 's'} gives r = ${best.r.toFixed(2).replace('-', '−')}`, when: `searching shifts of up to ${far} months` }));
      raw.slice(0, 2).forEach((q, i) => { const p = cut(q.pts), a0 = p[0], z = p[p.length - 1];
        cells.push(readingCell({ label: `Series ${i + 1}: start to end of the range`, value: p.length < 2 ? 'n/a' : q.f(z[1]), when: p.length < 2 ? '' : `from ${q.f(a0[1])} in ${fmt.month(a0[0])} to ${fmt.month(z[0])}` })); });
    }
    stats.replaceChildren(...cells);
    stats.hidden = !cells.length;
  }

  // ---- search: reads every page once, the first time it is used ----
  let index = null, done = 0;
  const readAll = () => { index ||= []; if (readAll.on) return; readAll.on = true;
    (async () => { for (const g of all) { if (!isCurrent()) return; try { for (const it of await indicators(views, g.view, g.sub)) index.push({ g, it, text: ` ${g.land.name} ${g.label} ${it.chart} ${it.name} ${it.place || ''} `.toLowerCase().replace(/[^a-z0-9$%&+*]+/g, ' ') }); } catch (e) { console.error(g.view, g.sub, e); } done += 1; pickBox.dispatchEvent(new CustomEvent('more')); } })(); };
  function find(q) {
    const ws = q.toLowerCase().split(/[^a-z0-9$%&+*]+/).filter(Boolean);
    if (!ws.length) return [];
    const hit = index.filter((x) => ws.every((w) => x.text.includes(w.length < 3 ? ` ${w} ` : ` ${w}`)));
    const score = (x) => { const own = ` ${x.it.chart} ${x.it.name} ${x.it.place || ''}`.toLowerCase(); return ws.filter((w) => own.includes(w)).length * 10 - own.length / 50 - (x.it.place ? 3 : 0); };
    return hit.map((x) => [score(x), x]).sort((a, b) => b[0] - a[0]).map(([, x]) => x);
  }
  function searchBox(s, i) {
    const list = h('ul', { class: 'pick-found', hidden: true }), say = h('p', { class: 'pick-say', role: 'status', hidden: true });
    const box = h('input', { type: 'search', placeholder: 'Search by name', 'aria-label': `Search for series ${i + 1}`, autocomplete: 'off' });
    const show = () => {
      const q = box.value.trim(); list.hidden = say.hidden = !q;
      if (!q) return;
      readAll();
      const r = find(q), left = all.length - done;
      say.textContent = `${r.length ? `${r.length > 30 ? `30 of ${r.length.toLocaleString('en-US')}` : r.length} found` : left ? 'Searching' : 'Nothing found. Try fewer or different words.'}${left ? `, ${left} pages still to read` : ''}`;
      list.replaceChildren(...r.slice(0, 30).map(({ g, it }) => h('li', {}, h('button', { type: 'button', onclick: () => { picks[i] = { land: g.land.id, page: g, id: it.id, tx: it.index ? 'yoy' : 'lvl', it }; save(); build(); } },
        h('b', {}, it.place && it.place !== it.name ? `${it.place}: ${it.chart}` : !it.chart || it.chart === it.name ? it.name : `${it.chart}: ${it.name}`), h('span', {}, `${g.land.name}, ${g.label}`)))));
    };
    box.addEventListener('focus', readAll); box.addEventListener('input', show);
    pickBox.addEventListener('more', () => { if (box.isConnected && box.value.trim()) show(); });
    return h('div', { class: 'pick-search' }, box, say, list);
  }

  // ---- one card for each series ----
  function card(s, i) {
    const box = h('div', { class: 'picker', style: `--pick:${COLORS[i]}` });
    const fill = async () => {
      const head = h('div', { class: 'pick-head' }, h('span', { class: 'pick-n' }, `Series ${i + 1}${i === 1 ? ' (can be shifted)' : ''}`), s.land ? h('button', { type: 'button', class: 'pick-x', 'aria-label': `Remove series ${i + 1}`, onclick: () => { picks[i] = EMPTY(); save(); build(); } }, 'Remove') : null);
      const land = select([['', 'Country or market'], ...P.map((c) => [c.id, c.name])], s.land, (v) => { picks[i] = { ...EMPTY(), land: v }; save(); build(); }, `Series ${i + 1}: country or market`);
      const kids = [head, searchBox(s, i), land];
      if (s.land) {
        const c = P.find((x) => x.id === s.land);
        kids.push(select([['', 'Page'], ...c.pages.map((g, j) => [String(j), g.label])], s.page ? String(c.pages.findIndex((g) => g.view === s.page.view && g.sub === s.page.sub)) : '', (v) => { picks[i] = { ...EMPTY(), land: s.land, page: v === '' ? null : c.pages[+v] }; save(); build(); }, `Series ${i + 1}: page`));
      }
      box.replaceChildren(...kids);
      if (!s.page) return;
      const wait = h('p', { class: 'pick-say', role: 'status' }, 'Reading the page');
      box.append(wait);
      let L;
      try { L = await indicators(views, s.page.view, s.page.sub); } catch (e) { wait.textContent = 'This page could not be read. Choose it again to retry.'; return; }
      if (picks[i] !== s) return;
      wait.remove();
      // grouped by chart; a measure shown for many places is one entry, with the place chosen next to it
      const groups = new Map();
      for (const it of L) { const g = it.place ? 'By place, partner or sector' : it.chart; if (!groups.has(g)) groups.set(g, new Map()); const k = it.place ? it.chart : it.id; if (!groups.get(g).has(k)) groups.get(g).set(k, it); }
      const cur = s.it, val = (it) => (it.place ? `~${it.chart}` : it.id);
      const pickIt = (it) => { picks[i] = { ...s, id: it.id, it, tx: it.index && !s.id ? 'yoy' : s.tx }; save(); build(); };
      const sel = h('select', { 'aria-label': `Series ${i + 1}: indicator`, onchange: (e) => { const v = e.target.value; if (!v) return; const m = v[0] === '~' ? L.filter((x) => x.place && x.chart === v.slice(1)) : L.filter((x) => x.id === v); pickIt(m.find((x) => x.place === cur?.place) || m[0]); } },
        h('option', { value: '', selected: !cur }, 'Indicator'),
        [...groups].map(([g, xs]) => { const o = [...xs.values()].map((it) => h('option', { value: val(it), selected: !!cur && val(it) === val(cur) }, it.place ? it.chart : it.name)); return g ? h('optgroup', { label: g }, o) : o; }).flat());
      box.append(sel);
      if (cur?.place) box.append(select(L.filter((x) => x.place && x.chart === cur.chart).map((x) => [x.id, x.place]), cur.id, (v) => pickIt(L.find((x) => x.id === v)), `Series ${i + 1}: place, partner or sector`));
      if (cur) box.append(seg(TX, s.tx, (v) => { s.tx = v; save(); draw(); }, `Series ${i + 1}: show as`));
    };
    fill();
    return box;
  }

  let turn = 0;
  async function build() {
    const me = ++turn, need = picks.filter((s) => s.id && !s.it);
    await Promise.all(need.map(async (s) => { try { s.it = (await indicators(views, s.page.view, s.page.sub)).find((x) => x.id === s.id) || null; } catch (e) { console.error(e); } }));
    if (me !== turn || !isCurrent()) return;
    const lost = need.filter((s) => !s.it).length;
    for (const s of picks) if (!s.it) s.id = '';
    pickBox.replaceChildren(...picks.map(card));
    const lagIn = h('input', { type: 'range', min: -24, max: 24, step: 1, value: lag, 'aria-label': 'Shift series 2 in months' });
    const say = () => `${lag > 0 ? '+' : lag < 0 ? '−' : ''}${Math.abs(lag)} mo`, lagOut = h('span', { class: 'measured' }, say());
    lagIn.addEventListener('input', () => { lag = +lagIn.value; lagOut.textContent = say(); save(); draw(); });
    ctlBox.replaceChildren(
      control('Scale', seg(MODES, mode, (v) => { mode = v; save(); draw(); }, 'Scale')),
      control('Range', seg(SPANS, range, (v) => { range = v; save(); draw(); }, 'Range')),
      h('label', { class: 'control' }, 'Shift series 2', lagIn, lagOut));
    draw();
    if (lost) { miss.hidden = false; miss.textContent = `${lost === 1 ? 'One indicator' : `${lost} indicators`} in this link could not be found and ${lost === 1 ? 'was' : 'were'} left out. ${miss.textContent}`; }
  }
  await build();
}
