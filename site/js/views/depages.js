// Germany: the pages about the 16 states and the people in them.
// Data: site/data/de_states.json from scripts/de.py and de_site.py (Eurostat and the Bundesbank); outlines in de_map.json.
import { h, legend } from '../charts.js';
import { load, T, fmt } from '../data.js';
import { viewHead, section, failed, panel, panels, note, control, select, table } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';
import { explorerFor, sg } from './regions.js';

const ES = 'Eurostat', BB = 'Bundesbank', LFS = 'Eurostat, Labour Force Survey';
const pct = (d) => (v) => `${v < 0 && +v.toFixed(d) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const P1 = pct(1), P2 = pct(2), D1 = (v) => v.toFixed(1), D2 = (v) => v.toFixed(2);
const ek = (v) => `€${(v / 1000).toFixed(1)}K`;
const ebn = (v) => `${v < 0 ? '−' : ''}€${fmt.num(Math.abs(v))}B`;
const big = (v) => (v >= 1000 ? `€${(v / 1000).toFixed(2)}T` : ebn(v));
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, yFmt, series, more = {}) => ({ title, src, freq: 'y', yFmt, series, legend: series.length > 1, ...more });
const yp = (o, k = 1, m = 6) => Object.keys(o || {}).sort().filter((y) => o[y] != null).map((y) => [Date.UTC(+y, m, 1), o[y] * k]);
const lastY = (o) => Object.keys(o).sort().pop();

// a state inside or beside another is listed after it, so it is drawn on top
const GRID = { DEF: [1, 0], DE8: [2, 0], DE9: [1, 1], DE4: [3, 1], DE5: [0, 1], DE6: [2, 1], DE3: [3, 2], DEA: [0, 2], DEE: [2, 2], DE7: [1, 3], DEG: [2, 3], DED: [3, 3], DEB: [0, 3], DEC: [0, 4], DE1: [1, 4], DE2: [2, 4] };
const SHORT = { DEF: 'Schleswig-H.', DE8: 'Mecklenburg-W.P.', DE9: 'Lower Saxony', DE4: 'Brandenburg', DE5: 'Bremen', DE6: 'Hamburg', DE3: 'Berlin', DEA: 'North Rhine-W.', DEE: 'Saxony-Anhalt', DE7: 'Hesse', DEG: 'Thuringia', DED: 'Saxony', DEB: 'Rhineland-P.', DEC: 'Saarland', DE1: 'Baden-W.', DE2: 'Bavaria' };
const TILE = { DEF: 'SH', DE8: 'MV', DE9: 'NI', DE4: 'BB', DE5: 'HB', DE6: 'HH', DE3: 'BE', DEA: 'NW', DEE: 'ST', DE7: 'HE', DEG: 'TH', DED: 'SN', DEB: 'RP', DEC: 'SL', DE1: 'BW', DE2: 'BY' };
const CODES = Object.keys(GRID);
const link = (url, t) => h('a', { href: url, target: '_blank', rel: 'noopener' }, t);
const stateMap = explorerFor({ grid: GRID, short: SHORT, tile: TILE, all: 'DE', whole: 'Germany', first: 'DEA', unit: 'State', units: 'state', cls: 'de-map', least: 15,
  geo: { at: { DE4: [518, 330], DE9: [256, 262], DE6: [267, 172], DE5: [184, 219] }, dots: [], tags: CODES, roomy: ['DEF', 'DE8', 'DE9', 'DE4', 'DEA', 'DEE', 'DE7', 'DEG', 'DED', 'DEB', 'DE1', 'DE2'],
    note: ['Letters are the usual short names of the states: NW is North Rhine-Westphalia, BY is Bavaria. Outlines: ', link('https://mapsvg.com/maps/germany', 'MapSVG'), ' via ', link('https://github.com/VictorCazanave/svg-maps', 'svg-maps'), ', CC BY 4.0.'] } });
const withMap = async () => { const [R, map] = await Promise.all([load('de_states.json'), load('de_map.json').catch(() => null)]); return { ...R, map }; };

const CENSUS = 'Censuses in 2011 and 2022 found fewer residents than the running count, so the population line steps down in January 2011 and is adjusted in 2022. Growth and migration are left blank for 2010 and 2022, because those corrections are not people moving; lines run straight across the gap.';
const JOBS = { A: 'Farming, forestry and fishing', C: 'Factories', BDE: 'Energy, water and mining', F: 'Construction', 'G-I': 'Shops, transport and hotels', J: 'Information and communication', K: 'Finance and insurance', L: 'Real estate', M_N: 'Professional and support services', 'O-Q': 'Public services, schools and health', 'R-U': 'Arts, leisure and other services' };

const DEMO_SUBS = [['population', 'Population'], ['age', 'Age and births'], ['income', 'Income and work'], ['education', 'Education'], ['industries', 'Jobs by industry']];
export const dedemographics = { SUBS: DEMO_SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  const intro = { population: 'Who lives where in Germany, how fast each state is growing, and how much of that comes from people moving.', age: 'How old each state is, how many babies are born and how long people live.', income: 'What households have to spend, what each state produces per person, how many live on a low income and how many work.',
    education: 'Who holds a degree, who leaves school early, and how many young adults are neither working nor studying.', industries: 'What people do for work in each state, and where it differs from the country as a whole.' }[sub];
  let R;
  try { R = await withMap(); } catch (e) { root.append(viewHead('Demographics', intro), failed('State data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Demographics', intro));
  const H = (k, m = 6, f = 1) => (c) => yp(R[k][c], f, m);
  if (sub === 'population') {
    stateMap(root, R, {
      pop: { label: 'Population, millions', short: 'Population', f: (v) => `${v.toFixed(2)}M`, cd: 2, src: ES, noUK: true, change: 'pct', about: 'Everyone living there on 1 January.', hist: H('population', 0, 1e-6) },
      growth: { label: 'Population growth in the year', short: 'Growth', f: P2, cd: 2, src: ES, about: 'Change in the number of residents over the year, as a share of the average number living there.', hist: H('popgrowth') },
      migrate: { label: 'Net migration, per 1,000 people', short: 'Migration', f: (v) => sg(v, 1, ''), src: ES, about: 'People moving in minus people moving out, for every 1,000 residents. For a state this counts moves from abroad and from the rest of Germany together.', hist: H('migrate') },
      foreign: { label: 'Citizens of another country, % of ages 15 to 74', short: 'Other citizenship', f: P1, src: LFS, about: 'Share of residents aged 15 to 74 who hold a passport other than a German one. Many were born in Germany or have lived there for decades.', hist: H('foreign') },
      density: { label: 'People per square kilometre', short: 'Density', f: (v) => fmt.num(v), cd: 0, src: ES, change: 'pct', about: 'People divided by land area. Berlin, Hamburg and Bremen are cities and states at once.', hist: H('density') },
    }, params, setParam);
    const g = 'DE', nat = Object.fromEntries(Object.keys(R.births[g]).map((y) => [y, (R.births[g][y] - R.deaths[g][y]) / 1000])), th = (v) => `${v < 0 ? '−' : ''}${fmt.num(Math.abs(v))}K`;
    const gr = chartGrid([
      chart('Why the population changes, a year', ES, th, [line('Births minus deaths', yp(nat), C.s1, { type: 'bar', stack: true }), line('Net migration', yp(R.migration[g], 1e-3), C.accent, { type: 'bar', stack: true })]),
      chart('Births and deaths, a year', ES, th, [line('Births', yp(R.births[g], 1e-3)), line('Deaths', yp(R.deaths[g], 1e-3), C.ref)]),
    ], undefined);
    root.append(...section('Germany as a whole', 'More people have died than been born in every year shown, so any growth has come from people moving to Germany.', gr.node), note(CENSUS));
  } else if (sub === 'age') {
    stateMap(root, R, {
      med: { label: 'Median age', short: 'Median age', f: D1, src: ES, about: 'Half of people are older than this and half are younger.', hist: H('medage', 0) },
      old: { label: 'Aged 65 and over, % of people', short: '65 and over', f: P1, src: ES, about: 'Share of residents aged 65 or more, on 1 January.', hist: H('old', 0) },
      young: { label: 'Under 15, % of people', short: 'Under 15', f: P1, src: ES, about: 'Share of residents under 15, on 1 January.', hist: H('young', 0) },
      births: { label: 'Births per 1,000 people', short: 'Births', f: D1, src: ES, about: 'Live births in the year for every 1,000 residents.', hist: H('birthrate') },
      fert: { label: 'Children per woman', short: 'Children', f: D2, cd: 2, src: ES, about: 'Children a woman would have over her life at the birth rates of that year.', hist: H('fertility') },
      lifef: { label: 'Life expectancy at birth, women', short: 'Life, women', f: D1, src: ES, about: 'Years a girl born that year would live at the death rates of that year.', hist: H('lifef') },
      lifem: { label: 'Life expectancy at birth, men', short: 'Life, men', f: D1, src: ES, about: 'Years a boy born that year would live at the death rates of that year.', hist: H('lifem') },
    }, params, setParam, { extra: (c, x) => {
      const B = R.bands, ok = (y, k) => (B[c][y] ? y : k), ys = Object.keys(B[c]).sort(), y1 = ok(x.y, ys[ys.length - 1]), y0 = ok(x.b, ys[0]);
      const names = B.DE[y1].map((_, i, a) => (i === a.length - 1 ? '85+' : i ? `${i * 5}–${i * 5 + 4}` : '0–4'));
      const mix = (k, y) => { const v = B[k][y], t = v.reduce((a, b) => a + b, 0); return Object.fromEntries(names.map((n, i) => [n, (v[i] / t) * 100])); };
      const two = (title, sr) => { const p = panel(title, ES, { cls: 'span-all', chartCls: 'tall' }); p.head.after(legend(sr.map((s) => ({ name: s.name, color: s.color, box: true })))); requestAnimationFrame(() => barChart(p.body, { cats: names, series: sr, yFmt: P1, label: title })); return p.node; };
      return panels(1, y0 !== y1 ? two(`${R.names[c]}: share of people by age, ${y0} and ${y1}`, [{ name: y0, color: C.ref, values: mix(c, y0) }, { name: y1, color: C.s1, values: mix(c, y1) }]) : null,
        two(`${R.names[c]} against Germany, share of people by age, ${y1}`, [{ name: R.names[c], color: C.accent, values: mix(c, y1) }, { name: 'Germany', color: C.ref, values: mix('DE', y1) }]));
    } });
  } else if (sub === 'income') {
    stateMap(root, R, {
      income: { label: 'Disposable household income per person', short: 'Income', f: ek, src: ES, change: 'pct', about: 'What households have left to spend or save after tax and benefits, divided by everyone who lives there. Not adjusted for inflation.', hist: H('income') },
      gdp: { label: 'GDP per person', short: 'GDP', f: ek, src: ES, change: 'pct', about: 'Output divided by residents, not adjusted for inflation. The city states are lifted by people who work there but live in a neighbouring state.', hist: H('gdphead') },
      emp: { label: 'Employment rate, ages 20 to 64', short: 'Employed', f: P1, src: LFS, about: 'Share of people aged 20 to 64 with a job.', hist: H('emprate') },
      unemp: { label: 'Unemployment rate', short: 'Unemployment', f: P1, bad: true, src: LFS, about: 'People without a job who are looking for one, as a share of everyone working or looking, ages 15 to 74. Bremen and Saarland have no figure for 2020. This is the international measure, which is lower than Germany\'s own count of registered jobseekers.', hist: H('unemp') },
      low: { label: 'People at risk of poverty', short: 'Low income', f: P1, bad: true, src: `${ES}, income and living conditions survey`, about: 'Share of people in households with less than 60% of the middle German income, after tax and benefits. A household can be below this line without being in hardship.', hist: H('lowincome') },
    }, params, setParam);
    root.append(note('Low income by state starts in 2021, when the survey was widened. The surveys ask a sample of households, so small moves from year to year, above all in Bremen and Saarland, can be chance.'));
  } else if (sub === 'education') {
    stateMap(root, R, {
      deg: { label: 'Degree or advanced vocational qualification, % of ages 25 to 64', short: 'Degree level', f: P1, src: LFS, about: 'Share of people aged 25 to 64 with a university degree or an advanced vocational qualification, such as a master craftsperson. Germany\'s apprenticeships count at the level below, so a lower share does not mean fewer trained people.', hist: H('degree') },
      left: { label: 'Early leavers from education, % of ages 18 to 24', short: 'Early leavers', f: P1, bad: true, src: LFS, about: 'Share of people aged 18 to 24 with at most a lower secondary education who are no longer in school or training.', least: 13, hist: H('leavers') },
      neet: { label: 'Neither working nor studying, % of ages 18 to 24', short: 'Not in work or study', f: P1, bad: true, src: LFS, about: 'Share of people aged 18 to 24 who are not in a job, in school or in training.', least: 13, hist: H('neet') },
      rd: { label: 'Research and development, % of GDP', short: 'Research', f: P1, cd: 1, src: ES, about: 'Spending on research and development by companies, universities and the state, divided by GDP.', hist: H('research') },
    }, params, setParam);
    root.append(note('Eurostat leaves out figures that rest on too few answers, so the smallest states have gaps for early leavers and for young adults not in work or study.'));
  } else jobsView(root, R, params, setParam);
} };

function jobsView(root, R, params, setParam) {
  const J = R.jobs, ys = Object.keys(J.DE).sort(), keys = Object.keys(JOBS), keep = {}, src = `${ES}, regional accounts`;
  const tot = (c, y) => keys.reduce((a, k) => a + (J[c][y][k] || 0), 0), sh = (c, k, y) => ((J[c][y][k] || 0) / tot(c, y)) * 100;
  const topOf = (c, y) => keys.slice().sort((a, b) => J[c][y][b] - J[c][y][a])[0], jobs = (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}M` : `${v.toFixed(v < 10 ? 1 : 0)}K`);
  let ind = keys.includes(params.get('ind')) ? params.get('ind') : 'C';
  const box = h('div');
  root.append(controls(control('Industry', select(keys.map((k) => [k, JOBS[k]]), ind, (v) => { ind = v; setParam('ind', v === 'C' ? null : v); draw(); }, 'Industry'))), box);
  const draw = () => {
    box.replaceChildren();
    stateMap(box, R, { share: { label: `${JOBS[ind]}: share of jobs`, short: 'Share of jobs', f: P1, src, about: 'Jobs in this industry as a share of all jobs there, including the self-employed.', hist: (c) => ys.filter((y) => J[c][y]).map((y) => [Date.UTC(+y, 6, 1), sh(c, ind, y)]) } }, params, setParam, { keep, extra: (c, x) => {
      const p = panel(`${R.names[c]}: how the mix of jobs changed, ${x.b} to ${x.y}`, src, { cls: 'span-all' });
      p.body.classList.remove('chart');
      const rows = keys.map((k) => ({ n: JOBS[k], j: J[c][x.y][k], j0: J[c][x.b][k], s: sh(c, k, x.y), s0: sh(c, k, x.b), d: sh(c, k, x.y) - sh('DE', k, x.y) })).sort((a, b) => b.j - a.j);
      const ud = (f) => (r) => (f(r) >= 0 ? 'up' : 'down');
      p.body.append(table([{ label: 'Industry', get: (r) => r.n }, { label: `Jobs, ${x.b}`, num: true, get: (r) => jobs(r.j0) }, { label: `Jobs, ${x.y}`, num: true, get: (r) => jobs(r.j) }, { label: 'Change', num: true, tone: ud((r) => r.j - r.j0), get: (r) => sg((r.j / r.j0 - 1) * 100, 0) },
        { label: `Share, ${x.b}`, num: true, get: (r) => P1(r.s0) }, { label: `Share, ${x.y}`, num: true, get: (r) => P1(r.s) }, { label: 'Change in share', num: true, tone: ud((r) => r.s - r.s0), get: (r) => sg(r.s - r.s0, 1, ' pts') }, { label: `Against Germany, ${x.y}`, num: true, tone: ud((r) => r.d), get: (r) => sg(r.d, 1, ' pts') }], rows));
      const top = panel(`Where factories employ the largest share, ${x.y}`, src, { cls: 'span-all' });
      top.body.classList.remove('chart');
      const by = ['DE', ...CODES.slice().sort((a, b) => sh(b, 'C', x.y) - sh(a, 'C', x.y))];
      top.body.append(table([{ label: 'State', get: (k) => R.names[k] }, { label: `Factory jobs, ${x.y}`, num: true, get: (k) => jobs(J[k][x.y].C) }, { label: `Share, ${x.b}`, num: true, get: (k) => P1(sh(k, 'C', x.b)) }, { label: `Share, ${x.y}`, num: true, get: (k) => P1(sh(k, 'C', x.y)) }, { label: 'Largest employer', get: (k) => `${JOBS[topOf(k, x.y)]} (${P1(sh(k, topOf(k, x.y), x.y))})` }], by));
      return panels(1, p.node, top.node);
    } });
  };
  draw();
}

