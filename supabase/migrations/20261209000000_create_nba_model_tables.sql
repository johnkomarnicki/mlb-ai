-- NBA model: game simulations, player props (points / rebounds / assists),
-- team ratings and run log.

create table if not exists public."nbaGamePredictions" (
  "gameId" bigint primary key,
  "season" integer not null,
  "gameDate" date not null,
  "startTime" timestamptz,
  "neutral" boolean not null default false,
  "notes" text,
  "venue" text,
  "venueCity" text,
  "homeId" integer not null,
  "homeName" text not null,
  "homeShort" text,
  "homeAbbr" text,
  "homeLogo" text,
  "homeRecord" text,
  "awayId" integer not null,
  "awayName" text not null,
  "awayShort" text,
  "awayAbbr" text,
  "awayLogo" text,
  "awayRecord" text,
  "projHomeScore" double precision not null,
  "projAwayScore" double precision not null,
  "projSpread" double precision not null,
  "projTotal" double precision not null,
  "possessions" double precision,
  "homeWinProb" double precision not null,
  "projectedWinner" text,
  "projectedWinnerProb" double precision,
  "otProb" double precision,
  "homeBy10Prob" double precision,
  "awayBy10Prob" double precision,
  "marginLow" integer,
  "marginHigh" integer,
  "totalLow" integer,
  "totalHigh" integer,
  "homeRest" integer,
  "awayRest" integer,
  "homeLineup" double precision,
  "awayLineup" double precision,
  "homeNet" double precision, "homeOff" double precision, "homeDef" double precision, "homePace" double precision, "homeRank" integer,
  "awayNet" double precision, "awayOff" double precision, "awayDef" double precision, "awayPace" double precision, "awayRank" integer,
  "homeOut" jsonb,
  "awayOut" jsonb,
  "marketSpread" double precision,
  "marketTotal" double precision,
  "homeMl" integer,
  "awayMl" integer,
  "marketHomeWinProb" double precision,
  "homeCoverProb" double precision,
  "overProb" double precision,
  "factors" jsonb,
  "modelVersion" text,
  "actualHomeScore" integer,
  "actualAwayScore" integer,
  "winnerCorrect" boolean,
  "marginError" double precision,
  "totalError" double precision,
  "marketMarginError" double precision,
  "evaluatedAt" timestamptz,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index if not exists "nbaGamePredictions_gameDate_idx" on public."nbaGamePredictions" ("gameDate");

create table if not exists public."nbaPlayerProps" (
  "id" text primary key,                     -- gameId-athleteId-stat
  "gameId" bigint not null,
  "season" integer not null,
  "gameDate" date not null,
  "athleteId" integer not null,
  "playerName" text not null,
  "teamId" integer,
  "teamAbbr" text,
  "oppAbbr" text,
  "position" text,
  "headshot" text,
  "stat" text not null,                      -- points | rebounds | assists
  "projection" double precision not null,    -- mean
  "median" integer,
  "minutes" double precision,
  "gamesPlayed" integer,
  "seasonAvg" double precision,
  "last10" double precision,
  "line" double precision,
  "overPrice" integer,
  "overBook" text,
  "underPrice" integer,
  "underBook" text,
  "bookCount" integer,
  "overProb" double precision,
  "marketOverProb" double precision,
  "side" text,                               -- over | under (the side the model prefers)
  "edge" double precision,
  "ev" double precision,
  "isValue" boolean not null default false,
  "injuryStatus" text,
  "modelVersion" text,
  "actual" double precision,
  "result" text,                             -- win | loss | push | void
  "profitUnits" double precision,
  "evaluatedAt" timestamptz,
  "updatedAt" timestamptz not null default now()
);
create index if not exists "nbaPlayerProps_gameDate_idx" on public."nbaPlayerProps" ("gameDate");
create index if not exists "nbaPlayerProps_gameId_idx" on public."nbaPlayerProps" ("gameId");

create table if not exists public."nbaTeamRatings" (
  "season" integer not null,
  "teamId" integer not null,
  "teamName" text not null,
  "shortName" text,
  "abbr" text,
  "logo" text,
  "offRating" double precision not null,
  "defRating" double precision not null,
  "netRating" double precision not null,
  "pace" double precision not null,
  "rank" integer not null,
  "offRank" integer,
  "defRank" integer,
  "games" integer,
  "wins" integer,
  "losses" integer,
  "asOf" date,
  "updatedAt" timestamptz not null default now(),
  primary key ("season", "teamId")
);

create table if not exists public."nbaModelRuns" (
  "id" bigint generated always as identity primary key,
  "season" integer,
  "gameDate" date,
  "status" text not null default 'running',
  "summary" jsonb,
  "error" text,
  "startedAt" timestamptz not null default now(),
  "finishedAt" timestamptz
);

alter table public."nbaGamePredictions" enable row level security;
alter table public."nbaPlayerProps" enable row level security;
alter table public."nbaTeamRatings" enable row level security;
alter table public."nbaModelRuns" enable row level security;
drop policy if exists "nbaGamePredictions read" on public."nbaGamePredictions";
create policy "nbaGamePredictions read" on public."nbaGamePredictions" for select to authenticated using (true);
drop policy if exists "nbaPlayerProps read" on public."nbaPlayerProps";
create policy "nbaPlayerProps read" on public."nbaPlayerProps" for select to authenticated using (true);
drop policy if exists "nbaTeamRatings read" on public."nbaTeamRatings";
create policy "nbaTeamRatings read" on public."nbaTeamRatings" for select to authenticated using (true);
drop policy if exists "nbaModelRuns read" on public."nbaModelRuns";
create policy "nbaModelRuns read" on public."nbaModelRuns" for select to authenticated using (true);
