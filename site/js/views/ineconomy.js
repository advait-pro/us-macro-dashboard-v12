// India: the Economy pages. Same order as the US ones, plus the areas that matter more to India (services and money sent home,
// the monsoon and food, imported oil, digital payments). Data: site/data/in*.json from scripts/india.py and scripts/india_site.py.
// Money is in billions of rupees. The financial year runs April to March: yearly figures are dated in the middle of it.
import { h, timeChart, legend } from '../charts.js';
import { load, S, T, yoy, yoyQ, rolling, combine, ratio, fmt, last } from '../data.js';
import { viewHead, section, failed, panels, panel, readingCell, note, control, select, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { barChart } from '../bars.js';
import { pct, pts, quarterly } from './ukeconomy.js';
import { sg } from './regions.js';

export const SUBS = [
  ['growth', 'Growth'], ['industries', 'GDP by industry'], ['services', 'Services and money from abroad'], ['labour', 'Labour'], ['farms', 'Monsoon and food'], ['inflation', 'Inflation'], ['energy', 'Oil and energy'],
  ['rbi', 'Reserve Bank forecasts'], ['housing', 'Housing'], ['autos', 'Autos'], ['consumer', 'Consumer'], ['business', 'Business'], ['payments', 'Digital payments'], ['travel', 'Transport and travel'], ['since1950', 'Since 1950'],
];

export const MOSPI = 'Ministry of Statistics', RBI = 'Reserve Bank of India';
// rupees, from billions: ₹1 trillion is ₹1 lakh crore
// growth over 60% in March to July 2021 only says that factories were shut a year before; left off so the rest can be read
const calm = (p) => p.filter(([t, v]) => t < Date.UTC(2021, 2, 1) || t > Date.UTC(2021, 6, 1) || Math.abs(v) <= 60);
export const inr = (v, d) => (v == null ? 'n/a' : Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}₹${(Math.abs(v) / 1000).toFixed(d ?? (Math.abs(v) >= 1e5 ? 0 : 1))}T` : `${v < 0 ? '−' : ''}₹${fmt.num(Math.abs(v), Math.abs(v) < 10 ? 1 : 0)}B`);
export const usb = (v, d = 0) => fmt.bn(v, d);
export const rs = (v) => `${v < 0 ? '−' : ''}₹${fmt.num(Math.abs(v))}`;
export const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
export const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, minX: Math.min(...series.map((s) => s.points[0]?.[0] ?? Infinity)), ...more }); // a series that starts later than the chosen range fills the chart
export const fyPts = (o) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y.slice(0, 4), 9, 1), o[y]]).filter((p) => p[1] != null); // '2024-25' -> the middle of that financial year
export const fyName = (t) => { const y = new Date(t).getUTCFullYear() - (new Date(t).getUTCMonth() < 3 ? 1 : 0); return `${y}-${String(y + 1).slice(2)}`; };
export const tileRow = (tiles) => panels(3, ...tiles.map(([p, lab, f, when]) => {
  const b = last(p || []);
  if (!b) return readingCell({ label: lab, value: 'n/a' });
  const prev = p[p.length - 2], gap = (prev ? b[0] - prev[0] : 0) / 864e5, d = new Date(b[0]);
  const period = gap > 300 ? (d.getUTCMonth() === 9 ? fyName(b[0]) : String(d.getUTCFullYear())) : gap > 80 ? fmt.quarter(b[0]) : gap > 25 ? fmt.month(b[0]) : fmt.date(b[0]);
  return readingCell({ label: lab, value: f(b[1]), when: `${when}, ${period}`, deltaText: prev ? `previous ${f(prev[1])}` : null });
}));

const P1 = pct(1), mt = (v) => `${fmt.num(v)} Mt`, idx = (v) => v.toFixed(0);
const VAHAN = 'VAHAN, Ministry of Road Transport', P0A = pct(0);
const PPAC = 'Ministry of Petroleum, via data.gov.in', CEA = 'Central Electricity Authority, via data.gov.in', DPIIT = 'Department for Promotion of Industry, via data.gov.in';
const mt1 = (v) => `${v.toFixed(v < 10 ? 1 : 0)} Mt`, mt2 = (v) => `${v.toFixed(2)} Mt`, tw = (v) => `${fmt.num(v)} TWh`;
const GAP = 70 * 864e5; // a line stops where months are missing
const FYNOTE = 'Yearly points are financial years, April to March: the point for 2024 covers April 2024 to March 2025.';

// stacked bars, each date adding up to 100% (or in rupees)
export function mix(title, src, dates, parts, fmtV = pct(0), catFmt = (d) => fmt.month(T(d))) {
  const p = panel(title, src, { cls: 'span-all', chartCls: 'tall' });
  p.head.after(legend(parts.map(([name, color]) => ({ name, color, box: true }))));
  requestAnimationFrame(() => barChart(p.body, { cats: dates, catFmt, series: parts.map(([name, color, values]) => ({ name, color, values })), stacked: true, yFmt: fmtV, label: title }));
  return panels(1, p.node);
}
export const toShare = (dates, parts) => { // each part over the sum of the parts
  const sum = Object.fromEntries(dates.map((d) => [d, parts.reduce((a, p) => a + (p[2][d] || 0), 0)]));
  return parts.map(([n, c, v]) => [n, c, Object.fromEntries(dates.map((d) => [d, ((v[d] || 0) / sum[d]) * 100]))]);
};

const ES = 'Economic Survey 2025-26';
// how full the large reservoirs are: scripts/india_water.py
function waterGroup(w) {
  if (!w?.october) return [];
  const src = 'Central Water Commission, via data.gov.in, calculated', day = (o) => Object.entries(o).sort().map(([d, v]) => [Date.parse(`${d}T00:00:00Z`), v]);
  const oct = (b) => Object.entries(w.october[b]).sort().map(([y, v]) => [Date.UTC(+y, 9, 1), v]), us = day(w.usual), o = { zero: true, full: true, tipFmt: P1 };
  const river = (name, b, color) => line(name, oct(b), color, { dots: true, maxGap: 400 * 864e5 });
  return [['Water in the reservoirs', `How full ${w.count} large reservoirs are on the first of the month. They fill in the rains and are drawn down for winter crops, power and drinking water until the next June.`, [
    chart('Share of capacity filled', src, 'm', pct(0), [line('All reservoirs that reported', day(w.full), C.s1, { dots: 2, maxGap: 100 * 864e5 })], { ...o, span: true }),
    chart('Against the usual level for the time of year', src, 'm', pct(0), [line('Water held / the average for that month since 2012', us, C.accent, { dots: 2, maxGap: 100 * 864e5 }), line('Usual', us.map(([t]) => [t, 100]), C.ref, { dash: true })], { full: true, span: true, tipFmt: P1 }),
    chart('On 1 October, as the rains end: southern rivers', src, 'y', pct(0), [river('Krishna', 'krishna', C.s1), river('Cauvery', 'cauvery', C.accent)], o),
    chart('On 1 October, as the rains end: north and centre', src, 'y', pct(0), [river('Ganga', 'ganga', C.s1), river('Narmada', 'narmada', C.accent)], o),
  ], note(`The national list in this file ends in ${new Date(us[us.length - 1][0]).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}. Not every reservoir reports each month, so a month is shown only when at least 70% of the capacity reported and those reservoirs are normally about as full as the whole list; the gaps are months that fall short. Usual is each reservoir's own average for that month since 2012, not the ten-year average the Commission prints.`)]];
}
function pages(u, st, sv) {
  const y = (k) => fyPts(sv?.y?.[k]), m = (k) => pts(sv?.m?.[k] || []);
  const au = st?.kind ? st : null, reg = (k, o = au?.kind) => pts(Object.entries(o?.[k] || {}).sort()), regAll = pts(Object.entries(au?.total || {}).sort());
  const evs = au ? combine(reg('ev', au.fuel), [pts(Object.entries(au.fueltotal).sort())], (a, b) => (a / b) * 100, 3) : [];
  const th = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 1e4 ? 1 : 2)}M` : `${fmt.num(v)}K`);
  const s = (id, k = 1) => S(u, id, k);
  const roll = (id) => { const r = rolling(go(id), 12); return r.slice(12).map(([t, v], i) => [t, (v / r[i][1] - 1) * 100]); };
  const go = (id) => pts(st?.series?.[id] || []);
  const sh4 = (k) => ratio(rolling(s(k), 4), rolling(s('GDPC'), 4)); // share of GDP over four quarters, which removes the swings within a year
  const gva = (k) => pts(Object.entries(u.gva.index[k]).sort());
  const inw = (k) => pts(Object.entries(st?.work?.[k]?.IN || {}).sort());
  const bopq = (k, side = 'n') => pts(u.bop[k]?.[side]), bopy = (k) => fyPts(u.bop[k]?.y);
  const oil12 = combine(rolling(s('OILM'), 12), [rolling(s('OILX'), 12)], (a, b) => a - b);
  const NEWBASE = 'India moved its national accounts to a 2022-23 base in 2026. Growth rates are the ones published at the time; levels before April 2022 are the old series scaled to join the new one, which this site calculates.';
  return {
    growth: {
      pick: [0, 6],
      intro: 'How fast the Indian economy is growing. The Ministry of Statistics publishes GDP by quarter, about two months after the quarter ends. Growth is on the same quarter a year earlier, which is how India reports it, so it is not comparable with the US quarterly figure.',
      tiles: [[s('GDPY'), 'Real GDP, year over year', P1, MOSPI], [s('GDPCY'), 'Nominal GDP, year over year', P1, 'before inflation'], [s('IIPY'), 'Industrial output, year over year', P1, MOSPI]],
      groups: [
        ['Output', 'Each quarter against the same quarter a year before.', [
          chart('Real GDP growth, year over year', MOSPI, 'q', P1, [line('Real GDP', s('GDPY'), C.s1, { type: 'bar' })], { span: true }),
          chart('Nominal GDP, year over year', MOSPI, 'q', P1, [line('Nominal GDP', s('GDPCY'))], { zero: true }),
          chart('Industrial output, year over year', MOSPI, 'm', P1, [line('Industrial output', calm(s('IIPY')))], { zero: true }),
          chart('Leading indicator', 'OECD, long-term average = 100', 'm', idx, [line('Composite leading indicator', s('LEAD'))], { tipFmt: (v) => v.toFixed(2) }),
          chart('Size of the economy, last four quarters', `${MOSPI}, before inflation`, 'q', (v) => inr(v), [line('Nominal GDP', rolling(s('GDPC'), 4))]),
        ]],
        ['What drives it', 'Household spending is more than half of GDP and investment about a third.', [
          chart('Real growth by type of spending, year over year', MOSPI, 'q', P1, [line('Households', s('CONSY'), C.accent), line('Investment', s('GFCFY')), line('Government', s('GOVTY'), C.s3)], { zero: true, span: true, tall: true }),
          chart('Exports and imports, real growth, year over year', MOSPI, 'q', P1, [line('Exports', s('EXPTY')), line('Imports', s('IMPTY'), C.accent)], { zero: true }),
          chart('Share of GDP by type of spending', `${MOSPI}, last four quarters`, 'q', pct(0), [line('Households', sh4('CONSC'), C.accent), line('Investment', sh4('GFCFC')), line('Government', sh4('GOVTC'), C.s3)], { tipFmt: P1 }),
        ]],
      ],
      note: `${NEWBASE} India has no official running estimate of the current quarter like GDPNow. Rates over 60% from March to July 2021 are left off the output charts: they only say that factories were shut a year before.`,
    },
    services: {
      pick: [0, 3],
      intro: 'Software and business services are what India sells most of to the world, and money sent home by Indians working abroad is the largest flow of its kind anywhere. Together they pay for most of the gap in goods trade.',
      tiles: [[rolling(s('SX'), 12), 'Services exports, last 12 months', (v) => usb(v), RBI], [combine(rolling(s('SX'), 12), [rolling(s('SM'), 12)], (a, b) => a - b), 'Services surplus, last 12 months', (v) => usb(v), RBI], [bopy('REMIT'), 'Money sent home, net', (v) => usb(v), RBI]],
      groups: [
        ['Services', 'Monthly figures in US dollars, as the Reserve Bank reports them.', [
          chart('Exports and imports of services, a month', RBI, 'm', (v) => usb(v), [line('Exports', s('SX'), C.accent), line('Imports', s('SM'))], { span: true, tipFmt: (v) => usb(v, 1) }),
          chart('Goods and services balances, last 12 months', `${RBI}, Ministry of Commerce`, 'm', (v) => usb(v), [line('Services', combine(rolling(s('SX'), 12), [rolling(s('SM'), 12)], (a, b) => a - b), C.accent), line('Goods', combine(rolling(s('GX'), 12), [rolling(s('GM'), 12)], (a, b) => a - b))], { zero: true }),
          chart('Software and business services, net exports a quarter', RBI, 'q', (v) => usb(v), [line('Software', bopq('SOFT'), C.accent), line('Business services', bopq('BIZ'))], { zero: true, tipFmt: (v) => usb(v, 1) }),
          chart('Output of services industries, real growth on a year', MOSPI, 'q', P1, [line('Finance, real estate and professional', yoyQ(gva('FIN')), C.accent), line('Trade, hotels, transport and communication', yoyQ(gva('TRD'))), line('Government and other services', yoyQ(gva('PUB')), C.s3)], { zero: true, span: true }),
        ]],
        ['Money from Indians abroad', 'Workers\' transfers home, and deposits that Indians abroad keep in Indian banks.', [
          chart('Money sent home, net, a financial year', RBI, 'y', (v) => usb(v), [line('Private transfers, net', bopy('REMIT'), C.s1, { type: 'bar' })]),
          chart('Money sent home, gross, a quarter', RBI, 'q', (v) => usb(v), [line('Private transfers received', bopq('REMIT', 'x'), C.accent)], { zero: true, tipFmt: (v) => usb(v, 1) }),
          chart('Deposits of Indians abroad in Indian banks', RBI, 'm', (v) => usb(v), [line('Outstanding', s('NRI'))]),
          chart('Money residents send out under the personal allowance, a month', `${RBI}, Liberalised Remittance Scheme`, 'm', (v) => usb(v, 1), [line('Sent abroad', s('LRS'))]),
        ]],
      ],
      note: `The Reserve Bank publishes services trade by month and the breakdown by type by quarter. Deposits of Indians abroad jumped between July and September 2026 because the Reserve Bank offered banks cheap protection against the rupee falling on new foreign-currency deposits of three to five years; it closed that offer on August 31. ${FYNOTE}`,
    },
    labour: {
      pick: [0, 3],
      intro: 'Who is working, what kind of work it is and what it pays. India has measured jobs every month only since April 2025; the yearly survey goes back to 2017-18.',
      tiles: [[s('UNEMP'), 'Unemployment rate', P1, 'age 15 and over'], [s('PART'), 'Working or looking for work', P1, 'age 15 and over'], [inw('wage'), 'Average pay in a regular job, a month', rs, MOSPI]],
      groups: [
        ['Month by month', 'The monthly survey asks about the past week.', [
          chart('Unemployment rate', MOSPI, 'm', P1, [line('India', s('UNEMP'), C.accent), line('Cities and towns', s('UNEMPU')), line('Villages', s('UNEMPR'), C.s3)], { span: true }),
          chart('Working or looking for work: women and men', MOSPI, 'm', pct(0), [line('Men', s('PARTM')), line('Women', s('PARTF'), C.accent)], { tipFmt: P1 }),
          chart('Unemployment, ages 15 to 29', MOSPI, 'm', P1, [line('Ages 15 to 29', s('UNEMPY15'), C.accent), line('Everyone 15 and over', s('UNEMP'), C.ref)]),
        ]],
        ['Over the years', 'The yearly survey counts someone as employed if they usually work, so its unemployment rate runs lower than the monthly one. Years ran July to June until 2021-22; calendar years follow.', [
          chart('Women working or looking for work', MOSPI, 'y', pct(0), [line('Women', s('PARTAF'), C.accent), line('Everyone', s('PARTA'), C.ref)], { tipFmt: P1 }),
          chart('Unemployment rate, yearly survey', MOSPI, 'y', P1, [line('Unemployment', s('UNEMPA'))], { zero: true }),
          chart('Cities: working or looking for work', `${MOSPI}, by quarter`, 'q', pct(0), [line('Men', s('PARTQM')), line('Women', s('PARTQF'), C.accent)], { tipFmt: P1 }),
          chart('Kind of work', `${MOSPI}, share of all workers`, 'y', pct(0), [line('Self-employed, including on family farms', inw('self'), C.accent), line('Regular wage or salary', inw('regular')), line('Casual labour', inw('casual'), C.s3)], { tipFmt: P1 }),
        ]],
        ['Payrolls', 'The provident fund is the retirement scheme for regular jobs, mostly at firms with 20 or more staff. Joining it means a job has moved onto the books, which is not always a new job. Early 2020 shows the lockdown. Figures are revised for months.', [
          chart('People added to provident fund payrolls, a month', `Employees' Provident Fund Organisation, via the ${ES}`, 'm', (v) => `${v.toFixed(1)}M`, [line('Joined or came back, minus left', m('PAYROLL'), C.s1, { type: 'bar' })], { span: true, tipFmt: (v) => `${v.toFixed(2)}M` }),
        ]],
        ['Pay', 'Before inflation. Figures to 2021-22 are the average of the four quarters of the survey, which this site calculates.', [
          chart('Average pay in a regular job, a month', MOSPI, 'y', rs, [line('Regular wage or salary', inw('wage'))]),
          chart('Average pay for casual work, a day', MOSPI, 'y', rs, [line('Casual labour', inw('daily'), C.accent)]),
        ]],
      ],
      note: 'India publishes no monthly count of all jobs, vacancies or jobless claims that is open to use, so the survey rates and the provident fund stand in for the US charts of those. The quarterly chart for cities has no figure for men from April to September 2025, because the ministry\'s table files other numbers there.',
    },
    farms: {
      pick: [0, 4],
      intro: 'Farming employs more than four in ten Indian workers and food is over a third of what the average household buys, so the June to September rains reach growth, prices and incomes.',
      tiles: [[s('MONSOON'), 'Rain, June to September', (v) => `${fmt.num(v)} mm`, 'India Meteorological Department'], [s('GRAIN'), 'Foodgrain harvest', mt, RBI], [s('FOODY'), 'Food prices, year over year', P1, MOSPI]],
      groups: [
        ['Rain and harvests', 'The monsoon brings about three-quarters of the year\'s rain.', [
          chart('Monsoon rain, June to September', 'India Meteorological Department, via the Ministry of Statistics', 'y', (v) => `${fmt.num(v)} mm`, [line('June to September', s('MONSOON'), C.s1, { type: 'bar' }), line('Average of the years shown', s('MONSOON').map(([t], _, a) => [t, a.reduce((x, q) => x + q[1], 0) / a.length]), C.ref, { dash: true })], { span: true }),
          chart('Foodgrain harvest, a year', `${RBI}, Ministry of Agriculture`, 'y', mt, [line('All foodgrains', s('GRAIN'), C.accent)], { zero: true }),
          chart('Rice, wheat and pulses', `${RBI}, Ministry of Agriculture`, 'y', mt, [line('Rice', s('RICE')), line('Wheat', s('WHEAT'), C.accent), line('Pulses', s('PULSES'), C.s3)], { zero: true }),
          chart('Farm output, real growth on a year', MOSPI, 'q', P1, [line('Farming, forestry and fishing', yoyQ(gva('AGR')), C.s1, { type: 'bar' })]),
          chart('Government grain stocks', `${RBI}, Food Corporation of India`, 'y', mt, [line('Rice', s('STOCKRICE', 0.1)), line('Wheat', s('STOCKWHEAT', 0.1), C.accent)], { zero: true, tipFmt: (v) => `${v.toFixed(1)} Mt` }),
        ]],
        ...waterGroup(st),
        ['Milk, eggs and fish since 1950', 'India produces more milk than any other country. Before 2006 there is one point every ten years.', [
          chart('Milk, a year', `Department of Animal Husbandry, via the ${ES}`, 'y', mt, [line('Milk', y('MILK'), C.s1)], { zero: true, full: true, tipFmt: (v) => `${v.toFixed(1)} Mt` }),
          chart('Fish, a year', `Department of Fisheries, via the ${ES}`, 'y', mt, [line('Fish', y('FISH'), C.accent)], { zero: true, full: true, tipFmt: (v) => `${v.toFixed(1)} Mt` }),
          chart('Eggs, a year', `Department of Animal Husbandry, via the ${ES}`, 'y', (v) => `${v.toFixed(0)}B`, [line('Eggs', y('EGGS'), C.s3)], { zero: true, full: true, span: true, tipFmt: (v) => `${v.toFixed(1)}B` }),
        ]],
        ['Food prices', 'The government sets a minimum price for the main crops each season.', [
          chart('Food prices against all prices, year over year', MOSPI, 'm', P1, [line('Food', s('FOODY'), C.accent), line('All consumer prices', s('CPIY'), C.ref)], { zero: true }),
          chart('Guaranteed price for rice and wheat, per 100 kg', `${RBI}, Ministry of Agriculture`, 'y', rs, [line('Paddy (unmilled rice)', fyPts(Object.fromEntries(Object.entries(u.msp.rows).map(([y, r]) => [y, r[0]])))), line('Wheat', fyPts(Object.fromEntries(Object.entries(u.msp.rows).map(([y, r]) => [y, r[2]]))), C.accent)], { zero: true }),
          chart('Vegetables and pulses, year over year', `${MOSPI}, 2012 index, which ended in December 2025`, 'm', pct(0), [line('Vegetables', s('VEGY'), C.accent), line('Pulses', s('PULSEY'))], { zero: true, tipFmt: P1 }),
          chart('Cereals and milk, year over year', `${MOSPI}, 2012 index, which ended in December 2025`, 'm', pct(0), [line('Cereals', s('CERY'), C.accent), line('Milk', s('MILKY'))], { zero: true, tipFmt: P1 }),
        ]],
      ],
      note: `Mt is million tonnes. Crop years run July to June. Rainfall for 2025 and 2026 is not yet in the ministry's tables. ${FYNOTE}`,
    },
    inflation: {
      pick: [0, 5],
      intro: 'What prices are doing. The Reserve Bank aims for 4% consumer price inflation and must explain itself if it stays below 2% or above 6%.',
      tiles: [[s('CPIY'), 'Consumer prices, year over year', P1, MOSPI], [s('COREY'), 'Core, without food and fuel', P1, RBI], [s('WPIY'), 'Wholesale prices, year over year', P1, 'Office of the Economic Adviser']],
      groups: [
        ['Consumer prices', 'The index moved to 2024 prices and a new basket in 2026, with a smaller weight for food.', [
          chart('Consumer prices, year over year', `${MOSPI}, ${RBI}`, 'm', P1, [line('All prices', s('CPIY'), C.accent), line('Core (without food and fuel)', s('COREY')), line('Food', s('FOODY'), C.s3)], { zero: true, span: true, tall: true }),
          chart('Villages and cities, year over year', MOSPI, 'm', P1, [line('Villages', s('CPIRY'), C.accent), line('Cities and towns', s('CPIUY'))], { zero: true }),
          chart('Wholesale prices, year over year', 'Office of the Economic Adviser', 'm', P1, [line('Wholesale prices', s('WPIY'))], { zero: true }),
          chart('Household fuel and power, year over year', `${MOSPI}, 2012 index, which ended in December 2025`, 'm', P1, [line('Fuel and light', s('FUELY'))], { zero: true }),
          chart('Rent, health and education, year over year', MOSPI, 'm', P1, [line('Housing', s('RENTY'), C.accent), line('Health', s('HEALTHY')), line('Education', s('EDUY'), C.s3)], { zero: true }),
          chart('Transport and clothing, year over year', MOSPI, 'm', P1, [line('Transport and communication', s('TRANSY'), C.accent), line('Clothing and footwear', s('CLOTHY'))], { zero: true }),
        ]],
      ],
      after: (root) => kindsTable(root, u),
      note: 'Inflation for 2025 is the rate published at the time on the old 2012 index; the new index has rates from January 2026. In the new index transport is counted without communication and housing includes household energy, so those two lines are not exactly like for like across that date. Core for January 2026 was not published on the page this site reads. India has no open series of market inflation expectations.',
    },
    energy: {
      pick: [0, 2],
      intro: 'India buys nearly nine-tenths of the crude oil it uses from abroad, so the oil price moves its trade gap, its inflation and the rupee.',
      tiles: [[s('OILM'), 'Oil imports, a month', (v) => usb(v, 1), 'Ministry of Commerce'], [ratio(rolling(s('OILM'), 12), rolling(s('GM'), 12)), 'Oil, share of goods imports, 12 months', P1, 'Ministry of Commerce'], [ratio(s('CRUDEIN'), combine(s('CRUDEIN'), [s('CRUDEOUT')], (a, b) => a + b)), 'Crude oil bought abroad, share of supply', P1, RBI]],
      groups: [
        ['Oil', 'Figures in US dollars unless marked. India also refines imported crude and sells fuel abroad.', [
          chart('Oil imports and exports, a month', 'Ministry of Commerce, via the Reserve Bank', 'm', (v) => usb(v), [line('Imports', s('OILM'), C.accent), line('Exports of refined products', s('OILX'))], { span: true, tipFmt: (v) => usb(v, 1) }),
          chart('Net oil bill, last 12 months', 'Ministry of Commerce, calculated', 'm', (v) => usb(v), [line('Imports minus exports', oil12)]),
          chart('Oil, share of goods imports, last 12 months', 'Ministry of Commerce, calculated', 'm', pct(0), [line('Oil / all goods', ratio(rolling(s('OILM'), 12), rolling(s('GM'), 12)), C.accent)], { tipFmt: P1 }),
          chart('Crude oil: bought abroad and pumped at home', RBI, 'y', mt, [line('Imported', s('CRUDEIN'), C.accent), line('Produced in India', s('CRUDEOUT'))], { zero: true }),
          chart('Rupees per US dollar', `${RBI}, daily closes since Sep 2025`, 'm', (v) => `₹${v.toFixed(0)}`, [line('US dollar', s('USDM'))], { tipFmt: (v) => `₹${v.toFixed(2)}` }),
        ]],
        ['Fuel used, month by month', 'Diesel moves trucks, tractors and buses, so it follows trade and the harvest. Cooking gas is used mostly in homes.', [
          chart('All petroleum products used, a month', PPAC, 'm', mt1, [line('All products', go('FUEL'), C.s1, { type: 'bar' })], { span: true, tipFmt: mt2 }),
          chart('Diesel and petrol', PPAC, 'm', mt1, [line('Diesel', go('DIESEL')), line('Petrol', go('PETROL'), C.accent)], { zero: true, tipFmt: mt2 }),
          chart('Cooking gas and jet fuel', PPAC, 'm', mt1, [line('Cooking gas (LPG)', go('LPG')), line('Jet fuel', go('JET'), C.accent)], { zero: true, tipFmt: mt2 }),
          chart('Fuel used in the last 12 months, year over year', `${PPAC}, calculated`, 'm', P1, [line('Petrol', roll('PETROL'), C.accent), line('Diesel', roll('DIESEL')), line('Jet fuel', roll('JET'), C.s3)], { zero: true }),
        ]],
        ['Refining and trade in fuel', 'India refines more fuel than it uses and sells the difference abroad. The import file has no months from April 2023 to March 2024, so those lines have a gap.', [
          chart('Crude oil refined, a month', PPAC, 'm', mt1, [line('All refineries', go('REFINED'))], { tipFmt: mt2 }),
          chart('Crude oil bought abroad and fuel sold abroad', PPAC, 'm', mt1, [line('Crude oil imported', go('CRUDEIMT'), C.accent, { maxGap: GAP }), line('Fuel exported', go('FUELEXT'), C.s1, { maxGap: GAP })], { zero: true, tipFmt: mt2 }),
          chart('What India pays for a barrel of imported crude', `${PPAC}, calculated at 7.33 barrels a tonne`, 'm', (v) => `$${v.toFixed(0)}`, [line('Import bill / barrels', go('CRUDEPX'), C.accent, { maxGap: GAP })], { tipFmt: (v) => `$${v.toFixed(1)}` }),
          chart('Crude oil pumped in India, a month', PPAC, 'm', mt1, [line('Crude oil and condensate', go('WELLS'))], { tipFmt: mt2 }),
        ]],
        ['Renewable power', 'Hydropower rises and falls with the monsoon. Solar has grown from almost nothing to rival it.', [
          chart('Electricity from renewable sources, a year', CEA, 'y', tw, [line('Large hydro', go('HYDRO')), line('Solar', go('SUN'), C.accent), line('Wind', go('WIND'), C.s3), line('Biomass and other', go('BIO'), C.ref)], { span: true, zero: true, full: true, tipFmt: (v) => `${v.toFixed(1)} TWh` }),
        ]],
        ['Where electricity comes from', 'Coal still makes a little under three quarters of India\'s electricity. The peak is the most power the country needed at any moment of the year.', [
          chart('Highest demand for power in the year', 'Ministry of Power, via data.gov.in', 'y', (v) => `${v.toFixed(0)} GW`, [line('Peak demand', go('PEAK'), C.accent)], { full: true, tipFmt: (v) => `${v.toFixed(1)} GW` }),
          chart('Part of the peak that could not be met', 'Ministry of Power, via data.gov.in', 'y', P1, [line('Shortfall at the peak', go('PEAKGAP'), C.s1, { type: 'bar' })], { full: true, tipFmt: pct(2) }),
        ], sources(st)],
        ['Building power stations', 'Coal and gas plants more than doubled between 2009 and 2017. Solar and wind have grown fastest since. A gigawatt of solar makes less electricity in a year than a gigawatt of coal, because the sun sets.', [
          chart('Power stations at the end of each year', `Ministry of Power, via the ${ES}`, 'y', (v) => `${v.toFixed(0)} GW`, [line('Coal, gas and diesel', y('CAPthermal'), C.ref), line('Solar, wind and other renewables', y('CAPrenew'), C.accent), line('Large hydro', y('CAPhydro')), line('Nuclear', y('CAPnuclear'), C.s3)], { zero: true, full: true, span: true, tall: true, tipFmt: (v) => `${v.toFixed(1)} GW` }),
          chart('Electricity made by power companies, a year', `Ministry of Power, via the ${ES}`, 'y', tw, [line('All sources', y('GENERATED'))], { zero: true, full: true }),
          chart('Coal mined, a year', `Ministry of Coal, via the ${ES}`, 'y', mt, [line('Coal', y('COAL'), C.accent)], { zero: true, full: true }),
        ]],
        ['Power and household energy', 'Electricity output is a fair guide to activity as well as to energy use.', [
          chart('Electricity output, year over year', MOSPI, 'm', P1, [line('Electricity', calm(s('IIPELECY')))], { zero: true }),
          chart('Household fuel and power prices, year over year', `${MOSPI}, 2012 index, which ended in December 2025`, 'm', P1, [line('Fuel and light', s('FUELY'), C.accent)], { zero: true }),
        ]],
      ],
      note: `Mt is million tonnes and TWh is billions of units of electricity. Monthly fuel figures start in April 2022 and are revised for months afterwards. The price paid per barrel is worked out here from the import bill and tonnes, so it is an average for the month, with freight and insurance. Prices of crude itself are on the Commodities pages. ${FYNOTE}`,
    },
    housing: {
      pick: [1, 3],
      intro: 'House prices, home loans and building. India has no official count of homes started or sold, so loans, cement and construction output show how much is being built.',
      tiles: [[s('HPIY'), 'House prices, year over year', P1, RBI], [s('LHOME'), 'Home loans outstanding', (v) => inr(v), RBI], [s('LENDNEW'), 'Average rate on new bank loans', pct(2), RBI]],
      groups: [
        ['Prices', 'The Reserve Bank\'s index covers homes registered in 18 large cities (ten before April 2022).', [
          chart('House prices', `${RBI}, 2015 = 100; the latest quarters after inflation are calculated here`, 'q', idx, [line('House prices', s('HPI'), C.accent), line('After inflation', s('RHPI'))], { span: true, tipFmt: (v) => v.toFixed(1) }),
          chart('House prices, year over year', `${RBI}, calculated`, 'q', P1, [line('House prices', s('HPIY'), C.accent), line('After inflation', yoyQ(s('RHPI')))], { zero: true }),
          chart('Housing costs in consumer prices, year over year', MOSPI, 'm', P1, [line('Housing', s('RENTY'))], { zero: true }),
        ]],
        ['Loans', 'Loans from banks only; housing finance companies lend as well. HDFC\'s merger into HDFC Bank in July 2023 moved a large book of home loans into the bank figures and lifted growth for a year.', [
          chart('Home loans, year over year', RBI, 'm', P1, [line('Home loans', yoy(s('LHOME')))], { zero: true }),
          chart('Home loans outstanding', RBI, 'm', (v) => inr(v), [line('Home loans', s('LHOME'), C.accent)]),
          chart('Average rate on new bank loans', `${RBI}, end of period`, 'y', P1, [line('New loans', s('LENDNEW'), C.accent), line('Deposits', s('DEPRATE'), C.ref)], { tipFmt: pct(2) }),
          chart('Loans to builders and property companies, year over year', RBI, 'm', P1, [line('Commercial real estate', yoy(s('LCRE')))], { zero: true }),
        ]],
        ['Building', 'Output, after inflation.', [
          chart('Construction, real growth on a year', MOSPI, 'q', P1, [line('Construction', yoyQ(gva('CON')), C.s1, { type: 'bar' })]),
          chart('Cement and other building materials output, year over year', MOSPI, 'm', P1, [line('Cement, glass, bricks and other mineral products', calm(s('IIPCEMENTY')))], { zero: true }),
        ]],
      ],
      note: 'Housing starts, building permits, home sales and months of supply, shown for the US, have no official Indian source. Rates over 60% from March to July 2021 are left off the output charts: they only say that factories were shut a year before.',
    },
    autos: {
      pick: [0, 2],
      intro: 'India is the world\'s third-largest car market and makes more two-wheelers than any other country. This page counts every vehicle registered at a transport office, by type, fuel, maker and state, then factory output, loans and prices.',
      tiles: au ? [[regAll, 'Vehicles registered in the month', th, VAHAN], [yoy(regAll), 'Registrations, year over year', P1, VAHAN], [evs, 'Electric share of registrations', P1, 'all vehicles']] : [[s('IIPCARY'), 'Car, truck and parts output, year over year', P1, MOSPI], [s('IIPBIKEY'), 'Two-wheeler and other transport output', P1, 'year over year'], [yoy(s('LCAR')), 'Vehicle loans, year over year', P1, RBI]],
      groups: [
        ...(au ? [['New vehicles on the road', 'Registrations are close to what dealers hand over to buyers. October and November swing with the date of Diwali, when many families buy.', [
          chart('Registrations by type, year over year', VAHAN, 'm', P0A, [line('Two-wheelers', yoy(reg('two')), C.s1), line('Cars', yoy(reg('car')), C.accent), line('Tractors', yoy(reg('tractor')), C.ok)], { zero: true, span: true, tall: true, tipFmt: P1 }),
          chart('Two-wheelers registered a month', VAHAN, 'm', th, [line('Two-wheelers', reg('two')), line('12-month average', rolling(reg('two'), 12, 'mean'), C.ref)]),
          chart('Cars registered a month', VAHAN, 'm', th, [line('Cars and cabs', reg('car'), C.accent), line('12-month average', rolling(reg('car'), 12, 'mean'), C.ref)]),
          chart('Tractors, goods vehicles and three-wheelers registered a month', VAHAN, 'm', th, [line('Three-wheelers', reg('three'), C.s3), line('Goods vehicles', reg('goods')), line('Farm tractors', reg('tractor'), C.ok)]),
          chart('Share of registrations by fuel', `${VAHAN}, calculated`, 'm', P0A, [['ev', 'Electric', C.accent], ['gas', 'Gas (CNG and LPG)', C.s3], ['diesel', 'Diesel', C.ref], ['hybrid', 'Hybrid', C.ok]].map(([k, n, c]) => line(n, combine(reg(k, au.fuel), [pts(Object.entries(au.fueltotal).sort())], (a, b) => (a / b) * 100, 3), c)), { zero: true, tipFmt: P1 }),
        ]]] : []),
        ['Making vehicles', 'Factory output, after inflation.', [
          chart('Vehicle output, year over year', MOSPI, 'm', P1, [line('Cars, trucks and parts', calm(s('IIPCARY')), C.accent), line('Two-wheelers, trains, ships and aircraft', calm(s('IIPBIKEY')))], { zero: true, span: true }),
          chart('Vehicle output, level', `${MOSPI}, 2022-23 = 100`, 'm', idx, [line('Cars, trucks and parts', s('IIPCAR'), C.accent), line('Two-wheelers, trains, ships and aircraft', s('IIPBIKE'))], { tipFmt: (v) => v.toFixed(1) }),
          chart('Metals output, year over year', MOSPI, 'm', P1, [line('Basic metals', calm(s('IIPMETALY')))], { zero: true }),
        ]],
        ['Buying them', 'Bank loans only.', [
          chart('Vehicle loans, year over year', RBI, 'm', P1, [line('Vehicle loans', yoy(s('LCAR')), C.accent)], { zero: true }),
          chart('Vehicle loans outstanding', RBI, 'm', (v) => inr(v), [line('Vehicle loans', s('LCAR'))]),
          chart('Average rate on new bank loans', `${RBI}, end of period`, 'y', P1, [line('New loans', s('LENDNEW'))], { tipFmt: pct(2) }),
          chart('Transport prices, year over year', MOSPI, 'm', P1, [line('Transport and communication', s('TRANSY'))], { zero: true }),
        ]],
      ],
      after: (root, params, setParam) => { if (au) return vehicleTables(root, au, params, setParam); return null; },
      note: 'Registrations are from VAHAN, the transport ministry\'s national register, downloaded from the India Data Portal of the Indian School of Business. The dealers\' association FADA builds its monthly retail figures from the same register, but leaves out a few offices and some vehicle types, so its totals are a little lower. Rates over 60% from March to July 2021 are left off the output charts: they only say that factories were shut a year before. Factory output counts two-wheelers with trains, ships and aircraft.',
    },
    consumer: {
      pick: [0, 3],
      intro: 'How households are doing: what they spend, borrow and save, and how they feel about the economy.',
      tiles: [[s('CONSY'), 'Real household spending, year over year', P1, MOSPI], [yoy(s('LPERS')), 'Personal loans, year over year', P1, RBI], [s('HHL'), 'Household debt to banks and lenders', P1, 'of GDP']],
      groups: [
        ['Spending and mood', 'Household spending from the national accounts, and goods output from factories.', [
          chart('Real household spending, year over year', MOSPI, 'q', P1, [line('Household spending', s('CONSY'), C.s1, { type: 'bar' })], { span: true }),
          chart('Consumer goods output, year over year', MOSPI, 'm', P1, [line('Durable goods', calm(s('IIPDURY')), C.accent), line('Everyday goods', calm(s('IIPNONY')))], { zero: true }),
          chart('Consumer confidence', `${RBI} survey, via the OECD, long-term average = 100`, 'm', idx, [line('Confidence', s('CONSCONF'))], { tipFmt: (v) => v.toFixed(1) }),
        ]],
        ['Borrowing', 'Loans to people from banks. Gold loans are secured on jewellery and have grown with the gold price.', [
          chart('Personal loans, year over year', RBI, 'm', P1, [line('All personal loans', yoy(s('LPERS'))), line('Credit cards', yoy(s('LCARD')), C.accent)], { zero: true }),
          chart('Loans secured on gold jewellery', RBI, 'm', (v) => inr(v), [line('Outstanding', s('LGOLD'), C.accent)]),
          chart('Credit card and vehicle loans outstanding', RBI, 'm', (v) => inr(v), [line('Credit cards', s('LCARD'), C.accent), line('Vehicle loans', s('LCAR'))]),
          chart('What households own and owe in financial assets', `${RBI}, % of GDP`, 'q', pct(0), [line('Financial assets', s('HHA')), line('Financial debts', s('HHL'), C.accent)], { tipFmt: P1, zero: true }),
        ]],
      ],
      after: (root) => savings(root, u),
      note: `Retail sales, a monthly saving rate and card delinquencies, shown for the US, have no open official source in India. Rates over 60% from March to July 2021 are left off the output charts: they only say that factories were shut a year before. ${FYNOTE}`,
    },
    business: {
      pick: [0, 4],
      intro: 'What companies and the government build, make and borrow.',
      tiles: [[s('GFCFY'), 'Real investment, year over year', P1, MOSPI], [s('GFCFSH'), 'Investment, share of GDP', P1, MOSPI], [yoy(s('LIND')), 'Bank loans to industry, year over year', P1, RBI]],
      groups: [
        ['Investment', 'Buildings, machines, roads and software, by companies, households and the government.', [
          chart('Real investment, year over year', MOSPI, 'q', P1, [line('Fixed investment', s('GFCFY'), C.s1, { type: 'bar' })], { span: true }),
          chart('Real investment, level, last four quarters', `${MOSPI}, 2022-23 prices`, 'q', (v) => inr(v), [line('Fixed investment', rolling(s('GFCFR'), 4))]),
          chart('Central government investment spending, last 12 months', 'Controller General of Accounts', 'm', (v) => inr(v), [line('Capital spending', rolling(s('FCAP'), 12), C.accent)]),
        ]],
        ['Factories', 'Monthly output, after inflation.', [
          chart('Industrial output by sector, year over year', MOSPI, 'm', P1, [line('Manufacturing', calm(s('IIPMFGY')), C.accent), line('Mining', s('IIPMINY')), line('Electricity', calm(s('IIPELECY')), C.s3)], { zero: true, span: true }),
          chart('Machinery and building goods output, year over year', MOSPI, 'm', P1, [line('Machinery and equipment', calm(s('IIPCAPY')), C.accent), line('Goods for construction', calm(s('IIPINFRAY')))], { zero: true }),
          chart('Industrial output, level', `${MOSPI}, 2022-23 = 100`, 'm', idx, [line('All industry', s('IIP')), line('Manufacturing', s('IIPMFG'), C.accent)], { tipFmt: (v) => v.toFixed(1) }),
        ]],
        ['Raising money from investors', 'Share sales rise and fall with the stock market. Most bonds are sold privately to banks, insurers and funds. These are company totals before inflation.', [
          chart('Bonds sold by companies, a year', `Securities and Exchange Board of India, via the ${ES}`, 'y', (v) => inr(v), [line('To chosen investors', y('BDprivate'), C.s1, { type: 'bar', stack: true }), line('To the public', y('BDpublic'), C.accent, { type: 'bar', stack: true })], { full: true }),
          chart('Shares sold by listed companies, a year', `Securities and Exchange Board of India, via the ${ES}`, 'y', (v) => inr(v), [line('To the public, including first listings', y('EQpublic'), C.accent, { type: 'bar', stack: true }), line('To existing holders', y('EQrights'), C.s1, { type: 'bar', stack: true }), line('To big investors', y('EQqip'), C.s3, { type: 'bar', stack: true }), line('To chosen holders', y('EQpref'), C.ok, { type: 'bar', stack: true })], { full: true }),
        ]],
        ['Confidence and credit', '', [
          chart('Business confidence', `${RBI} survey, via the OECD, long-term average = 100`, 'm', idx, [line('Confidence', s('BIZCONF'))], { tipFmt: (v) => v.toFixed(1) }),
          chart('Bank loans, year over year', RBI, 'm', P1, [line('Industry', yoy(s('LIND'))), line('Services', yoy(s('LSERV')), C.accent)], { zero: true }),
        ]],
      ],
      after: async (root, params, setParam) => { investors(root, u); if (st?.fdi) { abroadBy(root, st); await firms(root, st, params, setParam); } },
      note: `Rates over 60% from March to July 2021 are left off the output charts: they only say that factories were shut a year before. Capacity use and orders are in Reserve Bank surveys that it does not offer as a data series. ${FYNOTE}`,
    },
    payments: {
      pick: [0, 4],
      intro: 'India\'s instant payment system, UPI, moves money between bank accounts by phone at no charge to people who use it. It now carries most of the country\'s retail payments by number.',
      tiles: [[s('UPIN'), 'UPI payments, a month', (v) => `${v.toFixed(1)}B`, RBI], [s('UPIV'), 'Value of UPI payments, a month', (v) => inr(v), RBI], [ratio(s('UPIN'), s('RETAILN')), 'UPI, share of retail payments by number', P1, RBI]],
      groups: [
        ['UPI', 'Number of payments in billions and their value in rupees.', [
          chart('UPI payments, a month', RBI, 'm', (v) => `${v.toFixed(0)}B`, [line('Number of payments', s('UPIN'), C.s1, { type: 'bar' })], { span: true, tipFmt: (v) => `${v.toFixed(1)}B` }),
          chart('Value of UPI payments, a month', RBI, 'm', (v) => inr(v), [line('Value', s('UPIV'), C.accent)], { zero: true }),
          chart('Average UPI payment', `${RBI}, calculated`, 'm', rs, [line('Value / number', ratio(s('UPIV'), s('UPIN'), 1))]),
          chart('UPI, share of retail payments by number', `${RBI}, calculated`, 'm', pct(0), [line('UPI / all retail payments', ratio(s('UPIN'), s('RETAILN')))], { tipFmt: P1 }),
        ]],
        ['Cards, cheques and cash', 'Credit and debit cards together, then cash.', [
          chart('Card payments and cheques, number a month', RBI, 'm', (v) => `${fmt.num(v)}M`, [line('Cards', s('CARDSN', 1000), C.accent), line('Cheques', s('CHEQUEN', 1000))], { zero: true }),
          chart('Card payments, value a month', RBI, 'm', (v) => inr(v), [line('All cards', s('CARDSV'), C.accent), line('Debit cards', s('DEBITV'))], { zero: true }),
          chart('Cash in circulation, % of GDP', `${RBI}, end of March, calculated`, 'y', P1, [line('Cash / GDP', s('CASHGDP'))]),
          chart('Cash in circulation', `${RBI}, end of March`, 'y', (v) => inr(v), [line('Cash', s('CURRENCY'), C.accent)]),
        ]],
      ],
      note: 'Cash and digital payments have both grown: people hold cash as savings as well as to spend.',
    },
    travel: {
      pick: [0, 5],
      intro: 'How India moves goods and people: freight trains, toll roads, flights, visitors from abroad, and how safe the roads are.',
      tiles: [[go('RAIL'), 'Freight carried by rail', (v) => `${fmt.num(v)} Mt`, 'Indian Railways'], [go('VISIT'), 'Foreign tourists', (v) => `${v.toFixed(1)}M`, 'Ministry of Tourism'], [go('ROADHEAD'), 'Road deaths per 100,000 people', (v) => v.toFixed(1), 'Ministry of Road Transport']],
      groups: [
        ['Goods and roads', 'Coal is about half of what the railways carry. Tolls rise with traffic, with new toll roads and with yearly increases in the rates.', [
          chart('Freight carried by rail, a year', 'Indian Railways, via data.gov.in', 'y', (v) => `${fmt.num(v)} Mt`, [line('Freight', go('RAIL'), C.s1, { type: 'bar' })], { full: true }),
          chart('Tolls collected on national highways, a year', 'Ministry of Road Transport, via data.gov.in', 'y', (v) => inr(v), [line('Tolls', go('TOLL'), C.accent, { type: 'bar' })], { full: true }),
        ]],
        ['Goods on the move, month by month', 'Trucks need an electronic permit, or e-way bill, for most loads worth more than ₹50,000, so the count follows trade by road. The big ports are the ones the central government owns.', [
          chart('E-way bills issued, a month', `Goods and Services Tax Network, via the ${ES}`, 'm', (v) => `${v.toFixed(0)}M`, [line('E-way bills', m('EWAY'), C.accent)], { zero: true }),
          chart('Cargo through the big ports, a month', `Ministry of Ports, via the ${ES}`, 'm', (v) => `${v.toFixed(0)} Mt`, [line('Cargo', m('PORTS'))], { tipFmt: (v) => `${v.toFixed(1)} Mt` }),
        ]],
        ['Flights and visitors', 'COVID-19 closed borders and grounded flights in 2020 and 2021. Trips are visits to any state by people who live in India, so one holiday through three states counts three times.', [
          chart('Passengers on Indian airlines, a year', 'Directorate General of Civil Aviation, via data.gov.in', 'y', (v) => `${v.toFixed(0)}M`, [line('Within India', go('FLYHOME')), line('To and from abroad', go('FLYAWAY'), C.accent)], { zero: true, full: true, tipFmt: (v) => `${v.toFixed(1)}M` }),
          chart('Arrivals from abroad, a calendar year', 'Ministry of Tourism, via data.gov.in', 'y', (v) => `${v.toFixed(0)}M`, [line('Foreign tourists', go('VISIT'), C.accent), line('Indians who live abroad', go('VISITNRI'))], { zero: true, full: true, tipFmt: (v) => `${v.toFixed(2)}M` }),
          chart('Trips to other states and at home, a calendar year', 'Ministry of Tourism, via data.gov.in', 'y', (v) => `${(v / 1000).toFixed(1)}B`, [line('Visits by residents of India', go('TRIPS'), C.s1, { type: 'bar' })], { span: true, full: true, tipFmt: (v) => `${(v / 1000).toFixed(2)}B` }),
        ]],
        ['Who visits and what they spend', 'The four countries that send the most tourists, and what all foreign visitors spend. The table lists the 15 countries the ministry reports back to 2001.', [
          chart('Foreign tourists by country, a year', 'Ministry of Tourism, via data.gov.in', 'y', (v) => `${v.toFixed(1)}M`, guests(st).slice(0, 4).map((r, i) => line(r.n, r.p, [C.s1, C.accent, C.s3, C.ok][i])), { zero: true, full: true, tipFmt: (v) => `${v.toFixed(2)}M` }),
          chart('What foreign visitors spend in India, a year', 'Ministry of Tourism, via data.gov.in', 'y', (v) => usb(v), [line('Tourism earnings', go('TOURUSD'), C.accent, { type: 'bar' })], { full: true, tipFmt: (v) => usb(v, 1) }),
        ], guestTable(st)],
        ['Time at the ports', 'How long a ship spends at each big government-run port, from arriving to leaving, on average. A port that handles mostly containers turns ships around faster than one that loads coal or ore.', [], portTable(st)],
        ['Road safety since 1970', 'Far fewer people die for each vehicle on the road than fifty years ago. But there are so many more vehicles that the number of people who lose their lives has kept rising. The points for 1970, 1980 and 1990 are single years.', [
          chart('People killed in road accidents, thousands a year', 'Ministry of Road Transport, via data.gov.in', 'y', (v) => v.toFixed(0), [line('Deaths, thousands', go('ROADDEATHS'))], { zero: true, full: true, tipFmt: (v) => `${v.toFixed(1)}K` }),
          chart('Road deaths per 100,000 people', 'Ministry of Road Transport, via data.gov.in', 'y', (v) => v.toFixed(0), [line('Per 100,000 people', go('ROADHEAD'), C.accent)], { zero: true, full: true, tipFmt: (v) => v.toFixed(1) }),
          chart('Road deaths per 10,000 registered vehicles', 'Ministry of Road Transport, via data.gov.in', 'y', (v) => v.toFixed(0), [line('Per 10,000 vehicles', go('ROADCAR'))], { zero: true, full: true, span: true, tipFmt: (v) => v.toFixed(1) }),
        ]],
      ],
      after: (root, params, setParam) => (st?.states?.roaddeaths ? highways(root, st, params, setParam) : null),
      note: `Mt is million tonnes. ${FYNOTE} Road deaths are the ones the police recorded; the World Health Organization estimates that the true number is higher. The ministry counts fewer residents before 2021 than later population figures do, which makes the earlier rates a little high. The air passenger figure for 2024-25 is left out because the source stops partway through the year.`,
    },
    since1950: {
      pick: [2, 3], whole: true,
      intro: 'Seventy-five years of the Indian economy on one page: how growth picked up, how farming gave way to services, and what changed in daily life. Republic Day was January 26, 1950, and the national accounts start with that financial year.',
      tiles: [[y('GROWTH'), 'Real GDP growth', P1, MOSPI], [y('INCOME'), 'Income per person, at 2011-12 prices', rs, MOSPI], [y('INVEST'), 'Investment, share of GDP', P1, MOSPI]],
      groups: [
        ['Growth and income', 'Growth averaged under 4% a year until 1980 and about 6% since. Income per person is national income divided by population, after inflation.', [
          chart('Real GDP growth, each financial year', `${MOSPI}, via the ${ES}`, 'y', P1, [line('Real GDP', y('GROWTH'), C.s1, { type: 'bar' })], { full: true, span: true, tall: true }),
          chart('Income per person, a year, at 2011-12 prices', `${MOSPI}, via the ${ES}`, 'y', rs, [line('Net national income per person', y('INCOME'), C.accent)], { zero: true, full: true, span: true }),
        ]],
        ['Saving and investment', 'When a country invests more than it saves, the rest comes from abroad. Homes and family businesses count as households.', [
          chart('Investment, share of GDP', `${MOSPI}, via the ${ES}`, 'y', pct(0), [line('Fixed investment', y('INVEST'), C.accent), line('All saving', y('SAVE'))], { zero: true, full: true, tipFmt: P1 }),
          chart('Who saves, share of GDP', `${MOSPI}, via the ${ES}`, 'y', pct(0), [line('Households', y('SAVEH'), C.accent), line('Companies', y('SAVEC')), line('Government and its companies', y('SAVEG'), C.s3)], { zero: true, full: true, tipFmt: P1 }),
        ]],
        ['Trade and reserves', 'India was nearly closed to trade until the reforms of 1991. That year its reserves of foreign money had fallen to about three months of imports.', [
          chart('Exports and imports of goods and services, share of GDP', `${MOSPI}, via the ${ES}`, 'y', pct(0), [line('Exports', y('EXP')), line('Imports', y('IMP'), C.accent)], { zero: true, full: true, tipFmt: P1 }),
          chart('Reserves, in months of goods imports', `${RBI} and Ministry of Commerce, via the ${ES}, calculated`, 'y', (v) => v.toFixed(0), [line('Months of imports', y('COVER'), C.accent)], { zero: true, full: true, tipFmt: (v) => `${v.toFixed(1)} months` }),
        ]],
        ['Daily life', 'Averages across everyone. Before 2000 most of these have one point every ten years.', [
          chart('People who can read and write', `Census of India, via the ${ES}`, 'y', pct(0), [line('Literate', reads(sv), C.accent, { dots: true })], { zero: true, full: true, tipFmt: P1 }),
          chart('Electricity used at home, units per person a year', `Central Electricity Authority, via the ${ES}`, 'y', (v) => fmt.num(v), [line('Kilowatt-hours', y('EATpower'))], { zero: true, full: true }),
          chart('Cooking oil and sugar, kilograms per person a year', `Ministry of Consumer Affairs, via the ${ES}`, 'y', (v) => v.toFixed(0), [line('Cooking oil', y('EAToil'), C.accent), line('Sugar', y('EATsugar'))], { zero: true, full: true, span: true, tipFmt: (v) => `${v.toFixed(1)} kg` }),
        ]],
      ],
      after: (root) => { if (sv) { eras(root, sv); said(root, sv); } },
      note: `The ${ES} still uses national accounts on the 2011-12 base. Growth from 2023-24, and investment and trade as shares of GDP from 2022-23, are on the new 2022-23 base used on the other pages, so small steps at those joins come from the change of method. Saving on the new base is not in the Survey yet. Years before 2004-05 are older accounts that the ministry joined on, which is one reason company saving steps up there. The census counted people aged 5 and over up to 1971 and 7 and over since. The 2021 census was postponed. These series are updated once a year, when the Survey comes out. ${FYNOTE}`,
    },
  };
}

