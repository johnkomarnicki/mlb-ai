import type { NflPlay, NflTeamWeek, NflPlayerWeek } from "./data";

// Team strength ratings built from play-by-play, as of a given week.
//
// Every per-game stat is recency weighted (most recent game = 1, then
// TEAM_DECAY^k), opponent adjusted (iteratively, offense vs the defenses it
// faced and vice versa), and blended with a regressed prior-season baseline
// that fades out as the current season's sample grows.
//
// The two numbers the simulation actually consumes are offStrength and
// defStrength, both in "points per drive above league average" (positive
// offStrength = good offense, positive defStrength = bad defense). They're a
// blend of an EPA-based estimate (more stable week to week) and an actual
// drive-results estimate (captures red-zone finishing, kicking, etc.).

export const RATING_PARAMS = {
  TEAM_DECAY: 0.9,
  EPA_WEIGHT: 0.65, // vs drive-results weight (1 - EPA_WEIGHT)
  PRIOR_GAMES: 3, // prior-season weight = PRIOR_GAMES / (games + PRIOR_GAMES)
  PRIOR_REGRESSION: 0.6, // prior-season ratings regressed 40% to the mean
  CURRENT_REGRESSION: 0.85, // current-season ratings regressed 15% to the mean
  QB_SHRINK_DROPBACKS: 150,
  QB_PRIOR_WEIGHT: 0.5,
  QB_PRIOR_MAX_DROPBACKS: 250,
  OPP_ADJ_ITERATIONS: 4,
};

export type LeagueAverages = {
  epaPerPlay: number;
  ppd: number; // points per drive
  tdPerDrive: number;
  fgPerDrive: number;
  toPerDrive: number;
  oppTdPerDrive: number; // defensive/return TDs per drive
  drivesPerGame: number;
  playsPerDrive: number;
  tdScoreShare: number; // TD / (TD + FG)
  rushTdFrac: number; // rush TDs / offensive TDs
  passRate: number;
  dropbackEpa: number;
};

export type TeamRating = {
  team: string;
  games: number;
  // opponent-adjusted
  offEpa: number;
  defEpa: number;
  offPpd: number;
  defPpd: number;
  // raw (recency weighted)
  offPassEpa: number;
  offRushEpa: number;
  defPassEpa: number;
  defRushEpa: number;
  offSuccess: number;
  defSuccess: number;
  offExplosive: number;
  defExplosive: number;
  offSackRate: number;
  defSackRate: number;
  offProe: number; // neutral-situation pass rate over expected (pct points)
  passRate: number;
  offToPerDrive: number;
  defToPerDrive: number;
  offTdPerDrive: number;
  defTdPerDrive: number;
  offFgPerDrive: number;
  defFgPerDrive: number;
  offRzTdPct: number;
  defRzTdPct: number;
  offTdScoreShare: number;
  defTdScoreShare: number;
  offRushTdFrac: number;
  defRushTdFrac: number;
  offThirdDownPct: number;
  defThirdDownPct: number;
  drivesPerGame: number;
  playsPerDrive: number;
  dropbacksPerDrive: number;
  primaryQbId: string | null;
  // model inputs
  offStrength: number;
  defStrength: number;
  priorOffStrength: number | null;
  priorDefStrength: number | null;
};

export type QbRating = { playerId: string; team: string; dropbacks: number; epaPerDropback: number; shrunkEpa: number };

type Side = {
  plays: number; epa: number; success: number; explosive: number;
  dropbacks: number; passEpa: number; rushes: number; rushEpa: number; sacks: number;
  neutralN: number; proe: number;
  drives: number; tdDrives: number; fgDrives: number; toDrives: number; oppTdDrives: number;
  rzDrives: number; rzTd: number; rushTds: number; passTds: number;
  third: number; thirdConv: number; points: number;
};

