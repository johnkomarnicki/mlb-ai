// FIP constant calibrated to roughly center MLB-average FIP around 4.00.
// Drifts slightly year-over-year (3.10–3.20); fixed value is close enough
// for ranking purposes since we only compare pitchers against each other.
const FIP_CONSTANT = 3.15;

// FIP = ((13*HR + 3*BB - 2*K) / IP) + constant.
// Strips defense and luck out of ERA — far more predictive of future
// pitching performance over small samples than ERA itself.
export function computeFIP(
  hr: number,
  bb: number,
  k: number,
  ip: number
): number | null {
  if (!ip || ip <= 0) return null;
  const fip = (13 * hr + 3 * bb - 2 * k) / ip + FIP_CONSTANT;
  return +fip.toFixed(2);
}

// American moneyline → implied win probability (decimal, 0–1).
// Negative odds (favorite): |odds| / (|odds| + 100)
// Positive odds (underdog): 100 / (odds + 100)
export function impliedProbability(americanOdds: number | null | undefined): number | null {
  if (americanOdds == null || isNaN(americanOdds)) return null;
  if (americanOdds < 0) return +(Math.abs(americanOdds) / (Math.abs(americanOdds) + 100)).toFixed(4);
  return +(100 / (americanOdds + 100)).toFixed(4);
}

// Exponentially weighted mean — most recent value gets weight 1,
// previous gets `decay`, then decay^2, etc. Numerically stable for our window sizes.
// Default decay 0.85 ≈ half-weight at game ~4 back, ~12% at game 14.
export function exponentialMean(
  values: number[],
  decay = 0.85
): number | null {
  const clean = values.filter((v) => typeof v === "number" && !isNaN(v));
  if (clean.length === 0) return null;
  let weightedSum = 0;
  let weightTotal = 0;
  for (let i = 0; i < clean.length; i++) {
    const w = Math.pow(decay, i);
    weightedSum += clean[i] * w;
    weightTotal += w;
  }
  return +(weightedSum / weightTotal).toFixed(3);
}
