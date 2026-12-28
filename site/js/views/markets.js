// Global markets: heatmaps of US equities, world indexes, commodities and currencies (rates: worldrates.js). Tile area is market size,
// tile colour is the move over 1 day, 3, 6 or 12 months. Index, gold and dollar history sit below.
import { h } from '../charts.js';
import { worldRates } from './worldrates.js';
import { neutralRate } from './rstar.js';
import { riskPremiums, longRun } from './lessons.js';
import { inventories } from './inventories.js';
import { load, T, fmt } from '../data.js';
import { viewHead, section, failed, note, seg, control } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { liveCells } from './overview.js';
import { treemap, heatKey } from '../treemap.js';

// the line under the page heading, one for each tab
const HEAD = {
  equities: 'How US shares are doing: a heatmap of the 75 largest companies or the 11 sectors, over a day, 3 months, 6 months or a year, and how the S&P 500, Nasdaq-100, Nikkei 225 and KOSPI compare over time.',
  world: 'How stock markets are doing outside and inside the US: 30 national indexes in the Americas, Europe, Asia, the Middle East and Africa, each in its own currency.',
  commodities: 'What raw materials cost: futures prices for energy, metals, crops and livestock, which have risen and fallen most, and how they have moved over ten years.',
  inventories: 'How much oil, gas, grain and metal is in storage, how much more could be produced, how much is left in the ground, and how each has gone with the price.',
  rates: 'What it costs governments to borrow: 10-year bond yields country by country, the rate each central bank sets, and how both have moved over ten years.',
  rstar: 'The interest rate that neither speeds an economy up nor slows it down, as each central bank estimates it, how that estimate has moved, and whether today\'s rates are above or below it.',
  forex: 'How strong the dollar is: its moves against 19 currencies, the dollar index, the Indian rupee, and gold, which is priced in dollars.',
  risk: 'The extra return investors ask for holding shares in each country, from the United States to Venezuela, estimated every year since 2000 by Aswath Damodaran of NYU Stern.',
  longrun: 'What a century of data says about owning individual stocks: most lose money, and a few companies make almost all the gains. From the studies of Hendrik Bessembinder.',
};
export const SUBS = [['equities', 'Equities'], ['world', 'World indexes'], ['commodities', 'Commodities'], ['rates', 'Rates'], ['rstar', 'Neutral rate (r*)'], ['forex', 'Forex'], ['risk', 'Country risk premiums'], ['longrun', 'Long-run stock returns']];

const SHORT = { 'Consumer discretionary': 'Discretionary', 'Consumer staples': 'Staples', 'Communication services': 'Comms', 'Health care': 'Health' };
const HZ = [['d1', '1 day'], ['m3', '3 months'], ['m6', '6 months'], ['y1', '1 year']];
// colour scale: the move at which a tile reaches full colour
const CAP = {
  equities: { d1: 3, m3: 15, m6: 20, y1: 30 },
  world: { d1: 3, m3: 15, m6: 20, y1: 30 },
  commodities: { d1: 3, m3: 20, m6: 30, y1: 40 },
  forex: { d1: 1, m3: 5, m6: 8, y1: 10 },
};

const LIVE = {
  equities: [['spx', 'S&P 500', (v) => fmt.num(v, 0)], ['ndx', 'Nasdaq-100', (v) => fmt.num(v, 0)], ['n225', 'Nikkei 225', (v) => fmt.num(v, 0)], ['kospi', 'KOSPI', (v) => fmt.num(v, 0)]],
  world: [['spx', 'S&P 500'], ['stoxx', 'Euro Stoxx 50'], ['ftse', 'FTSE 100'], ['dax', 'DAX'], ['n225', 'Nikkei 225'], ['shanghai', 'Shanghai Composite'], ['hsi', 'Hang Seng'], ['nifty', 'Nifty 50']].map((x) => [...x, (v) => fmt.num(v, 0)]),
  commodities: [['gold', 'Gold', (v) => fmt.usd(v, 0)], ['wti', 'WTI crude', (v) => fmt.usd(v, 2)], ['brent', 'Brent crude', (v) => fmt.usd(v, 2)], ['ng', 'Henry Hub gas', (v) => fmt.usd(v, 2)]],
  forex: [['dxy', 'Dollar index', (v) => fmt.num(v, 2)], ['gold', 'Gold', (v) => fmt.usd(v, 0)], ['spx', 'S&P 500', (v) => fmt.num(v, 0)], ['vix', 'VIX', (v) => fmt.num(v, 2)]],
};
const IDX = [['spx', 'S&P 500', C.accent], ['ndx', 'Nasdaq-100', C.s1], ['n225', 'Nikkei 225', C.s3], ['kospi', 'KOSPI', C.s2]];

