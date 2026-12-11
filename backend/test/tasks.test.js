// End-to-end checks for task-based learning: the Full Stack (MERN) migration, course status rules,
// the student task flow and admin review. Starts the real server against a throwaway database
// on MONGODB_URI and drops it afterwards.
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import { MongoClient } from "mongodb";

const PORT = 8901;
const BASE = `http://localhost:${PORT}`;
const DB = `s2s_tasktest_${crypto.randomBytes(4).toString("hex")}`;
const TOKEN = process.env.ADMIN_TOKEN;

let server;
let mongo;
let db;
// Stands in for GitHub: serves a screenshot image for the daily-task submissions.
const MOCK_PORT = 8911;
const mock = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "image/png" });
  res.end(Buffer.from("89504e470d0a1a0a", "hex"));
});
const SHOT = `http://localhost:${MOCK_PORT}/shot.png`;

const admin = { "x-admin-token": TOKEN, "Content-Type": "application/json" };

async function api(path, { cookie, headers = {}, body, method = "GET" } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data, res };
}

const sessionCookie = res =>
  res.headers.getSetCookie().find(c => c.startsWith("s2s_student_session="))?.split(";")[0];

async function register(name) {
  const email = `${name.toLowerCase()}-${crypto.randomBytes(3).toString("hex")}@example.com`;
  const { status, data, res } = await api("/api/student-auth/register", {
    method: "POST",
    body: { name, email, phone: "9876543210", password: "Passw0rd123" },
  });
  assert.equal(status, 201);
  return { cookie: sessionCookie(res), studentId: data.student.studentId, email };
}

const ctx = {};
const taskUrl = (taskId, action) => `/api/student/courses/${ctx.mern.id}/tasks/${taskId}/${action}`;

before(async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI must be set in backend/.env");
  mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  db = mongo.db(DB);
  await new Promise(r => mock.listen(MOCK_PORT, r));

  server = spawn(process.execPath, ["server/index.js"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: String(PORT), MONGODB_DB: DB, SMTP_USER: "", STUDENT_PORTAL_URL: "", PEER_SWEEP_INTERVAL_MS: "0", PERF_LOG: "off", SCREENSHOT_LINK_HOSTS: "localhost" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", d => process.stderr.write(`[server] ${d}`));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 90000);
    server.stdout.on("data", d => {
      if (String(d).includes("API running")) { clearTimeout(timer); resolve(); }
    });
    server.on("exit", code => reject(new Error(`server exited with ${code}`)));
  });

  const courses = (await api("/api/courses", { headers: admin })).data;
  ctx.mern = courses.find(c => c.slug === "fullstack-mern");
  ctx.java = courses.find(c => c.slug === "fullstack-java");
  ctx.a = await register("Asha");
  ctx.b = await register("Ravi");
  assert.equal((await api(`/api/students/${ctx.a.studentId}/courses`, { method: "PUT", headers: admin, body: { courseIds: [ctx.mern.id, ctx.java.id] } })).status, 200);
});

after(async () => {
  server?.kill();
  mock.close();
  await db?.dropDatabase();
  await mongo?.close();
});

test("the migration creates the MERN course with a 6-month (26-week, 130-day) task curriculum", async () => {
  assert.ok(ctx.mern, "MERN course exists");
  assert.equal(ctx.mern.status, "available");
  assert.equal(ctx.mern.tasks_enabled, true);
  assert.equal(ctx.mern.lectures_enabled, false);

  const tasks = (await api("/api/course_tasks", { headers: admin })).data.filter(t => t.course_id === ctx.mern.id);
  const count = type => tasks.filter(t => t.type === type).length;
  assert.equal(count("daily"), 130);
  assert.equal(count("weekly"), 26);
  assert.equal(count("project"), 3);
  assert.equal(count("final"), 1);
  for (let week = 1; week <= 26; week++) {
    assert.equal(tasks.filter(t => t.type === "daily" && t.week === week).length, 5, `week ${week} has 5 daily tasks (Monday–Friday)`);
    assert.equal(tasks.filter(t => t.type === "weekly" && t.week === week).length, 1, `week ${week} has one weekly assignment`);
  }
  assert.equal(new Set(tasks.filter(t => t.type === "daily").map(t => t.day)).size, 130);
  assert.ok(tasks.every(t => t.guide?.en?.why && t.guide?.hi?.what && t.guide.hi.steps.length), "every task has English and Hinglish explanations");
  const course = (await api(`/api/courses/${ctx.mern.id}`, { headers: admin })).data;
  assert.equal(course.duration, "6 Months");
  assert.equal(course.task_weeks.length, 26);
  for (const t of tasks) {
    for (const key of ["title", "topic", "description", "expected_output", "difficulty"]) assert.ok(t[key], `${t.title} has ${key}`);
    assert.ok(t.instructions.length > 0);
    assert.ok(t.due_day >= 1);
  }
  assert.ok(tasks.filter(t => t.type === "project" || t.type === "final").every(t => t.requirements.linkedin === "required"));
  assert.ok(tasks.filter(t => t.type === "daily").every(t => t.requirements.linkedin === "optional"));
});

