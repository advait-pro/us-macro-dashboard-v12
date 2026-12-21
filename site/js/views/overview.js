// Overview: the state of the US economy told as a story that moves on as you scroll, written from the latest data.
import { h, el, sparkline, timeChart, legend, categoryChart } from '../charts.js';
import { load, S, last, yoy, change, at, fmt, T, percentile } from '../data.js';
import { section, readingCell, table, failed, loading, note } from '../ui.js';
import { netLiquidity } from './liquidity.js';

const LIVE = [
  ['spx', 'S&P 500', (v) => fmt.num(v, 0)], ['ndx', 'Nasdaq-100', (v) => fmt.num(v, 0)], ['n225', 'Nikkei 225', (v) => fmt.num(v, 0)], ['kospi', 'KOSPI', (v) => fmt.num(v, 0)],
  ['ust10y', '10-year Treasury', (v) => fmt.pct(v, 3)], ['ust5y', '5-year Treasury', (v) => fmt.pct(v, 3)], ['dxy', 'Dollar index', (v) => fmt.num(v, 2)], ['gold', 'Gold', (v) => fmt.usd(v, 0)],
  ['wti', 'WTI crude', (v) => fmt.usd(v)], ['brent', 'Brent crude', (v) => fmt.usd(v)], ['ng', 'Henry Hub gas', (v) => fmt.usd(v, 2)], ['vix', 'VIX', (v) => fmt.num(v, 2)],
];
// where each quote's history is charted: a reading links to that sub-tab
const CHART_OF = {
  spx: '#markets?s=equities', ndx: '#markets?s=equities', n225: '#markets?s=equities', kospi: '#markets?s=equities', vix: '#markets?s=equities',
  gold: '#markets?s=commodities', dxy: '#markets?s=forex',
  ust13w: '#rates?s=yields', ust5y: '#rates?s=yields', ust10y: '#rates?s=yields', ust30y: '#rates?s=yields',
  wti: '#energy?s=prices', brent: '#energy?s=prices', ng: '#energy?s=prices', rbob: '#energy?s=prices',
};
const TZ = { 'America/New_York': 'ET', 'America/Chicago': 'CT', 'Asia/Tokyo': 'Tokyo', 'Asia/Seoul': 'Seoul' };

export function liveCells(live, keys = LIVE) {
  return keys.map(([k, label, f]) => {
    const q = live?.quotes?.[k];
    if (!q || q.price === null) return readingCell({ label, value: 'n/a', when: 'no quote' });
    const isYield = q.unit === '%';
    const d = q.prev !== null ? q.price - q.prev : null;
    const deltaText = d === null ? null : isYield ? `${d >= 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(1)} bp today` : `${d >= 0 ? '+' : '−'}${Math.abs(d / q.prev * 100).toFixed(2)}% today`;
    const con = /, (\w{3} \d{4}) contract$/.exec(q.name || '');
    const cell = readingCell({ label: con ? `${label} (${con[1].replace(/ \d\d(\d\d)$/, " '$1")})` : label, value: f(q.price), delta: d, deltaText, when: q.time ? `${q.time.slice(5, 10).replace('-', '/')} ${q.time.slice(11)} ${TZ[q.tz] || 'ET'}` : null });
    const sp = h('div', { class: 'spark' });
    cell.append(sp);
    // the reading opens the page that charts its history (not on the page that already does)
    const to = CHART_OF[k];
    if (to && !location.hash.startsWith(to.split('?')[0]) ) {
      const a = h('a', { class: 'reading-link', href: to, 'aria-label': `${label}: see the chart` });
      cell.classList.add('linked'); cell.append(a);
    }
    requestAnimationFrame(() => sparkline(sp, q.path.map((p) => p[1])));
    return cell;
  });
}

