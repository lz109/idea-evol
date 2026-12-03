import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createAppServer } from "../scripts/server.js";
import { connectionOptions, rpc, readAdminView } from "../api/_database.js";
import { requireAdmin, requestIp, validateOrigin } from "../api/_lib.js";

test("reject untrusted database targets and operations before connecting", async () => {
  assert.throws(() => connectionOptions("postgresql://x@old.supabase.co/postgres"));
  assert.throws(() => connectionOptions("postgresql://x@db.example/new?sslmode=no-verify"));
  await assert.rejects(rpc("drop table participants", {}));
  await assert.rejects(readAdminView("participants"));
});

test("admin Unicode token cannot crash timing-safe comparison; proxy headers are opt-in", () => {
  process.env.ADMIN_EXPORT_TOKEN = "aa";
  assert.throws(() => requireAdmin({ headers: { authorization: "Bearer 中文" } }), { status: 401 });
  delete process.env.TRUST_PROXY;
  assert.equal(requestIp({ headers: { "x-forwarded-for": "forged" }, socket: { remoteAddress: "127.0.0.1" } }), "127.0.0.1");
  process.env.NODE_ENV = "production";
  process.env.APP_ORIGIN = "https://valid.example";
  assert.throws(() => validateOrigin({ headers: { origin: "https://evil.example", host: "evil.example" } }), { status: 403 });
  validateOrigin({ headers: { origin: "https://valid.example" } });
  delete process.env.NODE_ENV;
});

test("production server serves only public assets and bounds JSON requests", async () => {
  const server = createAppServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${origin}/`)).status, 200);
    assert.equal((await fetch(`${origin}/healthz`)).status, 200);
    for (const path of ["/.env.local", "/.git/config", "/api/_database.js", "/package.json", "/scripts/server.js", "/supabase/migrations/001_initial.sql"]) {
      assert.equal((await fetch(origin + path)).status, 404, path);
    }
    assert.equal((await fetch(`${origin}/api/classroom?admin=1`)).status, 401);
    const invalid = await fetch(`${origin}/api/classroom`, { method: "POST", body: "{broken" });
    assert.equal(invalid.status, 400);
    const oversized = await fetch(`${origin}/api/classroom`, { method: "POST", body: "x".repeat(70000) });
    assert.equal(oversized.status, 413);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
