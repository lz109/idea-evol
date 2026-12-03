import "./classroom-language.js";
const entry = location.pathname.match(/^\/(solution|formulation)\/?$/)?.[1];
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
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
// Line icons (Lucide geometry).
const icon = {
  info: svg(
    '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  ),
  send: svg('<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>'),
  check: svg('<path d="M20 6 9 17l-5-5"/>'),
  history: svg(
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  ),
  back: svg('<path d="m15 18-6-6 6-6"/>'),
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
// Participant and model text stays verbatim inside .preserve / .reply.
function message(role, label, content) {
  const user = role === "user";
  return `<article class="message ${user ? "user" : "assistant"}"><div class="bubble"><span class="sender${label === "YOU" || !user ? " sr-only" : ""}">${label}</span><div class="preserve">${esc(content)}</div></div></article>`;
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
function ideaExamples() {
  return `<section class="idea-examples" aria-labelledby="idea-examples-title"><h2 id="idea-examples-title">Example ideas for inspiration</h2><p>These are examples, not standard answers. You may use or adapt one, but we encourage you to come up with your own proposal based on your interests and experiences. A simple, unfinished idea is enough.</p><details><summary>View 10 example ideas</summary><ol><li>I want to create an AI pet that brings a pet who has passed away back as a digital companion on its owner’s phone.</li><li>I want to open a late-night food delivery service for students studying on campus.</li><li>I want to create a platform where students can buy and sell used items when they move out.</li><li>I want to make an app that helps people find someone nearby to exercise with.</li><li>I want to create an AI wardrobe that suggests outfits from clothes people already own.</li><li>I want to offer plant care for people who are away from home.</li><li>I want to create a service that helps older adults learn to use their smartphones.</li><li>I want to open a quiet space where people can take a short nap during the day.</li><li>I want to make an app that helps people decide what to cook with ingredients left in their fridge.</li><li>I want to create a service that turns people’s photos and stories into a personal memory book.</li></ol></details></section>`;
}
function pptBrief() {
  return `<section class="ppt-brief" aria-labelledby="ppt-task-title">
    <h2 id="ppt-task-title">PPT requirements</h2>
    <p>Aim for about 10 slides. Explain your idea clearly so someone unfamiliar with it can understand the problem, your proposal, and what you plan to do next.</p>
    <p>You may discuss with the AI, generate a draft, download and edit it, or create your own PPT. Check all content yourself and label assumptions or missing evidence as unverified.</p>
    <p>Submit a .pptx file up to 10 MB. Your first formal submission is final and cannot be replaced; generating or downloading a draft does not submit it.</p>
    <h2>Suggested structure</h2>
    <p>Build a clear story: who faces what problem → what you propose → why it helps → how you will implement and test it. Adapt the outline to your idea.</p>
    <ol>
      <li>Concept: title and a one-sentence introduction.</li>
      <li>Users: who it is for and when they would use it.</li>
      <li>Problem: the need you address and what you currently know.</li>
      <li>Proposal: your product or service and its core features.</li>
      <li>Experience: how someone would use it, step by step.</li>
      <li>Value: how it helps users and what changes for them.</li>
      <li>Alternatives: current ways of addressing the need and how yours differs.</li>
      <li>Implementation: resources, key steps, and constraints.</li>
      <li>Validation: assumptions to test and how you would test them.</li>
      <li>Summary: the core idea and your next action.</li>
    </ol>
  </section>`;
}
function chatLayout({ side, title, conversation, dock, tools = "" }) {
  return `<div class="chat-layout ${tools ? 'with-proposal' : ''}"><aside class="chat-side">${side}</aside><section class="chat-window"><header class="chat-head"><h2 class="chat-title">${title}</h2></header><div class="conversation" data-live>${conversation}</div><div class="dock">${dock}</div></section>${tools}</div>`;
}
function composer(formId, areaId, value, button, extra = "", readonly = false) {
  return `<form id="${formId}" class="composer"><label for="${areaId}" class="sr-only">Your message</label><div class="composer-box"><textarea id="${areaId}" maxlength="12000" required rows="1" placeholder="Your message" ${readonly ? "readonly" : ""}>${esc(value)}</textarea>${button}</div><div class="composer-meta">${extra}<span class="kbd-hint">${isMac ? "⌘ + Enter to send" : "Ctrl + Enter to send"}</span><span class="counter"></span></div></form>`;
}
const sendButton = `<button class="send" type="submit">${icon.send}<span class="sr-only">Send message</span></button>`;
function render() {
  if (pendingDraft && state && pendingDraft.stage !== state.stage) { clearTimeout(draftTimer); pendingDraft = null; }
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
      `<form id="entry" class="card center-card"><div class="eyebrow">IDEA WORKSHOP</div><h1>Before we begin.</h1><p class="lead">Please enter your school email address. Use the same email in the questionnaire so we can match your classroom activity with your responses.</p><label for="participant-name">Your school email</label><input id="participant-name" name="email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" required><p class="hint">Your school email is stored for research matching and is not included in the AI conversation.</p><button class="block">Continue to your idea</button></form>`,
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
  if (["v0", "v1"].includes(stage)) {
    const prompt =
      stage === "v0"
        ? "Tell the AI what you have in mind so far. Words, phrases, and half-sentences are fine. It does not need to make sense to anyone else."
        : stage === "v1"
          ? "Describe your idea as it stands now, in your own words. You may keep, change, or ignore anything the AI said."
          : "Describe your idea as it stands now, in your own words.";
    frame(
      `<section class="editor"><div class="editor-head"><div><h1>${stage === "v0" ? "Start with what you have." : stage === "v1" ? "Your idea, in your own words." : "Your final idea."}</h1><p class="lead">${prompt}</p></div>${stage !== "v0" ? `<button id="review-open" type="button" class="secondary" aria-controls="writing-reference">${icon.history}<span>View previous AI conversation</span></button>` : ""}</div>${stage !== "v0" ? `<section id="writing-reference" class="reference" hidden aria-labelledby="reference-title"><div class="reference-head"><button type="button" class="secondary review-return">${icon.back}<span>Back to my writing</span></button><h2 id="reference-title">Previous AI conversation</h2><p class="hint">Read-only reference. Your writing draft is kept while you review.</p></div><div class="conversation">${(state.referenceMessages || []).map((m) => message(m.role, m.role === "user" ? "YOU" : "AI", m.content)).join("")}</div><button type="button" class="secondary review-return">${icon.back}<span>Back to my writing</span></button></section>` : ""}${stage === "v0" ? ideaExamples() : ""}<form id="write"><div class="field"><label for="idea">Your idea</label><textarea id="idea" maxlength="12000" required ${state.versions.v0 && stage === "v0" ? "readonly" : ""}>${esc(stage === "v0" && state.versions.v0 ? state.versions.v0.text : state.drafts[stage] || "")}</textarea><div class="field-foot"><p class="save" id="save">${state.versions.v0 && stage === "v0" ? "Your first submission is saved. Retry to receive the AI response." : "Drafts save automatically. Submitted versions cannot be edited."}</p><span class="counter"></span></div></div><div class="form-actions">${hint}<button>${stage === "v0" ? "Send to AI" : stage === "v1" ? "Submit this version" : "Submit final version"}</button></div></form></section>`,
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
      '<p class="hint">交流结束后将自动进入独立写作。</p>' +
      (state.canSkipIntervention ? '<button type="button" id="skip-intervention" class="secondary">本地测试：跳过等待，进入 V1</button>' : '');
    if (state.askMode) {
      const question = state.currentQuestion;
      frame(
        chatLayout({
          side: `<h1>${state.interventionPhase === "closing" ? "整合你的想法" : "探索你的想法"}</h1><p>${state.interventionPhase === "closing" ? "现在进入共同收束阶段。请整合已有思考，随后独立填写V1。" : "请与AI交流，系统会在结束后自动开放独立写作。"}</p>`,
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
      const skip = document.querySelector("#skip-intervention");
      if (skip) skip.onclick = () => action("skip-intervention");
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
          conversation: `<div class="message assistant"><div class="bubble"><article class="reply">${esc(first?.content)}</article></div></div>`,
          dock: `<div class="dock-actions">${hint}${next}</div>`,
        }),
        "chat",
      );
    }

    scrollToLatest();
  } else if (stage === "chat-ready") {
    frame(
      chatLayout({
        side: `<span class="badge-ok">${icon.check}</span><h1>Your version is saved.</h1><p class="lead">Your revised idea is saved. The AI will respond to it in the conversation.</p>`,
        tools: '<section class="proposal-tools" id="deck-tools" aria-label="PPT workspace"></section>',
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
        side: `<h1>Continue the conversation.</h1><p class="lead">Your task is to create a business proposal PPT. Use this conversation to develop your idea and organize your slides.</p>${state.versions.v1 ? `<section class="revision" aria-labelledby="saved-revision-title"><h2 id="saved-revision-title">Your revised idea</h2><div class="preserve">${esc(state.versions.v1.text)}</div></section>` : ""}${pptBrief()}`,
        tools: '<section class="proposal-tools" id="deck-tools" aria-label="PPT workspace"></section>',
        title: "AI conversation",
        conversation: state.messages
          .filter((m) => m.phase === "chat")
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
        dock: `<div class="dock-actions">${hint}<a class="proposal-link" href="#deck-tools">整理与提交 PPT ↓</a></div>${composer(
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
    mountDeckTools();
    scrollToLatest();
  } else if (stage === "v2") {
    frame(`<section class="card"><h1>制作并提交商业提案</h1><p>V1已锁定。你可以反复生成草稿，下载编辑后再上传。仅正式提交的第一个PPT作为V2，提交后不能替换。</p><button id="back-chat" class="secondary">返回自由对话</button><div id="deck-tools"></div></section>`);
    document.querySelector('#back-chat').onclick = () => action('back-chat');
    mountDeckTools();
  } else
    frame(
      `<section class="card center-card complete"><div class="complete-mark" aria-hidden="true">${icon.check}</div><h1>Your classroom AI activity is complete.</h1><p class="lead">Your final version has been submitted.</p><section class="post-class-survey" aria-labelledby="post-survey-title"><h2 id="post-survey-title">Post-class survey</h2><p>Please complete the post-class survey to finish this activity. Open it using the button below, or scan the QR code with your phone.</p><a class="survey-button" href="https://wj.qq.com/s2/28936382/39m2/" target="_blank" rel="noopener noreferrer">Open post-class survey</a><img class="survey-qr" src="/assets/post-class-survey-qr.png" alt="Post-class survey QR code" width="240" height="240"><p class="hint">Please use the same school email address you entered on this website so we can match your responses.</p></section>${chip(true)}</section>`,
      "center",
    );
  if (stage === "complete") { root.insertAdjacentHTML("beforeend", '<section class="card" id="deck-tools"></section>'); mountDeckTools(true); }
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
    `<div class="message assistant typing"><div class="bubble"><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span></div></div>`,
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
    document.querySelector("#save").dataset.state = "saving";
    draftTimer = setTimeout(async () => {
      try {
        const saving = pendingDraft;
        if (!saving) return;
        await api(saving);
        if (pendingDraft === saving) pendingDraft = null;
        if (document.querySelector("#save")) {
          document.querySelector("#save").textContent = "Draft saved.";
          document.querySelector("#save").dataset.state = "saved";
        }
      } catch {
        if (document.querySelector("#save")) {
          document.querySelector("#save").textContent =
            "Draft not saved. Keep this page open and retry your connection.";
          document.querySelector("#save").dataset.state = "error";
        }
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
    if (state.stage === "v2") state = await api({action:"back-chat", id:id()});
    if (entry && state.sessionId !== state.activeSessionId) {
      state = null;
      token = "";
      sessionStorage.removeItem("workshop-token");
      sessionStorage.removeItem("workshop-pending-token");
      setStatus(
        "A new classroom session is ready. Please enter your school email to begin.",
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

async function deckApi(body) {
 const r=await fetch('/api/decks',{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const d=await r.json();if(!r.ok)throw new Error(d.message||d.error||'请求失败');return d;
}
async function downloadDeck(file) {
 const r=await fetch('/api/decks?file='+encodeURIComponent(file.id),{headers:{Authorization:`Bearer ${token}`}});
 if(!r.ok)throw new Error('下载失败');
 const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download=file.filename||'提案.pptx';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function mountDeckTools(readonly=false) {
 const box=document.querySelector('#deck-tools');
 box.innerHTML=`${readonly?'':`<header class="proposal-heading"><h2>PPT 工作区</h2><p>先整理大纲，再制作或修改 PPT，最后上传提交。</p></header><div class="proposal-actions"><button id="generate-outline" class="secondary" type="button">生成文字大纲</button><button id="generate-deck" type="button">生成 PPT</button></div><p class="hint">大纲保存在此处；生成 PPT 将使用当前大纲。讨论更新后，可重新生成大纲。</p><div id="outline-preview" class="outline-preview" aria-live="polite"></div><form id="submit-deck" class="proposal-upload"><label for="ppt-file">提交最终 PPT <span class="hint">.pptx · 最大 10 MB</span></label><input id="ppt-file" type="file" accept=".pptx" required><label class="proposal-confirm"><input id="confirm-deck" type="checkbox" required><span>我已检查文件，确认提交后不能替换。</span></label><button type="submit">提交 PPT</button></form>`}<p id="deck-status" role="status"></p><div id="deck-files"></div>`;
 const status=box.querySelector('#deck-status');
 const showOutline=(outline)=>{const preview=box.querySelector('#outline-preview');if(!preview)return;preview.innerHTML=outline ? '<h3>文字大纲</h3>'+outline.slides.map((slide,i)=>`<article><h4>${i+1}. ${esc(slide.title)}</h4><ul>${slide.bullets.map(b=>`<li>${esc(b)}</li>`).join('')}</ul></article>`).join('') : '<p class="hint">生成后，逐页大纲将在这里显示。</p>';};
 const refresh=async()=>{const d=await deckApi();showOutline(d.outline);const list=box.querySelector('#deck-files');list.innerHTML='';for(const f of d.files){const p=document.createElement('p'),button=document.createElement('button');button.className='secondary';button.textContent=`${f.kind==='final'?'正式提交':'草稿'}：${f.filename}`;button.onclick=()=>downloadDeck(f).catch(e=>status.textContent=e.message);p.append(button);list.append(p);}};
 const run=async(fn)=>{if(busy)return;busy=true;box.querySelectorAll('button').forEach(b=>b.disabled=true);status.textContent='处理中，请稍候…';try{await fn();status.textContent='已完成';}catch(e){status.textContent=e.message;}finally{busy=false;box.querySelectorAll('button').forEach(b=>b.disabled=false);}};
 if(!readonly){
 let generationId=null,submissionId=null;
 let outlineId=null;
 box.querySelector('#generate-outline').onclick=()=>run(async()=>{outlineId ||= id();const result=await deckApi({action:'outline',id:outlineId});outlineId=null;showOutline(result.outline);});
 box.querySelector('#generate-deck').onclick=()=>run(async()=>{generationId ||= id();const f=await deckApi({action:'generate',id:generationId});generationId=null;await refresh();await downloadDeck(f);});
 box.querySelector('#ppt-file').onchange=()=>{submissionId=null;};
 box.querySelector('#submit-deck').onsubmit=e=>{e.preventDefault();run(async()=>{const f=box.querySelector('#ppt-file').files[0];if(!f||f.size>10*1024*1024)throw new Error('请选择不超过10MB的.pptx文件');const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=reject;r.readAsDataURL(f);});submissionId ||= id();await deckApi({action:'submit',id:submissionId,filename:f.name,data});state=await api();render();});};
 }
 try{await refresh();}catch(e){status.textContent=e.message;}
}
// Poll server time without showing a countdown or replacing a draft on each poll.
setInterval(async()=>{
 if(!state||state.stage!=='intervention'||busy)return;
 try {const next=await api();if(next.stage!==state.stage||next.interventionPhase!==state.interventionPhase){state=next;render();}}
 catch{/* a later poll retries; server still enforces the deadline */}
},2000);
