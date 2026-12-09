<script setup lang="ts">
import type { Database } from "~~/database.types";
// Redirect if not admin
const user = useSupabaseUser();

if (!user.value || user.value.email !== "johnkomarnickicontact@gmail.com") {
  throw createError({
    statusCode: 403,
    statusMessage: "Access Denied",
  });
}

const client = useSupabaseClient();
const toast = useToast();

// 2025 MLB season accuracy
type AccuracyRow = { teamEdgeId: number | null; winningTeam: number | null };

const { data: seasonStats, refresh: refreshAccuracy } = await useAsyncData(
  "season-accuracy",
  async () => {
    const { data, error } = await client
      .from("gamePredictions")
      .select("teamEdgeId, winningTeam")
      .gte("gameDate", "2025-03-27")
      .not("winningTeam", "is", null);

    if (error) throw error;

    const rows = (data ?? []) as AccuracyRow[];
    const total = rows.length;
    const correct = rows.filter((g) => g.winningTeam === g.teamEdgeId).length;
    return {
      total,
      correct,
      pct: total > 0 ? Math.round((correct / total) * 100) : null,
    };
  },
);

// Monte Carlo simulation accuracy, evaluated by evaluateSimulationResults.ts
type SimEvalRow = {
  pickCorrect: boolean | null;
  winProbHome: number;
  winningTeam: number | null;
  totalScoreError: number | null;
  todaysGames: { gameDate: string; homeTeamId: number } | null;
};

const { data: simulationStats, refresh: refreshSimulationAccuracy } =
  await useAsyncData("simulation-accuracy", async () => {
    const { data, error } = await client
      .from("simulationResults")
      .select(
        "pickCorrect, winProbHome, winningTeam, totalScoreError, todaysGames(gameDate, homeTeamId)",
      )
      .not("pickCorrect", "is", null);

    if (error) throw error;

    const rows = (data ?? []) as unknown as SimEvalRow[];
    const total = rows.length;
    const correct = rows.filter((g) => g.pickCorrect === true).length;

    let brierSum = 0;
    let scoreErrorSum = 0;
    let scoreErrorCount = 0;
    const byDay = new Map<string, { n: number; correct: number }>();

    for (const row of rows) {
      const actualHomeWin = row.winningTeam === row.todaysGames?.homeTeamId;
      brierSum += (row.winProbHome - (actualHomeWin ? 1 : 0)) ** 2;

      if (row.totalScoreError != null) {
        scoreErrorSum += row.totalScoreError;
        scoreErrorCount++;
      }

      const day = row.todaysGames?.gameDate;
      if (day) {
        const bucket = byDay.get(day) ?? { n: 0, correct: 0 };
        bucket.n++;
        if (row.pickCorrect) bucket.correct++;
        byDay.set(day, bucket);
      }
    }

    const daily = [...byDay.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 14)
      .map(([day, bucket]) => ({
        day,
        n: bucket.n,
        pct: Math.round((bucket.correct / bucket.n) * 100),
      }));

    return {
      total,
      correct,
      pct: total > 0 ? Math.round((correct / total) * 100) : null,
      brier: total > 0 ? +(brierSum / total).toFixed(3) : null,
      scoreMAE:
        scoreErrorCount > 0
          ? +(scoreErrorSum / scoreErrorCount).toFixed(2)
          : null,
      daily,
    };
  });

const lastRunLabel = ref<string | null>(null);
const lastRunWorkflow = ref<string | null>(null);
const totalRuns = ref(0);

function recordRun(workflowName: string) {
  lastRunLabel.value = "Just now";
  lastRunWorkflow.value = workflowName;
  totalRuns.value++;
  refreshAccuracy();
}

const loadingMLBModel = ref(false);
async function runMlbModel() {
  loadingMLBModel.value = true;
  try {
    await $fetch("/api/getMLBDailyMatchUps", { method: "GET" });
    await $fetch("/api/getMLBStats", { method: "GET" });
    await $fetch("/api/getMLBRecentPerformance", { method: "GET" });
    await $fetch("/api/getBullpenAvailability", { method: "GET" });
    await $fetch("/api/getVegasLines", { method: "GET" });
    await Promise.all([
      $fetch("/api/runMonteCarloSimulation", { method: "GET" }),
      $fetch(
        "https://johnkomarnicki.app.n8n.cloud/webhook/f01b7703-b14c-4e3e-b75d-e12f8ba81e13",
        { method: "GET" },
      ),
    ]);
    recordRun("MLB Model Workflow");
    toast.add({ title: "Success!", color: "primary" });
  } catch {
    toast.add({ title: "Error: Model unsuccessful", color: "error" });
  } finally {
    loadingMLBModel.value = false;
  }
}

