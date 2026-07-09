# MLB prediction model — Phase 1 upgrade

Everything in this doc is **action you need to take** outside of the code changes already committed.

## 1. Run the SQL migration

Open Supabase SQL editor and run the script below. It is idempotent (`IF NOT EXISTS`) so it's safe to re-run.

```sql
-- ============================================================
-- Phase 1: MLB prediction model upgrade
-- ============================================================

-- 1a. todaysGames: park factor, pitcher splits, throws hand, days rest
alter table "todaysGames" add column if not exists "venueName" text;
alter table "todaysGames" add column if not exists "parkFactorRuns" numeric;
alter table "todaysGames" add column if not exists "parkFactorHr" numeric;
alter table "todaysGames" add column if not exists "homeStarterThrows" text;
alter table "todaysGames" add column if not exists "awayStarterThrows" text;
alter table "todaysGames" add column if not exists "homeStarterOpsVsLhb" numeric;
alter table "todaysGames" add column if not exists "homeStarterOpsVsRhb" numeric;
alter table "todaysGames" add column if not exists "homeStarterKPctVsLhb" numeric;
alter table "todaysGames" add column if not exists "homeStarterKPctVsRhb" numeric;
alter table "todaysGames" add column if not exists "homeStarterDaysRest" integer;
alter table "todaysGames" add column if not exists "awayStarterOpsVsLhb" numeric;
alter table "todaysGames" add column if not exists "awayStarterOpsVsRhb" numeric;
alter table "todaysGames" add column if not exists "awayStarterKPctVsLhb" numeric;
alter table "todaysGames" add column if not exists "awayStarterKPctVsRhb" numeric;
alter table "todaysGames" add column if not exists "awayStarterDaysRest" integer;
alter table "todaysGames" add column if not exists "homeLineup" jsonb;
alter table "todaysGames" add column if not exists "awayLineup" jsonb;
alter table "todaysGames" add column if not exists "homeLineupHandedness" text;
alter table "todaysGames" add column if not exists "awayLineupHandedness" text;
alter table "todaysGames" add column if not exists "lineupReady" boolean default false;
alter table "todaysGames" add column if not exists "predictionRan" boolean default false;
alter table "todaysGames" add column if not exists "predictionRanAt" timestamptz;

-- Trigger: when a row lands in gamePredictions, automatically flip the
-- matching todaysGames row's predictionRan flag. Keeps "have we predicted
-- this game yet?" state in one source of truth without n8n needing to remember
-- to do it.
create or replace function mark_prediction_ran()
returns trigger as $$
begin
  update "todaysGames"
     set "predictionRan" = true,
         "predictionRanAt" = now()
   where "gameId" = new."gameId";
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_mark_prediction_ran on "gamePredictions";
create trigger trg_mark_prediction_ran
  after insert on "gamePredictions"
  for each row execute function mark_prediction_ran();

-- 1b. pitcherStats: FIP + per-reliever rows (one row per pitcher per game)
alter table "pitcherStats" add column if not exists "fip" numeric;

-- The original unique constraint allowed only ONE pitcher per (gameId, teamId),
-- which prevented storing relief outings. Replace with (gameId, pitcherId).
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conname = 'pitcherStats_gameId_teamId_key'
  ) then
    alter table "pitcherStats" drop constraint "pitcherStats_gameId_teamId_key";
  end if;
end$$;

-- If the constraint has a different generated name, look it up:
--   select conname from pg_constraint where conrelid = '"pitcherStats"'::regclass;
-- and drop it manually before the next statement.

create unique index if not exists "pitcherStats_gameId_pitcherId_key"
  on "pitcherStats" ("gameId", "pitcherId");

-- 1c. recentTeamPerformance: team splits, pitcher FIP, bullpen fatigue window
alter table "recentTeamPerformance" add column if not exists "pitcherFip" numeric;
alter table "recentTeamPerformance" add column if not exists "opsVsLhp" numeric;
alter table "recentTeamPerformance" add column if not exists "opsVsRhp" numeric;
alter table "recentTeamPerformance" add column if not exists "kPctVsLhp" numeric;
alter table "recentTeamPerformance" add column if not exists "kPctVsRhp" numeric;
alter table "recentTeamPerformance" add column if not exists "bbPctVsLhp" numeric;
alter table "recentTeamPerformance" add column if not exists "bbPctVsRhp" numeric;
alter table "recentTeamPerformance" add column if not exists "bullpenIpLast3Days" numeric;
alter table "recentTeamPerformance" add column if not exists "bullpenArmsUsedLast2Days" integer;
alter table "recentTeamPerformance" add column if not exists "bullpenFatigueRating" text;

-- 1d. gamePredictions / gamePredictionsBeta: outcome + accuracy fields
alter table "gamePredictions" add column if not exists "teamEdgeOdds" numeric;
alter table "gamePredictions" add column if not exists "winningTeam" integer;
alter table "gamePredictions" add column if not exists "actualHomeScore" integer;
alter table "gamePredictions" add column if not exists "actualAwayScore" integer;
alter table "gamePredictions" add column if not exists "actualTotalScore" integer;
alter table "gamePredictions" add column if not exists "pickCorrect" boolean;
alter table "gamePredictions" add column if not exists "scoreError" numeric;
alter table "gamePredictions" add column if not exists "totalError" numeric;
alter table "gamePredictions" add column if not exists "roiAt100" numeric;

alter table "gamePredictionsBeta" add column if not exists "teamEdgeOdds" numeric;
alter table "gamePredictionsBeta" add column if not exists "winningTeam" integer;
alter table "gamePredictionsBeta" add column if not exists "actualHomeScore" integer;
alter table "gamePredictionsBeta" add column if not exists "actualAwayScore" integer;
alter table "gamePredictionsBeta" add column if not exists "actualTotalScore" integer;
alter table "gamePredictionsBeta" add column if not exists "pickCorrect" boolean;
alter table "gamePredictionsBeta" add column if not exists "scoreError" numeric;
alter table "gamePredictionsBeta" add column if not exists "totalError" numeric;
alter table "gamePredictionsBeta" add column if not exists "roiAt100" numeric;

-- 1e. Helper view: rolling grade calibration. Tells you whether grade-9 picks
-- actually hit at ~90%. The case/regex guards against legacy letter-grade
-- rows ("A+", "B", etc.) which can't be cast to numeric.
-- Query: select * from "gradeCalibration" order by "gradeBucket" desc;
create or replace view "gradeCalibration" as
  select
    floor(
      case when grade ~ '^[0-9]+(\.[0-9]+)?$' then grade::numeric else null end
    )::int as "gradeBucket",
    count(*) as "picks",
    round(avg(case when "pickCorrect" then 1.0 else 0.0 end)::numeric, 3) as "winRate",
    round(avg("scoreError")::numeric, 2) as "avgScoreError",
    round(avg("totalError")::numeric, 2) as "avgTotalError",
    round(sum("roiAt100")::numeric, 2) as "totalRoiAt100"
  from "gamePredictions"
  where "pickCorrect" is not null
    and grade ~ '^[0-9]+(\.[0-9]+)?$'
  group by 1;
```

