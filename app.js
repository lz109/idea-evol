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
  const consentDialog = document.querySelector("#consent-dialog");

  let toastTimer;
  let draftSaveTimer;
  let surveySaveTimer;
  let activeRecognizer = null;
  let activeMicrophoneStream = null;
  let voiceTimer = null;

  const FEEDBACK_SURVEY_KEYS = ["useful", "fair", "acceptance", "improvementWillingness", "understood"];

  function blankFeedbackSurvey() {
    return {
      answers: Object.fromEntries(FEEDBACK_SURVEY_KEYS.map((key) => [key, null])),
      destination: null,
      shownAt: null,
      completedAt: null,
      lastExitedAt: null,
    };
  }

  function blankIdeaBaselineSurvey() {
    return { ideaHistory: null, commitment: null, shownAt: null, completedAt: null };
  }

  let state = loadState();

  function blankState() {
    return {
      schemaVersion: 4,
      participant: null,
      submissions: [],
      draft: { round: 1, pitch: "", startedAt: null, editEvents: 0, submissionAttempts: 0, voiceLanguage: null },
      screen: "welcome",
      language: localStorage.getItem("pitch-language") || "zh-Hans",
      round2Decision: null,
      treatment: null,
      feedbackShownAt: null,
      ideaBaselineSurvey: blankIdeaBaselineSurvey(),
      feedbackSurvey: blankFeedbackSurvey(),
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
        if (!["zh-CN", "zh-HK", "zh-TW", "en-US"].includes(saved.draft.voiceLanguage)) saved.draft.voiceLanguage = null;
        const survey = saved.feedbackSurvey || blankFeedbackSurvey();
        survey.answers = Object.fromEntries(FEEDBACK_SURVEY_KEYS.map((key) => {
          const value = Number(survey.answers?.[key]);
          return [key, Number.isInteger(value) && value >= 1 && value <= 5 ? value : null];
        }));
        survey.destination = ["round2score", "complete"].includes(survey.destination) ? survey.destination : null;
        saved.feedbackSurvey = survey;
        const ideaSurvey = saved.ideaBaselineSurvey || blankIdeaBaselineSurvey();
        ideaSurvey.ideaHistory = ["new_today", "thought_before_private", "shared_before"].includes(ideaSurvey.ideaHistory) ? ideaSurvey.ideaHistory : null;
        const commitment = Number(ideaSurvey.commitment);
        ideaSurvey.commitment = Number.isInteger(commitment) && commitment >= 1 && commitment <= 5 ? commitment : null;
        saved.ideaBaselineSurvey = ideaSurvey;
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
  function numericScore(value) {
    const score = Number(value);
    return Number.isFinite(score) ? score : 0;
  }
  function formatScore(value) {
    return numericScore(value).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
  }
  function formatDelta(value) {
    const score = Number(value);
    if (!Number.isFinite(score)) return "—";
    return `${score >= 0 ? "+" : ""}${formatScore(score)}`;
  }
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
  function applyRound2Result(result) {
    if (!result || !state.submissions[1]) return false;
    const score = Number(result.score);
    if (!Number.isFinite(score)) return false;
    state.submissions[1].score = score;
    state.submissions[1].finalFeedback = Array.isArray(result.final_feedback) ? result.final_feedback : [];
    state.submissions[1].rubricVersion = result.rubric_version || state.submissions[1].rubricVersion;
    state.submissions[1].promptVersion = result.prompt_version || state.submissions[1].promptVersion;
    state.submissions[1].modelName = result.model_name || state.submissions[1].modelName;
    return true;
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
            <input id="consent" type="checkbox" aria-label="我已閱讀研究參與及資料私隱同意書，並自願同意參與及記錄我的回答。" />
            <span>我已閱讀 <a id="consent-details" class="consent-link" href="#research-consent" aria-haspopup="dialog">Research Participation &amp; Data Privacy Consent</a>，並自願同意參與及記錄我的回答。</span>
          </label>
          <button id="welcome-next" class="button" type="button" disabled>開始體驗 <span aria-hidden="true">→</span></button>
        </div>
      </section>`;

    const consent = document.querySelector("#consent");
    const consentDetails = document.querySelector("#consent-details");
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
    consentDetails.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      consentDialog.showModal();
    });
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
          <div class="challenge-summary-card">
            <h2>Pitch Challenge 活動指南</h2>
            <p>歡迎參加 Pitch Challenge！想像你擁有充足的資源，並可以用一年時間創業：你最想創辦什麼？請提交一個自己的創意，簡要說明你想服務的用戶、他們面對的問題，以及你的解決方案。你的目標是盡量取得更高分。提交第一版後，你會看到 Feedback，並有一次修改目前的 idea 或提交全新 idea 來提高分數的機會。流程包括一份 2 題的 idea 背景問卷，以及一份 5 題的 Feedback 問卷。</p>
            <p class="challenge-note">請盡量提交自己的原創想法。整個挑戰大約需要 5–8 分鐘。</p>
          </div>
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
          <h2>開始前，請回答兩個簡短問題</h2>
          <p class="lead">不需要姓名、年齡或職業。這些資料只用於研究分析，不影響隨機分組或評分。</p>
        </div>
        <div class="field profile-field">
          <div class="field-label"><span>你如何評價自己目前的 coding 水平？</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">
            ${[
              ["1", "1 · 完全不會"],
              ["2", "2 · 初學者"],
              ["3", "3 · 有基礎"],
              ["4", "4 · 熟練"],
              ["5", "5 · 非常精通"],
            ].map(([value, label]) => `<label class="choice"><input type="radio" name="coding-level" value="${value}"><span>${label}</span></label>`).join("")}
          </div>
        </div>
        <div class="field profile-field"><div class="field-label"><span>你是否有創業或創新項目經驗？</span><span class="field-hint">必填</span></div>
          <div class="choice-grid">${["沒有", "有一些", "有較多經驗"].map((value) => `<label class="choice"><input type="radio" name="venture-experience" value="${value}"><span>${value}</span></label>`).join("")}</div>
        </div>
        <div class="sticky-action"><button id="create-session" class="button" type="button" disabled>建立匿名體驗 <span aria-hidden="true">→</span></button></div>
      </section>`;

    const radios = [...document.querySelectorAll('.profile-field input[type="radio"]')];
    const button = document.querySelector("#create-session");
    const profileComplete = () => ["venture-experience", "coding-level"].every((name) => document.querySelector(`input[name="${name}"]:checked`));
    radios.forEach((radio) => radio.addEventListener("change", () => { button.disabled = !profileComplete(); }));
    button.addEventListener("click", async () => {
      const priorVentureExperience = document.querySelector('input[name="venture-experience"]:checked').value;
      const codingLevel = Number(document.querySelector('input[name="coding-level"]:checked').value);
      const selectedLanguage = interfaceLanguage();
      button.disabled = true;
      button.textContent = "正在建立匿名體驗…";
      try {
        const created = await apiRequest("/api/participants", {
          method: "POST",
          body: JSON.stringify({ priorVentureExperience, codingLevel, interfaceLanguage: selectedLanguage, consentedAt: now() }),
        });
        state.participant = {
          participantId: created.participant_id,
          shortCode: created.short_code,
          sessionToken: created.sessionToken,
          role: "學生", priorVentureExperience, codingLevel, consentedAt: now(), createdAt: now(), interfaceLanguage: selectedLanguage,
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

  function defaultVoiceLanguage() {
    if (interfaceLanguage() === "en") return "en-US";
    if (interfaceLanguage() === "zh-Hant") return "zh-HK";
    return "zh-CN";
  }

  function releaseMicrophone() {
    const stream = activeMicrophoneStream;
    activeMicrophoneStream = null;
    for (const track of stream?.getTracks?.() || []) {
      try { track.stop(); } catch (_) { /* track already stopped */ }
    }
  }

  function microphoneErrorMessage(error) {
    if (["NotAllowedError", "SecurityError", "PermissionDeniedError"].includes(error?.name)) {
      return "需要允許麥克風權限才能使用語音輸入。請在瀏覽器網站設定中允許麥克風。";
    }
    if (["NotFoundError", "DevicesNotFoundError"].includes(error?.name)) {
      return "找不到可用的麥克風。請連接或啟用麥克風後再試。";
    }
    if (["NotReadableError", "TrackStartError", "AbortError"].includes(error?.name)) {
      return "無法讀取麥克風。請關閉正在使用麥克風的其他程式，並在瀏覽器中選擇正確的輸入裝置。";
    }
    return "無法開始錄音。請檢查瀏覽器的麥克風權限和輸入裝置。";
  }

  function isMicrophoneFailure(error) {
    const knownNames = [
      "NotAllowedError", "SecurityError", "PermissionDeniedError", "NotFoundError",
      "DevicesNotFoundError", "NotReadableError", "TrackStartError", "AbortError",
    ];
    const detail = `${error?.name || ""} ${error?.message || error || ""}`;
    return knownNames.includes(error?.name) || /(microphone|audio\s*device|audiocontext|webaudio|media.?stream|track)/i.test(detail);
  }

  function renderCompose() {
    const round = state.draft.round;
    const isSecond = round === 2;
    const isNewIdea = isSecond && state.draft.mode === "new";
    app.innerHTML = `
      <section class="screen">
        ${progress(isSecond ? 4 : 2, isSecond ? "最終版本" : "Version 0 · 初稿")}
        <div class="composer-head">
          <p class="eyebrow">${isNewIdea ? "New idea · Version 1" : isSecond ? "Revision · Version 1" : "First draft · Version 0"}</p>
          <h2>${isNewIdea ? "提交一個全新的 idea" : isSecond ? "修改你的 idea" : "你的 idea 是什麼？"}</h2>
          <p class="lead">${isNewIdea ? "第一版已預先填入。如要提交全新的 idea，請直接替換原有內容，然後提交最終版本。" : isSecond ? "第一版已預先填入。根據你剛才看到的 Feedback 修改，然後提交最終版本。" : "想像你擁有充足的資源，並可以用一年時間創業。你最想創辦什麼？描述你注意到的問題和可能的解決方案，最多 500 字。"}</p>
        </div>
        ${isSecond && !isNewIdea ? draftSummary() : ""}
        <div class="writing-guide" aria-label="寫作提示">
          <p class="eyebrow">寫作提示</p>
          <ul>
            <li><strong>用戶：</strong>誰會使用你的方案，或從中受益？</li>
            <li><strong>痛點：</strong>他們遇到了什麼具體問題，為什麼值得解決？</li>
            <li><strong>解決方案：</strong>你的想法將如何解決這個問題？</li>
            <li><strong>價值創造：</strong>你的方案會帶來什麼改善或價值？</li>
          </ul>
        </div>
        <div class="field">
          <label class="field-label" for="pitch"><span>Your idea</span><span class="field-hint">最多 500 字</span></label>
          <textarea id="pitch" class="pitch-textarea" maxlength="10000">${escapeHtml(state.draft.pitch || "")}</textarea>
          <div class="voice-input-card">
            <div class="voice-input-head">
              <div><strong>語音輸入</strong><span>錄音轉成文字後仍可修改；活動現場建議使用設備內建麥克風。</span></div>
              <label>錄音語言
                <select id="voice-language">
                  <option value="zh-CN">普通話</option>
                  <option value="zh-HK">粵語</option>
                  <option value="zh-TW">國語（繁體）</option>
                  <option value="en-US">English</option>
                </select>
              </label>
            </div>
            <button id="voice-record" class="voice-record-button" type="button"><span aria-hidden="true">●</span> 開始語音輸入</button>
            <p id="voice-status" class="voice-status" aria-live="polite">最長錄音 90 秒；轉寫內容不會自動提交。</p>
          </div>
          <div class="counter-row counter-row-end"><span id="pitch-count" class="count">0 / 500 字</span></div>
        </div>
        <div class="sticky-action"><button id="submit-pitch" class="button" type="button" disabled>${isSecond ? "提交最終版本" : "提交 Version 0"} <span aria-hidden="true">↗</span></button></div>
      </section>`;

    const pitch = document.querySelector("#pitch");
    const submit = document.querySelector("#submit-pitch");
    const voiceButton = document.querySelector("#voice-record");
    const voiceStatus = document.querySelector("#voice-status");
    const voiceLanguage = document.querySelector("#voice-language");
    let voiceBusy = false;
    let voiceFinalizing = false;
    let insertionPoint = pitch.selectionStart || pitch.value.length;
    let recordingStartedAt = 0;
    let recordingCounter = null;
    let baseBefore = "";
    let baseAfter = "";
    let finalTranscript = "";
    voiceLanguage.value = state.draft.voiceLanguage || defaultVoiceLanguage();
    state.draft.voiceLanguage = voiceLanguage.value;
    const update = ({ persist = true } = {}) => {
      state.draft.pitch = pitch.value;
      const count = textLength(pitch.value);
      const countNode = document.querySelector("#pitch-count");
      countNode.textContent = `${count} / 500 字`;
      countNode.className = `count ${count > 0 && count <= 500 ? "good" : count > 500 ? "over" : ""}`;
      submit.disabled = voiceBusy || count < 1 || count > 500;
      if (persist) saveState();
    };
    const edited = () => {
      state.draft.editEvents += 1; update();
      clearTimeout(draftSaveTimer);
      draftSaveTimer = setTimeout(() => track(isSecond ? "idea_v1_saved" : "idea_v0_saved", { editEvents: state.draft.editEvents }), 900);
    };
    const setVoiceStatus = (message) => { voiceStatus.textContent = message; };
    const livePitch = (interim = "") => {
      const transcript = [finalTranscript, interim].filter(Boolean).join(" ").trim();
      const separatorBefore = baseBefore && transcript && !/\s$/.test(baseBefore) ? " " : "";
      const separatorAfter = baseAfter && transcript && !/^\s/.test(baseAfter) ? " " : "";
      pitch.value = `${baseBefore}${separatorBefore}${transcript}${separatorAfter}${baseAfter}`;
      update({ persist: !interim });
    };
    const finishVoiceInteraction = (message, isError = false) => {
      if (voiceFinalizing) return;
      voiceFinalizing = true;
      voiceBusy = false;
      clearInterval(recordingCounter);
      clearTimeout(voiceTimer);
      pitch.readOnly = false;
      pitch.classList.remove("is-listening");
      voiceButton.disabled = false;
      voiceButton.classList.remove("is-recording");
      voiceButton.innerHTML = '<span aria-hidden="true">●</span> 開始語音輸入';
      voiceLanguage.disabled = false;
      const recognizer = activeRecognizer;
      activeRecognizer = null;
      try { recognizer?.close(); } catch (_) { /* already closed */ }
      releaseMicrophone();
      livePitch("");
      if (finalTranscript) state.draft.editEvents += 1;
      update();
      setVoiceStatus(message);
      const durationSeconds = recordingStartedAt ? Math.max(0, Math.round((Date.now() - recordingStartedAt) / 1000)) : 0;
      track(isError ? "voice_transcription_failed" : "voice_transcription_completed", {
        languageCode: voiceLanguage.value,
        durationSeconds,
        characterCount: finalTranscript.length,
      });
      if (isError) showToast(message);
      pitch.focus();
    };
    const stopRecognition = () => {
      if (!activeRecognizer || voiceFinalizing) return;
      voiceButton.disabled = true;
      voiceButton.textContent = "正在完成轉寫…";
      setVoiceStatus("正在完成最後一段文字…");
      activeRecognizer.stopContinuousRecognitionAsync(
        () => finishVoiceInteraction(finalTranscript ? "已轉成文字。請檢查並修改後再提交。" : "沒有辨識到語音，請靠近麥克風再試一次。", !finalTranscript),
        () => finishVoiceInteraction("無法完成轉寫，已保留目前辨識到的文字。", true),
      );
    };
    voiceLanguage.addEventListener("change", () => {
      state.draft.voiceLanguage = voiceLanguage.value;
      saveState();
    });
    voiceButton.addEventListener("click", async () => {
      if (activeRecognizer) {
        stopRecognition();
        return;
      }
      if (!window.SpeechSDK || !navigator.mediaDevices?.getUserMedia) {
        showToast("此瀏覽器暫不支援錄音，請使用文字輸入或更新瀏覽器。");
        return;
      }
      try {
        insertionPoint = pitch.selectionStart ?? pitch.value.length;
        voiceBusy = true;
        voiceFinalizing = false;
        recordingStartedAt = 0;
        finalTranscript = "";
        baseBefore = pitch.value.slice(0, insertionPoint);
        baseAfter = pitch.value.slice(insertionPoint);
        voiceLanguage.disabled = true;
        voiceButton.disabled = true;
        voiceButton.textContent = "正在連接語音服務…";
        setVoiceStatus("正在取得麥克風權限…");
        update();

        const microphoneStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
        const microphoneTrack = microphoneStream.getAudioTracks()[0];
        if (!microphoneTrack || microphoneTrack.readyState !== "live") {
          for (const track of microphoneStream.getTracks()) track.stop();
          const microphoneError = new Error("No live microphone track");
          microphoneError.name = "NotReadableError";
          throw microphoneError;
        }
        activeMicrophoneStream = microphoneStream;
        microphoneTrack.addEventListener("ended", () => {
          if (!voiceFinalizing) finishVoiceInteraction("麥克風已中斷。請檢查輸入裝置後再試。", true);
        }, { once: true });
        setVoiceStatus("麥克風已連接，正在連接即時轉寫服務…");

        const authorization = await apiRequest("/api/speech-token", {
          method: "POST",
          timeoutMs: 20_000,
          timeoutMessage: "連接語音服務逾時，請重新嘗試。",
          body: JSON.stringify({}),
        });
        const speechConfig = SpeechSDK.SpeechConfig.fromAuthorizationToken(authorization.token, authorization.region);
        speechConfig.speechRecognitionLanguage = voiceLanguage.value;
        speechConfig.setProperty(SpeechSDK.PropertyId.SpeechServiceConnection_InitialSilenceTimeoutMs, "10000");
        speechConfig.setProperty(SpeechSDK.PropertyId.SpeechServiceConnection_EndSilenceTimeoutMs, "1200");
        const audioConfig = SpeechSDK.AudioConfig.fromStreamInput(microphoneStream);
        const recognizer = new SpeechSDK.SpeechRecognizer(speechConfig, audioConfig);
        activeRecognizer = recognizer;

        recognizer.recognizing = (_, event) => {
          if (event.result?.text) livePitch(event.result.text);
        };
        recognizer.recognized = (_, event) => {
          if (event.result?.reason === SpeechSDK.ResultReason.RecognizedSpeech && event.result.text) {
            finalTranscript = [finalTranscript, event.result.text].filter(Boolean).join(" ").trim();
            livePitch("");
          }
        };
        recognizer.canceled = (_, event) => {
          const detail = event?.errorDetails ? String(event.errorDetails).slice(0, 160) : "";
          console.warn("Azure speech recognition canceled", detail);
          finishVoiceInteraction("即時轉寫已中止，已保留目前辨識到的文字。", true);
        };
        recognizer.sessionStopped = () => {
          if (!voiceFinalizing) finishVoiceInteraction(finalTranscript ? "已轉成文字。請檢查並修改後再提交。" : "沒有辨識到語音，請靠近麥克風再試一次。", !finalTranscript);
        };

        recognizer.startContinuousRecognitionAsync(() => {
          recordingStartedAt = Date.now();
          pitch.readOnly = true;
          pitch.classList.add("is-listening");
          voiceButton.disabled = false;
          voiceButton.classList.add("is-recording");
          voiceButton.innerHTML = '<span aria-hidden="true">■</span> 停止語音輸入';
          let elapsed = 0;
          setVoiceStatus("正在即時轉寫 00:00 · 說出的文字會顯示在輸入框");
          recordingCounter = setInterval(() => {
            elapsed += 1;
            setVoiceStatus(`正在即時轉寫 ${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")} · 說出的文字會顯示在輸入框`);
          }, 1_000);
          track("voice_transcription_started", { languageCode: voiceLanguage.value });
          voiceTimer = setTimeout(stopRecognition, 90_000);
        }, (error) => {
          console.warn("Unable to start Azure speech recognition", error);
          finishVoiceInteraction("無法開始即時轉寫，請重新嘗試或使用文字輸入。", true);
        });
      } catch (error) {
        console.warn("Unable to initialize microphone", error?.name || "UnknownError", error?.message || error);
        const message = isMicrophoneFailure(error)
          ? microphoneErrorMessage(error)
          : (error?.message || "無法連接即時轉寫服務，請稍後再試。");
        finishVoiceInteraction(message, true);
      }
    });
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
        score: serverResult.score == null ? null : numericScore(serverResult.score),
        neutralSummary: serverResult.neutral_summary,
        finalFeedback: Array.isArray(serverResult.final_feedback) ? serverResult.final_feedback : [],
        rubricVersion: serverResult.rubric_version || "dean-2006-context-adapted-four-dimension-v1",
        promptVersion: serverResult.prompt_version || "dean-four-dimension-score-v1",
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
        state.screen = "ideaSurvey";
      } else {
        beginFeedbackSurvey("round2score");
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

  function renderTreatment() {
    const treatment = state.treatment;
    const item = state.submissions[0];
    if (!state.feedbackShownAt) {
      state.feedbackShownAt = now();
      saveState();
    }
    app.innerHTML = `<section class="screen">
      ${progress(3, "Round 1 結果")}
      <p class="eyebrow">Score + Feedback · Round 1</p>
      <div class="score-hero score-only"><div class="score-ring" style="--score:${numericScore(item.score)}"><div class="score-value">${formatScore(item.score)}<small>/100</small></div></div><div class="score-copy round-one-score-copy"><p>Round 1 分數</p><p>查看 Feedback 後，你有一次提高分數的機會。</p></div></div>
      <div class="feedback-card neutral-feedback"><span class="tag">我們理解到的內容</span><p>${escapeHtml(treatment.neutral_summary)}</p></div>
      <div class="feedback-card treatment-feedback"><span class="tag">${escapeHtml(feedbackHeading(treatment.feedback_heading))}</span><ol>${(treatment.displayed_feedback || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol></div>
      <div class="revision-question"><h3>接下來，你想如何繼續？</h3><p>你可以根據 Feedback 改進目前的 idea，也可以從頭提交一個全新的 idea。</p></div>
      <div class="decision-options">
        <button id="revise-idea" class="decision-option" type="button"><strong>修改目前的 idea</strong><span>帶入第一版內容，在原有基礎上修改。</span></button>
        <button id="new-idea" class="decision-option" type="button"><strong>提交全新的 idea</strong><span>第一版會先帶入，你可以全部替換成另一個想法。</span></button>
        <button id="keep-idea" class="decision-option" type="button"><strong>保留目前的 idea</strong><span>不提交第二版，以目前版本完成挑戰。</span></button>
      </div>
    </section>`;
    track("feedback_rendered");
    track("score_viewed", { score: item.score });
    const decide = async (mode) => {
      document.querySelectorAll(".decision-options button").forEach((button) => { button.disabled = true; });
      const decisionLatencyMs = Math.max(0, new Date() - new Date(state.feedbackShownAt));
      try { await apiRequest("/api/decision", { method: "POST", body: JSON.stringify({ status: mode, decisionLatencyMs }) }); }
      catch (error) { if (!isLocalPreview()) { document.querySelectorAll(".decision-options button").forEach((button) => { button.disabled = false; }); showToast(error.message); return; } }
      state.round2Decision = { status: mode, decidedAt: now(), decisionLatencyMs };
      track("feedback_view_duration", { milliseconds: decisionLatencyMs });
      track(mode === "revised" ? "revision_selected" : mode === "new" ? "new_idea_selected" : "keep_selected", { decisionLatencyMs });
      if (mode !== "kept") {
        const first = state.submissions[0];
        state.draft = { round: 2, mode, pitch: submissionPitch(first), startedAt: now(), editEvents: 0, submissionAttempts: 0 };
        state.screen = "compose"; track("idea_v1_started", { mode });
      } else { beginFeedbackSurvey("complete"); }
      saveState(); render();
    };
    document.querySelector("#revise-idea").addEventListener("click", () => decide("revised"));
    document.querySelector("#new-idea").addEventListener("click", () => decide("new"));
    document.querySelector("#keep-idea").addEventListener("click", () => decide("kept"));
  }

  function renderIdeaBaselineSurvey() {
    const survey = state.ideaBaselineSurvey || blankIdeaBaselineSurvey();
    state.ideaBaselineSurvey = survey;
    const historyOptions = [
      ["new_today", "這是我今天第一次想到的全新 idea"],
      ["thought_before_private", "我以前想過，但還沒有跟別人講過"],
      ["shared_before", "我以前想過，也曾經跟別人講過"],
    ];
    const commitmentScale = ["完全不願意", "不太願意", "不確定", "願意", "非常願意"];
    app.innerHTML = `
      <section class="screen survey-screen">
        ${progress(3, "關於你的 idea")}
        <div class="composer-head">
          <p class="eyebrow">Before Feedback</p>
          <h2>請告訴我們這個 idea 的背景</h2>
          <p class="lead">請根據你剛才提交的第一版 idea 回答。完成後才會顯示分數和 Feedback。</p>
        </div>
        <form id="idea-baseline-survey-form" novalidate>
          <div class="survey-questions">
            <fieldset class="survey-question" data-idea-question="ideaHistory">
              <legend><span>1</span>在今天之前，這個 idea 的狀態最接近哪一種？</legend>
              <div class="survey-choice-list">
                ${historyOptions.map(([value, label]) => `<label><input type="radio" name="ideaHistory" value="${value}" ${survey.ideaHistory === value ? "checked" : ""}><span>${label}</span></label>`).join("")}
              </div>
              <p class="survey-error" role="alert">請回答此問題以繼續。</p>
            </fieldset>
            <fieldset class="survey-question" data-idea-question="commitment">
              <legend><span>2</span>如果你有足夠的時間、資金和支持，你願意在未來一年真正推進這個 idea 嗎？</legend>
              <div class="survey-scale-key" aria-label="1 至 5 分選項說明">
                ${commitmentScale.map((label, index) => `<span><strong>${index + 1}</strong>${label}</span>`).join("")}
              </div>
              <div class="likert-options">
                ${commitmentScale.map((label, index) => {
                  const value = index + 1;
                  return `<label><input type="radio" name="commitment" value="${value}" ${survey.commitment === value ? "checked" : ""}><span aria-hidden="true">${value}</span><span class="sr-only">${label}</span></label>`;
                }).join("")}
              </div>
              <p class="survey-error" role="alert">請回答此問題以繼續。</p>
            </fieldset>
          </div>
          <div class="sticky-action"><button id="idea-survey-continue" class="button" type="submit" disabled>查看分數與 Feedback <span aria-hidden="true">→</span></button></div>
        </form>
      </section>`;

    if (!survey.shownAt) {
      survey.shownAt = now();
      saveState();
      apiRequest("/api/idea-survey", { method: "POST", body: JSON.stringify({ action: "shown" }), timeoutMs: 12_000 }).catch(() => {});
      track("idea_baseline_survey_shown");
    }

    const form = document.querySelector("#idea-baseline-survey-form");
    const continueButton = document.querySelector("#idea-survey-continue");
    const updateValidation = (showMissing = false) => {
      const complete = Boolean(survey.ideaHistory) && survey.commitment !== null;
      continueButton.disabled = !complete;
      [["ideaHistory", survey.ideaHistory], ["commitment", survey.commitment]].forEach(([key, value]) => {
        const fieldset = form.querySelector(`[data-idea-question="${key}"]`);
        fieldset.classList.toggle("is-missing", showMissing && (value === null || value === ""));
        fieldset.querySelector(".survey-error").classList.toggle("show", showMissing && (value === null || value === ""));
      });
      return complete;
    };
    updateValidation(Boolean(survey.ideaHistory) || survey.commitment !== null);

    form.addEventListener("change", (event) => {
      if (event.target.name === "ideaHistory") survey.ideaHistory = event.target.value;
      if (event.target.name === "commitment") survey.commitment = Number(event.target.value);
      saveState();
      updateValidation(true);
    });

    apiRequest("/api/idea-survey", { method: "GET", timeoutMs: 12_000 }).then((remote) => {
      if (!survey.ideaHistory && ["new_today", "thought_before_private", "shared_before"].includes(remote?.idea_history)) {
        survey.ideaHistory = remote.idea_history;
        const input = form.querySelector(`input[name="ideaHistory"][value="${remote.idea_history}"]`);
        if (input) input.checked = true;
      }
      const remoteCommitment = Number(remote?.commitment);
      if (survey.commitment === null && Number.isInteger(remoteCommitment) && remoteCommitment >= 1 && remoteCommitment <= 5) {
        survey.commitment = remoteCommitment;
        const input = form.querySelector(`input[name="commitment"][value="${remoteCommitment}"]`);
        if (input) input.checked = true;
      }
      if (remote?.completed_at) survey.completedAt = remote.completed_at;
      saveState();
      updateValidation(Boolean(survey.ideaHistory) || survey.commitment !== null);
      if (remote?.survey_status === "completed") {
        state.screen = "treatment";
        saveState();
        render();
      }
    }).catch(() => {});

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!updateValidation(true)) return;
      continueButton.disabled = true;
      continueButton.textContent = "正在儲存…";
      form.querySelectorAll("input").forEach((input) => { input.disabled = true; });
      try {
        await apiRequest("/api/idea-survey", {
          method: "POST",
          body: JSON.stringify({ action: "complete", ideaHistory: survey.ideaHistory, commitment: survey.commitment }),
          timeoutMs: 20_000,
          timeoutMessage: "問卷儲存等候時間過長，請再試一次。",
        });
        survey.completedAt = now();
        state.screen = "treatment";
        saveState();
        track("idea_baseline_survey_completed", { ideaHistory: survey.ideaHistory, commitment: survey.commitment });
        render();
      } catch (error) {
        form.querySelectorAll("input").forEach((input) => { input.disabled = false; });
        continueButton.innerHTML = `查看分數與 Feedback <span aria-hidden="true">→</span>`;
        updateValidation(true);
        showToast(error.message);
      }
    });
  }

  function beginFeedbackSurvey(destination) {
    if (!state.feedbackSurvey) state.feedbackSurvey = blankFeedbackSurvey();
    state.feedbackSurvey.destination = destination;
    state.screen = "feedbackSurvey";
  }

  function surveyAnswersPayload() {
    return Object.fromEntries(FEEDBACK_SURVEY_KEYS.map((key) => [key, state.feedbackSurvey?.answers?.[key] ?? null]));
  }

  function saveFeedbackSurvey(action, keepalive = false) {
    return apiRequest("/api/survey", {
      method: "POST",
      body: JSON.stringify({ action, answers: surveyAnswersPayload() }),
      keepalive,
      timeoutMs: keepalive ? 8_000 : 20_000,
      timeoutMessage: "問卷儲存等候時間過長，請再試一次。",
    });
  }

  function renderFeedbackSurvey() {
    const survey = state.feedbackSurvey || blankFeedbackSurvey();
    state.feedbackSurvey = survey;
    const questions = [
      ["useful", "這些 Feedback 對我有幫助。"],
      ["fair", "這些 Feedback 是公平的。"],
      ["acceptance", "我接受這些 Feedback。"],
      ["improvementWillingness", "我願意進一步改進我的 idea。"],
      ["understood", "我理解了 Feedback 的主要內容。"],
    ];
    const scale = ["非常不同意", "不同意", "既不同意也不反對", "同意", "非常同意"];
    const hasPartialAnswers = FEEDBACK_SURVEY_KEYS.some((key) => survey.answers[key] !== null);
    app.innerHTML = `
      <section class="screen survey-screen">
        ${progress(5, "Feedback perception 問卷")}
        <div class="composer-head">
          <p class="eyebrow">Feedback survey</p>
          <h2>請評價你收到的 Feedback</h2>
          <p class="lead">請評價你在第一輪後收到的書面 AI Feedback，而不是你的數字分數。</p>
        </div>
        <div class="survey-scale-key" aria-label="1 至 5 分選項說明">
          ${scale.map((label, index) => `<span><strong>${index + 1}</strong>${label}</span>`).join("")}
        </div>
        <form id="feedback-survey-form" novalidate>
          <div class="survey-questions">
            ${questions.map(([key, question], questionIndex) => `
              <fieldset class="survey-question" data-survey-question="${key}">
                <legend><span>${questionIndex + 1}</span>${question}</legend>
                <div class="likert-options">
                  ${scale.map((label, index) => {
                    const value = index + 1;
                    return `<label><input type="radio" name="${key}" value="${value}" ${survey.answers[key] === value ? "checked" : ""}><span aria-hidden="true">${value}</span><span class="sr-only">${label}</span></label>`;
                  }).join("")}
                </div>
                <p class="survey-error ${hasPartialAnswers && survey.answers[key] === null ? "show" : ""}" role="alert">請回答此問題以繼續。</p>
              </fieldset>`).join("")}
          </div>
          <div class="sticky-action"><button id="survey-continue" class="button" type="submit" disabled>繼續 <span aria-hidden="true">→</span></button></div>
        </form>
      </section>`;

    if (!survey.shownAt) survey.shownAt = now();
    saveState();
    saveFeedbackSurvey("shown").catch(() => {});

    const form = document.querySelector("#feedback-survey-form");
    const continueButton = document.querySelector("#survey-continue");
    const updateValidation = (showMissing) => {
      const complete = FEEDBACK_SURVEY_KEYS.every((key) => survey.answers[key] !== null);
      continueButton.disabled = !complete;
      FEEDBACK_SURVEY_KEYS.forEach((key) => {
        const fieldset = form.querySelector(`[data-survey-question="${key}"]`);
        fieldset.classList.toggle("is-missing", showMissing && survey.answers[key] === null);
        fieldset.querySelector(".survey-error").classList.toggle("show", showMissing && survey.answers[key] === null);
      });
      return complete;
    };
    updateValidation(hasPartialAnswers);

    form.addEventListener("change", (event) => {
      const key = event.target.name;
      if (!FEEDBACK_SURVEY_KEYS.includes(key)) return;
      survey.answers[key] = Number(event.target.value);
      saveState();
      updateValidation(true);
      clearTimeout(surveySaveTimer);
      surveySaveTimer = setTimeout(() => saveFeedbackSurvey("save").catch(() => {}), 250);
    });

    apiRequest("/api/survey", { method: "GET", timeoutMs: 12_000 }).then((remote) => {
      const remoteKeys = {
        useful: "useful",
        fair: "fair",
        acceptance: "acceptance",
        improvementWillingness: "improvement_willingness",
        understood: "understood",
      };
      FEEDBACK_SURVEY_KEYS.forEach((key) => {
        const value = Number(remote?.[remoteKeys[key]]);
        if (survey.answers[key] === null && Number.isInteger(value) && value >= 1 && value <= 5) {
          survey.answers[key] = value;
          const input = form.querySelector(`input[name="${key}"][value="${value}"]`);
          if (input) input.checked = true;
        }
      });
      if (remote?.shown_at && !survey.shownAt) survey.shownAt = remote.shown_at;
      if (remote?.completed_at) survey.completedAt = remote.completed_at;
      applyRound2Result(remote?.round2Result);
      saveState();
      const hasAnswers = FEEDBACK_SURVEY_KEYS.some((key) => survey.answers[key] !== null);
      updateValidation(hasAnswers);
      if (remote?.survey_status === "completed" && FEEDBACK_SURVEY_KEYS.every((key) => survey.answers[key] !== null)) {
        state.screen = survey.destination === "round2score" ? "round2score" : "complete";
        saveState();
        render();
      }
    }).catch(() => {});

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!updateValidation(true)) return;
      continueButton.disabled = true;
      continueButton.textContent = "正在儲存…";
      form.querySelectorAll("input").forEach((input) => { input.disabled = true; });
      try {
        const savedSurvey = await saveFeedbackSurvey("complete");
        if (survey.destination === "round2score" && !applyRound2Result(savedSurvey?.round2Result)) {
          throw new Error("第二輪結果暫時無法讀取，請再試一次。");
        }
        survey.completedAt = now();
        const destination = survey.destination === "round2score" ? "round2score" : "complete";
        state.screen = destination;
        saveState();
        if (destination === "complete") track("experiment_completed");
        render();
      } catch (error) {
        form.querySelectorAll("input").forEach((input) => { input.disabled = false; });
        continueButton.innerHTML = `繼續 <span aria-hidden="true">→</span>`;
        updateValidation(true);
        showToast(error.message);
      }
    });
  }

  function renderRound2Score() {
    const [first, second] = state.submissions;
    const gain = numericScore(second.score) - numericScore(first.score);
    const isNewIdea = state.round2Decision?.status === "new";
    app.innerHTML = `<section class="screen">
      ${progress(5, "Round 2 結果")}
      <p class="eyebrow">Final score · Round 2</p><h2>你的最終分數</h2>
      <div class="score-hero score-only"><div class="score-ring" style="--score:${numericScore(second.score)}"><div class="score-value">${formatScore(second.score)}<small>/100</small></div></div><div class="score-copy"><p>Round 2 分數</p><p><span>${isNewIdea ? "與 Round 1 idea 相比" : "相較 Round 1"}</span>：<span>${formatDelta(gain)} 分</span></p></div></div>
      <div class="feedback-card treatment-feedback final-feedback"><span class="tag">${isNewIdea ? "全新 idea 的 Feedback" : "修改後 idea 的 Feedback"}</span><ol>${(second.finalFeedback || []).map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ol></div>
      <div class="sticky-action"><button id="finish-experience" class="button" type="button">完成體驗 <span aria-hidden="true">→</span></button></div>
    </section>`;
    document.querySelector("#finish-experience").addEventListener("click", () => {
      state.screen = "complete"; saveState(); track("experiment_completed"); render();
    });
  }

  function renderComplete() {
    const [first, second] = state.submissions;
    const kept = !second;
    const gain = second ? numericScore(second.score) - numericScore(first.score) : null;
    app.innerHTML = `
      <section class="screen">
        <div class="complete-hero">
          <div class="complete-icon">✓</div>
          <p class="eyebrow">Experience complete</p>
          <h2>體驗已完成！</h2>
          <p class="lead">${kept ? "你保留了 Version 0；它已儲存為最終版本。" : state.round2Decision?.status === "new" ? "你的 Version 0 和全新 idea 已經以匿名編號配對記錄。" : "你的 Version 0 和 Version 1 已經以匿名編號配對記錄。"}</p>
        </div>
        <section class="submitted-ideas-card">
          <h3>你提交的 idea</h3>
          <article class="submitted-idea">
            <span>Version 0</span>
            <p>${escapeHtml(submissionPitch(first))}</p>
          </article>
          ${second ? `<article class="submitted-idea">
            <span>${state.round2Decision?.status === "new" ? "Version 1 · 全新 idea" : "Version 1 · 修改版"}</span>
            <p>${escapeHtml(submissionPitch(second))}</p>
          </article>` : ""}
        </section>
        ${kept ? `
          <div class="single-result"><span>最終分數</span><strong>${formatScore(first.score)}</strong><p>最終版本：Version 0</p></div>
        ` : `
          <div class="comparison">
            <div class="compare-score"><span>第一輪</span><strong>${formatScore(first.score)}</strong><span>初稿分數</span></div>
            <div class="compare-arrow">→</div>
            <div class="compare-score final"><span>第二輪</span><strong>${formatScore(second.score)}</strong><span class="delta">${formatDelta(gain)} 分</span></div>
          </div>`}
        <div class="code-card"><span>你的匿名體驗編號</span><strong>${state.participant.shortCode}</strong></div>
        <div class="card"><h3>謝謝你的參與</h3><p class="lead">你的研究記錄已安全傳送；本機只保留一份恢復進度用的副本。</p>
          <button id="view-record" class="button secondary record-button" type="button">查看我的資料記錄</button>
        </div>
      </section>`;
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
      ideaSurvey: renderIdeaBaselineSurvey,
      treatment: renderTreatment,
      feedbackSurvey: renderFeedbackSurvey,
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
      ideaBaselineSurvey: state.ideaBaselineSurvey,
      feedbackSurvey: state.feedbackSurvey,
      interfaceLanguage: interfaceLanguage(),
    };
  }

  function formatRecordDate(value) {
    if (!value) return "—";
    return new Date(value).toLocaleString(interfaceLanguage());
  }

  function submissionRecord(item) {
    if (!item) return `<section class="record-round is-empty"><h3>尚未提交</h3></section>`;
    const round1Hidden = item.round === 1 && !state.ideaBaselineSurvey?.completedAt;
    const round2Hidden = item.round === 2 && !state.feedbackSurvey?.completedAt;
    const scoreHidden = round1Hidden || round2Hidden;
    return `<section class="record-round">
      <div class="record-round-head"><h3>第 ${item.round} 輪</h3><strong class="${scoreHidden ? "score-pending" : ""}">${scoreHidden ? "問卷完成後顯示" : `${formatScore(item.score)}<small>/100</small>`}</strong></div>
      <div class="record-field"><span>Pitch</span><p>${escapeHtml(submissionPitch(item))}</p></div>
      ${item.round === 1 && !round1Hidden && state.treatment ? `<div class="record-field"><span>我們理解到的內容</span><p>${escapeHtml(state.treatment.neutral_summary)}</p></div><div class="record-field"><span>${escapeHtml(feedbackHeading(state.treatment.feedback_heading))}</span><ol>${(state.treatment.displayed_feedback || []).map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ol></div>` : ""}
      ${item.round === 2 && !round2Hidden && item.finalFeedback?.length ? `<div class="record-field"><span>${state.round2Decision?.status === "new" ? "全新 idea 的 Feedback" : "修改後 idea 的 Feedback"}</span><ol>${item.finalFeedback.map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ol></div>` : ""}
      <time>${formatRecordDate(item.submittedAt)}</time>
    </section>`;
  }

  function recordMarkup() {
    if (!state.participant) return `<div class="record-empty">尚未建立匿名體驗。</div>`;
    const decision = state.round2Decision?.status === "kept" ? "已保留 Version 0" : state.round2Decision?.status === "new" && state.submissions[1] ? "已提交全新 idea" : state.submissions[1] ? "已提交 Version 1" : "等待修改決定";
    const emailForm = state.screen === "complete" ? `
      <section class="email-record-card">
        <h3>接收未來活動資訊</h3>
        <p>填寫電郵並點擊下方按鈕，即表示你同意 HKU I-School 使用該電郵向你傳送未來活動和項目資訊。你可以不填寫，且不會影響本次體驗。</p>
        <label class="email-field" for="record-email">
          <span>電郵地址</span>
          <input id="record-email" type="email" maxlength="254" inputmode="email" autocomplete="email" placeholder="name@example.com" required>
        </label>
        <button class="button email-record-button" id="save-contact-email" type="button">儲存電郵並接收未來活動資訊</button>
        <p class="email-record-status" id="email-record-status" role="status" aria-live="polite"></p>
      </section>` : "";
    const survey = state.feedbackSurvey || blankFeedbackSurvey();
    const surveyLabels = {
      useful: "The feedback was useful.",
      fair: "The feedback was fair.",
      acceptance: "I accept this feedback.",
      improvementWillingness: "I am willing to improve my idea further.",
      understood: "I understood the main points of the feedback.",
    };
    const surveyRecord = survey.shownAt ? `
      <details class="record-survey">
        <summary>Feedback perception 問卷</summary>
        <ol>${FEEDBACK_SURVEY_KEYS.map((key) => `<li><span>${surveyLabels[key]}</span><strong>${survey.answers[key] ?? "—"}/5</strong></li>`).join("")}</ol>
        <p>${survey.completedAt ? `已完成：${formatRecordDate(survey.completedAt)}` : survey.lastExitedAt ? `未完成；最後退出：${formatRecordDate(survey.lastExitedAt)}` : "尚未完成"}</p>
      </details>` : "";
    const ideaSurvey = state.ideaBaselineSurvey || blankIdeaBaselineSurvey();
    const ideaHistoryLabels = {
      new_today: "今天第一次想到",
      thought_before_private: "以前想過，未向別人分享",
      shared_before: "以前想過，也向別人分享過",
    };
    const ideaSurveyRecord = ideaSurvey.shownAt ? `
      <details class="record-survey">
        <summary>Idea 背景與初始 commitment</summary>
        <ol>
          <li><span>Idea 經歷</span><strong>${escapeHtml(ideaHistoryLabels[ideaSurvey.ideaHistory] || "—")}</strong></li>
          <li><span>資源充足時的推進意願</span><strong>${ideaSurvey.commitment ?? "—"}/5</strong></li>
        </ol>
        <p>${ideaSurvey.completedAt ? `已完成：${formatRecordDate(ideaSurvey.completedAt)}` : "尚未完成"}</p>
      </details>` : "";
    return `
      <div class="record-identity">
        <div><span>匿名編號</span><strong>${escapeHtml(state.participant.shortCode)}</strong></div>
        <div><span>Coding 水平</span><strong>${escapeHtml(state.participant.codingLevel ? `${state.participant.codingLevel}/5` : "—")}</strong></div>
        <div><span>創業經驗</span><strong>${escapeHtml(state.participant.priorVentureExperience || "—")}</strong></div>
        <div><span>目前狀態</span><strong>${decision}</strong></div>
      </div>
      <div class="record-rounds">
        ${submissionRecord(state.submissions[0])}
        ${submissionRecord(state.submissions[1])}
      </div>
      ${ideaSurveyRecord}
      ${surveyRecord}
      ${emailForm}`;
  }

  function openDataDialog() {
    preview.innerHTML = recordMarkup();
    dialog.showModal();
    const saveButton = preview.querySelector("#save-contact-email");
    if (!saveButton) return;
    saveButton.addEventListener("click", async () => {
      const emailInput = preview.querySelector("#record-email");
      const statusNode = preview.querySelector("#email-record-status");
      if (!emailInput.reportValidity()) return;
      saveButton.disabled = true;
      emailInput.disabled = true;
      saveButton.textContent = "正在儲存…";
      statusNode.textContent = "";
      statusNode.classList.remove("is-error", "is-success");
      try {
        await apiRequest("/api/contact-email", {
          method: "POST",
          timeoutMs: 20_000,
          timeoutMessage: "電郵儲存等候時間過長，請稍後再試。",
          body: JSON.stringify({ email: emailInput.value.trim() }),
        });
        saveButton.textContent = "已儲存";
        statusNode.textContent = "電郵已儲存，謝謝你！";
        statusNode.classList.add("is-success");
      } catch (error) {
        emailInput.disabled = false;
        saveButton.disabled = false;
        saveButton.textContent = "儲存電郵並接收未來活動資訊";
        statusNode.textContent = error.message === "The service is temporarily unavailable."
          ? "未能儲存，請稍後再試。"
          : error.message || "未能儲存，請稍後再試。";
        statusNode.classList.add("is-error");
      }
    });
  }

  document.querySelector("#data-link").addEventListener("click", openDataDialog);
  document.querySelector("#close-dialog").addEventListener("click", () => dialog.close());
  document.querySelector("#close-consent-dialog").addEventListener("click", () => consentDialog.close());
  sessionChip.addEventListener("click", () => {
    navigator.clipboard?.writeText(state.participant.shortCode);
    showToast("匿名編號已複製");
  });
  window.addEventListener("error", (event) => track("load_error", { message: String(event.message || "unknown").slice(0, 180) }));
  window.addEventListener("unhandledrejection", (event) => track("load_error", { message: String(event.reason?.message || event.reason || "unknown").slice(0, 180) }));
  window.addEventListener("pagehide", () => {
    if (state.screen === "feedbackSurvey" && !state.feedbackSurvey?.completedAt) {
      state.feedbackSurvey.lastExitedAt = now();
      saveState();
      saveFeedbackSurvey("exit", true).catch(() => {});
    }
    if (state.screen !== "complete") track("participant_abandoned", { screen: state.screen }, true);
  });
  render();
})();
