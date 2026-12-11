// Task-based course workspace for students: overview, daily tasks, weekly assignments,
// major projects and the final project, with a side panel to read, start and submit a task.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle, Ban, CalendarDays, CheckCircle2, Circle, CircleDot, Clock, ExternalLink, Flag, FolderGit2,
  Github, Linkedin, Loader2, MessageSquareWarning, Play, Send, Star, Target, Trophy, Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  ApiError, studentFetch,
  type CourseTask, type CourseTasksResponse, type LinkRequirement, type LmsConfig, type Screenshot, type TaskProgress, type TaskStatus, type TaskType,
} from "@/lib/studentApi";
import TaskGuide from "./TaskGuide";
import ScreenshotEvidence from "./ScreenshotEvidence";
import PeerReviewsPanel, { CRITERIA, VERDICTS } from "./PeerReviewsPanel";
import PointsPanel from "./PointsPanel";

export type TaskTab = "overview" | "daily" | "weekly" | "projects" | "final" | "reviews" | "points";

const STATUS: Record<TaskStatus, { label: string; cls: string; icon: typeof Circle }> = {
  not_started: { label: "Not Started", cls: "bg-slate-100 text-slate-600", icon: Circle },
  in_progress: { label: "In Progress", cls: "bg-sky-100 text-sky-700", icon: CircleDot },
  submitted: { label: "Submitted", cls: "bg-violet-100 text-violet-700", icon: Send },
  peer_review: { label: "In Peer Review", cls: "bg-indigo-100 text-indigo-700", icon: Users },
  admin_review: { label: "Awaiting Trainer", cls: "bg-amber-100 text-amber-800", icon: Clock },
  under_review: { label: "Under Review", cls: "bg-amber-100 text-amber-800", icon: Clock },
  changes_requested: { label: "Changes Requested", cls: "bg-rose-100 text-rose-700", icon: MessageSquareWarning },
  approved: { label: "Approved", cls: "bg-emerald-100 text-emerald-700", icon: CheckCircle2 },
  rejected: { label: "Rejected", cls: "bg-rose-100 text-rose-800", icon: Ban },
};
const STATUS_KEYS = Object.keys(STATUS) as TaskStatus[];

const TYPE_LABEL: Record<TaskType, string> = {
  daily: "Daily Task", weekly: "Weekly Assignment", project: "Major Project", final: "Final Project",
};

const SECTION_LABEL: Record<TaskType, string> = {
  daily: "Daily Tasks", weekly: "Weekly Assignments", project: "Major Projects", final: "Final Project",
};

const DIFFICULTY_CLS: Record<string, string> = {
  Beginner: "text-emerald-700 bg-emerald-50", Intermediate: "text-amber-700 bg-amber-50", Advanced: "text-rose-700 bg-rose-50",
};

const LINKS = [
  { key: "github", field: "github_url", label: "GitHub repository URL", icon: Github, placeholder: "https://github.com/your-name/project" },
  { key: "live_url", field: "live_url", label: "Live project URL", icon: ExternalLink, placeholder: "https://your-project.vercel.app" },
  { key: "linkedin", field: "linkedin_url", label: "LinkedIn post URL", icon: Linkedin, placeholder: "https://www.linkedin.com/posts/..." },
] as const;

const dateText = (v: string) =>
  v ? new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
// Due dates are always working days; showing the weekday makes the Monday–Friday rhythm visible.
const dueText = (v: string) =>
  v ? new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : "";
const dateTimeText = (v: string) =>
  new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Peer-reviewed work is locked from the moment it is submitted until changes are requested.
const editable = (t: CourseTask) =>
  ["in_progress", "changes_requested", "rejected"].includes(t.status) || (t.status === "submitted" && !t.peer_review);
const pending = (t: CourseTask) => t.status !== "approved";

