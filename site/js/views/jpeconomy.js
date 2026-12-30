// Japan: the Economy pages. Same order as the US, UK and German ones, plus factories and exports, and visitors.
// Data: site/data/jp.json from scripts/jp.py (Statistics Bureau, Cabinet Office, Bank of Japan, Ministry of Finance, Japan Customs; the EIA for electricity and the BIS for house prices).
import { h, legend } from '../charts.js';
import { load, S, T, yoy, yoyQ, rolling, combine, fmt, last } from '../data.js';
import { viewHead, section, failed, panels, panel, readingCell, note, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { barChart } from '../bars.js';

export const SUBS = [
  ['growth', 'Growth'], ['industries', 'GDP by industry'], ['factories', 'Factories and exports'], ['labour', 'Labour'], ['inflation', 'Inflation'], ['energy', 'Energy'],
  ['housing', 'Housing'], ['autos', 'Autos'], ['consumer', 'Consumer'], ['business', 'Business'], ['travel', 'Visitors and travel'],
];

const pct = (d = 1) => (v) => `${v < 0 && +v.toFixed(d) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const P2 = pct(2), P1 = pct(1), P0 = pct(0);
export const yen = (d = 0) => (v) => (v === 0 ? '¥0' : Math.abs(v) < 1 ? `${v < 0 ? '−' : ''}¥${(Math.abs(v) * 1000).toFixed(0)}B` : `${v < 0 ? '−' : ''}¥${Math.abs(v).toFixed(d)}T`);
const Y0 = yen(0), Y1 = yen(1);
const num = (d) => (v) => `${v < 0 && +v.toFixed(d) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const N0 = num(0), N1 = num(1), N2 = num(2);
const M = (d = 1) => (v) => `${v.toFixed(d)}M`;
const K = (v) => `${v.toFixed(0)}K`;
const pts = (rows, k = 1) => (rows || []).map(([d, v]) => [T(d), v * k]);
const years = (o, k = 1) => Object.keys(o).sort().map((y) => [Date.UTC(+y, 0, 1), o[y] * k]);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const bar = (name, points, color = C.s1, more = {}) => line(name, points, color, { type: 'bar', ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const qoq = (p) => p.slice(1).map(([t, v], i) => [t, (v / p[i][1] - 1) * 100]);
// The ministry changed the retail survey in January 2025: amounts on either side of that month do not compare, so 2025 has no yearly rate here
const shopRate = (p) => yoy(p).filter(([t]) => new Date(t).getUTCFullYear() !== 2025);
// A level from the published yearly rates, which allow for the breaks that a new sample of workplaces brings; the plain index jumps at them
const chained = (level, rate, y0) => { const m = new Map(level.filter(([t]) => t < Date.UTC(y0 + 1, 0, 1))); for (const [t, r] of rate) { const d = new Date(t), b = m.get(Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), 1)); if (d.getUTCFullYear() > y0 && b) m.set(t, b * (1 + r / 100)); } return [...m].sort((a, b) => a[0] - b[0]); };
const share = (a, b) => combine(a, [b], (x, y) => (x / y) * 100);
const minus = (a, b) => combine(a, [b], (x, y) => x - y);
const since = (p, y) => { const b = p.find(([t]) => t >= Date.UTC(y, 0, 1)); return b ? p.map(([t, v]) => [t, (v / b[1]) * 100]) : []; };
const grouped = (p, key, full) => { const o = new Map(); for (const [t, v] of p) { const k = key(new Date(t)); if (!o.has(k)) o.set(k, []); o.get(k).push(v); } return [...o].filter(([, a]) => a.length >= full).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length]); };
export const quarterly = (p) => grouped(p, (d) => Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1), 3);

const SB = 'Statistics Bureau of Japan', CO = 'Cabinet Office', BJ = 'Bank of Japan', MF = 'Ministry of Finance', EI = 'US Energy Information Administration', BIS = 'Bank for International Settlements', DASH = 'via the Statistics Bureau';
const METI = `Ministry of Economy, Trade and Industry, ${DASH}`, MHLW = `Ministry of Health, Labour and Welfare, ${DASH}`, MLIT = `Ministry of Land, Infrastructure, Transport and Tourism, ${DASH}`;
export const SEC = {
  factories: 'Factories', estate: 'Real estate', shops: 'Shops and wholesalers', professional: 'Professional and support services', info: 'Information and communication', health: 'Health and care', building: 'Construction', transport: 'Transport and post',
  public: 'Public administration', other: 'Other services', finance: 'Finance and insurance', education: 'Education', utilities: 'Power, gas, water and waste', hotels: 'Hotels and restaurants', farm: 'Farming, forestry and fishing', mining: 'Mining',
};
export const BRANCH = { vehicles: 'Cars and other vehicles', machinery: 'Machinery', food: 'Food and drink', metals: 'Basic metals', chemicals: 'Chemicals and medicines', electrical: 'Electrical equipment', chips: 'Chips and electronic parts', metalgoods: 'Metal products', fuels: 'Petroleum and coal products', electronics: 'Computers and communication equipment', textiles: 'Textiles' };
const SPEND = { 4: 'Housing, water and energy', 1: 'Food and soft drinks', 7: 'Transport', 11: 'Restaurants and hotels', 8: 'Phone, internet and media', 13: 'Personal care and other', 9: 'Recreation and culture', 12: 'Insurance and finance', 6: 'Health', 5: 'Furnishing and upkeep', 3: 'Clothing and shoes', 2: 'Alcohol and tobacco', 10: 'Education' };
const HUES = [C.s1, C.accent, C.ok, C.s4, C.s3, C.s2, C.bad, 'var(--color-rule-2)', 'var(--series-ref)', 'var(--color-accent-soft)'];