const reads = (sv) => (sv?.literacy?.['All India'] || []).map((v, i) => [Date.UTC(1951 + i * 10, 2, 1), v]).filter((p) => p[1] != null);
const FIVE = [['farm', 'Farming, fishing and mining', C.s2], ['industry', 'Factories, building and power', C.s1], ['trade', 'Trade, hotels, transport and telecoms', C.accent], ['finance', 'Finance, property and professional work', C.s3], ['public', 'Public administration and other services', C.ok]];
function eras(root, sv) {
  const ys = Object.keys(sv.y.MIXfarm).sort(), avg = (a, b) => { const v = Object.entries(sv.y.GROWTH).filter(([k]) => k >= a && k < b).map(([, x]) => x); return v.reduce((x, z) => x + Math.log(1 + z / 100), 0) / v.length; };
  root.append(...section('What the economy makes', 'Farming and mining were half of the economy in 1950 and are under a fifth now, though farming still employs more than four in ten workers.', mix('Share of the economy by type of work, each financial year', `${MOSPI}, via the ${ES}, value added before inflation`, ys, FIVE.map(([k, n, c]) => [n, c, sv.y[`MIX${k}`]]), pct(0), (d) => d)));
  const last1 = Object.keys(sv.y.GROWTH).sort().pop(), dec = ['1951', '1961', '1971', '1981', '1991', '2001', '2011', '2021'].map((a) => ({ a, b: String(+a + 10) }));
  const at = (k, a) => { const o = sv.y[k], f = Object.keys(o).filter((q) => q >= a && q < String(+a + 10)); return f.length ? f.reduce((x, q) => x + o[q], 0) / f.length : null; }, n1 = (v) => (v == null ? 'n/a' : P1(v));
  root.append(...section('Decade by decade', 'Averages over the years of each decade that have figures. Growth is the steady yearly rate that gives the same total rise.', panels(1, h('section', { class: 'panel' }, table([
    { label: 'Financial years', get: (r) => `${r.a}-${String(+r.a + 1).slice(2)} to ${+r.b > +last1.slice(0, 4) ? last1 : `${+r.b - 1}-${r.b.slice(2)}`}` }, { label: 'Real growth a year', num: true, get: (r) => P1((Math.exp(avg(r.a, r.b)) - 1) * 100) }, { label: 'Saving, % of GDP', num: true, get: (r) => n1(at('SAVE', r.a)) }, { label: 'Investment, % of GDP', num: true, get: (r) => n1(at('INVEST', r.a)) }, { label: 'Exports, % of GDP', num: true, get: (r) => n1(at('EXP', r.a)) }, { label: 'Farming and mining, % of output', num: true, get: (r) => n1(at('MIXfarm', r.a)) }], dec)))));
}
function said(root, sv) {
  const n1 = (v) => (v == null ? 'not yet known' : P1(v));
  root.append(...section('What the Economic Survey expected', 'The government\'s chief economic adviser publishes the Survey just before the budget, with a range for growth in the year ahead.', panels(1, h('section', { class: 'panel' }, table([
    { label: 'Financial year', get: (r) => r[0] }, { label: 'Expected in the Survey of', get: (r) => r[1] }, { label: 'Range for real growth', num: true, get: (r) => `${r[2].toFixed(1)}% to ${r[3].toFixed(1)}%` }, { label: 'Latest figure', num: true, get: (r) => n1(r[4]) }, { label: 'Against the range', get: (r) => (r[4] == null ? '' : r[4] > r[3] ? 'above it' : r[4] < r[2] ? 'below it' : 'inside it') }], sv.said.slice().reverse()))))
    , note('The latest figures are on the new 2022-23 base and the ranges were given for the old one, so part of a miss can come from that.'));
}

