import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

function validEmail(value) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "save_outreach_contact", 4, 3600);
    const auth = participantAuth(request);
    const email = cleanText(request.body?.email, 254).toLowerCase();
    if (!validEmail(email)) {
      const error = new Error("Please enter a valid email address.");
      error.status = 400;
      throw error;
    }

    await rpc("save_outreach_contact", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_email: email,
    });
    await rpc("record_experiment_event", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_event_name: "outreach_email_saved",
      p_event_data: { consentVersion: "outreach-v2-button" },
    }).catch(() => {});
    json(response, 200, { saved: true });
  } catch (error) {
    handleError(response, error);
  }
}