// ---- the hero: ten years of Treasury yield curves, one faint line a month, today's in orange ----
const TID = ['DGS3MO', 'DGS6MO', 'DGS1', 'DGS2', 'DGS3', 'DGS5', 'DGS7', 'DGS10', 'DGS20', 'DGS30'];
const TLAB = ['3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '20Y', '30Y'];
function curveFan(container, m) {
  const series = TID.map((id) => S(m, id));
  if (!series[7].length) return;
  const end = series[7][series[7].length - 1][0];
  const curves = [];
  for (let k = 120; k >= 0; k--) {
    const d = new Date(end); d.setUTCMonth(d.getUTCMonth() - k);
    const t = k === 0 ? end : d.getTime();
    const vals = series.map((s) => at(s, t)?.[1] ?? null);
    if (vals.every((v) => v != null)) curves.push({ k, vals });
  }
  const draw = () => {
    container.querySelectorAll('svg').forEach((s) => s.remove());
    const W = container.clientWidth || 900, H = container.clientHeight || 360;
    const all = curves.flatMap((c) => c.vals);
    const lo = Math.min(0, ...all), hi = Math.max(...all) + 0.4;
    const X = (i) => 20 + (i / (TID.length - 1)) * (W - 40);
    const Y = (v) => H - 28 - ((v - lo) / (hi - lo)) * (H - 48);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'fan', 'aria-hidden': 'true' });
    const path = (vals) => vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    curves.forEach((c, n) => {
      const last_ = c.k === 0;
      el('path', { d: path(c.vals), class: last_ ? 'now' : 'old', style: last_ ? '' : `opacity:${(0.08 + 0.5 * (n / curves.length)).toFixed(2)};animation-delay:${(n * 12)}ms` }, svg);
    });
    TLAB.forEach((l, i) => { el('text', { x: X(i), y: H - 8, 'text-anchor': 'middle', class: 'fan-lab' }, svg).textContent = l; });
    container.prepend(svg);
  };
  draw();
  let w = container.clientWidth;
  new ResizeObserver(() => { if (container.clientWidth !== w) { w = container.clientWidth; draw(); } }).observe(container);
}

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// What kind of move the curve made, from the change in the 2-year and the 10-year, in basis points.
export function curveMove(d2, d10) {
  const level = (d2 + d10) / 2, slope = d10 - d2;
  const dir = level >= 0 ? 'bear' : 'bull';
  if (Math.abs(slope) < 4) return { name: `parallel shift ${level >= 0 ? 'up' : 'down'}`, article: 'a', why: '' };
  if (Math.abs(slope) < 12 && Math.abs(level) >= 5) return { name: `mild ${level >= 0 ? 'bear' : 'bull'} ${slope > 0 ? 'steepening' : 'flattening'}`, article: 'a', why: '' };
  if (Math.abs(level) < 5) return { name: `twist ${slope > 0 ? 'steeper' : 'flatter'}`, article: 'a', why: 'short and long yields moved in opposite directions' };
  const shape = slope > 0 ? 'steepening' : 'flattening';
  const why = {
    'bear flattening': 'yields rose and short rates rose most, the classic sign of a Fed that is tightening',
    'bear steepening': 'yields rose and long rates rose most, which points to inflation worries, heavy borrowing or a higher term premium',
    'bull steepening': 'yields fell and short rates fell most, the market pricing rate cuts',
    'bull flattening': 'yields fell and long rates fell most, often a bet on slower growth or a flight to safety',
  }[`${dir} ${shape}`];
  return { name: `${dir} ${shape}`, article: 'a', why };
}

