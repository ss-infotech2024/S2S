// End-to-end checks for screenshot evidence, anonymous peer review, reviewer trust, points,
// weekly verification and the Hinglish task guides. Starts the real server against a throwaway
// database on MONGODB_URI, with a local mock standing in for GitHub and Cloudinary.
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import { MongoClient } from "mongodb";
import { cloudinarySignature } from "../server/peer.js";

const PORT = 8902;
const MOCK_PORT = 8912;
const BASE = `http://localhost:${PORT}`;
const MOCK = `http://localhost:${MOCK_PORT}`;
const DB = `s2s_peertest_${crypto.randomBytes(4).toString("hex")}`;
const TOKEN = process.env.ADMIN_TOKEN;
const CLOUD_SECRET = "test-cloud-secret-xyz";

let server, mongo, db;
const admin = { "x-admin-token": TOKEN, "Content-Type": "application/json" };
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

// GitHub images and folder listings + the Cloudinary resource API.
const mock = http.createServer((req, res) => {
  const url = new URL(req.url, MOCK);
  if (url.pathname.startsWith("/img/")) { res.writeHead(200, { "Content-Type": "image/png" }); return res.end(PNG); }
  if (url.pathname === "/page.html") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end("<html></html>"); }
  // A link that redirects (like github.com/user-attachments → a short-lived signed URL).
  if (url.pathname.startsWith("/redirect/")) { res.writeHead(302, { Location: `/img/${url.pathname.slice(10)}` }); return res.end(); }
  if (url.pathname === "/drawing.svg") { res.writeHead(200, { "Content-Type": "image/svg+xml" }); return res.end("<svg/>"); }
  // An oversized image streamed without a Content-Length header.
  if (url.pathname === "/chunked/big.png") {
    res.writeHead(200, { "Content-Type": "image/png", "Transfer-Encoding": "chunked" });
    const chunk = Buffer.alloc(1024 * 1024);
    let sent = 0;
    const pump = () => { while (sent < 7) { sent += 1; if (!res.write(chunk)) return res.once("drain", pump); } res.end(); };
    return pump();
  }
  if (url.pathname === "/repos/asha/journey/contents/screens") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify([
      { type: "file", name: "home.png", download_url: `${MOCK}/img/home.png` },
      { type: "file", name: "notes.txt", download_url: `${MOCK}/notes.txt` },
      { type: "file", name: "form.jpg", download_url: `${MOCK}/img/form.jpg` },
    ]));
  }
  const m = url.pathname.match(/^\/v1_1\/demo\/resources\/image\/upload\/(.+)$/);
  if (m) {
    const publicId = decodeURIComponent(m[1]);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({
      public_id: publicId, format: "png", bytes: publicId.includes("big") ? 50 * 1024 * 1024 : 2048, width: 800, height: 600,
      secure_url: `https://res.cloudinary.com/demo/image/upload/${publicId}.png`,
    }));
  }
  res.writeHead(404); res.end();
});

async function api(path, { cookie, headers = {}, body, method = "GET" } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, data, text };
}
const sessionCookie = res => res.headers.getSetCookie().find(c => c.startsWith("s2s_student_session="))?.split(";")[0];

async function register(name) {
  const email = `${name.toLowerCase()}-${crypto.randomBytes(3).toString("hex")}@example.com`;
  const res = await fetch(`${BASE}/api/student-auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, phone: "9876543210", password: "Passw0rd123" }),
  });
  const data = await res.json();
  assert.equal(res.status, 201);
  return { name, email, handle: `dev${crypto.randomBytes(3).toString("hex")}`, cookie: sessionCookie(res), studentId: data.student.studentId };
}

const ctx = {};
const shot = name => ({ source: "github", url: `${MOCK}/img/${name}.png` });
const taskUrl = (taskId, action) => `/api/student/courses/${ctx.mern.id}/tasks/${taskId}/${action}`;
const tasksOf = async s => (await api(`/api/student/courses/${ctx.mern.id}/tasks`, { cookie: s.cookie })).data.tasks;
const daily = async (s, day) => (await tasksOf(s)).find(t => t.type === "daily" && t.day === day);
async function submitDaily(s, day, extra = {}) {
  const t = await daily(s, day);
  await api(taskUrl(t.id, "start"), { method: "POST", cookie: s.cookie });
  return api(taskUrl(t.id, "submission"), {
    method: "POST", cookie: s.cookie,
    // Neutral handles so the anonymity checks test the system, not the test data.
    body: { github_url: `https://github.com/${s.handle}/day${day}`, screenshots: [shot(`${s.handle}-${day}`)], ...extra },
  });
}
const review = (criteria = 4, verdict = "genuine", rating = 4) => ({
  criteria: { completion: criteria, screenshots: criteria, github: criteria, requirements: criteria, quality: criteria },
  rating, verdict, remarks: "Checked the repository and screenshots against the task steps.", suggestions: "Add a README.",
});
const adminSubs = async () => (await api(`/api/admin/task-submissions?course_id=${ctx.mern.id}`, { headers: admin })).data;
const assignmentsFor = async subId =>
  (await api(`/api/admin/peer-reviews?course_id=${ctx.mern.id}&limit=200`, { headers: admin })).data.items.filter(x => x.submission_id === subId && x.status !== "cancelled");

