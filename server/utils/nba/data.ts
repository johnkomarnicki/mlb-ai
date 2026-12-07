import { DateTime } from "luxon";
import { readCsv, num } from "../nfl/csv";

// NBA data from sportsdataverse (hoopR): ESPN team/player box scores and the
// schedule, republished daily (~7 AM ET) as GitHub release files.
// Seasons are named by the year they end: 2027 = 2026-27.

const RELEASES = "https://github.com/sportsdataverse/sportsdataverse-data/releases/download";
const LOCAL = process.env.NBA_DATA_DIR;
const src = (tag: string, file: string) => (LOCAL ? `${LOCAL}/${file}` : `${RELEASES}/${tag}/${file}`);

export function nbaSeasonFor(date: DateTime): number {
  const et = date.setZone("America/New_York");
  return et.month >= 8 ? et.year + 1 : et.year;
}

export type NbaTeamInfo = { id: number; name: string; short: string; abbr: string; logo: string | null };

export type NbaScheduleGame = {
  gameId: number;
  season: number;
  seasonType: number;
  startUtc: DateTime;
  dateEt: string;
  status: string;
  periods: number;
  neutral: boolean;
  notes: string | null;
  venue: string | null;
  venueCity: string | null;
  home: NbaTeamInfo;
  away: NbaTeamInfo;
  homeRecord: string | null;
  awayRecord: string | null;
  homeScore: number | null;
  awayScore: number | null;
};

export type NbaTeamGame = {
  gameId: number;
  date: string;
  home: number;
  away: number;
  hs: number;
  as: number;
  poss: number;
  poss48: number;
  minutes: number; // 48 + 5 per OT
  neutral: boolean;
  rebH: number;
  rebA: number;
  astH: number;
  astA: number;
};

export type NbaPlayerGame = {
  gameId: number;
  date: string;
  athleteId: number;
  name: string;
  teamId: number;
  oppId: number;
  home: boolean;
  minutes: number;
  points: number;
  rebounds: number;
  assists: number;
  gmsc: number;
  headshot: string | null;
  position: string | null;
  teamAbbr: string | null;
};

const SCHEDULE_COLS = [
  "game_id", "date", "season_type", "status_type_name", "status_period", "neutral_site", "notes_headline",
  "venue_full_name", "venue_address_city", "venue_address_state",
  "home_id", "home_display_name", "home_short_display_name", "home_abbreviation", "home_logo", "home_score", "home_records",
  "away_id", "away_display_name", "away_short_display_name", "away_abbreviation", "away_logo", "away_score", "away_records",
] as const;

function record(raw: string | undefined): string | null {
  // e.g. "[{'name': 'overall', ..., 'summary': '12-8'} ...]"
  const m = /'summary':\s*'(\d+-\d+)'/.exec(raw ?? "");
  return m ? m[1]! : null;
}

export async function loadNbaSchedule(season: number): Promise<NbaScheduleGame[]> {
  const out: NbaScheduleGame[] = [];
  for await (const r of readCsv(src("espn_nba_schedules", `nba_schedule_${season}.csv`), SCHEDULE_COLS)) {
    const gameId = num(r.game_id), homeId = num(r.home_id), awayId = num(r.away_id);
    if (gameId == null || homeId == null || awayId == null || !r.date) continue;
    const startUtc = DateTime.fromISO(r.date, { zone: "utc" });
    if (!startUtc.isValid) continue;
    out.push({
      gameId, season, seasonType: num(r.season_type) ?? 2, startUtc,
      dateEt: startUtc.setZone("America/New_York").toISODate()!,
      status: r.status_type_name,
      periods: Math.max(4, num(r.status_period) ?? 4),
      neutral: (r.neutral_site ?? "").toLowerCase() === "true",
      notes: r.notes_headline || null,
      venue: r.venue_full_name || null,
      venueCity: [r.venue_address_city, r.venue_address_state].filter(Boolean).join(", ") || null,
      home: { id: homeId, name: r.home_display_name, short: r.home_short_display_name || r.home_display_name, abbr: r.home_abbreviation, logo: r.home_logo || null },
      away: { id: awayId, name: r.away_display_name, short: r.away_short_display_name || r.away_display_name, abbr: r.away_abbreviation, logo: r.away_logo || null },
      homeRecord: record(r.home_records),
      awayRecord: record(r.away_records),
      homeScore: num(r.home_score),
      awayScore: num(r.away_score),
    });
  }
  return out;
}

