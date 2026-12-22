// 2027 outlook: the big banks' published forecasts side by side, against where things stand today.
import { h } from '../charts.js';
import { load, S, yoy, last, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, note, readingCell } from '../ui.js';
import { dotRows } from '../bars.js';
import { tenYear } from '../livecurve.js';
import { PAGES, worldOutlook } from './outlookworld.js';

export const SUBS = [['glance', 'United States'], ['matrix', 'US side by side'], ['houses', 'US bank by bank'], ...PAGES];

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
  if (PAGES.some(([k]) => k === sub)) {
    root.append(viewHead('2027 outlook', sub === 'commodities' ? 'Where the big banks see oil, gold, silver, copper and Bitcoin in 2027, against today\'s prices.'
      : `What the big banks forecast for ${{ eu: 'the euro area', uk: 'the UK' }[sub] ?? PAGES.find(([k]) => k === sub)[1]} in 2027: growth, inflation, interest rates, bond yields, stocks and the currency.`));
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
  }

  if (sub === 'matrix') {
    const cols = metrics;
    const md = Object.fromEntries(cols.map((k) => [k, median(houses.map((x) => mid(x.f[k])))]));
    const cell = (x, k) => {
      const meta = o.metrics[k], f = fmtFor(meta), r = x.f[k];
      if (!r) return h('td', { class: 'na' }, '');
      const v = mid(r);
      if (v == null) return h('td', { class: 'text', title: r.note || '' }, 'view only');
      const txt = r.lo != null && r.hi != null ? `${f(r.lo)} to ${f(r.hi)}` : f(v);
      const dev = md[k] != null && md[k] !== 0 ? (v - md[k]) / Math.abs(md[k]) : 0;
      const cls = Math.abs(dev) < 0.01 ? 'mid' : dev > 0 ? 'hi' : 'lo';
      return h('td', { class: `num ${cls}`, title: r.note || '' }, txt);
    };
    const tbl = h('div', { class: 'table-wrap' }, h('table', { class: 'data matrix' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'House'), cols.map((k) => h('th', { class: 'num', scope: 'col' }, o.metrics[k].label.replace(', end-2027', '').replace(', 2027', ''))))),
      h('tbody', {},
        houses.map((x) => h('tr', {}, h('th', { scope: 'row' }, x.name, h('small', {}, fmt.date(Date.parse(x.date)))), cols.map((k) => cell(x, k)))),
        h('tr', { class: 'median-row' }, h('th', { scope: 'row' }, 'Median of banks'), cols.map((k) => h('td', { class: 'num' }, md[k] == null ? '' : fmtFor(o.metrics[k])(md[k])))),
        anchors.map((x) => h('tr', { class: 'anchor-row' }, h('th', { scope: 'row' }, x.name), cols.map((k) => cell(x, k)))),
        h('tr', { class: 'anchor-row' }, h('th', { scope: 'row' }, 'Today'), cols.map((k) => h('td', { class: 'num' }, now[k] == null ? '' : fmtFor(o.metrics[k])(now[k])))))));
    root.append(...section('Banks against each other', 'Shading shows whether a bank sits above or below the median of the banks. Hover a cell for the bank\'s own caveats. "View only" means the bank gave a direction but no number.', tbl), note(o.note));
  }

  if (sub === 'houses') {
    const cards = houses.map((x) => {
      const rows = metrics.filter((k) => x.f[k]).map((k) => {
        const meta = o.metrics[k], f = fmtFor(meta), r = x.f[k], v = mid(r);
        const txt = v == null ? r.note : r.lo != null && r.hi != null ? `${f(r.lo)} to ${f(r.hi)}` : f(v);
        const extra = [r.bear != null ? `bear ${f(r.bear)}` : null, r.bull != null ? `bull ${f(r.bull)}` : null, v != null ? r.note : null].filter(Boolean).join('; ');
        return h('tr', {}, h('th', { scope: 'row' }, meta.label.replace(', end-2027', '').replace(', 2027', '')), h('td', { class: v == null ? '' : 'num' }, txt), h('td', { class: 'muted' }, extra));
      });
      return h('article', { class: 'panel house' },
        h('div', { class: 'panel-head' }, h('h3', {}, x.name), h('span', { class: 'src' }, `as of ${fmt.date(Date.parse(x.date))}`)),
        h('p', { class: 'house-line' }, x.headline),
        h('table', { class: 'data compact' }, h('tbody', {}, rows)),
        x.extra ? h('p', { class: 'note' }, x.extra) : null,
        h('ul', { class: 'src-list' }, x.src.map(([t, u]) => h('li', {}, h('a', { href: u, target: '_blank', rel: 'noopener' }, t)))));
    });
    root.append((() => { const g = panels(2, ...cards); g.classList.add('fill-last'); return g; })(), note(o.note));
  }
}
