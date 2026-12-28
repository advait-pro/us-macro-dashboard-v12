import { toNow } from '../livecurve.js';
import { load, S, yoy, yoyQ, change, fmt, last } from '../data.js';
import { industrySection } from './gdpind.js';
import { viewHead, section, failed, panels, readingCell } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { sepSection } from './sep.js';

export const SUBS = [
  ['growth', 'Growth'], ['industries', 'GDP by industry'], ['labour', 'Labour'], ['inflation', 'Inflation'], ['fed', 'Fed projections'], ['housing', 'Housing'],
  ['autos', 'Autos'], ['consumer', 'Consumer'], ['business', 'Business'],
];

const pct = (d = 1) => (v) => `${v.toFixed(d)}%`;
const K = (v) => `${fmt.num(v)}K`;
// three months against the three before, annualized
const ann3 = (p) => p.slice(5).map(([t], i) => { const a = p[i + 3][1] + p[i + 4][1] + p[i + 5][1], b = p[i][1] + p[i + 1][1] + p[i + 2][1]; return [t, ((a / b) ** 4 - 1) * 100]; });

// tile: [series id, label, format, note, custom value fn, show as year over year]
function pages(m) {
  const g = S(m, 'GDPC1');
  const gdp4q = g.slice(4).map(([t, x], i) => [t, (x / g[i][1] - 1) * 100]);
  return {
    growth: {
      pick: [2, 4],
      intro: 'How fast the economy is growing. Official GDP is quarterly and arrives about a month after each quarter ends. GDPNow is the Atlanta Fed\'s running estimate of the quarter under way, rebuilt after each data release; the activity index reads the economy monthly.',
      tiles: [['A191RL1Q225SBEA', 'Real GDP, latest quarter', pct(1), '% annualized'], ['GDPNOW', 'GDPNow: this quarter, as estimated so far', pct(1), 'Atlanta Fed nowcast, % annualized'], ['CFNAI', 'Chicago Fed activity index', (v) => v.toFixed(2), 'zero is trend growth']],
      groups: [
        ['Output', 'Real GDP growth is quarter on quarter at an annual rate.', [
          { title: 'Real GDP growth', src: 'BEA, Federal Reserve Bank of Atlanta', freq: 'q', span: true, yFmt: pct(1), legend: true, series: [
            { name: 'Real GDP, % annualized', color: C.s1, type: 'bar', points: S(m, 'A191RL1Q225SBEA') },
            { name: 'GDPNow estimate', color: C.accent, points: S(m, 'GDPNOW'), dots: true }] },
          { title: 'Real GDP, four-quarter growth', src: 'BEA', freq: 'q', yFmt: pct(1), zero: true, series: [{ name: 'Real GDP', color: C.s1, points: gdp4q }] },
          { title: 'Nominal GDP, year over year', src: 'BEA', freq: 'q', yFmt: pct(1), series: [{ name: 'Nominal GDP', color: C.s1, points: yoyQ(S(m, 'GDP')) }] },
          { title: 'Chicago Fed National Activity Index', src: 'Federal Reserve Bank of Chicago', freq: 'm', yFmt: (v) => v.toFixed(1), zero: true, series: [{ name: 'CFNAI', color: C.s1, type: 'bar', points: S(m, 'CFNAI') }] },
          { title: 'Industrial production, year over year', src: 'Federal Reserve', freq: 'm', yFmt: pct(1), zero: true, series: [{ name: 'Industrial production', color: C.s1, points: yoy(S(m, 'INDPRO')) }] },
        ]],
      ],
    },
    labour: {
      pick: [0, 7],
      intro: 'Jobs, pay and slack. Payroll changes are in thousands of jobs; claims are weekly.',
      tiles: [['UNRATE', 'Unemployment rate', pct(1), 'BLS'],
        ['PAYEMS', 'Payrolls, last month', null, 'jobs added', (p) => { const n = p.length; const d = p[n - 1][1] - p[n - 2][1]; return `${d >= 0 ? '+' : ''}${fmt.num(d)}K`; }],
        ['ICSA', 'Initial jobless claims', (v) => `${(v / 1000).toFixed(0)}K`, 'weekly']],
      groups: [
        ['Jobs', 'U-6 adds people working part time who want more hours and those who have stopped looking.', [
          { title: 'Unemployment rate', src: 'BLS', freq: 'm', span: true, yFmt: pct(1), legend: true, series: [{ name: 'Unemployment (U-3)', color: C.s1, points: S(m, 'UNRATE') }, { name: 'Underemployment (U-6)', color: C.s3, points: S(m, 'U6RATE') }] },
          { title: 'Nonfarm payrolls, monthly change', src: 'BLS', freq: 'm', yFmt: K, series: [{ name: 'Jobs added', color: C.s1, type: 'bar', points: change(S(m, 'PAYEMS')) }] },
          { title: 'Employment and participation', src: 'BLS', freq: 'm', yFmt: pct(1), legend: true, series: [{ name: 'Employed share, ages 25-54', color: C.s1, points: S(m, 'LNS12300060') }, { name: 'Participation, all 16+', color: C.s3, points: S(m, 'CIVPART') }] },
        ]],
        ['Pay and productivity', 'Pay can grow faster than prices without pushing up inflation only if output per hour grows too. Unit labor costs are pay per unit of output: wage growth minus productivity growth.', [
          { title: 'Wage growth, year over year', src: 'BLS, Federal Reserve Bank of Atlanta', freq: 'm', span: true, yFmt: pct(1), legend: true, series: [
            { name: 'Average hourly earnings (monthly)', color: C.s1, points: yoy(S(m, 'CES0500000003')) },
            { name: 'Employment cost index, wages and salaries (quarterly)', color: C.accent, points: yoyQ(S(m, 'ECIWAG')) },
            { name: 'Atlanta Fed wage tracker, same workers (3-month average)', color: C.s3, points: S(m, 'FRBATLWGT3MMAUMHWGO') }] },
          { title: 'Labor productivity growth, nonfarm business', src: 'BLS', freq: 'q', yFmt: pct(1), zero: true, legend: true, series: [
            { name: 'Productivity, quarter % annualized', color: C.s1, type: 'bar', points: S(m, 'PRS85006092') },
            { name: 'Productivity, year over year', color: C.accent, points: yoyQ(S(m, 'OPHNFB')) }] },
          { title: 'Pay, productivity and unit labor costs, year over year', src: 'BLS', freq: 'q', yFmt: pct(1), zero: true, legend: true, series: [
            { name: 'Pay (ECI wages and salaries)', color: C.s1, points: yoyQ(S(m, 'ECIWAG')) },
            { name: 'Output per hour', color: C.ok, points: yoyQ(S(m, 'OPHNFB')) },
            { name: 'Unit labor costs', color: C.accent, points: yoyQ(S(m, 'ULCNFB')) }] },
        ]],
        ['Turnover and claims', 'Openings and quits fall before layoffs rise; continuing claims show how long people stay out of work.', [
          { title: 'Job openings (JOLTS)', src: 'BLS', freq: 'm', yFmt: (v) => `${(v / 1000).toFixed(1)}M`, series: [{ name: 'Openings', color: C.s1, points: S(m, 'JTSJOL') }] },
          { title: 'Quits rate', src: 'BLS', freq: 'm', yFmt: pct(1), series: [{ name: 'Quits, % of employment', color: C.s1, points: S(m, 'JTSQUR') }] },
          { title: 'Initial jobless claims', src: 'Department of Labor', freq: 'd', yFmt: (v) => `${(v / 1000).toFixed(0)}K`, series: [{ name: 'Initial claims', color: C.s1, points: S(m, 'ICSA') }] },
          { title: 'Continuing jobless claims', src: 'Department of Labor', freq: 'd', yFmt: (v) => `${(v / 1e6).toFixed(2)}M`, series: [{ name: 'Continuing claims', color: C.s1, points: S(m, 'CCSA') }] },
        ]],
      ],
    },
    inflation: {
      pick: [0, 5],
      intro: 'Twelve-month price changes and what people and markets expect. The Fed targets 2% on the PCE index; its own projections are under Fed projections.',
      tiles: [['CPIAUCSL', 'CPI, year over year', pct(1), 'BLS', null, true], ['PCEPILFE', 'Core PCE, year over year', pct(1), 'the Fed\'s gauge', null, true], ['T5YIFR', '5y5y market inflation expectation', pct(2), 'daily']],
      groups: [
        ['Prices', '', [
          { title: 'Consumer prices, year over year', src: 'BLS, BEA', span: true, tall: true, freq: 'm', yFmt: pct(1), series: [
            { name: 'CPI', color: C.s1, points: yoy(S(m, 'CPIAUCSL')) },
            { name: 'Core CPI', color: C.s1, dash: true, points: yoy(S(m, 'CPILFESL')) },
            { name: 'PCE', color: C.s3, points: yoy(S(m, 'PCEPI')) },
            { name: 'Core PCE', color: C.accent, points: yoy(S(m, 'PCEPILFE')) }] },
          { title: 'Sticky-price core CPI, year over year', src: 'Federal Reserve Bank of Atlanta', freq: 'm', yFmt: pct(1), series: [{ name: 'Sticky core CPI', color: C.s1, points: S(m, 'CORESTICKM159SFRBATL') }] },
          { title: 'Retail gasoline', src: 'EIA', freq: 'd', yFmt: (v) => `$${v.toFixed(2)}`, series: [{ name: 'Regular, $/gal', color: C.s1, points: S(m, 'GASREGW') }] },
        ]],
        ['Expectations', 'Households\' expectations for the year ahead, and what bond prices imply for inflation in five to ten years.', [
          { title: 'Michigan one-year inflation expectation', src: 'University of Michigan', freq: 'm', yFmt: pct(1), series: [{ name: 'Expected inflation', color: C.s1, points: S(m, 'MICH') }] },
          { title: 'Market inflation expectations', src: 'Federal Reserve Bank of St. Louis', freq: 'd', yFmt: pct(2), legend: true, series: [{ name: '5y5y forward', color: C.s1, points: S(m, 'T5YIFR') }, { name: '10-year breakeven', color: C.s3, points: S(m, 'T10YIE') }] },
        ]],
      ],
    },
    housing: {
      pick: [7, 0],
      intro: 'Building, selling and pricing homes. Sales and starts are seasonally adjusted annual rates.',
      tiles: [['MORTGAGE30US', '30-year mortgage rate', pct(2), 'Freddie Mac, weekly'], ['HOUST', 'Housing starts', (v) => `${fmt.num(v)}K`, 'annual rate'], ['MSACSR', 'New homes for sale', (v) => `${v.toFixed(1)} months`, 'of supply']],
      groups: [
        ['Activity', '', [
          { title: 'Housing starts and permits', src: 'Census', freq: 'm', yFmt: K, legend: true, series: [{ name: 'Starts', color: C.s1, points: S(m, 'HOUST') }, { name: 'Permits', color: C.s3, points: S(m, 'PERMIT') }] },
          { title: 'New home sales', src: 'Census', freq: 'm', yFmt: (v) => `${v.toFixed(0)}K`, series: [{ name: 'New homes', color: C.s1, points: S(m, 'HSN1F') }] },
          { title: 'Existing home sales', src: 'NAR (FRED keeps one year; the archive grows from here)', freq: 'm', yFmt: (v) => `${(v / 1e6).toFixed(2)}M`, series: [{ name: 'Existing homes', color: C.s1, points: S(m, 'EXHOSLUSM495S') }] },
          { title: 'Months supply of new homes', src: 'Census', freq: 'm', yFmt: (v) => v.toFixed(1), series: [{ name: 'Months of supply', color: C.s1, points: S(m, 'MSACSR') }] },
        ]],
        ['Prices and financing', '', [
          { title: 'Home prices, year over year', src: 'S&P Cotality Case-Shiller', freq: 'm', yFmt: pct(1), zero: true, series: [{ name: 'Case-Shiller national', color: C.s1, points: yoy(S(m, 'CSUSHPINSA')) }] },
          { title: 'Median new home price', src: 'Census', freq: 'q', yFmt: (v) => `$${(v / 1000).toFixed(0)}K`, series: [{ name: 'Median price', color: C.s1, points: S(m, 'MSPNHSUS') }] },
          { title: 'Mortgage rate and the 10-year Treasury', src: 'Freddie Mac, Treasury; the last point of the 10-year is a live quote until the day\'s close is published', freq: 'd', span: true, yFmt: pct(1), legend: true, series: [{ name: '30-year mortgage', color: C.s1, points: S(m, 'MORTGAGE30US') }, { name: '10-year Treasury', color: C.s3, points: S(m, 'DGS10') }] },
        ]],
      ],
    },
    autos: {
      pick: [3, 4],
      intro: 'Vehicle sales, production, prices and financing costs.',
      tiles: [['TOTALSA', 'Light vehicle sales', (v) => `${v.toFixed(1)}M`, 'annual rate'], ['CUSR0000SETA02', 'Used car prices', pct(1), 'year over year', null, true], ['TERMCBAUTO48NS', 'New car loan rate', pct(2), '48 months, banks']],
      groups: [
        ['Sales and output', '', [
          { title: 'Light vehicle sales', src: 'BEA', freq: 'm', yFmt: (v) => `${v.toFixed(1)}M`, series: [{ name: 'Vehicles, millions, annual rate', color: C.s1, points: S(m, 'TOTALSA') }] },
          { title: 'Motor vehicle and parts production', src: 'Federal Reserve', freq: 'm', yFmt: (v) => v.toFixed(0), series: [{ name: 'Index, 2017 = 100', color: C.s1, points: S(m, 'IPG3361T3S') }] },
        ]],
        ['Prices and credit', '', [
          { title: 'Car prices, year over year', src: 'BLS', freq: 'm', yFmt: pct(1), zero: true, legend: true, series: [{ name: 'New vehicles', color: C.s1, points: yoy(S(m, 'CUSR0000SETA01')) }, { name: 'Used cars and trucks', color: C.accent, points: yoy(S(m, 'CUSR0000SETA02')) }] },
          { title: 'New car loan rate', src: 'Federal Reserve', freq: 'm', yFmt: pct(1), series: [{ name: '48-month loan, commercial banks', color: C.s1, points: S(m, 'TERMCBAUTO48NS') }] },
        ]],
      ],
    },
    consumer: {
      pick: [4, 6],
      intro: 'Spending, income, saving and credit. Real figures are in 2017 dollars.',
      tiles: [['PCEC96', 'Real consumer spending', pct(1), 'year over year', null, true], ['PSAVERT', 'Personal saving rate', pct(1), 'BEA'], ['UMCSENT', 'Consumer sentiment', (v) => v.toFixed(1), 'University of Michigan']],
      groups: [
        ['Spending and income', '', [
          { title: 'Real spending and income, year over year', src: 'BEA', freq: 'm', yFmt: pct(1), zero: true, legend: true, series: [{ name: 'Real consumer spending', color: C.s1, points: yoy(S(m, 'PCEC96')) }, { name: 'Real disposable income', color: C.s3, points: yoy(S(m, 'DSPIC96')) }] },
          { title: 'Retail sales, year over year', src: 'Census', freq: 'm', yFmt: pct(1), zero: true, series: [{ name: 'Retail sales', color: C.s1, points: yoy(S(m, 'RSAFS')) }] },
          { title: 'Personal saving rate', src: 'BEA', freq: 'm', yFmt: pct(1), series: [{ name: 'Saving rate', color: C.s1, points: S(m, 'PSAVERT') }] },
          { title: 'Consumer sentiment', src: 'University of Michigan', freq: 'm', yFmt: (v) => v.toFixed(0), series: [{ name: 'Sentiment', color: C.s1, points: S(m, 'UMCSENT') }] },
        ]],
        ['Credit', '', [
          { title: 'Consumer credit, year over year', src: 'Federal Reserve', freq: 'm', yFmt: pct(1), series: [{ name: 'Consumer credit outstanding', color: C.s1, points: yoy(S(m, 'TOTALSL')) }] },
          { title: 'Credit card delinquency rate', src: 'Federal Reserve', freq: 'q', yFmt: pct(2), series: [{ name: 'Delinquent, % of balances', color: C.s1, points: S(m, 'DRCCLACBS') }] },
        ]],
      ],
    },
    business: {
      pick: [0, 2],
      intro: 'Factories and business investment. ISM surveys are proprietary, so regional Fed surveys stand in for them: above zero means more firms report growth than decline.',
      tiles: [['TCU', 'Capacity utilization', pct(1), 'Federal Reserve'], ['GACDFSA066MSFRBPHI', 'Philadelphia Fed survey', (v) => v.toFixed(1), 'diffusion index'], ['GACDISA066MSFRBNY', 'Empire State survey', (v) => v.toFixed(1), 'diffusion index']],
      groups: [
        ['Surveys', '', [
          { title: 'Regional Fed manufacturing surveys', src: 'Federal Reserve Banks of Philadelphia and New York', freq: 'm', span: true, yFmt: (v) => v.toFixed(0), zero: true, legend: true, series: [{ name: 'Philadelphia', color: C.s1, points: S(m, 'GACDFSA066MSFRBPHI') }, { name: 'Empire State (New York)', color: C.accent, points: S(m, 'GACDISA066MSFRBNY') }] },
        ]],
        ['Business investment', 'Real nonresidential fixed investment is business spending on equipment, buildings and intellectual property (software, research) in GDP, after inflation. Core capital goods orders lead the equipment part by a few months.', [
          { title: 'Real nonresidential fixed investment growth', src: 'BEA', freq: 'q', span: true, yFmt: pct(1), zero: true, legend: true, series: [
            { name: 'Business investment, quarter % annualized', color: C.s1, type: 'bar', points: S(m, 'A008RL1Q225SBEA') },
            { name: 'Business investment, year over year', color: C.accent, points: yoyQ(S(m, 'PNFIC1')) }] },
          { title: 'Investment growth by type, quarter % annualized', src: 'BEA', freq: 'q', yFmt: pct(0), zero: true, legend: true, series: [
            { name: 'Equipment investment', color: C.s1, points: S(m, 'Y033RL1Q225SBEA') },
            { name: 'Intellectual property investment', color: C.accent, points: S(m, 'Y001RL1Q225SBEA') },
            { name: 'Structures investment', color: C.s3, points: S(m, 'A009RL1Q225SBEA') }] },
          { title: 'Real nonresidential fixed investment, level', src: 'BEA', freq: 'q', yFmt: (v) => `$${(v / 1000).toFixed(1)}T`, series: [{ name: '2017 dollars, annual rate', color: C.s1, points: S(m, 'PNFIC1') }] },
        ]],
        ['Production and orders', '', [
          { title: 'Industrial production, year over year', src: 'Federal Reserve', freq: 'm', yFmt: pct(1), zero: true, series: [{ name: 'Industrial production', color: C.s1, points: yoy(S(m, 'INDPRO')) }] },
          { title: 'Capacity utilization', src: 'Federal Reserve', freq: 'm', yFmt: pct(1), series: [{ name: 'Total industry', color: C.s1, points: S(m, 'TCU') }] },
          { title: 'Core capital goods orders and shipments', src: 'Census', freq: 'm', yFmt: (v) => `$${(v / 1000).toFixed(0)}B`, legend: true, series: [{ name: 'Core orders (nondefense excluding aircraft)', color: C.s1, points: S(m, 'NEWORDER') }, { name: 'Core shipments (feed into GDP equipment spending)', color: C.accent, points: S(m, 'ANXAVS') }] },
          { title: 'Core capital goods orders, growth', src: 'Census', freq: 'm', yFmt: pct(1), zero: true, legend: true, series: [{ name: 'Core orders, year over year', color: C.s1, points: yoy(S(m, 'NEWORDER')) }, { name: 'Core orders, 3 months vs prior 3, annualized', color: C.accent, points: ann3(S(m, 'NEWORDER')) }] },
          { title: 'Durable goods orders', src: 'Census', freq: 'm', span: true, yFmt: (v) => `$${(v / 1000).toFixed(0)}B`, series: [{ name: 'All durable goods', color: C.s1, points: S(m, 'DGORDER') }] },
        ]],
      ],
    },
  };
}

