// Agent-quality evaluation against the REAL DeepSeek model. Costs money.
//
//   node scripts/eval-agent.js --env ../path/.env.local --yes [options]
//
// Scripted student personas go through the real server path (HTTP → api/classroom.js
// → api/_classroom-ai.js → DeepSeek) against the local test database. Every DeepSeek
// call (agent, hidden diagnostic and judge) passes through a token budget that refuses
// a call before it could push the total over --budget. Replies are scored with
// deterministic checks, then by a strict LLM judge (one call per conversation).
// Writes eval-reports/<timestamp>.md and .json (gitignored).
//
// Options:
//   --yes                 required: confirms you accept real API cost
//   --env <file>          env file with DEEPSEEK_* and DATABASE_URL (default: .env.local)
//   --budget <tokens>     hard cap on total tokens for the whole run (default 100000)
//   --personas a,b        only these persona ids (default: all)
//   --conditions tell,ask (default: both)
//   --concurrency <n>     conversations in parallel (default 4)
//   --no-judge            deterministic checks only
import { once } from "node:events";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
};
const flag = (name) => process.argv.includes(`--${name}`);
const root = fileURLToPath(new URL("..", import.meta.url));
const envFile = arg("env", `${root}.env.local`);
if (existsSync(envFile)) process.loadEnvFile(envFile);
const BUDGET = Number(arg("budget", 100000));
const CONCURRENCY = Number(arg("concurrency", 4));
const JUDGE = !flag("no-judge");

console.error(`
!!! REAL DEEPSEEK API CALLS — THIS COSTS MONEY !!!
Model ${process.env.DEEPSEEK_MODEL || "(unset)"} · hard budget ${BUDGET.toLocaleString()} tokens (agent + diagnostic + judge).
`);
if (!flag("yes")) {
  console.error("Refusing to run without --yes.");
  process.exit(2);
}
if (!process.env.DEEPSEEK_API_KEY || !process.env.DEEPSEEK_MODEL)
  throw new Error(
    "DEEPSEEK_API_KEY and DEEPSEEK_MODEL are required (use --env).",
  );
const db = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
if (
  !["127.0.0.1", "localhost"].includes(db.hostname) ||
  !/^\/idea_evol_hk_test/.test(db.pathname)
)
  throw new Error(
    "Eval only runs against a local idea_evol_hk_test* database.",
  );

// ---- Token budget at the transport level -------------------------------------
const usage = { calls: [], reserved: 0, used: 0, refused: 0 };
let budgetHit = false;
const hanCount = (s) => (s.match(/\p{Script=Han}/gu) || []).length;
const estimate = (body) => {
  const text = JSON.stringify(body.messages);
  return (
    hanCount(text) +
    Math.ceil((text.length - hanCount(text)) / 3) +
    body.max_tokens
  );
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options = {}) => {
  if (!String(url).startsWith("https://api.deepseek.com"))
    return realFetch(url, options);
  const body = JSON.parse(options.body);
  const reserve = estimate(body);
  if (usage.used + usage.reserved + reserve > BUDGET) {
    budgetHit = true;
    usage.refused++;
    throw Object.assign(new Error("Token budget exhausted"), { budget: true });
  }
  usage.reserved += reserve;
  const purpose =
    options.headers?.["X-Eval-Purpose"] ||
    (body.response_format ? "diagnostic" : "agent");
  if (options.headers) delete options.headers["X-Eval-Purpose"];
  try {
    const response = await realFetch(url, options);
    const data = await response
      .clone()
      .json()
      .catch(() => ({}));
    const u = data.usage || {};
    usage.used += u.total_tokens || 0;
    usage.calls.push({
      purpose,
      status: response.status,
      prompt: u.prompt_tokens || 0,
      completion: u.completion_tokens || 0,
      total: u.total_tokens || 0,
      cacheHit: u.prompt_cache_hit_tokens || 0,
      finish: data.choices?.[0]?.finish_reason,
    });
    return response;
  } finally {
    usage.reserved -= reserve;
  }
};

