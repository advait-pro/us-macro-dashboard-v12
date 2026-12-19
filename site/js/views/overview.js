import { h, sparkline } from '../charts.js';
import { load, S, last, yoy, change, at, fmt, T } from '../data.js';
import { viewHead, section, readingCell, table, failed, loading, note } from '../ui.js';

const LIVE = [
  ['wti', 'WTI crude', (v) => fmt.usd(v)], ['brent', 'Brent crude', (v) => fmt.usd(v)], ['ng', 'Henry Hub gas', (v) => fmt.usd(v, 3)],
  ['ust10y', '10-year Treasury', (v) => fmt.pct(v, 3)], ['ust5y', '5-year Treasury', (v) => fmt.pct(v, 3)], ['ust30y', '30-year Treasury', (v) => fmt.pct(v, 3)],
  ['dxy', 'Dollar index', (v) => fmt.num(v, 2)], ['spx', 'S&P 500', (v) => fmt.num(v, 0)],
];

export function liveCells(live, keys = LIVE) {
  return keys.map(([k, label, f]) => {
    const q = live?.quotes?.[k];
    if (!q || q.price === null) return readingCell({ label, value: 'n/a', when: 'no quote' });
    const isYield = q.unit === '%';
    const d = q.prev !== null ? q.price - q.prev : null;
    const deltaText = d === null ? null : isYield ? `${d >= 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(1)} bp today` : `${d >= 0 ? '+' : '−'}${Math.abs(d / q.prev * 100).toFixed(2)}% today`;
    const cell = readingCell({ label, value: f(q.price), delta: d, deltaText, when: q.time ? `${q.time.slice(5, 10).replace('-', '/')} ${q.time.slice(11)} ET` : null });
    const sp = h('div', { class: 'spark' });
    cell.append(sp);
    requestAnimationFrame(() => sparkline(sp, q.path.map((p) => p[1])));
    return cell;
  });
}

export async function render(root, params, ctx) {
  root.append(viewHead('Overview', 'Market prices refresh every 15 minutes in US trading hours (Yahoo Finance, about 10 minutes delayed). Economic releases update each weekday evening.'));
  const liveBox = h('div', { class: 'panels readings' }, loading());
  root.append(liveBox);
  const drawLive = (live) => liveBox.replaceChildren(...liveCells(live));
  load('live.json', { fresh: true }).then(drawLive).catch((e) => liveBox.replaceChildren(failed('Live quotes', e)));
  const onLive = (e) => { if (ctx.isCurrent()) drawLive(e.detail); else window.removeEventListener('live', onLive); };
  window.addEventListener('live', onLive);

  const box = h('div', {}, loading());
  root.append(...section('Latest releases', 'The newest print of each indicator, the one before it, and the date it covers.', box));
  try {
    const [m, f] = await Promise.all([load('macro.json'), load('fiscal.json').catch(() => null)]);
    const rows = [];
    const add = (name, pts, f_, view, freq = 'm') => {
      if (pts.length < 2) return;
      const [t, v] = last(pts), [, p] = pts[pts.length - 2];
      rows.push({ name, v: f_(v), p: f_(p), d: v - p, t, freq, view });
    };
    add('CPI inflation, year over year', yoy(S(m, 'CPIAUCSL')), (v) => fmt.pct(v), 'economy');
    add('Core CPI, year over year', yoy(S(m, 'CPILFESL')), (v) => fmt.pct(v), 'economy');
    add('Core PCE, year over year', yoy(S(m, 'PCEPILFE')), (v) => fmt.pct(v), 'economy');
    add('Unemployment rate', S(m, 'UNRATE'), (v) => fmt.pct(v), 'economy');
    add('Payrolls, monthly change', change(S(m, 'PAYEMS')), (v) => `${fmt.signed(v, 0)}K`, 'economy');
    add('Real GDP growth, annualized', S(m, 'A191RL1Q225SBEA'), (v) => fmt.pct(v), 'economy', 'q');
    add('Fed funds target, upper', S(m, 'DFEDTARU'), (v) => fmt.pct(v, 2), 'rates', 'd');
    add('10-year Treasury (close)', S(m, 'DGS10'), (v) => fmt.pct(v, 2), 'rates', 'd');
    add('High-yield spread', S(m, 'BAMLH0A0HYM2', 100), (v) => `${fmt.num(v)} bp`, 'rates', 'd');
    add('30-year mortgage rate', S(m, 'MORTGAGE30US'), (v) => fmt.pct(v, 2), 'rates', 'd');
    add('Fed balance sheet', S(m, 'WALCL', 1e-6), (v) => fmt.tn(v), 'liquidity', 'd');
    add('Current account, quarter', S(m, 'IEABC', 1e-3), (v) => fmt.bn(v, 1), 'external', 'q');
    if (f?.debt?.length > 1) add('Federal debt outstanding', f.debt.map(([d, t]) => [T(d), t]), (v) => fmt.tn(v, 3), 'fiscal', 'd');
    const when = (r) => (r.freq === 'q' ? fmt.quarter(r.t) : r.freq === 'm' ? fmt.month(r.t) : fmt.date(r.t));
    box.replaceChildren(table([
      { label: 'Indicator', get: (r) => h('a', { href: `#${r.view}` }, r.name) },
      { label: 'Latest', num: true, get: (r) => r.v },
      { label: 'Previous', num: true, get: (r) => r.p },
      { label: 'Covers', num: true, get: when },
    ], rows), note('Previous is the release before the latest one: the prior month, quarter or trading day.'));
  } catch (e) {
    box.replaceChildren(failed('Economic data', e));
  }
}
