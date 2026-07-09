<script setup lang="ts">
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
    recordRun("MLB Model Outcomes");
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
</script>

<template>
  <div class="py-12 md:py-16 px-4">
    <div class="container mx-auto">
      <!-- Header -->
      <div class="mb-8">
        <h1 class="text-3xl font-bold text-gray-900">Model Management</h1>
        <p class="text-gray-500 mt-1">
          Run and manage your MLB prediction models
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

      <!-- Stats Row -->
      <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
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
      </div>
    </div>
  </div>
</template>
