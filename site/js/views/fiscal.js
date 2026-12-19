import { h } from '../charts.js';
import { load, S, T, ratio, rolling, last, fmt, at } from '../data.js';
import { viewHead, section, failed, readingCell, panels, note } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';

export async function render(root, params, { setParam }) {
  root.append(viewHead('Federal fiscal and debt', 'Receipts, outlays and the deficit from the Monthly Treasury Statement, debt outstanding each day, and debt across households, companies and government.'));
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

  root.append(panels(3,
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
  root.append(...section('Budget', 'Deficits are outlays minus receipts. The 12-month sums remove seasonal swings such as April tax receipts.', budget.node));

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
  root.append(...section('Debt', 'Sector debt is credit-market debt from the Federal Reserve financial accounts, divided by nominal GDP.', debtGrid.node));
  root.append(note('Receipts, outlays and deficits are the Treasury\'s gross monthly figures. Fiscal years run October to September.'));
}