After running, regenerate types:

```bash
npx supabase gen types typescript --project-id <your-id> > database.types.ts
```

## 2. Update the n8n workflow

### 2a. Pull richer Vegas data into the payload

You already have a `vegasLines` table with `overUnder`, `runLineHome`, `runLineAway`, and `closingLineMovement`. Update your existing odds-processing Function node to populate all of these plus computed implied probabilities. The full replacement node is in `docs/n8n-odds-node.md` (or paste from this conversation).

**Important:** if your upstream HTTP call to The Odds API uses `markets=h2h`, change it to `markets=h2h,totals,spreads`. Each market counts as a separate request against your quota.

### 2b. Replace the AI Agent prompt with this

The current prompt has three problems: a contradictory grading scale (1–10 *and* A+/C-), instructions that fight accuracy ("avoid 4–5 clustering"), and unstructured output. This replacement fixes all three.

> **Note:** The original prompt referenced `$json.homeTeamstats` (lowercase `s`). Make sure your data merge step writes the key with consistent casing — the prompt below uses `homeTeamStats` (capital `S`). Pick one and stay consistent across n8n, or this prompt's templating breaks.

```
You are a professional MLB betting analyst. You will be given a stat sheet for a single game. Produce a projection.

## How to grade your confidence

The "grade" field is NOT a vibe. It is calibrated against the Vegas market.

1. Estimate your projected win probability for the team you pick as the edge.
2. Compare it to the Vegas-implied probability for that team (provided below).
3. Grade = your_edge_pct mapped to 1.00–10.00 as follows:
   - edge < 1%  → grade 1.0–3.0 (essentially a coin flip — Vegas is right)
   - edge 1–3%  → grade 3.0–5.0 (small edge, fade-and-pray territory)
   - edge 3–6%  → grade 5.0–7.5 (real edge, worth a bet)
   - edge 6–10% → grade 7.5–9.0 (strong edge, rare and worth pressing)
   - edge >10%  → grade 9.0–10.0 (warning: this is almost always a data error — double-check)

If your model says one team is heavily favored but Vegas has it close (or vice versa), be skeptical of your own projection. The market is more efficient than you are most of the time.

## How to project scores

Use the data exactly as provided. Do NOT artificially vary scores for "realism." If your statistical read says 5-3, output 5-3 even if you've output 5-3 for three other games today. Repetition is fine when the data supports it.

Adjust for park: parkFactorRuns of 115 means ~15% more runs scored here than at a neutral park; parkFactorHr is the same for home runs. Apply this multiplicatively to your base projection.

Adjust for handedness: compare the starter's OPS-allowed vs LHB/RHB against the opposing team's OPS vs LHP/RHP. A LHP starter with .600 OPS vs LHB facing a heavily-LHB lineup is a significant suppressor. When a confirmed lineup is provided (homeLineup / awayLineup), use the actual handedness mix ("homeLineupHandedness") rather than the team-wide split — it's more accurate for tonight specifically. If lineup is null, fall back to team splits.

Adjust for bullpen fatigue: a "fatigued" rating on either team means the back end of their bullpen is compromised; expect more runs in innings 7-9 against that team.

Adjust for weather: wind out + warm temps → more runs. Wind in + cold → fewer. Dome → ignore weather entirely.

## CRITICAL consistency rule

The team you choose as `teamEdge` MUST be the team you projected to score more runs. If your projected scores are tied, pick the team with stronger underlying stats (or default to the home team for home-field advantage). NEVER output a `teamEdge` that loses your own projected box score — internal contradictions invalidate the entire prediction.

## Output format

First, write the HTML summary:
- Exactly 2 paragraphs in <p> tags
- Bold every number/stat with <b> tags
- Open with: "In this matchup, the {{ $json.awayTeamName }} face the {{ $json.homeTeamName }}."
- Cite at least 3 specific stats from the data below
- No vague language ("better form", "trending up") — only measurable claims

Then output a ```json block with exactly this schema, no extra fields:

