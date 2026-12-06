<script setup lang="ts">
import type { TableColumn, TableRow } from "@nuxt/ui";
import type { Database } from "~~/database.types";

const UAvatar = resolveComponent("UAvatar");
const UButton = resolveComponent("UButton");
const UBadge = resolveComponent("UBadge");

useSeoMeta({
  title: "NFL Anytime TD Model - Edge AI Bets",
  description: "Anytime touchdown probabilities for every NFL skill player, built from red-zone usage, expected TDs and game simulations.",
  robots: "noindex, nofollow",
});

type TdRow = Database["public"]["Tables"]["nflTdPredictions"]["Row"];
type Usage = Record<string, number | null>;

const client = useSupabaseClient<Database>();
const { season, week, selected, options } = await useNflWeek();

const { data: rows, error: rowsError } = await useAsyncData(
  () => `nfl-td-${season.value}-${week.value}`,
  async () => {
    if (season.value == null || week.value == null) return [] as TdRow[];
    const { data, error } = await client
      .from("nflTdPredictions")
      .select("*")
      .eq("season", season.value)
      .eq("week", week.value)
      .order("anytimeProb", { ascending: false })
      .limit(1000);
    if (error) throw error;
    return data ?? [];
  },
  { watch: [season, week] }
);

const { data: record } = await useAsyncData("nfl-td-record", async () => {
  const { data, error } = await client
    .from("nflTdPredictions")
    .select("anytimeProb, scored, profitUnits, ev")
    .not("scored", "is", null);
  if (error) throw error;
  const all = data ?? [];
  const bets = all.filter((r) => (r.ev ?? 0) > 0 && r.profitUnits != null);
  return {
    n: all.length,
    predicted: all.length ? all.reduce((s, r) => s + r.anytimeProb, 0) / all.length : null,
    actual: all.length ? all.filter((r) => r.scored).length / all.length : null,
    bets: bets.length,
    units: bets.reduce((s, r) => s + (r.profitUnits ?? 0), 0),
  };
});

// --- Filters ---
const teamFilter = ref<string | undefined>(undefined);
const positionFilter = ref<string[]>(["QB", "RB", "WR", "TE"]);
const onlyOdds = ref(false);
const search = ref("");

const teamOptions = computed(() => [
  { label: "All teams", value: undefined },
  ...[...new Set((rows.value ?? []).map((r) => r.team))].sort().map((t) => ({ label: t, value: t })),
]);

const filtered = computed(() =>
  (rows.value ?? []).filter((r) => {
    if (teamFilter.value && r.team !== teamFilter.value) return false;
    const pos = r.position === "FB" ? "RB" : r.position;
    if (positionFilter.value.length && !positionFilter.value.includes(pos)) return false;
    if (onlyOdds.value && r.marketOdds == null) return false;
    if (search.value && !r.playerName.toLowerCase().includes(search.value.toLowerCase())) return false;
    return true;
  })
);

const hasOdds = computed(() => (rows.value ?? []).some((r) => r.marketOdds != null));
const topPlays = computed(() => {
  const list = rows.value ?? [];
  if (hasOdds.value) return list.filter((r) => (r.ev ?? 0) > 0).sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0)).slice(0, 6);
  return list.slice(0, 6);
});

function sortHeader(label: string) {
  return ({ column }: any) => {
    const s = column.getIsSorted();
    return h(UButton, {
      color: "primary",
      variant: "ghost",
      label,
      icon: s ? (s === "asc" ? "i-lucide-arrow-up-narrow-wide" : "i-lucide-arrow-down-wide-narrow") : "i-lucide-arrow-up-down",
      class: "-mx-2.5",
      onClick: () => column.toggleSorting(s === "asc"),
    });
  };
}

const usage = (r: TdRow) => (r.usage ?? {}) as unknown as Usage;

