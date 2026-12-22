// Student portal API helpers. The session lives in an HttpOnly cookie, so every call sends credentials.
export const API = (
  import.meta.env.VITE_API_URL || "http://localhost:8787"
).replace(/\/$/, "");

export const AUTH_CHANGED_EVENT = "student-auth-changed";

export const notifyAuthChanged = () =>
  window.dispatchEvent(new Event(AUTH_CHANGED_EVENT));

export type StudentProfile = {
  studentId: string;
  name: string;
  email: string;
  course?: string;
};

export type AssignedCourse = {
  id: string;
  slug: string;
  title: string;
  short: string;
  description: string;
  image: string;
  category: string;
  level: string;
  duration: string;
  progress?: number;
  totalLessons?: number;
  totalTasks?: number;
  approvedTasks?: number;
  status?: "available" | "coming_soon" | "inactive";
  /** Task-based learning (daily tasks, assignments, projects) */
  tasks_enabled?: boolean;
  /** Video/lesson content; switched off for task-only courses */
  lectures_enabled?: boolean;
};

export type LessonResource =
  | { id: string; kind: "link"; title: string; url: string }
  | { id: string; kind: "file"; title: string; file_id: string; file_name: string };

export type Lesson = {
  id: string;
  title: string;
  description: string;
  video_url: string;
  body: string;
  duration: string;
  required: boolean;
  resources: LessonResource[];
};

export type CourseModule = { id: string; title: string; description: string; lessons: Lesson[] };

export type CompletionStatus = {
  progress: number;
  completedLessonIds: string[];
  totalLessons: number;
  totalTasks?: number;
  approvedTasks?: number;
  requirements: { key: string; label: string; met: boolean }[];
  eligible: boolean;
  requiresApproval: boolean;
  /** Present when the course has learning videos or MCQ assessments */
  learning?: { videos_total: number; videos_completed: number; assessments_total?: number } | null;
};

export type CertificateInfo = {
  certificate_id: string;
  status: "issued" | "pending_approval";
  issued_at: string | null;
};

export type Assignment = {
  id: string;
  title: string;
  instructions: string;
  module_id: string;
  due_date: string;
  max_marks: number;
  pass_marks: number | null;
  required: boolean;
  is_final: boolean;
  allow_text: boolean;
  allow_file: boolean;
  submission: null | {
    status: "submitted" | "evaluated";
    text: string;
    file: { id: string; name: string } | null;
    submitted_at: string;
    late: boolean;
    marks?: number;
    feedback?: string;
    evaluated_at?: string;
  };
};

export const studentFileUrl = (fileId: string) => `${API}/api/student/files/${encodeURIComponent(fileId)}`;
export const certificatePdfUrl = (certificateId: string) =>
  `${API}/api/student/certificates/${encodeURIComponent(certificateId)}/pdf`;

/** Reads a File as base64 (without the data: prefix) for JSON uploads. */
export const fileToBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });

export type StudentBatch = {
  id: string;
  mode: "Online" | "Classroom";
  batch_name: string;
  status: string;
  start_date: string;
  days: string;
  timing: string;
  trainer: string;
  center: string;
  platform: string;
  meeting_link: string;
};

export type AssignedCourseDetails = AssignedCourse & {
  syllabus?: string[];
  modules?: { title: string; topics: string[] }[];
  outcomes?: string[];
  projects?: string[];
  prerequisites?: string[];
  schedule?: string;
  batches: StudentBatch[];
  curriculum: CourseModule[];
  task_weeks?: { number: number; title: string }[];
  completion: CompletionStatus;
  certificate: CertificateInfo | null;
};

export type TaskType = "daily" | "weekly" | "project" | "final";
export type TaskStatus =
  | "not_started" | "in_progress" | "submitted" | "peer_review" | "admin_review"
  | "under_review" | "changes_requested" | "approved" | "rejected";
export type LinkRequirement = "required" | "optional" | "not_needed";

export type Screenshot = {
  id?: string;
  url: string;
  source: "upload" | "github";
  provider?: string;
  public_id?: string | null;
  file_id?: string | null;
  uploaded_at?: string | null;
};

export type TaskSubmission = {
  status: Exclude<TaskStatus, "not_started">;
  github_url: string;
  live_url: string;
  linkedin_url: string;
  notes: string;
  screenshots: Screenshot[];
  points_awarded: number;
  previous_attempts: { attempt: number; submitted_at: string; status: string; feedback: string; github_url: string; screenshots: Screenshot[] }[];
  attempt: number;
  started_at: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  late: boolean;
  feedback: string;
  history: { status: TaskStatus; at: string; feedback: string; attempt: number | null }[];
};

export type GuideSections = {
  what: string;
  why: string;
  concepts: string[];
  steps: string[];
  output: string;
  screenshots: string[];
  github: string;
  mistakes: string[];
  submission: string[];
};