const pts = (mk, k) => (mk.series?.[k] || []).map(([d, v]) => [T(d), v]);
// rebased to 100 on the first day of the range shown, so series in different units compare (calculated)
const rebased = (p, x0) => { const s = p.filter(([t]) => t >= (x0 ?? 0)); const b = s[0]?.[1]; return b ? s.map(([t, v]) => [t, (v / b) * 100]) : []; };
const r100 = { yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1) };

const sgn = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const pct = (v) => `${sgn(v, Math.abs(v) < 10 ? 2 : 1)}%`;
const upto = (g) => (g.open ? `so far on ${day(g.asof)} (${g.open === g.items.length ? 'the market is' : 'some markets are'} still open)` : `to the close of ${day(g.asof)}`);
const day = (s) => (s ? new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
const bn = (v) => (v >= 1000 ? `$${(v / 1000).toFixed(2)} tn` : `$${v.toFixed(0)} bn`);

function movers(items, hz, fmtV, name, [up, down] = ['Biggest gains', 'Biggest losses']) {
  const ok = items.filter((d) => d.c != null).sort((a, b) => b.c - a.c);
  const list = (arr) => h('table', { class: 'data' }, h('tbody', {}, arr.map((d) =>
    h('tr', {}, h('td', {}, name(d)), h('td', { class: d.c > 0 ? 'pos' : d.c < 0 ? 'neg' : '' }, fmtV(d.c))))));
  return h('div', { class: 'hm-movers' },
    h('div', {}, h('h3', {}, `${up}, ${hz}`), list(ok.slice(0, 5))),
    h('div', {}, h('h3', {}, `${down}, ${hz}`), list(ok.slice(-5).reverse())));
}

export async function render(root, params, ctx) {
  const { setParam } = ctx;
  const sub = SUBS.some(([k]) => k === ctx.sub) ? ctx.sub : 'equities';
  const head = viewHead('', HEAD[sub === 'commodities' && params.get('t') === 'inventories' ? 'inventories' : sub]);
  head.querySelector('h1').replaceChildren(SUBS.find(([k]) => k === sub)[1]);
  root.append(head);
  if (sub === 'rates') { await worldRates(root, params, ctx); return; }
  if (sub === 'rstar') { await neutralRate(root, params, ctx); return; }
  if (sub === 'risk') { await riskPremiums(root, params, ctx); return; }
  if (sub === 'longrun') { await longRun(root, params, ctx); return; }
  if (sub === 'commodities') { // Commodities has two pages of its own, so it gets a row of tabs
    const inv = params.get('t') === 'inventories';
    root.append(h('nav', { class: 'subtabs', 'aria-label': 'Commodities' }, [['', 'Prices'], ['&t=inventories', 'Inventories and reserves']].map(([q, t]) =>
      h('a', { href: `#markets?s=commodities${q}`, 'aria-current': !!q === inv ? 'page' : null }, t))));
    if (inv) { await inventories(root, params, ctx); return; }
  }
  let mk;
  try {
    mk = await load('markets.json');
  } catch (e) { root.append(failed('Market data', e)); return; }
  let heat = mk.heat || {};

  const liveBox = h('div', { class: 'panels readings' });
  root.append(liveBox);
  const keys = LIVE[sub];
  load('live.json', { fresh: true }).then((l) => liveBox.replaceChildren(...liveCells(l, keys))).catch(() => liveBox.remove());
  let redraw = () => drawMap(); // the heatmap, and the charts below it once they are there
  const onLive = async (e) => {
    if (!ctx.isCurrent()) { window.removeEventListener('live', onLive); return; }
    liveBox.replaceChildren(...liveCells(e.detail, keys));
    const n = await load('markets.json', { again: true }).catch(() => null);
    if (n && n.generated !== mk.generated && ctx.isCurrent()) { mk = n; heat = mk.heat || {}; redraw(); }
  };
  window.addEventListener('live', onLive);

  let hz = HZ.some(([k]) => k === params.get('h')) ? params.get('h') : 'd1';
  const hzName = () => HZ.find(([k]) => k === hz)[1];
  const mapBox = h('div', {});
  let view = params.get('m') === 'sectors' ? 'sectors' : 'stocks';

  const drawMap = () => {
    const cap = CAP[sub][hz];
    const since = (d) => (d[`${hz}_from`] ? `close of ${day(d[`${hz}_from`])}` : '');
    if (sub === 'equities' && view === 'sectors') {
      const S = heat.sectors;
      if (!S?.items?.length) { mapBox.replaceChildren(failed('Sector heatmap', new Error('no data'))); return; }
      const items = S.items.map((d) => ({
        id: d.t, label: SHORT[d.name] || d.name, sub: d.t, v: d.tv || 1, c: d[hz] ?? null,
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Sector', d.name], ['Fund', `${d.t}, ${d.open ? 'now' : 'last close'} $${fmt.num(d.px, 2)} (${day(d.asof)})`],
          ['Value traded a day', d.tv ? `$${fmt.num(d.tv / 1000, 2)} bn (20-session average)` : 'n/a']],
      }));
      mapBox.replaceChildren(
        ...section('US sectors: the 11 S&P 500 sectors', `Size: average daily value traded in each sector fund. Colour: price change of the fund over ${hzName()}, ${upto(S)}.`),
        treemap({ items, cap, fmt: pct, aspect: 0.5, label: `Heatmap of US stock market sectors, coloured by ${hzName()} price change` }),
        heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Fall', 'Rise'),
        movers(items, hzName(), pct, (d) => `${d.label} (${d.sub})`, ['Best sectors', 'Worst sectors']),
        note(`${S.size}. Trading volume, not sector size: busy funds such as financials can show larger than their share of the index. ${S.src} Moves leave out dividends.`));
    } else if (sub === 'commodities') {
      const K = heat.commodities;
      if (!K?.items?.length) { mapBox.replaceChildren(failed('Commodity heatmap', new Error('no data'))); return; }
      const px = (d) => (/cents/.test(d.unit) ? `${fmt.num(d.px, 2)}¢` : `$${fmt.num(d.px, d.px >= 100 ? 2 : 3)}`);
      const items = K.items.map((d) => ({
        id: d.symbol, label: d.t, sub: '', kind: d.group, group: d.group, v: 1, c: d[hz] ?? null,
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Contract', `${d.name}, front month`], ['Last price', `${px(d)} ${d.unit.replace(/^(\$|cents)\//, 'per ')} (${day(d.asof)})`]],
      }));
      mapBox.replaceChildren(
        ...section(`Commodities: ${K.items.length} futures`, `Colour: price change of the front-month futures contract over ${hzName()}, to ${day(K.asof)}. Tiles are the same size; grouped by type.`),
        treemap({ items, groups: true, sort: false, cap, fmt: pct, aspect: 0.55, label: `Heatmap of commodity futures, coloured by ${hzName()} price change` }),
        heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Fall', 'Rise'),
        movers(items, hzName(), pct, (d) => `${d.label} (${d.kind.toLowerCase()})`),
        note(`${K.src} Platinum, palladium, aluminium and iron ore trade thinly in New York, so they show the last settlement price, not intraday trades. Prices are in US dollars or US cents.`));
    } else if (sub === 'world') {
      const W = heat.world;
      if (!W?.items?.length) { mapBox.replaceChildren(failed('World index heatmap', new Error('no data'))); return; }
      const items = W.items.map((d) => ({
        id: d.symbol, label: d.t, sub: d.country, group: d.region, v: 1, c: d[hz] ?? null,
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Index', d.name], [d.open ? 'Now' : 'Last close', `${fmt.num(d.px, 2)} (${day(d.asof)})`], ['Market', d.country]],
      }));
      mapBox.replaceChildren(
        ...section(`World stock indexes: ${W.items.length} markets`, `Colour: index change over ${hzName()} in local currency, to each market's latest close${W.open ? ', or its price so far if it is still open' : ''}. Tiles are the same size; grouped by region.`),
        treemap({ items, groups: true, sort: false, cap, fmt: pct, aspect: 0.6, label: `Heatmap of world stock indexes, coloured by ${hzName()} change` }),
        heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Fall', 'Rise'),
        movers(items, hzName(), pct, (d) => `${d.label} (${d.sub})`),
        note(`${W.size}. ${W.src} Moves are in each market's own currency, so they are not what a dollar investor earned. Asian markets close before New York opens, so on a given day their latest close can be a day earlier than America's.`));
    } else if (sub === 'equities') {
      const E = heat.equities;
      if (!E?.items?.length) { mapBox.replaceChildren(failed('Equity heatmap', new Error('no data'))); return; }
      const items = E.items.map((d) => ({
        id: d.t, label: d.t, sub: d.name, group: d.sector, v: d.cap, c: d[hz] ?? null,
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], [d.open ? 'Now' : 'Last close', `$${fmt.num(d.px, 2)} (${day(d.asof)})`],
          ['Market cap', bn(d.cap)], ['Shares', `${fmt.num(d.shares / 1e6, 0)} m`], ['Sector', `${d.sector} (site grouping)`]],
      }));
      mapBox.replaceChildren(
        ...section(`US equities: ${E.items.length} of the largest companies`, `Size: market capitalisation. Colour: price change over ${hzName()}, ${upto(E)}.`),
        treemap({ items, groups: true, cap, fmt: pct, aspect: 0.62, label: `Heatmap of US stocks by market cap, coloured by ${hzName()} price change` }),
        heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Fall', 'Rise'),
        movers(items, hzName(), pct, (d) => `${d.sub} (${d.label})`),
        note(`${E.size}. ${E.src} Price changes are in US dollars and leave out dividends. Berkshire Hathaway is counted in Class A equivalents; Visa uses Class A shares only.`));
    } else if (sub === 'forex') {
      const F = heat.forex;
      if (!F?.items?.length) { mapBox.replaceChildren(failed('Currency heatmap', new Error('no data'))); return; }
      const items = F.items.map((d) => ({
        id: d.c, label: d.c, sub: d.name, v: d.vol, c: d[hz] ?? null,
        tip: [['Against the dollar', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Quote', `${d.symbol.replace('=X', '')} ${fmt.num(d.px, 4)} (${day(d.asof)})`],
          ['Daily turnover vs USD', d.vol ? `$${fmt.num(d.vol / 1000, 1)} bn` : 'n/a']],
      }));
      // the dollar itself, quoted the usual way: up means a stronger dollar
      const D = (heat.dollar || []).map((d) => ({
        id: d.c, label: d.c, sub: `${fmt.num(d.px, 2)} · ${d.c === 'DXY' ? 'dollar index' : 'rupees per dollar'}`, v: 1, c: d[hz] ?? null,
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Last quote', `${fmt.num(d.px, 2)} (${day(d.asof)})`], ['What it is', d.name]],
      }));
      mapBox.replaceChildren(
        ...(D.length ? [...section('The dollar: DXY and USD/INR', `Colour: change over ${hzName()}. Green means the dollar rose. The two tiles are the same size, because neither has a comparable turnover figure.`),
          treemap({ items: D, sort: false, cap, fmt: pct, height: 130, label: `Heatmap of the dollar index and the dollar against the Indian rupee, coloured by ${hzName()} change` }),
          heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Dollar down', 'Dollar up')] : []),
        ...section('Currencies against the US dollar', `Size: average daily turnover against the dollar. Colour: change in the currency's value in dollars over ${hzName()}; green means the currency gained on the dollar, the opposite way round to the two tiles above.`),
        treemap({ items, cap, fmt: pct, aspect: 0.55, label: `Heatmap of currencies against the dollar, coloured by ${hzName()} change` }),
        heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Weaker vs $', 'Stronger vs $'),
        movers(items, hzName(), pct, (d) => `${d.sub} (${d.label})`),
        note(`${F.size} (${F.survey}). ${F.src} Rates quoted as dollars per unit (EUR, GBP, AUD, NZD) and as units per dollar (the rest) are both turned into the currency's value in dollars, so the colours compare. The latest rate is Yahoo Finance's last daily quote and can be from the current trading day.`));
    }
  };
  root.append(controls(
    ...(sub === 'equities' ? [control('Show', seg([['stocks', 'Stocks'], ['sectors', 'Sectors']], view, (v) => { view = v; setParam('m', v === 'stocks' ? null : v); drawMap(); }, 'Stocks or sectors'))] : []),
    control('Move over', seg(HZ, hz, (v) => { hz = v; setParam('h', v === 'd1' ? null : v); drawMap(); }, 'Period of the move'))));
  root.append(mapBox);
  drawMap();

  // history charts under Equities (indexes) and Forex (gold and the dollar)
  if (sub === 'world') return;
  const src = (k) => `${mk.meta?.[k]?.src || 'Yahoo Finance'}, daily close${mk.meta?.[k]?.open ? '; the last point is the price so far today' : ''}`;
  const blocks = [];
  const draw = (x0) => blocks.forEach(([box, specs, cols]) => box.replaceChildren(chartGrid(specs(x0), x0, cols).node));
  let from; // start of the range on screen
  const rc = rangeControl(params, setParam, (x0) => draw(from = x0), '5Y');
  redraw = () => { drawMap(); draw(from); };
  const block = (specs, cols = 2) => { const box = h('div', {}); blocks.push([box, specs, cols]); return box; };
  if (sub === 'commodities') {
    const MET = [['gold', 'Gold', C.accent], ['silver', 'Silver', C.cool], ['copper', 'Copper', C.bad], ['aluminium', 'Aluminium', C.s1], ['ironore', 'Iron ore', C.ok]];
    const NRG = [['crude', 'WTI crude', C.s1], ['brent', 'Brent crude', C.s3], ['natgas', 'Natural gas', C.bad], ['wheat', 'Wheat', C.accent], ['corn', 'Corn', C.ok]];
    const one = ([k, n, c], money) => ({ title: mk.meta?.[k]?.name || n, src: src(k), freq: 'd', yFmt: money, tipFmt: money, series: [{ name: `${n}, ${mk.meta?.[k]?.unit || ''}`, color: c, points: pts(mk, k) }] });
    const usd = (d) => (v) => `$${fmt.num(v, d)}`, cents = (v) => `${fmt.num(v, 0)}¢`;
    root.append(...section('Prices over time', 'Rebased lines set each price to 100 on the first day of the range, so they show percentage moves on one scale (calculated). Below, each price on its own.'), controls(rc.node),
      block((x0) => [
        { title: 'Metals, rebased to 100', src: 'Calculated from daily closes', freq: 'd', tall: true, ...r100, series: MET.map(([k, n, c]) => ({ name: n, color: c, points: rebased(pts(mk, k), x0) })) },
        { title: 'Oil, gas and grains, rebased to 100', src: 'Calculated from daily closes', freq: 'd', tall: true, ...r100, series: NRG.filter(([k]) => mk.series[k]).map(([k, n, c]) => ({ name: n, color: c, points: rebased(pts(mk, k).filter(([, v]) => v > 0), x0) })) },
      ]),
      block(() => [one(MET[0], usd(0)), one(MET[1], usd(2)), one(MET[2], usd(2)), one(MET[3], usd(0)), one(MET[4], usd(0)), one(NRG[0], usd(0)), ...(mk.series.brent ? [one(NRG[1], usd(0)), one(NRG[2], usd(2))] : []), one(NRG[3], cents), one(NRG[4], cents)]));
    root.append(note('All series are front-month futures from Yahoo Finance (unofficial), which roll to the next contract near expiry. WTI settled below zero on 20 April 2020; the rebased oil line leaves that day out because a negative price cannot be rebased. For oil and gas futures curves, see Energy.'));
  } else if (sub === 'equities') {
    root.append(...section('Stock indexes', 'The S&P 500, Nasdaq-100, Nikkei 225 and KOSPI, set to 100 on the first day of the range so the lines show percentage moves in local currency.'), controls(rc.node),
      block((x0) => [{ title: 'Four stock markets, rebased to 100', src: 'Calculated from each index\'s daily close', span: true, tall: true, freq: 'd', ...r100, series: IDX.map(([k, n, c]) => ({ name: n, color: c, points: rebased(pts(mk, k), x0) })) }], 1),
      block(() => [
        ...IDX.map(([k, n, c]) => ({ title: n, src: src(k), freq: 'd', yFmt: (v) => fmt.num(v, 0), tipFmt: (v) => fmt.num(v, 2), series: [{ name: n, color: c, points: pts(mk, k) }] })),
        { title: 'VIX, the market\'s expected S&P 500 volatility', src: src('vix'), span: true, freq: 'd', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2), series: [{ name: 'VIX', color: C.bad, points: pts(mk, 'vix') }] },
      ]));
    root.append(note('Index levels are in local-currency points: the Nikkei 225 in yen, KOSPI in won. Tokyo and Seoul close before New York opens, so their latest quote is the Asian session.'));
  } else {
    root.append(...section('Gold, the dollar and the rupee', 'Gold is priced in dollars, so a stronger dollar tends to weigh on it. For the Fed\'s broad trade-weighted dollar, see Liquidity.'), controls(rc.node),
      block((x0) => [
        { title: 'Gold, $ per troy ounce', src: src('gold'), span: true, tall: true, freq: 'd', yFmt: (v) => fmt.usd(v, 0), tipFmt: (v) => fmt.usd(v, 1), series: [{ name: 'Gold, front-month futures', color: C.accent, points: pts(mk, 'gold') }] },
        { title: 'US dollar index (ICE)', src: src('dxy'), freq: 'd', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2), series: [{ name: 'Dollar index', color: C.s1, points: pts(mk, 'dxy') }] },
        { title: 'USD/INR, Indian rupees per dollar', src: src('usdinr'), freq: 'd', yFmt: (v) => v.toFixed(0), tipFmt: (v) => `₹${v.toFixed(2)}`, series: [{ name: 'Rupees per dollar', color: C.s3, points: pts(mk, 'usdinr') }] },
        { title: 'Gold and the dollar, rebased to 100', span: true, src: 'Calculated from daily closes', freq: 'd', ...r100, series: [
          { name: 'Gold', color: C.accent, points: rebased(pts(mk, 'gold'), x0) }, { name: 'Dollar index', color: C.s1, points: rebased(pts(mk, 'dxy'), x0) }] },
      ]));
    root.append(note('Gold is the front-month COMEX futures contract (Yahoo Finance GC=F), which rolls to the next active month near expiry. The ICE dollar index weighs the dollar against six currencies, mostly the euro; the Fed\'s broad index on the Liquidity page covers 26.'));
  }
  draw(from = rc.x0);
}
