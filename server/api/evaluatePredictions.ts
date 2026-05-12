import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";

// Evaluates yesterday's predictions against final game results.
// Writes per-game accuracy fields back to gamePredictions so we can later
// aggregate by `grade` to check calibration. Without this, "performance"
// is unobservable and we can't tell whether prompt/data changes help.

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);
  const targetDate = DateTime.now().minus({ days: 1 }).toFormat("yyyy-MM-dd");

  const { data: predictions, error } = await client
    .from("gamePredictions")
    .select("*")
    .eq("gameDate", targetDate);

  if (error)
    throw createError({
      statusCode: 500,
      statusMessage: "Failed to load predictions",
    });

  const results: any[] = [];

  for (const prediction of predictions ?? []) {
    const {
      gameId,
      homeTeamId,
      awayTeamId,
      teamEdgeId,
      predictedHomeScore,
      predictedAwayScore,
      predictedTotalScore,
      teamEdgeOdds,
    } = prediction as any;

    const mlbRes = await fetch(
      `https://statsapi.mlb.com/api/v1.1/game/${gameId}/feed/live`
    );
    if (!mlbRes.ok) {
      results.push({ gameId, status: "skipped", reason: "MLB API fetch failed" });
      continue;
    }

    const gameData = await mlbRes.json();
    const status = gameData?.gameData?.status?.abstractGameState;
    const homeRuns = gameData?.liveData?.linescore?.teams?.home?.runs;
    const awayRuns = gameData?.liveData?.linescore?.teams?.away?.runs;

    if (status !== "Final" || homeRuns == null || awayRuns == null) {
      results.push({ gameId, status: "skipped", reason: "Game not completed" });
      continue;
    }

    const winnerTeamId = homeRuns > awayRuns ? homeTeamId : awayTeamId;
    const actualTotalScore = homeRuns + awayRuns;
    const pickCorrect =
      teamEdgeId != null ? teamEdgeId === winnerTeamId : null;

    // Combined score MAE across both teams — single number that captures
    // how close the projected box score was to reality.
    const scoreError =
      predictedHomeScore != null && predictedAwayScore != null
        ? Math.abs(predictedHomeScore - homeRuns) +
          Math.abs(predictedAwayScore - awayRuns)
        : null;

    const totalError =
      predictedTotalScore != null
        ? Math.abs(predictedTotalScore - actualTotalScore)
        : null;

    // Profit per $100 flat-bet on the edge pick at the priced odds.
    // Negative odds: profit = 100 * (100 / |odds|). Positive odds: profit = odds.
    let roiAt100: number | null = null;
    if (pickCorrect != null && teamEdgeOdds != null) {
      const odds = Number(teamEdgeOdds);
      if (!isNaN(odds) && odds !== 0) {
        if (pickCorrect) {
          roiAt100 = odds < 0 ? +(10000 / Math.abs(odds)).toFixed(2) : odds;
        } else {
          roiAt100 = -100;
        }
      }
    }

    const { error: updateError } = await client
      .from("gamePredictions")
      .update({
        winningTeam: winnerTeamId,
        actualHomeScore: homeRuns,
        actualAwayScore: awayRuns,
        actualTotalScore,
        pickCorrect,
        scoreError,
        totalError,
        roiAt100,
      } as any)
      .eq("gameId", gameId);

    results.push({
      gameId,
      pickCorrect,
      scoreError,
      totalError,
      roiAt100,
      updated: !updateError,
    });
  }

  return { date: targetDate, evaluated: results.length, results };
});
