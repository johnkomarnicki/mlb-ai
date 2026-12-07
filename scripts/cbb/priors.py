import sys, json, pandas as pd, numpy as np
sys.path.insert(0, '.')
import backtest as BT, model as M
p = json.load(open('final_p.json'))
G = BT.G
final = {}; counts = {}
for s in range(2022, 2027):
    gs = G[G.season == s]
    prior = M.season_prior(final, counts, p)
    end = gs.game_date.max() + pd.Timedelta(days=1)
    mu, tau, final = M.fit(gs, end, prior, p)
    counts = pd.concat([gs.home, gs.away]).value_counts().to_dict()
    print(s, 'mu', round(mu, 2), 'tau', round(tau, 2), len(final))
pri = M.season_prior(final, counts, p)
tb = pd.read_csv('/root/cbb/tb26.csv', usecols=['team_id', 'team_display_name'], low_memory=False).drop_duplicates('team_id').set_index('team_id')['team_display_name'].to_dict()
out = {'season': 2027, 'fromSeason': 2026, 'params': p, 'teams': {str(int(t)): {'o': round(v[0], 3), 'd': round(v[1], 3), 't': round(v[2], 3), 'w': v[3], 'games': int(counts.get(t, 0)), 'name': tb.get(t)} for t, v in pri.items()}}
json.dump(out, open('priors_2027.json', 'w'), separators=(',', ':'))
print(len(out['teams']), sum(1 for v in out['teams'].values() if v['w'] == p['PRIOR_W']))
best = sorted(((v[0] - v[1], tb.get(t)) for t, v in final.items() if counts.get(t, 0) >= 10), reverse=True)[:8]
print([ (round(a, 1), b) for a, b in best])
