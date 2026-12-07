import { DateTime } from "luxon";
import { devigTwoWay, median } from "../nfl/market";
import { normalizeName } from "../nfl/data";
import type { NbaScheduleGame } from "./data";
import type { NbaStat } from "./params";

// The Odds API for the NBA. Game lines: one request for the slate (~3 credits).
// Player props: one request per game for points/rebounds/assists
// (3 credits per game), only for the games being predicted.

const BASE = "https://api.the-odds-api.com/v4/sports/basketball_nba";

type Outcome = { name: string; description?: string; price: number; point?: number };
type Market = { key: string; outcomes: Outcome[] };
type Bookmaker = { key: string; title: string; markets: Market[] };
type OddsEvent = { id: string; commence_time: string; home_team: string; away_team: string; bookmakers: Bookmaker[] };

export type NbaGameOdds = {
  eventId: string;
  homeName: string;
  awayName: string;
  commenceTime: string;
  marketHomeWinProb: number | null;
  homeMl: number | null;
  awayMl: number | null;
  spread: number | null; // home line
  total: number | null;
};

function modeLine(values: number[]): number | null {
  if (!values.length) return null;
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const med = median(values) ?? values[0]!;
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - med) - Math.abs(b[0] - med))[0]![0];
}

export async function fetchNbaGameOdds(key: string | null | undefined): Promise<NbaGameOdds[]> {
  if (!key) return [];
  const res = await fetch(`${BASE}/odds?apiKey=${key}&regions=us&markets=h2h,spreads,totals&oddsFormat=american&dateFormat=iso`);
  if (!res.ok) { console.error("Odds API (NBA games) failed", res.status, await res.text()); return []; }
  const events = (await res.json()) as OddsEvent[];
  return events.map((e) => {
    const fair: number[] = [], hm: number[] = [], am: number[] = [], sp: number[] = [], tot: number[] = [];
    for (const b of e.bookmakers) {
      const h2h = b.markets.find((m) => m.key === "h2h");
      const h = h2h?.outcomes.find((o) => o.name === e.home_team), a = h2h?.outcomes.find((o) => o.name === e.away_team);
      if (h && a) { const p = devigTwoWay(h.price, a.price); if (p != null) fair.push(p); hm.push(h.price); am.push(a.price); }
      const s = b.markets.find((m) => m.key === "spreads")?.outcomes.find((o) => o.name === e.home_team);
      if (s?.point != null) sp.push(s.point);
      const o = b.markets.find((m) => m.key === "totals")?.outcomes.find((x) => x.name === "Over");
      if (o?.point != null) tot.push(o.point);
    }
    const med = (v: number[]) => { const m = median(v); return m == null ? null : Math.round(m); };
    return { eventId: e.id, homeName: e.home_team, awayName: e.away_team, commenceTime: e.commence_time,
      marketHomeWinProb: median(fair), homeMl: med(hm), awayMl: med(am), spread: modeLine(sp), total: modeLine(tot) };
  });
}

/** Match ESPN games to odds events: NBA team names are identical in both
 * sources apart from the Clippers ("LA" vs "Los Angeles"). */
export function matchNbaOdds(games: NbaScheduleGame[], odds: NbaGameOdds[]): Map<number, NbaGameOdds> {
  const norm = (s: string) => s.toLowerCase().replace(/^la /, "los angeles ").replace(/[^a-z ]/g, "").trim();
  const out = new Map<number, NbaGameOdds>();
  for (const g of games) {
    const ev = odds.find((o) =>
      norm(o.homeName) === norm(g.home.name) && norm(o.awayName) === norm(g.away.name) &&
      Math.abs(DateTime.fromISO(o.commenceTime).toMillis() - g.startUtc.toMillis()) < 12 * 3600_000);
    if (ev) out.set(g.gameId, ev);
  }
  return out;
}

export type NbaPropLine = {
  playerKey: string; // normalizeName
  playerName: string;
  stat: NbaStat;
  line: number; // consensus (most common) line
  overPrice: number | null; // best price at that line
  overBook: string | null;
  underPrice: number | null;
  underBook: string | null;
  fairOverProb: number | null; // median no-vig across books at the line
  bookCount: number;
};

const MARKETS: Record<string, NbaStat> = { player_points: "points", player_rebounds: "rebounds", player_assists: "assists" };

export async function fetchNbaProps(key: string | null | undefined, eventIds: string[]): Promise<Map<string, NbaPropLine[]>> {
  const out = new Map<string, NbaPropLine[]>();
  if (!key) return out;
  for (const id of eventIds) {
    const res = await fetch(`${BASE}/events/${id}/odds?apiKey=${key}&regions=us&markets=${Object.keys(MARKETS).join(",")}&oddsFormat=american`);
    if (!res.ok) { console.error("Odds API (NBA props) failed", id, res.status); continue; }
    const e = (await res.json()) as OddsEvent;
    type Quote = { point: number; over?: number; under?: number; book: string };
    const quotes = new Map<string, { name: string; stat: NbaStat; q: Quote[] }>();
    for (const b of e.bookmakers ?? []) {
      for (const m of b.markets) {
        const stat = MARKETS[m.key];
        if (!stat) continue;
        const perPlayer = new Map<string, Quote>();
        for (const o of m.outcomes) {
          if (o.point == null || !o.description) continue;
          const k = `${normalizeName(o.description)}|${o.point}`;
          const q = perPlayer.get(k) ?? { point: o.point, book: b.title };
          if (o.name === "Over") q.over = o.price; else if (o.name === "Under") q.under = o.price;
          perPlayer.set(k, q);
          const pk = `${normalizeName(o.description)}|${stat}`;
          if (!quotes.has(pk)) quotes.set(pk, { name: o.description, stat, q: [] });
        }
        for (const [k, q] of perPlayer) quotes.get(`${k.split("|")[0]}|${stat}`)!.q.push(q);
      }
    }
    const lines: NbaPropLine[] = [];
    for (const [pk, { name, stat, q }] of quotes) {
      const line = modeLine(q.map((x) => x.point));
      if (line == null) continue;
      const at = q.filter((x) => x.point === line);
      const bestOver = at.filter((x) => x.over != null).sort((a, b) => b.over! - a.over!)[0];
      const bestUnder = at.filter((x) => x.under != null).sort((a, b) => b.under! - a.under!)[0];
      const fair = at.map((x) => (x.over != null && x.under != null ? devigTwoWay(x.over, x.under) : null)).filter((x): x is number => x != null);
      lines.push({ playerKey: pk.split("|")[0]!, playerName: name, stat, line,
        overPrice: bestOver?.over ?? null, overBook: bestOver?.book ?? null,
        underPrice: bestUnder?.under ?? null, underBook: bestUnder?.book ?? null,
        fairOverProb: median(fair), bookCount: at.length });
    }
    out.set(id, lines);
  }
  return out;
}
