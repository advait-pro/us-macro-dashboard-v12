# External checks

Run 2026-12-21T21:29+00:00 UTC. 181 numbers compared: 122 with an independent source, 56 with the publisher's own figure, 3 recalculated. 0 outside tolerance, 52 not run.

## Outside tolerance

None.

## Not run

- growth_rates, check CPIAUCSL: no FRED key here
- growth_rates, check CPILFESL: no FRED key here
- growth_rates, check PCEPI: no FRED key here
- growth_rates, check PCEPILFE: no FRED key here
- growth_rates, check INDPRO: no FRED key here
- growth_rates, check TOTALSL: no FRED key here
- growth_rates, check RSAFS: no FRED key here
- growth_rates, check PCEC96: no FRED key here
- growth_rates, check NEWORDER: no FRED key here
- growth_rates, check DSPIC96: no FRED key here
- growth_rates, check CUSR0000SETA01: no FRED key here
- growth_rates, check CUSR0000SETA02: no FRED key here
- growth_rates, check CSUSHPINSA: no FRED key here
- growth_rates, check CES0500000003: no FRED key here
- growth_rates, check M2SL: no FRED key here
- growth_rates, check OPHNFB: no FRED key here
- growth_rates, check ECIWAG: no FRED key here
- growth_rates, check ULCNFB: no FRED key here
- growth_rates, check PNFIC1: no FRED key here
- growth_rates, check GDP: no FRED key here
- growth_rates, check GDPC1: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, check: no FRED key here
- growth_rates, cpi_bls: KeyError: 'series'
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
- states, taxes: no FRED key here
- people, check: no FRED key here
- people, state_pop: no FRED key here
- banking, hist nim: no FRED key here
- banking, hist roa: no FRED key here
- banking, hist roe: no FRED key here
- households, check: no FRED key here
- industry, check 12: no FRED key here
- industry, check 6: no FRED key here
- industry, check 11: no FRED key here
- industry, check 49: no FRED key here
- industry, check 54: no FRED key here
- industry, check 35: no FRED key here
- industry, check 34: no FRED key here
- sector_mix, profits: no FRED key here
- markets, indexes: no FRED key here
- energy, spot: no FRED key here

## No outside figure exists

