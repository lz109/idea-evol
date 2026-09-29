(function () {
  "use strict";

  const STORAGE_KEY = "info-day-pitch-lab-v2";
  const LANGUAGE_KEY = "pitch-language";
  const LANGUAGE_CHOSEN_KEY = "pitch-language-chosen";
  const CONDITIONS = ["directive", "supportive", "question_led"];
  const CONDITION_LABELS = {
    directive: "具體建議組",
    supportive: "鼓勵引導組",
    question_led: "提問反思組",
  };

  const app = document.querySelector("#app");
  const sessionChip = document.querySelector("#session-chip");
  const shortCodeNode = document.querySelector("#short-code");
  const toast = document.querySelector("#toast");
  const dialog = document.querySelector("#data-dialog");
  const preview = document.querySelector("#data-preview");

  let state = loadState();
  let toastTimer;

  function blankState() {
    return {
      schemaVersion: 2,
      participant: null,
      submissions: [],
      draft: { round: 1, problem: "", solution: "", startedAt: null },
      screen: "welcome",
      language: localStorage.getItem("pitch-language") || "zh-Hans",
      round2Decision: null,
    };
  }

  function loadState() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && saved.schemaVersion === 2) {
        saved.language = saved.participant?.interfaceLanguage || saved.language || localStorage.getItem(LANGUAGE_KEY) || "zh-Hans";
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

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 3) | 8).toString(16);
    });
  }

  function shortCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    return Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  }

  function pickCondition() {
    return CONDITIONS[Math.floor(Math.random() * CONDITIONS.length)];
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
  function totalLength(problem, solution) { return textLength(problem) + textLength(solution); }
  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
  }

  function isLocalPreview() {
    return ["localhost", "127.0.0.1", ""].includes(location.hostname);
  }

  async function apiRequest(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.participant?.sessionToken) {
      headers.Authorization = `Bearer ${state.participant.sessionToken}`;
      headers["X-Participant-Id"] = state.participant.participantId;
    }
    const response = await fetch(path, { ...options, headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "暫時無法連接服務，請稍後再試。");
    return data;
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
        <div class="progress-meta"><span>${escapeHtml(label)}</span><span>${step} / 4</span></div>
        <div class="progress-track"><div class="progress-fill" style="width:${step * 25}%"></div></div>
      </div>`;
  }

  function renderWelcome() {
    const languageChosen = localStorage.getItem(LANGUAGE_CHOSEN_KEY) === "true";
    const selectedLanguage = languageChosen ? interfaceLanguage() : "";
    app.innerHTML = `
      <section class="screen">
        <div class="hero">
          <p class="eyebrow">Info Day · 5 minute experience</p>
          <h1>把一個想法，<br>變得更<span class="accent-underline">有說服力</span>。</h1>
          <p class="lead">寫下你的 Problem 和 Solution，獲得即時 AI 回饋，再用一次機會讓 pitch 升級。</p>
        </div>
        <div class="feature-strip" aria-label="體驗流程">
          <div class="feature"><strong>01</strong><span>寫下想法</span></div>
          <div class="feature"><strong>02</strong><span>獲得回饋</span></div>
          <div class="feature"><strong>03</strong><span>再次挑戰</span></div>
        </div>
        <div class="card">
          <div class="language-step">
            <div class="language-step-head">
              <strong>選擇你的體驗語言</strong>
              <span>AI 回饋將使用你選擇的語言</span>
            </div>
            <div class="language-options" role="radiogroup" aria-label="選擇語言">
              <label class="language-option"><input type="radio" name="interface-language" value="zh-Hans" ${selectedLanguage === "zh-Hans" ? "checked" : ""}><span>简体中文</span></label>
              <label class="language-option"><input type="radio" name="interface-language" value="en" ${selectedLanguage === "en" ? "checked" : ""}><span>English</span></label>
              <label class="language-option"><input type="radio" name="interface-language" value="zh-Hant" ${selectedLanguage === "zh-Hant" ? "checked" : ""}><span>繁體中文</span></label>
            </div>
            <p class="language-lock-note">開始後不能更改語言</p>
          </div>
          <label class="consent-row">
            <input id="consent" type="checkbox" />
            <span>我同意我的匿名回答被用於教學及研究分析，並了解可隨時停止參與。</span>
          </label>
          <p class="privacy-note">不需註冊。我們會建立匿名編號，將你的兩次提交配對。</p>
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
      state.screen = "profile";
      saveState();
      render();
    });
    updateNext();
  }

  function renderProfile() {
    app.innerHTML = `
      <section class="screen">
        ${progress(1, "關於你")}
        <div class="composer-head">
          <p class="eyebrow">先認識一下</p>
          <h2>今天你以什麼身份來？</h2>
          <p class="lead">只需一題，不需要姓名或電郵。</p>
        </div>
        <div class="field">
          <div class="field-label"><span>你的身份</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">
            ${["中學生", "大學生", "家長", "其他訪客"].map((role, i) => `
              <label class="choice"><input type="radio" name="role" value="${role}" ${i === 0 ? "" : ""}><span>${role}</span></label>`).join("")}
          </div>
        </div>
        <div class="sticky-action"><button id="create-session" class="button" type="button" disabled>建立匿名體驗 <span aria-hidden="true">→</span></button></div>
      </section>`;

    const radios = [...document.querySelectorAll('input[name="role"]')];
    const button = document.querySelector("#create-session");
    radios.forEach((radio) => radio.addEventListener("change", () => { button.disabled = false; }));
    button.addEventListener("click", async () => {
      const role = document.querySelector('input[name="role"]:checked').value;
      const selectedLanguage = interfaceLanguage();
      button.disabled = true;
      button.textContent = "正在建立匿名體驗…";
      try {
        const created = await apiRequest("/api/participants", {
          method: "POST",
          body: JSON.stringify({ role, interfaceLanguage: selectedLanguage, consentedAt: now() }),
        });
        state.participant = {
          participantId: created.participant_id,
          shortCode: created.short_code,
          sessionToken: created.sessionToken,
          role, consentedAt: now(), createdAt: now(), interfaceLanguage: selectedLanguage,
        };
      } catch (error) {
        if (!isLocalPreview()) {
          button.disabled = false;
          button.textContent = "建立匿名體驗 →";
          showToast(error.message);
          return;
        }
        state.participant = {
          participantId: uuid(), shortCode: shortCode(), sessionToken: "local-preview",
          condition: pickCondition(), role, consentedAt: now(), createdAt: now(), interfaceLanguage: selectedLanguage,
        };
        showToast("本機預覽：資料未寫入伺服器");
      }
      state.draft.startedAt = now();
      state.screen = "compose";
      saveState();
      render();
    });
  }

  function draftSummary() {
    const first = state.submissions[0];
    if (!first) return "";
    return `<details class="feedback-summary">
      <summary>查看第一輪 AI 回饋</summary>
      <p><strong>${first.score} 分：</strong>${escapeHtml(first.feedback.focus)}</p>
    </details>`;
  }

  function renderCompose() {
    const round = state.draft.round;
    const isSecond = round === 2;
    app.innerHTML = `
      <section class="screen">
        ${progress(isSecond ? 3 : 2, isSecond ? "第二輪 · 最後一次" : "第一輪 · 初稿")}
        <div class="composer-head">
          <p class="eyebrow">Round ${round} of 2</p>
          <h2>${isSecond ? "讓你的 pitch 更進一步。" : "你的 idea 是什麼？"}</h2>
          <p class="lead">${isSecond ? "已為你保留初稿。根據回饋，修改最重要的地方。" : "用簡單直接的方式，說清楚你看見的問題和解法。"}</p>
        </div>
        ${isSecond ? draftSummary() : `<div class="prompt-card">試著想像：誰正在面對這個問題？為什麼現有方法還不夠好？</div>`}
        <div class="form-pair">
          <div class="field">
            <label class="field-label" for="problem"><span>Problem</span><span class="field-hint">發生了什麼問題？</span></label>
            <textarea id="problem" maxlength="220" placeholder="例：校園活動很多，但同學很難及時找到真正感興趣的活動……">${escapeHtml(state.draft.problem)}</textarea>
            <div class="counter-row"><span>具體描述對象和情境</span><span id="problem-count">0</span></div>
          </div>
          <div class="field">
            <label class="field-label" for="solution"><span>Solution</span><span class="field-hint">你會如何解決？</span></label>
            <textarea id="solution" maxlength="220" placeholder="例：建立一個根據興趣推薦活動、並在截止前提醒的校園平台……">${escapeHtml(state.draft.solution)}</textarea>
            <div class="counter-row"><span>說明做法和帶來的改變</span><span id="solution-count">0</span></div>
          </div>
        </div>
        <div class="counter-row"><span>建議總長度：80–120 字</span><span id="total-count" class="count">共 0 字</span></div>
        <div class="sticky-action"><button id="submit-pitch" class="button" type="button" disabled>提交第 ${round} 輪 <span aria-hidden="true">↗</span></button></div>
      </section>`;

    const problem = document.querySelector("#problem");
    const solution = document.querySelector("#solution");
    const submit = document.querySelector("#submit-pitch");
    const update = () => {
      state.draft.problem = problem.value;
      state.draft.solution = solution.value;
      const pCount = textLength(problem.value);
      const sCount = textLength(solution.value);
      const total = pCount + sCount;
      document.querySelector("#problem-count").textContent = `${pCount} 字`;
      document.querySelector("#solution-count").textContent = `${sCount} 字`;
      const totalNode = document.querySelector("#total-count");
      totalNode.textContent = `共 ${total} 字`;
      totalNode.className = `count ${total >= 80 && total <= 120 ? "good" : total > 160 ? "over" : ""}`;
      submit.disabled = pCount < 1 || sCount < 1;
      saveState();
    };
    problem.addEventListener("input", update);
    solution.addEventListener("input", update);
    submit.addEventListener("click", submitPitch);
    update();
  }

  async function submitPitch() {
    const round = state.draft.round;
    state.screen = "loading";
    saveState();
    render();
    try {
      const serverResult = await apiRequest("/api/submissions", {
        method: "POST",
        body: JSON.stringify({
          round, problemText: state.draft.problem, solutionText: state.draft.solution,
          startedAt: state.draft.startedAt,
          interfaceLanguage: interfaceLanguage(),
        }),
      });
      if (serverResult.evaluation_status && serverResult.evaluation_status !== "completed") {
        throw new Error(serverResult.message || "AI 正在評估，請稍後再試。");
      }
      const result = {
        submissionId: serverResult.submission_id,
        score: serverResult.score,
        rubric: { clarity: serverResult.clarity, relevance: serverResult.relevance, feasibility: serverResult.feasibility },
        feedback: { strength: serverResult.feedback_strength, focus: serverResult.feedback_focus },
        rubricVersion: serverResult.rubric_version || "info-day-rubric-v1",
        promptVersion: serverResult.prompt_version || "pitch-ai-v1",
        modelName: serverResult.model_name || "openai",
      };
      state.submissions.push({
        ...result, participantId: state.participant.participantId, round,
        problemText: state.draft.problem.trim(), solutionText: state.draft.solution.trim(),
        startedAt: state.draft.startedAt, submittedAt: now(), feedbackShownAt: now(),
      });
      state.screen = "feedback";
      saveState();
      render();
    } catch (error) {
      state.screen = "compose";
      saveState();
      render();
      showToast(error.message);
    }
  }

  function renderLoading() {
    app.innerHTML = `<section class="screen loading-screen"><div><div class="loader-orbit"></div><p class="eyebrow">Reviewing your pitch</p><h2>正在整理回饋…</h2><p class="lead">我們正在從清晰度、相關性和可行性三方面閱讀你的 idea。</p></div></section>`;
  }

  function rubricRow(label, value) {
    return `<div class="rubric-row"><span>${label}</span><div class="mini-track"><div class="mini-fill" style="width:${value}%"></div></div><strong>${value}</strong></div>`;
  }

  function pitchCategory(text) {
    if (/學|学|校|student|learn|education/i.test(text)) return "教育與校園";
    if (/環境|环境|碳|回收|green|climate|waste/i.test(text)) return "環境與永續";
    if (/健康|醫|医|wellbeing|health/i.test(text)) return "健康與生活";
    if (/社區|社区|長者|长者|community|elderly/i.test(text)) return "社區與共融";
    return "創新服務";
  }

  function pitchPreview(problem) {
    const clean = problem.trim().replace(/\s+/g, " ");
    return Array.from(clean).slice(0, 30).join("") + (Array.from(clean).length > 30 ? "…" : "");
  }

  function renderLeaderboard(item) {
    return `
      <section class="leaderboard" aria-label="第一輪排行榜">
        <div class="leaderboard-head">
          <div><p class="eyebrow">Live leaderboard</p><h3>看看高分 pitch</h3></div>
          <span id="leaderboard-count" class="leaderboard-count">—</span>
        </div>
        <p class="leaderboard-note">排行榜使用匿名暱稱，只展示 pitch 摘要。</p>
        <ol id="leaderboard-list" class="leaderboard-list"><li class="leaderboard-loading">正在載入即時排行榜…</li></ol>
      </section>`;
  }

  function leaderboardRows(rows) {
    return rows.map((entry, index) => `
      <li class="leaderboard-row ${entry.current ? "is-current" : ""}">
        <span class="rank">${index + 1}</span>
        <div class="leaderboard-pitch">
          <div class="leaderboard-identity"><strong>${escapeHtml(entry.identity)}</strong><span>${escapeHtml(entry.category)}</span></div>
          <p>${escapeHtml(entry.pitch)}</p>
        </div>
        <strong class="leaderboard-score">${entry.score}</strong>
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
        score: entry.score,
        current: entry.short_code === state.participant.shortCode,
      }));
      count.textContent = `${rows.length} 份 idea`;
      list.innerHTML = rows.length ? leaderboardRows(rows) : `<li class="leaderboard-loading">成為第一位上榜者！</li>`;
    } catch (_) {
      const current = [{
        identity: `你 · ${state.participant.shortCode}`,
        category: pitchCategory(`${item.problemText} ${item.solutionText}`),
        pitch: pitchPreview(item.problemText), score: item.score, current: true,
      }];
      count.textContent = "1 份 idea";
      list.innerHTML = leaderboardRows(current);
      showToast("即時排行榜暫時無法更新");
    }
  }

  function renderFeedback() {
    const item = state.submissions[state.submissions.length - 1];
    const isFinal = item.round === 2;
    app.innerHTML = `
      <section class="screen">
        ${progress(isFinal ? 4 : 3, isFinal ? "第二輪結果" : "第一輪回饋")}
        <p class="eyebrow">AI feedback · Round ${item.round}</p>
        <div class="score-hero">
          <div class="score-ring" style="--score:${item.score}"><div class="score-value">${item.score}<small>/100</small></div></div>
          <div class="score-copy"><h2>${item.score >= 85 ? "很有說服力" : item.score >= 75 ? "方向清楚" : "好開始"}</h2><p>${isFinal ? "你的第二版已完成評估。" : "保留核心，再讓內容更具體。"}</p></div>
        </div>
        <div class="rubric" aria-label="評分細項">
          ${rubricRow("清晰度", item.rubric.clarity)}
          ${rubricRow("相關性", item.rubric.relevance)}
          ${rubricRow("可行性", item.rubric.feasibility)}
        </div>
        <div class="feedback-card"><span class="tag">做得好的地方</span><h3>核心連結清楚</h3><p>${escapeHtml(item.feedback.strength)}</p></div>
        <div class="feedback-card"><span class="tag">下一步</span><h3>${isFinal ? "繼續打磨" : "讓內容更具體"}</h3><p>${escapeHtml(item.feedback.focus)}</p></div>
        ${isFinal ? "" : renderLeaderboard(item)}
        <div class="feedback-actions">
          <button id="feedback-next" class="button" type="button">${isFinal ? "查看兩輪結果" : "修改並提交第二輪"} <span aria-hidden="true">→</span></button>
          ${isFinal ? "" : `<button id="skip-round-two" class="button quiet" type="button">跳過第二輪，完成體驗</button>`}
        </div>
      </section>`;
    if (!isFinal) loadLeaderboard(item);
    document.querySelector("#feedback-next").addEventListener("click", async () => {
      if (isFinal) {
        state.screen = "complete";
      } else {
        const nextButton = document.querySelector("#feedback-next");
        nextButton.disabled = true;
        try {
          await apiRequest("/api/decision", { method: "POST", body: JSON.stringify({ status: "continued" }) });
        } catch (error) {
          if (!isLocalPreview()) {
            nextButton.disabled = false;
            showToast(error.message);
            return;
          }
        }
        state.round2Decision = { status: "continued", decidedAt: now(), afterRound: 1 };
        state.draft = {
          round: 2, problem: item.problemText, solution: item.solutionText, startedAt: now(),
        };
        state.screen = "compose";
      }
      saveState();
      render();
    });
    document.querySelector("#skip-round-two")?.addEventListener("click", async () => {
      const skipButton = document.querySelector("#skip-round-two");
      skipButton.disabled = true;
      try {
        await apiRequest("/api/decision", { method: "POST", body: JSON.stringify({ status: "skipped" }) });
      } catch (error) {
        if (!isLocalPreview()) {
          skipButton.disabled = false;
          showToast(error.message);
          return;
        }
      }
      state.round2Decision = { status: "skipped", decidedAt: now(), afterRound: 1 };
      state.screen = "complete";
      saveState();
      render();
    });
  }

  function renderComplete() {
    const [first, second] = state.submissions;
    const skipped = !second;
    const gain = second ? second.score - first.score : null;
    app.innerHTML = `
      <section class="screen">
        <div class="complete-hero">
          <div class="complete-icon">✓</div>
          <p class="eyebrow">Experience complete</p>
          <h2>${skipped ? "第一輪已完成！" : "兩輪挑戰完成！"}</h2>
          <p class="lead">${skipped ? "你的第一輪提交和跳過第二輪的選擇已記錄。" : "你的兩份 idea 已經以匿名編號配對記錄。"}</p>
        </div>
        ${skipped ? `
          <div class="single-result"><span>第一輪分數</span><strong>${first.score}</strong><p>你選擇了不提交第二輪。</p></div>
        ` : `
          <div class="comparison">
            <div class="compare-score"><span>第一輪</span><strong>${first.score}</strong><span>初稿分數</span></div>
            <div class="compare-arrow">→</div>
            <div class="compare-score final"><span>第二輪</span><strong>${second.score}</strong><span class="delta">${gain >= 0 ? "+" : ""}${gain} 分</span></div>
          </div>`}
        <div class="code-card"><span>你的匿名體驗編號</span><strong>${state.participant.shortCode}</strong></div>
        <div class="card"><h3>謝謝你的參與</h3><p class="lead">你的研究記錄已安全傳送；本機只保留一份恢復進度用的副本。</p>
          ${skipped ? `<button id="resume-round-two" class="button" type="button">返回填寫第二輪 <span aria-hidden="true">→</span></button>` : ""}
          <button id="view-record" class="button secondary record-button" type="button">查看我的資料記錄</button>
        </div>
      </section>`;
    document.querySelector("#view-record").addEventListener("click", openDataDialog);
    document.querySelector("#resume-round-two")?.addEventListener("click", async () => {
      const button = document.querySelector("#resume-round-two");
      button.disabled = true;
      try {
        await apiRequest("/api/decision", { method: "POST", body: JSON.stringify({ status: "continued" }) });
      } catch (error) {
        if (!isLocalPreview()) {
          button.disabled = false;
          showToast(error.message);
          return;
        }
      }
      state.round2Decision = { status: "continued", decidedAt: now(), afterRound: 1 };
      state.draft = {
        round: 2,
        problem: first.problemText,
        solution: first.solutionText,
        startedAt: now(),
      };
      state.screen = "compose";
      saveState();
      render();
    });
  }

  function render() {
    updateSessionChip();
    window.scrollTo({ top: 0, behavior: "instant" });
    const routes = {
      welcome: renderWelcome,
      profile: renderProfile,
      compose: renderCompose,
      loading: renderLoading,
      feedback: renderFeedback,
      complete: renderComplete,
    };
    (routes[state.screen] || renderWelcome)();
  }

  function exportRecord() {
    const participant = state.participant ? { ...state.participant } : null;
    if (participant) delete participant.sessionToken;
    return {
      exportedAt: now(),
      participant: participant ? { ...participant, conditionLabel: CONDITION_LABELS[participant.condition] || null } : null,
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
      <div class="record-field"><span>Problem</span><p>${escapeHtml(item.problemText)}</p></div>
      <div class="record-field"><span>Solution</span><p>${escapeHtml(item.solutionText)}</p></div>
      <div class="record-field"><span>AI feedback</span><p>${escapeHtml(item.feedback.strength)}</p><p>${escapeHtml(item.feedback.focus)}</p></div>
      <time>${formatRecordDate(item.submittedAt)}</time>
    </section>`;
  }

  function recordMarkup() {
    if (!state.participant) return `<div class="record-empty">尚未建立匿名體驗。</div>`;
    const decision = state.round2Decision?.status === "skipped" ? "已選擇跳過第二輪" : state.submissions[1] ? "已完成兩輪" : "等待第二輪決定";
    return `
      <div class="record-identity">
        <div><span>匿名編號</span><strong>${escapeHtml(state.participant.shortCode)}</strong></div>
        <div><span>參與者身份</span><strong>${escapeHtml(state.participant.role)}</strong></div>
        <div><span>目前狀態</span><strong>${decision}</strong></div>
      </div>
      <div class="record-rounds">
        ${submissionRecord(state.submissions[0])}
        ${submissionRecord(state.submissions[1])}
      </div>`;
  }

  function openDataDialog() {
    preview.innerHTML = recordMarkup();
    dialog.showModal();
  }

  document.querySelector("#data-link").addEventListener("click", openDataDialog);
  document.querySelector("#close-dialog").addEventListener("click", () => dialog.close());
  sessionChip.addEventListener("click", () => {
    navigator.clipboard?.writeText(state.participant.shortCode);
    showToast("匿名編號已複製");
  });
  render();
})();
