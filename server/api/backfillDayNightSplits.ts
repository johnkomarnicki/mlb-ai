import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { isDayGame } from "../utils/mlbStatsHelpers";

// One-time manual backfill: `games` predates the `isDayGame` column, so
// historical rows need it derived from the MLB schedule endpoint after the
// fact. Not part of the daily cron — trigger by hand, once.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);

  const { data: pendingGames, error: fetchError } = await client
    .from("games")
    .select("gameDate")
    .is("isDayGame", null);

  if (fetchError) return { error: fetchError };
  if (!pendingGames?.length) return { success: true, datesProcessed: 0 };

  const distinctDates = [
    ...new Set(
      pendingGames
        .map((g: { gameDate: string | null }) => g.gameDate)
        .filter((d: string | null): d is string => !!d)
    ),
  ].sort();

  let datesProcessed = 0;
  let gamesUpdated = 0;
  const errors: unknown[] = [];

  for (const date of distinctDates) {
    try {
      const scheduleRes: any = await $fetch(
        `https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=${date}`
      );

      for (const scheduleDate of scheduleRes.dates || []) {
        for (const game of scheduleDate.games || []) {
          const { error: updateError } = await client
            .from("games")
            .update({ isDayGame: isDayGame(game.gameDate) })
            .eq("gameId", game.gamePk);

          if (updateError) errors.push({ gameId: game.gamePk, updateError });
          else gamesUpdated++;
        }
      }
    } catch (err) {
      errors.push({ date, err });
    }

    datesProcessed++;
    await sleep(250);
  }

  return { success: errors.length === 0, datesProcessed, gamesUpdated, errors };
});
