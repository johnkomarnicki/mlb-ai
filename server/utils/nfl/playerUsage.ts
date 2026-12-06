import type { NflPlay, NflPlayerWeek, NflInjury, NflSnap } from "./data";
import { normalizeName } from "./data";

// Player touchdown opportunity model.
//
// For each skill player we measure how much of his team's touchdown
// opportunity he owns, separately for rushing and receiving:
//   - expected TDs (xTD) from an empirical P(TD | yard line, play type,
//     end-zone target) table fit on the same play-by-play
//   - goal-line (inside 10/5) carries, red-zone and end-zone targets
//   - overall carry/target share and actual TD share (small weight, noisy)
// All recency weighted per team game. Shares are then adjusted for injury
// status, recent snap-share trend, missed games, and the opponent's
// TDs-allowed-by-position profile, with vacated share redistributed mostly
// to the same position group.

export const USAGE_PARAMS = {
  PLAYER_DECAY: 0.85,
  RUSH_WEIGHTS: { xtd: 0.45, i10: 0.25, carries: 0.15, tds: 0.15 },
  REC_WEIGHTS: { xtd: 0.4, rzTargets: 0.2, targets: 0.2, ezTargets: 0.1, tds: 0.1 },
  // play = P(active), role = share of normal workload if active
  STATUS: {
    Out: { play: 0, role: 0 },
    Doubtful: { play: 0.2, role: 0.85 },
    Questionable: { play: 0.85, role: 0.95 },
  } as Record<string, { play: number; role: number }>,
  MISSED_LAST_GAME: { play: 0.45, role: 0.9 }, // not on the report (IR/suspension risk)
  MISSED_TWO_PLUS: { play: 0.2, role: 0.85 },
  SAME_POSITION_REDISTRIBUTION: 0.7,
  OPP_POS_SHRINK_GAMES: 6,
  MIN_SHARE: 0.01,
  SHARE_GAMMA: 0.6,
  POOL_TOTAL: 0.98, // remaining 2% → unmodeled scorers (rookies, gadget players)
};

const YARD_BUCKETS = [1, 2, 3, 4, 5, 7, 10, 15, 20, 30, 50, 100];
const bucketOf = (yl: number) => YARD_BUCKETS.findIndex((b) => yl <= b);

export type XtdTable = { rush: number[]; target: number[]; ezTarget: number[] };

function isRushAttempt(p: NflPlay) {
  return !!p.rusherId && (p.playType === "run" || p.qbScramble) && !p.qbKneel && !p.twoPoint;
}
function isTarget(p: NflPlay) {
  return !!p.receiverId && p.playType === "pass" && !p.sack && !p.twoPoint;
}

export function fitXtdTable(plays: NflPlay[]): XtdTable {
  const n = YARD_BUCKETS.length;
  const make = () => ({ td: new Array(n).fill(0), att: new Array(n).fill(0) });
  const rush = make(), target = make(), ez = make();
  for (const p of plays) {
    if (p.yardline100 == null) continue;
    const b = bucketOf(p.yardline100);
    if (b < 0) continue;
    if (isRushAttempt(p)) {
      rush.att[b]++;
      if (p.rushTd) rush.td[b]++;
    } else if (isTarget(p)) {
      const endZone = (p.airYards ?? 0) >= p.yardline100;
      const t = endZone ? ez : target;
      t.att[b]++;
      if (p.passTd) t.td[b]++;
    }
  }
  // Beta-smoothed toward a simple distance prior so sparse buckets stay sane.
  const prior = (yl: number, base: number) => Math.max(0.005, base * Math.exp(-yl / 12));
  const smooth = (t: { td: number[]; att: number[] }, base: number) =>
    t.td.map((td, i) => (td + 20 * prior(YARD_BUCKETS[i]!, base)) / ((t.att[i] ?? 0) + 20));
  return { rush: smooth(rush, 0.55), target: smooth(target, 0.35), ezTarget: smooth(ez, 0.5) };
}

