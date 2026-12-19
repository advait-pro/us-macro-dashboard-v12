# US Macro Monitor (v12)

A static dashboard of the US economy, federal and state finances, energy, rates, liquidity, the balance of payments and trade. The site is in `site/`; GitHub Actions refreshes its data and publishes it with GitHub Pages.

## Updates

- **Live quotes** (`.github/workflows/live-update.yml`): every 15 minutes, 13:00 to 21:45 UTC on weekdays. Fetches crude, gas, Treasury yields, the dollar and the S&P 500, plus today's futures curves, from Yahoo Finance (about 10 minutes delayed) and republishes the site.
- **Full update** (`.github/workflows/full-update.yml`): weekdays at 23:30 UTC, on any push that changes `scripts/`, `site/` or the workflows, and on demand. Downloads FRED, Treasury, Census and EIA data, saves it in `archive/`, writes `site/data/` and commits it.

## Setup

1. Settings > Secrets and variables > Actions: add `FRED_API_KEY`, `CENSUS_API_KEY` and `EIA_API_KEY` (all free).
2. Settings > Pages > Build and deployment > Source: **GitHub Actions**. A private repository needs a paid GitHub plan for Pages; on the free plan, make the repository public.
3. Visitor counter: create a free site at goatcounter.com, put its code in `site/js/config.js`, and tick "Allow adding visitor counts on your website" in GoatCounter's settings.

## Run locally

```bash
FRED_API_KEY=... python scripts/fetch_data.py
python scripts/fetch_live.py
cd site && python -m http.server 8000
```

Design: a custom blend of the Coral, Furrow and Dusk themes from [Hallmark](https://github.com/nutlope/hallmark) (MIT), with light and dark modes.
