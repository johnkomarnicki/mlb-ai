import pandas as pd, numpy as np, json, os, sys
from math import erf, sqrt
sys.path.insert(0, os.path.expanduser('~/nbawork'))
import model as M
G = pd.read_pickle(os.path.expanduser('~/nbawork/games.pkl'))
G = G[(G.poss48 > 80) & (G.poss48 < 125)].reset_index(drop=True)
G['rest_h'], G['rest_a'] = M.rest_days(G)
if os.path.exists(os.path.expanduser('~/nbawork/lineups.pkl')):
    lu = pd.read_pickle(os.path.expanduser('~/nbawork/lineups.pkl'))
    G = G.merge(lu, on='game_id', how='left')
for c in ['lu_h','lu_a']:
    if c not in G: G[c] = 0.0
    G[c] = G[c].fillna(0.0)
LINES = {}
for s in [2025, 2026, 2027]:
    f = os.path.expanduser(f'~/nba/lines{s}.jsonl')
    if os.path.exists(f):
        for l in open(f):
            r = json.loads(l)
            if r.get('lines') and r['lines'][0].get('spread') is not None: LINES[int(r['game_id'])] = r['lines'][0]

def run(seasons, p=M.P, step=1):
    out = []; final = {}
    for s in range(2023, max(seasons) + 1):
        gs = G[G.season == s]
        prior = M.season_prior(final, p)
        if s in seasons:
            dates = sorted(gs.game_date.unique())
            for d in dates[::step]:
                d = pd.Timestamp(d)
                past = gs[gs.game_date < d]
                today = gs[(gs.game_date >= d) & (gs.game_date < d + pd.Timedelta(days=step))]
                if len(past) >= 15: mu, tau, R = M.fit(past, d, prior, p)
                else: mu, tau, R = 114.0, 100.0, {t: v for t, v in prior.items()}
                for r in today.itertuples():
                    ph, pa, pp = M.predict(mu, tau, R, r.home, r.away, r.neutral, r.rest_h, r.rest_a, r.lu_h, r.lu_a, p)
                    out.append((s, r.game_id, d, r.home, r.away, ph, pa, pp, r.hs, r.ascore, r.poss))
        _, _, final = M.fit(gs, gs.game_date.max() + pd.Timedelta(days=1), prior, p)
    return pd.DataFrame(out, columns=['season','game_id','date','home','away','ph','pa','pposs','hs','as','poss'])

def score(df):
    res = {}
    for s, g in df.groupby('season'):
        pm = g.ph - g.pa; am = g.hs - g['as']; pt = g.ph + g.pa; at = g.hs + g['as']
        r = dict(n=len(g), mae=round((am - pm).abs().mean(), 3), bias=round((am - pm).mean(), 2), tot_mae=round((at - pt).abs().mean(), 3), tot_bias=round((at - pt).mean(), 2))
        line = g.game_id.map(lambda i: LINES.get(i, {}).get('spread')); ou = g.game_id.map(lambda i: LINES.get(i, {}).get('overUnder'))
        mk = line.notna()
        if mk.any():
            r['n_mk'] = int(mk.sum()); r['mae_model'] = round((am[mk] - pm[mk]).abs().mean(), 3); r['mae_market'] = round((am[mk] + line[mk]).abs().mean(), 3)
            mo = ou.notna(); r['tot_model'] = round((at[mo] - pt[mo]).abs().mean(), 3); r['tot_market'] = round((at[mo] - ou[mo]).abs().mean(), 3)
            edge = pm[mk] + line[mk]; cov = am[mk] + line[mk]; dec = (np.sign(edge) != 0) & (np.sign(cov) != 0)
            r['ats'] = round(float((np.sign(edge[dec]) == np.sign(cov[dec])).mean()), 3)
        res[s] = r
    return res

if __name__ == '__main__':
    seasons = [int(x) for x in sys.argv[1].split(',')]
    for k, v in score(run(seasons)).items(): print(k, v)
