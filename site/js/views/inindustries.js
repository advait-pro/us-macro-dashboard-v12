// India, Industry overview: every sector side by side, then a closer read of banking and of energy.
// Data: in.json (output and weight of each sector, who produces it), in_banks.json, in_profit.json and in_energy.json.
import { inPower, inPowerSub } from './powerread.js';
import { h } from '../charts.js';
import { load, S, T, yoy, at, last, fmt } from '../data.js';
import { viewHead, section, table, note, failed } from '../ui.js';
import { renderScroll } from '../scrollstory.js';
import { page, write } from './groups.js';
import { pct, pts } from './ukeconomy.js';
import { inr, fyName, fyPts, line, INDS } from './ineconomy.js';
import { sg } from './regions.js';
import { C } from './common.js';

const Y = 365 * 864e5, P0 = pct(0), P1 = pct(1), P2 = pct(2), rupee = (v) => inr(v), mt = (v) => `${fmt.num(v)} million tonnes of oil equivalent`;
const yearsAgo = (n) => Date.UTC(new Date().getUTCFullYear() - n, 0, 1);
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1), of = (o) => pts(Object.entries(o || {}).sort());
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const onYear = (p) => { const a = last(p), b = at(p, a[0] - Y + 5 * 864e5); return (a[1] / b[1] - 1) * 100; };
const move = (v, d = 1) => (Math.abs(v) < 0.5 * 10 ** -d ? 'unchanged' : `${v > 0 ? 'up' : 'down'} ${Math.abs(v).toFixed(d)}%`);

function banking([u, B, D]) {
  const s = (k) => S(u, k), loan = s('BKLOAN'), dep = s('BKDEP'), gl = onYear(loan), gd = onYear(dep), cd = last(s('BKCD')), ppl = s('LPERS'), ind = s('LIND');
  const bad = of(B.npa.all), pk = bad.reduce((m, p) => (p[1] > m[1] ? p : m)), lb = last(bad), net = of(D.profit.all.net), n1 = last(net), n0 = net[net.length - 2], roa = last(of(D.returns.roa.all)), dn = (n1[1] / n0[1] - 1) * 100;
  const F = B.flow, days = Object.keys(F.total).sort(), end = days[days.length - 1], ago = `${+end.slice(0, 4) - 1}${end.slice(4)}`, sh = (k, d) => (F[k][d] / F.total[d]) * 100, nb = of(F.nbfc);
  const mar = (p) => `March ${new Date(p[0]).getUTCFullYear()}`;
  return [
    { kicker: 'Lending', title: gl > 12 ? 'Bank lending is growing fast' : gl > 8 ? 'Bank lending is growing steadily' : 'Bank lending has slowed', body: [`Banks have ${rupee(last(loan)[1])} of loans outstanding, ${move(gl)} on a year (${fmt.month(last(loan)[0])}). Deposits are ${rupee(last(dep)[1])}, ${move(gd)}.`, `They lend ₹${cd[1].toFixed(0)} for every ₹100 they take in.`],
      link: ['#in-banking?s=banks', 'Banks'], chartTitle: 'Growth on a year, %', chart: { freq: 'm', zero: true, yFmt: P0, tipFmt: P1, series: [line('Loans', yoy(loan), C.accent), line('Deposits', yoy(dep))] } },
    { kicker: 'Who borrows', title: last(ppl)[1] > last(ind)[1] ? 'People now owe more than industry does' : 'Industry owes more than people do', body: [`People owe banks ${rupee(last(ppl)[1])} on homes, cars, gold and cards, ${move(onYear(ppl))} on a year. Industry owes ${rupee(last(ind)[1])}, ${move(onYear(ind))}.`],
      link: ['#in-banking?s=borrowers', 'Who borrows'], chartTitle: 'Bank loans outstanding, ₹ trillions', chart: { freq: 'm', zero: true, yFmt: (v) => `₹${v.toFixed(0)}T`, tipFmt: (v) => `₹${v.toFixed(1)}T`, series: [line('People', ppl.map(([t, v]) => [t, v / 1000]), C.accent), line('Industry', ind.map(([t, v]) => [t, v / 1000]))] } },
    { kicker: 'Bad loans', title: lb[1] < 3 ? 'Few loans are going bad' : lb[1] < pk[1] / 2 ? 'Bad loans are well below their peak' : 'Bad loans are still high', body: [`${P1(lb[1])} of bank loans were more than 90 days late in ${mar(lb)}, against ${P1(pk[1])} in ${mar(pk)}.`],
      link: ['#in-banking?s=banks', 'Banks'], chartTitle: 'Bad loans, % of all loans, end of March', chart: { freq: 'y', zero: true, yFmt: P0, tipFmt: P1, series: [line('All banks', bad, C.accent, { type: 'bar' })] } },
    { kicker: 'Profit', title: dn > 5 ? 'Bank profits are climbing' : dn < -5 ? 'Bank profits have fallen' : 'Bank profits are holding', body: [`Banks made ${rupee(n1[1])} after tax in the year to ${mar(n1)}, ${move(dn, 0)} on the year before. That is ${P1(roa[1])} of their assets.`],
      link: ['#in-banking?s=profit', 'Profit'], chartTitle: 'Net profit, ₹ trillions, financial year ending in March', chart: { freq: 'y', zero: true, x0: T('2016-01-01'), yFmt: (v) => `₹${v.toFixed(0)}T`, tipFmt: (v) => `₹${v.toFixed(2)}T`, series: [line('Net profit', net.map(([t, v]) => [t, v / 1000]), C.accent, { type: 'bar' })] } },
    { kicker: 'Beyond the banks', title: `Banks supply ${P0(sh('bank', end))} of all lending`, body: [`Companies and households owe ${rupee(F.total[end])} in all, counting bonds and loans from abroad. Finance companies that are not banks supply ${P0(sh('nbfc', end))} of it${F.nbfc[ago] ? `, and what they lend is ${move((F.nbfc[end] / F.nbfc[ago] - 1) * 100)} on a year` : ''}.`],
      link: ['#in-banking?s=nonbank', 'Non-bank lenders'], chartTitle: 'Lent by finance companies that are not banks, ₹ trillions', chart: { freq: 'm', zero: true, yFmt: (v) => `₹${v.toFixed(0)}T`, tipFmt: (v) => `₹${v.toFixed(1)}T`, series: [line('Non-bank finance companies', nb.map(([t, v]) => [t, v / 1000]), C.accent)] } },
  ];
}