// every part of the consumer price basket on the 2024 index
function kindsTable(root, u) {
  const rows = Object.entries(u.kinds).map(([c, k]) => { const d = Object.keys(k.y).sort(); return { c, n: k.name, v: k.y[d[d.length - 1]], b: k.y[d[d.length - 4]], a: k.y[d[0]], d }; }).filter((r) => r.v != null);
  if (!rows.length) return;
  const ds = rows[0].d, m = (d) => fmt.month(T(d)), p = panel(`What is rising, ${m(ds[ds.length - 1])}`, `${MOSPI}, 2024 index, change on a year`, { cls: 'span-all' });
  p.body.classList.remove('chart');
  const main = rows.filter((r) => !r.c.includes('.')).sort((a, b) => b.v - a.v), food = rows.filter((r) => r.c.includes('.')).sort((a, b) => b.v - a.v);
  const tone = (r) => (r.v > r.b ? 'up' : r.v < r.b ? 'down' : '');
  const cols = (first) => [{ label: first, get: (r) => r.n }, { label: m(ds[0]), num: true, get: (r) => (r.a == null ? 'n/a' : P1(r.a)) }, { label: m(ds[ds.length - 4]), num: true, get: (r) => (r.b == null ? 'n/a' : P1(r.b)) }, { label: m(ds[ds.length - 1]), num: true, get: (r) => P1(r.v) }, { label: 'In three months', num: true, tone, get: (r) => (r.b == null ? 'n/a' : sg(r.v - r.b, 1, ' pts')) }];
  p.body.append(table(cols('What households buy'), main), h('div', { style: 'height:var(--space-md)' }), table(cols('Food at home'), food));
  root.append(...section('By what households buy', 'Highest inflation first. The first rates on the new index are for January 2026.', panels(1, p.node)));
}

