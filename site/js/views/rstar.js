// Global markets, Neutral rate (r*): each central bank's own estimate, how it has moved, and the stance of policy today.
import { h, el, niceTicks, scrub, legend } from '../charts.js';
import { load, T, fmt } from '../data.js';
import { section, failed, note, seg, select, control, panel, panels, table, readingCell } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid } from './grid.js';

const ORDER = ['US', 'XM', 'GB', 'JP', 'IN', 'CA', 'AU', 'NZ', 'CH', 'SE', 'NO', 'KR', 'BR', 'MX', 'ZA'];
const WORD = { '-1': 'Accommodative', 0: 'In the neutral range', 1: 'Restrictive' };
const TONE = { '-1': C.s1, 0: 'var(--color-muted)', 1: C.accent };
const num = (v, d = 2) => `${v < 0 ? '−' : ''}${String(+Math.abs(v).toFixed(d))}`;
const pc = (v, d = 2) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const span = (r) => (!r ? '–' : r.lo != null ? `${num(r.lo)}% to ${num(r.hi)}%` : `about ${num(r.mid)}%`);
const mon = (s) => fmt.month(T(s));
const when = (e) => e.day || mon(e.d);
const out = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener' }, text);

function onResize(box, draw) {
  let w = 0;
  new ResizeObserver(() => { if (Math.abs(box.clientWidth - w) > 2) { w = box.clientWidth; draw(); } }).observe(box);
}

// ---- where each bank stands: a bar for the neutral range, a dot for the rate today
function standings(box, rows, { bar, dot, gap, st, label, narrowTo }) {
  box.classList.add('rs-chart');
  const draw = () => {
    const W = box.clientWidth || 700, small = W < 560, RH = small ? 46 : 36;
    const m = { l: small ? 8 : 128, r: small ? 12 : 196, t: 8, b: 30 }, H = m.t + rows.length * RH + m.b;
    const vals = rows.flatMap((r) => [dot(r), bar(r).lo ?? bar(r).mid, bar(r).hi ?? bar(r).mid]);
    const ticks = niceTicks(Math.min(...vals, 0) - 0.3, Math.max(...vals) + 0.3, small ? 6 : 10);
    const lo = Math.min(...vals, ticks[0]) - 0.2, hi = Math.max(...vals, ticks[ticks.length - 1]) + 0.2;
    const X = (v) => m.l + ((v - lo) / (hi - lo)) * (W - m.l - m.r);
    box.style.height = `${H}px`;
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': label });
    for (const t of ticks) {
      el('line', { x1: X(t), x2: X(t), y1: m.t, y2: H - m.b, class: t === 0 ? 'rs-zero' : 'rs-grid' }, svg);
      el('text', { x: X(t), y: H - 10, 'text-anchor': 'middle', class: 'rs-tick' }, svg).textContent = `${num(t)}%`;
    }
    rows.forEach((r, i) => {
      const top = m.t + i * RH, y = top + (small ? 32 : RH / 2), b = bar(r), v = dot(r), s = st(r), g = el('g', { class: 'rs-row' }, svg);
      el('rect', { x: 0, y: top, width: W, height: RH, class: 'rs-hit' }, g);
      if (i) el('line', { x1: 0, x2: W, y1: top, y2: top, class: 'rs-rule' }, g);
      el('text', { x: small ? m.l : m.l - 14, y: small ? top + 15 : y + 4, 'text-anchor': small ? 'start' : 'end', class: 'rs-name' }, g).textContent = r.name;
      const a = b.lo ?? b.mid, z = b.hi ?? b.mid;
      if (s) el('line', { x1: X(s > 0 ? z : a), x2: X(v), y1: y, y2: y, style: `stroke:${TONE[s]}`, class: 'rs-link' }, g);
      if (b.lo != null) el('rect', { x: X(a), y: y - 7, width: Math.max(4, X(z) - X(a)), height: 14, rx: 7, class: 'rs-range' }, g);
      if (b.mid != null) el('rect', { x: X(b.mid) - 1.5, y: y - 9, width: 3, height: 18, rx: 1.5, class: 'rs-mid' }, g);
      el('circle', { cx: X(v), cy: y, r: 6.5, style: `fill:${TONE[s]}`, class: 'rs-dot' }, g);
      const says = s ? `${WORD[s]}, by ${Math.abs(gap(r)).toFixed(1)} pts` : WORD[0];
      el('text', { x: small ? W - m.r : W - m.r + 18, y: small ? top + 15 : y + 4, 'text-anchor': small ? 'end' : 'start', class: 'rs-says', style: `fill:${TONE[s]}` }, g).textContent = says;
      el('title', {}, g).textContent = `${r.name}: ${narrowTo} ${pc(v)}; neutral ${span(b)}. ${says}.`;
    });
    box.replaceChildren(svg);
  };
  draw(); onResize(box, draw);
}

