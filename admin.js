// The admin key lives in sessionStorage (this tab only) so a reload keeps you
// signed in; it is never put in the URL. Everything rendered is escaped.
const TOKEN_KEY = "idea-admin-token";
const TRACK = [
  "v0",
  "intervention",
  "v1",
  "chat-ready",
  "chat",
  "v2",
  "complete",
];
const STAGE_LABEL = {
  name: "填写姓名",
  v0: "V0 初稿",
  intervention: "AI 反馈",
  v1: "V1 修改",
  "chat-ready": "准备对话",
  chat: "AI 对话",
  v2: "V2 定稿",
  complete: "已完成",
  not_started: "未开始",
  teaching_only: "仅教学",
};
const $ = (id) => document.getElementById(id),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const storage = {
  get() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch {
      return "";
    }
  },
  set(value) {
    try {
      if (value) sessionStorage.setItem(TOKEN_KEY, value);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable: keep the key in memory only */
    }
  },
};
let secret = storage.get();
const expanded = new Set();
let participants = [];

class AuthError extends Error {}
async function api(body, query = "") {
  const r = await fetch("/api/classroom?admin=1" + query, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let d = {};
  try {
    d = await r.json();
  } catch {}
  if (r.status === 401)
    throw new AuthError("管理密钥无效或已失效，请重新输入。");
  if (!r.ok) throw new Error(d.message || "请求失败");
  return d;
}
// Export files are written exactly as before: pretty-printed JSON of the response.
function download(name, data) {
  const a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let toastTimer;
function toast(message, kind = "") {
  const el = $("status");
  clearTimeout(toastTimer);
  el.textContent = message;
  el.className = `toast ${kind}`;
  el.hidden = !message;
  if (message && kind !== "busy")
    toastTimer = setTimeout(
      () => (el.hidden = true),
      kind === "error" ? 8000 : 2500,
    );
}
async function run(fn) {
  try {
    toast("处理中…", "busy");
    await fn();
    toast("已完成", "ok");
  } catch (e) {
    if (e instanceof AuthError) logout(e.message);
    else toast(e.message, "error");
  }
}

const pad = (n) => String(n).padStart(2, "0");
function localTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso ?? "");
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.getMonth() + 1}月${d.getDate()}日 ${time}`;
}
function duration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const s = Math.max(0, Math.round(seconds)),
    m = Math.floor(s / 60),
    h = Math.floor(m / 60);
  if (s < 60) return `${s}秒`;
  if (m < 60) return `${m}分${pad(s % 60)}秒`;
  return `${h}小时${pad(m % 60)}分`;
}
const stageLabel = (s) => STAGE_LABEL[s] || s;
// Stage entry times in time order, with the time spent before the next stage.
function stageTimes(entered) {
  const list = Object.entries(entered || {})
    .map(([stage, at]) => ({ stage, at, ms: Date.parse(at) }))
    .sort((a, b) => (a.ms || 0) - (b.ms || 0));
  return list.map((e, i) => ({
    ...e,
    spent:
      i + 1 < list.length && Number.isFinite(e.ms)
        ? (list[i + 1].ms - e.ms) / 1000
        : null,
  }));
}

function track(p) {
  const current = TRACK.indexOf(p.stage);
  return `<ol class="track" aria-label="${esc(stageLabel(p.stage))}">${TRACK.map(
    (s, i) => {
      const state =
        p.stage === "complete" || (current >= 0 && i < current)
          ? "done"
          : i === current
            ? "current"
            : p.entered?.[s]
              ? "done"
              : "";
      return `<li class="${state}" title="${esc(stageLabel(s))}${p.entered?.[s] ? " · " + esc(localTime(p.entered[s])) : ""}"></li>`;
    },
  ).join("")}</ol>`;
}

function detail(p) {
  const times = stageTimes(p.entered);
  const rows = times.length
    ? times
        .map(
          (e) =>
            `<tr><th scope="row">${esc(stageLabel(e.stage))}</th><td>${esc(localTime(e.at))}</td><td>${e.spent == null ? "" : esc(duration(e.spent))}</td><td><code>${esc(e.stage)}: ${esc(e.at)}</code></td></tr>`,
        )
        .join("")
    : `<tr><td colspan="4" class="muted">–</td></tr>`;
  const submitted =
    Object.entries(p.submitted || {})
      .map(([k, v]) => `<code>${esc(k)}: ${esc(v)}</code>`)
      .join("<br>") || "–";
  return `<div class="detail-body"><table class="timeline"><thead><tr><th>阶段</th><th>进入时间</th><th>停留</th><th>UTC 原始值</th></tr></thead><tbody>${rows}</tbody></table><dl class="facts"><div><dt>完整编号</dt><dd><code>${esc(p.code)}</code></dd></div><div><dt>版本提交时间（UTC 原始值）</dt><dd>${submitted}</dd></div><div><dt>总经过秒数</dt><dd><code>${esc(p.elapsedSeconds ?? "未完成")}</code></dd></div></dl></div>`;
}

function row(p) {
  const key = `${p.session}|${p.code}`,
    open = expanded.has(key),
    since = p.entered?.[p.stage];
  const mode =
    p.mode === "mock"
      ? `<span class="badge practice" title="${esc(p.mode)}">演练</span>`
      : `<span class="badge live" title="${esc(p.mode)}">正式</span>`;
  const main = `<tr class="row${open ? " open" : ""}${p.stage === "complete" ? " complete" : ""}"><td class="who"><button type="button" class="expand" aria-expanded="${open}" data-key="${esc(key)}"><span class="caret" aria-hidden="true"></span><span class="name">${p.name ? esc(p.name) : `<em class="muted">未填写</em>`}</span></button><span class="code" title="${esc(p.code)}">${esc(String(p.code).slice(0, 10))}</span></td><td class="mode">${mode}</td><td class="progress">${track(p)}<span class="stage-name">${esc(stageLabel(p.stage))}</span></td><td class="since">${since ? `<span>${esc(localTime(since))}</span>` : `<span class="muted">–</span>`}</td><td class="total">${p.elapsedSeconds == null ? `<span class="muted">进行中</span>` : `<strong>${esc(duration(p.elapsedSeconds))}</strong>`}</td></tr>`;
  return open
    ? main + `<tr class="detail"><td colspan="5">${detail(p)}</td></tr>`
    : main;
}

function render() {
  const groups = new Map();
  for (const p of participants) {
    if (!groups.has(p.session)) groups.set(p.session, []);
    groups.get(p.session).push(p);
  }
  const body = [...groups]
    .map(
      ([session, list]) =>
        `<tbody><tr class="group"><th colspan="5" scope="colgroup"><span class="group-label">课次</span> <code>${esc(session)}</code><span class="count">${list.length} 人</span></th></tr>${list.map(row).join("")}</tbody>`,
    )
    .join("");
  $("progress").innerHTML =
    `<table class="people"><thead><tr><th>参与者</th><th>模式</th><th>阶段</th><th>进入当前阶段</th><th class="total">总用时</th></tr></thead>${
      body ||
      `<tbody><tr><td colspan="5" class="empty">暂无参与者。学生打开 /tell 或 /ask 并填写姓名后会出现在这里。</td></tr></tbody>`
    }</table>`;
  $("summary").textContent = participants.length
    ? `${participants.length} 名参与者 · ${groups.size} 个课次 · 点击一行查看各阶段时间与 UTC 原始值`
    : "";
}
async function refresh() {
  const d = await api();
  participants = d.participants || [];
  render();
  $("updated").textContent = `更新于 ${localTime(new Date().toISOString())}`;
}

function showDashboard(on) {
  $("dashboard").hidden = !on;
  $("login-view").hidden = on;
  $("logout").hidden = !on;
}
function logout(message = "") {
  secret = "";
  storage.set("");
  participants = [];
  expanded.clear();
  $("progress").innerHTML = "";
  $("summary").textContent = "";
  $("updated").textContent = "";
  $("secret").value = "";
  showDashboard(false);
  toast(message, message ? "error" : "");
  $("secret").focus();
}

$("auth").onsubmit = (e) => {
  e.preventDefault();
  secret = $("secret").value;
  run(async () => {
    await refresh();
    storage.set(secret);
    $("secret").value = "";
    showDashboard(true);
  });
};
$("logout").onclick = () => logout();
$("refresh").onclick = () => run(refresh);
$("progress").addEventListener("click", (e) => {
  // The whole row toggles; the name button keeps it keyboard-accessible.
  const button = e.target.closest("tr.row")?.querySelector("button.expand");
  if (!button || window.getSelection()?.toString()) return;
  const key = button.dataset.key;
  if (expanded.has(key)) expanded.delete(key);
  else expanded.add(key);
  render();
  // Keep keyboard focus on the re-rendered button (e.detail is 0 for Enter/Space).
  if (e.detail === 0)
    [...$("progress").querySelectorAll("button.expand")]
      .find((b) => b.dataset.key === key)
      ?.focus();
});
$("note").onsubmit = (e) => {
  e.preventDefault();
  run(() =>
    api({
      action: "note",
      session: $("note-session").value,
      note: $("note-text").value,
    }),
  );
};
$("research").onclick = () =>
  run(async () =>
    download(
      "classroom-research.json",
      await api(
        null,
        "&export=research" + ($("practice").checked ? "&practice=1" : ""),
      ),
    ),
  );
$("blind").onclick = () =>
  run(async () => {
    const d = await api(
      null,
      "&export=blind" + ($("practice").checked ? "&practice=1" : ""),
    );
    download("blind-texts.json", d.packet);
    download("private-blind-key.json", d.key);
  });

if (secret) {
  showDashboard(true);
  refresh().catch((e) =>
    e instanceof AuthError ? logout(e.message) : toast(e.message, "error"),
  );
}
