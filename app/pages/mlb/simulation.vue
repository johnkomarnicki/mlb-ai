<script setup lang="ts">
import type { TableColumn, TableRow } from "@nuxt/ui";
import moment from "moment";
import { CalendarDate, DateFormatter, getLocalTimeZone } from "@internationalized/date";

const UAvatar = resolveComponent("UAvatar");
const UButton = resolveComponent("UButton");

useSeoMeta({
  title: "Monte Carlo Simulation - MLB Predictions",
  description: "Repo-owned Monte Carlo simulation output for MLB games — win probability, projected scores, and market-blended grade.",
  robots: "noindex, nofollow",
});

type SimulationRow = {
  gameId: number;
  winProbHome: number;
  avgHomeScore: number;
  avgAwayScore: number;
  scoreStdDev: number;
  marketWinProbHome: number | null;
  blendedWinProb: number | null;
  grade: number | null;
  todaysGames: {
    homeTeamId: number;
    homeTeamName: string | null;
    awayTeamId: number;
    awayTeamName: string | null;
    gameTime: string | null;
  };
};

const client = useSupabaseClient();
const today = new Date();

// Historical accuracy across all evaluated games (evaluateSimulationResults.ts
// backfills pickCorrect/totalScoreError once a game's final score is known).
const { data: accuracyStats } = await useAsyncData(
  "simulation-overall-accuracy",
  async () => {
    const { data, error } = await client
      .from("simulationResults")
      .select("pickCorrect, totalScoreError")
      .not("pickCorrect", "is", null);

    if (error) throw error;

    const rows = data ?? [];
    const total = rows.length;
    const correct = rows.filter((r) => r.pickCorrect === true).length;
    const errors = rows
      .map((r) => r.totalScoreError)
      .filter((v): v is number => v != null);

    return {
      total,
      correct,
      pct: total > 0 ? Math.round((correct / total) * 100) : null,
      scoreMAE:
        errors.length > 0
          ? +(errors.reduce((s, v) => s + v, 0) / errors.length).toFixed(2)
          : null,
    };
  },
);

const df = new DateFormatter("en-US", { dateStyle: "medium" });
const modelValue = shallowRef(new CalendarDate(today.getFullYear(), today.getMonth() + 1, today.getDate()));
const dateValueComputed = computed(() => `sim-date-${modelValue.value}`);

const { data: simData, error: simError } = await useAsyncData<SimulationRow[]>(dateValueComputed, async () => {
  const gameDate = modelValue.value.toDate(getLocalTimeZone()).toLocaleDateString("en-US");
  const { data, error } = await client
    .from("simulationResults")
    .select("gameId, winProbHome, avgHomeScore, avgAwayScore, scoreStdDev, marketWinProbHome, blendedWinProb, grade, todaysGames!inner(homeTeamId, homeTeamName, awayTeamId, awayTeamName, gameTime, gameDate)")
    .eq("todaysGames.gameDate", gameDate)
    .order("grade", { ascending: false, nullsFirst: false });
  if (error) throw error;
  return data as unknown as SimulationRow[];
});

function pct(value: number | null | undefined): string {
  return value == null ? "—" : `${Math.round(value * 100)}%`;
}

// All three win-probability fields are stored from the home team's
// perspective. Reorient each one toward whichever side the simulation
// itself favors (same side "Projected Winner" shows) so "higher %" always
// means "more confident in the pick", not "more confident the home team wins".
function favoredProb(prob: number | null, homeIsFavored: boolean): number | null {
  if (prob == null) return null;
  return homeIsFavored ? prob : 1 - prob;
}

