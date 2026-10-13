import crypto from "node:crypto";

const required = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "IP_HASH_SALT"];

export function assertConfigured() {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    const error = new Error(`Missing server configuration: ${missing.join(", ")}`);
    error.status = 503;
    throw error;
  }
}

export function json(response, status, body) {
  response.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(body));
}

export function allowMethod(request, response, methods) {
  if (!methods.includes(request.method)) {
    response.setHeader("Allow", methods.join(", "));
    json(response, 405, { error: "method_not_allowed" });
    return false;
  }
  return true;
}

export function validateOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return;
  const forwardedProto = String(request.headers["x-forwarded-proto"] || "https").split(",")[0];
  const allowed = new Set([
    process.env.APP_ORIGIN,
    request.headers.host ? `${forwardedProto}://${request.headers.host}` : null,
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ].filter(Boolean));
  if (!allowed.has(origin)) {
    const error = new Error("Origin not allowed");
    error.status = 403;
    throw error;
  }
}

export function cleanText(value, maxLength = 1000) {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\u0000/g, "").slice(0, maxLength);
}

export function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function randomToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function requestIp(request) {
  const forwarded = request.headers["x-forwarded-for"];
  return String(Array.isArray(forwarded) ? forwarded[0] : forwarded || request.socket?.remoteAddress || "unknown")
    .split(",")[0].trim();
}

async function supabaseFetch(path, options = {}, attempts = 3) {
  assertConfigured();
  const url = `${process.env.SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${path}`;
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: options.signal || AbortSignal.timeout(15_000),
        headers: {
          apikey: process.env.SUPABASE_SECRET_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}`,
          "Content-Type": "application/json",
          ...options.headers,
        },
      });
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      if (!response.ok) {
        const error = new Error(data?.message || data?.hint || `Database request failed (${response.status})`);
        error.status = response.status >= 500 ? 502 : response.status;
        error.details = data;
        if (response.status < 500) throw error;
        lastError = error;
      } else {
        return data;
      }
    } catch (error) {
      lastError = error;
      if (error.status && error.status < 500) throw error;
    }
    if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, 120 * (attempt + 1)));
  }
  throw lastError || new Error("Database unavailable");
}

export function rpc(name, payload) {
  return supabaseFetch(`rpc/${name}`, { method: "POST", body: JSON.stringify(payload) });
}

export function select(path) {
  return supabaseFetch(path, { method: "GET" });
}

export async function selectAll(path, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const page = await supabaseFetch(path, {
      method: "GET",
      headers: { Range: `${from}-${from + pageSize - 1}` },
    });
    rows.push(...(page || []));
    if (!page || page.length < pageSize) return rows;
  }
}

export async function rateLimit(request, action, limit, windowSeconds) {
  const key = sha256(`${process.env.IP_HASH_SALT}:${requestIp(request)}`);
  const allowed = await rpc("consume_rate_limit", {
    p_key: key, p_action: action, p_limit: limit, p_window_seconds: windowSeconds,
  });
  if (!allowed) {
    const error = new Error("Too many requests. Please wait and try again.");
    error.status = 429;
    throw error;
  }
}

export function participantAuth(request) {
  const participantId = cleanText(request.headers["x-participant-id"], 36);
  const auth = String(request.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!participantId || !token) {
    const error = new Error("Participant session required");
    error.status = 401;
    throw error;
  }
  return { participantId, tokenHash: sha256(token) };
}

export function handleError(response, error) {
  console.error(error);
  json(response, error.status || 500, {
    error: error.status === 429 ? "rate_limited" : error.status === 401 ? "unauthorized" : "request_failed",
    message: error.status && error.status < 500 ? error.message : "The service is temporarily unavailable.",
  });
}

export function requireAdmin(request) {
  const expected = process.env.ADMIN_EXPORT_TOKEN || "";
  const auth = String(request.headers.authorization || "");
  const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!expected || !supplied || expected.length !== supplied.length ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) {
    const error = new Error("Admin access required");
    error.status = 401;
    throw error;
  }
}