{
  "gameId": {{ $json.gameInfo.gameId }},
  "gameDate": "{{ $json.gameInfo.gameDate }}",
  "gameTime": "{{ $json.gameInfo.gameTime }}",
  "homeTeamId": {{ $json.homeTeamId }},
  "awayTeamId": {{ $json.awayTeamId }},
  "homeTeamName": "{{ $json.homeTeamName }}",
  "awayTeamName": "{{ $json.awayTeamName }}",
  "homeTeamScore": <integer projected score>,
  "awayTeamScore": <integer projected score>,
  "homeTeamOdds": {{ $json.odds.homeTeamOdds }},
  "awayTeamOdds": {{ $json.odds.awayTeamOdds }},
  "teamEdge": "<exact team name string — MUST equal whichever of homeTeamName/awayTeamName has the higher projected score above>",
  "teamEdgeTeamId": <integer team id matching teamEdge>,
  "teamEdgeOdds": <numeric odds matching teamEdgeTeamId>,
  "projectedEdgeWinProb": <0.00–1.00 your projected win probability for teamEdge>,
  "vegasImpliedEdgeProb": <0.00–1.00 Vegas-implied probability for teamEdge>,
  "grade": <1.00–10.00, two decimals, calibrated as defined above>
}

Output nothing outside the HTML summary and the json block. No preamble, no "Sure, here's...". Start with <p>.

## Data context

Matchup: {{ $json.awayTeamName }} @ {{ $json.homeTeamName }}
Venue: {{ $json.venueName }}
Park factors: Runs={{ $json.parkFactorRuns }}, HR={{ $json.parkFactorHr }}

