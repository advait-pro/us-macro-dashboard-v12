// The overview of each section on the left-hand menu: Economy, US markets, Global markets and Industries.
// Each is a scroll story written from the latest data, then cards for the section's pages.
import { h } from '../charts.js';
import { load, S, T, last, at, yoyQ, fmt } from '../data.js';
import { viewHead, section, table, note, failed } from '../ui.js';
import { cover } from '../cover.js';
import { renderScroll } from '../scrollstory.js';
import { chapters, liveCells, LIVE_ALL, curveMove, latestNumbers, treasuryFan } from './overview.js';
import { curveFan } from '../fan.js';
import { liveCurve, tenYear } from '../livecurve.js';
import { yieldMoves } from './worldrates.js';
import { GROUPS as SECTORS, GROUP_OF, shortIndustry } from './gdpind.js';

const Y = 365 * 864e5; // the same step back as the market heatmaps, so the same change reads the same everywhere
const yearBefore = (t) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear() - 1, d.getUTCMonth(), d.getUTCDate()); };
const yearsAgo = (n) => Date.UTC(new Date().getUTCFullYear() - n, 0, 1);
const get = (f, o) => load(f, o).catch(() => null);
const pc = (v, d = 1) => `${v.toFixed(d)}%`;
const sg = (v, d = 1, u = '%') => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}${u}`;
const move = (v, d = 1) => `${v >= 0 ? 'up' : 'down'} ${Math.abs(v).toFixed(d)}%`;
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const toPts = (o) => Object.keys(o || {}).sort().map((y) => [Date.UTC(+y, 6, 1), o[y]]);
const A = 'var(--color-accent)', B = 'var(--series-1)', G = 'var(--color-ok)', D = 'var(--series-3)';

// chapters that also appear on the home page, looked up by their kicker so the wording stays the same everywhere
async function shared(names) {
  const [m, f, sep, live, ol] = await Promise.all([load('macro.json'), get('fiscal.json'), get('sep.json'), get('live.json', { fresh: true }), get('outlook.json')]);
  const all = Object.fromEntries(chapters(m, f, live, sep, ol).map((c) => [c.kicker, c]));
  return { m, f, live, pick: Object.fromEntries(names.map((n) => [n, all[n]])) };
}

// fan: [labels, curves] draws the curves behind the title in place of the illustration
export function page(root, { title, intro, scene, kicker, head, sub, seed, fan }) {
  const hd = viewHead(title, intro), cv = cover({ kicker, title: head, sub, scene: fan ? null : scene, seed: seed ?? title.length * 7 + 3 });
  root.append(hd, cv);
  if (fan) { cv.classList.add('has-fan'); curveFan(cv.querySelector('.cover-art'), ...fan); }
}

function liveRow(root, ctx, live, keys) {
  const box = h('div', { class: 'panels readings ticker' });
  const cells = LIVE_ALL.filter(([k]) => keys.includes(k)).sort((a, b) => keys.indexOf(a[0]) - keys.indexOf(b[0]));
  const draw = (l) => box.replaceChildren(...liveCells(l, cells.filter(([k]) => l?.quotes?.[k])));
  if (live) draw(live); else return;
  root.append(box, h('p', { class: 'note' }, `The small charts show today's trading; the dashed line is the previous close.${keys.includes('ftse') ? ' Each index is in its own currency.' : ''}`));
  const on = (e) => { if (ctx.isCurrent()) draw(e.detail); else window.removeEventListener('live', on); };
  window.addEventListener('live', on);
}

// A country's tiles: the live quote where it is newer than the official figure, else that figure. built: when the country's file was saved.
// items: [quote's name, label, format, the figure's points, the tile to fall back on]
export function countryTicker(root, ctx, live, built, items) {
  const box = h('div', { class: 'panels readings ticker' });
  const fresh = (l, k, p) => { const q = l?.quotes?.[k]; const d = q?.time && T(q.time.slice(0, 10)), b = last(p)[0]; return k && q?.price != null && d && (d > b || d === b && new Date(l.generated) > new Date(built)); };
  const draw = (l) => box.replaceChildren(...items.map(([k, label, f, p, plain]) => (fresh(l, k, p) ? liveCells(l, [[k, label, f]])[0] : plain())));
  draw(live);
  root.append(box, h('p', { class: 'note' }, 'Prices with a small chart are live, about 15 minutes late, while the site\'s price updates run; the dashed line is the previous close.'));
  const on = (e) => { if (ctx.isCurrent?.() ?? box.isConnected) draw(e.detail); else window.removeEventListener('live', on); };
  window.addEventListener('live', on);
}

// cards for the pages in a section: [href, name, what it holds]
export const pageCards = (items) => section('In this section', 'Every page, and what it holds.', h('nav', { class: 'ov-links', 'aria-label': 'Pages in this section' },
  items.map(([href, name, what]) => h('a', { href }, h('b', {}, name), h('span', {}, what)))));

// one failed data file must not take the page down: a chapter that cannot be written is left out
export const write = (fns) => fns.map((fn) => { try { return typeof fn === 'function' ? fn() : fn; } catch (e) { console.error(e); return null; } }).filter(Boolean);

// ---------------------------------------------------------------- chapters shared by Economy and Industries
// BEA's industries added up into the site's eleven sectors
function sectorsOf(g) {
  const an = g.annual, n = an.periods.length - 1;
  const rows = an.rows.filter((r) => r.level === 2);
  const sum = (k, f, i) => rows.filter((r) => GROUP_OF[r.line] === k).reduce((a, r) => a + (r[f][i] ?? 0), 0);
  return { an, n, rows, list: SECTORS.map(([k, name, color]) => ({ k, name, color, va: sum(k, 'va', n), share: sum(k, 'share', n), share0: sum(k, 'share', 0), contrib: sum(k, 'contrib', n), sum: (f, i) => sum(k, f, i) })) };
}

function makes(g) {
  const { an, n, list: L } = sectorsOf(g);
  const by = L.slice().sort((a, b) => b.share - a.share), ch = L.slice().sort((a, b) => (b.share - b.share0) - (a.share - a.share0));
  const up = ch[0], dn = ch[ch.length - 1], y0 = an.periods[0], y1 = an.periods[n];
  const line = (x) => an.periods.map((y, i) => [Date.UTC(+y, 6, 1), x.sum('share', i)]);
  return { kicker: 'What we make', title: `${up.name} has grown, ${lc(dn.name)} has shrunk`,
    body: [`${by[0].name} is the largest sector, at ${pc(by[0].share)} of GDP in ${y1}, ahead of ${lc(by[1].name)} at ${pc(by[1].share)}.`,
      `Since ${y0}, ${lc(up.name)} gained ${(up.share - up.share0).toFixed(1)} points of GDP and ${lc(dn.name)} lost ${Math.abs(dn.share - dn.share0).toFixed(1)}.`],
    link: ['#economy?s=industries', 'GDP by industry'], chartTitle: 'Share of GDP, %',
    chart: { freq: 'y', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v), series: [{ name: up.name, color: A, points: line(up) }, { name: dn.name, color: B, points: line(dn) }] } };
}

