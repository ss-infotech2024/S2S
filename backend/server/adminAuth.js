// Admin panel sign-in with a server-side session in an HttpOnly cookie — the same pattern as student
// sessions — so no admin secret is ever shipped in the admin panel's JavaScript.
// The login ID and password live only in backend/.env (ADMIN_LOGIN_ID + ADMIN_PASSWORD_HASH or ADMIN_PASSWORD).
// The x-admin-token header keeps working for server-side scripts and the test suite.
import crypto from "node:crypto";
import bcrypt from "bcryptjs";

export const ADMIN_COOKIE = "s2s_admin_session";
const TTL_MS = 8 * 60 * 60 * 1000;          // absolute session lifetime
const IDLE_MS = 2 * 60 * 60 * 1000;         // signed out after this long without a request
const TOUCH_MS = 60 * 1000;                 // how often lastSeenAt is refreshed
const MAX_FAILS = 5;
const LOCK_MS = 15 * 60 * 1000;

const sha256 = v => crypto.createHash("sha256").update(v).digest("hex");
const sameText = (a, b) => {
  const x = Buffer.from(sha256(String(a))), y = Buffer.from(sha256(String(b)));
  return crypto.timingSafeEqual(x, y);
};

/** Reads the admin credentials from the environment. Returns null when sign-in is not configured. */
export function adminCredentials(env = process.env) {
  const id = String(env.ADMIN_LOGIN_ID ?? "").trim();
  const hash = String(env.ADMIN_PASSWORD_HASH ?? "").trim();
  const plain = String(env.ADMIN_PASSWORD ?? "");
  if (!id || (!hash && !plain)) return null;
  return { id, hash, plain, fingerprint: sha256(`${id}\n${hash || sha256(plain)}`) };
}

export function createAdminAuth({ sessions, send, readBody, isObject, parseCookies, cookieAttrs, trustProxy = false }) {
  const fails = new Map(); // key -> { n, until }
  // Valid sessions are remembered briefly so admin pages don't pay a database round trip per request.
  // Sign-out clears the entry here; expiry and credential changes are still checked on every use.
  const cache = new Map(); // sessionHash -> { session, checkedAt }
  const CACHE_MS = 30_000;
  const cookie = (value, maxAge) => `${ADMIN_COOKIE}=${value}; HttpOnly; Path=/api; ${cookieAttrs}; Max-Age=${maxAge}`;
  const clientIp = req => (trustProxy && String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim()) || req.socket.remoteAddress || "?";

  async function setup() {
    await sessions.createIndex({ sessionHash: 1 }, { unique: true });
    // MongoDB removes expired sessions by itself.
    await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    if (!adminCredentials()) console.warn("Admin sign-in is not configured: set ADMIN_LOGIN_ID and ADMIN_PASSWORD_HASH in .env");
    else if (!process.env.ADMIN_PASSWORD_HASH) console.warn("ADMIN_PASSWORD is plain text in .env; prefer ADMIN_PASSWORD_HASH (see .env.example)");
  }

  /** True when the request carries a valid, unexpired admin session cookie. */
  async function resolve(req) {
    const sid = parseCookies(req)[ADMIN_COOKIE];
    if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return false;
    const creds = adminCredentials();
    const hash = sha256(sid);
    const now = Date.now();
    const hit = cache.get(hash);
    if (hit && now - hit.checkedAt < CACHE_MS && creds && hit.session.fingerprint === creds.fingerprint && hit.session.expiresAt.getTime() > now) return true;
    const s = await sessions.findOne({ sessionHash: hash });
    if (!s) { cache.delete(hash); return false; }
    // Changing the admin login ID or password signs every existing session out.
    if (!creds || s.fingerprint !== creds.fingerprint || s.expiresAt.getTime() <= now || s.lastSeenAt.getTime() + IDLE_MS <= now) {
      await sessions.deleteOne({ _id: s._id });
      cache.delete(hash);
      return false;
    }
    if (now - s.lastSeenAt.getTime() > TOUCH_MS) await sessions.updateOne({ _id: s._id }, { $set: { lastSeenAt: new Date(now) } });
    cache.set(hash, { session: s, checkedAt: now });
    if (cache.size > 1000) cache.delete(cache.keys().next().value);
    return true;
  }

  const locked = key => {
    const f = fails.get(key);
    if (!f) return 0;
    if (f.until && f.until > Date.now()) return Math.ceil((f.until - Date.now()) / 1000);
    if (f.until) fails.delete(key);
    return 0;
  };
  const failed = key => {
    const f = fails.get(key) ?? { n: 0, until: 0 };
    f.n += 1;
    if (f.n >= MAX_FAILS) { f.n = 0; f.until = Date.now() + LOCK_MS; }
    fails.set(key, f);
  };

  /** Handles /api/admin-auth/{login,me,logout}. Returns true when it answered. */
  async function handle(req, res, parts, isAdmin) {
    if (parts[1] !== "api" || parts[2] !== "admin-auth" || parts.length !== 4) return false;
    const action = parts[3];
    const origin = req.headers.origin || null;

    if (action === "me" && req.method === "GET") {
      return send(res, isAdmin(req) ? 200 : 401, isAdmin(req) ? { ok: true } : { error: "Please sign in" }, origin), true;
    }

    if (action === "logout" && req.method === "POST") {
      const sid = parseCookies(req)[ADMIN_COOKIE];
      if (sid && /^[a-f0-9]{64}$/.test(sid)) {
        cache.delete(sha256(sid));
        await sessions.deleteOne({ sessionHash: sha256(sid) });
      }
      return send(res, 200, { ok: true }, origin, { "Set-Cookie": cookie("", 0) }), true;
    }

    if (action === "login" && req.method === "POST") {
      const creds = adminCredentials();
      if (!creds) return send(res, 503, { error: "Admin sign-in is not set up on the server (ADMIN_LOGIN_ID / ADMIN_PASSWORD_HASH)." }, origin), true;
      const body = await readBody(req).catch(() => null);
      const id = isObject(body) && typeof body.id === "string" ? body.id.trim().slice(0, 200) : "";
      const password = isObject(body) && typeof body.password === "string" ? body.password.slice(0, 200) : "";
      const ipKey = `ip:${clientIp(req)}`;
      const wait = locked(ipKey);
      if (wait) return send(res, 429, { error: `Too many attempts. Try again in ${Math.ceil(wait / 60)} minute(s).` }, origin, { "Retry-After": String(wait) }), true;

      const idOk = sameText(id, creds.id);
      const pwOk = creds.hash ? await bcrypt.compare(password, creds.hash).catch(() => false) : sameText(password, creds.plain);
      if (!idOk || !pwOk) {
        failed(ipKey);
        return send(res, 401, { error: "Login ID or password is incorrect." }, origin), true;
      }
      fails.delete(ipKey);

      const sid = crypto.randomBytes(32).toString("hex");
      const now = new Date();
      await sessions.insertOne({
        sessionHash: sha256(sid), fingerprint: creds.fingerprint, ip: clientIp(req),
        createdAt: now, lastSeenAt: now, expiresAt: new Date(now.getTime() + TTL_MS),
      });
      return send(res, 200, { ok: true }, origin, { "Set-Cookie": cookie(sid, Math.floor(TTL_MS / 1000)) }), true;
    }

    return send(res, 405, { error: "method not allowed" }, origin), true;
  }

  return { setup, resolve, handle };
}
