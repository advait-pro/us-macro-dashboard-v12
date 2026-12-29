// Germany: liquidity. Data: site/data/de_money.json from scripts/de.py (f_money): the weekly balance sheets of the Bundesbank and the Eurosystem,
// and the European Central Bank's TARGET balances, money supply, stress index and exchange rate; plus the overnight rate, Bunds and the DAX.
import { h, timeChart, legend } from '../charts.js';
import { load, S, combine, at, last, percentile, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, readingCell, note } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { sg } from './regions.js';

const DAY = 864e5, BB = 'Bundesbank', EZB = 'European Central Bank';
const bn = (v) => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}€${(Math.abs(v) / 1000).toFixed(2)}T` : `${v < 0 ? '−' : ''}€${Math.abs(v).toFixed(0)}B`), P1 = (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const add = (a, b, lag = 8) => combine(a, [b], (x, y) => x + y, lag);

export async function render(root, params, { setParam, isCurrent }) {
  root.append(viewHead('Liquidity', ['How much central-bank money banks in Germany hold at the Bundesbank, what created it, and where it is going. For what the euro area\'s central bank charges and pays, see ', h('a', { href: '#de-rates?s=history' }, 'Rates and credit'), '.']));
  let M, R, D, K;
  try { [M, R, D, K] = await Promise.all([load('de_money.json'), load('de_rates.json'), load('de.json'), load('de_stocks.json').catch(() => null)]); } catch (e) { root.append(failed('German liquidity', e)); return; }
  if (!isCurrent()) return;
  const B = (id) => S(M, id, 1e-3), res = B('RESERVES'), all = B('XRESERVES'), [t1, v1] = last(res), d = new Date(t1), four = Date.UTC(d.getUTCFullYear() - 4, d.getUTCMonth(), d.getUTCDate());
  const win = res.filter((p) => p[0] >= four), vals = win.map((p) => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), m1 = at(res, t1 - 30 * DAY), rk = percentile(vals, v1), peak = res.reduce((a, b) => (b[1] > a[1] ? b : a));
  const lead = panel('Banks\' money at the Bundesbank, last four years', `${BB}, weekly`, { chartCls: 'tall' });
  const cell = readingCell({ label: 'Banks\' money at the Bundesbank', value: bn(v1), big: true, delta: m1 ? v1 - m1[1] : null, deltaText: m1 ? `${v1 < m1[1] ? '−' : '+'}€${Math.abs(v1 - m1[1]).toFixed(0)}B in a month` : null, when: fmt.date(t1) });
  cell.append(h('p', { class: 'context' }, `${v1 <= lo ? 'The lowest of any week' : `Higher than ${rk}% of weeks`} in the last four years. The four-year range is ${bn(lo)} to ${bn(hi)}.`));
  lead.head.after(legend([{ name: 'Banks\' money', color: C.s1 }, { name: 'Four-year low and high', color: C.ref, dash: true }]));
  root.append(h('div', { class: 'panels lead-reading' }, cell, lead.node));
  timeChart(lead.body, { series: [line('Banks\' money', win), line('Four-year high', [[four, hi], [t1, hi]], C.ref, { dash: true, thin: true }), line('Four-year low', [[four, lo], [t1, lo]], C.ref, { dash: true, thin: true })], yFmt: bn, freq: 'd', x0: four, x1: t1, label: 'Banks\' money at the Bundesbank, four years' });

  const tgt = B('TARGET'), bonds = B('BONDS'), gov = B('GOVCASH');
  root.append(h('div', { style: 'height:var(--space-md)' }), panels(4, ...[[bonds, 'Bonds the Bundesbank bought for monetary policy'], [tgt, 'Owed to the Bundesbank through TARGET'], [gov, 'Government cash at the Bundesbank'], [all, 'Banks\' money across the euro area']].map(([p, label]) => { const b = last(p), a = at(p, b[0] - 365 * DAY); return readingCell({ label, value: bn(b[1]), deltaText: a ? `${b[1] < a[1] ? '−' : '+'}${bn(Math.abs(b[1] - a[1]))} in a year` : null, when: fmt.date(b[0]) }); })));

  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)), '5Y');
  root.append(controls(rc.node));
  const spread = combine(S(R, 'ESTR'), [S(R, 'DEPOSIT')], (a, b) => (a - b) * 100, 5), share = combine(res, [all], (a, b) => (a / b) * 100, 3);
  const specs = [
    chart('What created the money, at the Bundesbank', `${BB}, weekly; TARGET monthly from the ${EZB}`, 'd', bn, [line('Owed by other euro central banks through TARGET', tgt, C.s3), line('Bonds bought for monetary policy', bonds, C.accent), line('Loans to banks', B('LOANS'))], { span: true, tall: true, zero: true }),
    chart('Banks\' money: overnight deposits and current accounts', `${BB}, weekly`, 'd', bn, [line('Deposit facility, which earns the ECB\'s deposit rate', B('FACILITY'), C.accent), line('Current accounts, required reserves included', B('ACCOUNTS'))], { zero: true }),
    chart('Government cash at the Bundesbank', `${BB}, weekly`, 'd', bn, [line('Government deposits', gov, C.s3)], { zero: true }),
    chart('Banknotes put into circulation by the Bundesbank', `${BB}, weekly, calculated`, 'd', bn, [line('Banknotes', add(B('NOTES'), B('NOTESOVER')))]),
    chart('The whole euro area: what the central banks bought and lent', `${BB}, weekly`, 'd', bn, [line('Bonds bought for monetary policy', B('XBONDS'), C.accent), line('Loans to banks', B('XLOANS')), line('Banks\' money', all, C.s3)], { zero: true }),
    chart('Germany\'s share of banks\' money in the euro area', `${BB}, calculated`, 'd', (v) => `${v.toFixed(0)}%`, [line('Held at the Bundesbank', share, C.accent)], { tipFmt: P1 }),
    chart('Money supply of the euro area, growth over a year', EZB, 'm', P1, [line('Cash and money in current accounts (M1)', S(M, 'M1Y'), C.accent), line('Broad money (M3)', S(M, 'M3Y'))], { zero: true }),
    chart('Stress in German financial markets', `${EZB}, CISS; 0 is calm, 1 is a severe crisis`, 'd', (v) => v.toFixed(1), [line('Stress index', S(M, 'STRESS'))], { zero: true, tipFmt: (v) => v.toFixed(3) }),
    chart('Euro against the currencies of trading partners', `${EZB}, broad group, first quarter of 1999 = 100`, 'd', (v) => v.toFixed(0), [line('Euro index', S(M, 'EUROINDEX'))], { tipFmt: (v) => v.toFixed(1) }),
    chart('Overnight rate against the ECB\'s deposit rate', `${EZB}, calculated`, 'd', (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(0)} bp`, [line('€STR minus deposit rate', spread, C.accent)], { zero: true, tipFmt: (v) => sg(v, 1, ' bp') }),
  ];
  const g = chartGrid(specs, rc.x0); grids.push(g);
  const y = at(bonds, last(bonds)[0] - 365 * DAY), fell = y && last(bonds)[1] < y[1];
  root.append(...section('Drivers', `${fell ? `The Bundesbank held ${bn(y[1] - last(bonds)[1])} fewer bonds than a year earlier: when they are repaid, banks' money shrinks with them. ` : ''}Banks' money peaked at ${bn(peak[1])} in ${fmt.month(peak[0])}. Payments from other euro countries add to it, and show up as a claim through TARGET, the system that settles payments between euro central banks. More government cash or more banknotes take money away.`, g.node));
  const more = K ? [chart('DAX', '', 'd', (v) => fmt.num(v), [line('DAX', S(K, 'DAX'))])] : [];
  const cp = combinePanel([chart('Banks\' money at the Bundesbank', '', 'd', bn, [line('Banks\' money at the Bundesbank', res)]), ...specs, ...more, chart('10-year Bund', '', 'd', P1, [line('10-year Bund', S(D, 'BUND10'))])], rc.x0, { pick: [0, 2] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Banks\' money against what created it, stress, the euro or markets.', cp.node)); }
  root.append(note('Germany shares its central bank money with the rest of the euro area, so there is no purely German figure. What is shown is the money that banks keep in accounts at the Bundesbank, some of which belongs to foreign banks with a branch in Germany. The US page subtracts the Treasury\'s cash and reverse repo from the Fed\'s assets. That does not work here, because the Bundesbank\'s assets include gold, which rises and falls with its price, and claims on other central banks, so banks\' money is shown directly. The banknote line adds the notes counted as the Bundesbank\'s share to those it issued beyond that share; many of them are held abroad. The bonds the Bundesbank bought pay low fixed interest, while it pays banks the ECB\'s deposit rate on their money, which is why it has made losses. The stress index measures strain in money, bond, share and currency markets. It is not a financial conditions index like the Chicago Fed\'s on the US page: it says when markets are under strain, not whether money is cheap.'));
}
