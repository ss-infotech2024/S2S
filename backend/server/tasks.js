// Task-based learning: daily tasks, weekly assignments, major projects and a final project per course.
// Students work through tasks and submit links; only admin-approved submissions count as completed.
// Every student route derives the student from the session and checks the course assignment first.
import crypto from "node:crypto";
import {
  FULLSTACK_SLUG, FULLSTACK_COURSE, COMING_SOON_COURSES, EXISTING_COMING_SOON_SLUGS, fullstackTasks
} from "../src/fullstack-curriculum.js";
import { DAILY_GUIDES } from "../src/fullstack-guides.js";
import { createPeer, PEER_TABLES, EvidenceError, uploadSignature } from "./peer.js";

import { workingDayDate, firstWorkingDay, WORKING_DAYS_PER_WEEK } from "./workdays.js";
import { planOf, planTasks, LEGACY_PLAN, FULL_PLAN } from "./plans.js";
import { mernPlan, MERN_COURSE, LEGACY_COURSE_TEXT } from "../src/mern-6-months/index.js";

export const TASK_TABLES = ["course_tasks", "task_submissions", "lms_migrations", ...PEER_TABLES];

export const TASK_TYPES = ["daily", "weekly", "project", "final"];
export const COURSE_STATUSES = ["available", "coming_soon", "inactive"];
export const SUBMISSION_STATUSES = [
  "in_progress", "submitted", "peer_review", "admin_review", "under_review", "changes_requested", "approved", "rejected",
];
// Statuses where the student has handed the work in (the task is no longer "overdue").
const HANDED_IN = ["submitted", "peer_review", "admin_review", "under_review", "approved"];
// The work can't be changed while it is being reviewed (rule: screenshots are locked once review begins).
const LOCKED = {
  approved: "This task is already approved.",
  under_review: "Your submission is being reviewed. You can resubmit if changes are requested.",
  peer_review: "Your submission is in peer review. You can resubmit if changes are requested.",
  admin_review: "Your submission is waiting for your trainer's review. You can resubmit if changes are requested.",
};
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

/** Detailed explanation of a task: extra English sections and a full Hinglish version. */
export function normalizeGuide(guide) {
  const g  =guide && typeof guide=== "object" ? guide: {};
  const en = g.en && typeof g.en === "object" ? g.en : {};
  const hi = g.hi && typeof g.hi === "object" ? g.hi : {};
  return {
    en: {
      why: str(en.why, 2000), concepts: cleanLines(en.concepts), screenshots: cleanLines(en.screenshots),
      github: str(en.github, 1000), mistakes: cleanLines(en.mistakes),
    },
    hi: {
      what: str(hi.what, 3000), why: str(hi.why, 2000), concepts: cleanLines(hi.concepts), steps: cleanLines(hi.steps),
      output: str(hi.output, 2000), screenshots: cleanLines(hi.screenshots), github: str(hi.github, 1000), mistakes: cleanLines(hi.mistakes),
    },
  };
}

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
  // Working days from the student's start (weekends skipped): a week is 5 working days.
  row.due_day = Math.max(1, Math.trunc(Number(row.due_day)) || (row.type === "daily" ? row.day : row.week * WORKING_DAYS_PER_WEEK));
  row.due_date = /^\d{4}-\d{2}-\d{2}$/.test(String(row.due_date ?? "")) ? row.due_date : "";
  row.order = Number.isFinite(Number(row.order)) ? Number(row.order) : 0;
  row.published = row.published !== false;
  const req = row.requirements && typeof row.requirements === "object" ? row.requirements : {};
  row.requirements = Object.fromEntries(Object.keys(LINK_FIELDS).map(k => [
    k, REQUIREMENT_LEVELS.includes(req[k]) ? req[k] : k === "github" ? "required" : "optional"
  ]));
  // Screenshot evidence: required for daily tasks unless the admin says otherwise.
  row.requirements.screenshots = REQUIREMENT_LEVELS.includes(req.screenshots) ? req.screenshots : row.type === "daily" ? "required" : "optional";
  if ("guide" in row) row.guide = normalizeGuide(row.guide);
  return "";
}

/* ---------- Views ---------- */

/**
 * The date a task is due for one student: a fixed admin date, or working day N of the student's course
 * (Monday–Friday; a weekend start begins on the following Monday). See workdays.js.
 */