const SAVE = [['Bank deposits', C.s1], ['Provident and pension funds', C.accent], ['Life insurance', C.s3], ['Claims on government', C.ok], ['Shares and debentures', C.s2], ['Currency', C.ref]];
function savings(root, u) {
  const sv = u.house.save, ys = Object.keys(sv['All financial saving']).sort().slice(-20);
  const p = panel('Where households put their financial savings, each year', `${RBI}, share of new financial saving`, { cls: 'span-all', chartCls: 'tall' });
  const oth = (y) => 100 - SAVE.reduce((a, [k]) => a + ((sv[k][y] || 0) / sv['All financial saving'][y]) * 100, 0);
  const sr = [...SAVE.map(([k, color]) => ({ name: { 'Claims on government': 'Small savings and government bonds', 'Shares and debentures': 'Shares, bonds and funds', Currency: 'Cash' }[k] || k, color, values: Object.fromEntries(ys.map((y) => [y, ((sv[k][y] || 0) / sv['All financial saving'][y]) * 100])) })), { name: 'Other deposits', color: 'var(--color-rule-2)', values: Object.fromEntries(ys.map((y) => [y, oth(y)])) }];
  p.head.after(legend(sr.map((x) => ({ name: x.name, color: x.color, box: true }))));
  requestAnimationFrame(() => barChart(p.body, { cats: ys, series: sr, stacked: true, yFmt: pct(0), label: 'Household financial saving by type' }));
  const yy = Object.keys(sv['Homes and other physical assets']).sort(), t = panel('What households add in a year', RBI, { cls: 'span-all' });
  t.body.classList.remove('chart');
  const net = (y) => sv['Financial saving, gross'][y] - sv['Financial liabilities'][y], v = (k) => (y) => inr(sv[k][y], 1);
  t.body.append(table([{ label: 'Financial year', get: (y) => y }, { label: 'Financial saving', num: true, get: v('Financial saving, gross') }, { label: 'New borrowing', num: true, get: v('Financial liabilities') }, { label: 'Net', num: true, get: (y) => inr(net(y), 1) }, { label: 'Homes, other assets', num: true, get: v('Homes and other physical assets') }, { label: 'Gold, silver', num: true, get: v('Gold and silver ornaments') }], yy.slice().reverse()));
  root.append(...section('Saving', 'Most of what Indian households save goes into homes and other physical assets. ₹1 trillion is ₹1 lakh crore.', panels(1, p.node, t.node)));
}