Home Team (recent, exp-weighted):
{{ JSON.stringify($json.homeTeamStats) }}

Home Team Splits:
OPS vs LHP: {{ $json.homeTeamStats[0].opsVsLhp }} | OPS vs RHP: {{ $json.homeTeamStats[0].opsVsRhp }}
K% vs LHP: {{ $json.homeTeamStats[0].kPctVsLhp }} | K% vs RHP: {{ $json.homeTeamStats[0].kPctVsRhp }}

Home Starter ({{ $json.homePitcherName }}, throws {{ $json.homeStarterThrows }}, {{ $json.homeStarterDaysRest }} days rest):
Season ERA: {{ $json.homeStarterEra }} | FIP (recent avg): {{ $json.homeTeamStats[0].pitcherFip }}
OPS allowed vs LHB: {{ $json.homeStarterOpsVsLhb }} | vs RHB: {{ $json.homeStarterOpsVsRhb }}
K% vs LHB: {{ $json.homeStarterKPctVsLhb }} | vs RHB: {{ $json.homeStarterKPctVsRhb }}

Home Bullpen: IP last 3d={{ $json.homeTeamStats[0].bullpenIpLast3Days }}, arms used last 2d={{ $json.homeTeamStats[0].bullpenArmsUsedLast2Days }}, fatigue={{ $json.homeTeamStats[0].bullpenFatigueRating }}

Home Lineup (handedness: {{ $json.homeLineupHandedness }}):
{{ JSON.stringify($json.homeLineup) }}

Away Team (recent, exp-weighted):
{{ JSON.stringify($json.awayTeamStats) }}

Away Team Splits:
OPS vs LHP: {{ $json.awayTeamStats[0].opsVsLhp }} | OPS vs RHP: {{ $json.awayTeamStats[0].opsVsRhp }}
K% vs LHP: {{ $json.awayTeamStats[0].kPctVsLhp }} | K% vs RHP: {{ $json.awayTeamStats[0].kPctVsRhp }}

Away Starter ({{ $json.awayPitcherName }}, throws {{ $json.awayStarterThrows }}, {{ $json.awayStarterDaysRest }} days rest):
Season ERA: {{ $json.awayStarterEra }} | FIP (recent avg): {{ $json.awayTeamStats[0].pitcherFip }}
OPS allowed vs LHB: {{ $json.awayStarterOpsVsLhb }} | vs RHB: {{ $json.awayStarterOpsVsRhb }}
K% vs LHB: {{ $json.awayStarterKPctVsLhb }} | vs RHB: {{ $json.awayStarterKPctVsRhb }}

Away Bullpen: IP last 3d={{ $json.awayTeamStats[0].bullpenIpLast3Days }}, arms used last 2d={{ $json.awayTeamStats[0].bullpenArmsUsedLast2Days }}, fatigue={{ $json.awayTeamStats[0].bullpenFatigueRating }}

Away Lineup (handedness: {{ $json.awayLineupHandedness }}):
{{ JSON.stringify($json.awayLineup) }}

Vegas:
Home ML: {{ $json.odds.homeTeamOdds }} (implied {{ $json.odds.homeImpliedProb }})
Away ML: {{ $json.odds.awayTeamOdds }} (implied {{ $json.odds.awayImpliedProb }})
Total (O/U): {{ $json.odds.overUnder }}
Run Line: Home {{ $json.odds.runLineHome }} / Away {{ $json.odds.runLineAway }}

