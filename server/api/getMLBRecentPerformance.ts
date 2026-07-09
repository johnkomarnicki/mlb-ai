import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import { exponentialMean } from "../utils/mlbStatsHelpers";
import { fetchTeamSplits } from "../utils/fetchTeamSplits";

// Aggregates recent per-game team and pitcher stats into a single row per
// team using an exponentially weighted mean. The most recent game gets full
// weight; previous games decay so a hot-or-cold trend over the past week
// dominates the average rather than a flat 14-game smear.

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);

  const { data: teamStatsRaw } = await client
    .from("teamStats")
    .select("*")
    .order("gameDate", { ascending: false })
    .limit(1000);

  if (!teamStatsRaw) return { error: "No team stats found" };

  const groupedTeams = groupRecentTeamStats(teamStatsRaw, 14);

  const { data: pitcherStatsRaw } = await client
    .from("pitcherStats")
    .select("*")
    .eq("isStarter", true)
    .order("gameDate", { ascending: false })
    .limit(1000);

  if (!pitcherStatsRaw) return { error: "No pitcher stats found" };

  const groupedPitchers = groupRecentPitcherStats(pitcherStatsRaw, 5);

  // Season-level handedness splits for each team are fetched in parallel
  // (~30 teams). Splits change slowly across a season — daily refresh is fine.
  const teamSplits = await Promise.all(
    groupedTeams.map(async (t) => ({
      teamId: t.teamId,
      splits: await fetchTeamSplits(t.teamId),
    }))
  );
  const splitsById = new Map(teamSplits.map((s) => [s.teamId, s.splits]));

  const merged = groupedTeams.map((team) => {
    const pitcher = groupedPitchers.find((p) => p.teamId === team.teamId) || {};
    const splits = splitsById.get(team.teamId);
    return {
      ...team,
      ...pitcher,
      opsVsLhp: splits?.vsLhp.ops ?? null,
      opsVsRhp: splits?.vsRhp.ops ?? null,
      kPctVsLhp: splits?.vsLhp.kPct ?? null,
      kPctVsRhp: splits?.vsRhp.kPct ?? null,
      bbPctVsLhp: splits?.vsLhp.bbPct ?? null,
      bbPctVsRhp: splits?.vsRhp.bbPct ?? null,
      createdAt: DateTime.now().toUTC().toISO(),
    };
  });

  const { error } = await client
    .from("recentTeamPerformance")
    .upsert(merged, { onConflict: "teamId" });

  // Home/away splits are a separate normalized table (one row per team per
  // split) rather than extra wide columns here, so the split identity lives
  // in the `split` column instead of a name prefix — avoids colliding with
  // the existing `homeRunsPerGame` (home run stat, unrelated to home games).
  const homeAwaySplits = [
    ...groupTeamStatsBy(teamStatsRaw, 14, (row) => row.isHome === true, "home"),
    ...groupTeamStatsBy(teamStatsRaw, 14, (row) => row.isHome === false, "away"),
  ];

  const { error: splitsError } = await client
    .from("teamHomeAwaySplits")
    .upsert(homeAwaySplits, { onConflict: "teamId,split" });

  // isDayGame lives on `games`, not `teamStats`, so day/night is looked up
  // per gameId rather than filtered on a column already in teamStatsRaw.
  const gameIds = [...new Set(teamStatsRaw.map((r: any) => r.gameId))];
  const { data: gamesForSplits } = await client
    .from("games")
    .select("gameId, isDayGame")
    .in("gameId", gameIds);

  const dayNightByGameId = new Map<number, boolean | null>(
    (gamesForSplits || []).map((g) => [g.gameId!, g.isDayGame])
  );

  const dayNightSplits = [
    ...groupTeamStatsBy(teamStatsRaw, 14, (row) => dayNightByGameId.get(row.gameId) === true, "day"),
    ...groupTeamStatsBy(teamStatsRaw, 14, (row) => dayNightByGameId.get(row.gameId) === false, "night"),
  ];

  const { error: dayNightError } = await client
    .from("teamDayNightSplits")
    .upsert(dayNightSplits, { onConflict: "teamId,split" });

  return {
    success: !error && !splitsError && !dayNightError,
    error: error || splitsError || dayNightError,
  };
});

