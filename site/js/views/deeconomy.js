// Germany: the Economy pages. Same order as the US and UK ones, plus factories and exports, and travel.
// Data: site/data/de.json from scripts/de.py (Eurostat, which carries the Federal Statistical Office's figures, and the Bundesbank).
import { h, legend } from '../charts.js';
import { load, S, T, yoy, yoyQ, rolling, combine, fmt, last } from '../data.js';
import { viewHead, section, failed, panels, panel, readingCell, note, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { barChart } from '../bars.js';
import { forecasts } from './deforecast.js';

export const SUBS = [
  ['growth', 'Growth'], ['industries', 'GDP by industry'], ['factories', 'Factories and exports'], ['labour', 'Labour'], ['inflation', 'Inflation'], ['energy', 'Energy'], ['fc', 'Bundesbank forecasts'],
  ['housing', 'Housing'], ['autos', 'Autos'], ['consumer', 'Consumer'], ['business', 'Business'], ['travel', 'Travel'],
];

const pct = (d = 1) => (v) => `${v < 0 && +v.toFixed(d) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const P1 = pct(1), P0 = pct(0);
const eur = (v, d = 0) => `${v < 0 ? '−' : ''}€${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const ebn = (v, d = 0) => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}€${(Math.abs(v) / 1000).toFixed(2)}T` : `${eur(v, d)}B`);
const M = (d = 1) => (v) => `${v.toFixed(d)}M`;
const B0 = (v) => ebn(v); // the chart passes a second argument, which must not become the number of decimals
const num = (d) => (v) => `${v < 0 && +v.toFixed(d) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const N0 = num(0), N1 = num(1);
const cents = (v) => `${v.toFixed(1)}¢`;
const pts = (rows, k = 1) => (rows || []).map(([d, v]) => [T(d), v * k]);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const bar = (name, points, color = C.s1, more = {}) => line(name, points, color, { type: 'bar', ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const qoq = (p) => p.slice(1).map(([t, v], i) => [t, (v / p[i][1] - 1) * 100]);
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100);
const minus = (a, b) => combine(a, [b], (x, y) => x - y);
const since = (p, y) => { const b = p.find(([t]) => t >= Date.UTC(y, 0, 1)); return b ? p.map(([t, v]) => [t, (v / b[1]) * 100]) : []; };

const ES = 'Eurostat', BB = 'Bundesbank', EC = 'European Commission survey, via Eurostat';
export const SEC = { 'B-E': 'Industry and energy', 'O-Q': 'Public services, schools and health', 'G-I': 'Shops, transport and hotels', M_N: 'Professional and support services', L: 'Real estate', F: 'Construction', J: 'Information and communication', K: 'Finance and insurance', 'R-U': 'Arts, leisure and other services', A: 'Farming, forestry and fishing' };
export const BRANCH = { C29: 'Cars and parts', C28: 'Machinery', C25: 'Metal products', 'C10-C12': 'Food, drink and tobacco', C26: 'Computers and electronics', C20: 'Chemicals', C27: 'Electrical equipment', C21: 'Medicines', C24: 'Basic metals' };
const SPEND = { CP04: 'Housing, water and energy', CP07: 'Transport', CP12: 'Insurance, finance and other', CP01: 'Food and soft drinks', CP09: 'Recreation and culture', CP05: 'Furnishing and upkeep', CP11: 'Restaurants and hotels', CP06: 'Health', CP03: 'Clothing and shoes', CP02: 'Alcohol and tobacco', CP08: 'Phone and internet', CP10: 'Education' };
const HUES = [C.s1, C.accent, C.ok, C.s4, C.s3, C.s2, C.bad, 'var(--color-rule-2)', 'var(--series-ref)', 'var(--color-accent-soft)'];

// freq: how a tile's date reads
const when = (t, f) => { const d = new Date(t), y = d.getUTCFullYear(); return f === 'y' ? String(y) : f === 'h' ? `${d.getUTCMonth() < 6 ? 'first' : 'second'} half of ${y}` : f === 'q' ? fmt.quarter(t) : f === 'd' ? fmt.date(t) : fmt.month(t); };
const tiles = (list) => panels(3, ...list.map(([p, label, f, text, freq = 'm']) => {
  const b = last(p || []);
  if (!b) return readingCell({ label, value: 'n/a' });
  const a = p[p.length - 2];
  return readingCell({ label, value: f(b[1]), deltaText: a ? `previous ${f(a[1])}` : null, when: `${text}, ${when(b[0], freq)}` });
}));

function pages(D) {
  const s = (id, k = 1) => S(D, id, k);
  const real = (k) => pts(D.real[k]);
  const goods = (k, f) => pts(D.goods[k][f]);
  const y12 = (id) => rolling(s(id), 12); // a year's total, month by month
  const cars = (id) => share(s(id), s('CARTOTAL'));
  const power = (id) => share(y12(id), y12('POWTOTAL'));
  const netGas = minus(y12('GASIMP'), y12('GASEXP'));
  const balance = minus(s('EXPORTS'), s('IMPORTS'));
  return {
    growth: {
      pick: [1, 4],
      intro: 'How fast the German economy is growing. Quarterly growth is on the quarter before and is not annualized, unlike the US figure.',
      tiles: [[qoq(s('GDP')), 'Real GDP, latest quarter', P1, 'on the quarter before', 'q'], [yoyQ(s('GDP')), 'Real GDP, year over year', P1, ES, 'q'], [yoyQ(s('GDPCASH')), 'Nominal GDP, year over year', P1, 'before inflation', 'q']],
      groups: [
        ['Output', 'Multiply quarterly growth by about four to compare it with the US annualized rate.', [
          chart('Real GDP growth, quarter on quarter', ES, 'q', P1, [bar('Real GDP', qoq(s('GDP')))], { span: true }),
          chart('Real GDP, year over year', ES, 'q', P1, [line('Real GDP', yoyQ(s('GDP')))], { zero: true }),
          chart('Nominal GDP, year over year', ES, 'q', P1, [line('Nominal GDP', yoyQ(s('GDPCASH')))], { zero: true }),
        ]],
        ['What drives it', 'Real, so after inflation. Exports and imports are shown as a share of GDP on the Factories and exports page.', [
          chart('Household spending and investment, year over year', ES, 'q', P1, [line('Household spending', yoyQ(s('CONS'))), line('Investment', yoyQ(s('INVEST')), C.accent)], { zero: true }),
          chart('Industry and services output, year over year', ES, 'q', P1, [line('Industry and energy', yoyQ(real('B-E')), C.accent), line('Shops, transport and hotels', yoyQ(real('G-I'))), line('Public services, schools and health', yoyQ(real('O-Q')), C.ok)], { zero: true }),
          chart('Size of the real economy, start of 2019 = 100', ES, 'q', N0, [line('GDP', since(s('GDP'), 2019)), line('Household spending', since(s('CONS'), 2019), C.ok), line('Investment', since(s('INVEST'), 2019), C.accent)], { span: true }),
        ]],
      ],
      note: 'The US page also shows a running estimate of the current quarter. Germany\'s official statistics have no equivalent open series, so the latest quarter here is the last one published.',
    },
    factories: {
      pick: [0, 5],
      intro: 'Making things and selling them abroad matters more to Germany than to most large economies. This page follows output by industry, how busy the plants are, and trade.',
      tiles: [[yoy(s('MANUF')), 'Factory output, year over year', P1, 'after inflation'], [s('CAPUSE'), 'Factory capacity in use', P1, EC, 'q'], [share(s('EXPORTS'), s('GDPCASH')), 'Exports, share of GDP', P1, 'goods and services', 'q']],
      groups: [
        ['Output', 'Real output, adjusted for the season and working days. 2021 = 100.', [
          chart('Factory output', ES, 'm', N0, [line('All factories', s('MANUF'))], { span: true, tipFmt: N1 }),
          chart('Cars and machinery', ES, 'm', N0, [line('Cars and parts', s('CARS'), C.accent), line('Machinery', s('MACH'))], { tipFmt: N1 }),
          chart('Industries that use the most energy', ES, 'm', N0, [line('Chemicals', s('CHEM'), C.accent), line('Basic metals', s('METAL'))], { tipFmt: N1 }),
          chart('Capacity in use', EC, 'q', P0, [line('Share of capacity', s('CAPUSE'))], { tipFmt: P1 }),
          chart('Factory confidence', EC, 'm', N0, [line('Balance of answers', s('INDCONF'))], { zero: true, tipFmt: N1 }),
        ]],
        ['Selling abroad', 'In euros of the day, so prices as well as amounts move these.', [
          chart('Exports, a quarter', ES, 'q', B0, [line('Goods', s('EXPG')), line('Services', s('EXPS'), C.accent)]),
          chart('Exports minus imports, a quarter', ES, 'q', B0, [bar('Goods and services', balance)], { zero: true }),
          chart('Exports and imports, share of GDP', ES, 'q', P0, [line('Exports', share(s('EXPORTS'), s('GDPCASH'))), line('Imports', share(s('IMPORTS'), s('GDPCASH')), C.accent)], { tipFmt: P1 }),
          chart('Goods sold abroad by type, a year', `${ES} trade in goods`, 'y', B0, [line('Machines and vehicles', goods('machines', 'x')), line('Chemicals and medicines', goods('chemicals', 'x'), C.accent), line('Other factory goods', goods('other', 'x'), C.ok), line('Food and drink', goods('food', 'x'), C.s4)], { full: true }),
          chart('Goods sold minus goods bought, by type, a year', `${ES} trade in goods`, 'y', B0, [line('Machines and vehicles', minus(goods('machines', 'x'), goods('machines', 'm'))), line('Chemicals and medicines', minus(goods('chemicals', 'x'), goods('chemicals', 'm')), C.accent), line('Fuels', minus(goods('fuels', 'x'), goods('fuels', 'm')), C.bad)], { full: true, zero: true, span: true }),
        ]],
      ],
      after: (root) => {
        const rows = Object.entries(BRANCH).filter(([k]) => D.branches[k]).map(([k, name]) => { const p = D.branches[k], o = new Map(p.map(([d, v]) => [d.slice(0, 4), v])), y = p[p.length - 1][0].slice(0, 4); return { name, v: o.get(y), y, w: (o.get(y) / D.sectors.C[y]) * 100, w0: (o.get('2000') / D.sectors.C['2000']) * 100 }; }).sort((a, b) => b.v - a.v);
        root.append(...section('The largest factory industries', `Value added: sales less what the factory buys in. ${rows[0].y}, the latest year with this detail.`, panels(1, h('section', { class: 'panel' }, table([
          { label: 'Industry', get: (r) => r.name }, { label: 'Value added', num: true, get: (r) => ebn(r.v, 1) }, { label: 'Share of all factories', num: true, get: (r) => P1(r.w) }, { label: 'Share in 2000', num: true, get: (r) => P1(r.w0) }], rows)))));
      },
      note: 'Goods by type are customs figures and count everything that crosses the border; exports a quarter are from the national accounts, so the two do not add up exactly.',
    },
    labour: {
      pick: [0, 5],
      intro: 'Jobs, pay and slack. The unemployment rate here is the international measure from the Labour Force Survey. Germany\'s own registered rate counts differently and is higher.',
      tiles: [[s('UNEMP'), 'Unemployment rate', P1, ES], [s('JOBS'), 'People in work', M(2), 'employees and self-employed', 'q'], [s('WAGES'), 'Hourly pay, year over year', P1, ES, 'q']],
      groups: [
        ['Jobs', 'People who work in Germany, wherever they live.', [
          chart('Unemployment rate', ES, 'm', P1, [line('All ages', s('UNEMP')), line('Under 25', s('YOUTH'), C.accent)], { span: true }),
          chart('People in work', ES, 'q', M(1), [line('In work', s('JOBS'))], { tipFmt: M(2) }),
          chart('Employment rate, ages 20 to 64', ES, 'q', P0, [line('Employed', s('EMPRATE'))], { tipFmt: P1 }),
          chart('Jobs by type of work', ES, 'q', M(1), [line('Public services, schools and health', s('JOBSO')), line('Factories', s('JOBSC'), C.accent), line('Professional and support services', s('JOBSM'), C.ok), line('Construction', s('JOBSF'), C.s4)], { span: true, tipFmt: M(2) }),
        ]],
        ['Pay, hours and slack', 'Pay is wages and salaries per hour. Unit labour costs are pay per unit of output.', [
          chart('Hourly pay against prices, year over year', ES, 'q', P1, [line('Hourly pay', s('WAGES')), line('Consumer prices', quarterly(s('CPI')), C.accent)], { zero: true }),
          chart('Unit labour costs, year over year', ES, 'q', P1, [line('Unit labour costs', s('ULC'))], { zero: true }),
          chart('Output per hour, year over year', ES, 'q', P1, [bar('Output per hour', s('PRODY'))], { zero: true }),
          chart('Hours worked per person, a quarter', ES, 'q', N0, [line('Hours', s('HOURS'))], { tipFmt: N1 }),
          chart('Open positions', ES, 'q', P1, [line('Share of all jobs that are vacant', s('JOBVAC'))], { span: true }),
        ]],
      ],
    },
    inflation: {
      pick: [0, 5],
      intro: 'Twelve-month price changes on the measure the European Central Bank targets, the harmonised index (HICP). Its target is 2% for the euro area as a whole.',
      tiles: [[s('CPI'), 'Consumer prices, year over year', P1, 'harmonised index'], [s('CORE'), 'Core prices, year over year', P1, 'without energy, food, alcohol and tobacco'], [s('CPISERV'), 'Services prices, year over year', P1, ES]],
      groups: [
        ['Consumer prices', 'Germany\'s national index uses different weights, so its headline can differ by a few tenths.', [
          chart('Consumer prices, year over year', ES, 'm', P1, [line('All items', s('CPI')), line('Core', s('CORE'), C.accent)], { span: true, tall: true, zero: true }),
          chart('Services and goods, year over year', ES, 'm', P1, [line('Services', s('CPISERV'), C.accent), line('Goods other than energy', s('CPIGOODS'))], { zero: true }),
          chart('Food and energy, year over year', ES, 'm', P0, [line('Food, alcohol and tobacco', s('CPIFOOD')), line('Energy', s('CPIENERGY'), C.accent)], { zero: true, tipFmt: P1 }),
        ]],
        ['Before the shop', 'What factories, mines and power firms charge their customers. These often move before consumer prices.', [
          chart('Producer prices, year over year', ES, 'm', P0, [line('Producer prices', yoy(s('PPI')))], { zero: true, tipFmt: P1 }),
          chart('Unit labour costs, year over year', ES, 'q', P1, [line('Unit labour costs', s('ULC'))], { zero: true }),
        ]],
      ],
    },
    energy: {
      pick: [0, 4],
      intro: 'Germany closed its last nuclear plants in April 2023 and is moving from coal to wind and solar. Energy costs also matter to its factories. This page follows the power mix, gas and prices.',
      tiles: [[power('POWRENEW'), 'Power from renewable sources', P0, 'share over 12 months'], [s('POWERHOME', 100), 'Power price for a home', cents, 'euro cents per kWh with taxes', 'h'], [netGas, 'Gas imports less exports, over 12 months', (v) => `${v.toFixed(0)} bcm`, 'billion cubic metres']],
      groups: [
        ['Where the power comes from', 'Share of electricity generated, over 12 months, so the seasons even out.', [
          chart('Power by source', ES, 'm', P0, [line('Wind', power('POWWIND')), line('Solar', power('POWSOLAR'), C.accent), line('Coal and lignite', power('POWCOAL'), C.bad), line('Natural gas', power('POWGAS'), C.ok), line('Nuclear', power('POWNUCLEAR'), C.s4)], { span: true, tall: true, tipFmt: P1 }),
          chart('All renewable sources', ES, 'm', P0, [line('Wind, solar, water, biomass and other', power('POWRENEW'), C.ok)], { tipFmt: P1 }),
          chart('Electricity generated, a year', ES, 'm', (v) => `${v.toFixed(0)} TWh`, [line('Over 12 months', y12('POWTOTAL'))]),
        ]],
        ['Gas', 'Gas also passes through Germany to its neighbours, so imports are shown with exports.', [
          chart('Gas imports and exports, over 12 months', ES, 'm', (v) => `${v.toFixed(0)} bcm`, [line('Imports', y12('GASIMP')), line('Exports', y12('GASEXP'), C.accent)], { tipFmt: (v) => `${v.toFixed(1)} bcm` }),
          chart('Gas used, over 12 months', ES, 'm', (v) => `${v.toFixed(0)} bcm`, [line('Used in Germany', y12('GASUSE'))], { tipFmt: (v) => `${v.toFixed(1)} bcm` }),
        ]],
        ['Prices', 'Euro cents per kilowatt hour, taxes included, as an average for each half-year. The date is the first month of the half.', [
          chart('Power price for homes and firms', ES, 'm', cents, [line('Homes using 2,500 to 5,000 kWh a year', s('POWERHOME', 100)), line('Firms', s('POWERIND', 100), C.accent)]),
          chart('Gas price for homes', ES, 'm', cents, [line('Homes using 20 to 200 GJ a year', s('GASHOME', 100))]),
        ]],
      ],
      note: 'The split by source starts in 2017; wind, water and nuclear go back to 2008. Shares over 12 months start a year later. bcm is billion cubic metres.',
    },
    housing: {
      pick: [0, 2],
      intro: 'Prices, building and borrowing. About half of German households rent, more than in most of Europe, so house prices reach household budgets more slowly than in the US or the UK.',
      tiles: [[s('HOUSEPRICEY'), 'House prices, year over year', P1, ES, 'q'], [s('MORTGAGE'), 'Rate on new home loans', pct(2), BB], [yoy(rolling(s('PERMITS'), 3, 'mean')), 'Homes permitted, year over year', P1, 'three-month average']],
      groups: [
        ['Prices and loans', 'House prices cover new and existing homes. The loan rate is the average on loans agreed in the month.', [
          chart('House prices, year over year', ES, 'q', P1, [line('House prices', s('HOUSEPRICEY'))], { zero: true }),
          chart('House prices after inflation, start of 2015 = 100', `${ES}, calculated`, 'q', N0, [line('Real house prices', realHouse(D))], { tipFmt: N1 }),
          chart('Rate on new home loans and the 10-year Bund', BB, 'm', pct(1), [line('New home loans', s('MORTGAGE')), line('10-year Bund', monthly(s('BUND10')), C.accent)], { span: true, tipFmt: pct(2) }),
        ]],
        ['Building', '2021 = 100, adjusted for the season.', [
          chart('Homes permitted', ES, 'm', N0, [line('Homes permitted, three-month average', rolling(s('PERMITS'), 3, 'mean'))], { tipFmt: N1 }),
          chart('Construction output', ES, 'm', N0, [line('Construction output', s('CONSTR'))], { tipFmt: N1 }),
        ]],
      ],
    },
    autos: {
      pick: [0, 3],
      intro: 'Cars are the largest factory industry in Germany. This page shows what buyers choose and what the plants make.',
      tiles: [[s('CARTOTAL', 1e-3), 'New cars registered', M(2), 'in the year', 'y'], [cars('CARELECTRIC'), 'Battery electric, share of new cars', P1, ES, 'y'], [yoy(s('CARS')), 'Output of cars and parts, year over year', P1, 'after inflation']],
      groups: [
        ['What buyers choose', 'New passenger cars by what powers them. Plug-in hybrids are counted apart from other hybrids.', [
          chart('Share of new cars by engine', ES, 'y', P0, [line('Petrol', cars('CARPETROL')), line('Diesel', cars('CARDIESEL'), C.s4), line('Hybrid', cars('CARHYBRID'), C.ok), line('Battery electric', cars('CARELECTRIC'), C.accent), line('Plug-in hybrid', cars('CARPLUGIN'), C.bad)], { span: true, tall: true, full: true, tipFmt: P1 }),
          chart('New cars registered', ES, 'y', M(1), [bar('New cars', s('CARTOTAL', 1e-3))], { full: true, tipFmt: M(2) }),
          chart('Battery electric cars registered', ES, 'y', (v) => `${v.toFixed(0)}K`, [bar('Battery electric', s('CARELECTRIC'), C.accent)], { full: true }),
        ]],
        ['What the plants make', 'Real output, 2021 = 100, against all factories.', [
          chart('Output of cars and parts', ES, 'm', N0, [line('Cars and parts', s('CARS'), C.accent), line('All factories', s('MANUF'))], { tipFmt: N1 }),
          chart('Value added by the car industry', ES, 'y', B0, [line('Cars and parts', pts(D.branches.C29), C.accent)], { full: true, tipFmt: (v) => ebn(v, 1) }),
        ]],
      ],
      note: 'The split into petrol, diesel and hybrids starts in 2017. In December 2023 the subsidy for buying an electric car ended early, which pulled sales into 2023 and away from 2024.',
    },
    consumer: {
      pick: [0, 2],
      intro: 'Household spending, saving, confidence and debt. German households save more of their income than most, and owe less than those in the US or the UK.',
      tiles: [[yoyQ(s('CONS')), 'Household spending, year over year', P1, 'after inflation', 'q'], [s('SAVING'), 'Saving rate', P1, 'share of income, before wear on homes', 'q'], [s('CONSCONF'), 'Consumer confidence', N1, 'balance of answers']],
      groups: [
        ['Spending and mood', 'Confidence is good answers minus bad ones; its long-run average is below zero.', [
          chart('Household spending, year over year', ES, 'q', P1, [line('Real spending', yoyQ(s('CONS')))], { zero: true }),
          chart('Shop sales, 2021 = 100', ES, 'm', N0, [line('Sales after inflation', s('RETAIL'))], { tipFmt: N1 }),
          chart('Consumer confidence', EC, 'm', N0, [line('Balance of answers', s('CONSCONF'))], { zero: true, tipFmt: N1, span: true }),
        ]],
        ['Saving and debt', 'The saving rate is gross: before wear on homes, so it is higher than the net rate German statistics often quote.', [
          chart('Saving rate', ES, 'q', P0, [line('Share of income saved', s('SAVING'))], { tipFmt: P1 }),
          chart('Household debt, share of GDP', ES, 'y', P0, [line('Loans owed by households', s('HHDEBT'))], { full: true, tipFmt: P1 }),
        ]],
      ],
      after: (root) => mix(root, D),
    },
    business: {
      pick: [0, 3],
      intro: 'What companies invest and expect, how many start and how many close.',
      tiles: [[yoyQ(s('INVEST')), 'Investment, year over year', P1, 'after inflation', 'q'], [s('INDCONF'), 'Factory confidence', N1, 'balance of answers'], [yoyQ(s('FAIL')), 'Bankruptcies, year over year', P1, 'companies', 'q']],
      groups: [
        ['Investment and mood', 'Investment includes homes, buildings, machines and software, by firms and government.', [
          chart('Investment, year over year', ES, 'q', P1, [line('Real investment', yoyQ(s('INVEST')))], { zero: true }),
          chart('Investment, share of real GDP', `${ES}, calculated`, 'q', P1, [line('Investment', share(s('INVEST'), s('GDP')))]),
          chart('Factory confidence', EC, 'm', N0, [line('Balance of answers', s('INDCONF'))], { zero: true, tipFmt: N1 }),
          chart('Factory capacity in use', EC, 'q', P0, [line('Share of capacity', s('CAPUSE'))], { tipFmt: P1 }),
        ]],
        ['Starting and closing', 'Indexes, 2021 = 100, adjusted for the season. In 2021 bankruptcies were unusually low because the duty to file was paused and firms had state support.', [
          chart('New firms and bankruptcies', ES, 'q', N0, [line('Firms registered', s('START')), line('Bankruptcies', s('FAIL'), C.accent)], { span: true, tipFmt: N1 }),
        ]],
      ],
    },
    travel: {
      pick: [0, 1],
      intro: 'Nights spent in hotels, guest houses, holiday homes and campsites. Most guests are from Germany itself.',
      tiles: [[y12('NIGHTS'), 'Nights over 12 months', M(0), 'all guests'], [yoy(s('NIGHTS')), 'Nights, year over year', P1, 'all guests'], [share(y12('NIGHTSFOR'), y12('NIGHTS')), 'Guests from abroad, share of nights', P1, 'over 12 months']],
      groups: [
        ['Nights away', 'Totals over 12 months, so the summer peak does not hide the trend.', [
          chart('Nights over 12 months', ES, 'm', M(0), [line('All guests', y12('NIGHTS')), line('Guests from abroad', y12('NIGHTSFOR'), C.accent)], { span: true }),
          chart('Nights by month', ES, 'm', M(0), [bar('All guests', s('NIGHTS'))], { tipFmt: M(1) }),
          chart('Guests from abroad, share of nights', ES, 'm', P0, [line('Share over 12 months', share(y12('NIGHTSFOR'), y12('NIGHTS')), C.accent)], { tipFmt: P1 }),
        ]],
      ],
    },
  };
}

// the last value of each quarter's months averaged, and the average of each month's days
const grouped = (p, key, full) => { const o = new Map(); for (const [t, v] of p) { const k = key(new Date(t)); if (!o.has(k)) o.set(k, []); o.get(k).push(v); } return [...o].filter(([, a]) => a.length >= full).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length]); };
const quarterly = (p) => grouped(p, (d) => Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1), 3);
const monthly = (p) => grouped(p, (d) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), 10);

