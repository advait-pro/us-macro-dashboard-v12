// The scroll story used by the overviews: steps of text on the left, one sticky chart on the right that changes
// with the step (on phones each step carries its own chart). A chapter is
// { kicker, title, body: [text], link: [href, label], chart: timeChart config | curve: {cats, series} | bars: barChart config | rows: [{label, v}] with rowFmt, chartTitle }
import { h, timeChart, legend, categoryChart } from './charts.js';
import { barChart, dotRows } from './bars.js';
import { fmt } from './data.js';

export function renderScroll(root, chs) {
  const graphic = h('div', { class: 'chart story-chart' });
  const gTitle = h('p', { class: 'story-chart-title' });
  const gLegend = h('div');
  const stage = h('div', { class: 'story-graphic' }, h('div', { class: 'story-card' }, gTitle, gLegend, graphic));
  // one function draws a chapter's chart into any card: the sticky one on wide screens, an inline one on phones
  const drawInto = (c, title, leg, box) => {
    // a fresh element for every chart, so an earlier chart's resize handler cannot redraw over this one
    const card = box;
    box = h('div', { class: 'chart', style: 'height:100%' });
    card.style.height = c.rows ? 'auto' : '';
    card.replaceChildren(box);
    title.textContent = c.chartTitle || (c.curve ? 'The Treasury curve now, and 3, 6 and 12 months ago' : c.kicker);
    if (c.curve) {
      leg.replaceChildren(legend(c.curve.series.map((s) => ({ name: s.name, color: s.color, dash: s.dash }))));
      categoryChart(box, { cats: c.curve.cats, series: c.curve.series, yFmt: (v) => `${v.toFixed(1)}%`, label: c.title });
    } else if (c.rows) {
      leg.replaceChildren();
      dotRows(box, { rows: c.rows, fmt: c.rowFmt, label: c.chartTitle, refs: c.rows.some((r) => r.v < 0) && c.rows.some((r) => r.v > 0) ? [{ v: 0, label: '' }] : [] });
    } else if (c.bars) {
      leg.replaceChildren(c.bars.series.length > 1 ? legend(c.bars.series.map((s) => ({ name: s.name, color: s.color, box: true }))) : '');
      barChart(box, { ...c.bars, label: c.title });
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
}
