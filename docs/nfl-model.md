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
9. **Best bet** (`bets.ts`, model v2): for every game the moneyline, spread
   and total (both sides) are priced with a 25% model / 75% no-vig market blend.
   Spread cover chance comes from the simulated margin (normal approximation);
   over chance straight from the simulation. The best bet is the highest-EV
   option that is eligible and at least +3% EV; moneylines longer than +250 are
   not eligible. Otherwise the game shows **No bet**. The projected winner is
   shown separately. Grade (0–10) and quarter-Kelly describe the best bet;
   confidence drops for small samples, QB changes and big gaps vs the market.
   Anytime TD blends 60% model / 40% market.

`/api/nfl/evaluate` grades finished games (ML pick, favorite, units) and props
(actual TDs; inactive players are left ungraded = void).

## Backtest (walk-forward, closing lines from nflverse)

`scripts/nfl-backtest.ts` (see header for usage). Latest run:

| | 2025 wk 3–18 (239 g) | 2026 wk 3–12 (146 g) |
|---|---|---|
| Model log loss | 0.649 | 0.603 |
| Closing market log loss | 0.617 | 0.603 |
| Best blend (model weight) | 0.0 | 0.4–0.5 |
| +EV ML bets at close (old rule) | −10.8% ROI (87) | −8.6% ROI (46) |
| Best bets at close (v2 rule) | +18.8% ROI (69) | +13.3% ROI (40) |
| Anytime TD log loss (model / TD-rate baseline) | 0.485 / 0.517 | 0.500 / 0.549 |

Takeaways: the moneyline model is roughly market-quality but does not beat
closing lines on its own.

### Why picks leaned to underdogs, and the best-bet rule (Dec 2026)

Picking the higher-EV moneyline side in every game chose the underdog 68% of
the time (167 of 187 +EV picks). The model is less extreme than the market
(avg 14.8 vs 17.2 pts from 50/50) because the market has information it
doesn't, and long odds turn small probability gaps into large EVs. Betting
those sides lost money. Things tried that did **not** help: stretching model
probabilities (worse log loss and ROI), narrowing the simulated margin spread,
and spreads on their own (model side covered 41–45% when it disagreed with the
close by 1.5–5 pts). Totals alone were inconsistent (53% in 2025, 45% in 2026).

What did work: choose the best of moneyline / spread / total, require +3% EV,
and exclude moneylines longer than +250 (the favorite-longshot bias). Through
the real pipeline at closing prices:

| | Bets | Record | Units | ROI |
|---|---|---|---|---|
| 2025 wk 3–18 | 69 | 37-32 | +13.0 | +18.8% |
| 2026 wk 3–12 | 40 | 21-18-1 | +5.3 | +13.3% |

Without the +250 cap the same rule lost money in both seasons. The rule was
chosen on this data and the samples are small, so it's a filter, not proof;
track it with `/api/nfl/evaluate` (graded as `bestBetResult` / `profitUnits`).
Tunables: `BET_RULES` in `bets.ts`. The TD model is well calibrated and clearly beats a player's own TD
rate; no historical prop odds exist to measure ROI, so track it via
`/api/nfl/evaluate`.

## Tuning

All tunables live in exported `*_PARAMS` objects (`RATING_PARAMS`,
`GAME_PARAMS`, `USAGE_PARAMS`, `BLEND_PARAMS`, `GUARDRAILS`) and `BET_RULES`. The backtest
accepts overrides via `NFL_PARAMS='{"GAME_PARAMS":{"HOME_FIELD_PTS":2}}'`.

## Schedule

Run Wednesday (stats refreshed, lines open) and Sunday ~10:30 AM ET (final
injury designations). Games already kicked off are skipped unless
`includeStarted=1`. Grade results Tuesday. For an external scheduler, set
`NFL_CRON_SECRET` and call `/api/nfl/runModel?key=...` / `/api/nfl/evaluate`.

## Display changes (Dec 7, 2026)

- **Games show no bet picks.** A best bet could back one team while the projection said the other team wins, which read as a contradiction. The Games page (and app tab) now shows the simulated score, projected winner and win %, and the model's spread and total next to the market's. `bets.ts` still computes options and writes the best-bet columns, but nothing displays them; delete that block in `model.ts` if you want them gone from the data too.
- **Anytime TD grades only real targets at decent prices** (`TD_VALUE_RULES` in `model.ts`): +350 or shorter, model probability 25%+, and 2+ points over the no-vig market. Everyone else is ungraded. Lists sort by touchdown probability. Week 13 check: the top 15 by probability scored 9 (expected 8.3); the long shots that topped the old EV-sorted list mostly didn't.

### Best values retargeted (Dec 7, 2026)

The 25%+ / +350 / 2-point rule still surfaced mid-tier players. Best values (and grades) now need a **top-end role**: model probability 35%+, best price between -200 and +250, and the model at or above the no-vig market. Ranked by EV. The website and app apply the rule client-side too, so weeks run before the change show the new list right away; grades follow on the next model run.

## Parlays and the market team-total anchor (Dec 13, 2026)

- **Team-total anchor** (`BLEND_PARAMS.TEAM_TOTAL_WEIGHT = 0.75`): before the
  full simulation, a quick pre-simulation gives the model's points per team;
  each offense's drive TD/FG rates are then scaled so its expected points move
  75% of the way to the sportsbook's implied team total ((total ± spread) / 2).
  Walk-forward at closing lines:

  | Weight | TD log loss 2025 | TD log loss 2026 | Win-prob log loss 2025 / 2026 | Total miss 2025 / 2026 |
  |---|---|---|---|---|
  | 0 (before) | 0.4862 | 0.5012 | 0.648 / 0.604 | 10.30 / 10.86 |
  | 0.5 | 0.4847 | 0.4977 | 0.630 / 0.600 | 10.06 / 10.48 |
  | 0.75 | 0.4851 | 0.4980 | 0.624 / 0.604 | 10.04 / 10.33 |
  | 1 | 0.4852 | 0.4970 | 0.622 / 0.605 | 10.04 / 10.25 |

  Simulated scores now lean toward the market's team totals; the game factors
  show both numbers.
- **Parlay odds:** the simulation records, for every player, one bit per
  simulated game (did he score?). For each game's 16 likeliest scorers these
  are saved in `nflParlaySims` (~1.2 KB per player). A parlay's chance within
  a game = share of simulations where every leg scored × each leg's
  active-adjustment scale; different games multiply. Teammates come out lower
  than multiplied (they share TDs), opponents slightly higher (shootouts).
  Migration: `20261213000000_nfl_parlay_sims.sql`.
- **App → NFL → Parlay:** top 10 legs (healthy, +250 or shorter, 25%+), a slip
  with chance to hit / fair odds / book payout / EV, and suggested 2- and
  3-leg parlays by best chance or best value.