// ---------------------------------------------------------------- States
export const destates = { SUBS: [['gdp', 'Share of German GDP'], ['eastwest', 'East and west'], ['finances', 'State finances']], async render(root, params, { setParam, sub, isCurrent }) {
  const intro = { gdp: 'How German output is spread across the 16 states, and how each one\'s share has moved.', eastwest: 'How output, income, work and population compare between the states of the former East and West Germany since 2000.', finances: 'What each state collects and owes, and how the richer states top up the poorer ones.' }[sub];
  let R;
  try { R = await withMap(); } catch (e) { root.append(viewHead('States', intro), failed('State data', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('States', intro));
  if (sub === 'eastwest') return eastWest(root, R);
  if (sub === 'finances') return stateBooks(root, R, params, setParam);
  const G = R.gdp, share = (c) => yp(Object.fromEntries(Object.entries(G[c]).map(([y, v]) => [y, (v / G.DE[y]) * 100])));
  stateMap(root, R, {
    share: { label: 'Share of German GDP', short: 'Share', f: P1, cd: 2, src: ES, noUK: true, about: 'Each state\'s part of German output, before inflation.', hist: share },
    size: { label: 'GDP, € billion', short: 'Size', f: ebn, src: ES, noUK: true, change: 'pct', about: 'What each state produced in the year, before inflation.', hist: (c) => yp(G[c], 1e-3) },
    grow: { label: 'Real GDP growth in the year', short: 'Real growth', f: P1, src: ES, about: 'Change in output on the year before, after inflation.', hist: (c) => yp(R.growth[c]) },
    invest: { label: 'Investment, % of GDP', short: 'Investment', f: P1, src: ES, about: 'Spending on buildings, machines, software and research, by companies, households and the state, divided by GDP.', hist: (c) => yp(R.investshare[c]) },
    nights: { label: 'Nights in hotels and other lodgings, per resident', short: 'Tourism', f: D1, src: ES, change: 'pct', about: 'Nights spent by visitors in hotels, holiday homes and campsites, for every resident.', hist: (c) => yp(R.nights[c], 1e-3) },
  }, params, setParam);
} };

function eastWest(root, R) {
  const S = R.sides, tri = (k, f = 1, m = 6) => [line('East', yp(S.east[k], f, m), C.accent), line('West', yp(S.west[k], f, m), C.s1), line('Berlin', yp(S.berlin[k], f, m), C.ref)];
  const ratio = (k) => yp(Object.fromEntries(Object.entries(S.east[k]).filter(([y]) => S.west[k][y]).map(([y, v]) => [y, (v / S.west[k][y]) * 100])));
  const idx = (s) => { const b = S[s].population['2000']; return yp(S[s].population, 100 / b, 0); };
  const rows = [['GDP per person', 'gdphead', ek], ['Disposable income per person', 'income', ek], ['Unemployment rate', 'unemp', P1], ['Aged 65 and over', 'old', P1], ['Population', 'population', (v) => `${(v / 1e6).toFixed(1)}M`]];
  const p = panel('Then and now', ES, { cls: 'span-all' });
  p.body.classList.remove('chart');
  const y0 = (k) => Object.keys(S.east[k]).sort()[0], y1 = (k) => lastY(S.east[k]);
  p.body.append(table([{ label: '', get: (r) => r[0] }, { label: 'First year', get: (r) => y0(r[1]) }, { label: 'East', num: true, get: (r) => r[2](S.east[r[1]][y0(r[1])]) }, { label: 'West', num: true, get: (r) => r[2](S.west[r[1]][y0(r[1])]) },
    { label: 'Latest year', get: (r) => y1(r[1]) }, { label: 'East', num: true, get: (r) => r[2](S.east[r[1]][y1(r[1])]) }, { label: 'West', num: true, get: (r) => r[2](S.west[r[1]][y1(r[1])]) }], rows));
  root.append(panels(1, p.node));
  const a = chartGrid([
    chart('East as a share of the west, per person', ES, pct(0), [line('GDP', ratio('gdphead'), C.accent), line('Disposable income', ratio('income'), C.s1)], { span: true }),
    chart('GDP per person', ES, (v) => ek(v), tri('gdphead')), chart('Disposable income per person', ES, (v) => ek(v), tri('income')),
  ], undefined);
  const b = chartGrid([
    chart('Unemployment rate', LFS, P1, tri('unemp'), { zero: true }), chart('Population, 2000 = 100', ES, (v) => v.toFixed(0), [line('East', idx('east'), C.accent), line('West', idx('west'), C.s1), line('Berlin', idx('berlin'), C.ref)]),
    chart('Aged 65 and over, % of people', ES, P1, tri('old', 1, 0)), chart('Net migration, per 1,000 people', ES, D1, tri('migrate'), { zero: true }),
  ], undefined);
  root.append(...section('Output and income', 'Before inflation. Taxes, pensions and benefits narrow the gap in income below the gap in output.', a.node), ...section('Work and people', 'Many people, often the young, left the east after reunification in 1990.', b.node),
    note(`East means Brandenburg, Mecklenburg-Western Pomerania, Saxony, Saxony-Anhalt and Thuringia. West means the ten states that made up West Germany. Berlin was divided until 1990 and is shown on its own. Calculated here from the state figures: GDP is added up and divided by residents, income is weighted by residents and unemployment by the workforce. Prices are lower in much of the east, which these figures do not adjust for. ${CENSUS}`));
}

function stateBooks(root, R, params, setParam) {
  const DS = 'Federal Statistical Office, via DBnomics', q = (k) => (c) => (R[k][c] || []).map(([d, v]) => [T(d), v]), qn = (t) => fmt.quarter(t);
  const e0 = (v) => `€${fmt.num(v)}`, es = (v) => `${v < 0 ? '−' : v > 0 ? '+' : ''}\u2060€${fmt.num(Math.abs(v))}`, yq = lastY(R.equalise.DE2), paid = CODES.filter((c) => R.equalise[c][yq] < 0).sort((a, b) => R.equalise[a][yq] - R.equalise[b][yq]);
  const sum = paid.reduce((a, c) => a - R.equalise[c][yq], 0), names = paid.map((c) => R.names[c]);
  root.querySelector('.view-head p')?.append(` In ${yq}, ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} paid in €${sum.toFixed(1)} billion between them.`);
  stateMap(root, R, {
    equal: { label: 'Equalisation between the states, per resident', short: 'Equalisation', f: es, cf: es, src: DS, noUK: true, about: 'What a state receives (plus) or gives up (minus) when tax revenue is evened out between richer and poorer states, for every resident. The aim is that people can expect similar public services everywhere. Since 2020 this is done through the way value added tax is shared out.', hist: (c) => yp(R.equalisehead[c]) },
    tax: { label: 'Tax revenue of the state and its towns, per resident', short: 'Taxes', f: e0, src: DS, noUK: true, change: 'pct', about: 'Taxes that end up with the state and its towns and districts, after equalisation, for every resident. Not adjusted for inflation.', hist: (c) => yp(R.taxhead[c]) },
    debt: { label: 'Debt of the state and its towns, per resident', short: 'Debt', f: e0, bad: true, src: DS, noUK: true, change: 'pct', per: qn, freq: 'q', about: 'What the state and its towns and districts owe to banks, investors and other lenders, for every resident. Berlin, Hamburg and Bremen are states and cities at once.', hist: q('debthead') },
    debtgdp: { label: 'Debt of the state and its towns, % of its GDP', short: 'Debt to GDP', f: P1, bad: true, src: `${DS}, and Eurostat`, noUK: true, about: 'The same debt at the end of the year, divided by the state\'s output in that year. Calculated here.', hist: (c) => yp(R.debtgdp[c], 1, 11) },
  }, params, setParam);
  const B = R.books, bn = (v) => ebn(v), y = lastY(B.exp);
  const g = chartGrid([
    chart('What the states collect and spend, a year', BB, bn, [line('Revenue', yp(B.rev)), line('Spending', yp(B.exp), C.accent)], { span: true }),
    chart('Surplus or deficit, a year', BB, bn, [line('Balance', yp(B.bal), C.s1, { type: 'bar' })]), chart('State debt', `${BB}, EU definition`, (v) => big(v), [line('Debt', yp(B.debt), C.s1)], { zero: true }),
    chart('State debt, % of GDP', `${BB}, EU definition`, pct(0), [line('Debt', yp(B.debtpct), C.s1)], { zero: true }),
  ], undefined);
  root.append(...section('All 16 states together', `In ${y} the states collected ${big(B.rev[y])} and spent ${big(B.exp[y])}, ${B.bal[y] < 0 ? `a deficit of ${ebn(-B.bal[y])}` : `a surplus of ${ebn(B.bal[y])}`}.`, g.node),
    note('Most large taxes, such as income tax and value added tax, are shared between the federal government, the states and the towns. The budget figures count the states\' core budgets; debt follows the European Union definition, which also counts some bodies outside them.'));
}
