// United Kingdom, Industry overview: every industry side by side, then a closer read of banking, oil and gas, and power.
// Data: uk.json (output and weight of each industry, employees), uk_banking.json, uk_oilgas.json and uk_power.json.
import { h } from '../charts.js';
import { load, S, T, yoy, rolling, combine, at, last, fmt } from '../data.js';
import { viewHead, section, table, note, failed } from '../ui.js';
import { renderScroll } from '../scrollstory.js';
import { page, write } from './groups.js';
import { pct, gbn } from './ukeconomy.js';
import { sg } from './regions.js';
import { C } from './common.js';
import { ukPower, ukPowerSub } from './powerread.js';

const Y = 365 * 864e5, P0 = pct(0), P1 = pct(1), P2 = pct(2);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const yearsAgo = (n) => Date.UTC(new Date().getUTCFullYear() - n, 0, 1);
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const move = (v, d = 1) => (Math.abs(v) < 0.5 * 10 ** -d ? 'unchanged' : `${v > 0 ? 'up' : 'down'} ${Math.abs(v).toFixed(d)}%`);
const onYear = (p) => { const a = last(p), b = at(p, a[0] - Y + 5 * 864e5); return (a[1] / b[1] - 1) * 100; };
const sum = (...p) => p.slice(1).reduce((a, b) => combine(a, [b], (x, y) => x + y, 3), p[0]), minus = (a, b) => combine(a, [b], (x, y) => x - y, 3), share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100, 3);
const link = (sub, name, view) => [`#${view}?s=${sub}`, name];
const HREF = { K: 'banking', B: 'oilgas', D: 'power' };

function banking(D, u) {
  const s = (k, m = 1) => S(D, k, m), B = (k) => s(k, 1e-3), mort = B('LMORT'), people = sum(mort, B('LCARD'), B('LOTHER')), biz = B('LBIZ'), gm = onYear(people), gb = onYear(biz);
  const nw = last(s('RMORTNEW')), old = last(s('RMORT')), save = last(s('RSIGHT')), br = last(S(u, 'BANKRATE')), pre = B('YPRE'), inc = B('YINC'), cost = B('YCOST'), p1 = last(pre), p0 = pre[pre.length - 2], dp = (p1[1] / p0[1] - 1) * 100;
  const off = rolling(B('WALL'), 4), card = rolling(B('WCARD'), 4), free = B('DHFREE'), hh = sum(B('DHSIGHT'), B('DHTIME'), B('DHISA'), free), sh = share(free, hh), dOff = onYear(off), yr = new Date(p1[0]).getUTCFullYear();
  return [
    { kicker: 'Lending', title: gm > 4 ? 'People are borrowing more' : gm > 1 ? 'Lending to people is growing slowly' : 'Lending to people has stalled', body: [`People owe ${gbn(last(people)[1])} on mortgages, cards and other loans, ${move(gm)} on a year (${fmt.month(last(people)[0])}). ${P0((last(mort)[1] / last(people)[1]) * 100)} of it is mortgages.`, `Loans to businesses stand at ${gbn(last(biz)[1])}, ${move(gb)}.`],
      link: link('lending', 'Lending', 'uk-banking'), chartTitle: 'Growth on a year, %', chart: { freq: 'm', zero: true, x0: yearsAgo(10), yFmt: P0, tipFmt: P1, series: [line('People', yoy(people), C.accent), line('Businesses', yoy(biz))] } },
    { kicker: 'Rates', title: nw[1] - old[1] > 0.3 ? 'New mortgages cost more than old ones' : nw[1] - old[1] < -0.3 ? 'New mortgages cost less than old ones' : 'New and old mortgages cost about the same', body: [`A new mortgage costs ${P2(nw[1])} on average and all mortgages together ${P2(old[1])}. Easy-access savings earn ${P2(save[1])}, with Bank Rate at ${P2(br[1])}.`, 'Most mortgages are fixed for two or five years, so a change in Bank Rate takes years to reach everyone.'],
      link: link('rates', 'What banks charge and pay', 'uk-banking'), chartTitle: 'Average rates, %', chart: { freq: 'm', zero: true, x0: yearsAgo(10), yFmt: P0, tipFmt: P2, series: [line('New mortgages', s('RMORTNEW'), C.accent), line('All mortgages', s('RMORT')), line('Easy-access savings', s('RSIGHT'), C.s3)] } },
    { kicker: 'Deposits', title: `${P0(last(sh)[1])} of household deposits earn nothing`, body: [`Households keep ${gbn(last(hh)[1])} in UK banks and building societies, ${move(onYear(hh))} on a year. Of that, ${gbn(last(free)[1])} is in accounts that pay no interest. A year ago the share was ${P0(at(sh, last(sh)[0] - Y + 5 * 864e5)[1])}.`],
      link: link('deposits', 'Deposits', 'uk-banking'), chartTitle: 'Household deposits that earn no interest, % of the total', chart: { freq: 'm', zero: true, yFmt: P0, tipFmt: P1, series: [line('Earning no interest', sh, C.accent)] } },
    { kicker: 'Bad debts', title: dOff > 10 ? 'Banks are writing off more loans' : dOff < -10 ? 'Banks are writing off fewer loans' : 'Write-offs are steady', body: [`Banks gave up ${gbn(last(off)[1], 1)} of loans as lost over the last four quarters, ${move(dOff, 0)} on a year. Credit cards made up ${P0((last(card)[1] / last(off)[1]) * 100)} of it.`],
      link: link('quality', 'Bad debts', 'uk-banking'), chartTitle: 'Written off, last four quarters, £ billions', chart: { freq: 'q', zero: true, x0: yearsAgo(15), yFmt: (v) => gbn(v), tipFmt: (v) => gbn(v, 1), series: [line('All loans', off, C.accent), line('Credit cards', card)] } },
    { kicker: 'Profit', title: dp > 5 ? `Bank profits rose in ${yr}` : dp < -5 ? `Bank profits fell in ${yr}` : `Bank profits held in ${yr}`, body: [`Banks in the UK made ${gbn(p1[1], 1)} before tax in ${yr}, against ${gbn(p0[1], 1)} the year before. They spent ${P0((last(cost)[1] / last(inc)[1]) * 100)} of their income on running themselves.`],
      link: link('profit', 'Profit', 'uk-banking'), chartTitle: 'Profit before tax, £ billions', chart: { freq: 'y', zero: true, yFmt: (v) => gbn(v), tipFmt: (v) => gbn(v, 1), series: [line('Profit before tax', pre, C.accent, { type: 'bar' })] } },
  ];
}