const WHO = [['Private Non-Financial Corporations', 'Private companies', C.s1], ['Household Sector', 'Households and small businesses', C.accent], ['General Government', 'Government', C.s3], ['Public Non-Financial Corporations', 'State-owned companies', C.ok]];
function investors(root, u) {
  const I = u.gva.invest, tot = I['Total Gross Fixed Capital Formation'], ys = Object.keys(tot).sort();
  const p = panel('Who invests: share of fixed investment, each year', MOSPI, { cls: 'span-all', chartCls: 'tall' });
  const sr = [...WHO.map(([k, name, color]) => ({ name, color, values: Object.fromEntries(ys.map((y) => [y, (I[k][y] / tot[y]) * 100])) })), { name: 'Banks and other finance', color: C.ref, values: Object.fromEntries(ys.map((y) => [y, 100 - WHO.reduce((a, [k]) => a + (I[k][y] / tot[y]) * 100, 0)])) }];
  p.head.after(legend(sr.map((x) => ({ name: x.name, color: x.color, box: true }))));
  requestAnimationFrame(() => barChart(p.body, { cats: ys, series: sr, stacked: true, yFmt: pct(0), label: 'Fixed investment by who makes it' }));
  root.append(...section('Who invests', 'Households include unincorporated businesses, and their investment is mostly homes. Figures from 2022-23 are on the new base, so small steps there can come from the change of method.', panels(1, p.node)));
}

