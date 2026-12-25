// India, Energy flows: where India's energy comes from and who uses it. Data: scripts/india_energy.py, from the statistics ministry's Energy Statistics.
// Everything is in million tonnes of oil equivalent, by financial year (April to March).
import { h, sankey } from '../charts.js';
import { load, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, table, control, select, note } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct } from './ukeconomy.js';
import { MOSPI, line, chart, fyPts, tileRow } from './ineconomy.js';
import { sg } from './regions.js';

const ES = `${MOSPI}, Energy Statistics`, P0 = pct(0), P1 = pct(1);
const mt = (v) => `${fmt.num(v)} Mtoe`, num = (v) => (Math.abs(v) < 10 ? v.toFixed(1) : fmt.num(v)), full = { full: true, zero: true };
const FUEL = [['coal', 'Coal', C.ref], ['oil', 'Oil', C.accent], ['gas', 'Natural gas', C.s1], ['nuc', 'Nuclear', C.s4], ['hydro', 'Hydropower', C.s3], ['ren', 'Sun, wind, other', C.ok]];
const USERS = [['ind', 'Industry'], ['tra', 'Transport'], ['res', 'Homes'], ['farm', 'Farms'], ['serv', 'Offices and other']];
const KEYS = ['prod', 'imp', 'exp', 'stock', 'final', 'ind', 'tra', 'res', 'farm', 'serv', 'rest', 'raw'];

function year(b) {
  const out = {};
  for (const k of [...FUEL.map(([f]) => f), 'elec']) {
    const x = Object.fromEntries(KEYS.map((q) => [q, b[k]?.[q] || 0]));
    x.serv += x.rest; // "not specified" goes with offices
    x.supply = x.prod + x.imp + x.exp + x.stock;
    x.left = x.supply - x.final; // what final users do not get: for coal, burned in power stations
    out[k] = x;
  }
  return out;
}
const into = (v, k) => (k === 'oil' || k === 'gas' ? 0 : Math.max(0, v[k].left));

function flows(v) {
  const nodes = [], links = [], node = (id, name, col, cls) => nodes.push({ id, name, col, ...(cls ? { cls } : {}) }), link = (source, target, value, cls = 'mix') => value > 0.2 && links.push({ source, target, value, cls });
  for (const [k, n] of FUEL) { node(`p${k}`, `${n}, India`, 0, 'dom'); node(`i${k}`, `${n}, imported`, 0, 'imp'); node(k, n, 1); }
  node('ielec', 'Power, imported', 0, 'imp'); node('elec', 'Power plants', 2); node('exp', 'Exports', 2, 'out');
  for (const [k, n] of USERS) node(k, n, 3);
  node('raw', 'Used as raw material', 3); node('own', 'Refineries and gaps', 3); node('loss', 'Lost making power', 3, 'out');
  for (const [k] of FUEL) {
    const x = v[k];
    link(`p${k}`, k, x.prod, 'dom'); link(`i${k}`, k, x.imp, 'imp');
    for (const [u] of USERS) link(k, u, x[u]);
    link(k, 'raw', x.raw); link(k, 'exp', -x.exp); link(k, 'elec', into(v, k));
    if (k === 'oil' || k === 'gas') link(k, 'own', x.left);
  }
  link('ielec', 'elec', v.elec.imp, 'imp');
  for (const [u] of USERS) link('elec', u, v.elec[u]);
  link('elec', 'exp', -v.elec.exp);
  const sum = (f) => links.filter(f).reduce((a, l) => a + l.value, 0);
  link('elec', 'loss', sum((l) => l.target === 'elec') - sum((l) => l.source === 'elec'));
  const used = new Set(links.flatMap((l) => [l.source, l.target]));
  return { nodes: nodes.filter((n) => used.has(n.id)), links };
}

