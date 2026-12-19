// Field guide: one idea at a time. Move the sliders to see how it works, then see the same idea in today's data.
import { h, categoryChart, timeChart, legend } from '../charts.js';
import { load, S, yoy, last, at, fmt } from '../data.js';
import { viewHead, panel, panels, seg, readingCell, note, table } from '../ui.js';
import { curveMove } from './overview.js';
import { netLiquidity } from './liquidity.js';

export const SUBS = [['curve', 'Yield curve'], ['moves', 'Curve moves'], ['bonds', 'Bond maths'], ['real', 'Real yields'], ['credit', 'Credit spreads'], ['taylor', 'Taylor rule'], ['inflation', 'Inflation maths'], ['recession', 'Recession signals'], ['futures', 'Futures curves'], ['debt', 'Debt dynamics'], ['liquidity', 'Liquidity']];

function slider(label, min, max, step, value, unit, onInput) {
  const out = h('span', { class: 'measured' });
  const show = (v) => { out.textContent = `${(+v).toFixed(step < 1 ? (step < 0.1 ? 2 : 1) : 0)}${unit}`; };
  const inp = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  inp.addEventListener('input', () => { show(inp.value); onInput(+inp.value); });
  show(value);
  return { node: h('label', { class: 'slider' }, h('span', {}, label), inp, out), set: (v) => { inp.value = v; show(v); } };
}

