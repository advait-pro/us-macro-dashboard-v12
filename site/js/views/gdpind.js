// Economy > GDP by industry: what the US economy produces, by industry, and how the mix has changed.
// Source: BEA GDP by industry (value added), annual since 1997 and quarterly since 2005.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { treemap, heatKey } from '../treemap.js';
import { load } from '../data.js';
import { panel, panels, readingCell, section, note, seg, control, select, table, failed } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid } from './grid.js';

// BEA sectors grouped into the eleven supersectors used for jobs elsewhere on the site, with the same colours
export const GROUPS = [
  ['fin', 'Finance, insurance and real estate', 'var(--ind-fin)'],
  ['prof', 'Professional and business services', 'var(--ind-prof)'],
  ['trade', 'Trade, transport and utilities', 'var(--ind-trade)'],
  ['mfg', 'Manufacturing', 'var(--ind-mfg)'],
  ['health', 'Education and health care', 'var(--ind-health)'],
  ['info', 'Information', 'var(--ind-info)'],
  ['leis', 'Leisure and hospitality', 'var(--ind-leis)'],
  ['cons', 'Construction', 'var(--ind-cons)'],
  ['mine', 'Farming and mining', 'var(--ind-mine)'],
  ['other', 'Other services', 'var(--ind-other)'],
  ['gov', 'Government', 'var(--ind-gov)'],
];
export const GROUP_OF = { 3: 'mine', 6: 'mine', 10: 'trade', 11: 'cons', 12: 'mfg', 34: 'trade', 35: 'trade', 40: 'trade', 49: 'info', 54: 'fin', 65: 'prof', 74: 'health', 81: 'leis', 88: 'other', 90: 'gov', 95: 'gov' };
const GNAME = Object.fromEntries(GROUPS.map(([k, n]) => [k, n]));
const GCOL = Object.fromEntries(GROUPS.map(([k, , c]) => [k, c]));
const SRC = 'BEA, GDP by industry';

