// The front page: what the site is for, and how an economy works, told with the same official figures for many countries.
import { h, timeChart, legend } from '../charts.js';
import { load, T, at, last, fmt } from '../data.js';
import { section, panels, panel, control, select, table, note, failed } from '../ui.js';
import { renderScroll } from '../scrollstory.js';
import { liveCells, LIVE_ALL } from './overview.js';
import { curveFan } from '../fan.js';
import { write } from './groups.js';
import { controls } from './common.js';

const YR = 365 * 864e5, A = 'var(--color-accent)', B = 'var(--series-1)', G = 'var(--series-3)', D = 'var(--color-ok)';
const pc = (v, d = 1) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const the = (n) => (/^(United|Euro)/.test(n) ? `the ${n.replace('Euro', 'euro')}` : n);
const Cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const SHORT = { CH: 'Switz.', KR: 'Korea', ZA: 'S. Africa', GB: 'UK', US: 'US' };
const HOME = { US: '#econhome', GB: '#uk-home', IN: '#in-home' };

// what the site holds, by the question it answers
const DOORS = [
  ['What are the world\'s markets doing?', [['#globalmarkets', 'Global markets', 'Stocks, commodities, energy, interest rates and currencies around the world, with quotes through the day'], ['#worldtrade', 'Global trade', 'Who sells what to whom, and the ships that carry it'], ['#outlook', '2027 outlook', 'What the big banks expect next, and how good their past forecasts were']]],
  ['How does a country\'s economy work?', [['#econhome', 'United States', 'Growth, jobs, prices, the Fed, 50 states, the federal budget, banks and oil'], ['#uk-home', 'United Kingdom', 'Growth, the City, health, energy bills, 12 nations and regions, and the public finances'], ['#in-home', 'India', 'Growth, services, the monsoon, oil, digital payments, 36 states and territories, and the public finances']]],
  ['New to this?', [['#guide', 'Field guide', 'Plain explanations of the terms, with examples you can move'], ['#overlay', 'Overlay lab', 'Put any two series on one chart and see what leads what']]],
];

