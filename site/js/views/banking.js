// Industries (beta): banking and financial services. Credit, deposits, pricing, profits, cards,
// asset quality and mortgages, from call reports and the main public statistical releases.
import { h, legend, legendHighlight, countUp, timeChart } from '../charts.js';
import { barChart } from '../bars.js';
import { load, T, yoy, last, at, fmt, startOf } from '../data.js';
import { companies } from './companies.js';
import { viewHead, section, failed, panel, panels, readingCell, note, table, seg, control, select } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { cover } from '../cover.js';
import { tileMap, scale } from './demographics.js';
import { GRID } from './states.js';

export const SUBS = [['snapshot', 'Snapshot'], ['loans', 'Loans'], ['deposits', 'Deposits and funding'], ['pricing', 'Yields and costs'],
  ['profit', 'Profitability'], ['rates', 'Deposit rates'], ['cards', 'Credit cards'], ['quality', 'Asset quality'], ['mortgages', 'Mortgages'], ['households', 'Household wealth'], ['ib', 'IB details'], ['companies', 'Companies']];

const SRC = {
  fdic: 'FDIC call reports, all insured banks',
  h8: 'Federal Reserve H.8, via FRED',
  g19: 'Federal Reserve G.19, via FRED',
  dq: 'Federal Reserve, all commercial banks, via FRED',
  nyfed: 'New York Fed Household Debt and Credit',
  philly: 'Philadelphia Fed large-bank card data, via FRED',
  cfpb: 'CFPB Consumer Credit Trends',
  sloos: 'Fed Senior Loan Officer Survey, via FRED',
  nr: 'FDIC national rates, via FRED',
  hmda: 'HMDA data browser (CFPB/FFIEC)',
  tenk: 'Company 10-K annual reports, SEC EDGAR',
  nmdb: 'FHFA National Mortgage Database',
  hpi: 'FHFA house price index, via FRED',
};

const P = ['var(--ind-trade)', 'var(--ind-prof)', 'var(--ind-health)', 'var(--ind-mfg)', 'var(--ind-leis)', 'var(--ind-info)',
  'var(--ind-fin)', 'var(--ind-cons)', 'var(--ind-other)', 'var(--ind-gov)', 'var(--ind-mine)'];
const pc = (d = 1) => (v) => `${v.toFixed(d)}%`;
const sg = (d = 1, u = '') => (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${u}`;
const tn = (d = 1) => (v) => `$${(v / 1000).toFixed(d)}T`;
const bn = (d = 0) => (v) => `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(d)}B`;
const yrQ = (t) => fmt.quarter(t);

const SHORT = { 'Residential mortgages and home equity': 'Mortgages', 'Commercial real estate': 'CRE', 'Commercial and industrial': 'Business (C&I)', 'Loans to nonbank financial firms': 'Nonbank finance', 'Credit cards': 'Cards', 'Auto loans': 'Auto', 'Other consumer loans': 'Other consumer', Farmland: 'Farmland', 'Everything else': 'Other' };
const LOAN_TYPES = [
  ['l_resid', 'Residential mortgages and home equity'], ['l_cre', 'Commercial real estate'], ['l_ci', 'Commercial and industrial'],
  ['l_nondep', 'Loans to nonbank financial firms'], ['l_card', 'Credit cards'], ['l_auto', 'Auto loans'],
  ['l_ocons', 'Other consumer loans'], ['l_farmre', 'Farmland'], ['l_other', 'Everything else'],
];
const DEP_TYPES = [['d_trn', 'Transaction (checking)'], ['d_sav', 'Savings and money market'], ['d_time', 'Time deposits (CDs)'], ['d_for', 'Held in foreign offices']];

export async function render(root, params, { setParam, sub }) {
  const title = h('h1', {}, 'Banking');
  const head = viewHead('', 'How much US banks lend and borrow, what they earn and pay, how their borrowers are doing, and the mortgage and credit card markets.');
  head.querySelector('h1').replaceWith(title);
  root.append(head);
  let b;
  try { b = await load('banking.json'); } catch (e) { root.append(failed('Banking data', e)); return; }
  const f = b.fdic, F = b.fred || {};
  if (!f?.dates?.length) { root.append(failed('Bank call reports', new Error('missing'))); return; }
  const tq = f.dates.map(T);
  const q = (k, src = 'lv', scale = 1) => tq.map((t, i) => [t, (f[src][k] || [])[i]]).filter((p) => p[1] != null).map(([t, v]) => [t, v * scale]);
  const r = (k) => q(k, 'rt');
  const fr = (k, scale = 1) => (F[k] || []).map(([d, v]) => [T(d), v * scale]);
  const ny = (page, col) => (b.hhdc?.pages?.[page]?.[col] || []).map(([d, v]) => [T(d), v]);
  const ctx = { b, f, F, q, r, fr, ny, tq, params, setParam };
  if (sub === 'ib') { try { ctx.mix = await load('bankmix.json'); } catch (e) { ctx.mix = null; } }
  if (sub === 'households') { try { ctx.hh = await load('households.json'); } catch (e) { root.append(failed('Household wealth data', e)); return; } }
  const draw = { snapshot, loans, deposits, pricing, profit, rates, cards, quality, mortgages, households, ib, companies: (r, c) => companies(r, 'banking', c, 'Interactive Brokers is counted by its listed Class A shares only; most of the business belongs to a private holding company.') }[sub] || snapshot;
  const cv = COVERS[sub] || COVERS.snapshot;
  try { const c = cv(ctx); root.append(cover({ ...c, old: [], now: [], scene: SCENE_OF[sub] || 'skyline', seed: (sub || 'x').length * 7 + 3, cap: null })); } catch (e) { console.error(e); }
  await draw(root, ctx);
  if (sub !== 'households' && sub !== 'companies') root.append(note(`Bank totals are summed from the quarterly call reports of every FDIC-insured bank and savings institution (${(f.banks || []).slice(-1)[0]?.toLocaleString('en-US') || 'about 4,300'} institutions in the latest quarter); dollar figures are not adjusted for inflation. Ratios that use a quarter's income are annualised and divide by the average of the quarter's opening and closing balance. This section is in beta: tell us what is missing or wrong.`));
}


// ---------------------------------------------------------------- covers: one per sub-tab, its own history behind the title
const pctYoY = (pts) => { const a = lastV(pts), b2 = a && ago(pts, a[0], 12); return a && b2 ? ((a[1] / b2[1]) - 1) * 100 : null; };
const lastN = (pts, d = 2) => { const a = lastV(pts); return a ? a[1].toFixed(d) : 'n/a'; };
const SCENE_OF = { snapshot: 'skyline', loans: 'build', deposits: 'reservoir', pricing: 'balance', profit: 'profits', rates: 'savings', cards: 'street', quality: 'storm', mortgages: 'suburb', households: 'family', ib: 'river', companies: 'tickerboard' };
const COVERS = {
  companies: () => ({ kicker: 'Banking · Companies', title: ['The listed ', 'banks'], sub: 'What the market says the largest US banks, brokers and advisory firms are worth.' }),
  snapshot: ({ q, r }) => ({ kicker: 'Banking · Snapshot', title: ['US banks, ', 'at a glance'],
    sub: `${tn(2)(lastV(q('loans'))[1])} of loans, ${tn(2)(lastV(q('deposits'))[1])} of deposits and a ${lastN(r('nim'))}% net interest margin across every insured bank.`,
    cap: 'Behind this text: every loan and deposit category since 2015, with total loans in orange.',
    old: [...LOAN_TYPES, ...DEP_TYPES].map(([k]) => q(k)), now: q('loans') }),
  loans: ({ q }) => ({ kicker: 'Banking · Loans', title: ['Who banks ', 'lend to'],
    sub: `Bank lending ${pctYoY(q('loans')) >= 0 ? 'grew' : 'shrank'} ${Math.abs(pctYoY(q('loans'))).toFixed(1)}% in the past year, to ${tn(2)(lastV(q('loans'))[1])}.`,
    cap: 'Behind this text: each kind of loan since 2015, with all loans in orange.', old: LOAN_TYPES.map(([k]) => q(k)), now: q('loans') }),
  deposits: ({ q }) => ({ kicker: 'Banking · Deposits and funding', title: ['Where the ', 'money sits'],
    sub: `Insured banks hold ${tn(2)(lastV(q('deposits'))[1])} of deposits, ${pctYoY(q('deposits')) >= 0 ? 'up' : 'down'} ${Math.abs(pctYoY(q('deposits'))).toFixed(1)}% in a year.`,
    cap: 'Behind this text: each kind of deposit since 2015, with all deposits in orange.', old: [...DEP_TYPES.map(([k]) => q(k)), q('d_unins'), q('d_ins'), q('d_bro')], now: q('deposits') }),
  pricing: ({ r }) => ({ kicker: 'Banking · Yields and costs', title: ['What banks ', 'earn and pay'], shared: true,
    sub: `Loans yield ${lastN(r('loan_yield'))}%, deposits cost ${lastN(r('dep_cost'))}%, and the net interest margin is ${lastN(r('nim'))}%.`,
    cap: 'Behind this text: yields and funding costs since 2015, with the margin in orange.', old: ['loan_yield', 'ea_yield', 'dep_cost', 'dep_cost_ib', 'fund_cost'].map(r), now: r('nim') }),
  profit: ({ q, r }) => ({ kicker: 'Banking · Profitability', title: ['How much banks ', 'make'],
    sub: `A ${lastN(r('roa'))}% return on assets and ${lastN(r('roe'), 1)}% on equity, spending ${lastN(r('eff'), 0)} cents for each dollar of revenue.`,
    cap: 'Behind this text: income, costs and returns since 2015, with return on equity in orange.', old: [q('nii'), q('nonii'), q('nonix'), q('prov'), q('netinc'), r('roa'), r('eff')], now: r('roe') }),
  rates: ({ fr }) => ({ kicker: 'Banking · Deposit rates', title: ['What savers ', 'are paid'], shared: true,
    sub: `The average savings account pays ${lastN(fr('r_sav'))}%; the Fed funds rate is ${lastN(fr('ffr'))}%.`,
    cap: 'Behind this text: national rates on savings, checking, money market and CDs, with the Fed funds rate in orange.',
    old: ['r_sav', 'r_chk', 'r_mm', 'r_cd1', 'r_cd3', 'r_cd6', 'r_cd12', 'r_cd24'].map((k) => fr(k)), now: fr('ffr').filter((p) => p[0] >= (fr('r_sav')[0]?.[0] ?? 0)) }),
  cards: ({ fr, r }) => ({ kicker: 'Banking · Credit cards', title: ['The credit card ', 'book'],
    sub: `${lastN(fr('dq_card'))}% of card balances at commercial banks are delinquent, and insured banks write off ${lastN(r('card_nco'))}% a year.`,
    cap: 'Behind this text: card balances, limits, rates and arrears, with delinquency in orange.',
    old: ['revol', 'apr_all', 'apr_int', 'co_card', 'pf_cli', 'pf_dpd30', 'pf_nco', 'pf_util90', 'sloos_card'].map((k) => fr(k)), now: fr('dq_card') }),
  quality: ({ fr, r }) => ({ kicker: 'Banking · Asset quality', title: ['Who is ', 'falling behind'], shared: true,
    sub: `${lastN(r('pd30_rate'))}% of bank loans are 30 to 89 days past due, and ${lastN(r('nco_rate'))}% are written off a year.`,
    cap: 'Behind this text: delinquency and charge-off rates by kind of loan, with all loans in orange.',
    old: ['dq_mtg', 'dq_cre', 'dq_bus', 'dq_cons', 'co_mtg', 'co_cre', 'co_bus', 'co_cons'].map((k) => fr(k)), now: fr('dq_all') }),
  mortgages: ({ fr }) => ({ kicker: 'Banking · Mortgages', title: ['Mortgages and ', 'house prices'],
    sub: `A new 30-year fixed mortgage costs ${lastN(fr('mort30'))}%; house prices are ${(yoy(fr('hpi_m')).slice(-1)[0]?.[1] ?? 0).toFixed(1)}% higher than a year ago.`,
    cap: 'Behind this text: house prices, mortgage debt and rates, with the 30-year rate in orange.',
    old: [fr('hpi_m'), fr('hpi_q'), fr('mtg_debt'), fr('h8_resid'), fr('h8_heloc')], now: fr('mort30') }),
  households: ({ hh }) => {
    const tq = hh.quarters.map(T), n = tq.length - 1, S = (a) => tq.map((t, i) => [t, a[i]]).filter((p) => p[1] != null);
    const st = hh.assets.find((a) => a.key === 'stocks');
    return { kicker: 'Banking · Household wealth', title: ['What American households ', 'own and owe'],
      sub: `${tn(1)(hh.networth[n])} of net worth in ${yrQ(tq[n])}. Stocks held directly are ${((st.values[n] / hh.total_assets[n]) * 100).toFixed(0)}% of household assets, up from ${((st.values[tq.findIndex((t) => new Date(t).getUTCFullYear() === 1990)] / hh.total_assets[tq.findIndex((t) => new Date(t).getUTCFullYear() === 1990)]) * 100).toFixed(0)}% in 1990.`,
      cap: 'Behind this text: every kind of household asset since 1952, with net worth in orange.', old: hh.assets.map((a) => S(a.values)), now: S(hh.networth) };
  },
  ib: ({ b }) => {
    const I = b.ib?.banks || {};
    const pts = (bk) => (I[bk]?.series?.adv || []).map(([y, v]) => {
      const t = ['ecm', 'dcm', 'uw'].map((k) => (I[bk].series[k] || []).find((p) => p[0] === y)?.[1]).filter((x) => x != null);
      return [Date.UTC(+y, 0, 1), v + t.reduce((a2, c) => a2 + c, 0)];
    });
    const five = pts('JPM').map(([t], i) => [t, ['JPM', 'GS', 'MS', 'BAC', 'C'].reduce((a2, bk) => a2 + (pts(bk)[i]?.[1] || 0), 0)]);
    return { kicker: 'Banking · Investment banking', title: ['Investment banking, ', 'boom and bust'], sub: null, cap: null,
      old: Object.keys(I).map(pts), now: five };
  },
};

// ---------------------------------------------------------------- helpers
const lastV = (pts) => (pts.length ? pts[pts.length - 1] : null);
const ago = (pts, t, months) => at(pts, t - (months / 12) * 365.25 * 864e5 + 10 * 864e5);
const sinceTxt = (v, p, f, unit = '') => (p == null ? null : `${sg(2)(v - p).replace(/\.?0+$/, '')}${unit}`);
function cell(label, pts, { f, chg = 'pts', months = 12, word = 'a year', when = 'q', dec = 2, unit = ' pts' }) {
  const l = lastV(pts);
  if (!l) return readingCell({ label, value: 'n/a' });
  const p = ago(pts, l[0], months);
  let txt = null, delta = null;
  if (p && Math.abs(p[0] - (l[0] - (months / 12) * 365.25 * 864e5)) < 45 * 864e5) {
    delta = l[1] - p[1];
    txt = chg === 'pct' ? `${sg(1)((l[1] / p[1] - 1) * 100)}% in ${word}` : `${sg(dec)(delta)}${unit} in ${word}`;
  }
  return readingCell({ label, value: f(l[1]), delta, deltaText: txt, when: when === 'q' ? yrQ(l[0]) : when === 'm' ? fmt.month(l[0]) : fmt.date(l[0]) });
}
const qAvg = (monthly) => { // monthly points to quarter-end points (average of the quarter's months)
  const m = new Map();
  for (const [t, v] of monthly) { const d = new Date(t); const k = d.getUTCFullYear() * 4 + Math.floor(d.getUTCMonth() / 3); (m.get(k) || m.set(k, []).get(k)).push(v); }
  return [...m].filter(([, xs]) => xs.length === 3).map(([k, xs]) => [Date.UTC(Math.floor(k / 4), (k % 4) * 3 + 2, 30), xs.reduce((a, c) => a + c, 0) / 3]);
};
const toQEnd = (pts) => pts.map(([t, v]) => { const d = new Date(t); return [Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 2, 30), v]; });
const nearest = (pts, t) => { // the observation closest in time, within about a month and a half
  let best = null;
  for (const p of pts) if (!best || Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
  return best && Math.abs(best[0] - t) < 50 * 864e5 ? best[1] : null;
};
// the first date a chart has anything to show
const firstOf = (spec) => Math.min(...spec.series.filter((x) => x.points?.length).map((x) => x.points[0][0]));
const RANGE_YEARS = [['3Y', 3], ['5Y', 5], ['10Y', 10], ['20Y', 20]];
function grid(root, ctx, specs, def = '10Y') {
  const gs = [];
  // offer a range only when at least half of the page's charts have data that far back; a chart that starts
  // later begins at its own first date and says so
  const firsts = specs.map(firstOf), slack = 120 * 864e5;
  const opts = RANGE_YEARS.filter(([k]) => firsts.filter((t) => t <= startOf(k) + slack).length >= firsts.length / 2).map(([k]) => [k, k]);
  if (opts.length < 3) opts.push(['Max', `Since ${new Date(Math.min(...firsts)).getUTCFullYear()}`]);
  specs = specs.map((s, i) => ({ ...s, minX: s.minX ?? firsts[i], src: firsts[i] > startOf('20Y') + 366 * 864e5 && opts.some(([k]) => k === '20Y') ? `${s.src} · from ${fmt.month(firsts[i])}` : s.src }));
  const rc = rangeControl(ctx.params, ctx.setParam, (x0) => gs.forEach((g) => g.draw(x0)), def, opts);
  root.append(controls(rc.node));
  const g = chartGrid(specs, rc.x0);
  gs.push(g);
  root.append(g.node);
  return { add: (more) => { const g2 = chartGrid(more, rc.x0); gs.push(g2); return g2.node; }, x0: rc.x0 };
}
const bullet = (items) => h('ul', { class: 'insights' }, items.filter(Boolean).map((x) => h('li', {}, x)));

// mix table: level, share now and ten years ago, ten-year growth and the share of all growth
function mixTable(ctx, types, totalKey) {
  const { f, q } = ctx;
  const n = f.dates.length - 1;
  const n10 = Math.max(0, n - 40), n1 = Math.max(0, n - 4);
  const tot = (i) => f.lv[totalKey][i];
  const dTot = types.reduce((a, [k]) => a + (f.lv[k][n] - f.lv[k][n10]), 0);
  const rows = types.map(([k, name], i) => {
    const v = f.lv[k][n], v10 = f.lv[k][n10], v1 = f.lv[k][n1];
    return { k, name, color: P[i], v, sh: (v / tot(n)) * 100, sh10: (v10 / tot(n10)) * 100,
      cagr: v10 > 0 ? ((v / v10) ** (1 / ((n - n10) / 4)) - 1) * 100 : null, yoy: v1 > 0 ? (v / v1 - 1) * 100 : null,
      contrib: dTot ? ((v - v10) / dTot) * 100 : null };
  });
  void q;
  const y10 = f.dates[n10].slice(0, 4), yN = `Q${Math.floor((+f.dates[n].slice(5, 7) - 1) / 3) + 1} ${f.dates[n].slice(0, 4)}`;
  const tbl = table([
    { label: 'Type', get: (x) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${x.color}` }), x.name) },
    { label: yN, num: true, get: (x) => tn(2)(x.v) },
    { label: 'Share', num: true, get: (x) => pc(1)(x.sh) },
    { label: `Share ${y10}`, num: true, get: (x) => pc(1)(x.sh10) },
    { label: 'Change', num: true, get: (x) => `${sg(1)(x.sh - x.sh10)} pts`, tone: (x) => (x.sh - x.sh10 > 0.5 ? 'up' : x.sh - x.sh10 < -0.5 ? 'down' : '') },
    { label: '10-yr growth a year', num: true, get: (x) => (x.cagr == null ? 'n/a' : `${sg(1)(x.cagr)}%`) },
    { label: 'Past year', num: true, get: (x) => (x.yoy == null ? 'n/a' : `${sg(1)(x.yoy)}%`) },
    { label: 'Share of 10-yr growth', num: true, get: (x) => (x.contrib == null ? 'n/a' : pc(0)(x.contrib)) },
  ], rows.sort((a, b2) => b2.v - a.v));
  return { tbl, rows, y10, yN };
}

