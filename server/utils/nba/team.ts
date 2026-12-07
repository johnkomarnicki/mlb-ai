import { solveSpd } from "../cbb/ratings";
import { NBA_TEAM_PARAMS, NBA_LINEUP_PARAMS } from "./params";
import type { NbaPlayerGame, NbaTeamGame } from "./data";

// NBA team ratings: tempo-free efficiency (points per 100 possessions) and
// pace, opponent- and venue-adjusted by weighted ridge regression toward last
// season, with back-to-backs and "who's playing" (lineup value) folded in.

const P = NBA_TEAM_PARAMS;
const L = NBA_LINEUP_PARAMS;
const DAY = 86_400_000;

export type NbaTeamPrior = { o: number; d: number; t: number };
/** Last season's totals. m/gp/gmsc: every appearance (lineup value);
 * pm/pgp/pts/reb/ast: games that passed the box-score filter (props). */
export type NbaPlayerPrior = { m: number; gp: number; gmsc: number; pm: number; pgp: number; pts: number; reb: number; ast: number };
export type NbaTeamRatings = { mu: number; tau: number; teams: Map<number, { o: number; d: number; t: number; games: number }> };

/** Days since each team's previous game (capped at 4), per game. */
export function restDays(games: NbaTeamGame[]): Map<number, { h: number; a: number }> {
  const last = new Map<number, number>();
  const out = new Map<number, { h: number; a: number }>();
  for (const g of games) {
    const t = Date.parse(g.date);
    const r = (team: number) => {
      const prev = last.get(team);
      return prev == null ? 4 : Math.min(4, Math.round((t - prev) / DAY));
    };
    out.set(g.gameId, { h: r(g.home), a: r(g.away) });
    last.set(g.home, t);
    last.set(g.away, t);
  }
  return out;
}

export function daysSinceLast(games: NbaTeamGame[], team: number, date: string): number {
  let lastDate: string | null = null;
  for (const g of games) if ((g.home === team || g.away === team) && g.date < date) lastDate = g.date;
  return lastDate == null ? 4 : Math.min(4, Math.round((Date.parse(date) - Date.parse(lastDate)) / DAY));
}

/** Per-player running state for lineup value (Game Score per minute and expected minutes). */
export class LineupTracker {
  private cum = new Map<number, { g: number; m: number; gp: number }>();
  constructor(private priors: Map<number, NbaPlayerPrior>) {}

  private repl() { return L.LG_GMSC_PER_MIN * L.REPL_SHARE; }

  rate(id: number) {
    const c = this.cum.get(id) ?? { g: 0, m: 0, gp: 0 };
    const pr = this.priors.get(id);
    return (c.g + L.K_PRIOR * (pr?.gmsc ?? 0) + L.K_SHRINK * this.repl()) / (c.m + L.K_PRIOR * (pr?.m ?? 0) + L.K_SHRINK);
  }

  expMin(id: number) {
    const c = this.cum.get(id) ?? { g: 0, m: 0, gp: 0 };
    const pr = this.priors.get(id);
    const priorMpg = pr && pr.gp > 0 ? pr.m / pr.gp : L.DEFAULT_MPG;
    return (c.m + L.K_MIN * priorMpg) / (c.gp + L.K_MIN);
  }

  /** Lineup value of a set of players, with expected minutes scaled to 240.
   * Optional weights (chance each player gets in) scale their minutes. */
  value(ids: number[], weights?: number[]) {
    const mins = ids.map((id, i) => this.expMin(id) * (weights?.[i] ?? 1));
    const tot = mins.reduce((s, v) => s + v, 0);
    if (!(tot > 0)) return 0;
    let v = 0;
    ids.forEach((id, i) => { v += (this.rate(id) - L.LG_GMSC_PER_MIN) * (mins[i]! * 240) / tot; });
    return v;
  }

  add(rows: NbaPlayerGame[]) {
    for (const r of rows) {
      const c = this.cum.get(r.athleteId) ?? { g: 0, m: 0, gp: 0 };
      c.g += r.gmsc; c.m += r.minutes; c.gp += 1;
      this.cum.set(r.athleteId, c);
    }
  }
}

/** Lineup value of every past game relative to the team's average so far
 * (lu), plus each team's average lineup value to date. */
export function lineupHistory(games: NbaTeamGame[], players: NbaPlayerGame[], priors: Map<number, NbaPlayerPrior>, before: string) {
  const tracker = new LineupTracker(priors);
  const byGame = new Map<number, NbaPlayerGame[]>();
  for (const p of players) {
    if (p.date >= before) continue;
    const list = byGame.get(p.gameId) ?? [];
    list.push(p);
    byGame.set(p.gameId, list);
  }
  // process appearances in date order; values use state before the game
  const gameIds = [...byGame.keys()].sort((a, b) => {
    const da = byGame.get(a)![0]!.date, db = byGame.get(b)![0]!.date;
    return da < db ? -1 : da > db ? 1 : a - b;
  });
  const value = new Map<string, number>(); // `${gameId}:${teamId}`
  let i = 0;
  while (i < gameIds.length) {
    // all games on the same date use the state from before that date
    const date = byGame.get(gameIds[i]!)![0]!.date;
    const sameDay: number[] = [];
    while (i < gameIds.length && byGame.get(gameIds[i]!)![0]!.date === date) sameDay.push(gameIds[i++]!);
    for (const gid of sameDay) {
      const rows = byGame.get(gid)!;
      const teams = new Map<number, number[]>();
      for (const r of rows) teams.set(r.teamId, [...(teams.get(r.teamId) ?? []), r.athleteId]);
      for (const [team, ids] of teams) value.set(`${gid}:${team}`, tracker.value(ids));
    }
    for (const gid of sameDay) tracker.add(byGame.get(gid)!);
  }
  const sums = new Map<number, { s: number; n: number }>();
  const lu = new Map<number, { h: number; a: number }>();
  for (const g of games) {
    if (g.date >= before) continue;
    const rel = (team: number) => {
      const v = value.get(`${g.gameId}:${team}`);
      const acc = sums.get(team);
      const r = v == null || !acc || acc.n === 0 ? 0 : v - acc.s / acc.n;
      if (v != null) sums.set(team, { s: (acc?.s ?? 0) + v, n: (acc?.n ?? 0) + 1 });
      return r;
    };
    lu.set(g.gameId, { h: rel(g.home), a: rel(g.away) });
  }
  const avg = new Map<number, number>();
  for (const [team, acc] of sums) avg.set(team, acc.n ? acc.s / acc.n : 0);
  return { lu, avg, tracker };
}