function oilgas(D) {
  const s = (k) => S(D, k, 1e-3), y = (k) => rolling(s(k), 12), mt = (v, d = 1) => `${v.toFixed(d)} million tonnes`, tw = (v) => `${fmt.num(v)} terawatt hours`;
  const o = y('CRUDE'), g = y('GAS'), oy = s('CRUDEY'), pk = oy.reduce((m, p) => (p[1] > m[1] ? p : m)), dO = onYear(o), dG = onYear(g), end = fmt.month(last(o)[0]);
  const net = share(minus(y('GASIN'), y('GASOUT')), minus(sum(y('GAS'), y('GASIN')), y('GASOUT'))), fuel = minus(y('FUELIN'), y('FUELOUT')), made = y('MADE'), homes = y('GASHOMES'), all = y('GASDEMAND'), power = y('GASPOWER');
  const lng = y('LNG'), nor = y('NORPIPE'), gin = y('GASIN'), down = (1 - last(oy)[1] / pk[1]) * 100;
  return [
    { kicker: 'North Sea oil', title: dO < -1 ? 'North Sea oil keeps running down' : dO > 1 ? 'North Sea oil output has picked up' : 'North Sea oil output is holding', body: [`The UK pumped ${mt(last(o)[1])} of oil in the 12 months to ${end}, ${move(dO)} on a year. In ${new Date(pk[0]).getUTCFullYear()} it was ${mt(pk[1], 0)}; by ${new Date(last(oy)[0]).getUTCFullYear()} it was ${P0(down)} lower.`],
      link: link('output', 'North Sea output', 'uk-oilgas'), chartTitle: 'Oil output, million tonnes a year', chart: { freq: 'y', zero: true, yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), series: [line('Crude oil and gas liquids', oy, C.accent, { type: 'bar' })] } },
    { kicker: 'Natural gas', title: `${P0(last(net)[1])} of the gas is bought abroad`, body: [`North Sea gas output was ${tw(last(g)[1])} over the last 12 months, ${move(dG)} on a year. Net imports covered ${P0(last(net)[1])} of what was available.`, 'The share is imports less exports, over output plus imports less exports.'],
      link: link('gas', 'Who uses the gas', 'uk-oilgas'), chartTitle: 'Net imports, % of the gas available, last 12 months', chart: { freq: 'm', zero: true, yFmt: P0, tipFmt: P1, series: [line('Bought abroad, net', net, C.accent)] } },
    { kicker: 'Suppliers', title: last(nor)[1] > last(lng)[1] ? 'Most of it comes down a pipe from Norway' : 'More of it now comes by ship than from Norway', body: [`Norwegian pipelines brought ${P0((last(nor)[1] / last(gin)[1]) * 100)} of the gas imported in the last 12 months and tankers of liquefied gas ${P0((last(lng)[1] / last(gin)[1]) * 100)}.`],
      link: link('trade', 'Imports and exports', 'uk-oilgas'), chartTitle: 'Gas imports, terawatt hours, last 12 months', chart: { freq: 'm', zero: true, x0: yearsAgo(12), yFmt: (v) => fmt.num(v), series: [line('Pipelines from Norway', nor, C.accent), line('Liquefied gas by ship', lng)] } },
    { kicker: 'Refining', title: last(fuel)[1] > 0 ? 'The UK buys more fuel than it sells' : 'The UK sells more fuel than it buys', body: [`UK refineries made ${mt(last(made)[1])} of fuel and other products in the last 12 months, ${move(onYear(made))} on a year. ${last(fuel)[1] > 0 ? `The country also bought ${mt(last(fuel)[1])} more than it sold.` : `The country sold ${mt(-last(fuel)[1])} more than it bought.`}`],
      link: link('refining', 'Refining and fuel', 'uk-oilgas'), chartTitle: 'Made by UK refineries, million tonnes, last 12 months', chart: { freq: 'm', zero: true, x0: yearsAgo(20), yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), series: [line('Refinery output', made, C.accent)] } },
    { kicker: 'Who burns it', title: 'Homes and power stations burn most of the gas', body: [`Homes used ${P0((last(homes)[1] / last(all)[1]) * 100)} of the gas in the last 12 months and power stations ${P0((last(power)[1] / last(all)[1]) * 100)}.`],
      link: link('gas', 'Who uses the gas', 'uk-oilgas'), chartTitle: 'Gas used a month, terawatt hours', chart: { freq: 'm', zero: true, yFmt: (v) => v.toFixed(0), series: [line('Homes', s('GASHOMES'), C.accent), line('Power stations', s('GASPOWER'))] } },
  ];
}

