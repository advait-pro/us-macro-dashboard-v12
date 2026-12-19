import { h, timeChart, legend } from '../charts.js';
import { load, S, T, at, yoy, last, percentile, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, readingCell, note } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';

// Net liquidity = Fed total assets - Treasury General Account - overnight reverse repo, in $ trillions.
export function netLiquidity(m, f) {
  const walcl = S(m, 'WALCL', 1e-6); // weekly, $ millions -> $ trillions
  const rrp = S(m, 'RRPONTSYD', 1e-3); // daily, $ billions -> $ trillions
  const tgaDaily = (f?.tga || []).map(([d, v]) => [T(d), v / 1000]);
  const tgaWeekly = S(m, 'WTREGEN', 1e-6);
  const tga = tgaDaily.length ? tgaDaily : tgaWeekly;
  const days = [...new Set([...tga.map((p) => p[0]), ...rrp.map((p) => p[0]), ...walcl.map((p) => p[0])])].sort((a, b) => a - b);
  const out = [];
  for (const t of days) {
    const a = at(walcl, t), b = at(tga, t) || at(tgaWeekly, t), c = at(rrp, t);
    if (!a || !b || !c || t - a[0] > 9 * 864e5 || t - b[0] > 9 * 864e5 || t - c[0] > 5 * 864e5) continue;
    out.push([t, a[1] - b[1] - c[1]]);
  }
  return { nl: out, walcl, tga, rrp };
}

export async function render(root, params, { setParam }) {
  root.append(viewHead('Liquidity', 'How much central-bank money the financial system holds: the Fed\'s balance sheet, less cash parked at the Treasury and in the Fed\'s reverse repo facility.'));
  let m, f;
  try { [m, f] = await Promise.all([load('macro.json'), load('fiscal.json').catch(() => null)]); } catch (e) { root.append(failed('Liquidity data', e)); return; }
  const { nl, walcl, tga, rrp } = netLiquidity(m, f);
  if (!nl.length) { root.append(failed('Net liquidity', new Error('missing components'))); return; }

  const [t1, v1] = last(nl);
  const four = Date.UTC(new Date(t1).getUTCFullYear() - 4, new Date(t1).getUTCMonth(), new Date(t1).getUTCDate());
  const win = nl.filter((p) => p[0] >= four);
  const vals = win.map((p) => p[1]);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const pctl = percentile(vals, v1);
  const m1 = at(nl, t1 - 30 * 864e5);

  const lead = panel('Net liquidity, last four years', 'Federal Reserve H.4.1, Treasury Daily Statement, New York Fed', { chartCls: 'tall' });
  const reading = readingCell({ label: 'Net liquidity today', value: fmt.tn(v1, 2), big: true,
    delta: m1 ? v1 - m1[1] : null, deltaText: m1 ? `${fmt.signed((v1 - m1[1]) * 1000, 0)}B in a month` : null, when: fmt.date(t1) });
  reading.append(
    h('p', { class: 'context' }, `Higher than ${pctl}% of days in the last four years. The four-year range is ${fmt.tn(lo, 2)} to ${fmt.tn(hi, 2)}.`));
  const leadWrap = h('div', { class: 'panels lead-reading' }, reading, lead.node);
  lead.head.after(legend([{ name: 'Net liquidity', color: C.s1 }, { name: 'Four-year low and high', color: C.ref, dash: true }, { name: 'Today', color: C.accent }]));
  root.append(leadWrap);
  timeChart(lead.body, {
    series: [
      { name: 'Net liquidity', color: C.s1, points: win },
      { name: 'Four-year high', color: C.ref, dash: true, thin: true, points: [[four, hi], [t1, hi]] },
      { name: 'Four-year low', color: C.ref, dash: true, thin: true, points: [[four, lo], [t1, lo]] }],
    yFmt: (v) => fmt.tn(v, 1), tipFmt: (v) => fmt.tn(v, 3), freq: 'd', x0: four, x1: t1, markers: [{ t: t1, label: 'Today' }], label: 'Net liquidity, four years' });

  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)), '5Y');
  root.append(controls(rc.node));
  const g = chartGrid([
    { title: 'Components', src: 'Federal Reserve, Treasury, New York Fed', span: true, freq: 'd', yFmt: (v) => fmt.tn(v, 1), tipFmt: (v) => fmt.tn(v, 3), series: [
      { name: 'Fed total assets', color: C.s1, points: walcl },
      { name: 'Treasury General Account', color: C.s3, points: tga },
      { name: 'Reverse repo', color: C.s2, points: rrp }] },
    { title: 'Bank reserves at the Fed', src: 'Federal Reserve H.4.1', freq: 'd', yFmt: (v) => fmt.tn(v, 1), tipFmt: (v) => fmt.tn(v, 3), series: [{ name: 'Reserves', color: C.s1, points: S(m, 'WRESBAL', 1e-6) }] },
    { title: 'M2 money supply, year over year', src: 'Federal Reserve H.6', freq: 'm', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => `${v.toFixed(1)}%`, series: [{ name: 'M2 growth', color: C.s1, points: yoy(S(m, 'M2SL')) }] },
    { title: 'Financial conditions', src: 'Chicago Fed NFCI (below zero is looser than average)', freq: 'd', yFmt: (v) => v.toFixed(2), series: [{ name: 'NFCI', color: C.s1, points: S(m, 'NFCI') }] },
    { title: 'Trade-weighted dollar', src: 'Federal Reserve, broad index', freq: 'd', yFmt: (v) => v.toFixed(0), series: [{ name: 'Dollar index', color: C.s1, points: S(m, 'DTWEXBGS') }] },
  ], rc.x0);
  grids.push(g);
  root.append(...section('Drivers', 'When the Treasury builds its cash balance or money moves into reverse repo, liquidity leaves the banking system.', g.node));
  root.append(note('The Fed\'s balance sheet is weekly (Wednesday); the Treasury cash balance and reverse repo are daily, so net liquidity moves daily between Fed reports.'));
}
