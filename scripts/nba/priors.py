import sys, json, numpy as np, pandas as pd
sys.path.insert(0, '.')
import backtest as BT, model as M
p = json.load(open('final_p.json'))
G = BT.G; final = {}
for s in range(2023, 2027):
    gs = G[G.season == s]; prior = M.season_prior(final, p)
    _, _, final = M.fit(gs, gs.game_date.max() + pd.Timedelta(days=1), prior, p)
tp = M.season_prior(final, p)
names = pd.read_csv('/root/nba/tb26.csv', usecols=['team_id','team_display_name']).drop_duplicates('team_id').set_index('team_id').team_display_name.to_dict()
json.dump({'season': 2027, 'teams': {str(int(t)): {'o': round(v[0], 3), 'd': round(v[1], 3), 't': round(v[2], 3), 'name': names.get(t)} for t, v in tp.items()}}, open('team_priors_2027.json', 'w'), separators=(',', ':'))
# player priors: last season totals
pl = pd.read_pickle('players.pkl'); pl = pl[(pl.season == 2026) & (pl.did_not_play != True)].copy()
for c in ['minutes','points','rebounds','assists','field_goals_made','field_goals_attempted','free_throws_attempted','free_throws_made','offensive_rebounds','defensive_rebounds','steals','blocks','fouls','turnovers']:
    pl[c] = pd.to_numeric(pl[c], errors='coerce').fillna(0)
pl = pl[pl.minutes > 0]
pl['gmsc'] = (pl.points + 0.4*pl.field_goals_made - 0.7*pl.field_goals_attempted - 0.4*(pl.free_throws_attempted - pl.free_throws_made) + 0.7*pl.offensive_rebounds + 0.3*pl.defensive_rebounds + pl.steals + 0.7*pl.assists + 0.7*pl.blocks - 0.4*pl.fouls - pl.turnovers)
agg = pl.groupby('athlete_id').agg(m=('minutes','sum'), gp=('minutes','size'), pts=('points','sum'), reb=('rebounds','sum'), ast=('assists','sum'), gmsc=('gmsc','sum'), name=('athlete_display_name','last'))
# props used last season's totals from box-score-filtered games only (as in the backtest)
valid = set(BT.G.game_id)
pf = pl[pl.game_id.isin(valid)]
agf = pf.groupby('athlete_id').agg(pm=('minutes','sum'), pgp=('minutes','size'))
agg = agg.join(agf, how='left').fillna({'pm': 0, 'pgp': 0})
ptot = pf.groupby('athlete_id')[['points','rebounds','assists']].sum()
agg = agg.join(ptot, how='left').fillna(0)
json.dump({'season': 2027, 'players': {str(int(i)): {'m': round(r.m, 1), 'gp': int(r.gp), 'gmsc': round(r.gmsc, 1), 'pm': round(r.pm, 1), 'pgp': int(r.pgp), 'pts': int(r.points), 'reb': int(r.rebounds), 'ast': int(r.assists), 'name': r['name']} for i, r in agg.iterrows()}}, open('player_priors_2027.json', 'w'), separators=(',', ':'))
print(len(tp), len(agg))
# league constants (all seasons in the data, as the backtest used)
allp = pd.read_pickle('props_X.pkl')
print({s: allp[s].sum() / allp.minutes.sum() for s in ['points','rebounds','assists']})
