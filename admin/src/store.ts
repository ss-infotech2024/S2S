// Frontend-only data layer: everything lives in this browser's localStorage.
// To use a real backend later, replace listRows / saveRow / deleteRow; nothing else changes.
import seed from "./seed.json";
import { resources } from "./resources";

export type Row = Record<string, any>;
const key = (t: string) => `ssc-admin:v2:${t}`;
const write = (t: string, rows: Row[]) => localStorage.setItem(key(t), JSON.stringify(rows));

// Seed rows may carry `_ago` (days since created), `_start_in` (days until start_date) and `_follow_in` (days until follow_up) so demo data stays fresh.
const day = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function fromSeed(r: Row): Row {
  const { _ago, _start_in, _follow_in, ...rest } = r;
  const now = Date.now();
  const row: Row = { ...rest, id: rest.id ?? crypto.randomUUID(), created_at: new Date(now - (Number(_ago) || 0) * 864e5).toISOString() };
  if (_start_in !== undefined) row.start_date = day(now + Number(_start_in) * 864e5);
  if (_follow_in !== undefined) row.follow_up = day(now + Number(_follow_in) * 864e5);
  return row;
}

function read(table: string): Row[] {
  try {
    const raw = localStorage.getItem(key(table));
    if (raw) return JSON.parse(raw);
  } catch { /* fall through to seed */ }
  const rows = ((seed as Record<string, Row[]>)[table] ?? []).map(fromSeed);
  write(table, rows);
  return rows;
}

