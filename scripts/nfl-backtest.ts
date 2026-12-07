// Walk-forward backtest of the NFL model. For every week, predictions are made
// using only data from before that week, then scored against final results
// and nflverse's closing lines.
//
// Usage (needs the nflverse files downloaded into a folder):
//   npx esbuild scripts/nfl-backtest.ts --bundle --platform=node --format=esm --outfile=/tmp/bt.mjs
//   NFL_DATA_DIR=/path/to/nflverse-files node /tmp/bt.mjs 2026 2 12
//
// Files needed in NFL_DATA_DIR: games.csv, play_by_play_<S>.csv.gz,
// stats_player_week_<S>.csv, stats_player_week_<S-1>.csv, stats_team_week_<S-1>.csv, injuries_<S>.csv,
// snap_counts_<S>.csv (and play_by_play_<S-1>.csv.gz for the xTD table, optional).
//
// Tunables can be overridden with NFL_PARAMS='{"GAME_PARAMS":{"HOME_FIELD_PTS":2}}'.

import { existsSync } from "node:fs";
import {
  loadSchedule, loadPlayByPlay, loadPlayerWeeks, loadTeamWeeks, loadInjuries, loadSnapCounts,
} from "../server/utils/nfl/data";
import { runNflWeek, BLEND_PARAMS } from "../server/utils/nfl/model";
import { RATING_PARAMS } from "../server/utils/nfl/teamRatings";
import { GAME_PARAMS } from "../server/utils/nfl/gameModel";
import { USAGE_PARAMS } from "../server/utils/nfl/playerUsage";
import { devigTwoWay, expectedValue, americanToDecimal } from "../server/utils/nfl/market";
import { settleBet, BET_RULES } from "../server/utils/nfl/bets";

const overrides = JSON.parse(process.env.NFL_PARAMS ?? "{}");
for (const [name, target] of Object.entries({ RATING_PARAMS, GAME_PARAMS, USAGE_PARAMS, BLEND_PARAMS, BET_RULES })) {
  if (overrides[name]) Object.assign(target, overrides[name]);
}

const season = Number(process.argv[2] ?? 2026);
const fromWeek = Number(process.argv[3] ?? 2);
const toWeek = Number(process.argv[4] ?? 12);
const iterations = Number(process.env.NFL_ITERS ?? 4000);
const dir = process.env.NFL_DATA_DIR!;

const [schedule, plays, playerWeeks, priorPlayerWeeks, priorTeamWeeks, injuries, snaps] = await Promise.all([
  loadSchedule([season]),
  loadPlayByPlay(season),
  loadPlayerWeeks(season),
  loadPlayerWeeks(season - 1).catch(() => []),
  loadTeamWeeks(season - 1).catch(() => []),
  loadInjuries(season),
  loadSnapCounts(season),
]);
const xtdPlays = existsSync(`${dir}/play_by_play_${season - 1}.csv.gz`) ? await loadPlayByPlay(season - 1) : [];

const best = { bets: 0, units: 0, wins: 0, losses: 0, pushes: 0, byType: {} as Record<string, { n: number; units: number }> };

const ll = (p: number, y: number) => -(y * Math.log(Math.max(1e-6, p)) + (1 - y) * Math.log(Math.max(1e-6, 1 - p)));
const g = { n: 0, llModel: 0, llMarket: 0, brierModel: 0, brierMarket: 0, ats: 0, atsN: 0, marginErr: 0, mktMarginErr: 0, totalErr: 0, totalBias: 0, mktTotalErr: 0, ou: 0, ouN: 0, bets: 0, profit: 0, pickRight: 0, blends: new Map<number, number>() };
const tdRows: { p: number; y: number; base: number }[] = [];