// ---------------------------------------------------------------- Economy
export const econhome = { async render(root, params, ctx) {
  const [{ m, f, live, pick }, g, demo, st, tr, hh] = await Promise.all([shared(['Growth', 'Jobs', 'Inflation', 'The Fed', 'Under the radar', 'Washington', 'Next year']),
    get('gdp_industry.json'), get('demo.json'), get('states.json'), get('trade.json'), get('households.json')]);
  const gdp = S(m, 'GDPC1'), gy = last(yoyQ(gdp)), u = last(S(m, 'UNRATE'));
  page(root, { title: 'Economy overview', seed: 101, intro: 'Growth, jobs, prices, the Fed, people, states, the federal budget and trade, what the banks expect next, and the newest print of every indicator.', scene: 'economy', kicker: 'US · Economy overview',
    head: ['The economy, ', 'from end to end'], sub: `Real GDP ${gy[1] >= 0 ? 'grew' : 'fell'} ${pc(Math.abs(gy[1]))} on a year and unemployment is ${pc(u[1])}. Scroll for the story, written from the latest data.` });
  const chs = write([pick.Growth, () => g && makes(g), pick.Jobs, pick.Inflation, pick['The Fed'],
    () => { // households
      if (!hh) return null;
      const n = hh.quarters.length - 1, t = hh.quarters.map(T), stock = hh.assets.find((a) => a.key === 'stocks').values, home = hh.assets.find((a) => a.key === 'realestate').values;
      const nwY = (hh.networth[n] / hh.networth[n - 4] - 1) * 100, sh = (a) => t.map((x, i) => [x, (a[i] / hh.total_assets[i]) * 100]);
      const s = sh(stock), r = sh(home), sav = hh.saving_rate?.[hh.saving_rate.length - 1];
      return { kicker: 'Households', title: nwY > 0 ? 'Household wealth is rising' : 'Household wealth is falling',
        body: [`Households and nonprofits are worth ${fmt.tn(hh.networth[n] / 1000, 1)}, ${move(nwY)} on a year. Stocks held directly are ${pc(s[n][1])} of what they own and homes ${pc(r[n][1])}.`,
          sav ? `They saved ${pc(sav[1])} of their disposable income in ${fmt.month(T(sav[0]))}.` : ''],
        link: ['#banking?s=households', 'Household wealth'], chartTitle: 'Share of household assets, %',
        chart: { freq: 'q', x0: yearsAgo(35), yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v), series: [{ name: 'Homes', color: B, points: r }, { name: 'Stocks held directly', color: A, points: s }] } };
    },
    () => { // people
      const M = demo?.metrics; if (!M) return null;
      const gr = toPts(M.growth.US), old = toPts(M.old.US), g1 = last(gr), o1 = last(old), o0 = old[0], mig = M.dommigN;
      const yr = Object.keys(mig.TX).sort().pop();
      const rank = Object.keys(mig).filter((c) => c !== 'US' && mig[c][yr] != null).sort((a, b) => mig[b][yr] - mig[a][yr]);
      const nm = (c) => st?.names?.[c] || c;
      return { kicker: 'People', title: g1[1] < 0.3 ? 'The population has almost stopped growing' : g1[1] < 0.7 ? 'The population is growing slowly' : 'The population is growing steadily',
        body: [`The US population ${g1[1] >= 0 ? 'grew' : 'shrank'} ${pc(Math.abs(g1[1]), 2)} in the year to July ${new Date(g1[0]).getUTCFullYear()}. ${pc(o1[1])} of residents are 65 or over, against ${pc(o0[1])} in ${new Date(o0[0]).getUTCFullYear()}.`,
          `Americans are moving to ${list(rank.slice(0, 3).map(nm))}, and leaving ${list(rank.slice(-3).reverse().map(nm))}.`],
        link: ['#demographics', 'Demographics'], chartTitle: 'US population growth, % a year',
        chart: { freq: 'y', zero: true, yFmt: (v) => pc(v), tipFmt: (v) => pc(v, 2), series: [{ name: 'Population growth', color: B, type: 'bar', points: gr }] } };
    },
    () => { // states
      if (!st) return null;
      const ys = st.years, y1 = ys[ys.length - 1], y0 = ys[0], codes = Object.keys(st.names);
      const tot = (y) => codes.reduce((a, c) => a + (st.rows[c][y]?.gsp || 0), 0), sh = (c, y) => (st.rows[c][y].gsp / tot(y)) * 100;
      const ch = codes.map((c) => ({ c, d: sh(c, y1) - sh(c, y0) })).sort((a, b) => b.d - a.d), big = codes.slice().sort((a, b) => sh(b, y1) - sh(a, y1)).slice(0, 4);
      const n = (c) => st.names[c], cols = [A, B, G, D];
      return { kicker: 'States', title: `${n(ch[0].c)} is gaining ground, ${n(ch[ch.length - 1].c)} is losing it`,
        body: [`${n(big[0])} makes ${pc(sh(big[0], y1))} of US output, then ${n(big[1])} at ${pc(sh(big[1], y1))} and ${n(big[2])} at ${pc(sh(big[2], y1))}.`,
          `Since ${y0}, ${n(ch[0].c)}'s share has risen ${ch[0].d.toFixed(2)} points and ${n(ch[ch.length - 1].c)}'s has fallen ${Math.abs(ch[ch.length - 1].d).toFixed(2)}.`],
        link: ['#states?s=gdp', 'States'], chartTitle: 'Share of US output, %',
        chart: { freq: 'y', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v, 2), series: big.map((c, i) => ({ name: n(c), color: cols[i], points: ys.map((y) => [Date.UTC(+y, 6, 1), sh(c, y)]) })) } };
    },
    pick.Washington,
    () => { // trade
      const ca = S(m, 'IEABC', 1e-3), nom = S(m, 'GDP');
      const pct = ca.map(([t, v]) => { const x = at(nom, t); return x ? [t, (v * 4 / x[1]) * 100] : null; }).filter(Boolean);
      const c = last(pct), c4 = pct[pct.length - 5], rows = tr?.partners?.ytd?.rows || [];
      const by = rows.slice().sort((a, b) => (a[2] - a[3]) - (b[2] - b[3])), wide = c4 && c[1] < c4[1];
      return { kicker: 'Trade', title: c[1] < 0 ? (wide ? 'The gap with the rest of the world is widening' : 'The gap with the rest of the world is narrowing') : 'The US is running a surplus with the world',
        body: [`The current account, the widest measure of trade and income with other countries, is ${sg(c[1])} of GDP, against ${sg(c4[1])} a year earlier.`,
          by.length ? `The largest goods deficits this year are with ${list(by.slice(0, 3).map((r) => `${r[1]} (${fmt.bn(Math.abs(r[2] - r[3]))})`))}.` : ''],
        link: ['#external', 'Balance of payments and trade'], chartTitle: 'Current account balance, % of GDP',
        chart: { freq: 'q', zero: true, x0: yearsAgo(10), yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v), series: [{ name: 'Current account', color: B, type: 'bar', points: pct }] } };
    },
    pick['Under the radar'], pick['Next year']]);
  liveRow(root, ctx, live, ['spx', 'ust10y', 'dxy', 'wti', 'gold', 'vix']);
  renderScroll(root, chs);
  latestNumbers(root, m, f);
  root.append(...pageCards([['#economy', 'Economy', 'GDP, industries, labour, inflation, Fed projections, housing, autos, consumer and business'], ['#demographics', 'Demographics', 'Population, ages, income, education and jobs, state by state'],
    ['#states', 'States', 'State finances and each state\'s share of GDP'], ['#fiscal', 'Federal fiscal and debt', 'Deficits, debt, and where the money comes from and goes'], ['#external', 'Balance of payments and trade', 'The current account, and goods trade by country and product']]));
} };

