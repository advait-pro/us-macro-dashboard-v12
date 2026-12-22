// Global trade > Transport: ships, chokepoints and ports on a map; freight rates; air cargo and freight futures.
// Data: scripts/transport.py. Baltic Exchange, CME and SGX figures are licensed, so they are named here but not shown.
import { h, legend, sparkline, timeChart, categoryChart } from '../charts.js';
import { load, fmt, T, iso, MON } from '../data.js';
import { section, panel, panels, readingCell, table, note, seg, control, select, failed } from '../ui.js';
import { controls } from './common.js';
import { chartGrid } from './grid.js';
import { barChart } from '../bars.js';
import { cover } from '../cover.js';
import { shipMap, ship, badge, icon } from '../shipmap.js';

const DAY = 864e5, KNOTS = 14; // an example sailing speed for turning miles into days
const TYPE = [['container', 'Container ships', 'var(--series-1)'], ['dry_bulk', 'Dry bulk carriers', 'var(--ind-leis)'], ['general_cargo', 'General cargo', 'var(--ind-other)'], ['roro', 'Vehicle carriers', 'var(--ind-info)'], ['tanker', 'Tankers', 'var(--color-accent)']];
const GAS = 'var(--ind-info)'; // gas lanes; PortWatch counts gas carriers as tankers
const pct = (v, d = 0) => { const s = Math.abs(v).toFixed(d); return `${+s === 0 ? '' : v > 0 ? '+' : '−'}${s}%`; };
const vs = (a, b, d = 0) => { const q = (a / b - 1) * 100; return `${Math.abs(q).toFixed(d)}% ${q >= 0 ? 'more' : 'fewer'}`; };
const n0 = (v) => fmt.num(v), usd0 = (v) => `$${fmt.num(v)}`;
const link = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener' }, text);
const day = (d) => fmt.date(T(d));
const sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
const monthName = (m) => `${MON[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;

const PARTS = [['ships', 'Ships and ports'], ['rates', 'Freight rates'], ['air', 'Air freight and futures']];
export async function transport(root, params, ctx) {
  let p = PARTS.some(([k]) => k === params.get('p')) ? params.get('p') : 'ships';
  const box = h('div');
  root.append(controls(control('Show', seg(PARTS, p, (v) => { p = v; for (const k of ['sel', 'k', 't']) ctx.setParam(k, null); ctx.setParam('p', v === 'ships' ? null : v); go(); }, 'Part of the page'))), box);
  const go = async () => {
    const b = h('div'); box.replaceChildren(b);
    try { await ({ ships, rates, air }[p])(b, params, ctx); } catch (e) { b.append(failed('Transport data', e)); throw e; }
  };
  await go();
}

// Buttons for common periods plus two dates of the reader's choice. fn(from, to) runs on every change.
function period(opts, start, fn, minD) {
  const now = Date.now(), from = h('input', { type: 'date', 'aria-label': 'From' }), to = h('input', { type: 'date', 'aria-label': 'To' });
  const st = { a: 0, b: now };
  const put = (y) => { st.a = y ? now - y * 365.25 * DAY : minD; st.b = now; from.value = iso(st.a); to.value = iso(st.b); };
  put(start);
  const sg = seg(opts, start, (y) => { put(y); fn(st.a, st.b); }, 'Period');
  const typed = () => { const a = Date.parse(from.value), b = Date.parse(to.value); if (!(a < b)) return; st.a = a; st.b = b; sg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', 'false')); fn(a, b); };
  from.addEventListener('change', typed); to.addEventListener('change', typed);
  return { nodes: [control('Period', sg), control('From', from), control('to', to)], st };
}

// ------------------------------------------------------------------ the map
// [id, name, ship type, the chokepoint that decides whether it can run, what it carries]. Routes and distances: site/data/sea-routes.json
const LANES = [
  ['ae', 'China to Europe by Suez', 'container', 1, 'Manufactured goods; the busiest long container route before the Red Sea attacks.'],
  ['ac', 'China to Europe round the Cape', 'container', 7, 'The way round when the Red Sea is unsafe.'],
  ['tp', 'China to US West Coast', 'container', 0, 'Consumer goods to Los Angeles and Long Beach.'],
  ['te', 'China to US East Coast by Panama', 'container', 2, 'Goods for New York and Savannah; limited by water levels at Panama.'],
  ['ta', 'Europe to US East Coast', 'container', 0, 'Machinery, medicines and drinks.'],
  ['gc', 'Persian Gulf to China', 'tanker', 6, 'Crude oil on very large tankers (VLCC). Benchmark: TD3C.'],
  ['ge', 'Persian Gulf to Europe', 'tanker', 6, 'Crude oil and diesel; fuel benchmark on larger product tankers: TC1 runs from the same Gulf ports to Japan.'],
  ['wc', 'West Africa to China', 'tanker', 7, 'Angolan and Nigerian crude. Benchmark: TD15.'],
  ['uc', 'US Gulf to China', 'tanker', 7, 'US crude, round Africa because the largest tankers do not fit Panama. Benchmark: TD22.'],
  ['ri', 'Baltic to India', 'tanker', 1, 'Russian crude, sold to Asia since Europe stopped buying.'],
  ['qj', 'Qatar to Japan (LNG)', 'gas', 6, 'Liquefied natural gas.'],
  ['ul', 'US Gulf to Europe (LNG)', 'gas', 0, 'Liquefied natural gas, much of it replacing Russian pipeline gas.'],
  ['up', 'US Gulf to Japan (LPG)', 'gas', 2, 'Propane and butane. Benchmark: BLPG3.'],
  ['ac2', 'Australia to China', 'dry_bulk', 15, 'Iron ore on Capesize ships. Benchmark: C5.'],
  ['bc', 'Brazil to China', 'dry_bulk', 7, 'Iron ore and soybeans. Benchmark: C3.'],
  ['ug', 'US Gulf to Japan', 'dry_bulk', 2, 'Corn and soybeans on Panamax ships.'],
  ['nc', 'East Australia to Japan', 'dry_bulk', 0, 'Coal.'],
  ['bk', 'Black Sea to Egypt', 'dry_bulk', 3, 'Wheat and corn from Ukraine and Russia.'],
];
const laneCol = (t) => (t === 'gas' ? GAS : TYPE.find(([k]) => k === t)[2]);
const laneName = (t) => ({ gas: 'LNG and LPG carriers' }[t] || TYPE.find(([k]) => k === t)[1]);
const AREAS = [['', 'Whole world'], ['ap', 'Asia and Pacific'], ['me', 'Middle East'], ['eu', 'Europe'], ['af', 'Africa'], ['na', 'North America'], ['la', 'Latin America'], ['cis', 'Russia and Central Asia']];

async function ships(root, params, { setParam, reg }) {
  const [ck, pt, un, sea] = await Promise.all([load('transport-chokes.json'), load('transport-ports.json'), load('transport-unctad.json'), load('sea-routes.json')]);
  const wk = ck.weeks, N = wk.length, PORT = Object.fromEntries(pt.ports.map((p) => [p[0], p])), hasHist = pt.n > 0;
  let ty = TYPE.some(([k]) => k === params.get('t')) ? params.get('t') : 'all', area = '', base = 52, sel = params.get('sel') || 'c6';
  const idx = () => (ty === 'all' ? [0, 1, 2, 3, 4] : [TYPE.findIndex(([k]) => k === ty)]);
  const ser = (id, f = 'n', ix = idx()) => wk.map((_, w) => { const v = ix.map((i) => ck.c[id][f][i][w]); return v.some((x) => x === null) ? null : sum(v); });
  const avg4 = (id, off = 0, f = 'n', ix) => { const s = ser(id, f, ix), a = s.slice(N - 4 - off, N - off).filter((x) => x !== null); return a.length === 4 ? sum(a) / 4 : null; };
  const all = [0, 1, 2, 3, 4];
  const chg = (id, off = base) => { const a = avg4(id), b = avg4(id, off); return a !== null && b ? (a / b - 1) * 100 : null; };
  const y19 = N - wk.findIndex((w) => w >= `2019${ck.last.slice(4)}`) - 1, y23 = N - wk.findIndex((w) => w >= `2023${ck.last.slice(4, 7)}`) - 1;
  const BASE = [[52, 'a year earlier'], [y23, 'late 2023'], [y19, 'late 2019']], baseName = () => BASE.find(([b]) => b === base)[1];
  const hz = avg4('6', 0, 'n', all), hz1 = avg4('6', 52, 'n', all), sz = avg4('1', 0, 'n', all), sz19 = avg4('1', y19, 'n', all), cg = avg4('7', 0, 'n', all), cg19 = avg4('7', y19, 'n', all), pa = avg4('2', 0, 'n', all), pa1 = avg4('2', 52, 'n', all);
  root.append(cover({ kicker: 'Global trade · Transport', title: ['Where the world\'s ', 'ships are going'], scene: 'port', seed: 5,
    sub: `${n0(hz)} cargo ships a week use the Strait of Hormuz, against ${n0(hz1)} a year ago. Suez has ${n0(sz)} and the Cape of Good Hope ${n0(cg)}.` }));


  // ---- the map
  const R = sea.lanes; for (const l of LANES) l.c = R[l[0]].c;
  const mapBox = h('div'), leg = h('div', { class: 'sm-legend' }), detail = h('div', { class: 'sm-detail' }), stamp = h('b'), names = pt.countries, byC = {};
  for (const p of pt.ports) (byC[p[2]] ||= []).push(p);
  const calls = (p, ix = idx()) => sum(ix.map((i) => p[5][i]));
  const topPorts = () => pt.ports.filter((p) => !area || reg(p[2]) === area).map((p) => [p, calls(p)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const lead = (p) => (ty !== 'all' ? ty : TYPE[p[5].indexOf(Math.max(...p[5]))][0]); // the ship type that calls most
  let touched = !!params.get('sel'), off = 0, map = null, ports = [], live = null, playing = 0; // off: weeks back from the latest
  const laneIx = (l) => TYPE.findIndex(([k]) => k === (l[2] === 'gas' ? 'tanker' : l[2]));
  const back = () => (base === 52 ? off + 52 : base); // the two older baselines are fixed dates
  const PER = 20; // one ship drawn for each twenty a week
  const flow = (l) => { if (!l[3]) return 5; const v = avg4(String(l[3]), off, 'n', [laneIx(l)]); return v === null ? 0 : Math.min(10, Math.round(v / PER)); };
  const pick = (s, fly) => { sel = s; touched = true; setParam('sel', s); find.value = ''; setPorts(); map.redraw(); drawLegend(); show(); if (fly) go(s); };
  const go = (s) => {
    const k = s[0], v = s.slice(1);
    if (k === 'c') map.goXY(...ck.c[v].xy, 7); else if (k === 'p') map.goXY(PORT[v][3], PORT[v][4], 12); else { const b = k === 'l' ? map.laneBox(v) : map.countryBox(v); if (b) map.fit(b); }
  };
  const setPorts = () => { const mine = sel[0] === 'p' ? sel.slice(1) : null, t = topPorts(); if (mine && !t.some((x) => x[0][0] === mine)) t.push([PORT[mine], calls(PORT[mine])]); ports = t.map(([p, v]) => ({ id: p[0], name: p[1], x: p[3], y: p[4], v, kind: lead(p), on: p[0] === mine })).sort((a, b) => b.on - a.on || b.v - a.v); };
  const chokes = () => Object.entries(ck.c).filter(([, c]) => c.xy).map(([i, c]) => {
    const v = avg4(i, off), b = avg4(i, back()), q = v !== null && b ? (v / b - 1) * 100 : null;
    return { id: i, name: c.name, xy: c.xy, v: v || 0, on: touched && sel === `c${i}`, main: +i <= 9, sub: `${v === null ? 'n/a' : n0(v)} a week${q === null ? '' : `, ${pct(q)}`}`, tone: q === null || Math.abs(q) < 5 ? 'flat' : q > 0 ? 'up' : 'down' };
  });
  const tip = (s) => {
    const k = s[0], v = s.slice(1);
    if (k === 'c') { const a = avg4(v, off), b = avg4(v, back()); return [ck.c[v].name, [['Ships a week', a === null ? 'n/a' : n0(a)], [`Against ${baseName()}`, a !== null && b ? pct((a / b - 1) * 100) : 'n/a'], ['Four weeks to', day(wk[N - 1 - off])]]]; }
    if (k === 'p') { const p = PORT[v]; return [`${p[1]}, ${names[p[2]]}`, [['Ship calls', n0(calls(p))], ['Mostly', TYPE.find(([x]) => x === lead(p))[1].toLowerCase()]]]; }
    if (k === 'l') { const l = LANES.find((x) => x[0] === v), n = l[3] ? avg4(String(l[3]), off, 'n', [laneIx(l)]) : null; return [l[1], [['Ships', laneName(l[2]).toLowerCase()], ['Distance', `${n0(R[v].nm)} nautical miles`], ...(l[3] ? [[`${ck.c[l[3]].name}, ${TYPE[laneIx(l)][1].toLowerCase()}`, n === null ? 'n/a' : `${n0(n)} a week`]] : [])]]; }
    return byC[v] ? [names[v], [['Ports counted', n0(byC[v].length)], ['Ship calls', n0(sum(byC[v].map((p) => calls(p))))]]] : null;
  };
  const NAV = { 0: 'Under way', 1: 'At anchor', 2: 'Not under command', 3: 'Restricted in moving', 5: 'Moored', 6: 'Aground', 7: 'Fishing', 8: 'Sailing' };
  const liveTip = (v) => [v.name || `Ship ${v.mmsi}`, [['Type', v.what], ['Speed', `${v.sog.toFixed(1)} knots`], ['Status', NAV[v.nav] || 'Not given'], ...(v.dest ? [['Heading for', v.dest]] : []), ['Signal at', new Date(v.t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })]]];

  // ---- live positions: Fintraffic's open feed, the one open source found that lets any web page read it
  const AIS = 'https://meri.digitraffic.fi/api/ais/v1/', liveNote = h('p', { class: 'note', 'aria-live': 'polite', hidden: true }); let who = null, timer = 0;
  const kindOf = (t) => (t >= 80 && t < 90 ? ['tanker', 'Tanker'] : t >= 70 && t < 80 ? ['cargo', 'Cargo ship'] : t >= 60 && t < 70 ? ['ferry', 'Passenger ship or ferry'] : ['other', t === 52 || t === 31 || t === 32 ? 'Tug' : t === 30 ? 'Fishing boat' : 'Other vessel']);
  const pull = async () => {
    const get = async (u) => { const r = await fetch(AIS + u, { signal: AbortSignal.timeout(15000), credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(r.status); return r.json(); };
    try {
      const [loc, v] = await Promise.all([get('locations'), who || get('vessels')]); who = v; const by = new Map(v.map((x) => [x.mmsi, x])), now = Date.now();
      if (!live) return;
      live = loc.features.map((f) => { const p = f.properties, m = by.get(p.mmsi), [kind, what] = kindOf(m?.shipType ?? 0); return { mmsi: p.mmsi, lo: +f.geometry.coordinates[0], la: +f.geometry.coordinates[1], sog: +p.sog || 0, cog: +p.cog, head: +p.heading, nav: p.navStat, t: +p.timestampExternal, kind, what, name: String(m?.name || '').trim(), dest: String(m?.destination || '').trim() }; }).filter((x) => now - x.t < 36e5 && Number.isFinite(x.lo) && Number.isFinite(x.la));
      map.setLive(live);
      const c = (k) => live.filter((x) => x.kind === k).length, mv = live.filter((x) => x.sog >= 0.5).length;
      liveNote.textContent = `Live: ${n0(live.length)} vessels heard from in the last hour, ${n0(mv)} of them moving; ${n0(c('cargo'))} cargo ships, ${n0(c('tanker'))} tankers, ${n0(c('ferry'))} passenger ships and ferries. Read at ${new Date(now).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} and again every minute. Ship shapes are moving, dots are stopped; between readings each ship is moved along its last course and speed. Source: Fintraffic / digitraffic.fi, licence CC BY 4.0.`;
    } catch { liveNote.textContent = live && live.length ? 'The live feed did not answer just now. Ships shown are from the last reading.' : 'The live feed is not answering. Try again in a minute.'; }
  };
  const liveBtn = h('button', { type: 'button', class: 'chip live', 'aria-pressed': 'false', onclick: () => {
    const on = !live; liveBtn.setAttribute('aria-pressed', String(on)); clearInterval(timer);
    if (!on) { live = null; map.setLive([]); liveNote.hidden = true; return; }
    live = []; liveNote.hidden = false; liveNote.textContent = 'Asking for live positions…'; map.go(22.5, 60.1, 17); pull();
    timer = setInterval(() => { if (!mapBox.isConnected) { clearInterval(timer); return; } if (!document.hidden) pull(); }, 60000);
  } }, h('i'), 'Live ships: Baltic Sea');
  const JUMPS = [['Suez and Red Sea', [38, 21, 5]], ['Hormuz', [55.5, 26, 11]], ['Malacca and Singapore', [102.5, 3, 9]], ['South China Sea', [114, 14, 4.5]], ['English Channel', [1, 50.5, 13]], ['Panama', [-79.7, 9.2, 14]], ['Cape of Good Hope', [20, -31, 5]]];
  const jumps = h('div', { class: 'chip-row sm-jumps' }, liveBtn, JUMPS.map(([t, v]) => h('button', { type: 'button', class: 'chip', onclick: () => map.go(...v) }, t)));

  // ---- one search box for everything on the map
  const book = new Map(), add = (t, s) => { if (!book.has(t)) book.set(t, s); };
  for (const [i, c] of Object.entries(ck.c)) add(`${c.name} (chokepoint)`, `c${i}`);
  for (const l of LANES) add(`${l[1]} (route)`, `l${l[0]}`);
  for (const c of Object.keys(byC)) add(`${names[c]} (country)`, `n${c}`);
  for (const [p] of topPorts()) add(`${p[1]}, ${names[p[2]]}`, `p${p[0]}`);
  const find = h('input', { type: 'search', list: 'sm-find', placeholder: 'Port, strait, country or route', 'aria-label': 'Find a port, strait, country or route', class: 'sm-find' });
  const seek = () => { const q = find.value.trim().toLowerCase(); if (!q) return; const e = [...book].find(([t]) => t.toLowerCase() === q); if (e) pick(e[1], true); };
  find.addEventListener('input', seek);
  find.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; const q = find.value.trim().toLowerCase(), m = q && ([...book].find(([t]) => t.toLowerCase().startsWith(q)) || [...book].find(([t]) => t.toLowerCase().includes(q))); if (m) pick(m[1], true); });

  // ---- the years, played
  const slide = h('input', { type: 'range', min: 4 - 1, max: N - 1, value: N - 1, step: 1, 'aria-label': 'Week shown on the map', oninput: (e) => { stop(); setWeek(+e.target.value); } });
  const playBtn = h('button', { type: 'button', class: 'chip', onclick: () => (playing ? stop() : start()) }, '▶ Play the years');
  const setWeek = (w) => { off = N - 1 - w; slide.value = w; stamp.textContent = day(wk[w]); slide.setAttribute('aria-valuetext', day(wk[w])); map?.redraw(); };
  const stop = () => { clearInterval(playing); playing = 0; playBtn.textContent = '▶ Play the years'; };
  const start = () => { if (off === 0) setWeek(3); playBtn.textContent = '❚❚ Pause'; playing = setInterval(() => { if (!mapBox.isConnected || off === 0) { stop(); return; } setWeek(Math.min(N - 1, N - 1 - off + 2)); }, 130); };
  const drawLegend = () => {
    const shown = [...new Set(LANES.filter((l) => ty === 'all' || l[2] === ty || (ty === 'tanker' && l[2] === 'gas')).map((l) => l[2]))], g = (t, ...k) => h('div', {}, h('b', {}, t), ...k.map(([a, b]) => h('span', {}, a, b)));
    leg.replaceChildren(...(shown.length ? [g('Ships', ...shown.map((k) => [icon(ship(k), 34), laneName(k)]), ...(live ? [[icon(ship('ferry'), 34), 'Ferries (live)']] : []))] : []),
      g('Ports, by the ships that call most', ...(ty === 'all' ? TYPE : TYPE.filter(([k]) => k === ty)).map(([k, n]) => [icon(badge(k), 18), { container: 'Containers', tanker: 'Oil, gas and chemicals', dry_bulk: 'Ore, coal and grain', general_cargo: 'General cargo', roro: 'Vehicles' }[k] || n])),
      g(`Chokepoints, ships a week against ${baseName()}`, ...[['up', 'busier'], ['down', 'quieter'], ['flat', 'within 5%']].map(([k, n]) => [h('i', { class: `dia ${k}` }), n])));
  };

  // ---- the chosen place
  const wpts = (s) => wk.map((w, i) => [T(w), s[i]]).filter((x) => x[1] !== null);
  let specs = () => [], grid = null;
  const charts = h('div'), per = period([[1, '1 year'], [3, '3 years'], [5, '5 years'], [0, 'All']], 3, () => redraw(), Date.UTC(2019, 0, 6));
  const redraw = () => { const s = specs(); grid = s.length ? chartGrid(s.map((x) => ({ ...x, x1: per.st.b })), per.st.a).node : null; charts.replaceChildren(...(grid ? [grid] : [])); };
  const lines = (f, id) => idx().map((i) => ({ name: TYPE[i][1], color: TYPE[i][2], points: wpts(ser(id, f, [i])) }));
  const pw = 'IMF PortWatch';
  const show = async () => {
    const k = sel[0], v = sel.slice(1), title = h('h3', { class: 'wmap-h' }), tiles = [], extra = [], mine = sel;
    if (k === 'c') {
      const c = ck.c[v], a = avg4(v), t = avg4(v, 0, 'cap'), days = c.days.slice(-7).map((d) => sum(idx().map((i) => d[1][i])));
      title.textContent = c.name;
      const d = (off) => (avg4(v, off) ? pct((a / avg4(v, off) - 1) * 100) : 'n/a');
      tiles.push(readingCell({ label: 'Ships a week', value: n0(a), delta: chg(v), deltaText: `${d(base)} on ${baseName()}`, when: `four weeks to ${day(ck.last)}` }),
        readingCell({ label: 'Cargo capacity a week', value: `${t.toFixed(1)} Mt`, delta: t - (avg4(v, base, 'cap') || t), deltaText: avg4(v, base, 'cap') ? `${pct((t / avg4(v, base, 'cap') - 1) * 100)} on ${baseName()}` : null, when: 'what the ships could carry, not what they did' }),
        readingCell({ label: 'Latest day', value: `${n0(days[days.length - 1])} ship${days[days.length - 1] === 1 ? '' : 's'}`, deltaText: `${n0(sum(days))} in the last seven days`, when: day(c.days[c.days.length - 1][0]) }));
      specs = () => [{ title: `${c.name}: ships a week by type`, src: pw, freq: 'd', zero: true, yFmt: n0, series: lines('n', v) }, { title: `${c.name}: cargo capacity of those ships, million tonnes a week`, src: pw, freq: 'd', zero: true, yFmt: (x) => x.toFixed(x < 10 ? 1 : 0), tipFmt: (x) => `${x.toFixed(1)} Mt`, series: lines('cap', v) }];
      extra.push(note(`Routes on the map that use it: ${LANES.filter((l) => l.c.includes(+v)).map((l) => l[1]).join('; ') || 'none of those drawn'}.`));
    } else if (k === 'l') {
      const l = LANES.find((x) => x[0] === v), i = TYPE.findIndex(([x]) => x === (l[2] === 'gas' ? 'tanker' : l[2]));
      title.textContent = l[1];
      const g = (c, off) => avg4(String(c), off, 'n', [i]);
      tiles.push(readingCell({ label: 'Distance', value: `${n0(R[v].nm)} nm`, deltaText: `about ${Math.round(R[v].nm / KNOTS / 24)} days at ${KNOTS} knots`, when: 'calculated' }), ...l.c.slice(0, 2).map((c) => readingCell({ label: `${ck.c[c].name}: ${TYPE[i][1].toLowerCase()} a week`, value: n0(g(c, 0)), delta: g(c, 0) - g(c, base), deltaText: g(c, base) ? `${pct((g(c, 0) / g(c, base) - 1) * 100)} on ${baseName()}` : null, when: `four weeks to ${day(ck.last)}` })));
      const COL = ['var(--series-1)', 'var(--color-accent)', 'var(--color-ok)', 'var(--ind-leis)', 'var(--ind-info)', 'var(--ind-other)'];
      specs = () => (l.c.length ? ['n', 'cap'].map((f) => ({ title: f === 'n' ? `${TYPE[i][1]} a week at each chokepoint on the way` : `Their cargo capacity, million tonnes a week`, src: pw, freq: 'd', zero: true, yFmt: f === 'n' ? n0 : (x) => x.toFixed(x < 10 ? 1 : 0), series: l.c.map((c, j) => ({ name: ck.c[c].name, color: COL[j % COL.length], points: wpts(ser(String(c), f, [i])) })) })) : []);
      extra.push(note(`${l[4]} ${l.c.length ? `The counts cover every ${TYPE[i][1].toLowerCase().replace(/s$/, '')} at those points, not only ships on this lane${l[2] === 'gas' ? ', and PortWatch counts gas carriers together with oil tankers' : ''}.` : 'It passes no chokepoint that PortWatch counts; pick a port at either end instead.'}`));
    } else {
      const c = k === 'n' ? v : PORT[v][2], ps = k === 'n' ? byC[v] : [PORT[v]];
      title.textContent = k === 'n' ? names[v] : (PORT[v][1] === names[c] ? names[c] : `${PORT[v][1]}, ${names[c]}`);
      let hist = null; if (hasHist) { try { hist = await load(`transport/${c}.json`); } catch { hist = null; } }
      if (mine !== sel) return;
      const m = (i) => { const [y, mo] = hist.m0.split('-').map(Number); return Date.UTC(y, mo - 1 + i, 1); };
      const tot = (o, ii) => { const S = hist ? ps.map((p) => hist.ports[p[0]]).filter(Boolean) : []; return S.length ? Array.from({ length: hist.full }, (_, w) => sum(S.map((s) => sum(ii.map((i) => s[o + i][w]))))) : []; };
      const A = tot(0, idx()), I = tot(5, idx()), X = tot(10, idx()), f = A.length, y = (s, off = 0) => sum(s.slice(f - 12 - off, f - off)), back = { 52: 12, [y23]: hist ? f - ((2023 - +hist.m0.slice(0, 4)) * 12 + 12) : 0, [y19]: f - 12 }[base];
      const cell = (label, s, unit) => { const b = back > 0 && f - 12 - back >= 0 ? y(s, back) : null; return readingCell({ label, value: unit(y(s)), delta: b ? y(s) - b : null, deltaText: b ? `${pct((y(s) / b - 1) * 100)} on ${base === 52 ? 'the 12 months before' : base === y23 ? '2023' : '2019'}` : null, when: `12 months to ${fmt.month(m(f - 1))}` }); };
      if (f >= 12) {
        const mt = (x) => (x >= 1e4 ? `${n0(x / 1000)} Mt` : `${(x / 1000).toFixed(1)} Mt`), recent = sum(A.slice(-3)) / 3, usual = y(A) / 12;
        tiles.push(cell('Ship arrivals', A, n0), cell('Goods unloaded (estimate)', I, mt), cell('Goods loaded (estimate)', X, mt));
        specs = () => [{ title: 'Ship arrivals a month', src: pw, freq: 'm', zero: true, yFmt: n0, series: idx().map((i) => ({ name: TYPE[i][1], color: TYPE[i][2], points: tot(0, [i]).map((q, w) => [m(w), q]) })) },
          { title: 'Goods unloaded and loaded, million tonnes a month', src: `${pw}, estimated from how deep ships sit`, freq: 'm', zero: true, yFmt: (q) => q.toFixed(q < 10 ? 1 : 0), tipFmt: (q) => `${q.toFixed(2)} Mt`, series: [{ name: 'Unloaded', color: 'var(--series-1)', points: I.map((q, w) => [m(w), q / 1000]) }, { name: 'Loaded', color: 'var(--color-accent)', points: X.map((q, w) => [m(w), q / 1000]) }] }];
        extra.push(note(`How busy: ${n0(recent)} arrivals a month over the latest three months, ${pct((recent / usual - 1) * 100)} against the 12-month average (calculated). PortWatch does not publish queues or waiting times.`));
      } else {
        const q = (x) => sum(ps.map((p) => p[5][TYPE.findIndex(([a]) => a === x)]));
        tiles.push(readingCell({ label: 'Ships counted', value: n0(sum(ps.map((p) => calls(p)))), deltaText: ty === 'all' ? 'all five ship types' : laneName(ty), when: 'PortWatch port list' }), readingCell({ label: 'Container ships', value: n0(q('container')), when: 'same list' }), readingCell({ label: 'Tankers', value: n0(q('tanker')), when: 'same list' }));
        specs = () => []; extra.push(note('Month-by-month arrivals, departures and tonnes for each port are not here yet: PortWatch\'s server is turning most requests away. Each update asks again, and the charts appear once it answers.'));
      }
      const tp = un.timeInPort[UN_NAME[c] || names[c]], cm = tp ? Object.entries(tp) : [], lc = un.lsci.s[UN_NAME[c] || names[c]], pl = k === 'p' ? un.plsci.s[PORT[v][9]] : null, q2t = (q) => Date.UTC(+q.slice(0, 4), (+q.slice(-1) - 1) * 3, 1), old = specs;
      const conn = pl ? [`${PORT[v][1]}: container shipping links`, un.plsci.q, pl] : lc ? [`${names[c]}: container shipping links`, un.lsci.q, lc] : null;
      if (conn) specs = () => [...old(), { title: conn[0], src: 'UNCTAD connectivity index, average of Q1 2023 = 100', freq: 'q', yFmt: (x) => x.toFixed(0), series: [{ name: 'Index', color: 'var(--color-accent)', points: conn[1].map((q, i) => [q2t(q), conn[2][i]]).filter((x) => x[1] !== null) }], span: old().length % 2 === 0 }];
      if (cm.length) extra.push(h('h3', { class: 'wmap-h' }, `Typical time in port, ${names[c]}`), table([{ label: 'Ship type', get: (r) => r[0] }, ...[...new Set(cm.flatMap((r) => r[1].map((z) => z[0])))].sort().map((yy) => ({ label: String(yy), num: true, get: (r) => { const z = r[1].find((q) => q[0] === yy); return z ? `${z[1].toFixed(2)} d` : 'n/a'; } }))], cm), note('Median days a ship spends within the port, from UNCTAD. It is the closest free measure of congestion, yearly, and published for about 20 countries.'));
      const rest = (k === 'n' ? ps : byC[c]).map((p) => [p, calls(p)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 12);
      extra.push(h('h3', { class: 'wmap-h' }, `Busiest ports, ${names[c]}`), table([{ label: 'Port', get: ([p]) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); pick(`p${p[0]}`, true); toMap(); } }, p[1]) }, { label: pt.full >= 12 ? 'Ship arrivals' : 'Ships counted', num: true, get: ([, q]) => n0(q) }, ...(pt.full >= 24 ? [{ label: 'On the year before', num: true, get: ([p]) => (p[6] && p[7] ? pct((p[6] / p[7] - 1) * 100) : 'n/a'), tone: ([p]) => (p[6] && p[7] ? (p[6] >= p[7] ? 'up' : 'down') : '') }, { label: 'Goods, Mt', num: true, get: ([p]) => (p[8] === null ? 'n/a' : n0(p[8])) }] : []), { label: 'Mostly', get: ([p]) => p[11].slice(0, 2).join('; ') }], rest), note(`${ty === 'all' ? 'All ship types.' : `Arrivals count ${laneName(ty).toLowerCase()}; the change and the goods cover all types.`} ${hasHist ? `Arrivals are counted over ${pt.counted}.` : 'Ship counts are the totals in PortWatch\'s own port list.'}`));
    }
    detail.replaceChildren(title, ...(tiles.length ? [panels(3, ...tiles)] : []), ...(k === 'l' || k === 'c' ? extra.splice(0) : []), ...(specs().length ? [controls(...per.nodes)] : []), charts, ...extra);
    redraw();
  };
  const toMap = () => mapBox.scrollIntoView({ block: 'center', behavior: 'smooth' });
  root.append(...section('Ships, straits and ports', 'Drag to move, use the buttons or pinch to zoom, and tap anything for its figures.',
    controls(control('Ships', seg([['all', 'All'], ['container', 'Container'], ['tanker', 'Tankers'], ['dry_bulk', 'Dry bulk'], ['general_cargo', 'General'], ['roro', 'Vehicles']], ty, (v) => { ty = v; setParam('t', v === 'all' ? null : v); setPorts(); map.redraw(); drawLegend(); show(); rank(); busy(); }, 'Ship type')), control('Compare with', select(BASE.map(([a, b]) => [a, b]), base, (v) => { base = +v; map.redraw(); drawLegend(); show(); rank(); }, 'Compare with')), control('Find', find)),
    h('datalist', { id: 'sm-find' }, [...book.keys()].map((t) => h('option', { value: t }))), jumps, mapBox,
    h('div', { class: 'sm-time' }, playBtn, slide, h('span', {}, 'Four weeks to ', stamp)), liveNote, leg,
    note(`Routes are the shortest paths over a published network of shipping lanes, so a real ship may sail a little differently. The ships on them are an illustration, not positions: one is drawn for every ${PER} ships of that type a week at the strait the route depends on, so routes empty when a strait does. Routes with no strait to count show five. Real positions are shown only for the Baltic; we found no open live feed for the rest of the world.`), detail));
  map = shipMap({ label: 'World map of sea routes, chokepoints and ports, with ships moving along the routes', lanes: LANES.map((l) => ({ id: l[0], type: l[2], pts: R[l[0]].p, l })), ports: () => ports, chokes, sel: () => sel, flow: (q) => flow(q.l), tip, liveTip, onPick: (s) => pick(s, false),
    laneOn: (q) => touched && (sel === `l${q.id}` || (sel[0] === 'c' && q.l.c.includes(+sel.slice(1)))), laneShown: (q) => ty === 'all' || q.type === ty || (ty === 'tanker' && q.type === 'gas') });
  mapBox.append(map.node); setPorts(); setWeek(N - 1); drawLegend();
  root.append(...section('What the numbers say', 'Averages over the latest four weeks, calculated from daily counts.', h('ul', { class: 'insights' },
    h('li', {}, `Hormuz, the only sea exit for Gulf oil and Qatari gas, carried ${n0(hz)} ships a week, ${vs(hz, hz1)} than a year earlier. For tankers alone it was ${vs(avg4('6', 0, 'n', [4]), avg4('6', 52, 'n', [4]))}.`),
    h('li', {}, `The Suez Canal had ${vs(sz, sz19)} ships than in the same weeks of 2019, and the Cape of Good Hope ${vs(cg, cg19)}. Attacks on ships in the Red Sea from late 2023 pushed them onto the longer route.`),
    h('li', {}, `The Panama Canal handled ${n0(pa)} ships a week, ${vs(pa, pa1)} than a year earlier.`))));
  // ---- the long way round
  const cAll = (id) => wpts(ser(id, 'n', [0])), ae = R.ae.nm, ac = R.ac.nm;
  root.append(...section('The long way round', `China to Rotterdam is ${n0(ae)} nautical miles through Suez and ${n0(ac)} round the Cape: ${n0(ac - ae)} more, or about ${Math.round((ac - ae) / KNOTS / 24)} extra days at ${KNOTS} knots.`,
    chartGrid([{ title: 'Container ships a week: Suez Canal and Cape of Good Hope', src: pw, freq: 'd', zero: true, yFmt: n0, series: [{ name: 'Suez Canal', color: 'var(--series-1)', points: cAll('1') }, { name: 'Cape of Good Hope', color: 'var(--color-accent)', points: cAll('7') }] },
      { title: 'Tankers a week: Strait of Hormuz and Bab el-Mandeb', src: pw, freq: 'd', zero: true, yFmt: n0, series: [{ name: 'Strait of Hormuz', color: 'var(--color-accent)', points: wpts(ser('6', 'n', [4])) }, { name: 'Bab el-Mandeb', color: 'var(--series-1)', points: wpts(ser('4', 'n', [4])) }] }], null).node,
    table([{ label: 'Route', get: (l) => h('a', { class: 'what', href: '#', onclick: (e) => { e.preventDefault(); pick(`l${l[0]}`, true); toMap(); } }, l[1]) }, { label: 'Ships', get: (l) => laneName(l[2]) }, { label: 'Nautical miles', num: true, get: (l) => n0(R[l[0]].nm) }, { label: `Days at ${KNOTS} knots`, num: true, get: (l) => String(Math.round(R[l[0]].nm / KNOTS / 24)) }, { label: 'Straits on the way', get: (l) => l.c.map((c) => ck.c[c].name.replace(/ (Strait|Canal|Channel|Passage)$/, '').replace('Strait of ', '')).join(', ') || 'None counted' }], LANES),
    note(`Distances are calculated along the network, port to port. ${KNOTS} knots is an example speed; ships speed up when rates are high and slow down to save fuel.`)));

  // ---- busiest ports
  const pk = h('div'), busy = () => { const t = topPorts().slice(0, 15), mx = t[0]?.[1] || 1; pk.replaceChildren(table([{ label: 'Port', get: ([p]) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); pick(`p${p[0]}`, true); toMap(); } }, `${p[1]}, ${names[p[2]]}`) }, { label: 'Ship calls', num: true, get: ([, v]) => n0(v) },
    { label: 'By ship type', get: ([p, v]) => h('div', { class: 'mixbar', role: 'img', 'aria-label': idx().map((i) => `${TYPE[i][1]} ${n0(p[5][i])}`).join(', '), style: `width:${Math.max(4, (100 * v) / mx)}%` }, idx().filter((i) => p[5][i] > 0).map((i) => h('i', { title: `${TYPE[i][1]}: ${n0(p[5][i])}`, style: `flex:${p[5][i]};background:${TYPE[i][2]}` }))) }], t)); };
  root.append(...section('Busiest ports', pt.full >= 12 ? 'Ship calls over the latest 12 full months, from IMF PortWatch.' : 'Ship calls as counted in IMF PortWatch\'s own port list, which does not state its period.', controls(control('Region', select(AREAS, area, (v) => { area = v; setPorts(); map.redraw(); busy(); }, 'Region'))), legend(TYPE.map(([, name, color]) => ({ name, color, box: true }))), pk));

  const rk = h('div'); let every = false;
  const rank = () => rk.replaceChildren(table([{ label: 'Chokepoint', get: (r) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); pick(`c${r[0]}`, true); toMap(); } }, r[1].name) }, { label: 'Ships a week', num: true, get: (r) => n0(r[2]) }, ...[[52, 'On a year earlier'], [y23, 'On late 2023'], [y19, 'On late 2019']].map(([o, l]) => ({ label: l, num: true, get: (r) => { const q = chg(r[0], o); return q === null ? 'n/a' : pct(q); }, tone: (r) => { const q = chg(r[0], o); return q === null || Math.abs(q) < 0.5 ? '' : q > 0 ? 'up' : 'down'; } })), { label: 'Capacity a week', num: true, get: (r) => `${avg4(r[0], 0, 'cap').toFixed(1)} Mt` }, { label: 'Since 2019', get: (r) => { const d = h('div', { class: 'spark-cell' }), a = ser(r[0]); sparkline(d, a.map((_, i) => (i < 3 || a.slice(i - 3, i + 1).includes(null) ? null : sum(a.slice(i - 3, i + 1)) / 4))); return d; } }],
    Object.entries(ck.c).map(([i, c]) => [i, c, avg4(i)]).filter((r) => r[2] !== null).sort((a, b) => b[2] - a[2]).filter((x, i) => every || i < 12 || x[0] === '6')),
    every ? '' : h('button', { type: 'button', class: 'btn-more chip', onclick: () => { every = true; rank(); } }, `Show all ${Object.keys(ck.c).length}`));
  root.append(...section('Every chokepoint compared', `Average week over the four weeks to ${day(ck.last)}, against the same weeks of earlier years. The line runs from 2019 to now.`, rk));

  // ---- the fleet and seaborne trade
  const yp = (a, i, k = 1) => a.map((r) => [Date.UTC(r[0], 6, 1), r[i] === null ? null : r[i] * k]).filter((x) => x[1] !== null), F = un.fleet, fl = [['Oil tankers', 'var(--color-accent)'], ['Bulk carriers', 'var(--ind-leis)'], ['Container ships', 'var(--series-1)'], ['General cargo', 'var(--ind-other)']];
  root.append(...section('The fleet and what it carries', 'Yearly figures from UN Trade and Development (UNCTAD).', chartGrid([
    { title: 'World fleet, million tonnes of carrying capacity', src: 'UNCTAD', freq: 'y', zero: true, yFmt: n0, series: fl.map(([k, color]) => ({ name: k, color, points: yp(F[k], 1, 1 / 1000) })) },
    { title: 'Average age of ships, years', src: 'UNCTAD', freq: 'y', yFmt: (x) => x.toFixed(0), tipFmt: (x) => x.toFixed(1), series: fl.map(([k, color]) => ({ name: k, color, points: yp(F[k], 3) })) },
    { title: 'Goods loaded onto ships, billion tonnes', src: 'UNCTAD', freq: 'y', zero: true, yFmt: (x) => x.toFixed(0), tipFmt: (x) => x.toFixed(2), series: [['Dry cargo loaded', 'Dry cargo, containers included', 'var(--ind-leis)'], ['Other tanker trade loaded', 'Fuels, gas and chemicals', GAS], ['Crude oil loaded', 'Crude oil', 'var(--color-accent)']].map(([k, name, color]) => ({ name, color, points: yp(un.sea[k], 1, 1 / 1000) })) },
    { title: 'Containers handled at the world\'s ports, million 20-foot units', src: 'UNCTAD', freq: 'y', zero: true, yFmt: n0, series: [{ name: 'World', color: 'var(--series-1)', points: yp(un.teu.world, 1) }] }], null).node));
  root.append(note('Map: coastlines and borders from ', link('https://www.naturalearthdata.com', 'Natural Earth'), ', drawn as it shows them; routes from ', link('https://github.com/genthalili/searoute-py', 'searoute'), '; live positions from ', link('https://www.digitraffic.fi/en/marine-traffic/', 'Fintraffic / digitraffic.fi'), ', licence CC BY 4.0.'));
  root.append(note('Source: International Monetary Fund, PortWatch (', link('https://portwatch.imf.org', 'portwatch.imf.org'), '), from ship transponder signals; weekly and four-week figures are recalculated here from its daily data. UNCTADstat (', link('https://unctadstat.unctad.org', 'unctadstat.unctad.org'), '). Counts miss ships that switch their transponders off, which is common near conflict zones, and recent days can be revised.'));
  rank(); busy(); await show(); await map.ready;
}
const UN_NAME = { USA: 'United States of America', KOR: 'Korea, Republic of', NLD: 'Netherlands (Kingdom of the)', RUS: 'Russian Federation', GBR: 'United Kingdom', TUR: 'Türkiye', VNM: 'Viet Nam', IRN: 'Iran (Islamic Republic of)', TZA: 'Tanzania, United Republic of', HKG: 'China, Hong Kong SAR', TWN: 'China, Taiwan Province of', EGY: 'Egypt', ARE: 'United Arab Emirates' };

// ------------------------------------------------------------------ freight rates
const FREE = () => h('span', { class: 'tag-free' }, 'Free'), PAID = () => h('span', { class: 'tag-paid' }, 'Subscription');
const BX = ['Baltic Exchange', 'https://www.balticexchange.com'];
const PAIDROWS = {
  container: [['SCFI by route', 'Shanghai to each region, $ a box', ['Shanghai SE', 'https://en.sse.net.cn/indices/scfinew.jsp']]],
  tanker: [['TD3C', 'VLCC, Middle East Gulf to China', BX], ['TD15', 'VLCC, West Africa to China', BX], ['TD22', 'VLCC, US Gulf to China', BX], ['TD20', 'Suezmax, West Africa to Rotterdam', BX], ['TD7, TD25', 'Aframax, North Sea and US Gulf to Europe', BX], ['TC1', 'LR2, Middle East Gulf to Japan', BX], ['TC2', 'MR, North-west Europe to US East Coast', BX]],
  dry: [['Baltic Dry Index (BDI)', 'Weighted from the three below', BX], ['Capesize, Panamax and Supramax indices', 'Average daily earnings on set routes', BX], ['Handysize index', 'Average daily earnings on set routes', BX]],
  gas: [['BLNG1, BLNG2, BLNG3', 'LNG: Australia to Japan, US Gulf to Europe, US Gulf to Japan', BX], ['BLPG1, BLPG2, BLPG3', 'LPG: Middle East Gulf to Japan, US Gulf to Europe, US Gulf to Japan', BX]],
};
const before = (s, days, tol) => { const t = T(s[s.length - 1][0]) - days * DAY; let b = null; for (const x of s) if (Math.abs(T(x[0]) - t) <= tol * DAY && (!b || Math.abs(T(x[0]) - t) < Math.abs(T(b[0]) - t))) b = x; return b; };
const PERIODS = [['1 week', 7, 3], ['1 month', 30, 7], ['3 months', 91, 10], ['1 year', 365, 14], ['3 years', 1096, 25]];
const chCell = (s, d, tol) => { const b = before(s, d, tol); return b && b[0] !== s[s.length - 1][0] ? pct((s[s.length - 1][1] / b[1] - 1) * 100, 1) : 'n/a'; };
const chTone = (s, d, tol) => { const b = before(s, d, tol); return !b || b[1] === s[s.length - 1][1] ? '' : s[s.length - 1][1] > b[1] ? 'up' : 'down'; };
const SRC = { sse: ['Shanghai SE', 'https://en.sse.net.cn'], fos: ['Freightos', 'https://terminal.freightos.com/'] };

async function rates(root, params, { setParam }) {
  const R = await load('transport-rates.json'), M = R.sseMeta, s = (k) => R.sse[k];
  const S = (code, name, route, unit) => (s(code) ? [name, route, s(code), unit, SRC.sse] : null);
  const F = (code) => (R.fbx[code] ? [code, R.fbx[code].name, R.fbx[code].v, (v) => `${usd0(v)} a 40-ft box`, ['Freightos', R.fbx[code].url]] : null);
  const pts = (v) => v.toLocaleString('en-US', { maximumFractionDigits: v < 100 ? 1 : 0 }), ptsU = (v) => `${pts(v)} points`, ton = (v) => `$${v.toFixed(2)} a tonne`, dayU = (v) => `${usd0(v)} a day`, ws = (v) => `${v.toFixed(0)} Worldscale`;
  const FREEROWS = {
    container: [F('FBX'), F('FBX01'), F('FBX03'), F('FBX11'), F('FBX13'), F('FBX02'), F('FBX22'), F('FBX21'), F('FBX24'), F('FBX26'), S('SCFI_T', 'SCFI', 'Shanghai to the world, spot', ptsU), S('SCSFI_EU', 'SCFIS Europe', 'Shanghai to North Europe, settled rates', ptsU), S('SCSFI_USWC', 'SCFIS US West Coast', 'Shanghai to US West Coast, settled rates', ptsU), S('CCFI_T', 'CCFI', 'China to the world, spot and contract', ptsU), S('CCFI_S03', 'CCFI US West Coast', 'China to US West Coast', ptsU), S('CCFI_S04', 'CCFI US East Coast', 'China to US East Coast', ptsU), S('CCFI_S02', 'CCFI Europe', 'China to Europe', ptsU)],
    tanker: [S('CTFI_CT1_WS', 'CT1 (VLCC)', 'Ras Tanura to Ningbo; close to TD3C', ws), S('CTFI_CT1_USD', 'CT1 (VLCC)', 'the same, per tonne', ton), S('CTFI_CT1_TCE', 'CT1 (VLCC)', 'the same, what the owner earns after fuel', dayU), S('CTFI_CT2_WS', 'CT2 (VLCC)', 'West Africa to Ningbo; close to TD15', ws), S('CTFI_CT2_USD', 'CT2 (VLCC)', 'the same, per tonne', ton), S('CTFI_CT4_USD', 'CT4 (VLCC)', 'US Gulf to Ningbo; close to TD22', ton), S('CTFI_CT4_TCE', 'CT4 (VLCC)', 'the same, what the owner earns after fuel', dayU)],
    dry: [S('CDFI_T', 'CDFI', 'Dry bulk into China, all routes', ptsU), S('CDFI_CD2', 'Capesize', 'Iron ore, Dampier (Australia) to Qingdao', ton), S('CDFI_CD3', 'Capesize', 'Iron ore, Tubarão (Brazil) to Qingdao', ton), S('FDI_CD1', 'Capesize', 'Hire, Pacific round voyage', dayU), S('FDI_CD8', 'Panamax', 'Hire, Pacific round voyage', dayU), S('CDFI_CD23', 'Panamax', 'Grain, Mississippi to North China', ton), S('CDFI_CD30', 'Panamax', 'Soybeans, Santos to North China', ton), S('FDI_CD13', 'Supramax', 'Hire, South China to Indonesia and back', dayU), S('CDFI_CD18', 'Supramax and Panamax', 'Coal, Indonesia to Guangzhou', ton)],
    gas: [],
  };
  const KIND = [['container', 'Containers'], ['tanker', 'Crude and fuel tankers'], ['dry', 'Dry bulk'], ['gas', 'LNG and LPG']];
  let kind = KIND.some(([k]) => k === params.get('k')) ? params.get('k') : 'container';
  const fb = (k) => R.fbx[k].v[R.fbx[k].v.length - 1][1], ct = s('CTFI_CT1_TCE'), cape = s('FDI_CD1'), L = (x) => x[x.length - 1][1];
  root.append(cover({ kicker: 'Global trade · Freight rates', title: ['What it costs to ', 'move goods'], scene: 'port', seed: 8,
    sub: `A 40-foot box from China to the US West Coast costs ${usd0(fb('FBX01'))}, and ${usd0(fb('FBX02'))} to go back. A supertanker from the Gulf to China earns ${usd0(L(ct))} a day.` }));
  root.append(...section('What the numbers say', 'Latest free readings.', h('ul', { class: 'insights' },
    h('li', {}, `Rates depend on the direction. China to the US West Coast costs ${(fb('FBX01') / fb('FBX02')).toFixed(0)} times the trip back, because America buys far more goods from Asia by the box than it sells, so ships return half empty.`),
    h('li', {}, `The free tanker rate from Ras Tanura to Ningbo is $${L(s('CTFI_CT1_USD')).toFixed(0)} a tonne, about $${(L(s('CTFI_CT1_USD')) / 7.33).toFixed(0)} on each barrel (at 7.33 barrels a tonne), against $${(L(s('CTFI_CT4_USD')) / 7.33).toFixed(0)} from the US Gulf. ${L(s('CTFI_CT1_USD')) > L(s('CTFI_CT4_USD')) ? 'The shorter trip is the dearer one because it starts inside the Strait of Hormuz.' : ''}`),
    h('li', {}, `A large dry bulk ship earns ${usd0(L(cape))} a day in the Pacific. That is what iron ore and coal buyers are paying for ships.`))));
  const box = h('div');
  const draw = () => {
    const free = FREEROWS[kind].filter(Boolean), rows = [...free.map((r) => ({ r })), ...PAIDROWS[kind].map((p) => ({ p }))];
    const cols = [{ label: 'Rate', get: (x) => (x.r || x.p)[0] }, { label: 'Route', get: (x) => (x.r || x.p)[1] }, { label: 'Latest', num: true, get: (x) => (x.r ? x.r[3](L(x.r[2])) : 'not shown') },
      ...(free.length ? [{ label: 'On the reading before', num: true, get: (x) => { if (!x.r || x.r[2].length < 2) return 'n/a'; const v = x.r[2]; return pct((v[v.length - 1][1] / v[v.length - 2][1] - 1) * 100, 1); }, tone: (x) => { if (!x.r || x.r[2].length < 2) return ''; const v = x.r[2], d = v[v.length - 1][1] - v[v.length - 2][1]; return d > 0 ? 'up' : d < 0 ? 'down' : ''; } }] : []),
      ...PERIODS.slice(1, 4).filter(([, d, t]) => free.some((r) => chCell(r[2], d, t) !== 'n/a')).map(([l, d, t]) => ({ label: l, num: true, get: (x) => (x.r ? chCell(x.r[2], d, t) : 'n/a'), tone: (x) => (x.r ? chTone(x.r[2], d, t) : '') })),
      { label: 'Date', get: (x) => h('span', { class: 'nowrap' }, x.r ? day(x.r[2][x.r[2].length - 1][0]) : '') }, { label: 'Access', get: (x) => (x.r ? FREE() : PAID()) }, { label: 'Source', get: (x) => { const [n, u] = x.r ? x.r[4] : x.p[2]; return h('span', { class: 'nowrap' }, link(u, n)); } }];
    box.replaceChildren(table(cols, rows),
      note(kind === 'gas' ? 'No publisher gives LNG or LPG freight rates away, so nothing is shown here; the two Baltic families above are the benchmarks the market uses. The Ships and ports part shows tanker traffic at Hormuz, Panama and Malacca, where many gas carriers pass, though it does not separate them from oil tankers.'
        : 'Free rates come from pages open to everyone, which show only today\'s reading, so this site has stored each one since 22 December 2026. Columns for one-month, three-month and one-year changes appear as that store grows. Shanghai SE is the Shanghai Shipping Exchange. Subscription rates are named so you know what to look for; their owners do not allow others to republish them.'));
  };
  root.append(...section('Current rates', 'Free and subscription benchmarks side by side.', controls(control('Ship type', seg(KIND, kind, (v) => { kind = v; setParam('k', v === 'container' ? null : v); draw(); }, 'Ship type'))), box));
  draw();
  // ---- routes compared
  const bars = (title, src, list, yFmt) => { const p = panel(title, src), v = Object.fromEntries(list.filter((x) => x[1] != null)); setTimeout(() => barChart(p.body, { cats: Object.keys(v), series: [{ name: 'Latest', color: 'var(--series-1)', values: v }], yFmt, allLabels: true, label: title }), 0); return p.node; };
  const g = (k) => (s(k) ? L(s(k)) : null);
  root.append(...section('Routes compared', 'The same unit within each chart.', panels(2,
    bars('A 40-foot box, $', 'Freightos (FBX)', [['Asia–US West', fb('FBX01')], ['Asia–US East', fb('FBX03')], ['Asia–N Europe', fb('FBX11')], ['Asia–Med', fb('FBX13')], ['Europe–US East', fb('FBX22')], ['US West–Asia', fb('FBX02')]], usd0),
    bars('A tonne of bulk cargo to China, $', 'Shanghai Shipping Exchange', [['Gulf crude', g('CTFI_CT1_USD')], ['US crude', g('CTFI_CT4_USD')], ['W Africa crude', g('CTFI_CT2_USD')], ['US grain', g('CDFI_CD23')], ['Brazil ore', g('CDFI_CD3')], ['Australia ore', g('CDFI_CD2')]], (v) => `$${v.toFixed(0)}`))));
  // ---- long histories
  const H = longSeries(R), LR = [H.ec, H.bdry, H.bwet, H.sea, H.cass].filter(Boolean);
  root.append(...section('Longer history from free sources', 'Benchmarks with an open past are few. These follow the same markets and go back years.', table([{ label: 'Series', get: (x) => x.name }, { label: 'Latest', num: true, get: (x) => x.f(x.v[x.v.length - 1][1]) }, ...PERIODS.map(([l, d, t]) => ({ label: l, num: true, get: (x) => chCell(x.v, d, x.m ? 20 : t), tone: (x) => chTone(x.v, d, x.m ? 20 : t) })), { label: 'Date', get: (x) => (x.m ? monthName(x.v[x.v.length - 1][0]) : day(x.v[x.v.length - 1][0])) }, { label: 'Source', get: (x) => link(x.src[1], x.src[0]) }], LR)));
  const P = (x) => x.v.map(([d, v]) => [T(d), v]), hist = h('div'), per = period([[1, '1 year'], [3, '3 years'], [5, '5 years'], [0, 'All']], 5, () => dh(), Date.UTC(1990, 0, 1));
  const dh = () => hist.replaceChildren(chartGrid([
    { title: 'Containers, China to Europe: nearest futures contract, points', src: H.ec.src[0], freq: 'd', zero: true, yFmt: n0, series: [{ name: 'Futures', color: 'var(--series-1)', points: P(H.ec) }] },
    { title: 'Deep-sea freight, US producer price index (1988 = 100)', src: 'BLS via FRED', freq: 'm', yFmt: n0, series: [{ name: 'Index', color: 'var(--series-1)', points: P(H.sea) }] },
    { title: 'Dry bulk: price of the fund that holds freight futures (BDRY), $', src: 'Yahoo Finance', freq: 'd', zero: true, yFmt: n0, tipFmt: (v) => fmt.usd(v), series: [{ name: 'BDRY', color: 'var(--ind-leis)', points: P(H.bdry) }] },
    { title: 'Tankers: price of the fund that holds freight futures (BWET), $', src: 'Yahoo Finance', freq: 'd', zero: true, yFmt: n0, tipFmt: (v) => fmt.usd(v), series: [{ name: 'BWET', color: 'var(--color-accent)', points: P(H.bwet) }] }].map((x) => ({ ...x, x1: per.st.b })), per.st.a).node);
  root.append(controls(...per.nodes), hist, note('A fund\'s price is not a freight rate: it also includes fees and the gain or loss from moving out of expiring contracts, so use it for direction and timing, not for levels.'));
  dh();
  root.append(note('Freightos data: "Freightos Baltic Index (FBX): Global Container Freight Index" and Freightos Air Index, ', link('https://terminal.freightos.com', 'terminal.freightos.com'), '. SCFI, CCFI, CTFI, CDFI and FDI: Shanghai Shipping Exchange. Worldscale is a percentage of a standard yearly rate for each voyage: 100 means the standard rate.'));
}

const nearest = (ec) => Object.keys(ec).sort().map((d) => [d, ec[d][0][1]]);
function longSeries(R) {
  const f = (k) => R.fred[k].v, fr = (k) => ['FRED', `https://fred.stlouisfed.org/series/${k}`], yh = (t) => ['Yahoo Finance', `https://finance.yahoo.com/quote/${t}`];
  return { ec: { name: 'Containers, China to Europe (nearest futures)', v: nearest(R.ec), f: (v) => `${n0(v)} points`, src: ['Shanghai International Energy Exchange', 'https://www.ine.cn/eng/'] },
    bdry: { name: 'Dry bulk futures fund (BDRY)', v: R.funds.BDRY, f: (v) => fmt.usd(v), src: yh('BDRY') }, bwet: { name: 'Tanker futures fund (BWET)', v: R.funds.BWET, f: (v) => fmt.usd(v), src: yh('BWET') },
    sea: { name: 'Deep-sea freight, US producer prices', v: f('PCU483111483111'), f: (v) => v.toFixed(1), src: fr('PCU483111483111'), m: true }, cass: { name: 'US freight shipments (Cass index)', v: f('FRGSHPUSM649NCIS'), f: (v) => v.toFixed(3), src: fr('FRGSHPUSM649NCIS'), m: true },
    airp: { name: 'Air freight, US producer prices', v: f('PCU481112481112'), f: (v) => v.toFixed(1), src: fr('PCU481112481112'), m: true }, airi: { name: 'Air freight into the US, price index', v: f('IC131'), f: (v) => v.toFixed(1), src: fr('IC131'), m: true }, tm: { name: 'Air freight flown by US airlines', v: f('AIRRTMFM'), f: n0, src: fr('AIRRTMFM'), m: true },
    jet: { name: 'Jet fuel, US Gulf Coast', v: f('DJFUELUSGULF'), f: (v) => fmt.usd(v), src: fr('DJFUELUSGULF') }, coal: { name: 'Coal, Australia', v: f('PCOALAUUSDM'), f: usd0, src: fr('PCOALAUUSDM'), m: true } };
}

