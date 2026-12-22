// Covers for every sub-tab outside Banking and Oil and gas (those two write their own, with a line from the data).
// Each names the page, says in one sentence what it offers, and picks an original illustration of that subject.
export const COVERSET = {
  economy: {
    growth: { title: ['How fast the economy ', 'grows'], scene: 'economy', sub: 'Real GDP, investment, productivity and a broad monthly gauge of activity.' },
    labour: { title: ['Who is ', 'working'], scene: 'work', sub: 'Payrolls, unemployment, jobless claims, job openings, quits and wages.' },
    inflation: { title: ['What things ', 'cost'], scene: 'groceries', sub: 'Consumer prices, sticky-price core inflation, and what markets and households expect.' },
    fed: { title: ['Where the Fed ', 'sees things going'], scene: 'fed', sub: 'Every Fed official\'s projections for rates, growth, jobs and inflation, and how past projections turned out.' },
    housing: { title: ['Homes being ', 'built and sold'], scene: 'framing', sub: 'Starts, permits, new and existing home sales, prices and mortgage rates.' },
    autos: { title: ['Cars on ', 'the forecourt'], scene: 'cars', sub: 'Vehicle sales, production, car prices and car-loan rates.' },
    consumer: { title: ['What households ', 'spend'], scene: 'market', sub: 'Spending, income, saving, retail sales, sentiment and consumer credit.' },
    business: { title: ['What firms ', 'make and plan'], scene: 'factory', sub: 'Industrial output, capital goods orders, regional Fed surveys and business investment.' },
  },
  demographics: {
    population: { title: ['How many of us, ', 'and where'], scene: 'crowd', sub: 'Population, growth, density and migration, state by state.' },
    age: { title: ['Births, ages ', 'and lifespans'], scene: 'family', sub: 'Median age, children and over-65s, birth rates and life expectancy.' },
    income: { title: ['What people ', 'earn'], scene: 'commute', sub: 'Median household income, poverty and labour force participation, state by state.' },
    education: { title: ['Schools ', 'and cities'], scene: 'campus', sub: 'High school attainment and how urban each state is.' },
    industries: { title: ['Where the ', 'jobs are'], scene: 'industries', sub: 'Jobs by industry in each state: the largest employer and the most specialised industry.' },
  },
  energy: {
    prices: { title: ['What energy ', 'costs today'], scene: 'pump', sub: 'Crude, gas and gasoline prices through the day, and ten years of spot prices.' },
    curves: { title: ['Where prices ', 'are headed'], scene: 'power', sub: 'The futures curve on any date: what markets pay today for energy delivered later.' },
    flows: { title: ['Where energy ', 'comes from and goes'], scene: 'windsolar', sub: 'US energy from source to use: produced at home or imported, and used in homes, industry, transport and power.' },
  },
  rates: {
    yields: { title: ['The price of ', 'money'], scene: 'curveroad', sub: 'Treasury yields through the day and the shape of the curve, from three months to thirty years.' },
    history: { title: ['Policy, spreads ', 'and credit'], scene: 'lighthouse', sub: 'The policy rate, spreads and credit over time.' },
  },
  markets: {
    equities: { title: ['Who is up, ', 'who is down'], scene: 'tickerboard', sub: 'The largest US companies sized by market value, or the 11 sectors, coloured by how far their shares have moved, with the S&P 500, Nasdaq-100, Nikkei 225 and KOSPI below.' },
    world: { title: ['Around the world ', 'in 30 markets'], scene: 'tickerboard', seed: 41, sub: 'Thirty stock indexes from Tokyo to São Paulo, grouped by region and coloured by how far they have moved in their own currency.' },
    commodities: { title: ['Gold, copper, ', 'oil and wheat'], scene: 'tickerboard', seed: 57, sub: 'Commodity futures, from metals to grains and livestock, coloured by how far their prices have moved, with ten years of prices below.' },
    rates: { title: ['What governments pay, ', 'country by country'], scene: 'bondladder', sub: 'How far 10-year government bond yields have moved around the world, and ten years of central bank policy rates.' },
    forex: { title: ['The dollar against ', 'the world'], scene: 'exchange', sub: 'The dollar index and USD/INR, then major currencies sized by how much they trade against the dollar and coloured by how far they have moved.' },
  },
  liquidity: {
    _: { title: ['How much money ', 'is sloshing around'], scene: 'waterfall', sub: 'The Fed\'s balance sheet, bank reserves, the Treasury\'s cash account and reverse repos, rolled into one net liquidity number.' },
  },
  fiscal: {
    budget: { title: ['What Washington ', 'takes in and spends'], scene: 'capitol', sub: 'Receipts, outlays and the deficit: monthly, over the last 12 months and by fiscal year.' },
    mix: { title: ['Where the money ', 'comes from and goes'], scene: 'ledger', sub: 'Receipts and outlays by category, and how the mix changed.' },
    plan: { title: ['Budgeted ', 'versus actual'], scene: 'blueprint', sub: 'Budget plans against what happened, and the size of the misses.' },
    debt: { title: ['How big ', 'the debt has grown'], scene: 'debttower', sub: 'Federal debt against GDP, debt by sector, and the stock market against GDP.' },
  },
  states: {
    finances: { title: ['How the states ', 'pay their way'], scene: 'statehouses', sub: 'Each state\'s own taxes, federal transfers, budget balance and debt, against the size of its economy.' },
    gdp: { title: ['Fifty economies ', 'in one'], scene: 'patchwork', sub: 'Each state\'s share of US GDP, and how the mix has changed.' },
  },
  external: {
    bop: { title: ['What flows ', 'in and out'], scene: 'globe', sub: 'The current account, the financial and capital accounts, and reserves.' },
    trade: { title: ['Goods ', 'across borders'], scene: 'port', sub: 'Goods trade by partner and by product.' },
  },
  outlook: {
    glance: { title: ['What the banks ', 'see for 2027'], scene: 'telescope', sub: 'The big banks\' year-ahead calls for growth, rates, inflation and stocks, against the Fed and the CBO.' },
    matrix: { title: ['The forecasts, ', 'side by side'], scene: 'banks', sub: 'Every bank\'s numbers in one table, shaded against the median.' },
    houses: { title: ['Bank by ', 'bank'], scene: 'river', seed: 19, sub: 'Each bank\'s headline view, its key numbers and where they came from.' },
    eu: { title: ['Europe ', 'in 2027'], scene: 'banks', seed: 7, sub: 'The euro area\'s growth, inflation, ECB rate, Bund yield, STOXX 600 and euro, bank by bank.' },
    uk: { title: ['The UK ', 'in 2027'], scene: 'lighthouse', seed: 11, sub: 'Growth, inflation, Bank Rate, gilt yields, the FTSE 100 and the pound, bank by bank.' },
    india: { title: ['India ', 'in 2027'], scene: 'river', seed: 23, sub: 'Growth, inflation, the repo rate, the Nifty 50 and the rupee, bank by bank.' },
    china: { title: ['China ', 'in 2027'], scene: 'port', seed: 5, sub: 'Growth, inflation, policy cuts, the CSI 300 and the yuan, bank by bank.' },
    japan: { title: ['Japan ', 'in 2027'], scene: 'tickerboard', seed: 29, sub: 'Growth, inflation, the Bank of Japan, bond yields, the TOPIX and the yen, bank by bank.' },
    brazil: { title: ['Brazil ', 'in 2027'], scene: 'port', seed: 31, sub: 'Growth, inflation, the Selic rate, the Ibovespa and the real, bank by bank.' },
    argentina: { title: ['Argentina ', 'in 2027'], scene: 'exchange', seed: 13, sub: 'Growth, inflation, interest rates and the peso in an election year, bank by bank.' },
    canada: { title: ['Canada ', 'in 2027'], scene: 'telescope', seed: 17, sub: 'Growth, inflation and the Canadian dollar, from UBS and the Bank of Canada.' },
    commodities: { title: ['Oil, metals ', 'and Bitcoin in 2027'], scene: 'tankfarm', seed: 3, sub: 'Brent, WTI, gold, silver, copper and Bitcoin: end-of-year targets and yearly averages, bank by bank.' },
  },
};
export const COVER_KICKER = { economy: 'Economy', demographics: 'Demographics', energy: 'Energy', rates: 'Rates and credit', liquidity: 'Liquidity', markets: 'Global markets', fiscal: 'Federal fiscal and debt', states: 'States', external: 'Balance of payments and trade', outlook: '2027 outlook' };
