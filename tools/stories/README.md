# Writing stories

Each main section of the site has a Stories sub-tab (`#<view>?s=stories`). Stories live in
`site/data/stories.json`; the reader is `site/js/stories.js`; the data is `site/data/history.json`,
built by `scripts/history.py` during the full update (monthly values since 1990 of every FRED series the
site uses, plus FEDFUNDS, USREC, BAA10Y, T10Y2Y, the S&P 500 monthly close, EIA oil production and trade,
and each state's share of US GDP).

## Rules

1. **No typed numbers.** Every figure in `dek` and chapter `text` is a placeholder, so the words always
   match the chart and update with revisions. Years, event dates ("September 2008") and round facts from
   the public record ("eleven hikes") are fine as words.
2. **Context from the public record only.** Causes and events must be well documented (Fed statements,
   NBER, BEA, EIA, BLS, Treasury). Do not invent causes for recent moves; where the record is thin, state
   what the data did.
3. **Read the rendered text.** Run `python3 tools/stories/check.py <tab>` and read every sentence with its
   numbers filled in. Fix any sentence the numbers contradict ("fell" with a rise, "record" that is not the
   maximum of the window, a month that is not the one meant). It must print `MISSING: none`.
4. **Every series links to its full chart** on the site (`link: [href, text]`), where one exists.
5. Plain English, short sentences, no jargon without a gloss. 4 to 7 chapters. Each chapter 2 to 4
   sentences. Titles say what happened.
6. Spread stories evenly across the 11 tabs: `economy, demographics, states, fiscal, external, rates,
   liquidity, energy, markets, banking, oilgas`. Target is 100 stories in all (about 9 per tab).

## Story fields

```json
{ "id": "unique-slug", "tab": "rates", "title": "…", "dek": "… {v:FEDFUNDS@2007-06|pct2} …",
  "from": "2005-01", "to": "2026-12",
  "series": [ { "id": "FEDFUNDS", "name": "Fed funds rate", "fmt": "pct2", "right": false, "t": "yoy",
                "scale": 1e-6, "link": ["#rates?s=history", "Rates: policy, spreads and credit"] } ],
  "chapters": [ { "from": "2007-08", "to": "2008-12", "title": "…", "text": "…" } ],
  "note": "optional extra source note" }
```

`t` (optional): `yoy` (% change on a year earlier) or `chg` (change on the month before).
`scale` (optional) multiplies charted values only (e.g. `1e-6` shows $ millions as $ trillions; say so in
`name`). `right: true` puts a series on the right axis.

## Placeholders

`{op:ID[:t]@YYYY-MM[..YYYY-MM]|format}`

| op | meaning |
|---|---|
| `v` | value at the month (quarterly and annual series: the period holding it) |
| `d` | change from A to B (`d:UNRATE@2008-01..2009-10`) |
| `pch` | % change from A to B |
| `max`, `min` | highest / lowest monthly value in A..B |
| `maxd`, `mind` | the month of it (format `yr` for annual series, `q` for quarterly) |

Formats: `pct0-2`, `spct0-2` (signed %), `pp0-2` (points, signed), `bp`, `num0-2`, `usd0-2`, `k0`
(thousands), `mb1` (thousands as millions), `tm1` ($ millions as trillions), `bm0` ($ millions as
billions), `tb1` ($ billions as trillions), `x1`. Add `a` for the absolute value, for text such as
"fell {d:DGS2@2007-07..2008-12|pp1a}" or "a deficit of {v:FYFSGDA188S@2009-01|pct1a} of GDP".

Monthly values of daily series are monthly averages: say "a monthly low of", not "a low of", where the
daily figure differs (the April 2020 negative oil price was a daily settlement).