export const taskDueDate = (task, startDate) =>
  task.due_date || (startDate ? workingDayDate(startDate, task.due_day) : "");

const screenshotView = list => (list ?? []).map(x => ({
  id: x.id, url: x.url, source: x.source, provider: x.provider,
  public_id: x.public_id ?? null, file_id: x.file_id ?? null, uploaded_at: x.uploaded_at ?? null,
}));

const submissionView = s => s && ({
  status: s.status,
  github_url: s.github_url ?? "",
  live_url: s.live_url ?? "",
  linkedin_url: s.linkedin_url ?? "",
  notes: s.notes ?? "",
  screenshots: screenshotView(s.screenshots),
  points_awarded: s.points_awarded ?? 0,
  previous_attempts: (s.attempts ?? []).map(p => ({
    attempt: p.attempt, submitted_at: p.submitted_at, status: p.status, feedback: p.feedback ?? "",
    github_url: p.github_url ?? "", screenshots: screenshotView(p.screenshots),
  })),
  attempt: s.attempt ?? 0,
  started_at: s.started_at ?? null,
  submitted_at: s.submitted_at ?? null,
  reviewed_at: s.reviewed_at ?? null,
  late: !!s.late,
  feedback: s.feedback ?? "",
  history: (s.history ?? []).map(h => ({ status: h.status, at: h.at, feedback: h.feedback ?? "", attempt: h.attempt ?? null })),
});

const LEVEL_TEXT = {
  en: { required: "required", optional: "optional" },
  hi: { required: "dena zaroori hai", optional: "optional hai" },
};
/** Submission requirements as sentences, in English and Hinglish. */
function requirementLines(req = {}, type, maxShots) {
  const items = [
    ["github", "GitHub repository link", "GitHub repository ka link"],
    ["live_url", "Live project URL", "Live project ka URL"],
    ["linkedin", "LinkedIn post URL", "LinkedIn post ka URL"],
  ];
  const shots = req.screenshots ?? (type === "daily" ? "required" : "optional");
  const en = [], hi = [];
  for (const [k, e, h] of items) {
    const level = req[k] ?? (k === "github" ? "required" : "optional");
    if (level === "not_needed") continue;
    en.push(`${e} — ${LEVEL_TEXT.en[level]}`);
    hi.push(`${h} ${LEVEL_TEXT.hi[level]}`);
  }
  if (shots !== "not_needed") {
    en.push(`Screenshots of your work — ${shots} (up to ${maxShots})`);
    hi.push(`Apne kaam ke screenshots ${LEVEL_TEXT.hi[shots]} (zyada se zyada ${maxShots})`);
  }
  return { en, hi };
}

/** English guide built from the task itself plus its extra sections; Hinglish from the stored version, or a fallback. */
function guideView(task, maxShots) {
  const en = task.guide?.en ?? {};
  const hi = task.guide?.hi ?? {};
  const req = requirementLines(task.requirements, task.type, maxShots);
  const english = {
    what: task.description ?? "", why: en.why ?? "", concepts: en.concepts ?? [], steps: task.instructions ?? [],
    output: task.expected_output ?? "", screenshots: en.screenshots ?? [], github: en.github ?? "", mistakes: en.mistakes ?? [],
    submission: req.en,
  };
  const hasHinglish = !!(hi.what && hi.steps?.length);
  const hinglish = hasHinglish
    ? { ...hi, concepts: hi.concepts?.length ? hi.concepts : english.concepts, submission: req.hi }
    : {
        // Fallback until the trainer adds a Hinglish version: explain in simple words and keep the English steps.
        what: `Is task ka naam hai "${task.title}". ${task.description ?? ""}`.trim(),
        why: english.why,
        concepts: english.concepts,
        steps: english.steps,
        output: english.output,
        screenshots: english.screenshots,
        github: english.github,
        mistakes: english.mistakes,
        submission: req.hi,
      };
  return { en: english, hi: hinglish, hi_fallback: !hasHinglish };
}

