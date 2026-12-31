// Stories: curated walks through history for each main section. A story picks a period and a set of
// indicators; its chapters mark sub-periods on an interactive chart. Every number in a chapter's text is
// computed from the data when the page draws, from placeholders such as {v:FEDFUNDS@2007-07|pct2},
// so the words and the chart can never disagree.
//
// Placeholder: {op:ID[:transform]@A[..B]|format}
//   op         v = value at A; d = change A to B; pch = % change A to B; max / min over A..B; maxd / mind = month of it
//   transform  yoy = % change on a year earlier; chg = change on the month before; none (default)
//   A, B       YYYY-MM (quarterly series match the quarter holding that month)
//   format     pct0..pct2, pp0..pp2 (points), bp, num0..num2, usd0..usd2, k0 (thousands), x1 (multiple), mo (month),
//              spct (signed %, for pch), any of them + 'a' for the absolute value (pct1a); for maxd/mind: yr, q
//              tm ($ millions as trillions), bm ($ millions as billions), tb ($ billions as trillions), mb (thousands as millions)
// A series may carry scale (multiplies the charted values only, e.g. 1e-6 for $ millions in trillions) and unit.
import { h, timeChart, categoryChart, scatterChart, legend } from './charts.js';
import { barChart } from './bars.js';
import { load, fmt } from './data.js';
import { section, note, seg, control, select, failed } from './ui.js';

// sections with a Stories sub-tab
export const TAB_NAMES = { economy: 'Economy', demographics: 'Demographics', states: 'States', fiscal: 'Federal fiscal and debt', external: 'Balance of payments and trade', rates: 'Rates and credit', liquidity: 'Liquidity', energy: 'Energy', markets: 'Global markets', banking: 'Banking and financial services', oilgas: 'Oil and gas', power: 'Power and utilities',
  'uk-economy': 'Economy', 'uk-regions': 'Nations and regions', 'uk-demographics': 'Demographics', 'uk-fiscal': 'Public finances and debt', 'uk-external': 'Balance of payments and trade', 'uk-rates': 'Rates and credit', 'uk-banking': 'Banking', 'uk-liquidity': 'Liquidity', 'uk-markets': 'Market overview', 'uk-oilgas': 'Oil and gas', 'uk-energyflows': 'Energy flows', 'in-energyflows': 'Energy flows', 'in-economy': 'Economy', 'in-states': 'States', 'in-rates': 'Rates and credit', 'in-demographics': 'Demographics', 'in-fiscal': 'Public finances and debt', 'in-external': 'Balance of payments and trade', 'in-banking': 'Banking', 'in-liquidity': 'Liquidity', 'in-markets': 'Market overview', 'in-oilgas': 'Oil and gas',
  'de-economy': 'Economy', 'de-demographics': 'Demographics', 'de-states': 'States', 'de-energyflows': 'Energy flows', 'de-fiscal': 'Public finances and debt', 'de-external': 'Balance of payments and trade', 'de-banking': 'Banking', 'de-rates': 'Rates and credit', 'de-liquidity': 'Liquidity', 'de-markets': 'Market overview', 'de-oilgas': 'Oil and gas', 'de-power': 'Power and utilities' };
export const STORY_TABS = ['economy', 'demographics', 'states', 'fiscal', 'external', 'rates', 'liquidity', 'energy', 'markets', 'banking', 'oilgas', 'power', 'uk-economy', 'uk-demographics', 'uk-regions', 'uk-fiscal', 'uk-external', 'uk-rates', 'uk-banking', 'uk-liquidity', 'uk-markets', 'uk-oilgas', 'uk-energyflows', 'in-energyflows', 'in-economy', 'in-demographics', 'in-states', 'in-rates', 'in-fiscal', 'in-external', 'in-banking', 'in-liquidity', 'in-markets', 'in-oilgas', 'de-economy', 'de-demographics', 'de-states', 'de-energyflows', 'de-fiscal', 'de-external', 'de-banking', 'de-rates', 'de-liquidity', 'de-markets', 'de-oilgas', 'de-power'];
// a country's stories have their own two files: the text, and the series it quotes. The rest are about the United States
const FILES = { uk: ['uk_history.json', 'uk_stories.json'], in: ['in_history.json', 'in_stories.json'], de: ['de_history.json', 'de_stories.json'] };
const filesFor = (view) => FILES[/^([a-z]{2})-/.exec(view)?.[1]] || ['history.json', 'stories.json'];
const COLORS = ['var(--color-cool)', 'var(--color-accent)', 'var(--color-ok)', 'var(--color-bad)', 'var(--series-4)', 'var(--series-3)'];

const T = (ym) => Date.parse(`${ym.length === 7 ? `${ym}-01` : ym}T00:00:00Z`);
const endOf = (ym) => T(ym) + (ym.length === 7 ? 27 * 864e5 : 0); // a month runs to its end, a day is a day
const ymOf = (t) => new Date(t).toISOString().slice(0, 7);

