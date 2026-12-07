import { NBA_PROP_PARAMS, NBA_STATS, type NbaStat } from "./params";
import type { NbaPlayerGame, NbaTeamGame } from "./data";
import type { NbaPlayerPrior } from "./team";

// Player props: projected minutes × per-minute production, adjusted for the
// game's pace, the opponent's defense, and (assists) teammates who are out.
// Outcomes are negative binomial around the projection.

const PP = NBA_PROP_PARAMS;
const ALPHA = (hl: number) => 1 - Math.exp(Math.log(0.5) / hl);

/** pandas ewm(halflife).mean() with adjust=True over a list (oldest first). */
function ewmMean(values: number[], hl: number): number {
  const a = ALPHA(hl);
  let num = 0, den = 0, w = 1;
  for (let i = values.length - 1; i >= 0; i--) { num += w * values[i]!; den += w; w *= 1 - a; }
  return den ? num / den : NaN;
}

export type NbaPlayerState = {
  athleteId: number;
  name: string;
  teamId: number; // most recent team
  position: string | null;
  headshot: string | null;
  gp: number;
  expMinRaw: number;
  rates: Record<NbaStat, number>;
  seasonAvg: Record<NbaStat, number | null>;
  last10: Record<NbaStat, number | null>;
  lastGameDate: string | null;
};

/** Each player's state before `date` from this season's appearances (in
 * games that passed the box-score sanity filter, as in the backtest). */
export function playerStates(players: NbaPlayerGame[], validGames: Set<number>, priors: Map<number, NbaPlayerPrior>, date: string) {
  const rows = new Map<number, NbaPlayerGame[]>();
  for (const p of players) {
    if (p.date >= date || !validGames.has(p.gameId)) continue;
    const list = rows.get(p.athleteId) ?? [];
    list.push(p);
    rows.set(p.athleteId, list);
  }
  const out = new Map<number, NbaPlayerState>();
  const ids = new Set<number>([...rows.keys()]);
  for (const id of ids) {
    const list = rows.get(id) ?? [];
    const pr = priors.get(id);
    const gp = list.length;
    const priorMpg = pr && pr.pgp > 0 ? pr.pm / pr.pgp : PP.DEFAULT_MPG;
    const minEwm = gp ? ewmMean(list.map((r) => r.minutes), PP.MIN_HL) : 0;
    const expMinRaw = gp > 0 ? (gp * minEwm + PP.MIN_K * priorMpg) / (gp + PP.MIN_K) : priorMpg;
    const effN = Math.min(gp, 2.5 * PP.RATE_HL);
    const den = gp ? ewmMean(list.map((r) => r.minutes), PP.RATE_HL) : 0;
    const prior = { points: pr?.pts ?? 0, rebounds: pr?.reb ?? 0, assists: pr?.ast ?? 0 };
    const rates = {} as Record<NbaStat, number>;
    const seasonAvg = {} as Record<NbaStat, number | null>;
    const last10 = {} as Record<NbaStat, number | null>;
    for (const s of NBA_STATS) {
      const num = gp ? ewmMean(list.map((r) => r[s]), PP.RATE_HL) : 0;
      rates[s] = (num * effN + PP.PRIOR_W * prior[s] + PP.RATE_K * PP.LEAGUE_PER_MIN[s]) / (den * effN + PP.PRIOR_W * (pr?.pm ?? 0) + PP.RATE_K);
      seasonAvg[s] = gp ? list.reduce((t, r) => t + r[s], 0) / gp : null;
      const l = list.slice(-10);
      last10[s] = l.length ? l.reduce((t, r) => t + r[s], 0) / l.length : null;
    }
    const lastRow = list[list.length - 1]!;
    out.set(id, {
      athleteId: id, name: lastRow.name, teamId: lastRow.teamId, position: lastRow.position, headshot: lastRow.headshot,
      gp, expMinRaw, rates, seasonAvg, last10, lastGameDate: lastRow.date,
    });
  }
  return out;
}

export type NbaTeamContext = {
  pace: number | null; // average possessions per 48 so far
  perGame: Record<NbaStat, number | null>;
  defense: Record<NbaStat, number>; // allowed per possession vs league (1 = average)
};

