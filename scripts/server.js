import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { closeDatabase, databasePool } from "../api/_database.js";
import { assertConfigured } from "../api/_lib.js";

const staticFiles = new Map([
  ["/assets/post-class-survey-qr.png", ["assets/post-class-survey-qr.png", "image/png"]],
  ["/classroom-language.js", ["classroom-language.js", "text/javascript"]],
  ["/solution", ["index.html", "text/html"]],
  ["/formulation", ["index.html", "text/html"]],
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/admin.html", ["admin.html", "text/html"]],
  ["/admin.css", ["admin.css", "text/css"]],
  ["/styles.css", ["styles.css", "text/css"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/admin.js", ["admin.js", "text/javascript"]],
  ["/i18n.js", ["i18n.js", "text/javascript"]],
  [
    "/vendor/azure-speech-sdk.js",
    ["vendor/azure-speech-sdk.js", "text/javascript"],
  ],
  ["/fonts/dm-sans-latin.woff2", ["fonts/dm-sans-latin.woff2", "font/woff2"]],
  [
    "/fonts/dm-sans-latin-ext.woff2",
    ["fonts/dm-sans-latin-ext.woff2", "font/woff2"],
  ],
  [
    "/fonts/dm-mono-400-latin.woff2",
    ["fonts/dm-mono-400-latin.woff2", "font/woff2"],
  ],
  [
    "/fonts/dm-mono-500-latin.woff2",
    ["fonts/dm-mono-500-latin.woff2", "font/woff2"],
  ],
]);
const routes = new Set(["classroom", "decks"]);
const bodyLimit = 64 * 1024;

async function body(request, limit = bodyLimit) {
  if (Number(request.headers["content-length"]) > limit)
    throw Object.assign(new Error(), { status: 413 });
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error(), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error(), { status: 400 });
  }
}

export function createAppServer() {
  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Cache-Control", "no-store");
    try {
      const url = new URL(request.url, "http://localhost");
      if (
        ["/healthz", "/readyz"].includes(url.pathname) &&
        request.method === "GET"
      ) {
        if (url.pathname === "/readyz") await databasePool().query("SELECT 1");
        response
          .writeHead(200, { "Content-Type": "application/json" })
          .end(
            JSON.stringify({
              ok: true,
              deploymentSha: process.env.DEPLOYMENT_SHA || null,
            }),
          );
        return;
      }
      const match = url.pathname.match(/^\/api\/([a-z-]+)$/);
      if (match && routes.has(match[1])) {
        request.query = Object.fromEntries(url.searchParams);
        request.body = await body(request, match[1] === "decks" ? 15 * 1024 * 1024 : bodyLimit);
        response.status = (code) => {
          response.statusCode = code;
          return response;
        };
        const module = await import(`../api/${match[1]}.js`);
        await module.default(request, response);
        return;
      }
      const file = staticFiles.get(url.pathname);
      if (!file) {
        response.writeHead(404).end("Not found");
        return;
      }
      if (!["GET", "HEAD"].includes(request.method)) {
        response.writeHead(405, { Allow: "GET, HEAD" }).end();
        return;
      }
      const data = await readFile(new URL(`../${file[0]}`, import.meta.url));
      response.writeHead(200, { "Content-Type": `${file[1]}; charset=utf-8` });
      response.end(request.method === "HEAD" ? undefined : data);
    } catch (error) {
      if (!response.headersSent)
        response.writeHead(error.status || 503, {
          "Content-Type": "application/json",
        });
      response.end(
        JSON.stringify({
          error:
            error.status === 413
              ? "body_too_large"
              : error.status === 400
                ? "invalid_json"
                : "service_unavailable",
        }),
      );
    }
  });
}

export function startServer() {
  if (process.env.NODE_ENV === "production") {
    assertConfigured();
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(process.env.CLASSROOM_SESSION_ID || ""))
      throw new Error("CLASSROOM_SESSION_ID is required in production");
    if (
      process.env.AI_MODE === "mock" ||
      !process.env.DEEPSEEK_MODEL ||
      !process.env.DEEPSEEK_API_KEY
    )
      throw new Error(
        "Production requires a configured DeepSeek model and API key",
      );
    if (!/^https:\/\//.test(process.env.APP_ORIGIN || ""))
      throw new Error("APP_ORIGIN must use HTTPS in production");
    for (const key of ["ADMIN_EXPORT_TOKEN", "IP_HASH_SALT"]) {
      if ((process.env[key] || "").length < 32)
        throw new Error(`${key} must contain at least 32 characters`);
    }
  }
  const server = createAppServer();
  server.requestTimeout = 90000;
  server.headersTimeout = 15000;
  server.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
    () => console.log("Idea Evol server listening"),
  );
  const shutdown = () => {
    const deadline = setTimeout(() => process.exit(1), 95000);
    deadline.unref();
    server.close(async () => {
      await closeDatabase();
      clearTimeout(deadline);
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  startServer();
