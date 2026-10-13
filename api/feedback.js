import { allowMethod, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "reveal_feedback", 8, 3600);
    const auth = participantAuth(request);
    const rows = await rpc("assign_feedback_condition", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
    });
    const result = Array.isArray(rows) ? rows[0] : rows;
    const { condition: _condition, ...participantSafeResult } = result || {};
    json(response, 200, participantSafeResult);
  } catch (error) { handleError(response, error); }
}
