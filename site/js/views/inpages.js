// India: every page except Economy (ineconomy.js). Data from scripts/india.py and scripts/india_site.py.
import { renderRupee } from './inrupee.js';
import { h, timeChart, categoryChart, legend } from '../charts.js';
import { load, S, T, yoy, yoyQ, rolling, combine, ratio, at, last, percentile, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, readingCell, note, seg, control, select, table } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid, combinePanel } from './grid.js';
import { explorer } from './explorer.js';
import { barChart } from '../bars.js';
import { renderScroll } from '../scrollstory.js';
import { page, pageCards, write, countryTicker } from './groups.js';
import { carryOn } from '../livecurve.js';
import { explorerFor, sg, yOf } from './regions.js';
import { pct, pts } from './ukeconomy.js';
import { MOSPI, RBI, inr, usb, rs, line, chart, fyPts, fyName, tileRow, mix, toShare } from './ineconomy.js';

// month ends (dated the 1st of their month) put on the last day of the month, then the weeks after them
export const withWeeks = (m, w) => { const end = m.map(([t, v]) => { const d = new Date(t); return [Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0), v]; }); return [...end, ...w.filter((x) => x[0] > end[end.length - 1][0])]; };
const DAY = 864e5, P1 = pct(1), P2 = pct(2), Y = 365 * DAY;
const india = () => load('in.json');
export const withMap = async () => { const [R, map] = await Promise.all([load('in_states.json'), load('in_map.json').catch(() => null)]); return { ...R, map }; };
const calPts = (o) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y.slice(0, 4), 6, 1), o[y]]).filter((p) => p[1] != null);
const datePts = (o) => pts(Object.entries(o || {}).sort());
const FYS = 'Years are financial years, April to March.';
// a policy rate changes on a day and holds until the next change
const step = (p) => p.flatMap(([t, v], i) => [[t, v], [i + 1 < p.length ? p[i + 1][0] - DAY : Date.now(), v]]);
const monthlyOf = (p) => { const out = []; if (!p.length) return out; const d = new Date(p[0][0]); for (let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); t <= Date.now(); t = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, 1)) { const e = Date.UTC(new Date(t).getUTCFullYear(), new Date(t).getUTCMonth() + 1, 0); out.push([t, p.filter((q) => q[0] <= e).pop()[1]]); } return out; };

// ---------------------------------------------------------------- the states: map, ranking and history for any measure
const GRID = { JK: [2, 0], LA: [3, 0], PB: [2, 1], HP: [3, 1], HR: [2, 2], CH: [3, 2], UK: [4, 2], AR: [9, 2], RJ: [2, 3], DL: [3, 3], UP: [4, 3], BR: [5, 3], SK: [6, 3], AS: [8, 3], NL: [9, 3],
  GJ: [1, 4], MP: [3, 4], JH: [5, 4], WB: [6, 4], ML: [7, 4], TR: [8, 4], MN: [9, 4], DN: [1, 5], MH: [2, 5], CT: [4, 5], OD: [5, 5], MZ: [9, 5], GA: [2, 6], TG: [3, 6], AP: [4, 6], KA: [3, 7], TN: [4, 7], PY: [5, 7], AN: [8, 7], LD: [1, 8], KL: [3, 8] };
const CODES = Object.keys(GRID);
const SHORT = { JK: 'J&K', LA: 'Ladakh', PB: 'Punjab', HP: 'Himachal', HR: 'Haryana', CH: 'Chandigarh', UK: 'Uttarakhand', AR: 'Arunachal', RJ: 'Rajasthan', DL: 'Delhi', UP: 'Uttar Pradesh', BR: 'Bihar', SK: 'Sikkim', AS: 'Assam', NL: 'Nagaland', GJ: 'Gujarat', MP: 'Madhya P.', JH: 'Jharkhand', WB: 'W. Bengal', ML: 'Meghalaya', TR: 'Tripura', MN: 'Manipur', DN: 'Dadra, Daman', MH: 'Maharashtra', CT: 'Chhattisgarh', OD: 'Odisha', MZ: 'Mizoram', GA: 'Goa', TG: 'Telangana', AP: 'Andhra P.', KA: 'Karnataka', TN: 'Tamil Nadu', PY: 'Puducherry', AN: 'Andaman', LD: 'Lakshadweep', KL: 'Kerala' };
const TILE = Object.fromEntries(CODES.map((c) => [c, { CT: 'CG', DN: 'DD' }[c] || c]));
const mk = (whole, first = 'MH') => explorerFor({ grid: GRID, short: SHORT, tile: TILE, all: 'IN', whole, first, unit: 'State or territory', units: 'state and territory', cls: 'in-map', least: 15,
  geo: { at: { LA: [206, 80], JK: [140, 74], LD: [100, 640], AN: [517, 610], WB: [421, 340], KL: [168, 612], HP: [193, 128], GJ: [80, 338], AP: [238, 512], MH: [165, 418], AS: [520, 262], KA: [160, 530], TN: [212, 600] },
    dots: ['LA', 'CH', 'DL', 'PY', 'DN', 'GA', 'LD', 'AN', 'SK'], tags: ['JK', 'HP', 'PB', 'UK', 'HR', 'RJ', 'UP', 'BR', 'AR', 'AS', 'GJ', 'MP', 'JH', 'WB', 'CT', 'OD', 'MH', 'TG', 'AP', 'KA', 'KL', 'TN'],
    roomy: ['RJ', 'UP', 'GJ', 'MP', 'MH', 'KA', 'TG', 'AP', 'TN', 'OD', 'JK', 'BR', 'CT'],
    note: ['Circles mark places too small to see at this size. Ladakh, separate from Jammu and Kashmir since 2019, is also a circle, because these outlines were drawn before the change. Outlines: ', h('a', { href: 'https://mapsvg.com/maps/india', target: '_blank', rel: 'noopener' }, 'MapSVG'), ' via ', h('a', { href: 'https://github.com/VictorCazanave/svg-maps', target: '_blank', rel: 'noopener' }, 'svg-maps'), ', CC BY 4.0. They are for reading the data, not for boundaries.'] } });
export const stateExplorer = mk('India'), stateTotals = mk('All states');
const stackPanel = (title, src, cats, sr, yFmt = pct(0), stacked = true) => { const p = panel(title, src, { cls: 'span-all', chartCls: 'tall' }); p.head.after(legend(sr.map((x) => ({ name: x.name, color: x.color, box: true })))); requestAnimationFrame(() => barChart(p.body, { cats, series: sr, stacked, yFmt, label: title })); return p.node; };

const SRS = 'Sample Registration System, via the Reserve Bank', NFHS = 'National Family Health Survey', HB = `${RBI}, Handbook of Statistics on Indian States`;
const DEMO_SUBS = [['population', 'Population'], ['age', 'Age and births'], ['income', 'Income and work'], ['education', 'Education and living standards'], ['industries', 'Jobs by industry'], ['rural', 'Rural jobs scheme']];
export const indemographics = { SUBS: DEMO_SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  const intro = { population: 'Who lives where in India, how fast each state is growing, and how many people live in cities.', age: 'How many children are born, how long people live and how the age mix is changing, in India and in each state.', income: 'What each state produces per person, what work pays, what households spend and how many people work.',
    education: 'Time in school, and basics at home such as electricity, sanitation and clean cooking fuel, in each state.', industries: 'What people do for work in each state, and where it differs from the country as a whole.',
    rural: 'India promises paid manual work to village homes that ask for it. How much work was given, who did it and what it paid, in India and in each state.' }[sub];
  let R, u, gov, sv;
  try { [R, u, gov, sv] = await Promise.all([withMap(), india(), sub === 'education' ? load('in_gov.json').catch(() => null) : null, sub === 'education' ? load('in_survey.json').catch(() => null) : null]); } catch (e) { root.append(viewHead('Demographics', intro), failed('India demographics', e)); return; }
  const rw = sub === 'rural' ? await load('in_work.json').catch(() => null) : null;
  if (!isCurrent()) return;
  root.append(viewHead('Demographics', intro));
  if (sub === 'rural') { if (rw) ruralJobs(root, R, rw, params, setParam); else root.append(note('The figures for this page could not be loaded. Please try again later.')); return; }
  const t = R.t, W = R.work, N = R.nation, s = (id, k = 1) => S(u, id, k), cal = (k) => (c) => calPts(t[k]?.[c]), fin = (k) => (c) => fyPts(t[k]?.[c]), wk = (k) => (c) => datePts(W[k]?.[c]);
  if (sub === 'population') {
    const po = (c) => fyPts(t.pop?.[c]), allPop = (() => { const o = {}; for (const c of CODES) for (const [x, v] of po(c)) o[x] = (o[x] || 0) + v; return o; })();
    const src = `${RBI}, state income per person, calculated`;
    stateExplorer(root, R, {
      pop: { label: 'Population, millions', short: 'Population', f: (v) => (v >= 100 ? `${v.toFixed(0)}M` : v >= 10 ? `${v.toFixed(1)}M` : `${v.toFixed(2)}M`), src, noUK: true, change: 'pct', least: 30, per: fyName, about: 'India has not held a census since 2011. This is the population the statistics offices use when they work out income per person: each state\'s net domestic product divided by the same figure per person.', hist: po },
      share: { label: 'Share of the people counted', short: 'Share', f: P1, cd: 2, src, noUK: true, per: fyName, about: 'Each state\'s population over the total for the states with a figure. Up to 2023-24, when every state has one.', hist: (c) => po(c).filter(([x]) => x <= Date.UTC(2023, 9, 1)).map(([x, v]) => [x, (v / allPop[x]) * 100]) },
      growth: { label: 'Population growth in the year', short: 'Growth', f: P2, cd: 2, src, least: 30, per: fyName, about: 'Change in that population on the year before. The figures are projections from the 2011 census, so they move smoothly and do not show recent moves between states.', noUK: true, hist: (c) => { const a = po(c); return a.slice(1).map(([x, v], i) => [x, (v / a[i][1] - 1) * 100]); } },
      natural: { label: 'Births minus deaths, per 1,000 people', short: 'Births minus deaths', f: (v) => v.toFixed(1), src: SRS, about: 'Births minus deaths in the year for every 1,000 residents: how fast the population would grow if nobody moved.', hist: (c) => combine(cal('birth')(c), [cal('death')(c)], (a, b) => a - b) },
      sex: { label: 'Women per 1,000 men, census', short: 'Women per 1,000 men', f: (v) => v.toFixed(0), cd: 0, src: `Census of India, via the ${MOSPI}`, about: 'Counted at each census. States that many men leave to work elsewhere, or arrive in for work, stand out as well as those where fewer girls survive.', hist: cal('sexratio') },
    }, params, setParam);
    const NP = N.population, ys = Object.keys(NP.Total).sort(), tl = tileRow([[calPts(NP.Total).filter(([x]) => +yOf(x) <= new Date().getUTCFullYear()), 'People in India, official projection', (v) => `${fmt.num(v)}M`, 'from the 2011 census'], [s('URBAN'), 'Living in cities and towns', P1, 'World Bank'], [s('NETMIG', 1e-3), 'Net migration, a year', (v) => `${fmt.num(v)}K`, 'United Nations estimate']]);
    const g = chartGrid([chart('Population growth, a year', 'United Nations, via the World Bank', 'y', P2, [line('Growth', s('POP').slice(1).map(([x, v], i) => [x, (v / s('POP')[i][1] - 1) * 100]))], { zero: true }), chart('Net migration, a year', 'United Nations, via the World Bank', 'y', (v) => `${fmt.num(v)}K`, [line('Arrivals minus departures', s('NETMIG', 1e-3), C.s1, { type: 'bar' })])], undefined);
    root.append(...section('The country as a whole', 'Counted at each census to 2011; official projections from then on.', tl, h('div', { style: 'height:var(--space-md)' }), panels(1, stackPanel('People in villages and in cities, millions', `Census of India and official projections, via the ${MOSPI}`, ys, [{ name: 'Villages', color: C.s3, values: NP.Rural }, { name: 'Cities and towns', color: C.accent, values: NP.Urban }], (v) => fmt.num(v))), h('div', { style: 'height:var(--space-md)' }), g.node),
      note('The next census is due to count people in February 2027. Until it reports, every population figure for a state is an estimate. The US and UK pages also show moves between places and people per square kilometre; India publishes no yearly figures for moves between states.'));
  } else if (sub === 'age') {
    const lp = (x) => `${+yOf(x) - 2}–${String(+yOf(x) + 2).slice(2)}`;
    stateExplorer(root, R, {
      fert: { label: 'Children per woman', short: 'Children', f: (v) => v.toFixed(1), src: SRS, about: 'The number of children a woman would have over her life at that year\'s birth rates. About 2.1 keeps a population steady without migration.', hist: cal('fertility') },
      births: { label: 'Births per 1,000 people', short: 'Births', f: (v) => v.toFixed(1), src: SRS, about: 'Live births in the year for every 1,000 residents.', hist: cal('birth') },
      infant: { bad: true, label: 'Deaths before age one, per 1,000 births', short: 'Infant deaths', f: (v) => v.toFixed(0), cd: 0, src: SRS, about: 'Babies who died before their first birthday, for every 1,000 born alive that year.', hist: cal('infant') },
      maternal: { bad: true, label: 'Mothers\' deaths per 100,000 births', short: 'Mothers\' deaths', f: (v) => v.toFixed(0), cd: 0, src: `Sample Registration System, via the ${MOSPI}`, per: (x) => `${yOf(x)}–${String(+yOf(x) + 2).slice(2)}`, about: 'Women who died in pregnancy or soon after birth from causes linked to it, for every 100,000 live births, averaged over three years.', hist: cal('maternal') },
      life: { label: 'Life expectancy at birth', short: 'Life expectancy', f: (v) => v.toFixed(1), src: SRS, per: lp, about: 'Years a baby born today would live at current death rates, averaged over five years. The Reserve Bank\'s table covers the larger states.', hist: cal('life') },
      lifef: { label: 'Life expectancy at birth, women', short: 'Life, women', f: (v) => v.toFixed(1), src: SRS, per: lp, about: 'Years a girl born today would live at current death rates, averaged over five years.', hist: cal('lifef') },
      lifem: { label: 'Life expectancy at birth, men', short: 'Life, men', f: (v) => v.toFixed(1), src: SRS, per: lp, about: 'Years a boy born today would live at current death rates, averaged over five years.', hist: cal('lifem') },
      under15: { label: 'Under 15, % of people', short: 'Under 15', f: P1, src: NFHS, per: fyName, about: 'Share of people in the surveyed households who are under 15. The survey is held every few years.', hist: fin('under15') },
    }, params, setParam);
    const ag = (g) => ['2011', '2026', '2036'].map((y, i) => ({ name: y === '2011' ? '2011 census' : `${y}, projected`, color: [C.ref, C.accent, C.s1][i], values: N.ages[y][g] })), cats = Object.keys(N.ages['2011'].Male);
    const g = chartGrid([
      chart('Children per woman, India', 'United Nations, via the World Bank', 'y', (v) => v.toFixed(1), [line('Children per woman', s('TFR'), C.accent), line('Level that keeps the population steady', s('TFR').map(([x]) => [x, 2.1]), C.ref, { dash: true })], { tipFmt: (v) => v.toFixed(2) }),
      chart('Young and old, % of people', 'United Nations, via the World Bank', 'y', pct(0), [line('Under 15', s('YOUNG')), line('65 and over', s('OLD'), C.accent)], { zero: true, tipFmt: P1 }),
      chart('Life expectancy at birth, India', 'United Nations, via the World Bank', 'y', idx0, [line('Life expectancy', s('LIFE'))], { tipFmt: (v) => v.toFixed(1) }),
      chart('Births and deaths per 1,000 people, India', 'United Nations, via the World Bank', 'y', idx0, [line('Births', s('BIRTH'), C.accent), line('Deaths', s('DEATH'))], { zero: true, tipFmt: (v) => v.toFixed(1) }),
    ], undefined);
    root.append(...section('The country as a whole', 'India is still young, but families are smaller and the share of older people is rising.', g.node, h('div', { style: 'height:var(--space-md)' }),
      panels(1, stackPanel('Women: share by age, 2011 to 2036', `Census of India and official projections, via the ${MOSPI}`, cats, ag('Female'), P1, false), stackPanel('Men: share by age, 2011 to 2036', `Census of India and official projections, via the ${MOSPI}`, cats, ag('Male'), P1, false))),
    note('The projections were made in 2019 from the 2011 census. Life expectancy for 2020 and 2021 falls because of COVID-19. India publishes no median age for each state.'));
  } else if (sub === 'income') {
    const mo = (v) => rs(v), lk = (v) => `₹${(v / 1000).toFixed(0)}K`, ps = (x) => (x < Date.UTC(2022, 0, 1) ? `${yOf(x)}-${String(+yOf(x) + 1).slice(2)}` : yOf(x));
    const all = (k) => (c) => wk(k)(c).map(([x, v]) => [Date.UTC(new Date(x).getUTCFullYear(), 6, 1), v]);
    stateExplorer(root, R, {
      head: { label: 'Income per person, a year', short: 'Income', f: lk, src: `${RBI}, state accounts`, change: 'pct', least: 30, per: fyName, noUK: true, about: 'Net state domestic product divided by residents, before inflation: what the state produces per person, after wear and tear on buildings and machines. It is not what a household takes home.', hist: fin('percapita') },
      headreal: { label: 'Income per person at 2011-12 prices', short: 'Income, real', f: lk, src: HB, change: 'pct', least: 30, per: fyName, noUK: true, about: 'The same after inflation, in 2011-12 prices.', hist: fin('percapitareal') },
      wage: { label: 'Average pay in a regular job, a month', short: 'Regular pay', f: mo, src: `${MOSPI}, Periodic Labour Force Survey`, change: 'pct', per: ps, about: 'Average monthly pay of people with a regular wage or salary, before inflation. Years ran July to June until 2021-22.', hist: all('wage') },
      daily: { label: 'Average pay for casual work, a day', short: 'Daily pay', f: mo, src: `${MOSPI}, Periodic Labour Force Survey`, change: 'pct', per: ps, about: 'Average daily pay for casual work other than public works, before inflation.', hist: all('daily') },
      rural: { label: 'Household spending per person in villages, a month', short: 'Village spending', f: mo, src: `${MOSPI}, Household Consumption Expenditure Survey`, change: 'pct', per: fyName, about: 'What the average person in a village spends in a month, leaving out things received free from welfare programmes. The survey ran in 2022-23 and 2023-24.', hist: fin('spendrural') },
      urban: { label: 'Household spending per person in cities, a month', short: 'City spending', f: mo, src: `${MOSPI}, Household Consumption Expenditure Survey`, change: 'pct', per: fyName, about: 'What the average person in a city or town spends in a month, leaving out things received free from welfare programmes.', hist: fin('spendurban') },
      poverty: { bad: true, label: 'People living in multidimensional poverty', short: 'Poverty', f: P1, src: 'NITI Aayog, via the Reserve Bank', per: fyName, about: 'Share of people going without in several of twelve areas at once, such as nutrition, schooling, sanitation, electricity and housing. Measured from the family health surveys.', hist: fin('poverty') },
      part: { label: 'Working or looking for work, age 15 and over', short: 'Participation', f: P1, src: `${MOSPI}, Periodic Labour Force Survey`, per: ps, about: 'Share of people aged 15 and over who usually work or look for work.', hist: all('part') },
      fpart: { label: 'Women working or looking for work', short: 'Women working', f: P1, src: `${MOSPI}, Periodic Labour Force Survey`, per: ps, about: 'Share of women aged 15 and over who usually work or look for work, including unpaid work on a family farm or in a family business.', hist: all('fpart') },
      unemp: { bad: true, label: 'Unemployment rate, yearly survey', short: 'Unemployment', f: P1, src: `${MOSPI}, Periodic Labour Force Survey`, per: ps, about: 'Share of the workforce without work for most of the year. It runs lower than the monthly rate on the Labour page, which asks about the past week.', hist: all('unemp') },
    }, params, setParam);
  } else if (sub === 'education') {
    stateExplorer(root, R, {
      sec: { label: 'Enrolment in classes 9 to 12, % of the age group', short: 'Secondary school', f: P1, src: `Ministry of Education, via the Reserve Bank`, per: fyName, about: 'Pupils in classes 9 to 12 over the number of people of that age. It can pass 100% where older or younger pupils are enrolled, or children come from another state.', hist: fin('secondary') },
      ...(sv ? { read: { label: 'People who can read and write, age 7 and over', short: 'Literacy', f: P1, src: 'Census of India, via the Economic Survey 2025-26', per: (t) => String(new Date(t).getUTCFullYear()), noUK: true, about: 'Share of people aged seven and over who can read and write, at each census since 1981. The 2021 census was postponed. The 1981 census was not held in Assam, nor the 1991 one in Jammu and Kashmir, and Himachal Pradesh has no figure for 1981. Andhra Pradesh includes what is now Telangana.', hist: (c) => (sv.literacy[c === 'IN' ? 'All India' : R.names[c]] || []).map((v, i) => [Date.UTC(1951 + i * 10, 2, 1), v]).slice(3).filter((p) => p[1] != null) } } : {}),
      girls: { label: 'Women and girls who ever went to school', short: 'Ever at school', f: P1, src: NFHS, per: fyName, about: 'Share of women and girls aged six and over who ever attended school.', hist: fin('girlschool') },
      power: { label: 'People in homes with electricity', short: 'Electricity', f: P1, src: NFHS, per: fyName, about: 'Share of people whose home has electricity.', hist: fin('power24') },
      toilet: { label: 'People in homes with their own improved toilet', short: 'Sanitation', f: P1, src: NFHS, per: fyName, about: 'Share of people whose home has a hygienic toilet not shared with other households.', hist: fin('toilet') },
      ...(gov?.states?.taps ? { tap: { label: 'Village homes with a tap', short: 'Tap water', f: P1, src: 'Ministry of Jal Shakti, via data.gov.in, calculated', per: fyName, noUK: true, about: 'Share of rural homes with a tap connection at the end of the financial year, out of the number of rural homes counted in 2025. The newest reading is from February 6, 2025. It does not show how often water comes. The rise follows a national programme that started in August 2019. Delhi and Chandigarh are not in the table.', hist: (c) => fyPts(gov.states.taps[c]) } } : {}),
      fuel: { label: 'Homes cooking with clean fuel', short: 'Clean cooking', f: P1, src: NFHS, per: fyName, about: 'Share of households that cook with gas, electricity or biogas instead of wood, dung or coal.', hist: fin('cleanfuel') },
      use: { label: 'Electricity available per person, units a year', short: 'Power per person', f: (v) => fmt.num(v), src: HB, change: 'pct', per: fyName, about: 'Kilowatt-hours available for each resident in the year.', hist: fin('power') },
      branches: { label: 'Bank branches', short: 'Bank branches', f: (v) => fmt.num(v), src: HB, change: 'pct', noUK: true, about: 'Offices of commercial banks at the end of March.', hist: cal('branches') },
    }, params, setParam);
    const g = chartGrid([
      chart('Can read and write, age 7 and over', `Census, and 2017 household survey, via the ${MOSPI}`, 'y', pct(0), [line('Men and boys', calPts(N.literacy.Male), C.s1, { dots: true }), line('Women and girls', calPts(N.literacy.Female), C.accent, { dots: true })], { tipFmt: P1, zero: true }),
      chart('Living in cities and towns, % of people', 'United Nations, via the World Bank', 'y', pct(0), [line('Cities and towns', s('URBAN'))], { tipFmt: P1 }),
    ], undefined);
    root.append(...section('The country as a whole', '', g.node), note('The family health survey ran in 2015-16 and 2019-21, so those measures have two points. The share of adults with a degree, shown for the US and UK, is not published for each state in an open table.'));
  } else jobsView(root, R, params, setParam);
} };
const idx0 = (v) => v.toFixed(0);