// freq: how a tile's date reads
const when = (t, f) => (f === 'y' ? String(new Date(t).getUTCFullYear()) : f === 'q' ? fmt.quarter(t) : f === 'd' ? fmt.date(t) : fmt.month(t));
const tiles = (list) => panels(3, ...list.map(([p, label, f, text, freq = 'm']) => {
  const b = last(p || []);
  if (!b) return readingCell({ label, value: 'n/a' });
  const a = p[p.length - 2];
  return readingCell({ label, value: f(b[1]), deltaText: a ? `previous ${f(a[1])}` : null, when: `${text}, ${when(b[0], freq)}` });
}));

function pages(D) {
  const s = (id, k = 1) => S(D, id, k);
  const real = (k) => pts(D.real[k]);
  const y12 = (id) => rolling(s(id), 12); // a year's total, month by month
  const power = (id) => share(s(id), s('EALL'));
  const avg3 = (p) => rolling(p, 3, 'mean');
  const homes = (id) => rolling(s(id, 1e-3), 12);
  const vehicles = years(D.branches.vehicles), made = years(D.sectors.factories);
  return {
    growth: {
      pick: [1, 4],
      intro: 'How fast the Japanese economy is growing. Quarterly growth is on the quarter before and is not annualized. The working-age population has been shrinking since the 1990s, so output a person says more here than in most countries.',
      tiles: [[qoq(s('GDP')), 'Real GDP, latest quarter', P1, 'on the quarter before', 'q'], [yoyQ(s('GDP')), 'Real GDP, year over year', P1, CO, 'q'], [yoyQ(s('GDPCASH')), 'Nominal GDP, year over year', P1, 'before inflation', 'q']],
      groups: [
        ['Output', 'Japanese and US headlines often quote growth at a yearly pace. Multiply the quarterly rate by about four to get close to it.', [
          chart('Real GDP growth, quarter on quarter', CO, 'q', P1, [bar('Real GDP', qoq(s('GDP')))], { span: true }),
          chart('Real GDP, year over year', CO, 'q', P1, [line('Real GDP', yoyQ(s('GDP')))], { zero: true }),
          chart('Real GDP a person, year over year', `${CO}, population from the ${SB}, calculated`, 'q', P1, [line('Real GDP a person', yoyQ(combine(s('GDP'), [quarterly(s('POP'))], (a, b) => a / b)))], { zero: true }),
        ]],
        ['In yen of the day', 'For more than twenty years prices barely rose, so the economy measured in yen hardly grew either. That changed in 2022.', [
          chart('Nominal GDP, yearly pace', CO, 'q', Y0, [line('Nominal GDP', s('GDPCASH'))], { span: true, full: true }),
          chart('Nominal and real GDP, year over year', CO, 'q', P1, [line('Nominal', yoyQ(s('GDPCASH')), C.accent), line('Real', yoyQ(s('GDP')))], { zero: true, span: true }),
        ]],
        ['What drives it', 'Real, so after inflation, and adjusted for the season.', [
          chart('Household spending and business investment, year over year', CO, 'q', P1, [line('Household spending', yoyQ(s('CONS'))), line('Business investment', yoyQ(s('CAPEX')), C.accent)], { zero: true }),
          chart('Government spending, year over year', CO, 'q', P1, [line('Day-to-day spending', yoyQ(s('GOV'))), line('Public investment', yoyQ(s('PUBINV')), C.accent)], { zero: true }),
          chart('Size of the real economy, start of 2019 = 100', CO, 'q', N0, [line('GDP', since(s('GDP'), 2019)), line('Household spending', since(s('CONS'), 2019), C.ok), line('Business investment', since(s('CAPEX'), 2019), C.accent)], { span: true, tipFmt: N1 }),
        ]],
      ],
      note: 'The sales tax went from 5% to 8% in April 2014 and to 10% in October 2019. Households bought ahead of both dates and cut back after, which shows as a jump and a drop in these charts.',
    },
    factories: {
      pick: [0, 4],
      intro: 'Output by industry, how busy the plants are, what managers say, and trade. Japan imports nearly all its oil and gas, so the price of energy and the value of the yen move its trade balance.',
      tiles: [[yoy(s('PROD')), 'Industrial output, year over year', P1, METI], [s('TKLM'), 'Mood of large manufacturers', N0, 'Tankan survey, share saying good less share saying bad', 'q'], [y12('CUSTEXP'), 'Goods exports, last 12 months', Y1, 'Japan Customs']],
      groups: [
        ['Output', 'Adjusted for the season, 2020 = 100.', [
          chart('Industrial output', METI, 'm', N0, [line('Mining and manufacturing', s('PROD'))], { span: true, tipFmt: N1 }),
          chart('Use of factory capacity', METI, 'm', N0, [line('2020 = 100', s('OPRATE'))], { tipFmt: N1 }),
          chart('Stocks of finished goods against shipments', METI, 'm', N0, [line('2020 = 100', s('STOCKS'), C.accent)], { tipFmt: N1 }),
          chart('Real output of vehicle makers and all factories, start of 2019 = 100', CO, 'q', N0, [line('Cars and other vehicles', since(real('CARS'), 2019), C.accent), line('All factories', since(real('factories'), 2019))], { span: true, tipFmt: N1 }),
        ]],
        ['What managers say', `The ${BJ}'s Tankan asks about 9,000 firms each quarter whether business is good or bad. The figure is the share answering good less the share answering bad.`, [
          chart('Mood of manufacturers', `${BJ}, Tankan`, 'q', N0, [line('Large firms', s('TKLM'), C.accent), line('Small firms', s('TKSM'))], { zero: true, span: true }),
        ]],
        ['Selling abroad', 'In yen of the day, so a weaker yen raises these even when the amount shipped does not change.', [
          chart('Goods exports and imports, last 12 months', 'Japan Customs', 'm', Y0, [line('Exports', y12('CUSTEXP'), C.accent), line('Imports', y12('CUSTIMP'))], { tipFmt: Y1 }),
          chart('Exports less imports of goods, last 12 months', 'Japan Customs, calculated', 'm', Y0, [bar('Balance', minus(y12('CUSTEXP'), y12('CUSTIMP')))], { zero: true, tipFmt: Y1 }),
          chart('Real exports and imports of goods and services, yearly pace', CO, 'q', Y0, [line('Exports', s('EXPORTS'), C.accent), line('Imports', s('IMPORTS'))], { tipFmt: Y1 }),
          chart('Exports and imports, share of GDP', CO, 'q', P0, [line('Exports', share(s('EXPORTSCASH'), s('GDPCASH')), C.accent), line('Imports', share(s('IMPORTSCASH'), s('GDPCASH')))], { tipFmt: P1 }),
        ]],
      ],
      after: (root) => {
        const ys = Object.keys(D.branches.vehicles).sort(), y = ys[ys.length - 1], y0 = ys[0], w = (k, yr) => (D.branches[k][yr] / D.sectors.factories[yr]) * 100;
        const rows = Object.entries(BRANCH).map(([k, name]) => ({ name, v: D.branches[k][y], w: w(k, y), w0: w(k, y0) })).sort((a, b) => b.v - a.v);
        root.append(...section('The largest factory industries', `Value added: sales less what the factory buys in. ${y}, the latest year with this detail.`, panels(1, h('section', { class: 'panel' }, table([
          { label: 'Industry', get: (r) => r.name }, { label: 'Value added', num: true, get: (r) => Y1(r.v) }, { label: 'Share of all factories', num: true, get: (r) => P1(r.w) }, { label: `Share in ${y0}`, num: true, get: (r) => P1(r.w0) }, { label: 'Change, points', num: true, get: (r) => fmt.signed(r.w - r.w0) }], rows)))));
      },
      note: 'The customs figures count goods that cross the border. Exports in GDP also count services, such as what foreign visitors spend in Japan.',
    },
    labour: {
      pick: [0, 4],
      intro: 'Unemployment is low because workers are scarce: more women and older people work than before, while the number of people of working age falls. The question is whether pay keeps up with prices.',
      tiles: [[s('UNEMP'), 'Unemployment rate', P1, SB], [s('JOBSPER'), 'Openings for each jobseeker', N2, MHLW], [s('REALWAGEY'), 'Real pay, year over year', P1, 'after inflation']],
      groups: [
        ['Jobs', 'Adjusted for the season, except the employment rates.', [
          chart('Unemployment rate', SB, 'm', P1, [line('Unemployment', s('UNEMP'))], { span: true }),
          chart('Openings for each jobseeker', MHLW, 'm', N1, [line('All openings', s('JOBSPER')), line('New openings and new jobseekers', s('NEWJOBSPER'), C.accent)], { tipFmt: N2 }),
          chart('People in work', SB, 'm', M(0), [line('In work', s('EMPLOYED'))], { tipFmt: M(2) }),
          chart('Employment rate by age', SB, 'm', P0, [line('15 to 64', avg12(s('EMPRATE'))), line('65 and over', avg12(s('EMPRATE65')), C.accent)], { tipFmt: P1 }),
          chart('Employment rate of women and men, 15 and over', SB, 'm', P0, [line('Women', avg12(s('EMPRATEF')), C.accent), line('Men', avg12(s('EMPRATEM')))], { tipFmt: P1 }),
          chart('Part-time, temporary and contract staff, share of employees', SB, 'q', P0, [line('Share of employees', s('NONREGPCT'), C.accent)], { tipFmt: P1, span: true }),
        ]],
        ['Pay and hours', 'Average pay a worker, with bonuses, at workplaces with five or more staff. Real pay is after inflation.', [
          chart('Pay before and after inflation, year over year', MHLW, 'm', P0, [line('Pay', s('WAGEY'), C.accent), line('Real pay', s('REALWAGEY'))], { zero: true, tipFmt: P1, span: true }),
          chart('Real pay, average of the last 12 months, 2013 = 100', `${MHLW}, calculated`, 'm', N0, [line('Real pay', since(rolling(chained(s('REALWAGE'), s('REALWAGEY'), 2013), 12, 'mean').filter(([t]) => t >= Date.UTC(2013, 11, 1)), 2013))], { tipFmt: N1 }),
          chart('Hours worked a month, average of the last 12 months', MHLW, 'm', N0, [line('Hours', avg12(s('HOURS')))], { tipFmt: N1 }),
        ]],
      ],
      note: 'The level of real pay is worked out from the published yearly rates, which allow for changes in the workplaces surveyed; hours are as published, so small breaks remain. The employment rates and hours are averages of the last 12 months, because school leavers start work each April and that makes the monthly figures jump. The employment rate of women and men counts everyone aged 15 and over, retired people too.',
    },
    inflation: {
      pick: [0, 4],
      intro: `Prices hardly rose from the mid-1990s to 2021. They have risen since 2022. The ${BJ} aims for 2% and pays most attention to prices less fresh food.`,
      tiles: [[s('CPIALL'), 'Consumer prices, year over year', P1, SB], [s('CPINOFRESH'), 'Less fresh food', P1, 'the measure the Bank of Japan forecasts'], [s('CPICORECORE'), 'Less fresh food and energy', P1, 'the underlying trend']],
      groups: [
        ['Consumer prices', 'Change on a year, as published, on the index with 2025 = 100.', [
          chart('Consumer prices, year over year', SB, 'm', P0, [line('All items', s('CPIALL')), line('Less fresh food and energy', s('CPICORECORE'), C.accent)], { span: true, tall: true, zero: true, tipFmt: P1 }),
          chart('Goods and services, year over year', SB, 'm', P0, [line('Goods', s('CPIGOODS')), line('Services', s('CPISERVICES'), C.accent)], { zero: true, tipFmt: P1 }),
          chart('Food and energy, year over year', SB, 'm', P0, [line('Food', s('CPIFOOD')), line('Energy', s('CPIENERGY'), C.accent)], { zero: true, tipFmt: P1 }),
          chart('Rice, year over year', SB, 'm', P0, [line('Rice', s('CPIRICE'), C.accent)], { zero: true, tipFmt: P1 }),
          chart('Rents, year over year', SB, 'm', P1, [line('Rent, with what owners would pay', s('CPIRENT'))], { zero: true }),
          chart('The price level, 2025 = 100', SB, 'm', N0, [line('All items', s('PXALL')), line('Food', s('PXFOOD'), C.accent), line('Services', s('PXSERVICES'), C.ok)], { span: true, tipFmt: N1 }),
        ]],
        ['Before the shop', 'What firms charge each other, and what imports cost. A weaker yen makes imports dearer.', [
          chart('Producer prices, year over year', BJ, 'm', P0, [line('Goods', yoy(s('PPI'))), line('Services sold to firms', yoy(s('SPPI')), C.accent)], { zero: true, tipFmt: P1 }),
          chart('Import prices, year over year', BJ, 'm', P0, [line('In yen', yoy(s('IMPORTPX')), C.accent), line('In the currency of the contract', yoy(s('IMPORTPXC')))], { zero: true, tipFmt: P1 }),
          chart('What firms expect inflation to be', `${BJ}, Tankan`, 'q', P1, [line('In a year', s('EXPECT1')), line('In five years', s('EXPECT5'), C.accent)], { span: true }),
        ]],
      ],
      after: (root) => prices(root, D),
      note: 'Rises in the sales tax lifted the yearly rate for twelve months from April 1997, April 2014 and October 2019. Government help with power and gas bills has lowered energy prices in some months since 2023 and raised the yearly rate when it ended.',
    },
    energy: {
      pick: [0, 2],
      intro: 'All of Japan\'s nuclear plants stopped after the Fukushima accident of March 2011, and some have restarted since 2015. Gas and coal filled most of the gap, and both come from abroad.',
      tiles: [[power('ENUC'), 'Power from nuclear plants', P1, 'share of generation', 'y'], [combineShare(s, ['ESUN', 'EWIND', 'EWATER', 'EBIO', 'EGEO']), 'Power from renewable sources', P1, 'sun, water, biomass, wind and geothermal', 'y'], [s('CPIPOWER'), 'Household power prices, year over year', P1, SB]],
      groups: [
        ['Where the power comes from', 'Share of electricity generated in the year. Coal, gas and oil are split from 2000.', [
          chart('Power by source', EI, 'y', P0, [line('Gas', power('EGAS')), line('Coal', power('ECOAL'), C.bad), line('Nuclear', power('ENUC'), C.s4), line('Sun', power('ESUN'), C.accent), line('Water', power('EWATER'), C.s3), line('Oil', power('EOIL'), C.ref)], { span: true, tall: true, full: true, tipFmt: P1 }),
          chart('Electricity generated, terawatt hours', EI, 'y', N0, [line('All sources', s('EALL'))], { full: true }),
          chart('Sun and wind, terawatt hours', EI, 'y', N0, [line('Sun', s('ESUN'), C.accent), line('Wind', s('EWIND'))], { full: true, tipFmt: N1 }),
        ]],
        ['Oil and gas', 'Japan produces almost none of either. Gas arrives as a liquid, by ship.', [
          chart('Gas brought in, billion cubic metres a year', EI, 'y', N0, [line('Imports', s('EGASIMP'), C.accent)], { full: true, tipFmt: N1 }),
          chart('Oil used, million barrels a day', EI, 'y', N1, [line('Oil and other liquids', s('EOILUSE'))], { full: true, tipFmt: N2 }),
        ]],
        ['What households pay', 'From the consumer price index, 2025 = 100.', [
          chart('Power, gas and petrol prices, 2025 = 100', SB, 'm', N0, [line('Power', s('PXPOWER'), C.accent), line('Gas', s('PXGAS')), line('Petrol and heating oil', s('PXPETROL'), C.ok)], { span: true, tipFmt: N1 }),
        ]],
      ],
      note: 'Generation leaves out the power that plants use themselves, and the latest year is an early estimate. Sources differ: others count 3 to 5 points more from gas, coal and oil, and less from biomass and waste. Shares do not add up to exactly 100%: pumping water uphill to store power uses more than it returns, and a small part comes from other sources.',
    },
    housing: {
      pick: [0, 2],
      intro: 'Prices, building and debt. Home prices in Japan fell for much of the two decades after 1991.',
      tiles: [[yoyQ(s('HOUSE')), 'Home prices, year over year', P1, BIS, 'q'], [homes('STARTS'), 'Homes started, last 12 months', K, MLIT], [share(s('HHLOANS'), quarterlyPace(s('GDPCASH'))), 'Household debt, share of GDP', P0, BJ, 'q']],
      groups: [
        ['Prices', 'The long series joins several official ones. After inflation, 2010 = 100.', [
          chart('Home prices before and after inflation, 2010 = 100', BIS, 'q', N0, [line('After inflation', s('REALHOUSE')), line('Before inflation', s('HOUSE'), C.accent)], { span: true, full: true, tipFmt: N1 }),
          chart('Home prices, year over year', BIS, 'q', P0, [line('Home prices', yoyQ(s('HOUSE')))], { zero: true, tipFmt: P1 }),
          chart('Rents, year over year', SB, 'm', P1, [line('Rent, with what owners would pay', s('CPIRENT'))], { zero: true }),
        ]],
        ['Building', 'Homes started over the last 12 months, in thousands.', [
          chart('Homes started, last 12 months', MLIT, 'm', K, [line('All homes', homes('STARTS'))], { full: true }),
          chart('Homes started by who they are for, last 12 months', MLIT, 'm', K, [line('Built by the owner', homes('STARTSOWN')), line('To rent out', homes('STARTSRENT'), C.accent), line('To sell', homes('STARTSSALE'), C.ok)], { full: true }),
          chart('Real spending on home building, yearly pace', CO, 'q', Y0, [line('Home building', s('HOMES'))], { tipFmt: Y1 }),
        ]],
        ['Debt and the cost of borrowing', 'Most Japanese home loans have a rate that can change, and it follows the Bank of Japan\'s rate.', [
          chart('Household debt, share of GDP', `${BJ} and ${CO}, calculated`, 'q', P0, [line('Loans to households', share(s('HHLOANS'), quarterlyPace(s('GDPCASH'))))], { tipFmt: P1 }),
          chart('Overnight rate between banks and the 10-year bond', `${BJ} and ${MF}`, 'd', P1, [line('Overnight rate', s('CALL'), C.accent), line('10-year government bond', s('JGB10'))], { zero: true, tipFmt: P2 }),
        ]],
      ],
    },
    autos: {
      pick: [0, 1],
      intro: 'Making cars and other vehicles is the largest factory industry in Japan. This page shows how much it adds to the economy, how the makers feel and how many cars are on the road.',
      tiles: [[share(vehicles, made), 'Vehicles, share of factory value added', P1, CO, 'y'], [s('TKCAR'), 'Mood of large vehicle makers', N0, 'Tankan, good less bad', 'q'], [s('CARS'), 'Cars on the road', M(1), MLIT, 'y']],
      groups: [
        ['What the plants add', 'Cars, trucks, ships, trains and aircraft; cars and their parts are most of it.', [
          chart('Value added by vehicle makers', CO, 'y', Y0, [line('Yen of the day', vehicles, C.accent)], { full: true, tipFmt: Y1 }),
          chart('Vehicles, share of factory value added', `${CO}, calculated`, 'y', P0, [line('Share', share(vehicles, made))], { full: true, tipFmt: P1 }),
          chart('Real output of vehicle makers, year over year', CO, 'q', P0, [bar('Vehicle makers', yoyQ(real('CARS')))], { zero: true, tipFmt: P1, span: true }),
        ]],
        ['Makers and drivers', 'The Tankan covers large car makers and their suppliers.', [
          chart('Mood of large vehicle makers', `${BJ}, Tankan`, 'q', N0, [line('Good less bad', s('TKCAR'), C.accent)], { zero: true }),
          chart('Cars on the road', MLIT, 'y', M(0), [line('Passenger cars', s('CARS'))], { full: true, tipFmt: M(1) }),
        ]],
      ],
      note: 'Monthly counts of new cars sold, and of electric cars, are published by industry associations, not as open official data, so they are not shown here.',
    },
    consumer: {
      pick: [0, 3],
      intro: 'Household spending, shops, saving and confidence. Food takes a large share of spending, so its price weighs on the mood.',
      tiles: [[yoyQ(s('CONS')), 'Household spending, year over year', P1, 'after inflation', 'q'], [shopRate(s('RETAIL')), 'Shop sales, year over year', P1, 'before inflation'], [s('CONSCONF'), 'Consumer confidence', N1, '50 is neutral']],
      groups: [
        ['Spending and mood', 'Confidence runs from 0 to 100; above 50, more households expect things to improve than to get worse.', [
          chart('Real household spending, year over year', CO, 'q', P1, [line('Real spending', yoyQ(s('CONS')))], { zero: true }),
          chart('Consumer confidence', CO, 'm', N0, [line('Households of two or more', s('CONSCONF'), C.accent)], { tipFmt: N1 }),
          chart('Shop sales, year over year', METI, 'm', P0, [bar('Before inflation', shopRate(s('RETAIL')))], { zero: true, tipFmt: P1 }),
          chart('Sales by kind of shop, last 12 months', METI, 'm', Y0, [line('Supermarkets', y12('SUPER')), line('Convenience stores', y12('CONV'), C.accent), line('Department stores', y12('DEPT'), C.ok)], { tipFmt: Y1 }),
        ]],
        ['Household budgets', 'From a monthly survey of households of two or more people.', [
          chart('Share of after-tax income spent, working households', SB, 'm', P0, [line('Average of three months', avg3(s('PROPENSITY')))], { tipFmt: P1 }),
          chart('Real spending a household, 12-month average, 2019 = 100', `${SB}, calculated`, 'm', N0, [line('Real spending', since(rolling(s('HHSPENDREAL'), 12, 'mean'), 2019))], { tipFmt: N1 }),
          chart('Savings and debt a household, average', SB, 'q', (v) => (v ? `¥${v.toFixed(0)}M` : '¥0'), [line('Savings', s('HHSAVINGS'), C.ok), line('Debt', s('HHDEBTS'), C.accent)], { tipFmt: (v) => `¥${v.toFixed(1)}M`, zero: true }),
          chart('What households own, share of GDP', `${BJ} and ${CO}, calculated`, 'q', P0, [line('Financial assets', share(s('HHASSETS'), quarterlyPace(s('GDPCASH'))))]),
        ]],
      ],
      after: (root) => mix(root, D),
      note: 'The retail survey changed in January 2025, so amounts before and after do not compare and the chart of shop sales has no rates for 2025. The ministry, which adjusts for the change, puts growth that year at about 1%. The savings average is pulled up by households with a lot; the typical household has less.',
    },
    business: {
      pick: [0, 3],
      intro: 'What companies invest, how they feel and how many fail.',
      tiles: [[yoyQ(s('CAPEX')), 'Business investment, year over year', P1, 'after inflation', 'q'], [s('TKLN'), 'Mood of large service firms', N0, 'Tankan, good less bad', 'q'], [y12('FAIL'), 'Bankruptcies, last 12 months', (v) => fmt.num(v), 'debts of ¥10 million or more']],
      groups: [
        ['Investment', 'Machinery orders come months before the spending. They leave out ships and power companies, whose orders are large and irregular.', [
          chart('Real business investment, yearly pace', CO, 'q', Y0, [line('Business investment', s('CAPEX'), C.accent)], { tipFmt: Y1 }),
          chart('Machinery orders, three-month average', `${CO}, ${DASH}`, 'm', (v) => `¥${(v * 1000).toFixed(0)}B`, [line('Private orders a month', avg3(s('MACHORD')))]),
        ]],
        ['Mood', 'Share of firms saying business is good less the share saying it is bad.', [
          chart('Large firms', `${BJ}, Tankan`, 'q', N0, [line('Services and other', s('TKLN'), C.accent), line('Factories', s('TKLM'))], { zero: true }),
          chart('Small firms', `${BJ}, Tankan`, 'q', N0, [line('Services and other', s('TKSN'), C.accent), line('Factories', s('TKSM'))], { zero: true }),
          chart('Activity in services, 2020 = 100', METI, 'm', N0, [line('All services', s('SERVICES'))], { tipFmt: N1, span: true }),
        ]],
        ['Failures', 'Companies that failed with debts of ¥10 million or more.', [
          chart('Bankruptcies, last 12 months', `Tokyo Shoko Research, ${DASH}`, 'm', (v) => fmt.num(v), [line('Companies', y12('FAIL'), C.accent)], { full: true }),
          chart('Debts of failed companies, last 12 months', `Tokyo Shoko Research, ${DASH}`, 'm', Y0, [line('Debts', y12('FAILDEBT'))], { full: true, tipFmt: Y1 }),
        ]],
      ],
    },
    travel: {
      pick: [0, 1],
      intro: 'Foreign visitors have become one of Japan\'s larger earners from abroad. A weak yen, easier visas and more flights brought them; the pandemic closed the border from 2020 until October 2022.',
      tiles: [[y12('ARRIVALS'), 'Foreign nationals entering, last 12 months', M(1), 'Immigration Services Agency'], [yoy(s('ARRIVALS')), 'Entries, year over year', P1, 'Immigration Services Agency'], [share(y12('NIGHTSFOR'), y12('NIGHTS')), 'Foreign guests, share of hotel nights', P1, 'over 12 months']],
      groups: [
        ['Coming to Japan', 'Totals over 12 months, so the seasons do not hide the trend.', [
          chart('People crossing the border, last 12 months', `Immigration Services Agency, ${DASH}`, 'm', M(0), [line('Foreign nationals entering', y12('ARRIVALS'), C.accent), line('Japanese going abroad', y12('JPOUT'))], { span: true, tipFmt: M(1) }),
          chart('Nights in hotels and inns, last 12 months', `Japan Tourism Agency, ${DASH}`, 'm', M(0), [line('All guests', y12('NIGHTS')), line('Guests from abroad', y12('NIGHTSFOR'), C.accent)], { tipFmt: M(1) }),
          chart('Guests from abroad, share of nights', `Japan Tourism Agency, ${DASH}, calculated`, 'm', P0, [line('Share over 12 months', share(y12('NIGHTSFOR'), y12('NIGHTS')), C.accent)], { tipFmt: P1 }),
        ]],
      ],
      note: 'Entries count every foreign national who comes in, residents returning from a trip too, so the figure is a little higher than the tourist board\'s count of visitors.',
    },
  };
}