function chapters(W, R, M) {
  const d = W.data, y = String(W.year), nm = (c) => W.names[c], v = (k, c, yr = y) => d[k]?.[c]?.[yr];
  const lone = Object.keys(W.names).filter((c) => c !== 'WORLD' && c !== 'XM');
  const rank = (k) => lone.filter((c) => v(k, c) != null).sort((a, b) => v(k, b) - v(k, a));
  const ln = (k, c, color) => ({ name: nm(c), color, points: Object.entries(d[k][c]).map(([t, x]) => [Date.UTC(+t, 6, 1), x]) });
  const src = `Source: IMF, ${W.vintage.match(/\((.*)\)/)?.[1] || ''}`;
  // a policy rate holds until the next change
  const steps = (c) => { const s = R.policy[c].steps.map(([t, x]) => [T(t), x]), out = []; s.forEach((p, i) => { if (i) out.push([p[0] - 1, s[i - 1][1]]); out.push(p); }); out.push([Date.now(), s[s.length - 1][1]]); return out; };
  const yl = (c) => R.yields[c].points.map(([t, x]) => [T(t), x]);
  return write([
    () => { const by = rank('size'), w = v('size', 'WORLD'), g = rank('growth').filter((c) => by.slice(0, 10).includes(c)), share = (c) => pc((v('size', c) / w) * 100, 0);
      return { kicker: 'Making things', title: 'It starts with what people make', body: [
        `Every loaf baked, house built and patient treated in a year, added up, is a country's GDP. The world's comes to $${(w / 1000).toFixed(0)} trillion. ${Cap(the(nm(by[0])))} makes ${share(by[0])} of it and ${nm(by[1])} ${share(by[1])}.`,
        `Size decides who moves the world. Growth decides who is catching up: of the ten largest economies, ${the(nm(g[0]))} is growing fastest, at ${pc(v('growth', g[0]))}, and ${the(nm(g[g.length - 1]))} slowest, at ${pc(v('growth', g[g.length - 1]))}.`],
      link: ['#econhome', 'the US economy, end to end'], chartTitle: `GDP in ${y} (estimate), $ trillion. ${src}`, rows: by.slice(0, 10).map((c) => ({ label: nm(c), v: v('size', c) / 1000 })), rowFmt: (x) => `$${x.toFixed(1)}T` }; },
    () => { const pk = Object.entries(d.inflation.WORLD).filter(([t]) => +t >= 2015).reduce((a, b) => (b[1] > a[1] ? b : a));
      return { kicker: 'Prices', title: 'When spending outruns supply, prices rise', body: [
        `People with money chase the goods and workers there are. If there are too few of either, prices and wages climb. It can happen everywhere at once: in ${pk[0]} world prices rose ${pc(pk[1])} in a single year.`,
        `This year they are rising ${pc(v('inflation', 'US'))} in the United States, ${pc(v('inflation', 'GB'))} in the United Kingdom and ${pc(v('inflation', 'JP'))} in Japan. Most central banks aim for about two.`],
      link: ['#uk-economy?s=inflation', 'inflation in the UK'], chartTitle: `Consumer prices, % change a year. ${src}`, chart: { freq: 'y', yFmt: (x) => `${x.toFixed(0)}%`, tipFmt: (x) => pc(x), x0: Date.UTC(2005, 0, 1), series: [ln('inflation', 'US', A), ln('inflation', 'GB', B), ln('inflation', 'XM', G), ln('inflation', 'JP', D)] } }; },
    () => { const P = Object.keys(R.policy), now = (c) => last(R.policy[c].steps)[1], was = (c) => { const s = R.policy[c].steps.filter(([t]) => T(t) <= Date.now() - YR); return s.length ? last(s)[1] : null; };
      const up = P.filter((c) => was(c) != null && now(c) > was(c)), dn = P.filter((c) => was(c) != null && now(c) < was(c));
      return { kicker: 'Money', title: 'Central banks answer with interest rates', body: [
        'A central bank cannot bake bread or build houses. What it can do is change the price of borrowing. Raise it, and people put off the car, the extension, the new factory; spending cools and so do prices. Cut it, and the reverse.',
        `Of the ${P.length} central banks followed here, ${up.length} ${up.length === 1 ? 'has' : 'have'} a higher rate than a year ago and ${dn.length} a lower one. The Federal Reserve is at ${pc(now('US'), 2)}, the Bank of England at ${pc(now('GB'), 2)} and the Bank of Japan at ${pc(now('JP'), 2)}.`],
      link: ['#markets?s=rates', 'interest rates around the world'], chartTitle: 'Central bank policy rates, %', chart: { freq: 'd', yFmt: (x) => `${x.toFixed(0)}%`, tipFmt: (x) => pc(x, 2), series: [['US', A], ['GB', B], ['XM', G], ['JP', D]].map(([c, color]) => ({ name: R.policy[c].name, color, points: steps(c) })) } }; },
    () => { const q = (c) => last(yl(c))[1], x0 = Object.keys(R.yields).filter((c) => c !== 'XM').sort((a, b) => q(a) - q(b));
      return { kicker: 'Bonds', title: 'Then lenders pass their own judgement', body: [
        'A central bank sets the rate for tonight. The rate for the next ten years is set by everyone who lends: pension funds, banks, other governments. They ask what inflation will do and whether they will be paid back in money that still buys something.',
        `Today they lend to ${the(nm(x0[0]))} for ten years at ${pc(q(x0[0]), 2)} and ask ${pc(q(x0[x0.length - 1]), 2)} of ${the(nm(x0[x0.length - 1]))}. Mortgages, company loans and share prices all take their cue from that rate.`],
      link: ['#rates?s=yields', 'the US yield curve on any day'], chartTitle: 'Ten-year government bond yields, %', chart: { freq: 'd', yFmt: (x) => `${x.toFixed(0)}%`, tipFmt: (x) => pc(x, 2), series: [['US', A], ['GB', B], ['DE', G], ['JP', D]].map(([c, color]) => ({ name: R.yields[c].name, color, points: yl(c) })) } }; },
    () => { const r = rank('balance'), neg = r.filter((c) => v('balance', c) < 0), worst = r[r.length - 1];
      return { kicker: 'Budgets', title: 'Governments spend more than they collect', body: [
        `Taxes come in, and pensions, hospitals, schools and armies go out. In ${y} ${neg.length} of the ${r.length} governments here spend more than they raise. ${Cap(the(nm(worst)))} has the widest gap, at ${pc(-v('balance', worst))} of a year's output.`,
        'A deficit can carry a country through a slump. Run year after year in good times too, it becomes a habit that lenders start to charge for.'],
      link: ['#uk-fiscal?s=budget', 'the UK budget'], chartTitle: `Government balance in ${y} (estimate), % of GDP. ${src}`, rows: r.map((c) => ({ label: nm(c), v: v('balance', c) })), rowFmt: (x) => pc(x) }; },
    () => { const y0 = Object.keys(d.debt.US)[0], c4 = ['US', 'GB', 'JP', 'DE'], ch = c4.map((c) => [c, v('debt', c) - v('debt', c, y0)]).sort((a, b) => b[1] - a[1]);
      return { kicker: 'Debt', title: 'Debt is every past deficit, added up', body: [
        `Since ${y0} government debt has gone from ${pc(v('debt', 'US', y0), 0)} of a year's output to ${pc(v('debt', 'US'), 0)} in the United States and from ${pc(v('debt', 'GB', y0), 0)} to ${pc(v('debt', 'GB'), 0)} in the United Kingdom. ${nm(ch[ch.length - 1][0])}'s has ${ch[ch.length - 1][1] > 3 ? 'risen least of the four charted' : ch[ch.length - 1][1] < -3 ? 'come down' : 'barely moved'}.`,
        'This is where the circle closes. The more a country owes, the more each rise in interest rates costs it, and the less is left for everything else.'],
      link: ['#fiscal?s=debt', 'US federal debt'], chartTitle: `General government debt, % of GDP. ${src}`, chart: { freq: 'y', yFmt: (x) => `${x.toFixed(0)}%`, tipFmt: (x) => pc(x), series: [ln('debt', 'US', A), ln('debt', 'GB', B), ln('debt', 'DE', G), ln('debt', 'JP', D)] } }; },
    () => { const r = rank('current'), up = r.slice(0, 2), dn = r.slice(-2).reverse(), usd = (c) => (v('current', c) / 100) * v('size', c), big = lone.filter((c) => v('current', c) != null).sort((a, b) => usd(a) - usd(b));
      return { kicker: 'The rest of the world', title: 'One country\'s shortfall is another\'s savings', body: [
        `No economy is an island, not even the ones that are. A country that buys more than it earns has to borrow the difference from one that does the opposite. In dollars, ${the(nm(big[0]))} runs the largest shortfall and ${the(nm(big[big.length - 1]))} the largest surplus.`,
        `Measured against its own size, ${the(nm(up[0]))} earns most from the world and ${the(nm(dn[0]))} leans on it most.`],
      link: ['#worldtrade', 'who trades what with whom'], chartTitle: `Current account in ${y} (estimate), % of GDP. ${src}`, rows: r.map((c) => ({ label: nm(c), v: v('current', c) })), rowFmt: (x) => pc(x) }; },
    () => { const S = M.series, t0 = Date.now() - 5 * YR, re = (k) => { const p = S[k].map(([t, x]) => [T(t), x]), b = at(p, t0) || p[0]; return p.filter((q) => q[0] >= b[0]).map(([t, x]) => [t, (x / b[1]) * 100]); };
      const it = [['spx', 'S&P 500', A], ['n225', 'Nikkei 225', B], ['gold', 'Gold', G], ['dxy', 'US dollar index', D]].map(([k, name, color]) => ({ name, color, points: re(k) })), by = it.slice().sort((a, b) => last(b.points)[1] - last(a.points)[1]);
      return { kicker: 'Markets', title: 'Markets put a price on all of it, every day', body: [
        'Growth, prices, interest rates, debt and trade all end up in a price: of a share, a barrel, an ounce, a currency. That is why a jobs report in Washington can move a pension in Tokyo the same day.',
        `Of these four, ${by[0].name === 'Gold' ? 'gold' : `the ${by[0].name}`} has done best over five years and ${by[3].name === 'Gold' ? 'gold' : `the ${by[3].name}`} least.`],
      link: ['#globalmarkets', 'global markets today'], chartTitle: 'Five years ago = 100', chart: { freq: 'd', yFmt: (x) => x.toFixed(0), x0: t0, series: it } }; },
  ]);
}

