// Video learning and MCQ assessments.
//
// Course → Week → Module → an admin-ordered sequence of videos and MCQ assessments.
//  - Videos are stored by the storage driver (local disk now, cloud later), never in MongoDB, and
//    streamed with HTTP Range support so students can seek and resume.
//  - Watch progress is credited by the server from successive heartbeats (it never trusts a client
//    "completed" flag), and video points are awarded once, at the configured watch percentage.
//  - Practice MCQs: unlimited attempts, every answer recorded; points once per question, when first right.
//  - Final MCQs: at most 3 attempts, 24 hours apart (server time), random question and option order,
//    answers graded on the server; correct answers are only revealed once the assessment is finished.
//  - All points go through student_points_transactions with a unique key, so nothing is counted twice.
//  - Resources, comments and moderation for each video live in videoCommunity.js (same access gate).
import crypto from "node:crypto";
import { StorageError, parseRange } from "./storage.js";

export const LEARNING_TABLES = ["learning_videos", "video_progress", "mcq_assessments", "mcq_answers", "final_attempts"];

const newId = () => crypto.randomUUID();
const isId = v => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v, min, max, fallback) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const VIDEO_TYPES = ["video/mp4", "video/webm"];
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const VIDEO_MAX_BYTES = () => int(process.env.VIDEO_MAX_MB, 1, 20480, 1024) * 1024 * 1024;
const THUMB_MAX_BYTES = 5 * 1024 * 1024;
const HOUR = 3600_000;

/** Fisher–Yates with a cryptographic RNG. */
const shuffle = list => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/* ---------- Validation ---------- */

function normalizeVideo(body, existing = null) {
  const v = {
    title: str(body.title ?? existing?.title, 200),
    description: str(body.description ?? existing?.description ?? "", 5000),
    week: int(body.week ?? existing?.week, 1, 52, 1),
    module: str(body.module ?? existing?.module ?? "", 120) || "Module 1",
    duration_seconds: int(body.duration_seconds ?? existing?.duration_seconds, 0, 36000, 0),
    order: Number.isFinite(Number(body.order)) ? Number(body.order) : existing?.order ?? Date.now(),
    published: body.published === undefined ? existing?.published === true : body.published === true,
    comments_enabled: body.comments_enabled === undefined ? existing?.comments_enabled !== false : body.comments_enabled !== false,
  };
  if (!v.title) return { error: "Enter a video title." };
  if (v.published && !(existing?.file || body.file)) return { error: "Upload the video file before publishing it." };
  if (v.published && !v.duration_seconds) return { error: "Enter the video duration before publishing it (it's needed to check completion)." };
  return { value: v };
}

function normalizeAssessment(body, existing = null, settings) {
  const kind = ["practice", "final"].includes(body.kind) ? body.kind : existing?.kind ?? "practice";
  const questions = (Array.isArray(body.questions) ? body.questions : existing?.questions ?? []).slice(0, 300).map(q => ({
    id: isId(q?.id) ? q.id : newId(),
    text: str(q?.text, 2000),
    options: Array.from({ length: 4 }, (_, i) => str(q?.options?.[i], 500)),
    correct: int(q?.correct, 0, 3, 0),
    explanation: str(q?.explanation, 2000),
    points: int(q?.points, 0, 1000, settings.learning.practice_points),
  }));
  const bad = questions.findIndex(q => !q.text || q.options.some(o => !o));
  if (bad >= 0) return { error: `Question ${bad + 1}: write the question and all four options.` };
  const f = body.final ?? existing?.final ?? {};
  const v = {
    kind,
    title: str(body.title ?? existing?.title, 200),
    description: str(body.description ?? existing?.description ?? "", 3000),
    week: int(body.week ?? existing?.week, 1, 52, 1),
    module: str(body.module ?? existing?.module ?? "", 120) || "Module 1",
    order: Number.isFinite(Number(body.order)) ? Number(body.order) : existing?.order ?? Date.now(),
    published: body.published === undefined ? existing?.published === true : body.published === true,
    questions,
    final: kind === "final" ? {
      question_count: int(f.question_count, 0, 300, 0), // 0 = all questions
      marks_per_question: int(f.marks_per_question, 1, 100, 1),
      pass_percent: int(f.pass_percent, 1, 100, 60),
    } : null,
  };
  if (!v.title) return { error: "Enter an assessment title." };
  if (v.published && !questions.length) return { error: "Add at least one question before publishing." };
  return { value: v };
}

/* ---------- Module ---------- */

