// United Kingdom: the Economy pages. Same order as the US ones, plus the areas that matter more to the UK
// (services and finance, health and work, energy bills). Data: site/data/uk.json from scripts/uk.py.
import { h, timeChart, legend } from '../charts.js';
import { load, S, T, yoy, yoyQ, change, rolling, combine, fmt, last } from '../data.js';
import { viewHead, section, failed, panels, panel, readingCell, note, control, select, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { barChart } from '../bars.js';

export const SUBS = [
  ['growth', 'Growth'], ['industries', 'GDP by industry'], ['services', 'Services and finance'], ['labour', 'Labour'], ['health', 'Health and work'], ['inflation', 'Inflation'],
  ['energy', 'Energy bills'], ['boe', 'Bank of England forecasts'], ['housing', 'Housing'], ['autos', 'Autos'], ['consumer', 'Consumer'], ['business', 'Business'],
];

export const pct = (d = 1) => (v) => `${v.toFixed(d)}%`;
export const gbp = (v, d = 0) => (v == null ? 'n/a' : `${v < 0 ? '−' : ''}£${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
export const gbn = (v, d = 0) => (v == null ? 'n/a' : Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}£${(Math.abs(v) / 1000).toFixed(2)}T` : `${gbp(v, d)}B`);
export const K = (v) => `${fmt.num(v)}K`;
export const pts = (rows, k = 1) => (rows || []).map(([d, v]) => [T(d), v * k]);
export const tileRow = (tiles) => panels(3, ...tiles.map(([p, lab, f, when]) => {
  const b = last(p || []);
  if (!b) return readingCell({ label: lab, value: 'n/a' });
  const prev = p[p.length - 2], gap = prev ? b[0] - prev[0] : 0;
  const period = gap > 300 * 864e5 ? String(new Date(b[0]).getUTCFullYear()) : gap > 170 * 864e5 ? `${new Date(b[0]).getUTCMonth() < 6 ? 'first' : 'second'} half of ${new Date(b[0]).getUTCFullYear()}` : gap > 80 * 864e5 ? fmt.quarter(b[0]) : gap > 25 * 864e5 ? fmt.month(b[0]) : fmt.date(b[0]);
  return readingCell({ label: lab, value: f(b[1]), when: `${when}, ${period}`, deltaText: prev ? `previous ${f(prev[1])}` : null });
}));

// growth on the quarter before, from a level
const qoq = (p) => p.slice(1).map(([t, v], i) => [t, (v / p[i][1] - 1) * 100]);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const ONS = 'Office for National Statistics', BOE = 'Bank of England';

// only the part after the last gap of more than a year, so no line is drawn across missing answers
const unbroken = (p) => p.slice(p.reduce((k, q, i) => (i && q[0] - p[i - 1][0] > 366 * 864e5 ? i : k), 0));

function pages(u, tr) {
  const s = (id, k = 1) => S(u, id, k);
  const gva = (k) => pts(Object.entries(u.gva?.index?.[k] || {}));
  const pay = (k) => pts(u.payind?.[k]);
  const P1 = pct(1);
  const wk = (id) => rolling(s(id), 7, 'mean'); // seven-day average of a daily price
  const fuels = tr?.products.find((p) => p.name === 'Fuels');
  const fuelBal = fuels ? rolling(combine(pts(fuels.x, 1e-3), [pts(fuels.m, 1e-3)], (a, b) => a - b), 12) : [];
  const cars = ['CARPETROL', 'CARHEV', 'CARPHEV', 'CARBEV', 'CARDIESEL'].map((k) => s(k));
  const bev = combine(s('CARBEV'), [s('CARREG')], (a, b) => (a / b) * 100);
  return {
    growth: {
      pick: [1, 4],
      intro: 'How fast the UK economy is growing. The Office for National Statistics publishes GDP every month as well as every quarter, about six weeks after the month ends. Quarterly growth is on the quarter before and is not annualized, unlike the US figure.',
      tiles: [[s('GDPQ'), 'Real GDP, latest quarter', P1, 'on the quarter before'], [s('GDPY'), 'Real GDP, year over year', P1, ONS], [qoq(s('GDPM')), 'Monthly GDP', P1, 'on the month before']],
      groups: [
        ['Output', 'Quarterly growth is quarter on quarter. Multiply by about four to compare with the US annualized rate.', [
          chart('Real GDP growth, quarter on quarter', ONS, 'q', P1, [line('Real GDP', s('GDPQ'), C.s1, { type: 'bar' })], { span: true }),
          chart('Real GDP, four-quarter growth', ONS, 'q', P1, [line('Real GDP', s('GDPY'))], { zero: true }),
          chart('Nominal GDP, year over year', ONS, 'q', P1, [line('Nominal GDP', yoyQ(s('GDPCASH')))]),
          chart('Monthly GDP, year over year', ONS, 'm', P1, [line('Monthly GDP', yoy(s('GDPM')))], { zero: true }),
          chart('Services and production output, year over year', ONS, 'm', P1, [line('Services', yoy(s('SERV'))), line('Production (factories, mines, power)', yoy(s('PROD')), C.accent)], { zero: true }),
        ]],
      ],
      note: 'The US page also shows a running estimate of the current quarter (GDPNow) and a monthly activity index. No official UK body publishes either as an open data series; monthly GDP does that job here.',
    },
    services: {
      pick: [0, 5],
      intro: 'Services are what the UK does most and sells most. This page covers how services output is growing, what the finance and professional industries add, and what the UK earns by selling services abroad.',
      tiles: [[Object.entries(u.gva?.weight?.K || {}).map(([y, v]) => [Date.UTC(+y, 0, 1), v / 10]), 'Finance and insurance, share of the economy', P1, 'weight in GDP'],
        [combine(s('SVSX'), [s('GDSX')], (a, b) => (a / (a + b)) * 100), 'Services, share of all exports', P1, ONS], [s('SVSBAL', 1e-3), 'Services trade surplus', (v) => gbn(v, 1), 'quarter']],
      groups: [
        ['Output', 'Real output, after inflation. Finance covers banks, insurers and fund managers; professional services covers law, accounting, consulting, engineering and research.', [
          chart('Services output, year over year', ONS, 'm', P1, [line('All services', yoy(s('SERV')))], { zero: true }),
          chart('Finance, professional and tech output, year over year', ONS, 'q', P1, [line('Finance and insurance', yoyQ(gva('K')), C.accent), line('Professional and scientific', yoyQ(gva('M'))), line('Information and communication', yoyQ(gva('J')), C.s3)], { zero: true }),
          chart('Employees in finance, professional and tech', `${ONS}, HMRC payrolls`, 'm', (v) => `${v.toFixed(2)}M`, [line('Finance and insurance', pay('K').map(([t, v]) => [t, v / 1e6]), C.accent), line('Professional and scientific', pay('M').map(([t, v]) => [t, v / 1e6])), line('Information and communication', pay('J').map(([t, v]) => [t, v / 1e6]), C.s3)], { span: true }),
        ]],
        ['Selling services abroad', 'The UK buys far more goods than it sells and makes up most of the gap with services.', [
          chart('Exports of goods and services, a quarter', ONS, 'q', (v) => gbn(v), [line('Services', s('SVSX', 1e-3), C.accent), line('Goods', s('GDSX', 1e-3))]),
          chart('Trade balance: services against goods', ONS, 'q', (v) => gbn(v), [line('Services', s('SVSBAL', 1e-3), C.accent, { type: 'bar', stack: true }), line('Goods', s('GDSBAL', 1e-3), C.s1, { type: 'bar', stack: true })], { zero: true }),
          chart('Exports of finance, business and computing services, a quarter', ONS, 'q', (v) => gbn(v), (u.services || []).slice(0, 4).map((x, i) => line(x.name, pts(x.x, 1e-3), [C.s1, C.accent, C.s3, C.ok][i])), { span: true, tall: true }),
        ]],
      ],
      after: (root) => serviceTable(root, u),
    },
    labour: {
      pick: [0, 4],
      intro: 'Jobs, pay and slack. The unemployment and employment rates come from the Labour Force Survey and cover three months, dated here by the middle month. Fewer people have answered the survey since 2020, so read them with payrolls, which count everyone paid through PAYE.',
      tiles: [[s('UNRATE'), 'Unemployment rate', P1, 'age 16 and over'], [change(s('PAYROLL', 1e-3)), 'Payrolls, last month', (v) => `${v >= 0 ? '+' : '−'}${fmt.num(Math.abs(v))}K`, 'early estimate'], [s('VACS'), 'Job vacancies', K, 'three-month average']],
      groups: [
        ['Jobs', 'The newest payroll month is an early estimate and is often revised by tens of thousands.', [
          chart('Unemployment rate', ONS, 'm', P1, [line('Unemployment, age 16 and over', s('UNRATE'))], { span: true }),
          chart('Payrolls, monthly change', `${ONS}, HMRC`, 'm', K, [line('Employees added', change(s('PAYROLL', 1e-3)), C.s1, { type: 'bar' })]),
          chart('Employed and inactive, ages 16 to 64', ONS, 'm', P1, [line('Employed', s('EMPRATE')), line('Neither working nor looking', s('INACT'), C.accent, { right: true })], { y2Fmt: P1 }),
        ]],
        ['Pay and productivity', 'Regular pay leaves out bonuses. Unit labour costs are pay per unit of output.', [
          chart('Wage growth, year over year', ONS, 'm', P1, [line('Regular pay (three-month average)', s('PAYREG')), line('Total pay with bonuses (three-month average)', s('PAYTOT'), C.s3), line('Median pay, payrolls', yoy(s('MEDPAY')), C.accent)], { span: true }),
          chart('Output per hour, year over year', ONS, 'q', P1, [line('Output per hour', s('OPHY'), C.s1, { type: 'bar' })], { zero: true }),
          chart('Unit labour costs, year over year', ONS, 'q', P1, [line('Unit labour costs', s('ULC'))], { zero: true }),
        ]],
        ['Turnover and slack', 'Vacancies fall before redundancies rise. These take the place of the weekly US jobless claims, which the UK has no equivalent of.', [
          chart('Job vacancies', ONS, 'm', (v) => `${(v / 1000).toFixed(2)}M`, [line('Vacancies', s('VACS'))]),
          chart('Redundancies per 1,000 employees', ONS, 'm', (v) => v.toFixed(1), [line('Redundancy rate', s('REDUND'))]),
          chart('Unemployed for over a year', ONS, 'm', P1, [line('Share of all unemployed', s('LONGUN'))]),
          chart('Part-timers who want full-time work', ONS, 'm', P1, [line('Share of part-time workers', s('PTWANTFT'))]),
        ]],
      ],
    },
    health: {
      pick: [0, 5],
      intro: 'A long-term health condition is one of the main reasons people of working age in the UK are out of the workforce, and health care is among the largest industries. This page follows both.',
      tiles: [[s('SICKLONG', 1e-3), 'Out of the workforce with a long-term health condition', (v) => `${v.toFixed(2)}M`, 'ages 16 to 64'], [s('INACT'), 'Neither working nor looking', P1, 'ages 16 to 64'],
        [yoy(pay('Q')), 'Health and social care employees', P1, 'year over year']],
      groups: [
        ['Reasons for being out of the workforce', 'People aged 16 to 64 who are neither in work nor looking for it, by the main reason they give.', [
          chart('Main reason for being out of the workforce', ONS, 'm', (v) => `${v.toFixed(1)}M`, [line('Long-term health condition', s('SICKLONG', 1e-3), C.accent), line('Student', s('STUDENT', 1e-3)), line('Caring for family or home', s('CARER', 1e-3), C.s3), line('Retired early', s('RETIRED', 1e-3), C.ok)], { span: true, tall: true, tipFmt: (v) => `${v.toFixed(2)}M` }),
          chart('Long-term health conditions, change on a year', `${ONS}, people out of the workforce`, 'm', K, [line('Change on a year', s('SICKLONG').slice(12).map(([t, v], i) => [t, v - s('SICKLONG')[i][1]]), C.s1, { type: 'bar' })]),
          chart('Employment rate, ages 16 to 64', ONS, 'm', P1, [line('Employed', s('EMPRATE'))]),
        ]],
        ['Health as an industry', 'The NHS, private health care and social care together.', [
          chart('Health and social care employees', `${ONS}, HMRC payrolls`, 'm', (v) => `${v.toFixed(1)}M`, [line('Employees', pay('Q').map(([t, v]) => [t, v / 1e6]))], { tipFmt: (v) => `${v.toFixed(2)}M` }),
          chart('Health output against the whole economy', ONS, 'q', (v) => v.toFixed(0), [line('Health and social work', gva('Q'), C.accent), line('Whole economy', gva('TOTAL'))]),
        ]],
      ],
      note: 'Labour Force Survey figures cover three months and are dated by the middle month; the survey has had fewer replies since 2020. Output is an index of real value added.',
    },
    inflation: {
      pick: [0, 4],
      intro: 'Twelve-month price changes and what households, firms and markets expect. The Bank of England targets 2% on the CPI.',
      tiles: [[s('CPIY'), 'CPI, year over year', P1, ONS], [s('COREY'), 'Core CPI, year over year', P1, 'without energy, food, alcohol and tobacco'], [s('SERVY'), 'Services prices, year over year', P1, 'the Bank of England watches this closely']],
      groups: [
        ['Prices', 'CPIH adds the costs of owning a home and council tax. RPI is an older measure that still sets index-linked gilts and some rail fares and student loans.', [
          chart('Consumer prices, year over year', ONS, 'm', P1, [line('CPI', s('CPIY')), line('Core CPI', s('COREY'), C.s1, { dash: true }), line('CPIH', s('CPIHY'), C.s3), line('RPI', s('RPIY'), C.accent)], { span: true, tall: true }),
          chart('Services and goods prices, year over year', ONS, 'm', P1, [line('Services', s('SERVY'), C.accent), line('Goods', s('GOODSY'))], { zero: true }),
          chart('Food and energy prices, year over year', ONS, 'm', (v) => `${v.toFixed(0)}%`, [line('Food and soft drinks', s('FOODY')), line('Electricity, gas and other fuels', s('ENERGYY'), C.accent)], { zero: true, tipFmt: P1 }),
        ]],
        ['Expectations', 'Households are asked by the Bank of England every quarter, firms every month. The market line is the inflation rate that makes index-linked and ordinary gilts pay the same; it is based on RPI, so it runs above expected CPI.', [
          chart('Households: expected inflation', `${BOE} Inflation Attitudes Survey`, 'q', P1, [line('Households, next year', s('IASEXP1')), line('Households, in five years', s('IASEXP5'), C.s3)]),
          chart('Firms: expected CPI inflation', `${BOE} Decision Maker Panel`, 'm', P1, [line('Firms, next year', s('DMPCPI1')), line('Firms, in three years', s('DMPCPI3'), C.s3)]),
          chart('Market inflation expectations (RPI)', BOE, 'd', pct(1), [line('Market, 10-year', s('BE10')), line('Market, 5-year', s('BE5'), C.s3)], { span: true, tipFmt: pct(2) }),
        ]],
      ],
    },
    energy: {
      pick: [2, 0],
      intro: 'The UK heats most homes with gas and buys much of it from abroad, so world gas prices reach household bills quickly. This page follows wholesale prices, what homes pay, and the cost of fuel imports.',
      tiles: [[wk('GASWHOLE'), 'Wholesale gas', (v) => `${v.toFixed(1)}p per kWh`, 'seven-day average'], [wk('ELECWHOLE'), 'Wholesale electricity', (v) => `${v.toFixed(1)}p per kWh`, 'seven-day average'], [s('ENERGYY'), 'Household energy prices', P1, 'year over year']],
      groups: [
        ['Wholesale prices', 'What suppliers pay on the day, before network costs, levies and tax. Averages of the last seven days, calculated from the daily prices.', [
          chart('Wholesale gas and electricity', `${ONS}, National Gas, Elexon`, 'd', (v) => `${v.toFixed(0)}p`, [line('Electricity (system price)', wk('ELECWHOLE'), C.accent), line('Gas (system average price)', wk('GASWHOLE'))], { span: true, tall: true, tipFmt: (v) => `${v.toFixed(1)}p per kWh` }),
        ]],
        ['What homes and drivers pay', '', [
          chart('Electricity and gas in the CPI, 2015 = 100', ONS, 'm', (v) => v.toFixed(0), [line('Electricity, household price', s('ELECCPI'), C.accent), line('Gas, household price', s('GASCPI'))]),
          chart('Household energy prices, year over year', ONS, 'm', (v) => `${v.toFixed(0)}%`, [line('Electricity, gas and other fuels', s('ENERGYY'))], { zero: true, tipFmt: P1 }),
          chart('Petrol and diesel', 'Department for Energy Security and Net Zero, weekly', 'd', (v) => `${v.toFixed(0)}p`, [line('Petrol, a litre', s('PETROL')), line('Diesel, a litre', s('DIESEL'), C.accent)], { tipFmt: (v) => `${v.toFixed(1)}p` }),
          chart('Trade balance in fuels, last 12 months', `${ONS}`, 'm', (v) => gbn(v), [line('Exports minus imports', fuelBal)], { zero: true }),
        ]],
      ],
    },
    housing: {
      pick: [2, 7],
      intro: 'Building, selling and pricing homes. Most UK mortgages are fixed for two or five years, not thirty, so a change in rates reaches many owners within a few years.',
      tiles: [[s('MORT2'), 'Two-year fixed mortgage rate', pct(2), '75% loan to value'], [s('APPROVALS', 1e-3), 'Mortgage approvals for house purchase', (v) => `${v.toFixed(1)}K`, 'a month'], [pts(u.hpi?.price?.UK), 'Average UK house price', (v) => gbp(v), 'UK House Price Index']],
      groups: [
        ['Activity', 'Starts and completions are for England. Approvals lead sales by a few months.', [
          chart('Homes started and completed, a quarter', 'Ministry of Housing (England)', 'q', (v) => `${v.toFixed(0)}K`, [line('Starts', s('STARTS', 1e-3)), line('Completions', s('COMPLETIONS', 1e-3), C.s3)], { tipFmt: (v) => `${v.toFixed(1)}K` }),
          chart('Homes sold, a month', 'HM Revenue and Customs', 'm', (v) => `${v.toFixed(0)}K`, [line('Homes sold', s('SALES', 1e-3))], { tipFmt: (v) => `${v.toFixed(1)}K` }),
          chart('Mortgage approvals for house purchase', BOE, 'm', (v) => `${v.toFixed(0)}K`, [line('Approvals', s('APPROVALS', 1e-3))], { tipFmt: (v) => `${v.toFixed(1)}K` }),
          chart('New housing orders, 2024 = 100', ONS, 'q', (v) => v.toFixed(0), [line('Orders to build homes', s('NEWORDH'))]),
        ]],
        ['Prices and financing', '', [
          chart('House prices, year over year', `${ONS}, HM Land Registry`, 'm', P1, [line('UK average', pts(u.hpi?.change?.UK)), line('London', pts(u.hpi?.change?.LON), C.accent)], { zero: true }),
          chart('Rents, year over year', ONS, 'm', P1, [line('Rents in the CPI', s('RENTY'))]),
          chart('Mortgage rates and the five-year gilt', BOE, 'd', P1, [line('Two-year fix', s('MORT2'), C.accent), line('Five-year fix', s('MORT5')), line('Five-year gilt', s('SPOT5'), C.s3), line('Rate paid on all mortgages', s('MORTALL'), C.ref)], { span: true, tipFmt: pct(2) }),
        ]],
      ],
      after: (root, params, setParam) => houseTable(root, u, params, setParam),
      note: 'Months of supply of new homes, shown for the US, has no UK equivalent.',
    },
    autos: {
      pick: [0, 4],
      intro: 'New car sales, what powers them, factory output, prices and loan rates. Making cars is about half a percent of the UK economy, but most of the cars built are exported.',
      tiles: [[s('CARREG', 1e-3), 'New cars registered', (v) => `${v.toFixed(0)}K`, 'a month, seasonally adjusted'], [bev, 'Battery electric share', P1, 'of new cars'], [s('USEDCARY'), 'Used car prices', P1, 'year over year']],
      groups: [
        ['Sales and output', 'Seasonally adjusted, because registrations jump every March and September when number plates change.', [
          chart('New cars registered, a month', `SMMT, ${ONS}`, 'm', (v) => `${v.toFixed(0)}K`, [line('New cars', s('CARREG', 1e-3)), line('Company fleets', s('CARFLEET', 1e-3), C.s3), line('Private buyers', s('CARPRIV', 1e-3), C.accent)]),
          chart('Cars built in the UK, a month', `SMMT, ${ONS}`, 'm', (v) => `${v.toFixed(0)}K`, [line('Cars built', s('CARPROD', 1e-3)), line('Built for export', s('CARPRODX', 1e-3), C.s3)]),
          chart('New cars by what powers them, a month', `SMMT, ${ONS}`, 'm', (v) => `${v.toFixed(0)}K`, cars.map((p, i) => line(['Petrol', 'Hybrid', 'Plug-in hybrid', 'Battery electric', 'Diesel'][i], p.map(([t, v]) => [t, v / 1000]), [C.s1, C.s3, C.ok, C.accent, C.ref][i])), { span: true, tall: true }),
          chart('Motor vehicle production, year over year', ONS, 'm', (v) => `${v.toFixed(0)}%`, [line('Vehicles and parts', yoy(s('MOTOR')))], { zero: true, span: true }),
        ]],
        ['Prices and credit', 'The Bank of England publishes no car-loan rate, so a typical £5,000 personal loan stands in for it.', [
          chart('Car prices, year over year', ONS, 'm', P1, [line('New cars', s('NEWCARY')), line('Used cars', s('USEDCARY'), C.accent)], { zero: true }),
          chart('Personal loan rate', BOE, 'm', P1, [line('£5,000 loan', s('LOANAPR'))]),
        ]],
      ],
    },
    consumer: {
      pick: [2, 5],
      intro: 'Spending, income, saving and credit. Real figures are after inflation.',
      tiles: [[yoyQ(s('HHSPEND')), 'Real household spending', P1, 'year over year'], [s('SAVING'), 'Household saving ratio', P1, ONS], [s('CONSCONF'), 'Consumer confidence', (v) => v.toFixed(1), 'balance of answers']],
      groups: [
        ['Spending and income', '', [
          chart('Real spending and income, year over year', ONS, 'q', P1, [line('Household spending', yoyQ(s('HHSPEND'))), line('Disposable income', yoyQ(s('RHDI')), C.s3)], { zero: true }),
          chart('Retail sales volumes, year over year', ONS, 'm', P1, [line('Retail sales', yoy(s('RETAIL')))], { zero: true }),
          chart('Household saving ratio', ONS, 'q', P1, [line('Saving ratio', s('SAVING'))]),
          chart('Consumer confidence', 'OECD, European Commission method', 'm', (v) => v.toFixed(0), [line('Balance of answers', s('CONSCONF'))], { zero: true }),
        ]],
        ['Credit', 'Student loans are left out.', [
          chart('Consumer credit, year over year', BOE, 'm', P1, [line('Consumer credit', s('CCGROWTH'))], { zero: true }),
          chart('Credit card and personal loan rates', BOE, 'm', (v) => `${v.toFixed(0)}%`, [line('Credit card', s('CARDAPR'), C.accent), line('£5,000 loan', s('LOANAPR'))], { tipFmt: pct(2) }),
          chart('What savers earn against Bank Rate', BOE, 'd', P1, [line('Bank Rate', s('BANKRATE'), C.accent), line('Instant-access savings', s('SIGHTRATE')), line('Fixed savings up to a year', s('BONDRATE'), C.s3)], { tipFmt: pct(2) }),
          chart('Household debt, % of disposable income', ONS, 'y', (v) => `${v.toFixed(0)}%`, [line('Debt to income', s('DEBTINC'))]),
        ]],
      ],
      note: 'The share of UK card balances paid late, shown for the US, is not published as an open series.',
    },
    business: {
      pick: [1, 0],
      intro: 'Company investment, output, orders and what firms say. The PMI and CBI surveys are proprietary; the Bank of England\'s monthly Decision Maker Panel of about 2,000 finance chiefs is used in their place.',
      tiles: [[yoyQ(s('BUSINV')), 'Real business investment', P1, 'year over year'], [s('DMPWAGEX'), 'Pay rises firms expect', P1, 'next year'], [s('BIZLOAN'), 'New fixed-rate business loan', pct(2), 'average rate']],
      groups: [
        ['What firms say', 'Three-month averages. Prices are their own, over the past year; pay is what they gave and what they plan.', [
          chart('Firms: own prices and pay', `${BOE} Decision Maker Panel`, 'm', P1, [line('Own prices, past year', s('DMPPRICE')), line('Pay, past year', unbroken(s('DMPWAGE')), C.accent), line('Pay, next year', unbroken(s('DMPWAGEX')), C.accent, { dash: true })], { span: true }),
        ]],
        ['Business investment', 'Spending on machinery, buildings and software, after inflation.', [
          chart('Real business investment growth', ONS, 'q', P1, [line('On the quarter before', qoq(s('BUSINV')), C.s1, { type: 'bar' }), line('Year over year', yoyQ(s('BUSINV')), C.accent)], { zero: true, span: true }),
          chart('Investment by type, whole economy, a quarter', ONS, 'q', (v) => gbn(v), [line('Buildings other than homes', s('BUILD', 1e-3)), line('Software, research and other intellectual property', s('IPP', 1e-3), C.accent), line('Computers and other machinery', s('ICT', 1e-3), C.s3)]),
          chart('Real business investment, level', ONS, 'q', (v) => gbn(v), [line('Business investment, a quarter', s('BUSINV', 1e-3))]),
        ]],
        ['Production and orders', '', [
          chart('Production output, year over year', ONS, 'm', P1, [line('Factories, mines and power', yoy(s('PROD')))], { zero: true }),
          chart('Construction output, a month', ONS, 'm', (v) => gbn(v, 1), [line('Real construction output', s('CONSTR', 1e-3))]),
          chart('New construction orders, 2024 = 100', ONS, 'q', (v) => v.toFixed(0), [line('All new work', s('NEWORD')), line('Private commercial buildings', s('NEWORDC'), C.accent)]),
          chart('What new business loans cost', BOE, 'd', P1, [line('New fixed-rate loan', s('BIZLOAN'), C.accent), line('Bank Rate', s('BANKRATE'))], { tipFmt: pct(2) }),
        ]],
      ],
      note: 'Capacity use and core capital goods orders, shown for the US, have no UK equivalent from an official source.',
    },
  };
}

function serviceTable(root, u) {
  const yr = (p, back = 0) => { const n = (p || []).length - 4 * back; return n < 4 ? null : p.slice(n - 4, n).reduce((a, [, v]) => a + v, 0) / 1000; };
  const X = u.series.SVSX, Mm = u.series.SVSM, end = last(X)?.[0], ten = fmt.quarter(T(X[X.length - 41][0])), list = u.services || [];
  const mk = (n, x, m) => ({ n, x: x(0), m: m(0), x1: x(1), m1: m(1), x10: x(10) });
  const rest = (all, k) => (b) => yr(all, b) - list.reduce((a, r) => a + yr(r[k], b), 0);
  const rows = list.map((r) => mk(r.name, (b) => yr(r.x, b), (b) => yr(r.m, b))).sort((a, b) => b.x - a.x);
  rows.push(mk('Everything else', rest(X, 'x'), rest(Mm, 'm')));
  const p = panel(`What the UK sells and buys, four quarters to ${fmt.quarter(T(end))}`, ONS, { cls: 'span-all' });
  p.body.classList.remove('chart');
  const g = (a, b) => (r) => (r[b] ? `${fmt.signed((r[a] / r[b] - 1) * 100, 0)}%` : 'n/a'), tn = (a, b) => (r) => (r[a] >= r[b] ? 'up' : 'down');
  p.body.append(table([
    { label: 'Service', get: (r) => r.n }, { label: 'Exports', num: true, get: (r) => gbn(r.x, 1) }, { label: 'On a year', num: true, tone: tn('x', 'x1'), get: g('x', 'x1') }, { label: 'Imports', num: true, get: (r) => gbn(r.m, 1) }, { label: 'On a year', num: true, tone: tn('m', 'm1'), get: g('m', 'm1') },
    { label: 'Balance', num: true, tone: (r) => (r.x - r.m >= 0 ? 'pos' : 'neg'), get: (r) => gbn(r.x - r.m, 1) }, { label: `Share of exports, ${ten}`, num: true, get: (r) => (r.x10 == null ? 'n/a' : pct(1)((r.x10 / yr(X, 10)) * 100)) }, { label: 'Share of exports, now', num: true, get: (r) => pct(1)((r.x / yr(X)) * 100) },
  ], rows));
  root.append(...section('By type of service', 'Business services includes consulting, law, accounting, advertising, engineering and research. Changes are before inflation.', panels(1, p.node)));
}

function houseTable(root, u, params, setParam) {
  const names = { LON: 'London', SE: 'South East', EE: 'East of England', SW: 'South West', WM: 'West Midlands', EM: 'East Midlands', NW: 'North West', WAL: 'Wales', YH: 'Yorkshire and the Humber', NI: 'Northern Ireland', SCO: 'Scotland', NE: 'North East' };
  const at0 = (c, n) => { const p = u.hpi.price[c]; return p[p.length - 1 - n]?.[1] ?? null; };
  const rows = Object.keys(names).filter((c) => u.hpi?.price?.[c]).map((c) => ({ c, n: names[c], v: at0(c, 0), y: last(u.hpi.change?.[c] || [])?.[1], y5: at0(c, 60) && (at0(c, 0) / at0(c, 60) - 1) * 100, y10: at0(c, 120) && (at0(c, 0) / at0(c, 120) - 1) * 100 })).sort((a, b) => b.v - a.v);
  if (!rows.length) return;
  let sel = names[params.get('hr')] ? params.get('hr') : 'LON';
  const SRC = `${ONS}, HM Land Registry`, p = panel(`Average house price by nation and region, ${fmt.month(T(last(u.hpi.price.UK)[0]))}`, SRC, { cls: 'span-all' }), lv = panel('', SRC), gr = panel('', SRC);
  p.body.classList.remove('chart');
  const g = (k) => ({ num: true, tone: (r) => (r[k] >= 0 ? 'up' : 'down'), get: (r) => (r[k] == null ? 'n/a' : `${fmt.signed(r[k])}%`) });
  const two = (pn, title, series, yFmt, zero) => { pn.head.querySelector('h3').textContent = title; pn.node.querySelector('.legend')?.remove(); pn.head.after(legend(series)); timeChart(pn.body, { series, yFmt, freq: 'm', zero, label: title }); };
  const draw = () => {
    p.body.replaceChildren(h('div', { class: 'table-wrap' }, table([{ label: 'Nation or region', get: (r) => r.n }, { label: 'Average price', num: true, get: (r) => gbp(r.v) }, { label: 'On a year', ...g('y') }, { label: 'Over 5 years', ...g('y5') }, { label: 'Over 10 years', ...g('y10') }], rows, { onRow: (r) => { sel = r.c; setParam('hr', r.c); draw(); }, selected: rows.findIndex((r) => r.c === sel) })));
    two(lv, `${names[sel]}: average house price`, [line(names[sel], pts(u.hpi.price[sel], 1e-3), C.accent), line('United Kingdom', pts(u.hpi.price.UK, 1e-3), C.ref)], (v) => `£${v.toFixed(0)}K`);
    two(gr, `${names[sel]}: house prices, year over year`, [line(names[sel], pts(u.hpi.change[sel]), C.accent), line('United Kingdom', pts(u.hpi.change.UK), C.ref)], pct(1), true);
  };
  root.append(...section('Around the country', 'Select a nation or region to see its history. Northern Ireland is measured once a quarter; its figure is the latest quarter\'s.', panels(2, p.node, lv.node, gr.node)));
  draw();
}

// ---- GDP by industry ----
const SHADES = ['var(--series-1)', 'var(--color-accent)', 'var(--series-3)', 'var(--color-ok)', 'var(--series-2)', 'var(--color-cool-soft)', 'var(--series-ref)', 'var(--color-rule-2)'];
const GROUPS = [['Finance and insurance', 'K'], ['Business and professional services', 'MN'], ['Real estate', 'L'], ['Government, health and education', 'OPQ'], ['Shops, transport and hospitality', 'GHI'], ['Information and communication', 'J'], ['Manufacturing, energy and mining', 'BCDE'], ['Construction, farming and other', 'AFRST']];
export const sector = (u, codes, y) => [...codes].reduce((a, c) => a + (u.gva.weight[c]?.[y] ?? 0), 0) / 10;

function industries(root, u, params, setParam) {
  if (!u.gva) { root.append(failed('GDP by industry', new Error('not downloaded yet'))); return; }
  const ys = Object.keys(u.gva.weight.TOTAL).sort(), y1 = ys[ys.length - 1], y0 = ys.includes('2000') ? '2000' : ys[0];
  const cats = ys;
  const mix = panel('Share of the economy by sector, each year', `${ONS}, weights in GDP`, { cls: 'span-all', chartCls: 'tall' });
  const sr = GROUPS.map(([n, k], i) => ({ name: n, color: SHADES[i], values: Object.fromEntries(cats.map((y) => [y, sector(u, k, y)])) }));
  mix.head.after(legend(sr.map((x) => ({ name: x.name, color: x.color, box: true }))));
  barChart(mix.body, { cats, series: sr, stacked: true, yFmt: (v) => `${v.toFixed(0)}%`, label: 'Share of the economy by sector' });
  const q = (c, back = 0) => { const e = Object.entries(u.gva.index[c] || {}).sort(); return e[e.length - 1 - back]; };
  let base = ys.includes(params.get('b')) ? params.get('b') : y0;
  const mkRows = () => Object.keys(u.sections).filter((c) => c !== 'T' && u.gva.weight[c]).map((c) => {
    const now = q(c), was = q(c, 4), old = q(c, 40), w1 = u.gva.weight[c][y1] / 10, w0 = u.gva.weight[c][base] / 10, g = (now[1] / was[1] - 1) * 100;
    return { c, n: u.sections[c], w1, w0, g, g10: old ? ((now[1] / old[1]) ** 0.1 - 1) * 100 : null, add: (g * w1) / 100 };
  }).sort((a, b) => b.w1 - a.w1);
  const rows = mkRows();
  const tb = panel(`Every industry: size and growth, ${fmt.quarter(T(q('TOTAL')[0]))}`, ONS, { cls: 'span-all' });
  tb.body.classList.remove('chart');
  const drawTable = () => tb.body.replaceChildren(table([
    { label: 'Industry', get: (r) => r.n }, { label: `Share, ${y1}`, num: true, get: (r) => pct(1)(r.w1) }, { label: `Share, ${base}`, num: true, get: (r) => pct(1)(r.w0) },
    { label: 'Change', num: true, tone: (r) => (r.w1 >= r.w0 ? 'up' : 'down'), get: (r) => `${fmt.signed(r.w1 - r.w0)} pts` },
    { label: 'Real growth on a year', num: true, tone: (r) => (r.g >= 0 ? 'pos' : 'neg'), get: (r) => `${fmt.signed(r.g)}%` },
    { label: 'A year, last ten years', num: true, tone: (r) => (r.g10 >= 0 ? 'pos' : 'neg'), get: (r) => (r.g10 == null ? 'n/a' : `${fmt.signed(r.g10)}%`) },
    { label: 'Added to growth', num: true, get: (r) => `${fmt.signed(r.add, 2)} pts` },
  ], mkRows()));
  drawTable();
  // what each group of industries added to growth, year by year: its share the year before times its real growth
  const yavg = (c, y) => { const v = Object.entries(u.gva.index[c] || {}).filter(([d]) => d.slice(0, 4) === y).map(([, x]) => x); return v.length === 4 ? v.reduce((a, b) => a + b, 0) / 4 : null; };
  const cy = Object.keys(u.gva.index.TOTAL).map((d) => d.slice(0, 4)).filter((y, i, a) => a.indexOf(y) === i && yavg('TOTAL', y) && yavg('TOTAL', String(+y - 1)));
  const wOf = (c, y) => u.gva.weight[c]?.[y] ?? u.gva.weight[c]?.[y1] ?? 0;
  const addOf = (codes, y) => [...codes].reduce((a, c) => { const n = yavg(c, y), o = yavg(c, String(+y - 1)); return n && o ? a + (wOf(c, String(+y - 1)) / 1000) * (n / o - 1) * 100 : a; }, 0);
  const cp = panel('What each sector added to growth, percentage points a year', `${ONS}, calculated from shares and real growth`, { cls: 'span-all', chartCls: 'tall' });
  const cs = [...GROUPS.map(([n, k], i) => line(n, cy.map((y) => [Date.UTC(+y, 6, 1), addOf(k, y)]), SHADES[i], { type: 'bar', stack: true })), line('Whole economy', cy.map((y) => [Date.UTC(+y, 6, 1), (yavg('TOTAL', y) / yavg('TOTAL', String(+y - 1)) - 1) * 100]), 'var(--color-ink-2)')];
  cp.head.after(legend(cs.map((x, i) => ({ name: x.name, color: x.color, box: i < GROUPS.length }))));
  timeChart(cp.body, { series: cs, yFmt: pct(1), tipFmt: pct(2), freq: 'y', label: 'Contributions to growth' });
  const cmp = controls(control('Compare shares with', select(ys.slice(0, -1).reverse().map((y) => [y, y]), base, (v) => { base = v; setParam('b', v); drawTable(); }, 'Compare shares with')));
  root.append(panels(1, mix.node), h('div', { style: 'height:var(--space-md)' }), panels(1, cp.node), ...section('Side by side', 'Growth is the latest quarter against a year before, after inflation. Added to growth is that rate times the industry\'s share, so it adds up to about the growth of the whole economy.', cmp, panels(1, tb.node)));
  // any industry over time
  let ind = u.sections[params.get('ind')] ? params.get('ind') : 'K';
  const one = panel('', ONS), sh = panel('', ONS);
  const rc = rangeControl(params, setParam, (v) => { from = v; draw(); });
  let from = rc.x0;
  const draw = () => {
    const p = pts(Object.entries(u.gva.index[ind]).sort());
    one.head.querySelector('h3').textContent = `${u.sections[ind]}: real growth on a year`;
    sh.head.querySelector('h3').textContent = `${u.sections[ind]}: share of the economy`;
    chartInto(one.body, [line(u.sections[ind], yoyQ(p)), line('Whole economy', yoyQ(pts(Object.entries(u.gva.index.TOTAL).sort())), C.ref)], pct(1), 'q', from, true);
    chartInto(sh.body, [line(u.sections[ind], Object.entries(u.gva.weight[ind]).sort().map(([y, v]) => [Date.UTC(+y, 0, 1), v / 10]))], pct(1), 'y', undefined);
  };
  root.append(...section('Any industry over time', '', controls(control('Industry', select(rows.map((r) => [r.c, r.n]), ind, (v) => { ind = v; setParam('ind', v); draw(); }, 'Industry')), rc.node), panels(2, one.node, sh.node)),
    note('What each sector added is its share of the economy the year before times its real growth, so the parts add up to nearly, not exactly, the growth of the whole. Shares are the weights the Office for National Statistics gives each industry when it adds up GDP; they are measured a year or two after growth is. Real estate includes the rent owners would pay for their own homes, which is most of it.'));
  draw();
}

const chartInto = (box, series, yFmt, freq, x0, zero) => timeChart(box, { series, yFmt, freq, x0, x1: Date.now(), zero, label: series[0].name });

// ---- Bank of England forecasts against what happened ----
const VARS = [['CPI inflation', 'CPI inflation', 'year over year'], ['GDP growth', 'Real GDP growth', 'year over year'], ['Unemployment rate', 'Unemployment', 'rate'], ['Bank Rate', 'Bank Rate', 'the path markets expected, which the forecasts assume']];
export function quarterly(p) { // average of the months or days in each finished quarter
  const by = new Map();
  for (const [t, v] of p) { const d = new Date(t), k = Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); (by.get(k) || by.set(k, []).get(k)).push(v); }
  const end = p.length ? new Date(p[p.length - 1][0]) : null;
  return [...by].filter(([k, v]) => { const q = new Date(k); const lastM = Date.UTC(q.getUTCFullYear(), q.getUTCMonth() + 2, 1); return end && end.getTime() >= lastM && (v.length !== 1 || p.length < 400); }).map(([k, v]) => [k, v.reduce((a, b) => a + b, 0) / v.length]);
}

