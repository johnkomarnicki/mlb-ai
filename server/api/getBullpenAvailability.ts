import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";

// For each team playing today, computes bullpen availability over the last
// 3 days using per-reliever rows in pitcherStats (isStarter=false). Surfaces:
//   - bullpenIpLast3Days: total relief IP
//   - bullpenArmsUsedLast2Days: count of distinct relievers used yesterday/today
//   - bullpenFatigueRating: heuristic label fed directly into the LLM prompt
// Results are written to recentTeamPerformance so the n8n workflow can
// consume them alongside the existing 14-game aggregates.

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);
  const today = DateTime.now().toFormat("yyyy-MM-dd");
  const threeDaysAgo = DateTime.now().minus({ days: 3 }).toFormat("yyyy-MM-dd");
  const twoDaysAgo = DateTime.now().minus({ days: 2 }).toFormat("yyyy-MM-dd");

  const { data: games } = await client
    .from("todaysGames")
    .select("homeTeamId, awayTeamId")
    .eq("gameDate", today);

  if (!games?.length) return { message: "No games today" };

  const teamIds = Array.from(
    new Set(games.flatMap((g) => [g.homeTeamId, g.awayTeamId]).filter(Boolean))
  );

  const { data: recentRelief } = await client
    .from("pitcherStats")
    .select("teamId, pitcherId, pitcherName, inningsPitched, gameDate, isStarter")
    .gte("gameDate", threeDaysAgo)
    .lt("gameDate", today)
    .eq("isStarter", false)
    .in("teamId", teamIds);

  const summaries: Record<number, {
    bullpenIpLast3Days: number;
    bullpenArmsUsedLast2Days: number;
    bullpenFatigueRating: "fresh" | "normal" | "fatigued";
  }> = {};

  for (const teamId of teamIds) {
    const rows = (recentRelief ?? []).filter((r) => r.teamId === teamId);
    const ipTotal = rows.reduce((sum, r) => sum + (r.inningsPitched ?? 0), 0);
    const armsRecent = new Set(
      rows
        .filter((r) => r.gameDate && r.gameDate >= twoDaysAgo)
        .map((r) => r.pitcherId)
    );
    // Heuristic: an average bullpen throws ~3 IP/day, so ~9 over 3 days is baseline.
    // >12 IP or >5 distinct arms used in the last two days flags fatigue.
    let rating: "fresh" | "normal" | "fatigued" = "normal";
    if (ipTotal > 12 || armsRecent.size >= 6) rating = "fatigued";
    else if (ipTotal < 6 && armsRecent.size <= 2) rating = "fresh";

    summaries[teamId] = {
      bullpenIpLast3Days: +ipTotal.toFixed(2),
      bullpenArmsUsedLast2Days: armsRecent.size,
      bullpenFatigueRating: rating,
    };
  }

  for (const [teamId, summary] of Object.entries(summaries)) {
    const { error } = await client
      .from("recentTeamPerformance")
      .update(summary)
      .eq("teamId", Number(teamId));
    if (error) {
      console.warn(`Bullpen availability update failed for team ${teamId}:`, error.message);
    }
  }

  return { success: true, teams: Object.keys(summaries).length };
});
