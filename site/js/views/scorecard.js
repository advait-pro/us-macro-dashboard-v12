// Scorecard: ten years of year-ahead calls by bank and broker, each marked right or wrong against what happened.
import { h } from '../charts.js';
import { load, fmt } from '../data.js';
import { section, note, readingCell, panels, seg, select, table, failed } from '../ui.js';
import { controls } from './common.js';

const TESTS = [['usual', 'Close'], ['tight', 'Very close'], ['dir', 'Right direction']];
const DEAD = { pt: 0.1, rate: 0.1, px: 1 }; // moves this small count as no change
const FEW = 5, RANK_MIN = 25;

const show = (s, v) => (v == null ? '–' : `${s.unit === '$' ? '$' : ''}${v.toLocaleString('en-US', { minimumFractionDigits: s.dec, maximumFractionDigits: s.dec })}${s.unit === '%' ? '%' : ''}`);
const pct = (r, n) => (n ? `${Math.round((100 * r) / n)}%` : '–');

export function judge(s, cat, year, v, test) {
  const a = s.actual[year], p = s.actual[year - 1];
  if (a == null) return { open: true };
  const miss = s.kind === 'px' ? (v / a - 1) * 100 : v - a;
  if (test === 'dir') {
    if (p == null) return { open: true, miss, a };
    const way = (x) => { const d = s.kind === 'px' ? (x / p - 1) * 100 : x - p; return Math.abs(d) < DEAD[s.kind] - 1e-9 ? 0 : Math.sign(d); };
    return { a, miss, ok: way(v) === way(a) };
  }
  return { a, miss, ok: Math.abs(miss) <= cat[2] * (test === 'tight' ? 0.5 : 1) + 1e-6 };
}

