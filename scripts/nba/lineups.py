import pandas as pd, numpy as np
p = pd.read_pickle('players.pkl')
p = p[(p.did_not_play != True) & (p.minutes.fillna(0) > 0)].copy()
for c in ['plus_minus','points','field_goals_made','field_goals_attempted','free_throws_attempted','free_throws_made','offensive_rebounds','defensive_rebounds','steals','assists','blocks','fouls','turnovers','minutes']:
    p[c] = pd.to_numeric(p[c], errors='coerce').fillna(0)
p['gmsc'] = (p.points + 0.4*p.field_goals_made - 0.7*p.field_goals_attempted - 0.4*(p.free_throws_attempted - p.free_throws_made)
             + 0.7*p.offensive_rebounds + 0.3*p.defensive_rebounds + p.steals + 0.7*p.assists + 0.7*p.blocks - 0.4*p.fouls - p.turnovers)
p = p.sort_values(['game_date','game_id'])
# per-player prior from last season (per-minute GmSc), to-date in season (excluding the current game)
season_tot = p.groupby(['athlete_id','season'])[['gmsc','minutes']].sum().reset_index()
season_tot['season'] += 1  # becomes the prior for next season
p = p.merge(season_tot.rename(columns={'gmsc':'prior_g','minutes':'prior_m'}), on=['athlete_id','season'], how='left').fillna({'prior_g':0,'prior_m':0})
p['cum_g'] = p.groupby(['athlete_id','season']).gmsc.cumsum() - p.gmsc
p['cum_m'] = p.groupby(['athlete_id','season']).minutes.cumsum() - p.minutes
LG = (p.gmsc.sum() / p.minutes.sum())          # league GmSc per minute
REPL = LG * 0.55                                # unknown players: well below average
K_PRIOR, K_SHRINK = 0.5, 250.0
num = p.cum_g + K_PRIOR * p.prior_g + K_SHRINK * REPL
den = p.cum_m + K_PRIOR * p.prior_m + K_SHRINK
p['rate'] = num / den
# expected minutes: season-to-date minutes per game played, blended with last season's
pg = p.groupby(['athlete_id','season'])
p['cum_gp'] = pg.cumcount()
prior_gp = p.groupby(['athlete_id','season']).size().rename('gp').reset_index(); prior_gp['season'] += 1
p = p.merge(prior_gp.rename(columns={'gp':'prior_gp'}), on=['athlete_id','season'], how='left').fillna({'prior_gp':0})
prior_mpg = np.where(p.prior_gp > 0, p.prior_m / p.prior_gp.clip(lower=1), 12.0)
K_MIN = 4.0
p['exp_min'] = (p.cum_m + K_MIN * prior_mpg) / (p.cum_gp + K_MIN)
# scale each team's expected minutes to 240
tot = p.groupby(['game_id','team_id']).exp_min.transform('sum')
p['exp_min'] = p.exp_min * 240 / tot.clip(lower=1)
# on-court plus-minus per minute, to date + last season, heavily shrunk to 0
pm_prior = p.groupby(['athlete_id','season']).plus_minus.sum().rename('prior_pm').reset_index(); pm_prior['season'] += 1
p = p.merge(pm_prior, on=['athlete_id','season'], how='left').fillna({'prior_pm':0})
p['cum_pm'] = p.groupby(['athlete_id','season']).plus_minus.cumsum() - p.plus_minus
import os
K_PM = float(os.environ.get('K_PM', 1500)); W_PM = float(os.environ.get('W_PM', 0.0))
p['pm_rate'] = (p.cum_pm + K_PRIOR * p.prior_pm) / (p.cum_m + K_PRIOR * p.prior_m + K_PM)
p['val'] = ((p.rate - LG) + W_PM * p.pm_rate) * p.exp_min
L = p.groupby(['game_id','team_id']).val.sum().rename('L').reset_index()
g = pd.read_pickle('games.pkl')[['game_id','home','away','game_date','season']]
g = g.merge(L.rename(columns={'team_id':'home','L':'L_h'}), on=['game_id','home'], how='left').merge(L.rename(columns={'team_id':'away','L':'L_a'}), on=['game_id','away'], how='left')
# relative to the team's average lineup so far this season (expanding mean, excluding current game)
rows = pd.concat([g[['game_id','game_date','season','home','L_h']].rename(columns={'home':'t','L_h':'L'}).assign(side='h'),
                  g[['game_id','game_date','season','away','L_a']].rename(columns={'away':'t','L_a':'L'}).assign(side='a')]).sort_values('game_date')
rows['avg'] = rows.groupby(['t','season']).L.transform(lambda s: s.shift(1).expanding().mean())
rows['rel'] = (rows.L - rows.avg).fillna(0)
lu = rows.pivot_table(index='game_id', columns='side', values='rel').rename(columns={'h':'lu_h','a':'lu_a'}).reset_index()
lu.to_pickle('lineups.pkl')
print(LG, lu.describe())
