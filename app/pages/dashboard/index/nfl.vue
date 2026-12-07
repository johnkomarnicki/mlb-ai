<script setup lang="ts">
import type { Database } from "~~/database.types";

useSeoMeta({
  title: "NFL Predictions - AI-Powered Football Game Predictions",
  description:
    "NFL moneyline and anytime touchdown predictions from a drive-level simulation of every game, compared against the betting market.",
  keywords: "NFL predictions, anytime touchdown, NFL moneyline, football AI, sports analytics",
  ogTitle: "NFL Predictions - Edge AI Bets",
  ogDescription: "Simulation-based NFL moneyline and anytime TD probabilities with market edges and grades.",
  ogType: "website",
  twitterCard: "summary_large_image",
  robots: "index, follow",
});

const client = useSupabaseClient<Database>();

// Latest predicted week
const { data: latest } = await useAsyncData("nfl-dash-latest", async () => {
  const { data } = await client
    .from("nflGamePredictions")
    .select("season, week")
    .order("season", { ascending: false })
    .order("week", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
});

const { data: games } = await useAsyncData("nfl-dash-games", async () => {
  if (!latest.value) return [];
  const { data } = await client
    .from("nflGamePredictions")
    .select("gameId, homeTeam, awayTeam, gameday, gametime, winProbHome, projectedWinner, projectedWinnerProb, projHomeScore, projAwayScore")
    .eq("season", latest.value.season)
    .eq("week", latest.value.week)
    .order("gameday", { ascending: true })
    .order("gametime", { ascending: true })
    .limit(8);
  return data ?? [];
});

const { data: tds } = await useAsyncData("nfl-dash-tds", async () => {
  if (!latest.value) return [];
  const { data } = await client
    .from("nflTdPredictions")
    .select("playerId, playerName, team, opponent, position, headshot, anytimeProb, marketOdds, edge, ev, grade")
    .eq("season", latest.value.season)
    .eq("week", latest.value.week)
    .order("anytimeProb", { ascending: false })
    .limit(60);
  const rows = data ?? [];
  const values = tdBestValues(rows);
  return (values.length ? values : rows).slice(0, 6);
});
</script>

<template>
  <div class="flex flex-col gap-8">
    <div v-if="!latest" class="text-center py-20">
      <h1 class="text-3xl font-bold text-gray-900 mb-2">NFL Predictions</h1>
      <p class="text-gray-600">No predictions yet — check back once this week's model has run.</p>
    </div>

    <template v-else>
      <div>
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-lg font-semibold text-gray-900">Simulated scores · {{ nflWeekLabel(latest.week) }}</h2>
          <UButton variant="link" to="/nfl/moneyline" trailing-icon="i-lucide-arrow-right" label="All games" />
        </div>
        <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <UCard v-for="g in games" :key="g.gameId">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <img :src="nflLogo(g.awayTeam)" class="w-8 h-8 object-contain" />
                <span class="font-bold">{{ g.projAwayScore.toFixed(0) }}</span>
              </div>
              <span class="text-muted text-sm">@</span>
              <div class="flex items-center gap-2">
                <span class="font-bold">{{ g.projHomeScore.toFixed(0) }}</span>
                <img :src="nflLogo(g.homeTeam)" class="w-8 h-8 object-contain" />
              </div>
            </div>
            <p class="text-sm mt-3 text-gray-600">
              {{ g.projectedWinner ?? (g.winProbHome >= 0.5 ? g.homeTeam : g.awayTeam) }}
              {{ fmtPct(g.projectedWinnerProb ?? Math.max(g.winProbHome, 1 - g.winProbHome)) }} to win · {{ kickoffLabel(g.gameday, g.gametime) }}
            </p>
          </UCard>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-lg font-semibold text-gray-900">Anytime TD shortlist</h2>
          <UButton variant="link" to="/nfl/touchdowns" trailing-icon="i-lucide-arrow-right" label="All players" />
        </div>
        <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <UCard v-for="p in tds" :key="p.playerId">
            <div class="flex items-center gap-3">
              <UAvatar :src="p.headshot ?? undefined" :alt="p.playerName" size="lg" />
              <div class="min-w-0">
                <p class="font-bold truncate">{{ p.playerName }}</p>
                <p class="text-xs text-muted">{{ p.position }} · {{ p.team }} vs {{ p.opponent }}</p>
              </div>
              <div class="ml-auto text-right">
                <p class="font-bold">{{ fmtPct(p.anytimeProb) }}</p>
                <p class="text-xs text-muted">{{ p.marketOdds != null ? fmtOdds(p.marketOdds) : "no line" }}</p>
              </div>
            </div>
          </UCard>
        </div>
      </div>
    </template>
  </div>
</template>
