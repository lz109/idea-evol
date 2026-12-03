// The admin key lives in sessionStorage (this tab only) so a reload keeps you
// signed in; it is never put in the URL. Everything rendered is escaped.
const TOKEN_KEY = "idea-admin-token";
const LANG_KEY = "idea-admin-lang";
const TRACK = [
  "v0",
  "intervention",
  "v1",
  "chat-ready",
  "chat",
  "v2",
  "complete",
];

// Admin-only strings. Self-contained: the student pages have their own.
const TEXT = {
  zh: {
    title: "课堂研究管理",
    console: "研究管理",
    logout: "退出登录",
    loginEyebrow: "主持人后台",
    loginHelp:
      "现场随机分组后，向两组分别发放入口。学生填写学校邮箱后自动建立研究记录。",
    secret: "管理密钥",
    connect: "连接后台",
    progress: "阶段进度",
    refresh: "刷新",
    links: "课堂入口",
    tellGroup: "问题解决组",
    askGroup: "问题建构组",
    linksHelp:
      "无需导入名单。请在外部问卷使用相同学校邮箱，并尽量同时收集参与者编号。每次正式上课前设置新的 CLASSROOM_SESSION_ID，再重启服务，避免跨课次混合。",
    notes: "主持人记录",
    noteSession: "课次编号",
    noteText: "口头宣布的阶段或异常说明",
    noteSave: "记录服务器时间",
    exports: "研究导出",
    exportHelp:
      "研究包含全文及原始 UTC 时间，仅供授权研究人员。学校邮箱对应表包含在研究导出中。盲评包与配对密钥分别下载；只把盲评文本交给评审。",
    practice: "导出演练数据（与正式研究分开）",
    researchBtn: "下载研究 JSON",
    blindBtn: "下载盲评文本与配对密钥",
    working: "处理中…",
    done: "已完成",
    failed: "请求失败",
    badKey: "管理密钥无效或已失效，请重新输入。",
    updated: (t) => `更新于 ${t}`,
    summary: (n, s) =>
      `${n} 名参与者 · ${s} 个课次 · 点击一行查看各阶段时间与 UTC 原始值`,
    colWho: "参与者",
    colMode: "模式",
    colStage: "阶段",
    colSince: "进入当前阶段",
    colTotal: "总用时",
    session: "课次",
    people: (n) => `${n} 人`,
    practiceBadge: "演练",
    liveBadge: "正式",
    unnamed: "未填写",
    inProgress: "进行中",
    empty: "暂无参与者。学生打开 /solution 或 /formulation 并填写学校邮箱后会出现在这里。",
    dStage: "阶段",
    dEntered: "进入时间",
    dSpent: "停留",
    dRaw: "UTC 原始值",
    dCode: "完整编号",
    dSubmitted: "版本提交时间（UTC 原始值）",
    dElapsed: "总经过秒数",
    notDone: "未完成",
    date: (m, d) => `${m}月${d}日`,
    unit: { s: "秒", m: "分", h: "小时", sep: "" },
    stage: {
      name: "填写学校邮箱",
      v0: "V0 初稿",
      intervention: "AI 反馈",
      v1: "V1 修改",
      "chat-ready": "准备对话",
      chat: "AI 对话",
      v2: "V2 定稿",
      complete: "已完成",
      not_started: "未开始",
      teaching_only: "仅教学",
    },
  },
  en: {
    title: "Classroom research admin",
    console: "Research admin",
    logout: "Log out",
    loginEyebrow: "Facilitator console",
    loginHelp:
      "After random assignment in class, give each group its own entry link. A research record is created as soon as a student enters their school email.",
    secret: "Admin key",
    connect: "Connect",
    progress: "Stage progress",
    refresh: "Refresh",
    links: "Classroom links",
    tellGroup: "Problem Solving",
    askGroup: "Problem Formulation",
    linksHelp:
      "No roster import needed. Use the same school email addresses in the external survey and collect participant codes where possible. Before each real class, set a new CLASSROOM_SESSION_ID and restart the server so sessions don't mix.",
    notes: "Facilitator notes",
    noteSession: "Session ID",
    noteText: "Announced stage or incident",
    noteSave: "Save with server time",
    exports: "Research export",
    exportHelp:
      "The research export contains full texts and raw UTC times and is for authorised researchers only. It includes the email mapping (with names for historical records). The blind packet and its pairing key download as separate files; give reviewers only the blind texts.",
    practice: "Export practice data (kept separate from research)",
    researchBtn: "Download research JSON",
    blindBtn: "Download blind texts + pairing key",
    working: "Working…",
    done: "Done",
    failed: "Request failed",
    badKey: "The admin key is invalid or expired. Please enter it again.",
    updated: (t) => `Updated ${t}`,
    summary: (n, s) =>
      `${n} participant${n === 1 ? "" : "s"} · ${s} session${s === 1 ? "" : "s"} · click a row for stage times and raw UTC values`,
    colWho: "Participant",
    colMode: "Mode",
    colStage: "Stage",
    colSince: "Entered stage",
    colTotal: "Total time",
    session: "Session",
    people: (n) => `${n} ${n === 1 ? "person" : "people"}`,
    practiceBadge: "Practice",
    liveBadge: "Live",
    unnamed: "(not entered)",
    inProgress: "In progress",
    empty:
      "No participants yet. Students appear here after they open /solution or /formulation and enter their school email.",
    dStage: "Stage",
    dEntered: "Entered",
    dSpent: "Time spent",
    dRaw: "Raw UTC value",
    dCode: "Full code",
    dSubmitted: "Versions submitted (raw UTC)",
    dElapsed: "Elapsed seconds",
    notDone: "not complete",
    date: (m, d) =>
      `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${d}`,
    unit: { s: "s", m: "m", h: "h", sep: " " },
    stage: {
      name: "Entering email",
      v0: "V0 draft",
      intervention: "AI feedback",
      v1: "V1 revision",
      "chat-ready": "Chat ready",
      chat: "AI chat",
      v2: "V2 final",
      complete: "Complete",
      not_started: "Not started",
      teaching_only: "Teaching only",
    },
  },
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
function stored(area, key, value) {
  try {
    if (value === undefined) return window[area].getItem(key) || "";
    if (value) window[area].setItem(key, value);
    else window[area].removeItem(key);
  } catch {
    /* storage unavailable: keep values in memory only */
  }
  return "";
}
let lang = stored("localStorage", LANG_KEY) === "en" ? "en" : "zh";
let secret = stored("sessionStorage", TOKEN_KEY);
const expanded = new Set();
let participants = [];
let updatedAt = null;

const t = (key, ...args) => {
  const v = TEXT[lang][key];
  return typeof v === "function" ? v(...args) : (v ?? key);
};
const stageLabel = (s) => TEXT[lang].stage[s] || s;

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
  if (r.status === 401) throw new AuthError(t("badKey"));
  if (!r.ok) throw new Error(d.message || t("failed"));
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
    toast(t("working"), "busy");
    await fn();
    toast(t("done"), "ok");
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
    : `${t("date", d.getMonth() + 1, d.getDate())} ${time}`;
}
function duration(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return "";
  const u = TEXT[lang].unit,
    s = Math.max(0, Math.round(seconds)),
    m = Math.floor(s / 60),
    h = Math.floor(m / 60);
  if (s < 60) return `${s}${u.s}`;
  if (m < 60) return `${m}${u.m}${u.sep}${pad(s % 60)}${u.s}`;
  return `${h}${u.h}${u.sep}${pad(m % 60)}${u.m}`;
}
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
  return `<div class="detail-body"><table class="timeline"><thead><tr><th>${esc(t("dStage"))}</th><th>${esc(t("dEntered"))}</th><th>${esc(t("dSpent"))}</th><th>${esc(t("dRaw"))}</th></tr></thead><tbody>${rows}</tbody></table><dl class="facts"><div><dt>${esc(t("dCode"))}</dt><dd><code>${esc(p.code)}</code></dd></div><div><dt>${esc(t("dSubmitted"))}</dt><dd>${submitted}</dd></div><div><dt>${esc(t("dElapsed"))}</dt><dd><code>${esc(p.elapsedSeconds ?? t("notDone"))}</code></dd></div></dl></div>`;
}

