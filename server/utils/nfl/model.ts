import type { NflScheduleGame, NflPlay, NflPlayerWeek, NflInjury, NflSnap, NflTeamWeek } from "./data";
import { normalizeName } from "./data";
import { computeTeamRatings, priorStrengths, priorQbBaselines, DEFAULT_LEAGUE, type TeamRating, type LeagueAverages } from "./teamRatings";
import { computePlayerUsage, computeOppPositionFactors, fitXtdTable, matchupShares, type PlayerUsage } from "./playerUsage";
import { modelGame, type Factor, type GameWeather } from "./gameModel";
import { simulateNflGame } from "./simulation";
import { scheduleWeather } from "./weather";
import { devigTwoWay, expectedValue, kellyFraction, betGrade, probToAmerican } from "./market";
import type { NflGameOdds, NflTdOdds } from "./oddsApi";
import { buildBetOptions, pickBestBet, type BetOption } from "./bets";

// Pure weekly pipeline: data in → game + player predictions out. No Nuxt or
// Supabase dependencies, so the backtest can run it offline.

export const MODEL_VERSION = "nfl-v2"; // v2: best bet across ML/spread/total, long-shot ML excluded

// Backtest (2025 wk3-18 + 2026 wk3-12, 385 games, closing lines): the model
// alone had log loss 0.635 vs the closing market's 0.6115; best blends were
// 0.0-0.4 model weight depending on season. NFL sides are sharp, so the ML
// blend leans on the market and only big disagreements produce +EV grades.
// TD props have no historical odds to test against; the model itself was
// well calibrated (log loss 0.49 vs 0.53 for a TD-rate baseline).
export const BLEND_PARAMS = {
  ML_MODEL_WEIGHT: 0.25, // blended = w*model + (1-w)*market
  TD_MODEL_WEIGHT: 0.6,
  // Pull each team's expected points this far toward the sportsbook's implied
  // team total ((total ± spread) / 2) before simulating. 0 = off. Set from the
  // backtest (docs/nfl-model.md).
  TEAM_TOTAL_WEIGHT: 0.75, // backtest: TD log loss 0.4862→0.4851 (2025), 0.5012→0.4980 (2026)
};

/** How many players per game keep their per-simulation TD bits (parlay odds). */
export const PARLAY_PLAYERS_PER_GAME = 16;

export const GUARDRAILS = {
  ML_GAP_START: 0.08, // model vs no-vig market win prob gap where confidence starts dropping
  ML_GAP_SPAN: 0.15, // ...reaching the floor at 23 pts of disagreement
  ML_GAP_FLOOR: 0.25,
  LONGSHOT_ODDS: 300, // +300 or longer
  LONGSHOT_CONF: 0.6,
  TD_LONGSHOT_ODDS: 600,
  TD_LONGSHOT_CONF: 0.7,
};

// Which anytime-TD props can be graded as a value. Two lessons so far:
// long shots dominated an EV-sorted list (on a +800 prop, a few points of
// normal model error look like a huge EV), and the mid-tier props that
// cleared a looser bar weren't the players worth targeting. So a grade now
// needs a top-end role (35%+, the lead back or the main red-zone target) at a
// reasonable price where the model is at least level with the no-vig market.
// Everyone else still shows probability, fair odds and the market price,
// ungraded. (No historical prop odds exist to backtest prices; the TD model is
// well calibrated in the higher buckets, 31-69% actual across 25%+ ratings.)
// Mirrored in app/utils/nfl.ts (TD_VALUE) and the iOS app (TdValueRules).
export const TD_VALUE_RULES = {
  MIN_ODDS: -200, // no heavy juice
  MAX_ODDS: 250, // +250 or shorter
  MIN_MODEL_PROB: 0.35, // a top-end scoring role
  MIN_EDGE: 0, // model at or above the no-vig market
};

export type NflWeekData = {
  season: number;
  week: number; // nflverse week (REG 1-18, POST 19-22)
  schedule: NflScheduleGame[];
  plays: NflPlay[]; // current season, any week (filtered here)
  xtdPlays?: NflPlay[]; // extra plays for fitting the xTD table (e.g. prior season)
  priorTeamWeeks: NflTeamWeek[]; // prior season
  playerWeeks: NflPlayerWeek[]; // current season
  priorPlayerWeeks?: NflPlayerWeek[]; // prior season (QB baselines)
  injuries: NflInjury[]; // current season
  snaps: NflSnap[]; // current season
};

