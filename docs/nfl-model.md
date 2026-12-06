# NFL Model (Moneyline + Anytime TD)

Repo-owned, no LLM. One weekly pipeline produces both game (moneyline) and
player (anytime touchdown) predictions from the same simulated games.

## Pipeline

`/api/nfl/runModel` (admin button or scheduler) → background job, logged to `nflModelRuns`:

1. **Data** (`server/utils/nfl/data.ts`, public nflverse releases, ~25 MB):
   schedule + rest/roof/projected QBs + closing lines, play-by-play (EPA,
   success, drive results, field position), weekly player stats (this and
   last season), last season's team stats, injury reports, snap counts.
2. **Live market** (`oddsApi.ts`, The Odds API, `ODDS_API_KEY`): consensus
   no-vig moneyline + best price per side, spreads, totals; `player_anytime_td`
   per event (~1 credit per game).
3. **Weather** (`weather.ts`, OpenWeather forecast, `OPENWEATHER_API_KEY`):
   temp, wind, precipitation at kickoff; retractable roofs assumed closed in bad weather.
4. **Team ratings** (`teamRatings.ts`): recency-weighted (0.9/game),
   iteratively opponent-adjusted EPA/play and points/drive, blended 65/35 into
   offensive/defensive strength in points per drive vs average, faded in
   against a regressed prior-season baseline. Also tracks pass/rush EPA,
   success, explosive rate, sack rate, PROE, red-zone TD%, 3rd down,
   turnovers/drive, TD-vs-FG mix, rush-TD share, pace.
5. **QBs**: EPA/dropback shrunk toward replacement level, with last season as a
   prior. If the projected starter differs from the QB the ratings were built
   on, offense is adjusted by the EPA gap × dropbacks/drive.
6. **Game context** (`gameModel.ts`): home field (1.6), Denver altitude, rest
   and byes, time zones and early body-clock kickoffs, divisional compression,
   injuries (position value × recent snap share × status), wind/cold/precip/dome.
   Every adjustment is returned as a factor for the UI.
7. **Player usage** (`playerUsage.ts`): shares of team rushing/receiving TD
   opportunity from an empirical expected-TD table (yard line, end-zone
   target), inside-10 carries, red-zone/end-zone targets, carry/target share,
   actual TDs (small weight). Flattened (share^0.6), adjusted for snap trends,
   injury status, missed games, and opponent TDs allowed by position; vacated
   share goes mostly to the same position group.
8. **Simulation** (`simulation.ts`): 10,000 drive-by-drive games with in-game
   script (late leaders run, trailers pass). Each TD is credited to a player,
   so anytime/2+ TD probabilities share the game's correlation with pace and script.
9. **Market blend + grade** (`model.ts`, `market.ts`): ML blended 25% model /
   75% market; TD 60/40. EV at best price, quarter-Kelly, 0–10 grade from EV and
   edge × confidence. Confidence drops for small samples, QB changes, large gaps
   vs the market (likely missing news), and long shots.

`/api/nfl/evaluate` grades finished games (ML pick, favorite, units) and props
(actual TDs; inactive players are left ungraded = void).

## Backtest (walk-forward, closing lines from nflverse)

`scripts/nfl-backtest.ts` (see header for usage). Latest run:

| | 2025 wk 3–18 (239 g) | 2026 wk 3–12 (146 g) |
|---|---|---|
| Model log loss | 0.649 | 0.603 |
| Closing market log loss | 0.617 | 0.603 |
| Best blend (model weight) | 0.0 | 0.4–0.5 |
| +EV ML bets at close | −10.8% ROI (87) | −8.6% ROI (46) |
| Anytime TD log loss (model / TD-rate baseline) | 0.485 / 0.517 | 0.500 / 0.549 |

Takeaways: the moneyline model is roughly market-quality but does not beat
closing lines, so treat ML grades as a shortlist and bet early/at the best
price. The TD model is well calibrated and clearly beats a player's own TD
rate; no historical prop odds exist to measure ROI, so track it via
`/api/nfl/evaluate`.

## Tuning

All tunables live in exported `*_PARAMS` objects (`RATING_PARAMS`,
`GAME_PARAMS`, `USAGE_PARAMS`, `BLEND_PARAMS`, `GUARDRAILS`). The backtest
accepts overrides via `NFL_PARAMS='{"GAME_PARAMS":{"HOME_FIELD_PTS":2}}'`.

## Schedule

Run Wednesday (stats refreshed, lines open) and Sunday ~10:30 AM ET (final
injury designations). Games already kicked off are skipped unless
`includeStarted=1`. Grade results Tuesday. For an external scheduler, set
`NFL_CRON_SECRET` and call `/api/nfl/runModel?key=...` / `/api/nfl/evaluate`.