function energy([E, u]) {
  const ys = Object.keys(E.years).sort(), y1 = ys[ys.length - 1], y0 = ys[0], P = E.printed, D = E.indicators.depend, by = (fn) => fyPts(Object.fromEntries(ys.map((y) => [y, fn(E.years[y], y)])));
  const sup = by((v, y) => P[y].supply), coal = by((v) => v.coal.supply), dug = by((v) => v.coal.prod), oil = fyPts(D['Crude Oil']), gas = fyPts(D['Natural Gas']), ren = by((v) => v.ren.supply), hyd = by((v) => v.hydro.supply), kwh = fyPts(E.indicators.head.Electricity), g = (p) => (last(p)[1] / p[0][1] - 1) * 100;
  const bill = S(u, 'OILM'), m12 = bill.slice(-12).reduce((a, p) => a + p[1], 0), w12 = bill.slice(-24, -12).reduce((a, p) => a + p[1], 0), db = (m12 / w12 - 1) * 100;
  return [
    { kicker: 'Demand', title: `India uses ${P0(g(sup))} more energy than in ${y0}`, body: [`India was supplied with ${mt(last(sup)[1])} in ${y1}. Coal made up ${P0((last(coal)[1] / last(sup)[1]) * 100)} of that.`, 'Firewood, dung and crop waste are not counted.'],
      link: ['#in-energyflows', 'Energy flows'], chartTitle: 'Energy supplied, million tonnes of oil equivalent', chart: { freq: 'y', zero: true, yFmt: (v) => fmt.num(v), series: [line('All energy', sup), line('Coal', coal, C.ref)] } },
    { kicker: 'Coal', title: g(dug) > 30 ? 'India is digging far more coal' : 'Coal output is growing slowly', body: [`Coal output has risen ${P0(g(dug))} since ${y0}. Imports still meet ${P0(last(fyPts(D.Coal))[1])} of the coal India uses, after exports.`],
      link: ['#in-energyflows', 'Energy flows'], chartTitle: 'Coal dug in India and imported, million tonnes of oil equivalent', chart: { freq: 'y', zero: true, yFmt: (v) => fmt.num(v), series: [line('Dug in India', dug, C.accent), line('Imported', by((v) => v.coal.imp))] } },
    { kicker: 'Imports', title: `${P0(last(oil)[1])} of the crude oil comes from abroad`, body: [`India bought ${P1(last(oil)[1])} of its crude oil from abroad in ${y1}, against ${P1(oil[0][1])} in ${y0}. For natural gas the share went from ${P0(gas[0][1])} to ${P0(last(gas)[1])}.`, `Oil imports cost ${fmt.bn(m12)} in the 12 months to ${fmt.month(last(bill)[0])}, ${move(db)} on the 12 months before.`],
      link: ['#in-economy?s=energy', 'Oil and energy'], chartTitle: 'Bought from abroad, net, % of what India uses', chart: { freq: 'y', zero: true, yFmt: P0, tipFmt: P1, series: [line('Crude oil', oil, C.accent), line('Natural gas', gas)] } },
    { kicker: 'Renewables', title: last(ren)[1] > last(hyd)[1] ? 'Sun and wind have overtaken the dams' : 'Dams still make more power than sun and wind', body: [`Solar, wind and other renewables supplied ${(last(ren)[1] / ren[0][1]).toFixed(1)} times as much energy in ${y1} as in ${y0}. They are still only ${P1((last(ren)[1] / last(sup)[1]) * 100)} of the total.`],
      link: ['#in-energyflows', 'Energy flows'], chartTitle: 'Million tonnes of oil equivalent a year', chart: { freq: 'y', zero: true, yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), series: [line('Solar, wind and other', ren, C.accent), line('Hydropower', hyd)] } },
    { kicker: 'Electricity', title: `Each person uses ${P0(g(kwh))} more power than in ${y0}`, body: [`Electricity use was ${fmt.num(last(kwh)[1])} kilowatt hours a person in ${y1}, against ${fmt.num(kwh[0][1])} in ${y0}.`],
      link: ['#in-energyflows', 'Energy flows'], chartTitle: 'Electricity used per person, kilowatt hours a year', chart: { freq: 'y', zero: true, yFmt: (v) => fmt.num(v), series: [line('Per person', kwh, C.accent)] } },
  ];
}