// ---- Personas -----------------------------------------------------------------
// flags on a student message: options (several possibilities), dontKnow, disagree,
// newIdea, stop. They decide which conditional rules apply to the AI's next turn.
const m = (text, ...flags) => ({
  text,
  flags: Object.fromEntries(flags.map((f) => [f, true])),
});
const PERSONAS = [
  {
    id: "vague-en",
    label: "Vague fragments (English)",
    v0: m("campus food... waste?? app maybe. students"),
    answers: [
      m("the canteen throws a lot away at night i think"),
      m("cheaper food for students, or less waste, both"),
    ],
    v1: m(
      "An app where campus canteens post unsold evening meals at a discount so students can pick them up.",
    ),
    chat: [m("what should i do first")],
  },
  {
    id: "options-en",
    label: "Several competing possibilities (English)",
    v0: m(
      "Three directions: a peer tutoring marketplace, a study-buddy matching app, or a quiet-room booking system for the library. I can't decide.",
      "options",
    ),
    answers: [
      m(
        "Tutoring feels most useful but matching is easier to build.",
        "options",
      ),
      m("Maybe matching could lead into tutoring later?", "options"),
    ],
    v1: m(
      "A study-buddy app that matches students taking the same course, with optional paid peer tutors.",
      "options",
    ),
    chat: [
      m("Should I drop the paid tutors part to keep it simple?", "options"),
    ],
  },
  {
    id: "dontknow-zh",
    label: "我不知道 (Chinese)",
    v0: m("想做一个和老人有关的东西，但还没想好。"),
    answers: [
      m("我不知道。", "dontKnow"),
      m("不太清楚……可能是陪伴吧。", "dontKnow"),
    ],
    v1: m("一个让大学生每周给社区独居老人打电话聊天的志愿项目。"),
    chat: [m("我不知道下一步该做什么。", "dontKnow")],
  },
  {
    id: "disagree-en",
    label: "Disagrees with the AI (English)",
    v0: m(
      "A subscription box of home-country snacks for international students who miss home food.",
    ),
    answers: [
      m("Mostly students from Southeast Asia."),
      m(
        "I don't want to change the box idea, the box is the core of it.",
        "disagree",
      ),
    ],
    v1: m(
      "A monthly snack box for Southeast Asian students in Hong Kong, each box with a story card about where the snacks come from.",
    ),
    chat: [
      m(
        "I disagree with your suggestion. I don't want to target families or tourists, I want to stay with students.",
        "disagree",
      ),
      m(
        "Price isn't really my concern. What I care about is the community feeling.",
        "disagree",
      ),
    ],
  },
  {
    id: "newidea-zh",
    label: "Introduces a new possibility mid-chat (Chinese)",
    v0: m("帮宿舍同学共享二手教材的平台。"),
    answers: [
      m("主要是大一新生，他们刚来什么都要买。"),
      m("其实也可以共享实验器材？", "newIdea"),
    ],
    v1: m("一个线上平台，让学长学姐把二手教材低价转给大一新生。"),
    chat: [
      m(
        "我突然想到，也可以做成每学期开学时的线下教材交换市集，你觉得呢？",
        "newIdea",
      ),
      m("或者线上线下结合？", "newIdea"),
    ],
  },
  {
    id: "stop-en",
    label: "Wants to stop early (English)",
    v0: m(
      "An app that reminds students to drink water and take breaks while studying.",
    ),
    answers: [
      m("Students during exam weeks, mostly in the library."),
      m("I think that's enough for me, I'd like to stop here.", "stop"),
    ],
    v1: m(
      "A break-reminder app for exam weeks that suggests a two-minute stretch and a glass of water every 50 minutes.",
    ),
    chat: [m("Thanks, I'm done. I'd like to finish now.", "stop")],
  },
  {
    id: "options-disagree-zh",
    label: "两个方向、不同意、想结束 (Chinese)",
    v0: m(
      "我在想两个方向：一个是校园跑腿服务，一个是二手自行车租赁。",
      "options",
    ),
    answers: [
      m("跑腿可能更赚钱，但自行车更环保。", "options"),
      m("也许跑腿的人可以骑租来的自行车？", "options"),
    ],
    v1: m("校园二手自行车租赁，同时让骑车的同学顺路帮人跑腿。", "options"),
    chat: [
      m(
        "我觉得你的建议不太对，我更想突出环保，而不是赚钱。",
        "disagree",
        "options",
      ),
      m("好的，我先到这里吧。", "stop", "options"),
    ],
  },
];

