// Pulls a starter's season-level splits vs LHB and vs RHB from MLB statsapi.
// sitCodes: vl = vs LHB, vr = vs RHB.
// We capture OPS-allowed plus K and BB rates because those drive run expectancy
// far more directly than ERA does over a season of platoon split splits.

type PitcherSplit = {
  ops: number | null;
  battingAvgAgainst: number | null;
  kPct: number | null;
  bbPct: number | null;
};

export type PitcherSplits = {
  vsLhb: PitcherSplit;
  vsRhb: PitcherSplit;
  throwsHand: "L" | "R" | null;
};

const EMPTY_SPLIT: PitcherSplit = {
  ops: null,
  battingAvgAgainst: null,
  kPct: null,
  bbPct: null,
};

function extractSplit(stat: any): PitcherSplit {
  if (!stat) return { ...EMPTY_SPLIT };
  const pa = parseFloat(stat.plateAppearances) || 0;
  const so = parseFloat(stat.strikeOuts) || 0;
  const bb = parseFloat(stat.baseOnBalls) || 0;
  return {
    ops: stat.ops != null ? parseFloat(stat.ops) : null,
    battingAvgAgainst: stat.avg != null ? parseFloat(stat.avg) : null,
    kPct: pa > 0 ? +(so / pa).toFixed(4) : null,
    bbPct: pa > 0 ? +(bb / pa).toFixed(4) : null,
  };
}

export async function fetchPitcherSplits(
  pitcherId: number | null | undefined
): Promise<PitcherSplits> {
  const fallback: PitcherSplits = {
    vsLhb: { ...EMPTY_SPLIT },
    vsRhb: { ...EMPTY_SPLIT },
    throwsHand: null,
  };
  if (!pitcherId) return fallback;

  try {
    const [splitsRes, personRes] = await Promise.all([
      fetch(
        `https://statsapi.mlb.com/api/v1/people/${pitcherId}/stats?stats=statSplits&group=pitching&sitCodes=vl,vr`
      ),
      fetch(`https://statsapi.mlb.com/api/v1/people/${pitcherId}`),
    ]);

    if (!splitsRes.ok) return fallback;

    const splitsJson = await splitsRes.json();
    const personJson = personRes.ok ? await personRes.json() : null;

    const splits = splitsJson.stats?.[0]?.splits ?? [];
    const vsL = splits.find((s: any) => s.split?.code === "vl");
    const vsR = splits.find((s: any) => s.split?.code === "vr");

    const throwsRaw = personJson?.people?.[0]?.pitchHand?.code;
    const throwsHand: "L" | "R" | null =
      throwsRaw === "L" || throwsRaw === "R" ? throwsRaw : null;

    return {
      vsLhb: extractSplit(vsL?.stat),
      vsRhb: extractSplit(vsR?.stat),
      throwsHand,
    };
  } catch (err) {
    console.warn(`Pitcher splits fetch failed for ${pitcherId}:`, err);
    return fallback;
  }
}
