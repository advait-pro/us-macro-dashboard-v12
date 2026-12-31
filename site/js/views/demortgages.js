// Germany, Banking, Mortgages. Data: scripts/de.py (f_mortgages) and de_site.py, from the Bundesbank, the European Central Bank and Eurostat.
import { S, T, rolling, combine, last } from '../data.js';
import { table } from '../ui.js';
import { C } from './common.js';

const BB = 'Bundesbank', EZB = 'European Central Bank', ES = 'Eurostat', TERM = 25;
const neg = (v) => (v < 0 ? '−' : ''), pct = (d) => (v) => `${neg(+v.toFixed(d))}${Math.abs(v).toFixed(d)}%`, P0 = pct(0), P1 = pct(1), P2 = pct(2);
const bn = (d) => (v) => `${neg(+v.toFixed(d))}€${Math.abs(v).toFixed(d)}B`, B0 = (v) => bn(0)(v), B1 = (v) => bn(1)(v), eur = (v) => `€${Math.round(v).toLocaleString('en-US')}`, n0 = (v) => v.toFixed(0), n1 = (v) => v.toFixed(1), pts = (v) => `${neg(+v.toFixed(1))}${Math.abs(v).toFixed(1)} pts`;
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const rows = (o) => Object.entries(o || {}).sort().map(([d, v]) => [T(d), v]);
const later = (p, years) => p.map(([t, v]) => { const d = new Date(t); return [Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), 1), v]; });
// what a loan costs a month when it is paid off in equal payments
const monthly = (loan, rate) => { const m = rate / 1200; return m ? (loan * m) / (1 - (1 + m) ** (-12 * TERM)) : loan / (12 * TERM); };
const on2015 = (p) => { const y = p.filter(([t]) => new Date(t).getUTCFullYear() === 2015).map((x) => x[1]), b = y.reduce((a, v) => a + v, 0) / y.length; return p.map(([t, v]) => [t, (v / b) * 100]); };
const quarters = (p) => { const by = new Map(); for (const [t, v] of p) { const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); (by.get(k) || by.set(k, []).get(k)).push(v); } return [...by].filter(([, v]) => v.length === 3).map(([t, v]) => [t, v.reduce((a, b) => a + b, 0) / 3]); };
const LAND = { DE: 'Germany', FR: 'France', IT: 'Italy', ES: 'Spain', NL: 'Netherlands', AT: 'Austria', PL: 'Poland', EU27_2020: 'European Union' };

