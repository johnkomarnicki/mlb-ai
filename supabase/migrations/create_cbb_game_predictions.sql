-- Create cbbGamePredictions table for college basketball AI predictions
CREATE TABLE public."cbbGamePredictions" (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  "gameDate" TEXT NOT NULL,
  "gameTime" TEXT,
  "homeTeamName" TEXT NOT NULL,
  "awayTeamName" TEXT NOT NULL,
  "predictedHomeScore" INTEGER,
  "predictedAwayScore" INTEGER,
  "predictedTotalScore" INTEGER,
  "vegasTotal" NUMERIC(5,1),
  "grade" TEXT,
  "teamEdgeName" TEXT,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE("gameDate", "homeTeamName", "awayTeamName")
);

-- Enable Row Level Security
ALTER TABLE public."cbbGamePredictions" ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to read predictions
CREATE POLICY "Allow authenticated read" ON public."cbbGamePredictions"
  FOR SELECT TO authenticated USING (true);

-- Allow service role full access (used by server API)
CREATE POLICY "Allow service role all" ON public."cbbGamePredictions"
  FOR ALL TO service_role USING (true) WITH CHECK (true);