// house prices divided by the consumer price index
function realHouse(D) {
  const cp = quarterly(S(D, 'CPIX')), hp = S(D, 'HOUSEPRICE'), r = combine(hp, [cp], (a, b) => a / b);
  return since(r, 2015);
}

function mix(root, D) {
  const ys = Object.keys(D.spend.TOTAL), y = ys[ys.length - 1], y0 = ys[0], w = (k, yr) => (D.spend[k][yr] / D.spend.TOTAL[yr]) * 100;
  const rows = Object.entries(SPEND).map(([k, name]) => ({ k, name, v: D.spend[k][y], w: w(k, y), w0: w(k, y0) })).sort((a, b) => b.w - a.w);
  root.append(...section('Where the money goes', `Household spending in Germany in ${y}, the last year Eurostat has with this detail for Germany.`, panels(1, h('section', { class: 'panel' }, table([
    { label: 'Spending on', get: (r) => r.name }, { label: 'Amount', num: true, get: (r) => ebn(r.v, 1) }, { label: `Share in ${y}`, num: true, get: (r) => P1(r.w) }, { label: `Share in ${y0}`, num: true, get: (r) => P1(r.w0) },
    { label: 'Change, points', num: true, get: (r) => fmt.signed(r.w - r.w0) }], rows)))));
}