export type NflGamePrediction = {
  gameId: string;
  season: number;
  week: number;
  gameday: string;
  gametime: string | null;
  homeTeam: string;
  awayTeam: string;
  homeQb: string | null;
  awayQb: string | null;
  stadium: string | null;
  winProbHome: number;
  tieProb: number;
  projHomeScore: number;
  projAwayScore: number;
  projSpread: number; // home margin
  projTotal: number;
  marginStd: number;
  marketHomeProb: number | null;
  marketSpread: number | null; // + = home favored
  marketTotal: number | null;
  blendedHomeProb: number;
  homeCoverProb: number | null;
  overProb: number | null;
  homeMl: number | null;
  awayMl: number | null;
  homeMlBook: string | null;
  awayMlBook: string | null;
  pickTeam: string;
  pickIsHome: boolean;
  pickModelProb: number;
  pickBlendedProb: number;
  pickMarketProb: number | null;
  pickOdds: number | null;
  pickBook: string | null;
  pickFairOdds: number | null;
  edge: number | null; // moneyline value side (pick*)
  ev: number | null; // moneyline value side (pick*)
  projectedWinner: string;
  projectedWinnerProb: number;
  homeSpreadOdds: number | null;
  awaySpreadOdds: number | null;
  overOdds: number | null;
  underOdds: number | null;
  betOptions: BetOption[];
  bestBetType: BetOption["type"] | null; // null = no bet
  bestBetSide: BetOption["side"] | null;
  bestBetLabel: string | null;
  bestBetLine: number | null;
  bestBetOdds: number | null;
  bestBetBook: string | null;
  bestBetModelProb: number | null;
  bestBetMarketProb: number | null;
  bestBetEv: number | null;
  bestBetEdge: number | null;
  kelly: number | null; // best bet
  grade: number | null; // best bet (null when no bet)
  confidence: number;
  homeRating: RatingSnapshot;
  awayRating: RatingSnapshot;
  factors: Factor[];
  topScores: { score: string; pct: number }[];
  marginBuckets: { margin: number; pct: number }[];
  teamTds: unknown;
  weather: GameWeather;
  driveProbs: unknown;
  /** Per-simulation TD flags for the likeliest scorers, for parlay odds:
   * bits = base64 of one bit per simulated game; scale = conditional-on-active
   * anytime ÷ raw simulated anytime (joint odds are multiplied by each leg's scale). */
  tdSims: { n: number; players: { playerId: string; name: string; team: string; scale: number; bits: string }[] } | null;
  /** Market-anchored team scoring when TEAM_TOTAL_WEIGHT > 0. */
  teamTotalAnchor: { homeTarget: number; awayTarget: number; homeModel: number; awayModel: number } | null;
  modelVersion: string;
};

export type RatingSnapshot = Pick<
  TeamRating,
  | "games" | "offEpa" | "defEpa" | "offPassEpa" | "offRushEpa" | "defPassEpa" | "defRushEpa"
  | "offSuccess" | "defSuccess" | "offExplosive" | "defExplosive" | "offSackRate" | "defSackRate"
  | "offProe" | "passRate" | "offTdPerDrive" | "defTdPerDrive" | "offRzTdPct" | "defRzTdPct"
  | "offToPerDrive" | "defToPerDrive" | "offThirdDownPct" | "defThirdDownPct" | "drivesPerGame"
  | "offStrength" | "defStrength"
> & { netPtsPerGame: number };

export type NflTdPrediction = {
  gameId: string;
  season: number;
  week: number;
  playerId: string;
  playerName: string;
  team: string;
  opponent: string;
  position: string;
  headshot: string | null;
  anytimeProb: number;
  twoPlusProb: number;
  expectedTds: number;
  expRushTds: number;
  expRecTds: number;
  rushShare: number;
  recShare: number;
  usage: Record<string, number | null>;
  injuryStatus: string | null;
  availability: number;
  playProb: number;
  fairOdds: number | null;
  marketOdds: number | null;
  marketBook: string | null;
  marketFairProb: number | null;
  blendedProb: number;
  edge: number | null;
  ev: number | null;
  kelly: number | null;
  grade: number | null;
  confidence: number;
  factors: string[];
  modelVersion: string;
};

