// Site check: every page, on a laptop and a phone, in light and dark mode.
// Serves site/ locally, finds every page from the menu and each page's sub-tabs, and reports:
//   - script errors, horizontal overflow, elements running off a phone screen
//   - text boxes that overlap each other, text cut off without an ellipsis
//   - charts side by side whose plots don't line up
//   - chart lettering hidden under its own outline
//   - broken values in text (NaN, undefined, null, Infinity, Invalid Date, [object ...])
//   - the same reading (same label) showing different values on different pages
//   - stale data: published quotes, the Treasury curve, market closes, each source's last update
// It also saves screenshots and the explanatory text of every page for a read-through.
// Usage: node tools/qa/sitecheck.js [outDir] [only]     only: a pattern for the pages to open, e.g. 'story=' (needs Playwright with Chromium)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const SITE = path.resolve(__dirname, '../../site');
const OUT = path.resolve(process.argv[2] || 'qa-out');
const PORT = 20000 + Math.floor(Math.random() * 10000); // several checks may run at once
const BAD = /\b(NaN|undefined|Infinity|Invalid Date)\b|\[object \w+\]|(^|\s)null(\s|$)/;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.xml': 'application/xml', '.txt': 'text/plain', '.gz': 'application/gzip' };

function serve() {
  return http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(SITE, path.normalize(p));
    if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(PORT);
}

const CONFIGS = [
  ['laptop-light', { viewport: { width: 1366, height: 900 } }, 'light'],
  ['laptop-dark', { viewport: { width: 1366, height: 900 } }, 'dark'],
  ['phone-light', { ...devices['iPhone 13'], deviceScaleFactor: 1 }, 'light'],
  ['phone-dark', { ...devices['iPhone 13'], deviceScaleFactor: 1 }, 'dark'],
];

// runs in the page: layout and text checks
function inspect(phone) {
  const main = document.querySelector('main') || document.body;
  const vis = (e) => { if (!e.checkVisibility()) return false; /* inside a closed <details> */ const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const skip = (e) => e.closest('.cover-art, .tooltip, .tm-tip, .touch-tip, [hidden], [aria-hidden="true"], .sr-only, .treemap, .spark');
  const out = { overflow: document.documentElement.scrollWidth - innerWidth, offscreen: [], overlaps: [], clipped: [], bad: [], readings: [], text: [] };
  // text-bearing leaves: elements with their own non-empty text
  const leaves = [];
  for (const e of main.querySelectorAll('*')) {
    if (skip(e) || !vis(e)) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    if (!own) continue;
    // an outline drawn over the letters hides them: chart text may have a stroke only behind its fill
    if (e instanceof SVGElement) { const s = getComputedStyle(e); if (s.stroke !== 'none' && parseFloat(s.strokeWidth) > 0 && +s.strokeOpacity > 0 && s.stroke !== s.fill && !/^stroke/.test(s.paintOrder)) out.bad.push(`outline over text: "${own.slice(0, 60)}"`); }
    if (BADRE.test(own)) out.bad.push(`${e.tagName.toLowerCase()}: "${own.slice(0, 80)}"`);
    // the part of the element actually on show: clip by every ancestor that hides its overflow (scrolling tables, panels)
    const full = e.getBoundingClientRect();
    let r = { left: full.left, top: full.top, right: full.right, bottom: full.bottom };
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (/(auto|scroll|hidden|clip)/.test(s.overflowX + s.overflowY)) { const q = a.getBoundingClientRect(); r = { left: Math.max(r.left, q.left), top: Math.max(r.top, q.top), right: Math.min(r.right, q.right), bottom: Math.min(r.bottom, q.bottom) }; }
    }
    // a first column that stays put covers the cells that slide under it
    const pin = e.closest('tr')?.firstElementChild;
    if (pin && !pin.contains(e)) { const s = getComputedStyle(pin); if (s.position === 'sticky' && !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor)) r.left = Math.max(r.left, pin.getBoundingClientRect().right); }
    r.width = r.right - r.left; r.height = r.bottom - r.top;
    if (r.width > 1 && r.height > 1) leaves.push({ e, r, t: own.slice(0, 40) });
    if (phone && r.right > innerWidth + 2 && !e.closest('.table-wrap, .seg, .subtabs, .controls, .chart, svg, [style*="overflow"]')) {
      let sc = e.parentElement, scrolls = false;
      while (sc && sc !== main) { const s = getComputedStyle(sc); if (/(auto|scroll|hidden)/.test(s.overflowX)) { scrolls = true; break; } sc = sc.parentElement; }
      if (!scrolls) out.offscreen.push(`${e.tagName.toLowerCase()}.${e.className} "${own.slice(0, 40)}" right=${Math.round(r.right)}`);
    }
    const s = getComputedStyle(e);
    if (e.tagName !== 'text' && /hidden|clip/.test(s.overflowX + s.overflow) && s.textOverflow !== 'ellipsis' && e.scrollWidth > e.clientWidth + 2) out.clipped.push(`${e.tagName.toLowerCase()}.${e.className} "${own.slice(0, 50)}"`);
  }
  // overlapping text: two separate leaves whose boxes cover each other substantially
  for (let i = 0; i < leaves.length && out.overlaps.length < 12; i++) {
    for (let j = i + 1; j < leaves.length; j++) {
      const a = leaves[i], b = leaves[j];
      // words in the same line of prose: a wrapped inline element's outer box covers its neighbours without touching them
      if (leaves[i].e.parentElement === leaves[j].e.parentElement && [leaves[i], leaves[j]].every((x) => getComputedStyle(x.e).display === 'inline')) continue;
      if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x <= 2 || y <= 2) continue;
      const small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
      if ((x * y) / small > 0.35) out.overlaps.push(`"${a.t}" × "${b.t}"`);
    }
  }
  // charts in the same row should start and end level when they are the same height
  out.uneven = [];
  for (const g of main.querySelectorAll('.panels')) {
    const rows = new Map();
    for (const p of g.children) {
      const svg = p.querySelector(':scope > .chart > svg');
      if (!svg || !vis(p)) continue;
      const r = svg.getBoundingClientRect(), top = Math.round(p.getBoundingClientRect().top);
      if (!rows.has(top)) rows.set(top, []);
      rows.get(top).push({ t: p.querySelector('h3')?.textContent.trim().slice(0, 40), bottom: r.bottom, height: r.height });
    }
    for (const row of rows.values()) for (const x of row.slice(1)) {
      if (Math.abs(x.height - row[0].height) < 2 && Math.abs(x.bottom - row[0].bottom) > 2) out.uneven.push(`"${row[0].t}" and "${x.t}" are ${Math.round(Math.abs(x.bottom - row[0].bottom))}px apart`);
    }
  }
  for (const c of main.querySelectorAll('.reading-cell')) {
    const label = c.querySelector('.label')?.textContent?.trim();
    const value = c.querySelector('.reading, .value')?.textContent?.trim();
    const when = c.querySelector('.when, .measured, time')?.textContent?.trim();
    if (label && value) out.readings.push({ label, value, when });
  }
  for (const e of main.querySelectorAll('.view-head p, .story-dek, .story-chapter p, ul.insights li, .note, .hero-text p, .section-title p, .step p, .lesson-text p, .lesson-real, .story-card p, .cover-sub, .cover p')) {
    if (!skip(e) && vis(e)) { const t = e.innerText.trim(); if (t.length > 40) out.text.push(t); }
  }
  return out;
}

