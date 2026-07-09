import { Database } from "../../database.types";
import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import { computeFIP, isDayGame } from "../utils/mlbStatsHelpers";

export default defineEventHandler(async (event) => {
  const client = await serverSupabaseServiceRole<Database>(event);

  const yesterday = DateTime.now().minus({ days: 1 }).toFormat("yyyy-MM-dd");
  const scheduleRes = await $fetch(
    `https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=${yesterday}`
  );

  const convertIP = (ip: string | number): number => {
    if (typeof ip === "string" && ip.includes(".")) {
      const [whole, part] = ip.split(".").map(Number);
      return whole + part / 3;
    }
    return Number(ip) || 0;
  };

  for (const date of scheduleRes.dates || []) {
    for (const game of date.games || []) {
      if (game.status?.detailedState !== "Final") {
        console.log(
          `⏭️ Skipping Game ${game.gamePk} - Status: ${game.status?.detailedState}`
        );
        continue;
      }

      const gameId = game.gamePk;

      const gameDateEST = DateTime.fromISO(game.gameDate, { zone: "utc" })
        .setZone("America/New_York")
        .toISODate();

      const homeTeam = game.teams.home.team;
      const awayTeam = game.teams.away.team;

      const homeScore = game.teams.home.score;
      const awayScore = game.teams.away.score;

      await client.from("games").upsert(
        {
          gameId,
          gameDate: gameDateEST,
          isDayGame: isDayGame(game.gameDate),
          homeId: homeTeam.id,
          homeTeam: homeTeam.name,
          awayId: awayTeam.id,
          awayTeam: awayTeam.name,
          homeScore,
          awayScore,
          finalScore:
            homeScore != null && awayScore != null
              ? homeScore + awayScore
              : null,
          homeWin:
            homeScore != null && awayScore != null
              ? homeScore > awayScore
              : null,
        },
        { onConflict: "gameId" }
      );

      const boxscore = await $fetch(
        `https://statsapi.mlb.com/api/v1/game/${gameId}/boxscore`
      );

      for (const teamKey of ["home", "away"] as const) {
        const teamBox = boxscore.teams[teamKey];
        const pitcherIds = teamBox.pitchers || [];
        const startingPitcherId = pitcherIds[0];
        const teamName = teamKey === "home" ? homeTeam.name : awayTeam.name;
        const teamId = teamKey === "home" ? homeTeam.id : awayTeam.id;

        // Persist every pitcher (starter + relievers) so bullpen availability
        // queries have per-outing rows to scan. Unique conflict key is
        // (gameId, pitcherId) — see migration.
        const pitcherRows: any[] = [];
        let bullpen_ip = 0,
          bullpen_so = 0,
          bullpen_bb = 0,
          bullpen_er = 0,
          bullpen_hits = 0;

        for (const p of Object.values(teamBox.players)) {
          if (p.position.code !== "1" || !p.stats?.pitching) continue;
          const stat = p.stats.pitching;
          const ip = convertIP(stat.inningsPitched);
          if (ip <= 0) continue;
          const isStarter = p.person?.id === startingPitcherId;
          const hr = stat.homeRuns || 0;
          const bb = stat.baseOnBalls || 0;
          const so = stat.strikeOuts || 0;
          const er = stat.earnedRuns || 0;
          const hits = stat.hits || 0;

          pitcherRows.push({
            gameId,
            gameDate: gameDateEST,
            pitcherId: p.person.id,
            pitcherName: p.person.fullName,
            team: teamKey,
            teamId,
            teamName,
            era: +((er / ip) * 9).toFixed(2),
            whip: +((bb + hits) / ip).toFixed(2),
            so9: +((so / ip) * 9).toFixed(2),
            bb9: +((bb / ip) * 9).toFixed(2),
            hr9: +((hr / ip) * 9).toFixed(2),
            fip: computeFIP(hr, bb, so, ip),
            inningsPitched: ip,
            wins: stat.wins || 0,
            losses: stat.losses || 0,
            isStarter,
          });

          if (!isStarter) {
            bullpen_ip += ip;
            bullpen_so += so;
            bullpen_bb += bb;
            bullpen_er += er;
            bullpen_hits += hits;
          }
        }

        if (pitcherRows.length) {
          await client
            .from("pitcherStats")
            .upsert(pitcherRows, { onConflict: "gameId,pitcherId" });
        }

        const batting = teamBox.teamStats?.batting || {};
        const fielding = teamBox.teamStats?.fielding || {};

        const { data, error } = await client
          .from("teamStats")
          .upsert(
            {
              gameId,
              gameDate: gameDateEST,
              teamId,
              teamName,
              isHome: teamKey === "home",
              battingAvg: +batting.avg || 0,
              obp: +batting.obp || 0,
              slg: +batting.slg || 0,
              ops: +batting.ops || 0,
              runsPerGame: +batting.runs || 0,
              strikeoutsPerGame: +batting.strikeOuts || 0,
              walksPerGame: +batting.baseOnBalls || 0,
              rbiPerGame: +batting.rbi || 0,
              hitsPerGame: +batting.hits || 0,
              homeRunsPerGame: +batting.homeRuns || 0,
              leftOnBase: +batting.leftOnBase || 0,
              bullpenInningsPitched: bullpen_ip,
              bullpenEra: bullpen_ip
                ? +((bullpen_er / bullpen_ip) * 9).toFixed(2)
                : null,
              bullpenWhip: bullpen_ip
                ? +((bullpen_bb + bullpen_hits) / bullpen_ip).toFixed(2)
                : null,
              bullpenSo9: bullpen_ip
                ? +((bullpen_so / bullpen_ip) * 9).toFixed(2)
                : null,
              errorsPerGame: +teamBox.errors || 0,
              defEfficiency: +fielding.fieldingPercentage || 0,
            },
            { onConflict: "gameId, teamId" }
          )
          .select("*");
      }
    }
  }

  return { success: true };
});
