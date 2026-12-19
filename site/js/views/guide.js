// Field guide: one idea at a time. Move the sliders to see how it works, then see the same idea in today's data.
import { h, categoryChart, timeChart, legend } from '../charts.js';
import { load, S, yoy, last, at, fmt } from '../data.js';
import { viewHead, panel, panels, seg, readingCell, note } from '../ui.js';

export const SUBS = [['curve', 'Yield curve'], ['futures', 'Futures curves'], ['real', 'Real yields'], ['inflation', 'Inflation maths'], ['debt', 'Debt dynamics'], ['liquidity', 'Liquidity']];

function slider(label, min, max, step, value, unit, onInput) {
  const out = h('span', { class: 'measured' });
  const show = (v) => { out.textContent = `${(+v).toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0)}${unit}`; };
  const inp = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  inp.addEventListener('input', () => { show(inp.value); onInput(+inp.value); });
  show(value);
  return { node: h('label', { class: 'slider' }, h('span', {}, label), inp, out), set: (v) => { inp.value = v; show(v); } };
}

function lesson(root, { title, idea, read, play, real }) {
  root.append(viewHead('Field guide', 'Six ideas that explain most of what moves on this site. Play with the sliders, then look at the real data.'));
  root.append(h('div', { class: 'lesson' },
    h('div', { class: 'lesson-text' }, h('h2', {}, title), ...idea.map((p) => h('p', {}, p)), h('p', { class: 'read' }, h('b', {}, 'How to read it: '), read)),
    h('div', { class: 'lesson-play' }, play)));
  if (real) root.append(h('div', { class: 'lesson-real' }, h('h3', {}, 'Now in the real data'), real));
}

const TEN = ['3M', '6M', '1Y', '2Y', '3Y', '5Y', '7Y', '10Y', '20Y', '30Y'];
const TY = [0.25, 0.5, 1, 2, 3, 5, 7, 10, 20, 30];
const TID = ['DGS3MO', 'DGS6MO', 'DGS1', 'DGS2', 'DGS3', 'DGS5', 'DGS7', 'DGS10', 'DGS20', 'DGS30'];