function forecasts(root, u, mpr, params, setParam) {
  const reps = Object.keys(mpr.reports).sort().filter((r) => mpr.reports[r]['CPI inflation']);
  const newest = reps[reps.length - 1], name = (r) => fmt.month(T(r));
  let old = reps.includes(params.get('rep')) ? params.get('rep') : reps.filter((r) => T(r) <= T(newest) - 360 * 864e5).pop() || reps[0];
  const actual = { 'CPI inflation': quarterly(S(u, 'CPIY')), 'GDP growth': S(u, 'GDPY'), 'Unemployment rate': quarterly(S(u, 'UNRATE')), 'Bank Rate': quarterly(S(u, 'BANKRATE')) };
  const qStart = (r) => { const d = new Date(T(r)); return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1); };
  const path = (r, v) => pts(mpr.reports[r][v] || []).filter(([t]) => t >= qStart(r));
  const ps = VARS.map(([k, n, w]) => ({ k, p: panel(n, w) }));
  const miss = h('div');
  const draw = () => {
    for (const { k, p } of ps) {
      const series = [line('What happened', actual[k]), line(`Forecast, ${name(newest)}`, path(newest, k), C.accent), ...(old === newest ? [] : [line(`Forecast, ${name(old)}`, path(old, k), C.s3, { dash: true })])];
      const lg = legend(series.map((x) => ({ name: x.name, color: x.color, dash: x.dash })));
      if (p.head.nextSibling?.classList?.contains('legend')) p.head.nextSibling.replaceWith(lg); else p.head.after(lg);
      const end = Math.max(...series.flatMap((x) => x.points.map((q) => q[0])));
      timeChart(p.body, { series, yFmt: pct(1), freq: 'q', x0: Date.UTC(2019, 0, 1), x1: end, label: k, markers: [{ t: Date.now(), label: 'Today' }] });
    }
  };
  // each forecast made a year ahead, against what happened
  const rows = reps.map((r) => {
    const d = new Date(qStart(r)), t = Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), 1);
    const g = (v) => { const f = pts(mpr.reports[r][v] || []).find((q) => q[0] === t)?.[1], a = actual[v].find((q) => q[0] === t)?.[1]; return { f, a }; };
    return { r, t, v: Object.fromEntries(VARS.map(([k]) => [k, g(k)])) };
  }).filter((x) => x.v['CPI inflation'].a != null).reverse();
  miss.append(table([{ label: 'Forecast made', get: (x) => name(x.r) }, { label: 'For', get: (x) => fmt.quarter(x.t) },
    ...VARS.flatMap(([k, n]) => [{ label: `${{ 'CPI inflation': 'CPI', 'Real GDP growth': 'GDP', Unemployment: 'Jobless' }[n] || n}: said`, num: true, get: (x) => (x.v[k].f == null ? 'n/a' : pct(1)(x.v[k].f)) }, { label: 'actual', num: true, get: (x) => (x.v[k].a == null ? 'n/a' : pct(1)(x.v[k].a)) }])], rows));
  root.append(controls(control('Compare with the forecast of', select(reps.slice(0, -1).reverse().map((r) => [r, name(r)]), old, (v) => { old = v; setParam('rep', v); draw(); }, 'Earlier forecast'))),
    panels(2, ...ps.map((x) => x.p.node)),
    ...section('A year ahead: forecast against outcome', 'What each report said about the same quarter a year later, and what the figure turned out to be. Newest first.', panels(1, h('section', { class: 'panel' }, miss))),
    note('Central projections from the Bank of England\'s Monetary Policy Report databank, conditioned on the path of Bank Rate that markets expected. The Bank does not publish a dot for each committee member the way the Federal Reserve does. Outcomes are the latest official figures, which may have been revised since; Bank Rate is the average for the quarter.'));
  draw();
}

