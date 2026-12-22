// Today's Treasury curve before the Treasury publishes the official one in the evening.
// Live quotes exist for 3 months, 2 (a futures contract), 5, 10 and 30 years. The other maturities are the last official
// close plus the move since then at the nearest quoted maturities, in proportion to (log) maturity: an estimate.
import { S, last, iso } from './data.js';

export const TENORS = [['DGS1MO', '1M', 1 / 12], ['DGS3MO', '3M', 0.25], ['DGS6MO', '6M', 0.5], ['DGS1', '1Y', 1], ['DGS2', '2Y', 2], ['DGS3', '3Y', 3],
  ['DGS5', '5Y', 5], ['DGS7', '7Y', 7], ['DGS10', '10Y', 10], ['DGS20', '20Y', 20], ['DGS30', '30Y', 30]];
const QUOTED = { '3M': 'ust13w', '2Y': 'ust2y', '5Y': 'ust5y', '10Y': 'ust10y', '30Y': 'ust30y' };

// The 10-year yield now: the live quote until the Treasury has published that day's official close, then the close.
export function tenYear(m, live) {
  const q = live?.quotes?.ust10y, close = last(S(m, 'DGS10'));
  return q?.price != null && (!close || !q.time || q.time.slice(0, 10) > iso(close[0])) ? q.price : close?.[1] ?? null;
}

// -> { date, time, values: {'1M': v, ...}, quoted: ['3M', ...] }, or null when the official close is already as new
export function liveCurve(m, live) {
  const q = live?.quotes || {}, day = q.ust10y?.time?.slice(0, 10), close = last(S(m, 'DGS10'));
  if (!day || !close || day <= iso(close[0])) return null;
  const base = Object.fromEntries(TENORS.map(([id, lab]) => [lab, last(S(m, id))?.[1] ?? null]));
  const known = TENORS.map(([, lab, yrs]) => {
    const x = q[QUOTED[lab]];
    return x && x.price != null && base[lab] != null && x.time?.slice(0, 10) === day ? [Math.log(yrs), x.price - base[lab], lab] : null;
  }).filter(Boolean);
  if (known.length < 3) return null;
  const values = {};
  for (const [, lab, yrs] of TENORS) {
    const x = Math.log(yrs), i = known.findIndex((k) => k[0] >= x), a = known[i - 1], b = known[i];
    const d = i === 0 ? b[1] : i < 0 ? known[known.length - 1][1] : a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0]));
    values[lab] = base[lab] == null ? null : base[lab] + d;
  }
  return { date: day, time: q.ust10y.time.slice(11), values, quoted: known.map((k) => k[2]) };
}
