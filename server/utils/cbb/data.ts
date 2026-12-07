import { DateTime } from "luxon";
import { readCsv, num } from "../nfl/csv";

// Men's college basketball data from sportsdataverse (hoopR), which republishes
// ESPN box scores and schedules as GitHub release files once a day (~7 AM ET).
// Seasons are named by the year they end: 2027 = the 2026-27 season.

const RELEASES = "https://github.com/sportsdataverse/sportsdataverse-data/releases/download";
const LOCAL = process.env.CBB_DATA_DIR; // offline runs: a folder holding the same file names

function source(tag: string, file: string) {
  return LOCAL ? `${LOCAL}/${file}` : `${RELEASES}/${tag}/${file}`;
}

export function cbbSeasonFor(date: DateTime): number {
  const et = date.setZone("America/New_York");
  return et.month >= 7 ? et.year + 1 : et.year;
}

export type CbbTeamInfo = {
  id: number;
  name: string; // "Duke Blue Devils"
  short: string; // "Duke"
  abbr: string; // "DUKE"
  logo: string | null;
};

export type CbbScheduleGame = {
  gameId: number;
  season: number;
  startUtc: DateTime;
  dateEt: string; // YYYY-MM-DD in Eastern time
  status: string; // STATUS_SCHEDULED / STATUS_FINAL / ...
  periods: number;
  neutral: boolean;
  conferenceGame: boolean;
  notes: string | null;
  venue: string | null;
  venueCity: string | null;
  home: CbbTeamInfo;
  away: CbbTeamInfo;
  homeRank: number | null;
  awayRank: number | null;
  homeScore: number | null;
  awayScore: number | null;
};

export type CbbBoxGame = {
  gameId: number;
  date: string; // YYYY-MM-DD (game date)
  home: number;
  away: number;
  hs: number;
  as: number;
  poss: number; // actual possessions, incl. overtime
  poss40: number; // scaled to 40 minutes, for pace
  neutral: boolean;
  a3h: number;
  m3h: number;
  a3a: number;
  m3a: number;
};

const SCHEDULE_COLS = [
  "game_id", "season", "date", "status_type_name", "status_period", "neutral_site", "conference_competition",
  "notes_headline", "venue_full_name", "venue_address_city", "venue_address_state",
  "home_id", "home_display_name", "home_short_display_name", "home_abbreviation", "home_logo", "home_current_rank", "home_score",
  "away_id", "away_display_name", "away_short_display_name", "away_abbreviation", "away_logo", "away_current_rank", "away_score",
] as const;

const rank = (v: string | undefined) => {
  const n = num(v ?? "");
  return n != null && n >= 1 && n <= 25 ? n : null;
};
const flagOf = (v: string | undefined) => (v ?? "").toLowerCase() === "true";

export async function loadCbbSchedule(season: number): Promise<CbbScheduleGame[]> {
  const out: CbbScheduleGame[] = [];
  for await (const r of readCsv(source("espn_mens_college_basketball_schedules", `mbb_schedule_${season}.csv`), SCHEDULE_COLS)) {
    const gameId = num(r.game_id);
    const homeId = num(r.home_id);
    const awayId = num(r.away_id);
    if (gameId == null || homeId == null || awayId == null || !r.date) continue;
    const startUtc = DateTime.fromISO(r.date, { zone: "utc" });
    if (!startUtc.isValid) continue;
    out.push({
      gameId,
      season,
      startUtc,
      dateEt: startUtc.setZone("America/New_York").toISODate()!,
      status: r.status_type_name,
      periods: Math.max(2, num(r.status_period) ?? 2),
      neutral: flagOf(r.neutral_site),
      conferenceGame: flagOf(r.conference_competition),
      notes: r.notes_headline || null,
      venue: r.venue_full_name || null,
      venueCity: [r.venue_address_city, r.venue_address_state].filter(Boolean).join(", ") || null,
      home: { id: homeId, name: r.home_display_name, short: r.home_short_display_name || r.home_display_name, abbr: r.home_abbreviation, logo: r.home_logo || null },
      away: { id: awayId, name: r.away_display_name, short: r.away_short_display_name || r.away_display_name, abbr: r.away_abbreviation, logo: r.away_logo || null },
      homeRank: rank(r.home_current_rank),
      awayRank: rank(r.away_current_rank),
      homeScore: num(r.home_score),
      awayScore: num(r.away_score),
    });
  }
  return out;
}

const BOX_COLS = [
  "game_id", "season_type", "game_date", "team_id", "team_home_away", "team_score",
  "field_goals_attempted", "offensive_rebounds", "total_turnovers", "free_throws_attempted",
  "three_point_field_goals_attempted", "three_point_field_goals_made",
] as const;

type Side = { team: number; score: number; fga: number; orb: number; tov: number; fta: number; a3: number; m3: number };

/** Completed games with box scores, one row per game, joined to the schedule
 * for the neutral-site flag and overtime count. */
export async function loadCbbBoxGames(season: number, schedule: CbbScheduleGame[]): Promise<CbbBoxGame[]> {
  const sched = new Map(schedule.map((g) => [g.gameId, g]));
  const sides = new Map<number, { date: string; home?: Side; away?: Side }>();
  for await (const r of readCsv(source("espn_mens_college_basketball_team_boxscores", `team_box_${season}.csv`), BOX_COLS)) {
    if (r.season_type === "1") continue; // exhibitions
    const gameId = num(r.game_id);
    const team = num(r.team_id);
    const score = num(r.team_score);
    if (gameId == null || team == null || score == null) continue;
    const side: Side = {
      team,
      score,
      fga: num(r.field_goals_attempted) ?? 0,
      orb: num(r.offensive_rebounds) ?? 0,
      tov: num(r.total_turnovers) ?? 0,
      fta: num(r.free_throws_attempted) ?? 0,
      a3: num(r.three_point_field_goals_attempted) ?? 0,
      m3: num(r.three_point_field_goals_made) ?? 0,
    };
    const entry = sides.get(gameId) ?? { date: r.game_date };
    if (r.team_home_away === "home") entry.home = side;
    else if (r.team_home_away === "away") entry.away = side;
    sides.set(gameId, entry);
  }
  const out: CbbBoxGame[] = [];
  for (const [gameId, e] of sides) {
    if (!e.home || !e.away) continue;
    const possH = e.home.fga - e.home.orb + e.home.tov + 0.475 * e.home.fta;
    const possA = e.away.fga - e.away.orb + e.away.tov + 0.475 * e.away.fta;
    const poss = (possH + possA) / 2;
    if (!(poss > 40)) continue;
    const s = sched.get(gameId);
    const minutes = 40 + 5 * ((s?.periods ?? 2) - 2);
    out.push({
      gameId,
      date: e.date,
      home: e.home.team,
      away: e.away.team,
      hs: e.home.score,
      as: e.away.score,
      poss,
      poss40: (poss * 40) / minutes,
      neutral: s?.neutral ?? false,
      a3h: e.home.a3,
      m3h: e.home.m3,
      a3a: e.away.a3,
      m3a: e.away.m3,
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
