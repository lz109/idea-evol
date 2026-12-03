import test from "node:test";
import assert from "node:assert/strict";
import {
  replyIssues,
  configuration,
  splitMove,
  systemPrompt,
} from "../api/_classroom-ai.js";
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
test("reply checks catch templates, scores, interrogation and wrong language; production forbids mock", () => {
  const en = "English",
    zh = "Simplified Chinese";
  assert.deepEqual(
    replyIssues(
      "ask",
      "You’ve just shifted the idea from tutoring to companionship. If it happened at night instead, what might change?",
      en,
    ),
    [],
  );
  assert.deepEqual(
    replyIssues(
      "ask",
      "你刚把想法从辅导转向了陪伴。如果换到晚上进行，会有什么不同？",
      zh,
    ),
    [],
  );
  assert.deepEqual(
    replyIssues("ask", "Great idea! Who? Why? How?", en).sort(),
    ["praise_opening", "too_many_questions"],
  );
  assert.ok(
    replyIssues(
      "ask",
      "Consider:\n1. Who uses it\n2. Where it runs",
      en,
    ).includes("list"),
  );
  assert.ok(
    replyIssues("tell", "Users: students\nNeed: cheaper food", en).includes(
      "criteria_heading",
    ),
  );
  assert.ok(
    replyIssues("tell", "Overall I would give it 7/10.", en).includes("score"),
  );
  assert.ok(replyIssues("tell", "这个想法可以打8分。", zh).includes("score"));
  assert.ok(
    replyIssues("tell", "This is a reply in English.", zh).includes(
      "wrong_language",
    ),
  );
  assert.ok(replyIssues("tell", "word ".repeat(160), en).includes("too_long"));
  process.env.AI_MODE = "mock";
  process.env.NODE_ENV = "production";
  assert.throws(configuration);
  delete process.env.NODE_ENV;
});

test("DeepSeek adapter retries invalid output, keeps hidden diagnosis out of replies and never uses OpenAI", async () => {
  const { firstReply, continueChat, THANKS, ASK_RULES } =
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
  let json = [diagnosis];
  const text = [
    "Great! Who uses it? Why? How?",
    "You started from crowded canteens. If the queue were the product rather than the problem, what could it become?",
    THANKS,
  ];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    const body = JSON.parse(options.body);
    requests.push(body);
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
              content: body.response_format
                ? JSON.stringify(json.shift() ?? { broken: true })
                : text.shift(),
            },
          },
        ],
      }),
    };
  };
  try {
    const first = await firstReply("crowded canteens", "ask", config);
    assert.equal(first.attempts.length, 3);
    assert.match(
      first.attempts.find((a) => !a.valid).error,
      /^invalid_reply:.*too_many_questions/,
    );
    assert.deepEqual(first.diagnostic, diagnosis);
    assert.deepEqual(first.questions, []);
    assert.match(first.content, /^You started from crowded canteens/);
    const replyRequests = requests.filter((r) => !r.response_format);
    assert.ok(replyRequests.every((r) => r.max_tokens <= 600));
    assert.ok(replyRequests[0].messages[0].content.includes(ASK_RULES));
    assert.ok(!JSON.stringify(replyRequests).includes("Need exists"));
    const history = [
      { role: "user", content: "crowded canteens" },
      { role: "assistant", content: first.content },
      { role: "user", content: "Thanks" },
    ];
    const next = await continueChat(history, config);
    assert.equal(next.content, THANKS);
    assert.deepEqual(requests.at(-1).messages.slice(1), history);
    // A failed hidden diagnostic does not block the student's reply.
    json = [];
    text.push(
      "You mentioned canteens. What if it happened somewhere with no queue at all?",
    );
    const degraded = await firstReply("canteens again", "ask", config);
    assert.equal(degraded.diagnosticFailed, true);
    assert.equal(degraded.diagnostic, null);
    assert.match(degraded.content, /no queue/);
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

test("V1 feedback and subsequent chat retain Tell/Ask rules, reply language and latest idea", async () => {
  const { revisionReply, continueChat, TELL_RULES, ASK_RULES } =
    await import("../api/_classroom-ai.js");
  const oldFetch = globalThis.fetch;
  const oldKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "test-not-sent";
  const requests = [];
  globalThis.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    const zh = body.messages[0].content.includes("Write in Simplified Chinese");
    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: zh
                ? "你把想法聚焦到了同伴辅导。如果改在线上进行，会有什么不同？"
                : "You have focused the idea on peer tutoring. If it ran online instead, what might change?",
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
        content:
          "My revised idea (V1). Use this as my latest idea for our conversation:\n\nPeer tutoring",
        phase: "v1-context",
      },
    ];
    const config = { provider: "deepseek", model: "test-model" };
    await revisionReply(history, "ask", config);
    const system = () => requests.at(-1).messages[0].content;
    assert.ok(system().includes(ASK_RULES));
    assert.match(system(), /Reply to V1 now/);
    assert.match(system(), /Write in English/);
    assert.deepEqual(
      requests.at(-1).messages.slice(1),
      history.map(({ role, content }) => ({ role, content })),
    );
    await revisionReply(history, "tell", config);
    assert.ok(system().includes(TELL_RULES));
    await continueChat(
      [...history, { role: "user", content: "我想改成线上辅导" }],
      config,
      "ask",
    );
    assert.match(system(), /Write in Simplified Chinese/);
    assert.match(system(), /Continue the conversation/);
    assert.doesNotMatch(system(), /Reply to V1 now/);
    // V1 written in Chinese decides the language even though the wrapper is English.
    await revisionReply(
      [
        history[0],
        {
          ...history[1],
          content: history[1].content.replace("Peer tutoring", "同伴辅导"),
        },
      ],
      "tell",
      config,
    );
    assert.match(system(), /Write in Simplified Chinese/);
    for (const r of requests)
      assert.doesNotMatch(
        r.messages[0].content,
        /users, need, solution, market and value|covering missing/,
      );
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = oldKey;
  }
});