export function createLearning({ collections, send, readBody, isObject, isAdmin, getSessionStudent, assignedCourseIds, getSettings, addPoints, storage }) {
  const { learning_videos: videos, video_progress: progress, mcq_assessments: assessments, mcq_answers: answers, final_attempts: finals } = collections;
  /** Set by other modules: videoDeleted(videoId) removes what hangs off a video (resources, comments). */
  const hooks = {};

  async function setup() {
    await Promise.all([
      videos.createIndex({ id: 1 }, { unique: true }),
      videos.createIndex({ course_id: 1, week: 1, module: 1, order: 1 }),
      progress.createIndex({ studentId: 1, video_id: 1 }, { unique: true }),
      progress.createIndex({ course_id: 1, studentId: 1 }),
      assessments.createIndex({ id: 1 }, { unique: true }),
      assessments.createIndex({ course_id: 1, week: 1, module: 1, order: 1 }),
      answers.createIndex({ studentId: 1, assessment_id: 1 }),
      answers.createIndex({ course_id: 1 }),
      finals.createIndex({ assessment_id: 1, studentId: 1, attempt_no: 1 }, { unique: true }),
      finals.createIndex({ course_id: 1, submitted_at: -1 }),
    ]);
  }

  /* ----- Shared helpers ----- */

  const fileUrl = (video, kind) => `/api/learning/videos/${video.id}/${kind}?v=${encodeURIComponent((kind === "stream" ? video.file?.uploaded_at : video.thumbnail?.uploaded_at) ?? "")}`;

  /** Published videos and assessments of a course, in sequence order. */
  async function courseItems(courseId, { includeUnpublished = false } = {}) {
    const filter = { course_id: courseId, ...(includeUnpublished ? {} : { published: true }) };
    const [vids, tests] = await Promise.all([
      videos.find(filter).toArray(),
      assessments.find(filter).toArray(),
    ]);
    return [
      ...vids.map(v => ({ kind: "video", doc: v })),
      ...tests.map(a => ({ kind: a.kind, doc: a })),
    ].sort((x, y) => x.doc.week - y.doc.week || x.doc.module.localeCompare(y.doc.module) || x.doc.order - y.doc.order);
  }

  /**
   * Locks for the sequence: with "videos are mandatory", an item opens only once every earlier video in
   * the same module is completed. Returns a Set of locked item ids.
   */
  function lockedItems(items, completedVideoIds, settings) {
    const locked = new Set();
    if (!settings.learning.video_mandatory) return locked;
    let module = null, blocked = false;
    for (const it of items) {
      const key = `${it.doc.week}|${it.doc.module}`;
      if (key !== module) { module = key; blocked = false; }
      if (blocked) locked.add(it.doc.id);
      if (it.kind === "video" && !completedVideoIds.has(it.doc.id)) blocked = true;
    }
    return locked;
  }

  async function studentAccess(req, res, courseId) {
    const { student, error } = await getSessionStudent(req, res);
    if (!student) { send(res, 401, { error }); return null; }
    if (!isId(courseId) || !assignedCourseIds(student).includes(courseId)) { send(res, 403, { error: "This course is not assigned to your account" }); return null; }
    return student;
  }

  /** Whether an item is available to this student right now (published, assigned, not locked). */
  async function itemGate(student, courseId, itemId, settings) {
    if (!settings.learning.video_mandatory) return { locked: false };
    const [items, done] = await Promise.all([
      courseItems(courseId),
      progress.find({ studentId: student.studentId, course_id: courseId, completed: true }, { projection: { video_id: 1 } }).toArray(),
    ]);
    return { locked: lockedItems(items, new Set(done.map(d => d.video_id)), settings).has(itemId) };
  }

  /**
   * The published video if this student may open it right now (assigned course, not locked by the
   * sequence). Otherwise the 401/403/404 response is sent and null returned. Resources and comments
   * use the same gate as the video itself.
   */
  async function studentVideo(req, res, videoId) {
    const video = isId(videoId) ? await videos.findOne({ id: videoId, published: true }) : null;
    if (!video) { send(res, 404, { error: "Video not found" }); return null; }
    const student = await studentAccess(req, res, video.course_id);
    if (!student) return null;
    if ((await itemGate(student, video.course_id, video.id, await getSettings())).locked) {
      send(res, 403, { error: "Finish the previous video first." });
      return null;
    }
    return { student, video };
  }

  const finalRules = settings =>({ max: settings.learning.final_max_attempts, gapMs: settings.learning.final_gap_hours * HOUR });

  /** Attempts summary for one student and final assessment (server time decides eligibility). */
  function finalStatus(attempts, settings, now = Date.now()) {
    const { max, gapMs } = finalRules(settings);
    const sorted = [...attempts].sort((a, b) => a.attempt_no - b.attempt_no);
    const inProgress = sorted.find(a => a.status !== "submitted") ?? null;
    const submitted = sorted.filter(a => a.status === "submitted");
    const last = submitted.at(-1);
    const nextAt = last ? new Date(new Date(last.submitted_at).getTime() + gapMs) : null;
    const used = sorted.length;
    const best = submitted.reduce((b, a) => (a.percent > (b?.percent ?? -1) ? a : b), null);
    const passed = submitted.some(a => a.passed);
    const exhausted = used >= max && !inProgress;
    const waiting = !inProgress && !exhausted && !passed && nextAt && nextAt.getTime() > now;
    return {
      max_attempts: max,
      attempts_used: used,
      remaining: Math.max(0, max - used),
      in_progress: inProgress ? { id: inProgress.id, attempt_no: inProgress.attempt_no, started_at: inProgress.started_at } : null,
      next_eligible_at: waiting ? nextAt.toISOString() : null,
      can_start: !inProgress && !exhausted && !passed && !waiting,
      passed,
      locked: exhausted && !passed,
      finished: passed || exhausted,
      best_percent: best?.percent ?? null,
      server_time: new Date(now).toISOString(),
      history: submitted.map(a => ({ attempt_no: a.attempt_no, submitted_at: a.submitted_at, score: a.score, total: a.total, percent: a.percent, passed: a.passed, correct_count: a.correct_count, question_count: a.questions.length })),
    };
  }

  /** Certificate requirements for lms.completionStatus (only when the course has learning content). */
  async function requirementsFor(course, studentId) {
    const settings = await getSettings();
    const [vids, tests] = await Promise.all([
      videos.find({ course_id: course.id, published: true }, { projection: { id: 1 } }).toArray(),
      assessments.find({ course_id: course.id, published: true }, { projection: { id: 1, title: 1, kind: 1 } }).toArray(),
    ]);
    if (!vids.length && !tests.length) return null;
    const finalTests = tests.filter(t => t.kind === "final");
    const [done, attempts] = await Promise.all([
      vids.length ? progress.countDocuments({ studentId, video_id: { $in: vids.map(v => v.id) }, completed: true }) : 0,
      finalTests.length ? finals.find({ studentId, assessment_id: { $in: finalTests.map(a => a.id) }, passed: true }, { projection: { assessment_id: 1 } }).toArray() : [],
    ]);
    const requirements = [];
    if (settings.learning.video_mandatory && vids.length) {
      requirements.push({ key: "videos", label: `Watch all learning videos (${done}/${vids.length})`, met: done === vids.length });
    }
    if (settings.learning.final_required_for_certificate) {
      const passedIds = new Set(attempts.map(a => a.assessment_id));
      for (const a of finalTests) requirements.push({ key: `final:${a.id}`, label: `Pass the final assessment "${a.title}"`, met: passedIds.has(a.id) });
    }
    return { requirements, summary: { videos_total: vids.length, videos_completed: done, assessments_total: tests.length } };
  }

  /* ----- Views ----- */

  /**
   * A course's published sequence as this student sees it: every item in order with progress and lock
   * state (shared by the course "Videos" tab and the single-video page).
   */
  async function studentSequence(student, courseId) {
    const [course, items, settings, prog, practice, attempts, pts] = await Promise.all([
      collections.courses.findOne({ id: courseId }, { projection: { id: 1, title: 1, task_weeks: 1 } }),
      courseItems(courseId),
      getSettings(),
      progress.find({ studentId: student.studentId, course_id: courseId }).toArray(),
      answers.aggregate([
        { $match: { studentId: student.studentId, course_id: courseId } },
        { $group: { _id: { a: "$assessment_id", q: "$question_id" }, correct: { $max: "$correct" }, tries: { $sum: 1 } } },
      ]).toArray(),
      finals.find({ studentId: student.studentId, course_id: courseId }, { projection: { answers: 0 } }).toArray(),
      collections.student_points_transactions.aggregate([
        { $match: { studentId: student.studentId, course_id: courseId, kind: { $in: ["video_completed", "mcq_practice_correct", "mcq_final_correct"] } } },
        { $group: { _id: null, points: { $sum: "$points" } } },
      ]).toArray(),
    ]);
    const progByVideo = new Map(prog.map(p => [p.video_id, p]));
    const done = new Set(prog.filter(p => p.completed).map(p => p.video_id));
    const locked = lockedItems(items, done, settings);
    const views = items.map(it => {
      const doc = it.doc;
      let view;
      if (it.kind === "video") {
        const p = progByVideo.get(doc.id);
        view = {
          kind: "video", id: doc.id, title: doc.title, description: doc.description, duration_seconds: doc.duration_seconds,
          thumbnail_url: doc.thumbnail ? fileUrl(doc, "thumbnail") : null, stream_url: doc.file ? fileUrl(doc, "stream") : null,
          comments_enabled: doc.comments_enabled !== false,
          progress: { position: p?.position ?? 0, percent: p?.percent ?? 0, completed: !!p?.completed, completed_at: p?.completed_at ?? null, points_awarded: p?.points_awarded ?? 0 },
        };
      } else if (it.kind === "practice") {
        const mine = practice.filter(x => x._id.a === doc.id);
        view = {
          kind: "practice", id: doc.id, title: doc.title, description: doc.description, question_count: doc.questions.length,
          progress: { answered: mine.length, correct: mine.filter(x => x.correct).length },
        };
      } else {
        const mine = attempts.filter(x => x.assessment_id === doc.id);
        view = {
          kind: "final", id: doc.id, title: doc.title, description: doc.description,
          question_count: doc.final.question_count || doc.questions.length, pass_percent: doc.final.pass_percent,
          status: finalStatus(mine, settings),
        };
      }
      return { ...view, week: doc.week, module: doc.module, locked: locked.has(doc.id) };
    });
    const vids = views.filter(v => v.kind === "video");
    const completed = vids.filter(v => v.progress.completed).length;
    return {
      course: { id: courseId, title: course?.title ?? "" },
      weekTitle: n => (course?.task_weeks ?? []).find(w => Number(w.number) === n)?.title ?? "",
      settings: {
        video_points: settings.learning.video_points, video_watch_percent: settings.learning.video_watch_percent, video_mandatory: settings.learning.video_mandatory,
        practice_points: settings.learning.practice_points, final_points_per_correct: settings.learning.final_points_per_correct,
        final_max_attempts: settings.learning.final_max_attempts, final_gap_hours: settings.learning.final_gap_hours,
      },
      summary: { videos_total: vids.length, videos_completed: completed, percent: vids.length ? Math.round((completed / vids.length) * 100) : 0, points: pts[0]?.points ?? 0 },
      views,
    };
  }

  const videoAdminView = v => ({
    id: v.id, kind: "video", course_id: v.course_id, week: v.week, module: v.module, order: v.order, title: v.title,
    description: v.description, duration_seconds: v.duration_seconds, published: v.published, comments_enabled: v.comments_enabled !== false,
    file: v.file ? { size: v.file.size, mime: v.file.mime, original_name: v.file.original_name, uploaded_at: v.file.uploaded_at } : null,
    stream_url: v.file ? fileUrl(v, "stream") : null,
    thumbnail_url: v.thumbnail ? fileUrl(v, "thumbnail") : null,
    created_at: v.created_at, updated_at: v.updated_at,
  });
  const assessmentAdminView = a => {
    const { _id, ...rest } = a;
    return rest;
  };

  /* ----- Routes ----- */

  async function handle(req, res, parts) {
    if (parts[1] !== "api") return false;
    const method = req.method;
    const [, , a, b, c, d, e, f] = parts;

    /* ===== Streaming: /api/learning/videos/:id/(stream|thumbnail) — admin or assigned student ===== */
    if (a === "learning" && b === "videos" && isId(c) && (d === "stream" || d === "thumbnail") && parts.length === 6 && (method === "GET" || method === "HEAD")) {
      const video = await videos.findOne({ id: c });
      const meta = d === "stream" ? video?.file : video?.thumbnail;
      if (!video || !meta) return send(res, 404, { error: "Not found" }), true;
      if (!isAdmin(req)) {
        const { student, error } = await getSessionStudent(req, res);
        if (!student) return send(res, 401, { error }), true;
        if (!video.published || !assignedCourseIds(student).includes(video.course_id)) return send(res, 403, { error: "This video is not available to you" }), true;
        if (d === "stream" && (await itemGate(student, video.course_id, video.id, await getSettings())).locked) {
          return send(res, 403, { error: "Finish the previous video first." }), true;
        }
      }
      const st = await storage.stat(meta.key);
      if (!st) return send(res, 404, { error: "The file is missing. Ask your trainer to upload it again." }), true;
      const size = st.size;
      const range = d === "stream" ? parseRange(req.headers.range, size) : null;
      const common = { "Content-Type": meta.mime, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" };
      if (range?.unsatisfiable) {
        res.writeHead(416, { ...common, "Content-Range": `bytes */${size}` });
        return res.end(), true;
      }
      if (range) {
        res.writeHead(206, { ...common, "Content-Range": `bytes ${range.start}-${range.end}/${size}`, "Content-Length": range.end - range.start + 1 });
        if (method === "HEAD") return res.end(), true;
        const stream = storage.read(meta.key, { start: range.start, end: range.end });
        stream.on("error", () => res.destroy());
        res.on("close", () => stream.destroy());
        return stream.pipe(res), true;
      }
      res.writeHead(200, { ...common, "Content-Length": size });
      if (method === "HEAD") return res.end(), true;
      const stream = storage.read(meta.key);
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      return stream.pipe(res), true;
    }

    /* ===== Student ===== */

    // GET /api/student/courses/:cid/learning — the sequence with this student's progress
    if (a === "student" && b === "courses" && c && d === "learning" && parts.length === 6 && method === "GET") {
      const student = await studentAccess(req, res, c);
      if (!student) return true;
      const seq = await studentSequence(student, c);
      const weeks = new Map();
      for (const view of seq.views) {
        if (!weeks.has(view.week)) weeks.set(view.week, new Map());
        const mods = weeks.get(view.week);
        if (!mods.has(view.module)) mods.set(view.module, []);
        mods.get(view.module).push(view);
      }
      return send(res, 200, {
        course: seq.course,
        settings: seq.settings,
        summary: seq.summary,
        weeks: [...weeks.entries()].map(([week, mods]) => ({ week, title: seq.weekTitle(week), modules: [...mods.entries()].map(([name, list]) => ({ name, items: list })) })),
      }), true;
    }

    // GET /api/student/learning/videos/:id — the video page: details, progress and its place in the course sequence
    if (a === "student" && b === "learning" && c === "videos" && isId(d) && parts.length === 6 && method === "GET") {
      const video = await videos.findOne({ id: d, published: true }, { projection: { id: 1, course_id: 1 } });
      if (!video) return send(res, 404, { error: "Video not found" }), true;
      const student = await studentAccess(req, res, video.course_id);
      if (!student) return true;
      const seq = await studentSequence(student, video.course_id);
      const index = seq.views.findIndex(v => v.id === d);
      const current = seq.views[index];
      // The playlist is a light version of every item (no descriptions), for the "Up next" list.
      const brief = v => v && ({
        kind: v.kind, id: v.id, title: v.title, week: v.week, module: v.module, locked: v.locked,
        ...(v.kind === "video"
          ? { duration_seconds: v.duration_seconds, thumbnail_url: v.thumbnail_url, completed: v.progress.completed, percent: v.progress.percent }
          : v.kind === "practice"
            ? { question_count: v.question_count, completed: v.question_count > 0 && v.progress.correct === v.question_count }
            : { question_count: v.question_count, completed: v.status.passed }),
      });
      return send(res, 200, {
        course: seq.course,
        week: { number: current.week, title: seq.weekTitle(current.week) },
        module: current.module,
        settings: seq.settings,
        summary: seq.summary,
        // A locked video is described but not playable until the earlier videos are watched.
        video: current.locked ? { ...current, stream_url: null } : current,
        prev: brief(seq.views[index - 1]) ?? null,
        next: brief(seq.views[index + 1]) ?? null,
        playlist: seq.views.map(brief),
      }), true;
    }

    // POST /api/student/learning/videos/:id/progress { position, event }
    if (a === "student" && b === "learning" && c === "videos" && isId(d) && e === "progress" && parts.length === 7 && method === "POST") {
      const video = await videos.findOne({ id: d, published: true });
      if (!video) return send(res, 404, { error: "Video not found" }), true;
      const student = await studentAccess(req, res, video.course_id);
      if (!student) return true;
      const body = await readBody(req);
      if (!isObject(body)) return send(res, 400, { error: "Invalid progress" }), true;
      const settings = await getSettings();
      if ((await itemGate(student, video.course_id, video.id, settings)).locked) return send(res, 403, { error: "Finish the previous video first." }), true;

      const duration = video.duration_seconds;
      const position = Math.max(0, Math.min(duration || 1e9, Number(body.position) || 0));
      const now = Date.now();
      const prev = await progress.findOne({ studentId: student.studentId, video_id: video.id });
      // Credit only real watching: forward movement no faster than ~2x the time that actually passed.
      let credit = 0;
      if (prev?.last_heartbeat_at && body.event !== "seek") {
        const wall = (now - new Date(prev.last_heartbeat_at).getTime()) / 1000;
        const moved = position - (prev.position ?? 0);
        if (moved > 0) credit = Math.min(moved, wall * 2 + 2);
      }
      const watched = Math.min(duration, (prev?.watched_seconds ?? 0) + credit);
      const percent = duration ? Math.min(100, Math.round((watched / duration) * 100)) : 0;
      const reached = duration > 0 && percent >= settings.learning.video_watch_percent;
      const set = {
        position, watched_seconds: watched, percent, duration, last_heartbeat_at: new Date(now).toISOString(),
        updated_at: new Date(now).toISOString(), course_id: video.course_id,
      };
      await progress.updateOne(
        { studentId: student.studentId, video_id: video.id },
        { $set: set, $setOnInsert: { id: newId(), studentId: student.studentId, video_id: video.id, completed: false, created_at: new Date(now).toISOString() } },
        { upsert: true },
      ).catch(async error => {
        // Two first heartbeats at once: the other one created the record; apply ours to it.
        if (error?.code !== 11000) throw error;
        await progress.updateOne({ studentId: student.studentId, video_id: video.id }, { $set: set });
      });
      let pointsAwarded = 0;
      let justCompleted = false;
      if (reached && !prev?.completed) {
        // Only the request that flips completed=false → true awards the points (atomic).
        const flip = await progress.updateOne(
          { studentId: student.studentId, video_id: video.id, completed: { $ne: true } },
          { $set: { completed: true, completed_at: new Date(now).toISOString() } },
        );
        if (flip.modifiedCount) {
          justCompleted = true;
          const pts = settings.learning.video_points;
          if (pts && await addPoints({ studentId: student.studentId, course_id: video.course_id, kind: "video_completed", points: pts, key: `video:${video.id}:${student.studentId}`, ref: video.id, note: video.title })) {
            pointsAwarded = pts;
            await progress.updateOne({ studentId: student.studentId, video_id: video.id }, { $set: { points_awarded: pts } });
          }
        }
      }
      const saved = await progress.findOne({ studentId: student.studentId, video_id: video.id });
      return send(res, 200, {
        position: saved.position, watched_seconds: Math.round(saved.watched_seconds), percent: saved.percent,
        completed: !!saved.completed, completed_at: saved.completed_at ?? null, just_completed: justCompleted, points_awarded: pointsAwarded,
        required_percent: settings.learning.video_watch_percent,
      }), true;
    }

    // GET /api/student/learning/assessments/:id — practice questions (no answers) or final status
    if (a === "student" && b === "learning" && c === "assessments" && isId(d) && parts.length === 6 && method === "GET") {
      const test = await assessments.findOne({ id: d, published: true });
      if (!test) return send(res, 404, { error: "Assessment not found" }), true;
      const student = await studentAccess(req, res, test.course_id);
      if (!student) return true;
      const settings = await getSettings();
      const locked = (await itemGate(student, test.course_id, test.id, settings)).locked;
      if (test.kind === "practice") {
        const mine = await answers.find({ studentId: student.studentId, assessment_id: test.id }).sort({ at: 1 }).toArray();
        return send(res, 200, {
          id: test.id, kind: "practice", title: test.title, description: test.description, locked,
          questions: test.questions.map(q => {
            const tries = mine.filter(x => x.question_id === q.id);
            const solved = tries.some(x => x.correct);
            return {
              id: q.id, text: q.text, options: q.options, points: q.points,
              attempts: tries.length, solved, last_selected: tries.at(-1)?.selected ?? null,
              // Once a question is answered correctly its answer and explanation are shown again.
              ...(solved ? { correct_option: q.correct, explanation: q.explanation } : {}),
            };
          }),
          summary: { total: test.questions.length, solved: new Set(mine.filter(x => x.correct).map(x => x.question_id)).size, points: mine.reduce((n, x) => n + (x.points_awarded || 0), 0) },
        }), true;
      }
      const mine = await finals.find({ studentId: student.studentId, assessment_id: test.id }, { projection: { answers: 0 } }).toArray();
      return send(res, 200, {
        id: test.id, kind: "final", title: test.title, description: test.description, locked,
        question_count: test.final.question_count || test.questions.length, marks_per_question: test.final.marks_per_question, pass_percent: test.final.pass_percent,
        status: finalStatus(mine, settings),
      }), true;
    }

    // POST /api/student/learning/assessments/:id/questions/:qid/answer { selected } — practice, unlimited
    if (a === "student" && b === "learning" && c === "assessments" && isId(d) && e === "questions" && isId(f) && parts[8] === "answer" && parts.length === 9 && method === "POST") {
      const test = await assessments.findOne({ id: d, published: true, kind: "practice" });
      if (!test) return send(res, 404, { error: "Practice assessment not found" }), true;
      const student = await studentAccess(req, res, test.course_id);
      if (!student) return true;
      const q = test.questions.find(x => x.id === f);
      if (!q) return send(res, 404, { error: "Question not found" }), true;
      const body = await readBody(req);
      const selected = isObject(body) ? Math.trunc(Number(body.selected)) : NaN;
      if (!(selected >= 0 && selected <= 3)) return send(res, 400, { error: "Choose one of the four options." }), true;
      const settings = await getSettings();
      if ((await itemGate(student, test.course_id, test.id, settings)).locked) return send(res, 403, { error: "Finish the previous video first." }), true;
      const correct = selected === q.correct;
      // Points once per question (the first correct answer); every attempt is still recorded.
      const points = correct && q.points
        ? (await addPoints({ studentId: student.studentId, course_id: test.course_id, kind: "mcq_practice_correct", points: q.points, key: `mcq:${test.id}:${q.id}:${student.studentId}`, ref: test.id, note: test.title }) ? q.points : 0)
        : 0;
      await answers.insertOne({ id: newId(), assessment_id: test.id, question_id: q.id, course_id: test.course_id, studentId: student.studentId, selected, correct, points_awarded: points, at: new Date().toISOString() });
      return send(res, 200, {
        correct, selected, correct_option: correct ? q.correct : null, explanation: correct ? q.explanation : "",
        points_awarded: points, already_earned: correct && !points && q.points > 0,
        message: correct ? (points ? `Correct! +${points} points` : "Correct!") : "Not quite. Have another go — you can try as many times as you like.",
      }), true;
    }

    // POST /api/student/learning/assessments/:id/final/start — start (or resume) an attempt
    if (a === "student" && b === "learning" && c === "assessments" && isId(d) && e === "final" && f === "start" && parts.length === 8 && method === "POST") {
      const test = await assessments.findOne({ id: d, published: true, kind: "final" });
      if (!test) return send(res, 404, { error: "Final assessment not found" }), true;
      const student = await studentAccess(req, res, test.course_id);
      if (!student) return true;
      const settings = await getSettings();
      if ((await itemGate(student, test.course_id, test.id, settings)).locked) return send(res, 403, { error: "Finish the videos before this assessment first." }), true;
      const attemptView = att => ({
        attempt_id: att.id, attempt_no: att.attempt_no, started_at: att.started_at,
        questions: att.questions.map(sq => {
          const q = test.questions.find(x => x.id === sq.question_id);
          return q ? { id: q.id, text: q.text, options: sq.option_order.map(i => q.options[i]) } : null;
        }).filter(Boolean),
      });
      let mine = await finals.find({ studentId: student.studentId, assessment_id: test.id }, { projection: { answers: 0 } }).toArray();
      let status = finalStatus(mine, settings);
      if (status.in_progress) {
        const att = await finals.findOne({ id: status.in_progress.id });
        return send(res, 200, { ...attemptView(att), resumed: true, status }), true;
      }
      if (!status.can_start) {
        const reason = status.passed ? "You have already passed this assessment."
          : status.locked ? `You have used all ${status.max_attempts} attempts. This assessment is now locked.`
          : `Your next attempt opens at ${new Date(status.next_eligible_at).toISOString()}.`;
        return send(res, 409, { error: reason, status }), true;
      }
      const count = test.final.question_count && test.final.question_count < test.questions.length ? test.final.question_count : test.questions.length;
      if (!count) return send(res, 409, { error: "This assessment has no questions yet." }), true;
      const att = {
        id: newId(), assessment_id: test.id, course_id: test.course_id, studentId: student.studentId,
        attempt_no: mine.length + 1, status: "in_progress", started_at: new Date().toISOString(),
        // Random questions and random option order, remembered so a resumed attempt looks the same.
        questions: shuffle(test.questions).slice(0, count).map(q => ({ question_id: q.id, option_order: shuffle([0, 1, 2, 3]) })),
      };
      try {
        await finals.insertOne(att);
      } catch (error) {
        if (error?.code !== 11000) throw error;
        // Another request started this attempt at the same moment: return that one.
        mine = await finals.find({ studentId: student.studentId, assessment_id: test.id }, { projection: { answers: 0 } }).toArray();
        status = finalStatus(mine, settings);
        if (!status.in_progress) return send(res, 409, { error: "Please try again.", status }), true;
        const existing = await finals.findOne({ id: status.in_progress.id });
        return send(res, 200, { ...attemptView(existing), resumed: true, status }), true;
      }
      mine = await finals.find({ studentId: student.studentId, assessment_id: test.id }, { projection: { answers: 0 } }).toArray();
      return send(res, 200, { ...attemptView(att), resumed: false, status: finalStatus(mine, settings) }), true;
    }

    // POST /api/student/learning/assessments/:id/final/submit { attempt_id, answers: { [questionId]: optionIndexAsShown } }
    if (a === "student" && b === "learning" && c === "assessments" && isId(d) && e === "final" && f === "submit" && parts.length === 8 && method === "POST") {
      const test = await assessments.findOne({ id: d, kind: "final" });
      if (!test) return send(res, 404, { error: "Final assessment not found" }), true;
      const student = await studentAccess(req, res, test.course_id);
      if (!student) return true;
      const body = await readBody(req);
      if (!isObject(body) || !isId(body.attempt_id)) return send(res, 400, { error: "Invalid submission" }), true;
      // Only one request can move the attempt out of "in_progress" (blocks double submits).
      const att = await finals.findOneAndUpdate(
        { id: body.attempt_id, studentId: student.studentId, assessment_id: test.id, status: "in_progress" },
        { $set: { status: "grading" } },
        { returnDocument: "after" },
      );
      if (!att) return send(res, 409, { error: "This attempt has already been submitted." }), true;
      const settings = await getSettings();
      const given = isObject(body.answers) ? body.answers : {};
      const marks = test.final.marks_per_question;
      const results = [];
      for (const sq of att.questions) {
        const q = test.questions.find(x => x.id === sq.question_id);
        if (!q) continue;
        const shown = Math.trunc(Number(given[q.id]));
        const original = shown >= 0 && shown <= 3 ? sq.option_order[shown] : null;
        const correct = original === q.correct;
        let points = 0;
        // Scoring policy: a question's final-assessment points are earned once, the first time it is answered correctly.
        if (correct && settings.learning.final_points_per_correct) {
          const ok = await addPoints({ studentId: student.studentId, course_id: test.course_id, kind: "mcq_final_correct", points: settings.learning.final_points_per_correct, key: `final:${test.id}:${q.id}:${student.studentId}`, ref: att.id, note: test.title });
          if (ok) points = settings.learning.final_points_per_correct;
        }
        results.push({ question_id: q.id, selected: original, correct, points, shown_correct: sq.option_order.indexOf(q.correct) });
      }
      const correctCount = results.filter(r => r.correct).length;
      const total = att.questions.length * marks;
      const score = correctCount * marks;
      const percent = total ? Math.round((score / total) * 100) : 0;
      const passed = percent >= test.final.pass_percent;
      const now = new Date().toISOString();
      const pointsAwarded = results.reduce((n, r) => n + r.points, 0);
      await finals.updateOne({ id: att.id }, {
        $set: { status: "submitted", submitted_at: now, answers: results, correct_count: correctCount, score, total, percent, passed, points_awarded: pointsAwarded },
      });
      const all = await finals.find({ studentId: student.studentId, assessment_id: test.id }, { projection: { answers: 0 } }).toArray();
      const status = finalStatus(all, settings);
      // Correct answers are revealed only when the assessment is finished (passed or out of attempts).
      const reveal = status.finished;
      return send(res, 200, {
        attempt_no: att.attempt_no, score, total, percent, passed, correct_count: correctCount, question_count: att.questions.length, points_awarded: pointsAwarded,
        review: results.map(r => {
          const q = test.questions.find(x => x.id === r.question_id);
          const sq = att.questions.find(x => x.question_id === r.question_id);
          return {
            id: r.question_id, text: q.text, options: sq.option_order.map(i => q.options[i]),
            selected: r.selected === null ? null : sq.option_order.indexOf(r.selected), correct: r.correct,
            ...(reveal ? { correct_option: r.shown_correct, explanation: q.explanation } : {}),
          };
        }),
        answers_revealed: reveal,
        status,
      }), true;
    }

    /* ===== Admin ===== */
    if (a !== "admin" || b !== "learning") return false;
    if (!isAdmin(req)) return send(res, 401, { error: "unauthorized" }), true;

    // GET /api/admin/learning?course_id= — every video and assessment of a course, in sequence order
    if (parts.length === 4 && method === "GET") {
      const courseId = new URL(req.url, "http://localhost").searchParams.get("course_id");
      if (!isId(courseId)) return send(res, 400, { error: "Choose a course" }), true;
      const items = await courseItems(courseId, { includeUnpublished: true });
      return send(res, 200, { items: items.map(it => (it.kind === "video" ? videoAdminView(it.doc) : assessmentAdminView(it.doc))) }), true;
    }

    // POST /api/admin/learning/reorder { course_id, week, module, items: [id, ...] } — the module's sequence
    if (c === "reorder" && parts.length === 5 && method === "POST") {
      const body = await readBody(req);
      if (!isObject(body) || !isId(body.course_id) || !Array.isArray(body.items)) return send(res, 400, { error: "Invalid order" }), true;
      const ids = body.items.filter(isId).slice(0, 500);
      await Promise.all(ids.map((id, i) => Promise.all([
        videos.updateOne({ id, course_id: body.course_id }, { $set: { order: (i + 1) * 10, updated_at: new Date().toISOString() } }),
        assessments.updateOne({ id, course_id: body.course_id }, { $set: { order: (i + 1) * 10, updated_at: new Date().toISOString() } }),
      ])));
      return send(res, 200, { ok: true }), true;
    }

    /* ----- Videos ----- */
    if (c === "videos") {
      // POST /api/admin/learning/videos — create (details only; the file is uploaded separately)
      if (parts.length === 5 && method === "POST") {
        const body = await readBody(req);
        if (!isObject(body) || !isId(body.course_id)) return send(res, 400, { error: "Choose a course" }), true;
        if (!(await collections.courses.findOne({ id: body.course_id }, { projection: { id: 1 } }))) return send(res, 400, { error: "Choose a valid course" }), true;
        const { value, error } = normalizeVideo({ ...body, published: false });
        if (error) return send(res, 400, { error }), true;
        const now = new Date().toISOString();
        const doc = { id: newId(), course_id: body.course_id, ...value, file: null, thumbnail: null, created_at: now, updated_at: now };
        await videos.insertOne(doc);
        return send(res, 201, videoAdminView(doc)), true;
      }
      if (!isId(d)) return false;
      const video = await videos.findOne({ id: d });
      if (!video) return send(res, 404, { error: "Video not found" }), true;

      // PUT /api/admin/learning/videos/:id
      if (parts.length === 6 && method === "PUT") {
        const body = await readBody(req);
        if (!isObject(body)) return send(res, 400, { error: "Invalid details" }), true;
        const { value, error } = normalizeVideo(body, video);
        if (error) return send(res, 400, { error }), true;
        const next = { ...value, updated_at: new Date().toISOString() };
        await videos.updateOne({ id: d }, { $set: next });
        return send(res, 200, videoAdminView({ ...video, ...next })), true;
      }
      // DELETE /api/admin/learning/videos/:id — removes the files too; earned points stay in the history
      if (parts.length === 6 && method === "DELETE") {
        await videos.deleteOne({ id: d });
        await Promise.all([
          video.file && storage.remove(video.file.key),
          video.thumbnail && storage.remove(video.thumbnail.key),
          progress.deleteMany({ video_id: d }),
          hooks.videoDeleted?.(d),
        ]);
        return send(res, 204), true;
      }
      // POST /api/admin/learning/videos/:id/file — raw MP4/WebM body, streamed to storage
      // POST /api/admin/learning/videos/:id/thumbnail — raw PNG/JPEG/WebP body
      if ((e === "file" || e === "thumbnail") && parts.length === 7 && method === "POST") {
        const mime = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
        const isVideo = e === "file";
        if (!(isVideo ? VIDEO_TYPES : IMAGE_TYPES).includes(mime)) {
          req.resume();
          return send(res, 415, { error: isVideo ? "Upload an MP4 or WebM video." : "Upload a PNG, JPG or WebP image." }), true;
        }
        const key = `${isVideo ? "videos" : "thumbnails"}/${newId()}`;
        try {
          const saved = await storage.put(req, key, {
            mime, maxBytes: isVideo ? VIDEO_MAX_BYTES() : THUMB_MAX_BYTES, declaredBytes: Number(req.headers["content-length"]) || 0,
          });
          const meta = {
            key, size: saved.size, mime, uploaded_at: new Date().toISOString(),
            original_name: str(decodeURIComponent(String(req.headers["x-file-name"] ?? "")), 200),
          };
          await videos.updateOne({ id: d }, { $set: { [isVideo ? "file" : "thumbnail"]: meta, updated_at: meta.uploaded_at } });
          const old = isVideo ? video.file : video.thumbnail;
          if (old?.key) await storage.remove(old.key);
          return send(res, 200, videoAdminView({ ...video, [isVideo ? "file" : "thumbnail"]: meta })), true;
        } catch (error) {
          if (error instanceof StorageError) {
            req.resume();
            res.setHeader("Connection", "close");
            return send(res, error.status, { error: error.message }), true;
          }
          throw error;
        }
      }
      return false;
    }

    /* ----- Assessments ----- */
    if (c === "assessments") {
      const settings = await getSettings();
      if (parts.length === 5 && method === "POST") {
        const body = await readBody(req);
        if (!isObject(body) || !isId(body.course_id)) return send(res, 400, { error: "Choose a course" }), true;
        if (!(await collections.courses.findOne({ id: body.course_id }, { projection: { id: 1 } }))) return send(res, 400, { error: "Choose a valid course" }), true;
        const { value, error } = normalizeAssessment(body, null, settings);
        if (error) return send(res, 400, { error }), true;
        const now = new Date().toISOString();
        const doc = { id: newId(), course_id: body.course_id, ...value, created_at: now, updated_at: now };
        await assessments.insertOne(doc);
        return send(res, 201, assessmentAdminView(doc)), true;
      }
      if (!isId(d)) return false;
      const test = await assessments.findOne({ id: d });
      if (!test) return send(res, 404, { error: "Assessment not found" }), true;
      if (parts.length === 6 && method === "PUT") {
        const body = await readBody(req);
        if (!isObject(body)) return send(res, 400, { error: "Invalid details" }), true;
        if (body.kind && body.kind !== test.kind && await finals.countDocuments({ assessment_id: d })) {
          return send(res, 409, { error: "Students have already attempted this final assessment, so its type can't change." }), true;
        }
        const { value, error } = normalizeAssessment(body, test, settings);
        if (error) return send(res, 400, { error }), true;
        const next = { ...value, updated_at: new Date().toISOString() };
        await assessments.updateOne({ id: d }, { $set: next });
        return send(res, 200, assessmentAdminView({ ...test, ...next })), true;
      }
      if (parts.length === 6 && method === "DELETE") {
        if (test.kind === "final" && await finals.countDocuments({ assessment_id: d })) {
          return send(res, 409, { error: "Students have attempted this final assessment. Unpublish it instead of deleting, so their results stay." }), true;
        }
        await assessments.deleteOne({ id: d });
        return send(res, 204), true;
      }
      return false;
    }

    // GET /api/admin/learning/results?course_id=&assessment_id= — final assessment attempts
    if (c === "results" && parts.length === 5 && method === "GET") {
      const q = new URL(req.url, "http://localhost").searchParams;
      const filter = { status: "submitted" };
      if (isId(q.get("course_id"))) filter.course_id = q.get("course_id");
      if (isId(q.get("assessment_id"))) filter.assessment_id = q.get("assessment_id");
      const [rows, settings] = await Promise.all([
        finals.find(filter, { projection: { answers: 0, questions: 0 } }).sort({ submitted_at: -1 }).limit(1000).toArray(),
        getSettings(),
      ]);
      const [students, tests, courses, counts] = await Promise.all([
        collections.students.find({ studentId: { $in: [...new Set(rows.map(r => r.studentId))] } }, { projection: { studentId: 1, name: 1, email: 1 } }).toArray(),
        assessments.find({ id: { $in: [...new Set(rows.map(r => r.assessment_id))] } }, { projection: { id: 1, title: 1, final: 1 } }).toArray(),
        collections.courses.find({ id: { $in: [...new Set(rows.map(r => r.course_id))] } }, { projection: { id: 1, title: 1 } }).toArray(),
        finals.aggregate([{ $match: { assessment_id: { $in: [...new Set(rows.map(r => r.assessment_id))] } } }, { $group: { _id: { a: "$assessment_id", s: "$studentId" }, n: { $sum: 1 } } }]).toArray(),
      ]);
      const by = (list, key) => new Map(list.map(x => [x[key], x]));
      const sMap = by(students, "studentId"), tMap = by(tests, "id"), cMap = by(courses, "id");
      const used = new Map(counts.map(c2 => [`${c2._id.a}|${c2._id.s}`, c2.n]));
      return send(res, 200, rows.map(r => ({
        id: r.id, studentId: r.studentId, student_name: sMap.get(r.studentId)?.name ?? "", student_email: sMap.get(r.studentId)?.email ?? "",
        course_id: r.course_id, course_title: cMap.get(r.course_id)?.title ?? "", assessment_id: r.assessment_id, assessment_title: tMap.get(r.assessment_id)?.title ?? "",
        attempt_no: r.attempt_no, score: r.score, total: r.total, percent: r.percent, passed: r.passed, correct_count: r.correct_count,
        submitted_at: r.submitted_at, started_at: r.started_at,
        remaining: Math.max(0, settings.learning.final_max_attempts - (used.get(`${r.assessment_id}|${r.studentId}`) ?? 0)),
      }))), true;
    }

    // GET /api/admin/learning/progress?course_id= — per student: videos, practice and final summary
    if (c === "progress" && parts.length === 5 && method === "GET") {
      const courseId = new URL(req.url, "http://localhost").searchParams.get("course_id");
      if (!isId(courseId)) return send(res, 400, { error: "Choose a course" }), true;
      const [students, vids, prog, practice, attempts, pts] = await Promise.all([
        collections.students.find({ assignedCourseIds: courseId }, { projection: { studentId: 1, name: 1, email: 1 } }).toArray(),
        videos.countDocuments({ course_id: courseId, published: true }),
        progress.aggregate([{ $match: { course_id: courseId } }, { $group: { _id: "$studentId", completed: { $sum: { $cond: ["$completed", 1, 0] } }, watched: { $sum: "$watched_seconds" } } }]).toArray(),
        answers.aggregate([
          { $match: { course_id: courseId } },
          { $group: { _id: { s: "$studentId", q: "$question_id" }, correct: { $max: "$correct" }, tries: { $sum: 1 } } },
          { $group: { _id: "$_id.s", questions: { $sum: 1 }, solved: { $sum: { $cond: ["$correct", 1, 0] } }, tries: { $sum: "$tries" } } },
        ]).toArray(),
        finals.find({ course_id: courseId, status: "submitted" }, { projection: { studentId: 1, percent: 1, passed: 1 } }).toArray(),
        collections.student_points_transactions.aggregate([
          { $match: { course_id: courseId, kind: { $in: ["video_completed", "mcq_practice_correct", "mcq_final_correct"] } } },
          { $group: { _id: "$studentId", points: { $sum: "$points" } } },
        ]).toArray(),
      ]);
      const m = (list) => new Map(list.map(x => [x._id, x]));
      const pg = m(prog), pr = m(practice), pp = m(pts);
      return send(res, 200, {
        videos_total: vids,
        students: students.map(s => {
          const mine = attempts.filter(x => x.studentId === s.studentId);
          return {
            studentId: s.studentId, name: s.name ?? "", email: s.email ?? "",
            videos_completed: pg.get(s.studentId)?.completed ?? 0, watched_minutes: Math.round((pg.get(s.studentId)?.watched ?? 0) / 60),
            practice_answered: pr.get(s.studentId)?.questions ?? 0, practice_solved: pr.get(s.studentId)?.solved ?? 0, practice_tries: pr.get(s.studentId)?.tries ?? 0,
            final_attempts: mine.length, final_best: mine.length ? Math.max(...mine.map(x => x.percent)) : null, final_passed: mine.some(x => x.passed),
            learning_points: pp.get(s.studentId)?.points ?? 0,
          };
        }),
      }), true;
    }

    return false;
  }

  return { setup, handle, requirementsFor, studentVideo, hooks };
}