// stacked bars restated as shares of their total at each date (calculated)
function mixOf(series) {
  const tot = new Map();
  for (const x of series) for (const [t, v] of x.points) tot.set(t, (tot.get(t) || 0) + v);
  return series.map((x) => ({ ...x, points: x.points.map(([t, v]) => [t, (v / tot.get(t)) * 100]) }));
}

// each type's share of the total, as a chart stacked to 100% (calculated)
function shareSpec(ctx, title, types) {
  const { f, tq } = ctx, tot = tq.map((_, i) => types.reduce((a, [k]) => a + (f.lv[k][i] || 0), 0));
  return { title, src: `${SRC.fdic} · Calculated`, span: true, tall: true, freq: 'q', yFmt: pc(0), tipFmt: pc(1), legend: true,
    series: types.map(([k, name], i) => ({ name, color: P[i], type: 'bar', stack: true, points: tq.map((t, j) => [t, f.lv[k][j] == null ? null : (f.lv[k][j] / tot[j]) * 100]).filter((p) => p[1] != null) })) };
}

// ---------------------------------------------------------------- snapshot
function snapshot(root, ctx) {
  const { f, q, r, fr } = ctx;
  const loans = q('loans'), dep = q('deposits');
  const noncur = ctx.tq.map((t, i) => [t, f.rt.pd90_rate[i] + f.rt.nonacc_rate[i]]);
  root.append(panels(4,
    cell('Bank loans and leases', loans, { f: tn(2), chg: 'pct' }),
    cell('Bank deposits', dep, { f: tn(2), chg: 'pct' }),
    cell('Loans per $100 of deposits', r('ldr'), { f: pc(1), dec: 1 }),
    cell('Net interest margin', r('nim'), { f: pc(2) }),
    cell('Return on assets', r('roa'), { f: pc(2) }),
    cell('Cost-to-income (efficiency) ratio', r('eff'), { f: pc(1), dec: 1 }),
    cell('Noncurrent loans (90+ days late or not accruing)', noncur, { f: pc(2) }),
    cell('Credit card delinquency rate', fr('dq_card'), { f: pc(2) })));
  // auto-written observations from the data
  const n = f.dates.length - 1, n10 = Math.max(0, n - 40);
  const nib = r('nib_share'), nibPeak = nib.reduce((a, p) => (p[1] > a[1] ? p : a), nib[0]);
  const dc = r('dep_cost_ib'), ly = r('loan_yield'), nim = r('nim');
  const growth = (k) => ((f.lv[k][n] / f.lv[k][n10]) - 1) * 100;
  const mix = mixTable(ctx, LOAN_TYPES, 'loans');
  const top = mix.rows.slice().sort((a, b2) => b2.contrib - a.contrib)[0];
  const ldrInc = r('ldr_inc');
  root.append(...section('What the numbers say', 'Written from the latest data each time the page updates.', bullet([
    `Over ten years to ${mix.yN}, loans grew ${growth('loans').toFixed(0)}% and deposits ${growth('deposits').toFixed(0)}%, so banks lend out ${f.rt.ldr[n].toFixed(0)} cents of each deposit dollar against ${f.rt.ldr[n10].toFixed(0)} cents in ${mix.y10}.`,
    `${top.name} supplied the largest part of the decade's loan growth (${top.contrib.toFixed(0)}%); its share of all loans went from ${top.sh10.toFixed(1)}% to ${top.sh.toFixed(1)}%.`,
    `Deposits that pay no interest made up ${nibPeak[1].toFixed(0)}% of deposits at their peak in ${yrQ(nibPeak[0])} and ${last(nib)[1].toFixed(0)}% now, as savers moved money to accounts that pay.`,
    `Banks now pay ${last(dc)[1].toFixed(2)}% a year on interest-bearing deposits and earn ${last(ly)[1].toFixed(2)}% on loans; the net interest margin is ${last(nim)[1].toFixed(2)}%.`,
    last(ldrInc) ? `In the past year banks added $${(f.lv.dloans4[n] / 1000).toFixed(2)}T of loans and $${(f.lv.ddep4[n] / 1000).toFixed(2)}T of deposits: ${last(ldrInc)[1].toFixed(0)} cents of new lending for each new deposit dollar.` : null,
  ])));
  const g = grid(root, ctx, [
    { title: 'Loan and deposit growth, % over a year', src: SRC.fdic, freq: 'q', yFmt: pc(0), tipFmt: pc(1), zero: true, series: [
      { name: 'Loans', color: C.s1, points: yoy(loans) }, { name: 'Deposits', color: C.accent, points: yoy(dep) }] },
    { title: 'Net interest margin and return on assets, %', src: SRC.fdic, freq: 'q', yFmt: pc(1), tipFmt: pc(2), series: [
      { name: 'Net interest margin', color: C.s1, points: r('nim') }, { name: 'Return on assets', color: C.accent, points: r('roa') }] },
  ]);
  void g;
}

// ---------------------------------------------------------------- loans
function loans(root, ctx) {
  const { q, fr, f } = ctx;
  const loansQ = q('loans');
  const n = f.dates.length - 1;
  root.append(panels(4,
    cell('Loans and leases, all insured banks', loansQ, { f: tn(2), chg: 'pct' }),
    cell('Loans, all commercial banks (H.8, monthly)', fr('h8_loans'), { f: tn(2), chg: 'pct', when: 'm' }),
    readingCell({ label: 'Loans added over the past year', value: tn(2)(f.lv.dloans4[n]), when: yrQ(ctx.tq[n]) }),
    readingCell({ label: 'Loans as a share of bank assets', value: pc(1)((f.lv.loans[n] / f.lv.assets[n]) * 100), when: yrQ(ctx.tq[n]) })));
  const specs = [
    { title: 'Loans by type, $ trillions', src: SRC.fdic, span: true, tall: true, freq: 'q', yFmt: tn(0), tipFmt: tn(2), legend: true,
      series: LOAN_TYPES.map(([k, name], i) => ({ name, color: P[i], type: 'bar', stack: true, points: q(k) })) },
    shareSpec(ctx, 'Loans by type, % of all loans', LOAN_TYPES),
    { title: 'Loan growth, % over a year', src: `${SRC.fdic}; ${SRC.h8}`, freq: 'q', yFmt: pc(0), tipFmt: pc(1), zero: true, series: [
      { name: 'All insured banks (quarterly)', color: C.s1, type: 'bar', points: yoy(loansQ) },
      { name: 'Commercial banks, H.8 (monthly)', color: C.accent, points: yoy(fr('h8_loans')) }] },
    { title: 'Growth by type, % over a year (H.8, monthly)', src: SRC.h8, freq: 'm', yFmt: pc(0), tipFmt: pc(1), zero: true, series: [
      { name: 'Business (C&I)', color: P[2], points: yoy(fr('h8_ci')) }, { name: 'Commercial real estate', color: P[1], points: yoy(fr('h8_cre')) },
      { name: 'Residential (closed-end)', color: P[0], points: yoy(fr('h8_resid')) }, { name: 'Credit cards', color: P[4], points: yoy(fr('h8_card')).filter(([t]) => t < Date.UTC(2010, 2, 1) || t > Date.UTC(2011, 2, 31)) },
      { name: 'Auto', color: P[5], points: yoy(fr('h8_auto')) }, { name: 'Nonbank financial firms', color: P[3], points: yoy(fr('h8_nondep')) }] },
  ];
  const g = grid(root, ctx, specs);
  root.append(...section('What the loan terms mean', null, bullet([
    'H.8 is the Federal Reserve\'s weekly report on what US commercial banks own and owe. It is newer than the FDIC\'s quarterly call reports but covers fewer kinds of bank.',
    'Business (C&I) means commercial and industrial loans: money lent to companies for equipment, inventory and day-to-day costs, not for property.',
    'Nonbank financial firms are lenders that do not take deposits, such as private credit funds, mortgage lenders and finance companies.',
    'FRED is the St. Louis Fed\'s free database, where the H.8 figures are downloaded from.',
  ])));
  root.append(note('Banks have reported car loans on their own only since March 2011 and loans to nonbank financial firms since March 2010. Before that they are inside "Other consumer loans" and "Everything else". Credit cards jump in March 2010 because an accounting change brought about $300 billion of securitised card loans back onto banks\' books. That also lifts total loan growth in the year to March 2011, and card growth is left blank for that year. In the H.8, car loans and loans to nonbanks start in 2015.'));
  const mix = mixTable(ctx, LOAN_TYPES, 'loans');
  const contrib = panel(`Where ten years of loan growth went, ${mix.y10} to ${mix.yN}`, SRC.fdic);
  const sorted = mix.rows.slice().sort((a, b2) => b2.contrib - a.contrib);
  root.append(...section('The loan book, then and now', 'Shares of all loans and how fast each type grew. Lending to nonbank financial firms (private credit funds, mortgage lenders, finance companies) is the fastest-growing line.',
    panels(1, h('section', { class: 'panel' }, mix.tbl)), panels(1, contrib.node)));
  barChart(contrib.body, { cats: sorted.map((x) => x.name), series: [{ name: 'Share of the increase in loans', color: C.s1, values: Object.fromEntries(sorted.map((x) => [x.name, x.contrib])) }],
    yFmt: pc(0), catFmt: (c) => SHORT[c] || c, label: 'Share of ten-year loan growth by type' });
  void g;
}

