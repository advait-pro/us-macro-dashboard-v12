import { h } from './charts.js';
import { load, forget } from './data.js';
import { viewHead } from './ui.js';
import { GOATCOUNTER_CODE, LIVE_POLL_MINUTES, AUTHOR, SUBSTACK } from './config.js';
import * as overview from './views/welcome.js';
import * as economy from './views/economy.js';
import * as fiscal from './views/fiscal.js';
import * as states from './views/states.js';
import * as demographics from './views/demographics.js';
import * as energy from './views/energy.js';
import { energyflows } from './views/energy.js';
import { sectormix } from './views/sectormix.js';
import { insectormix } from './views/inmix.js';
import * as rates from './views/rates.js';
import * as liquidity from './views/liquidity.js';
import * as external from './views/external.js';
import * as sources from './views/sources.js';
import * as outlook from './views/outlook.js';
import * as overlay from './views/overlay.js';
import * as guide from './views/guide.js';
import * as banking from './views/banking.js';
import * as deeconomy from './views/deeconomy.js';
import { dedemographics, destates } from './views/depages.js';
import { defiscal } from './views/defiscal.js';
import { detrade } from './views/detrade.js';
import { derates } from './views/derates.js';
import { demarkets } from './views/demarkets.js';
import * as ukeconomy from './views/ukeconomy.js';
import { uk_home, uk_markets, ukdemographics, ukregions, ukfiscal, ukexternal, ukrates, ukliquidity } from './views/ukpages.js';
import * as ineconomy from './views/ineconomy.js';
import { in_home, in_markets, indemographics, instates, infiscal, inexternal, inrates, inliquidity } from './views/inpages.js';
import * as inbanking from './views/inbanking.js';
import * as ukbanking from './views/ukbanking.js';
import { de_home, deindustries } from './views/dehome.js';
import { jp_home } from './views/jphome.js';
import * as jpeconomy from './views/jpeconomy.js';
import { jpdemographics } from './views/jppages.js';
import { jpfiscal } from './views/jpfiscal.js';
import { jptrade } from './views/jptrade.js';
import * as deoilgas from './views/deoilgas.js';
import * as depower from './views/depower.js';
import * as deenergy from './views/deenergy.js';
import * as deliquidity from './views/deliquidity.js';
import * as debanking from './views/debanking.js';
import * as ukoilgas from './views/ukoilgas.js';
import * as ukpower from './views/ukpower.js';
import * as ukenergy from './views/ukenergy.js';
import { ukindustries } from './views/ukindustries.js';
import { inindustries } from './views/inindustries.js';
import * as inenergy from './views/inenergy.js';
import * as inoilgas from './views/inoilgas.js';
import * as inpower from './views/inpower.js';
import * as oilgas from './views/oilgas.js';
import * as power from './views/power.js';
import * as markets from './views/markets.js';
import { econhome, usmarkets, globalmarkets, industries } from './views/groups.js';
import * as worldtrade from './views/worldtrade.js';
import { cover } from './cover.js';
import { STORY_TABS, TAB_NAMES, renderStories } from './stories.js';
import { COVERSET, COVER_KICKER } from './coverset.js';

const FLUID = new Set(['banking']); // trial of the smoother, more presented layout
const PLACES = [['nav-us', 'US'], ['nav-uk', 'UK'], ['nav-de', 'Germany'], ['nav-in', 'India'], ['nav-jp', 'Japan']]; // country menus
const VIEWS = { overview, power, outlook, econhome, usmarkets, globalmarkets, industries, economy, fiscal, states, demographics, energy, energyflows, sectormix, rates, liquidity, markets, worldtrade, external, banking, oilgas, overlay, guide, sources,
  'uk-home': uk_home, 'uk-economy': ukeconomy, 'uk-demographics': ukdemographics, 'uk-regions': ukregions, 'uk-fiscal': ukfiscal, 'uk-external': ukexternal, 'uk-markets': uk_markets, 'uk-rates': ukrates, 'uk-industries': ukindustries, 'uk-banking': ukbanking, 'uk-energyflows': ukenergy, 'uk-oilgas': ukoilgas, 'uk-power': ukpower, 'uk-liquidity': ukliquidity,
  'de-home': de_home, 'de-industries': deindustries, 'de-economy': deeconomy, 'de-demographics': dedemographics, 'de-states': destates, 'de-fiscal': defiscal, 'de-external': detrade, 'de-markets': demarkets, 'de-rates': derates, 'de-liquidity': deliquidity, 'de-banking': debanking, 'de-energyflows': deenergy, 'de-oilgas': deoilgas, 'de-power': depower,
  'in-home': in_home, 'in-economy': ineconomy, 'in-demographics': indemographics, 'in-states': instates, 'in-fiscal': infiscal, 'in-external': inexternal, 'in-markets': in_markets, 'in-rates': inrates, 'in-sectormix': insectormix, 'in-industries': inindustries, 'in-banking': inbanking, 'in-energyflows': inenergy, 'in-oilgas': inoilgas, 'in-power': inpower, 'in-liquidity': inliquidity,
  'jp-home': jp_home, 'jp-economy': jpeconomy, 'jp-demographics': jpdemographics, 'jp-fiscal': jpfiscal, 'jp-external': jptrade };
