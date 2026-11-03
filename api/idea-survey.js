import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

const validHistories = ["new_today", "thought_before_private", "shared_before"];

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["GET", "POST"])) return;
  try {
    validateOrigin(request);
    const auth = participantAuth(request);

    if (request.method === "GET") {
      const rows = await rpc("get_idea_baseline_survey", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
      });
      const result = Array.isArray(rows) ? rows[0] : rows;
      json(response, 200, result || { survey_status: "not_started" });
      return;
    }

    await rateLimit(request, "idea_baseline_survey", 12, 3600);
    const action = cleanText(request.body?.action, 20);
    if (!["shown", "complete"].includes(action)) {
      const error = new Error("Survey action must be shown or complete");
      error.status = 400;
      throw error;
    }
    const ideaHistory = cleanText(request.body?.ideaHistory, 40) || null;
    const commitment = request.body?.commitment == null ? null : Number(request.body.commitment);
    if (action === "complete" && (!validHistories.includes(ideaHistory)
      || !Number.isInteger(commitment) || commitment < 1 || commitment > 5)) {
      const error = new Error("Please answer both idea questions to continue");
      error.status = 400;
      throw error;
    }

    const rows = await rpc("save_idea_baseline_survey", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_action: action,
      p_idea_history: ideaHistory,
      p_commitment: commitment,
    });
    const result = Array.isArray(rows) ? rows[0] : rows;
    json(response, 200, result || { survey_status: action === "complete" ? "completed" : "shown" });
  } catch (error) {
    handleError(response, error);
  }
}
