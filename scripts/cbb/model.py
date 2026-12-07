import numpy as np, pandas as pd
from math import log, exp, sqrt, erf

P = dict(
    HCA=3.2,          # home edge, points per 100 possessions split across both sides
    HALF_LIFE=60.0,   # recency half-life, days
    PRIOR_W=6.0,      # prior strength, in game-equivalents
    PRIOR_REG=0.70,   # how much of last season's rating carries over
    NEW_O=-7.0, NEW_D=7.0, NEW_T=0.0,  # teams with no prior season (mostly non-D1)
    TEMPO_PRIOR_W=4.0, TEMPO_REG=0.75,
    BLOWOUT=0.0,      # 0 = off; else damp margins beyond this many pts per 100
    LUCK3=1.0,        # share of each game's actual 3P% kept (rest regressed to league)
    NEW_W=3.0,        # prior weight for non-D1 / new teams
    MIN_GAMES_D1=10,  # games last season to count as an established team
)

def fit(games, asof, prior, p=P):
    """games: rows before asof in the season. prior: dict team -> (O,D,T) relative ratings.
    Returns mu, tau, dict team -> (O,D,T)."""
    teams = pd.unique(np.concatenate([games['home'].values, games['away'].values]))
    idx = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    age = (asof - games['game_date']).dt.days.values.astype(float)
    w = np.power(0.5, age / p['HALF_LIFE'])
    h = np.where(games['neutral'].values, 0.0, 1.0)
    poss = games['poss'].values
    hs = games['hs'].values.astype(float); as_ = games['ascore'].values.astype(float)
    if p['LUCK3'] < 1:
        a3h = games['three_point_field_goals_attempted_h'].values; m3h = games['three_point_field_goals_made_h'].values
        a3a = games['three_point_field_goals_attempted_a'].values; m3a = games['three_point_field_goals_made_a'].values
        lg = (m3h.sum() + m3a.sum()) / max(1, (a3h.sum() + a3a.sum()))
        # expected 3P%: the shooting team's own season rate (a skill), shrunk to league
        tm = pd.DataFrame({'t': np.concatenate([games['home'].values, games['away'].values]),
                           'm': np.concatenate([m3h, m3a]), 'a': np.concatenate([a3h, a3a])}).groupby('t').sum()
        k = p.get('SKILL3_PRIOR', 150.0)
        rate = ((tm['m'] + k * lg) / (tm['a'] + k)).to_dict()
        eh3 = np.array([rate[t] for t in games['home'].values]); ea3 = np.array([rate[t] for t in games['away'].values])
        hs = hs - 3 * (1 - p['LUCK3']) * (m3h - a3h * eh3)
        as_ = as_ - 3 * (1 - p['LUCK3']) * (m3a - a3a * ea3)
    eh = 100 * hs / poss
    ea = 100 * as_ / poss
    hi = np.array([idx[t] for t in games['home'].values])
    ai = np.array([idx[t] for t in games['away'].values])
    # efficiency system: x = [O_0..O_n-1, D_0..D_n-1, mu]
    m = 2 * n + 1
    A = np.zeros((m, m)); b = np.zeros(m)
    def add(i_o, i_d, y, ww):
        # y = mu + O[i_o] + D[i_d]
        cols = [i_o, n + i_d, 2 * n]
        for c1 in cols:
            b[c1] += ww * y
            for c2 in cols:
                A[c1, c2] += ww
    if p['BLOWOUT'] > 0:
        # damp runaway margins: beyond BLOWOUT pts/100, count only a third
        diff = eh - ea
        over = np.sign(diff) * np.maximum(np.abs(diff) - p['BLOWOUT'], 0)
        eh = eh - over / 3; ea = ea + over / 3
    yh = eh - h * p['HCA'] / 2
    ya = ea + h * p['HCA'] / 2
    # vectorised accumulation
    for (io, idd, y) in ((hi, ai, yh), (ai, hi, ya)):
        cols = [io, n + idd, np.full_like(io, 2 * n)]
        for c1 in cols:
            np.add.at(b, c1, w * y)
            for c2 in cols:
                np.add.at(A, (c1, c2), w)
    # priors (ridge toward prior values), small ridge on mu-free sum
    for t, i in idx.items():
        po, pd_, pt, pw = prior.get(t, (p['NEW_O'], p['NEW_D'], p['NEW_T'], p['NEW_W']))
        A[i, i] += pw; b[i] += pw * po
        A[n + i, n + i] += pw; b[n + i] += pw * pd_
    A[2 * n, 2 * n] += 1e-6; b[2 * n] += 1e-6 * 100
    x = np.linalg.solve(A, b)
    O = x[:n]; D = x[n:2 * n]; mu = x[2 * n]
    # tempo: poss = tau + T_h + T_a
    At = np.zeros((n + 1, n + 1)); bt = np.zeros(n + 1)
    cols = [hi, ai, np.full_like(hi, n)]
    poss40 = games['poss40'].values if 'poss40' in games else poss
    wt = np.power(0.5, age / p.get('TEMPO_HALF_LIFE', 1e9))
    for c1 in cols:
        np.add.at(bt, c1, wt * poss40)
        for c2 in cols:
            np.add.at(At, (c1, c2), wt)
    for t, i in idx.items():
        pt = prior.get(t, (0, 0, p['NEW_T'], 0))[2]
        At[i, i] += p['TEMPO_PRIOR_W']; bt[i] += p['TEMPO_PRIOR_W'] * pt
    At[n, n] += 1e-6; bt[n] += 1e-6 * 68
    xt = np.linalg.solve(At, bt)
    T = xt[:n]; tau = xt[n]
    return mu, tau, {t: (O[i], D[i], T[i]) for t, i in idx.items()}

def predict(mu, tau, R, home, away, neutral, prior, p=P):
    oh, dh, th = R.get(home, prior.get(home, (p['NEW_O'], p['NEW_D'], p['NEW_T'], 0))[:3])
    oa, da, ta = R.get(away, prior.get(away, (p['NEW_O'], p['NEW_D'], p['NEW_T'], 0))[:3])
    hh = 0 if neutral else 1
    poss = tau + p.get('TEMPO_K', 1.0) * (th + ta)
    eh = mu + oh + da + hh * p['HCA'] / 2
    ea = mu + oa + dh - hh * p['HCA'] / 2
    # totals run hot at the extremes: pull the pair's combined efficiency toward
    # the league mean without touching the margin
    k = p.get('TOTAL_K', 1.0)
    mid = (eh + ea) / 2
    shift = (1 - k) * (mid - mu)
    eh -= shift; ea -= shift
    return eh * poss / 100, ea * poss / 100, poss

def season_prior(final_R, counts=None, p=P):
    """Carry last season's final ratings forward, regressed to the D1 mean.
    Teams with few games last season (non-D1, new) get the NEW prior."""
    if not final_R: return {}
    counts = counts or {}
    est = {t: v for t, v in final_R.items() if counts.get(t, 0) >= p['MIN_GAMES_D1']}
    O = np.array([v[0] for v in est.values()]); D = np.array([v[1] for v in est.values()]); T = np.array([v[2] for v in est.values()])
    mo, md, mt = O.mean(), D.mean(), T.mean()
    out = {}
    for t, v in final_R.items():
        if t in est:
            out[t] = (p['PRIOR_REG'] * (v[0] - mo), p['PRIOR_REG'] * (v[1] - md), p['TEMPO_REG'] * (v[2] - mt), p['PRIOR_W'])
        else:
            out[t] = (p['NEW_O'], p['NEW_D'], p['NEW_T'], p['NEW_W'])
    return out
