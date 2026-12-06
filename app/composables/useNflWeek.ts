// Shared season/week picker state for the NFL pages. Weeks come from what's
// actually been predicted; the selection lives in the URL (?season=&week=)
// so tabs keep the same week when switching.

import type { Database } from "~~/database.types";

export async function useNflWeek() {
  const client = useSupabaseClient<Database>();
  const route = useRoute();
  const router = useRouter();

  const { data: weeks } = await useAsyncData("nfl-weeks", async () => {
    const { data, error } = await client
      .from("nflGamePredictions")
      .select("season, week")
      .order("season", { ascending: false })
      .order("week", { ascending: false });
    if (error) throw error;
    const seen = new Set<string>();
    return (data ?? []).filter((r) => {
      const k = `${r.season}-${r.week}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  });

  const selected = computed<string | undefined>({
    get() {
      if (route.query.season && route.query.week) return `${route.query.season}-${route.query.week}`;
      const latest = weeks.value?.[0];
      return latest ? `${latest.season}-${latest.week}` : undefined;
    },
    set(v) {
      if (!v) return;
      const [season, week] = v.split("-");
      router.replace({ query: { ...route.query, season, week } });
    },
  });

  const season = computed(() => (selected.value ? Number(selected.value.split("-")[0]) : null));
  const week = computed(() => (selected.value ? Number(selected.value.split("-")[1]) : null));
  const options = computed(() =>
    (weeks.value ?? []).map((w) => ({ label: `${w.season} · ${nflWeekLabel(w.week)}`, value: `${w.season}-${w.week}` }))
  );

  return { season, week, selected, options };
}
