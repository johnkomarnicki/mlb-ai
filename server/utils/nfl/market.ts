// Odds math shared by the NFL moneyline and touchdown models. Names are
// prefixed/distinct from mlbStatsHelpers so Nitro's auto-import scan doesn't
// see duplicate exports.

export function americanToProb(odds: number | null | undefined): number | null {
  if (odds == null || !Number.isFinite(odds) || odds === 0) return null;
  return odds < 0 ? -odds / (-odds + 100) : 100 / (odds + 100);
}

export function americanToDecimal(odds: number | null | undefined): number | null {
  if (odds == null || !Number.isFinite(odds) || odds === 0) return null;
  return odds < 0 ? 1 + 100 / -odds : 1 + odds / 100;
}

export function probToAmerican(p: number | null | undefined): number | null {
  if (p == null || !Number.isFinite(p) || p <= 0 || p >= 1) return null;
  return p >= 0.5 ? Math.round((-100 * p) / (1 - p)) : Math.round((100 * (1 - p)) / p);
}

// Two-way de-vig (multiplicative). Returns the fair probability of side A.
export function devigTwoWay(oddsA: number | null, oddsB: number | null): number | null {
  const a = americanToProb(oddsA);
  const b = americanToProb(oddsB);
  if (a == null || b == null) return null;
  return a / (a + b);
}

// One-sided prop markets (anytime TD usually only posts "Yes") carry roughly
// 5-10% hold on the Yes side, more on longshots. This removes a hold that
// scales with the price: ~6% on favorites, up to ~12% on long shots.
export function devigOneSided(odds: number | null): number | null {
  const p = americanToProb(odds);
  if (p == null) return null;
  const hold = 0.06 + 0.06 * Math.max(0, Math.min(1, (0.5 - p) / 0.4));
  return p / (1 + hold);
}

export function expectedValue(prob: number, americanOdds: number | null): number | null {
  const dec = americanToDecimal(americanOdds);
  if (dec == null) return null;
  return prob * dec - 1;
}

// Quarter-Kelly stake as a fraction of bankroll (0 when there's no edge).
export function kellyFraction(prob: number, americanOdds: number | null, multiplier = 0.25): number | null {
  const dec = americanToDecimal(americanOdds);
  if (dec == null) return null;
  const b = dec - 1;
  const f = (b * prob - (1 - prob)) / b;
  return Math.max(0, +(f * multiplier).toFixed(4));
}

export function median(values: number[]): number | null {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

// 0-10 bet grade. Driven by expected value at the best available price, with
// edge vs the no-vig market as a secondary signal and a confidence multiplier
// (0-1) for sample size / injury uncertainty. Same scale as the MLB
// simulation grade so the UI can treat both the same way.
export function betGrade(ev: number | null, edge: number | null, confidence = 1): number | null {
  if (ev == null || edge == null) return null;
  // EV bands: <=0 → 0-3, 0-3% → 3-5, 3-7% → 5-7.5, 7-15% → 7.5-9, 15%+ → 9-10
  const bands = [
    { max: 0, lo: 0, hi: 3 },
    { max: 0.03, lo: 3, hi: 5 },
    { max: 0.07, lo: 5, hi: 7.5 },
    { max: 0.15, lo: 7.5, hi: 9 },
    { max: 0.3, lo: 9, hi: 10 },
  ];
  let grade: number;
  if (ev <= 0) {
    grade = Math.max(0, 3 + ev * 15); // -20% EV → 0
  } else {
    let prev = 0;
    grade = 10;
    for (const band of bands.slice(1)) {
      if (ev <= band.max) {
        grade = band.lo + ((ev - prev) / (band.max - prev)) * (band.hi - band.lo);
        break;
      }
      prev = band.max;
    }
  }
  // Small bonus for large probability edges (they're more robust to vig error).
  grade += Math.max(-0.5, Math.min(0.5, edge * 5));
  grade *= 0.25 + 0.75 * Math.max(0, Math.min(1, confidence));
  return +Math.max(0, Math.min(10, grade)).toFixed(2);
}
