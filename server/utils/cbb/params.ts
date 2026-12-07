// Tuned parameters for the men's college basketball model.
//
// Tuned walk-forward on the 2023 and 2024 seasons (refit daily, predict the
// next day's games), then tested untouched on 2025, 2026 and 2027-to-date.
// See docs/cbb-model.md for the numbers.

export const CBB_MODEL_VERSION = "cbb-v1";

export const CBB_PARAMS = {
  // Home-court edge in points per 100 possessions, split across both sides
  // (~3.1 points of margin at a typical 69 possessions).
  HCA: 4.5,
  // Efficiency ratings barely fade with age (a 1000-day half-life; shorter
  // decay tested worse: college teams don't drift much in-season, and decay
  // just shrinks the effective sample toward the prior).
  HALF_LIFE: 1000, // days
  // Pace does drift (early-season games run faster), so tempo uses a decay.
  TEMPO_HALF_LIFE: 80, // days

  // Preseason prior: last season's final rating, regressed toward the mean,
  // worth PRIOR_W games of evidence.
  PRIOR_W: 4,
  PRIOR_REG: 0.9,
  TEMPO_PRIOR_W: 4,
  TEMPO_REG: 0.75,
  // Teams with < MIN_GAMES_D1 games last season (non-D1 opponents, new
  // programs) start far below average with a light prior.
  MIN_GAMES_D1: 10,
  NEW_O: -26,
  NEW_D: 26,
  NEW_W: 2,

  // Three-point luck: keep 70% of each game's actual 3P makes and replace the
  // rest with the league rate (3P% allowed is mostly noise game to game).
  LUCK3: 0.7,

  // Totals run hot at the extremes; pull the pair's combined efficiency 30%
  // toward the league mean (doesn't touch the margin).
  TOTAL_K: 0.7,
} as const;

// Game-to-game scatter around the projection, measured from the residuals of
// the walk-forward predictions (regulation games).
export const CBB_SIM_PARAMS = {
  EFF_SD: 13.3, // pts per 100 possessions, both D1 teams
  EFF_CORR: 0.18, // shared game environment (whistle, shooting night)
  POSS_SD: 4.1,
  EFF_SD_NEW: 14.5, // either team non-D1 / brand new
  EFF_CORR_NEW: 0,
  POSS_SD_NEW: 5.2,
  EARLY_MULT: 1.12, // either team has played < EARLY_GAMES games
  EARLY_GAMES: 8,
  OT_SD_SCALE: 0.6,
} as const;

// The market's spread and total are efficient: in the 2026-27 backtests the
// model's disagreement with the line carried little information. Cover/over
// chances therefore shrink the model's edge hard toward the line.
export const CBB_LINE_PARAMS = {
  EDGE_WEIGHT: 0.15,
  MARGIN_SD: 11.5,
  TOTAL_SD: 15.5,
} as const;
