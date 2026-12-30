// US > US sector mix: market value, revenue and profit of US-listed companies by sector, from SEC filings.
import { h, legend } from '../charts.js';
import { barChart } from '../bars.js';
import { load } from '../data.js';
import { panel, panels, readingCell, section, note, seg, control, select, table, failed, viewHead } from '../ui.js';
import { controls } from './common.js';
import { mixPlay } from './mixplay.js';
import { GROUPS, GROUP_OF } from './gdpind.js';

export const COL = {
  'Information technology': 'var(--ind-info)', Financials: 'var(--ind-fin)', 'Health care': 'var(--ind-health)',
  'Consumer discretionary': 'var(--ind-cons)', 'Communication services': 'var(--ind-trade)', Industrials: 'var(--ind-mfg)',
  'Consumer staples': 'var(--ind-prof)', Energy: 'var(--ind-mine)', 'Real estate': 'var(--ind-gov)', Materials: 'var(--ind-leis)',
  Utilities: 'var(--ind-other)', Unclassified: 'var(--color-rule-2)',
};
const MEAS = [['float', 'Market value'], ['rev', 'Revenue'], ['ni', 'Net income']];
const MNAME = { float: 'market value (public float)', rev: 'revenue', ni: 'net income' };
const SRC = 'SEC EDGAR, company 10-K filings (XBRL); sectors grouped from SEC SIC codes';
const tn = (bn, d = 1) => `${bn < 0 ? '−' : ''}$${(Math.abs(bn) / 1000).toFixed(d)}T`;
const money = (bn) => (Math.abs(bn) >= 1000 ? tn(bn, 2) : `${bn < 0 ? '−' : ''}$${Math.abs(bn).toFixed(Math.abs(bn) >= 100 ? 0 : 1)}B`);
const pc = (d = 1) => (v) => `${v.toFixed(d)}%`;
const sg = (d = 1) => (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);

