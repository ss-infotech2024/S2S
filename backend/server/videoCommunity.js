// Video resources, comments and comment moderation — extends learning.js.
//
//  - Resources: any number per video (files or links), admin-ordered. Files go through the storage driver
//    (never MongoDB); their type comes from the extension and is confirmed from the file's first bytes.
//  - Access: resources and comments use exactly the same gate as the video (assigned course, published,
//    not locked by the sequence). Admin routes need isAdmin.
//  - Comments: one collection; a reply is a comment with parent_id (one level, like YouTube). Students edit
//    and delete only their own; a deleted comment that still has replies stays as "This comment was deleted".
//  - Likes: one document per (comment, student) under a unique index, so a like can't be counted twice.
//  - Reports: one per (comment, student). Admin can hide/restore, dismiss reports or delete.
import crypto from "node:crypto";
import path from "node:path";
import { StorageError } from "./storage.js";

export const VIDEO_COMMUNITY_TABLES = ["video_resources", "video_comments", "comment_likes", "comment_reports"];

const newId = () => crypto.randomUUID();
const isId = v => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v, min, max, fallback) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const MB = 1024 * 1024;
const RESOURCE_MAX_BYTES = () => int(process.env.RESOURCE_MAX_MB, 1, 2048, 50) * MB;

const EXT_MIME = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
  txt: "text/plain",
  zip: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** Resource types. `ext` = file extensions accepted for an upload; null = link only. */
export const RESOURCE_TYPES = {
  pdf: { label: "PDF", ext: ["pdf"] },
  ppt: { label: "Presentation", ext: ["ppt", "pptx"] },
  doc: { label: "Word document", ext: ["doc", "docx"] },
  excel: { label: "Spreadsheet", ext: ["xls", "xlsx", "csv"] },
  zip: { label: "ZIP archive", ext: ["zip"] },
  image: { label: "Image", ext: ["jpg", "jpeg", "png", "webp"] },
  website: { label: "Website", ext: null },
  github: { label: "GitHub repository", ext: null },
  docs: { label: "Documentation", ext: null },
  other: { label: "Other material", ext: Object.keys(EXT_MIME) },
};
/** Shown in the browser instead of downloaded when previewed. */
const PREVIEW = { pdf: "pdf", png: "image", jpg: "image", jpeg: "image", webp: "image" };

const REPORT_REASONS = ["spam", "abuse", "off_topic", "inappropriate", "other"];
const COMMENT_MAX = 2000;
const COMMENTS_PER_MINUTE = 8;

function cleanUrl(value) {
  try {
    const u = new URL(String(value ?? "").trim());
    return ["http:", "https:"].includes(u.protocol) && u.toString().length <= 2000 ? u.toString() : null;
  } catch {
    return null;
  }
}
const isGithub = url => {
  const host = new URL(url).hostname.toLowerCase();
  return host === "github.com" || host.endsWith(".github.com") || host.endsWith(".github.io");
};

function normalizeResource(body, existing = null) {
  const type = Object.hasOwn(RESOURCE_TYPES, body.type) ? body.type : existing?.type ?? "";
  if (!type) return { error: "Choose a resource type." };
  const linkOnly = RESOURCE_TYPES[type].ext === null;
  const source = linkOnly ? "link" : ["file", "link"].includes(body.source) ? body.source : existing?.source ?? "file";
  const v = {
    title: str(body.title ?? existing?.title, 200),
    description: str(body.description ?? existing?.description ?? "", 1000),
    type,
    source,
    url: null,
    order: Number.isFinite(Number(body.order)) ? Number(body.order) : existing?.order ?? Date.now(),
  };
  if (!v.title) return { error: "Enter a resource title." };
  if (source === "link") {
    v.url = cleanUrl(body.url ?? existing?.url);
    if (!v.url) return { error: "Enter a full link starting with http:// or https://." };
    if (type === "github" && !isGithub(v.url)) return { error: "A GitHub resource must link to github.com." };
  }
  return { value: v };
}

