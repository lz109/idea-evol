import { allowMethod, handleError, json, requireAdmin, rpc, selectAll } from "./_lib.js";

function csvCell(value) {
  let text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

async function adminRows(order) {
  const [rows, contacts] = await Promise.all([
    selectAll(`admin_export?select=*&order=${order}`),
    selectAll("admin_contacts?select=*"),
  ]);
  const contactByParticipant = new Map((contacts || []).map((item) => [item.participant_id, item]));
  return (rows || []).map((row) => ({ ...row, ...(contactByParticipant.get(row.participant_id) || {}) }));
}

export default async function handler(request, response) {
  if (!allowMethod(request, response, ["GET"])) return;
  try {
    requireAdmin(request);
    if (request.query?.view === "submissions") {
      const rows = await adminRows("participant_created_at.desc,round.asc");
      json(response, 200, { rows: rows || [], count: rows?.length || 0 });
      return;
    }
    if (request.query?.format === "csv") {
      const rows = await adminRows("participant_created_at.asc,round.asc");
      const columns = rows?.length ? Object.keys(rows[0]) : [];
      const csv = [columns.map(csvCell).join(","), ...(rows || []).map((row) => columns.map((key) => csvCell(row[key])).join(","))].join("\r\n");
      response.status(200)
        .setHeader("Content-Type", "text/csv; charset=utf-8")
        .setHeader("Content-Disposition", `attachment; filename="pitch-lab-${new Date().toISOString().slice(0, 10)}.csv"`)
        .end(`\uFEFF${csv}`);
      return;
    }
    const stats = await rpc("admin_dashboard_stats", {});
    json(response, 200, stats);
  } catch (error) {
    handleError(response, error);
  }
}
