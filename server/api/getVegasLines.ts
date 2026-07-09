import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { fetchVegasLines } from "../utils/fetchVegasLines";
import { todayEastern } from "../utils/mlbStatsHelpers";

// Fetches today's moneylines from The Odds API and stores them in vegasLines,
// keyed by gameId. Runs as its own pipeline step so both the Monte Carlo
// simulation and the n8n prediction call can read consistent odds without
// either one owning the fetch.

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);
  const today = todayEastern();

  const { data: games, error } = await client
    .from("todaysGames")
    .select("gameId, homeTeamName, awayTeamName, gameTime")
    .eq("gameDate", today);

  if (error) {
    throw createError({ statusCode: 500, statusMessage: error.message });
  }
  if (!games?.length) {
    return { message: "No games today" };
  }

  const lines = await fetchVegasLines(games);
  if (!lines.length) {
    return { message: "No odds matched for today's games" };
  }

  const { error: upsertError } = await client
    .from("vegasLines")
    .upsert(lines, { onConflict: "gameId" });

  if (upsertError) {
    console.error("❌ Supabase error:", upsertError.message);
    throw createError({ statusCode: 500, statusMessage: upsertError.message });
  }

  return { message: `✅ Upserted ${lines.length} vegasLines rows` };
});
