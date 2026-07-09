import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import {
  simulateGame,
  computeMarketBlend,
  computeStarterFip,
  type GameSimInput,
  type TeamSimInput,
} from "../utils/monteCarloSimulation";
import { todayEastern } from "../utils/mlbStatsHelpers";

// Repo-owned Monte Carlo prediction source — runs entirely locally (no LLM
// call), independent of and in addition to the n8n/LLM path that writes
// gamePredictions. Writes to simulationPredictions (20 rows/game) and
// simulationResults (1 aggregate row/game). See docs/mlb-model-upgrade.md.

function mean(values: (number | null | undefined)[]): number | null {
  const clean = values.filter((v): v is number => typeof v === "number" && !isNaN(v));
  if (!clean.length) return null;
  return clean.reduce((sum, v) => sum + v, 0) / clean.length;
}

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);
  const today = todayEastern();

  const { data: games, error: gamesError } = await client
    .from("todaysGames")
    .select("*")
    .eq("gameDate", today);

  if (gamesError) {
    throw createError({ statusCode: 500, statusMessage: gamesError.message });
  }
  if (!games?.length) return { message: "No games today" };

  const { data: teamPerf } = await client
    .from("recentTeamPerformance")
    .select("*");

  if (!teamPerf?.length) {
    throw createError({ statusCode: 500, statusMessage: "No recentTeamPerformance data found" });
  }

  const perfByTeam = new Map<number, any>(teamPerf.map((t: any) => [t.teamId, t]));

  const leagueAvgRuns = mean(teamPerf.map((t: any) => t.runsPerGame));
  // Derived from today's actual probable starters' *9 rate stats — the same
  // population computeStarterFip uses per-game (todaysGames), not
  // recentTeamPerformance's team-rotation trailing average, which can span
  // several different pitchers and isn't comparable on the same basis.
  const startersToday = games.flatMap((g: any) => [
    { hr9: g.homeStarterHr9, bb9: g.homeStarterBb9, so9: g.homeStarterSo9 },
    { hr9: g.awayStarterHr9, bb9: g.awayStarterBb9, so9: g.awayStarterSo9 },
  ]);
  const leagueAvgFip = mean(
    startersToday.map((s) =>
      s.hr9 != null && s.bb9 != null && s.so9 != null
        ? computeStarterFip(s.hr9, s.bb9, s.so9)
        : null
    )
  );
  const leagueAvgBullpenEra = mean(teamPerf.map((t: any) => t.bullpenEra));

  if (!leagueAvgRuns || !leagueAvgFip || !leagueAvgBullpenEra) {
    throw createError({
      statusCode: 500,
      statusMessage: "Insufficient data to compute league averages",
    });
  }

  const gameIds = games.map((g) => g.gameId);

  const { data: environmentRows } = await client
    .from("environment")
    .select("*")
    .in("gameId", gameIds);
  const envByGame = new Map((environmentRows ?? []).map((e) => [e.gameId, e]));

  const { data: vegasRows } = await client
    .from("vegasLines")
    .select("*")
    .in("gameId", gameIds);
  const vegasByGame = new Map((vegasRows ?? []).map((v) => [v.gameId!, v]));

  const predictionRows: any[] = [];
  const resultRows: any[] = [];
  const skipped: { gameId: number; reason: string }[] = [];

  for (const game of games) {
    const homePerf = perfByTeam.get(game.homeTeamId);
    const awayPerf = perfByTeam.get(game.awayTeamId);

    if (!homePerf || !awayPerf) {
      skipped.push({ gameId: game.gameId, reason: "Missing recentTeamPerformance for a team" });
      continue;
    }

    const requiredFields = [
      homePerf.runsPerGame,
      game.homeStarterHr9,
      game.homeStarterBb9,
      game.homeStarterSo9,
      homePerf.bullpenEra,
      awayPerf.runsPerGame,
      game.awayStarterHr9,
      game.awayStarterBb9,
      game.awayStarterSo9,
      awayPerf.bullpenEra,
    ];
    if (requiredFields.some((v) => v == null || isNaN(v))) {
      skipped.push({ gameId: game.gameId, reason: "Missing required stat inputs" });
      continue;
    }

    // Non-null: verified by the requiredFields check above (TS can't narrow
    // object properties through an array .some() call).
    const homeInput: TeamSimInput = {
      runsPerGame: homePerf.runsPerGame!,
      starterHr9: game.homeStarterHr9!,
      starterBb9: game.homeStarterBb9!,
      starterSo9: game.homeStarterSo9!,
      bullpenEra: homePerf.bullpenEra!,
      bullpenFatigueRating: homePerf.bullpenFatigueRating ?? "normal",
    };
    const awayInput: TeamSimInput = {
      runsPerGame: awayPerf.runsPerGame!,
      starterHr9: game.awayStarterHr9!,
      starterBb9: game.awayStarterBb9!,
      starterSo9: game.awayStarterSo9!,
      bullpenEra: awayPerf.bullpenEra!,
      bullpenFatigueRating: awayPerf.bullpenFatigueRating ?? "normal",
    };

    const env = envByGame.get(game.gameId);

    const simInput: GameSimInput = {
      home: homeInput,
      away: awayInput,
      leagueAvgRuns,
      leagueAvgFip,
      leagueAvgBullpenEra,
      parkFactorRuns: game.parkFactorRuns ?? 100,
      isIndoorStadium: env?.isIndoorStadium ?? false,
      temperature: env?.temperature ?? null,
      windDirection: env?.windDirection ?? null,
      windSpeed: env?.windSpeed ?? null,
    };

    const { runs, aggregate } = simulateGame(simInput);

    const vegas = vegasByGame.get(game.gameId);
    const marketBlend = computeMarketBlend(
      aggregate.winProbHome,
      vegas?.homeMoneyline ?? null,
      vegas?.awayMoneyline ?? null
    );

    const createdAt = DateTime.now().toUTC().toISO();

    for (const run of runs) {
      predictionRows.push({
        gameId: game.gameId,
        runNumber: run.runNumber,
        homeScore: run.homeScore,
        awayScore: run.awayScore,
        winner: run.winner,
        createdAt,
      });
    }

    resultRows.push({
      gameId: game.gameId,
      winProbHome: aggregate.winProbHome,
      avgHomeScore: aggregate.avgHomeScore,
      avgAwayScore: aggregate.avgAwayScore,
      scoreStdDev: aggregate.scoreStdDev,
      marketWinProbHome: marketBlend.marketWinProbHome,
      blendedWinProb: marketBlend.blendedWinProb,
      grade: marketBlend.grade,
      createdAt,
    });
  }

  if (predictionRows.length) {
    const { error } = await client
      .from("simulationPredictions")
      .upsert(predictionRows, { onConflict: "gameId,runNumber" });
    if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  }

  if (resultRows.length) {
    const { error } = await client
      .from("simulationResults")
      .upsert(resultRows, { onConflict: "gameId" });
    if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  }

  return {
    message: `✅ Simulated ${resultRows.length} games (${predictionRows.length} runs)`,
    skipped,
  };
});
