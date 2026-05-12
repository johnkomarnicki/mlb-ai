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

  return { success: !error, error };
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
      const key = isPitcher ? `pitcher${capitalize(field)}` : field;
      result[key] = avg;
    }
  }

  return result;
}

function capitalize(str: string) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
