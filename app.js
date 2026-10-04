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
      draft: { round: 1, pitch: "", startedAt: null },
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
        if (!saved.draft?.pitch) {
          const draftParts = [saved.draft?.problem, saved.draft?.solution].filter(Boolean);
          const legacyPitch = draftParts.length === 2 && draftParts[0] === draftParts[1] ? draftParts[0] : draftParts.join("\n\n");
          saved.draft = { ...saved.draft, pitch: legacyPitch };
        }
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
          <article class="game-intro-card prize"><span>03 · The challenge</span><h3>挑戰 75 分，贏取獎品</h3><p>提交最多 250 字的 Pitch，取得 Feedback，再用第二次機會提升分數。達到 75 分後，向現場工作人員展示結果即可領獎。</p></article>
        </div>
        <div class="participation-card">
          <p class="eyebrow">How to participate</p>
          <ol class="participation-steps">
            <li><strong>寫出 Pitch</strong><span>先 identify 一個真實問題，再說明你的 solution。</span></li>
            <li><strong>查看 Feedback</strong><span>取得總分、Strength 和 Suggestions。</span></li>
            <li><strong>選擇是否修改</strong><span>你可以提交第二版，也可以跳過第二輪。</span></li>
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
          <h2>今天你以什麼身份來？</h2>
          <p class="lead">只需一題，不需要姓名或電郵。</p>
        </div>
        <div class="field">
          <div class="field-label"><span>你的身份</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">
            ${["高中生", "本科生", "研究生", "家長", "教師／教育工作者", "創業者", "業界人士", "港大校友", "其他訪客"].map((role) => `
              <label class="choice"><input type="radio" name="role" value="${role}"><span>${role}</span></label>`).join("")}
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
      <summary>查看第一輪 Feedback</summary>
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
        ${isSecond ? draftSummary() : `<div class="prompt-card">先 identify 一個真實問題：誰受影響、為什麼值得解決；再寫出你的 solution、如何運作，以及會帶來什麼改變。</div>`}
        <div class="field">
          <label class="field-label" for="pitch"><span>Your pitch</span><span class="field-hint">最多 250 字</span></label>
          <textarea id="pitch" class="pitch-textarea" maxlength="2000" placeholder="例：校園活動很多，但同學很難及時找到真正感興趣的活動。我想建立一個根據興趣推薦活動、並在截止前提醒的校園平台……">${escapeHtml(state.draft.pitch || "")}</textarea>
          <div class="counter-row"><span>先說問題，再說 solution</span><span id="pitch-count" class="count">0 / 250 字</span></div>
        </div>
        <div class="counter-row"><span>字數上限：250</span><span>內容清楚比用滿字數更重要</span></div>
        <div class="sticky-action"><button id="submit-pitch" class="button" type="button" disabled>提交第 ${round} 輪 <span aria-hidden="true">↗</span></button></div>
      </section>`;

    const pitch = document.querySelector("#pitch");
    const submit = document.querySelector("#submit-pitch");
    const update = () => {
      state.draft.pitch = pitch.value;
      const count = textLength(pitch.value);
      const countNode = document.querySelector("#pitch-count");
      countNode.textContent = `${count} / 250 字`;
      countNode.className = `count ${count > 0 && count <= 250 ? "good" : count > 250 ? "over" : ""}`;
      submit.disabled = count < 1 || count > 250;
      saveState();
    };
    pitch.addEventListener("input", update);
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
          round, pitchText: state.draft.pitch,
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
        pitchText: state.draft.pitch.trim(),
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
    app.innerHTML = `<section class="screen loading-screen"><div><div class="loader-orbit"></div><p class="eyebrow">Reviewing your pitch</p><h2>正在整理 Feedback…</h2><p class="lead">我們正在閱讀你的 Pitch，並準備簡潔、可行動的 Feedback。</p></div></section>`;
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

  function renderFeedback() {
    const item = state.submissions[state.submissions.length - 1];
    const isFinal = item.round === 2;
    app.innerHTML = `
      <section class="screen">
        ${progress(isFinal ? 4 : 3, isFinal ? "第二輪結果" : "第一輪回饋")}
        <p class="eyebrow">Feedback · Round ${item.round}</p>
        <div class="score-hero">
          <div class="score-ring" style="--score:${item.score}"><div class="score-value">${item.score}<small>/100</small></div></div>
          <div class="score-copy"><h2>${item.score >= 85 ? "很有說服力" : item.score >= 75 ? "方向清楚" : "好開始"}</h2><p>${isFinal ? "你的第二版已完成評估。" : "保留核心，再讓內容更具體。"}</p></div>
        </div>
        <div class="prize-status ${item.score >= 75 ? "is-earned" : ""}">
          <strong>${item.score >= 75 ? "🎁 你已達到獎品門檻！" : `距離獎品還差 ${75 - item.score} 分`}</strong>
          <span>${item.score >= 75 ? "向現場工作人員展示這個結果即可領獎。" : isFinal ? "挑戰完成，謝謝你把 idea 說出來。" : "參考 Feedback，第二輪還有一次提升機會。"}</span>
        </div>
        <div class="feedback-card"><span class="tag">Strength</span><p>${escapeHtml(item.feedback.strength)}</p></div>
        <div class="feedback-card"><span class="tag">Suggestions</span><p>${escapeHtml(item.feedback.focus)}</p></div>
        ${renderLeaderboard(item)}
        <div class="feedback-actions">
          <button id="feedback-next" class="button" type="button">${isFinal ? "查看兩輪結果" : "修改並提交第二輪"} <span aria-hidden="true">→</span></button>
          ${isFinal ? "" : `<button id="skip-round-two" class="button quiet" type="button">跳過第二輪，完成體驗</button>`}
        </div>
      </section>`;
    loadLeaderboard(item);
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
          round: 2, pitch: submissionPitch(item), startedAt: now(),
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
    const latest = second || first;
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
        ${renderLeaderboard(latest)}
        <div class="card"><h3>謝謝你的參與</h3><p class="lead">你的研究記錄已安全傳送；本機只保留一份恢復進度用的副本。</p>
          ${skipped ? `<button id="resume-round-two" class="button" type="button">返回填寫第二輪 <span aria-hidden="true">→</span></button>` : ""}
          <button id="view-record" class="button secondary record-button" type="button">查看我的資料記錄</button>
        </div>
      </section>`;
    loadLeaderboard(latest);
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
        pitch: submissionPitch(first),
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
      instructions: renderInstructions,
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
      <div class="record-field"><span>Pitch</span><p>${escapeHtml(submissionPitch(item))}</p></div>
      <div class="record-field"><span>Feedback</span><p><strong>Strength:</strong> ${escapeHtml(item.feedback.strength)}</p><p><strong>Suggestions:</strong> ${escapeHtml(item.feedback.focus)}</p></div>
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
