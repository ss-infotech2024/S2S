// Task Reviews — review student task submissions (approve / request changes) and see student-wise progress.
import { useEffect, useMemo, useState, FormEvent } from "react";
import { listRows, listTaskSubmissions, reviewTaskSubmission, getTaskProgress, setTaskPlan, Row, TaskReviewAction } from "./store";

const STATUS_LABEL: Record<string, string> = {
  not_started: "Not started", in_progress: "In progress", submitted: "Submitted", peer_review: "In peer review",
  admin_review: "Peer reviews done", under_review: "Under review", changes_requested: "Changes requested", approved: "Approved",
  rejected: "Rejected",
};
const TYPE_LABEL: Record<string, string> = { daily: "Daily task", weekly: "Weekly assignment", project: "Major project", final: "Final project" };
const FILTERS = [
  { key: "review", label: "Needs review" },
  { key: "peer_review", label: "In peer review" },
  { key: "changes_requested", label: "Changes requested" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "in_progress", label: "In progress" },
  { key: "", label: "All" },
];
// Peer review (if any) runs first; the trainer can still decide on work that is in peer review.
const REVIEW = ["submitted", "admin_review", "under_review"];
const DECIDABLE = [...REVIEW, "peer_review"];
const when = (v?: string) => (v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const taskWhere = (s: Row) => s.task_type === "daily" ? `Week ${s.task_week} · Day ${s.task_day}` : `Week ${s.task_week}`;

export default function TaskReviews() {
  const [courses, setCourses] = useState<Row[]>([]);
  const [courseId, setCourseId] = useState("");
  const [view, setView] = useState<"subs" | "progress">("subs");
  const [filter, setFilter] = useState("review");
  const [q, setQ] = useState("");
  const [subs, setSubs] = useState<Row[] | null>(null);
  const [progress, setProgress] = useState<{ total_tasks: number; students: Row[] } | null>(null);
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };

  useEffect(() => {
    document.title = "Task Reviews · Skill Training Center Admin";
    listRows("courses").then((c) => {
      const withTasks = c.filter((x) => x.tasks_enabled);
      setCourses(withTasks.length ? withTasks : c);
      setCourseId((withTasks[0] ?? c[0])?.id ?? "");
    }).catch((e) => say(`Could not load courses: ${e.message}`, 6000));
  }, []);

  const loadSubs = () => {
    if (!courseId) return;
    setSubs(null);
    listTaskSubmissions({ course_id: courseId }).then(setSubs).catch((e) => { setSubs([]); say(e.message, 6000); });
  };
  const switchPlan = async (s: Row) => {
    const to = s.plan === "8-week" ? "6-month" : "8-week";
    const msg = to === "6-month"
      ? `Move ${s.name || "this student"} to the full 6-month plan? All published tasks will count towards progress and the certificate. Nothing they submitted is lost.`
      : `Keep ${s.name || "this student"} on the original 8-week plan? Only the original tasks will count; the rest become optional.`;
    if (!confirm(msg)) return;
    try { await setTaskPlan(s.studentId, courseId, to); say(`Moved to the ${to} plan`); loadProgress(); }
    catch (e) { say(e instanceof Error ? e.message : "Could not change the plan", 6000); }
  };
  const loadProgress = () => {
    if (!courseId) return;
    setProgress(null);
    getTaskProgress(courseId).then(setProgress).catch((e) => say(e.message, 6000));
  };
  useEffect(() => { if (view === "subs") loadSubs(); else loadProgress(); }, [courseId, view]);

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (subs ?? [])
      .filter((s) => (filter === "review" ? REVIEW.includes(s.status) : !filter || s.status === filter))
      .filter((s) => !n || [s.student_name, s.student_email, s.studentId, s.task_title].join(" ").toLowerCase().includes(n))
      // Oldest submissions first in the review queue, newest first elsewhere.
      .sort((a, b) => filter === "review"
        ? String(a.submitted_at ?? "").localeCompare(String(b.submitted_at ?? ""))
        : String(b.submitted_at ?? b.started_at ?? "").localeCompare(String(a.submitted_at ?? a.started_at ?? "")));
  }, [subs, filter, q]);
  const reviewCount = (subs ?? []).filter((s) => REVIEW.includes(s.status)).length;

  return (
    <>
      <header className="bar">
        <h2>Task Reviews {view === "subs" && reviewCount ? <small>{reviewCount} to review</small> : null}</h2>
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label="Course">
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <button onClick={view === "subs" ? loadSubs : loadProgress}>Refresh</button>
      </header>

      <div className="cm-tools">
        <div className="cm-tabs" role="tablist" aria-label="View">
          <button role="tab" aria-selected={view === "subs"} className={view === "subs" ? "on" : ""} onClick={() => setView("subs")}>Submissions</button>
          <button role="tab" aria-selected={view === "progress"} className={view === "progress" ? "on" : ""} onClick={() => setView("progress")}>Student progress</button>
        </div>
        {view === "subs" && (
          <>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Status">
              {FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
            <input type="search" className="cm-q" placeholder="Search student or task…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          </>
        )}
      </div>

      {view === "subs" && (
        <div className="review-list">
          {!subs && <p className="crm-none">Loading…</p>}
          {subs && !shown.length && <p className="empty">{filter === "review" ? "Nothing waiting for review." : "No submissions match this filter."}</p>}
          {shown.map((s) => <Review key={s.id} sub={s} onDone={(m) => { say(m); loadSubs(); }} onError={(m) => say(m, 6000)} />)}
        </div>
      )}

      {view === "progress" && (
        <div className="scroll">
          {!progress && <p className="crm-none">Loading…</p>}
          {progress && (
            <table>
              <thead>
                <tr><th>Student</th><th>Day 1</th><th>Plan</th><th>Approved</th><th>Progress</th><th>Daily</th><th>Weekly</th><th>Projects</th><th>Final</th><th>To review</th><th>Changes</th><th>Last activity</th></tr>
              </thead>
              <tbody>
                {progress.students.sort((a, b) => b.percent - a.percent).map((s) => (
                  <tr key={s.studentId}>
                    <td><b>{s.name || "Student"}</b><div className="crm-none">{s.email} · {s.studentId}</div></td>
                    <td>{s.start_date ?? "—"}</td>
                    <td>
                      <span className={`tag${s.plan === "8-week" ? " t-under_review" : ""}`}>{s.plan === "8-week" ? "8-week (original)" : "6-month"}</span>
                      <button className="linkish" onClick={() => switchPlan(s)} style={{ marginLeft: 6 }}>{s.plan === "8-week" ? "Move to 6-month" : "Keep on 8-week"}</button>
                    </td>
                    <td>{s.approved}/{s.total}</td>
                    <td style={{ minWidth: 120 }}>
                      <div className="pbar"><i style={{ width: `${s.percent}%` }} /></div>
                      <span className="crm-none">{s.percent}%</span>
                    </td>
                    {["daily", "weekly", "project", "final"].map((t) => <td key={t}>{s.byType?.[t]?.approved ?? 0}/{s.byType?.[t]?.total ?? 0}</td>)}
                    <td>{REVIEW.reduce((n, k) => n + (s.byStatus?.[k] ?? 0), 0) || "—"}</td>
                    <td>{s.byStatus?.changes_requested || "—"}</td>
                    <td>{when(s.last_activity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {progress && !progress.students.length && <p className="empty">No students are assigned to this course yet. Assign it in Student Accounts.</p>}
        </div>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function Review({ sub, onDone, onError }: { sub: Row; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const reviewable = DECIDABLE.includes(sub.status);
  const who = sub.student_name || sub.student_email || "student";

  const act = async (action: TaskReviewAction) => {
    if ((action === "request_changes" || action === "reject") && !feedback.trim()) return onError("Write feedback so the student knows what to change.");
    setBusy(true);
    try {
      await reviewTaskSubmission(sub.id, { action, feedback: feedback.trim() });
      onDone(action === "approve" ? `Approved for ${who}` : action === "request_changes" ? `Changes requested from ${who}` : action === "reject" ? `Rejected ${who}'s submission` : "Marked as under review");
    } catch (e) { onError(e instanceof Error ? e.message : "Could not save"); }
    setBusy(false);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); act("approve"); };
  const links = [
    { label: "GitHub", url: sub.github_url, need: sub.requirements?.github },
    { label: "Live", url: sub.live_url, need: sub.requirements?.live_url },
    { label: "LinkedIn", url: sub.linkedin_url, need: sub.requirements?.linkedin },
  ].filter((l) => l.url || l.need === "required");

  return (
    <form className="lms-sub" onSubmit={submit}>
      <div className="lms-row">
        <b style={{ flex: 1 }}>{who} <span className="crm-none">· {sub.student_email} · {sub.studentId}</span></b>
        <span className={`tag t-${sub.status}`}>{STATUS_LABEL[sub.status] ?? sub.status}</span>
      </div>
      <div className="lms-row">
        <span style={{ flex: 1 }}><b>{sub.task_title}</b> <span className="crm-none">· {TYPE_LABEL[sub.task_type] ?? ""} · {taskWhere(sub)}</span></span>
        <span className="crm-none">Attempt {sub.attempt || 0} · {when(sub.submitted_at)}{sub.late ? " · late" : ""}</span>
      </div>
      {links.length > 0 && (
        <div className="lms-row links">
          {links.map((l) => l.url
            ? <a key={l.label} href={l.url} target="_blank" rel="noreferrer">{l.label} ↗</a>
            : <span key={l.label} className="crm-none">{l.label}: missing</span>)}
        </div>
      )}
      {!!sub.screenshots?.length && (
        <div className="shots">
          {sub.screenshots.map((x: Row) => <a key={x.url} href={x.url} target="_blank" rel="noreferrer"><img src={x.url} alt="Screenshot" loading="lazy" /></a>)}
        </div>
      )}
      {sub.notes && <pre>{sub.notes}</pre>}
      {sub.peer_review_note && <p className="crm-none">{sub.peer_review_note}</p>}
      {sub.status === "peer_review" && <p className="crm-none">Peer reviews are still open — see Weekly Verification for the reviews and reviewer accuracy.</p>}
      {sub.feedback && !reviewable && <p className="crm-none">Last feedback: {sub.feedback}</p>}
      {(sub.history ?? []).length > 1 && (
        <details>
          <summary className="crm-none">History ({sub.history.length})</summary>
          <ol className="history">
            {sub.history.map((h: Row, i: number) => (
              <li key={i}><b>{STATUS_LABEL[h.status] ?? h.status}</b> · {when(h.at)}{h.feedback ? ` — ${h.feedback}` : ""}</li>
            ))}
          </ol>
        </details>
      )}
      {reviewable && (
        <>
          <textarea rows={2} placeholder="Feedback for the student (required to request changes or reject)" value={feedback} onChange={(e) => setFeedback(e.target.value)} aria-label="Feedback" />
          <div className="lms-row">
            {sub.status !== "under_review" && <button type="button" onClick={() => act("start_review")} disabled={busy}>Start review</button>}
            <button type="button" className="danger" onClick={() => act("reject")} disabled={busy} title="Not genuine / suspicious">Reject</button>
            <button type="button" className="danger" onClick={() => act("request_changes")} disabled={busy}>Request changes</button>
            <button className="primary" disabled={busy}>Approve</button>
          </div>
        </>
      )}
    </form>
  );
}
