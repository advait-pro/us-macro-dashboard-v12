"""Does the credit-score mix of new mortgages predict later mortgage delinquency? (Stories > Banking)

x = share of mortgage dollars originated that went to borrowers with a credit score under 620
y = share of mortgage balances newly 90 or more days late (four-quarter sum), LAG quarters later
Both come from the New York Fed's Household Debt and Credit data, already in banking.json. Plain least
squares. LAG is fixed at 16 quarters because the essay is written around it; best_lag reports the lag that
fits best in the latest data, so a shift shows up in the text. All results are calculated by this site.
"""
LAG = 16
MAX_LAG = 24
TRAIN_END = '2009-10-01'   # last quarter used for the out-of-sample test


def solve(a, b):
    n = len(b)
    m = [row[:] + [v] for row, v in zip(a, b)]
    for i in range(n):
        p = max(range(i, n), key=lambda r: abs(m[r][i]))
        m[i], m[p] = m[p], m[i]
        for r in range(n):
            if r != i:
                f = m[r][i] / m[i][i]
                m[r] = [u - f * w for u, w in zip(m[r], m[i])]
    return [m[i][n] / m[i][i] for i in range(n)]


def ols(xs, y):
    """xs: list of rows of regressors. Returns ([intercept, slopes...], R squared)."""
    rows = [[1.0] + list(r) for r in xs]
    k = len(rows[0])
    c = solve([[sum(r[i] * r[j] for r in rows) for j in range(k)] for i in range(k)],
              [sum(r[i] * v for r, v in zip(rows, y)) for i in range(k)])
    mean = sum(y) / len(y)
    sse = sum((v - sum(a * b for a, b in zip(c, r))) ** 2 for r, v in zip(rows, y))
    return c, 1 - sse / sum((v - mean) ** 2 for v in y)


def shift(d, q):
    n = int(d[:4]) * 4 + (int(d[5:7]) - 1) // 3 + q
    return f'{n // 4}-{n % 4 * 3 + 1:02d}-01'


def start(d):
    return shift(d, 0)   # the source dates a quarter by its last month; history.json by its first


def build(banking):
    """Returns ({id: (points, meta)}, stats) or ({}, {}) when the inputs are missing."""
    pages = ((banking or {}).get('hhdc') or {}).get('pages') or {}
    orig, late = pages.get('mtg_orig') or {}, (pages.get('new_dq90') or {}).get('MORTGAGE')
    if not (orig.get('<620') and orig.get('TOTAL') and late):
        return {}, {}
    tot = {start(d): v for d, v in orig['TOTAL']}
    x = {start(d): v / tot[start(d)] * 100 for d, v in orig['<620'] if v is not None and tot.get(start(d))}
    y = {start(d): v for d, v in late if v is not None}
    hp = {start(d): v for d, v in (banking.get('fred') or {}).get('hpi_q') or []}
    hpa = {d: (v / hp[shift(d, -4)] - 1) * 100 for d, v in hp.items() if shift(d, -4) in hp}

    def pairs(lag, keep=lambda made, due: True):
        return [(made, shift(made, lag)) for made in sorted(x) if shift(made, lag) in y and keep(made, shift(made, lag))]

    def fit(ps):
        return ols([[x[a]] for a, _ in ps], [y[b] for _, b in ps])

    by_lag = {lag: fit(pairs(lag))[1] for lag in range(MAX_LAG + 1)}
    main = pairs(LAG)
    (b0, b1), r2 = fit(main)
    (_, s_new), r_new = fit(pairs(LAG, lambda made, due: made >= '2010'))
    train, test = pairs(LAG, lambda m, d: d <= TRAIN_END), pairs(LAG, lambda m, d: d > TRAIN_END)
    (t0, t1), _ = fit(train)
    both = [(a, b) for a, b in main if b in hpa]
    c2, r_both = ols([[x[a], hpa[b]] for a, b in both], [y[b] for _, b in both])
    _, r_hp = ols([[hpa[b]] for _, b in both], [y[b] for _, b in both])
    stats = {
        'SUB_R2': r2 * 100, 'SUB_SLOPE': b1, 'SUB_N': len(main), 'SUB_R2_0': by_lag[0] * 100,
        'SUB_BESTLAG': max(by_lag, key=by_lag.get), 'SUB_R2_NEW': r_new * 100, 'SUB_N_NEW': len(pairs(LAG, lambda m, d: m >= '2010')),
        'SUB_MISS': sum(abs(t0 + t1 * x[a] - y[b]) for a, b in test) / len(test),
        'SUB_MISS_NAIVE': sum(abs(y[a] - y[b]) for a, b in test) / len(test),
        'SUB_R2_HP': r_hp * 100, 'SUB_R2_BOTH': r_both * 100, 'SUB_SLOPE_BOTH': c2[1],
    }
    src = 'New York Fed Household Debt and Credit'
    r = lambda d: [[k, round(v, 4)] for k, v in sorted(d.items())]
    out = {
        'MTG_SUB620': (r(x), {'t': 'New mortgages to borrowers with scores under 620, share of dollars (calculated)', 'u': '%', 's': src}),
        'MTG_NEW90': (r(y), {'t': 'Mortgage balances newly 90+ days late, over four quarters', 'u': '%', 's': src}),
        'MTG_FIT': (r({shift(d, LAG): b0 + b1 * v for d, v in x.items()}), {'t': 'Mortgage balances newly 90+ days late: predicted from the under-620 share four years earlier (calculated)', 'u': '%', 's': src}),
        'MTG_FIT09': (r({shift(d, LAG): t0 + t1 * v for d, v in x.items() if shift(d, LAG) > TRAIN_END}), {'t': 'The same prediction, using only data to the end of 2009 (calculated)', 'u': '%', 's': src}),
    }
    return out, {k: round(v, 4) for k, v in stats.items()}
