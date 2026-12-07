import { CBB_MODEL_VERSION, CBB_PARAMS, CBB_SIM_PARAMS, CBB_LINE_PARAMS } from "./params";
import { fitCbbRatings, projectCbbGame, type CbbPrior, type CbbRatings } from "./ratings";
import { simulateCbbGame } from "./simulation";
import type { CbbBoxGame, CbbScheduleGame, CbbTeamInfo } from "./data";
import type { CbbOdds } from "./oddsApi";
import priors2027 from "./priors-2027.json";

// One day of college basketball: fit ratings on every game before the date,
// project and simulate each game on the slate, and return rows for
// cbbSimGames and cbbTeamRatings.

type PriorFile = { season: number; teams: Record<string, { o: number; d: number; t: number; w: number; games: number; name?: string | null }> };
const PRIOR_FILES: PriorFile[] = [priors2027 as PriorFile];

/** Preseason priors (last season's final ratings, carried forward). Built
 * offline from the full 2022-on chain; see scripts/cbb/README.md. */
export function cbbPriors(season: number): { priors: Map<number, CbbPrior>; lastSeasonGames: Map<number, number>; hasFile: boolean } {
  const file = PRIOR_FILES.find((f) => f.season === season);
  const priors = new Map<number, CbbPrior>();
  const lastSeasonGames = new Map<number, number>();
  if (file) {
    for (const [id, v] of Object.entries(file.teams)) {
      priors.set(Number(id), { o: v.o, d: v.d, t: v.t, w: v.w });
      lastSeasonGames.set(Number(id), v.games);
    }
  }
  return { priors, lastSeasonGames, hasFile: !!file };
}

