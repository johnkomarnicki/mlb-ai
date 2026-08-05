-- Adds actual-outcome fields to simulationResults so Monte Carlo accuracy can
-- be tracked over time, mirroring the pattern already used on gamePredictions
-- (actualHomeScore/actualAwayScore/pickCorrect/scoreError) via evaluatePredictions.ts.

alter table "public"."simulationResults"
  add column if not exists "actualHomeScore" integer,
  add column if not exists "actualAwayScore" integer,
  add column if not exists "actualTotalScore" integer,
  add column if not exists "winningTeam" integer,
  add column if not exists "pickCorrect" boolean,
  add column if not exists "homeScoreError" numeric,
  add column if not exists "awayScoreError" numeric,
  add column if not exists "totalScoreError" numeric,
  add column if not exists "evaluatedAt" timestamptz;