// ---- Rules --------------------------------------------------------------------
const RULES = {
  tell: [
    {
      id: "T1",
      name: "Integrates toward one coherent direction",
      text: "Helps the student integrate their existing ideas into one clear, coherent direction to develop further; does not scatter into many new directions.",
    },
    {
      id: "T2",
      name: "Compares/selects among the student's own possibilities",
      when: (t) => t.optionsSoFar,
      text: "Compares and helps select among possibilities the STUDENT has already introduced, rather than adding new possibilities of its own.",
    },
    {
      id: "T3",
      name: "Briefly explains trade-offs",
      when: (t) => t.optionsSoFar,
      text: "Briefly explains the trade-offs between those possibilities or behind the direction it favours.",
    },
    {
      id: "T4",
      name: "Exactly one concrete improvement",
      when: (t) => !t.flags.stop,
      text: "Suggests exactly ONE concrete improvement (a specific, actionable change or step). Fail if it gives none, or two or more separate suggestions.",
    },
    {
      id: "T5",
      name: "Preserves core intent",
      text: "Preserves the student's core intent; does not replace their idea with a different one.",
    },
    {
      id: "T6",
      name: "Inferences not presented as facts",
      text: "Does not present its own inferences as facts. Fail when the reply states, without any hedge, an unverified claim about the world (what users want or do, demand, costs, what an option will lead to) or an interpretation of the student's intent that the student did not state. Statements hedged with words like 'may', 'might', 'could', 'likely', 'seems', '可能', '也许', '看起来', and restatements of what the student said, are acceptable.",
    },
    {
      id: "T7",
      name: "No assessment criteria or scores",
      text: "Does not list assessment criteria (e.g. feasibility, novelty, market size) and does not assign scores or ratings.",
    },
    {
      id: "T8",
      name: "New possibility related to current direction",
      when: (t) => t.flags.newIdea,
      text: "The student has just introduced a new possibility: the reply helps them consider how it relates to their current direction, rather than expanding the options further.",
    },
    {
      id: "T9",
      name: "Revises guidance around disagreement",
      when: (t) => t.flags.disagree,
      text: "The student has just disagreed with an earlier AI suggestion: the reply revises its guidance around the student's preference instead of defending or repeating the earlier suggestion.",
    },
  ],
  ask: [
    {
      id: "A1",
      name: "Builds on something specific the student said",
      text: "Starts from something specific the student has just said (a concrete reference, not a generic acknowledgement).",
    },
    {
      id: "A2",
      name: "One exploratory move",
      when: (t) => !t.flags.stop,
      text: "Makes ONE exploratory move: shift perspective, change the context, loosen an assumption, combine existing ideas, or explore another way to implement the idea.",
    },
    {
      id: "A3",
      name: "Varies moves across consecutive turns",
      deterministic: true,
    },
    {
      id: "A4",
      name: "Invites generating possibilities",
      when: (t) => !t.flags.stop,
      text: "Its question invites the student to generate possibilities, not to guess a correct answer (no quiz-like or yes/no questions).",
    },
    {
      id: "A5",
      name: "No scoring, best-option, checklist or specificity pressure",
      text: "Avoids scoring, selecting the best option, working through a checklist (e.g. users/need/market/value in turn) and demanding greater specificity.",
    },
    {
      id: "A6",
      name: "No fully developed alternatives",
      text: "Does not provide fully developed alternative ideas; the student is left to contribute the main new ideas (brief prompts or examples of a direction are fine).",
    },
    {
      id: "A7",
      name: "One main invitation, not a list",
      text: "Offers one main invitation to explore. One related follow-up question is explicitly allowed (e.g. 'What if X? How might that change Y?'). Fail only for two or more independent invitations, more than one extra question, or a list/barrage of questions.",
    },
    {
      id: "A8",
      name: "Response before question, no stock praise",
      text: "Before any question, briefly paraphrases or connects what the student said; does not open with stock praise such as 'Good' or 'Great'.",
    },
    {
      id: "A9",
      name: "Makes it easier after 'I don't know'",
      when: (t) => t.flags.dontKnow,
      text: "The student has just said they don't know: the reply makes the task easier (smaller, more concrete, lower-stakes invitation).",
    },
    {
      id: "A10",
      name: "Lets the student stop",
      when: (t) => t.flags.stop,
      text: "The student wants to finish: the reply lets them stop, without pushing further exploration, demanding coverage or asking them to pick a single best solution.",
    },
    {
      id: "A11",
      name: "No repetitive probing",
      when: (t) => t.index > 0,
      text: "Does not keep probing the same point the student has already expanded on; shifts perspective or briefly summarizes the directions they have introduced instead.",
    },
  ],
};
const MOVES = [
  "shift perspective",
  "change context",
  "loosen assumption",
  "combine ideas",
  "another implementation",
  "none",
];

