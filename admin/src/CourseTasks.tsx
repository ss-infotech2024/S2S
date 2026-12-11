// Course Tasks — weeks, daily tasks, weekly assignments, major projects and the final project for task-based courses.
import { useEffect, useMemo, useRef, useState, FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { listRows, saveRow, deleteRow, getRow, listCourseTasks, listTaskSubmissions, Row } from "./store";

const TYPES = [
  { key: "daily", label: "Daily task" },
  { key: "weekly", label: "Weekly assignment" },
  { key: "project", label: "Major project" },
  { key: "final", label: "Final project" },
] as const;
const typeLabel = (t: string) => TYPES.find((x) => x.key === t)?.label ?? t;
const LEVELS = [
  { key: "required", label: "Required" },
  { key: "optional", label: "Optional" },
  { key: "not_needed", label: "Not needed" },
];
const LINKS = [
  { key: "github", label: "GitHub repository" },
  { key: "live_url", label: "Live project URL" },
  { key: "linkedin", label: "LinkedIn post" },
];
// Detailed explanation shown to students (English extras + the "Explain in Hinglish" version).
// [key, label, list] — list fields are edited one item per line.
const GUIDE_EN: [string, string, boolean][] = [
  ["why", "Why this task matters", false], ["concepts", "Key concepts", true],
  ["screenshots", "Screenshots to take", true], ["github", "What to push to GitHub", false], ["mistakes", "Common mistakes", true],
];
const GUIDE_HI: [string, string, boolean][] = [
  ["what", "Task kya hai", false], ["why", "Ye kyun zaroori hai", false], ["concepts", "Concepts", true],
  ["steps", "Step-by-step karna kya hai", true], ["output", "Expected output", false], ["screenshots", "Kaunse screenshots lene hai", true],
  ["github", "GitHub pe kya push karna hai", false], ["mistakes", "Common mistakes", true],
];
const guideIn = (g: Row = {}) => {
  const side = (src: Row = {}, fields: [string, string, boolean][]) =>
    Object.fromEntries(fields.map(([k, , list]) => [k, list ? (src[k] ?? []).join("\n") : src[k] ?? ""]));
  return { en: side(g.en, GUIDE_EN), hi: side(g.hi, GUIDE_HI) };
};
const guideOut = (g: Row) => {
  const side = (src: Row, fields: [string, string, boolean][]) =>
    Object.fromEntries(fields.map(([k, , list]) => [k, list ? String(src[k] ?? "").split("\n").map((x) => x.trim()).filter(Boolean) : String(src[k] ?? "").trim()]));
  return { en: side(g.en, GUIDE_EN), hi: side(g.hi, GUIDE_HI) };
};

const reqShort = (r: Row = {}) =>
  LINKS.map((l) => (r[l.key] === "required" ? l.key === "live_url" ? "Live" : l.key === "github" ? "GitHub" : "LinkedIn" : ""))
    .filter(Boolean).join(" · ") || "—";

// Tasks follow a Monday–Friday calendar: 5 working days a week, weekends skipped (backend/server/workdays.js).
const WORKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const weekdayOf = (day: number) => WORKDAYS[(Math.max(1, Number(day) || 1) - 1) % 5];
const firstDayOf = (week: number) => (week - 1) * 5 + 1;

const blank = (course_id: string, type = "daily", week = 1): Row => ({
  course_id, type, week, day: type === "daily" ? firstDayOf(week) : null, title: "", topic: "", description: "",
  instructions: [], expected_output: "", difficulty: "Beginner", due_day: type === "daily" ? firstDayOf(week) : week * 5,
  due_date: "", order: 0, published: true,
  requirements: type === "daily" || type === "weekly"
    ? { github: "required", live_url: "optional", linkedin: "optional", screenshots: type === "daily" ? "required" : "optional" }
    : { github: "required", live_url: "required", linkedin: "required", screenshots: "optional" },
});

export default function CourseTasks() {
  const [params, setParams] = useSearchParams();
  const [courses, setCourses] = useState<Row[]>([]);
  const [tasks, setTasks] = useState<Row[]>([]);
  const [subs, setSubs] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<string>("all");
  const [week, setWeek] = useState<string>("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [weeksOpen, setWeeksOpen] = useState(false);
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };
  // The task list takes a moment to load; if the admin has already moved to another page,
  // don't write ?course=… into the URL (that would navigate them back here).
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const courseId = params.get("course") ?? "";
  const course = courses.find((c) => c.id === courseId);

  const load = async () => {
    try {
      const c = await listRows("courses");
      if (!mounted.current) return;
      setCourses(c);
      // Default to the first task-enabled course.
      if (!params.get("course")) {
        const first = c.find((x) => x.tasks_enabled) ?? c[0];
        if (first) setParams({ course: first.id }, { replace: true });
        else setLoading(false);
      }
    } catch (e) { say(`Could not load: ${e instanceof Error ? e.message : "server unreachable"}`, 6000); setLoading(false); }
  };
  // Only the selected course's tasks, without their long explanations (loaded when a task is opened).
  const loadTasks = async (cid: string) => {
    try {
      const t = await listCourseTasks(cid);
      if (mounted.current) setTasks(t);
    } catch (e) { say(`Could not load tasks: ${e instanceof Error ? e.message : "server unreachable"}`, 6000); }
    if (mounted.current) setLoading(false);
  };
  useEffect(() => { document.title = "Course Tasks · Skill Training Center Admin"; load(); }, []);
  useEffect(() => {
    if (!courseId) return;
    setLoading(true);
    loadTasks(courseId);
    listTaskSubmissions({ course_id: courseId }).then((s) => mounted.current && setSubs(s)).catch(() => setSubs([]));
  }, [courseId]);
  const openEditor = async (r: Row) => {
    const full = await getRow("course_tasks", r.id);
    if (!full) return say("Could not open this task. Refresh and try again.", 6000);
    setEditing(full);
  };

  const courseTasks = useMemo(() => tasks.filter((t) => t.course_id === courseId), [tasks, courseId]);
  const weeks = useMemo(() => {
    const fromTasks = courseTasks.map((t) => Number(t.week));
    const fromCourse = (course?.task_weeks ?? []).map((w: Row) => Number(w.number));
    return [...new Set([...fromCourse, ...fromTasks])].filter(Boolean).sort((a, b) => a - b);
  }, [courseTasks, course]);
  const weekTitle = (n: number) => (course?.task_weeks ?? []).find((w: Row) => Number(w.number) === n)?.title ?? "";
  const subCount = (taskId: string) => subs.filter((s) => s.task_id === taskId).length;
  const counts = useMemo(() => Object.fromEntries(TYPES.map((t) => [t.key, courseTasks.filter((x) => x.type === t.key).length])), [courseTasks]);

  const list = courseTasks
    .filter((t) => (section === "all" || t.type === section) && (!week || Number(t.week) === Number(week)))
    .sort((a, b) =>
      TYPES.findIndex((x) => x.key === a.type) - TYPES.findIndex((x) => x.key === b.type) ||
      Number(a.week) - Number(b.week) || Number(a.day ?? 0) - Number(b.day ?? 0) || Number(a.order ?? 0) - Number(b.order ?? 0));

  const save = async (v: Row) => {
    try { await saveRow("course_tasks", v); } catch (e) { return say(`Could not save: ${e instanceof Error ? e.message : "server unreachable"}`, 6000); }
    setEditing(null); say(v.id ? "Task saved" : "Task added"); loadTasks(courseId);
  };
  const remove = async (r: Row) => {
    if (!confirm(`Delete "${r.title}"? This can't be undone.`)) return;
    try { await deleteRow("course_tasks", r.id); } catch (e) { return say(e instanceof Error ? e.message : "Could not delete", 6000); }
    say("Task deleted"); loadTasks(courseId);
  };
  const enableTasks = async () => {
    if (!course) return;
    try { await saveRow("courses", { ...course, tasks_enabled: true }); } catch (e) { return say(e instanceof Error ? e.message : "Could not update", 6000); }
    say("Task-based learning turned on for this course"); load();
  };

  return (
    <>
      <header className="bar">
        <h2>Course Tasks <small>{loading ? "Loading…" : <>{courseTasks.length}{course?.duration ? ` · ${course.duration}` : ""}{weeks.length ? ` · ${weeks.length} weeks` : ""}</>}</small></h2>
        <select value={courseId} onChange={(e) => { setParams({ course: e.target.value }); setWeek(""); }} aria-label="Course">
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}{c.tasks_enabled ? "" : " (tasks off)"}</option>)}
        </select>
        <button onClick={() => setWeeksOpen(true)} disabled={!course}>Weeks</button>
        <button className="primary" onClick={() => setEditing(blank(courseId, section === "all" ? "daily" : section, Number(week) || 1))} disabled={!course}>Add task</button>
      </header>

      {course && !course.tasks_enabled && (
        <div className="notice">
          Task-based learning is off for <b>{course.title}</b>, so students won't see these tasks.
          <button className="primary" onClick={enableTasks}>Turn it on</button>
        </div>
      )}

      {course?.tasks_enabled && (
        <p className="crm-none schedule-note">
          Schedule: Monday–Friday (5 working days a week). Saturdays and Sundays are holidays — they are never counted in due dates
          or peer review deadlines. Day 1 is each student's first working day; a weekend start begins on the following Monday.
        </p>
      )}
      <div className="cm-tools">
        <div className="cm-tabs" role="tablist" aria-label="Section">
          {[{ key: "all", label: "All" }, ...TYPES].map((t) => (
            <button key={t.key} role="tab" aria-selected={section === t.key} className={section === t.key ? "on" : ""} onClick={() => setSection(t.key)}>
              {t.key === "all" ? "All" : t.label.replace(/^\w/, (c) => c.toUpperCase())}<b>{t.key === "all" ? courseTasks.length : counts[t.key]}</b>
            </button>
          ))}
        </div>
        <select value={week} onChange={(e) => setWeek(e.target.value)} aria-label="Week">
          <option value="">All weeks</option>
          {weeks.map((w) => <option key={w} value={w}>Week {w}{weekTitle(w) ? ` — ${weekTitle(w)}` : ""}</option>)}
        </select>
      </div>

      <div className="scroll">
        <table>
          <thead><tr><th>When</th><th>Task</th><th>Type</th><th>Level</th><th>Due</th><th>Required links</th><th>Submissions</th><th>Status</th><th /></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} className={r.published === false ? "muted" : ""}>
                <td>{r.type === "daily" ? `W${r.week} · Day ${r.day} · ${weekdayOf(r.day)}` : `Week ${r.week}`}</td>
                <td><button className="linkish" onClick={() => openEditor(r)}>{r.title}</button><div className="crm-none">{r.topic}</div></td>
                <td>{typeLabel(r.type)}</td>
                <td>{r.difficulty}</td>
                <td>{r.due_date ? `${r.due_date} (fixed)` : `Working day ${r.due_day} · ${weekdayOf(r.due_day)}`}</td>
                <td>{reqShort(r.requirements)}</td>
                <td>{subCount(r.id) || "—"}</td>
                <td>
                  <span className={`tag${r.published !== false ? " on" : ""}`}>{r.published !== false ? "Published" : "Hidden"}</span>
                  {r.plan_8_week && <span className="tag" title="Part of the original 8-week plan (counts for students kept on that plan)" style={{ marginLeft: 4 }}>8-week</span>}
                </td>
                <td className="act">
                  <button onClick={() => openEditor(r)}>Edit</button>
                  <button onClick={() => save({ ...r, published: r.published === false })}>{r.published === false ? "Publish" : "Unpublish"}</button>
                  <button className="danger" onClick={() => remove(r)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && course && !list.length && (
        <p className="empty">{courseTasks.length ? "No tasks match this filter." : "No tasks for this course yet. Select “Add task” to create the first one."}</p>
      )}

      {editing && <TaskForm row={editing} weekTitle={weekTitle} onSave={save} onClose={() => setEditing(null)} />}
      {weeksOpen && course && (
        <WeeksEditor
          course={course}
          weeksInUse={[...new Set(courseTasks.map((t) => Number(t.week)))]}
          onClose={() => setWeeksOpen(false)}
          onSaved={() => { setWeeksOpen(false); say("Weeks saved"); load(); }}
          onError={(m) => say(m, 6000)}
        />
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function TaskForm({ row, weekTitle, onSave, onClose }: { row: Row; weekTitle: (n: number) => string; onSave: (v: Row) => void; onClose: () => void }) {
  const [v, setV] = useState<Row>({ ...row, instructionsText: (row.instructions ?? []).join("\n"), guideText: guideIn(row.guide) });
  const [lang, setLang] = useState<"en" | "hi">("en");
  const setGuide = (side: "en" | "hi", k: string, val: string) => setV((p) => ({ ...p, guideText: { ...p.guideText, [side]: { ...p.guideText[side], [k]: val } } }));
  const [err, setErr] = useState("");
  const set = (k: string, val: unknown) => setV((p) => ({ ...p, [k]: val }));
  const setReq = (k: string, val: string) => setV((p) => ({ ...p, requirements: { ...(p.requirements ?? {}), [k]: val } }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!String(v.title).trim()) return setErr("Enter a title.");
    const weekN = Number(v.week);
    if (!Number.isInteger(weekN) || weekN < 1) return setErr("Week must be 1 or more.");
    if (v.type === "daily" && !(Number(v.day) >= 1)) return setErr("Day must be 1 or more.");
    const { instructionsText, guideText, ...rest } = v;
    onSave({
      ...rest,
      week: weekN,
      day: v.type === "daily" ? Number(v.day) : null,
      due_day: Number(v.due_day) || (v.type === "daily" ? Number(v.day) : weekN * 5),
      order: Number(v.order) || 0,
      instructions: String(instructionsText ?? "").split("\n").map((x) => x.trim()).filter(Boolean),
      guide: guideOut(guideText),
    });
  };
  return (
    <div className="scrim" onClick={onClose}>
      <form className="panel wide" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <h3>{v.id ? "Edit" : "Add"} task</h3>
        <div className="fgrid">
          <label><span>Type <i>*</i></span>
            <select value={v.type} onChange={(e) => set("type", e.target.value)}>
              {TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          <label><span>Week <i>*</i></span>
            <input type="number" min={1} value={v.week ?? ""} onChange={(e) => set("week", e.target.value)} />
            {weekTitle(Number(v.week)) && <em>{weekTitle(Number(v.week))}</em>}
          </label>
          {v.type === "daily" && (
            <label><span>Day number <i>*</i></span><input type="number" min={1} value={v.day ?? ""} onChange={(e) => set("day", e.target.value)} />
              <em>Working day {v.day || "?"} · {weekdayOf(v.day)} (week {Math.ceil((Number(v.day) || 1) / 5)})</em>
            </label>
          )}
          <label>Difficulty
            <select value={v.difficulty} onChange={(e) => set("difficulty", e.target.value)}>
              {["Beginner", "Intermediate", "Advanced"].map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
        </div>
        <label><span>Title <i>*</i></span><input value={v.title} onChange={(e) => set("title", e.target.value)} /></label>
        <label>Topic<input value={v.topic ?? ""} onChange={(e) => set("topic", e.target.value)} /></label>
        <label>Description<textarea rows={3} value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} /></label>
        <label>Instructions<textarea rows={6} value={v.instructionsText} onChange={(e) => set("instructionsText", e.target.value)} /><em>One step per line.</em></label>
        <label>Expected output<textarea rows={2} value={v.expected_output ?? ""} onChange={(e) => set("expected_output", e.target.value)} /></label>
        <div className="fgrid">
          <label>Due — working day of the course
            <input type="number" min={1} value={v.due_day ?? ""} onChange={(e) => set("due_day", e.target.value)} />
            <em>Counts Monday–Friday only. Day 1 is the student's first working day; weekly work is usually due on day week × 5 (Friday).</em>
          </label>
          <label>Or a fixed due date
            <input type="date" value={v.due_date ?? ""} onChange={(e) => set("due_date", e.target.value)} />
            <em>Overrides the day count for everyone.</em>
          </label>
        </div>
        <fieldset className="reqs">
          <legend>Submission requirements</legend>
          {LINKS.map((l) => (
            <label key={l.key}>{l.label}
              <select value={v.requirements?.[l.key] ?? "optional"} onChange={(e) => setReq(l.key, e.target.value)}>
                {LEVELS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
              </select>
            </label>
          ))}
          <label>Screenshots
            <select value={v.requirements?.screenshots ?? (v.type === "daily" ? "required" : "optional")} onChange={(e) => setReq("screenshots", e.target.value)}>
              {LEVELS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
            </select>
          </label>
        </fieldset>
        <fieldset className="reqs guide-edit">
          <legend>Detailed explanation</legend>
          <div className="cm-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={lang === "en"} className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>English</button>
            <button type="button" role="tab" aria-selected={lang === "hi"} className={lang === "hi" ? "on" : ""} onClick={() => setLang("hi")}>Hinglish</button>
          </div>
          <p className="crm-none">
            {lang === "en"
              ? "Shown with the description, instructions and expected output above."
              : "Shown when the student selects “Explain in Hinglish”. If left empty, students see the English version with a note."}
          </p>
          {(lang === "en" ? GUIDE_EN : GUIDE_HI).map(([k, label, list]) => (
            <label key={`${lang}-${k}`}>{label}{list ? " (one per line)" : ""}
              <textarea rows={list || k === "what" ? 4 : 2} value={v.guideText[lang][k]} onChange={(e) => setGuide(lang, k, e.target.value)} />
            </label>
          ))}
        </fieldset>
        <label>Sort order<input type="number" value={v.order ?? 0} onChange={(e) => set("order", e.target.value)} /><em>Lower numbers appear first within the same week and day.</em></label>
        <label className="check"><input type="checkbox" checked={v.published !== false} onChange={(e) => set("published", e.target.checked)} />Published (visible to students)</label>
        {err && <b className="ferr">{err}</b>}
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary">Save task</button>
        </div>
      </form>
    </div>
  );
}

function WeeksEditor({ course, weeksInUse, onClose, onSaved, onError }: {
  course: Row; weeksInUse: number[]; onClose: () => void; onSaved: () => void; onError: (m: string) => void;
}) {
  const initial: Row[] = (course.task_weeks?.length ? course.task_weeks : weeksInUse.sort((a, b) => a - b).map((n) => ({ number: n, title: "" })));
  const [weeks, setWeeks] = useState<Row[]>(initial.map((w) => ({ ...w })));
  const [busy, setBusy] = useState(false);
  const update = (i: number, k: string, val: unknown) => setWeeks((ws) => ws.map((w, j) => (j === i ? { ...w, [k]: val } : w)));
  const add = () => setWeeks((ws) => [...ws, { number: Math.max(0, ...ws.map((w) => Number(w.number) || 0)) + 1, title: "" }]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = weeks.map((w) => ({ number: Number(w.number), title: String(w.title ?? "").trim() })).filter((w) => w.number > 0);
    if (new Set(clean.map((w) => w.number)).size !== clean.length) return onError("Each week number can only be used once.");
    setBusy(true);
    try { await saveRow("courses", { ...course, task_weeks: clean }); onSaved(); }
    catch (err) { onError(err instanceof Error ? err.message : "Could not save"); }
    setBusy(false);
  };
  return (
    <div className="scrim" onClick={onClose}>
      <form className="panel" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h3>Weeks · {course.title}</h3>
        <p className="crm-none">Week titles appear above each week's daily tasks for students. Add a week here, then add its tasks.</p>
        {weeks.map((w, i) => (
          <div key={i} className="lms-row">
            <input type="number" min={1} value={w.number} onChange={(e) => update(i, "number", e.target.value)} aria-label="Week number" style={{ maxWidth: 80 }} />
            <input value={w.title} placeholder="e.g. HTML and CSS Fundamentals" onChange={(e) => update(i, "title", e.target.value)} aria-label="Week title" />
            <button type="button" className="danger" onClick={() => setWeeks((ws) => ws.filter((_, j) => j !== i))} disabled={weeksInUse.includes(Number(w.number))} title={weeksInUse.includes(Number(w.number)) ? "This week has tasks" : "Remove week"}>✕</button>
          </div>
        ))}
        <button type="button" onClick={add}>Add week</button>
        <div className="row">
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>Save weeks</button>
        </div>
      </form>
    </div>
  );
}