function snapshot(r: TeamRating): RatingSnapshot {
  return {
    games: r.games, offEpa: r.offEpa, defEpa: r.defEpa, offPassEpa: r.offPassEpa, offRushEpa: r.offRushEpa,
    defPassEpa: r.defPassEpa, defRushEpa: r.defRushEpa, offSuccess: r.offSuccess, defSuccess: r.defSuccess,
    offExplosive: r.offExplosive, defExplosive: r.defExplosive, offSackRate: r.offSackRate, defSackRate: r.defSackRate,
    offProe: r.offProe, passRate: r.passRate, offTdPerDrive: r.offTdPerDrive, defTdPerDrive: r.defTdPerDrive,
    offRzTdPct: r.offRzTdPct, defRzTdPct: r.defRzTdPct, offToPerDrive: r.offToPerDrive, defToPerDrive: r.defToPerDrive,
    offThirdDownPct: r.offThirdDownPct, defThirdDownPct: r.defThirdDownPct, drivesPerGame: r.drivesPerGame,
    offStrength: r.offStrength, defStrength: r.defStrength,
    netPtsPerGame: (r.offStrength - r.defStrength) * r.drivesPerGame,
  };
}

export type WeekModelState = {
  ratings: Map<string, TeamRating>;
  league: LeagueAverages;
  usage: Map<string, PlayerUsage[]>;
};