export async function render(root, params, { sub }) {
  let m, live = null;
  try { m = await load('macro.json'); } catch (e) { m = { series: {}, meta: {} }; }
  try { live = await load('live.json', { fresh: true }); } catch (e) { /* optional */ }
  const L = (id) => last(S(m, id));

  if (sub === 'curve') {
    // expectations theory plus a term premium
    let now = 4.1, end = 3.4, speed = 2, tp = 0.8;
    const p = panel('Your yield curve', 'toy model');
    const draw = () => {
      const path = (t) => end + (now - end) * Math.exp(-t / speed);
      const avg = (T) => { let s = 0; const n = 60; for (let i = 0; i < n; i++) s += path(((i + 0.5) / n) * T); return s / n; };
      const vals = Object.fromEntries(TEN.map((c, i) => [c, avg(TY[i]) + tp * (1 - Math.exp(-TY[i] / 7))]));
      categoryChart(p.body, { cats: TEN, series: [{ name: 'Yield', color: 'var(--color-accent)', values: vals, dots: true }], yFmt: (v) => `${v.toFixed(1)}%`, label: 'Toy yield curve' });
    };
    const ctl = h('div', { class: 'sliders' },
      slider('Policy rate today', 0, 8, 0.25, now, '%', (v) => { now = v; draw(); }).node,
      slider('Where markets think it settles', 0, 8, 0.25, end, '%', (v) => { end = v; draw(); }).node,
      slider('Years to get there', 0.5, 8, 0.5, speed, ' yrs', (v) => { speed = v; draw(); }).node,
      slider('Term premium (extra pay for lending long)', -0.5, 2, 0.1, tp, '%', (v) => { tp = v; draw(); }).node);
    const PRE = { norm: [2, 3.5, 1], inv: [5.4, 3.2, 0.2], flat: [4, 4, 0.1] };
    const presets = seg([['norm', 'Normal'], ['inv', 'Inverted'], ['flat', 'Flat']], '', (k) => {
      [now, end, tp] = PRE[k];
      const ins = ctl.querySelectorAll('input');
      [[0, now], [1, end], [3, tp]].forEach(([i, v]) => { ins[i].value = v; ins[i].dispatchEvent(new Event('input')); });
    }, 'Presets');
    const realP = panel('Treasury curve: latest close against a year earlier', 'Treasury, daily');
    const lastD = L('DGS10')?.[0];
    if (lastD) {
      const valsAt = (t) => Object.fromEntries(TEN.map((c, i) => [c, at(S(m, TID[i]), t)?.[1] ?? null]));
      setTimeout(() => categoryChart(realP.body, { cats: TEN, series: [{ name: 'Latest', color: 'var(--color-accent)', values: valsAt(lastD), dots: true }, { name: 'A year earlier', color: 'var(--series-ref)', values: valsAt(lastD - 365 * 864e5), dash: true }], yFmt: (v) => `${v.toFixed(1)}%`, label: 'Real curve' }), 0);
      realP.head.after(legend([{ name: fmt.date(lastD), color: 'var(--color-accent)' }, { name: 'a year earlier', color: 'var(--series-ref)', dash: true }]));
    }
    const s2 = (L('DGS10')?.[1] ?? 0) - (L('DGS2')?.[1] ?? 0);
    lesson(root, {
      title: 'Why long rates differ from short rates',
      idea: ['A 10-year yield is roughly the average policy rate investors expect over the next ten years, plus a term premium: extra pay for tying money up that long.',
        'When markets expect the Fed to cut, the curve bends down (inverted). When they expect steady or rising rates, or demand a bigger premium, it slopes up.'],
      read: 'Set today\'s rate above where it settles and the curve inverts. Raise the term premium and the long end lifts on its own.',
      play: [h('div', { class: 'controls' }, presets), ctl, panels(1, p.node)],
      real: [panels(1, realP.node), panels(2, readingCell({ label: '10-year minus 2-year', value: `${(s2 * 100).toFixed(0)} bp`, deltaText: s2 < 0 ? 'inverted' : 'upward sloping', when: 'latest close' }), readingCell({ label: 'Explore any date', value: h('a', { href: '#rates?s=yields' }, 'Rates tab'), when: 'curve explorer' }))],
    });
    setTimeout(draw, 0);
  }

  if (sub === 'futures') {
    let spot = 70, carry = 0.5, conv = 1.5;
    const p = panel('Your futures curve', 'toy model, $ per barrel');
    const cats = Array.from({ length: 12 }, (_, i) => `M${i + 1}`);
    const draw = () => {
      const vals = Object.fromEntries(cats.map((c, i) => [c, spot * Math.exp(((carry - conv) / 100) * (i + 1))]));
      categoryChart(p.body, { cats, series: [{ name: 'Futures price', color: 'var(--color-accent)', values: vals, dots: true }], yFmt: (v) => `$${v.toFixed(0)}`, label: 'Toy futures curve' });
      tag.textContent = carry > conv ? 'Contango: later months cost more, so storing oil pays.' : carry < conv ? 'Backwardation: oil now is worth more than oil later, a sign of a tight market.' : 'Flat: no reward for storing.';
    };
    const tag = h('p', { class: 'tag' });
    const real = [];
    const c = live?.curves?.wti?.points;
    if (c?.length) {
      const rp = panel('WTI futures curve now', 'NYMEX via Yahoo Finance');
      const cc = c.slice(0, 18).map((x) => x[0]);
      setTimeout(() => categoryChart(rp.body, { cats: cc, series: [{ name: 'WTI', color: 'var(--color-accent)', values: Object.fromEntries(c.slice(0, 18).map((x) => [x[0], x[1]])), dots: true }], catFmt: (l) => l.slice(2), yFmt: (v) => `$${v.toFixed(0)}`, label: 'WTI curve' }), 0);
      const spread = c[0][1] - c[Math.min(11, c.length - 1)][1];
      real.push(panels(1, rp.node), panels(2, readingCell({ label: 'Front month minus 12th month', value: fmt.usd(spread), deltaText: spread > 0 ? 'backwardation' : 'contango', when: 'live' }), readingCell({ label: 'Compare any date', value: h('a', { href: '#energy?s=curves' }, 'Energy tab'), when: 'futures explorer' })));
    }
    lesson(root, {
      title: 'Contango and backwardation',
      idea: ['A futures price is today\'s price adjusted for the cost of holding the commodity until delivery (storage and financing) minus the benefit of having it on hand now (the convenience yield).',
        'When supplies are tight, having oil now is worth a lot, so near months trade above later ones.'],
      read: 'Push the convenience yield above the cost of carry and the curve slopes down.',
      play: [h('div', { class: 'sliders' },
        slider('Spot price', 30, 130, 1, spot, ' $', (v) => { spot = v; draw(); }).node,
        slider('Cost of carry, % a month', 0, 3, 0.1, carry, '%', (v) => { carry = v; draw(); }).node,
        slider('Convenience yield, % a month', 0, 3, 0.1, conv, '%', (v) => { conv = v; draw(); }).node), tag, panels(1, p.node)],
      real,
    });
    setTimeout(draw, 0);
  }

  if (sub === 'real') {
    let nom = 4.5, be = 2.3;
    const out = h('div', { class: 'equation' });
    const draw = () => out.replaceChildren(h('span', {}, h('b', {}, `${nom.toFixed(2)}%`), h('small', {}, 'nominal 10-year')), h('span', { class: 'op' }, '−'),
      h('span', {}, h('b', {}, `${be.toFixed(2)}%`), h('small', {}, 'expected inflation')), h('span', { class: 'op' }, '='), h('span', { class: 'res' }, h('b', {}, `${(nom - be).toFixed(2)}%`), h('small', {}, 'real yield')));
    const rp = panel('The 10-year split into real yield and expected inflation', 'Treasury, Federal Reserve Bank of St. Louis');
    rp.head.after(legend([{ name: 'Nominal 10-year', color: 'var(--color-ink)' }, { name: 'Real (TIPS) yield', color: 'var(--series-1)' }, { name: 'Breakeven inflation', color: 'var(--color-accent)' }]));
    setTimeout(() => timeChart(rp.body, { series: [{ name: 'Nominal', color: 'var(--color-ink)', points: S(m, 'DGS10') }, { name: 'Real', color: 'var(--series-1)', points: S(m, 'DFII10') }, { name: 'Breakeven', color: 'var(--color-accent)', points: S(m, 'T10YIE') }], freq: 'd', yFmt: (v) => `${v.toFixed(1)}%`, zero: true, label: 'Real yields' }), 0);
    lesson(root, {
      title: 'Inside the 10-year yield',
      idea: ['A Treasury yield pays you for two things: a real return, and protection against expected inflation. Inflation-protected bonds (TIPS) show the real part; the gap to the ordinary bond is the market\'s inflation expectation, the breakeven.',
        'Rising real yields mean money is getting tighter. Rising breakevens mean markets fear inflation.'],
      read: 'Keep the nominal yield fixed and raise expected inflation: the real yield, the true cost of borrowing, falls.',
      play: [h('div', { class: 'sliders' }, slider('Nominal 10-year yield', 0, 8, 0.05, nom, '%', (v) => { nom = v; draw(); }).node, slider('Expected inflation', 0, 5, 0.05, be, '%', (v) => { be = v; draw(); }).node), out],
      real: [panels(3, readingCell({ label: 'Nominal 10-year', value: fmt.pct(L('DGS10')?.[1] ?? NaN, 2), when: fmt.date(L('DGS10')?.[0]) }), readingCell({ label: 'Real yield', value: fmt.pct(L('DFII10')?.[1] ?? NaN, 2), when: 'TIPS' }), readingCell({ label: 'Breakeven inflation', value: fmt.pct(L('T10YIE')?.[1] ?? NaN, 2), when: 'market expectation' })), panels(1, rp.node)],
    });
    draw();
  }

  if (sub === 'inflation') {
    let mom = 0.3, months = 12;
    const p = panel('Monthly price rises and the yearly rate', 'toy model');
    p.head.after(legend([{ name: 'Monthly change', color: 'var(--series-2)', box: true }, { name: 'Year over year', color: 'var(--color-accent)' }]));
    const draw = () => {
      const pts = [], yy = [];
      let lvl = 100; const hist = [];
      for (let i = 0; i < 24; i++) {
        const r = i < 24 - months ? 0.2 : mom;
        lvl *= 1 + r / 100; hist.push(lvl);
        const t = Date.UTC(2025, i, 1);
        pts.push([t, r]);
        if (i >= 12) yy.push([t, (hist[i] / hist[i - 12] - 1) * 100]);
      }
      timeChart(p.body, { series: [{ name: 'Monthly change', color: 'var(--series-2)', type: 'bar', points: pts }, { name: 'Year over year', color: 'var(--color-accent)', points: yy }], freq: 'm', yFmt: (v) => `${v.toFixed(1)}%`, zero: true, label: 'Inflation maths' });
      ann.textContent = `${mom.toFixed(1)}% a month is ${((Math.pow(1 + mom / 100, 12) - 1) * 100).toFixed(1)}% a year. The yearly rate takes ${months >= 12 ? 'a full year' : `${months} months and more`} to catch up, because it still holds the older, calmer months.`;
    };
    const ann = h('p', { class: 'tag' });
    const cpi = S(m, 'CPILFESL');
    const mm = cpi.slice(1).map(([t, v], i) => [t, (v / cpi[i][1] - 1) * 100]).slice(-24);
    const ann3 = mm.length >= 3 ? (Math.pow(mm.slice(-3).reduce((a, [, v]) => a * (1 + v / 100), 1), 4) - 1) * 100 : null;
    const rp = panel('Core CPI: monthly change and the yearly rate', 'BLS');
    setTimeout(() => timeChart(rp.body, { series: [{ name: 'Monthly change', color: 'var(--series-2)', type: 'bar', points: mm }, { name: 'Year over year', color: 'var(--color-accent)', points: yoy(cpi).slice(-24) }], freq: 'm', yFmt: (v) => `${v.toFixed(1)}%`, zero: true, label: 'Core CPI' }), 0);
    lesson(root, {
      title: 'Monthly prints and the yearly rate',
      idea: ['Headlines quote inflation over twelve months, but prices are measured monthly. A month of 0.3% is a 3.7% annual pace.',
        'Because the yearly rate keeps the last twelve months, it moves slowly: a hot or cold month from a year ago dropping out (a base effect) can move it even when this month is ordinary.'],
      read: 'Change the monthly pace and see how long the yearly line takes to follow.',
      play: [h('div', { class: 'sliders' }, slider('Monthly inflation', -0.2, 1, 0.05, mom, '%', (v) => { mom = v; draw(); }).node, slider('Months at that pace', 1, 12, 1, months, '', (v) => { months = v; draw(); }).node), ann, panels(1, p.node)],
      real: [panels(2, readingCell({ label: 'Core CPI, last month', value: mm.length ? `${mm[mm.length - 1][1].toFixed(2)}%` : 'n/a', when: mm.length ? fmt.month(mm[mm.length - 1][0]) : '' }), readingCell({ label: 'Core CPI, 3-month annualized', value: ann3 == null ? 'n/a' : `${ann3.toFixed(1)}%`, deltaText: `year over year ${fmt.pct(last(yoy(cpi))?.[1] ?? NaN, 1)}` })), panels(1, rp.node)],
    });
    setTimeout(draw, 0);
  }

  if (sub === 'debt') {
    const gdpY = last(S(m, 'GFDEGDQ188S'))?.[1] ?? 120;
    let d0 = Math.round(gdpY), r = 3.4, g = 4.0, pd = 3.0;
    const p = panel('Debt to GDP over the next 20 years', 'toy model');
    const draw = () => {
      const pts = []; let d = d0;
      for (let y = 0; y <= 20; y++) { pts.push([Date.UTC(2026 + y, 0, 1), d]); d = d * (1 + r / 100) / (1 + g / 100) + pd; }
      timeChart(p.body, { series: [{ name: 'Debt, % of GDP', color: 'var(--color-accent)', points: pts }], freq: 'y', yFmt: (v) => `${v.toFixed(0)}%`, label: 'Debt path' });
      const stable = ((g - r) / 100) * d0 / (1 + g / 100);
      tag.textContent = `With interest at ${r.toFixed(1)}% and growth at ${g.toFixed(1)}%, debt stays level only if the primary ${stable >= 0 ? 'deficit is under' : 'surplus is at least'} ${Math.abs(stable).toFixed(1)}% of GDP. You chose a primary deficit of ${pd.toFixed(1)}%.`;
    };
    const tag = h('p', { class: 'tag' });
    const ni = last(S(m, 'GDP'))?.[1];
    lesson(root, {
      title: 'Debt dynamics: interest rate against growth',
      idea: ['Debt relative to GDP grows with the interest paid on it and shrinks as the economy (nominal GDP) grows. On top comes the primary deficit: spending other than interest, minus revenue.',
        'When growth beats the interest rate, a country can run small deficits and still see debt fall as a share of GDP. When rates beat growth, debt snowballs.'],
      read: 'Set the interest rate above growth and watch the line bend up even with a small deficit.',
      play: [h('div', { class: 'sliders' },
        slider('Debt today, % of GDP', 40, 160, 1, d0, '%', (v) => { d0 = v; draw(); }).node,
        slider('Average interest rate on the debt', 0, 8, 0.1, r, '%', (v) => { r = v; draw(); }).node,
        slider('Nominal GDP growth', 0, 8, 0.1, g, '%', (v) => { g = v; draw(); }).node,
        slider('Primary deficit, % of GDP', -3, 8, 0.1, pd, '%', (v) => { pd = v; draw(); }).node), tag, panels(1, p.node)],
      real: [panels(3, readingCell({ label: 'Federal debt to GDP', value: `${gdpY.toFixed(0)}%`, when: fmt.date(last(S(m, 'GFDEGDQ188S'))?.[0]) }), readingCell({ label: 'Nominal GDP, $ trillions', value: ni ? fmt.tn(ni / 1000, 1) : 'n/a', deltaText: `growth ${fmt.pct(last(yoy(S(m, 'GDP')))?.[1] ?? NaN, 1)} a year`, when: 'annual rate' }), readingCell({ label: 'See the budget', value: h('a', { href: '#fiscal?s=budget' }, 'Fiscal tab'), when: 'deficits and debt' }))],
    });
    setTimeout(draw, 0);
  }

  if (sub === 'liquidity') {
    const w = (L('WALCL')?.[1] ?? 6.6e6) / 1e6, tga = (L('WTREGEN')?.[1] ?? 0.8e6) / 1e6, rrp = (L('RRPONTSYD')?.[1] ?? 100) / 1000;
    let bs = +w.toFixed(1), t = +tga.toFixed(2), rp = +rrp.toFixed(2);
    const out = h('div', { class: 'equation' });
    const draw = () => out.replaceChildren(h('span', {}, h('b', {}, `$${bs.toFixed(1)}T`), h('small', {}, 'Fed balance sheet')), h('span', { class: 'op' }, '−'),
      h('span', {}, h('b', {}, `$${t.toFixed(2)}T`), h('small', {}, 'Treasury cash')), h('span', { class: 'op' }, '−'), h('span', {}, h('b', {}, `$${rp.toFixed(2)}T`), h('small', {}, 'reverse repo')),
      h('span', { class: 'op' }, '='), h('span', { class: 'res' }, h('b', {}, `$${(bs - t - rp).toFixed(2)}T`), h('small', {}, 'net liquidity')));
    lesson(root, {
      title: 'Net liquidity',
      idea: ['When the Fed buys bonds it creates money that sits in the banking system. Two things drain it again: cash the Treasury parks at the Fed (its "TGA" account) and cash money funds park at the Fed overnight (reverse repo).',
        'Net liquidity is what is left. Markets tend to do better when it rises.'],
      read: 'A Treasury that rebuilds its cash after a debt-ceiling fight pulls money out of markets, even if the Fed does nothing.',
      play: [h('div', { class: 'sliders' },
        slider('Fed balance sheet, $T', 3, 10, 0.1, bs, '', (v) => { bs = v; draw(); }).node,
        slider('Treasury cash at the Fed, $T', 0, 1.5, 0.01, t, '', (v) => { t = v; draw(); }).node,
        slider('Reverse repo, $T', 0, 2.5, 0.01, rp, '', (v) => { rp = v; draw(); }).node), out,
        h('p', { class: 'note' }, 'Sliders start at the latest real values.')],
      real: [panels(2, readingCell({ label: 'Net liquidity now', value: `$${(w - tga - rrp).toFixed(2)}T`, when: 'latest weekly and daily data' }), readingCell({ label: 'In the context of four years', value: h('a', { href: '#liquidity' }, 'Liquidity tab'), when: 'with percentile ranking' }))],
    });
    draw();
  }
  root.append(note('Toy models simplify on purpose. The real-data panels use the same series as the rest of the site.'));
}
