// Screenshot evidence, anonymous peer review, reviewer trust, points and LMS settings for task-based courses.
// Used by tasks.js. Students are always taken from the session; reviewer and author identities are only
// ever returned to admins. Upload secrets come from environment variables and are never sent to browsers.
import crypto from "node:crypto";
import { addWorkingDays } from "./workdays.js";

export const PEER_TABLES = [
  "peer_review_assignments", "peer_reviews", "student_points_transactions",
  "reviewer_reputation", "lms_settings", "task_audit_logs",
];

const str = (value, max = 5000) =>
  typeof value === "string" ? value.replace(/\u0000/g, "").trim().slice(0, max) : "";
const isId = value => typeof value === "string" && /^[A-Za-z0-9-]{1,100}$/.test(value);
const newId = () => crypto.randomUUID();
const clampInt = (v, min, max, fallback) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const pageOf = url => {
  const page = clampInt(url.searchParams.get("page"), 1, 10000, 1);
  const limit = clampInt(url.searchParams.get("limit"), 1, 200, 50);
  return { page, limit, skip: (page - 1) * limit };
};

/* ---------- Settings ---------- */

export const DEFAULT_SETTINGS = {
  screenshots: { provider: "none", max_count: 5, max_size_mb: 5, allow_github_links: true },
  points: { daily: 10, weekly: 50, project: 100, final: 200, review_correct: 5, review_incorrect: 5 },
  peer_review: { enabled: true, task_types: ["daily"], reviewers_per_submission: 2, deadline_days: 2, fallback: "course_peers" },
  trust: { warning_threshold: 70, restriction_threshold: 50, min_judged_reviews: 5, suspension_flag_incorrect: 5 },
  weekly: { require_peer_reviews: false, allow_bulk_approval: true },
  // Learning videos and MCQs (server/learning.js).
  learning: {
    video_points: 5, video_watch_percent: 90, video_mandatory: false,
    practice_points: 2, final_points_per_correct: 5,
    final_max_attempts: 3, final_gap_hours: 24, final_required_for_certificate: true,
  },
};
const PROVIDERS = ["none", "cloudinary", "imagekit"];
const FALLBACKS = ["course_peers", "wait", "admin"];
const TASK_TYPES = ["daily", "weekly", "project", "final"];

/** Merges stored settings over the defaults and clamps every value to a safe range. */
export function normalizeSettings(input = {}) {
  const s = input && typeof input === "object" ? input : {};
  const d = DEFAULT_SETTINGS;
  const sc = s.screenshots ?? {}, pt = s.points ?? {}, pr = s.peer_review ?? {}, tr = s.trust ?? {}, wk = s.weekly ?? {}, ln = s.learning ?? {};
  const restriction = clampInt(tr.restriction_threshold, 0, 100, d.trust.restriction_threshold);
  return {
    screenshots: {
      provider: PROVIDERS.includes(sc.provider) ? sc.provider : d.screenshots.provider,
      max_count: clampInt(sc.max_count, 1, 20, d.screenshots.max_count),
      max_size_mb: clampInt(sc.max_size_mb, 1, 20, d.screenshots.max_size_mb),
      allow_github_links: sc.allow_github_links !== false,
    },
    points: Object.fromEntries(Object.keys(d.points).map(k => [k, clampInt(pt[k], 0, 10000, d.points[k])])),
    peer_review: {
      enabled: pr.enabled !== false,
      task_types: Array.isArray(pr.task_types) ? pr.task_types.filter(t => TASK_TYPES.includes(t)) : d.peer_review.task_types,
      reviewers_per_submission: clampInt(pr.reviewers_per_submission, 1, 5, d.peer_review.reviewers_per_submission),
      deadline_days: clampInt(pr.deadline_days, 1, 30, d.peer_review.deadline_days),
      fallback: FALLBACKS.includes(pr.fallback) ? pr.fallback : d.peer_review.fallback,
    },
    trust: {
      warning_threshold: Math.max(restriction, clampInt(tr.warning_threshold, 0, 100, d.trust.warning_threshold)),
      restriction_threshold: restriction,
      min_judged_reviews: clampInt(tr.min_judged_reviews, 1, 100, d.trust.min_judged_reviews),
      suspension_flag_incorrect: clampInt(tr.suspension_flag_incorrect, 1, 1000, d.trust.suspension_flag_incorrect),
    },
    weekly: { require_peer_reviews: wk.require_peer_reviews === true, allow_bulk_approval: wk.allow_bulk_approval !== false },
    learning: {
      video_points: clampInt(ln.video_points, 0, 10000, d.learning.video_points),
      video_watch_percent: clampInt(ln.video_watch_percent, 10, 100, d.learning.video_watch_percent),
      video_mandatory: ln.video_mandatory === true,
      practice_points: clampInt(ln.practice_points, 0, 10000, d.learning.practice_points),
      final_points_per_correct: clampInt(ln.final_points_per_correct, 0, 10000, d.learning.final_points_per_correct),
      // The final-assessment rules are fixed by policy (3 attempts, 24 hours apart); kept here for display.
      final_max_attempts: d.learning.final_max_attempts,
      final_gap_hours: d.learning.final_gap_hours,
      final_required_for_certificate: ln.final_required_for_certificate !== false,
    },
  };
}

/** Which providers have their credentials in the server environment (secrets themselves are never returned). */
export const providerStatus = (env = process.env) => ({
  cloudinary: !!(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
  imagekit: !!(env.IMAGEKIT_PUBLIC_KEY && env.IMAGEKIT_PRIVATE_KEY && env.IMAGEKIT_URL_ENDPOINT),
});
const activeProvider = settings => {
  const p = settings.screenshots.provider;
  return p !== "none" && providerStatus()[p] ? p : "none";
};

/* ---------- Uploads (Cloudinary / ImageKit) ---------- */

const IMAGE_FORMATS = ["jpg", "jpeg", "png", "webp"];

/** Per-student folder that doesn't reveal the student ID (reviewers see screenshot URLs). */
export function uploadFolder(studentId, taskId) {
  const secret = process.env.UPLOAD_FOLDER_SECRET || process.env.ADMIN_TOKEN || "s2s-uploads";
  const tag = crypto.createHmac("sha256", secret).update(String(studentId)).digest("hex").slice(0, 16);
  return `${(process.env.UPLOAD_FOLDER || "s2s-task-screenshots").replace(/^\/+|\/+$/g, "")}/u_${tag}/${taskId}`;
}

/** Cloudinary signature: SHA-1 of the alphabetically sorted params followed by the API secret. */
export function cloudinarySignature(params, secret) {
  const toSign = Object.keys(params).sort().map(k => `${k}=${params[k]}`).join("&");
  return crypto.createHash("sha1").update(toSign + secret).digest("hex");
}

/** ImageKit client-upload authentication: HMAC-SHA1 of token + expire with the private key. */
export const imagekitSignature = (token, expire, privateKey) =>
  crypto.createHmac("sha1", privateKey).update(String(token) + String(expire)).digest("hex");

/** The platform's Cloudinary credentials from the environment. */
const platformCloudinary = () => ({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });

/** Signed upload parameters. `creds` = a student's own Cloudinary account (otherwise the platform's). */
export function uploadSignature(provider, folder, creds = null) {
  const env = process.env;
  if (provider === "cloudinary") {
    const c = creds ?? platformCloudinary();
    const params = { allowed_formats: IMAGE_FORMATS.join(","), folder, timestamp: Math.floor(Date.now() / 1000) };
    // Optional signed preset (platform account only), e.g. one with a maximum file size.
    if (!creds && env.CLOUDINARY_UPLOAD_PRESET) params.upload_preset = env.CLOUDINARY_UPLOAD_PRESET;
    return {
      provider, folder, account: creds ? "student" : "platform",
      upload_url: `https://api.cloudinary.com/v1_1/${c.cloud_name}/image/upload`,
      fields: { ...params, api_key: c.api_key, signature: cloudinarySignature(params, c.api_secret) },
    };
  }
  const token = newId();
  const expire = Math.floor(Date.now() / 1000) + 10 * 60;
  return {
    provider, folder,
    upload_url: "https://upload.imagekit.io/api/v1/files/upload",
    fields: {
      publicKey: env.IMAGEKIT_PUBLIC_KEY, token, expire, folder: `/${folder}`, useUniqueFileName: "true",
      signature: imagekitSignature(token, expire, env.IMAGEKIT_PRIVATE_KEY),
    },
  };
}

async function fetchJson(url, init = {}, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal });
    const data = await r.json().catch(() => null);
    return { status: r.status, data };
  } finally { clearTimeout(timer); }
}