export async function sectorMix(root, params, setParam) {
  let d, g;
  try { [d, g] = await Promise.all([load('sector_mix.json'), load('gdp_industry.json').catch(() => null)]); } catch (e) { root.append(failed('Sector mix', e)); return; }
  const Y = d.years.map(String), y1 = Y[Y.length - 1], y0 = Y[0];
  const S = d.sectors.filter((s) => s !== 'Unclassified' || Y.some((y) => d.by_year[y][s]?.n));
  const real = S.filter((s) => s !== 'Unclassified');
  const B = (y) => d.by_year[y];
  const tot = (y, k) => S.reduce((a, s) => a + (B(y)[s]?.[k] || 0), 0);
  const share = (y, s, k) => (B(y)[s][k] / tot(y, k)) * 100;
  const n1 = tot(y1, 'n');

  // ---- tiles
  const big = real.slice().sort((a, b) => B(y1)[b].float - B(y1)[a].float)[0];
  root.append(panels(3,
    readingCell({ label: 'Companies counted', value: n1.toLocaleString('en-US'), deltaText: `${tot(y0, 'n').toLocaleString('en-US')} in ${y0}`, when: `${y1} filings` }),
    readingCell({ label: 'Market value of their public shares (public float)', value: tn(tot(y1, 'float')), deltaText: `${tn(tot(y0, 'float'))} in ${y0}`, when: `${y1} filings` }),
    readingCell({ label: 'Revenue', value: tn(tot(y1, 'rev')), deltaText: `${tn(tot(y0, 'rev'))} in ${y0}`, when: y1 }),
    readingCell({ label: 'Net income', value: tn(tot(y1, 'ni'), 2), deltaText: `${tn(tot(y0, 'ni'), 2)} in ${y0}`, when: y1 }),
    readingCell({ label: 'Net margin, all companies (calculated)', value: pc(1)((tot(y1, 'ni') / tot(y1, 'rev')) * 100), deltaText: `${pc(1)((tot(y0, 'ni') / tot(y0, 'rev')) * 100)} in ${y0}`, when: y1 }),
    readingCell({ label: `Largest sector by market value: ${lc(big)}`, value: pc(1)(share(y1, big, 'float')), deltaText: `${pc(1)(share(y0, big, 'float'))} in ${y0}`, delta: share(y1, big, 'float') - share(y0, big, 'float'), when: `share, ${y1}` })));

  // ---- observations
  const mv = real.map((s) => ({ s, d: share(y1, s, 'float') - share(y0, s, 'float') })).sort((a, b) => b.d - a.d);
  const gap = real.map((s) => ({ s, g: share(y1, s, 'float') - share(y1, s, 'rev') })).sort((a, b) => b.g - a.g);
  const prof = real.slice().sort((a, b) => share(y1, b, 'ni') - share(y1, a, 'ni'))[0];
  const lossN = real.reduce((a, s) => a + (B(y1)[s].loss || 0), 0), niN = real.reduce((a, s) => a + (B(y1)[s].n_ni || 0), 0);
  root.append(...section('What the numbers say', `Written from the filings each time the data updates. ${y1} is the latest year with nearly all annual reports in.`, h('ul', { class: 'insights' },
    h('li', {}, `From ${y0} to ${y1}, ${lc(mv[0].s)} gained the most share of market value (${sg(1)(mv[0].d)} pts, to ${pc(1)(share(y1, mv[0].s, 'float'))}); ${lc(mv[mv.length - 1].s)} lost the most (${sg(1)(mv[mv.length - 1].d)} pts, to ${pc(1)(share(y1, mv[mv.length - 1].s, 'float'))}).`),
    h('li', {}, `${gap[0].s} ${gap[0].s.endsWith('s') ? 'are' : 'is'} ${pc(1)(share(y1, gap[0].s, 'float'))} of market value but ${pc(1)(share(y1, gap[0].s, 'rev'))} of revenue, the widest gap of that kind: investors pay well above the average for each dollar of its sales. ${gap[gap.length - 1].s} ${gap[gap.length - 1].s.endsWith('s') ? 'are' : 'is'} the reverse: ${pc(1)(share(y1, gap[gap.length - 1].s, 'rev'))} of revenue, ${pc(1)(share(y1, gap[gap.length - 1].s, 'float'))} of value.`),
    h('li', {}, `${prof} earned the largest share of net income in ${y1} (${pc(1)(share(y1, prof, 'ni'))}). ${lossN.toLocaleString('en-US')} of the ${niN.toLocaleString('en-US')} companies that reported net income (${pc(0)((lossN / niN) * 100)}) made a loss.`))));

  // ---- the mix played through the years, next to the mix of GDP
  const A = g?.annual, gdp = (y, k) => { const i = A.periods.indexOf(y); return i < 0 ? null : A.rows.filter((r) => r.level === 2 && r.line < 98 && GROUP_OF[r.line] === k).reduce((a, r) => a + (r.share[i] || 0), 0); };
  const byGdp = A ? GROUPS.slice().sort((a, b) => (gdp(A.periods[A.periods.length - 1], b[0]) || 0) - (gdp(A.periods[A.periods.length - 1], a[0]) || 0)) : [];
  root.append(...section('Watch the mix change', 'Press play, or drag the slider. Every column adds up to 100% of its own total.'), mixPlay({
    frames: Y.map((y) => ({ id: y, label: y })), start: params.get('y'), onFrame: (y) => setParam('y', y),
    blocks: [{ title: 'Listed companies: share of', cols: MEAS.map(([key, name]) => ({ key, name })), rows: real.slice().sort((a, b) => B(y1)[b].float - B(y1)[a].float).map((s) => ({ key: s, name: s, color: COL[s] })), val: (k, s, y) => share(y, s, k),
      foot: (y) => `${y}: market value ${tn(tot(y, 'float'))}, revenue ${tn(tot(y, 'rev'))}, net income ${tn(tot(y, 'ni'), 2)}. ${tot(y, 'n').toLocaleString('en-US')} companies.` },
    ...(A ? [{ title: 'The whole economy: share of', cols: [{ key: 'gdp', name: 'GDP' }], rows: byGdp.map(([key, name, color]) => ({ key, name, color })), val: (k, s, y) => gdp(y, s),
      foot: (y) => (gdp(y, 'fin') == null ? `GDP by industry for ${y} is not out yet.` : `Value added in ${y}, Bureau of Economic Analysis. It uses its own list of industries, so the colours match the other table only where the sector is close to the same.`) }] : [])] }));

  // ---- the mix over time
  let meas = MEAS.some(([k]) => k === params.get('v')) ? params.get('v') : 'float';
  let mode = params.get('u') === 'usd' ? 'usd' : 'share';
  const mixP = panel('Sector mix, each year', `${SRC}; market value is public float, measured during each year`);
  mixP.head.after(legend(S.map((s) => ({ name: s, color: COL[s], box: true }))));
  mixP.body.classList.add('tall');
  const drawMix = () => {
    barChart(mixP.body, { cats: Y, stacked: true, label: `${MNAME[meas]} by sector`, yFmt: mode === 'share' ? pc(0) : (v) => `$${v.toFixed(0)}T`,
      series: S.map((s) => ({ name: s, color: COL[s], values: Object.fromEntries(Y.map((y) => [y, mode === 'share' ? share(y, s, meas) * 0.9999 : B(y)[s][meas] / 1000])) })) });
  };
  root.append(...section('How the mix has changed', 'Each year counts every company that reported a public float on its 10-K that year, including companies that later delisted or were taken over.'),
    controls(
      control('Measure', seg(MEAS, meas, (v) => { meas = v; setParam('v', v === 'float' ? null : v); drawMix(); }, 'Measure')),
      control('Show', seg([['share', 'Share of total'], ['usd', '$ trillions']], mode, (v) => { mode = v; setParam('u', v === 'share' ? null : v); drawMix(); }, 'Show'))),
    panels(1, mixP.node));
  drawMix();

  // ---- value vs sales vs profit
  const vsP = panel(`Share of market value, revenue and net income, ${y1}`, SRC);
  const VS = [['float', 'Market value', 'var(--color-accent)'], ['rev', 'Revenue', 'var(--color-cool)'], ['ni', 'Net income', 'var(--color-ok)']];
  vsP.head.after(legend(VS.map(([, n, c]) => ({ name: n, color: c, box: true }))));
  vsP.body.classList.add('tall');
  const ord = real.slice().sort((a, b) => share(y1, b, 'float') - share(y1, a, 'float'));
  const TINY = { 'Information technology': 'Tec', Financials: 'Fin', 'Consumer discretionary': 'Dis', 'Health care': 'Hea', Industrials: 'Ind', 'Communication services': 'Com', 'Consumer staples': 'Sta', Energy: 'Ene', 'Real estate': 'RE', Utilities: 'Uti', Materials: 'Mat' };
  const small = matchMedia('(max-width: 40rem)').matches;
  const SHORT = { 'Information technology': 'Tech', 'Communication services': 'Comm.', 'Consumer discretionary': 'Cons. disc.', 'Consumer staples': 'Staples', 'Health care': 'Health', 'Real estate': 'Real est.' };
  root.append(...section('What investors pay for', 'A sector whose share of market value is far above its share of revenue or profit is one where investors expect faster growth or pay more for each dollar earned.'), panels(1, vsP.node));
  barChart(vsP.body, { cats: ord, catFmt: (s) => (small ? TINY[s] : SHORT[s]) || s, allLabels: true, label: `Share of market value, revenue and net income by sector, ${y1}`, yFmt: pc(0),
    series: VS.map(([k, n, c]) => ({ name: n, color: c, values: Object.fromEntries(ord.map((s) => [s, share(y1, s, k)])) })) });

  // ---- sector table
  const tbl = table([
    { label: 'Sector', get: (s) => h('span', { class: 'swname' }, h('i', { class: 'sw', style: `background:${COL[s]}` }), s) },
    { label: 'Companies', num: true, get: (s) => B(y1)[s].n.toLocaleString('en-US') },
    { label: 'Value', num: true, get: (s) => money(B(y1)[s].float) },
    { label: 'Revenue', num: true, get: (s) => money(B(y1)[s].rev) },
    { label: 'Net income', num: true, get: (s) => money(B(y1)[s].ni) },
    { label: 'Margin', num: true, get: (s) => (B(y1)[s].rev ? pc(1)((B(y1)[s].ni / B(y1)[s].rev) * 100) : 'n/a') },
    { label: 'Value ÷ sales', num: true, get: (s) => (B(y1)[s].rev ? `${(B(y1)[s].float / B(y1)[s].rev).toFixed(1)}×` : 'n/a') },
    { label: 'Value ÷ profit', num: true, get: (s) => (B(y1)[s].ni > 0 ? `${(B(y1)[s].float / B(y1)[s].ni).toFixed(0)}×` : 'loss') },
    { label: `Share vs ${y0}`, num: true, get: (s) => `${sg(1)(share(y1, s, 'float') - share(y0, s, 'float'))} pts`, tone: (s) => (share(y1, s, 'float') - share(y0, s, 'float') > 0.5 ? 'up' : share(y1, s, 'float') - share(y0, s, 'float') < -0.5 ? 'down' : '') },
  ], S.slice().sort((a, b) => B(y1)[b].float - B(y1)[a].float));
  root.append(...section(`Sectors in ${y1}`, 'Value is market value (public float). Margins, multiples and the change in share of value are calculated; multiples run a little below the usual price-to-sales and price-to-earnings ratios.'), tbl);

  // ---- biggest companies
  let pick = real.includes(params.get('k')) ? params.get('k') : big;
  const topBox = h('div');
  const drawTop = () => {
    const rows = d.top?.[y1]?.[pick] || [];
    topBox.replaceChildren(table([
      { label: 'Company', get: (x) => `${x.name}${x.ticker ? ` (${x.ticker.toUpperCase()})` : ''}` },
      { label: 'Market value', num: true, get: (x) => money(x.float) },
      { label: 'Revenue', num: true, get: (x) => (x.rev == null ? 'n/a' : money(x.rev)) },
      { label: 'Net income', num: true, get: (x) => (x.ni == null ? 'n/a' : money(x.ni)) },
      { label: `Share of sector value`, num: true, get: (x) => pc(1)((x.float / B(y1)[pick].float) * 100) },
    ], rows));
  };
  root.append(...section('The largest companies in each sector', `By public float in ${y1} filings. Market value is as reported on the 10-K cover, measured mid-year for most companies.`),
    controls(control('Sector', select(real.map((s) => [s, s]), pick, (v) => { pick = v; setParam('k', v === big ? null : v); drawTop(); }, 'Sector'))), topBox);
  drawTop();

  root.append(note(`Source: SEC EDGAR XBRL "frames", which give one value per company for each calendar year from 10-K filings; fiscal years that do not end in December are aligned to the nearest calendar year. Market value is public float: the market value of shares held by investors other than insiders, which every company states on its 10-K cover, usually as of the end of its second fiscal quarter. It is smaller than total market capitalisation for companies with large insider stakes. Revenue uses each company's reported total revenue; for lenders that report none, interest and dividend income plus non-interest income. Net income is net income attributable to the company. Sectors are grouped from SEC Standard Industrial Classification codes into eleven groups that approximate the GICS sectors; the match is close but not exact (for example, some internet companies are classed by SIC as business services). Blank-check companies (SPACs) are left out. Foreign companies that file 20-F reports are not included. Filing errors are common in this data. Figures given in thousands by mistake are rescaled when that fits the company's sales, implausible ones are left out, and a few large companies' values were read from the filing itself. The few companies that report market value only by share class, such as Fox and Tyson, are missing. The totals are checked every night against the Federal Reserve's value for all US-listed shares and against S&P 500 sector weights. Dollar figures are not adjusted for inflation.`));
}

// a page of its own in the US menu
export const sectormix = { render: (root, params, { setParam }) => {
  root.append(viewHead('US sector mix', 'Which industries make up the US stock market: each sector\'s share of listed companies\' revenue, profit and market value, and how the balance has shifted over ten years.'));
  return sectorMix(root, params, setParam);
} };
