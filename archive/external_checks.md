# External checks

Run 2026-12-21T20:22+00:00 UTC. 103 numbers compared: 47 with an independent source, 53 with the publisher's own figure, 3 recalculated. 2 outside tolerance, 58 not run.

## Outside tolerance

- **Oil and gas: Crude output by state adds up to the US total**: ours 13489.0, theirs 13991.0 thousand b/d (2026-09-01; EIA, published total; allowed gap 139.91). worst of 12 dates to 2026-09-01
- **Energy: Henry Hub gas futures curve: nearest contract**: ours 3.584, theirs 2.54 $ (2026-12-04; EIA spot price; allowed gap 0.635). futures against spot; worst of 60 dates to 2026-12-15

## Not run

- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, cpi_bls: URLError: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>
- rates, check: no FRED key here
- rates, check: no FRED key here
- fiscal, check: no FRED key here
- fiscal, check: no FRED key here
- fiscal, check: no FRED key here
- fiscal, share: no FRED key here
- fiscal, debt: no FRED key here
- fiscal, check: no FRED key here
- fiscal, check: no FRED key here
- fiscal, check: no FRED key here
- fiscal, check: no FRED key here
- external, check: no FRED key here
- external, world_bank_ca: URLError: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>
- states, taxes: no FRED key here
- people, check: URLError: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>
- people, check: URLError: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>
- people, check: URLError: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>
- people, check: SiteSkipped: api.worldbank.org failed 4 times in a row this run
- people, check: SiteSkipped: api.worldbank.org failed 4 times in a row this run
- people, check: SiteSkipped: api.worldbank.org failed 4 times in a row this run
- people, check: SiteSkipped: api.worldbank.org failed 4 times in a row this run
- people, check: no FRED key here
- people, state_pop: no FRED key here
- banking, hist: no FRED key here
- banking, hist: no FRED key here
- banking, hist: no FRED key here
- households, check: no FRED key here
- industry, fred_shares: no FRED key here
- industry, world_bank: SiteSkipped: api.worldbank.org failed 4 times in a row this run
- sector_mix, profits: no FRED key here
- sector_mix, caps: URLError: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>
- markets, indexes: no FRED key here
- markets, caps: URLError: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>
- energy, spot: no FRED key here

## No outside figure exists

- Liquidity: Net liquidity (Fed assets less Treasury cash and reverse repo). a market convention; no agency publishes it. The three inputs are Fed and Treasury figures as published
- Oil and gas: Regional groupings of trade partners. the groups are defined by this site; country figures add up to the EIA total, which is checked
- Oil and gas: Pennsylvania well totals. the state publishes wells, not a statewide unconventional total by month
- Banking: Incremental loan-to-deposit ratio. defined by this site; its loan and deposit inputs are checked
- Banking: Big-five fee shares. shares of five banks chosen by this site; each bank's fee total is checked
- Global markets: Lines rebased to 100. plain rescaling of prices; the price changes are checked
- Stories: Differences and extremes quoted in the text. taken from series on the site by code; the calculated series behind them (growth rates, spreads, state shares) are checked
- States: Budget balance and debt as % of state GDP. no agency publishes the ratio by state; tax receipts and state GDP, two of its inputs, are checked

## All checks