function taskView(task, sub, startDate, extra = {}) {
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
    // Steps and expected output come with the full task (detail route / after an action), not in lists.
    ...(extra.withGuide ? { instructions: task.instructions ?? [], expected_output: task.expected_output ?? "" } : {}),
    difficulty: task.difficulty ?? "Beginner",
    due_date: due,
    overdue: !!due && due < dateOnly(Date.now()) && !HANDED_IN.includes(status),
    requirements: { ...(task.requirements ?? {}), screenshots: task.requirements?.screenshots ?? (task.type === "daily" ? "required" : "optional") },
    status,
    submission: submissionView(sub),
    // Lists leave the guide out (it is large); the task detail route includes it.
    guide: extra.withGuide && (task.type === "daily" || task.guide) ? guideView(task, extra.maxShots ?? 5) : null,
    has_guide: task.type === "daily" || !!task.guide,
    peer: extra.peer ?? null,
    peer_review: !!extra.peerApplies,
    // Students who stay on the original 8-week plan may do the newer tasks, but they don't count.
    optional: !!extra.optional,
  };
}

const sortTasks = (a, b) =>
  TASK_TYPES.indexOf(a.type) - TASK_TYPES.indexOf(b.type) ||
  a.week - b.week || (a.day ?? 0) - (b.day ?? 0) || (a.order ?? 0) - (b.order ?? 0) ||
  String(a.title).localeCompare(String(b.title));