// the estimates as steps: each holds until the next one is published; estimates made later for a past date stand alone
function stepsOf(b, end) {
  const live = b.est.filter((e) => !e.back);
  return live.map((e, i) => ({ e, t0: T(e.d), t1: i + 1 < live.length ? T(live[i + 1].d) : end }));
}

// ---- one bank over time: its r* as a band, the real policy rate as a line
function bankChart(box, b, { from, extra }) {
  box.classList.add('rs-chart');
  const end = Math.max(Date.now(), T(b.inflAt));
  const draw = () => {
    const W = box.clientWidth || 700, H = box.clientHeight || 380, m = { l: 44, r: 14, t: 12, b: 26 };
    const line = b.real.map(([d, v]) => [T(d), v]).filter(([t]) => t >= from), steps = stepsOf(b, end).filter((s) => s.t1 >= from), old = b.est.filter((e) => e.back && T(e.d) >= from);
    const ex = (extra || []).filter(([d]) => T(d) >= from);
    const vals = [...line.map((p) => p[1]), ...steps.flatMap(({ e }) => [e.r.lo ?? e.r.mid, e.r.hi ?? e.r.mid]), ...old.flatMap((e) => [e.r.lo, e.r.hi]), ...ex.flatMap((x) => [x[1], x[2]]), 0];
    const ticks = niceTicks(Math.min(...vals) - 0.3, Math.max(...vals) + 0.3, 7);
    const lo = Math.min(...vals, ticks[0]) - 0.1, hi = Math.max(...vals, ticks[ticks.length - 1]) + 0.1;
    const X = (t) => m.l + ((t - from) / (end - from)) * (W - m.l - m.r), Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${b.name}: the central bank's r* and the policy rate after inflation` });
    for (const t of ticks) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'rs-zero' : 'rs-grid' }, svg);
      el('text', { x: m.l - 6, y: Y(t) + 4, 'text-anchor': 'end', class: 'rs-tick' }, svg).textContent = `${num(t)}%`;
    }
    const y0 = new Date(from).getUTCFullYear(), y1 = new Date(end).getUTCFullYear(), every = Math.ceil((y1 - y0) / Math.max(3, Math.floor(W / 80)));
    for (let y = y0; y <= y1; y++) if (y % every === 0 && Date.UTC(y, 0, 1) >= from) el('text', { x: X(Date.UTC(y, 0, 1)), y: H - 7, 'text-anchor': 'middle', class: 'rs-tick' }, svg).textContent = y;
    if (ex.length) el('path', { d: `M${ex.map((x) => `${X(T(x[0])).toFixed(1)},${Y(x[2]).toFixed(1)}`).join('L')}L${[...ex].reverse().map((x) => `${X(T(x[0])).toFixed(1)},${Y(x[1]).toFixed(1)}`).join('L')}Z`, class: 'rs-suite' }, svg);
    for (const { e, t0, t1 } of steps) {
      const a = Math.min(Math.max(t0, from), end), w = Math.max(3, X(t1) - X(a));
      if (e.r.lo != null) el('rect', { x: X(a), y: Y(e.r.hi), width: w, height: Math.max(3, Y(e.r.lo) - Y(e.r.hi)), class: 'rs-band' }, svg);
      if (e.r.mid != null) el('line', { x1: X(a), x2: X(a) + w, y1: Y(e.r.mid), y2: Y(e.r.mid), class: 'rs-midline' }, svg);
    }
    for (const e of old) el('rect', { x: X(T(e.d)) - 5, y: Y(e.r.hi), width: 10, height: Y(e.r.lo) - Y(e.r.hi), rx: 5, class: 'rs-band' }, svg);
    if (line.length) {
      line.push([Math.max(Date.now(), T(b.inflAt)), b.realNow]); // today: the rate now, less the latest inflation
      el('path', { d: `M${line.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join('L')}`, class: 'rs-line' }, svg);
      const [t, v] = line[line.length - 1];
      el('circle', { cx: X(t), cy: Y(v), r: 5, class: 'rs-dot', style: `fill:${C.accent}` }, svg);
    }
    const rule = el('line', { y1: m.t, y2: H - m.b, class: 'rs-hover', visibility: 'hidden' }, svg);
    const tip = h('div', { class: 'tooltip', hidden: true });
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
    scrub(hit, (ev) => {
      const r = svg.getBoundingClientRect(), t = from + (((ev.clientX - r.left) - m.l) / (W - m.l - m.r)) * (end - from);
      if (!line.length) return;
      const p = line.reduce((a, q) => (Math.abs(q[0] - t) < Math.abs(a[0] - t) ? q : a)), now = p === line[line.length - 1], s = steps.find((q) => p[0] >= q.t0 && (p[0] < q.t1 || now)), i = now ? b.cpi[b.cpi.length - 1] : b.cpi.find(([d]) => T(d) === p[0]);
      rule.setAttribute('x1', X(p[0])); rule.setAttribute('x2', X(p[0])); rule.setAttribute('visibility', 'visible');
      const row = (k, v) => h('div', { class: 'row' }, h('span', {}, k), h('span', {}, v));
      tip.replaceChildren(h('div', { class: 't' }, now ? 'Today' : fmt.month(p[0])), row('Real policy rate', pc(p[1])), i ? row('Policy rate', pc(now ? b.policy : p[1] + i[1])) : null, i ? row('Inflation', pc(i[1])) : null, row('r* in force', s ? span(s.e.r) : 'no estimate yet'));
      [...tip.childNodes].forEach((n) => { if (n.nodeType === 3) n.remove(); });
      tip.hidden = false;
      tip.style.top = '8px'; tip.style.left = `${X(p[0]) > W / 2 ? Math.max(0, X(p[0]) - tip.offsetWidth - 12) : X(p[0]) + 12}px`;
    }, () => { tip.hidden = true; rule.setAttribute('visibility', 'hidden'); });
    box.replaceChildren(svg, tip);
  };
  draw(); onResize(box, draw);
}