export async function render(root, params, { setParam, isCurrent }) {
  const about = 'Where India\'s energy comes from and where it goes, by fuel and by use, every financial year since 2012-13.';
  let D;
  try { D = await load('in_energy.json'); } catch (e) { root.append(viewHead('Energy flows', about), failed('India energy flows', e)); return; }
  if (!isCurrent()) return;
  const eh = viewHead('Energy flows', about);
  eh.querySelector('p')?.append(' For fuel use, refining and the oil bill month by month, see ', h('a', { href: '#in-economy?s=energy' }, 'Oil and energy'), '; for refineries and who sells India its oil, see ', h('a', { href: '#in-oilgas' }, 'Oil and gas'), '.');
  root.append(eh);
  const years = Object.keys(D.years).sort(), newest = years[years.length - 1], first = years[0], Yr = Object.fromEntries(years.map((y) => [y, year(D.years[y])])), PR = D.printed;
  const by = (fn, from = first) => fyPts(Object.fromEntries(years.filter((y) => y >= from).map((y) => [y, fn(Yr[y], y)])));
  const supply = by((v, y) => PR[y].supply), dep = (k) => fyPts(D.indicators.depend[k]), kwh = fyPts(D.indicators.head.Electricity);
  root.append(tileRow([[supply, 'Energy supplied', mt, 'financial year'], [dep('Overall'), 'Bought from abroad, net, share of energy', P1, 'financial year'], [by((v, y) => (v.coal.supply / PR[y].supply) * 100), 'Coal, share of energy supplied (calculated)', P1, 'financial year']]));

  let yr = D.years[params.get('ey')] ? params.get('ey') : newest;
  const p = panel('Sources and uses', ES), tbl = h('div', {});
  p.body.style.height = 'auto';
  const pick = control('Year', select(years.slice().reverse().map((y) => [y, y]), yr, (v) => { yr = v; setParam('ey', v === newest ? null : v); draw(); }, 'Year'));
  p.head.after(h('div', { class: 'controls' }, pick), h('ul', { class: 'legend' }, h('li', {}, h('span', { class: 'sw box', style: 'background:var(--color-cool)' }), 'Produced in India'), h('li', {}, h('span', { class: 'sw box', style: 'background:var(--color-accent)' }), 'Imported')));
  p.node.append(tbl);
  function draw() {
    const v = Yr[yr];
    sankey(p.body, { ...flows(v), fmt: num, height: 600, label: `India energy flow, ${yr}` });
    const rows = [...FUEL.map(([k, n]) => ({ n: { oil: 'Oil and oil products', coal: 'Coal and lignite', ren: 'Solar, wind and other renewables' }[k] || n, ...v[k] })), { n: 'Electricity', ...v.elec }].map((x) => ({ n: x.n, prod: x.prod, imp: x.imp, exp: -x.exp }));
    rows.push(rows.reduce((a, x) => ({ n: 'All energy', prod: a.prod + x.prod, imp: a.imp + x.imp, exp: a.exp + x.exp }), { prod: 0, imp: 0, exp: 0 }));
    tbl.replaceChildren(table([{ label: 'Source', get: (r) => r.n }, { label: 'Indian production', num: true, get: (r) => num(r.prod) }, { label: 'Imports', num: true, get: (r) => num(r.imp) }, { label: 'Imported share of supply', num: true, get: (r) => P0((r.imp / (r.prod + r.imp)) * 100) },
      { label: 'Exports', num: true, get: (r) => num(r.exp) }, { label: 'Net imports', num: true, tone: (r) => (r.imp - r.exp < 0 ? 'pos' : ''), get: (r) => num(r.imp - r.exp).replace('-', '−') }], rows),
    note(`Million tonnes of oil equivalent (Mtoe). One is about 11.6 terawatt hours.${+yr.slice(0, 4) < 2015 ? ' Before 2015-16 most diesel used on the road was counted under "Offices and other", so transport looks too small in this year.' : ''}`));
  }
  root.append(...section('India energy flow', 'Energy by source, split into Indian production and imports, flowing to the people and businesses that use it. Firewood, dung and crop waste, which many homes still cook with, are not in these figures.', panels(1, p.node)));
  draw();

  const v1 = Yr[newest], B0 = '2015-16', all = (v, k) => ['coal', 'oil', 'gas', 'elec'].reduce((a, f) => a + v[f][k], 0);
  const users = USERS.map(([k, n]) => { const t = all(v1, k); return { n: k === 'serv' ? 'Offices, shops and use not specified' : n, t, d: (t / all(Yr[B0], k) - 1) * 100, s: (f) => (v1[f][k] / t) * 100 }; }).sort((a, b) => b.t - a.t);
  const cols = [{ label: 'User', get: (r) => r.n }, { label: 'Mtoe', num: true, get: (r) => num(r.t) }, ...[['coal', 'coal'], ['oil', 'oil'], ['gas', 'gas'], ['elec', 'electricity']].map(([k, n]) => ({ label: `From ${n}`, num: true, get: (r) => P0(r.s(k)) })), { label: `Since ${B0}`, num: true, get: (r) => sg(r.d, 0) }];
  const src = ES, y = { ...full }, grew = (PR[newest].supply / PR[first].supply - 1) * 100;
  const groups = [
    [`Who uses it, ${newest}`, 'Energy that reaches its final user, after power stations and refineries have taken their share. Calculated from the same balance.', [], [table(cols, users)]],
    ['A growing appetite', `India used ${P0(grew)} more energy in ${newest} than in ${first}. Coal met ${P0(((v1.coal.supply - Yr[first].coal.supply) / (PR[newest].supply - PR[first].supply)) * 100)} of the increase.`, [
      chart('Energy supplied, by fuel', src, 'y', mt, FUEL.map(([k, n, c]) => line(n, by((v) => v[k].supply), c)), { ...y, span: true, tall: true }),
      chart('Bought from abroad, net, share of each fuel', src, 'y', P0, [line('Crude oil', dep('Crude Oil'), C.accent), line('Natural gas', dep('Natural Gas')), line('All energy', dep('Overall'), C.s3), line('Coal', dep('Coal'), C.ref)], { ...y, tipFmt: P1 }),
      chart('Coal: dug in India and imported', src, 'y', mt, [line('Dug in India', by((v) => v.coal.prod)), line('Imported', by((v) => v.coal.imp), C.accent)], y),
      chart('Energy by user', `${src}; comparable from ${B0}`, 'y', mt, USERS.map(([k, n], i) => line(n, by((v) => all(v, k), B0), [C.ref, C.accent, C.s1, C.ok, C.s3][i])), y),
      chart('Electricity used per person, a year', src, 'y', (v) => `${fmt.num(v)} kWh`, [line('Per person', kwh, C.accent)], y),
    ]],
    ['What makes the power', 'Coal is counted by the heat it gives, most of which is lost; hydropower, solar and wind by the power they make. The gas burned for power is small and is not given separately.', [
      chart('Energy used to make electricity', `${src}, calculated`, 'y', mt, FUEL.filter(([k]) => k !== 'oil' && k !== 'gas').map(([k, n, c]) => line(n, by((v) => into(v, k)), c)), y),
      chart('Nuclear, hydropower, solar and wind', src, 'y', mt, FUEL.slice(3).map(([k, n, c]) => line(n, by((v) => v[k].supply), c)), { ...y, tipFmt: (v) => `${v.toFixed(1)} Mtoe` }),
    ]],
  ];
  for (const [title, text, specs, extra] of groups) root.append(...section(title, text, ...(specs.length ? [chartGrid(specs, null).node] : []), ...(extra || [])));
  const cp = combinePanel(groups.flatMap((g) => g[2]), null, { pick: [0, 5] });
  if (cp) root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node));
  root.append(note(`Source: ${MOSPI}, Energy Statistics India, from its open data service, published each March. The newest year is provisional. The US page uses quadrillion British thermal units; one of those is about 25 Mtoe. The ministry's service does not say how much fuel goes into power stations, so for coal it is worked out here as what is supplied less what final users burn, which also takes in differences between surveys. The same gap for oil and gas is shown as "Refineries and gaps"; it covers what refineries and gas companies use themselves, gas burned for power, and differences between surveys. "Used as raw material" is gas, most of it turned into fertiliser. "Lost making power" includes losses on the wires. The ministry's own share for energy bought from abroad is worked out on a slightly different total from the table's.`));
}