const DEEP = [
  { id: 'banking', name: 'Banking', view: 'uk-banking', scene: 'banks', seed: 105, head: ['UK banks, ', 'in one read'], file: 'uk_banking.json', about: 'Loans, deposits, what banks charge and pay, bad debts, profit and household wealth', sub: (D) => { const p = last(S(D, 'YPRE', 1e-3)); return `Banks in the UK made ${gbn(p[1], 1)} before tax in ${new Date(p[0]).getUTCFullYear()}.`; }, write: banking },
  { id: 'oilgas', name: 'Oil and gas', view: 'uk-oilgas', scene: 'lighthouse', seed: 106, head: ['UK oil and gas, ', 'in one read'], file: 'uk_oilgas.json', about: 'North Sea output, trade, refining, fuel, and who uses the gas', sub: (D) => `The North Sea gave up ${last(rolling(S(D, 'CRUDE', 1e-3), 12))[1].toFixed(0)} million tonnes of oil in the last 12 months.`, write: oilgas },
  { id: 'power', name: 'Power and utilities', view: 'uk-power', scene: 'power', seed: 108, head: ['UK electricity, ', 'in one read'], file: 'uk_power.json', about: 'How power is made, every large station on a map, what is planned, trade, use and prices', sub: ukPowerSub, write: ukPower },
];

