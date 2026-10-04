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
          language: row.participant_language,
          createdAt: row.participant_created_at,
          decision: row.round2_decision || "pending",
          decidedAt: row.decided_at,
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
    return `<section class="round-panel">
      <div class="round-title"><span>Round ${round}</span><strong>${escapeHtml(row.score)}<small>/100</small></strong></div>
      <div class="pitch-text-block"><span>Pitch</span><p>${escapeHtml(pitch)}</p></div>
      <details class="admin-feedback"><summary>查看评分和反馈</summary>
        <div class="admin-rubric"><span>清晰度 ${escapeHtml(row.clarity)}</span><span>相关性 ${escapeHtml(row.relevance)}</span><span>可行性 ${escapeHtml(row.feasibility)}</span></div>
        <p><strong>Strength：</strong>${escapeHtml(row.feedback_strength)}</p>
        <p><strong>Suggestions：</strong>${escapeHtml(row.feedback_focus)}</p>
      </details>
      <time>提交于 ${formatDate(row.submitted_at)}</time>
    </section>`;
  }

  function renderSubmissions() {
    const query = document.querySelector("#submission-search").value.trim().toLowerCase();
    const condition = document.querySelector("#condition-filter").value;
    const roundStatus = document.querySelector("#round-filter").value;
    const conditionLabels = { directive: "具体建议组", supportive: "鼓励引导组", question_led: "提问反思组" };
    const decisionLabels = { continued: "已继续第二轮", skipped: "已跳过第二轮", pending: "尚未决定" };
    const filtered = participants.filter((participant) => {
      const searchable = [participant.shortCode, participant.role, ...Object.values(participant.submissions).flatMap((row) => [row.pitch_text, row.problem_text, row.solution_text])].join(" ").toLowerCase();
      return (!query || searchable.includes(query)) && (!condition || participant.condition === condition) && (!roundStatus || participant.decision === roundStatus);
    });
    document.querySelector("#participant-result-count").textContent = `${filtered.length} 位参与者`;
    document.querySelector("#participant-submissions").innerHTML = filtered.length ? filtered.map((participant) => `
      <article class="participant-card">
        <header class="participant-card-head">
          <div><span class="participant-code">${escapeHtml(participant.shortCode)}</span><span class="participant-role">${escapeHtml(participant.role)}</span></div>
          <div class="participant-tags"><span>${escapeHtml(conditionLabels[participant.condition] || participant.condition)}</span><span class="decision-${escapeHtml(participant.decision)}">${escapeHtml(decisionLabels[participant.decision])}</span></div>
        </header>
        <div class="participant-meta"><span>加入时间：${formatDate(participant.createdAt)}</span><span>界面语言：${escapeHtml(participant.language)}</span></div>
        <div class="rounds-grid">${submissionPanel(1, participant.submissions[1])}${submissionPanel(2, participant.submissions[2])}</div>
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
    const cards = [
      ["参与者", stats.participants], ["第一轮提交", stats.round1Submissions],
      ["第二轮提交", stats.round2Submissions], ["跳过第二轮", stats.skippedRound2],
      ["第一轮平均分", stats.averageRound1Score ?? "—"], ["第二轮平均分", stats.averageRound2Score ?? "—"],
    ];
    document.querySelector("#stats-grid").innerHTML = cards.map(([label, value]) => `<div class="stat-card"><span>${label}</span><strong>${value ?? 0}</strong></div>`).join("");
    const labels = { directive: "具体建议组", supportive: "鼓励引导组", question_led: "提问反思组" };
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
