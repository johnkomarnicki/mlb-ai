import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";

// Evaluates yesterday's Monte Carlo simulationResults against final game
// results, mirroring evaluatePredictions.ts for gamePredictions. Writes
// per-game accuracy fields back to simulationResults so win-pick accuracy,
// Brier score, and score error can be aggregated over time.

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);
  const targetDate = DateTime.now().minus({ days: 1 }).toFormat("yyyy-MM-dd");

  const { data: results, error } = await client
    .from("simulationResults")
    .select("*, todaysGames(gameDate, homeTeamId, awayTeamId)")
    .is("evaluatedAt", null);

  if (error)
    throw createError({
      statusCode: 500,
      statusMessage: "Failed to load simulationResults",
    });

  const pending = (results ?? []).filter(
    (r) => r.todaysGames?.gameDate === targetDate
  );

  const outcomes: any[] = [];

  for (const result of pending) {
    const { gameId, winProbHome, avgHomeScore, avgAwayScore, todaysGames } = result;
    const homeTeamId = todaysGames!.homeTeamId;
    const awayTeamId = todaysGames!.awayTeamId;

    const mlbRes = await fetch(
      `https://statsapi.mlb.com/api/v1.1/game/${gameId}/feed/live`
    );
    if (!mlbRes.ok) {
      outcomes.push({ gameId, status: "skipped", reason: "MLB API fetch failed" });
      continue;
    }

    const gameData = await mlbRes.json();
    const status = gameData?.gameData?.status?.abstractGameState;
    const homeRuns = gameData?.liveData?.linescore?.teams?.home?.runs;
    const awayRuns = gameData?.liveData?.linescore?.teams?.away?.runs;

    if (status !== "Final" || homeRuns == null || awayRuns == null) {
      outcomes.push({ gameId, status: "skipped", reason: "Game not completed" });
      continue;
    }

    const winningTeam = homeRuns > awayRuns ? homeTeamId : awayTeamId;
    const predictedHomeWin = winProbHome > 0.5;
    const pickCorrect = predictedHomeWin === homeRuns > awayRuns;

    const actualTotalScore = homeRuns + awayRuns;
    const homeScoreError = +Math.abs(avgHomeScore - homeRuns).toFixed(2);
    const awayScoreError = +Math.abs(avgAwayScore - awayRuns).toFixed(2);
    const totalScoreError = +Math.abs(
      avgHomeScore + avgAwayScore - actualTotalScore
    ).toFixed(2);

    const { error: updateError } = await client
      .from("simulationResults")
      .update({
        actualHomeScore: homeRuns,
        actualAwayScore: awayRuns,
        actualTotalScore,
        winningTeam,
        pickCorrect,
        homeScoreError,
        awayScoreError,
        totalScoreError,
        evaluatedAt: DateTime.now().toUTC().toISO(),
      })
      .eq("gameId", gameId);

    outcomes.push({
      gameId,
      pickCorrect,
      homeScoreError,
      awayScoreError,
      totalScoreError,
      updated: !updateError,
    });
  }

  return { date: targetDate, evaluated: outcomes.length, outcomes };
});