const pc = (d = 1) => (v) => `${v.toFixed(d)}%`;
const sg = (d = 1) => (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const tn = (v) => `$${(v / 1e6).toFixed(2)}T`;
const bnF = (v) => (v >= 1e6 ? tn(v) : `$${Math.round(v / 1000).toLocaleString('en-US')}B`);
const qT = (p) => Date.UTC(+p.slice(0, 4), (+p.slice(5) - 1) * 3, 1);
const qLab = (p) => `Q${p.slice(5)} ${p.slice(0, 4)}`;
const yT = (y) => Date.UTC(+y, 6, 1);
const short = (name) => name.replace(/, except government$/, '').replace(/^Finance, insurance, real estate, rental, and leasing$/, 'Finance, insurance and real estate')
  .replace(/^Educational services, health care, and social assistance$/, 'Education, health care and social assistance')
  .replace(/^Arts, entertainment, recreation, accommodation, and food services$/, 'Arts, hotels and restaurants').replace(/^Agriculture, forestry, fishing, and hunting$/, 'Farming, forestry and fishing').replace(/^Federal Reserve banks, credit intermediation, and related activities$/, 'Banks and credit')
  .replace(/^Securities, commodity contracts, and investments$/, 'Securities and investments').replace(/^Publishing industries, except internet \(includes software\)$/, 'Publishing and software')
  .replace(/^Data processing, internet publishing, and other information services$/, 'Data processing and internet')
  .replace(/^Performing arts, spectator sports, museums, and related activities$/, 'Performing arts and sports')
  .replace(/^Rental and leasing services and lessors of intangible assets$/, 'Rental and leasing').replace(/^Miscellaneous professional, scientific, and technical services$/, 'Other professional services');

export const shortIndustry = short;

export async function industrySection(root, params, setParam) {
  let d;
  try { d = await load('gdp_industry.json'); } catch (e) { root.append(failed('GDP by industry', e)); return; }
  const A = d.annual, Q = d.quarterly;
  const yrs = A.periods, nA = yrs.length - 1, nQ = Q.periods.length - 1;
  const rowsA = A.rows, byLine = Object.fromEntries(rowsA.map((r) => [r.line, r])), byLineQ = Object.fromEntries(Q.rows.map((r) => [r.line, r]));
  // each row's sector (level-2 ancestor) and whether it is the most detailed line BEA gives
  const main = rowsA.filter((r) => r.line < 98);
  let sector = null;
  main.forEach((r, i) => {
    if (r.level === 2) sector = r.line;
    r.group = r.level >= 2 ? GROUP_OF[sector] : null;
    const nx = main[i + 1];
    r.leaf = r.level >= 2 && (!nx || nx.level <= r.level);
  });
  const sectors = main.filter((r) => r.level === 2);
  const leaves = main.filter((r) => r.leaf);
  const gSum = (rows, field, i) => Object.fromEntries(GROUPS.map(([k]) => [k, rows.filter((r) => r.group === k && r.level === 2).reduce((a, r) => a + (r[field][i] ?? 0), 0)]));
  sectors.forEach((r) => { if (byLineQ[r.line]) byLineQ[r.line].group = r.group; });
  const sectorsQ = sectors.map((r) => byLineQ[r.line]).filter(Boolean);
  // compound real growth a year between two annual columns
  const cagr = (r, i0, i1) => { let x = 1; for (let i = i0 + 1; i <= i1; i++) { if (r.growth[i] == null) return null; x *= 1 + r.growth[i] / 100; } return (x ** (1 / (i1 - i0)) - 1) * 100; };
  const latestY = yrs[nA], latestQ = qLab(Q.periods[nQ]);

  // ---- tiles
  const gdpQ = byLineQ[1], svc = byLineQ[99], gov = byLineQ[89], mfg = byLineQ[12], fire = byLineQ[54];
  const topQ = sectorsQ.filter((r) => r.contrib[nQ] != null).sort((a, b) => b.contrib[nQ] - a.contrib[nQ])[0];
  const fastY = sectors.filter((r) => r.growth[nA] != null).sort((a, b) => b.growth[nA] - a.growth[nA])[0];
  root.append(panels(3,
    readingCell({ label: 'GDP, annual rate', value: tn(gdpQ.va[nQ]), deltaText: `real growth ${sg(1)(gdpQ.growth[nQ])}% annualised`, delta: gdpQ.growth[nQ], when: latestQ }),
    readingCell({ label: 'Private service industries, share of GDP', value: pc(1)(svc.share[nQ]), deltaText: `${sg(1)(byLine[99].share[nA] - byLine[99].share[0])} pts from ${yrs[0]} to ${latestY}`, when: latestQ }),
    readingCell({ label: 'Manufacturing, share of GDP', value: pc(1)(mfg.share[nQ]), deltaText: `${pc(1)(byLine[12].share[0])} in ${yrs[0]}`, delta: mfg.share[nQ] - byLine[12].share[0], when: latestQ }),
    readingCell({ label: 'Finance, insurance and real estate, share of GDP', value: pc(1)(fire.share[nQ]), deltaText: `${pc(1)(byLine[54].share[0])} in ${yrs[0]}`, delta: fire.share[nQ] - byLine[54].share[0], when: latestQ }),
    readingCell({ label: 'Government, share of GDP', value: pc(1)(gov.share[nQ]), deltaText: `${pc(1)(byLine[89].share[0])} in ${yrs[0]}`, delta: gov.share[nQ] - byLine[89].share[0], when: latestQ }),
    readingCell({ label: `Largest contributor to real growth: ${short(topQ.name).toLowerCase()}`, value: `${sg(2)(topQ.contrib[nQ])} pts`, deltaText: `of ${gdpQ.growth[nQ].toFixed(1)}% annualised GDP growth`, when: latestQ })));

  // ---- observations written from the data
  const shifts = sectors.map((r) => ({ r, d: r.share[nA] - r.share[0] })).sort((a, b) => b.d - a.d);
  const leafShift = leaves.filter((r) => r.share[0] != null).map((r) => ({ r, d: r.share[nA] - r.share[0] })).sort((a, b) => b.d - a.d);
  const g10 = sectors.map((r) => ({ r, g: cagr(r, nA - 10, nA) })).filter((x) => x.g != null).sort((a, b) => b.g - a.g);
  const gdp10 = cagr(byLine[1], nA - 10, nA);
  root.append(...section('What the numbers say', `Written from BEA's latest release (${d.published}) each time the page updates.`, h('ul', { class: 'insights' },
    h('li', {}, `From ${yrs[0]} to ${latestY} the biggest gain in share of GDP was ${short(shifts[0].r.name).toLowerCase()} (${sg(1)(shifts[0].d)} pts, to ${pc(1)(shifts[0].r.share[nA])}); the biggest fall was ${short(shifts[shifts.length - 1].r.name).toLowerCase()} (${sg(1)(shifts[shifts.length - 1].d)} pts, to ${pc(1)(shifts[shifts.length - 1].r.share[nA])}).`),
    h('li', {}, `Among detailed industries, ${short(leafShift[0].r.name).toLowerCase()} gained the most share (${sg(1)(leafShift[0].d)} pts) and ${short(leafShift[leafShift.length - 1].r.name).toLowerCase()} lost the most (${sg(1)(leafShift[leafShift.length - 1].d)} pts).`),
    h('li', {}, `Over the ten years to ${latestY}, real GDP grew ${gdp10.toFixed(1)}% a year. ${short(g10[0].r.name)} grew fastest (${g10[0].g.toFixed(1)}% a year) and ${short(g10[g10.length - 1].r.name).toLowerCase()} slowest (${sg(1)(g10[g10.length - 1].g)}% a year).`),
    h('li', {}, `${fastY === g10[0].r ? `${short(fastY.name)} also grew fastest in ${latestY} alone` : `In ${latestY}, ${short(fastY.name).toLowerCase()} had the fastest real growth of any sector`} (${sg(1)(fastY.growth[nA])}%). In ${latestQ}, ${short(topQ.name).toLowerCase()} added the most to growth: ${topQ.contrib[nQ].toFixed(2)} of the ${gdpQ.growth[nQ].toFixed(1)} percentage points.`))));

  // ---- treemap: every detailed industry, sized by value added and coloured by the chosen measure
  let colourBy = ['growth', 'shift', 'trend'].includes(params.get('c')) ? params.get('c') : 'growth';
  const tmBox = h('div'), keyBox = h('div');
  const MEAS = {
    growth: { label: `Real growth in ${latestY}`, cap: 8, v: (r) => r.growth[nA], f: (v) => `${sg(1)(v)}%`, neg: 'Shrank', pos: 'Grew' },
    trend: { label: 'Real growth a year, past 10 years', cap: 5, v: (r) => cagr(r, nA - 10, nA), f: (v) => `${sg(1)(v)}%`, neg: 'Shrank', pos: 'Grew' },
    shift: { label: `Change in share of GDP since ${yrs[0]}`, cap: 1.5, v: (r) => (r.share[0] == null ? null : r.share[nA] - r.share[0]), f: (v) => `${sg(2)(v)} pts`, neg: 'Lost share', pos: 'Gained share' },
  };
  const drawTm = () => {
    const M = MEAS[colourBy];
    const items = leaves.map((r) => ({ id: r.line, label: short(r.name), group: GNAME[r.group], v: r.va[nA], c: M.v(r),
      tip: [['Sector', GNAME[r.group]], ['Value added', bnF(r.va[nA])], ['Share of GDP', pc(2)(r.share[nA])], [`Real growth ${latestY}`, r.growth[nA] == null ? 'n/a' : `${sg(1)(r.growth[nA])}%`],
        ['Real growth a year, 10 yrs', (() => { const g = cagr(r, nA - 10, nA); return g == null ? 'n/a' : `${sg(1)(g)}%`; })()],
        [`Share of GDP ${yrs[0]}`, r.share[0] == null ? 'n/a' : pc(2)(r.share[0])]] }));
    tmBox.replaceChildren(treemap({ items, groups: true, cap: M.cap, fmt: M.f, aspect: 0.62, label: `Treemap of US industries by value added in ${latestY}, coloured by ${M.label.toLowerCase()}` }));
    keyBox.replaceChildren(heatKey(M.cap, M.f, M.neg, M.pos));
  };
  root.append(...section(`What the economy produces, ${latestY}`, `${leaves.length} industries, grouped into sectors. Tile size is value added in ${latestY}; colour is the measure you pick. Hover or tap a tile for its figures. Source: ${SRC}.`),
    controls(control('Colour shows', seg([['growth', `Growth ${latestY}`], ['trend', '10-yr growth'], ['shift', `Share since ${yrs[0]}`]], colourBy,
      (v) => { colourBy = v; setParam('c', v === 'growth' ? null : v); drawTm(); }, 'Colour shows'))), tmBox, keyBox);
  drawTm();

  // ---- the mix over time
  let mode = params.get('m') === 'usd' ? 'usd' : 'share';
  const mixP = panel('Share of GDP by sector, each year', `${SRC}; the last bar is the latest quarter at an annual rate`);
  mixP.head.after(legend(GROUPS.map(([, n, c]) => ({ name: n, color: c, box: true }))));
  mixP.body.classList.add('tall');
  const drawMix = () => {
    const cats = [...yrs, latestQ];
    const at = (k, c) => {
      const isQ = c === latestQ, rows = isQ ? sectorsQ : sectors, i = isQ ? nQ : yrs.indexOf(c);
      const v = gSum(rows, mode === 'share' ? 'share' : 'va', i)[k];
      if (mode !== 'share') return v / 1e6;
      const tot = GROUPS.reduce((a, [g]) => a + gSum(rows, 'share', i)[g], 0);
      return (v / tot) * 99.99; // rescale so rounding in BEA's shares never pushes the stack past 100%
    };
    barChart(mixP.body, { cats, stacked: true, label: 'GDP by sector over time', yFmt: mode === 'share' ? pc(0) : (v) => `$${v.toFixed(0)}T`,
      series: GROUPS.map(([k, n, c]) => ({ name: n, color: c, values: Object.fromEntries(cats.map((x) => [x, at(k, x)])) })) });
  };
  root.append(...section('How the mix has changed', `Annual since ${yrs[0]}. Current dollars, so the share of each sector reflects both how much it produces and its prices.`),
    controls(control('Show', seg([['share', 'Share of GDP'], ['usd', '$ trillions']], mode, (v) => { mode = v; setParam('m', v === 'share' ? null : v); drawMix(); }, 'Show'))),
    panels(1, mixP.node));
  drawMix();

  // ---- then and now
  let base = yrs.includes(params.get('b')) ? params.get('b') : yrs[0];
  let detail = params.get('d') === 'all' ? 'all' : 'sectors';
  const cmpBox = h('div');
  const drawCmp = () => {
    const i0 = yrs.indexOf(base);
    const list = (detail === 'all' ? leaves : sectors).map((r) => ({ r, s0: r.share[i0], s1: r.share[nA], g: cagr(r, i0, nA) })).filter((x) => x.s0 != null);
    cmpBox.replaceChildren(table([
      { label: 'Industry', get: (x) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${GCOL[x.r.group]}` }), short(x.r.name)) },
      { label: `Share ${base}`, num: true, get: (x) => pc(1)(x.s0) },
      { label: `Share ${latestY}`, num: true, get: (x) => pc(1)(x.s1) },
      { label: 'Change', num: true, get: (x) => `${sg(1)(x.s1 - x.s0)} pts`, tone: (x) => (x.s1 - x.s0 > 0.3 ? 'up' : x.s1 - x.s0 < -0.3 ? 'down' : '') },
      { label: `Value added ${latestY}`, num: true, get: (x) => bnF(x.r.va[nA]) },
      { label: 'Real growth a year', num: true, get: (x) => (x.g == null ? 'n/a' : `${sg(1)(x.g)}%`) },
    ], list.sort((a, b) => b.s1 - a.s1)));
  };
  root.append(...section('Then and now', `Pick a starting year. Shares are of GDP in current dollars; real growth is BEA's inflation-adjusted measure, compounded from ${base === yrs[0] ? yrs[1] : 'the year after'} to ${latestY}.`,
    controls(
      control('Compare with', select(yrs.slice(0, -1).map((y) => [y, y]), base, (v) => { base = v; setParam('b', v === yrs[0] ? null : v); drawCmp(); }, 'Compare with')),
      control('Detail', seg([['sectors', 'Sectors'], ['all', 'All industries']], detail, (v) => { detail = v; setParam('d', v === 'sectors' ? null : v); drawCmp(); }, 'Detail'))),
    cmpBox));
  drawCmp();

  // ---- what drove growth, quarter by quarter
  const span = ['3', '10', 'all'].includes(params.get('q')) ? params.get('q') : '3';
  const qStart = (s) => (s === 'all' ? null : qT(Q.periods[Math.max(0, nQ - (+s * 4) + 1)]) - 20 * 864e5);
  const contribSeries = GROUPS.map(([k, n, c]) => ({ name: n, color: c, type: 'bar', stack: true,
    points: Q.periods.map((p, i) => [qT(p), sectorsQ.filter((r) => r.group === k).reduce((a, r) => a + (r.contrib[i] ?? 0), 0)]).filter((x, i) => sectorsQ.some((r) => r.contrib[i] != null)) }));
  const gdpLine = { name: 'Real GDP growth', color: 'var(--color-ink)', points: Q.periods.map((p, i) => [qT(p), byLineQ[1].growth[i]]).filter((x) => x[1] != null) };
  const cg = chartGrid([{ title: 'Contributions to real GDP growth, percentage points at an annual rate', src: SRC, span: true, tall: true, freq: 'q', zero: true,
    yFmt: (v) => v.toFixed(0), tipFmt: (v) => `${sg(2)(v)} pts`, series: [...contribSeries, gdpLine] }], qStart(span), 1);
  root.append(...section('What drove growth', 'Each bar splits a quarter\'s real GDP growth into the part each sector supplied. The line is total growth.'),
    controls(control('Range', seg([['3', '3 years'], ['10', '10 years'], ['all', `Since ${Q.periods[0].slice(0, 4)}`]], span, (v) => { setParam('q', v === '3' ? null : v); cg.draw(qStart(v)); }, 'Range'))),
    cg.node);

  // ---- one industry over time
  const pick = rowsA.filter((r) => r.line > 1 && r.line < 98);
  let ind = pick.some((r) => String(r.line) === params.get('i')) ? +params.get('i') : 12;
  const indBox = h('div');
  const drawInd = () => {
    const rA = byLine[ind], rQ = byLineQ[ind];
    const g = chartGrid([
      { title: `${short(rA.name)}: share of GDP, %`, src: SRC, freq: 'q', yFmt: pc(1), tipFmt: pc(2), series: [
        { name: 'Annual', color: GCOL[rA.group] || C.s1, points: yrs.map((y, i) => [yT(y), rA.share[i]]).filter((x) => x[1] != null) },
        { name: 'Quarterly', color: C.accent, points: rQ ? Q.periods.map((p, i) => [qT(p), rQ.share[i]]).filter((x) => x[1] != null) : [] }] },
      { title: `${short(rA.name)}: real growth, %`, src: `${SRC}; quarterly rates are annualised`, freq: 'q', zero: true, yFmt: pc(0), tipFmt: (v) => `${sg(1)(v)}%`, series: [
        { name: 'Quarterly, annualised', color: C.s1, type: 'bar', points: rQ ? Q.periods.map((p, i) => [qT(p), rQ.growth[i]]).filter((x) => x[1] != null) : [] },
        { name: 'Annual', color: C.accent, points: yrs.map((y, i) => [yT(y), rA.growth[i]]).filter((x) => x[1] != null) }] },
    ], null);
    indBox.replaceChildren(g.node);
  };
  root.append(...section('Any industry over time', 'Pick one of BEA\'s industries, from the broad sectors down to the most detailed lines.'),
    controls(control('Industry', select(pick.map((r) => [String(r.line), `${'\u00a0'.repeat(Math.max(0, r.level - 1) * 3)}${short(r.name)}`]), String(ind),
      (v) => { ind = +v; setParam('i', ind === 12 ? null : v); drawInd(); }, 'Industry'))), indBox);
  drawInd();

  root.append(note(`Source: U.S. Bureau of Economic Analysis, GDP by industry, release of ${d.published}. Value added is what an industry produces less what it buys from other industries; summed across industries it equals GDP. Shares use current dollars. Real growth and contributions use BEA's chain-type quantity indexes; quarterly figures are seasonally adjusted at annual rates. Sectors are grouped into the eleven supersectors used for jobs elsewhere on this site: trade, transport and utilities combines wholesale, retail, transportation and warehousing and utilities; farming and mining combines agriculture, forestry, fishing and hunting with mining; government combines federal, state and local. Housing includes the rent homeowners would pay themselves, which BEA counts as output of the real estate industry.`));
}
