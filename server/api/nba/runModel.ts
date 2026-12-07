import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import type { Database } from "../../../database.types";
import { assertModelAdmin } from "../../utils/admin";
import { runInBackground } from "../../utils/background";
import { loadNbaSchedule, loadNbaTeamGames, loadNbaPlayerGames, nbaSeasonFor } from "../../utils/nba/data";
import { fetchNbaGameOdds, fetchNbaProps, matchNbaOdds, type NbaPropLine } from "../../utils/nba/oddsApi";
import { fetchNbaInjuries } from "../../utils/nba/injuries";
import { runNbaDay } from "../../utils/nba/model";

// Runs the NBA model for one day: team ratings + 10,000-run game simulations,
// and points/rebounds/assists projections for every rotation player, priced
// against sportsbook props. Logs to nbaModelRuns.
//
// Query params (all optional):
//   date=YYYY-MM-DD   – Eastern date (default today)
//   includeStarted=1  – also re-predict games already under way
//   props=0           – skip the prop odds requests (3 Odds API credits per game)
//   wait=1            – run synchronously and return the summary
//   key=<NFL_CRON_SECRET>
//
// Suggested schedule: ~11 AM ET (after the data refresh) and ~5:30 PM ET
// (injury reports and prop lines settle closer to tip).

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const query = getQuery(event);
  await assertModelAdmin(event);

  const client = await serverSupabaseServiceRole<Database>(event);
  const date = typeof query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.date)
    ? query.date : DateTime.now().setZone("America/New_York").toISODate()!;
  const season = nbaSeasonFor(DateTime.fromISO(date, { zone: "America/New_York" }));
  const includeStarted = query.includeStarted === "1" || query.includeStarted === "true";
  const withProps = query.props !== "0";

  const { data: run, error: runError } = await client.from("nbaModelRuns").insert({ season, gameDate: date, status: "running" }).select("id").single();
  if (runError) throw createError({ statusCode: 500, statusMessage: runError.message });

  const job = (async () => {
    const t0 = Date.now();
    try {
      const schedule = await loadNbaSchedule(season);
      const [teamGames, playerGames, injuries] = await Promise.all([
        loadNbaTeamGames(season, schedule),
        loadNbaPlayerGames(season),
        fetchNbaInjuries(),
      ]);
      const now = DateTime.utc();
      const slate = schedule.filter((g) => g.dateEt === date && (g.seasonType === 2 || g.seasonType === 3 || g.seasonType === 5)
        && g.status !== "STATUS_CANCELED" && g.status !== "STATUS_POSTPONED"
        && (includeStarted || (g.status === "STATUS_SCHEDULED" && g.startUtc > now)));
      if (!slate.length) throw new Error(`No ${includeStarted ? "" : "upcoming "}NBA games on ${date}`);

      const gameOdds = matchNbaOdds(slate, await fetchNbaGameOdds(config.oddsApiKey as string));
      const props = new Map<number, NbaPropLine[]>();
      if (withProps) {
        const byEvent = await fetchNbaProps(config.oddsApiKey as string, [...gameOdds.values()].map((o) => o.eventId));
        for (const [gameId, o] of gameOdds) props.set(gameId, byEvent.get(o.eventId) ?? []);
      }

      const { gameRows, propRows, table, ratings, hasPriorFiles } = runNbaDay({
        season, date, slate, schedule, teamGames, playerGames, gameOdds, props, injuries: injuries.list,
      });

      const stamp = DateTime.utc().toISO();
      const { error: gErr } = await client.from("nbaGamePredictions").upsert(gameRows.map((r) => ({ ...r, updatedAt: stamp })) as any, { onConflict: "gameId" });
      if (gErr) throw new Error(`nbaGamePredictions: ${gErr.message}`);
      // Replace the prop rows for these games (rotations change with injuries).
      const ids = gameRows.map((r) => r.gameId);
      const { error: dErr } = await client.from("nbaPlayerProps").delete().in("gameId", ids);
      if (dErr) throw new Error(`nbaPlayerProps delete: ${dErr.message}`);
      for (let i = 0; i < propRows.length; i += 500) {
        const { error } = await client.from("nbaPlayerProps").insert(propRows.slice(i, i + 500).map((r) => ({ ...r, updatedAt: stamp })) as any);
        if (error) throw new Error(`nbaPlayerProps: ${error.message}`);
      }
      const { error: tErr } = await client.from("nbaTeamRatings").upsert(table.map((r) => ({ ...r, updatedAt: stamp })) as any, { onConflict: "season,teamId" });
      if (tErr) throw new Error(`nbaTeamRatings: ${tErr.message}`);

      const summary = {
        date, season,
        games: gameRows.length,
        withOdds: gameRows.filter((r) => r.marketSpread != null).length,
        props: propRows.length,
        propsWithLines: propRows.filter((r) => r.line != null).length,
        values: propRows.filter((r) => r.isValue).length,
        injuryReport: injuries.ok ? injuries.list.length : "unavailable",
        priorFiles: hasPriorFiles,
        leagueEfficiency: Math.round(ratings.mu * 10) / 10,
        seconds: Math.round((Date.now() - t0) / 100) / 10,
      };
      await client.from("nbaModelRuns").update({ status: "success", finishedAt: DateTime.utc().toISO(), summary }).eq("id", run.id);
      return summary;
    } catch (e: any) {
      await client.from("nbaModelRuns").update({ status: "error", finishedAt: DateTime.utc().toISO(), error: String(e?.message ?? e) }).eq("id", run.id);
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
  runInBackground(event, job.catch((e) => console.error("NBA model run failed", e)));
  return { ok: true, runId: run.id, status: "running" };
});
