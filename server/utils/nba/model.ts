import { expectedValue } from "../nfl/market";
import { normalizeName } from "../nfl/data";
import { NBA_MODEL_VERSION, NBA_LINE_PARAMS, NBA_PROP_VALUE_RULES, NBA_STATS, NBA_TEAM_PARAMS } from "./params";
import { daysSinceLast, fitNbaRatings, lineupHistory, projectNbaGame, restDays, type NbaPlayerPrior, type NbaTeamPrior, type NbaTeamRatings } from "./team";
import { medianOf, playerStates, probOver, projectTeamPlayers, teamContexts, type NbaPlayerState } from "./players";
import { simulateNbaGame } from "./simulation";
import type { NbaPlayerGame, NbaScheduleGame, NbaTeamGame, NbaTeamInfo } from "./data";
import type { NbaGameOdds, NbaPropLine } from "./oddsApi";
import type { NbaInjury } from "./injuries";
import teamPriors2027 from "./team-priors-2027.json";
import playerPriors2027 from "./player-priors-2027.json";

const TEAM_PRIOR_FILES = [teamPriors2027 as { season: number; teams: Record<string, NbaTeamPrior> }];
const PLAYER_PRIOR_FILES = [playerPriors2027 as { season: number; players: Record<string, NbaPlayerPrior> }];

export function nbaPriors(season: number) {
  const tf = TEAM_PRIOR_FILES.find((f) => f.season === season);
  const pf = PLAYER_PRIOR_FILES.find((f) => f.season === season);
  const team = new Map<number, NbaTeamPrior>(Object.entries(tf?.teams ?? {}).map(([k, v]) => [Number(k), { o: v.o, d: v.d, t: v.t }]));
  const player = new Map<number, NbaPlayerPrior>(Object.entries(pf?.players ?? {}).map(([k, v]) => [Number(k), v]));
  return { team, player, hasFiles: !!tf && !!pf };
}

function ncdf(x: number) {
  const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}
const r1 = (v: number) => Math.round(v * 10) / 10;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

export type NbaTeamRow = {
  season: number; teamId: number; teamName: string; shortName: string; abbr: string; logo: string | null;
  offRating: number; defRating: number; netRating: number; pace: number; rank: number; offRank: number; defRank: number;
  games: number; wins: number; losses: number; asOf: string;
};

function teamTable(season: number, r: NbaTeamRatings, games: NbaTeamGame[], info: Map<number, NbaTeamInfo>, asOf: string): NbaTeamRow[] {
  const wl = new Map<number, { w: number; l: number }>();
  for (const g of games) {
    if (g.date >= asOf) continue;
    const h = wl.get(g.home) ?? { w: 0, l: 0 }, a = wl.get(g.away) ?? { w: 0, l: 0 };
    if (g.hs > g.as) { h.w++; a.l++; } else { a.w++; h.l++; }
    wl.set(g.home, h); wl.set(g.away, a);
  }
  const rows: NbaTeamRow[] = [...r.teams].filter(([t]) => info.has(t)).map(([t, v]) => {
    const i = info.get(t)!, rec = wl.get(t) ?? { w: 0, l: 0 };
    return { season, teamId: t, teamName: i.name, shortName: i.short, abbr: i.abbr, logo: i.logo,
      offRating: r1(r.mu + v.o), defRating: r1(r.mu + v.d), netRating: r1(v.o - v.d), pace: r1(r.tau + v.t),
      rank: 0, offRank: 0, defRank: 0, games: v.games, wins: rec.w, losses: rec.l, asOf };
  });
  const rank = (k: "netRating" | "offRating" | "defRating", asc: boolean, f: "rank" | "offRank" | "defRank") =>
    [...rows].sort((a, b) => (asc ? a[k] - b[k] : b[k] - a[k])).forEach((row, i) => { row[f] = i + 1; });
  rank("netRating", false, "rank"); rank("offRating", false, "offRank"); rank("defRating", true, "defRank");
  return rows.sort((a, b) => a.rank - b.rank);
}

