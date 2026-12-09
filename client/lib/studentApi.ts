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
  screenshots: { provider: "none" | "cloudinary" | "imagekit"; max_count: number; max_size_mb: number; allow_github_links: boolean; formats: string[] };
  peer_review: { enabled: boolean; task_types: TaskType[]; reviewers_per_submission: number; deadline_days: number };
  points: Record<string, number>;
};

export type UploadSignature = {
  provider: "cloudinary" | "imagekit";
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
    throw new ApiError(data.error || `Request failed (${response.status})`, response.status);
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
