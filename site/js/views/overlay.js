// Overlay lab: put any series on one chart, rescale them to compare shapes, shift one in time and measure how they move together.
import { h, timeChart, legend } from '../charts.js';
import { load, S, yoy, change, fmt, startOf, T } from '../data.js';
import { viewHead, section, failed, panel, panels, seg, control, select, note, readingCell } from '../ui.js';
import { RANGES } from './common.js';

const COLORS = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)'];
const TX = [['lvl', 'Level'], ['yoy', 'Year-over-year %'], ['chg', 'Change']];
const MODES = [['index', 'Indexed to 100'], ['z', 'Z-score'], ['pct', '% change from start'], ['raw', 'Raw values']];

// templates: [label, why, [[id, transform], ...], months the 2nd series is shifted]
const TEMPLATES = [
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
  return { r: sxy / Math.sqrt(sxx * syy), n };
}

export async function render(root, params, { setParam }) {
  root.append(viewHead('Overlay lab', 'Put up to four series on one chart. Rescale them to compare their shapes, shift one in time to see which moves first, and check how closely they move together. Start from a template or build your own.'));
  let m;
  try { m = await load('macro.json'); } catch (e) { root.append(failed('Data', e)); return; }
  const ids = Object.keys(m.series).filter((id) => m.meta[id]).sort((a, b) => m.meta[a].t.localeCompare(m.meta[b].t));
  const opts = [['', 'None'], ...ids.map((id) => [id, m.meta[id].t])];

  const parse = (str) => (str || '').split(',').filter(Boolean).map((x) => x.split(':')).filter(([id]) => m.series[id]).slice(0, 4);
  let picks = parse(params.get('o'));
  if (!picks.length) picks = TEMPLATES[0][2].map((x) => [...x]);
  while (picks.length < 4) picks.push(['', 'lvl']);
  let mode = MODES.some(([k]) => k === params.get('mode')) ? params.get('mode') : (params.get('o') ? 'z' : TEMPLATES[0][3]);
  let range = RANGES.some(([k]) => k === params.get('r')) ? params.get('r') : '10Y';
  let lag = Math.max(-24, Math.min(24, +params.get('lag') || 0));

  const save = () => {
    setParam('o', picks.filter(([id]) => id).map((p) => p.join(':')).join(','));
    setParam('mode', mode);
    setParam('lag', lag || null);
    setParam('r', range === '10Y' ? null : range);
  };

  // templates
  const tplBox = h('div', { class: 'templates' }, TEMPLATES.map(([lab, why, sers, md]) => h('button', { type: 'button', class: 'tpl', title: why, onclick: () => {
    picks = sers.map((x) => [...x]); while (picks.length < 4) picks.push(['', 'lvl']);
    mode = md; lag = 0; save(); build();
  } }, h('b', {}, lab), h('span', {}, why))));

  const pickBox = h('div', { class: 'pickers' });
  const ctlBox = h('div', { class: 'controls' });
  const chartP = panel(' ', ' ');
  chartP.body.classList.add('tall');
  const legBox = h('div');
  chartP.head.after(legBox);
  const stats = h('div', { class: 'panels readings' });
  root.append(...section('Templates', 'Each one is a relationship worth knowing. Click to load it, then change anything.', tplBox),
    ...section('Build your own', '', pickBox, ctlBox), panels(1, chartP.node), stats,
    note('Z-score: how many standard deviations each series sits from its own average over the range, so series with different units share one scale. Indexed: each series set to 100 at the start of the range. Series are averaged to months before correlations are measured.'));

  function series(id, tx) {
    let p = S(m, id);
    if (tx === 'yoy') p = yoy(monthly(p));
    if (tx === 'chg') p = change(monthly(p));
    return p;
  }

  function draw() {
    const x0 = startOf(range);
    const raw = picks.map(([id, tx], i) => (id ? { id, tx, i, pts: series(id, tx) } : null)).filter(Boolean);
    const out = raw.map((s) => {
      let pts = s.i === 1 ? shiftMonths(s.pts, lag) : s.pts;
      pts = pts.filter((p) => p[0] >= x0 && p[1] != null);
      if (mode !== 'raw' && pts.length) {
        const vs = pts.map((p) => p[1]);
        if (mode === 'index') { const b = vs[0]; pts = b ? pts.map(([t, v]) => [t, (v / b) * 100]) : pts; }
        if (mode === 'pct') { const b = vs[0]; pts = b ? pts.map(([t, v]) => [t, (v / b - 1) * 100]) : pts; }
        if (mode === 'z') { const mu = vs.reduce((a, b) => a + b, 0) / vs.length; const sd = Math.sqrt(vs.reduce((a, b) => a + (b - mu) ** 2, 0) / vs.length) || 1; pts = pts.map(([t, v]) => [t, (v - mu) / sd]); }
      }
      const txl = s.tx === 'lvl' ? '' : s.tx === 'yoy' ? ', yoy %' : ', change';
      return { name: `${m.meta[s.id].t}${txl}${s.i === 1 && lag ? ` (shifted ${lag > 0 ? 'later' : 'earlier'} ${Math.abs(lag)} mo)` : ''}`, color: COLORS[s.i], points: pts, raw: s };
    });
    chartP.head.querySelector('h3').textContent = out.map((s) => s.name.split(',')[0]).join(' vs ') || 'Pick a series';
    chartP.head.querySelector('.src').textContent = MODES.find(([k]) => k === mode)[1];
    legBox.replaceChildren(legend(out.map((s) => ({ name: s.name, color: s.color }))));
    const yFmt = mode === 'z' ? (v) => `${v.toFixed(1)}σ` : mode === 'pct' ? (v) => `${v.toFixed(0)}%` : mode === 'index' ? (v) => v.toFixed(0) : (v) => fmt.num(v);
    timeChart(chartP.body, { series: out, x0, x1: Date.now(), yFmt, tipFmt: mode === 'raw' ? (v) => (Math.abs(v) < 100 ? v.toFixed(2) : fmt.num(v)) : undefined, zero: mode === 'z' || mode === 'pct', label: 'Overlay' });

    // statistics for the first two series
    const cells = [];
    if (out.length >= 2) {
      const a = monthly(raw[0].pts).filter((p) => p[0] >= x0), b0 = monthly(raw[1].pts);
      const c = corr(a, monthly(shiftMonths(b0, lag)).filter((p) => p[0] >= x0));
      let best = { lag: 0, r: null };
      for (let k = -18; k <= 18; k++) {
        const ck = corr(a, monthly(shiftMonths(b0, k)).filter((p) => p[0] >= x0));
        if (ck.r != null && (best.r == null || Math.abs(ck.r) > Math.abs(best.r))) best = { lag: k, r: ck.r };
      }
      const word = (r) => (r == null ? '' : Math.abs(r) > 0.7 ? 'strong' : Math.abs(r) > 0.4 ? 'moderate' : 'weak');
      const dir = (r) => (r == null ? '' : r > 0 ? 'together' : 'in opposite directions');
      cells.push(readingCell({ label: 'Correlation, series 1 and 2', value: c.r == null ? 'n/a' : c.r.toFixed(2), deltaText: c.r == null ? 'not enough overlap' : `${word(c.r)}: they move ${dir(c.r)}`, when: `${c.n} months${lag ? `, series 2 shifted ${lag} mo` : ''}` }));
      cells.push(readingCell({ label: 'Strongest lead or lag', value: best.r == null ? 'n/a' : `${best.lag > 0 ? '+' : ''}${best.lag} mo`, deltaText: best.r == null ? '' : best.lag === 0 ? 'strongest with no shift' : `series 2 ${best.lag > 0 ? 'shifted later' : 'shifted earlier'} by ${Math.abs(best.lag)} months gives r = ${best.r.toFixed(2)}`, when: 'searching shifts of up to 18 months' }));
      const chg = (s) => { const p = s.points; return p.length > 1 ? p[p.length - 1][1] - p[0][1] : null; };
      out.slice(0, 2).forEach((s, i) => { const d = chg({ points: raw[i].pts.filter((p) => p[0] >= x0) }); cells.push(readingCell({ label: `Series ${i + 1}: net change over the range`, value: d == null ? 'n/a' : `${d >= 0 ? '+' : ''}${Math.abs(d) < 100 ? d.toFixed(2) : fmt.num(d)}`, when: m.meta[raw[i].id].u })); });
    }
    stats.replaceChildren(...cells);
    stats.hidden = !cells.length;
  }

  function build() {
    pickBox.replaceChildren(...picks.map(([id, tx], i) => h('div', { class: 'picker', style: `--pick:${COLORS[i]}` },
      h('span', { class: 'pick-n' }, `Series ${i + 1}${i === 1 ? ' (can be shifted)' : ''}`),
      select(opts, id, (v) => { picks[i][0] = v; if (v && m.meta[v].u === 'index') picks[i][1] = 'yoy'; save(); build(); }, `Series ${i + 1}`),
      seg(TX, tx, (v) => { picks[i][1] = v; save(); draw(); }, `Series ${i + 1} transform`))));
    const lagIn = h('input', { type: 'range', min: -24, max: 24, step: 1, value: lag, 'aria-label': 'Shift series 2 in months' });
    const lagOut = h('span', { class: 'measured' }, `${lag > 0 ? '+' : ''}${lag} mo`);
    lagIn.addEventListener('input', () => { lag = +lagIn.value; lagOut.textContent = `${lag > 0 ? '+' : ''}${lag} mo`; save(); draw(); });
    ctlBox.replaceChildren(
      control('Scale', seg(MODES, mode, (v) => { mode = v; save(); draw(); }, 'Scale')),
      control('Range', seg(RANGES, range, (v) => { range = v; save(); draw(); }, 'Range')),
      h('label', { class: 'control' }, 'Shift series 2', lagIn, lagOut));
    draw();
  }
  build();
  void T;
}
