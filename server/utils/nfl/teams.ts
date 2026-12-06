// Static NFL team / stadium metadata used by the game-context adjustments
// (travel, time zones, altitude, weather lookups) and for matching team
// names coming back from The Odds API to nflverse abbreviations.

export type NflTeamMeta = {
  abbr: string; // nflverse abbreviation
  name: string; // full name as The Odds API returns it
  espn: string; // ESPN logo slug
  tz: "ET" | "CT" | "MT" | "PT";
  division: string;
};

export const NFL_TEAMS: Record<string, NflTeamMeta> = {
  ARI: { abbr: "ARI", name: "Arizona Cardinals", espn: "ari", tz: "MT", division: "NFC West" },
  ATL: { abbr: "ATL", name: "Atlanta Falcons", espn: "atl", tz: "ET", division: "NFC South" },
  BAL: { abbr: "BAL", name: "Baltimore Ravens", espn: "bal", tz: "ET", division: "AFC North" },
  BUF: { abbr: "BUF", name: "Buffalo Bills", espn: "buf", tz: "ET", division: "AFC East" },
  CAR: { abbr: "CAR", name: "Carolina Panthers", espn: "car", tz: "ET", division: "NFC South" },
  CHI: { abbr: "CHI", name: "Chicago Bears", espn: "chi", tz: "CT", division: "NFC North" },
  CIN: { abbr: "CIN", name: "Cincinnati Bengals", espn: "cin", tz: "ET", division: "AFC North" },
  CLE: { abbr: "CLE", name: "Cleveland Browns", espn: "cle", tz: "ET", division: "AFC North" },
  DAL: { abbr: "DAL", name: "Dallas Cowboys", espn: "dal", tz: "CT", division: "NFC East" },
  DEN: { abbr: "DEN", name: "Denver Broncos", espn: "den", tz: "MT", division: "AFC West" },
  DET: { abbr: "DET", name: "Detroit Lions", espn: "det", tz: "ET", division: "NFC North" },
  GB: { abbr: "GB", name: "Green Bay Packers", espn: "gb", tz: "CT", division: "NFC North" },
  HOU: { abbr: "HOU", name: "Houston Texans", espn: "hou", tz: "CT", division: "AFC South" },
  IND: { abbr: "IND", name: "Indianapolis Colts", espn: "ind", tz: "ET", division: "AFC South" },
  JAX: { abbr: "JAX", name: "Jacksonville Jaguars", espn: "jax", tz: "ET", division: "AFC South" },
  KC: { abbr: "KC", name: "Kansas City Chiefs", espn: "kc", tz: "CT", division: "AFC West" },
  LA: { abbr: "LA", name: "Los Angeles Rams", espn: "lar", tz: "PT", division: "NFC West" },
  LAC: { abbr: "LAC", name: "Los Angeles Chargers", espn: "lac", tz: "PT", division: "AFC West" },
  LV: { abbr: "LV", name: "Las Vegas Raiders", espn: "lv", tz: "PT", division: "AFC West" },
  MIA: { abbr: "MIA", name: "Miami Dolphins", espn: "mia", tz: "ET", division: "AFC East" },
  MIN: { abbr: "MIN", name: "Minnesota Vikings", espn: "min", tz: "CT", division: "NFC North" },
  NE: { abbr: "NE", name: "New England Patriots", espn: "ne", tz: "ET", division: "AFC East" },
  NO: { abbr: "NO", name: "New Orleans Saints", espn: "no", tz: "CT", division: "NFC South" },
  NYG: { abbr: "NYG", name: "New York Giants", espn: "nyg", tz: "ET", division: "NFC East" },
  NYJ: { abbr: "NYJ", name: "New York Jets", espn: "nyj", tz: "ET", division: "AFC East" },
  PHI: { abbr: "PHI", name: "Philadelphia Eagles", espn: "phi", tz: "ET", division: "NFC East" },
  PIT: { abbr: "PIT", name: "Pittsburgh Steelers", espn: "pit", tz: "ET", division: "AFC North" },
  SEA: { abbr: "SEA", name: "Seattle Seahawks", espn: "sea", tz: "PT", division: "NFC West" },
  SF: { abbr: "SF", name: "San Francisco 49ers", espn: "sf", tz: "PT", division: "NFC West" },
  TB: { abbr: "TB", name: "Tampa Bay Buccaneers", espn: "tb", tz: "ET", division: "NFC South" },
  TEN: { abbr: "TEN", name: "Tennessee Titans", espn: "ten", tz: "CT", division: "AFC South" },
  WAS: { abbr: "WAS", name: "Washington Commanders", espn: "wsh", tz: "ET", division: "NFC East" },
};

export const TEAM_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.values(NFL_TEAMS).map((t) => [t.name, t.abbr])
);

