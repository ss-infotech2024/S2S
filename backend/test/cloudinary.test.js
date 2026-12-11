// Students' own Cloudinary accounts for screenshot uploads: credentials are tested before saving,
// stored encrypted, never returned, used to sign uploads, and uploads are verified in that account.
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import { MongoClient } from "mongodb";
import { cloudinarySignature } from "../server/peer.js";

const PORT = 8905, MOCK_PORT = 8915;
const BASE = `http://localhost:${PORT}`, MOCK = `http://localhost:${MOCK_PORT}`;
const DB = `s2s_cloud_${crypto.randomBytes(4).toString("hex")}`;
const admin = { "x-admin-token": process.env.ADMIN_TOKEN, "Content-Type": "application/json" };
const STUDENT_CLOUD = { cloud_name: "asha-cloud", api_key: "123456789012345", api_secret: "Sup3rSecret_value-XYZ" };

let server, mongo, db;
const ctx = {};

// Cloudinary stand-in: ping and resource lookups only succeed with the right account's key and secret.
const mock = http.createServer((req, res) => {
  const url = new URL(req.url, MOCK);
  const auth = Buffer.from(String(req.headers.authorization ?? "").replace(/^Basic /, ""), "base64").toString();
  const ping = url.pathname.match(/^\/v1_1\/([^/]+)\/ping$/);
  const resource = url.pathname.match(/^\/v1_1\/([^/]+)\/resources\/image\/upload\/(.+)$/);
  const cloud = ping?.[1] ?? resource?.[1];
  const valid = cloud === STUDENT_CLOUD.cloud_name && auth === `${STUDENT_CLOUD.api_key}:${STUDENT_CLOUD.api_secret}`;
  if (ping) {
    res.writeHead(cloud === "missing-cloud" ? 404 : valid ? 200 : 401, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(valid ? { status: "ok" } : { error: { message: "Invalid credentials" } }));
  }
  if (resource && valid) {
    const publicId = decodeURIComponent(resource[2]);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ public_id: publicId, format: "png", bytes: 4096, width: 1280, height: 720, secure_url: `https://res.cloudinary.com/${cloud}/image/upload/${publicId}.png` }));
  }
  res.writeHead(401); res.end();
});