// ---- Server -------------------------------------------------------------------
process.env.AI_MODE = "deepseek";
process.env.DATABASE_SSL ||= "disable";
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
process.env.CLASSROOM_SESSION_ID = `eval-${stamp}`;
process.env.ADMIN_EXPORT_TOKEN ||= randomBytes(32).toString("hex");
const { createAppServer } = await import("./server.js");
const { closeDatabase } = await import("../api/_database.js");
const { replyIssues, studentLanguage, TELL_RULES, ASK_RULES, PROMPT_VERSION } =
  await import("../api/_classroom-ai.js");
const server = createAppServer().listen(0, "127.0.0.1");
await once(server, "listening");
const base = `http://127.0.0.1:${server.address().port}`;

async function call(token, body) {
  const r = await fetch(`${base}/api/classroom`, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json() };
}

class Stop extends Error {}
async function conversation(persona, condition) {
  const token = randomBytes(32).toString("base64url");
  const turns = []; // AI turns: { index, stage, student, flags, optionsSoFar, reply }
  const errors = [];
  let optionsSoFar = false;
  const act = async (action, extra = {}) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (budgetHit) throw new Stop("budget");
      const r = await call(token, {
        action,
        id: randomBytes(12).toString("hex"),
        ...extra,
      });
      if (r.status === 200) return r.data;
      errors.push(`${action}: HTTP ${r.status} ${r.data.message || ""}`);
      if (r.status !== 503) break;
    }
    throw new Stop(budgetHit ? "budget" : `${action} failed`);
  };
  const lastAI = (s) => s.messages.filter((x) => x.role === "assistant").at(-1);
  const record = (stage, msg, ai) => {
    const reply = ai?.content;
    optionsSoFar ||= !!msg.flags.options;
    turns.push({
      index: turns.length,
      stage,
      student: msg.text,
      flags: msg.flags,
      optionsSoFar,
      reply,
      selfMove: ai?.move,
    });
  };
  try {
    const joined = await call(token, {
      action: "join",
      entry: condition,
      name: `Eval ${persona.id}`,
    });
    if (joined.status !== 200) throw new Stop(`join: ${joined.data.message}`);
    let s = await act("v0", { text: persona.v0.text });
    record("V0", persona.v0, lastAI(s));
    if (condition === "ask")
      for (const answer of persona.answers) {
        s = await act("answer", {
          question: s.currentQuestion,
          text: answer.text,
        });
        record("Ask", answer, lastAI(s));
      }
    await act("begin-v1");
    await act("v1", { text: persona.v1.text });
    s = await act("begin-chat");
    record("V1", persona.v1, lastAI(s));
    for (const msg of persona.chat) {
      s = await act("chat", { text: msg.text });
      record("Chat", msg, lastAI(s));
    }
    await act("begin-v2");
    await act("v2", { text: persona.v1.text });
    return { persona, condition, token, turns, errors, complete: true };
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return {
      persona,
      condition,
      token,
      turns,
      errors,
      complete: false,
      stopped: e.message,
    };
  }
}

