# Site check

`node tools/qa/sitecheck.js <outDir>` serves `site/` locally and opens every page (found from the menu and
each page's sub-tabs, plus the newest story of each tab) on a laptop and a phone, in light and dark mode. It writes `report.md`,
`report.json` and full-page screenshots to `<outDir>` (default `qa-out/`, which is not committed).
A second argument limits the run to pages that match it, such as `'story='`.

It flags script errors, pages wider than the screen, text running off a phone screen, overlapping or
cut-off text, side-by-side charts whose plots don't line up, broken values (NaN, undefined, null, Invalid Date), the same reading showing different
values on different pages, and stale data (Treasury curve, market closes, last full update, and the
published live quotes during US trading hours). The report also collects every page's explanatory text
so it can be read through for logic errors.

Needs Node 18+ and Playwright with Chromium (`npm i playwright && npx playwright install chromium`).

## External checks

`scripts/external_checks.py` runs at the end of every full update and compares the numbers the site calculates
with figures published elsewhere (Fed, BEA, Census, FDIC, FHFA, World Bank, OECD, BIS, IMF, CDC, SEC).
Results: `archive/external_checks.md` (readable) and `archive/external_checks.json`. Each result gives its level:
1 an independent source, 2 the publisher's own version of the number, 3 a recalculation because none is published.

- **REVIEW** means outside tolerance. Find out why before changing anything: fix the code if ours is wrong; if the
  two measure different things, say so in the check's note. Never widen a tolerance just to clear a flag.
- **Not run** lists sources that failed; a wrong series ID shows here.
- When you add a calculated number to the site, add a check for it, or add it to `UNCOVERED` with the reason.

`archive/sector_mix_review.json` lists company values in the US sector mix that look odd but may be real. Read the
company's 10-K cover before adding a value to `BAD_FLOAT` or `READ_BY_HAND` in `scripts/sectormix.py`.
