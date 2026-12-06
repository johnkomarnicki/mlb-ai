import { DateTime } from "luxon";
import type { NflScheduleGame } from "./data";
import type { GameWeather } from "./gameModel";
import { STADIUMS } from "./teams";

// Kickoff weather. Uses the OpenWeather 5-day / 3-hour forecast for outdoor
// and retractable-roof stadiums (same OPENWEATHER_API_KEY the MLB model
// uses). Falls back to the schedule's temp/wind (filled in for completed
// games — used by the backtest) and to the roof type.

export function kickoffUtc(game: NflScheduleGame): DateTime {
  const time = game.gametime ?? "13:00";
  return DateTime.fromISO(`${game.gameday}T${time}`, { zone: "America/New_York" }).toUTC();
}

function scheduleWeather(game: NflScheduleGame): GameWeather {
  const roof = game.roof ?? "";
  const indoor = roof === "dome" || roof === "closed";
  if (indoor) return { tempF: null, windMph: null, precipProb: null, description: null, indoor: true, source: "dome" };
  if (game.temp != null || game.wind != null) {
    return { tempF: game.temp, windMph: game.wind, precipProb: null, description: null, indoor: false, source: "schedule" };
  }
  const stadium = game.stadiumId ? STADIUMS[game.stadiumId] : undefined;
  return { tempF: null, windMph: null, precipProb: null, description: null, indoor: stadium?.roof === "dome", source: stadium?.roof === "dome" ? "dome" : "none" };
}

export async function fetchGameWeather(game: NflScheduleGame, apiKey: string | null | undefined): Promise<GameWeather> {
  const fallback = scheduleWeather(game);
  const stadium = game.stadiumId ? STADIUMS[game.stadiumId] : undefined;
  if (!apiKey || !stadium || stadium.roof === "dome") return fallback;

  const kickoff = kickoffUtc(game);
  const hoursOut = kickoff.diffNow("hours").hours;
  if (hoursOut < -4 || hoursOut > 118) return fallback;

  try {
    const res = await fetch(
      `https://api.openweathermap.org/data/2.5/forecast?lat=${stadium.lat}&lon=${stadium.lon}&units=imperial&appid=${apiKey}`
    );
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      list: { dt: number; main: { temp: number }; wind: { speed: number; gust?: number }; pop?: number; weather: { description: string }[] }[];
    };
    const target = kickoff.toSeconds() + 90 * 60; // mid-game
    const slot = data.list.reduce((best, s) => (Math.abs(s.dt - target) < Math.abs(best.dt - target) ? s : best));
    const tempF = slot.main.temp;
    const windMph = slot.wind.speed;
    const precipProb = slot.pop ?? null;
    const description = slot.weather?.[0]?.description ?? null;
    // Retractable roofs get closed for bad weather.
    if (stadium.roof === "retractable" && (tempF < 50 || (precipProb ?? 0) >= 0.4 || windMph > 15)) {
      return { tempF, windMph, precipProb, description: `Roof likely closed (${description ?? "forecast"})`, indoor: true, source: "forecast" };
    }
    return { tempF, windMph, precipProb, description, indoor: false, source: "forecast" };
  } catch {
    return fallback;
  }
}

export { scheduleWeather };