function ncdf(x: number) {
  // Abramowitz-Stegun erf
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export type CbbTeamRow = {
  season: number;
  teamId: number;
  teamName: string;
  shortName: string;
  abbr: string;
  logo: string | null;
  adjO: number;
  adjD: number;
  adjEM: number;
  tempo: number;
  rank: number;
  offRank: number;
  defRank: number;
  games: number;
  wins: number;
  losses: number;
  asOf: string;
};

/** Ratings table for D1 teams (enough games, or established last season). */
export function cbbTeamTable(
  season: number,
  r: CbbRatings,
  games: CbbBoxGame[],
  info: Map<number, CbbTeamInfo>,
  lastSeasonGames: Map<number, number>,
  asOf: string
): CbbTeamRow[] {
  const wl = new Map<number, { w: number; l: number }>();
  for (const g of games) {
    if (g.date >= asOf) continue;
    const hw = g.hs > g.as;
    const h = wl.get(g.home) ?? { w: 0, l: 0 };
    const a = wl.get(g.away) ?? { w: 0, l: 0 };
    if (hw) { h.w++; a.l++; } else { a.w++; h.l++; }
    wl.set(g.home, h);
    wl.set(g.away, a);
  }
  const rows = [...r.teams]
    .filter(([t, v]) => (lastSeasonGames.get(t) ?? 0) >= CBB_PARAMS.MIN_GAMES_D1 || v.games >= 6)
    .filter(([t]) => info.has(t))
    .map(([t, v]) => {
      const i = info.get(t)!;
      const rec = wl.get(t) ?? { w: 0, l: 0 };
      return {
        season, teamId: t, teamName: i.name, shortName: i.short, abbr: i.abbr, logo: i.logo,
        adjO: r1(r.mu + v.o), adjD: r1(r.mu + v.d), adjEM: r1(v.o - v.d), tempo: r1(r.tau + v.t),
        rank: 0, offRank: 0, defRank: 0, games: v.games, wins: rec.w, losses: rec.l, asOf,
      };
    });
  const rankBy = (key: "adjEM" | "adjO" | "adjD", asc: boolean, field: "rank" | "offRank" | "defRank") =>
    [...rows].sort((a, b) => (asc ? a[key] - b[key] : b[key] - a[key])).forEach((row, i) => { row[field] = i + 1; });
  rankBy("adjEM", false, "rank");
  rankBy("adjO", false, "offRank");
  rankBy("adjD", true, "defRank");
  return rows.sort((a, b) => a.rank - b.rank);
}

export function runCbbDay(input: {
  season: number;
  date: string; // YYYY-MM-DD (Eastern)
  slate: CbbScheduleGame[];
  boxGames: CbbBoxGame[];
  schedule: CbbScheduleGame[];
  odds: Map<number, CbbOdds>;
  iterations?: number;
}) {
  const { priors, lastSeasonGames, hasFile } = cbbPriors(input.season);
  if (!hasFile) {
    // No prior file for this season yet: start everyone at average with a
    // light prior rather than the (much worse) non-D1 default.
    for (const g of input.schedule) for (const t of [g.home.id, g.away.id]) priors.set(t, { o: 0, d: 0, t: 0, w: 2 });
  }
  const ratings = fitCbbRatings(input.boxGames, input.date, priors);

  const info = new Map<number, CbbTeamInfo>();
  for (const g of input.schedule) { info.set(g.home.id, g.home); info.set(g.away.id, g.away); }
  const table = cbbTeamTable(input.season, ratings, input.boxGames, info, lastSeasonGames, input.date);
  const byTeam = new Map(table.map((t) => [t.teamId, t]));

  const established = (t: number) => (lastSeasonGames.get(t) ?? 0) >= CBB_PARAMS.MIN_GAMES_D1 || (ratings.teams.get(t)?.games ?? 0) >= 10;
  const gamesPlayed = (t: number) => ratings.teams.get(t)?.games ?? 0;

  const rows = input.slate.map((g) => {
    const proj = projectCbbGame(ratings, priors, g.home.id, g.away.id, g.neutral);
    const est = established(g.home.id) && established(g.away.id);
    const early = Math.min(gamesPlayed(g.home.id), gamesPlayed(g.away.id)) < CBB_SIM_PARAMS.EARLY_GAMES;
    const sim = simulateCbbGame(proj, { established: est, early, iterations: input.iterations ?? 10000, seed: g.gameId % 2147483647 });
    const mk = input.odds.get(g.gameId) ?? null;

    // Honest cover/over chances: the market is efficient, so shrink the
    // model's disagreement with the line hard (see CBB_LINE_PARAMS).
    const L = CBB_LINE_PARAMS;
    const homeCoverProb = mk?.spread != null ? ncdf((L.EDGE_WEIGHT * (sim.margin.mean + mk.spread)) / L.MARGIN_SD) : null;
    const overProb = mk?.total != null ? ncdf((L.EDGE_WEIGHT * (sim.total.mean - mk.total)) / L.TOTAL_SD) : null;

    const H = byTeam.get(g.home.id);
    const A = byTeam.get(g.away.id);
    const factors = buildFactors(g, H, A, proj.poss, early, est, sim.margin.mean, mk);
    const winnerHome = sim.homeWinProb >= 0.5;

    return {
      gameId: g.gameId,
      season: input.season,
      gameDate: g.dateEt,
      startTime: g.startUtc.toISO(),
      neutral: g.neutral,
      conferenceGame: g.conferenceGame,
      notes: g.notes,
      venue: g.venue,
      venueCity: g.venueCity,
      homeId: g.home.id, homeName: g.home.name, homeShort: g.home.short, homeAbbr: g.home.abbr, homeLogo: g.home.logo, homeApRank: g.homeRank,
      awayId: g.away.id, awayName: g.away.name, awayShort: g.away.short, awayAbbr: g.away.abbr, awayLogo: g.away.logo, awayApRank: g.awayRank,
      projHomeScore: r1(sim.avgHome),
      projAwayScore: r1(sim.avgAway),
      projSpread: r1(sim.margin.mean), // home margin
      projTotal: r1(sim.total.mean),
      possessions: r1(proj.poss),
      homeWinProb: r3(sim.homeWinProb),
      projectedWinner: winnerHome ? g.home.short : g.away.short,
      projectedWinnerProb: r3(winnerHome ? sim.homeWinProb : 1 - sim.homeWinProb),
      otProb: r3(sim.otProb),
      homeBy10Prob: r3(sim.homeBy10Prob),
      awayBy10Prob: r3(sim.awayBy10Prob),
      marginLow: sim.margin.p10, marginHigh: sim.margin.p90,
      totalLow: sim.total.p10, totalHigh: sim.total.p90,
      homeAdjO: H?.adjO ?? null, homeAdjD: H?.adjD ?? null, homeAdjEM: H?.adjEM ?? null, homeTempo: H?.tempo ?? null, homeModelRank: H?.rank ?? null,
      awayAdjO: A?.adjO ?? null, awayAdjD: A?.adjD ?? null, awayAdjEM: A?.adjEM ?? null, awayTempo: A?.tempo ?? null, awayModelRank: A?.rank ?? null,
      homeRecord: H ? `${H.wins}-${H.losses}` : null,
      awayRecord: A ? `${A.wins}-${A.losses}` : null,
      marketSpread: mk?.spread ?? null,
      marketTotal: mk?.total ?? null,
      homeMl: mk?.homeMl ?? null,
      awayMl: mk?.awayMl ?? null,
      marketHomeWinProb: mk?.marketHomeWinProb != null ? r3(mk.marketHomeWinProb) : null,
      homeCoverProb: homeCoverProb != null ? r3(homeCoverProb) : null,
      overProb: overProb != null ? r3(overProb) : null,
      factors,
      modelVersion: CBB_MODEL_VERSION,
    };
  });

  return { rows, table, ratings, hasPriorFile: hasFile };
}

function buildFactors(
  g: CbbScheduleGame,
  H: CbbTeamRow | undefined,
  A: CbbTeamRow | undefined,
  poss: number,
  early: boolean,
  established: boolean,
  margin: number,
  mk: CbbOdds | null
): string[] {
  const f: string[] = [];
  const unit = (row: CbbTeamRow | undefined, side: CbbTeamInfo) =>
    row ? `${side.short}: #${row.rank} overall (offense #${row.offRank}, defense #${row.defRank})` : `${side.short}: not rated as a D1 team`;
  f.push(unit(A, g.away));
  f.push(unit(H, g.home));
  if (H && A) {
    if (H.offRank <= 25 && A.defRank > 150) f.push(`${g.home.short}'s top-25 offense meets a bottom-half defense`);
    if (A.offRank <= 25 && H.defRank > 150) f.push(`${g.away.short}'s top-25 offense meets a bottom-half defense`);
  }
  if (poss >= 72) f.push(`Fast game: about ${Math.round(poss)} possessions each`);
  else if (poss <= 65) f.push(`Slow game: about ${Math.round(poss)} possessions each`);
  f.push(g.neutral ? "Neutral site: no home-court edge" : `${g.home.short} at home: worth about ${(CBB_PARAMS.HCA * poss / 100).toFixed(1)} points`);
  if (!established) f.push("One team isn't an established D1 program: wider range of outcomes");
  if (early) f.push("Early season: ratings still lean on last season's numbers");
  if (mk?.spread != null) {
    const modelLine = -margin;
    const diff = modelLine - mk.spread;
    if (Math.abs(diff) >= 4) f.push(`Model line ${fmtLine(g.home.short, modelLine)} vs market ${fmtLine(g.home.short, mk.spread)}`);
  }
  return f;
}

function fmtLine(home: string, line: number) {
  if (Math.abs(line) < 0.25) return "pick'em";
  return line < 0 ? `${home} -${Math.abs(r1(line))}` : `${home} +${r1(line)}`;
}

