import sys, json, numpy as np, pandas as pd
sys.path.insert(0, '.')
import backtest as BT, model as M, props as PR
p = json.load(open('final_p.json')); pp = json.load(open('props_p.json'))
G = BT.G
# constants
tg_l = {}
for s, col_h, col_a in [('points','hs','ascore'), ('rebounds','total_rebounds_h','total_rebounds_a'), ('assists','assists_h','assists_a')]:
    tg_l[s] = float((G[col_h].sum() + G[col_a].sum()) / (2 * G.poss.sum()))
print('def league per poss', tg_l)
D = pd.Timestamp('2026-12-07')
pri = json.load(open('team_priors_2027.json'))['teams']
prior = {int(k): (v['o'], v['d'], v['t']) for k, v in pri.items()}
gs = G[(G.season == 2027) & (G.game_date < D)]
mu, tau, R = M.fit(gs, D, prior, p)
print('mu', mu, 'tau', tau, 'games', len(gs))
# a few team-level checks + lu of the last game for a couple of teams
ref = {'mu': mu, 'tau': tau, 'ratings': {str(int(t)): [round(v[0], 4), round(v[1], 4), round(v[2], 4)] for t, v in R.items()},
       'lu': {str(int(r.game_id)): [round(r.lu_h, 4), round(r.lu_a, 4)] for r in gs.tail(20).itertuples()},
       'rest': {str(int(r.game_id)): [r.rest_h, r.rest_a] for r in gs.tail(20).itertuples()}}
# player state as of D: rows of X for 2027 give the state *before* each game; take the next-game state by appending
X = PR.build(pp)
x27 = X[X.season == 2027]
last = x27.sort_values('game_date').groupby('athlete_id').tail(1)
ref['players_lastgame'] = {str(int(r.athlete_id)): {'game_id': int(r.game_id), 'exp_min_raw': round(r.exp_min_raw, 4), 'points_rate': round(r.points_rate, 5), 'rebounds_rate': round(r.rebounds_rate, 5), 'assists_rate': round(r.assists_rate, 5), 'gp': int(r.gp)} for r in last.head(40).itertuples()}
json.dump(ref, open('ref_20261207.json', 'w'), indent=0)