export type PlayerUsage = {
  playerId: string;
  name: string;
  team: string;
  position: string;
  headshot: string | null;
  gamesPlayed: number;
  // weighted season totals (display)
  carries: number;
  targets: number;
  rzCarries: number;
  i10Carries: number;
  i5Carries: number;
  rzTargets: number;
  ezTargets: number;
  rushTds: number;
  recTds: number;
  xRushTd: number;
  xRecTd: number;
  // shares of team totals
  carryShare: number;
  targetShare: number;
  i10CarryShare: number;
  rzTargetShare: number;
  ezTargetShare: number;
  xRushTdShare: number;
  xRecTdShare: number;
  snapPct: number | null; // recency weighted
  recentSnapPct: number | null; // last 2 games
  // model
  baseRushShare: number;
  baseRecShare: number;
  rushShare: number;
  recShare: number;
  availability: number; // playProb × role: expected share of normal workload
  playProb: number; // P(active) — anytime TD bets are void if inactive
  injuryStatus: string | null;
  injury: string | null;
  factors: string[];
};

type Acc = {
  carries: number; targets: number; rz: number; i10: number; i5: number; rzT: number; ezT: number;
  rTd: number; pTd: number; xR: number; xP: number;
};
const emptyAcc = (): Acc => ({ carries: 0, targets: 0, rz: 0, i10: 0, i5: 0, rzT: 0, ezT: 0, rTd: 0, pTd: 0, xR: 0, xP: 0 });
const div = (a: number, b: number) => (b > 0 ? a / b : 0);

function positionGroup(pos: string): "QB" | "RB" | "WR" | "TE" | "OTHER" {
  if (pos === "QB") return "QB";
  if (pos === "RB" || pos === "FB" || pos === "HB") return "RB";
  if (pos === "WR") return "WR";
  if (pos === "TE") return "TE";
  return "OTHER";
}

export type OppPositionFactors = Map<string, Record<"QB" | "RB" | "WR" | "TE", { rush: number; rec: number }>>;

// TDs allowed by each defense to each position group per game vs league average.
export function computeOppPositionFactors(weeks: NflPlayerWeek[]): OppPositionFactors {
  const groups = ["QB", "RB", "WR", "TE"] as const;
  type G4 = (typeof groups)[number];
  const byDef = new Map<string, { games: Set<string>; rush: Record<G4, number>; rec: Record<G4, number> }>();
  const lgRush: Record<G4, number> = { QB: 0, RB: 0, WR: 0, TE: 0 };
  const lgRec: Record<G4, number> = { QB: 0, RB: 0, WR: 0, TE: 0 };
  const allGames = new Set<string>();
  for (const w of weeks) {
    const g = positionGroup(w.position);
    if (g === "OTHER") continue;
    const d = byDef.get(w.opponent) ?? { games: new Set<string>(), rush: { QB: 0, RB: 0, WR: 0, TE: 0 }, rec: { QB: 0, RB: 0, WR: 0, TE: 0 } };
    d.games.add(w.gameId);
    d.rush[g] += w.rushingTds;
    d.rec[g] += w.receivingTds;
    byDef.set(w.opponent, d);
    lgRush[g] += w.rushingTds;
    lgRec[g] += w.receivingTds;
    allGames.add(`${w.gameId}|${w.opponent}`);
  }
  const teamGames = Math.max(1, allGames.size);
  const k = USAGE_PARAMS.OPP_POS_SHRINK_GAMES;
  const out: OppPositionFactors = new Map();
  for (const [def, d] of byDef) {
    const n = d.games.size;
    const rec = {} as Record<G4, { rush: number; rec: number }>;
    for (const g of groups) {
      const lr = lgRush[g] / teamGames;
      const lp = lgRec[g] / teamGames;
      rec[g] = {
        rush: lr > 0 ? (d.rush[g] + k * lr) / (n + k) / lr : 1,
        rec: lp > 0 ? (d.rec[g] + k * lp) / (n + k) / lp : 1,
      };
    }
    out.set(def, rec);
  }
  return out;
}