const main = document.getElementById('main');

// ---- URL state: #view?key=value&key=value ----
export function getState() {
  const [view, q] = location.hash.slice(1).split('?');
  return { view: VIEWS[view] ? view : 'overview', params: new URLSearchParams(q || '') };
}

export function setParam(key, value) {
  const { view, params } = getState();
  if (value === null || value === undefined || value === '') params.delete(key); else params.set(key, value);
  const q = params.toString();
  history.replaceState(null, '', `#${view}${q ? `?${q}` : ''}`);
}

let renderToken = 0;
async function route() {
  // energy flows moved from the Energy tabs to a page of its own: old links still work
  if (location.hash.startsWith('#energy?') && getState().params.get('s') === 'flows') history.replaceState(null, '', location.hash.replace('#energy?', '#energyflows?').replace(/([?&])s=flows&?/, '$1').replace(/[?&]$/, ''));
  // so did the US sector mix, from Global markets
  if (location.hash.startsWith('#markets?') && getState().params.get('s') === 'sectormix') history.replaceState(null, '', location.hash.replace('#markets?', '#sectormix?').replace(/([?&])s=sectormix&?/, '$1').replace(/[?&]$/, ''));
  const { view, params } = getState();
  const token = ++renderToken;
  document.querySelectorAll('.sidebar a').forEach((a) => {
    // a link to one sub-tab (Global markets) is current on that sub-tab; the default sub-tab counts when none is named
    const [hv, hq] = a.getAttribute('href').slice(1).split('?');
    const subOf = (q) => new URLSearchParams(q || '').get('s');
    const cur = hv === view && (!hq || subOf(hq) === (params.get('s') || VIEWS[view]?.SUBS?.[0]?.[0]));
    if (cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  // a folded main tab opens when the page inside it is the one on show
  const inside = document.querySelector('.sidebar [aria-current]')?.closest('.nav-main');
  if (inside) fold(inside, true);
  document.getElementById('sidebar').dataset.open = 'false';
  document.getElementById('menu-btn').setAttribute('aria-expanded', 'false');
  const mod = VIEWS[view];
  // every main section also gets a Stories sub-tab; a section without sub-tabs gets a first one for its charts
  const subs = STORY_TABS.includes(view) ? [...(mod.SUBS || [['main', 'Charts']]), ['stories', 'Stories']] : (mod.SUBS || null);
  let sub = subs ? params.get('s') : null;
  if (subs && !subs.some(([id]) => id === sub)) sub = subs[0][0];
  // a view whose sub-tabs are all in the left-hand menu does not repeat them across the top
  const inMenu = subs && subs.every(([id]) => document.querySelector(`.sidebar a[href="#${view}?s=${id}"]`));
  // Sections in the presentation trial: moving between their sub-tabs keeps your place and fades the new one in
  const prev = main.querySelector(':scope > .view');
  const smooth = FLUID.has(view) && subs && !inMenu && prev?.dataset.view === view;
  // the sub-tab row is sticky, so measure from the heading above it, which is not
  const headEnd = (r) => { const hd = r?.querySelector('.view-head'); return hd ? hd.getBoundingClientRect().bottom + window.scrollY : 0; };
  const wasBelow = smooth ? window.scrollY > headEnd(prev) - 70 : false;
  const keepY = window.scrollY;
  if (smooth) main.style.minHeight = `${main.offsetHeight}px`;
  const root = h('div', { class: `view${FLUID.has(view) ? ' fluid' : ''}${smooth ? ' enter' : ''}`, 'data-view': view, 'data-sub': sub || '' });
  main.replaceChildren(root);
  // sub-tabs sit directly under the view heading
  const subNav = subs && !inMenu ? h('nav', { class: 'subtabs', 'aria-label': 'Sections' }, subs.map(([id, label]) =>
    h('a', { href: `#${view}?s=${id}`, 'aria-current': id === sub ? 'page' : null }, label))) : null;
  if (subNav) {
    new MutationObserver((_, obs) => {
      const head = root.querySelector('.view-head');
      if (head) { head.after(subNav); obs.disconnect(); }
    }).observe(root, { childList: true });
  }
  try {
    if (sub === 'stories') {
      root.append(viewHead(view === 'markets' ? 'Stories' : TAB_NAMES[view] || view, 'Case studies: what happened, why, and what the data showed at the time. Numbers from the site’s own data are calculated when the page loads; each chart links to its full version on the site.'));
      await renderStories(root, view, params, setParam);
    } else await mod.render(root, params, { setParam, sub, isCurrent: () => token === renderToken, views: VIEWS });
  } catch (e) {
    console.error(e);
    root.append(h('p', { class: 'note' }, `This view could not be drawn: ${e.message}`));
  }
  if (subNav && !subNav.isConnected) root.prepend(subNav);
  if (subNav) { // on a phone the row scrolls sideways: bring the current sub-tab into view
    const cur = subNav.querySelector('[aria-current]');
    if (cur && subNav.scrollWidth > subNav.clientWidth) subNav.scrollLeft = cur.offsetLeft - subNav.clientWidth / 2 + cur.offsetWidth / 2;
  }
  const subLabel = subs ? subs.find(([id]) => id === sub)[1] : '';
  // an illustrated cover under the heading (Banking and Oil and gas draw their own)
  const cs = COVERSET[view]?.[sub || '_'] || (sub === 'main' ? COVERSET[view]?._ : null);
  if (cs && token === renderToken && !root.querySelector('.cover')) {
    try {
      const node = cover({ kicker: `${COVER_KICKER[view]}${subLabel ? ` · ${subLabel}` : ''}`, title: cs.title, sub: cs.sub, old: [], now: [], cap: null, scene: cs.scene, seed: cs.seed ?? (sub || view).length * 7 + 3 });
      const at = subNav?.isConnected ? subNav : root.querySelector('.subtabs') || root.querySelector('.view-head');
      const coin = { uk: '£', in: '₹' }[/^(uk|in)-/.exec(view)?.[1]];
      if (coin) node.querySelectorAll('svg text').forEach((t) => { t.textContent = t.textContent.replace('$', coin); }); // price tags and coins in the country's money
      if (at) at.after(node); else root.prepend(node);
    } catch (e) { console.error(e); }
  }
  // the home page keeps the full title search engines show; other views name themselves first
  // the name at the top follows the section: the world, or the country whose pages are open
  const land = PLACES.find(([id]) => document.querySelector(`#${id} [aria-current]`))?.[1] || 'World', word = land === 'World' ? 'Macro' : 'Economy', site = `${land} ${word} Mindmap by Advait Date`;
  document.querySelector('.wordmark').replaceChildren(`${land} ${word} `, h('span', {}, 'Mindmap'));
  document.title = view === 'overview' ? `${site} | Live global markets and country dashboards`
    : view === 'markets' ? `${land === 'World' ? 'Global markets: ' : ''}${subLabel} | ${site}` // its pages are menu items, so each h1 is the page's own name
    : `${root.querySelector('h1')?.textContent?.replace(/\s*Beta\s*$/, '') || 'Overview'}${subLabel ? `: ${subLabel}` : ''} | ${site}`;
  if (subNav && FLUID.has(view)) {
    const title = root.querySelector('h1')?.textContent?.replace(/\s*Beta\s*$/, '');
    if (title) subNav.prepend(h('span', { class: 'subtabs-title', 'aria-hidden': 'true' }, title));
    // decide "stuck" from a marker placed just before the row, not from the row itself: the compact stuck row is
    // shorter, and measuring the row would let that height change flip the state back and forth (a flicker)
    const mark = h('div', { class: 'subtabs-mark', 'aria-hidden': 'true' });
    subNav.before(mark);
    const mt = parseFloat(getComputedStyle(subNav).marginTop) || 0;
    const onScroll = () => { if (!subNav.isConnected) { window.removeEventListener('scroll', onScroll); return; } const was = subNav.classList.contains('stuck'), now = mark.getBoundingClientRect().top + mt <= 57.5;
      if (was === now) return;
      subNav.classList.toggle('stuck', now);
      const cur = subNav.querySelector('[aria-current]'); // a compact row can scroll sideways: keep the current sub-tab in view
      if (now && cur && subNav.scrollWidth > subNav.clientWidth) subNav.scrollLeft = cur.offsetLeft - subNav.clientWidth / 2 + cur.offsetWidth / 2;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  if (smooth) {
    // keep the sub-tab row where it was: at the top of the screen if you had scrolled past it, otherwise where you were
    window.scrollTo(0, wasBelow ? Math.max(0, headEnd(root) - 57) : keepY);
    const nav = wasBelow && root.querySelector('.subtabs');
    if (nav) { const d = nav.getBoundingClientRect().top - 57; if (d > 0) window.scrollBy(0, d); }
    requestAnimationFrame(() => { main.style.minHeight = ''; });
    return;
  }
  if (!params.get('keep')) window.scrollTo(0, 0);
}

// ---- status in the top bar ----
function ago(iso) {
  if (!iso) return 'not yet';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

let lastFull = null;
async function status() {
  const box = document.getElementById('status');
  const [live, st] = await Promise.all([load('live.json', { fresh: true }).catch(() => null), load('status.json', { again: true }).catch(() => null)]);
  if (st && lastFull && st.fullUpdate !== lastFull) forget(); // new data since this page was opened
  lastFull = st?.fullUpdate || lastFull;
  box.replaceChildren(
    h('span', {}, h('b', {}, 'Quotes '), h('span', { class: 'measured' }, live ? ago(live.generated) : 'unavailable')),
    h('span', {}, h('b', {}, 'Full update '), h('span', { class: 'measured' }, st ? ago(st.fullUpdate) : 'unavailable')));
  return live;
}

// ---- theme toggle ----
function themeButton() {
  const btn = document.getElementById('theme-btn');
  const sync = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    btn.replaceChildren(dark ? 'Light' : 'Dark', h('span', { class: 'wide-only' }, '\u00a0mode'));
    btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.setAttribute('aria-pressed', String(dark));
  };
  btn.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch (e) { /* private mode */ }
    sync();
  });
  sync();
}

// ---- footer with the visitor counter ----
async function footer() {
  const foot = document.getElementById('foot');
  const left = h('div', { class: 'foot-credit' },
    h('span', { class: 'foot-by' }, 'Created by ', h('span', { class: 'foot-name' }, AUTHOR)));
  const mid = h('span', { class: 'foot-src' }, 'Public data from FRED, BLS, BEA, Census, the Federal Reserve, US Treasury, EIA, the UK Office for National Statistics, the Bank of England, Eurostat, the Bundesbank, India\'s Ministry of Statistics, the Reserve Bank of India, Japan\'s Cabinet Office and Statistics Bureau, the Bank of Japan and the IMF; market quotes via Yahoo Finance; bank outlooks from public summaries. Not investment advice.');
  const right = h('span', { id: 'visits' });
  left.append(h('button', { type: 'button', class: 'btn foot-sub', onclick: () => subscribe.open('footer') }, 'Subscribe to Substack'));
  foot.replaceChildren(left, mid, right);
  if (!GOATCOUNTER_CODE) return;
  const base = `https://${GOATCOUNTER_CODE}.goatcounter.com`;
  const s = document.createElement('script');
  s.async = true; s.src = 'https://gc.zgo.at/count.js'; s.dataset.goatcounter = `${base}/count`;
  document.body.append(s);
  try {
    const r = await fetch(`${base}/counter/TOTAL.json`);
    if (r.ok) {
      const js = await r.json();
      right.replaceChildren('Visits ', h('span', { class: 'measured' }, js.count));
    }
  } catch (e) { /* counter is optional */ }
}

// ---- Substack subscribe pop-up ----
// Shown once a visitor has spent real time on the site (45 seconds, or a third page), never in the first
// visit's opening seconds; dismissed, it stays away for three weeks, and for a year after a click on
// Subscribe. The footer button opens it any time. The form itself is Substack's own embed, so the site
// never sees an email address.
const subscribe = (() => {
  const KEY = 'sub-pop';
  let dlg = null;
  const quietUntil = () => { try { return +(localStorage.getItem(KEY) || 0); } catch (e) { return 0; } };
  const quiet = (days) => { try { localStorage.setItem(KEY, String(Date.now() + days * 864e5)); } catch (e) { /* private mode */ } };
  const build = () => {
    dlg = h('dialog', { class: 'sub-pop', 'aria-labelledby': 'sub-title' },
      h('button', { type: 'button', class: 'sub-close', 'aria-label': 'Close', onclick: () => close() }, '×'),
      h('p', { class: 'sub-kicker' }, AUTHOR),
      h('h2', { id: 'sub-title', tabindex: '-1', autofocus: true }, 'Get the read on US macro by email'),
      h('p', { class: 'sub-text' }, 'What moved in growth, jobs, inflation, rates and energy, and why it matters. Free; unsubscribe any time.'),
      h('iframe', { src: `${SUBSTACK}/embed`, title: 'Subscribe on Substack', class: 'sub-frame', loading: 'lazy', scrolling: 'no' }),
      h('p', { class: 'sub-alt' }, 'Form not loading? ', h('a', { href: `${SUBSTACK}/subscribe`, target: '_blank', rel: 'noopener', onclick: () => quiet(365) }, 'Subscribe on Substack'), '.'));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Esc
    dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); }); // tap outside the card
    document.body.append(dlg);
    // a click inside the Substack frame shows up as the page losing focus to it: count that as subscribing
    addEventListener('blur', () => { if (dlg.open && document.activeElement?.classList.contains('sub-frame')) quiet(365); });
  };
  const close = () => { if (dlg?.open) dlg.close(); if (quietUntil() < Date.now() + 864e5) quiet(21); };
  const open = (why) => {
    if (!dlg) build();
    if (dlg.open) return;
    dlg.showModal();
    try { window.goatcounter?.count?.({ path: `subscribe-popup-${why}`, event: true }); } catch (e) { /* optional */ }
  };
  const auto = () => { if (Date.now() > quietUntil() && !document.querySelector('dialog[open]')) open('auto'); };
  let pages = 0;
  addEventListener('hashchange', () => { if (++pages === 2) setTimeout(auto, 4000); });
  setTimeout(auto, 45000);
  return { open };
})();

