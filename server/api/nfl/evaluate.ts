import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import type { Database } from "../../../database.types";
import { loadSchedule, loadPlayerWeeks } from "../../utils/nfl/data";
import { americanToDecimal } from "../../utils/nfl/market";
import { settleBet } from "../../utils/nfl/bets";

// Grades stored NFL predictions once games are final (nflverse fills scores
// within hours and player stats usually by Monday/Tuesday). Games:
// favoriteCorrect, the moneyline value side's pickCorrect, and the best bet's
// result with flat-1u profit at the stored price.
// Anytime TD: actual TDs (rushing + receiving + return/fumble-recovery TDs),
// scored, and flat-1u profit when a market price was captured. Players who
// didn't play are left ungraded (those bets are void at the book).

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);
  const query = getQuery(event);

  const { data: pending, error } = await client
    .from("nflGamePredictions")
    .select("gameId, season, week, homeTeam, awayTeam, winProbHome, pickTeam, pickOdds, bestBetType, bestBetSide, bestBetLine, bestBetOdds")
    .is("evaluatedAt", null);
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  if (!pending?.length) return { evaluatedGames: 0, evaluatedPlayers: 0 };

  const seasons = [...new Set(pending.map((p) => p.season))];
  if (query.season) seasons.splice(0, seasons.length, Number(query.season));
  const schedule = await loadSchedule(seasons);
  const scheduleById = new Map(schedule.map((g) => [g.gameId, g]));
  const playerWeeks = (await Promise.all(seasons.map((s) => loadPlayerWeeks(s).catch(() => [])))).flat();
  const statsByGame = new Map<string, Map<string, number>>();
  for (const w of playerWeeks) {
    const m = statsByGame.get(w.gameId) ?? new Map<string, number>();
    m.set(w.playerId, w.rushingTds + w.receivingTds + w.specialTeamsTds + w.fumbleRecoveryTds);
    statsByGame.set(w.gameId, m);
  }

  const stamp = DateTime.utc().toISO();
  let evaluatedGames = 0;
  let evaluatedPlayers = 0;
  const waitingOnStats: string[] = [];

  for (const p of pending) {
    const g = scheduleById.get(p.gameId);
    if (!g || g.homeScore == null || g.awayScore == null) continue;
    const gameStats = statsByGame.get(p.gameId);
    if (!gameStats) {
      // Score is in but player stats aren't yet — grade the game later so TDs get graded too.
      waitingOnStats.push(p.gameId);
      continue;
    }

    const homeWon = g.homeScore > g.awayScore;
    const tie = g.homeScore === g.awayScore;
    const winner = tie ? null : homeWon ? g.homeTeam : g.awayTeam;
    const pickCorrect = tie ? null : p.pickTeam === winner;

    // Units are tracked for the best bet only (flat 1u); no bet → null.
    let bestBetResult: "win" | "loss" | "push" | null = null;
    let profitUnits: number | null = null;
    if (p.bestBetType && p.bestBetSide) {
      bestBetResult = settleBet({ type: p.bestBetType, side: p.bestBetSide, line: p.bestBetLine }, g.homeScore, g.awayScore);
      const dec = americanToDecimal(p.bestBetOdds);
      if (bestBetResult && dec != null) {
        profitUnits = bestBetResult === "win" ? +(dec - 1).toFixed(3) : bestBetResult === "loss" ? -1 : 0;
      }
    }

    const { data: tdRows } = await client
      .from("nflTdPredictions")
      .select("playerId, marketOdds")
      .eq("gameId", p.gameId);
    for (const row of tdRows ?? []) {
      const tds = gameStats.get(row.playerId);
      if (tds == null) continue; // inactive → void
      const scored = tds > 0;
      const d = americanToDecimal(row.marketOdds);
      await client
        .from("nflTdPredictions")
        .update({
          actualTds: tds,
          scored,
          profitUnits: d == null ? null : scored ? +(d - 1).toFixed(3) : -1,
          evaluatedAt: stamp,
        })
        .eq("gameId", p.gameId)
        .eq("playerId", row.playerId);
      evaluatedPlayers++;
    }

    await client
      .from("nflGamePredictions")
      .update({
        actualHomeScore: g.homeScore,
        actualAwayScore: g.awayScore,
        pickCorrect,
        favoriteCorrect: tie ? null : (p.winProbHome >= 0.5) === homeWon,
        bestBetResult,
        profitUnits,
        evaluatedAt: stamp,
      })
      .eq("gameId", p.gameId);
    evaluatedGames++;
  }

  return { evaluatedGames, evaluatedPlayers, waitingOnStats };
});
