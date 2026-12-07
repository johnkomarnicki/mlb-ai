import sys, json, numpy as np, pandas as pd
sys.path.insert(0, '.')
import backtest as BT, sim as S, diag as D
df = pd.read_pickle('test_preds.pkl')
rng = np.random.default_rng(1)
pw = []; et = []; em = []; pcov = []; pov = []
for r in df.itertuples():
    est = ((r.season, r.home) in D.d1) and ((r.season, r.away) in D.d1)
    early = pd.Timestamp(r.date).month == 11
    H, A, ot = S.simulate(r.ph, r.pa, r.pposs, est, early, n=4000, rng=rng)
    pw.append((H > A).mean()); et.append((H + A).mean()); em.append((H - A).mean())
    L = BT.LINES.get(r.game_id, {})
    sp = L.get('spread'); ou = L.get('overUnder')
    pcov.append(((H - A + sp) > 0).mean() / max(1e-9, ((H - A + sp) != 0).mean()) if sp is not None else np.nan)
    pov.append(((H + A) > ou).mean() / max(1e-9, ((H + A) != ou).mean()) if ou is not None else np.nan)
df['pw'] = pw; df['et'] = et; df['em'] = em; df['pcov'] = pcov; df['pov'] = pov
df.to_pickle('test_sim.pkl')
y = (df.hs > df['as']).astype(float)
def ll(p, y): p = np.clip(p, 1e-4, 1 - 1e-4); return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
def mlp(L):
    h, a = L.get('homeML'), L.get('awayML')
    if h is None or a is None: return np.nan
    f = lambda o: 100 / (o + 100) if o > 0 else -o / (-o + 100)
    ph, pa = f(h), f(a); return ph / (ph + pa)
df['mkp'] = df.game_id.map(lambda i: mlp(BT.LINES.get(i, {})))
for s, g in df.groupby('season'):
    yy = (g.hs > g['as']).astype(float)
    out = {'n': len(g), 'll_sim': round(ll(g.pw, yy), 4), 'brier': round(float(((g.pw - yy) ** 2).mean()), 4), 'tot_mae_sim': round(float(((g.hs + g['as']) - g.et).abs().mean()), 3), 'mar_mae_sim': round(float(((g.hs - g['as']) - g.em).abs().mean()), 3)}
    m = g[g.mkp.notna()]
    if len(m):
        ym = (m.hs > m['as']).astype(float)
        out.update(n_ml=len(m), ll_model=round(ll(m.pw, ym), 4), ll_market=round(ll(m.mkp, ym), 4), ll_blend=round(ll(0.5 * m.pw + 0.5 * m.mkp, ym), 4))
        c = g[g.pcov.notna()]
        sp = c.game_id.map(lambda i: BT.LINES[i]['spread'])
        cov = (c.hs - c['as'] + sp); dec = cov != 0
        out['cover_ll'] = round(ll(c.pcov[dec], (cov[dec] > 0).astype(float)), 4)
        ou = g[g.pov.notna()]; line = ou.game_id.map(lambda i: BT.LINES[i]['overUnder'])
        over = (ou.hs + ou['as'] - line); dd = over != 0
        out['over_ll'] = round(ll(ou.pov[dd], (over[dd] > 0).astype(float)), 4)
    print(s, out)
# calibration
df['b'] = pd.cut(df.pw, [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1])
print(df.groupby('b', observed=True).apply(lambda x: pd.Series({'n': len(x), 'pred': x.pw.mean(), 'act': (x.hs > x['as']).mean()})).round(3))
