// Global markets: country risk premiums (Damodaran) and what stocks have returned in the long run (Bessembinder). Data: scripts/stocklessons.py.
import { h, timeChart, categoryChart, legend } from '../charts.js';
import { load, T, fmt } from '../data.js';
import { section, failed, panel, panels, readingCell, note, control, select, seg, table } from '../ui.js';
import { controls, C } from './common.js';
import { barChart } from '../bars.js';

const p2 = (v) => `${v.toFixed(2)}%`, p1 = (v) => `${v.toFixed(1)}%`, p0 = (v) => `${v.toFixed(0)}%`;
const sg = (v, d = 2, u = ' pts') => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${u}`;
const a = (href, t) => h('a', { href, target: '_blank', rel: 'noopener' }, t);
const when = (d) => fmt.month(T(d));
const med = (x) => { const s = [...x].sort((i, j) => i - j), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const line = (name, points, color, more = {}) => ({ name, points, color, ...more });
const relegend = (p, items) => { const l = legend(items); if (p.head.nextSibling?.classList?.contains('legend')) p.head.nextSibling.replaceWith(l); else p.head.after(l); };

// ---------------------------------------------------------------- country risk premiums
export async function riskPremiums(root, params, { setParam, isCurrent }) {
  let D;
  try { D = await load('crp.json'); } catch (e) { root.append(failed('Country risk premiums', e)); return; }
  if (!isCurrent()) return;
  const N = D.dates.length - 1, X = D.countries, names = Object.keys(X).sort(), SRC = 'Aswath Damodaran, NYU Stern';
  const hist = (n, k) => X[n].map((r, i) => (r && r[k] != null ? [T(D.dates[i]), r[k]] : null)).filter(Boolean);
  const now = names.filter((n) => X[n][N]), y1 = D.dates.findLastIndex((d) => T(d) <= T(D.dates[N]) - 360 * 864e5);
  const cell = (n) => { const r = X[n][N], b = X[n][y1]; return readingCell({ label: `${n}, country risk premium`, value: p2(r[3]), deltaText: b ? `${sg(r[3] - b[3])} since ${when(D.dates[y1])}` : null, when: `rated ${r[0]}` }); };
  root.append(panels(4, readingCell({ label: 'Mature market equity premium', value: p2(D.base[N]), deltaText: `${sg(D.base[N] - D.base[y1])} since ${when(D.dates[y1])}`, when: when(D.dates[N]) }), cell('India'), cell('United States'), cell('Brazil')),
    note('An equity risk premium is the extra return investors expect for holding shares instead of safe government bonds. Professor Aswath Damodaran of NYU Stern starts from a figure for a mature market, worked out from the price of the S&P 500, then adds a country risk premium based on each government\'s credit rating and how much more shares swing than bonds. Analysts use the total when they value companies in different countries.'));

  // any countries over time
  const pal = [C.accent, C.s1, C.s3, C.ok, 'var(--ind-info)'];
  let pick = (params.get('c') || 'India,Brazil,China,Turkey').split(',').filter((n) => X[n]).slice(0, 5);
  let kind = params.get('k') === 'erp' ? 'erp' : 'crp';
  const cp = panel('', `${SRC}, end of year`, { cls: 'span-all', chartCls: 'tall' }), chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Countries on the chart' });
  const draw = () => {
    cp.head.querySelector('h3').textContent = kind === 'crp' ? 'Country risk premium' : 'Total equity risk premium';
    const s = pick.map((n, i) => line(n, hist(n, kind === 'crp' ? 3 : 2), pal[i]));
    relegend(cp, s);
    timeChart(cp.body, { series: s, yFmt: p0, tipFmt: p2, freq: 'm', zero: kind === 'crp', label: 'Country risk premium by country' });
    chips.replaceChildren(...pick.map((n, i) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'true', style: `--chip:${pal[i]}`, title: `Take ${n} off the chart`, onclick: () => { if (pick.length > 1) { pick = pick.filter((x) => x !== n); keep(); } } }, `${n} ×`)));
    addBox.replaceChildren(control('Add a country', select([['', 'Choose…'], ...names.filter((n) => !pick.includes(n) && hist(n, 3).length > 2).map((n) => [n, n])], '', (v) => { if (v) { pick = [...pick, v].slice(-5); keep(); } }, 'Add a country')));
  };
  const keep = () => { setParam('c', pick.join(',')); draw(); };
  const addBox = h('span');
  root.append(...section('Any country, year by year', `From the end of ${D.dates[0].slice(0, 4)}. Up to five countries at a time; select a name below the chart to take it off.`,
    controls(addBox, control('Show', seg([['crp', 'Country premium'], ['erp', 'Total premium']], kind, (v) => { kind = v; setParam('k', v === 'crp' ? null : v); draw(); }, 'Show'))), panels(1, cp.node)));
  cp.node.append(chips);
  draw();

  // the world as a whole
  const wide = names.filter((n) => X[n].every((r) => r)), m = D.dates.map((d, i) => [T(d), med(wide.map((n) => X[n][i][3]))]);
  const p75 = D.dates.map((d, i) => { const v = wide.map((n) => X[n][i][3]).sort((i2, j) => i2 - j); return [T(d), v[Math.floor(v.length * 0.75)]]; });
  const b = panel('Mature market equity premium', SRC), w = panel('Country risk premiums around the world', `${SRC}; the same ${wide.length} countries throughout, calculated`);
  root.append(...section('The backdrop', 'The mature market premium rises when share prices fall faster than expected profits, as at the end of 2011, 2018 and 2022. Country premiums jumped in 2022, when bond markets charged weaker governments more.', panels(2, b.node, w.node)));
  timeChart(b.body, { series: [line('Mature market premium', D.base.map((v, i) => [T(D.dates[i]), v]), C.accent)], yFmt: p1, tipFmt: p2, freq: 'm', label: 'Mature market premium' });
  const ws = [line('Median country', m, C.s1), line('Riskier end: a quarter are above this', p75, C.accent)]; relegend(w, ws);
  timeChart(w.body, { series: ws, yFmt: p1, tipFmt: p2, freq: 'm', zero: true, label: 'Median country risk premium' });

  // every country on two dates
  let base = Math.max(0, D.dates.findLastIndex((d) => T(d) <= T(D.dates[N]) - 9.4 * 365 * 864e5)), q = '';
  const tb = h('div'), find = h('input', { type: 'search', placeholder: 'Type a name', 'aria-label': 'Find a country', oninput: (e) => { q = e.target.value.trim().toLowerCase(); rows(); } });
  const rows = () => tb.replaceChildren(table([
    { label: '#', num: true, get: (n) => String(ord.indexOf(n) + 1) }, { label: 'Country', get: (n) => n }, { label: 'Rating', get: (n) => X[n][N][0] || 'none' }, { label: 'Default spread', num: true, get: (n) => p2(X[n][N][1]) },
    { label: 'Country premium', num: true, get: (n) => p2(X[n][N][3]) }, { label: 'Total equity premium', num: true, get: (n) => p2(X[n][N][2]) }, { label: `Country premium, ${when(D.dates[base])}`, num: true, get: (n) => (X[n][base] ? p2(X[n][base][3]) : 'n/a') },
    { label: 'Change', num: true, tone: (n) => (X[n][base] ? (X[n][N][3] > X[n][base][3] ? 'neg' : X[n][N][3] < X[n][base][3] ? 'pos' : '') : ''), get: (n) => (X[n][base] ? sg(X[n][N][3] - X[n][base][3]) : 'n/a') },
  ], ord.filter((n) => n.toLowerCase().includes(q)), { onRow: (n) => { if (!pick.includes(n)) { pick = [...pick, n].slice(-5); keep(); } cp.node.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }));
  const ord = now.slice().sort((x, y) => X[x][N][3] - X[y][N][3] || x.localeCompare(y));
  root.append(...section(`Every country, ${when(D.dates[N])}`, `${now.length} countries and territories, lowest premium first. Select one to put it on the chart above.`, controls(control('Compare with', select(D.dates.slice(0, -1).map((d, i) => [String(i), when(d)]).reverse(), String(base), (v) => { base = +v; rows(); }, 'Compare with')), control('Find', find)), panels(1, h('section', { class: 'panel rank-wrap' }, tb))));
  rows();
  root.append(note(h('span', {}, 'Ratings are Moody\'s, or the nearest equivalent from S&P where Moody\'s gives none. The country premium is the default spread times how much more shares swing than bonds in emerging markets. That multiple was fixed at 1.5 from 2002 to 2014 and has been re-estimated each year since, between about 1.1 and 1.6, so part of a change can come from the multiple rather than the country. A premium of zero means a top rating, not that shares are safe. Since Moody\'s cut the US to Aa1 in May 2025, the US has carried a small country premium of its own. Source: ',
    a('https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datacurrent.html', 'Aswath Damodaran\'s data pages'), `, his yearly files for ${D.dates[0].slice(0, 4)} to ${D.dates[N].slice(0, 4)}.`)));
}

// ---------------------------------------------------------------- what stocks return
const STUDIES = [
  ['Bessembinder (2018), Journal of Financial Economics', 'https://wpcarey.asu.edu/department-finance/faculty-research/do-stocks-outperform-treasury-bills', 'US stocks, 1926 to 2016', 'Most stocks returned less over their lifetimes than one-month Treasury bills. The best 4% of companies explain the whole net gain of the market.'],
  ['Bessembinder, Chen, Choi and Wei (2023), Financial Analysts Journal', 'https://ideas.repec.org/a/taf/ufajxx/v79y2023i3p33-63.html', '64,000 stocks worldwide, 1990 to 2020', 'The pattern is global: 55.2% of US stocks and 57.4% of others trailed US Treasury bills, and 2.4% of firms account for all of the $75.7 trillion of net wealth created.'],
  ['Bessembinder, Cooper and Zhang (2023), Journal of Financial Economics', 'https://econpapers.repec.org/RePEc:eee:jfinec:v:147:y:2023:i:1:p:132-158', 'US equity mutual funds, 1991 to 2020', 'The longer the period, the fewer funds beat an S&P 500 index fund: under half in a month, about three in ten over their full history.'],
  ['Bessembinder (2026), working paper: One Hundred Years in the U.S. Stock Markets', 'https://cgodlewski.github.io/100-US-stock-markets/', 'US stocks, 1926 to 2025', 'Wealth creation has become more concentrated: a handful of technology companies account for a growing part of a century of gains.'],
  ['O\'Connell, Nairn and Fletcher (2026), University of Strathclyde', null, 'A critique of the method', 'The share of firms behind the gains depends on when the sample starts and ends, and says nothing about which firms to own. It is a description of the past, not a rule for investing.'],
];
export async function longRun(root, params, { setParam, isCurrent }) {
  let D;
  try { D = await load('stockwealth.json'); } catch (e) { root.append(failed('Long-run stock returns', e)); return; }
  if (!isCurrent()) return;
  const L = D.life, Y = D.years, Z = Y[Y.length - 1], SRC = 'Hendrik Bessembinder, Arizona State University', yr = Z.year;
  const nice = (s) => s.toLowerCase().replace(/\b(corp|inc|co|cos|ltd|new|del|the|stores)\b\.?/g, (x) => ({ stores: 'stores' }[x] || '')).replace(/\s+/g, ' ').trim().replace(/(^|[\s&-])([a-z])/g, (m0, x, c) => x + c.toUpperCase()).replace(/^International Business Machs.*/, 'IBM').replace(/^Wal Mart/, 'Walmart').replace(/^At&t/i, 'AT&T').replace(/^Nvidia/, 'NVIDIA').replace(/^Jpmorgan/, 'JPMorgan').replace(/ &$/, '');
  root.append(panels(4, readingCell({ label: 'Stocks studied', value: fmt.num(L.stocks), when: `every US common stock, 1926 to ${L.year}` }), readingCell({ label: 'Lifetime return of the typical stock', value: `${L.median < 0 ? '−' : ''}${Math.abs(L.median).toFixed(1)}%`, when: 'the median, dividends included' }),
    readingCell({ label: 'Stocks that lost money over their life', value: p1((L.negative / L.stocks) * 100), when: 'calculated' }), readingCell({ label: 'Companies behind half of all net gains', value: String(Z.half), when: `of ${fmt.num(Z.firms)}, to ${yr}` })),
  note('Shares as a whole have made investors a great deal of money. Most individual shares have not. Hendrik Bessembinder of Arizona State University has followed every US stock since 1926 to show how both can be true. The charts below use the figures he publishes with his papers.'));

  const hb = panel('What $1 in each stock turned into, over its whole life', `${SRC}, ${fmt.num(L.stocks)} stocks`, { cls: 'span-all', chartCls: 'tall' });
  root.append(...section('Most stocks lose, a few win enormously', `The average lifetime return is ${fmt.num(L.mean)}%, pulled up by a small number of giant winners. The stock in the middle returned ${L.median.toFixed(1).replace('-', '−')}%, over a typical life of ${L.years.toFixed(1)} years on the exchange.`, panels(1, hb.node)));
  barChart(hb.body, { cats: L.hist.map((x) => x[0]), series: [{ name: 'Stocks', color: C.s1, values: Object.fromEntries(L.hist) }], yFmt: (v) => fmt.num(v), allLabels: true, catFmt: (c) => (window.innerWidth > 700 ? c : c.replace('Lost up to 50%', 'to −50%').replace(/^Lost (\d+)%.*|^Lost (\d+)–.*/, (m, a, b) => `−${a || b}%`).replace('Up to doubled', 'to 2×').replace(/^\d+ to (\d+) times/, 'to $1×').replace(/^Over (\d+) times/, '$1×+')), highlight: (c) => !/^Lost/.test(c), label: 'Number of stocks by lifetime return' });

  // how concentrated
  let y = Y.some((x) => String(x.year) === params.get('y')) ? +params.get('y') : yr;
  const cu = panel('Share of all net gains made by the most valuable companies', SRC, { chartCls: 'tall' }), hf = panel('Companies behind half of all net gains', `${SRC}, by the last year studied`, { chartCls: 'tall' });
  const tb = panel('', SRC, { cls: 'span-all' }); tb.body.classList.remove('chart');
  const cats = [1, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const drawC = () => {
    const W = Y.find((x) => x.year === y), val = (w) => Object.fromEntries(w.curve.filter(([n]) => cats.includes(n)).map(([n, v]) => [n, v]));
    const s = [{ name: `1926 to ${y}`, color: C.accent, values: val(W) }, ...(y === Y[0].year ? [] : [{ name: `1926 to ${Y[0].year}`, color: C.ref, dash: true, values: val(Y[0]) }])];
    relegend(cu, s);
    categoryChart(cu.body, { cats, series: s, yFmt: p0, catFmt: (c, full) => (full ? `The top ${fmt.num(c)}` : c >= 1000 ? `${c / 1000}K` : String(c)), label: 'Share of net wealth created by the top firms' });
    tb.head.querySelector('h3').textContent = `The companies that created the most shareholder wealth, 1926 to ${y}`;
    tb.body.replaceChildren(table([{ label: '#', num: true, get: (r) => String(W.top.indexOf(r) + 1) }, { label: 'Company', get: (r) => nice(r[0]) }, { label: 'Net wealth created', num: true, get: (r) => fmt.tn(r[1] / 1000) }, { label: 'Share of the total', num: true, get: (r) => p2(r[2]) }], W.top));
  };
  root.append(...section('Fewer and fewer companies account for the gains', `Net wealth is the dollars shareholders gained over what the same money would have earned in Treasury bills. The total is ${fmt.tn(Z.net, 1)} to ${yr}. The line passes 100% because the remaining companies, taken together, lost money against bills.`,
    controls(control('Study ending in', seg(Y.map((x) => [x.year, String(x.year)]), y, (v) => { y = v; setParam('y', v === yr ? null : v); drawC(); }, 'Study ending in'))), panels(2, cu.node, hf.node, tb.node)));
  barChart(hf.body, { cats: Y.map((x) => String(x.year)), series: [{ name: 'Companies', color: C.accent, values: Object.fromEntries(Y.map((x) => [String(x.year), x.half])) }], yFmt: (v) => v.toFixed(0), allLabels: true, label: 'Companies behind half of net gains' });
  drawC();

  // odds
  let n = 30;
  const od = h('div', { class: 'panels readings' });
  const miss = (k) => { let p = 1; for (let i = 0; i < n; i++) p *= (Z.firms - k - i) / (Z.firms - i); return p; }; // none of the k in n different companies drawn from all of them
  const drawO = () => od.replaceChildren(
    readingCell({ label: `Chance of holding at least one of the ${Z.half}`, value: p1((1 - miss(Z.half)) * 100), when: 'the companies behind half of all net gains' }),
    readingCell({ label: `Chance of holding at least one of the top ${fmt.num(Z.all)}`, value: p1((1 - miss(Z.all)) * 100), when: 'the companies whose gains equal the whole net total' }),
    readingCell({ label: `Expected number from the top ${fmt.num(Z.all)}`, value: ((n * Z.all) / Z.firms).toFixed(1), when: `among ${n} compan${n === 1 ? 'y' : 'ies'} picked at random` }));
  root.append(...section('What are the odds of owning a big winner?', 'Pick companies at random from all those that have ever been listed. This is a calculation by this site with every company equally likely, not advice.', controls(control('Companies picked', seg([1, 5, 10, 30, 50, 100, 500].map((x) => [x, String(x)]), n, (v) => { n = v; drawO(); }, 'Companies picked'))), od));
  drawO();

  // time
  const won = (rows, title, src) => { const p = panel(title, src); p.body.classList.remove('chart'); p.body.append(table([{ label: 'Company', get: (r) => nice(r[0]) }, { label: 'Years', num: true, get: (r) => r[1].toFixed(0) }, { label: '$1 became', num: true, get: (r) => `$${fmt.num(r[2])}` }, { label: 'A year', num: true, get: (r) => p1(r[3]) }], rows.slice(0, 10))); return p.node; };
  const B = L.best, F = L.fast;
  root.append(...section('Time does more than speed', `The largest lifetime gains came from ordinary-looking yearly returns kept up for a century. ${nice(B[0][0])} returned ${p1(B[0][3])} a year for ${B[0][1].toFixed(0)} years and turned $1 into $${fmt.num(B[0][2])}. ${nice(F[0][0])}, the fastest of the stocks listed for at least 20 years, returned ${p1(F[0][3])} a year for ${F[0][1].toFixed(0)} years and turned $1 into $${fmt.num(F[0][2])}.`,
    panels(2, won(B, 'Largest lifetime gains', SRC), won(F, 'Fastest yearly gains, at least 20 years listed', SRC))));

  // world
  const M = Object.entries(D.world), skip = /Global|Developed|Emerging|North America|^Europe$|Asian Pacific|Homeless/, WK = [['bill', 'Beat Treasury bills'], ['index', 'Beat their market'], ['pos', 'Made any money']];
  let k = 'bill';
  const wp = panel('', `${SRC} and co-authors`, { cls: 'span-all', chartCls: 'tall' }), wt = h('div');
  const mk = M.filter(([x, r]) => !skip.test(x) && r.n >= 300);
  const drawW = () => {
    const s = mk.slice().sort((x, z) => z[1][k] - x[1][k]);
    wp.head.querySelector('h3').textContent = `Share of stocks that ${WK.find((x) => x[0] === k)[1].replace(/^./, (x) => x.toLowerCase())}, 1990 to 2022`;
    const few = window.innerWidth < 700 ? [...s.slice(0, 5), ...s.slice(-5)] : s;
    barChart(wp.body, { cats: few.map((x) => x[0]), series: [{ name: 'Share of stocks', color: C.s1, values: Object.fromEntries(s.map(([x, r]) => [x, r[k]])) }], yFmt: p0, allLabels: window.innerWidth > 900, refLine: 50, highlight: (c) => c === 'India' || c === 'United States', label: 'Share of stocks by market' });
    wt.replaceChildren(table([{ label: 'Market', get: (r) => r[0] }, { label: 'Stocks', num: true, get: (r) => fmt.num(r[1].n) }, { label: 'Typical return', num: true, get: (r) => p1(r[1].median).replace('-', '−') }, { label: 'Made money', num: true, get: (r) => p1(r[1].pos) }, { label: 'Beat bills', num: true, get: (r) => p1(r[1].bill) }, { label: 'Beat market', num: true, get: (r) => p1(r[1].index) }, { label: 'Gains from top 1%', num: true, get: (r) => p0(r[1].top1g * 100) }],
      [...M.filter(([x]) => x === 'Global' || x === 'Developed' || x === 'Emerging'), ...s]));
  };
  root.append(...section('The same is true almost everywhere', 'Returns in US dollars, from 1990 to 2022, for markets with at least 300 stocks. The dashed line is half of all stocks. India and the United States are highlighted.', controls(control('Show', seg(WK, k, (v) => { k = v; drawW(); }, 'Show'))), panels(1, wp.node, h('section', { class: 'panel rank-wrap' }, wt))));
  drawW();

  root.append(...section('What the studies say', 'Read together, they are an argument for owning the whole market, or for accepting that a small portfolio will probably miss the companies that matter. They also show what the figures cannot tell you.',
    panels(1, h('section', { class: 'panel' }, table([{ label: 'Study', get: (r) => (r[1] ? a(r[1], r[0]) : r[0]) }, { label: 'Looks at', get: (r) => r[2] }, { label: 'Finding', get: (r) => r[3] }], STUDIES)))),
  note(h('span', {}, 'Lifetime returns run from a stock\'s first month in the database to its last, with dividends put back in. Losses by companies that failed are included, which most stock indexes and databases of living companies leave out. Gains over Treasury bills are in dollars and favour large and recent companies, because a dollar gained in 2025 counts the same as one gained in 1930. Past concentration does not say which companies come next. Source: ', a(D.page, 'data published by Hendrik Bessembinder at Arizona State University'), '. Shares, counts and odds marked as calculated are worked out here from his figures.')));
}