const TEAM_COLS = ["game_id", "season_type", "game_date", "team_id", "team_home_away", "team_score", "field_goals_attempted",
  "offensive_rebounds", "total_turnovers", "free_throws_attempted", "total_rebounds", "assists"] as const;

/** Regular-season and playoff games with box scores (one row per game). */
export async function loadNbaTeamGames(season: number, schedule: NbaScheduleGame[]): Promise<NbaTeamGame[]> {
  const sched = new Map(schedule.map((g) => [g.gameId, g]));
  type Side = { team: number; score: number; poss: number; reb: number; ast: number };
  const byGame = new Map<number, { date: string; h?: Side; a?: Side }>();
  for await (const r of readCsv(src("espn_nba_team_boxscores", `team_box_${season}.csv`), TEAM_COLS)) {
    if (r.season_type !== "2" && r.season_type !== "3") continue;
    const gameId = num(r.game_id), team = num(r.team_id), score = num(r.team_score);
    if (gameId == null || team == null || score == null) continue;
    const side: Side = {
      team, score,
      poss: (num(r.field_goals_attempted) ?? 0) - (num(r.offensive_rebounds) ?? 0) + (num(r.total_turnovers) ?? 0) + 0.44 * (num(r.free_throws_attempted) ?? 0),
      reb: num(r.total_rebounds) ?? 0,
      ast: num(r.assists) ?? 0,
    };
    const e = byGame.get(gameId) ?? { date: r.game_date };
    if (r.team_home_away === "home") e.h = side; else if (r.team_home_away === "away") e.a = side;
    byGame.set(gameId, e);
  }
  const out: NbaTeamGame[] = [];
  for (const [gameId, e] of byGame) {
    if (!e.h || !e.a) continue;
    const s = sched.get(gameId);
    const minutes = 48 + 5 * ((s?.periods ?? 4) - 4);
    const poss = (e.h.poss + e.a.poss) / 2;
    const poss48 = (poss * 48) / minutes;
    if (!(poss48 > 80 && poss48 < 125)) continue;
    out.push({ gameId, date: e.date, home: e.h.team, away: e.a.team, hs: e.h.score, as: e.a.score, poss, poss48, minutes,
      neutral: s?.neutral ?? false, rebH: e.h.reb, rebA: e.a.reb, astH: e.h.ast, astA: e.a.ast });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.gameId - b.gameId));
}

const PLAYER_COLS = ["game_id", "season_type", "game_date", "athlete_id", "athlete_display_name", "team_id", "opponent_team_id",
  "home_away", "minutes", "points", "rebounds", "assists", "field_goals_made", "field_goals_attempted", "free_throws_made",
  "free_throws_attempted", "offensive_rebounds", "defensive_rebounds", "steals", "blocks", "fouls", "turnovers",
  "did_not_play", "athlete_headshot_href", "athlete_position_abbreviation", "team_abbreviation"] as const;

/** Every player appearance with minutes > 0 (regular season + playoffs). */
export async function loadNbaPlayerGames(season: number): Promise<NbaPlayerGame[]> {
  const out: NbaPlayerGame[] = [];
  for await (const r of readCsv(src("espn_nba_player_boxscores", `player_box_${season}.csv`), PLAYER_COLS)) {
    if (r.season_type !== "2" && r.season_type !== "3") continue;
    if ((r.did_not_play ?? "").toUpperCase() === "TRUE") continue;
    const minutes = num(r.minutes) ?? 0;
    if (!(minutes > 0)) continue;
    const n = (k: string) => num((r as any)[k]) ?? 0;
    const gmsc = n("points") + 0.4 * n("field_goals_made") - 0.7 * n("field_goals_attempted") - 0.4 * (n("free_throws_attempted") - n("free_throws_made"))
      + 0.7 * n("offensive_rebounds") + 0.3 * n("defensive_rebounds") + n("steals") + 0.7 * n("assists") + 0.7 * n("blocks") - 0.4 * n("fouls") - n("turnovers");
    out.push({
      gameId: n("game_id"), date: r.game_date, athleteId: n("athlete_id"), name: r.athlete_display_name,
      teamId: n("team_id"), oppId: n("opponent_team_id"), home: r.home_away === "home",
      minutes, points: n("points"), rebounds: n("rebounds"), assists: n("assists"), gmsc,
      headshot: r.athlete_headshot_href || null, position: r.athlete_position_abbreviation || null, teamAbbr: r.team_abbreviation || null,
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.gameId - b.gameId));
}