// ---------------------------------------------------------------- US markets
export const usmarkets = { async render(root, params, ctx) {
  const [{ m, live, pick }, mk, sm] = await Promise.all([shared(['Bonds', 'The Fed', 'Money', 'Energy']), get('markets.json'), get('sector_mix.json')]);
  const y10 = tenYear(m, live), spx = live?.quotes?.spx?.price;
  page(root, { title: 'Market overview', seed: 73, intro: 'US bonds, credit, the Fed, money, stocks and energy: what each market is saying, and why it matters.', scene: 'curveroad', kicker: 'US · Market overview',
    head: ['What US markets ', 'are saying'], sub: `The 10-year Treasury yields ${pc(y10, 2)}${spx ? ` and the S&P 500 is at ${fmt.num(spx)}` : ''}. Scroll for the story. Behind this text: every month of Treasury yield curves for ten years, the latest in orange.`, fan: treasuryFan(m) });
  liveRow(root, ctx, live, ['spx', 'ndx', 'vix', 'ust10y', 'ust5y', 'dxy', 'wti', 'ng']);
  renderScroll(root, write([pick.Bonds,
    () => { // credit
      const hy = S(m, 'BAMLH0A0HYM2', 100), ig = S(m, 'BAMLC0A0CM', 100), h1 = last(hy), i1 = last(ig), h0 = at(hy, h1[0] - Y), med = hy.map((p) => p[1]).sort((a, b) => a - b)[hy.length >> 1];
      const mo = last(S(m, 'MORTGAGE30US')), t10 = last(S(m, 'DGS10')), d = h1[1] - h0[1];
      return { kicker: 'Credit', title: Math.abs(d) < 25 ? 'Lenders are no more worried than a year ago' : d > 0 ? 'Lenders are asking for more' : 'Lenders are relaxed',
        body: [`Risky companies pay ${h1[1].toFixed(0)} basis points more than the Treasury to borrow, against ${h0[1].toFixed(0)} a year ago; solid ones pay ${i1[1].toFixed(0)}. The middle reading for risky debt since ${fmt.month(hy[0][0])} is ${med.toFixed(0)}.`,
          `A 30-year mortgage costs ${pc(mo[1], 2)}, ${(mo[1] - t10[1]).toFixed(1)} points over the 10-year Treasury.`],
        link: ['#rates?s=history', 'Policy, spreads and credit'], chartTitle: 'Extra yield over Treasuries, basis points',
        chart: { freq: 'd', x0: hy[0][0], yFmt: (v) => v.toFixed(0), tipFmt: (v) => `${v.toFixed(0)} bp`, series: [{ name: 'High yield', color: A, points: hy }, { name: 'Investment grade', color: B, points: ig }] } };
    },
    pick['The Fed'], pick.Money,
    () => stocks(mk, m), () => sm && value(sm), pick.Energy]));
  root.append(...pageCards([['#rates', 'Rates and credit', 'Treasury yields, the curve, spreads and the policy rate'], ['#liquidity', 'Liquidity', 'The Fed\'s balance sheet, Treasury cash and money funds'], ['#energyflows', 'Energy flows', 'Where US energy comes from and where it goes'],
    ['#markets?s=equities', 'Equities', 'Heatmap of the largest US stocks and the 11 sectors'], ['#sectormix', 'US sector mix', 'Market value, revenue and profit by sector since 2015']]));
} };

function stocks(mk, m) {
  const p = (mk.series.spx || []).map(([d, v]) => [T(d), v]), l = last(p), y = at(p, l[0] - Y), peak = p.reduce((a, x) => (x[1] > a[1] ? x : a), p[0]);
  const sec = mk.heat.sectors.items.filter((x) => x.y1 != null).sort((a, b) => b.y1 - a.y1), chg = (l[1] / y[1] - 1) * 100, off = (l[1] / peak[1] - 1) * 100;
  const e = m ? last(S(m, 'DFII10')) : null;
  return { kicker: 'Stocks', title: off < -20 ? 'Stocks are in a bear market' : off < -10 ? 'Stocks are in a correction' : off < -3 ? 'Stocks are off their high' : 'Stocks are near their high',
    body: [`The S&P 500 ${mk.meta?.spx?.open ? 'is at' : 'closed at'} ${fmt.num(l[1])}, ${move(chg)} on a year and ${off < -0.05 ? `${pc(Math.abs(off))} below its high of ${fmt.date(peak[0])}` : 'at its high'}.`,
      `Over the past year ${lc(sec[0].name)} did best (${sg(sec[0].y1)}) and ${lc(sec[sec.length - 1].name)} worst (${sg(sec[sec.length - 1].y1)}).${e ? ` A 10-year inflation-protected Treasury, the safe alternative, pays ${pc(e[1], 2)} above inflation.` : ''}`],
    link: ['#markets?s=equities&m=sectors', 'Equities'], chartTitle: 'S&P 500',
    chart: { freq: 'd', x0: yearsAgo(5), yFmt: (v) => fmt.num(v), series: [{ name: 'S&P 500', color: A, points: p }] } };
}

function value(sm) {
  const ys = sm.years.map(String), y1 = ys[ys.length - 1], y0 = ys[0], real = sm.sectors.filter((s) => s !== 'Unclassified');
  const sh = (y, s, k) => (sm.by_year[y][s][k] / Object.values(sm.by_year[y]).reduce((a, x) => a + x[k], 0)) * 100;
  const top = real.slice().sort((a, b) => sh(y1, b, 'float') - sh(y1, a, 'float'))[0], pts = (s, k) => ys.map((y) => [Date.UTC(+y, 6, 1), sh(y, s, k)]);
  return { kicker: 'What the market is worth', title: `${top} is worth more than any other sector`,
    body: [`${top} makes up ${pc(sh(y1, top, 'float'))} of the value of US-listed companies in ${y1}, against ${pc(sh(y0, top, 'float'))} in ${y0}. It brings in ${pc(sh(y1, top, 'rev'))} of their revenue and ${pc(sh(y1, top, 'ni'))} of their profit.`],
    link: ['#sectormix', 'US sector mix'], chartTitle: `${top}: share of all US-listed companies, %`,
    chart: { freq: 'y', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v), series: [{ name: 'Market value', color: A, points: pts(top, 'float') }, { name: 'Net income', color: G, points: pts(top, 'ni') }, { name: 'Revenue', color: B, points: pts(top, 'rev') }] } };
}