// ------------------------------------------------------------------ air freight and freight futures
const FWD = {
  ec: { name: 'Containers: China to Europe', unit: 'points', f: (v) => `${n0(v)}`, spot: ['SCSFI_EU', 'SCFIS Europe index, which the contract settles on'], src: 'Shanghai International Energy Exchange', how: 'Daily settlement prices published by the exchange.' },
  TD3C: { name: 'Crude: Gulf to China (TD3C)', unit: '$ a tonne', f: (v) => `$${v.toFixed(1)}`, spot: ['CTFI_CT1_USD', 'Shanghai Shipping Exchange CT1, Ras Tanura to Ningbo'], src: 'Amplify BWET holdings' },
  TD20: { name: 'Crude: West Africa to Europe (TD20)', unit: '$ a tonne', f: (v) => `$${v.toFixed(1)}`, src: 'Amplify BWET holdings' },
  Capesize: { name: 'Dry bulk: Capesize', unit: '$ a day', f: usd0, spot: ['FDI_CD1', 'Shanghai Shipping Exchange, Pacific round voyage'], src: 'Amplify BDRY holdings' },
  Panamax: { name: 'Dry bulk: Panamax', unit: '$ a day', f: usd0, spot: ['FDI_CD8', 'Shanghai Shipping Exchange, Pacific round voyage'], src: 'Amplify BDRY holdings' },
  Supramax: { name: 'Dry bulk: Supramax', unit: '$ a day', f: usd0, spot: ['FDI_CD13', 'Shanghai Shipping Exchange, South China to Indonesia and back'], src: 'Amplify BDRY holdings' },
};
async function air(root, params, { setParam }) {
  const [R, mk, ck] = await Promise.all([load('transport-rates.json'), load('markets.json'), load('transport-chokes.json')]), H = longSeries(R), I = R.iata, t0 = I.Total, l = t0[t0.length - 1], fax = R.fbx.FAX, fv = fax?.v[fax.v.length - 1];
  const td = R.ffa.TD3C, tdD = Object.keys(td).sort().pop(), tc = td[tdD], drop = (tc[tc.length - 1][1] / tc[0][1] - 1) * 100;
  root.append(cover({ kicker: 'Global trade · Air freight and futures', title: ['Freight by air, and ', 'the price ahead'], scene: 'globe', seed: 4,
    sub: `Airlines carried ${Math.abs(l[1]).toFixed(1)}% ${l[1] >= 0 ? 'more' : 'less'} cargo in ${monthName(l[0])} than a year earlier. Tanker futures for ${monthName(tc[tc.length - 1][0])} trade ${Math.abs(drop).toFixed(0)}% ${drop < 0 ? 'below' : 'above'} those for ${monthName(tc[0][0])}.` }));
  const jet = H.jet.v[H.jet.v.length - 1], jb = before(H.jet.v, 365, 14), ap = H.airi.v[H.airi.v.length - 1], apb = before(H.airi.v, 365, 20);
  root.append(...section('Air cargo now', 'Demand is measured in tonne-kilometres: one tonne flown one kilometre.', panels(3,
    ...(fv ? [readingCell({ label: 'Global air freight rate (FAX)', value: `$${fv[1].toFixed(2)} a kg`, deltaText: 'Freightos Air Index', when: day(fv[0]) })] : []),
    readingCell({ label: 'Cargo flown (CTK)', value: pct(l[1], 1), deltaText: 'on a year earlier', delta: l[1], when: monthName(l[0]) }), readingCell({ label: 'Space on offer (ACTK)', value: pct(l[2], 1), deltaText: 'on a year earlier', delta: l[2], when: monthName(l[0]) }),
    readingCell({ label: 'Share of space filled', value: `${l[4].toFixed(1)}%`, delta: l[3], deltaText: `${fmt.signed(l[3])} points on a year earlier`, when: monthName(l[0]) }), readingCell({ label: 'Jet fuel, US Gulf Coast', value: `${fmt.usd(jet[1])} a gallon`, deltaText: jb ? `${pct((jet[1] / jb[1] - 1) * 100)} on a year earlier` : null, when: day(jet[0]) }),
    readingCell({ label: 'Price of air freight into the US', value: ap[1].toFixed(1), deltaText: apb ? `${pct((ap[1] / apb[1] - 1) * 100, 1)} on a year earlier` : null, when: `index, ${monthName(ap[0])}` })),
  h('p', { class: 'note' }, l[1] > l[2] ? 'Demand is growing faster than space, so planes are fuller and airlines can charge more.' : 'Space is growing faster than demand, so planes are emptier and rates come under pressure.')));
  const m = (a, i) => a.map((r) => [T(r[0]), r[i]]), per = period([[1, '1 year'], [3, '3 years'], [10, '10 years'], [0, 'All']], 3, () => da(), Date.UTC(1990, 0, 1)), ab = h('div'), P = (x) => x.v.map(([d, v]) => [T(d), v]);
  const da = () => ab.replaceChildren(chartGrid([
    { title: 'Cargo flown and space on offer, % change on a year earlier', src: 'IATA monthly reports', freq: 'm', zero: true, yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pct(v, 1), series: [{ name: 'Cargo flown (CTK)', color: 'var(--color-accent)', points: m(t0, 1) }, { name: 'Space on offer (ACTK)', color: 'var(--series-1)', points: m(t0, 2) }] },
    { title: 'Share of cargo space filled, %', src: 'IATA monthly reports', freq: 'm', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => `${v.toFixed(1)}%`, series: [{ name: 'Load factor', color: 'var(--color-ok)', points: m(t0, 4) }] },
    { title: 'Price of air freight (index)', src: 'BLS via FRED', freq: 'm', yFmt: n0, tipFmt: (v) => v.toFixed(1), series: [{ name: 'Into the US', color: 'var(--color-accent)', points: P(H.airi) }, { name: 'US airlines\' scheduled freight', color: 'var(--series-1)', points: P(H.airp) }] },
    { title: 'Freight and mail flown by US airlines, billion ton-miles a month', src: 'BTS via FRED', freq: 'm', zero: true, yFmt: (v) => v.toFixed(1), tipFmt: (v) => v.toFixed(2), series: [{ name: 'Ton-miles', color: 'var(--series-1)', points: P(H.tm).map(([a, v]) => [a, v / 1e6]) }] }].map((x) => ({ ...x, x1: per.st.b })), per.st.a).node);
  root.append(...section('Air cargo over time', 'IATA growth rates start in September 2024 here, the first report with a readable table.', controls(...per.nodes), ab)); da();
  const RG = Object.keys(I).filter((k) => k !== 'Total').map((k) => [k, I[k][I[k].length - 1]]).sort((a, b) => b[1][1] - a[1][1]);
  root.append(...section('By the airline\'s home region', `${monthName(l[0])}, against a year earlier. Regions are where airlines are registered, not where the cargo flew.`, table([{ label: 'Airlines from', get: (r) => r[0] }, { label: 'Cargo flown', num: true, get: (r) => pct(r[1][1], 1), tone: (r) => (r[1][1] >= 0 ? 'up' : 'down') }, { label: 'Space on offer', num: true, get: (r) => pct(r[1][2], 1), tone: (r) => (r[1][2] >= 0 ? 'up' : 'down') }, { label: 'Space filled', num: true, get: (r) => `${r[1][4].toFixed(1)}%` }, { label: 'Change, points', num: true, get: (r) => fmt.signed(r[1][3]) }], [['All airlines', l], ...RG])),
    ...section('Air freight benchmarks', 'What is open and what is not.', table([{ label: 'Benchmark', get: (r) => r[0] }, { label: 'Covers', get: (r) => r[1] }, { label: 'Latest', num: true, get: (r) => r[2] }, { label: 'Access', get: (r) => (r[3] ? FREE() : PAID()) }, { label: 'Source', get: (r) => link(r[5], r[4]) }],
      [['Freightos Air Index (FAX)', 'World average, $ a kg', fv ? `$${fv[1].toFixed(2)}` : 'n/a', true, 'Freightos', fax?.url || 'https://terminal.freightos.com'], ['Baltic Air Freight Index (BAI00)', 'World average', 'not shown', false, 'TAC Index and Baltic Exchange', 'https://www.tacindex.com'], ['Baltic regional air indices', 'Baskets by origin, with the Asia to US and Asia to Europe lanes inside them', 'not shown', false, 'TAC Index and Baltic Exchange', 'https://www.tacindex.com']])));

  // ---- forward curves
  let c = FWD[params.get('k')] ? params.get('k') : 'ec', cmp = null, mat = null;
  const fb = h('div'), curveOf = (k) => (k === 'ec' ? R.ec : R.ffa[k]) || {};
  const near = (D, d) => D.filter((x) => x <= d).pop() || D[0];
  const df = () => {
    const X = FWD[c], C = curveOf(c), D = Object.keys(C).sort(), now = D[D.length - 1], cur = C[now], back = (n) => iso(T(now) - n * DAY);
    const sp = X.spot && R.sse[X.spot[0]], spot = sp ? sp[sp.length - 1] : null;
    if (!cmp || !D.includes(cmp)) cmp = near(D, back(30));
    if (!cur.some((x) => x[0] === mat)) mat = cur[Math.min(1, cur.length - 1)][0];
    const a = cur[0], z = cur[cur.length - 1], g = (z[1] / a[1] - 1) * 100, steps = cur.slice(1).map((x, i) => x[1] - cur[i][1]), pk = cur.reduce((x, y) => (y[1] > x[1] ? y : x)), oneWay = steps.every((x) => x <= 0) || steps.every((x) => x >= 0);
    const word = Math.abs(g) < 2 ? 'Flat' : g < 0 ? 'Backwardation' : 'Contango';
    const cats = cur.map((x) => x[0]), val = (rows) => Object.fromEntries((rows || []).map((x) => [x[0], x[1]])), cp = panel(`${X.name}: price by delivery month, ${X.unit}`, `${X.src}, ${day(now)}`);
    const ser = [{ name: day(now), color: 'var(--color-accent)', values: val(cur), dots: true }, ...(cmp !== now ? [{ name: day(cmp), color: 'var(--series-ref)', values: val(C[cmp]), dash: true }] : []), ...(spot ? [{ name: 'Spot', color: 'var(--color-ok)', values: Object.fromEntries(cats.map((x) => [x, spot[1]])), thin: true, dash: true }] : [])];
    cp.head.after(legend(ser.map((x) => ({ name: x.name, color: x.color, dash: x.dash }))));
    const hp = panel(`${monthName(mat)} contract over time, ${X.unit}`, `${X.src}`), mh = D.map((d) => [T(d), (C[d].find((x) => x[0] === mat) || [])[1]]).filter((x) => x[1] != null);
    const sh = sp ? sp.map((x) => [T(x[0]), x[1]]) : [], hs = [{ name: `${monthName(mat)} contract`, color: 'var(--color-accent)', points: mh }, ...(sh.length ? [{ name: 'Spot', color: 'var(--color-ok)', points: sh, dash: true }] : [])];
    hp.head.after(legend(hs.map((x) => ({ name: x.name, color: x.color, dash: x.dash }))));
    const wk = near(D, back(7)), was = val(C[wk]), dateIn = h('input', { type: 'date', min: D[0], max: now, value: cmp, 'aria-label': 'Compare with the curve on' });
    dateIn.addEventListener('change', () => { if (dateIn.value) { cmp = near(D, dateIn.value); df(); } });
    fb.replaceChildren(panels(3, readingCell({ label: 'Shape of the curve', value: word, deltaText: `${monthName(z[0])} is ${pct(g)} against ${monthName(a[0])}`, when: day(now) }), readingCell({ label: `Nearest contract, ${monthName(a[0])}`, value: X.f(a[1]), deltaText: X.unit, when: day(now) }),
      spot ? readingCell({ label: 'Spot today', value: X.f(spot[1]), delta: null, deltaText: `nearest contract is ${pct((a[1] / spot[1] - 1) * 100)} against it`, when: day(spot[0]) }) : readingCell({ label: 'Spot today', value: 'not shown', deltaText: 'subscription only', when: 'Baltic Exchange' })),
    note(`${word === 'Backwardation' ? 'Later months are cheaper than near ones: traders expect today\'s tightness to ease.' : word === 'Contango' ? 'Later months are dearer than near ones: traders expect rates to rise.' : 'Near and far months cost about the same.'} ${oneWay ? '' : `The path is not a straight one: ${pk === a ? `the lowest price is for ${monthName(cur.reduce((x, y) => (y[1] < x[1] ? y : x))[0])}` : `the highest price is for ${monthName(pk[0])}`}.${c === 'ec' ? ' Box rates often peak before the Chinese New Year holiday and in the summer, so part of the shape repeats every year.' : ''}`} ${spot ? `Spot is the ${X.spot[1]}${c === 'ec' ? '' : '; it is close to the futures route but not identical, so read the gap loosely'}.` : ''}`),
    controls(...(D.length > 1 ? [control('Compare with the curve on', dateIn)] : []), control('Contract', select(cur.map((x) => [x[0], monthName(x[0])]), mat, (v) => { mat = v; df(); }, 'Contract month'))), panels(2, cp.node, hp.node),
    table([{ label: 'Delivery', get: (x) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); mat = x[0]; df(); } }, monthName(x[0])) }, { label: `Price, ${X.unit}`, num: true, get: (x) => X.f(x[1]) }, { label: 'On the month before it', num: true, get: (x) => { const i = cur.indexOf(x); return i ? pct((x[1] / cur[i - 1][1] - 1) * 100) : ''; } }, ...(spot ? [{ label: 'Against spot', num: true, get: (x) => pct((x[1] / spot[1] - 1) * 100) }] : []), { label: 'Over a week', num: true, get: (x) => (wk !== now && was[x[0]] ? pct((x[1] / was[x[0]] - 1) * 100, 1) : 'n/a') }, ...(c === 'ec' ? [{ label: 'Open contracts', num: true, get: (x) => n0(x[2]) }] : [])], cur),
    note(X.how ? `${X.how} Index points: 1,000 is the level of the settled-rate index in June 2020.` : `Calculated: the market value of each contract in the fund's published holdings, divided by its quantity${c.startsWith('TD') ? ' and by 1,000 tonnes a lot' : ''}. The funds hold only the next few months, and the store of past curves starts on ${day(D[0])}.`));
    categoryChart(cp.body, { cats, catFmt: (x) => `${MON[+x.slice(5) - 1]} ${x.slice(2, 4)}`, yFmt: X.f, series: ser, label: `${X.name} forward curve` });
    timeChart(hp.body, { series: hs, yFmt: X.f, freq: 'd', x0: mh.length ? Math.min(mh[0][0], sh[0]?.[0] ?? Infinity) - (mh.length < 3 ? 7 * DAY : 0) : undefined, x1: Date.now(), label: `${monthName(mat)} contract` });
  };
  root.append(...section('Freight futures', 'Prices agreed today for shipping in a later month. When later months cost less it is called backwardation; when they cost more, contango.', controls(control('Market', select(Object.entries(FWD).filter(([k]) => Object.keys(curveOf(k)).length).map(([k, v]) => [k, v.name]), c, (v) => { c = v; cmp = null; mat = null; setParam('k', v === 'ec' ? null : v); df(); }, 'Freight futures market'))), fb,
    note('CME Group lists futures on TD3C, TD20, TD22, TC2, TC14, BLPG3 and four FBX lanes, and the Baltic Exchange publishes forward assessments for all of these. CME\'s site refuses automated reading and the Baltic\'s assessments are for subscribers, so neither is copied here. See ', link('https://www.cmegroup.com/', 'cmegroup.com'), ' and ', link(BX[1], 'balticexchange.com'), '.')));
  df();

  // ---- shipping costs against fuel and commodities
  const mser = (k, name, f) => ({ name, v: mk.series[k], f }), wks = (id, name) => ({ name, v: ck.weeks.map((w, i) => [w, ck.c[id].n.some((q) => q[i] === null) ? null : sum(ck.c[id].n.map((q) => q[i]))]).filter((x) => x[1] !== null), f: (v) => `${n0(v)} a week` });
  const pool = [['Freight', [H.ec, H.bdry, H.bwet, H.sea, H.airi, H.airp]], ['Fuel', [mser('crude', 'WTI crude oil', (v) => fmt.usd(v)), H.jet]], ['Commodities', [mser('ironore', 'Iron ore', (v) => fmt.usd(v)), H.coal, mser('copper', 'Copper', (v) => fmt.usd(v)), mser('wheat', 'Wheat', n0), mser('corn', 'Corn', n0)]], ['Ships', [wks('1', 'Ships through Suez'), wks('6', 'Ships through Hormuz'), wks('2', 'Ships through Panama')]]];
  const COL = ['var(--color-accent)', 'var(--series-1)', 'var(--color-ok)', 'var(--ind-leis)']; let on = [H.sea, pool[1][1][0], H.jet];
  const chips = h('div'), cpn = panel('Freight, fuel and commodities, start of the period = 100', 'Calculated from the sources named on this page'), lg = h('div'), cor = h('div'); cpn.head.after(lg); cpn.body.classList.add('tall');
  const p2 = period([[1, '1 year'], [3, '3 years'], [5, '5 years'], [0, 'Since 2019']], 3, () => dc(), Date.UTC(2019, 0, 1));
  const dc = () => {
    chips.replaceChildren(...pool.map(([g, xs]) => h('div', { class: 'chip-row' }, h('span', { class: 'chip-lab' }, g), ...xs.map((x) => h('button', { type: 'button', class: 'chip-toggle', 'aria-pressed': String(on.includes(x)), style: on.includes(x) ? `--chip:${COL[on.indexOf(x)]}` : '--chip:var(--color-rule-2)', onclick: () => { if (on.includes(x)) { if (on.length > 1) on = on.filter((y) => y !== x); } else { on = [...on, x].slice(-4); } dc(); } }, x.name)))));
    const cut = on.map((x) => x.v.map(([d, v]) => [T(d), v]).filter(([t, v]) => t >= p2.st.a - 31 * DAY && t <= p2.st.b && v != null)), a = Math.max(...cut.map((x) => x[0]?.[0] ?? 0));
    const series = on.map((x, i) => { const q = cut[i].filter(([t]) => t >= a - 31 * DAY), b = q.filter(([t]) => t <= a).pop() || q[0]; return { name: x.name, color: COL[i], points: b ? q.filter(([t]) => t >= b[0]).map(([t, v]) => [Math.max(t, a), (v / b[1]) * 100]) : [] }; });
    lg.replaceChildren(legend(series.map((x) => ({ name: x.name, color: x.color }))));
    timeChart(cpn.body, { series, yFmt: n0, freq: 'd', x0: a, x1: p2.st.b, label: 'Freight, fuel and commodities compared' });
    // how closely monthly changes move together with the first pick
    const mon = (pts) => { const o = {}; for (const [t, v] of pts) o[iso(t).slice(0, 7)] = v; return o; }, ch = (o) => { const k = Object.keys(o).sort(), r = {}; for (let i = 1; i < k.length; i++) r[k[i]] = Math.log(o[k[i]] / o[k[i - 1]]); return r; };
    const base = ch(mon(series[0].points)), out = series.slice(1).map((x) => { const y = ch(mon(x.points)), k = Object.keys(base).filter((q) => Number.isFinite(y[q]) && Number.isFinite(base[q])); if (k.length < 12) return `${x.name}: too few months`; const A = k.map((q) => base[q]), B = k.map((q) => y[q]), ma = sum(A) / k.length, mb = sum(B) / k.length, r = sum(A.map((q, i) => (q - ma) * (B[i] - mb))) / Math.sqrt(sum(A.map((q) => (q - ma) ** 2)) * sum(B.map((q) => (q - mb) ** 2))); return `${x.name} ${r.toFixed(2).replace('-', '−')} (${k.length} months)`; });
    cor.replaceChildren(note(`Everything starts at 100 on ${fmt.date(a)}, the first day all the chosen series exist. ${out.length ? `Correlation of monthly changes with ${series[0].name}: ${out.join('; ')}. 1 means they always move together, 0 means no link, and it does not show which one causes the other.` : ''}`));
  };
  root.append(...section('Shipping costs, fuel and commodities', 'Pick up to four series to see them from the same starting point.', controls(...p2.nodes), chips, panels(1, cpn.node), cor)); dc();
  root.append(note('Sources: IATA Air Cargo Market Analysis (', link('https://www.iata.org/en/publications/economics/', 'iata.org'), '), headline figures only; Freightos Air Index (', link('https://terminal.freightos.com', 'terminal.freightos.com'), '); Shanghai International Energy Exchange; Amplify ETFs holdings pages; US Bureau of Labor Statistics, Bureau of Transportation Statistics and EIA via FRED; Yahoo Finance; IMF PortWatch.'));
}
