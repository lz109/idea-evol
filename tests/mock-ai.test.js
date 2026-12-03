import test from "node:test";
import assert from "node:assert/strict";
import {
  firstReply,
  continueChat,
  revisionReply,
  askReply,
} from "../api/_classroom-ai.js";
import {
  mockCompletion,
  mockSettings,
  resetMock,
  FAIL_ONCE,
  FAIL_ALWAYS,
} from "../api/_mock-ai.js";

const config = { provider: "mock", model: "local-fixture" };
const env = (vars, fn) => async () => {
  const saved = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  resetMock();
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(saved))
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
};
const quiet = {
  MOCK_AI_LATENCY_MS: "0",
  MOCK_AI_FAIL_RATE: "0",
  MOCK_AI_MAX_CONCURRENCY: undefined,
  NODE_ENV: undefined,
};

test(
  "mock Tell and Ask replies pass the real validators and record attempts",
  env(quiet, async () => {
    const tell = await firstReply("An app for lost umbrellas", "tell", config);
    assert.match(tell.content, /One concrete improvement/);
    assert.deepEqual(tell.questions, []);
    assert.equal(tell.diagnostic.weakest, "market");
    assert.equal(tell.attempts.length, 2);
    assert.ok(
      tell.attempts.every((a) => a.valid && a.model === "local-fixture"),
    );
    const ask = await firstReply("An app for lost umbrellas", "ask", config);
    assert.match(ask.content, /completely different place/);
    const history = [{ role: "user", content: "V1 text" }];
    assert.match((await askReply(history, config)).content, /new angle/);
    assert.match(
      (await revisionReply(history, "tell", config)).content,
      /^Make the target user/,
    );
    assert.match(
      (await revisionReply(history, "ask", config)).content,
      /^Your revised idea/,
    );
    assert.match(
      (await continueChat(history, config, "ask")).content,
      /simulated response/,
    );
    const zh = [{ role: "user", content: "一个帮助学生找室友的应用" }];
    assert.match((await continueChat(zh, config, "tell")).content, /模拟回复/);
  }),
);

test(
  "fail-once marker fails the first request for that text and lets the retry succeed",
  env(quiet, async () => {
    const v0 = `Rough idea ${FAIL_ONCE}`;
    const error = await firstReply(v0, "tell", config).catch((e) => e);
    assert.match(error.message, /Retry the same submission/);
    assert.deepEqual(
      error.attempts.filter((a) => !a.valid).map((a) => a.error),
      ["provider_429"],
    );
    assert.ok((await firstReply(v0, "tell", config)).content);
    const chat = [{ role: "user", content: `Question ${FAIL_ONCE}` }];
    await assert.rejects(continueChat(chat, config, "tell"));
    assert.ok((await continueChat(chat, config, "tell")).content);
    const always = [{ role: "user", content: `Broken ${FAIL_ALWAYS}` }];
    for (let i = 0; i < 3; i++)
      await assert.rejects(continueChat(always, config, "tell"));
  }),
);

test(
  "latency, random failures and concurrency limits are configurable and deterministic",
  env(
    {
      ...quiet,
      MOCK_AI_LATENCY_MS: "40-60",
      MOCK_AI_FAIL_RATE: "0.5",
      MOCK_AI_SEED: "s1",
    },
    async () => {
      assert.deepEqual(mockSettings().latency, [40, 60]);
      assert.throws(() => mockSettings({ MOCK_AI_LATENCY_MS: "9-1" }));
      assert.throws(() => mockSettings({ MOCK_AI_FAIL_RATE: "2" }));
      const outcomes = async () => {
        resetMock();
        const out = [];
        for (let i = 0; i < 8; i++)
          out.push(
            await mockCompletion(
              "chat",
              [{ role: "user", content: `m${i}` }],
              false,
              config,
            ).then(
              () => "ok",
              (e) => e.providerStatus,
            ),
          );
        return out;
      };
      const started = Date.now();
      const first = await outcomes();
      assert.ok(Date.now() - started >= 8 * 40, "latency applied");
      assert.deepEqual(
        await outcomes(),
        first,
        "same seed gives the same sequence",
      );
      assert.ok(first.includes("ok") && first.includes(503), first.join());
      process.env.MOCK_AI_LATENCY_MS = "30";
      process.env.MOCK_AI_FAIL_RATE = "0";
      process.env.MOCK_AI_MAX_CONCURRENCY = "2";
      const burst = await Promise.allSettled(
        [1, 2, 3].map((i) =>
          mockCompletion(
            "chat",
            [{ role: "user", content: `c${i}` }],
            false,
            config,
          ),
        ),
      );
      assert.deepEqual(
        burst.map((r) => r.status === "fulfilled" || r.reason.providerStatus),
        [true, true, 429],
      );
    },
  ),
);

test(
  "mock provider refuses to run in production even if called directly",
  env({ ...quiet, NODE_ENV: "production" }, async () => {
    await assert.rejects(
      mockCompletion("chat", [{ role: "user", content: "x" }], false, config),
      /forbidden in production/,
    );
  }),
);
