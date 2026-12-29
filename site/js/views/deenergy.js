// Germany, Energy flows: where Germany's energy comes from and who uses it. Data: scripts/de.py (f_energy) and de_site.py, from Eurostat's energy
// balances, which carry the figures of the Working Group on Energy Balances and the Federal Statistical Office. Everything is in terawatt hours.
import { h, sankey } from '../charts.js';
import { load, S, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, table, control, select, note } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { pct, tileRow } from './ukeconomy.js';
import { sg } from './regions.js';

const ES = 'Eurostat', P0 = pct(0), P1 = pct(1);
const twh = (v) => `${fmt.num(v)} TWh`, num = (v) => (Math.abs(v) < 10 ? v.toFixed(1) : fmt.num(v));
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, full: true, ...more });
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);

const FUEL = [['lig', 'Lignite'], ['coal', 'Hard coal'], ['gas', 'Natural gas'], ['oil', 'Oil'], ['nuc', 'Nuclear'], ['ren', 'Wind, sun, water'], ['bio', 'Wood, waste']];
const LONG = { lig: 'Lignite (brown coal)', ren: 'Wind, solar and hydro', bio: 'Wood, biogas, waste and heat pumps', oil: 'Oil and oil products' };
const USERS = [['res', 'Homes'], ['serv', 'Shops, offices, farms'], ['ind', 'Industry'], ['tra', 'Transport']];
const NONE = { prod: 0, imp: 0, exp: 0, bunk: 0, supply: 0, power: 0, made: 0, grid: 0, own: 0, raw: 0, ind: 0, tra: 0, res: 0, serv: 0, final: 0 };
const year = (b) => Object.fromEntries([...FUEL.map(([k]) => k), 'elec', 'heat', 'all'].map((k) => [k, { ...NONE, ...b[k] }]));

function flows(v) {
  const nodes = [], links = [], node = (id, name, col, cls) => nodes.push({ id, name, col, ...(cls ? { cls } : {}) }), link = (source, target, value, cls = 'mix') => value > 0.5 && links.push({ source, target, value, cls });
  for (const [k, n] of FUEL) { node(`p${k}`, `${n}, Germany`, 0, 'dom'); node(`i${k}`, `${n}, imported`, 0, 'imp'); node(k, n, 1); }
  node('ielec', 'Power, imported', 0, 'imp'); node('elec', 'Power and heat plants', 2); node('exp', 'Exports, ship fuel', 2, 'out');
  for (const [k, n] of USERS) node(k, n, 3);
  node('raw', 'Plastics, tar and so on', 3); node('own', 'Energy industry', 3); node('loss', 'Lost making power', 3, 'out');
  const biogas = v.bio.grid; // cleaned and pumped into the gas pipes
  for (const [k] of FUEL) {
    const x = v[k], more = k === 'gas' ? biogas : 0, less = k === 'bio' ? biogas : 0;
    link(`p${k}`, k, x.prod - less, 'dom'); link(`i${k}`, k, x.imp, 'imp');
    for (const [u] of USERS) link(k, u, x[u]);
    link(k, 'raw', x.raw); link(k, 'elec', x.power); link(k, 'exp', x.exp + x.bunk);
    // what is left: used or lost by refineries, coke ovens, blast furnaces, mines and pipes
    link(k, 'own', x.supply + more - less - x.bunk - x.power - x.raw - x.ind - x.tra - x.res - x.serv);
  }
  link('pbio', 'gas', biogas, 'dom'); link('ielec', 'elec', v.elec.imp, 'imp');
  for (const [u] of USERS) link('elec', u, v.elec[u] + v.heat[u]);
  link('elec', 'exp', v.elec.exp); link('elec', 'own', v.elec.own + v.heat.own);
  const into = links.filter((l) => l.target === 'elec').reduce((a, l) => a + l.value, 0), out = links.filter((l) => l.source === 'elec').reduce((a, l) => a + l.value, 0);
  link('elec', 'loss', into - out);
  const used = new Set(links.flatMap((l) => [l.source, l.target]));
  return { nodes: nodes.filter((n) => used.has(n.id)), links };
}

