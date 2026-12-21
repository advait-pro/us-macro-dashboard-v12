# Site check

`node tools/qa/sitecheck.js <outDir>` serves `site/` locally and opens every page (found from the menu and
each page's sub-tabs) on a laptop and a phone, in light and dark mode. It writes `report.md`,
`report.json` and full-page screenshots to `<outDir>` (default `qa-out/`, which is not committed).

It flags script errors, pages wider than the screen, text running off a phone screen, overlapping or
cut-off text, broken values (NaN, undefined, null, Invalid Date), the same reading showing different
values on different pages, and stale data (Treasury curve, market closes, last full update, and the
published live quotes during US trading hours). The report also collects every page's explanatory text
so it can be read through for logic errors.

Needs Node 18+ and Playwright with Chromium (`npm i playwright && npx playwright install chromium`).