| Area | Number | Ours | Theirs | Unit | Date | Source | Level | Result |
|---|---|---|---|---|---|---|---|---|
| Rates | 10-year minus 2-year spread, from the Treasury | 0.48 | 0.48 | pts | 2025-05-14 | US Treasury daily par yields | 2 | ok |
| Rates | 10-year minus 3-month spread, from the Treasury | 0.12 | 0.12 | pts | 2025-05-14 | US Treasury daily par yields | 2 | ok |
| Economy | Median Fed funds dot, 2026 | 4.125 | 4.1 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2027 | 4.625 | 4.6 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2028 | 4.125 | 4.1 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2029 | 3.625 | 3.6 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, longer run | 3.4375 | 3.4 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Fiscal | Receipts by category add up to the total | 3315.0 | 3314.89 | $bn | 2017 | Treasury Monthly Statement totals | 3 | ok |
| Fiscal | Outlays by category add up to the total | 3980.7 | 3980.61 | $bn | 2017 | Treasury Monthly Statement totals | 3 | ok |
| Trade | Goods exports to Mexico | 277.19 | 277.1946 | $bn | 2021 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from Mexico | 452.01 | 452.015 | $bn | 2022 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with Mexico | -99.41 | -99.4171 | $bn | 2019 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods exports to Canada | 266.73 | 266.7345 | $bn | 2016 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from Canada | 270.03 | 270.0255 | $bn | 2020 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with Canada | -16.3 | -16.2916 | $bn | 2017 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods exports to China | 115.59 | 115.5948 | $bn | 2016 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from China | 427.23 | 427.2343 | $bn | 2023 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with China | -279.6 | -279.6078 | $bn | 2023 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods exports to Japan | 75.16 | 75.1638 | $bn | 2018 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from Japan | 119.51 | 119.5065 | $bn | 2020 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with Japan | -68.26 | -68.2531 | $bn | 2024 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods exports to Germany | 53.97 | 53.9654 | $bn | 2017 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from Germany | 127.45 | 127.4549 | $bn | 2019 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with Germany | -67.95 | -67.9568 | $bn | 2018 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods exports to United Kingdom | 76.8 | 76.805 | $bn | 2022 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from United Kingdom | 56.26 | 56.2639 | $bn | 2021 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with United Kingdom | 5.41 | 5.4033 | $bn | 2021 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods exports to Taiwan | 25.74 | 25.7358 | $bn | 2017 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from Taiwan | 42.42 | 42.4175 | $bn | 2017 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with Taiwan | -13.17 | -13.1649 | $bn | 2016 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods exports to South Korea | 48.36 | 48.3563 | $bn | 2017 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods imports from South Korea | 71.42 | 71.4165 | $bn | 2017 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance with South Korea | -20.98 | -20.972 | $bn | 2019 | Census Bureau, published country tables | 2 | ok |
| Trade | Goods balance, all countries | -1234.6 | -1259.62 | $bn | 2025 | BEA balance of payments (a separate accounting basis) | 1 | ok |
| States | State GDP, every state and year | 31.2 | 31.1524 | $bn | Vermont 2015 | BEA regional accounts, direct download | 2 | ok |
| States | State share of US GDP, every state and year | 14.4796 | 14.3916 | pts | California 2020 | BEA state GDP over BEA's US total | 2 | ok |
| States | Sum of state GDP | 18183.2 | 18295.019 | $bn | 2015 | BEA, published US total | 2 | ok |
| Demographics | Births per 1,000 women aged 15 to 44 | 54.1 | 53.9 |  | 2024 | CDC National Vital Statistics, year ending in June | 1 | ok |
| Banking | Loans written off, all loans | 0.706 | 0.64 | % | 2024-12-31 | Federal Reserve, charge-off and delinquency rates at commercial banks | 1 | ok |
| Banking | Loans written off, credit cards | 4.697 | 4.43 | % | 2024-03-31 | Federal Reserve, charge-off and delinquency rates at commercial banks | 1 | ok |
| Banking | Loans 30+ days late or not accruing | 1.604 | 1.5 | % | 2024-12-31 | Federal Reserve, charge-off and delinquency rates at commercial banks | 1 | ok |
| Banking | Card balances 30+ days late | 3.054 | 3.23 | % | 2024-06-30 | Federal Reserve, charge-off and delinquency rates at commercial banks | 1 | ok |
| Banking | Total bank loans (sum of all insured banks) | 12452.06 | 12271.3643 | $bn | 2023-12-31 | Federal Reserve H.8 survey of banks | 1 | ok |
| Banking | Total bank deposits (sum of all insured banks) | 20547.95 | 18951.2937 | $bn | 2026-03-31 | Federal Reserve H.8 survey of banks | 1 | ok |
| Banking | Business loans (sum of all insured banks) | 2371.15 | 2771.1183 | $bn | 2024-12-31 | Federal Reserve H.8 survey of banks | 1 | ok |
| Banking | Credit card loans (sum of all insured banks) | 1204.43 | 1064.1737 | $bn | 2025-12-31 | Federal Reserve H.8 survey of banks | 1 | ok |
| Banking | Return on assets | 1.278 | 1.2864 | % | 2026-09-30 | FDIC's own ratio for each bank, averaged by size | 2 | ok |
| Banking | Return on equity | 13.074 | 13.1098 | % | 2026-09-30 | FDIC's own ratio for each bank, averaged by size | 2 | ok |
| Banking | Net interest margin | 3.38 | 3.3916 | % | 2026-09-30 | FDIC's own ratio for each bank, averaged by size | 2 | ok |
| Banking | Loans written off | 0.547 | 0.5478 | % | 2026-09-30 | FDIC's own ratio for each bank, averaged by size | 2 | ok |
| Banking | JPMorgan Chase: investment banking fees (advisory + underwriting) | 6977.0 | 6686.0 | $m | 2022 | The bank's own tagged total in its SEC filing | 2 | ok |
| Banking | Goldman Sachs: investment banking fees (advisory + underwriting) | 9339.0 | 9348.0 | $m | 2025 | The bank's own tagged total in its SEC filing | 2 | ok |
| Banking | Morgan Stanley: investment banking fees (advisory + underwriting) | 6170.0 | 6705.0 | $m | 2024 | The bank's own tagged total in its SEC filing | 2 | ok |
| Banking | Bank of America: investment banking fees (advisory + underwriting) | 5525.0 | 5327.0 | $m | 2018 | The bank's own tagged total in its SEC filing | 2 | ok |
| Banking | Citigroup: investment banking fees (advisory + underwriting) | None | None | $m |  | The bank's own tagged total in its SEC filing | 2 | no data |
| Banking | House price growth by state, all states | 5.86 | 5.8551 | % | WI | FHFA index, direct download | 2 | ok |
| Household wealth | Net worth | 155430.6 | 146405.012 | $bn | 2023-10-01 | Fed Distributional Financial Accounts, all wealth groups added up | 1 | ok |
| Household wealth | Total assets | 175717.4 | 165281.693 | $bn | 2023-10-01 | Fed Distributional Financial Accounts, all wealth groups added up | 1 | ok |
| Household wealth | Home mortgages | 13029.4 | 13029.438 | $bn | 2023-10-01 | Fed Distributional Financial Accounts, all wealth groups added up | 1 | ok |
| Household wealth | Consumer credit | 4995.6 | 4995.65 | $bn | 2025-04-01 | Fed Distributional Financial Accounts, all wealth groups added up | 1 | ok |
| Household wealth | Real estate, share of assets | 27.7864 | 27.0772 | % | 2023-10-01 | Fed Distributional Financial Accounts, all wealth groups added up | 1 | ok |
| Household wealth | Stocks and mutual funds, share of assets | 31.0938 | 31.9561 | % | 2026-04-01 | Fed Distributional Financial Accounts, all wealth groups added up | 1 | ok |
| Household wealth | Debt, share of assets | 10.1267 | 9.9186 | % | 2026-07-01 | Fed Distributional Financial Accounts, all wealth groups added up | 1 | ok |
| Household wealth | Home mortgage debt against credit reports | 13029.4 | 12612.0 | $bn | 2023-10-01 | New York Fed panel of credit reports | 1 | ok |
| Household wealth | Household debt by type adds up to the total | 18775.7 | 18775.7 | $bn | 2025-10-01 | New York Fed, published total | 2 | ok |
| GDP by industry | Sector shares add up to 100% | 100.2 | 100.0 | % | 1997 | Definition | 3 | ok |
| GDP by industry | Sector contributions add up to real GDP growth | 3.28 | 3.4 | pts | 2023Q1 | BEA, published real GDP growth | 2 | ok |
| GDP by industry | Real GDP growth, quarterly | 3.2 | 3.2 | % | 2021Q3 | BEA national accounts (a separate release) | 2 | ok |
| US sector mix | Our total market value as % of the Fed's total for US-listed shares | 85.6685 | 82.0 | % | 2015 | Federal Reserve Z.1, public corporate equities | 1 | ok |
| US sector mix | Communication services, share of market value 2020 | 9.3407 | 10.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Consumer discretionary, share of market value 2020 | 11.5212 | 10.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Consumer staples, share of market value 2020 | 7.0144 | 7.0 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Energy, share of market value 2020 | 2.7854 | 2.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Health care, share of market value 2020 | 13.9222 | 14.7 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Industrials, share of market value 2020 | 9.1981 | 8.0 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Materials, share of market value 2020 | 2.6743 | 2.5 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Real estate, share of market value 2020 | 3.731 | 2.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Utilities, share of market value 2020 | 2.9747 | 3.1 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Technology and financials together, share of market value 2020 | 36.8006 | 37.5 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Communication services, share of market value 2025 | 8.5824 | 9.8 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Consumer discretionary, share of market value 2025 | 10.7024 | 10.4 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Consumer staples, share of market value 2025 | 5.0933 | 5.5 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Energy, share of market value 2025 | 3.0979 | 3.0 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Financials, share of market value 2025 | 14.6547 | 13.9 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Health care, share of market value 2025 | 9.5591 | 9.3 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Industrials, share of market value 2025 | 9.1385 | 8.6 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Information technology, share of market value 2025 | 32.0625 | 33.1 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Materials, share of market value 2025 | 2.2424 | 1.9 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Real estate, share of market value 2025 | 2.4449 | 2.0 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Utilities, share of market value 2025 | 2.2826 | 2.4 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| Global markets | Exchange rates behind the 3, 6 and 12-month changes | 98.826 | 100.0 | % of Fed rate | JPY 2025-12-19 | Federal Reserve H.10 noon rates | 1 | ok |
| Global markets | Treasury bills, notes and bonds, all maturities | 29620.9 | 29620.9625 | $bn | 2026-11-30 | Treasury, published total | 2 | ok |
| Global markets | WTI crude: price a year ago | 56.6595 | 56.8 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Global markets | Brent crude: price a year ago | 60.471 | 61.35 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Global markets | Natural gas: price a year ago | 3.9838 | 3.58 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Energy | Energy production by source adds up to the total | 97.652 | 97.651 | quads | 2019 | EIA, published total | 2 | ok |
| Energy | Energy use by sector adds up to the total | 94.268 | 94.478 | quads | 2015 | EIA, published total | 2 | ok |
| Oil and gas | Crude imports by country add up to the US total | 6259.0 | 6257.0 |  | 2026-04-01 | EIA, published total | 2 | ok |
| Oil and gas | Crude exports by country add up to the US total | 4737.0 | 4735.0 |  | 2026-06-01 | EIA, published total | 2 | ok |
| Oil and gas | LNG exports by country add up to the US total | 17.283 | 17.394 |  | 2026-01-01 | EIA, published total | 2 | ok |
| Oil and gas | Crude output by state adds up to the US total | 13489.0 | 13991.0 | thousand b/d | 2026-09-01 | EIA, published total | 2 | REVIEW |
| Energy | WTI futures curve: nearest contract | 83.98 | 87.59 | $ | 2026-11-20 | EIA spot price | 1 | ok |
| Energy | Brent futures curve: nearest contract | 90.75 | 101.36 | $ | 2026-12-08 | EIA spot price | 1 | ok |
| Energy | Henry Hub gas futures curve: nearest contract | 3.584 | 2.54 | $ | 2026-12-04 | EIA spot price | 1 | REVIEW |
