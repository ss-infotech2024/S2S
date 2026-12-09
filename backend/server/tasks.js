// Task-based learning: daily tasks, weekly assignments, major projects and a final project per course.
// Students work through tasks and submit links; only admin-approved submissions count as completed.
// Every student route derives the student from the session and checks the course assignment first.
import crypto from "node:crypto";
import {
  FULLSTACK_SLUG, FULLSTACK_COURSE, COMING_SOON_COURSES, EXISTING_COMING_SOON_SLUGS, fullstackTasks
} from "../src/fullstack-curriculum.js";

export const TASK_TABLES = ["course_tasks", "task_submissions", "lms_migrations"];

export const TASK_TYPES = ["daily", "weekly", "project", "final"];
export const COURSE_STATUSES = ["available", "coming_soon", "inactive"];
export const SUBMISSION_STATUSES = ["in_progress", "submitted", "under_review", "changes_requested", "approved"];
const REQUIREMENT_LEVELS = ["required", "optional", "not_needed"];
const DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"];
const LINK_FIELDS = { github: "github_url", live_url: "live_url", linkedin: "linkedin_url" };
const LINK_LABELS = { github: "GitHub repository URL", live_url: "Live project URL", linkedin: "LinkedIn post URL" };

const str = (value, max = 5000) =>
  typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
const isId = value => typeof value === "string" && /^[A-Za-z0-9-]{1,100}$/.test(value);
const newId = () => crypto.randomUUID();
const dateOnly = d => new Date(d).toISOString().slice(0, 10);

/* ---------- Course flags ---------- */

/** Course status and learning switches, with defaults that keep older course records unchanged. */
export const courseFlags = course => ({
  status: COURSE_STATUSES.includes(course?.status) ? course.status : "available",
  tasks_enabled: course?.tasks_enabled === true,
  // Older courses have no switch and keep showing their lessons.
  lectures_enabled: course?.lectures_enabled !== false,
});

/** Cleans the course fields this module owns when the admin saves a course. */
export function normalizeCourseFlags(row) {
  if ("status" in row && !COURSE_STATUSES.includes(row.status)) row.status = "available";
  if ("tasks_enabled" in row) row.tasks_enabled = row.tasks_enabled === true;
  if ("lectures_enabled" in row) row.lectures_enabled = row.lectures_enabled !== false;
  if ("task_weeks" in row) {
    row.task_weeks = (Array.isArray(row.task_weeks) ? row.task_weeks : [])
      .filter(w => w && typeof w === "object" && Number.isInteger(Number(w.number)) && Number(w.number) > 0)
      .slice(0, 52)
      .map(w => ({ number: Number(w.number), title: str(w.title, 200) }))
      .sort((a, b) => a.number - b.number);
  }
}

/* ---------- Task validation ---------- */

const cleanLines = value =>
  (Array.isArray(value) ? value : typeof value === "string" ? value.split("\n") : [])
    .map(v => str(v, 1000)).filter(Boolean).slice(0, 50);

/** Shape-checks a task written through the admin routes. Returns an error message or "". */
export function normalizeTask(row) {
  row.title = str(row.title, 200);
  if (!row.title) return "Task title is required";
  if (!TASK_TYPES.includes(row.type)) return "Choose a task type: daily, weekly, project or final";
  row.week = Math.trunc(Number(row.week));
  if (!Number.isInteger(row.week) || row.week < 1 || row.week > 52) return "Week must be a number from 1 to 52";
  if (row.type === "daily") {
    row.day = Math.trunc(Number(row.day));
    if (!Number.isInteger(row.day) || row.day < 1 || row.day > 400) return "Day must be a number from 1 to 400";
  } else {
    row.day = null;
  }
  row.topic = str(row.topic, 200);
  row.description = str(row.description, 5000);
  row.instructions = cleanLines(row.instructions);
  row.expected_output = str(row.expected_output, 2000);
  row.difficulty = DIFFICULTIES.includes(row.difficulty) ? row.difficulty : "Beginner";
  row.due_day = Math.max(1, Math.trunc(Number(row.due_day)) || (row.type === "daily" ? row.day : row.week * 7));
  row.due_date = /^\d{4}-\d{2}-\d{2}$/.test(String(row.due_date ?? "")) ? row.due_date : "";
  row.order = Number.isFinite(Number(row.order)) ? Number(row.order) : 0;
  row.published = row.published !== false;
  const req = row.requirements && typeof row.requirements === "object" ? row.requirements : {};
  row.requirements = Object.fromEntries(Object.keys(LINK_FIELDS).map(k => [
    k, REQUIREMENT_LEVELS.includes(req[k]) ? req[k] : k === "github" ? "required" : "optional"
  ]));
  return "";
}