const avg12 = (p) => rolling(p, 12, 'mean');
// GDP is published at a yearly pace: the average of four quarters is a year's output
const quarterlyPace = (p) => rolling(p, 4, 'mean');
const combineShare = (s, ids) => combine(s('EALL'), ids.map((k) => s(k)), (all, ...x) => (x.reduce((a, b) => a + b, 0) / all) * 100);

function prices(root, D) {
  const s = (k) => S(D, k), names = { FOOD: 'Food', HOUSING: 'Housing', FUEL: 'Power, gas and water', HOUSEHOLD: 'Furniture and household goods', CLOTHES: 'Clothes and shoes', MEDICAL: 'Medical care', TRANSPORT: 'Transport and phone', EDUCATION: 'Education', LEISURE: 'Culture and recreation', MISC: 'Other' };
  const t = last(s('CPIALL'))[0], five = Date.UTC(new Date(t).getUTCFullYear() - 5, new Date(t).getUTCMonth(), 1), on = (p, x) => p.find(([d]) => d === x)?.[1];
  const rows = Object.entries(names).map(([k, name]) => ({ name, w: D.weights[k] / 100, y: last(s('CPI' + k))[1], f: (last(s('PX' + k))[1] / on(s('PX' + k), five) - 1) * 100 })).sort((a, b) => b.w - a.w);
  root.append(...section('What has gone up, and by how much', `${fmt.month(t)}. The share is how much of a household's spending the item stands for in the index.`, panels(1, h('section', { class: 'panel' }, table([
    { label: 'Item', get: (r) => r.name }, { label: 'Share of spending', num: true, get: (r) => P1(r.w) }, { label: 'On a year', num: true, get: (r) => P1(r.y) }, { label: 'In five years', num: true, get: (r) => P1(r.f) }], rows)))));
}

