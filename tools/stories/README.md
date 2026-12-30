# Writing case studies

Each main section of the site has a Stories sub-tab (`#<view>?s=stories`). Stories live in
`site/data/stories.json`; the reader is `site/js/stories.js`; the data is `site/data/history.json`,
built by `scripts/history.py` during the full update (monthly values since 1990 of every FRED series the
site uses, plus FEDFUNDS, USREC, BAA10Y, T10Y2Y, the S&P 500 monthly close, EIA oil production and trade,
and each state's share of US GDP).

## What a story is

A story is a **case study**, written the way a good Substack post is: it sets up the context, makes
an argument, and shows what happened with the data in a way the reader remembers. It is not a
chart tour. Ask: what is the surprising or misunderstood thing here, and which two or three charts
prove it?

Shape (see `curve-called-crisis` in stories.json as the model):

- **Title** that makes a claim or asks the question ("The curve that called the crisis", "Where the
  Fed's trillions actually went"), not a label.
- **Dek** of 2 to 4 sentences: the hook and why it matters.
- **Stats**: 3 or 4 key numbers, each with a short label.
- **4 to 6 sections**, each with a title that says what happened, and 1 or 2 short paragraphs.
- **2 to 6 charts** inside sections, each with a "What to notice" caption that tells the reader
  where to look and what it means, 1 to 5 dated notes on the chart, and a link to the full chart.
- **One pull quote**: an original line from the essay that sums up the argument. Never a quote
  attributed to a real person unless it is on the public record word for word.
- **What economists have learned** (`lessons`): exactly 3 takeaways that turn the story into a building
  block for understanding the economy. Each has a short title that states the idea, 1 to 3 plain sentences,
  and a `cite` naming the research it rests on (authors, year, *title*, journal or book). Only well-known,
  published work you are sure exists, with the authors, year and journal right; claim only what that work
  found, and say so where findings are mixed. Prefer classic and widely cited papers, Fed or central-bank
  research, and textbooks. No links (they rot); the citation is enough to find the work.
- **Sources** paragraph.

Mixing units: put series with the same units on one axis (2-year and 10-year yields together);
use `right: true` only when the second line has different units, and check the chart still makes the
point (an inversion squashed onto a wide right axis doesn't). Use distinct colours:
`var(--color-cool)`, `var(--color-accent)`, `var(--color-ok)`, `var(--color-bad)`.

## Rules

1. **No typed numbers.** Every figure in the text, stats and captions is a placeholder, so the words
   always match the chart and update with revisions. Years, event dates ("September 2008") and round
   facts from the public record ("eleven hikes") are fine as words.
2. **Context from the public record only.** Causes and events must be well documented (Fed statements,
   NBER, BEA, EIA, BLS, Treasury). Do not invent causes for recent moves; where the record is thin, state
   what the data did. Check that recent claims still hold in the latest data (for example, whether a
   policy is still running).
3. **Read the rendered text.** Run `python3 tools/stories/check.py <tab>` and read every sentence with its
   numbers filled in. Fix any sentence the numbers contradict ("fell" with a rise, "record" that is not the
   maximum of the window, a month that is not the one meant, "two-thirds" that is really a quarter). It
   must print `MISSING: none`; it also flags chart links to pages that don't exist.
4. **Look at every chart** on laptop and phone, light and dark: lines distinguishable, notes readable,
   the caption true of what is drawn.
5. Plain English, short sentences, no jargon without a gloss.
6. Spread stories evenly across the 12 tabs: `economy, demographics, states, fiscal, external, rates,
   liquidity, energy, markets, banking, oilgas, power`. Target is 200 in all (about 18 per tab).

## Insight: what lifts a story above a summary

Work the argument out before writing a sentence of it.

1. **Name the idea.** Each story teaches two things: what happened, and a way of thinking the reader can use on the
   next headline. Write that second thing down in one sentence first ("a target set on a difference swings more than
   either of its parts"). Every section should move towards it.
2. **Show the mechanism.** Say how A led to B, one step at a time. If a step is a guess, call it one.
3. **Ask what the usual reading gets wrong**, then check it in the data. Split a change into its parts, compare whole
   years with single quarters, compare with similar cases. The surprise should come from a sum the reader can follow.
4. **Give the best opposing case**, in words its supporters would accept, and say what evidence would settle it.
5. **Say what isn't known.** Estimates, revisions and disputes belong in the story.
6. **Let each section raise the question that the next one answers.** Open on the tension, never on background. End on
   the wider idea or an open question, never on a summary or a joke.
7. Explain a hard idea by using it. One good comparison for each big idea, and only if the mechanics match.

## Sensitive subjects

Migration, religion, caste, region, birth rates, war, elections, inequality, disasters, job losses, and any living
politician or party.

- **Wit is for ideas, institutions' numbers and markets.** Never for people who lost something, a group, a region, a faith
  or a voter's choice. If the line would sting someone it describes, cut it.
- State what a policy was meant to do before what it did. Do not guess at motives or mock them.
- Where values differ, set out each side fairly and leave the reader to weigh them. The data can say what happened; it
  can't say what a country should want.
- Name governments and parties only where the facts need it, and hold all of them to the same standard.
- Say who carried the cost, plainly and with respect.
- Use the words people use for themselves. Avoid loaded terms, and explain a historical one if it has to appear.
- Titles state the finding. They do not take a side.

## Case study fields

```json
{ "kind": "case", "id": "unique-slug", "tab": "rates", "kicker": "Rates",
  "title": "…", "dek": "… {v:FEDFUNDS@2007-06|pct2} …", "from": "2003-01", "to": "2011-12",
  "stats": [ { "value": "{min:T10Y2Y@2005-06..2007-12|pp2}", "label": "lowest spread, {mind:T10Y2Y@2005-06..2007-12}" } ],
  "sections": [ { "title": "…", "body": ["paragraph", "paragraph"], "quote": "optional pull quote",
    "chart": { "title": "…", "from": "2003-01", "to": "2009-12",
      "series": [ { "id": "FEDFUNDS", "name": "Fed funds rate", "fmt": "pct2", "color": "var(--color-ok)",
                    "right": false, "t": "yoy", "scale": 1e-6 } ],
      "notes": [ { "at": "2006-02", "label": "Curve inverts" } ],
      "caption": "What to notice …", "link": ["#rates?s=yields", "Rates: live yields and the curve"] } } ],
  "lessons": [ { "title": "Long rates are a forecast of short rates", "body": "… plain sentences …",
    "cite": "Estrella and Mishkin (1998), *Predicting U.S. Recessions: Financial Variables as Leading Indicators*, Review of Economics and Statistics." } ],
  "sources": "…" }
```

`**bold**` and `*italic*` work in text. `t` (optional): `yoy` (% change on a year earlier) or `chg`
(change on the month before). `scale` multiplies charted values only (`1e-6` shows $ millions as $
trillions; say so in `name`). The explorer under each case starts with the case's percentage series
(or, if it has none, the first chart's) and lets the reader add any other.

The older format (`series` + `chapters`, no `kind`) still renders, but new stories should be cases.

## Placeholders

`{op:ID[:t]@YYYY-MM[..YYYY-MM]|format}`

| op | meaning |
|---|---|
| `v` | value at the month (quarterly and annual series: the period holding it) |
| `d` | change from A to B (`d:UNRATE@2008-01..2009-10`) |
| `pch` | % change from A to B |
| `max`, `min` | highest / lowest monthly value in A..B |
| `maxd`, `mind` | the month of it (format `yr` for annual series, `q` for quarterly) |

`{s:NAME|format}` prints a regression result from `history.json` `stats` (built by `scripts/subprime.py`).

A chart may set `kind`: `lab` (reader picks the lag and the loans; scatter plus predicted against actual) or
`lags` (fit at each lag); both read `x`, `y` (series ids) and `lag`. `stress` lets the reader cut asset values and see debt
as a share of assets (`x` ratio, `y` assets). `lab: {...}` replaces the wording of a `lab` chart (see `o` in `lagChart`), `lab.fixed`
hides the delay slider, and `pairs` offers other `x` and `y` series. All still need `series` for the source line.

A case built partly on outside figures says so in `basis`, which replaces the line under the title about where the figures come from.

`bars` draws bars: over years for yearly series (`id`, with `from` and `to`), or over named items (`cats`, each series with
`values`, one per name, and `src` naming the published source they were typed from). `stacked: true` piles the series up.
Typed bars are only for outside records the site has no series for, such as deal sizes or auction results.

Formats: `pct0-2`, `spct0-2` (signed %), `pp0-2` (points, signed), `bp`, `num0-2`, `usd0-2`, `k0`
(thousands), `mb1` (thousands as millions), `tm1` ($ millions as trillions), `bm0` ($ millions as
billions), `tb1` ($ billions as trillions), `x1`. Add `a` for the absolute value, for text such as
"fell {d:DGS2@2007-07..2008-12|pp1a}" or "a deficit of {v:FYFSGDA188S@2009-01|pct1a} of GDP".

Monthly values of daily series are monthly averages: say "a monthly low of", not "a low of", where the
daily figure differs (the April 2020 negative oil price was a daily settlement).

## Stories about another country

The UK's stories are in `site/data/uk_stories.json` and quote `site/data/uk_history.json`, which `scripts/uk_history.py`
builds from the UK pages' own files. The tab is the page's name in the address (`uk-rates`). Check them with
`python3 tools/stories/check.py uk`. Money is written with the pound sign outside the placeholder (`£{v:...|num1}`).
India's are `in_stories.json` and `in_history.json` (`scripts/india_history.py`), checked with `check.py in`.
Germany's are `de_stories.json` and `de_history.json` (`scripts/german_history.py`), checked with `check.py de`.
A placeholder or a chart can name a single day (`@2022-09-27`), for a series kept day by day (`..._D`).
