import { databasePool } from "./_database.js";
import {
  json,
  validateOrigin,
  requireAdmin,
  sha256,
  randomToken,
  handleError,
} from "./_lib.js";
import {
  configuration,
  firstReply,
  revisionReply,
  continueChat,
  askReply,
  PROMPT_VERSION,
  ASK_INTERACTION_VERSION,
} from "./_classroom-ai.js";
import { randomUUID, randomInt } from "node:crypto";

const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const now = () => new Date().toISOString();
const text = (value) => {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 12000 ||
    value.includes("\0")
  )
    fail("Enter between 1 and 12000 characters.");
  return value;
};
export function initialState() {
  return {
    stage: "v0",
    entered: { v0: now() },
    versions: {},
    drafts: {},
    messages: [],
    events: [],
    requests: {},
    attempts: [],
    answers: [],
  };
}
function event(s, type, extra = {}) {
  s.events.push({ type, stage: s.stage, receivedAt: now(), ...extra });
}
function advance(s, stage) {
  event(s, "stage_completed");
  s.stage = stage;
  s.entered[stage] ||= now();
  event(s, "stage_entered");
}
// Apply to new conversations and active sessions from before this change.
export function includeRevisedIdea(s) {
  if (s.messages.some((m) => m.phase === "v1-context")) return;
  const version = s.versions.v1;
  if (!version?.text) fail("Submit your revised idea before continuing", 409);
  const message = {
    role: "user",
    content: `My revised idea (V1). Use this as my latest idea for our conversation:\n\n${version.text}`,
    phase: "v1-context",
    at: now(),
    sourceVersion: "v1",
    sourceSubmittedAt: version.at,
  };
  // A failed request may already have a pending user message at the end.
  s.messages.splice(
    s.pending ? s.messages.length - 1 : s.messages.length,
    0,
    message,
  );
  s.chatContextVersion = "v1-latest-2026-12-02";
  event(s, "v1_added_to_chat_context", {
    contextVersion: s.chatContextVersion,
  });
}
const ASK_TURN_LIMIT = 30;
// Ask before V1 is a conversation: AI turn n (phase ask-reply, question n) is
// answered by student message n (phase ask-answer). Returns the turn the student
// answers next, or -1. An answer left without a reply (crash mid-request) is
// retried in place.
export function nextAskQuestion(s) {
  const last = s.messages.findLast(
    (m) => m.phase === "ask-reply" || m.phase === "ask-answer",
  );
  if (!last || last.question >= ASK_TURN_LIMIT) return -1;
  return last.question;
}
export function publicState(row, s, config) {
  const { stage, versions, drafts, answers, entered } = s;
  return {
    code: row.code,
    sessionId: row.session_id,
    activeSessionId: process.env.CLASSROOM_SESSION_ID || "local-classroom",
    stage: row.name ? stage : "name",
    entry: row.condition,
    name: row.name || "",
    versions,
    drafts,
    answers,
    entered,
    mock: config.provider === "mock",
    pending: s.pending || null,
    questions: [],
    referenceMessages: ["v1", "v2"].includes(stage) ? s.messages : [],
    askMode: stage === "intervention" && row.condition === "ask",
    currentQuestion:
      stage === "intervention" && row.condition === "ask"
        ? nextAskQuestion(s)
        : -1,
    messages: ["intervention", "chat"].includes(stage)
      ? stage === "intervention" && row.condition === "ask"
        ? s.messages.filter(
            (m) =>
              m.phase === "v0" ||
              m.phase?.startsWith("ask-") ||
              (m.phase === "answer" && m.role === "user"),
          )
        : s.messages
      : [],
  };
}
async function admin(req) {
  requireAdmin(req);
  const db = databasePool(),
    b = req.body || {};
  if (req.method === "GET") {
    const { rows } = await db.query(
      "SELECT p.session_id,p.code,p.condition,p.consent,p.name,p.state,s.config FROM classroom.participants p JOIN classroom.sessions s ON s.id=p.session_id ORDER BY p.session_id,p.code",
    );
    if (req.query.export === "research") {
      const selected = rows.filter(
        (r) =>
          r.consent &&
          (req.query.practice === "1"
            ? r.config.provider === "mock"
            : r.config.provider !== "mock"),
      );
      const identity = (r) => ({
        session_id: r.session_id,
        participant_code: r.code,
      });
      return {
        mode: req.query.practice === "1" ? "practice" : "research",
        participants: selected,
        identity_mapping: selected.map((r) => ({
          ...identity(r),
          name: r.name,
        })),
        messages: selected.flatMap((r) =>
          (r.state?.messages || []).map((m, index) => ({
            ...identity(r),
            index,
            ...m,
          })),
        ),
        idea_versions: selected.flatMap((r) =>
          Object.entries(r.state?.versions || {}).map(([version, v]) => ({
            ...identity(r),
            version,
            ...v,
          })),
        ),
        diagnostics: selected
          .filter((r) => r.state?.diagnostic)
          .map((r) => ({ ...identity(r), diagnostic: r.state.diagnostic })),
        events: selected.flatMap((r) =>
          (r.state?.events || []).map((e) => ({ ...identity(r), ...e })),
        ),
        notes: (
          await db.query("SELECT * FROM classroom.notes ORDER BY id")
        ).rows.filter((n) =>
          selected.some((r) => r.session_id === n.session_id),
        ),
      };
    }
    if (req.query.export === "blind") {
      const packet = [],
        key = [];
      for (const r of rows.filter(
        (r) =>
          r.consent &&
          (req.query.practice === "1"
            ? r.config.provider === "mock"
            : r.config.provider !== "mock"),
      ))
        for (const [version, v] of Object.entries(r.state?.versions || {})) {
          const id = randomUUID();
          packet.push({ id, text: v.text });
          key.push({ id, session_id: r.session_id, code: r.code, version });
        }
      for (let i = packet.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [packet[i], packet[j]] = [packet[j], packet[i]];
      }
      return { packet, key };
    }
    return {
      participants: rows.map((r) => ({
        session: r.session_id,
        code: r.code,
        name: r.name,
        consent: r.consent,
        mode: r.config.provider,
        stage: r.consent ? r.state?.stage || "not_started" : "teaching_only",
        entered: r.state?.entered || {},
        submitted: Object.fromEntries(
          Object.entries(r.state?.versions || {}).map(([k, v]) => [k, v.at]),
        ),
        elapsedSeconds: r.state?.entered.complete
          ? Math.round(
              (Date.parse(r.state.entered.complete) -
                Date.parse(r.state.entered.v0)) /
                1000,
            )
          : null,
      })),
      sessions: (
        await db.query(
          "SELECT * FROM classroom.sessions ORDER BY created_at DESC",
        )
      ).rows,
    };
  }
  if (b.action === "note") {
    await db.query(
      "INSERT INTO classroom.notes(session_id,note) VALUES($1,$2)",
      [b.session, text(b.note)],
    );
    return { ok: true };
  }
  if (b.action !== "import") fail("Unknown admin action");
  if (
    !/^[a-zA-Z0-9_-]{1,80}$/.test(b.session || "") ||
    !Array.isArray(b.roster) ||
    !b.roster.length ||
    b.roster.length > 200
  )
    fail("Invalid session or roster (1–200 rows)");
  const codes = new Set();
  for (const r of b.roster) {
    if (
      !/^[a-zA-Z0-9_-]{1,80}$/.test(r.participant_code || "") ||
      !["tell", "ask"].includes(r.condition) ||
      r.consent === false ||
      codes.has(r.participant_code)
    )
      fail("Invalid or duplicate participant / condition / consent");
    codes.add(r.participant_code);
  }
  const config = configuration();
  if (
    config.provider !== "mock" &&
    (!config.model || !process.env.DEEPSEEK_API_KEY)
  )
    fail("Configure DeepSeek before freezing a session", 503);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO classroom.sessions(id,config) VALUES($1,$2)",
      [b.session, config],
    );
    const links = [];
    for (const r of b.roster) {
      const token = randomToken();
      await client.query(
        "INSERT INTO classroom.participants(token_hash,session_id,code,condition,consent) VALUES($1,$2,$3,$4,$5)",
        [sha256(token), b.session, r.participant_code, r.condition, true],
      );
      links.push({
        participant_code: r.participant_code,
        token,
        link: `${process.env.APP_ORIGIN || "http://localhost:3000"}/#${token}`,
      });
    }
    await client.query("COMMIT");
    return { links, config };
  } catch (e) {
    await client.query("ROLLBACK");
    if (e.code === "23505")
      fail("Session already exists. Use a new session ID.", 409);
    throw e;
  } finally {
    client.release();
  }
}