export function StatusBadge({ status }: { status: TaskStatus }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", s.cls)}>
      <s.icon className="h-3 w-3" aria-hidden="true" /> {s.label}
    </span>
  );
}

function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-slate-100", className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all duration-500" style={{ width: `${value}%` }} />
    </div>
  );
}

export default function TaskWorkspace({ courseId, tab, onTab, onAuthError }: {
  courseId: string; tab: TaskTab; onTab: (t: TaskTab) => void; onAuthError: (e: unknown) => void;
}) {
  const [data, setData] = useState<CourseTasksResponse | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  const [config, setConfig] = useState<LmsConfig | null>(null);
  useEffect(() => {
    studentFetch<LmsConfig>("/api/student/lms-config").then(setConfig).catch(() => setConfig(null));
  }, []);

  const load = useCallback(() => {
    studentFetch<CourseTasksResponse>(`/api/student/courses/${encodeURIComponent(courseId)}/tasks`)
      .then((d) => { setData(d); setError(""); })
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onAuthError(e) : setError(e instanceof Error ? e.message : "Could not load tasks.")));
  }, [courseId, onAuthError]);
  useEffect(load, [load]);

  const tasks = data?.tasks ?? [];
  const byType = useMemo(() => {
    const m: Record<TaskType, CourseTask[]> = { daily: [], weekly: [], project: [], final: [] };
    tasks.forEach((t) => m[t.type].push(t));
    return m;
  }, [tasks]);
  const weeks = useMemo(() => [...new Set(tasks.map((t) => t.week))].sort((a, b) => a - b), [tasks]);
  const weekTitle = (n: number) => data?.course.task_weeks.find((w) => w.number === n)?.title ?? "";
  // The next thing to work on: earliest-due task that isn't approved and isn't waiting on a review.
  const next = useMemo(
    () => tasks.filter((t) => ["not_started", "in_progress", "changes_requested", "rejected"].includes(t.status))
      .sort((a, b) => Number(!!a.optional) - Number(!!b.optional) || (a.due_date || "9").localeCompare(b.due_date || "9") || a.order - b.order)[0],
    [tasks],
  );
  const activeWeek = week ?? next?.week ?? weeks[0] ?? 1;
  // Recomputed from the task list so it updates as soon as the student starts or submits a task.
  // Optional (extra) tasks don't count, matching the server's progress and certificate rules.
  const progress = useMemo<TaskProgress>(() => {
    const byType = { daily: { total: 0, approved: 0 }, weekly: { total: 0, approved: 0 }, project: { total: 0, approved: 0 }, final: { total: 0, approved: 0 } };
    const byStatus = Object.fromEntries(STATUS_KEYS.map((k) => [k, 0])) as Record<TaskStatus, number>;
    tasks.filter((t) => !t.optional).forEach((t) => {
      byType[t.type].total += 1;
      if (t.status === "approved") byType[t.type].approved += 1;
      byStatus[t.status] += 1;
    });
    const total = tasks.filter((t) => !t.optional).length;
    return { total, approved: byStatus.approved, percent: total ? Math.round((byStatus.approved / total) * 100) : 0, byType, byStatus };
  }, [tasks]);
  const openTask = tasks.find((t) => t.id === openId) ?? null;
  // The task list is light (no steps or guide); the full task is loaded when it is opened.
  const [detailed, setDetailed] = useState<Set<string>>(new Set());
  const [detailError, setDetailError] = useState("");
  useEffect(() => {
    if (!openId || detailed.has(openId)) return;
    let cancelled = false;
    setDetailError("");
    studentFetch<{ task: CourseTask }>(`/api/student/courses/${encodeURIComponent(courseId)}/tasks/${encodeURIComponent(openId)}`)
      .then(({ task }) => {
        if (cancelled) return;
        setData((d) => (d ? { ...d, tasks: d.tasks.map((x) => (x.id === task.id ? task : x)) } : d));
        setDetailed((prev) => new Set(prev).add(task.id));
      })
      .catch((e) => !cancelled && (e instanceof ApiError && e.status === 401 ? onAuthError(e) : setDetailError(e instanceof Error ? e.message : "Could not open this task.")));
    return () => { cancelled = true; };
  }, [openId, detailed, courseId, onAuthError]);

  const replaceTask = (t: CourseTask) => {
    setData((d) => (d ? { ...d, tasks: d.tasks.map((x) => (x.id === t.id ? t : x)) } : d));
    if (Array.isArray(t.instructions)) setDetailed((prev) => new Set(prev).add(t.id));
  };

  if (tab === "reviews") return <PeerReviewsPanel courseId={courseId} onAuthError={onAuthError} />;
  if (tab === "points") return <PointsPanel courseId={courseId} onAuthError={onAuthError} />;

  if (error) {
    return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{error}</div>;
  }
  if (!data) {
    return <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading tasks...</p>;
  }
  if (!tasks.length) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
        <Target className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-lg font-semibold">Tasks are not published yet</h2>
        <p className="mt-1 text-sm text-slate-500">Your trainer will publish your tasks here.</p>
      </div>
    );
  }

  const p = progress;
  const waiting = p.byStatus.submitted + p.byStatus.peer_review + p.byStatus.admin_review + p.byStatus.under_review;

  return (
    <>
      {tab === "overview" && (
        <div className="space-y-6">
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Approved", value: p.byStatus.approved, cls: "text-emerald-700" },
              { label: "Awaiting review", value: waiting, cls: "text-amber-700" },
              { label: "Changes requested", value: p.byStatus.changes_requested + p.byStatus.rejected, cls: "text-rose-700" },
              { label: "Not started", value: p.byStatus.not_started, cls: "text-slate-700" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className={cn("text-2xl font-extrabold", s.cls)}>{s.value}</p>
                <p className="text-sm text-slate-500">{s.label}</p>
              </div>
            ))}
          </section>

          <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-bold text-slate-900">Progress by section</h2>
              <p className="text-sm text-slate-500">Only tasks approved by your trainer count as completed.</p>
              <div className="mt-4 space-y-4">
                {(["daily", "weekly", "project", "final"] as TaskType[]).filter((t) => p.byType[t].total).map((t) => {
                  const s = p.byType[t];
                  const pct = s.total ? Math.round((s.approved / s.total) * 100) : 0;
                  const target: TaskTab = t === "project" ? "projects" : t;
                  return (
                    <button key={t} type="button" onClick={() => onTab(target)} className="block w-full text-left">
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-medium text-slate-700">{SECTION_LABEL[t]}</span>
                        <span className="text-slate-500">{s.approved}/{s.total}</span>
                      </div>
                      <Bar value={pct} />
                    </button>
                  );
                })}
              </div>
              <p className="mt-5 flex items-start gap-1.5 text-xs text-slate-500">
                <CalendarDays className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>
                  Day 1 of your {data.course.duration ? `${data.course.duration.toLowerCase()} ` : ""}program was {dueText(data.start_date)}.
                  Tasks are due Monday to Friday — Saturdays and Sundays are holidays and are never counted.
                </span>
              </p>
              {data.plan === "8-week" && (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  You started on the original 8-week plan, so your progress and certificate count those tasks only. Tasks marked
                  <span className="mx-1 rounded bg-amber-100 px-1 font-semibold">Extra</span>
                  are optional practice from the new 6-month plan.
                </p>
              )}
            </section>

            <section className="space-y-4">
              {next && (
                <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">Up next</p>
                  <h3 className="mt-1 font-bold text-slate-900">{next.title}</h3>
                  <p className="text-sm text-slate-500">
                    {TYPE_LABEL[next.type]}{next.day ? ` · Day ${next.day}` : ` · Week ${next.week}`}{next.due_date ? ` · due ${dateText(next.due_date)}` : ""}
                  </p>
                  <Button className="mt-3" onClick={() => setOpenId(next.id)}>Open task</Button>
                </div>
              )}
              {tasks.some((t) => t.status === "changes_requested" || t.status === "rejected") && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-5">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-rose-800"><MessageSquareWarning className="h-4 w-4" /> Changes requested</p>
                  <ul className="mt-2 space-y-1.5">
                    {tasks.filter((t) => t.status === "changes_requested" || t.status === "rejected").map((t) => (
                      <li key={t.id}><button className="text-left text-sm font-medium text-rose-900 underline-offset-2 hover:underline" onClick={() => setOpenId(t.id)}>{t.title}</button></li>
                    ))}
                  </ul>
                </div>
              )}
              {!next && !tasks.some(pending) && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800">
                  <Trophy className="h-6 w-6" />
                  <p className="mt-2 font-semibold">Every task is approved. Brilliant work!</p>
                  <p className="text-sm">Open the Certificate tab to claim your certificate.</p>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {tab === "daily" && (
        <div className="space-y-4">
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Weeks">
            {weeks.filter((w) => byType.daily.some((t) => t.week === w)).map((w) => {
              const list = byType.daily.filter((t) => t.week === w);
              const done = list.filter((t) => t.status === "approved").length;
              return (
                <button
                  key={w}
                  role="tab"
                  aria-selected={activeWeek === w}
                  onClick={() => setWeek(w)}
                  className={cn(
                    "shrink-0 rounded-xl border px-3.5 py-2 text-left transition",
                    activeWeek === w ? "border-primary bg-primary text-primary-foreground" : "border-slate-200 bg-white hover:border-primary/40",
                  )}
                >
                  <span className="block text-sm font-bold">Week {w}</span>
                  <span className={cn("block text-[11px]", activeWeek === w ? "text-white/80" : "text-slate-500")}>{done}/{list.length} approved</span>
                </button>
              );
            })}
          </div>
          <section className="rounded-xl border border-slate-200 bg-white">
            <header className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-bold text-slate-900">Week {activeWeek}{weekTitle(activeWeek) ? `: ${weekTitle(activeWeek)}` : ""}</h2>
            </header>
            <ul className="divide-y divide-slate-100">
              {byType.daily.filter((t) => t.week === activeWeek).map((t) => (
                <TaskRow key={t.id} task={t} onOpen={() => setOpenId(t.id)} />
              ))}
            </ul>
          </section>
        </div>
      )}

      {tab === "weekly" && (
        <section className="rounded-xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100">
            {byType.weekly.map((t) => <TaskRow key={t.id} task={t} onOpen={() => setOpenId(t.id)} label={`Week ${t.week}${weekTitle(t.week) ? ` · ${weekTitle(t.week)}` : ""}`} />)}
          </ul>
          {!byType.weekly.length && <p className="p-6 text-center text-sm text-slate-500">No weekly assignments published yet.</p>}
        </section>
      )}

      {tab === "projects" && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {byType.project.map((t, i) => <ProjectCard key={t.id} task={t} index={i + 1} onOpen={() => setOpenId(t.id)} />)}
          {!byType.project.length && <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 md:col-span-2 lg:col-span-3">No major projects published yet.</p>}
        </div>
      )}

      {tab === "final" && (
        <div className="space-y-4">
          {byType.final.map((t) => (
            <article key={t.id} className="overflow-hidden rounded-xl border border-violet-200 bg-white">
              <div className="bg-gradient-to-r from-[#2b1450] via-violet-800 to-fuchsia-700 p-5 text-white">
                <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-white/80"><Flag className="h-3.5 w-3.5" /> Final Project</p>
                <h2 className="mt-1 text-xl font-bold">{t.title}</h2>
                <p className="text-sm text-white/80">{t.topic}{t.due_date ? ` · due ${dateText(t.due_date)}` : ""}</p>
              </div>
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-center gap-2"><StatusBadge status={t.status} /><Requirements task={t} /></div>
                <p className="text-sm leading-relaxed text-slate-700">{t.description}</p>
                <Button onClick={() => setOpenId(t.id)}>{t.status === "not_started" ? "View brief & start" : "Open final project"}</Button>
              </div>
            </article>
          ))}
          {!byType.final.length && <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">The final project brief is not published yet.</p>}
        </div>
      )}

      <Sheet open={!!openTask} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          {openTask && !detailed.has(openTask.id) && (
            <div className="flex h-full items-center justify-center p-8 text-sm text-slate-500">
              {detailError
                ? <span className="text-rose-600">{detailError}</span>
                : <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Opening task...</span>}
              <SheetTitle className="sr-only">{openTask.title}</SheetTitle>
            </div>
          )}
          {openTask && detailed.has(openTask.id) && (
            <TaskDetail
              key={openTask.id}
              courseId={courseId}
              config={config}
              task={openTask}
              weekTitle={weekTitle(openTask.week)}
              onChange={replaceTask}
              onAuthError={onAuthError}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

function Requirements({ task }: { task: CourseTask }) {
  return (
    <>
      {LINKS.map((l) => {
        const level: LinkRequirement = task.requirements[l.key] ?? "optional";
        if (level === "not_needed") return null;
        return (
          <span key={l.key} className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", level === "required" ? "border-violet-200 bg-violet-50 text-violet-800" : "border-slate-200 text-slate-500")}>
            <l.icon className="h-3 w-3" /> {l.key === "live_url" ? "Live URL" : l.key === "github" ? "GitHub" : "LinkedIn"} {level === "required" ? "required" : "optional"}
          </span>
        );
      })}
    </>
  );
}

function TaskRow({ task: t, onOpen, label }: { task: CourseTask; onOpen: () => void; label?: string }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-center gap-4 px-5 py-4 text-left transition hover:bg-violet-50/50">
        <span className="hidden w-14 shrink-0 text-center sm:block">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{t.day ? "Day" : "Week"}</span>
          <span className="block text-xl font-extrabold text-slate-800">{t.day ?? t.week}</span>
        </span>
        <span className="min-w-0 flex-1">
          {label && <span className="block text-[11px] font-semibold uppercase tracking-wide text-violet-600">{label}</span>}
          <span className="block font-semibold text-slate-900">{t.day ? <span className="sm:hidden">Day {t.day}: </span> : null}{t.title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>{t.topic}</span>
            <span className={cn("rounded px-1.5 py-0.5 font-medium", DIFFICULTY_CLS[t.difficulty])}>{t.difficulty}</span>
            {t.optional && <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800" title="Optional: not counted in your plan">Extra</span>}
            {t.due_date && <span className={cn("inline-flex items-center gap-1", t.overdue && "font-semibold text-rose-600")}>{t.overdue && <AlertTriangle className="h-3 w-3" />}Due {dueText(t.due_date)}</span>}
          </span>
        </span>
        <StatusBadge status={t.status} />
      </button>
    </li>
  );
}

function ProjectCard({ task: t, index, onOpen }: { task: CourseTask; index: number; onOpen: () => void }) {
  return (
    <article className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-violet-900/5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-violet-700"><FolderGit2 className="h-4 w-4" /> Project {index} · Week {t.week}</span>
        <StatusBadge status={t.status} />
      </div>
      <h3 className="mt-2 text-lg font-bold text-slate-900">{t.title}</h3>
      <p className="text-xs text-slate-500">{t.topic}{t.due_date ? ` · due ${dateText(t.due_date)}` : ""}</p>
      <p className="mt-3 line-clamp-3 flex-1 text-sm text-slate-600">{t.description}</p>
      <div className="mt-3 flex flex-wrap gap-1.5"><Requirements task={t} /></div>
      <Button variant="outline" className="mt-4" onClick={onOpen}>Open project</Button>
    </article>
  );
}

function TaskDetail({ courseId, config, task: t, weekTitle, onChange, onAuthError }: {
  courseId: string; config: LmsConfig | null; task: CourseTask; weekTitle: string; onChange: (t: CourseTask) => void; onAuthError: (e: unknown) => void;
}) {
  const sub = t.submission;
  const [values, setValues] = useState({
    github_url: sub?.github_url ?? "", live_url: sub?.live_url ?? "", linkedin_url: sub?.linkedin_url ?? "", notes: sub?.notes ?? "",
  });
  const [shots, setShots] = useState<Screenshot[]>(sub?.screenshots ?? []);
  const shotLevel = t.requirements.screenshots ?? (t.type === "daily" ? "required" : "optional");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"" | "start" | "submit">("");
  const [uploading, setUploading] = useState(false);
  const base = `/api/student/courses/${encodeURIComponent(courseId)}/tasks/${encodeURIComponent(t.id)}`;

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) return onAuthError(e);
    toast.error(e instanceof Error ? e.message : "Something went wrong.");
  };

  const start = async () => {
    setBusy("start");
    try {
      const r = await studentFetch<{ task: CourseTask }>(`${base}/start`, { method: "POST" });
      onChange(r.task);
      toast.success("Task started. Good luck!");
    } catch (e) { fail(e); }
    setBusy("");
  };

  const validate = () => {
    const next: Record<string, string> = {};
    for (const l of LINKS) {
      const level = t.requirements[l.key] ?? "optional";
      const value = values[l.field].trim();
      if (level === "not_needed") continue;
      if (level === "required" && !value) { next[l.field] = `${l.label} is required for this task.`; continue; }
      if (!value) continue;
      let url: URL | null = null;
      try { url = new URL(value); } catch { /* invalid */ }
      if (!url || !/^https?:$/.test(url.protocol)) next[l.field] = "Enter a full URL starting with https://";
      else if (l.key === "github" && !/(^|\.)github\.com$/i.test(url.hostname)) next[l.field] = "Use a github.com link.";
      else if (l.key === "linkedin" && !/(^|\.)linkedin\.com$|^lnkd\.in$/i.test(url.hostname)) next[l.field] = "Use a linkedin.com link.";
    }
    if (shotLevel === "required" && !shots.length) next.screenshots = "Add at least one screenshot of your completed work.";
    setErrors(next);
    return !Object.keys(next).length;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setBusy("submit");
    try {
      const r = await studentFetch<{ task: CourseTask }>(`${base}/submission`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          screenshots: shotLevel === "not_needed" ? [] : shots.map((x) => ({ source: x.source, provider: x.provider, url: x.url, public_id: x.public_id, file_id: x.file_id })),
        }),
      });
      onChange(r.task);
      toast.success(
        r.task.status === "peer_review" ? "Submitted! Two classmates will review it anonymously."
          : ["changes_requested", "rejected"].includes(t.status) ? "Resubmitted for review" : "Submitted for review",
      );
    } catch (err) { fail(err); }
    setBusy("");
  };

  const canEdit = editable(t);
  const submitLabel = ["changes_requested", "rejected"].includes(t.status) ? "Resubmit" : t.status === "submitted" ? "Update submission" : "Submit task";

  return (
    <div className="space-y-6 pb-6">
      <div className="pr-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">
          {TYPE_LABEL[t.type]} · {t.day ? `Day ${t.day} · ` : ""}Week {t.week}{weekTitle ? ` — ${weekTitle}` : ""}
        </p>
        <SheetTitle className="mt-1 text-xl font-bold text-slate-900">{t.title}</SheetTitle>
        <SheetDescription className="text-sm text-slate-500">{t.topic}</SheetDescription>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <StatusBadge status={t.status} />
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", DIFFICULTY_CLS[t.difficulty])}>{t.difficulty}</span>
          {t.due_date && (
            <span className={cn("inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600", t.overdue && "bg-rose-100 text-rose-700")}>
              <CalendarDays className="h-3 w-3" /> Due {dateText(t.due_date)}{t.overdue ? " · overdue" : ""}
            </span>
          )}
        </div>
      </div>

      {sub?.feedback && ["changes_requested", "approved", "rejected"].includes(t.status) && (
        <div className={cn("rounded-xl border p-4 text-sm", t.status === "approved" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900")}>
          <p className="font-semibold">
            {t.status === "approved" ? "Trainer feedback" : t.status === "rejected" ? "Rejected by your trainer — please redo and resubmit" : "Changes requested by your trainer"}
          </p>
          <p className="mt-1 whitespace-pre-line">{sub.feedback}</p>
          {t.status === "approved" && sub.points_awarded > 0 && <p className="mt-2 font-semibold">+{sub.points_awarded} points</p>}
        </div>
      )}

      {t.peer_review && sub && <PeerStatus task={t} />}

      {t.guide ? <TaskGuide task={t} /> : (
        <>
          <section>
            <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Description</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">{t.description}</p>
          </section>
          {t.instructions.length > 0 && (
            <section>
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Instructions</h3>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-700">{t.instructions.map((x, i) => <li key={i}>{x}</li>)}</ol>
            </section>
          )}
          {t.expected_output && (
            <section className="rounded-xl bg-violet-50/70 p-4">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-violet-900"><Target className="h-4 w-4" /> Expected output</h3>
              <p className="mt-1 text-sm text-violet-950/80">{t.expected_output}</p>
            </section>
          )}
        </>
      )}
      <section>
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Submission requirements</h3>
        <div className="mt-2 flex flex-wrap gap-1.5"><Requirements task={t} /></div>
      </section>

      {t.status === "not_started" ? (
        <Button onClick={() => void start()} disabled={!!busy} className="w-full sm:w-auto">
          {busy === "start" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />} Start task
        </Button>
      ) : canEdit ? (
        <form onSubmit={submit} className="space-y-3 rounded-xl border border-slate-200 p-4" noValidate>
          <h3 className="font-bold text-slate-900">{t.status === "changes_requested" ? "Update and resubmit your work" : "Submit your work"}</h3>
          {LINKS.map((l) => {
            const level = t.requirements[l.key] ?? "optional";
            if (level === "not_needed") return null;
            return (
              <label key={l.key} className="block text-sm">
                <span className="mb-1 flex items-center gap-1.5 font-medium text-slate-700">
                  <l.icon className="h-4 w-4 text-slate-400" /> {l.label}
                  {level === "required" ? <span className="text-rose-600">*</span> : <span className="text-xs font-normal text-slate-400">(optional)</span>}
                </span>
                <input
                  type="url"
                  inputMode="url"
                  value={values[l.field]}
                  onChange={(e) => setValues((v) => ({ ...v, [l.field]: e.target.value }))}
                  placeholder={l.placeholder}
                  aria-invalid={!!errors[l.field]}
                  className={cn("w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20", errors[l.field] ? "border-rose-400" : "border-slate-300")}
                />
                {errors[l.field] && <span className="mt-1 block text-xs text-rose-600">{errors[l.field]}</span>}
              </label>
            );
          })}
          {shotLevel !== "not_needed" && (
            <ScreenshotEvidence
              base={base} config={config} value={shots} onChange={setShots}
              required={shotLevel === "required"} error={errors.screenshots} onBusyChange={setUploading}
            />
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Notes for your trainer <span className="text-xs font-normal text-slate-400">(optional)</span></span>
            <textarea
              rows={3}
              value={values.notes}
              onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </label>
          <Button type="submit" disabled={!!busy || uploading} className="w-full sm:w-auto">
            {busy === "submit" || uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} {uploading ? "Uploading screenshots…" : submitLabel}
          </Button>
          {t.status === "submitted" && <p className="text-xs text-slate-500">You can update your links until your trainer starts the review.</p>}
          {t.peer_review && t.status !== "submitted" && (
            <p className="text-xs text-slate-500">After you submit, two classmates review your work anonymously, then your trainer makes the final decision. You can't change it while it is being reviewed.</p>
          )}
        </form>
      ) : (
        <section className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
          <h3 className="font-bold text-slate-900">Your submission</h3>
          {t.status === "under_review" && <p className="text-slate-600">Your trainer is reviewing this submission.</p>}
          {t.status === "peer_review" && <p className="text-slate-600">Two classmates are reviewing your work anonymously.</p>}
          {t.status === "admin_review" && <p className="text-slate-600">Waiting for your trainer's final review.</p>}
          {LINKS.map((l) => sub?.[l.field] ? (
            <a key={l.key} href={sub[l.field]} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 break-all font-medium text-primary hover:underline">
              <l.icon className="h-4 w-4 shrink-0" /> {sub[l.field]}
            </a>
          ) : null)}
          {sub?.notes && <p className="whitespace-pre-line text-slate-600">{sub.notes}</p>}
          {!!sub?.screenshots.length && (
            <ul className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
              {sub.screenshots.map((x) => (
                <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer"><img src={x.url} alt="Submitted screenshot" className="aspect-video w-full rounded-lg border border-slate-200 object-cover" loading="lazy" /></a></li>
              ))}
            </ul>
          )}
        </section>
      )}

      {sub && sub.history.length > 0 && (
        <section>
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">Activity</h3>
          <ol className="mt-2 space-y-2 border-l-2 border-slate-100 pl-4">
            {[...sub.history].reverse().map((h, i) => (
              <li key={i} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={h.status} />
                  <span className="text-xs text-slate-400">{dateTimeText(h.at)}{h.attempt ? ` · attempt ${h.attempt}` : ""}</span>
                </div>
                {h.feedback && <p className="mt-1 whitespace-pre-line text-slate-600">{h.feedback}</p>}
              </li>
            ))}
          </ol>
          {sub.late && <p className="mt-2 text-xs text-amber-700">Submitted after the due date.</p>}
        </section>
      )}
    </div>
  );
}

/** Peer review progress and anonymous feedback on the student's own work. */
function PeerStatus({ task: t }: { task: CourseTask }) {
  const p = t.peer;
  if (!p) return null;
  return (
    <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
      <h3 className="flex items-center gap-1.5 text-sm font-bold text-indigo-900"><Users className="h-4 w-4" /> Peer review</h3>
      <p className="mt-1 text-sm text-slate-700">
        {p.assigned ? `${p.completed} of ${p.assigned} anonymous reviews done.` : "No classmates have been assigned yet."}
        {p.note ? ` ${p.note}` : ""} Your trainer makes the final decision.
      </p>
      {p.reviews.length > 0 && (
        <ul className="mt-3 space-y-2">
          {p.reviews.map((r, i) => (
            <li key={i} className="rounded-lg border border-white bg-white p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b className="text-slate-800">{r.label}</b>
                <span className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-0.5 text-amber-500">{Array.from({ length: 5 }, (_, n) => <Star key={n} className={cn("h-3.5 w-3.5", n < r.rating ? "fill-amber-400" : "text-slate-300")} />)}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", VERDICTS.find((v) => v.key === r.verdict)?.cls)}>{VERDICTS.find((v) => v.key === r.verdict)?.label}</span>
                </span>
              </div>
              <p className="mt-1.5 whitespace-pre-line text-slate-700">{r.remarks}</p>
              {r.suggestions && <p className="mt-1 text-slate-600"><b>Suggestion:</b> {r.suggestions}</p>}
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-slate-500">
                {CRITERIA.map((c) => <span key={c.key}>{c.label}: {r.criteria[c.key]}/5</span>)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
