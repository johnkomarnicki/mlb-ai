// Client-side display helpers for the NFL pages (auto-imported by Nuxt).

const ESPN_SLUG: Record<string, string> = { LA: "lar", WAS: "wsh" };

export function nflLogo(team: string | null | undefined): string {
  if (!team) return "";
  return `https://a.espncdn.com/i/teamlogos/nfl/500/${ESPN_SLUG[team] ?? team.toLowerCase()}.png`;
}

export function fmtOdds(odds: number | null | undefined): string {
  if (odds == null) return "—";
  return odds > 0 ? `+${odds}` : `${odds}`;
}

export function fmtPct(p: number | null | undefined, digits = 0): string {
  if (p == null) return "—";
  return `${(p * 100).toFixed(digits)}%`;
}

export function fmtSigned(v: number | null | undefined, digits = 1, suffix = ""): string {
  if (v == null) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(digits)}${suffix}`;
}

export function gradeColor(grade: number | null | undefined): "success" | "primary" | "warning" | "neutral" {
  if (grade == null) return "neutral";
  if (grade >= 7.5) return "success";
  if (grade >= 5) return "primary";
  if (grade >= 3) return "warning";
  return "neutral";
}

// nflverse kickoff times are US Eastern; work out EDT vs EST for the date.
function easternOffset(gameday: string): string {
  const [y, m, d] = gameday.split("-").map(Number) as [number, number, number];
  const nthSunday = (month: number, n: number) => {
    const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + 7 * (n - 1);
  };
  const afterStart = m > 3 || (m === 3 && d >= nthSunday(3, 2));
  const beforeEnd = m < 11 || (m === 11 && d < nthSunday(11, 1));
  return afterStart && beforeEnd ? "-04:00" : "-05:00";
}

export function kickoffLabel(gameday: string, gametime: string | null): string {
  const d = new Date(`${gameday}T${gametime ?? "13:00"}:00${easternOffset(gameday)}`);
  return d.toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
}

export function nflWeekLabel(week: number): string {
  return ({ 19: "Wild Card", 20: "Divisional", 21: "Conference", 22: "Super Bowl" } as Record<number, string>)[week] ?? `Week ${week}`;
}

/** Best values: top-end scorers at reasonable prices where the model is at
 * least level with the market. Mirrors TD_VALUE_RULES in server/utils/nfl/model.ts,
 * applied here too so it works on weeks run before the rule changed. */
export const TD_VALUE = { minOdds: -200, maxOdds: 250, minProb: 0.35, minEdge: 0 };

export function isTdValue(r: { anytimeProb: number; marketOdds: number | null; edge: number | null }) {
  return (
    r.marketOdds != null &&
    r.marketOdds >= TD_VALUE.minOdds &&
    r.marketOdds <= TD_VALUE.maxOdds &&
    r.anytimeProb >= TD_VALUE.minProb &&
    r.edge != null &&
    r.edge >= TD_VALUE.minEdge
  );
}

/** Graded-value props, best expected value first. */
export function tdBestValues<T extends { anytimeProb: number; marketOdds: number | null; edge: number | null; ev: number | null }>(rows: T[], n = 6): T[] {
  return rows.filter(isTdValue).sort((a, b) => (b.ev ?? 0) - (a.ev ?? 0)).slice(0, n);
}
