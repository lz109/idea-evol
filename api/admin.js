import { allowMethod, handleError, json, requireAdmin, rpc, selectAll } from "./_lib.js";

function csvCell(value) {
  let text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

async function adminRows(order) {
  const [rows, contacts, round2Choices, feedbackSurveys, participationHistory, fourDimensionScores, classProfiles, ideaBaselineSurveys, motivationalScores] = await Promise.all([
    selectAll(`admin_export?select=*&order=${order}`),
    selectAll("admin_contacts?select=*"),
    selectAll("admin_round2_choices?select=*"),
    selectAll("admin_feedback_perception_surveys?select=*"),
    selectAll("admin_participation_history?select=*"),
    selectAll("admin_four_dimension_scores?select=*"),
    selectAll("admin_class_profiles?select=*"),
    selectAll("admin_idea_baseline_surveys?select=*"),
    selectAll("admin_motivational_scores?select=*"),
  ]);
  const contactByParticipant = new Map((contacts || []).map((item) => [item.participant_id, item]));
  const choiceByParticipant = new Map((round2Choices || []).map((item) => [item.participant_id, item.choice_mode]));
  const surveyByParticipant = new Map((feedbackSurveys || []).map((item) => [item.participant_id, item]));
  const participationByParticipant = new Map((participationHistory || []).map((item) => [item.participant_id, item.first_participation_self_report]));
  const fourDimensionsBySubmission = new Map((fourDimensionScores || []).map((item) => [item.submission_id, item]));
  const classProfileByParticipant = new Map((classProfiles || []).map((item) => [item.participant_id, item]));
  const ideaBaselineByParticipant = new Map((ideaBaselineSurveys || []).map((item) => [item.participant_id, item]));
  const motivationalBySubmission = new Map((motivationalScores || []).map((item) => [item.submission_id, item]));
  return (rows || []).map((row) => {
    const feedbackSurvey = surveyByParticipant.get(row.participant_id) || {
      useful: null,
      fair: null,
      acceptance: null,
      improvement_willingness: null,
      understood: null,
      feedback_survey_status: "not_started",
      feedback_survey_shown_at: null,
      feedback_survey_last_shown_at: null,
      feedback_survey_display_count: 0,
      feedback_survey_last_saved_at: null,
      feedback_survey_completed_at: null,
      feedback_survey_last_exited_at: null,
      feedback_survey_exit_count: 0,
    };
    return {
      ...row,
      ...(contactByParticipant.get(row.participant_id) || {}),
      ...feedbackSurvey,
      round2_choice_mode: choiceByParticipant.get(row.participant_id) || null,
      first_participation_self_report: participationByParticipant.get(row.participant_id) || null,
      ...(classProfileByParticipant.get(row.participant_id) || {}),
      ...(ideaBaselineByParticipant.get(row.participant_id) || {}),
      ...(row.submission_id ? fourDimensionsBySubmission.get(row.submission_id) || {} : {}),
      ...(row.submission_id ? motivationalBySubmission.get(row.submission_id) || {} : {}),
    };
  });
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["GET"])) return;
  try {
    requireAdmin(request);
    if (request.query?.view === "submissions") {
      const rows = await adminRows("participant_created_at.desc,round.asc");
      json(response, 200, { rows: rows || [], count: rows?.length || 0 });
      return;
    }
    if (request.query?.format === "csv") {
      const rows = await adminRows("participant_created_at.asc,round.asc");
      const columns = rows?.length ? Object.keys(rows[0]) : [];
      const csv = [columns.map(csvCell).join(","), ...(rows || []).map((row) => columns.map((key) => csvCell(row[key])).join(","))].join("\r\n");
      response.status(200)
        .setHeader("Content-Type", "text/csv; charset=utf-8")
        .setHeader("Content-Disposition", `attachment; filename="pitch-lab-${new Date().toISOString().slice(0, 10)}.csv"`)
        .end(`\uFEFF${csv}`);
      return;
    }
    const stats = await rpc("admin_dashboard_stats", {});
    json(response, 200, stats);
  } catch (error) {
    handleError(response, error);
  }
}