const columns: TableColumn<TdRow>[] = [
  {
    id: "player",
    header: "Player",
    cell: ({ row }) =>
      h("div", { class: "flex items-center gap-3" }, [
        h(UAvatar, { src: row.original.headshot ?? undefined, alt: row.original.playerName, size: "md" }),
        h("div", {}, [
          h("p", { class: "font-semibold text-highlighted whitespace-nowrap" }, row.original.playerName),
          h("p", { class: "text-xs text-muted flex items-center gap-1" }, [
            h("img", { src: nflLogo(row.original.team), class: "w-4 h-4 object-contain" }),
            `${row.original.position} · vs ${row.original.opponent}`,
          ]),
        ]),
        row.original.injuryStatus
          ? h(UBadge, { color: row.original.injuryStatus === "Questionable" ? "warning" : "error", variant: "subtle", size: "sm", label: row.original.injuryStatus[0] })
          : null,
      ]),
  },
  {
    id: "anytime",
    header: sortHeader("Anytime TD"),
    accessorFn: (r) => r.anytimeProb,
    cell: ({ row }) =>
      h("div", { class: "flex items-center gap-2 min-w-28" }, [
        h("div", { class: "w-16 h-2 bg-gray-100 rounded overflow-hidden" }, [
          h("div", { class: "h-full bg-primary-500", style: { width: `${Math.min(100, row.original.anytimeProb * 100)}%` } }),
        ]),
        h("span", { class: "font-bold text-highlighted" }, fmtPct(row.original.anytimeProb)),
      ]),
  },
  {
    id: "fair",
    header: "Fair",
    cell: ({ row }) => h("p", { class: "text-muted font-mono" }, fmtOdds(row.original.fairOdds)),
  },
  {
    id: "book",
    header: sortHeader("Best Odds"),
    accessorFn: (r) => r.marketOdds ?? -100000,
    cell: ({ row }) =>
      h("div", {}, [
        h("p", { class: "font-mono font-semibold text-highlighted" }, fmtOdds(row.original.marketOdds)),
        row.original.marketBook ? h("p", { class: "text-xs text-muted" }, row.original.marketBook) : null,
      ]),
  },
  {
    id: "edge",
    header: sortHeader("Edge"),
    accessorFn: (r) => r.edge ?? -1,
    cell: ({ row }) =>
      h("p", { class: (row.original.edge ?? 0) > 0 ? "text-green-600 font-semibold" : "text-muted" }, row.original.edge != null ? fmtSigned(row.original.edge * 100, 1, "%") : "—"),
  },
  {
    id: "ev",
    header: sortHeader("EV"),
    accessorFn: (r) => r.ev ?? -1,
    cell: ({ row }) =>
      h("p", { class: (row.original.ev ?? 0) > 0 ? "text-green-600 font-semibold" : "text-muted" }, row.original.ev != null ? fmtSigned(row.original.ev * 100, 1, "%") : "—"),
  },
  {
    id: "two",
    header: sortHeader("2+ TDs"),
    accessorFn: (r) => r.twoPlusProb ?? 0,
    cell: ({ row }) => h("p", { class: "text-muted" }, fmtPct(row.original.twoPlusProb, 1)),
  },
  {
    id: "usage",
    header: "Red-zone role",
    cell: ({ row }) => {
      const u = usage(row.original);
      const parts: string[] = [];
      if ((u.i10CarryShare ?? 0) >= 0.05) parts.push(`${fmtPct(u.i10CarryShare)} i10 carries`);
      if ((u.rzTargetShare ?? 0) >= 0.05) parts.push(`${fmtPct(u.rzTargetShare)} RZ tgts`);
      if ((u.ezTargetShare ?? 0) >= 0.1) parts.push(`${fmtPct(u.ezTargetShare)} EZ tgts`);
      return h("p", { class: "text-xs text-muted max-w-48" }, parts.join(" · ") || "—");
    },
  },
  {
    id: "grade",
    header: sortHeader("Grade"),
    accessorFn: (r) => r.grade ?? -1,
    cell: ({ row }) => h(UBadge, { color: gradeColor(row.original.grade), variant: "subtle", size: "lg", label: row.original.grade?.toFixed(1) ?? "—" }),
  },
];
const sorting = ref([{ id: "anytime", desc: true }]);
watch(hasOdds, (v) => (sorting.value = [{ id: v ? "grade" : "anytime", desc: true }]), { immediate: true });