// ---------------------------------------------------------------- Global markets
const rank = (items, k, name = (x) => x.t || x.name) => { const r = items.filter((x) => x[k] != null).sort((a, b) => b[k] - a[k]); return { best: r.slice(0, 5), worst: r.slice(-5), name, all: r }; };
const ends = (r, k) => [...r.best, ...r.worst].filter((x, i, a) => a.indexOf(x) === i).map((x) => ({ label: r.name(x), v: x[k] }));
export const globalmarkets = { async render(root, params, ctx) {
  const [mk, wr, live, we] = await Promise.all([load('markets.json'), get('worldrates.json'), get('live.json', { fresh: true }), get('world-energy.json')]);
  const H = mk.heat, W = rank(H.world.items, 'y1', (x) => x.t), up = W.all.filter((x) => x.y1 > 0).length;
  page(root, { title: 'Global markets', intro: 'World stock markets, commodities, interest rates, currencies and the oil trade: who is up, who is down, and by how much.', scene: 'globe', kicker: 'Global markets · Overview',
    head: ['The world\'s markets, ', 'side by side'], sub: `${up} of ${W.all.length} stock indexes are higher than a year ago. Scroll for the story, written from the latest closes.` });
  liveRow(root, ctx, live, ['spx', 'ndx', 'stoxx', 'ftse', 'dax', 'n225', 'kospi', 'shanghai', 'hsi', 'nifty', 'vix', 'ust10y', 'dxy', 'gold', 'brent', 'wti']);
  const pct = (v) => sg(v, 0);
  renderScroll(root, write([
    () => { const M3 = rank(H.world.items, 'm3', (x) => x.t), us = H.world.items.find((x) => x.symbol === '^GSPC');
      const beat = W.all.filter((x) => x.y1 > us.y1).length;
      return { kicker: 'World stocks', title: up > W.all.length * 0.7 ? 'Most stock markets are higher than a year ago' : up < W.all.length * 0.3 ? 'Most stock markets are lower than a year ago' : 'Stock markets are split',
        body: [`${W.best[0].t} (${W.best[0].country}) leads with ${sg(W.best[0].y1)} over the year; ${W.all[W.all.length - 1].t} (${W.all[W.all.length - 1].country}) trails with ${sg(W.all[W.all.length - 1].y1)}. The S&P 500 is ${move(us.y1)}, and ${beat} of the other ${W.all.length - 1} did better.`,
          `Over three months the best was ${M3.best[0].t} (${sg(M3.best[0].m3)}) and the worst ${M3.all[M3.all.length - 1].t} (${sg(M3.all[M3.all.length - 1].m3)}). Changes are in local currency, without dividends.`],
        link: ['#markets?s=world', 'World indexes'], chartTitle: 'Best and worst indexes over a year, %', rows: ends(W, 'y1'), rowFmt: pct }; },
    () => stocks(mk, null),
    () => { const C = rank(H.commodities.items, 'y1'), gold = H.commodities.items.find((x) => x.t === 'Gold'), n = C.all.filter((x) => x.y1 > 0).length;
      return { kicker: 'Commodities', title: n > C.all.length * 0.65 ? 'Commodities are mostly dearer' : n < C.all.length * 0.35 ? 'Commodities are mostly cheaper' : 'Commodities are pulling apart',
        body: [`${n} of ${C.all.length} commodities cost more than a year ago. ${C.best[0].t} rose most (${sg(C.best[0].y1)}) and ${lc(C.all[C.all.length - 1].t)} fell most (${sg(C.all[C.all.length - 1].y1)}).`,
          gold ? `Gold trades at ${fmt.usd(gold.px, 0)} an ounce, ${move(gold.y1)} on a year.` : ''],
        link: ['#markets?s=commodities', 'Commodities'], chartTitle: 'Best and worst commodities over a year, %', rows: ends(C, 'y1'), rowFmt: pct }; },
    () => { if (!wr) return null;
      const ks = ['US', 'GB', 'DE', 'JP', 'IN'], mv = Object.entries(wr.yields).map(([k, y]) => ({ k, n: y.name, ...yieldMoves(y) })), g = (k) => mv.find((x) => x.k === k), n = mv.filter((x) => x.y1 > 0).length, top = mv.slice().sort((a, b) => b.y1 - a.y1)[0];
      const P = Object.values(wr.policy).map((p) => { const s = p.steps, old = s.filter(([d]) => T(d) <= Date.now() - Y).pop(); return old ? s[s.length - 1][1] - old[1] : 0; }), hi = P.filter((x) => x > 0).length, lo = P.filter((x) => x < 0).length;
      const the = (x) => (/^(United|Euro)/.test(x) ? `the ${x.replace('Euro', 'euro')}` : x);
      return { kicker: 'Rates', title: n > mv.length * 0.7 ? 'Governments pay more to borrow' : n < mv.length * 0.3 ? 'Governments pay less to borrow' : 'Government borrowing costs are split',
        body: [`10-year yields are higher than a year ago in ${n} of ${mv.length} markets, with the largest move in ${the(top.n)} (${top.y1 >= 0 ? '+' : '−'}${Math.abs(top.y1).toFixed(0)} basis points). The US pays ${pc(g('US').last, 2)}, Germany ${pc(g('DE').last, 2)}, Japan ${pc(g('JP').last, 2)} and India ${pc(g('IN').last, 2)}.`,
          `Of ${P.length} central banks, ${hi} have a higher policy rate than a year ago and ${lo} a lower one.`],
        link: ['#markets?s=rates', 'Rates'], chartTitle: '10-year government bond yields, %', chart: { freq: 'd', x0: yearsAgo(10), yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v, 2), series: ks.map((k, i) => ({ name: wr.yields[k].name, color: [A, G, B, D, 'var(--ind-prof)'][i], points: wr.yields[k].points.map(([d, v]) => [T(d), v]) })) } }; },
    () => { const F = rank(H.forex.items, 'y1', (x) => x.name), n = F.all.filter((x) => x.y1 > 0).length, dx = (mk.series.dxy || []).map(([d, v]) => [T(d), v]), l = last(dx), c = (l[1] / at(dx, l[0] - Y)[1] - 1) * 100;
      return { kicker: 'Currencies', title: c > 2 ? 'The dollar is stronger' : c < -2 ? 'The dollar is weaker' : 'The dollar is steady',
        body: [`The dollar index is at ${l[1].toFixed(1)}, ${move(c)} on a year. ${n} of ${F.all.length} currencies gained against the dollar.`,
          `The ${F.best[0].name} did best (${sg(F.best[0].y1)}) and the ${F.all[F.all.length - 1].name} worst (${sg(F.all[F.all.length - 1].y1)}).`],
        link: ['#markets?s=forex', 'Forex'], chartTitle: 'Best and worst currencies against the dollar over a year, %', rows: ends(F, 'y1'), rowFmt: pct }; },
    () => { if (!we) return null;
      const C = we.fuels.crude, ys = we.years.map(String), y = ys[ys.length - 1], N = we.names, ex = Object.entries(C[y].exports), im = Object.entries(C[y].imports), cols = [A, B, G, D];
      return { kicker: 'Oil trade', title: `${N[im[0][0]]} buys ${pc((im[0][1] / C[y].total) * 100, 0)} of the crude that crosses borders`, body: [`In ${y}, ${list(ex.slice(0, 3).map(([c]) => N[c]))} sold the most crude; ${list(im.slice(0, 3).map(([c]) => N[c]))} bought the most.`, 'The map shows every large flow, year by year.'],
        link: ['#worldtrade', 'Global trade'], chartTitle: 'Crude oil bought from abroad, million tonnes', chart: { freq: 'y', zero: true, yFmt: (v) => v.toFixed(0), tipFmt: (v) => `${v.toFixed(0)} Mt`, series: im.slice(0, 4).map(([c], i) => ({ name: N[c], color: cols[i], points: ys.map((q) => [Date.UTC(+q, 6, 1), C[q].imports[c] || 0]) })) } }; }]));
  root.append(...pageCards([['#markets?s=equities', 'Equities', 'Heatmap of the largest US stocks and the 11 sectors'], ['#markets?s=world', 'World indexes', 'Thirty stock indexes on one map'],
    ['#markets?s=commodities', 'Commodities', 'Energy, metals and farm futures'], ['#energy', 'Energy', 'Live and spot prices, futures curves and stories'], ['#markets?s=rates', 'Rates', '10-year yields and policy rates around the world'], ['#markets?s=forex', 'Forex', 'The dollar index, USD/INR and 19 currencies'], ['#markets?s=risk', 'Country risk premiums', 'What investors ask for holding shares in each country, since 2000'], ['#markets?s=longrun', 'Long-run stock returns', 'A century of US stocks: most lose, a few make the gains'], ['#worldtrade', 'Global trade', 'Oil and gas flows on a map, and goods trade for 70 countries']]));
} };

