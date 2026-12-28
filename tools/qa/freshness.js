// Freshness sweep: opens every page and lists the last date drawn on every line of every time chart, and the date on every tile.
//   node tools/qa/freshness.js <out.json> [route regex] [site folder, default this repo's site/]
// Then: python3 tools/qa/freshness.py <out.json>   (what is older than its kind of data should be)
// The site folder should be a fresh copy of the published site: this repo's own data files are only as new as the last commit.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const OUT = process.argv[2], ONLY = process.argv[3] && new RegExp(process.argv[3]), SITE = path.resolve(process.argv[4] || path.join(__dirname, '../../site'));
if (!OUT) { console.error('usage: node freshness.js <out.json> [route regex] [site folder]'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((q, s) => {
  const f = path.join(SITE, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); s.end(); return; }
  s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});

async function open(b, port) {
  const c = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await c.addInitScript(() => localStorage.setItem('sub-pop', String(Date.now() + 9e11)));
  const p = await c.newPage(); await p.route(/goatcounter|zgo\.at|substack/, (r) => r.abort());
  await p.goto(`http://localhost:${port}/#sources`); await p.waitForTimeout(900);
  await p.evaluate(async () => {
    const m = await import(new URL('js/charts.js', location.href).href); window.__c = [];
    m.tap.on = (kind, cfg) => { if (kind === 'chart' && cfg.series) window.__c.push({ title: cfg.title || cfg.label || '', src: cfg.src || '', freq: cfg.freq || '', lines: cfg.series.map((s) => { const q = (s.points || []).filter((x) => x && x[1] != null && isFinite(x[0])); const e = q[q.length - 1], t = q.slice(-14).map((x) => x[0]), g = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); return { name: s.name || '', last: e ? new Date(e[0]).toISOString().slice(0, 10) : null, n: q.length, gap: g.length ? g[g.length >> 1] / 864e5 : null }; }) }); };
  });
  return p;
}

(async () => {
  await new Promise((r) => server.listen(0, r)); const port = server.address().port, b = await chromium.launch();
  const first = await open(b, port);
  const views = await first.$$eval('.sidebar a[href^="#"]', (as) => [...new Set(as.map((a) => a.getAttribute('href').slice(1)))]);
  const todo = views.filter((v) => !ONLY || ONLY.test(v)), out = {};
  const work = async (p) => {
    for (let v; (v = todo.shift());) {
      const seen = new Set(), queue = [v];
      while (queue.length) {
        const r = queue.shift(); if (seen.has(r)) continue; seen.add(r);
        await p.evaluate((x) => { window.__c.length = 0; location.hash = x; }, r); await p.waitForTimeout(1500);
        for (let y = 0; y < 7000; y += 1100) { await p.evaluate((q) => scrollTo(0, q), y); await p.waitForTimeout(60); }
        const subs = await p.$$eval('.subtabs a[href^="#"]', (as) => as.map((a) => a.getAttribute('href').slice(1)));
        if (r === v) for (const s of subs) if (!/s=stories/.test(s)) queue.push(s);
        out[r] = await p.evaluate(() => ({ charts: window.__c.slice(), tiles: [...document.querySelectorAll('main .reading-cell')].map((c) => ({ label: c.querySelector('.label')?.textContent.trim(), value: c.querySelector('.reading, .value')?.textContent.trim(), when: c.querySelector('.when, .measured, time')?.textContent.trim() })) }));
      }
    }
  };
  await Promise.all([work(first), ...(await Promise.all([1, 2, 3].map(() => open(b, port)))).map(work)]);
  fs.writeFileSync(OUT, JSON.stringify(out)); console.log(`${Object.keys(out).length} pages, ${Object.values(out).reduce((a, x) => a + x.charts.length, 0)} charts drawn`);
  await b.close(); server.close();
})();
