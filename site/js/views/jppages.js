// Japan: the pages about the 47 prefectures and the people in them.
// Data: site/data/jp_places.json and jp.json from scripts/jp.py and jp_site.py (Statistics Bureau and the National Institute of Population and Social Security Research); outlines in jp_map.json.
import { h, legend } from '../charts.js';
import { load, S, T, rolling, combine, fmt, last } from '../data.js';
import { viewHead, section, failed, panel, panels, note, control, select, table, readingCell } from '../ui.js';
import { controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';
import { explorerFor, sg } from './regions.js';

const SB = 'Statistics Bureau of Japan', CENSUS = 'Statistics Bureau of Japan, population census', MH = 'Ministry of Health, Labour and Welfare, via the Statistics Bureau', IP = 'National Institute of Population and Social Security Research, 2023 projection', CO = 'Cabinet Office, prefectural accounts', ED = 'Ministry of Education, via the Statistics Bureau';
const pct = (d) => (v) => `${v < 0 && +v.toFixed(d) !== 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const P1 = pct(1), P2 = pct(2), D1 = (v) => v.toFixed(1), D2 = (v) => v.toFixed(2), YM = (v) => `¥${v.toFixed(2)}M`;
const M0 = (v) => `${v.toFixed(0)}M`, K0 = (v) => `${v < 0 ? '−' : ''}${fmt.num(Math.abs(v))}K`, people = (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)}M` : `${v.toFixed(v < 10 ? 1 : 0)}K`);
const line = (name, points, color = C.s1, more = {}) => ({ name, color, points, ...more });
const chart = (title, src, freq, yFmt, series, more = {}) => ({ title, src, freq, yFmt, series, legend: series.length > 1, ...more });
const yp = (o, k = 1) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y, 0, 1), o[y] * k]);
const pts = (rows, k = 1) => (rows || []).map(([d, v]) => [T(d), v * k]);
const bySum = (p) => { const o = {}; for (const [t, v] of p) (o[new Date(t).getUTCFullYear()] ||= []).push(v); return Object.entries(o).filter(([, a]) => a.length === 12).map(([y, a]) => [Date.UTC(+y, 0, 1), a.reduce((x, z) => x + z, 0)]); };

// the grid only sets the order here; the map is drawn from outlines
const CODES = Array.from({ length: 47 }, (_, i) => String(i + 1).padStart(2, '0'));
const NAMES = 'Hokkaido Aomori Iwate Miyagi Akita Yamagata Fukushima Ibaraki Tochigi Gunma Saitama Chiba Tokyo Kanagawa Niigata Toyama Ishikawa Fukui Yamanashi Nagano Gifu Shizuoka Aichi Mie Shiga Kyoto Osaka Hyogo Nara Wakayama Tottori Shimane Okayama Hiroshima Yamaguchi Tokushima Kagawa Ehime Kochi Fukuoka Saga Nagasaki Kumamoto Oita Miyazaki Kagoshima Okinawa'.split(' ');
const SHORT = Object.fromEntries(CODES.map((c, i) => [c, NAMES[i]]));
const link = (url, t) => h('a', { href: url, target: '_blank', rel: 'noopener' }, t);
const prefMap = explorerFor({ grid: Object.fromEntries(CODES.map((c, i) => [`p${c}`, [i % 8, Math.floor(i / 8)]])), short: Object.fromEntries(CODES.map((c) => [`p${c}`, SHORT[c]])), all: 'JP', whole: 'Japan', first: 'p13', unit: 'Prefecture', units: 'prefecture', cls: 'jp-map', least: 40, scroll: true, plain: true,
  geo: { at: {}, dots: [], tags: [], roomy: [], note: ['Hold the pointer over a prefecture for its name and figure. The one you select is outlined in orange. Okinawa is the chain of islands at the bottom left. Outlines: ', link('https://mapsvg.com/maps/japan', 'MapSVG'), ' via ', link('https://github.com/VictorCazanave/svg-maps', 'svg-maps'), ', CC BY 4.0. They are for reading the data, not for boundaries.'] } });
