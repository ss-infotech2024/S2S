// Student points (admin-approved only), point history, reviewer credibility and the course leaderboard.
import { useEffect, useState } from "react";
import { Award, Loader2, Medal, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { ApiError, studentFetch, type LeaderboardResponse, type LmsProfile } from "@/lib/studentApi";
import { CredibilityCard } from "./PeerReviewsPanel";

const KIND_LABEL: Record<string, string> = {
  daily_approved: "Daily task approved", weekly_approved: "Weekly assignment approved", project_approved: "Major project approved",
  final_approved: "Final project approved", review_correct: "Accurate peer review", review_incorrect: "Inaccurate peer review",
  admin_adjustment: "Adjustment by trainer", admin_penalty: "Penalty from trainer",
  video_completed: "Video completed", mcq_practice_correct: "Practice MCQ answered correctly", mcq_final_correct: "Final MCQ answered correctly",
};

export default function PointsPanel({ courseId, onAuthError }: { courseId: string; onAuthError: (e: unknown) => void }) {
  const [profile, setProfile] = useState<LmsProfile | null>(null);
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      studentFetch<LmsProfile>("/api/student/lms-profile"),
      studentFetch<LeaderboardResponse>(`/api/student/courses/${encodeURIComponent(courseId)}/leaderboard`),
    ])
      .then(([p, b]) => { setProfile(p); setBoard(b); })
      .catch((e) => (e instanceof ApiError && e.status === 401 ? onAuthError(e) : setError(e instanceof Error ? e.message : "Could not load points.")));
  }, [courseId, onAuthError]);

  if (error) return <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">{error}</div>;
  if (!profile || !board) return <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading points...</p>;

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 p-4 text-white">
          <p className="text-3xl font-extrabold">{profile.points.total}</p>
          <p className="text-sm text-white/85">Total points</p>
          {board.me && <p className="mt-1 text-xs text-white/80">Rank #{board.me.rank} on this course</p>}
        </div>
        {[
          { label: "Daily tasks approved", value: profile.approved.daily },
          { label: "Weekly assignments approved", value: profile.approved.weekly },
          { label: "Projects approved", value: profile.approved.project + profile.approved.final },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-2xl font-extrabold text-slate-900">{s.value}</p>
            <p className="text-sm text-slate-500">{s.label}</p>
          </div>
        ))}
      </section>
      <p className="text-xs text-slate-500">Points are added only after your trainer approves the work. Peer review points depend on how well your reviews match the trainer's decision.</p>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4">
          <CredibilityCard rep={profile.reputation} />
          <div className="rounded-xl border border-slate-200 bg-white">
            <h2 className="border-b border-slate-100 px-4 py-3 font-bold text-slate-900">Point history</h2>
            {!profile.points.recent.length && <p className="p-4 text-sm text-slate-500">No points yet. Get your first task approved to start earning.</p>}
            <ul className="divide-y divide-slate-100">
              {profile.points.recent.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span>
                    <span className="block font-medium text-slate-800">{KIND_LABEL[t.kind] ?? t.kind}</span>
                    <span className="block text-xs text-slate-500">{t.note ? `${t.note} · ` : ""}{new Date(t.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>
                  </span>
                  <span className={cn("font-bold", t.points >= 0 ? "text-emerald-700" : "text-rose-700")}>{t.points > 0 ? "+" : ""}{t.points}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white">
          <h2 className="flex items-center gap-1.5 border-b border-slate-100 px-4 py-3 font-bold text-slate-900"><Trophy className="h-4 w-4 text-amber-500" /> Leaderboard</h2>
          <ol className="divide-y divide-slate-100">
            {board.leaderboard.map((r) => (
              <li key={r.rank} className={cn("flex items-center gap-3 px-4 py-2.5 text-sm", r.me && "bg-violet-50")}>
                <span className="w-7 text-center font-bold text-slate-500">
                  {r.rank <= 3 ? <Medal className={cn("mx-auto h-5 w-5", r.rank === 1 ? "text-amber-500" : r.rank === 2 ? "text-slate-400" : "text-orange-400")} /> : r.rank}
                </span>
                <span className="flex-1 font-medium text-slate-800">{r.name}{r.me && <span className="ml-1.5 text-xs font-semibold text-primary">(you)</span>}</span>
                <span className="inline-flex items-center gap-1 font-bold text-slate-900"><Award className="h-3.5 w-3.5 text-violet-500" />{r.points}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