// the rural jobs scheme: in_work.json, from the ministry's district file
function ruralJobs(root, R, w, params, setParam) {
  const N = w.nation, src = 'Ministry of Rural Development, via data.gov.in, calculated', own = 'Ministry of Rural Development, in part via the Economic Survey', st = (k, k2 = k) => (c) => fyPts(c === 'IN' ? N[k2] : w.states[k]?.[c]);
  const mil = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}B` : v >= 10 ? `${v.toFixed(0)}M` : `${v.toFixed(1)}M`), n0 = (v) => v.toFixed(0), y = (k) => fyPts(N[k]);
  root.append(tileRow([[y('days'), 'Days of paid work', mil, 'all states'], [y('homes'), 'Homes that got work', mil, 'at least a day'], [y('perhome'), 'Days of work per home', n0, 'homes that got work'], [y('women'), 'Share of the work done by women', P1, 'of days worked'], [y('pay'), 'Wages per day of work', (v) => `₹${v.toFixed(0)}`, 'average'], [y('hundred'), 'Homes that got 100 days or more', P1, 'of homes that got work']]));
  const bar = (name, k, color = C.s1) => line(name, y(k), color, { type: 'bar' }), o = { zero: true, full: true };
  const mon = pts(Object.entries(w.months || {}).sort());
  const g = chartGrid([
    chart('Days of paid work in the year', own, 'y', mil, [bar('Days worked', 'days', C.accent)], o),
    chart('Homes that got work', own, 'y', mil, [bar('Homes', 'homes')], o),
    chart('Days of work per home', own, 'y', n0, [line('Days', y('perhome'), C.accent, { dots: true })], { ...o, tipFmt: (v) => v.toFixed(1) }),
    chart('Homes that got 100 days or more, % of homes that got work', src, 'y', pct(0), [line('Homes', y('hundred'), C.s1, { dots: true })], { ...o, tipFmt: P1 }),
    chart('Who did the work, % of days worked', src, 'y', pct(0), [line('Women', y('women'), C.accent, { dots: true }), line('Scheduled Castes', y('sc'), C.s1, { dots: true }), line('Scheduled Tribes', y('st'), C.ok, { dots: true })], { ...o, tipFmt: P1 }),
    chart('Wages per day of work', src, 'y', (v) => `₹${v.toFixed(0)}`, [line('As paid', y('pay'), C.accent, { dots: true }), line(`At ${fyName(last(y('payreal'))[0])} prices`, y('payreal'), C.s1, { dots: true })], { full: true }),
    chart('Wages paid in the year', src, 'y', (v) => inr(v, 2), [bar('Wages', 'wages')], o),
    ...(mon.length > 11 ? [chart('Days of work in each month', src, 'm', mil, [line('Days worked', mon, C.accent, { type: 'bar' })], o)] : []),
  ], undefined);
  root.append(...section('The country as a whole', 'Work under the scheme peaked in 2020-21, when COVID-19 sent many people back to their villages. All years are financial years, April to March.', g.node));
  const box = h('div');
  root.append(...section('State by state', 'Pick a measure, a year and a state.', box));
  const drop = { per: fyName, src };
  stateExplorer(box, R, {
    perhome: { ...drop, label: 'Days of work per home that got work', short: 'Days per home', f: n0, cd: 0, about: 'Days worked over the homes that got at least a day. The law allowed each home 100 days a year; some states pay for more.', hist: st('perhome') },
    days: { ...drop, label: 'Days of paid work, millions', short: 'Days of work', f: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}B` : v >= 10 ? `${v.toFixed(0)}M` : v >= 0.1 ? `${v.toFixed(1)}M` : v ? 'under 0.1M' : '0'), change: 'pct', noUK: true, about: 'One person working one day is one day of work.', hist: st('days') },
    head: { ...drop, label: 'Days of work for every 100 residents', short: 'Days per 100 people', f: n0, cd: 0, noUK: true, about: 'Days worked over everyone who lives in the state, in cities too, so that large and small states can be compared.', hist: st('head') },
    women: { ...drop, label: 'Share of the work done by women', short: 'Women', f: P1, about: 'Days worked by women over all days worked. The law asks for at least a third.', hist: st('women') },
    scst: { ...drop, label: 'Share of the work done by Scheduled Castes and Tribes', short: 'Castes and Tribes', f: P1, about: 'Days worked by people from Scheduled Castes and Scheduled Tribes over all days worked. It follows who lives in the state\'s villages as well as who takes part.', hist: st('scst') },
    pay: { ...drop, label: 'Wages per day of work', short: 'Wages per day', f: (v) => `₹${v.toFixed(0)}`, change: 'pct', about: 'Wages paid in the year over days worked in the year. Wages can be paid late, so a single year can be off; states with under 10 million days are left out.', hist: st('pay') },
    hundred: { ...drop, label: 'Homes that got 100 days or more', short: '100 days', f: P1, about: 'Homes with 100 days of work or more, over homes that got any.', hist: st('hundred') },
  }, params, setParam);
  const gaps = Object.entries(w.incomplete || {}), tg = gaps.filter(([, c]) => c === 'TG').map(([k]) => k), other = gaps.filter(([, c]) => c !== 'TG');
  root.append(note(`This is the scheme set up under the Mahatma Gandhi National Rural Employment Guarantee Act of 2005. A new law, which promises 125 days instead of 100, replaced it on 1 July 2026, so 2025-26 is its last full year. National days, days per home and the share of women up to 2023-24 are the ministry's totals as printed in the Economic Survey; everything else adds up the ministry's district figures as they stood at the end of each March. Work reported late is missing from those, so the newest years can end up a few percent higher.${tg.length ? ` The district file has no figures for Telangana in ${tg.join(' and ')}, so national wages and shares for those years leave it out, and homes are the ministry's days over its days per home.` : ''}${other.map(([k, c]) => ` ${R.names[c]} is left out of ${k} until its figures, which do not add up in the source, have been checked.`).join('')}${(w.halved || []).length ? ' In March 2026 the source\'s last reading for Madhya Pradesh is exactly twice what it should be in every district; it is halved here.' : ''} West Bengal shows almost no work from 2022-23 because the central government stopped paying for the scheme there in March 2022. Wages at constant prices use consumer prices averaged over each financial year.`));
}

const SECT = { A: 'Farming, forestry and fishing', B: 'Mining', C: 'Manufacturing', D: 'Electricity and gas', E: 'Water and waste', F: 'Construction', G: 'Shops and vehicle repair', H: 'Transport and storage', I: 'Hotels and restaurants', J: 'Information and communication', K: 'Finance and insurance', L: 'Real estate', M: 'Professional and scientific', N: 'Business support', O: 'Government and defence', P: 'Education', Q: 'Health and social care', R: 'Arts and recreation', S: 'Other services', T: 'Household staff' };
function jobsView(root, R, params, setParam) {
  const M = R.mix, ys = Object.keys(M.IN).sort(), keys = Object.keys(SECT).filter((k) => ys.some((y) => M.IN[y][k] != null)), keep = {}, sh = (c, k, y) => M[c]?.[y]?.[k] ?? (M[c]?.[y] ? 0 : null);
  const topOf = (c, y) => keys.slice().sort((a, b) => sh(c, b, y) - sh(c, a, y))[0];
  let ind = keys.includes(params.get('ind')) ? params.get('ind') : 'A';
  const box = h('div'), src = `${MOSPI}, Periodic Labour Force Survey`;
  root.append(controls(control('Industry', select(keys.map((k) => [k, SECT[k]]), ind, (v) => { ind = v; setParam('ind', v); draw(); }, 'Industry'))), box);
  const draw = () => {
    box.replaceChildren();
    stateExplorer(box, R, { share: { label: `${SECT[ind]}: share of workers`, short: 'Share of workers', f: P1, src, about: 'Share of all workers aged 15 and over, including the self-employed and unpaid family workers, by their main job.', hist: (c) => ys.map((y) => [Date.UTC(+y, 6, 1), sh(c, ind, y)]).filter((p) => p[1] != null) } }, params, setParam, { keep, extra: (c, x) => {
      const p = panel(`${R.names[c]}: how the mix of jobs changed, ${x.b} to ${x.y}`, src, { cls: 'span-all' });
      p.body.classList.remove('chart');
      const rows = keys.map((k) => ({ n: SECT[k], s: sh(c, k, x.y), s0: sh(c, k, x.b), d: sh(c, k, x.y) - sh('IN', k, x.y) })).sort((a, b) => b.s - a.s), ud = (f) => (r) => (f(r) >= 0 ? 'up' : 'down');
      p.body.append(table([{ label: 'Industry', get: (r) => r.n }, { label: `Share, ${x.b}`, num: true, get: (r) => P1(r.s0) }, { label: `Share, ${x.y}`, num: true, get: (r) => P1(r.s) }, { label: 'Change', num: true, tone: ud((r) => r.s - r.s0), get: (r) => sg(r.s - r.s0, 1, ' pts') }, { label: `Against India, ${x.y}`, num: true, tone: ud((r) => r.d), get: (r) => sg(r.d, 1, ' pts') }], rows));
      const big = panel(`Largest employer in each state and territory, ${x.b} and ${x.y}`, src, { cls: 'span-all' }), cell = (y) => (k) => (M[k]?.[y] ? `${SECT[topOf(k, y)]} (${P1(sh(k, topOf(k, y), y))})` : 'n/a');
      big.body.classList.remove('chart');
      big.body.append(table([{ label: 'State or territory', get: (k) => R.names[k] }, { label: x.b, get: cell(x.b) }, { label: x.y, get: cell(x.y) }], ['IN', ...CODES.filter((k) => M[k]).sort((a, b) => R.names[a].localeCompare(R.names[b]))]));
      return panels(1, p.node, big.node);
    } });
  };
  draw();
  root.append(note('India moved to a survey by calendar year with a new industry breakdown in 2022, so the figures start there. Small states and territories have few people in the survey and their shares move around from year to year.'));
}

// ---------------------------------------------------------------- States
export const instates = { SUBS: [['finances', 'State finances'], ['gdp', 'Share of India\'s GDP']], async render(root, params, { setParam, sub, isCurrent }) {
  const intro = sub === 'gdp' ? 'How India\'s output is spread across its states, how each one\'s share has moved, and what each one makes.' : 'What each state government collects, spends, borrows and owes, against the size of its economy. States spend more than the central government does on schools, health, police and farming.';
  let R;
  try { R = await withMap(); } catch (e) { root.append(viewHead('States', intro), failed('State data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('States', intro));
  const gov = sub === 'finances' ? await load('in_gov.json').catch(() => null) : null;
  if (!isCurrent()) return;
  const t = R.t, G = t.gsdp, bn = (c, k, y) => (t[k]?.[c]?.[y] == null ? null : t[k][c][y] / 100); // ₹ crore to billions
  const g = (c, y) => (G[c]?.[y] == null ? null : G[c][y] / 1e4), next = (y) => String(+y.slice(0, 4) + 1); // GSDP: ₹ lakh to billions
  if (sub === 'gdp') return stateGdp(root, R, g, params, setParam);
  const names = { ...R.names, IN: 'All states' }, has = CODES.filter((c) => t.deficit[c]), years = Object.keys(t.deficit.MH).sort();
  // the total for all states is over the states with both a figure and a GDP that year
  const share = (k, sgn = 1, val = (c, y) => bn(c, k, y)) => (c) => fyPts(Object.fromEntries(years.map((y) => { const cs = c === 'IN' ? has.filter((x) => val(x, y) != null && g(x, y)) : [c]; const a = cs.map((x) => [val(x, y), g(x, y)]); if (a.some(([p, q]) => p == null || !q) || !a.length) return [y, null]; return [y, sgn * (a.reduce((m, p) => m + p[0], 0) / a.reduce((m, p) => m + p[1], 0)) * 100]; })));
  const debt = (c, y) => t.debt[c]?.[next(y)] ?? null, src = `${HB}, calculated`, popOf = (c, y) => t.pop?.[c]?.[y];
  stateTotals(root, { names, map: R.map }, {
    bal: { label: 'Budget balance, % of state GDP', short: 'Balance', f: (v) => sg(v, 1), cuts: [-5, -3.5, -2, 0], src, per: fyName, about: 'Everything the state government earns minus everything it spends, over the size of its economy. Negative means it borrowed. The latest year is the state\'s revised estimate or budget, not a final account.', hist: share('deficit', -1) },
    own: { label: 'State\'s own taxes, % of state GDP', short: 'Own taxes', f: P1, src, per: fyName, about: 'Taxes the state raises itself: its half of the goods and services tax, fuel, alcohol, property and vehicles. It leaves out the state\'s share of central taxes.', hist: share('owntax') },
    out: { label: 'Day-to-day spending, % of state GDP', short: 'Spending', f: P1, src, per: fyName, about: 'Pay, pensions, interest, subsidies and running costs, over the size of the state\'s economy.', hist: share('revexp') },
    social: { label: 'Social spending, % of state GDP', short: 'Social spending', f: P1, src, per: fyName, about: 'Spending on education, health, water, housing, welfare and rural development.', hist: share('social') },
    build: { label: 'Investment spending, % of state GDP', short: 'Investment', f: P1, src, per: fyName, about: 'Spending on roads, irrigation, buildings and other assets.', hist: share('capoutlay') },
    debt: { label: 'State government debt, % of state GDP', short: 'Debt', f: P1, src, per: fyName, about: 'What the state government owes at the end of March, over its economy in the year just ended. The figure for March 2015 is left out because the source table has its rows out of line.', hist: share('debt', 1, debt) },
    head: { label: 'State government debt per person', short: 'Debt per person', f: (v) => `₹${(v / 1000).toFixed(0)}K`, noUK: true, change: 'pct', src, per: fyName, about: 'What the state government owes divided by the population used in its income figures.', hist: (c) => fyPts(Object.fromEntries(years.filter((y) => popOf(c, y) && debt(c, y) != null).map((y) => [y, (debt(c, y) * 1000) / popOf(c, y)]))) },
    ...(gov?.states?.gst ? { gst: { label: 'Goods and services tax collected, % of state GDP', short: 'GST collected', f: P1, src: 'Ministry of Finance, via data.gov.in, calculated', per: fyName, about: 'All goods and services tax paid in the state before refunds, over the size of its economy. It is shared between the state and the central government. Tax on imports is not included.', hist: share('gst', 1, (c, y) => gov.states.gst[c]?.[y] ?? null) } } : {}),
    interest: { label: 'Interest, % of the state\'s own revenue', short: 'Interest', f: P1, src, per: fyName, about: 'Interest payments over the taxes and fees the state raises itself.', hist: (c) => fyPts(Object.fromEntries(years.map((y) => { const i = bn(c, 'interest', y), o = bn(c, 'owntax', y), n = bn(c, 'nontax', y); return [y, i == null || o == null ? null : (i / (o + (n || 0))) * 100]; }))) },
  }, params, setParam, { extra: (c, x) => {
    if (!t.deficit[c]) return note(`${R.names[c]} has no budget of its own in these tables: the central government runs its finances.`);
    const sr = [line('Own taxes', fyPts(t.owntax[c]).map(([p, v]) => [p, v / 100])), line('Day-to-day spending', fyPts(t.revexp[c]).map(([p, v]) => [p, v / 100]), C.accent), line('Investment spending', fyPts(t.capoutlay[c]).map(([p, v]) => [p, v / 100]), C.s3)];
    const hp = panel(`${R.names[c]}: taxes and spending`, HB, { cls: 'span-all' });
    hp.head.after(legend(sr));
    requestAnimationFrame(() => timeChart(hp.body, { series: sr, yFmt: (v) => inr(v), freq: 'y', zero: true, label: 'Taxes and spending' }));
    return section(`${R.names[c]} in detail`, `Before inflation. ${FYS}`, panels(1, hp.node, thisYear(R, c)));
  } });
  const rows = Object.entries(R.cag).filter(([, v]) => v.rows.revenue && v.rows.spending).map(([c, v]) => ({ c, m: v.month, r: (v.rows.revenue[1] / v.rows.revenue[0]) * 100, s: (v.rows.spending[1] / v.rows.spending[0]) * 100, k: v.rows.capex ? (v.rows.capex[1] / v.rows.capex[0]) * 100 : null, n: (+v.month.slice(5) - 3 + 12) % 12 || 12, url: v.url })).sort((a, b) => b.r - a.r);
  const p = panel('This year so far: share of the year\'s budget collected and spent', 'Comptroller and Auditor General of India, monthly accounts', { cls: 'span-all' });
  p.body.classList.remove('chart');
  p.body.append(table([{ label: 'State', get: (r) => R.names[r.c] }, { label: 'Accounts to', get: (r) => h('a', { href: r.url, target: '_blank', rel: 'noopener' }, fmt.month(T(`${r.m}-01`))) }, { label: 'Share of the year gone', num: true, get: (r) => pct(0)((r.n / 12) * 100) }, { label: 'Revenue', num: true, get: (r) => pct(0)(r.r) }, { label: 'All spending', num: true, get: (r) => pct(0)(r.s) }, { label: 'Investment', num: true, get: (r) => (r.k == null ? 'n/a' : pct(0)(r.k)) }], rows));
  root.append(...section('This financial year', 'The auditor publishes each state\'s accounts month by month. These are the latest months that can be read, before audit.', panels(1, p.node)),
    note('Budgets tend to be optimistic about revenue, and investment spending usually bunches in the last months of the year. States not listed have no readable monthly account for this year yet. The all-states line on the charts adds up the states with a figure; it leaves out territories without their own budget.'));
} };

const CROW = [['revenue', 'Revenue'], ['tax', 'of which: taxes, with the share of central taxes'], ['gst', 'of which: goods and services tax'], ['share', 'of which: share of central taxes'], ['revexp', 'Day-to-day spending'], ['interest', 'of which: interest'], ['wages', 'of which: pay'], ['pension', 'of which: pensions'], ['subsidy', 'of which: subsidies'], ['capex', 'Investment spending'], ['spending', 'All spending']];
function thisYear(R, c) {
  const v = R.cag[c];
  if (!v) return note(`The Comptroller and Auditor General has no monthly account for ${R.names[c]} that this site can read.`);
  const p = panel(`${R.names[c]}: this year so far, April to ${fmt.month(T(`${v.month}-01`))}`, 'Comptroller and Auditor General of India', { cls: 'span-all' });
  p.body.classList.remove('chart');
  p.body.append(table([{ label: '', get: (r) => r.n }, { label: 'Budget for the year', num: true, get: (r) => inr(r.b) }, { label: 'So far', num: true, get: (r) => inr(r.a) }, { label: 'Share of budget', num: true, get: (r) => pct(0)((r.a / r.b) * 100) }], CROW.filter(([k]) => v.rows[k] && v.rows[k][1] > 0).map(([k, n]) => ({ n, b: v.rows[k][0] / 100, a: v.rows[k][1] / 100 }))));
  return p.node;
}

function stateGdp(root, R, g, params, setParam) {
  const t = R.t, cs = CODES.filter((c) => t.gsdp[c]), all = Object.keys(t.gsdp.MH).sort(), tot = (y) => cs.reduce((a, c) => a + (g(c, y) || 0), 0);
  // a year counts once states with 99% of the previous year's output have reported
  const full = all.filter((y, i) => !i || cs.filter((c) => g(c, y) == null).reduce((a, c) => a + (g(c, all[i - 1]) || 0), 0) < 0.01 * tot(all[i - 1])), lastY = full[full.length - 1], src = `${HB}, state accounts`;
  const of = (k, d = 'gsva') => (c) => fyPts(Object.fromEntries(all.map((y) => [y, t[k]?.[c]?.[y] == null || !t[d][c]?.[y] ? null : (t[k][c][y] / t[d][c][y]) * 100])));
  stateExplorer(root, R, {
    share: { label: 'Share of the output of all states', short: 'Share', f: P1, cd: 2, src: `${src}, calculated`, noUK: true, per: fyName, about: `Each state's gross domestic product over the total for all of them, before inflation. Shares stop at ${lastY}, the last year with a figure for every large state; Gujarat's is missing after that.`, hist: (c) => fyPts(Object.fromEntries(full.map((y) => [y, g(c, y) == null ? null : (g(c, y) / tot(y)) * 100]))) },
    size: { label: 'State GDP', short: 'Size', f: (v) => inr(v), src, noUK: true, change: 'pct', per: fyName, about: 'What each state produced in the year, before inflation. ₹1 trillion is ₹1 lakh crore.', hist: (c) => fyPts(Object.fromEntries(all.map((y) => [y, g(c, y)]))) },
    grow: { label: 'Real growth on a year', short: 'Real growth', f: P1, src, noUK: true, per: fyName, about: 'Change in output after inflation, at 2011-12 prices.', hist: (c) => { const p = fyPts(t.gsdpreal[c]); return p.slice(1).map(([x, v], i) => [x, (v / p[i][1] - 1) * 100]); } },
    agri: { label: 'Farming, share of the state\'s output', short: 'Farming', f: P1, src, noUK: true, per: fyName, about: 'Farming, forestry and fishing over the state\'s total value added.', hist: of('agri') },
    manu: { label: 'Manufacturing, share of the state\'s output', short: 'Manufacturing', f: P1, src, noUK: true, per: fyName, about: 'Factories over the state\'s total value added.', hist: of('manu') },
    serv: { label: 'Services, share of the state\'s output', short: 'Services', f: P1, src, noUK: true, per: fyName, about: 'Everything from shops and transport to finance, software and government, over the state\'s total value added.', hist: of('serv') },
    exports: { label: 'Goods exports, a year', short: 'Exports', f: (v) => usb(v, v < 10 ? 1 : 0), src: HB, noUK: true, change: 'pct', per: fyName, about: 'Goods exported from the state, in US dollars.', hist: (c) => fyPts(t.exports[c]).map(([x, v]) => [x, v / 1000]) },
    cpi: { label: 'Consumer price inflation, year average', short: 'Inflation', f: P1, src: HB, per: fyName, about: 'Average change in consumer prices over the financial year.', hist: (c) => fyPts(t.cpi[c]) },
  }, params, setParam);
  const y0 = full[0], r = cs.map((c) => ({ n: R.names[c], a: g(c, y0) == null ? null : (g(c, y0) / tot(y0)) * 100, b: (g(c, lastY) / tot(lastY)) * 100 })).filter((x) => x.a != null).map((x) => ({ ...x, d: x.b - x.a })).sort((a, b) => b.d - a.d);
  const tb = (title, rows) => { const p = panel(title, `${src}, calculated`); p.body.classList.remove('chart'); p.body.append(table([{ label: 'State', get: (x) => x.n }, { label: y0, num: true, get: (x) => P1(x.a) }, { label: lastY, num: true, get: (x) => P1(x.b) }, { label: 'Change', num: true, tone: (x) => (x.d >= 0 ? 'up' : 'down'), get: (x) => sg(x.d, 2, ' pts') }], rows)); return p.node; };
  root.append(...section('Biggest changes in share', `From ${y0} to ${lastY}.`, panels(2, tb('Gained the most', r.slice(0, 8)), tb('Lost the most', r.slice(-8).reverse()))), note(`State accounts are still on the 2011-12 base, while the national accounts moved to 2022-23 in 2026, so state figures do not add up to India's GDP on the Economy pages. ${FYS}`));
}