const key = (c) => c.replace('p', '');
const JOB = { shops: 'Shops and wholesalers', factories: 'Factories', health: 'Health and care', building: 'Construction', other: 'Other services', transport: 'Transport and post', hotels: 'Hotels and restaurants', education: 'Education', professional: 'Research and professional services', public: 'Public administration', personal: 'Personal services and leisure', info: 'Information and communication', farm: 'Farming and forestry', finance: 'Finance and insurance', estate: 'Real estate and leasing', postcoop: 'Post offices and cooperatives', utilities: 'Power, gas and water', fish: 'Fishing', mining: 'Mining' };

const AHEAD = { x1: Date.UTC(2070, 0, 1) };
const SUBS = [['population', 'Population'], ['age', 'Age and births'], ['income', 'Income and work'], ['education', 'Education'], ['industries', 'Jobs by industry']];
export const jpdemographics = { SUBS, async render(root, params, { setParam, sub, isCurrent }) {
  const intro = { population: 'How many people live in Japan and in each of its 47 prefectures, where they are moving, and what the official projection expects.', age: 'How old each prefecture is, how many babies are born and how long people live.', income: 'Income and output per person, the minimum wage, and how easy it is to find a job.',
    education: 'Who holds a degree, who goes on studying after high school, and who does it close to home.', industries: 'What people do for work in each prefecture, and where it differs from the country as a whole.' }[sub];
  let R, D;
  try { const [a, b, map] = await Promise.all([load('jp_places.json'), load('jp.json'), load('jp_map.json').catch(() => null)]); D = b; R = { ...a, names: { JP: 'Japan', ...Object.fromEntries(CODES.map((c) => [`p${c}`, a.names[c]])) }, map: map && { box: map.box, paths: Object.fromEntries(Object.entries(map.paths).map(([c, v]) => [`p${c}`, v])) } }; } catch (e) { root.append(viewHead('Demographics', intro), failed('Japan demographics', e)); return; }
  if (!isCurrent()) return;
  root.append(viewHead('Demographics', intro));
  const P = R.places, s = (id, k = 1) => S(D, id, k), F = R.future;
  const H = (k, f = 1) => (c) => yp(P[k][key(c)], f);
  const per = (a, k) => (c) => { const x = P[a][key(c)] || {}, y = P.pop[key(c)] || {}, from = Object.keys(P[a].JP)[0]; return yp(Object.fromEntries(Object.keys(x).filter((t) => y[t] && t >= from).map((t) => [t, (x[t] / y[t]) * k]))); };
  if (sub === 'population') {
    const y12 = (id) => rolling(s(id, 1e-3), 12), natural = combine(y12('BIRTHSALL'), [y12('DEATHSALL')], (a, b) => a - b), moves = y12('NETMOVE');
    const tile = (p, label, f, text) => { const b = last(p); if (!b) return readingCell({ label, value: 'n/a' }); const a = p.find(([t]) => t === Date.UTC(new Date(b[0]).getUTCFullYear() - 1, new Date(b[0]).getUTCMonth(), 1)); return readingCell({ label, value: f(b[1]), deltaText: a ? `a year earlier ${f(a[1])}` : null, when: `${text}${/ to$/.test(text) ? '' : ','} ${fmt.month(b[0])}` }); };
    prefMap(root, R, {
      pop: { label: 'Population, millions', short: 'Population', f: (v) => `${v.toFixed(2)}M`, cd: 2, src: SB, noUK: true, change: 'pct', about: 'Everyone living there on 1 October, whatever their nationality. The figure for 2025 is the first count of that year\'s census.', hist: H('pop', 1e-6) },
      growth: { label: 'Population growth in the year', short: 'Growth', f: P2, cd: 2, src: `${SB}, calculated`, about: 'Change in the number of residents since 1 October of the year before. A census corrects the running estimate, so 2020 and 2025 can carry part of an earlier year.', hist: (c) => { const p = H('pop')(c); return p.slice(1).map(([t, v], i) => [t, (v / p[i][1] - 1) * 100]); } },
      moves: { label: 'Net moves from other prefectures, % of residents', short: 'Moves', f: (v) => sg(v, 2), cd: 2, cuts: [-0.2, -0.05, 0.05, 0.2], noUK: true, src: `${SB}, resident registers`, about: 'People moving in from the rest of Japan minus people moving out to it, as a share of residents. Orange loses people to other prefectures, green gains them.', hist: H('netmove') },
      foreign: { label: 'Residents with another nationality, % of residents', short: 'Other nationality', f: P2, cd: 2, src: 'Immigration Services Agency, via the Statistics Bureau, calculated', about: 'People living in Japan on a residence permit, counted in December, as a share of everyone living there in October. A few are not assigned to any prefecture and are only in the figure for Japan.', hist: per('foreign', 100) },
      density: { label: 'People per square kilometre of habitable land', short: 'Density', f: (v) => fmt.num(v), cd: 0, src: SB, change: 'pct', about: 'People divided by land that is neither forest nor lake. About two thirds of Japan is forest, so the usual figure for all land hides how close together people live.', hist: H('density') },
    }, params, setParam);
    const all = yp(P.pop.JP, 1e-6), births = bySum(s('BIRTHSALL', 1e-3)), deaths = bySum(s('DEATHSALL', 1e-3)), from = (o, k, y) => yp(o, k).filter(([t]) => t >= Date.UTC(y, 0, 1));
    const b1 = last(births), b2 = b1 && F.BIRTHS[new Date(b1[0]).getUTCFullYear()];
    const now = last(all), then = F.PEOPLE['2070'] / 1000, gone = (1 - then / now[1]) * 100;
    root.append(...section('Japan as a whole', 'More people die than are born each year. People moving to Japan make up part of the difference.',
      panels(4, tile(s('POP'), 'People in Japan', (v) => `${v.toFixed(2)}M`, 'all residents'), tile(s('POPJP', 1e-6), 'Japanese citizens', (v) => `${v.toFixed(2)}M`, 'in Japan'), tile(natural, 'Births minus deaths', K0, '12 months to'), tile(moves, 'Net migration', K0, '12 months to')), h('div', { style: 'height:var(--space-md)' }),
      chartGrid([
        chart('Why the population changes, 12 months to each month', SB, 'm', K0, [line('Births minus deaths', natural), line('Net migration', moves, C.accent)], { zero: true }),
        chart('Residents with another nationality', 'Immigration Services Agency, via the Statistics Bureau', 'y', (v) => `${v.toFixed(1)}M`, [line('Residents with another nationality', s('FOREIGNRES', 1e-6), C.accent)]),
      ], undefined).node),
    ...section('The road to 2070', `The government's population institute expects ${then.toFixed(0)} million people in 2070, ${gone.toFixed(0)}% fewer than in ${new Date(now[0]).getUTCFullYear()}. This is its middle case. It assumes that by 2040 about 164,000 more people a year move to Japan than leave.`,
      chartGrid([
        chart('Population: counted and projected', `${SB}; ${IP}`, 'y', M0, [line('Counted', all.filter(([t]) => t >= Date.UTC(1950, 0, 1))), line('Projected', from(F.PEOPLE, 1e-3, 2020), C.accent, { dash: true })], AHEAD),
        chart('Births and deaths: recorded and projected', `${SB}; ${IP}`, 'y', K0, [line('Births', births), line('Births, projected', from(F.BIRTHS, 1, 2021), C.s1, { dash: true }), line('Deaths', deaths, C.ref), line('Deaths, projected', from(F.DEATHS, 1, 2021), C.ref, { dash: true })], AHEAD),
      ], undefined).node),
    note(b1 && b2 ? `Births have run below the middle case. In ${new Date(b1[0]).getUTCFullYear()} there were ${fmt.num(b1[1])} thousand, and it had expected ${fmt.num(b2)} thousand. Births and deaths here include people of every nationality; the figures most often quoted in the news count Japanese citizens only and are lower.` : ''));
  } else if (sub === 'age') {
    prefMap(root, R, {
      old: { label: 'Aged 65 and over, % of people', short: '65 and over', f: P1, src: SB, about: 'Share of residents aged 65 or more, on 1 October.', hist: H('old') },
      young: { label: 'Under 15, % of people', short: 'Under 15', f: P1, src: SB, about: 'Share of residents under 15, on 1 October.', hist: H('young') },
      median: { label: 'Median age', short: 'Median age', f: D1, src: CENSUS, about: 'Half of people are older than this and half are younger. Published for census years.', hist: H('median') },
      fert: { label: 'Children per woman', short: 'Children', f: D2, cd: 2, src: MH, about: 'Children a woman would have over her life at the birth rates of that year.', hist: H('fertility') },
      births: { label: 'Births per 1,000 people', short: 'Births', f: D1, src: `${MH}, calculated`, about: 'Babies born to Japanese citizens in the year for every 1,000 residents.', hist: per('births', 1000) },
      deaths: { label: 'Deaths per 1,000 people', short: 'Deaths', f: D1, src: `${MH}, calculated`, about: 'Deaths of Japanese citizens in the year for every 1,000 residents. An older population has more, however healthy it is.', hist: per('deaths', 1000) },
      lifef: { label: 'Life expectancy at birth, women', short: 'Life, women', f: D1, src: MH, about: 'Years a girl born that year would live at the death rates of that year. Worked out by prefecture every five years.', hist: H('lifef') },
      lifem: { label: 'Life expectancy at birth, men', short: 'Life, men', f: D1, src: MH, about: 'Years a boy born that year would live at the death rates of that year. Worked out by prefecture every five years.', hist: H('lifem') },
      alone: { label: 'People living alone, % of households', short: 'Living alone', f: P1, src: CENSUS, about: 'Share of private households with one person in them, at each census.', hist: H('alone') },
    }, params, setParam, { extra: (c, x) => {
      const A = R.ages, k = key(c), ys = Object.keys(A.JP).sort(), near = (y) => ys.filter((z) => +z <= +y).pop() || ys[0], y1 = near(x.y), y0 = near(x.b) === y1 ? ys[Math.max(0, ys.indexOf(y1) - 4)] : near(x.b);
      const names = A.JP[y1].map((_, i) => `${i * 5}–${i * 5 + 4}`), mix = (p, y) => { const v = A[p][y], t = v.reduce((a, b) => a + b, 0); return Object.fromEntries(names.map((n, i) => [n, (v[i] / t) * 100])); };
      const two = (title, sr) => { const p = panel(title, CENSUS, { cls: 'span-all', chartCls: 'tall' }); p.head.after(legend(sr.map((q) => ({ name: q.name, color: q.color, box: true })))); requestAnimationFrame(() => barChart(p.body, { cats: names, series: sr, yFmt: P1, label: title })); return p.node; };
      return panels(1, two(`${R.names[c]}: share of people by age, ${y0} and ${y1}`, [{ name: y0, color: C.ref, values: mix(k, y0) }, { name: y1, color: C.s1, values: mix(k, y1) }]),
        two(`${R.names[c]} against Japan, share of people by age, ${y1}`, [{ name: R.names[c], color: C.accent, values: mix(k, y1) }, { name: 'Japan', color: C.ref, values: mix('JP', y1) }]));
    } });
    const share = (k) => yp(Object.fromEntries(Object.keys(F.PEOPLE).map((y) => [y, (F[k][y] / F.PEOPLE[y]) * 100])));
    const ratio = [...yp(Object.fromEntries(Object.keys(P.old.JP).filter((y) => P.young.JP[y] != null).map((y) => [y, (100 - P.old.JP[y] - P.young.JP[y]) / P.old.JP[y]])))], ahead = yp(Object.fromEntries(Object.keys(F.OLD).map((y) => [y, F.WORKING[y] / F.OLD[y]])));
    root.append(...section('Japan as a whole', `In ${new Date(ratio[0][0]).getUTCFullYear()} there were ${ratio[0][1].toFixed(1)} people of working age for each person aged 65 or more. Now there are ${last(ratio)[1].toFixed(1)}. Many people over 65 work, so this counts ages, not workers.`, chartGrid([
      chart('Share of people under 15 and over 65', `${SB}; ${IP}`, 'y', P1, [line('65 and over', yp(P.old.JP), C.accent), line('65 and over, projected', share('OLD'), C.accent, { dash: true }), line('Under 15', yp(P.young.JP)), line('Under 15, projected', share('YOUNG'), C.s1, { dash: true })], { span: true, ...AHEAD }),
      chart('People aged 15 to 64 for each person aged 65 or more', `${SB}; ${IP}; calculated`, 'y', D1, [line('Counted', ratio), line('Projected', ahead, C.accent, { dash: true })], { zero: true, ...AHEAD }),
      chart('Children per woman', MH, 'y', D2, [line('Children per woman', s('TFR'))]),
      chart('Marriages a year', MH, 'y', K0, [line('Marriages', s('MARRIAGES', 1e-3))]),
      chart('Life expectancy at birth', MH, 'y', D1, [line('Women', s('LIFEF'), C.accent), line('Men', s('LIFEM'))]),
      chart('Households of one person', CENSUS, 'y', (v) => `${v.toFixed(0)}M`, [line('All ages', s('ALONE', 1e-6)), line('Aged 65 and over', s('OLDALONE', 1e-6), C.accent)], { zero: true }),
    ], undefined).node), note('Ages from the census leave out people of 100 and over and those whose age is not known, about 3.4 million in 2025. Life expectancy comes from the full tables that are published every five years. Births, deaths and marriages count Japanese citizens.'));
  } else if (sub === 'income') {
    prefMap(root, R, {
      income: { label: 'Income per person', short: 'Income', f: YM, cd: 2, src: CO, change: 'pct', about: 'Pay, property income and company profits earned by everyone and every firm based there, divided by residents, in years that start in April. It is not what a household takes home. Not adjusted for inflation.', hist: H('income', 1e-3) },
      gdp: { label: 'Output per person', short: 'Output', f: YM, cd: 2, src: `${CO}, calculated`, change: 'pct', about: 'What is produced there in years that start in April, divided by residents, not adjusted for inflation. Tokyo and Osaka are lifted by people who work there but live in a neighbouring prefecture.', hist: per('gdp', 1) },
      wage: { label: 'Minimum wage, yen an hour', short: 'Minimum wage', f: (v) => `¥${fmt.num(v)}`, src: 'Ministry of Health, Labour and Welfare, via the Statistics Bureau', change: 'pct', about: 'The lowest hourly pay the law allows. Each prefecture sets its own every autumn, and the figure for Japan is an average weighted by workers.', hist: H('minwage') },
      jobs: { label: 'Jobs open for each person looking', short: 'Jobs open', f: D2, cd: 2, src: 'Ministry of Health, Labour and Welfare, via the Statistics Bureau', about: 'Openings at public job centres divided by the people registered there. It counts where the opening is filed, so head offices lift Tokyo and lower its neighbours.', hist: H('jobsper') },
      unemp: { label: 'Unemployment rate, census', short: 'Unemployment', f: P1, bad: true, src: CENSUS, about: 'People without a job who are looking for one, as a share of everyone working or looking, at each census. The census asks differently from the monthly survey and gives a higher rate.', hist: H('unemp') },
    }, params, setParam);
    root.append(note('Accounts by prefecture take about three years to appear, so income and output end earlier than the other figures.'));
  } else if (sub === 'education') {
    prefMap(root, R, {
      onward: { label: 'Going on to university or junior college, % of high school leavers', short: 'Studying on', f: P1, src: ED, about: 'Share of people finishing high school who go straight on to a university or a two-year junior college. Vocational schools, which take many of the others, are not in it.', hist: H('onward') },
      stay: { label: 'Studying in the home prefecture, % of new students', short: 'Staying near home', f: P1, noUK: true, src: ED, about: 'Of high school leavers starting at a university or college, the share who do so in the prefecture where they went to school.', hist: H('stay') },
      degree: { label: 'University degree, % of adults', short: 'Degree', f: P1, src: CENSUS, about: 'Share of people aged 15 and over who have finished their schooling and hold a university or postgraduate degree. The census asks this every ten years.', hist: H('degree') },
    }, params, setParam);
    root.append(...section('Japan as a whole', 'The number of students has held up while the number of young people has fallen, because more of them go on to university.', chartGrid([chart('University students', ED, 'y', (v) => `${v.toFixed(1)}M`, [line('Students, with postgraduates', s('STUDENTS', 1e-6))], { zero: true }),
      chart('People aged 15 to 19, at each census', CENSUS, 'y', (v) => `${v.toFixed(0)}M`, [line('Aged 15 to 19', yp(Object.fromEntries(Object.entries(R.ages.JP).map(([y, v]) => [y, v[3] / 1000]))))], { zero: true })], undefined).node));
  } else jobsView(root, R, params, setParam);
} };

