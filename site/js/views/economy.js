import { load, S, yoy, yoyQ, change, fmt } from '../data.js';
import { viewHead, section, failed } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';

const pct = (d = 1) => (v) => `${v.toFixed(d)}%`;

export async function render(root, params, { setParam }) {
  root.append(viewHead('Economy', 'Inflation, jobs, output, consumers and housing over the last ten years. Choose a shorter range to zoom in.'));
  let m;
  try { m = await load('macro.json'); } catch (e) { root.append(failed('Economic data', e)); return; }
  const grids = [];
  const rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));

  const groups = [
    ['Inflation', 'Twelve-month change in consumer prices. The Fed targets 2% on the PCE index.', [
      { title: 'Consumer prices, year over year', src: 'BLS, BEA', span: true, tall: true, freq: 'm', yFmt: pct(1), series: [
        { name: 'CPI', color: C.s1, points: yoy(S(m, 'CPIAUCSL')) },
        { name: 'Core CPI', color: C.s1, dash: true, points: yoy(S(m, 'CPILFESL')) },
        { name: 'PCE', color: C.s3, points: yoy(S(m, 'PCEPI')) },
        { name: 'Core PCE', color: C.accent, points: yoy(S(m, 'PCEPILFE')) }] },
      { title: 'Average hourly earnings, year over year', src: 'BLS', freq: 'm', yFmt: pct(1), series: [{ name: 'Earnings', color: C.s1, points: yoy(S(m, 'CES0500000003')) }] },
      { title: 'Retail gasoline', src: 'EIA', freq: 'd', yFmt: (v) => `$${v.toFixed(2)}`, series: [{ name: 'Regular, $/gal', color: C.s1, points: S(m, 'GASREGW') }] },
    ]],
    ['Labor market', 'Payroll changes are in thousands of jobs; claims are weekly.', [
      { title: 'Unemployment rate', src: 'BLS', freq: 'm', yFmt: pct(1), series: [{ name: 'Unemployment', color: C.s1, points: S(m, 'UNRATE') }] },
      { title: 'Nonfarm payrolls, monthly change', src: 'BLS', freq: 'm', yFmt: (v) => `${fmt.num(v)}K`, series: [{ name: 'Jobs added', color: C.s1, type: 'bar', points: change(S(m, 'PAYEMS')) }] },
      { title: 'Initial jobless claims', src: 'Department of Labor', freq: 'd', yFmt: (v) => `${(v / 1000).toFixed(0)}K`, series: [{ name: 'Claims', color: C.s1, points: S(m, 'ICSA') }] },
      { title: 'Job openings (JOLTS)', src: 'BLS', freq: 'm', yFmt: (v) => `${(v / 1000).toFixed(1)}M`, series: [{ name: 'Openings', color: C.s1, points: S(m, 'JTSJOL') }] },
    ]],
    ['Output', 'GDP growth is quarter on quarter at an annual rate.', [
      { title: 'Real GDP growth', src: 'BEA', freq: 'q', yFmt: pct(1), series: [{ name: 'Real GDP, % annualized', color: C.s1, type: 'bar', points: S(m, 'A191RL1Q225SBEA') }] },
      { title: 'Nominal GDP, year over year', src: 'BEA', freq: 'q', yFmt: pct(1), series: [{ name: 'Nominal GDP', color: C.s1, points: yoyQ(S(m, 'GDP')) }] },
      { title: 'Industrial production, year over year', src: 'Federal Reserve', freq: 'm', yFmt: pct(1), zero: true, series: [{ name: 'Industrial production', color: C.s1, points: yoy(S(m, 'INDPRO')) }] },
      { title: 'Retail sales, year over year', src: 'Census', freq: 'm', yFmt: pct(1), zero: true, series: [{ name: 'Retail sales', color: C.s1, points: yoy(S(m, 'RSAFS')) }] },
    ]],
    ['Consumers and housing', 'Home and vehicle sales are seasonally adjusted annual rates.', [
      { title: 'Consumer sentiment', src: 'University of Michigan', freq: 'm', yFmt: (v) => v.toFixed(0), series: [{ name: 'Sentiment', color: C.s1, points: S(m, 'UMCSENT') }] },
      { title: 'Personal saving rate', src: 'BEA', freq: 'm', yFmt: pct(1), series: [{ name: 'Saving rate', color: C.s1, points: S(m, 'PSAVERT') }] },
      { title: 'Existing home sales', src: 'NAR (FRED keeps one year; the archive grows from here)', freq: 'm', yFmt: (v) => `${(v / 1e6).toFixed(2)}M`, series: [{ name: 'Existing homes', color: C.s1, points: S(m, 'EXHOSLUSM495S') }] },
      { title: 'New home sales', src: 'Census', freq: 'm', yFmt: (v) => `${v.toFixed(0)}K`, series: [{ name: 'New homes', color: C.s1, points: S(m, 'HSN1F') }] },
      { title: 'Median new home price', src: 'Census', freq: 'q', yFmt: (v) => `$${(v / 1000).toFixed(0)}K`, series: [{ name: 'Median price', color: C.s1, points: S(m, 'MSPNHSUS') }] },
      { title: 'Light vehicle sales', src: 'BEA', freq: 'm', yFmt: (v) => `${v.toFixed(1)}M`, series: [{ name: 'Vehicles, millions', color: C.s1, points: S(m, 'TOTALSA') }] },
      { title: 'Credit card delinquency rate', src: 'Federal Reserve', freq: 'q', yFmt: pct(2), series: [{ name: 'Delinquent, % of balances', color: C.s1, points: S(m, 'DRCCLACBS') }] },
    ]],
  ];
  for (const [title, sub, specs] of groups) {
    const g = chartGrid(specs, rc.x0);
    grids.push(g);
    root.append(...section(title, sub, g.node));
  }
}
