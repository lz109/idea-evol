import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "round2_decision", 8, 3600);
    const auth = participantAuth(request);
    const status = cleanText(request.body?.status, 20);
    if (!["continued", "skipped"].includes(status)) {
      const error = new Error("Decision must be continued or skipped");
      error.status = 400;
      throw error;
    }
    await rpc("record_round2_decision", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_status: status,
    });
    json(response, 200, { status, recordedAt: new Date().toISOString() });
  } catch (error) {
    handleError(response, error);
  }
}