const INTRO = {
  industries: 'What the UK economy produces, industry by industry: how big each one is, how fast it is growing after inflation, and how the mix has shifted.',
  boe: 'Four times a year the Bank of England publishes where it expects inflation, growth and unemployment to go. Here is the latest set, any earlier one, and what actually happened.',
};

export async function render(root, params, { setParam, sub, isCurrent }) {
  let u, x = null;
  try {
    [u, x] = await Promise.all([load('uk.json'), sub === 'boe' ? load('uk_mpr.json') : sub === 'energy' ? load('uk_trade.json').catch(() => null) : null]);
  } catch (e) { root.append(viewHead('Economy'), failed('UK data', e)); return; }
  if (!isCurrent()) return;
  if (INTRO[sub]) {
    root.append(viewHead('Economy', INTRO[sub]));
    if (sub === 'boe') forecasts(root, u, x, params, setParam); else industries(root, u, params, setParam);
    return;
  }
  const page = pages(u, x)[sub];
  root.append(viewHead('Economy', page.intro), tileRow(page.tiles));
  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  for (const [title, subtitle, specs] of page.groups) {
    const g = chartGrid(specs.filter((sp) => sp.series.some((q) => q.points.length)), rc.x0);
    grids.push(g);
    root.append(...section(title, subtitle, g.node));
  }
  page.after?.(root, params, setParam);
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart, to see which moves first and how they line up.', cp.node)); }
  if (page.note) root.append(note(page.note));
}