// ---------------------------------------------------------------- Public finances and debt
const MIXC = [C.s1, C.accent, C.s3, C.ok, C.s2, 'var(--color-cool-soft)', C.ref, 'var(--color-rule-2)'];
const CGA = 'Controller General of Accounts', BUD = `Union Budget, via the ${RBI}`;
export const infiscal = { SUBS: [['budget', 'Budget'], ['mix', 'Revenue and spending mix'], ['plan', 'Budgeted vs actual'], ['debt', 'Debt']], async render(root, params, { setParam, sub, isCurrent }) {
  const H = 'Public finances and debt';
  let u, p, sv;
  try { [u, p, sv] = await Promise.all([india(), load('in_public.json'), sub === 'budget' ? load('in_survey.json').catch(() => null) : null]); } catch (e) { root.append(viewHead(H), failed('India public finances', e)); return; }
  if (!isCurrent()) return;
  if (sub === 'mix') return inMix(root, p, params, setParam);
  if (sub === 'plan') return inPlan(root, p);
  root.append(viewHead(H, 'What India\'s central government collects, spends and borrows, and what it and the states owe. The financial year runs April to March. ₹1 trillion is ₹1 lakh crore.'));
  const s = (id, k = 1) => S(u, id, k), bn = (v) => inr(v), gdp12 = rolling(s('GDPC'), 4), over = (a) => ratio(a, gdp12);
  const df = s('FDEF'), end = last(df)[0], now = fyName(end), run = df.filter(([t]) => fyName(t) === now), was = df.filter(([t]) => fyName(t) === fyName(end - Y)).slice(0, run.length), sum = (a) => a.reduce((x, q) => x + q[1], 0);
  const lastFull = Object.keys(p.plan).sort().filter((y) => p.plan[y].deficit.at?.endsWith('-03')).pop(), debtPts = fyPts(p.pct.cdebt), yk = Object.keys(p.pct.cdebt).sort().pop();
  if (sub === 'budget') root.append(panels(3,
    readingCell({ label: `${now} borrowing so far (${run.length} months)`, value: bn(p.plan[now].deficit.run), big: true, delta: -(sum(run) - sum(was)), deltaText: `${bn(sum(was))} in the same months a year before`, when: `through ${fmt.month(end)}` }),
    readingCell({ label: 'Budgeted for the whole year', value: bn(p.plan[now].deficit.bud), big: true, when: `${pct(0)((p.plan[now].deficit.run / p.plan[now].deficit.bud) * 100)} used so far` }),
    readingCell({ label: 'Last full year\'s borrowing', value: bn(p.plan[lastFull].deficit.run), big: true, when: `${lastFull}, provisional accounts` })));
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const r12 = (id) => rolling(s(id), 12), hist = (k) => fyPts(p.hist[k]), pc = (k) => fyPts(p.pct[k]);
  const g = sub === 'budget' ? chartGrid([
    chart('Central government deficit, % of GDP', `${BUD} (latest year is the budget)`, 'y', P1, [line('Deficit', pc('deficit'), C.s1, { type: 'bar' })], { span: true }),
    chart('Receipts and spending, last 12 months', CGA, 'm', bn, [line('Spending', r12('FEXP')), line('Receipts without borrowing', r12('FREC'), C.s3)]),
    chart('Monthly borrowing', `${CGA} (negative is a surplus month)`, 'm', bn, [line('Borrowing', df, C.s1, { type: 'bar' })]),
    chart('Borrowing, last 12 months, % of GDP', `${CGA}, calculated`, 'm', P1, [line('12-month borrowing / GDP', over(r12('FDEF')))]),
    chart('Interest and investment, last 12 months', CGA, 'm', bn, [line('Interest paid', r12('FINT'), C.accent), line('Investment spending', r12('FCAP'))]),
    chart('Net tax revenue, last 12 months', `${CGA}, after the states' share`, 'm', bn, [line('Tax revenue', r12('FTAX'))]),
    chart('Deficit of the centre, the states and both, % of GDP', BUD, 'y', P1, [line('Both together', pc('cdeficit'), 'var(--color-ink-2)'), line('Central government', pc('deficit'), C.accent), line('States', pc('sdeficit'))], { zero: true }),
  ], rc.x0) : chartGrid([
    chart('Government debt, % of GDP', `${RBI}, end of March`, 'y', pct(0), [line('Centre and states together', pc('cdebt'), 'var(--color-ink-2)'), line('Central government', pc('debt'), C.accent), line('States', pc('sdebt'))], { tipFmt: P1, zero: true, span: true, tall: true }),
    chart('Central government debt', BUD, 'y', bn, [line('Owed', hist('liabilities'), C.accent)]),
    chart('Interest, % of revenue', `${BUD}, calculated`, 'y', pct(0), [line('Interest / revenue', ratio(hist('interest'), hist('revenue')), C.accent)], { tipFmt: P1 }),
    chart('Owed to lenders abroad, % of central government debt', `${BUD}, calculated`, 'y', P1, [line('Foreign loans to the government', ratio(hist('external'), hist('liabilities')))], { zero: true }),
    chart('Household financial debt, % of GDP', RBI, 'q', P1, [line('Households', s('HHL'))]),
    chart('Stock market value, % of GDP', `BSE, via the ${RBI}, calculated`, 'm', pct(0), [line('Market value / GDP', ratio(s('BSECAP'), gdp12))]),
  ], rc.x0);
  grids.push(g);
  root.append(...(sub === 'budget' ? section('Budget', 'The deficit is everything spent minus everything received other than loans. The 12-month sums remove the swings within a year.', g.node) : section('Debt', `About ${pct(0)(last(debtPts)[1])} of a year's output is owed by the central and state governments together (March ${+yk.slice(0, 4) + 1}). Loans between them are counted once.`, g.node)));
  if (sv?.general) {
    const q = (k) => fyPts(sv.general[k]), src = 'Budget papers, via the Economic Survey 2025-26';
    const g2 = chartGrid([
      chart('All governments: money in and money out, % of GDP', src, 'y', pct(0), [line('Spending', q('spend')), line('Revenue', q('rev'), C.s3), line('of which taxes', q('tax'), C.ref)], { tipFmt: P1, zero: true }),
      chart('The states alone: money in and money out, % of GDP', src, 'y', pct(0), [line('Spending', q('sspend')), line('Revenue', q('srev'), C.s3)], { tipFmt: P1, zero: true }),
      chart('All governments: investment spending, % of GDP', src, 'y', P1, [line('Centre and states', q('build'), C.accent), line('States alone', q('sbuild'))], { zero: true }),
      chart('Share of all government spending done by the states', `${src}, calculated`, 'y', pct(0), [line('States', ratio(q('sspend'), q('spend')), C.accent)], { zero: true, tipFmt: P1 }),
    ], rc.x0);
    grids.push(g2);
    root.append(...section('The centre and the states together', 'States run most schools, hospitals and police, so the central budget is only part of the picture. Money the centre passes to the states is counted once in the total.', g2.node), note('In these four charts 2025-26 is the budget and 2024-25 the revised estimate. The states\' share counts what they spend out of money received from the centre, so the two shares would add up to more than 100%.'));
  }
  root.append(note(sub === 'budget' ? `The monthly accounts are provisional and unaudited. Figures for 2025-26 and 2026-27 in the yearly charts are the revised estimate and the budget. ${FYS}` : `The market value shown is of companies listed in Mumbai; the Reserve Bank's table starts in 2021. Debt includes what the government owes to small savers and provident funds. The latest years are estimates from budget papers. ${FYS}`));
} };

