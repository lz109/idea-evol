import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, select, validateOrigin } from "./_lib.js";
import { evaluatePitch } from "./_ai.js";

function participantResult(value) {
  if (!value) return value;
  const { neutral_summary: _neutralSummary, dimension_scores: _dimensionScores, ...safe } = value;
  return safe;
}

async function assignedFeedback(auth) {
  const rows = await rpc("assign_feedback_condition", {
    p_participant_id: auth.participantId,
    p_session_token_hash: auth.tokenHash,
  });
  const result = Array.isArray(rows) ? rows[0] : rows;
  if (!result) throw new Error("Unable to assign feedback condition");
  const { condition: _condition, ...safe } = result;
  return safe;
}

async function round2ConclusionFeedback(auth, submissionId) {
  // Authentication and ownership have already been checked by
  // get_experiment_submission/start_pitch_submission before this helper runs.
  const rows = await select(
    `submissions?participant_id=eq.${encodeURIComponent(auth.participantId)}`
      + `&id=eq.${encodeURIComponent(submissionId)}&select=conclusion_text`,
  );
  return Array.isArray(rows) && Array.isArray(rows[0]?.conclusion_text)
    ? rows[0].conclusion_text
    : [];
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "submit_pitch", 12, 3600);
    const auth = participantAuth(request);
    const round = Number(request.body?.round);
    const pitch = cleanText(request.body?.pitchText, 2000);
    const editEvents = Math.max(0, Math.min(100000, Number(request.body?.editEvents) || 0));
    const language = cleanText(request.body?.interfaceLanguage, 12);
    const normalized = pitch.trim().replace(/\s+/g, " ");
    const length = language === "en"
      ? (normalized.match(/[\p{Script=Han}]|[\p{L}\p{N}'-]+/gu) || []).length
      : Array.from(normalized).length;
    if (![1, 2].includes(round) || !pitch) {
      const error = new Error("Round and idea are required");
      error.status = 400;
      throw error;
    }
    if (length > 200) {
      const error = new Error("Idea must contain no more than 200 words or characters");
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
      const rows = await rpc("get_experiment_submission", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
        p_submission_id: reserved.submission_id,
      });
      const completed = participantResult(Array.isArray(rows) ? rows[0] : rows);
      const feedback = round === 1
        ? await assignedFeedback(auth)
        : { final_feedback: await round2ConclusionFeedback(auth, reserved.submission_id) };
      json(response, 200, { ...completed, ...feedback });
      return;
    }
    if (!reserved.should_evaluate) {
      json(response, 202, { ...reserved, message: "This pitch is still being evaluated." });
      return;
    }

    try {
      const evaluation = await evaluatePitch({
        pitch: reserved.problem_text,
        language: reserved.interface_language,
      });
      const completedRows = await rpc("complete_experiment_submission", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
        p_submission_id: reserved.submission_id,
        p_category: evaluation.category,
        p_score: evaluation.score,
        p_problem_user_score: evaluation.points.problem_user_specificity,
        p_need_significance_score: evaluation.points.need_significance,
        p_problem_solution_fit_score: evaluation.points.problem_solution_fit,
        p_value_mechanism_score: evaluation.points.value_mechanism,
        p_testability_score: evaluation.points.testability,
        p_dimension_scores: evaluation.dimensionScores,
        p_neutral_summary: evaluation.neutralSummary,
        p_priority_concerns: evaluation.priorityConcerns,
        p_inquiry_text: evaluation.inquiryText,
        p_conclusion_text: evaluation.conclusionText,
        p_word_counts: evaluation.wordCounts,
        p_generation_metadata: evaluation.generationMetadata,
        p_word_count: length,
        p_edit_events: editEvents,
        p_rubric_version: evaluation.rubricVersion,
        p_prompt_version: evaluation.promptVersion,
        p_model_name: evaluation.model,
        p_scoring_response_id: evaluation.responseId,
        p_input_tokens: evaluation.inputTokens,
        p_output_tokens: evaluation.outputTokens,
        p_ai_latency_ms: evaluation.latencyMs,
      });
      const completed = participantResult(Array.isArray(completedRows) ? completedRows[0] : completedRows);
      const feedback = round === 1
        ? await assignedFeedback(auth)
        : { final_feedback: evaluation.conclusionText };
      json(response, 201, { ...completed, ...feedback });
    } catch (error) {
      await rpc("fail_pitch_submission", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
        p_submission_id: reserved.submission_id,
        p_error_message: cleanText(error.message, 500),
      }).catch((databaseError) => console.error("Unable to record AI failure", databaseError));
      await rpc("record_experiment_event", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
        p_event_name: "generation_failed",
        p_event_data: { round, message: cleanText(error.message, 200) },
      }).catch(() => {});
      throw error;
    }
  } catch (error) {
    handleError(response, error);
  }
}