export function mortgagePage(s, dep, { rates, main, M }) {
  const m = (id, f = 1) => S(M, id, f), r = (id) => S(rates, id), y12 = (p) => rolling(p, 12);
  const all = s('RHOMES'), newRate = s('RHOMESNEW'), fix10 = r('MORT10'), old10 = later(fix10, 10).filter(([t]) => t <= last(fix10)[0]);
  const now = last(fix10)[1], was = last(old10)[1], more = monthly(1e5, now) - monthly(1e5, was);
  const kinds = [['VFLOAT', 'Floating, or fixed for up to a year', C.ref], ['VTO5', '1 to 5 years', C.s3], ['VTO10', '5 to 10 years', C.s1], ['VOVER10', 'Over 10 years', C.accent]].map(([k, n, c]) => [n, c, y12(m(k))]);
  const total = combine(kinds[0][2], kinds.slice(1).map((k) => k[2]), (...v) => v.reduce((a, b) => a + b, 0));
  const long = combine(kinds[3][2], [total], (a, b) => (a / b) * 100, 3), price = on2015(S(main, 'HOUSEPRICE')), rent = on2015(m('RENT'));
  const cost = combine(price, [quarters(fix10)], (p, i) => p * monthly(1, i)), base = cost.filter(([t]) => new Date(t).getUTCFullYear() === 2015), b = base.reduce((a, x) => a + x[1], 0) / base.length, buying = cost.map(([t, v]) => [t, (v / b) * 100]);
  const peak = buying.reduce((a, x) => (x[1] > a[1] ? x : a)), qn = (t) => `Q${Math.floor(new Date(t).getUTCMonth() / 3) + 1} ${new Date(t).getUTCFullYear()}`;
  const tn = M.tenure, yr = Object.keys(tn.OWN.DE).sort().pop(), y = yr.slice(0, 4);
  const where = Object.keys(LAND).map((c) => ({ c, own: tn.OWN[c]?.[yr], loan: tn.OWN_L[c]?.[yr], rent: tn.RENT[c]?.[yr], late: M.behind[c]?.[yr], inc: last(rows(M.toincome[c])) })).sort((a, z) => a.own - z.own);
  const v = (x, f) => (x == null ? 'n/a' : f(x));
  return {
    pick: [0, 6],
    tiles: [[m('VNEW', 1e-3), 'New home loans agreed', B1, 'the month'], [fix10, 'Rate fixed for 5 to 10 years', P2, 'month average'], [long, 'Share of loans fixed for over 10 years', P1, 'last 12 months']],
    groups: [
      ['New loans', 'Money promised in new contracts, before it is paid out. Many contracts are old loans whose fixed term has ended and that carry on at the same bank with a new rate.', [
        chart('New loans, and old loans on new terms, last 12 months', `${EZB}, calculated`, 'm', B0, [line('New loans', y12(m('VNEW', 1e-3))), line('Old loans on new terms', y12(m('VCHANGED', 1e-3)), C.accent)], { zero: true, tipFmt: B1 }),
        chart('How long borrowers fix the rate, share of loans', `${BB}, last 12 months, calculated`, 'm', P0, kinds.map(([n, c, p]) => line(n, combine(p, [total], (a, t) => (a / t) * 100, 3), c)), { zero: true, tipFmt: P1 }),
        chart('Home loans owed, growth over a year', EZB, 'm', P1, [line('Home loans', s('GHOMES'))], { zero: true }),
        chart('Banks making home loans harder to get, less those making it easier', `${EZB}, bank lending survey, % of banks`, 'q', P0, [line('Harder less easier', s('STDHOMES'), C.accent)], { zero: true }),
      ]],
      ['What a new loan charges', 'Most German borrowers fix the rate for more than five years, and many for more than ten. That is longer than in the UK and shorter than the thirty years common in the US.', [
        chart('New loans, by how long the rate is fixed', `${EZB}, average of the month`, 'm', P1, [line('Up to a year', r('MORT1'), C.ref), line('1 to 5 years', r('MORT5'), C.s3), line('5 to 10 years', fix10), line('Over 10 years', r('MORT15'), C.accent)], { zero: true, tipFmt: P2 }),
        chart('Rate on new loans and on all loans still owed', `${EZB}, average of the month`, 'm', P1, [line('New loans', newRate, C.accent), line('All loans', all)], { zero: true, tipFmt: P2 }),
        chart('New loan rate minus the average on all loans', `${EZB}, calculated`, 'm', pts, [line('New minus all', combine(newRate, [all], (a, c) => a - c, 3))], { zero: true, tipFmt: (x) => `${x.toFixed(2)} pts` }),
        chart('A new loan, and an old one on new terms', `${EZB}, average of the month`, 'm', P1, [line('New loan', m('RNEW')), line('Old loan on new terms', m('RCHANGED'), C.accent)], { zero: true, tipFmt: P2 }),
      ]],
      ['When the fixed term runs out', `A rate fixed ten years ago was ${P2(was)}. Fixing again for 5 to 10 years now costs ${P2(now)}. On every €100,000 paid off over ${TERM} years that is ${eur(Math.abs(more))} a month ${more >= 0 ? 'more' : 'less'}. Part of the loan has been repaid by then, so the new rate applies to a smaller sum.`, [
        chart('The rate running out after ten years and the one replacing it', `${EZB}, calculated`, 'm', P1, [line('Rate fixed ten years before', old10), line('Rate fixed now', fix10, C.accent)], { zero: true, tipFmt: P2 }),
        chart('Monthly payment on €100,000, paid off over 25 years', `${EZB}, calculated`, 'm', eur, [line('At the rate fixed for 5 to 10 years', fix10.map(([t, i]) => [t, monthly(1e5, i)]), C.accent)], { zero: true }),
      ]],
      ['Buying against renting', `The first chart puts house prices and loan rates together: what the monthly payment on the same home would be for a buyer who borrows the whole price, with 2015 as 100. ${peak[0] === last(buying)[0] ? `It is at its highest so far, ${n0(peak[1])}, in ${qn(peak[0])}.` : `It was highest in ${qn(peak[0])}, at ${n0(peak[1])}, and stood at ${n0(last(buying)[1])} in ${qn(last(buying)[0])}.`} Rents are for all tenants, most of whom have old contracts; new contracts have risen faster.`, [
        chart('Monthly cost of buying the same home, and rents, 2015 = 100', `${ES} and ${EZB}, calculated`, 'q', n0, [line('Buying', buying, C.accent), line('Rents', quarters(rent))], { full: true, tipFmt: n1 }),
        chart('House prices and rents, 2015 = 100', `${ES}, calculated`, 'q', n0, [line('House prices', price, C.accent), line('Rents', quarters(rent))], { full: true, tipFmt: n1 }),
        chart('House prices against income, long-run average = 100', `${ES}, average since 2000`, 'y', n0, ['DE', 'FR', 'ES', 'NL'].map((c, i) => line(LAND[c], rows(M.toincome[c]), [C.accent, C.s1, C.s3, C.ok][i])), { full: true, tipFmt: n1 }),
      ]],
      ['Who owns and who rents', 'Germany is the only large country in the European Union where more people rent than own. Shares are of people, not of homes.', [
        chart('How people in Germany live', `${ES}, survey, % of people`, 'y', P0, [line('Rent', rows(tn.RENT.DE), C.accent), line('Own, with a loan', rows(tn.OWN_L.DE)), line('Own, no loan', rows(tn.OWN_NL.DE), C.ok)], { full: true, zero: true, tipFmt: P1 }),
        chart('People spending over 40% of their income on housing', `${ES}, survey, % of each group`, 'y', P0, [line('Rent at the market rate', rows(M.heavy.RENT_MKT), C.accent), line('Own, with a loan', rows(M.heavy.OWN_L)), line('Own, no loan', rows(M.heavy.OWN_NL), C.ok)], { full: true, zero: true, tipFmt: P1 }),
        chart('People behind on rent or a home loan in the past year', `${ES}, survey, % of people`, 'y', P0, [line('Germany', rows(M.behind.DE), C.accent), line('European Union', rows(M.behind.EU27_2020), C.ref)], { full: true, zero: true, tipFmt: P1 }),
      ], [
        table([{ label: 'Country', get: (x) => LAND[x.c] }, { label: 'Own', num: true, get: (x) => v(x.own, P1) }, { label: 'of which with a loan', num: true, get: (x) => v(x.loan, P1) }, { label: 'Rent', num: true, get: (x) => v(x.rent, P1) }, { label: 'Behind on rent or loan', num: true, get: (x) => v(x.late, P1) },
          { label: 'Prices against income', num: true, get: (x) => (x.inc ? n0(x.inc[1]) : 'n/a') }], where),
      ]],
    ],
    note: `The table is for ${y}, fewest owners first; prices against income are measured against each country's own average since 2000, so a figure above 100 says that homes are dear for that country, not dearer than next door. The survey was rebuilt in Germany in 2020, so the jumps between 2019 and 2020, such as the fall in tenants with high housing costs, may come from that and not from people's lives. The US page also shows credit scores, refusals, late payments by type of loan, homes taken back and lending by state. This site has found no open official figures on those for Germany; forced sales, for example, are counted by a private firm. For troubled loans of households as a whole, see the Bad loans page.`,
  };
}
