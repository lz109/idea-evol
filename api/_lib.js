import crypto from "node:crypto";

import { rpc } from "./_database.js";
export { rpc, readAdminView, validParticipantSession } from "./_database.js";

const required = ["DATABASE_URL", "IP_HASH_SALT"];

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
  const allowed = new Set([process.env.APP_ORIGIN]);
  if (process.env.NODE_ENV !== "production") {
    for (const host of ["localhost", "127.0.0.1"]) {
      for (const port of [3000, 4173]) allowed.add(`http://${host}:${port}`);
    }
  }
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
  const forwarded = process.env.TRUST_PROXY === "1" ? request.headers["x-forwarded-for"] : null;
  return String(Array.isArray(forwarded) ? forwarded[0] : forwarded || request.socket?.remoteAddress || "unknown")
    .split(",")[0].trim();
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
  console.error("API failure", { status: error.status || 500, code: error.code || "unknown" });
  json(response, error.status || 500, {
    error: error.status === 429 ? "rate_limited" : error.status === 401 ? "unauthorized" : "request_failed",
    message: error.status && error.status < 500 ? error.message : "The service is temporarily unavailable.",
  });
}

export function requireAdmin(request) {
  const expected = process.env.ADMIN_EXPORT_TOKEN || "";
  const auth = String(request.headers.authorization || "");
  const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  if (!expected || !supplied || expectedBytes.length !== suppliedBytes.length ||
      !crypto.timingSafeEqual(expectedBytes, suppliedBytes)) {
    const error = new Error("Admin access required");
    error.status = 401;
    throw error;
  }
}