class EvidenceError extends Error {}

/** Confirms with the provider (server to server) that an uploaded file exists, is an image, is small enough and is in this student's folder. */
async function verifyUpload(item, provider, folder, maxBytes, creds = null) {
  const env = process.env;
  if (provider === "cloudinary") {
    const c = creds ?? platformCloudinary();
    const publicId = str(item.public_id, 300);
    if (!publicId.startsWith(`${folder}/`)) throw new EvidenceError("An uploaded screenshot does not belong to this task.");
    const base = (env.CLOUDINARY_API_BASE || "https://api.cloudinary.com").replace(/\/$/, "");
    const auth = Buffer.from(`${c.api_key}:${c.api_secret}`).toString("base64");
    const path = publicId.split("/").map(encodeURIComponent).join("/");
    const { status, data } = await fetchJson(`${base}/v1_1/${c.cloud_name}/resources/image/upload/${path}`, { headers: { Authorization: `Basic ${auth}` } });
    if (status !== 200 || !data) throw new EvidenceError("An uploaded screenshot could not be found. Please upload it again.");
    if (!IMAGE_FORMATS.includes(String(data.format).toLowerCase())) throw new EvidenceError("Screenshots must be JPG, PNG or WebP images.");
    if (Number(data.bytes) > maxBytes) throw new EvidenceError(`Each screenshot must be under ${maxBytes / 1024 / 1024} MB.`);
    return { source: "upload", provider, account: creds ? "student" : "platform", url: data.secure_url, public_id: data.public_id, bytes: Number(data.bytes) || 0, format: data.format, width: data.width ?? null, height: data.height ?? null };
  }
  const fileId = str(item.file_id, 100);
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(fileId)) throw new EvidenceError("An uploaded screenshot is invalid.");
  const base = (env.IMAGEKIT_API_BASE || "https://api.imagekit.io").replace(/\/$/, "");
  const auth = Buffer.from(`${env.IMAGEKIT_PRIVATE_KEY}:`).toString("base64");
  const { status, data } = await fetchJson(`${base}/v1/files/${fileId}/details`, { headers: { Authorization: `Basic ${auth}` } });
  if (status !== 200 || !data) throw new EvidenceError("An uploaded screenshot could not be found. Please upload it again.");
  if (!String(data.filePath ?? "").startsWith(`/${folder}/`)) throw new EvidenceError("An uploaded screenshot does not belong to this task.");
  const ext = String(data.name ?? data.filePath).split(".").pop().toLowerCase();
  if (data.fileType !== "image" || !IMAGE_FORMATS.includes(ext)) throw new EvidenceError("Screenshots must be JPG, PNG or WebP images.");
  if (Number(data.size) > maxBytes) throw new EvidenceError(`Each screenshot must be under ${maxBytes / 1024 / 1024} MB.`);
  return { source: "upload", provider, url: data.url, file_id: data.fileId, bytes: Number(data.size) || 0, format: ext, width: data.width ?? null, height: data.height ?? null };
}

/* ---------- GitHub screenshot links ---------- */

const DEFAULT_LINK_HOSTS = [
  "github.com", "raw.githubusercontent.com", "user-images.githubusercontent.com", "private-user-images.githubusercontent.com",
  "objects.githubusercontent.com", "media.githubusercontent.com", "camo.githubusercontent.com",
];
const linkHosts = () => (process.env.SCREENSHOT_LINK_HOSTS ? process.env.SCREENSHOT_LINK_HOSTS.split(",") : DEFAULT_LINK_HOSTS)
  .map(h => h.trim().toLowerCase()).filter(Boolean);
const isLocalHost = host => host === "localhost" || host === "127.0.0.1";

/** Only GitHub hosts are fetched (prevents the server being used to probe other addresses). */
function allowedLink(raw) {
  let url;
  try { url = new URL(raw); } catch { return null; }
  const host = url.hostname.toLowerCase();
  if (!linkHosts().some(h => host === h || host.endsWith(`.${h}`))) return null;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost(host))) return null;
  return url;
}

/** github.com/owner/repo/blob/branch/file.png → raw.githubusercontent.com/owner/repo/branch/file.png */
function toRawGithub(url) {
  const m = url.hostname === "github.com" && url.pathname.match(/^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/);
  return m ? new URL(`https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`) : url;
}

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

/** Reads at most limit + 1 bytes of a response body; true when the body is larger than limit. */
async function bodyLargerThan(r, limit) {
  if (!r.body) return false;
  const reader = r.body.getReader();
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return false;
      size += value.byteLength;
      if (size > limit) return true;
    }
  } finally { reader.cancel().catch(() => {}); }
}

/**
 * Opens a screenshot link (following redirects only within the allowed hosts) and checks it is a PNG, JPEG
 * or WebP image within the size limit. Returns the stable link to store: the first URL, not the redirect
 * target, because GitHub attachment redirects point at signed URLs that expire within minutes.
 */
async function checkImageLink(raw, maxBytes) {
  let url = allowedLink(raw);
  if (!url) throw new EvidenceError(`Screenshot links must be GitHub image links: ${raw.slice(0, 80)}`);
  url = toRawGithub(url);
  const stable = url.toString();
  for (let hop = 0; hop < 4; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    let r;
    try {
      r = await fetch(url, { redirect: "manual", signal: ctrl.signal, headers: { "User-Agent": "s2s-lms" } });
    } catch {
      clearTimeout(timer);
      throw new EvidenceError(`Could not open screenshot link: ${raw.slice(0, 80)}`);
    }
    clearTimeout(timer);
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      ctrl.abort();
      const next = allowedLink(new URL(r.headers.get("location"), url).toString());
      if (!next) throw new EvidenceError(`Screenshot link redirects outside GitHub: ${raw.slice(0, 80)}`);
      url = next;
      continue;
    }
    if (r.status !== 200) { ctrl.abort(); throw new EvidenceError(`Screenshot link is not accessible (HTTP ${r.status}): ${raw.slice(0, 80)}. Is the repository public?`); }
    const type = String(r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!IMAGE_TYPES.includes(type)) { ctrl.abort(); throw new EvidenceError(`Screenshot link must be a PNG, JPG or WebP image: ${raw.slice(0, 80)}`); }
    const length = r.headers.get("content-length");
    const tooBig = length !== null ? Number(length) > maxBytes : await bodyLargerThan(r, maxBytes).catch(() => false);
    ctrl.abort();
    if (tooBig) throw new EvidenceError(`Screenshot is larger than ${maxBytes / 1024 / 1024} MB: ${raw.slice(0, 80)}`);
    return stable;
  }
  throw new EvidenceError(`Too many redirects for screenshot link: ${raw.slice(0, 80)}`);
}