before(async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI must be set in backend/.env");
  mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  db = mongo.db(DB);
  await new Promise(r => mock.listen(MOCK_PORT, r));

  server = spawn(process.execPath, ["server/index.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env, PORT: String(PORT), MONGODB_DB: DB, SMTP_USER: "", STUDENT_PORTAL_URL: "",
      SCREENSHOT_LINK_HOSTS: "localhost", GITHUB_API_URL: MOCK, PEER_SWEEP_INTERVAL_MS: "0", PERF_LOG: "off",
      CLOUDINARY_CLOUD_NAME: "demo", CLOUDINARY_API_KEY: "key123", CLOUDINARY_API_SECRET: CLOUD_SECRET, CLOUDINARY_API_BASE: MOCK,
      IMAGEKIT_PUBLIC_KEY: "", IMAGEKIT_PRIVATE_KEY: "", IMAGEKIT_URL_ENDPOINT: "", UPLOAD_FOLDER_SECRET: "folder-secret",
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
  ctx.students = [];
  for (const name of ["Asha", "Ravi", "Meera", "Kabir"]) {
    const s = await register(name);
    assert.equal((await api(`/api/students/${s.studentId}/courses`, { method: "PUT", headers: admin, body: { courseIds: [ctx.mern.id] } })).status, 200);
    ctx.students.push(s);
  }
  [ctx.asha, ctx.ravi, ctx.meera, ctx.kabir] = ctx.students;
});

after(async () => {
  server?.kill();
  mock.close();
  await db?.dropDatabase();
  await mongo?.close();
});

test("LMS settings: admin only, upload secrets never returned, unconfigured providers refused", async () => {
  assert.equal((await api("/api/admin/lms-settings")).status, 401);
  const get = await api("/api/admin/lms-settings", { headers: admin });
  assert.equal(get.status, 200);
  assert.equal(get.data.settings.points.daily, 10);
  assert.equal(get.data.settings.peer_review.reviewers_per_submission, 2);
  assert.deepEqual(get.data.providers, { cloudinary: true, imagekit: false });

  const bad = await api("/api/admin/lms-settings", { method: "PUT", headers: admin, body: { ...get.data.settings, screenshots: { ...get.data.settings.screenshots, provider: "imagekit" } } });
  assert.equal(bad.status, 400);
  const ok = await api("/api/admin/lms-settings", { method: "PUT", headers: admin, body: { ...get.data.settings, screenshots: { ...get.data.settings.screenshots, provider: "cloudinary" } } });
  assert.equal(ok.status, 200);
  assert.ok(!ok.text.includes(CLOUD_SECRET), "the API secret is never sent");
});

test("every MERN daily task has an English and Hinglish guide; tasks without one fall back", async () => {
  const tasks = await tasksOf(ctx.asha);
  const dailies = tasks.filter(t => t.type === "daily");
  assert.equal(dailies.length, 130);
  // The list stays light: no guide or steps, just a flag; the detail route has the full guide.
  const heavy = dailies.find(t => !(t.guide === null && t.has_guide === true && !("instructions" in t) && t.requirements.screenshots === "required"));
  assert.equal(heavy, undefined, `list items stay light: ${JSON.stringify(heavy && { day: heavy.day, guide: !!heavy.guide, has_guide: heavy.has_guide, instructions: "instructions" in heavy, shots: heavy.requirements?.screenshots })}`);
  const detail = async id => (await api(`/api/student/courses/${ctx.mern.id}/tasks/${id}`, { cookie: ctx.asha.cookie })).data.task;
  for (const day of [1, 2, 65, 128, 130]) {
    const t = await detail(dailies.find(x => x.day === day).id);
    assert.ok(t.guide.en.why && t.guide.en.mistakes.length && t.guide.en.screenshots.length, `day ${day} English guide`);
    assert.ok(t.guide.hi.what && t.guide.hi.steps.length && t.guide.hi.output, `day ${day} Hinglish guide`);
    assert.equal(t.guide.hi_fallback, false);
    assert.ok(t.guide.en.submission.some(x => /Screenshots/.test(x)));
    assert.ok(t.instructions.length > 0);
  }
  // Every stored daily task has both languages.
  const stored = (await api(`/api/course_tasks?course_id=${ctx.mern.id}`, { headers: admin })).data.filter(t => t.type === "daily");
  assert.equal(stored.length, 130);
  assert.ok(stored.every(t => t.guide?.en?.why && t.guide?.hi?.what && t.guide.hi.steps.length));
  // A new task without a Hinglish version still gets a readable fallback; editing adds the real one.
  const created = await api("/api/course_tasks", { method: "POST", headers: admin, body: { course_id: ctx.mern.id, type: "daily", week: 8, day: 57, title: "Bonus: polish UI", description: "Polish the UI.", instructions: ["Fix spacing"] } });
  assert.equal(created.status, 201);
  let bonus = await detail(created.data.id);
  assert.equal(bonus.guide.hi_fallback, true);
  assert.match(bonus.guide.hi.what, /Is task ka naam hai "Bonus: polish UI"/);
  await api(`/api/course_tasks/${created.data.id}`, { method: "PUT", headers: admin, body: { guide: { en: { why: "Polish matters." }, hi: { what: "UI ko polish karna hai.", steps: ["Spacing theek karo."] } } } });
  bonus = await detail(created.data.id);
  assert.equal(bonus.guide.hi_fallback, false);
  assert.equal(bonus.guide.hi.what, "UI ko polish karna hai.");
  await api(`/api/course_tasks/${created.data.id}`, { method: "DELETE", headers: admin });
});

test("daily tasks need screenshot evidence; GitHub links and folders are checked before saving", async () => {
  const t = await daily(ctx.asha, 1);
  await api(taskUrl(t.id, "start"), { method: "POST", cookie: ctx.asha.cookie });
  const send = body => api(taskUrl(t.id, "submission"), { method: "POST", cookie: ctx.asha.cookie, body: { github_url: "https://github.com/asha/journey", ...body } });

  assert.match((await send({})).data.error, /at least one screenshot/i);
  assert.equal((await send({ screenshots: [{ source: "github", url: "https://evil.example.com/a.png" }] })).status, 400);
  assert.match((await send({ screenshots: [{ source: "github", url: `${MOCK}/page.html` }] })).data.error, /PNG, JPG or WebP/);
  assert.match((await send({ screenshots: [{ source: "github", url: `${MOCK}/img/missing` }].concat(Array.from({ length: 6 }, (_, i) => shot(`x${i}`))) })).data.error, /at most 5/);

  // Preview a GitHub folder before submitting: only the images are picked up.
  const preview = await api(taskUrl(t.id, "screenshot-links"), { method: "POST", cookie: ctx.asha.cookie, body: { folder_url: "https://github.com/asha/journey/tree/main/screens" } });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.data.screenshots.map(s => s.url), [`${MOCK}/img/home.png`, `${MOCK}/img/form.jpg`]);
});