async function routesOf(page) {
  await page.goto(`http://localhost:${PORT}/#overview`); await page.waitForTimeout(1500);
  const views = await page.$$eval('.sidebar a[href^="#"]', (as) => [...new Set(as.map((a) => a.getAttribute('href').slice(1)))]);
  const routes = [];
  for (const v of views) {
    await page.goto(`http://localhost:${PORT}/#${v}`); await page.waitForTimeout(1300);
    const subs = await page.$$eval('.subtabs a[href^="#"]', (as) => as.map((a) => a.getAttribute('href').slice(1)));
    if (subs.length) routes.push(...subs); else routes.push(v);
  }
  // the menu leads to each tab's list of stories, not into one: open the newest story of every tab too
  const newest = Object.fromEntries(['stories.json', 'uk_stories.json', 'in_stories.json', 'de_stories.json'].flatMap((f) => JSON.parse(fs.readFileSync(path.join(SITE, 'data', f), 'utf8')).stories).map((x) => [x.tab, x.id]));
  routes.push(...Object.entries(newest).map(([tab, id]) => `${tab}?s=stories&story=${id}`));
  const only = process.argv[3] && new RegExp(process.argv[3]);
  return [...new Set(routes)].filter((r) => !only || only.test(r));
}

async function staleness() {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(SITE, 'data', f), 'utf8'));
  const now = Date.now(), out = [];
  const bizDays = (d) => { let n = 0; const t = new Date(d + 'T00:00:00Z'); for (let x = new Date(t); x < new Date(now - 864e5); x.setUTCDate(x.getUTCDate() + 1)) { const w = x.getUTCDay(); if (w && w < 6) n++; } return n; };
  try { const m = read('macro.json').series.DGS10; const d = m[m.length - 1][0]; if (bizDays(d) > 2) out.push(`Treasury curve (DGS10) last ${d}: ${bizDays(d)} business days old`); } catch (e) { out.push(`macro.json unreadable: ${e.message}`); }
  try { const mk = read('markets.json'); const d = mk.heat?.equities?.asof; if (!d || bizDays(d) > 2) out.push(`Equity heatmap closes as of ${d}`); for (const [k, h] of [['equities', 'Equity'], ['sectors', 'Sector']]) if (mk.heat?.[k]?.asof < mk.series?.spx?.at(-1)[0]) out.push(`${h} heatmap closes are as of ${mk.heat[k].asof}, behind the S&P 500 on ${mk.series.spx.at(-1)[0]}`); const tsy = read('macro.json').series.DGS10.at(-1)[0], sp = mk.series?.spx?.at(-1)[0]; if (sp < tsy) out.push(`S&P 500 closes stop at ${sp}, but Treasury yields reach ${tsy}`); const lq = read('live.json').quotes?.spx, hs = mk.heat?.world?.items?.find((x) => x.symbol === '^GSPC'); if (lq?.prev && hs?.d1 != null && lq.time?.slice(0, 10) === hs.asof && Math.abs((lq.price / lq.prev - 1) * 100 - hs.d1) > 0.05) out.push(`S&P 500 day move: ${((lq.price / lq.prev - 1) * 100).toFixed(2)}% on the live tile, ${hs.d1}% on the heatmap`); if (read('live.json').quotes?.spx?.time?.slice(0, 10) < mk.series?.spx?.at(-1)[0]) out.push('The S&P 500 quote is older than its last close'); for (const [k, s] of Object.entries(mk.series || {})) { const l = s[s.length - 1][0]; if (bizDays(l) > 3) out.push(`markets.json ${k} last close ${l}`); } } catch (e) { out.push(`markets.json unreadable: ${e.message}`); }
  // India's and the UK's own pages against the world table, which carries the same indexes
  try { const w = read('markets.json').heat.world.items; for (const [f, id, sym] of [['in.json', 'NIFTY50', '^NSEI'], ['in.json', 'SENSEX', '^BSESN'], ['uk.json', 'FTSE100', '^FTSE']]) { const l = read(f).series[id]?.at(-1)?.[0], x0 = w.find((x) => x.symbol === sym), h = x0?.asof; if (h && !x0.open && l < h) out.push(`${f} ${id} stops at ${l}, but the world table has ${h}`); } } catch (e) { out.push(`Could not compare country indexes: ${e.message}`); }
  try { const st = read('status.json'); const fu = Date.parse(st.fullUpdate); if (now - fu > 36 * 3600e3 && new Date(now).getUTCDay() % 6) out.push(`Last full update ${st.fullUpdate}`); for (const [k, s] of Object.entries(st.sources || {})) if (s.failed && !s.ok) out.push(`Source ${k}: every fetch failed in the last update`); } catch (e) { out.push(`status.json unreadable: ${e.message}`); }
  // the published quotes (the 15-minute job publishes them without committing)
  try {
    const live = await (await fetch('https://raw.githubusercontent.com/advait-pro/us-macro-mindmap/main/data/live.json?t=' + now)).json();
    const age = (now - Date.parse(live.generated)) / 60000, d = new Date(now), mins = d.getUTCHours() * 60 + d.getUTCMinutes();
    const open = d.getUTCDay() >= 1 && d.getUTCDay() <= 5 && mins >= 13 * 60 + 40 && mins <= 21 * 60 + 30;
    if (open && age > 45) out.push(`Published live quotes are ${Math.round(age)} minutes old during US trading hours (generated ${live.generated})`);
    // the energy futures trade the same hours, so one that lags the others is probably an expired contract
    const fut = ['wti', 'brent', 'ng', 'rbob'].map((k) => live.quotes?.[k]).filter((q) => q?.time), newest = Math.max(...fut.map((q) => Date.parse(q.time + 'Z')));
    for (const q of fut) if (newest - Date.parse(q.time + 'Z') > 12 * 3600e3) out.push(`Live quote ${q.name} (${q.symbol}) last traded ${q.time}, more than 12 hours behind the other energy futures`);
  } catch (e) { out.push(`Could not read the published live.json: ${e.message}`); }
  return out;
}

