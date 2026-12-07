# NBA model (games + player props)

Two parts: a team model that simulates every game (winner, score, spread,
total), and a player model that projects points, rebounds and assists for
every rotation player and prices them against sportsbook props.

## Data

- **ESPN box scores and schedule** via sportsdataverse (hoopR), republished
  daily (~7 AM ET): `espn_nba_team_boxscores/team_box_<season>.csv`,
  `espn_nba_player_boxscores/player_box_<season>.csv`,
  `espn_nba_schedules/nba_schedule_<season>.csv` (2027 = 2026-27).
- **Injury report:** ESPN's public NBA injuries feed (Out / Doubtful players
  are removed from tonight's rotation). Not testable from the dev sandbox; if
  the request fails the run continues with everyone available and the run
  summary says `injuryReport: "unavailable"`.
- **Odds:** The Odds API `basketball_nba` — game lines (~3 credits/run) and
  `player_points`, `player_rebounds`, `player_assists` per game (3 credits per
  game; skip with `props=0`).
- **Backtest lines:** DraftKings spreads/totals from ESPN's archived game files
  (2025-26 and 2026-27). No historical player prop lines exist publicly.

## Team model

Tempo-free ratings (points per 100 possessions + pace), opponent- and
venue-adjusted ridge regression toward last season (80% carried over, worth
12 games), plus:

- **Back-to-backs:** −1.5 pts/100 on the second night.
- **Who's playing (lineup value):** each player's Game Score per minute to
  date (blended with last season, shrunk to replacement level) in his expected
  minutes. A game's lineup value relative to the team's usual moves the
  projection by 0.35 pts/100 per point. Tonight's lineup = the rotation below.
- **Home court:** 2.25 pts/100 (~2.3 points).
- 10,000-run simulation (efficiency scatter 11.0 pts/100, correlation 0.17,
  ±3.9 possessions) with overtime.

| Season | Games with lines | Model spread miss | DraftKings miss | Model total miss | DraftKings total miss |
|---|---|---|---|---|---|
| 2025-26 | 1,063 | 11.52 | 11.20 | 15.06 | 14.58 |
| 2026-27 to Dec 6 | 336 | 11.06 | 10.64 | 14.72 | 14.22 |

About 0.3-0.4 points behind the closing market, and ~50% against the spread:
no edge on sides or totals, so the app shows the simulation and the market
side by side without picks (cover/over chances are pulled toward 50%).

## Player props

- **Rotation:** everyone who appeared in one of the team's last 5 games and is
  still on the team; regulars (60%+ of those games) count fully, fringe
  players by how often they got in; injured Out/Doubtful players removed.
- **Minutes:** recent-weighted average (6-game half-life) blended with last
  season, scaled so the rotation adds up to 240.
- **Per-minute production:** recent-weighted (30-game half-life), plus 15% of
  last season's totals, shrunk toward league average.
- **Adjustments:** game pace (team model) vs the team's usual, the opponent's
  points/rebounds/assists allowed per possession, and an assist bump when
  teammates' usual production is missing.
- **Distribution:** negative binomial per stat (fit on 2024-25), probabilities
  shrunk 15% toward 50% (they ran a little hot at the extremes in testing).

Walk-forward, 2025-26 (players with 15+ projected minutes, ~21k player-games),
average miss:

| Stat | Model (server rotation rule) | Season average | Last 10 games |
|---|---|---|---|
| Points | 4.87 | 5.09 | 5.05 |
| Rebounds | 1.97 | 2.02 | 2.04 |
| Assists | 1.46 | 1.50 | 1.51 |

Calibration at a line set at the player's season average (2025-26): predicted
45-50% over → 50% actual, 55-60% → 60%, 60-70% → 62-68%.

**Values** (flagged props): model side ≥ 6 points more likely than the no-vig
market, price -150 to +150, 24+ projected minutes, 5+ games played, positive
EV. These thresholds can't be backtested (no historical prop odds) — the
graded record in the app (`/api/nba/evaluate`) is the real test.

## Running it

- `GET /api/nba/runModel` (`date`, `wait=1`, `includeStarted=1`, `props=0`,
  `key`). Suggested: ~11 AM ET and ~5:30 PM ET.
- `GET /api/nba/evaluate` grades games and props (actual stat, model side
  result at the book line, units on values).
- Tables: `nbaGamePredictions`, `nbaPlayerProps`, `nbaTeamRatings`,
  `nbaModelRuns` (`supabase/migrations/20261209000000_create_nba_model_tables.sql`).
- Params: `server/utils/nba/params.ts`. Research/backtest scripts:
  `scripts/nba/` (Python). `scripts/nba/parity.ts` checks the TypeScript port.

## New season

Rebuild `server/utils/nba/team-priors-<season>.json` and
`player-priors-<season>.json` with `scripts/nba/priors.py` (after `build.py`)
and add them in `server/utils/nba/model.ts`.
