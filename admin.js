(function () {
  "use strict";
  const login = document.querySelector("#admin-login");
  const content = document.querySelector("#admin-content");
  const tokenInput = document.querySelector("#admin-token");
  const errorNode = document.querySelector("#admin-error");
  let token = sessionStorage.getItem("pitch-admin-token") || "";

  async function request(path) {
    const response = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) throw new Error(response.status === 401 ? "管理员密码不正确。" : "暂时无法读取数据。");
    return response;
  }

  async function loadStats() {
    const response = await request("/api/admin");
    const stats = await response.json();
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
      await loadStats();
      sessionStorage.setItem("pitch-admin-token", token);
    } catch (error) { errorNode.textContent = error.message; }
  });
  document.querySelector("#admin-refresh").addEventListener("click", () => loadStats().catch((error) => { alert(error.message); }));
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
  if (token) loadStats().catch(() => sessionStorage.removeItem("pitch-admin-token"));
})();
