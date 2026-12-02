import crypto from "node:crypto";

// Checks the session cookie set by the hub login service (hub/server/auth.mjs).
// The token is base64url(payload).base64url(HMAC-SHA256); AUTH_SECRET must match the hub's.
const COOKIE = "hub_session";

function readCookie(request, name) {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

// { userId, first } for a genuine, unexpired token, otherwise null.
export function getSessionUser(request) {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("AUTH_SECRET is not set (see .env.example)");
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data.exp !== "number" || data.exp < Date.now() / 1000) return null;
    return typeof data.sub === "string" ? { userId: data.sub, first: data.first === true } : null;
  } catch {
    return null;
  }
}
