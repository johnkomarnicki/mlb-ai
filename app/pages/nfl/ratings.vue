<script setup lang="ts">
import type { TableColumn } from "@nuxt/ui";
import type { Database } from "~~/database.types";

const UButton = resolveComponent("UButton");

useSeoMeta({ title: "NFL Team Ratings - Edge AI Bets", robots: "noindex, nofollow" });

type RatingRow = Database["public"]["Tables"]["nflTeamRatings"]["Row"];
type Full = Record<string, number>;

const client = useSupabaseClient<Database>();
const { season, week, selected, options } = await useNflWeek();

const { data: ratings } = await useAsyncData(
  () => `nfl-ratings-${season.value}-${week.value}`,
  async () => {
    if (season.value == null || week.value == null) return [] as RatingRow[];
    const { data, error } = await client
      .from("nflTeamRatings")
      .select("*")
      .eq("season", season.value)
      .eq("week", week.value)
      .order("netPtsPerGame", { ascending: false });
    if (error) throw error;
    return data ?? [];
  },
  { watch: [season, week] }
);

const r = (row: RatingRow) => (row.rating ?? {}) as unknown as Full;

function sortHeader(label: string) {
  return ({ column }: any) => {
    const s = column.getIsSorted();
    return h(UButton, {
      color: "primary", variant: "ghost", label, class: "-mx-2.5",
      icon: s ? (s === "asc" ? "i-lucide-arrow-up-narrow-wide" : "i-lucide-arrow-down-wide-narrow") : "i-lucide-arrow-up-down",
      onClick: () => column.toggleSorting(s === "asc"),
    });
  };
}

const num = (id: string, label: string, get: (row: RatingRow) => number | null | undefined, fmt: (v: number) => string): TableColumn<RatingRow> => ({
  id,
  header: sortHeader(label),
  accessorFn: (row) => get(row) ?? 0,
  cell: ({ row }) => {
    const v = get(row.original);
    return h("p", { class: "font-mono text-sm" }, v == null ? "—" : fmt(v));
  },
});

const columns: TableColumn<RatingRow>[] = [
  {
    id: "rank",
    header: "#",
    cell: ({ row }) => h("p", { class: "text-muted" }, String(row.index + 1)),
  },
  {
    id: "team",
    header: "Team",
    cell: ({ row }) =>
      h("div", { class: "flex items-center gap-2" }, [
        h("img", { src: nflLogo(row.original.team), class: "w-7 h-7 object-contain" }),
        h("span", { class: "font-semibold" }, row.original.team),
      ]),
  },
  num("net", "Net pts/gm", (x) => x.netPtsPerGame, (v) => fmtSigned(v, 1)),
  num("off", "Off. pts/drive", (x) => x.offStrength, (v) => fmtSigned(v, 2)),
  num("def", "Def. pts/drive", (x) => -x.defStrength, (v) => fmtSigned(v, 2)),
  num("offEpa", "Off EPA/play", (x) => x.offEpa, (v) => v.toFixed(3)),
  num("defEpa", "Def EPA/play", (x) => x.defEpa, (v) => v.toFixed(3)),
  num("succ", "Off success", (x) => r(x).offSuccess, (v) => fmtPct(v, 1)),
  num("dsucc", "Def success", (x) => r(x).defSuccess, (v) => fmtPct(v, 1)),
  num("rz", "RZ TD%", (x) => r(x).offRzTdPct, (v) => fmtPct(v)),
  num("drz", "Def RZ TD%", (x) => r(x).defRzTdPct, (v) => fmtPct(v)),
  num("proe", "PROE", (x) => r(x).offProe, (v) => fmtSigned(v, 1, "%")),
  num("pace", "Drives/gm", (x) => r(x).drivesPerGame, (v) => v.toFixed(1)),
  num("games", "GP", (x) => x.games, (v) => String(v)),
];
const sorting = ref([{ id: "net", desc: true }]);
</script>

<template>
  <div class="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
    <div class="flex flex-col mx-auto container py-10 gap-4 px-4">
      <NflTabs />
      <USelect v-model="selected" :items="options" class="w-56" placeholder="Select a week" />
      <p class="text-muted text-sm max-w-4xl">
        Ratings entering the selected week. Offense and defense are in points per drive vs league average (positive = better on both sides),
        opponent-adjusted, recency-weighted, and blended with a regressed prior-season baseline early in the year.
      </p>
      <UTable v-model:sorting="sorting" :data="ratings ?? []" :columns="columns" class="bg-white/60 rounded-lg" />
    </div>
  </div>
</template>