Weather:
{{ JSON.stringify($json.weather) }}
```

### 2c. Update the n8n data merge step

The merge node that builds the payload feeding into the AI Agent needs to include all the new fields from `todaysGames` and `recentTeamPerformance`. Specifically, **add these to the SELECT** (or pull the full row):

From `todaysGames`: `venueName`, `parkFactorRuns`, `parkFactorHr`, `homeStarterThrows`, `awayStarterThrows`, `homeStarterOpsVsLhb`, `homeStarterOpsVsRhb`, `homeStarterKPctVsLhb`, `homeStarterKPctVsRhb`, `homeStarterDaysRest`, plus the matching `away*` versions. (`homeLineup`/`homeLineupHandedness` and their `away*` equivalents are no longer populated — see "Lineup feature removed" below — so there's no need to select them; the prompt's null-fallback to team splits already covers this.)

From `recentTeamPerformance`: `pitcherFip`, `opsVsLhp`, `opsVsRhp`, `kPctVsLhp`, `kPctVsRhp`, `bbPctVsLhp`, `bbPctVsRhp`, `bullpenIpLast3Days`, `bullpenArmsUsedLast2Days`, `bullpenFatigueRating`.

From `vegasLines`: `overUnder`, `runLineHome`, `runLineAway` (in addition to the moneylines you already pass).

### 2d. Update the Supabase write-back step

When the AI Agent writes the prediction back to `gamePredictions`, include the two new fields it now outputs:
- `teamEdgeOdds` (was in prompt but not stored before — column now exists)
- The `grade` is still text; the new prompt always writes numeri3c strings like `"7.45"` so the existing column works.

## 3. What's NOT in Phase 1 (and why)

| Item | Status | Reason |
|------|--------|--------|
| Confirmed lineups | ✅ Included | Pulled from the live feed when available; gracefully falls back to team splits when posted lineup is still TBD. |
| Statcast (xwOBA, barrel%, EV) | Skipped | Requires scraping baseballsavant.com — fragile, easy to revisit if Phase 1 improvement plateaus. |
| Umpire splits | Skipped | Crew/HP umpire not announced reliably until game day. Worth ~0.3 R/game accuracy and 1-2 pp on K-rate predictions. |
| Hybrid stat model + LLM summary | Phase 2 | Real accuracy gain comes from a trained model. You now have the data + outcome tracking to backtest one. |

## 4. How to measure if this is actually working

You now have a `gradeCalibration` view. After ~50 evaluated games, run:

```sql
select * from "gradeCalibration" order by "gradeBucket" desc;
```

You're looking for:
- **Monotonic win rate by grade bucket** — grade-8 picks should win more than grade-5 picks. If they don't, the grade is uncalibrated and the prompt isn't gripping.
- **`avgTotalError` below ~2.5 runs** — typical MLB total over/under public picks land around 2.0–2.8 MAE. Above 3.0 = your run projections are off.
- **`totalRoiAt100` > 0 for high grade buckets** — if grade-8+ picks are losing money flat-bet, the edge calibration is wrong.

Don't make more model changes until you have at least 30 evaluated games on the new prompt. Anything earlier is noise.

## 5. First-day caveat

`bullpenIpLast3Days` / `bullpenArmsUsedLast2Days` will be **null or undercount** for the first 2-3 days after deploying because they read from `pitcherStats` which previously stored only starters. After getMLBStats runs through 2-3 nights of full games, the bullpen window fills in.

## 6. Phase 2 — Monte Carlo simulation engine

A second, independent prediction source: 1000 negative-binomial simulations per game (originally spec'd at 20; raised for a statistically stable winProbHome — see server/utils/monteCarloSimulation.ts), run entirely locally (no LLM call), alongside the existing n8n/LLM path. `gamePredictions` is untouched — this is additive. See `server/utils/monteCarloSimulation.ts` for the formula implementation and `server/api/runMonteCarloSimulation.ts` for the Supabase I/O wrapper.

**Lineup feature removed.** `extractLineup.ts`, the `homeLineup`/`awayLineup`/`homeLineupHandedness`/`awayLineupHandedness`/`lineupReady` writes in `getMLBDailyMatchUps.ts`, and the repo-root `lineup.json` n8n export have all been removed — team-wide platoon splits (already collected) are close enough, and the LLM prompt above already falls back to them gracefully when lineup data is absent (no prompt changes needed). **Action required:** if you have a live n8n Cloud workflow imported from the old `lineup.json` (a 15-minute poller gating on `lineupReady`/`predictionRan`), disable or delete it — those columns will now always stay at their default `false`, so that workflow would otherwise never fire. The main prediction pipeline (`runMLBmodel.ts`) was never gated on them; it calls the webhook directly.

**New env var required:** `ODDS_API_KEY` — a [The Odds API](https://the-odds-api.com/) key, used by `server/api/getVegasLines.ts` to fetch moneylines once per day for the simulation's market-blending step. This is separate from whatever odds source your n8n workflow uses internally for `gamePredictions.vegasOdds`.

Run the SQL below in the Supabase SQL editor (idempotent), then regenerate types:

```sql
-- ============================================================
-- Phase 2: Monte Carlo simulation engine + home/road + day/night splits
-- ============================================================

