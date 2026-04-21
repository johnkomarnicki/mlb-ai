import { streamText, tool, stepCountIs, convertToModelMessages } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";
import { serverSupabaseServiceRole } from "#supabase/server";

export default defineEventHandler(async (event) => {
  const { messages } = await readBody(event);
  const supabase = serverSupabaseServiceRole(event);
  const config = useRuntimeConfig(event);

  const openai = createOpenAI({ apiKey: config.openaiApiKey });
  const today = new Date().toLocaleDateString("en-US");

  const modelMessages = await convertToModelMessages(messages);

  const result = streamText({
    model: openai("gpt-4o"),
    system: `You are an expert MLB baseball analytics assistant with access to a live database of game stats, AI predictions, and historical results.

Today's date is ${today}.

When answering questions, always use the available tools to pull real data first — never make up stats. Be conversational, specific, and cite actual numbers.

Database overview:
- gamePredictions: AI model picks with grades (A+ = highest confidence → F = lowest), predicted scores, projected winners, and Vegas odds
- recentTeamPerformance: Aggregated team stats over the last 14 games (batting avg, OPS, OBP, SLG, runs/game, pitcher ERA/WHIP, bullpen ERA)
- pitcherStats: Individual pitcher stats per start — ERA, WHIP, K/9, BB/9, HR/9, innings pitched
- games: Final scores and results for past games
- teamStats: Per-game team statistics`,

    messages: modelMessages,

    tools: {
      get_todays_predictions: tool({
        description:
          "Get the AI model's predictions for today's MLB games, including grades, predicted scores, and projected winners",
        inputSchema: z.object({}),
        execute: async () => {
          const { data } = await (supabase as any)
            .from("gamePredictions")
            .select(
              "homeTeamName, awayTeamName, homeTeamId, awayTeamId, predictedHomeScore, predictedAwayScore, teamEdgeName, grade, vegasOdds, summary"
            )
            .eq("gameDate", today)
            .order("grade", { ascending: true });
          return data ?? [];
        },
      }),

      get_predictions_by_date: tool({
        description:
          "Get AI model predictions for a specific date, including results if the games have been played",
        inputSchema: z.object({
          date: z.string().describe('Date in M/D/YYYY format, e.g. "4/13/2026"'),
        }),
        execute: async ({ date }) => {
          const { data } = await (supabase as any)
            .from("gamePredictions")
            .select(
              "homeTeamName, awayTeamName, predictedHomeScore, predictedAwayScore, teamEdgeName, grade, winningTeam, vegasOdds"
            )
            .eq("gameDate", date)
            .order("grade", { ascending: true });
          return data ?? [];
        },
      }),

      get_team_performance: tool({
        description:
          "Get a team's recent batting and pitching performance aggregated over the last 14 games",
        inputSchema: z.object({
          teamName: z
            .string()
            .describe(
              'Full or partial team name, e.g. "Yankees", "Red Sox", "Cubs"'
            ),
        }),
        execute: async ({ teamName }) => {
          const { data } = await (supabase as any)
            .from("recentTeamPerformance")
            .select(
              "teamName, battingAvg, obp, slg, ops, runsPerGame, hitsPerGame, homeRunsPerGame, strikeoutsPerGame, walksPerGame, pitcherEra, pitcherWhip, pitcherSo9, pitcherBb9, bullpenEra, bullpenWhip, bullpenSo9"
            )
            .ilike("teamName", `%${teamName}%`);
          return data ?? [];
        },
      }),

      get_pitcher_stats: tool({
        description:
          "Get recent start-by-start pitching statistics for a specific starting pitcher",
        inputSchema: z.object({
          pitcherName: z
            .string()
            .describe(
              'Full or partial pitcher name, e.g. "Cole", "Scherzer", "Webb"'
            ),
        }),
        execute: async ({ pitcherName }) => {
          const { data } = await (supabase as any)
            .from("pitcherStats")
            .select(
              "pitcherName, teamName, gameDate, era, whip, so9, bb9, hr9, inningsPitched, wins, losses"
            )
            .ilike("pitcherName", `%${pitcherName}%`)
            .eq("isStarter", true)
            .order("gameDate", { ascending: false })
            .limit(10);
          return data ?? [];
        },
      }),

      get_recent_results: tool({
        description:
          "Get recent game results and final scores, optionally filtered by team",
        inputSchema: z.object({
          teamName: z
            .string()
            .optional()
            .describe("Filter by team name (optional)"),
          limit: z
            .number()
            .optional()
            .describe("Number of games to return, default 10"),
        }),
        execute: async ({ teamName, limit }) => {
          let query = (supabase as any)
            .from("games")
            .select(
              "gameDate, homeTeam, awayTeam, homeScore, awayScore, homeWin"
            )
            .order("gameDate", { ascending: false })
            .limit(limit ?? 10);

          if (teamName) {
            query = query.or(
              `homeTeam.ilike.%${teamName}%,awayTeam.ilike.%${teamName}%`
            );
          }

          const { data } = await query;
          return data ?? [];
        },
      }),
    },

    stopWhen: stepCountIs(5),
  });

  return result.toUIMessageStreamResponse();
});