const DEEP = [
  { id: 'banking', name: 'Banking', view: 'in-banking', scene: 'banks', seed: 108, head: ['Indian banks, ', 'in one read'], files: ['in.json', 'in_banks.json', 'in_profit.json'], about: 'Banks, profit, who borrows, non-bank lenders, mutual funds, household wealth and every state', sub: ([u]) => `Banks in India have ${rupee(last(S(u, 'BKLOAN'))[1])} of loans outstanding.`, write: banking },
  { id: 'energy', name: 'Energy', view: 'in-energyflows', scene: 'power', seed: 109, head: ['Indian energy, ', 'in one read'], files: ['in_energy.json', 'in.json'], about: 'Where India\'s energy comes from, what makes its power and who uses it', sub: ([E]) => { const D = fyPts(E.indicators.depend.Overall); return `India buys ${P0(last(D)[1])} of its energy from abroad, after exports.`; }, write: energy },
  { id: 'power', name: 'Power and utilities', view: 'in-power', scene: 'windsolar', seed: 110, head: ['Indian electricity, ', 'in one read'], files: ['in_power.json'], about: 'How power is made, every large station, need and supply, coal stocks, the grid and every state', sub: inPowerSub, write: inPower },
];
const SHORT = { AGR: 'Farming', MIN: 'Mining', MFG: 'Manufacturing', UTL: 'Power, gas, water', CON: 'Construction', TRD: 'Trade and transport', FIN: 'Finance and property', PUB: 'Government, other' }; // chart labels
// the survey of work counts by the 21 standard industries: the same eight sectors, as the national accounts group them
const JOBS = { AGR: 'A', MIN: 'B', MFG: 'C', UTL: 'DE', CON: 'F', TRD: 'GHIJ', FIN: 'KLMN', PUB: 'OPQRSTU' };
const OWN = { 'Households Including NPISH': 'Households and family businesses', 'Private Non-Financial Corporations': 'Private companies', 'General Government': 'Government', 'Public Non-Financial Corporations': 'State-owned companies', 'Private Financial Corporations': 'Private banks and finance', 'Public Financial Corporations': 'State-owned banks and finance' };