// --- Helpers ---
function groupRecentTeamStats(data: any[], limitPerTeam: number) {
  const sorted = [...data].sort((a, b) => {
    if (a.teamId !== b.teamId) return a.teamId - b.teamId;
    return new Date(b.gameDate).getTime() - new Date(a.gameDate).getTime();
  });

  const grouped: Record<number, any[]> = {};
  for (const row of sorted) {
    const id = row.teamId;
    if (!grouped[id]) grouped[id] = [];
    if (grouped[id].length < limitPerTeam) grouped[id].push(row);
  }

  return Object.entries(grouped).map(([teamId, rows]) => {
    const values = aggregateWeighted(rows as any[]);
    return { teamId: Number(teamId), ...values };
  });
}

function groupRecentPitcherStats(data: any[], limitPerTeam: number) {
  const sorted = [...data].sort((a, b) => {
    if (a.teamId !== b.teamId) return a.teamId - b.teamId;
    return new Date(b.gameDate).getTime() - new Date(a.gameDate).getTime();
  });

  const grouped: Record<number, any[]> = {};
  for (const row of sorted) {
    const id = row.teamId;
    if (!grouped[id]) grouped[id] = [];
    if (grouped[id].length < limitPerTeam) grouped[id].push(row);
  }

  return Object.entries(grouped).map(([teamId, rows]) => {
    const values = aggregateWeighted(rows as any[], true);
    return { teamId: Number(teamId), ...values };
  });
}

function aggregateWeighted(rows: any[], isPitcher = false) {
  const fields = isPitcher
    ? ["era", "whip", "so9", "bb9", "hr9", "fip", "inningsPitched"]
    : [
        "teamName",
        "battingAvg",
        "obp",
        "slg",
        "ops",
        "runsPerGame",
        "strikeoutsPerGame",
        "walksPerGame",
        "rbiPerGame",
        "hitsPerGame",
        "leftOnBase",
        "errorsPerGame",
        "defEfficiency",
        "homeRunsPerGame",
        "bullpenEra",
        "bullpenWhip",
        "bullpenSo9",
        "bullpenInningsPitched",
      ];

  const result: Record<string, any> = {};

  for (const field of fields) {
    if (field === "teamName") {
      result.teamName = rows[rows.length - 1].teamName;
    } else {
      // rows are sorted newest-first; exponentialMean weights index 0 heaviest.
      const values = rows
        .map((r) => parseFloat(r[field]))
        .filter((v) => !isNaN(v));
      const avg = exponentialMean(values);
      // recentTeamPerformance's pitcher columns are prefixed ("pitcherEra",
      // "pitcherFip", ...) except inningsPitched, which is stored unprefixed
      // — mismatching this silently breaks the whole upsert (PostgREST
      // rejects the batch when any key doesn't map to a column).
      const key =
        isPitcher && field !== "inningsPitched" ? `pitcher${capitalize(field)}` : field;
      result[key] = avg;
    }
  }

  return result;
}

function capitalize(str: string) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Offensive fields carried over into the home/away split table — same set
// aggregateWeighted() uses for team stats, minus teamName and the
// pitcher/bullpen fields that aren't part of the batting split.
const SPLIT_FIELDS = [
  "battingAvg",
  "obp",
  "slg",
  "ops",
  "runsPerGame",
  "strikeoutsPerGame",
  "walksPerGame",
  "rbiPerGame",
  "hitsPerGame",
  "leftOnBase",
  "errorsPerGame",
  "defEfficiency",
  "homeRunsPerGame",
];

// Groups teamStats rows matching `filterFn`, keeping only the most recent
// `limitPerTeam` games of that split per team (not the most recent games
// overall filtered down afterward). Shared by the home/away and day/night
// splits — they differ only in which predicate/label they pass in.
function groupTeamStatsBy(
  data: any[],
  limitPerTeam: number,
  filterFn: (row: any) => boolean,
  split: "home" | "away" | "day" | "night"
) {
  const filtered = data.filter(filterFn);

  const sorted = [...filtered].sort((a, b) => {
    if (a.teamId !== b.teamId) return a.teamId - b.teamId;
    return new Date(b.gameDate).getTime() - new Date(a.gameDate).getTime();
  });

  const grouped: Record<number, any[]> = {};
  for (const row of sorted) {
    const id = row.teamId;
    if (!grouped[id]) grouped[id] = [];
    if (grouped[id].length < limitPerTeam) grouped[id].push(row);
  }

  return Object.entries(grouped).map(([teamId, rows]) => {
    const stats: Record<string, number | null> = {};
    for (const field of SPLIT_FIELDS) {
      const values = rows
        .map((r) => parseFloat(r[field]))
        .filter((v) => !isNaN(v));
      stats[field] = exponentialMean(values);
    }

    return {
      teamId: Number(teamId),
      teamName: rows[0].teamName,
      split,
      createdAt: DateTime.now().toUTC().toISO(),
      ...stats,
    };
  });
}
