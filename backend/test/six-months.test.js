// Moving the MERN course from 8 weeks to 6 months on a database that already has students, submissions
// and points: nothing is lost or duplicated, other courses are untouched, students who already started
// keep the 8-week plan, and every date skips weekends.
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import bcrypt from "bcryptjs";
import { MongoClient } from "mongodb";
import { FULLSTACK_COURSE, fullstackTasks } from "../src/fullstack-curriculum.js";
import { workingDayDate, addWorkingDays, isWeekend } from "../server/workdays.js";

const PORT = 8904;
const MOCK_PORT = 8914;
const BASE = `http://localhost:${PORT}`;
const DB = `s2s_sixmonth_${crypto.randomBytes(4).toString("hex")}`;
const admin = { "x-admin-token": process.env.ADMIN_TOKEN, "Content-Type": "application/json" };
const PASSWORD = "Passw0rd123";
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const mock = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "image/png" }); res.end(PNG); });

let server, mongo, db;
const ctx = {};

async function api(path, { cookie, headers = {}, body, method = "GET" } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* empty */ }
  return { status: res.status, data, res };
}

async function startServer() {
  server = spawn(process.execPath, ["server/index.js"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: String(PORT), MONGODB_DB: DB, SMTP_USER: "", STUDENT_PORTAL_URL: "", PEER_SWEEP_INTERVAL_MS: "0", PERF_LOG: "off", SCREENSHOT_LINK_HOSTS: "localhost" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", d => process.stderr.write(`[server] ${d}`));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server did not start")), 90000);
    server.stdout.on("data", d => { if (String(d).includes("API running")) { clearTimeout(timer); resolve(); } });
    server.on("exit", code => reject(new Error(`server exited with ${code}`)));
  });
}
const stopServer = () => new Promise(r => { server.once("exit", r); server.kill(); });

