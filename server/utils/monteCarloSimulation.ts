import { FIP_CONSTANT, impliedProbability } from "./mlbStatsHelpers";

// Repo-owned Monte Carlo simulation engine — a second, independent prediction
// source that runs locally (no LLM call) alongside the existing n8n/LLM
// prediction path. See docs/mlb-model-upgrade.md for the confirmed formula
// this implements.

// Negative-binomial dispersion "r" for MLB per-team run totals. Variance =
// mean + mean^2/r. r=5 is a reasonable starting point for MLB scoring
// variance (higher r = closer to Poisson, lower r = more overdispersed) —
// v1 heuristic, tune against real accuracy data once evaluatePredictions-style
// tracking exists for this table.
const NB_DISPERSION_CONSTANT = 5;

const FATIGUE_MULTIPLIER: Record<"fresh" | "normal" | "fatigued", number> = {
  fresh: 0.92,
  normal: 1.0,
  fatigued: 1.12,
};

// Originally spec'd at 20, but winProbHome (a fraction-of-N estimate) at
// n=20 is quantized in 5% steps with ~±20pp sampling noise at 2 SD — too
// noisy to compare against the market without constantly triggering the
// grade rubric's ">10% edge" band on noise alone. 1000 keeps the sampling
// error under ~3pp while still writing every individual run to
// simulationPredictions (per-run granularity was the point of that table).
const SIMULATION_ITERATIONS = 1000;
const MAX_TIE_BREAK_ATTEMPTS = 20;

export type TeamSimInput = {
  runsPerGame: number;
  starterHr9: number;
  starterBb9: number;
  starterSo9: number;
  bullpenEra: number;
  bullpenFatigueRating: "fresh" | "normal" | "fatigued";
};

export type GameSimInput = {
  home: TeamSimInput;
  away: TeamSimInput;
  leagueAvgRuns: number;
  leagueAvgFip: number;
  leagueAvgBullpenEra: number;
  parkFactorRuns: number; // 100 = neutral
  isIndoorStadium: boolean;
  temperature: number | null;
  windDirection: string | null;
  windSpeed: number | null;
};

export type SimRun = {
  runNumber: number;
  homeScore: number;
  awayScore: number;
  winner: "home" | "away";
};

export type SimAggregate = {
  winProbHome: number;
  avgHomeScore: number;
  avgAwayScore: number;
  scoreStdDev: number;
};

export type MarketBlend = {
  marketWinProbHome: number | null;
  blendedWinProb: number | null;
  grade: number | null;
};

// --- Random sampling ---

