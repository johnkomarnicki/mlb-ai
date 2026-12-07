import { TEAM_BY_NAME } from "./teams";
import { devigTwoWay, median, devigOneSided } from "./market";
import { normalizeName } from "./data";

// The Odds API client for NFL. One request pulls h2h/spreads/totals for the
// whole slate; anytime-TD props need one request per event (1 credit per
// event per market per region), so ~16 credits per weekly run.

const BASE = "https://api.the-odds-api.com/v4/sports/americanfootball_nfl";

type Outcome = { name: string; description?: string; price: number; point?: number };
type Market = { key: string; outcomes: Outcome[] };
type Bookmaker = { key: string; title: string; markets: Market[] };
type OddsEvent = {
  id: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: Bookmaker[];
};

export type NflGameOdds = {
  eventId: string;
  homeTeam: string; // nflverse abbreviation
  awayTeam: string;
  commenceTime: string;
  consensusHomeProb: number | null; // median no-vig across books
  bestHomeMl: number | null;
  bestHomeBook: string | null;
  bestAwayMl: number | null;
  bestAwayBook: string | null;
  consensusSpread: number | null; // + = home favored (nflverse convention); the most common line
  consensusTotal: number | null; // the most common total
  // Best price at the consensus line, per side
  bestHomeSpreadOdds: number | null;
  bestHomeSpreadBook: string | null;
  bestAwaySpreadOdds: number | null;
  bestAwaySpreadBook: string | null;
  bestOverOdds: number | null;
  bestOverBook: string | null;
  bestUnderOdds: number | null;
  bestUnderBook: string | null;
  bookCount: number;
};

/** Most common value (ties → the one closest to the median). */
function modeLine(values: number[]): number | null {
  if (!values.length) return null;
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const med = median(values) ?? values[0]!;
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - med) - Math.abs(b[0] - med))[0]![0];
}

type Priced = { point: number; price: number; book: string };
function bestAt(prices: Priced[], point: number | null): Priced | null {
  if (point == null) return null;
  const at = prices.filter((p) => Math.abs(p.point - point) < 1e-6);
  return at.length ? at.reduce((a, b) => (b.price > a.price ? b : a)) : null;
}

export type NflTdOdds = {
  eventId: string;
  playerKey: string; // normalizeName(player)
  playerName: string;
  bestPrice: number;
  bestBook: string;
  consensusFairProb: number | null;
  bookCount: number;
};

