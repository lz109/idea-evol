import { allowMethod, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "post_survey", 5, 3600);
    const auth = participantAuth(request);
    const value = (key) => Number(request.body?.[key]);
    const keys = ["helpfulness", "ownership", "autonomy", "confidence", "threat", "actionability", "intentionToTest"];
    if (keys.some((key) => !Number.isInteger(value(key)) || value(key) < 1 || value(key) > 7)) {
      const error = new Error("Every survey response must be from 1 to 7"); error.status = 400; throw error;
    }
    await rpc("submit_post_survey", {
      p_participant_id: auth.participantId, p_session_token_hash: auth.tokenHash,
      p_helpfulness: value("helpfulness"), p_ownership: value("ownership"),
      p_autonomy: value("autonomy"), p_confidence: value("confidence"),
      p_threat: value("threat"), p_actionability: value("actionability"),
      p_intention_to_test: value("intentionToTest"),
    });
    json(response, 200, { completed: true });
  } catch (error) { handleError(response, error); }
}