function industries(root, D, params, setParam) {
  const ys = Object.keys(D.sectors.TOTAL).filter((y) => Object.keys(SEC).every((k) => D.sectors[k]?.[y] != null)), y = ys[ys.length - 1];
  const sum = (yr) => Object.keys(SEC).reduce((a, k) => a + D.sectors[k][yr], 0), w = (k, yr) => (D.sectors[k][yr] / sum(yr)) * 100;
  root.append(viewHead('Economy', 'What makes up the German economy, how each industry has grown, and how the mix has shifted since 2000. Figures are value added: what an industry sells less what it buys in.'));
  const g = (k) => yoyQ(pts(D.real[k])), one = (k, l) => readingCell({ label: l, value: P1(w(k, y)), deltaText: `${P1(w(k, ys[0]))} in ${ys[0]}`, when: `share of the economy, ${y}` });
  root.append(panels(3, one('B-E', SEC['B-E']), one('O-Q', SEC['O-Q']), one('J', SEC.J)));
  const sr = Object.entries(SEC).map(([k, name], i) => ({ name, color: HUES[i], values: Object.fromEntries(ys.map((yr) => [yr, w(k, yr)])) }));
  const p = panel('Share of the economy by industry', `${ES}, value added at current prices`, { chartCls: 'tall' });
  p.head.after(legend(sr.map((x) => ({ ...x, box: true }))));
  root.append(...section('The mix', 'Every bar adds up to 100%.', panels(1, p.node)));
  requestAnimationFrame(() => barChart(p.body, { cats: ys, series: sr, stacked: true, yFmt: P0, label: 'Share of the economy by industry' }));
  const rows = Object.entries(SEC).map(([k, name]) => { const q = pts(D.real[k]), z = since(q, 2019); return { name, v: D.sectors[k][y], w: w(k, y), w0: w(k, ys[0]), g: last(yoyQ(q)), c: last(z)[1] - 100 }; }).sort((a, b) => b.v - a.v);
  root.append(...section('Industry by industry', `Size in ${y}; real growth is after inflation, to ${fmt.quarter(rows[0].g[0])}.`, panels(1, h('section', { class: 'panel' }, table([
    { label: 'Industry', get: (r) => r.name }, { label: 'Value added', num: true, get: (r) => ebn(r.v) }, { label: 'Share', num: true, get: (r) => P1(r.w) }, { label: `Share in ${ys[0]}`, num: true, get: (r) => P1(r.w0) },
    { label: 'Real growth on a year', num: true, get: (r) => P1(r.g[1]) }, { label: 'Real change since early 2019', num: true, get: (r) => P1(r.c) }], rows)))));
  const specs = [
    chart('Real output since the start of 2019: goods', ES, 'q', N0, [line('Factories', since(pts(D.real.C), 2019), C.accent), line('Construction', since(pts(D.real.F), 2019)), line('Whole economy', since(pts(D.real.TOTAL), 2019), C.ref)], { tipFmt: N1 }),
    chart('Real output since the start of 2019: services', ES, 'q', N0, [line('Information and communication', since(pts(D.real.J), 2019), C.accent), line('Public services, schools and health', since(pts(D.real['O-Q']), 2019)), line('Finance and insurance', since(pts(D.real.K), 2019), C.ok), line('Whole economy', since(pts(D.real.TOTAL), 2019), C.ref)], { tipFmt: N1 }),
    chart('Real output, year over year', ES, 'q', P1, [line('Industry and energy', g('B-E'), C.accent), line('Shops, transport and hotels', g('G-I')), line('Professional and support services', g('M_N'), C.ok)], { zero: true, span: true }),
  ];
  let c;
  const rc = rangeControl(params, setParam, (x0) => c.draw(x0));
  c = chartGrid(specs, rc.x0);
  root.append(...section('How each has grown', 'After inflation. In the first two charts, the start of 2019 is 100.', controls(rc.node), c.node));
}

export async function render(root, params, { setParam, sub, isCurrent }) {
  if (sub === 'fc') { await forecasts(root, params, { setParam, isCurrent }); return; }
  let D;
  try { D = await load('de.json'); } catch (e) { root.append(viewHead('Economy'), failed('German data', e)); return; }
  if (!isCurrent()) return;
  if (sub === 'industries') { industries(root, D, params, setParam); return; }
  const page = pages(D)[sub];
  root.append(viewHead('Economy', page.intro), tiles(page.tiles));
  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  for (const [title, subtitle, specs] of page.groups) {
    const g = chartGrid(specs.filter((sp) => sp.series.some((q) => q.points.length)), rc.x0);
    grids.push(g);
    root.append(...section(title, subtitle, g.node));
  }
  page.after?.(root);
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart, to see which moves first and how they line up.', cp.node)); }
  if (page.note) root.append(note(page.note));
}