async function api(path, { cookie, headers = {}, body, method = "GET" } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, data, text };
}
async function register(name) {
  const res = await fetch(`${BASE}/api/student-auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email: `${name.toLowerCase()}-${crypto.randomBytes(3).toString("hex")}@example.com`, phone: "9876543210", password: "Passw0rd123" }),
  });
  const data = await res.json();
  const cookie = res.headers.getSetCookie().find(c => c.startsWith("s2s_student_session=")).split(";")[0];
  await api(`/api/students/${data.student.studentId}/courses`, { method: "PUT", headers: admin, body: { courseIds: [ctx.mern.id] } });
  return { cookie, studentId: data.student.studentId };
}

before(async () => {
  mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  db = mongo.db(DB);
  await new Promise(r => mock.listen(MOCK_PORT, r));
  server = spawn(process.execPath, ["server/index.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env, PORT: String(PORT), MONGODB_DB: DB, SMTP_USER: "", STUDENT_PORTAL_URL: "", PEER_SWEEP_INTERVAL_MS: "0", PERF_LOG: "off",
      CLOUDINARY_API_BASE: MOCK, CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "",
      IMAGEKIT_PUBLIC_KEY: "", IMAGEKIT_PRIVATE_KEY: "", IMAGEKIT_URL_ENDPOINT: "", CREDENTIALS_SECRET: "test-credentials-secret",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", d => process.stderr.write(`[server] ${d}`));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 90000);
    server.stdout.on("data", d => { if (String(d).includes("API running")) { clearTimeout(timer); resolve(); } });
    server.on("exit", code => reject(new Error(`server exited with ${code}`)));
  });
  ctx.mern = (await api("/api/courses", { headers: admin })).data.find(c => c.slug === "fullstack-mern");
  ctx.asha = await register("Asha");
  ctx.ravi = await register("Ravi");
  ctx.day1 = (await api(`/api/student/courses/${ctx.mern.id}/tasks`, { cookie: ctx.asha.cookie })).data.tasks.find(t => t.type === "daily" && t.day === 1);
});

after(async () => {
  server?.kill();
  mock.close();
  await db?.dropDatabase();
  await mongo?.close();
});

test("without a Cloudinary account (and no platform account) uploads ask the student to set one up", async () => {
  const status = await api("/api/student/cloudinary", { cookie: ctx.asha.cookie });
  assert.equal(status.status, 200);
  assert.equal(status.data.configured, false);
  const cfg = (await api("/api/student/lms-config", { cookie: ctx.asha.cookie })).data;
  assert.equal(cfg.screenshots.provider, "none");
  const sig = await api(`/api/student/courses/${ctx.mern.id}/tasks/${ctx.day1.id}/upload-signature`, { method: "POST", cookie: ctx.asha.cookie });
  assert.equal(sig.status, 503);
  assert.equal(sig.data.code, "cloudinary_not_configured");
  assert.equal((await api("/api/student/cloudinary")).status, 401, "login required");
});

test("credentials are tested before saving; wrong ones are refused and nothing is stored", async () => {
  const bad = await api("/api/student/cloudinary", { method: "PUT", cookie: ctx.asha.cookie, body: { ...STUDENT_CLOUD, api_secret: "WrongSecret_12345" } });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /rejected the API key or secret/);
  const missing = await api("/api/student/cloudinary", { method: "PUT", cookie: ctx.asha.cookie, body: { ...STUDENT_CLOUD, cloud_name: "missing-cloud" } });
  assert.match(missing.data.error, /No Cloudinary account/);
  const invalid = await api("/api/student/cloudinary", { method: "PUT", cookie: ctx.asha.cookie, body: { cloud_name: "bad name!", api_key: "abc", api_secret: "x" } });
  assert.equal(invalid.status, 400);
  assert.ok(invalid.data.fields.cloud_name && invalid.data.fields.api_key && invalid.data.fields.api_secret);
  assert.equal(await db.collection("student_cloud_credentials").countDocuments(), 0);
});

test("valid credentials are saved encrypted and the secret is never returned", async () => {
  const saved = await api("/api/student/cloudinary", { method: "PUT", cookie: ctx.asha.cookie, body: STUDENT_CLOUD });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.configured, true);
  assert.equal(saved.data.status, "ok");
  assert.equal(saved.data.api_key, "•••• 2345");
  assert.ok(!saved.text.includes(STUDENT_CLOUD.api_secret) && !saved.text.includes(STUDENT_CLOUD.api_key));

  const doc = await db.collection("student_cloud_credentials").findOne({ studentId: ctx.asha.studentId });
  const raw = JSON.stringify(doc);
  assert.ok(!raw.includes(STUDENT_CLOUD.api_secret) && !raw.includes(STUDENT_CLOUD.api_key), "stored encrypted");
  // Not reachable through the generic admin table API either.
  assert.equal((await api("/api/student_cloud_credentials", { headers: admin })).status, 404);

  // Update without re-typing the secret keeps the saved one.
  const again = await api("/api/student/cloudinary", { method: "PUT", cookie: ctx.asha.cookie, body: { cloud_name: STUDENT_CLOUD.cloud_name, api_key: STUDENT_CLOUD.api_key, api_secret: "" } });
  assert.equal(again.status, 200);
  const tested = await api("/api/student/cloudinary/test", { method: "POST", cookie: ctx.asha.cookie });
  assert.equal(tested.status, 200);
  assert.ok(tested.data.verified_at);
});

test("uploads are signed with the student's own account and verified there before the submission is saved", async () => {
  const cfg = (await api("/api/student/lms-config", { cookie: ctx.asha.cookie })).data;
  assert.equal(cfg.screenshots.provider, "cloudinary");
  assert.equal(cfg.screenshots.own_cloudinary, true);

  await api(`/api/student/courses/${ctx.mern.id}/tasks/${ctx.day1.id}/start`, { method: "POST", cookie: ctx.asha.cookie });
  const sig = await api(`/api/student/courses/${ctx.mern.id}/tasks/${ctx.day1.id}/upload-signature`, { method: "POST", cookie: ctx.asha.cookie });
  assert.equal(sig.status, 200);
  assert.equal(sig.data.account, "student");
  assert.equal(sig.data.upload_url, `https://api.cloudinary.com/v1_1/${STUDENT_CLOUD.cloud_name}/image/upload`);
  assert.equal(sig.data.fields.api_key, STUDENT_CLOUD.api_key);
  assert.ok(!sig.text.includes(STUDENT_CLOUD.api_secret), "secret never sent");
  const { signature, api_key, ...signed } = sig.data.fields;
  assert.equal(signature, cloudinarySignature(signed, STUDENT_CLOUD.api_secret));

  const submit = screenshots => api(`/api/student/courses/${ctx.mern.id}/tasks/${ctx.day1.id}/submission`, {
    method: "POST", cookie: ctx.asha.cookie, body: { github_url: "https://github.com/asha/day1", screenshots },
  });
  // Images outside this task's folder are refused.
  assert.match((await submit([{ source: "upload", provider: "cloudinary", public_id: "someone-else/shot" }])).data.error, /does not belong/);
  const ok = await submit([
    { source: "upload", provider: "cloudinary", public_id: `${sig.data.folder}/home` },
    { source: "upload", provider: "cloudinary", public_id: `${sig.data.folder}/form` },
  ]);
  assert.equal(ok.status, 200);
  const shots = ok.data.task.submission.screenshots;
  assert.equal(shots.length, 2);
  assert.equal(shots[0].url, `https://res.cloudinary.com/${STUDENT_CLOUD.cloud_name}/image/upload/${sig.data.folder}/home.png`);
  const stored = await db.collection("task_submissions").findOne({ task_id: ctx.day1.id, studentId: ctx.asha.studentId });
  assert.deepEqual(stored.screenshots.map(s => s.account), ["student", "student"], "saved with the submission");
});

