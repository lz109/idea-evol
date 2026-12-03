// Deterministic stand-in for the DeepSeek chat-completions call, for local
// development, browser tests and load tests only. Production refuses it.
//
// Replies go through the same validation, retry and attempt-logging code as
// real provider replies (see generate() in _classroom-ai.js).
//
// Environment (all optional):
//   MOCK_AI_LATENCY_MS       "0" (default), "800", or a range "800-2500" per provider call
//   MOCK_AI_FAIL_RATE        0..1 probability that a provider call returns MOCK_AI_FAIL_STATUS
//   MOCK_AI_FAIL_STATUS      HTTP status for random failures (default 503, retried once)
//   MOCK_AI_MAX_CONCURRENCY  calls beyond this many in flight get HTTP 429 (default: unlimited)
//   MOCK_AI_SEED             seed for the latency/failure pseudo-random sequence
//
// Failure markers in the student's latest text (deterministic, for tests):
//   [[mock:fail-once]]  the first request for that text fails, the retry succeeds
//   [[mock:fail]]       every request for that text fails
import { createHash } from "node:crypto";

export const FAIL_ONCE = "[[mock:fail-once]]";
export const FAIL_ALWAYS = "[[mock:fail]]";
const elements = ["users", "need", "solution", "market", "value"];

export const MOCK_REPLIES = {
  deck: {slides:Array.from({length:10},(_,i)=>({title:`提案第${i+1}页`,bullets:["学生已有想法", "待补充/待验证"]}))},
  free: "可以，我们可以一起讨论提案。请告诉我你希望先完善的部分，未验证的信息需要标记。",
  "closing-tell": "请整合已经讨论的内容。你希望如何描述当前商业想法？",
  "closing-ask": "请整合已经讨论的内容。你希望如何描述当前商业想法？",
  diagnose: {
    elements: Object.fromEntries(elements.map((k) => [k, "vague"])),
    assumptions: ["A need exists.", "People will use the solution."],
    weakest: "market",
  },
  "first-tell": "You have described an early solution. How would someone use it to address the difficulty you identified?",
  "first-ask": "You have described an early idea. What have you observed that led you to see this as a problem?",
  "ask-turn": "You have added an observation. What might explain the difficulty in that situation?",
  "revision-tell": "Your revised idea describes a solution. How would its first step work for the person using it?",
  "revision-ask": "Your revised idea identifies a need. What experience suggests that this is the need people are facing?",
  "chat-tell": "This is a simulated response. How would the solution work in practice?",
  "chat-ask": "This is a simulated response. What might be causing the difficulty you described?",
  chat: "This is a simulated response for local testing. Your message has been recorded.",
};
const CHINESE_REPLY = "这是本地测试的模拟回复。";
export function mockSettings(env = process.env) {
  const range = String(env.MOCK_AI_LATENCY_MS || "0")
    .split("-")
    .map(Number);
  const [min, max = min] = range;
  const rate = Number(env.MOCK_AI_FAIL_RATE || 0);
  if (![min, max].every((n) => Number.isFinite(n) && n >= 0) || max < min)
    throw new Error(
      "MOCK_AI_LATENCY_MS must be a number or range like 800-2500",
    );
  if (!(rate >= 0 && rate <= 1))
    throw new Error("MOCK_AI_FAIL_RATE must be 0..1");
  return {
    latency: [min, max],
    failRate: rate,
    failStatus: Number(env.MOCK_AI_FAIL_STATUS || 503),
    maxConcurrency: Number(env.MOCK_AI_MAX_CONCURRENCY || 0),
    seed: env.MOCK_AI_SEED || "idea-evol",
  };
}

const seen = new Map(); // key -> number of calls so far
const failedOnce = new Set();
let inflight = 0;
export function resetMock() {
  seen.clear();
  failedOnce.clear();
  inflight = 0;
}
export const mockInflight = () => inflight;

function unit(seed, key, n, salt) {
  const h = createHash("sha256").update(`${seed}|${key}|${n}|${salt}`).digest();
  return h.readUInt32BE(0) / 2 ** 32;
}

function latestStudentText(messages) {
  return [...messages].reverse().find((m) => m.role === "user")?.content || "";
}

// Which student action a provider call belongs to; fail-once is tracked per action.
const operation = (kind) =>
  kind === "diagnose" || kind.startsWith("first")
    ? "first"
    : kind.startsWith("revision")
      ? "revision"
      : kind === "ask-turn"
        ? "answer"
        : "chat";

const providerError = (status) =>
  Object.assign(new Error("Mock provider failure"), { providerStatus: status });

export async function mockCompletion(kind, messages, jsonOutput, config) {
  if (process.env.NODE_ENV === "production")
    throw new Error("Mock AI forbidden in production");
  if (!MOCK_REPLIES[kind]) throw new Error(`Unknown mock reply kind ${kind}`);
  const settings = mockSettings();
  const source = latestStudentText(messages);
  const key = `${operation(kind)}|${createHash("sha256").update(source).digest("hex")}`;
  const n = seen.get(`${kind}|${key}`) || 0;
  seen.set(`${kind}|${key}`, n + 1);
  if (settings.maxConcurrency && inflight >= settings.maxConcurrency)
    throw providerError(429);
  inflight++;
  try {
    const [min, max] = settings.latency;
    const delay =
      min +
      Math.round((max - min) * unit(settings.seed, kind + key, n, "latency"));
    if (delay) await new Promise((r) => setTimeout(r, delay));
    // Markers target the student-visible reply, not the hidden diagnostic.
    const marked = kind !== "diagnose";
    if (marked && source.includes(FAIL_ALWAYS)) throw providerError(503);
    if (marked && source.includes(FAIL_ONCE) && !failedOnce.has(key)) {
      failedOnce.add(key);
      // 429 is not retried inside generate(), so the student sees the failure.
      throw providerError(429);
    }
    if (
      settings.failRate &&
      unit(settings.seed, kind + key, n, "fail") < settings.failRate
    )
      throw providerError(settings.failStatus);
    const reply =
      !jsonOutput && kind !== "chat" && kind !== "free"
        ? CHINESE_REPLY + (kind.includes("tell") ? "使用者会怎样通过这个方案解决已提出的困难？" : "你观察到了什么，让你认为这是他们遇到的问题？")
        : MOCK_REPLIES[kind];
    return {
      id: `mock-${kind}-${n}`,
      model: config.model,
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
      choices: [
        {
          finish_reason: "stop",
          message: {
            content: jsonOutput ? JSON.stringify(reply) : reply,
          },
        },
      ],
    };
  } finally {
    inflight--;
  }
}
