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
  consensusSpread: number | null; // + = home favored (nflverse convention)
  consensusTotal: number | null;
  bookCount: number;
};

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
    const spreads: number[] = [];
    const totals: number[] = [];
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
      if (homeSpread?.point != null) spreads.push(-homeSpread.point);
      const total = book.markets.find((m) => m.key === "totals");
      const over = total?.outcomes.find((o) => o.name === "Over");
      if (over?.point != null) totals.push(over.point);
    }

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
      consensusSpread: median(spreads),
      consensusTotal: median(totals),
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
