let secret = "";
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
async function api(body, query = "") {
  const r = await fetch("/api/classroom?admin=1" + query, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.message || "请求失败");
  return d;
}
function download(name, data) {
  const a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    );
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function run(fn) {
  try {
    $("status").textContent = "处理中…";
    await fn();
    $("status").textContent = "已完成";
  } catch (e) {
    $("status").textContent = e.message;
  }
}
async function refresh() {
  const d = await api();
  $("progress").innerHTML =
    `<table><thead><tr><th>课次</th><th>编号</th><th>姓名</th><th>模式</th><th>阶段</th><th>阶段进入时间（UTC）</th><th>总经过秒数</th></tr></thead><tbody>${d.participants
      .map(
        (p) =>
          `<tr><td>${esc(p.session)}</td><td>${esc(p.code)}</td><td>${esc(p.name || "未填写")}</td><td>${esc(p.mode)}</td><td>${esc(p.stage)}</td><td>${Object.entries(
            p.entered,
          )
            .map(([k, v]) => `${esc(k)}: ${esc(v)}`)
            .join("<br>")}</td><td>${p.elapsedSeconds ?? "未完成"}</td></tr>`,
      )
      .join("")}</tbody></table>`;
}
$("auth").onsubmit = (e) => {
  e.preventDefault();
  secret = $("secret").value;
  run(async () => {
    await refresh();
    $("dashboard").hidden = false;
  });
};
$("refresh").onclick = () => run(refresh);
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