const columns: TableColumn<SimulationRow>[] = [
  {
    id: "gameTime",
    header: ({ column }) => {
      const isSorted = column.getIsSorted();
      return h(UButton, {
        color: "primary",
        variant: "ghost",
        label: "Game Time",
        icon: isSorted ? (isSorted === "asc" ? "i-lucide-arrow-up-narrow-wide" : "i-lucide-arrow-down-wide-narrow") : "i-lucide-arrow-up-down",
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      });
    },
    accessorFn: (row) => row.todaysGames.gameTime,
    cell: ({ row }) =>
      h("p", { class: "font-bold text-highlighted" }, row.original.todaysGames.gameTime ? moment(row.original.todaysGames.gameTime).format("LT") : "—"),
  },
  {
    accessorKey: "matchup",
    header: "Matchup",
    cell: ({ row }) => {
      const g = row.original.todaysGames;
      return h("div", { class: "flex items-center gap-3" }, [
        h(UAvatar, {
          src: `https://www.mlbstatic.com/team-logos/${g.awayTeamId}.svg`,
          ui: { root: "bg-white/75 p-1.5", image: "object-contain rounded-none" },
          alt: g.awayTeamName ?? undefined,
          size: "lg",
        }),
        h("p", { class: "text-highlighted" }, g.awayTeamName ?? "—"),
        h("span", { class: "text-highlighted" }, "at"),
        h(UAvatar, {
          src: `https://www.mlbstatic.com/team-logos/${g.homeTeamId}.svg`,
          ui: { root: "bg-white/75 p-1.5", image: "object-contain rounded-none" },
          alt: g.homeTeamName ?? undefined,
          size: "lg",
        }),
        h("p", { class: "text-highlighted" }, g.homeTeamName ?? "—"),
      ]);
    },
  },
  {
    accessorKey: "avgHomeScore",
    header: "Projected Score",
    cell: ({ row }) =>
      h("p", { class: "font-bold text-highlighted" }, `${row.original.avgAwayScore.toFixed(1)} - ${row.original.avgHomeScore.toFixed(1)}`),
  },
  {
    accessorKey: "edge_note",
    header: "Projected Winner",
    cell: ({ row }) => {
      const g = row.original.todaysGames;
      const homeIsEdge = row.original.winProbHome >= 0.5;
      const edgeId = homeIsEdge ? g.homeTeamId : g.awayTeamId;
      const edgeName = homeIsEdge ? g.homeTeamName : g.awayTeamName;
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        h("div", { class: "flex items-center gap-3" }, [
          h(UAvatar, {
            src: `https://www.mlbstatic.com/team-logos/${edgeId}.svg`,
            ui: { root: "bg-white/75 p-1.5", image: "object-contain rounded-none" },
            alt: edgeName ?? undefined,
            size: "lg",
          }),
          h("p", { class: "font-bold text-highlighted" }, edgeName ?? "—"),
        ]),
      ]);
    },
  },
  {
    accessorKey: "winProbHome",
    sortingFn: (rowA, rowB) => {
      const a = rowA.original.winProbHome;
      const b = rowB.original.winProbHome;
      return Math.max(a, 1 - a) - Math.max(b, 1 - b);
    },
    header: ({ column }) => {
      const isSorted = column.getIsSorted();
      return h(UButton, {
        color: "primary",
        variant: "ghost",
        label: "Sim Win %",
        icon: isSorted ? (isSorted === "asc" ? "i-lucide-arrow-up-narrow-wide" : "i-lucide-arrow-down-wide-narrow") : "i-lucide-arrow-up-down",
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      });
    },
    cell: ({ row }) => {
      const homeFavored = row.original.winProbHome >= 0.5;
      return h("p", { class: "font-bold text-highlighted" }, pct(favoredProb(row.original.winProbHome, homeFavored)));
    },
  },
  {
    accessorKey: "marketWinProbHome",
    header: "Market Win %",
    cell: ({ row }) => {
      const homeFavored = row.original.winProbHome >= 0.5;
      return h("p", { class: "text-muted" }, pct(favoredProb(row.original.marketWinProbHome, homeFavored)));
    },
  },
  {
    accessorKey: "blendedWinProb",
    header: "Blended Win %",
    cell: ({ row }) => {
      const homeFavored = row.original.winProbHome >= 0.5;
      return h("p", { class: "text-highlighted" }, pct(favoredProb(row.original.blendedWinProb, homeFavored)));
    },
  },
  {
    accessorKey: "grade",
    sortingFn: (rowA, rowB) => (rowA.original.grade ?? -1) - (rowB.original.grade ?? -1),
    header: ({ column }) => {
      const isSorted = column.getIsSorted();
      return h(UButton, {
        color: "primary",
        variant: "ghost",
        label: "Grade",
        icon: isSorted ? (isSorted === "asc" ? "i-lucide-arrow-up-narrow-wide" : "i-lucide-arrow-down-wide-narrow") : "i-lucide-arrow-up-down",
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      });
    },
    cell: ({ row }) => h("p", { class: "font-bold text-highlighted" }, row.original.grade?.toFixed(2) ?? "—"),
  },
];

// --- Row detail modal: individual run distribution ---
const detailOpen = ref(false);
const selectedRow = ref<SimulationRow | undefined>(undefined);
const runOutcomes = ref<{ score: string; count: number; pct: number }[]>([]);
const loadingRuns = ref(false);