-- Vegas moneylines, fetched independently for market blending (see 6 above).
create table if not exists "vegasLines" (
  id uuid default gen_random_uuid() primary key,
  "gameId" bigint not null references "todaysGames"("gameId"),
  "homeMoneyline" numeric,
  "awayMoneyline" numeric,
  "overUnder" numeric,
  "runLineHome" numeric,
  "runLineAway" numeric,
  "closingLineMovement" text,
  "createdAt" timestamptz default now(),
  unique ("gameId")
);

-- One row per individual simulation run (1000 rows/game).
create table if not exists "simulationPredictions" (
  id uuid default gen_random_uuid() primary key,
  "gameId" bigint not null references "todaysGames"("gameId"),
  "runNumber" integer not null,
  "homeScore" integer not null,
  "awayScore" integer not null,
  winner text not null check (winner in ('home','away')),
  "createdAt" timestamptz default now(),
  unique ("gameId", "runNumber")
);

-- Aggregate across the runs, plus market blending and grade.
create table if not exists "simulationResults" (
  id uuid default gen_random_uuid() primary key,
  "gameId" bigint not null references "todaysGames"("gameId"),
  "winProbHome" numeric not null,
  "avgHomeScore" numeric not null,
  "avgAwayScore" numeric not null,
  "scoreStdDev" numeric not null,
  "marketWinProbHome" numeric,
  "blendedWinProb" numeric,
  grade numeric,
  "createdAt" timestamptz default now(),
  unique ("gameId")
);

-- Home/road rolling splits (one row per team per split), computed in
-- getMLBRecentPerformance.ts. Kept in a normalized table rather than wide
-- Home*/Away* columns on recentTeamPerformance to avoid colliding with the
-- existing homeRunsPerGame (home-run stat, unrelated to home games).
create table if not exists "teamHomeAwaySplits" (
  id uuid primary key default gen_random_uuid(),
  "teamId" integer not null,
  "teamName" text,
  split text not null check (split in ('home', 'away')),
  "battingAvg" numeric,
  obp numeric,
  slg numeric,
  ops numeric,
  "runsPerGame" numeric,
  "strikeoutsPerGame" numeric,
  "walksPerGame" numeric,
  "rbiPerGame" numeric,
  "hitsPerGame" numeric,
  "leftOnBase" numeric,
  "errorsPerGame" numeric,
  "defEfficiency" numeric,
  "homeRunsPerGame" numeric,
  "createdAt" timestamptz default now(),
  constraint "teamHomeAwaySplits_teamId_split_key" unique ("teamId", split)
);

-- Day/night rolling splits (one row per team per split). isDayGame lives on
-- `games` (a property of the game itself, shared by both teams) and is
-- captured going forward in getMLBStats.ts; historical rows are backfilled
-- once via server/api/backfillDayNightSplits.ts (trigger manually, throttled
-- to one MLB API call per distinct date).
alter table "games" add column if not exists "isDayGame" boolean;

create table if not exists "teamDayNightSplits" (
  id uuid primary key default gen_random_uuid(),
  "teamId" bigint not null,
  "teamName" text,
  split text not null check (split in ('day', 'night')),
  "battingAvg" numeric,
  obp numeric,
  slg numeric,
  ops numeric,
  "runsPerGame" numeric,
  "strikeoutsPerGame" numeric,
  "walksPerGame" numeric,
  "rbiPerGame" numeric,
  "hitsPerGame" numeric,
  "leftOnBase" numeric,
  "errorsPerGame" numeric,
  "defEfficiency" numeric,
  "homeRunsPerGame" numeric,
  "createdAt" timestamptz default now(),
  unique ("teamId", split)
);
```

After the SQL runs, manually trigger `GET /api/backfillDayNightSplits` once (not part of the daily cron) to populate `isDayGame` on historical `games` rows — it throttles itself to one MLB API call per distinct date, so it may take a while for a full season of history.

After running, regenerate types:

```bash
npx supabase gen types typescript --project-id mygchqfanwgvkieuywxc > database.types.ts
```