export type PeerCriteria = { completion: number; screenshots: number; github: number; requirements: number; quality: number };
export type PeerVerdict = "genuine" | "needs_improvement" | "suspicious";

/** What the author sees about peer reviews of their work — never who wrote them. */
export type AuthorPeerInfo = {
  assigned: number;
  completed: number;
  note: string;
  reviews: { label: string; rating: number; verdict: PeerVerdict; criteria: PeerCriteria; remarks: string; suggestions: string; submitted_at: string; attempt: number }[];
};

export type CourseTask = {
  id: string;
  type: TaskType;
  week: number;
  day: number | null;
  order: number;
  title: string;
  topic: string;
  description: string;
  instructions: string[];
  expected_output: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  due_date: string;
  overdue: boolean;
  requirements: { github?: LinkRequirement; live_url?: LinkRequirement; linkedin?: LinkRequirement; screenshots?: LinkRequirement };
  status: TaskStatus;
  submission: TaskSubmission | null;
  guide: { en: GuideSections; hi: GuideSections; hi_fallback: boolean } | null;
  peer: AuthorPeerInfo | null;
  peer_review: boolean;
  /** True for newer tasks when the student stays on the original 8-week plan: they don't count towards progress. */
  optional?: boolean;
};

export type LmsConfig = {
  screenshots: { provider: "none" | "cloudinary" | "imagekit"; own_cloudinary?: boolean; max_count: number; max_size_mb: number; allow_github_links: boolean; formats: string[] };
  peer_review: { enabled: boolean; task_types: TaskType[]; reviewers_per_submission: number; deadline_days: number };
  points: Record<string, number>;
};

/** A student's Cloudinary connection (the API secret is never returned). */
export type CloudinaryStatus = {
  configured: boolean;
  cloud_name: string;
  /** masked, e.g. "•••• 1234" */
  api_key: string;
  status: "ok" | "failed" | "not_configured";
  last_error: string;
  verified_at: string | null;
  updated_at: string | null;
};

export type UploadSignature = {
  provider: "cloudinary" | "imagekit";
  /** "student" = the student's own Cloudinary account */
  account?: "student" | "platform";
  folder: string;
  upload_url: string;
  fields: Record<string, string | number>;
  max_size_mb: number;
  max_count: number;
};

export type PeerAssignment = {
  id: string;
  label: string;
  status: "pending" | "submitted" | "expired" | "cancelled";
  assigned_at: string;
  due_at: string;
  task: { id: string; type: TaskType; week: number; day: number | null; title: string; topic: string; description: string; instructions: string[]; expected_output: string } | null;
  submission: { github_url: string; screenshots: { id: string; url: string }[]; submitted_at: string; attempt: number } | null;
  review: { criteria: PeerCriteria; rating: number; verdict: PeerVerdict; remarks: string; suggestions: string; submitted_at: string; judgement: "correct" | "incorrect" | "neutral" | null } | null;
};

export type ReviewerReputation = {
  status: "active" | "warned" | "restricted" | "suspended";
  accuracy: number | null;
  reviews_completed: number;
  correct: number;
  incorrect: number;
  expired: number;
  credibility: string;
};

export type PeerReviewsResponse = { pending: PeerAssignment[]; completed: PeerAssignment[]; reputation: ReviewerReputation; can_review: boolean };

export type LmsProfile = {
  points: { total: number; by_kind: Record<string, number>; recent: { id: string; kind: string; points: number; note: string; created_at: string }[] };
  approved: Record<TaskType, number>;
  reputation: ReviewerReputation;
  peer_reviews: { pending: number };
};

export type LeaderboardResponse = { leaderboard: { rank: number; name: string; points: number; me: boolean }[]; me: { rank: number; name: string; points: number } | null };

export type TaskProgress = {
  total: number;
  approved: number;
  percent: number;
  byType: Record<TaskType, { total: number; approved: number }>;
  byStatus: Record<TaskStatus, number>;
};

export type CourseTasksResponse = {
  course: { id: string; title: string; task_weeks: { number: number; title: string }[]; duration?: string };
  /** Day 1: the first working day (Monday–Friday) on or after the student's start date. */
  start_date: string;
  schedule?: { working_days: string[]; weekends_off: boolean };
  plan?: "8-week" | "6-month";
  progress: TaskProgress;
  tasks: CourseTask[];
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    /** The server's JSON body (e.g. { error, fields }) */
    public body: Record<string, unknown> | null = null,
  ) {
    super(message);
  }
}

export async function studentFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    credentials: "include",
    headers: { Accept: "application/json", ...init.headers },
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(data.error || `Request failed (${response.status})`, response.status, data);
  }

  return data as T;
}

export const logoutStudent = async () => {
  try {
    await studentFetch("/api/student-auth/logout", { method: "POST" });
  } finally {
    notifyAuthChanged();
  }
};