// The outlook sentence: what the banks' median calls imply against today.
function outlookSentence(o, m) {
  const med = (k) => {
    const v = o.houses.map((x) => x.f[k]).filter((x) => x && (x.v != null || x.lo != null)).map((x) => x.v ?? (x.lo + x.hi) / 2).sort((a, b) => a - b);
    return v.length ? (v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null;
  };
  const ffr = med('ffr'), infl = med('infl'), gdp = med('gdp');
  const tu = last(S(m, 'DFEDTARU'))?.[1], tl = last(S(m, 'DFEDTARL'))?.[1];
  const mid = tu != null && tl != null ? (tu + tl) / 2 : null;
  const cp = yoy(S(m, 'PCEPILFE')); const cpl = last(cp)?.[1];
  const parts = [];
  if (ffr != null && mid != null) {
    const n = Math.round((ffr - mid) / 0.25);
    const W = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
    const k = Math.abs(n), w = W[k] || String(k);
    parts.push(n > 0 ? `${w} more quarter-point Fed ${k === 1 ? 'hike' : 'hikes'}` : n < 0 ? `${w} quarter-point Fed ${k === 1 ? 'cut' : 'cuts'}` : 'the Fed on hold');
  }
  if (infl != null && cpl != null) parts.push(`inflation ${infl < cpl - 0.2 ? 'easing' : infl > cpl + 0.2 ? 'rising' : 'staying near'} ${infl < cpl - 0.2 || infl > cpl + 0.2 ? 'to' : ''} about ${infl.toFixed(1)}%`.replace('  ', ' '));
  if (gdp != null) parts.push(`growth of about ${gdp.toFixed(1)}%`);
  return parts.length ? `The median bank expects ${parts.slice(0, -1).join(', ')}${parts.length > 1 ? ' and ' : ''}${parts[parts.length - 1]} by the end of 2027.` : '';
}

const arrow = (d, eps = 0) => (d > eps ? 'up' : d < -eps ? 'down' : 'flat');
const word = { up: 'higher', down: 'lower', flat: 'about the same' };

// ---- the chapters: text written from the data, plus the chart that goes with it ----
function chapters(m, f, live, sep, outlook) {
  const L = (id) => last(S(m, id));
  const out = [];
  const x5 = Date.UTC(new Date().getUTCFullYear() - 5, 0, 1);

  // growth
  const g = S(m, 'GDPC1');
  const g4 = g.length > 4 ? (g[g.length - 1][1] / g[g.length - 5][1] - 1) * 100 : null;
  const gq = L('A191RL1Q225SBEA'), now = L('GDPNOW');
  out.push({ kicker: 'Growth', title: g4 == null ? 'Growth' : g4 > 2.5 ? 'The economy is running hot' : g4 > 1.5 ? 'The economy keeps growing at a steady clip' : g4 > 0 ? 'Growth has slowed to a crawl' : 'The economy is shrinking',
    body: [`Real GDP grew ${fmt.pct(g4)} over the last four quarters, and at a ${fmt.pct(gq?.[1])} annual rate in the latest quarter.`,
      now ? `For the quarter under way (${fmt.quarter(now[0])}), the Atlanta Fed's GDPNow model, a running estimate rebuilt after each data release, puts growth at a ${fmt.pct(now[1])} annual rate${now[1] < 1 ? ', a sharp slowdown' : now[1] < gq?.[1] - 1 ? ', slower than last quarter' : ''}. The official first estimate comes about a month after the quarter ends.` : ''],
    link: ['#economy?s=growth', 'Growth'],
    chart: { series: [{ name: 'Real GDP, % annualized', color: 'var(--series-1)', type: 'bar', points: S(m, 'A191RL1Q225SBEA') }, { name: 'GDPNow', color: 'var(--color-accent)', points: S(m, 'GDPNOW'), dots: true }], freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, x0: x5 } });

  // jobs
  const u = S(m, 'UNRATE'), u12 = u.length > 12 ? u[u.length - 13][1] : null, ul = last(u);
  const pay = change(S(m, 'PAYEMS')); const p3 = pay.slice(-3).reduce((a, [, v]) => a + v, 0) / 3;
  out.push({ kicker: 'Jobs', title: ul && u12 != null ? (ul[1] - u12 > 0.3 ? 'The job market is cooling' : ul[1] - u12 < -0.3 ? 'The job market is tightening' : 'The job market is holding up') : 'Jobs',
    body: [`Unemployment is ${fmt.pct(ul?.[1])}, ${word[arrow(ul?.[1] - u12, 0.05)]} than a year ago (${fmt.pct(u12)}).`,
      `Employers added ${fmt.num(p3)}K jobs a month on average over the last three months.`],
    link: ['#economy?s=labour', 'Labour'],
    chart: { series: [{ name: 'Unemployment rate', color: 'var(--series-1)', points: u }, { name: 'Underemployment (U-6)', color: 'var(--series-3)', points: S(m, 'U6RATE') }], freq: 'm', yFmt: (v) => `${v.toFixed(0)}%`, x0: x5 } });

  // inflation
  const cp = yoy(S(m, 'PCEPILFE')), cpl = last(cp), cpy = cp.length > 12 ? cp[cp.length - 13][1] : null;
  out.push({ kicker: 'Inflation', title: cpl ? (cpl[1] > 3 ? 'Inflation is stuck well above target' : cpl[1] > 2.4 ? 'Inflation is still above target' : 'Inflation is close to the Fed\'s goal') : 'Inflation',
    body: [`Core PCE prices, the Fed's preferred gauge, rose ${fmt.pct(cpl?.[1])} over the past year, against a 2% target. A year ago the rate was ${fmt.pct(cpy)}.`,
      `Markets price inflation over five to ten years at ${fmt.pct(L('T5YIFR')?.[1], 2)}.`],
    link: ['#economy?s=inflation', 'Inflation'],
    chart: { series: [{ name: 'Core PCE', color: 'var(--color-accent)', points: cp }, { name: 'CPI', color: 'var(--series-1)', points: yoy(S(m, 'CPIAUCSL')) }, { name: '2% target', color: 'var(--series-ref)', dash: true, points: cp.map(([t]) => [t, 2]) }], freq: 'm', yFmt: (v) => `${v.toFixed(0)}%`, x0: x5 } });

  // the Fed
  const tu = S(m, 'DFEDTARU'), tl = L('DFEDTARL'), tul = last(tu);
  const tu1 = tul ? at(tu, tul[0] - 365 * 864e5) : null;
  const latestSep = sep?.meetings?.[sep.meetings.length - 1];
  const ny = String(new Date().getUTCFullYear() + 1);
  const ffrMed = latestSep?.table?.ffr ? latestSep.table.ffr.median[latestSep.table.ffr.years.indexOf(ny)] : null;
  out.push({ kicker: 'The Fed', title: tul && tu1 ? (tul[1] > tu1[1] ? 'The Fed is raising rates again' : tul[1] < tu1[1] ? 'The Fed has been cutting' : 'The Fed is on hold') : 'The Fed',
    body: [`The policy rate is ${fmt.num(tl?.[1], 2)}% to ${fmt.num(tul?.[1], 2)}%${tu1 ? `, against ${fmt.num(tu1[1] - 0.25, 2)}% to ${fmt.num(tu1[1], 2)}% a year ago` : ''}.`,
      ffrMed != null ? `At their latest meeting, the median policymaker saw the rate at ${ffrMed.toFixed(2)}% by the end of ${ny}.` : ''],
    link: ['#economy?s=fed', 'Fed projections'],
    chart: { series: [{ name: 'Fed funds, upper bound', color: 'var(--color-accent)', points: tu }, { name: '2-year Treasury', color: 'var(--series-1)', points: S(m, 'DGS2') }], freq: 'd', yFmt: (v) => `${v.toFixed(0)}%`, x0: x5 } });

  // bonds: how the curve moved over three, six and twelve months
  const y10 = live?.quotes?.ust10y?.price ?? L('DGS10')?.[1];
  const ser = TID.map((id) => S(m, id));
  const tEnd = last(ser[7])?.[0];
  const curveAt = (t) => Object.fromEntries(TLAB.map((l, i) => [l, at(ser[i], t)?.[1] ?? null]));
  const monthsAgo = (months) => { const d = new Date(tEnd); d.setUTCMonth(d.getUTCMonth() - months); return d.getTime(); };
  const moves = tEnd ? [[3, '3 months'], [6, '6 months'], [12, 'a year']].map(([k, lab]) => {
    const a = curveAt(monthsAgo(k)), b = curveAt(tEnd);
    const d2 = (b['2Y'] - a['2Y']) * 100, d10 = (b['10Y'] - a['10Y']) * 100;
    return { k, lab, d2, d10, kind: curveMove(d2, d10), curve: a };
  }) : [];
  const nowC = tEnd ? curveAt(tEnd) : null;
  const sp = nowC ? (nowC['10Y'] - nowC['2Y']) * 100 : null;
  const tp = last(S(m, 'THREEFYTP10'));
  const tpHist = S(m, 'THREEFYTP10');
  const tp10 = tp ? tpHist.filter(([t]) => t >= tp[0] - 10 * 365 * 864e5).map((q) => q[1]) : [];
  const tpPct = tp && tp10.length ? percentile(tp10, tp[1]) : null;
  const y1 = moves.find((x) => x.k === 12);
  out.push({ kicker: 'Bonds', title: y1 ? cap(`${y1.kind.name} over the past year`) : 'Bonds',
    body: [`The 10-year Treasury yields ${fmt.pct(y10, 2)} and a 30-year mortgage costs ${fmt.pct(L('MORTGAGE30US')?.[1], 2)}. The 10-year is ${Math.abs(sp).toFixed(0)} basis points ${sp >= 0 ? 'above' : 'below'} the 2-year.`,
      ...moves.map((x) => `Over ${x.lab}: the 2-year ${x.d2 >= 0 ? 'rose' : 'fell'} ${Math.abs(x.d2).toFixed(0)} bp and the 10-year ${x.d10 >= 0 ? 'rose' : 'fell'} ${Math.abs(x.d10).toFixed(0)} bp, ${x.kind.article} ${x.kind.name}${x.kind.why ? `: ${x.kind.why}` : ''}.`),
      tp ? `Investors also demand ${fmt.pct(tp[1], 2)} a year extra to lock money up for ten years rather than roll short bills (the term premium). That is higher than on ${tpPct}% of days in the past ten years${tpPct > 90 ? ', a sign bond buyers want more pay for risk' : ''}.` : ''],
    link: ['#rates?s=yields', 'Rates'],
    curve: nowC ? { cats: TLAB, series: [
      ...moves.slice().reverse().map((x, i) => ({ name: `${x.lab} ago`, color: ['var(--series-ref)', 'var(--series-3)', 'var(--series-1)'][i], values: x.curve, thin: true })),
      { name: fmt.date(tEnd), color: 'var(--color-accent)', values: nowC, dots: true }] } : null });

  // energy
  const wti = live?.quotes?.wti?.price ?? L('DCOILWTICO')?.[1];
  const c = live?.curves?.wti?.points;
  const back = c && c.length > 12 ? c[0][1] - c[12][1] : null;
  out.push({ kicker: 'Energy', title: back == null ? 'Oil' : back > 2 ? 'Oil markets are tight' : back < -2 ? 'Oil is plentiful' : 'Oil is balanced',
    body: [`WTI crude trades at ${fmt.usd(wti)} a barrel and Brent at ${fmt.usd(live?.quotes?.brent?.price ?? L('DCOILBRENTEU')?.[1])}.`,
      back != null ? `Oil for delivery now costs ${fmt.usd(Math.abs(back))} ${back >= 0 ? 'more' : 'less'} than oil a year out, ${back >= 0 ? 'a sign buyers want barrels today' : 'a sign of ample supply'}.` : '',
      `Regular gasoline averages ${fmt.usd(L('GASREGW')?.[1])} a gallon.`],
    link: ['#energy?s=curves', 'Energy'],
    chart: { series: [{ name: 'Brent', color: 'var(--series-3)', points: S(m, 'DCOILBRENTEU') }, { name: 'WTI', color: 'var(--color-accent)', points: S(m, 'DCOILWTICO') }], freq: 'd', yFmt: (v) => `$${v.toFixed(0)}`, x0: x5 } });

  // liquidity
  const nl = netLiquidity(m, f).nl;
  const nlast = last(nl);
  const four = nl.filter(([t]) => t >= (nlast?.[0] ?? 0) - 4 * 365 * 864e5).map((p) => p[1]);
  const pr = nlast ? percentile(four, nlast[1]) : null;
  out.push({ kicker: 'Money', title: pr == null ? 'Liquidity' : pr < 25 ? 'Money is scarce' : pr > 75 ? 'Money is plentiful' : 'Liquidity is middling',
    body: [`Net liquidity, the Fed's balance sheet less cash parked by the Treasury and money funds, is ${fmt.tn(nlast?.[1])}.`,
      pr != null ? `That is higher than on ${pr.toFixed(0)}% of days in the last four years.` : ''],
    link: ['#liquidity', 'Liquidity'],
    chart: { series: [{ name: 'Net liquidity, $T', color: 'var(--series-1)', points: nl }], freq: 'd', yFmt: (v) => `$${v.toFixed(1)}T`, x0: Date.UTC(new Date().getUTCFullYear() - 4, new Date().getUTCMonth(), 1) } });

  // signals that rarely make the headlines
  {
    const sahm = last(S(m, 'SAHMREALTIME'));
    const temp = S(m, 'TEMPHELPS'), tl_ = last(temp), t12 = temp.length > 12 ? temp[temp.length - 13] : null;
    const tChg = tl_ && t12 ? (tl_[1] / t12[1] - 1) * 100 : null;
    const q = S(m, 'JTSQUR'), ql = last(q);
    const q19 = q.filter(([t]) => new Date(t).getUTCFullYear() === 2019).map((x) => x[1]);
    const q19a = q19.length ? q19.reduce((a, b) => a + b, 0) / q19.length : null;
    const cc = S(m, 'CCSA'), ccl = last(cc), cc1 = ccl ? at(cc, ccl[0] - 365 * 864e5) : null;
    const sl = last(S(m, 'DRTSCILM'));
    const warn = [sahm && sahm[1] >= 0.5, tChg != null && tChg < -3, ql && q19a && ql[1] < q19a - 0.2, ccl && cc1 && ccl[1] > cc1[1] * 1.1, sl && sl[1] > 20].filter(Boolean).length;
    out.push({ kicker: 'Under the radar', title: warn >= 3 ? 'The quiet signals are flashing' : warn >= 1 ? 'A few quiet signals bear watching' : 'The quiet signals look calm',
      body: [
        sahm ? `The Sahm rule, which has caught every recession since 1970, reads ${fmt.signed(sahm[1], 2)} points against a trigger of 0.50: the gap between the latest three-month average jobless rate and the lowest three-month average of the past year.` : '',
        tChg != null ? `Temporary-help jobs, often the first cut when demand slows, are ${tChg >= 0 ? 'up' : 'down'} ${Math.abs(tChg).toFixed(1)}% on a year ago.` : '',
        ql && q19a ? `${fmt.pct(ql[1])} of workers quit each month, ${ql[1] < q19a ? 'below' : 'above'} the ${fmt.pct(q19a)} of 2019: people quit less when they doubt they can find another job.` : '',
        ccl && cc1 ? `${(ccl[1] / 1e6).toFixed(2)} million people are claiming unemployment benefit beyond their first week, ${ccl[1] >= cc1[1] ? 'up' : 'down'} ${Math.abs((ccl[1] / cc1[1] - 1) * 100).toFixed(0)}% on a year ago.` : '',
        sl ? `In the Fed's survey of loan officers, a net ${sl[1].toFixed(0)}% of banks ${sl[1] >= 0 ? 'tightened' : 'eased'} lending standards for businesses last quarter.` : ''],
      link: ['#economy?s=labour', 'Labour'],
      chart: { series: [{ name: 'Sahm rule indicator', color: 'var(--series-1)', points: S(m, 'SAHMREALTIME') }, { name: 'Recession trigger (0.50)', color: 'var(--color-accent)', dash: true, points: S(m, 'SAHMREALTIME').map(([t]) => [t, 0.5]) }], freq: 'm', yFmt: (v) => v.toFixed(1), x0: Date.UTC(new Date().getUTCFullYear() - 10, 0, 1) } });
  }

  // the government
  if (f?.monthly?.length) {
    const mon = f.monthly;
    const fy = mon[mon.length - 1][1];
    const fytd = mon.filter((r) => r[1] === fy), prior = mon.filter((r) => r[1] === fy - 1).slice(0, fytd.length);
    const s1 = fytd.reduce((a, r) => a + r[4], 0), s0 = prior.reduce((a, r) => a + r[4], 0);
    const debt = f.debt?.length ? f.debt[f.debt.length - 1][1] : null;
    out.push({ kicker: 'Washington', title: s1 > s0 ? 'The deficit is widening' : 'The deficit is narrowing',
      body: [`The federal government has borrowed ${fmt.bn(s1)} so far in fiscal ${fy}, against ${fmt.bn(s0)} in the same months a year earlier.`,
        debt ? `Total debt stands at ${fmt.tn(debt, 2)}.` : ''],
      link: ['#fiscal?s=budget', 'Fiscal'],
      chart: { series: [{ name: 'Federal debt to GDP', color: 'var(--color-accent)', points: S(m, 'GFDEGDQ188S') }], freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, x0: Date.UTC(new Date().getUTCFullYear() - 10, 0, 1) } });
  }

  // what comes next
  if (outlook) {
    const spx = outlook.houses.map((x) => x.f.spx).filter((s) => s && (s.v != null || s.lo != null)).map((s) => s.v ?? (s.lo + s.hi) / 2).sort((a, b) => a - b);
    const med = spx.length ? spx[spx.length >> 1] : null;
    const now_ = live?.quotes?.spx?.price;
    out.push({ kicker: 'Next year', title: 'What Wall Street expects for 2027',
      body: [med && now_ ? `The middle of the big banks' S&P 500 targets is ${fmt.num(med)}, ${((med / now_ - 1) * 100).toFixed(0)}% above today's ${fmt.num(now_)}. The range runs from ${fmt.num(spx[0])} to ${fmt.num(spx[spx.length - 1])}.` : '',
        outlookSentence(outlook, m)],
      link: ['#outlook', '2027 outlook'],
      chart: null, spx, now: now_ });
  }
  return out;
}

export async function render(root, params, ctx) {
  const [m, f, sep, outlook] = await Promise.all([load('macro.json'), load('fiscal.json').catch(() => null), load('sep.json').catch(() => null), load('outlook.json').catch(() => null)]);
  let live = null;
  try { live = await load('live.json', { fresh: true }); } catch (e) { /* quotes optional */ }

  // hero
  const day = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const fan = h('div', { class: 'hero-art' });
  const hero = h('header', { class: 'hero view-head' },
    fan,
    h('div', { class: 'hero-text' },
      h('p', { class: 'hero-kicker' }, day),
      h('h1', {}, 'The US economy, ', h('em', {}, 'right now')),
      h('p', { class: 'hero-sub' }, 'Scroll for the story, written fresh from the latest data. Behind this text: every month of Treasury yield curves for ten years, with today\'s in orange.'),
      h('a', { class: 'hero-cue', href: '#story', onclick: (e) => { e.preventDefault(); document.getElementById('story').scrollIntoView({ behavior: 'smooth' }); } }, 'Start the story')));
  root.append(hero);
  curveFan(fan, m);

  const liveBox = h('div', { class: 'panels readings ticker' }, loading());
  root.append(liveBox);
  const drawLive = (l) => liveBox.replaceChildren(...liveCells(l));
  if (live) drawLive(live); else liveBox.replaceChildren(failed('Live quotes', new Error('not available')));
  const onLive = (e) => { if (ctx.isCurrent()) drawLive(e.detail); else window.removeEventListener('live', onLive); };
  window.addEventListener('live', onLive);

  // story: steps on the left, a sticky chart on the right
  const chs = chapters(m, f, live, sep, outlook);
  const graphic = h('div', { class: 'chart story-chart' });
  const gTitle = h('p', { class: 'story-chart-title' });
  const gLegend = h('div');
  const stage = h('div', { class: 'story-graphic' }, h('div', { class: 'story-card' }, gTitle, gLegend, graphic));
  // one function draws a chapter's chart into any card: the sticky one on wide screens, an inline one on phones
  const drawInto = (c, title, leg, box) => {
    title.textContent = c.curve ? 'The Treasury curve now, and 3, 6 and 12 months ago' : c.kicker;
    if (c.curve) {
      leg.replaceChildren(legend(c.curve.series.map((s) => ({ name: s.name, color: s.color, dash: s.dash }))));
      categoryChart(box, { cats: c.curve.cats, series: c.curve.series, yFmt: (v) => `${v.toFixed(1)}%`, label: c.title });
    } else if (c.chart) {
      leg.replaceChildren(legend(c.chart.series.map((s) => ({ name: s.name, color: s.color, dash: s.dash, box: s.type === 'bar' }))));
      timeChart(box, { ...c.chart, x1: Date.now(), label: c.title });
    } else if (c.spx?.length) {
      leg.replaceChildren(legend([{ name: 'Bank targets for end-2027', color: 'var(--series-1)' }, { name: 'S&P 500 today', color: 'var(--color-accent)' }]));
      const lo = Math.min(c.now || c.spx[0], c.spx[0]) * 0.97, hi = c.spx[c.spx.length - 1] * 1.02;
      const pos = (v) => `left:${((v - lo) / (hi - lo)) * 100}%`;
      box.replaceChildren(h('div', { class: 'target-strip' }, ...c.spx.map((v) => h('span', { class: 'tgt', style: pos(v), title: fmt.num(v) })),
        c.now ? h('span', { class: 'tgt now', style: pos(c.now) }, h('b', {}, fmt.num(c.now))) : null));
    }
  };
  const inline = [];
  const steps = chs.map((c, i) => {
    const t = h('p', { class: 'story-chart-title' }), l = h('div'), g = h('div', { class: 'chart story-chart' });
    inline.push({ t, l, g, drawn: false });
    return h('section', { class: 'step', 'data-i': i },
      h('p', { class: 'step-kicker' }, `${String(i + 1).padStart(2, '0')}  ${c.kicker}`),
      h('h2', {}, c.title),
      ...c.body.filter(Boolean).map((p) => h('p', {}, p)),
      h('div', { class: 'story-card step-card' }, t, l, g),
      h('a', { class: 'step-link', href: c.link[0] }, `Explore: ${c.link[1]}`));
  });
  root.append(h('div', { class: 'story', id: 'story' }, h('div', { class: 'story-steps' }, steps), stage));

  let active = -1;
  const show = (i) => {
    if (i === active) return;
    active = i;
    steps.forEach((s, k) => s.classList.toggle('active', k === i));
    stage.classList.remove('in'); void stage.offsetWidth; stage.classList.add('in');
    drawInto(chs[i], gTitle, gLegend, graphic);
  };
  const io = new IntersectionObserver((ents) => {
    const vis = ents.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (vis) show(+vis.target.dataset.i);
  }, { rootMargin: '-35% 0px -45% 0px', threshold: [0, 0.25, 0.5, 1] });
  steps.forEach((s) => io.observe(s));
  show(0);
  // phones: draw each inline chart the first time it comes near the screen (hidden cards never intersect)
  const io2 = new IntersectionObserver((ents) => ents.forEach((e) => {
    if (!e.isIntersecting) return;
    const i = +e.target.closest('.step').dataset.i, it = inline[i];
    if (it.drawn) return;
    it.drawn = true;
    drawInto(chs[i], it.t, it.l, it.g);
  }), { rootMargin: '200px 0px' });
  inline.forEach((it) => io2.observe(it.g));

  // all the latest numbers
  const box = h('div', {});
  root.append(...section('All the latest numbers', 'The newest print of each indicator, the one before it, and the date it covers.', box));
  try {
    const rows = [];
    const add = (name, pts, f_, view, freq = 'm') => {
      if (pts.length < 2) return;
      const [t, v] = last(pts), [, p] = pts[pts.length - 2];
      rows.push({ name, v: f_(v), p: f_(p), d: v - p, t, freq, view });
    };
    add('CPI inflation, year over year', yoy(S(m, 'CPIAUCSL')), (v) => fmt.pct(v), 'economy?s=inflation');
    add('Core PCE, year over year', yoy(S(m, 'PCEPILFE')), (v) => fmt.pct(v), 'economy?s=inflation');
    add('Unemployment rate', S(m, 'UNRATE'), (v) => fmt.pct(v), 'economy?s=labour');
    add('Payrolls, monthly change', change(S(m, 'PAYEMS')), (v) => `${fmt.signed(v, 0)}K`, 'economy?s=labour');
    add('Real GDP growth, annualized', S(m, 'A191RL1Q225SBEA'), (v) => fmt.pct(v), 'economy?s=growth', 'q');
    add('Retail sales, year over year', yoy(S(m, 'RSAFS')), (v) => fmt.pct(v), 'economy?s=consumer');
    add('Housing starts', S(m, 'HOUST'), (v) => `${fmt.num(v)}K`, 'economy?s=housing');
    add('Fed funds target, upper', S(m, 'DFEDTARU'), (v) => fmt.pct(v, 2), 'rates?s=history', 'd');
    add('10-year Treasury (close)', S(m, 'DGS10'), (v) => fmt.pct(v, 2), 'rates?s=yields', 'd');
    add('High-yield spread', S(m, 'BAMLH0A0HYM2', 100), (v) => `${fmt.num(v)} bp`, 'rates?s=history', 'd');
    add('30-year mortgage rate', S(m, 'MORTGAGE30US'), (v) => fmt.pct(v, 2), 'economy?s=housing', 'd');
    add('Fed balance sheet', S(m, 'WALCL', 1e-6), (v) => fmt.tn(v), 'liquidity', 'd');
    add('Current account, quarter', S(m, 'IEABC', 1e-3), (v) => fmt.bn(v, 1), 'external', 'q');
    if (f?.debt?.length > 1) add('Federal debt outstanding', f.debt.map(([d, t]) => [T(d), t]), (v) => fmt.tn(v, 3), 'fiscal?s=debt', 'd');
    const when = (r) => (r.freq === 'q' ? fmt.quarter(r.t) : r.freq === 'm' ? fmt.month(r.t) : fmt.date(r.t));
    box.replaceChildren(table([
      { label: 'Indicator', get: (r) => h('a', { href: `#${r.view}` }, r.name) },
      { label: 'Latest', num: true, get: (r) => r.v },
      { label: 'Previous', num: true, get: (r) => r.p },
      { label: 'Covers', num: true, get: when },
    ], rows), note('Market prices refresh every 15 minutes in US trading hours (Yahoo Finance, about 10 minutes delayed). Economic releases update each weekday evening.'));
  } catch (e) {
    box.replaceChildren(failed('Economic data', e));
  }
}
