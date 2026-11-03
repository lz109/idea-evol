import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateDeanScore, calculateMotivationalScore, DISPLAY_SCORE_VERSION, RUBRIC_VERSION } from "../api/_ai.js";

const dimensions = (novelty, workability, relevance, specificity) => ({
  novelty: { rating: novelty },
  workability: { rating: workability },
  relevance: { rating: relevance },
  specificity: { rating: specificity },
});

assert.equal(calculateDeanScore(dimensions(1, 1, 1, 1)), 0);
assert.equal(calculateDeanScore(dimensions(4, 4, 4, 4)), 75);
assert.equal(calculateDeanScore(dimensions(5, 5, 5, 5)), 100);
assert.equal(calculateDeanScore(dimensions(5, 4, 4, 4)), 81.25);
assert.equal(calculateDeanScore(dimensions(2, 2, 2, 1)), 18.75);
assert.equal(75 >= 75, true);
assert.equal(74.99 >= 75, false);
assert.equal(RUBRIC_VERSION, "dean-2006-context-adapted-four-dimension-v1");
assert.equal(DISPLAY_SCORE_VERSION, "classroom-motivational-v1");
assert.equal(calculateMotivationalScore(0, true), 61);
assert.equal(calculateMotivationalScore(25, true), 70);
assert.equal(calculateMotivationalScore(35, true), 74);
assert.equal(calculateMotivationalScore(50, true), 80);
assert.equal(calculateMotivationalScore(75, true), 90);
assert.equal(calculateMotivationalScore(100, true), 100);
assert.equal(calculateMotivationalScore(25, false), 25);
assert.equal(calculateMotivationalScore(75, false), 50);

const submissionHandler = await readFile(new URL("../api/submissions.js", import.meta.url), "utf8");
assert.equal((submissionHandler.match(/evaluatePitch\(/g) || []).length, 1);
assert.match(submissionHandler, /p_score_exact: evaluation\.score/);
assert.doesNotMatch(submissionHandler, /p_problem_user_score|p_need_significance_score|p_testability_score/);
assert.match(submissionHandler, /participantResult\([^\n]+round === 2\)/);
assert.match(submissionHandler, /if \(hideScore\) delete safe\.score/);
assert.match(submissionHandler, /if \(length > 500\)/);
assert.match(submissionHandler, /save_motivational_display_score/);
assert.match(submissionHandler, /if \(round === 1\) completed\.score = displayScore/);

const aiHandler = await readFile(new URL("../api/_ai.js", import.meta.url), "utf8");
assert.match(aiHandler, /It does not need to cover both the problem and solution/);

const surveyHandler = await readFile(new URL("../api/survey.js", import.meta.url), "utf8");
assert.match(surveyHandler, /get_round2_result_after_survey/);
assert.match(surveyHandler, /if \(action === "complete"\) payload\.round2Result/);

const participantApp = await readFile(new URL("../app.js", import.meta.url), "utf8");
assert.doesNotMatch(participantApp, /Novelty|Workability|Specificity|novelty_rating|workability_rating|specificity_rating|dimension_scores/);
assert.doesNotMatch(participantApp, /PRIZE_THRESHOLD|prizeEligible|獎品|领奖|prize threshold/i);
assert.match(participantApp, /你有一次提高分數的機會/);
assert.match(participantApp, /count > 0 && count <= 500/);
assert.match(participantApp, /maxlength="10000"/);
assert.doesNotMatch(participantApp, /\/api\/leaderboard|renderLeaderboard|loadLeaderboard/);
assert.match(participantApp, /name="coding-level"/);
assert.match(participantApp, /name="venture-experience"/);
assert.doesNotMatch(participantApp, /name="role"|name="age-group"|name="ai-use"|name="first-participation"/);
assert.match(participantApp, /用一年時間創業/);
assert.match(participantApp, /class="embedded-idea-survey"/);
assert.match(participantApp, /const CLASSROOM_VOICE_INPUT_ENABLED = false/);
assert.match(participantApp, /class="survey-question-title"/);
assert.doesNotMatch(participantApp, /function renderIdeaBaselineSurvey|ideaSurvey: renderIdeaBaselineSurvey/);
assert.match(participantApp, /action: "complete",\s+ideaHistory: state\.ideaBaselineSurvey\.ideaHistory/);
assert.match(participantApp, /在今天之前，這個 idea 的狀態最接近哪一種/);
assert.match(participantApp, /你願意在未來一年真正推進這個 idea 嗎/);

const participantHandler = await readFile(new URL("../api/participants.js", import.meta.url), "utf8");
assert.match(participantHandler, /create_class_participant/);
assert.match(participantHandler, /codingLevel < 1 \|\| codingLevel > 5/);
assert.doesNotMatch(participantHandler, /request\.body\?\.(role|ageGroup|priorAiUse|firstParticipation)/);

const classProfileMigration = await readFile(new URL("../supabase/migrations/019_student_class_profile.sql", import.meta.url), "utf8");
assert.match(classProfileMigration, /coding_level smallint/);
assert.match(classProfileMigration, /create_class_participant/);

const ideaSurveyHandler = await readFile(new URL("../api/idea-survey.js", import.meta.url), "utf8");
assert.match(ideaSurveyHandler, /save_idea_baseline_survey/);
assert.match(ideaSurveyHandler, /commitment < 1 \|\| commitment > 5/);

const ideaSurveyMigration = await readFile(new URL("../supabase/migrations/020_idea_baseline_survey.sql", import.meta.url), "utf8");
assert.match(ideaSurveyMigration, /idea_history.*new_today.*thought_before_private.*shared_before/);
assert.match(ideaSurveyMigration, /commitment smallint/);

const motivationalScoreMigration = await readFile(new URL("../supabase/migrations/021_motivational_display_scores.sql", import.meta.url), "utf8");
assert.match(motivationalScoreMigration, /display_score numeric\(5,2\)/);
assert.match(motivationalScoreMigration, /save_motivational_display_score/);
assert.match(motivationalScoreMigration, /greatest\(61::numeric, round\(60 \+ 0\.4 \* raw_score, 2\)\)/);
assert.match(motivationalScoreMigration, /least\(50::numeric, round\(raw_score, 2\)\)/);
assert.match(motivationalScoreMigration, /score_total_final_display/);
assert.match(motivationalScoreMigration, /admin_motivational_scores/);
assert.doesNotMatch(motivationalScoreMigration, /Existing student-class submission backfilled/);

const participantHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");
assert.match(participantHtml, /Research Participation &amp; Data Privacy Consent/);
assert.match(participantHtml, /Your ideas will remain private and will not be displayed publicly/);
assert.match(participantHtml, /email will be linked to this research record/);
assert.doesNotMatch(participantHtml, /<script src="vendor\/azure-speech-sdk\.js"><\/script>/);

const devServer = await readFile(new URL("../scripts/dev-server.js", import.meta.url), "utf8");
assert.doesNotMatch(devServer, /"leaderboard"/);

console.log("Four-dimension rubric checks passed.");
