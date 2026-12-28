// Global markets, Rates: 10-year government bond yields and central bank policy rates around the world.
import { h } from '../charts.js';
import { load, T, fmt } from '../data.js';
import { section, failed, note, seg, control, panel, panels, table, readingCell } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { carryOn } from '../livecurve.js';
import { treemap, heatKey } from '../treemap.js';

const HZ = [['d1', '1 day'], ['m3', '3 months'], ['m6', '6 months'], ['y1', '1 year']];
const MONTHS = { m3: 3, m6: 6, y1: 12, y10: 120 };
const CAP = { d1: 10, m3: 50, m6: 75, y1: 100 }; // basis points at which a tile reaches full colour
const COL = { US: C.s1, XM: C.s3, DE: C.accent, GB: C.ok, JP: C.bad, IN: 'var(--ind-prof)', CN: C.ref };
const PAL = [C.s1, C.accent, C.s3, C.ok, C.bad];

const sg = (v, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const bp = (v) => `${sg(v)} bp`;
const pc2 = (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%`;
const rate = (v) => `${v < 0 ? '−' : ''}${String(+Math.abs(v).toFixed(3)).replace(/^(\d+)$/, '$1.00').replace(/^(\d+\.\d)$/, '$10')}%`;
const day = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const mon = (s) => fmt.month(T(s));
const when = (y, d) => (y.freq === 'm' ? mon(d) : day(d));
const back = (d, n) => { // the same day n months earlier, or the last day of that month
  const [y, m, dd] = d.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 - n, 1));
  const end = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(dd, end))).toISOString().slice(0, 10);
};

// change in basis points from the reading on or before each earlier date to the latest one
export function yieldMoves(y) {
  const p = y.points, [ld, lv] = p[p.length - 1], out = { last: lv, asof: ld };
  if (y.freq === 'd') { out.d1 = (lv - p[p.length - 2][1]) * 100; out.d1_from = p[p.length - 2][0]; }
  for (const [k, n] of Object.entries(MONTHS)) {
    const cut = back(ld, n), b = [...p].reverse().find(([d]) => d <= cut);
    if (b) { out[k] = (lv - b[1]) * 100; out[`${k}_from`] = b[0]; }
  }
  return out;
}

// the rate in force on a day, from [[date, rate]...] at each change
const inForce = (steps, d) => { let v = null; for (const [t, r] of steps) { if (t <= d) v = r; else break; } return v; };

// a step line: a point every week and on both sides of each change, so the chart and its tooltip hold the rate in force
// up to today: a rate stays in force until the next decision
function stepLine(p, today) {
  const out = new Map(), DAY = 864e5, s = p.steps.map(([d, v]) => [T(d), v]), end = Math.max(T(p.asof), T(today));
  s.forEach(([t, v], i) => {
    const stop = i + 1 < s.length ? s[i + 1][0] - DAY : end;
    for (let x = t; x < stop; x += 7 * DAY) out.set(x, v);
    out.set(stop, v);
  });
  return [...out].sort((a, b) => a[0] - b[0]);
}

export async function worldRates(root, params, ctx) {
  let W;
  try { W = await load('worldrates.json'); } catch (e) { root.append(failed('World interest rates', e)); return; }
  const Y = W.yields, P = W.policy;
  const M = Object.fromEntries(Object.entries(Y).map(([k, y]) => [k, yieldMoves(y)]));

  root.append(h('div', { class: 'panels readings' }, ...['US', 'XM', 'DE', 'GB', 'JP', 'IN', 'CA', 'AU'].filter((k) => Y[k]).map((k) =>
    readingCell({ label: `${Y[k].name}, 10-year`, value: pc2(M[k].last), deltaText: M[k].y1 == null ? null : `${bp(M[k].y1)} in a year`, when: Y[k].freq === 'm' ? `${mon(M[k].asof)} average` : day(M[k].asof) }))));

  // ---- 10-year yields: heatmap and table
  let hz = HZ.some(([k]) => k === params.get('h')) ? params.get('h') : 'y1';
  const box = h('div', {});
  const monthly = Object.values(Y).filter((y) => y.freq === 'm').map((y) => y.name);
  const draw = () => {
    const name = HZ.find(([k]) => k === hz)[1], cap = CAP[hz];
    const items = Object.entries(Y).map(([k, y]) => {
      const m = M[k];
      return { id: k, label: y.name, sub: pc2(m.last), group: y.region, v: 1, c: m[hz] == null ? null : -m[hz],
        tip: [['Yield change', m[hz] == null ? 'n/a (monthly data)' : bp(m[hz])], ['Since', m[`${hz}_from`] ? when(y, m[`${hz}_from`]) : 'n/a'], ['10-year yield', `${pc2(m.last)} (${when(y, m.asof)})`], ['Source', y.src]] };
    });
    box.replaceChildren(
      ...section('10-year government bond yields', `Colour: change in each yield over ${name}, in basis points (100 is one percentage point). Red means yields rose, so bond prices fell. Tiles are the same size; grouped by region.${hz === 'd1' ? ` Grey: ${monthly.join(', ')}, where only monthly figures are free.` : ''}`),
      treemap({ items, groups: true, sort: false, cap, fmt: (v) => bp(-v), aspect: 0.45, label: `Heatmap of 10-year government bond yields, coloured by ${name} change` }),
      heatKey(cap, (v) => sg(-v), 'Yields up (bp)', 'Yields down (bp)'));
  };
  root.append(controls(control('Move over', seg(HZ, hz, (v) => { hz = v; ctx.setParam('h', v === 'y1' ? null : v); draw(); }, 'Period of the move'))), box);
  draw();
  const tone = (k) => (r) => (r.m[k] > 0.5 ? 'neg' : r.m[k] < -0.5 ? 'pos' : '');
  const col = (k, label) => ({ label, num: true, get: (r) => (r.m[k] == null ? '–' : sg(r.m[k])), tone: tone(k) });
  root.append(panels(1, h('section', { class: 'panel' }, table([
    { label: '10-year yield', get: (r) => r.y.name }, { label: 'Latest', num: true, get: (r) => pc2(r.m.last) },
    col('d1', '1 day, bp'), col('m3', '3 months'), col('m6', '6 months'), col('y1', '1 year'), col('y10', '10 years'),
    { label: 'As of', num: true, get: (r) => (r.y.freq === 'm' ? `${mon(r.m.asof)}, monthly` : day(r.m.asof)) },
  ], Object.keys(Y).map((k) => ({ y: Y[k], m: M[k] })).sort((a, b) => b.m.last - a.m.last)))));

  // ---- histories
  const live = await load('live.json', { fresh: true }).catch(() => null);
  const pts = (k) => { const p = Y[k].points.map(([d, v]) => [T(d), v]); return k === 'US' ? carryOn(p, live?.quotes?.ust10y) : p; };
  const yl = (title, ks, extra = {}) => ({ title, src: [...new Set(ks.map((k) => (Y[k].freq === 'm' ? 'OECD via FRED (monthly)' : Y[k].src.split(',')[0])))].join('; '), freq: 'd', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: pc2, zero: false,
    series: ks.filter((k) => Y[k]).map((k, i) => ({ name: Y[k].name, color: extra.span ? COL[k] : PAL[i], points: pts(k) })), ...extra });
  const pl = (title, ks, extra = {}) => ({ title, src: ks.includes('XM') ? 'BIS; ECB' : 'BIS', freq: 'd', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: rate, zero: true,
    series: ks.filter((k) => P[k]).map((k, i) => ({ name: P[k].name, color: extra.span ? COL[k] : PAL[i], points: stepLine(P[k], W.generated) })), ...extra });
  const yBox = h('div', {}), pBox = h('div', {});
  const redraw = (x0) => {
    yBox.replaceChildren(chartGrid([
      yl('10-year yields: the largest markets and India, %', ['US', 'GB', 'DE', 'XM', 'JP', 'IN'], { span: true, tall: true }),
      yl('10-year yields: rest of Europe, %', ['FR', 'IT', 'ES', 'SE', 'CH']),
      yl('10-year yields: elsewhere, %', ['ZA', 'MX', 'AU', 'KR', 'CA'])], x0).node);
    pBox.replaceChildren(chartGrid([
      pl('Policy rates: the largest economies, %', ['US', 'XM', 'GB', 'JP', 'IN', 'CN'], { span: true, tall: true }),
      pl('Policy rates: Canada, Australia, New Zealand and South Korea, %', ['CA', 'AU', 'NZ', 'KR']),
      pl('Policy rates: Switzerland, Sweden and Norway, %', ['CH', 'SE', 'NO']),
      pl('Policy rates: Brazil, Mexico, South Africa and Indonesia, %', ['BR', 'MX', 'ZA', 'ID']),
      pl('Policy rate: Turkey, %', ['TR'])], x0).node);
  };
  const rc = rangeControl(params, ctx.setParam, redraw, '10Y');
  root.append(...section('Ten years of yields and policy rates', 'The range applies to every chart below.'), controls(rc.node), yBox);

  // ---- policy rates
  const cut = (n) => back(W.generated.slice(0, 10), n);
  const rows = Object.values(P).map((p) => {
    const s = p.steps, l = s[s.length - 1], prev = s.length > 1 ? s[s.length - 2][1] : null, v = s.map((x) => x[1]);
    return { p, now: l[1], chg: prev == null ? null : (l[1] - prev) * 100, on: s.length > 1 ? l[0] : null, y1: inForce(s, cut(12)), y10: inForce(s, cut(120)), hi: Math.max(...v), lo: Math.min(...v) };
  }).sort((a, b) => b.now - a.now);
  root.append(...section('Central bank policy rates', 'The rate each central bank sets, when it last moved, and the range since December 2015.'),
    panels(1, h('section', { class: 'panel' }, table([
      { label: 'Central bank', get: (r) => h('span', { title: r.p.rate }, r.p.bank) }, { label: 'Rate now', num: true, get: (r) => rate(r.now) },
      { label: 'Last change', num: true, get: (r) => (r.chg == null ? '–' : bp(r.chg)), tone: (r) => (r.chg > 0 ? 'neg' : r.chg < 0 ? 'pos' : '') },
      { label: 'In force from', num: true, get: (r) => (r.on ? day(r.on) : '–') },
      { label: 'A year ago', num: true, get: (r) => (r.y1 == null ? '–' : rate(r.y1)) }, { label: '10 years ago', num: true, get: (r) => (r.y10 == null ? '–' : rate(r.y10)) },
      { label: 'Low to high', num: true, get: (r) => `${rate(r.lo)} to ${rate(r.hi)}` }, { label: 'Data to', num: true, get: (r) => day(r.p.asof) },
    ], rows))));
  const soon = Object.values(P).filter((p) => p.next), used = Object.values(P).filter((p) => p.update);
  if (soon.length) root.append(note(...soon.flatMap((p) => [`Announced: ${p.next.note}; the rate becomes ${rate(p.next.rate)} on ${day(p.next.date)} (`, h('a', { href: p.next.url, rel: 'noopener', target: '_blank' }, 'source'), '). '])));
  root.append(pBox);
  redraw(rc.x0);
  if (used.length) root.append(note('Decisions newer than the BIS file, added by hand with their source: ', ...used.flatMap((p, i) => [i ? '; ' : '', h('a', { href: p.update.url, rel: 'noopener', target: '_blank' }, p.update.note), ` (${day(p.update.date)})`]), '.'));
  root.append(note(`What each rate is: ${Object.values(P).map((p) => `${p.name}, ${p.rate}`).join('; ')}. Policy rates come from the Bank for International Settlements, which runs days to weeks behind; the euro area comes from the ECB, and the US, UK, Canada, Australia, Brazil, Sweden, Norway and Switzerland from their own central banks. Each line runs to today at the last rate known, because a rate stays in force until the next decision. Japan's policy rate starts in September 2016, when the BIS series begins.`));
  root.append(note(`Yields are not measured in exactly the same way everywhere: some are par yields, some are the yield of one benchmark bond, and the euro area figure is a spot rate from the ECB's curve of all its members' bonds. Monthly figures (${monthly.join(', ')}) are averages and lag by a month or two. China is missing from the yields because no free official download of its 10-year yield was found. "1 day" is the change from the previous reading.`),
    h('p', {}, h('a', { href: '#rates?s=yields' }, 'US yields at every maturity are under Rates and credit →')));
}
