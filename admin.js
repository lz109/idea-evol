(function () {
  "use strict";
  const login = document.querySelector("#admin-login");
  const content = document.querySelector("#admin-content");
  const tokenInput = document.querySelector("#admin-token");
  const errorNode = document.querySelector("#admin-error");
  let token = sessionStorage.getItem("pitch-admin-token") || "";
  let participants = [];

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
  }

  function formatDate(value) {
    return value ? new Date(value).toLocaleString("zh-CN") : "—";
  }

  function groupParticipants(rows) {
    const grouped = new Map();
    rows.forEach((row) => {
      if (!grouped.has(row.participant_id)) {
        grouped.set(row.participant_id, {
          participantId: row.participant_id,
          shortCode: row.short_code,
          condition: row.condition,
          role: row.role,
          ventureExperience: row.prior_venture_experience,
          codingLevel: row.coding_level,
          ideaHistory: row.idea_history,
          initialIdeaCommitment: row.initial_idea_commitment,
          ideaBaselineStatus: row.idea_baseline_survey_status || "not_started",
          language: row.participant_language,
          createdAt: row.participant_created_at,
          decision: row.round2_decision || "pending",
          round2ChoiceMode: row.round2_choice_mode || null,
          decidedAt: row.decided_at,
          revisionTaken: row.revision_taken,
          finalIdea: row.final_idea_text,
          finalScore: row.score_total_final_display ?? row.score_total_final_exact ?? row.score_total_final,
          finalRawScore: row.score_total_final_exact ?? row.score_total_final,
          completionStatus: row.completion_status,
          contactEmail: row.contact_email,
          emailSentAt: row.email_record_sent_at,
          outreachConsent: row.outreach_consent === true,
          outreachConsentAt: row.outreach_consent_at,
          survey: {
            helpfulness: row.helpfulness, ownership: row.ownership, autonomy: row.autonomy,
            confidence: row.confidence, threat: row.threat,
            actionability: row.perceived_actionability, intentionToTest: row.intention_to_test,
          },
          feedbackSurvey: {
            useful: row.useful ?? null,
            fair: row.fair ?? null,
            acceptance: row.acceptance ?? null,
            improvementWillingness: row.improvement_willingness ?? null,
            understood: row.understood ?? null,
            status: row.feedback_survey_status || "not_started",
            shownAt: row.feedback_survey_shown_at,
            completedAt: row.feedback_survey_completed_at,
            lastExitedAt: row.feedback_survey_last_exited_at,
            exitCount: row.feedback_survey_exit_count || 0,
          },
          submissions: {},
        });
      }
      if (row.submission_id) grouped.get(row.participant_id).submissions[row.round] = row;
    });
    return [...grouped.values()];
  }

  function submissionPanel(round, row) {
    if (!row) return `<section class="round-panel is-empty"><div class="round-title"><span>Round ${round}</span><em>未提交</em></div><p>暂无第 ${round} 轮内容。</p></section>`;
    const pitch = row.pitch_text || (row.problem_text === row.solution_text ? row.problem_text : [row.problem_text, row.solution_text].filter(Boolean).join("\n\n"));
    const rawScore = row.raw_score_exact ?? row.score_exact ?? row.score;
    const displayScore = row.display_score;
    const score = displayScore ?? rawScore;
    const isDeanRubric = row.rubric_version === "dean-2006-context-adapted-four-dimension-v1";
    const rubricDetails = isDeanRubric ? `
        <div class="admin-rubric"><span>Novelty ${escapeHtml(row.novelty_rating)}/5</span><span>Workability ${escapeHtml(row.workability_rating)}/5</span><span>Relevance ${escapeHtml(row.relevance_rating)}/5</span><span>Specificity ${escapeHtml(row.specificity_rating)}/5</span></div>
        <p><strong>Novelty 理由：</strong>${escapeHtml(row.novelty_reason || "—")}</p>
        <p><strong>Workability 理由：</strong>${escapeHtml(row.workability_reason || "—")}</p>
        <p><strong>Relevance 理由：</strong>${escapeHtml(row.relevance_reason || "—")}</p>
        <p><strong>Specificity 理由：</strong>${escapeHtml(row.specificity_reason || "—")}</p>` : `
        <div class="admin-rubric"><span>用户问题 ${escapeHtml(row.problem_user_score)}</span><span>需要重要性 ${escapeHtml(row.need_significance_score)}</span><span>问题方案匹配 ${escapeHtml(row.problem_solution_fit_score)}</span><span>价值机制 ${escapeHtml(row.value_mechanism_score)}</span><span>可测试性 ${escapeHtml(row.testability_score)}</span></div>`;
    return `<section class="round-panel">
      <div class="round-title"><span>Round ${round} · ${escapeHtml(row.rubric_version || "unknown rubric")}</span><strong>${escapeHtml(score)}<small>/100</small></strong></div>
      <div class="pitch-text-block"><span>Pitch</span><p>${escapeHtml(pitch)}</p></div>
      <details class="admin-feedback"><summary>查看评分、诊断和反馈</summary>
        <p><strong>课堂显示分数：</strong>${escapeHtml(displayScore ?? "未使用激励分数")} · <strong>原始 rubric 分数：</strong>${escapeHtml(rawScore ?? "—")}</p>
        <p><strong>是否为认真作答：</strong>${row.substantive_submission == null ? "—" : row.substantive_submission ? "是" : "否"} · <strong>判断理由：</strong>${escapeHtml(row.substantive_reason || "—")} · <strong>显示分数版本：</strong>${escapeHtml(row.display_score_version || "—")}</p>
        ${rubricDetails}
        <p><strong>What we understood：</strong>${escapeHtml(row.neutral_summary || "—")}</p>
        <p><strong>实际显示的反馈：</strong>${escapeHtml(Array.isArray(row.displayed_feedback) ? row.displayed_feedback.join("\n") : row.displayed_feedback || "—")}</p>
        <p><strong>评分时间：</strong>${formatDate(row.scored_at || row.evaluation_updated_at)} · <strong>评分 prompt：</strong>${escapeHtml(row.scoring_prompt_version || row.prompt_version || "—")}</p>
      </details>
      <time>提交于 ${formatDate(row.submitted_at)}</time>
    </section>`;
  }

  function feedbackSurveyPanel(survey) {
    const statusLabels = { not_started: "未显示", shown: "已显示", in_progress: "填写中", completed: "已完成", exited: "中途退出" };
    const answer = (value) => value == null ? "—" : `${value}/5`;
    return `<details class="admin-feedback admin-survey"><summary>查看 Feedback perception 问卷</summary>
      <div class="admin-survey-summary"><span>状态：${escapeHtml(statusLabels[survey.status] || survey.status)}</span><span>首次显示：${formatDate(survey.shownAt)}</span><span>完成：${formatDate(survey.completedAt)}</span><span>最后退出：${formatDate(survey.lastExitedAt)}</span><span>退出次数：${escapeHtml(survey.exitCount)}</span></div>
      <ol class="admin-survey-answers">
        <li><span>The feedback was useful.</span><strong>${answer(survey.useful)}</strong></li>
        <li><span>The feedback was fair.</span><strong>${answer(survey.fair)}</strong></li>
        <li><span>I accept this feedback.</span><strong>${answer(survey.acceptance)}</strong></li>
        <li><span>I am willing to improve my idea further.</span><strong>${answer(survey.improvementWillingness)}</strong></li>
        <li><span>I understood the main points of the feedback.</span><strong>${answer(survey.understood)}</strong></li>
      </ol>
    </details>`;
  }

  function renderSubmissions() {
    const query = document.querySelector("#submission-search").value.trim().toLowerCase();
    const condition = document.querySelector("#condition-filter").value;
    const roundStatus = document.querySelector("#round-filter").value;
    const conditionLabels = { inquiry: "提问组", conclusion: "结论建议组" };
    const decisionLabels = { revised: "已修改原 idea", new: "已提交全新 idea", kept: "保留初稿", continued: "已继续", skipped: "保留初稿", pending: "尚未决定" };
    const filtered = participants.filter((participant) => {
      const searchable = [participant.shortCode, participant.role, participant.contactEmail, participant.finalIdea, ...Object.values(participant.submissions).flatMap((row) => [row.pitch_text, row.problem_text, row.solution_text])].join(" ").toLowerCase();
      const effectiveDecision = participant.round2ChoiceMode || participant.decision;
      return (!query || searchable.includes(query)) && (!condition || participant.condition === condition) && (!roundStatus || effectiveDecision === roundStatus);
    });
    document.querySelector("#participant-result-count").textContent = `${filtered.length} 位参与者`;
    document.querySelector("#participant-submissions").innerHTML = filtered.length ? filtered.map((participant) => `
      <article class="participant-card">
        <header class="participant-card-head">
          <div><span class="participant-code">${escapeHtml(participant.shortCode)}</span><span class="participant-role">${escapeHtml(participant.role)}</span></div>
          <div class="participant-tags"><span>${escapeHtml(conditionLabels[participant.condition] || participant.condition)}</span><span class="decision-${escapeHtml(participant.round2ChoiceMode || participant.decision)}">${escapeHtml(decisionLabels[participant.round2ChoiceMode || participant.decision])}</span></div>
        </header>
        <div class="participant-meta"><span>加入时间：${formatDate(participant.createdAt)}</span><span>界面语言：${escapeHtml(participant.language)}</span><span>Coding 水平：${escapeHtml(participant.codingLevel ? `${participant.codingLevel}/5` : "—")}</span><span>创业经验：${escapeHtml(participant.ventureExperience || "—")}</span><span>Idea 经历：${escapeHtml(({ new_today: "今天第一次想到", thought_before_private: "以前想过，未分享", shared_before: "以前想过，也分享过" })[participant.ideaHistory] || "—")}</span><span>初始 commitment：${escapeHtml(participant.initialIdeaCommitment ? `${participant.initialIdeaCommitment}/5` : "—")}</span><span>邮箱：${escapeHtml(participant.contactEmail || "—")}</span><span>未来联系：${participant.outreachConsent ? `已同意（${formatDate(participant.outreachConsentAt)}）` : "未同意"}</span></div>
        <div class="rounds-grid">${submissionPanel(1, participant.submissions[1])}${submissionPanel(2, participant.submissions[2])}</div>
        <details class="admin-feedback"><summary>查看最终版本</summary>
          <div class="pitch-text-block"><span>Final idea · 课堂显示 ${escapeHtml(participant.finalScore ?? "—")}/100 · 原始 rubric ${escapeHtml(participant.finalRawScore ?? "—")}/100</span><p>${escapeHtml(participant.finalIdea || "—")}</p></div>
        </details>
        ${feedbackSurveyPanel(participant.feedbackSurvey)}
      </article>`).join("") : `<div class="empty-results"><strong>没有符合条件的参与者</strong><p>请调整搜索词或筛选条件。</p></div>`;
  }

  async function loadSubmissions() {
    const response = await request("/api/admin?view=submissions");
    const data = await response.json();
    participants = groupParticipants(data.rows || []);
    renderSubmissions();
  }

  async function request(path) {
    const response = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(response.status === 401 ? "管理员密码不正确。" : "暂时无法读取数据。");
    return response;
  }

  async function loadDashboard() {
    const [statsResponse] = await Promise.all([request("/api/admin"), loadSubmissions()]);
    const stats = await statsResponse.json();
    const codingLevels = participants.map((item) => Number(item.codingLevel)).filter((value) => Number.isInteger(value));
    const averageCodingLevel = codingLevels.length ? (codingLevels.reduce((sum, value) => sum + value, 0) / codingLevels.length).toFixed(2) : "—";
    const commitmentValues = participants.map((item) => Number(item.initialIdeaCommitment)).filter((value) => Number.isInteger(value));
    const averageCommitment = commitmentValues.length ? (commitmentValues.reduce((sum, value) => sum + value, 0) / commitmentValues.length).toFixed(2) : "—";
    const cards = [
      ["参与者", stats.participants], ["新 rubric 第一轮提交", stats.round1Submissions],
      ["新 rubric Version 1", stats.round2Submissions], ["旧 rubric 提交", stats.legacySubmissions], ["保留 Version 0", stats.skippedRound2],
      ["修改原 idea", participants.filter((item) => item.round2ChoiceMode === "revised").length],
      ["提交全新 idea", participants.filter((item) => item.round2ChoiceMode === "new").length],
      ["待随机分组", stats.pendingAssignment], ["新 rubric 第一轮平均分", stats.averageRound1Score ?? "—"], ["新 rubric 第二轮平均分", stats.averageRound2Score ?? "—"],
      ["已收集邮箱", participants.filter((item) => item.contactEmail).length],
      ["同意未来联系", participants.filter((item) => item.outreachConsent).length],
      ["问卷已完成", participants.filter((item) => item.feedbackSurvey.status === "completed").length],
      ["问卷中途退出", participants.filter((item) => item.feedbackSurvey.status === "exited").length],
      ["平均 Coding 水平", averageCodingLevel],
      ["有创业／创新经验", participants.filter((item) => item.ventureExperience === "有一些" || item.ventureExperience === "有較多經驗").length],
      ["平均初始 Commitment", averageCommitment],
      ["曾向别人分享 Idea", participants.filter((item) => item.ideaHistory === "shared_before").length],
    ];
    document.querySelector("#stats-grid").innerHTML = cards.map(([label, value]) => `<div class="stat-card"><span>${label}</span><strong>${value ?? 0}</strong></div>`).join("");
    const labels = { inquiry: "提问组", conclusion: "结论建议组" };
    document.querySelector("#condition-stats").innerHTML = Object.entries(labels).map(([key, label]) => `<div><span>${label}</span><strong>${stats.conditions?.[key] || 0}</strong></div>`).join("");
    document.querySelector("#updated-at").textContent = `最后更新：${new Date().toLocaleString()}`;
    login.classList.add("hidden");
    content.classList.remove("hidden");
  }

  document.querySelector("#admin-open").addEventListener("click", async () => {
    token = tokenInput.value.trim();
    errorNode.textContent = "";
    try {
      await loadDashboard();
      sessionStorage.setItem("pitch-admin-token", token);
    } catch (error) { errorNode.textContent = error.message; }
  });
  document.querySelector("#admin-refresh").addEventListener("click", () => loadDashboard().catch((error) => { alert(error.message); }));
  document.querySelector("#admin-export").addEventListener("click", async () => {
    try {
      const response = await request("/api/admin?format=csv");
      const blob = await response.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `pitch-lab-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) { alert(error.message); }
  });
  document.querySelector("#submission-search").addEventListener("input", renderSubmissions);
  document.querySelector("#condition-filter").addEventListener("change", renderSubmissions);
  document.querySelector("#round-filter").addEventListener("change", renderSubmissions);
  if (token) loadDashboard().catch(() => sessionStorage.removeItem("pitch-admin-token"));
})();