function inMix(root, p, params, setParam) {
  root.append(viewHead('Public finances and debt', 'What the central government collects and spends, by category, over the last ten financial years.'));
  let mode = params.get('mode') === 'share' ? 'share' : 'inr';
  const Hh = p.hist, ys = Object.keys(Hh.spending).sort().slice(-10), tag = { [ys[ys.length - 1]]: 'budget', [ys[ys.length - 2]]: 'revised' }, v = (k, y) => Hh[k]?.[y] ?? 0;
  const IN = [['Income tax', (y) => v('income', y)], ['Corporation tax', (y) => v('corporate', y)], ['Goods and services tax', (y) => v('gst', y)], ['Fuel and other excise', (y) => v('excise', y)], ['Customs', (y) => v('customs', y)]];
  const OUT = [['Interest', (y) => v('interest', y)], ['Subsidies on food, fertiliser and fuel', (y) => v('subsidies', y)], ['Defence, running costs', (y) => v('defrev', y)], ['Defence, equipment', (y) => v('defcap', y)], ['Other investment', (y) => v('capex', y) - v('defcap', y)]];
  const recTot = (y) => IN.reduce((a, [, f]) => a + f(y), 0);
  const sides = [['Gross tax revenue, before the states\' share', IN, null], ['Where it goes', OUT, (y) => v('spending', y)]].map(([t, list, tot]) => {
    const names = [...list.map(([n]) => n), ...(tot ? ['Everything else'] : [])], D = Object.fromEntries(ys.map((y) => { const o = Object.fromEntries(list.map(([n, f]) => [n, f(y)])), z = tot ? tot(y) : recTot(y); if (tot) o['Everything else'] = z - Object.values(o).reduce((a, b) => a + b, 0); return [y, { o, z }]; }));
    const b = panel(t, BUD, { chartCls: 'tall' }); b.head.after(legend(names.map((n, i) => ({ name: n, color: MIXC[i], box: true })))); return { t, names, D, b };
  });
  const draw = () => sides.forEach(({ t, names, D, b }) => barChart(b.body, { cats: ys, stacked: true, series: names.map((n, i) => ({ name: n, color: MIXC[i], values: Object.fromEntries(ys.map((y) => [y, mode === 'share' ? (D[y].o[n] / D[y].z) * 100 : D[y].o[n]])) })), yFmt: mode === 'share' ? pct(0) : (x) => inr(x), label: t }));
  const [a, b] = [ys[0], ys[ys.length - 1]], rows = sides.flatMap(({ names, D }, k) => names.map((n) => ({ side: k ? 'Spending' : 'Taxes', n, a: D[a].o[n], b: D[b].o[n], sa: (D[a].o[n] / D[a].z) * 100, sb: (D[b].o[n] / D[b].z) * 100 })));
  root.append(controls(control('Show', seg([['inr', 'Rupees'], ['share', 'Share of total']], mode, (x) => { mode = x; setParam('mode', x === 'inr' ? null : x); draw(); }, 'Units'))), panels(2, ...sides.map((x) => x.b.node)),
    ...section('How the mix changed', `${b} is the ${tag[b]} and ${ys[ys.length - 2]} the ${tag[ys[ys.length - 2]]} estimate; earlier years are actual figures.`, table([{ label: '', get: (r) => r.side }, { label: 'Category', get: (r) => r.n }, { label: a, num: true, get: (r) => inr(r.a) }, { label: b, num: true, get: (r) => inr(r.b) }, { label: `Share ${a}`, num: true, get: (r) => P1(r.sa) }, { label: `Share ${b}`, num: true, get: (r) => P1(r.sb) }, { label: 'Share change', num: true, tone: (r) => (r.sb > r.sa ? 'up' : 'down'), get: (r) => sg(r.sb - r.sa, 1, ' pts') }], rows)),
    note('Taxes are the five main ones the table lists, before about two-fifths is passed to the states. The goods and services tax began in July 2017 and replaced service tax and much of excise, which is why 2017-18 looks different. Everything else in spending includes transfers to states, pensions, rural jobs, health, education and running costs.'));
  draw();
}

function inPlan(root, p) {
  root.append(viewHead('Public finances and debt', 'What each budget said before the financial year began, the estimate made during it, and what actually happened. Hover a bar for its value.'));
  const P = p.plan, ys = Object.keys(P).sort(), names = { receipts: 'Receipts without borrowing', spending: 'Spending', deficit: 'Deficit' }, act = (y, k) => (P[y][k].at?.endsWith('-03') ? P[y][k].run : null);
  const cols = [['Budgeted', C.s2, (y, k) => P[y][k].bud], ['Revised', C.s1, (y, k) => P[y][k].rev], ['Actual', C.accent, act]];
  const ps = Object.keys(names).map((k) => { const b = panel(names[k], '₹ trillion'); b.head.after(legend(cols.map(([n, c]) => ({ name: n, color: c, box: true })))); requestAnimationFrame(() => barChart(b.body, { cats: ys, series: cols.map(([n, color, f]) => ({ name: n, color, values: Object.fromEntries(ys.map((y) => [y, f(y, k) ?? null])) })), yFmt: (v) => inr(v), label: names[k] })); return b.node; });
  const cur = ys[ys.length - 1], full = ys.filter((y) => act(y, 'deficit') != null);
  root.append(panels(3, ...ps), ...section('Misses', 'Actual against the budget. A positive deficit miss means the government borrowed more than planned.', table([{ label: 'Year', get: (y) => y }, ...Object.keys(names).map((k) => ({ label: `${names[k]} miss`, num: true, get: (y) => { const a = act(y, k), b = P[y][k].bud; return `${a >= b ? '+' : ''}${inr(a - b)} (${sg((a / b - 1) * 100)})`; } }))], full.slice().reverse())),
    ...section(`${cur} so far`, `Accounts to ${fmt.month(T(`${P[cur].deficit.at}-01`))}.`, table([{ label: '', get: (k) => names[k] }, { label: 'Budget for the year', num: true, get: (k) => inr(P[cur][k].bud) }, { label: 'So far', num: true, get: (k) => inr(P[cur][k].run) }, { label: 'Share of budget', num: true, get: (k) => pct(0)((P[cur][k].run / P[cur][k].bud) * 100) }], Object.keys(names))),
    note(`Budgets are presented on February 1, two months before the year begins, with a revised estimate a year later. Actual figures are the provisional accounts the ${CGA} publishes at the end of May; audited figures come later and differ a little.`));
}

