# External checks

Run 2026-12-21T21:24+00:00 UTC. 174 numbers compared: 73 with an independent source, 98 with the publisher's own figure, 3 recalculated. 6 outside tolerance, 4 not run.

## Outside tolerance

- **Fiscal: Federal debt, % of GDP**: ours 105.4014, theirs 93.8438 % (2021-01-01; OMB, debt held by the public (FYPUGDA188S); allowed gap 8). market debt against debt held by the public; worst of 5 dates to 2025-01-01
- **Trade: Current account, % of GDP**: ours -3.557, theirs -3.1351 % (2023-10-01; OECD (USAB6BLTT02STSAQ); allowed gap 0.15). worst of 12 dates to 2024-10-01
- **Demographics: Share aged 65 and over**: ours 17.36, theirs 16.4738 % (2021; World Bank (SP.POP.65UP.TO.ZS, from UN estimates); allowed gap 0.8). worst of 8 dates to 2025
- **Demographics: People 65+ per 100 of working age**: ours 26.9, theirs 25.1969 % (2021; World Bank (SP.POP.DPND.OL, from UN estimates); allowed gap 1.2). worst of 8 dates to 2025
- **Banking: Return on assets, history**: ours 0.966, theirs 0.56 % (2020-09-30; Federal bank examiners (FFIEC) via FRED (USROA), to 2020; allowed gap 0.25). FFIEC figures are for the year to date; worst of 20 dates to 2020-09-30
- **Banking: Return on equity, history**: ours 9.448, theirs 5.31 % (2020-09-30; Federal bank examiners (FFIEC) via FRED (USROE), to 2020; allowed gap 2.0). FFIEC figures are for the year to date; worst of 20 dates to 2020-09-30

## Not run

