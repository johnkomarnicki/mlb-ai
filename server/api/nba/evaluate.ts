import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import type { Database } from "../../../database.types";
import { assertModelAdmin } from "../../utils/admin";
import { loadNbaSchedule, loadNbaPlayerGames } from "../../utils/nba/data";
import { americanToDecimal } from "../../utils/nfl/market";

// Grades finished NBA games (projected winner, margin and total miss) and
// player props (actual stat, whether the model's side won at the book line,
// and units won/lost on flagged values at 1 unit each).

export default defineEventHandler(async (event) => {
  await assertModelAdmin(event);
  const client = await serverSupabaseServiceRole<Database>(event);
  const today = DateTime.now().setZone("America/New_York").toISODate()!;

  const { data: games, error } = await client.from("nbaGamePredictions")
    .select("gameId, season, homeWinProb, projSpread, projTotal, marketSpread").is("evaluatedAt", null).lte("gameDate", today).limit(2000);
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  const { data: props, error: pErr } = await client.from("nbaPlayerProps")
    .select("id, season, gameId, athleteId, stat, line, side, overPrice, underPrice, isValue").is("evaluatedAt", null).lte("gameDate", today).limit(20000);
  if (pErr) throw createError({ statusCode: 500, statusMessage: pErr.message });
  if (!games?.length && !props?.length) return { ok: true, gradedGames: 0, gradedProps: 0 };

  const seasons = [...new Set([...(games ?? []).map((g) => g.season), ...(props ?? []).map((p) => p.season)])];
  const finals = new Map<number, { hs: number; as: number }>();
  const stats = new Map<string, { points: number; rebounds: number; assists: number }>();
  const playedGames = new Set<number>();
  for (const s of seasons) {
    for (const g of await loadNbaSchedule(s)) {
      if (g.status === "STATUS_FINAL" && g.homeScore != null && g.awayScore != null) finals.set(g.gameId, { hs: g.homeScore, as: g.awayScore });
    }
    if (props?.length) {
      for (const p of await loadNbaPlayerGames(s)) {
        stats.set(`${p.gameId}-${p.athleteId}`, { points: p.points, rebounds: p.rebounds, assists: p.assists });
        playedGames.add(p.gameId);
      }
    }
  }

  const stamp = DateTime.utc().toISO();
  let gradedGames = 0, gradedProps = 0;
  for (const g of games ?? []) {
    const f = finals.get(g.gameId);
    if (!f) continue;
    const margin = f.hs - f.as;
    const { error: e } = await client.from("nbaGamePredictions").update({
      actualHomeScore: f.hs, actualAwayScore: f.as,
      winnerCorrect: (g.homeWinProb >= 0.5) === margin > 0,
      marginError: Math.round(Math.abs(margin - g.projSpread) * 10) / 10,
      totalError: Math.round(Math.abs(f.hs + f.as - g.projTotal) * 10) / 10,
      marketMarginError: g.marketSpread != null ? Math.round(Math.abs(margin + g.marketSpread) * 10) / 10 : null,
      evaluatedAt: stamp,
    } as any).eq("gameId", g.gameId);
    if (!e) gradedGames++;
  }

  const updates: any[] = [];
  for (const p of props ?? []) {
    if (!finals.has(p.gameId) || !playedGames.has(p.gameId)) continue; // box score not in yet
    const st = stats.get(`${p.gameId}-${p.athleteId}`);
    const actual = st ? st[p.stat as "points" | "rebounds" | "assists"] : null; // null = did not play (bet void)
    let result: string | null = null, profit: number | null = null;
    if (actual != null && p.line != null && p.side) {
      const diff = actual - p.line;
      result = diff === 0 ? "push" : (diff > 0) === (p.side === "over") ? "win" : "loss";
      if (p.isValue) {
        const price = p.side === "over" ? p.overPrice : p.underPrice;
        const dec = americanToDecimal(price);
        profit = result === "push" || dec == null ? 0 : result === "win" ? Math.round((dec - 1) * 100) / 100 : -1;
      }
    } else if (actual == null && p.isValue) {
      result = "void"; profit = 0;
    }
    updates.push({ id: p.id, actual, result, profitUnits: profit, evaluatedAt: stamp });
  }
  for (let i = 0; i < updates.length; i += 500) {
    for (const u of updates.slice(i, i + 500)) {
      const { id, ...rest } = u;
      const { error: e } = await client.from("nbaPlayerProps").update(rest as any).eq("id", id);
      if (!e) gradedProps++;
    }
  }
  return { ok: true, gradedGames, gradedProps };
});