function mix(root, D) {
  const ys = Object.keys(D.spend.TOTAL).sort(), y = ys[ys.length - 1], y0 = ys[0], w = (k, yr) => (D.spend[k][yr] / D.spend.TOTAL[yr]) * 100;
  const rows = Object.entries(SPEND).map(([k, name]) => ({ name, v: D.spend[k][y], w: w(k, y), w0: w(k, y0) })).sort((a, b) => b.w - a.w);
  root.append(...section('Where the money goes', `Household spending in Japan in ${y}, from the national accounts. Housing includes what owners would pay in rent.`, panels(1, h('section', { class: 'panel' }, table([
    { label: 'Spending on', get: (r) => r.name }, { label: 'Amount', num: true, get: (r) => Y1(r.v) }, { label: `Share in ${y}`, num: true, get: (r) => P1(r.w) }, { label: `Share in ${y0}`, num: true, get: (r) => P1(r.w0) },
    { label: 'Change, points', num: true, get: (r) => fmt.signed(r.w - r.w0) }], rows)))));
}

function industries(root, D, params, setParam) {
  const ks = Object.keys(SEC), ys = Object.keys(D.sectors.TOTAL).filter((y) => ks.every((k) => D.sectors[k]?.[y] != null)).sort(), y = ys[ys.length - 1];
  const sum = (yr) => ks.reduce((a, k) => a + D.sectors[k][yr], 0), w = (k, yr) => (D.sectors[k][yr] / sum(yr)) * 100;
  root.append(viewHead('Economy', `What makes up the Japanese economy, how each industry has grown, and how the mix has shifted since ${ys[0]}. Figures are value added: what an industry sells less what it buys in.`));
  const g = (k) => yoyQ(pts(D.real[k])), one = (k) => readingCell({ label: SEC[k], value: P1(w(k, y)), deltaText: `${P1(w(k, ys[0]))} in ${ys[0]}`, when: `share of the economy, ${y}` });
  root.append(panels(3, one('factories'), one('health'), one('building')));
  // sixteen colours cannot be told apart: the nine largest, and the rest together
  const top = ks.slice().sort((a, b) => w(b, y) - w(a, y)).slice(0, 9), rest = ks.filter((k) => !top.includes(k));
  const sr = [...top.map((k, i) => ({ name: SEC[k], color: HUES[i], values: Object.fromEntries(ys.map((yr) => [yr, w(k, yr)])) })), { name: 'All others', color: HUES[9], values: Object.fromEntries(ys.map((yr) => [yr, rest.reduce((a, k) => a + w(k, yr), 0)])) }];
  const p = panel('Share of the economy by industry', `${CO}, value added at current prices`, { chartCls: 'tall' });
  p.head.after(legend(sr.map((x) => ({ ...x, box: true }))));
  root.append(...section('The mix', 'Every bar adds up to 100%.', panels(1, p.node)));
  requestAnimationFrame(() => barChart(p.body, { cats: ys, series: sr, stacked: true, yFmt: P0, label: 'Share of the economy by industry' }));
  const rows = ks.map((k) => { const q = pts(D.real[k]), z = since(q, 2019); return { name: SEC[k], v: D.sectors[k][y], w: w(k, y), w0: w(k, ys[0]), g: last(yoyQ(q)), c: last(z)[1] - 100 }; }).sort((a, b) => b.v - a.v);
  root.append(...section('Industry by industry', `Size in ${y}; real growth is after inflation, to ${fmt.quarter(rows[0].g[0])}.`, panels(1, h('section', { class: 'panel' }, table([
    { label: 'Industry', get: (r) => r.name }, { label: 'Value added', num: true, get: (r) => Y1(r.v) }, { label: 'Share', num: true, get: (r) => P1(r.w) }, { label: `Share in ${ys[0]}`, num: true, get: (r) => P1(r.w0) },
    { label: 'Real growth on a year', num: true, get: (r) => P1(r.g[1]) }, { label: 'Real change since early 2019', num: true, get: (r) => P1(r.c) }], rows)))));
  const from = (n, k, c) => line(n, since(pts(D.real[k]), 2019), c), all = line('Whole economy', since(pts(D.real.ALL), 2019), C.ref);
  const specs = [
    chart('Real output since the start of 2019: goods', CO, 'q', N0, [from('Factories', 'factories', C.accent), from('Construction', 'building'), all], { tipFmt: N1 }),
    chart('Real output since the start of 2019: services', CO, 'q', N0, [from('Information and communication', 'info', C.accent), from('Health and care', 'health'), from('Hotels and restaurants', 'hotels', C.ok), all], { tipFmt: N1 }),
    chart('Real output, year over year', CO, 'q', P0, [line('Factories', g('factories'), C.accent), line('Shops and wholesalers', g('shops')), line('Professional and support services', g('professional'), C.ok)], { zero: true, span: true, tipFmt: P1 }),
  ];
  let c;
  const rc = rangeControl(params, setParam, (x0) => c.draw(x0));
  c = chartGrid(specs, rc.x0);
  root.append(...section('How each has grown', 'After inflation. In the first two charts, the start of 2019 is 100.', controls(rc.node), c.node));
}

export async function render(root, params, { setParam, sub, isCurrent }) {
  let D;
  try { D = await load('jp.json'); } catch (e) { root.append(viewHead('Economy'), failed('Japanese data', e)); return; }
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