function lesson(root, { title, idea, read, play, real }) {
  root.append(viewHead('Field guide', 'Eleven ideas that explain most of what moves on this site. Play with the sliders, then look at the real data.'));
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
  let fis = null;
  try { fis = await load('fiscal.json'); } catch (e) { /* optional: weekly Treasury cash is used instead */ }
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
      const spread = c[0][1] - c[Math.min(12, c.length - 1)][1]; // the contract a year after the front month, as in the overview story
      real.push(panels(1, rp.node), panels(2, readingCell({ label: 'Front month minus a year later', value: fmt.usd(spread), deltaText: spread > 0 ? 'backwardation' : 'contango', when: 'live' }), readingCell({ label: 'Compare any date', value: h('a', { href: '#energy?s=curves' }, 'Energy tab'), when: 'futures explorer' })));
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
      real: (() => { // all three on the same day, so nominal = real + breakeven holds on screen
        const day = Math.min(...['DGS10', 'DFII10', 'T10YIE'].map((k) => L(k)?.[0] ?? 0));
        const on = (k) => at(S(m, k), day)?.[1] ?? NaN;
        return [panels(3, readingCell({ label: 'Nominal 10-year', value: fmt.pct(on('DGS10'), 2), when: fmt.date(day) }), readingCell({ label: 'Real yield', value: fmt.pct(on('DFII10'), 2), when: `TIPS, ${fmt.date(day)}` }), readingCell({ label: 'Breakeven inflation', value: fmt.pct(on('T10YIE'), 2), when: `nominal minus real, ${fmt.date(day)}` })), panels(1, rp.node)];
      })(),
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
      real: [panels(3, readingCell({ label: 'Federal debt to GDP', value: `${gdpY.toFixed(0)}%`, when: fmt.quarter(last(S(m, 'GFDEGDQ188S'))?.[0]) }), readingCell({ label: 'Nominal GDP, $ trillions', value: ni ? fmt.tn(ni / 1000, 1) : 'n/a', deltaText: `growth ${fmt.pct(last(yoy(S(m, 'GDP')))?.[1] ?? NaN, 1)} a year`, when: 'annual rate' }), readingCell({ label: 'See the budget', value: h('a', { href: '#fiscal?s=budget' }, 'Fiscal tab'), when: 'deficits and debt' }))],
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
      real: [panels(2, (() => { const nl = last(netLiquidity(m, fis).nl); return readingCell({ label: 'Net liquidity now', value: nl ? `$${nl[1].toFixed(2)}T` : `$${(w - tga - rrp).toFixed(2)}T`, when: nl ? `${fmt.date(nl[0])}, same as the Liquidity tab` : 'latest weekly and daily data' }); })(), readingCell({ label: 'In the context of four years', value: h('a', { href: '#liquidity' }, 'Liquidity tab'), when: 'with percentile ranking' }))],
    });
    draw();
  }

  if (sub === 'moves') {
    // bear/bull, flattening/steepening from two numbers
    let d2 = 50, d10 = 20;
    const base = { '3M': 4.0, '6M': 4.0, '1Y': 3.9, '2Y': 3.8, '3Y': 3.8, '5Y': 3.9, '7Y': 4.0, '10Y': 4.2, '20Y': 4.5, '30Y': 4.5 };
    const p = panel('Before and after', 'toy model');
    const lab = h('p', { class: 'move-label' });
    const draw = () => {
      // spread each change along the curve: short end follows the 2-year, long end the 10-year
      const w = (y) => Math.min(1, Math.max(0, (Math.log(y) - Math.log(2)) / (Math.log(10) - Math.log(2))));
      const after = Object.fromEntries(TEN.map((c, i) => [c, base[c] + ((1 - w(TY[i])) * d2 + w(TY[i]) * d10) / 100]));
      categoryChart(p.body, { cats: TEN, series: [{ name: 'Before', color: 'var(--series-ref)', values: base, dash: true }, { name: 'After', color: 'var(--color-accent)', values: after, dots: true }], yFmt: (v) => `${v.toFixed(1)}%`, label: 'Curve move' });
      const k = curveMove(d2, d10);
      lab.replaceChildren(h('b', {}, k.name.charAt(0).toUpperCase() + k.name.slice(1)), k.why ? `: ${k.why}.` : '.');
    };
    const ctl = h('div', { class: 'sliders' },
      slider('Change in the 2-year', -150, 150, 5, d2, ' bp', (v) => { d2 = v; draw(); }).node,
      slider('Change in the 10-year', -150, 150, 5, d10, ' bp', (v) => { d10 = v; draw(); }).node);
    p.head.after(legend([{ name: 'Before', color: 'var(--series-ref)', dash: true }, { name: 'After', color: 'var(--color-accent)' }]));
    const rows = [];
    const lastD = L('DGS10')?.[0];
    if (lastD) for (const [mo, name] of [[1, '1 month'], [3, '3 months'], [6, '6 months'], [12, '1 year'], [24, '2 years']]) {
      const d = new Date(lastD); d.setUTCMonth(d.getUTCMonth() - mo);
      const a2 = at(S(m, 'DGS2'), d.getTime())?.[1], a10 = at(S(m, 'DGS10'), d.getTime())?.[1];
      if (a2 == null || a10 == null) continue;
      const c2 = (L('DGS2')[1] - a2) * 100, c10 = (L('DGS10')[1] - a10) * 100;
      rows.push({ name, c2, c10, k: curveMove(c2, c10).name });
    }
    lesson(root, {
      title: 'Bear, bull, flattening, steepening',
      idea: ['Traders describe a move in the curve with two words. Bear or bull is about the level: in a bear move yields rise and bond prices fall; in a bull move yields fall.',
        'Flattening or steepening is about the gap between long and short yields. A bear flattener, with short yields rising most, usually means the Fed is tightening. A bull steepener, with short yields falling most, usually means cuts are coming.'],
      read: 'Push the 2-year up more than the 10-year and you get a bear flattener. Pull the 2-year down more than the 10-year and you get a bull steepener.',
      play: [ctl, lab, panels(1, p.node)],
      real: rows.length ? [table([
        { label: 'Over the last', get: (r) => r.name },
        { label: '2-year', num: true, get: (r) => `${fmt.signed(r.c2, 0)} bp` },
        { label: '10-year', num: true, get: (r) => `${fmt.signed(r.c10, 0)} bp` },
        { label: 'What kind of move', get: (r) => r.k }], rows)] : null,
    });
    setTimeout(draw, 0);
  }

  if (sub === 'bonds') {
    // price of a bond when its yield changes: exact, and the duration shortcut
    let y0 = 4.5, dy = 100, mat = 10;
    const price = (y, c, n) => { let pv = 0; for (let t = 1; t <= n * 2; t++) pv += (c / 2) / Math.pow(1 + y / 200, t); return pv + 100 / Math.pow(1 + y / 200, n * 2); };
    const out = h('div', { class: 'equation' });
    const draw = () => {
      const c = y0, p0 = price(y0, c, mat), p1 = price(y0 + dy / 100, c, mat);
      const dur = (price(y0 - 0.01, c, mat) - price(y0 + 0.01, c, mat)) / (2 * p0 * 0.0001);
      out.replaceChildren(h('span', {}, h('b', {}, `${dy >= 0 ? '+' : ''}${dy} bp`), h('small', {}, 'yield change')), h('span', { class: 'op' }, '×'),
        h('span', {}, h('b', {}, dur.toFixed(1)), h('small', {}, 'duration, years')), h('span', { class: 'op' }, '≈'),
        h('span', { class: 'res' }, h('b', {}, `${((p1 / p0 - 1) * 100).toFixed(1)}%`), h('small', {}, `price change (exact; shortcut says ${(-dur * dy / 100).toFixed(1)}%)`)));
    };
    const ctl = h('div', { class: 'sliders' },
      slider('Yield today (and coupon)', 0.5, 8, 0.25, y0, '%', (v) => { y0 = v; draw(); }).node,
      slider('Change in yield', -300, 300, 25, dy, ' bp', (v) => { dy = v; draw(); }).node,
      slider('Years to maturity', 1, 30, 1, mat, ' yrs', (v) => { mat = v; draw(); }).node);
    const d10 = S(m, 'DGS10'), l10 = last(d10);
    const a10 = l10 ? at(d10, l10[0] - 365 * 864e5) : null;
    const realMove = l10 && a10 ? (price(l10[1], a10[1], 9) / price(a10[1], a10[1], 10) - 1) * 100 : null;
    lesson(root, {
      title: 'Why bond prices fall when yields rise',
      idea: ['A bond pays fixed amounts. If new bonds pay more, the old one is worth less, so its price falls until its yield matches the market.',
        'Duration, measured in years, says how much: a bond with a duration of 8 loses about 8% when yields rise by one percentage point. Longer bonds have longer durations, so they swing more.'],
      read: 'Raise the maturity and the same change in yield moves the price much more. That is why 30-year bonds are far riskier than 2-year notes.',
      play: [ctl, out],
      real: realMove != null ? [panels(2,
        readingCell({ label: '10-year Treasury yield, change over a year', value: `${fmt.signed((l10[1] - a10[1]) * 100, 0)} bp`, when: `${fmt.pct(a10[1], 2)} to ${fmt.pct(l10[1], 2)}` }),
        readingCell({ label: 'What it did to a 10-year bond bought a year ago', value: `${fmt.signed(realMove, 1)}%`, deltaText: `price change; plus ${fmt.pct(a10[1], 2)} of interest`, when: 'approximate, before costs' }))] : null,
    });
    draw();
  }

  if (sub === 'credit') {
    // spread = expected loss plus a risk premium
    let pd = 3, rec = 40, prem = 1.5;
    const out = h('div', { class: 'equation' });
    const draw = () => out.replaceChildren(h('span', {}, h('b', {}, `${pd.toFixed(1)}%`), h('small', {}, 'defaults a year')), h('span', { class: 'op' }, '×'),
      h('span', {}, h('b', {}, `${(100 - rec).toFixed(0)}%`), h('small', {}, 'lost in a default')), h('span', { class: 'op' }, '+'),
      h('span', {}, h('b', {}, `${prem.toFixed(1)}%`), h('small', {}, 'pay for bearing risk')), h('span', { class: 'op' }, '='),
      h('span', { class: 'res' }, h('b', {}, `${Math.round((pd * (100 - rec) / 100 + prem) * 100)} bp`), h('small', {}, 'credit spread')));
    const ctl = h('div', { class: 'sliders' },
      slider('Share of companies defaulting each year', 0, 12, 0.5, pd, '%', (v) => { pd = v; draw(); }).node,
      slider('Recovery in a default', 0, 80, 5, rec, '%', (v) => { rec = v; draw(); }).node,
      slider('Risk premium', 0, 5, 0.1, prem, '%', (v) => { prem = v; draw(); }).node);
    const hy = last(S(m, 'BAMLH0A0HYM2')), ig = last(S(m, 'BAMLC0A0CM'));
    const realP = panel('High-yield and investment-grade spreads', 'ICE BofA, last three years');
    realP.head.after(legend([{ name: 'High yield', color: 'var(--series-1)' }, { name: 'Investment grade', color: 'var(--series-3)' }]));
    setTimeout(() => timeChart(realP.body, { series: [{ name: 'High yield', color: 'var(--series-1)', points: S(m, 'BAMLH0A0HYM2', 100) }, { name: 'Investment grade', color: 'var(--series-3)', points: S(m, 'BAMLC0A0CM', 100) }], yFmt: (v) => `${v.toFixed(0)} bp`, freq: 'd', label: 'Credit spreads' }), 0);
    lesson(root, {
      title: 'What a credit spread pays for',
      idea: ['A company bond yields more than a Treasury of the same length. The gap, the spread, pays for the defaults lenders expect to suffer, plus a premium for living with the risk.',
        'Spreads widen fast when investors fear a downturn and narrow when they feel safe, so they are one of the quickest reads on how markets see the economy.'],
      read: 'At 40% recovery, a 4% default rate already costs 240 bp. When the high-yield spread is below that, investors are paying little for the risk.',
      play: [ctl, out],
      real: [panels(1, realP.node), hy ? panels(2,
        readingCell({ label: 'High-yield spread', value: `${(hy[1] * 100).toFixed(0)} bp`, deltaText: `implies about ${(hy[1] / 0.6).toFixed(1)}% defaults a year with no risk premium`, when: fmt.date(hy[0]) }),
        readingCell({ label: 'Investment-grade spread', value: `${((ig?.[1] ?? 0) * 100).toFixed(0)} bp`, when: ig ? fmt.date(ig[0]) : '' })) : null],
    });
    draw();
  }

  if (sub === 'taylor') {
    // Taylor (1993) with an Okun's-law output gap; neutral rates from the Fed's own longer-run projections
    let sep = null;
    try { sep = await load('sep.json'); } catch (e) { /* optional */ }
    const lm = sep?.meetings?.[sep.meetings.length - 1]?.table;
    const lr = (k) => { const t = lm?.[k]; if (!t) return null; const i = t.years.findIndex((y) => /longer/i.test(y)); return i >= 0 ? t.median[i] : null; };
    const ffrLR = lr('ffr') ?? 3.0, uStar = lr('unemp') ?? 4.2, rStar = ffrLR - 2;
    const piNow = last(yoy(S(m, 'PCEPILFE')))?.[1] ?? 2.5, uNow = L('UNRATE')?.[1] ?? 4.2;
    let pi = +piNow.toFixed(1), u = +uNow.toFixed(1), rs = +rStar.toFixed(2);
    const rule = (pi_, u_, rs_) => rs_ + pi_ + 0.5 * (pi_ - 2) + 0.5 * (-2 * (u_ - uStar));
    const out = h('div', { class: 'equation' });
    const draw = () => out.replaceChildren(h('span', {}, h('b', {}, `${rs.toFixed(1)}%`), h('small', {}, 'neutral real rate')), h('span', { class: 'op' }, '+'),
      h('span', {}, h('b', {}, `${pi.toFixed(1)}%`), h('small', {}, 'inflation')), h('span', { class: 'op' }, '+'),
      h('span', {}, h('b', {}, `${(0.5 * (pi - 2)).toFixed(2)}`), h('small', {}, 'half the inflation gap')), h('span', { class: 'op' }, '+'),
      h('span', {}, h('b', {}, `${(-(u - uStar)).toFixed(2)}`), h('small', {}, 'slack, from unemployment')), h('span', { class: 'op' }, '='),
      h('span', { class: 'res' }, h('b', {}, `${rule(pi, u, rs).toFixed(2)}%`), h('small', {}, 'policy rate the rule suggests')));
    const ctl = h('div', { class: 'sliders' },
      slider('Core inflation', 0, 8, 0.1, pi, '%', (v) => { pi = v; draw(); }).node,
      slider('Unemployment rate', 3, 10, 0.1, u, '%', (v) => { u = v; draw(); }).node,
      slider('Neutral real rate', 0, 3, 0.25, rs, '%', (v) => { rs = v; draw(); }).node);
    const cp = yoy(S(m, 'PCEPILFE')), ur = S(m, 'UNRATE');
    const implied = cp.map(([t, v]) => { const uu = at(ur, t); return uu && Math.abs(uu[0] - t) < 40 * 864e5 ? [t, rule(v, uu[1], rStar)] : null; }).filter(Boolean);
    const tu = S(m, 'DFEDTARU'), tl = S(m, 'DFEDTARL');
    const mid = tu.filter((_, i) => i % 5 === 0).map(([t, v]) => [t, v - 0.125]);
    const realP = panel('The Taylor rule against the actual policy rate', 'BEA, BLS, Federal Reserve');
    realP.head.after(legend([{ name: 'Taylor rule', color: 'var(--color-accent)' }, { name: 'Fed funds, middle of target range', color: 'var(--series-1)' }]));
    setTimeout(() => timeChart(realP.body, { series: [{ name: 'Taylor rule', color: 'var(--color-accent)', points: implied }, { name: 'Fed funds', color: 'var(--series-1)', points: mid }], yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => `${v.toFixed(2)}%`, freq: 'm', zero: true, label: 'Taylor rule' }), 0);
    const nowRule = rule(piNow, uNow, rStar), nowMid = (last(tu)?.[1] ?? 0) - 0.125;
    void tl;
    lesson(root, {
      title: 'Where the Fed "should" set rates',
      idea: ['John Taylor\'s 1993 rule of thumb: start from a neutral rate, add inflation, then lean against it. Raise rates by half a point for every point inflation is above 2%, and cut when unemployment is above its sustainable level.',
        'The Fed does not follow it mechanically, but when the actual rate sits far from the rule, markets ask why.'],
      read: `The neutral rates here come from the Fed's own longer-run projections: ${ffrLR.toFixed(2)}% for the policy rate and ${uStar.toFixed(1)}% for unemployment. Sliders start at today's values.`,
      play: [ctl, out],
      real: [panels(1, realP.node), panels(2,
        readingCell({ label: 'Taylor rule today', value: `${nowRule.toFixed(2)}%`, deltaText: `core PCE ${fmt.pct(piNow)}, unemployment ${fmt.pct(uNow)}`, when: 'latest monthly data' }),
        readingCell({ label: 'Actual policy rate (middle of range)', value: `${nowMid.toFixed(2)}%`, deltaText: `${Math.abs(nowRule - nowMid).toFixed(2)} points ${nowMid < nowRule ? 'below' : 'above'} the rule`, when: 'today' }))],
    });
    draw();
  }

  if (sub === 'recession') {
    // the Sahm rule from a path of unemployment
    let low = 4.0, rise = 0.3;
    const out = h('div', { class: 'equation' });
    const draw = () => out.replaceChildren(h('span', {}, h('b', {}, `${(low + rise).toFixed(1)}%`), h('small', {}, '3-month average unemployment')), h('span', { class: 'op' }, '−'),
      h('span', {}, h('b', {}, `${low.toFixed(1)}%`), h('small', {}, 'lowest 3-month average of the past year')), h('span', { class: 'op' }, '='),
      h('span', { class: `res${rise >= 0.5 ? ' warn' : ''}` }, h('b', {}, rise.toFixed(2)), h('small', {}, rise >= 0.5 ? 'triggered: recession likely under way' : 'below the 0.50 trigger')));
    const ctl = h('div', { class: 'sliders' },
      slider('Lowest unemployment of the past year', 3, 8, 0.1, low, '%', (v) => { low = v; draw(); }).node,
      slider('Rise since then', 0, 2, 0.05, rise, ' pts', (v) => { rise = v; draw(); }).node);
    const d10 = S(m, 'DGS10'), d3 = S(m, 'DGS3MO');
    const slope = d10.filter((_, i) => i % 5 === 0).map(([t, v]) => { const b = at(d3, t); return b ? [t, (v - b[1]) * 100] : null; }).filter(Boolean);
    const sahmP = panel('Sahm rule indicator', 'Federal Reserve Bank of St. Louis; trigger at 0.50');
    const slopeP = panel('10-year minus 3-month Treasury', 'Treasury; below zero has preceded recessions');
    setTimeout(() => {
      timeChart(sahmP.body, { series: [{ name: 'Sahm rule', color: 'var(--series-1)', points: S(m, 'SAHMREALTIME') }, { name: 'Trigger', color: 'var(--color-accent)', dash: true, points: S(m, 'SAHMREALTIME').map(([t]) => [t, 0.5]) }], yFmt: (v) => v.toFixed(1), freq: 'm', label: 'Sahm rule' });
      timeChart(slopeP.body, { series: [{ name: '10y minus 3m', color: 'var(--series-1)', points: slope }], yFmt: (v) => `${v.toFixed(0)} bp`, freq: 'd', zero: true, label: 'Curve slope' });
    }, 0);
    const sahm = L('SAHMREALTIME'), sl = last(slope);
    lesson(root, {
      title: 'Spotting a recession early',
      idea: ['Recessions are declared long after they start. Claudia Sahm\'s rule spots them from the jobless rate: when the three-month average rises half a point above its low of the past year, a recession has almost always begun.',
        'An inverted curve, with the 10-year below 3-month bills, has come before every recession since the 1960s, though the lag can be more than a year and there have been false alarms.'],
      read: 'Move the rise past 0.50 and the rule triggers. It is designed to be late but rarely wrong; the curve is early but noisier.',
      play: [ctl, out],
      real: [panels(2, sahmP.node, slopeP.node), panels(2,
        readingCell({ label: 'Sahm rule now', value: sahm ? fmt.signed(sahm[1], 2) : 'n/a', deltaText: sahm ? (sahm[1] >= 0.5 ? 'triggered' : `${(0.5 - sahm[1]).toFixed(2)} below the trigger`) : '', when: sahm ? fmt.month(sahm[0]) : '' }),
        readingCell({ label: '10-year minus 3-month now', value: sl ? `${sl[1].toFixed(0)} bp` : 'n/a', deltaText: sl ? (sl[1] < 0 ? 'inverted' : 'not inverted') : '', when: sl ? fmt.date(sl[0]) : '' }))],
    });
    draw();
  }
  root.append(note('Toy models simplify on purpose. The real-data panels use the same series as the rest of the site.'));
}
