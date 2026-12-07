<script setup lang="ts">
import type { TableColumn, TableRow } from "@nuxt/ui";
import type { Database } from "~~/database.types";

const UAvatar = resolveComponent("UAvatar");
const UButton = resolveComponent("UButton");

useSeoMeta({
  title: "NFL Game Predictions - Edge AI Bets",
  description: "Simulated scores and projected winners for every NFL game, from 10,000 drive-by-drive simulations, next to the market's lines.",
  robots: "noindex, nofollow",
});

type GameRow = Database["public"]["Tables"]["nflGamePredictions"]["Row"];
type Factor = { team: string | null; label: string; points: number | null; detail?: string };
type RatingSnap = Record<string, number>;

const client = useSupabaseClient<Database>();
const { season, week, selected, options } = await useNflWeek();

const { data: games, error: gamesError } = await useAsyncData(
  () => `nfl-games-${season.value}-${week.value}`,
  async () => {
    if (season.value == null || week.value == null) return [] as GameRow[];
    const { data, error } = await client
      .from("nflGamePredictions")
      .select("*")
      .eq("season", season.value)
      .eq("week", week.value)
      .order("gameday", { ascending: true })
      .order("gametime", { ascending: true });
    if (error) throw error;
    return data ?? [];
  },
  { watch: [season, week] }
);

// Season-long track record of the projected winner, and how close the scores were.
const { data: record } = await useAsyncData("nfl-games-record", async () => {
  const { data, error } = await client
    .from("nflGamePredictions")
    .select("favoriteCorrect, projHomeScore, projAwayScore, actualHomeScore, actualAwayScore")
    .not("evaluatedAt", "is", null);
  if (error) throw error;
  const rows = (data ?? []).filter((r) => r.favoriteCorrect != null);
  const marginErrors = rows
    .filter((r) => r.actualHomeScore != null && r.actualAwayScore != null)
    .map((r) => Math.abs(r.projHomeScore - r.projAwayScore - (r.actualHomeScore! - r.actualAwayScore!)));
  return {
    games: rows.length,
    correct: rows.filter((r) => r.favoriteCorrect).length,
    winnerPct: rows.length ? rows.filter((r) => r.favoriteCorrect).length / rows.length : null,
    marginError: marginErrors.length ? marginErrors.reduce((s, v) => s + v, 0) / marginErrors.length : null,
  };
});

function winnerOf(g: GameRow) {
  return g.projectedWinner ?? (g.winProbHome >= 0.5 ? g.homeTeam : g.awayTeam);
}
function winnerProbOf(g: GameRow) {
  return g.projectedWinnerProb ?? Math.max(g.winProbHome, 1 - g.winProbHome);
}
/** Market's no-vig win chance for the model's projected winner. */
function marketWinnerProb(g: GameRow) {
  if (g.marketHomeProb == null) return null;
  return winnerOf(g) === g.homeTeam ? g.marketHomeProb : 1 - g.marketHomeProb;
}
/** "SEA -3.5" style spread for the home team (projSpread/marketSpread are home margins). */
function homeLine(g: GameRow, margin: number | null) {
  return margin == null ? "—" : `${g.homeTeam} ${margin === 0 ? "PK" : fmtSigned(-margin, 1)}`;
}

function teamCell(team: string, sub?: string | null) {
  return h("div", { class: "flex items-center gap-2" }, [
    h(UAvatar, { src: nflLogo(team), alt: team, size: "md", ui: { root: "bg-white/75 p-1", image: "object-contain rounded-none" } }),
    h("div", {}, [h("p", { class: "font-semibold text-highlighted" }, team), sub ? h("p", { class: "text-xs text-muted" }, sub) : null]),
  ]);
}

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

