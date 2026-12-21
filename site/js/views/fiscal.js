import { h } from '../charts.js';
import { load, S, T, ratio, rolling, last, fmt, at } from '../data.js';
import { viewHead, section, failed, readingCell, panels, note } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';
import { legend } from '../charts.js';
import { panel, seg, control, table } from '../ui.js';

export const SUBS = [['budget', 'Budget'], ['mix', 'Revenue and spending mix'], ['plan', 'Budgeted vs actual'], ['debt', 'Debt']];
const MIX_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)', 'var(--color-cool-soft)', 'var(--series-ref)', 'var(--color-rule-2)'];

export async function render(root, params, { setParam, sub }) {
  if (sub === 'budget' || sub === 'debt') root.append(viewHead('Federal fiscal and debt', 'Receipts, outlays and the deficit from the Monthly Treasury Statement, debt outstanding each day, and debt across households, companies and government.'));
  let m, f;
  try { [m, f] = await Promise.all([load('macro.json'), load('fiscal.json')]); } catch (e) { root.append(failed('Fiscal data', e)); return; }

  // monthly rows: [yyyy-mm, fy, receipts, outlays, deficit] in $ billions
  const mon = f.monthly.map(([k, fy, r, o, d]) => ({ t: T(`${k}-01`), fy, r, o, d }));
  const lastM = mon[mon.length - 1];
  const fyNow = lastM.fy;
  const fytd = mon.filter((x) => x.fy === fyNow);
  const prior = mon.filter((x) => x.fy === fyNow - 1).slice(0, fytd.length);
  const sum = (xs, k) => xs.reduce((a, x) => a + x[k], 0);
  const debt = f.debt.map(([d, t]) => [T(d), t]);
  const [dt, dv] = last(debt);
  const dYear = at(debt, dt - 365 * 864e5);

  if (sub === 'mix') return mixView(root, f, params, setParam);
  if (sub === 'plan') return planView(root);
  if (sub === 'budget') root.append(panels(3,
    readingCell({ label: `FY${String(fyNow).slice(2)} deficit so far (${fytd.length} months)`, value: fmt.bn(sum(fytd, 'd')), big: true,
      delta: -(sum(fytd, 'd') - sum(prior, 'd')), deltaText: `${fmt.bn(sum(prior, 'd'))} in the same months of FY${String(fyNow - 1).slice(2)}`, when: `through ${fmt.month(lastM.t)}` }),
    readingCell({ label: 'Federal debt outstanding', value: fmt.tn(dv, 3), big: true,
      delta: dYear ? -(dv - dYear[1]) : null, deltaText: dYear ? `+${fmt.tn(dv - dYear[1], 2)} in a year` : null, when: fmt.date(dt) }),
    readingCell({ label: 'Last completed fiscal year deficit', value: fmt.bn(sum(mon.filter((x) => x.fy === fyNow - 1), 'd')), big: true,
      when: `FY${String(fyNow - 1).slice(2)}, Oct to Sep` })));

  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));

  // fiscal-year totals as bars dated at the FY end (Sep 30)
  const fys = [...new Set(mon.map((x) => x.fy))];
  const fyBars = fys.map((y) => [Date.UTC(y, 8, 30), sum(mon.filter((x) => x.fy === y), 'd')]);
  const r12 = rolling(mon.map((x) => [x.t, x.r]), 12), o12 = rolling(mon.map((x) => [x.t, x.o]), 12), d12 = rolling(mon.map((x) => [x.t, x.d]), 12);
  const gdp = S(m, 'GDP'); // $ billions SAAR
  const deficitShare = ratio(d12, gdp);

  const budget = chartGrid([
    { title: 'Deficit by fiscal year', src: 'Treasury MTS (latest year is year to date)', freq: 'y', yFmt: (v) => fmt.bn(v), series: [{ name: 'Deficit, $B', color: C.s1, type: 'bar', points: fyBars }] },
    { title: 'Deficit, last 12 months, % of GDP', src: 'Treasury MTS, BEA', freq: 'm', yFmt: (v) => `${v.toFixed(1)}%`, series: [{ name: '12-month deficit / GDP', color: C.s1, points: deficitShare }] },
    { title: 'Receipts and outlays, last 12 months', src: 'Treasury MTS', freq: 'm', yFmt: (v) => fmt.tn(v / 1000, 1), tipFmt: (v) => fmt.bn(v), series: [
      { name: 'Outlays', color: C.s1, points: o12 }, { name: 'Receipts', color: C.s3, points: r12 }] },
    { title: 'Monthly deficit', src: 'Treasury MTS (negative is a surplus month)', freq: 'm', yFmt: (v) => fmt.bn(v), series: [{ name: 'Deficit, $B', color: C.s1, type: 'bar', points: mon.map((x) => [x.t, x.d]) }] },
  ], rc.x0);
  grids.push(budget);
  if (sub === 'budget') root.append(...section('Budget', 'Deficits are outlays minus receipts. The 12-month sums remove seasonal swings such as April tax receipts.', budget.node));

  const debtGrid = chartGrid([
    { title: 'Debt to the penny', src: 'Treasury, daily', freq: 'd', yFmt: (v) => fmt.tn(v, 0), tipFmt: (v) => fmt.tn(v, 3), series: [
      { name: 'Total public debt', color: C.s1, points: debt }, { name: 'Held by the public', color: C.s3, points: f.debt.map(([d, , p]) => [T(d), p]).filter((x) => x[1]) }] },
    { title: 'Federal debt to GDP', src: 'OMB, Federal Reserve Bank of St. Louis', freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, series: [{ name: 'Debt / GDP', color: C.s1, points: S(m, 'GFDEGDQ188S') }] },
    { title: 'Debt by sector, % of GDP', src: 'Federal Reserve Z.1, BEA', freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, series: [
      { name: 'Federal government', color: C.s1, points: ratio(S(m, 'FGSDODNS', 1e-3), gdp) },
      { name: 'Households', color: C.s3, points: ratio(S(m, 'CMDEBT', 1e-3), gdp) },
      { name: 'Nonfinancial companies', color: C.s2, points: ratio(S(m, 'BCNSDODNS', 1e-3), gdp) }] },
    { title: 'Stock market value to GDP (Buffett indicator)', src: 'Federal Reserve Z.1, BEA', freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, series: [
      { name: 'Equities / GDP', color: C.s1, points: ratio(S(m, 'NCBEILQ027S', 1e-3), gdp) }] },
  ], rc.x0);
  grids.push(debtGrid);
  if (sub === 'debt') root.append(...section('Debt', 'Sector debt is credit-market debt from the Federal Reserve financial accounts, divided by nominal GDP. The federal line includes Treasuries held by federal employee pension funds, so it is higher than debt held by the public.', debtGrid.node));
  root.append(note('Receipts, outlays and deficits are the Treasury\'s gross monthly figures. Fiscal years run October to September.'));
}


