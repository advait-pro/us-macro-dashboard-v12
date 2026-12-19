import { h } from './charts.js';
import { load } from './data.js';
import { GOATCOUNTER_CODE, LIVE_POLL_MINUTES, AUTHOR, AUTHOR_LINK, AUTHOR_LINK_TEXT } from './config.js';
import * as overview from './views/overview.js';
import * as economy from './views/economy.js';
import * as fiscal from './views/fiscal.js';
import * as states from './views/states.js';
import * as energy from './views/energy.js';
import * as rates from './views/rates.js';
import * as liquidity from './views/liquidity.js';
import * as external from './views/external.js';
import * as sources from './views/sources.js';
import * as outlook from './views/outlook.js';
import * as overlay from './views/overlay.js';
import * as guide from './views/guide.js';

const VIEWS = { overview, outlook, economy, fiscal, states, energy, rates, liquidity, external, overlay, guide, sources };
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
  const { view, params } = getState();
  const token = ++renderToken;
  document.querySelectorAll('.sidebar a').forEach((a) => {
    if (a.getAttribute('href') === `#${view}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.getElementById('sidebar').dataset.open = 'false';
  document.getElementById('menu-btn').setAttribute('aria-expanded', 'false');
  const mod = VIEWS[view];
  const subs = mod.SUBS || null;
  let sub = subs ? params.get('s') : null;
  if (subs && !subs.some(([id]) => id === sub)) sub = subs[0][0];
  const root = h('div', { class: 'view', 'data-view': view, 'data-sub': sub || '' });
  main.replaceChildren(root);
  // sub-tabs sit directly under the view heading
  const subNav = subs ? h('nav', { class: 'subtabs', 'aria-label': 'Sections' }, subs.map(([id, label]) =>
    h('a', { href: `#${view}?s=${id}`, 'aria-current': id === sub ? 'page' : null }, label))) : null;
  if (subNav) {
    new MutationObserver((_, obs) => {
      const head = root.querySelector('.view-head');
      if (head) { head.after(subNav); obs.disconnect(); }
    }).observe(root, { childList: true });
  }
  try {
    await mod.render(root, params, { setParam, sub, isCurrent: () => token === renderToken });
  } catch (e) {
    console.error(e);
    root.append(h('p', { class: 'note' }, `This view could not be drawn: ${e.message}`));
  }
  if (subNav && !subNav.isConnected) root.prepend(subNav);
  const subLabel = subs ? subs.find(([id]) => id === sub)[1] : '';
  document.title = `${root.querySelector('h1')?.textContent || 'Overview'}${subLabel ? `: ${subLabel}` : ''} | US Macro Mindmap`;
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

async function status() {
  const box = document.getElementById('status');
  const [live, st] = await Promise.all([load('live.json', { fresh: true }).catch(() => null), load('status.json').catch(() => null)]);
  box.replaceChildren(
    h('span', {}, h('b', {}, 'Quotes '), h('span', { class: 'measured' }, live ? ago(live.generated) : 'unavailable')),
    h('span', {}, h('b', {}, 'Full update '), h('span', { class: 'measured' }, st ? ago(st.fullUpdate) : 'unavailable')));
  return live;
}

// ---- typeface: try a few pairings; the choice is kept in this browser ----
export const TYPES = [
  ['default', 'Red Hat', null],
  ['calibri', 'Red Hat + Calibri Light', 'family=Carlito:wght@400;700'],
  ['editorial', 'Editorial', 'family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Source+Sans+3:wght@400;500&family=IBM+Plex+Mono:wght@400;500'],
  ['swiss', 'Swiss', 'family=Inter+Tight:wght@500;600&family=Inter:wght@400;500&family=JetBrains+Mono:wght@400;500'],
  ['grotesk', 'Grotesk', 'family=Space+Grotesk:wght@500;600&family=DM+Sans:opsz,wght@9..40,400;9..40,500&family=DM+Mono:wght@400;500'],
  ['newsprint', 'Newsprint', 'family=Newsreader:opsz,wght@6..72,500;6..72,600&family=Public+Sans:wght@400;500&family=Roboto+Mono:wght@400;500'],
];
function typePicker() {
  const sel = document.getElementById('type-pick');
  if (!sel) return;
  const apply = (k) => {
    const t = TYPES.find((x) => x[0] === k) || TYPES[0];
    if (t[2] && !document.getElementById(`font-${t[0]}`)) {
      document.head.append(h('link', { id: `font-${t[0]}`, rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${t[2]}&display=swap` }));
    }
    if (t[0] === 'default') delete document.documentElement.dataset.type; else document.documentElement.dataset.type = t[0];
    try { localStorage.setItem('type', t[0]); } catch (e) { /* private mode */ }
    window.dispatchEvent(new Event('resize'));
  };
  sel.replaceChildren(...TYPES.map(([k, label]) => h('option', { value: k }, label)));
  sel.value = document.documentElement.dataset.type || 'default';
  if (sel.value !== 'default') apply(sel.value);
  sel.addEventListener('change', () => apply(sel.value));
}

// ---- theme toggle ----
function themeButton() {
  const btn = document.getElementById('theme-btn');
  const sync = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    btn.textContent = dark ? 'Light mode' : 'Dark mode';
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
    h('span', { class: 'foot-name' }, AUTHOR),
    h('a', { href: AUTHOR_LINK, target: '_blank', rel: 'noopener' }, AUTHOR_LINK_TEXT));
  const mid = h('span', { class: 'foot-src' }, 'Public data from FRED, BLS, BEA, Census, the Federal Reserve, US Treasury and EIA; market quotes via Yahoo Finance; bank outlooks from public summaries. Not investment advice.');
  const right = h('span', { id: 'visits' });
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
typePicker();
menu();
footer();
status();
window.addEventListener('hashchange', route);
route();

// Fresh quotes while the page is open: re-read live.json and redraw views that show it.
setInterval(async () => {
  if (document.hidden) return;
  const live = await status();
  if (live) window.dispatchEvent(new CustomEvent('live', { detail: live }));
}, LIVE_POLL_MINUTES * 60000);
