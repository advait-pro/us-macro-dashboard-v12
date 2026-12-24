// United Kingdom, Energy flows: where the UK's energy comes from and who uses it. Data: scripts/uk_energy.py, from the Digest of UK Energy Statistics and Energy Trends.
// Everything is stored in terawatt hours.
import { h, sankey } from '../charts.js';
import { load, S, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, table, control, select, note } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';

const DK = 'Digest of UK Energy Statistics', ET = 'Energy Trends', P0 = pct(0), P1 = pct(1), Y = 365 * 864e5;
const twh = (v) => `${fmt.num(v)} TWh`, num = (v) => (Math.abs(v) < 10 ? v.toFixed(1) : fmt.num(v));
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, full: true, ...more });
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);

// one year of the balance, with nuclear and wind, solar and hydro apart: the balance has them in one column, but only nuclear is burned as heat first
function year(b) {
  const f = (k) => ({ prod: 0, imp: 0, exp: 0, bunk: 0, demand: 0, moved: 0, power: 0, plant: 0, own: 0, final: 0, ind: 0, tra: 0, res: 0, other: 0, raw: 0, ...b[k] });
  const prim = f('prim'), nuc = -prim.power, out = { coal: f('coal'), oil: f('oil'), gas: f('gas'), bio: f('bio'), nuc: { ...f(''), prod: nuc, demand: nuc, power: -nuc }, ren: { ...f(''), prod: prim.prod - nuc, demand: prim.prod - nuc, power: nuc - prim.prod }, elec: f('elec'), heat: f('heat') };
  for (const x of Object.values(out)) x.serv = x.other - x.res; // the balance counts homes under "Other"
  return out;
}

const FUEL = [['coal', 'Coal'], ['gas', 'Natural gas'], ['oil', 'Oil'], ['nuc', 'Nuclear'], ['ren', 'Wind, sun, water'], ['bio', 'Wood, waste']];
const LONG = { ren: 'Wind, solar and hydro', bio: 'Biofuel, wood and waste', oil: 'Oil and oil products' };
const USERS = [['res', 'Homes'], ['serv', 'Shops, offices, farms'], ['ind', 'Industry'], ['tra', 'Transport']];

function flows(v) {
  const biogas = Math.min(Math.max(0, -v.bio.moved), Math.max(0, v.gas.moved)); // gas made from waste and crops that goes into the gas grid
  const nodes = [], links = [], node = (id, name, col, cls) => nodes.push({ id, name, col, ...(cls ? { cls } : {}) }), link = (source, target, value, cls = 'mix') => value > 0.5 && links.push({ source, target, value, cls });
  for (const [k, n] of FUEL) { node(`p${k}`, `${n}, UK`, 0, 'dom'); node(`i${k}`, `${n}, imported`, 0, 'imp'); node(k, n, 1); }
  node('ielec', 'Power, imported', 0, 'imp'); node('elec', 'Power and heat plants', 2); node('exp', 'Exports, ship fuel', 2, 'out');
  for (const [k, n] of USERS) node(k, n, 3);
  node('raw', 'Plastics, tar and so on', 3); node('own', 'Energy industry', 3); node('loss', 'Lost making power', 3, 'out');
  for (const [k] of FUEL) {
    const x = v[k], gas = k === 'bio' ? biogas : 0;
    link(`p${k}`, k, x.prod - gas, 'dom'); link(`i${k}`, k, x.imp, 'imp');
    for (const [u] of USERS) link(k, u, x[u]);
    link(k, 'raw', x.raw); link(k, 'elec', -x.power - x.plant); link(k, 'exp', -x.exp - x.bunk);
    // what is left: used or lost by refineries, platforms, pipes and coke ovens
    if (k !== 'nuc' && k !== 'ren') link(k, 'own', x.demand + x.power + x.plant - x.final - gas + (k === 'gas' ? biogas : 0));
  }
  link('pbio', 'gas', biogas, 'dom'); link('ielec', 'elec', v.elec.imp, 'imp');
  for (const [u] of USERS) link('elec', u, v.elec[u] + v.heat[u]);
  link('elec', 'exp', -v.elec.exp); link('elec', 'own', v.elec.own + v.heat.own);
  const into = links.filter((l) => l.target === 'elec').reduce((a, l) => a + l.value, 0), out = links.filter((l) => l.source === 'elec').reduce((a, l) => a + l.value, 0);
  link('elec', 'loss', into - out);
  const used = new Set(links.flatMap((l) => [l.source, l.target]));
  return { nodes: nodes.filter((n) => used.has(n.id)), links };
}

