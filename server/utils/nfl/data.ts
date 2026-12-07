import { existsSync } from "node:fs";
import { loadCsv, readCsv, num, flag } from "./csv";

// Loaders for the public nflverse data releases (github.com/nflverse).
// Everything the NFL model needs comes from here except live odds (The Odds
// API) and kickoff forecasts (OpenWeather):
//   - schedule/games.csv  → slate, rest days, roof/surface, projected QBs,
//                            closing lines (used as a market fallback)
//   - play_by_play        → EPA, success rate, drive outcomes, red-zone and
//                            goal-line usage, expected TDs
//   - stats_player_week   → names, positions, headshots, actual TDs (eval)
//   - stats_team_week     → prior-season team baselines
//   - injuries            → weekly game status (Out/Doubtful/Questionable)
//   - snap_counts         → snap-share trends for players and defenders
//
// Set NFL_DATA_DIR to a folder of already-downloaded files to run offline
// (the backtest does this). Files are matched by their release file name.

const RELEASES = "https://github.com/nflverse/nflverse-data/releases/download";
const SCHEDULE_URL = "https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv";

function source(url: string): string {
  const dir = process.env.NFL_DATA_DIR;
  if (dir) {
    const local = `${dir}/${url.split("/").pop()}`;
    if (existsSync(local)) return local;
  }
  return url;
}

// ---------- Schedule ----------

export type NflScheduleGame = {
  gameId: string;
  season: number;
  gameType: string; // REG, WC, DIV, CON, SB
  week: number;
  gameday: string; // YYYY-MM-DD (Eastern)
  gametime: string | null; // HH:MM Eastern
  weekday: string | null;
  awayTeam: string;
  homeTeam: string;
  awayScore: number | null;
  homeScore: number | null;
  location: "Home" | "Neutral";
  awayRest: number | null;
  homeRest: number | null;
  awayMoneyline: number | null;
  homeMoneyline: number | null;
  spreadLine: number | null; // + = home favored
  homeSpreadOdds: number | null;
  awaySpreadOdds: number | null;
  totalLine: number | null;
  overOdds: number | null;
  underOdds: number | null;
  divGame: boolean;
  roof: string | null;
  surface: string | null;
  temp: number | null;
  wind: number | null;
  awayQbId: string | null;
  homeQbId: string | null;
  awayQbName: string | null;
  homeQbName: string | null;
  awayCoach: string | null;
  homeCoach: string | null;
  stadium: string | null;
  stadiumId: string | null;
  espnId: string | null;
};

export async function loadSchedule(seasons: number[]): Promise<NflScheduleGame[]> {
  const wanted = new Set(seasons.map(String));
  const rows = await loadCsv(source(SCHEDULE_URL), undefined, (r) => wanted.has(r.season!));
  return rows.map((r) => ({
    gameId: r.game_id!,
    season: Number(r.season),
    gameType: r.game_type!,
    week: Number(r.week),
    gameday: r.gameday!,
    gametime: r.gametime || null,
    weekday: r.weekday || null,
    awayTeam: r.away_team!,
    homeTeam: r.home_team!,
    awayScore: num(r.away_score),
    homeScore: num(r.home_score),
    location: r.location === "Neutral" ? "Neutral" : "Home",
    awayRest: num(r.away_rest),
    homeRest: num(r.home_rest),
    awayMoneyline: num(r.away_moneyline),
    homeMoneyline: num(r.home_moneyline),
    spreadLine: num(r.spread_line),
    homeSpreadOdds: num(r.home_spread_odds),
    awaySpreadOdds: num(r.away_spread_odds),
    totalLine: num(r.total_line),
    overOdds: num(r.over_odds),
    underOdds: num(r.under_odds),
    divGame: r.div_game === "1",
    roof: r.roof || null,
    surface: r.surface || null,
    temp: num(r.temp),
    wind: num(r.wind),
    awayQbId: r.away_qb_id || null,
    homeQbId: r.home_qb_id || null,
    awayQbName: r.away_qb_name || null,
    homeQbName: r.home_qb_name || null,
    awayCoach: r.away_coach || null,
    homeCoach: r.home_coach || null,
    stadium: r.stadium || null,
    stadiumId: r.stadium_id || null,
    espnId: r.espn || null,
  }));
}

// ---------- Play-by-play ----------