test("Coming Soon courses are listed but closed for enrollment; inactive courses are hidden", async () => {
  const pub = (await api("/api/courses")).data;
  for (const slug of ["data-analytics", "cyber-security", "ai-machine-learning", "ui-ux-design"]) {
    assert.equal(pub.find(c => c.slug === slug)?.status, "coming_soon", slug);
  }
  const da = pub.find(c => c.slug === "data-analytics");
  const enroll = await api("/api/enrollments", {
    method: "POST",
    body: { name: "Test User", email: "test-user@example.com", phone: "9876543210", college: "Test College", courseId: da.id },
  });
  assert.equal(enroll.status, 400);
  assert.match(enroll.data.error, /coming soon/i);

  assert.equal((await api(`/api/courses/${ctx.java.id}`, { method: "PUT", headers: admin, body: { status: "inactive" } })).status, 200);
  assert.ok(!(await api("/api/courses")).data.some(c => c.id === ctx.java.id), "inactive course hidden publicly");
  assert.ok((await api("/api/courses", { headers: admin })).data.some(c => c.id === ctx.java.id), "admin still sees it");
  await api(`/api/courses/${ctx.java.id}`, { method: "PUT", headers: admin, body: { status: "available" } });
});

test("only assigned students can open tasks, and only on task-enabled courses", async () => {
  assert.equal((await api(`/api/student/courses/${ctx.mern.id}/tasks`)).status, 401);
  assert.equal((await api(`/api/student/courses/${ctx.mern.id}/tasks`, { cookie: ctx.b.cookie })).status, 403);
  assert.equal((await api(`/api/student/courses/${ctx.java.id}/tasks`, { cookie: ctx.a.cookie })).status, 404);

  const { status, data } = await api(`/api/student/courses/${ctx.mern.id}/tasks`, { cookie: ctx.a.cookie });
  assert.equal(status, 200);
  assert.equal(data.tasks.length, 160);
  assert.equal(data.plan, "6-month");
  assert.ok(data.tasks.every(t => t.status === "not_started"));
  assert.match(data.start_date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(data.tasks.find(t => t.type === "daily" && t.day === 1).due_date, data.start_date);
  assert.equal(data.progress.percent, 0);
  ctx.daily1 = data.tasks.find(t => t.type === "daily" && t.day === 1);
  ctx.project = data.tasks.find(t => t.type === "project");
});

test("a student starts, submits, gets changes requested, resubmits and is approved", async () => {
  const started = await api(taskUrl(ctx.daily1.id, "start"), { method: "POST", cookie: ctx.a.cookie });
  assert.equal(started.data.task.status, "in_progress");

  // GitHub is required for daily tasks and must be a github.com link.
  assert.equal((await api(taskUrl(ctx.daily1.id, "submission"), { method: "POST", cookie: ctx.a.cookie, body: {} })).status, 400);
  assert.equal((await api(taskUrl(ctx.daily1.id, "submission"), { method: "POST", cookie: ctx.a.cookie, body: { github_url: "https://example.com/repo" } })).status, 400);

  const submitted = await api(taskUrl(ctx.daily1.id, "submission"), {
    method: "POST", cookie: ctx.a.cookie, body: { github_url: "https://github.com/asha/fullstack-journey", notes: "First try", screenshots: [{ source: "github", url: SHOT }] },
  });
  assert.equal(submitted.status, 200);
  // No classmates on the course to review it, so it goes straight to the trainer.
  assert.equal(submitted.data.task.status, "admin_review");
  assert.equal(submitted.data.task.submission.attempt, 1);

  const subs = (await api(`/api/admin/task-submissions?course_id=${ctx.mern.id}`, { headers: admin })).data;
  const sub = subs.find(s => s.task_id === ctx.daily1.id && s.studentId === ctx.a.studentId);
  assert.equal(sub.student_email, ctx.a.email);

  assert.equal((await api(`/api/admin/task-submissions/${sub.id}/review`, { method: "POST", headers: admin, body: { action: "start_review" } })).data.status, "under_review");
  // While under review the student cannot change it.
  assert.equal((await api(taskUrl(ctx.daily1.id, "submission"), { method: "POST", cookie: ctx.a.cookie, body: { github_url: "https://github.com/asha/x" } })).status, 409);
  // Feedback is mandatory when requesting changes.
  assert.equal((await api(`/api/admin/task-submissions/${sub.id}/review`, { method: "POST", headers: admin, body: { action: "request_changes" } })).status, 400);
  const changes = await api(`/api/admin/task-submissions/${sub.id}/review`, {
    method: "POST", headers: admin, body: { action: "request_changes", feedback: "Add a README to the repository." },
  });
  assert.equal(changes.data.status, "changes_requested");

  let view = (await api(`/api/student/courses/${ctx.mern.id}/tasks`, { cookie: ctx.a.cookie })).data;
  let task = view.tasks.find(t => t.id === ctx.daily1.id);
  assert.equal(task.status, "changes_requested");
  assert.equal(task.submission.feedback, "Add a README to the repository.");
  assert.equal(view.progress.approved, 0, "changes requested does not count as completed");

  const resubmitted = await api(taskUrl(ctx.daily1.id, "submission"), {
    method: "POST", cookie: ctx.a.cookie, body: { github_url: "https://github.com/asha/fullstack-journey", notes: "README added", screenshots: [{ source: "github", url: SHOT }] },
  });
  assert.equal(resubmitted.data.task.submission.attempt, 2);
  assert.equal((await api(`/api/admin/task-submissions/${sub.id}/review`, { method: "POST", headers: admin, body: { action: "approve", feedback: "Well done" } })).data.status, "approved");

  view = (await api(`/api/student/courses/${ctx.mern.id}/tasks`, { cookie: ctx.a.cookie })).data;
  task = view.tasks.find(t => t.id === ctx.daily1.id);
  assert.equal(task.status, "approved");
  assert.ok(task.submission.history.map(h => h.status).join(",").startsWith("in_progress,submitted,admin_review,under_review,changes_requested,submitted,admin_review,approved"));
  assert.equal(task.submission.previous_attempts.length, 1, "the first attempt is kept");
  assert.equal(view.progress.approved, 1);
  assert.equal(view.progress.percent, Math.round(100 / 160));
  assert.equal((await api(taskUrl(ctx.daily1.id, "submission"), { method: "POST", cookie: ctx.a.cookie, body: { github_url: "https://github.com/asha/x" } })).status, 409);
});

test("major projects require GitHub, live and LinkedIn URLs", async () => {
  const missing = await api(taskUrl(ctx.project.id, "submission"), {
    method: "POST", cookie: ctx.a.cookie, body: { github_url: "https://github.com/asha/portfolio", live_url: "https://asha.dev" },
  });
  assert.equal(missing.status, 400);
  assert.ok(missing.data.fields.linkedin_url);
  const ok = await api(taskUrl(ctx.project.id, "submission"), {
    method: "POST", cookie: ctx.a.cookie,
    body: { github_url: "https://github.com/asha/portfolio", live_url: "https://asha.dev", linkedin_url: "https://www.linkedin.com/posts/asha_portfolio" },
  });
  assert.equal(ok.status, 200);
});

test("admins can change a task's requirements, and see approved-only progress per student", async () => {
  const put = await api(`/api/course_tasks/${ctx.daily1.id}`, {
    method: "PUT", headers: admin, body: { requirements: { github: "required", live_url: "optional", linkedin: "required" } },
  });
  assert.equal(put.status, 200);
  assert.equal(put.data.requirements.linkedin, "required");

  // Tasks with submissions cannot be deleted.
  assert.equal((await api(`/api/course_tasks/${ctx.daily1.id}`, { method: "DELETE", headers: admin })).status, 409);
  // Students cannot write tasks or submissions through the generic API.
  assert.equal((await api("/api/course_tasks", { method: "POST", cookie: ctx.a.cookie, body: { title: "x" } })).status, 401);
  assert.equal((await api("/api/task_submissions", { method: "POST", headers: admin, body: {} })).status, 405);

  const progress = (await api(`/api/admin/task-progress?course_id=${ctx.mern.id}`, { headers: admin })).data;
  const asha = progress.students.find(s => s.studentId === ctx.a.studentId);
  assert.equal(progress.total_tasks, 160);
  assert.equal(asha.approved, 1);
  assert.equal(asha.byStatus.submitted, 1);

  const course = (await api(`/api/student/courses/${ctx.mern.id}`, { cookie: ctx.a.cookie })).data.course;
  assert.equal(course.completion.approvedTasks, 1);
  assert.equal(course.completion.eligible, false);
});
