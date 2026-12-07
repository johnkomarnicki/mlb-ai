import { CBB_SIM_PARAMS } from "./params";
import type { CbbProjection } from "./ratings";

// Game-level Monte Carlo. Each run draws the game's possessions and each
// team's efficiency around the projection (with the scatter measured from
// real results), scores it, and plays 5-minute overtimes until someone wins.

const S = CBB_SIM_PARAMS;

function rng(seed: number) {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare: number | null = null;
  const normal = () => {
    if (spare != null) { const s = spare; spare = null; return s; }
    let u = 0, v = 0;
    while (u === 0) u = uniform();
    v = uniform();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
  return { uniform, normal };
}

export type CbbSimResult = {
  avgHome: number;
  avgAway: number;
  homeWinProb: number;
  otProb: number;
  homeBy10Prob: number;
  awayBy10Prob: number;
  margin: { mean: number; p10: number; p90: number };
  total: { mean: number; p10: number; p90: number };
  /** P(home margin + line > 0) among non-pushes, from the raw simulation. */
  coverProb: (homeLine: number) => number;
  overProb: (total: number) => number;
};

function quantile(sorted: Int32Array | number[], q: number) {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i]!;
}

export function simulateCbbGame(
  proj: CbbProjection,
  opts: { established: boolean; early: boolean; iterations?: number; seed?: number }
): CbbSimResult {
  const n = opts.iterations ?? 10000;
  const r = rng(opts.seed ?? 12345);
  let sd = opts.established ? S.EFF_SD : S.EFF_SD_NEW;
  const rho = opts.established ? S.EFF_CORR : S.EFF_CORR_NEW;
  const psd = opts.established ? S.POSS_SD : S.POSS_SD_NEW;
  if (opts.early) sd *= S.EARLY_MULT;
  const k = Math.sqrt(1 - rho * rho);
  const otSd = sd * Math.sqrt(8) * S.OT_SD_SCALE;

  const margins = new Int32Array(n);
  const totals = new Int32Array(n);
  let sumH = 0, sumA = 0, homeWins = 0, ots = 0, h10 = 0, a10 = 0;
  for (let i = 0; i < n; i++) {
    const z1 = r.normal();
    const z2 = rho * z1 + k * r.normal();
    const P = Math.max(50, proj.poss + psd * r.normal());
    let H = Math.round(((proj.effHome + sd * z1) * P) / 100);
    let A = Math.round(((proj.effAway + sd * z2) * P) / 100);
    let periods = 0;
    while (H === A && periods < 6) {
      const Po = P / 8;
      H += Math.round(((proj.effHome + otSd * r.normal()) * Po) / 100);
      A += Math.round(((proj.effAway + otSd * r.normal()) * Po) / 100);
      periods++;
    }
    if (H === A) { if (r.uniform() < 0.5) H++; else A++; }
    if (periods) ots++;
    sumH += H;
    sumA += A;
    if (H > A) homeWins++;
    if (H - A >= 10) h10++;
    if (A - H >= 10) a10++;
    margins[i] = H - A;
    totals[i] = H + A;
  }
  const ms = margins.slice().sort();
  const ts = totals.slice().sort();
  return {
    avgHome: sumH / n,
    avgAway: sumA / n,
    homeWinProb: homeWins / n,
    otProb: ots / n,
    homeBy10Prob: h10 / n,
    awayBy10Prob: a10 / n,
    margin: { mean: (sumH - sumA) / n, p10: quantile(ms, 0.1), p90: quantile(ms, 0.9) },
    total: { mean: (sumH + sumA) / n, p10: quantile(ts, 0.1), p90: quantile(ts, 0.9) },
    coverProb: (line) => {
      let w = 0, d = 0;
      for (let i = 0; i < n; i++) { const c = margins[i]! + line; if (c !== 0) { d++; if (c > 0) w++; } }
      return d ? w / d : 0.5;
    },
    overProb: (line) => {
      let w = 0, d = 0;
      for (let i = 0; i < n; i++) { const c = totals[i]! - line; if (c !== 0) { d++; if (c > 0) w++; } }
      return d ? w / d : 0.5;
    },
  };
}