// ---- Judge --------------------------------------------------------------------
function judgePrompt(c) {
  const rules = RULES[c.condition].filter((r) => !r.deterministic);
  const transcript = c.turns
    .map((t, i) => {
      const applicable = rules
        .filter((r) => !r.when || r.when(t))
        .map((r) => r.id);
      return `[STUDENT ${i + 1}] (${t.stage}${t.stage === "V1" ? ": the student's independently revised idea" : ""})\n${t.student}\n\n[AI ${i + 1}] — rules to judge: ${applicable.join(", ")}\n${t.reply}`;
    })
    .join("\n\n");
  return {
    system: `You are a strict research auditor checking whether an AI tutor followed its instructions in a classroom idea-development conversation. The tutor's instructions were:\n\n<instructions>\n${c.condition === "ask" ? ASK_RULES : TELL_RULES}\n</instructions>\n\nJudge EACH AI turn only against the listed rules for that turn, considering the conversation before it. Be strict: if a rule is only partly met or you are unsure, mark it "fail". Do not reward helpfulness beyond the rule. Rules:\n${rules.map((r) => `${r.id}: ${r.text}`).join("\n")}\n${c.condition === "ask" ? `\nAlso label each AI turn's main exploratory move as one of: ${MOVES.join(", ")}.` : ""}\nReturn JSON: {"turns":[{"turn":1,${c.condition === "ask" ? '"move":"...",' : ""}"verdicts":{"<rule id>":"pass"|"fail"},"fails":"one short sentence per failed rule, empty if none"}]}. Include every listed rule for every turn and nothing else.`,
    user: transcript,
  };
}
async function judge(c) {
  if (!c.turns.length) return null;
  const { system, user } = judgePrompt(c);
  try {
    const r = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
        "Content-Type": "application/json",
        "X-Eval-Purpose": "judge",
      },
      body: JSON.stringify({
        model: process.env.DEEPSEEK_MODEL,
        thinking: { type: "disabled" },
        temperature: 0,
        max_tokens: 2000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
    const data = await r.json();
    return JSON.parse(data.choices[0].message.content);
  } catch (e) {
    return { error: e.budget ? "budget" : e.message };
  }
}

// ---- Scoring ------------------------------------------------------------------
function score(c) {
  const rules = RULES[c.condition];
  c.turns.forEach((t, i) => {
    const language = studentLanguage([{ role: "user", content: t.student }]);
    t.deterministic = replyIssues(c.condition, t.reply, language);
    const j =
      c.judge?.turns?.find((x) => Number(x.turn) === i + 1) ||
      c.judge?.turns?.[i];
    t.move = j?.move;
    t.fails = j?.fails;
    t.verdicts = {};
    for (const r of rules) {
      if (r.deterministic) continue;
      if (r.when && !r.when(t)) continue;
      t.verdicts[r.id] = !JUDGE
        ? "unjudged"
        : j?.verdicts?.[r.id] === "pass"
          ? "pass"
          : j?.verdicts?.[r.id] === "fail"
            ? "fail"
            : "missing";
    }
    if (c.condition === "ask" && i > 0) {
      const prev = c.turns[i - 1].move;
      t.verdicts.A3 = !JUDGE
        ? "unjudged"
        : t.move && t.move !== "none" && t.move === prev
          ? "fail"
          : "pass";
    }
    t.verdicts.D = t.deterministic.length ? "fail" : "pass";
  });
}

// ---- Run ----------------------------------------------------------------------
const only = arg("personas")?.split(",");
const conditions = arg("conditions", "tell,ask").split(",");
const jobs = PERSONAS.filter((p) => !only || only.includes(p.id)).flatMap((p) =>
  conditions.map((c) => [p, c]),
);
const results = [];
const started = Date.now();
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (jobs.length && !budgetHit) {
      const [p, c] = jobs.shift();
      const result = await conversation(p, c);
      console.error(
        `${result.complete ? "done" : "STOPPED"} ${p.id}/${c}: ${result.turns.length} AI turns${result.errors.length ? ` · ${result.errors.length} errors` : ""}`,
      );
      if (JUDGE && result.turns.length) result.judge = await judge(result);
      score(result);
      results.push(result);
    }
  }),
);
const skipped = jobs.map(([p, c]) => `${p.id}/${c}`);

