// Videos & MCQs for a course: Week → Module → the admin's sequence of videos, practice MCQs and final
// assessments. Videos resume where the student stopped and report progress to the server, which decides
// completion and points. Practice MCQs allow unlimited tries; the final allows 3 attempts, 24h apart.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Award, CheckCircle2, ChevronRight, CircleCheck, CircleX, Clock, Film, GraduationCap, ListChecks, Loader2, Lock, PlayCircle, RotateCcw, Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  API, ApiError, studentFetch,
  type FinalAssessment, type FinalAttempt, type FinalResult, type FinalStatus, type LearningItem, type LearningResponse,
  type PracticeAssessment, type PracticeQuestion, type VideoProgressResult,
} from "@/lib/studentApi";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const media = (path: string | null) => (path ? `${API}${path}` : "");
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const dateTime = (v: string) => new Date(v).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function LearningPanel({ courseId, onAuthError }: { courseId: string; onAuthError: (e: unknown) => void }) {
  const [data, setData] = useState<LearningResponse | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<LearningItem | null>(null);

  const load = useCallback(() => {
    studentFetch<LearningResponse>(`/api/student/courses/${encodeURIComponent(courseId)}/learning`)
      .then((d) => { setData(d); setError(""); })
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onAuthError(e) : setError(e instanceof Error ? e.message : "Could not load videos.")));
  }, [courseId, onAuthError]);
  useEffect(load, [load]);
  const fail = (e: unknown) => (e instanceof ApiError && e.status === 401 ? onAuthError(e) : toast.error(e instanceof Error ? e.message : "Something went wrong."));

  if (error) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{error}</div>;
  if (!data) return <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading videos...</p>;
  if (!data.weeks.length) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
        <Film className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-lg font-semibold">No videos yet</h2>
        <p className="mt-1 text-sm text-slate-500">Your trainer will publish learning videos and MCQs here.</p>
      </div>
    );
  }
  const s = data.summary;

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 sm:col-span-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-slate-800">Video progress</span>
            <span className="font-semibold text-primary">{s.videos_completed}/{s.videos_total} watched · {s.percent}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={s.percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all" style={{ width: `${s.percent}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            A video counts as completed after you watch {data.settings.video_watch_percent}% of it (+{data.settings.video_points} points).
            {data.settings.video_mandatory && " Finish each video to unlock what comes after it."}
          </p>
        </div>
        <div className="rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 p-4 text-white">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-white/80"><Trophy className="h-4 w-4" /> Learning points</p>
          <p className="mt-1 text-3xl font-extrabold">{s.points}</p>
          <p className="text-xs text-white/80">From videos and correct MCQ answers</p>
        </div>
      </section>

      {data.weeks.map((w) => (
        <section key={w.week} className="rounded-xl border border-slate-200 bg-white">
          <header className="border-b border-slate-100 px-5 py-3">
            <h2 className="font-bold text-slate-900">Week {w.week}{w.title ? `: ${w.title}` : ""}</h2>
          </header>
          {w.modules.map((m) => (
            <div key={m.name} className="px-5 py-3">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{m.name}</h3>
              <ol className="space-y-2">
                {m.items.map((it, i) => <ItemRow key={it.id} item={it} index={i} onOpen={() => !it.locked && setOpen(it)} />)}
              </ol>
            </div>
          ))}
        </section>
      ))}

      <Sheet open={!!open} onOpenChange={(o) => { if (!o) { setOpen(null); load(); } }}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
          {open?.kind === "video" && <VideoPlayer item={open} settings={data.settings} onError={fail} />}
          {open?.kind === "practice" && <PracticeView id={open.id} onError={fail} />}
          {open?.kind === "final" && <FinalView id={open.id} onError={fail} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ItemRow({ item: it, index, onOpen }: { item: LearningItem; index: number; onOpen: () => void }) {
  const done = it.kind === "video" ? it.progress.completed : it.kind === "practice" ? it.question_count > 0 && it.progress.correct === it.question_count : it.status.passed;
  return (
    <li>
      <button
        type="button" onClick={onOpen} disabled={it.locked}
        className={cn("flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition", it.locked ? "cursor-not-allowed border-slate-100 bg-slate-50 opacity-70" : "border-slate-200 hover:border-primary/40 hover:bg-violet-50/40")}
      >
        <span className="w-5 shrink-0 text-center text-xs font-bold text-slate-400">{index + 1}</span>
        {it.kind === "video" ? (
          <span className="relative h-14 w-24 shrink-0 overflow-hidden rounded-md bg-slate-900">
            {it.thumbnail_url ? <img src={media(it.thumbnail_url)} alt="" className="h-full w-full object-cover" loading="lazy" /> : <Film className="absolute inset-0 m-auto h-6 w-6 text-white/60" />}
            <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] font-semibold text-white">{fmt(it.duration_seconds)}</span>
            {it.progress.percent > 0 && <span className="absolute inset-x-0 bottom-0 h-1 bg-white/30"><span className="block h-full bg-fuchsia-500" style={{ width: `${it.progress.percent}%` }} /></span>}
          </span>
        ) : (
          <span className={cn("flex h-14 w-24 shrink-0 items-center justify-center rounded-md", it.kind === "final" ? "bg-orange-50 text-orange-600" : "bg-fuchsia-50 text-fuchsia-600")}>
            {it.kind === "final" ? <GraduationCap className="h-6 w-6" /> : <ListChecks className="h-6 w-6" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400">{it.kind === "video" ? "Video" : it.kind === "practice" ? "Practice MCQ" : "Final assessment"}</span>
          <span className="block truncate font-semibold text-slate-900">{it.title}</span>
          <span className="block text-xs text-slate-500">
            {it.kind === "video" && (it.progress.completed ? "Completed" : it.progress.position > 5 ? `Resume at ${fmt(it.progress.position)} · ${it.progress.percent}% watched` : "Not started")}
            {it.kind === "practice" && `${it.progress.correct}/${it.question_count} answered correctly · unlimited attempts`}
            {it.kind === "final" && finalLine(it.status)}
          </span>
        </span>
        {it.locked ? <Lock className="h-4 w-4 shrink-0 text-slate-400" aria-label="Locked" />
          : done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Done" />
          : <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
      </button>
    </li>
  );
}

const finalLine = (st: FinalStatus) =>
  st.passed ? `Passed · best ${st.best_percent}%`
    : st.locked ? "All attempts used"
    : st.in_progress ? "Attempt in progress"
    : st.next_eligible_at ? `Next attempt ${dateTime(st.next_eligible_at)}`
    : `${st.remaining} of ${st.max_attempts} attempts left`;

/* ---------- Video player ---------- */

function VideoPlayer({ item, settings, onError }: { item: Extract<LearningItem, { kind: "video" }>; settings: LearningResponse["settings"]; onError: (e: unknown) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState({ percent: item.progress.percent, completed: item.progress.completed });
  const lastSent = useRef(0);
  const url = `/api/student/learning/videos/${item.id}/progress`;

  const report = useCallback(async (event: string) => {
    const el = video.current;
    if (!el) return;
    lastSent.current = Date.now();
    try {
      const r = await studentFetch<VideoProgressResult>(url, json({ position: el.currentTime, event }));
      setState({ percent: r.percent, completed: r.completed });
      if (r.just_completed) toast.success(r.points_awarded ? `Video completed! +${r.points_awarded} points` : "Video completed!");
    } catch (e) { onError(e); }
  }, [url, onError]);

  // Heartbeat every 10 seconds while playing; also on pause, seek and end. The server credits watch
  // time from these, so jumping ahead doesn't count as watching.
  useEffect(() => {
    const id = window.setInterval(() => {
      const el = video.current;
      if (el && !el.paused && Date.now() - lastSent.current > 9000) void report("timeupdate");
    }, 1000);
    return () => { window.clearInterval(id); if (video.current) void report("pause"); };
  }, [report]);

  const onLoaded = () => {
    const el = video.current;
    // Resume where the student stopped (unless they had nearly finished).
    if (el && item.progress.position > 5 && item.progress.position < item.duration_seconds - 5) el.currentTime = item.progress.position;
    void report("seek");
  };

  return (
    <div className="space-y-4">
      <div>
        <SheetTitle className="text-xl font-bold text-slate-900">{item.title}</SheetTitle>
        <SheetDescription className="text-sm text-slate-500">Week {item.week} · {item.module} · {fmt(item.duration_seconds)}</SheetDescription>
      </div>
      {item.stream_url ? (
        <video
          ref={video} controls controlsList="nodownload" preload="metadata" playsInline
          poster={item.thumbnail_url ? media(item.thumbnail_url) : undefined}
          src={media(item.stream_url)} className="aspect-video w-full rounded-xl bg-black"
          onLoadedMetadata={onLoaded} onPlay={() => void report("play")} onPause={() => void report("pause")}
          onSeeked={() => void report("seek")} onEnded={() => void report("ended")}
          onContextMenu={(e) => e.preventDefault()}
        />
      ) : <p className="rounded-xl bg-slate-100 p-6 text-center text-sm text-slate-500">This video isn't available yet.</p>}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between text-sm">
          <span className="font-semibold text-slate-800">{state.completed ? "Completed" : "Your progress"}</span>
          <span className={cn("font-semibold", state.completed ? "text-emerald-700" : "text-primary")}>{state.percent}% watched</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className={cn("h-full rounded-full transition-all", state.completed ? "bg-emerald-500" : "bg-primary")} style={{ width: `${state.percent}%` }} /></div>
        <p className="mt-2 text-xs text-slate-500">
          {state.completed ? "Well done — you've completed this video." : `Watch ${settings.video_watch_percent}% to complete it and earn ${settings.video_points} points. Your place is saved automatically.`}
        </p>
      </div>
      {item.description && <p className="whitespace-pre-line text-sm text-slate-700">{item.description}</p>}
    </div>
  );
}

/* ---------- Practice MCQ ---------- */

function PracticeView({ id, onError }: { id: string; onError: (e: unknown) => void }) {
  const [test, setTest] = useState<PracticeAssessment | null>(null);
  useEffect(() => { studentFetch<PracticeAssessment>(`/api/student/learning/assessments/${id}`).then(setTest).catch(onError); }, [id, onError]);
  if (!test) return <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading questions...<SheetTitle className="sr-only">Practice MCQ</SheetTitle></p>;
  const update = (q: PracticeQuestion) => setTest((t) => {
    if (!t) return t;
    const questions = t.questions.map((x) => (x.id === q.id ? q : x));
    return { ...t, questions, summary: { ...t.summary, solved: questions.filter((x) => x.solved).length } };
  });
  return (
    <div className="space-y-4">
      <div>
        <SheetTitle className="text-xl font-bold text-slate-900">{test.title}</SheetTitle>
        <SheetDescription className="text-sm text-slate-500">Practice — no time limit, unlimited attempts. Points are given the first time you answer a question correctly.</SheetDescription>
      </div>
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-violet-50 p-3"><p className="text-xl font-extrabold text-violet-700">{test.summary.solved}/{test.summary.total}</p><p className="text-xs text-slate-600">Answered correctly</p></div>
        <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xl font-extrabold text-emerald-700">{test.summary.points}</p><p className="text-xs text-slate-600">Points earned</p></div>
        <div className="rounded-lg bg-slate-50 p-3"><p className="text-xl font-extrabold text-slate-700">{test.questions.reduce((n, q) => n + q.attempts, 0)}</p><p className="text-xs text-slate-600">Attempts</p></div>
      </div>
      {test.description && <p className="text-sm text-slate-600">{test.description}</p>}
      <ol className="space-y-4">
        {test.questions.map((q, i) => (
          <PracticeQuestionCard key={q.id} assessmentId={test.id} q={q} index={i} onChange={update} onError={onError}
            onPoints={(p) => setTest((t) => (t ? { ...t, summary: { ...t.summary, points: t.summary.points + p } } : t))} />
        ))}
      </ol>
    </div>
  );
}

function PracticeQuestionCard({ assessmentId, q, index, onChange, onPoints, onError }: {
  assessmentId: string; q: PracticeQuestion; index: number; onChange: (q: PracticeQuestion) => void; onPoints: (p: number) => void; onError: (e: unknown) => void;
}) {
  const [selected, setSelected] = useState<number | null>(q.solved ? q.correct_option ?? null : null);
  const [result, setResult] = useState<{ correct: boolean; message: string; explanation: string; correct_option: number | null } | null>(
    q.solved ? { correct: true, message: "You answered this correctly.", explanation: q.explanation ?? "", correct_option: q.correct_option ?? null } : null,
  );
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (selected === null) return toast.error("Choose an answer first.");
    setBusy(true);
    try {
      const r = await studentFetch<{ correct: boolean; correct_option: number | null; explanation: string; points_awarded: number; message: string }>(
        `/api/student/learning/assessments/${assessmentId}/questions/${q.id}/answer`, json({ selected }),
      );
      setResult({ correct: r.correct, message: r.message, explanation: r.explanation, correct_option: r.correct_option });
      onChange({ ...q, attempts: q.attempts + 1, solved: q.solved || r.correct, last_selected: selected, ...(r.correct ? { correct_option: r.correct_option ?? undefined, explanation: r.explanation } : {}) });
      if (r.points_awarded) onPoints(r.points_awarded);
    } catch (e) { onError(e); }
    setBusy(false);
  };
  return (
    <li className={cn("rounded-xl border p-4", result?.correct ? "border-emerald-200 bg-emerald-50/40" : result ? "border-rose-200 bg-rose-50/40" : "border-slate-200 bg-white")}>
      <p className="font-semibold text-slate-900"><span className="mr-1 text-slate-400">{index + 1}.</span> {q.text}</p>
      <p className="mt-0.5 text-xs text-slate-500">{q.points} point{q.points === 1 ? "" : "s"}{q.attempts ? ` · ${q.attempts} attempt${q.attempts === 1 ? "" : "s"}` : ""}</p>
      <div className="mt-3 grid gap-2" role="radiogroup" aria-label={`Question ${index + 1}`}>
        {q.options.map((o, k) => {
          const isRight = result?.correct_option === k;
          const isWrongPick = result && !result.correct && selected === k;
          return (
            <label key={k} className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border bg-white px-3 py-2 text-sm transition",
              isRight ? "border-emerald-400 bg-emerald-50" : isWrongPick ? "border-rose-300 bg-rose-50" : selected === k ? "border-primary bg-violet-50" : "border-slate-200 hover:border-primary/40",
            )}>
              <input type="radio" name={`q-${q.id}`} className="accent-violet-600" checked={selected === k} onChange={() => { setSelected(k); if (result && !result.correct) setResult(null); }} />
              <span className="font-semibold text-slate-400">{"ABCD"[k]}</span>
              <span className="flex-1 text-slate-800">{o}</span>
              {isRight && <CircleCheck className="h-4 w-4 text-emerald-600" />}
              {isWrongPick && <CircleX className="h-4 w-4 text-rose-600" />}
            </label>
          );
        })}
      </div>
      {result && (
        <div className={cn("mt-3 rounded-lg px-3 py-2 text-sm", result.correct ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900")} role="status">
          <p className="font-semibold">{result.message}</p>
          {result.correct && result.explanation && <p className="mt-1">{result.explanation}</p>}
        </div>
      )}
      {!q.solved && (
        <Button type="button" size="sm" className="mt-3" onClick={() => void submit()} disabled={busy || selected === null}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : result && !result.correct ? <RotateCcw className="mr-2 h-4 w-4" /> : null}
          {result && !result.correct ? "Try again" : "Submit Answer"}
        </Button>
      )}
    </li>
  );
}

/* ---------- Final assessment ---------- */

/** Counts down to `target` using the server's clock (offset measured when the status was fetched). */
function useCountdown(target: string | null, serverTime: string | null) {
  const offset = useMemo(() => (serverTime ? new Date(serverTime).getTime() - Date.now() : 0), [serverTime]);
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!target) return;
    const id = window.setInterval(() => setNow(Date.now() + offset), 1000);
    return () => window.clearInterval(id);
  }, [target, offset]);
  if (!target) return null;
  const left = Math.max(0, new Date(target).getTime() - now);
  const h = Math.floor(left / 3600_000), m = Math.floor((left % 3600_000) / 60_000), s = Math.floor((left % 60_000) / 1000);
  return { left, text: `${h}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s` };
}

function FinalView({ id, onError }: { id: string; onError: (e: unknown) => void }) {
  const [test, setTest] = useState<FinalAssessment | null>(null);
  const [attempt, setAttempt] = useState<FinalAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<FinalResult | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => studentFetch<FinalAssessment>(`/api/student/learning/assessments/${id}`).then(setTest).catch(onError), [id, onError]);
  useEffect(() => { void reload(); }, [reload]);
  const st = result?.status ?? test?.status ?? null;
  const countdown = useCountdown(st?.next_eligible_at ?? null, st?.server_time ?? null);
  useEffect(() => { if (countdown && countdown.left === 0 && st?.next_eligible_at) void reload(); }, [countdown?.left === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!test || !st) return <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading...<SheetTitle className="sr-only">Final assessment</SheetTitle></p>;

  const start = async () => {
    setBusy(true);
    try {
      const a = await studentFetch<FinalAttempt>(`/api/student/learning/assessments/${id}/final/start`, { method: "POST" });
      setAttempt(a); setAnswers({}); setResult(null);
    } catch (e) {
      onError(e);
      void reload();
    }
    setBusy(false);
  };
  const submit = async () => {
    if (!attempt) return;
    const missing = attempt.questions.length - Object.keys(answers).length;
    if (missing > 0 && !confirm(`You haven't answered ${missing} question${missing === 1 ? "" : "s"}. Unanswered questions count as wrong. Submit anyway?`)) return;
    if (missing === 0 && !confirm("Submit your answers? This uses one of your attempts.")) return;
    setBusy(true);
    try {
      const r = await studentFetch<FinalResult>(`/api/student/learning/assessments/${id}/final/submit`, json({ attempt_id: attempt.attempt_id, answers }));
      setResult(r); setAttempt(null);
      setTest((t) => (t ? { ...t, status: r.status } : t));
      if (r.points_awarded) toast.success(`+${r.points_awarded} points`);
    } catch (e) { onError(e); }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <div>
        <SheetTitle className="text-xl font-bold text-slate-900">{test.title}</SheetTitle>
        <SheetDescription className="text-sm text-slate-500">
          Final assessment · {test.question_count} questions · {test.marks_per_question} mark{test.marks_per_question === 1 ? "" : "s"} each · pass mark {test.pass_percent}%
        </SheetDescription>
      </div>

      {!attempt && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-violet-50 p-3"><p className="text-xl font-extrabold text-violet-700">{st.remaining}</p><p className="text-xs text-slate-600">Attempts left (of {st.max_attempts})</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-xl font-extrabold text-slate-700">{st.best_percent ?? "—"}{st.best_percent !== null && "%"}</p><p className="text-xs text-slate-600">Best score</p></div>
            <div className={cn("rounded-lg p-3", st.passed ? "bg-emerald-50" : "bg-slate-50")}><p className={cn("text-xl font-extrabold", st.passed ? "text-emerald-700" : "text-slate-700")}>{st.passed ? "Passed" : "Not yet"}</p><p className="text-xs text-slate-600">Result</p></div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">Rules</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>You get {st.max_attempts} attempts in total, with at least 24 hours between attempts.</li>
              <li>Questions and answer options appear in a random order each attempt.</li>
              <li>There is no timer. Correct answers are shown once you pass or use your last attempt.</li>
            </ul>
          </div>
          {st.passed && <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800"><Award className="h-4 w-4" /> You passed this assessment.</p>}
          {st.locked && <p className="flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800"><Lock className="h-4 w-4" /> You have used all {st.max_attempts} attempts. This assessment is locked.</p>}
          {st.next_eligible_at && countdown && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="flex items-center gap-2 font-semibold"><Clock className="h-4 w-4" /> Next attempt available in {countdown.text}</p>
              <p className="mt-1 text-xs">Opens {dateTime(st.next_eligible_at)} (server time). {st.remaining} attempt{st.remaining === 1 ? "" : "s"} left.</p>
            </div>
          )}
          {(st.can_start || st.in_progress) && (
            <Button type="button" onClick={() => void start()} disabled={busy}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlayCircle className="mr-2 h-4 w-4" />}
              {st.in_progress ? `Resume attempt ${st.in_progress.attempt_no}` : `Start attempt ${st.attempts_used + 1} of ${st.max_attempts}`}
            </Button>
          )}
          {!!st.history.length && (
            <div className="rounded-xl border border-slate-200 bg-white">
              <p className="border-b border-slate-100 px-4 py-2 text-sm font-semibold text-slate-900">Attempt history</p>
              <ul className="divide-y divide-slate-100 text-sm">
                {st.history.map((h) => (
                  <li key={h.attempt_no} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span>Attempt {h.attempt_no} · <span className="text-slate-500">{dateTime(h.submitted_at)}</span></span>
                    <span className="flex items-center gap-2"><span className="font-semibold">{h.score}/{h.total} ({h.percent}%)</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", h.passed ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>{h.passed ? "Pass" : "Fail"}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {result && <FinalResultView r={result} passPercent={test.pass_percent} />}

      {attempt && (
        <div className="space-y-4">
          <p className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">Attempt {attempt.attempt_no} of {st.max_attempts}{attempt.resumed ? " (resumed)" : ""} · {Object.keys(answers).length}/{attempt.questions.length} answered</p>
          <ol className="space-y-4">
            {attempt.questions.map((q, i) => (
              <li key={q.id} className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="font-semibold text-slate-900"><span className="mr-1 text-slate-400">{i + 1}.</span> {q.text}</p>
                <div className="mt-3 grid gap-2" role="radiogroup" aria-label={`Question ${i + 1}`}>
                  {q.options.map((o, k) => (
                    <label key={k} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm", answers[q.id] === k ? "border-primary bg-violet-50" : "border-slate-200 hover:border-primary/40")}>
                      <input type="radio" name={`f-${q.id}`} className="accent-violet-600" checked={answers[q.id] === k} onChange={() => setAnswers((a) => ({ ...a, [q.id]: k }))} />
                      <span className="font-semibold text-slate-400">{"ABCD"[k]}</span>
                      <span className="flex-1 text-slate-800">{o}</span>
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <Button type="button" onClick={() => void submit()} disabled={busy} className="w-full sm:w-auto">
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />} Submit answers
          </Button>
        </div>
      )}
    </div>
  );
}

function FinalResultView({ r, passPercent }: { r: FinalResult; passPercent: number }) {
  return (
    <div className="space-y-3">
      <div className={cn("rounded-xl p-5 text-center", r.passed ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-rose-900")}>
        <p className="text-sm font-semibold uppercase tracking-wide">{r.passed ? "Passed" : "Not passed"} · attempt {r.attempt_no}</p>
        <p className="mt-1 text-4xl font-extrabold">{r.percent}%</p>
        <p className="text-sm">{r.score}/{r.total} marks · {r.correct_count} of {r.question_count} correct · pass mark {passPercent}%</p>
        {r.points_awarded > 0 && <p className="mt-1 text-sm font-semibold">+{r.points_awarded} points</p>}
      </div>
      {!r.answers_revealed && (
        <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Correct answers are shown once you pass or use your last attempt.</p>
      )}
      <ol className="space-y-2">
        {r.review.map((q, i) => (
          <li key={q.id} className={cn("rounded-lg border p-3 text-sm", q.correct ? "border-emerald-200 bg-emerald-50/50" : "border-rose-200 bg-rose-50/50")}>
            <p className="flex items-start gap-2 font-medium text-slate-900">
              {q.correct ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />}
              <span>{i + 1}. {q.text}</span>
            </p>
            <p className="ml-6 mt-1 text-xs text-slate-600">Your answer: {q.selected === null ? "not answered" : q.options[q.selected]}</p>
            {q.correct_option !== undefined && !q.correct && <p className="ml-6 text-xs text-emerald-800">Correct answer: {q.options[q.correct_option]}</p>}
            {q.explanation && <p className="ml-6 mt-1 text-xs text-slate-700">{q.explanation}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}
