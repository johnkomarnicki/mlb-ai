import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import { assertModelAdmin } from "../../utils/admin";
import { loadCbbSchedule, cbbSeasonFor } from "../../utils/cbb/data";
import { backfillCbbLines, refreshCbbAts } from "../../utils/cbb/lines";

// Pulls DraftKings lines for finished college games from ESPN's archived game
// files (newest first, `limit` games per call, default 800) and refreshes every
// team's ATS / over-under record. Run it until `remaining` is 0 the first
// time; after that the daily model run and grading keep it current.
//   GET /api/cbb/backfillLines?limit=800&season=2027

export default defineEventHandler(async (event) => {
  await assertModelAdmin(event);
  const query = getQuery(event);
  const client = await serverSupabaseServiceRole(event);
  const season = query.season ? Number(query.season) : cbbSeasonFor(DateTime.now());
  const limit = query.limit ? Math.min(2000, Number(query.limit)) : 400;
  const t0 = Date.now();
  const step = { name: "schedule" };
  try {
    const schedule = await loadCbbSchedule(season);
    step.name = "lines";
    const lines = await backfillCbbLines(client as any, season, schedule, { limit, concurrency: 8 });
    step.name = "ats";
    const teamsUpdated = await refreshCbbAts(client as any, season, schedule);
    return { ok: true, season, ...lines, teamsUpdated, seconds: Math.round((Date.now() - t0) / 100) / 10 };
  } catch (e: any) {
    // Missing table/columns usually means the 20261210000000_cbb_lines_and_ats migration hasn't run.
    throw createError({ statusCode: 500, statusMessage: `CBB backfill failed at ${step.name}: ${e?.message ?? e}` });
  }
});
