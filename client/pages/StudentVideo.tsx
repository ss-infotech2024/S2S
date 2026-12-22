// The video learning page (YouTube-style): player with resume and server-checked progress, title and
// course/week details, the video's learning resources, its discussion, and the course sequence on the
// side ("Up next"), where practice MCQs and final assessments open in a sheet without leaving the page.
// Sequence: Video → Resources → Comments → Practice MCQ → next video, as ordered by the admin.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, ChevronRight, Clock, Film, GraduationCap, ListChecks, ListVideo, Lock, PlayCircle, Trophy,
} from "lucide-react";
import { toast } from "sonner";
import Layout from "@/components/site/Layout";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { PracticeView, FinalView } from "@/components/lms/LearningPanel";
import LessonPlayer, { fmtTime, type PlayerState } from "@/components/lms/video/LessonPlayer";
import VideoResources from "@/components/lms/video/VideoResources";
import VideoComments from "@/components/lms/video/VideoComments";
import { cn } from "@/lib/utils";
import { API, ApiError, studentFetch, videoPagePath, type PlaylistItem, type VideoPageResponse } from "@/lib/studentApi";

const KIND_LABEL = { video: "Video", practice: "Practice MCQ", final: "Final assessment" } as const;

export default function StudentVideo() {
  const { courseId = "", videoId = "" } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<VideoPageResponse | null>(null);
  const [error, setError] = useState("");
  const [me, setMe] = useState("");
  const [watch, setWatch] = useState<PlayerState | null>(null);
  const [mcq, setMcq] = useState<PlaylistItem | null>(null);
  const [showList, setShowList] = useState(false);
  const [moreInfo, setMoreInfo] = useState(false);

  const onAuthError = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) navigate("/login", { replace: true, state: { from: videoPagePath(courseId, videoId) } });
  }, [navigate, courseId, videoId]);
  const onError = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onAuthError(e);
    else toast.error(e instanceof Error ? e.message : "Something went wrong.");
  }, [onAuthError]);

  const load = useCallback((quiet = false) => {
    if (!quiet) { setData(null); setError(""); }
    return studentFetch<VideoPageResponse>(`/api/student/learning/videos/${encodeURIComponent(videoId)}`)
      .then((d) => {
        setData(d);
        if (!quiet) setWatch({ percent: d.video.progress.percent, completed: d.video.progress.completed, position: d.video.progress.position });
        // Old or hand-typed links with the wrong course still land on the right page.
        if (d.course.id !== courseId) navigate(videoPagePath(d.course.id, videoId), { replace: true });
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) return onAuthError(e);
        setError(e instanceof ApiError && (e.status === 403 || e.status === 404) ? "This video isn't available to your account." : "Unable to load this video. Please try again.");
      });
  }, [videoId, courseId, navigate, onAuthError]);

  useEffect(() => { void load(); window.scrollTo({ top: 0 }); setMoreInfo(false); }, [videoId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    studentFetch<{ student: { name: string } }>("/api/student-auth/me").then((r) => setMe(r.student.name)).catch(() => {});
  }, []);
  useEffect(() => { if (data) document.title = `${data.video.title} · ${data.course.title}`; }, [data]);

  const onProgress = useCallback((s: PlayerState, justCompleted: boolean) => {
    setWatch(s);
    // Completing a video can unlock the next items in the sequence.
    if (justCompleted) void load(true);
  }, [load]);

  const openItem = (it: PlaylistItem | null) => {
    if (!it || it.locked) return;
    if (it.kind === "video") navigate(videoPagePath(courseId, it.id));
    else setMcq(it);
  };

  // Course content grouped by week → module, keeping the admin's order.
  const groups = useMemo(() => {
    const out: { key: string; week: number; module: string; items: PlaylistItem[] }[] = [];
    for (const it of data?.playlist ?? []) {
      const key = `${it.week}|${it.module}`;
      if (out[out.length - 1]?.key !== key) out.push({ key, week: it.week, module: it.module, items: [] });
      out[out.length - 1].items.push(it);
    }
    return out;
  }, [data]);
  const courseLink = `/student-dashboard/courses/${encodeURIComponent(courseId)}?tab=videos`;

  return (
    <Layout>
      <main className="min-h-[70vh] bg-gradient-to-b from-violet-50/70 to-slate-50">
        <div className="container max-w-[1400px] py-5 sm:py-6">
          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            <Link to="/student-dashboard" className="font-semibold text-primary hover:underline">My Courses</Link>
            <ChevronRight className="h-4 w-4 text-slate-400" />
            <Link to={courseLink} className="max-w-[50vw] truncate font-semibold text-primary hover:underline">{data?.course.title || "Course"}</Link>
            {data && <><ChevronRight className="h-4 w-4 text-slate-400" /><span className="truncate text-slate-500">Week {data.week.number} · {data.module}</span></>}
          </nav>

          {error && (
            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center">
              <Film className="mx-auto h-8 w-8 text-slate-400" />
              <h1 className="mt-3 text-lg font-semibold">{error}</h1>
              <Link to={courseLink} className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"><ArrowLeft className="h-4 w-4" /> Back to course</Link>
            </div>
          )}

          {!error && !data && <PageSkeleton />}

          {data && (
            <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
              {/* ===== Video, details, resources ===== */}
              <div className="min-w-0 space-y-5 lg:col-start-1">
                <LessonPlayer key={data.video.id} video={data.video} onProgress={onProgress} onError={onError} />

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary">Week {data.week.number}{data.week.title ? ` · ${data.week.title}` : ""} · {data.module}</p>
                  <h1 className="mt-1 text-xl font-bold leading-tight text-slate-900 sm:text-2xl">{data.video.title}</h1>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                    <span className="flex items-center gap-1.5"><GraduationCap className="h-4 w-4" /> {data.course.title}</span>
                    <span className="flex items-center gap-1.5"><Clock className="h-4 w-4" /> {fmtTime(data.video.duration_seconds)}</span>
                    {watch?.completed && <span className="flex items-center gap-1.5 font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Completed</span>}
                  </div>
                </div>

                {!data.video.locked && watch && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-semibold text-slate-800">{watch.completed ? "You've completed this video" : "Your progress"}</span>
                      <span className={cn("font-semibold", watch.completed ? "text-emerald-700" : "text-primary")}>{watch.percent}% watched</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-violet-100" role="progressbar" aria-valuenow={watch.percent} aria-valuemin={0} aria-valuemax={100} aria-label="Watch progress">
                      <div className={cn("h-full rounded-full transition-all", watch.completed ? "bg-emerald-500" : "bg-gradient-to-r from-violet-600 to-fuchsia-500")} style={{ width: `${watch.percent}%` }} />
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {watch.completed
                        ? `Well done${data.video.progress.points_awarded ? ` — you earned ${data.video.progress.points_awarded} points` : ""}. Review the resources below, then continue.`
                        : `Watch ${data.settings.video_watch_percent}% to complete it and earn ${data.settings.video_points} points. Your place is saved automatically, so you can resume any time.`}
                    </p>
                  </div>
                )}

                {data.next && (
                  <UpNext item={data.next} highlight={!!watch?.completed} onOpen={() => openItem(data.next)} />
                )}

                {data.video.description && (
                  <div className="rounded-xl bg-white p-4 ring-1 ring-slate-200">
                    <p className={cn("whitespace-pre-line text-sm leading-relaxed text-slate-700", !moreInfo && "line-clamp-4")}>{data.video.description}</p>
                    {data.video.description.length > 280 && (
                      <button type="button" onClick={() => setMoreInfo((v) => !v)} className="mt-1 text-sm font-semibold text-slate-900 hover:underline">{moreInfo ? "Show less" : "...more"}</button>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap justify-between gap-2">
                  <Button variant="outline" disabled={!data.prev || data.prev.locked} onClick={() => openItem(data.prev)}>
                    <ArrowLeft className="mr-1.5 h-4 w-4" /> Previous
                  </Button>
                  <Button disabled={!data.next || data.next.locked} onClick={() => openItem(data.next)}>
                    {data.next ? `Next: ${KIND_LABEL[data.next.kind]}` : "Last item"} <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                </div>

                {!data.video.locked && <VideoResources videoId={data.video.id} onAuthError={onAuthError} />}
              </div>

              {/* ===== Course content / up next ===== */}
              <aside className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:sticky lg:top-24">
                  <button type="button" onClick={() => setShowList((v) => !v)} aria-expanded={showList}
                    className="flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left lg:cursor-default">
                    <ListVideo className="h-5 w-5 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-slate-900">Course content</span>
                      <span className="block text-xs text-slate-500">{data.summary.videos_completed}/{data.summary.videos_total} videos watched · {data.summary.percent}%</span>
                    </span>
                    <span className="flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-semibold text-primary"><Trophy className="h-3.5 w-3.5" /> {data.summary.points}</span>
                    <ChevronDown className={cn("h-4 w-4 text-slate-400 transition lg:hidden", showList && "rotate-180")} />
                  </button>
                  <div className="h-1 bg-violet-100"><div className="h-full bg-gradient-to-r from-violet-600 to-fuchsia-500" style={{ width: `${data.summary.percent}%` }} /></div>
                  <div className={cn("max-h-[70vh] overflow-y-auto overscroll-contain lg:block", !showList && "hidden")}>
                    {groups.map((g) => (
                      <div key={g.key}>
                        <p className="sticky top-0 z-10 bg-slate-50/95 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 backdrop-blur">Week {g.week} · {g.module}</p>
                        <ol>
                          {g.items.map((it) => (
                            <PlaylistRow key={it.id} item={it} current={it.id === data.video.id} onOpen={() => openItem(it)} />
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>

              {/* ===== Discussion ===== */}
              <div className="min-w-0 lg:col-start-1">
                {data.video.locked
                  ? <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500"><Lock className="mr-1.5 inline h-4 w-4" /> Resources and comments open once you've watched the previous video.</p>
                  : <VideoComments key={data.video.id} videoId={data.video.id} me={me} enabled={data.video.comments_enabled} onAuthError={onAuthError} />}
              </div>
            </div>
          )}
        </div>

        <Sheet open={!!mcq} onOpenChange={(o) => { if (!o) { setMcq(null); void load(true); } }}>
          <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-2xl">
            {mcq?.kind === "practice" && <PracticeView id={mcq.id} onError={onError} />}
            {mcq?.kind === "final" && <FinalView id={mcq.id} onError={onError} />}
          </SheetContent>
        </Sheet>
      </main>
    </Layout>
  );
}

function UpNext({ item, highlight, onOpen }: { item: PlaylistItem; highlight: boolean; onOpen: () => void }) {
  const Icon = item.kind === "video" ? PlayCircle : item.kind === "practice" ? ListChecks : GraduationCap;
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border p-3 sm:p-4", highlight ? "border-primary/30 bg-gradient-to-r from-violet-50 to-fuchsia-50" : "border-slate-200 bg-white")}>
      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-lg", item.kind === "video" ? "bg-violet-100 text-primary" : item.kind === "practice" ? "bg-fuchsia-100 text-fuchsia-700" : "bg-orange-100 text-orange-700")}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Up next · {KIND_LABEL[item.kind]}</p>
        <p className="truncate font-semibold text-slate-900">{item.title}</p>
        {item.locked && <p className="text-xs text-slate-500">Unlocks when you finish this video</p>}
        {!item.locked && item.kind !== "video" && <p className="text-xs text-slate-500">{item.question_count} questions{item.kind === "practice" ? " · unlimited attempts" : ""}</p>}
      </div>
      <Button size="sm" onClick={onOpen} disabled={item.locked} variant={highlight ? "default" : "outline"}>
        {item.locked ? <Lock className="h-4 w-4" /> : item.kind === "video" ? "Play" : item.kind === "practice" ? "Practice" : "Open"}
      </Button>
    </div>
  );
}

function PlaylistRow({ item: it, current, onOpen }: { item: PlaylistItem; current: boolean; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} disabled={it.locked} aria-current={current ? "true" : undefined}
        className={cn("flex w-full items-center gap-3 px-3 py-2 text-left transition",
          current ? "bg-violet-100/70" : it.locked ? "cursor-not-allowed opacity-60" : "hover:bg-slate-50")}>
        {it.kind === "video" ? (
          <span className="relative h-[54px] w-24 shrink-0 overflow-hidden rounded-md bg-slate-900">
            {it.thumbnail_url ? <img src={`${API}${it.thumbnail_url}`} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Film className="absolute inset-0 m-auto h-5 w-5 text-white/60" />}
            <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[10px] font-semibold text-white">{fmtTime(it.duration_seconds ?? 0)}</span>
            {!!it.percent && <span className="absolute inset-x-0 bottom-0 h-1 bg-white/30"><span className="block h-full bg-fuchsia-500" style={{ width: `${it.percent}%` }} /></span>}
            {current && <span className="absolute inset-0 flex items-center justify-center bg-black/40"><PlayCircle className="h-6 w-6 text-white" /></span>}
          </span>
        ) : (
          <span className={cn("flex h-[54px] w-24 shrink-0 items-center justify-center rounded-md", it.kind === "final" ? "bg-orange-50 text-orange-600" : "bg-fuchsia-50 text-fuchsia-600")}>
            {it.kind === "final" ? <GraduationCap className="h-5 w-5" /> : <ListChecks className="h-5 w-5" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className={cn("line-clamp-2 text-sm font-semibold leading-snug", current ? "text-primary" : "text-slate-900")}>{it.title}</span>
          <span className="block text-xs text-slate-500">{KIND_LABEL[it.kind]}{it.kind !== "video" ? ` · ${it.question_count} questions` : ""}</span>
        </span>
        {it.locked ? <Lock className="h-4 w-4 shrink-0 text-slate-400" aria-label="Locked" />
          : it.completed ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-label="Completed" /> : null}
      </button>
    </li>
  );
}

function PageSkeleton() {
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]" aria-busy="true" aria-label="Loading video">
      <div className="space-y-4">
        <Skeleton className="aspect-video w-full rounded-xl" />
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-7 w-3/4" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-24 rounded-lg" /><Skeleton className="h-24 rounded-lg" /></div>
      </div>
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex gap-3"><Skeleton className="h-[54px] w-24 rounded-md" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-3 w-1/2" /></div></div>)}
      </div>
    </div>
  );
}
