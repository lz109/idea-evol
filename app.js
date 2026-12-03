import "./classroom-language.js";
const entry = location.pathname.match(/^\/(tell|ask)\/?$/)?.[1];
const root = document.querySelector("#app"),
  status = document.querySelector("#status"),
  participantSlot = document.querySelector("#participant-slot");
let token =
    location.hash.slice(1) || sessionStorage.getItem("workshop-token") || "",
  state,
  busy = false,
  draftTimer,
  pendingDraft,
  seen = {};
if (location.hash) history.replaceState(null, "", location.pathname);
history.scrollRestoration = "manual";
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const id = () => crypto.randomUUID();
const isMac = /mac|iphone|ipad|ipod/i.test(
  navigator.userAgentData?.platform || navigator.platform || "",
);
const svg = (body) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const icon = {
  ai: svg(
    '<path d="M12 3.6l1.8 4.6 4.6 1.8-4.6 1.8L12 16.4l-1.8-4.6L5.6 10l4.6-1.8z" fill="currentColor"/><path d="M18.4 14.8l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" fill="currentColor" opacity=".75"/>',
  ),
  info: svg(
    '<circle cx="12" cy="12" r="8.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 10.8v5.4" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="12" cy="7.8" r="1.15" fill="currentColor"/>',
  ),
  send: svg(
    '<path d="M12 19V5.5M6 11.5l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  check: svg(
    '<path d="M6.5 12.5l3.6 3.6 7.4-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  history: svg(
    '<path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-8.2L7 20v-3H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  ),
  back: svg(
    '<path d="M14.5 6.5L9 12l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  lock: svg(
    '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  ),
  pen: svg(
    '<path d="M4.5 19.5l1-4.2L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M13.5 7.3l3.2 3.2" stroke="currentColor" stroke-width="1.7"/>',
  ),
};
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
    ? `${kind === "busy" ? '<span class="spinner" aria-hidden="true"></span>' : `<span class="status-icon">${icon.info}</span>`}<span>${esc(text)}</span>`
    : "";
}
const avatar = `<span class="avatar">${icon.ai}</span>`;
// Participant and model text stays verbatim inside .preserve / .reply.
function message(role, label, content) {
  const user = role === "user";
  return `<article class="message ${user ? "user" : "assistant"}">${user ? "" : avatar}<div class="bubble"><span class="sender${label === "YOU" || !user ? " sr-only" : ""}">${label}</span><div class="preserve">${esc(content)}</div></div></article>`;
}
const hint = `<div class="callout" role="note"><span class="callout-icon">${icon.info}</span><p>Please follow your facilitator’s instructions before continuing.</p></div>`;
function chip(large = false) {
  return `<div class="participant${large ? " large" : ""}"><span class="participant-label">PARTICIPANT</span><code class="participant-code" translate="no">${esc(state.code)}</code></div>`;
}
function frame(content, layout = "page") {
  participantSlot.innerHTML = state ? chip() : "";
  root.dataset.layout = document.body.dataset.layout = layout;
  root.innerHTML = `${state?.mock ? '<div class="notice">LOCAL PRACTICE · Simulated AI · Not research data</div>' : ""}${content}`;
  // Only messages that arrived since the last render animate in.
  const items = root.querySelectorAll(".conversation[data-live] > .message");
  if (state?.stage === seen.stage)
    items.forEach((item, i) => i >= seen.count && item.classList.add("new"));
  seen = { stage: state?.stage, count: items.length };
  syncDock();
}
// In chat screens the status toast sits just above the dock, next to the composer.
function syncDock() {
  const dock = root.querySelector(".dock")?.getBoundingClientRect();
  const style = document.documentElement.style;
  style.setProperty("--dock-h", `${dock ? dock.height : 0}px`);
  style.setProperty(
    "--dock-x",
    dock ? `${dock.left + dock.width / 2}px` : "50%",
  );
}
// Chat window: header, conversation, and a dock (actions + composer) pinned to the bottom.
function chatLayout({ side, title, conversation, dock }) {
  return `<div class="chat-layout"><aside class="chat-side">${side}</aside><section class="chat-window"><header class="chat-head">${avatar}<h2 class="chat-title">${title}</h2></header><div class="conversation" data-live>${conversation}</div><div class="dock">${dock}</div></section></div>`;
}
function composer(formId, areaId, value, button, extra = "", readonly = false) {
  return `<form id="${formId}" class="composer"><label for="${areaId}" class="sr-only">Your message</label><div class="composer-box"><textarea id="${areaId}" maxlength="12000" required rows="1" placeholder="Your message" ${readonly ? "readonly" : ""}>${esc(value)}</textarea>${button}</div><div class="composer-meta">${extra}<span class="kbd-hint">${isMac ? "⌘ + Enter to send" : "Ctrl + Enter to send"}</span><span class="counter"></span></div></form>`;
}
const sendButton = `<button class="send" type="submit">${icon.send}<span class="sr-only">Send message</span></button>`;
function render() {
  if (state && pendingDraft && pendingDraft.stage === state.stage)
    state.drafts[
      state.stage === "intervention"
        ? `answer_${pendingDraft.question}`
        : state.stage
    ] = pendingDraft.text;
  if (state && entry && state.entry !== entry) {
    frame(
      `<section class="card center-card"><h1>You already have a workspace.</h1><p class="lead">Your saved activity belongs to the other classroom link. Please continue there or contact your facilitator.</p><a class="button" href="/${esc(state.entry)}">Resume your workspace</a></section>`,
      "center",
    );
    return;
  }
  if (!state || state.stage === "name") {
    if (!entry && !state) {
      frame(
        `<section class="card center-card"><div class="eyebrow">IDEA WORKSHOP</div><h1>Idea Workshop</h1><p class="lead">Please open the classroom link provided by your facilitator.</p></section>`,
        "center",
      );
      return;
    }
    frame(
      `<form id="entry" class="card center-card"><div class="eyebrow">IDEA WORKSHOP</div><h1>Before we begin.</h1><p class="lead">Please enter your name exactly as you write it on the questionnaire. We use it to match your classroom activity with your questionnaire.</p><label for="participant-name">Your name</label><input id="participant-name" name="name" autocomplete="name" maxlength="100" required><p class="hint with-icon">${icon.lock}<span>Your name is stored for research matching and is not included in the AI conversation.</span></p><button class="block">Continue to your idea</button></form>`,
      "center",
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
  const stage = state.stage;
  if (["v0", "v1", "v2"].includes(stage)) {
    const prompt =
      stage === "v0"
        ? "Tell the AI what you have in mind so far. Words, phrases, and half-sentences are fine. It does not need to make sense to anyone else."
        : stage === "v1"
          ? "Describe your idea as it stands now, in your own words. You may keep, change, or ignore anything the AI said."
          : "Describe your idea as it stands now, in your own words.";
    frame(
      `<section class="card editor"><div class="editor-head"><span class="editor-mark">${icon.pen}</span><div><h1>${stage === "v0" ? "Start with what you have." : stage === "v1" ? "Your idea, in your own words." : "Your final idea."}</h1><p class="lead">${prompt}</p></div></div>${stage !== "v0" ? `<button id="review-open" type="button" class="secondary" aria-controls="writing-reference">${icon.history}<span>View previous AI conversation</span></button><section id="writing-reference" class="reference" hidden aria-labelledby="reference-title"><div class="reference-head"><button type="button" class="secondary review-return">${icon.back}<span>Back to my writing</span></button><h2 id="reference-title">Previous AI conversation</h2><p class="hint">Read-only reference. Your writing draft is kept while you review.</p></div><div class="conversation">${(state.referenceMessages || []).map((m) => message(m.role, m.role === "user" ? "YOU" : "AI", m.content)).join("")}</div><button type="button" class="secondary review-return">${icon.back}<span>Back to my writing</span></button></section>` : ""}<form id="write"><label for="idea">Your idea</label><textarea id="idea" maxlength="12000" required ${state.versions.v0 && stage === "v0" ? "readonly" : ""}>${esc(stage === "v0" && state.versions.v0 ? state.versions.v0.text : state.drafts[stage] || "")}</textarea><div class="field-foot"><p class="save" id="save">${state.versions.v0 && stage === "v0" ? "Your first submission is saved. Retry to receive the AI response." : "Drafts save automatically. Submitted versions cannot be edited."}</p><span class="counter"></span></div>${hint}<div class="form-actions"><button>${stage === "v0" ? "Send to AI" : stage === "v1" ? "Submit this version" : "Submit final version"}</button></div></form></section>`,
      "editor",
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
    const area = document.querySelector("#idea");
    draft(area, stage);
    enhance(area);
    document.querySelector("#write").onsubmit = (e) => {
      e.preventDefault();
      action(stage, { text: document.querySelector("#idea").value });
    };
  } else if (stage === "intervention") {
    const next =
      '<button id="next" class="secondary">Begin independent writing</button>';
    if (state.askMode) {
      const question = state.currentQuestion;
      frame(
        chatLayout({
          side: "<h1>Explore your idea.</h1>",
          title: "AI",
          conversation: state.messages
            .map((m) =>
              message(m.role, m.role === "user" ? "YOU" : "AI", m.content),
            )
            .join(""),
          dock: `<div class="dock-actions">${hint}${question >= 0 ? "" : `<p class="done-note">${icon.check}<span>Your responses are saved.</span></p>`}${next}</div>${question >= 0 ? composer("answer", "answer-text", state.drafts["answer_" + question] || "", sendButton, '<p id="save" class="save">Drafts save automatically.</p>') : ""}`,
        }),
        "chat",
      );
      if (question >= 0) {
        const area = document.querySelector("#answer-text");
        draft(area, "intervention", () => question);
        enhance(area, true);
        document.querySelector("#answer").onsubmit = (e) => {
          e.preventDefault();
          const text = area.value;
          action("answer", { question, text }, id(), optimistic(area, text));
        };
      }
    } else {
      const first = state.messages.find((m) => m.phase === "intervention");
      frame(
        chatLayout({
          side: "<h1>Consider the response.</h1>",
          title: "AI",
          conversation: `<div class="message assistant">${avatar}<div class="bubble"><article class="reply">${esc(first?.content)}</article></div></div>`,
          dock: `<div class="dock-actions">${hint}${next}</div>`,
        }),
        "chat",
      );
    }
    document.querySelector("#next").onclick = () => action("begin-v1");
    scrollToLatest();
  } else if (stage === "chat-ready") {
    frame(
      chatLayout({
        side: `<span class="badge-ok">${icon.check}</span><h1>Your version is saved.</h1><p class="lead">Your revised idea is saved. The AI will respond to it in the conversation.</p>`,
        title: "AI conversation",
        conversation: "",
        dock: `<div class="dock-actions">${hint}<button id="next">Get AI response</button></div>`,
      }),
      "chat",
    );
    document.querySelector("#next").onclick = () => action("begin-chat");
  } else if (stage === "chat") {
    frame(
      chatLayout({
        side: `<h1>Continue the conversation.</h1><p class="lead">You can reply to the AI or ask about your revised idea.</p>${state.versions.v1 ? `<section class="revision" aria-labelledby="saved-revision-title"><h2 id="saved-revision-title">Your revised idea</h2><div class="preserve">${esc(state.versions.v1.text)}</div><p class="hint">The AI is discussing this saved version as your latest idea.</p></section>` : ""}`,
        title: "AI conversation",
        conversation: state.messages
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
          .join(""),
        dock: `<div class="dock-actions">${hint}<button id="next" class="secondary">End conversation and write final version</button></div>${composer(
          "chat",
          "message",
          state.pending?.text || "",
          state.pending
            ? `<button class="send retry" type="submit">${icon.send}<span>Retry response</span></button>`
            : sendButton,
          "",
          !!state.pending,
        )}`,
      }),
      "chat",
    );
    const area = document.querySelector("#message");
    enhance(area, true);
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
      `<section class="card center-card complete"><div class="complete-mark" aria-hidden="true">${icon.check}</div><h1>Your classroom AI activity is complete.</h1><p class="lead">Your final version has been submitted.</p><p class="lead">Please follow your facilitator’s instructions to continue.</p>${chip(true)}</section>`,
      "center",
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
        ?.insertAdjacentHTML(
          "beforeend",
          message("user", "YOU", text).replace(
            'class="message',
            'class="new message',
          ),
        );
      seen.count++;
      area.value = "";
      area.dispatchEvent(new Event("refresh"));
    },
    restore() {
      const current = document.querySelector(`#${area.id}`);
      if (current && !current.readOnly && !current.value) {
        current.value = text;
        current.dispatchEvent(new Event("refresh"));
      }
    },
  };
}
function showTyping() {
  const conversation = root.querySelector(".conversation[data-live]");
  if (!conversation || conversation.querySelector(".typing")) return;
  conversation.insertAdjacentHTML(
    "beforeend",
    `<div class="message assistant typing">${avatar}<div class="bubble"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></div></div>`,
  );
  scrollToLatest(true);
}
// Bring the newest message into view between the chat header and the dock.
function scrollToLatest(smooth = false) {
  requestAnimationFrame(() => {
    const last = root.querySelector(".conversation[data-live] > :last-child");
    if (!last) return;
    const head = root.querySelector(".chat-head")?.getBoundingClientRect();
    const dock = root.querySelector(".dock")?.getBoundingClientRect();
    const top = Math.max(head ? head.bottom : 0, 0) + 12;
    const bottom = (dock ? Math.min(dock.top, innerHeight) : innerHeight) - 12;
    const box = last.getBoundingClientRect();
    if (box.top >= top && box.bottom <= bottom) return;
    scrollBy({
      top: box.height > bottom - top ? box.top - top : box.bottom - bottom,
      behavior:
        smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "smooth"
          : "auto",
    });
  });
}
// Counter for every textarea; composers also auto-grow and send on Ctrl/Cmd+Enter.
function enhance(area, isComposer = false) {
  const counter = area.form.querySelector(".counter");
  const update = () => {
    counter.textContent = `${area.value.length.toLocaleString("en-US")} / 12,000`;
    counter.classList.toggle("near", area.value.length >= 10800);
    if (isComposer) {
      area.style.height = "auto";
      area.style.height = `${Math.min(area.scrollHeight + 2, 200)}px`;
      syncDock();
    }
  };
  area.addEventListener("input", update);
  area.addEventListener("refresh", update);
  update();
  if (isComposer)
    area.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.isComposing) {
        e.preventDefault();
        area.form.requestSubmit();
      }
    });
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
addEventListener("resize", syncDock);
document.addEventListener("visibilitychange", () =>
  record(document.hidden ? "hidden" : "visible"),
);
document.addEventListener("workshop-language-change", (e) =>
  record("language_changed", e.detail),
);
if (token) load();
else render();
