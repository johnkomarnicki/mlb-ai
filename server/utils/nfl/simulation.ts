// Drive-level Monte Carlo for an NFL game.
//
// Each simulated game alternates possessions. Every drive ends in a TD, FG,
// a defensive/return TD for the other side, a safety, or nothing, using the
// matchup-specific per-drive probabilities from gameModel. TDs are split
// into rush vs pass (with in-game script: teams protecting a late lead run
// more, trailing teams throw more) and credited to a player by his
// opportunity share, so player anytime-TD probabilities come out of the same
// simulated games as the score — correlated with game script and pace.

export type DriveProbs = { td: number; fg: number; oppTd: number; safety: number };

export type SimTeamInput = {
  team: string;
  drive: DriveProbs;
  rushTdProb: number; // P(an offensive TD is a rushing TD), pre-script
  rushShares: [string, number][]; // playerId → share of team rushing TDs
  recShares: [string, number][]; // playerId → share of team receiving TDs
};

export type SimInput = {
  home: SimTeamInput;
  away: SimTeamInput;
  drivesPerTeam: number;
  allowTies: boolean;
  iterations?: number;
  spreadLine?: number | null; // + = home favored (for cover probability)
  totalLine?: number | null;
};

export type PlayerSimResult = { anytime: number; twoPlus: number; mean: number; rushMean: number; recMean: number };

export type SimOutput = {
  iterations: number;
  winProbHome: number; // ties excluded (moneyline pushes)
  tieProb: number;
  avgHome: number;
  avgAway: number;
  medianHome: number;
  medianAway: number;
  marginStd: number;
  totalStd: number;
  homeCoverProb: number | null;
  overProb: number | null;
  topScores: { score: string; pct: number }[]; // away-home
  marginBuckets: { margin: number; pct: number }[]; // home margin, clipped ±28
  teamTds: { home: { rush: number; pass: number; def: number }; away: { rush: number; pass: number; def: number } };
  players: Map<string, PlayerSimResult>;
  /** For each player, one bit per simulated game: did he score? (for parlay joint odds) */
  tdBits: Map<string, Uint8Array>;
};

const DEFAULT_ITERATIONS = 10000;

function cumulative(shares: [string, number][]) {
  const total = shares.reduce((s, [, v]) => s + v, 0);
  const ids: string[] = [];
  const cum: number[] = [];
  let run = 0;
  for (const [id, v] of shares) {
    if (v <= 0) continue;
    run += v;
    ids.push(id);
    cum.push(run);
  }
  // Remainder (unmodeled players) gets whatever share isn't assigned.
  return { ids, cum, total: Math.max(total, 1) };
}

function pick(c: { ids: string[]; cum: number[]; total: number }): number {
  const r = Math.random() * c.total;
  for (let i = 0; i < c.cum.length; i++) if (r < c.cum[i]!) return i;
  return -1;
}

function gaussian(): number {
  const u = Math.random() || 1e-12;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}

function tdPoints(): number {
  const r = Math.random();
  if (r < 0.08) return Math.random() < 0.48 ? 8 : 6; // two-point try
  return Math.random() < 0.955 ? 7 : 6; // PAT
}