// ---- GDP by industry ----
const SHADES = { TRD: C.s1, FIN: C.accent, PUB: C.s3, MFG: C.ok, AGR: C.s2, CON: 'var(--color-cool-soft)', UTL: C.ref, MIN: 'var(--color-rule-2)' };
export const INDS = Object.keys(SHADES);
const OWN = [['Households Including NPISH', 'Households and unincorporated businesses', C.accent], ['Private Non-Financial Corporations', 'Private companies', C.s1], ['General Government', 'Government', C.s3], ['Public Non-Financial Corporations', 'State-owned companies', C.ok], ['Private Financial Corporations', 'Private banks and finance', C.s2], ['Public Financial Corporations', 'State-owned banks and finance', C.ref]];
const chartInto = (box, series, yFmt, freq, x0, zero) => timeChart(box, { series, yFmt, freq, x0, x1: Date.now(), zero, label: series[0].name });

function industries(root, u, params, setParam) {
  const G = u.gva, N = u.sections, ys = Object.keys(G.weight.TRD).sort(), y1 = ys[ys.length - 1];
  const stack = (title, src, cats, sr, yFmt = pct(0)) => { const p = panel(title, src, { cls: 'span-all', chartCls: 'tall' }); p.head.after(legend(sr.map((x) => ({ name: x.name, color: x.color, box: true })))); requestAnimationFrame(() => barChart(p.body, { cats, series: sr, stacked: true, yFmt, label: title })); return p.node; };
  const mix = stack('Share of the economy by sector, each financial year', `${MOSPI}, value added before inflation`, ys, INDS.map((k) => ({ name: N[k], color: SHADES[k], values: G.weight[k] })));
  const idxOf = (k) => pts(Object.entries(G.index[k]).sort());
  const avg = (k, y) => { const v = idxOf(k).filter(([t]) => fyName(t) === y).map((p) => p[1]); return v.length === 4 ? v.reduce((a, b) => a + b, 0) : null; };
  const cy = ys.slice(1).filter((y, i) => avg('TOTAL', y) && avg('TOTAL', ys[i]));
  const prev = (y) => ys[ys.indexOf(y) - 1], at = (y) => Date.UTC(+y.slice(0, 4), 9, 1);
  const A = Object.fromEntries([...INDS, 'TOTAL'].map((k) => [k, Object.fromEntries(ys.map((y) => [y, avg(k, y)]))]));
  const cp = panel('What each sector added to growth, percentage points a year', `${MOSPI}, calculated from shares and real growth`, { cls: 'span-all', chartCls: 'tall' });
  const cs = [...INDS.map((k) => line(N[k], cy.map((y) => [at(y), G.weight[k][prev(y)] * (A[k][y] / A[k][prev(y)] - 1)]), SHADES[k], { type: 'bar', stack: true })), line('Whole economy', cy.map((y) => [at(y), (A.TOTAL[y] / A.TOTAL[prev(y)] - 1) * 100]), 'var(--color-ink-2)')];
  cp.head.after(legend(cs.map((x, i) => ({ name: x.name, color: x.color, box: i < INDS.length }))));
  timeChart(cp.body, { series: cs, yFmt: P1, tipFmt: pct(2), freq: 'y', label: 'Contributions to growth' });
  let base = ys.includes(params.get('b')) ? params.get('b') : ys[0];
  const tb = panel(`Every sector: size and growth, ${fmt.quarter(last(idxOf('TOTAL'))[0])}`, MOSPI, { cls: 'span-all' });
  tb.body.classList.remove('chart');
  const drawTable = () => tb.body.replaceChildren(table([
    { label: 'Sector', get: (r) => r.n }, { label: `Share, ${base}`, num: true, get: (r) => P1(r.w0) }, { label: `Share, ${y1}`, num: true, get: (r) => P1(r.w1) }, { label: 'Change', num: true, tone: (r) => (r.w1 >= r.w0 ? 'up' : 'down'), get: (r) => sg(r.w1 - r.w0, 1, ' pts') },
    { label: 'Real growth on a year', num: true, tone: (r) => (r.g >= 0 ? 'pos' : 'neg'), get: (r) => sg(r.g) }, { label: 'A year, last ten years', num: true, get: (r) => sg(r.g10) }, { label: 'Added to growth', num: true, get: (r) => sg((r.g * r.w1) / 100, 2, ' pts') },
  ], INDS.map((k) => { const p = idxOf(k), n = p.length; return { n: N[k], w0: G.weight[k][base], w1: G.weight[k][y1], g: (p[n - 1][1] / p[n - 5][1] - 1) * 100, g10: ((p[n - 1][1] / p[n - 41][1]) ** 0.1 - 1) * 100 }; }).sort((a, b) => b.w1 - a.w1)));
  drawTable();
  const oy = Object.keys(G.who[OWN[0][0]]).sort();
  const own = stack('Who produces it: share of the economy, each year', `${MOSPI}, value added before inflation`, oy, OWN.map(([k, name, color]) => ({ name, color, values: G.who[k] })));
  root.append(panels(1, mix, cp.node),
    ...section('Side by side', 'Growth is the latest quarter against a year before, after inflation. Added to growth is that rate times the sector\'s share.', controls(control('Compare shares with', select(ys.slice(0, -1).reverse().map((y) => [y, y]), base, (v) => { base = v; setParam('b', v); drawTable(); }, 'Compare shares with'))), panels(1, tb.node)),
    ...section('Households, companies and the state', 'Family farms, shops and other businesses that are not companies count as households here. They still produce close to half of everything, which is one reason tax and jobs figures are hard to collect in India.', panels(1, own)));
  let ind = INDS.includes(params.get('ind')) ? params.get('ind') : 'MFG';
  const one = panel('', MOSPI), sh = panel('', MOSPI), rc = rangeControl(params, setParam, (v) => { from = v; draw(); });
  let from = rc.x0;
  const draw = () => {
    one.head.querySelector('h3').textContent = `${N[ind]}: real growth on a year`;
    sh.head.querySelector('h3').textContent = `${N[ind]}: share of the economy`;
    chartInto(one.body, [line(N[ind], yoyQ(idxOf(ind))), line('Whole economy', yoyQ(idxOf('TOTAL')), C.ref)], P1, 'q', from, true);
    chartInto(sh.body, [line(N[ind], fyPts(G.weight[ind]))], P1, 'y', undefined);
  };
  root.append(...section('Any sector over time', '', controls(control('Sector', select(INDS.map((k) => [k, N[k]]), ind, (v) => { ind = v; setParam('ind', v); draw(); }, 'Sector')), rc.node), panels(2, one.node, sh.node)),
    note('Output is value added at basic prices, which leaves out taxes on products. Financial years run April to March. Levels before April 2022 are the old 2011-12 series scaled to join the new one, which this site calculates; shares are as published on each base, so part of the step in 2022-23 is the change of method.'));
  draw();
}

