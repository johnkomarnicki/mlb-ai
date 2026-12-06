import type { NflScheduleGame, NflInjury, NflSnap } from "./data";
import { normalizeName } from "./data";
import type { LeagueAverages, TeamRating, QbRating } from "./teamRatings";
import { replacementQbEpa } from "./teamRatings";
import type { DriveProbs } from "./simulation";
import type { PlayerUsage } from "./playerUsage";
import { NFL_TEAMS, STADIUMS, tzShift } from "./teams";

// Turns two team ratings plus every situational variable we have into the
// per-drive probabilities the simulation consumes. All adjustments are made
// in points per game for readability, then converted to points per drive.
// Each one is also returned as a human-readable factor for the UI.

export const GAME_PARAMS = {
  HOME_FIELD_PTS: 1.6, // total home-field swing (half added to home, half removed from away)
  DENVER_ALTITUDE_PTS: 0.6,
  REST_PTS_PER_DAY: 0.12,
  REST_CAP: [-0.5, 0.9] as [number, number],
  TZ_PTS_PER_HOUR: 0.15,
  BODY_CLOCK_EARLY_PTS: 0.5, // west-coast team in a 1pm ET kickoff
  DIVISION_SHRINK: 0.08,
  WIND_THRESHOLD: 12,
  WIND_PCT_PER_MPH: 0.011,
  WIND_CAP: 0.15,
  COLD_THRESHOLD: 32,
  COLD_PCT_PER_DEG: 0.004,
  COLD_CAP: 0.08,
  PRECIP_PCT: 0.05,
  DOME_PCT: 0.025,
  INJURY_CAP_PTS: 3.5,
  QB_CHANGE_CAP_PPD: 0.7,
  PPD_SCALE: 0.965, // global scoring calibration (backtest 2025-26: removes +1.6 pt totals bias)
  STRENGTH_SCALE: 1.0, // shrinks rating gaps if the sim is overconfident
};

export type GameWeather = {
  tempF: number | null;
  windMph: number | null;
  precipProb: number | null; // 0-1
  description: string | null;
  indoor: boolean;
  source: "forecast" | "schedule" | "dome" | "none";
};

export type Factor = { team: string | null; label: string; points: number | null; detail?: string };

export type GameModelResult = {
  home: { drive: DriveProbs; rushTdProb: number; expectedPpd: number };
  away: { drive: DriveProbs; rushTdProb: number; expectedPpd: number };
  drivesPerTeam: number;
  factors: Factor[];
  homeAdjPts: number;
  awayAdjPts: number;
  qb: { home: QbInfo; away: QbInfo };
  injuryImpact: { home: { off: number; def: number }; away: { off: number; def: number } };
};

type QbInfo = { starterId: string | null; starterName: string | null; primaryId: string | null; changed: boolean; ppdDelta: number; starterEpa: number | null };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const logit = (p: number) => Math.log(p / (1 - p));
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

// Odds-ratio ("log5") combination of an offense rate and a defense rate
// relative to the league rate.
export function log5(off: number, def: number, lg: number): number {
  const o = clamp(off, 0.01, 0.99), d = clamp(def, 0.01, 0.99), l = clamp(lg, 0.01, 0.99);
  return sigmoid(logit(o) + logit(d) - logit(l));
}

// Impact (points/game) of a missing full-time player by position.
const POSITION_VALUE: Record<string, { side: "off" | "def"; pts: number }> = {
  RB: { side: "off", pts: 0.35 }, FB: { side: "off", pts: 0.1 },
  WR: { side: "off", pts: 0.6 }, TE: { side: "off", pts: 0.4 },
  T: { side: "off", pts: 0.45 }, OT: { side: "off", pts: 0.45 }, G: { side: "off", pts: 0.3 },
  OG: { side: "off", pts: 0.3 }, C: { side: "off", pts: 0.35 }, OL: { side: "off", pts: 0.35 },
  DE: { side: "def", pts: 0.4 }, EDGE: { side: "def", pts: 0.45 }, DT: { side: "def", pts: 0.3 },
  NT: { side: "def", pts: 0.25 }, DL: { side: "def", pts: 0.3 }, OLB: { side: "def", pts: 0.35 },
  LB: { side: "def", pts: 0.25 }, ILB: { side: "def", pts: 0.25 }, MLB: { side: "def", pts: 0.25 },
  CB: { side: "def", pts: 0.45 }, DB: { side: "def", pts: 0.3 }, S: { side: "def", pts: 0.3 },
  FS: { side: "def", pts: 0.3 }, SS: { side: "def", pts: 0.3 },
  K: { side: "off", pts: 0.35 }, P: { side: "def", pts: 0.15 },
};
const OUT_PROB: Record<string, number> = { Out: 1, Doubtful: 0.85, Questionable: 0.25 };

