// Park factors are 5-year rolling averages from public Statcast/Fangraphs data.
// 100 = neutral. >100 favors the named outcome (runs or HR), <100 suppresses it.
// Lookup is case-insensitive substring match on venue name to tolerate
// minor naming variations from the MLB API.

type ParkFactor = {
  match: string;
  runs: number;
  hr: number;
};

const PARK_FACTORS: ParkFactor[] = [
  { match: "coors", runs: 115, hr: 110 },
  { match: "great american", runs: 108, hr: 119 },
  { match: "yankee stadium", runs: 104, hr: 110 },
  { match: "fenway", runs: 106, hr: 96 },
  { match: "citizens bank", runs: 105, hr: 110 },
  { match: "globe life", runs: 104, hr: 105 },
  { match: "wrigley", runs: 102, hr: 104 },
  { match: "truist", runs: 102, hr: 102 },
  { match: "camden", runs: 100, hr: 95 },
  { match: "citi field", runs: 98, hr: 95 },
  { match: "dodger", runs: 99, hr: 102 },
  { match: "petco", runs: 95, hr: 90 },
  { match: "oracle park", runs: 94, hr: 88 },
  { match: "t-mobile", runs: 95, hr: 95 },
  { match: "tropicana", runs: 95, hr: 95 },
  { match: "minute maid", runs: 102, hr: 105 },
  { match: "daikin park", runs: 102, hr: 105 },
  { match: "american family", runs: 102, hr: 105 },
  { match: "target field", runs: 98, hr: 95 },
  { match: "kauffman", runs: 98, hr: 92 },
  { match: "loandepot", runs: 96, hr: 94 },
  { match: "comerica", runs: 98, hr: 90 },
  { match: "guaranteed rate", runs: 102, hr: 110 },
  { match: "rate field", runs: 102, hr: 110 },
  { match: "progressive", runs: 98, hr: 95 },
  { match: "oakland coliseum", runs: 95, hr: 92 },
  { match: "sutter health", runs: 100, hr: 100 },
  { match: "angel stadium", runs: 100, hr: 105 },
  { match: "busch", runs: 96, hr: 92 },
  { match: "rogers centre", runs: 102, hr: 105 },
  { match: "nationals park", runs: 100, hr: 100 },
  { match: "pnc park", runs: 95, hr: 88 },
  { match: "chase field", runs: 102, hr: 105 },
];

export function getParkFactor(venueName: string | null | undefined): {
  runs: number;
  hr: number;
} {
  if (!venueName) return { runs: 100, hr: 100 };
  const lower = venueName.toLowerCase();
  const hit = PARK_FACTORS.find((p) => lower.includes(p.match));
  return hit ? { runs: hit.runs, hr: hit.hr } : { runs: 100, hr: 100 };
}