// ---- small panels, one per bank: only its estimates of r*
function mini(b, [lo, hi], from, end) {
  const box = h('div', { class: 'chart rs-chart rs-mini' });
  const draw = () => {
    const W = box.clientWidth || 240, H = 118, m = { l: 30, r: 10, t: 8, b: 20 };
    const X = (t) => m.l + ((Math.max(t, from) - from) / (end - from)) * (W - m.l - m.r), Y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${b.name}: r* estimates over time` });
    for (const t of [0, 2, 4]) {
      el('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), class: t === 0 ? 'rs-zero' : 'rs-grid' }, svg);
      el('text', { x: m.l - 5, y: Y(t) + 4, 'text-anchor': 'end', class: 'rs-tick' }, svg).textContent = `${t}%`;
    }
    for (const y of W < 170 ? [2015, 2025] : [2015, 2020, 2025]) el('text', { x: X(Date.UTC(y, 0, 1)), y: H - 5, 'text-anchor': 'middle', class: 'rs-tick' }, svg).textContent = y;
    const many = b.est.length > 20;
    for (const { e, t0, t1 } of stepsOf(b, end)) {
      const g = el('g', {}, svg), w = Math.max(3, X(t1) - X(t0) - (many ? 0 : 1.5)), x = Math.min(X(t0), W - m.r - w);
      if (e.r.lo != null) el('rect', { x, y: Y(e.r.hi), width: w, height: Math.max(3, Y(e.r.lo) - Y(e.r.hi)), rx: many ? 0 : 2, class: 'rs-band' }, g);
      if (e.r.mid != null && !many) el('line', { x1: x, x2: x + w, y1: Y(e.r.mid), y2: Y(e.r.mid), class: 'rs-midline' }, g);
      el('title', {}, g).textContent = `${when(e)}: r* ${span(e.r)}`;
    }
    if (many) el('path', { d: stepsOf(b, end).map(({ e, t0, t1 }, i) => `${i ? 'V' : `M${X(t0).toFixed(1)},`}${Y(e.r.mid).toFixed(1)}H${X(t1).toFixed(1)}`).join(''), class: 'rs-midline', fill: 'none' }, svg);
    box.replaceChildren(svg);
  };
  requestAnimationFrame(draw); onResize(box, draw);
  return box;
}

export async function neutralRate(root, params, ctx) {
  let D;
  try { D = await load('rstar.json'); } catch (e) { root.append(failed('Neutral rate estimates', e)); return; }
  const B = D.banks, rows = ORDER.filter((k) => B[k]?.est.length).map((k) => ({ k, ...B[k] })), none = Object.values(B).filter((b) => !b.est.length);
  const count = (key, v) => rows.filter((r) => r[key] === v);
  const names = (rs) => (rs.length ? rs.map((r) => (r.k === 'XM' ? 'the euro area' : r.k === 'US' ? 'the US' : r.k === 'GB' ? 'the UK' : r.name)).join(', ') : 'none');

  root.append(h('div', { class: 'panels readings' }, ...[['Accommodative', -1], ['In the neutral range', 0], ['Restrictive', 1]].map(([label, v]) => {
    const rs = count('now', v);
    return readingCell({ label, value: `${rs.length} of ${rows.length}`, deltaText: names(rs).replace(/^t/, 'T'), when: 'after today\'s inflation' });
  })));

  // ---- the stance today, two ways
  const withTarget = rows.filter((r) => r.nominal);
  let mode = params.get('t') === 'target' ? 'target' : 'now';
  const hero = h('div', {});
  const draw = () => {
    const now = mode === 'now', p = panel(now ? 'The policy rate after inflation, against each bank\'s r*' : 'The policy rate, against r* plus the inflation target', 'Central banks; BIS; ECB; calculated');
    p.head.after(h('ul', { class: 'legend' },
      h('li', {}, h('span', { class: 'sw rs-key-range' }), 'Neutral range'), h('li', {}, h('span', { class: 'sw rs-key-mid' }), 'Single or middle figure'),
      ...[-1, 0, 1].map((s) => h('li', {}, h('span', { class: 'sw rs-key-dot', style: `background:${TONE[s]}` }), `Rate today: ${WORD[s].toLowerCase()}`))));
    const sorted = (now ? rows : withTarget).slice().sort((a, b) => (now ? b.gap - a.gap || b.realNow - a.realNow : b.gapTarget - a.gapTarget || b.policy - a.policy));
    hero.replaceChildren(panels(1, p.node));
    standings(p.body, sorted, now
      ? { bar: (r) => r.est[r.est.length - 1].r, dot: (r) => r.realNow, gap: (r) => r.gap, st: (r) => r.now, label: 'Real policy rate against each central bank\'s neutral range', narrowTo: 'policy rate after inflation' }
      : { bar: (r) => r.nominal, dot: (r) => r.policy, gap: (r) => r.gapTarget, st: (r) => r.atTarget, label: 'Policy rate against each central bank\'s neutral policy rate', narrowTo: 'policy rate' });
  };
  root.append(...section('Restrictive or accommodative?', 'Right of the bar, rates are holding the economy back; left of it, they are pushing it along. The answer depends on which inflation rate you use, so there are two views.'),
    controls(control('Measure against', seg([['now', 'Today\'s inflation'], ['target', 'Inflation back at target']], mode, (v) => { mode = v; ctx.setParam('t', v === 'now' ? null : v); draw(); }, 'Inflation used'))), hero);
  draw();
  const split = withTarget.filter((r) => r.now < r.atTarget);
  const us = B.US, ch = B.CH;
  root.append(note(`Why two views: prices are rising faster than the target in much of the world, which lowers what a policy rate is worth after inflation. The Fed's rate is ${pc(us.policy)}; with inflation at ${pc(us.infl, 1)} it is worth only ${pc(us.realNow)}, ${us.now < 0 ? 'below' : us.now > 0 ? 'above' : 'inside'} the Fed's own r* of ${span(us.est[us.est.length - 1].r)}. If inflation went back to ${us.target}%, the same rate would be ${us.atTarget > 0 ? 'above' : us.atTarget < 0 ? 'below' : 'inside'} neutral (${span(us.nominal)}). ${split.length} of these ${withTarget.length} banks look tighter in the second view than in the first: ${names(split)}.`));

  // ---- one bank over time
  let who = B[params.get('c')]?.est.length ? params.get('c') : 'US', yrs = params.get('y') === 'all' ? 'all' : '15';
  const one = h('div', {});
  const drawOne = () => {
    const b = B[who], last = b.est[b.est.length - 1], from = yrs === 'all' ? T(b.real[0][0]) : Date.UTC(new Date().getUTCFullYear() - 15, 0, 1);
    const suite = who === 'AU' ? D.rba.suite.map(([d, a, z]) => [d, a - b.target, z - b.target]) : null;
    const p = panel(`${b.name}: r* and the policy rate after inflation`, `${b.bank}; BIS${who === 'XM' ? '; ECB' : ''}; calculated`, { chartCls: 'tall' });
    p.head.after(legend([{ name: 'Policy rate after inflation', color: C.accent }, { name: `r*, ${b.bank}`, color: 'var(--series-2)', box: true }, ...(suite ? [{ name: 'Spread of the RBA\'s eight models', color: 'var(--color-cool-soft)', box: true }] : [])]));
    const facts = h('div', { class: 'rs-facts' },
      ...[['r* now', span(last.r)], ['Neutral policy rate', b.nominal ? span(b.nominal) : 'Not worked out'], ['Policy rate', pc(b.policy)], [`Inflation, ${mon(b.inflAt)}`, pc(b.infl)], ['After inflation', pc(b.realNow)], ['Stance today', WORD[b.now]]].map(([k, v]) => h('div', {}, h('span', {}, k), h('b', {}, v))));
    one.replaceChildren(panels(1, p.node), h('p', { class: 'note' }, h('b', {}, `${b.kind}. `), `${b.note || ''} Latest: `, out(last.url, last.src), last.as ? ` (r* as of ${last.as}).` : '.', suite ? ' The paler area is read from the RBA\'s published chart, less its 2.5% target.' : ''));
    p.node.append(facts);
    bankChart(p.body, b, { from, extra: suite });
  };
  root.append(...section('One central bank over time', 'The shaded steps are the bank\'s own estimates: each holds until it published the next. The line is its policy rate minus inflation over the past year.'),
    controls(control('Central bank', select(rows.map((r) => [r.k, r.name]), who, (v) => { who = v; ctx.setParam('c', v === 'US' ? null : v); drawOne(); }, 'Central bank')),
      control('Show', seg([['15', '15 years'], ['all', 'Since 2000']], yrs, (v) => { yrs = v; ctx.setParam('y', v === '15' ? null : v); drawOne(); }, 'Years shown'))), one);
  drawOne();

  // ---- every bank's estimates, small panels on one scale
  const from = Date.UTC(2012, 0, 1), end = Date.now();
  const moved = (b) => {
    const live = b.est.filter((e) => !e.back), a = live[0].r, z = live[live.length - 1].r, mid = (r) => r.mid ?? (r.lo + r.hi) / 2;
    return { a, z, from: live[0], d: mid(z) - mid(a) };
  };
  root.append(...section('How every estimate has moved', 'Each bank\'s published r*, all on the same scale, so the heights compare. A bar is a range; a line is a single or middle figure. A blank stretch means no earlier estimate was found.'),
    h('div', { class: 'panels rs-minis' }, rows.map((r) => {
      const x = moved(r);
      return h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h3', {}, r.name), h('span', { class: 'src' }, span(x.z))), mini(r, [-1.4, 5.4], from, end));
    })));

  // ---- the long view, from models
  const L = (p) => p.map(([d, v]) => [T(d), v]), M = D.models, S = D.rba.seven;
  const f1 = { freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v), full: true };
  const g = chartGrid([
    { ...f1, title: 'r* since 1961: US, Canada and euro area', src: 'New York Fed, Holston-Laubach-Williams model', span: true, tall: true, series: [
      { name: 'United States', color: C.s1, points: L(M.US) }, { name: 'Canada', color: C.ok, points: L(M.CA) }, { name: 'Euro area', color: C.accent, points: L(M.XM) }] },
    { ...f1, title: 'The Fed\'s longer-run rate, before taking off inflation', src: 'Federal Reserve projections', freq: 'd', yFmt: (v) => `${v.toFixed(1)}%`, series: [
      { name: 'Median policymaker', color: C.accent, points: D.fed.map((e) => [T(e.d), e.mid]) },
      { name: 'Top of central range', color: C.ref, thin: true, points: D.fed.filter((e) => e.hi != null).map((e) => [T(e.d), e.hi]) },
      { name: 'Bottom of central range', color: C.ref, dash: true, thin: true, points: D.fed.filter((e) => e.lo != null).map((e) => [T(e.d), e.lo]) }] },
    { ...f1, title: 'Two New York Fed models of US r*', src: 'New York Fed', series: [
      { name: 'Holston-Laubach-Williams', color: C.s1, points: L(M.US) }, { name: 'Laubach-Williams', color: C.accent, points: L(M.US_LW) }] },
    { ...f1, title: 'One method for all: the largest economies', src: 'Morley and Wong (2025), RBA speech data, to Q1 2025', series: [
      { name: 'United States', color: C.s1, points: L(S.US) }, { name: 'Euro area', color: C.accent, points: L(S.XM) }, { name: 'United Kingdom', color: C.ok, points: L(S.GB) }] },
    { ...f1, title: 'One method for all: smaller open economies', src: 'Morley and Wong (2025), RBA speech data, to Q1 2025', series: [
      { name: 'Australia', color: C.s1, points: L(S.AU) }, { name: 'New Zealand', color: C.accent, points: L(S.NZ) }, { name: 'Norway', color: C.ok, points: L(S.NO) }, { name: 'Sweden', color: C.bad, points: L(S.SE) }] },
  ], undefined);
  root.append(...section('The long view: decades of decline, and signs of a turn', 'Few banks have published r* for long, so these use models, recalculated over the whole history with today\'s data. They show direction better than level: two good models can differ by a point or more.'), g.node);

  // ---- the numbers and where they come from
  const word = (s) => (s == null ? '–' : h('span', { style: `color:${TONE[s]}` }, s ? WORD[s] : 'Neutral'));
  root.append(...section('The numbers and their sources', 'r* is after inflation; the neutral rate is before it. "At target" is the stance if inflation returns to target. The link under each bank opens the source of its latest estimate.'),
    panels(1, h('section', { class: 'panel' }, table([
      { label: 'Central bank', get: (r) => { const e = r.est[r.est.length - 1]; return h('span', { class: 'rs-src' }, h('b', {}, r.bank), h('small', {}, out(e.url, e.src), e.as ? `, for ${e.as}` : '')); } }, { label: 'r*', num: true, get: (r) => span(r.est[r.est.length - 1].r) },
      { label: 'Neutral rate', num: true, get: (r) => span(r.nominal) }, { label: 'Policy rate', num: true, get: (r) => pc(r.policy) },
      { label: 'Inflation', num: true, get: (r) => h('span', { title: mon(r.inflAt) }, pc(r.infl)) }, { label: 'After inflation', num: true, get: (r) => pc(r.realNow) },
      { label: 'Stance now', get: (r) => word(r.now) }, { label: 'At target', get: (r) => word(r.atTarget) },
    ], rows))));
  root.append(note(h('b', {}, 'No official estimate: '), ...none.flatMap((b, i) => [i ? ' ' : '', `${b.name}: ${b.none}`, b.url ? h('span', {}, ' (', out(b.url, 'study'), ')') : '']), ` Their policy rates after inflation: ${none.map((b) => `${b.name} ${pc(b.realNow)}`).join(', ')}.`));
  root.append(note(`How the stance is worked out (by this site, not the banks): the policy rate minus consumer price inflation over the latest 12 months is compared with the bank's r*. Above the range is restrictive, below it accommodative. Where a bank gives one figure (${names(rows.filter((r) => r.est[r.est.length - 1].r.lo == null))}), anything within ${D.band} points of it counts as neutral. Where a bank publishes only a neutral policy rate, its inflation target is subtracted to get r*. Banks themselves usually use expected inflation and look at far more than this one gap.`),
    note(`The estimates were read on ${fmt.date(T(D.read))} and are updated by hand when a bank publishes a new one, except the Fed's and the New York Fed's models, which update by themselves. They are not alike: some are official ranges, some are staff studies, and they differ in date and method. No one can observe r*; the banks say their estimates could be wrong by a point or more. Inflation is consumer prices from the BIS, from the ONS for the UK and, for India's latest month, from MoSPI; the Fed's target is for a different index (PCE) that usually runs a little lower.${ch?.est.length ? ' Switzerland is left out of the second view because its bank aims for a range of 0% to 2% and not a point.' : ''}`));
}