// ---- main tabs on the menu (US, Global markets) fold away ----
function fold(li, open) {
  li.querySelector('.nav-toggle').setAttribute('aria-expanded', String(open));
  li.querySelector('ol').hidden = !open;
}
document.querySelectorAll('.nav-main').forEach((li) => li.querySelector('.nav-toggle').addEventListener('click', (e) => fold(li, e.currentTarget.getAttribute('aria-expanded') !== 'true')));

// ---- menu on small screens ----
function menu() {
  const btn = document.getElementById('menu-btn'), side = document.getElementById('sidebar');
  btn.addEventListener('click', () => {
    const open = side.dataset.open !== 'true';
    side.dataset.open = String(open);
    btn.setAttribute('aria-expanded', String(open));
  });
}

themeButton();
menu();
footer();
status();
window.addEventListener('hashchange', route);
route();

// Fresh quotes while the page is open: re-read live.json and redraw views that show it.
let polled = Date.now();
async function poll() {
  if (document.hidden) return;
  polled = Date.now();
  const live = await status();
  if (live) window.dispatchEvent(new CustomEvent('live', { detail: live }));
}
setInterval(poll, LIVE_POLL_MINUTES * 60000);
// a tab left in the background catches up as soon as it is looked at again
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - polled > LIVE_POLL_MINUTES * 60000) poll(); });
