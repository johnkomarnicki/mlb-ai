import { devigTwoWay, expectedValue } from "./market";

// Best-bet selection for one game: every moneyline, spread and total option
// is priced with a blend of the model and the no-vig market, and the single
// best one is recommended only if it clears the EV bar. Otherwise: no bet.
//
// Backtest (2025 wk3-18 + 2026 wk3-12, 385 games, closing lines; see
// docs/nfl-model.md): picking the best EV side with no restrictions lost
// money, almost entirely on long-shot moneylines (the classic
// favorite-longshot bias: long shots are overpriced, and long odds magnify
// any model error into a large-looking EV). Excluding moneylines longer than
// +250 and requiring EV >= 3% turned it positive in both seasons
// (+19% on 67 bets in 2025, +11% on 41 in 2026). Small samples: treat as a
// filter, not a guarantee.

export const BET_RULES = {
  MIN_EV: 0.03,
  ML_MAX_ODDS: 250, // long-shot moneylines are excluded; back that side on the spread
  ML_MODEL_WEIGHT: 0.25,
  SPREAD_MODEL_WEIGHT: 0.25,
  TOTAL_MODEL_WEIGHT: 0.25,
  DEFAULT_PRICE: -110,
};

export type BetType = "ml" | "spread" | "total";
export type BetSide = "home" | "away" | "over" | "under";

export type BetOption = {
  type: BetType;
  side: BetSide;
  team: string | null; // the team backed (null for totals)
  label: string; // "NE +8.5", "BUF ML", "Over 47.5"
  line: number | null; // spread from the backed team's view (betting notation) or the total
  odds: number;
  book: string | null;
  modelProb: number;
  marketProb: number; // no-vig
  blendedProb: number;
  ev: number;
  edge: number; // model - market
  eligible: boolean;
  note: string | null;
};

export type BetInputs = {
  homeTeam: string;
  awayTeam: string;
  modelHomeWin: number; // ties excluded
  projSpread: number; // model home margin
  marginStd: number;
  modelOverProb: number | null; // simulated, at the market total
  ml: { home: number | null; away: number | null; homeBook: string | null; awayBook: string | null; fairHome: number | null };
  spread: { line: number | null; homeOdds: number | null; awayOdds: number | null; homeBook: string | null; awayBook: string | null }; // line: + = home favored
  total: { line: number | null; overOdds: number | null; underOdds: number | null; overBook: string | null; underBook: string | null };
};

