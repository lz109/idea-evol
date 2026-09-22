import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "submit_pitch", 12, 3600);
    const auth = participantAuth(request);
    const round = Number(request.body?.round);
    const problem = cleanText(request.body?.problemText, 1000);
    const solution = cleanText(request.body?.solutionText, 1000);
    if (![1, 2].includes(round) || !problem || !solution) {
      const error = new Error("Round, problem and solution are required");
      error.status = 400;
      throw error;
    }
    const rows = await rpc("submit_pitch", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_round: round,
      p_problem_text: problem,
      p_solution_text: solution,
      p_started_at: request.body?.startedAt || null,
      p_interface_language: cleanText(request.body?.interfaceLanguage, 12),
    });
    json(response, 201, Array.isArray(rows) ? rows[0] : rows);
  } catch (error) {
    handleError(response, error);
  }
}