// ---------------------------------------------------------------- Industries
// To add an industry: give it a row here, with a function that writes its chapters. Its sub-tab, its card on the
// "All industries" page and its row in the table follow from that.
const INDUSTRIES = [
  { id: 'banking', name: 'Banking', view: 'banking', scene: 'skyline', line: 56, about: 'Loans, deposits, profits, credit cards, mortgages, household wealth and investment banking',
    head: ['Banks, ', 'in one read'], load: () => Promise.all([load('banking.json'), get('macro.json')]), sub: ([b]) => { const L = b.fdic.lv, n = L.loans.length - 1; return `${b.fdic.banks[n].toLocaleString('en-US')} insured banks hold ${fmt.tn(L.assets[n] / 1000, 1)} of assets and earned ${fmt.bn(L.netinc[n])} in the latest quarter.`; }, write: banking },
  { id: 'oilgas', name: 'Oil and gas', view: 'oilgas', scene: 'oilfield', line: 7, about: 'Production, basins, wells, refining, LNG, trade and prices',
    head: ['Oil and gas, ', 'in one read'], load: () => Promise.all([load('oilgas.json'), get('macro.json'), get('live.json', { fresh: true })]), sub: ([o]) => `The US pumps ${(last(o.prod.crude.US)[1] / 1000).toFixed(1)} million barrels of crude and markets ${last(o.prod.gas.US)[1].toFixed(0)} billion cubic feet of gas a day.`, write: oilgas },
  { id: 'power', name: 'Power and utilities', view: 'power', scene: 'power', line: 10, about: 'Power plants, new projects, the grid, owners, utilities, rates and company values',
    head: ['Power, ', 'in one read'], load: () => Promise.all([load('power.json'), get('companies.json')]), sub: ([o]) => `${o.totals.plants.toLocaleString('en-US')} plants can make ${Math.round(o.totals.mw / 1000).toLocaleString('en-US')} GW, and developers plan ${Math.round(o.totals.planned_mw / 1000)} GW more.`, write: power },
];

function banking([b]) {
  const f = b.fdic, n = f.dates.length - 1, t = f.dates.map(T), lv = (k, s = 1) => t.map((x, i) => [x, f.lv[k][i] * s]).filter((p) => p[1] != null), rt = (k) => t.map((x, i) => [x, f.rt[k][i]]).filter((p) => p[1] != null);
  const g = (k) => (f.lv[k][n] / f.lv[k][n - 4] - 1) * 100, q = fmt.quarter(t[n]), d = (k) => f.rt[k][n] - f.rt[k][n - 4];
  const gr = (k) => t.map((x, i) => (i >= 4 ? [x, (f.lv[k][i] / f.lv[k][i - 4] - 1) * 100] : null)).filter(Boolean);
  const kinds = [['l_resid', 'home loans'], ['l_cre', 'commercial property'], ['l_ci', 'business loans'], ['l_nondep', 'loans to other lenders'], ['l_card', 'credit cards'], ['l_auto', 'car loans']];
  const fast = kinds.slice().sort((x, y) => g(y[0]) - g(x[0])), F = (k) => (b.fred?.[k] || []).map(([x, v]) => [T(x), v]);
  const y0 = b.nmdb?.out?.AVE_INTRATE?.all, mo = last(F('mort30')), dq = F('dq_card'), cre = F('dq_cre');
  const I = b.ib?.banks || {}, big = ['JPM', 'GS', 'MS', 'BAC', 'C'].filter((k) => I[k]), fees = (y) => big.reduce((a, k) => a + ['adv', 'ecm', 'dcm'].reduce((s, x) => s + ((I[k].series[x] || []).find((p) => p[0] === y)?.[1] || 0), 0), 0);
  return [
    { kicker: 'Lending', title: g('loans') > 5 ? 'Banks are lending freely' : g('loans') > 1 ? 'Lending is growing slowly' : 'Lending has stalled',
      body: [`Loans stand at ${fmt.tn(f.lv.loans[n] / 1000)}, ${move(g('loans'))} on a year (${q}). Deposits are ${move(g('deposits'))}.`, `${fast[0][1].charAt(0).toUpperCase() + fast[0][1].slice(1)} grew fastest (${sg(g(fast[0][0]))}) and ${fast[fast.length - 1][1]} slowest (${sg(g(fast[fast.length - 1][0]))}).`],
      link: ['#banking?s=loans', 'Loans'], chartTitle: 'Growth on a year, %', chart: { freq: 'q', zero: true, yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v), series: [{ name: 'Loans', color: A, points: gr('loans') }, { name: 'Deposits', color: B, points: gr('deposits') }] } },
    { kicker: 'Pricing', title: d('nim') > 0.05 ? 'Margins are widening' : d('nim') < -0.05 ? 'Margins are narrowing' : 'Margins are steady',
      body: [`Banks earn ${pc(f.rt.loan_yield[n], 2)} on loans and pay ${pc(f.rt.dep_cost[n], 2)} on deposits. The gap they keep across all their assets, the net interest margin, is ${pc(f.rt.nim[n], 2)}, against ${pc(f.rt.nim[n - 4], 2)} a year ago.`, `${pc(f.rt.nib_share[n])} of deposits earn no interest at all.`],
      link: ['#banking?s=pricing', 'Yields and costs'], chartTitle: 'What banks earn and pay, %', chart: { freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v, 2), series: [{ name: 'Loan yield', color: A, points: rt('loan_yield') }, { name: 'Net interest margin', color: G, points: rt('nim') }, { name: 'Cost of deposits', color: B, points: rt('dep_cost') }] } },
    { kicker: 'Profits', title: d('roe') > 0.5 ? 'Profits are improving' : d('roe') < -0.5 ? 'Profits are slipping' : 'Profits are holding',
      body: [`Banks made ${fmt.bn(f.lv.netinc[n])} in ${q}, a ${pc(f.rt.roe[n])} return on their shareholders' money, against ${pc(f.rt.roe[n - 4])} a year ago.`, `They spend ${f.rt.eff[n].toFixed(0)} cents to earn each dollar of revenue.`],
      link: ['#banking?s=profit', 'Profitability'], chartTitle: 'Return on equity, %', chart: { freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v), series: [{ name: 'Return on equity', color: A, type: 'bar', points: rt('roe') }] } },
    { kicker: 'Bad loans', title: d('nco_rate') > 0.05 ? 'More loans are going bad' : d('nco_rate') < -0.05 ? 'Fewer loans are going bad' : 'Bad loans are steady',
      body: [`Banks write off ${pc(f.rt.nco_rate[n], 2)} of their loans a year, and ${pc(f.rt.card_nco[n], 2)} on credit cards. ${dq.length ? `${pc(last(dq)[1], 2)} of card balances are 30 days late or more.` : ''}`, cre.length ? `Late payments on commercial property loans run at ${pc(last(cre)[1], 2)}.` : ''],
      link: ['#banking?s=quality', 'Asset quality'], chartTitle: 'Late payments, % of loans', chart: { freq: 'q', x0: yearsAgo(12), yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v, 2), series: [{ name: 'Credit cards', color: A, points: dq }, { name: 'Commercial property', color: B, points: cre }, { name: 'Home loans', color: G, points: F('dq_mtg') }] } },
    mo && y0 ? { kicker: 'Mortgages', title: mo[1] - last(y0)[1] > 1 ? 'Homeowners are locked in' : 'New and old mortgage rates are close',
      body: [`A new 30-year mortgage costs ${pc(mo[1], 2)}, while the average homeowner still pays ${pc(last(y0)[1], 2)}. ${mo[1] - last(y0)[1] > 1 ? 'Moving means giving up the cheaper loan, so fewer people sell.' : ''}`],
      link: ['#banking?s=mortgages', 'Mortgages'], chartTitle: 'Mortgage rates, %', chart: { freq: 'q', yFmt: (v) => `${v.toFixed(0)}%`, tipFmt: (v) => pc(v, 2), x0: T(y0[0][0]), series: [{ name: 'New 30-year loans', color: A, points: F('mort30') }, { name: 'All loans outstanding', color: B, points: y0.map(([x, v]) => [T(x), v]) }] } } : null,
    big.length ? (() => { const ys = [...new Set(I.JPM.series.adv.map((p) => p[0]))].sort(), y1 = ys[ys.length - 1], c = (fees(y1) / fees(y1 - 1) - 1) * 100;
      return { kicker: 'Investment banking', title: c > 5 ? 'Deal fees are recovering' : c < -5 ? 'Deal fees are falling' : 'Deal fees are flat', body: [`The five largest US investment banks earned ${fmt.bn(fees(y1) / 1000)} from advising on deals and selling shares and bonds in ${y1}, ${move(c, 0)} on ${y1 - 1}.`],
        link: ['#banking?s=ib', 'IB details'], chartTitle: 'Fees of the five largest, $ billions', chart: { freq: 'y', zero: true, yFmt: (v) => `$${v.toFixed(0)}B`, series: [{ name: 'Investment banking fees', color: A, type: 'bar', points: ys.map((y) => [Date.UTC(y, 6, 1), fees(y) / 1000]) }] } }; })() : null,
  ];
}

