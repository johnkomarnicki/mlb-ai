import { serverSupabaseServiceRole } from "#supabase/server";
import { assertModelAdmin } from "../../utils/admin";
import { runInBackground } from "../../utils/background";
import { DateTime } from "luxon";
import type { Database } from "../../../database.types";
import { loadCbbSchedule, loadCbbBoxGames, cbbSeasonFor } from "../../utils/cbb/data";
import { fetchCbbOdds, matchCbbOdds } from "../../utils/cbb/oddsApi";
import { runCbbDay } from "../../utils/cbb/model";
import { backfillCbbLines, computeCbbAts, loadCbbLines } from "../../utils/cbb/lines";

// Runs the men's college basketball model for one day and stores the
// results. Downloads the season's ESPN box scores and schedule (sportsdataverse
// refreshes them ~7 AM ET), fits team ratings on every game before the date,
// and simulates each game on the slate 10,000 times. Runs in the background
// by default (Heroku's router times out at 30s) and logs to cbbModelRuns.
//
// Query params (all optional):
//   date=YYYY-MM-DD        – Eastern date to predict (default: today)
//   includeStarted=1       – also re-predict games that already tipped
//   wait=1                 – run synchronously and return the summary
//   key=<NFL_CRON_SECRET>  – for schedulers; otherwise the admin must be signed in
//
// Suggested schedule: daily ~10:30 AM ET (after the data refresh, before the
// first tips), and again ~5 PM ET for fresher lines on the evening games.


export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const query = getQuery(event);

  await assertModelAdmin(event);

  const client = await serverSupabaseServiceRole<Database>(event);
  const nowEt = DateTime.now().setZone("America/New_York");
  const date = typeof query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : nowEt.toISODate()!;
  const season = cbbSeasonFor(DateTime.fromISO(date, { zone: "America/New_York" }));
  const includeStarted = query.includeStarted === "1" || query.includeStarted === "true";

  const { data: run, error: runError } = await client
    .from("cbbModelRuns")
    .insert({ season, gameDate: date, status: "running" })
    .select("id")
    .single();
  if (runError) throw createError({ statusCode: 500, statusMessage: runError.message });

  const job = (async () => {
    const t0 = Date.now();
    try {
      const schedule = await loadCbbSchedule(season);
      const boxGames = await loadCbbBoxGames(season, schedule);
      const now = DateTime.utc();
      const slate = schedule.filter((g) =>
        g.dateEt === date &&
        g.status !== "STATUS_CANCELED" && g.status !== "STATUS_POSTPONED" &&
        (includeStarted || (g.status === "STATUS_SCHEDULED" && g.startUtc > now))
      );
      if (!slate.length) throw new Error(`No ${includeStarted ? "" : "upcoming "}games on ${date}`);

      const odds = matchCbbOdds(slate, await fetchCbbOdds(config.oddsApiKey as string));
      const { rows, table, ratings, hasPriorFile } = runCbbDay({ season, date, slate, boxGames, schedule, odds });

      const stamp = DateTime.utc().toISO();
      for (let i = 0; i < rows.length; i += 200) {
        const { error } = await client
          .from("cbbSimGames")
          .upsert(rows.slice(i, i + 200).map((r) => ({ ...r, updatedAt: stamp })) as any, { onConflict: "gameId" });
        if (error) throw new Error(`cbbSimGames: ${error.message}`);
      }
      // Lines: keep the consensus line we priced tonight's games against (ESPN's
      // DraftKings line replaces it after the game), pick up ESPN lines for
      // the last few days' finals, then attach every team's ATS record.
      const consensus = rows.filter((r) => r.marketSpread != null || r.marketTotal != null).map((r) => ({
        gameId: r.gameId, season, gameDate: r.gameDate, homeId: r.homeId, awayId: r.awayId,
        spread: r.marketSpread, total: r.marketTotal, source: "odds-api", updatedAt: stamp,
      }));
      if (consensus.length) {
        const { error } = await client.from("cbbGameLines").upsert(consensus as any, { onConflict: "gameId", ignoreDuplicates: true });
        if (error) console.error("cbbGameLines consensus", error.message);
      }
      let atsByTeam = new Map<number, Record<string, unknown>>();
      try {
        await backfillCbbLines(client as any, season, schedule, { sinceDays: 4, limit: 400 });
        atsByTeam = computeCbbAts(schedule, await loadCbbLines(client as any, season)) as any;
      } catch (e: any) {
        console.error("CBB ATS refresh failed", e?.message ?? e); // ratings still save without ATS
      }
      for (let i = 0; i < table.length; i += 500) {
        const { error } = await client
          .from("cbbTeamRatings")
          .upsert(table.slice(i, i + 500).map((r) => ({ ...r, ...(atsByTeam.get(r.teamId) ?? {}), updatedAt: stamp })) as any, { onConflict: "season,teamId" });
        if (error) throw new Error(`cbbTeamRatings: ${error.message}`);
      }

      const summary = {
        date,
        season,
        games: rows.length,
        withOdds: rows.filter((r) => r.marketSpread != null).length,
        trainingGames: boxGames.filter((g) => g.date < date).length,
        leagueEfficiency: Math.round(ratings.mu * 10) / 10,
        leagueTempo: Math.round(ratings.tau * 10) / 10,
        priorFile: hasPriorFile,
        top5: table.slice(0, 5).map((t) => `${t.shortName} ${t.adjEM > 0 ? "+" : ""}${t.adjEM}`),
        seconds: Math.round((Date.now() - t0) / 100) / 10,
      };
      await client.from("cbbModelRuns").update({ status: "success", finishedAt: DateTime.utc().toISO(), summary }).eq("id", run.id);
      return summary;
    } catch (e: any) {
      await client.from("cbbModelRuns").update({ status: "error", finishedAt: DateTime.utc().toISO(), error: String(e?.message ?? e) }).eq("id", run.id);
      throw e;
    }
  })();

  if (query.wait === "1" || query.wait === "true") {
    try {
      return { ok: true, runId: run.id, summary: await job };
    } catch (e: any) {
      throw createError({ statusCode: 500, statusMessage: String(e?.message ?? e) });
    }
  }
  runInBackground(event, job.catch((e) => console.error("CBB model run failed", e)));
  return { ok: true, runId: run.id, status: "running" };
});
