// Data loading and series arithmetic shared by the views.
const cache = {};

// fresh: never from any cache (quotes). again: ask the server whether the file has changed (charts on an open page).
export function load(name, { fresh = false, again = false } = {}) {
  if (!fresh && !again && cache[name]) return cache[name];
  const url = `data/${name}${fresh ? `?t=${Date.now()}` : ''}`;
  const p = fetch(url, { cache: fresh ? 'no-store' : 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
    return r.json();
  });
  const had = cache[name];
  cache[name] = p.catch((e) => { if (again && had) cache[name] = had; else delete cache[name]; throw e; });
  return cache[name];
}

// after a full update every file may have changed: the next page opened reads them again
export function forget() { for (const k of Object.keys(cache)) delete cache[k]; }

export const T = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +(iso.slice(8, 10) || 1));
export const iso = (t) => new Date(t).toISOString().slice(0, 10);

export function S(macro, id, scale = 1) {
  const pts = macro?.series?.[id];
  return pts ? pts.map(([d, v]) => [T(d), v * scale]) : [];
}

export const last = (pts) => (pts.length ? pts[pts.length - 1] : null);

// value on or before t (binary search)
export function at(pts, t) {
  let lo = 0, hi = pts.length - 1, best = null;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (pts[m][0] <= t) { best = pts[m]; lo = m + 1; } else hi = m - 1;
  }
  return best;
}

export function yoy(pts) {
  const byM = new Map(pts.map(([t, v]) => { const d = new Date(t); return [d.getUTCFullYear() * 12 + d.getUTCMonth(), v]; }));
  return pts.map(([t, v]) => {
    const d = new Date(t);
    const p = byM.get(d.getUTCFullYear() * 12 + d.getUTCMonth() - 12);
    return p ? [t, (v / p - 1) * 100] : null;
  }).filter(Boolean);
}

// year-over-year % for quarterly series
export function yoyQ(pts) {
  return pts.map(([t, v], i) => (i >= 4 && pts[i - 4][1] ? [t, (v / pts[i - 4][1] - 1) * 100] : null)).filter(Boolean);
}

export const change = (pts) => pts.slice(1).map(([t, v], i) => [t, v - pts[i][1]]);

export function rolling(pts, n, fn = 'sum') {
  const out = [], gaps = pts.slice(1).map((p, i) => p[0] - pts[i][0]).sort((a, b) => a - b), g = (gaps[gaps.length >> 1] || 0) / 864e5;
  // a sum of 12 months or 4 quarters must cover just that: none is given across a missing month
  const most = fn === 'sum' && g > 27 && g < 32 ? ((n - 1) * 31 + 3) * 864e5 : fn === 'sum' && g > 88 && g < 93 ? ((n - 1) * 92 + 3) * 864e5 : Infinity;
  for (let i = n - 1; i < pts.length; i++) {
    if (pts[i][0] - pts[i - n + 1][0] > most) continue;
    const w = pts.slice(i - n + 1, i + 1).map((p) => p[1]);
    out.push([pts[i][0], fn === 'sum' ? w.reduce((a, b) => a + b, 0) : w.reduce((a, b) => a + b, 0) / n]);
  }
  return out;
}

// combine series on the dates of the first, carrying the others forward (for mixed daily / weekly data)
export function combine(base, others, fn, maxLagDays = 10) {
  return base.map(([t, v]) => {
    const xs = others.map((o) => at(o, t));
    if (xs.some((x) => !x || t - x[0] > maxLagDays * 864e5)) return null;
    return [t, fn(v, ...xs.map((x) => x[1]))];
  }).filter(Boolean);
}

export function ratio(a, b, scale = 100) {
  return combine(a, [b], (x, y) => (y ? (x / y) * scale : null), 200).filter((p) => p[1] !== null);
}

export function startOf(range, now = Date.now()) {
  if (range === 'Max') return null; // the whole series
  const years = { '1Y': 1, '3Y': 3, '5Y': 5, '10Y': 10, '20Y': 20, '30Y': 30, '40Y': 40 }[range] || 10;
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear() - years, d.getUTCMonth(), d.getUTCDate());
}

export function monthsBefore(t, n) {
  const d = new Date(t);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() - n;
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(d.getUTCDate(), dim));
}

export function percentile(values, v) {
  const xs = values.filter((x) => x !== null).sort((a, b) => a - b);
  if (!xs.length) return null;
  const below = xs.filter((x) => x < v).length;
  return Math.round((below / xs.length) * 100);
}

// formatting
export const fmt = {
  pct: (v, d = 1) => (v === null || v === undefined ? 'n/a' : `${v.toFixed(d)}%`),
  pp: (v, d = 2) => (v === null || v === undefined ? 'n/a' : `${v > 0 ? '+' : ''}${v.toFixed(d)}`),
  num: (v, d = 0) => (v === null || v === undefined ? 'n/a' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })),
  usd: (v, d = 2) => (v === null || v === undefined ? 'n/a' : `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`),
  bn: (v, d = 0) => (v === null || v === undefined ? 'n/a' : `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}B`),
  tn: (v, d = 2) => (v === null || v === undefined ? 'n/a' : `${v < 0 ? '−' : ''}$${Math.abs(v).toFixed(d)}T`),
  signed: (v, d = 1) => (v === null || v === undefined ? 'n/a' : `${Number(v.toFixed(d)) > 0 ? '+' : Number(v.toFixed(d)) < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`),
  date: (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }),
  month: (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
  quarter: (t) => { const d = new Date(t); return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`; },
};

export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const contractLabel = (c) => `${MON[+c.slice(5, 7) - 1]} ${c.slice(2, 4)}`;