const loadingMLBMatchups = ref(false);
async function runMlbMatchups() {
  loadingMLBMatchups.value = true;
  try {
    await $fetch("/api/getMLBDailyMatchUps", { method: "GET" });
    recordRun("MLB Model Matchups");
    toast.add({ title: "Success!", color: "primary" });
  } catch {
    toast.add({ title: "Error: Model unsuccessful", color: "error" });
  } finally {
    loadingMLBMatchups.value = false;
  }
}

const loadingMLBOutcomes = ref(false);
async function runMlbOutcome() {
  loadingMLBOutcomes.value = true;
  try {
    await $fetch("/api/evaluatePredictions", { method: "GET" });
    await $fetch("/api/evaluateSimulationResults", { method: "GET" });
    recordRun("MLB Model Outcomes");
    refreshSimulationAccuracy();
    toast.add({ title: "Success!", color: "primary" });
  } catch {
    toast.add({ title: "Error: Model unsuccessful", color: "error" });
  } finally {
    loadingMLBOutcomes.value = false;
  }
}

const loadingMLBRecentPerformance = ref(false);
async function runMlbRecentPerformance() {
  loadingMLBRecentPerformance.value = true;
  try {
    await $fetch("/api/getMLBRecentPerformance", { method: "GET" });
    recordRun("MLB Recent Performance");
    toast.add({ title: "Success!", color: "primary" });
  } catch {
    toast.add({ title: "Error: Model unsuccessful", color: "error" });
  } finally {
    loadingMLBRecentPerformance.value = false;
  }
}

// --- NFL model (runs as a background job; progress is logged to nflModelRuns) ---
const nflClient = useSupabaseClient<Database>();
const loadingNflModel = ref(false);
const nflRunStatus = ref<string | null>(null);

