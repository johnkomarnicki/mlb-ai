-- Men's college basketball simulation model (separate from the older
-- screenshot-based "cbbGamePredictions" table).

create table if not exists public."cbbSimGames" (
  "gameId" bigint primary key,            -- ESPN game id
  "season" integer not null,              -- 2027 = 2026-27
  "gameDate" date not null,               -- Eastern date
  "startTime" timestamptz,
  "neutral" boolean not null default false,
  "conferenceGame" boolean not null default false,
  "notes" text,
  "venue" text,
  "venueCity" text,

  "homeId" integer not null,
  "homeName" text not null,
  "homeShort" text,
  "homeAbbr" text,
  "homeLogo" text,
  "homeApRank" integer,
  "awayId" integer not null,
  "awayName" text not null,
  "awayShort" text,
  "awayAbbr" text,
  "awayLogo" text,
  "awayApRank" integer,

  -- simulation (10,000 runs)
  "projHomeScore" double precision not null,
  "projAwayScore" double precision not null,
  "projSpread" double precision not null,     -- home margin (+ = home wins by)
  "projTotal" double precision not null,
  "possessions" double precision,
  "homeWinProb" double precision not null,
  "projectedWinner" text,
  "projectedWinnerProb" double precision,
  "otProb" double precision,
  "homeBy10Prob" double precision,
  "awayBy10Prob" double precision,
  "marginLow" integer,                        -- 10th / 90th percentile home margin
  "marginHigh" integer,
  "totalLow" integer,
  "totalHigh" integer,

  -- team ratings at prediction time
  "homeAdjO" double precision, "homeAdjD" double precision, "homeAdjEM" double precision, "homeTempo" double precision, "homeModelRank" integer, "homeRecord" text,
  "awayAdjO" double precision, "awayAdjD" double precision, "awayAdjEM" double precision, "awayTempo" double precision, "awayModelRank" integer, "awayRecord" text,

  -- market (The Odds API consensus)
  "marketSpread" double precision,            -- home line (-7.5 = home favored)
  "marketTotal" double precision,
  "homeMl" integer,
  "awayMl" integer,
  "marketHomeWinProb" double precision,
  "homeCoverProb" double precision,
  "overProb" double precision,

  "factors" jsonb,
  "modelVersion" text,

  -- grading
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
create index if not exists "cbbSimGames_gameDate_idx" on public."cbbSimGames" ("gameDate");

create table if not exists public."cbbTeamRatings" (
  "season" integer not null,
  "teamId" integer not null,
  "teamName" text not null,
  "shortName" text,
  "abbr" text,
  "logo" text,
  "adjO" double precision not null,           -- points scored per 100 possessions vs average D
  "adjD" double precision not null,           -- points allowed per 100 vs average O (lower is better)
  "adjEM" double precision not null,          -- adjO - adjD
  "tempo" double precision not null,          -- possessions per 40 minutes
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

create table if not exists public."cbbModelRuns" (
  "id" bigint generated always as identity primary key,
  "season" integer,
  "gameDate" date,
  "status" text not null default 'running',
  "summary" jsonb,
  "error" text,
  "startedAt" timestamptz not null default now(),
  "finishedAt" timestamptz
);

alter table public."cbbSimGames" enable row level security;
alter table public."cbbTeamRatings" enable row level security;
alter table public."cbbModelRuns" enable row level security;

drop policy if exists "cbbSimGames read" on public."cbbSimGames";
create policy "cbbSimGames read" on public."cbbSimGames" for select to authenticated using (true);
drop policy if exists "cbbTeamRatings read" on public."cbbTeamRatings";
create policy "cbbTeamRatings read" on public."cbbTeamRatings" for select to authenticated using (true);
drop policy if exists "cbbModelRuns read" on public."cbbModelRuns";
create policy "cbbModelRuns read" on public."cbbModelRuns" for select to authenticated using (true);