// one row for each industry: its weight in the economy, its real growth and its employees
function rowsOf(u) {
  const W = u.gva.weight, ys = Object.keys(W.TOTAL).sort(), y1 = ys[ys.length - 1], y0 = ys[0], pts = (k) => Object.entries(u.gva.index[k] || {}).sort().map(([d, v]) => [T(d), v]);
  const yearly = (k) => { const o = {}; for (const [t, v] of pts(k)) (o[new Date(t).getUTCFullYear()] ||= []).push(v); return Object.entries(o).filter(([, v]) => v.length === 4).map(([y, v]) => [+y, v.reduce((a, b) => a + b, 0) / 4]); };
  const grow = (k) => { const r = rolling(pts(k), 4, 'mean'), a = last(r), b = r[r.length - 5]; return (a[1] / b[1] - 1) * 100; };
  const long = (k) => { const r = rolling(pts(k), 4, 'mean'), a = last(r), b = r[r.length - 41]; return b ? ((a[1] / b[1]) ** 0.1 - 1) * 100 : null; };
  const jobs = (k) => { const p = u.payind[k]; return p ? p[p.length - 1][1] : null; };
  const rows = Object.entries(u.sections).filter(([k]) => W[k] && k !== 'T').map(([k, name]) => ({ k, name, share: W[k][y1] / 10, was: W[k][y0] / 10, g1: grow(k), g10: long(k), jobs: jobs(k) }));
  return { rows, y1, y0, total: grow('TOTAL'), q: last(pts('TOTAL'))[0], yearly };
}

