// Germany: what the Bundesbank expected in every June and December since 2001, and how each year turned out.
// Data: site/data/de_forecast.json from scripts/de.py and de_site.py (European Central Bank, Macroeconomic Projection Database; outcomes from Eurostat).
import { h, timeChart, legend } from '../charts.js';
import { load, T, fmt } from '../data.js';
import { viewHead, section, failed, panels, panel, readingCell, note, table, select, control } from '../ui.js';
import { controls, C } from './common.js';

const pct = (v) => (v == null ? 'n/a' : `${v < 0 && v.toFixed(1) !== '-0.0' ? '−' : ''}${Math.abs(v).toFixed(1)}%`);
const VARS = [['gdp', 'Real GDP growth', 'year over year'], ['cpi', 'Inflation', 'consumer prices, average for the year'], ['jobless', 'Unemployment', 'average for the year'], ['rate', 'Interest rate', 'three-month money, the path markets expected, which the forecast assumes']];
const SHORT = { gdp: 'Growth', cpi: 'Inflation', jobless: 'Unemployment' };
const WHO = { DE: 'Germany', EA: 'Euro area', FR: 'France', IT: 'Italy', ES: 'Spain', NL: 'Netherlands', AT: 'Austria' };
const name = (r) => fmt.month(T(r)), year = (r) => +r.slice(0, 4), dec = (r) => r.slice(5, 7) === '12';
const line = (nm, points, color = C.s1, more = {}) => ({ name: nm, color, points, ...more });
const mid = (y) => Date.UTC(+y, 0, 1);
const dots = (m) => Object.entries(m || {}).sort().map(([y, v]) => [mid(y), v]);