- industry, fred_shares: HTTPError: HTTP Error 400: Bad Request {"error_code":400,"error_message":"Bad Request.  The series does not exist."}
- sector_mix, profits: KeyError: 'ni'
- sector_mix, caps: TimeoutError: The read operation timed out
- markets, caps: SiteSkipped: api.nasdaq.com did not answer earlier in this run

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
| Economy | CPI inflation, % on a year | 4.1666 | 4.1666 | % | 2026-05-01 | FRED's own percent-change calculation (CPIAUCSL) | 2 | ok |
| Economy | Core CPI inflation, % on a year | 2.5658 | 2.5658 | % | 2026-06-01 | FRED's own percent-change calculation (CPILFESL) | 2 | ok |
| Economy | PCE inflation, % on a year | 2.8011 | 2.8011 | % | 2026-02-01 | FRED's own percent-change calculation (PCEPI) | 2 | ok |
| Economy | Core PCE inflation, % on a year | 3.0412 | 3.0412 | % | 2026-06-01 | FRED's own percent-change calculation (PCEPILFE) | 2 | ok |
| Economy | Industrial production growth, % on a year | 0.1311 | 0.1311 | % | 2026-02-01 | FRED's own percent-change calculation (INDPRO) | 2 | ok |
| Economy | Consumer credit growth, % on a year | 2.1815 | 2.1815 | % | 2026-03-01 | FRED's own percent-change calculation (TOTALSL) | 2 | ok |
| Economy | Retail sales growth, % on a year | 5.928 | 5.928 | % | 2026-06-01 | FRED's own percent-change calculation (RSAFS) | 2 | ok |
| Economy | Real consumption growth, % on a year | 2.7823 | 2.7823 | % | 2026-08-01 | FRED's own percent-change calculation (PCEC96) | 2 | ok |
| Economy | Core capital goods orders growth, % on a year | 3.9739 | 3.9739 | % | 2026-01-01 | FRED's own percent-change calculation (NEWORDER) | 2 | ok |
| Economy | Real disposable income growth, % on a year | 0.9608 | 0.9608 | % | 2026-09-01 | FRED's own percent-change calculation (DSPIC96) | 2 | ok |
| Economy | New vehicle prices, % on a year | 0.7362 | 0.7362 | % | 2026-10-01 | FRED's own percent-change calculation (CUSR0000SETA01) | 2 | ok |
| Economy | Used vehicle prices, % on a year | -1.9922 | -1.9922 | % | 2026-05-01 | FRED's own percent-change calculation (CUSR0000SETA02) | 2 | ok |
| Economy | Case-Shiller home prices, % on a year | 1.8965 | 1.8965 | % | 2026-07-01 | FRED's own percent-change calculation (CSUSHPINSA) | 2 | ok |
| Economy | Hourly earnings growth, % on a year | 3.7265 | 3.7265 | % | 2025-12-01 | FRED's own percent-change calculation (CES0500000003) | 2 | ok |
| Economy | M2 growth, % on a year | 4.4165 | 4.4165 | % | 2026-03-01 | FRED's own percent-change calculation (M2SL) | 2 | ok |
| Economy | Productivity growth, % on a year | 2.2655 | 2.2655 | % | 2025-01-01 | FRED's own percent-change calculation (OPHNFB) | 2 | ok |
| Economy | Employment cost index growth, % on a year | 3.3694 | 3.3694 | % | 2025-01-01 | FRED's own percent-change calculation (ECIWAG) | 2 | ok |
| Economy | Unit labour cost growth, % on a year | 2.1597 | 2.1597 | % | 2025-01-01 | FRED's own percent-change calculation (ULCNFB) | 2 | ok |
| Economy | Business investment growth, % on a year | 5.8316 | 5.8316 | % | 2025-04-01 | FRED's own percent-change calculation (PNFIC1) | 2 | ok |
| Economy | Nominal GDP growth, % on a year | 5.4526 | 5.4526 | % | 2025-07-01 | FRED's own percent-change calculation (GDP) | 2 | ok |
| Economy | Real GDP growth on a year, % on a year | 2.1916 | 2.1916 | % | 2026-04-01 | FRED's own percent-change calculation (GDPC1) | 2 | ok |
| Economy | Monthly change in payrolls | -17 | -17.0 | thousand | 2025-12-01 | FRED's own change calculation (PAYEMS) | 2 | ok |
| Economy | Real GDP growth on a year (BEA) | 2.9479 | 2.9 | % | 2024-07-01 | BEA, published growth on a year (A191RO1Q156NBEA) | 2 | ok |
| Economy | CPI inflation against the headline (unadjusted) rate | 4.1666 | 4.2487 | % | 2026-05-01 | BLS public API, unadjusted CPI | 2 | ok |
| Rates | 10-year minus 2-year spread | -0.71 | -0.71 | pts | 2023-09-12 | St. Louis Fed, published spread (T10Y2Y) | 2 | ok |
| Rates | 10-year minus 3-month spread | -1.37 | -1.37 | pts | 2023-08-14 | St. Louis Fed, published spread (T10Y3M) | 2 | ok |
| Rates | 10-year minus 2-year spread, from the Treasury | 0.49 | 0.49 | pts | 2025-05-15 | US Treasury daily par yields | 2 | ok |
| Rates | 10-year minus 3-month spread, from the Treasury | 0.07 | 0.07 | pts | 2025-05-15 | US Treasury daily par yields | 2 | ok |
| Economy | Median Fed funds dot, 2026 | 4.125 | 4.1 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2027 | 4.625 | 4.6 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2028 | 4.125 | 4.1 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, 2029 | 3.625 | 3.6 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Economy | Median Fed funds dot, longer run | 3.4375 | 3.4 | % | 20261209 | Federal Reserve, published median in the projections table | 2 | ok |
| Fiscal | Fiscal-year deficit | 1816.9 | 1832.816 | $bn | 2024 | OMB budget history (FYFSD) | 1 | ok |
| Fiscal | Fiscal-year receipts | 4918 | 4918.7356 | $bn | 2024 | OMB budget history (FYFR) | 1 | ok |
| Fiscal | Fiscal-year outlays | 6734.9 | 6751.5516 | $bn | 2024 | OMB budget history (FYONET) | 1 | ok |
| Fiscal | Deficit over 12 months, % of GDP (at each fiscal year end) | 14.4302 | 14.652 | % | 2020 | OMB / St. Louis Fed (FYFSGDA188S) | 1 | ok |
| Fiscal | Receipts by category add up to the total | 3315.0 | 3314.89 | $bn | 2017 | Treasury Monthly Statement totals | 3 | ok |
| Fiscal | Receipts by category, total against OMB | 3419.96 | 3419.955 | $bn | 2020 | OMB budget history | 1 | ok |
| Fiscal | Outlays by category add up to the total | 3980.7 | 3980.61 | $bn | 2017 | Treasury Monthly Statement totals | 3 | ok |
| Fiscal | Outlays by category, total against OMB | 3980.61 | 3980.6054 | $bn | 2017 | OMB budget history | 1 | ok |
| Fiscal | Total public debt at quarter ends | 37.6376 | 37.6376 | $tn | 2025-09-30 | Treasury Bulletin via FRED (GFDEBTN) | 2 | ok |
| Fiscal | Household debt, % of GDP | 66.5464 | 69.8952 | % | 2025-10-01 | International Monetary Fund (HDTGPDUSQ163N) | 1 | ok |
| Fiscal | Company debt, % of GDP | 46.5685 | 76.1 | % | 2024-10-01 | Bank for International Settlements (QUSNAM770A) | 1 | ok |
| Fiscal | Federal debt, % of GDP | 105.4014 | 93.8438 | % | 2021-01-01 | OMB, debt held by the public (FYPUGDA188S) | 1 | REVIEW |
| Fiscal | Stock market value, % of GDP | 150.5664 | 164.894 | % | 2017 | World Bank, market capitalisation to GDP | 1 | ok |
| Trade | Current account, % of GDP | -3.557 | -3.1351 | % | 2023-10-01 | OECD (USAB6BLTT02STSAQ) | 1 | REVIEW |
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
| States | State tax receipts, ten largest states | 248.19 | 254.8185 | $bn | CA 2021 | Census Annual Survey of State Tax Collections (a separate survey) | 1 | ok |
| Demographics | Population growth | 0.35 | 0.4085 | % | 2020 | World Bank (SP.POP.GROW, from UN estimates) | 1 | ok |
| Demographics | Share aged 65 and over | 17.36 | 16.4738 | % | 2021 | World Bank (SP.POP.65UP.TO.ZS, from UN estimates) | 1 | REVIEW |
| Demographics | Share under 15 | 17.29 | 17.099 | % | 2025 | World Bank (SP.POP.0014.TO.ZS, from UN estimates) | 1 | ok |
| Demographics | Working-age share | 64.5 | 65.3801 | % | 2021 | World Bank (SP.POP.1564.TO.ZS, from UN estimates) | 1 | ok |
| Demographics | People 65+ per 100 of working age | 26.9 | 25.1969 | % | 2021 | World Bank (SP.POP.DPND.OL, from UN estimates) | 1 | REVIEW |
| Demographics | Birth rate per 1,000 | 12.0 | 11.8 | % | 2017 | World Bank (SP.DYN.CBRT.IN, from UN estimates) | 1 | ok |
| Demographics | Population density, people per square mile | 94.5 | 94.5673 |  | 2022 | World Bank (EN.POP.DNST) | 1 | ok |
| Demographics | US population (sum of states) | 342294771.0 | 342909000.0 | people | 2026 | BEA monthly population, July (POPTHM) | 1 | ok |
| Demographics | Births per 1,000 women aged 15 to 44 | 54.1 | 53.9 |  | 2024 | CDC National Vital Statistics, year ending in June | 1 | ok |
| Demographics | State populations, six states | 38904296.0 | 38904296.0 | people | CA 2015 | Census via FRED (separate release) | 2 | ok |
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
| Banking | Net interest margin, history | 3.173 | 3.03 | % | 2016-09-30 | Federal bank examiners (FFIEC) via FRED (USNIM), to 2020 | 1 | ok |
| Banking | Return on assets, history | 0.966 | 0.56 | % | 2020-09-30 | Federal bank examiners (FFIEC) via FRED (USROA), to 2020 | 1 | REVIEW |
| Banking | Return on equity, history | 9.448 | 5.31 | % | 2020-09-30 | Federal bank examiners (FFIEC) via FRED (USROE), to 2020 | 1 | REVIEW |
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
| Household wealth | Net worth against disposable income | 729.4 | 729.4489 | % | 2023-10-01 | St. Louis Fed (HNONWPDPI) | 2 | ok |
| Household wealth | Home mortgage debt against credit reports | 13029.4 | 12612.0 | $bn | 2023-10-01 | New York Fed panel of credit reports | 1 | ok |
| Household wealth | Household debt by type adds up to the total | 18775.7 | 18775.7 | $bn | 2025-10-01 | New York Fed, published total | 2 | ok |
| GDP by industry | Sector shares add up to 100% | 100.2 | 100.0 | % | 1997 | Definition | 3 | ok |
| GDP by industry | Sector contributions add up to real GDP growth | 3.28 | 3.4 | pts | 2023Q1 | BEA, published real GDP growth | 2 | ok |
| GDP by industry | Real GDP growth, quarterly | 3.2 | 3.2 | % | 2021Q3 | BEA national accounts (a separate release) | 2 | ok |
| GDP by industry | Manufacturing, share of GDP | 10.5 | 10.55 | % | 2019 | BEA via FRED (VAPGDPMA) | 2 | ok |
| GDP by industry | Mining, share of GDP | 1.4 | 1.35 | % | 2019 | BEA via FRED (VAPGDPM) | 2 | ok |
| GDP by industry | Construction, share of GDP | 4.4 | 4.35 | % | 2023 | BEA via FRED (VAPGDPC) | 2 | ok |
| GDP by industry | Information, share of GDP | 5.1 | 5.175 | % | 2017 | BEA via FRED (VAPGDPI) | 2 | ok |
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
| Global markets | S&P 500: level at the start of the 3 months change | 7764.5642 | 7764.7 | points | 2026-09-21 | SP500 via FRED (index owner) | 2 | ok |
| Global markets | S&P 500: level at the start of the 6 months change | 7472.4555 | 7472.79 | points | 2026-06-22 | SP500 via FRED (index owner) | 2 | ok |
| Global markets | S&P 500: level at the start of the 12 months change | 6834.5206 | 6834.5 | points | 2025-12-19 | SP500 via FRED (index owner) | 2 | ok |
| Global markets | Nikkei 225: level at the start of the 3 months change | 65020.802 | 65018.95 | points | 2026-09-18 | NIKKEI225 via FRED (index owner) | 2 | ok |
| Global markets | Nikkei 225: level at the start of the 6 months change | 71247.9091 | 71250.06 | points | 2026-06-19 | NIKKEI225 via FRED (index owner) | 2 | ok |
| Global markets | Nikkei 225: level at the start of the 12 months change | 49001.3368 | 49001.5 | points | 2025-12-18 | NIKKEI225 via FRED (index owner) | 2 | ok |
| Global markets | Nasdaq Composite: level at the start of the 3 months change | 27121.9428 | 27122.09 | points | 2026-09-21 | NASDAQCOM via FRED (index owner) | 2 | ok |
| Global markets | Nasdaq Composite: level at the start of the 6 months change | 26165.9659 | 26166.6 | points | 2026-06-22 | NASDAQCOM via FRED (index owner) | 2 | ok |
| Global markets | Nasdaq Composite: level at the start of the 12 months change | 23306.5772 | 23307.62 | points | 2025-12-19 | NASDAQCOM via FRED (index owner) | 2 | ok |
| Global markets | Treasury bills, notes and bonds, all maturities | 29620.9 | 29620.9625 | $bn | 2026-11-30 | Treasury, published total | 2 | ok |
| Global markets | WTI crude: price a year ago | 56.6586 | 56.8 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Global markets | Brent crude: price a year ago | 60.468 | 61.35 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Global markets | Natural gas: price a year ago | 3.9842 | 3.58 | $ | 2025-12-19 | EIA spot price | 1 | ok |
| Energy | Energy production by source adds up to the total | 97.652 | 97.651 | quads | 2019 | EIA, published total | 2 | ok |
| Energy | Energy use by sector adds up to the total | 94.268 | 94.478 | quads | 2015 | EIA, published total | 2 | ok |
| Oil and gas | Crude imports by country add up to the US total | 6259.0 | 6257.0 |  | 2026-04-01 | EIA, published total | 2 | ok |
| Oil and gas | Crude exports by country add up to the US total | 4737.0 | 4735.0 |  | 2026-06-01 | EIA, published total | 2 | ok |
| Oil and gas | LNG exports by country add up to the US total | 17.283 | 17.394 |  | 2026-01-01 | EIA, published total | 2 | ok |
| Oil and gas | WTI: monthly average of daily prices | 60.8945 | 60.89 | $ | 2025-10-01 | EIA, published monthly average (MCOILWTICO) | 2 | ok |
| Oil and gas | Brent: monthly average of daily prices | 62.5443 | 62.54 | $ | 2025-12-01 | EIA, published monthly average (MCOILBRENTEU) | 2 | ok |
| Oil and gas | Henry Hub: monthly average of daily prices | 2.7852 | 2.78 | $ | 2026-08-01 | EIA, published monthly average (MHHNGSP) | 2 | ok |
| Oil and gas | Crude output by state adds up to the US total | 13896.0 | 13944.0 | thousand b/d | 2026-07-01 | EIA, published total | 2 | ok |
| Energy | WTI futures curve: nearest contract | 83.98 | 87.59 | $ | 2026-11-20 | EIA spot price | 1 | ok |
| Energy | Brent futures curve: nearest contract | 90.75 | 101.36 | $ | 2026-12-08 | EIA spot price | 1 | ok |
| Energy | Henry Hub gas futures curve: nearest contract | 3.584 | 2.54 | $ | 2026-12-04 | EIA spot price | 1 | ok |
