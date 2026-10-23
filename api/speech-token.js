import { allowMethod, handleError, json, participantAuth, rateLimit, select, validateOrigin } from "./_lib.js";

function speechConfiguration() {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION || "eastasia";
  if (!key) {
    const error = new Error("Voice transcription is not configured");
    error.status = 503;
    throw error;
  }
  return { key, region };
}

async function verifyParticipantSession(auth) {
  const rows = await select(`participants?id=eq.${encodeURIComponent(auth.participantId)}&session_token_hash=eq.${encodeURIComponent(auth.tokenHash)}&select=id&limit=1`);
  if (!Array.isArray(rows) || !rows.length) {
    const error = new Error("Participant session is invalid");
    error.status = 401;
    throw error;
  }
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    const auth = participantAuth(request);
    const { key, region } = speechConfiguration();
    await rateLimit(request, "azure_speech_token", 12, 3600);
    await verifyParticipantSession(auth);

    const tokenResponse = await fetch(`https://${region}.api.cognitive.microsoft.com/sts/v1.0/issueToken`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Length": "0",
      },
      signal: AbortSignal.timeout(12_000),
    });
    const token = await tokenResponse.text();
    if (!tokenResponse.ok || !token) {
      const error = new Error("Unable to start voice transcription");
      error.status = 502;
      throw error;
    }
    json(response, 200, { token, region, expiresInSeconds: 540 });
  } catch (error) {
    handleError(response, error);
  }
}