export type NflPlay = {
  gameId: string;
  season: number;
  week: number;
  seasonType: string;
  homeTeam: string;
  posteam: string;
  defteam: string;
  playType: string;
  yardline100: number | null;
  down: number | null;
  ydstogo: number | null;
  qtr: number;
  halfSec: number | null;
  scoreDiff: number | null;
  wp: number | null;
  epa: number | null;
  success: boolean;
  pass: boolean;
  rush: boolean;
  qbDropback: boolean;
  qbScramble: boolean;
  qbKneel: boolean;
  qbSpike: boolean;
  sack: boolean;
  interception: boolean;
  fumbleLost: boolean;
  touchdown: boolean;
  passTd: boolean;
  rushTd: boolean;
  tdTeam: string | null;
  tdPlayerId: string | null;
  passerId: string | null;
  rusherId: string | null;
  receiverId: string | null;
  airYards: number | null;
  yardsGained: number | null;
  passOe: number | null;
  cpoe: number | null;
  thirdConv: boolean;
  thirdFail: boolean;
  twoPoint: boolean;
  fixedDrive: number | null;
  fixedDriveResult: string | null;
};

const PBP_COLUMNS = [
  "game_id", "season", "week", "season_type", "home_team", "posteam", "defteam",
  "play_type", "yardline_100", "down", "ydstogo", "qtr", "half_seconds_remaining",
  "score_differential", "wp", "epa", "success", "pass", "rush", "qb_dropback",
  "qb_scramble", "qb_kneel", "qb_spike", "sack", "interception", "fumble_lost",
  "touchdown", "pass_touchdown", "rush_touchdown", "td_team", "td_player_id",
  "passer_player_id", "rusher_player_id", "receiver_player_id", "air_yards",
  "yards_gained", "pass_oe", "cpoe", "third_down_converted", "third_down_failed",
  "two_point_attempt", "fixed_drive", "fixed_drive_result",
] as const;

export async function loadPlayByPlay(season: number): Promise<NflPlay[]> {
  const plays: NflPlay[] = [];
  for await (const r of readCsv(source(`${RELEASES}/pbp/play_by_play_${season}.csv.gz`), PBP_COLUMNS)) {
    if (!r.posteam) continue;
    plays.push({
      gameId: r.game_id!,
      season: Number(r.season),
      week: Number(r.week),
      seasonType: r.season_type!,
      homeTeam: r.home_team!,
      posteam: r.posteam,
      defteam: r.defteam!,
      playType: r.play_type ?? "",
      yardline100: num(r.yardline_100),
      down: num(r.down),
      ydstogo: num(r.ydstogo),
      qtr: Number(r.qtr) || 0,
      halfSec: num(r.half_seconds_remaining),
      scoreDiff: num(r.score_differential),
      wp: num(r.wp),
      epa: num(r.epa),
      success: flag(r.success),
      pass: flag(r.pass),
      rush: flag(r.rush),
      qbDropback: flag(r.qb_dropback),
      qbScramble: flag(r.qb_scramble),
      qbKneel: flag(r.qb_kneel),
      qbSpike: flag(r.qb_spike),
      sack: flag(r.sack),
      interception: flag(r.interception),
      fumbleLost: flag(r.fumble_lost),
      touchdown: flag(r.touchdown),
      passTd: flag(r.pass_touchdown),
      rushTd: flag(r.rush_touchdown),
      tdTeam: r.td_team || null,
      tdPlayerId: r.td_player_id || null,
      passerId: r.passer_player_id || null,
      rusherId: r.rusher_player_id || null,
      receiverId: r.receiver_player_id || null,
      airYards: num(r.air_yards),
      yardsGained: num(r.yards_gained),
      passOe: num(r.pass_oe),
      cpoe: num(r.cpoe),
      thirdConv: flag(r.third_down_converted),
      thirdFail: flag(r.third_down_failed),
      twoPoint: flag(r.two_point_attempt),
      fixedDrive: num(r.fixed_drive),
      fixedDriveResult: r.fixed_drive_result || null,
    });
  }
  return plays;
}

// ---------- Weekly player stats ----------

export type NflPlayerWeek = {
  playerId: string;
  name: string;
  position: string;
  headshot: string | null;
  season: number;
  week: number;
  seasonType: string;
  gameId: string;
  team: string;
  opponent: string;
  carries: number;
  rushingTds: number;
  targets: number;
  receptions: number;
  receivingTds: number;
  attempts: number;
  sacks: number;
  passingEpa: number;
  passingTds: number;
  specialTeamsTds: number;
  fumbleRecoveryTds: number;
  rushingYards: number;
  receivingYards: number;
};

const PLAYER_WEEK_COLUMNS = [
  "player_id", "player_display_name", "position", "headshot_url", "season", "week",
  "season_type", "game_id", "team", "opponent_team", "carries", "rushing_tds",
  "targets", "receptions", "receiving_tds", "attempts", "sacks_suffered", "passing_epa", "passing_tds",
  "special_teams_tds", "fumble_recovery_tds", "rushing_yards", "receiving_yards",
] as const;

