import json, sys, csv, urllib.request, concurrent.futures as cf, pandas as pd, os, time
csv.field_size_limit(10**9)
season = sys.argv[1]
base = os.path.expanduser('~/cbb')
if season == '27':
    rows = [r for r in csv.DictReader(open(f'{base}/sch27.csv')) if r['status_type_name'] == 'STATUS_FINAL']
    ids = [r['game_id'] for r in rows]
else:
    d = pd.read_parquet(f'{base}/sch{season}.parquet')
    ids = d[d['status_type_completed'].astype(str) == 'True']['game_id'].astype(str).tolist()
out = f'{base}/lines{season}.jsonl'
done = set()
if os.path.exists(out):
    for l in open(out):
        done.add(json.loads(l)['game_id'])
ids = [i for i in ids if i not in done]
print(season, 'todo', len(ids), flush=True)
def get(gid):
    url = f'https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-raw/main/mbb/json/final/{gid}.json'
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                d = json.load(r)
            pc = d.get('pickcenter') or []
            keep = []
            for p in pc:
                keep.append({
                    'provider': (p.get('provider') or {}).get('name'),
                    'spread': p.get('spread'), 'overUnder': p.get('overUnder'),
                    'homeML': (p.get('homeTeamOdds') or {}).get('moneyLine'),
                    'awayML': (p.get('awayTeamOdds') or {}).get('moneyLine'),
                    'homeSpreadOdds': (p.get('homeTeamOdds') or {}).get('spreadOdds'),
                    'awaySpreadOdds': (p.get('awayTeamOdds') or {}).get('spreadOdds'),
                    'overOdds': p.get('overOdds'), 'underOdds': p.get('underOdds'),
                    'homeFavAtOpen': (p.get('homeTeamOdds') or {}).get('favoriteAtOpen'),
                })
            return {'game_id': gid, 'lines': keep}
        except Exception as e:
            err = str(e)
            time.sleep(1)
    return {'game_id': gid, 'error': err}
with open(out, 'a') as f, cf.ThreadPoolExecutor(32) as ex:
    for i, res in enumerate(ex.map(get, ids)):
        f.write(json.dumps(res) + '\n')
        if i % 500 == 0: print(season, i, flush=True)
print(season, 'done', flush=True)
