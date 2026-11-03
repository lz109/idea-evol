import { allowMethod, cleanText, handleError, json, randomToken, rateLimit, rpc, sha256, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "create_participant", 8, 3600);
    const priorVentureExperience = cleanText(request.body?.priorVentureExperience, 40);
    const codingLevel = Number(request.body?.codingLevel);
    const interfaceLanguage = cleanText(request.body?.interfaceLanguage, 12);
    if (!["沒有", "有一些", "有較多經驗"].includes(priorVentureExperience)
      || !Number.isInteger(codingLevel) || codingLevel < 1 || codingLevel > 5
      || !["zh-Hans", "en", "zh-Hant"].includes(interfaceLanguage)) {
      const error = new Error("Coding level, venture experience and interface language are required");
      error.status = 400;
      throw error;
    }
    const token = randomToken();
    const rows = await rpc("create_class_participant", {
      p_session_token_hash: sha256(token),
      p_interface_language: interfaceLanguage,
      p_consent_at: new Date().toISOString(),
      p_user_agent: cleanText(request.headers["user-agent"], 500),
      p_prior_venture_experience: priorVentureExperience,
      p_coding_level: codingLevel,
    });
    const participant = Array.isArray(rows) ? rows[0] : rows;
    json(response, 201, { ...participant, sessionToken: token });
  } catch (error) {
    handleError(response, error);
  }
}