export function simulateNflGame(input: SimInput): SimOutput {
  const N = input.iterations ?? DEFAULT_ITERATIONS;
  const sides = [input.home, input.away] as const;
  const rushC = sides.map((s) => cumulative(s.rushShares));
  const recC = sides.map((s) => cumulative(s.recShares));
  const playerIndex = new Map<string, number>();
  const playerIds: string[] = [];
  for (const s of sides) {
    for (const [id] of [...s.rushShares, ...s.recShares]) {
      if (!playerIndex.has(id)) {
        playerIndex.set(id, playerIds.length);
        playerIds.push(id);
      }
    }
  }
  const P = playerIds.length;
  const anyCount = new Int32Array(P);
  const twoCount = new Int32Array(P);
  const tdSum = new Float64Array(P);
  const rushSum = new Float64Array(P);
  const recSum = new Float64Array(P);
  const runTds = new Int32Array(P);
  const bits = Array.from({ length: P }, () => new Uint8Array(Math.ceil(N / 8)));
  const touched: number[] = [];
  // map side-local cumulative index → global index
  const rushIdx = rushC.map((c) => c.ids.map((id) => playerIndex.get(id)!));
  const recIdx = recC.map((c) => c.ids.map((id) => playerIndex.get(id)!));

  const homeScores = new Int32Array(N);
  const awayScores = new Int32Array(N);
  let homeWins = 0, awayWins = 0, ties = 0, cover = 0, coverN = 0, over = 0, overN = 0;
  const tdTot = [{ rush: 0, pass: 0, def: 0 }, { rush: 0, pass: 0, def: 0 }];
  const scoreCounts = new Map<string, number>();
  const marginCounts = new Map<number, number>();

  const credit = (gi: number, rushing: boolean) => {
    if (runTds[gi] === 0) touched.push(gi);
    runTds[gi]!++;
    if (rushing) rushSum[gi]!++;
    else recSum[gi]!++;
  };

  const runDrive = (side: 0 | 1, score: number[], totalDrives: number, driveNo: number) => {
    const s = sides[side];
    const d = s.drive;
    const r = Math.random();
    if (r < d.td) {
      score[side]! += tdPoints();
      // Game script: late in the game, leaders run more and trailers pass more.
      let rushP = s.rushTdProb;
      if (driveNo > totalDrives * 0.6) {
        const lead = score[side]! - score[1 - side]!;
        if (lead >= 9) rushP += 0.1;
        else if (lead <= -9) rushP -= 0.12;
      }
      rushP = Math.max(0.1, Math.min(0.85, rushP));
      const rushing = Math.random() < rushP;
      if (rushing) {
        tdTot[side]!.rush++;
        const i = pick(rushC[side]!);
        if (i >= 0) credit(rushIdx[side]![i]!, true);
      } else {
        tdTot[side]!.pass++;
        const i = pick(recC[side]!);
        if (i >= 0) credit(recIdx[side]![i]!, false);
      }
    } else if (r < d.td + d.fg) {
      score[side]! += 3;
    } else if (r < d.td + d.fg + d.oppTd) {
      score[1 - side]! += 7;
      tdTot[1 - side]!.def++;
    } else if (r < d.td + d.fg + d.oppTd + d.safety) {
      score[1 - side]! += 2;
    }
  };

  for (let it = 0; it < N; it++) {
    const score = [0, 0];
    const total = Math.max(14, Math.round(input.drivesPerTeam * 2 + gaussian() * 1.6));
    let side: 0 | 1 = Math.random() < 0.5 ? 0 : 1;
    for (let dn = 0; dn < total; dn++) {
      runDrive(side, score, total, dn);
      side = (1 - side) as 0 | 1;
    }
    if (score[0] === score[1]) {
      // Overtime: each side gets a possession, then sudden death.
      let first: 0 | 1 = Math.random() < 0.5 ? 0 : 1;
      runDrive(first, score, total, total);
      runDrive((1 - first) as 0 | 1, score, total, total);
      let extra = 0;
      while (score[0] === score[1] && extra < (input.allowTies ? 3 : 40)) {
        runDrive(first, score, total, total);
        if (score[0] !== score[1]) break;
        runDrive((1 - first) as 0 | 1, score, total, total);
        extra++;
      }
    }

    const [h, a] = score as [number, number];
    homeScores[it] = h;
    awayScores[it] = a;
    if (h > a) homeWins++;
    else if (a > h) awayWins++;
    else ties++;
    const key = `${a}-${h}`;
    scoreCounts.set(key, (scoreCounts.get(key) ?? 0) + 1);
    const m = Math.max(-28, Math.min(28, h - a));
    marginCounts.set(m, (marginCounts.get(m) ?? 0) + 1);
    if (input.spreadLine != null) {
      const adj = h - a - input.spreadLine;
      if (adj !== 0) {
        coverN++;
        if (adj > 0) cover++;
      }
    }
    if (input.totalLine != null) {
      const t = h + a - input.totalLine;
      if (t !== 0) {
        overN++;
        if (t > 0) over++;
      }
    }

    for (const gi of touched) {
      const c = runTds[gi]!;
      anyCount[gi]!++;
      bits[gi]![it >> 3]! |= 1 << (it & 7);
      if (c >= 2) twoCount[gi]!++;
      tdSum[gi]! += c;
      runTds[gi] = 0;
    }
    touched.length = 0;
  }

  const mean = (arr: Int32Array) => arr.reduce((s, v) => s + v, 0) / arr.length;
  const med = (arr: Int32Array) => {
    const s = Array.from(arr).sort((x, y) => x - y);
    return s[Math.floor(s.length / 2)]!;
  };
  const avgHome = mean(homeScores);
  const avgAway = mean(awayScores);
  let mVar = 0, tVar = 0;
  const avgTotal = avgHome + avgAway;
  for (let i = 0; i < N; i++) {
    mVar += (homeScores[i]! - awayScores[i]! - (avgHome - avgAway)) ** 2;
    tVar += (homeScores[i]! + awayScores[i]! - avgTotal) ** 2;
  }

  const players = new Map<string, PlayerSimResult>();
  playerIds.forEach((id, i) => {
    players.set(id, {
      anytime: anyCount[i]! / N,
      twoPlus: twoCount[i]! / N,
      mean: tdSum[i]! / N,
      rushMean: rushSum[i]! / N,
      recMean: recSum[i]! / N,
    });
  });

  return {
    iterations: N,
    winProbHome: homeWins + awayWins > 0 ? homeWins / (homeWins + awayWins) : 0.5,
    tieProb: ties / N,
    avgHome: +avgHome.toFixed(2),
    avgAway: +avgAway.toFixed(2),
    medianHome: med(homeScores),
    medianAway: med(awayScores),
    marginStd: +Math.sqrt(mVar / N).toFixed(2),
    totalStd: +Math.sqrt(tVar / N).toFixed(2),
    homeCoverProb: coverN ? cover / coverN : null,
    overProb: overN ? over / overN : null,
    topScores: [...scoreCounts.entries()]
      .sort((x, y) => y[1] - x[1])
      .slice(0, 10)
      .map(([score, c]) => ({ score, pct: +((c / N) * 100).toFixed(2) })),
    marginBuckets: [...marginCounts.entries()]
      .sort((x, y) => x[0] - y[0])
      .map(([margin, c]) => ({ margin, pct: +((c / N) * 100).toFixed(2) })),
    teamTds: {
      home: { rush: tdTot[0]!.rush / N, pass: tdTot[0]!.pass / N, def: tdTot[0]!.def / N },
      away: { rush: tdTot[1]!.rush / N, pass: tdTot[1]!.pass / N, def: tdTot[1]!.def / N },
    },
    players,
    tdBits: new Map(playerIds.map((id, i) => [id, bits[i]!])),
  };
}