async function login(email) {
  const res = await fetch(`${BASE}/api/student-auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: PASSWORD }) });
  assert.equal(res.status, 200);
  return res.headers.getSetCookie().find(c => c.startsWith("s2s_student_session=")).split(";")[0];
}

before(async () => {
  assert.ok(process.env.MONGODB_URI, "MONGODB_URI must be set in backend/.env");
  mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  db = mongo.db(DB);
  await new Promise(r => mock.listen(MOCK_PORT, r));

  // A live 8-week install: the original course and tasks, as the first migration created them.
  const now = new Date().toISOString();
  const course = { ...FULLSTACK_COURSE, id: crypto.randomUUID(), created_at: now };
  const tasks = fullstackTasks(course.id, () => crypto.randomUUID());
  // The admin edited one task's title, and added a custom task of their own.
  tasks.find(t => t.type === "daily" && t.day === 2).title = "About Me page (edited by trainer)";
  tasks.push({ id: crypto.randomUUID(), course_id: course.id, type: "daily", week: 9, day: 57, order: 57, title: "Bonus: polish your profile", topic: "", description: "Extra practice.", instructions: ["Polish it."], expected_output: "A polished page.", difficulty: "Beginner", due_day: 57, due_date: "", published: true, requirements: { github: "required", live_url: "optional", linkedin: "optional" }, created_at: now });
  await db.collection("courses").insertOne(course);
  await db.collection("course_tasks").insertMany(tasks);
  await db.collection("lms_migrations").insertOne({ id: "fullstack-mern-v1", ran_at: now });

  // Another course that must not change.
  ctx.java = { id: crypto.randomUUID(), slug: "fullstack-java", title: "Full-Stack Java Developer", duration: "6 Months", status: "available", published: true, tasks_enabled: false, created_at: now };
  await db.collection("courses").insertOne({ ...ctx.java });

  // A student halfway through the 8-week plan, and one who was assigned but never started.
  const hash = await bcrypt.hash(PASSWORD, 4);
  const student = (name, start) => ({
    id: crypto.randomUUID(), studentId: `SSS-${crypto.randomBytes(4).toString("hex").toUpperCase()}`, name,
    email: `${name.toLowerCase()}-${crypto.randomBytes(3).toString("hex")}@example.com`, phone: "9876543210",
    passwordHash: hash, status: "active", assignedCourseIds: [course.id], courseStartDates: { [course.id]: start }, created_at: now,
  });
  ctx.old = student("Started", "2026-11-02"); // a Monday
  ctx.fresh = student("Fresh", "2026-12-12");  // a Saturday
  await db.collection("students").insertMany([ctx.old, ctx.fresh]);

  ctx.day10 = tasks.find(t => t.type === "daily" && t.day === 10);
  ctx.day2 = tasks.find(t => t.type === "daily" && t.day === 2);
  ctx.custom = tasks.at(-1);
  ctx.legacyIds = new Set(tasks.filter(t => t !== ctx.custom).map(t => t.id));
  ctx.sub = { id: crypto.randomUUID(), task_id: ctx.day10.id, course_id: course.id, studentId: ctx.old.studentId, status: "approved", attempt: 1, started_at: now, submitted_at: now, reviewed_at: now, github_url: "https://github.com/started/day10", history: [{ status: "approved", at: now }] };
  await db.collection("task_submissions").insertOne(ctx.sub);
  await db.collection("student_points_transactions").insertOne({ id: crypto.randomUUID(), studentId: ctx.old.studentId, course_id: course.id, kind: "daily_approved", points: 10, key: `task:${ctx.day10.id}:${ctx.old.studentId}`, ref: ctx.sub.id, created_at: now });
  ctx.course = course;

  await startServer();
  ctx.oldCookie = await login(ctx.old.email);
  ctx.freshCookie = await login(ctx.fresh.email);
});

after(async () => {
  server?.kill();
  mock.close();
  await db?.dropDatabase();
  await mongo?.close();
});

const allTasks = async () => (await db.collection("course_tasks").find({ course_id: ctx.course.id }).toArray());
const studentView = cookie => api(`/api/student/courses/${ctx.course.id}/tasks`, { cookie }).then(r => r.data);

test("the migration keeps every original task (same id) on its new working day and adds the rest once", async () => {
  const tasks = await allTasks();
  const count = type => tasks.filter(t => t.type === type && t.seed_key).length;
  assert.deepEqual([count("daily"), count("weekly"), count("project"), count("final")], [130, 26, 3, 1]);
  for (const id of ctx.legacyIds) assert.ok(tasks.some(t => t.id === id && t.plan_8_week === true), "original task kept");

  const day10 = tasks.find(t => t.id === ctx.day10.id);
  assert.deepEqual([day10.week, day10.day, day10.due_day, day10.title], [3, 14, 14, ctx.day10.title], "original day 10 is now working day 14");
  const day2 = tasks.find(t => t.id === ctx.day2.id);
  assert.equal(day2.title, "About Me page (edited by trainer)", "the trainer's edit is kept");
  assert.equal(day2.day, 3);
  const custom = tasks.find(t => t.id === ctx.custom.id);
  assert.equal(custom.day, 57);
  assert.ok(!custom.seed_key, "the trainer's own task is left alone");

  const course = await db.collection("courses").findOne({ id: ctx.course.id });
  assert.equal(course.duration, "6 Months");
  assert.equal(course.task_weeks.length, 26);
  const { _id, ...java } = await db.collection("courses").findOne({ id: ctx.java.id });
  assert.deepEqual(java, ctx.java, "the Java course is untouched");
});

test("existing submissions, points and history are preserved", async () => {
  const sub = await db.collection("task_submissions").findOne({ id: ctx.sub.id });
  assert.equal(sub.status, "approved");
  assert.equal(sub.task_id, ctx.day10.id);
  assert.equal(await db.collection("student_points_transactions").countDocuments({ studentId: ctx.old.studentId }), 1);
});

test("a student who already started stays on the 8-week plan; new tasks are optional for them", async () => {
  const view = await studentView(ctx.oldCookie);
  assert.equal(view.plan, "8-week");
  assert.equal(view.progress.total, 68, "progress counts the original 68 tasks");
  assert.equal(view.progress.approved, 1);
  assert.ok(view.tasks.find(t => t.id === ctx.day10.id && !t.optional && t.status === "approved"));
  assert.ok(view.tasks.filter(t => t.optional).length >= 92, "new tasks are optional for them");

  // Their remaining deadlines follow the working-day calendar from their original start (a Monday).
  const day14 = view.tasks.find(t => t.id === ctx.day10.id);
  assert.equal(day14.due_date, workingDayDate("2026-11-02", 14));
  assert.ok(view.tasks.every(t => !t.due_date || !isWeekend(t.due_date)), "no deadline on a weekend");

  const cert = (await api(`/api/student/courses/${ctx.course.id}`, { cookie: ctx.oldCookie })).data.course.completion;
  assert.match(cert.requirements.find(r => r.key === "tasks").label, /\(0\/12\)/, "certificate: the 8 original weekly assignments, 3 projects and final");
});

test("a new student follows the full 6-month plan, and a weekend start begins on Monday", async () => {
  const view = await studentView(ctx.freshCookie);
  assert.equal(view.plan, "6-month");
  assert.equal(view.progress.total, 161, "130 daily + 26 weekly + 3 projects + final + the trainer's own task");
  assert.equal(view.start_date, "2026-12-14", "started on Saturday → day 1 is Monday");
  const daily = n => view.tasks.find(t => t.type === "daily" && t.day === n);
  assert.equal(daily(1).due_date, "2026-12-14");
  assert.equal(daily(5).due_date, "2026-12-18");
  assert.equal(daily(6).due_date, "2026-12-21", "day 6 is the next Monday");
  assert.equal(view.tasks.find(t => t.type === "weekly" && t.week === 1).due_date, "2026-12-18", "weekly assignments are due on Friday");
  assert.ok(view.tasks.every(t => !isWeekend(t.due_date)));

  // Sunday and Friday starts.
  await db.collection("students").updateOne({ studentId: ctx.fresh.studentId }, { $set: { [`courseStartDates.${ctx.course.id}`]: "2026-12-13" } });
  assert.equal((await studentView(ctx.freshCookie)).start_date, "2026-12-14");
  await db.collection("students").updateOne({ studentId: ctx.fresh.studentId }, { $set: { [`courseStartDates.${ctx.course.id}`]: "2026-12-11" } });
  const friday = await studentView(ctx.freshCookie);
  assert.equal(friday.tasks.find(t => t.type === "daily" && t.day === 2).due_date, "2026-12-14", "Friday start: day 2 is Monday");
});

test("a fixed deadline set by the admin is used as-is", async () => {
  const task = (await allTasks()).find(t => t.seed_key === "mern6:daily:20");
  assert.equal((await api(`/api/course_tasks/${task.id}`, { method: "PUT", headers: admin, body: { due_date: "2027-01-15" } })).status, 200);
  const view = await studentView(ctx.freshCookie);
  assert.equal(view.tasks.find(t => t.id === task.id).due_date, "2027-01-15");
});

test("peer review deadlines count working days", async () => {
  const day1 = (await studentView(ctx.freshCookie)).tasks.find(t => t.type === "daily" && t.day === 1);
  for (const [cookie, name] of [[ctx.oldCookie, "old"], [ctx.freshCookie, "fresh"]]) {
    await api(`/api/student/courses/${ctx.course.id}/tasks/${day1.id}/start`, { method: "POST", cookie });
    const r = await api(`/api/student/courses/${ctx.course.id}/tasks/${day1.id}/submission`, {
      method: "POST", cookie, body: { github_url: `https://github.com/${name}/day1`, screenshots: [{ source: "github", url: `http://localhost:${MOCK_PORT}/img/${name}.png` }] },
    });
    assert.equal(r.status, 200);
  }
  const assignments = await db.collection("peer_review_assignments").find({ task_id: day1.id }).toArray();
  assert.ok(assignments.length >= 1);
  for (const a of assignments) {
    assert.equal(a.due_at, addWorkingDays(a.assigned_at, 2).toISOString());
    assert.ok(!isWeekend(new Date(a.due_at)), "a review is never due on a weekend");
  }
});