(async () => {
  fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
  const server = serve();
  const b = await chromium.launch();
  const report = { when: new Date().toISOString(), routes: [], pages: {}, conflicts: [], stale: await staleness() };
  const probe = await b.newPage(); await probe.route(/goatcounter|zgo\.at|substack/, (r) => r.abort());
  report.routes = await routesOf(probe); await probe.close();
  const readings = {}; // label -> {value -> [where]}
  for (const [name, ctxOpts, theme] of CONFIGS) {
    const ctx = await b.newContext(ctxOpts);
    await ctx.addInitScript(([t, bad]) => { try { localStorage.setItem('theme', t); localStorage.setItem('sub-pop', String(Date.now() + 9e11)); } catch (e) { /* */ } window.BADRE = new RegExp(bad); }, [theme, BAD.source]);
    const page = await ctx.newPage();
    await page.route(/goatcounter|zgo\.at|substack/, (r) => r.abort());
    let errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|net::|Failed to load resource/.test(m.text())) errs.push(m.text()); });
    for (const r of report.routes) {
      errs = [];
      await page.goto(`http://localhost:${PORT}/#${r}`); await page.waitForTimeout(1400);
      const info = await page.evaluate(inspect, name.startsWith('phone'));
      const key = `${name} ${r}`;
      const problems = [];
      if (errs.length) problems.push(...errs.map((e) => `script error: ${e}`));
      if (info.overflow > 1) problems.push(`page is ${info.overflow}px wider than the screen`);
      problems.push(...info.offscreen.slice(0, 5).map((x) => `off screen: ${x}`));
      problems.push(...info.overlaps.slice(0, 6).map((x) => `overlapping text: ${x}`));
      problems.push(...info.clipped.slice(0, 5).map((x) => `cut-off text: ${x}`));
      problems.push(...info.uneven.slice(0, 5).map((x) => `charts not level: ${x}`));
      problems.push(...info.bad.slice(0, 5).map((x) => `broken value: ${x}`));
      const file = `${name}_${r.replace(/[^a-z0-9]+/gi, '_')}.png`;
      await page.screenshot({ path: path.join(OUT, 'shots', file), fullPage: true });
      report.pages[key] = { problems, shot: `shots/${file}` };
      if (name === 'laptop-light') {
        report.pages[key].text = info.text;
        for (const { label, value, when } of info.readings) {
          const rank = /^(highest|lowest|biggest (rise|fall)|united kingdom|india)\b/i.test(label); // a map page's tile names a rank or place, not what it measures
          const L = (/^(uk|in|de)-/.test(r) ? `${rank ? r : r.slice(0, 2)}: ` : '') + label.replace(/\s*\(.*?\)\s*$/, '').toLowerCase(); // country pages share names, not values
          ((readings[L] ||= {})[`${value} @ ${when || ''}`] ||= []).push(r);
        }
      }
      if (problems.length) console.log(`${key}: ${problems.length} problem(s)`);
    }
    await ctx.close();
  }
  for (const [label, vals] of Object.entries(readings)) {
    const keys = Object.keys(vals);
    // same label, same date stamp, different value = a real conflict; different dates are reported for review
    const byWhen = {};
    for (const k of keys) { const [v, w] = k.split(' @ '); (byWhen[w] ||= new Set()).add(v); }
    const views = new Set(keys.flatMap((k) => vals[k].map((r) => r.split('?')[0])));
    for (const [w, set] of Object.entries(byWhen)) if (set.size > 1 && views.size > 1) report.conflicts.push({ label, when: w, values: keys.filter((k) => k.endsWith(`@ ${w}`)).map((k) => `${k.split(' @ ')[0]} on ${vals[k].join(', ')}`) });
    if (keys.length > 1 && Object.keys(byWhen).length > 1 && views.size > 1) report.conflicts.push({ label, note: 'same reading shown with different dates on different pages', values: keys.map((k) => `${k} on ${vals[k].join(', ')}`) });
  }
  await b.close(); server.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  const md = [`# Site check ${report.when}`, '', `${report.routes.length} pages × ${CONFIGS.length} layouts.`, '', '## Stale data', ...(report.stale.length ? report.stale.map((s) => `- ${s}`) : ['- none found']), '',
    '## Page problems', ...Object.entries(report.pages).filter(([, p]) => p.problems.length).flatMap(([k, p]) => [`### ${k}`, ...p.problems.map((x) => `- ${x}`), `- screenshot: ${p.shot}`]), '',
    '## Same reading, different values', ...(report.conflicts.length ? report.conflicts.map((c) => `- ${c.label}${c.when !== undefined ? ` (${c.when || 'no date'})` : ''}${c.note ? ` [${c.note}]` : ''}: ${c.values.join(' | ')}`) : ['- none found']), '',
    '## Explanatory text (laptop, light) for a read-through', ...Object.entries(report.pages).filter(([k]) => k.startsWith('laptop-light')).flatMap(([k, p]) => [`### ${k.replace('laptop-light ', '')}`, ...(p.text || []).map((t) => `- ${t.replace(/\s+/g, ' ')}`)])];
  fs.writeFileSync(path.join(OUT, 'report.md'), md.join('\n'));
  const n = Object.values(report.pages).filter((p) => p.problems.length).length;
  console.log(`Done: ${report.routes.length} pages, ${n} page/layout combinations with problems, ${report.conflicts.length} reading conflicts, ${report.stale.length} stale-data notes. Report: ${path.join(OUT, 'report.md')}`);
})();