// ---------------------------------------------------------------- deposits and funding
function deposits(root, ctx) {
  const { q, r, f, fr } = ctx;
  const n = f.dates.length - 1;
  const dl = q('dloans4'), dd = q('ddep4');
  const inc = ctx.tq.map((t, i) => [t, f.lv.ddep4[i] > 0.02 * f.lv.deposits[i] ? f.rt.ldr_inc[i] : null]).filter((p) => p[1] != null);
  root.append(panels(4,
    cell('Deposits, all insured banks', q('deposits'), { f: tn(2), chg: 'pct' }),
    cell('Loans per $100 of deposits', r('ldr'), { f: pc(1), dec: 1 }),
    readingCell({ label: 'New loans per $100 of new deposits, past year', value: f.lv.ddep4[n] > 0.02 * f.lv.deposits[n] ? pc(0)(f.rt.ldr_inc[n]) : 'n/a', when: yrQ(ctx.tq[n]) }),
    cell('Deposits that pay no interest, % of deposits', r('nib_share'), { f: pc(1), dec: 1 }),
    cell('Uninsured deposits, % of deposits', r('unins_share'), { f: pc(1), dec: 1 }),
    cell('Interest-bearing deposits', q('d_ib'), { f: tn(2), chg: 'pct' }),
    cell('Noninterest-bearing deposits', q('d_nib'), { f: tn(2), chg: 'pct' }),
    cell('Brokered deposits', q('d_bro'), { f: tn(2), chg: 'pct' })));
  const avgLdr = f.rt.ldr.slice(-40).reduce((a, c) => a + c, 0) / Math.min(40, f.rt.ldr.length);
  const g = grid(root, ctx, [
    { title: 'Deposits by type, $ trillions', src: SRC.fdic, span: true, tall: true, freq: 'q', yFmt: tn(0), tipFmt: tn(2), legend: true,
      series: DEP_TYPES.map(([k, name], i) => ({ name, color: P[i], type: 'bar', stack: true, points: q(k) })) },
    shareSpec(ctx, 'Deposits by type, % of all deposits', DEP_TYPES),
    { title: 'Deposit growth, % over a year', src: `${SRC.fdic}; ${SRC.h8}`, freq: 'q', yFmt: pc(0), tipFmt: pc(1), zero: true, series: [
      { name: 'All insured banks (quarterly)', color: C.s1, type: 'bar', points: yoy(q('deposits')) },
      { name: 'Commercial banks, H.8 (monthly)', color: C.accent, points: yoy(fr('h8_dep')) }] },
    { title: 'Interest-bearing and interest-free deposits, $ trillions', src: SRC.fdic, freq: 'q', yFmt: tn(0), tipFmt: tn(2), y2Fmt: pc(0), series: [
      { name: 'Interest-bearing', color: P[1], type: 'bar', stack: true, points: q('d_ib') },
      { name: 'Noninterest-bearing', color: P[0], type: 'bar', stack: true, points: q('d_nib') },
      { name: 'Noninterest-bearing share', color: C.accent, right: true, points: r('nib_share') }] },
    { title: 'Loan-to-deposit ratio, %', src: SRC.fdic, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'Loans per $100 of deposits', color: C.s1, points: r('ldr') },
      { name: 'Ten-year average', color: C.ref, dash: true, thin: true, points: [[ctx.tq[Math.max(0, n - 40)], avgLdr], [ctx.tq[n], avgLdr]] }] },
    { title: 'Incremental loan-to-deposit ratio, %', src: SRC.fdic, freq: 'q', yFmt: pc(0), tipFmt: pc(0), zero: true, series: [
      { name: 'New loans per $100 of new deposits, past four quarters', color: C.accent, type: 'bar', points: inc }] },
    { title: 'New loans and new deposits over the past year, $ billions', src: SRC.fdic, freq: 'q', yFmt: bn(0), tipFmt: bn(0), zero: true, series: [
      { name: 'Change in loans', color: C.s1, type: 'bar', points: dl }, { name: 'Change in deposits', color: C.accent, type: 'bar', points: dd }] },
    { title: 'Uninsured and brokered deposits, % of deposits', src: SRC.fdic, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'Uninsured', color: C.s1, points: r('unins_share') },
      { name: 'Brokered', color: C.accent, points: ctx.tq.map((t, i) => [t, (f.lv.d_bro[i] / f.lv.deposits[i]) * 100]) }] },
  ]);
  root.append(note('The incremental ratio compares the change in loans with the change in deposits over the same four quarters. Above 100 means lending grew faster than deposits; when deposits fell or grew by less than 2% over the year (2022 to 2023) the ratio has no useful meaning and is left blank; the chart beside it shows the two changes instead. The jump in checking (transaction) deposits in 2020 and 2021 is partly a relabelling: the Fed dropped the six-a-month limit on savings withdrawals in April 2020, and many banks then reported savings accounts as transaction accounts. The uninsured share drops in 2009, when banks began reporting against the higher $250,000 insurance limit, and again from late 2010 to the end of 2012, when interest-free accounts had unlimited insurance.'));
  const mix = mixTable(ctx, DEP_TYPES, 'deposits');
  root.append(...section('The deposit base, then and now', 'Domestic deposits by account type, plus deposits held in banks\' foreign offices.', panels(1, h('section', { class: 'panel' }, mix.tbl))));
  void g;
}

// ---------------------------------------------------------------- yields and costs
function pricing(root, ctx) {
  const { r, fr, f } = ctx;
  const ffQ = qAvg(fr('ffr'));
  const ly = r('loan_yield'), dc = r('dep_cost_ib'), dca = r('dep_cost'), fc = r('fund_cost'), ea = r('ea_yield');
  const spread = ly.map(([t, v]) => { const c = nearest(dca, t); return c == null ? null : [t, v - c]; }).filter(Boolean);
  root.append(panels(4,
    cell('Average yield on loans', ly, { f: pc(2) }),
    cell('Yield on all earning assets', ea, { f: pc(2) }),
    cell('Cost of interest-bearing deposits', dc, { f: pc(2) }),
    cell('Cost of all interest-bearing funding', fc, { f: pc(2) })));
  // betas: how much of a change in the Fed funds rate reached what banks charge and pay, over fixed periods to the latest quarter
  const tN = last(dc)[0], yq = new Date(tN), qEnd = (y, m) => Date.UTC(y, m + 1, 0);
  const span = (a, b2, label) => {
    const d = (pts) => nearest(pts, b2) - nearest(pts, a), ff = d(ffQ), dd = d(dc), dl = d(ly);
    const beta = (x) => (Math.abs(ff) >= 0.25 ? pc(0)((x / ff) * 100) : 'n/a');
    return { label, from: a, to: b2, ff, dd, dl, bd: beta(dd), bl: beta(dl) };
  };
  const peak = ffQ.filter((p) => p[0] > Date.UTC(2021, 11, 1)).reduce((a, p) => (p[1] > a[1] ? p : a))[0];
  const rows = [...[1, 3, 5, 10].map((n) => span(qEnd(yq.getUTCFullYear() - n, yq.getUTCMonth()), tN, `${n} year${n > 1 ? 's' : ''}`)), span(Date.UTC(2021, 11, 31), peak, 'While the Fed raised rates')];
  const pts2 = (x) => `${sg(2)(x)} pts`, r1 = rows[0];
  root.append(...section('How much of the Fed\'s moves reached banks', `Beta is the change in a bank rate as a share of the change in the Fed funds rate over the same period. Over the past year the Fed funds rate moved ${pts2(r1.ff)} and the rate banks pay on deposits ${pts2(r1.dd)}${r1.bd === 'n/a' ? '' : `, a deposit beta of ${r1.bd}`}.`,
    panels(1, h('section', { class: 'panel' }, table([
      { label: 'Period', get: (x) => x.label }, { label: 'Quarters', get: (x) => `${yrQ(x.from)} to ${yrQ(x.to)}` },
      { label: 'Deposit beta', num: true, get: (x) => h('strong', {}, x.bd) }, { label: 'Loan beta', num: true, get: (x) => h('strong', {}, x.bl) },
      { label: 'Fed funds', num: true, get: (x) => pts2(x.ff) }, { label: 'Deposit cost', num: true, get: (x) => pts2(x.dd) }, { label: 'Loan yield', num: true, get: (x) => pts2(x.dl) },
    ], rows)))));
  root.append(note('Deposit cost is what banks pay on interest-bearing deposits; loan yield is what they earn on all loans. Only the first and last quarters of each period count, so a period that starts near zero rates and one that starts at the peak give different betas. Loan betas are low over short periods because many loans, such as fixed-rate mortgages, keep the rate they were made at. If the Fed funds rate moved less than a quarter point, the beta has no useful meaning and is left blank.'));
  const g = grid(root, ctx, [
    { title: 'What banks earn and pay, % a year', src: `${SRC.fdic}; Fed funds via FRED`, span: true, tall: true, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: [
      { name: 'Yield on loans', color: C.s1, points: ly }, { name: 'Yield on earning assets', color: P[1], points: ea },
      { name: 'Cost of interest-bearing funding', color: P[5], points: fc }, { name: 'Cost of interest-bearing deposits', color: C.accent, points: dc },
      { name: 'Cost of all deposits', color: P[4], points: dca }, { name: 'Fed funds rate (quarter average)', color: C.ref, dash: true, points: ffQ }] },
    { title: 'Loan yield minus cost of deposits, percentage points', src: SRC.fdic, freq: 'q', yFmt: (x) => x.toFixed(1), tipFmt: (x) => `${x.toFixed(2)} pts`, series: [
      { name: 'Lending spread over all deposits', color: C.s1, points: spread }, { name: 'Net interest margin', color: C.accent, points: r('nim') }] },
    { title: 'Interest income and expense, $ billions a quarter', src: SRC.fdic, freq: 'q', yFmt: bn(0), tipFmt: bn(1), series: [
      { name: 'Interest income', color: C.s1, type: 'bar', points: ctx.q('intinc') }, { name: 'Interest expense', color: C.accent, type: 'bar', points: ctx.q('intexp') }] },
  ]);
  void g; void f;
  root.append(note('Yield on loans is loan interest and fee income over average gross loans. Yield on earning assets is all interest income over average earning assets: the weighted average lending yield across loans, securities and cash. Cost of funding is all interest expense over average interest-bearing deposits plus fed funds and repos bought, other borrowed money and subordinated debt: the weighted average cost of borrowing.'));
}

// ---------------------------------------------------------------- profitability
function profit(root, ctx) {
  const { r, q } = ctx;
  root.append(panels(3,
    cell('Net interest margin', r('nim'), { f: pc(2) }),
    cell('Return on assets', r('roa'), { f: pc(2) }),
    cell('Return on equity', r('roe'), { f: pc(1), dec: 1 }),
    cell('Cost-to-income (efficiency) ratio', r('eff'), { f: pc(1), dec: 1 }),
    cell('Provisions for credit losses, quarter', q('prov'), { f: bn(1), chg: 'pct' }),
    cell('Net income, quarter', q('netinc'), { f: bn(1), chg: 'pct' })));
  const g = grid(root, ctx, [
    { title: 'Net interest margin, %', src: SRC.fdic, freq: 'q', yFmt: pc(1), tipFmt: pc(2), series: [{ name: 'Net interest margin', color: C.s1, points: r('nim') }] },
    { title: 'Returns, % a year', src: SRC.fdic, freq: 'q', yFmt: pc(1), y2Fmt: pc(0), tipFmt: pc(2), series: [
      { name: 'Return on assets', color: C.s1, points: r('roa') }, { name: 'Return on equity', color: C.accent, right: true, points: r('roe') }] },
    { title: 'Cost-to-income (efficiency) ratio, %', src: SRC.fdic, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [{ name: 'Noninterest expense / revenue', color: C.s1, points: r('eff') }] },
    { title: 'Loan loss provisions and net charge-offs, $ billions a quarter', src: SRC.fdic, freq: 'q', yFmt: bn(0), tipFmt: bn(1), series: [
      { name: 'Provisions', color: C.accent, type: 'bar', points: q('prov') }, { name: 'Net charge-offs', color: C.s1, points: q('nco') }] },
    { title: 'Revenue, $ billions a quarter', src: SRC.fdic, freq: 'q', yFmt: bn(0), tipFmt: bn(1), series: [
      { name: 'Net interest income', color: C.s1, type: 'bar', stack: true, points: q('nii') }, { name: 'Noninterest income (fees, trading)', color: P[1], type: 'bar', stack: true, points: q('nonii') }] },
    { title: 'Net income, $ billions a quarter', src: SRC.fdic, freq: 'q', yFmt: bn(0), tipFmt: bn(1), series: [{ name: 'Net income', color: C.s1, type: 'bar', points: q('netinc') }] },
  ]);
  void g;
  // annual table: full-year sums and Q4 balances
  const { f } = ctx;
  const years = [...new Set(f.dates.map((d) => d.slice(0, 4)))].filter((y) => f.dates.filter((d) => d.startsWith(y)).length === 4).slice(-10);
  const yr = (y) => f.dates.map((d, i) => (d.startsWith(y) ? i : -1)).filter((i) => i >= 0);
  const sum = (k, y) => yr(y).reduce((a, i) => a + f.lv[k][i], 0);
  const mean = (k, y) => yr(y).reduce((a, i) => a + f.rt[k][i], 0) / 4;
  const rows = years.reverse().map((y) => ({ y, nim: mean('nim', y), roa: mean('roa', y), roe: mean('roe', y), eff: (sum('nonix', y) / (sum('nii', y) + sum('nonii', y))) * 100, prov: sum('prov', y), ni: sum('netinc', y), nco: mean('nco_rate', y) }));
  root.append(...section('Year by year', 'Full-year income; ratios are the average of the four quarters. NIM is net interest margin, ROA and ROE are return on assets and on equity, charge-offs are net charge-offs as a % of loans.', panels(1, h('section', { class: 'panel' }, table([
    { label: 'Year', get: (x) => x.y }, { label: 'NIM', num: true, get: (x) => pc(2)(x.nim) },
    { label: 'ROA', num: true, get: (x) => pc(2)(x.roa) }, { label: 'ROE', num: true, get: (x) => pc(1)(x.roe) },
    { label: 'Cost / income', num: true, get: (x) => pc(1)(x.eff) }, { label: 'Provisions', num: true, get: (x) => bn(0)(x.prov) },
    { label: 'Charge-offs', num: true, get: (x) => pc(2)(x.nco) }, { label: 'Net income', num: true, get: (x) => bn(0)(x.ni) }], rows)))));
}

// ---------------------------------------------------------------- deposit rates
function rates(root, ctx) {
  const { fr } = ctx;
  const P2 = [['r_sav', 'Savings'], ['r_chk', 'Interest checking'], ['r_mm', 'Money market'], ['r_cd1', '1-month CD'], ['r_cd3', '3-month CD'], ['r_cd6', '6-month CD'], ['r_cd12', '12-month CD'], ['r_cd24', '24-month CD']];
  root.append(panels(4, ...P2.slice(0, 7).map(([k, name]) => cell(name, fr(k), { f: pc(2), when: 'm' })), cell('Fed funds rate (month average)', fr('ffr'), { f: pc(2), when: 'm' })));
  const ff = fr('ffr'), sav = fr('r_sav');
  const t0 = sav.length ? sav[0][0] : Date.UTC(2021, 3, 1);
  const gap = sav.map(([t, v]) => { const x = nearest(ff, t); return x == null ? null : [t, x - v]; }).filter(Boolean);
  const g = grid(root, ctx, [
    { title: 'FDIC national deposit rates, %', src: SRC.nr, span: true, tall: true, freq: 'm', minX: t0, yFmt: pc(1), tipFmt: pc(2), series: [
      ...P2.map(([k, name], i) => ({ name, color: P[i], points: fr(k) })), { name: 'Fed funds rate', color: C.ref, dash: true, points: ff.filter((p) => p[0] >= t0) }] },
    { title: 'What savers give up: Fed funds minus the savings rate, pts', span: true, src: SRC.nr, freq: 'm', minX: t0, yFmt: (x) => x.toFixed(1), tipFmt: (x) => `${x.toFixed(2)} pts`, series: [
      { name: 'Fed funds minus national savings rate', color: C.accent, points: gap }] },
  ], '5Y');
  void g;
  const gN = last(gap), at10k = gN ? Math.round(gN[1] * 10) * 10 : 0;
  if (gN) root.append(...section('Why the gap matters', null, bullet([
    'The Fed funds rate is what banks charge each other to lend spare cash overnight. The Federal Reserve steers it, and most other short-term rates follow it.',
    'Banks earn close to it on cash they keep at the Fed. Money market funds and Treasury bills pay savers close to it. Most savings accounts do not.',
    `The gap is roughly what a saver gives up by leaving money in an average savings account. At ${gN[1].toFixed(2)} points (${fmt.month(gN[0])}) that is about $${at10k} a year on $10,000, before tax.`,
    'For banks the same gap is income: the wider it is, the cheaper savings deposits are next to other ways of raising money.',
  ])));
  const ladder = panel('Deposit rates now and a year earlier', SRC.nr);
  const now = Object.fromEntries(P2.map(([k, name]) => [name, last(fr(k))?.[1]]));
  const yr = Object.fromEntries(P2.map(([k, name]) => { const s = fr(k); const l = last(s); return [name, l ? nearest(s, l[0] - 365 * 864e5) : null]; }));
  root.append(panels(1, ladder.node));
  ladder.head.after(legend([{ name: 'Latest', color: C.s1, box: true }, { name: 'A year earlier', color: C.ref, box: true }]));
  barChart(ladder.body, { cats: P2.map((x) => x[1]), series: [{ name: 'Latest', color: C.s1, values: now }, { name: 'A year earlier', color: C.ref, values: yr }], yFmt: pc(1), label: 'Deposit rates now and a year earlier' });
  root.append(note('National rates are the FDIC\'s average of rates offered by banks and credit unions, weighted by each institution\'s domestic deposits, for accounts under $100,000; they are published monthly and set the caps that apply to banks that are less than well capitalised. The FDIC changed the method in April 2021, so the series starts there.'));
}

