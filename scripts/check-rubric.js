import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateDeanScore, RUBRIC_VERSION } from "../api/_ai.js";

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

const submissionHandler = await readFile(new URL("../api/submissions.js", import.meta.url), "utf8");
assert.equal((submissionHandler.match(/evaluatePitch\(/g) || []).length, 1);
assert.match(submissionHandler, /p_score_exact: evaluation\.score/);
assert.doesNotMatch(submissionHandler, /p_problem_user_score|p_need_significance_score|p_testability_score/);
assert.match(submissionHandler, /participantResult\([^\n]+round === 2\)/);
assert.match(submissionHandler, /if \(hideScore\) delete safe\.score/);
assert.match(submissionHandler, /if \(length > 500\)/);

const surveyHandler = await readFile(new URL("../api/survey.js", import.meta.url), "utf8");
assert.match(surveyHandler, /get_round2_result_after_survey/);
assert.match(surveyHandler, /if \(action === "complete"\) payload\.round2Result/);

const participantApp = await readFile(new URL("../app.js", import.meta.url), "utf8");
assert.doesNotMatch(participantApp, /Novelty|Workability|Specificity|novelty_rating|workability_rating|specificity_rating|dimension_scores/);
assert.match(participantApp, /const PRIZE_THRESHOLD = 75;/);
assert.match(participantApp, /function prizeEligible\(value\) \{ return numericScore\(value\) >= PRIZE_THRESHOLD; \}/);
assert.match(participantApp, /count > 0 && count <= 500/);
assert.match(participantApp, /maxlength="10000"/);
assert.doesNotMatch(participantApp, /\/api\/leaderboard|renderLeaderboard|loadLeaderboard/);

const participantHtml = await readFile(new URL("../index.html", import.meta.url), "utf8");
assert.match(participantHtml, /Research Participation &amp; Data Privacy Consent/);
assert.match(participantHtml, /Your ideas will remain private and will not be displayed publicly/);
assert.match(participantHtml, /email will be linked to this research record/);

const devServer = await readFile(new URL("../scripts/dev-server.js", import.meta.url), "utf8");
assert.doesNotMatch(devServer, /"leaderboard"/);

console.log("Four-dimension rubric checks passed.");
