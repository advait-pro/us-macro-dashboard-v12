# World trade data

The Global trade tab reads files made from CEPII's BACI database, which comes out once a year, usually at the end of
January. They are built by hand, not in the nightly update, because the download is over a gigabyte.

1. Look at https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37 for a newer version than the `version` in
   `site/data/world-energy.json`, and download the HS12 file.
2. Get the map outlines: `npm pack world-atlas` and unpack it.
3. `pip install polars`, then `python3 tools/trade/build_world_trade.py BACI_HS12_V<version>.zip path/to/package`
4. Keep a condensed copy: `python3 tools/trade/condense_baci.py BACI_HS12_V<version>.zip archive/source`, and delete the
   previous version's two files there (they stay in the git history).
5. Run `python3 scripts/external_checks.py` and read the Global trade lines, then look at the tab for odd flows.

Tonnes that are impossible for the price paid (under a fifth or over eight times the year's typical price) are worked
out from the value instead; the share of trade this affects is stored as `fixed` and shown under the map.

For the US, newer figures than BACI's come from the Census Bureau in the nightly update (`scripts/ustrade.py` writes
`site/data/trade/USA-census.json`). Once a new BACI release covers a year, that year's Census figures drop out of the list.