const emptySide = (): Side => ({
  plays: 0, epa: 0, success: 0, explosive: 0, dropbacks: 0, passEpa: 0, rushes: 0, rushEpa: 0,
  sacks: 0, neutralN: 0, proe: 0, drives: 0, tdDrives: 0, fgDrives: 0, toDrives: 0, oppTdDrives: 0,
  rzDrives: 0, rzTd: 0, rushTds: 0, passTds: 0, third: 0, thirdConv: 0, points: 0,
});

function addInto(target: Side, src: Side, w: number) {
  for (const k of Object.keys(target) as (keyof Side)[]) target[k] += src[k] * w;
}

const div = (a: number, b: number, fallback = 0) => (b > 0 ? a / b : fallback);

export function isScrimmagePlay(p: NflPlay): boolean {
  return (p.playType === "pass" || p.playType === "run") && p.epa != null && !p.qbKneel && !p.qbSpike && !p.twoPoint;
}

// Per (game, team) offensive summaries. Defense for team X in game G is the
// offense summary of X's opponent in G.
function summarizeGames(plays: NflPlay[]) {
  const games = new Map<string, Map<string, Side>>();
  const driveSeen = new Map<string, { team: string; result: string | null; rz: boolean; gameId: string }>();
  const meta = new Map<string, { week: number; season: number; home: string; teams: Set<string> }>();

  for (const p of plays) {
    if (!meta.has(p.gameId)) meta.set(p.gameId, { week: p.week, season: p.season, home: p.homeTeam, teams: new Set() });
    meta.get(p.gameId)!.teams.add(p.posteam);
    let g = games.get(p.gameId);
    if (!g) games.set(p.gameId, (g = new Map()));
    let s = g.get(p.posteam);
    if (!s) g.set(p.posteam, (s = emptySide()));

    if (p.fixedDrive != null) {
      const dk = `${p.gameId}|${p.posteam}|${p.fixedDrive}`;
      const d = driveSeen.get(dk);
      if (!d) driveSeen.set(dk, { team: p.posteam, result: p.fixedDriveResult, rz: (p.yardline100 ?? 99) <= 20, gameId: p.gameId });
      else if ((p.yardline100 ?? 99) <= 20) d.rz = true;
    }

    if (p.touchdown && p.tdTeam === p.posteam && !p.twoPoint) {
      if (p.rushTd) s.rushTds++;
      if (p.passTd) s.passTds++;
    }

    if (!isScrimmagePlay(p)) continue;
    const epa = p.epa!;
    s.plays++;
    s.epa += epa;
    if (p.success) s.success++;
    const yds = p.yardsGained ?? 0;
    if ((p.pass && yds >= 20) || (p.rush && yds >= 10)) s.explosive++;
    if (p.qbDropback) {
      s.dropbacks++;
      s.passEpa += epa;
      if (p.sack) s.sacks++;
    } else {
      s.rushes++;
      s.rushEpa += epa;
    }
    if (p.down === 3) {
      s.third++;
      if (p.thirdConv) s.thirdConv++;
    }
    if (p.passOe != null && p.wp != null && p.wp >= 0.2 && p.wp <= 0.8 && (p.down ?? 4) <= 3 && (p.halfSec ?? 0) > 120) {
      s.neutralN++;
      s.proe += p.passOe;
    }
  }

  for (const d of driveSeen.values()) {
    const s = games.get(d.gameId)!.get(d.team)!;
    s.drives++;
    if (d.rz) s.rzDrives++;
    switch (d.result) {
      case "Touchdown":
        s.tdDrives++;
        s.points += 6.95;
        if (d.rz) s.rzTd++;
        break;
      case "Field goal":
        s.fgDrives++;
        s.points += 3;
        break;
      case "Turnover":
        s.toDrives++;
        break;
      case "Opp touchdown":
        s.toDrives++;
        s.oppTdDrives++;
        break;
    }
  }
  return { games, meta };
}

