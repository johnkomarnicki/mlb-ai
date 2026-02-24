import {
  serverSupabaseServiceRole,
  serverSupabaseUser,
} from "#supabase/server";

export default defineEventHandler(async (event) => {
  // Admin-only access
  const user = await serverSupabaseUser(event);
  const isAdmin = user?.email === "johnkomarnickicontact@gmail.com";

  if (!isAdmin) {
    throw createError({
      statusCode: 403,
      message: "Unauthorized - Admin only",
    });
  }

  const supabase = await serverSupabaseServiceRole(event);

  // Read body - expects { images: string[] } (base64-encoded)
  const body = await readBody(event);
  const { images } = body;

  if (!images || !Array.isArray(images) || images.length === 0) {
    throw createError({
      statusCode: 400,
      message: "No images provided",
    });
  }

  // Get OpenAI API key
  const config = useRuntimeConfig();
  const openaiApiKey = config.openaiApiKey;

  if (!openaiApiKey) {
    throw createError({
      statusCode: 500,
      message: "OpenAI API key not configured",
    });
  }

  const allPredictions: any[] = [];
  const errors: { imageIndex: number; error: string }[] = [];

  // Process images sequentially to avoid rate limits
  for (let i = 0; i < images.length; i++) {
    try {
      const base64Image = images[i];

      // Call OpenAI GPT-4o Vision API
      const openaiResponse = await fetch(
        "https://api.openai.com/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openaiApiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "gpt-4o",
            messages: [
              {
                role: "system",
                content:
                  "You are a data extraction assistant. Extract college basketball prediction data from screenshot images. Return ONLY valid JSON, no markdown fencing.",
              },
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: `Extract ALL game predictions from this CBB prediction sheet image.

The image contains a table with columns: MATCHUP, TIME, SCORE, VEGAS TOTAL, AI GRADE.
The header contains a date in format "CBB Score Predictions - MM/DD".

Return a JSON object with this exact structure:
{
  "date": "MM/DD",
  "predictions": [
    {
      "awayTeam": "Team Name",
      "homeTeam": "Team Name",
      "gameTime": "8:30 pm",
      "awayScore": 58,
      "homeScore": 76,
      "vegasTotal": 134.0,
      "grade": "A+"
    }
  ]
}

Rules:
- The MATCHUP column format is "Away Team @ Home Team"
- The SCORE column format is "awayScore-homeScore" (first number is away, second is home)
- Extract the date from the header (format: MM/DD)
- vegasTotal should be a number (e.g., 134.0 not "134.0")
- awayScore and homeScore should be integers
- grade should be exactly as shown (A+, A, A-, B+, B, B-, C+, C, C-)
- Extract EVERY row in the table, do not skip any
- Return ONLY the JSON, no explanation or markdown`,
                  },
                  {
                    type: "image_url",
                    image_url: {
                      url: `data:image/png;base64,${base64Image}`,
                      detail: "high",
                    },
                  },
                ],
              },
            ],
            max_tokens: 4096,
            temperature: 0,
          }),
        }
      );

      if (!openaiResponse.ok) {
        const errText = await openaiResponse.text();
        throw new Error(
          `OpenAI API error: ${openaiResponse.status} - ${errText}`
        );
      }

      const openaiData = await openaiResponse.json();
      const content = openaiData.choices[0]?.message?.content;

      if (!content) {
        throw new Error("Empty response from OpenAI");
      }

      // Parse JSON response (strip markdown fencing if present)
      let parsed;
      try {
        const cleaned = content
          .replace(/```json\n?/g, "")
          .replace(/```\n?/g, "")
          .trim();
        parsed = JSON.parse(cleaned);
      } catch {
        throw new Error(
          `Failed to parse OpenAI response as JSON: ${content.substring(0, 200)}`
        );
      }

      const { date, predictions } = parsed;
      if (!date || !predictions || !Array.isArray(predictions)) {
        throw new Error("Invalid response structure from OpenAI");
      }

      // Resolve the year from MM/DD date
      const now = new Date();
      const [month, day] = date.split("/").map(Number);
      let year = now.getFullYear();
      // If image month is far ahead of current month, it's from last year
      // (handles college basketball season spanning Dec-March)
      if (month > now.getMonth() + 1 + 2) {
        year -= 1;
      }
      const fullDate = `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${year}`;

      // Map to DB records
      for (const pred of predictions) {
        const awayScore = Number(pred.awayScore);
        const homeScore = Number(pred.homeScore);
        const totalScore = awayScore + homeScore;

        // Determine predicted winner (null if tied)
        let teamEdgeName = null;
        if (awayScore > homeScore) {
          teamEdgeName = pred.awayTeam;
        } else if (homeScore > awayScore) {
          teamEdgeName = pred.homeTeam;
        }

        allPredictions.push({
          gameDate: fullDate,
          gameTime: pred.gameTime || null,
          homeTeamName: pred.homeTeam,
          awayTeamName: pred.awayTeam,
          predictedHomeScore: homeScore,
          predictedAwayScore: awayScore,
          predictedTotalScore: totalScore,
          vegasTotal: pred.vegasTotal ?? null,
          grade: pred.grade || null,
          teamEdgeName,
        });
      }
    } catch (err: any) {
      errors.push({ imageIndex: i, error: err.message });
    }
  }

  // Bulk upsert all predictions
  if (allPredictions.length > 0) {
    const { error: dbError } = await supabase
      .from("cbbGamePredictions")
      .upsert(allPredictions, {
        onConflict: "gameDate,homeTeamName,awayTeamName",
      });

    if (dbError) {
      throw createError({
        statusCode: 500,
        message: `Database error: ${dbError.message}`,
      });
    }
  }

  return {
    success: true,
    message: `Processed ${allPredictions.length} predictions from ${images.length} image(s)`,
    predictionsCount: allPredictions.length,
    errors: errors.length > 0 ? errors : undefined,
  };
});
