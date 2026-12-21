// Global markets: three heatmaps (US equities, Treasuries, currencies). Tile area is market size,
// tile colour is the move over 1 day, 3, 6 or 12 months. Index, gold and dollar history sit below.
import { h } from '../charts.js';
import { sectorMix } from './sectormix.js';
import { load, T, fmt } from '../data.js';
import { viewHead, section, failed, note, seg, control } from '../ui.js';
import { rangeControl, controls, C } from './common.js';
import { chartGrid } from './grid.js';
import { liveCells } from './overview.js';
import { treemap, heatKey } from '../treemap.js';

export const SUBS = [['equities', 'Equities'], ['sectormix', 'US sector mix'], ['world', 'World indexes'], ['commodities', 'Commodities'], ['rates', 'Rates'], ['forex', 'Forex']];

const SHORT = { 'Consumer discretionary': 'Discretionary', 'Consumer staples': 'Staples', 'Communication services': 'Comms', 'Health care': 'Health' };
const HZ = [['d1', '1 day'], ['m3', '3 months'], ['m6', '6 months'], ['y1', '1 year']];
const HZ_DAYS = { m3: 91, m6: 182, y1: 365 };
// colour scale: the move at which a tile reaches full colour
const CAP = {
  equities: { d1: 3, m3: 15, m6: 20, y1: 30 },
  world: { d1: 3, m3: 15, m6: 20, y1: 30 },
  commodities: { d1: 3, m3: 20, m6: 30, y1: 40 },
  forex: { d1: 1, m3: 5, m6: 8, y1: 10 },
  rates: { d1: 10, m3: 40, m6: 60, y1: 100 },
};

const LIVE = {
  equities: [['spx', 'S&P 500', (v) => fmt.num(v, 0)], ['ndx', 'Nasdaq-100', (v) => fmt.num(v, 0)], ['n225', 'Nikkei 225', (v) => fmt.num(v, 0)], ['kospi', 'KOSPI', (v) => fmt.num(v, 0)]],
  world: [['spx', 'S&P 500', (v) => fmt.num(v, 0)], ['n225', 'Nikkei 225', (v) => fmt.num(v, 0)], ['kospi', 'KOSPI', (v) => fmt.num(v, 0)], ['dxy', 'Dollar index', (v) => fmt.num(v, 2)]],
  commodities: [['gold', 'Gold', (v) => fmt.usd(v, 0)], ['wti', 'WTI crude', (v) => fmt.usd(v, 2)], ['brent', 'Brent crude', (v) => fmt.usd(v, 2)], ['ng', 'Henry Hub gas', (v) => fmt.usd(v, 2)]],
  rates: [['ust13w', '3-month bill', (v) => fmt.pct(v, 2)], ['ust5y', '5-year', (v) => fmt.pct(v, 2)], ['ust10y', '10-year', (v) => fmt.pct(v, 2)], ['ust30y', '30-year', (v) => fmt.pct(v, 2)]],
  forex: [['dxy', 'Dollar index', (v) => fmt.num(v, 2)], ['gold', 'Gold', (v) => fmt.usd(v, 0)], ['spx', 'S&P 500', (v) => fmt.num(v, 0)], ['vix', 'VIX', (v) => fmt.num(v, 2)]],
};
const IDX = [['spx', 'S&P 500', C.accent], ['ndx', 'Nasdaq-100', C.s1], ['n225', 'Nikkei 225', C.s3], ['kospi', 'KOSPI', C.s2]];

const pts = (mk, k) => (mk.series?.[k] || []).map(([d, v]) => [T(d), v]);
// rebased to 100 on the first day of the range shown, so series in different units compare (calculated)
const rebased = (p, x0) => { const s = p.filter(([t]) => t >= (x0 ?? 0)); const b = s[0]?.[1]; return b ? s.map(([t, v]) => [t, (v / b) * 100]) : []; };
const r100 = { yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(1) };

