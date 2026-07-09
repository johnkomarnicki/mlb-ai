<script setup lang="ts">
import type { TableColumn, TableRow } from "@nuxt/ui";
import moment from "moment";
import { CalendarDate, DateFormatter, getLocalTimeZone } from "@internationalized/date";

const UAvatar = resolveComponent("UAvatar");
const UButton = resolveComponent("UButton");

// SEO Meta Data
useSeoMeta({
  title: "MLB Predictions - AI-Powered Baseball Game Predictions",
  description: "Get accurate MLB game predictions powered by advanced AI models. View daily baseball predictions, scores, winners, and AI confidence grades for all MLB games.",
  keywords: "MLB predictions, baseball predictions, AI sports betting, MLB game predictions, baseball AI, sports analytics, MLB scores, baseball winners",
  ogTitle: "MLB Predictions - Edge AI Bets",
  ogDescription: "Advanced AI-powered MLB game predictions with confidence grades and detailed analysis. Get the edge on today's baseball games.",
  ogType: "website",
  // ogUrl: "https://aibets.com/mlb",
  twitterCard: "summary_large_image",
  twitterTitle: "MLB Predictions - Edge AI Bets",
  twitterDescription: "AI-powered MLB predictions with confidence grades and game analysis",
  robots: "index, follow",
});

type MLBData = {
  id: string; // uuid
  gameId: number;
  gameDate: string; // ISO date string (e.g., "2025-06-10")
  gameTime: string;
  homeTeamId: number;
  homeTeamName?: string | null;
  awayTeamId: number;
  awayTeamName?: string | null;
  predictedHomeScore?: number | null;
  predictedAwayScore?: number | null;
  predictedTotalScore?: number | null;
  teamEdgeId?: string | null;
  teamEdgeName?: string | null;
  createdAt?: string | null; // ISO timestamp (e.g., "2025-06-10T14:30:00Z")
  summary?: string | null;
  grade: string | null;
  vegasOdds: number | null;
  winningTeam: string | null;
};

type TeamAccuracyData = {
  teamEdgeId: string | number | null;
  teamEdgeName: string | null;
  winningTeam: string | number | null;
  homeTeamId: string | number | null;
  awayTeamId: string | number | null;
  homeTeamName: string | null;
  awayTeamName: string | null;
};

// Normalize team names to handle franchise transitions (e.g. Oakland Athletics → Athletics → Las Vegas Athletics)
const normalizeTeamName = (name: string | null | undefined): string => {
  if (!name) return "";
  const n = name.trim();
  if (/athletics/i.test(n)) return "Athletics";
  return n;
};

const client = useSupabaseClient();
const today = new Date();

// Date
const df = new DateFormatter("en-US", {
  dateStyle: "medium",
});

const modelValue = shallowRef(new CalendarDate(today.getFullYear(), today.getMonth() + 1, today.getDate()));
const dateValueComputed = computed(() => `date-${modelValue.value}`);

const { data: historicalPredictions } = await useAsyncData<TeamAccuracyData[]>("team-season-accuracy", async () => {
  const { data, error } = await client
    .from("gamePredictions")
    .select("teamEdgeId, teamEdgeName, winningTeam, homeTeamId, awayTeamId, homeTeamName, awayTeamName")
    .gte("gameDate", "2026-01-01")
    .not("winningTeam", "is", null)
    .not("teamEdgeId", "is", null);
  if (error) throw error;
  return data as unknown as TeamAccuracyData[];
});

const teamAccuracyMap = computed(() => {
  const map = new Map<string, { wins: number; total: number }>();
  historicalPredictions.value?.forEach((game) => {
    if (!game.teamEdgeName) return;
    const key = normalizeTeamName(game.teamEdgeName);
    if (!key) return;
    if (!map.has(key)) map.set(key, { wins: 0, total: 0 });
    const record = map.get(key)!;
    record.total++;
    // Determine winner by matching numeric IDs, then compare winner's name to predicted team name
    const winnerName = String(game.winningTeam) === String(game.homeTeamId) ? game.homeTeamName : game.awayTeamName;
    if (normalizeTeamName(winnerName) === key) record.wins++;
  });
  return map;
});

const { data: mlbData, error: mlbError } = await useAsyncData<MLBData[]>(dateValueComputed, async () => {
  const { data, error } = await client
    .from("gamePredictions")
    .select("*")
    .eq("gameDate", modelValue.value.toDate(getLocalTimeZone()).toLocaleDateString("en-US") as string)
    .order("grade", {
      ascending: true,
    });
  if (error) throw error;
  return data;
});

