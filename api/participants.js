import { allowMethod, cleanText, handleError, json, randomToken, rateLimit, rpc, sha256, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "create_participant", 8, 3600);
    const role = cleanText(request.body?.role, 40);
    const interfaceLanguage = cleanText(request.body?.interfaceLanguage, 12);
    if (!["中學生", "大學生", "家長", "其他訪客"].includes(role) || !["zh-Hans", "en", "zh-Hant"].includes(interfaceLanguage)) {
      const error = new Error("Valid role and interface language are required");
      error.status = 400;
      throw error;
    }
    const token = randomToken();
    const rows = await rpc("create_participant", {
      p_session_token_hash: sha256(token),
      p_role: role,
      p_interface_language: interfaceLanguage,
      p_consent_at: new Date().toISOString(),
      p_user_agent: cleanText(request.headers["user-agent"], 500),
    });
    const participant = Array.isArray(rows) ? rows[0] : rows;
    json(response, 201, { ...participant, sessionToken: token });
  } catch (error) {
    handleError(response, error);
  }
}
