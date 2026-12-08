import { serverSupabaseServiceRole } from "#supabase/server";
import { assertModelAdmin } from "../../utils/admin";
import { DateTime } from "luxon";
import type { Database } from "../../../database.types";
import { loadCbbSchedule, cbbSeasonFor } from "../../utils/cbb/data";
import { backfillCbbLines, refreshCbbAts } from "../../utils/cbb/lines";

// Fills in final scores for past college basketball predictions and grades
// them: did the projected winner win, and how far off were the simulated
// margin and total. Safe to run any time; only touches ungraded games whose
// final is in the ESPN schedule.


export default defineEventHandler(async (event) => {
  await assertModelAdmin(event);

  const client = await serverSupabaseServiceRole<Database>(event);
  const today = DateTime.now().setZone("America/New_York").toISODate()!;
  const { data: open, error } = await client
    .from("cbbSimGames")
    .select("gameId, season, projSpread, projTotal, homeWinProb, marketSpread")
    .is("evaluatedAt", null)
    .lte("gameDate", today)
    .limit(5000);
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  // ATS records: pick up the last few days' lines and refresh every team.
  const season = cbbSeasonFor(DateTime.now());
  const current = await loadCbbSchedule(season);
  let ats: { lines: number; teams: number } | string;
  try {
    const b = await backfillCbbLines(client as any, season, current, { sinceDays: 4, limit: 400 });
    ats = { lines: b.fetched, teams: await refreshCbbAts(client as any, season, current) };
  } catch (e: any) {
    ats = `failed: ${e?.message ?? e}`;
  }
  if (!open?.length) return { ok: true, graded: 0, ats };

  const seasons = [...new Set(open.map((g) => g.season))];
  const finals = new Map<number, { hs: number; as: number }>();
  for (const s of seasons) {
    for (const g of s === season ? current : await loadCbbSchedule(s)) {
      if (g.status === "STATUS_FINAL" && g.homeScore != null && g.awayScore != null) finals.set(g.gameId, { hs: g.homeScore, as: g.awayScore });
    }
  }

  const stamp = DateTime.utc().toISO();
  let graded = 0;
  for (const g of open) {
    const f = finals.get(g.gameId);
    if (!f) continue;
    const margin = f.hs - f.as;
    const line = g.marketSpread;
    const { error: upError } = await client
      .from("cbbSimGames")
      .update({
        actualHomeScore: f.hs,
        actualAwayScore: f.as,
        winnerCorrect: (g.homeWinProb >= 0.5) === margin > 0,
        marginError: Math.round(Math.abs(margin - g.projSpread) * 10) / 10,
        totalError: Math.round(Math.abs(f.hs + f.as - g.projTotal) * 10) / 10,
        marketMarginError: line != null ? Math.round(Math.abs(margin + line) * 10) / 10 : null,
        evaluatedAt: stamp,
      } as any)
      .eq("gameId", g.gameId);
    if (!upError) graded++;
  }
  return { ok: true, graded, checked: open.length, ats };
});

