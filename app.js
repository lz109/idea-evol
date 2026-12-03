import "./classroom-language.js";
const entry = location.pathname.match(/^\/(tell|ask)\/?$/)?.[1];
const root = document.querySelector("#app"),
  status = document.querySelector("#status");
let token =
    location.hash.slice(1) || sessionStorage.getItem("workshop-token") || "",
  state,
  busy = false,
  draftTimer,
  pendingDraft;
if (location.hash) history.replaceState(null, "", location.pathname);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const id = () => crypto.randomUUID();
let queue = Promise.resolve();
function api(body) {
  const result = queue.then(() => request(body));
  queue = result.catch(() => {});
  return result;
}
async function request(body) {
  const r = await fetch("/api/classroom", {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await r.json();
  if (!r.ok)
    throw new Error(data.message || "Unable to connect. Please retry.");
  return data;
}
async function record(type, field) {
  if (!state) return;
  try {
    await api({
      id: id(),
      action: "event",
      type,
      field,
      clientTime: new Date().toISOString(),
    });
  } catch {}
}
// kind: "busy" (spinner), "error" or "info"; empty text hides the toast.
function setStatus(text = "", kind = "info") {
  status.hidden = !text;
  status.dataset.kind = text ? kind : "";
  status.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
  status.innerHTML = text
    ? `${kind === "busy" ? '<span class="spinner" aria-hidden="true"></span>' : ""}<span>${esc(text)}</span>`
    : "";
}
const avatar = '<span class="avatar" aria-hidden="true">AI</span>';
function message(role, label, content) {
  return `<article class="message ${role === "user" ? "user" : "assistant"}">${role === "user" ? "" : avatar}<div class="bubble">${role === "user" ? `<span class="eyebrow">${label}</span>` : ""}<div class="preserve">${esc(content)}</div></div></article>`;
}
function frame(content) {
  document.documentElement.style.removeProperty("--composer-h");
  root.innerHTML = `${state?.mock ? '<div class="notice">LOCAL PRACTICE · Simulated AI · Not research data</div>' : ""}${state ? `<div class="participant"><span class="eyebrow">PARTICIPANT</span><code class="participant-code">${esc(state.code)}</code></div>` : '<div class="eyebrow">IDEA WORKSHOP</div>'}${content}`;
}
function render() {
  if (state && pendingDraft && pendingDraft.stage === state.stage)
    state.drafts[
      state.stage === "intervention"
        ? `answer_${pendingDraft.question}`
        : state.stage
    ] = pendingDraft.text;
  if (state && entry && state.entry !== entry) {
    frame(
      `<h1>You already have a workspace.</h1><p>Your saved activity belongs to the other classroom link. Please continue there or contact your facilitator.</p><a href="/${esc(state.entry)}">Resume your workspace</a>`,
    );
    return;
  }
  if (!state || state.stage === "name") {
    if (!entry && !state) {
      frame(
        "<h1>Idea Workshop</h1><p>Please open the classroom link provided by your facilitator.</p>",
      );
      return;
    }
    frame(
      '<h1>Before we begin.</h1><p>Please enter your name exactly as you write it on the questionnaire. We use it to match your classroom activity with your questionnaire.</p><form id="entry" class="card"><label for="participant-name">Your name</label><input id="participant-name" name="name" autocomplete="name" maxlength="100" required><p class="hint">Your name is stored for research matching and is not included in the AI conversation.</p><button>Continue to your idea</button></form>',
    );
    document.querySelector("#entry").onsubmit = async (e) => {
      e.preventDefault();
      if (busy) return;
      const name = document.querySelector("#participant-name").value.trim();
      if (state) {
        await action("identify", { name });
        return;
      }
      busy = true;
      document.querySelector("#entry button").disabled = true;
      setStatus("Saving…", "busy");
      try {
        // Persist before the request, so a lost response cannot create a duplicate.
        token =
          sessionStorage.getItem("workshop-pending-token") ||
          btoa(
            String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
          )
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");
        sessionStorage.setItem("workshop-pending-token", token);
        state = await api({ action: "join", entry, name });
        sessionStorage.setItem("workshop-token", token);
        sessionStorage.removeItem("workshop-pending-token");
        setStatus("");
        render();
      } catch (e) {
        setStatus(e.message, "error");
      } finally {
        busy = false;
        document
          .querySelectorAll("button")
          .forEach((b) => (b.disabled = false));
      }
    };
    return;
  }
  const hint =
    '<p class="hint callout">Please follow your facilitator’s instructions before continuing.</p>';
  const stage = state.stage;
  if (["v0", "v1", "v2"].includes(stage)) {
    const prompt =
      stage === "v0"
        ? "Tell the AI what you have in mind so far. Words, phrases, and half-sentences are fine. It does not need to make sense to anyone else."
        : stage === "v1"
          ? "Describe your idea as it stands now, in your own words. You may keep, change, or ignore anything the AI said."
          : "Describe your idea as it stands now, in your own words.";
    frame(
      `<h1>${stage === "v0" ? "Start with what you have." : stage === "v1" ? "Your idea, in your own words." : "Your final idea."}</h1><p class="lead">${prompt}</p>${stage !== "v0" ? `<button id="review-open" type="button" class="secondary" aria-controls="writing-reference">View previous AI conversation</button><section id="writing-reference" class="card" hidden aria-labelledby="reference-title"><h2 id="reference-title">Previous AI conversation</h2><p class="hint">Read-only reference. Your writing draft is kept while you review.</p><button type="button" class="secondary review-return">Back to my writing</button><div class="conversation">${(state.referenceMessages || []).map((m) => message(m.role, m.role === "user" ? "YOU" : "AI", m.content)).join("")}</div><button type="button" class="secondary review-return">Back to my writing</button></section>` : ""}<form id="write"><div class="card"><label for="idea">Your idea</label><textarea id="idea" maxlength="12000" required ${state.versions.v0 && stage === "v0" ? "readonly" : ""}>${esc(stage === "v0" && state.versions.v0 ? state.versions.v0.text : state.drafts[stage] || "")}</textarea><div class="field-foot"><p class="save" id="save">${state.versions.v0 && stage === "v0" ? "Your first submission is saved. Retry to receive the AI response." : "Drafts save automatically. Submitted versions cannot be edited."}</p><span class="counter"></span></div></div>${hint}<button>${stage === "v0" ? "Send to AI" : stage === "v1" ? "Submit this version" : "Submit final version"}</button></form>`,
    );
    if (stage !== "v0") {
      const open = document.querySelector("#review-open");
      const reference = document.querySelector("#writing-reference");
      const writing = document.querySelector("#write");
      open.onclick = () => {
        writing.hidden = true;
        open.hidden = true;
        reference.hidden = false;
        reference.querySelector(".review-return").focus();
        record("review_opened");
      };
      reference.querySelectorAll(".review-return").forEach(
        (button) =>
          (button.onclick = () => {
            reference.hidden = true;
            writing.hidden = false;
            open.hidden = false;
            document.querySelector("#idea").focus();
            record("review_closed");
          }),
      );
    }
    draft(document.querySelector("#idea"), stage);
    counter(document.querySelector("#idea"));
    document.querySelector("#write").onsubmit = (e) => {
      e.preventDefault();
      action(stage, { text: document.querySelector("#idea").value });
    };
  } else if (stage === "intervention") {
    if (state.askMode) {
      const question = state.currentQuestion;
      frame(
        `<h1>Explore your idea.</h1><div class="conversation" data-live>${state.messages.map((m) => message(m.role, m.role === "user" ? "YOU" : "AI", m.content)).join("")}</div>${question >= 0 ? `<form id="answer" class="composer"><label for="answer-text">Your message</label><textarea id="answer-text" maxlength="12000" required>${esc(state.drafts["answer_" + question] || "")}</textarea><div class="field-foot"><p id="save" class="save">Drafts save automatically.</p><span class="counter"></span><button>Send message</button></div></form>` : '<p class="hint">Your responses are saved.</p>'}${hint}<button id="next" class="secondary">Begin independent writing</button>`,
      );
      if (question >= 0) {
        const area = document.querySelector("#answer-text");
        draft(area, "intervention", () => question);
        counter(area);
        document.querySelector("#answer").onsubmit = (e) => {
          e.preventDefault();
          const text = area.value;
          action("answer", { question, text }, id(), optimistic(area, text));
        };
      }
      scrollToLatest();
    } else {
      const first = state.messages.find((m) => m.phase === "intervention");
      frame(
        `<h1>Consider the response.</h1><div class="message assistant">${avatar}<div class="bubble"><article class="reply">${esc(first?.content)}</article></div></div>${hint}<button id="next" class="secondary">Begin independent writing</button>`,
      );
    }
    document.querySelector("#next").onclick = () => action("begin-v1");
  } else if (stage === "chat-ready") {
    frame(
      `<h1>Your version is saved.</h1><p>Your revised idea is saved. The AI will respond to it in the conversation.</p><div class="conversation" data-live></div>${hint}<button id="next">Get AI response</button>`,
    );
    document.querySelector("#next").onclick = () => action("begin-chat");
  } else if (stage === "chat") {
    frame(
      `<h1>Continue the conversation.</h1><p>You can reply to the AI or ask about your revised idea.</p>${state.versions.v1 ? `<section aria-labelledby="saved-revision-title"><h2 id="saved-revision-title">Your revised idea</h2><article class="saved-revision"><div class="preserve">${esc(state.versions.v1.text)}</div><p class="hint">The AI is discussing this saved version as your latest idea.</p></article></section>` : ""}<h2>AI conversation</h2><div class="conversation" data-live>${state.messages
        .filter((m) => m.phase !== "v1-context")
        .map((m) =>
          message(
            m.role,
            m.role === "user"
              ? m.phase === "v0"
                ? "YOU · ORIGINAL IDEA"
                : "YOU"
              : "AI",
            m.content,
          ),
        )
        .join(
          "",
        )}</div><form id="chat" class="composer"><label for="message">Your message</label><textarea id="message" maxlength="12000" required ${state.pending ? "readonly" : ""}>${esc(state.pending?.text || "")}</textarea><div class="field-foot"><span class="counter"></span><button>${state.pending ? "Retry response" : "Send message"}</button></div></form>${hint}<button id="next" class="secondary">End conversation and write final version</button>`,
    );
    const area = document.querySelector("#message");
    counter(area);
    document.querySelector("#chat").onsubmit = (e) => {
      e.preventDefault();
      const text = area.value;
      action(
        "chat",
        { text },
        state.pending?.id,
        // A pending message is already in the conversation; just retry it.
        state.pending ? {} : optimistic(area, text),
      );
    };
    document.querySelector("#next").onclick = () => action("begin-v2");
    scrollToLatest();
  } else
    frame(
      '<div class="complete-mark">✓</div><h1>Your classroom AI activity is complete.</h1><p>Your final version has been submitted.</p><p>Please follow your facilitator’s instructions to continue.</p>',
    );
  record("displayed");
}
// Show the participant's message at once; put the text back if the request fails.
function optimistic(area, text) {
  return {
    before() {
      if (!text.trim()) return;
      root
        .querySelector(".conversation[data-live]")
        ?.insertAdjacentHTML("beforeend", message("user", "YOU", text));
      area.value = "";
      area.dispatchEvent(new Event("counter"));
    },
    restore() {
      const current = document.querySelector(`#${area.id}`);
      if (current && !current.readOnly && !current.value) {
        current.value = text;
        current.dispatchEvent(new Event("counter"));
      }
    },
  };
}
function showTyping() {
  root
    .querySelector(".conversation[data-live]")
    ?.insertAdjacentHTML(
      "beforeend",
      `<div class="message assistant typing">${avatar}<div class="bubble"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></div></div>`,
    );
  scrollToLatest();
}
// Keep the newest message visible above the sticky composer.
function scrollToLatest() {
  requestAnimationFrame(() => {
    const last = root.querySelector(".conversation[data-live] > :last-child");
    if (!last) return;
    const composer = root.querySelector(".composer");
    const reserved = (composer?.offsetHeight || 0) + 16;
    document.documentElement.style.setProperty("--composer-h", `${reserved}px`);
    const box = last.getBoundingClientRect();
    if (box.top >= 0 && box.bottom <= innerHeight - reserved) return;
    last.scrollIntoView({
      block: box.height > innerHeight - reserved ? "start" : "end",
    });
  });
}
function counter(area) {
  const output = area.form.querySelector(".counter");
  const update = () =>
    (output.textContent = `${area.value.length.toLocaleString("en-US")} / 12,000`);
  area.addEventListener("input", update);
  area.addEventListener("counter", update);
  update();
}
function draft(area, stage, question) {
  const edited = new Set();
  area.addEventListener("input", () => {
    const q = question?.(),
      field = stage === "intervention" ? `answer_${q}` : stage;
    state.drafts[field] = area.value;
    if (!edited.has(field)) {
      record("first_edit", field);
      edited.add(field);
    }
    clearTimeout(draftTimer);
    const value = area.value;
    pendingDraft = {
      id: id(),
      action: "draft",
      stage,
      question: q,
      text: value,
    };
    document.querySelector("#save").textContent = "Saving draft…";
    draftTimer = setTimeout(async () => {
      try {
        const saving = pendingDraft;
        await api(saving);
        if (pendingDraft === saving) pendingDraft = null;
        if (document.querySelector("#save"))
          document.querySelector("#save").textContent = "Draft saved.";
      } catch {
        if (document.querySelector("#save"))
          document.querySelector("#save").textContent =
            "Draft not saved. Keep this page open and retry your connection.";
      }
    }, 600);
  });
}
async function action(name, data = {}, requestId = id(), ui = {}) {
  if (busy) return;
  busy = true;
  clearTimeout(draftTimer);
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  const waitsForAI = ["v0", "chat", "answer", "begin-chat"].includes(name);
  setStatus(waitsForAI ? "Waiting for the AI response…" : "Saving…", "busy");
  ui.before?.();
  if (waitsForAI) showTyping();
  try {
    if (pendingDraft) {
      await api(pendingDraft);
      pendingDraft = null;
    }
    state = await api({ action: name, id: requestId, ...data });
    if (name === "v1" && state.stage === "chat-ready") {
      render();
      document.querySelectorAll("button").forEach((b) => (b.disabled = true));
      setStatus("Waiting for the AI response…", "busy");
      showTyping();
      state = await api({ action: "begin-chat", id: id() });
    }
    setStatus("");
    render();
  } catch (e) {
    setStatus(e.message, "error");
    try {
      state = await api();
      render();
    } catch {
      root.querySelector(".typing")?.remove();
    }
    ui.restore?.();
  } finally {
    busy = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}
async function load() {
  try {
    state = await api();
    if (entry && state.sessionId !== state.activeSessionId) {
      state = null;
      token = "";
      sessionStorage.removeItem("workshop-token");
      sessionStorage.removeItem("workshop-pending-token");
      setStatus(
        "A new classroom session is ready. Please enter your name to begin.",
        "info",
      );
      render();
      return;
    }
    sessionStorage.setItem("workshop-token", token);
    setStatus("");
    render();
  } catch (e) {
    setStatus(e.message, "error");
    render();
  }
}
document.addEventListener("visibilitychange", () =>
  record(document.hidden ? "hidden" : "visible"),
);
document.addEventListener("workshop-language-change", (e) =>
  record("language_changed", e.detail),
);
if (token) load();
else render();
