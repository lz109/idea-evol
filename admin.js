// The admin key lives in sessionStorage (this tab only) so a reload keeps you
// signed in; it is never put in the URL. Everything rendered is escaped.
const TOKEN_KEY = "idea-admin-token";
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

function render() {
  const rows = participants
    .map((p) => {
      const key = `${p.session}|${p.code}`,
        open = expanded.has(key),
        times = stageTimes(p.entered);
      const entered = times.length
        ? `<ul class="times">${times
            .map(
              (e) =>
                `<li><span class="stage">${esc(e.stage)}</span><span>${esc(localTime(e.at))}</span>${e.spent == null ? "" : `<span class="muted">${esc(duration(e.spent))}</span>`}</li>`,
            )
            .join("")}</ul>`
        : `<span class="muted">–</span>`;
      const raw = open
        ? `<tr class="detail"><td colspan="7"><dl class="raw"><div><dt>完整编号</dt><dd><code>${esc(p.code)}</code></dd></div><div><dt>阶段进入时间（UTC 原始值）</dt><dd>${
            Object.entries(p.entered || {})
              .map(([k, v]) => `<code>${esc(k)}: ${esc(v)}</code>`)
              .join("<br>") || "–"
          }</dd></div><div><dt>版本提交时间（UTC 原始值）</dt><dd>${
            Object.entries(p.submitted || {})
              .map(([k, v]) => `<code>${esc(k)}: ${esc(v)}</code>`)
              .join("<br>") || "–"
          }</dd></div><div><dt>总经过秒数</dt><dd><code>${esc(p.elapsedSeconds ?? "未完成")}</code></dd></div></dl></td></tr>`
        : "";
      return `<tr class="row${open ? " open" : ""}"><td class="mono small session">${esc(p.session)}</td><td class="mono small code" title="${esc(p.code)}">${esc(String(p.code).slice(0, 10))}</td><td class="name"><button type="button" class="expand" aria-expanded="${open}" data-key="${esc(key)}"><span class="caret" aria-hidden="true">${open ? "▾" : "▸"}</span>${p.name ? esc(p.name) : `<em class="muted">未填写</em>`}</button></td><td><span class="chip${p.mode === "mock" ? " practice" : ""}">${esc(p.mode)}</span></td><td><span class="chip stage${p.stage === "complete" ? " done" : ""}">${esc(p.stage)}</span></td><td>${entered}</td><td class="num">${p.elapsedSeconds == null ? `<span class="muted">未完成</span>` : esc(duration(p.elapsedSeconds))}</td></tr>${raw}`;
    })
    .join("");
  $("progress").innerHTML =
    `<table><thead><tr><th>课次</th><th class="code">编号</th><th>姓名</th><th>模式</th><th>阶段</th><th>阶段进入时间</th><th class="num">总用时</th></tr></thead><tbody>${
      rows || `<tr><td colspan="7" class="empty">暂无参与者</td></tr>`
    }</tbody></table>`;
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
