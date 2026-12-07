import pandas as pd, numpy as np, json, os, sys, time
from math import erf, sqrt, log
sys.path.insert(0, os.path.expanduser('~/cbbwork'))
import model as M
G = pd.read_pickle(os.path.expanduser('~/cbbwork/games.pkl')).rename(columns={'as': 'ascore'})

def load_lines():
    L = {}
    for s in ['25', '26', '27']:
        f = os.path.expanduser(f'~/cbb/lines{s}.jsonl')
        if not os.path.exists(f): continue
        for l in open(f):
            r = json.loads(l)
            if r.get('lines'):
                x = r['lines'][0]
                if x.get('spread') is not None:
                    L[int(r['game_id'])] = x
    return L
LINES = load_lines()

def ncdf(z): return 0.5 * (1 + erf(z / sqrt(2)))

def run(seasons, p=M.P, sigma=11.0, verbose=True, step=1):
    out = []
    final = {}; counts = {}
    for s in range(2022, max(seasons) + 1):
        gs = G[G['season'] == s]
        prior = M.season_prior(final, counts, p)
        dates = sorted(gs['game_date'].unique())
        if s in seasons:
            for d in dates[::step]:
                d = pd.Timestamp(d)
                past = gs[gs['game_date'] < d]
                today = gs[(gs['game_date'] >= d) & (gs['game_date'] < d + pd.Timedelta(days=step))]
                if len(past) < 50:
                    mu, tau, R = 104.0, 68.5, {}
                    if len(past): mu, tau, R = M.fit(past, d, prior, p)
                else:
                    mu, tau, R = M.fit(past, d, prior, p)
                for r in today.itertuples():
                    ph, pa, pp = M.predict(mu, tau, R, r.home, r.away, r.neutral, prior, p)
                    out.append((s, r.game_id, d, r.home, r.away, r.neutral, ph, pa, pp, r.hs, r.ascore, r.poss))
        # season-end ratings for next prior
        end = gs['game_date'].max() + pd.Timedelta(days=1)
        _, _, final = M.fit(gs, end, prior, p)
        counts = pd.concat([gs['home'], gs['away']]).value_counts().to_dict()
    df = pd.DataFrame(out, columns=['season','game_id','date','home','away','neutral','ph','pa','pposs','hs','as','poss'])
    return df

def score(df, sigma=11.0, label=''):
    df = df.copy()
    df['pm'] = df['ph'] - df['pa']; df['am'] = df['hs'] - df['as']
    df['pt'] = df['ph'] + df['pa']; df['at'] = df['hs'] + df['as']
    res = {}
    for s, g in df.groupby('season'):
        e = g['am'] - g['pm']
        p = np.clip([ncdf(x / sigma) for x in g['pm']], 1e-4, 1 - 1e-4)
        y = (g['am'] > 0).astype(float).values
        ll = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
        line = g['game_id'].map(lambda i: LINES.get(i, {}).get('spread'))
        tot = g['game_id'].map(lambda i: LINES.get(i, {}).get('overUnder'))
        mk = g[line.notna()]
        r = dict(n=len(g), mae=float(e.abs().mean()), rmse=float(np.sqrt((e ** 2).mean())), ll=float(ll),
                 tot_mae=float((g['at'] - g['pt']).abs().mean()))
        if len(mk):
            ln = -line[line.notna()]  # market home margin
            r['n_mk'] = len(mk)
            r['mae_model_on_mk'] = float((mk['am'] - mk['pm']).abs().mean())
            r['mae_market'] = float((mk['am'] - ln).abs().mean())
            tt = tot[line.notna() & tot.notna()]
            mkt = g.loc[tt.index]
            r['tot_mae_model'] = float((mkt['at'] - mkt['pt']).abs().mean())
            r['tot_mae_market'] = float((mkt['at'] - tt).abs().mean())
            # ATS: model side vs market line (no vig)
            edge = mk['pm'] - ln
            cover = mk['am'] - ln
            pick = np.sign(edge); res_ = np.sign(cover)
            dec = (pick != 0) & (res_ != 0)
            r['ats'] = float((pick[dec] == res_[dec]).mean())
            big = dec & (edge.abs() >= 3)
            r['ats_3pt'] = (float((pick[big] == res_[big]).mean()), int(big.sum()))
        res[s] = r
    return res

if __name__ == '__main__':
    t = time.time()
    seasons = [int(x) for x in sys.argv[1].split(',')] if len(sys.argv) > 1 else [2024, 2025]
    df = run(seasons)
    print(time.time() - t, 's')
    for k, v in score(df).items(): print(k, {a: (round(b, 4) if isinstance(b, float) else b) for a, b in v.items()})
