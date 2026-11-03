import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = normalize(join(fileURLToPath(new URL("..", import.meta.url))));
const port = Number(process.env.PORT || 3000);
const apiRoutes = new Set(["participants", "submissions", "feedback", "decision", "survey", "idea-survey", "events", "contact-email", "speech-token", "admin"]);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

async function parseBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return {};
  }
}

async function serveApi(request, response, route) {
  request.body = await parseBody(request);
  response.status = (code) => {
    response.statusCode = code;
    return response;
  };
  const module = await import(`../api/${route}.js`);
  await module.default(request, response);
}

async function serveStatic(response, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = normalize(join(root, decodeURIComponent(requested)));
  const rootPrefix = root.endsWith("/") ? root : `${root}/`;
  if (filePath !== root && !filePath.startsWith(rootPrefix)) {
    response.writeHead(403).end("Forbidden");
    return;
  }
  try {
    const details = await stat(filePath);
    if (!details.isFile()) throw new Error("Not a file");
    const body = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": mimeTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, `http://${request.headers.host || `localhost:${port}`}`);
    const match = url.pathname.match(/^\/api\/([a-z-]+)$/);
    if (match && apiRoutes.has(match[1])) {
      await serveApi(request, response, match[1]);
      return;
    }
    await serveStatic(response, url.pathname);
  } catch (error) {
    console.error(error);
    if (!response.headersSent) response.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: "local_server_error" }));
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Local app: http://localhost:${port}`);
});
