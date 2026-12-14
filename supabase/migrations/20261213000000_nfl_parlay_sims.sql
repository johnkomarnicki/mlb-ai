-- NFL parlay builder: per-simulation TD flags for each game's likeliest
-- scorers (joint parlay odds), kept in their own table so the regular game
-- list doesn't download them; plus the market team-total anchor per game.
create table if not exists public."nflParlaySims" (
  "gameId" text primary key,
  "season" integer not null,
  "week" integer not null,
  "n" integer not null,                 -- simulated games
  "players" jsonb not null,             -- [{ playerId, name, team, scale, bits (base64, 1 bit per sim) }]
  "updatedAt" timestamptz not null default now()
);
create index if not exists "nflParlaySims_week_idx" on public."nflParlaySims" ("season", "week");
alter table public."nflParlaySims" enable row level security;
drop policy if exists "nflParlaySims read" on public."nflParlaySims";
create policy "nflParlaySims read" on public."nflParlaySims" for select to authenticated using (true);

alter table public."nflGamePredictions"
  add column if not exists "teamTotalAnchor" jsonb;