function participantName(value) {
  if (typeof value !== "string") fail("Enter your name.");
  const name = value.normalize("NFC").trim();
  if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/u.test(name))
    fail("Enter a name between 1 and 100 characters.");
  return name;
}
async function join(req) {
  const b = req.body || {};
  if (!["tell", "ask"].includes(b.entry)) fail("Invalid classroom link");
  const name = participantName(b.name);
  const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) fail("Invalid registration token");
  const session =
    process.env.CLASSROOM_SESSION_ID ||
    (process.env.NODE_ENV !== "production" ? "local-classroom" : "");
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(session))
    fail("Classroom session is not configured", 503);
  const config = configuration();
  if (
    config.provider !== "mock" &&
    (!config.model || !process.env.DEEPSEEK_API_KEY)
  )
    fail("DeepSeek is not configured", 503);
  const client = await databasePool().connect();
  try {
    await client.query("BEGIN");
    // Serialize registrations for this class; retries use the same secret token.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,1))", [
      session,
    ]);
    await client.query(
      "INSERT INTO classroom.sessions(id,config) VALUES($1,$2) ON CONFLICT(id) DO NOTHING",
      [session, config],
    );
    const frozen = (
      await client.query("SELECT config FROM classroom.sessions WHERE id=$1", [
        session,
      ])
    ).rows[0].config;
    if (
      JSON.stringify(frozen) !== JSON.stringify(config) &&
      (frozen.provider !== config.provider ||
        frozen.model !== config.model ||
        frozen.promptVersion !== config.promptVersion)
    )
      fail(
        "Create a new classroom session after changing AI configuration",
        409,
      );
    let row = (
      await client.query(
        "SELECT * FROM classroom.participants WHERE token_hash=$1",
        [sha256(token)],
      )
    ).rows[0];
    if (
      row &&
      (row.session_id !== session ||
        row.condition !== b.entry ||
        row.name !== name)
    )
      fail(
        "This browser registration is already assigned. Resume its original classroom link.",
        409,
      );
    if (!row) {
      const state = initialState();
      event(state, "name_submitted");
      row = (
        await client.query(
          "INSERT INTO classroom.participants(token_hash,session_id,code,condition,consent,name,state) VALUES($1,$2,$3,$4,true,$5,$6) RETURNING *",
          [sha256(token), session, "P-" + randomUUID(), b.entry, name, state],
        )
      ).rows[0];
    }
    await client.query("COMMIT");
    return publicState(row, row.state, frozen);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

