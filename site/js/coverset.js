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
  },
  energyflows: {
    _: { title: ['Where energy ', 'comes from and goes'], scene: 'windsolar', seed: 38, sub: 'US energy from source to use: produced at home or imported, and used in homes, industry, transport and power.' },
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
    eu: { title: ['Europe ', 'in 2027'], scene: 'banks', seed: 7, sub: 'The euro area\'s growth, inflation, ECB rate, Bund yield, STOXX 600 and euro, house by house.' },
    uk: { title: ['The UK ', 'in 2027'], scene: 'lighthouse', seed: 11, sub: 'Growth, inflation, Bank Rate, gilt yields, the FTSE 100 and the pound, house by house.' },
    india: { title: ['India ', 'in 2027'], scene: 'river', seed: 23, sub: 'Growth, inflation, the repo rate, the Nifty 50 and the rupee, house by house.' },
    china: { title: ['China ', 'in 2027'], scene: 'port', seed: 5, sub: 'Growth, inflation, policy cuts, the CSI 300 and the yuan, house by house.' },
    japan: { title: ['Japan ', 'in 2027'], scene: 'tickerboard', seed: 29, sub: 'Growth, inflation, the Bank of Japan, bond yields, the TOPIX and the yen, house by house.' },
    brazil: { title: ['Brazil ', 'in 2027'], scene: 'port', seed: 31, sub: 'Growth, inflation, the Selic rate, the Ibovespa and the real, house by house.' },
    argentina: { title: ['Argentina ', 'in 2027'], scene: 'exchange', seed: 13, sub: 'Growth, inflation, interest rates and the peso in an election year, house by house.' },
    canada: { title: ['Canada ', 'in 2027'], scene: 'telescope', seed: 17, sub: 'Growth, inflation, interest rates and the Canadian dollar, mostly from Canada\'s own banks.' },
    commodities: { title: ['Oil, metals ', 'and Bitcoin in 2027'], scene: 'tankfarm', seed: 3, sub: 'Brent, WTI, gold, silver, copper and Bitcoin: end-of-year targets and yearly averages, house by house.' },
    scorecard: { title: ['Who got it ', 'right'], scene: 'ledger', sub: 'Ten years of forecasts for growth, inflation, rates, stocks, gold and oil, marked against what happened.' },
  },
  'uk-economy': {
    growth: { title: ['How fast the UK ', 'grows'], scene: 'skyline', seed: 11, sub: 'Real GDP by quarter and by month, and output in services and factories.' },
    industries: { title: ['What the UK ', 'makes and does'], scene: 'industries', seed: 12, sub: 'Every industry\'s share of the economy, how fast it is growing and how the mix has shifted.' },
    services: { title: ['The City and ', 'everything it sells'], scene: 'banks', seed: 13, sub: 'Finance, law, consulting and computing: the UK\'s largest exports.' },
    labour: { title: ['Who is working ', 'in the UK'], scene: 'commute', seed: 14, sub: 'Payrolls, unemployment, vacancies, redundancies, pay and output per hour.' },
    health: { title: ['Too ill ', 'to work'], scene: 'crowd', seed: 15, sub: 'Why millions of people are out of the workforce, and the size of the health service.' },
    inflation: { title: ['What things cost ', 'in Britain'], scene: 'groceries', seed: 16, sub: 'Consumer prices, services, food and energy, and what households, firms and markets expect.' },
    energy: { title: ['The price ', 'of heat and light'], scene: 'power', seed: 17, sub: 'Wholesale gas and electricity, household bills, petrol and the cost of fuel imports.' },
    boe: { title: ['Where the Bank of England ', 'sees things going'], scene: 'lighthouse', seed: 18, sub: 'Its forecasts for inflation, growth and unemployment, and how earlier ones turned out.' },
    housing: { title: ['Homes, prices ', 'and two-year fixes'], scene: 'suburb', seed: 19, sub: 'Building, sales, approvals, house prices, rents and mortgage rates.' },
    autos: { title: ['New cars and ', 'what powers them'], scene: 'cars', seed: 20, sub: 'Registrations by fuel, factory output, prices and loan rates.' },
    consumer: { title: ['How British households ', 'are doing'], scene: 'market', seed: 21, sub: 'Spending, income, saving, confidence and credit.' },
    business: { title: ['What companies ', 'build and plan'], scene: 'factory', seed: 22, sub: 'Investment, output, construction, and what finance chiefs say about prices and pay.' },
  },
  'uk-demographics': {
    population: { title: ['Who lives ', 'where in the UK'], scene: 'crowd', seed: 23, sub: 'Population, growth, density and migration across the 12 nations and regions.' },
    age: { title: ['A country ', 'growing older'], scene: 'family', seed: 24, sub: 'Median age, births, the age mix and life expectancy.' },
    income: { title: ['What people ', 'earn and keep'], scene: 'commute', seed: 25, sub: 'Pay, disposable income, low income and employment.' },
    education: { title: ['Who has ', 'a degree'], scene: 'campus', seed: 26, sub: 'Adults with a degree-level qualification in each nation and region.' },
    industries: { title: ['What people ', 'do for work'], scene: 'industries', seed: 27, sub: 'Jobs by industry in each nation and region, against the UK as a whole.' },
  },
  'uk-regions': {
    finances: { title: ['Who pays in, ', 'who gets more back'], scene: 'terraces', seed: 28, sub: 'Taxes raised and money spent in each nation and region, against the size of its economy.' },
    gdp: { title: ['Twelve economies ', 'in one'], scene: 'patchwork', seed: 29, sub: 'Each nation\'s and region\'s share of UK GDP, and how it has moved.' },
  },
  'uk-fiscal': {
    budget: { title: ['What the government ', 'borrows'], scene: 'profits', seed: 30, sub: 'Receipts, spending, borrowing and debt interest, month by month.' },
    mix: { title: ['Where the money ', 'comes from and goes'], scene: 'ledger', seed: 31, sub: 'Taxes and spending by category over ten years.' },
    plan: { title: ['The plan ', 'and what happened'], scene: 'blueprint', seed: 32, sub: 'Official forecasts for each financial year against the outcome.' },
    debt: { title: ['What the UK ', 'owes'], scene: 'debttower', seed: 33, sub: 'Public debt in pounds and against GDP, household debt and the cost of interest.' },
  },
  'uk-external': {
    bop: { title: ['What flows in and out ', 'of the UK'], scene: 'globe', seed: 34, sub: 'The current account, the financial and capital accounts, and reserves.' },
    trade: { title: ['Goods in, ', 'goods out'], scene: 'port', seed: 35, sub: 'Goods trade by partner and by product.' },
  },
  'uk-rates': {
    yields: { title: ['The gilt curve, ', 'any day since 2016'], scene: 'curveroad', seed: 36, sub: 'What the UK government pays to borrow, from two years to thirty.' },
    history: { title: ['Bank Rate and ', 'what borrowers pay'], scene: 'bondladder', seed: 37, sub: 'Policy and market rates, spreads, real yields, mortgages and business loans.' },
  },
  'uk-liquidity': { _: { title: ['Money at the ', 'Bank of England'], scene: 'reservoir', seed: 38, sub: 'Bank reserves, what creates them, the money supply and sterling.' } },
};
export const COVER_KICKER = { economy: 'Economy', demographics: 'Demographics', energy: 'Energy', energyflows: 'US', rates: 'Rates and credit', liquidity: 'Liquidity', markets: 'Global markets', fiscal: 'Federal fiscal and debt', states: 'States', external: 'Balance of payments and trade', outlook: '2027 outlook',
  'uk-economy': 'UK · Economy', 'uk-demographics': 'UK · Demographics', 'uk-regions': 'UK · Nations and regions', 'uk-fiscal': 'UK · Public finances and debt', 'uk-external': 'UK · Balance of payments and trade', 'uk-rates': 'UK · Rates and credit', 'uk-liquidity': 'UK · Liquidity' };
