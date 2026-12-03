import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createAppServer } from "../scripts/server.js";
import { databasePool, closeDatabase } from "../api/_database.js";
import { FAIL_ONCE } from "../api/_mock-ai.js";
const dbUrl = new URL(process.env.DATABASE_URL);
assert.ok(
  ["localhost", "127.0.0.1"].includes(dbUrl.hostname) &&
    /^\/idea_evol_hk_test/.test(dbUrl.pathname),
  "Local test database required",
);
process.env.AI_MODE = "mock";
// Instant, failure-free mock replies; provider latency is covered by scripts/load-test.js.
process.env.MOCK_AI_LATENCY_MS = "0";
process.env.MOCK_AI_FAIL_RATE = "0";
process.env.ADMIN_EXPORT_TOKEN = "local-test-admin-secret";
const server = createAppServer().listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}`;
async function call(token, body, query = "", expected = 200) {
  const r = await fetch(`${base}/api/classroom${query}`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json();
  assert.equal(r.status, expected, JSON.stringify(d));
  return d;
}
const admin = (body, q = "") =>
  call(process.env.ADMIN_EXPORT_TOKEN, body, "?admin=1" + q);
const session = `test_${Date.now()}`;
try {
  const roster = [
    { participant_code: "T", condition: "tell", consent: true },
    { participant_code: "A", condition: "ask", consent: true },
    { participant_code: "N", condition: "ask", consent: true },
    ...Array.from({ length: 70 }, (_, i) => ({
      participant_code: `C${i}`,
      condition: i % 2 ? "ask" : "tell",
      consent: true,
    })),
  ];
  const { links } = await admin({ action: "import", session, roster });
  await call("invalid", null, "", 401);
  await call(
    process.env.ADMIN_EXPORT_TOKEN,
    { action: "import", session, roster },
    "?admin=1",
    409,
  );
  for (const { token, participant_code } of links.slice(0, 3)) {
    const act = (action, data = {}, rid = crypto.randomUUID(), status = 200) =>
      call(token, { action, id: rid, ...data }, "", status);
    let s = await call(token);
    assert.equal(s.stage, "name");
    await act("v0", { text: "Must not skip name" }, undefined, 409);
    s = await act("identify", { name: "Student " + participant_code });
    assert.equal(s.stage, "v0");
    const entered = s.entered.v0;
    await act("begin-chat", {}, undefined, 409);
    await act("draft", { stage: "v0", text: "Original rough idea" });
    s = await call(token);
    assert.equal(s.drafts.v0, "Original rough idea");
    assert.equal(s.entered.v0, entered);
    const rid = crypto.randomUUID();
    s = await act("v0", { text: "Original rough idea" }, rid);
    assert.equal(s.stage, "intervention");
    assert.equal(s.diagnostic, undefined);
    assert.equal(s.condition, undefined);
    const count = s.messages.length;
    s = await act("v0", { text: "Original rough idea" }, rid);
    assert.equal(s.messages.length, count);
    await act("v0", { text: "Overwrite" }, undefined, 409);
    if (participant_code !== "T") {
      // Ask is a conversation: each answer gets an AI reply before the next turn.
      assert.equal(s.currentQuestion, 0);
      assert.equal(s.messages.at(-1).phase, "ask-reply");
      s = await act("answer", { question: 0, text: "Written answer" });
      assert.equal(s.currentQuestion, 1);
      assert.equal(s.messages.at(-1).phase, "ask-reply");
      assert.equal(s.messages.at(-1).role, "assistant");
      assert.equal(s.questions.length, 0);
      await act("answer", { question: 0, text: "duplicate" }, undefined, 400);
      await act("answer", { question: 3, text: "skip ahead" }, undefined, 400);
      // An AI failure keeps the answer as the draft; sending it again succeeds.
      const failing = `Second answer ${participant_code} ${FAIL_ONCE}`;
      await act("answer", { question: 1, text: failing }, undefined, 503);
      s = await call(token);
      assert.equal(s.currentQuestion, 1);
      assert.equal(s.drafts.answer_1, failing);
      assert.equal(s.messages.at(-1).role, "assistant");
      s = await act("answer", { question: 1, text: failing });
      assert.equal(s.currentQuestion, 2);
      assert.equal(s.drafts.answer_1, undefined);
      assert.equal(
        s.messages.filter((m) => m.phase === "ask-answer").length,
        2,
      );
      if (participant_code === "N") {
        for (let q = 2; q < 5; q++)
          s = await act("answer", { question: q, text: "Response " + q });
        assert.equal(s.currentQuestion, 5);
        assert.equal(s.answers.length, 5);
      }
    } else await act("answer", { question: 0, text: "x" }, undefined, 400);
    s = await act("begin-v1");
    assert.equal(s.messages.length, 0);
    assert.equal(s.drafts.v1, undefined);
    assert.ok(s.referenceMessages.some((m) => m.role === "assistant"));
    const writingEntered = s.entered.v1;
    await act("draft", {
      stage: "v1",
      text: "Draft preserved while reviewing",
    });
    s = await act("event", {
      type: "review_opened",
      clientTime: new Date().toISOString(),
    });
    s = await act("event", {
      type: "review_closed",
      clientTime: new Date().toISOString(),
    });
    assert.equal(s.stage, "v1");
    assert.equal(s.entered.v1, writingEntered);
    assert.equal(s.drafts.v1, "Draft preserved while reviewing");
    await act(
      "answer",
      { question: 0, text: "Not allowed from reference" },
      undefined,
      409,
    );
    await act("chat", { text: "Skip V1" }, undefined, 409);
    s = await act("v1", { text: "Independent V1" });
    assert.equal(s.stage, "chat-ready");
    const startId = crypto.randomUUID();
    s = await act("begin-chat", {}, startId);
    assert.equal(s.stage, "chat");
    assert.equal(s.messages.filter((m) => m.phase === "v1-feedback").length, 1);
    const opening = s.messages.at(-1).content;
    assert.ok(
      participant_code === "T"
        ? opening.includes("Make the target user")
        : opening.includes("Your revised idea now centres"),
    );
    s = await act("begin-chat", {}, startId);
    assert.equal(s.messages.filter((m) => m.phase === "v1-feedback").length, 1);
    assert.equal(s.messages.filter((m) => m.phase === "v1-context").length, 1);
    assert.ok(
      s.messages
        .find((m) => m.phase === "v1-context")
        .content.includes("Independent V1"),
    );
    if (participant_code !== "T") {
      const rid = crypto.randomUUID();
      s = await act("chat", { text: "Please discuss this" }, rid);
      const n = s.messages.length;
      s = await act("chat", { text: "Please discuss this" }, rid);
      assert.equal(s.messages.length, n);
    }
    s = await act("begin-v2");
    assert.equal(s.messages.length, 0);
    assert.ok(s.referenceMessages.length > 0);
    await act(
      "chat",
      { text: "Not allowed during final writing" },
      undefined,
      409,
    );
    s = await act("v2", { text: "Final V2" });
    assert.equal(s.stage, "complete");
    await act("v2", { text: "Overwrite final" }, undefined, 409);
  }
  const real = await admin(null, "&export=research");
  assert.ok(!real.participants.some((p) => p.config.provider === "mock"));
  const research = await admin(null, "&export=research&practice=1");
  const own = research.participants.filter(
    (p) => p.session_id === session && ["T", "A"].includes(p.code),
  );
  assert.equal(own.length, 2);
  for (const p of own) {
    assert.equal(Object.keys(p.state.versions).length, 3);
    assert.ok(p.state.entered.complete);
    assert.ok(p.state.events.some((e) => e.type === "v2_submitted"));
  }
  const blind = await admin(null, "&export=blind&practice=1");
  assert.ok(
    blind.packet.every((p) => Object.keys(p).sort().join(",") === "id,text"),
  );
  assert.ok(blind.key.length >= 6);
  // 70 participants starting simultaneously through the actual HTTP and PostgreSQL stack.
  await Promise.all(
    links.slice(3).map(async ({ token }) => {
      await call(token, {
        action: "identify",
        id: crypto.randomUUID(),
        name: "Concurrent student",
      });
      const s = await call(token, {
        id: crypto.randomUUID(),
        action: "v0",
        text: "Concurrent classroom idea",
      });
      assert.equal(s.stage, "intervention");
    }),
  );
  process.env.CLASSROOM_SESSION_ID = `joined_${Date.now()}`;
  for (const entry of ["tell", "ask"]) {
    const token = randomBytes(32).toString("base64url");
    await call(token, { action: "join", entry, name: "  " }, "", 400);
    const joined = await call(token, {
      action: "join",
      entry,
      name: "同名学生",
    });
    assert.equal(joined.stage, "v0");
    assert.equal(joined.entry, entry);
    assert.equal(joined.name, "同名学生");
    const retried = await call(token, {
      action: "join",
      entry,
      name: "同名学生",
    });
    assert.equal(joined.code, retried.code);
    assert.equal((await call(token)).code, joined.code);
    await call(
      token,
      {
        action: "join",
        entry: entry === "tell" ? "ask" : "tell",
        name: "同名学生",
      },
      "",
      409,
    );
    const response = await call(token, {
      action: "v0",
      id: crypto.randomUUID(),
      text: "My rough idea",
    });
    assert.ok(!JSON.stringify(response.messages).includes("同名学生"));
    assert.equal(response.questions.length, 0);
    assert.equal(response.askMode, entry === "ask");
    if (entry === "ask")
      assert.equal(
        response.messages.filter((m) => m.role === "assistant").length,
        1,
      );
  }
  const named = (
    await admin(null, "&export=research&practice=1")
  ).identity_mapping.filter(
    (r) => r.session_id === process.env.CLASSROOM_SESSION_ID,
  );
  assert.equal(named.length, 2);
  assert.ok(named.every((r) => r.name === "同名学生"));
  assert.notEqual(named[0].participant_code, named[1].participant_code);
  for (const path of ["/tell", "/ask"])
    assert.equal((await fetch(base + path)).status, 200);
  console.log(
    "PASS: Tell / Ask / named registration, stage gates, immutable versions, retries, recovery, exports, 70 concurrent mock first replies.",
  );
} finally {
  await new Promise((resolve) => server.close(resolve));
  await closeDatabase();
}