/** Approved-only progress, overall and per task type. */
export function summarize(tasks, subsByTask) {
  const byType = Object.fromEntries(TASK_TYPES.map(t => [t, { total: 0, approved: 0 }]));
  const byStatus = Object.fromEntries(["not_started", ...SUBMISSION_STATUSES].map(k => [k, 0]));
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
  const peer = createPeer(ctx);

  // Simple per-student limit on upload signatures and link checks (both cost a network call).
  const recent = new Map();
  const rateLimited = (studentId, max = 40) => {
    const now = Date.now();
    const list = (recent.get(studentId) ?? []).filter(t => now - t < 3600_000);
    list.push(now);
    recent.set(studentId, list);
    return list.length > max;
  };

  async function setup() {
    await Promise.all([
      peer.setup(),
      collections.course_tasks.createIndex({ course_id: 1, type: 1, week: 1, day: 1 }),
      collections.task_submissions.createIndex({ task_id: 1, studentId: 1 }, { unique: true }),
      // Curriculum tasks have a stable seed_key, so a migration can never insert the same task twice.
      collections.course_tasks.createIndex(
        { course_id: 1, seed_key: 1 },
        { unique: true, partialFilterExpression: { seed_key: { $type: "string" } } }
      ),
      collections.task_submissions.createIndex({ course_id: 1, status: 1 }),
    ]);
  }

  /**
   * One-time setup of the Full Stack (MERN) course, its curriculum and the "Coming Soon" courses.
   * Recorded in lms_migrations so it never runs again and never overwrites admin edits.
   */
  let migrationsDone = new Set();
  async function migrate() {
    // One query for which migrations already ran (each used to check separately).
    migrationsDone = new Set((await collections.lms_migrations.find({}, { projection: { id: 1 } }).toArray()).map(m => m.id));
    await migrateV1();
    await migrateGuides();
    await migrateSixMonths();
  }

  async function migrateV1() {
    const key = "fullstack-mern-v1";
    if (migrationsDone.has(key)) return;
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

  /**
   * One-time: attach the English/Hinglish guides and screenshot requirements to the MERN tasks.
   * Only fills what is missing, so tasks the admin already edited keep their content.
   */
  async function migrateGuides() {
    const key = "fullstack-mern-v2-guides";
    if (migrationsDone.has(key)) return;
    const course = await collections.courses.findOne({ slug: FULLSTACK_SLUG });
    if (course) {
      const ops = [];
      for (const t of await collections.course_tasks.find({ course_id: course.id }).toArray()) {
        const set = {};
        if (!t.requirements?.screenshots) set["requirements.screenshots"] = t.type === "daily" ? "required" : "optional";
        if (t.type === "daily" && !t.guide && DAILY_GUIDES[t.day]) set.guide = normalizeGuide(DAILY_GUIDES[t.day]);
        if (Object.keys(set).length) ops.push({ updateOne: { filter: { id: t.id }, update: { $set: set } } });
      }
      if (ops.length) await collections.course_tasks.bulkWrite(ops, { ordered: false });
    }
    await collections.lms_migrations.insertOne({ id: key, ran_at: new Date().toISOString() });
  }

  /**
   * One-time: 8 weeks → 6 months (26 weeks, Monday–Friday). Safe to run on a live database:
   *  - every original task document is kept (same id, so submissions, peer reviews and points stay linked)
   *    and only its schedule changes (week, day, due_day); its content and any fixed due date are untouched;
   *  - the new tasks are inserted with a seed_key, so they are never duplicated;
   *  - tasks the admin added themselves are left as they are;
   *  - students who already started keep the original 8-week plan for progress and the certificate (plans.js);
   *  - only the MERN course is touched; other courses (e.g. Full-Stack Java) are not.
   */
  async function migrateSixMonths() {
    const key = "fullstack-mern-v3-6-months";
    if (migrationsDone.has(key)) return;
    const now = new Date().toISOString();
    const course = await collections.courses.findOne({ slug: FULLSTACK_SLUG });
    if (!course) {
      await collections.lms_migrations.insertOne({ id: key, ran_at: now, note: "MERN course not found" });
      return;
    }

    const existing = await collections.course_tasks.find({ course_id: course.id }).toArray();
    const done = new Set(existing.map(t => t.seed_key).filter(Boolean));
    // Snapshot the original tasks before anything moves, so a moved task can't be matched twice.
    const pool = existing.filter(t => !t.seed_key);
    const used = new Set();
    const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.week ?? 0) - (b.week ?? 0);
    const legacyProjects = pool.filter(t => t.type === "project").sort(byOrder);
    const find = (item) => {
      const l = item.legacy;
      const free = t => !used.has(t.id);
      const sameType = pool.filter(t => t.type === l.type && free(t));
      return sameType.find(t => t.title === item.title)
        ?? (l.type === "daily" ? sameType.find(t => Number(t.day) === l.day)
          : l.type === "weekly" ? sameType.find(t => Number(t.week) === l.week)
          : l.type === "project" ? [legacyProjects[l.index]].find(t => t && free(t))
          : sameType[0]);
    };

    const updates = [], inserts = [];
    for (const { legacy, ...item } of mernPlan()) {
      if (done.has(item.seed_key)) continue;
      const schedule = { week: item.week, day: item.day, order: item.order, due_day: item.due_day, seed_key: item.seed_key };
      const original = legacy ? find({ ...item, legacy }) : null;
      if (original) {
        used.add(original.id);
        const set = { ...schedule, plan_8_week: true, schedule_migrated_at: now };
        // Content stays as it is (the admin may have edited it); only fill what's missing.
        if (!original.guide?.hi?.what && item.guide) set.guide = normalizeGuide(item.guide);
        if (!original.requirements?.screenshots) set["requirements.screenshots"] = item.requirements.screenshots;
        updates.push({ updateOne: { filter: { id: original.id }, update: { $set: set } } });
        continue;
      }
      inserts.push({
        ...item, guide: normalizeGuide(item.guide), id: newId(), course_id: course.id,
        published: true, due_date: "", created_at: now, ...(legacy ? { plan_8_week: true } : {}),
      });
    }
    // Batched so start-up stays fast; duplicates (another server running the same migration) are skipped.
    if (updates.length) await collections.course_tasks.bulkWrite(updates, { ordered: false });
    let added = inserts.length;
    if (inserts.length) {
      try {
        await collections.course_tasks.insertMany(inserts, { ordered: false });
      } catch (error) {
        const errors = error?.writeErrors ?? [];
        if (!errors.length || errors.some(e => e.code !== 11000)) throw error;
        added -= errors.length;
      }
    }
    const moved = updates.length;

    // Course details: 26 weeks always; wording only where it is still the original 8-week text.
    const set = { task_weeks: MERN_COURSE.task_weeks, six_month_plan_at: now };
    if (!course.duration || course.duration === LEGACY_COURSE_TEXT.duration) set.duration = MERN_COURSE.duration;
    if (course.description === LEGACY_COURSE_TEXT.description) set.description = MERN_COURSE.description;
    if (JSON.stringify(course.syllabus ?? []) === JSON.stringify(LEGACY_COURSE_TEXT.syllabus)) set.syllabus = MERN_COURSE.syllabus;
    await collections.courses.updateOne({ id: course.id }, { $set: set });

    // Students who already started stay on the original plan (see plans.js); new students get 6 months.
    const started = await collections.task_submissions.distinct("studentId", { course_id: course.id });
    const kept = started.length
      ? (await collections.students.updateMany(
          { studentId: { $in: started }, [`taskPlans.${course.id}`]: { $exists: false } },
          { $set: { [`taskPlans.${course.id}`]: LEGACY_PLAN } }
        )).modifiedCount
      : 0;

    await collections.lms_migrations.insertOne({
      id: key, ran_at: now, course_id: course.id, moved, added,
      untouched_custom_tasks: pool.filter(t => !used.has(t.id)).map(t => t.id),
      students_on_8_week_plan: kept,
    });
    console.log(`MERN 6-month plan: ${moved} original tasks rescheduled, ${added} added, ${kept} students kept on the 8-week plan`);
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

  // The long English/Hinglish guide, steps and expected output are only sent when one task is opened
  // (see the task detail route); lists stay small.
  const LIST_FIELDS = { projection: { guide: 0, instructions: 0, expected_output: 0 } };
  const COUNT_FIELDS = { projection: { id: 1, type: 1, week: 1, day: 1, order: 1, title: 1, plan_8_week: 1 } };
  /** Newer tasks are optional for a student kept on the original 8-week plan. */
  const isOptional = (task, student, courseId) => planOf(student, courseId) === LEGACY_PLAN && task.plan_8_week !== true;
  const publishedTasks = (courseId, options = LIST_FIELDS) =>
    collections.course_tasks.find({ course_id: courseId, published: { $ne: false } }, options).toArray();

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
        await peer.sweep();
        const [startDate, taskList, subs, settings] = await Promise.all([
          startDateFor(ok.student, c), publishedTasks(c), studentSubs(ok.student.studentId, c), peer.getSettings(),
        ]);
        const tasks = taskList.sort(sortTasks);
        const peerInfo = await peer.authorPeerInfo([...subs.values()].filter(s => s.submitted_at));
        const counted = planTasks(tasks, ok.student, c);
        const countedIds = new Set(counted.map(t => t.id));
        return send(res, 200, {
          course: { id: ok.course.id, title: ok.course.title, task_weeks: ok.course.task_weeks ?? [], duration: ok.course.duration ?? "" },
          // Day 1 is the first working day on or after the start date (a weekend start begins on Monday).
          start_date: firstWorkingDay(startDate),
          schedule: { working_days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], weekends_off: true },
          plan: planOf(ok.student, c),
          progress: summarize(counted, subs),
          tasks: tasks.map(t => {
            const sub = subs.get(t.id);
            return taskView(t, sub, startDate, {
              maxShots: settings.screenshots.max_count, peerApplies: peer.peerApplies(t, settings), peer: sub ? peerInfo.get(sub.id) ?? null : null,
              optional: !countedIds.has(t.id),
            });
          }),
        }), true;
      }

      // GET /api/student/courses/:cid/tasks/:tid — one task with its steps and full English/Hinglish guide
      if (e && parts.length === 7 && method === "GET") {
        const ok = await studentTaskCourse(req, res, c);
        if (!ok) return true;
        const [task, startDate, sub, settings] = await Promise.all([
          collections.course_tasks.findOne({ id: e, course_id: c, published: { $ne: false } }),
          startDateFor(ok.student, c),
          collections.task_submissions.findOne({ task_id: e, studentId: ok.student.studentId }),
          peer.getSettings(),
        ]);
        if (!task) return send(res, 404, { error: "Task not found" }), true;
        return send(res, 200, {
          task: taskView(task, sub, startDate, {
            maxShots: settings.screenshots.max_count, peerApplies: peer.peerApplies(task, settings), withGuide: true,
            peer: sub?.submitted_at ? (await peer.authorPeerInfo([sub])).get(sub.id) ?? null : null,
            optional: isOptional(task, ok.student, c),
          }),
        }), true;
      }

      if (e && parts.length === 8 && method === "POST" && ["start", "submission", "upload-signature", "screenshot-links"].includes(f)) {
        const ok = await studentTaskCourse(req, res, c);
        if (!ok) return true;
        const task = await collections.course_tasks.findOne({ id: e, course_id: c, published: { $ne: false } });
        if (!task) return send(res, 404, { error: "Task not found" }), true;
        const studentId = ok.student.studentId;
        const startDate = await startDateFor(ok.student, c);
        const now = new Date().toISOString();
        const settings = await peer.getSettings();
        const peerTask = peer.peerApplies(task, settings);
        const viewExtra = async saved => ({
          maxShots: settings.screenshots.max_count, peerApplies: peerTask, withGuide: true, optional: isOptional(task, ok.student, c),
          peer: saved?.submitted_at ? (await peer.authorPeerInfo([saved])).get(saved.id) ?? null : null,
        });
        const current = await collections.task_submissions.findOne({ task_id: e, studentId });
        const lockedReason = current && (LOCKED[current.status] || (current.status === "submitted" && peerTask ? LOCKED.peer_review : ""));

        // POST .../tasks/:tid/upload-signature — short-lived credentials for one direct upload (no secrets returned)
        if (f === "upload-signature") {
          // The student's own Cloudinary account first (from their profile), otherwise the platform's.
          const own = ctx.studentCloudinary ? await ctx.studentCloudinary(studentId) : null;
          const provider = own ? "cloudinary" : peer.activeProvider(settings);
          if (provider === "none") return send(res, 503, { error: "Set up your Cloudinary account in your profile to upload screenshots.", code: "cloudinary_not_configured" }), true;
          if (lockedReason) return send(res, 409, { error: lockedReason }), true;
          if (rateLimited(studentId, 120)) return send(res, 429, { error: "Too many uploads in a short time. Please wait a while." }), true;
          return send(res, 200, {
            ...uploadSignature(provider, peer.uploadFolder(studentId, task.id), own),
            max_size_mb: settings.screenshots.max_size_mb, max_count: settings.screenshots.max_count, formats: ["jpg", "jpeg", "png", "webp"],
          }), true;
        }

        // POST .../tasks/:tid/screenshot-links — check GitHub screenshot links before submitting (shows previews)
        if (f === "screenshot-links") {
          const body = await readBody(req);
          if (!isObject(body)) return send(res, 400, { error: "Invalid request" }), true;
          if (rateLimited(studentId)) return send(res, 429, { error: "Too many checks in a short time. Please wait a while." }), true;
          try {
            const shots = await peer.resolveScreenshots(
              { screenshots: (Array.isArray(body.urls) ? body.urls : []).map(url => ({ source: "github", url })), screenshot_folder_url: body.folder_url },
              { studentId, task, settings, required: true }
            );
            return send(res, 200, { screenshots: shots.map(x => ({ source: "github", url: x.url })) }), true;
          } catch (error) {
            if (error instanceof EvidenceError) return send(res, 400, { error: error.message }), true;
            throw error;
          }
        }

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
          return send(res, 200, { task: taskView(task, saved, startDate, await viewExtra(saved)) }), true;
        }

        // POST /api/student/courses/:cid/tasks/:tid/submission
        //   { github_url, live_url, linkedin_url, notes, screenshots: [{ source, url | public_id | file_id }], screenshot_folder_url }
        const body = await readBody(req);
        if (!isObject(body)) return send(res, 400, { error: "Invalid submission" }), true;
        const previous = current;
        if (lockedReason) return send(res, 409, { error: lockedReason }), true;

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

        // Screenshot evidence (verified with the provider / GitHub before anything is saved).
        const shotLevel = task.requirements?.screenshots ?? (task.type === "daily" ? "required" : "optional");
        let screenshots = [];
        if (shotLevel !== "not_needed") {
          try {
            screenshots = await peer.resolveScreenshots(body, { studentId, task, settings, required: shotLevel === "required" });
          } catch (error) {
            if (error instanceof EvidenceError) return send(res, 400, { error: error.message, fields: { screenshots: error.message } }), true;
            throw error;
          }
        }

        const attempt = (previous?.attempt ?? 0) + 1;
        const due = taskDueDate(task, startDate);
        const update = {
          ...links,
          notes: str(body.notes, 3000),
          screenshots,
          status: "submitted",
          attempt,
          submitted_at: now,
          late: !!due && dateOnly(now) > due,
          anon_no: previous?.anon_no ?? crypto.randomInt(1000, 10000),
          peer_flag_suspicious: false,
          peer_review_note: "",
        };
        const push = { history: { status: "submitted", at: now, attempt } };
        // A resubmission keeps the earlier attempt (links, screenshots, feedback) in the record.
        if (previous?.submitted_at) {
          push.attempts = {
            attempt: previous.attempt, submitted_at: previous.submitted_at, status: previous.status, feedback: previous.feedback ?? "",
            github_url: previous.github_url ?? "", live_url: previous.live_url ?? "", linkedin_url: previous.linkedin_url ?? "",
            notes: previous.notes ?? "", screenshots: previous.screenshots ?? [],
          };
        }
        // Only applies to the record as it was read, so two submissions sent at once can't both count.
        const guard = previous
          ? { task_id: e, studentId, status: previous.status, submitted_at: previous.submitted_at ?? null }
          : { task_id: e, studentId };
        try {
          const written = await collections.task_submissions.updateOne(
            guard,
            { $set: update, $push: push, $setOnInsert: { id: newId(), course_id: c, started_at: now, created_at: now } },
            { upsert: !previous }
          );
          if (previous && !written.matchedCount) return send(res, 409, { error: "Your submission was just updated. Refresh the page and try again." }), true;
        } catch (error) {
          if (error?.code === 11000) return send(res, 409, { error: "Your submission was just updated. Refresh the page and try again." }), true;
          throw error;
        }
        let saved = await collections.task_submissions.findOne({ task_id: e, studentId });
        if (peerTask) saved = await peer.onSubmitted(saved, task);
        return send(res, 200, { task: taskView(task, saved, startDate, await viewExtra(saved)) }), true;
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
      await peer.sweep();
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

    /**
     * The trainer's decision on one submission. Peer reviews never approve a task; only this does.
     * Returns { status, body } so single and bulk decisions share the same rules.
     */
    async function decide(sub, action, feedback, judgements, settings) {
      const next = { start_review: "under_review", approve: "approved", request_changes: "changes_requested", reject: "rejected" }[action];
      if (!next) return { status: 400, body: { error: "Unknown review action" } };
      const allowedFrom = action === "start_review"
        ? ["submitted", "peer_review", "admin_review"]
        : ["submitted", "peer_review", "admin_review", "under_review"];
      if (!allowedFrom.includes(sub.status)) {
        return { status: 409, body: { error: `A submission that is "${sub.status.replace(/_/g, " ")}" cannot be changed this way.` } };
      }
      if ((next === "changes_requested" || next === "rejected") && !feedback) {
        return { status: 400, body: { error: "Write feedback so the student knows what to change." } };
      }
      if (next === "approved" && sub.status === "peer_review" && settings.weekly.require_peer_reviews) {
        return { status: 409, body: { error: "Peer reviews for this submission are still in progress." } };
      }
      const now = new Date().toISOString();
      const set = { status: next, reviewed_at: now };
      if (next !== "under_review") set.feedback = feedback;
      if (next === "rejected") set.suspicious = true;
      const claimed = await collections.task_submissions.updateOne(
        { id: sub.id, status: sub.status },
        { $set: set, $push: { history: { status: next, at: now, feedback, by: "admin" } } }
      );
      if (!claimed.modifiedCount) return { status: 409, body: { error: "This submission was just changed. Refresh and try again." } };
      if (next !== "under_review") {
        const task = await collections.course_tasks.findOne({ id: sub.task_id });
        const { points } = await peer.finalize(sub, task ?? { id: sub.task_id, type: "daily", title: "" }, action, { feedback, judgements });
        if (next === "approved") {
          await collections.task_submissions.updateOne({ id: sub.id }, { $set: { verified_at: now }, $inc: { points_awarded: points } });
        }
      }
      const { _id, ...saved } = await collections.task_submissions.findOne({ id: sub.id });
      return { status: 200, body: saved };
    }

    // POST /api/admin/task-submissions/bulk-approve  { ids: [...], feedback }
    if (a === "admin" && b === "task-submissions" && c === "bulk-approve" && parts.length === 5 && method === "POST") {
      if (!adminOnly()) return true;
      const settings = await peer.getSettings();
      if (!settings.weekly.allow_bulk_approval) return send(res, 403, { error: "Bulk approval is turned off in LMS Settings." }), true;
      const body = await readBody(req);
      const ids = isObject(body) && Array.isArray(body.ids) ? body.ids.filter(isId).slice(0, 200) : [];
      if (!ids.length) return send(res, 400, { error: "Select at least one submission." }), true;
      const feedback = str(body.feedback, 5000);
      const approved = [], skipped = [];
      for (const id of ids) {
        const sub = await collections.task_submissions.findOne({ id });
        // Anything a peer marked suspicious must be looked at individually.
        if (!sub || sub.peer_flag_suspicious) { skipped.push({ id, reason: sub ? "Marked suspicious by a peer — review it individually." : "Not found" }); continue; }
        const r = await decide(sub, "approve", feedback, {}, settings);
        if (r.status === 200) approved.push(id); else skipped.push({ id, reason: r.body.error });
      }
      return send(res, 200, { approved, skipped }), true;
    }

    // POST /api/admin/task-submissions/:id/review
    //   { action: "start_review" | "approve" | "request_changes" | "reject", feedback, judgements: { [reviewId]: "correct"|"incorrect"|"neutral" } }
    if (a === "admin" && b === "task-submissions" && c && d === "review" && parts.length === 6 && method === "POST") {
      if (!adminOnly()) return true;
      const sub = await collections.task_submissions.findOne({ id: c });
      if (!sub) return send(res, 404, { error: "Submission not found" }), true;
      const body = await readBody(req);
      const r = await decide(
        sub,
        isObject(body) ? body.action : "",
        str(isObject(body) ? body.feedback : "", 5000),
        isObject(body) && isObject(body.judgements) ? body.judgements : {},
        await peer.getSettings()
      );
      return send(res, r.status, r.body), true;
    }

    // POST /api/admin/students/:studentId/task-plan  { course_id, plan: "8-week" | "6-month" }
    if (a === "admin" && b === "students" && c && d === "task-plan" && parts.length === 6 && method === "POST") {
      if (!adminOnly()) return true;
      const studentId = decodeURIComponent(c);
      const body = await readBody(req);
      const courseId = isObject(body) ? str(body.course_id, 100) : "";
      const plan = isObject(body) ? body.plan : "";
      if (![LEGACY_PLAN, FULL_PLAN].includes(plan)) return send(res, 400, { error: "Choose the 8-week or 6-month plan" }), true;
      const student = await collections.students.findOne({ studentId });
      if (!student) return send(res, 404, { error: "Student not found" }), true;
      if (!assignedCourseIds(student).includes(courseId)) return send(res, 400, { error: "This course is not assigned to the student" }), true;
      await collections.students.updateOne(
        { studentId },
        plan === LEGACY_PLAN ? { $set: { [`taskPlans.${courseId}`]: LEGACY_PLAN } } : { $unset: { [`taskPlans.${courseId}`]: "" } }
      );
      await peer.audit("student_task_plan_changed", { studentId, course_id: courseId, details: { plan } }, "admin");
      return send(res, 200, { studentId, course_id: courseId, plan }), true;
    }

    // GET /api/admin/task-progress?course_id=  — approved-only progress for every student assigned to the course
    if (a === "admin" && b === "task-progress" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      const courseId = new URL(req.url, "http://localhost").searchParams.get("course_id") ?? "";
      if (!isId(courseId)) return send(res, 400, { error: "Choose a course" }), true;
      const [tasks, students, subs] = await Promise.all([
        publishedTasks(courseId, COUNT_FIELDS),
        collections.students.find({ assignedCourseIds: courseId }, { projection: { passwordHash: 0 } }).toArray(),
        collections.task_submissions.find({ course_id: courseId }, { projection: { task_id: 1, studentId: 1, status: 1, submitted_at: 1, started_at: 1 } }).toArray(),
      ]);
      const rows = students.map(s => {
        const mine = subs.filter(x => x.studentId === s.studentId);
        const summary = summarize(planTasks(tasks, s, courseId), new Map(mine.map(x => [x.task_id, x])));
        const last = mine.map(x => x.submitted_at || x.started_at || "").sort().pop() || null;
        const start = s.courseStartDates?.[courseId] ?? null;
        return {
          studentId: s.studentId, name: s.name ?? "", email: s.email ?? "",
          start_date: start ? firstWorkingDay(start) : null, plan: planOf(s, courseId), last_activity: last, ...summary
        };
      });
      return send(res, 200, { total_tasks: tasks.length, students: rows }), true;
    }

    return peer.handle(req, res, parts);
  }

  return { setup, migrate, handle, peer };
}
