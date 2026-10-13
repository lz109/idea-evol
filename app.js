(function () {
  "use strict";

  const STORAGE_KEY = "info-day-pitch-lab-v2";
  const LANGUAGE_KEY = "pitch-language";
  const LANGUAGE_CHOSEN_KEY = "pitch-language-chosen";
  const app = document.querySelector("#app");
  const sessionChip = document.querySelector("#session-chip");
  const shortCodeNode = document.querySelector("#short-code");
  const toast = document.querySelector("#toast");
  const dialog = document.querySelector("#data-dialog");
  const preview = document.querySelector("#data-preview");

  let state = loadState();
  let toastTimer;
  let draftSaveTimer;

  function blankState() {
    return {
      schemaVersion: 4,
      participant: null,
      submissions: [],
      draft: { round: 1, pitch: "", startedAt: null, editEvents: 0, submissionAttempts: 0 },
      screen: "welcome",
      language: localStorage.getItem("pitch-language") || "zh-Hans",
      round2Decision: null,
      treatment: null,
      feedbackShownAt: null,
    };
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && saved.schemaVersion === 4) {
        // Older local builds created a fake participant when the real
        // participant API failed. That token can never authenticate with the
        // server, so discard it instead of allowing every later request to
        // fail with a misleading 403.
        if (saved.participant?.sessionToken === "local-preview") return blankState();
        saved.language = saved.participant?.interfaceLanguage || saved.language || localStorage.getItem(LANGUAGE_KEY) || "zh-Hans";
        if (!saved.draft?.pitch) {
          const draftParts = [saved.draft?.problem, saved.draft?.solution].filter(Boolean);
          const legacyPitch = draftParts.length === 2 && draftParts[0] === draftParts[1] ? draftParts[0] : draftParts.join("\n\n");
          saved.draft = { ...saved.draft, pitch: legacyPitch };
        }
        delete saved.draft.assumption;
        if (!Number.isFinite(saved.draft.editEvents)) saved.draft.editEvents = 0;
        if (!Number.isFinite(saved.draft.submissionAttempts)) saved.draft.submissionAttempts = 0;
        localStorage.setItem(LANGUAGE_KEY, saved.language);
        if (saved.screen === "loading") saved.screen = "compose";
        return saved;
      }
      return blankState();
    } catch (_) {
      return blankState();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    updateSessionChip();
  }

  function now() { return new Date().toISOString(); }
  function interfaceLanguage() {
    return state.participant?.interfaceLanguage || state.language || localStorage.getItem(LANGUAGE_KEY) || "zh-Hans";
  }
  function textLength(text) {
    const clean = text.trim().replace(/\s+/g, " ");
    if (interfaceLanguage() === "en") {
      return clean ? (clean.match(/[\p{Script=Han}]|[\p{L}\p{N}'-]+/gu) || []).length : 0;
    }
    return Array.from(clean).length;
  }
  function submissionPitch(item) {
    if (!item) return "";
    if (item.pitchText) return item.pitchText;
    if (item.problemText && item.problemText === item.solutionText) return item.problemText;
    return [item.problemText, item.solutionText].filter(Boolean).join("\n\n");
  }
  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
  }

  function isLocalPreview() {
    return ["localhost", "127.0.0.1", ""].includes(location.hostname);
  }

  async function apiRequest(path, options = {}) {
    const { timeoutMs = 60_000, timeoutMessage = "評估等候時間過長，請返回後再試一次。", ...fetchOptions } = options;
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.participant?.sessionToken) {
      headers.Authorization = `Bearer ${state.participant.sessionToken}`;
      headers["X-Participant-Id"] = state.participant.participantId;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(path, { ...fetchOptions, headers, signal: fetchOptions.signal || controller.signal });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "暫時無法連接服務，請稍後再試。");
      return data;
    } catch (error) {
      if (controller.signal.aborted) throw new Error(timeoutMessage);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  function track(eventName, eventData = {}, keepalive = false) {
    if (!state.participant || isLocalPreview()) return;
    apiRequest("/api/events", { method: "POST", body: JSON.stringify({ eventName, eventData }), keepalive }).catch(() => {});
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }

  function updateSessionChip() {
    if (state.participant) {
      shortCodeNode.textContent = state.participant.shortCode;
      sessionChip.classList.remove("hidden");
    } else {
      sessionChip.classList.add("hidden");
    }
  }

  function progress(step, label) {
    return `
      <div class="progress-wrap">
        <div class="progress-meta"><span>${escapeHtml(label)}</span><span>${step} / 5</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${step * 20}%"></div></div>
      </div>`;
  }

  function renderWelcome() {
    const languageChosen = localStorage.getItem(LANGUAGE_CHOSEN_KEY) === "true";
    const selectedLanguage = languageChosen ? interfaceLanguage() : "";
    app.innerHTML = `
      <section class="screen">
        <div class="hero">
          <div class="welcome-kicker">
            <p class="eyebrow">Welcome to HKU I-School</p>
            <a class="ischool-link" href="https://i-school.hku.hk/" target="_blank" rel="noopener noreferrer">瀏覽 I-School 官網 <span aria-hidden="true">↗</span></a>
          </div>
          <h1>你的 idea，<br>值得被<span class="accent-underline">實現</span>。</h1>
          <p class="lead">很多 I-School 新生帶著自己的 startup idea 和 project 走進校園。我們希望陪你在四年中把模糊的靈感，逐步變成能創造真實影響的方案。</p>
        </div>
        <div class="card language-card">
          <div class="language-step">
            <div class="language-step-head">
              <strong>選擇你的體驗語言</strong>
              <span>Feedback 將使用你選擇的語言</span>
            </div>
            <div class="language-options" role="radiogroup" aria-label="選擇語言">
              <label class="language-option"><input type="radio" name="interface-language" value="zh-Hans" ${selectedLanguage === "zh-Hans" ? "checked" : ""}><span>简体中文</span></label>
              <label class="language-option"><input type="radio" name="interface-language" value="en" ${selectedLanguage === "en" ? "checked" : ""}><span>English</span></label>
              <label class="language-option"><input type="radio" name="interface-language" value="zh-Hant" ${selectedLanguage === "zh-Hant" ? "checked" : ""}><span>繁體中文</span></label>
            </div>
            <p class="language-lock-note">開始後不能更改語言</p>
          </div>
        </div>
        <div class="card">
          <label class="consent-row">
            <input id="consent" type="checkbox" />
            <span>我同意我的匿名回答被用於教學及研究分析，並了解可隨時停止參與。</span>
          </label>
          <p class="privacy-note">不需註冊。我們會建立匿名編號，將你的兩次提交配對。完成後可選擇提供電郵收取結果；如提供，電郵會與本次記錄關聯。</p>
          <button id="welcome-next" class="button" type="button" disabled>開始體驗 <span aria-hidden="true">→</span></button>
        </div>
      </section>`;

    const consent = document.querySelector("#consent");
    const next = document.querySelector("#welcome-next");
    const languageInputs = [...document.querySelectorAll('input[name="interface-language"]')];
    const updateNext = () => { next.disabled = !consent.checked || !languageInputs.some((input) => input.checked); };
    languageInputs.forEach((input) => input.addEventListener("change", () => {
      localStorage.setItem(LANGUAGE_KEY, input.value);
      localStorage.setItem(LANGUAGE_CHOSEN_KEY, "true");
      state.language = input.value;
      saveState();
      location.reload();
    }));
    consent.addEventListener("change", updateNext);
    next.addEventListener("click", () => {
      state.language = document.querySelector('input[name="interface-language"]:checked').value;
      localStorage.setItem(LANGUAGE_KEY, state.language);
      state.screen = "instructions";
      saveState();
      render();
    });
    updateNext();
  }

  function renderInstructions() {
    app.innerHTML = `
      <section class="screen instructions-screen">
        <div class="instructions-head">
          <p class="eyebrow">Instructions · 參與說明</p>
          <h2>開始前，先了解這個體驗。</h2>
          <p class="lead">我們設計這個 Pitch Challenge，幫助你把一個初步想法說清楚、取得 Feedback，並嘗試把它改得更有說服力。</p>
        </div>
        <div class="game-intro-grid">
          <article class="game-intro-card"><span>01 · Why pitch?</span><h3>讓別人看見你的想法</h3><p>Pitch 幫助你說清楚：真正的問題是什麼、你的方案為何值得嘗試。</p></article>
          <article class="game-intro-card"><span>02 · Our vision</span><h3>從 idea 到 impact</h3><p>透過跨學科、項目制和動手實踐，在四年中持續 ideate、refine、prototype 和 pitch。</p></article>
          <article class="game-intro-card prize"><span>03 · The challenge</span><h3>挑戰 75 分，贏取獎品</h3><p>提交一段最多 200 字的 idea，查看總分和 Feedback。你可以選擇修改一次或保留原版；達到 75 分後可向現場工作人員領獎。</p></article>
        </div>
        <div class="participation-card">
          <p class="eyebrow">How to participate</p>
          <ol class="participation-steps">
            <li><strong>寫出 Pitch</strong><span>先 identify 一個真實問題，再說明你的 solution。</span></li>
            <li><strong>查看分數與 Feedback</strong><span>系統使用統一標準評分，並按隨機分組顯示相應的文字 Feedback。</span></li>
            <li><strong>選擇是否修改</strong><span>你可以修改並提交 Version 1，也可以保留 Version 0。</span></li>
          </ol>
        </div>
        <div class="sticky-action"><button id="instructions-next" class="button" type="button">我明白了，開始挑戰 <span aria-hidden="true">→</span></button></div>
      </section>`;
    document.querySelector("#instructions-next").addEventListener("click", () => {
      state.screen = "profile";
      saveState();
      render();
    });
  }

  function renderProfile() {
    app.innerHTML = `
      <section class="screen">
        ${progress(1, "關於你")}
        <div class="composer-head">
          <p class="eyebrow">先認識一下</p>
          <h2>請告訴我們一些基本資料</h2>
          <p class="lead">不需要姓名或電郵。這些資料只用於平衡隨機分組和研究分析。</p>
        </div>
        <div class="field profile-field">
          <div class="field-label"><span>你的身份</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">
            ${["高中生", "本科生", "研究生", "家長", "教師／教育工作者", "創業者", "業界人士", "港大校友", "其他訪客"].map((role) => `
              <label class="choice"><input type="radio" name="role" value="${role}"><span>${role}</span></label>`).join("")}
          </div>
        </div>
        <div class="field profile-field"><div class="field-label"><span>年齡組別</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">${["15 歲或以下", "16–18 歲", "19–24 歲", "25–34 歲", "35–44 歲", "45 歲或以上"].map((value) => `<label class="choice"><input type="radio" name="age-group" value="${value}"><span>${value}</span></label>`).join("")}</div>
        </div>
        <div class="field profile-field"><div class="field-label"><span>你是否有創業或創新項目經驗？</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">${["沒有", "有一些", "有較多經驗"].map((value) => `<label class="choice"><input type="radio" name="venture-experience" value="${value}"><span>${value}</span></label>`).join("")}</div>
        </div>
        <div class="field profile-field"><div class="field-label"><span>你平時使用生成式 AI 的頻率？</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">${["從不", "偶爾", "每月數次", "每週數次", "幾乎每天"].map((value) => `<label class="choice"><input type="radio" name="ai-use" value="${value}"><span>${value}</span></label>`).join("")}</div>
        </div>
        <div class="sticky-action"><button id="create-session" class="button" type="button" disabled>建立匿名體驗 <span aria-hidden="true">→</span></button></div>
      </section>`;

    const radios = [...document.querySelectorAll('.profile-field input[type="radio"]')];
    const button = document.querySelector("#create-session");
    const profileComplete = () => ["role", "age-group", "venture-experience", "ai-use"].every((name) => document.querySelector(`input[name="${name}"]:checked`));
    radios.forEach((radio) => radio.addEventListener("change", () => { button.disabled = !profileComplete(); }));
    button.addEventListener("click", async () => {
      const role = document.querySelector('input[name="role"]:checked').value;
      const ageGroup = document.querySelector('input[name="age-group"]:checked').value;
      const priorVentureExperience = document.querySelector('input[name="venture-experience"]:checked').value;
      const priorAiUse = document.querySelector('input[name="ai-use"]:checked').value;
      const selectedLanguage = interfaceLanguage();
      button.disabled = true;
      button.textContent = "正在建立匿名體驗…";
      try {
        const created = await apiRequest("/api/participants", {
          method: "POST",
          body: JSON.stringify({ role, ageGroup, priorVentureExperience, priorAiUse, interfaceLanguage: selectedLanguage, consentedAt: now() }),
        });
        state.participant = {
          participantId: created.participant_id,
          shortCode: created.short_code,
          sessionToken: created.sessionToken,
          role, ageGroup, priorVentureExperience, priorAiUse, consentedAt: now(), createdAt: now(), interfaceLanguage: selectedLanguage,
        };
      } catch (error) {
        button.disabled = false;
        button.textContent = "建立匿名體驗 →";
        showToast(error.message);
        return;
      }
      state.draft.startedAt = now();
      state.screen = "compose";
      saveState();
      track("idea_v0_started");
      render();
    });
  }

  function draftSummary() {
    if (!state.treatment) return "";
    return `<details class="feedback-summary" open>
      <summary>${escapeHtml(feedbackHeading(state.treatment.feedback_heading))}</summary>
      <ol>${(state.treatment.displayed_feedback || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>
    </details>`;
  }

  function feedbackHeading(value) {
    return value === "Questions to consider" ? "需要思考的問題" : value === "Areas to strengthen" ? "需要加強的部分" : value;
  }

  function renderCompose() {
    const round = state.draft.round;
    const isSecond = round === 2;
    app.innerHTML = `
      <section class="screen">
        ${progress(isSecond ? 4 : 2, isSecond ? "最終版本" : "Version 0 · 初稿")}
        <div class="composer-head">
          <p class="eyebrow">${isSecond ? "Revision · Version 1" : "First draft · Version 0"}</p>
          <h2>${isSecond ? "修改你的 idea" : "你的 idea 是什麼？"}</h2>
          <p class="lead">${isSecond ? "第一版已預先填入。根據你剛才看到的 Feedback 修改，然後提交最終版本。" : "描述一個你注意到的問題和可能的解決方案，最多 200 字。你的想法不需要完整成熟，也沒有唯一正確答案。"}</p>
        </div>
        ${isSecond ? draftSummary() : ""}
        <div class="writing-guide" aria-label="寫作提示">
          <p class="eyebrow">寫作提示</p>
          <ul>
            <li>誰正在經歷這個問題？</li>
            <li>發生了什麼？為什麼重要？</li>
            <li>人們目前怎樣處理？還缺少什麼？</li>
            <li>你提出的解決方案是什麼？</li>
            <li>這個方案會怎樣改善現況？</li>
          </ul>
        </div>
        <div class="field">
          <label class="field-label" for="pitch"><span>Your idea</span><span class="field-hint">最多 200 字</span></label>
          <textarea id="pitch" class="pitch-textarea" maxlength="2000">${escapeHtml(state.draft.pitch || "")}</textarea>
          <div class="counter-row"><span>內容非空即可提交</span><span id="pitch-count" class="count">0 / 200 字</span></div>
        </div>
        <p class="compose-footer-note">專注於想法本身。你不需要寫出一篇精心修飾的商業 Pitch。</p>
        <div class="sticky-action"><button id="submit-pitch" class="button" type="button" disabled>${isSecond ? "提交最終版本" : "提交 Version 0"} <span aria-hidden="true">↗</span></button></div>
      </section>`;

    const pitch = document.querySelector("#pitch");
    const submit = document.querySelector("#submit-pitch");
    const update = () => {
      state.draft.pitch = pitch.value;
      const count = textLength(pitch.value);
      const countNode = document.querySelector("#pitch-count");
      countNode.textContent = `${count} / 200 字`;
      countNode.className = `count ${count > 0 && count <= 200 ? "good" : count > 200 ? "over" : ""}`;
      submit.disabled = count < 1 || count > 200;
      saveState();
    };
    const edited = () => {
      state.draft.editEvents += 1; update();
      clearTimeout(draftSaveTimer);
      draftSaveTimer = setTimeout(() => track(isSecond ? "idea_v1_saved" : "idea_v0_saved", { editEvents: state.draft.editEvents }), 900);
    };
    pitch.addEventListener("input", edited);
    submit.addEventListener("click", submitPitch);
    update();
  }

  async function submitPitch() {
    const round = state.draft.round;
    if (state.draft.submissionAttempts > 0) track("generation_retried", { round, attempt: state.draft.submissionAttempts + 1 });
    state.draft.submissionAttempts += 1;
    state.screen = "loading";
    saveState();
    render();
    try {
      const serverResult = await apiRequest("/api/submissions", {
        method: "POST",
        body: JSON.stringify({
          round, pitchText: state.draft.pitch,
          startedAt: state.draft.startedAt, editEvents: state.draft.editEvents,
          interfaceLanguage: interfaceLanguage(),
        }),
      });
      if (serverResult.evaluation_status && serverResult.evaluation_status !== "completed") {
        throw new Error(serverResult.message || "AI 正在評估，請稍後再試。");
      }
      const result = {
        submissionId: serverResult.submission_id,
        score: serverResult.score,
        neutralSummary: serverResult.neutral_summary,
        finalFeedback: Array.isArray(serverResult.final_feedback) ? serverResult.final_feedback : [],
        rubricVersion: serverResult.rubric_version || "locked-five-dimension-v2",
        promptVersion: serverResult.prompt_version || "matched-feedback-v4-nonblocking-length-audit",
        modelName: serverResult.model_name || "openai",
      };
      state.submissions.push({
        ...result, participantId: state.participant.participantId, round,
        pitchText: state.draft.pitch.trim(),
        startedAt: state.draft.startedAt, submittedAt: now(), editEvents: state.draft.editEvents,
      });
      if (round === 1) {
        state.treatment = {
          neutral_summary: serverResult.neutral_summary,
          feedback_heading: serverResult.feedback_heading,
          displayed_feedback: serverResult.displayed_feedback || [],
        };
        state.feedbackShownAt = now();
        state.screen = "treatment";
      } else {
        state.screen = "round2score";
      }
      saveState();
      track(round === 1 ? "idea_v0_submitted" : "idea_v1_submitted", { wordCount: textLength(state.draft.pitch), editEvents: state.draft.editEvents });
      render();
    } catch (error) {
      state.screen = "compose";
      saveState();
      render();
      showToast(error.message);
    }
  }

  function renderLoading() {
    app.innerHTML = `<section class="screen loading-screen"><div><div class="loader-orbit"></div><p class="eyebrow">Reviewing your idea</p><h2>正在整理結果…</h2></div></section>`;
  }

  function pitchCategory(text) {
    if (/學|学|校|student|learn|education/i.test(text)) return "教育與校園";
    if (/環境|环境|碳|回收|green|climate|waste/i.test(text)) return "環境與永續";
    if (/健康|醫|医|wellbeing|health/i.test(text)) return "健康與生活";
    if (/社區|社区|長者|长者|community|elderly/i.test(text)) return "社區與共融";
    return "創新服務";
  }

  function pitchPreview(pitch) {
    const clean = pitch.trim().replace(/\s+/g, " ");
    return Array.from(clean).slice(0, 30).join("") + (Array.from(clean).length > 30 ? "…" : "");
  }

  function renderLeaderboard(item) {
    return `
      <details class="leaderboard" open>
        <summary class="leaderboard-head">
          <div><p class="eyebrow">Live leaderboard</p><h3>看看高分 pitch</h3></div>
          <div class="leaderboard-head-meta">
            <span id="leaderboard-count" class="leaderboard-count">—</span>
            <span class="leaderboard-chevron" aria-hidden="true">⌄</span>
          </div>
        </summary>
        <div class="leaderboard-content">
          <p class="leaderboard-note">排行榜使用匿名編號。點擊一個 pitch 查看完整內容。</p>
          <ol id="leaderboard-list" class="leaderboard-list"><li class="leaderboard-loading">正在載入即時排行榜…</li></ol>
        </div>
      </details>`;
  }

  function leaderboardRows(rows) {
    return rows.map((entry, index) => `
      <li class="leaderboard-row ${entry.current ? "is-current" : ""}">
        <details class="leaderboard-entry">
          <summary>
            <span class="rank">${index + 1}</span>
            <div class="leaderboard-pitch">
              <div class="leaderboard-identity"><strong>${escapeHtml(entry.identity)}</strong><span>${escapeHtml(entry.category)}</span></div>
              <p>${escapeHtml(entry.pitch)}</p>
            </div>
            <strong class="leaderboard-score">${entry.score}<small>/100</small></strong>
          </summary>
          <div class="leaderboard-full-pitch"><div><span>Pitch</span><p>${escapeHtml(entry.fullPitch || entry.pitch)}</p></div></div>
        </details>
      </li>`).join("");
  }

  async function loadLeaderboard(item) {
    const list = document.querySelector("#leaderboard-list");
    const count = document.querySelector("#leaderboard-count");
    if (!list || !count) return;
    try {
      const data = await apiRequest("/api/leaderboard");
      const rows = (data.entries || []).map((entry) => ({
        identity: entry.short_code === state.participant.shortCode ? `你 · ${entry.short_code}` : entry.short_code,
        category: entry.category,
        pitch: entry.pitch_preview,
        fullPitch: entry.pitch_text || (entry.problem_text === entry.solution_text ? entry.problem_text : [entry.problem_text, entry.solution_text].filter(Boolean).join("\n\n")),
        score: entry.score,
        current: entry.short_code === state.participant.shortCode,
      }));
      count.textContent = `${rows.length} 份 idea`;
      list.innerHTML = rows.length ? leaderboardRows(rows) : `<li class="leaderboard-loading">成為第一位上榜者！</li>`;
    } catch (_) {
      const current = [{
        identity: `你 · ${state.participant.shortCode}`,
        category: pitchCategory(submissionPitch(item)),
        pitch: pitchPreview(submissionPitch(item)), fullPitch: submissionPitch(item),
        score: item.score, current: true,
      }];
      count.textContent = "1 份 idea";
      list.innerHTML = leaderboardRows(current);
      showToast("即時排行榜暫時無法更新");
    }
  }

  function renderTreatment() {
    const treatment = state.treatment;
    const item = state.submissions[0];
    app.innerHTML = `<section class="screen">
      ${progress(3, "Round 1 結果")}
      <p class="eyebrow">Score + Feedback · Round 1</p>
      <div class="score-hero score-only"><div class="score-ring" style="--score:${item.score}"><div class="score-value">${item.score}<small>/100</small></div></div><div class="score-copy round-one-score-copy"><p>Round 1 分數</p><p>獎品門檻：75/100</p></div></div>
      <div class="feedback-card neutral-feedback"><span class="tag">我們理解到的內容</span><p>${escapeHtml(treatment.neutral_summary)}</p></div>
      <div class="feedback-card treatment-feedback"><span class="tag">${escapeHtml(feedbackHeading(treatment.feedback_heading))}</span><ol>${(treatment.displayed_feedback || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol></div>
      <div class="revision-question"><h3>你想根據 Feedback 修改你的 idea 嗎？</h3></div>
      <div class="equal-actions"><button id="revise-idea" class="button secondary" type="button">修改我的 idea</button><button id="keep-idea" class="button secondary" type="button">保留目前的 idea</button></div>
    </section>`;
    track("feedback_rendered");
    track("score_viewed", { score: item.score });
    const decide = async (revised) => {
      document.querySelectorAll(".equal-actions button").forEach((button) => { button.disabled = true; });
      const decisionLatencyMs = Math.max(0, new Date() - new Date(state.feedbackShownAt));
      try { await apiRequest("/api/decision", { method: "POST", body: JSON.stringify({ status: revised ? "revised" : "kept", decisionLatencyMs }) }); }
      catch (error) { if (!isLocalPreview()) { document.querySelectorAll(".equal-actions button").forEach((button) => { button.disabled = false; }); showToast(error.message); return; } }
      state.round2Decision = { status: revised ? "revised" : "kept", decidedAt: now(), decisionLatencyMs };
      track("feedback_view_duration", { milliseconds: decisionLatencyMs });
      track(revised ? "revision_selected" : "keep_selected", { decisionLatencyMs });
      if (revised) {
        const first = state.submissions[0];
        state.draft = { round: 2, pitch: submissionPitch(first), startedAt: now(), editEvents: 0, submissionAttempts: 0 };
        state.screen = "compose"; track("idea_v1_started");
      } else { state.screen = "complete"; track("experiment_completed"); }
      saveState(); render();
    };
    document.querySelector("#revise-idea").addEventListener("click", () => decide(true));
    document.querySelector("#keep-idea").addEventListener("click", () => decide(false));
  }

  function renderRound2Score() {
    const [first, second] = state.submissions;
    const gain = second.score - first.score;
    app.innerHTML = `<section class="screen">
      ${progress(5, "Round 2 結果")}
      <p class="eyebrow">Final score · Round 2</p><h2>你的最終分數</h2>
      <div class="score-hero score-only"><div class="score-ring" style="--score:${second.score}"><div class="score-value">${second.score}<small>/100</small></div></div><div class="score-copy"><p>Round 2 分數</p><p>相較 Round 1：${gain >= 0 ? "+" : ""}${gain} 分</p></div></div>
      <div class="feedback-card treatment-feedback final-feedback"><span class="tag">修改後 idea 的 Feedback</span><ol>${(second.finalFeedback || []).map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ol></div>
      <div class="sticky-action"><button id="finish-experience" class="button" type="button">完成體驗 <span aria-hidden="true">→</span></button></div>
    </section>`;
    document.querySelector("#finish-experience").addEventListener("click", () => {
      state.screen = "complete"; saveState(); track("experiment_completed"); render();
    });
  }

  function renderComplete() {
    const [first, second] = state.submissions;
    const latest = second || first;
    const kept = !second;
    const gain = second ? second.score - first.score : null;
    app.innerHTML = `
      <section class="screen">
        <div class="complete-hero">
          <div class="complete-icon">✓</div>
          <p class="eyebrow">Experience complete</p>
          <h2>體驗已完成！</h2>
          <p class="lead">${kept ? "你保留了 Version 0；它已儲存為最終版本。" : "你的 Version 0 和 Version 1 已經以匿名編號配對記錄。"}</p>
        </div>
        ${kept ? `
          <div class="single-result"><span>最終分數</span><strong>${first.score}</strong><p>最終版本：Version 0</p></div>
        ` : `
          <div class="comparison">
            <div class="compare-score"><span>第一輪</span><strong>${first.score}</strong><span>初稿分數</span></div>
            <div class="compare-arrow">→</div>
            <div class="compare-score final"><span>第二輪</span><strong>${second.score}</strong><span class="delta">${gain >= 0 ? "+" : ""}${gain} 分</span></div>
          </div>`}
        <div class="code-card"><span>你的匿名體驗編號</span><strong>${state.participant.shortCode}</strong></div>
        ${renderLeaderboard(latest)}
        <div class="card"><h3>謝謝你的參與</h3><p class="lead">你的研究記錄已安全傳送；本機只保留一份恢復進度用的副本。</p>
          <button id="view-record" class="button secondary record-button" type="button">查看我的資料記錄</button>
        </div>
      </section>`;
    loadLeaderboard(latest);
    document.querySelector("#view-record").addEventListener("click", openDataDialog);
  }

  function render() {
    updateSessionChip();
    window.scrollTo({ top: 0, behavior: "instant" });
    const routes = {
      welcome: renderWelcome,
      instructions: renderInstructions,
      profile: renderProfile,
      compose: renderCompose,
      loading: renderLoading,
      treatment: renderTreatment,
      round2score: renderRound2Score,
      complete: renderComplete,
    };
    (routes[state.screen] || renderWelcome)();
  }

  function exportRecord() {
    const participant = state.participant ? { ...state.participant } : null;
    if (participant) delete participant.sessionToken;
    return {
      exportedAt: now(),
      participant,
      submissions: state.submissions,
      draft: state.draft,
      round2Decision: state.round2Decision,
      interfaceLanguage: interfaceLanguage(),
    };
  }

  function formatRecordDate(value) {
    if (!value) return "—";
    return new Date(value).toLocaleString(interfaceLanguage());
  }

  function submissionRecord(item) {
    if (!item) return `<section class="record-round is-empty"><h3>尚未提交</h3></section>`;
    return `<section class="record-round">
      <div class="record-round-head"><h3>第 ${item.round} 輪</h3><strong>${item.score}<small>/100</small></strong></div>
      <div class="record-field"><span>Pitch</span><p>${escapeHtml(submissionPitch(item))}</p></div>
      ${item.round === 1 && state.treatment ? `<div class="record-field"><span>我們理解到的內容</span><p>${escapeHtml(state.treatment.neutral_summary)}</p></div><div class="record-field"><span>${escapeHtml(feedbackHeading(state.treatment.feedback_heading))}</span><ol>${(state.treatment.displayed_feedback || []).map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ol></div>` : ""}
      ${item.round === 2 && item.finalFeedback?.length ? `<div class="record-field"><span>修改後 idea 的 Feedback</span><ol>${item.finalFeedback.map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ol></div>` : ""}
      <time>${formatRecordDate(item.submittedAt)}</time>
    </section>`;
  }

  function recordMarkup() {
    if (!state.participant) return `<div class="record-empty">尚未建立匿名體驗。</div>`;
    const decision = state.round2Decision?.status === "kept" ? "已保留 Version 0" : state.submissions[1] ? "已提交 Version 1" : "等待修改決定";
    const emailForm = state.screen === "complete" ? `
      <section class="email-record-card">
        <h3>將結果傳送到電郵</h3>
        <p>你的電郵會與本次提交記錄一起儲存，用於傳送結果。只有在你勾選下方選項後，我們才會用它傳送未來活動資訊。</p>
        <label class="email-field" for="record-email">
          <span>電郵地址</span>
          <input id="record-email" type="email" maxlength="254" inputmode="email" autocomplete="email" placeholder="name@example.com" required>
        </label>
        <label class="outreach-consent" for="outreach-consent">
          <input id="outreach-consent" type="checkbox">
          <span>我同意接收 HKU I-School 未來活動和項目資訊（可選）</span>
        </label>
        <button class="button email-record-button" id="send-record-email" type="button">傳送到我的電郵</button>
        <p class="email-record-status" id="email-record-status" role="status" aria-live="polite"></p>
      </section>` : "";
    return `
      <div class="record-identity">
        <div><span>匿名編號</span><strong>${escapeHtml(state.participant.shortCode)}</strong></div>
        <div><span>參與者身份</span><strong>${escapeHtml(state.participant.role)}</strong></div>
        <div><span>目前狀態</span><strong>${decision}</strong></div>
      </div>
      <div class="record-rounds">
        ${submissionRecord(state.submissions[0])}
        ${submissionRecord(state.submissions[1])}
      </div>
      ${emailForm}`;
  }

  function openDataDialog() {
    preview.innerHTML = recordMarkup();
    dialog.showModal();
    const sendButton = preview.querySelector("#send-record-email");
    if (!sendButton) return;
    sendButton.addEventListener("click", async () => {
      const emailInput = preview.querySelector("#record-email");
      const consentInput = preview.querySelector("#outreach-consent");
      const statusNode = preview.querySelector("#email-record-status");
      if (!emailInput.reportValidity()) return;
      sendButton.disabled = true;
      emailInput.disabled = true;
      consentInput.disabled = true;
      sendButton.textContent = "正在傳送…";
      statusNode.textContent = "";
      statusNode.classList.remove("is-error", "is-success");
      try {
        await apiRequest("/api/email-record", {
          method: "POST",
          timeoutMs: 20_000,
          timeoutMessage: "電郵傳送等候時間過長，請稍後再試。",
          body: JSON.stringify({
            email: emailInput.value.trim(),
            outreachConsent: consentInput.checked,
          }),
        });
        sendButton.textContent = "已傳送";
        statusNode.textContent = "已傳送，請檢查你的收件箱。";
        statusNode.classList.add("is-success");
      } catch (error) {
        emailInput.disabled = false;
        consentInput.disabled = false;
        sendButton.disabled = false;
        sendButton.textContent = "傳送到我的電郵";
        statusNode.textContent = error.message === "Email delivery is not configured yet."
          ? "電郵傳送服務尚未設定。"
          : error.message === "The service is temporarily unavailable."
            ? "未能傳送，請稍後再試。"
            : error.message || "未能傳送，請稍後再試。";
        statusNode.classList.add("is-error");
      }
    });
  }

  document.querySelector("#data-link").addEventListener("click", openDataDialog);
  document.querySelector("#close-dialog").addEventListener("click", () => dialog.close());
  sessionChip.addEventListener("click", () => {
    navigator.clipboard?.writeText(state.participant.shortCode);
    showToast("匿名編號已複製");
  });
  window.addEventListener("error", (event) => track("load_error", { message: String(event.message || "unknown").slice(0, 180) }));
  window.addEventListener("unhandledrejection", (event) => track("load_error", { message: String(event.reason?.message || event.reason || "unknown").slice(0, 180) }));
  window.addEventListener("pagehide", () => { if (state.screen !== "complete") track("participant_abandoned", { screen: state.screen }, true); });
  render();
})();
