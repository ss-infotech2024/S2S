// Peer Review Management — reviewer performance (accuracy, status, flags) with suspend / restore / flag / penalty,
// every review assignment, and the audit log. Identities are shown here only; students see anonymous labels.
import { useEffect, useState } from "react";
import { listRows, listReviewers, reviewerAction, listPeerAssignments, listAuditLogs, Row } from "./store";

type Tab = "reviewers" | "assignments" | "audit";
const when = (v?: string) => (v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");
const VERDICT: Record<string, string> = { genuine: "Genuine", needs_improvement: "Needs improvement", suspicious: "Suspicious" };
const STATUS_TAG: Record<string, string> = { active: "t-approved", warned: "t-under_review", restricted: "t-changes_requested", suspended: "t-rejected" };

function Pager({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="lms-row pager">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)}>← Previous</button>
      <span className="crm-none">Page {page} of {pages} · {total} total</span>
      <button disabled={page >= pages} onClick={() => onPage(page + 1)}>Next →</button>
    </div>
  );
}

export default function PeerReviews() {
  const [tab, setTab] = useState<Tab>("reviewers");
  const [courses, setCourses] = useState<Row[]>([]);
  const [courseId, setCourseId] = useState("");
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };

  useEffect(() => {
    document.title = "Peer Review Management · Skill Training Center Admin";
    listRows("courses").then((c) => setCourses(c.filter((x) => x.tasks_enabled))).catch((e) => say(e.message, 6000));
  }, []);

  return (
    <>
      <header className="bar">
        <h2>Peer Review Management</h2>
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label="Course">
          <option value="">All courses</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </header>
      <div className="cm-tabs" role="tablist">
        {([["reviewers", "Reviewer performance"], ["assignments", "Review assignments"], ["audit", "Audit log"]] as [Tab, string][]).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === "reviewers" && <Reviewers courseId={courseId} say={say} />}
      {tab === "assignments" && <Assignments courseId={courseId} say={say} />}
      {tab === "audit" && <Audit say={say} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function Reviewers({ courseId, say }: { courseId: string; say: (m: string, ms?: number) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const load = () => { listReviewers(courseId || undefined).then(setRows).catch((e) => say(e.message, 6000)); };
  useEffect(load, [courseId]);

  const act = async (r: Row, action: "suspend" | "restore" | "flag" | "unflag" | "penalty") => {
    let reason = "";
    let points: number | undefined;
    if (action === "penalty") {
      const p = prompt(`Points to deduct from ${r.name}:`, "10");
      if (!p) return;
      points = Number(p);
      if (!Number.isFinite(points) || points <= 0) return say("Enter a positive number of points.");
    }
    if (action !== "unflag") {
      reason = prompt(action === "restore" ? `Note for restoring ${r.name} (optional):` : `Reason for ${action === "suspend" ? "suspending" : action === "flag" ? "flagging" : "penalising"} ${r.name} (kept in the audit log):`) ?? "";
      if (action !== "restore" && !reason.trim()) return;
    }
    try {
      await reviewerAction(r.studentId, { action, reason: reason.trim(), points });
      say({ suspend: "Review privileges suspended", restore: "Review privileges restored", flag: "Student flagged", unflag: "Flag cleared", penalty: "Penalty applied" }[action]);
      load();
    } catch (e) { say(e instanceof Error ? e.message : "Could not update", 6000); }
  };

  if (!rows) return <p className="crm-none">Loading…</p>;
  const shown = rows.filter((r) => !q || `${r.name} ${r.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="cm-tools"><input placeholder="Search students" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" /></div>
      {!shown.length && <p className="empty">No students yet.</p>}
      {!!shown.length && (
        <div className="scroll">
          <table>
            <thead><tr><th>Student</th><th>Status</th><th>Accuracy</th><th>Reviews</th><th>Correct / incorrect</th><th>Expired</th><th>Open</th><th>Actions</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.studentId}>
                  <td>
                    <b>{r.name || "Student"}</b><div className="crm-none">{r.email}</div>
                    {r.flagged_for_investigation && <div className="tag t-changes_requested" title={r.flag_reason}>Flagged: {r.flag_reason || "investigation"}</div>}
                    {r.flagged_for_suspension && <div className="tag t-rejected">Consider suspension</div>}
                  </td>
                  <td><span className={`tag ${STATUS_TAG[r.status] ?? ""}`}>{r.credibility}</span></td>
                  <td>{r.accuracy === null ? "—" : `${r.accuracy}%`}</td>
                  <td>{r.reviews_completed}</td>
                  <td>{r.correct} / {r.incorrect}</td>
                  <td>{r.expired}</td>
                  <td>{r.pending}</td>
                  <td className="actions">
                    {r.status === "suspended" || r.status === "restricted"
                      ? <button onClick={() => act(r, "restore")}>Restore</button>
                      : <button className="danger" onClick={() => act(r, "suspend")}>Suspend reviewing</button>}
                    <button onClick={() => act(r, r.flagged_for_investigation ? "unflag" : "flag")}>{r.flagged_for_investigation ? "Clear flag" : "Flag"}</button>
                    <button className="danger" onClick={() => act(r, "penalty")}>Penalty</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="crm-none">Suspending or restricting only stops peer reviewing — students can always submit their own tasks. Nobody is suspended automatically.</p>
    </>
  );
}

function Assignments({ courseId, say }: { courseId: string; say: (m: string, ms?: number) => void }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; page: number; limit: number; items: Row[] } | null>(null);
  useEffect(() => { setPage(1); }, [courseId, status]);
  useEffect(() => {
    listPeerAssignments({ course_id: courseId || undefined, status: status || undefined, page, limit: 25 }).then(setData).catch((e) => say(e.message, 6000));
  }, [courseId, status, page]);

  return (
    <>
      <div className="cm-tools">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All assignments</option>
          <option value="pending">Pending</option>
          <option value="submitted">Submitted</option>
          <option value="expired">Expired</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
      {!data && <p className="crm-none">Loading…</p>}
      {data && !data.items.length && <p className="empty">No review assignments yet.</p>}
      {data && !!data.items.length && (
        <>
          <div className="scroll">
            <table>
              <thead><tr><th>Task</th><th>Reviewer</th><th>Reviewing</th><th>Status</th><th>Due</th><th>Review</th></tr></thead>
              <tbody>
                {data.items.map((x) => (
                  <tr key={x.id}>
                    <td>{x.task_day ? `Day ${x.task_day}: ` : ""}{x.task_title}<div className="crm-none">Attempt {x.attempt}</div></td>
                    <td>{x.reviewer_name || x.reviewer_id}</td>
                    <td>{x.author_name || x.author_id}</td>
                    <td><span className={`tag ${x.status === "submitted" ? "t-approved" : x.status === "pending" ? "t-under_review" : "t-changes_requested"}`}>{x.status}</span></td>
                    <td>{when(x.due_at)}</td>
                    <td>{x.review ? <>{x.review.rating}/5 · {VERDICT[x.review.verdict]}{x.review.judgement && <div className="crm-none">Judged: {x.review.judgement}</div>}</> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
        </>
      )}
    </>
  );
}

function Audit({ say }: { say: (m: string, ms?: number) => void }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; page: number; limit: number; items: Row[] } | null>(null);
  useEffect(() => { listAuditLogs({ page, limit: 50 }).then(setData).catch((e) => say(e.message, 6000)); }, [page]);

  if (!data) return <p className="crm-none">Loading…</p>;
  if (!data.items.length) return <p className="empty">Nothing logged yet.</p>;
  return (
    <>
      <div className="scroll">
        <table>
          <thead><tr><th>When</th><th>Action</th><th>By</th><th>Student</th><th>Details</th></tr></thead>
          <tbody>
            {data.items.map((x) => (
              <tr key={x.id}>
                <td>{when(x.at)}</td>
                <td><b>{String(x.action).replace(/_/g, " ")}</b></td>
                <td>{x.actor}</td>
                <td>{x.student_name || x.studentId || "—"}</td>
                <td className="crm-none" style={{ maxWidth: 420 }}>{x.details ? Object.entries(x.details).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(" · ") : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={data.page} total={data.total} limit={data.limit} onPage={setPage} />
    </>
  );
}