test("direct uploads use a server-made signature and are verified with the provider", async () => {
  const t = await daily(ctx.asha, 1);
  const sig = await api(taskUrl(t.id, "upload-signature"), { method: "POST", cookie: ctx.asha.cookie });
  assert.equal(sig.status, 200);
  assert.equal(sig.data.provider, "cloudinary");
  assert.ok(!sig.text.includes(CLOUD_SECRET), "secret is not in the response");
  assert.ok(!sig.data.folder.includes(ctx.asha.studentId), "the folder does not reveal the student ID");
  const { signature, api_key, ...signed } = sig.data.fields;
  assert.equal(signature, cloudinarySignature(signed, CLOUD_SECRET));

  const send = screenshots => api(taskUrl(t.id, "submission"), { method: "POST", cookie: ctx.asha.cookie, body: { github_url: "https://github.com/asha/journey", screenshots } });
  // Someone else's folder, and an oversized image, are refused.
  assert.match((await send([{ source: "upload", provider: "cloudinary", public_id: "s2s-task-screenshots/u_other/x/shot" }])).data.error, /does not belong/);
  assert.match((await send([{ source: "upload", provider: "cloudinary", public_id: `${sig.data.folder}/big` }])).data.error, /under 5 MB/);
  ctx.ashaDay1 = await send([{ source: "upload", provider: "cloudinary", public_id: `${sig.data.folder}/home` }, shot("asha-extra")]);
  assert.equal(ctx.ashaDay1.status, 200);
  const subShots = ctx.ashaDay1.data.task.submission.screenshots;
  assert.equal(subShots.length, 2);
  assert.equal(subShots[0].url, `https://res.cloudinary.com/demo/image/upload/${sig.data.folder}/home.png`);
});

