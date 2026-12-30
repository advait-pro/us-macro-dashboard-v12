// India > India sector mix: GDP next to the market value, revenue and net profit of listed companies, by sector, since 2014.
// Data: site/data/in_mix.json (Aswath Damodaran, NYU Stern) and the national accounts in in.json.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load } from '../data.js';
import { panel, panels, readingCell, section, note, seg, control, select, table, failed, viewHead } from '../ui.js';
import { controls } from './common.js';
import { mixPlay } from './mixplay.js';
import { COL } from './sectormix.js';

const MEAS = [['cap', 'Market value'], ['rev', 'Revenue'], ['ni', 'Net profit']], MN = { cap: 'market value', rev: 'revenue', ni: 'net profit' };
const GDP = [['FIN', 'Finance, property, professions', 'var(--ind-fin)'], ['AGR', 'Farming, forestry, fishing', 'var(--ind-gov)'], ['TRD', 'Trade, hotels, transport, telecom', 'var(--ind-trade)'], ['MFG', 'Manufacturing', 'var(--ind-mfg)'],
  ['PUB', 'Government and other services', 'var(--ind-prof)'], ['CON', 'Construction', 'var(--ind-leis)'], ['UTL', 'Power, gas and water', 'var(--ind-other)'], ['MIN', 'Mining', 'var(--ind-mine)']];
