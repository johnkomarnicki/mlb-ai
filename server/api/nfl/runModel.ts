import { serverSupabaseServiceRole } from "#supabase/server";
import { assertModelAdmin } from "../../utils/admin";
import { runInBackground } from "../../utils/background";
import { DateTime } from "luxon";
import type { Database } from "../../../database.types";
import {
  loadSchedule, loadPlayByPlay, loadPlayerWeeks, loadTeamWeeks, loadInjuries, loadSnapCounts,
  type NflScheduleGame,
} from "../../utils/nfl/data";
import { runNflWeek, MODEL_VERSION } from "../../utils/nfl/model";
import { fetchNflGameOdds, fetchNflTdOdds } from "../../utils/nfl/oddsApi";
import { fetchGameWeather, kickoffUtc } from "../../utils/nfl/weather";

// Runs the NFL moneyline + anytime-TD model for one week and stores the
// results. Runs in the background by default (the full pipeline downloads
// ~25MB of nflverse data and simulates every game 10k times, which can take
// longer than Heroku's 30s router timeout) and logs progress to nflModelRuns.
//
// Query params (all optional):
//   season, week          – defaults to the next week with unplayed games
//   includeStarted=1      – also re-predict games that already kicked off
//                           (otherwise in-progress games keep their pre-game
//                           prediction instead of picking up live odds)
//   wait=1                – run synchronously and return the summary
//   key=<NFL_CRON_SECRET> – for schedulers; otherwise the admin must be signed in
//
// Suggested schedule: Wednesday morning (after nflverse refreshes stats and
// lines open) and Sunday ~10:30 AM ET (final injury designations + odds).


function currentSeason(): number {
  const now = DateTime.now().setZone("America/New_York");
  return now.month >= 3 ? now.year : now.year - 1;
}

