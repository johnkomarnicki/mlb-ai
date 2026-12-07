// Tuned parameters for the NBA model. Team model tuned walk-forward on the
// 2023-24 and 2024-25 seasons; player props tuned on 2024-25. Tested untouched
// on 2025-26 and 2026-27 to date (docs/nba-model.md).

export const NBA_MODEL_VERSION = "nba-v1";

export const NBA_TEAM_PARAMS = {
  HCA: 2.25, // pts per 100 possessions, split across both sides (~2.3 pts of margin)
  HALF_LIFE: 200, // days, efficiency
  TEMPO_HALF_LIFE: 30, // days, pace
  PRIOR_W: 12, // games of evidence behind last season's rating
  PRIOR_REG: 0.8,
  TEMPO_PRIOR_W: 6,
  TEMPO_REG: 0.7,
  B2B: 1.5, // pts per 100 lost on the second night of a back-to-back
  LINEUP_K: 0.35, // pts per 100 per point of lineup value vs the team's usual
  TOTAL_K: 1.0,
} as const;

// Lineup value (who's playing): per-minute Game Score to date, blended with
// last season, shrunk toward a replacement level, in expected minutes.
export const NBA_LINEUP_PARAMS = {
  LG_GMSC_PER_MIN: 0.3833648167347934,
  REPL_SHARE: 0.55,
  K_PRIOR: 0.5,
  K_SHRINK: 250,
  K_MIN: 4,
  DEFAULT_MPG: 12,
} as const;

export const NBA_PROP_PARAMS = {
  MIN_HL: 6, // games, minutes EWMA
  MIN_K: 3,
  DEFAULT_MPG: 14,
  RATE_HL: 30, // games, per-minute rate EWMA
  RATE_K: 60, // minutes of league-average production in the shrink
  PRIOR_W: 0.15, // weight on last season's totals
  OPP_ALPHA: 1.0,
  OPP_K: 1500, // possessions
  PACE_ALPHA: 1.0,
  USAGE_BETA: { points: 0, rebounds: 0, assists: 0.2 },
  LEAGUE_PER_MIN: { points: 0.4723219160967303, rebounds: 0.1806942889137738, assists: 0.10821282148575236 },
  LEAGUE_ALLOWED_PER_POSS: { points: 1.1204204977367462, rebounds: 0.42866596394037676, assists: 0.25669237904929637 },
  // Negative-binomial dispersion (variance = mu + mu^2 / r), fit on 2024-25.
  DISPERSION: { points: 4.5215, rebounds: 13.1224, assists: 14.4701 },
  // Probabilities were a little overconfident at the extremes in testing.
  PROB_SHRINK: 0.85,
} as const;

export const NBA_SIM_PARAMS = {
  EFF_SD: 11.0, // pts per 100 possessions
  EFF_CORR: 0.17,
  POSS_SD: 3.9,
  OT_SD_SCALE: 0.6,
} as const;

// The market is efficient: cover/over chances shrink the model's disagreement.
export const NBA_LINE_PARAMS = { EDGE_WEIGHT: 0.15, MARGIN_SD: 13.5, TOTAL_SD: 18.5 } as const;

// Which player props get flagged as a value (no historical prop odds exist to
// backtest these thresholds; keep them strict).
export const NBA_PROP_VALUE_RULES = {
  MIN_PRICE: -150,
  MAX_PRICE: 150,
  MIN_EDGE: 0.06, // model at least 6 pts above the no-vig market
  MIN_MINUTES: 24,
  MIN_GAMES: 5,
} as const;

export type NbaStat = "points" | "rebounds" | "assists";
export const NBA_STATS: NbaStat[] = ["points", "rebounds", "assists"];
