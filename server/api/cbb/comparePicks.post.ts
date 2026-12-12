import { serverSupabaseServiceRole } from "#supabase/server";
import { DateTime } from "luxon";
import type { Database } from "../../../database.types";
import { requireUser } from "../../utils/admin";
import { teamNameSimilarity } from "../../utils/cbb/oddsApi";

// Reads college basketball spread picks off a screenshot (OpenAI vision) and
// compares each one with the simulation's side for that game.
//
// POST { image: base64 JPEG/PNG (no data: prefix needed), date?: "YYYY-MM-DD" }
// Signed-in users only (website session or the app's Supabase token).

type Extracted = { team: string; opponent: string | null; line: number | null };

/** The model sometimes returns lines as text ("-7.5", "+3", "PK"); normalize to a number. */
function toLine(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase();
  if (t === "pk" || t === "pick" || t === "pick'em" || t === "pickem" || t === "even") return 0;
  const n = parseFloat(t.replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

const PROMPT = `This is a screenshot of college basketball betting picks.
List every pick it shows. For each pick give:
- "team": the team being picked, as written
- "opponent": the other team if shown, else null
- "line": the spread on the picked team as a number (e.g. -7.5, +3, 0 for pick'em), or null if it's a moneyline or no spread is shown
Return JSON only: {"picks": [{"team": "...", "opponent": "...", "line": -7.5}]}`;

function nameScore(name: string, g: { homeName: string; homeShort: string | null; homeAbbr: string | null; awayName: string; awayShort: string | null; awayAbbr: string | null }) {
  const n = name.trim();
  const lower = n.toLowerCase().replace(/\.$/, "");
  // Exact short-name or abbreviation matches win ties ("Kansas" is Kansas, not Kansas St).
  const score = (full: string, short: string | null, abbr: string | null) =>
    Math.max(teamNameSimilarity(n, full), short ? teamNameSimilarity(n, short) : 0, abbr && abbr.toLowerCase() === lower ? 1 : 0)
    + (short && short.toLowerCase().replace(/\.$/, "") === lower ? 0.2 : 0)
    + (full.toLowerCase() === lower ? 0.2 : 0);
  return { home: score(g.homeName, g.homeShort, g.homeAbbr), away: score(g.awayName, g.awayShort, g.awayAbbr) };
}

export default defineEventHandler(async (event) => {
  await requireUser(event);
  const config = useRuntimeConfig();
  const key = config.openaiApiKey as string | undefined;
  if (!key) throw createError({ statusCode: 500, statusMessage: "OPENAI_API_KEY is not set on the server" });

  const body = await readBody<{ image?: string; date?: string }>(event);
  const image = (body?.image ?? "").replace(/^data:image\/\w+;base64,/, "");
  if (!image) throw createError({ statusCode: 400, statusMessage: "No image" });
  if (image.length > 6_000_000) throw createError({ statusCode: 413, statusMessage: "Image too large; send a smaller screenshot" });
  const date = body?.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : DateTime.now().setZone("America/New_York").toISODate()!;

  // 1) Read the picks off the image
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o",
      response_format: { type: "json_object" },
      max_tokens: 2000,
      messages: [
        { role: "system", content: "You extract sports betting picks from images. Return only valid JSON." },
        { role: "user", content: [
          { type: "text", text: PROMPT },
          { type: "image_url", image_url: { url: `data:image/jpeg;base64,${image}`, detail: "high" } },
        ] },
      ],
    }),
  });
  if (!res.ok) throw createError({ statusCode: 502, statusMessage: `OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}` });
  const data = (await res.json()) as any;
  let extracted: Extracted[] = [];
  try {
    const raw = JSON.parse(data?.choices?.[0]?.message?.content ?? "{}");
    extracted = (Array.isArray(raw?.picks) ? raw.picks : [])
      .filter((p: any) => p?.team != null && String(p.team).trim() !== "")
      .map((p: any) => ({
        team: String(p.team).trim(),
        opponent: p.opponent == null || String(p.opponent).trim() === "" ? null : String(p.opponent).trim(),
        line: toLine(p.line),
      }));
  } catch {
    throw createError({ statusCode: 502, statusMessage: "Couldn't read picks from the screenshot" });
  }

  // 2) Match each pick to a simulated game that day
  const client = await serverSupabaseServiceRole<Database>(event);
  const { data: games, error } = await client.from("cbbSimGames")
    .select("gameId, startTime, homeName, homeShort, homeAbbr, awayName, awayShort, awayAbbr, projSpread, marketSpread, homeCoverProb, actualHomeScore, actualAwayScore")
    .eq("gameDate", date);
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });

  const results = extracted.map((p) => {
    let best: { g: any; side: "home" | "away"; score: number } | null = null;
    for (const g of games ?? []) {
      const t = nameScore(p.team, g as any);
      const o = p.opponent ? nameScore(p.opponent, g as any) : null;
      for (const side of ["home", "away"] as const) {
        if (t[side] < 0.6) continue;
        // the opponent, when shown, should be the other team in the same game
        const score = t[side] + (o ? 0.5 * (side === "home" ? o.away : o.home) : 0);
        if (!best || score > best.score) best = { g, side, score };
      }
    }
    if (!best) return { team: p.team, opponent: p.opponent, line: p.line, status: "not_found" as const };

    const g = best.g;
    const teamName = best.side === "home" ? (g.homeShort ?? g.homeName) : (g.awayShort ?? g.awayName);
    const oppName = best.side === "home" ? (g.awayShort ?? g.awayName) : (g.homeShort ?? g.homeName);
    if (g.marketSpread == null) {
      return { team: p.team, opponent: p.opponent, line: p.line, status: "no_line" as const, gameId: g.gameId, matchedTeam: teamName, matchedOpponent: oppName };
    }
    const homeEdge = g.projSpread + g.marketSpread;
    const simSide = homeEdge >= 0 ? "home" : "away";
    const simTeam = simSide === "home" ? (g.homeShort ?? g.homeName) : (g.awayShort ?? g.awayName);
    const simLine = simSide === "home" ? g.marketSpread : -g.marketSpread;
    const theirMarketLine = best.side === "home" ? g.marketSpread : -g.marketSpread;
    const simCover = g.homeCoverProb == null ? null : simSide === "home" ? g.homeCoverProb : 1 - g.homeCoverProb;
    let covered: boolean | null = null;
    if (g.actualHomeScore != null && g.actualAwayScore != null) {
      const c = g.actualHomeScore - g.actualAwayScore + g.marketSpread;
      covered = c === 0 ? null : best.side === "home" ? c > 0 : c < 0;
    }
    return {
      team: p.team, opponent: p.opponent, line: p.line,
      status: best.side === simSide ? ("match" as const) : ("opposite" as const),
      gameId: g.gameId, matchedTeam: teamName, matchedOpponent: oppName, marketLine: theirMarketLine,
      simTeam, simLine, simEdge: Math.round(Math.abs(homeEdge) * 10) / 10,
      simModelLine: Math.round((simSide === "home" ? -g.projSpread : g.projSpread) * 10) / 10,
      simCoverProb: simCover, started: g.startTime ? new Date(g.startTime).getTime() <= Date.now() : false, covered,
    };
  });

  return {
    ok: true,
    date,
    picks: results,
    summary: {
      read: results.length,
      matches: results.filter((r) => r.status === "match").length,
      opposite: results.filter((r) => r.status === "opposite").length,
      notFound: results.filter((r) => r.status === "not_found").length,
      noLine: results.filter((r) => r.status === "no_line").length,
    },
  };
});