export function fitNbaRatings(
  all: NbaTeamGame[],
  asOf: string,
  priors: Map<number, NbaTeamPrior>,
  rest: Map<number, { h: number; a: number }>,
  lu: Map<number, { h: number; a: number }>
): NbaTeamRatings {
  const games = all.filter((g) => g.date < asOf);
  const ids = new Map<number, number>();
  const count = new Map<number, number>();
  for (const g of games) for (const t of [g.home, g.away]) {
    if (!ids.has(t)) ids.set(t, ids.size);
    count.set(t, (count.get(t) ?? 0) + 1);
  }
  for (const t of priors.keys()) if (!ids.has(t)) ids.set(t, ids.size);
  const n = ids.size;
  const asOfMs = Date.parse(asOf);
  const m = 2 * n + 1;
  const A = new Float64Array(m * m), b = new Float64Array(m);
  const At = new Float64Array((n + 1) * (n + 1)), bt = new Float64Array(n + 1);
  for (const g of games) {
    const hi = ids.get(g.home)!, ai = ids.get(g.away)!;
    const age = Math.round((asOfMs - Date.parse(g.date)) / DAY);
    const w = Math.pow(0.5, age / P.HALF_LIFE), wt = Math.pow(0.5, age / P.TEMPO_HALF_LIFE);
    const h = g.neutral ? 0 : 1;
    const r = rest.get(g.gameId) ?? { h: 4, a: 4 };
    const bh = r.h <= 1 ? 1 : 0, ba = r.a <= 1 ? 1 : 0;
    const l = lu.get(g.gameId) ?? { h: 0, a: 0 };
    let eh = (100 * g.hs) / g.poss + (P.B2B / 2) * (bh - ba);
    let ea = (100 * g.as) / g.poss + (P.B2B / 2) * (ba - bh);
    eh -= (P.LINEUP_K * (l.h - l.a)) / 2;
    ea += (P.LINEUP_K * (l.h - l.a)) / 2;
    for (const [io, idd, y] of [[hi, ai, eh - (h * P.HCA) / 2], [ai, hi, ea + (h * P.HCA) / 2]] as const) {
      const cols = [io, n + idd, 2 * n];
      for (const c1 of cols) { b[c1]! += w * y; for (const c2 of cols) A[c1 * m + c2]! += w; }
    }
    for (const c1 of [hi, ai, n]) { bt[c1]! += wt * g.poss48; for (const c2 of [hi, ai, n]) At[c1 * (n + 1) + c2]! += wt; }
  }
  for (const [t, i] of ids) {
    const pr = priors.get(t) ?? { o: 0, d: 0, t: 0 };
    A[i * m + i]! += P.PRIOR_W; b[i]! += P.PRIOR_W * pr.o;
    A[(n + i) * m + n + i]! += P.PRIOR_W; b[n + i]! += P.PRIOR_W * pr.d;
    At[i * (n + 1) + i]! += P.TEMPO_PRIOR_W; bt[i]! += P.TEMPO_PRIOR_W * pr.t;
  }
  A[2 * n * m + 2 * n]! += 1e-6; b[2 * n]! += 1e-6 * 112;
  At[n * (n + 1) + n]! += 1e-6; bt[n]! += 1e-6 * 100;
  const x = solveSpd(A, b, m), xt = solveSpd(At, bt, n + 1);
  const teams = new Map<number, { o: number; d: number; t: number; games: number }>();
  for (const [t, i] of ids) teams.set(t, { o: x[i]!, d: x[n + i]!, t: xt[i]!, games: count.get(t) ?? 0 });
  return { mu: x[2 * n]!, tau: xt[n]!, teams };
}

export type NbaProjection = { home: number; away: number; poss: number; effHome: number; effAway: number };

export function projectNbaGame(
  r: NbaTeamRatings, home: number, away: number, neutral: boolean,
  restHome: number, restAway: number, luHome: number, luAway: number
): NbaProjection {
  const H = r.teams.get(home) ?? { o: 0, d: 0, t: 0 }, A = r.teams.get(away) ?? { o: 0, d: 0, t: 0 };
  const h = neutral ? 0 : 1;
  const bh = restHome <= 1 ? 1 : 0, ba = restAway <= 1 ? 1 : 0;
  const poss = r.tau + H.t + A.t;
  let eh = r.mu + H.o + A.d + (h * P.HCA) / 2 - (P.B2B / 2) * (bh - ba) + (P.LINEUP_K * (luHome - luAway)) / 2;
  let ea = r.mu + A.o + H.d - (h * P.HCA) / 2 - (P.B2B / 2) * (ba - bh) - (P.LINEUP_K * (luHome - luAway)) / 2;
  const shift = (1 - P.TOTAL_K) * ((eh + ea) / 2 - r.mu);
  eh -= shift; ea -= shift;
  return { home: (eh * poss) / 100, away: (ea * poss) / 100, poss, effHome: eh, effAway: ea };
}