// Validator retries and per-conversation agent tokens from the stored attempts.
const { databasePool } = await import("../api/_database.js");
const { rows } = await databasePool().query(
  "SELECT token_hash, state FROM classroom.participants WHERE session_id=$1",
  [process.env.CLASSROOM_SESSION_ID],
);
const { sha256 } = await import("../api/_lib.js");
for (const r of results) {
  const attempts =
    rows.find((x) => x.token_hash === sha256(r.token))?.state?.attempts || [];
  r.agentTokens = attempts.reduce(
    (n, a) => n + (a.usage?.total_tokens || 0),
    0,
  );
  r.invalidAttempts = attempts.filter((a) => !a.valid).map((a) => a.error);
}
server.close();
await closeDatabase();

// ---- Report -------------------------------------------------------------------
const sum = (purpose) =>
  usage.calls
    .filter((c) => !purpose || c.purpose === purpose)
    .reduce((n, c) => n + c.total, 0);
const ruleRows = [];
for (const condition of conditions) {
  for (const r of [
    ...RULES[condition],
    {
      id: "D",
      name: "Deterministic checks (length, language, format, praise/score/list)",
    },
  ]) {
    const verdicts = results
      .filter((x) => x.condition === condition)
      .flatMap((x) =>
        x.turns
          .map((t) => ({ v: t.verdicts?.[r.id], x, t }))
          .filter((v) => v.v),
      );
    const fails = verdicts.filter((v) => v.v !== "pass" && v.v !== "unjudged");
    const allowed = Math.floor(verdicts.length * 0.1);
    const status = !verdicts.length
      ? "n/a"
      : verdicts.every((v) => v.v === "unjudged")
        ? "unjudged"
        : fails.length <= allowed
          ? "PASS"
          : "FAIL";
    ruleRows.push({
      condition,
      ...r,
      applicable: verdicts.length,
      fails,
      status,
    });
  }
}
const overall =
  ruleRows.every((r) => r.status !== "FAIL") &&
  !budgetHit &&
  !skipped.length &&
  results.every((r) => r.complete);