export async function forecasts(root, params, { setParam, isCurrent }) {
  let D;
  try { D = await load('de_forecast.json'); } catch (e) { root.append(viewHead('Economy'), failed('The forecasts', e)); return; }
  if (!isCurrent()) return;
  const R = D.rounds, A = D.actual, reps = Object.keys(R).sort(), newest = reps[reps.length - 1], prev = reps[reps.length - 2];
  root.append(viewHead('Economy', 'Every June and December the Bundesbank publishes where it expects growth, inflation and unemployment in Germany to go. Here is the latest set in the European Central Bank\'s records, any earlier one since 2001, and what actually happened.'));
  const next = String(year(newest) + 1);
  root.append(panels(3, ...VARS.slice(0, 3).map(([k, n]) => readingCell({ label: `${n}, forecast for ${next}`, value: pct(R[newest][k][next]), deltaText: R[prev][k]?.[next] == null ? null : `${pct(R[prev][k][next])} in the forecast of ${name(prev)}`, when: `forecast of ${name(newest)}` }))));
  if (D.euro > newest) root.append(note(`A newer round is out. The central banks published their joint forecast for the euro area in ${name(D.euro)}. The European Central Bank releases the figures for single countries about two weeks after that, and they appear here once they are in its database. The Bundesbank puts out its own forecast for Germany on the day: `, h('a', { href: 'https://www.bundesbank.de/en/press/press-releases', target: '_blank', rel: 'noopener' }, 'its press releases'), '.'));

  // the latest forecast against an earlier one and what happened
  let old = reps.includes(params.get('rep')) ? params.get('rep') : prev;
  const ps = VARS.map(([k, n, w]) => ({ k, n, p: panel(n, w) }));
  const relegend = (p, series) => { const lg = legend(series.map((x) => ({ name: x.name, color: x.color, dash: x.dash }))); if (p.head.nextSibling?.classList?.contains('legend')) p.head.nextSibling.replaceWith(lg); else p.head.after(lg); };
  const draw = () => {
    const from = Math.min(2012, year(old) - 3);
    for (const { k, n, p } of ps) {
      const made = [[newest, C.accent, {}], ...(old === newest || !dots(R[old][k]).length ? [] : [[old, C.s3, { dash: true }]])];
      const series = [line('What happened', dots(A[k])), ...made.map(([r, c, o]) => line(`Forecast, ${name(r)}`, dots(R[r][k]), c, o))];
      relegend(p, series);
      timeChart(p.body, { series, yFmt: pct, freq: 'y', x0: Date.UTC(from, 0, 1), x1: Math.max(...series.flatMap((x) => x.points.map((q) => q[0]))), zero: k === 'gdp', label: n });
    }
  };
  root.append(...section('The latest forecast', 'Each point is a calendar year. Pick an earlier forecast to see what it said at the time.',
    controls(control('Compare with the forecast of', select(reps.slice(0, -1).reverse().map((r) => [r, name(r)]), old, (v) => { old = v; setParam('rep', v === prev ? null : v); draw(); }, 'Earlier forecast'))), panels(2, ...ps.map((x) => x.p.node))));
  requestAnimationFrame(draw);

  // how the view of a single year moved
  const years = [...new Set(reps.flatMap((r) => Object.keys(R[r].gdp)))].sort().filter((y) => reps.filter((r) => R[r].gdp[y] != null).length >= 3).reverse();
  let y = years.includes(params.get('y')) ? params.get('y') : (years.includes('2022') ? '2022' : years[0]);
  const yp = panel('', 'forecasts for the same year, by the month they were made', { chartCls: 'tall' }), out = h('p', { class: 'note' });
  const drawYear = () => {
    yp.head.querySelector('h3').textContent = `What the forecasts said about ${y}`;
    const series = VARS.slice(0, 3).map(([k, n], i) => line(n, reps.filter((r) => R[r][k]?.[y] != null).map((r) => [T(r), R[r][k][y]]), [C.s1, C.accent, C.ok][i]));
    relegend(yp, series);
    const ts = series.flatMap((x) => x.points.map((q) => q[0]));
    timeChart(yp.body, { series, yFmt: pct, freq: 'm', x0: Math.min(...ts), x1: Math.max(...ts), zero: true, label: `Forecasts for ${y}` });
    out.textContent = A.gdp[y] == null || A.cpi[y] == null || A.jobless[y] == null ? `Full figures for ${y} are not out yet.` : `How ${y} turned out: growth ${pct(A.gdp[y])}, inflation ${pct(A.cpi[y])}, unemployment ${pct(A.jobless[y])}.`;
  };
  yp.node.append(out);
  root.append(...section('How the view of one year changed', 'The first forecast for a year is made up to two years before it starts, and the last one in its December.',
    controls(control('Year', select(years.map((v) => [v, v]), y, (v) => { y = v; setParam('y', v); drawYear(); }, 'Year'))), panels(1, yp.node)));
  requestAnimationFrame(drawYear);

  // forecast against outcome
  const miss = (k, isDec, ahead) => reps.filter((r) => dec(r) === isDec).map((r) => { const t = String(year(r) + ahead), f = R[r][k]?.[t], a = A[k][t]; return f == null || a == null ? null : { t, e: f - a }; }).filter(Boolean);
  const avg = (l, f) => l.reduce((s, x) => s + f(x.e), 0) / l.length;
  const ROWS = [[true, 0, 'Dec, same year'], [false, 0, 'Jun, same year'], [true, 1, 'Dec, year before'], [false, 1, 'Jun, year before'], [true, 2, 'Dec, 2 years before'], [false, 2, 'Jun, 2 years before']]
    .map(([d, n, label]) => ({ label, m: Object.fromEntries(Object.keys(SHORT).map((k) => [k, miss(k, d, n)])) }));
  const pp = (v) => `${v.toFixed(1)} points`, lean = (v) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`);
  const g1 = ROWS[2].m.gdp, big = (l) => l.reduce((a, b) => (Math.abs(b.e) > Math.abs(a.e) ? b : a)), bg = big(g1), bc = big(ROWS[2].m.cpi), says = (b) => `${pp(Math.abs(b.e))} too ${b.e > 0 ? 'high' : 'low'}`;
  root.append(...section('How far off they were', `The gap between forecast and outcome, averaged over every round since 2001; the lean sets the highs against the lows, so a plus means the forecasts were more often or further too high. Made in the December before, the forecast of growth was off by ${pp(avg(g1, Math.abs))} on average. The largest misses were for ${bg.t}, when growth was forecast ${says(bg)}, and ${bc.t}, when inflation was forecast ${says(bc)}.`,
    panels(3, ...Object.entries(SHORT).map(([k, n]) => {
      const p = panel(n, 'percentage points');
      p.body.replaceWith(table([{ label: 'Made in', get: (r) => r.label }, { label: 'Miss', num: true, get: (r) => avg(r.m[k], Math.abs).toFixed(1) }, { label: 'Lean', num: true, get: (r) => lean(avg(r.m[k], (e) => e)) }], ROWS));
      return p.node;
    }))));
  const rows = reps.filter((r) => dec(r) && A.gdp[String(year(r) + 1)] != null).reverse();
  root.append(...section('A year ahead: forecast against outcome', 'What each December forecast said about the next year, and what the figure turned out to be. Newest first.', panels(1, h('section', { class: 'panel' }, table([
    { label: 'Forecast made', get: (r) => name(r) }, { label: 'For', get: (r) => String(year(r) + 1) },
    ...Object.entries(SHORT).flatMap(([k, n]) => [{ label: `${n}: said`, num: true, get: (r) => pct(R[r][k]?.[String(year(r) + 1)]) }, { label: 'actual', num: true, get: (r) => pct(A[k][String(year(r) + 1)]) }])], rows)))));

  // Germany against its neighbours, same round
  const P = D.peers, ys = Object.keys(P.DE.gdp).sort();
  const order = ['DE', 'EA', ...Object.keys(P).filter((c) => c !== 'DE' && c !== 'EA').sort((a, b) => WHO[a].localeCompare(WHO[b]))];
  root.append(...section('Germany and its neighbours', `The forecasts of ${name(newest)}, made by each country's central bank on the same assumptions about oil prices, interest rates and world trade.`, panels(3, ...Object.entries(SHORT).map(([k, n]) => {
    const p = panel(n, VARS.find((v) => v[0] === k)[2]);
    p.body.replaceWith(table([{ label: 'Country', get: (c) => WHO[c] }, ...ys.map((t) => ({ label: t, num: true, get: (c) => pct(P[c][k]?.[t]) }))], order));
    return p.node;
  }))));
  root.append(note('Forecasts: European Central Bank, Macroeconomic Projection Database. The Bundesbank makes the German figures as part of the joint June and December rounds of the euro area\'s central banks. They are single central figures: no range and no votes of individual policymakers, which the Federal Reserve does publish. The European Central Bank does not forecast its own interest rate, so the last chart shows what markets expected at the time. Outcomes: Eurostat, calculated here from its quarterly and monthly figures; growth is adjusted for the number of working days, as the forecasts are. Outcomes are today\'s figures, which have been revised since the forecasts were made. Unemployment rates from before 2014 have since moved by up to about one point, up or down, so part of those early gaps is not a forecasting error.'));
}
