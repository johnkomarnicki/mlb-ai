# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is an MLB AI prediction application built with Nuxt 3, Vue 3, and TypeScript. The application generates daily MLB game predictions using external ML models and provides a web interface for viewing predictions with confidence grades and analysis. It also features an interactive MLB postseason bracket predictor.

## Development Commands

```bash
# Install dependencies
npm install

# Start development server (http://localhost:3000)
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview

# Generate types (runs automatically after install)
npm run postinstall
```

## Architecture Overview

### Core Technology Stack

- **Nuxt 3** (v3.17.5) with Vue 3 and TypeScript
- **Supabase** for PostgreSQL database, authentication, and real-time subscriptions
- **Nuxt UI 3** (v3.3.2) with Tailwind CSS v4 for styling
- **Nuxt Cron** for scheduled task automation
- **Luxon** for backend date/time, **Moment.js** for frontend display

### Key Directories

- `app/` - Main application code (components, pages, layouts)
- `server/api/` - Server-side API endpoints for MLB data and ML workflows
- `server/cron/` - Automated daily ML model execution (10:35 AM EST)
- `database.types.ts` - Generated TypeScript types from Supabase schema

### Database Schema

Key tables:

- `gamePredictions` - AI predictions with scores, confidence, and analysis
- `gamePredictionsBeta` - Beta testing predictions
- `games` - Core game information
- `todaysGames` - Daily matchups with starting pitchers
- `teamStats` - Per-game team statistics
- `pitcherStats` - Starting pitcher performance
- `recentTeamPerformance` - Aggregated recent stats
- `environment` - Weather and stadium conditions
- `playoff_brackets` - User postseason predictions
- `vegasLines` - Moneylines fetched for Monte Carlo market blending
- `simulationPredictions` - Individual Monte Carlo run results (1000 rows/game)
- `simulationResults` - Aggregated Monte Carlo win probability, scores, and grade per game
- `teamHomeAwaySplits` - Home/road rolling performance splits per team
- `teamDayNightSplits` - Day/night rolling performance splits per team

## ML Workflow Architecture

The application orchestrates an automated daily workflow:

1. **Daily Cron Job** (10:35 AM EST) triggers `server/cron/mlb-model.ts`
2. **API Orchestrator** (`server/api/runMLBmodel.ts`) coordinates data collection:
   - Fetches daily MLB matchups via `getMLBDailyMatchUps.ts`
   - Gathers team statistics via `getMLBStats.ts`
   - Collects recent performance data via `getMLBRecentPerformance.ts`
   - Retrieves weather conditions via `fetchAndStoreWeather.ts`
   - Computes bullpen availability via `getBullpenAvailability.ts`
   - Fetches Vegas moneylines via `getVegasLines.ts`
3. **Two independent prediction sources run in parallel** once the above completes:
   - **External ML Model** triggered via n8n.cloud webhook, writes to `gamePredictions`
   - **Monte Carlo simulation** (`runMonteCarloSimulation.ts`, local, no LLM call) — 1000 negative-binomial runs per game, writes to `simulationPredictions`/`simulationResults`
4. **Results Storage** in Supabase with real-time updates to UI

## Authentication & Data Access

- Uses Supabase Auth with email/password (magic links) and Google OAuth
- Admin access hardcoded to email: `johnkomarnickicontact@gmail.com`
- Server operations use `serverSupabaseServiceRole` to bypass RLS
- Client operations use `useSupabaseClient()` with RLS enforcement
- Real-time data updates via Supabase subscriptions

## Environment Variables

Required environment variables:

- `SUPABASE_URL` - Supabase project URL
- `SUPABASE_KEY` - Supabase anon key
- `OPENWEATHER_API_KEY` - Weather data API key
- `ODDS_API_KEY` - [The Odds API](https://the-odds-api.com/) key, used to fetch moneylines for the Monte Carlo simulation's market blending (`server/api/getVegasLines.ts`) and NFL moneylines + anytime-TD props
- `NFL_CRON_SECRET` - optional; lets a scheduler call `/api/nfl/runModel?key=...` without an admin session
- `NUXT_PUBLIC_SITE_URL` - Public site URL for production

## Key Features & Pages

### Main Features
- **/mlb** - Redirects to `/mlb/predictions`
- **/mlb/predictions** - Interactive AI (LLM/n8n) predictions table with sortable columns, date picker, and detailed analysis modals
- **/mlb/simulation** - Monte Carlo simulation output (`simulationResults`/`simulationPredictions`), same table/date-picker pattern as `/mlb/predictions`. Both share the `MlbPredictionTabs` sub-nav component.
- **/mlb/postseason/[userId]** - Playoff bracket builder with countdown timer (locks Sept 30, 2025 1:08 PM EST)
- **/dashboard/mlb** - User dashboard showing top games by AI grade and historical accuracy
- **/admin/dashboard** - Manual ML workflow triggering (admin only)
- **/game/[gameId]** - Individual game details and analysis

### Component Patterns
- Uses Nuxt UI 3 components extensively (UTable, UButton, UModal, UCalendar, UAvatar)
- Page-based architecture with file routing
- Composition API with `<script setup>` syntax
- No state management library - uses Nuxt composables (`useSupabaseClient`, `useAsyncData`)

## Development Notes

- Uses Nuxt compatibility version 4 for future-ready features
- Generated database types ensure type-safe operations
- No formal testing framework currently implemented
- Real-time features depend on Supabase connection
- When creating components, use Nuxt UI 3 documentation: https://ui.nuxt.com/components
- Tailwind v4 configured with custom theme (blue-ribbon primary, scooter secondary, lynch neutral)

## API Endpoints

- `/api/runMLBModel` - Orchestrates entire ML workflow
- `/api/getMLBDailyMatchUps` - Fetches today's games and weather
- `/api/getMLBStats` - Fetches yesterday's game results
- `/api/getMLBRecentPerformance` - Aggregates recent team/pitcher stats (incl. home/road and day/night splits)
- `/api/getBullpenAvailability` - Computes bullpen fatigue rating per team
- `/api/getVegasLines` - Fetches today's moneylines for Monte Carlo market blending
- `/api/runMonteCarloSimulation` - Runs the 20-iteration local simulation, writes simulationPredictions/simulationResults
- `/api/backfillDayNightSplits` - One-time manual backfill of `games.isDayGame` for historical rows
- `/api/evaluatePredictions` - Updates predictions with actual outcomes

## NFL Model

Full write-up in `docs/nfl-model.md`. Repo-owned (no LLM) moneyline + anytime-TD model:

- Engine: `server/utils/nfl/` (pure TS, no Nuxt globals so `scripts/nfl-backtest.ts` can run it offline). Data comes from public nflverse releases, live odds from The Odds API, kickoff weather from OpenWeather.
- `/api/nfl/runModel` runs in the background (logs to `nflModelRuns`), skips games already started; `/api/nfl/evaluate` grades finished games/props.
- Tables: `nflGamePredictions`, `nflTdPredictions`, `nflTeamRatings`, `nflModelRuns` (migration `20261206000000_create_nfl_model_tables.sql`).
- Pages: `/nfl/moneyline`, `/nfl/touchdowns`, `/nfl/ratings` (shared `NflTabs`, `useNflWeek`), plus `/dashboard/nfl`.
- Tunables are exported `*_PARAMS` objects; re-run the backtest after changing them.

## Data Processing Details

### Weather Data
- Wind direction converts to stadium-oriented descriptions ("Out to CF", "In from LF", "To 1B Line")
- Detects indoor stadiums automatically (dome in venue name)

### MLB Stats Processing
- Innings pitched conversion: "6.1" → 6.33 (6 innings + 1 out = 6⅓)
- Team stats aggregated for last 14 games
- Pitcher stats aggregated for last 5 starts
- Bullpen performance calculated separately (IP, ERA, WHIP, SO9)

### Prediction Data
- AI confidence grades use letter format (A+, A, B, C, D, F)
- Predictions include HTML-formatted analysis summaries
- Vegas odds integration for comparison
- Daily evaluation compares predictions vs actual results
## College Basketball Model (men's D1)

Simulated scores and winners for every D1 game; no props, no bet picks. Full write-up: `docs/cbb-model.md`.

- **Data:** sportsdataverse (hoopR) GitHub releases of ESPN team box scores + schedules (daily ~7 AM ET); The Odds API `basketball_ncaab` for lines.
- **Model:** `server/utils/cbb/` — tempo-free ratings (points per 100 possessions + pace, opponent/venue adjusted ridge regression toward a preseason prior in `priors-<season>.json`), 10,000-run game simulation with overtime. Params in `params.ts`.
- **Endpoints:** `/api/cbb/runModel` (background, logs `cbbModelRuns`; `date`, `wait`, `includeStarted`, `key`), `/api/cbb/evaluate`.
- **Tables:** `cbbSimGames`, `cbbTeamRatings`, `cbbModelRuns`. The older `cbbGamePredictions` table (screenshot uploads, `/dashboard/cbb`) is a separate feature.
- **Research/backtest scripts:** `scripts/cbb/` (Python). Rebuild the prior file before each new season.

## NBA Model (games + player props)

Full write-up: `docs/nba-model.md`.

- **Data:** sportsdataverse (hoopR) ESPN team/player box scores + schedule (daily ~7 AM ET); ESPN injury report; The Odds API `basketball_nba` game lines and `player_points/rebounds/assists` props.
- **Team model:** `server/utils/nba/team.ts` — tempo-free ratings with back-to-backs and lineup value (who's playing), 10,000-run simulation (`simulation.ts`).
- **Props:** `server/utils/nba/players.ts` — rotation/minutes × per-minute rates, pace + opponent adjustments, negative-binomial over/under chances vs the books; value rules in `params.ts`.
- **Endpoints:** `/api/nba/runModel` (`date`, `wait`, `includeStarted`, `props=0`, `key`), `/api/nba/evaluate`. Tables: `nbaGamePredictions`, `nbaPlayerProps`, `nbaTeamRatings`, `nbaModelRuns`.
- **Priors:** `team-priors-<season>.json` / `player-priors-<season>.json`, rebuilt each season with `scripts/nba/priors.py`.
