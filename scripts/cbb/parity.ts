// Checks the server's TypeScript model against the Python reference
// predictions (ref_20261207.json). Run with CBB_DATA_DIR pointing at a folder
// holding mbb_schedule_2027.csv and team_box_2027.csv:
//   npx esbuild scripts/cbb/parity.ts --bundle --platform=node --outfile=/tmp/parity.cjs && node /tmp/parity.cjs
import { readFileSync } from "node:fs";
import { loadCbbSchedule, loadCbbBoxGames } from "../../server/utils/cbb/data";
import { fitCbbRatings, projectCbbGame } from "../../server/utils/cbb/ratings";
import { cbbPriors } from "../../server/utils/cbb/model";

const ref = JSON.parse(readFileSync(process.env.CBB_REF ?? "scripts/cbb/ref_20261207.json", "utf8"));
const main = async () => {
  const t0 = Date.now();
  const schedule = await loadCbbSchedule(2027);
  const box = await loadCbbBoxGames(2027, schedule);
  const t1 = Date.now();
  const { priors } = cbbPriors(2027);
  const r = fitCbbRatings(box, "2026-12-07", priors);
  const t2 = Date.now();
  console.log("load", t1 - t0, "ms fit", t2 - t1, "ms", "games", box.filter((g) => g.date < "2026-12-07").length, "mu", r.mu.toFixed(3), "ref", ref.mu.toFixed(3), "tau", r.tau.toFixed(3), "ref", ref.tau.toFixed(3));
  const byId = new Map(schedule.map((g) => [String(g.gameId), g]));
  let maxDiff = 0;
  for (const x of ref.games) {
    const g = byId.get(x.game_id)!;
    const p = projectCbbGame(r, priors, g.home.id, g.away.id, g.neutral);
    const d = Math.max(Math.abs(p.home - x.ph), Math.abs(p.away - x.pa), Math.abs(p.poss - x.poss));
    maxDiff = Math.max(maxDiff, d);
    console.log(x.home.padEnd(32), p.home.toFixed(2), x.ph, "|", x.away.padEnd(32), p.away.toFixed(2), x.pa);
  }
  console.log("max abs diff", maxDiff.toFixed(3));
};
main();
