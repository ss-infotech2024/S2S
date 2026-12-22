// Video page, resources, comments and moderation: the single-video endpoint and its place in the
// sequence, resource uploads (type/content/size checks) and links, download permissions, threaded
// comments with ownership rules, duplicate-proof likes, reports, admin moderation, and cleanup when
// a video is deleted. Existing progress and MCQ behaviour is covered by learning.test.js.
import "dotenv/config";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MongoClient } from "mongodb";

const PORT = 8907;
const BASE = `http://localhost:${PORT}`;
const DB = `s2s_vcomm_${crypto.randomBytes(4).toString("hex")}`;
const STORAGE = fs.mkdtempSync(path.join(os.tmpdir(), "s2s-vcomm-"));
const admin = { "x-admin-token": process.env.ADMIN_TOKEN };
const json = { ...admin, "Content-Type": "application/json" };

let server, mongo, db;
const ctx = {};

const MP4 = Buffer.concat([Buffer.from("00000018667479706d703432000000006d703432", "hex"), crypto.randomBytes(64 * 1024)]);
const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), crypto.randomBytes(4096)]);
const PPTX = Buffer.concat([Buffer.from("504b0304", "hex"), crypto.randomBytes(4096)]);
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
    body: JSON.stringify({ name, email: `${name.toLowerCase().replace(/\W/g, "")}-${crypto.randomBytes(3).toString("hex")}@example.com`, phone: "9876543210", password: "Passw0rd123" }),
  });
  const data = await res.json();
  return { cookie: res.headers.getSetCookie().find(c => c.startsWith("s2s_student_session=")).split(";")[0], studentId: data.student.studentId };
}
const assign = (s, courseId) => api(`/api/students/${s.studentId}/courses`, { method: "PUT", headers: json, body: { courseIds: [courseId] } });
const uploadResource = (id, buf, name) => api(`/api/admin/learning/resources/${id}/file`, { method: "POST", headers: { ...admin, "Content-Type": "application/octet-stream", "x-file-name": encodeURIComponent(name) }, raw: buf });
const comment = (s, videoId, body, parent_id) => api(`/api/student/learning/videos/${videoId}/comments`, { method: "POST", cookie: s.cookie, body: { body, parent_id } });
const setMandatory = async on => {
  const s = (await api("/api/admin/lms-settings", { headers: admin })).data.settings;
  await api("/api/admin/lms-settings", { method: "PUT", headers: json, body: { ...s, learning: { ...s.learning, video_mandatory: on } } });
};

async function makeVideo(title, order) {
  const v = (await api("/api/admin/learning/videos", { method: "POST", headers: json, body: { course_id: ctx.course.id, week: 1, module: "HTML Basics", title, duration_seconds: 60, order } })).data;
  await api(`/api/admin/learning/videos/${v.id}/file`, { method: "POST", headers: { ...admin, "Content-Type": "video/mp4" }, raw: MP4 });
  await api(`/api/admin/learning/videos/${v.id}`, { method: "PUT", headers: json, body: { published: true } });
  return v;
}