/* ---------- Views ---------- */

const addDays = (isoDate, days) => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return dateOnly(d);
};

/** The date a task is due for one student: a fixed admin date, or N days after the student's start. */
export const taskDueDate = (task, startDate) =>
  task.due_date || (startDate ? addDays(startDate, Math.max(1, Number(task.due_day) || 1) - 1) : "");

const submissionView = s => s && ({
  status: s.status,
  github_url: s.github_url ?? "",
  live_url: s.live_url ?? "",
  linkedin_url: s.linkedin_url ?? "",
  notes: s.notes ?? "",
  attempt: s.attempt ?? 0,
  started_at: s.started_at ?? null,
  submitted_at: s.submitted_at ?? null,
  reviewed_at: s.reviewed_at ?? null,
  late: !!s.late,
  feedback: s.feedback ?? "",
  history: (s.history ?? []).map(h => ({ status: h.status, at: h.at, feedback: h.feedback ?? "", attempt: h.attempt ?? null })),
});

function taskView(task, sub, startDate) {
  const due = taskDueDate(task, startDate);
  const status = sub?.status ?? "not_started";
  return {
    id: task.id,
    type: task.type,
    week: task.week,
    day: task.day ?? null,
    order: task.order ?? 0,
    title: task.title,
    topic: task.topic ?? "",
    description: task.description ?? "",
    instructions: task.instructions ?? [],
    expected_output: task.expected_output ?? "",
    difficulty: task.difficulty ?? "Beginner",
    due_date: due,
    overdue: !!due && due < dateOnly(Date.now()) && !["submitted", "under_review", "approved"].includes(status),
    requirements: task.requirements ?? {},
    status,
    submission: submissionView(sub),
  };
}

const sortTasks = (a, b) =>
  TASK_TYPES.indexOf(a.type) - TASK_TYPES.indexOf(b.type) ||
  a.week - b.week || (a.day ?? 0) - (b.day ?? 0) || (a.order ?? 0) - (b.order ?? 0) ||
  String(a.title).localeCompare(String(b.title));

/** Approved-only progress, overall and per task type. */
export function summarize(tasks, subsByTask) {
  const byType = Object.fromEntries(TASK_TYPES.map(t => [t, { total: 0, approved: 0 }]));
  const byStatus = { not_started: 0, in_progress: 0, submitted: 0, under_review: 0, changes_requested: 0, approved: 0 };
  for (const t of tasks) {
    const status = subsByTask.get(t.id)?.status ?? "not_started";
    byType[t.type].total += 1;
    if (status === "approved") byType[t.type].approved += 1;
    byStatus[status] = (byStatus[status] ?? 0) + 1;
  }
  const total = tasks.length;
  return { total, approved: byStatus.approved, percent: total ? Math.round((byStatus.approved / total) * 100) : 0, byType, byStatus };
}

/* ---------- URL checks ---------- */

function checkLink(kind, value) {
  if (!value) return "";
  let url;
  try { url = new URL(value); } catch { return `${LINK_LABELS[kind]} is not a valid URL`; }
  if (!/^https?:$/.test(url.protocol)) return `${LINK_LABELS[kind]} must start with http:// or https://`;
  const host = url.hostname.toLowerCase();
  if (kind === "github" && !(host === "github.com" || host.endsWith(".github.com"))) return "GitHub URL must be a github.com link";
  if (kind === "linkedin" && !(host === "linkedin.com" || host.endsWith(".linkedin.com") || host === "lnkd.in")) return "LinkedIn URL must be a linkedin.com link";
  return "";
}