function row(p) {
  const key = `${p.session}|${p.code}`,
    open = expanded.has(key),
    since = p.entered?.[p.stage];
  const mode =
    p.mode === "mock"
      ? `<span class="badge practice" title="${esc(p.mode)}">${esc(t("practiceBadge"))}</span>`
      : `<span class="badge live" title="${esc(p.mode)}">${esc(t("liveBadge"))}</span>`;
  const main = `<tr class="row${open ? " open" : ""}${p.stage === "complete" ? " complete" : ""}"><td class="who"><button type="button" class="expand" aria-expanded="${open}" data-key="${esc(key)}"><span class="caret" aria-hidden="true"></span><span class="name">${(p.email || p.name) ? esc(p.email || p.name) : `<em class="muted">${esc(t("unnamed"))}</em>`}</span></button><span class="code" title="${esc(p.code)}">${esc(String(p.code).slice(0, 10))}</span></td><td class="mode">${mode}</td><td class="progress">${track(p)}<span class="stage-name">${esc(stageLabel(p.stage))}</span></td><td class="since">${since ? `<span>${esc(localTime(since))}</span>` : `<span class="muted">–</span>`}</td><td class="total">${p.elapsedSeconds == null ? `<span class="muted">${esc(t("inProgress"))}</span>` : `<strong>${esc(duration(p.elapsedSeconds))}</strong>`}</td></tr>`;
  return open
    ? main + `<tr class="detail"><td colspan="5">${detail(p)}</td></tr>`
    : main;
}

