import { CBB_PARAMS } from "./params";
import type { CbbBoxGame } from "./data";

// Tempo-free team ratings (the KenPom / Torvik family):
//   points per 100 possessions = mu + O[offense] + D[defense] ± home edge
//   possessions               = tau + T[home] + T[away]
// fit by weighted ridge regression toward a preseason prior, with every
// game's two efficiency lines as observations. O above zero is a better
// offense; D above zero is a worse defense (more points allowed).

export type CbbPrior = { o: number; d: number; t: number; w: number };
export type CbbRating = { o: number; d: number; t: number; games: number };
export type CbbRatings = { mu: number; tau: number; teams: Map<number, CbbRating> };

const P = CBB_PARAMS;
const DAY = 86_400_000;

export function newTeamPrior(): CbbPrior {
  return { o: P.NEW_O, d: P.NEW_D, t: 0, w: P.NEW_W };
}

/** In-place Cholesky solve of a symmetric positive-definite system (row-major). */
export function solveSpd(A: Float64Array, b: Float64Array, m: number): Float64Array {
  for (let j = 0; j < m; j++) {
    const rj = j * m;
    let s = A[rj + j]!;
    for (let k = 0; k < j; k++) s -= A[rj + k]! * A[rj + k]!;
    if (s <= 0) throw new Error("Rating system is not positive definite");
    const ljj = Math.sqrt(s);
    A[rj + j] = ljj;
    for (let i = j + 1; i < m; i++) {
      const ri = i * m;
      let t = A[ri + j]!;
      for (let k = 0; k < j; k++) t -= A[ri + k]! * A[rj + k]!;
      A[ri + j] = t / ljj;
    }
  }
  const y = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    let s = b[i]!;
    const ri = i * m;
    for (let k = 0; k < i; k++) s -= A[ri + k]! * y[k]!;
    y[i] = s / A[ri + i]!;
  }
  const x = new Float64Array(m);
  for (let i = m - 1; i >= 0; i--) {
    let s = y[i]!;
    for (let k = i + 1; k < m; k++) s -= A[k * m + i]! * x[k]!;
    x[i] = s / A[i * m + i]!;
  }
  return x;
}

