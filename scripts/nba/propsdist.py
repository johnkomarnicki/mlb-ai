import sys, json, numpy as np, pandas as pd
from scipy import stats as st, optimize as opt
sys.path.insert(0, '.')
import props as PR
pp = json.load(open('props_p.json'))
tp = pd.read_pickle('team_preds.pkl')
X = PR.build(pp); mu = PR.project(X, tp, pp); B = PR.baselines(X)
base = (X.gp >= 3) & (X.exp_min >= 15) & X.game_id.isin(tp.game_id)
R = {}
for s in PR.STATS:
    m = base & (X.season == 2025)
    y = X.loc[m, s].round().astype(int).values; u = np.clip(mu[s][m].values, 0.3, None)
    def nll(logr):
        r = np.exp(logr); pr = r / (r + u)
        return -st.nbinom.logpmf(y, r, pr).sum()
    res = opt.minimize_scalar(nll, bounds=(-2, 6), method='bounded'); R[s] = float(np.exp(res.x))
print('dispersion r', R)
json.dump(R, open('props_disp.json', 'w'))
for season in [2026, 2027]:
    m = base & (X.season == season)
    for s in PR.STATS:
        u = np.clip(mu[s][m].values, 0.3, None); r = R[s]; pr = r / (r + u)
        line = np.floor(B.loc[m, f'{s}_season'].values) + 0.5          # a book-like line near his average
        p_over = 1 - st.nbinom.cdf(np.floor(line), r, pr)
        y = X.loc[m, s].values
        df = pd.DataFrame({'p': p_over, 'o': (y > line).astype(float)}).dropna()
        df['b'] = pd.cut(df.p, [0, .3, .4, .45, .5, .55, .6, .7, 1])
        cal = df.groupby('b', observed=True).agg(n=('o', 'size'), pred=('p', 'mean'), act=('o', 'mean')).round(3)
        ll = -np.mean(df.o * np.log(df.p.clip(1e-4, 1 - 1e-4)) + (1 - df.o) * np.log((1 - df.p).clip(1e-4, 1 - 1e-4)))
        print(season, s, 'logloss', round(ll, 4), 'base', round(-np.mean(df.o*np.log(df.o.mean())+(1-df.o)*np.log(1-df.o.mean())), 4))
        print(cal.T.to_string())
