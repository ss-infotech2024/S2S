// API benchmark: times the endpoints the admin panel and student pages call most.
//   node scripts/bench.mjs [baseUrl] [rounds]
// Uses ADMIN_TOKEN from backend/.env for admin calls and a temporary student (deleted afterwards).
import "dotenv/config";
import crypto from "node:crypto";
import { MongoClient } from "mongodb";

const BASE = process.argv[2] || "http://localhost:8787";
const ROUNDS = Number(process.argv[3] || 5);
const admin = { "x-admin-token": process.env.ADMIN_TOKEN };

const median = xs => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
async function time(path, headers = {}) {
  const t = performance.now();
  const r = await fetch(BASE + path, { headers });
  const body = await r.arrayBuffer();
  return { ms: performance.now() - t, status: r.status, kb: body.byteLength / 1024 };
}

const email = `bench-${crypto.randomBytes(4).toString("hex")}@example.com`;
const reg = await fetch(`${BASE}/api/student-auth/register`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: "Bench Student", email, phone: "9876543210", password: "Bench12345x" }),
});
const { student } = await reg.json();
const cookie = reg.headers.getSetCookie().find(c => c.startsWith("s2s_student_session=")).split(";")[0];
const courses = await (await fetch(`${BASE}/api/courses`)).json();
const mern = courses.find(c => c.slug === "fullstack-mern");
await fetch(`${BASE}/api/students/${student.studentId}/courses`, { method: "PUT", headers: { ...admin, "Content-Type": "application/json" }, body: JSON.stringify({ courseIds: [mern.id] }) });
const stu = { Cookie: cookie };

const endpoints = [
  ["public  GET /api/courses", "/api/courses", {}],
  ["admin   GET /api/courses", "/api/courses", admin],
  ["admin   GET /api/course_tasks", "/api/course_tasks", admin],
  ["admin   GET /api/students", "/api/students", admin],
  ["admin   GET /api/admin/task-submissions", `/api/admin/task-submissions?course_id=${mern.id}`, admin],
  ["admin   GET /api/admin/task-progress", `/api/admin/task-progress?course_id=${mern.id}`, admin],
  ["admin   GET /api/admin/weekly-verification", `/api/admin/weekly-verification?course_id=${mern.id}&week=1`, admin],
  ["admin   GET /api/admin/lms-settings", "/api/admin/lms-settings", admin],
  ["student GET /api/student-auth/me", "/api/student-auth/me", stu],
  ["student GET /api/student/courses", "/api/student/courses", stu],
  ["student GET /api/student/courses/:id", `/api/student/courses/${mern.id}`, stu],
  ["student GET /api/student/courses/:id/tasks", `/api/student/courses/${mern.id}/tasks`, stu],
  ["student GET /api/student/lms-profile", "/api/student/lms-profile", stu],
  ["student GET /api/student/peer-reviews", `/api/student/peer-reviews?course_id=${mern.id}`, stu],
];

const rows = [];
try {
  for (const [label, path, headers] of endpoints) {
    const runs = [];
    for (let i = 0; i < ROUNDS; i++) runs.push(await time(path, headers));
    rows.push({ endpoint: label, status: runs[0].status, median_ms: Math.round(median(runs.map(r => r.ms))), size_kb: Math.round(runs[0].kb) });
  }
} finally {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "test");
  await db.collection("student_sessions").deleteMany({ studentId: student.studentId });
  await db.collection("students").deleteOne({ studentId: student.studentId, email });
  await client.close();
}
console.table(rows);
console.log(JSON.stringify(rows));