// ---------------------------------------------------------------- credit cards
function cards(root, ctx) {
  const { fr, ny, b, f } = ctx;
  const bal = ny('limits', 'Credit Card Balance'), lim = ny('limits', 'Credit Card Limit');
  const util = bal.map(([t, v]) => { const l = nearest(lim, t); return l ? [t, (v / l) * 100] : null; }).filter(Boolean);
  const T1 = (v) => `$${v.toFixed(2)}T`;
  // dollars per adult, at the prices of the latest CPI month (calculated)
  const adults = fr('adults'), cpi = fr('cpi'), cpiN = last(cpi);
  const perAdult = (pts) => pts.map(([t, v]) => { const n = nearest(adults, t), c = nearest(cpi, t); return n && c ? [t, (v * 1e9 / n) * (cpiN[1] / c)] : null; }).filter(Boolean);
  const utilLine = { name: 'Utilization', color: C.accent, right: true, points: util, fmt: pc(1) }, usd = (v) => `$${fmt.num(v, 0)}`;
  const limitSeries = (f2) => [{ name: 'Credit limit', color: C.ref, type: 'bar', points: f2(lim) }, { name: 'Balance', color: C.s1, type: 'bar', points: f2(bal) }, utilLine];
  root.append(panels(4,
    cell('Credit card balances (all lenders)', ny('debt', 'Credit Card'), { f: T1, chg: 'pct' }),
    cell('Revolving credit: cards, overdrafts and credit lines (G.19)', fr('revol', 1e-6), { f: T1, chg: 'pct', when: 'm' }),
    cell('Credit card limits', lim, { f: T1, chg: 'pct' }),
    cell('Utilization: balances / limits', util, { f: pc(1), dec: 1 }),
    cell('Interest rate, accounts paying interest (G.19)', fr('apr_int'), { f: pc(2), when: 'q' }),
    cell('Delinquency rate (30+ days), banks', fr('dq_card'), { f: pc(2) }),
    cell('Net charge-off rate, banks', fr('co_card'), { f: pc(2) }),
    cell('New card accounts, large banks (quarter, millions)', fr('pf_newacc'), { f: (x) => x.toFixed(1), chg: 'pct' })));
  const specs = [
    { title: 'Card balances, $ trillions', src: `${SRC.nyfed}; ${SRC.g19}; ${SRC.h8}`, freq: 'q', yFmt: (x) => `$${x.toFixed(1)}T`, tipFmt: T1, series: [
      { name: 'Credit card debt, all lenders (NY Fed)', color: C.s1, points: ny('debt', 'Credit Card') },
      { name: 'Revolving credit: cards, overdrafts and lines (G.19)', color: C.accent, points: fr('revol', 1e-6) },
      { name: 'Card loans on bank books (H.8)', color: P[1], points: fr('h8_card', 1e-3) }] },
    { title: 'Limits, balances and utilization', src: SRC.nyfed, freq: 'q', yFmt: (x) => `$${x.toFixed(0)}T`, tipFmt: T1, y2Fmt: pc(0), series: limitSeries((x) => x),
      views: adults.length && cpi.length ? [['Total', {}], [`Per adult, ${new Date(cpiN[0]).getUTCFullYear()} dollars`, { yFmt: usd, tipFmt: usd, series: limitSeries(perAdult) }]] : null },
    { title: 'How much of their card limit people use, %', src: `${SRC.philly}; CFPB card market report (average, general purpose)`, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'Median: the middle account', color: C.s1, points: fr('pf_util50') }, { name: '75th percentile: three in four use less', color: P[1], points: fr('pf_util75') },
      { name: '90th percentile: nine in ten use less', color: C.accent, points: fr('pf_util90') },
      { name: 'Average, all general-purpose cards (CFPB)', color: C.ref, dots: true, points: Object.entries(b.cfpbReport?.util || {}).map(([y, v]) => [Date.UTC(+y, 11, 31), v]) }] },
    { title: 'New card accounts', src: `${SRC.philly}; ${SRC.cfpb}`, freq: 'q', yFmt: (x) => `${x.toFixed(0)}M`, tipFmt: (x) => `${x.toFixed(2)}M`, series: [
      { name: 'Large banks, millions a quarter', color: C.s1, type: 'bar', points: fr('pf_newacc') },
      { name: 'All lenders (CFPB), millions a month', color: C.accent, points: (b.cfpb?.orig_n || []).map(([d, v]) => [T(d), v]) }] },
    { title: 'Card interest rates, %', src: `${SRC.g19}; ${SRC.philly}`, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: [
      { name: 'Cards carrying a balance (G.19)', color: C.accent, points: fr('apr_int') }, { name: 'All cards (G.19)', color: C.s1, points: fr('apr_all') },
      { name: 'Store cards, usable at one shop (large banks)', color: P[1], points: fr('pf_apr_pl') }, { name: 'Fed funds rate', color: C.ref, dash: true, points: fr('ffr') }] },
    { title: 'Card delinquency, %', src: `${SRC.dq}; ${SRC.nyfed}`, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: [
      { name: 'Banks: 30+ days late, % of balances', color: C.s1, points: fr('dq_card') },
      { name: 'Balances newly 30+ days late, % a year (NY Fed)', color: C.accent, points: ny('new_dq30', 'CC') },
      { name: 'Balances newly 90+ days late, % a year (NY Fed)', color: P[4], points: ny('new_dq90', 'CC') }] },
    { title: 'Card charge-offs, % of balances a year', src: `${SRC.dq}; ${SRC.fdic}; ${SRC.philly}`, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: [
      { name: 'All commercial banks (Fed)', color: C.s1, points: fr('co_card') }, { name: 'All insured banks (call reports)', color: C.accent, points: ctx.r('card_nco') },
      { name: 'Large banks (Philadelphia Fed)', color: P[1], points: fr('pf_nco') }] },
    { title: 'Lending standards and demand, net % of banks', src: SRC.sloos, freq: 'q', yFmt: (x) => x.toFixed(0), tipFmt: (x) => `${x.toFixed(1)}`, zero: true, series: [
      { name: 'Tightening card standards', color: C.accent, points: fr('sloos_card') }, { name: 'Reporting stronger card demand', color: C.s1, points: fr('sloos_card_dem') }] },
    { title: 'Card applications and credit tightness, indexes', src: SRC.cfpb, freq: 'm', yFmt: (x) => x.toFixed(0), tipFmt: (x) => x.toFixed(1), series: [
      { name: 'Inquiry (application) index', color: C.s1, points: (b.cfpb?.inquiry || []).map(([d, v]) => [T(d), v]) },
      { name: 'Credit tightness index', color: C.accent, right: true, points: (b.cfpb?.tight || []).map(([d, v]) => [T(d), v]) }] },
    { title: 'How cardholders pay, % of accounts, large banks', src: SRC.philly, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'Pay the full balance', color: C.ok, points: fr('pf_full') }, { name: 'Pay only the minimum', color: C.bad, points: fr('pf_min') }] },
  ];
  const g = grid(root, ctx, specs);
  void g; void f;
  const ut = ['pf_util50', 'pf_util75', 'pf_util90'].map((k) => last(fr(k))?.[1]), store = last(fr('pf_apr_pl'))?.[1];
  root.append(...section('What the card terms mean', null, bullet([
    `Utilization is the share of a card's limit that is owed: $2,000 on a $10,000 limit is 20%.${ut.every((x) => x != null) ? ` At the largest banks the middle account uses ${ut[0].toFixed(0)}% of its limit, while one in ten uses ${ut[2].toFixed(0)}% or more; heavily used cards pull the overall average up.` : ''}`,
    'Revolving credit (G.19) is higher than credit card balances because it also takes in other open-ended borrowing, such as overdrafts and personal credit lines. The G.19 is the Federal Reserve\'s monthly report on consumer credit, built from lenders\' reports and adjusted for the season; the New York Fed counts only card balances, from a sample of people\'s credit files.',
    'Card loans on bank books (H.8) come from the Federal Reserve\'s weekly report on what commercial banks own and owe. They leave out cards from other lenders.',
    `Store cards, or "private label" cards, carry a shop's name and usually work only there. The line shows the yearly interest rate on purchases${store != null ? `, now ${store.toFixed(1)}% at the largest banks` : ''}.`,
    'FRED is the St. Louis Fed\'s free database, where many of these series are downloaded from.',
  ])));
  const cr = b.cfpbReport || {};
  const fees = panel('What cardholders paid in interest and fees, $ billions', 'CFPB, The Consumer Credit Card Market (2025)');
  root.append(...section('Interest and fees', 'The CFPB reports these every two years from the largest issuers\' data. These figures are from its 2025 report and are entered by hand, as the CFPB publishes them only in the report; the next edition is expected in 2027.', panels(1, fees.node)));
  fees.head.after(legend([{ name: '2022', color: C.ref, box: true }, { name: '2024', color: C.s1, box: true }]));
  barChart(fees.body, { cats: ['Interest charged', 'All fees', 'Late fees'], series: [
    { name: '2022', color: C.ref, values: { 'Interest charged': cr.interest?.['2022'], 'All fees': cr.fees?.['2022'] } },
    { name: '2024', color: C.s1, values: { 'Interest charged': cr.interest?.['2024'], 'All fees': cr.fees?.['2024'], 'Late fees': cr.late_fees?.['2024'] } }], yFmt: bn(0), label: 'Card interest and fees' });
  root.append(note(`Per-adult figures divide by everyone aged 16 and over, including people without a card, and are restated in ${cpiN ? fmt.month(cpiN[0]) : 'today\'s'} prices with the CPI (BLS, via FRED; calculated). The New York Fed figures are not seasonally adjusted. The Philadelphia Fed data cover the largest banks that report to the Fed\'s stress tests, most of the card market. The CFPB indexes are relative to the average of their first years.`));
}

// ---------------------------------------------------------------- asset quality
const DQ = [['all', 'All loans'], ['bus', 'Business'], ['cre', 'Commercial real estate'], ['mtg', 'Residential mortgages'], ['cons', 'Consumer'], ['card', 'Credit cards']];
function quality(root, ctx) {
  const { fr, r, ny } = ctx;
  root.append(panels(4,
    cell('Delinquency rate, all loans', fr('dq_all'), { f: pc(2) }),
    cell('Net charge-off rate, all loans', fr('co_all'), { f: pc(2) }),
    cell('Loans 30 to 89 days past due', r('pd30_rate'), { f: pc(2) }),
    cell('Loans 90+ days past due', r('pd90_rate'), { f: pc(2) }),
    cell('Nonaccrual loans', r('nonacc_rate'), { f: pc(2) }),
    cell('Loss allowance, % of loans', r('allow_rate'), { f: pc(2) }),
    cell('Allowance per $100 of noncurrent loans', r('coverage'), { f: (x) => `$${x.toFixed(0)}`, dec: 0 }),
    cell('Household debt newly 90+ days late (% a year)', ny('new_dq90', 'ALL'), { f: pc(2) })));
  // league table: each type now vs its 2019 level and its ten-year range
  const rows = DQ.map(([k, name]) => {
    const d = fr(`dq_${k}`), c = fr(`co_${k}`);
    const l = last(d), lc = last(c);
    const p19 = nearest(d, Date.UTC(2019, 9, 1)), c19 = nearest(c, Date.UTC(2019, 9, 1));
    const ten = d.filter((p) => p[0] >= l[0] - 10 * 365.25 * 864e5).map((p) => p[1]);
    return { name, dq: l[1], dq19: p19, co: lc?.[1], co19: c19, lo: Math.min(...ten), hi: Math.max(...ten), when: l[0] };
  });
  root.append(...section('Which loans are going bad', 'Latest quarter against Q4 2019, before the pandemic, and the range of the past ten years.', panels(1, h('section', { class: 'panel' }, table([
    { label: 'Loan type', get: (x) => x.name }, { label: `Delinquent, ${yrQ(rows[0].when)}`, num: true, get: (x) => pc(2)(x.dq) },
    { label: 'Q4 2019', num: true, get: (x) => (x.dq19 == null ? 'n/a' : pc(2)(x.dq19)) },
    { label: 'vs 2019', num: true, get: (x) => (x.dq19 == null ? '' : `${sg(2)(x.dq - x.dq19)} pts`), tone: (x) => (x.dq19 == null ? '' : x.dq - x.dq19 > 0.1 ? 'down' : x.dq - x.dq19 < -0.1 ? 'up' : '') },
    { label: '10-year low to high', num: true, get: (x) => `${x.lo.toFixed(2)} to ${x.hi.toFixed(2)}` },
    { label: 'Charge-offs', num: true, get: (x) => (x.co == null ? 'n/a' : pc(2)(x.co)) },
    { label: 'Charge-offs Q4 2019', num: true, get: (x) => (x.co19 == null ? 'n/a' : pc(2)(x.co19)) }], rows)))));
  const g = grid(root, ctx, [
    { title: 'Delinquency rates by loan type, % of loans 30+ days late', src: SRC.dq, span: true, tall: true, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: DQ.map(([k, name], i) => ({ name, color: i === 0 ? C.ref : P[i], dash: i === 0, points: fr(`dq_${k}`) })) },
    { title: 'Net charge-off rates by loan type, % a year', src: SRC.dq, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: DQ.map(([k, name], i) => ({ name, color: i === 0 ? C.ref : P[i], dash: i === 0, points: fr(`co_${k}`) })) },
    { title: 'Past-due and nonaccrual loans, % of loans', src: SRC.fdic, freq: 'q', yFmt: pc(1), tipFmt: pc(2), series: [
      { name: '30 to 89 days past due', color: P[4], type: 'bar', stack: true, points: r('pd30_rate') },
      { name: '90+ days past due', color: P[3], type: 'bar', stack: true, points: r('pd90_rate') },
      { name: 'Nonaccrual', color: C.bad, type: 'bar', stack: true, points: r('nonacc_rate') }] },
    { title: 'Credit loss allowance', src: SRC.fdic, freq: 'q', yFmt: pc(1), y2Fmt: (x) => `$${x.toFixed(0)}`, tipFmt: pc(2), series: [
      { name: 'Allowance, % of loans', color: C.s1, points: r('allow_rate') },
      { name: 'Allowance per $100 of noncurrent loans', color: C.accent, right: true, points: r('coverage'), fmt: (x) => `$${x.toFixed(0)}` }] },
    { title: 'Balances newly 30+ days late, % a year, by type', src: SRC.nyfed, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: [
      ['CC', 'Credit card'], ['AUTO', 'Auto'], ['STUDENT LOAN', 'Student loan'], ['MORTGAGE', 'Mortgage'], ['HELOC', 'Home equity line'], ['Total', 'All']]
      .map(([c, name], i) => ({ name, color: i === 5 ? C.ref : P[i], dash: i === 5, points: ny('new_dq30', c) })) },
    { title: 'Balances newly 90+ days late, % a year, by type', src: SRC.nyfed, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: [
      ['CC', 'Credit card'], ['AUTO', 'Auto'], ['STUDENT LOAN', 'Student loan'], ['MORTGAGE', 'Mortgage'], ['HELOC', 'Home equity line'], ['ALL', 'All']]
      .map(([c, name], i) => ({ name, color: i === 5 ? C.ref : P[i], dash: i === 5, points: ny('new_dq90', c) })) },
    { title: 'Mortgage transitions, % of accounts a quarter', src: SRC.nyfed, freq: 'q', yFmt: pc(1), tipFmt: pc(2), y2Fmt: pc(0), series: [
      { name: 'Current to 30 to 60 days late', color: C.s1, points: ny('mtg_tr_cur', 'To 30-60 days late') },
      { name: '30 to 60 days late, then cured', color: C.ok, right: true, points: ny('mtg_tr_late', 'To current') },
      { name: '30 to 60 days late, then 90+', color: C.bad, right: true, points: ny('mtg_tr_late', 'To 90+ days late') }] },
    { title: 'People with a new foreclosure or bankruptcy, thousands a quarter', src: SRC.nyfed, freq: 'q', yFmt: (x) => x.toFixed(0), tipFmt: (x) => `${x.toFixed(0)}K`, series: [
      { name: 'Foreclosures', color: C.s1, points: ny('fc_bk', 'foreclosure') }, { name: 'Bankruptcies', color: C.accent, points: ny('fc_bk', 'bankruptcy') }] },
  ]);
  void g;
  root.append(note('Delinquency and charge-off rates by type are the Federal Reserve\'s, for all commercial banks, seasonally adjusted. Past-due, nonaccrual and allowance figures are summed from every insured institution\'s call report. Transition rates from the New York Fed cover all lenders on consumer credit files; the delinquency flows are four-quarter rates.'));
}