function leagueFrom(sides: Side[]): LeagueAverages {
  const t = emptySide();
  for (const s of sides) addInto(t, s, 1);
  const games = sides.length / 2;
  const offTds = t.rushTds + t.passTds;
  return {
    epaPerPlay: div(t.epa, t.plays),
    ppd: div(t.points, t.drives),
    tdPerDrive: div(t.tdDrives, t.drives),
    fgPerDrive: div(t.fgDrives, t.drives),
    toPerDrive: div(t.toDrives, t.drives),
    oppTdPerDrive: div(t.oppTdDrives, t.drives),
    drivesPerGame: div(t.drives, games * 2),
    playsPerDrive: div(t.plays, t.drives),
    tdScoreShare: div(t.tdDrives, t.tdDrives + t.fgDrives),
    rushTdFrac: div(t.rushTds, offTds, 0.42),
    passRate: div(t.dropbacks, t.plays),
    dropbackEpa: div(t.passEpa, t.dropbacks),
  };
}

export const DEFAULT_LEAGUE: LeagueAverages = {
  epaPerPlay: 0.0,
  ppd: 2.05,
  tdPerDrive: 0.23,
  fgPerDrive: 0.16,
  toPerDrive: 0.115,
  oppTdPerDrive: 0.023,
  drivesPerGame: 10.7,
  playsPerDrive: 5.9,
  tdScoreShare: 0.59,
  rushTdFrac: 0.42,
  passRate: 0.6,
  dropbackEpa: 0.03,
};

// Prior-season strength from weekly team stats (cheap: 150KB file vs 20MB pbp).
export function priorStrengths(teamWeeks: NflTeamWeek[], league: LeagueAverages) {
  const reg = teamWeeks.filter((w) => w.seasonType === "REG");
  const off = new Map<string, { plays: number; epa: number; pts: number; g: number }>();
  const def = new Map<string, { plays: number; epa: number; pts: number; g: number }>();
  for (const w of reg) {
    const pts = (w.passingTds + w.rushingTds) * 6.95 + w.fgMade * 3;
    const o = off.get(w.team) ?? { plays: 0, epa: 0, pts: 0, g: 0 };
    o.plays += w.plays; o.epa += w.epa; o.pts += pts; o.g++;
    off.set(w.team, o);
    const d = def.get(w.opponent) ?? { plays: 0, epa: 0, pts: 0, g: 0 };
    d.plays += w.plays; d.epa += w.epa; d.pts += pts; d.g++;
    def.set(w.opponent, d);
  }
  const allPlays = [...off.values()].reduce((s, o) => s + o.plays, 0);
  const lgEpa = div([...off.values()].reduce((s, o) => s + o.epa, 0), allPlays);
  const lgPpg = div([...off.values()].reduce((s, o) => s + o.pts, 0), [...off.values()].reduce((s, o) => s + o.g, 0));
  const out = new Map<string, { off: number; def: number }>();
  const W = RATING_PARAMS.EPA_WEIGHT;
  for (const [team, o] of off) {
    const d = def.get(team);
    if (!d) continue;
    const oEpa = (div(o.epa, o.plays) - lgEpa) * league.playsPerDrive;
    const dEpa = (div(d.epa, d.plays) - lgEpa) * league.playsPerDrive;
    const oPts = (div(o.pts, o.g) - lgPpg) / league.drivesPerGame;
    const dPts = (div(d.pts, d.g) - lgPpg) / league.drivesPerGame;
    out.set(team, {
      off: (W * oEpa + (1 - W) * oPts) * RATING_PARAMS.PRIOR_REGRESSION,
      def: (W * dEpa + (1 - W) * dPts) * RATING_PARAMS.PRIOR_REGRESSION,
    });
  }
  return out;
}

// Prior-season QB baseline from weekly player stats (passing EPA per dropback).
export function priorQbBaselines(priorWeeks: NflPlayerWeek[]): Map<string, { dropbacks: number; epa: number }> {
  const out = new Map<string, { dropbacks: number; epa: number }>();
  for (const w of priorWeeks) {
    if (w.position !== "QB") continue;
    const db = w.attempts + w.sacks;
    if (db <= 0) continue;
    const e = out.get(w.playerId) ?? { dropbacks: 0, epa: 0 };
    e.dropbacks += db;
    e.epa += w.passingEpa;
    out.set(w.playerId, e);
  }
  return out;
}