- Rates: Today's curve between the quoted maturities. an intraday estimate, replaced each evening by the Treasury's official figures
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
| Rates | 10-year minus 2-year spread, from the Treasury | 0.49 | 0.49 | pts | 2025-05-15 | US Treasury daily par yields | 2 | ok |
| Rates | 10-year minus 3-month spread, from the Treasury | 0.07 | 0.07 | pts | 2025-05-15 | US Treasury daily par yields | 2 | ok |
| Economy | Median Fed funds dot, 2026 | 4.125 | 4.1 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2027 | 4.625 | 4.6 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2028 | 4.125 | 4.1 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2029 | 3.625 | 3.6 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, longer run | 3.4375 | 3.4 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Fiscal | Receipts by category add up to the total | 3315.0 | 3314.89 | $bn | 2017 | Treasury Monthly Statement totals | 3 | ok |
| Fiscal | Outlays by category add up to the total | 3980.7 | 3980.61 | $bn | 2017 | Treasury Monthly Statement totals | 3 | ok |
| Trade | Current account, % of GDP, yearly | -4.075 | -4.0912 | % | 2024 | World Bank | 1 | ok |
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
| Demographics | Population growth | 0.35 | 0.4085 | % | 2020 | World Bank (SP.POP.GROW, from UN estimates) | 1 | ok |
| Demographics | Share aged 65 and over | 17.36 | 16.4738 | % | 2021 | World Bank (SP.POP.65UP.TO.ZS, from UN estimates) | 1 | ok |
| Demographics | Share under 15 | 17.29 | 17.099 | % | 2025 | World Bank (SP.POP.0014.TO.ZS, from UN estimates) | 1 | ok |
| Demographics | Working-age share | 64.5 | 65.3801 | % | 2021 | World Bank (SP.POP.1564.TO.ZS, from UN estimates) | 1 | ok |
| Demographics | People 65+ per 100 of working age | 26.9 | 25.1969 | % | 2021 | World Bank (SP.POP.DPND.OL, from UN estimates) | 1 | ok |
| Demographics | Birth rate per 1,000 | 12.0 | 11.8 | % | 2017 | World Bank (SP.DYN.CBRT.IN, from UN estimates) | 1 | ok |
| Demographics | Population density, people per square mile | 94.5 | 94.5673 |  | 2022 | World Bank (EN.POP.DNST) | 1 | ok |
| Demographics | Share aged 65 and over, against the national file | 18.97 | 18.9058 | % | 2025 | Census national estimates (a separate file, all residents) | 2 | ok |
| Demographics | Share under 15, against the national file | 17.93 | 17.8708 | % | 2022 | Census national estimates (a separate file, all residents) | 2 | ok |
| Demographics | Working-age share, against the national file | 64.5 | 64.6205 | % | 2021 | Census national estimates (a separate file, all residents) | 2 | ok |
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
| GDP by industry | Manufacturing, share of GDP | 9.8 | 9.8831 | % | 2024 | World Bank (NV.IND.MANF.ZS) | 1 | ok |
| GDP by industry | Farming, share of GDP | 0.8 | 0.9476 | % | 2020 | World Bank (NV.AGR.TOTL.ZS) | 1 | ok |
| US sector mix | Our total market value as % of the Fed's total for US-listed shares | 85.6668 | 82.0 | % | 2015 | Federal Reserve Z.1, public corporate equities | 1 | ok |
| US sector mix | Communication services, share of market value 2020 | 9.3414 | 10.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Consumer discretionary, share of market value 2020 | 11.5254 | 10.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Consumer staples, share of market value 2020 | 7.0162 | 7.0 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Energy, share of market value 2020 | 2.7864 | 2.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Health care, share of market value 2020 | 13.9306 | 14.7 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Industrials, share of market value 2020 | 9.202 | 8.0 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Materials, share of market value 2020 | 2.6779 | 2.5 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Real estate, share of market value 2020 | 3.7323 | 2.8 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Utilities, share of market value 2020 | 2.9752 | 3.1 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Technology and financials together, share of market value 2020 | 36.8123 | 37.5 | % | 2020-06-30 | S&P 500 index fund report to the SEC, 0001104659-20-100524 | 1 | ok |
| US sector mix | Communication services, share of market value 2025 | 8.5829 | 9.8 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Consumer discretionary, share of market value 2025 | 10.704 | 10.4 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Consumer staples, share of market value 2025 | 5.0941 | 5.5 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Energy, share of market value 2025 | 3.0982 | 3.0 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Financials, share of market value 2025 | 14.6585 | 13.9 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Health care, share of market value 2025 | 9.5633 | 9.3 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Industrials, share of market value 2025 | 9.1408 | 8.6 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Information technology, share of market value 2025 | 32.066 | 33.1 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Materials, share of market value 2025 | 2.2436 | 1.9 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Real estate, share of market value 2025 | 2.4455 | 2.0 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| US sector mix | Utilities, share of market value 2025 | 2.2827 | 2.4 | % | 2025-06-30 | S&P 500 index fund report to the SEC, 0001104659-25-083923 | 1 | ok |
| Global markets | Exchange rates behind the 3, 6 and 12-month changes | 98.8276 | 100.0 | % of Fed rate | JPY 2025-12-19 | Federal Reserve H.10 noon rates | 1 | ok |
| Global markets | Apple: market value against its reported public float | 4970.2 | 3253.4 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Alphabet: market value against its reported public float | 3567.2 | 1900.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Microsoft: market value against its reported public float | 3406.8 | 3600.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Nvidia: market value against its reported public float | 3394.6 | 4000.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Amazon: market value against its reported public float | 2915.4 | 2118.1 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Broadcom: market value against its reported public float | 1912.6 | 939.2 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Meta: market value against its reported public float | 1846.9 | 1600.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Tesla: market value against its reported public float | 1547.7 | 892.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Eli Lilly: market value against its reported public float | 1235.9 | 807.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Walmart: market value against its reported public float | 963.4 | 391.7 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | JPMorgan Chase: market value against its reported public float | 812.4 | 794.4 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Visa: market value against its reported public float | 745.9 | 601.1 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Johnson & Johnson: market value against its reported public float | 612.3 | 367.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Mastercard: market value against its reported public float | 573.9 | 505.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Cisco: market value against its reported public float | 518.4 | 247.5 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | AbbVie: market value against its reported public float | 507.8 | 325.1 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Palantir: market value against its reported public float | 498.9 | 299.3 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Costco: market value against its reported public float | 457.3 | 475.2 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Chevron: market value against its reported public float | 401.4 | 247.4 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Procter & Gamble: market value against its reported public float | 401.1 | 333.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Coca-Cola: market value against its reported public float | 399.0 | 300.6 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Oracle: market value against its reported public float | 379.9 | 346.8 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | GE Aerospace: market value against its reported public float | 360.8 | 270.2 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Merck: market value against its reported public float | 335.5 | 198.1 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Home Depot: market value against its reported public float | 326.9 | 371.8 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Bank of America: market value against its reported public float | 323.7 | 351.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | UnitedHealth: market value against its reported public float | 312.1 | 281.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Philip Morris: market value against its reported public float | 281.6 | 283.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | RTX: market value against its reported public float | 277.2 | 195.4 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | IBM: market value against its reported public float | 266.1 | 274.5 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Caterpillar: market value against its reported public float | 266.1 | 180.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Morgan Stanley: market value against its reported public float | 263.1 | 218.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Netflix: market value against its reported public float | 259.0 | 565.7 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Wells Fargo: market value against its reported public float | 234.9 | 257.3 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Linde: market value against its reported public float | 229.8 | 220.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Disney: market value against its reported public float | 223.2 | 176.6 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Verizon: market value against its reported public float | 207.9 | 182.4 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | American Express: market value against its reported public float | 200.9 | 221.8 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | McDonald's: market value against its reported public float | 198.7 | 208.5 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | PepsiCo: market value against its reported public float | 186.5 | 179.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Abbott: market value against its reported public float | 182.8 | 232.2 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | T-Mobile US: market value against its reported public float | 178.5 | 112.4 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | NextEra Energy: market value against its reported public float | 172.5 | 142.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | AT&T: market value against its reported public float | 158.8 | 207.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | ConocoPhillips: market value against its reported public float | 156.5 | 112.0 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Intuitive Surgical: market value against its reported public float | 149.0 | 193.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Boeing: market value against its reported public float | 127.8 | 158.3 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Uber: market value against its reported public float | 123.4 | 187.6 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Lowe's: market value against its reported public float | 121.0 | 126.9 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Booking: market value against its reported public float | 112.5 | 187.4 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Honeywell: market value against its reported public float | 72.9 | 145.3 | $bn | 2026-12-21 | The company's 10-K, 2025 | 1 | ok |
| Global markets | Treasury bills, notes and bonds, all maturities | 29620.9 | 29620.9625 | $bn | 2026-11-30 | Treasury, published total | 2 | ok |
| Global markets | WTI crude: price a year ago | 56.6586 | 56.8 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Global markets | Brent crude: price a year ago | 60.468 | 61.35 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Global markets | Natural gas: price a year ago | 3.9842 | 3.58 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Energy | Energy production by source adds up to the total | 97.652 | 97.651 | quads | 2019 | EIA, published total | 2 | ok |
| Energy | Energy use by sector adds up to the total | 94.268 | 94.478 | quads | 2015 | EIA, published total | 2 | ok |
| Oil and gas | Crude imports by country add up to the US total | 6259.0 | 6257.0 |  | 2026-04-01 | EIA, published total | 2 | ok |
| Oil and gas | Crude exports by country add up to the US total | 4737.0 | 4735.0 |  | 2026-06-01 | EIA, published total | 2 | ok |
| Oil and gas | LNG exports by country add up to the US total | 17.283 | 17.394 |  | 2026-01-01 | EIA, published total | 2 | ok |
| Oil and gas | Crude output by state adds up to the US total | 13896.0 | 13944.0 | thousand b/d | 2026-07-01 | EIA, published total | 2 | ok |
| Energy | WTI futures curve: nearest contract | 83.98 | 87.59 | $ | 2026-11-20 | EIA spot price | 1 | ok |
| Energy | Brent futures curve: nearest contract | 90.75 | 101.36 | $ | 2026-12-08 | EIA spot price | 1 | ok |
| Energy | Henry Hub gas futures curve: nearest contract | 3.584 | 2.54 | $ | 2026-12-04 | EIA spot price | 1 | ok |
| Global trade | US crude imports | 7066.5216 | 6491.0 | thousand b/d | 2023 | EIA | 1 | ok |
| Global trade | US crude exports | 2984.6719 | 3204.5833 | thousand b/d | 2020 | EIA | 1 | ok |
| Global trade | US crude imports from Canada | 2880.5896 | 3169.0833 | thousand b/d | 2015 | EIA | 1 | ok |
| Global trade | US crude imports from Saudi Arabia | 531.3748 | 455.6667 | thousand b/d | 2022 | EIA | 1 | ok |
| Global trade | US crude imports from Mexico | 855.7022 | 733.25 | thousand b/d | 2023 | EIA | 1 | ok |
| Global trade | US goods exports | 1872.136 | 2063.0 | $bn | 2024 | Census Bureau | 1 | ok |
| Global trade | US goods exports: China | 143.581 | 120.28 | $bn | 2018 | Census Bureau | 1 | ok |
| Global trade | US goods exports: Mexico | 250.496 | 334.49 | $bn | 2024 | Census Bureau | 1 | ok |
| Global trade | US goods exports: Canada | 262.649 | 350.61 | $bn | 2024 | Census Bureau | 1 | ok |
| Global trade | US goods imports | 3170.465 | 3263.9 | $bn | 2024 | Census Bureau | 1 | ok |
| Global trade | US goods imports: China | 533.379 | 504.25 | $bn | 2021 | Census Bureau | 1 | ok |
| Global trade | US goods imports: Mexico | 372.424 | 382.57 | $bn | 2021 | Census Bureau | 1 | ok |
| Global trade | US goods imports: Canada | 286.643 | 299.07 | $bn | 2017 | Census Bureau | 1 | ok |
| Global trade | World goods trade | 22885.0 | 24656.2176 | $bn | 2024 | World Bank, merchandise exports (from the WTO) | 1 | ok |