function render() {
  if (!secret) return;
  const groups = new Map();
  for (const p of participants) {
    if (!groups.has(p.session)) groups.set(p.session, []);
    groups.get(p.session).push(p);
  }
  const body = [...groups]
    .map(
      ([session, list]) =>
        `<tbody><tr class="group"><th colspan="5" scope="colgroup"><span class="group-label">${esc(t("session"))}</span> <code>${esc(session)}</code><span class="count">${esc(t("people", list.length))}</span></th></tr>${list.map(row).join("")}</tbody>`,
    )
    .join("");
  $("progress").innerHTML =
    `<table class="people"><thead><tr><th>${esc(t("colWho"))}</th><th>${esc(t("colMode"))}</th><th>${esc(t("colStage"))}</th><th>${esc(t("colSince"))}</th><th class="total">${esc(t("colTotal"))}</th></tr></thead>${
      body ||
      `<tbody><tr><td colspan="5" class="empty">${esc(t("empty"))}</td></tr></tbody>`
    }</table>`;
  $("summary").textContent = participants.length
    ? t("summary", participants.length, groups.size)
    : "";
  $("updated").textContent = updatedAt
    ? t("updated", localTime(updatedAt.toISOString()))
    : "";
}
async function refresh() {
  const d = await api();
  participants = d.participants || [];
  updatedAt = new Date();
  render();
}

function applyLanguage() {
  document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  document.title = t("title");
  for (const el of document.querySelectorAll("[data-i18n]"))
    el.textContent = t(el.dataset.i18n);
  for (const b of document.querySelectorAll("[data-lang]"))
    b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  render();
}
for (const b of document.querySelectorAll("[data-lang]"))
  b.onclick = () => {
    lang = b.dataset.lang === "en" ? "en" : "zh";
    stored("localStorage", LANG_KEY, lang);
    applyLanguage();
  };

function showDashboard(on) {
  $("dashboard").hidden = !on;
  $("login-view").hidden = on;
  $("logout").hidden = !on;
}
function logout(message = "") {
  secret = "";
  stored("sessionStorage", TOKEN_KEY, "");
  participants = [];
  updatedAt = null;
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
    stored("sessionStorage", TOKEN_KEY, secret);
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

applyLanguage();
if (secret) {
  showDashboard(true);
  refresh().catch((e) =>
    e instanceof AuthError ? logout(e.message) : toast(e.message, "error"),
  );
}

$("load-decks").onclick = () => run(async()=>{
 const r=await fetch('/api/decks?admin=1',{headers:{Authorization:`Bearer ${secret}`}});if(!r.ok)throw new Error('无法读取PPT，请检查管理密钥');
 const {files}=await r.json();const box=$('admin-decks');box.innerHTML='';
 for(const f of files){const p=document.createElement('p'),b=document.createElement('button');b.textContent=`${f.session_id} · ${f.code} · ${f.kind==='final'?'正式提交':'草稿'} · ${f.filename}`;b.onclick=()=>run(async()=>{const r=await fetch('/api/decks?admin=1&file='+f.id,{headers:{Authorization:`Bearer ${secret}`}});if(!r.ok)throw new Error('下载失败');const u=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=u;a.download=f.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);});p.append(b);box.append(p);}
});
