import pg from "pg";
import { readFile } from "node:fs/promises";
import { connectionOptions } from "../api/_database.js";
const url = new URL(process.env.MIGRATION_DATABASE_URL || "");
const name = decodeURIComponent(url.pathname.slice(1));
if (
  !/^idea_evol_hk(?:_[a-z0-9_]+)?$/.test(name) ||
  process.env.CONFIRM_NEW_DATABASE !== name
)
  throw new Error("Confirm the new database name");
const role = process.env.APP_DATABASE_ROLE || "idea_evol_app";
if (!/^[a-z][a-z0-9_]*$/.test(role)) throw new Error("Invalid role");
const client = new pg.Client(connectionOptions(url.toString()));
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(19270202)");
  const { rows } = await client.query(
    "SELECT rolsuper, rolcreaterole, rolcreatedb, rolbypassrls FROM pg_roles WHERE rolname=$1",
    [role],
  );
  if (rows.length !== 1 || Object.values(rows[0]).some(Boolean))
    throw new Error("Application role must be unprivileged");
  await client.query(
    await readFile(
      new URL("../database/classroom.sql", import.meta.url),
      "utf8",
    ),
  );
  await client.query(`GRANT USAGE ON SCHEMA classroom TO ${role}`);
  await client.query(
    `GRANT SELECT, INSERT, UPDATE ON classroom.sessions, classroom.participants TO ${role}`,
  );
  await client.query(`GRANT SELECT, INSERT ON classroom.decks, classroom.notes TO ${role}`);
  await client.query(
    `GRANT USAGE ON ALL SEQUENCES IN SCHEMA classroom TO ${role}`,
  );
  await client.query("COMMIT");
  console.log("Classroom schema ready; historical public tables untouched.");
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  await client.end();
}
