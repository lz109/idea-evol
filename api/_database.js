import pg from "pg";
import { readFileSync } from "node:fs";

export const RPC_NAMES = new Set([
  "consume_rate_limit", "create_experiment_participant", "start_pitch_submission",
  "complete_experiment_submission", "get_experiment_submission", "assign_feedback_condition",
  "fail_pitch_submission", "record_experiment_event", "record_round2_choice",
  "get_round2_result_after_survey", "get_feedback_perception_survey",
  "save_feedback_perception_survey", "save_outreach_contact", "admin_dashboard_stats",
]);
export const ADMIN_VIEWS = new Set([
  "admin_export", "admin_contacts", "admin_round2_choices", "admin_feedback_perception_surveys",
  "admin_participation_history", "admin_four_dimension_scores",
]);
let pool;
const signatures = new Map();

export function connectionOptions(connectionString) {
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const url = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("Invalid database protocol");
  if (/supabase\.(co|com)$/i.test(url.hostname)) throw new Error("Use a new PostgreSQL database, not the old Supabase database");
  if ([...url.searchParams.keys()].some((key) => key.startsWith("ssl"))) {
    throw new Error("Configure TLS with DATABASE_SSL and DATABASE_CA_FILE, not URL ssl parameters");
  }
  const tls = process.env.DATABASE_SSL || "verify-full";
  if (!["verify-full", "disable"].includes(tls)) throw new Error("Invalid DATABASE_SSL");
  if (tls === "disable" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("TLS may only be disabled for a local test database");
  }
  return {
    connectionString,
    ssl: tls === "disable" ? false : {
      rejectUnauthorized: true,
      ...(process.env.DATABASE_CA_FILE ? { ca: readFileSync(process.env.DATABASE_CA_FILE, "utf8") } : {}),
    },
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    application_name: "idea-evol-hk",
    types: {
      getTypeParser(oid, format) {
        if (format !== "binary" && oid === 1700) return Number;
        if (format !== "binary" && oid === 1184) return value => new Date(value).toISOString();
        return pg.types.getTypeParser(oid, format);
      },
    },
  };
}

export function databasePool() {
  if (!pool) {
    pool = new pg.Pool({ ...connectionOptions(process.env.DATABASE_URL), max: 10, idleTimeoutMillis: 30000 });
    pool.on("error", (error) => console.error("Database pool error", error.code || "unknown"));
  }
  return pool;
}
export async function closeDatabase() {
  if (pool) await pool.end();
  pool = undefined;
  signatures.clear();
}

async function query(sql, values) {
  try { return await databasePool().query(sql, values); }
  catch (error) {
    const status = error.code === "28000" ? 401
      : error.code === "23505" ? 409
      : ["22P02", "22007", "22008", "23514", "23502", "P0001"].includes(error.code) ? 400 : 503;
    // Do not expose database credentials, SQL, session tokens or internal details.
    const safe = new Error(status === 401 ? "Participant session is invalid"
      : status === 409 ? "Record already exists"
      : status === 400 ? "Invalid request or experiment state" : "Database temporarily unavailable");
    safe.status = status;
    safe.code = error.code;
    throw safe;
  }
}

export async function rpc(name, payload = {}) {
  if (!RPC_NAMES.has(name)) throw new Error("Unknown database operation");
  let signature = signatures.get(name);
  if (!signature) {
    const { rows } = await query(`SELECT p.proargnames[1:p.pronargs] AS names,
      ARRAY(SELECT format_type(t, NULL) FROM unnest(p.proargtypes::oid[]) t) AS types,
      p.proretset AS is_set, p.prorettype::regtype::text AS return_type
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public' AND p.proname = $1`, [name]);
    if (rows.length !== 1) throw new Error(`Expected one database signature for ${name}`);
    signature = rows[0];
    signatures.set(name, signature);
  }
  const names = signature.names || [];
  if (Object.keys(payload).length !== names.length || names.some((key) => !Object.hasOwn(payload, key))) {
    throw new Error(`Invalid arguments for ${name}`);
  }
  const values = names.map((key, index) => {
    const value = payload[key];
    return signature.types[index] === "jsonb" && value != null ? JSON.stringify(value) : value;
  });
  const args = names.map((_, index) => `$${index + 1}::${signature.types[index]}`).join(", ");
  const { rows } = await query(`SELECT * FROM public.${name}(${args})`, values);
  return signature.is_set ? rows : rows[0]?.[name] ?? null;
}

export async function validParticipantSession(participantId, tokenHash) {
  const { rows } = await query("SELECT public.valid_participant_session($1::uuid, $2::text) AS valid", [participantId, tokenHash]);
  return rows[0].valid;
}

export async function readAdminView(view, direction = "asc") {
  if (!ADMIN_VIEWS.has(view) || !["asc", "desc"].includes(direction)) throw new Error("Invalid export query");
  // A single SELECT avoids unstable offset pagination during concurrent writes.
  const order = view === "admin_export" ? ` ORDER BY participant_created_at ${direction}, participant_id, round ASC` : "";
  const { rows } = await query(`SELECT * FROM public.${view}${order}`);
  return rows;
}