export function teamInjuryImpact(
  team: string,
  injuries: NflInjury[],
  snaps: NflSnap[],
  usage: PlayerUsage[]
): { off: number; def: number; notes: Factor[] } {
  // Recent role: average of the player's last 3 snap shares.
  const recent = new Map<string, number[]>();
  for (const s of [...snaps].filter((s) => s.team === team).sort((a, b) => b.week - a.week)) {
    const key = normalizeName(s.player);
    const list = recent.get(key) ?? [];
    if (list.length < 3) list.push(Math.max(s.offensePct, s.defensePct));
    recent.set(key, list);
  }
  const usageById = new Map(usage.map((u) => [u.playerId, u]));
  let off = 0, def = 0;
  const notes: Factor[] = [];
  for (const inj of injuries) {
    if (inj.team !== team || !inj.status || OUT_PROB[inj.status] == null || inj.position === "QB") continue;
    const pv = POSITION_VALUE[inj.position];
    if (!pv) continue;
    const snapsList = recent.get(normalizeName(inj.name));
    if (!snapsList?.length) continue;
    const snapPct = snapsList.reduce((s, v) => s + v, 0) / snapsList.length;
    if (snapPct < 0.25) continue;
    let pts = pv.pts * snapPct;
    const u = usageById.get(inj.playerId);
    if (u && (inj.position === "WR" || inj.position === "TE")) pts = Math.max(pts * 0.5, 2.4 * u.targetShare);
    if (u && inj.position === "RB") pts = Math.max(pts * 0.5, 1.0 * u.carryShare + 1.2 * u.targetShare);
    pts *= OUT_PROB[inj.status]!;
    if (pv.side === "off") off += pts;
    else def += pts;
    if (pts >= 0.15) {
      notes.push({ team, label: `${inj.name} (${inj.position}) ${inj.status}`, points: -+pts.toFixed(2), detail: inj.injury ?? undefined });
    }
  }
  const cap = GAME_PARAMS.INJURY_CAP_PTS;
  return { off: Math.min(off, cap), def: Math.min(def, cap), notes };
}

function qbAdjustment(
  team: string,
  starterId: string | null,
  starterName: string | null,
  rating: TeamRating,
  qbs: Map<string, QbRating>,
  league: LeagueAverages
): QbInfo {
  const primaryId = rating.primaryQbId;
  const starter = starterId ? qbs.get(starterId) : undefined;
  if (!starterId || !primaryId || starterId === primaryId) {
    return { starterId, starterName, primaryId, changed: false, ppdDelta: 0, starterEpa: starter?.shrunkEpa ?? null };
  }
  const primary = qbs.get(primaryId);
  const starterEpa = starter?.shrunkEpa ?? replacementQbEpa(league);
  const primaryEpa = primary?.shrunkEpa ?? league.dropbackEpa;
  const delta = clamp((starterEpa - primaryEpa) * rating.dropbacksPerDrive, -GAME_PARAMS.QB_CHANGE_CAP_PPD, GAME_PARAMS.QB_CHANGE_CAP_PPD);
  return { starterId, starterName, primaryId, changed: true, ppdDelta: delta, starterEpa };
}