export async function render(root, params, { setParam, isCurrent }) {
  const about = 'Where the UK\'s energy comes from and where it goes, by fuel and by use, every year since 1998.';
  let D;
  try { D = await load('uk_energy.json'); } catch (e) { root.append(viewHead('Energy flows', about), failed('UK energy flows', e)); return; }
  if (!isCurrent()) return;
  const eh = viewHead('Energy flows', about);
  eh.querySelector('p')?.append(' For North Sea output, refineries and gas, see ', h('a', { href: '#uk-oilgas' }, 'Oil and gas'), '; for bills and pump prices, see ', h('a', { href: '#uk-economy?s=energy' }, 'Energy prices'), '.');
  root.append(eh);
  const s = (id) => S(D, id), years = Object.keys(D.years).sort(), newest = years[years.length - 1], Yr = Object.fromEntries(years.map((y) => [y, year(D.years[y])]));
  const T0 = (y) => Date.UTC(+y, 0, 1), yearly = (fn) => years.map((y) => [T0(y), fn(Yr[y])]);
  const all = s('ALL'), fossil = combine(s('COAL'), [s('OIL'), s('GAS')], (a, b, c) => a + b + c, 3), net = [...s('SURPLUS').map(([t, v]) => [t, -v]), ...s('DEPEND')].sort((a, b) => a[0] - b[0]);
  const m12 = (k) => rolling(s(k), 12), mall = m12('MALL');
  root.append(tileRow([[mall, 'Energy used', twh, 'last 12 months'], [net, 'Bought from abroad, net, share of energy used', P1, 'the year'], [share(fossil, all), 'Coal, oil and gas, share of energy used (calculated)', P1, 'the year']]));

  // ---- the flow diagram and its table
  let yr = D.years[params.get('ey')] ? params.get('ey') : newest;
  const p = panel('Sources and uses', DK), tbl = h('div', {});
  p.body.style.height = 'auto';
  const pickYear = control('Year', select(years.slice().reverse().map((y) => [y, y]), yr, (v) => { yr = v; setParam('ey', v === newest ? null : v); draw(); }, 'Year'));
  p.head.after(h('div', { class: 'controls' }, pickYear), h('ul', { class: 'legend' }, h('li', {}, h('span', { class: 'sw box', style: 'background:var(--color-cool)' }), 'Produced in the UK'), h('li', {}, h('span', { class: 'sw box', style: 'background:var(--color-accent)' }), 'Imported')));
  p.node.append(tbl);
  function draw() {
    const v = Yr[yr];
    sankey(p.body, { ...flows(v), fmt: num, height: 620, label: `UK energy flow, ${yr}` });
    const rows = [...FUEL.map(([k, n]) => ({ n: LONG[k] || n, ...v[k] })), { n: 'Electricity', ...v.elec }].map((x) => ({ n: x.n, prod: x.prod, imp: x.imp, exp: -x.exp }));
    rows.push(rows.reduce((a, x) => ({ n: 'All energy', prod: a.prod + x.prod, imp: a.imp + x.imp, exp: a.exp + x.exp }), { prod: 0, imp: 0, exp: 0 }));
    tbl.replaceChildren(table([{ label: 'Source', get: (r) => r.n }, { label: 'UK production', num: true, get: (r) => num(r.prod) }, { label: 'Imports', num: true, get: (r) => num(r.imp) }, { label: 'Imported share of supply', num: true, get: (r) => (r.prod + r.imp ? P0((r.imp / (r.prod + r.imp)) * 100) : '') },
      { label: 'Exports', num: true, get: (r) => num(r.exp) }, { label: 'Net imports', num: true, tone: (r) => (r.imp - r.exp < 0 ? 'pos' : ''), get: (r) => num(r.imp - r.exp).replace('-', '−') }], rows),
    note('Terawatt hours. A negative net import figure means the UK sells more of that fuel than it buys. Electricity made in the UK is counted under the fuel it is made from. Flows into a fuel and out of it can differ a little, because of changes in stocks and gaps between the surveys behind them.'));
  }
  root.append(...section('UK energy flow', 'Energy by source, split into UK production and imports, flowing to the people and businesses that use it. Terawatt hours a year.', panels(1, p.node)));
  draw();

  // ---- who uses it
  const v1 = Yr[newest], v0 = Yr[years[0]], users = USERS.map(([k]) => { const sum = (v) => ['coal', 'oil', 'gas', 'bio', 'elec', 'heat'].reduce((a, f) => a + v[f][k], 0), t = sum(v1); return { n: { res: 'Homes', serv: 'Shops, offices, farms and public services', ind: 'Industry', tra: 'Transport' }[k], t, d: (t / sum(v0) - 1) * 100, oil: v1.oil[k] / t, gas: v1.gas[k] / t, elec: v1.elec[k] / t }; }).sort((a, b) => b.t - a.t);
  const cols = [{ label: 'User', get: (r) => r.n }, { label: 'TWh', num: true, get: (r) => num(r.t) }, ...[['oil', 'Oil'], ['gas', 'Gas'], ['elec', 'Electricity']].map(([k, n]) => ({ label: `From ${n.toLowerCase()}`, num: true, get: (r) => P0(r[k] * 100) })), { label: `Since ${years[0]}`, num: true, get: (r) => sg(r.d, 0) }];
  const top = net.reduce((a, b) => (b[1] < a[1] ? b : a)), yOf = (q) => new Date(q[0]).getUTCFullYear(), first = (q) => q[0][1], ratio = s('RATIO');
  const powered = yearly((v) => v), into = (k) => powered.map(([t, v]) => [t, -v[k].power]);
  const groups = [
    [`Who uses it, ${newest}`, 'Energy that reaches its final user, after power stations and refineries have taken their share. Calculated from the same balance.', [], [table(cols, users)]],
    ['Since 1970', `The UK used ${P0((1 - last(all)[1] / first(all)) * 100)} less energy in ${yOf(last(all))} than in ${yOf(all[0])}. Net exports were largest in ${yOf(top)}, when North Sea output was near its peak.`, [
      chart('Energy used, by fuel', `${DK}, yearly`, 'y', twh, [line('Coal', s('COAL'), C.ref), line('Oil', s('OIL'), C.accent), line('Natural gas', s('GAS')), line('Biofuel, wood and waste', s('BIO'), C.ok), line('Nuclear', s('NUC'), C.s4), line('Wind, solar and hydro', s('WIND'), C.s3)], { zero: true, span: true, tall: true }),
      chart('Net imports, share of energy used', `${DK}, yearly`, 'y', P0, [line('Net imports', net, C.accent)], { zero: true, tipFmt: P1 }),
      chart('Energy by user', `${DK}, yearly`, 'y', twh, [line('Transport', s('UTRA'), C.accent), line('Homes', s('URES')), line('Industry', s('UIND'), C.ref), line('Shops, offices, farms and public services', s('UOTH'), C.s3)], { zero: true }),
      chart('Energy needed for each unit of GDP, 1970 = 100', `${DK}, calculated`, 'y', (v) => v.toFixed(0), [line('Energy used ÷ real GDP', ratio.map(([t, v]) => [t, (v / ratio[0][1]) * 100]), C.ok)], { zero: true, tipFmt: (v) => v.toFixed(1) }),
      chart('Electricity, share of all energy that reaches its user', `${DK}, calculated`, 'y', P0, [line('Electricity', share(s('UELEC'), s('UALL')))], { zero: true, tipFmt: P1 }),
    ]],
    ['What makes the power', 'Energy going into UK power stations. Coal, gas, wood and nuclear lose roughly half of it or more as heat; wind, solar and hydro are counted by the power they make.', [
      chart('Energy used to make electricity', `${DK}, yearly`, 'y', twh, [line('Gas', into('gas')), line('Coal', into('coal'), C.ref), line('Nuclear', into('nuc'), C.s4), line('Wood, biogas and waste', into('bio'), C.ok), line('Wind, solar and hydro', into('ren'), C.s3)], { zero: true }),
      chart('Electricity bought from and sold to other countries', `${DK}, yearly`, 'y', twh, [line('Bought', yearly((v) => v.elec.imp), C.accent), line('Sold', yearly((v) => -v.elec.exp))], { zero: true, tipFmt: (v) => `${v.toFixed(1)} TWh` }),
    ]],
    ['Month by month', 'The quickest reading, about two months behind. Each point adds up 12 months, which removes the seasons.', [
      chart('Energy used, by fuel, last 12 months', `${ET}, calculated`, 'm', twh, [line('Oil', m12('MOIL'), C.accent), line('Natural gas', m12('MGAS')), line('Biofuel, wood and waste', m12('MBIO'), C.ok), line('Nuclear', m12('MNUC'), C.s4), line('Wind, solar and hydro', m12('MWIND'), C.s3), line('Coal', m12('MCOAL'), C.ref)], { zero: true }),
      chart('All energy used, last 12 months', `${ET}, calculated`, 'm', twh, [line('Energy used', mall)], { zero: true }),
    ]],
  ];
  for (const [title, text, specs, extra] of groups) root.append(...section(title, text, ...(specs.length ? [chartGrid(specs, null).node] : []), ...(extra || [])));
  const cp = combinePanel(groups.flatMap((g) => g[2]), null, { pick: [2, 5] });
  if (cp) root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node));
  root.append(note('Source: Department for Energy Security and Net Zero, Digest of UK Energy Statistics (yearly, published each July) and Energy Trends (monthly), under the Open Government Licence. A terawatt hour is a billion units on an electricity bill; the US page uses quadrillion British thermal units, and one of those is about 293 terawatt hours. "Wood, waste" also covers biofuel, biogas and heat drawn from the air by heat pumps. "Energy industry" is what oil and gas platforms, refineries, pipelines and the power industry use or lose themselves. "Plastics, tar and so on" is oil that is made into things and not burned. "Lost making power" includes losses on the wires. Transport includes fuel for flights that leave the UK, but fuel for ships leaving the UK is counted with exports. Nuclear is counted as the heat its reactors give off, and as UK production although the uranium is imported, as in the US figures.'));
}
