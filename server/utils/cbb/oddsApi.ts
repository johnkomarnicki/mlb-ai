import { DateTime } from "luxon";
import { devigTwoWay, median } from "../nfl/market";
import type { CbbScheduleGame } from "./data";

// The Odds API for men's college basketball: one request (h2h, spreads,
// totals) covers the whole slate (~3 credits). Events are matched to ESPN
// games by tip time and team names, since the two sources spell schools
// differently ("UConn" / "Connecticut", "St." / "State", mascots...).

const URL_BASE = "https://api.the-odds-api.com/v4/sports/basketball_ncaab/odds";

type Outcome = { name: string; price: number; point?: number };
type Market = { key: string; outcomes: Outcome[] };
type Bookmaker = { key: string; title: string; markets: Market[] };
type OddsEvent = { id: string; commence_time: string; home_team: string; away_team: string; bookmakers: Bookmaker[] };

export type CbbOdds = {
  eventId: string;
  homeName: string;
  awayName: string;
  commenceTime: string;
  marketHomeWinProb: number | null; // median no-vig across books
  homeMl: number | null; // median price
  awayMl: number | null;
  spread: number | null; // home line, most common (-7.5 = home favored by 7.5)
  total: number | null; // most common total
  bookCount: number;
};

function modeLine(values: number[]): number | null {
  if (!values.length) return null;
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const med = median(values) ?? values[0]!;
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - med) - Math.abs(b[0] - med))[0]![0];
}

export async function fetchCbbOdds(key: string | null | undefined): Promise<CbbOdds[]> {
  if (!key) return [];
  const res = await fetch(`${URL_BASE}?apiKey=${key}&regions=us&markets=h2h,spreads,totals&oddsFormat=american&dateFormat=iso`);
  if (!res.ok) {
    console.error("Odds API (CBB) failed", res.status, await res.text());
    return [];
  }
  const events = (await res.json()) as OddsEvent[];
  return events.map((e) => {
    const fair: number[] = [], homeMl: number[] = [], awayMl: number[] = [], spreads: number[] = [], totals: number[] = [];
    for (const book of e.bookmakers) {
      const h2h = book.markets.find((m) => m.key === "h2h");
      const h = h2h?.outcomes.find((o) => o.name === e.home_team);
      const a = h2h?.outcomes.find((o) => o.name === e.away_team);
      if (h && a) {
        const p = devigTwoWay(h.price, a.price);
        if (p != null) fair.push(p);
        homeMl.push(h.price);
        awayMl.push(a.price);
      }
      const sp = book.markets.find((m) => m.key === "spreads")?.outcomes.find((o) => o.name === e.home_team);
      if (sp?.point != null) spreads.push(sp.point);
      const ov = book.markets.find((m) => m.key === "totals")?.outcomes.find((o) => o.name === "Over");
      if (ov?.point != null) totals.push(ov.point);
    }
    const med = (v: number[]) => { const m = median(v); return m == null ? null : Math.round(m); };
    return {
      eventId: e.id,
      homeName: e.home_team,
      awayName: e.away_team,
      commenceTime: e.commence_time,
      marketHomeWinProb: median(fair),
      homeMl: med(homeMl),
      awayMl: med(awayMl),
      spread: modeLine(spreads),
      total: modeLine(totals),
      bookCount: e.bookmakers.length,
    };
  });
}

// ---- name matching ----

const ALIASES: Record<string, string> = {
  uconn: "connecticut", "ole miss": "mississippi", umass: "massachusetts", unlv: "nevada las vegas",
  lsu: "louisiana state", smu: "southern methodist", tcu: "texas christian", ucf: "central florida",
  usc: "southern california", byu: "brigham young", vcu: "virginia commonwealth", utep: "texas el paso",
  utsa: "texas san antonio", uab: "alabama birmingham", fiu: "florida international", fau: "florida atlantic",
  pitt: "pittsburgh", "miami oh": "miami ohio", "miami fl": "miami", unc: "north carolina",
};

function tokens(name: string): Set<string> {
  let s = name.toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bst\.?(?=\s|$)/g, "state")
    .replace(/\bstate\b/g, "state")
    .replace(/[().'’,-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const [k, v] of Object.entries(ALIASES)) if (s === k || s.startsWith(`${k} `)) s = s.replace(k, v);
  return new Set(s.split(" ").filter(Boolean));
}

export function teamNameSimilarity(a: string, b: string): number {
  const A = tokens(a), B = tokens(b);
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / Math.max(1, Math.min(A.size, B.size));
}

/** Match each ESPN game to an odds event (same tip within 3 hours, best name fit). */
export function matchCbbOdds(games: CbbScheduleGame[], odds: CbbOdds[]): Map<number, CbbOdds> {
  const out = new Map<number, CbbOdds>();
  const used = new Set<string>();
  const scored: { gameId: number; ev: CbbOdds; score: number; flipped: boolean }[] = [];
  for (const g of games) {
    for (const ev of odds) {
      const dt = Math.abs(DateTime.fromISO(ev.commenceTime).toMillis() - g.startUtc.toMillis());
      if (dt > 3 * 3600_000) continue;
      const straight = Math.min(teamNameSimilarity(g.home.name, ev.homeName), teamNameSimilarity(g.away.name, ev.awayName));
      const flipped = Math.min(teamNameSimilarity(g.home.name, ev.awayName), teamNameSimilarity(g.away.name, ev.homeName));
      const score = Math.max(straight, flipped);
      if (score >= 0.6) scored.push({ gameId: g.gameId, ev, score, flipped: flipped > straight });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  for (const s of scored) {
    if (out.has(s.gameId) || used.has(s.ev.eventId)) continue;
    used.add(s.ev.eventId);
    // Neutral-site games can list the teams the other way round; flip the prices.
    out.set(s.gameId, s.flipped
      ? { ...s.ev, homeName: s.ev.awayName, awayName: s.ev.homeName, homeMl: s.ev.awayMl, awayMl: s.ev.homeMl,
          marketHomeWinProb: s.ev.marketHomeWinProb == null ? null : 1 - s.ev.marketHomeWinProb,
          spread: s.ev.spread == null ? null : -s.ev.spread }
      : s.ev);
  }
  return out;
}
