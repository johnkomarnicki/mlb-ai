// Checks the server's TypeScript NBA model against the Python reference.
// NBA_DATA_DIR must hold nba_schedule_2027.csv, team_box_2027.csv and
// player_box_2027.csv. Run:
//   npx esbuild scripts/nba/parity.ts --bundle --platform=node --format=cjs --outfile=/tmp/nbaparity.cjs && node /tmp/nbaparity.cjs
import { readFileSync } from "node:fs";
import { loadNbaSchedule, loadNbaTeamGames, loadNbaPlayerGames } from "../../server/utils/nba/data";
import { fitNbaRatings, lineupHistory, restDays } from "../../server/utils/nba/team";
import { playerStates } from "../../server/utils/nba/players";
import { nbaPriors } from "../../server/utils/nba/model";

const ref = JSON.parse(readFileSync(process.env.NBA_REF ?? "scripts/nba/ref_20261207.json", "utf8"));
(async () => {
  const t0 = Date.now();
  const schedule = await loadNbaSchedule(2027);
  const teamGames = await loadNbaTeamGames(2027, schedule);
  const playerGames = await loadNbaPlayerGames(2027);
  const priors = nbaPriors(2027);
  const date = "2026-12-07";
  const rest = restDays(teamGames);
  const { lu } = lineupHistory(teamGames, playerGames, priors.player, date);
  const r = fitNbaRatings(teamGames, date, priors.team, rest, lu);
  console.log("load+fit", Date.now() - t0, "ms; games", teamGames.filter((g) => g.date < date).length);
  console.log("mu", r.mu.toFixed(4), "ref", ref.mu.toFixed(4), "tau", r.tau.toFixed(4), "ref", ref.tau.toFixed(4));
  let maxR = 0;
  for (const [id, v] of Object.entries(ref.ratings) as [string, number[]][]) {
    const t = r.teams.get(Number(id))!;
    maxR = Math.max(maxR, Math.abs(t.o - v[0]!), Math.abs(t.d - v[1]!), Math.abs(t.t - v[2]!));
  }
  console.log("ratings max diff", maxR.toFixed(4));
  let maxL = 0, maxRest = 0;
  for (const [id, v] of Object.entries(ref.lu) as [string, number[]][]) {
    const l = lu.get(Number(id)) ?? { h: NaN, a: NaN };
    maxL = Math.max(maxL, Math.abs(l.h - v[0]!), Math.abs(l.a - v[1]!));
    const rr = rest.get(Number(id))!, rv = ref.rest[id];
    maxRest = Math.max(maxRest, Math.abs(rr.h - rv[0]), Math.abs(rr.a - rv[1]));
  }
  console.log("lineup max diff", maxL.toFixed(4), "rest max diff", maxRest);
  const valid = new Set(teamGames.map((g) => g.gameId));
  const dateOf = new Map(teamGames.map((g) => [g.gameId, g.date]));
  let maxP = 0, n = 0;
  for (const [id, v] of Object.entries(ref.players_lastgame) as [string, any][]) {
    const d = dateOf.get(v.game_id);
    if (!d) continue;
    const s = playerStates(playerGames, valid, priors.player, d).get(Number(id));
    if (!s) { console.log("missing", id); continue; }
    n++;
    const diffs = [s.expMinRaw - v.exp_min_raw, s.rates.points - v.points_rate, s.rates.rebounds - v.rebounds_rate, s.rates.assists - v.assists_rate, s.gp - v.gp];
    maxP = Math.max(maxP, ...diffs.map(Math.abs));
  }
  console.log("players checked", n, "max diff", maxP.toFixed(5));
})();