// ---- revenue and spending mix, from the Monthly Treasury Statement table 9 ----
function mixView(root, f, params, setParam) {
  const mix = f.mix;
  if (!mix) { root.append(note('The mix needs the next data update.')); return; }
  let mode = params.get('mode') === 'share' ? 'share' : 'usd';
  const cats = mix.cols.map((c) => `FY${String(c.fy).slice(2)}${c.partial ? ' so far' : ''}`);
  const boxes = ['rev', 'out'].map((side) => {
    const p = panel(side === 'rev' ? 'Where the money comes from' : 'Where it goes', 'Treasury MTS table 9, fiscal-year totals');
    p.body.classList.add('tall');
    const lab = mix[side].labels;
    p.head.after(legend(lab.map((n, i) => ({ name: n, color: MIX_COLORS[i], box: true }))));
    return { side, p, lab };
  });
  const tblBox = h('div');
  const draw = () => {
    for (const { side, p, lab } of boxes) {
      const series = lab.map((n, i) => ({ name: n, color: MIX_COLORS[i], values: Object.fromEntries(cats.map((c, j) => {
        const v = mix[side].vals[j][i], tot = mix[side].total[j];
        return [c, mode === 'share' ? (v / tot) * 100 : v];
      })) }));
      barChart(p.body, { cats, series, stacked: true, yFmt: mode === 'share' ? (v) => `${v.toFixed(0)}%` : (v) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(1)}T` : `$${v.toFixed(0)}B`),
        highlight: (c) => !c.includes('so far'), label: p.node.querySelector('h3').textContent });
    }
    // change table: latest full year against ten years before
    const full = mix.cols.map((c, i) => [c, i]).filter(([c]) => !c.partial);
    const [, a] = full[0], [, b] = full[full.length - 1];
    const rows = ['rev', 'out'].flatMap((side) => mix[side].labels.map((n, i) => ({ side, n,
      a: mix[side].vals[a][i], b: mix[side].vals[b][i], sa: (mix[side].vals[a][i] / mix[side].total[a]) * 100, sb: (mix[side].vals[b][i] / mix[side].total[b]) * 100 })));
    const fa = `FY${String(mix.cols[a].fy).slice(2)}`, fb = `FY${String(mix.cols[b].fy).slice(2)}`;
    tblBox.replaceChildren(table([
      { label: '', get: (r) => (r.side === 'rev' ? 'Receipts' : 'Outlays') },
      { label: 'Category', get: (r) => r.n },
      { label: `${fa}, $B`, num: true, get: (r) => fmt.num(r.a) },
      { label: `${fb}, $B`, num: true, get: (r) => fmt.num(r.b) },
      { label: `Share ${fa}`, num: true, get: (r) => `${r.sa.toFixed(1)}%` },
      { label: `Share ${fb}`, num: true, get: (r) => `${r.sb.toFixed(1)}%` },
      { label: 'Share change', num: true, get: (r) => `${r.sb - r.sa >= 0 ? '+' : ''}${(r.sb - r.sa).toFixed(1)} pts`, tone: (r) => (r.sb > r.sa ? 'up' : 'down') },
    ], rows));
  };
  root.append(viewHead('Federal fiscal and debt', 'What the government collects and spends, by category, over the last ten fiscal years. The latest year so far is shown lighter.'),
    controls(control('Show', seg([['usd', '$ billions'], ['share', 'Share of total']], mode, (v) => { mode = v; setParam('mode', v === 'usd' ? null : v); draw(); }, 'Units'))),
    panels(2, boxes[0].p.node, boxes[1].p.node),
    ...section('How the mix changed', 'Each category in the latest full fiscal year against ten years earlier.', tblBox),
    note('Health includes Medicaid. Payroll taxes fund Social Security and Medicare. All other outlays include education, transportation, agriculture and offsetting receipts.'));
  draw();
}

// ---- budgeted vs revised vs actual, carried over from v11 ----
async function planView(root) {
  let b;
  try { b = await load('budget.json'); } catch (e) { root.append(failed('Budget plans', e)); return; }
  root.append(viewHead('Federal fiscal and debt', 'What each budget planned, the estimate made during the year, and what actually happened. Hover a bar for its value.'));
  const names = { rev: 'Receipts', out: 'Outlays', def: 'Deficit' };
  const cols = [['bud', 'Budgeted', 'var(--series-2)'], ['revd', 'Revised', 'var(--series-1)'], ['act', 'Actual', 'var(--color-accent)']];
  const ps = Object.keys(names).map((k) => {
    const p = panel(names[k], '$ billions');
    p.head.after(legend(cols.map(([, n, c]) => ({ name: n, color: c, box: true }))));
    barChart(p.body, { cats: b.years, series: cols.map(([key, n, c]) => ({ name: n, color: c, values: Object.fromEntries(b.years.map((y, i) => [y, b[k][key][i]])) })),
      yFmt: (v) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(1)}T` : `$${v.toFixed(0)}B`), label: names[k] });
    return p.node;
  });
  const dev = b.years.map((y, i) => ({ y, i }));
  root.append(panels(3, ...ps),
    ...section('Misses', 'Actual against the budgeted plan. A positive deficit miss means the deficit came in larger than planned.', table([
      { label: 'Year', get: (r) => r.y },
      ...Object.keys(names).map((k) => ({ label: `${names[k]} miss`, num: true, get: (r) => { const a = b[k].act[r.i], p = b[k].bud[r.i]; return a == null ? '' : `${a - p >= 0 ? '+' : ''}${fmt.num(a - p)}B (${(((a - p) / p) * 100).toFixed(1)}%)`; } })),
    ], dev)),
    ...section('Where the numbers come from', '', table([
      { label: 'Year', get: (r) => r.y }, { label: 'Budgeted', get: (r) => b.vintage.bud[r.i] }, { label: 'Revised', get: (r) => b.vintage.revd[r.i] }, { label: 'Actual', get: (r) => b.vintage.act[r.i] },
    ], dev)), note(b.note));
}