const columns: TableColumn<GameRow>[] = [
  {
    id: "kickoff",
    header: sortHeader("Kickoff"),
    accessorFn: (r) => `${r.gameday} ${r.gametime ?? ""}`,
    cell: ({ row }) => h("p", { class: "text-sm text-highlighted whitespace-nowrap" }, kickoffLabel(row.original.gameday, row.original.gametime)),
  },
  {
    id: "matchup",
    header: "Matchup",
    cell: ({ row }) =>
      h("div", { class: "flex items-center gap-3" }, [
        teamCell(row.original.awayTeam, row.original.awayQb),
        h("span", { class: "text-muted" }, "@"),
        teamCell(row.original.homeTeam, row.original.homeQb),
      ]),
  },
  {
    id: "score",
    header: "Simulated Score",
    cell: ({ row }) => {
      const g = row.original;
      const final = g.actualHomeScore != null && g.actualAwayScore != null;
      return h("div", {}, [
        h("p", { class: "font-bold text-highlighted" }, `${g.awayTeam} ${g.projAwayScore.toFixed(1)} - ${g.projHomeScore.toFixed(1)} ${g.homeTeam}`),
        final ? h("p", { class: "text-xs text-muted" }, `Final ${g.actualAwayScore}-${g.actualHomeScore}`) : null,
      ]);
    },
  },
  {
    id: "winner",
    header: sortHeader("Projected Winner"),
    accessorFn: (r) => winnerProbOf(r),
    cell: ({ row }) => {
      const g = row.original;
      const mkt = marketWinnerProb(g);
      return teamCell(winnerOf(g), `${fmtPct(winnerProbOf(g))} to win${mkt != null ? ` · market ${fmtPct(mkt)}` : ""}`);
    },
  },
  {
    id: "spread",
    header: "Spread (model / market)",
    cell: ({ row }) =>
      h("div", {}, [
        h("p", { class: "font-semibold text-highlighted whitespace-nowrap" }, homeLine(row.original, row.original.projSpread)),
        h("p", { class: "text-xs text-muted whitespace-nowrap" }, `market ${homeLine(row.original, row.original.marketSpread)}`),
      ]),
  },
  {
    id: "total",
    header: "Total (model / market)",
    cell: ({ row }) =>
      h("div", {}, [
        h("p", { class: "font-semibold text-highlighted" }, row.original.projTotal.toFixed(1)),
        h("p", { class: "text-xs text-muted" }, `market ${row.original.marketTotal ?? "—"}`),
      ]),
  },
];
const sorting = ref([{ id: "kickoff", desc: false }]);

// --- Detail modal ---
const open = ref(false);
const sel = shallowRef<GameRow | null>(null);
const gameTds = ref<{ playerName: string; team: string; position: string; anytimeProb: number; marketOdds: number | null }[]>([]);

async function openDetail(_e: Event, row: TableRow<GameRow>) {
  sel.value = row.original;
  open.value = true;
  gameTds.value = [];
  const { data } = await client
    .from("nflTdPredictions")
    .select("playerName, team, position, anytimeProb, marketOdds")
    .eq("gameId", row.original.gameId)
    .order("anytimeProb", { ascending: false })
    .limit(8);
  gameTds.value = data ?? [];
}

const factors = computed(() => ((sel.value?.factors ?? []) as unknown as Factor[]));
const weather = computed(() => sel.value?.weather as any);
const topScores = computed(() => ((sel.value?.topScores ?? []) as unknown as { score: string; pct: number }[]));
const teamTds = computed(() => sel.value?.teamTds as any);

const ratingRows: { key: string; label: string; fmt: (v: number) => string; lowerBetter?: boolean }[] = [
  { key: "netPtsPerGame", label: "Net rating (pts/game vs avg)", fmt: (v) => fmtSigned(v, 1) },
  { key: "offEpa", label: "Off. EPA/play (adj.)", fmt: (v) => v.toFixed(3) },
  { key: "defEpa", label: "Def. EPA/play allowed (adj.)", fmt: (v) => v.toFixed(3), lowerBetter: true },
  { key: "offPassEpa", label: "Off. EPA/dropback", fmt: (v) => v.toFixed(3) },
  { key: "offRushEpa", label: "Off. EPA/rush", fmt: (v) => v.toFixed(3) },
  { key: "defPassEpa", label: "Def. EPA/dropback allowed", fmt: (v) => v.toFixed(3), lowerBetter: true },
  { key: "defRushEpa", label: "Def. EPA/rush allowed", fmt: (v) => v.toFixed(3), lowerBetter: true },
  { key: "offSuccess", label: "Off. success rate", fmt: (v) => fmtPct(v, 1) },
  { key: "defSuccess", label: "Def. success rate allowed", fmt: (v) => fmtPct(v, 1), lowerBetter: true },
  { key: "offExplosive", label: "Off. explosive play rate", fmt: (v) => fmtPct(v, 1) },
  { key: "offRzTdPct", label: "Red-zone TD%", fmt: (v) => fmtPct(v, 0) },
  { key: "defRzTdPct", label: "Red-zone TD% allowed", fmt: (v) => fmtPct(v, 0), lowerBetter: true },
  { key: "offThirdDownPct", label: "3rd-down conversion", fmt: (v) => fmtPct(v, 0) },
  { key: "defThirdDownPct", label: "3rd-down conv. allowed", fmt: (v) => fmtPct(v, 0), lowerBetter: true },
  { key: "offToPerDrive", label: "Giveaways / drive", fmt: (v) => v.toFixed(3), lowerBetter: true },
  { key: "defToPerDrive", label: "Takeaways / drive", fmt: (v) => v.toFixed(3) },
  { key: "offSackRate", label: "Sack rate (off.)", fmt: (v) => fmtPct(v, 1), lowerBetter: true },
  { key: "defSackRate", label: "Sack rate (def.)", fmt: (v) => fmtPct(v, 1) },
  { key: "offProe", label: "Pass rate over expected", fmt: (v) => fmtSigned(v, 1, "%") },
  { key: "drivesPerGame", label: "Drives / game (pace)", fmt: (v) => v.toFixed(1) },
];

