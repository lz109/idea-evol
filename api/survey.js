import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";

const answerKeys = ["useful", "fair", "acceptance", "improvementWillingness", "understood"];

async function round2Result(auth) {
  const rows = await rpc("get_round2_result_after_survey", {
    p_participant_id: auth.participantId,
    p_session_token_hash: auth.tokenHash,
  });
  return Array.isArray(rows) ? rows[0] || null : rows || null;
}

function surveyAnswers(body) {
  const source = body?.answers || {};
  return Object.fromEntries(answerKeys.map((key) => {
    const raw = source[key];
    if (raw === null || raw === undefined || raw === "") return [key, null];
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 1 || value > 5) {
      const error = new Error("Survey responses must be null or an integer from 1 to 5");
      error.status = 400;
      throw error;
    }
    return [key, value];
  }));
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["GET", "POST"])) return;
  try {
    validateOrigin(request);
    const auth = participantAuth(request);

    if (request.method === "GET") {
      const rows = await rpc("get_feedback_perception_survey", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
      });
      const result = Array.isArray(rows) ? rows[0] : rows;
      const payload = result || { status: "not_started" };
      if (payload.survey_status === "completed") payload.round2Result = await round2Result(auth);
      json(response, 200, payload);
      return;
    }

    await rateLimit(request, "feedback_perception_survey", 30, 3600);
    const action = cleanText(request.body?.action, 20);
    if (!["shown", "save", "complete", "exit"].includes(action)) {
      const error = new Error("Survey action must be shown, save, complete, or exit");
      error.status = 400;
      throw error;
    }
    const answers = surveyAnswers(request.body);
    if (action === "complete" && answerKeys.some((key) => answers[key] === null)) {
      const error = new Error("Please answer every question to continue");
      error.status = 400;
      throw error;
    }

    const rows = await rpc("save_feedback_perception_survey", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_action: action,
      p_useful: answers.useful,
      p_fair: answers.fair,
      p_acceptance: answers.acceptance,
      p_improvement_willingness: answers.improvementWillingness,
      p_understood: answers.understood,
    });
    const result = Array.isArray(rows) ? rows[0] : rows;
    const payload = result || { status: action === "complete" ? "completed" : "in_progress" };
    if (action === "complete") payload.round2Result = await round2Result(auth);
    json(response, 200, payload);
  } catch (error) {
    handleError(response, error);
  }
}