async function localList(table: string): Promise<Row[]> {
  return read(table).sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
}
async function localSave(table: string, row: Row): Promise<void> {
  const rows = read(table);
  if (!row.id) return write(table, [{ ...row, id: crypto.randomUUID(), created_at: new Date().toISOString() }, ...rows]);
  if (!rows.some((r) => r.id === row.id)) throw new Error("This item no longer exists (it may have been deleted elsewhere). Reload the page.");
  write(table, rows.map((r) => (r.id === row.id ? { ...r, ...row, id: r.id, created_at: r.created_at } : r)));
}
async function localDelete(table: string, id: string): Promise<void> {
  write(table, read(table).filter((r) => r.id !== id));
}
async function localDeleteMany(table: string, ids: string[]): Promise<void> {
  const gone = new Set(ids);
  write(table, read(table).filter((r) => !gone.has(r.id)));
}
export function download(name: string, text: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
export const exportAll = (tables: string[]) =>
  download("ssc-admin-backup.json", JSON.stringify(Object.fromEntries(tables.map((t) => [t, read(t)])), null, 2), "application/json");
export const resetAll = (tables: string[]) => tables.forEach((t) => localStorage.removeItem(key(t)));
export const readSync = read;
export function importAll(data: Record<string, unknown>, tables: string[]) {
  tables.forEach((t) => { if (Array.isArray(data[t])) write(t, data[t] as Row[]); });
}

// If VITE_API_URL is set, data lives on the shared server (so the website sees changes); otherwise in this browser.
const API = import.meta.env.VITE_API_URL as string | undefined;
console.log("Backend API URL:", API);

async function call(path: string, init: RequestInit = {}) {
  if (!API) {
    throw new Error("Backend API is not configured. Check VITE_API_URL in .env");
  }

  // Signed in through /api/admin-auth/login: the session is an HttpOnly cookie, so no secret lives in this bundle.
  const r = await fetch(`${API.replace(/\/$/, "")}/api/${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  if (r.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
  if (!r.ok) {
    const msg = await r.json().then((b) => b?.error).catch(() => "");
    throw new Error(msg || `API ${r.status}`);
  }

  return r.status === 204 ? null : r.json();
}

/** Fired when the server says the admin session has ended, so the app can show the sign-in screen. */
export const SIGNED_OUT = "ssc-admin:signed-out";
export const usesServerLogin = Boolean(API);
export const adminLogin = (id: string, password: string): Promise<{ ok: true }> =>
  call("admin-auth/login", { method: "POST", body: JSON.stringify({ id, password }) });
export const adminSession = async (): Promise<boolean> => {
  if (!API) return false;
  const r = await fetch(`${API.replace(/\/$/, "")}/api/admin-auth/me`, { credentials: "include" }).catch(() => null);
  return Boolean(r?.ok);
};
export const adminLogout = async () => {
  if (API) await call("admin-auth/logout", { method: "POST" }).catch(() => undefined);
};

export const listRows = (t: string): Promise<Row[]> => (API ? call(t) : localList(t));
export const saveRow = async (t: string, row: Row): Promise<void> => {
  if (!API) return localSave(t, row);
  await call(row.id ? `${t}/${row.id}` : t, { method: row.id ? "PUT" : "POST", body: JSON.stringify(row) });
};


export const approveEnrollment = async (enrollmentId: string) => {
  if (!API) {
    throw new Error("Backend API is not configured.");
  }

  return call(`enrollments/${encodeURIComponent(enrollmentId)}/approve`, {
    method: "POST",
  });
};


export const retryHrNotification = async (enrollmentId: string) => {
  if (!API) throw new Error("Backend API is not configured.");
  return call(`enrollments/${encodeURIComponent(enrollmentId)}/notify-hr`, { method: "POST" });
};

export const resendStudentSetup = async (studentId: string) => {
  if (!API) throw new Error("Backend API is not configured.");
  return call(`students/${encodeURIComponent(studentId)}/resend-setup`, {
    method: "POST",
  });
};


/* ---------- LMS (backend only) ---------- */
const needApi = () => { if (!API) throw new Error("Backend API is not configured."); };
const readBase64 = (file: File) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ""));
  r.onerror = () => no(new Error("Could not read the file"));
  r.readAsDataURL(file);
});

/** Uploads a lesson resource to the backend's file storage. */
export const uploadLessonFile = async (file: File): Promise<{ id: string; name: string; size: number }> => {
  needApi();
  return call("admin/files", { method: "POST", body: JSON.stringify({ file: { name: file.name, data: await readBase64(file) } }) });
};

/** Opens an uploaded file (lesson resource or submission) — needs the admin session, so it is fetched as a blob. */
export const openAdminFile = async (id: string, name = "file") => {
  needApi();
  const r = await fetch(`${API!.replace(/\/$/, "")}/api/admin/files/${encodeURIComponent(id)}`, { credentials: "include" });
  if (r.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
  if (!r.ok) throw new Error(r.status === 404 ? "File not found" : `API ${r.status}`);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

export const listSubmissions = async (q: { assignment_id?: string; course_id?: string }): Promise<Row[]> => {
  needApi();
  return call(`admin/submissions?${new URLSearchParams(q as Record<string, string>)}`);
};
export const evaluateSubmission = async (id: string, body: { marks: number; feedback: string; release: boolean }) => {
  needApi();
  return call(`assignment_submissions/${encodeURIComponent(id)}/evaluate`, { method: "POST", body: JSON.stringify(body) });
};
// Task-based courses (daily tasks, weekly assignments, projects)
export type TaskReviewAction = "start_review" | "approve" | "request_changes" | "reject";
export const listTaskSubmissions = async (q: { course_id?: string; status?: string; studentId?: string }): Promise<Row[]> => {
  needApi();
  const params = Object.fromEntries(Object.entries(q).filter(([, v]) => v)) as Record<string, string>;
  return call(`admin/task-submissions?${new URLSearchParams(params)}`);
};
export const reviewTaskSubmission = async (id: string, body: { action: TaskReviewAction; feedback?: string; judgements?: Record<string, string> }): Promise<Row> => {
  needApi();
  return call(`admin/task-submissions/${encodeURIComponent(id)}/review`, { method: "POST", body: JSON.stringify(body) });
};
const qs = (q: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])));

// Peer review, points, reviewer trust and LMS settings
export const getLmsSettings = async (): Promise<{ settings: Row; providers: { cloudinary: boolean; imagekit: boolean } }> => { needApi(); return call("admin/lms-settings"); };
export const saveLmsSettings = async (settings: Row): Promise<{ settings: Row; providers: { cloudinary: boolean; imagekit: boolean } }> => {
  needApi();
  return call("admin/lms-settings", { method: "PUT", body: JSON.stringify(settings) });
};
export const getWeeklyVerification = async (courseId: string, week?: number): Promise<Row> => { needApi(); return call(`admin/weekly-verification?${qs({ course_id: courseId, week })}`); };
export const bulkApprove = async (ids: string[], feedback = ""): Promise<{ approved: string[]; skipped: { id: string; reason: string }[] }> => {
  needApi();
  return call("admin/task-submissions/bulk-approve", { method: "POST", body: JSON.stringify({ ids, feedback }) });
};
export const listPeerAssignments = async (q: { course_id?: string; status?: string; page?: number; limit?: number }): Promise<{ total: number; page: number; limit: number; items: Row[] }> => {
  needApi();
  return call(`admin/peer-reviews?${qs(q)}`);
};
export const listReviewers = async (courseId?: string): Promise<Row[]> => { needApi(); return call(`admin/reviewers?${qs({ course_id: courseId })}`); };
export const reviewerAction = async (studentId: string, body: { action: "suspend" | "restore" | "flag" | "unflag" | "penalty"; reason?: string; points?: number }): Promise<Row> => {
  needApi();
  return call(`admin/reviewers/${encodeURIComponent(studentId)}/action`, { method: "POST", body: JSON.stringify(body) });
};
export const listAuditLogs = async (q: { studentId?: string; submission_id?: string; page?: number; limit?: number }): Promise<{ total: number; page: number; limit: number; items: Row[] }> => {
  needApi();
  return call(`admin/audit-logs?${qs(q)}`);
};
export const getPointsBoard = async (courseId?: string): Promise<Row[]> => { needApi(); return call(`admin/points?${qs({ course_id: courseId })}`); };
export const getPointTransactions = async (studentId: string, page = 1): Promise<{ total: number; items: Row[] }> => {
  needApi();
  return call(`admin/points/transactions?${qs({ studentId, page, limit: 20 })}`);
};
export const adjustPoints = async (body: { studentId: string; points: number; reason: string; course_id?: string }) => {
  needApi();
  return call("admin/points/adjust", { method: "POST", body: JSON.stringify(body) });
};
/** Moves a student between the original 8-week plan and the full 6-month plan of a course. */
export const setTaskPlan = async (studentId: string, courseId: string, plan: "8-week" | "6-month") => {
  needApi();
  return call(`admin/students/${encodeURIComponent(studentId)}/task-plan`, { method: "POST", body: JSON.stringify({ course_id: courseId, plan }) });
};
export const getTaskProgress = async (courseId: string): Promise<{ total_tasks: number; students: Row[] }> => {
  needApi();
  return call(`admin/task-progress?course_id=${encodeURIComponent(courseId)}`);
};
export const approveCertificate = async (id: string) => {
  needApi();
  return call(`certificates/${encodeURIComponent(id)}/approve`, { method: "POST" });
};
/** Records payment verification for an approved enrollment and opens the course for the student. */
export const grantCourseAccess = async (enrollmentId: string, payment_reference: string) => {
  needApi();
  return call(`enrollments/${encodeURIComponent(enrollmentId)}/grant-access`, { method: "POST", body: JSON.stringify({ payment_reference }) });
};

// Student login accounts (the `students` collection) — separate from the enrollment leads in "Students / Users".
export const listStudentAccounts = async (): Promise<Row[]> => {
  if (!API) throw new Error("Backend API is not configured.");
  return call("students");
};

export const assignStudentCourses = async (studentId: string, courseIds: string[]): Promise<Row> => {
  if (!API) throw new Error("Backend API is not configured.");
  return call(`students/${encodeURIComponent(studentId)}/courses`, {
    method: "PUT",
    body: JSON.stringify({ courseIds }),
  });
};

export const deleteRow = async (t: string, id: string): Promise<void> => {
  if (!API) return localDelete(t, id);
  await call(`${t}/${id}`, { method: "DELETE" });
};
/* ---------- Learning: videos and MCQ assessments ---------- */
export type LearningItem = Row & { id: string; kind: "video" | "practice" | "final"; week: number; module: string; order: number; title: string; published: boolean };
export const apiUrl = (path: string) => `${(API ?? "").replace(/\/$/, "")}${path}`;
export const listLearning = async (courseId: string): Promise<{ items: LearningItem[] }> => { needApi(); return call(`admin/learning?${qs({ course_id: courseId })}`); };
export const saveVideo = async (v: Row): Promise<LearningItem> => {
  needApi();
  return v.id
    ? call(`admin/learning/videos/${v.id}`, { method: "PUT", body: JSON.stringify(v) })
    : call("admin/learning/videos", { method: "POST", body: JSON.stringify(v) });
};
export const deleteVideo = async (id: string) => { needApi(); return call(`admin/learning/videos/${id}`, { method: "DELETE" }); };
export const saveAssessment = async (a: Row): Promise<LearningItem> => {
  needApi();
  return a.id
    ? call(`admin/learning/assessments/${a.id}`, { method: "PUT", body: JSON.stringify(a) })
    : call("admin/learning/assessments", { method: "POST", body: JSON.stringify(a) });
};
export const deleteAssessment = async (id: string) => { needApi(); return call(`admin/learning/assessments/${id}`, { method: "DELETE" }); };
export const reorderLearning = async (courseId: string, items: string[]) => { needApi(); return call("admin/learning/reorder", { method: "POST", body: JSON.stringify({ course_id: courseId, items }) }); };
export const learningResults = async (q: { course_id?: string; assessment_id?: string }): Promise<Row[]> => { needApi(); return call(`admin/learning/results?${qs(q)}`); };
export const learningProgress = async (courseId: string): Promise<{ videos_total: number; students: Row[] }> => { needApi(); return call(`admin/learning/progress?${qs({ course_id: courseId })}`); };

/**
 * Streams a file to the API (raw body, not base64) with upload progress.
 * Resolves with the server's JSON; rejects with the server's message.
 */
function rawUpload<T>(path: string, file: File, onProgress: (pct: number) => void): { promise: Promise<T>; abort: () => void } {
  needApi();
  const xhr = new XMLHttpRequest();
  const promise = new Promise<T>((resolve, reject) => {
    xhr.open("POST", apiUrl(path));
    xhr.withCredentials = true;
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new Error("Network error — the upload was interrupted. Try again."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    xhr.onload = () => {
      let body: Row = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new Error(body.error || `Upload failed (HTTP ${xhr.status}).`));
    };
    xhr.send(file);
  });
  return { promise, abort: () => xhr.abort() };
}

/** Streams a video or thumbnail file; resolves with the updated video. */
export const uploadLearningFile = (videoId: string, kind: "file" | "thumbnail", file: File, onProgress: (pct: number) => void) =>
  rawUpload<LearningItem>(`/api/admin/learning/videos/${videoId}/${kind}`, file, onProgress);

/* ---------- Video resources ---------- */
export type ResourceType = "pdf" | "ppt" | "doc" | "excel" | "zip" | "image" | "website" | "github" | "docs" | "other";
export type VideoResource = {
  id: string; video_id: string; title: string; description: string; type: ResourceType; type_label: string;
  source: "file" | "link"; order: number; url: string | null; pending?: boolean; preview: "pdf" | "image" | null;
  file: { name: string; size: number; ext: string; mime: string; uploaded_at: string } | null; file_url: string | null;
};
/** Mirrors RESOURCE_TYPES in backend/server/videoCommunity.js. `ext` null = link only. */
export const RESOURCE_TYPES: { value: ResourceType; label: string; ext: string[] | null }[] = [
  { value: "pdf", label: "PDF", ext: ["pdf"] },
  { value: "ppt", label: "Presentation (PPT / PPTX)", ext: ["ppt", "pptx"] },
  { value: "doc", label: "Word document (DOC / DOCX)", ext: ["doc", "docx"] },
  { value: "excel", label: "Spreadsheet (XLS / XLSX / CSV)", ext: ["xls", "xlsx", "csv"] },
  { value: "zip", label: "ZIP archive", ext: ["zip"] },
  { value: "image", label: "Image (JPG / PNG / WebP)", ext: ["jpg", "jpeg", "png", "webp"] },
  { value: "website", label: "Website link", ext: null },
  { value: "github", label: "GitHub repository", ext: null },
  { value: "docs", label: "Documentation link", ext: null },
  { value: "other", label: "Other material", ext: ["pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "csv", "txt", "zip", "png", "jpg", "jpeg", "webp"] },
];
export const listVideoResources = async (videoId: string): Promise<VideoResource[]> => { needApi(); return call(`admin/learning/videos/${videoId}/resources`); };
export const saveVideoResource = async (videoId: string, r: Row): Promise<VideoResource> => {
  needApi();
  return r.id
    ? call(`admin/learning/resources/${r.id}`, { method: "PUT", body: JSON.stringify(r) })
    : call(`admin/learning/videos/${videoId}/resources`, { method: "POST", body: JSON.stringify(r) });
};
export const deleteVideoResource = async (id: string) => { needApi(); return call(`admin/learning/resources/${id}`, { method: "DELETE" }); };
export const reorderVideoResources = async (videoId: string, items: string[]) => {
  needApi();
  return call(`admin/learning/videos/${videoId}/resources/reorder`, { method: "POST", body: JSON.stringify({ items }) });
};
export const uploadResourceFile = (resourceId: string, file: File, onProgress: (pct: number) => void) =>
  rawUpload<VideoResource>(`/api/admin/learning/resources/${resourceId}/file`, file, onProgress);
/** Opens an uploaded resource (admin session cookie) in a new tab, or downloads it. */
export const openResourceFile = async (r: VideoResource, download = false) => {
  needApi();
  const res = await fetch(apiUrl(`${r.file_url}&download=${download ? 1 : 0}`), { credentials: "include" });
  if (res.status === 401) window.dispatchEvent(new Event(SIGNED_OUT));
  if (!res.ok) throw new Error(res.status === 404 ? "File not found" : `API ${res.status}`);
  const href = URL.createObjectURL(await res.blob());
  if (download || !r.preview) {
    const a = document.createElement("a");
    a.href = href;
    a.download = r.file?.name || r.title;
    a.click();
  } else window.open(href, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(href), 60000);
};

/* ---------- Video comment moderation ---------- */
export type CommentStatus = "visible" | "hidden" | "deleted";
export type ModeratedComment = {
  id: string; body: string; status: CommentStatus; parent_id: string | null; parent_excerpt: string | null;
  like_count: number; reply_count: number; report_count: number; created_at: string; edited_at: string | null; hidden_reason: string;
  author: { studentId: string; name: string; email: string };
  video: { id: string; title: string; week: number | null; module: string };
  course: { id: string; title: string };
  reports: { id: string; reason: string; details: string; by: string; created_at: string }[];
};
export const listVideoComments = async (q: { course_id?: string; video_id?: string; status?: string; q?: string; offset?: number; limit?: number }):
  Promise<{ total: number; counts: { reported: number; hidden: number }; next_offset: number | null; items: ModeratedComment[] }> => {
  needApi();
  return call(`admin/video-comments?${qs(q)}`);
};
export const moderateComment = async (id: string, action: "hide" | "restore" | "dismiss_reports", reason = "") => {
  needApi();
  return call(`admin/video-comments/${id}`, { method: "PATCH", body: JSON.stringify({ action, reason }) });
};
export const deleteVideoComment = async (id: string) => { needApi(); return call(`admin/video-comments/${id}`, { method: "DELETE" }); };

/** A course's tasks without their long English/Hinglish explanations (open one with getRow for the full task). */
export const listCourseTasks = async (courseId: string): Promise<Row[]> => {
  if (!API) return read("course_tasks").filter((t) => t.course_id === courseId);
  return call(`course_tasks?${qs({ course_id: courseId, fields: "summary" })}`);
};
export const getRow = async (t: string, id: string): Promise<Row | null> =>
  API ? call(`${t}/${id}`).catch(() => null) : (read(t).find((r) => r.id === id) ?? null);
export const deleteMany = async (t: string, ids: string[]): Promise<void> => {
  if (!API) return localDeleteMany(t, ids);
  for (const id of ids) await call(`${t}/${id}`, { method: "DELETE" });
};

/* ---------- Relationships ----------
   Screens link to each other by name (a batch stores its course's title, a gallery photo its college's name…).
   These helpers read those links from resources.ts so renames follow through and deletes can warn. */
export type RefLink = { table: string; name: string; field: string; refKey: string };
export function refsTo(table: string): RefLink[] {
  const out: RefLink[] = [];
  for (const r of Object.values(resources))
    for (const f of r.fields)
      if (f.type === "ref" && f.refTable === table) out.push({ table: r.table, name: r.table.replace(/_/g, " "), field: f.key, refKey: f.refKey! });
  return out;
}
/** Rows in other tables that point at `row`, grouped by table. Empty array = safe to delete. */
export async function usageOf(table: string, row: Row): Promise<(RefLink & { count: number })[]> {
  const hits: (RefLink & { count: number })[] = [];
  for (const l of refsTo(table)) {
    const val = row[l.refKey];
    if (!val) continue;
    const count = (await listRows(l.table)).filter((x) => x[l.field] === val).length;
    if (count) hits.push({ ...l, count });
  }
  return hits;
}
export const describeUsage = (hits: { name: string; count: number }[]) => hits.map((h) => `${h.count} in ${h.name}`).join(", ");
/** After renaming `oldRow` -> `newRow`, repoint every row that referenced the old name. */
export async function cascadeRename(table: string, oldRow: Row, newRow: Row): Promise<void> {
  for (const l of refsTo(table)) {
    const from = oldRow[l.refKey], to = newRow[l.refKey];
    if (!from || from === to) continue;
    for (const x of (await listRows(l.table)).filter((x) => x[l.field] === from)) await saveRow(l.table, { ...x, [l.field]: to });
  }
}
/** Returns a message if `v` reuses another row's URL slug or enrollment ID, otherwise "". */
export function uniqueClash(rows: Row[], v: Row): string {
  for (const k of ["slug", "enrollment_id"]) {
    const val = String(v[k] ?? "").trim().toLowerCase();
    if (val && rows.some((r) => r.id !== v.id && String(r[k] ?? "").trim().toLowerCase() === val))
      return `Another entry already uses this ${k === "slug" ? "URL slug" : "enrollment ID"} (${v[k]}). Change it and save again.`;
  }
  return "";
}
