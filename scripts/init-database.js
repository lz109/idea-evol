import pg from "pg";
import { readdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { connectionOptions, RPC_NAMES, ADMIN_VIEWS } from "../api/_database.js";

export function adaptMigration(sql) {
  // These historical files contain PostgreSQL business logic plus Supabase ACLs.
  // Only top-level ACL / PostgREST statements are removed; functions are retained.
  return sql
    .replace(/^revoke\b[^;]*;/gmi, "")
    .replace(/^grant\b[^;]*;/gmi, "")
    .replace(/^notify pgrst,[^;]*;/gmi, "");
}

export async function initializeDatabase() {
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error("MIGRATION_DATABASE_URL is required (separate owner account)");
  const database = decodeURIComponent(new URL(connectionString).pathname.slice(1));
  if (!/^idea_evol_hk(?:_[a-z0-9_]+)?$/.test(database) || process.env.CONFIRM_NEW_DATABASE !== database) {
    throw new Error("Use a new idea_evol_hk database and set CONFIRM_NEW_DATABASE to its exact name");
  }
  const role = process.env.APP_DATABASE_ROLE || "idea_evol_app";
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(role)) throw new Error("Invalid application role");
  const files = (await readdir(new URL("../supabase/migrations/", import.meta.url))).filter(f => f.endsWith(".sql")).sort();
  const migrations = await Promise.all(files.map(async name => ({ name, sql: await readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), "utf8") })));
  const extra = await readFile(new URL("../database/postgres.sql", import.meta.url), "utf8");
  const checksum = createHash("sha256").update(migrations.map(m => m.name + m.sql).join("\n") + extra + adaptMigration.toString()).digest("hex");
  const client = new pg.Client(connectionOptions(connectionString));
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(19270201)");
    const { rows: roles } = await client.query(`SELECT r.rolsuper, r.rolbypassrls, r.rolcreatedb, r.rolcreaterole,
      r.rolname = current_user AS is_owner,
      EXISTS (SELECT 1 FROM pg_auth_members WHERE member = r.oid) AS has_memberships
      FROM pg_roles r WHERE r.rolname = $1`, [role]);
    if (roles.length !== 1 || Object.values(roles[0]).some(Boolean)) {
      throw new Error("Create a separate ordinary application role, without elevated privileges or role memberships");
    }
    await client.query("REVOKE CREATE ON SCHEMA public FROM PUBLIC");
    const schemaAccess = await client.query("SELECT has_schema_privilege($1, 'public', 'CREATE') AS can_create", [role]);
    if (schemaAccess.rows[0].can_create) {
      throw new Error("Application role can create in public; have the RDS administrator revoke CREATE ON SCHEMA public FROM PUBLIC and the application role");
    }
    const marker = await client.query("SELECT to_regclass('public.idea_evol_installation') AS installed");
    if (marker.rows[0].installed) {
      const previous = await client.query("SELECT checksum, app_role FROM public.idea_evol_installation");
      if (previous.rows.length !== 1 || previous.rows[0].checksum !== checksum || previous.rows[0].app_role !== role) {
        throw new Error("Installed schema differs; use a reviewed incremental migration, not re-initialization");
      }
      await client.query("ROLLBACK");
      console.log("Database already initialized; no changes made.");
      return;
    }
    const existing = await client.query(`SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%'
      AND c.relkind IN ('r','p','v','m','S','f') LIMIT 1`);
    if (existing.rowCount) throw new Error("Refusing to initialize a non-empty database");
    await client.query("REVOKE CREATE ON SCHEMA public FROM PUBLIC");
    for (const migration of migrations) {
      await client.query(adaptMigration(migration.sql));
      console.log(`Applied ${migration.name}`);
    }
    await client.query(extra);
    await client.query("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC");
    await client.query("REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC");
    await client.query("REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC");
    await client.query("ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC");
    await client.query(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    const { rows: functions } = await client.query(`SELECT p.oid::regprocedure::text AS signature
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname = ANY($1::text[])`, [[...RPC_NAMES, "valid_participant_session"]]);
    if (functions.length !== RPC_NAMES.size + 1) throw new Error("Unexpected function signatures");
    for (const fn of functions) {
      await client.query(`ALTER FUNCTION ${fn.signature} SET search_path = public, pg_temp`);
      await client.query(`GRANT EXECUTE ON FUNCTION ${fn.signature} TO "${role}"`);
    }
    for (const view of ADMIN_VIEWS) await client.query(`GRANT SELECT ON public.${view} TO "${role}"`);
    await client.query("CREATE TABLE public.idea_evol_installation (checksum text NOT NULL, app_role text NOT NULL, installed_at timestamptz NOT NULL DEFAULT now())");
    await client.query("INSERT INTO public.idea_evol_installation(checksum, app_role) VALUES ($1,$2)", [checksum, role]);
    await client.query("COMMIT");
    console.log("New database initialized. No old data was imported.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { await client.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  initializeDatabase().catch(error => {
    console.error("Database initialization failed:", error.message);
    process.exitCode = 1;
  });
}