const sgn = (v, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
const pct = (v) => `${sgn(v, Math.abs(v) < 10 ? 2 : 1)}%`;
const bp = (v) => `${sgn(v, 0)} bp`;
const day = (s) => (s ? new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
const bn = (v) => (v >= 1000 ? `$${(v / 1000).toFixed(2)} tn` : `$${v.toFixed(0)} bn`);

// change in a yield series (bp) from the reading on or before each horizon to the latest
function yieldMoves(ser) {
  const p = (ser || []).filter(([, v]) => v != null);
  if (p.length < 2) return {};
  const [ld, lv] = p[p.length - 1];
  const out = { last: lv, asof: ld };
  out.d1 = Math.round((lv - p[p.length - 2][1]) * 1000) / 10; out.d1_from = p[p.length - 2][0];
  for (const [k, n] of Object.entries(HZ_DAYS)) {
    const cut = new Date(Date.parse(`${ld}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
    const b = [...p].reverse().find(([d]) => d <= cut);
    if (b) { out[k] = Math.round((lv - b[1]) * 1000) / 10; out[`${k}_from`] = b[0]; }
  }
  return out;
}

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
  const head = viewHead('Global markets', 'Heatmaps of the largest US stocks and sectors, world stock indexes, the Treasury curve and the main currencies against the dollar. Tile size is how big each market is; colour is how far it has moved.');
  head.querySelector('h1').replaceChildren('Global markets ', h('span', { class: 'beta' }, 'Beta'));
  root.append(head);
  if (sub === 'sectormix') { await sectorMix(root, params, setParam); return; }
  let mk, macro;
  try {
    mk = await load('markets.json');
    if (sub === 'rates') macro = await load('macro.json');
  } catch (e) { root.append(failed('Market data', e)); return; }
  const heat = mk.heat || {};

  const liveBox = h('div', { class: 'panels readings' });
  root.append(liveBox);
  const keys = LIVE[sub];
  load('live.json', { fresh: true }).then((l) => liveBox.replaceChildren(...liveCells(l, keys))).catch(() => liveBox.remove());
  const onLive = (e) => { if (ctx.isCurrent()) liveBox.replaceChildren(...liveCells(e.detail, keys)); else window.removeEventListener('live', onLive); };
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
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Sector', d.name], ['Fund', `${d.t}, last close $${fmt.num(d.px, 2)} (${day(d.asof)})`],
          ['Value traded a day', d.tv ? `$${fmt.num(d.tv / 1000, 2)} bn (20-session average)` : 'n/a']],
      }));
      mapBox.replaceChildren(
        ...section('US sectors: the 11 S&P 500 sectors', `Size: average daily value traded in each sector fund. Colour: price change of the fund over ${hzName()}, to the close of ${day(S.asof)}.`),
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
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Index', d.name], ['Last close', `${fmt.num(d.px, 2)} (${day(d.asof)})`], ['Market', d.country]],
      }));
      mapBox.replaceChildren(
        ...section(`World stock indexes: ${W.items.length} markets`, `Colour: index change over ${hzName()} in local currency, to each market's latest close. Tiles are the same size; grouped by region.`),
        treemap({ items, groups: true, sort: false, cap, fmt: pct, aspect: 0.6, label: `Heatmap of world stock indexes, coloured by ${hzName()} change` }),
        heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Fall', 'Rise'),
        movers(items, hzName(), pct, (d) => `${d.label} (${d.sub})`),
        note(`${W.size}. ${W.src} Moves are in each market's own currency, so they are not what a dollar investor earned. Asian markets close before New York opens, so on a given day their latest close can be a day earlier than America's.`));
    } else if (sub === 'equities') {
      const E = heat.equities;
      if (!E?.items?.length) { mapBox.replaceChildren(failed('Equity heatmap', new Error('no data'))); return; }
      const items = E.items.map((d) => ({
        id: d.t, label: d.t, sub: d.name, group: d.sector, v: d.cap, c: d[hz] ?? null,
        tip: [['Move', d[hz] == null ? 'n/a' : pct(d[hz])], ['Since', since(d)], ['Last close', `$${fmt.num(d.px, 2)} (${day(d.asof)})`],
          ['Market cap', bn(d.cap)], ['Shares', `${fmt.num(d.shares / 1e6, 0)} m`], ['Sector', `${d.sector} (site grouping)`]],
      }));
      mapBox.replaceChildren(
        ...section(`US equities: ${E.items.length} of the largest companies`, `Size: market capitalisation. Colour: price change over ${hzName()}, to the close of ${day(E.asof)}.`),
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
      mapBox.replaceChildren(
        ...section('Currencies against the US dollar', `Size: average daily turnover against the dollar. Colour: change in the currency's value in dollars over ${hzName()}; green means the currency gained on the dollar.`),
        treemap({ items, cap, fmt: pct, aspect: 0.55, label: `Heatmap of currencies against the dollar, coloured by ${hzName()} change` }),
        heatKey(cap, (v) => `${sgn(v, Number.isInteger(v) ? 0 : 1)}%`, 'Weaker vs $', 'Stronger vs $'),
        movers(items, hzName(), pct, (d) => `${d.sub} (${d.label})`),
        note(`${F.size} (${F.survey}). ${F.src} Rates quoted as dollars per unit (EUR, GBP, AUD, NZD) and as units per dollar (the rest) are both turned into the currency's value in dollars, so the colours compare. The latest rate is Yahoo Finance's last daily quote and can be from the current trading day.`));
    } else {
      const R = heat.rates;
      const tens = heat.tenors || [];
      const items = tens.map(([id, lab]) => {
        const m = yieldMoves(macro.series?.[id]);
        return {
          id: lab, label: lab, sub: m.last != null ? `${m.last.toFixed(2)}%` : '', v: R?.bn?.[lab] || 0, c: m[hz] == null ? null : -m[hz],
          tip: [['Yield change', m[hz] == null ? 'n/a' : bp(m[hz])], ['Since', m[`${hz}_from`] ? day(m[`${hz}_from`]) : ''], ['Yield', m.last != null ? `${m.last.toFixed(2)}% (${day(m.asof)})` : 'n/a'],
            ['Outstanding', R?.bn?.[lab] ? `${bn(R.bn[lab])} (${day(R.asof)})` : 'n/a']],
        };
      });
      const asof = tens.length ? yieldMoves(macro.series?.[tens[0][0]]).asof : '';
      mapBox.replaceChildren(
        ...section('US Treasury curve', `Size: marketable Treasuries outstanding that mature closest to each point on the curve. Colour: change in the par yield over ${hzName()}, to ${day(asof)}. Red means yields rose, so prices fell.`),
        treemap({ items, sort: false, cap, fmt: (v) => bp(-v), aspect: 0.5, label: `Heatmap of Treasury yields, coloured by ${hzName()} change` }),
        heatKey(cap, (v) => `${sgn(-v, 0)}`, 'Yields up (bp)', 'Yields down (bp)'),
        movers(items, hzName(), (v) => bp(-v), (d) => `${d.label} Treasury`, ['Biggest yield falls', 'Biggest yield rises']),
        note(`${R?.size || ''}. Outstanding: ${R?.src || 'U.S. Treasury'}, as of ${day(R?.asof)}. Yields: Treasury par yield curve (FRED, with the latest days from Treasury's daily file). For the full curve and its history, see Rates and credit.`),
        h('p', {}, h('a', { href: '#rates?s=yields' }, 'Open the yield curve charts →')));
    }
  };
  root.append(controls(
    ...(sub === 'equities' ? [control('Show', seg([['stocks', 'Stocks'], ['sectors', 'Sectors']], view, (v) => { view = v; setParam('m', v === 'stocks' ? null : v); drawMap(); }, 'Stocks or sectors'))] : []),
    control('Move over', seg(HZ, hz, (v) => { hz = v; setParam('h', v === 'd1' ? null : v); drawMap(); }, 'Period of the move'))));
  root.append(mapBox);
  drawMap();

  // history charts under Equities (indexes) and Forex (gold and the dollar)
  if (sub === 'rates' || sub === 'world') return;
  const src = (k) => `${mk.meta?.[k]?.src || 'Yahoo Finance'}, daily close`;
  const blocks = [];
  const draw = (x0) => blocks.forEach(([box, specs, cols]) => box.replaceChildren(chartGrid(specs(x0), x0, cols).node));
  const rc = rangeControl(params, setParam, draw, '5Y');
  const block = (specs, cols = 2) => { const box = h('div', {}); blocks.push([box, specs, cols]); return box; };
  if (sub === 'commodities') {
    const MET = [['gold', 'Gold', C.accent], ['silver', 'Silver', C.cool], ['copper', 'Copper', C.bad], ['aluminium', 'Aluminium', C.s1], ['ironore', 'Iron ore', C.ok]];
    const NRG = [['crude', 'WTI crude', C.s1], ['wheat', 'Wheat', C.accent], ['corn', 'Corn', C.ok]];
    const one = ([k, n, c], money) => ({ title: mk.meta?.[k]?.name || n, src: src(k), freq: 'd', yFmt: money, tipFmt: money, series: [{ name: `${n}, ${mk.meta?.[k]?.unit || ''}`, color: c, points: pts(mk, k) }] });
    const usd = (d) => (v) => `$${fmt.num(v, d)}`, cents = (v) => `${fmt.num(v, 0)}¢`;
    root.append(...section('Prices over time', 'Rebased lines set each price to 100 on the first day of the range, so they show percentage moves on one scale (calculated). Below, each price on its own.'), controls(rc.node),
      block((x0) => [
        { title: 'Metals, rebased to 100', src: 'Calculated from daily closes', freq: 'd', tall: true, ...r100, series: MET.map(([k, n, c]) => ({ name: n, color: c, points: rebased(pts(mk, k), x0) })) },
        { title: 'Oil and grains, rebased to 100', src: 'Calculated from daily closes', freq: 'd', tall: true, ...r100, series: NRG.map(([k, n, c]) => ({ name: n, color: c, points: rebased(pts(mk, k).filter(([, v]) => v > 0), x0) })) },
      ]),
      block(() => [one(MET[0], usd(0)), one(MET[1], usd(2)), one(MET[2], usd(2)), one(MET[3], usd(0)), one(MET[4], usd(0)), one(NRG[0], usd(0)), one(NRG[1], cents), one(NRG[2], cents)]));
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
    root.append(...section('Gold and the dollar', 'Gold is priced in dollars, so a stronger dollar tends to weigh on it. For the Fed\'s broad trade-weighted dollar, see Liquidity.'), controls(rc.node),
      block((x0) => [
        { title: 'Gold, $ per troy ounce', src: src('gold'), span: true, tall: true, freq: 'd', yFmt: (v) => fmt.usd(v, 0), tipFmt: (v) => fmt.usd(v, 1), series: [{ name: 'Gold, front-month futures', color: C.accent, points: pts(mk, 'gold') }] },
        { title: 'US dollar index (ICE)', src: src('dxy'), freq: 'd', yFmt: (v) => v.toFixed(0), tipFmt: (v) => v.toFixed(2), series: [{ name: 'Dollar index', color: C.s1, points: pts(mk, 'dxy') }] },
        { title: 'Gold and the dollar, rebased to 100', src: 'Calculated from daily closes', freq: 'd', ...r100, series: [
          { name: 'Gold', color: C.accent, points: rebased(pts(mk, 'gold'), x0) }, { name: 'Dollar index', color: C.s1, points: rebased(pts(mk, 'dxy'), x0) }] },
      ]));
    root.append(note('Gold is the front-month COMEX futures contract (Yahoo Finance GC=F), which rolls to the next active month near expiry. The ICE dollar index weighs the dollar against six currencies, mostly the euro; the Fed\'s broad index on the Liquidity page covers 26.'));
  }
  draw(rc.x0);
}