// ---------------------------------------------------------------- mortgages
function mortgages(root, ctx) {
  const { b, fr, ny, params, setParam } = ctx;
  const nm = b.nmdb || {};
  const NM = (file, s, mk = 'all') => (nm[file]?.[s]?.[mk] || []).map(([d, v]) => [T(d), v]);
  const mtgDebt = ny('debt', 'Mortgage'), heloc = ny('debt', 'HE Revolving');
  const T2 = (x) => `$${x.toFixed(2)}T`;
  const newRate = NM('new', 'AVE_INTRATE'), outRate = NM('out', 'AVE_INTRATE');
  const hpiY = yoy(fr('hpi_m'));
  root.append(panels(4,
    cell('Mortgage debt (NY Fed)', mtgDebt, { f: T2, chg: 'pct' }),
    cell('30-year fixed mortgage rate (Freddie Mac)', fr('mort30'), { f: pc(2), when: 'm' }),
    cell('Rate on new mortgages (FHFA)', newRate, { f: pc(1), dec: 1 }),
    cell('Rate on all outstanding mortgages (FHFA)', outRate, { f: pc(1), dec: 1 }),
    cell('House prices, % over a year (FHFA)', hpiY, { f: pc(1), dec: 1, when: 'm' }),
    cell('Mortgages 90+ days late or in foreclosure (FHFA)', NM('perf', 'P90DL'), { f: pc(1), dec: 1 }),
    cell('Mortgage originations, quarter (NY Fed)', ny('mtg_orig', 'TOTAL'), { f: bn(0), chg: 'pct' }),
    cell('Home equity lines (NY Fed)', heloc, { f: T2, chg: 'pct' })));

  // HMDA: applications and outcomes by year
  const H = b.hmda || {};
  const years = Object.keys(H).filter((y) => H[y]?.n?.orig).sort();
  if (years.length) {
    const PURP = [['purchase', 'Home purchase'], ['refi', 'Refinance'], ['cashout', 'Cash-out refinance'], ['improve', 'Home improvement'], ['all', 'All purposes']];
    let purp = PURP.some(([k]) => k === params.get('p')) ? params.get('p') : 'purchase';
    const get = (y, act, p) => { const x = H[y].n[act] || {}; return p === 'all' ? Object.values(x).reduce((a, v) => a + v[0], 0) : (x[p]?.[0] || 0); };
    const box = h('div');
    const ctl = controls(control('Loan purpose', seg(PURP, purp, (v) => { purp = v; setParam('p', v === 'purchase' ? null : v); drawH(); }, 'Loan purpose')));
    const drawH = () => {
      const pOut = panel('Mortgage applications by outcome, millions', SRC.hmda);
      const pDen = panel('Denial rate, % of decided applications', SRC.hmda);
      box.replaceChildren(panels(2, pOut.node, pDen.node));
      const ACT = [['orig', 'Originated', C.s1], ['approved', 'Approved, not taken', P[1]], ['denied', 'Denied', C.bad], ['withdrawn', 'Withdrawn', C.ref], ['incomplete', 'Closed as incomplete', P[5]]];
      pOut.head.after(legend(ACT.map(([, n2, c]) => ({ name: n2, color: c, box: true }))));
      barChart(pOut.body, { cats: years, stacked: true, series: ACT.map(([a, n2, c]) => ({ name: n2, color: c, values: Object.fromEntries(years.map((y) => [y, get(y, a, purp) / 1e6])) })), yFmt: (x) => `${x.toFixed(1)}M`, label: 'Applications by outcome' });
      const den = (y, p) => { const o = get(y, 'orig', p), a = get(y, 'approved', p), d = get(y, 'denied', p); return o + a + d ? (d / (o + a + d)) * 100 : null; };
      pDen.head.after(legend(PURP.slice(0, 4).map(([k, n2], i) => ({ name: n2, color: P[i], box: true }))));
      barChart(pDen.body, { cats: years, series: PURP.slice(0, 4).map(([k, n2], i) => ({ name: n2, color: P[i], values: Object.fromEntries(years.map((y) => [y, den(y, k)])) })), yFmt: pc(0), label: 'Denial rates by purpose' });
    };
    root.append(...section('Applications, approvals and denials', 'Every home loan application that lenders report under the Home Mortgage Disclosure Act, by the year of the decision. Denial rate = denied / (originated + approved but not taken + denied).', ctl, box));
    drawH();
    // loan type mix
    const LT = [['conventional', 'Conventional'], ['fha', 'FHA'], ['va', 'VA'], ['usda', 'USDA']];
    const pT = panel('Originations by loan type, % of loans', SRC.hmda);
    pT.head.after(legend(LT.map(([, n2], i) => ({ name: n2, color: P[i], box: true }))));
    root.append(panels(1, pT.node));
    barChart(pT.body, { cats: years, stacked: true, series: LT.map(([k, n2], i) => ({ name: n2, color: P[i], values: Object.fromEntries(years.map((y) => { const t = Object.values(H[y].type || {}).reduce((a, v) => a + v[0], 0); return [y, t ? ((H[y].type[k]?.[0] || 0) / t) * 100 : null]; })) })), yFmt: pc(0), label: 'Loan type mix' });
    // state map
    const stYears = years.filter((y) => Object.keys(H[y].st || {}).length > 40);
    if (stYears.length) {
      let y = stYears.includes(params.get('y')) ? params.get('y') : stYears[stYears.length - 1];
      let m = ['count', 'amount', 'denial', 'growth'].includes(params.get('m')) ? params.get('m') : 'count';
      let st = GRID[params.get('st')] ? params.get('st') : 'TX';
      const mapBox = h('div');
      const val = (c, yy = y) => { const x = H[yy]?.st?.[c]; if (!x) return null; const o = x.orig?.[0] || 0, a = x.approved?.[0] || 0, d = x.denied?.[0] || 0;
        if (m === 'count') return o / 1000; if (m === 'amount') return x.orig?.[1] ?? null; if (m === 'denial') return o + a + d ? (d / (o + a + d)) * 100 : null;
        const prev = H[String(+yy - 1)]?.st?.[c]?.orig?.[0]; return prev ? (o / prev - 1) * 100 : null; };
      const MF = { count: (v) => `${v.toFixed(v >= 100 ? 0 : 1)}K`, amount: (v) => `$${v.toFixed(v >= 10 ? 0 : 1)}B`, denial: pc(1), growth: sg(0, '%') };
      const drawMap = () => {
        const codes = Object.keys(GRID);
        const vals = codes.map((c) => val(c));
        const sc = scale(vals, m === 'growth' ? [-20, -5, 5, 20] : null, MF[m]);
        const p = h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, `Home-purchase loans by state, ${y}: ${{ count: 'number originated', amount: '$ originated', denial: 'denial rate', growth: 'change in number from a year earlier' }[m]}`), h('span', { class: 'src' }, SRC.hmda)),
          tileMap(codes, { value: (c) => { const v2 = val(c); return v2 == null ? null : { n: v2, text: MF[m](v2) }; }, label: (c) => `${c}: ${val(c) == null ? 'n/a' : MF[m](val(c))}`,
            fill: (v2) => sc.fill(v2.n), strong: (v2) => sc.strong(v2.n), selected: st, onPick: (c) => { st = c; setParam('st', c); drawMap(); } }),
          h('ul', { class: 'legend' }, sc.legend.map(([c, t]) => h('li', {}, h('span', { class: 'sw box', style: `background:${c}` }), t))));
        const line = panel(`${st}: home-purchase loans by year`, SRC.hmda);
        mapBox.replaceChildren(panels(2, p, line.node));
        line.head.after(legend([{ name: 'Originated (thousands)', color: C.s1, box: true }, { name: 'Denied (thousands)', color: C.bad, box: true }]));
        barChart(line.body, { cats: stYears, series: [
          { name: 'Originated', color: C.s1, values: Object.fromEntries(stYears.map((yy) => [yy, (H[yy].st[st]?.orig?.[0] || 0) / 1000])) },
          { name: 'Denied', color: C.bad, values: Object.fromEntries(stYears.map((yy) => [yy, (H[yy].st[st]?.denied?.[0] || 0) / 1000])) }], yFmt: (x) => `${x.toFixed(0)}K`, label: `${st} home-purchase loans` });
      };
      const yearSel = control('Year', select(stYears.slice().reverse().map((x) => [x, x]), y, (v) => { y = v; setParam('y', v); drawMap(); }, 'Year'));
      root.append(...section('Mortgage lending by state', 'Home-purchase loans for owner-occupied and other homes, first and subordinate liens. Pick a state to see its history.',
        controls(control('Map shows', seg([['count', 'Loans made'], ['amount', '$ lent'], ['denial', 'Denial rate'], ['growth', 'Change on a year']], m, (v) => { m = v; setParam('m', v === 'count' ? null : v); drawMap(); }, 'Map shows')), yearSel), mapBox));
      drawMap();
    }
  }

  // FHFA NMDB and house prices
  const lockGap = outRate.map(([t, v]) => { const n2 = nearest(newRate, t); return n2 == null ? null : [t, n2 - v]; }).filter(Boolean);
  const BUCK = [['PCT_INTRATE_LT_3', 'Under 3%'], ['PCT_INTRATE_3_4', '3% to 4%'], ['PCT_INTRATE_4_5', '4% to 5%'], ['PCT_INTRATE_5_6', '5% to 6%'], ['PCT_INTRATE_GE_6', '6% and over']];
  const scoreBars = [['760+', '760 and over'], ['720-759', '720 to 759'], ['660-719', '660 to 719'], ['620-659', '620 to 659'], ['<620', 'Under 620']]
      .map(([c, n2], i) => ({ name: n2, color: P[i], type: 'bar', stack: true, points: ny('mtg_orig', c) }));
  const g = grid(root, ctx, [
    { title: 'The lock-in: rate on new mortgages vs all outstanding, %', src: `${SRC.nmdb}; Freddie Mac via FRED`, span: true, freq: 'q', yFmt: pc(0), tipFmt: pc(2), series: [
      { name: 'New mortgages, average rate', color: C.accent, points: newRate }, { name: 'All outstanding mortgages, average rate', color: C.s1, points: outRate },
      { name: '30-year fixed, market (Freddie Mac)', color: C.ref, dash: true, points: toQEnd(qAvg(fr('mort30'))) }] },
    { title: 'Outstanding mortgages by interest rate, % of loans', src: SRC.nmdb, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: BUCK.map(([k, n2], i) => ({ name: n2, color: P[i], type: 'bar', stack: true, points: NM('out', k) })) },
    { title: 'New mortgages, thousands a quarter', src: SRC.nmdb, freq: 'q', yFmt: (x) => (x >= 1000 ? `${(x / 1000).toFixed(1)}M` : `${x.toFixed(0)}K`), tipFmt: (x) => `${x.toFixed(0)}K`, series: [
      { name: 'Home purchase', color: C.s1, type: 'bar', stack: true, points: NM('new', 'TOT_ORIG', 'purchase') },
      { name: 'Refinance', color: C.accent, type: 'bar', stack: true, points: NM('new', 'TOT_ORIG', 'refi') }] },
    { title: 'Who gets a new mortgage: credit score and debt-to-income', src: SRC.nmdb, freq: 'q', yFmt: (x) => x.toFixed(0), y2Fmt: pc(0), tipFmt: (x) => x.toFixed(0), series: [
      { name: 'Average VantageScore', color: C.s1, points: NM('new', 'AVE_VANTAGESCR') },
      { name: 'Average debt-to-income, %', color: C.accent, right: true, points: NM('new', 'AVE_DTI'), fmt: pc(1) }] },
    { title: 'New mortgages: first-time buyers and government-backed loans, %', src: SRC.nmdb, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'First-time buyers, % of purchase loans', color: C.s1, points: NM('new', 'PCT_FTHB', 'purchase') },
      { name: 'FHA, VA and other government, % of loans', color: C.accent, points: NM('new', 'PCT_GOVERNMENT') },
      { name: 'Cash-out, % of refinances', color: P[1], points: NM('new', 'PCT_CASHOUT', 'refi') }] },
    { title: 'Mortgage performance, % of loans', src: SRC.nmdb, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: '30 to 89 days late', color: P[4], points: NM('perf', 'P3089DL') }, { name: '90+ days late or in foreclosure', color: C.bad, points: NM('perf', 'P90DL') },
      { name: 'In forbearance', color: C.s1, points: NM('perf', 'PFORB') }, { name: 'In foreclosure', color: P[5], points: NM('perf', 'PFORECL') }] },
    { title: '90+ days late by market, % of loans', src: SRC.nmdb, freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'FHA, VA and other government', color: C.accent, points: NM('perf', 'P90DL', 'gov') },
      { name: 'Fannie Mae and Freddie Mac', color: C.s1, points: NM('perf', 'P90DL', 'gse') }, { name: 'Other conventional (banks\' own books, jumbo)', color: P[1], points: NM('perf', 'P90DL', 'oth') }] },
    { title: 'Mortgage debt outstanding, $ trillions', src: `${SRC.nyfed}; Federal Reserve Z.1 via FRED; ${SRC.nmdb}`, freq: 'q', yFmt: (x) => `$${x.toFixed(0)}T`, tipFmt: T2, zero: true, series: [
      { name: 'Mortgages on credit files (NY Fed)', color: C.s1, points: mtgDebt }, { name: 'Home equity lines (NY Fed)', color: P[1], points: heloc },
      { name: 'Household 1-4 family mortgages (Fed Z.1)', color: C.accent, points: fr('mtg_debt', 1e-6) }, { name: 'Outstanding first liens (FHFA)', color: C.ref, dash: true, points: NM('out', 'TOT_UPB').map(([t, v]) => [t, v / 1000]) }] },
    { title: 'Mortgage originations by credit score', src: `${SRC.nyfed}; mix calculated`, freq: 'q', yFmt: bn(0), tipFmt: bn(0), series: scoreBars,
      views: [['Mix, %', { series: mixOf(scoreBars), yFmt: pc(0), tipFmt: pc(1) }], ['$ billions a quarter', {}]] },
    { title: 'House prices, % over a year', span: true, src: SRC.hpi, freq: 'm', yFmt: pc(0), tipFmt: pc(1), zero: true, series: [
      { name: 'Purchase-only index (monthly)', color: C.s1, points: hpiY }, { name: 'All-transactions index (quarterly)', color: C.accent, points: yoy(fr('hpi_q')) }] },
  ]);
  void g;
  root.append(note(`The gap between the rate on new loans and the rate on loans already outstanding (${lockGap.length ? `${last(lockGap)[1].toFixed(2)} points in ${yrQ(last(lockGap)[0])}` : 'n/a'}) is the "lock-in": owners with cheap fixed-rate loans have little reason to move or refinance. HMDA's loan-level rates cannot be summed through its public interface, so mortgage pricing here uses the FHFA database (rates on new and outstanding loans) and Freddie Mac's weekly survey.`));
  // state house prices
  const hs = b.hpiState || {};
  if (Object.keys(hs).length > 40) {
    let sel = 'CA';
    const box = h('div');
    const codes = Object.keys(GRID);
    const drawHs = () => {
      const sc = scale(codes.map((c) => hs[c]?.yoy), [-2, 0, 3, 6], pc(0));
      box.replaceChildren(h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, `House prices by state, % over a year to ${yrQ(T(Object.values(hs)[0].date))}`), h('span', { class: 'src' }, SRC.hpi)),
        tileMap(codes, { value: (c) => (hs[c]?.yoy == null ? null : { n: hs[c].yoy, text: sg(1, '%')(hs[c].yoy) }), label: (c) => `${c}: ${hs[c] ? `${sg(1, '%')(hs[c].yoy)} in a year, ${sg(0, '%')(hs[c].y5)} in five years` : 'n/a'}`,
          fill: (v2) => sc.fill(v2.n), strong: (v2) => sc.strong(v2.n), selected: sel, onPick: (c) => { sel = c; drawHs(); } }),
        h('ul', { class: 'legend' }, sc.legend.map(([c, t]) => h('li', {}, h('span', { class: 'sw box', style: `background:${c}` }), t))),
        note(`${sel}: ${hs[sel] ? `${sg(1, '%')(hs[sel].yoy)} over the past year, ${sg(0, '%')(hs[sel].y5)} over five years` : 'n/a'} (FHFA all-transactions index).`)));
    };
    root.append(panels(1, box));
    drawHs();
  }
}