async function openDetail(_e: Event, row: TableRow<SimulationRow>) {
  selectedRow.value = row.original;
  detailOpen.value = true;
  loadingRuns.value = true;
  runOutcomes.value = [];

  const { data, error } = await client
    .from("simulationPredictions")
    .select("homeScore, awayScore")
    .eq("gameId", row.original.gameId);

  loadingRuns.value = false;
  if (error || !data?.length) return;

  const counts = new Map<string, number>();
  for (const run of data) {
    const key = `${run.awayScore}-${run.homeScore}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  runOutcomes.value = [...counts.entries()]
    .map(([score, count]) => ({ score, count, pct: (count / data.length) * 100 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
}

const sorting = ref([{ id: "grade", desc: true }]);
</script>

<template>
  <UModal
    v-model:open="detailOpen"
    :ui="{ content: 'p-8 max-w-lg' }"
  >
    <template #content>
      <div v-if="selectedRow" class="flex flex-col gap-4">
        <h1 class="text-balance text-xl">
          <span class="font-bold">{{ selectedRow.todaysGames.awayTeamName }}</span>
          at
          <span class="font-bold">{{ selectedRow.todaysGames.homeTeamName }}</span>
        </h1>

        <div class="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p class="text-muted">Sim win % ({{ selectedRow.winProbHome >= 0.5 ? selectedRow.todaysGames.homeTeamName : selectedRow.todaysGames.awayTeamName }})</p>
            <p class="font-bold text-lg">{{ pct(favoredProb(selectedRow.winProbHome, selectedRow.winProbHome >= 0.5)) }}</p>
          </div>
          <div>
            <p class="text-muted">Market win % ({{ selectedRow.winProbHome >= 0.5 ? selectedRow.todaysGames.homeTeamName : selectedRow.todaysGames.awayTeamName }})</p>
            <p class="font-bold text-lg">{{ pct(favoredProb(selectedRow.marketWinProbHome, selectedRow.winProbHome >= 0.5)) }}</p>
          </div>
          <div>
            <p class="text-muted">Blended win % ({{ selectedRow.winProbHome >= 0.5 ? selectedRow.todaysGames.homeTeamName : selectedRow.todaysGames.awayTeamName }})</p>
            <p class="font-bold text-lg">{{ pct(favoredProb(selectedRow.blendedWinProb, selectedRow.winProbHome >= 0.5)) }}</p>
          </div>
          <div>
            <p class="text-muted">Grade</p>
            <p class="font-bold text-lg">{{ selectedRow.grade?.toFixed(2) ?? "—" }}</p>
          </div>
          <div>
            <p class="text-muted">Avg. projected score</p>
            <p class="font-bold text-lg">{{ selectedRow.avgAwayScore.toFixed(1) }} - {{ selectedRow.avgHomeScore.toFixed(1) }}</p>
          </div>
          <div>
            <p class="text-muted">Total-runs std. dev.</p>
            <p class="font-bold text-lg">{{ selectedRow.scoreStdDev.toFixed(2) }}</p>
          </div>
        </div>

        <div>
          <h2 class="text-sm font-semibold text-muted mb-2">Most common simulated outcomes (away-home)</h2>
          <p v-if="loadingRuns" class="text-muted text-sm">Loading runs…</p>
          <div v-else class="flex flex-col gap-1.5">
            <div v-for="outcome in runOutcomes" :key="outcome.score" class="flex items-center gap-2">
              <p class="font-mono text-sm w-16 shrink-0">{{ outcome.score }}</p>
              <div class="flex-1 h-3 bg-gray-100 rounded overflow-hidden">
                <div class="h-full bg-primary-500" :style="{ width: `${outcome.pct}%` }"></div>
              </div>
              <p class="text-xs text-muted w-16 text-right shrink-0">{{ outcome.count }} ({{ outcome.pct.toFixed(1) }}%)</p>
            </div>
          </div>
        </div>
      </div>
    </template>
  </UModal>

  <div class="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
    <div class="flex flex-col mx-auto container py-10 gap-4">
      <MlbPredictionTabs />
      <p class="text-muted text-sm">
        Repo-owned negative-binomial simulation (1000 runs/game), run independently of the LLM prediction above — a second source to compare accuracy against over time.
      </p>

      <div
        v-if="accuracyStats && accuracyStats.total > 0"
        class="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-lg border border-gray-200 bg-white/60 px-4 py-3 text-sm"
      >
        <div>
          <span class="text-muted">Historical win-pick accuracy</span>
          <span class="font-bold text-highlighted ml-1.5">{{ accuracyStats.pct }}%</span>
          <span class="text-muted ml-1">({{ accuracyStats.correct }}/{{ accuracyStats.total }} games)</span>
        </div>
        <div v-if="accuracyStats.scoreMAE != null">
          <span class="text-muted">Avg. total-runs error</span>
          <span class="font-bold text-highlighted ml-1.5">{{ accuracyStats.scoreMAE }}</span>
        </div>
      </div>

      <div class="flex items-center gap-4">
        <UPopover>
          <UButton color="neutral" variant="subtle" icon="i-lucide-calendar">
            {{ modelValue ? df.format(modelValue.toDate(getLocalTimeZone())) : "Select a date" }}
          </UButton>
          <template #content>
            <UCalendar v-model="modelValue" class="p-2" />
          </template>
        </UPopover>
      </div>

      <p v-if="simError" class="text-red-500 text-sm">Failed to load simulation results.</p>
      <p v-else-if="!simData?.length" class="text-muted text-sm">No simulation results for this date yet.</p>
      <UTable v-else v-model:sorting="sorting" :data="simData" :columns="columns" @select="openDetail" />
    </div>
  </div>
</template>
