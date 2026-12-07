import pandas as pd, numpy as np, csv, os, json
csv.field_size_limit(10**9)
B = os.path.expanduser('~/cbb')
games = []
for y in [22,23,24,25,26,27]:
    tb = pd.read_csv(f'{B}/tb{y}.csv', low_memory=False)
    if y == 27:
        sch = pd.read_csv(f'{B}/sch27.csv', usecols=['game_id','neutral_site','season_type','date','status_type_name','conference_competition','tournament_id','notes_headline','status_period'], engine='python')
    else:
        sch = pd.read_parquet(f'{B}/sch{y}.parquet', columns=['game_id','neutral_site','season_type','date','status_type_name','conference_competition','tournament_id','notes_headline','status_period'])
    sch['game_id'] = sch['game_id'].astype(int)
    sch['neutral'] = sch['neutral_site'].astype(str).str.lower() == 'true'
    sch['conf'] = sch['conference_competition'].astype(str).str.lower() == 'true'
    tb = tb[tb['team_home_away'] == 'home'].copy()
    opp = pd.read_csv(f'{B}/tb{y}.csv', low_memory=False)
    opp = opp[opp['team_home_away'] == 'away']
    cols = ['game_id','team_id','team_score','field_goals_attempted','offensive_rebounds','total_turnovers','free_throws_attempted','three_point_field_goals_attempted','field_goals_made','three_point_field_goals_made','free_throws_made','defensive_rebounds']
    m = tb[cols + ['game_date','season','season_type']].merge(opp[cols], on='game_id', suffixes=('_h','_a'))
    m = m.merge(sch[['game_id','neutral','conf','date','status_period']], on='game_id', how='left')
    games.append(m)
g = pd.concat(games, ignore_index=True)
for s in ['h','a']:
    g[f'poss_{s}'] = g[f'field_goals_attempted_{s}'] - g[f'offensive_rebounds_{s}'] + g[f'total_turnovers_{s}'] + 0.475*g[f'free_throws_attempted_{s}']
g['poss'] = (g['poss_h'] + g['poss_a'])/2
g['periods'] = pd.to_numeric(g['status_period'], errors='coerce').fillna(2).clip(lower=2)
g['minutes'] = 40 + 5 * (g['periods'] - 2)
g['poss40'] = g['poss'] * 40 / g['minutes']
g = g.rename(columns={'team_id_h':'home','team_id_a':'away','team_score_h':'hs','team_score_a':'as'})
g['neutral'] = g['neutral'].fillna(False)
g = g[(g['season_type'] != 1)]  # drop preseason/exhibition if any
g = g.dropna(subset=['hs','as','poss'])
g = g[g['poss'] > 40]
g['game_date'] = pd.to_datetime(g['game_date'])
g = g.sort_values('game_date').reset_index(drop=True)
g.to_pickle(os.path.expanduser('~/cbbwork/games.pkl'))
print(g.groupby('season').size(), g['neutral'].mean(), g['poss'].describe())
