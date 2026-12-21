// Prints the growth rates, ratios and spreads the pages calculate, using the site's own code (site/js/data.js),
// so scripts/external_checks.py tests what visitors see. Run from the repository root: node tools/qa/page_numbers.mjs
import fs from 'node:fs';

const src = fs.readFileSync('site/js/data.js', 'utf8');
const D = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
const J = (f) => JSON.parse(fs.readFileSync(`site/data/${f}.json`, 'utf8'));
const m = J('macro'), f = J('fiscal');
const S = (id, k = 1) => D.S(m, id, k);
const out = {};
const put = (k, pts, n = 60) => { out[k] = pts.slice(-n).map(([t, v]) => [D.iso(t), v]); };

for (const id of ['CPIAUCSL', 'CPILFESL', 'PCEPI', 'PCEPILFE', 'INDPRO', 'TOTALSL', 'RSAFS', 'PCEC96', 'NEWORDER', 'DSPIC96', 'CUSR0000SETA01', 'CUSR0000SETA02', 'CSUSHPINSA', 'CES0500000003', 'M2SL']) put(`yoy:${id}`, D.yoy(S(id)));
for (const id of ['OPHNFB', 'ECIWAG', 'ULCNFB', 'PNFIC1', 'GDP', 'GDPC1']) put(`yoy:${id}`, D.yoyQ(S(id)));
put('chg:PAYEMS', D.change(S('PAYEMS')));
put('spread:10y2y', D.combine(S('DGS10'), [S('DGS2')], (a, b) => a - b, 5), 1500);
put('spread:10y3m', D.combine(S('DGS10'), [S('DGS3MO')], (a, b) => a - b, 5), 1500);

const mon = f.monthly.map(([ym, fy, r, o, d]) => [D.T(ym), r, o, d, fy]);
const gdp = S('GDP');
put('deficit12:gdp', D.ratio(D.rolling(mon.map((x) => [x[0], x[3]]), 12), gdp), 160);
const fy = {};
for (const x of mon) { const y = (fy[x[4]] ||= { r: 0, o: 0, d: 0, n: 0 }); y.r += x[1]; y.o += x[2]; y.d += x[3]; y.n += 1; }
for (const k of ['r', 'o', 'd']) out[`fy:${k}`] = Object.entries(fy).filter(([, v]) => v.n === 12).map(([y, v]) => [`${y}-09-30`, v[k]]);
put('gdp:FGSDODNS', D.ratio(S('FGSDODNS', 1e-3), gdp));
put('gdp:CMDEBT', D.ratio(S('CMDEBT', 1e-3), gdp));
put('gdp:BCNSDODNS', D.ratio(S('BCNSDODNS', 1e-3), gdp));
put('gdp:NCBEILQ027S', D.ratio(S('NCBEILQ027S', 1e-3), gdp));
const ca = S('IEABC', 1e-3);
put('ca:gdp', ca.map(([t, v]) => { const g = D.at(gdp, t); return g ? [t, (v * 4 / g[1]) * 100] : null; }).filter(Boolean));
process.stdout.write(JSON.stringify(out));
