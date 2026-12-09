// Anonymous peer reviews assigned to the student: review form, completed reviews and reviewer credibility.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, ExternalLink, Github, Loader2, ShieldCheck, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ApiError, studentFetch, type PeerAssignment, type PeerCriteria, type PeerReviewsResponse, type PeerVerdict, type ReviewerReputation,
} from "@/lib/studentApi";

export const CRITERIA: { key: keyof PeerCriteria; label: string; hint: string }[] = [
  { key: "completion", label: "Task completion", hint: "Is the task completed according to the requirements?" },
  { key: "screenshots", label: "Screenshot authenticity", hint: "Do the screenshots genuinely show the submitted work?" },
  { key: "github", label: "GitHub verification", hint: "Does the repository contain relevant code and work?" },
  { key: "requirements", label: "Requirement matching", hint: "Does the work match the assigned task?" },
  { key: "quality", label: "Overall quality", hint: "Is the work complete and understandable?" },
];
export const VERDICTS: { key: PeerVerdict; label: string; cls: string }[] = [
  { key: "genuine", label: "Genuine", cls: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  { key: "needs_improvement", label: "Needs Improvement", cls: "border-amber-300 bg-amber-50 text-amber-800" },
  { key: "suspicious", label: "Suspicious", cls: "border-rose-300 bg-rose-50 text-rose-800" },
];
const when = (v: string) => new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function CredibilityCard({ rep, canReview }: { rep: ReviewerReputation; canReview?: boolean }) {
  const warn = rep.status === "warned" || rep.status === "restricted" || rep.status === "suspended";
  return (
    <div className={cn("rounded-xl border p-4", warn ? "border-amber-200 bg-amber-50/60" : "border-slate-200 bg-white")}>
      <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><ShieldCheck className="h-4 w-4 text-violet-600" /> Reviewer credibility: {rep.credibility}</p>
      <p className="mt-1 text-sm text-slate-600">
        Accuracy {rep.accuracy === null ? "— (not judged yet)" : `${rep.accuracy}%`} · {rep.reviews_completed} reviews completed
        {rep.expired ? ` · ${rep.expired} missed` : ""}
      </p>
      {rep.status === "warned" && <p className="mt-2 text-xs text-amber-800">Several of your reviews disagreed with the trainer's final decision. Review carefully to keep your privileges.</p>}
      {canReview === false && <p className="mt-2 text-xs text-amber-800">Your peer review access is paused. You can still do and submit your own tasks. Your trainer can restore it.</p>}
    </div>
  );
}

export default function PeerReviewsPanel({ courseId, onAuthError }: { courseId: string; onAuthError: (e: unknown) => void }) {
  const [data, setData] = useState<PeerReviewsResponse | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    studentFetch<PeerReviewsResponse>(`/api/student/peer-reviews?course_id=${encodeURIComponent(courseId)}`)
      .then(setData)
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onAuthError(e) : setError(e instanceof Error ? e.message : "Could not load reviews.")));
  }, [courseId, onAuthError]);
  useEffect(load, [load]);

  if (error) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{error}</div>;
  if (!data) return <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading peer reviews...</p>;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
        <div className="rounded-xl border border-violet-100 bg-violet-50/50 p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">How peer review works</p>
          <p className="mt-1">You review two classmates' daily tasks anonymously — you won't see their name, and they won't see yours. Check their GitHub repository and screenshots against the task, then rate honestly. Your trainer makes the final decision, and your reviewer accuracy depends on agreeing with it.</p>
        </div>
        <CredibilityCard rep={data.reputation} canReview={data.can_review} />
      </div>

      <section>
        <h2 className="text-lg font-bold text-slate-900">Pending reviews <span className="text-sm font-normal text-slate-500">({data.pending.length})</span></h2>
        {!data.pending.length && <p className="mt-2 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">No reviews waiting for you. When you submit a daily task, you'll be given classmates' work to review.</p>}
        <div className="mt-3 space-y-4">
          {data.pending.map((a) => <ReviewCard key={a.id} a={a} disabled={!data.can_review} onDone={load} onAuthError={onAuthError} />)}
        </div>
      </section>

      {data.completed.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-slate-900">Completed reviews</h2>
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {data.completed.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span><b>{a.label}</b> · {a.task?.title}</span>
                <span className="flex items-center gap-2">
                  {a.review ? <span className="text-slate-500">You rated {a.review.rating}/5 · {VERDICTS.find((v) => v.key === a.review!.verdict)?.label}</span> : <span className="text-slate-400">{a.status === "expired" ? "Missed the deadline" : "Closed"}</span>}
                  {a.review?.judgement && (
                    <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      a.review.judgement === "correct" ? "bg-emerald-100 text-emerald-700" : a.review.judgement === "incorrect" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600")}>
                      {a.review.judgement === "correct" ? "Matched trainer" : a.review.judgement === "incorrect" ? "Didn't match trainer" : "Neutral"}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ReviewCard({ a, disabled, onDone, onAuthError }: { a: PeerAssignment; disabled: boolean; onDone: () => void; onAuthError: (e: unknown) => void }) {
  const [criteria, setCriteria] = useState<Partial<PeerCriteria>>({});
  const [rating, setRating] = useState(0);
  const [verdict, setVerdict] = useState<PeerVerdict | "">("");
  const [remarks, setRemarks] = useState("");
  const [suggestions, setSuggestions] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (CRITERIA.some((c) => !criteria[c.key])) return setErr("Rate all five criteria.");
    if (!rating) return setErr("Give an overall rating.");
    if (!verdict) return setErr("Choose Genuine, Needs Improvement or Suspicious.");
    if (remarks.trim().length < 20) return setErr("Write at least 20 characters explaining your rating.");
    setErr(""); setBusy(true);
    try {
      await studentFetch(`/api/student/peer-reviews/${encodeURIComponent(a.id)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ criteria, rating, verdict, remarks, suggestions }),
      });
      toast.success("Review submitted. Thank you!");
      onDone();
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status === 401) onAuthError(e2);
      else setErr(e2 instanceof Error ? e2.message : "Could not submit the review.");
    }
    setBusy(false);
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-700">{a.label}</p>
          <h3 className="font-bold text-slate-900">{a.task?.day ? `Day ${a.task.day}: ` : ""}{a.task?.title}</h3>
          <p className="text-xs text-slate-500">Submitted {a.submission ? when(a.submission.submitted_at) : ""}</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
          <CalendarClock className="h-3 w-3" /> Review by {when(a.due_at)}
        </span>
      </header>
      <div className="grid gap-4 p-4 lg:grid-cols-2">
        <div className="space-y-3 text-sm">
          <p className="text-slate-700">{a.task?.description}</p>
          {!!a.task?.instructions.length && (
            <details className="rounded-lg bg-slate-50 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-slate-600">Task steps & expected output</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-slate-700">{a.task.instructions.map((x, i) => <li key={i}>{x}</li>)}</ol>
              {a.task.expected_output && <p className="mt-2 text-slate-600"><b>Expected:</b> {a.task.expected_output}</p>}
            </details>
          )}
          {a.submission?.github_url && (
            <a href={a.submission.github_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 break-all font-medium text-primary hover:underline">
              <Github className="h-4 w-4 shrink-0" /> {a.submission.github_url} <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <ul className="grid grid-cols-2 gap-2">
            {a.submission?.screenshots.map((s) => (
              <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer"><img src={s.url} alt="Submitted screenshot" className="aspect-video w-full rounded-lg border border-slate-200 object-cover" loading="lazy" /></a></li>
            ))}
          </ul>
        </div>

        <form onSubmit={submit} className="space-y-3" noValidate>
          {CRITERIA.map((c) => (
            <div key={c.key}>
              <p className="text-sm font-medium text-slate-800">{c.label}</p>
              <p className="text-xs text-slate-500">{c.hint}</p>
              <div className="mt-1 flex gap-1" role="radiogroup" aria-label={c.label}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={criteria[c.key] === n} disabled={disabled}
                    onClick={() => setCriteria((v) => ({ ...v, [c.key]: n }))}
                    className={cn("h-8 w-8 rounded-lg border text-sm font-semibold transition", criteria[c.key] === n ? "border-primary bg-primary text-white" : "border-slate-200 text-slate-600 hover:border-primary/40")}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div>
            <p className="text-sm font-medium text-slate-800">Overall rating</p>
            <div className="mt-1 flex gap-1" role="radiogroup" aria-label="Overall rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} disabled={disabled} onClick={() => setRating(n)}>
                  <Star className={cn("h-6 w-6", n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Submission status">
            {VERDICTS.map((v) => (
              <button key={v.key} type="button" role="radio" aria-checked={verdict === v.key} disabled={disabled} onClick={() => setVerdict(v.key)}
                className={cn("rounded-full border px-3 py-1 text-xs font-semibold", verdict === v.key ? v.cls : "border-slate-200 text-slate-600")}>
                {v.key === "suspicious" && <AlertTriangle className="mr-1 inline h-3 w-3" />}{v.key === "genuine" && <CheckCircle2 className="mr-1 inline h-3 w-3" />}{v.label}
              </button>
            ))}
          </div>
          <textarea rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} disabled={disabled} placeholder="Detailed remarks: what did you check and what did you find?"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" aria-label="Remarks" />
          <textarea rows={2} value={suggestions} onChange={(e) => setSuggestions(e.target.value)} disabled={disabled} placeholder="Suggestions for improvement (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20" aria-label="Suggestions" />
          {err && <p className="text-xs text-rose-600">{err}</p>}
          <Button type="submit" disabled={busy || disabled}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Submit review</Button>
        </form>
      </div>
    </article>
  );
}