export function computeQbRatings(
  plays: NflPlay[],
  league: LeagueAverages,
  prior?: Map<string, { dropbacks: number; epa: number }>
): Map<string, QbRating> {
  const acc = new Map<string, { team: string; n: number; epa: number }>();
  for (const p of plays) {
    if (!isScrimmagePlay(p) || !p.qbDropback || !p.passerId && !p.rusherId) continue;
    const id = p.passerId ?? p.rusherId!;
    const a = acc.get(id) ?? { team: p.posteam, n: 0, epa: 0 };
    a.n++;
    a.epa += p.epa!;
    a.team = p.posteam;
    acc.set(id, a);
  }
  // Unknown/backup QBs regress toward replacement level, not league average.
  const replacement = league.dropbackEpa - 0.12;
  const k = RATING_PARAMS.QB_SHRINK_DROPBACKS;
  const P = RATING_PARAMS;
  const out = new Map<string, QbRating>();
  const ids = new Set([...acc.keys(), ...(prior?.keys() ?? [])]);
  for (const id of ids) {
    const a = acc.get(id) ?? { team: "", n: 0, epa: 0 };
    const pr = prior?.get(id);
    // Last season counts for up to QB_PRIOR_MAX_DROPBACKS, regressed by half,
    // so a starter returning from injury isn't treated like a replacement.
    const pw = pr ? Math.min(pr.dropbacks * P.QB_PRIOR_WEIGHT, P.QB_PRIOR_MAX_DROPBACKS) : 0;
    const priorEpa = pr && pr.dropbacks > 0 ? pr.epa / pr.dropbacks : 0;
    out.set(id, {
      playerId: id,
      team: a.team,
      dropbacks: a.n,
      epaPerDropback: div(a.epa, a.n),
      shrunkEpa: (a.epa + pw * priorEpa + k * replacement) / (a.n + pw + k),
    });
  }
  return out;
}

export function replacementQbEpa(league: LeagueAverages) {
  return league.dropbackEpa - 0.12;
}