// ---------------------------------------------------------------- Balance of payments and trade
export const inexternal = { SUBS: [['bop', 'Balance of payments'], ['trade', 'Trade in goods']], async render(root, params, { setParam, sub, isCurrent }) {
  const H = 'Balance of payments and trade', intro = 'What India earns from and pays to the rest of the world, how the gap is financed, and goods trade by partner and product. In US dollars, as the Reserve Bank reports it.';
  let u, tr;
  let sv = null;
  try { [u, tr, sv] = await Promise.all([india(), sub === 'trade' ? load('in_trade.json') : null, sub === 'bop' ? load('in_survey.json').catch(() => null) : null]); } catch (e) { root.append(viewHead(H, intro), failed('India trade data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, intro));
  if (sub === 'trade') return inTrade(root, u, tr, params, setParam);
  let freq = params.get('f') === 'q' ? 'q' : 'a', unit = params.get('u') === 'gdp' ? 'gdp' : 'usd';
  const rc = rangeControl(params, setParam, (v) => { x0 = v; draw(); });
  let x0 = rc.x0;
  root.append(controls(rc.node, control('Frequency', seg([['a', 'Yearly'], ['q', 'Quarterly']], freq, (v) => { freq = v; setParam('f', v === 'a' ? null : v); draw(); }, 'Frequency')), control('Units', seg([['usd', '$ billions'], ['gdp', '% of GDP']], unit, (v) => { unit = v; setParam('u', v === 'usd' ? null : v); draw(); }, 'Units'))));
  const B = u.bop, usd = S(u, 'USDM'), qAvg = (t) => { const v = usd.filter(([x]) => x >= t && x < t + 92 * DAY).slice(0, 3); return v.length ? v.reduce((a, p) => a + p[1], 0) / v.length : null; };
  const gdp = S(u, 'GDPC').map(([t, v]) => [t, v / qAvg(t)]);
  const byFy = (p) => { const o = {}; for (const [t, v] of p) (o[fyName(t)] ||= []).push(v); return Object.fromEntries(Object.entries(o).filter(([, v]) => v.length === 4).map(([y, v]) => [y, v.reduce((a, b) => a + b, 0)])); };
  const gY = byFy(gdp), q = (k, sgn = 1) => pts(B[k]?.n, sgn), y1 = (k, sgn = 1) => { const o = byFy(q(k, sgn)); for (const [y, v] of Object.entries(B[k]?.y || {})) if (v != null) o[y] ??= v * sgn; return o; };
  const plus = (a, b) => Object.fromEntries(Object.keys(a).map((y) => [y, a[y] + (b[y] || 0)]));
  const yr = { ...Object.fromEntries(['CA', 'GOODS', 'SERV', 'INC', 'CAP', 'EO'].map((k) => [k, y1(k)])), TRANS: { ...plus(y1('REMIT'), y1('OFFICIAL')), ...byFy(q('TRANS')) }, ...Object.fromEntries(['FDI', 'PORT', 'LOAN', 'BANK', 'OTHER', 'RES'].map((k) => [k, y1(k, -1)])) };
  const split = new Set(Object.keys(yr.FDI));
  yr.NET = Object.fromEntries(Object.entries(y1('CAP', -1)).filter(([y]) => !split.has(y)));
  const isFA = new Set(['FDI', 'PORT', 'LOAN', 'BANK', 'OTHER', 'RES']);
  const get = (k) => (k === 'NET' && freq === 'q' ? [] : freq === 'q' ? (unit === 'usd' ? q(k, isFA.has(k) ? -1 : 1) : ratio(q(k, isFA.has(k) ? -1 : 1), gdp)) : fyPts(yr[k]).map(([t, v]) => [t, unit === 'usd' ? v : gY[fyName(t)] ? (v / gY[fyName(t)]) * 100 : null]).filter((z) => z[1] != null));
  const CA = [['GOODS', 'Goods', C.s1], ['SERV', 'Services', C.s2], ['INC', 'Investment income and pay', C.s3], ['TRANS', 'Money sent home and other transfers', C.s4]], FA = [['NET', 'Investment and loans, not split', 'var(--color-cool-soft)'], ['FDI', 'Direct investment', C.s1], ['PORT', 'Portfolio', C.s2], ['LOAN', 'Loans', C.s3], ['BANK', 'Banks and deposits', C.s4], ['OTHER', 'Other', C.ref], ['RES', 'Reserve assets', C.accent]];
  const pCA = panel('Current account and its mix', RBI, { cls: 'span-2', chartCls: 'tall' }), pFA = panel('Financial account by type', `${RBI} (positive means money left India on net)`, { cls: 'span-2', chartCls: 'tall' }), pR = panel('Foreign exchange reserves', `${RBI}, monthly`), pM = panel('Reserves, in months of goods imports', `${RBI}, calculated`);
  pCA.head.after(legend([...CA.map(([, n, c]) => ({ name: n, color: c, box: true })), { name: 'Current account balance', color: C.accent }]));
  pFA.head.after(legend(FA.map(([, n, c]) => ({ name: n, color: c, box: true }))));
  pR.head.after(legend([{ name: 'Foreign currencies', color: C.s1 }, { name: 'Gold', color: C.accent }]));
  const tbl = h('div');
  root.append(...section('Balance of payments', 'A shortfall in goods is mostly paid for by services and by money sent home; the rest is financed by investment and loans from abroad or by drawing on reserves.', panels(2, pCA.node, pFA.node, pR.node, pM.node), tbl));
  const res = S(u, 'FXRES'), cover = ratio(res, rolling(S(u, 'GM'), 12, 'mean'), 1);
  function draw() {
    const yF = unit === 'gdp' ? P1 : (v) => usb(v), o = { tipFmt: unit === 'gdp' ? P2 : (v) => usb(v, 1), freq: freq === 'q' ? 'q' : 'y', x0, x1: Date.now() };
    timeChart(pCA.body, { ...o, yFmt: yF, series: [...CA.map(([k, n, c]) => line(n, get(k), c, { type: 'bar', stack: true })), line('Current account', get('CA'), C.accent)], label: 'Current account mix' });
    timeChart(pFA.body, { ...o, yFmt: yF, series: FA.map(([k, n, c]) => line(n, get(k), c, { type: 'bar', stack: true })), label: 'Financial account mix' });
    timeChart(pR.body, { series: [line('Foreign currencies', S(u, 'FXCUR')), line('Gold', S(u, 'FXGOLD'), C.accent)], yFmt: (v) => usb(v), freq: 'm', x0, x1: Date.now(), zero: true, label: 'Reserves' });
    timeChart(pM.body, { series: [line('Months of imports', cover)], yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), freq: 'm', x0, x1: Date.now(), zero: true, label: 'Reserves in months of imports' });
    const b = (k, sgn = 1) => (y) => (yr[k][y] == null ? 'n/a' : fmt.num(yr[k][y] * sgn, 1)), tone = (k) => (y) => (yr[k][y] > 0 ? 'pos' : yr[k][y] < 0 ? 'neg' : ''), box = panel('Yearly totals, $ billions', RBI, { cls: 'span-all' }); box.body.classList.remove('chart');
    box.body.append(table([{ label: 'Financial year', get: (y) => y }, { label: 'Current account', num: true, tone: tone('CA'), get: b('CA') }, { label: 'Goods', num: true, get: b('GOODS') }, { label: 'Services', num: true, get: b('SERV') }, { label: 'Income', num: true, get: b('INC') }, { label: 'Transfers', num: true, get: b('TRANS') }, { label: 'Investment and loans', num: true, get: b('CAP') }, { label: 'Reserves', num: true, get: b('RES') }, { label: 'Errors', num: true, get: b('EO') }, { label: '% of GDP', num: true, get: (y) => (gY[y] ? P1((yr.CA[y] / gY[y]) * 100) : 'n/a') }], Object.keys(yr.CA).sort().slice(-10).reverse()));
    tbl.replaceChildren(h('div', { style: 'margin-top:var(--space-md)' }, panels(1, box.node)));
  }
  draw();
  if (sv) root.append(...section('Is the rupee cheap or dear?', 'The rupee against the currencies of 40 trading partners, weighted by trade. The second line also counts prices: when it rises, Indian goods get more expensive than those of its partners.', chartGrid([
    chart('The rupee against 40 currencies', `${RBI}, via the Economic Survey 2025-26, 2015-16 = 100`, 'y', (v) => v.toFixed(0), [line('Exchange rates only', fyPts(sv.y.NEER), C.ref), line('After differences in inflation', fyPts(sv.y.REER), C.accent)], { full: true, span: true, tipFmt: (v) => v.toFixed(1) }),
    chart('Foreign exchange reserves since 1950', `${RBI}, via the Economic Survey 2025-26, end of March`, 'y', (v) => usb(v), [line('Reserves, with gold', fyPts(sv.y.RESERVES))], { full: true, span: true, zero: true, tipFmt: (v) => usb(v, 1) }),
  ], x0).node), note('Averages for each financial year. The Reserve Bank has older figures on another base that cannot be joined to these.'));
  if (sv?.owed) {
    const O = sv.owed, src = 'Ministry of Finance, via the Economic Survey 2025-26', at0 = (o) => Object.entries(o || {}).sort().map(([y, v]) => [y.length > 4 ? Date.UTC(+y.slice(0, 4), 8, 30) : Date.UTC(+y, 2, 31), v]);
    const yrs = Object.keys(O.credit).filter((y) => y.length === 4).sort(), lab = (y) => `Mar ${y}`, up = (ks) => Object.fromEntries(yrs.map((y) => [y, ks.reduce((a, k) => a + O[k][y], 0)]));
    const parts = [['Company and bank borrowing', C.s1, up(['firms'])], ['Deposits of Indians abroad', C.accent, up(['nri'])], ['Short-term, mostly trade credit', C.s3, up(['short'])], ['World Bank and other lenders', C.ok, up(['multi'])], ['Other governments', C.ref, up(['bi'])], ['IMF, long trade credit, rupee debt', 'var(--color-cool-soft)', up(['imf', 'credit', 'rupee'])]];
    const M = sv.money, my = Object.keys(M.usd).filter((y) => y.length === 4).sort(), mp = [['US dollar', C.s1, M.usd], ['Indian rupee', C.accent, M.inr], ['Yen', C.s3, M.jpy], ['IMF units (SDR)', C.ok, M.sdr], ['Euro, pound and others', 'var(--color-cool-soft)', Object.fromEntries(my.map((y) => [y, M.eur[y] + M.gbp[y] + M.other[y]]))]];
    const gap = h('div', { style: 'height:var(--space-md)' }), res0 = Object.fromEntries(fyPts(sv.y.RESERVES).map(([t, v]) => [String(new Date(t).getUTCFullYear() + 1), v]));
    const cov = Object.fromEntries(yrs.filter((y) => res0[y]).map((y) => [y, (res0[y] / O.all[y]) * 100]));
    root.append(...section('What India owes abroad', `Everything companies, banks and the government owe to lenders outside India came to ${usb(O.all[yrs[yrs.length - 1]])} in March ${yrs[yrs.length - 1]}.`,
      chartGrid([
        chart('External debt, % of GDP', `${src}, calculated`, 'y', pct(0), [line('Debt / GDP', at0(O.gdp), C.accent)], { full: true, zero: true, tipFmt: P1 }),
        chart('Reserves, % of external debt', `${RBI} and ${src}, calculated`, 'y', pct(0), [line('Reserves / debt', at0(cov))], { full: true, zero: true, tipFmt: P1 }),
      ], x0).node, gap, mix('Who is owed, $ billions', src, yrs, parts, (v) => usb(v), lab), h('div', { style: 'height:var(--space-md)' }), mix('Which currency it is owed in, % of the total', src, my, toShare(my, mp), pct(0), lab)),
      note('At the end of March each year. Debt in rupees does not grow when the rupee falls; debt in dollars does. Short-term means due within a year of being taken out. The newest two years are still being revised. The rise in the IMF part in 2022 is a grant of IMF units to all members in August 2021, which counts as debt.'));
  }
  const w = last(S(u, 'FXWEEK'));
  root.append(note(`The latest weekly figure this site has for reserves is ${usb(w[1])} on ${fmt.date(w[0])}. In the table, investment and loans is net money coming in, reserves is the change in what the Reserve Bank holds, and % of GDP is the current account. The split by type starts in 2022, where the Reserve Bank's quarterly table begins; before that one bar shows investment and loans together. The change in reserves here leaves out gains and losses on gold and currencies. GDP in dollars is calculated at the average exchange rate of the period. The Reserve Bank's summary does not separate the small capital account. ${FYS}`));
} };

const PN = { USA: 'United States', UK: 'United Kingdom', 'U A E': 'United Arab Emirates', "People's Republic of China": 'China', 'Egypt Arab Republic': 'Egypt' };
const GN = [[/ ?& /g, ' and '], [/Mfg\./, 'products'], [/ mtrls\./, ' materials'], [/RMG of all Textiles/, 'Clothing'], [/Organic and Inorganic Chemicals/, 'Chemicals'], [/Drugs and Pharmaceuticals/, 'Medicines'], [/Medicinal and Pharmaceutical products/, 'Medicines'], [/Petroleum, Crude and products/, 'Crude oil and fuels'], [/Petroleum Products/, 'Refined fuels'], [/Gems and Jewellery/, 'Gems and jewellery'], [/Engineering Goods/, 'Engineering goods'], [/Electronic Goods/i, 'Electronics'], [/Pearls, precious and Semi-precious stones/, 'Pearls and precious stones'], [/Machinery, electrical and non-electrical/, 'Machinery'], [/Coal, Coke and Briquettes, etc\./, 'Coal and coke'], [/Cotton Yarn\/Fabs\.\/made-ups, Handloom Products etc\./, 'Cotton yarn and fabric'], [/Man-made Yarn\/Fabs\.\/made-ups etc\./, 'Synthetic yarn and fabric'], [/Fertilisers, Crude and manufactured/, 'Fertilisers'], [/Artificial resins, plastic materials, etc\./, 'Plastics'], [/Chemical material and products/, 'Other chemical products'], [/Metaliferrous ores and other minerals/, 'Metal ores and minerals'], [/Professional instrument, Optical goods, etc\./, 'Instruments and optical goods'], [/Mica, Coal and Other Ores, Minerals including processed minerals/, 'Coal and other minerals'], [/Dyeing\/tanning\/colouring materials/, 'Dyes and colours'], [/Handicrafts excl\. hand made carpet/, 'Handicrafts'], [/Meat, dairy and poultry products/, 'Meat, dairy and poultry'], [/Vegetable Oil/, 'Vegetable oil'], [/Other Commodities/, 'Other goods'], [/Iron and Steel/, 'Iron and steel'], [/Wood and Wood products/, 'Wood and wood products']];
const good = (n) => GN.reduce((a, [x, y]) => a.replace(x, y), n);
function inTrade(root, u, tr, params, setParam) {
  const P = tr.partners, W = tr.groups.Total, pys = [...new Set(Object.values(P).flatMap((o) => Object.keys(o)))].sort(), s = (id) => S(u, id);
  const tot = (y) => { const a = tr.goods.x['Total Exports'][y], b = tr.goods.m['Total Imports'][y]; return W[y] || [a, b]; };
  let per = pys.includes(params.get('y')) ? params.get('y') : pys[pys.length - 1], sel = P[params.get('tc')] ? params.get('tc') : null, side = params.get('sd') === 'x' ? 'x' : 'm', sp = null;
  const nm = (c) => PN[c] || c, bnv = (v) => (v == null ? null : v / 1000), prev = (y) => pys[pys.indexOf(y) - 1];
  const part = h('section', { class: 'panel' }), prod = h('section', { class: 'panel' }), hist = panel('', `Ministry of Commerce, via the ${RBI}`, { cls: 'span-all' }), ph = panel('', `Ministry of Commerce, via the ${RBI}`, { cls: 'span-all' });
  const bars = (mx) => (r) => h('div', { class: 'bar-cell' }, h('i', { style: `width:${Math.max(2, (r.x / mx) * 90)}px` }), h('i', { class: 'm', style: `width:${Math.max(2, (r.m / mx) * 90)}px` }));
  const ch = (a, b) => (b && a != null ? (a / b - 1) * 100 : null), chCol = (a, b) => ({ label: 'On a year', num: true, tone: (r) => (ch(r[a], r[b]) == null ? '' : r[a] >= r[b] ? 'up' : 'down'), get: (r) => (ch(r[a], r[b]) == null ? 'n/a' : sg(ch(r[a], r[b]), 0)) }), d1 = (v) => usb(v, v < 100 ? 1 : 0);
  const draw = () => {
    const [X, Mm] = tot(per).map(bnv), rows = Object.keys(P).filter((c) => P[c][per]).map((c) => ({ c, n: nm(c), x: bnv(P[c][per][0]), m: bnv(P[c][per][1]), x0: bnv(P[c][prev(per)]?.[0]), m0: bnv(P[c][prev(per)]?.[1]) })).sort((a, b) => b.x + b.m - a.x - a.m).slice(0, 20), mx = Math.max(...rows.map((r) => Math.max(r.x, r.m)));
    part.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `Top 20 partners, ${per}`), h('span', { class: 'src' }, `India total: exports ${usb(X)}, imports ${usb(Mm)}`)), legend([{ name: 'Exports', color: 'var(--color-cool)', box: true }, { name: 'Imports', color: 'var(--series-3)', box: true }]),
      table([{ label: 'Partner', get: (r) => r.n }, { label: 'Exports', num: true, get: (r) => d1(r.x) }, chCol('x', 'x0'), { label: 'Imports', num: true, get: (r) => d1(r.m) }, chCol('m', 'm0'), { label: 'Balance', num: true, tone: (r) => (r.x >= r.m ? 'pos' : 'neg'), get: (r) => d1(r.x - r.m) }, { label: 'Share of trade', num: true, get: (r) => P1(((r.x + r.m) / (X + Mm)) * 100) }, { label: '', get: bars(mx) }], rows, { selected: sel ? rows.findIndex((r) => r.c === sel) : -1, onRow: (r) => { sel = sel === r.c ? null : r.c; setParam('tc', sel); draw(); } }), note('Select a partner to see its history below.'));
    const A = sel ? P[sel] : Object.fromEntries(pys.map((y) => [y, tot(y)])), hp = (i) => fyPts(Object.fromEntries(Object.keys(A).filter((y) => A[y]).map((y) => [y, A[y][i] / 1000])));
    hist.head.querySelector('h3').textContent = `${sel ? nm(sel) : 'All partners'}: exports, imports and balance`;
    if (!hist.head.nextSibling?.classList?.contains('legend')) hist.head.after(legend([{ name: 'Exports', color: C.s1 }, { name: 'Imports', color: C.s3 }, { name: 'Balance', color: C.accent, box: true }]));
    const hx = hp(0), hm = hp(1);
    timeChart(hist.body, { series: [line('Balance', combine(hx, [hm], (a, b) => a - b), C.accent, { type: 'bar' }), line('Exports', hx), line('Imports', hm, C.s3)], yFmt: (v) => usb(v), tipFmt: (v) => usb(v, 1), freq: 'y', label: 'Trade history' });
    const D = tr.goods[side], tk = side === 'x' ? 'Total Exports' : 'Total Imports', al = Object.keys(D).filter((k) => k !== tk && D[k][per] != null).map((k) => ({ k, n: good(k), v: D[k][per] / 1000, v0: bnv(D[k][prev(per)]), o: bnv(D[k][pys[0]]) })).sort((a, b) => b.v - a.v).slice(0, 20);
    const all = D[tk][per] / 1000, oldAll = D[tk][pys[0]] / 1000;
    if (!D[sp]) sp = al[0].k;
    prod.replaceChildren(h('div', { class: 'panel-head' }, h('h3', {}, `Top 20 goods India ${side === 'x' ? 'sells' : 'buys'}, ${per}`), h('span', { class: 'src' }, `Ministry of Commerce, via the ${RBI}`)), h('div', { class: 'controls' }, control('Show', seg([['m', 'Imports'], ['x', 'Exports']], side, (v) => { side = v; sp = null; setParam('sd', v === 'm' ? null : v); draw(); }, 'Imports or exports'))),
      table([{ label: 'Product', get: (r) => r.n }, { label: 'Value', num: true, get: (r) => d1(r.v) }, chCol('v', 'v0'), { label: `Share, ${pys[0]}`, num: true, get: (r) => (r.o == null ? 'n/a' : P1((r.o / oldAll) * 100)) }, { label: `Share, ${per}`, num: true, get: (r) => P1((r.v / all) * 100) }], al, { selected: al.findIndex((r) => r.k === sp), onRow: (r) => { sp = r.k; draw(); } }), note('Select a product to see its history below.'));
    ph.head.querySelector('h3').textContent = `${good(sp)}: ${side === 'x' ? 'exports' : 'imports'}`;
    timeChart(ph.body, { series: [line(good(sp), fyPts(D[sp]).map(([t, v]) => [t, v / 1000]), C.s1, { type: 'bar' })], yFmt: (v) => usb(v), tipFmt: (v) => usb(v, 1), freq: 'y', zero: true, label: 'Product history' });
  };
  const rc = rangeControl(params, setParam, (x0) => g.draw(x0)), g = chartGrid([chart('Exports and imports of goods, a month', `Ministry of Commerce, via the ${RBI}`, 'm', (v) => usb(v), [line('Exports', s('GX')), line('Imports', s('GM'), C.s3)], { tipFmt: (v) => usb(v, 1), zero: true }), chart('Goods trade balance, last 12 months', `Ministry of Commerce, via the ${RBI}`, 'm', (v) => usb(v), [line('Balance', combine(rolling(s('GX'), 12), [rolling(s('GM'), 12)], (a, b) => a - b), C.accent)], { zero: true })], rc.x0);
  root.append(...section('Month by month', '', controls(rc.node), g.node), ...section('By partner and product', 'Financial years, before inflation.', controls(control('Financial year', select(pys.slice().reverse().map((y) => [y, y]), per, (v) => { per = v; setParam('y', v); draw(); }, 'Financial year'))), panels(1, part, hist.node, prod, ph.node)),
    note('The latest year is provisional. The Reserve Bank\'s table lists 37 partners, so a country it groups under a region, such as Vietnam or Brazil, does not appear. What India trades with each partner, product by product, is on the ', h('a', { href: '#worldtrade?s=countries' }, 'Global trade'), ' page.'));
  draw();
}