export function teamContexts(games: NbaTeamGame[], date: string): Map<number, NbaTeamContext> {
  const acc = new Map<number, { n: number; pace: number; pts: number; reb: number; ast: number; poss: number; oPts: number; oReb: number; oAst: number }>();
  for (const g of games) {
    if (g.date >= date) continue;
    for (const side of ["h", "a"] as const) {
      const team = side === "h" ? g.home : g.away;
      const a = acc.get(team) ?? { n: 0, pace: 0, pts: 0, reb: 0, ast: 0, poss: 0, oPts: 0, oReb: 0, oAst: 0 };
      a.n++; a.pace += g.poss48; a.poss += g.poss;
      a.pts += side === "h" ? g.hs : g.as; a.reb += side === "h" ? g.rebH : g.rebA; a.ast += side === "h" ? g.astH : g.astA;
      a.oPts += side === "h" ? g.as : g.hs; a.oReb += side === "h" ? g.rebA : g.rebH; a.oAst += side === "h" ? g.astA : g.astH;
      acc.set(team, a);
    }
  }
  const out = new Map<number, NbaTeamContext>();
  for (const [team, a] of acc) {
    const L = PP.LEAGUE_ALLOWED_PER_POSS;
    const def = (allowed: number, l: number) => (allowed + PP.OPP_K * l) / (a.poss + PP.OPP_K) / l;
    out.set(team, {
      pace: a.n ? a.pace / a.n : null,
      perGame: { points: a.n ? a.pts / a.n : null, rebounds: a.n ? a.reb / a.n : null, assists: a.n ? a.ast / a.n : null },
      defense: { points: def(a.oPts, L.points), rebounds: def(a.oReb, L.rebounds), assists: def(a.oAst, L.assists) },
    });
  }
  return out;
}

export type NbaPlayerProjection = {
  state: NbaPlayerState;
  minutes: number;
  mean: Record<NbaStat, number>;
};

/** Project every expected player on one team for one game. */
export function projectTeamPlayers(
  roster: NbaPlayerState[],
  team: NbaTeamContext | undefined,
  oppDefense: NbaTeamContext | undefined,
  gamePace: number,
  weights?: number[], // chance each player gets in (regulars 1, fringe = recent appearance rate)
  teamMinutes = 240
): NbaPlayerProjection[] {
  const totRaw = roster.reduce((s, p, i) => s + p.expMinRaw * (weights?.[i] ?? 1), 0);
  if (!(totRaw > 0)) return [];
  const scale = teamMinutes / totRaw;
  const paceF = team?.pace ? Math.min(1.15, Math.max(0.85, gamePace / team.pace)) : 1;
  const miss = {} as Record<NbaStat, number>;
  for (const s of NBA_STATS) {
    const usual = team?.perGame[s];
    const played = roster.reduce((t, p, i) => t + p.expMinRaw * (weights?.[i] ?? 1) * p.rates[s], 0);
    miss[s] = usual ? Math.min(0.6, Math.max(-0.3, 1 - played / usual)) : 0;
  }
  return roster.map((p) => {
    const minutes = p.expMinRaw * scale;
    const mean = {} as Record<NbaStat, number>;
    for (const s of NBA_STATS) {
      const def = oppDefense?.defense[s] ?? 1;
      let mu = minutes * p.rates[s] * Math.pow(paceF, PP.PACE_ALPHA) * Math.pow(def, PP.OPP_ALPHA);
      mu *= 1 + PP.USAGE_BETA[s] * miss[s] * (p.expMinRaw / Math.max(1, minutes));
      mean[s] = mu;
    }
    return { state: p, minutes, mean };
  });
}

/** P(stat > line) under a negative binomial with the stat's dispersion;
 * pushes on whole-number lines are excluded. Shrunk toward 50%. */
export function probOver(mean: number, line: number, stat: NbaStat): number {
  const r = PP.DISPERSION[stat];
  const mu = Math.max(0.3, mean);
  const q = mu / (r + mu);
  let pk = Math.pow(r / (r + mu), r);
  const k0 = Math.floor(line);
  let cdf = 0, atLine = 0;
  for (let k = 0; k <= k0; k++) {
    cdf += pk;
    if (k === line) atLine = pk;
    pk = (pk * (k + r) * q) / (k + 1);
  }
  const raw = Number.isInteger(line) ? (1 - cdf) / Math.max(1e-9, 1 - atLine) : 1 - cdf;
  return 0.5 + PP.PROB_SHRINK * (raw - 0.5);
}

/** Median of the projection's distribution (a clean "projection" number to show). */
export function medianOf(mean: number, stat: NbaStat): number {
  const r = PP.DISPERSION[stat];
  const mu = Math.max(0.3, mean);
  const q = mu / (r + mu);
  let pk = Math.pow(r / (r + mu), r), cdf = 0;
  for (let k = 0; k < 200; k++) {
    cdf += pk;
    if (cdf >= 0.5) return k;
    pk = (pk * (k + r) * q) / (k + 1);
  }
  return Math.round(mu);
}