export function modelGame(opts: {
  game: NflScheduleGame;
  home: TeamRating;
  away: TeamRating;
  league: LeagueAverages;
  qbs: Map<string, QbRating>;
  weather: GameWeather;
  injuries: NflInjury[];
  snaps: NflSnap[];
  homeUsage: PlayerUsage[];
  awayUsage: PlayerUsage[];
}): GameModelResult {
  const G = GAME_PARAMS;
  const { game, home, away, league, qbs, weather } = opts;
  const factors: Factor[] = [];
  let homePts = 0, awayPts = 0; // situational adjustments, points/game for each offense

  // Home field
  if (game.location !== "Neutral") {
    homePts += G.HOME_FIELD_PTS / 2;
    awayPts -= G.HOME_FIELD_PTS / 2;
    factors.push({ team: game.homeTeam, label: "Home field", points: G.HOME_FIELD_PTS });
    if (game.homeTeam === "DEN" && game.stadiumId === "DEN00") {
      homePts += G.DENVER_ALTITUDE_PTS / 2;
      awayPts -= G.DENVER_ALTITUDE_PTS / 2;
      factors.push({ team: "DEN", label: "Mile-high altitude", points: G.DENVER_ALTITUDE_PTS });
    }
  } else {
    factors.push({ team: null, label: "Neutral site", points: 0 });
  }

  // Rest (bye weeks, short weeks)
  const restAdj = (rest: number | null) =>
    rest == null ? 0 : clamp((rest - 7) * G.REST_PTS_PER_DAY, G.REST_CAP[0], G.REST_CAP[1]);
  const hr = restAdj(game.homeRest), ar = restAdj(game.awayRest);
  homePts += hr / 2; awayPts -= hr / 2;
  awayPts += ar / 2; homePts -= ar / 2;
  if (game.homeRest != null && game.awayRest != null && game.homeRest !== game.awayRest) {
    const better = game.homeRest > game.awayRest ? game.homeTeam : game.awayTeam;
    factors.push({ team: better, label: `Rest edge (${game.homeRest} vs ${game.awayRest} days, home vs away)`, points: +Math.abs(hr - ar).toFixed(2) });
  }

  // Travel / time zones / body clock
  const stadium = game.stadiumId ? STADIUMS[game.stadiumId] : undefined;
  const venueTz = stadium?.tz ?? (game.location === "Neutral" ? null : NFL_TEAMS[game.homeTeam]?.tz ?? null);
  if (venueTz) {
    for (const [team, isHome] of [[game.awayTeam, false], [game.homeTeam, true]] as [string, boolean][]) {
      const shift = tzShift(team, venueTz);
      let pen = Math.abs(shift) * G.TZ_PTS_PER_HOUR;
      const kickHour = game.gametime ? Number(game.gametime.split(":")[0]) : null;
      if (shift >= 2 && kickHour != null && kickHour < 14) pen += G.BODY_CLOCK_EARLY_PTS;
      if (pen > 0.01) {
        if (isHome) { homePts -= pen / 2; awayPts += pen / 2; } else { awayPts -= pen / 2; homePts += pen / 2; }
        factors.push({
          team,
          label: `Travel: ${Math.abs(shift)} time zone${Math.abs(shift) === 1 ? "" : "s"}${shift >= 2 && kickHour != null && kickHour < 14 ? ", early body-clock kickoff" : ""}`,
          points: -+pen.toFixed(2),
        });
      }
    }
  }

  // QB changes vs the QB the team's recent ratings were built with
  const homeQb = qbAdjustment(game.homeTeam, game.homeQbId, game.homeQbName, home, qbs, league);
  const awayQb = qbAdjustment(game.awayTeam, game.awayQbId, game.awayQbName, away, qbs, league);
  for (const [qb, team] of [[homeQb, game.homeTeam], [awayQb, game.awayTeam]] as [QbInfo, string][]) {
    if (qb.changed) {
      factors.push({
        team,
        label: `QB change: ${qb.starterName ?? "unknown"} starting`,
        points: +(qb.ppdDelta * league.drivesPerGame).toFixed(2),
        detail: `Starter EPA/dropback ${qb.starterEpa?.toFixed(3) ?? "n/a"} (shrunk)`,
      });
    }
  }

  // Injuries (non-QB) weighted by position value and recent snap share
  const hInj = teamInjuryImpact(game.homeTeam, opts.injuries, opts.snaps, opts.homeUsage);
  const aInj = teamInjuryImpact(game.awayTeam, opts.injuries, opts.snaps, opts.awayUsage);
  homePts += -hInj.off + aInj.def;
  awayPts += -aInj.off + hInj.def;
  factors.push(...hInj.notes, ...aInj.notes);

  // Matchup PPD from ratings
  const drivesPerTeam = (home.drivesPerGame + away.drivesPerGame) / 2;
  const S = G.STRENGTH_SCALE;
  let homePpd = (league.ppd + S * (home.offStrength + away.defStrength) + homeQb.ppdDelta + homePts / drivesPerTeam) * G.PPD_SCALE;
  let awayPpd = (league.ppd + S * (away.offStrength + home.defStrength) + awayQb.ppdDelta + awayPts / drivesPerTeam) * G.PPD_SCALE;

  // Divisional familiarity compresses margins.
  if (game.divGame) {
    const mid = (homePpd + awayPpd) / 2;
    homePpd = mid + (homePpd - mid) * (1 - G.DIVISION_SHRINK);
    awayPpd = mid + (awayPpd - mid) * (1 - G.DIVISION_SHRINK);
    factors.push({ team: null, label: "Division game (margins compressed)", points: null });
  }

  // Weather / roof → multiplicative scoring environment (pass-heavy teams hit harder by wind)
  let envHome = 1, envAway = 1;
  if (weather.indoor) {
    envHome = envAway = 1 + G.DOME_PCT;
    factors.push({ team: null, label: "Indoors (no weather, faster track)", points: null });
  } else {
    if (weather.windMph != null && weather.windMph > G.WIND_THRESHOLD) {
      const base = Math.min(G.WIND_CAP, (weather.windMph - G.WIND_THRESHOLD) * G.WIND_PCT_PER_MPH);
      envHome *= 1 - base * (0.6 + 0.8 * home.passRate);
      envAway *= 1 - base * (0.6 + 0.8 * away.passRate);
      factors.push({ team: null, label: `Wind ${Math.round(weather.windMph)} mph`, points: null, detail: `Scoring −${Math.round(base * 100)}% (more for pass-heavy offenses)` });
    }
    if (weather.tempF != null && weather.tempF < G.COLD_THRESHOLD) {
      const c = Math.min(G.COLD_CAP, (G.COLD_THRESHOLD - weather.tempF) * G.COLD_PCT_PER_DEG);
      envHome *= 1 - c; envAway *= 1 - c;
      factors.push({ team: null, label: `Cold: ${Math.round(weather.tempF)}°F`, points: null });
    }
    if (weather.precipProb != null && weather.precipProb >= 0.5) {
      envHome *= 1 - G.PRECIP_PCT; envAway *= 1 - G.PRECIP_PCT;
      factors.push({ team: null, label: `Precipitation likely (${Math.round(weather.precipProb * 100)}%)`, points: null, detail: weather.description ?? undefined });
    }
  }
  homePpd = Math.max(0.6, homePpd * envHome);
  awayPpd = Math.max(0.6, awayPpd * envAway);

  const toDrive = (off: TeamRating, def: TeamRating, ppd: number): { drive: DriveProbs; rushTdProb: number } => {
    const tdShare = log5(off.offTdScoreShare, def.defTdScoreShare, league.tdScoreShare);
    const ptsPerScore = tdShare * 6.97 + (1 - tdShare) * 3;
    const toRate = log5(off.offToPerDrive, def.defToPerDrive, league.toPerDrive);
    const oppTd = clamp(league.oppTdPerDrive * (toRate / league.toPerDrive), 0.005, 0.06);
    // Opponent return TDs are already in the league PPD baseline only as a
    // cost to the other side, so solve for scoring rate from this team's PPD.
    const pScore = clamp(ppd / ptsPerScore, 0.12, 0.7);
    const rushTdProb = log5(off.offRushTdFrac, def.defRushTdFrac, league.rushTdFrac);
    return {
      drive: { td: pScore * tdShare, fg: pScore * (1 - tdShare), oppTd, safety: 0.002 },
      rushTdProb,
    };
  };

  const h = toDrive(home, away, homePpd);
  const a = toDrive(away, home, awayPpd);

  // Pre-game script: favorites lean on the run for TDs, dogs throw.
  const ppdGap = homePpd - awayPpd;
  h.rushTdProb = clamp(h.rushTdProb + ppdGap * 0.05, 0.15, 0.75);
  a.rushTdProb = clamp(a.rushTdProb - ppdGap * 0.05, 0.15, 0.75);

  return {
    home: { ...h, expectedPpd: homePpd },
    away: { ...a, expectedPpd: awayPpd },
    drivesPerTeam,
    factors,
    homeAdjPts: homePts,
    awayAdjPts: awayPts,
    qb: { home: homeQb, away: awayQb },
    injuryImpact: { home: { off: hInj.off, def: hInj.def }, away: { off: aInj.off, def: aInj.def } },
  };
}
