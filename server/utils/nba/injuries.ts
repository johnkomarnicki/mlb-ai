import { normalizeName } from "../nfl/data";

// ESPN's public NBA injury report. Players listed Out or Doubtful are left
// out of tonight's projected rotation (their minutes go to teammates);
// Questionable / Day-To-Day players stay in and are flagged.
// If the request fails the model runs with everyone available.

const URL = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries";

export type NbaInjury = { athleteId: number | null; name: string; key: string; status: string; out: boolean; detail: string | null };

export async function fetchNbaInjuries(): Promise<{ ok: boolean; list: NbaInjury[] }> {
  try {
    const res = await fetch(URL, { headers: { accept: "application/json" } });
    if (!res.ok) return { ok: false, list: [] };
    const data = (await res.json()) as any;
    const list: NbaInjury[] = [];
    for (const team of data?.injuries ?? []) {
      for (const inj of team?.injuries ?? []) {
        const name: string = inj?.athlete?.displayName ?? "";
        if (!name) continue;
        const href: string = inj?.athlete?.links?.[0]?.href ?? "";
        const idMatch = /\/id\/(\d+)/.exec(href);
        const status: string = inj?.status ?? inj?.type?.description ?? "";
        const s = status.toLowerCase();
        list.push({
          athleteId: idMatch ? Number(idMatch[1]) : null,
          name,
          key: normalizeName(name),
          status,
          out: s.includes("out") || s.includes("doubtful") || s.includes("suspend"),
          detail: inj?.shortComment ?? inj?.details?.type ?? null,
        });
      }
    }
    return { ok: true, list };
  } catch {
    return { ok: false, list: [] };
  }
}