// ---- who makes the vehicles, and where they are registered ----
async function vehicleTables(root, A, params, setParam) {
  const [y, m] = A.end.split('-'), upTo = fmt.month(T(`${A.end}-01`)).split(' ')[0], tot = (yy) => Object.entries(A.total).reduce((a, [d, v]) => a + (d.slice(0, 4) === yy && d.slice(5, 7) <= m ? v * 1000 : 0), 0);
  const nice = (n) => n.replace(/\b(PVT|PRIVATE|P|LTD|LIMITED|COMPANY|INDIA|AUTO|INDUSTRIES)\b\.?|\((INDIA|P|I)\)/gi, (x) => (/^(auto|industries)$/i.test(x) ? x : '')).replace(/\(\s*\)/g, '').replace(/Unit of Eicher/i, 'Eicher').replace(/\bMotocorp\b/, 'MotoCorp').replace(/Devision/, 'Division').replace(/\(Tractor\)/, '(tractors)').replace(/\s+/g, ' ').replace(/ \)/g, ')').trim();
  const t1 = tot(y), span = `Jan to ${upTo}`;
  root.append(...section('Who makes them', `The makers with the most registrations, ${span} ${y}, of every type of vehicle. Names are as registered, so one group can appear more than once.`, panels(1, h('section', { class: 'panel rank-wrap' }, table([
    { label: '#', num: true, get: (r) => String(A.makers.indexOf(r) + 1) }, { label: 'Maker', get: (r) => nice(r[0]) }, { label: `${span} ${y}`, num: true, get: (r) => fmt.num(r[1]) }, { label: 'Share', num: true, get: (r) => P1((r[1] / t1) * 100) }, { label: `Same months, ${y - 1}`, num: true, get: (r) => (r[2] ? fmt.num(r[2]) : 'n/a') },
    { label: 'Change', num: true, tone: (r) => (r[2] ? (r[1] >= r[2] ? 'pos' : 'neg') : ''), get: (r) => (r[2] ? sg((r[1] / r[2] - 1) * 100) : 'n/a') }], A.makers.slice(0, 20))))));
  const { stateExplorer, withMap } = await import('./inpages.js'); // loaded here because that file uses this one
  let R;
  try { R = await withMap(); } catch (e) { return; }
  const pop = (c) => { const v = Object.entries(R.t.pop?.[c] || {}).sort().pop(); return v ? v[1] : null; }; // the latest population of each state, millions
  const yr = (c, k) => rolling(pts(Object.entries(A.states[c]?.[k] || {}).sort()), 12), per = (x) => fmt.month(x), src = `${VAHAN}, calculated`;
  const box = h('div'); root.append(...section('State by state', 'Registrations over the twelve months to the date shown, on the latest population figure for each state. Three small territories have no yearly population figure, so only their number is shown. Buyers in one state sometimes register in another where tax is lower, so small territories can stand out.', box));
  const perK = (k, label, short, about) => ({ label, short, f: (v) => v.toFixed(1), src, noUK: true, per, freq: 'm', about, hist: (c) => (pop(c) ? yr(c, k).map(([x, v]) => [x, v / pop(c)]) : []) });
  stateExplorer(box, R, {
    all: perK('all', 'Vehicles registered per 1,000 people', 'All vehicles', 'Every type of vehicle registered in the twelve months, for every 1,000 residents.'),
    two: perK('two', 'Two-wheelers registered per 1,000 people', 'Two-wheelers', 'Motorcycles, scooters and mopeds registered in the twelve months, for every 1,000 residents.'),
    car: perK('car', 'Cars registered per 1,000 people', 'Cars', 'Cars and cabs registered in the twelve months, for every 1,000 residents.'),
    n: { label: 'Vehicles registered, thousands', short: 'Number', f: (v) => fmt.num(v, v < 10 ? 1 : 0), src, noUK: true, per, freq: 'm', change: 'pct', about: 'Every type of vehicle registered in the twelve months.', hist: (c) => yr(c, 'all') },
  }, params, setParam);
}

// ---- foreign direct investment by industry, and small firms by state ----
// the makeup of electricity output, shares of the total
function sources(G) {
  const K = [['Coal', C.ref], ['Gas and oil', C.s3], ['Nuclear', 'var(--ind-prof)'], ['Hydro', C.s1], ['Solar', C.accent], ['Wind', C.ok], ['Biomass and small hydro', 'var(--ind-info)']];
  const P = K.map(([k, c]) => [k, c, Object.fromEntries(G?.series?.[`P:${k}`] || [])]), ds = Object.keys(P[0][2]).sort();
  return ds.length ? mix('Electricity made, by source, share of the year\'s total', 'Central Electricity Authority, via data.gov.in, calculated', ds, toShare(ds, P), pct(0), fyName) : null;
}

// foreign tourists by country in millions, most visitors first
const guests = (G) => Object.entries(G?.visitors || {}).map(([n, o]) => { const p = Object.entries(o).sort().map(([y, v]) => [Date.UTC(+y, 6, 1), v / 1000]); return { n: n === 'Russian Fed' ? 'Russia' : n, o, p, v: p[p.length - 1][1] }; }).sort((a, b) => b.v - a.v);
function guestTable(G) {
  const g = guests(G), y = g.length ? Object.keys(g[0].o).sort().pop() : null, all = pts(G?.series?.VISIT || []).pop()?.[1];
  if (!y) return null;
  const k = (v) => (v == null ? 'n/a' : `${fmt.num(v)}K`), ch = (r, b) => (r.o[b] ? `${r.o[y] >= r.o[b] ? '+' : '−'}${Math.abs((r.o[y] / r.o[b] - 1) * 100).toFixed(0)}%` : 'n/a');
  return panels(1, h('section', { class: 'panel' }, table([{ label: 'Country', get: (r) => r.n }, { label: y, num: true, get: (r) => k(r.o[y]) }, { label: 'Share of all', num: true, get: (r) => P1((r.v / all) * 100) },
    { label: '2019', num: true, get: (r) => k(r.o['2019']) }, { label: 'Change since 2019', num: true, get: (r) => ch(r, '2019') }, { label: '2001', num: true, get: (r) => k(r.o['2001']) }], g)));
}
function portTable(G) {
  const Y = G?.portyears || [], n = Y.length, was = { 'Syama Prasad Mookerjee': 'Kolkata (Syama Prasad Mookerjee)', Deendayal: 'Kandla (Deendayal)', 'V.O.Chidambaranar': 'Tuticorin (V.O. Chidambaranar)', Kamarajar: 'Ennore (Kamarajar)', Mormugoa: 'Mormugao, Goa', 'Jawaharlal Nehru': 'Nhava Sheva, Mumbai (Jawaharlal Nehru)' };
  const rows = Object.entries(G?.ports || {}).map(([p, v]) => ({ p: was[p] || p, v })).sort((a, b) => a.v[n - 1] - b.v[n - 1]);
  return rows.length ? panels(1, h('section', { class: 'panel' }, table([{ label: 'Hours, average', get: (r) => r.p }, ...Y.map((y, i) => ({ label: y, num: true, get: (r) => (r.v[i] == null ? 'n/a' : r.v[i].toFixed(0)) }))], rows))) : null;
}