async function student(req) {
  const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) fail("Invalid access link", 401);
  const hash = sha256(token),
    client = await databasePool().connect();
  let locked = false;
  try {
    locked = (
      await client.query(
        "SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS ok",
        [hash],
      )
    ).rows[0].ok;
    if (!locked)
      fail("Another request is running. Please wait and retry.", 409);
    const row = (
      await client.query(
        "SELECT p.*,s.config FROM classroom.participants p JOIN classroom.sessions s ON s.id=p.session_id WHERE token_hash=$1",
        [hash],
      )
    ).rows[0];
    if (!row) fail("Invalid access link", 401);
    if (
      row.config.promptVersion !== PROMPT_VERSION &&
      !(
        req.method === "GET" &&
        row.session_id !== process.env.CLASSROOM_SESSION_ID
      )
    )
      fail("Session protocol changed; contact your facilitator", 409);
    if (row.config.provider === "mock" && process.env.NODE_ENV === "production")
      fail("Practice session unavailable in production", 403);
    if (!row.consent)
      fail("This historical teaching record is no longer active", 403);
    const s = row.state || initialState();
    const save = async () => {
      await client.query(
        "UPDATE classroom.participants SET state=$2 WHERE token_hash=$1",
        [hash, s],
      );
    };
    const b = req.body || {};
    if (req.method === "GET") {
      await save();
      return publicState(row, s, row.config);
    }
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(b.id || "")) fail("Request ID required");
    if (s.requests[b.id]) return publicState(row, s, row.config);
    if (Object.keys(s.requests).length >= 4000 || s.events.length >= 6000)
      fail("Session request limit reached", 429);
    const expect = (stage) => {
      if (s.stage !== stage)
        fail("This action is not available in this stage", 409);
    };
    if (!row.name && b.action !== "identify")
      fail("Enter your name before starting", 409);
    if (b.action === "identify") {
      const name = participantName(b.name);
      if (row.name && row.name !== name)
        fail(
          "Your name has already been saved. Contact your facilitator to correct it.",
          409,
        );
      if (!row.name) {
        await client.query(
          "UPDATE classroom.participants SET name=$2 WHERE token_hash=$1",
          [hash, name],
        );
        row.name = name;
        s.entered.v0 = now();
        event(s, "name_submitted");
      }
    } else if (b.action === "event") {
      if (
        ![
          "displayed",
          "first_edit",
          "hidden",
          "visible",
          "review_opened",
          "review_closed",
          "language_changed",
        ].includes(b.type)
      )
        fail("Invalid event");
      const clientTime =
        typeof b.clientTime === "string" &&
        Number.isFinite(Date.parse(b.clientTime))
          ? b.clientTime
          : null;
      if (
        b.type !== "first_edit" ||
        !s.events.some(
          (e) =>
            e.type === b.type && e.stage === s.stage && e.field === b.field,
        )
      )
        event(s, b.type, {
          clientTime,
          field: String(b.field || "").slice(0, 40),
        });
    } else if (b.action === "draft") {
      if (!["v0", "v1", "v2", "intervention"].includes(s.stage))
        fail("Draft unavailable", 409);
      if (b.stage !== s.stage) fail("Stage changed", 409);
      const field =
        s.stage === "intervention" ? `answer_${Number(b.question)}` : s.stage;
      if (
        s.stage === "intervention" &&
        (row.condition !== "ask" ||
          !Number.isInteger(b.question) ||
          b.question !== nextAskQuestion(s))
      )
        fail("Invalid question");
      if (typeof b.text !== "string" || b.text.length > 12000)
        fail("Draft too long");
      s.drafts[field] = b.text;
      event(s, "draft_saved", { field });
    } else if (b.action === "v0") {
      expect("v0");
      if (!s.versions.v0) {
        s.versions.v0 = { text: text(b.text), at: now() };
        s.messages.push({
          role: "user",
          content: b.text,
          at: now(),
          phase: "v0",
        });
        event(s, "v0_submitted");
      } else if (s.versions.v0.text !== b.text)
        fail("V0 already submitted; retry its original text", 409);
      event(s, "ai_started");
      await save();
      try {
        const result = await firstReply(
          s.versions.v0.text,
          row.condition,
          row.config,
          s.savedDiagnostic,
        );
        s.diagnostic = result.diagnostic;
        s.attempts.push(...result.attempts);
        delete s.savedDiagnostic;
        if (result.diagnosticFailed) event(s, "diagnostic_failed");
        if (row.condition === "ask") {
          s.askInteractionVersion = ASK_INTERACTION_VERSION;
          s.messages.push({
            role: "assistant",
            content: result.content,
            at: now(),
            phase: "ask-reply",
            question: 0,
            move: result.move,
          });
        } else
          s.messages.push({
            role: "assistant",
            content: result.content,
            at: now(),
            phase: "intervention",
          });
        event(s, "ai_completed");
        advance(s, "intervention");
      } catch (e) {
        s.savedDiagnostic = e.diagnostic;
        s.attempts.push(...(e.attempts || []));
        event(s, "ai_failed");
        await save();
        fail("AI unavailable. Your V0 is saved; retry without editing.", 503);
      }
    } else if (b.action === "answer") {
      expect("intervention");
      const question = b.question;
      if (
        row.condition !== "ask" ||
        !Number.isInteger(question) ||
        question !== nextAskQuestion(s)
      )
        fail("Invalid question");
      const content = text(b.text);
      if (s.messages.at(-1)?.phase === "ask-answer") s.messages.pop();
      s.messages.push({
        role: "user",
        content,
        at: now(),
        phase: "ask-answer",
        question,
      });
      event(s, "answer_submitted", { question });
      event(s, "ai_started");
      await save();
      try {
        const result = await askReply(s.messages, row.config);
        s.answers.push({ question, text: content, at: s.messages.at(-1).at });
        delete s.drafts[`answer_${question}`];
        s.messages.push({
          role: "assistant",
          content: result.content,
          at: now(),
          phase: "ask-reply",
          question: question + 1,
          move: result.move,
        });
        s.attempts.push(...result.attempts);
        event(s, "ai_completed", { question });
      } catch (e) {
        // Keep the text as the draft so the student can send it again.
        s.messages.pop();
        s.drafts[`answer_${question}`] = content;
        s.attempts.push(...(e.attempts || []));
        event(s, "ai_failed", { question });
        await save();
        fail("AI unavailable. Retry the same message.", 503);
      }
    } else if (b.action === "begin-v1") {
      expect("intervention");
      advance(s, "v1");
    } else if (b.action === "v1" || b.action === "v2") {
      expect(b.action);
      s.versions[b.action] = { text: text(b.text), at: now() };
      delete s.drafts[b.action];
      event(s, `${b.action}_submitted`);
      advance(s, b.action === "v1" ? "chat-ready" : "complete");
    } else if (b.action === "begin-chat") {
      expect("chat-ready");
      includeRevisedIdea(s);
      event(s, "v1_feedback_started");
      await save();
      try {
        const result = await revisionReply(
          s.messages,
          row.condition,
          row.config,
        );
        s.messages.push({
          role: "assistant",
          content: result.content,
          at: now(),
          phase: "v1-feedback",
          ...(result.move !== undefined ? { move: result.move } : {}),
        });
        s.attempts.push(...result.attempts);
        event(s, "v1_feedback_completed");
        advance(s, "chat");
      } catch (e) {
        s.attempts.push(...(e.attempts || []));
        event(s, "v1_feedback_failed");
        await save();
        fail(
          "AI unavailable. Your V1 is saved; retry to receive feedback.",
          503,
        );
      }
    } else if (b.action === "chat") {
      expect("chat");
      if (
        s.messages.filter((m) => m.phase === "chat" && m.role === "user")
          .length >= 100
      )
        fail("Conversation message limit reached", 429);
      if (s.pending && (s.pending.id !== b.id || s.pending.text !== b.text))
        fail("Retry the pending message first", 409);
      includeRevisedIdea(s);
      if (!s.pending) {
        s.pending = { id: b.id, text: text(b.text) };
        s.messages.push({
          role: "user",
          content: b.text,
          at: now(),
          phase: "chat",
        });
        event(s, "chat_sent");
      }
      event(s, "ai_started");
      await save();
      try {
        const result = await continueChat(
          s.messages,
          row.config,
          row.condition,
        );
        s.messages.push({
          role: "assistant",
          content: result.content,
          at: now(),
          phase: "chat",
          ...(result.move !== undefined ? { move: result.move } : {}),
        });
        s.attempts.push(...result.attempts);
        delete s.pending;
        event(s, "ai_completed");
      } catch (e) {
        s.attempts.push(...(e.attempts || []));
        event(s, "ai_failed");
        await save();
        fail("AI unavailable. Retry the same message.", 503);
      }
    } else if (b.action === "begin-v2") {
      expect("chat");
      if (s.pending) {
        event(s, "pending_reply_abandoned");
        delete s.pending;
      }
      advance(s, "v2");
    } else fail("Unknown action");
    s.requests[b.id] = true;
    await save();
    return publicState(row, s, row.config);
  } finally {
    try {
      if (locked)
        await client.query(
          "SELECT pg_advisory_unlock(hashtextextended($1,0))",
          [hash],
        );
    } finally {
      client.release();
    }
  }
}
export default async function handler(req, res) {
  try {
    validateOrigin(req);
    if (!["GET", "POST"].includes(req.method)) fail("Method not allowed", 405);
    json(
      res,
      200,
      await (req.query.admin === "1"
        ? admin(req)
        : req.method === "POST" && req.body?.action === "join"
          ? join(req)
          : student(req)),
    );
  } catch (e) {
    handleError(res, e);
  }
}