export async function scorecard(root, params, setParam) {
  let d;
  try { d = await load('scorecard.json'); } catch (e) { root.append(failed('The scorecard', e)); return; }
  const who = d.houses.indexOf(params.get('h')), test = TESTS.some(([k]) => k === params.get('t')) ? params.get('t') : 'usual';
  const catOf = Object.fromEntries(d.cats.map((c) => [c[0], c]));
  const calls = d.calls.map(([hi, sk, year, v, src]) => { const s = d.series[sk]; return { hi, sk, s, cat: s.cat, year, v, src, ...judge(s, catOf[s.cat], year, v, test) }; });
  const done = calls.filter((c) => !c.open), years = [...new Set(done.map((c) => c.year))].sort();
  const mine = who < 0 ? done : done.filter((c) => c.hi === who), name = who < 0 ? 'All houses' : d.houses[who];
  const count = (xs) => ({ n: xs.length, r: xs.filter((c) => c.ok).length, hi: xs.filter((c) => !c.ok && c.miss > 0).length, lo: xs.filter((c) => !c.ok && c.miss < 0).length });
  const cats = d.cats.filter(([k]) => mine.some((c) => c.cat === k));

  const pick = h('select', { 'aria-label': 'House', onchange: (e) => setParam('h', e.target.value || null) },
    h('option', { value: '', selected: who < 0 }, `All ${d.houses.length} houses`),
    d.groups.map((g, i) => h('optgroup', { label: g }, d.houses.map((n, j) => (d.houseGroup[j] === i ? h('option', { value: n, selected: j === who }, n) : null)))));
  root.append(controls(h('label', { class: 'field' }, 'House ', pick), seg(TESTS, test, (v) => setParam('t', v === 'usual' ? null : v), 'What counts as right')));

  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const margins = new Map(); // subjects that share a margin are named together
  for (const [, n, m, u] of d.cats) { const k = `${m * (test === 'tight' ? 0.5 : 1)}${u === '%' ? '%' : ' points'}`; margins.set(k, [...(margins.get(k) || []), n.toLowerCase()]); }
  const rule = test === 'dir' ? 'A call is right here if the measure moved the way the house said, up or down from the year before.'
    : `A call is right here if it landed within ${[...margins].map(([k, ns]) => `${k} for ${list(ns)}`).join('; ')}.`;

  const t = count(mine), all = count(done), openN = calls.filter((c) => c.open && (who < 0 || c.hi === who)).length;
  const best = cats.map((c) => [c[1], count(mine.filter((x) => x.cat === c[0]))]).filter(([, c]) => c.n >= FEW).sort((a, b) => b[1].r / b[1].n - a[1].r / a[1].n);
  root.append(panels(3,
    readingCell({ label: `${name}: calls right`, value: fmt.num(t.r), deltaText: `${pct(t.r, t.n)} of ${fmt.num(t.n)} checked`, when: who < 0 ? `${years[0]} to ${years[years.length - 1]}` : `${pct(all.r, all.n)} across all houses` }),
    readingCell({ label: 'Calls wrong', value: fmt.num(t.n - t.r), deltaText: `${fmt.num(t.hi)} too high, ${fmt.num(t.lo)} too low`, when: openN ? `${fmt.num(openN)} more for 2026 not yet settled` : 'None waiting on 2026' }),
    readingCell({ label: 'Best and worst subject', value: best.length ? best[0][0] : 'Too few calls', deltaText: best.length ? `${pct(best[0][1].r, best[0][1].n)} right` : null, when: best.length > 1 ? `Worst: ${best[best.length - 1][0].toLowerCase()}, ${pct(best[best.length - 1][1].r, best[best.length - 1][1].n)}` : `Needs ${FEW} calls on a subject` })));

  const bar = (c) => h('div', { class: 'rw-bar', role: 'img', 'aria-label': `${c.r} right, ${c.n - c.r} wrong` }, h('i', { class: 'r', style: `width:${(100 * c.r) / c.n}%` }), h('i', { class: 'w', style: `width:${100 - (100 * c.r) / c.n}%` }));
  root.append(...section('Right and wrong by subject', rule,
    h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, ['Subject', 'Right', 'Wrong', 'Hit rate', '', who < 0 ? null : 'All houses', 'Misses too high', 'Misses too low'].filter((x) => x != null).map((x, i) => h('th', { scope: 'col', class: i && x ? 'num' : '' }, x)))),
      h('tbody', {}, cats.map((c) => { const m = count(mine.filter((x) => x.cat === c[0])), a = count(done.filter((x) => x.cat === c[0]));
        return h('tr', {}, h('th', { scope: 'row' }, c[1]), h('td', { class: 'num' }, fmt.num(m.r)), h('td', { class: 'num' }, fmt.num(m.n - m.r)), h('td', { class: 'num' }, pct(m.r, m.n)), h('td', { class: 'rw' }, bar(m)), who < 0 ? null : h('td', { class: 'num' }, pct(a.r, a.n)), h('td', { class: 'num' }, fmt.num(m.hi)), h('td', { class: 'num' }, fmt.num(m.lo))); }))))));

  // subject by year
  root.append(...section('Year by year', 'Right calls out of those made, by the year being forecast. Stronger shading means more were right.',
    h('div', { class: 'table-wrap' }, h('table', { class: 'data matrix calls yr' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Subject'), years.map((y) => h('th', { class: 'num', scope: 'col' }, String(y))))),
      h('tbody', {}, cats.map((c) => h('tr', {}, h('th', { scope: 'row' }, c[1]), years.map((y) => { const m = count(mine.filter((x) => x.cat === c[0] && x.year === y));
        return m.n ? h('td', { class: 'num rate', style: `--k:${Math.round((55 * m.r) / m.n)}%` }, `${m.r}/${m.n}`) : h('td', { class: 'num na' }, '–'); }))))))));

  if (who >= 0) {
    const cf = catOf[params.get('c')] ? params.get('c') : '', rows = calls.filter((c) => c.hi === who && (!cf || c.cat === cf)).sort((a, b) => b.year - a.year || d.cats.findIndex((x) => x[0] === a.cat) - d.cats.findIndex((x) => x[0] === b.cat));
    const has = d.cats.filter(([k]) => calls.some((c) => c.hi === who && c.cat === k));
    root.append(...section(`Every ${name} call`, 'Each links to where it was published.',
      has.length > 1 ? controls(select([['', 'All subjects'], ...has.map((c) => [c[0], c[1]])], cf, (v) => setParam('c', v || null), 'Subject')) : null,
      table([{ label: 'Year', get: (c) => String(c.year) }, { label: 'Measure', get: (c) => h('span', { class: 'what' }, c.s.name) },
        { label: 'Call', num: true, get: (c) => h('a', { href: d.sources[c.src][1], target: '_blank', rel: 'noopener', title: d.sources[c.src][0] }, show(c.s, c.v)) },
        { label: 'Outcome', num: true, get: (c) => show(c.s, c.a ?? null) },
        { label: 'Off by', num: true, get: (c) => (c.miss == null ? '–' : `${c.miss > 0 ? '+' : c.miss < 0 ? '−' : ''}${Math.abs(c.miss).toFixed(c.s.kind === 'px' ? 1 : c.s.dec)}${c.s.kind === 'px' ? '%' : ' pts'}`) },
        { label: 'Result', get: (c) => h('span', { class: `verdict ${c.open ? 'open' : c.ok ? 'ok' : 'no'}` }, c.open ? (c.a == null ? 'Not settled' : 'No base year') : c.ok ? 'Right' : 'Wrong') }], rows)));
  }

  const rank = d.houses.map((n, i) => ({ n, i, all: count(done.filter((c) => c.hi === i)), by: ['growth', 'inflation', 'rates', 'index', 'gold'].map((k) => count(done.filter((c) => c.hi === i && c.cat === k))) }))
    .filter((r) => r.all.n >= RANK_MIN).sort((a, b) => b.all.r / b.all.n - a.all.r / a.all.n || b.all.n - a.all.n);
  const cell = (c) => (c.n < FEW ? '–' : pct(c.r, c.n));
  root.append(...section('House against house', `Houses with at least ${RANK_MIN} checked calls; tap one to open its card. A dash means fewer than ${FEW} calls on that subject.`,
    table([{ label: 'House', get: (r) => r.n }, { label: 'Checked', num: true, get: (r) => fmt.num(r.all.n) }, { label: 'Right', num: true, get: (r) => pct(r.all.r, r.all.n) },
      ...['Growth', 'Inflation', 'Policy rates', 'Stock indexes', 'Gold'].map((l, k) => ({ label: l, num: true, get: (r) => cell(r.by[k]) }))],
    rank, { onRow: (r) => { setParam('h', r.n); scrollTo({ top: 0 }); }, selected: rank.findIndex((r) => r.i === who) }),
    note('Compare houses with care. Each covers a different mix of subjects and years, and some subjects are far easier than others, so a house that mostly forecasts UK unemployment will look better than one that mostly forecasts stock indexes.')));

  root.append(...section('How this is scored', '',
    note('Each call was published in October, November or December for the year ahead; the gold and silver averages come from the London Bullion Market Association\'s January survey, and the German year-end tables do not date each bank\'s figure. '
      + 'We use the first figure a house gave for the year, not later revisions. UK growth, inflation, unemployment and Bank Rate come from the Treasury\'s December comparison, the only public record we found that names each house for every year, so growth and inflation here are mostly about the UK. '
      + 'The German tables have no page for 2021, so that year has few market calls. The Treasury tables print Bank Rate to one decimal, so we read 0.3% as 0.25% and 4.8% as 4.75%. Growth is judged against today\'s revised figures, which can differ from the first estimate. 2020 forecasts were made before the pandemic.'),
    note('For Indian, Brazilian and Japanese houses we found almost no year-by-year public record, so their cards are short. Calls for 2026 are marked once the year\'s figures are out.')));
  const srcs = [...new Set(calls.filter((c) => who < 0 || c.hi === who).map((c) => c.src))], acts = [...new Map(calls.filter((c) => who < 0 || c.hi === who).map((c) => [c.s.by, c.s])).values()];
  root.append(...section('Sources', `Forecasts compiled by hand on ${fmt.date(Date.parse(d.asOf))}.`,
    h('ul', { class: 'src-list cols' }, srcs.map((k) => h('li', {}, h('a', { href: d.sources[k][1], target: '_blank', rel: 'noopener' }, d.sources[k][0]))), acts.map((s) => h('li', {}, 'Outcomes: ', h('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.by))))));
}