function oilgas([o, m, live]) {
  const p = (a, s = 1) => (a || []).map(([d, v]) => [T(d), v * s]).filter((x) => x[1] != null && Number.isFinite(x[1])), yoyOf = (s) => { const l = last(s), a = at(s, l[0] - Y + 10 * 864e5); return (l[1] / a[1] - 1) * 100; };
  const us = p(o.prod.crude.US, 1 / 1000), st = Object.keys(o.prod.crude).filter((k) => !['US'].includes(k)).map((k) => [k, last(o.prod.crude[k])[1]]).sort((a, b) => b[1] - a[1]);
  const nm = { TX: 'Texas', NM: 'New Mexico', GOM: 'the Gulf', ND: 'North Dakota', AK: 'Alaska', CO: 'Colorado', OK: 'Oklahoma', CA: 'California', WY: 'Wyoming' };
  const hist = (k) => p(o.steo.series[k]?.hist), perm = hist('crude_PM'), peakUS = us.reduce((a, x) => (x[1] > a[1] ? x : a), us[0]);
  const gas = p(o.prod.gas.US), ap = hist('gas_AP'), gp = hist('gas_PM'), ha = hist('gas_HA'), lng = p(o.trade.lng_total), imp = p(o.trade.crude_imp, 1 / 1000), exp = p(o.trade.crude_exp, 1 / 1000);
  const top = (by) => Object.entries(by).map(([k, s]) => [k, s[s.length - 1]]).filter(([, x]) => x[0] === last(o.trade.crude_imp)[0]).sort((a, b) => b[1][1] - a[1][1]).slice(0, 3).map(([k]) => k);
  const wti = S(m, 'DCOILWTICO'), hhub = S(m, 'DHHNGSP'), util = p(o.refining.util.US), rigs = p(o.market.rigs_all);
  const dUS = yoyOf(us), dL = yoyOf(lng);
  return [
    { kicker: 'Crude output', title: last(us)[1] >= peakUS[1] ? 'US oil output is at a record' : last(us)[1] >= peakUS[1] * 0.99 ? 'US oil output is close to its record' : dUS > 1 ? 'US oil output is rising' : dUS < -1 ? 'US oil output is falling' : 'US oil output is flat',
      body: [`The US produced ${last(us)[1].toFixed(2)} million barrels of crude a day in ${fmt.month(last(us)[0])}, ${move(dUS)} on a year. The record is ${peakUS[1].toFixed(2)} million, in ${fmt.month(peakUS[0])}.`, `The biggest producers are ${list(st.slice(0, 3).map(([k, v]) => `${nm[k] || k} (${(v / 1000).toFixed(1)} million)`))}.`],
      link: ['#oilgas?s=snapshot', 'Oil and gas snapshot'], chartTitle: 'US crude output, million barrels a day', chart: { freq: 'm', x0: yearsAgo(20), yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2), series: [{ name: 'Crude output', color: A, points: us }] } },
    { kicker: 'Basins', title: `The Permian pumps ${pc((last(perm)[1] / last(hist('crude_PUS'))[1]) * 100, 0)} of US crude`,
      body: [`This one basin in Texas and New Mexico makes ${last(perm)[1].toFixed(2)} million barrels a day (EIA estimate for ${fmt.month(last(perm)[0])}), ${move(yoyOf(perm))} on a year.`, rigs.length ? `${last(rigs)[1].toFixed(0)} rigs are drilling for oil and gas across the country, ${move(yoyOf(rigs), 0)} on a year: wells now produce so much more that output no longer follows the rig count closely.` : ''],
      link: ['#oilgas?s=basins', 'Basins'], chartTitle: 'Crude output by basin, million barrels a day', chart: { freq: 'm', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2), series: [{ name: 'Permian', color: A, points: perm }, { name: 'Bakken', color: B, points: hist('crude_BK') }, { name: 'Eagle Ford', color: G, points: hist('crude_EF') }] } },
    { kicker: 'Natural gas', title: yoyOf(gas) > 1 ? 'Gas output keeps climbing' : yoyOf(gas) < -1 ? 'Gas output is falling' : 'Gas output is flat',
      body: [`The US marketed ${last(gas)[1].toFixed(1)} billion cubic feet of gas a day in ${fmt.month(last(gas)[0])}, ${move(yoyOf(gas))} on a year. Appalachia is the largest source at ${last(ap)[1].toFixed(1)}, then the Permian at ${last(gp)[1].toFixed(1)}.`],
      link: ['#oilgas?s=basins', 'Basins'], chartTitle: 'Gas output by basin, billion cubic feet a day', chart: { freq: 'm', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), series: [{ name: 'Appalachia', color: A, points: ap }, { name: 'Permian', color: B, points: gp }, { name: 'Haynesville', color: G, points: ha }] } },
    { kicker: 'LNG', title: dL > 5 ? 'Gas exports are surging' : dL > 0 ? 'Gas exports are growing' : 'Gas exports have dipped',
      body: [`The US shipped ${last(lng)[1].toFixed(1)} billion cubic feet a day as liquefied gas in ${fmt.month(last(lng)[0])}, ${move(dL)} on a year. That is ${pc((last(lng)[1] / (at(gas, last(lng)[0])?.[1] || last(gas)[1])) * 100, 0)} of all the gas it produced.`],
      link: ['#oilgas?s=trade', 'LNG and trade'], chartTitle: 'LNG exports, billion cubic feet a day', chart: { freq: 'm', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1), series: [{ name: 'LNG exports', color: A, points: lng }] } },
    { kicker: 'Oil trade', title: last(exp)[1] > last(imp)[1] ? 'The US sells more crude than it buys' : 'The US still buys more crude than it sells',
      body: [`Imports ran at ${last(imp)[1].toFixed(1)} million barrels a day and exports at ${last(exp)[1].toFixed(1)} in ${fmt.month(last(imp)[0])}. The largest suppliers were ${list(top(o.trade.imp_by))}.`, 'Refineries were built for heavier foreign oil than shale wells produce, which is why trade runs both ways.'],
      link: ['#oilgas?s=trade', 'LNG and trade'], chartTitle: 'Crude trade, million barrels a day', chart: { freq: 'm', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2), series: [{ name: 'Imports', color: B, points: imp }, { name: 'Exports', color: A, points: exp }] } },
    { kicker: 'Prices', title: yoyOf(wti) > 5 ? 'Oil costs more than a year ago' : yoyOf(wti) < -5 ? 'Oil costs less than a year ago' : 'Oil is close to where it was a year ago',
      body: [`${live?.quotes?.wti ? `WTI futures trade at ${fmt.usd(live.quotes.wti.price)} a barrel. ` : ''}The latest spot price is ${fmt.usd(last(wti)[1])} (${fmt.date(last(wti)[0])}), ${move(yoyOf(wti))} on a year. Natural gas is ${fmt.usd(last(hhub)[1])}, ${move(yoyOf(hhub))}.`, util.length ? `Refineries ran at ${pc(last(util)[1])} of capacity in ${fmt.month(last(util)[0])}.` : ''],
      link: ['#oilgas?s=markets', 'Markets'], chartTitle: 'WTI crude, $ a barrel', chart: { freq: 'd', x0: yearsAgo(5), yFmt: (v) => `$${v.toFixed(0)}`, tipFmt: (v) => fmt.usd(v), series: [{ name: 'WTI spot', color: A, points: wti }] } },
  ];
}