// what the government paid at the Reserve Bank's own sales of bills and bonds: weekly, and up to date
function auctionYields(root, A, params, setParam) {
  const kind = [['b91', '91-day bill', (r) => r[1] === '91-day bill'], ['b182', '182-day bill', (r) => r[1] === '182-day bill'], ['b364', '364-day bill', (r) => r[1] === '364-day bill'], ['y3', '2 to 4 years', (r) => r[2] >= 2 && r[2] <= 4], ['y5', '5 to 6 years', (r) => r[2] >= 5 && r[2] <= 6], ['y7', '7 to 8 years', (r) => r[2] >= 7 && r[2] <= 8],
    ['y10', '9 to 11 years', (r) => r[2] >= 9 && r[2] <= 11], ['y15', '12 to 16 years', (r) => r[2] >= 12 && r[2] <= 16], ['y30', '25 to 31 years', (r) => r[2] >= 25 && r[2] <= 31], ['y40', '36 to 51 years', (r) => r[2] >= 36]];
  const of = (k) => A.filter(kind.find((x) => x[0] === k)[2]).map((r) => [T(r[0]), r[3], r[1]]), end = T(A[A.length - 1][0]);
  const near = (k, t) => of(k).filter((p) => p[0] <= t && p[0] > t - 100 * DAY).pop();
  const rows = kind.map(([k, n]) => ({ n, a: near(k, end), m: near(k, end - 182 * DAY), y: near(k, end - 365 * DAY) })).filter((r) => r.a);
  const cur = [['Latest sale', 'a', C.accent], ['Six months earlier', 'm', C.s1], ['A year earlier', 'y', C.ref]].filter(([, k]) => rows.filter((r) => r[k]).length > 3);
  const p = panel('Yield set at the latest sale of each maturity', `${RBI}, auction results`, { cls: 'span-all', chartCls: 'tall' });
  p.head.after(legend(cur.map(([name, , color]) => ({ name, color }))));
  const short = (n) => n.replace(' bill', '').replace(' to ', '–').replace(' years', 'Y').replace('-day', 'D');
  requestAnimationFrame(() => categoryChart(p.body, { cats: rows.map((r) => r.n), series: cur.map(([name, k, color]) => ({ name, color, dots: true, dash: k === 'y', values: Object.fromEntries(rows.map((r) => [r.n, r[k]?.[1] ?? null])) })), yFmt: P2, catFmt: (c, full) => (full ? c : short(c)), xLabelEvery: window.innerWidth > 700 ? 1 : 2, label: 'Auction yields by maturity' }));
  const d = (r, k) => (r[k] ? sg((r.a[1] - r[k][1]) * 100, 0, ' bp') : 'n/a'), tone = (k) => (r) => (!r[k] ? '' : r.a[1] > r[k][1] ? 'pos' : 'neg');
  const g = chartGrid([chart('Treasury bills', `${RBI}, weekly auctions`, 'd', P1, [line('91-day', of('b91'), C.s1), line('364-day', of('b364'), C.accent)], { tipFmt: P2 }), chart('Government bonds', `${RBI}, auctions`, 'd', P1, [line('5 to 6 years', of('y5'), C.s1), line('9 to 11 years', of('y10'), C.accent), line('25 to 31 years', of('y30'), C.s3)], { tipFmt: P2 })], undefined);
  root.append(...section('What the government pays to borrow now', `Yields at which the Reserve Bank sold government bills and bonds, up to ${fmt.date(end)}. Bills are sold every week and each bond every few weeks, so a point can be up to 100 days old.`, panels(1, p.node), h('div', { style: 'height:var(--space-md)' }), g.node, h('div', { style: 'height:var(--space-md)' }),
    panels(1, h('section', { class: 'panel' }, table([{ label: 'Time to repayment', get: (r) => r.n }, { label: 'Yield', num: true, get: (r) => P2(r.a[1]) }, { label: 'Six months', num: true, tone: tone('m'), get: (r) => d(r, 'm') }, { label: 'A year', num: true, tone: tone('y'), get: (r) => d(r, 'y') }, { label: 'Bill or bond sold', num: true, get: (r) => r.a[2] }, { label: 'On', num: true, get: (r) => fmt.date(r.a[0]) }], rows)))),
  note('These are the highest yields accepted at each sale (the cut-off), not trading prices. Years to repayment are counted from the year in the bond\'s name, so they can be out by up to a year. Bonds with floating rates, green bonds and state government bonds are left out.'));
}