before(async () => {
  mongo = new MongoClient(process.env.MONGODB_URI);
  await mongo.connect();
  db = mongo.db(DB);
  server = spawn(process.execPath, ["server/index.js"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, PORT: String(PORT), MONGODB_DB: DB, SMTP_USER: "", STUDENT_PORTAL_URL: "", PERF_LOG: "off", PEER_SWEEP_INTERVAL_MS: "0", LEARNING_STORAGE_DIR: STORAGE, RESOURCE_MAX_MB: "1" },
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
  [ctx.asha, ctx.ravi, ctx.meera, ctx.outsider] = await Promise.all(["Asha Verma", "Ravi", "Meera", "Outsider"].map(register));
  await Promise.all([assign(ctx.asha, ctx.course.id), assign(ctx.ravi, ctx.course.id), assign(ctx.meera, ctx.course.id), assign(ctx.outsider, ctx.other.id)]);
  ctx.v1 = await makeVideo("Introduction to HTML", 10);
  const q = { text: "Tag for a link?", options: ["p", "a", "li", "div"], correct: 1, explanation: "", points: 2 };
  ctx.practice = (await api("/api/admin/learning/assessments", { method: "POST", headers: json, body: { course_id: ctx.course.id, kind: "practice", title: "HTML practice", week: 1, module: "HTML Basics", order: 20, questions: [q] } })).data;
  await api(`/api/admin/learning/assessments/${ctx.practice.id}`, { method: "PUT", headers: json, body: { published: true } });
  ctx.v2 = await makeVideo("HTML Forms", 30);
});

after(async () => {
  server?.kill();
  await db?.dropDatabase();
  await mongo?.close();
  fs.rmSync(STORAGE, { recursive: true, force: true });
});

test("video page: details, course/week info and the sequence Video → Practice MCQ → Video", async () => {
  const r = await api(`/api/student/learning/videos/${ctx.v1.id}`, { cookie: ctx.asha.cookie });
  assert.equal(r.status, 200);
  assert.equal(r.data.video.title, "Introduction to HTML");
  assert.equal(r.data.course.id, ctx.course.id);
  assert.equal(r.data.week.number, 1);
  assert.equal(r.data.module, "HTML Basics");
  assert.equal(r.data.video.comments_enabled, true);
  assert.equal(r.data.prev, null);
  assert.deepEqual([r.data.next.kind, r.data.next.id], ["practice", ctx.practice.id], "the practice MCQ comes next");
  assert.deepEqual(r.data.playlist.map(i => i.title), ["Introduction to HTML", "HTML practice", "HTML Forms"]);
  assert.equal((await api(`/api/student/learning/videos/${ctx.v2.id}`, { cookie: ctx.asha.cookie })).data.prev.id, ctx.practice.id);
  assert.equal((await api(`/api/student/learning/videos/${ctx.v1.id}`)).status, 401);
  assert.equal((await api(`/api/student/learning/videos/${ctx.v1.id}`, { cookie: ctx.outsider.cookie })).status, 403);
  // The course "Videos" tab still has the same shape (refactored onto the same builder).
  const tab = (await api(`/api/student/courses/${ctx.course.id}/learning`, { cookie: ctx.asha.cookie })).data;
  assert.deepEqual(tab.weeks[0].modules[0].items.map(i => i.kind), ["video", "practice", "video"]);
  assert.equal(tab.summary.videos_total, 2);
});

test("admin attaches file and link resources; type, extension, content and size are validated", async () => {
  const base = `/api/admin/learning/videos/${ctx.v1.id}/resources`;
  const add = body => api(base, { method: "POST", headers: json, body });
  assert.equal((await api(base, { method: "POST", cookie: ctx.asha.cookie, body: { title: "x", type: "pdf" } })).status, 401, "students can't manage resources");
  assert.equal((await add({ title: "", type: "pdf" })).status, 400);
  assert.equal((await add({ title: "Bad", type: "nope" })).status, 400);
  assert.equal((await add({ title: "MDN", type: "docs", url: "javascript:alert(1)" })).status, 400, "only http(s) links");
  assert.equal((await add({ title: "Code", type: "github", url: "https://gitlab.com/x/y" })).status, 400, "GitHub links must be github.com");

  const notes = (await add({ title: "HTML Notes", description: "Chapter notes", type: "pdf" })).data;
  const slides = (await add({ title: "HTML Complete Presentation", type: "ppt" })).data;
  const mdn = (await add({ title: "MDN HTML Documentation", type: "docs", url: "https://developer.mozilla.org/en-US/docs/Web/HTML" })).data;
  const repo = (await add({ title: "HTML Source Code", type: "github", url: "https://github.com/example/html-intro" })).data;
  Object.assign(ctx, { notes, slides, mdn, repo });
  assert.equal(notes.pending, true, "a file resource waits for its file");
  assert.equal(mdn.source, "link");

  assert.equal((await uploadResource(notes.id, PDF, "notes.docx")).status, 415, "extension must fit the type");
  assert.equal((await uploadResource(notes.id, Buffer.from("plain text pretending to be a pdf file"), "notes.pdf")).status, 415, "content must match");
  assert.equal((await uploadResource(notes.id, Buffer.concat([PDF, crypto.randomBytes(1024 * 1024)]), "notes.pdf")).status, 413, "over RESOURCE_MAX_MB");
  assert.equal((await uploadResource(mdn.id, PDF, "x.pdf")).status, 400, "links take no file");
  const up = await uploadResource(notes.id, PDF, "HTML Notes.pdf");
  assert.equal(up.status, 200);
  assert.equal(up.data.file.size, PDF.length);
  assert.equal(up.data.preview, "pdf");
  assert.equal((await uploadResource(slides.id, PPTX, "slides.pptx")).status, 200);

  const stored = await db.collection("video_resources").findOne({ id: notes.id });
  assert.ok(stored.file.key && !("data" in stored.file), "only metadata in MongoDB");
  assert.ok(fs.existsSync(path.join(STORAGE, stored.file.key)), "file on storage");

  // Reorder and edit.
  await api(`${base}/reorder`, { method: "POST", headers: json, body: { items: [repo.id, notes.id, slides.id, mdn.id] } });
  const listed = (await api(base, { headers: admin })).data;
  assert.deepEqual(listed.map(r => r.title), ["HTML Source Code", "HTML Notes", "HTML Complete Presentation", "MDN HTML Documentation"]);
  const edit = await api(`/api/admin/learning/resources/${mdn.id}`, { method: "PUT", headers: json, body: { description: "Reference" } });
  assert.equal(edit.data.description, "Reference");
});

test("students see a video's resources, preview and download files only if they can open the video", async () => {
  const pending = (await api(`/api/admin/learning/videos/${ctx.v1.id}/resources`, { method: "POST", headers: json, body: { title: "Practice Questions", type: "pdf" } })).data;
  const list = await api(`/api/student/learning/videos/${ctx.v1.id}/resources`, { cookie: ctx.asha.cookie });
  assert.equal(list.status, 200);
  assert.ok(!list.data.some(r => r.id === pending.id), "a file resource without its file is hidden");
  const notes = list.data.find(r => r.id === ctx.notes.id);
  assert.ok(notes.file_url && !("key" in notes.file));
  assert.equal(list.data.find(r => r.id === ctx.repo.id).url, "https://github.com/example/html-intro");

  assert.equal((await api(`/api/student/learning/videos/${ctx.v1.id}/resources`, { cookie: ctx.outsider.cookie })).status, 403);
  const url = `/api/learning/resources/${ctx.notes.id}/file`;
  assert.equal((await api(url)).status, 401);
  assert.equal((await api(url, { cookie: ctx.outsider.cookie })).status, 403, "download permission is checked");
  const inline = await api(url, { cookie: ctx.asha.cookie });
  assert.equal(inline.status, 200);
  assert.ok(inline.buf.equals(PDF));
  assert.equal(inline.headers.get("content-type"), "application/pdf");
  assert.match(inline.headers.get("content-disposition"), /^inline/);
  assert.match((await api(`${url}?download=1`, { cookie: ctx.asha.cookie })).headers.get("content-disposition"), /^attachment; filename="HTML Notes.pdf"/);
  assert.match((await api(`/api/learning/resources/${ctx.slides.id}/file`, { cookie: ctx.asha.cookie })).headers.get("content-disposition"), /^attachment/, "office files always download");
  assert.equal((await api(url, { headers: admin })).status, 200, "admin can open any file");

  // Unpublished videos hide their resources too.
  await api(`/api/admin/learning/videos/${ctx.v1.id}`, { method: "PUT", headers: json, body: { published: false } });
  assert.equal((await api(url, { cookie: ctx.asha.cookie })).status, 404);
  await api(`/api/admin/learning/videos/${ctx.v1.id}`, { method: "PUT", headers: json, body: { published: true } });
});

test("mandatory videos also lock the next video's resources and comments", async () => {
  await api(`/api/admin/learning/videos/${ctx.v2.id}/resources`, { method: "POST", headers: json, body: { title: "Forms on MDN", type: "website", url: "https://developer.mozilla.org/" } });
  await setMandatory(true);
  try {
    const page = await api(`/api/student/learning/videos/${ctx.v2.id}`, { cookie: ctx.ravi.cookie });
    assert.equal(page.status, 200);
    assert.equal(page.data.video.locked, true);
    assert.equal(page.data.video.stream_url, null, "a locked video isn't playable");
    assert.equal((await api(`/api/student/learning/videos/${ctx.v2.id}/resources`, { cookie: ctx.ravi.cookie })).status, 403);
    assert.equal((await api(`/api/student/learning/videos/${ctx.v2.id}/comments`, { cookie: ctx.ravi.cookie })).status, 403);
    assert.equal((await api(`/api/student/learning/videos/${ctx.v1.id}/comments`, { cookie: ctx.ravi.cookie })).status, 200, "the first video is open");
  } finally {
    await setMandatory(false);
  }
});

test("comments: post, reply (threaded), paginate, timestamps and author info", async () => {
  const v = ctx.v1.id;
  assert.equal((await comment(ctx.outsider, v, "hi")).status, 403, "only students of the course");
  assert.equal((await comment(ctx.asha, v, "   ")).status, 400);
  assert.equal((await comment(ctx.asha, v, "x".repeat(2001))).status, 400);
  const a = await comment(ctx.asha, v, "Can you explain the difference between div and section?");
  assert.equal(a.status, 201);
  assert.equal(a.data.author.name, "Asha Verma");
  assert.equal(a.data.author.initials, "AV");
  assert.equal(a.data.mine, true);
  assert.ok(a.data.created_at);
  const b = (await comment(ctx.ravi, v, "Please share more practical examples.")).data;
  const c = (await comment(ctx.meera, v, "Great explanation!")).data;
  Object.assign(ctx, { ca: a.data, cb: b, cc: c });

  const r1 = await comment(ctx.ravi, v, "section groups related content; div has no meaning.", a.data.id);
  assert.equal(r1.status, 201);
  assert.equal(r1.data.parent_id, a.data.id);
  // A reply to a reply joins the same thread (one level, like YouTube).
  const r2 = (await comment(ctx.asha, v, "Thanks Ravi!", r1.data.id)).data;
  assert.equal(r2.parent_id, a.data.id);
  ctx.r1 = r1.data; ctx.r2 = r2;
  assert.equal((await comment(ctx.asha, v, "bad parent", crypto.randomUUID())).status, 404);

  const page1 = (await api(`/api/student/learning/videos/${v}/comments?limit=2`, { cookie: ctx.meera.cookie })).data;
  assert.equal(page1.total, 5, "all visible comments and replies");
  assert.deepEqual(page1.items.map(x => x.body), ["Great explanation!", "Please share more practical examples."], "newest first");
  assert.equal(page1.items[0].mine, true);
  assert.equal(page1.items[1].mine, false);
  assert.equal(page1.next_offset, 2);
  const page2 = (await api(`/api/student/learning/videos/${v}/comments?limit=2&offset=2`, { cookie: ctx.meera.cookie })).data;
  assert.equal(page2.items[0].reply_count, 2);
  assert.equal(page2.next_offset, null);
  const replies = (await api(`/api/student/learning/comments/${a.data.id}/replies`, { cookie: ctx.meera.cookie })).data;
  assert.deepEqual(replies.items.map(x => x.body), ["section groups related content; div has no meaning.", "Thanks Ravi!"], "oldest first");
  assert.equal((await api(`/api/student/learning/comments/${a.data.id}/replies`, { cookie: ctx.outsider.cookie })).status, 403);
  // Comments belong to their own video.
  assert.equal((await api(`/api/student/learning/videos/${ctx.v2.id}/comments`, { cookie: ctx.meera.cookie })).data.total, 0);
});

test("students edit and delete only their own comments; a deleted comment with replies keeps the thread", async () => {
  const edit = (s, id, body) => api(`/api/student/learning/comments/${id}`, { method: "PUT", cookie: s.cookie, body: { body } });
  const del = (s, id) => api(`/api/student/learning/comments/${id}`, { method: "DELETE", cookie: s.cookie });
  assert.equal((await edit(ctx.ravi, ctx.ca.id, "hacked")).status, 403);
  assert.equal((await del(ctx.ravi, ctx.ca.id)).status, 403);
  const ok = await edit(ctx.asha, ctx.ca.id, "Can you explain div vs section with an example?");
  assert.equal(ok.status, 200);
  assert.ok(ok.data.edited_at);

  // Deleting a reply removes it and updates the count.
  assert.equal((await del(ctx.asha, ctx.r2.id)).status, 200);
  assert.equal((await db.collection("video_comments").findOne({ id: ctx.ca.id })).reply_count, 1);
  // Deleting a comment that has replies keeps the replies.
  const kept = await del(ctx.asha, ctx.ca.id);
  assert.equal(kept.data.kept_thread, true);
  const list = (await api(`/api/student/learning/videos/${ctx.v1.id}/comments`, { cookie: ctx.meera.cookie })).data;
  const ghost = list.items.find(x => x.id === ctx.ca.id);
  assert.equal(ghost.deleted, true);
  assert.equal(ghost.body, "");
  assert.equal(ghost.author, null);
  assert.equal((await edit(ctx.asha, ctx.ca.id, "back")).status, 403, "deleted comments can't be edited");
  // When its last reply goes, the deleted comment goes too.
  await del(ctx.ravi, ctx.r1.id);
  assert.equal(await db.collection("video_comments").countDocuments({ id: ctx.ca.id }), 0);
});

test("likes: once per student even with simultaneous requests; unlike; duplicates prevented", async () => {
  const like = (s, method = "POST") => api(`/api/student/learning/comments/${ctx.cb.id}/like`, { method, cookie: s.cookie });
  const burst = await Promise.all(Array.from({ length: 6 }, () => like(ctx.asha)));
  assert.ok(burst.every(r => r.status === 200));
  await like(ctx.meera);
  assert.equal((await db.collection("video_comments").findOne({ id: ctx.cb.id })).like_count, 2);
  assert.equal(await db.collection("comment_likes").countDocuments({ comment_id: ctx.cb.id }), 2);
  const mine = (await api(`/api/student/learning/videos/${ctx.v1.id}/comments`, { cookie: ctx.asha.cookie })).data.items.find(x => x.id === ctx.cb.id);
  assert.equal(mine.liked, true);
  assert.equal(mine.like_count, 2);
  const un = await like(ctx.asha, "DELETE");
  assert.deepEqual(un.data, { liked: false, like_count: 1 });
  assert.equal((await like(ctx.asha, "DELETE")).data.like_count, 1, "unliking twice changes nothing");
  assert.equal((await api(`/api/student/learning/comments/${ctx.cb.id}/like`, { method: "POST", cookie: ctx.outsider.cookie })).status, 403);
  // "Top" sort puts the liked comment first.
  const top = (await api(`/api/student/learning/videos/${ctx.v1.id}/comments?sort=top`, { cookie: ctx.asha.cookie })).data;
  assert.equal(top.items[0].id, ctx.cb.id);
});

test("reports and admin moderation: hide, restore, dismiss and delete", async () => {
  const report = (s, id, reason = "spam") => api(`/api/student/learning/comments/${id}/report`, { method: "POST", cookie: s.cookie, body: { reason, details: "Looks like spam" } });
  assert.equal((await report(ctx.meera, ctx.cc.id)).status, 400, "can't report your own comment");
  assert.equal((await report(ctx.asha, ctx.cc.id, "whatever")).status, 400, "a reason is required");
  assert.equal((await report(ctx.asha, ctx.cc.id)).status, 201);
  assert.equal((await report(ctx.asha, ctx.cc.id)).data.already_reported, true, "one report per student");
  await report(ctx.ravi, ctx.cc.id, "off_topic");

  assert.equal((await api("/api/admin/video-comments", { cookie: ctx.asha.cookie })).status, 401, "students can't moderate");
  const reported = (await api(`/api/admin/video-comments?status=reported&course_id=${ctx.course.id}`, { headers: admin })).data;
  assert.equal(reported.counts.reported, 1);
  const row = reported.items[0];
  assert.equal(row.id, ctx.cc.id);
  assert.equal(row.report_count, 2);
  assert.equal(row.reports.length, 2);
  assert.equal(row.video.title, "Introduction to HTML");
  assert.ok(row.author.email);

  const patch = (id, action, reason) => api(`/api/admin/video-comments/${id}`, { method: "PATCH", headers: json, body: { action, reason } });
  assert.equal((await patch(ctx.cc.id, "hide", "Spam")).data.status, "hidden");
  assert.equal(await db.collection("comment_reports").countDocuments({ comment_id: ctx.cc.id, status: "open" }), 0, "hiding resolves the reports");
  const studentView = (await api(`/api/student/learning/videos/${ctx.v1.id}/comments`, { cookie: ctx.asha.cookie })).data;
  assert.ok(!studentView.items.some(x => x.id === ctx.cc.id), "hidden comments disappear for students");
  assert.equal((await api(`/api/student/learning/comments/${ctx.cc.id}/like`, { method: "POST", cookie: ctx.asha.cookie })).status, 404);
  assert.equal((await api(`/api/admin/video-comments?status=hidden`, { headers: admin })).data.total, 1);
  assert.equal((await patch(ctx.cc.id, "restore")).data.status, "visible");
  assert.ok((await api(`/api/student/learning/videos/${ctx.v1.id}/comments`, { cookie: ctx.asha.cookie })).data.items.some(x => x.id === ctx.cc.id));

  await report(ctx.meera, ctx.cb.id, "abuse");
  assert.equal((await patch(ctx.cb.id, "dismiss_reports")).data.report_count, 0);
  assert.equal((await db.collection("comment_reports").findOne({ comment_id: ctx.cb.id, studentId: ctx.meera.studentId })).status, "dismissed");

  // Admin delete removes the comment with its replies, likes and reports.
  const reply = (await comment(ctx.asha, ctx.v1.id, "I agree", ctx.cb.id)).data;
  assert.equal((await api(`/api/admin/video-comments/${ctx.cb.id}`, { method: "DELETE", headers: admin })).status, 204);
  assert.equal(await db.collection("video_comments").countDocuments({ id: { $in: [ctx.cb.id, reply.id] } }), 0);
  assert.equal(await db.collection("comment_likes").countDocuments({ comment_id: ctx.cb.id }), 0);
  assert.equal(await db.collection("comment_reports").countDocuments({ comment_id: ctx.cb.id }), 0);
});

test("comments can be turned off per video; posting is rate-limited", async () => {
  await api(`/api/admin/learning/videos/${ctx.v2.id}`, { method: "PUT", headers: json, body: { comments_enabled: false } });
  assert.equal((await comment(ctx.asha, ctx.v2.id, "hello")).status, 403);
  assert.equal((await api(`/api/student/learning/videos/${ctx.v2.id}/comments`, { cookie: ctx.asha.cookie })).data.enabled, false);
  await api(`/api/admin/learning/videos/${ctx.v2.id}`, { method: "PUT", headers: json, body: { comments_enabled: true } });
  const results = [];
  for (let i = 0; i < 10; i++) results.push((await comment(ctx.meera, ctx.v2.id, `Note ${i}`)).status);
  assert.ok(results.includes(429), "too many comments in a minute");
});

test("existing watch progress and points still work on the video page's video", async () => {
  const hb = (position, event = "timeupdate") => api(`/api/student/learning/videos/${ctx.v1.id}/progress`, { method: "POST", cookie: ctx.meera.cookie, body: { position, event } });
  assert.equal((await hb(0, "seek")).status, 200);
  for (let p = 10; p <= 60; p += 10) {
    await db.collection("video_progress").updateOne({ studentId: ctx.meera.studentId, video_id: ctx.v1.id }, { $set: { last_heartbeat_at: new Date(Date.now() - 10_000).toISOString() } });
    await hb(p);
  }
  const page = (await api(`/api/student/learning/videos/${ctx.v1.id}`, { cookie: ctx.meera.cookie })).data;
  assert.equal(page.video.progress.completed, true);
  assert.equal(page.video.progress.position, 60, "resume position is kept");
  assert.equal(await db.collection("student_points_transactions").countDocuments({ studentId: ctx.meera.studentId, kind: "video_completed" }), 1);
});

test("deleting a video removes its resources, files and comments", async () => {
  const key = (await db.collection("video_resources").findOne({ id: ctx.notes.id })).file.key;
  assert.equal((await api(`/api/admin/learning/videos/${ctx.v1.id}`, { method: "DELETE", headers: admin })).status, 204);
  assert.equal(await db.collection("video_resources").countDocuments({ video_id: ctx.v1.id }), 0);
  assert.equal(await db.collection("video_comments").countDocuments({ video_id: ctx.v1.id }), 0);
  assert.ok(!fs.existsSync(path.join(STORAGE, key)));
});