const initials = name => String(name || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? "").join("") || "?";
const safeName = name => String(name || "file").replace(/[\r\n"\\/]/g, "_").slice(0, 200);

export function createVideoCommunity({ collections, send, readBody, isObject, isAdmin, getSessionStudent, storage, learning }) {
  const { video_resources: resources, video_comments: comments, comment_likes: likes, comment_reports: reports, learning_videos: videos } = collections;

  async function setup() {
    await Promise.all([
      resources.createIndex({ id: 1 }, { unique: true }),
      resources.createIndex({ video_id: 1, order: 1 }),
      comments.createIndex({ id: 1 }, { unique: true }),
      // Top-level list (newest / most liked) and replies of a comment.
      comments.createIndex({ video_id: 1, parent_id: 1, status: 1, created_at: -1 }),
      comments.createIndex({ video_id: 1, parent_id: 1, status: 1, like_count: -1 }),
      comments.createIndex({ parent_id: 1, created_at: 1 }),
      comments.createIndex({ studentId: 1, created_at: -1 }),
      comments.createIndex({ course_id: 1, created_at: -1 }),
      comments.createIndex({ report_count: -1, created_at: -1 }),
      likes.createIndex({ comment_id: 1, studentId: 1 }, { unique: true }),
      likes.createIndex({ studentId: 1 }),
      reports.createIndex({ comment_id: 1, studentId: 1 }, { unique: true }),
      reports.createIndex({ status: 1, created_at: -1 }),
    ]);
  }

  /* ----- Resources ----- */

  const resourceView = (r, { admin = false } = {}) => ({
    id: r.id, video_id: r.video_id, title: r.title, description: r.description, type: r.type,
    type_label: RESOURCE_TYPES[r.type]?.label ?? r.type, source: r.source, order: r.order,
    url: r.source === "link" ? r.url : null,
    file: r.source === "file" && r.file ? { name: r.file.original_name, size: r.file.size, ext: r.file.ext, mime: r.file.mime, uploaded_at: r.file.uploaded_at } : null,
    file_url: r.source === "file" && r.file ? `/api/learning/resources/${r.id}/file?v=${encodeURIComponent(r.file.uploaded_at)}` : null,
    preview: r.source === "file" && r.file ? PREVIEW[r.file.ext] ?? null : null,
    ...(admin ? { pending: r.source === "file" && !r.file, created_at: r.created_at, updated_at: r.updated_at } : {}),
  });
  const available = r => r.source === "link" || !!r.file;

  /** Called by learning.js when a video is deleted: its resources (and files) and discussion go too. */
  async function removeForVideo(videoId) {
    const [files, ids] = await Promise.all([
      resources.find({ video_id: videoId, "file.key": { $exists: true } }, { projection: { file: 1 } }).toArray(),
      comments.distinct("id", { video_id: videoId }),
    ]);
    await Promise.all([
      ...files.map(r => storage.remove(r.file.key)),
      resources.deleteMany({ video_id: videoId }),
      comments.deleteMany({ video_id: videoId }),
      ids.length && likes.deleteMany({ comment_id: { $in: ids } }),
      ids.length && reports.deleteMany({ comment_id: { $in: ids } }),
    ]);
  }

  async function serveResourceFile(req, res, resource, download) {
    const meta = resource.file;
    const st = await storage.stat(meta.key);
    if (!st) return send(res, 404, { error: "The file is missing. Ask your trainer to upload it again." });
    const inline = !download && PREVIEW[meta.ext];
    const name = safeName(meta.original_name || `${resource.title}.${meta.ext}`);
    res.writeHead(200, {
      "Content-Type": meta.mime.startsWith("text/") ? `${meta.mime}; charset=utf-8` : meta.mime,
      "Content-Length": st.size,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    });
    if (req.method === "HEAD") return res.end();
    const stream = storage.read(meta.key);
    stream.on("error", () => res.destroy());
    res.on("close", () => stream.destroy());
    stream.pipe(res);
  }

  /* ----- Comments ----- */

  async function commentViews(list, me) {
    const ids = list.map(c => c.id);
    const [people, mine] = await Promise.all([
      collections.students.find({ studentId: { $in: [...new Set(list.map(c => c.studentId))] } }, { projection: { studentId: 1, name: 1 } }).toArray(),
      ids.length ? likes.find({ studentId: me, comment_id: { $in: ids } }, { projection: { comment_id: 1 } }).toArray() : [],
    ]);
    const names = new Map(people.map(p => [p.studentId, p.name]));
    const liked = new Set(mine.map(l => l.comment_id));
    return list.map(c => {
      const deleted = c.status === "deleted";
      const name = names.get(c.studentId) || "Former student";
      return {
        id: c.id, parent_id: c.parent_id, body: deleted ? "" : c.body, deleted,
        created_at: c.created_at, edited_at: c.edited_at ?? null,
        like_count: c.like_count ?? 0, reply_count: c.reply_count ?? 0,
        liked: liked.has(c.id), mine: !deleted && c.studentId === me,
        author: deleted ? null : { name, initials: initials(name), role: "Student" },
      };
    });
  }

  /** A comment the student can see, plus the video gate. Sends the error and returns null otherwise. */
  async function studentComment(req, res, commentId) {
    const comment = isId(commentId) ? await comments.findOne({ id: commentId }) : null;
    if (!comment || comment.status === "hidden") { send(res, 404, { error: "Comment not found" }); return null; }
    const access = await learning.studentVideo(req, res, comment.video_id);
    if (!access) return null;
    return { ...access, comment };
  }

  /** Removes a comment's documents (and, for a top-level comment, its replies) with their likes and reports. */
  async function purge(comment) {
    const replyIds = comment.parent_id ? [] : await comments.distinct("id", { parent_id: comment.id });
    const ids = [comment.id, ...replyIds];
    await Promise.all([
      comments.deleteMany({ id: { $in: ids } }),
      likes.deleteMany({ comment_id: { $in: ids } }),
      reports.deleteMany({ comment_id: { $in: ids } }),
    ]);
    if (comment.parent_id && comment.status === "visible") await comments.updateOne({ id: comment.parent_id }, { $inc: { reply_count: -1 } });
    if (comment.parent_id) await dropEmptyDeletedParent(comment.parent_id);
  }
  /** A deleted top-level comment is only kept while replies hang under it. */
  async function dropEmptyDeletedParent(parentId) {
    const parent = await comments.findOne({ id: parentId, status: "deleted" });
    if (parent && !(await comments.countDocuments({ parent_id: parentId }))) await comments.deleteOne({ id: parentId });
  }

  const page = url => {
    const q = new URL(url, "http://localhost").searchParams;
    return { q, offset: int(q.get("offset") ?? 0, 0, 100000, 0), limit: int(q.get("limit") ?? undefined, 1, 50, 20) };
  };

  /* ----- Routes ----- */

  async function handle(req, res, parts) {
    if (parts[1] !== "api") return false;
    const method = req.method;
    const [, , a, b, c, d, e] = parts;

    /* ===== Resource file: /api/learning/resources/:id/file — admin, or a student who can open the video ===== */
    if (a === "learning" && b === "resources" && isId(c) && d === "file" && parts.length === 6 && (method === "GET" || method === "HEAD")) {
      const resource = await resources.findOne({ id: c });
      if (!resource || resource.source !== "file" || !resource.file) return send(res, 404, { error: "Not found" }), true;
      if (!isAdmin(req) && !(await learning.studentVideo(req, res, resource.video_id))) return true;
      const download = new URL(req.url, "http://localhost").searchParams.get("download") === "1";
      return await serveResourceFile(req, res, resource, download), true;
    }

    /* ===== Student ===== */
    if (a === "student" && b === "learning") {
      // GET /api/student/learning/videos/:id/resources
      if (c === "videos" && isId(d) && e === "resources" && parts.length === 7 && method === "GET") {
        const access = await learning.studentVideo(req, res, d);
        if (!access) return true;
        const list = await resources.find({ video_id: d }).sort({ order: 1, created_at: 1 }).toArray();
        return send(res, 200, list.filter(available).map(r => resourceView(r))), true;
      }

      // GET /api/student/learning/videos/:id/comments?sort=newest|top&offset=&limit= — top-level, paginated
      if (c === "videos" && isId(d) && e === "comments" && parts.length === 7 && method === "GET") {
        const access = await learning.studentVideo(req, res, d);
        if (!access) return true;
        const { q, offset, limit } = page(req.url);
        const sort = q.get("sort") === "top" ? { like_count: -1, created_at: -1 } : { created_at: -1, id: -1 };
        const filter = { video_id: d, parent_id: null, status: { $in: ["visible", "deleted"] } };
        const [list, total, threads] = await Promise.all([
          comments.find(filter).sort(sort).skip(offset).limit(limit).toArray(),
          comments.countDocuments({ video_id: d, status: "visible" }),
          comments.countDocuments(filter),
        ]);
        return send(res, 200, {
          total, enabled: access.video.comments_enabled !== false,
          items: await commentViews(list, access.student.studentId),
          next_offset: offset + list.length < threads ? offset + list.length : null,
        }), true;
      }

      // POST /api/student/learning/videos/:id/comments { body, parent_id? }
      if (c === "videos" && isId(d) && e === "comments" && parts.length === 7 && method === "POST") {
        const access = await learning.studentVideo(req, res, d);
        if (!access) return true;
        const { student, video } = access;
        if (video.comments_enabled === false) return send(res, 403, { error: "Comments are turned off for this video." }), true;
        const body = await readBody(req);
        const text = isObject(body) ? str(body.body, COMMENT_MAX + 1) : "";
        if (!text) return send(res, 400, { error: "Write a comment first." }), true;
        if (text.length > COMMENT_MAX) return send(res, 400, { error: `Comments can be up to ${COMMENT_MAX} characters.` }), true;
        let parentId = null;
        if (body.parent_id != null) {
          const parent = isId(body.parent_id) ? await comments.findOne({ id: body.parent_id, video_id: d }) : null;
          if (!parent || parent.status !== "visible") return send(res, 404, { error: "That comment is no longer available." }), true;
          parentId = parent.parent_id ?? parent.id; // replying to a reply joins the same thread
        }
        const recent = await comments.countDocuments({ studentId: student.studentId, created_at: { $gt: new Date(Date.now() - 60_000).toISOString() } });
        if (recent >= COMMENTS_PER_MINUTE) return send(res, 429, { error: "You're commenting very quickly. Please wait a minute." }), true;
        const now = new Date().toISOString();
        const doc = {
          id: newId(), video_id: d, course_id: video.course_id, parent_id: parentId, studentId: student.studentId,
          body: text, status: "visible", like_count: 0, reply_count: 0, report_count: 0, edited_at: null, created_at: now, updated_at: now,
        };
        await comments.insertOne(doc);
        if (parentId) await comments.updateOne({ id: parentId }, { $inc: { reply_count: 1 } });
        return send(res, 201, (await commentViews([doc], student.studentId))[0]), true;
      }

      if (c !== "comments" || !isId(d)) return false;

      // GET /api/student/learning/comments/:id/replies?offset=&limit= — oldest first
      if (e === "replies" && parts.length === 7 && method === "GET") {
        const found = await studentComment(req, res, d);
        if (!found) return true;
        const { offset, limit } = page(req.url);
        const filter = { parent_id: d, status: "visible" };
        const [list, total] = await Promise.all([
          comments.find(filter).sort({ created_at: 1, id: 1 }).skip(offset).limit(limit).toArray(),
          comments.countDocuments(filter),
        ]);
        return send(res, 200, { total, items: await commentViews(list, found.student.studentId), next_offset: offset + list.length < total ? offset + list.length : null }), true;
      }

      // PUT /api/student/learning/comments/:id { body } — own comments only
      if (parts.length === 6 && method === "PUT") {
        const found = await studentComment(req, res, d);
        if (!found) return true;
        const { student, comment } = found;
        if (comment.studentId !== student.studentId || comment.status !== "visible") return send(res, 403, { error: "You can only edit your own comments." }), true;
        const body = await readBody(req);
        const text = isObject(body) ? str(body.body, COMMENT_MAX + 1) : "";
        if (!text) return send(res, 400, { error: "A comment can't be empty." }), true;
        if (text.length > COMMENT_MAX) return send(res, 400, { error: `Comments can be up to ${COMMENT_MAX} characters.` }), true;
        const now = new Date().toISOString();
        await comments.updateOne({ id: d, studentId: student.studentId }, { $set: { body: text, edited_at: now, updated_at: now } });
        return send(res, 200, (await commentViews([{ ...comment, body: text, edited_at: now }], student.studentId))[0]), true;
      }

      // DELETE /api/student/learning/comments/:id — own comments only
      if (parts.length === 6 && method === "DELETE") {
        const found = await studentComment(req, res, d);
        if (!found) return true;
        const { student, comment } = found;
        if (comment.studentId !== student.studentId || comment.status !== "visible") return send(res, 403, { error: "You can only delete your own comments." }), true;
        if (!comment.parent_id && await comments.countDocuments({ parent_id: d, status: "visible" })) {
          // Keep the thread: the text and author go, the replies stay.
          await comments.updateOne({ id: d }, { $set: { status: "deleted", body: "", deleted_at: new Date().toISOString(), deleted_by: "author" } });
          await Promise.all([likes.deleteMany({ comment_id: d }), reports.updateMany({ comment_id: d, status: "open" }, { $set: { status: "resolved", resolution: "deleted_by_author" } })]);
          return send(res, 200, { deleted: true, kept_thread: true }), true;
        }
        await purge(comment);
        return send(res, 200, { deleted: true, kept_thread: false }), true;
      }

      // POST|DELETE /api/student/learning/comments/:id/like — idempotent; the unique index blocks duplicates
      if (e === "like" && parts.length === 7 && (method === "POST" || method === "DELETE")) {
        const found = await studentComment(req, res, d);
        if (!found) return true;
        const { student, comment } = found;
        if (comment.status !== "visible") return send(res, 409, { error: "This comment can't be liked." }), true;
        if (method === "POST") {
          try {
            await likes.insertOne({ comment_id: d, studentId: student.studentId, created_at: new Date().toISOString() });
            await comments.updateOne({ id: d }, { $inc: { like_count: 1 } });
          } catch (error) {
            if (error?.code !== 11000) throw error; // already liked: nothing changes
          }
        } else {
          const gone = await likes.deleteOne({ comment_id: d, studentId: student.studentId });
          if (gone.deletedCount) await comments.updateOne({ id: d }, { $inc: { like_count: -1 } });
        }
        const fresh = await comments.findOne({ id: d }, { projection: { like_count: 1 } });
        return send(res, 200, { liked: method === "POST", like_count: Math.max(0, fresh?.like_count ?? 0) }), true;
      }

      // POST /api/student/learning/comments/:id/report { reason, details }
      if (e === "report" && parts.length === 7 && method === "POST") {
        const found = await studentComment(req, res, d);
        if (!found) return true;
        const { student, comment } = found;
        if (comment.status !== "visible") return send(res, 409, { error: "This comment can't be reported." }), true;
        if (comment.studentId === student.studentId) return send(res, 400, { error: "You can't report your own comment." }), true;
        const body = await readBody(req);
        const reason = isObject(body) && REPORT_REASONS.includes(body.reason) ? body.reason : null;
        if (!reason) return send(res, 400, { error: "Choose a reason for the report." }), true;
        try {
          await reports.insertOne({
            id: newId(), comment_id: d, video_id: comment.video_id, course_id: comment.course_id, studentId: student.studentId,
            reason, details: str(body.details, 500), status: "open", created_at: new Date().toISOString(),
          });
          await comments.updateOne({ id: d }, { $inc: { report_count: 1 }, $set: { last_reported_at: new Date().toISOString() } });
        } catch (error) {
          if (error?.code !== 11000) throw error;
          return send(res, 200, { reported: true, already_reported: true }), true;
        }
        return send(res, 201, { reported: true, already_reported: false }), true;
      }
      return false;
    }

    /* ===== Admin ===== */
    const adminResources = a === "admin" && b === "learning" && (c === "resources" || (c === "videos" && e === "resources"));
    const adminComments = a === "admin" && b === "video-comments";
    if (!adminResources && !adminComments) return false;
    if (!isAdmin(req)) return send(res, 401, { error: "unauthorized" }), true;

    if (adminResources && c === "videos") {
      if (!isId(d)) return false;
      const video = await videos.findOne({ id: d }, { projection: { id: 1, course_id: 1 } });
      if (!video) return send(res, 404, { error: "Video not found" }), true;
      const sub = parts[7];
      // GET /api/admin/learning/videos/:id/resources
      if (parts.length === 7 && method === "GET") {
        const list = await resources.find({ video_id: d }).sort({ order: 1, created_at: 1 }).toArray();
        return send(res, 200, list.map(r => resourceView(r, { admin: true }))), true;
      }
      // POST /api/admin/learning/videos/:id/resources — details; a file is uploaded next with /resources/:rid/file
      if (parts.length === 7 && method === "POST") {
        const body = await readBody(req);
        if (!isObject(body)) return send(res, 400, { error: "Invalid resource" }), true;
        const { value, error } = normalizeResource(body);
        if (error) return send(res, 400, { error }), true;
        if (!Number.isFinite(Number(body.order))) {
          const last = await resources.find({ video_id: d }).sort({ order: -1 }).limit(1).toArray();
          value.order = (last[0]?.order ?? 0) + 10;
        }
        const now = new Date().toISOString();
        const doc = { id: newId(), video_id: d, course_id: video.course_id, ...value, file: null, created_at: now, updated_at: now };
        await resources.insertOne(doc);
        return send(res, 201, resourceView(doc, { admin: true })), true;
      }
      // POST /api/admin/learning/videos/:id/resources/reorder { items: [id, ...] }
      if (sub === "reorder" && parts.length === 8 && method === "POST") {
        const body = await readBody(req);
        if (!isObject(body) || !Array.isArray(body.items)) return send(res, 400, { error: "Invalid order" }), true;
        const now = new Date().toISOString();
        await Promise.all(body.items.filter(isId).slice(0, 500).map((id, i) => resources.updateOne({ id, video_id: d }, { $set: { order: (i + 1) * 10, updated_at: now } })));
        return send(res, 200, { ok: true }), true;
      }
      return false;
    }

    if (adminResources) {
      if (!isId(d)) return false;
      const resource = await resources.findOne({ id: d });
      if (!resource) return send(res, 404, { error: "Resource not found" }), true;
      // PUT /api/admin/learning/resources/:id
      if (parts.length === 6 && method === "PUT") {
        const body = await readBody(req);
        if (!isObject(body)) return send(res, 400, { error: "Invalid resource" }), true;
        const { value, error } = normalizeResource(body, resource);
        if (error) return send(res, 400, { error }), true;
        // Switching to a link, or to a type the current file doesn't fit, drops the file.
        const keepFile = value.source === "file" && resource.file && RESOURCE_TYPES[value.type].ext?.includes(resource.file.ext);
        const next = { ...value, file: keepFile ? resource.file : null, updated_at: new Date().toISOString() };
        await resources.updateOne({ id: d }, { $set: next });
        if (resource.file && !keepFile) await storage.remove(resource.file.key);
        return send(res, 200, resourceView({ ...resource, ...next }, { admin: true })), true;
      }
      // DELETE /api/admin/learning/resources/:id
      if (parts.length === 6 && method === "DELETE") {
        await resources.deleteOne({ id: d });
        if (resource.file) await storage.remove(resource.file.key);
        return send(res, 204), true;
      }
      // POST /api/admin/learning/resources/:id/file — raw body; the type comes from the file name's extension
      if (e === "file" && parts.length === 7 && method === "POST") {
        const reject = (status, error) => { req.resume(); res.setHeader("Connection", "close"); return send(res, status, { error }), true; };
        if (resource.source !== "file") return reject(400, "This resource is a link. Change it to a file upload first.");
        let name = "";
        try { name = str(decodeURIComponent(String(req.headers["x-file-name"] ?? "")), 200); } catch { /* bad encoding */ }
        const ext = path.extname(name).slice(1).toLowerCase();
        const allowed = RESOURCE_TYPES[resource.type].ext;
        if (!ext || !allowed.includes(ext)) return reject(415, `For a ${RESOURCE_TYPES[resource.type].label} resource, upload a ${allowed.map(x => `.${x}`).join(", ")} file.`);
        const mime = EXT_MIME[ext];
        const key = `resources/${newId()}`;
        try {
          const saved = await storage.put(req, key, { mime, maxBytes: RESOURCE_MAX_BYTES(), declaredBytes: Number(req.headers["content-length"]) || 0 });
          const meta = { key, size: saved.size, mime, ext, original_name: name, uploaded_at: new Date().toISOString() };
          await resources.updateOne({ id: d }, { $set: { file: meta, updated_at: meta.uploaded_at } });
          if (resource.file?.key) await storage.remove(resource.file.key);
          return send(res, 200, resourceView({ ...resource, file: meta }, { admin: true })), true;
        } catch (error) {
          if (error instanceof StorageError) return reject(error.status, error.message);
          throw error;
        }
      }
      return false;
    }

    /* ----- Moderation: /api/admin/video-comments ----- */

    // GET /api/admin/video-comments?course_id=&video_id=&status=all|visible|hidden|deleted|reported&q=&offset=&limit=
    if (parts.length === 4 && method === "GET") {
      const { q, offset, limit } = page(req.url);
      const filter = {};
      if (isId(q.get("course_id"))) filter.course_id = q.get("course_id");
      if (isId(q.get("video_id"))) filter.video_id = q.get("video_id");
      const status = q.get("status") || "all";
      if (["visible", "hidden", "deleted"].includes(status)) filter.status = status;
      if (status === "reported") filter.report_count = { $gt: 0 };
      const text = str(q.get("q"), 100);
      if (text) filter.body = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
      const scope = { ...(filter.course_id ? { course_id: filter.course_id } : {}), ...(filter.video_id ? { video_id: filter.video_id } : {}) };
      const [list, total, reported, hidden] = await Promise.all([
        comments.find(filter).sort(status === "reported" ? { report_count: -1, last_reported_at: -1 } : { created_at: -1 }).skip(offset).limit(limit).toArray(),
        comments.countDocuments(filter),
        comments.countDocuments({ ...scope, report_count: { $gt: 0 } }),
        comments.countDocuments({ ...scope, status: "hidden" }),
      ]);
      const ids = list.map(x => x.id);
      const [people, vids, courses, parents, open] = await Promise.all([
        collections.students.find({ studentId: { $in: [...new Set(list.map(x => x.studentId))] } }, { projection: { studentId: 1, name: 1, email: 1 } }).toArray(),
        videos.find({ id: { $in: [...new Set(list.map(x => x.video_id))] } }, { projection: { id: 1, title: 1, week: 1, module: 1 } }).toArray(),
        collections.courses.find({ id: { $in: [...new Set(list.map(x => x.course_id))] } }, { projection: { id: 1, title: 1 } }).toArray(),
        comments.find({ id: { $in: [...new Set(list.map(x => x.parent_id).filter(Boolean))] } }, { projection: { id: 1, body: 1, status: 1 } }).toArray(),
        ids.length ? reports.find({ comment_id: { $in: ids }, status: "open" }).sort({ created_at: -1 }).toArray() : [],
      ]);
      const reporters = await collections.students.find({ studentId: { $in: [...new Set(open.map(r => r.studentId))] } }, { projection: { studentId: 1, name: 1 } }).toArray();
      const by = (rows, key) => new Map(rows.map(x => [x[key], x]));
      const sMap = by([...people, ...reporters], "studentId"), vMap = by(vids, "id"), cMap = by(courses, "id"), pMap = by(parents, "id");
      return send(res, 200, {
        total, counts: { reported, hidden },
        next_offset: offset + list.length < total ? offset + list.length : null,
        items: list.map(x => ({
          id: x.id, body: x.body, status: x.status, parent_id: x.parent_id,
          parent_excerpt: x.parent_id ? (pMap.get(x.parent_id)?.status === "deleted" ? "(deleted comment)" : str(pMap.get(x.parent_id)?.body ?? "", 140)) : null,
          like_count: x.like_count ?? 0, reply_count: x.reply_count ?? 0, report_count: x.report_count ?? 0,
          created_at: x.created_at, edited_at: x.edited_at ?? null, hidden_at: x.hidden_at ?? null, hidden_reason: x.hidden_reason ?? "",
          author: { studentId: x.studentId, name: sMap.get(x.studentId)?.name ?? "Former student", email: sMap.get(x.studentId)?.email ?? "" },
          video: { id: x.video_id, title: vMap.get(x.video_id)?.title ?? "(deleted video)", week: vMap.get(x.video_id)?.week ?? null, module: vMap.get(x.video_id)?.module ?? "" },
          course: { id: x.course_id, title: cMap.get(x.course_id)?.title ?? "" },
          reports: open.filter(r => r.comment_id === x.id).map(r => ({ id: r.id, reason: r.reason, details: r.details, by: sMap.get(r.studentId)?.name ?? "Student", created_at: r.created_at })),
        })),
      }), true;
    }

    if (!isId(c)) return false;
    const comment = await comments.findOne({ id: c });
    if (!comment) return send(res, 404, { error: "Comment not found" }), true;

    // PATCH /api/admin/video-comments/:id { action: hide|restore|dismiss_reports, reason? }
    if (parts.length === 5 && method === "PATCH") {
      const body = await readBody(req);
      const action = isObject(body) ? body.action : null;
      const now = new Date().toISOString();
      const closeReports = resolution => Promise.all([
        reports.updateMany({ comment_id: c, status: "open" }, { $set: { status: resolution === "dismissed" ? "dismissed" : "resolved", resolution, resolved_at: now } }),
        comments.updateOne({ id: c }, { $set: { report_count: 0 } }),
      ]);
      if (action === "hide") {
        if (comment.status !== "visible") return send(res, 409, { error: "Only a visible comment can be hidden." }), true;
        await comments.updateOne({ id: c }, { $set: { status: "hidden", hidden_at: now, hidden_reason: str(body.reason, 300), updated_at: now } });
        if (comment.parent_id) await comments.updateOne({ id: comment.parent_id }, { $inc: { reply_count: -1 } });
        await closeReports("hidden");
      } else if (action === "restore") {
        if (comment.status !== "hidden") return send(res, 409, { error: "Only a hidden comment can be restored." }), true;
        await comments.updateOne({ id: c }, { $set: { status: "visible", updated_at: now }, $unset: { hidden_at: "", hidden_reason: "" } });
        if (comment.parent_id) await comments.updateOne({ id: comment.parent_id }, { $inc: { reply_count: 1 } });
      } else if (action === "dismiss_reports") {
        await closeReports("dismissed");
      } else {
        return send(res, 400, { error: "Unknown action" }), true;
      }
      const fresh = await comments.findOne({ id: c }, { projection: { _id: 0, id: 1, status: 1, report_count: 1, hidden_reason: 1 } });
      return send(res, 200, fresh), true;
    }

    // DELETE /api/admin/video-comments/:id — removes the comment, its replies, likes and reports
    if (parts.length === 5 && method === "DELETE") {
      await purge(comment);
      return send(res, 204), true;
    }
    return false;
  }

  return { setup, handle, removeForVideo };
}