const { data: lastNflRun, refresh: refreshNflRun } = await useAsyncData("nfl-last-run", async () => {
  const { data } = await nflClient
    .from("nflModelRuns")
    .select("*")
    .order("startedAt", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
});

async function runNflModel() {
  loadingNflModel.value = true;
  nflRunStatus.value = "Starting…";
  try {
    const { runId } = await $fetch<{ runId: string }>("/api/nfl/runModel", { method: "POST" });
    const started = Date.now();
    while (Date.now() - started < 6 * 60 * 1000) {
      await new Promise((r) => setTimeout(r, 4000));
      const { data } = await nflClient.from("nflModelRuns").select("*").eq("id", runId).single();
      if (data?.status === "success") {
        const s = data.summary as any;
        nflRunStatus.value = `Week ${s?.week}: ${s?.games} games, ${s?.players} players (${s?.gamesWithOdds} games with odds) in ${s?.seconds}s`;
        recordRun("NFL Model");
        toast.add({ title: "NFL model finished", color: "primary" });
        return;
      }
      if (data?.status === "error") throw new Error(data.error ?? "NFL model failed");
      nflRunStatus.value = `Running… ${Math.round((Date.now() - started) / 1000)}s`;
    }
    throw new Error("Still running after 6 minutes — check nflModelRuns");
  } catch (err: any) {
    nflRunStatus.value = err?.data?.statusMessage ?? err?.message ?? "Failed";
    toast.add({ title: `NFL model: ${nflRunStatus.value}`, color: "error" });
  } finally {
    loadingNflModel.value = false;
    refreshNflRun();
  }
}

const loadingNflEval = ref(false);
async function gradeNflResults() {
  loadingNflEval.value = true;
  try {
    const res = await $fetch<{ evaluatedGames: number; evaluatedPlayers: number; waitingOnStats?: string[] }>("/api/nfl/evaluate");
    recordRun("NFL Outcomes");
    toast.add({
      title: `Graded ${res.evaluatedGames} games, ${res.evaluatedPlayers} player props${res.waitingOnStats?.length ? ` (${res.waitingOnStats.length} waiting on player stats)` : ""}`,
      color: "primary",
    });
  } catch {
    toast.add({ title: "Error grading NFL results", color: "error" });
  } finally {
    loadingNflEval.value = false;
  }
}
// --- CBB model (background job; progress in cbbModelRuns) ---
const loadingCbbModel = ref(false);
const cbbRunStatus = ref<string | null>(null);
const { data: lastCbbRun, refresh: refreshCbbRun } = await useAsyncData("cbb-last-run", async () => {
  const { data } = await nflClient.from("cbbModelRuns").select("*").order("startedAt", { ascending: false }).limit(1).maybeSingle();
  return data;
});

async function runCbbModel() {
  loadingCbbModel.value = true;
  cbbRunStatus.value = "Starting…";
  try {
    const { runId } = await $fetch<{ runId: number }>("/api/cbb/runModel", { method: "POST" });
    const started = Date.now();
    while (Date.now() - started < 4 * 60 * 1000) {
      await new Promise((r) => setTimeout(r, 3000));
      const { data } = await nflClient.from("cbbModelRuns").select("*").eq("id", runId).single();
      if (data?.status === "success") {
        const s = data.summary as any;
        cbbRunStatus.value = `${s?.date}: ${s?.games} games (${s?.withOdds} with odds) in ${s?.seconds}s`;
        recordRun("CBB Model");
        toast.add({ title: "CBB model finished", color: "primary" });
        return;
      }
      if (data?.status === "error") throw new Error(data.error ?? "CBB model failed");
      cbbRunStatus.value = `Running… ${Math.round((Date.now() - started) / 1000)}s`;
    }
    throw new Error("Still running after 4 minutes — check cbbModelRuns");
  } catch (err: any) {
    cbbRunStatus.value = err?.data?.statusMessage ?? err?.message ?? "Failed";
    toast.add({ title: `CBB model: ${cbbRunStatus.value}`, color: "error" });
  } finally {
    loadingCbbModel.value = false;
    refreshCbbRun();
  }
}

const loadingCbbLines = ref(false);
async function backfillCbbLines() {
  loadingCbbLines.value = true;
  try {
    let total = 0;
    for (let round = 0; round < 8; round++) {
      const res = await $fetch<{ fetched: number; remaining: number; teamsUpdated: number; failed: number; lastError: string | null }>("/api/cbb/backfillLines?limit=400");
      total += res.fetched;
      cbbRunStatus.value = `Lines: ${total} games added, ${res.remaining} left · ${res.teamsUpdated} teams updated${res.failed ? ` · ${res.failed} downloads failed (${res.lastError})` : ""}`;
      if (res.remaining === 0) break;
      if (res.fetched === 0) throw new Error(cbbRunStatus.value);
    }
    toast.add({ title: "CBB lines and ATS records updated", color: "primary" });
  } catch (err: any) {
    toast.add({ title: `CBB lines: ${err?.data?.statusMessage ?? err?.message ?? "failed"}`, color: "error" });
  } finally {
    loadingCbbLines.value = false;
  }
}

const loadingCbbEval = ref(false);
async function gradeCbbResults() {
  loadingCbbEval.value = true;
  try {
    const res = await $fetch<{ graded: number }>("/api/cbb/evaluate");
    recordRun("CBB Outcomes");
    toast.add({ title: `Graded ${res.graded} CBB games`, color: "primary" });
  } catch {
    toast.add({ title: "Error grading CBB results", color: "error" });
  } finally {
    loadingCbbEval.value = false;
  }
}
// --- NBA model (background job; progress in nbaModelRuns) ---
const loadingNbaModel = ref(false);
const nbaRunStatus = ref<string | null>(null);
const { data: lastNbaRun, refresh: refreshNbaRun } = await useAsyncData("nba-last-run", async () => {
  const { data } = await nflClient.from("nbaModelRuns").select("*").order("startedAt", { ascending: false }).limit(1).maybeSingle();
  return data;
});

async function runNbaModel() {
  loadingNbaModel.value = true;
  nbaRunStatus.value = "Starting…";
  try {
    const { runId } = await $fetch<{ runId: number }>("/api/nba/runModel", { method: "POST" });
    const started = Date.now();
    while (Date.now() - started < 4 * 60 * 1000) {
      await new Promise((r) => setTimeout(r, 3000));
      const { data } = await nflClient.from("nbaModelRuns").select("*").eq("id", runId).single();
      if (data?.status === "success") {
        const s = data.summary as any;
        nbaRunStatus.value = `${s?.date}: ${s?.games} games, ${s?.propsWithLines} props with lines, ${s?.values} values in ${s?.seconds}s`;
        recordRun("NBA Model");
        toast.add({ title: "NBA model finished", color: "primary" });
        return;
      }
      if (data?.status === "error") throw new Error(data.error ?? "NBA model failed");
      nbaRunStatus.value = `Running… ${Math.round((Date.now() - started) / 1000)}s`;
    }
    throw new Error("Still running after 4 minutes — check nbaModelRuns");
  } catch (err: any) {
    nbaRunStatus.value = err?.data?.statusMessage ?? err?.message ?? "Failed";
    toast.add({ title: `NBA model: ${nbaRunStatus.value}`, color: "error" });
  } finally {
    loadingNbaModel.value = false;
    refreshNbaRun();
  }
}

const loadingNbaEval = ref(false);
async function gradeNbaResults() {
  loadingNbaEval.value = true;
  try {
    const res = await $fetch<{ gradedGames: number; gradedProps: number }>("/api/nba/evaluate");
    recordRun("NBA Outcomes");
    toast.add({ title: `Graded ${res.gradedGames} NBA games, ${res.gradedProps} props`, color: "primary" });
  } catch {
    toast.add({ title: "Error grading NBA results", color: "error" });
  } finally {
    loadingNbaEval.value = false;
  }
}
</script>

<template>
  <div class="py-12 md:py-16 px-4">
    <div class="container mx-auto">
      <!-- Header -->
      <div class="mb-8">
        <h1 class="text-3xl font-bold text-gray-900">Model Management</h1>
        <p class="text-gray-500 mt-1">
          Run and manage your MLB and NFL prediction models
        </p>
      </div>

      <!-- Action Cards Grid -->
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <!-- Run Entire MLB Model -->
        <UCard>
          <div class="flex items-start gap-3 mb-6">
            <div class="p-2 bg-primary-50 rounded-lg shrink-0">
              <UIcon name="i-heroicons-play" class="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 class="font-semibold text-gray-900">
                Run Entire MLB Model Workflow
              </h3>
              <p class="text-sm text-gray-500 mt-0.5">
                Execute the complete end-to-end MLB prediction pipeline
              </p>
            </div>
          </div>
          <UButton
            block
            size="lg"
            icon="i-heroicons-play"
            @click="runMlbModel"
            :loading="loadingMLBModel"
            label="Run MLB Model"
          />
        </UCard>

        <!-- MLB Model Recent Performance -->
        <UCard>
          <div class="flex items-start gap-3 mb-6">
            <div class="p-2 bg-secondary-50 rounded-lg shrink-0">
              <UIcon
                name="i-heroicons-arrow-trending-up"
                class="w-5 h-5 text-secondary"
              />
            </div>
            <div>
              <h3 class="font-semibold text-gray-900">
                MLB Model Recent Performance
              </h3>
              <p class="text-sm text-gray-500 mt-0.5">
                Analyze recent model accuracy and prediction metrics
              </p>
            </div>
          </div>
          <UButton
            block
            size="lg"
            color="secondary"
            icon="i-heroicons-play"
            @click="runMlbRecentPerformance"
            :loading="loadingMLBRecentPerformance"
            label="Run MLB Matchups"
          />
        </UCard>

        <!-- MLB Model Matchups -->
        <UCard>
          <div class="flex items-start gap-3 mb-6">
            <div class="p-2 bg-neutral-100 rounded-lg shrink-0">
              <UIcon
                name="i-heroicons-user-group"
                class="w-5 h-5 text-neutral-600"
              />
            </div>
            <div>
              <h3 class="font-semibold text-gray-900">MLB Model Matchups</h3>
              <p class="text-sm text-gray-500 mt-0.5">
                Generate predictions for upcoming MLB games
              </p>
            </div>
          </div>
          <UButton
            block
            size="lg"
            color="neutral"
            icon="i-heroicons-play"
            @click="runMlbMatchups"
            :loading="loadingMLBMatchups"
            label="Run MLB Matchups"
          />
        </UCard>

        <!-- MLB Model Outcomes -->
        <UCard>
          <div class="flex items-start gap-3 mb-6">
            <div class="p-2 bg-warning-50 rounded-lg shrink-0">
              <UIcon
                name="i-heroicons-chart-bar"
                class="w-5 h-5 text-warning"
              />
            </div>
            <div>
              <h3 class="font-semibold text-gray-900">MLB Model Outcomes</h3>
              <p class="text-sm text-gray-500 mt-0.5">
                Process and analyze game results and predictions
              </p>
            </div>
          </div>
          <UButton
            block
            size="lg"
            color="warning"
            icon="i-heroicons-play"
            @click="runMlbOutcome"
            :loading="loadingMLBOutcomes"
            label="Run MLB Outcomes"
          />
        </UCard>
      </div>

      <!-- NFL Model -->
      <UCard class="mb-6">
        <div class="flex flex-col md:flex-row md:items-center gap-4">
          <div class="flex items-start gap-3 flex-1">
            <div class="p-2 bg-primary-50 rounded-lg shrink-0">
              <UIcon name="i-lucide-trophy" class="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 class="font-semibold text-gray-900">NFL Model (Moneyline + Anytime TD)</h3>
              <p class="text-sm text-gray-500 mt-0.5">
                Pulls nflverse play-by-play, injuries, snaps, live odds and kickoff weather, then simulates the next week's unplayed games.
                Best run Wednesday and again Sunday morning after final injury reports.
              </p>
              <p class="text-xs text-gray-500 mt-1" v-if="nflRunStatus || lastNflRun">
                {{ nflRunStatus ?? `Last run: ${lastNflRun?.status} · ${new Date(lastNflRun!.startedAt).toLocaleString()}${lastNflRun?.error ? ` · ${lastNflRun.error}` : ""}` }}
              </p>
            </div>
          </div>
          <div class="flex gap-2 shrink-0">
            <UButton size="lg" icon="i-heroicons-play" :loading="loadingNflModel" label="Run NFL Model" @click="runNflModel" />
            <UButton size="lg" color="warning" variant="subtle" icon="i-heroicons-chart-bar" :loading="loadingNflEval" label="Grade NFL Results" @click="gradeNflResults" />
            <UButton size="lg" color="neutral" variant="ghost" to="/nfl/moneyline" label="View" />
          </div>
        </div>
      </UCard>

      <!-- CBB Model -->
      <UCard class="mb-6">
        <div class="flex flex-col md:flex-row md:items-center gap-4">
          <div class="flex items-start gap-3 flex-1">
            <div class="p-2 bg-primary-50 rounded-lg shrink-0">
              <UIcon name="i-lucide-dribbble" class="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 class="font-semibold text-gray-900">College Basketball Model (simulated scores)</h3>
              <p class="text-sm text-gray-500 mt-0.5">
                Fits tempo-free team ratings on every D1 game so far, then simulates today's games 10,000 times. Data refreshes ~7 AM ET; run after that.
              </p>
              <p class="text-xs text-gray-500 mt-1" v-if="cbbRunStatus || lastCbbRun">
                {{ cbbRunStatus ?? `Last run: ${lastCbbRun?.status} · ${new Date(lastCbbRun!.startedAt).toLocaleString()}${lastCbbRun?.error ? ` · ${lastCbbRun.error}` : ""}` }}
              </p>
            </div>
          </div>
          <div class="flex gap-2 shrink-0">
            <UButton size="lg" icon="i-heroicons-play" :loading="loadingCbbModel" label="Run CBB Model" @click="runCbbModel" />
            <UButton size="lg" color="warning" variant="subtle" icon="i-heroicons-chart-bar" :loading="loadingCbbEval" label="Grade CBB Results" @click="gradeCbbResults" />
            <UButton size="lg" color="neutral" variant="subtle" icon="i-heroicons-scale" :loading="loadingCbbLines" label="Backfill Lines (ATS)" @click="backfillCbbLines" />
          </div>
        </div>
      </UCard>

      <!-- NBA Model -->
      <UCard class="mb-6">
        <div class="flex flex-col md:flex-row md:items-center gap-4">
          <div class="flex items-start gap-3 flex-1">
            <div class="p-2 bg-primary-50 rounded-lg shrink-0">
              <UIcon name="i-lucide-circle-dot" class="w-5 h-5 text-primary" />
            </div>
            <div>
              <h3 class="font-semibold text-gray-900">NBA Model (games + player props)</h3>
              <p class="text-sm text-gray-500 mt-0.5">
                Team ratings with rest and tonight's lineups, 10,000-run game simulations, and points/rebounds/assists projections priced against sportsbook props. Best ~11 AM and again ~5:30 PM ET.
              </p>
              <p class="text-xs text-gray-500 mt-1" v-if="nbaRunStatus || lastNbaRun">
                {{ nbaRunStatus ?? `Last run: ${lastNbaRun?.status} · ${new Date(lastNbaRun!.startedAt).toLocaleString()}${lastNbaRun?.error ? ` · ${lastNbaRun.error}` : ""}` }}
              </p>
            </div>
          </div>
          <div class="flex gap-2 shrink-0">
            <UButton size="lg" icon="i-heroicons-play" :loading="loadingNbaModel" label="Run NBA Model" @click="runNbaModel" />
            <UButton size="lg" color="warning" variant="subtle" icon="i-heroicons-chart-bar" :loading="loadingNbaEval" label="Grade NBA Results" @click="gradeNbaResults" />
          </div>
        </div>
      </UCard>

      <!-- Stats Row -->
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <UCard>
          <div class="flex items-center justify-between mb-2">
            <span class="text-sm text-gray-500">Last Run</span>
            <div
              class="w-2 h-2 rounded-full"
              :class="lastRunLabel ? 'bg-green-500' : 'bg-gray-300'"
            />
          </div>
          <p class="text-2xl font-bold text-gray-900">
            {{ lastRunLabel ?? "—" }}
          </p>
          <p class="text-sm text-gray-500 mt-1">
            {{ lastRunWorkflow ?? "No runs this session" }}
          </p>
        </UCard>

        <UCard>
          <div class="mb-2">
            <span class="text-sm text-gray-500">Total Runs</span>
          </div>
          <p class="text-2xl font-bold text-gray-900">{{ totalRuns }}</p>
          <p class="text-sm text-gray-500 mt-1">This session</p>
        </UCard>

        <UCard>
          <div class="mb-2">
            <span class="text-sm text-gray-500">2025 Season Accuracy</span>
          </div>
          <p class="text-2xl font-bold text-gray-900">
            {{ seasonStats?.pct != null ? `${seasonStats.pct}%` : "—" }}
          </p>
          <p class="text-sm text-gray-500 mt-1">
            {{
              seasonStats
                ? `${seasonStats.correct} / ${seasonStats.total} games`
                : "No data"
            }}
          </p>
        </UCard>

        <UCard>
          <div class="mb-2">
            <span class="text-sm text-gray-500">Monte Carlo Accuracy</span>
          </div>
          <p class="text-2xl font-bold text-gray-900">
            {{ simulationStats?.pct != null ? `${simulationStats.pct}%` : "—" }}
          </p>
          <p class="text-sm text-gray-500 mt-1">
            {{
              simulationStats
                ? `${simulationStats.correct} / ${simulationStats.total} games`
                : "No data"
            }}
          </p>
        </UCard>
      </div>

      <!-- Monte Carlo Detail -->
      <UCard v-if="simulationStats && simulationStats.total > 0" class="mt-6">
        <div class="mb-4">
          <h3 class="font-semibold text-gray-900">
            Monte Carlo Simulation — Accuracy Detail
          </h3>
          <p class="text-sm text-gray-500 mt-0.5">
            Evaluated via /api/evaluateSimulationResults against final scores
          </p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <div>
            <p class="text-sm text-gray-500">Brier score</p>
            <p class="text-xl font-bold text-gray-900">
              {{ simulationStats.brier ?? "—" }}
            </p>
            <p class="text-xs text-gray-500 mt-0.5">Lower is better; 0.25 = coin flip</p>
          </div>
          <div>
            <p class="text-sm text-gray-500">Total-runs MAE</p>
            <p class="text-xl font-bold text-gray-900">
              {{ simulationStats.scoreMAE ?? "—" }}
            </p>
            <p class="text-xs text-gray-500 mt-0.5">Avg. |projected − actual| combined runs</p>
          </div>
          <div>
            <p class="text-sm text-gray-500">Sample size</p>
            <p class="text-xl font-bold text-gray-900">{{ simulationStats.total }}</p>
            <p class="text-xs text-gray-500 mt-0.5">Evaluated games</p>
          </div>
        </div>

        <div v-if="simulationStats.daily.length">
          <p class="text-sm text-gray-500 mb-2">Last 14 days, win-pick accuracy</p>
          <div class="flex flex-col gap-1">
            <div
              v-for="d in simulationStats.daily"
              :key="d.day"
              class="flex items-center gap-3 text-sm"
            >
              <span class="w-24 shrink-0 text-gray-500">{{ d.day }}</span>
              <div class="flex-1 h-2 bg-gray-100 rounded overflow-hidden">
                <div
                  class="h-full bg-primary-500"
                  :style="{ width: `${d.pct}%` }"
                />
              </div>
              <span class="w-20 shrink-0 text-right text-gray-700"
                >{{ d.pct }}% ({{ d.n }})</span
              >
            </div>
          </div>
        </div>
      </UCard>
    </div>
  </div>
</template>