test("another student can't use someone else's Cloudinary account", async () => {
  assert.equal((await api("/api/student/cloudinary", { cookie: ctx.ravi.cookie })).data.configured, false);
  const sig = await api(`/api/student/courses/${ctx.mern.id}/tasks/${ctx.day1.id}/upload-signature`, { method: "POST", cookie: ctx.ravi.cookie });
  assert.equal(sig.status, 503);
  await api(`/api/student/courses/${ctx.mern.id}/tasks/${ctx.day1.id}/start`, { method: "POST", cookie: ctx.ravi.cookie });
  const r = await api(`/api/student/courses/${ctx.mern.id}/tasks/${ctx.day1.id}/submission`, {
    method: "POST", cookie: ctx.ravi.cookie, body: { github_url: "https://github.com/ravi/day1", screenshots: [{ source: "upload", provider: "cloudinary", public_id: "s2s-task-screenshots/x/home" }] },
  });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /Set up your Cloudinary account/);
});

test("a student can remove their Cloudinary connection", async () => {
  const removed = await api("/api/student/cloudinary", { method: "DELETE", cookie: ctx.asha.cookie });
  assert.equal(removed.data.configured, false);
  assert.equal(await db.collection("student_cloud_credentials").countDocuments({ studentId: ctx.asha.studentId }), 0);
  // Already-submitted screenshots stay.
  const stored = await db.collection("task_submissions").findOne({ task_id: ctx.day1.id, studentId: ctx.asha.studentId });
  assert.equal(stored.screenshots.length, 2);
});