function power([o, co]) {
  const y12 = (a, k = 0.001) => a.slice(11).map(([d], i) => [T(d), a.slice(i, i + 12).reduce((x, p) => x + p[1], 0) * k]), g = o.hist['T07.02A'], sl = o.hist['T07.06'], pr = o.hist['T09.08'];
  const all = y12(g.ELETPUS), src = { Gas: 'NGETPUS', Nuclear: 'NUETPUS', Coal: 'CLETPUS', Wind: 'WYETPUS', Solar: 'SOETPUS' }, S12 = Object.fromEntries(Object.entries(src).map(([k, v]) => [k, y12(g[v])]));
  const sh = (k) => (last(S12[k])[1] / last(all)[1]) * 100, top = Object.keys(src).sort((a, b) => sh(b) - sh(a)), chg = (s, yrs = 1) => { const l = last(s), a = at(s, l[0] - yrs * Y + 10 * 864e5); return (l[1] / a[1] - 1) * 100; };
  const sold = y12(sl.ESTCPUS), biz = y12(sl.ESCCPUS), home = y12(sl.ESRCPUS), res = pr.ESRCUUS.map(([d, v]) => [T(d), v]), ind = pr.ESICUUS.map(([d, v]) => [T(d), v]);
  const add = Object.fromEntries(['solar', 'storage', 'gas', 'wind', 'nuclear'].map((f) => [f, Object.values(o.planned).reduce((a, y) => a + y[f], 0) / 1000])), ord = Object.keys(add).sort((a, b) => add[b] - add[a]), nm = { solar: 'solar', storage: 'batteries and other storage', gas: 'gas', wind: 'wind', nuclear: 'nuclear' };
  const when = fmt.month(last(all)[0]), st = Object.entries(o.bills).filter(([s]) => !['U.S. Total', 'New England', 'Middle Atlantic', 'East North Central', 'West North Central', 'South Atlantic', 'East South Central', 'West South Central', 'Mountain', 'Pacific Contiguous', 'Pacific Noncontiguous'].includes(s)).sort((a, b) => b[1].res[2] - a[1].res[2]);
  const P = co?.power?.items || [], tot = P.reduce((a, x) => a + x.cap, 0), G = o.groups;
  return [
    { kicker: 'What makes the power', title: `${top[0]} makes ${pc(sh(top[0]), 0)} of US electricity`, body: [`${top[1]} made ${pc(sh(top[1]), 0)} in the 12 months to ${when} and ${lc(top[2])} ${pc(sh(top[2]), 0)}. Wind and solar made ${pc(sh('Wind') + sh('Solar'), 0)} together.`, `Ten years earlier coal made ${pc((at(S12.Coal, last(all)[0] - 10 * Y + 10 * 864e5)[1] / at(all, last(all)[0] - 10 * Y + 10 * 864e5)[1]) * 100, 0)}.`],
      link: ['#power?s=snapshot', 'Power snapshot'], chartTitle: 'Electricity made, TWh over 12 months', chart: { freq: 'm', x0: yearsAgo(20), zero: true, yFmt: (v) => v.toFixed(0), series: [{ name: 'Gas', color: A, points: S12.Gas }, { name: 'Coal', color: D, points: S12.Coal }, { name: 'Nuclear', color: B, points: S12.Nuclear }, { name: 'Wind and solar', color: 'var(--color-ok)', points: S12.Wind.map(([t, v], i) => [t, v + S12.Solar[i][1]]) }] } },
    { kicker: 'Demand', title: chg(sold) > 1 ? 'Demand for power is growing again' : chg(sold) < -1 ? 'Demand for power is falling' : 'Demand for power is flat', body: [`Sales were ${move(chg(sold))} in the 12 months to ${fmt.month(last(sold)[0])}. Over five years, sales to businesses, which include data centers, are ${move(chg(biz, 5))} and sales to homes ${move(chg(home, 5))}.`],
      link: ['#power?s=snapshot', 'Power snapshot'], chartTitle: 'Electricity sold, TWh over 12 months', chart: { freq: 'm', x0: yearsAgo(20), yFmt: (v) => v.toFixed(0), series: [{ name: 'Homes', color: B, points: home }, { name: 'Businesses', color: A, points: biz }] } },
    { kicker: 'Coming next', title: `${Math.round(o.totals.planned_mw / 1000)} GW is planned, most of it ${nm[ord[0]]} and ${nm[ord[1]]}`, body: [`That is ${pc((o.totals.planned_mw / o.totals.mw) * 100, 0)} of what exists today. ${pc((o.totals.building_mw / o.totals.planned_mw) * 100, 0)} of it is being built or tested; the rest may be delayed or dropped.`],
      link: ['#power?s=coming', 'Coming online'], chartTitle: 'Planned capacity, GW', rows: ord.map((f) => ({ label: nm[f].charAt(0).toUpperCase() + nm[f].slice(1), v: add[f] })), rowFmt: (v) => v.toFixed(0) },
    { kicker: 'What it costs', title: `Homes pay ${last(res)[1].toFixed(1)} cents a kilowatt-hour`, body: [`That is ${move(chg(res))} on a year and ${move(chg(res, 5), 0)} on five. Industry pays ${last(ind)[1].toFixed(1)} cents.`, `In ${o.util_year}, homes in ${st[0][0]} paid ${st[0][1].res[2].toFixed(1)} cents and homes in ${last(st)[0]} ${last(st)[1].res[2].toFixed(1)}.`],
      link: ['#power?s=rates', 'Utilities and rates'], chartTitle: 'Average price, cents a kWh', chart: { freq: 'm', x0: yearsAgo(20), yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2), series: [{ name: 'Homes', color: A, points: res }, { name: 'Industry', color: B, points: ind }] } },
    { kicker: 'Who owns it', title: `${G[0].n} owns the most, with ${pc((G[0].mw / o.totals.mw) * 100)}`, body: [`Ownership is spread thin: ${o.owner_count.toLocaleString('en-US')} companies, cities and agencies own at least part of a plant, and the ten largest groups hold ${pc((G.slice(0, 10).reduce((a, x) => a + x.mw, 0) / o.totals.mw) * 100, 0)}.`, P.length ? `${P.length} listed companies in and around the industry are worth ${fmt.tn(tot / 1000, 1)} together. The largest is ${P[0].name}.` : ''],
      link: ['#power?s=owners', 'Who owns it'], chartTitle: 'Largest owners, GW', rows: G.slice(0, 8).map((x) => ({ label: x.n, v: x.mw / 1000 })), rowFmt: (v) => v.toFixed(0) },
  ];
}

