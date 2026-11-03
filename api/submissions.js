import { allowMethod, cleanText, handleError, json, participantAuth, rateLimit, rpc, validateOrigin } from "./_lib.js";
import { evaluatePitch } from "./_ai.js";

function participantResult(value, hideScore = false) {
  if (!value) return value;
  const { neutral_summary: _neutralSummary, dimension_scores: _dimensionScores, ...safe } = value;
  if (hideScore) delete safe.score;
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

async function saveMotivationalScore(auth, submissionId, evaluation) {
  const rows = await rpc("save_motivational_display_score", {
    p_participant_id: auth.participantId,
    p_session_token_hash: auth.tokenHash,
    p_submission_id: submissionId,
    p_display_score: evaluation.displayScore,
    p_substantive_submission: evaluation.substantiveSubmission,
    p_substantive_reason: evaluation.substantiveReason,
    p_display_score_version: evaluation.displayScoreVersion,
  });
  const result = Array.isArray(rows) ? rows[0] : rows;
  return Number(result?.display_score ?? evaluation.displayScore);
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["POST"])) return;
  try {
    validateOrigin(request);
    await rateLimit(request, "submit_pitch", 12, 3600);
    const auth = participantAuth(request);
    const round = Number(request.body?.round);
    const pitch = cleanText(request.body?.pitchText, 10000);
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
    if (length > 500) {
      const error = new Error("Idea must contain no more than 500 words or characters");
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
      const completed = participantResult(Array.isArray(rows) ? rows[0] : rows, round === 2);
      const feedback = round === 1
        ? await assignedFeedback(auth)
        : {};
      json(response, 200, { ...completed, ...feedback });
      return;
    }
    if (!reserved.should_evaluate) {
      json(response, 202, { ...reserved, message: "This pitch is still being evaluated." });
      return;
    }

    let evaluationCompleted = false;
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
        p_score_exact: evaluation.score,
        p_novelty_rating: evaluation.dimensionScores.novelty.rating,
        p_novelty_reason: evaluation.dimensionScores.novelty.reason,
        p_workability_rating: evaluation.dimensionScores.workability.rating,
        p_workability_reason: evaluation.dimensionScores.workability.reason,
        p_relevance_rating: evaluation.dimensionScores.relevance.rating,
        p_relevance_reason: evaluation.dimensionScores.relevance.reason,
        p_specificity_rating: evaluation.dimensionScores.specificity.rating,
        p_specificity_reason: evaluation.dimensionScores.specificity.reason,
        p_neutral_summary: evaluation.neutralSummary,
        p_priority_concerns: evaluation.priorityConcerns,
        p_inquiry_text: evaluation.inquiryText,
        p_conclusion_text: evaluation.conclusionText,
        p_word_counts: evaluation.wordCounts,
        p_generation_metadata: evaluation.generationMetadata,
        p_word_count: length,
        p_edit_events: editEvents,
        p_rubric_version: evaluation.rubricVersion,
        p_scoring_prompt_version: evaluation.scoringPromptVersion,
        p_feedback_prompt_version: evaluation.feedbackPromptVersion,
        p_model_name: evaluation.model,
        p_scoring_response_id: evaluation.scoringResponseId,
        p_feedback_response_id: evaluation.feedbackResponseId,
        p_input_tokens: evaluation.inputTokens,
        p_output_tokens: evaluation.outputTokens,
        p_ai_latency_ms: evaluation.latencyMs,
      });
      evaluationCompleted = true;
      const displayScore = await saveMotivationalScore(auth, reserved.submission_id, evaluation);
      const completed = participantResult(Array.isArray(completedRows) ? completedRows[0] : completedRows, round === 2);
      if (round === 1) completed.score = displayScore;
      const feedback = round === 1
        ? await assignedFeedback(auth)
        : {};
      json(response, 201, { ...completed, ...feedback });
    } catch (error) {
      if (!evaluationCompleted) {
        await rpc("fail_pitch_submission", {
          p_participant_id: auth.participantId,
          p_session_token_hash: auth.tokenHash,
          p_submission_id: reserved.submission_id,
          p_error_message: cleanText(error.message, 500),
        }).catch((databaseError) => console.error("Unable to record AI failure", databaseError));
      }
      await rpc("record_experiment_event", {
        p_participant_id: auth.participantId,
        p_session_token_hash: auth.tokenHash,
        p_event_name: evaluationCompleted ? "display_score_persistence_failed" : "generation_failed",
        p_event_data: { round, message: cleanText(error.message, 200) },
      }).catch(() => {});
      throw error;
    }
  } catch (error) {
    handleError(response, error);
  }
}