// ---------------------------------------------------------------- interest and noninterest income, bank by bank
function incomeMix(root, m) {
  const share = (a2) => (a2 && a2[0] + a2[1] > 0 && a2[0] >= 0 && a2[1] >= 0 ? (a2[1] / (a2[0] + a2[1])) * 100 : null);
  const G = Object.entries(m.groups).map(([k, g]) => { const v = g.v.map(([y, i, n]) => [y, share([i, n]), i, n]); return { k, name: g.name, v, first: v[0], now: v[v.length - 1] }; }).sort((x, y) => y.now[1] - x.now[1]);
  const y1 = Math.max(...G.map((g) => g.now[0])), y0 = Math.min(...G.map((g) => g.first[0]));
  const up = G.filter((g) => g.now[1] > g.first[1]).length;
  root.append(...section(`Interest or fees? ${G.length} large US bank groups`, `Whole groups, including the securities firm, from their annual reports. In ${y1} noninterest income ranged from ${G[G.length - 1].now[1].toFixed(0)}% of revenue at ${G[G.length - 1].name} to ${G[0].now[1].toFixed(0)}% at ${G[0].name}. Its share rose at ${up} of the ${G.length} since ${y0} and fell at ${G.length - up}.`));
  const SG = 'Company 10-K annual reports, SEC EDGAR; mix calculated';
  const bar = panel(`Income mix by bank group, ${y1}, % of revenue`, SG, { cls: 'span-all' });
  bar.head.after(legend([{ name: 'Net interest income', color: C.s1, box: true }, { name: 'Noninterest income', color: C.accent, box: true }]));
  const tidy = { 'American Express': 'Amex', 'Morgan Stanley': 'Morgan St.', 'Goldman Sachs': 'Goldman', 'Northern Trust': 'N. Trust', 'Bank of America': 'BofA', 'JPMorgan Chase': 'JPMorgan', 'Charles Schwab': 'Schwab', 'Capital One': 'Cap. One', 'Fifth Third': 'Fifth 3rd', 'Wells Fargo': 'Wells', 'State Street': 'State St.' };
  const nm = (g) => tidy[g.name] || g.name;
  const phone = window.innerWidth < 640, shown = phone ? G.slice(0, 5).concat(G.slice(-3)) : G; // eight names fit a phone; the table lists them all
  barChart(bar.body, { cats: shown.map(nm), stacked: true, label: 'Income mix by bank group', allLabels: true, yFmt: (v) => `${v.toFixed(0)}%`, series: [
    { name: 'Net interest income', color: C.s1, values: Object.fromEntries(shown.map((g) => [nm(g), (100 - g.now[1]) * 0.99999])) }, { name: 'Noninterest income', color: C.accent, values: Object.fromEntries(shown.map((g) => [nm(g), g.now[1] * 0.99999])) }] });
  root.append(panels(1, bar.node));
  const cell10 = (g, y) => g.v.find((v) => v[0] === y)?.[1];
  const yrs = []; for (let y = y0; y <= y1; y++) yrs.push(y);
  root.append(h('details', { class: 'more-table', open: phone ? null : '' }, h('summary', {}, `Every year, ${y0} to ${y1}: noninterest income as a share of revenue`), panels(1, h('section', { class: 'panel' }, table([
    { label: 'Bank group', get: (g) => g.name }, ...yrs.map((y) => ({ label: String(y), num: true, get: (g) => (cell10(g, y) == null ? 'n/a' : `${cell10(g, y).toFixed(0)}%`) })),
    { label: 'Change', num: true, get: (g) => `${sg(1)(g.now[1] - g.first[1])} pts` }, { label: `Revenue ${y1}`, num: true, get: (g) => `$${((g.now[2] + g.now[3]) / 1000).toFixed(1)}B` },
  ], G)))));

  // every insured bank: by size, and any one of them
  const t = m.periods.map(T), lastLabel = m.partial ? `first ${+m.asof.slice(5, 7)} months of ${m.asof.slice(0, 4)}` : m.asof.slice(0, 4);
  const small = m.sizes[m.sizes.length - 1], big = m.sizes[0], n = t.length - 1;
  root.append(...section(`Every insured bank: ${fmt.num(m.banks.length, 0)} of them`, `Most banks live on interest. At the typical bank with under $1 billion of assets, noninterest income was ${small[1][n][2].toFixed(0)}% of revenue in the ${lastLabel}, down from ${small[1][0][2].toFixed(0)}% in ${m.periods[0].slice(0, 4)}. At the typical bank ${big[0]} it was ${big[1][n][2].toFixed(0)}%. These figures cover what is booked inside the insured bank.`));
  const szP = panel('Noninterest income at the typical bank, % of revenue, by bank size', `${SRC.fdic}; median calculated`), bkP = panel('Pick any bank: noninterest income, % of revenue', `${SRC.fdic}; calculated`);
  szP.head.after(legend(m.sizes.map(([name], i) => ({ name: name[0].toUpperCase() + name.slice(1), color: P[i] }))));
  timeChart(szP.body, { freq: 'y', zero: true, yFmt: pc(0), tipFmt: pc(1), label: 'Median noninterest share by bank size', series: m.sizes.map(([name, v], i) => ({ name: name[0].toUpperCase() + name.slice(1), color: P[i], points: v.map((x, j) => [t[j], x[2]]).filter((p) => p[1] != null) })) });
  const title = (b2) => `${b2[1]}, ${b2[2]}, ${b2[3]}`;
  const listId = 'bank-names', find = h('input', { type: 'search', class: 'bank-find', list: listId, placeholder: 'Type a bank or city', 'aria-label': 'Find a bank' });
  const opts = h('datalist', { id: listId }), read = h('p', { class: 'lag-read', 'aria-live': 'polite' }), leg = h('div');
  const drawBank = (b2) => {
    const pts = b2[5].map((v, i) => [t[i], share(v)]).filter((p) => p[1] != null), v = b2[5][n];
    const sz = m.sizes.findIndex(([, ], i) => b2[4] >= [250000, 50000, 10000, 1000, 0][i]);
    const typical = m.sizes[sz][1].map((x, j) => [t[j], x[2]]);
    leg.replaceChildren(legend([{ name: b2[1], color: C.accent }, { name: `Typical bank ${m.sizes[sz][0]}`, color: C.ref, dash: true }]));
    read.replaceChildren(h('strong', {}, `${title(b2)}. `), `Assets of ${b2[4] >= 1000 ? `$${fmt.num(b2[4] / 1000, 1)} billion` : `$${b2[4]} million`}. In the ${lastLabel}: net interest income ${fmtK(v[0])}, noninterest income ${fmtK(v[1])}${share(v) == null ? '; no meaningful share, because one of them is negative or both are zero.' : `, a ${share(v).toFixed(1)}% share.`}`);
    timeChart(bkP.body, { freq: 'y', zero: true, yFmt: pc(0), tipFmt: pc(1), label: `Noninterest share at ${b2[1]}`, series: [{ name: b2[1], color: C.accent, points: pts }, { name: 'Typical bank of this size', color: C.ref, dash: true, points: typical }] });
  };
  const fmtK = (k) => (k == null ? 'n/a' : Math.abs(k) >= 1e6 ? `$${(k / 1e6).toFixed(1)} billion` : `$${(k / 1e3).toFixed(1)} million`);
  find.addEventListener('input', () => {
    const w = find.value.trim().toLowerCase(), exact = m.banks.find((b2) => title(b2).toLowerCase() === w);
    if (exact) { drawBank(exact); return; }
    const words = w.split(/[\s,]+/).filter(Boolean);
    opts.replaceChildren(...(w.length < 2 ? [] : m.banks.filter((b2) => { const s2 = title(b2).toLowerCase(); return words.every((x) => s2.includes(x)); }).slice(0, 30).map((b2) => h('option', { value: title(b2) }))));
  });
  find.addEventListener('keydown', (e) => { if (e.key === 'Enter' && opts.firstChild) { find.value = opts.firstChild.value; drawBank(m.banks.find((b2) => title(b2) === find.value)); } });
  bkP.head.after(find, opts, read, leg);
  root.append(panels(2, szP.node, bkP.node));
  drawBank(m.banks[0]);
  root.append(note(`Revenue here is net interest income plus noninterest income. Banks are listed by charter, so a group with two banks appears twice. Yearly figures are the full year; the last point is the ${lastLabel}. A bank that has merged away is not listed, and a bank that absorbed others shows its own history. "Typical" is the median bank of that size.`));
}