export const ukindustries = {
  SUBS: [['all', 'All industries'], ...DEEP.map((x) => [x.id, x.name])],
  async render(root, params, { sub, isCurrent }) {
    const it = DEEP.find((x) => x.id === sub), H = 'Industry overview';
    let u, D;
    try { [u, D] = await Promise.all([load('uk.json'), it ? load(it.file) : null]); } catch (e) { root.append(viewHead(H), failed('UK industries', e)); return; }
    if (!isCurrent()) return;
    if (it) {
      page(root, { title: H, seed: it.seed, intro: `${it.name}: the main points, each with a link to the full page.`, scene: it.scene, kicker: `UK · Industry overview · ${it.name}`, head: it.head, sub: it.sub(D) });
      renderScroll(root, write([() => it.write(D, u)]).flat());
      root.append(...section(`Go deeper on ${lc(it.name)}`, it.about, h('nav', { class: 'ov-links' }, h('a', { href: `#${it.view}` }, h('b', {}, `${it.name}: full section`), h('span', {}, it.about)))));
      return;
    }
    const { rows, y1, y0, total, q } = rowsOf(u), big = rows.slice().sort((a, b) => b.share - a.share), hot = rows.slice().sort((a, b) => b.g1 - a.g1), long = rows.filter((r) => r.g10 != null).sort((a, b) => b.g10 - a.g10), gain = rows.map((r) => ({ ...r, d: r.share - r.was })).sort((a, b) => b.d - a.d);
    const add = rows.map((r) => ({ ...r, c: (r.share * r.g1) / 100 })).sort((a, b) => b.c - a.c), staff = rows.filter((r) => r.jobs).sort((a, b) => b.jobs - a.jobs), all = staff.reduce((a, r) => a + r.jobs, 0), when = `the year to ${fmt.quarter(q)}`, G = ['#uk-economy?s=industries', 'GDP by industry'], worst = hot[hot.length - 1], M = (v) => `${(v / 1e6).toFixed(1)} million`;
    page(root, { title: H, seed: 107, intro: 'Every UK industry side by side, then a closer read of the ones built out so far.', scene: 'industries', kicker: 'UK · Industry overview', head: ['Every UK industry, ', 'side by side'], sub: `${big[0].name} is the largest at ${P1(big[0].share)} of the economy; ${lc(hot[0].name)} grew fastest in ${when} (${sg(hot[0].g1, 1)} after inflation).` });
    renderScroll(root, write([
      () => ({ kicker: 'What the UK makes', title: `${big[0].name} is the largest industry`, body: [`The largest parts of the UK economy are ${list(big.slice(0, 4).map((r) => `${lc(r.name)} (${P1(r.share)})`))}.`, big[0].k === 'L' ? 'Real estate is so large because it counts the rent that homeowners would pay if they rented their own homes.' : ''], link: G, chartTitle: `Share of the economy in ${y1}, %`, rows: big.slice(0, 11).map((r) => ({ label: r.name, v: r.share })), rowFmt: (v) => v.toFixed(1) }),
      () => ({ kicker: 'Fast and slow', title: `${hot[0].name} grew fastest`, body: [`In ${when}, after inflation, ${lc(hot[0].name)} ${hot[0].g1 >= 0 ? 'grew' : 'shrank'} ${P1(Math.abs(hot[0].g1))} and ${lc(hot[1].name)} ${P1(Math.abs(hot[1].g1))}. ${worst.name} did worst at ${sg(worst.g1, 1)}.`, `Over ten years the leader is ${lc(long[0].name)}, at ${P1(long[0].g10)} a year.`], link: G, chartTitle: 'Real growth over the last four quarters, %', rows: [...hot.slice(0, 5), ...hot.slice(-4)].map((r) => ({ label: r.name, v: r.g1 })), rowFmt: (v) => sg(v, 1) }),
      () => ({ kicker: 'Who drives growth', title: `${add[0].name} added the most to growth`, body: [`The economy grew ${P1(total)} in ${when}. ${add[0].name} supplied about ${add[0].c.toFixed(2)} points of that and ${lc(add[1].name)} ${add[1].c.toFixed(2)}.`, add[add.length - 1].c < -0.005 ? `${add[add.length - 1].name} subtracted ${Math.abs(add[add.length - 1].c).toFixed(2)}.` : ''], link: G, chartTitle: 'Points added to growth, calculated', rows: [...add.slice(0, 7), ...add.slice(-2)].map((r) => ({ label: r.name, v: r.c })), rowFmt: (v) => v.toFixed(2) }),
      () => ({ kicker: 'A changing mix', title: `${gain[0].name} has gained the most since ${y0}`, body: [`Between ${y0} and ${y1} ${lc(gain[0].name)} went from ${P1(gain[0].was)} to ${P1(gain[0].share)} of the economy. ${gain[gain.length - 1].name} went from ${P1(gain[gain.length - 1].was)} to ${P1(gain[gain.length - 1].share)}.`], link: G, chartTitle: `Change in share since ${y0}, points`, rows: [...gain.slice(0, 5), ...gain.slice(-5)].map((r) => ({ label: r.name, v: r.d })), rowFmt: (v) => sg(v, 1, '') }),
      () => ({ kicker: 'Who employs', title: `${staff[0].name} employs the most people`, body: [`${staff[0].name} has ${M(staff[0].jobs)} employees, ${P0((staff[0].jobs / all) * 100)} of the total, and ${lc(staff[1].name)} ${M(staff[1].jobs)}. The self-employed are not counted.`], link: ['#uk-demographics?s=industries', 'Jobs by industry'], chartTitle: 'Employees, millions', rows: staff.slice(0, 10).map((r) => ({ label: r.name, v: r.jobs / 1e6 })), rowFmt: (v) => v.toFixed(1) }),
    ]));
    root.append(...section('Built out so far', 'Each has its own overview above and a full section on the left-hand menu.', h('nav', { class: 'ov-links' }, DEEP.map((x) => h('a', { href: `#uk-industries?s=${x.id}` }, h('b', {}, x.name), h('span', {}, x.about))), h('a', { href: '#uk-energyflows' }, h('b', {}, 'Energy flows'), h('span', {}, 'Where the UK\'s energy comes from and who uses it')))));
    root.append(...section('Every industry in one table', `Shares are for ${y1}. Growth is after inflation.`, table([
      { label: 'Industry', get: (r) => (HREF[r.k] ? h('a', { href: `#uk-industries?s=${HREF[r.k]}` }, r.name) : r.name) }, { label: 'Share of the economy', num: true, get: (r) => P1(r.share) },
      { label: `Growth, ${when}`, num: true, get: (r) => sg(r.g1, 1), tone: (r) => (r.g1 > 0 ? 'up' : 'down') }, { label: 'Growth a year, 10 yrs', num: true, get: (r) => (r.g10 == null ? 'n/a' : sg(r.g10, 1)) }, { label: 'Employees', num: true, get: (r) => (r.jobs ? `${fmt.num(r.jobs / 1000)}K` : 'n/a') }, { label: `Share since ${y0}`, num: true, get: (r) => sg(r.share - r.was, 1, ' pts') },
    ], big), note(`Source: Office for National Statistics, GDP output by industry and HMRC payrolls. Shares are the weights used to add industries up to GDP. Growth compares the last four quarters with the four before, and the points added to growth are the share times that growth, so they are approximate. Finance and insurance is wider than banking, and mining and quarrying is mostly oil and gas. The US page also compares company profits by sector from filings with the stock market regulator; UK companies file accounts one by one and there is no official total for listed companies.`)));
  },
};