function nextWeek(schedule: NflScheduleGame[], season: number): number | null {
  const open = schedule.filter((g) => g.season === season && (g.homeScore == null || g.awayScore == null));
  if (!open.length) return null;
  return Math.min(...open.map((g) => g.week));
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const query = getQuery(event);

  await assertModelAdmin(event);

  const client = await serverSupabaseServiceRole<Database>(event);
  const season = query.season ? Number(query.season) : currentSeason();
  const includeStarted = query.includeStarted === "1" || query.includeStarted === "true";

  const { data: run, error: runError } = await client
    .from("nflModelRuns")
    .insert({ season, status: "running" })
    .select("id")
    .single();
  if (runError) throw createError({ statusCode: 500, statusMessage: runError.message });

  const job = (async () => {
    const t0 = Date.now();
    try {
      const [schedule, plays, playerWeeks, priorPlayerWeeks, priorTeamWeeks, injuries, snaps] = await Promise.all([
        loadSchedule([season]),
        loadPlayByPlay(season),
        loadPlayerWeeks(season),
        loadPlayerWeeks(season - 1).catch(() => []),
        loadTeamWeeks(season - 1).catch(() => []),
        loadInjuries(season),
        loadSnapCounts(season),
      ]);

      const week = query.week ? Number(query.week) : nextWeek(schedule, season);
      if (week == null) throw new Error(`No unplayed games left in ${season}`);

      const now = DateTime.utc();
      const slate = schedule.filter((g) => g.season === season && g.week === week);
      const target = includeStarted ? slate : slate.filter((g) => kickoffUtc(g) > now);
      if (!target.length) throw new Error(`Every week ${week} game has already kicked off (use includeStarted=1 to backfill)`);

      // Live odds: one slate call + one anytime-TD call per targeted event.
      const gameOdds = (await fetchNflGameOdds(config.oddsApiKey as string)).filter((o) =>
        target.some((g) => g.homeTeam === o.homeTeam && g.awayTeam === o.awayTeam)
      );
      const tdOdds = await fetchNflTdOdds(config.oddsApiKey as string, gameOdds.map((o) => o.eventId));

      const { games, players, state } = await runNflWeek(
        { season, week, schedule, plays, priorTeamWeeks, playerWeeks, priorPlayerWeeks, injuries, snaps },
        {
          gameOdds,
          tdOdds,
          gameIds: target.map((g) => g.gameId),
          weatherFor: (g) => fetchGameWeather(g, config.openweatherApiKey as string),
          iterations: 10000,
        }
      );

      const stamp = DateTime.utc().toISO();
      if (games.length) {
        const { error } = await client
          .from("nflGamePredictions")
          .upsert(games.map(({ tdSims, ...g }) => ({ ...g, updatedAt: stamp })) as any, { onConflict: "gameId" });
        if (error) throw new Error(`nflGamePredictions: ${error.message}`);

        // Per-simulation TD flags for the parlay builder (own table: it's ~25 KB a game).
        const sims = games.filter((g) => g.tdSims).map((g) => ({
          gameId: g.gameId, season: g.season, week: g.week, n: g.tdSims!.n, players: g.tdSims!.players, updatedAt: stamp,
        }));
        if (sims.length) {
          const { error: simError } = await client.from("nflParlaySims").upsert(sims as any, { onConflict: "gameId" });
          if (simError) throw new Error(`nflParlaySims: ${simError.message}`);
        }

        // Replace the player rows for these games (the active roster changes week to week).
        const ids = games.map((g) => g.gameId);
        const { error: delError } = await client.from("nflTdPredictions").delete().in("gameId", ids);
        if (delError) throw new Error(`nflTdPredictions delete: ${delError.message}`);
        for (let i = 0; i < players.length; i += 500) {
          const { error: insError } = await client
            .from("nflTdPredictions")
            .insert(players.slice(i, i + 500).map((p) => ({ ...p, updatedAt: stamp })) as any);
          if (insError) throw new Error(`nflTdPredictions: ${insError.message}`);
        }
      }

      const ratingRows = [...state.ratings.values()].map((r) => ({
        season,
        week,
        team: r.team,
        games: r.games,
        offStrength: +r.offStrength.toFixed(4),
        defStrength: +r.defStrength.toFixed(4),
        netPtsPerGame: +((r.offStrength - r.defStrength) * r.drivesPerGame).toFixed(2),
        offEpa: +r.offEpa.toFixed(4),
        defEpa: +r.defEpa.toFixed(4),
        rating: r as any,
      }));
      const { error: ratingError } = await client
        .from("nflTeamRatings")
        .upsert(ratingRows, { onConflict: "season,week,team" });
      if (ratingError) throw new Error(`nflTeamRatings: ${ratingError.message}`);

      const summary = {
        week,
        modelVersion: MODEL_VERSION,
        games: games.length,
        players: players.length,
        gamesWithOdds: gameOdds.length,
        playersWithOdds: players.filter((p) => p.marketOdds != null).length,
        skippedStarted: slate.length - target.length,
        seconds: Math.round((Date.now() - t0) / 1000),
      };
      await client
        .from("nflModelRuns")
        .update({ status: "success", week, finishedAt: DateTime.utc().toISO(), summary })
        .eq("id", run.id);
      return summary;
    } catch (err: any) {
      console.error("NFL model run failed", err);
      await client
        .from("nflModelRuns")
        .update({ status: "error", finishedAt: DateTime.utc().toISO(), error: String(err?.message ?? err) })
        .eq("id", run.id);
      throw err;
    }
  })();

  if (query.wait === "1" || query.wait === "true") {
    try {
      return { runId: run.id, status: "success", summary: await job };
    } catch (err: any) {
      throw createError({ statusCode: 500, statusMessage: err?.message ?? "NFL model failed" });
    }
  }

  runInBackground(event, job.catch(() => {})); // logged to nflModelRuns
  setResponseStatus(event, 202);
  return { runId: run.id, status: "running", season };
});