function sampleNormal(): number {
  const u1 = Math.random() || Number.EPSILON;
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// Marsaglia & Tsang (2000) — valid for shape >= 1, which NB_DISPERSION_CONSTANT satisfies.
function sampleGamma(shape: number): number {
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  while (true) {
    let x: number, v: number;
    do {
      x = sampleNormal();
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

// Knuth's algorithm — fine for the lambda range MLB half-innings/games produce.
function samplePoisson(lambda: number): number {
  if (lambda <= 0) return 0;
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= Math.random();
  } while (p > L);
  return k - 1;
}

// Gamma-Poisson mixture: draws lambda ~ Gamma(shape=r, scale=mean/r), then
// Poisson(lambda). Produces integer run totals with variance = mean + mean^2/r.
function sampleNegativeBinomial(mean: number, dispersion: number): number {
  if (mean <= 0) return 0;
  const lambda = sampleGamma(dispersion) * (mean / dispersion);
  return samplePoisson(lambda);
}

// --- Rating components ---

// Exported so leagueAvgFip can be derived the same way as each game's
// starterFip — from the reliably-populated *9 rate stats — rather than from
// recentTeamPerformance.pitcherFip, which is only backfilled for starts
// ingested after the `fip` column existed and is null for many teams.
export function computeStarterFip(hr9: number, bb9: number, so9: number): number {
  return (13 * hr9 + 3 * bb9 - 2 * so9) / 9 + FIP_CONSTANT;
}

// +/-1% per degree F from a 70F baseline, capped at +/-10%.
function tempAdjustment(temperature: number | null): number {
  if (temperature == null) return 1;
  const pct = Math.max(-0.1, Math.min(0.1, (temperature - 70) * 0.01));
  return 1 + pct;
}

// v1 heuristic: 1.5% run adjustment per mph of "out"/"in" wind, capped at
// +/-15% total. "To 1B/3B Line" and unrecognized directions are neutral.
function windAdjustment(windDirection: string | null, windSpeed: number | null): number {
  if (!windDirection || !windSpeed) return 1;
  const isOut = windDirection.startsWith("Out to");
  const isIn = windDirection.startsWith("In from");
  if (!isOut && !isIn) return 1;
  const pct = Math.max(-0.15, Math.min(0.15, windSpeed * 0.015 * (isOut ? 1 : -1)));
  return 1 + pct;
}

function computeExpectedRuns(
  offense: TeamSimInput,
  pitching: TeamSimInput,
  game: GameSimInput
): number {
  const offenseRating = offense.runsPerGame / game.leagueAvgRuns;

  const starterFip = computeStarterFip(
    pitching.starterHr9,
    pitching.starterBb9,
    pitching.starterSo9
  );
  const starterRating = starterFip / game.leagueAvgFip;

  const fatigueMultiplier = FATIGUE_MULTIPLIER[pitching.bullpenFatigueRating];
  const bullpenRating = (pitching.bullpenEra / game.leagueAvgBullpenEra) * fatigueMultiplier;

  const pitchingRating = (6 / 9) * starterRating + (3 / 9) * bullpenRating;

  let expectedRuns = game.leagueAvgRuns * offenseRating * pitchingRating;

  const weatherFactor = game.isIndoorStadium
    ? 1
    : tempAdjustment(game.temperature) * windAdjustment(game.windDirection, game.windSpeed);
  expectedRuns *= (game.parkFactorRuns / 100) * weatherFactor;

  return expectedRuns;
}

function drawScores(homeExpectedRuns: number, awayExpectedRuns: number) {
  let homeScore = sampleNegativeBinomial(homeExpectedRuns, NB_DISPERSION_CONSTANT);
  let awayScore = sampleNegativeBinomial(awayExpectedRuns, NB_DISPERSION_CONSTANT);

  let attempts = 0;
  while (homeScore === awayScore && attempts < MAX_TIE_BREAK_ATTEMPTS) {
    const homeExtra = sampleNegativeBinomial(homeExpectedRuns / 9, NB_DISPERSION_CONSTANT);
    const awayExtra = sampleNegativeBinomial(awayExpectedRuns / 9, NB_DISPERSION_CONSTANT);
    homeScore += homeExtra;
    awayScore += awayExtra;
    attempts++;
  }
  // Both sides can keep drawing identical extra-inning totals more often than
  // "extremely unlikely" in low-scoring matchups (small expectedRuns/9 means
  // 0-0 draws are common). Break the tie with a coin flip rather than always
  // favoring the home team, which would bias winProbHome systematically.
  if (homeScore === awayScore) {
    if (Math.random() < 0.5) homeScore += 1;
    else awayScore += 1;
  }

  return { homeScore, awayScore };
}

export function simulateGame(
  input: GameSimInput,
  iterations = SIMULATION_ITERATIONS
): { runs: SimRun[]; aggregate: SimAggregate } {
  const homeExpectedRuns = computeExpectedRuns(input.home, input.away, input);
  const awayExpectedRuns = computeExpectedRuns(input.away, input.home, input);

  const runs: SimRun[] = [];
  for (let i = 0; i < iterations; i++) {
    const { homeScore, awayScore } = drawScores(homeExpectedRuns, awayExpectedRuns);
    runs.push({
      runNumber: i + 1,
      homeScore,
      awayScore,
      winner: homeScore > awayScore ? "home" : "away",
    });
  }

  const homeWins = runs.filter((r) => r.winner === "home").length;
  const avgHomeScore = runs.reduce((sum, r) => sum + r.homeScore, 0) / runs.length;
  const avgAwayScore = runs.reduce((sum, r) => sum + r.awayScore, 0) / runs.length;

  const totalScores = runs.map((r) => r.homeScore + r.awayScore);
  const meanTotal = totalScores.reduce((sum, t) => sum + t, 0) / totalScores.length;
  const variance =
    totalScores.reduce((sum, t) => sum + (t - meanTotal) ** 2, 0) / totalScores.length;

  return {
    runs,
    aggregate: {
      winProbHome: +(homeWins / runs.length).toFixed(4),
      avgHomeScore: +avgHomeScore.toFixed(2),
      avgAwayScore: +avgAwayScore.toFixed(2),
      scoreStdDev: +Math.sqrt(variance).toFixed(2),
    },
  };
}

// Grade rubric mirrors the LLM prompt's calibration bands (docs/mlb-model-upgrade.md),
// interpolated linearly within each band by edge magnitude.
const GRADE_BANDS: { maxEdge: number; minGrade: number; maxGrade: number }[] = [
  { maxEdge: 0.01, minGrade: 1.0, maxGrade: 3.0 },
  { maxEdge: 0.03, minGrade: 3.0, maxGrade: 5.0 },
  { maxEdge: 0.06, minGrade: 5.0, maxGrade: 7.5 },
  { maxEdge: 0.1, minGrade: 7.5, maxGrade: 9.0 },
  { maxEdge: 0.2, minGrade: 9.0, maxGrade: 10.0 },
];

function edgeToGrade(edgePct: number): number {
  const edge = Math.min(Math.abs(edgePct), 0.2);
  let prevMax = 0;
  for (const band of GRADE_BANDS) {
    if (edge <= band.maxEdge) {
      const bandSpan = band.maxEdge - prevMax;
      const position = bandSpan === 0 ? 1 : (edge - prevMax) / bandSpan;
      return +(band.minGrade + position * (band.maxGrade - band.minGrade)).toFixed(2);
    }
    prevMax = band.maxEdge;
  }
  return 10.0;
}

// Separate from the pure simulation win prob — keep both fields, never overwrite.
// Uses the pure (unblended) winProbHome for the edge% calc since blendedWinProb
// already contains 30% market weight and would understate the true edge.
export function computeMarketBlend(
  winProbHome: number,
  homeMoneyline: number | null,
  awayMoneyline: number | null
): MarketBlend {
  const homeImplied = impliedProbability(homeMoneyline);
  const awayImplied = impliedProbability(awayMoneyline);

  if (homeImplied == null || awayImplied == null) {
    return { marketWinProbHome: null, blendedWinProb: null, grade: null };
  }

  const marketWinProbHome = +(homeImplied / (homeImplied + awayImplied)).toFixed(4);
  const blendedWinProb = +(0.7 * winProbHome + 0.3 * marketWinProbHome).toFixed(4);
  const grade = edgeToGrade(winProbHome - marketWinProbHome);

  return { marketWinProbHome, blendedWinProb, grade };
}