/** Fit ratings from every game before `asOf` (YYYY-MM-DD). */
export function fitCbbRatings(all: CbbBoxGame[], asOf: string, priors: Map<number, CbbPrior>): CbbRatings {
  const games = all.filter((g) => g.date < asOf);
  const ids = new Map<number, number>();
  const games_ = new Map<number, number>();
  for (const g of games) {
    for (const t of [g.home, g.away]) {
      if (!ids.has(t)) ids.set(t, ids.size);
      games_.set(t, (games_.get(t) ?? 0) + 1);
    }
  }
  const n = ids.size;
  if (!n) return { mu: 104, tau: 69, teams: new Map() };
  const asOfMs = Date.parse(asOf);

  // League 3P rate in the sample, for the luck adjustment.
  let m3 = 0, a3 = 0;
  for (const g of games) { m3 += g.m3h + g.m3a; a3 += g.a3h + g.a3a; }
  const lg3 = a3 > 0 ? m3 / a3 : 0.34;
  const keep = 1 - P.LUCK3;

  // Efficiency system: x = [O_0..O_n-1, D_0..D_n-1, mu]
  const m = 2 * n + 1;
  const A = new Float64Array(m * m);
  const b = new Float64Array(m);
  const add = (cols: number[], y: number, w: number) => {
    for (const c1 of cols) {
      b[c1]! += w * y;
      const r = c1 * m;
      for (const c2 of cols) A[r + c2]! += w;
    }
  };
  // Pace system: x = [T_0..T_n-1, tau]
  const At = new Float64Array((n + 1) * (n + 1));
  const bt = new Float64Array(n + 1);

  for (const g of games) {
    const hi = ids.get(g.home)!;
    const ai = ids.get(g.away)!;
    const h = g.neutral ? 0 : 1;
    const hs = g.hs - 3 * keep * (g.m3h - g.a3h * lg3);
    const as = g.as - 3 * keep * (g.m3a - g.a3a * lg3);
    const eh = (100 * hs) / g.poss - (h * P.HCA) / 2;
    const ea = (100 * as) / g.poss + (h * P.HCA) / 2;
    const ageDays = Math.round((asOfMs - Date.parse(g.date)) / DAY);
    const w = Math.pow(0.5, ageDays / P.HALF_LIFE);
    add([hi, n + ai, 2 * n], eh, w);
    add([ai, n + hi, 2 * n], ea, w);

    const wt = Math.pow(0.5, ageDays / P.TEMPO_HALF_LIFE);
    for (const c1 of [hi, ai, n]) {
      bt[c1]! += wt * g.poss40;
      for (const c2 of [hi, ai, n]) At[c1 * (n + 1) + c2]! += wt;
    }
  }
  for (const [team, i] of ids) {
    const pr = priors.get(team) ?? newTeamPrior();
    A[i * m + i]! += pr.w;
    b[i]! += pr.w * pr.o;
    A[(n + i) * m + n + i]! += pr.w;
    b[n + i]! += pr.w * pr.d;
    At[i * (n + 1) + i]! += P.TEMPO_PRIOR_W;
    bt[i]! += P.TEMPO_PRIOR_W * pr.t;
  }
  A[2 * n * m + 2 * n]! += 1e-6;
  b[2 * n]! += 1e-6 * 100;
  At[n * (n + 1) + n]! += 1e-6;
  bt[n]! += 1e-6 * 68;

  const x = solveSpd(A, b, m);
  const xt = solveSpd(At, bt, n + 1);
  const teams = new Map<number, CbbRating>();
  for (const [team, i] of ids) teams.set(team, { o: x[i]!, d: x[n + i]!, t: xt[i]!, games: games_.get(team) ?? 0 });
  return { mu: x[2 * n]!, tau: xt[n]!, teams };
}

export type CbbProjection = { home: number; away: number; poss: number; effHome: number; effAway: number };

/** Expected regulation score for one game. */
export function projectCbbGame(r: CbbRatings, priors: Map<number, CbbPrior>, home: number, away: number, neutral: boolean): CbbProjection {
  const get = (t: number) => r.teams.get(t) ?? priors.get(t) ?? newTeamPrior();
  const H = get(home);
  const A = get(away);
  const h = neutral ? 0 : 1;
  const poss = r.tau + H.t + A.t;
  let eh = r.mu + H.o + A.d + (h * P.HCA) / 2;
  let ea = r.mu + A.o + H.d - (h * P.HCA) / 2;
  const shift = (1 - P.TOTAL_K) * ((eh + ea) / 2 - r.mu);
  eh -= shift;
  ea -= shift;
  return { home: (eh * poss) / 100, away: (ea * poss) / 100, poss, effHome: eh, effAway: ea };
}

/** Last season's final ratings carried forward as this season's prior. */
export function carryForward(final: CbbRatings, lastSeasonGames: Map<number, number>): Map<number, CbbPrior> {
  const est = [...final.teams].filter(([t]) => (lastSeasonGames.get(t) ?? 0) >= P.MIN_GAMES_D1);
  const mean = (f: (r: CbbRating) => number) => est.reduce((s, [, r]) => s + f(r), 0) / Math.max(1, est.length);
  const mo = mean((r) => r.o), md = mean((r) => r.d), mt = mean((r) => r.t);
  const estSet = new Set(est.map(([t]) => t));
  const out = new Map<number, CbbPrior>();
  for (const [t, r] of final.teams) {
    out.set(t, estSet.has(t)
      ? { o: P.PRIOR_REG * (r.o - mo), d: P.PRIOR_REG * (r.d - md), t: P.TEMPO_REG * (r.t - mt), w: P.PRIOR_W }
      : newTeamPrior());
  }
  return out;
}
