# College basketball model (men's D1)

Simulated scores and winners for every men's Division I game. No player
props and no bet picks: the simulation's score, winner, spread and total, with
the market's lines alongside for comparison.

## Data

- **Box scores and schedule:** ESPN via sportsdataverse (hoopR), republished
  daily (~7 AM ET) as GitHub release files:
  `espn_mens_college_basketball_team_boxscores/team_box_<season>.csv` and
  `espn_mens_college_basketball_schedules/mbb_schedule_<season>.csv`.
  Seasons are named by the year they end (2027 = 2026-27). The schedule gives
  the slate, tip times, neutral sites, overtime counts, AP ranks and finals.
- **Market lines:** The Odds API (`basketball_ncaab`, h2h/spreads/totals,
  ~3 credits per run). Matched to ESPN games by tip time (±3h) and team names.
- **Backtest lines:** DraftKings lines from ESPN's game files
  (`hoopR-mbb-raw/mbb/json/final/<id>.json`, `pickcenter`). Available for the
  2025-26 season and 2026-27 so far (not 2024-25).

## Model

1. **Possessions:** FGA − ORB + TO + 0.475·FTA, averaged across both teams.
   Pace uses possessions per 40 minutes (overtime removed).
2. **Ratings (tempo-free, KenPom/Torvik family):** every game gives two
   efficiency observations, points per 100 possessions =
   μ + O(offense) + D(defense) ± home edge, and one pace observation,
   possessions = τ + T(home) + T(away). Solved as a weighted ridge regression
   (Cholesky, ~0.3s for ~650 teams) toward a preseason prior.
3. **Preseason prior:** last season's final ratings, 90% carried over, worth
   4 games of evidence. Teams with < 10 games last season (non-D1 opponents,
   new programs) start at −26/+26 per 100 with a light prior.
4. **Three-point luck:** 30% of each game's 3P makes are replaced by the
   league rate (opponent 3P% is mostly noise).
5. **Totals:** combined efficiency is pulled 30% toward the league mean
   (projected totals ran too wide at the extremes); the margin is untouched.
   Pace fades with an 80-day half-life (early-season games run faster).
6. **Simulation (10,000 runs):** draws possessions and each team's efficiency
   around the projection with the scatter measured from real results (13.3
   pts/100, correlation 0.18, ±4.1 possessions; wider for non-D1 teams and in
   the first 8 games), scores each run, and plays 5-minute overtimes on ties.
7. **Against the line:** the spread and total are efficient, so cover/over
   chances shrink the model's disagreement with the line to 15% of its size.

Parameters live in `server/utils/cbb/params.ts`.

## Backtest (walk-forward: refit every day, predict that day's games)

Tuned on 2023 and 2024; everything below is out of sample.

| Season | Games | Model spread miss (avg) | DraftKings miss | Model total miss | DraftKings total miss |
|---|---|---|---|---|---|
| 2025-26 (full) | 4,766 with lines | 8.96 | 8.86 | 13.77 | 13.32 |
| 2026-27 Nov | 1,301 | 10.17 | 9.46 | | |
| 2026-27 Dec 1-6 | 304 | 9.04 | 8.93 | | |

- Win probability (2025-26, games with moneylines): log loss 0.556 vs
  0.549 for the no-vig market. Calibration on 14,577 test games: predicted
  45-55% → 46-56% actual, 65-75% → 67-76%, 85-95% → 89%+.
- Against the spread the model is ~51% (no edge), and 54% on 650 games where
  it disagreed by 3+ points in 2025-26 but 49% in 2026-27: noise, which is why
  the app shows no bet picks and pulls cover chances toward 50%.
- November is the weak spot: the model knows nothing about transfers and
  roster turnover, which the market prices in. By December it is close to the
  market. A returning-minutes / transfer prior is the obvious next upgrade.

## Running it

- `GET /api/cbb/runModel` (admin or `?key=NFL_CRON_SECRET`; `date=YYYY-MM-DD`,
  `wait=1`, `includeStarted=1`). Background job, logged to `cbbModelRuns`.
  Suggested schedule: ~10:30 AM ET daily, again ~5 PM ET for evening lines.
- `GET /api/cbb/evaluate` grades finished games (winner, margin and total
  miss, and the market's margin miss for comparison).
- Tables: `cbbSimGames`, `cbbTeamRatings`, `cbbModelRuns`
  (`supabase/migrations/20261208000000_create_cbb_sim_tables.sql`). The older
  `cbbGamePredictions` table (screenshot uploads) is unrelated.

## New season

The preseason prior is a fixed file per season
(`server/utils/cbb/priors-<season>.json`), built offline by the Python
research scripts in `scripts/cbb/` (`build.py` → `priors.py`), which chain
ratings from 2022 on. Before the 2027-28 season: download the new team box /
schedule files, extend the season lists, run `priors.py` for 2028, and add the
file to `PRIOR_FILES` in `server/utils/cbb/model.ts`. Without a prior file,
every team starts at average with a light prior (the run summary shows
`priorFile: false`), which makes early-season numbers much worse.
`scripts/cbb/parity.ts` checks the TypeScript model against the Python one.

## ATS and over/under records (Dec 8, 2026)

- `cbbGameLines` stores one line per finished game: ESPN's DraftKings line
  (from the archived game files, the same source as the backtest), or the Odds
  API consensus we priced the game against when ESPN has none.
- `/api/cbb/backfillLines?limit=700` pulls ESPN lines for finished games that
  aren't stored yet (newest first) and refreshes every team's record. Run it
  until `remaining` is 0 the first time (admin panel → Backfill lines).
- After that, each model run and each grading run picks up the last 4 days'
  lines and refreshes the records, written onto `cbbTeamRatings`
  (`atsWins/Losses/Pushes`, as favorite / underdog, home / away, last 10,
  average margin vs the line, overs/unders).
- Migration: `20261210000000_cbb_lines_and_ats.sql`.