export function computePlayerUsage(opts: {
  plays: NflPlay[]; // current season, before target week
  weeks: NflPlayerWeek[]; // current season player weeks, before target week
  injuries: NflInjury[]; // injury report rows for the target week
  snaps: NflSnap[]; // current season snaps, before target week
  xtd: XtdTable;
}): Map<string, PlayerUsage[]> {
  const P = USAGE_PARAMS;
  const { plays, weeks, injuries, snaps, xtd } = opts;

  // Team game order (most recent first) → per-game weights.
  const teamGameOrder = new Map<string, string[]>();
  const gameWeek = new Map<string, number>();
  for (const p of plays) gameWeek.set(p.gameId, p.week);
  for (const p of plays) {
    const list = teamGameOrder.get(p.posteam) ?? [];
    if (!list.includes(p.gameId)) list.push(p.gameId);
    teamGameOrder.set(p.posteam, list);
  }
  const gameWeight = new Map<string, number>(); // `${team}|${gameId}`
  for (const [team, list] of teamGameOrder) {
    list.sort((a, b) => (gameWeek.get(b) ?? 0) - (gameWeek.get(a) ?? 0));
    list.forEach((g, i) => gameWeight.set(`${team}|${g}`, Math.pow(P.PLAYER_DECAY, i)));
  }

  // Player identity: latest team/position/name from weekly stats.
  const latest = new Map<string, NflPlayerWeek>();
  const gamesPlayed = new Map<string, Set<string>>();
  for (const w of weeks) {
    const cur = latest.get(w.playerId);
    if (!cur || w.week > cur.week || (w.week === cur.week && w.season > cur.season)) latest.set(w.playerId, w);
    if (w.carries + w.targets + w.attempts > 0) {
      const s = gamesPlayed.get(w.playerId) ?? new Set();
      s.add(w.gameId);
      gamesPlayed.set(w.playerId, s);
    }
  }

  // Accumulate per (team, player) and team totals.
  const playerAcc = new Map<string, Acc>(); // `${team}|${playerId}`
  const teamAcc = new Map<string, Acc>();
  const add = (team: string, pid: string, gid: string, fn: (a: Acc, w: number) => void) => {
    const w = gameWeight.get(`${team}|${gid}`) ?? 0;
    if (w === 0) return;
    const key = `${team}|${pid}`;
    const a = playerAcc.get(key) ?? emptyAcc();
    fn(a, w);
    playerAcc.set(key, a);
    const t = teamAcc.get(team) ?? emptyAcc();
    fn(t, w);
    teamAcc.set(team, t);
  };

  for (const p of plays) {
    if (p.yardline100 == null) continue;
    const b = bucketOf(p.yardline100);
    if (isRushAttempt(p)) {
      const xr = xtd.rush[b] ?? 0;
      add(p.posteam, p.rusherId!, p.gameId, (a, w) => {
        a.carries += w;
        if (p.yardline100! <= 20) a.rz += w;
        if (p.yardline100! <= 10) a.i10 += w;
        if (p.yardline100! <= 5) a.i5 += w;
        a.xR += w * xr;
        if (p.rushTd && p.tdTeam === p.posteam) a.rTd += w;
      });
    } else if (isTarget(p)) {
      const endZone = (p.airYards ?? 0) >= p.yardline100;
      const xp = (endZone ? xtd.ezTarget[b] : xtd.target[b]) ?? 0;
      add(p.posteam, p.receiverId!, p.gameId, (a, w) => {
        a.targets += w;
        if (p.yardline100! <= 20) a.rzT += w;
        if (endZone) a.ezT += w;
        a.xP += w * xp;
        if (p.passTd && p.tdTeam === p.posteam) a.pTd += w;
      });
    }
  }

  // Snap shares by normalized name + team.
  const snapByPlayer = new Map<string, { w: number; pct: number; recent: number[] }>();
  const snapsSorted = [...snaps].sort((a, b) => b.week - a.week);
  for (const s of snapsSorted) {
    const w = gameWeight.get(`${s.team}|${s.gameId}`);
    if (w == null) continue;
    const key = `${s.team}|${normalizeName(s.player)}`;
    const e = snapByPlayer.get(key) ?? { w: 0, pct: 0, recent: [] };
    e.w += w;
    e.pct += w * s.offensePct;
    if (e.recent.length < 2) e.recent.push(s.offensePct);
    snapByPlayer.set(key, e);
  }

  // Games with any offensive snaps, by team + name (catches WRs who played but saw no targets).
  const snapGames = new Map<string, Set<string>>();
  for (const s of snaps) {
    if (s.offensePct <= 0) continue;
    const key = `${s.team}|${normalizeName(s.player)}`;
    const set = snapGames.get(key) ?? new Set();
    set.add(s.gameId);
    snapGames.set(key, set);
  }

  const injuryById = new Map(injuries.map((i) => [i.playerId, i]));

  const byTeam = new Map<string, PlayerUsage[]>();
  for (const [key, a] of playerAcc) {
    const [team, pid] = key.split("|") as [string, string];
    const info = latest.get(pid);
    if (!info) continue;
    if (info.team !== team) continue; // traded/released: only count for his current team
    const group = positionGroup(info.position);
    if (group === "OTHER") continue;
    const t = teamAcc.get(team)!;

    const shares = {
      carry: div(a.carries, t.carries),
      target: div(a.targets, t.targets),
      i10: div(a.i10, t.i10),
      rzT: div(a.rzT, t.rzT),
      ezT: div(a.ezT, t.ezT),
      xR: div(a.xR, t.xR),
      xP: div(a.xP, t.xP),
      rTd: div(a.rTd, t.rTd),
      pTd: div(a.pTd, t.pTd),
    };
    const RW = P.RUSH_WEIGHTS, CW = P.REC_WEIGHTS;
    const baseRush = RW.xtd * shares.xR + RW.i10 * shares.i10 + RW.carries * shares.carry + RW.tds * shares.rTd;
    const baseRec = CW.xtd * shares.xP + CW.rzTargets * shares.rzT + CW.targets * shares.target + CW.ezTargets * shares.ezT + CW.tds * shares.pTd;
    if (baseRush + baseRec < P.MIN_SHARE) continue;

    const snap = snapByPlayer.get(`${team}|${normalizeName(info.name)}`);
    const snapPct = snap && snap.w > 0 ? snap.pct / snap.w : null;
    const recentSnapPct = snap?.recent.length ? snap.recent.reduce((s, v) => s + v, 0) / snap.recent.length : null;

    const factors: string[] = [];
    let status = { play: 1, role: 1 };
    const inj = injuryById.get(pid);
    if (inj?.status && P.STATUS[inj.status]) {
      status = P.STATUS[inj.status]!;
      factors.push(`${inj.status}${inj.injury ? ` (${inj.injury})` : ""}`);
    } else {
      // Missed recent team games without being on the report → likely IR/suspended/inactive.
      const order = teamGameOrder.get(team) ?? [];
      const played = new Set([
        ...(gamesPlayed.get(pid) ?? []),
        ...(snapGames.get(`${team}|${normalizeName(info.name)}`) ?? []),
      ]);
      const missedRecent = order.slice(0, 2).filter((g) => !played.has(g)).length;
      if (order[0] && !played.has(order[0])) {
        status = missedRecent >= 2 ? P.MISSED_TWO_PLUS : P.MISSED_LAST_GAME;
        factors.push(missedRecent >= 2 ? "Missed last 2+ games" : "Missed last game");
      }
    }

    const availability = status.play * status.role;

    // Snap trend: recent role growth/shrink (clamped).
    let trend = 1;
    if (snapPct && recentSnapPct != null && snapPct > 0.05 && availability > 0.5) {
      trend = Math.max(0.7, Math.min(1.35, recentSnapPct / snapPct));
      if (trend >= 1.12) factors.push(`Snap share trending up (${Math.round(recentSnapPct * 100)}%)`);
      if (trend <= 0.88) factors.push(`Snap share trending down (${Math.round(recentSnapPct * 100)}%)`);
    }
    if (shares.i10 >= 0.4 && group !== "QB") factors.push(`Goal-line back (${Math.round(shares.i10 * 100)}% of inside-10 carries)`);
    if (group === "QB" && shares.i10 >= 0.2) factors.push(`Rushing QB near the goal line (${Math.round(shares.i10 * 100)}% of inside-10 carries)`);
    if (shares.ezT >= 0.25) factors.push(`${Math.round(shares.ezT * 100)}% of team end-zone targets`);
    if (shares.rzT >= 0.25) factors.push(`${Math.round(shares.rzT * 100)}% of red-zone targets`);

    const list = byTeam.get(team) ?? [];
    list.push({
      playerId: pid,
      name: info.name,
      team,
      position: info.position,
      headshot: info.headshot,
      gamesPlayed: gamesPlayed.get(pid)?.size ?? 0,
      carries: +a.carries.toFixed(2),
      targets: +a.targets.toFixed(2),
      rzCarries: +a.rz.toFixed(2),
      i10Carries: +a.i10.toFixed(2),
      i5Carries: +a.i5.toFixed(2),
      rzTargets: +a.rzT.toFixed(2),
      ezTargets: +a.ezT.toFixed(2),
      rushTds: +a.rTd.toFixed(2),
      recTds: +a.pTd.toFixed(2),
      xRushTd: +a.xR.toFixed(3),
      xRecTd: +a.xP.toFixed(3),
      carryShare: shares.carry,
      targetShare: shares.target,
      i10CarryShare: shares.i10,
      rzTargetShare: shares.rzT,
      ezTargetShare: shares.ezT,
      xRushTdShare: shares.xR,
      xRecTdShare: shares.xP,
      snapPct,
      recentSnapPct,
      baseRushShare: baseRush * trend,
      baseRecShare: baseRec * trend,
      rushShare: 0,
      recShare: 0,
      availability,
      playProb: status.play,
      injuryStatus: inj?.status ?? null,
      injury: inj?.injury ?? null,
      factors,
    });
    byTeam.set(team, list);
  }

  // Flatten concentrated shares (TDs are noisy; raw shares overstate the
  // lead option and understate depth players). share^gamma, pool total kept.
  for (const list of byTeam.values()) {
    for (const key of ["baseRushShare", "baseRecShare"] as const) {
      // Departed/filtered players leave holes in the raw pool; normalize to a
      // fixed total so their opportunity flows to the current roster.
      const total = list.length ? P.POOL_TOTAL : 0;
      const flat = list.map((p) => Math.pow(p[key], P.SHARE_GAMMA));
      const flatTotal = flat.reduce((s, v) => s + v, 0);
      if (flatTotal > 0) list.forEach((p, i) => (p[key] = (flat[i]! * total) / flatTotal));
    }
  }

  // Apply availability and redistribute vacated share.
  for (const list of byTeam.values()) {
    for (const kind of ["Rush", "Rec"] as const) {
      const baseKey = `base${kind}Share` as const;
      const outKey = kind === "Rush" ? "rushShare" : "recShare";
      const totalBase = list.reduce((s, p) => s + p[baseKey], 0);
      const vacatedByGroup = new Map<string, number>();
      let vacated = 0;
      for (const p of list) {
        const lost = p[baseKey] * (1 - p.availability);
        p[outKey] = p[baseKey] * p.availability;
        vacated += lost;
        const g = positionGroup(p.position);
        vacatedByGroup.set(g, (vacatedByGroup.get(g) ?? 0) + lost);
      }
      if (vacated > 0) {
        const healthy = list.filter((p) => p.availability >= 0.8);
        const healthyTotal = healthy.reduce((s, p) => s + p[outKey], 0);
        for (const [g, lost] of vacatedByGroup) {
          const same = healthy.filter((p) => positionGroup(p.position) === g);
          const sameTotal = same.reduce((s, p) => s + p[outKey], 0);
          const toSame = sameTotal > 0 ? lost * P.SAME_POSITION_REDISTRIBUTION : 0;
          if (sameTotal > 0) for (const p of same) p[outKey] += (toSame * p[outKey]) / sameTotal;
          const rest = lost - toSame;
          const denom = healthyTotal + toSame;
          if (denom > 0) for (const p of healthy) p[outKey] += (rest * p[outKey]) / denom;
        }
        // keep the team pool size unchanged
        const after = list.reduce((s, p) => s + p[outKey], 0);
        if (after > 0) for (const p of list) p[outKey] *= totalBase / after;
      }
    }
  }

  return byTeam;
}

