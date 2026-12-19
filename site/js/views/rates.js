import { h } from '../charts.js';
import { load, S, T, iso, combine, last, fmt } from '../data.js';
import { viewHead, section, failed, panels, note } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { explorer } from './explorer.js';
import { liveCells } from './overview.js';

const TENORS = [['DGS1MO', '1M', 1 / 12], ['DGS3MO', '3M', 0.25], ['DGS6MO', '6M', 0.5], ['DGS1', '1Y', 1], ['DGS2', '2Y', 2], ['DGS3', '3Y', 3],
  ['DGS5', '5Y', 5], ['DGS7', '7Y', 7], ['DGS10', '10Y', 10], ['DGS20', '20Y', 20], ['DGS30', '30Y', 30]];

export const SUBS = [['yields', 'Live yields and the curve'], ['history', 'Policy, spreads and credit']];

export async function render(root, params, ctx) {
  const { setParam, sub } = ctx;
  const sink = document.createElement('div');
  const R = (id) => (sub === id ? root : sink);
  root.append(viewHead('Rates and credit', 'The policy rate, the Treasury curve on any day since 2015, term spreads, real yields and corporate credit spreads.'));
  let m;
  try { m = await load('macro.json'); } catch (e) { root.append(failed('Rates data', e)); return; }

  const liveBox = h('div', { class: 'panels readings' });
  R('yields').append(liveBox);
  const keys = [['ust13w', '13-week bill', (v) => fmt.pct(v, 3)], ['ust5y', '5-year Treasury', (v) => fmt.pct(v, 3)], ['ust10y', '10-year Treasury', (v) => fmt.pct(v, 3)], ['ust30y', '30-year Treasury', (v) => fmt.pct(v, 3)]];
  load('live.json', { fresh: true }).then((l) => liveBox.replaceChildren(...liveCells(l, keys))).catch(() => liveBox.remove());
  const onLive = (e) => { if (ctx.isCurrent()) liveBox.replaceChildren(...liveCells(e.detail, keys)); else window.removeEventListener('live', onLive); };
  window.addEventListener('live', onLive);

  // the curve on any date from the daily constant-maturity series
  const byTenor = Object.fromEntries(TENORS.map(([id]) => [id, new Map((m.series[id] || []).map(([d, v]) => [d, v]))]));
  const dates = [...byTenor.DGS10.keys()].filter((d) => byTenor.DGS2.has(d)).sort();
  const curveOn = (d) => ({ values: Object.fromEntries(TENORS.map(([id, lab]) => [lab, byTenor[id].get(d) ?? null])) });
  const ex = explorer({
    title: 'Treasury yield curve', src: 'Treasury constant-maturity yields, daily close', key: 'yc',
    dates, curveOn, catsOf: () => TENORS.map((t) => t[1]), catFmt: Object.assign((c) => c, { header: 'Maturity' }),
    yFmt: (v) => `${v.toFixed(2)}%`, diffFmt: (v) => `${v > 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(0)} bp`, params, setParam,
  });
  R('yields').append(...section('Yield curve', 'Pick any date. The orange line is that day; the others are the same curve 1, 3, 6 and 12 months before it.', panels(1, ex.node)));

  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  if (sub !== 'history') return;
  root.append(controls(rc.node));
  const d10 = S(m, 'DGS10'), d2 = S(m, 'DGS2'), d3m = S(m, 'DGS3MO');
  const bp = (v) => `${v.toFixed(0)} bp`;
  const spreadStart = S(m, 'BAMLH0A0HYM2')[0]?.[0];
  const g = chartGrid([
    { title: 'Policy and market rates', src: 'Federal Reserve, New York Fed, Treasury', span: true, tall: true, freq: 'd', yFmt: (v) => `${v.toFixed(1)}%`, tipFmt: (v) => `${v.toFixed(2)}%`, series: [
      { name: 'Fed funds target, upper', color: C.accent, points: S(m, 'DFEDTARU') },
      { name: 'SOFR', color: C.ref, points: S(m, 'SOFR') },
      { name: '2-year', color: C.s3, points: d2 },
      { name: '10-year', color: C.s1, points: d10 }] },
    { title: 'Term spreads', src: 'Treasury (negative means inverted)', freq: 'd', yFmt: bp, series: [
      { name: '10-year minus 2-year', color: C.s1, points: combine(d10, [d2], (a, b) => (a - b) * 100, 5) },
      { name: '10-year minus 3-month', color: C.s3, points: combine(d10, [d3m], (a, b) => (a - b) * 100, 5) }] },
    { title: '10-year real yield and breakeven inflation', src: 'Treasury TIPS, Federal Reserve Bank of St. Louis', freq: 'd', yFmt: (v) => `${v.toFixed(1)}%`, tipFmt: (v) => `${v.toFixed(2)}%`, series: [
      { name: 'Real yield (TIPS)', color: C.s1, points: S(m, 'DFII10') },
      { name: 'Breakeven inflation', color: C.s3, points: S(m, 'T10YIE') }] },
    { title: 'Mortgage rate and the 10-year', src: 'Freddie Mac, Treasury', freq: 'd', yFmt: (v) => `${v.toFixed(1)}%`, tipFmt: (v) => `${v.toFixed(2)}%`, series: [
      { name: '30-year mortgage', color: C.s1, points: S(m, 'MORTGAGE30US') }, { name: '10-year Treasury', color: C.ref, points: d10 }] },
    { title: 'Corporate credit spreads', src: 'ICE BofA option-adjusted spreads, last three years only', freq: 'd', yFmt: bp, minX: spreadStart, series: [
      { name: 'High yield', color: C.s1, points: S(m, 'BAMLH0A0HYM2', 100) },
      { name: 'BBB', color: C.s3, points: S(m, 'BAMLC0A4CBBB', 100) },
      { name: 'Investment grade', color: C.s2, points: S(m, 'BAMLC0A0CM', 100) },
      { name: 'AAA', color: C.ref, points: S(m, 'BAMLC0A1CAAA', 100) }] },
  ], rc.x0);
  grids.push(g);
  root.append(...section('History', 'Daily closes.', g.node));
  root.append(note(`Credit spreads start in ${spreadStart ? fmt.month(spreadStart) : 'late 2023'}: ICE Data Indices, which owns the BofA bond indexes, lets FRED publish only the latest three years, so earlier history cannot be republished here. The chart always starts where the licensed data starts.`));
  const cp = combinePanel([
    { title: 'Fed funds target, upper', yFmt: (v) => `${v.toFixed(1)}%`, freq: 'd', series: [{ name: 'Fed funds target, upper', points: S(m, 'DFEDTARU') }] },
    { title: '2-year Treasury', yFmt: (v) => `${v.toFixed(1)}%`, freq: 'd', series: [{ name: '2-year Treasury', points: d2 }] },
    { title: '10-year Treasury', yFmt: (v) => `${v.toFixed(1)}%`, freq: 'd', series: [{ name: '10-year Treasury', points: d10 }] },
    { title: '10-year minus 2-year', yFmt: bp, freq: 'd', series: [{ name: '10-year minus 2-year', points: combine(d10, [d2], (a, b) => (a - b) * 100, 5) }] },
    { title: 'Real 10-year', yFmt: (v) => `${v.toFixed(1)}%`, freq: 'd', series: [{ name: 'Real 10-year (TIPS)', points: S(m, 'DFII10') }] },
    { title: '30-year mortgage', yFmt: (v) => `${v.toFixed(1)}%`, freq: 'd', series: [{ name: '30-year mortgage', points: S(m, 'MORTGAGE30US') }] },
    { title: 'High-yield spread', yFmt: bp, freq: 'd', series: [{ name: 'High-yield spread', points: S(m, 'BAMLH0A0HYM2', 100) }] },
    { title: 'S&P 500', yFmt: (v) => fmt.num(v), freq: 'd', series: [{ name: 'S&P 500', points: S(m, 'SP500') }] },
  ], rc.x0, { pick: [2, 3] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any two to four of these on one chart.', cp.node)); }
  root.append(note('Live yields above are CBOE Treasury yield indexes through Yahoo Finance; the curve and history use the Treasury\'s official daily close, published the next morning.'));
}
