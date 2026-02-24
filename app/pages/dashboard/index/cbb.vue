<script setup lang="ts">
import type { TableColumn } from "@nuxt/ui";
import {
  CalendarDate,
  DateFormatter,
  getLocalTimeZone,
} from "@internationalized/date";

const UButton = resolveComponent("UButton");

// SEO Meta Data
useSeoMeta({
  title: "CBB Predictions - AI-Powered College Basketball Game Predictions",
  description:
    "Get accurate CBB game predictions powered by advanced AI models. View daily college basketball predictions, scores, winners, and AI confidence grades.",
  ogTitle: "CBB Predictions - Edge AI Bets",
  ogDescription:
    "Advanced AI-powered CBB game predictions with confidence grades and detailed analysis.",
  ogType: "website",
  twitterCard: "summary_large_image",
  twitterTitle: "CBB Predictions - Edge AI Bets",
  twitterDescription:
    "AI-powered CBB predictions with confidence grades and game analysis",
  robots: "index, follow",
});

type CBBData = {
  id: string;
  gameDate: string;
  gameTime: string | null;
  homeTeamName: string;
  awayTeamName: string;
  predictedHomeScore: number | null;
  predictedAwayScore: number | null;
  predictedTotalScore: number | null;
  vegasTotal: number | null;
  grade: string | null;
  teamEdgeName: string | null;
  createdAt: string | null;
};

const client = useSupabaseClient();
const today = new Date();

// Date picker
const df = new DateFormatter("en-US", {
  dateStyle: "medium",
});

const modelValue = shallowRef(
  new CalendarDate(today.getFullYear(), today.getMonth() + 1, today.getDate()),
);
const dateValueComputed = computed(() => `cbb-date-${modelValue.value}`);