export function computeTeamRatings(
  plays: NflPlay[], // current-season plays strictly before the target week
  prior: Map<string, { off: number; def: number }> | null,
  priorLeague: LeagueAverages | null = null,
  priorQbs?: Map<string, { dropbacks: number; epa: number }>
): { ratings: Map<string, TeamRating>; league: LeagueAverages; qbs: Map<string, QbRating> } {
  const P = RATING_PARAMS;
  const { games, meta } = summarizeGames(plays);

  const allSides: Side[] = [];
  for (const g of games.values()) for (const s of g.values()) allSides.push(s);
  const league = allSides.length >= 32 ? leagueFrom(allSides) : priorLeague ?? DEFAULT_LEAGUE;

  // Per-team ordered game list (most recent first) for recency weights.
  type TeamGame = { gameId: string; opp: string; off: Side; def: Side; week: number; season: number };
  const teamGames = new Map<string, TeamGame[]>();
  for (const [gameId, g] of games) {
    const m = meta.get(gameId)!;
    const teams = [...g.keys()];
    if (teams.length !== 2) continue;
    const [a, b] = teams as [string, string];
    for (const [t, o] of [[a, b], [b, a]] as [string, string][]) {
      const list = teamGames.get(t) ?? [];
      list.push({ gameId, opp: o, off: g.get(t)!, def: g.get(o)!, week: m.week, season: m.season });
      teamGames.set(t, list);
    }
  }

  const weighted = new Map<string, { off: Side; def: Side; opps: { opp: string; w: number }[]; games: number; weightSum: number }>();
  for (const [team, list] of teamGames) {
    list.sort((x, y) => y.season - x.season || y.week - x.week);
    const off = emptySide();
    const def = emptySide();
    const opps: { opp: string; w: number }[] = [];
    let weightSum = 0;
    list.forEach((g, i) => {
      const w = Math.pow(P.TEAM_DECAY, i);
      addInto(off, g.off, w);
      addInto(def, g.def, w);
      opps.push({ opp: g.opp, w });
      weightSum += w;
    });
    weighted.set(team, { off, def, opps, games: list.length, weightSum });
  }

  // Iterative opponent adjustment of EPA/play and points/drive.
  const rawOffEpa = new Map<string, number>();
  const rawDefEpa = new Map<string, number>();
  const rawOffPpd = new Map<string, number>();
  const rawDefPpd = new Map<string, number>();
  for (const [t, w] of weighted) {
    rawOffEpa.set(t, div(w.off.epa, w.off.plays, league.epaPerPlay));
    rawDefEpa.set(t, div(w.def.epa, w.def.plays, league.epaPerPlay));
    rawOffPpd.set(t, div(w.off.points, w.off.drives, league.ppd));
    rawDefPpd.set(t, div(w.def.points, w.def.drives, league.ppd));
  }
  let adjOffEpa = new Map(rawOffEpa), adjDefEpa = new Map(rawDefEpa);
  let adjOffPpd = new Map(rawOffPpd), adjDefPpd = new Map(rawDefPpd);
  for (let it = 0; it < P.OPP_ADJ_ITERATIONS; it++) {
    const nOE = new Map<string, number>(), nDE = new Map<string, number>();
    const nOP = new Map<string, number>(), nDP = new Map<string, number>();
    for (const [t, w] of weighted) {
      let oe = 0, de = 0, op = 0, dp = 0, ws = 0;
      for (const { opp, w: gw } of w.opps) {
        oe += gw * ((adjDefEpa.get(opp) ?? league.epaPerPlay) - league.epaPerPlay);
        de += gw * ((adjOffEpa.get(opp) ?? league.epaPerPlay) - league.epaPerPlay);
        op += gw * ((adjDefPpd.get(opp) ?? league.ppd) - league.ppd);
        dp += gw * ((adjOffPpd.get(opp) ?? league.ppd) - league.ppd);
        ws += gw;
      }
      nOE.set(t, rawOffEpa.get(t)! - div(oe, ws));
      nDE.set(t, rawDefEpa.get(t)! - div(de, ws));
      nOP.set(t, rawOffPpd.get(t)! - div(op, ws));
      nDP.set(t, rawDefPpd.get(t)! - div(dp, ws));
    }
    adjOffEpa = nOE; adjDefEpa = nDE; adjOffPpd = nOP; adjDefPpd = nDP;
  }

  // Primary QB per team = most dropbacks over the team's last 3 games.
  const recentQb = new Map<string, Map<string, number>>();
  const recentGameIds = new Map<string, Set<string>>();
  for (const [team, list] of teamGames) recentGameIds.set(team, new Set(list.slice(0, 3).map((g) => g.gameId)));
  for (const p of plays) {
    if (!p.qbDropback || !p.passerId || !recentGameIds.get(p.posteam)?.has(p.gameId)) continue;
    const m = recentQb.get(p.posteam) ?? new Map();
    m.set(p.passerId, (m.get(p.passerId) ?? 0) + 1);
    recentQb.set(p.posteam, m);
  }

  const ratings = new Map<string, TeamRating>();
  const teamSet = new Set([...weighted.keys(), ...(prior ? prior.keys() : [])]);
  for (const team of teamSet) {
    const w = weighted.get(team);
    const pr = prior?.get(team) ?? null;
    const g = w?.games ?? 0;
    const off = w?.off ?? emptySide();
    const def = w?.def ?? emptySide();

    const oEpa = ((adjOffEpa.get(team) ?? league.epaPerPlay) - league.epaPerPlay) * league.playsPerDrive;
    const dEpa = ((adjDefEpa.get(team) ?? league.epaPerPlay) - league.epaPerPlay) * league.playsPerDrive;
    const oPpd = (adjOffPpd.get(team) ?? league.ppd) - league.ppd;
    const dPpd = (adjDefPpd.get(team) ?? league.ppd) - league.ppd;
    const curOff = (P.EPA_WEIGHT * oEpa + (1 - P.EPA_WEIGHT) * oPpd) * P.CURRENT_REGRESSION;
    const curDef = (P.EPA_WEIGHT * dEpa + (1 - P.EPA_WEIGHT) * dPpd) * P.CURRENT_REGRESSION;
    const priorW = pr ? P.PRIOR_GAMES / (g + P.PRIOR_GAMES) : 0;
    const curW = g > 0 ? 1 - priorW : 0;

    const qbMap = recentQb.get(team);
    const primaryQbId = qbMap ? [...qbMap.entries()].sort((a, b) => b[1] - a[1])[0]![0] : null;

    const offTds = off.rushTds + off.passTds;
    const defTds = def.rushTds + def.passTds;
    ratings.set(team, {
      team,
      games: g,
      offEpa: adjOffEpa.get(team) ?? league.epaPerPlay,
      defEpa: adjDefEpa.get(team) ?? league.epaPerPlay,
      offPpd: adjOffPpd.get(team) ?? league.ppd,
      defPpd: adjDefPpd.get(team) ?? league.ppd,
      offPassEpa: div(off.passEpa, off.dropbacks),
      offRushEpa: div(off.rushEpa, off.rushes),
      defPassEpa: div(def.passEpa, def.dropbacks),
      defRushEpa: div(def.rushEpa, def.rushes),
      offSuccess: div(off.success, off.plays),
      defSuccess: div(def.success, def.plays),
      offExplosive: div(off.explosive, off.plays),
      defExplosive: div(def.explosive, def.plays),
      offSackRate: div(off.sacks, off.dropbacks),
      defSackRate: div(def.sacks, def.dropbacks),
      offProe: div(off.proe, off.neutralN),
      passRate: div(off.dropbacks, off.plays, league.passRate),
      offToPerDrive: div(off.toDrives, off.drives, league.toPerDrive),
      defToPerDrive: div(def.toDrives, def.drives, league.toPerDrive),
      offTdPerDrive: div(off.tdDrives, off.drives, league.tdPerDrive),
      defTdPerDrive: div(def.tdDrives, def.drives, league.tdPerDrive),
      offFgPerDrive: div(off.fgDrives, off.drives, league.fgPerDrive),
      defFgPerDrive: div(def.fgDrives, def.drives, league.fgPerDrive),
      offRzTdPct: div(off.rzTd, off.rzDrives, 0.55),
      defRzTdPct: div(def.rzTd, def.rzDrives, 0.55),
      // shrink small-sample composition stats toward league
      offTdScoreShare: (off.tdDrives + 8 * league.tdScoreShare) / (off.tdDrives + off.fgDrives + 8),
      defTdScoreShare: (def.tdDrives + 8 * league.tdScoreShare) / (def.tdDrives + def.fgDrives + 8),
      offRushTdFrac: (off.rushTds + 6 * league.rushTdFrac) / (offTds + 6),
      defRushTdFrac: (def.rushTds + 6 * league.rushTdFrac) / (defTds + 6),
      offThirdDownPct: div(off.thirdConv, off.third),
      defThirdDownPct: div(def.thirdConv, def.third),
      drivesPerGame: w ? (div(off.drives, w.weightSum) * g + 3 * league.drivesPerGame) / (g + 3) : league.drivesPerGame,
      playsPerDrive: div(off.plays, off.drives, league.playsPerDrive),
      dropbacksPerDrive: div(off.dropbacks, off.drives, league.playsPerDrive * league.passRate),
      primaryQbId,
      offStrength: curW * curOff + priorW * (pr?.off ?? 0),
      defStrength: curW * curDef + priorW * (pr?.def ?? 0),
      priorOffStrength: pr?.off ?? null,
      priorDefStrength: pr?.def ?? null,
    });
  }

  return { ratings, league, qbs: computeQbRatings(plays, league, priorQbs) };
}