export async function runNflWeek(
  data: NflWeekData,
  opts: {
    gameOdds?: NflGameOdds[];
    tdOdds?: NflTdOdds[];
    weatherFor?: (g: NflScheduleGame) => Promise<GameWeather>;
    iterations?: number;
    gameIds?: string[];
  } = {}
): Promise<{ games: NflGamePrediction[]; players: NflTdPrediction[]; state: WeekModelState }> {
  const { season, week } = data;
  const before = <T extends { season: number; week: number }>(x: T) => x.season === season && x.week < week;
  const plays = data.plays.filter(before);
  const playerWeeks = data.playerWeeks.filter(before);
  const snaps = data.snaps.filter(before);
  const injuries = data.injuries.filter((i) => i.season === season && i.week === week);

  const priorLeague = DEFAULT_LEAGUE;
  const prior = data.priorTeamWeeks.length ? priorStrengths(data.priorTeamWeeks, priorLeague) : null;
  const priorQbs = data.priorPlayerWeeks?.length ? priorQbBaselines(data.priorPlayerWeeks) : undefined;
  const { ratings, league, qbs } = computeTeamRatings(plays, prior, priorLeague, priorQbs);

  const xtd = fitXtdTable([...(data.xtdPlays ?? []), ...plays]);
  const usage = computePlayerUsage({ plays, weeks: playerWeeks, injuries, snaps, xtd });
  const oppPos = computeOppPositionFactors(playerWeeks);

  const slate = data.schedule.filter(
    (g) => g.season === season && g.week === week && (!opts.gameIds || opts.gameIds.includes(g.gameId))
  );

  const oddsByMatch = new Map((opts.gameOdds ?? []).map((o) => [`${o.awayTeam}@${o.homeTeam}`, o]));
  const tdOddsByEvent = new Map<string, Map<string, NflTdOdds>>();
  for (const o of opts.tdOdds ?? []) {
    const m = tdOddsByEvent.get(o.eventId) ?? new Map();
    m.set(o.playerKey, o);
    tdOddsByEvent.set(o.eventId, m);
  }

  const games: NflGamePrediction[] = [];
  const players: NflTdPrediction[] = [];
  const W = BLEND_PARAMS.ML_MODEL_WEIGHT;
  const TW = BLEND_PARAMS.TD_MODEL_WEIGHT;

  for (const game of slate) {
    const home = ratings.get(game.homeTeam);
    const away = ratings.get(game.awayTeam);
    if (!home || !away) continue;
    const homeUsage = usage.get(game.homeTeam) ?? [];
    const awayUsage = usage.get(game.awayTeam) ?? [];
    const weather = opts.weatherFor ? await opts.weatherFor(game) : scheduleWeather(game);

    const gm = modelGame({ game, home, away, league, qbs, weather, injuries, snaps, homeUsage, awayUsage });
    const homeShares = matchupShares(homeUsage, oppPos.get(game.awayTeam));
    const awayShares = matchupShares(awayUsage, oppPos.get(game.homeTeam));

    const odds = oddsByMatch.get(`${game.awayTeam}@${game.homeTeam}`);
    const marketSpread = odds?.consensusSpread ?? game.spreadLine;
    const marketTotal = odds?.consensusTotal ?? game.totalLine;

    // Anchor to the market's implied team totals (when enabled and lines exist):
    // a quick pre-simulation gives the model's points, then each offense's
    // drive scoring is scaled toward the blended target.
    let homeDrive = gm.home.drive, awayDrive = gm.away.drive;
    let anchor: { homeTarget: number; awayTarget: number; homeModel: number; awayModel: number } | null = null;
    const TT = BLEND_PARAMS.TEAM_TOTAL_WEIGHT;
    if (TT > 0 && marketSpread != null && marketTotal != null) {
      const pre = simulateNflGame({
        home: { team: game.homeTeam, drive: homeDrive, rushTdProb: gm.home.rushTdProb, rushShares: [], recShares: [] },
        away: { team: game.awayTeam, drive: awayDrive, rushTdProb: gm.away.rushTdProb, rushShares: [], recShares: [] },
        drivesPerTeam: gm.drivesPerTeam, allowTies: game.gameType === "REG", iterations: 3000,
      });
      const mHome = (marketTotal + marketSpread) / 2, mAway = (marketTotal - marketSpread) / 2;
      const homeTarget = TT * mHome + (1 - TT) * pre.avgHome, awayTarget = TT * mAway + (1 - TT) * pre.avgAway;
      const scale = (d: typeof homeDrive, target: number, model: number) => {
        const r = Math.min(1.35, Math.max(0.7, model > 0 ? target / model : 1));
        const td = d.td * r, fg = d.fg * r;
        const room = 1 - d.oppTd - d.safety;
        const k = td + fg > room ? room / (td + fg) : 1;
        return { ...d, td: td * k, fg: fg * k };
      };
      homeDrive = scale(homeDrive, homeTarget, pre.avgHome);
      awayDrive = scale(awayDrive, awayTarget, pre.avgAway);
      anchor = { homeTarget, awayTarget, homeModel: pre.avgHome, awayModel: pre.avgAway };
      gm.factors.push({
        team: null,
        label: `Scoring anchored toward the market: ${game.awayTeam} ${awayTarget.toFixed(1)}, ${game.homeTeam} ${homeTarget.toFixed(1)}`,
        points: null,
        detail: `Model alone: ${game.awayTeam} ${pre.avgAway.toFixed(1)}, ${game.homeTeam} ${pre.avgHome.toFixed(1)}; market implied: ${mAway.toFixed(1)} / ${mHome.toFixed(1)}`,
      });
    }

    const sim = simulateNflGame({
      home: { team: game.homeTeam, drive: homeDrive, rushTdProb: gm.home.rushTdProb, rushShares: [...homeShares.rush], recShares: [...homeShares.rec] },
      away: { team: game.awayTeam, drive: awayDrive, rushTdProb: gm.away.rushTdProb, rushShares: [...awayShares.rush], recShares: [...awayShares.rec] },
      drivesPerTeam: gm.drivesPerTeam,
      allowTies: game.gameType === "REG",
      iterations: opts.iterations,
      spreadLine: marketSpread,
      totalLine: marketTotal,
    });

    // --- Moneyline market ---
    const homeMl = odds?.bestHomeMl ?? game.homeMoneyline;
    const awayMl = odds?.bestAwayMl ?? game.awayMoneyline;
    const marketHomeProb = odds?.consensusHomeProb ?? devigTwoWay(game.homeMoneyline, game.awayMoneyline);
    const modelHome = sim.winProbHome;
    const blendedHome = marketHomeProb != null ? W * modelHome + (1 - W) * marketHomeProb : modelHome;

    const evHome = expectedValue(blendedHome, homeMl);
    const evAway = expectedValue(1 - blendedHome, awayMl);
    const pickIsHome = evHome != null && evAway != null ? evHome >= evAway : modelHome >= 0.5;
    const pickModelProb = pickIsHome ? modelHome : 1 - modelHome;
    const pickBlended = pickIsHome ? blendedHome : 1 - blendedHome;
    const pickMarket = marketHomeProb == null ? null : pickIsHome ? marketHomeProb : 1 - marketHomeProb;
    const pickOdds = pickIsHome ? homeMl : awayMl;
    const edge = pickMarket == null ? null : pickModelProb - pickMarket;
    const ev = pickIsHome ? evHome : evAway;
    let confidence = Math.min(1, (home.games + away.games) / 12) * (gm.qb.home.changed || gm.qb.away.changed ? 0.85 : 1);
    // Guardrails: huge gaps vs a sharp market usually mean news the model
    // can't see (late QB/injury info, motivation), and long-shot EV is noisy.
    const gap = marketHomeProb != null ? Math.abs(modelHome - marketHomeProb) : 0;
    if (gap > GUARDRAILS.ML_GAP_START) {
      confidence *= Math.max(GUARDRAILS.ML_GAP_FLOOR, 1 - (gap - GUARDRAILS.ML_GAP_START) / GUARDRAILS.ML_GAP_SPAN);
      gm.factors.push({
        team: null,
        label: `Model is ${Math.round(gap * 100)} pts off the market — check late news before betting`,
        points: null,
      });
    }
    // --- Best bet across moneyline, spread and total ---
    const liveSpread = odds?.consensusSpread != null;
    const liveTotal = odds?.consensusTotal != null;
    const homeSpreadOdds = liveSpread ? odds!.bestHomeSpreadOdds : game.homeSpreadOdds;
    const awaySpreadOdds = liveSpread ? odds!.bestAwaySpreadOdds : game.awaySpreadOdds;
    const overOdds = liveTotal ? odds!.bestOverOdds : game.overOdds;
    const underOdds = liveTotal ? odds!.bestUnderOdds : game.underOdds;
    const closing = "Closing (nflverse)";
    const betOptions = buildBetOptions({
      homeTeam: game.homeTeam,
      awayTeam: game.awayTeam,
      modelHomeWin: modelHome,
      projSpread: sim.avgHome - sim.avgAway,
      marginStd: sim.marginStd,
      modelOverProb: sim.overProb,
      ml: {
        home: homeMl,
        away: awayMl,
        homeBook: odds?.bestHomeBook ?? closing,
        awayBook: odds?.bestAwayBook ?? closing,
        fairHome: marketHomeProb,
      },
      spread: {
        line: marketSpread,
        homeOdds: homeSpreadOdds,
        awayOdds: awaySpreadOdds,
        homeBook: liveSpread ? odds!.bestHomeSpreadBook : closing,
        awayBook: liveSpread ? odds!.bestAwaySpreadBook : closing,
      },
      total: {
        line: marketTotal,
        overOdds,
        underOdds,
        overBook: liveTotal ? odds!.bestOverBook : closing,
        underBook: liveTotal ? odds!.bestUnderBook : closing,
      },
    });
    const bestBet = pickBestBet(betOptions);
    const homeCover = betOptions.find((o) => o.type === "spread" && o.side === "home")?.modelProb ?? null;

    games.push({
      gameId: game.gameId,
      season,
      week,
      gameday: game.gameday,
      gametime: game.gametime,
      homeTeam: game.homeTeam,
      awayTeam: game.awayTeam,
      homeQb: game.homeQbName,
      awayQb: game.awayQbName,
      stadium: game.stadium,
      winProbHome: +modelHome.toFixed(4),
      tieProb: +sim.tieProb.toFixed(4),
      projHomeScore: sim.avgHome,
      projAwayScore: sim.avgAway,
      projSpread: +(sim.avgHome - sim.avgAway).toFixed(2),
      projTotal: +(sim.avgHome + sim.avgAway).toFixed(2),
      marginStd: sim.marginStd,
      marketHomeProb: marketHomeProb != null ? +marketHomeProb.toFixed(4) : null,
      marketSpread,
      marketTotal,
      blendedHomeProb: +blendedHome.toFixed(4),
      homeCoverProb: homeCover,
      overProb: sim.overProb != null ? +sim.overProb.toFixed(4) : null,
      homeMl,
      awayMl,
      homeMlBook: odds?.bestHomeBook ?? (homeMl != null ? "Closing (nflverse)" : null),
      awayMlBook: odds?.bestAwayBook ?? (awayMl != null ? "Closing (nflverse)" : null),
      pickTeam: pickIsHome ? game.homeTeam : game.awayTeam,
      pickIsHome,
      pickModelProb: +pickModelProb.toFixed(4),
      pickBlendedProb: +pickBlended.toFixed(4),
      pickMarketProb: pickMarket != null ? +pickMarket.toFixed(4) : null,
      pickOdds,
      pickBook: pickIsHome ? odds?.bestHomeBook ?? null : odds?.bestAwayBook ?? null,
      pickFairOdds: probToAmerican(pickBlended),
      edge: edge != null ? +edge.toFixed(4) : null,
      ev: ev != null ? +ev.toFixed(4) : null,
      projectedWinner: modelHome >= 0.5 ? game.homeTeam : game.awayTeam,
      projectedWinnerProb: +Math.max(modelHome, 1 - modelHome).toFixed(4),
      homeSpreadOdds,
      awaySpreadOdds,
      overOdds,
      underOdds,
      betOptions,
      bestBetType: bestBet?.type ?? null,
      bestBetSide: bestBet?.side ?? null,
      bestBetLabel: bestBet?.label ?? null,
      bestBetLine: bestBet?.line ?? null,
      bestBetOdds: bestBet?.odds ?? null,
      bestBetBook: bestBet?.book ?? null,
      bestBetModelProb: bestBet?.modelProb ?? null,
      bestBetMarketProb: bestBet?.marketProb ?? null,
      bestBetEv: bestBet?.ev ?? null,
      bestBetEdge: bestBet?.edge ?? null,
      // Kelly and grade describe the best bet; no bet → no grade.
      kelly: bestBet ? kellyFraction(bestBet.blendedProb, bestBet.odds) : null,
      grade: bestBet ? betGrade(bestBet.ev, bestBet.edge, confidence) : null,
      confidence: +confidence.toFixed(2),
      homeRating: snapshot(home),
      awayRating: snapshot(away),
      factors: gm.factors,
      topScores: sim.topScores,
      marginBuckets: sim.marginBuckets,
      teamTds: sim.teamTds,
      weather,
      driveProbs: { home: gm.home, away: gm.away, drivesPerTeam: gm.drivesPerTeam, qb: gm.qb, injuryImpact: gm.injuryImpact },
      tdSims: null,
      teamTotalAnchor: anchor ? {
        homeTarget: +anchor.homeTarget.toFixed(1), awayTarget: +anchor.awayTarget.toFixed(1),
        homeModel: +anchor.homeModel.toFixed(1), awayModel: +anchor.awayModel.toFixed(1),
      } : null,
      modelVersion: MODEL_VERSION,
    });

    // --- Player anytime TD ---
    const eventOdds = odds ? tdOddsByEvent.get(odds.eventId) : undefined;
    const gameRow = games[games.length - 1]!;
    const parlayCandidates: { playerId: string; name: string; team: string; cond: number; raw: number }[] = [];
    for (const [teamUsage, team, opp, shares] of [
      [homeUsage, game.homeTeam, game.awayTeam, homeShares],
      [awayUsage, game.awayTeam, game.homeTeam, awayShares],
    ] as const) {
      for (const u of teamUsage) {
        const raw = sim.players.get(u.playerId);
        if (!raw || u.playProb === 0) continue;
        // Anytime-TD bets are void if the player is inactive, so price him
        // conditional on playing: undo the P(active) mixing from the sim.
        const pp = u.playProb;
        const poisTwo = (m: number) => 1 - Math.exp(-m) * (1 + m);
        const anytimeCond = 1 - Math.pow(1 - raw.anytime, 1 / pp);
        const s = {
          anytime: anytimeCond,
          twoPlus: Math.min(anytimeCond, raw.twoPlus > 0 ? poisTwo(raw.mean / pp) * (raw.twoPlus / Math.max(1e-6, poisTwo(raw.mean))) : 0),
          mean: raw.mean / pp,
          rushMean: raw.rushMean / pp,
          recMean: raw.recMean / pp,
        };
        if (s.anytime < 0.02 && !eventOdds?.has(normalizeName(u.name))) continue;
        if (raw.anytime > 0) parlayCandidates.push({ playerId: u.playerId, name: u.name, team, cond: s.anytime, raw: raw.anytime });
        const market = eventOdds?.get(normalizeName(u.name));
        const marketFair = market?.consensusFairProb ?? null;
        const blended = marketFair != null ? TW * s.anytime + (1 - TW) * marketFair : s.anytime;
        const tdEdge = marketFair != null ? s.anytime - marketFair : null;
        const tdEv = market ? expectedValue(blended, market.bestPrice) : null;
        let conf = Math.min(1, u.gamesPlayed / 6) * (u.playProb < 1 ? 0.8 : 1);
        if (market && market.bestPrice >= GUARDRAILS.TD_LONGSHOT_ODDS) conf *= GUARDRAILS.TD_LONGSHOT_CONF;
        const valueEligible =
          market != null &&
          market.bestPrice >= TD_VALUE_RULES.MIN_ODDS &&
          market.bestPrice <= TD_VALUE_RULES.MAX_ODDS &&
          s.anytime >= TD_VALUE_RULES.MIN_MODEL_PROB &&
          tdEdge != null &&
          tdEdge >= TD_VALUE_RULES.MIN_EDGE;
        const factors = [...u.factors];
        const matchup = oppPos.get(opp);
        const grp = u.position === "FB" ? "RB" : (u.position as "QB" | "RB" | "WR" | "TE");
        const f = matchup?.[grp];
        if (f) {
          const mainF = u.rushShare >= u.recShare ? f.rush : f.rec;
          if (mainF >= 1.25) factors.push(`${opp} allows ${Math.round((mainF - 1) * 100)}% more ${grp} TDs than average`);
          if (mainF <= 0.8) factors.push(`${opp} allows ${Math.round((1 - mainF) * 100)}% fewer ${grp} TDs than average`);
        }
        const teamProj = team === game.homeTeam ? sim.avgHome : sim.avgAway;
        if (teamProj >= 27) factors.push(`${team} projected for ${teamProj.toFixed(1)} points`);

        players.push({
          gameId: game.gameId,
          season,
          week,
          playerId: u.playerId,
          playerName: u.name,
          team,
          opponent: opp,
          position: u.position,
          headshot: u.headshot,
          anytimeProb: +s.anytime.toFixed(4),
          twoPlusProb: +s.twoPlus.toFixed(4),
          expectedTds: +s.mean.toFixed(3),
          expRushTds: +s.rushMean.toFixed(3),
          expRecTds: +s.recMean.toFixed(3),
          rushShare: +(shares.rush.get(u.playerId) ?? 0).toFixed(4),
          recShare: +(shares.rec.get(u.playerId) ?? 0).toFixed(4),
          usage: {
            gamesPlayed: u.gamesPlayed,
            carryShare: +u.carryShare.toFixed(3),
            targetShare: +u.targetShare.toFixed(3),
            i10CarryShare: +u.i10CarryShare.toFixed(3),
            rzTargetShare: +u.rzTargetShare.toFixed(3),
            ezTargetShare: +u.ezTargetShare.toFixed(3),
            xRushTdShare: +u.xRushTdShare.toFixed(3),
            xRecTdShare: +u.xRecTdShare.toFixed(3),
            snapPct: u.snapPct != null ? +u.snapPct.toFixed(3) : null,
            recentSnapPct: u.recentSnapPct != null ? +u.recentSnapPct.toFixed(3) : null,
            xRushTd: u.xRushTd,
            xRecTd: u.xRecTd,
            rushTds: u.rushTds,
            recTds: u.recTds,
          },
          injuryStatus: u.injuryStatus,
          availability: u.availability,
          playProb: u.playProb,
          fairOdds: probToAmerican(s.anytime),
          marketOdds: market?.bestPrice ?? null,
          marketBook: market?.bestBook ?? null,
          marketFairProb: marketFair != null ? +marketFair.toFixed(4) : null,
          blendedProb: +blended.toFixed(4),
          edge: tdEdge != null ? +tdEdge.toFixed(4) : null,
          ev: tdEv != null ? +tdEv.toFixed(4) : null,
          kelly: market ? kellyFraction(blended, market.bestPrice) : null,
          grade: valueEligible ? betGrade(tdEv, tdEdge, conf) : null,
          confidence: +conf.toFixed(2),
          factors,
          modelVersion: MODEL_VERSION,
        });
      }
    }
    parlayCandidates.sort((a, b) => b.cond - a.cond);
    gameRow.tdSims = {
      n: sim.iterations,
      players: parlayCandidates.slice(0, PARLAY_PLAYERS_PER_GAME).map((c) => ({
        playerId: c.playerId, name: c.name, team: c.team,
        scale: +(c.cond / c.raw).toFixed(4),
        bits: Buffer.from(sim.tdBits.get(c.playerId) ?? new Uint8Array(0)).toString("base64"),
      })),
    };
  }

  return { games, players, state: { ratings, league, usage } };
}