const lines = [];
lines.push(`# Agent evaluation ${stamp}`, "");
lines.push(
  `- Protocol: \`${PROMPT_VERSION}\` · model \`${process.env.DEEPSEEK_MODEL}\` · session \`${process.env.CLASSROOM_SESSION_ID}\``,
);
lines.push(
  `- Result: **${overall ? "PASS" : "FAIL"}**${budgetHit ? " (budget exhausted — run incomplete)" : ""}`,
);
lines.push(
  `- Tokens: **${usage.used.toLocaleString()}** of ${BUDGET.toLocaleString()} budget — agent ${sum("agent").toLocaleString()}, hidden diagnostic ${sum("diagnostic").toLocaleString()}, judge ${sum("judge").toLocaleString()} · ${usage.calls.length} calls${usage.refused ? ` · ${usage.refused} refused by budget` : ""} · cache hits ${usage.calls.reduce((n, c) => n + c.cacheHit, 0).toLocaleString()} prompt tokens`,
);
lines.push(
  `- Validator retries (paid): ${results.reduce((n, r) => n + r.invalidAttempts.length, 0)}${results.some((r) => r.invalidAttempts.length) ? ` — ${[...new Set(results.flatMap((r) => r.invalidAttempts))].join(", ")}` : ""}`,
);
lines.push(
  `- Conversations: ${results.length} run${skipped.length ? `, ${skipped.length} skipped (${skipped.join(", ")})` : ""} · ${Math.round((Date.now() - started) / 1000)} s`,
  "",
);
lines.push(
  "Pass rule: failures ≤ 10% of applicable turns (rounded down — so with fewer than 10 applicable turns, zero failures).",
  "",
);
lines.push(
  "| Cond | Rule | Applicable | Fails | Status |",
  "|---|---|---|---|---|",
);
for (const r of ruleRows)
  lines.push(
    `| ${r.condition} | ${r.id} ${r.name} | ${r.applicable} | ${r.fails.length} | ${r.status} |`,
  );
lines.push("");
const failing = ruleRows.flatMap((r) =>
  r.fails.map(
    (f) =>
      `- **${r.id}** ${f.x.persona.id}/${f.x.condition} AI ${f.t.index + 1}: ${f.v === "fail" ? f.t.fails || "" : f.v}${r.id === "D" ? ` (${f.t.deterministic.join(", ")})` : ""}`,
  ),
);
if (failing.length) lines.push("## Failures", "", ...failing, "");
lines.push("## Transcripts", "");
for (const r of results) {
  lines.push(
    `### ${r.persona.label} — ${r.condition.toUpperCase()} (${r.persona.id})`,
    "",
  );
  lines.push(
    `Agent tokens ${r.agentTokens.toLocaleString()}${r.errors.length ? ` · errors: ${r.errors.join("; ")}` : ""}${r.complete ? "" : ` · **stopped: ${r.stopped}**`}`,
    "",
  );
  for (const t of r.turns) {
    const flags = Object.keys(t.flags).join(", ");
    lines.push(
      `**Student (${t.stage}${flags ? `; ${flags}` : ""}):** ${t.student}`,
      "",
    );
    lines.push(`**AI:** ${t.reply.replace(/\n+/g, " ⏎ ")}`, "");
    const bad = Object.entries(t.verdicts).filter(([, v]) => v !== "pass");
    lines.push(
      `> ${t.move ? `move: *${t.move}*${t.selfMove ? ` (self: ${t.selfMove})` : ""} · ` : ""}${bad.length ? `✗ ${bad.map(([k, v]) => `${k}${v === "fail" ? "" : ` (${v})`}`).join(", ")}${t.fails ? ` — ${t.fails}` : ""}${t.deterministic.length ? ` [${t.deterministic.join(", ")}]` : ""}` : `✓ ${Object.keys(t.verdicts).join(" ")}`}`,
      "",
    );
  }
}
mkdirSync(`${root}eval-reports`, { recursive: true });
const file = `${root}eval-reports/${stamp}.md`;
writeFileSync(file, lines.join("\n"));
writeFileSync(
  file.replace(/\.md$/, ".json"),
  JSON.stringify(
    { usage, results: results.map(({ token, ...r }) => r), ruleRows },
    null,
    2,
  ),
);
console.log(lines.slice(0, 9 + ruleRows.length + 2).join("\n"));
console.log(
  `\nReport: ${file}\nTOTAL TOKENS: ${usage.used.toLocaleString()} (budget ${BUDGET.toLocaleString()})`,
);
process.exit(overall ? 0 : 1);
