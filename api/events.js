import { allowMethod, cleanText, handleError, json, participantAuth, rpc, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    const auth = participantAuth(request);
    const eventName = cleanText(request.body?.eventName, 80);
    if (!eventName) { const error = new Error("Event name is required"); error.status = 400; throw error; }
    await rpc("record_experiment_event", {
      p_participant_id: auth.participantId, p_session_token_hash: auth.tokenHash,
      p_event_name: eventName, p_event_data: request.body?.eventData || {},
    });
    json(response, 201, { recorded: true });
  } catch (error) { handleError(response, error); }
}