function jobsView(root, R, params, setParam) {
  const J = R.jobs, ys = Object.keys(J.JP).sort(), at = Object.fromEntries(R.jobkeys.map((k, i) => [k, i])), keys = Object.keys(JOB), keep = {}, src = CENSUS;
  const v = (c, k, y) => J[key(c)][y][at[k]], tot = (c, y) => J[key(c)][y].reduce((a, b) => a + b, 0), sh = (c, k, y) => (v(c, k, y) / tot(c, y)) * 100;
  const topOf = (c, y) => keys.slice().sort((a, b) => v(c, b, y) - v(c, a, y))[0];
  let ind = keys.includes(params.get('ind')) ? params.get('ind') : 'factories';
  const box = h('div');
  root.append(controls(control('Industry', select(keys.map((k) => [k, JOB[k]]), ind, (x) => { ind = x; setParam('ind', x === 'factories' ? null : x); draw(); }, 'Industry'))), box);
  const draw = () => {
    box.replaceChildren();
    prefMap(box, R, { share: { label: `${JOB[ind]}: share of people in work`, short: 'Share of jobs', f: P1, src, about: 'People whose main job is in this industry, as a share of everyone in work whose industry is known, by where they live.', hist: (c) => ys.map((y) => [Date.UTC(+y, 0, 1), sh(c, ind, y)]) } }, params, setParam, { keep, extra: (c, x) => {
      const p = panel(`${R.names[c]}: how the mix of jobs changed, ${x.b} to ${x.y}`, src, { cls: 'span-all' });
      p.body.classList.remove('chart');
      const rows = keys.map((k) => ({ n: JOB[k], j: v(c, k, x.y), j0: v(c, k, x.b), s: sh(c, k, x.y), s0: sh(c, k, x.b), d: sh(c, k, x.y) - sh('JP', k, x.y) })).sort((a, b) => b.j - a.j);
      p.body.append(table([{ label: 'Industry', get: (r) => r.n }, { label: `People, ${x.b}`, num: true, get: (r) => people(r.j0) }, { label: `People, ${x.y}`, num: true, get: (r) => people(r.j) }, { label: 'Change', num: true, get: (r) => (r.j0 >= 0.3 ? sg((r.j / r.j0 - 1) * 100, 0) : 'n/a') },
        { label: `Share, ${x.b}`, num: true, get: (r) => P1(r.s0) }, { label: `Share, ${x.y}`, num: true, get: (r) => P1(r.s) }, { label: 'Change in share', num: true, get: (r) => sg(r.s - r.s0, 1, ' pts') }, { label: `Against Japan, ${x.y}`, num: true, get: (r) => sg(r.d, 1, ' pts') }], rows));
      const all = Object.keys(R.names).filter((k) => k !== 'JP'), top = panel(`Where factories employ the largest share, ${x.y}`, src, { cls: 'span-all' });
      top.body.classList.remove('chart');
      top.body.append(table([{ label: 'Prefecture', get: (k) => R.names[k] }, { label: `In factories, ${x.y}`, num: true, get: (k) => people(v(k, 'factories', x.y)) }, { label: `Share, ${x.b}`, num: true, get: (k) => P1(sh(k, 'factories', x.b)) }, { label: `Share, ${x.y}`, num: true, get: (k) => P1(sh(k, 'factories', x.y)) }, { label: 'Largest employer', get: (k) => `${JOB[topOf(k, x.y)]} (${P1(sh(k, topOf(k, x.y), x.y))})` }], ['JP', ...all.sort((a, b) => sh(b, 'factories', x.y) - sh(a, 'factories', x.y))]));
      return panels(1, p.node, top.node);
    } });
  };
  draw();
  root.append(note('The census classes jobs this way since 2010 and is taken every five years. The detailed results for 2025 are not all out yet, so the newest year here is 2020, when the pandemic had closed many hotels and restaurants. People whose industry is not known are left out.'));
}