export async function fetchNflGameOdds(key: string | null | undefined): Promise<NflGameOdds[]> {
  if (!key) return [];
  const url = `${BASE}/odds?apiKey=${key}&regions=us&markets=h2h,spreads,totals&oddsFormat=american&dateFormat=iso`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error("Odds API (NFL games) failed", res.status, await res.text());
    return [];
  }
  const events = (await res.json()) as OddsEvent[];
  return events.map((e) => {
    const homeTeam = TEAM_BY_NAME[e.home_team] ?? e.home_team;
    const awayTeam = TEAM_BY_NAME[e.away_team] ?? e.away_team;
    const fair: number[] = [];
    const homeSpreads: Priced[] = []; // point in nflverse convention (+ = home favored)
    const awaySpreads: Priced[] = [];
    const overs: Priced[] = [];
    const unders: Priced[] = [];
    let bestHome: { price: number; book: string } | null = null;
    let bestAway: { price: number; book: string } | null = null;

    for (const book of e.bookmakers) {
      const h2h = book.markets.find((m) => m.key === "h2h");
      if (h2h) {
        const home = h2h.outcomes.find((o) => o.name === e.home_team);
        const away = h2h.outcomes.find((o) => o.name === e.away_team);
        if (home && away) {
          const p = devigTwoWay(home.price, away.price);
          if (p != null) fair.push(p);
          if (!bestHome || home.price > bestHome.price) bestHome = { price: home.price, book: book.title };
          if (!bestAway || away.price > bestAway.price) bestAway = { price: away.price, book: book.title };
        }
      }
      const spread = book.markets.find((m) => m.key === "spreads");
      const homeSpread = spread?.outcomes.find((o) => o.name === e.home_team);
      const awaySpread = spread?.outcomes.find((o) => o.name === e.away_team);
      if (homeSpread?.point != null && awaySpread?.point != null) {
        // The Odds API gives each side's own handicap (home -3.5 / away +3.5);
        // store both under the nflverse home-favored line (+3.5).
        homeSpreads.push({ point: -homeSpread.point, price: homeSpread.price, book: book.title });
        awaySpreads.push({ point: awaySpread.point, price: awaySpread.price, book: book.title });
      }
      const total = book.markets.find((m) => m.key === "totals");
      const over = total?.outcomes.find((o) => o.name === "Over");
      const under = total?.outcomes.find((o) => o.name === "Under");
      if (over?.point != null && under?.point != null) {
        overs.push({ point: over.point, price: over.price, book: book.title });
        unders.push({ point: under.point, price: under.price, book: book.title });
      }
    }

    const consensusSpread = modeLine(homeSpreads.map((s) => s.point));
    const consensusTotal = modeLine(overs.map((s) => s.point));
    const bestHomeSpread = bestAt(homeSpreads, consensusSpread);
    const bestAwaySpread = bestAt(awaySpreads, consensusSpread);
    const bestOver = bestAt(overs, consensusTotal);
    const bestUnder = bestAt(unders, consensusTotal);

    return {
      eventId: e.id,
      homeTeam,
      awayTeam,
      commenceTime: e.commence_time,
      consensusHomeProb: median(fair),
      bestHomeMl: bestHome?.price ?? null,
      bestHomeBook: bestHome?.book ?? null,
      bestAwayMl: bestAway?.price ?? null,
      bestAwayBook: bestAway?.book ?? null,
      consensusSpread,
      consensusTotal,
      bestHomeSpreadOdds: bestHomeSpread?.price ?? null,
      bestHomeSpreadBook: bestHomeSpread?.book ?? null,
      bestAwaySpreadOdds: bestAwaySpread?.price ?? null,
      bestAwaySpreadBook: bestAwaySpread?.book ?? null,
      bestOverOdds: bestOver?.price ?? null,
      bestOverBook: bestOver?.book ?? null,
      bestUnderOdds: bestUnder?.price ?? null,
      bestUnderBook: bestUnder?.book ?? null,
      bookCount: fair.length,
    };
  });
}

export async function fetchNflTdOdds(key: string | null | undefined, eventIds: string[]): Promise<NflTdOdds[]> {
  if (!key) return [];
  const out: NflTdOdds[] = [];

  await Promise.all(
    eventIds.map(async (eventId) => {
      const url = `${BASE}/events/${eventId}/odds?apiKey=${key}&regions=us&markets=player_anytime_td&oddsFormat=american`;
      const res = await fetch(url);
      if (!res.ok) {
        console.error("Odds API (anytime TD) failed", eventId, res.status);
        return;
      }
      const event = (await res.json()) as OddsEvent;
      const byPlayer = new Map<string, { name: string; prices: { price: number; book: string; fair: number | null }[] }>();

      for (const book of event.bookmakers ?? []) {
        const market = book.markets.find((m) => m.key === "player_anytime_td");
        if (!market) continue;
        // Outcomes are { name: "Yes"|"No", description: player } on most books.
        const yesByPlayer = new Map<string, Outcome>();
        const noByPlayer = new Map<string, Outcome>();
        for (const o of market.outcomes) {
          const player = o.description ?? o.name;
          if (o.name === "No") noByPlayer.set(player, o);
          else yesByPlayer.set(player, o);
        }
        for (const [player, yes] of yesByPlayer) {
          const no = noByPlayer.get(player);
          const fair = no ? devigTwoWay(yes.price, no.price) : devigOneSided(yes.price);
          const keyName = normalizeName(player);
          const entry = byPlayer.get(keyName) ?? { name: player, prices: [] };
          entry.prices.push({ price: yes.price, book: book.title, fair });
          byPlayer.set(keyName, entry);
        }
      }

      for (const [playerKey, entry] of byPlayer) {
        const best = entry.prices.reduce((a, b) => (b.price > a.price ? b : a));
        out.push({
          eventId,
          playerKey,
          playerName: entry.name,
          bestPrice: best.price,
          bestBook: best.book,
          consensusFairProb: median(entry.prices.map((p) => p.fair).filter((f): f is number => f != null)),
          bookCount: entry.prices.length,
        });
      }
    })
  );

  return out;
}
