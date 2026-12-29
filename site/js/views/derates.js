// Germany: rates and credit. Same order as the US page. Data: site/data/de_rates.json and de_curve.json from scripts/de.py and de_site.py
// (Bundesbank and European Central Bank), and the Bund yields and exchange rate in de.json.
import { h } from '../charts.js';
import { load, S, combine, fmt, last, at } from '../data.js';
import { viewHead, section, failed, panels, readingCell, note } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { explorer } from './explorer.js';
import { sg } from './regions.js';

const DAY = 864e5, BB = 'Bundesbank', EZB = 'European Central Bank';
const pct = (d) => (v) => `${v < 0 && +v.toFixed(d) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const P1 = pct(1), P2 = pct(2), bp = (v) => `${v < 0 && v.toFixed(0) !== '-0' ? '−' : ''}${Math.abs(v).toFixed(0)} bp`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });

export const derates = { SUBS: [['yields', 'Yields and the curve'], ['history', 'Policy, spreads and credit']], async render(root, params, { setParam, sub, isCurrent }) {
  const H = 'Rates and credit', intro = 'The European Central Bank\'s rate, the German yield curve on any day since 2016, real yields, and what companies, banks, homeowners and other governments pay to borrow.';
  let R, D, cv;
  try { [R, D, cv] = await Promise.all([load('de_rates.json'), load('de.json'), sub === 'yields' ? load('de_curve.json') : null]); } catch (e) { root.append(viewHead(H, intro), failed('German rates', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, [intro, ' For the rate that neither speeds the economy up nor slows it down, see ', h('a', { href: '#markets?s=rstar' }, 'Neutral rate (r*)'), '.']));
  const s = (id) => S(R.series[id] ? R : D, id), dep = s('DEPOSIT'), d2 = s('BUND2'), d10 = s('BUND10');
  if (sub === 'yields') {
    root.append(panels(4, ...[['DEPOSIT', 'ECB deposit rate'], ['BUND2', '2-year Bund'], ['BUND10', '10-year Bund'], ['BUND30', '30-year Bund']].map(([id, n]) => { const p = s(id), b = last(p), a = at(p, b[0] - 30 * DAY), d = a ? (b[1] - a[1]) * 100 : null; return readingCell({ label: n, value: P2(b[1]), delta: d, deltaText: d == null ? null : `${sg(d, 0, ' bp')} in a month`, when: fmt.date(b[0]) }); })));
    const lab = cv.tenors.map((t) => (t < 1 ? `${t * 12}M` : `${t}Y`)), row = Object.fromEntries(cv.dates.map((d, i) => [d, cv.nominal[i]]));
    const ex = explorer({ levels: true, compare: '3,6,12', title: 'German yield curve', src: `${BB}, daily`, key: 'yc', dates: cv.dates, curveOn: (d) => ({ values: Object.fromEntries(lab.map((l, i) => [l, row[d]?.[i] ?? null])) }), catsOf: () => lab, catFmt: Object.assign((c) => c, { header: 'Maturity' }), yFmt: P2, diffFmt: (v) => sg(v * 100, 0, ' bp'), params, setParam });
    root.append(...section('Yield curve', 'The latest yields against 3 months, 6 months and a year ago. Pick any other date to see the curve on that day.', panels(1, ex.node)),
      note('Zero-coupon yields fitted by the Bundesbank from the prices of federal bonds (Bunds) and notes, and published each evening. They can differ from the yield of a single bond quoted in the news: the newest 10-year Bund ', `yields ${P2(last(s('BUND10Q'))[1])}, against ${P2(last(d10)[1])} on the curve. There is no free live feed of Bund yields, so this page shows one reading a day, not intraday quotes.`));
    return;
  }
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const gap = (a, b, lag = 5) => combine(a, [b], (x, y) => (x - y) * 100, lag);
  // a monthly rate against the average Bund yield of the same month
  const month = (p) => { const m = new Map(); for (const [t, v] of p) { const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); (m.get(k) || m.set(k, []).get(k)).push(v); } return [...m].map(([t, v]) => [t, v.reduce((a, b) => a + b, 0) / v.length]); };
  const term = gap(d10, d2), fed = s('FEDERAL'), over = (id) => gap(s(id), fed), abroad = (c) => gap(s('LONG' + c), s('LONGDE'));
  const specs = [
    chart('Policy and market rates', `${EZB}, ${BB}`, 'd', P1, [line('ECB deposit rate', dep, C.accent), line('Overnight rate (€STR)', s('ESTR'), C.ref), line('2-year Bund', d2, C.s3), line('10-year Bund', d10)], { span: true, tall: true, zero: true, tipFmt: P2 }),
    chart('Term spreads', `${BB}, ${EZB} (negative means inverted)`, 'd', bp, [line('10-year minus 2-year', term), line('10-year minus deposit rate', gap(d10, dep), C.s3)], { zero: true }),
    chart('Credit spreads: what others pay over the federal government', `${BB}, calculated from average yields`, 'd', bp, [line('Companies', over('CORP'), C.accent), line('Banks', over('BANKBOND')), line('Mortgage-backed bonds (Pfandbriefe)', over('PFAND'), C.s3), line('Federal states', over('LAENDER'), C.ref)], { zero: true }),
    chart('What other euro governments pay over Germany', `${EZB}, 10-year yields, monthly averages`, 'm', bp, [line('Italy', abroad('IT'), C.accent), line('France', abroad('FR')), line('Spain', abroad('ES'), C.s3)], { zero: true }),
    chart('Real yield and breakeven inflation, to 2033', `${BB}, inflation-linked Bund due in 2033; breakeven calculated`, 'd', P1, [line('Real yield', s('REAL33')), line('Breakeven inflation', s('BE33'), C.s3)], { tipFmt: P2, zero: true }),
    chart('Real yield and breakeven inflation, to 2046', `${BB}, inflation-linked Bund due in 2046; breakeven calculated`, 'd', P1, [line('Real yield', s('REAL46')), line('Breakeven inflation', s('BE46'), C.s3)], { tipFmt: P2, zero: true }),
    chart('Rates on new home loans, by how long the rate is fixed', BB, 'm', P1, [line('Up to 1 year or floating', s('MORT1'), C.ref), line('5 to 10 years', s('MORT10'), C.accent), line('Over 10 years', s('MORT15'))], { tipFmt: P2 }),
    chart('Rates on new business loans', BB, 'm', P1, [line('All loans to companies', s('BIZLOAN'), C.accent), line('Up to €1 million, floating or fixed up to a year', s('BIZSMALL'))], { tipFmt: P2 }),
    chart('What borrowers pay over Bunds', `${BB}, calculated from monthly averages`, 'm', bp, [line('Home loan fixed for 5 to 10 years, over the 10-year Bund', gap(s('MORT10'), month(d10))), line('New business loan over the 2-year Bund', gap(s('BIZLOAN'), month(d2)), C.accent)], { zero: true }),
  ];
  const g = chartGrid(specs, rc.x0); grids.push(g);
  root.append(...section('History', 'Bond yields are daily. Loan rates and the yields of other euro governments are monthly averages.', g.node));
  const cp = combinePanel([chart('ECB deposit rate', '', 'd', P1, [line('Deposit rate', dep)]), chart('2-year Bund', '', 'd', P1, [line('2-year Bund', d2)]), chart('10-year Bund', '', 'd', P1, [line('10-year Bund', d10)]), chart('10-year minus 2-year', '', 'd', bp, [line('Term spread', term)]), chart('Real yield to 2033', '', 'd', P1, [line('Real yield', s('REAL33'))]), chart('Company bonds over federal bonds', '', 'd', bp, [line('Company spread', over('CORP'))]), chart('Italy over Germany', '', 'm', bp, [line('Italy over Germany', abroad('IT'))]), chart('Home loan fixed for 5 to 10 years', '', 'm', P1, [line('Home loan', s('MORT10'))]), chart('Euro against the dollar', '', 'd', (v) => `$${v.toFixed(2)}`, [line('EUR/USD', s('EURUSD'))])], rc.x0, { pick: [2, 5] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any two to four of these on one chart.', cp.node)); }
  root.append(note('The credit spreads compare the average yield on all bonds each group has issued in Germany, whatever their length, so part of a gap can come from longer or shorter bonds and not only from risk. They are not split by credit rating, as the US ones are. The breakeven rate is the ordinary yield for the same number of years, read off the Bundesbank\'s curve, less the yield of the inflation-linked bond; it is the average euro-area inflation (without tobacco) that would make the two pay the same, and it includes a premium for risk and for how easily each bond trades. The €STR starts in October 2019.'));
} };
