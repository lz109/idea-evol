import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "round2_decision", 8, 3600);
    const auth = participantAuth(request);
    const status = cleanText(request.body?.status, 20);
    if (!["revised", "new", "kept"].includes(status)) {
      const error = new Error("Decision must be revised, new, or kept");
      error.status = 400;
      throw error;
    }
    await rpc("record_round2_choice", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_choice_mode: status,
      p_decision_latency_ms: Math.max(0, Number(request.body?.decisionLatencyMs) || 0),
    });
    json(response, 200, { status, recordedAt: new Date().toISOString() });
  } catch (error) {
    handleError(response, error);
  }
}
