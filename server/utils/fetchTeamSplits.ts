// Season-to-date team batting splits vs LHP and vs RHP from MLB statsapi.
// sitCodes: vl = vs LHP, vr = vs RHP. OPS is the headline number;
// K% / BB% supplement it for matchup-specific reasoning.

type TeamSplit = {
  ops: number | null;
  battingAvg: number | null;
  kPct: number | null;
  bbPct: number | null;
};

export type TeamSplits = {
  vsLhp: TeamSplit;
  vsRhp: TeamSplit;
};

const EMPTY_SPLIT: TeamSplit = {
  ops: null,
  battingAvg: null,
  kPct: null,
  bbPct: null,
};

function extractSplit(stat: any): TeamSplit {
  if (!stat) return { ...EMPTY_SPLIT };
  const pa = parseFloat(stat.plateAppearances) || 0;
  const so = parseFloat(stat.strikeOuts) || 0;
  const bb = parseFloat(stat.baseOnBalls) || 0;
  return {
    ops: stat.ops != null ? parseFloat(stat.ops) : null,
    battingAvg: stat.avg != null ? parseFloat(stat.avg) : null,
    kPct: pa > 0 ? +(so / pa).toFixed(4) : null,
    bbPct: pa > 0 ? +(bb / pa).toFixed(4) : null,
  };
}

export async function fetchTeamSplits(
  teamId: number | null | undefined,
  season?: number
): Promise<TeamSplits> {
  const fallback: TeamSplits = {
    vsLhp: { ...EMPTY_SPLIT },
    vsRhp: { ...EMPTY_SPLIT },
  };
  if (!teamId) return fallback;

  const year = season ?? new Date().getUTCFullYear();
  const url = `https://statsapi.mlb.com/api/v1/teams/${teamId}/stats?stats=statSplits&season=${year}&group=hitting&sitCodes=vl,vr`;

  try {
    const res = await fetch(url);
    if (!res.ok) return fallback;
    const json = await res.json();
    const splits = json.stats?.[0]?.splits ?? [];
    const vsL = splits.find((s: any) => s.split?.code === "vl");
    const vsR = splits.find((s: any) => s.split?.code === "vr");
    return {
      vsLhp: extractSplit(vsL?.stat),
      vsRhp: extractSplit(vsR?.stat),
    };
  } catch (err) {
    console.warn(`Team splits fetch failed for ${teamId}:`, err);
    return fallback;
  }
}
