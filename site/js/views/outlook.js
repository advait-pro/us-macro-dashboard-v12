// 2027 outlook: the big banks' published forecasts side by side, against where things stand today.
import { h } from '../charts.js';
import { load, S, yoy, last, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, note, readingCell } from '../ui.js';
import { dotRows } from '../bars.js';
import { tenYear } from '../livecurve.js';
import { PAGES, worldOutlook } from './outlookworld.js';
import { scorecard } from './scorecard.js';

export const SUBS = [['glance', 'United States'], ...PAGES, ['scorecard', 'Scorecard']];

const ORDER = ['spx', 'ust10', 'ffr', 'gdp', 'infl', 'unemp', 'gold', 'brent', 'wti'];
const mid = (f) => (f == null ? null : f.v ?? (f.lo != null && f.hi != null ? (f.lo + f.hi) / 2 : null));
const median = (xs) => { const a = xs.filter((x) => x != null).sort((p, q) => p - q); if (!a.length) return null; const k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };

function fmtFor(meta) {
  const d = meta.dec;
  // round half up (2.55 shows as 2.6, not 2.5 from the float's binary form)
  if (meta.unit === '%') return (v) => `${(Math.round((v + 1e-9) * 10 ** d) / 10 ** d).toFixed(d)}%`;
  if (meta.unit === '$/oz' || meta.unit === '$/bbl') return (v) => `$${fmt.num(Math.round(v))}`;
  return (v) => fmt.num(Math.round(v));
}

// where each measure stands today, from the live quotes and the latest data
function nowValues(live, m) {
  const q = (k) => live?.quotes?.[k]?.price ?? null;
  const lp = (id) => last(S(m, id))?.[1] ?? null;
  const g = S(m, 'GDPC1');
  const u = last(S(m, 'DFEDTARU'))?.[1], l = last(S(m, 'DFEDTARL'))?.[1];
  return {
    spx: q('spx'), ust10: tenYear(m, live), ffr: u != null && l != null ? (u + l) / 2 : null,
    gdp: g.length > 4 ? (g[g.length - 1][1] / g[g.length - 5][1] - 1) * 100 : null,
    infl: last(yoy(S(m, 'PCEPILFE')))?.[1] ?? null, unemp: lp('UNRATE'),
    gold: null, brent: q('brent') ?? lp('DCOILBRENTEU'), wti: q('wti') ?? lp('DCOILWTICO'),
  };
}
const NOW_LABEL = { spx: 'S&P 500, latest', ust10: '10-year yield, latest', ffr: 'Fed funds, target midpoint', gdp: 'Real GDP, last four quarters', infl: 'Core PCE inflation, latest', unemp: 'Unemployment, latest', brent: 'Brent, front month', wti: 'WTI, front month' };

export async function render(root, params, { sub, setParam }) {
  if (sub === 'scorecard') {
    root.append(viewHead('2027 outlook', 'How ten years of year-ahead calls turned out: pick a bank or broker and count what it got right and wrong.'));
    await scorecard(root, params, setParam);
    return;
  }
  if (PAGES.some(([k]) => k === sub)) {
    root.append(viewHead('2027 outlook', sub === 'commodities' ? 'Where banks and brokers see oil, gold, silver, copper and Bitcoin in 2027, against today\'s prices.'
      : `What global and local banks forecast for ${{ eu: 'the euro area', uk: 'the UK' }[sub] ?? PAGES.find(([k]) => k === sub)[1]} in 2027: growth, inflation, interest rates, bond yields, stocks and the currency.`));
    await worldOutlook(root, params, setParam, sub);
    return;
  }
  let o, live, m;
  try { [o, m] = await Promise.all([load('outlook.json'), load('macro.json')]); } catch (e) { root.append(viewHead('2027 outlook'), failed('Outlooks', e)); return; }
  try { live = await load('live.json', { fresh: true }); } catch (e) { live = null; }
  root.append(viewHead('2027 outlook', 'What the big banks expect for the US economy, rates and markets by the end of 2027, set against the Fed, the CBO and where things stand today.'));
  const now = nowValues(live, m);
  const metrics = ORDER.filter((k) => o.metrics[k]);
  const houses = o.houses, anchors = o.anchors;

  if (sub === 'glance') {
    // headline cells: the median bank call against today
    const cells = ['spx', 'ust10', 'ffr', 'gdp', 'infl', 'gold'].map((k) => {
      const meta = o.metrics[k], f = fmtFor(meta);
      const vals = houses.map((x) => mid(x.f[k]));
      const md = median(vals), n = vals.filter((v) => v != null).length;
      const nv = now[k];
      const chg = md != null && nv != null ? (meta.unit === '%' ? `${md - nv >= 0 ? '+' : ''}${(md - nv).toFixed(2)} pts from ${f(nv)} today` : `${md >= nv ? '+' : ''}${(((md / nv) - 1) * 100).toFixed(1)}% from ${f(nv)} today`) : null;
      return readingCell({ label: `${meta.label.replace(', end-2027', '').replace(', 2027', '')}: median call`, value: md == null ? 'n/a' : f(md), deltaText: chg, when: `${n} bank${n === 1 ? '' : 's'} with a number` });
    });
    root.append(panels(3, ...cells));
    const grid = metrics.map((k) => {
      const meta = o.metrics[k], f = fmtFor(meta);
      const rows = [
        ...houses.filter((x) => x.f[k] && mid(x.f[k]) != null).map((x) => ({ label: x.name, ...x.f[k], v: x.f[k].v ?? null })),
        ...anchors.filter((x) => x.f[k] && mid(x.f[k]) != null).map((x) => ({ label: x.name, ...x.f[k], anchor: true })),
      ];
      const p = panel(meta.label, k === 'spx' ? 'Dots are targets, bars are ranges, small circles are bear and bull cases' : 'Dots are point forecasts, bars are published ranges');
      dotRows(p.body, { rows, fmt: f, now: now[k], label: meta.label });
      return p.node;
    });
    root.append(...section('Every call, measure by measure', 'Grey italic rows are the Fed\'s own median projection, the CBO and the Street median. The orange line is today\'s value where there is one.', (() => { const g = panels(2, ...grid); g.classList.add('fill-last'); return g; })()),
      note(o.note));
    root.append(...section('Sources', 'Compiled by hand from each bank\'s public outlook pages and from press coverage of the ones it sells to clients.',
      h('ul', { class: 'src-list cols' }, houses.map((x) => h('li', {}, `${x.name}, ${fmt.date(Date.parse(x.date))}: `, x.src.flatMap(([t, u], i) => [i ? '; ' : '', h('a', { href: u, target: '_blank', rel: 'noopener' }, t)]))))));
  }
}
