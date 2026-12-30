import { h } from '../charts.js';
import { load } from '../data.js';
import { failed, note, panel, seg, table, viewHead } from '../ui.js';

const LOCAL = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const CITY = { 'America/New_York': 'New York', 'Europe/London': 'London', 'Europe/Berlin': 'Berlin', 'Asia/Kolkata': 'India', 'Asia/Tokyo': 'Tokyo' };

// the name each source goes by in the update log, where it differs from the name shown
const LOGGED = { 'US-listed companies by sector': 'SEC', 'GDP by industry': 'BEA', 'Household wealth': 'Z.1', 'Oil and gas': 'Oil', 'World economy': 'IMF', 'Germany statistics': 'Germany', 'Japan statistics': 'Japan', 'Neutral rate': 'Neutral', 'Stock studies': 'Stock', 'World rates': 'World',
  JODI: 'Inventories', USDA: 'Inventories', USGS: 'Inventories', 'IMF prices': 'Inventories', PortWatch: 'Transport', UNCTAD: 'Transport', 'Freight rates': 'Transport', 'Freight futures': 'Transport', 'Air cargo': 'Transport' };
const FIXED = { Digitraffic: 'Live in your browser', 'Map shapes': 'Does not change', 'Sea routes': 'Does not change', 'World trade': 'Once a year', 'Investment banking': 'After each annual report' };
const logged = (k) => LOGGED[k] || (/^(UK|India) /.test(k) ? k.split(' ')[0] : k);

// ---- when each number is updated ----
function timetable(d) {
  const now = Date.now();
  const rows = d.rows.map((r) => ({ ...r, at: r.next.map((x) => new Date(x)).find((x) => +x > now) }));
  const out = h('div');
  let place = 'All';
  const draw = () => {
    const show = rows.filter((r) => place === 'All' || r.place === place).sort((a, b) => (a.at || Infinity) - (b.at || Infinity));
    out.replaceChildren(table([
      { label: 'Next, in your time', get: (r) => (r.at ? h('span', { class: 'next' }, LOCAL.format(r.at)) : r.basis === 'calendar' ? 'Not announced yet' : 'No set date') },
      { label: 'What', get: (r) => h('span', {}, h('strong', {}, r.name), h('span', { class: 'sub' }, place === 'All' ? `${r.place}. ${r.pages}` : r.pages)) },
      { label: 'Published by', get: (r) => r.source },
      { label: 'Usual time there', get: (r) => (r.time ? `${r.about ? 'About ' : ''}${r.time} ${CITY[r.zone]}` : 'No fixed time') },
      { label: 'Where the date comes from', get: (r) => (r.basis === 'free' ? `Out ${r.rule}` : r.rule[0].toUpperCase() + r.rule.slice(1)) },
    ], show));
  };
  draw();
  const p = panel('When each number is updated', 'Next release first', { cls: 'timetable' });
  p.body.remove();
  p.node.append(
    seg(['All', ...new Set(rows.map((r) => r.place))].map((p) => [p, p]), place, (v) => { place = v; draw(); }, 'Country'),
    out,
    note(`Dates come from the publishers' own calendars where they have one, read ${new Date(d.generated).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}; the others follow the publisher's usual day, which holidays can move. For anything with a set time, the site looks ${d.tries[0]} minute after it is due and again ${d.tries.slice(1, -1).join(', ')} and ${d.tries[d.tries.length - 1]} minutes after, because some sources take a while to pass a new figure on. Everything is also read again each weekday evening, New York time.`));
  return p.node;
}

export async function render(root) {
  root.append(viewHead('Data sources', 'Where every figure on this site comes from, when each one is next updated, and when each source was last read.'));
  try { root.append(timetable(await load('releases.json'))); } catch (e) { root.append(failed('The release timetable', e)); }
  let st;
  try { st = await load('status.json'); } catch (e) { root.append(failed('Source list', e)); return; }
  let live = null;
  try { live = await load('live.json'); } catch (e) { /* optional */ }
  let ol = null;
  try { ol = await load('outlook.json'); } catch (e) { /* optional */ }
  const when = (k) => {
    if (k === 'Outlook') return ol?.asOf ? `Compiled ${ol.asOf}` : 'Compiled by hand';
    if (FIXED[k]) return FIXED[k];
    const last = k === 'Live' ? live?.generated : st.sources?.[logged(k)]?.last;
    if (!last) return 'Last file kept';
    return 'Read ' + new Date(last).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  };
  root.append(h('div', { class: 'panels sources' }, (st.catalogue || []).map((c) => h('div', { class: 'source-row' },
    h('strong', {}, c.key),
    h('span', {}, c.text, ' ', h('a', { href: c.url, rel: 'noopener' }, c.url.replace('https://', ''))),
    h('span', { class: 'measured note' }, when(c.key))))));
}
