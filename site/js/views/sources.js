import { h } from '../charts.js';
import { load } from '../data.js';
import { viewHead, failed } from '../ui.js';

export async function render(root) {
  root.append(viewHead('Data sources', 'Where every figure on this site comes from, and when each source last updated.'));
  let st;
  try { st = await load('status.json'); } catch (e) { root.append(failed('Source list', e)); return; }
  const when = (k) => {
    const s = st.sources?.[k];
    if (!s?.last) return 'not yet';
    return new Date(s.last).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  };
  root.append(h('div', { class: 'panels sources' }, (st.catalogue || []).map((c) => h('div', { class: 'source-row' },
    h('strong', {}, c.key),
    h('span', {}, c.text, ' ', h('a', { href: c.url, rel: 'noopener' }, c.url.replace('https://', ''))),
    h('span', { class: 'measured note' }, `Updated ${when(c.key)}`)))));
}