export async function render(root, params, { setParam, sub }) {
  let m;
  try { m = toNow(await load('macro.json'), sub === 'housing' ? await load('live.json', { fresh: true }).catch(() => null) : null); } catch (e) { root.append(viewHead('Economy'), failed('Economic data', e)); return; }
  if (sub === 'fed') {
    root.append(viewHead('Economy', 'Four times a year, each Federal Reserve policymaker writes down where they expect growth, unemployment, inflation and the policy rate to be at the end of each year. Each dot is one person; the median is the headline.'));
    await sepSection(root, params, setParam);
    return;
  }
  if (sub === 'industries') {
    root.append(viewHead('Economy', 'What the US economy produces, industry by industry: the value each one adds, how fast it is growing after inflation, and how the mix has shifted since 1997.'));
    await industrySection(root, params, setParam);
    return;
  }
  const page = pages(m)[sub];
  root.append(viewHead('Economy', page.intro));

  root.append(panels(3, ...page.tiles.map(([id, lab, f, when, custom, asYoy]) => {
    let pts = S(m, id);
    if (asYoy) pts = yoy(pts);
    const p = last(pts);
    if (!p) return readingCell({ label: lab, value: 'n/a' });
    const prev = pts[pts.length - 2];
    const gap = prev ? p[0] - prev[0] : 0;
    const period = gap > 80 * 864e5 ? fmt.quarter(p[0]) : gap > 25 * 864e5 ? fmt.month(p[0]) : fmt.date(p[0]);
    return readingCell({ label: lab, value: custom ? custom(pts) : f(p[1]), when: `${when}, ${period}`,
      deltaText: !custom && prev ? `previous ${f(prev[1])}` : null });
  })));

  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  for (const [title, subtitle, specs] of page.groups) {
    const g = chartGrid(specs, rc.x0);
    grids.push(g);
    root.append(...section(title, subtitle, g.node));
  }
  const cp = combinePanel(page.groups.flatMap((g) => g[2]), rc.x0, { pick: page.pick });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any of the series on this page on one chart, to see which moves first and how they line up.', cp.node)); }
}