export const industries = {
  SUBS: [['all', 'All industries'], ...INDUSTRIES.map((x) => [x.id, x.name])],
  async render(root, params, { sub }) {
    const it = INDUSTRIES.find((x) => x.id === sub);
    if (it) {
      const d = await it.load();
      page(root, { title: 'Industry overview', seed: 73, intro: `${it.name}: the main points, each with a link to the full page.`, scene: it.scene, kicker: `US · Industry overview · ${it.name}`, head: it.head, sub: it.sub(d) });
      let chs = [];
      try { chs = it.write(d).filter(Boolean); } catch (e) { console.error(e); root.append(failed(it.name, e)); }
      if (chs.length) renderScroll(root, chs);
      root.append(...section(`Go deeper on ${lc(it.name)}`, it.about, h('nav', { class: 'ov-links' }, h('a', { href: `#${it.view}` }, h('b', {}, `${it.name}: full section`), h('span', {}, it.about)))));
      return;
    }
    const [g, sm] = await Promise.all([load('gdp_industry.json'), get('sector_mix.json')]);
    const { an, n, rows, list: L } = sectorsOf(g), y1 = an.periods[n], by = L.slice().sort((a, b) => b.va - a.va);
    const cagr = (r, k) => { let x = 1; for (let i = n - k + 1; i <= n; i++) x *= 1 + r.growth[i] / 100; return (x ** (1 / k) - 1) * 100; };
    const real = rows.filter((r) => r.line < 89).map((r) => ({ r, g1: r.growth[n], g10: cagr(r, 10) })), hot = real.slice().sort((a, b) => b.g1 - a.g1), long = real.slice().sort((a, b) => b.g10 - a.g10);
    page(root, { title: 'Industry overview', seed: 73, intro: 'Every US industry side by side, then a closer read of the ones built out so far. More are on the way.', scene: 'industries', kicker: 'US · Industry overview',
      head: ['Every industry, ', 'side by side'], sub: `${by[0].name} is the largest at ${pc(by[0].share)} of GDP; ${lc(shortIndustry(hot[0].r.name))} grew fastest in ${y1} (${sg(hot[0].g1)} after inflation).` });
    const nice = (x) => shortIndustry(x.r.name);
    renderScroll(root, write([() => makes(g),
      { kicker: 'Fast and slow', title: `${nice(hot[0])} grew fastest in ${y1}`, body: [`After inflation, ${lc(nice(hot[0]))} grew ${pc(hot[0].g1)} and ${lc(nice(hot[1]))} ${pc(hot[1].g1)}. ${nice(hot[hot.length - 1])} did worst at ${sg(hot[hot.length - 1].g1)}.`,
        `Over ten years the leader is ${lc(nice(long[0]))}, at ${pc(long[0].g10)} a year.`], link: ['#economy?s=industries', 'GDP by industry'], chartTitle: `Real growth in ${y1}, %`, rows: [...hot.slice(0, 5), ...hot.slice(-4)].map((x) => ({ label: nice(x), v: x.g1 })), rowFmt: (v) => sg(v, 0) },
      () => { const c = L.slice().sort((a, b) => b.contrib - a.contrib), tot = an.rows[0].growth[n]; return { kicker: 'Who drives growth', title: `${c[0].name} added the most to growth`, body: [`The economy grew ${pc(tot)} in ${y1}. ${c[0].name} supplied ${c[0].contrib.toFixed(2)} points of that and ${lc(c[1].name)} ${c[1].contrib.toFixed(2)}.`, c[c.length - 1].contrib < 0 ? `${c[c.length - 1].name} subtracted ${Math.abs(c[c.length - 1].contrib).toFixed(2)}.` : ''],
        link: ['#economy?s=industries', 'GDP by industry'], chartTitle: `Points added to ${y1} growth`, rows: c.slice(0, 9).map((x) => ({ label: x.name, v: x.contrib })), rowFmt: (v) => v.toFixed(1) }; },
      () => sm && margins(sm)]));
    root.append(...section('Built out so far', 'Each has its own overview above and a full section on the left-hand menu.', h('nav', { class: 'ov-links' }, INDUSTRIES.map((x) => h('a', { href: `#industries?s=${x.id}` }, h('b', {}, x.name), h('span', {}, x.about))))));
    root.append(...section('Every industry in one table', `BEA industry accounts for ${y1}. Growth is after inflation.`, table([
      { label: 'Industry', get: (x) => { const i = INDUSTRIES.find((k) => k.line === x.line); return i ? h('a', { href: `#industries?s=${i.id}` }, i.name) : shortIndustry(x.name); } },
      { label: 'Value added', num: true, get: (x) => (x.va[n] >= 1e6 ? fmt.tn(x.va[n] / 1e6) : fmt.bn(x.va[n] / 1000)) }, { label: 'Share of GDP', num: true, get: (x) => pc(x.share[n]) },
      { label: `Growth ${y1}`, num: true, get: (x) => sg(x.growth[n]), tone: (x) => (x.growth[n] > 0 ? 'up' : 'down') }, { label: 'Growth a year, 10 yrs', num: true, get: (x) => sg(cagr(x, 10)) },
      { label: `Share since ${an.periods[0]}`, num: true, get: (x) => `${sg(x.share[n] - x.share[0], 1, '')} pts` },
    ], [...rows, ...INDUSTRIES.map((i) => an.rows.find((r) => r.line === i.line))].sort((a, b) => b.va[n] - a.va[n])),
    note(`Source: BEA, GDP by industry, release of ${g.published}. Banking is the line for banks and credit, part of finance; oil and gas is extraction only, part of mining. Company profits come from SEC filings.`)));
  },
};

function margins(sm) {
  const y = String(sm.years[sm.years.length - 1]), r = sm.sectors.filter((s) => s !== 'Unclassified').map((s) => ({ label: s, v: (sm.by_year[y][s].ni / sm.by_year[y][s].rev) * 100 })).sort((a, b) => b.v - a.v), e = r[r.length - 1];
  return { kicker: 'Who keeps the most', title: `${r[0].label} ${r[0].label.endsWith('s') ? 'keep' : 'keeps'} the most of each dollar`, body: [`US-listed companies in ${lc(r[0].label)} turned ${pc(r[0].v)} of their ${y} revenue into profit, against ${pc(e.v)} in ${lc(e.label)}.`],
    link: ['#sectormix', 'US sector mix'], chartTitle: `Net profit as a share of revenue, ${y}, %`, rows: r.slice(0, 11), rowFmt: (v) => `${v.toFixed(0)}%` };
}
