// Students' own Cloudinary accounts, used to upload their task screenshots.
//
// - Credentials are encrypted at rest (AES-256-GCM, key from CREDENTIALS_SECRET, falling back to a
//   key derived from ADMIN_TOKEN) in a collection the generic /api/:table routes can never reach.
// - The API secret is never returned: responses show the cloud name, a masked API key and the status.
// - Credentials are checked against Cloudinary (Admin API ping) before they are saved.
// - Uploads are signed on the server with the student's own secret, and every uploaded screenshot is
//   verified server-to-server in the student's own account before it is accepted (see peer.js).
import crypto from "node:crypto";

const ALGO = "aes-256-gcm";
const keyOf = () => crypto.createHash("sha256")
  .update(`s2s-student-cloud:${process.env.CREDENTIALS_SECRET || process.env.ADMIN_TOKEN || ""}`)
  .digest();

export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, keyOf(), iv);
  const data = Buffer.concat([cipher.update(String(text), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(b => b.toString("base64")).join(".");
}

export function decrypt(payload) {
  const [iv, tag, data] = String(payload).split(".").map(p => Buffer.from(p, "base64"));
  const decipher = crypto.createDecipheriv(ALGO, keyOf(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

const CLOUD_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const KEY_RE = /^\d{6,30}$/;
const SECRET_RE = /^[A-Za-z0-9_-]{10,100}$/;
const mask = key => (key ? `•••• ${String(key).slice(-4)}` : "");

/** Checks credentials with Cloudinary's Admin API. Returns "" when they work, otherwise a readable reason. */
export async function pingCloudinary({ cloud_name, api_key, api_secret }) {
  const base = (process.env.CLOUDINARY_API_BASE || "https://api.cloudinary.com").replace(/\/$/, "");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetch(`${base}/v1_1/${encodeURIComponent(cloud_name)}/ping`, {
      headers: { Authorization: `Basic ${Buffer.from(`${api_key}:${api_secret}`).toString("base64")}` },
      signal: ctrl.signal,
    });
    if (r.ok) return "";
    if (r.status === 401) return "Cloudinary rejected the API key or secret.";
    if (r.status === 404) return "No Cloudinary account was found with that cloud name.";
    if (r.status === 420 || r.status === 429) return "Cloudinary is rate limiting requests. Try again in a minute.";
    return `Cloudinary answered with an error (HTTP ${r.status}).`;
  } catch {
    return "Could not reach Cloudinary. Check your internet connection and try again.";
  } finally {
    clearTimeout(timer);
  }
}

export function createStudentCloud({ collections, send, readBody, isObject, getSessionStudent }) {
  const store = collections.student_cloud_credentials;
  const tests = new Map(); // studentId -> timestamps (connection tests per hour)

  async function setup() {
    await store.createIndex({ studentId: 1 }, { unique: true });
  }

  const view = doc => ({
    configured: !!doc,
    cloud_name: doc?.cloud_name ?? "",
    api_key: mask(doc ? decrypt(doc.api_key_enc) : ""),
    status: doc?.status ?? "not_configured", // ok | failed | not_configured
    last_error: doc?.last_error ?? "",
    verified_at: doc?.verified_at ?? null,
    updated_at: doc?.updated_at ?? null,
  });

  /** The student's working Cloudinary credentials (decrypted), or null. Server-side use only. */
  async function credentialsFor(studentId) {
    const doc = await store.findOne({ studentId });
    if (!doc || doc.status !== "ok") return null;
    return { cloud_name: doc.cloud_name, api_key: decrypt(doc.api_key_enc), api_secret: decrypt(doc.api_secret_enc) };
  }

  const limited = studentId => {
    const now = Date.now();
    const list = (tests.get(studentId) ?? []).filter(t => now - t < 3600_000);
    list.push(now);
    tests.set(studentId, list);
    return list.length > 20;
  };

  /** /api/student/cloudinary[/test]. Returns true when it answered. */
  async function handle(req, res, parts) {
    if (parts[1] !== "api" || parts[2] !== "student" || parts[3] !== "cloudinary") return false;
    const sub = parts[4] ?? "";
    if (parts.length > 5 || !["", "test"].includes(sub)) return false;
    const { student, error } = await getSessionStudent(req, res);
    if (!student) return send(res, 401, { error }), true;
    const studentId = student.studentId;

    if (!sub && req.method === "GET") return send(res, 200, view(await store.findOne({ studentId }))), true;

    if (!sub && req.method === "DELETE") {
      await store.deleteOne({ studentId });
      return send(res, 200, view(null)), true;
    }

    // PUT { cloud_name, api_key, api_secret } — secret may be left empty to keep the saved one.
    if (!sub && req.method === "PUT") {
      const body = await readBody(req);
      if (!isObject(body)) return send(res, 400, { error: "Invalid request" }), true;
      const existing = await store.findOne({ studentId });
      const cloud_name = String(body.cloud_name ?? "").trim();
      const api_key = String(body.api_key ?? "").trim() || (existing && body.keep_key ? decrypt(existing.api_key_enc) : "");
      const api_secret = String(body.api_secret ?? "").trim() || (existing ? decrypt(existing.api_secret_enc) : "");
      const fields = {};
      if (!CLOUD_RE.test(cloud_name)) fields.cloud_name = "Enter your Cloudinary cloud name (letters, numbers, - and _).";
      if (!KEY_RE.test(api_key)) fields.api_key = "Enter your Cloudinary API key (numbers only).";
      if (!SECRET_RE.test(api_secret)) fields.api_secret = "Enter your Cloudinary API secret.";
      if (Object.keys(fields).length) return send(res, 400, { error: Object.values(fields)[0], fields }), true;
      if (limited(studentId)) return send(res, 429, { error: "Too many connection tests. Please wait a while and try again." }), true;

      const problem = await pingCloudinary({ cloud_name, api_key, api_secret });
      if (problem) return send(res, 400, { error: problem, fields: { api_secret: problem } }), true;
      const now = new Date().toISOString();
      await store.updateOne(
        { studentId },
        {
          $set: { cloud_name, api_key_enc: encrypt(api_key), api_secret_enc: encrypt(api_secret), status: "ok", last_error: "", verified_at: now, updated_at: now },
          $setOnInsert: { studentId, created_at: now },
        },
        { upsert: true },
      );
      return send(res, 200, view(await store.findOne({ studentId }))), true;
    }

    // POST /test — re-checks the saved credentials and records the result.
    if (sub === "test" && req.method === "POST") {
      const doc = await store.findOne({ studentId });
      if (!doc) return send(res, 404, { error: "Add your Cloudinary details first." }), true;
      if (limited(studentId)) return send(res, 429, { error: "Too many connection tests. Please wait a while and try again." }), true;
      const problem = await pingCloudinary({ cloud_name: doc.cloud_name, api_key: decrypt(doc.api_key_enc), api_secret: decrypt(doc.api_secret_enc) });
      const now = new Date().toISOString();
      await store.updateOne({ studentId }, { $set: problem ? { status: "failed", last_error: problem, updated_at: now } : { status: "ok", last_error: "", verified_at: now, updated_at: now } });
      const result = view(await store.findOne({ studentId }));
      return send(res, problem ? 400 : 200, problem ? { error: problem, ...result } : result), true;
    }

    return send(res, 405, { error: "method not allowed" }), true;
  }

  return { setup, handle, credentialsFor };
}