test("the admin can move a student to the 6-month plan; certificate rules follow the plan", async () => {
  // Approve every graded task of the 8-week plan → the task requirement is met on that plan.
  const graded = (await allTasks()).filter(t => t.plan_8_week && t.type !== "daily");
  assert.equal(graded.length, 12);
  const now = new Date().toISOString();
  await db.collection("task_submissions").insertMany(graded.map(t => ({ id: crypto.randomUUID(), task_id: t.id, course_id: ctx.course.id, studentId: ctx.old.studentId, status: "approved", attempt: 1, submitted_at: now, history: [] })));
  let cert = (await api(`/api/student/courses/${ctx.course.id}`, { cookie: ctx.oldCookie })).data.course.completion;
  assert.equal(cert.requirements.find(r => r.key === "tasks").met, true);

  const move = await api(`/api/admin/students/${ctx.old.studentId}/task-plan`, { method: "POST", headers: admin, body: { course_id: ctx.course.id, plan: "6-month" } });
  assert.equal(move.status, 200);
  cert = (await api(`/api/student/courses/${ctx.course.id}`, { cookie: ctx.oldCookie })).data.course.completion;
  const req = cert.requirements.find(r => r.key === "tasks");
  assert.equal(req.met, false);
  assert.match(req.label, /\(12\/30\)/, "26 weekly assignments + 3 projects + final");
  assert.equal((await studentView(ctx.oldCookie)).plan, "6-month");
  const progress = (await api(`/api/admin/task-progress?course_id=${ctx.course.id}`, { headers: admin })).data;
  assert.equal(progress.students.find(s => s.studentId === ctx.old.studentId).plan, "6-month");
  assert.equal((await api(`/api/admin/students/${ctx.old.studentId}/task-plan`, { method: "POST", headers: admin, body: { course_id: ctx.course.id, plan: "weird" } })).status, 400);
});

test("restarting the server never runs the migration twice or duplicates tasks", async () => {
  const before = (await allTasks()).length;
  await stopServer();
  await startServer();
  assert.equal((await allTasks()).length, before);
  assert.equal(await db.collection("lms_migrations").countDocuments({ id: "fullstack-mern-v3-6-months" }), 1);
});
