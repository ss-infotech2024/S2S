// Assessment Results — final MCQ attempts (score, percentage, pass/fail, attempts remaining) and each
// student's learning progress (videos completed, practice MCQs solved, final status, learning points).
import { useEffect, useMemo, useState } from "react";
import { listRows, learningResults, learningProgress, Row } from "./store";

const when = (v?: string) => (v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

export default function AssessmentResults() {
  const [courses, setCourses] = useState<Row[]>([]);
  const [courseId, setCourseId] = useState("");
  const [tab, setTab] = useState<"final" | "progress">("final");
  const [results, setResults] = useState<Row[] | null>(null);
  const [progress, setProgress] = useState<{ videos_total: number; students: Row[] } | null>(null);
  const [q, setQ] = useState("");
  const [outcome, setOutcome] = useState<"" | "passed" | "failed">("");
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 5000) => { setToast(m); setTimeout(() => setToast(""), ms); };

  useEffect(() => {
    document.title = "Assessment Results · Skill Training Center Admin";
    listRows("courses").then((c) => { setCourses(c); setCourseId((c.find((x) => x.tasks_enabled) ?? c[0])?.id ?? ""); }).catch((e) => say(e.message));
  }, []);
  useEffect(() => {
    if (!courseId) return;
    setResults(null); setProgress(null);
    learningResults({ course_id: courseId }).then(setResults).catch((e) => { setResults([]); say(e.message); });
    learningProgress(courseId).then(setProgress).catch((e) => say(e.message));
  }, [courseId]);

  const shown = useMemo(() => (results ?? []).filter((r) =>
    (!outcome || (outcome === "passed" ? r.passed : !r.passed)) &&
    (!q || `${r.student_name} ${r.student_email} ${r.studentId} ${r.assessment_title}`.toLowerCase().includes(q.toLowerCase()))), [results, q, outcome]);
  const stats = useMemo(() => {
    const list = results ?? [];
    const students = new Set(list.map((r) => r.studentId));
    const passed = new Set(list.filter((r) => r.passed).map((r) => r.studentId));
    return { attempts: list.length, students: students.size, passed: passed.size, avg: list.length ? Math.round(list.reduce((n, r) => n + r.percent, 0) / list.length) : 0 };
  }, [results]);

  return (
    <>
      <header className="bar">
        <h2>Assessment Results</h2>
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label="Course">
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </header>
      <div className="cm-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "final"} className={tab === "final" ? "on" : ""} onClick={() => setTab("final")}>Final assessment attempts</button>
        <button role="tab" aria-selected={tab === "progress"} className={tab === "progress" ? "on" : ""} onClick={() => setTab("progress")}>Video &amp; MCQ progress</button>
      </div>

      {tab === "final" && (
        <>
          <div className="wv-stats">
            {[["Attempts", stats.attempts], ["Students attempted", stats.students], ["Students passed", stats.passed], ["Average score", `${stats.avg}%`]].map(([l, v]) => (
              <div key={l as string} className="wv-stat"><b>{v}</b><span>{l}</span></div>
            ))}
          </div>
          <div className="cm-tools">
            <input type="search" className="cm-q" placeholder="Search student or assessment…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
            <select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} aria-label="Result">
              <option value="">Passed and failed</option><option value="passed">Passed</option><option value="failed">Failed</option>
            </select>
          </div>
          {!results && <p className="crm-none">Loading…</p>}
          {results && !shown.length && <p className="empty">No final assessment attempts yet.</p>}
          {!!shown.length && (
            <div className="scroll">
              <table>
                <thead><tr><th>Student</th><th>Course</th><th>Assessment</th><th>Attempt</th><th>Score</th><th>Percentage</th><th>Result</th><th>Attempt date</th><th>Attempts left</th></tr></thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id}>
                      <td><b>{r.student_name || "Student"}</b><div className="crm-none">{r.student_email}</div></td>
                      <td>{r.course_title}</td>
                      <td>{r.assessment_title}</td>
                      <td>#{r.attempt_no}</td>
                      <td>{r.score}/{r.total} <span className="crm-none">({r.correct_count} correct)</span></td>
                      <td>{r.percent}%</td>
                      <td><span className={`tag ${r.passed ? "t-approved" : "t-rejected"}`}>{r.passed ? "Pass" : "Fail"}</span></td>
                      <td>{when(r.submitted_at)}</td>
                      <td>{r.remaining}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === "progress" && (
        <>
          {!progress && <p className="crm-none">Loading…</p>}
          {progress && !progress.students.length && <p className="empty">No students are assigned to this course yet.</p>}
          {progress && !!progress.students.length && (
            <div className="scroll">
              <table>
                <thead><tr><th>Student</th><th>Videos completed</th><th>Watch time</th><th>Practice questions solved</th><th>Practice attempts</th><th>Final</th><th>Learning points</th></tr></thead>
                <tbody>
                  {progress.students.map((s) => (
                    <tr key={s.studentId}>
                      <td><b>{s.name || "Student"}</b><div className="crm-none">{s.email}</div></td>
                      <td style={{ minWidth: 140 }}>
                        {s.videos_completed}/{progress.videos_total}
                        <div className="pbar"><i style={{ width: `${progress.videos_total ? Math.round((s.videos_completed / progress.videos_total) * 100) : 0}%` }} /></div>
                      </td>
                      <td>{s.watched_minutes} min</td>
                      <td>{s.practice_solved}/{s.practice_answered}</td>
                      <td>{s.practice_tries}</td>
                      <td>{s.final_attempts ? <><span className={`tag ${s.final_passed ? "t-approved" : "t-rejected"}`}>{s.final_passed ? "Passed" : "Not passed"}</span> <span className="crm-none">best {s.final_best}% · {s.final_attempts} attempt(s)</span></> : "—"}</td>
                      <td><b>{s.learning_points}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