// --- Detail modal ---
const open = ref(false);
const sel = shallowRef<TdRow | null>(null);
function openDetail(_e: Event, row: TableRow<TdRow>) {
  sel.value = row.original;
  open.value = true;
}
const selUsage = computed(() => (sel.value ? usage(sel.value) : {}));
const selFactors = computed(() => ((sel.value?.factors ?? []) as unknown as string[]));
const usageRows = [
  { key: "carryShare", label: "Carry share" },
  { key: "i10CarryShare", label: "Inside-10 carry share" },
  { key: "xRushTdShare", label: "Share of team rushing xTD" },
  { key: "targetShare", label: "Target share" },
  { key: "rzTargetShare", label: "Red-zone target share" },
  { key: "ezTargetShare", label: "End-zone target share" },
  { key: "xRecTdShare", label: "Share of team receiving xTD" },
  { key: "snapPct", label: "Snap share (season, weighted)" },
  { key: "recentSnapPct", label: "Snap share (last 2 games)" },
];
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'p-6 sm:p-8 max-w-xl' }">
    <template #content>
      <div v-if="sel" class="flex flex-col gap-5">
        <div class="flex items-center gap-4">
          <UAvatar :src="sel.headshot ?? undefined" :alt="sel.playerName" size="3xl" />
          <div>
            <h1 class="text-xl font-bold">{{ sel.playerName }}</h1>
            <p class="text-sm text-muted">{{ sel.position }} · {{ sel.team }} vs {{ sel.opponent }}<span v-if="sel.injuryStatus"> · {{ sel.injuryStatus }}</span></p>
          </div>
          <UBadge class="ml-auto" :color="gradeColor(sel.grade)" variant="subtle" size="lg" :label="`Grade ${sel.grade?.toFixed(1) ?? '—'}`" />
        </div>

        <div class="grid grid-cols-3 gap-3 text-sm">
          <div><p class="text-muted">Anytime TD</p><p class="font-bold text-lg">{{ fmtPct(sel.anytimeProb, 1) }}</p><p class="text-xs text-muted">fair {{ fmtOdds(sel.fairOdds) }}</p></div>
          <div><p class="text-muted">Best price</p><p class="font-bold text-lg">{{ fmtOdds(sel.marketOdds) }}</p><p class="text-xs text-muted">{{ sel.marketBook ?? "no line" }}</p></div>
          <div><p class="text-muted">Market (no-vig)</p><p class="font-bold text-lg">{{ fmtPct(sel.marketFairProb, 1) }}</p></div>
          <div><p class="text-muted">Blended</p><p class="font-bold">{{ fmtPct(sel.blendedProb, 1) }}</p></div>
          <div><p class="text-muted">EV · ¼ Kelly</p><p class="font-bold">{{ sel.ev != null ? fmtSigned(sel.ev * 100, 1, '%') : '—' }} · {{ sel.kelly != null ? fmtPct(sel.kelly, 1) : '—' }}</p></div>
          <div><p class="text-muted">2+ TDs</p><p class="font-bold">{{ fmtPct(sel.twoPlusProb, 1) }}</p></div>
          <div><p class="text-muted">Exp. rush TDs</p><p class="font-bold">{{ sel.expRushTds?.toFixed(2) ?? '—' }}</p></div>
          <div><p class="text-muted">Exp. rec. TDs</p><p class="font-bold">{{ sel.expRecTds?.toFixed(2) ?? '—' }}</p></div>
          <div><p class="text-muted">Games this season</p><p class="font-bold">{{ selUsage.gamesPlayed ?? '—' }}</p></div>
        </div>

        <div v-if="selFactors.length">
          <h2 class="text-sm font-semibold text-muted mb-2">Why</h2>
          <ul class="list-disc pl-5 text-sm flex flex-col gap-1">
            <li v-for="f in selFactors" :key="f">{{ f }}</li>
          </ul>
        </div>

        <div>
          <h2 class="text-sm font-semibold text-muted mb-2">Opportunity profile (recency-weighted)</h2>
          <table class="w-full text-sm">
            <tbody>
              <tr v-for="r in usageRows" :key="r.key" class="border-t border-gray-100">
                <td class="py-1">{{ r.label }}</td>
                <td class="text-right font-mono">{{ fmtPct(selUsage[r.key] ?? null, 0) }}</td>
              </tr>
              <tr class="border-t border-gray-100">
                <td class="py-1">Expected TDs (season, weighted) · actual</td>
                <td class="text-right font-mono">{{ ((selUsage.xRushTd ?? 0) + (selUsage.xRecTd ?? 0)).toFixed(2) }} · {{ ((selUsage.rushTds ?? 0) + (selUsage.recTds ?? 0)).toFixed(2) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </UModal>

  <div class="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
    <div class="flex flex-col mx-auto container py-10 gap-4 px-4">
      <NflTabs />

      <div class="flex flex-wrap items-center gap-3">
        <USelect v-model="selected" :items="options" class="w-56" placeholder="Select a week" />
        <USelect v-model="teamFilter" :items="teamOptions" class="w-36" placeholder="All teams" />
        <USelect v-model="positionFilter" :items="['QB', 'RB', 'WR', 'TE']" multiple class="w-48" placeholder="Positions" />
        <UInput v-model="search" icon="i-lucide-search" placeholder="Search player" class="w-48" />
        <USwitch v-model="onlyOdds" label="Only players with odds" :disabled="!hasOdds" />
        <div v-if="record && record.n > 0" class="ml-auto flex flex-wrap gap-x-6 text-sm">
          <span><span class="text-muted">Hit rate</span> <b>{{ fmtPct(record.actual, 1) }}</b> <span class="text-muted">vs {{ fmtPct(record.predicted, 1) }} predicted ({{ record.n }})</span></span>
          <span v-if="record.bets"><span class="text-muted">+EV props</span> <b :class="record.units >= 0 ? 'text-green-600' : 'text-red-600'">{{ fmtSigned(record.units, 2) }}u</b> <span class="text-muted">({{ record.bets }})</span></span>
        </div>
      </div>

      <p class="text-muted text-sm max-w-4xl">
        Probabilities are conditional on the player suiting up (anytime-TD bets are void if he's inactive). Each player's share of his team's rushing and
        receiving TDs comes from expected TDs by field position, inside-10 carries, red-zone and end-zone targets, snap trends and injuries, adjusted for the
        opponent's TDs allowed by position, then run through the same 10,000 game simulations as the moneyline model.
      </p>

      <div v-if="topPlays.length" class="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <UCard v-for="p in topPlays" :key="p.playerId" class="cursor-pointer" @click="openDetail($event, { original: p } as any)">
          <div class="flex items-center gap-3">
            <UAvatar :src="p.headshot ?? undefined" :alt="p.playerName" size="lg" />
            <div class="min-w-0">
              <p class="font-bold truncate">{{ p.playerName }}</p>
              <p class="text-xs text-muted">{{ p.position }} · {{ p.team }} vs {{ p.opponent }}</p>
            </div>
            <UBadge class="ml-auto" :color="gradeColor(p.grade)" variant="subtle" :label="p.grade != null ? p.grade.toFixed(1) : fmtPct(p.anytimeProb)" />
          </div>
          <p class="text-sm mt-3">
            Model {{ fmtPct(p.anytimeProb) }} (fair {{ fmtOdds(p.fairOdds) }})<template v-if="p.marketOdds != null"> · best {{ fmtOdds(p.marketOdds) }} {{ p.marketBook }} · EV {{ fmtSigned((p.ev ?? 0) * 100, 1, "%") }}</template>
          </p>
        </UCard>
      </div>

      <p v-if="rowsError" class="text-red-500 text-sm">Failed to load touchdown predictions.</p>
      <p v-else-if="!rows?.length" class="text-muted text-sm">No touchdown predictions for this week yet.</p>
      <UTable v-else v-model:sorting="sorting" :data="filtered" :columns="columns" class="bg-white/60 rounded-lg" @select="openDetail" />
    </div>
  </div>
</template>