/* ---------- Routes ---------- */

export function createTasks(ctx) {
  const { collections, send, readBody, isObject, isAdmin, getSessionStudent, assignedCourseIds } = ctx;

  async function setup() {
    await collections.course_tasks.createIndex({ course_id: 1, type: 1, week: 1, day: 1 });
    await collections.task_submissions.createIndex({ task_id: 1, studentId: 1 }, { unique: true });
    await collections.task_submissions.createIndex({ course_id: 1, status: 1 });
  }

  /**
   * One-time setup of the Full Stack (MERN) course, its curriculum and the "Coming Soon" courses.
   * Recorded in lms_migrations so it never runs again and never overwrites admin edits.
   */
  async function migrate() {
    const key = "fullstack-mern-v1";
    if (await collections.lms_migrations.findOne({ id: key })) return;
    const now = new Date().toISOString();

    let course = await collections.courses.findOne({ slug: FULLSTACK_SLUG });
    if (!course) {
      course = { ...FULLSTACK_COURSE, id: newId(), created_at: now };
      await collections.courses.insertOne(course);
    }
    if (await collections.course_tasks.countDocuments({ course_id: course.id }) === 0) {
      await collections.course_tasks.insertMany(fullstackTasks(course.id, newId));
    }
    for (const c of COMING_SOON_COURSES) {
      if (!(await collections.courses.findOne({ slug: c.slug }))) {
        await collections.courses.insertOne({
          ...c, id: newId(), duration: "", fees: "", image: "", syllabus: [], outcomes: [],
          published: true, status: "coming_soon", tasks_enabled: false, lectures_enabled: false, created_at: now
        });
      }
    }
    // Only courses that have never had a status set are switched, so admin choices are kept.
    await collections.courses.updateMany(
      { slug: { $in: EXISTING_COMING_SOON_SLUGS }, status: { $exists: false } },
      { $set: { status: "coming_soon" } }
    );
    await collections.lms_migrations.insertOne({ id: key, ran_at: now });
  }

  /** The student's start date for a course: set when the course was assigned, or on first visit. */
  async function startDateFor(student, courseId) {
    const existing = student.courseStartDates?.[courseId];
    if (existing) return existing;
    const today = dateOnly(Date.now());
    await collections.students.updateOne(
      { studentId: student.studentId, [`courseStartDates.${courseId}`]: { $exists: false } },
      { $set: { [`courseStartDates.${courseId}`]: today } }
    );
    return (await collections.students.findOne({ studentId: student.studentId }))?.courseStartDates?.[courseId] ?? today;
  }

  async function studentTaskCourse(req, res, courseId) {
    const { student, error } = await getSessionStudent(req, res);
    if (!student) { send(res, 401, { error }); return null; }
    if (!isId(courseId) || !assignedCourseIds(student).includes(courseId)) {
      send(res, 403, { error: "This course is not assigned to your account" });
      return null;
    }
    const course = await collections.courses.findOne({ id: courseId });
    if (!course) { send(res, 404, { error: "Course not found" }); return null; }
    if (!courseFlags(course).tasks_enabled) { send(res, 404, { error: "Tasks are not available for this course" }); return null; }
    return { student, course };
  }

  const publishedTasks = courseId =>
    collections.course_tasks.find({ course_id: courseId, published: { $ne: false } }).toArray();

  async function studentSubs(studentId, courseId) {
    return new Map(
      (await collections.task_submissions.find({ studentId, course_id: courseId }).toArray()).map(s => [s.task_id, s])
    );
  }

  /** Returns true when the request was handled here. */
  async function handle(req, res, parts) {
    if (parts[1] !== "api") return false;
    const method = req.method;
    const [, , a, b, c, d, e, f] = parts;

    /* ----- Student ----- */
    if (a === "student" && b === "courses" && c && d === "tasks") {
      // GET /api/student/courses/:cid/tasks
      if (parts.length === 6 && method === "GET") {
        const ok = await studentTaskCourse(req, res, c);
        if (!ok) return true;
        const startDate = await startDateFor(ok.student, c);
        const tasks = (await publishedTasks(c)).sort(sortTasks);
        const subs = await studentSubs(ok.student.studentId, c);
        return send(res, 200, {
          course: { id: ok.course.id, title: ok.course.title, task_weeks: ok.course.task_weeks ?? [] },
          start_date: startDate,
          progress: summarize(tasks, subs),
          tasks: tasks.map(t => taskView(t, subs.get(t.id), startDate)),
        }), true;
      }

      if (e && parts.length === 8 && method === "POST" && (f === "start" || f === "submission")) {
        const ok = await studentTaskCourse(req, res, c);
        if (!ok) return true;
        const task = await collections.course_tasks.findOne({ id: e, course_id: c, published: { $ne: false } });
        if (!task) return send(res, 404, { error: "Task not found" }), true;
        const studentId = ok.student.studentId;
        const startDate = await startDateFor(ok.student, c);
        const now = new Date().toISOString();

        // POST /api/student/courses/:cid/tasks/:tid/start
        if (f === "start") {
          await collections.task_submissions.updateOne(
            { task_id: e, studentId },
            {
              $setOnInsert: {
                id: newId(), course_id: c, status: "in_progress", attempt: 0, started_at: now,
                history: [{ status: "in_progress", at: now }], created_at: now
              }
            },
            { upsert: true }
          );
          const saved = await collections.task_submissions.findOne({ task_id: e, studentId });
          return send(res, 200, { task: taskView(task, saved, startDate) }), true;
        }

        // POST /api/student/courses/:cid/tasks/:tid/submission  { github_url, live_url, linkedin_url, notes }
        const body = await readBody(req);
        if (!isObject(body)) return send(res, 400, { error: "Invalid submission" }), true;
        const previous = await collections.task_submissions.findOne({ task_id: e, studentId });
        if (previous?.status === "approved") return send(res, 409, { error: "This task is already approved." }), true;
        if (previous?.status === "under_review") return send(res, 409, { error: "Your submission is being reviewed. You can resubmit if changes are requested." }), true;

        const requirements = task.requirements ?? {};
        const links = {};
        const fields = {};
        for (const [kind, field] of Object.entries(LINK_FIELDS)) {
          const level = requirements[kind] ?? "optional";
          const value = level === "not_needed" ? "" : str(body[field], 500);
          if (level === "required" && !value) fields[field] = `${LINK_LABELS[kind]} is required for this task`;
          const bad = checkLink(kind, value);
          if (bad) fields[field] = bad;
          links[field] = value;
        }
        if (Object.keys(fields).length) {
          return send(res, 400, { error: Object.values(fields)[0], fields }), true;
        }

        const attempt = (previous?.attempt ?? 0) + 1;
        const due = taskDueDate(task, startDate);
        const update = {
          ...links,
          notes: str(body.notes, 3000),
          status: "submitted",
          attempt,
          submitted_at: now,
          late: !!due && dateOnly(now) > due,
        };
        await collections.task_submissions.updateOne(
          { task_id: e, studentId },
          {
            $set: update,
            $push: { history: { status: "submitted", at: now, attempt } },
            $setOnInsert: { id: newId(), course_id: c, started_at: now, created_at: now }
          },
          { upsert: true }
        );
        const saved = await collections.task_submissions.findOne({ task_id: e, studentId });
        return send(res, 200, { task: taskView(task, saved, startDate) }), true;
      }
    }

    /* ----- Admin ----- */
    const adminOnly = () => {
      if (isAdmin(req)) return true;
      send(res, 401, { error: "unauthorized" });
      return false;
    };

    // GET /api/admin/task-submissions?course_id=&status=&studentId=
    if (a === "admin" && b === "task-submissions" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      const url = new URL(req.url, "http://localhost");
      const filter = {};
      for (const key of ["course_id", "studentId", "task_id"]) {
        const v = url.searchParams.get(key);
        if (v) filter[key] = v;
      }
      const status = url.searchParams.get("status");
      if (status && SUBMISSION_STATUSES.includes(status)) filter.status = status;
      const subs = await collections.task_submissions.find(filter).sort({ submitted_at: -1, started_at: -1 }).limit(1000).toArray();
      const students = new Map(
        (await collections.students.find({ studentId: { $in: [...new Set(subs.map(s => s.studentId))] } }).toArray())
          .map(s => [s.studentId, s])
      );
      const tasks = new Map(
        (await collections.course_tasks.find({ id: { $in: [...new Set(subs.map(s => s.task_id))] } }).toArray())
          .map(t => [t.id, t])
      );
      return send(res, 200, subs.map(({ _id, ...s }) => {
        const t = tasks.get(s.task_id);
        return {
          ...s,
          student_name: students.get(s.studentId)?.name ?? "",
          student_email: students.get(s.studentId)?.email ?? "",
          task_title: t?.title ?? "(deleted task)",
          task_type: t?.type ?? "",
          task_week: t?.week ?? null,
          task_day: t?.day ?? null,
          requirements: t?.requirements ?? {},
        };
      })), true;
    }

    // POST /api/admin/task-submissions/:id/review  { action: "start_review" | "approve" | "request_changes", feedback }
    if (a === "admin" && b === "task-submissions" && c && d === "review" && parts.length === 6 && method === "POST") {
      if (!adminOnly()) return true;
      const sub = await collections.task_submissions.findOne({ id: c });
      if (!sub) return send(res, 404, { error: "Submission not found" }), true;
      const body = await readBody(req);
      const action = isObject(body) ? body.action : "";
      const feedback = str(isObject(body) ? body.feedback : "", 5000);
      const next = { start_review: "under_review", approve: "approved", request_changes: "changes_requested" }[action];
      if (!next) return send(res, 400, { error: "Unknown review action" }), true;
      const allowedFrom = action === "start_review" ? ["submitted"] : ["submitted", "under_review"];
      if (!allowedFrom.includes(sub.status)) {
        return send(res, 409, { error: `A submission that is "${sub.status.replace(/_/g, " ")}" cannot be changed this way.` }), true;
      }
      if (next === "changes_requested" && !feedback) {
        return send(res, 400, { error: "Write feedback so the student knows what to change." }), true;
      }
      const now = new Date().toISOString();
      const set = { status: next, reviewed_at: now };
      if (next !== "under_review") set.feedback = feedback;
      await collections.task_submissions.updateOne(
        { id: c },
        { $set: set, $push: { history: { status: next, at: now, feedback, by: "admin" } } }
      );
      const { _id, ...saved } = await collections.task_submissions.findOne({ id: c });
      return send(res, 200, saved), true;
    }

    // GET /api/admin/task-progress?course_id=  — approved-only progress for every student assigned to the course
    if (a === "admin" && b === "task-progress" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      const courseId = new URL(req.url, "http://localhost").searchParams.get("course_id") ?? "";
      if (!isId(courseId)) return send(res, 400, { error: "Choose a course" }), true;
      const tasks = await publishedTasks(courseId);
      const students = await collections.students.find({ assignedCourseIds: courseId }).toArray();
      const subs = await collections.task_submissions.find({ course_id: courseId }).toArray();
      const rows = students.map(s => {
        const mine = subs.filter(x => x.studentId === s.studentId);
        const summary = summarize(tasks, new Map(mine.map(x => [x.task_id, x])));
        const last = mine.map(x => x.submitted_at || x.started_at || "").sort().pop() || null;
        return {
          studentId: s.studentId, name: s.name ?? "", email: s.email ?? "",
          start_date: s.courseStartDates?.[courseId] ?? null, last_activity: last, ...summary
        };
      });
      return send(res, 200, { total_tasks: tasks.length, students: rows }), true;
    }

    return false;
  }

  return { setup, migrate, handle };
}
