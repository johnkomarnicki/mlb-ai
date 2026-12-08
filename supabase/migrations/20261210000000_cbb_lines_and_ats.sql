-- Betting lines for finished college games (ESPN / DraftKings, or the Odds API
-- consensus captured when we predicted the game), and ATS / over-under records
-- on the team ratings table.

create table if not exists public."cbbGameLines" (
  "gameId" bigint primary key,
  "season" integer not null,
  "gameDate" date,
  "homeId" integer,
  "awayId" integer,
  "spread" double precision,          -- home line (-7.5 = home favored)
  "total" double precision,
  "source" text not null,             -- espn | odds-api
  "espnChecked" boolean not null default false,
  "updatedAt" timestamptz not null default now()
);
create index if not exists "cbbGameLines_season_idx" on public."cbbGameLines" ("season");
alter table public."cbbGameLines" enable row level security;
drop policy if exists "cbbGameLines read" on public."cbbGameLines";
create policy "cbbGameLines read" on public."cbbGameLines" for select to authenticated using (true);

alter table public."cbbTeamRatings"
  add column if not exists "atsWins" integer,
  add column if not exists "atsLosses" integer,
  add column if not exists "atsPushes" integer,
  add column if not exists "atsFavWins" integer,
  add column if not exists "atsFavLosses" integer,
  add column if not exists "atsDogWins" integer,
  add column if not exists "atsDogLosses" integer,
  add column if not exists "atsHomeWins" integer,
  add column if not exists "atsHomeLosses" integer,
  add column if not exists "atsAwayWins" integer,
  add column if not exists "atsAwayLosses" integer,
  add column if not exists "atsLast10" text,
  add column if not exists "avgCoverMargin" double precision,
  add column if not exists "overs" integer,
  add column if not exists "unders" integer,
  add column if not exists "totalPushes" integer;
