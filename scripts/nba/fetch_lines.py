import json, sys, urllib.request, concurrent.futures as cf, pandas as pd, os, time
season = int(sys.argv[1])
d = pd.read_parquet(os.path.expanduser('~/nba/sched_master.parquet'), columns=['game_id','season','status_type_name'])
ids = d[(d.season == season) & (d.status_type_name == 'STATUS_FINAL')]['game_id'].astype(str).tolist()
out = os.path.expanduser(f'~/nba/lines{season}.jsonl')
done = set(json.loads(l)['game_id'] for l in open(out)) if os.path.exists(out) else set()
ids = [i for i in ids if i not in done]
print(season, 'todo', len(ids), flush=True)
def get(gid):
    url = f'https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-raw/main/nba/json/final/{gid}.json'
    err = ''
    for _ in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as r: d = json.load(r)
            keep = []
            for p in d.get('pickcenter') or []:
                h = p.get('homeTeamOdds') or {}; a = p.get('awayTeamOdds') or {}
                keep.append({'provider': (p.get('provider') or {}).get('name'), 'spread': p.get('spread'), 'overUnder': p.get('overUnder'), 'homeML': h.get('moneyLine'), 'awayML': a.get('moneyLine')})
            return {'game_id': gid, 'lines': keep}
        except Exception as e:
            err = str(e); time.sleep(1)
    return {'game_id': gid, 'error': err}
with open(out, 'a') as f, cf.ThreadPoolExecutor(24) as ex:
    for i, r in enumerate(ex.map(get, ids)):
        f.write(json.dumps(r) + '\n')
print(season, 'done', flush=True)