export async function loadPlayerWeeks(season: number): Promise<NflPlayerWeek[]> {
  const rows = await loadCsv(source(`${RELEASES}/stats_player/stats_player_week_${season}.csv`), PLAYER_WEEK_COLUMNS);
  return rows.map((r) => ({
    playerId: r.player_id!,
    name: r.player_display_name!,
    position: r.position!,
    headshot: r.headshot_url || null,
    season: Number(r.season),
    week: Number(r.week),
    seasonType: r.season_type!,
    gameId: r.game_id!,
    team: r.team!,
    opponent: r.opponent_team!,
    carries: num(r.carries) ?? 0,
    rushingTds: num(r.rushing_tds) ?? 0,
    targets: num(r.targets) ?? 0,
    receptions: num(r.receptions) ?? 0,
    receivingTds: num(r.receiving_tds) ?? 0,
    attempts: num(r.attempts) ?? 0,
    sacks: num(r.sacks_suffered) ?? 0,
    passingEpa: num(r.passing_epa) ?? 0,
    passingTds: num(r.passing_tds) ?? 0,
    specialTeamsTds: num(r.special_teams_tds) ?? 0,
    fumbleRecoveryTds: num(r.fumble_recovery_tds) ?? 0,
    rushingYards: num(r.rushing_yards) ?? 0,
    receivingYards: num(r.receiving_yards) ?? 0,
  }));
}

// ---------- Weekly team stats (prior-season baselines) ----------

export type NflTeamWeek = {
  season: number;
  week: number;
  team: string;
  opponent: string;
  seasonType: string;
  plays: number;
  epa: number;
  passingTds: number;
  rushingTds: number;
  fgMade: number;
  turnovers: number;
};

export async function loadTeamWeeks(season: number): Promise<NflTeamWeek[]> {
  const rows = await loadCsv(source(`${RELEASES}/stats_team/stats_team_week_${season}.csv`));
  return rows.map((r) => {
    const att = num(r.attempts) ?? 0;
    const sacks = num(r.sacks_suffered) ?? 0;
    const carries = num(r.carries) ?? 0;
    return {
      season: Number(r.season),
      week: Number(r.week),
      team: r.team!,
      opponent: r.opponent_team!,
      seasonType: r.season_type!,
      plays: att + sacks + carries,
      epa: (num(r.passing_epa) ?? 0) + (num(r.rushing_epa) ?? 0),
      passingTds: num(r.passing_tds) ?? 0,
      rushingTds: num(r.rushing_tds) ?? 0,
      fgMade: num(r.fg_made) ?? 0,
      turnovers: (num(r.passing_interceptions) ?? 0) + (num(r.fumbles_lost_total) ?? 0),
    };
  });
}

// ---------- Injuries ----------

export type NflInjury = {
  season: number;
  week: number;
  team: string;
  playerId: string;
  name: string;
  position: string;
  status: string | null; // Out, Doubtful, Questionable, null
  injury: string | null;
  practice: string | null;
};

export async function loadInjuries(season: number): Promise<NflInjury[]> {
  let rows;
  try {
    rows = await loadCsv(source(`${RELEASES}/injuries/injuries_${season}.csv`));
  } catch {
    return [];
  }
  return rows.map((r) => ({
    season: Number(r.season),
    week: Number(r.week),
    team: r.team!,
    playerId: r.gsis_id!,
    name: r.full_name!,
    position: r.position!,
    status: r.report_status || null,
    injury: r.report_primary_injury || r.practice_primary_injury || null,
    practice: r.practice_status || null,
  }));
}

// ---------- Snap counts ----------

export type NflSnap = {
  season: number;
  week: number;
  gameId: string;
  team: string;
  player: string;
  position: string;
  offensePct: number;
  defensePct: number;
};

export async function loadSnapCounts(season: number): Promise<NflSnap[]> {
  let rows;
  try {
    rows = await loadCsv(source(`${RELEASES}/snap_counts/snap_counts_${season}.csv`));
  } catch {
    return [];
  }
  return rows.map((r) => ({
    season: Number(r.season),
    week: Number(r.week),
    gameId: r.game_id!,
    team: r.team!,
    player: r.player!,
    position: r.position!,
    offensePct: num(r.offense_pct) ?? 0,
    defensePct: num(r.defense_pct) ?? 0,
  }));
}

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[.'’]/g, "")
    .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, "")
    .replace(/[^a-z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