const SRC = 'Aswath Damodaran, NYU Stern (raw data: S&P Capital IQ)';
const pc = (d = 1) => (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`, sg = (v) => { const x = +v.toFixed(1); return `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)}`; };
const usd = (b) => `${b < 0 ? '−' : ''}${Math.abs(b) >= 1000 ? `$${(Math.abs(b) / 1000).toFixed(2)}T` : `$${Math.abs(b).toFixed(Math.abs(b) >= 100 ? 0 : 1)}B`}`;
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1), are = (s) => (/s$/.test(s) ? 'are' : 'is'), have = (s) => (/s$/.test(s) ? 'have' : 'has');

export const insectormix = { async render(root, params, { setParam, isCurrent }) {
  root.append(viewHead('India sector mix', 'What India\'s economy is made of, and what its stock market is made of: each sector\'s share of GDP and of listed companies\' market value, revenue and net profit, year by year since 2014.'));
  let d, u;
  try { [d, u] = await Promise.all([load('in_mix.json'), load('in.json')]); } catch (e) { root.append(failed('India sector mix', e)); return; }
  if (!isCurrent()) return;
  const Y = d.years.map(String), y0 = Y[0], y1 = Y[Y.length - 1], S = d.sectors, B = (y) => d.by_year[y], W = u.gva.weight;
  const tot = (y, k) => S.reduce((a, s) => a + B(y)[s][k], 0), share = (y, s, k) => (B(y)[s][k] / tot(y, k)) * 100, jan = (y) => `January ${y}`, fy = (y) => `${+y - 1}-${String(y).slice(2)}`;
  const gdp = (y, k) => W[k][fy(y)] ?? null, gy = Y.filter((y) => gdp(y, 'TOTAL') != null).pop();

  // ---- tiles
  const ord = S.slice().sort((a, b) => B(y1)[b].cap - B(y1)[a].cap), big = ord[0];
  root.append(panels(3,
    readingCell({ label: 'Listed companies counted', value: tot(y1, 'n').toLocaleString('en-US'), deltaText: `${tot(y0, 'n').toLocaleString('en-US')} in ${jan(y0)}`, when: jan(y1) }),
    readingCell({ label: 'Their market value', value: usd(tot(y1, 'cap')), deltaText: `${usd(tot(y0, 'cap'))} in ${jan(y0)}`, when: jan(y1) }),
    readingCell({ label: 'Revenue, last 12 months', value: usd(tot(y1, 'rev')), deltaText: `${usd(tot(y0, 'rev'))} in ${jan(y0)}`, when: jan(y1) }),
    readingCell({ label: 'Net profit, last 12 months', value: usd(tot(y1, 'ni')), deltaText: `${usd(tot(y0, 'ni'))} in ${jan(y0)}`, when: jan(y1) }),
    readingCell({ label: 'Net profit per $100 of revenue (calculated)', value: `$${((tot(y1, 'ni') / tot(y1, 'rev')) * 100).toFixed(1)}`, deltaText: `$${((tot(y0, 'ni') / tot(y0, 'rev')) * 100).toFixed(1)} in ${jan(y0)}`, when: jan(y1) }),
    readingCell({ label: `Largest sector by market value: ${lc(big)}`, value: pc()(share(y1, big, 'cap')), deltaText: `${pc()(share(y0, big, 'cap'))} in ${jan(y0)}`, when: jan(y1) })));

  // ---- observations
  const mv = S.map((s) => ({ s, d: share(y1, s, 'cap') - share(y0, s, 'cap') })).sort((a, b) => b.d - a.d), dn = mv[mv.length - 1];
  const gap = S.map((s) => ({ s, g: share(y1, s, 'rev') - share(y1, s, 'cap') })).sort((a, b) => b.g - a.g)[0];
  const worst = Y.flatMap((y) => S.map((s) => ({ y, s, v: B(y)[s].ni }))).sort((a, b) => a.v - b.v)[0], prof = S.slice().sort((a, b) => B(y1)[b].ni - B(y1)[a].ni)[0];
  root.append(...section('What the numbers say', 'Written from the data each time it updates. All shares are calculated.', h('ul', { class: 'insights' },
    h('li', {}, `From ${jan(y0)} to ${jan(y1)}, ${lc(mv[0].s)} gained the most share of market value (${sg(mv[0].d)} pts, to ${pc()(share(y1, mv[0].s, 'cap'))}) and ${lc(dn.s)} lost the most (${sg(dn.d)} pts, to ${pc()(share(y1, dn.s, 'cap'))}).`),
    h('li', {}, `Farming is ${pc()(gdp(gy, 'AGR'))} of GDP but has almost no place on the stock market, because farms are family businesses. A sector's weight in the market says how much of it is run by listed companies, as well as how big it is.`),
    h('li', {}, `${gap.s} ${are(gap.s)} ${pc()(share(y1, gap.s, 'rev'))} of listed revenue and ${pc()(share(y1, gap.s, 'cap'))} of market value, the widest gap of that kind: investors pay far less than average there for each dollar of sales.`),
    h('li', {}, `${prof} ${have(prof)} the largest share of net profit, ${pc()(share(y1, prof, 'ni'))}. The deepest loss of any sector and year was in ${lc(worst.s)}, ${usd(worst.v)} in the 12 months before ${jan(worst.y)}.`))));

  // ---- the play
  root.append(...section('Watch the mix change', 'Press play, or drag the slider. Every column adds up to 100% of its own total.'), mixPlay({
    frames: Y.map((y) => ({ id: y, label: y })), start: params.get('y'), onFrame: (y) => setParam('y', y),
    blocks: [
      { title: 'Listed companies: share of', cols: MEAS.map(([key, name]) => ({ key, name })), rows: ord.map((s) => ({ key: s, name: s, color: COL[s] })), val: (k, s, y) => share(y, s, k),
        foot: (y) => `${jan(y)}: market value ${usd(tot(y, 'cap'))}; revenue ${usd(tot(y, 'rev'))} and net profit ${usd(tot(y, 'ni'))} over the last 12 months. ${tot(y, 'n').toLocaleString('en-US')} companies.` },
      { title: 'The whole economy: share of', cols: [{ key: 'gdp', name: 'GDP' }], rows: GDP.slice().sort((a, b) => gdp(gy, b[0]) - gdp(gy, a[0])).map(([key, name, color]) => ({ key, name, color })), val: (k, s, y) => gdp(y, s), foot: (y) => (gdp(y, 'TOTAL') == null ? `The figures for ${fy(y)} are not out yet.` : `Financial year ${fy(y)}, April to March. The national accounts use eight sectors of their own, so the colours match the other table only where the sector is close to the same.`) },
    ] }));
  root.append(note(`${jan('2015')} is missing: the source has no market value or revenue for it. Telecom losses are why communication services fall far below zero in ${jan('2020')} and ${jan('2021')}: the Supreme Court ruled in October 2019 that phone companies owed the government years of extra licence fees. The way India measures GDP by sector changed from 2022-23, so part of the move in that year is a change of method.`));

  // ---- each year side by side
  let meas = MEAS.some(([k]) => k === params.get('v')) ? params.get('v') : 'cap', mode = params.get('u') === 'usd' ? 'usd' : 'share';
  const P = panel('Sector mix, each January', SRC), drawMix = () => barChart(P.body, { cats: Y, stacked: true, label: `${MN[meas]} by sector`, yFmt: mode === 'share' ? pc(0) : (v) => `$${v >= 1000 || meas !== 'ni' ? `${(v / 1000).toFixed(1)}T` : `${v.toFixed(0)}B`}`,
    series: S.map((s) => ({ name: s, color: COL[s], values: Object.fromEntries(Y.map((y) => [y, mode === 'share' ? share(y, s, meas) * 0.9999 : B(y)[s][meas]])) })) });
  P.head.after(legend(S.map((s) => ({ name: s, color: COL[s], box: true })))); P.body.classList.add('tall');
  root.append(...section('Every year side by side', 'The same shares, stacked. For net profit, sectors that lost money are drawn below zero.'), controls(
    control('Measure', seg(MEAS, meas, (v) => { meas = v; setParam('v', v === 'cap' ? null : v); drawMix(); }, 'Measure')),
    control('Show', seg([['share', 'Share of total'], ['usd', 'US dollars']], mode, (v) => { mode = v; setParam('u', v === 'share' ? null : v); drawMix(); }, 'Show'))), panels(1, P.node));
  drawMix();

  // ---- tables
  const X = (a, b) => (b > 0 ? `${(a / b).toFixed(1)}×` : 'loss'), D = (s) => share(y1, s, 'cap') - share(y0, s, 'cap');
  root.append(...section(`Sectors in ${jan(y1)}`, 'Margins, multiples and the change in share are calculated.', table([
    { label: 'Sector', get: (s) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${COL[s]}` }), s) }, { label: 'Companies', num: true, get: (s) => B(y1)[s].n.toLocaleString('en-US') },
    { label: 'Market value', num: true, get: (s) => usd(B(y1)[s].cap) }, { label: 'Revenue', num: true, get: (s) => usd(B(y1)[s].rev) }, { label: 'Net profit', num: true, get: (s) => usd(B(y1)[s].ni) },
    { label: 'Margin', num: true, get: (s) => pc()((B(y1)[s].ni / B(y1)[s].rev) * 100) }, { label: 'Value ÷ sales', num: true, get: (s) => X(B(y1)[s].cap, B(y1)[s].rev) }, { label: 'Value ÷ profit', num: true, get: (s) => X(B(y1)[s].cap, B(y1)[s].ni) },
    { label: `Share vs ${y0}`, num: true, get: (s) => `${sg(D(s))} pts`, tone: (s) => (D(s) > 0.5 ? 'up' : D(s) < -0.5 ? 'down' : '') }], ord)));
  let pick = S.includes(params.get('k')) ? params.get('k') : big;
  const box = h('div'), I = d.industries[y1], draw = () => box.replaceChildren(table([
    { label: 'Industry', get: ([n]) => n.replace('Oilfield Svcs/Equip.', 'Oil refining and oilfield services').replace('Svcs.', 'services').replace('&', 'and') }, { label: 'Companies', num: true, get: ([, v]) => v[0].toLocaleString('en-US') }, { label: 'Market value', num: true, get: ([, v]) => usd(v[1]) },
    { label: 'Revenue', num: true, get: ([, v]) => usd(v[2]) }, { label: 'Net profit', num: true, get: ([, v]) => usd(v[3]) }, { label: 'Share of sector value', num: true, get: ([, v]) => pc()((v[1] / B(y1)[pick].cap) * 100) }],
  Object.entries(I).filter(([n]) => d.of[n] === pick).sort((a, b) => b[1][1] - a[1][1])));
  root.append(...section('Inside each sector', `The industries that make it up, ${jan(y1)}.`), controls(control('Sector', select(S.map((s) => [s, s]), pick, (v) => { pick = v; setParam('k', v === big ? null : v); draw(); }, 'Sector'))), box);
  draw();
  root.append(note(`Sources: listed companies, ${SRC}, published each January; GDP, Ministry of Statistics, shares of value added before inflation. Market value counts all of a company's shares, including those held by founders and the government. Revenue and net profit cover the last 12 months reported at the time. Money is in US dollars as the source gives it. For ${jan(d.calc[0])} to ${jan(d.calc[d.calc.length - 1])} revenue is calculated: market value divided by the source's price-to-sales ratio. In ${jan('2025')} the source's list leaves out the revenue of banks, brokers and general insurers but its total does not; the difference is counted here as financials. This site groups the source's industries into eleven sectors. A company is counted once, in its main business, so all of Reliance Industries is in energy, including its phone and shop businesses. The source changed some industry names in ${jan('2016')}. Its total market value is within about 2% of the World Bank's from ${jan('2019')}; before that it covered fewer companies and runs 7% to 13% lower.`));
} };