export const inindustries = {
  SUBS: [['all', 'All sectors'], ...DEEP.map((x) => [x.id, x.name])],
  async render(root, params, { sub, isCurrent }) {
    const it = DEEP.find((x) => x.id === sub), H = 'Industry overview';
    let D;
    try { D = await Promise.all((it ? it.files : ['in.json', 'in_states.json']).map((f) => load(f))); } catch (e) { root.append(viewHead(H), failed('India industries', e)); return; }
    if (!isCurrent()) return;
    if (it) {
      page(root, { title: H, seed: it.seed, intro: `${it.name}: the main points, each with a link to the full page.`, scene: it.scene, kicker: `India · Industry overview · ${it.name}`, head: it.head, sub: it.sub(D) });
      renderScroll(root, write([() => it.write(D)]).flat());
      root.append(...section(`Go deeper on ${lc(it.name)}`, it.about, h('nav', { class: 'ov-links' }, h('a', { href: `#${it.view}` }, h('b', {}, `${it.name}: full section`), h('span', {}, it.about)))));
      return;
    }
    const u = D[0], G = u.gva, N = u.sections, ys = Object.keys(G.weight.TOTAL).sort(), y1 = ys[ys.length - 1], y0 = ys[0], idx = (k) => of(G.index[k]);
    // the last four quarters against the four before, so one odd quarter does not decide the order
    const four = (k, back = 0) => { const v = idx(k), n = v.length - back; return v.slice(n - 4, n).reduce((a, p) => a + p[1], 0); }, grow = (k) => (four(k) / four(k, 4) - 1) * 100, q = last(idx('TOTAL'))[0];
    const rows = INDS.map((k) => ({ k, name: N[k], share: G.weight[k][y1], was: G.weight[k][y0], g1: grow(k), g10: ((four(k) / four(k, 40)) ** 0.1 - 1) * 100 })), total = grow('TOTAL');
    const big = rows.slice().sort((a, b) => b.share - a.share), hot = rows.slice().sort((a, b) => b.g1 - a.g1), long = rows.slice().sort((a, b) => b.g10 - a.g10), add = rows.map((r) => ({ ...r, c: (r.share * r.g1) / 100 })).sort((a, b) => b.c - a.c), gain = rows.map((r) => ({ ...r, d: r.share - r.was })).sort((a, b) => b.d - a.d);
    const when = `the year to ${fmt.quarter(q)}`, L = ['#in-economy?s=industries', 'GDP by industry'], cold = hot[hot.length - 1], less = gain[gain.length - 1], wy = Object.keys(G.who['General Government']).sort().pop(), who = Object.entries(OWN).map(([k, name]) => ({ label: name, v: G.who[k][wy] })).sort((a, b) => b.v - a.v);
    const M = D[1].mix.IN, my = Object.keys(M).sort().pop(), J = rows.map((r) => ({ ...r, jobs: [...JOBS[r.k]].reduce((a, c) => a + (M[my][c] || 0), 0) })).sort((a, b) => b.jobs - a.jobs), per = J.map((r) => ({ ...r, x: r.share / r.jobs })), agr = per.find((r) => r.k === 'AGR');
    page(root, { title: H, seed: 110, intro: 'Every sector of the Indian economy side by side, then a closer read of banking and energy.', scene: 'industries', kicker: 'India · Industry overview', head: ['Every sector, ', 'side by side'], sub: `${big[0].name} is the largest at ${P1(big[0].share)} of the economy; ${lc(hot[0].name)} grew fastest in ${when} (${sg(hot[0].g1, 1)} after inflation).`.replace(`${lc(hot[0].name)} grew`, hot[0].k === big[0].k ? 'it also grew' : `${lc(hot[0].name)} grew`) });
    renderScroll(root, write([
      () => ({ kicker: 'What India makes', title: big[0].k === 'FIN' ? 'Finance, property and professions come first' : `${big[0].name} comes first`, body: [`The largest parts of the economy in ${y1} were ${list(big.slice(0, 3).map((r) => `${lc(r.name)} (${P1(r.share)})`))}.`], link: L, chartTitle: `Share of the economy in ${y1}, %`, rows: big.map((r) => ({ label: SHORT[r.k], v: r.share })), rowFmt: (v) => v.toFixed(1) }),
      () => ({ kicker: 'Fast and slow', title: `${cold.name.split(',')[0]} ${cold.g1 < 0 ? 'shrank' : 'grew slowest'}`, body: [`In ${when}, after inflation, ${lc(hot[0].name)} grew ${P1(hot[0].g1)} and ${lc(hot[1].name)} ${P1(hot[1].g1)}. ${cold.name} did worst at ${sg(cold.g1, 1)}.`, `Over ten years the leader is ${lc(long[0].name)}, at ${P1(long[0].g10)} a year.`], link: L, chartTitle: 'Real growth over the last four quarters, %', rows: hot.map((r) => ({ label: SHORT[r.k], v: r.g1 })), rowFmt: (v) => sg(v, 1) }),
      () => ({ kicker: 'Who drives growth', title: `${add[0].c / total > 0.3 ? 'One sector supplies much of the growth' : 'Growth is widely spread'}`, body: [`The economy grew ${P1(total)} in ${when}. ${add[0].name} supplied about ${add[0].c.toFixed(1)} points of that and ${lc(add[1].name)} ${add[1].c.toFixed(1)}.`], link: L, chartTitle: 'Points added to growth, calculated', rows: add.map((r) => ({ label: SHORT[r.k], v: r.c })), rowFmt: (v) => v.toFixed(1) }),
      () => ({ kicker: 'A changing mix', title: `${gain[0].name.split(',')[0]}${gain[0].k === 'FIN' ? ', property and professions have' : ' has'} gained the most`, body: [`Between ${y0} and ${y1} ${lc(gain[0].name)} went from ${P1(gain[0].was)} to ${P1(gain[0].share)} of the economy. ${less.name} went from ${P1(less.was)} to ${P1(less.share)}.`, 'Part of the change comes from the new way of measuring the economy, used from 2022-23.'], link: L, chartTitle: `Change in share since ${y0}, points`, rows: gain.map((r) => ({ label: SHORT[r.k], v: r.d })), rowFmt: (v) => sg(v, 1, '') }),
      () => ({ kicker: 'Where people work', title: `${P0(J[0].jobs)} of workers are in ${lc(J[0].name.split(',')[0])}`, body: [`Farming employed ${P0(agr.jobs)} of workers in ${my} and produced ${P0(agr.share)} of the economy in ${y1}. In finance, property and the professions it is the other way round: ${P0(per.find((r) => r.k === 'FIN').jobs)} of workers and ${P0(per.find((r) => r.k === 'FIN').share)} of output, partly because the rent homes would earn is counted there.`], link: ['#in-demographics?s=industries', 'Jobs by industry'], chartTitle: `Share of workers in ${my}, %`, rows: J.map((r) => ({ label: SHORT[r.k], v: r.jobs })), rowFmt: (v) => v.toFixed(0) }),
      () => ({ kicker: 'Who produces it', title: `${who[0].label} produce ${P0(who[0].v)} of it`, body: [`In ${wy} ${lc(who[0].label)} produced ${P1(who[0].v)} of the economy and ${lc(who[1].label)} ${P1(who[1].v)}. Family farms, shops and other firms that are not companies count with households.`], link: L, chartTitle: `Share of the economy in ${wy}, by who produces it, %`, rows: who, rowFmt: (v) => v.toFixed(0) }),
    ]));
    root.append(...section('Built out so far', 'Each has its own overview above and a full section on the left-hand menu.', h('nav', { class: 'ov-links' }, DEEP.map((x) => h('a', { href: `#in-industries?s=${x.id}` }, h('b', {}, x.name), h('span', {}, x.about))), h('a', { href: '#in-economy?s=energy' }, h('b', {}, 'Oil and energy'), h('span', {}, 'What India pays for oil, the fuel it burns and its refineries, month by month')))));
    root.append(...section('Every sector in one table', `Shares are for ${y1}. Growth is after inflation.`, table([
      { label: 'Sector', get: (r) => r.name }, { label: 'Share of the economy', num: true, get: (r) => P1(r.share) }, { label: `Growth, ${when}`, num: true, get: (r) => sg(r.g1, 1), tone: (r) => (r.g1 > 0 ? 'up' : 'down') },
      { label: 'Growth a year, 10 yrs', num: true, get: (r) => sg(r.g10, 1) }, { label: `Workers, ${my}`, num: true, get: (r) => P1(J.find((x) => x.k === r.k).jobs) }, { label: `Share since ${y0}`, num: true, get: (r) => sg(r.share - r.was, 1, ' pts') },
    ], big), note('Source: Ministry of Statistics, national accounts and its yearly survey of work, whose industries this site adds up into the eight sectors. Shares are of value added before inflation. Growth compares the last four quarters with the four before; the GDP by industry page compares the latest quarter with the same one a year earlier, so its rates differ. Points added to growth are the share times that growth, so they are approximate. India publishes quarterly figures for eight sectors, far fewer than the US and the UK. The US page also compares company profits by sector from stock market filings, which India does not publish as an official total.')));
  },
};
