import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import pg from "pg";
import { rpc, databasePool, closeDatabase, validParticipantSession, readAdminView, connectionOptions } from "../api/_database.js";
import { sha256 } from "../api/_lib.js";
import { createAppServer } from "../scripts/server.js";
import { initializeDatabase } from "../scripts/init-database.js";

// Never run this write-heavy test against a production database.
const target = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
assert.ok(["127.0.0.1", "localhost"].includes(target.hostname), "Integration tests require localhost");
assert.match(target.pathname, /^\/idea_evol_hk_test(?:_[a-z0-9_]+)?$/);
const runId = randomBytes(8).toString("hex");
process.env.ADMIN_EXPORT_TOKEN = randomBytes(32).toString("hex");
process.env.IP_HASH_SALT = randomBytes(32).toString("hex");
const server = createAppServer().listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;
process.env.APP_ORIGIN = origin;
async function api(path, payload, participant, admin = false) {
  const headers = { "Content-Type": "application/json", Origin: origin };
  if (participant) {
    headers["x-participant-id"] = participant.id;
    headers.Authorization = `Bearer ${participant.token}`;
  }
  if (admin) headers.Authorization = `Bearer ${process.env.ADMIN_EXPORT_TOKEN}`;
  const response = await fetch(origin + path, { method: payload === undefined ? "GET" : "POST", headers, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) });
  const text = await response.text();
  assert.ok(response.ok, `${path}: ${response.status} ${text}`);
  return response.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text;
}
async function participant(viaHttp = false) {
  if (viaHttp) {
    const row = await api("/api/participants", { role: "本科生", ageGroup: "18-24", priorVentureExperience: "no", priorAiUse: "yes", firstParticipation: "yes", interfaceLanguage: "zh-Hans" });
    return { id: row.participant_id, token: row.sessionToken, auth: { p_participant_id: row.participant_id, p_session_token_hash: sha256(row.sessionToken) } };
  }
  const token = randomBytes(32).toString("hex");
  const [row] = await rpc("create_experiment_participant", {
    p_session_token_hash: sha256(token), p_role: "本科生", p_interface_language: "zh-Hans",
    p_consent_at: new Date().toISOString(), p_user_agent: "integration", p_age_group: "18-24",
    p_prior_venture_experience: "no", p_prior_ai_use: "yes", p_first_participation_self_report: "yes",
  });
  return { id: row.participant_id, token, auth: { p_participant_id: row.participant_id, p_session_token_hash: sha256(token) } };
}
async function reserve(p, round) {
  return rpc("start_pitch_submission", { ...p.auth, p_round: round, p_problem_text: "改善校园午餐排队，预约分时取餐。", p_solution_text: "改善校园午餐排队，预约分时取餐。", p_started_at: null, p_interface_language: null });
}
async function complete(p, id) {
  return rpc("complete_experiment_submission", {
    ...p.auth, p_submission_id: id, p_category: "教育與校園", p_score_exact: 75,
    p_novelty_rating: 4, p_novelty_reason: "Distinct mechanism",
    p_workability_rating: 4, p_workability_reason: "Plausible operation",
    p_relevance_rating: 4, p_relevance_reason: "Addresses queues",
    p_specificity_rating: 4, p_specificity_reason: "Clear user",
    p_neutral_summary: "校园午餐预约方案", p_priority_concerns: [{ dimension: "novelty", concern: "test" }],
    p_inquiry_text: ["谁使用？", "如何操作？", "何时取餐？"], p_conclusion_text: ["明确用户", "说明操作", "明确时段"],
    p_word_counts: { inquiry: [3, 4, 4], conclusion: [4, 4, 4] }, p_generation_metadata: { test: true },
    p_word_count: 20, p_edit_events: 1, p_rubric_version: "dean-2006-context-adapted-four-dimension-v1",
    p_scoring_prompt_version: "test-score", p_feedback_prompt_version: "test-feedback", p_model_name: "test-fixture-no-ai",
    p_scoring_response_id: "test-score", p_feedback_response_id: "test-feedback", p_input_tokens: 0, p_output_tokens: 0, p_ai_latency_ms: 0,
  });
}
try {
  await initializeDatabase(); // A matching initialized database must be a no-op.
  const statsBefore = await rpc("admin_dashboard_stats", {});
  const p = await participant(true);
  assert.equal(await validParticipantSession(p.id, p.auth.p_session_token_hash), true);
  assert.equal(await validParticipantSession(p.id, "wrong"), false);
  await assert.rejects(rpc("assign_feedback_condition", { ...p.auth, p_session_token_hash: "wrong" }), { status: 401 });
  await assert.rejects(databasePool().query("SELECT * FROM public.participants"), { code: "42501" });
  await assert.rejects(databasePool().query("CREATE TABLE public.forbidden(id int)"), { code: "42501" });
  await assert.rejects(databasePool().query("SELECT public.admin_dashboard_stats(); SET ROLE idea_evol_owner"), { code: "42501" });
  const reservations = await Promise.all(Array.from({ length: 8 }, () => reserve(p, 1)));
  assert.equal(reservations.filter(rows => rows[0].should_evaluate).length, 1);
  assert.equal(new Set(reservations.map(rows => rows[0].submission_id)).size, 1);
  const completed = await complete(p, reservations[0][0].submission_id);
  assert.equal(completed[0].score, 75);
  assert.equal(completed[0].dimension_scores.novelty.rating, 4);
  const assignments = await Promise.all(Array.from({ length: 10 }, () => rpc("assign_feedback_condition", p.auth)));
  assert.equal(new Set(assignments.map(rows => rows[0].condition)).size, 1);
  // Retrying a completed submission goes through the real HTTP handler without calling AI.
  const repeated = await api("/api/submissions", { round: 1, pitchText: "改善校园午餐排队", interfaceLanguage: "zh-Hans" }, p);
  assert.equal(repeated.score, 75);
  assert.equal(repeated.dimension_scores, undefined);
  assert.equal(repeated.condition, undefined);
  await api("/api/decision", { status: "revised", decisionLatencyMs: 1000 }, p);
  const [second] = await reserve(p, 2);
  await complete(p, second.submission_id);
  assert.deepEqual(await rpc("get_round2_result_after_survey", p.auth), []);
  const hidden = await api("/api/submissions", { round: 2, pitchText: "修改后的校园午餐方案", interfaceLanguage: "zh-Hans" }, p);
  assert.equal(hidden.score, undefined);
  await api("/api/survey", { action: "save", answers: { useful: 4 } }, p);
  assert.equal((await api("/api/survey", undefined, p)).useful, 4);
  const survey = await api("/api/survey", { action: "complete", answers: { useful: 4, fair: 4, acceptance: 4, improvementWillingness: 4, understood: 4 } }, p);
  assert.equal(survey.round2Result.score, 75);
  await api("/api/contact-email", { email: `${runId}@example.com` }, p);
  await api("/api/events", { eventName: "test", eventData: { fixture: true } }, p);
  const listing = await api("/api/admin?view=submissions", undefined, undefined, true);
  assert.ok(listing.rows.some(row => row.participant_id === p.id && row.score_exact === 75));
  const csv = await api("/api/admin?format=csv", undefined, undefined, true);
  assert.ok(csv.includes(p.id));
  assert.ok(csv.includes("test-fixture-no-ai"));
  assert.ok(!csv.includes(p.auth.p_session_token_hash));
  for (const view of ["admin_contacts", "admin_round2_choices", "admin_feedback_perception_surveys", "admin_participation_history", "admin_four_dimension_scores"]) assert.ok((await readAdminView(view)).length);
  const others = await Promise.all(Array.from({ length: 9 }, () => participant()));
  for (const other of others) { const [row] = await reserve(other, 1); await complete(other, row.submission_id); }
  await Promise.all(others.map(other => rpc("assign_feedback_condition", other.auth)));
  const stats = await rpc("admin_dashboard_stats", {});
  assert.equal(stats.participants - statsBefore.participants, 10);
  assert.ok(Math.abs(stats.conditions.inquiry - stats.conditions.conclusion) <= 1);
  await api("/api/decision", { status: "kept", decisionLatencyMs: 100 }, others[0]);
  await api("/api/survey", { action: "complete", answers: { useful: 3, fair: 3, acceptance: 3, improvementWillingness: 3, understood: 3 } }, others[0]);
  const retry = await participant();
  const [failed] = await reserve(retry, 1);
  await rpc("fail_pitch_submission", { ...retry.auth, p_submission_id: failed.submission_id, p_error_message: "fixture" });
  const [retried] = await reserve(retry, 1);
  assert.equal(retried.submission_id, failed.submission_id);
  assert.equal(retried.should_evaluate, true);
  assert.equal(await rpc("consume_rate_limit", { p_key: runId, p_action: "test", p_limit: 1, p_window_seconds: 60 }), true);
  assert.equal(await rpc("consume_rate_limit", { p_key: runId, p_action: "test", p_limit: 1, p_window_seconds: 60 }), false);
  const owner = new pg.Client(connectionOptions(process.env.MIGRATION_DATABASE_URL));
  await owner.connect();
  try {
    const def = await owner.query("SELECT pg_get_functiondef('public.assign_feedback_condition(uuid,text)'::regprocedure) AS sql");
    assert.match(def.rows[0].sql, /begin\n  perform pg_advisory_xact_lock/);
  } finally { await owner.end(); }
  const beforeReinit = await rpc("admin_dashboard_stats", {});
  await initializeDatabase();
  assert.deepEqual(await rpc("admin_dashboard_stats", {}), beforeReinit);
  console.log("Integration passed: new DB, least privileges, both rounds, JSONB/numeric values, retries, concurrent assignment, survey gating, contacts, admin JSON/CSV, rate limits. No external AI calls.");
} finally {
  await new Promise(resolve => server.close(resolve));
  await closeDatabase();
}
