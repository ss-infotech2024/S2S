// Points & Leaderboard — per-course ranking, each student's full transaction history and manual adjustments.
// Task points are added automatically on approval (once per task); adjustments here are logged with a reason.
import { FormEvent, useEffect, useState } from "react";
import { listRows, getPointsBoard, getPointTransactions, adjustPoints, Row } from "./store";

const KIND_LABEL: Record<string, string> = {
  daily_approved: "Daily task approved", weekly_approved: "Weekly assignment approved", project_approved: "Major project approved",
  final_approved: "Final project approved", review_correct: "Accurate peer review", review_incorrect: "Inaccurate peer review",
  admin_adjustment: "Manual adjustment", admin_penalty: "Penalty",
  video_completed: "Video completed", mcq_practice_correct: "Practice MCQ — correct answer", mcq_final_correct: "Final MCQ — correct answer",
};
const when = (v?: string) => (v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

export default function Points() {
  const [courses, setCourses] = useState<Row[]>([]);
  const [courseId, setCourseId] = useState("");
  const [board, setBoard] = useState<Row[] | null>(null);
  const [student, setStudent] = useState<Row | null>(null);
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };

  useEffect(() => {
    document.title = "Points & Leaderboard · Skill Training Center Admin";
    listRows("courses").then((c) => setCourses(c.filter((x) => x.tasks_enabled))).catch((e) => say(e.message, 6000));
  }, []);
  const load = () => { setBoard(null); getPointsBoard(courseId || undefined).then(setBoard).catch((e) => say(e.message, 6000)); };
  useEffect(load, [courseId]);

  return (
    <>
      <header className="bar">
        <h2>Points &amp; Leaderboard</h2>
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label="Course">
          <option value="">All courses</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </header>
      <p className="crm-none">Task points are added automatically when you approve work — each task counts once. Change the values in LMS Settings.</p>
      <div className="points-layout">
        <section>
          {!board && <p className="crm-none">Loading…</p>}
          {board && !board.length && <p className="empty">No students on this course yet.</p>}
          {board && !!board.length && (
            <div className="scroll">
              <table>
                <thead><tr><th>#</th><th>Student</th><th>Points</th></tr></thead>
                <tbody>
                  {board.map((r) => (
                    <tr key={r.studentId} className={student?.studentId === r.studentId ? "sel" : ""} onClick={() => setStudent(r)} style={{ cursor: "pointer" }}>
                      <td>{r.rank}</td>
                      <td><b>{r.name || "Student"}</b><div className="crm-none">{r.email}</div></td>
                      <td><b>{r.points}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section>
          {student
            ? <StudentPoints key={student.studentId} student={student} courseId={courseId} onChanged={() => { say("Points updated"); load(); }} say={say} />
            : <p className="empty">Choose a student to see their point history or adjust points.</p>}
        </section>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function StudentPoints({ student, courseId, onChanged, say }: { student: Row; courseId: string; onChanged: () => void; say: (m: string, ms?: number) => void }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; items: Row[] } | null>(null);
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => { getPointTransactions(student.studentId, page).then(setData).catch((e) => say(e.message, 6000)); };
  useEffect(load, [student.studentId, page]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(points);
    if (!Number.isInteger(n) || n === 0) return say("Enter a whole number of points, e.g. 20 or -10.");
    if (!reason.trim()) return say("Write a reason for the record.");
    setBusy(true);
    try {
      await adjustPoints({ studentId: student.studentId, points: n, reason: reason.trim(), course_id: courseId || undefined });
      setPoints(""); setReason(""); setPage(1); load(); onChanged();
    } catch (err) { say(err instanceof Error ? err.message : "Could not adjust", 6000); }
    setBusy(false);
  };

  const pages = data ? Math.max(1, Math.ceil(data.total / 20)) : 1;
  return (
    <div className="lms-box">
      <h3>{student.name || "Student"} <small className="crm-none">{student.email}</small></h3>
      <form className="lms-row" onSubmit={submit}>
        <input type="number" placeholder="± points" value={points} onChange={(e) => setPoints(e.target.value)} style={{ width: 110 }} aria-label="Points" />
        <input placeholder="Reason (kept in the history)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ flex: 1 }} aria-label="Reason" />
        <button className="primary" disabled={busy}>Adjust</button>
      </form>
      {!data && <p className="crm-none">Loading…</p>}
      {data && !data.items.length && <p className="crm-none">No points yet.</p>}
      {data && !!data.items.length && (
        <table>
          <thead><tr><th>When</th><th>Reason</th><th>Points</th></tr></thead>
          <tbody>
            {data.items.map((t) => (
              <tr key={t.id}>
                <td>{when(t.created_at)}</td>
                <td>{KIND_LABEL[t.kind] ?? t.kind}{t.note && <div className="crm-none">{t.note}</div>}</td>
                <td style={{ color: t.points >= 0 ? "#047857" : "#be123c", fontWeight: 700 }}>{t.points > 0 ? "+" : ""}{t.points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {pages > 1 && (
        <div className="lms-row pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>← Newer</button>
          <span className="crm-none">Page {page} of {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)}>Older →</button>
        </div>
      )}
    </div>
  );
}