test("each submission gets two different reviewers, never the author, and submitters review others", async () => {
  // Asha already submitted day 1; the others submit now.
  for (const s of [ctx.ravi, ctx.meera, ctx.kabir]) assert.equal((await submitDaily(s, 1)).status, 200);
  const subs = (await adminSubs()).filter(s => s.task_day === 1);
  assert.equal(subs.length, 4);
  for (const sub of subs) {
    const list = await assignmentsFor(sub.id);
    const reviewers = list.map(x => x.reviewer_id);
    assert.equal(reviewers.length, 2, `${sub.student_name} has two reviewers`);
    assert.equal(new Set(reviewers).size, 2, "no duplicate reviewer");
    assert.ok(!reviewers.includes(sub.studentId), "never reviews their own work");
    assert.equal(sub.status, "peer_review");
  }
  // Every student was given work to review.
  for (const s of ctx.students) {
    const mine = (await api("/api/student/peer-reviews", { cookie: s.cookie })).data;
    assert.ok(mine.pending.length >= 1, `${s.name} has reviews to do`);
  }
});

test("peer reviews are anonymous both ways", async () => {
  const data = (await api("/api/student/peer-reviews", { cookie: ctx.ravi.cookie })).data;
  const item = data.pending[0];
  assert.match(item.label, /^Anonymous Submission #\d+$/);
  assert.ok(item.submission.github_url && item.submission.screenshots.length);
  const text = JSON.stringify(data);
  for (const s of ctx.students) {
    if (s === ctx.ravi) continue;
    for (const v of [s.name, s.email, s.studentId]) assert.ok(!text.includes(v), `reviewer view must not include ${v}`);
  }
  assert.ok(!("notes" in item.submission) && !("linkedin_url" in item.submission));
});

test("review form is validated, closes after submitting, and both reviews move the work to the trainer", async () => {
  const subs = (await adminSubs()).filter(s => s.task_day === 1);
  ctx.target = subs.find(s => s.studentId === ctx.asha.studentId);
  const list = await assignmentsFor(ctx.target.id);
  ctx.targetReviewers = list.map(x => ctx.students.find(s => s.studentId === x.reviewer_id));
  const [r1, r2] = ctx.targetReviewers;
  const a1 = list.find(x => x.reviewer_id === r1.studentId), a2 = list.find(x => x.reviewer_id === r2.studentId);

  // Someone else can't submit this review; bad input is refused.
  const outsider = ctx.students.find(s => ![ctx.asha, r1, r2].includes(s));
  assert.equal((await api(`/api/student/peer-reviews/${a1.id}`, { method: "POST", cookie: outsider.cookie, body: review() })).status, 404);
  const bad = await api(`/api/student/peer-reviews/${a1.id}`, { method: "POST", cookie: r1.cookie, body: { ...review(), remarks: "ok", verdict: "maybe" } });
  assert.equal(bad.status, 400);
  assert.ok(bad.data.fields.remarks && bad.data.fields.verdict);

  assert.equal((await api(`/api/student/peer-reviews/${a1.id}`, { method: "POST", cookie: r1.cookie, body: review(5, "genuine", 5) })).status, 200);
  assert.equal((await api(`/api/student/peer-reviews/${a1.id}`, { method: "POST", cookie: r1.cookie, body: review() })).status, 409);
  let mine = await daily(ctx.asha, 1);
  assert.equal(mine.status, "peer_review", "one review is not enough");
  // While in peer review the work (and screenshots) can't be changed.
  assert.equal((await api(taskUrl(mine.id, "submission"), { method: "POST", cookie: ctx.asha.cookie, body: { github_url: "https://github.com/asha/x", screenshots: [shot("y")] } })).status, 409);

  assert.equal((await api(`/api/student/peer-reviews/${a2.id}`, { method: "POST", cookie: r2.cookie, body: review(2, "suspicious", 1) })).status, 200);
  mine = await daily(ctx.asha, 1);
  assert.equal(mine.status, "admin_review");
  // The author sees the feedback, but not who wrote it.
  assert.equal(mine.peer.reviews.length, 2);
  assert.deepEqual(mine.peer.reviews.map(r => r.label), ["Reviewer 1", "Reviewer 2"]);
  const text = JSON.stringify(mine.peer);
  for (const r of [r1, r2]) for (const v of [r.name, r.email, r.studentId]) assert.ok(!text.includes(v));
});

test("bulk approval skips work a peer marked suspicious; only the trainer approves and points are given once", async () => {
  const bulk = await api("/api/admin/task-submissions/bulk-approve", { method: "POST", headers: admin, body: { ids: [ctx.target.id] } });
  assert.deepEqual(bulk.data.approved, []);
  assert.match(bulk.data.skipped[0].reason, /suspicious/i);

  const reviewsRes = await api(`/api/admin/weekly-verification?course_id=${ctx.mern.id}&week=1`, { headers: admin });
  const sub = reviewsRes.data.submissions.find(s => s.id === ctx.target.id);
  const genuine = sub.reviews.find(r => r.verdict === "genuine"), suspicious = sub.reviews.find(r => r.verdict === "suspicious");
  assert.equal(genuine.suggested.approve, "correct");
  assert.equal(suspicious.suggested.approve, "incorrect");

  const approve = await api(`/api/admin/task-submissions/${ctx.target.id}/review`, {
    method: "POST", headers: admin, body: { action: "approve", feedback: "Good work", judgements: { [genuine.id]: "correct", [suspicious.id]: "incorrect" } },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.status, "approved");
  assert.equal(approve.data.points_awarded, 10);
  assert.equal((await api(`/api/admin/task-submissions/${ctx.target.id}/review`, { method: "POST", headers: admin, body: { action: "approve" } })).status, 409);

  const profile = (await api("/api/student/lms-profile", { cookie: ctx.asha.cookie })).data;
  assert.equal(profile.points.recent.filter(t => t.kind === "daily_approved").length, 1, "no duplicate award");
  assert.ok(profile.points.total >= 10);

  const tx = async s => (await api(`/api/admin/points/transactions?studentId=${s.studentId}`, { headers: admin })).data.items;
  const correctReviewer = ctx.students.find(s => s.studentId === genuine.reviewer_id);
  const wrongReviewer = ctx.students.find(s => s.studentId === suspicious.reviewer_id);
  assert.ok((await tx(correctReviewer)).some(t => t.kind === "review_correct" && t.points === 5));
  assert.ok((await tx(wrongReviewer)).some(t => t.kind === "review_incorrect" && t.points === -5));
  ctx.wrongReviewer = wrongReviewer;
});

test("low accuracy restricts a reviewer (never auto-suspends); admins restore, suspend and everything is logged", async () => {
  const s = (await api("/api/admin/lms-settings", { headers: admin })).data.settings;
  await api("/api/admin/lms-settings", { method: "PUT", headers: admin, body: { ...s, trust: { ...s.trust, min_judged_reviews: 1, restriction_threshold: 50, warning_threshold: 70 } } });

  // The reviewer judged "incorrect" above is now at 0% with 1 judged review -> restricted on their next judgement check.
  // Trigger a fresh evaluation through another judged review: approve a different submission they reviewed, if any.
  const list = (await api("/api/admin/reviewers", { headers: admin })).data;
  let row = list.find(r => r.studentId === ctx.wrongReviewer.studentId);
  if (row.status !== "restricted") {
    let other = (await api(`/api/admin/peer-reviews?course_id=${ctx.mern.id}&status=pending&limit=200`, { headers: admin })).data.items.find(x => x.reviewer_id === ctx.wrongReviewer.studentId);
    if (!other) {
      // Reviewers are assigned at random, so give them one more review on undecided work if they have none.
      const open = (await adminSubs()).find(s => s.studentId !== ctx.wrongReviewer.studentId && ["peer_review", "admin_review"].includes(s.status));
      assert.ok(open, "there is undecided work to review");
      other = { id: crypto.randomUUID(), submission_id: open.id };
      await db.collection("peer_review_assignments").insertOne({
        id: other.id, submission_id: open.id, task_id: open.task_id, course_id: open.course_id, author_id: open.studentId,
        reviewer_id: ctx.wrongReviewer.studentId, attempt: open.attempt, status: "pending",
        assigned_at: new Date().toISOString(), due_at: new Date(Date.now() + 864e5).toISOString(),
      });
    }
    await api(`/api/student/peer-reviews/${other.id}`, { method: "POST", cookie: ctx.wrongReviewer.cookie, body: review(1, "suspicious", 1) });
    await api(`/api/admin/task-submissions/${other.submission_id}/review`, { method: "POST", headers: admin, body: { action: "approve" } });
    row = (await api("/api/admin/reviewers", { headers: admin })).data.find(r => r.studentId === ctx.wrongReviewer.studentId);
  }
  assert.equal(row.status, "restricted");
  assert.equal(row.accuracy, 0);

  // Restricted: no reviewing, but they can still do their own tasks.
  const mine = (await api("/api/student/peer-reviews", { cookie: ctx.wrongReviewer.cookie })).data;
  assert.equal(mine.can_review, false);
  assert.equal(mine.reputation.credibility, "Restricted");
  assert.equal((await submitDaily(ctx.wrongReviewer, 2)).status, 200);
  const day2Assignments = (await api(`/api/admin/peer-reviews?course_id=${ctx.mern.id}&limit=200`, { headers: admin })).data.items.filter(x => x.task_day === 2);
  assert.ok(!day2Assignments.some(x => x.reviewer_id === ctx.wrongReviewer.studentId), "restricted reviewers get no new reviews");

  const restore = await api(`/api/admin/reviewers/${ctx.wrongReviewer.studentId}/action`, { method: "POST", headers: admin, body: { action: "restore", reason: "Talked to the student" } });
  assert.equal(restore.data.status, "active");
  assert.equal((await api(`/api/admin/reviewers/${ctx.wrongReviewer.studentId}/action`, { method: "POST", headers: admin, body: { action: "suspend" } })).status, 400, "a reason is required");
  const suspend = await api(`/api/admin/reviewers/${ctx.wrongReviewer.studentId}/action`, { method: "POST", headers: admin, body: { action: "suspend", reason: "Repeated careless reviews" } });
  assert.equal(suspend.data.status, "suspended");
  const pending = (await api(`/api/admin/peer-reviews?course_id=${ctx.mern.id}&status=pending&limit=200`, { headers: admin })).data.items;
  assert.ok(!pending.some(x => x.reviewer_id === ctx.wrongReviewer.studentId), "a suspended reviewer's open reviews are cancelled");
  await api(`/api/admin/reviewers/${ctx.wrongReviewer.studentId}/action`, { method: "POST", headers: admin, body: { action: "restore", reason: "Second chance" } });

  const logs = (await api(`/api/admin/audit-logs?studentId=${ctx.wrongReviewer.studentId}&limit=200`, { headers: admin })).data.items.map(l => l.action);
  for (const action of ["reviewer_restricted", "reviewer_restore", "reviewer_suspend", "peer_review_judged"]) assert.ok(logs.includes(action), `audit has ${action}`);
});

test("changes requested and rejected work can be resubmitted; earlier attempts and reviews are kept", async () => {
  // Earlier tests approve some day-1 work at random (reviewers are random), so use one that is still open.
  const sub = (await adminSubs()).find(s => s.task_day === 1 && s.status !== "approved" && s.attempt === 1);
  assert.ok(sub, "an undecided day-1 submission exists");
  const student = ctx.students.find(s => s.studentId === sub.studentId);
  if (!["changes_requested", "rejected"].includes(sub.status)) {
    const r = await api(`/api/admin/task-submissions/${sub.id}/review`, { method: "POST", headers: admin, body: { action: "reject", feedback: "Screenshots are from another project." } });
    assert.equal(r.data.status, "rejected");
    assert.equal(r.data.suspicious, true);
  }
  const res = await submitDaily(student, 1, { github_url: `https://github.com/${student.handle}/day1-fixed` });
  assert.equal(res.status, 200);
  assert.equal(res.data.task.submission.attempt, 2);
  assert.equal(res.data.task.submission.previous_attempts.length, 1);
  assert.equal(res.data.task.submission.previous_attempts[0].github_url, sub.github_url);
});

test("weekly verification shows identities and stats to admins only; leaderboard counts approved points only", async () => {
  assert.equal((await api(`/api/admin/weekly-verification?course_id=${ctx.mern.id}&week=1`, { cookie: ctx.asha.cookie })).status, 401);
  const week = (await api(`/api/admin/weekly-verification?course_id=${ctx.mern.id}&week=1`, { headers: admin })).data;
  assert.equal(week.stats.students, 4);
  assert.ok(week.stats.approved >= 1);
  assert.ok(week.stats.peer_reviews_completed >= 2);
  assert.ok(week.submissions.every(s => s.student.email && s.reviews.every(r => r.reviewer.email)));
  assert.equal(week.students.find(s => s.studentId === ctx.asha.studentId).approved, 1);

  const board = (await api(`/api/student/courses/${ctx.mern.id}/leaderboard`, { cookie: ctx.ravi.cookie })).data;
  assert.equal(board.leaderboard.length, 4);
  assert.ok(board.me);
  assert.ok(!JSON.stringify(board).includes("@example.com"));
  const ashaRow = (await api(`/api/admin/points?course_id=${ctx.mern.id}`, { headers: admin })).data.find(r => r.studentId === ctx.asha.studentId);
  assert.equal(ashaRow.points, 10);

  await api("/api/admin/points/adjust", { method: "POST", headers: admin, body: { studentId: ctx.asha.studentId, points: 5, reason: "Helped classmates", course_id: ctx.mern.id } });
  assert.equal((await api(`/api/admin/points?course_id=${ctx.mern.id}`, { headers: admin })).data.find(r => r.studentId === ctx.asha.studentId).points, 15);
});

test("screenshot links: the stable link is stored, and SVGs or oversized streamed images are refused", async () => {
  const t = await daily(ctx.meera, 5);
  const check = body => api(taskUrl(t.id, "screenshot-links"), { method: "POST", cookie: ctx.meera.cookie, body });
  const ok = await check({ urls: [`${MOCK}/redirect/proof.png`] });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.screenshots[0].url, `${MOCK}/redirect/proof.png`, "keeps the original link, not the redirect target");
  assert.match((await check({ urls: [`${MOCK}/drawing.svg`] })).data.error, /PNG, JPG or WebP/);
  assert.match((await check({ urls: [`${MOCK}/chunked/big.png`] })).data.error, /larger than 5 MB/);
  assert.equal((await check({ urls: ["http://169.254.169.254/latest/meta-data/x.png"] })).status, 400, "other hosts are never fetched");
});

test("repeated, concurrent and bulk approvals never double-count points or reviewer accuracy", async () => {
  assert.equal((await submitDaily(ctx.ravi, 4)).status, 200);
  const sub = (await adminSubs()).find(s => s.task_day === 4 && s.studentId === ctx.ravi.studentId);
  const list = await assignmentsFor(sub.id);
  assert.ok(list.length >= 1);
  for (const a of list) {
    const reviewer = ctx.students.find(s => s.studentId === a.reviewer_id);
    assert.equal((await api(`/api/student/peer-reviews/${a.id}`, { method: "POST", cookie: reviewer.cookie, body: review(4, "genuine", 4) })).status, 200);
  }
  const before = new Map((await api("/api/admin/reviewers", { headers: admin })).data.map(r => [r.studentId, r]));
  const approve = () => api(`/api/admin/task-submissions/${sub.id}/review`, { method: "POST", headers: admin, body: { action: "approve" } });
  const bulk = () => api("/api/admin/task-submissions/bulk-approve", { method: "POST", headers: admin, body: { ids: [sub.id, sub.id] } });
  const results = await Promise.all([approve(), approve(), approve(), bulk(), bulk()]);
  const wins = results.slice(0, 3).filter(r => r.status === 200).length + results.slice(3).reduce((n, r) => n + r.data.approved.length, 0);
  assert.equal(wins, 1, "exactly one approval goes through");

  const tx = (await api(`/api/admin/points/transactions?studentId=${ctx.ravi.studentId}&limit=200`, { headers: admin })).data.items;
  assert.equal(tx.filter(t => t.kind === "daily_approved" && t.ref === sub.id).length, 1);
  const after = new Map((await api("/api/admin/reviewers", { headers: admin })).data.map(r => [r.studentId, r]));
  for (const a of list) {
    assert.equal(after.get(a.reviewer_id).correct - before.get(a.reviewer_id).correct, 1, "each review is judged once");
    const theirs = (await api(`/api/admin/points/transactions?studentId=${a.reviewer_id}&limit=200`, { headers: admin })).data.items;
    assert.equal(theirs.filter(t => t.kind === "review_correct" && t.created_at >= sub.submitted_at).length, 1);
  }
});

test("two resubmissions sent at once count as one attempt, and the earlier attempt is kept", async () => {
  assert.equal((await submitDaily(ctx.ravi, 5)).status, 200);
  const sub = (await adminSubs()).find(s => s.task_day === 5 && s.studentId === ctx.ravi.studentId);
  const firstAssignments = await assignmentsFor(sub.id);
  assert.equal((await api(`/api/admin/task-submissions/${sub.id}/review`, { method: "POST", headers: admin, body: { action: "request_changes", feedback: "Add the form screenshot." } })).status, 200);

  const t = await daily(ctx.ravi, 5);
  const resubmit = n => api(taskUrl(t.id, "submission"), { method: "POST", cookie: ctx.ravi.cookie, body: { github_url: `https://github.com/${ctx.ravi.handle}/day5-v${n}`, screenshots: [shot(`${ctx.ravi.handle}-5-v${n}`)] } });
  const statuses = (await Promise.all([resubmit(2), resubmit(3)])).map(r => r.status).sort();
  assert.deepEqual(statuses, [200, 409]);

  const saved = await db.collection("task_submissions").findOne({ id: sub.id });
  assert.equal(saved.attempt, 2);
  assert.equal(saved.attempts.length, 1);
  assert.equal(saved.attempts[0].feedback, "Add the form screenshot.");
  assert.equal(saved.attempts[0].screenshots.length, 1, "earlier screenshots are kept");
  assert.equal(saved.history.filter(h => h.status === "submitted").length, 2);
  // Reviews of the earlier attempt stay on record (cancelled, never deleted).
  const old = await db.collection("peer_review_assignments").find({ submission_id: sub.id, attempt: 1 }).toArray();
  assert.equal(old.length, firstAssignments.length);
});

test("expired reviews cost the reviewer nothing until the trainer decides, and the work falls back to the trainer", async () => {
  assert.equal((await submitDaily(ctx.meera, 6)).status, 200);
  const sub = (await adminSubs()).find(s => s.task_day === 6 && s.studentId === ctx.meera.studentId);
  const list = await assignmentsFor(sub.id);
  assert.ok(list.length >= 1);
  const past = new Date(Date.now() - 864e5 * 10).toISOString();
  await db.collection("peer_review_assignments").updateMany({ submission_id: sub.id }, { $set: { due_at: past } });
  await db.collection("task_submissions").updateOne({ id: sub.id }, { $set: { peer_review_started_at: past } });
  const reviewerIds = list.map(a => a.reviewer_id);
  const txBefore = await db.collection("student_points_transactions").countDocuments({ studentId: { $in: reviewerIds } });
  const repBefore = new Map((await api("/api/admin/reviewers", { headers: admin })).data.map(r => [r.studentId, r]));

  await api("/api/student/peer-reviews", { cookie: ctx.meera.cookie }); // any read runs the sweep
  const now = (await adminSubs()).find(s => s.id === sub.id);
  assert.equal(now.status, "admin_review");
  assert.match(now.peer_review_note, /not completed in time/);
  assert.ok((await db.collection("peer_review_assignments").find({ submission_id: sub.id }).toArray()).every(a => a.status === "expired"));
  assert.equal(await db.collection("student_points_transactions").countDocuments({ studentId: { $in: reviewerIds } }), txBefore, "no points or penalties for an expired review");
  const repAfter = new Map((await api("/api/admin/reviewers", { headers: admin })).data.map(r => [r.studentId, r]));
  for (const id of reviewerIds) {
    assert.equal(repAfter.get(id).expired - repBefore.get(id).expired, 1);
    assert.equal(repAfter.get(id).incorrect, repBefore.get(id).incorrect, "accuracy only changes on the trainer's decision");
  }
  // A late reviewer can't submit after the deadline, and the trainer can still decide.
  const late = ctx.students.find(s => s.studentId === reviewerIds[0]);
  assert.equal((await api(`/api/student/peer-reviews/${list[0].id}`, { method: "POST", cookie: late.cookie, body: review() })).status, 409);
  assert.equal((await api(`/api/admin/task-submissions/${sub.id}/review`, { method: "POST", headers: admin, body: { action: "approve" } })).status, 200);
});
