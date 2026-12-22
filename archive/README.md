# Stored history

Everything the site has downloaded and needs to keep. The nightly update adds to the files below and commits them, so
each day's version can also be recovered from the git history.

| Where | What |
|---|---|
| `series/` | One CSV per FRED or Federal Reserve series, full history |
| `treasury/` | Debt to the Penny, Daily Treasury Statement cash, Monthly Treasury Statement |
| `futures/futures_daily.csv` | Daily closes of the futures contracts (Yahoo Finance) |
| `states/`, `eia/`, `trade/`, `sep/` | State finances, EIA annual energy, Census trade, Fed projections |
| `pa_wells/`, `crude_imports.json.gz`, `oilgas_cache.json` | Pennsylvania wells month by month, crude imports by grade and refinery, other oil and gas data |
| `bank_cache.json`, `ib_cache.json`, `sec_sic.json`, `demo_fred.json` | Banking, investment banking, SEC industry codes, demographics |
| `run_log.csv`, `external_checks.*`, `sector_mix_review.json` | What each update did, and the checks against outside figures |
| `source/` | Large files from the publishers, saved by hand (below) |

World trade by country and the world energy flows are in `site/data/trade/` and `site/data/world-energy.json`.

## source/

Saved 21 December 2026. None of these is read by the nightly update.

| File | What | From |
|---|---|---|
| `baci_202601_chapters.parquet` | Goods trade between every pair of countries, 2012 to 2024, by HS chapter, $ thousands | CEPII, BACI 202601 (HS 2012), condensed |
| `baci_202601_fuels.parquet` | The same for each fuel product (HS chapter 27, six digits), with tonnes | CEPII, BACI 202601 (HS 2012), condensed |
| `fed_z1_ddp_2026-12-09.tar.xz` | Financial Accounts (Z.1), every series and its full history, third quarter 2026 release | Federal Reserve Board, Data Download Program |
| `fed_h15_ddp_2026-12-18.tar.xz` | Interest rates (H.15), full history | Federal Reserve Board, Data Download Program |
| `fhfa_nmdb_2026-09-24.tar.xz` | National Mortgage Database: new and outstanding mortgages, and performance | FHFA |
| `consumer_credit_2026-12-20.zip` | Household debt report data (second and third quarters of 2026), credit card trends, 2025 credit card market report | New York Fed, CFPB |
| `cdc_state_life_expectancy_2018_2024.csv` | Life expectancy at birth by state and sex, 2018 to 2024; used by the site if CDC does not answer | CDC National Center for Health Statistics |
| `world-atlas-2.0.2.tgz` | Country outlines for the maps | Natural Earth, via npm |

BACI is under the Etalab Open Licence 2.0: free to reuse with credit to CEPII. The full BACI file (1.27 GB, all 5,000
products) is too large for this repository; it is at https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37
(`BACI_HS12_V202601.zip`, SHA-256 `2dd0dd6174f11e9fc33b9bacf001d50c1913dbfeed9cba30876a1668b2b75bf9`).
`tools/trade/condense_baci.py` makes the two Parquet files from it. Run it with each yearly release.

The Fed ends its Data Download Program packages on 31 March 2027. The site no longer uses them: household wealth
comes from the tables published with each Z.1 release. The full history of every Z.1 series stays available as
CSV and XML files on https://www.federalreserve.gov/releases/z1/.