function better(key: string, lowerBetter: boolean | undefined, side: "home" | "away") {
  const a = (sel.value?.awayRating as unknown as RatingSnap)?.[key];
  const h2 = (sel.value?.homeRating as unknown as RatingSnap)?.[key];
  if (a == null || h2 == null || a === h2) return false;
  const homeBetter = lowerBetter ? h2 < a : h2 > a;
  return side === "home" ? homeBetter : !homeBetter;
}
</script>

<template>
  <UModal v-model:open="open" :ui="{ content: 'p-6 sm:p-8 max-w-3xl' }">
    <template #content>
      <div v-if="sel" class="flex flex-col gap-5 max-h-[85vh] overflow-y-auto">
        <div>
          <h1 class="text-xl font-bold">{{ sel.awayTeam }} @ {{ sel.homeTeam }}</h1>
          <p class="text-sm text-muted">
            {{ kickoffLabel(sel.gameday, sel.gametime) }} · {{ sel.stadium }}
            <span v-if="weather"> · {{ weather.indoor ? "Indoors" : [weather.tempF != null ? `${Math.round(weather.tempF)}°F` : null, weather.windMph != null ? `wind ${Math.round(weather.windMph)} mph` : null, weather.description].filter(Boolean).join(", ") || "Weather n/a" }}</span>
          </p>
        </div>

        <div class="flex items-center justify-around rounded-lg bg-gray-50 py-4">
          <div class="flex flex-col items-center gap-1">
            <img :src="nflLogo(sel.awayTeam)" class="w-12 h-12 object-contain" />
            <p class="font-semibold">{{ sel.awayTeam }}</p>
            <p class="text-3xl font-bold">{{ sel.projAwayScore.toFixed(1) }}</p>
            <p class="text-xs text-muted">{{ sel.awayQb }}</p>
          </div>
          <div class="text-center">
            <p class="text-xs font-semibold tracking-wider text-muted">SIMULATED</p>
            <p class="text-muted">@</p>
            <p v-if="sel.actualHomeScore != null" class="text-xs text-muted">Final {{ sel.actualAwayScore }}-{{ sel.actualHomeScore }}</p>
          </div>
          <div class="flex flex-col items-center gap-1">
            <img :src="nflLogo(sel.homeTeam)" class="w-12 h-12 object-contain" />
            <p class="font-semibold">{{ sel.homeTeam }}</p>
            <p class="text-3xl font-bold">{{ sel.projHomeScore.toFixed(1) }}</p>
            <p class="text-xs text-muted">{{ sel.homeQb }}</p>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
          <div><p class="text-muted">Projected winner</p><p class="font-bold text-lg">{{ winnerOf(sel) }} {{ fmtPct(winnerProbOf(sel), 1) }}</p><p class="text-xs text-muted">market {{ fmtPct(marketWinnerProb(sel), 1) }}</p></div>
          <div><p class="text-muted">Spread</p><p class="font-bold text-lg">{{ homeLine(sel, sel.projSpread) }}</p><p class="text-xs text-muted">market {{ homeLine(sel, sel.marketSpread) }}</p></div>
          <div><p class="text-muted">Total</p><p class="font-bold text-lg">{{ sel.projTotal.toFixed(1) }}</p><p class="text-xs text-muted">market {{ sel.marketTotal ?? "—" }}</p></div>
          <div><p class="text-muted">{{ sel.homeTeam }} covers market spread</p><p class="font-bold">{{ fmtPct(sel.homeCoverProb) }}</p></div>
          <div><p class="text-muted">Over market total</p><p class="font-bold">{{ fmtPct(sel.overProb) }}</p></div>
          <div><p class="text-muted">Margin std. dev.</p><p class="font-bold">{{ sel.marginStd?.toFixed(1) ?? "—" }} pts</p></div>
        </div>

        <div>
          <h2 class="text-sm font-semibold text-muted mb-2">What's driving it</h2>
          <ul class="flex flex-col gap-1 text-sm">
            <li v-for="(f, i) in factors" :key="i" class="flex items-center justify-between gap-3">
              <span class="flex items-center gap-2">
                <img v-if="f.team" :src="nflLogo(f.team)" class="w-5 h-5 object-contain" />
                <span>{{ f.label }}<span v-if="f.detail" class="text-muted"> — {{ f.detail }}</span></span>
              </span>
              <span v-if="f.points != null" class="font-mono text-xs" :class="f.points >= 0 ? 'text-green-600' : 'text-red-600'">{{ fmtSigned(f.points, 2) }} pts</span>
            </li>
            <li v-if="!factors.length" class="text-muted">No situational adjustments.</li>
          </ul>
        </div>

        <div>
          <h2 class="text-sm font-semibold text-muted mb-2">Team profiles (recency-weighted, opponent-adjusted)</h2>
          <table class="w-full text-sm">
            <thead>
              <tr class="text-muted text-xs">
                <th class="text-left font-medium py-1">Stat</th>
                <th class="text-right font-medium">{{ sel.awayTeam }}</th>
                <th class="text-right font-medium">{{ sel.homeTeam }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in ratingRows" :key="r.key" class="border-t border-gray-100">
                <td class="py-1">{{ r.label }}</td>
                <td class="text-right font-mono" :class="better(r.key, r.lowerBetter, 'away') ? 'font-bold text-green-700' : ''">{{ (sel.awayRating as any)?.[r.key] != null ? r.fmt((sel.awayRating as any)[r.key]) : '—' }}</td>
                <td class="text-right font-mono" :class="better(r.key, r.lowerBetter, 'home') ? 'font-bold text-green-700' : ''">{{ (sel.homeRating as any)?.[r.key] != null ? r.fmt((sel.homeRating as any)[r.key]) : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="grid sm:grid-cols-2 gap-6">
          <div>
            <h2 class="text-sm font-semibold text-muted mb-2">Most common simulated finals (away-home)</h2>
            <div class="flex flex-col gap-1.5">
              <div v-for="s in topScores.slice(0, 8)" :key="s.score" class="flex items-center gap-2">
                <p class="font-mono text-sm w-14 shrink-0">{{ s.score }}</p>
                <div class="flex-1 h-3 bg-gray-100 rounded overflow-hidden">
                  <div class="h-full bg-primary-500" :style="{ width: `${Math.min(100, s.pct * 15)}%` }"></div>
                </div>
                <p class="text-xs text-muted w-12 text-right">{{ s.pct.toFixed(1) }}%</p>
              </div>
            </div>
          </div>
          <div>
            <h2 class="text-sm font-semibold text-muted mb-2">Likeliest TD scorers</h2>
            <ul class="text-sm flex flex-col gap-1">
              <li v-for="p in gameTds" :key="p.playerName" class="flex justify-between">
                <span class="flex items-center gap-2"><img :src="nflLogo(p.team)" class="w-4 h-4 object-contain" />{{ p.playerName }} <span class="text-muted text-xs">{{ p.position }}</span></span>
                <span class="font-mono">{{ fmtPct(p.anytimeProb) }}<span class="text-muted text-xs" v-if="p.marketOdds != null"> ({{ fmtOdds(p.marketOdds) }})</span></span>
              </li>
            </ul>
            <p v-if="teamTds" class="text-xs text-muted mt-2">
              Expected TDs — {{ sel.awayTeam }}: {{ (teamTds.away.rush + teamTds.away.pass).toFixed(2) }} ({{ teamTds.away.rush.toFixed(2) }} rush) ·
              {{ sel.homeTeam }}: {{ (teamTds.home.rush + teamTds.home.pass).toFixed(2) }} ({{ teamTds.home.rush.toFixed(2) }} rush)
            </p>
          </div>
        </div>
      </div>
    </template>
  </UModal>

  <div class="min-h-screen bg-gradient-to-br from-gray-50 via-white to-gray-100">
    <div class="flex flex-col mx-auto container py-10 gap-4 px-4">
      <NflTabs />

      <div class="flex flex-wrap items-center justify-between gap-4">
        <USelect v-model="selected" :items="options" class="w-56" placeholder="Select a week" />
        <div v-if="record && record.games > 0" class="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span><span class="text-muted">Projected winners</span> <b>{{ record.correct }}/{{ record.games }}</b> <span class="text-muted">({{ fmtPct(record.winnerPct) }})</span></span>
          <span v-if="record.marginError != null"><span class="text-muted">Avg. margin miss</span> <b>{{ record.marginError.toFixed(1) }} pts</b></span>
        </div>
      </div>

      <p class="text-muted text-sm max-w-4xl">
        Every game is simulated 10,000 times, drive by drive, from opponent-adjusted EPA, drive results, red-zone finishing, turnovers, pace, QB changes,
        injuries, rest, travel, weather and home field. Each row shows the average simulated score, who wins most often, and the model's spread and total
        next to the market's. Use it to make your own call.
      </p>

      <p v-if="gamesError" class="text-red-500 text-sm">Failed to load NFL predictions.</p>
      <p v-else-if="!games?.length" class="text-muted text-sm">No predictions for this week yet. Run the NFL model from the admin dashboard.</p>
      <UTable v-else v-model:sorting="sorting" :data="games" :columns="columns" class="bg-white/60 rounded-lg" @select="openDetail" />
    </div>
  </div>
</template>
