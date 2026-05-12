// Extracts the confirmed batting order for one side of a game from the
// MLB live feed JSON we already fetch in getMLBDailyMatchUps. Returns null
// if the lineup hasn't been posted yet (common >4 hours before first pitch),
// in which case the prompt should fall back to team-level splits.

type LineupEntry = {
  order: number;
  id: number;
  name: string;
  batSide: "L" | "R" | "S" | null;
  position: string | null;
};

export function extractLineup(
  liveJson: any,
  side: "home" | "away"
): LineupEntry[] | null {
  const battingOrder: number[] | undefined =
    liveJson?.liveData?.boxscore?.teams?.[side]?.battingOrder;
  if (!Array.isArray(battingOrder) || battingOrder.length === 0) return null;

  const players = liveJson?.gameData?.players ?? {};

  const out: LineupEntry[] = [];
  for (let i = 0; i < battingOrder.length; i++) {
    const id = battingOrder[i];
    const player = players[`ID${id}`];
    if (!player) continue;
    const code = player.batSide?.code;
    out.push({
      order: i + 1,
      id,
      name: player.fullName ?? player.boxscoreName ?? `Player ${id}`,
      batSide: code === "L" || code === "R" || code === "S" ? code : null,
      position: player.primaryPosition?.abbreviation ?? null,
    });
  }
  return out.length ? out : null;
}

// Convenience: returns a quick "5R 3L 1S" style summary string suitable
// for in-prompt skimming. Returns null when lineup is unavailable.
export function lineupHandednessSummary(lineup: LineupEntry[] | null): string | null {
  if (!lineup) return null;
  let l = 0, r = 0, s = 0;
  for (const e of lineup) {
    if (e.batSide === "L") l++;
    else if (e.batSide === "R") r++;
    else if (e.batSide === "S") s++;
  }
  return `${r}R ${l}L ${s}S`;
}