/** github.com/owner/repo/tree/branch/folder → image files in that folder via the GitHub API. */
async function listGithubFolder(raw, limit) {
  let url;
  try { url = new URL(raw); } catch { throw new EvidenceError("The screenshot folder link is not a valid URL."); }
  const m = url.hostname === "github.com" && url.pathname.replace(/\/$/, "").match(/^\/([^/]+)\/([^/]+)\/tree\/([^/]+)(?:\/(.*))?$/);
  if (!m) throw new EvidenceError("Use a GitHub folder link like https://github.com/you/repo/tree/main/screenshots");
  const [, owner, repo, ref, folder = ""] = m;
  const base = (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/$/, "");
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "s2s-lms" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  let res;
  try {
    res = await fetchJson(`${base}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${folder.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`, { headers });
  } catch { throw new EvidenceError("Could not reach GitHub to read the screenshot folder. Try again."); }
  if (res.status === 404) throw new EvidenceError("The screenshot folder was not found. Is the repository public?");
  if (res.status !== 200 || !Array.isArray(res.data)) throw new EvidenceError("Could not read the screenshot folder from GitHub.");
  const images = res.data.filter(f => f.type === "file" && /\.(png|jpe?g|webp)$/i.test(f.name) && f.download_url && allowedLink(f.download_url));
  if (!images.length) throw new EvidenceError("No PNG, JPG or WebP screenshots were found in that folder.");
  return images.slice(0, limit).map(f => f.download_url);
}

const JUDGEMENTS = ["correct", "incorrect", "neutral"];
/** What a review's verdict suggests about its accuracy, given the trainer's decision. The trainer can override it. */
export function suggestJudgement(action, review) {
  const v = review.verdict;
  if (action === "approve") return v === "genuine" ? "correct" : v === "suspicious" ? "incorrect" : "neutral";
  if (action === "reject") return v === "genuine" ? "incorrect" : "correct";
  // request_changes
  if (v === "needs_improvement") return "correct";
  return v === "genuine" && review.rating >= 4 ? "incorrect" : "neutral";
}

/* ---------- Module ---------- */

