import sys, json, numpy as np, pandas as pd
sys.path.insert(0, '.')
import props as PR
X = pd.read_pickle('props_X.pkl'); tp = pd.read_pickle('team_preds.pkl')
B = PR.baselines(X)
def evaluate(pp, seasons, verbose=True):
    mu = PR.project(X, tp, pp)
    mask = X.season.isin(seasons) & (X.gp >= 3) & (X.exp_min >= 15) & X.game_id.isin(tp.game_id)
    res = {}
    for s in PR.STATS:
        y = X.loc[mask, s]
        res[s] = dict(model=round(float((y - mu[s][mask]).abs().mean()), 3),
                      season=round(float((y - B.loc[mask, f'{s}_season']).abs().mean()), 3),
                      l10=round(float((y - B.loc[mask, f'{s}_l10']).abs().mean()), 3),
                      bias=round(float((y - mu[s][mask]).mean()), 3))
    res['n'] = int(mask.sum())
    return res
if __name__ == '__main__':
    print('train 2025', evaluate(PR.PP, [2025]))
    print('test 2026', evaluate(PR.PP, [2026]))
    print('test 2027', evaluate(PR.PP, [2027]))