function abroadBy(root, G) {
  const ds = [...new Set(Object.values(G.fdi).flatMap(Object.keys))].sort(), end = ds[ds.length - 1], mar = ds.filter((d) => d.slice(5) === '03-31' && d < end).pop();
  const nice = (n) => { const x = n.replace(/\s*\(.*$/, '').replace(/:.*$/, '').toLowerCase().replace(/&/g, 'and'); return `${x[0].toUpperCase()}${x.slice(1)}`; };
  const all = Object.entries(G.fdi).map(([n, o]) => ({ n: nice(n), v: o[end], add: mar && o[mar] != null ? o[end] - o[mar] : null })).filter((r) => r.v != null).sort((a, b) => b.v - a.v);
  const T0 = all.reduce((a, r) => a + r.v, 0), A0 = all.reduce((a, r) => a + (r.add || 0), 0), f = (v) => usb(v, 1);
  root.append(...section('Foreign direct investment by industry', `New share capital that foreign companies put into Indian ones since April 2000, up to ${fmt.date(T(end))}. The last two columns are the part that came in since March ${mar?.slice(0, 4)}.`, panels(1, h('section', { class: 'panel rank-wrap' }, table([
    { label: 'Industry', get: (r) => r.n }, { label: 'Since 2000', num: true, get: (r) => f(r.v) }, { label: 'Share', num: true, get: (r) => P1((r.v / T0) * 100) },
    { label: `Since March ${mar?.slice(0, 4)}`, num: true, get: (r) => (r.add == null ? 'n/a' : f(r.add)) }, { label: 'Share', num: true, get: (r) => (r.add == null ? 'n/a' : P1((r.add / A0) * 100)) }], all.slice(0, 20))))),
  note(`${DPIIT}. The 20 largest of ${all.length} industries; shares are of all of them. Services covers finance, insurance, outsourcing, research and testing. Profits kept in India and loans from parent companies are not counted here.`));
}

// the resident population of a state in a year, millions; the newest figure where that year has none
const people = (R) => (c, y) => { const o = R.t.pop?.[c]; return o ? o[y] ?? o[`${y}-${String(+y + 1).slice(2)}`] ?? Object.entries(o).sort().pop()[1] : null; };
// a measure from {state: {year: value}} for every person: k scales it
const perHead = (R, X, k) => (c) => { const pop = people(R), o = c === 'IN' ? null : X[c]; return Object.entries(o || {}).sort().filter(([y]) => pop(c, y)).map(([y, v]) => [y.length > 4 ? Date.UTC(+y.slice(0, 4), 9, 1) : Date.UTC(+y, 6, 1), (v / pop(c, y)) * k]); };
const plain = (X) => (c) => Object.entries(X[c] || {}).sort().map(([y, v]) => [y.length > 4 ? Date.UTC(+y.slice(0, 4), 9, 1) : Date.UTC(+y, 6, 1), v]);

async function highways(root, G, params, setParam) {
  const { stateExplorer, withMap } = await import('./inpages.js'); // loaded here because that file uses this one
  let R;
  try { R = await withMap(); } catch (e) { return; }
  const D = G.states.roaddeaths, box = h('div'), src = 'Ministry of Road Transport, via data.gov.in';
  root.append(...section('National highways, state by state', 'National highways carry a large share of long-distance traffic, and more than a third of road deaths happen on them. A state with many through roads, few people or fuller reporting can show a higher rate.', box));
  stateExplorer(box, R, {
    rate: { label: 'Deaths on national highways per million people', short: 'Per million people', f: (v) => v.toFixed(0), src: `${src}, calculated`, noUK: true, bad: true, about: 'People killed in accidents on national highways in the calendar year, for every million residents.', hist: perHead(R, D, 1) },
    n: { label: 'Deaths on national highways', short: 'Number', f: (v) => fmt.num(v), src, noUK: true, bad: true, change: 'pct', about: 'People killed in accidents on national highways in the calendar year.', hist: plain(D) },
  }, params, setParam);
}

async function firms(root, G, params, setParam) {
  const M = G.msme.all, B = M.by, sum = (i) => Object.values(B).reduce((a, v) => a + v[i], 0), n = sum(3);
  const { stateExplorer, withMap } = await import('./inpages.js'); // loaded here because that file uses this one
  let R;
  try { R = await withMap(); } catch (e) { return; }
  const at = T(M.at), pop = (c) => (c === 'IN' ? Object.keys(B).reduce((a, k) => a + (one(k) || 0), 0) : one(c)), one = (c) => { const v = Object.entries(R.t.pop?.[c] || {}).sort().pop(); return v ? v[1] : null; };
  const of = (X, c, i) => (c === 'IN' ? Object.values(X).reduce((a, v) => a + v[i], 0) : X[c]?.[i]), src = 'Ministry of MSME, via data.gov.in', per = (x) => fmt.month(x);
  const pt = (f) => (c) => { const v = f(c); return v == null || !Number.isFinite(v) ? [] : [[at, v]]; };
  const mo = G.msme.months || {}, hist = (c, k) => Object.entries(mo).sort().map(([m, o]) => [T(`${m}-01`), (c === 'IN' ? Object.values(o).reduce((a, v) => a + v, 0) : o[c]) / k]).filter((p) => Number.isFinite(p[1]));
  const box = h('div');
  root.append(...section('Small firms, startups and foreign investment by state', `${(n / 1e6).toFixed(1)} million firms have registered on the government's Udyam list, which opens the way to cheaper loans and public contracts. ${P1((sum(0) / n) * 100)} are micro firms, the smallest class. The list grows as firms sign up, so it shows who has registered, not how many firms exist. Startups and foreign investment have a figure for each year.`, box));
  stateExplorer(box, R, {
    per: { label: 'Registered small firms per 1,000 people', short: 'Per 1,000 people', f: (v) => v.toFixed(0), src: `${src}, calculated`, noUK: true, per, freq: 'm', about: 'Firms on the Udyam list for every 1,000 residents.', hist: (c) => (pop(c) ? hist(c, pop(c) * 1000) : []) },
    n: { label: 'Registered small firms, thousands', short: 'Number', f: (v) => fmt.num(v, v < 10 ? 1 : 0), src, noUK: true, per, freq: 'm', about: 'Every micro, small and medium firm on the Udyam list.', hist: (c) => hist(c, 1000) },
    ...(G.states?.startups ? { start: { label: 'New startups recognised in the year, per million people', short: 'Startups', f: (v) => v.toFixed(v < 10 ? 1 : 0), src: `${DPIIT}, calculated`, noUK: true, about: 'Young companies that the government recognised as startups in the calendar year, which can bring tax relief, for every million residents.', hist: perHead(R, G.states.startups, 1) } } : {}),
    ...(G.states?.fdi ? { fdi: { label: 'Foreign direct investment per person, US dollars a year', short: 'Foreign investment', f: (v) => `$${v < 10 ? v.toFixed(1) : fmt.num(v)}`, least: 15, src: `${DPIIT}, calculated`, noUK: true, per: fyName, about: 'New share capital from abroad in the financial year, by the state each company reported, for every resident. Companies often report their head office, which favours Maharashtra, Karnataka and Delhi.', hist: perHead(R, G.states.fdi, 1) } } : {}),
    make: { label: 'Registered small firms that make things, % of the total', short: 'Manufacturers', f: P1, src: `${src}, calculated`, per, freq: 'm', about: 'Firms registered under manufacturing over all registered firms.', hist: pt((c) => (of(G.msme.make.by, c, 3) / of(B, c, 3)) * 100) },
    big: { label: 'Small and medium firms, % of the total', short: 'Small and medium', f: pct(2), cd: 2, src: `${src}, calculated`, per, freq: 'm', about: 'The two larger size classes over all registered firms. The rest are micro firms.', hist: pt((c) => ((of(B, c, 1) + of(B, c, 2)) / of(B, c, 3)) * 100) },
  }, params, setParam);
}

// ---- Reserve Bank forecasts against what happened ----
const VARS = [['gdp', 'Real GDP growth', 'year over year'], ['cpi', 'Consumer price inflation', 'average for the quarter']];
function forecasts(root, u, F, params, setParam) {
  const R = F.reports, reps = Object.keys(R).sort(), newest = reps[reps.length - 1], name = (r) => fmt.month(T(r));
  let old = reps.includes(params.get('rep')) ? params.get('rep') : reps.filter((r) => T(r) <= T(newest) - 330 * 864e5).pop() || reps[0];
  const actual = { gdp: S(u, 'GDPY'), cpi: quarterly(S(u, 'CPIY')) };
  const path = (r, v) => Object.entries(R[r][v] || {}).filter(([k]) => k.length === 10).sort().map(([d, x]) => [T(d), x]);
  const ps = VARS.map(([k, n, w]) => ({ k, p: panel(n, w, { chartCls: 'tall' }) }));
  const draw = () => {
    for (const { k, p } of ps) {
      const series = [line('What happened', actual[k]), line(`Forecast, ${name(newest)}`, path(newest, k), C.accent, { dots: true }), ...(old === newest ? [] : [line(`Forecast, ${name(old)}`, path(old, k), C.s3, { dash: true, dots: true })])];
      const lg = legend(series.map((x) => ({ name: x.name, color: x.color, dash: x.dash })));
      if (p.head.nextSibling?.classList?.contains('legend')) p.head.nextSibling.replaceWith(lg); else p.head.after(lg);
      timeChart(p.body, { series, yFmt: P1, freq: 'q', x0: Date.UTC(2021, 9, 1), x1: Math.max(...series.flatMap((x) => x.points.map((q) => q[0]))), label: k, zero: true, markers: [{ t: Date.now(), label: 'Today' }] });
    }
  };
  // what each statement said about the quarter two after the one it was made in, against the outcome
  const rows = reps.map((r) => {
    const d = new Date(T(r)), t = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3 + 6, 1);
    const g = (v) => ({ f: path(r, v).find((q) => q[0] === t)?.[1], a: actual[v].find((q) => q[0] === t)?.[1] });
    return { r, t, gdp: g('gdp'), cpi: g('cpi') };
  }).filter((x) => (x.gdp.f != null && x.gdp.a != null) || (x.cpi.f != null && x.cpi.a != null)).reverse();
  const n1 = (v) => (v == null ? 'n/a' : P1(v)), miss = (x) => (x.f == null || x.a == null ? 'n/a' : sg(x.a - x.f, 1, ' pts'));
  const cols = [{ label: 'Forecast made', get: (x) => name(x.r) }, { label: 'For', get: (x) => fmt.quarter(x.t) }, ...VARS.flatMap(([k]) => [{ label: `${{ gdp: 'GDP', cpi: 'CPI' }[k]}: said`, num: true, get: (x) => n1(x[k].f) }, { label: 'actual', num: true, get: (x) => n1(x[k].a) }, { label: 'miss', num: true, tone: (x) => (x[k].f == null || x[k].a == null ? '' : x[k].a >= x[k].f ? 'up' : 'down'), get: (x) => miss(x[k]) }])];
  // the financial-year forecasts, statement by statement
  const fys = [...new Set(reps.flatMap((r) => [...Object.keys(R[r].gdp || {}), ...Object.keys(R[r].cpi || {})]).filter((k) => k.length === 7))].sort();
  let fyr = fys.includes(params.get('fy')) ? params.get('fy') : fys[fys.length - 1];
  const box = h('div'), fyTable = () => box.replaceChildren(table([{ label: 'Statement', get: (r) => h('a', { href: F.source[r], target: '_blank', rel: 'noopener' }, fmt.date(T(r))) }, { label: 'Real GDP growth', num: true, get: (r) => n1(R[r].gdp?.[fyr]) }, { label: 'Consumer price inflation', num: true, get: (r) => n1(R[r].cpi?.[fyr]) }], reps.filter((r) => R[r].gdp?.[fyr] != null || R[r].cpi?.[fyr] != null).reverse()));
  root.append(controls(control('Compare with the forecast of', select(reps.slice(0, -1).reverse().map((r) => [r, name(r)]), old, (v) => { old = v; setParam('rep', v); draw(); }, 'Earlier forecast'))), panels(2, ...ps.map((x) => x.p.node)),
    ...section('How the forecast for a year moved', 'What each policy statement said about the financial year as a whole.', controls(control('Financial year', select(fys.slice().reverse().map((y) => [y, y]), fyr, (v) => { fyr = v; setParam('fy', v); fyTable(); }, 'Financial year'))), panels(1, h('section', { class: 'panel' }, box))),
    ...section('Two quarters ahead: forecast against outcome', 'What each statement said about the quarter two after the one it was made in, and what the figure turned out to be. Newest first.', panels(1, h('section', { class: 'panel' }, table(cols, rows)))),
    note('Taken from the text of the Governor\'s and Monetary Policy Committee\'s statements, six a year. The committee does not publish a dot for each member\'s view of rates the way the Federal Reserve does. Outcomes are the published figures; growth from April 2023 is on the new 2022-23 base, while forecasts made before 2026 were for the old one, and the inflation index changed in January 2026 too. Part of a miss can come from that.'));
  fyTable(); draw();
}

const INTRO = {
  industries: 'What the Indian economy produces, sector by sector: how big each one is, how fast it is growing after inflation, who produces it and how the mix has shifted.',
  rbi: 'Six times a year the Reserve Bank of India says where it expects growth and inflation to go. Here is the latest set, any earlier one, and what actually happened.',
};

export async function render(root, params, { setParam, sub, isCurrent }) {
  let u, x = null, sv = null;
  try {
    [u, sv, x] = await Promise.all([load('in.json'), ['labour', 'farms', 'energy', 'business', 'travel', 'since1950'].includes(sub) ? load('in_survey.json').catch(() => null) : null, sub === 'rbi' ? load('in_rbi.json') : sub === 'labour' ? load('in_states.json').catch(() => null) : sub === 'autos' ? load('in_autos.json').catch(() => null) : sub === 'energy' || sub === 'business' || sub === 'travel' ? load('in_gov.json').catch(() => null) : sub === 'farms' ? load('in_water.json').catch(() => null) : null]);
  } catch (e) { root.append(viewHead('Economy'), failed('India data', e)); return; }
  if (!isCurrent()) return;
  if (INTRO[sub]) {
    root.append(viewHead('Economy', INTRO[sub]));
    if (sub === 'rbi') forecasts(root, u, x, params, setParam); else industries(root, u, params, setParam);
    return;
  }
  const page = pages(u, x, sv)[sub];
  root.append(viewHead('Economy', page.intro), tileRow(page.tiles));
  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  if (page.whole) rc.x0 = Date.UTC(1950, 0, 1); else root.append(controls(rc.node)); // every chart on the page covers all years
  for (const [title, subtitle, specs, extra] of page.groups) {
    const have = specs.filter((sp) => sp.series.some((q) => q.points.length));
    if (!have.length && !extra) continue;
    const g = have.length ? chartGrid(have, rc.x0) : null;
    if (g) grids.push(g);
    root.append(...section(title, subtitle, ...[g?.node, extra].filter(Boolean).flatMap((n, i) => (i ? [h('div', { style: 'height:var(--space-md)' }), n] : [n]))));
  }
  await page.after?.(root, params, setParam);
  if (!isCurrent()) return;
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart, to see which moves first and how they line up.', cp.node)); }
  if (page.note) root.append(note(page.note));
}