for (let week = fromWeek; week <= toWeek; week++) {
  const { games, players } = await runNflWeek(
    { season, week, schedule, plays, xtdPlays, priorTeamWeeks, playerWeeks, priorPlayerWeeks, injuries, snaps },
    { iterations }
  );
  for (const p of games) {
    const s = schedule.find((x) => x.gameId === p.gameId)!;
    if (s.homeScore == null || s.awayScore == null) continue;
    // Best bet (ML/spread/total or none), flat 1u at the stored (closing) price.
    if (p.bestBetType && p.bestBetSide && p.bestBetOdds != null) {
      const r = settleBet({ type: p.bestBetType, side: p.bestBetSide, line: p.bestBetLine }, s.homeScore, s.awayScore);
      const u = r === "win" ? americanToDecimal(p.bestBetOdds)! - 1 : r === "loss" ? -1 : 0;
      best.bets++;
      best.units += u;
      if (r === "win") best.wins++;
      else if (r === "loss") best.losses++;
      else best.pushes++;
      const t = (best.byType[p.bestBetType] ??= { n: 0, units: 0 });
      t.n++;
      t.units += u;
    }
    if (s.homeScore === s.awayScore) continue;
    const y = s.homeScore > s.awayScore ? 1 : 0;
    const mkt = devigTwoWay(s.homeMoneyline, s.awayMoneyline);
    g.n++;
    g.llModel += ll(p.winProbHome, y);
    g.brierModel += (p.winProbHome - y) ** 2;
    if ((p.winProbHome >= 0.5 ? 1 : 0) === y) g.pickRight++;
    if (mkt != null) {
      g.llMarket += ll(mkt, y);
      g.brierMarket += (mkt - y) ** 2;
      for (const w of [0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1]) {
        g.blends.set(w, (g.blends.get(w) ?? 0) + ll(w * p.winProbHome + (1 - w) * mkt, y));
      }
      // Flat 1u ML bet when blended EV > 2% at the closing price.
      const blend = p.blendedHomeProb;
      const evH = expectedValue(blend, s.homeMoneyline), evA = expectedValue(1 - blend, s.awayMoneyline);
      const best = Math.max(evH ?? -1, evA ?? -1);
      if (best > 0.02) {
        g.bets++;
        const home = (evH ?? -1) >= (evA ?? -1);
        const odds = home ? s.homeMoneyline! : s.awayMoneyline!;
        const won = home ? y === 1 : y === 0;
        g.profit += won ? (odds > 0 ? odds / 100 : 100 / -odds) : -1;
      }
    }
    const margin = s.homeScore - s.awayScore;
    const total = s.homeScore + s.awayScore;
    g.marginErr += Math.abs(p.projSpread - margin);
    if (s.spreadLine != null) {
      g.mktMarginErr += Math.abs(s.spreadLine - margin);
      const ats = margin - s.spreadLine;
      if (ats !== 0 && p.projSpread !== s.spreadLine) {
        g.atsN++;
        if ((p.projSpread > s.spreadLine) === (ats > 0)) g.ats++;
      }
    }
    g.totalErr += Math.abs(p.projTotal - total);
    g.totalBias += p.projTotal - total;
    if (s.totalLine != null) {
      g.mktTotalErr += Math.abs(s.totalLine - total);
      const d = total - s.totalLine;
      if (d !== 0 && p.projTotal !== s.totalLine) {
        g.ouN++;
        if ((p.projTotal > s.totalLine) === (d > 0)) g.ou++;
      }
    }
  }

  // Player TDs vs actual
  const actual = new Map<string, number>();
  for (const w of playerWeeks) if (w.week === week) actual.set(`${w.gameId}|${w.playerId}`, w.rushingTds + w.receivingTds);
  // Baseline: player's own TDs per game so far (Poisson), shrunk lightly.
  const prior = new Map<string, { td: number; g: number }>();
  for (const w of playerWeeks) {
    if (w.week >= week) continue;
    const e = prior.get(w.playerId) ?? { td: 0, g: 0 };
    e.td += w.rushingTds + w.receivingTds;
    e.g++;
    prior.set(w.playerId, e);
  }
  for (const pl of players) {
    const a = actual.get(`${pl.gameId}|${pl.playerId}`);
    if (a == null) continue; // didn't play
    const pr = prior.get(pl.playerId) ?? { td: 0, g: 0 };
    const rate = (pr.td + 0.25) / (pr.g + 1);
    tdRows.push({ p: pl.anytimeProb, y: a > 0 ? 1 : 0, base: 1 - Math.exp(-rate) });
  }
  process.stderr.write(`week ${week} done (${games.length} games, ${players.length} players)\n`);
}

const r = (x: number, d = 4) => +x.toFixed(d);
console.log(JSON.stringify({
  season, weeks: `${fromWeek}-${toWeek}`, games: g.n,
  winPickAccuracy: r(g.pickRight / g.n),
  logLoss: { model: r(g.llModel / g.n), market: r(g.llMarket / g.n) },
  brier: { model: r(g.brierModel / g.n), market: r(g.brierMarket / g.n) },
  blendLogLoss: Object.fromEntries([...g.blends].map(([w, v]) => [w, r(v / g.n)])),
  marginMAE: { model: r(g.marginErr / g.n, 2), market: r(g.mktMarginErr / g.n, 2) },
  atsVsClose: `${g.ats}/${g.atsN} (${r((100 * g.ats) / g.atsN, 1)}%)`,
  totalMAE: { model: r(g.totalErr / g.n, 2), market: r(g.mktTotalErr / g.n, 2), modelBias: r(g.totalBias / g.n, 2) },
  ouVsClose: `${g.ou}/${g.ouN} (${r((100 * g.ou) / g.ouN, 1)}%)`,
  mlBetsAtClose: { bets: g.bets, units: r(g.profit, 2), roi: g.bets ? r(g.profit / g.bets, 3) : null },
  bestBetsAtClose: {
    bets: best.bets,
    record: `${best.wins}-${best.losses}-${best.pushes}`,
    units: r(best.units, 2),
    roi: best.bets ? r(best.units / best.bets, 3) : null,
    byType: Object.fromEntries(Object.entries(best.byType).map(([k, v]) => [k, { n: v.n, units: r(v.units, 2) }])),
  },
}, null, 1));

// TD calibration
const n = tdRows.length;
const brier = tdRows.reduce((s, x) => s + (x.p - x.y) ** 2, 0) / n;
const brierBase = tdRows.reduce((s, x) => s + (x.base - x.y) ** 2, 0) / n;
const llT = tdRows.reduce((s, x) => s + ll(x.p, x.y), 0) / n;
const llB = tdRows.reduce((s, x) => s + ll(x.base, x.y), 0) / n;
const buckets = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 1];
const cal = buckets.slice(0, -1).map((lo, i) => {
  const hi = buckets[i + 1]!;
  const rows = tdRows.filter((x) => x.p >= lo && x.p < hi);
  return { bucket: `${lo}-${hi}`, n: rows.length, predicted: rows.length ? r(rows.reduce((s, x) => s + x.p, 0) / rows.length, 3) : null, actual: rows.length ? r(rows.reduce((s, x) => s + x.y, 0) / rows.length, 3) : null };
});
console.log(JSON.stringify({ tdPlayerGames: n, brier: { model: r(brier), baseline: r(brierBase) }, logLoss: { model: r(llT), baseline: r(llB) }, calibration: cal }, null, 1));