const correctPredictionCount = computed(() => {
  return mlbData.value?.filter((game) => game.winningTeam !== null && game.teamEdgeId !== null && game.winningTeam === game.teamEdgeId).length ?? 0;
});

const totalEvaluatedCount = computed(() => {
  return mlbData.value?.filter((game) => game.winningTeam !== null).length ?? 0;
});

const columns: TableColumn<MLBData>[] = [
  {
    accessorKey: "gameTime",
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
    cell: ({ row }) => {
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        h("div", { class: "flex items-center gap-3" }, [h("p", { class: "font-bold text-highlighted" }, moment(row.original.gameTime!).format("LT"))]),
      ]);
    },
  },
  {
    accessorKey: "home_team",
    header: "Matchup",
    cell: ({ row }) => {
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        h("div", { class: "font-bold flex items-center gap-3" }, [
          h(UAvatar, {
            src: `https://www.mlbstatic.com/team-logos/${row.original.awayTeamId}.svg`,
            ui: {
              root: "bg-white/75 p-1.5",
              image: "object-contain rounded-none",
            },
            alt: row.original.homeTeamName,
            size: "lg",
          }),
          h("p", { class: " text-highlighted" }, row.original.awayTeamName!),
          h("span", { class: " text-highlighted" }, "at"),
          h(UAvatar, {
            src: `https://www.mlbstatic.com/team-logos/${row.original.homeTeamId}.svg`,
            ui: {
              root: "bg-white/75 p-1.5",
              image: "object-contain rounded-none",
            },
            alt: row.original.homeTeamName,
            size: "lg",
          }),
          h("p", { class: " text-highlighted" }, row.original.homeTeamName!),
        ]),
      ]);
    },
  },
  {
    accessorKey: "predicted_total",
    header: "Score",
    cell: ({ row }) => {
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        h("div", { class: "flex items-center gap-3" }, [
          h(UAvatar, {
            src: `https://www.mlbstatic.com/team-logos/${row.original.awayTeamId}.svg`,
            ui: {
              root: "bg-white/75 p-1.5",
              image: "object-contain rounded-none",
            },
            alt: row.original.awayTeamName,
            size: "lg",
          }),
          h("p", { class: "font-bold text-highlighted" }, row.original.predictedAwayScore!),
          h("span", "-"),
          h("p", { class: "font-bold text-highlighted" }, row.original.predictedHomeScore!),
          h(UAvatar, {
            src: `https://www.mlbstatic.com/team-logos/${row.original.homeTeamId}.svg`,
            ui: {
              root: "bg-white/75 p-1.5",
              image: "object-contain rounded-none",
            },
            alt: row.original.homeTeamName,
            size: "lg",
          }),
        ]),
      ]);
    },
  },
  {
    accessorKey: "predicted_total",
    header: "Total",
    cell: ({ row }) => {
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        h("div", { class: "flex items-center gap-3" }, [h("p", { class: "font-bold text-highlighted" }, row.original.predictedHomeScore! + row.original.predictedAwayScore!)]),
      ]);
    },
  },
  {
    accessorKey: "edge_note",
    header: "Projected Winner",
    cell: ({ row }) => {
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        h("div", { class: "flex items-center gap-3" }, [
          h(UAvatar, {
            src: `https://www.mlbstatic.com/team-logos/${row.original.teamEdgeId}.svg`,
            ui: {
              root: "bg-white/75 p-1.5",
              image: "object-contain rounded-none",
            },
            alt: row.original.awayTeamName,
            size: "lg",
          }),
          h("p", { class: "font-bold text-highlighted" }, row.original.teamEdgeName!),
        ]),
      ]);
    },
  },
  {
    accessorKey: "predicted_total",
    header: "Winner",
    cell: ({ row }) => {
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        row.original.winningTeam
          ? h(UAvatar, {
              src: `https://www.mlbstatic.com/team-logos/${row.original.winningTeam}.svg`,
              ui: {
                root: "bg-white/75 p-1.5",
                image: "object-contain rounded-none",
              },
              alt: row.original.awayTeamName,
              size: "lg",
            })
          : h("p", { class: " text-highlighted" }, "N/A"),
      ]);
    },
  },
  {
    accessorKey: "team_season_accuracy",
    sortingFn: (rowA, rowB) => {
      const getAccuracy = (row: typeof rowA) => {
        const key = normalizeTeamName(row.original.teamEdgeName);
        const record = key ? teamAccuracyMap.value.get(key) : undefined;
        if (!record || record.total === 0) return -1;
        return record.wins / record.total;
      };
      return getAccuracy(rowA) - getAccuracy(rowB);
    },
    header: ({ column }) => {
      const isSorted = column.getIsSorted();
      return h(UButton, {
        color: "primary",
        variant: "ghost",
        label: "Season Accuracy",
        icon: isSorted ? (isSorted === "asc" ? "i-lucide-arrow-up-narrow-wide" : "i-lucide-arrow-down-wide-narrow") : "i-lucide-arrow-up-down",
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      });
    },
    cell: ({ row }) => {
      const key = normalizeTeamName(row.original.teamEdgeName);
      const record = key ? teamAccuracyMap.value.get(key) : undefined;
      if (!record || record.total === 0) return h("p", { class: "text-muted" }, "N/A");
      const pct = Math.round((record.wins / record.total) * 100);
      const colorClass = pct >= 60 ? "text-green-500" : pct >= 50 ? "text-yellow-500" : "text-red-500";
      return h("div", { class: "flex items-center gap-2" }, [
        h("p", { class: `font-bold ${colorClass}` }, `${pct}%`),
        h("p", { class: "text-muted text-sm" }, `(${record.wins}/${record.total})`),
      ]);
    },
  },
  // {
  //   accessorKey: "edge_note",
  //   header: "Odds",
  //   cell: ({ row }) => {
  //     return h("div", { class: "flex flex-1 items-center gap-3" }, [
  //       h("div", { class: "flex items-center gap-3" }, [
  //         h(
  //           "p",
  //           { class: "font-bold text-highlighted" },
  //           row.original.vegasOdds!
  //         ),
  //       ]),
  //     ]);
  //   },
  // },
  {
    accessorKey: "grade",
    sortingFn: (rowA, rowB, columnId) => {
      const aValue = parseFloat(rowA.original.grade) || 0;
      const bValue = parseFloat(rowB.original.grade) || 0;
      return aValue - bValue;
    },
    header: ({ column }) => {
      const isSorted = column.getIsSorted();
      return h(UButton, {
        color: "primary",
        variant: "ghost",
        label: "AI Grade",
        icon: isSorted ? (isSorted === "asc" ? "i-lucide-arrow-up-narrow-wide" : "i-lucide-arrow-down-wide-narrow") : "i-lucide-arrow-up-down",
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      });
    },
    cell: ({ row }) => {
      return h("div", { class: "flex flex-1 items-center gap-3" }, [
        h("div", { class: "flex items-center gap-3" }, [h("p", { class: "font-bold text-highlighted" }, row.original.grade!)]),
      ]);
    },
  },
];