/** Only same-site, in-app paths are accepted as a post-login destination. */
export function safeRedirectPath(value: unknown, fallback = "/student-dashboard") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return fallback;
  }
  if (value.startsWith("/login") || value.startsWith("/register")) return fallback;
  return value;
}

/* ---------- Learning videos and MCQs ---------- */
export type FinalStatus = {
  max_attempts: number;
  attempts_used: number;
  remaining: number;
  in_progress: { id: string; attempt_no: number; started_at: string } | null;
  /** When the next attempt opens (server time), if the student has to wait */
  next_eligible_at: string | null;
  can_start: boolean;
  passed: boolean;
  locked: boolean;
  finished: boolean;
  best_percent: number | null;
  server_time: string;
  history: { attempt_no: number; submitted_at: string; score: number; total: number; percent: number; passed: boolean; correct_count: number; question_count: number }[];
};
export type LearningItem =
  | { kind: "video"; id: string; title: string; description: string; duration_seconds: number; thumbnail_url: string | null; stream_url: string | null; week: number; module: string; locked: boolean;
      progress: { position: number; percent: number; completed: boolean; completed_at: string | null; points_awarded: number } }
  | { kind: "practice"; id: string; title: string; description: string; question_count: number; week: number; module: string; locked: boolean; progress: { answered: number; correct: number } }
  | { kind: "final"; id: string; title: string; description: string; question_count: number; pass_percent: number; week: number; module: string; locked: boolean; status: FinalStatus };
export type LearningResponse = {
  course: { id: string; title: string };
  settings: { video_points: number; video_watch_percent: number; video_mandatory: boolean; practice_points: number; final_points_per_correct: number; final_max_attempts: number; final_gap_hours: number };
  summary: { videos_total: number; videos_completed: number; percent: number; points: number };
  weeks: { week: number; title: string; modules: { name: string; items: LearningItem[] }[] }[];
};
export type PracticeQuestion = { id: string; text: string; options: string[]; points: number; attempts: number; solved: boolean; last_selected: number | null; correct_option?: number; explanation?: string };
export type PracticeAssessment = { id: string; kind: "practice"; title: string; description: string; locked: boolean; questions: PracticeQuestion[]; summary: { total: number; solved: number; points: number } };
export type FinalAssessment = { id: string; kind: "final"; title: string; description: string; locked: boolean; question_count: number; marks_per_question: number; pass_percent: number; status: FinalStatus };
export type FinalAttempt = { attempt_id: string; attempt_no: number; started_at: string; questions: { id: string; text: string; options: string[] }[]; resumed: boolean; status: FinalStatus };
export type FinalResult = {
  attempt_no: number; score: number; total: number; percent: number; passed: boolean; correct_count: number; question_count: number; points_awarded: number;
  review: { id: string; text: string; options: string[]; selected: number | null; correct: boolean; correct_option?: number; explanation?: string }[];
  answers_revealed: boolean;
  status: FinalStatus;
};
export type VideoProgressResult = { position: number; watched_seconds: number; percent: number; completed: boolean; completed_at: string | null; just_completed: boolean; points_awarded: number; required_percent: number };

/* ---------- Video page: details, resources and comments ---------- */
export type VideoItem = Extract<LearningItem, { kind: "video" }> & { comments_enabled: boolean };
export type PlaylistItem = {
  kind: "video" | "practice" | "final"; id: string; title: string; week: number; module: string; locked: boolean; completed: boolean;
  duration_seconds?: number; thumbnail_url?: string | null; percent?: number; question_count?: number;
};
export type VideoPageResponse = {
  course: { id: string; title: string };
  week: { number: number; title: string };
  module: string;
  settings: LearningResponse["settings"];
  summary: LearningResponse["summary"];
  video: VideoItem;
  prev: PlaylistItem | null;
  next: PlaylistItem | null;
  playlist: PlaylistItem[];
};
export type VideoResourceType = "pdf" | "ppt" | "doc" | "excel" | "zip" | "image" | "website" | "github" | "docs" | "other";
export type VideoResource = {
  id: string; video_id: string; title: string; description: string; type: VideoResourceType; type_label: string;
  source: "file" | "link"; order: number; url: string | null; preview: "pdf" | "image" | null;
  file: { name: string; size: number; ext: string; mime: string; uploaded_at: string } | null; file_url: string | null;
};
export type VideoComment = {
  id: string; parent_id: string | null; body: string; deleted: boolean; created_at: string; edited_at: string | null;
  like_count: number; reply_count: number; liked: boolean; mine: boolean;
  author: { name: string; initials: string; role: string } | null;
};
export type CommentsPage = { total: number; items: VideoComment[]; next_offset: number | null; enabled?: boolean };
export const resourceFileUrl = (r: VideoResource, download = false) => `${API}${r.file_url}${download ? "&download=1" : ""}`;
export const videoPagePath = (courseId: string, videoId: string) =>
  `/student-dashboard/courses/${encodeURIComponent(courseId)}/videos/${encodeURIComponent(videoId)}`;