// ---------------------------------------------------------------- Rates and credit
export const inrates = { SUBS: [['yields', 'Yields and the curve'], ['history', 'Policy, spreads and credit']], async render(root, params, { setParam, sub, isCurrent }) {
  const H = 'Rates and credit', intro = 'The repo rate, government bond yields, term spreads, real yields, and what banks pay savers and charge borrowers.';
  let u, cv, sv;
  try { [u, cv, sv] = await Promise.all([india(), sub === 'yields' ? load('in_curve.json') : null, sub === 'history' ? load('in_survey.json').catch(() => null) : null]); } catch (e) { root.append(viewHead(H, intro), failed('India rates', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead(H, [intro, ' For the rate that neither speeds the economy up nor slows it down, see ', h('a', { href: '#markets?s=rstar' }, 'Neutral rate (r*)'), '.']));
  const s = (id, k = 1) => S(u, id, k), repoM = monthlyOf(s('REPO'));
  if (sub === 'yields') {
    const cell = (n, p, f = fmt.month) => { const b = last(p), a = at(p, b[0] - 27 * DAY), d = a && a !== b ? (b[1] - a[1]) * 100 : null; return readingCell({ label: n, value: P2(b[1]), delta: d, deltaText: d == null ? null : `${sg(d, 0, ' bp')} on the month before`, when: f(b[0]) }); };
    const rp = s('REPO'), rb = last(rp), ra = rp.filter((x) => x[1] !== rb[1]).pop();
    root.append(panels(4, readingCell({ label: 'Repo rate', value: P2(rb[1]), delta: (rb[1] - ra[1]) * 100, deltaText: `${sg((rb[1] - ra[1]) * 100, 0, ' bp')} at the last change`, when: fmt.date(rp.find((x, i) => x[1] === rb[1] && rp.slice(i).every((y) => y[1] === rb[1]))[0]) }), cell('10-year government bond', s('Y10M')), cell('Three-month rate', s('RATE3M')), cell('Overnight rate', s('CALL'))));
    const lab = cv.tenors.map((t) => `${t}Y`), show = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30].map((t) => `${t}Y`), row = Object.fromEntries(cv.dates.map((d, i) => [d, cv.yields[i]]));
    const ex = explorer({ levels: true, compare: '3,6,12', title: 'Government bond yield curve', src: `${RBI}, end of month`, key: 'yc', dates: cv.dates, curveOn: (d) => ({ values: Object.fromEntries(lab.map((l, i) => [l, row[d]?.[i] ?? null])) }), catsOf: () => show, catFmt: Object.assign((c) => c, { header: 'Maturity' }), yFmt: P2, diffFmt: (v) => sg(v * 100, 0, ' bp'), params, setParam });
    const g = chartGrid([chart('Yields by maturity', `${RBI}, end of month`, 'm', P1, [line('1-year', s('G1'), C.s3), line('5-year', s('G5')), line('10-year', s('G10'), C.accent), line('30-year', s('G30'), C.ok)], { span: true, tipFmt: P2 })], undefined);
    if (cv.auctions?.length) auctionYields(root, cv.auctions, params, setParam);
    root.append(...section('The whole curve, month by month', 'The latest month against 3 months, 6 months and a year earlier. Pick any other date to see the curve at the end of the nearest month before it.', panels(1, ex.node), h('div', { style: 'height:var(--space-md)' }), g.node),
      note(`The Reserve Bank prints the curve by month in its yearly Handbook, so it runs from April 2023 to ${fmt.month(T(cv.dates[cv.dates.length - 1]))} and is updated once a year. The auction yields above carry on from there. Daily market prices come from the NDS-OM trading system and belong to the Clearing Corporation of India, which does not allow them to be copied automatically. The 10-year in the tiles is a monthly average from the OECD.`));
    return;
  }
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const y10 = s('Y10M'), bp = (v) => `${v.toFixed(0)} bp`, gap = (a, b, lag = 5) => combine(a, [b], (x, y) => (x - y) * 100, lag), real = combine(y10, [s('CPIY')], (a, b) => a - b, 5);
  const specs = [
    chart('Policy and market rates', `${RBI}, OECD`, 'm', P1, [line('Repo rate', step(s('REPO')), C.accent), line('Overnight rate', s('CALL'), C.ref), line('Three-month rate', s('RATE3M'), C.s3), line('10-year government bond', y10)], { span: true, tall: true, tipFmt: P2 }),
    chart('Term spreads', `${RBI}, OECD (negative means inverted)`, 'm', bp, [line('10-year minus three-month', gap(y10, s('RATE3M'))), line('10-year minus repo rate', gap(y10, repoM), C.s3)], { zero: true }),
    chart('10-year yield after inflation', `OECD, ${MOSPI}, calculated`, 'm', P1, [line('10-year yield minus consumer price inflation', real)], { zero: true, tipFmt: P2 }),
    chart('What banks charge and pay', `${RBI}, end of period`, 'y', P1, [line('New loans', s('LENDNEW'), C.accent), line('All loans', s('LENDALL')), line('Deposits', s('DEPRATE'), C.s3)], { tipFmt: P2 }),
    chart('What borrowers pay over the repo rate', `${RBI}, calculated`, 'y', bp, [line('New loans minus repo rate', combine(s('LENDNEW'), [step(s('REPO'))], (x, y) => (x - y) * 100, 400))], { zero: true }),
    chart('The Reserve Bank\'s corridor', RBI, 'd', P2, [line('Lending to banks overnight (MSF)', step(s('MSF')), C.s3), line('Repo rate', step(s('REPO')), C.accent), line('Taking deposits from banks (SDF)', step(s('SDF')))], { minX: Date.UTC(2018, 0, 1) }),
    chart('Bank loans, year over year', RBI, 'm', P1, [line('All bank loans', yoy(s('LTOTAL')), C.accent)], { zero: true }),
    ...(sv ? [chart('What the safest companies pay to borrow for ten years', 'Economic Survey 2025-26', 'm', P1, [line('AAA-rated companies', pts(sv.m.AAA), C.accent), line('Government', pts(sv.m.G10))], {}),
      chart('What the safest companies pay over the government', 'Economic Survey 2025-26, calculated from yields rounded to 0.1%', 'm', bp, [line('AAA minus government, 10-year', combine(pts(sv.m.AAA), [pts(sv.m.G10)], (a, b) => Math.round((a - b) * 10) * 10), C.accent)], { zero: true })] : []),
  ];
  const g = chartGrid(specs, rc.x0); grids.push(g);
  root.append(...section('History', 'The repo rate is what the Reserve Bank charges banks for overnight loans, and the one its committee sets.', g.node));
  const lsrc = 'LIND,Industry|LSERV,Services|LPERS,People|LAGRI,Farming'.split('|').map((x) => x.split(',')), cc = [C.s1, C.accent, C.s3, C.ok];
  const g2 = chartGrid([chart('Bank loans by borrower, year over year', RBI, 'm', P1, lsrc.map(([k, n], i) => line(n, yoy(s(k)), cc[i])), { zero: true, span: true, tall: true }), chart('Bank loans by borrower', RBI, 'm', (v) => inr(v), lsrc.map(([k, n], i) => line(n, s(k), cc[i])), { zero: true }), chart('Loans to non-bank lenders, year over year', RBI, 'm', P1, [line('Loans to non-bank finance companies', yoy(s('LNBFC')))], { zero: true })], rc.x0); grids.push(g2);
  root.append(...section('Bank lending', 'Loans outstanding at the end of each month.', g2.node));
  const cp = combinePanel([chart('Repo rate', '', 'm', P1, [line('Repo rate', repoM)]), chart('10-year bond', '', 'm', P1, [line('10-year bond', y10)]), chart('Consumer price inflation', '', 'm', P1, [line('Inflation', s('CPIY'))]), chart('10-year minus three-month', '', 'm', bp, [line('Term spread', gap(y10, s('RATE3M')))]), chart('Bank loans, year over year', '', 'm', P1, [line('Bank loans', yoy(s('LTOTAL')))]), chart('Rupees per US dollar', '', 'd', (v) => `₹${v.toFixed(0)}`, [line('USD/INR', s('USDINR'))]), chart('Nifty 50', '', 'd', (v) => fmt.num(v), [line('Nifty 50', s('NIFTY50'))])], rc.x0, { pick: [0, 2] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Any two to four of these on one chart.', cp.node)); }
  root.append(note('India has almost no inflation-linked government bonds, so the real yield here is the 10-year yield minus the inflation of the past year, not a market price as on the US page. Company bond spreads belong to private index providers and are not free to republish. The merger of HDFC into HDFC Bank lifted loan growth between July 2023 and June 2024.'));
} };

// ---------------------------------------------------------------- Liquidity
export const inliquidity = { async render(root, params, { setParam, isCurrent }) {
  root.append(viewHead('Liquidity', 'How much cash Indian banks park at the Reserve Bank or borrow from it each day, and what adds to their cash or drains it.'));
  let u; try { u = await india(); } catch (e) { root.append(failed('India liquidity', e)); return; }
  if (!isCurrent()) return;
  const s = (id, k = 1) => S(u, id, k), bn = (v) => inr(v), sp = s('LIQ', -1), wk = rolling(sp, 7, 'mean'), [t1, v1] = last(wk), d = new Date(t1), four = Date.UTC(d.getUTCFullYear() - 4, d.getUTCMonth(), d.getUTCDate());
  const win = wk.filter((p) => p[0] >= four), vals = win.map((p) => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), m1 = at(wk, t1 - 30 * DAY), rk = percentile(vals, v1);
  const lead = panel('Cash banks park at the Reserve Bank, last four years', `${RBI}, seven-day average`, { chartCls: 'tall' });
  const cell = readingCell({ label: v1 >= 0 ? 'Net cash banks park at the Reserve Bank a day' : 'Net cash banks borrow from the Reserve Bank a day', value: bn(Math.abs(v1)), big: true, delta: m1 ? v1 - m1[1] : null, deltaText: m1 ? `${v1 >= m1[1] ? '+' : ''}${bn(v1 - m1[1])} in a month` : null, when: fmt.date(t1) });
  cell.append(h('p', { class: 'context' }, `More than on ${rk}% of days in the last four years. The four-year range is ${bn(lo)} to ${bn(hi)}; below zero, banks as a group were borrowing.`));
  lead.head.after(legend([{ name: 'Cash parked', color: C.s1 }, { name: 'Four-year low and high', color: C.ref, dash: true }]));
  root.append(h('div', { class: 'panels lead-reading' }, cell, lead.node));
  timeChart(lead.body, { series: [line('Cash parked', win), line('Four-year high', [[four, hi], [t1, hi]], C.ref, { dash: true, thin: true }), line('Four-year low', [[four, lo], [t1, lo]], C.ref, { dash: true, thin: true })], yFmt: bn, freq: 'd', x0: four, x1: t1, zero: true, label: 'Cash parked, four years' });
  const grids = [], rc = rangeControl(params, setParam, (x0) => grids.forEach((g) => g.draw(x0)));
  root.append(controls(rc.node));
  const gspec = [
    chart('Cash banks park at the Reserve Bank', `${RBI}, daily operations, seven-day average (below zero, banks borrow)`, 'd', bn, [line('Cash parked', wk, C.accent)], { span: true, tall: true, zero: true }),
    chart('Reserve money and cash in circulation', RBI, 'm', bn, [line('Reserve money', s('RESM')), line('Cash in circulation', s('CURM'), C.accent)]),
    chart('Broad money, year over year', RBI, 'm', P1, [line('Broad money, by month', yoy(s('M3M')), C.accent), line('Broad money, end of March', yoyY(s('M3')), C.ref)], { zero: true }),
    chart('Cash banks must keep at the Reserve Bank', `${RBI}, % of deposits`, 'd', P1, [line('Cash reserve ratio', step(s('CRR')))], { tipFmt: P2, zero: true }),
    chart('Overnight rate against the repo rate', `${RBI}, calculated`, 'm', (v) => `${v.toFixed(0)} bp`, [line('Overnight rate minus repo rate', combine(s('CALL'), [monthlyOf(s('REPO'))], (a, b) => (a - b) * 100, 5))], { zero: true }),
    chart('Foreign exchange reserves', `${RBI}, end of month; by week since the last one`, 'd', (v) => usb(v), [line('Reserves', withWeeks(s('FXRES'), s('FXWEEK')))]),
    chart('Dollars the Reserve Bank bought or sold, a month', `${RBI} (negative is selling)`, 'm', (v) => usb(v, 1), [line('Net purchases', s('RBIUSD'), C.s1, { type: 'bar' })]),
    chart('Rupees per US dollar', 'Daily closes', 'd', (v) => `₹${v.toFixed(0)}`, [line('US dollar', s('USDINR'))], { tipFmt: (v) => `₹${v.toFixed(2)}` }),
  ];
  const g = chartGrid(gspec, rc.x0); grids.push(g);
  root.append(...section('Drivers', 'Buying dollars or government bonds adds rupees to the banking system; selling them drains it. So does a cut or a rise in the cash that banks must set aside.', g.node));
  const cp = combinePanel([...gspec, chart('Nifty 50', '', 'd', (v) => fmt.num(v), [line('Nifty 50', s('NIFTY50'))]), chart('10-year bond', '', 'm', P1, [line('10-year bond', s('Y10M'))])], rc.x0, { pick: [0, 10] });
  if (cp) { grids.push(cp); root.append(...section('Put them together', 'Parked cash against what moves it, the rupee or markets.', cp.node)); }
  root.append(note(`Net cash parked is what the Reserve Bank took in through that day's operations minus what it lent, to ${fmt.date(last(sp)[0])}. It leaves out operations of several days that began earlier, so total spare cash was larger when those were in use, above all in 2021 and 2022. Weekends and holidays before April 2022 are left out. No official body publishes a financial conditions index for India. The dollar purchases table ends in ${fmt.month(last(s('RBIUSD'))[0])}.`));
} };
const yoyY = (p) => p.slice(1).map(([t, v], i) => [t, (v / p[i][1] - 1) * 100]);

// ---------------------------------------------------------------- the two scroll pages
const HREF = (v, x) => `#${v}${x ? `?s=${x}` : ''}`;
async function files(names) { return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await load(`in${n ? `_${n}` : ''}.json`).catch(() => null)]))); }
const move = (v, d = 1) => (Math.abs(v) < 0.05 ? 'about where it was' : `${v > 0 ? 'up' : 'down'} ${Math.abs(v).toFixed(d)}%`);
function repoChapter(u) {
  const rp = S(u, 'REPO'), now = last(rp), was = rp.filter((p) => p[0] <= Date.now() - Y).pop(), c = last(S(u, 'CPIY')), d = now[1] - was[1];
  return { kicker: 'The Reserve Bank', title: d < -0.01 ? 'The repo rate is lower than a year ago' : d > 0.01 ? 'The repo rate is higher than a year ago' : 'The repo rate is where it was a year ago', body: [`The repo rate is ${P2(now[1])}, against ${P2(was[1])} a year ago. Consumer price inflation is ${P1(c[1])}, ${c[1] > 4.1 ? `${(c[1] - 4).toFixed(1)} points above` : c[1] < 3.9 ? `${(4 - c[1]).toFixed(1)} points below` : 'close to'} the 4% target.`], link: [HREF('in-economy', 'rbi'), 'Reserve Bank forecasts'], chartTitle: 'Repo rate and consumer price inflation, %', chart: { freq: 'm', yFmt: P1, x0: Date.now() - 10 * Y, series: [line('Repo rate', step(rp), C.accent), line('Inflation', S(u, 'CPIY'))] } };
}

export const in_home = { async render(root) {
  const D = await files(['', 'states', 'public', 'trade']), u = D[''], R = D.states, p = D.public, tr = D.trade;
  if (!u) { root.append(viewHead('Economy overview'), failed('India data', new Error('not downloaded yet'))); return; }
  const s = (id, k = 1) => S(u, id, k), gy = last(s('GDPY')), cp = last(s('CPIY')), un = last(s('UNEMP'));
  page(root, { title: 'Economy overview', seed: 141, intro: 'Growth, services, jobs, the monsoon, prices, oil, payments, homes, states, the public finances and trade: one line of the story from each India page.', scene: 'skyline', kicker: 'India · Economy overview', head: ['The Indian economy, ', 'from end to end'], sub: `Real GDP ${gy[1] >= 0 ? 'grew' : 'fell'} ${P1(Math.abs(gy[1]))} on a year and prices rose ${P1(cp[1])}. Scroll for the story, written from the latest data.` });
  renderScroll(root, write([
    () => { const a = at(s('GDPY'), gy[0] - Y), n = last(s('GDPCY')); return { kicker: 'Growth', title: gy[1] >= 6.5 ? 'The economy is growing fast' : gy[1] >= 5 ? 'The economy is growing steadily' : gy[1] > 0 ? 'Growth has slowed' : 'The economy is shrinking', body: [`Real GDP was ${P1(Math.abs(gy[1]))} ${gy[1] >= 0 ? 'higher' : 'lower'} in ${fmt.quarter(gy[0])} than a year earlier, against growth of ${P1(a[1])} the year before. Before inflation it grew ${P1(n[1])}.`], link: [HREF('in-economy', 'growth'), 'Growth'], chartTitle: 'Real GDP, % change on a year', chart: { freq: 'q', yFmt: P1, series: [line('Real GDP', s('GDPY'), C.s1, { type: 'bar' })] } }; },
    () => { const w = u.gva.weight, y = Object.keys(w.TRD).sort().pop(), x = last(rolling(s('SX'), 12)), m = last(rolling(s('SM'), 12)), rm = last(fyPts(u.bop.REMIT.y)); return { kicker: 'What India sells', title: 'Software, services and money sent home', body: [`India sold ${usb(x[1])} of services abroad in the 12 months to ${fmt.month(x[0])}, ${usb(x[1] - m[1])} more than it bought. Indians working abroad sent home ${usb(rm[1])} net in ${fyName(rm[0])}.`, `Finance, property and professional services are ${P1(w.FIN[y])} of the economy, and farming ${P1(w.AGR[y])}.`], link: [HREF('in-economy', 'services'), 'Services and money from abroad'], chartTitle: 'Services exports and imports a month, $ billions', chart: { freq: 'm', yFmt: (v) => usb(v), series: [line('Exports', s('SX'), C.accent), line('Imports', s('SM'))] } }; },
    () => { const f = last(s('PARTF')), m = last(s('PARTM')), f0 = s('PARTAF')[0], f1 = last(s('PARTAF')), y = last(s('UNEMPY15')); return { kicker: 'Jobs', title: f1[1] > f0[1] + 5 ? 'More women are working' : 'Who is working', body: [`Unemployment is ${P1(un[1])}, and ${P1(y[1])} for people aged 15 to 29. ${P1(f[1])} of women and ${P1(m[1])} of men are working or looking for work.`, `On the yearly survey, the share for women went from ${P1(f0[1])} in 2017-18 to ${P1(f1[1])} in ${yOf(f1[0])}. Much of that is unpaid or self-employed work on farms and in family businesses.`], link: [HREF('in-economy', 'labour'), 'Labour'], chartTitle: 'Working or looking for work, yearly survey, %', chart: { freq: 'y', yFmt: pct(0), tipFmt: P1, series: [line('Men', s('PARTAM')), line('Women', s('PARTAF'), C.accent)] } }; },
    () => { const g = s('GRAIN'), a = last(g), b = g[g.length - 2], mo = R.mix.IN, y = Object.keys(mo).sort().pop(); return { kicker: 'Farms', title: a[1] >= Math.max(...g.map((q) => q[1])) ? 'A record harvest' : 'The harvest and the rains', body: [`Farmers grew ${fmt.num(a[1])} million tonnes of foodgrains in ${fyName(a[0])}, against ${fmt.num(b[1])} million the year before. Farming gives work to ${P1(mo[y].A)} of all workers.`], link: [HREF('in-economy', 'farms'), 'Monsoon and food'], chartTitle: 'Foodgrain harvest, million tonnes', chart: { freq: 'y', yFmt: (v) => fmt.num(v), series: [line('Foodgrains', g, C.accent)] } }; },
    () => { const f = last(s('FOODY')), c = last(s('COREY')), w = last(s('WPIY')); return { kicker: 'Prices', title: cp[1] > 6 ? 'Inflation is above the Reserve Bank\'s range' : cp[1] > 4.5 ? 'Inflation is above target' : cp[1] < 2 ? 'Inflation is below the Reserve Bank\'s range' : cp[1] < 3.5 ? 'Inflation is below target' : 'Inflation is close to target', body: [`Consumer prices rose ${P1(cp[1])} in the year to ${fmt.month(cp[0])}. Food prices rose ${P1(f[1])}; without food and fuel the rate was ${P1(c[1])} in ${fmt.month(c[0])}.`, `Wholesale prices ${w[1] >= 0 ? 'rose' : 'fell'} ${P1(Math.abs(w[1]))}.`], link: [HREF('in-economy', 'inflation'), 'Inflation'], chartTitle: 'Consumer prices, % change on a year', chart: { freq: 'm', yFmt: P1, series: [line('All prices', s('CPIY'), C.accent), line('Core', s('COREY'))] } }; },
    () => repoChapter(u),
    () => { const o = combine(rolling(s('OILM'), 12), [rolling(s('OILX'), 12)], (a, b) => a - b), a = last(o), b = at(o, a[0] - Y), i = last(s('CRUDEIN')), h1 = last(s('CRUDEOUT')); return { kicker: 'Oil', title: a[1] > b[1] * 1.05 ? 'The oil bill is rising' : a[1] < b[1] * 0.95 ? 'The oil bill is falling' : 'The oil bill is little changed', body: [`India spent ${usb(a[1])} more on oil imports than it earned from selling fuel in the 12 months to ${fmt.month(a[0])}, against ${usb(b[1])} a year earlier. It buys ${pct(0)((i[1] / (i[1] + h1[1])) * 100)} of its crude abroad.`], link: [HREF('in-economy', 'energy'), 'Oil and energy'], chartTitle: 'Net oil imports, last 12 months, $ billions', chart: { freq: 'm', yFmt: (v) => usb(v), x0: a[0] - 15 * Y, series: [line('Net oil imports', o, C.accent)] } }; },
    () => { const n = last(s('UPIN')), b = at(s('UPIN'), n[0] - Y), v = last(s('UPIV')); return { kicker: 'Payments', title: `${n[1].toFixed(0)} billion phone payments a month`, body: [`People and shops made ${n[1].toFixed(1)} billion UPI payments worth ${inr(v[1])} in ${fmt.month(n[0])}, ${pct(0)((n[1] / b[1] - 1) * 100)} more than a year before.`], link: [HREF('in-economy', 'payments'), 'Digital payments'], chartTitle: 'UPI payments a month, billions', chart: { freq: 'm', yFmt: (x) => `${x.toFixed(0)}B`, tipFmt: (x) => `${x.toFixed(1)}B`, series: [line('Payments', s('UPIN'), C.s1, { type: 'bar' })] } }; },
    () => { const hy = s('HPIY'), a = last(hy), l = last(yoy(s('LHOME'))); return { kicker: 'Homes', title: a[1] > 7 ? 'House prices are climbing' : a[1] >= 0 ? 'House prices are rising slowly' : 'House prices are falling', body: [`Prices in the Reserve Bank's 18-city index ${a[1] >= 0 ? 'rose' : 'fell'} ${P1(Math.abs(a[1]))} in the year to ${fmt.quarter(a[0])}. Home loans from banks grew ${P1(l[1])} in the year to ${fmt.month(l[0])}.`], link: [HREF('in-economy', 'housing'), 'Housing'], chartTitle: 'House prices, % change on a year', chart: { freq: 'q', yFmt: P1, series: [line('House prices', hy, C.accent)] } }; },
    () => { const t = last(s('TFR')), t0 = s('TFR')[0], n = R.nation.population.Total; return { kicker: 'People', title: 'Families are smaller, and the country is still growing', body: [`India has about ${(n['2026'] / 1000).toFixed(2)} billion people on the official projection. Women have ${t[1].toFixed(1)} children on average, against ${t0[1].toFixed(1)} in ${yOf(t0[0])}.`], link: [HREF('in-demographics', 'population'), 'Population'], chartTitle: 'Children per woman', chart: { freq: 'y', yFmt: (v) => v.toFixed(1), series: [line('Children per woman', s('TFR'), C.accent)] } }; },
    () => { const G = R.t.gsdp, y = '2022-23', cs = CODES.filter((c) => G[c]?.[y]), tt = cs.reduce((a, c) => a + G[c][y], 0), r = cs.map((c) => ({ label: R.names[c], v: (G[c][y] / tt) * 100 })).sort((a, b) => b.v - a.v).slice(0, 12); return { kicker: 'States', title: `${r[0].label} makes ${P1(r[0].v)} of India's output`, body: [`${r[0].label}, ${r[1].label} and ${r[2].label} together make ${P1(r[0].v + r[1].v + r[2].v)}. Figures are for ${y}, the last year with a figure for every large state.`], link: [HREF('in-states', 'gdp'), 'Share of India\'s GDP'], chartTitle: 'Share of the output of all states, %', rows: r, rowFmt: P1 }; },
    () => { const y = Object.keys(p.pct.deficit).sort().pop(), d = fyPts(p.pct.cdebt), a = last(d), i = p.hist.interest[y] / p.hist.revenue[y]; return { kicker: 'The public finances', title: `The government plans to borrow ${P1(p.pct.deficit[y])} of GDP`, body: [`That is the central government's budget for ${y}. Interest takes ${pct(0)(i * 100)} of its revenue. With the states, public debt is ${pct(0)(a[1])} of GDP.`], link: [HREF('in-fiscal', 'budget'), 'Budget'], chartTitle: 'Central government deficit, % of GDP', chart: { freq: 'y', yFmt: P1, series: [line('Deficit', fyPts(p.pct.deficit), C.s1, { type: 'bar' })] } }; },
    () => { const c = pts(u.bop.CA.n), a = last(c), r12 = last(rolling(c, 4)), y = Object.keys(tr.partners.USA).sort().pop(), top = Object.entries(tr.partners).filter(([, v]) => v[y]).sort((i, j) => j[1][y][0] + j[1][y][1] - i[1][y][0] - i[1][y][1])[0][0]; return { kicker: 'Trade and income from abroad', title: r12[1] < 0 ? 'India spends more abroad than it earns' : 'India earns more abroad than it spends', body: [`The current account was in ${r12[1] < 0 ? 'deficit' : 'surplus'} by ${usb(Math.abs(r12[1]))} over the four quarters to ${fmt.quarter(a[0])}. ${(PN[top] || top) === 'United States' ? 'The United States' : PN[top] || top} is the largest partner for goods.`], link: [HREF('in-external', 'bop'), 'Balance of payments'], chartTitle: 'Current account, $ billions a quarter', chart: { freq: 'q', yFmt: (v) => usb(v), x0: a[0] - 15 * Y, series: [line('Current account', c, C.s1, { type: 'bar' })] } }; },
  ]));
  root.append(...pageCards([[HREF('in-economy'), 'Economy', 'Growth, industries, services, jobs, the monsoon, prices, oil, forecasts, homes, cars, consumers, business and payments'], [HREF('in-demographics'), 'Demographics', 'Population, births, income, education and jobs by state'], [HREF('in-states'), 'States', 'What each state collects, spends, owes and produces'], [HREF('in-fiscal'), 'Public finances and debt', 'Borrowing, the tax and spending mix, budgets against outcomes, and debt'], [HREF('in-external'), 'Balance of payments and trade', 'The current account, reserves, and goods trade by partner and product']]));
} };

