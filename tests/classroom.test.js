import test from "node:test";
import assert from "node:assert/strict";
import { firstValid, configuration } from "../api/_classroom-ai.js";
import {
  publicState,
  initialState,
  includeRevisedIdea,
} from "../api/classroom.js";
test("writing projection provides read-only history without exposing diagnostics", () => {
  const s = initialState();
  s.stage = "v1";
  s.diagnostic = { secret: true };
  s.messages = [{ content: "hidden" }];
  const p = publicState({ code: "P1", condition: "ask", consent: true }, s, {
    provider: "mock",
  });
  assert.equal(p.condition, undefined);
  assert.equal(p.diagnostic, undefined);
  assert.deepEqual(p.messages, []);
  assert.deepEqual(p.referenceMessages, s.messages);
});
test("first replies reject malformed output and production forbids mock", () => {
  assert.throws(() => firstValid({ questions: ["One?"] }, "ask"));
  firstValid({ questions: ["One?", "Two?", "Three?", "Four?"] }, "ask");
  assert.throws(() =>
    firstValid(
      { questions: ["First? Second?", "Two?", "Three?", "Four?"] },
      "ask",
    ),
  );
  assert.throws(() => firstValid({ formulation: {} }, "tell"));
  process.env.AI_MODE = "mock";
  process.env.NODE_ENV = "production";
  assert.throws(configuration);
  delete process.env.NODE_ENV;
});

test("DeepSeek adapter retries invalid output, keeps hidden diagnosis out of follow-up and never uses OpenAI", async () => {
  const { firstReply, continueChat, THANKS } =
    await import("../api/_classroom-ai.js");
  const original = globalThis.fetch;
  const requests = [];
  process.env.DEEPSEEK_API_KEY = "test-only-never-sent";
  const config = { provider: "deepseek", model: "test-model" };
  const diagnosis = {
    elements: Object.fromEntries(
      ["users", "need", "solution", "market", "value"].map((k) => [k, "vague"]),
    ),
    assumptions: ["Need exists", "Users participate"],
    weakest: "market",
  };
  const replies = [
    diagnosis,
    { questions: ["Invalid?"] },
    {
      questions: [
        "Who uses it?",
        "What need exists?",
        "How does it work?",
        "Which assumptions need testing?",
      ],
    },
    { content: THANKS },
  ];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    requests.push(JSON.parse(options.body));
    return {
      ok: true,
      json: async () => ({
        id: "test-reply",
        model: "test-model",
        usage: { total_tokens: 10 },
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: requests.at(-1).response_format
                ? JSON.stringify(replies.shift())
                : replies.shift().content,
            },
          },
        ],
      }),
    };
  };
  try {
    const first = await firstReply("rough idea", "ask", config);
    assert.equal(first.attempts.length, 3);
    assert.equal(first.attempts[1].valid, false);
    assert.equal(first.questions.length, 4);
    const history = [
      { role: "user", content: "rough idea" },
      { role: "assistant", content: first.content },
      { role: "user", content: "Thanks" },
    ];
    const next = await continueChat(history, config);
    assert.equal(next.content, THANKS);
    assert.deepEqual(requests.at(-1).messages.slice(1), history);
    assert.ok(!JSON.stringify(requests.at(-1)).includes("Need exists"));
  } finally {
    globalThis.fetch = original;
    delete process.env.DEEPSEEK_API_KEY;
  }
});

test("active sessions add V1 once before a pending request, preserving original versions", () => {
  const s = initialState();
  s.stage = "chat";
  s.versions.v0 = { text: "Old idea" };
  s.versions.v1 = { text: "Revised idea", at: "2026-12-02T00:00:00Z" };
  s.messages = [
    { role: "user", content: "Old idea", phase: "v0" },
    { role: "user", content: "My question", phase: "chat" },
  ];
  s.pending = { text: "My question", id: "pending" };
  includeRevisedIdea(s);
  includeRevisedIdea(s);
  assert.equal(s.messages.length, 3);
  assert.equal(s.messages[1].phase, "v1-context");
  assert.ok(s.messages[1].content.includes("Revised idea"));
  assert.equal(s.messages.at(-1).content, "My question");
  assert.equal(s.versions.v0.text, "Old idea");
  assert.equal(
    s.events.filter((e) => e.type === "v1_added_to_chat_context").length,
    1,
  );
});

test("V1 feedback and subsequent chat retain Tell/Ask conditions and latest idea", async () => {
  const { revisionReply, continueChat } =
    await import("../api/_classroom-ai.js");
  const oldFetch = globalThis.fetch;
  const oldKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-not-sent";
  const requests = [];
  globalThis.fetch = async (_, options) => {
    requests.push(JSON.parse(options.body));
    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: "Who is the user? What evidence supports their need?",
            },
          },
        ],
      }),
    };
  };
  try {
    const history = [
      { role: "user", content: "Original idea" },
      {
        role: "user",
        content: "Latest revised idea: peer tutoring",
        phase: "v1-context",
      },
    ];
    const config = { provider: "deepseek", model: "test-model" };
    await revisionReply(history, "ask", config);
    assert.match(
      requests.at(-1).messages[0].content,
      /multiple related questions/,
    );
    assert.match(requests.at(-1).messages[0].content, /Start now/);
    assert.deepEqual(
      requests.at(-1).messages.slice(1),
      history.map(({ role, content }) => ({ role, content })),
    );
    await revisionReply(history, "tell", config);
    assert.match(
      requests.at(-1).messages[0].content,
      /improvement suggestions/,
    );
    await continueChat(
      [...history, { role: "user", content: "First-year students" }],
      config,
      "ask",
    );
    assert.match(requests.at(-1).messages[0].content, /not direct advice/);
    assert.doesNotMatch(requests.at(-1).messages[0].content, /Start now/);
    await continueChat(history, config, "tell");
    assert.match(requests.at(-1).messages[0].content, /freely answer/);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = oldKey;
  }
});
