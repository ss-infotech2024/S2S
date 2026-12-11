// MCQ Management — practice MCQs (unlimited attempts) and final assessments (3 attempts, 24 hours apart)
// for a course. An assessment sits in a week/module sequence; "Place after" inserts it between videos.
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, ClipboardList, Copy, GraduationCap, Plus, Trash2 } from "lucide-react";
import { listRows, listLearning, saveAssessment, deleteAssessment, Row, LearningItem } from "./store";

type Q = { id?: string; text: string; options: string[]; correct: number; explanation: string; points: number };
const blankQ = (points: number): Q => ({ text: "", options: ["", "", "", ""], correct: 0, explanation: "", points });

export default function McqManagement() {
  const [params, setParams] = useSearchParams();
  const [courses, setCourses] = useState<Row[]>([]);
  const [items, setItems] = useState<LearningItem[] | null>(null);
  const [kind, setKind] = useState<"all" | "practice" | "final">("all");
  const [editing, setEditing] = useState<Row | null>(null);
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };
  const courseId = params.get("course") ?? "";
  const course = courses.find((c) => c.id === courseId);

  useEffect(() => {
    document.title = "MCQ Management · Skill Training Center Admin";
    listRows("courses").then((c) => {
      setCourses(c);
      if (!params.get("course") && c.length) setParams({ course: (c.find((x) => x.tasks_enabled) ?? c[0]).id }, { replace: true });
    }).catch((e) => say(e.message, 6000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const load = () => {
    if (!courseId) return;
    listLearning(courseId).then((r) => {
      setItems(r.items);
      const edit = params.get("edit");
      const found = edit && r.items.find((i) => i.id === edit);
      if (found) setEditing(found);
    }).catch((e) => { setItems([]); say(e.message, 6000); });
  };
  useEffect(() => { setItems(null); load(); }, [courseId]);

  const tests = (items ?? []).filter((i) => i.kind !== "video" && (kind === "all" || i.kind === kind));
  const remove = async (t: LearningItem) => {
    if (!confirm(`Delete "${t.title}"?`)) return;
    try { await deleteAssessment(t.id); say("Assessment deleted"); load(); } catch (e) { say(e instanceof Error ? e.message : "Could not delete", 6000); }
  };
  const closeEditor = () => { setEditing(null); if (params.get("edit")) setParams({ course: courseId }, { replace: true }); };

  return (
    <>
      <header className="bar">
        <h2>MCQ Management <small>{items ? `${tests.length} assessments` : "Loading…"}</small></h2>
        <select value={courseId} onChange={(e) => setParams({ course: e.target.value })} aria-label="Course">
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <button onClick={() => setEditing({ course_id: courseId, kind: "practice", title: "", description: "", week: 1, module: "", published: false, questions: [blankQ(2)], final: { question_count: 0, marks_per_question: 1, pass_percent: 60 } })} disabled={!courseId}><ClipboardList size={15} /> New practice MCQ</button>
        <button className="primary" onClick={() => setEditing({ course_id: courseId, kind: "final", title: "", description: "", week: 26, module: "", published: false, questions: [blankQ(0)], final: { question_count: 0, marks_per_question: 1, pass_percent: 60 } })} disabled={!courseId}><GraduationCap size={15} /> New final assessment</button>
      </header>
      <p className="crm-none schedule-note">
        <b>Practice MCQs</b>: unlimited attempts, no time limit; each question's points are given the first time it's answered correctly.{" "}
        <b>Final assessments</b>: 3 attempts, at least 24 hours apart (server time), with random question and option order. Students never see correct answers before submitting.
      </p>
      <div className="cm-tabs" role="tablist">
        {(["all", "practice", "final"] as const).map((k) => (
          <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>
            {k === "all" ? "All" : k === "practice" ? "Practice MCQs" : "Final assessments"}
          </button>
        ))}
      </div>
      {!items && <p className="crm-none">Loading…</p>}
      {items && !tests.length && <p className="empty">No assessments yet. Create a practice MCQ or a final assessment.</p>}
      {!!tests.length && (
        <div className="scroll">
          <table>
            <thead><tr><th>Assessment</th><th>Type</th><th>Where</th><th>Questions</th><th>Rules</th><th>Status</th><th /></tr></thead>
            <tbody>
              {tests.map((t) => (
                <tr key={t.id} className={t.published ? "" : "muted"}>
                  <td><button className="linkish" onClick={() => setEditing(t)}>{t.title}</button></td>
                  <td>{t.kind === "final" ? "Final" : "Practice"}</td>
                  <td>Week {t.week} · {t.module}</td>
                  <td>{(t.questions ?? []).length}</td>
                  <td className="crm-none">{t.kind === "final" ? `${t.final?.question_count || (t.questions ?? []).length} asked · ${t.final?.marks_per_question} mark(s) each · pass ${t.final?.pass_percent}%` : "Unlimited attempts"}</td>
                  <td><span className={`tag${t.published ? " on" : ""}`}>{t.published ? "Published" : "Draft"}</span></td>
                  <td className="act">
                    <button onClick={() => setEditing(t)}>Edit</button>
                    <button className="danger" onClick={() => remove(t)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="crm-none" style={{ marginTop: 12 }}>To change the order of videos and MCQs in a module, use <Link to={`/videos?course=${courseId}`}>Video Management</Link>. Results are in <Link to="/assessment-results">Assessment Results</Link>.</p>

      {editing && (
        <AssessmentForm
          row={editing}
          items={items ?? []}
          weeks={(course?.task_weeks ?? []).map((w: Row) => Number(w.number))}
          onClose={closeEditor}
          onSaved={(m) => { say(m); closeEditor(); load(); }}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function AssessmentForm({ row, items, weeks, onClose, onSaved }: { row: Row; items: LearningItem[]; weeks: number[]; onClose: () => void; onSaved: (m: string) => void }) {
  const [v, setV] = useState<Row>({ ...row, final: row.final ?? { question_count: 0, marks_per_question: 1, pass_percent: 60 } });
  const [qs, setQs] = useState<Q[]>(() => (row.questions ?? []).map((q: Q) => ({ ...q, options: [...q.options] })));
  const [after, setAfter] = useState<string>("end");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string, val: unknown) => setV((p) => ({ ...p, [k]: val }));
  const setFinal = (k: string, val: number) => setV((p) => ({ ...p, final: { ...p.final, [k]: val } }));
  const setQ = (i: number, patch: Partial<Q>) => setQs((list) => list.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const weekOptions = weeks.length ? weeks : Array.from({ length: 26 }, (_, i) => i + 1);
  const isFinal = v.kind === "final";

  // Items already in the chosen module (to place this assessment between them).
  const moduleItems = useMemo(() => items
    .filter((i) => i.week === Number(v.week) && i.module === v.module && i.id !== row.id)
    .sort((a, b) => a.order - b.order), [items, v.week, v.module, row.id]);
  const modules = useMemo(() => [...new Set(items.filter((i) => i.week === Number(v.week)).map((i) => i.module))], [items, v.week]);

  const orderFor = () => {
    if (row.id && after === "keep") return row.order;
    if (after === "start") return (moduleItems[0]?.order ?? 10) - 5;
    if (after === "end") return (moduleItems[moduleItems.length - 1]?.order ?? 0) + 10;
    const i = moduleItems.findIndex((x) => x.id === after);
    const next = moduleItems[i + 1];
    return next ? (moduleItems[i].order + next.order) / 2 : moduleItems[i].order + 10;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!String(v.title).trim()) return setErr("Enter a title.");
    if (!String(v.module).trim()) return setErr("Enter the module this assessment belongs to.");
    const bad = qs.findIndex((q) => !q.text.trim() || q.options.some((o) => !o.trim()));
    if (bad >= 0) return setErr(`Question ${bad + 1}: write the question and all four options.`);
    if (v.published && !qs.length) return setErr("Add at least one question before publishing.");
    setBusy(true);
    try {
      await saveAssessment({ ...v, week: Number(v.week), order: orderFor(), questions: qs });
      onSaved(row.id ? "Assessment saved" : "Assessment created");
    } catch (error) { setErr(error instanceof Error ? error.message : "Could not save"); }
    setBusy(false);
  };

  return (
    <div className="scrim" onClick={() => !busy && onClose()}>
      <form className="panel wide" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <h3>{row.id ? "Edit" : "New"} {isFinal ? "final assessment" : "practice MCQ"}</h3>
        <div className="fgrid">
          <label><span>Title <i>*</i></span><input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder={isFinal ? "e.g. HTML & CSS Final" : "e.g. HTML basics quiz"} /></label>
          <label>Type
            <select value={v.kind} onChange={(e) => set("kind", e.target.value)} disabled={!!row.id && row.kind === "final"}>
              <option value="practice">Practice MCQ (unlimited attempts)</option>
              <option value="final">Final assessment (3 attempts, 24h apart)</option>
            </select>
          </label>
        </div>
        <label>Description<textarea rows={2} value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} /></label>
        <div className="fgrid">
          <label><span>Week <i>*</i></span>
            <select value={v.week} onChange={(e) => set("week", Number(e.target.value))}>{weekOptions.map((w) => <option key={w} value={w}>Week {w}</option>)}</select>
          </label>
          <label><span>Module <i>*</i></span>
            <input list="mcq-modules" value={v.module} onChange={(e) => set("module", e.target.value)} placeholder="Same name as the module's videos" />
            <datalist id="mcq-modules">{modules.map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label>Place in the module
            <select value={after} onChange={(e) => setAfter(e.target.value)}>
              {row.id && <option value="keep">Keep current position</option>}
              <option value="start">At the start</option>
              {moduleItems.map((i) => <option key={i.id} value={i.id}>After: {i.title}</option>)}
              <option value="end">At the end</option>
            </select>
          </label>
        </div>
        {isFinal && (
          <fieldset className="reqs">
            <legend>Final assessment rules</legend>
            <label>Questions per attempt<input type="number" min={0} value={v.final.question_count} onChange={(e) => setFinal("question_count", Number(e.target.value))} /><em>0 = all {qs.length} questions; fewer = a random set each attempt.</em></label>
            <label>Marks per question<input type="number" min={1} max={100} value={v.final.marks_per_question} onChange={(e) => setFinal("marks_per_question", Number(e.target.value))} /></label>
            <label>Passing percentage<input type="number" min={1} max={100} value={v.final.pass_percent} onChange={(e) => setFinal("pass_percent", Number(e.target.value))} /></label>
          </fieldset>
        )}

        <h4 className="q-heading">Questions ({qs.length})</h4>
        <ol className="q-list">
          {qs.map((q, i) => (
            <li key={q.id ?? `new-${i}`} className="lms-box">
              <div className="lms-row">
                <b style={{ flex: 1 }}>Question {i + 1}</b>
                <button type="button" title="Duplicate" onClick={() => setQs((l) => [...l.slice(0, i + 1), { ...q, id: undefined, options: [...q.options] }, ...l.slice(i + 1)])}><Copy size={14} /></button>
                <button type="button" className="danger" onClick={() => setQs((l) => l.filter((_, j) => j !== i))} aria-label={`Remove question ${i + 1}`}><Trash2 size={14} /></button>
              </div>
              <textarea rows={2} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} placeholder="Question" aria-label={`Question ${i + 1}`} />
              <div className="q-options">
                {q.options.map((o, k) => (
                  <label key={k} className={`q-option${q.correct === k ? " right" : ""}`}>
                    <input type="radio" name={`correct-${i}`} checked={q.correct === k} onChange={() => setQ(i, { correct: k })} aria-label={`Option ${"ABCD"[k]} is correct`} />
                    <span className="q-letter">{"ABCD"[k]}</span>
                    <input value={o} onChange={(e) => setQ(i, { options: q.options.map((x, n) => (n === k ? e.target.value : x)) })} placeholder={`Option ${"ABCD"[k]}`} aria-label={`Option ${"ABCD"[k]}`} />
                    {q.correct === k && <CheckCircle2 size={15} className="ok" aria-label="Correct answer" />}
                  </label>
                ))}
              </div>
              <div className="fgrid">
                <label>Explanation (shown after a correct answer)<textarea rows={2} value={q.explanation} onChange={(e) => setQ(i, { explanation: e.target.value })} /></label>
                {!isFinal && <label>Points for a correct answer<input type="number" min={0} max={1000} value={q.points} onChange={(e) => setQ(i, { points: Number(e.target.value) })} /></label>}
              </div>
            </li>
          ))}
        </ol>
        <button type="button" onClick={() => setQs((l) => [...l, blankQ(isFinal ? 0 : l[l.length - 1]?.points ?? 2)])}><Plus size={14} /> Add question</button>
        {isFinal && <p className="crm-none">Final-assessment points per correct answer are set in LMS Settings (given once per question).</p>}

        <label className="check"><input type="checkbox" checked={!!v.published} onChange={(e) => set("published", e.target.checked)} />Published (visible to assigned students)</label>
        {err && <b className="ferr">{err}</b>}
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save assessment"}</button>
        </div>
      </form>
    </div>
  );
}