// Convert CalendarDate to CBB gameDate format (MM/DD/YYYY)
function toCbbDateFormat(calDate: CalendarDate): string {
  const d = calDate.toDate(getLocalTimeZone());
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}/${d.getFullYear()}`;
}

const searchQuery = ref("");

const filteredCbbData = computed(() => {
  if (!cbbData.value) return [];
  if (!searchQuery.value) return cbbData.value;
  const q = searchQuery.value.toLowerCase();
  return cbbData.value.filter(
    (game) =>
      game.homeTeamName.toLowerCase().includes(q) ||
      game.awayTeamName.toLowerCase().includes(q),
  );
});

const { data: cbbData } = await useAsyncData<CBBData[]>(
  dateValueComputed,
  async () => {
    const { data, error } = await client
      .from("cbbGamePredictions")
      .select("*")
      .eq("gameDate", toCbbDateFormat(modelValue.value))
      .order("grade", { ascending: true });
    if (error) throw error;
    return data;
  },
);

const columns: TableColumn<CBBData>[] = [
  {
    accessorKey: "gameTime",
    sortingFn: (rowA, rowB) => {
      const parseTime = (t: string | null): number => {
        if (!t) return 9999;
        const match = t.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
        if (!match) return 9999;
        let hours = parseInt(match[1]!);
        const minutes = parseInt(match[2]!);
        const period = match[3]!.toLowerCase();
        if (period === "pm" && hours !== 12) hours += 12;
        if (period === "am" && hours === 12) hours = 0;
        return hours * 60 + minutes;
      };
      return (
        parseTime(rowA.original.gameTime) - parseTime(rowB.original.gameTime)
      );
    },
    header: ({ column }) => {
      const isSorted = column.getIsSorted();
      return h(UButton, {
        color: "primary",
        variant: "ghost",
        label: "Time",
        icon: isSorted
          ? isSorted === "asc"
            ? "i-lucide-arrow-up-narrow-wide"
            : "i-lucide-arrow-down-wide-narrow"
          : "i-lucide-arrow-up-down",
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      });
    },
    cell: ({ row }) => {
      return h(
        "p",
        { class: "font-bold text-highlighted" },
        row.original.gameTime || "TBD",
      );
    },
  },
  {
    accessorKey: "awayTeamName",
    header: "Matchup",
    cell: ({ row }) => {
      return h("div", { class: "flex items-center gap-2" }, [
        h(
          "span",
          { class: "font-bold text-highlighted" },
          row.original.awayTeamName,
        ),
        h("span", { class: "text-gray-500" }, "@"),
        h(
          "span",
          { class: "font-bold text-highlighted" },
          row.original.homeTeamName,
        ),
      ]);
    },
  },
  {
    accessorKey: "predictedAwayScore",
    header: "Score",
    cell: ({ row }) => {
      return h("div", { class: "flex items-center gap-2" }, [
        h(
          "span",
          { class: "font-bold text-highlighted" },
          row.original.predictedAwayScore ?? 0,
        ),
        h("span", "-"),
        h(
          "span",
          { class: "font-bold text-highlighted" },
          row.original.predictedHomeScore ?? 0,
        ),
      ]);
    },
  },
  {
    accessorKey: "predictedTotalScore",
    header: "Total",
    cell: ({ row }) => {
      return h(
        "p",
        { class: "font-bold text-highlighted" },
        row.original.predictedTotalScore ??
          (row.original.predictedAwayScore ?? 0) +
            (row.original.predictedHomeScore ?? 0),
      );
    },
  },
  {
    accessorKey: "vegasTotal",
    header: "Vegas Total",
    cell: ({ row }) => {
      return h(
        "p",
        { class: "font-bold text-highlighted" },
        row.original.vegasTotal ?? "N/A",
      );
    },
  },
  {
    accessorKey: "teamEdgeName",
    header: "Projected Winner",
    cell: ({ row }) => {
      return h(
        "p",
        { class: "font-bold text-highlighted" },
        row.original.teamEdgeName || "Pick",
      );
    },
  },
  {
    accessorKey: "grade",
    sortingFn: (rowA, rowB) => {
      const gradeOrder: Record<string, number> = {
        "A+": 1,
        A: 2,
        "A-": 3,
        "B+": 4,
        B: 5,
        "B-": 6,
        "C+": 7,
        C: 8,
        "C-": 9,
        "D+": 10,
        D: 11,
        "D-": 12,
        F: 13,
      };
      const aVal = gradeOrder[rowA.original.grade ?? ""] ?? 99;
      const bVal = gradeOrder[rowB.original.grade ?? ""] ?? 99;
      return aVal - bVal;
    },
    header: ({ column }) => {
      const isSorted = column.getIsSorted();
      return h(UButton, {
        color: "primary",
        variant: "ghost",
        label: "AI Grade",
        icon: isSorted
          ? isSorted === "asc"
            ? "i-lucide-arrow-up-narrow-wide"
            : "i-lucide-arrow-down-wide-narrow"
          : "i-lucide-arrow-up-down",
        class: "-mx-2.5",
        onClick: () => column.toggleSorting(column.getIsSorted() === "asc"),
      });
    },
    cell: ({ row }) => {
      return h(
        "p",
        { class: "font-bold text-highlighted" },
        row.original.grade || "N/A",
      );
    },
  },
];

const sorting = ref([
  {
    id: "gameTime",
    desc: false,
  },
]);
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex items-center justify-between">
      <div class="flex items-center flex-wrap gap-4">
        <UPopover>
          <UButton
            color="neutral"
            variant="subtle"
            icon="i-lucide-calendar"
            size="lg"
          >
            {{
              modelValue
                ? df.format(modelValue.toDate(getLocalTimeZone()))
                : "Select a date"
            }}
          </UButton>

          <template #content>
            <UCalendar v-model="modelValue" class="p-2" />
          </template>
        </UPopover>

        <UInput
          v-model="searchQuery"
          placeholder="Search teams..."
          icon="i-lucide-search"
          size="lg"
        />

        <span v-if="filteredCbbData" class="text-sm text-gray-500">
          {{ filteredCbbData.length }} game{{
            filteredCbbData.length !== 1 ? "s" : ""
          }}
        </span>
      </div>
    </div>

    <UTable
      v-model:sorting="sorting"
      :data="filteredCbbData"
      :columns="columns"
      :ui="{
        tr: 'even:bg-(--ui-bg-elevated)/50 [&:not(:has(th))]:hover:bg-(--ui-bg-elevated) [&:not(:has(th))]:cursor-pointer transition-colors',
      }"
    />
  </div>
</template>