// ---------------------------------------------------------------- investment banking detail
const IB_ACT = [['adv', 'M&A and advisory'], ['ecm', 'Equity underwriting (ECM)'], ['dcm', 'Debt underwriting (DCM)']];
const IB_MK = [['fic', 'Fixed income, currencies and commodities'], ['eqm', 'Equities']];
const IB_FIVE = ['JPM', 'GS', 'MS', 'BAC', 'C'];
const IB_ALL = ['JPM', 'GS', 'MS', 'BAC', 'C', 'BCS', 'DB', 'JEF', 'EVR', 'UBS'];
const IB_SHORT = { JPM: 'JPMorgan', GS: 'Goldman Sachs', MS: 'Morgan Stanley', BAC: 'Bank of America', C: 'Citi', BCS: 'Barclays', DB: 'Deutsche Bank', JEF: 'Jefferies', EVR: 'Evercore', UBS: 'UBS' };
const IB_TINY = { JPM: 'JPM', GS: 'Goldman', MS: 'Morgan St.', BAC: 'BofA', C: 'Citi', BCS: 'Barclays', DB: 'Deutsche', JEF: 'Jefferies', EVR: 'Evercore', UBS: 'UBS' };
const bnM = (d = 1) => (v) => (v == null ? 'n/a' : `$${(v / 1000).toFixed(d)}B`);
const yrT = (y) => Date.UTC(+y, 0, 1);
const bF = (v) => `$${+v.toFixed(1)}B`;
function ib(root, ctx) {
  const { q, b, params, setParam, F } = ctx;
  const I = b.ib?.banks;
  if (!I) { root.append(failed('Bank 10-K data', new Error('missing'))); return; }
  // ---- data: dollars, millions; Barclays and Deutsche Bank converted at the year's average exchange rate
  const fxY = (k) => Object.fromEntries((F[k] || []).map(([d, v]) => [+d.slice(0, 4), v]));
  const FX = { GBP: fxY('fx_gbp'), EUR: fxY('fx_eur'), USD: null };
  const banks = IB_ALL.filter((bk) => I[bk]);
  const raw = (bk, k) => Object.fromEntries((I[bk]?.series?.[k] || []).map(([y, v]) => [y, v]));
  const ser = (bk, k) => {
    const r = raw(bk, k), cur = I[bk]?.cur || 'USD';
    if (cur === 'USD') return r;
    return Object.fromEntries(Object.entries(r).map(([y, v]) => [y, FX[cur][y] ? v * FX[cur][y] : null]));
  };
  // fees a bank reports without a split: Evercore's underwriting, UBS's underwriting since 2021, all of Barclays' fees before 2019
  const unsplit = (bk, y) => (ser(bk, 'ecm')[y] != null ? 0 : ser(bk, 'uw')[y] ?? ser(bk, 'fee')[y] ?? null);
  const tot = (bk, y) => {
    const parts = IB_ACT.map(([k]) => ser(bk, k)[y]).filter((x) => x != null), rest = unsplit(bk, y);
    return rest == null || (rest === 0 && parts.length < 3) ? null : parts.reduce((a2, c) => a2 + c, rest);
  };
  const years = [...new Set(IB_FIVE.flatMap((bk) => (I[bk].series.adv || []).map((p) => p[0])))].sort();
  const yN = years[years.length - 1], y0 = years[0];
  const sum5 = (k, y) => { const v = IB_FIVE.map((bk) => ser(bk, k)[y]); return v.every((x) => x != null) ? v.reduce((a2, c) => a2 + c, 0) : null; };
  const all5 = (y) => { const v = IB_ACT.map(([k]) => sum5(k, y)); return v.every((x) => x != null) ? v.reduce((a2, c) => a2 + c, 0) : null; };
  // all ten: total fees, and one activity over the banks that report it
  const all10 = (y) => { const v = banks.map((bk) => tot(bk, y)); return v.every((x) => x != null) ? v.reduce((a2, c) => a2 + c, 0) : null; };
  const sum10 = (k, y) => banks.reduce((a2, bk) => a2 + (ser(bk, k)[y] || 0), 0);
  const rest10 = (y) => banks.reduce((a2, bk) => a2 + (unsplit(bk, y) || 0), 0);
  const TEN = `${['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][banks.length] || banks.length}`;
  const chg = (x, y) => (x == null || y == null || !y ? null : (x / y - 1) * 100);
  const cagr = (x, y, n) => (x > 0 && y > 0 && n > 0 ? ((x / y) ** (1 / n) - 1) * 100 : null);
  const firstY = (bk) => years.find((y) => tot(bk, y) != null);
  // the five big US banks in colour; the others in a quiet grey, named by their end labels (hover one to pick it out)
  const bankCol = Object.fromEntries(IB_ALL.map((bk, i) => [bk, IB_FIVE.includes(bk) ? P[i] : C.ref]));
  const filed = banks.map((bk) => I[bk].filed).filter(Boolean).sort().slice(-1)[0];
  const SRCB = `${SRC.tenk}, FY${y0} to FY${yN} (latest filed ${filed ? fmt.date(Date.parse(filed)) : 'n/a'})`;
  const srcR = `${SRCB} · Reported`, srcC = `${SRCB} · Calculated; Barclays and Deutsche Bank converted to dollars at annual average exchange rates (Fed H.10)`, UNS = 'Not split by the bank';
  const actCol = [P[0], P[2], P[4]];
  // ---- B1: the headline, written from the numbers
  const peakY = years.reduce((m, y) => (all10(y) > all10(m) ? y : m), years[0]);
  const rank = banks.filter((bk) => tot(bk, yN) != null).sort((x, y) => tot(y, yN) - tot(x, yN));
  const growth = banks.map((bk) => ({ bk, g: cagr(tot(bk, yN), tot(bk, firstY(bk)), yN - firstY(bk)), from: firstY(bk) })).filter((x) => x.g != null).sort((x, y) => y.g - x.g);
  const c1 = chg(all10(yN), all10(yN - 1));
  const headline = `${TEN[0].toUpperCase()}${TEN.slice(1)} big banks' IB fees ${c1 >= 0 ? 'rose' : 'fell'} ${Math.abs(c1).toFixed(0)}% to $${(all10(yN) / 1000).toFixed(1)}\u00a0billion in ${yN}${peakY === yN ? ', a ten-year high' : `, still ${Math.abs(chg(all10(yN), all10(peakY))).toFixed(0)}% short of ${peakY}`}`;
  const dek = `The ${TEN} banks tracked here earned $${(all10(yN) / 1000).toFixed(1)} billion in investment banking fees${peakY === yN ? '' : `, against $${(all10(peakY) / 1000).toFixed(1)} billion at the ${peakY} peak`}. ${IB_SHORT[rank[0]]} led with ${bnM(1)(tot(rank[0], yN))}; ${IB_SHORT[growth[0].bk]} grew fastest, ${growth[0].g.toFixed(0)}% a year since ${growth[0].from}. The five largest US banks took ${((all5(yN) / all10(yN)) * 100).toFixed(0)}% of the total, against ${((all5(y0) / all10(y0)) * 100).toFixed(0)}% in ${y0}.`;
  const ct = root.querySelector('.cover-text'); // the headline goes on the cover; the detail sits under it
  if (ct) ct.append(h('p', { class: 'cover-sub' }, `${headline}.`));
  // ---- noninterest income of all insured banks (call reports)
  const NI = [['ni_trd', 'Trading revenue'], ['ni_ib', 'Investment banking, advisory, brokerage and underwriting fees'], ['ni_fid', 'Fiduciary (trust and custody) income'],
    ['ni_svc', 'Service charges on deposit accounts'], ['ni_srv', 'Loan servicing and securitization income'], ['ni_ins', 'Insurance commissions and underwriting'],
    ['ni_oth', 'All other (card and other fees, net gains on asset sales)']];
  root.append(...section('Noninterest income of all insured banks', 'Fee and trading income booked inside FDIC-insured banks, by source, every quarter. Net interest income is what banks earn on loans and securities less what they pay depositors and lenders; noninterest income is everything else. Most investment banking and much trading at the big groups happens in broker-dealer affiliates outside the bank, so these figures understate it; the fee figures further down cover each whole group.'));
  root.append(panels(3,
    cell('Noninterest income, quarter', q('nonii'), { f: bn(1), chg: 'pct' }),
    cell('Trading revenue, quarter', q('ni_trd'), { f: bn(1), chg: 'pct' }),
    cell('Investment banking and brokerage fees, quarter', q('ni_ib'), { f: bn(2), chg: 'pct' })));
  const netInt = q('nii'), feeInc = q('nonii'), paid = q('intinc').map(([t, v], i) => [t, v - netInt[i][1]]);
  const TI = [['Net interest income', C.s1, netInt], ['Noninterest income', C.accent, feeInc]].map(([name, color, points]) => ({ name, color, type: 'bar', stack: true, points }));
  const gross = [['Interest kept, after paying depositors and lenders', C.s1, netInt], ['Interest paid out', C.ref, paid], ['Noninterest income', C.accent, feeInc]].map(([name, color, points]) => ({ name, color, type: 'bar', stack: true, points }));
  grid(root, ctx, [
    { title: 'Interest against noninterest income, all insured banks', src: `${SRC.fdic}; mix calculated`, freq: 'q', span: 2, series: TI, yFmt: bn(0), tipFmt: bn(1),
      views: [['Mix, %', { series: mixOf(TI), yFmt: pc(0), tipFmt: pc(1) }], ['$ billions', {}], ['Before interest paid, %', { series: mixOf(gross), yFmt: pc(0), tipFmt: pc(1) }]] },
    { title: 'Noninterest income by source, $ billions a quarter', src: `${SRC.fdic} · Reported; "All other" is calculated as the remainder`, freq: 'q', yFmt: bn(0), tipFmt: bn(1), span: 2, tall: true, animate: true,
      series: NI.map(([k, n], i) => ({ name: n, color: P[i], type: 'bar', stack: true, points: q(k) })) },
    { title: 'Trading revenue, $ billions a quarter', src: SRC.fdic, freq: 'q', yFmt: bn(0), tipFmt: bn(1), animate: true, series: [{ name: 'Trading revenue', color: P[0], type: 'bar', points: q('ni_trd') }] },
    { title: 'Investment banking, advisory, brokerage and underwriting fees, $ billions a quarter', src: SRC.fdic, freq: 'q', yFmt: bn(1), tipFmt: bn(2), animate: true, series: [{ name: 'IB and brokerage fees', color: P[1], type: 'bar', points: q('ni_ib') }] },
  ]);
  if (ctx.mix) incomeMix(root, ctx.mix);
  root.append(...section('Investment banking fees', dek));
  // ---- B2: one hero chart
  const NOTES = [{ t: yrT(2020), label: 'Pandemic bond rush' }, { t: yrT(2021), label: 'Record IPOs' }, { t: yrT(2022), label: 'Rate hikes' }];
  const heroPts = (bk) => years.map((y) => [yrT(y), tot(bk, y)]).filter((p) => p[1] != null).map(([t, v]) => [t, v / 1000]);
  root.append(chartGrid([{ hero: true, span: 2, title: `Ten years of investment banking fees, $ billions a year: the big five US banks in colour, ${banks.length - 5} others in grey`, src: srcC, freq: 'y', x1: yrT(yN),
    yFmt: bF, tipFmt: (v) => `$${v.toFixed(2)}B`, endLabels: true, endFmt: (v) => `$${v.toFixed(1)}B`, notes: NOTES, animate: true, noLegendRow: true,
    series: banks.map((bk) => ({ name: IB_SHORT[bk], short: IB_TINY[bk], color: bankCol[bk], points: heroPts(bk), thin: !IB_FIVE.includes(bk), labelColor: IB_FIVE.includes(bk) ? null : 'var(--color-muted)' })) }], null, 1).node);
  // ---- headline numbers (count up, B4)
  root.append(panels(4,
    ...[['IB fees, all ' + TEN, all10], ['M&A and advisory', (y) => sum10('adv', y)], ['Equity and debt underwriting', (y) => all10(y) - sum10('adv', y)], ['The five largest US banks', all5]]
      .map(([n, f]) => readingCell({ label: `${n}, ${yN}`, value: bnM(1)(f(yN)), delta: f(yN) - f(yN - 1), deltaText: `${sg(1)(chg(f(yN), f(yN - 1)))}% on ${yN - 1}`, when: `FY${yN}` }))));
  // ---- the mix
  root.append(...section('What the fees are for', `Fees from M&A and other advisory work, equity underwriting (IPOs and follow-ons, ECM) and debt underwriting (bonds and loans, DCM), as each bank reports them in its annual report. Calendar years, except Jefferies (years to November). Each figure covers the whole group worldwide.`));
  const pYear = panel(`IB fees by activity, ${TEN} banks, $ billions`, srcC);
  const pBank = panel(`IB fees by bank and activity, ${yN}, $ billions`, srcC);
  root.append(panels(2, pYear.node, pBank.node));
  const actLeg = () => legend([...IB_ACT.map(([, n], i) => ({ name: n, color: actCol[i], box: true })), { name: UNS, color: C.ref, box: true }]);
  pYear.head.after(actLeg());
  barChart(pYear.body, { cats: years.map(String), stacked: true, animate: true, series: [...IB_ACT.map(([k, n], i) => ({ name: n, color: actCol[i], values: Object.fromEntries(years.map((y) => [String(y), sum10(k, y) / 1000])) })), { name: UNS, color: C.ref, values: Object.fromEntries(years.map((y) => [String(y), rest10(y) / 1000])) }], yFmt: (v) => `$${v.toFixed(0)}B`, label: 'IB fees by activity' });
  pBank.head.after(actLeg());
  barChart(pBank.body, { cats: rank.map((bk) => IB_TINY[bk]), stacked: true, animate: true, series: [...IB_ACT.map(([k, n], i) => ({ name: n, color: actCol[i], values: Object.fromEntries(rank.map((bk) => [IB_TINY[bk], ser(bk, k)[yN] != null ? ser(bk, k)[yN] / 1000 : null])) })),
    { name: UNS, color: C.ref, values: Object.fromEntries(rank.map((bk) => [IB_TINY[bk], (unsplit(bk, yN) || 0) / 1000])) }], yFmt: (v) => `$${v.toFixed(0)}B`, label: 'IB fees by bank', allLabels: true });
  root.append(note('Grey is what a bank reports without a split: all of Barclays\' fees before 2019, Evercore\'s underwriting, and UBS\'s underwriting since 2021. So equity and debt underwriting are slightly understated in those years; the totals are not. UBS includes Credit Suisse from June 2023. These ten are large banks whose filings give the detail, not an official top ten: Wells Fargo, for one, is left out because it gives a single figure for investment banking fees.'));
  // ---- trend by activity
  let act = ['all', 'adv', 'ecm', 'dcm'].includes(params.a) ? params.a : 'all';
  const trendBox = h('div');
  const drawTrend = () => {
    const val = (bk, y) => (act === 'all' ? tot(bk, y) : ser(bk, act)[y]);
    const nm = act === 'all' ? 'Total IB fees' : IB_ACT.find((x) => x[0] === act)[1];
    const nml = { all: 'total IB fees', adv: 'advisory fees', ecm: 'equity underwriting fees', dcm: 'debt underwriting fees' }[act];
    // shares of all ten for total fees; of the big five for one activity, because not every bank splits its fees in every year
    const den = (y) => (act === 'all' ? all10(y) : sum5(act, y)), who = act === 'all' ? banks : IB_FIVE;
    trendBox.replaceChildren(chartGrid([
      { title: `${nm} by bank, $ billions a year`, src: srcC, freq: 'y', x1: yrT(yN), yFmt: bF, tipFmt: (v) => `$${v.toFixed(2)}B`, endLabels: true, animate: true,
        series: banks.map((bk) => ({ name: IB_SHORT[bk], short: IB_TINY[bk], color: bankCol[bk], thin: !IB_FIVE.includes(bk), labelColor: IB_FIVE.includes(bk) ? null : 'var(--color-muted)', points: years.map((y) => [yrT(y), val(bk, y)]).filter((p) => p[1] != null).map(([t, v]) => [t, v / 1000]) })) },
      { title: act === 'all' ? `Each bank's share of the ${TEN} banks' total IB fees, %` : `Each big-five bank's share of the five's ${nml}, %`, src: `${SRCB} · Calculated`, freq: 'y', x1: yrT(yN), yFmt: pc(0), tipFmt: pc(1), endLabels: true, animate: true,
        series: who.map((bk) => ({ name: IB_SHORT[bk], short: IB_TINY[bk], color: bankCol[bk], thin: !IB_FIVE.includes(bk), labelColor: IB_FIVE.includes(bk) ? null : 'var(--color-muted)', points: years.map((y) => [yrT(y), val(bk, y) != null && den(y) ? (val(bk, y) / den(y)) * 100 : null]).filter((p) => p[1] != null) })) },
    ], null).node);
  };
  root.append(...section('Who is winning', 'Pick an activity. The five largest US banks are in colour; Barclays, Deutsche Bank, UBS, Jefferies and Evercore are in grey. Hover a name to pick out its line.'),
    controls(control('Activity', seg([['all', 'All IB fees'], ['adv', 'Advisory'], ['ecm', 'ECM'], ['dcm', 'DCM']], act, (v) => { act = v; setParam('a', v === 'all' ? null : v); drawTrend(); }, 'Activity'))), trendBox);
  drawTrend();
  // ---- league table
  const tone = (v) => (v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : '');
  const rows = rank.map((bk, i) => {
    const fy = firstY(bk), t = tot(bk, yN);
    return { bk, rank: i + 1, adv: ser(bk, 'adv')[yN], ecm: ser(bk, 'ecm')[yN], dcm: ser(bk, 'dcm')[yN], uw: unsplit(bk, yN), t, tp: tot(bk, yN - 1), fy, g: cagr(t, tot(bk, fy), yN - fy) };
  });
  const totAll = rows.reduce((a2, r2) => a2 + r2.t, 0);
  root.append(...section(`League table by IB fees, ${yN}`, `Ranked by reported IB fees, in dollars. Deal-volume league tables (the value of deals advised or underwritten, which the FT publishes from LSEG and Dealogic) need a paid subscription and are not shown.`,
    panels(1, h('section', { class: 'panel' }, table([
      { label: '#', num: true, get: (x) => x.rank },
      { label: 'Bank', get: (x) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${bankCol[x.bk]}` }), IB_SHORT[x.bk]) },
      { label: 'Advisory', num: true, get: (x) => bnM(2)(x.adv) },
      { label: 'ECM', num: true, get: (x) => (x.ecm == null ? `${bnM(2)(x.uw)}*` : bnM(2)(x.ecm)) },
      { label: 'DCM', num: true, get: (x) => (x.ecm == null ? '' : bnM(2)(x.dcm)) },
      { label: `Total ${yN}`, num: true, get: (x) => bnM(2)(x.t) },
      { label: `vs ${yN - 1}`, num: true, get: (x) => `${sg(1)(chg(x.t, x.tp))}%`, tone: (x) => tone(chg(x.t, x.tp)) },
      { label: 'Growth a year', num: true, get: (x) => (x.g == null ? 'n/a' : `${sg(1)(x.g)}%${x.fy !== y0 ? ` (from ${x.fy})` : ''}`) },
      { label: 'Share of all shown', num: true, get: (x) => pc(1)((x.t / totAll) * 100) },
    ], rows)), note('* Evercore and UBS report underwriting as one figure, shown under ECM. Growth a year is compound growth from the first year available. Barclays and Deutsche Bank are converted at each year\'s average exchange rate, so part of their change is the currency.'))));
  // ---- the mix, then and now
  const actRows = IB_ACT.map(([k, n], i) => ({ n, c: actCol[i], v: sum5(k, yN), v0: sum5(k, y0), sh: (sum5(k, yN) / all5(yN)) * 100, sh0: (sum5(k, y0) / all5(y0)) * 100,
    peak: Math.max(...years.map((y) => sum5(k, y))), peakY: years.reduce((m, y) => (sum5(k, y) > sum5(k, m) ? y : m), years[0]) }));
  root.append(...section(`How the big five's mix changed, ${y0} to ${yN}`, 'JPMorgan, Goldman Sachs, Morgan Stanley, Bank of America and Citi, the banks here with a full split in every year and no currency effect. Underwriting swings with markets (2021 was a record for equity issuance, 2022 the slump); advisory follows completed M&A with a lag.',
    panels(1, h('section', { class: 'panel' }, table([
      { label: 'Activity', get: (x) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${x.c}` }), x.n) },
      { label: String(y0), num: true, get: (x) => bnM(1)(x.v0) }, { label: String(yN), num: true, get: (x) => bnM(1)(x.v) },
      { label: 'Change', num: true, get: (x) => `${sg(1)((x.v - x.v0) / 1000)}B (${sg(0)(chg(x.v, x.v0))}%)`, tone: (x) => tone(x.v - x.v0) },
      { label: `Share ${y0}`, num: true, get: (x) => pc(1)(x.sh0) }, { label: `Share ${yN}`, num: true, get: (x) => pc(1)(x.sh) },
      { label: 'Peak year', num: true, get: (x) => `${x.peakY} (${bnM(1)(x.peak)})` },
    ], actRows)))));
  // ---- markets revenue
  const mkBanks = banks.filter((bk) => ser(bk, 'fic')[yN] != null);
  const mk5 = (k, y) => { const v = IB_FIVE.map((bk) => ser(bk, k)[y]); return v.every((x) => x != null) ? v.reduce((a2, c) => a2 + c, 0) : null; };
  root.append(...section('Markets (sales and trading) revenue', 'Revenue from making markets and financing clients in bonds, currencies, commodities and shares, as each bank reports it. It is net revenue, not fees; the banks and the FT report it alongside investment banking. Deutsche Bank has had no equities trading business since 2019.'));
  const pMk = panel('Big five markets revenue, $ billions', srcR);
  const pMkB = panel(`Markets revenue by bank, ${yN}, $ billions`, srcC);
  root.append(panels(2, pMk.node, pMkB.node));
  const mkCol = [P[0], P[2]];
  [pMk, pMkB].forEach((p2) => p2.head.after(legend(IB_MK.map(([, n], i) => ({ name: n, color: mkCol[i], box: true })))));
  barChart(pMk.body, { cats: years.map(String), stacked: true, animate: true, series: IB_MK.map(([k, n], i) => ({ name: n, color: mkCol[i], values: Object.fromEntries(years.map((y) => [String(y), mk5(k, y) / 1000])) })), yFmt: (v) => `$${v.toFixed(0)}B`, label: 'Big five markets revenue' });
  const mOrder = mkBanks.slice().sort((x, y) => ((ser(y, 'fic')[yN] || 0) + (ser(y, 'eqm')[yN] || 0)) - ((ser(x, 'fic')[yN] || 0) + (ser(x, 'eqm')[yN] || 0)));
  barChart(pMkB.body, { cats: mOrder.map((bk) => IB_TINY[bk]), stacked: true, animate: true, series: IB_MK.map(([k, n], i) => ({ name: n, color: mkCol[i], values: Object.fromEntries(mOrder.map((bk) => [IB_TINY[bk], ser(bk, k)[yN] != null ? ser(bk, k)[yN] / 1000 : null])) })), yFmt: (v) => `$${v.toFixed(0)}B`, label: 'Markets revenue by bank', allLabels: true });
  root.append(chartGrid(IB_MK.map(([k, n]) => ({ title: `${n} revenue by bank, $ billions a year`, src: srcC, freq: 'y', x1: yrT(yN), yFmt: bF, tipFmt: (v) => `$${v.toFixed(2)}B`, endLabels: true, animate: true,
    series: mkBanks.filter((bk) => Object.keys(ser(bk, k)).length).map((bk) => ({ name: IB_SHORT[bk], short: IB_TINY[bk], color: bankCol[bk], thin: !IB_FIVE.includes(bk), labelColor: IB_FIVE.includes(bk) ? null : 'var(--color-muted)', points: Object.entries(ser(bk, k)).filter(([y, v]) => v != null && +y >= y0).map(([y, v]) => [yrT(y), v / 1000]) })) })), null).node);
  // ---- definitions
  root.append(...section('Definitions and checks', null, bullet([
    'Each bank\'s figures come from the investment banking and markets tables in its 10-K or 20-F annual report on SEC EDGAR. Each report shows two or three years; when a later report restates a year, the restated figure is used.',
    'JPMorgan: firmwide investment banking fees; debt underwriting includes loan syndication fees. Markets revenue is Fixed Income Markets and Equity Markets.',
    'Goldman Sachs: from 2019 its 10-K splits Global Markets into FICC and Equities, each including financing revenue; 2016 Equities includes commissions and fees and securities services, under the older segments.',
    'Morgan Stanley: Institutional Securities advisory, equity underwriting and fixed income underwriting; sales and trading is Equity and Fixed income net revenues.',
    'Bank of America: gross investment banking fees for the whole company, before self-led deal deductions; debt issuance includes loan syndication. Markets revenue includes net DVA.',
    'Citi: from 2023 the Banking segment\'s investment banking fees; earlier years as last reported before the 2023 to 2024 reorganisation, so the series breaks between 2022 and 2023.',
    'Barclays: Investment Bank advisory, equity capital markets and debt capital markets income in pounds, from 2019; before that its 20-F gives one "Banking fees" figure; FICC and Equities. Deutsche Bank: advisory, equity origination and debt origination in euros; fixed income and currencies, and equities sales and trading until it closed that business in 2019. Both are converted to dollars at the Fed\'s annual average exchange rate (H.10), so their dollar figures also move with the currency.',
    'Jefferies: fiscal years ending in November; advisory, equity and debt underwriting, and equities and fixed income capital markets revenue. Evercore: advisory fees and underwriting fees (not split into equity and debt).',
    'UBS: M&A and corporate finance fees and underwriting fees from the group\'s fee income note, in dollars; equity and debt underwriting are separate until 2020.',
    `Cross-checks: JPMorgan's 2021 fees of ${bnM(2)(tot('JPM', 2021))} and Morgan Stanley's of ${bnM(2)(tot('MS', 2021))} match the totals in their 2021 earnings releases ($13.4 billion and $10.3 billion). Jefferies' ${yN} total of ${bnM(2)(tot('JEF', yN))} plus small other fees matches the total investment banking line in its 10-K.`,
    `${yN + 1} figures appear when the annual reports are filed, from late January to March.`,
  ])));
  // ---- B5: a section label on the lead chart; B4: readings count up; B3: legend highlight
  root.querySelectorAll('.panel.hero-chart .panel-head h3').forEach((h3) => h3.before(h('span', { class: 'kicker' }, 'Banking · IB details')));
  root.querySelectorAll('.reading').forEach((n) => countUp(n));
  legendHighlight(root);
}

// ---------------------------------------------------------------- household wealth (Fed Z.1, table S1M.b)
function households(root, ctx) {
  const { hh, params, setParam } = ctx;
  const tq = hh.quarters.map(T), n = tq.length - 1;
  const S = (a) => tq.map((t, i) => [t, a[i]]).filter((p) => p[1] != null);
  const ratio = (a, b2, k = 100) => S(a.map((v, i) => (v != null && b2[i] ? (v / b2[i]) * k : null)));
  const A = hh.assets, byKey = Object.fromEntries(A.map((a) => [a.key, a]));
  const col = Object.fromEntries(A.map((a, i) => [a.key, P[i % P.length]]));
  const yearOf = (t) => new Date(t).getUTCFullYear();
  const qOf = (t) => Math.floor(new Date(t).getUTCMonth() / 3) + 1;
  // one observation a year: the fourth quarter, and the latest quarter if the year is not finished
  const yearIdx = new Map();
  tq.forEach((t, i) => { if (qOf(t) === 4) yearIdx.set(String(yearOf(t)), i); });
  const latestLabel = qOf(tq[n]) === 4 ? String(yearOf(tq[n])) : yrQ(tq[n]);
  if (qOf(tq[n]) !== 4) yearIdx.set(latestLabel, n);
  const eqShare = ratio(hh.equity_all, hh.fin);
  const sav = (hh.saving_rate || []).map(([d, v]) => [T(d), v]);

  root.append(panels(3,
    cell('Household net worth', S(hh.networth), { f: tn(1), chg: 'pct' }),
    cell('Net worth as a multiple of a year\'s disposable income', S(hh.nw_dpi.map((v) => (v == null ? null : v / 100))), { f: (v) => `${v.toFixed(2)}×`, dec: 2, unit: '×' }),
    cell('Debt as a share of household assets (calculated)', ratio(hh.total_liabs, hh.total_assets), { f: pc(1), dec: 1 }),
    cell('Real estate as a share of assets (calculated)', ratio(byKey.realestate.values, hh.total_assets), { f: pc(1), dec: 1 }),
    cell('Stocks owned directly and through funds and pensions, share of financial assets (calculated)', eqShare, { f: pc(1), dec: 1 }),
    cell('Personal saving rate, share of disposable income', sav, { f: pc(1), when: 'm', dec: 1 })));

  // observations written from the data
  const i90 = yearIdx.get('1990'), i00 = yearIdx.get('2000');
  const sh = (k, i) => (byKey[k].values[i] / hh.total_assets[i]) * 100;
  const moves = A.filter((a) => a.key !== 'other').map((a) => ({ a, d: sh(a.key, n) - sh(a.key, i90) })).sort((x, y) => y.d - x.d);
  const eqPeak = eqShare.reduce((m, p) => (p[1] > m[1] ? p : m), eqShare[0]);
  const lastSav = last(sav);
  const avgSav = (from, to) => { const xs = sav.filter(([t]) => yearOf(t) >= from && yearOf(t) <= to).map((p) => p[1]); return xs.reduce((a2, c) => a2 + c, 0) / (xs.length || 1); };
  const atPeak = Math.abs(last(eqShare)[0] - eqPeak[0]) < 100 * 864e5;
  root.append(...section('What the numbers say', 'Written from the latest data each time the page updates.', bullet([
    `Households and nonprofits hold ${tn(1)(hh.total_assets[n])} of assets against ${tn(1)(hh.total_liabs[n])} of debt, leaving ${tn(1)(hh.networth[n])} of net worth in ${yrQ(tq[n])}, against ${tn(1)(hh.networth[i90])} at the end of 1990 (not adjusted for inflation).`,
    `Since 1990 the biggest gain in share has been ${moves[0].a.name.toLowerCase()} (${sg(1)(moves[0].d)} pts, to ${sh(moves[0].a.key, n).toFixed(1)}% of assets); the biggest fall has been ${moves[moves.length - 1].a.name.toLowerCase()} (${sg(1)(moves[moves.length - 1].d)} pts).`,
    `Counting shares held through mutual funds and retirement plans, stocks are ${last(eqShare)[1].toFixed(1)}% of household financial assets, ${atPeak ? 'the highest since the series began in 1952' : `against a peak of ${eqPeak[1].toFixed(1)}% in ${yrQ(eqPeak[0])}`}; the share was ${(eqShare.find(([t]) => t === tq[i00])?.[1] ?? 0).toFixed(1)}% at the end of 2000, after the dot-com peak.`,
    lastSav ? `Households saved ${lastSav[1].toFixed(1)}% of disposable income in ${fmt.month(lastSav[0])}, against an average of ${avgSav(2010, 2019).toFixed(1)}% in the 2010s and ${avgSav(1990, 1999).toFixed(1)}% in the 1990s.` : null,
  ])));

  // asset mix, a bar for each year
  let mode = params.get('m') === 'usd' ? 'usd' : 'share';
  let span = params.get('y') === 'all' ? 'all' : '1990';
  const mixP = panel('What households own, by kind of asset', 'Federal Reserve Z.1, table S1M.b; fourth quarter of each year');
  mixP.head.after(legend(A.map((a) => ({ name: a.name, color: col[a.key], box: true }))));
  mixP.body.classList.add('tall');
  const drawMix = () => {
    const cats = [...yearIdx.keys()].filter((y) => (span === 'all' ? (+y.slice(-4) % 5 === 0 || y === latestLabel) : +y.slice(-4) >= 1990));
    barChart(mixP.body, { cats, stacked: true, label: 'Household assets by kind',
      yFmt: mode === 'share' ? pc(0) : (v) => `$${v.toFixed(0)}T`,
      series: A.map((a) => ({ name: a.name, color: col[a.key], values: Object.fromEntries(cats.map((y) => { const i = yearIdx.get(y); return [y, mode === 'share' ? (a.values[i] / hh.total_assets[i]) * 99.999 : a.values[i] / 1000]; })) })) }); // 99.999: rounding must not push the stack past 100%
  };
  root.append(controls(
    control('Show', seg([['share', 'Share of assets'], ['usd', '$ trillions']], mode, (v) => { mode = v; setParam('m', v === 'share' ? null : v); drawMix(); }, 'Show')),
    control('Years', seg([['1990', 'Each year since 1990'], ['all', 'Every 5 years since 1955']], span, (v) => { span = v; setParam('y', v === '1990' ? null : v); drawMix(); }, 'Years'))));
  root.append(panels(1, mixP.node));
  drawMix();

  // then and now
  const years = [...yearIdx.keys()].filter((y) => y !== latestLabel);
  let base = params.get('b') && yearIdx.has(params.get('b')) ? params.get('b') : '1990';
  const cmpBox = h('div');
  const drawCmp = () => {
    const i0 = yearIdx.get(base), yrs = (tq[n] - tq[i0]) / (365.25 * 864e5);
    const rows = A.map((a) => ({ a, v0: a.values[i0], v1: a.values[n], s0: sh(a.key, i0), s1: sh(a.key, n) }));
    cmpBox.replaceChildren(table([
      { label: 'Asset', get: (x) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${col[x.a.key]}` }), x.a.name) },
      { label: `Share ${base}`, num: true, get: (x) => pc(1)(x.s0) },
      { label: `Share ${latestLabel}`, num: true, get: (x) => pc(1)(x.s1) },
      { label: 'Change', num: true, get: (x) => `${sg(1)(x.s1 - x.s0)} pts`, tone: (x) => (x.s1 - x.s0 > 0.5 ? 'up' : x.s1 - x.s0 < -0.5 ? 'down' : '') },
      { label: `$ ${base}`, num: true, get: (x) => tn(2)(x.v0) },
      { label: `$ ${latestLabel}`, num: true, get: (x) => tn(2)(x.v1) },
      { label: 'Growth a year', num: true, get: (x) => (x.v0 > 0 ? `${sg(1)(((x.v1 / x.v0) ** (1 / yrs) - 1) * 100)}%` : 'n/a') },
    ], rows.sort((x, y) => y.s1 - x.s1)));
  };
  root.append(...section('Then and now', 'Pick a year to compare with the latest quarter. Shares are calculated; dollars are not adjusted for inflation.',
    controls(control('Compare with', select(years.slice().reverse().map((y) => [y, y]), base, (v) => { base = v; setParam('b', v === '1990' ? null : v); drawCmp(); }, 'Compare with'))), cmpBox));
  drawCmp();

  // over time
  const g = chartGrid([
    { title: 'Net worth, $ trillions', src: 'Federal Reserve Z.1, S1M.b', freq: 'q', yFmt: (v) => `$${v.toFixed(0)}T`, tipFmt: (v) => `$${v.toFixed(1)}T`, series: [
      { name: 'Net worth', color: C.s1, points: S(hh.networth).map(([t, v]) => [t, v / 1000]) }] },
    { title: 'Net worth as a multiple of disposable income', src: 'Federal Reserve Z.1, S1M.b', freq: 'q', yFmt: (v) => `${v.toFixed(1)}×`, tipFmt: (v) => `${v.toFixed(2)}×`, series: [
      { name: 'Net worth ÷ disposable income', color: C.accent, points: S(hh.nw_dpi).map(([t, v]) => [t, v / 100]) }] },
    { title: 'Household debt by kind, $ trillions', src: 'Federal Reserve Z.1, S1M.b; other debts are calculated', freq: 'q', yFmt: (v) => `$${v.toFixed(0)}T`, tipFmt: (v) => `$${v.toFixed(2)}T`, series:
      hh.liabs.map((l, i) => ({ name: l.name, color: [C.s1, C.accent, C.ok][i % 3], points: S(l.values).map(([t, v]) => [t, v / 1000]) })) },
    { title: 'Debt as a share of assets, % (calculated)', src: 'Federal Reserve Z.1, S1M.b', freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'Liabilities ÷ assets', color: C.bad, points: ratio(hh.total_liabs, hh.total_assets) }] },
    { title: 'Stocks as a share of financial assets, % (calculated)', src: 'Federal Reserve Z.1, S1M.b and S1M.e.b', freq: 'q', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'Directly and indirectly held', color: C.s1, points: eqShare },
      { name: 'Held directly', color: C.accent, points: ratio(byKey.stocks.values, hh.fin) }] },
    { title: 'Personal saving rate, % of disposable income', src: 'BEA personal income and outlays, via FRED', freq: 'm', yFmt: pc(0), tipFmt: pc(1), series: [
      { name: 'Saving rate', color: C.ok, points: sav }] },
  ], null);
  root.append(...section('Over time', 'Quarterly since 1952, except the saving rate, which is monthly since 1990.'), g.node);
  root.append(note('Source: Federal Reserve Financial Accounts of the United States (Z.1), table S1M.b (called B.101 until the Fed renamed its tables), "Households and nonprofit organizations", from the tables published with each release. Private business equity is from table S1M.i.q in the same release. Nonprofits such as charities and universities are included because the Fed does not publish them separately every quarter. Real estate, stocks, mutual funds and private business equity are at market value. Pensions and retirement plans cover employer pension entitlements and retirement accounts the Fed counts as pensions; retirement money invested in mutual funds may be counted under mutual funds. Private business equity is owners\' stakes in businesses that are not corporations, such as partnerships and sole proprietorships. "Other assets" and "other debts" are calculated as the total less the lines shown. Dollar figures are not adjusted for inflation.'));
}