// two countries, the same questions
function compare(root, W, R, params, setParam) {
  const d = W.data, y = String(W.year), codes = Object.keys(W.names).filter((c) => c !== 'WORLD');
  let a = codes.includes(params.get('a')) ? params.get('a') : 'US', b = codes.includes(params.get('b')) ? params.get('b') : 'GB', k = 'debt';
  const EURO = ['DE', 'FR', 'IT', 'ES'], pol = (c) => { const p = R.policy[EURO.includes(c) ? 'XM' : c]; return p ? last(p.steps)[1] : null; }, y10 = (c) => { const p = R.yields[c]; return p ? last(p.points)[1] : null; };
  const f1 = (x) => pc(x), rows = [['size', 'What it makes in a year (GDP)', (x) => `$${(x / 1000).toFixed(2)}T`], ['growth', 'Growth, after inflation', f1], ['inflation', 'Inflation', f1], ['unemployment', 'Unemployment', f1], ['policy', 'Central bank rate', (x) => pc(x, 2)], ['y10', 'Ten-year government bond yield', (x) => pc(x, 2)], ['balance', 'Government balance, % of GDP', f1], ['debt', 'Government debt, % of GDP', f1], ['current', 'Current account, % of GDP', f1]];
  const get = (key, c) => (key === 'policy' ? pol(c) : key === 'y10' ? y10(c) : d[key]?.[c]?.[y]);
  const tb = panel(`Side by side, ${y}`, `${W.vintage}; central banks; rates are the latest`), ch = panel('', 'Select a row to change the chart'), foot = h('p', { class: 'note' });
  tb.body.classList.remove('chart');
  const pts = (key, c) => (key === 'policy' ? R.policy[EURO.includes(c) ? 'XM' : c]?.steps || [] : key === 'y10' ? R.yields[c]?.points || [] : Object.entries(d[key]?.[c] || {}).map(([t, x]) => [`${t}-07-01`, key === 'size' ? x / 1000 : x])).map(([t, x]) => [T(t), x]);
  const draw = () => {
    const show = (key, c, f) => { const x = get(key, c); return x == null ? 'n/a' : f(x); };
    tb.body.replaceChildren(table([{ label: '', get: (r) => r[1] }, { label: W.names[a], num: true, get: (r) => show(r[0], a, r[2]) }, { label: W.names[b], num: true, get: (r) => show(r[0], b, r[2]) }, { label: 'World', num: true, get: (r) => (['policy', 'y10', 'current'].includes(r[0]) ? '' : show(r[0], 'WORLD', r[2])) }], rows, { selected: rows.findIndex((r) => r[0] === k), onRow: (r) => { k = r[0]; draw(); } }));
    const r = rows.find((x) => x[0] === k), daily = k === 'y10' || k === 'policy', f = k === 'size' ? (x) => `$${x.toFixed(0)}T` : (x) => `${x.toFixed(daily ? 1 : 0)}%`;
    ch.head.querySelector('h3').textContent = r[1];
    const series = [{ name: W.names[a], color: A, points: pts(k, a) }, { name: W.names[b], color: B, points: pts(k, b) }], lg = legend(series);
    if (ch.head.nextSibling?.classList?.contains('legend')) ch.head.nextSibling.replaceWith(lg); else ch.head.after(lg);
    timeChart(ch.body, { series, yFmt: f, tipFmt: k === 'size' ? (x) => `$${x.toFixed(2)}T` : (x) => pc(x, daily ? 2 : 1), freq: daily ? 'd' : 'y', label: r[1] });
    const own = [a, b].filter((c) => HOME[c]);
    foot.replaceChildren(...(own.length ? ['Go deeper: ', ...own.flatMap((c, i) => [i ? ' and ' : '', h('a', { href: HOME[c] }, W.names[c])]), '. '] : []), `Yearly figures come from the International Monetary Fund, which measures every country the same way, so they can differ a little from national figures elsewhere on this site. ${y} is the IMF's estimate.`);
  };
  const sel = (val, on, lab) => control(lab, select(codes.map((c) => [c, W.names[c]]), val, on, lab));
  root.append(...section('Put any two countries side by side', 'The same questions for each: what it makes, how fast prices rise, what it owes.', controls(sel(a, (x) => { a = x; setParam('a', x); draw(); }, 'Country'), sel(b, (x) => { b = x; setParam('b', x); draw(); }, 'Against')), panels(2, tb.node, ch.node), foot));
  draw();
}