test("Ask move tag is stripped, stored and used to vary the next move", () => {
  assert.deepEqual(
    splitMove("[move: change context]\nWhat if it ran at night?"),
    {
      content: "What if it ran at night?",
      move: "change context",
    },
  );
  assert.deepEqual(splitMove("No tag here?"), {
    content: "No tag here?",
    move: null,
  });
  assert.equal(splitMove("[move: invented]\nHi").move, null);
  assert.deepEqual(splitMove("[change context]\n\nWhat if?"), {
    content: "What if?",
    move: "change context",
  });
  assert.equal(splitMove("[Note] keep this").content, "[Note] keep this");
  assert.deepEqual(
    splitMove("[Move: none – the student wants to stop]\nThanks."),
    {
      content: "Thanks.",
      move: "none",
    },
  );
  assert.equal(
    splitMove("[move: loosen an assumption] What if?").move,
    "loosen assumption",
  );
  assert.ok(
    replyIssues("ask", "Where else? [move: combine ideas]", "English").includes(
      "leaked_tag",
    ),
  );
  assert.match(
    systemPrompt("ask", "turn", "English", "change context"),
    /previous turn used "change context"; choose a different move/,
  );
  assert.doesNotMatch(systemPrompt("tell", "turn", "English"), /\[move:/);
});

test("earlier Ask turns are sent to the model with their move tags", async () => {
  const { askReply } = await import("../api/_classroom-ai.js");
  const oldFetch = globalThis.fetch;
  process.env.DEEPSEEK_API_KEY = "test-not-sent";
  let sent;
  globalThis.fetch = async (_, options) => {
    sent = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content:
                "[move: combine ideas]\nYou paired them. What else could join?",
            },
          },
        ],
      }),
    };
  };
  try {
    const r = await askReply(
      [
        { role: "user", content: "Idea" },
        { role: "assistant", content: "Where else?", move: "change context" },
        { role: "user", content: "At home" },
      ],
      { provider: "deepseek", model: "test-model" },
    );
    assert.equal(
      sent.messages[2].content,
      "[move: change context]\nWhere else?",
    );
    assert.equal(sent.messages[3].content, "At home");
    assert.equal(r.move, "combine ideas");
    assert.equal(r.content, "You paired them. What else could join?");
  } finally {
    globalThis.fetch = oldFetch;
    delete process.env.DEEPSEEK_API_KEY;
  }
});