export function createPeer(ctx) {
  const { collections, send, readBody, isObject, isAdmin, getSessionStudent, assignedCourseIds } = ctx;

  async function setup() {
    await Promise.all([
      collections.peer_review_assignments.createIndex({ submission_id: 1, attempt: 1 }),
      collections.peer_review_assignments.createIndex({ reviewer_id: 1, status: 1 }),
      collections.peer_review_assignments.createIndex({ submission_id: 1, attempt: 1, reviewer_id: 1 }, { unique: true }),
      collections.peer_review_assignments.createIndex({ status: 1, due_at: 1 }), // sweep()
      collections.peer_reviews.createIndex({ assignment_id: 1 }, { unique: true }),
      collections.peer_reviews.createIndex({ submission_id: 1 }),
      collections.student_points_transactions.createIndex({ key: 1 }, { unique: true }),
      collections.student_points_transactions.createIndex({ studentId: 1, created_at: -1 }),
      collections.student_points_transactions.createIndex({ course_id: 1, studentId: 1 }), // leaderboards
      collections.reviewer_reputation.createIndex({ studentId: 1 }, { unique: true }),
      collections.task_audit_logs.createIndex({ at: -1 }),
      collections.task_submissions.createIndex({ status: 1, peer_review_started_at: 1 }), // sweep()
      collections.task_submissions.createIndex({ studentId: 1, course_id: 1 }),
    ]);
  }

  // Settings are read on most requests; keep them in memory and refresh on save (or after 30s,
  // in case another server instance changed them).
  let settingsCache = null;
  async function getSettings() {
    if (settingsCache && Date.now() - settingsCache.at < 30_000) return settingsCache.value;
    const value = normalizeSettings(await collections.lms_settings.findOne({ id: "lms" }));
    settingsCache = { value, at: Date.now() };
    return value;
  }

  const audit = (action, data = {}, actor = "system") =>
    collections.task_audit_logs.insertOne({ id: newId(), at: new Date().toISOString(), actor, action, ...data });

  const peerApplies = (task, settings) => settings.peer_review.enabled && settings.peer_review.task_types.includes(task.type);

  /* ----- Screenshot evidence ----- */

  /**
   * Turns the student's screenshot input into verified evidence: provider uploads are checked with the
   * provider, GitHub links are opened, a GitHub folder is expanded. Throws EvidenceError with a message.
   */
  async function resolveScreenshots(body, { studentId, task, settings, required }) {
    const max = settings.screenshots.max_count;
    const maxBytes = settings.screenshots.max_size_mb * 1024 * 1024;
    const items = Array.isArray(body.screenshots) ? body.screenshots.slice(0, max + 5) : [];
    const folderUrl = str(body.screenshot_folder_url, 500);
    const provider = activeProvider(settings);
    const folder = uploadFolder(studentId, task.id);
    const own = items.some(i => i?.source === "upload") && ctx.studentCloudinary ? await ctx.studentCloudinary(studentId) : null;
    const out = [];

    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (item.source === "upload") {
        // Verified in the student's own Cloudinary account when they have one, otherwise the platform's.
        if (own && item.provider === "cloudinary") out.push(await verifyUpload(item, "cloudinary", folder, maxBytes, own));
        else if (provider !== "none" && item.provider === provider) out.push(await verifyUpload(item, provider, folder, maxBytes));
        else throw new EvidenceError("Set up your Cloudinary account in your profile to upload screenshots.");
      } else if (item.source === "github") {
        if (!settings.screenshots.allow_github_links) throw new EvidenceError("GitHub screenshot links are turned off. Upload the screenshots instead.");
        out.push({ source: "github", provider: "github", url: await checkImageLink(str(item.url, 600), maxBytes) });
      }
    }
    if (folderUrl) {
      if (!settings.screenshots.allow_github_links) throw new EvidenceError("GitHub screenshot links are turned off. Upload the screenshots instead.");
      for (const url of await listGithubFolder(folderUrl, max)) out.push({ source: "github", provider: "github", url, folder_url: folderUrl });
    }

    const unique = [...new Map(out.map(s => [s.url, s])).values()];
    if (unique.length > max) throw new EvidenceError(`You can attach at most ${max} screenshots.`);
    if (required && !unique.length) throw new EvidenceError("Add at least one screenshot of your completed work.");
    const now = new Date().toISOString();
    return unique.map(s => ({ id: newId(), ...s, uploaded_at: now }));
  }

  /* ----- Reputation & points ----- */

  async function reputation(studentId) {
    return (await collections.reviewer_reputation.findOne({ studentId })) ?? {
      studentId, status: "active", reviews_completed: 0, correct: 0, incorrect: 0, neutral: 0, expired: 0,
      window_correct: 0, window_incorrect: 0, flagged_for_investigation: false, flagged_for_suspension: false,
    };
  }
  const accuracyOf = r => (r.correct + r.incorrect ? Math.round((r.correct / (r.correct + r.incorrect)) * 100) : null);
  const canReview = r => !r || r.status === "active" || r.status === "warned";
  const repView = r => ({
    status: r.status,
    accuracy: accuracyOf(r),
    reviews_completed: r.reviews_completed ?? 0,
    correct: r.correct ?? 0,
    incorrect: r.incorrect ?? 0,
    expired: r.expired ?? 0,
    credibility: r.status === "suspended" ? "Suspended" : r.status === "restricted" ? "Restricted"
      : r.status === "warned" ? "Needs care" : accuracyOf(r) === null ? "New reviewer" : "Trusted",
  });

  async function updateRep(studentId, inc, set = {}) {
    const now = new Date().toISOString();
    const defaults = {
      id: newId(), created_at: now, status: "active", flagged_for_investigation: false, flagged_for_suspension: false,
      reviews_completed: 0, correct: 0, incorrect: 0, neutral: 0, expired: 0, window_correct: 0, window_incorrect: 0,
    };
    // Defaults only for fields this update doesn't already touch (MongoDB rejects overlapping paths).
    const onInsert = Object.fromEntries(Object.entries(defaults).filter(([k]) => !(k in inc) && !(k in set)));
    await collections.reviewer_reputation.updateOne(
      { studentId },
      { $inc: inc, $set: { ...set, updated_at: now }, $setOnInsert: onInsert },
      { upsert: true }
    );
  }

  /** Points are keyed so the same event can never be counted twice. */
  async function addPoints({ studentId, course_id = null, kind, points, key, ref = null, note = "" }) {
    if (!points) return false;
    try {
      await collections.student_points_transactions.insertOne({
        id: newId(), studentId, course_id, kind, points, key, ref, note, created_at: new Date().toISOString(),
      });
      return true;
    } catch (error) {
      if (error?.code === 11000) return false;
      throw error;
    }
  }

  /** Re-checks a reviewer after a judgement: warning, temporary restriction, or a flag for admin. Never suspends. */
  async function evaluateReviewer(studentId) {
    const { trust } = await getSettings();
    const r = await reputation(studentId);
    if (r.status === "suspended") return;
    const judged = (r.window_correct ?? 0) + (r.window_incorrect ?? 0);
    const acc = judged ? ((r.window_correct ?? 0) / judged) * 100 : 100;
    const set = {};
    if (r.status !== "restricted") {
      if (judged >= trust.min_judged_reviews && acc < trust.restriction_threshold) set.status = "restricted";
      else set.status = judged >= trust.min_judged_reviews && acc < trust.warning_threshold ? "warned" : "active";
    }
    if ((r.incorrect ?? 0) >= trust.suspension_flag_incorrect && !r.flagged_for_suspension) set.flagged_for_suspension = true;
    if (!Object.keys(set).length) return;
    await updateRep(studentId, {}, set);
    if (set.status && set.status !== r.status) {
      await audit(`reviewer_${set.status}`, { studentId, details: { accuracy: Math.round(acc), judged } });
      if (set.status === "restricted") await releaseReviewer(studentId, "Reviewer restricted");
    }
    if (set.flagged_for_suspension) await audit("reviewer_flagged_for_suspension", { studentId, details: { incorrect: r.incorrect } });
  }

  /* ----- Assignment ----- */

  async function eligibleReviewers(ids, courseId) {
    if (!ids.length) return [];
    const students = await collections.students.find({ studentId: { $in: ids }, status: "active", assignedCourseIds: courseId }).toArray();
    const reps = new Map((await collections.reviewer_reputation.find({ studentId: { $in: ids } }).toArray()).map(r => [r.studentId, r]));
    return students.map(s => s.studentId).filter(id => canReview(reps.get(id)));
  }

  /** Least-used pairs and least-busy reviewers first, random among equals. */
  async function rankReviewers(ids, authorId) {
    if (!ids.length) return [];
    const rows = await collections.peer_review_assignments.find({ reviewer_id: { $in: ids } }, { projection: { reviewer_id: 1, author_id: 1, status: 1 } }).toArray();
    const score = id => ({
      pair: rows.filter(r => r.reviewer_id === id && r.author_id === authorId).length,
      open: rows.filter(r => r.reviewer_id === id && r.status === "pending").length,
      rnd: Math.random(),
    });
    return ids.map(id => ({ id, ...score(id) })).sort((a, b) => a.pair - b.pair || a.open - b.open || a.rnd - b.rnd).map(x => x.id);
  }

  async function createAssignment(sub, reviewerId, settings) {
    const now = new Date();
    try {
      await collections.peer_review_assignments.insertOne({
        id: newId(), submission_id: sub.id, task_id: sub.task_id, course_id: sub.course_id,
        author_id: sub.studentId, reviewer_id: reviewerId, attempt: sub.attempt, status: "pending",
        // The deadline counts working days, so a review given on Friday isn't due over the weekend.
        assigned_at: now.toISOString(), due_at: addWorkingDays(now, settings.peer_review.deadline_days).toISOString(),
      });
      await audit("peer_review_assigned", { studentId: reviewerId, submission_id: sub.id, course_id: sub.course_id });
      return true;
    } catch (error) {
      if (error?.code === 11000) return false;
      throw error;
    }
  }

  const currentAssignments = sub =>
    collections.peer_review_assignments.find({ submission_id: sub.id, attempt: sub.attempt, status: { $ne: "cancelled" } }).toArray();

  /** Tops a submission up to the configured number of reviewers. Returns how many reviewers it now has. */
  async function fillReviewers(sub, settings) {
    const n = settings.peer_review.reviewers_per_submission;
    const existing = await currentAssignments(sub);
    const cancelled = await collections.peer_review_assignments.find({ submission_id: sub.id, attempt: sub.attempt, status: "cancelled" }).toArray();
    const exclude = new Set([sub.studentId, ...existing.map(a => a.reviewer_id), ...cancelled.map(a => a.reviewer_id)]);
    let needed = n - existing.length;
    if (needed <= 0) return existing.length;

    // 1. Students who submitted the same task.
    const sameTask = (await collections.task_submissions.find(
      { task_id: sub.task_id, submitted_at: { $type: "string" } }, { projection: { studentId: 1 } }
    ).toArray()).map(s => s.studentId).filter(id => !exclude.has(id));
    let chosen = (await rankReviewers(await eligibleReviewers(sameTask, sub.course_id), sub.studentId)).slice(0, needed);

    // 2. Fallback: any other eligible student on the course.
    if (chosen.length < needed && settings.peer_review.fallback === "course_peers") {
      const taken = new Set([...exclude, ...chosen]);
      const peers = (await collections.students.find({ assignedCourseIds: sub.course_id, status: "active" }, { projection: { studentId: 1 } }).toArray())
        .map(s => s.studentId).filter(id => !taken.has(id));
      chosen = chosen.concat((await rankReviewers(await eligibleReviewers(peers, sub.course_id), sub.studentId)).slice(0, needed - chosen.length));
    }
    let added = 0;
    for (const id of chosen) if (await createAssignment(sub, id, settings)) added += 1;
    return existing.length + added;
  }

  /** After a student submits: assign their reviewers, give them other submissions to review, and set the status. */
  async function onSubmitted(sub, task) {
    const settings = await getSettings();
    if (!peerApplies(task, settings)) return sub;
    const n = settings.peer_review.reviewers_per_submission;
    const count = await fillReviewers(sub, settings);

    // The submitter reviews up to N others who are still waiting for reviewers on this task.
    if (canReview(await collections.reviewer_reputation.findOne({ studentId: sub.studentId }))) {
      const waiting = await collections.task_submissions.find({ task_id: sub.task_id, status: "peer_review", studentId: { $ne: sub.studentId } }).sort({ submitted_at: 1 }).toArray();
      let given = 0;
      for (const other of waiting) {
        if (given >= n) break;
        const list = await currentAssignments(other);
        if (list.length >= n || list.some(a => a.reviewer_id === sub.studentId)) continue;
        if (await createAssignment(other, sub.studentId, settings)) given += 1;
      }
    }

    const now = new Date().toISOString();
    const noReviewers = count === 0 && settings.peer_review.fallback !== "wait";
    const status = noReviewers ? "admin_review" : "peer_review";
    const note = noReviewers ? "No other students were available to review, so this goes straight to the trainer." : "";
    await collections.task_submissions.updateOne(
      { id: sub.id },
      { $set: { status, peer_review_started_at: now, peer_review_note: note }, $push: { history: { status, at: now, feedback: note } } }
    );
    return collections.task_submissions.findOne({ id: sub.id });
  }

  /** Moves a submission from peer review to the trainer once its reviews are finished (or time is up). */
  async function advance(submissionId) {
    const sub = await collections.task_submissions.findOne({ id: submissionId });
    if (!sub || sub.status !== "peer_review") return;
    const settings = await getSettings();
    const list = await currentAssignments(sub);
    if (list.some(a => a.status === "pending")) return;
    const deadlinePassed = Date.now() > addWorkingDays(sub.peer_review_started_at ?? sub.submitted_at, settings.peer_review.deadline_days).getTime();
    const enough = list.filter(a => a.status === "submitted").length >= settings.peer_review.reviewers_per_submission;
    if (!enough && !deadlinePassed && (list.length === 0 || settings.peer_review.fallback === "wait")) return;
    const now = new Date().toISOString();
    const note = enough ? "Peer reviews complete." : "Moved to the trainer: peer reviews were not completed in time.";
    await collections.task_submissions.updateOne(
      { id: sub.id, status: "peer_review" },
      { $set: { status: "admin_review", peer_review_note: note }, $push: { history: { status: "admin_review", at: now, feedback: note } } }
    );
  }

  /** Expires overdue reviews (0 points) and moves stale submissions on. Runs lazily on reads, so no scheduler is needed. */
  // The sweep is maintenance, not part of a request's answer: run it at most once a minute
  // (PEER_SWEEP_INTERVAL_MS; 0 = every call) instead of on every page load.
  const SWEEP_MS = Number(process.env.PEER_SWEEP_INTERVAL_MS ?? 60_000);
  let lastSweep = 0;
  async function sweep() {
    if (SWEEP_MS > 0 && Date.now() - lastSweep < SWEEP_MS) return;
    lastSweep = Date.now();
    const now = new Date().toISOString();
    const overdue = await collections.peer_review_assignments.find({ status: "pending", due_at: { $lt: now } }).toArray();
    for (const a of overdue) {
      const r = await collections.peer_review_assignments.updateOne({ id: a.id, status: "pending" }, { $set: { status: "expired", expired_at: now } });
      if (!r.modifiedCount) continue;
      await updateRep(a.reviewer_id, { expired: 1 });
      await audit("peer_review_expired", { studentId: a.reviewer_id, submission_id: a.submission_id, assignment_id: a.id, details: { points: 0 } });
    }
    const settings = await getSettings();
    // Calendar days are a lower bound for working days; advance() applies the exact working-day deadline.
    const cutoff = new Date(Date.now() - settings.peer_review.deadline_days * 864e5).toISOString();
    const stale = await collections.task_submissions.find({ status: "peer_review", peer_review_started_at: { $lt: cutoff } }, { projection: { id: 1 } }).toArray();
    const ids = new Set([...overdue.map(a => a.submission_id), ...stale.map(s => s.id)]);
    for (const id of ids) await advance(id);
  }

  /** Cancels a reviewer's open reviews (restriction/suspension) and finds replacements. */
  async function releaseReviewer(studentId, reason) {
    const open = await collections.peer_review_assignments.find({ reviewer_id: studentId, status: "pending" }).toArray();
    if (!open.length) return;
    await collections.peer_review_assignments.updateMany({ reviewer_id: studentId, status: "pending" }, { $set: { status: "cancelled", cancelled_reason: reason } });
    const settings = await getSettings();
    for (const a of open) {
      const sub = await collections.task_submissions.findOne({ id: a.submission_id, attempt: a.attempt, status: "peer_review" });
      if (sub) { await fillReviewers(sub, settings); await advance(sub.id); }
    }
  }

  /* ----- Final admin decision ----- */

  /**
   * Applies the trainer's decision: cancels open peer reviews, records whether each peer review was right
   * (only the trainer's decision does this), awards points once, and logs everything.
   */
  async function finalize(sub, task, action, { feedback = "", judgements = {} } = {}) {
    const settings = await getSettings();
    const now = new Date().toISOString();
    const open = await collections.peer_review_assignments.find({ submission_id: sub.id, attempt: sub.attempt, status: "pending" }).toArray();
    if (open.length) {
      await collections.peer_review_assignments.updateMany({ submission_id: sub.id, attempt: sub.attempt, status: "pending" }, { $set: { status: "cancelled", cancelled_reason: "Trainer decided" } });
    }
    const reviews = await collections.peer_reviews.find({ submission_id: sub.id, attempt: sub.attempt, judgement: null }).toArray();
    for (const review of reviews) {
      const chosen = JUDGEMENTS.includes(judgements[review.id]) ? judgements[review.id] : suggestJudgement(action, review);
      const judged = await collections.peer_reviews.updateOne({ id: review.id, judgement: null }, { $set: { judgement: chosen, judged_at: now } });
      if (!judged.modifiedCount) continue;
      const inc = chosen === "correct" ? { correct: 1, window_correct: 1 } : chosen === "incorrect" ? { incorrect: 1, window_incorrect: 1 } : { neutral: 1 };
      await updateRep(review.reviewer_id, inc);
      const pts = chosen === "correct" ? settings.points.review_correct : chosen === "incorrect" ? -settings.points.review_incorrect : 0;
      await addPoints({ studentId: review.reviewer_id, course_id: review.course_id, kind: `review_${chosen}`, points: pts, key: `review:${review.id}`, ref: review.id });
      await audit("peer_review_judged", { studentId: review.reviewer_id, submission_id: sub.id, review_id: review.id, details: { judgement: chosen, points: pts } }, "admin");
      await evaluateReviewer(review.reviewer_id);
    }
    let points = 0;
    if (action === "approve") {
      const value = settings.points[task.type] ?? 0;
      if (await addPoints({ studentId: sub.studentId, course_id: sub.course_id, kind: `${task.type}_approved`, points: value, key: `task:${task.id}:${sub.studentId}`, ref: sub.id, note: task.title })) points = value;
    }
    await audit(`submission_${action === "approve" ? "approved" : action === "reject" ? "rejected" : "changes_requested"}`,
      { studentId: sub.studentId, submission_id: sub.id, course_id: sub.course_id, details: { feedback, points } }, "admin");
    return { points };
  }

  /* ----- Views ----- */

  const anonLabel = sub => `Anonymous Submission #${sub.anon_no ?? "—"}`;
  const reviewPublic = (r, i) => ({
    label: `Reviewer ${i + 1}`,
    rating: r.rating, verdict: r.verdict, criteria: r.criteria,
    remarks: r.remarks, suggestions: r.suggestions ?? "", submitted_at: r.submitted_at, attempt: r.attempt,
  });

  /** Peer review info shown to the submission's author — never who the reviewers are. */
  async function authorPeerInfo(subs) {
    const ids = subs.map(s => s.id);
    if (!ids.length) return new Map();
    const [assignments, reviews] = await Promise.all([
      collections.peer_review_assignments.find({ submission_id: { $in: ids }, status: { $ne: "cancelled" } }).toArray(),
      collections.peer_reviews.find({ submission_id: { $in: ids } }).sort({ submitted_at: 1 }).toArray(),
    ]);
    return new Map(subs.map(s => {
      const mine = assignments.filter(a => a.submission_id === s.id && a.attempt === s.attempt);
      const revs = reviews.filter(r => r.submission_id === s.id && r.attempt === s.attempt);
      return [s.id, {
        assigned: mine.length,
        completed: mine.filter(a => a.status === "submitted").length,
        reviews: revs.map(reviewPublic),
        note: s.peer_review_note ?? "",
      }];
    }));
  }

  function assignmentView(a, sub, task, review) {
    return {
      id: a.id,
      label: anonLabel(sub ?? {}),
      status: a.status,
      assigned_at: a.assigned_at,
      due_at: a.due_at,
      task: task ? {
        id: task.id, type: task.type, week: task.week, day: task.day ?? null, title: task.title, topic: task.topic ?? "",
        description: task.description ?? "", instructions: task.instructions ?? [], expected_output: task.expected_output ?? "",
      } : null,
      // Only the work itself — no name, email, notes, live or LinkedIn links.
      submission: sub ? {
        github_url: sub.github_url ?? "",
        screenshots: (sub.screenshots ?? []).map(s => ({ id: s.id, url: s.url })),
        submitted_at: sub.submitted_at, attempt: sub.attempt,
      } : null,
      review: review ? {
        criteria: review.criteria, rating: review.rating, verdict: review.verdict, remarks: review.remarks,
        suggestions: review.suggestions ?? "", submitted_at: review.submitted_at, judgement: review.judgement ?? null,
      } : null,
    };
  }

  async function nameMap(ids) {
    const rows = ids.length ? await collections.students.find({ studentId: { $in: [...new Set(ids)] } }).toArray() : [];
    return new Map(rows.map(s => [s.studentId, s]));
  }
  const shortName = name => {
    const parts = String(name || "Student").trim().split(/\s+/);
    return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
  };

  async function pointsTotals(filter = {}) {
    return collections.student_points_transactions.aggregate([
      { $match: filter },
      { $group: { _id: "$studentId", points: { $sum: "$points" } } },
      { $sort: { points: -1 } },
    ]).toArray();
  }

  /* ----- Routes ----- */

  async function sessionStudent(req, res) {
    const { student, error } = await getSessionStudent(req, res);
    if (!student) { send(res, 401, { error }); return null; }
    return student;
  }

  const CRITERIA = ["completion", "screenshots", "github", "requirements", "quality"];
  const VERDICTS = ["genuine", "needs_improvement", "suspicious"];

  /** Returns true when the request was handled here. */
  async function handle(req, res, parts) {
    if (parts[1] !== "api") return false;
    const method = req.method;
    const [, , a, b, c, d] = parts;
    const url = new URL(req.url, "http://localhost");

    /* ----- Student ----- */

    // GET /api/student/lms-config — public-safe screenshot settings
    if (a === "student" && b === "lms-config" && parts.length === 4 && method === "GET") {
      const student = await sessionStudent(req, res);
      if (!student) return true;
      const [s, own] = await Promise.all([getSettings(), ctx.studentCloudinary ? ctx.studentCloudinary(student.studentId) : null]);
      return send(res, 200, {
        screenshots: {
          provider: own ? "cloudinary" : activeProvider(s), own_cloudinary: !!own,
          max_count: s.screenshots.max_count, max_size_mb: s.screenshots.max_size_mb, allow_github_links: s.screenshots.allow_github_links, formats: IMAGE_FORMATS,
        },
        peer_review: { enabled: s.peer_review.enabled, task_types: s.peer_review.task_types, reviewers_per_submission: s.peer_review.reviewers_per_submission, deadline_days: s.peer_review.deadline_days },
        points: s.points,
      }), true;
    }

    // GET /api/student/peer-reviews?course_id=
    if (a === "student" && b === "peer-reviews" && parts.length === 4 && method === "GET") {
      const student = await sessionStudent(req, res);
      if (!student) return true;
      await sweep();
      const filter = { reviewer_id: student.studentId, status: { $ne: "cancelled" } };
      const courseId = url.searchParams.get("course_id");
      if (courseId && isId(courseId)) filter.course_id = courseId;
      const list = await collections.peer_review_assignments.find(filter).sort({ assigned_at: -1 }).limit(200).toArray();
      const subs = new Map((await collections.task_submissions.find({ id: { $in: list.map(x => x.submission_id) } }).toArray()).map(s => [s.id, s]));
      const tasks = new Map((await collections.course_tasks.find({ id: { $in: list.map(x => x.task_id) } }).toArray()).map(t => [t.id, t]));
      const reviews = new Map((await collections.peer_reviews.find({ assignment_id: { $in: list.map(x => x.id) } }).toArray()).map(r => [r.assignment_id, r]));
      // A reviewer only sees the attempt they were assigned; a newer attempt replaces the work under review.
      const view = x => {
        const sub = subs.get(x.submission_id);
        return assignmentView(x, sub && sub.attempt === x.attempt ? sub : { ...sub, ...(sub?.attempts ?? []).find(p => p.attempt === x.attempt) }, tasks.get(x.task_id), reviews.get(x.id));
      };
      const rep = await reputation(student.studentId);
      return send(res, 200, {
        pending: list.filter(x => x.status === "pending").map(view),
        completed: list.filter(x => x.status !== "pending").map(view),
        reputation: repView(rep),
        can_review: canReview(rep),
      }), true;
    }

    // POST /api/student/peer-reviews/:assignmentId
    if (a === "student" && b === "peer-reviews" && c && parts.length === 5 && method === "POST") {
      const student = await sessionStudent(req, res);
      if (!student) return true;
      await sweep();
      const assignment = isId(c) ? await collections.peer_review_assignments.findOne({ id: c, reviewer_id: student.studentId }) : null;
      if (!assignment) return send(res, 404, { error: "Review not found" }), true;
      if (assignment.status === "expired") return send(res, 409, { error: "The deadline for this review has passed." }), true;
      if (assignment.status !== "pending") return send(res, 409, { error: "This review is already closed." }), true;
      if (!canReview(await collections.reviewer_reputation.findOne({ studentId: student.studentId }))) {
        return send(res, 403, { error: "Your peer review access is paused. Please contact your trainer." }), true;
      }
      const body = await readBody(req);
      if (!isObject(body)) return send(res, 400, { error: "Invalid review" }), true;
      const fields = {};
      const criteria = {};
      for (const k of CRITERIA) {
        const v = Math.trunc(Number(body.criteria?.[k]));
        if (!(v >= 1 && v <= 5)) fields[`criteria.${k}`] = "Rate this from 1 to 5";
        criteria[k] = v;
      }
      const rating = Math.trunc(Number(body.rating));
      if (!(rating >= 1 && rating <= 5)) fields.rating = "Give an overall rating from 1 to 5";
      if (!VERDICTS.includes(body.verdict)) fields.verdict = "Choose Genuine, Needs Improvement or Suspicious";
      const remarks = str(body.remarks, 3000);
      if (remarks.length < 20) fields.remarks = "Write at least 20 characters explaining your rating";
      if (Object.keys(fields).length) return send(res, 400, { error: Object.values(fields)[0], fields }), true;

      const now = new Date().toISOString();
      const review = {
        id: newId(), assignment_id: assignment.id, submission_id: assignment.submission_id, task_id: assignment.task_id,
        course_id: assignment.course_id, author_id: assignment.author_id, reviewer_id: student.studentId, attempt: assignment.attempt,
        criteria, rating, verdict: body.verdict, remarks, suggestions: str(body.suggestions, 3000),
        submitted_at: now, judgement: null,
      };
      const claimed = await collections.peer_review_assignments.updateOne({ id: assignment.id, status: "pending" }, { $set: { status: "submitted", review_id: review.id, completed_at: now } });
      if (!claimed.modifiedCount) return send(res, 409, { error: "This review is already closed." }), true;
      await collections.peer_reviews.insertOne(review);
      await updateRep(student.studentId, { reviews_completed: 1 });
      if (review.verdict === "suspicious") {
        await collections.task_submissions.updateOne({ id: assignment.submission_id }, { $set: { peer_flag_suspicious: true } });
      }
      await audit("peer_review_submitted", { studentId: student.studentId, submission_id: assignment.submission_id, review_id: review.id, details: { verdict: review.verdict, rating } }, student.studentId);
      await advance(assignment.submission_id);
      const task = await collections.course_tasks.findOne({ id: assignment.task_id });
      const sub = await collections.task_submissions.findOne({ id: assignment.submission_id });
      return send(res, 200, { review: assignmentView({ ...assignment, status: "submitted" }, sub, task, review) }), true;
    }

    // GET /api/student/lms-profile — points, reviewer credibility and peer review counts
    if (a === "student" && b === "lms-profile" && parts.length === 4 && method === "GET") {
      const student = await sessionStudent(req, res);
      if (!student) return true;
      await sweep();
      const tx = await collections.student_points_transactions.find({ studentId: student.studentId }).sort({ created_at: -1 }).toArray();
      const byKind = {};
      for (const t of tx) byKind[t.kind] = (byKind[t.kind] ?? 0) + t.points;
      const subs = await collections.task_submissions.find({ studentId: student.studentId, status: "approved" }).toArray();
      const tasks = new Map((await collections.course_tasks.find({ id: { $in: subs.map(s => s.task_id) } }).toArray()).map(t => [t.id, t]));
      const approved = { daily: 0, weekly: 0, project: 0, final: 0 };
      for (const s of subs) { const t = tasks.get(s.task_id); if (t && t.type in approved) approved[t.type] += 1; }
      const pending = await collections.peer_review_assignments.countDocuments({ reviewer_id: student.studentId, status: "pending" });
      return send(res, 200, {
        points: {
          total: tx.reduce((n, t) => n + t.points, 0),
          by_kind: byKind,
          recent: tx.slice(0, 30).map(t => ({ id: t.id, kind: t.kind, points: t.points, note: t.note ?? "", created_at: t.created_at })),
        },
        approved,
        reputation: repView(await reputation(student.studentId)),
        peer_reviews: { pending },
      }), true;
    }

    // GET /api/student/courses/:cid/leaderboard
    if (a === "student" && b === "courses" && c && d === "leaderboard" && parts.length === 6 && method === "GET") {
      const student = await sessionStudent(req, res);
      if (!student) return true;
      if (!isId(c) || !assignedCourseIds(student).includes(c)) return send(res, 403, { error: "This course is not assigned to your account" }), true;
      const classmates = await collections.students.find({ assignedCourseIds: c, status: "active" }, { projection: { studentId: 1, name: 1 } }).toArray();
      const totals = new Map((await pointsTotals({ course_id: c })).map(r => [r._id, r.points]));
      const rows = classmates.map(s => ({ studentId: s.studentId, name: shortName(s.name), points: totals.get(s.studentId) ?? 0 }))
        .sort((x, y) => y.points - x.points || x.name.localeCompare(y.name))
        .map((r, i) => ({ rank: i + 1, name: r.name, points: r.points, me: r.studentId === student.studentId }));
      return send(res, 200, { leaderboard: rows.slice(0, 50), me: rows.find(r => r.me) ?? null }), true;
    }

    /* ----- Admin ----- */
    if (a !== "admin") return false;
    const adminOnly = () => {
      if (isAdmin(req)) return true;
      send(res, 401, { error: "unauthorized" });
      return false;
    };

    // GET|PUT /api/admin/lms-settings
    if (b === "lms-settings" && parts.length === 4 && (method === "GET" || method === "PUT")) {
      if (!adminOnly()) return true;
      if (method === "PUT") {
        const body = await readBody(req);
        if (!isObject(body)) return send(res, 400, { error: "Invalid settings" }), true;
        const next = normalizeSettings(body);
        if (next.screenshots.provider !== "none" && !providerStatus()[next.screenshots.provider]) {
          return send(res, 400, { error: `${next.screenshots.provider === "cloudinary" ? "Cloudinary" : "ImageKit"} credentials are not set in the server environment yet.` }), true;
        }
        await collections.lms_settings.updateOne({ id: "lms" }, { $set: { ...next, id: "lms", updated_at: new Date().toISOString() } }, { upsert: true });
        settingsCache = null;
        await audit("settings_updated", { details: next }, "admin");
      }
      return send(res, 200, { settings: await getSettings(), providers: providerStatus() }), true;
    }

    // GET /api/admin/weekly-verification?course_id=&week=
    if (b === "weekly-verification" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      await sweep();
      const courseId = url.searchParams.get("course_id") ?? "";
      const course = isId(courseId) ? await collections.courses.findOne({ id: courseId }) : null;
      if (!course) return send(res, 400, { error: "Choose a course" }), true;
      const allTasks = await collections.course_tasks.find({ course_id: courseId, published: { $ne: false } }, { projection: { guide: 0, instructions: 0, description: 0 } }).toArray();
      const weeks = [...new Set(allTasks.map(t => t.week))].sort((x, y) => x - y);
      const week = clampInt(url.searchParams.get("week"), 1, 52, weeks[0] ?? 1);
      const tasks = allTasks.filter(t => t.week === week)
        .sort((x, y) => TASK_TYPES.indexOf(x.type) - TASK_TYPES.indexOf(y.type) || (x.day ?? 0) - (y.day ?? 0) || (x.order ?? 0) - (y.order ?? 0));
      const taskIds = tasks.map(t => t.id);
      const students = await collections.students.find({ assignedCourseIds: courseId }).toArray();
      const subs = await collections.task_submissions.find({ task_id: { $in: taskIds } }).toArray();
      const subIds = subs.map(s => s.id);
      const [assignments, reviews] = await Promise.all([
        collections.peer_review_assignments.find({ submission_id: { $in: subIds } }).toArray(),
        collections.peer_reviews.find({ submission_id: { $in: subIds } }).toArray(),
      ]);
      const people = await nameMap([...subs.map(s => s.studentId), ...assignments.map(x => x.reviewer_id), ...students.map(s => s.studentId)]);
      const reps = new Map((await collections.reviewer_reputation.find({ studentId: { $in: [...people.keys()] } }).toArray()).map(r => [r.studentId, r]));
      const taskById = new Map(tasks.map(t => [t.id, t]));
      const who = id => ({ studentId: id, name: people.get(id)?.name ?? "", email: people.get(id)?.email ?? "" });
      const repOf = id => repView(reps.get(id) ?? { status: "active", correct: 0, incorrect: 0 });

      const submissions = subs.filter(s => s.submitted_at).map(({ _id, ...s }) => {
        const t = taskById.get(s.task_id);
        return {
          ...s,
          student: who(s.studentId),
          task: t ? { id: t.id, title: t.title, type: t.type, day: t.day ?? null, requirements: t.requirements ?? {} } : null,
          assignments: assignments.filter(x => x.submission_id === s.id && x.attempt === s.attempt)
            .map(x => ({ id: x.id, status: x.status, due_at: x.due_at, reviewer: who(x.reviewer_id) })),
          reviews: reviews.filter(r => r.submission_id === s.id).sort((x, y) => y.attempt - x.attempt || String(x.submitted_at).localeCompare(String(y.submitted_at)))
            .map(({ _id, ...r }) => ({
              ...r,
              reviewer: who(r.reviewer_id),
              reviewer_reputation: repOf(r.reviewer_id),
              suggested: { approve: suggestJudgement("approve", r), request_changes: suggestJudgement("request_changes", r), reject: suggestJudgement("reject", r) },
            })),
        };
      });

      const count = st => submissions.filter(s => st.includes(s.status)).length;
      const approvedCount = count(["approved"]);
      const totalSlots = students.length * tasks.length;
      return send(res, 200, {
        course: { id: course.id, title: course.title },
        week, weeks,
        week_title: (course.task_weeks ?? []).find(w => w.number === week)?.title ?? "",
        tasks: tasks.map(t => ({ id: t.id, title: t.title, type: t.type, day: t.day ?? null })),
        stats: {
          students: students.length,
          submissions: submissions.length,
          in_peer_review: count(["peer_review"]),
          pending_admin: count(["admin_review", "under_review", "submitted"]),
          peer_reviews_completed: reviews.length,
          approved: approvedCount,
          changes_requested: count(["changes_requested"]),
          suspicious: submissions.filter(s => s.status === "rejected" || s.peer_flag_suspicious).length,
          completion_percent: totalSlots ? Math.round((approvedCount / totalSlots) * 100) : 0,
        },
        students: students.map(s => ({
          ...who(s.studentId),
          statuses: Object.fromEntries(tasks.map(t => [t.id, subs.find(x => x.task_id === t.id && x.studentId === s.studentId)?.status ?? "not_started"])),
          approved: tasks.filter(t => subs.some(x => x.task_id === t.id && x.studentId === s.studentId && x.status === "approved")).length,
          total: tasks.length,
          reputation: repOf(s.studentId),
          flagged_for_investigation: !!reps.get(s.studentId)?.flagged_for_investigation,
        })),
        submissions,
      }), true;
    }

    // GET /api/admin/peer-reviews?course_id=&status=&page=&limit=
    if (b === "peer-reviews" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      await sweep();
      const filter = {};
      const courseId = url.searchParams.get("course_id");
      if (courseId && isId(courseId)) filter.course_id = courseId;
      const st = url.searchParams.get("status");
      if (["pending", "submitted", "expired", "cancelled"].includes(st)) filter.status = st;
      const { page, limit, skip } = pageOf(url);
      const total = await collections.peer_review_assignments.countDocuments(filter);
      const list = await collections.peer_review_assignments.find(filter).sort({ assigned_at: -1 }).skip(skip).limit(limit).toArray();
      const people = await nameMap(list.flatMap(x => [x.reviewer_id, x.author_id]));
      const tasks = new Map((await collections.course_tasks.find({ id: { $in: list.map(x => x.task_id) } }).toArray()).map(t => [t.id, t]));
      const reviews = new Map((await collections.peer_reviews.find({ assignment_id: { $in: list.map(x => x.id) } }).toArray()).map(r => [r.assignment_id, r]));
      return send(res, 200, {
        total, page, limit,
        items: list.map(({ _id, ...x }) => {
          const r = reviews.get(x.id);
          return {
            ...x,
            reviewer_name: people.get(x.reviewer_id)?.name ?? "", author_name: people.get(x.author_id)?.name ?? "",
            task_title: tasks.get(x.task_id)?.title ?? "", task_day: tasks.get(x.task_id)?.day ?? null,
            review: r ? { rating: r.rating, verdict: r.verdict, judgement: r.judgement, remarks: r.remarks } : null,
          };
        }),
      }), true;
    }

    // GET /api/admin/reviewers?course_id=
    if (b === "reviewers" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      const courseId = url.searchParams.get("course_id");
      const students = await collections.students.find(courseId && isId(courseId) ? { assignedCourseIds: courseId } : {}).toArray();
      const reps = new Map((await collections.reviewer_reputation.find({ studentId: { $in: students.map(s => s.studentId) } }).toArray()).map(r => [r.studentId, r]));
      const pending = await collections.peer_review_assignments.aggregate([{ $match: { status: "pending" } }, { $group: { _id: "$reviewer_id", n: { $sum: 1 } } }]).toArray();
      const open = new Map(pending.map(p => [p._id, p.n]));
      return send(res, 200, students.map(s => {
        const r = reps.get(s.studentId) ?? { status: "active", correct: 0, incorrect: 0 };
        return {
          studentId: s.studentId, name: s.name ?? "", email: s.email ?? "",
          ...repView(r), neutral: r.neutral ?? 0, pending: open.get(s.studentId) ?? 0,
          flagged_for_investigation: !!r.flagged_for_investigation, flagged_for_suspension: !!r.flagged_for_suspension,
          flag_reason: r.flag_reason ?? "",
        };
      }).sort((x, y) => (x.accuracy ?? 101) - (y.accuracy ?? 101))), true;
    }

    // POST /api/admin/reviewers/:studentId/action  { action: suspend|restore|flag|unflag|penalty, reason, points }
    if (b === "reviewers" && c && d === "action" && parts.length === 6 && method === "POST") {
      if (!adminOnly()) return true;
      const studentId = decodeURIComponent(c);
      if (!(await collections.students.findOne({ studentId }))) return send(res, 404, { error: "Student not found" }), true;
      const body = await readBody(req);
      const action = isObject(body) ? body.action : "";
      const reason = str(isObject(body) ? body.reason : "", 1000);
      if (!["suspend", "restore", "flag", "unflag", "penalty"].includes(action)) return send(res, 400, { error: "Unknown action" }), true;
      if (["suspend", "flag", "penalty"].includes(action) && !reason) return send(res, 400, { error: "Write a reason for the record." }), true;
      if (action === "suspend") {
        await updateRep(studentId, {}, { status: "suspended", status_reason: reason });
        await releaseReviewer(studentId, "Reviewer suspended");
      } else if (action === "restore") {
        // A fresh window, so the old low accuracy doesn't immediately restrict them again.
        await updateRep(studentId, {}, { status: "active", status_reason: reason, window_correct: 0, window_incorrect: 0, flagged_for_suspension: false });
      } else if (action === "flag" || action === "unflag") {
        await updateRep(studentId, {}, { flagged_for_investigation: action === "flag", flag_reason: action === "flag" ? reason : "" });
      } else {
        const pts = clampInt(body.points, 1, 10000, 0);
        if (!pts) return send(res, 400, { error: "Enter the number of points to deduct." }), true;
        await addPoints({ studentId, kind: "admin_penalty", points: -pts, key: `penalty:${newId()}`, note: reason });
      }
      await audit(`reviewer_${action}`, { studentId, details: { reason, points: body.points ?? null } }, "admin");
      const r = await reputation(studentId);
      return send(res, 200, { studentId, ...repView(r), flagged_for_investigation: !!r.flagged_for_investigation }), true;
    }

    // GET /api/admin/audit-logs?studentId=&submission_id=&page=&limit=
    if (b === "audit-logs" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      const filter = {};
      for (const k of ["studentId", "submission_id", "course_id"]) {
        const v = url.searchParams.get(k);
        if (v) filter[k] = v;
      }
      const { page, limit, skip } = pageOf(url);
      const total = await collections.task_audit_logs.countDocuments(filter);
      const items = await collections.task_audit_logs.find(filter).sort({ at: -1 }).skip(skip).limit(limit).toArray();
      const people = await nameMap(items.map(x => x.studentId).filter(Boolean));
      return send(res, 200, { total, page, limit, items: items.map(({ _id, ...x }) => ({ ...x, student_name: people.get(x.studentId)?.name ?? "" })) }), true;
    }

    // GET /api/admin/points?course_id=  — leaderboard with identities
    if (b === "points" && parts.length === 4 && method === "GET") {
      if (!adminOnly()) return true;
      const courseId = url.searchParams.get("course_id");
      const students = await collections.students.find(courseId && isId(courseId) ? { assignedCourseIds: courseId } : {}).toArray();
      const totals = new Map((await pointsTotals(courseId && isId(courseId) ? { course_id: courseId } : {})).map(r => [r._id, r.points]));
      return send(res, 200, students.map(s => ({ studentId: s.studentId, name: s.name ?? "", email: s.email ?? "", points: totals.get(s.studentId) ?? 0 }))
        .sort((x, y) => y.points - x.points).map((r, i) => ({ rank: i + 1, ...r }))), true;
    }

    // GET /api/admin/points/transactions?studentId=&page=
    if (b === "points" && c === "transactions" && parts.length === 5 && method === "GET") {
      if (!adminOnly()) return true;
      const studentId = url.searchParams.get("studentId") ?? "";
      const { page, limit, skip } = pageOf(url);
      const filter = studentId ? { studentId } : {};
      const total = await collections.student_points_transactions.countDocuments(filter);
      const items = await collections.student_points_transactions.find(filter).sort({ created_at: -1 }).skip(skip).limit(limit).toArray();
      return send(res, 200, { total, page, limit, items: items.map(({ _id, ...x }) => x) }), true;
    }

    // POST /api/admin/points/adjust  { studentId, points, reason }
    if (b === "points" && c === "adjust" && parts.length === 5 && method === "POST") {
      if (!adminOnly()) return true;
      const body = await readBody(req);
      const studentId = isObject(body) ? str(body.studentId, 100) : "";
      const points = clampInt(isObject(body) ? body.points : 0, -10000, 10000, 0);
      const reason = str(isObject(body) ? body.reason : "", 1000);
      if (!(await collections.students.findOne({ studentId }))) return send(res, 404, { error: "Student not found" }), true;
      if (!points) return send(res, 400, { error: "Enter a non-zero number of points." }), true;
      if (!reason) return send(res, 400, { error: "Write a reason for the record." }), true;
      await addPoints({ studentId, course_id: isId(body.course_id) ? body.course_id : null, kind: "admin_adjustment", points, key: `adjust:${newId()}`, note: reason });
      await audit("points_adjusted", { studentId, details: { points, reason } }, "admin");
      return send(res, 200, { ok: true }), true;
    }

    return false;
  }

  return {
    setup, getSettings, addPoints, sweep, handle, finalize, onSubmitted, resolveScreenshots, authorPeerInfo, peerApplies,
    activeProvider, uploadFolder, audit, EvidenceError,
  };
}

export { EvidenceError };