export async function render(root, params, { setParam, isCurrent }) {
  const about = 'Where Germany\'s energy comes from and where it goes, by fuel and by use, every year since 1990.';
  let D;
  try { D = await load('de_energy.json'); } catch (e) { root.append(viewHead('Energy flows', about), failed('German energy flows', e)); return; }
  if (!isCurrent()) return;
  const eh = viewHead('Energy flows', about);
  eh.querySelector('p')?.append(' For what the imports cost and who supplies them, see ', h('a', { href: '#de-external?s=energy' }, 'Energy imports'), '; for household bills, see ', h('a', { href: '#de-economy?s=energy' }, 'Energy prices'), '.');
  root.append(eh);
  const s = (id, k = 1) => S(D, id, k), years = Object.keys(D.years).sort(), newest = years[years.length - 1], y0 = years[0], Yr = Object.fromEntries(years.map((y) => [y, year(D.years[y])]));
  const yearly = (fn) => years.map((y) => [Date.UTC(+y, 0, 1), fn(Yr[y])]), use = (k) => yearly((v) => v[k].supply), all = use('all'), FOS = ['lig', 'coal', 'oil', 'gas'];
  const fossil = yearly((v) => (FOS.reduce((a, k) => a + v[k].supply, 0) / v.all.supply) * 100), dep = s('DEPEND');
  root.append(tileRow([[all, 'Energy used', twh, 'the year'], [dep, 'Bought from abroad, net, share of energy used', P1, 'the year'], [fossil, 'Coal, oil and gas, share of energy used (calculated)', P1, 'the year'],
    [s('GREEN'), 'Renewables, share of energy that reaches its user', P1, 'the year'], [s('GREENEL'), 'Renewables, share of electricity', P1, 'the year'], [rolling(s('MGAS', 1 / 3600), 12), 'Natural gas used', twh, 'last 12 months']]));

  let yr = D.years[params.get('ey')] ? params.get('ey') : newest;
  const p = panel('Sources and uses', `${ES}, energy balances`), tbl = h('div', {});
  p.body.style.height = 'auto';
  const pickYear = control('Year', select(years.slice().reverse().map((y) => [y, y]), yr, (v) => { yr = v; setParam('ey', v === newest ? null : v); draw(); }, 'Year')), key = (c, t) => h('li', {}, h('span', { class: 'sw box', style: `background:${c}` }), t);
  p.head.after(h('div', { class: 'controls' }, pickYear), h('ul', { class: 'legend' }, key('var(--color-cool)', 'Produced in Germany'), key('var(--color-accent)', 'Imported')));
  p.node.append(tbl);
  function draw() {
    const v = Yr[yr];
    sankey(p.body, { ...flows(v), fmt: num, height: 680, label: `German energy flow, ${yr}` });
    const rows = [...FUEL.map(([k, n]) => ({ n: LONG[k] || n, ...v[k] })), { n: 'Electricity', ...v.elec }].map((x) => ({ n: x.n, prod: x.prod, imp: x.imp, exp: x.exp }));
    rows.push(rows.reduce((a, x) => ({ n: 'All energy', prod: a.prod + x.prod, imp: a.imp + x.imp, exp: a.exp + x.exp }), { prod: 0, imp: 0, exp: 0 }));
    tbl.replaceChildren(table([{ label: 'Source', get: (r) => r.n }, { label: 'German production', num: true, get: (r) => num(r.prod) }, { label: 'Imports', num: true, get: (r) => num(r.imp) }, { label: 'Imported share of supply', num: true, get: (r) => (r.prod + r.imp > 0 ? P0((r.imp / (r.prod + r.imp)) * 100) : '–') },
      { label: 'Exports', num: true, get: (r) => num(r.exp) }, { label: 'Net imports', num: true, tone: (r) => (r.imp - r.exp < 0 ? 'pos' : ''), get: (r) => num(r.imp - r.exp).replace('-', '−') }], rows),
    note('Terawatt hours. A negative net import figure means Germany sells more of that fuel than it buys. Electricity made in Germany is counted under the fuel it is made from. Oil production includes waste that refineries and chemical plants use again. Flows into a fuel and out of it can differ a little, because of changes in stocks and because the figures come from different surveys.'));
  }
  root.append(...section('Germany\'s energy flow', 'Energy by source, split into German production and imports, flowing to the people and businesses that use it. Terawatt hours a year.', panels(1, p.node)));
  draw();

  const v1 = Yr[newest], v0 = Yr[y0], sum = (v, k) => [...FUEL.map(([f]) => f), 'elec', 'heat'].reduce((a, f) => a + v[f][k], 0), NAME = { res: 'Homes', serv: 'Shops, offices, farms and public services', ind: 'Industry', tra: 'Transport, flights abroad included' };
  const users = USERS.map(([k]) => { const t = sum(v1, k); return { n: NAME[k], t, oil: v1.oil[k] / t, gas: v1.gas[k] / t, elec: v1.elec[k] / t, heat: v1.heat[k] / t, d: (t / sum(v0, k) - 1) * 100 }; }).sort((a, b) => b.t - a.t);
  const cols = [{ label: 'User', get: (r) => r.n }, { label: 'TWh', num: true, get: (r) => num(r.t) }, ...[['oil', 'oil'], ['gas', 'gas'], ['elec', 'electricity'], ['heat', 'district heating']].map(([k, n]) => ({ label: `From ${n}`, num: true, get: (r) => P0(r[k] * 100) })), { label: `Since ${y0}`, num: true, get: (r) => sg(r.d, 0) }];
  const user = (k) => yearly((v) => sum(v, k)), inten = s('INTENSITY'), i0 = inten[0], coalShare = (y) => ((Yr[y].lig.supply + Yr[y].coal.supply) / Yr[y].all.supply) * 100, drop = (1 - last(all)[1] / all[0][1]) * 100, pw = (k) => s(k), greenNow = last(s('GREENEL'));
  const wind = pw('PWIND'), sun = pw('PSUN'), nucEnd = pw('PNUC').filter((q) => q[1] > 0.05), m12 = (k, f) => rolling(s(k, f), 12);
  const groups = [
    [`Who uses it, ${newest}`, 'Energy that reaches its final user, after power stations and refineries have taken their share. Calculated from the same balance.', [], [table(cols, users)]],
    [`Since ${y0}`, `Germany used ${P0(Math.abs(drop))} ${drop > 0 ? 'less' : 'more'} energy in ${newest} than in ${y0}. Coal's share went from ${P0(coalShare(y0))} to ${P0(coalShare(newest))}.`, [
      chart('Energy used, by fuel', `${ES}, yearly`, 'y', twh, [line('Lignite', use('lig'), C.s2), line('Hard coal', use('coal'), C.ref), line('Oil', use('oil'), C.accent), line('Natural gas', use('gas')), line('Nuclear', use('nuc'), C.s4), line('Wood, biogas, waste and heat pumps', use('bio'), C.ok), line('Wind, solar and hydro', use('ren'), C.s3)], { zero: true, span: true, tall: true }),
      chart('Net imports, share of energy used', `${ES}, yearly`, 'y', P0, [line('Net imports', dep, C.accent)], { zero: true, tipFmt: P1 }),
      chart('Energy by user', `${ES}, yearly, calculated`, 'y', twh, [line('Transport', user('tra'), C.accent), line('Homes', user('res')), line('Industry', user('ind'), C.ref), line('Shops, offices, farms and public services', user('serv'), C.s3)], { zero: true }),
      chart(`Energy needed for each unit of GDP, ${new Date(i0[0]).getUTCFullYear()} = 100`, `${ES}, rescaled`, 'y', (v) => v.toFixed(0), [line('Energy used ÷ real GDP', inten.map(([t, v]) => [t, (v / i0[1]) * 100]), C.ok)], { zero: true, tipFmt: (v) => v.toFixed(1) }),
      chart('Renewables, share of energy used for each purpose', `${ES}, yearly, counted by European Union rules`, 'y', P0, [line('Electricity', s('GREENEL'), C.s3), line('Heating and cooling', s('GREENHEAT'), C.ok), line('Transport', s('GREENTRA'), C.accent), line('All energy', s('GREEN'))], { zero: true, tipFmt: P1 }),
    ]],
    ['What makes the power', `Electricity made in Germany, by source. Wind and sun made ${num(last(wind)[1] + last(sun)[1])} terawatt hours in ${newest}, against ${num(at(wind, Date.UTC(2010, 0, 1))[1] + at(sun, Date.UTC(2010, 0, 1))[1])} in 2010. The last nuclear plants closed in April 2023, and the law ends coal power by 2038 at the latest. Renewables supplied ${P0(greenNow[1])} of electricity in ${new Date(greenNow[0]).getUTCFullYear()}; the legal goal is 80% by 2030.`, [
      chart('Electricity made, by source', `${ES}, yearly, at the generator`, 'y', twh, [line('Wind', wind, C.s3), line('Solar', sun, C.accent), line('Lignite', pw('PLIG'), C.s2), line('Hard coal', pw('PCOAL'), C.ref), line('Natural gas', pw('PGAS')), line('Nuclear', pw('PNUC'), C.s4), line('Wood, biogas and waste', pw('PBIO'), C.ok)], { zero: true, span: true, tall: true }),
      chart('Electricity bought from and sold to other countries', `${ES}, yearly`, 'y', twh, [line('Bought', yearly((v) => v.elec.imp), C.accent), line('Sold', yearly((v) => v.elec.exp))], { zero: true, tipFmt: (v) => `${v.toFixed(1)} TWh` }),
      chart('All electricity made', `${ES}, yearly, at the generator`, 'y', twh, [line('Electricity made', pw('PALL'))], { zero: true }),
    ]],
    ['Month by month', 'The quickest reading, about three months behind. Each point adds up 12 months, which removes the seasons.', [
      chart('Gas and electricity used, last 12 months', `${ES}, calculated`, 'm', twh, [line('Natural gas', m12('MGAS', 1 / 3600)), line('Electricity', m12('MPOWER', 1e-3), C.s3)], { zero: true }),
      chart('Coal and oil products delivered, last 12 months', `${ES}, calculated`, 'm', (v) => `${v.toFixed(0)} Mt`, [line('Oil products', m12('MOIL', 1e-3), C.accent), line('Lignite', m12('MLIG', 1e-3), C.s2), line('Hard coal', m12('MHARD', 1e-3), C.ref)], { zero: true, tipFmt: (v) => `${v.toFixed(1)} million tonnes` }),
    ]],
  ];
  for (const [title, text, specs, extra] of groups) root.append(...section(title, text, ...(specs.length ? [chartGrid(specs, null).node] : []), ...(extra || [])));
  const cp = combinePanel(groups.flatMap((g) => g[2]), null, { pick: [3, 6] });
  if (cp) root.append(...section('Put them together', 'Any of the series on this page on one chart.', cp.node));
  root.append(note('Source: Eurostat, energy balances (yearly) and monthly energy statistics. A terawatt hour is a billion units on an electricity bill; the US page uses quadrillion British thermal units, and one of those is about 293 terawatt hours. The energy used here includes fuel for flights that leave Germany and for ships. "Hard coal" also covers coke and the gases made from it. "Heat pumps" is the heat they draw from the air and the ground. "Energy industry" is what refineries, coke ovens, blast furnaces, mines and the power industry use or lose themselves. "Plastics, tar and so on" is fuel that is made into things and not burned. "Lost making power" includes losses on the wires. Nuclear is counted as the heat its reactors gave off, and as German production although the uranium was imported, as in the US figures. Wind, solar and hydro are counted by the power they make. "Hard coal" in the power chart includes gases from steelworks. The sources there leave out the power that pumped storage plants give back, because it was made and counted once already. The monthly gas figure is measured with the heat of the steam included, so it is about a tenth higher than the yearly one.'));
}
