// Weekly Task Verification — the trainer's final review of a week's submissions, with screenshots,
// GitHub links, anonymous peer reviews (identities visible here only), reviewer accuracy and bulk approval.
import { useEffect, useMemo, useState } from "react";
import { listRows, getWeeklyVerification, reviewTaskSubmission, bulkApprove, reviewerAction, Row, TaskReviewAction } from "./store";

const STATUS_LABEL: Record<string, string> = {
  not_started: "Not started", in_progress: "In progress", submitted: "Submitted", peer_review: "In peer review",
  admin_review: "Awaiting decision", under_review: "Under review", changes_requested: "Changes requested",
  approved: "Approved", rejected: "Rejected",
};
const VERDICT: Record<string, string> = { genuine: "Genuine", needs_improvement: "Needs improvement", suspicious: "Suspicious" };
const DECIDE = ["submitted", "peer_review", "admin_review", "under_review"];
const when = (v?: string) => (v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");

export default function WeeklyVerification() {
  const [courses, setCourses] = useState<Row[]>([]);
  const [courseId, setCourseId] = useState("");
  const [week, setWeek] = useState<number | undefined>();
  const [data, setData] = useState<Row | null>(null);
  const [filter, setFilter] = useState("decide");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };

  useEffect(() => {
    document.title = "Weekly Task Verification · Skill Training Center Admin";
    listRows("courses").then((c) => {
      const withTasks = c.filter((x) => x.tasks_enabled);
      setCourses(withTasks);
      setCourseId(withTasks[0]?.id ?? "");
    }).catch((e) => say(e.message, 6000));
  }, []);

  const load = () => {
    if (!courseId) return;
    setData(null);
    getWeeklyVerification(courseId, week).then((d) => { setData(d); setWeek(d.week); setSelected(new Set()); }).catch((e) => say(e.message, 6000));
  };
  useEffect(load, [courseId, week]);

  const subs: Row[] = useMemo(() => {
    const list: Row[] = data?.submissions ?? [];
    return list
      .filter((s) => filter === "all" || (filter === "decide" ? DECIDE.includes(s.status) : filter === "suspicious" ? s.status === "rejected" || s.peer_flag_suspicious : s.status === filter))
      .sort((a, b) => (a.task?.day ?? 99) - (b.task?.day ?? 99) || String(a.submitted_at).localeCompare(String(b.submitted_at)));
  }, [data, filter]);

  const doBulk = async () => {
    if (!selected.size || !confirm(`Approve ${selected.size} submission(s)? Peer review accuracy will be judged automatically from each verdict.`)) return;
    try {
      const r = await bulkApprove([...selected]);
      say(`Approved ${r.approved.length}${r.skipped.length ? ` · skipped ${r.skipped.length}: ${r.skipped[0].reason}` : ""}`, 7000);
      load();
    } catch (e) { say(e instanceof Error ? e.message : "Could not approve", 6000); }
  };
  const flag = async (s: Row) => {
    const flagged = s.flagged_for_investigation;
    const reason = flagged ? "Cleared" : prompt(`Why flag ${s.name} for investigation?`);
    if (!reason) return;
    try { await reviewerAction(s.studentId, { action: flagged ? "unflag" : "flag", reason }); say(flagged ? "Flag cleared" : "Student flagged for investigation"); load(); }
    catch (e) { say(e instanceof Error ? e.message : "Could not update", 6000); }
  };

  const st = data?.stats;
  return (
    <>
      <header className="bar">
        <h2>Weekly Task Verification {data?.week_title ? <small>Week {data.week}: {data.week_title}</small> : null}</h2>
        <select value={courseId} onChange={(e) => { setCourseId(e.target.value); setWeek(undefined); }} aria-label="Course">
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <select value={week ?? ""} onChange={(e) => setWeek(Number(e.target.value))} aria-label="Week">
          {(data?.weeks ?? []).map((w: number) => <option key={w} value={w}>Week {w}</option>)}
        </select>
        <button onClick={load}>Refresh</button>
      </header>
      {!courses.length && <p className="empty">No task-based courses yet. Turn on task-based learning for a course in Courses.</p>}
      {courseId && !data && <p className="crm-none">Loading…</p>}

      {data && st && (
        <>
          <div className="wv-stats">
            {[
              ["Students", st.students], ["In peer review", st.in_peer_review], ["Awaiting decision", st.pending_admin],
              ["Peer reviews done", st.peer_reviews_completed], ["Approved", st.approved], ["Changes requested", st.changes_requested],
              ["Suspicious", st.suspicious], ["Week completion", `${st.completion_percent}%`],
            ].map(([label, value]) => <div key={label as string} className="wv-stat"><b>{value}</b><span>{label}</span></div>)}
          </div>

          <details className="lms-box" open={data.students.length <= 30}>
            <summary><b>Students this week</b> <span className="crm-none">({data.students.length})</span></summary>
            <div className="scroll">
              <table className="wv-matrix">
                <thead>
                  <tr>
                    <th>Student</th>
                    {data.tasks.map((t: Row) => <th key={t.id} title={t.title}>{t.type === "daily" ? `D${t.day}` : t.type === "weekly" ? "WA" : t.type === "final" ? "Final" : "Proj"}</th>)}
                    <th>Approved</th><th>Reviewer</th><th />
                  </tr>
                </thead>
                <tbody>
                  {data.students.map((s: Row) => (
                    <tr key={s.studentId}>
                      <td><b>{s.name || "Student"}</b>{s.flagged_for_investigation && <span className="tag t-changes_requested" style={{ marginLeft: 6 }}>Flagged</span>}<div className="crm-none">{s.email}</div></td>
                      {data.tasks.map((t: Row) => <td key={t.id}><i className={`dot d-${s.statuses[t.id]}`} title={`${t.title}: ${STATUS_LABEL[s.statuses[t.id]] ?? s.statuses[t.id]}`} /></td>)}
                      <td>{s.approved}/{s.total}</td>
                      <td>{s.reputation.accuracy === null ? "—" : `${s.reputation.accuracy}%`} <span className="crm-none">{s.reputation.credibility}</span></td>
                      <td><button onClick={() => flag(s)}>{s.flagged_for_investigation ? "Clear flag" : "Flag"}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="crm-none legend">
              {["approved", "admin_review", "peer_review", "changes_requested", "rejected", "in_progress", "not_started"].map((k) => <span key={k}><i className={`dot d-${k}`} /> {STATUS_LABEL[k]}</span>)}
            </p>
          </details>

          <div className="cm-tools">
            <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show">
              <option value="decide">Needs a decision</option>
              <option value="admin_review">Peer reviews complete</option>
              <option value="peer_review">Still in peer review</option>
              <option value="suspicious">Suspicious</option>
              <option value="changes_requested">Changes requested</option>
              <option value="approved">Approved</option>
              <option value="all">All submissions</option>
            </select>
            {selected.size > 0 && <button className="primary" onClick={doBulk}>Approve selected ({selected.size})</button>}
          </div>

          <div className="review-list">
            {!subs.length && <p className="empty">Nothing here for this week.</p>}
            {subs.map((s) => (
              <Decision
                key={s.id} sub={s}
                selected={selected.has(s.id)}
                onSelect={(on) => setSelected((p) => { const n = new Set(p); if (on) n.add(s.id); else n.delete(s.id); return n; })}
                onDone={(m) => { say(m); load(); }} onError={(m) => say(m, 6000)}
              />
            ))}
          </div>
        </>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function Decision({ sub, selected, onSelect, onDone, onError }: {
  sub: Row; selected: boolean; onSelect: (on: boolean) => void; onDone: (m: string) => void; onError: (m: string) => void;
}) {
  const [feedback, setFeedback] = useState("");
  const [judgements, setJudgements] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const open = DECIDE.includes(sub.status);
  const current: Row[] = (sub.reviews ?? []).filter((r: Row) => r.attempt === sub.attempt);
  const older: Row[] = (sub.reviews ?? []).filter((r: Row) => r.attempt !== sub.attempt);

  const act = async (action: TaskReviewAction) => {
    if ((action === "request_changes" || action === "reject") && !feedback.trim()) return onError("Write feedback so the student knows what to change.");
    setBusy(true);
    try {
      const chosen = Object.fromEntries(Object.entries(judgements).filter(([, v]) => v));
      const r = await reviewTaskSubmission(sub.id, { action, feedback: feedback.trim(), judgements: chosen });
      onDone(action === "approve" ? `Approved${r.points_awarded ? ` · +${r.points_awarded} points` : ""}` : action === "reject" ? "Rejected as suspicious" : action === "start_review" ? "Marked as under review" : "Changes requested");
    } catch (e) { onError(e instanceof Error ? e.message : "Could not save"); }
    setBusy(false);
  };

  return (
    <article className={`lms-sub${sub.peer_flag_suspicious || sub.status === "rejected" ? " suspicious" : ""}`}>
      <div className="lms-row">
        {open && <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label="Select for bulk approval" />}
        <b style={{ flex: 1 }}>{sub.student.name || "Student"} <span className="crm-none">· {sub.student.email} · {sub.studentId}</span></b>
        {sub.peer_flag_suspicious && <span className="tag t-rejected">Peer marked suspicious</span>}
        <span className={`tag t-${sub.status}`}>{STATUS_LABEL[sub.status] ?? sub.status}</span>
      </div>
      <div className="lms-row">
        <span style={{ flex: 1 }}><b>{sub.task?.day ? `Day ${sub.task.day}: ` : ""}{sub.task?.title}</b></span>
        <span className="crm-none">Attempt {sub.attempt} · {when(sub.submitted_at)}{sub.late ? " · late" : ""}{sub.points_awarded ? ` · ${sub.points_awarded} pts` : ""}</span>
      </div>
      <div className="lms-row links">
        {sub.github_url && <a href={sub.github_url} target="_blank" rel="noreferrer">GitHub ↗</a>}
        {sub.live_url && <a href={sub.live_url} target="_blank" rel="noreferrer">Live ↗</a>}
        {sub.linkedin_url && <a href={sub.linkedin_url} target="_blank" rel="noreferrer">LinkedIn ↗</a>}
      </div>
      {!!sub.screenshots?.length && (
        <div className="shots">
          {sub.screenshots.map((x: Row) => <a key={x.url} href={x.url} target="_blank" rel="noreferrer" title={x.source === "github" ? "GitHub screenshot" : `Uploaded (${x.provider})`}><img src={x.url} alt="Screenshot" loading="lazy" /></a>)}
        </div>
      )}
      {sub.notes && <pre>{sub.notes}</pre>}
      {sub.peer_review_note && <p className="crm-none">{sub.peer_review_note}</p>}

      {(sub.assignments ?? []).length > 0 && (
        <p className="crm-none">Reviewers: {sub.assignments.map((a: Row) => `${a.reviewer.name || a.reviewer.studentId} (${a.status})`).join(" · ")}</p>
      )}
      {current.length > 0 && (
        <div className="scroll">
          <table>
            <thead><tr><th>Reviewer</th><th>Accuracy</th><th>Rating</th><th>Verdict</th><th>Remarks</th>{open && <th>Was this review right?</th>}{!open && <th>Judged</th>}</tr></thead>
            <tbody>
              {current.map((r) => (
                <tr key={r.id}>
                  <td><b>{r.reviewer.name}</b><div className="crm-none">{r.reviewer.email}</div></td>
                  <td>{r.reviewer_reputation.accuracy === null ? "—" : `${r.reviewer_reputation.accuracy}%`}<div className="crm-none">{r.reviewer_reputation.credibility}</div></td>
                  <td>{r.rating}/5<div className="crm-none">{Object.values(r.criteria ?? {}).join(" · ")}</div></td>
                  <td><span className={`tag ${r.verdict === "suspicious" ? "t-rejected" : r.verdict === "genuine" ? "t-approved" : "t-under_review"}`}>{VERDICT[r.verdict]}</span></td>
                  <td style={{ maxWidth: 360 }}>{r.remarks}{r.suggestions && <div className="crm-none">Suggestion: {r.suggestions}</div>}</td>
                  {open ? (
                    <td>
                      <select value={judgements[r.id] ?? ""} onChange={(e) => setJudgements((p) => ({ ...p, [r.id]: e.target.value }))} aria-label="Judgement">
                        <option value="">Auto (approve → {r.suggested.approve}, changes → {r.suggested.request_changes}, reject → {r.suggested.reject})</option>
                        <option value="correct">Correct (+points)</option>
                        <option value="incorrect">Incorrect (−points)</option>
                        <option value="neutral">Neutral (no change)</option>
                      </select>
                    </td>
                  ) : <td>{r.judgement ?? "—"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {older.length > 0 && <p className="crm-none">{older.length} review(s) on earlier attempts are kept in the history.</p>}

      {open && (
        <>
          <textarea rows={2} placeholder="Feedback for the student (required to request changes or reject)" value={feedback} onChange={(e) => setFeedback(e.target.value)} aria-label="Feedback" />
          <div className="lms-row">
            {sub.status !== "under_review" && <button type="button" onClick={() => act("start_review")} disabled={busy}>Start review</button>}
            <button type="button" className="danger" onClick={() => act("reject")} disabled={busy} title="Mark as suspicious / not genuine">Reject (suspicious)</button>
            <button type="button" className="danger" onClick={() => act("request_changes")} disabled={busy}>Request changes</button>
            <button type="button" className="primary" onClick={() => act("approve")} disabled={busy}>Approve</button>
          </div>
        </>
      )}
      {!open && sub.feedback && <p className="crm-none">Feedback: {sub.feedback}</p>}
    </article>
  );
}
