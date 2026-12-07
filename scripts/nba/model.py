import numpy as np, pandas as pd
P = dict(HCA=3.0, HALF_LIFE=60.0, TEMPO_HALF_LIFE=30.0, PRIOR_W=8.0, PRIOR_REG=0.6, TEMPO_PRIOR_W=6.0, TEMPO_REG=0.7, B2B=2.0, LINEUP_K=0.0, TOTAL_K=1.0)

def rest_days(games):
    """days since each team's previous game (capped at 4), for home and away."""
    rows = pd.concat([games[['game_date','home']].rename(columns={'home':'t'}).assign(side='h', idx=games.index),
                      games[['game_date','away']].rename(columns={'away':'t'}).assign(side='a', idx=games.index)])
    rows = rows.sort_values('game_date')
    rows['prev'] = rows.groupby('t')['game_date'].shift(1)
    rows['rest'] = ((rows.game_date - rows.prev).dt.days).fillna(4).clip(upper=4)
    out = rows.pivot_table(index='idx', columns='side', values='rest')
    return out['h'].reindex(games.index).values, out['a'].reindex(games.index).values

def fit(games, asof, prior, p=P):
    teams = pd.unique(np.concatenate([games.home.values, games.away.values]))
    idx = {t: i for i, t in enumerate(teams)}; n = len(teams)
    age = (asof - games.game_date).dt.days.values.astype(float)
    w = np.power(0.5, age / p['HALF_LIFE']); wt = np.power(0.5, age / p['TEMPO_HALF_LIFE'])
    h = np.where(games.neutral.values, 0.0, 1.0)
    poss = games.poss.values
    eh = 100 * games.hs.values / poss; ea = 100 * games.ascore.values / poss
    # back-to-back: tired team scores less and allows more
    bh = (games.rest_h.values <= 1).astype(float); ba = (games.rest_a.values <= 1).astype(float)
    eh = eh + p['B2B'] / 2 * (bh - ba); ea = ea + p['B2B'] / 2 * (ba - bh)
    if p['LINEUP_K']:
        eh = eh - p['LINEUP_K'] * (games.lu_h.values - games.lu_a.values) / 2
        ea = ea + p['LINEUP_K'] * (games.lu_h.values - games.lu_a.values) / 2
    hi = np.array([idx[t] for t in games.home.values]); ai = np.array([idx[t] for t in games.away.values])
    m = 2 * n + 1; A = np.zeros((m, m)); b = np.zeros(m)
    for io, idd, y in ((hi, ai, eh - h * p['HCA'] / 2), (ai, hi, ea + h * p['HCA'] / 2)):
        cols = [io, n + idd, np.full_like(io, 2 * n)]
        for c1 in cols:
            np.add.at(b, c1, w * y)
            for c2 in cols: np.add.at(A, (c1, c2), w)
    for t, i in idx.items():
        po, pd_, pt = prior.get(t, (0, 0, 0))
        A[i, i] += p['PRIOR_W']; b[i] += p['PRIOR_W'] * po
        A[n + i, n + i] += p['PRIOR_W']; b[n + i] += p['PRIOR_W'] * pd_
    A[2*n, 2*n] += 1e-6; b[2*n] += 1e-6 * 112
    x = np.linalg.solve(A, b)
    At = np.zeros((n + 1, n + 1)); bt = np.zeros(n + 1); cols = [hi, ai, np.full_like(hi, n)]
    for c1 in cols:
        np.add.at(bt, c1, wt * games.poss48.values)
        for c2 in cols: np.add.at(At, (c1, c2), wt)
    for t, i in idx.items():
        At[i, i] += p['TEMPO_PRIOR_W']; bt[i] += p['TEMPO_PRIOR_W'] * prior.get(t, (0, 0, 0))[2]
    At[n, n] += 1e-6; bt[n] += 1e-6 * 100
    xt = np.linalg.solve(At, bt)
    return x[2*n], xt[n], {t: (x[i], x[n+i], xt[i]) for t, i in idx.items()}

def predict(mu, tau, R, home, away, neutral, rest_h, rest_a, lu_h=0.0, lu_a=0.0, p=P):
    oh, dh, th = R.get(home, (0, 0, 0)); oa, da, ta = R.get(away, (0, 0, 0))
    hh = 0 if neutral else 1
    bh = 1.0 if rest_h <= 1 else 0.0; ba = 1.0 if rest_a <= 1 else 0.0
    poss = tau + th + ta
    eh = mu + oh + da + hh * p['HCA'] / 2 - p['B2B'] / 2 * (bh - ba) + p['LINEUP_K'] * (lu_h - lu_a) / 2
    ea = mu + oa + dh - hh * p['HCA'] / 2 - p['B2B'] / 2 * (ba - bh) - p['LINEUP_K'] * (lu_h - lu_a) / 2
    k = p['TOTAL_K']; mid = (eh + ea) / 2; shift = (1 - k) * (mid - mu); eh -= shift; ea -= shift
    return eh * poss / 100, ea * poss / 100, poss

def season_prior(final, p=P):
    if not final: return {}
    O = np.mean([v[0] for v in final.values()]); D = np.mean([v[1] for v in final.values()]); T = np.mean([v[2] for v in final.values()])
    return {t: (p['PRIOR_REG'] * (v[0] - O), p['PRIOR_REG'] * (v[1] - D), p['TEMPO_REG'] * (v[2] - T)) for t, v in final.items()}
