// Admin panel sign-in: server-checked credentials, HttpOnly session cookie, logout, lockout,
// and the guarantee that the session is not reachable through the generic table API.
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { MongoClient } from "mongodb";

const PORT = 8903;
const BASE = `http://localhost:${PORT}`;
const DB = `s2s_adminauth_${crypto.randomBytes(4).toString("hex")}`;
const LOGIN_ID = "trainer-admin";
const PASSWORD = `Pw-${crypto.randomBytes(6).toString("hex")}`;

let server, mongo, db;

async function api(path, { cookie, body, method = "GET", headers = {} } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, data, text, res };
}
const adminCookie = res => res.headers.getSetCookie().find(c => c.startsWith("s2s_admin_session="));

before(async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI must be set in backend/.env");
  mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  db = mongo.db(DB);
  server = spawn(process.execPath, ["server/index.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env, PORT: String(PORT), MONGODB_DB: DB, SMTP_USER: "", STUDENT_PORTAL_URL: "", PEER_SWEEP_INTERVAL_MS: "0", PERF_LOG: "off",
      ADMIN_LOGIN_ID: LOGIN_ID, ADMIN_PASSWORD_HASH: await bcrypt.hash(PASSWORD, 10), ADMIN_PASSWORD: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", d => process.stderr.write(`[server] ${d}`));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 90000);
    server.stdout.on("data", d => { if (String(d).includes("API running")) { clearTimeout(timer); resolve(); } });
    server.on("exit", code => reject(new Error(`server exited with ${code}`)));
  });
});

after(async () => {
  server?.kill();
  await db?.dropDatabase();
  await mongo?.close();
});

test("admin signs in with server-side credentials and gets an HttpOnly session cookie", async () => {
  assert.equal((await api("/api/admin-auth/me")).status, 401);
  assert.equal((await api("/api/admin/lms-settings")).status, 401);

  const login = await api("/api/admin-auth/login", { method: "POST", body: { id: LOGIN_ID, password: PASSWORD } });
  assert.equal(login.status, 200);
  const setCookie = adminCookie(login.res);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Path=\/api/);
  assert.ok(!login.text.includes(process.env.ADMIN_TOKEN), "the admin token is never sent to the browser");
  const cookie = setCookie.split(";")[0];

  assert.equal((await api("/api/admin-auth/me", { cookie })).status, 200);
  assert.equal((await api("/api/admin/lms-settings", { cookie })).status, 200);
  assert.equal((await api("/api/students", { cookie })).status, 200);

  // Only a hash of the session id is stored, and the sessions are not exposed through /api/:table.
  const stored = await db.collection("admin_sessions").findOne({});
  assert.notEqual(stored.sessionHash, cookie.split("=")[1]);
  assert.equal((await api("/api/admin_sessions", { cookie })).status, 404);

  const out = await api("/api/admin-auth/logout", { method: "POST", cookie });
  assert.equal(out.status, 200);
  assert.match(adminCookie(out.res), /Max-Age=0/);
  assert.equal((await api("/api/admin/lms-settings", { cookie })).status, 401, "the old cookie stops working after sign-out");
  assert.equal(await db.collection("admin_sessions").countDocuments(), 0);
});

test("forged or expired admin cookies are refused and the x-admin-token header still works for scripts", async () => {
  assert.equal((await api("/api/admin/lms-settings", { cookie: `s2s_admin_session=${"a".repeat(64)}` })).status, 401);
  const login = await api("/api/admin-auth/login", { method: "POST", body: { id: LOGIN_ID, password: PASSWORD } });
  const cookie = adminCookie(login.res).split(";")[0];
  await db.collection("admin_sessions").updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await api("/api/admin/lms-settings", { cookie })).status, 401);
  assert.equal((await api("/api/admin/lms-settings", { headers: { "x-admin-token": process.env.ADMIN_TOKEN } })).status, 200);
});

test("wrong credentials are refused and repeated failures lock sign-in", async () => {
  assert.equal((await api("/api/admin-auth/login", { method: "POST", body: { id: LOGIN_ID, password: "wrong-password" } })).status, 401);
  assert.equal((await api("/api/admin-auth/login", { method: "POST", body: { id: "someone", password: PASSWORD } })).status, 401);
  for (let i = 0; i < 3; i++) await api("/api/admin-auth/login", { method: "POST", body: { id: LOGIN_ID, password: "nope" } });
  const locked = await api("/api/admin-auth/login", { method: "POST", body: { id: LOGIN_ID, password: PASSWORD } });
  assert.equal(locked.status, 429, "even the right password is refused while locked");
});
