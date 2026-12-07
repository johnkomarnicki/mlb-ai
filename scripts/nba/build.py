import pandas as pd, numpy as np, os
B = os.path.expanduser('~/nba')
sch = pd.read_parquet(f'{B}/sched_master.parquet', columns=['game_id','season','season_type','neutral_site','status_period','date','status_type_name'])
sch['game_id'] = sch.game_id.astype(int)
sch['neutral'] = sch.neutral_site.astype(str).str.lower() == 'true'
games = []; players = []
for y in [23,24,25,26,27]:
    tb = pd.read_csv(f'{B}/tb{y}.csv', low_memory=False)
    cols = ['game_id','team_id','team_score','field_goals_attempted','offensive_rebounds','total_turnovers','free_throws_attempted','three_point_field_goals_attempted','three_point_field_goals_made','total_rebounds','assists']
    h = tb[tb.team_home_away=='home'][cols+['game_date','season','season_type']]
    a = tb[tb.team_home_away=='away'][cols]
    m = h.merge(a, on='game_id', suffixes=('_h','_a'))
    games.append(m)
    pb = pd.read_csv(f'{B}/pb{y}.csv', low_memory=False, usecols=['game_id','season','season_type','game_date','athlete_id','athlete_display_name','team_id','minutes','points','rebounds','assists','field_goals_attempted','free_throws_attempted','turnovers','three_point_field_goals_made','offensive_rebounds','defensive_rebounds','steals','blocks','fouls','field_goals_made','free_throws_made','starter','did_not_play','athlete_position_abbreviation','home_away','opponent_team_id','plus_minus'])
    players.append(pb)
g = pd.concat(games, ignore_index=True)
g = g[g.season_type.isin([2,3])]  # regular season + playoffs (no preseason / play-in? 5)
for s in ['h','a']:
    g[f'poss_{s}'] = g[f'field_goals_attempted_{s}'] - g[f'offensive_rebounds_{s}'] + g[f'total_turnovers_{s}'] + 0.44*g[f'free_throws_attempted_{s}']
g['poss'] = (g.poss_h + g.poss_a)/2
g = g.merge(sch[['game_id','neutral','status_period']], on='game_id', how='left')
g['periods'] = pd.to_numeric(g.status_period, errors='coerce').fillna(4).clip(lower=4)
g['minutes'] = 48 + 5*(g.periods-4)
g['poss48'] = g.poss*48/g.minutes
g = g.rename(columns={'team_id_h':'home','team_id_a':'away','team_score_h':'hs','team_score_a':'ascore'})
g['neutral'] = g.neutral.fillna(False)
g['game_date'] = pd.to_datetime(g.game_date)
g = g.dropna(subset=['hs','ascore','poss']).sort_values('game_date').reset_index(drop=True)
g.to_pickle('games.pkl')
p = pd.concat(players, ignore_index=True)
p = p[p.season_type.isin([2,3])]
p['game_date'] = pd.to_datetime(p.game_date)
p.to_pickle('players.pkl')
print(g.groupby('season').size(), g.poss48.describe(), len(p))
