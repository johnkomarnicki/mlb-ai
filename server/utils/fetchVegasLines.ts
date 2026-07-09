// Fetches h2h (moneyline) odds for today's MLB slate from The Odds API in a
// single request (one call covers every game, unlike per-game endpoints) and
// matches each event back to a todaysGames row by team names + closest
// commence_time (handles doubleheaders, where the same two teams share a date).
//
// v1 scope: only the moneyline market, needed for Monte Carlo market blending.
// overUnder/runLine columns exist on vegasLines for future use but are left
// null here — pulling totals/spreads too would double/triple the API quota
// cost per the existing n8n odds-node notes in docs/mlb-model-upgrade.md.

type OddsApiOutcome = { name: string; price: number };
type OddsApiEvent = {
  home_team: string;
  away_team: string;
  commence_time: string;
  bookmakers: {
    markets: { key: string; outcomes: OddsApiOutcome[] }[];
  }[];
};

export type VegasLine = {
  gameId: number;
  homeMoneyline: number | null;
  awayMoneyline: number | null;
};

export async function fetchVegasLines(
  games: { gameId: number; homeTeamName: string | null; awayTeamName: string | null; gameTime: string | null }[]
): Promise<VegasLine[]> {
  const apiKey = useRuntimeConfig().oddsApiKey || process.env.ODDS_API_KEY;
  if (!apiKey) {
    console.error("Missing ODDS_API_KEY");
    return [];
  }

  let events: OddsApiEvent[];
  try {
    events = await $fetch(
      "https://api.the-odds-api.com/v4/sports/baseball_mlb/odds",
      {
        query: {
          apiKey,
          regions: "us",
          markets: "h2h",
          oddsFormat: "american",
          dateFormat: "iso",
        },
      }
    );
  } catch (err) {
    console.error("Failed to fetch odds from The Odds API", err);
    return [];
  }

  // Doubleheaders put two todaysGames rows on the same date with the same
  // two team names, so a name-only match can't tell them apart. Claim events
  // in gameTime order so the earlier game takes the closest event first,
  // leaving a later game with only one (already-claimed) candidate unmatched
  // rather than silently duplicating the earlier game's odds onto it.
  const usedEvents = new Set<OddsApiEvent>();
  const linesByGameId = new Map<number, VegasLine>();

  const byGameTime = [...games].sort((a, b) => {
    const at = a.gameTime ? new Date(a.gameTime).getTime() : 0;
    const bt = b.gameTime ? new Date(b.gameTime).getTime() : 0;
    return at - bt;
  });

  for (const game of byGameTime) {
    const candidates = events.filter(
      (e) =>
        e.home_team === game.homeTeamName &&
        e.away_team === game.awayTeamName &&
        !usedEvents.has(e)
    );
    if (!candidates.length) continue;

    const gameTimeMs = game.gameTime ? new Date(game.gameTime).getTime() : null;
    const match =
      candidates.length === 1 || gameTimeMs == null
        ? candidates[0]!
        : candidates.reduce((closest, e) =>
            Math.abs(new Date(e.commence_time).getTime() - gameTimeMs) <
            Math.abs(new Date(closest.commence_time).getTime() - gameTimeMs)
              ? e
              : closest
          );
    usedEvents.add(match);

    // v1: use the first bookmaker reporting an h2h market. Not consensus/
    // sharp-book-weighted — good enough for a de-vig baseline, revisit if
    // line shopping across books proves worthwhile.
    const h2h = match.bookmakers
      .flatMap((b) => b.markets)
      .find((m) => m.key === "h2h");
    if (!h2h) continue;

    const homeOutcome = h2h.outcomes.find((o) => o.name === game.homeTeamName);
    const awayOutcome = h2h.outcomes.find((o) => o.name === game.awayTeamName);

    linesByGameId.set(game.gameId, {
      gameId: game.gameId,
      homeMoneyline: homeOutcome?.price ?? null,
      awayMoneyline: awayOutcome?.price ?? null,
    });
  }

  return games
    .map((game) => linesByGameId.get(game.gameId) ?? null)
    .filter((line): line is VegasLine => line !== null);
}