export function nflLogoUrl(abbr: string): string {
  const slug = NFL_TEAMS[abbr]?.espn ?? abbr.toLowerCase();
  return `https://a.espncdn.com/i/teamlogos/nfl/500/${slug}.png`;
}

const TZ_OFFSET: Record<NflTeamMeta["tz"], number> = { ET: 0, CT: -1, MT: -2, PT: -3 };

// Hours between the team's home time zone and the game's (US) time zone.
export function tzShift(teamAbbr: string, stadiumTz: NflTeamMeta["tz"] | null): number {
  const team = NFL_TEAMS[teamAbbr];
  if (!team || !stadiumTz) return 0;
  return TZ_OFFSET[stadiumTz] - TZ_OFFSET[team.tz];
}

export type StadiumMeta = {
  lat: number;
  lon: number;
  tz: NflTeamMeta["tz"] | null; // null = international
  altitudeFt: number;
  roof: "outdoors" | "dome" | "retractable";
};

// Keyed by nflverse stadium_id. Retractable roofs are treated as closed when
// the forecast is cold, wet or windy (that's what teams do in practice).
export const STADIUMS: Record<string, StadiumMeta> = {
  ATL97: { lat: 33.755, lon: -84.401, tz: "ET", altitudeFt: 1050, roof: "retractable" },
  BAL00: { lat: 39.278, lon: -76.623, tz: "ET", altitudeFt: 30, roof: "outdoors" },
  BOS00: { lat: 42.091, lon: -71.264, tz: "ET", altitudeFt: 290, roof: "outdoors" },
  BUF00: { lat: 42.774, lon: -78.787, tz: "ET", altitudeFt: 650, roof: "outdoors" },
  CAR00: { lat: 35.226, lon: -80.853, tz: "ET", altitudeFt: 750, roof: "outdoors" },
  CHI98: { lat: 41.862, lon: -87.617, tz: "CT", altitudeFt: 590, roof: "outdoors" },
  CIN00: { lat: 39.095, lon: -84.516, tz: "ET", altitudeFt: 490, roof: "outdoors" },
  CLE00: { lat: 41.506, lon: -81.7, tz: "ET", altitudeFt: 580, roof: "outdoors" },
  DAL00: { lat: 32.748, lon: -97.093, tz: "CT", altitudeFt: 600, roof: "retractable" },
  DEN00: { lat: 39.744, lon: -105.02, tz: "MT", altitudeFt: 5280, roof: "outdoors" },
  DET00: { lat: 42.34, lon: -83.046, tz: "ET", altitudeFt: 600, roof: "dome" },
  GNB00: { lat: 44.501, lon: -88.062, tz: "CT", altitudeFt: 640, roof: "outdoors" },
  HOU00: { lat: 29.685, lon: -95.411, tz: "CT", altitudeFt: 50, roof: "retractable" },
  IND00: { lat: 39.76, lon: -86.164, tz: "ET", altitudeFt: 715, roof: "retractable" },
  JAX00: { lat: 30.324, lon: -81.637, tz: "ET", altitudeFt: 15, roof: "outdoors" },
  KAN00: { lat: 39.049, lon: -94.484, tz: "CT", altitudeFt: 880, roof: "outdoors" },
  LAX01: { lat: 33.953, lon: -118.339, tz: "PT", altitudeFt: 100, roof: "dome" },
  MIA00: { lat: 25.958, lon: -80.239, tz: "ET", altitudeFt: 10, roof: "outdoors" },
  MIN01: { lat: 44.974, lon: -93.258, tz: "CT", altitudeFt: 830, roof: "dome" },
  NAS00: { lat: 36.166, lon: -86.771, tz: "CT", altitudeFt: 420, roof: "outdoors" },
  NOR00: { lat: 29.951, lon: -90.081, tz: "CT", altitudeFt: 5, roof: "dome" },
  NYC01: { lat: 40.814, lon: -74.074, tz: "ET", altitudeFt: 10, roof: "outdoors" },
  PHI00: { lat: 39.901, lon: -75.168, tz: "ET", altitudeFt: 30, roof: "outdoors" },
  PHO00: { lat: 33.528, lon: -112.263, tz: "MT", altitudeFt: 1070, roof: "retractable" },
  PIT00: { lat: 40.447, lon: -80.016, tz: "ET", altitudeFt: 730, roof: "outdoors" },
  SEA00: { lat: 47.595, lon: -122.332, tz: "PT", altitudeFt: 20, roof: "outdoors" },
  SFO01: { lat: 37.403, lon: -121.97, tz: "PT", altitudeFt: 10, roof: "outdoors" },
  TAM00: { lat: 27.976, lon: -82.503, tz: "ET", altitudeFt: 30, roof: "outdoors" },
  VEG00: { lat: 36.091, lon: -115.184, tz: "PT", altitudeFt: 2030, roof: "dome" },
  WAS00: { lat: 38.908, lon: -76.865, tz: "ET", altitudeFt: 200, roof: "outdoors" },
};