export function normalCdf(z: number): number {
  // Abramowitz-Stegun 7.1.26 erf approximation (|error| < 1.5e-7)
  const t = 1 / (1 + 0.3275911 * Math.abs(z / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

const fmtLine = (v: number) => (v > 0 ? `+${v}` : v === 0 ? "PK" : `${v}`);
const fmtOdds = (o: number) => (o > 0 ? `+${o}` : `${o}`);

function option(
  base: Omit<BetOption, "blendedProb" | "ev" | "edge" | "eligible" | "note">,
  weight: number,
  eligible = true,
  note: string | null = null
): BetOption {
  const blendedProb = weight * base.modelProb + (1 - weight) * base.marketProb;
  return {
    ...base,
    blendedProb: +blendedProb.toFixed(4),
    modelProb: +base.modelProb.toFixed(4),
    marketProb: +base.marketProb.toFixed(4),
    ev: +(expectedValue(blendedProb, base.odds) ?? -1).toFixed(4),
    edge: +(base.modelProb - base.marketProb).toFixed(4),
    eligible,
    note,
  };
}

export function buildBetOptions(i: BetInputs): BetOption[] {
  const R = BET_RULES;
  const out: BetOption[] = [];

  // Moneyline
  if (i.ml.home != null && i.ml.away != null) {
    const fairHome = i.ml.fairHome ?? devigTwoWay(i.ml.home, i.ml.away) ?? 0.5;
    for (const side of ["home", "away"] as const) {
      const odds = side === "home" ? i.ml.home : i.ml.away;
      const team = side === "home" ? i.homeTeam : i.awayTeam;
      const longShot = odds > R.ML_MAX_ODDS;
      out.push(
        option(
          {
            type: "ml",
            side,
            team,
            label: `${team} ML`,
            line: null,
            odds,
            book: side === "home" ? i.ml.homeBook : i.ml.awayBook,
            modelProb: side === "home" ? i.modelHomeWin : 1 - i.modelHomeWin,
            marketProb: side === "home" ? fairHome : 1 - fairHome,
          },
          R.ML_MODEL_WEIGHT,
          !longShot,
          longShot ? `Long shot (${fmtOdds(odds)}): backtested long-shot moneylines lost money, so back this side on the spread instead` : null
        )
      );
    }
  }

  // Spread (cover probability from the simulated margin, normal approximation)
  if (i.spread.line != null) {
    const homeOdds = i.spread.homeOdds ?? R.DEFAULT_PRICE;
    const awayOdds = i.spread.awayOdds ?? R.DEFAULT_PRICE;
    const sd = i.marginStd > 0 ? i.marginStd : 13.5;
    const homeCover = normalCdf((i.projSpread - i.spread.line) / sd);
    const fairHome = devigTwoWay(homeOdds, awayOdds) ?? 0.5;
    out.push(
      option(
        { type: "spread", side: "home", team: i.homeTeam, label: `${i.homeTeam} ${fmtLine(-i.spread.line)}`, line: -i.spread.line, odds: homeOdds, book: i.spread.homeBook, modelProb: homeCover, marketProb: fairHome },
        R.SPREAD_MODEL_WEIGHT
      ),
      option(
        { type: "spread", side: "away", team: i.awayTeam, label: `${i.awayTeam} ${fmtLine(i.spread.line)}`, line: i.spread.line, odds: awayOdds, book: i.spread.awayBook, modelProb: 1 - homeCover, marketProb: 1 - fairHome },
        R.SPREAD_MODEL_WEIGHT
      )
    );
  }

  // Total (over probability straight from the simulation at the market total)
  if (i.total.line != null && i.modelOverProb != null) {
    const overOdds = i.total.overOdds ?? R.DEFAULT_PRICE;
    const underOdds = i.total.underOdds ?? R.DEFAULT_PRICE;
    const fairOver = devigTwoWay(overOdds, underOdds) ?? 0.5;
    out.push(
      option(
        { type: "total", side: "over", team: null, label: `Over ${i.total.line}`, line: i.total.line, odds: overOdds, book: i.total.overBook, modelProb: i.modelOverProb, marketProb: fairOver },
        R.TOTAL_MODEL_WEIGHT
      ),
      option(
        { type: "total", side: "under", team: null, label: `Under ${i.total.line}`, line: i.total.line, odds: underOdds, book: i.total.underBook, modelProb: 1 - i.modelOverProb, marketProb: 1 - fairOver },
        R.TOTAL_MODEL_WEIGHT
      )
    );
  }

  return out.sort((a, b) => b.ev - a.ev);
}

/** The recommended bet: the highest-EV eligible option that clears MIN_EV, else null (no bet). */
export function pickBestBet(options: BetOption[]): BetOption | null {
  const best = options.filter((o) => o.eligible).sort((a, b) => b.ev - a.ev)[0];
  return best && best.ev >= BET_RULES.MIN_EV ? best : null;
}

/** Grades a settled bet. Returns null if the inputs are missing. */
export function settleBet(
  bet: { type: string; side: string; line: number | null },
  homeScore: number,
  awayScore: number
): "win" | "loss" | "push" | null {
  const margin = homeScore - awayScore;
  if (bet.type === "ml") {
    if (margin === 0) return "push";
    return (margin > 0) === (bet.side === "home") ? "win" : "loss";
  }
  if (bet.type === "spread" && bet.line != null) {
    // line is from the backed team's view: team margin + line > 0 covers
    const teamMargin = bet.side === "home" ? margin : -margin;
    const result = teamMargin + bet.line;
    return result === 0 ? "push" : result > 0 ? "win" : "loss";
  }
  if (bet.type === "total" && bet.line != null) {
    const diff = homeScore + awayScore - bet.line;
    if (diff === 0) return "push";
    return (diff > 0) === (bet.side === "over") ? "win" : "loss";
  }
  return null;
}
