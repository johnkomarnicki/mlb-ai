-- NFL model tables: game (moneyline) predictions, anytime-TD predictions,
-- weekly team ratings, and model run log. Written by /api/nfl/runModel
-- (service role), read by the /nfl pages (authenticated users).

create table if not exists public."nflGamePredictions" (
  "gameId" text primary key,
  "season" integer not null,
  "week" integer not null,
  "gameday" text not null,
  "gametime" text,
  "homeTeam" text not null,
  "awayTeam" text not null,
  "homeQb" text,
  "awayQb" text,
  "stadium" text,
  "winProbHome" numeric not null,
  "tieProb" numeric,
  "projHomeScore" numeric not null,
  "projAwayScore" numeric not null,
  "projSpread" numeric not null,
  "projTotal" numeric not null,
  "marginStd" numeric,
  "marketHomeProb" numeric,
  "marketSpread" numeric,
  "marketTotal" numeric,
  "blendedHomeProb" numeric not null,
  "homeCoverProb" numeric,
  "overProb" numeric,
  "homeMl" integer,
  "awayMl" integer,
  "homeMlBook" text,
  "awayMlBook" text,
  "pickTeam" text not null,
  "pickIsHome" boolean not null,
  "pickModelProb" numeric not null,
  "pickBlendedProb" numeric not null,
  "pickMarketProb" numeric,
  "pickOdds" integer,
  "pickBook" text,
  "pickFairOdds" integer,
  "edge" numeric,
  "ev" numeric,
  "kelly" numeric,
  "grade" numeric,
  "confidence" numeric,
  "homeRating" jsonb,
  "awayRating" jsonb,
  "factors" jsonb,
  "topScores" jsonb,
  "marginBuckets" jsonb,
  "teamTds" jsonb,
  "weather" jsonb,
  "driveProbs" jsonb,
  "modelVersion" text,
  "actualHomeScore" integer,
  "actualAwayScore" integer,
  "pickCorrect" boolean,
  "favoriteCorrect" boolean,
  "profitUnits" numeric,
  "evaluatedAt" timestamptz,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
alter table public."nflGamePredictions" enable row level security;
create policy "Allow authenticated read" on public."nflGamePredictions" for select to authenticated using (true);
create policy "Allow service role all" on public."nflGamePredictions" for all to service_role using (true) with check (true);

create table if not exists public."nflTdPredictions" (
  "gameId" text not null,
  "season" integer not null,
  "week" integer not null,
  "playerId" text not null,
  "playerName" text not null,
  "team" text not null,
  "opponent" text not null,
  "position" text not null,
  "headshot" text,
  "anytimeProb" numeric not null,
  "twoPlusProb" numeric,
  "expectedTds" numeric,
  "expRushTds" numeric,
  "expRecTds" numeric,
  "rushShare" numeric,
  "recShare" numeric,
  "usage" jsonb,
  "injuryStatus" text,
  "availability" numeric,
  "playProb" numeric,
  "fairOdds" integer,
  "marketOdds" integer,
  "marketBook" text,
  "marketFairProb" numeric,
  "blendedProb" numeric not null,
  "edge" numeric,
  "ev" numeric,
  "kelly" numeric,
  "grade" numeric,
  "confidence" numeric,
  "factors" jsonb,
  "modelVersion" text,
  "actualTds" integer,
  "scored" boolean,
  "profitUnits" numeric,
  "evaluatedAt" timestamptz,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  primary key ("gameId", "playerId"),
  foreign key ("gameId") references public."nflGamePredictions" ("gameId") on delete cascade
);
alter table public."nflTdPredictions" enable row level security;
create policy "Allow authenticated read" on public."nflTdPredictions" for select to authenticated using (true);
create policy "Allow service role all" on public."nflTdPredictions" for all to service_role using (true) with check (true);

create table if not exists public."nflTeamRatings" (
  "season" integer not null,
  "week" integer not null,
  "team" text not null,
  "games" integer,
  "offStrength" numeric not null,
  "defStrength" numeric not null,
  "netPtsPerGame" numeric not null,
  "offEpa" numeric,
  "defEpa" numeric,
  "rating" jsonb,
  "createdAt" timestamptz not null default now(),
  primary key ("season", "week", "team")
);
alter table public."nflTeamRatings" enable row level security;
create policy "Allow authenticated read" on public."nflTeamRatings" for select to authenticated using (true);
create policy "Allow service role all" on public."nflTeamRatings" for all to service_role using (true) with check (true);

create table if not exists public."nflModelRuns" (
  "id" uuid primary key default gen_random_uuid(),
  "season" integer,
  "week" integer,
  "status" text not null,
  "startedAt" timestamptz not null default now(),
  "finishedAt" timestamptz,
  "summary" jsonb,
  "error" text
);
alter table public."nflModelRuns" enable row level security;
create policy "Allow authenticated read" on public."nflModelRuns" for select to authenticated using (true);
create policy "Allow service role all" on public."nflModelRuns" for all to service_role using (true) with check (true);

create index if not exists "nflGamePredictions_season_week_idx" on public."nflGamePredictions" ("season", "week");
create index if not exists "nflTdPredictions_season_week_idx" on public."nflTdPredictions" ("season", "week");
create index if not exists "nflTdPredictions_grade_idx" on public."nflTdPredictions" ("grade" desc nulls last);