// Opponent-specific shares for a game: scale by the defense's TDs-allowed
// profile by position, renormalized so each pool's total is unchanged.
export function matchupShares(
  usage: PlayerUsage[],
  oppFactors: Record<"QB" | "RB" | "WR" | "TE", { rush: number; rec: number }> | undefined
): { rush: Map<string, number>; rec: Map<string, number> } {
  const rush = new Map<string, number>();
  const rec = new Map<string, number>();
  const rushTotal = usage.reduce((s, p) => s + p.rushShare, 0);
  const recTotal = usage.reduce((s, p) => s + p.recShare, 0);
  let r2 = 0, c2 = 0;
  for (const p of usage) {
    const g = positionGroup(p.position);
    const f = g !== "OTHER" ? oppFactors?.[g] : undefined;
    const rs = p.rushShare * (f ? Math.max(0.6, Math.min(1.5, f.rush)) : 1);
    const cs = p.recShare * (f ? Math.max(0.6, Math.min(1.5, f.rec)) : 1);
    rush.set(p.playerId, rs);
    rec.set(p.playerId, cs);
    r2 += rs;
    c2 += cs;
  }
  for (const [k, v] of rush) rush.set(k, r2 > 0 ? (v * rushTotal) / r2 : 0);
  for (const [k, v] of rec) rec.set(k, c2 > 0 ? (v * recTotal) / c2 : 0);
  return { rush, rec };
}