const gameInsight = ref(false);
const selectedRow = ref<MLBData | undefined>(undefined);
function doSomething(_e: Event, row: TableRow<MLBData>) {
  selectedRow.value = row.original;
  gameInsight.value = true;
}

const sorting = ref([
  {
    id: "gameTime",
    desc: false,
  },
  {
    id: "grade",
    desc: false,
  },
]);
</script>

<template>
  <UModal
    v-model:open="gameInsight"
    class="overflow-scroll"
    :ui="{
      content: 'p-10 max-w-2xl',
    }"
  >
    <template #content>
      <div class="border-none flex flex-col md:flex-row gap-2 md:items-center mb-2 text-abbey-500">
        <h1 class="text-balance text-xl">
          <span class="font-bold"> {{ selectedRow?.awayTeamName }} </span>
          at
          <span class="font-bold"> {{ selectedRow?.homeTeamName }} </span>
        </h1>
        <p class="md:ml-auto">
          AI Grade: <span class="font-bold">{{ selectedRow?.grade }}</span>
        </p>
      </div>
      <h2 class="text-lg mb-2 border-none">Game Analysis</h2>
      <div class="prose text-abbey-500 lg:prose-sm" v-html="selectedRow?.summary"></div>
    </template>
  </UModal>
  <div class="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
    <div class="flex flex-col mx-auto container py-10">
      <MlbPredictionTabs />
      <div class="flex items-center gap-4">
        <UPopover>
          <UButton color="neutral" variant="subtle" icon="i-lucide-calendar">
            {{ modelValue ? df.format(modelValue.toDate(getLocalTimeZone())) : "Select a date" }}
          </UButton>

          <template #content>
            <UCalendar v-model="modelValue" class="p-2" />
          </template>
        </UPopover>
        <div v-if="correctPredictionCount">
          Results:
          {{ correctPredictionCount }} / {{ totalEvaluatedCount }}
        </div>
      </div>
      <UTable v-model:sorting="sorting" @select="doSomething" :data="mlbData" :columns="columns"></UTable>
    </div>
  </div>
</template>

<style></style>
