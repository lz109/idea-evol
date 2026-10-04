import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";
import { evaluatePitch } from "./_ai.js";

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "submit_pitch", 12, 3600);
    const auth = participantAuth(request);
    const round = Number(request.body?.round);
    const pitch = cleanText(request.body?.pitchText, 2000);
    const language = cleanText(request.body?.interfaceLanguage, 12);
    const normalized = pitch.trim().replace(/\s+/g, " ");
    const length = language === "en"
      ? (normalized.match(/[\p{Script=Han}]|[\p{L}\p{N}'-]+/gu) || []).length
      : Array.from(normalized).length;
    if (![1, 2].includes(round) || !pitch) {
      const error = new Error("Round and pitch are required");
      error.status = 400;
      throw error;
    }
    if (length > 250) {
      const error = new Error("Pitch must be 250 words or characters or fewer");
      error.status = 400;
      throw error;
    }
    const reservedRows = await rpc("start_pitch_submission", {
      p_participant_id: auth.participantId,
      p_session_token_hash: auth.tokenHash,
      p_round: round,
      // Keep both legacy columns populated so existing database functions and
      // previously collected split-field records remain compatible.
      p_problem_text: pitch,
      p_solution_text: pitch,
      p_started_at: request.body?.startedAt || null,
      // Submission language is fixed by the participant record created at the start.
      // Passing null makes the database use participants.interface_language instead
      // of trusting a mutable browser value.
      p_interface_language: null,
    });
    const reserved = Array.isArray(reservedRows) ? reservedRows[0] : reservedRows;
    if (!reserved) throw new Error("Unable to reserve submission");

    if (reserved.evaluation_status === "completed") {
      json(response, 200, reserved);
      return;
    }
    if (!reserved.should_evaluate) {
      json(response, 202, { ...reserved, message: "This pitch is still being evaluated." });
      return;
    }

    try {
      const evaluation = await evaluatePitch({
        round,
        pitch: reserved.problem_text,
        language: reserved.interface_language,
        condition: reserved.participant_condition,
      });
      const completedRows = await rpc("complete_pitch_submission", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
        p_submission_id: reserved.submission_id,
        p_category: evaluation.category,
        p_score: evaluation.score,
        p_clarity: evaluation.clarity,
        p_relevance: evaluation.relevance,
        p_feasibility: evaluation.feasibility,
        p_feedback_strength: evaluation.feedbackStrength,
        p_feedback_focus: evaluation.feedbackFocus,
        p_rubric_version: evaluation.rubricVersion,
        p_prompt_version: evaluation.promptVersion,
        p_model_name: evaluation.model,
        p_scoring_response_id: evaluation.scoringResponseId,
        p_feedback_response_id: evaluation.feedbackResponseId,
        p_input_tokens: evaluation.inputTokens,
        p_output_tokens: evaluation.outputTokens,
        p_ai_latency_ms: evaluation.latencyMs,
      });
      json(response, 201, Array.isArray(completedRows) ? completedRows[0] : completedRows);
    } catch (error) {
      await rpc("fail_pitch_submission", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
        p_submission_id: reserved.submission_id,
        p_error_message: cleanText(error.message, 500),
      }).catch((databaseError) => console.error("Unable to record AI failure", databaseError));
      throw error;
    }
  } catch (error) {
    handleError(response, error);
  }
}
