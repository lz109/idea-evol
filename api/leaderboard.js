import { allowMethod, handleError, json, rateLimit, select } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["GET"])) return;
  try {
    await rateLimit(request, "leaderboard", 120, 3600);
    const rows = await select("leaderboard_public?select=short_code,category,pitch_preview,score,submitted_at,problem_text,solution_text,round,pitch_text&order=score.desc,submitted_at.asc&limit=20");
    json(response, 200, { entries: rows || [], refreshedAt: new Date().toISOString() });
  } catch (error) {
    handleError(response, error);
  }
}