export async function render(root, params, ctx) {
  const [W, R, M, live] = await Promise.all([load('world.json'), load('worldrates.json'), load('markets.json'), load('live.json', { fresh: true }).catch(() => null)].map((p) => p.catch((e) => { console.error(e); return null; })));
  if (!ctx.isCurrent()) return;
  const fan = h('div', { class: 'hero-art' });
  root.append(h('header', { class: 'hero view-head' }, fan, h('div', { class: 'hero-text' },
    h('p', { class: 'hero-kicker' }, new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })),
    h('h1', {}, 'The world economy, ', h('em', {}, 'one connected story')),
    h('p', { class: 'hero-sub' }, 'Why do prices rise? Who lends to governments, and what do they ask in return? Why does a decision in Washington change a mortgage in London? See how markets and whole countries work, in plain words and official figures.'),
    h('a', { class: 'hero-cue', href: '#story', onclick: (e) => { e.preventDefault(); document.getElementById('story')?.scrollIntoView({ behavior: 'smooth' }); } }, 'Start the story'))));
  if (R) { // each line is one month: what 15 governments paid to borrow for ten years, lowest to highest today
    const now = (c) => last(R.yields[c].points)[1], codes = Object.keys(R.yields).filter((c) => c !== 'XM').sort((x, y) => now(x) - now(y)), P = codes.map((c) => R.yields[c].points.map(([t, v]) => [T(t), v]));
    const end = Date.now(), curves = [];
    for (let k = 120; k >= 0; k--) { const t = new Date(end); t.setUTCMonth(t.getUTCMonth() - k); const vals = P.map((p) => at(p, t.getTime())?.[1] ?? null); if (vals.every((v) => v != null)) curves.push(vals); }
    curveFan(fan, codes.map((c) => SHORT[c] || W?.names[c] || c), curves, codes);
    root.append(h('p', { class: 'note hero-note' }, `Behind the title: what ${codes.length} governments pay to borrow for ten years, from ${W ? the(W.names[codes[0]]) : codes[0]} (${pc(now(codes[0]), 2)}) to ${W ? the(W.names[codes[codes.length - 1]]) : ''} (${pc(now(codes[codes.length - 1]), 2)}). Each faint line is one month of the past ten years; the latest is in orange.`));
  }
  const box = h('div', { class: 'panels readings ticker' }), tick = ['spx', 'stoxx', 'ftse', 'dax', 'n225', 'shanghai', 'hsi', 'nifty', 'ust10y', 'dxy', 'gold', 'brent'].map((k) => LIVE_ALL.find((x) => x[0] === k)), drawLive = (l) => box.replaceChildren(...liveCells(l, tick.filter(([k]) => l?.quotes?.[k])));
  if (live) { drawLive(live); root.append(box, h('p', { class: 'note' }, 'The small charts show today\'s trading; the dashed line is the previous close. Each index is in its own currency.')); const on = (e) => { if (ctx.isCurrent()) drawLive(e.detail); else window.removeEventListener('live', on); }; window.addEventListener('live', on); }
  root.append(h('div', { class: 'doors' }, DOORS.map(([q, items]) => h('section', { class: 'door' }, h('h2', {}, q), h('nav', { class: 'ov-links', 'aria-label': q }, items.map(([href, n, what]) => h('a', { href }, h('b', {}, n), h('span', {}, what))))))));
  if (W && R && M) {
    root.append(...section('How an economy works', 'Every country runs on the same few moving parts. Follow them round once and the news starts to make sense.'));
    renderScroll(root, chapters(W, R, M));
    compare(root, W, R, params, ctx.setParam);
  } else root.append(failed('World figures', new Error('not available')));
  root.append(...section('Why you can trust it', '', h('ul', { class: 'trust' },
    h('li', {}, h('b', {}, 'Official figures. '), 'Numbers come from statistics offices, central banks, finance ministries and international bodies, plus market prices from Yahoo Finance. ', h('a', { href: '#sources' }, 'Data sources'), ' lists them.'),
    h('li', {}, h('b', {}, 'Always current. '), 'Market prices refresh through the trading day and economic releases are picked up daily. The sentences are rewritten from the numbers each time you open a page.'),
    h('li', {}, h('b', {}, 'Checked. '), 'Figures the site works out itself are labelled, and compared with outside sources wherever one exists.'),
    h('li', {}, h('b', {}, 'Free. '), 'No account needed, and nothing here is investment advice.'))));
}
