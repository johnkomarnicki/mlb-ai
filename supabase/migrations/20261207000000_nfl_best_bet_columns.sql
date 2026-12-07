-- NFL model v2: best bet per game across moneyline, spread and total (or no bet).
-- grade/kelly/profitUnits now describe the best bet; pick*/ev/edge stay the moneyline value side.

alter table public."nflGamePredictions"
  add column if not exists "projectedWinner" text,
  add column if not exists "projectedWinnerProb" numeric,
  add column if not exists "homeSpreadOdds" integer,
  add column if not exists "awaySpreadOdds" integer,
  add column if not exists "overOdds" integer,
  add column if not exists "underOdds" integer,
  add column if not exists "betOptions" jsonb,
  add column if not exists "bestBetType" text,
  add column if not exists "bestBetSide" text,
  add column if not exists "bestBetLabel" text,
  add column if not exists "bestBetLine" numeric,
  add column if not exists "bestBetOdds" integer,
  add column if not exists "bestBetBook" text,
  add column if not exists "bestBetModelProb" numeric,
  add column if not exists "bestBetMarketProb" numeric,
  add column if not exists "bestBetEv" numeric,
  add column if not exists "bestBetEdge" numeric,
  add column if not exists "bestBetResult" text;

create index if not exists "nflGamePredictions_bestBetType_idx" on public."nflGamePredictions" ("bestBetType");