const SECTORS = [['NIFTY50', 'Nifty 50'], ['NIFTY500', 'Nifty 500'], ['NIFTYBANK', 'Banks'], ['NIFTYIT', 'Software and IT'], ['NIFTYAUTO', 'Autos'], ['NIFTYPHARMA', 'Medicines'], ['NIFTYFMCG', 'Everyday goods'], ['NIFTYMETAL', 'Metals'], ['NIFTYENERGY', 'Energy'], ['NIFTYREALTY', 'Property']];
export const in_markets = { SUBS: [['charts', 'Charts'], ['rupee', 'The rupee']], async render(root, params, { setParam, sub, isCurrent } = {}) {
  if (sub === 'rupee') { await renderRupee(root, params, { setParam, isCurrent }); return; }
  let u, cv, live; try { [u, cv, live] = await Promise.all([india(), load('in_curve.json').catch(() => null), load('live.json', { fresh: true }).catch(() => null)]); } catch (e) { root.append(viewHead('Market overview'), failed('India markets', e)); return; }
  const NOW = { NIFTY50: 'nifty', SENSEX: 'sensex', NIFTYBANK: 'niftybank', VIX: 'indiavix', USDINR: 'usdinr', EURINR: 'eurinr' }, s = (id, k = 1) => (NOW[id] ? carryOn(S(u, id), live?.quotes?.[NOW[id]], 1, new Date(live?.generated) > new Date(u.generated)) : S(u, id, k)), f = s('NIFTY50'), fl = last(f), y10 = s('Y10M'), g10 = last(y10), fx = s('USDINR'), fan = cv ? [cv.tenors.map((t) => ([1, 3, 5, 7].includes(t) || t % 5 === 0 && t > 5 ? `${t}Y` : '')), cv.yields.filter((r) => r.every((v) => v != null))] : null;
  page(root, { title: 'Market overview', seed: 78, intro: 'Indian stocks, bonds, the Reserve Bank, lending, money and the rupee: what each market is saying, and why it matters.', scene: 'curveroad', kicker: 'India · Market overview', head: ['What Indian markets ', 'are saying'], sub: `The Nifty 50 ${fl[0] > last(S(u, 'NIFTY50'))[0] ? 'is at' : 'closed at'} ${fmt.num(fl[1])} and a dollar costs ₹${last(fx)[1].toFixed(2)}. Scroll for the story.${fan ? ` Behind this text: government bond curves by month from ${fmt.month(T(cv.dates[0]))} to ${fmt.month(T(cv.dates[cv.dates.length - 1]))}, the latest in orange.` : ''}`, fan });
  const cell = (id, n, ff) => { const p = s(id), b = last(p), a = p[p.length - 2], d = (b[1] / a[1] - 1) * 100; return readingCell({ label: n, value: ff(b[1]), delta: d, deltaText: `${sg(d, 2)} on the day before`, when: fmt.date(b[0]) }); }, r2 = (v) => `₹${v.toFixed(2)}`;
  const n0 = (v) => fmt.num(v), tk = (id, n, ff) => [NOW[id], n, ff, S(u, id), () => cell(id, n, ff)];
  countryTicker(root, { isCurrent }, live, u.generated, [tk('NIFTY50', 'Nifty 50', n0), tk('SENSEX', 'Sensex', n0), tk('NIFTYBANK', 'Nifty Bank', n0), tk('VIX', 'India VIX', (v) => v.toFixed(1)), tk('USDINR', 'Rupees per dollar', r2), tk('EURINR', 'Rupees per euro', r2)]);
  const reb = (p, t0) => { const b = at(p, t0) || p[0]; return p.filter((x) => x[0] >= b[0]).map(([t, v]) => [t, (v / b[1]) * 100]); }, chg = (id, days) => { const p = s(id), b = last(p), a = at(p, b[0] - days * DAY); return a && a !== b && b[0] - a[0] > days * DAY * 0.95 ? (b[1] / a[1] - 1) * 100 : null; };
  renderScroll(root, write([
    () => { const y1 = chg('NIFTY50', 365), y5 = chg('NIFTY50', 1826), pe = last(s('PE')); return { kicker: 'Stocks', title: y1 > 5 ? 'Indian stocks are up on the year' : y1 < -5 ? 'Indian stocks are down on the year' : 'Indian stocks have gone sideways', body: [`The Nifty 50 is ${move(y1)} on a year and ${move(y5, 0)} over five, before dividends and in rupees.`, `The Sensex traded at ${pe[1].toFixed(1)} times earnings on average in ${fmt.month(pe[0])}.`], link: ['#markets?s=world', 'World indexes'], chartTitle: 'Nifty 50', chart: { freq: 'd', yFmt: (v) => fmt.num(v), series: [line('Nifty 50', f, C.accent)] } }; },
    () => { const r = SECTORS.slice(2).map(([id, n]) => ({ id, n, v: chg(id, 365) })).filter((x) => x.v != null).sort((a, b) => b.v - a.v), a = r[0], b = r[r.length - 1], t0 = Date.now() - 5 * Y; return { kicker: 'Sectors', title: `${a.n} led and ${b.n.charAt(0).toLowerCase()}${b.n.slice(1).replace(/^oftware and it$/, 'oftware and IT')} lagged`, body: [`Over a year the Nifty ${a.n === 'Software and IT' ? 'software' : a.n.toLowerCase()} index is ${move(a.v)} and the ${b.n === 'Software and IT' ? 'software' : b.n.toLowerCase()} index ${move(b.v)}.`], link: [HREF('in-markets'), 'Sector table below'], chartTitle: 'Five years ago = 100', chart: { freq: 'd', yFmt: (v) => v.toFixed(0), x0: t0, series: [line(a.n, reb(s(a.id), t0), C.accent), line(b.n, reb(s(b.id), t0)), line('Nifty 50', reb(f, t0), C.ref)] } }; },
    () => { const a = at(y10, g10[0] - Y), d = (g10[1] - a[1]) * 100, t3 = last(s('RATE3M')), sp = (g10[1] - t3[1]) * 100; return { kicker: 'Government bonds', title: Math.abs(d) < 10 ? 'Government borrowing costs are where they were a year ago' : d > 0 ? 'The government pays more to borrow' : 'The government pays less to borrow', body: [`The 10-year government bond yielded ${P2(g10[1])} on average in ${fmt.month(g10[0])}, ${Math.abs(d).toFixed(0)} basis points ${d >= 0 ? 'more' : 'less'} than a year before. It is ${Math.abs(sp).toFixed(0)} basis points ${sp >= 0 ? 'above' : 'below'} the three-month rate.`], link: [HREF('in-rates', 'yields'), 'Yields and the curve'], chartTitle: '10-year yield, monthly average, %', chart: { freq: 'm', yFmt: P1, tipFmt: P2, series: [line('10-year', y10, C.accent)] } }; },
    () => repoChapter(u),
    () => { const n = last(s('LENDNEW')), d = last(s('DEPRATE')), l = last(yoy(s('LTOTAL'))); return { kicker: 'Lending', title: 'What it costs to borrow', body: [`Banks charged ${P2(n[1])} on new loans on average in ${fmt.month(n[0])} and paid ${P2(d[1])} on time deposits. Bank lending grew ${P1(l[1])} in the year to ${fmt.month(l[0])}.`], link: [HREF('in-rates', 'history'), 'Policy, spreads and credit'], chartTitle: 'Bank loans, % change on a year', chart: { freq: 'm', yFmt: P1, series: [line('All bank loans', yoy(s('LTOTAL')), C.accent)] } }; },
    () => { const w = rolling(s('LIQ', -1), 7, 'mean'), a = last(w), pk = w.reduce((x, y) => (y[1] > x[1] ? y : x)); return { kicker: 'Money', title: a[1] > 1000 ? 'Banks are parking cash at the Reserve Bank' : a[1] < -500 ? 'Banks are borrowing from the Reserve Bank' : 'Banks are neither parking nor borrowing much', body: [`In its daily operations the Reserve Bank ${a[1] >= 0 ? 'took in' : 'lent'} a net ${inr(Math.abs(a[1]))} a day in the week to ${fmt.date(a[0])}. The most it took in was ${inr(pk[1])} a day, in ${fmt.month(pk[0])}.`], link: [HREF('in-liquidity'), 'Liquidity'], chartTitle: 'Net cash banks park at the Reserve Bank, seven-day average', chart: { freq: 'd', yFmt: (v) => inr(v), series: [line('Cash parked', w, C.accent)] } }; },
    () => { const a = last(fx), b = at(fx, a[0] - Y), d = (a[1] / b[1] - 1) * 100, r = last(s('FXWEEK')); return { kicker: 'The rupee', title: Math.abs(d) < 1.5 ? 'The rupee is steady against the dollar' : d > 0 ? 'The rupee has lost ground to the dollar' : 'The rupee has gained on the dollar', body: [`A dollar costs ₹${a[1].toFixed(2)}, ${P1(Math.abs(d))} ${d >= 0 ? 'more' : 'less'} than a year ago. The Reserve Bank held ${usb(r[1])} of reserves on ${fmt.date(r[0])}.`], link: [HREF('in-markets', 'rupee'), 'The rupee'], chartTitle: 'Rupees per US dollar', chart: { freq: 'd', yFmt: (v) => `₹${v.toFixed(0)}`, tipFmt: (v) => r2(v), series: [line('USD/INR', fx, C.accent)] } }; },
  ]));
  const pf = (v) => (v == null ? 'n/a' : sg(v)), col = (label, d) => ({ label, num: true, tone: (r) => (r[d] == null ? '' : r[d] >= 0 ? 'pos' : 'neg'), get: (r) => pf(r[d]) }), rows = SECTORS.map(([id, n]) => ({ n, v: last(s(id))[1], ...Object.fromEntries([30, 365, 1826, 3640].map((d) => [d, chg(id, d)])) }));
  root.append(...section('Sectors', `National Stock Exchange indexes to ${fmt.date(fl[0])}, before dividends.`, panels(1, h('section', { class: 'panel' }, table([{ label: 'Index', get: (r) => r.n }, { label: 'Level', num: true, get: (r) => fmt.num(r.v) }, col('One month', 30), col('One year', 365), col('Five years', 1826), col('Ten years', 3640)], rows)))));
  const g = chartGrid([chart('Price of the Sensex against earnings', `BSE, via the ${RBI}, monthly average`, 'm', (v) => v.toFixed(0), [line('Price / earnings', s('PE'))], { tipFmt: (v) => v.toFixed(1) }), chart('India VIX', 'National Stock Exchange, expected swings in the Nifty 50', 'd', (v) => v.toFixed(0), [line('India VIX', s('VIX'), C.accent)], { tipFmt: (v) => v.toFixed(1) }), chart('Money in mutual funds', `${RBI}, end of March`, 'y', (v) => inr(v), [line('Assets', s('AUM'))]), chart('Gold in Mumbai, 10 grams', `${RBI}, average for the financial year`, 'y', rs, [line('Gold', s('GOLDP'), C.accent)])], undefined);
  root.append(...section('Valuation, nerves and savings', '', g.node), ...pageCards([[HREF('in-rates'), 'Rates and credit', 'The government bond curve, the repo rate, spreads, bank rates and lending'], [HREF('in-banking'), 'Banking', 'Banks, who borrows, non-bank lenders and mutual funds'], [HREF('in-liquidity'), 'Liquidity', 'Cash parked at the Reserve Bank, money supply, reserves and the rupee']]));
} };