// series transforms on monthly (or quarterly) points [[ms, v]]
function transform(pts, how) {
  if (!how || how === 'none') return pts;
  const byT = new Map(pts.map(([t, v]) => [ymOf(t), v]));
  const out = [];
  for (const [t, v] of pts) {
    const d = new Date(t);
    if (how === 'yoy') { const p = byT.get(`${d.getUTCFullYear() - 1}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`); if (p) out.push([t, (v / p - 1) * 100]); }
    if (how === 'chg') { const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)); const p = byT.get(ymOf(m)); if (p != null) out.push([t, v - p]); }
  }
  return out;
}

function valueAt(pts, ym) {
  const t = T(ym);
  let best = null;
  for (const p of pts) { if (p[0] <= t + (ym.length === 7 ? 5 * 864e5 : 0)) best = p; else break; }
  // a quarterly point dated at the quarter's start covers the next two months
  if (best && t - best[0] > 100 * 864e5) return null;
  return best;
}

const FMT = {
  pct: (v, d) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`,
  spct: (v, d) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`,
  pp: (v, d) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)} point${Math.abs(v) === 1 && d === 0 ? '' : 's'}`,
  bp: (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))} bp`,
  num: (v, d) => fmt.num(v, d),
  usd: (v, d) => `${v < 0 ? '−' : ''}${fmt.usd(Math.abs(v), d)}`,
  k: (v, d) => `${fmt.num(v, d)} thousand`,
  x: (v, d) => `${v.toFixed(d)}×`,
  tm: (v, d) => `${v < 0 ? '−' : ''}$${(Math.abs(v) / 1e6).toFixed(d)} trillion`,   // $ millions shown in trillions
  bm: (v, d) => `${v < 0 ? '−' : ''}$${fmt.num(Math.abs(v) / 1e3, d)} billion`,     // $ millions shown in billions
  tb: (v, d) => `${v < 0 ? '−' : ''}$${(Math.abs(v) / 1e3).toFixed(d)} trillion`,   // $ billions shown in trillions
  y: (v) => String(Math.round(v)),                     // a year held as a result
  mb: (v, d) => `${fmt.num(v / 1e3, d)} million`,      // thousands shown in millions
};
function format(v, f = 'num1') {
  const m = /^([a-z]+)(\d)?(a)?$/.exec(f) || [];
  const fn = FMT[m[1]] || FMT.num;
  // a trailing 'a' drops the sign, for text such as 'fell 4 points'
  const out = fn(m[3] ? Math.abs(v) : v, +(m[2] ?? 1)).replace(/^-/, '−');
  return m[3] ? out.replace(/^\+/, '') : out;
}
// month of a max or min: |yr for annual series, |q for quarterly, else 'Mon YYYY'
const when = (t, f) => (f === 'yr' ? String(new Date(t).getUTCFullYear()) : f === 'q' ? `Q${Math.floor(new Date(t).getUTCMonth() / 3) + 1} ${new Date(t).getUTCFullYear()}` : fmt.month(t));

export function fill(text, hist, onMissing) {
  // {s:NAME|format}: a regression result worked out by the updater
  text = text.replace(/\{s:([A-Z0-9_]+)\|([a-z]+\d?a?)\}/g, (all, k, f) => {
    const v = hist.stats?.[k];
    if (v == null) { onMissing?.(`${all}: no such result`); return '—'; }
    return format(v, f);
  });
  return text.replace(/\{(v|d|pch|max|min|maxd|mind):([A-Za-z0-9_]+)(?::(yoy|chg|none))?@(\d{4}-\d{2}(?:-\d{2})?)(?:\.\.(\d{4}-\d{2}(?:-\d{2})?))?(?:\|([a-z]+\d?a?))?\}/g, (all, op, id, tr, a, b, f) => {
    const raw = (hist.series?.[id] || []).map(([d, v]) => [T(d), v]);
    const pts = transform(raw, tr);
    const miss = (why) => { onMissing?.(`${all}: ${why}`); return '—'; };
    if (!pts.length) return miss('no data');
    if (op === 'v') { const p = valueAt(pts, a); return p ? format(p[1], f) : miss('no value'); }
    if (!b) return miss('needs a range');
    if (op === 'd' || op === 'pch') {
      const p = valueAt(pts, a), q = valueAt(pts, b);
      if (!p || !q) return miss('no value');
      return op === 'd' ? format(q[1] - p[1], f) : format((q[1] / p[1] - 1) * 100, f || 'spct0');
    }
    const win = pts.filter(([t]) => t >= T(a) && t <= endOf(b));
    if (!win.length) return miss('empty range');
    const pick = win.reduce((m, p) => ((op.startsWith('max') ? p[1] > m[1] : p[1] < m[1]) ? p : m));
    return op.endsWith('d') ? when(pick[0], f) : format(pick[1], f);
  });
}

