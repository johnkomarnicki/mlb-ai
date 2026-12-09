import type { SupabaseClient } from "@supabase/supabase-js";
import type { CbbScheduleGame } from "./data";

// Betting lines for finished college games, for against-the-spread (ATS) and
// over/under records. Source: the DraftKings line in ESPN's archived game
// files (hoopR-mbb-raw, refreshed daily), the same lines the backtest used.
// Games we predicted also store the Odds API consensus line at prediction
// time, used only when ESPN has none.

const RAW = "https://raw.githubusercontent.com/sportsdataverse/hoopR-mbb-raw/main/mbb/json/final";

export type CbbLine = { gameId: number; spread: number | null; total: number | null };

let lastFetchError: string | null = null;

export async function fetchEspnCbbLine(gameId: number): Promise<CbbLine | null> {
  try {
    const res = await fetch(`${RAW}/${gameId}.json`);
    if (!res.ok) {
      // 404 = ESPN's file for this game isn't published yet; 429/403 = GitHub throttling
      lastFetchError = `HTTP ${res.status} for game ${gameId}`;
      return null;
    }
    const data = (await res.json()) as any;
    const pick = (data?.pickcenter ?? []).find((p: any) => p?.spread != null || p?.overUnder != null);
    if (!pick) return { gameId, spread: null, total: null };
    // ESPN's spread is the home line (negative = home favored)
    return { gameId, spread: pick.spread ?? null, total: pick.overUnder ?? null };
  } catch (e: any) {
    lastFetchError = `${e?.message ?? e} (game ${gameId})`;
    return null;
  }
}

/** Reads every row of a query, 1,000 at a time (PostgREST's page cap). */
export async function selectAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Fetch ESPN lines for finished games that don't have one stored yet. */
export async function backfillCbbLines(
  client: SupabaseClient<any>,
  season: number,
  schedule: CbbScheduleGame[],
  opts: { limit?: number; concurrency?: number; sinceDays?: number } = {}
): Promise<{ fetched: number; withLine: number; remaining: number; failed: number; lastError: string | null; finals: number; alreadyStored: number }> {
  const have = new Set(
    (await selectAll<{ gameId: number }>((a, b) =>
      client.from("cbbGameLines").select("gameId").eq("season", season).eq("espnChecked", true).range(a, b)
    )).map((r) => r.gameId)
  );
  const cutoff = opts.sinceDays != null ? new Date(Date.now() - opts.sinceDays * 86_400_000).toISOString().slice(0, 10) : null;
  const todo = schedule
    .filter((g) => g.status === "STATUS_FINAL" && !have.has(g.gameId) && (!cutoff || g.dateEt >= cutoff))
    .sort((a, b) => (a.dateEt < b.dateEt ? 1 : -1)); // newest first
  const batch = todo.slice(0, opts.limit ?? 600);
  const conc = opts.concurrency ?? 16;
  const rows: any[] = [];
  let failed = 0;
  lastFetchError = null;
  for (let i = 0; i < batch.length; i += conc) {
    const got = await Promise.all(batch.slice(i, i + conc).map((g) => fetchEspnCbbLine(g.gameId).then((l) => ({ g, l }))));
    for (const { g, l } of got) {
      if (!l) { failed++; continue; } // fetch failed: try again next time
      rows.push({ gameId: g.gameId, season, gameDate: g.dateEt, homeId: g.home.id, awayId: g.away.id,
        spread: l.spread, total: l.total, source: "espn", espnChecked: true, updatedAt: new Date().toISOString() });
    }
  }
  // ESPN line found: store it (replaces a consensus line). No ESPN line: keep
  // any consensus line we stored, but mark the game as checked.
  const found = rows.filter((r) => r.spread != null || r.total != null);
  const empty = rows.filter((r) => r.spread == null && r.total == null);
  for (let i = 0; i < found.length; i += 500) {
    const { error } = await client.from("cbbGameLines").upsert(found.slice(i, i + 500), { onConflict: "gameId" });
    if (error) throw new Error(`cbbGameLines: ${error.message}`);
  }
  for (let i = 0; i < empty.length; i += 500) {
    const chunk = empty.slice(i, i + 500);
    const { error } = await client.from("cbbGameLines").upsert(chunk, { onConflict: "gameId", ignoreDuplicates: true });
    if (error) throw new Error(`cbbGameLines: ${error.message}`);
    const { error: e2 } = await client.from("cbbGameLines").update({ espnChecked: true }).in("gameId", chunk.map((r) => r.gameId));
    if (e2) throw new Error(`cbbGameLines: ${e2.message}`);
  }
  return {
    fetched: rows.length,
    withLine: rows.filter((r) => r.spread != null).length,
    remaining: Math.max(0, todo.length - rows.length),
    failed,
    lastError: lastFetchError,
    finals: schedule.filter((g) => g.status === "STATUS_FINAL").length,
    alreadyStored: have.size,
  };
}