export function runNbaDay(input: {
  season: number;
  date: string;
  slate: NbaScheduleGame[];
  schedule: NbaScheduleGame[];
  teamGames: NbaTeamGame[];
  playerGames: NbaPlayerGame[];
  gameOdds: Map<number, NbaGameOdds>;
  props: Map<number, NbaPropLine[]>; // by ESPN gameId
  injuries: NbaInjury[];
  iterations?: number;
}) {
  const { season, date } = input;
  const priors = nbaPriors(season);
  const rest = restDays(input.teamGames);
  const { lu, avg, tracker } = lineupHistory(input.teamGames, input.playerGames, priors.player, date);
  const ratings = fitNbaRatings(input.teamGames, date, priors.team, rest, lu);
  const valid = new Set(input.teamGames.map((g) => g.gameId));
  const states = playerStates(input.playerGames, valid, priors.player, date);
  const contexts = teamContexts(input.teamGames, date);

  const info = new Map<number, NbaTeamInfo>();
  for (const g of input.schedule) { info.set(g.home.id, g.home); info.set(g.away.id, g.away); }
  const table = teamTable(season, ratings, input.teamGames, info, date);
  const byTeam = new Map(table.map((t) => [t.teamId, t]));

  // Rotation: everyone who appeared in one of the team's last 5 games and is
  // still on the team. Regulars (60%+ of those games) count fully; fringe
  // players count by how often they got in. Out/Doubtful players are removed.
  // (Backtested against knowing who actually played: 4.87 vs 4.81 points MAE.)
  const injuryById = new Map(input.injuries.filter((i) => i.athleteId != null).map((i) => [i.athleteId!, i]));
  const injuryByName = new Map(input.injuries.map((i) => [i.key, i]));
  const injuryOf = (s: NbaPlayerState) => injuryById.get(s.athleteId) ?? injuryByName.get(normalizeName(s.name)) ?? null;
  const appearances = new Map<number, Set<number>>(); // gameId -> athletes
  for (const p of input.playerGames) {
    if (p.date >= date || !valid.has(p.gameId)) continue;
    const s = appearances.get(p.gameId) ?? new Set<number>();
    s.add(p.athleteId);
    appearances.set(p.gameId, s);
  }
  const rotation = (team: number) => {
    const recent = input.teamGames.filter((g) => g.date < date && (g.home === team || g.away === team)).slice(-5).map((g) => g.gameId);
    const counts = new Map<number, number>();
    for (const gid of recent) for (const a of appearances.get(gid) ?? []) counts.set(a, (counts.get(a) ?? 0) + 1);
    const n = Math.max(1, recent.length);
    const all = [...counts.keys()].map((id) => states.get(id)).filter((s): s is NbaPlayerState => !!s && s.teamId === team);
    const available = all.filter((s) => !injuryOf(s)?.out);
    const weights = available.map((s) => { const r = (counts.get(s.athleteId) ?? 0) / n; return r >= 0.6 ? 1 : r; });
    return { available, weights, out: all.filter((s) => injuryOf(s)?.out) };
  };

  const gameRows: any[] = [];
  const propRows: any[] = [];
  for (const g of input.slate) {
    const restH = daysSinceLast(input.teamGames, g.home.id, date);
    const restA = daysSinceLast(input.teamGames, g.away.id, date);
    const rotH = rotation(g.home.id), rotA = rotation(g.away.id);
    const luOf = (team: number, rot: { available: NbaPlayerState[]; weights: number[] }) =>
      avg.has(team) && rot.available.length ? tracker.value(rot.available.map((s) => s.athleteId), rot.weights) - avg.get(team)! : 0;
    const luH = luOf(g.home.id, rotH);
    const luA = luOf(g.away.id, rotA);
    const proj = projectNbaGame(ratings, g.home.id, g.away.id, g.neutral, restH, restA, luH, luA);
    const sim = simulateNbaGame(proj, { iterations: input.iterations ?? 10000, seed: g.gameId % 2147483647 });
    const mk = input.gameOdds.get(g.gameId) ?? null;
    const Lp = NBA_LINE_PARAMS;
    const homeCoverProb = mk?.spread != null ? ncdf((Lp.EDGE_WEIGHT * (sim.margin.mean + mk.spread)) / Lp.MARGIN_SD) : null;
    const overProb = mk?.total != null ? ncdf((Lp.EDGE_WEIGHT * (sim.total.mean - mk.total)) / Lp.TOTAL_SD) : null;
    const H = byTeam.get(g.home.id), A = byTeam.get(g.away.id);
    const homeWins = sim.homeWinProb >= 0.5;

    const factors: string[] = [];
    if (H) factors.push(`${g.home.short}: #${H.rank} net rating (offense #${H.offRank}, defense #${H.defRank})`);
    if (A) factors.push(`${g.away.short}: #${A.rank} net rating (offense #${A.offRank}, defense #${A.defRank})`);
    if (restH <= 1) factors.push(`${g.home.short} on the second night of a back-to-back`);
    if (restA <= 1) factors.push(`${g.away.short} on the second night of a back-to-back`);
    for (const [team, rot] of [[g.home, rotH], [g.away, rotA]] as const) {
      const notable = rot.out.filter((s) => s.expMinRaw >= 20).map((s) => s.name);
      if (notable.length) factors.push(`${team.short} without ${notable.join(", ")}`);
    }
    const luNet = (NBA_TEAM_PARAMS.LINEUP_K * (luH - luA) * proj.poss) / 100;
    if (Math.abs(luNet) >= 1.5) factors.push(`Tonight's lineups shift the margin ${luNet > 0 ? "toward" : "away from"} ${g.home.short} by ${Math.abs(luNet).toFixed(1)} pts`);
    if (proj.poss >= 102) factors.push(`Fast pace: about ${Math.round(proj.poss)} possessions`);
    else if (proj.poss <= 97) factors.push(`Slow pace: about ${Math.round(proj.poss)} possessions`);

    gameRows.push({
      gameId: g.gameId, season, gameDate: g.dateEt, startTime: g.startUtc.toISO(), neutral: g.neutral, notes: g.notes,
      venue: g.venue, venueCity: g.venueCity,
      homeId: g.home.id, homeName: g.home.name, homeShort: g.home.short, homeAbbr: g.home.abbr, homeLogo: g.home.logo, homeRecord: g.homeRecord,
      awayId: g.away.id, awayName: g.away.name, awayShort: g.away.short, awayAbbr: g.away.abbr, awayLogo: g.away.logo, awayRecord: g.awayRecord,
      projHomeScore: r1(sim.avgHome), projAwayScore: r1(sim.avgAway), projSpread: r1(sim.margin.mean), projTotal: r1(sim.total.mean),
      possessions: r1(proj.poss), homeWinProb: r3(sim.homeWinProb),
      projectedWinner: homeWins ? g.home.short : g.away.short, projectedWinnerProb: r3(homeWins ? sim.homeWinProb : 1 - sim.homeWinProb),
      otProb: r3(sim.otProb), homeBy10Prob: r3(sim.homeBy10Prob), awayBy10Prob: r3(sim.awayBy10Prob),
      marginLow: sim.margin.p10, marginHigh: sim.margin.p90, totalLow: sim.total.p10, totalHigh: sim.total.p90,
      homeRest: restH, awayRest: restA, homeLineup: r1(luH), awayLineup: r1(luA),
      homeNet: H?.netRating ?? null, homeOff: H?.offRating ?? null, homeDef: H?.defRating ?? null, homePace: H?.pace ?? null, homeRank: H?.rank ?? null,
      awayNet: A?.netRating ?? null, awayOff: A?.offRating ?? null, awayDef: A?.defRating ?? null, awayPace: A?.pace ?? null, awayRank: A?.rank ?? null,
      homeOut: rotH.out.map((s) => s.name), awayOut: rotA.out.map((s) => s.name),
      marketSpread: mk?.spread ?? null, marketTotal: mk?.total ?? null, homeMl: mk?.homeMl ?? null, awayMl: mk?.awayMl ?? null,
      marketHomeWinProb: mk?.marketHomeWinProb != null ? r3(mk.marketHomeWinProb) : null,
      homeCoverProb: homeCoverProb != null ? r3(homeCoverProb) : null, overProb: overProb != null ? r3(overProb) : null,
      factors, modelVersion: NBA_MODEL_VERSION,
    });

    // ---- player props ----
    const lines = new Map<string, NbaPropLine>();
    for (const l of input.props.get(g.gameId) ?? []) lines.set(`${l.playerKey}|${l.stat}`, l);
    for (const [team, opp, rot] of [[g.home, g.away, rotH], [g.away, g.home, rotA]] as const) {
      const projs = projectTeamPlayers(rot.available, contexts.get(team.id), contexts.get(opp.id), proj.poss, rot.weights);
      for (const p of projs) {
        const s = p.state;
        const key = normalizeName(s.name);
        const inj = injuryOf(s);
        for (const stat of NBA_STATS) {
          const line = lines.get(`${key}|${stat}`) ?? null;
          if (!line && p.minutes < 15) continue; // keep the table to real rotation players unless a book has a line
          const mean = p.mean[stat];
          const pOver = line ? probOver(mean, line.line, stat) : null;
          const marketOver = line?.fairOverProb ?? null;
          const overEdge = pOver != null && marketOver != null ? pOver - marketOver : null;
          const side: "over" | "under" | null = overEdge == null ? null : overEdge >= 0 ? "over" : "under";
          const sideProb = pOver == null ? null : side === "under" ? 1 - pOver : pOver;
          const sidePrice = side === "under" ? line?.underPrice ?? null : line?.overPrice ?? null;
          const edge = overEdge == null ? null : Math.abs(overEdge);
          const ev = sideProb != null && sidePrice != null ? expectedValue(sideProb, sidePrice) : null;
          const R = NBA_PROP_VALUE_RULES;
          const isValue = edge != null && sidePrice != null && edge >= R.MIN_EDGE && sidePrice >= R.MIN_PRICE && sidePrice <= R.MAX_PRICE
            && p.minutes >= R.MIN_MINUTES && s.gp >= R.MIN_GAMES && (ev ?? 0) > 0;
          propRows.push({
            id: `${g.gameId}-${s.athleteId}-${stat}`, gameId: g.gameId, season, gameDate: g.dateEt,
            athleteId: s.athleteId, playerName: s.name, teamId: team.id, teamAbbr: team.abbr, oppAbbr: opp.abbr,
            position: s.position, headshot: s.headshot, stat,
            projection: r1(mean), median: medianOf(mean, stat), minutes: r1(p.minutes), gamesPlayed: s.gp,
            seasonAvg: s.seasonAvg[stat] != null ? r1(s.seasonAvg[stat]!) : null,
            last10: s.last10[stat] != null ? r1(s.last10[stat]!) : null,
            line: line?.line ?? null, overPrice: line?.overPrice ?? null, overBook: line?.overBook ?? null,
            underPrice: line?.underPrice ?? null, underBook: line?.underBook ?? null, bookCount: line?.bookCount ?? null,
            overProb: pOver != null ? r3(pOver) : null, marketOverProb: marketOver != null ? r3(marketOver) : null,
            side, edge: edge != null ? r3(edge) : null, ev: ev != null ? r3(ev) : null, isValue,
            injuryStatus: inj && !inj.out ? inj.status : null,
            modelVersion: NBA_MODEL_VERSION,
          });
        }
      }
    }
  }
  return { gameRows, propRows, table, ratings, hasPriorFiles: priors.hasFiles };
}