// Story reader for one section
export async function renderStories(root, view, params, setParam) {
  let hist, lib;
  try { [hist, lib] = await Promise.all(filesFor(view).map((f) => load(f))); } catch (e) { root.append(failed('Stories', e)); return; }
  const list = (lib.stories || []).filter((s) => s.tab === view);
  if (!list.length) { root.append(note('Stories for this section are being written. Check back soon.')); return; }
  let story = list.find((s) => s.id === params.get('story')) || list[0];

  const missing = [];
  const onMissing = (m) => { missing.push(m); console.error(`Story value missing: ${m}`); };
  const picker = h('div', { class: 'story-list' }, list.map((s) => h('a', {
    class: 'story-pick', href: `#${view}?s=stories&story=${s.id}`, 'aria-current': s === story ? 'true' : null,
  }, h('span', { class: 'story-pick-years' }, `${s.kind === 'case' ? 'Case study · ' : ''}${s.from.slice(0, 4)}–${s.to.slice(0, 4)}`), h('span', { class: 'story-pick-title' }, s.title))));
  if (list.length > 1) root.append(...section(`${list.length} case studies`, 'Pick one to read.', picker));

  if (story.kind === 'case') {
    root.append(caseArticle(story, hist, view, onMissing));
    // the explorer below the essay: every series the essay uses, over the whole period
    const all = [];
    // only rates, spreads and % changes share one axis sensibly; levels (jobs, starts, index points) are one click away in the add list
    for (const sec of story.sections) for (const sr of (sec.chart?.kind === 'bars' ? [] : sec.chart?.series) || []) {
      if (!/^(pct|pp|spct)/.test(sr.fmt || '') || /_D$/.test(sr.id) || all.some((x) => x.id === sr.id && x.t === sr.t)) continue;
      const { right, ...rest } = sr;
      all.push({ ...rest, color: sr.color || COLORS[sec.chart.series.indexOf(sr) % COLORS.length], link: sec.chart.link });
    }
    // a case whose charts are all levels (barrels, dollars): explore the first chart's series instead
    if (!all.length) for (const sec of story.sections.filter((x) => x.chart && x.chart.kind !== 'bars').slice(0, 1)) for (const sr of sec.chart.series) all.push({ ...sr, color: sr.color || COLORS[sec.chart.series.indexOf(sr) % COLORS.length], link: sec.chart.link });
    // only one such line: the first chart with two or more lines says more than that line alone
    if (all.length === 1) {
      const c = story.sections.map((x) => x.chart).find((x) => x && x.kind !== 'bars' && x.series?.length > 1);
      if (c) all.splice(0, all.length, ...c.series.map((sr, i) => ({ ...sr, color: sr.color || COLORS[i % COLORS.length], link: c.link })));
    }
    // keep each line the colour it has in the essay's charts; where two would clash, the later one takes a free colour
    const used = new Set();
    for (const sr of all.slice(0, 5)) { if (used.has(sr.color)) sr.color = COLORS.find((c) => !used.has(c)) || sr.color; used.add(sr.color); }
    story = { ...story, series: all.slice(0, 5), chapters: [] };
    root.append(...section('Explore the data yourself', 'The main indicators from this case study on one chart. Change the years, switch lines on and off, or add any other indicator the site carries; one with different units goes on its own axis.'));
  } else root.append(...section(list.length > 1 ? 'Story' : 'Story', 'Change the years or switch indicators on and off. Click a chapter to zoom the chart to it.'));

  const box = h('div', { class: 'story-reader' });
  root.append(box);

  // state
  const firstY = Math.min(1990, +story.from.slice(0, 4)), lastY = Math.max(new Date().getUTCFullYear(), +story.to.slice(0, 4));
  let from = +(params.get('from') || story.from.slice(0, 4)), to = +(params.get('to') || story.to.slice(0, 4));
  // the reader can add any indicator the site carries (param add=ID,ID); added ones sit on the right axis when their units differ
  const metaOf = (id) => hist.meta?.[id] || { t: id, u: '' };
  const addedOf = (id) => ({ id, name: metaOf(id).t, fmt: metaOf(id).u === '%' ? 'pct1' : 'num1', added: true });
  let added = (params.get('add') || '').split(',').filter((id) => hist.series?.[id] && !story.series.some((x) => x.id === id && !x.t)).map(addedOf);
  const allSeries = () => [...story.series, ...added];
  let on = new Set(allSeries().map((s) => s.id + (s.t ? `:${s.t}` : '')));
  let active = params.get('ch') != null ? +params.get('ch') : null;

  const key = (s) => s.id + (s.t ? `:${s.t}` : '');
  const seriesPts = (s) => transform((hist.series?.[s.id] || []).map(([d, v]) => [T(d), v]), s.t).map(([t, v]) => [t, v * (s.scale || 1)]);
  const rec = (() => { // NBER recession months as bands
    const out = []; let start = null;
    for (const [d, v] of hist.series?.USREC || []) { const t = T(d); if (v >= 1 && start == null) start = t; if (v < 1 && start != null) { out.push({ t0: start, t1: t, kind: 'recession', label: 'Recession (NBER)' }); start = null; } }
    if (start != null) out.push({ t0: start, t1: Date.now(), kind: 'recession', label: 'Recession (NBER)' });
    return out;
  })();

  const chartBox = h('div', { class: 'chart tall story-chart' });
  const legendBox = h('div', {});
  const chips = h('div', { class: 'story-chips' });
  const linksBox = h('div', { class: 'story-links' });
  const chaptersBox = h('ol', { class: 'story-chapters' });

  const years = []; for (let y = firstY; y <= lastY; y++) years.push([String(y), String(y)]);
  const ctl = h('div', { class: 'controls' },
    control('From', select(years, String(from), (v) => { from = Math.min(+v, to - 1); setParam('from', from === +story.from.slice(0, 4) ? null : from); active = null; draw(); }, 'First year')),
    control('To', select(years, String(to), (v) => { to = Math.max(+v, from + 1); setParam('to', to === +story.to.slice(0, 4) ? null : to); active = null; draw(); }, 'Last year')),
    h('button', { type: 'button', class: 'btn', onclick: () => { active = null; setParam('ch', null); draw(); } }, 'Whole story'));

  const texts = story.chapters.map((c) => fill(c.text, hist, onMissing));
  function draw() {
    const all = allSeries();
    const colorOf = (s) => s.color || COLORS[all.indexOf(s) % COLORS.length];
    const baseU = metaOf(story.series[0].id).u;
    for (const s of added) s.right = metaOf(s.id).u !== baseU || !!story.series.find((x) => x.right && metaOf(x.id).u === metaOf(s.id).u);
    const shown = all.filter((s) => on.has(key(s)));
    const ch = active != null ? story.chapters[active] : null;
    const x0 = ch ? T(ch.from) - 180 * 864e5 : Date.UTC(from, 0, 1), x1 = ch ? T(ch.to) + 210 * 864e5 : Date.UTC(to, 11, 31);
    const left = shown.filter((s) => !s.right), right = shown.filter((s) => s.right);
    // axis labels: the first series on each side sets the style (percent or plain number)
    const uf = (list) => { const pct = /^pct/.test(list[0]?.fmt || ''); return (v) => { const t = Math.abs(v) >= 100 ? fmt.num(v, 0) : Math.abs(v) >= 10 || Math.abs(v - Math.round(v)) < 1e-9 ? v.toFixed(0) : v.toFixed(Math.abs(v * 10 - Math.round(v * 10)) < 1e-9 ? 1 : 2); return pct ? `${t}%` : t; }; };
    timeChart(chartBox, {
      series: shown.map((s) => ({ name: s.name, color: colorOf(s), points: seriesPts(s), right: !!s.right && left.length > 0 })),
      x0, x1, freq: 'm', yFmt: uf(left.length ? left : right), y2Fmt: uf(right), tipFmt: (v) => (Math.abs(v) >= 1000 ? fmt.num(v, 0) : v.toFixed(2)),
      label: story.title,
      bands: [...rec, ...story.chapters.map((c, i) => ({ t0: T(c.from), t1: T(c.to) + 27 * 864e5, kind: 'chapter', active: i === active, id: i, label: c.title }))],
    });
    legendBox.replaceChildren(legend(shown.map((s) => ({ name: `${s.name}${s.right && left.length ? ' (right axis)' : ''}`, color: colorOf(s) }))));
    const setAdded = () => setParam('add', added.length ? added.map((x) => x.id).join(',') : null);
    chips.replaceChildren(...all.map((s) => h('button', {
      type: 'button', class: `chip-toggle${s.added ? ' added' : ''}`, 'aria-pressed': String(on.has(key(s))),
      style: `--chip:${colorOf(s)}`, title: s.added ? 'Remove this indicator' : 'Show or hide',
      onclick: () => {
        const k = key(s);
        if (s.added) { added = added.filter((x) => x !== s); on.delete(k); setAdded(); } else if (on.has(k) && on.size > 1) on.delete(k); else on.add(k);
        draw();
      },
    }, s.added ? `${s.name} ×` : s.name)),
    h('select', { class: 'story-add', 'aria-label': 'Add an indicator', onchange: (e) => {
      const id = e.target.value; e.target.value = '';
      if (id && !added.some((x) => x.id === id) && added.length < 4) { const s = addedOf(id); added.push(s); on.add(key(s)); setAdded(); draw(); }
    } }, h('option', { value: '' }, '+ Add an indicator'),
    ...Object.keys(hist.meta || {}).filter((id) => !all.some((x) => x.id === id && !x.t) && id !== 'USREC')
      .filter((id) => !/_D$/.test(id)).sort((a, b) => metaOf(a).t.localeCompare(metaOf(b).t)).map((id) => h('option', { value: id }, metaOf(id).t))));
    const links = new Map();
    for (const s of story.series) if (s.link) links.set(s.link[0], s.link[1]);
    linksBox.replaceChildren(h('span', {}, 'Full charts:'), ...[...links].map(([href, text]) => h('a', { href }, `${text} →`)));
    chaptersBox.replaceChildren(...story.chapters.map((c, i) => h('li', { class: `story-chapter${i === active ? ' active' : ''}`, 'data-out': T(c.to) < Date.UTC(from, 0, 1) || T(c.from) > Date.UTC(to, 11, 31) ? 'true' : null },
      h('button', { type: 'button', class: 'story-chapter-head', 'aria-expanded': String(i === active), onclick: () => { active = active === i ? null : i; setParam('ch', active); draw(); chartBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
        h('span', { class: 'story-chapter-when' }, `${fmt.month(T(c.from))} – ${fmt.month(T(c.to))}`), h('span', { class: 'story-chapter-title' }, c.title)),
      h('p', {}, texts[i]))));
  }

  box.append(
    ...(story.kind === 'case' ? [] : [h('div', { class: 'story-head' }, h('h2', {}, story.title), h('p', { class: 'story-dek' }, fill(story.dek, hist, onMissing)))]),
    ctl, chips, h('div', { class: 'panel' }, legendBox, chartBox, linksBox),
    ...(story.kind === 'case' ? [] : [chaptersBox]),
    note(`${rec.length ? 'Shaded grey: recessions as dated by the NBER. ' : ''}${story.kind === 'case' ? '' : "Shaded orange: the story's chapters. "}Figures in the text for the listed data series are calculated from that data (monthly averages of daily series) when the page loads. Facts from the public record, such as a company's announcement, are fixed${story.sources ? ' and come from the sources named above' : ''}. You can add up to four more indicators from the list; they keep their own units. Sources: ${[...new Set(story.series.flatMap((s) => (hist.meta?.[s.id]?.s || '').split('; ')).filter(Boolean))].join('; ')}.${story.note ? ` ${story.note}` : ''}`));
  draw();
}

// ---- Case studies: an essay with key numbers, annotated charts and a takeaway per section ----
// story.kind = 'case'; fields: kicker, title, dek, stats:[{value, label}], sections:[{title, body:[para], quote?,
//   chart?:{title, from, to, series:[...as above], notes:[{at:'YYYY-MM', label}], caption, link:[href, text]}}], sources
function inline(text) {
  // **bold** in essay text
  // **bold** and *italic* in essay text
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((p) => (p.startsWith('**') ? h('strong', {}, p.slice(2, -2)) : p.length > 2 && p.startsWith('*') && p.endsWith('*') ? h('em', {}, p.slice(1, -1)) : p));
}

// kind 'bars': bars over named items, or over years for a yearly series.
// cats: names; series: {name, color, values: [one per name]} typed from the source named in `src`, or {id, ...} read from the history for from..to
function barsChart(c, hist, onMissing) {
  const box = h('div', { class: 'chart case-chart' });
  const y0 = +c.from.slice(0, 4), cats = c.cats || Array.from({ length: +c.to.slice(0, 4) - y0 + 1 }, (_, i) => String(y0 + i));
  const series = c.series.map((sr, i) => {
    const got = sr.id ? new Map((hist.series?.[sr.id] || []).map(([d, v]) => [d.slice(0, 4), v])) : null;
    if (got && !got.size) onMissing?.(`${sr.id}: no data`);
    return { name: sr.name, color: sr.color || COLORS[i % COLORS.length], values: Object.fromEntries(cats.map((k, j) => [k, got ? got.get(k) : sr.values[j]])) };
  });
  const f = c.series[0].fmt || 'num0';
  requestAnimationFrame(() => barChart(box, { cats, series, stacked: !!c.stacked, allLabels: !!c.cats, label: fill(c.title, hist, onMissing), yFmt: (v) => format(v, f) }));
  const src = [c.src, ...new Set(c.series.map((sr) => hist.meta?.[sr.id]?.s).filter(Boolean))].filter(Boolean).join('; ');
  return h('figure', { class: 'case-figure' },
    h('figcaption', { class: 'case-fig-title' }, fill(c.title, hist, onMissing)),
    legend(series.map(({ name, color }) => ({ name, color, box: true }))),
    box,
    c.caption ? h('p', { class: 'case-fig-note' }, h('strong', {}, 'What to notice: '), ...inline(fill(c.caption, hist, onMissing))) : '',
    h('p', { class: 'case-fig-src' }, `Source: ${src}.`, c.link ? [' ', h('a', { href: c.link[0] }, `${c.link[1]} →`)] : ''));
}

function caseChart(c, hist, onMissing) {
  const box = h('div', { class: 'chart case-chart' });
  const pts = (sr) => transform((hist.series?.[sr.id] || []).map(([d, v]) => [T(d), v]), sr.t).map(([t, v]) => [t, v * (sr.scale || 1)]);
  const left = c.series.filter((x) => !x.right);
  const pctAxis = (list) => (/^pct/.test(list[0]?.fmt || '') ? (v) => `${Math.abs(v) >= 10 ? v.toFixed(0) : +v.toFixed(2)}%` : (v) => (Math.abs(v) >= 1000 ? fmt.num(v, 0) : `${+v.toFixed(2)}`));
  const colorOf = (sr, i) => sr.color || COLORS[i % COLORS.length];
  const rec = [];
  let st = null;
  for (const [d, v] of hist.series?.USREC || []) { const t = T(d); if (v >= 1 && st == null) st = t; if (v < 1 && st != null) { rec.push({ t0: st, t1: t, kind: 'recession', label: 'Recession (NBER)' }); st = null; } }
  const draw = () => timeChart(box, {
    series: c.series.map((sr, i) => ({ name: sr.name, color: colorOf(sr, i), points: pts(sr), right: !!sr.right && left.length > 0 })),
    x0: T(c.from), x1: endOf(c.to), freq: c.from.length === 7 ? 'm' : 'd', label: c.title,
    yFmt: pctAxis(left.length ? left : c.series), y2Fmt: pctAxis(c.series.filter((x) => x.right)),
    tipFmt: (v) => (Math.abs(v) >= 1000 ? fmt.num(v, 0) : v.toFixed(2)),
    notes: (c.notes || []).map((n) => ({ t: T(n.at), label: n.label })), bands: rec,
  });
  const wrap = h('figure', { class: 'case-figure' },
    h('figcaption', { class: 'case-fig-title' }, fill(c.title, hist, onMissing)),
    legend(c.series.map((sr, i) => ({ name: `${sr.name}${sr.right && left.length ? ' (right axis)' : ''}`, color: colorOf(sr, i) }))),
    box,
    c.caption ? h('p', { class: 'case-fig-note' }, h('strong', {}, 'What to notice: '), ...inline(fill(c.caption, hist, onMissing))) : '',
    h('p', { class: 'case-fig-src' }, `Source: ${[...new Set(c.series.flatMap((sr) => (hist.meta?.[sr.id]?.s || '').split('; ')).filter(Boolean))].join('; ')}.${rec.length ? ` Grey: recessions${c.from < '1990' ? ' since 1990' : ''}.` : ''}`, c.link ? [' ', h('a', { href: c.link[0] }, `${c.link[1]} →`)] : ''));
  requestAnimationFrame(draw);
  return wrap;
}

// ---- Lagged regression: y this quarter on x some quarters earlier, both quarterly series in history.json ----
const qn = (d) => +d.slice(0, 4) * 4 + (+d.slice(5, 7) - 1) / 3;
const qt = (n) => Date.UTC(Math.floor(n / 4), (n % 4) * 3, 1);
const qName = (n) => `Q${(n % 4) + 1} ${Math.floor(n / 4)}`;
function lagFit(hist, c, lag, keep = () => true) {
  const y = new Map((hist.series[c.y] || []).map(([d, v]) => [qn(d), v]));
  const pts = (hist.series[c.x] || []).map(([d, v]) => ({ q: qn(d), x: v, y: y.get(qn(d) + lag) })).filter((p) => keep(p.q));
  const p = pts.filter((q) => q.y != null), n = p.length, mx = p.reduce((s, q) => s + q.x, 0) / n, my = p.reduce((s, q) => s + q.y, 0) / n;
  const sxy = p.reduce((s, q) => s + (q.x - mx) * (q.y - my), 0), sxx = p.reduce((s, q) => s + (q.x - mx) ** 2, 0), syy = p.reduce((s, q) => s + (q.y - my) ** 2, 0);
  const slope = sxy / sxx;
  return { p, all: pts, n, slope, icpt: my - slope * mx, r2: (sxy * sxy) / (sxx * syy) };
}

function lagChart(c, hist, onMissing) {
  const head = [h('figcaption', { class: 'case-fig-title' }, fill(c.title, hist, onMissing))];
  const foot = [
    c.caption ? h('p', { class: 'case-fig-note' }, h('strong', {}, 'What to notice: '), ...inline(fill(c.caption, hist, onMissing))) : '',
    h('p', { class: 'case-fig-src' }, `Source: ${[...new Set(c.series.flatMap((sr) => (hist.meta?.[sr.id]?.s || '').split('; ')).filter(Boolean))].join('; ')}; calculated by this site.`, c.link ? [' ', h('a', { href: c.link[0] }, `${c.link[1]} →`)] : '')];
  const box = h('div', { class: 'chart case-chart' });
  if (c.kind === 'stress') { // what a fall in asset values would do to debt as a share of assets
    const lev = (hist.series[c.x] || []).map(([d, v]) => [T(d), v]), [t0, v0] = lev[lev.length - 1], top = lev.reduce((m, p) => (p[1] > m[1] ? p : m));
    const assets = hist.series[c.y][hist.series[c.y].length - 1][1], read = h('p', { class: 'lag-read', 'aria-live': 'polite' }), word = h('strong', {});
    const inp = h('input', { type: 'range', min: 0, max: 60, step: 1, value: 20, 'aria-label': 'Fall in asset values, %' });
    const RED = 'var(--color-bad)', IF = 'var(--color-cool)';
    const draw = () => {
      const f = +inp.value / 100, v1 = v0 / (1 - f);
      word.textContent = `${inp.value}%`;
      read.replaceChildren(h('strong', {}, `Debt would be ${v1.toFixed(1)}% of assets. `), `Households would lose $${((assets * f) / 1000).toFixed(0)} trillion and owe the same. The ${new Date(top[0]).getUTCFullYear()} peak was ${top[1].toFixed(1)}%.`);
      timeChart(box, { series: [{ name: 'Debt as a share of assets', color: RED, points: lev }, { name: 'After the fall', color: IF, dash: true, points: [[t0, v0], [t0 + 730 * 864e5, v1], [t0 + 1460 * 864e5, v1]] }],
        x0: T(c.from), x1: t0 + 1460 * 864e5, freq: 'q', zero: true, yMax: 26, yFmt: (v) => `${+v.toFixed(1)}%`, tipFmt: (v) => `${v.toFixed(1)}%`, label: c.title });
    };
    inp.addEventListener('input', draw);
    requestAnimationFrame(draw);
    return h('figure', { class: 'case-figure' }, ...head, h('label', { class: 'lag-slide' }, h('span', {}, 'Every asset falls in value by ', word), inp), read,
      legend([{ name: 'Debt as a share of assets', color: RED }, { name: 'After the fall', color: IF, dash: true }]), box, ...foot);
  }
  if (c.kind === 'lags') {
    const cats = Array.from({ length: 25 }, (_, i) => i);
    const values = Object.fromEntries(cats.map((k) => [k, lagFit(hist, c, k).r2 * 100]));
    requestAnimationFrame(() => categoryChart(box, { cats, series: [{ name: 'Share explained', color: 'var(--color-cool)', values, dots: true }], label: c.title, yFmt: (v) => `${v.toFixed(0)}%`, xLabelEvery: 4,
      catFmt: (k, full) => (full ? `${k} quarters later` : `${k / 4} yr`) }));
    return h('figure', { class: 'case-figure' }, ...head, box, ...foot);
  }
  // o: wording and options; the defaults are the mortgage case, a story can replace any of them with chart.lab
  const o = { cut: '2010-01', pick: 'Loans', eras: ['All loans', 'Made 2003–09', 'Made since 2010'], dots: ['Loans made 2003–09', 'Loans made since 2010'], at: 'Loans made', xRow: 'Under 620', yRow: 'Newly late',
    each: 'Each extra point of under-620 lending went with', what: 'points in new serious delinquency', xName: 'Share of new mortgages to scores under 620', scatter: 'Newly 90+ days late, against the under-620 share when the loans were made',
    time: 'Predicted against actual, mortgage balances newly 90+ days late', ...(c.lab || {}) };
  const CUT = qn(o.cut);
  const ERAS = [['all', o.eras[0], () => true], ['old', o.eras[1], (q) => q < CUT], ['new', o.eras[2], (q) => q >= CUT]];
  // pairs: other x and y series the reader can switch to
  let pair = c.pairs?.[0];
  let lag = c.lag, era = 'all';
  const OLD = 'var(--color-accent)', NEW = 'var(--color-cool)', LINE = 'var(--color-ok)', ACT = 'var(--color-bad)';
  const time = h('div', { class: 'chart case-chart' }), read = h('p', { class: 'lag-read', 'aria-live': 'polite' }), lagText = h('strong', {});
  const slide = h('input', { type: 'range', min: 0, max: 24, step: 1, value: lag, 'aria-label': 'Quarters between the loans and the late payments' });
  const draw = () => {
    const k = pair ? { ...c, ...pair } : c, words = { ...o, ...(pair || {}) };
    const f = lagFit(hist, k, lag, ERAS.find((e) => e[0] === era)[2]);
    lagText.textContent = lag === 0 ? 'the same quarter' : `${lag} quarter${lag === 1 ? '' : 's'} later${lag % 4 === 0 ? ` (${lag / 4} year${lag === 4 ? '' : 's'})` : ''}`;
    read.replaceChildren(h('strong', {}, `${(f.r2 * 100).toFixed(0)}% explained. `), `${words.each} ${f.slope < 0 ? 'a fall' : 'a rise'} of ${Math.abs(f.slope).toFixed(2)} ${words.what} (${f.n} quarters).`);
    scatterChart(box, {
      label: c.title, points: f.p.map((p) => ({ x: p.x, y: p.y, color: p.q < CUT ? OLD : NEW, title: `${o.at} ${qName(p.q)}`, rows: [[words.xRow, `${p.x.toFixed(1)}%`], [`${o.yRow}, ${qName(p.q + lag)}`, `${p.y.toFixed(2)}%`]] })),
      line: [f.icpt, f.slope], lineColor: LINE, xFmt: (v) => `${v}%`, yFmt: (v) => `${v}%`,
      xName: words.xName,
    });
    timeChart(time, { series: [
      { name: 'Actual', color: ACT, points: (hist.series[k.y] || []).map(([d, v]) => [T(d), v]) },
      { name: 'Predicted', color: LINE, dash: true, points: (c.lab?.pastOnly ? f.p : f.all).map((p) => [qt(p.q + lag), f.icpt + f.slope * p.x]) }],
    freq: 'q', yFmt: (v) => `${+v.toFixed(1)}%`, tipFmt: (v) => `${v.toFixed(2)}%`, label: words.time });
  };
  slide.addEventListener('input', () => { lag = +slide.value; draw(); });
  const out = h('figure', { class: 'case-figure' }, ...head,
    h('div', { class: 'controls' }, c.pairs ? control('Asset', seg(c.pairs.map((p, i) => [i, p.name]), 0, (i) => { pair = c.pairs[i]; draw(); }, 'Which asset')) : '',
      control(o.pick, seg(ERAS.map((e) => [e[0], e[1]]), era, (v) => { era = v; draw(); }, o.pick)),
      c.lab?.fixed ? '' : h('label', { class: 'lag-slide' }, h('span', {}, 'Late payments counted ', lagText), slide)),
    read,
    h('p', { class: 'lag-sub' }, o.scatter),
    legend([{ name: o.dots[0], color: OLD }, { name: o.dots[1], color: NEW }, { name: 'Best-fit line', color: LINE }]), box,
    h('p', { class: 'lag-sub' }, o.time),
    legend([{ name: 'Actual', color: ACT }, { name: 'Predicted', color: LINE, dash: true }]), time, ...foot);
  requestAnimationFrame(draw);
  return out;
}

// a stat's number big, any words after it (points, years, a day) smaller
function statValue(v) {
  const m = /^([−+\-]?[$£₹€]?[\d.,]+(?:[%×]|[kKMBT]\b)?)\s+(.+)$/.exec(v);
  return h('span', { class: 'case-stat-v' }, ...(m ? [m[1], h('span', { class: 'case-stat-u' }, m[2])] : [v]));
}

function caseArticle(story, hist, view, onMissing) {
  const F = (t) => fill(t, hist, onMissing);
  const words = [story.dek, ...story.sections.flatMap((x) => x.body)].join(' ').split(/\s+/).length;
  return h('article', { class: 'case' },
    h('header', { class: 'case-head' },
      h('p', { class: 'case-kicker' }, `Case study · ${story.kicker || TAB_NAMES[view] || ''}`),
      h('h2', { class: 'case-title' }, story.title),
      h('p', { class: 'case-dek' }, ...inline(F(story.dek))),
      h('p', { class: 'case-meta' }, `${Math.max(3, Math.round(words / 220))} min read · ${story.from.slice(0, 4)}–${story.to.slice(0, 4)} · ${story.basis || 'figures calculated from the data when the page loads'}`)),
    story.stats?.length ? h('div', { class: 'case-stats' }, story.stats.map((x) => h('div', { class: 'case-stat' }, statValue(F(x.value)), h('span', { class: 'case-stat-l' }, ...inline(F(x.label)))))) : '',
    ...story.sections.map((sec, i) => h('section', { class: 'case-sec' },
      h('h3', {}, h('span', { class: 'case-sec-n' }, String(i + 1).padStart(2, '0')), sec.title),
      ...sec.body.map((p) => h('p', {}, ...inline(F(p)))),
      sec.quote ? h('blockquote', { class: 'case-quote' }, ...inline(F(sec.quote))) : '',
      sec.chart ? (sec.chart.kind === 'bars' ? barsChart : sec.chart.kind ? lagChart : caseChart)(sec.chart, hist, onMissing) : '')),
    story.lessons?.length ? h('aside', { class: 'case-lessons', 'aria-label': 'What economists have learned' },
      h('p', { class: 'case-lessons-kicker' }, 'The economics behind it'),
      h('h3', {}, 'What economists have learned'),
      h('ol', {}, story.lessons.map((l) => h('li', {},
        h('p', { class: 'case-lesson-t' }, l.title),
        h('p', { class: 'case-lesson-b' }, ...inline(F(l.body))),
        h('p', { class: 'case-lesson-c' }, h('span', {}, 'Research: '), ...inline(l.cite)))))) : '',
    story.sources ? h('p', { class: 'case-sources' }, h('strong', {}, 'Sources and notes. '), F(story.sources)) : '');
}