export type CbbAts = {
  atsWins: number; atsLosses: number; atsPushes: number;
  atsFavWins: number; atsFavLosses: number; atsDogWins: number; atsDogLosses: number;
  atsHomeWins: number; atsHomeLosses: number; atsAwayWins: number; atsAwayLosses: number;
  atsLast10: string | null;
  avgCoverMargin: number | null; // points beyond the spread, per game
  overs: number; unders: number; totalPushes: number;
};

/** ATS and over/under records per team from finished games with a line. */
export function computeCbbAts(schedule: CbbScheduleGame[], lines: Map<number, { spread: number | null; total: number | null }>): Map<number, CbbAts> {
  const out = new Map<number, CbbAts & { _margins: number[]; _results: string[] }>();
  const get = (t: number) => {
    let a = out.get(t);
    if (!a) {
      a = { atsWins: 0, atsLosses: 0, atsPushes: 0, atsFavWins: 0, atsFavLosses: 0, atsDogWins: 0, atsDogLosses: 0,
        atsHomeWins: 0, atsHomeLosses: 0, atsAwayWins: 0, atsAwayLosses: 0, atsLast10: null, avgCoverMargin: null,
        overs: 0, unders: 0, totalPushes: 0, _margins: [], _results: [] };
      out.set(t, a);
    }
    return a;
  };
  const finals = schedule
    .filter((g) => g.status === "STATUS_FINAL" && g.homeScore != null && g.awayScore != null && lines.has(g.gameId))
    .sort((a, b) => a.startUtc.toMillis() - b.startUtc.toMillis());
  for (const g of finals) {
    const l = lines.get(g.gameId)!;
    const margin = g.homeScore! - g.awayScore!;
    if (l.spread != null) {
      const homeCover = margin + l.spread; // > 0 home covered
      for (const [team, isHome] of [[g.home.id, true], [g.away.id, false]] as const) {
        const a = get(team);
        const c = isHome ? homeCover : -homeCover;
        const fav = isHome ? l.spread < 0 : l.spread > 0;
        a._margins.push(c);
        if (c === 0) { a.atsPushes++; a._results.push("P"); continue; }
        const win = c > 0;
        a._results.push(win ? "W" : "L");
        if (win) a.atsWins++; else a.atsLosses++;
        if (l.spread !== 0) { if (fav) { if (win) a.atsFavWins++; else a.atsFavLosses++; } else { if (win) a.atsDogWins++; else a.atsDogLosses++; } }
        if (isHome) { if (win) a.atsHomeWins++; else a.atsHomeLosses++; } else { if (win) a.atsAwayWins++; else a.atsAwayLosses++; }
      }
    }
    if (l.total != null) {
      const diff = g.homeScore! + g.awayScore! - l.total;
      for (const team of [g.home.id, g.away.id]) {
        const a = get(team);
        if (diff > 0) a.overs++; else if (diff < 0) a.unders++; else a.totalPushes++;
      }
    }
  }
  const result = new Map<number, CbbAts>();
  for (const [team, a] of out) {
    const last = a._results.slice(-10);
    const { _margins, _results, ...rest } = a;
    result.set(team, {
      ...rest,
      atsLast10: last.length ? `${last.filter((r) => r === "W").length}-${last.filter((r) => r === "L").length}${last.includes("P") ? `-${last.filter((r) => r === "P").length}` : ""}` : null,
      avgCoverMargin: _margins.length ? Math.round((_margins.reduce((s, v) => s + v, 0) / _margins.length) * 10) / 10 : null,
    });
  }
  return result;
}

/** All stored lines for a season, ESPN preferred over the Odds API consensus. */
export async function loadCbbLines(client: SupabaseClient<any>, season: number) {
  const rows = await selectAll<{ gameId: number; spread: number | null; total: number | null; source: string }>((a, b) =>
    client.from("cbbGameLines").select("gameId, spread, total, source").eq("season", season).range(a, b)
  );
  const map = new Map<number, { spread: number | null; total: number | null }>();
  for (const r of rows) {
    const cur = map.get(r.gameId);
    if (!cur || r.source === "espn" || cur.spread == null) map.set(r.gameId, { spread: r.spread, total: r.total });
  }
  return map;
}

/** Recompute ATS records and write them onto existing cbbTeamRatings rows. */
export async function refreshCbbAts(client: SupabaseClient<any>, season: number, schedule: CbbScheduleGame[]) {
  const ats = computeCbbAts(schedule, await loadCbbLines(client, season));
  const { data: teams, error } = await client.from("cbbTeamRatings").select("teamId").eq("season", season);
  if (error) throw new Error(error.message);
  const ids = (teams ?? []).map((t: any) => t.teamId as number);
  if (!ids.length) throw new Error(`no cbbTeamRatings rows for ${season} yet: run the CBB model once first`);
  let updated = 0;
  let firstError: string | null = null;
  for (let i = 0; i < ids.length; i += 20) {
    await Promise.all(ids.slice(i, i + 20).map(async (id) => {
      const a = ats.get(id);
      if (!a) return;
      const { error: e } = await client.from("cbbTeamRatings").update(a).eq("season", season).eq("teamId", id);
      if (e) firstError ??= e.message; else updated++;
    }));
  }
  if (!updated && firstError) throw new Error(`cbbTeamRatings update: ${firstError}`);
  return updated;
}
