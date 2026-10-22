import { allowMethod, cleanText, handleError, json, randomToken, rateLimit, rpc, sha256, validateOrigin } from "./_lib.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "create_participant", 8, 3600);
    const role = cleanText(request.body?.role, 40);
    const ageGroup = cleanText(request.body?.ageGroup, 40);
    const priorVentureExperience = cleanText(request.body?.priorVentureExperience, 40);
    const priorAiUse = cleanText(request.body?.priorAiUse, 40);
    const firstParticipation = cleanText(request.body?.firstParticipation, 10);
    const interfaceLanguage = cleanText(request.body?.interfaceLanguage, 12);
    const validRoles = ["高中生", "本科生", "研究生", "家長", "教師／教育工作者", "創業者", "業界人士", "港大校友", "其他訪客", "中學生", "大學生"];
    if (!validRoles.includes(role) || !["zh-Hans", "en", "zh-Hant"].includes(interfaceLanguage)
      || !ageGroup || !priorVentureExperience || !priorAiUse
      || !["yes", "no", "unsure"].includes(firstParticipation)) {
      const error = new Error("Profile fields and interface language are required");
      error.status = 400;
      throw error;
    }
    const token = randomToken();
    const rows = await rpc("create_experiment_participant", {
      p_session_token_hash: sha256(token),
      p_role: role,
      p_interface_language: interfaceLanguage,
      p_consent_at: new Date().toISOString(),
      p_user_agent: cleanText(request.headers["user-agent"], 500),
      p_age_group: ageGroup,
      p_prior_venture_experience: priorVentureExperience,
      p_prior_ai_use: priorAiUse,
      p_first_participation_self_report: firstParticipation,
    });
    const participant = Array.isArray(rows) ? rows[0] : rows;
    json(response, 201, { ...participant, sessionToken: token });
  } catch (error) {
    handleError(response, error);
  }
}
