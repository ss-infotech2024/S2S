// Video learning + MCQ assessments: upload validation, range streaming, access control, server-validated
// watch progress and points, practice MCQs (unlimited, points once), and the final assessment's
// 3-attempt / 24-hour rules — including simultaneous and repeated requests.
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MongoClient } from "mongodb";

const PORT = 8906;
const BASE = `http://localhost:${PORT}`;
const DB = `s2s_learning_${crypto.randomBytes(4).toString("hex")}`;
const STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "s2s-learning-"));
const admin = { "x-admin-token": process.env.ADMIN_TOKEN };
const json = { ...admin, "Content-Type": "application/json" };

let server, mongo, db;
const ctx = {};

// A small but structurally valid MP4 header followed by filler bytes.
const MP4 = Buffer.concat([Buffer.from("00000018667479706d703432000000006d703432", "hex"), crypto.randomBytes(200 * 1024)]);
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), Buffer.alloc(64)]);

async function api(p, { cookie, headers = {}, body, method = "GET", raw } = {}) {
  const res = await fetch(`${BASE}${p}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  let data = null;
  try { data = JSON.parse(buf.toString()); } catch { /* binary */ }
  return { status: res.status, data, buf, headers: res.headers };
}
async function register(name) {
  const res = await fetch(`${BASE}/api/student-auth/register`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email: `${name.toLowerCase()}-${crypto.randomBytes(3).toString("hex")}@example.com`, phone: "9876543210", password: "Passw0rd123" }),
  });
  const data = await res.json();
  return { cookie: res.headers.getSetCookie().find(c => c.startsWith("s2s_student_session=")).split(";")[0], studentId: data.student.studentId };
}
const assign = (s, courseId) => api(`/api/students/${s.studentId}/courses`, { method: "PUT", headers: json, body: { courseIds: [courseId] } });
const points = async (studentId, kind) => (await db.collection("student_points_transactions").find({ studentId, kind }).toArray());
const heartbeat = (s, videoId, position, event = "timeupdate") => api(`/api/student/learning/videos/${videoId}/progress`, { method: "POST", cookie: s.cookie, body: { position, event } });
const ageHeartbeat = (s, videoId, seconds) => db.collection("video_progress").updateOne(
  { studentId: s.studentId, video_id: videoId }, { $set: { last_heartbeat_at: new Date(Date.now() - seconds * 1000).toISOString() } });

before(async () => {
  mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  db = mongo.db(DB);
  server = spawn(process.execPath, ["server/index.js"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: String(PORT), MONGODB_DB: DB, SMTP_USER: "", STUDENT_PORTAL_URL: "", PERF_LOG: "off", PEER_SWEEP_INTERVAL_MS: "0", LEARNING_STORAGE_DIR: STORAGE, VIDEO_MAX_MB: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", d => process.stderr.write(`[server] ${d}`));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 90000);
    server.stdout.on("data", d => { if (String(d).includes("API running")) { clearTimeout(timer); resolve(); } });
    server.on("exit", code => reject(new Error(`server exited with ${code}`)));
  });
  const courses = (await api("/api/courses", { headers: admin })).data;
  ctx.course = courses.find(c => c.slug === "fullstack-mern");
  ctx.other = courses.find(c => c.slug !== "fullstack-mern");
  ctx.asha = await register("Asha");
  ctx.ravi = await register("Ravi");
  ctx.outsider = await register("Outsider");
  await assign(ctx.asha, ctx.course.id);
  await assign(ctx.ravi, ctx.course.id);
  await assign(ctx.outsider, ctx.other.id);
});

after(async () => {
  server?.kill();
  await db?.dropDatabase();
  await mongo?.close();
  fs.rmSync(STORAGE, { recursive: true, force: true });
});

test("admin creates videos and uploads files; type, content and size are validated; nothing is stored in MongoDB", async () => {
  const create = body => api("/api/admin/learning/videos", { method: "POST", headers: json, body: { course_id: ctx.course.id, week: 1, module: "HTML Basics", ...body } });
  assert.equal((await api("/api/admin/learning/videos", { method: "POST", cookie: ctx.asha.cookie, body: { course_id: ctx.course.id, title: "x" } })).status, 401, "students can't manage videos");
  const v1 = (await create({ title: "HTML Introduction", duration_seconds: 100, order: 10 })).data;
  const v2 = (await create({ title: "HTML Forms", duration_seconds: 100, order: 30 })).data;
  ctx.v1 = v1; ctx.v2 = v2;
  assert.equal((await api(`/api/admin/learning/videos/${v1.id}`, { method: "PUT", headers: json, body: { published: true } })).status, 400, "can't publish without a file");

  const upload = (id, buf, type) => api(`/api/admin/learning/videos/${id}/file`, { method: "POST", headers: { ...admin, "Content-Type": type, "x-file-name": "intro.mp4" }, raw: buf });
  assert.equal((await upload(v1.id, MP4, "video/avi")).status, 415, "unsupported type");
  assert.equal((await upload(v1.id, Buffer.from("not really a video, just text pretending"), "video/mp4")).status, 415, "content must match the type");
  assert.equal((await upload(v1.id, Buffer.concat([MP4, crypto.randomBytes(1024 * 1024)]), "video/mp4")).status, 413, "over VIDEO_MAX_MB");
  const ok = await upload(v1.id, MP4, "video/mp4");
  assert.equal(ok.status, 200);
  assert.equal(ok.data.file.size, MP4.length);
  assert.equal((await upload(v2.id, MP4, "video/mp4")).status, 200);
  const thumb = await api(`/api/admin/learning/videos/${v1.id}/thumbnail`, { method: "POST", headers: { ...admin, "Content-Type": "image/png" }, raw: PNG });
  assert.equal(thumb.status, 200);

  const stored = await db.collection("learning_videos").findOne({ id: v1.id });
  assert.ok(stored.file.key && !("data" in stored.file), "only metadata in MongoDB");
  assert.ok(fs.existsSync(path.join(STORAGE, stored.file.key)), "file on storage");
  assert.ok(!fs.readdirSync(path.join(STORAGE, "videos")).some(f => f.endsWith(".part")), "no partial files left behind");

  for (const v of [v1, v2]) assert.equal((await api(`/api/admin/learning/videos/${v.id}`, { method: "PUT", headers: json, body: { published: true } })).status, 200);
});

test("videos stream with HTTP Range requests (seek and resume) and only to assigned students", async () => {
  const url = `/api/learning/videos/${ctx.v1.id}/stream`;
  assert.equal((await api(url)).status, 401, "login required");
  assert.equal((await api(url, { cookie: ctx.outsider.cookie })).status, 403, "not assigned");
  const full = await api(url, { cookie: ctx.asha.cookie });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get("accept-ranges"), "bytes");
  assert.ok(full.buf.equals(MP4));
  const part = await api(url, { cookie: ctx.asha.cookie, headers: { Range: "bytes=1000-1999" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), `bytes 1000-1999/${MP4.length}`);
  assert.ok(part.buf.equals(MP4.subarray(1000, 2000)));
  const tail = await api(url, { cookie: ctx.asha.cookie, headers: { Range: "bytes=-500" } });
  assert.ok(tail.buf.equals(MP4.subarray(MP4.length - 500)));
  const open = await api(url, { cookie: ctx.asha.cookie, headers: { Range: `bytes=${MP4.length - 10}-` } });
  assert.equal(open.buf.length, 10);
  assert.equal((await api(url, { cookie: ctx.asha.cookie, headers: { Range: `bytes=${MP4.length + 5}-` } })).status, 416);
  assert.equal((await api(url, { headers: admin })).status, 200, "admins can preview");
  // Unpublished videos aren't available to students.
  await api(`/api/admin/learning/videos/${ctx.v2.id}`, { method: "PUT", headers: json, body: { published: false } });
  assert.equal((await api(`/api/learning/videos/${ctx.v2.id}/stream`, { cookie: ctx.asha.cookie })).status, 403);
  await api(`/api/admin/learning/videos/${ctx.v2.id}`, { method: "PUT", headers: json, body: { published: true } });
});

test("watch progress is saved and resumed; skipping to the end doesn't complete a video", async () => {
  assert.equal((await heartbeat(ctx.asha, ctx.v1.id, 0, "play")).status, 200);
  const skip = await heartbeat(ctx.asha, ctx.v1.id, 100);
  assert.equal(skip.data.completed, false, "jumping to the end isn't watching");
  assert.ok(skip.data.watched_seconds < 15, "only the real seconds between the two heartbeats (x2) are credited, not the 100s jump");
  const view = (await api(`/api/student/courses/${ctx.course.id}/learning`, { cookie: ctx.asha.cookie })).data;
  const item = view.weeks[0].modules[0].items.find(i => i.id === ctx.v1.id);
  assert.equal(item.progress.position, 100, "last position saved for resume");
  assert.equal(item.progress.completed, false);
  assert.equal((await heartbeat(ctx.outsider, ctx.v1.id, 10)).status, 403, "other students can't touch it");
});

test("completing a video (server-measured watch time) awards its points exactly once, even with simultaneous requests", async () => {
  await heartbeat(ctx.asha, ctx.v1.id, 0, "seek");
  await ageHeartbeat(ctx.asha, ctx.v1.id, 50);
  assert.equal((await heartbeat(ctx.asha, ctx.v1.id, 50)).data.completed, false);
  await ageHeartbeat(ctx.asha, ctx.v1.id, 45);
  const results = await Promise.all([heartbeat(ctx.asha, ctx.v1.id, 95), heartbeat(ctx.asha, ctx.v1.id, 95), heartbeat(ctx.asha, ctx.v1.id, 95)]);
  assert.ok(results.every(r => r.data.completed));
  assert.equal(results.filter(r => r.data.points_awarded > 0).length, 1, "only one request awards points");
  assert.equal((await points(ctx.asha.studentId, "video_completed")).length, 1);
  // Watching it again later never adds more points.
  await ageHeartbeat(ctx.asha, ctx.v1.id, 60);
  await heartbeat(ctx.asha, ctx.v1.id, 100);
  assert.equal((await points(ctx.asha.studentId, "video_completed")).length, 1);
});

test("admin builds a module sequence with MCQs between videos, and the order is configurable", async () => {
  const q = (text, correct, pts = 3) => ({ text, options: ["A", "B", "C", "D"], correct, explanation: `Because ${"ABCD"[correct]}.`, points: pts });
  const practice = await api("/api/admin/learning/assessments", { method: "POST", headers: json, body: { course_id: ctx.course.id, kind: "practice", title: "HTML quiz", week: 1, module: "HTML Basics", order: 20, questions: [q("Tag for a link?", 1), q("Tag for a list item?", 2)] } });
  assert.equal(practice.status, 201);
  ctx.practice = practice.data;
  await api(`/api/admin/learning/assessments/${ctx.practice.id}`, { method: "PUT", headers: json, body: { published: true } });
  const items = (await api(`/api/admin/learning?course_id=${ctx.course.id}`, { headers: admin })).data.items.filter(i => i.module === "HTML Basics");
  assert.deepEqual(items.map(i => i.title), ["HTML Introduction", "HTML quiz", "HTML Forms"], "video → MCQ → video");
  // Reorder: quiz first.
  await api("/api/admin/learning/reorder", { method: "POST", headers: json, body: { course_id: ctx.course.id, items: [ctx.practice.id, ctx.v1.id, ctx.v2.id] } });
  const after = (await api(`/api/admin/learning?course_id=${ctx.course.id}`, { headers: admin })).data.items.filter(i => i.module === "HTML Basics");
  assert.deepEqual(after.map(i => i.title), ["HTML quiz", "HTML Introduction", "HTML Forms"]);
  await api("/api/admin/learning/reorder", { method: "POST", headers: json, body: { course_id: ctx.course.id, items: [ctx.v1.id, ctx.practice.id, ctx.v2.id] } });
  // Students never see the correct answers in the question list.
  const view = await api(`/api/student/learning/assessments/${ctx.practice.id}`, { cookie: ctx.ravi.cookie });
  assert.ok(view.data.questions.every(x => !("correct" in x) && !("correct_option" in x) && !("explanation" in x)));
});

test("practice MCQs: unlimited attempts, wrong answers earn nothing, each question's points come once", async () => {
  const [q1, q2] = ctx.practice.questions;
  const answer = (s, qid, selected) => api(`/api/student/learning/assessments/${ctx.practice.id}/questions/${qid}/answer`, { method: "POST", cookie: s.cookie, body: { selected } });
  for (let i = 0; i < 4; i++) {
    const wrong = await answer(ctx.ravi, q1.id, 0);
    assert.equal(wrong.status, 200);
    assert.equal(wrong.data.correct, false);
    assert.equal(wrong.data.points_awarded, 0);
    assert.equal(wrong.data.correct_option, null, "wrong answer doesn't reveal the right one");
  }
  const right = await Promise.all([answer(ctx.ravi, q1.id, 1), answer(ctx.ravi, q1.id, 1), answer(ctx.ravi, q1.id, 1)]);
  assert.ok(right.every(r => r.data.correct));
  assert.equal(right.reduce((n, r) => n + r.data.points_awarded, 0), 3, "simultaneous correct answers count once");
  assert.equal(right.find(r => r.data.points_awarded).data.explanation, "Because B.");
  assert.equal((await answer(ctx.ravi, q1.id, 1)).data.points_awarded, 0, "retrying a solved question gives no more points");
  assert.equal((await answer(ctx.ravi, q2.id, 2)).data.points_awarded, 3);
  assert.equal((await answer(ctx.ravi, q2.id, 9)).status, 400);
  assert.equal((await answer(ctx.outsider, q2.id, 2)).status, 403);
  const tx = await points(ctx.ravi.studentId, "mcq_practice_correct");
  assert.equal(tx.reduce((n, t) => n + t.points, 0), 6);
  assert.equal(await db.collection("mcq_answers").countDocuments({ studentId: ctx.ravi.studentId }), 9, "every valid attempt is kept (4 wrong, 3 simultaneous right, 1 retry, 1 on question 2)");
});

test("final MCQ: random questions/options, no answers before submission, graded on the server, double submits blocked", async () => {
  const qs = Array.from({ length: 6 }, (_, i) => ({ text: `Final question ${i + 1}`, options: [`${i}-a`, `${i}-b`, `${i}-c`, `${i}-d`], correct: i % 4, explanation: `Answer ${i % 4}` }));
  const created = await api("/api/admin/learning/assessments", { method: "POST", headers: json, body: { course_id: ctx.course.id, kind: "final", title: "HTML Final", week: 1, module: "HTML Basics", order: 99, published: true, questions: qs, final: { question_count: 4, marks_per_question: 5, pass_percent: 100 } } });
  assert.equal(created.status, 201);
  ctx.final = created.data;
  const start = await api(`/api/student/learning/assessments/${ctx.final.id}/final/start`, { method: "POST", cookie: ctx.ravi.cookie });
  assert.equal(start.status, 200);
  assert.equal(start.data.questions.length, 4, "configured number of questions");
  assert.ok(!JSON.stringify(start.data).includes('"correct"') && !JSON.stringify(start.data).includes("explanation"), "no answers exposed");
  // Resuming returns the same attempt (same questions and option order).
  const again = await api(`/api/student/learning/assessments/${ctx.final.id}/final/start`, { method: "POST", cookie: ctx.ravi.cookie });
  assert.equal(again.data.attempt_id, start.data.attempt_id);
  assert.deepEqual(again.data.questions, start.data.questions);

  // Answer everything correctly except one (map shown options back to the right one by text).
  const original = Object.fromEntries(qs.map(q => [q.text, q]));
  const answers = {};
  start.data.questions.forEach((q, i) => {
    const right = original[q.text].options[original[q.text].correct];
    answers[q.id] = i === 0 ? (q.options.indexOf(right) + 1) % 4 : q.options.indexOf(right);
  });
  const submit = () => api(`/api/student/learning/assessments/${ctx.final.id}/final/submit`, { method: "POST", cookie: ctx.ravi.cookie, body: { attempt_id: start.data.attempt_id, answers } });
  const [r1, r2] = await Promise.all([submit(), submit()]);
  const done = r1.status === 200 ? r1 : r2;
  assert.deepEqual([r1.status, r2.status].sort(), [200, 409], "only one submit counts");
  assert.equal(done.data.correct_count, 3);
  assert.equal(done.data.score, 15);
  assert.equal(done.data.total, 20);
  assert.equal(done.data.percent, 75);
  assert.equal(done.data.passed, false);
  assert.equal(done.data.status.remaining, 2);
  assert.equal(done.data.answers_revealed, false, "answers stay hidden while attempts remain");
  assert.ok(done.data.review.every(q => !("correct_option" in q)));
  assert.equal((await points(ctx.ravi.studentId, "mcq_final_correct")).length, 3);
});

test("final MCQ: 24 hours between attempts (server time) and at most 3 attempts", async () => {
  const start = () => api(`/api/student/learning/assessments/${ctx.final.id}/final/start`, { method: "POST", cookie: ctx.ravi.cookie });
  const locked = await start();
  assert.equal(locked.status, 409);
  const next = new Date(locked.data.status.next_eligible_at).getTime();
  const submittedAt = new Date((await db.collection("final_attempts").findOne({ studentId: ctx.ravi.studentId, attempt_no: 1 })).submitted_at).getTime();
  assert.equal(next - submittedAt, 24 * 3600_000, "exactly 24 hours after the previous attempt");
  assert.equal(locked.data.status.can_start, false);
  assert.equal(locked.data.status.remaining, 2);

  // 23h59m later: still locked. 24h later: open.
  const shift = async (ms) => db.collection("final_attempts").updateMany({ studentId: ctx.ravi.studentId, status: "submitted" }, [{ $set: { submitted_at: { $dateToString: { date: { $subtract: [{ $toDate: "$submitted_at" }, ms] }, format: "%Y-%m-%dT%H:%M:%S.%LZ" } } } }]);
  await shift(24 * 3600_000 - 60_000);
  assert.equal((await start()).status, 409);
  await shift(60_000);
  const attempt2 = await start();
  assert.equal(attempt2.status, 200);
  assert.equal(attempt2.data.status.attempts_used, 2);
  const submitBlank = att => api(`/api/student/learning/assessments/${ctx.final.id}/final/submit`, { method: "POST", cookie: ctx.ravi.cookie, body: { attempt_id: att.attempt_id, answers: {} } });
  assert.equal((await submitBlank(attempt2.data)).data.percent, 0);
  await shift(24 * 3600_000);
  const attempt3 = await start();
  assert.equal(attempt3.status, 200);
  const last = await submitBlank(attempt3.data);
  assert.equal(last.data.status.remaining, 0);
  assert.equal(last.data.status.locked, true);
  assert.equal(last.data.answers_revealed, true, "after the last attempt the answers are shown");
  assert.ok(last.data.review.every(q => typeof q.correct_option === "number" && q.explanation));
  await shift(30 * 24 * 3600_000);
  const fourth = await start();
  assert.equal(fourth.status, 409);
  assert.match(fourth.data.error, /used all 3 attempts/);
  // Points for the final were never duplicated across attempts.
  const keys = (await points(ctx.ravi.studentId, "mcq_final_correct")).map(t => t.key);
  assert.equal(new Set(keys).size, keys.length);
});

test("admin sees final results with attempts remaining, and learning progress; students can't", async () => {
  const results = await api(`/api/admin/learning/results?course_id=${ctx.course.id}`, { headers: admin });
  assert.equal(results.status, 200);
  const ravi = results.data.filter(r => r.studentId === ctx.ravi.studentId);
  assert.equal(ravi.length, 3);
  assert.ok(ravi.every(r => r.student_name === "Ravi" && r.course_title && r.remaining === 0 && typeof r.percent === "number"));
  assert.equal((await api(`/api/admin/learning/results?course_id=${ctx.course.id}`, { cookie: ctx.ravi.cookie })).status, 401);
  const prog = await api(`/api/admin/learning/progress?course_id=${ctx.course.id}`, { headers: admin });
  const asha = prog.data.students.find(s => s.studentId === ctx.asha.studentId);
  assert.equal(asha.videos_completed, 1);
  assert.equal(prog.data.videos_total, 2);
});

test("mandatory videos lock the rest of the module until watched; certificate requires the final", async () => {
  const s = (await api("/api/admin/lms-settings", { headers: admin })).data.settings;
  await api("/api/admin/lms-settings", { method: "PUT", headers: json, body: { ...s, learning: { ...s.learning, video_mandatory: true } } });
  const view = (await api(`/api/student/courses/${ctx.course.id}/learning`, { cookie: ctx.ravi.cookie })).data;
  const mod = view.weeks[0].modules.find(m => m.name === "HTML Basics");
  assert.deepEqual(mod.items.map(i => [i.title, i.locked]), [["HTML Introduction", false], ["HTML quiz", true], ["HTML Forms", true], ["HTML Final", true]]);
  assert.equal((await api(`/api/learning/videos/${ctx.v2.id}/stream`, { cookie: ctx.ravi.cookie })).status, 403);
  // Asha finished video 1, so her quiz and the next video are open.
  const asha = (await api(`/api/student/courses/${ctx.course.id}/learning`, { cookie: ctx.asha.cookie })).data.weeks[0].modules.find(m => m.name === "HTML Basics");
  assert.equal(asha.items.find(i => i.title === "HTML quiz").locked, false);
  const cert = (await api(`/api/student/courses/${ctx.course.id}`, { cookie: ctx.asha.cookie })).data.course.completion;
  assert.ok(cert.requirements.some(r => r.key === "videos" && /1\/2/.test(r.label) && !r.met));
  assert.ok(cert.requirements.some(r => r.key === `final:${ctx.final.id}` && !r.met));
  await api("/api/admin/lms-settings", { method: "PUT", headers: json, body: { ...s, learning: { ...s.learning, video_mandatory: false } } });
  // Existing task-based course features keep working alongside.
  assert.equal((await api(`/api/student/courses/${ctx.course.id}/tasks`, { cookie: ctx.asha.cookie })).data.tasks.length, 160);
});

test("deleting: a final with attempts can't be deleted; a video's files are removed with it", async () => {
  assert.equal((await api(`/api/admin/learning/assessments/${ctx.final.id}`, { method: "DELETE", headers: admin })).status, 409);
  const key = (await db.collection("learning_videos").findOne({ id: ctx.v2.id })).file.key;
  assert.equal((await api(`/api/admin/learning/videos/${ctx.v2.id}`, { method: "DELETE", headers: admin })).status, 204);
  assert.ok(!fs.existsSync(path.join(STORAGE, key)));
});
