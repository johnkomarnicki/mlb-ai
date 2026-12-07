import pandas as pd, numpy as np, os, sys, json
from scipy import stats as st
sys.path.insert(0, os.path.expanduser('~/nbawork'))
STATS = ['points', 'rebounds', 'assists']
PP = dict(MIN_HL=6.0, MIN_K=3.0, RATE_HL=15.0, RATE_K=120.0, PRIOR_W=0.35, OPP_ALPHA=0.5, OPP_K=1500.0,
          PACE_ALPHA=1.0, USAGE_BETA={'points': 0.3, 'rebounds': 0.2, 'assists': 0.3})

def build(pp=PP):
    import backtest as BT
    games = BT.G
    p = pd.read_pickle('players.pkl')
    for c in ['minutes'] + STATS: p[c] = pd.to_numeric(p[c], errors='coerce')
    p = p[(p.did_not_play != True) & (p.minutes.fillna(0) > 0)].copy()
    p = p[p.game_id.isin(games.game_id)].sort_values(['game_date', 'game_id']).reset_index(drop=True)
    key = ['athlete_id', 'season']
    g = p.groupby(key)
    p['gp'] = g.cumcount()
    p['min_ewm'] = g.minutes.transform(lambda s: s.shift(1).ewm(halflife=pp['MIN_HL']).mean())
    last = p.groupby(key).agg(prior_m=('minutes', 'sum'), prior_gp=('minutes', 'size'), **{f'prior_{s}': (s, 'sum') for s in STATS}).reset_index()
    last['season'] += 1
    p = p.merge(last, on=key, how='left')
    for c in ['prior_m', 'prior_gp'] + [f'prior_{s}' for s in STATS]: p[c] = p[c].fillna(0)
    prior_mpg = np.where(p.prior_gp > 0, p.prior_m / p.prior_gp.clip(lower=1), 14.0)
    p['exp_min_raw'] = np.where(p.gp > 0, (p.gp * p.min_ewm.fillna(0) + pp['MIN_K'] * prior_mpg) / (p.gp + pp['MIN_K']), prior_mpg)
    p['team_minutes'] = p.game_id.map(games.set_index('game_id').minutes).fillna(48) * 5
    tot = p.groupby(['game_id', 'team_id']).exp_min_raw.transform('sum')
    p['min_scale'] = p.team_minutes / tot.clip(lower=1)
    p['exp_min'] = p.exp_min_raw * p.min_scale
    g = p.groupby(key)
    lg = {}
    for s in STATS:
        lg[s] = p[s].sum() / p.minutes.sum()
        num = g[s].transform(lambda x: x.shift(1).ewm(halflife=pp['RATE_HL'], adjust=False).mean() if len(x) else x) 
        # minutes-weighted EWMA rate via ratio of EWMAs
        num = g[s].transform(lambda x: x.shift(1).ewm(halflife=pp['RATE_HL']).mean()).fillna(0)
        den = g['minutes'].transform(lambda x: x.shift(1).ewm(halflife=pp['RATE_HL']).mean()).fillna(0)
        eff_n = np.minimum(p.gp, 2.5 * pp['RATE_HL'])          # effective games behind the EWMA
        k = pp['RATE_K']
        p[f'{s}_rate'] = (num * eff_n + pp['PRIOR_W'] * p[f'prior_{s}'] + k * lg[s]) / (den * eff_n + pp['PRIOR_W'] * p.prior_m + k)
    # team context: usual production per game to date, pace to date
    tg = []
    for side, opp in (('h', 'a'), ('a', 'h')):
        d = games[['game_id', 'game_date', 'season', 'poss48']].copy()
        d['team_id'] = games['home' if side == 'h' else 'away']; d['opp_id'] = games['away' if side == 'h' else 'home']
        d['points'] = games['hs' if side == 'h' else 'ascore']; d['rebounds'] = games[f'total_rebounds_{side}']; d['assists'] = games[f'assists_{side}']
        d['opp_points'] = games['hs' if opp == 'h' else 'ascore']; d['opp_rebounds'] = games[f'total_rebounds_{opp}']; d['opp_assists'] = games[f'assists_{opp}']
        d['poss'] = games.poss
        tg.append(d)
    tg = pd.concat(tg).sort_values('game_date').reset_index(drop=True)
    gt = tg.groupby(['team_id', 'season'])
    n_prev = gt.cumcount()
    for s in STATS:
        tg[f'team_{s}_pg'] = (gt[s].cumsum() - tg[s]) / n_prev.replace(0, np.nan)
    tg['team_pace'] = (gt.poss48.cumsum() - tg.poss48) / n_prev.replace(0, np.nan)
    # defense: allowed per possession to date (as the opponent of tg.team_id we need the opp's defense)
    gd = tg.groupby(['team_id', 'season'])
    cp = gd.poss.cumsum() - tg.poss
    for s in STATS:
        l = tg[f'opp_{s}'].sum() / tg.poss.sum()
        tg[f'def_{s}'] = ((gd[f'opp_{s}'].cumsum() - tg[f'opp_{s}']) + pp['OPP_K'] * l) / (cp + pp['OPP_K']) / l
    team = tg[['game_id', 'team_id', 'opp_id', 'team_pace'] + [f'team_{s}_pg' for s in STATS]]
    defense = tg[['game_id', 'team_id'] + [f'def_{s}' for s in STATS]].rename(columns={'team_id': 'opp_id'})
    p = p.merge(team, on=['game_id', 'team_id'], how='left').merge(defense, on=['game_id', 'opp_id'], how='left')
    # missing production: team's usual output minus what tonight's players usually produce (unscaled minutes)
    for s in STATS:
        p[f'_prod_{s}'] = p.exp_min_raw * p[f'{s}_rate']
        played = p.groupby(['game_id', 'team_id'])[f'_prod_{s}'].transform('sum')
        p[f'miss_{s}'] = (1 - played / p[f'team_{s}_pg']).clip(-0.3, 0.6).fillna(0)
    return p

def project(p, team_preds, pp=PP):
    tp = team_preds.set_index('game_id')
    pace = np.where(p.home_away == 'home', p.game_id.map(tp.pposs), p.game_id.map(tp.pposs))
    pace_f = (pace / p.team_pace).fillna(1.0).clip(0.85, 1.15)
    out = {}
    for s in STATS:
        mu = p.exp_min * p[f'{s}_rate'] * pace_f ** pp['PACE_ALPHA'] * p[f'def_{s}'].fillna(1) ** pp['OPP_ALPHA']
        # minutes scaling already hands out some of the missing work; usage bump covers the rest
        mu = mu * (1 + pp['USAGE_BETA'][s] * p[f'miss_{s}'] * (p.exp_min_raw / p.exp_min.clip(lower=1)))
        out[s] = mu
    return out

def baselines(p):
    key = ['athlete_id', 'season']; g = p.groupby(key); b = {}
    for s in STATS:
        b[f'{s}_season'] = g[s].transform(lambda x: x.shift(1).expanding().mean())
        b[f'{s}_l10'] = g[s].transform(lambda x: x.shift(1).rolling(10, min_periods=1).mean())
    return pd.DataFrame(b)
