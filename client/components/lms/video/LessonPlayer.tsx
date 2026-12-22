// The learning video player. Resumes where the student stopped and reports progress to the server,
// which decides completion and points (the client never says "completed"). Moved here from the old
// LearningPanel side sheet so the dedicated video page can use it.
import { useCallback, useEffect, useRef, useState } from "react";
import { Film, Lock, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { API, studentFetch, type VideoItem, type VideoProgressResult } from "@/lib/studentApi";

export const fmtTime = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
const media = (path: string | null | undefined) => (path ? `${API}${path}` : undefined);

export type PlayerState = { percent: number; completed: boolean; position: number };

export default function LessonPlayer({ video: item, onProgress, onError, onEnded }: {
  video: VideoItem;
  onProgress: (s: PlayerState, justCompleted: boolean) => void;
  onError: (e: unknown) => void;
  onEnded?: () => void;
}) {
  const el = useRef<HTMLVideoElement>(null);
  const lastSent = useRef(0);
  const [resumedAt, setResumedAt] = useState<number | null>(null);
  const url = `/api/student/learning/videos/${item.id}/progress`;
  // Latest callbacks, so the heartbeat effect doesn't restart when the parent re-renders.
  const cb = useRef({ onProgress, onError });
  cb.current = { onProgress, onError };

  const report = useCallback(async (event: string) => {
    const v = el.current;
    if (!v) return;
    lastSent.current = Date.now();
    try {
      const r = await studentFetch<VideoProgressResult>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position: v.currentTime, event }) });
      cb.current.onProgress({ percent: r.percent, completed: r.completed, position: r.position }, r.just_completed);
      if (r.just_completed) toast.success(r.points_awarded ? `Video completed! +${r.points_awarded} points` : "Video completed!");
    } catch (e) { cb.current.onError(e); }
  }, [url]);

  // Heartbeat every 10 seconds while playing; also on pause, seek and end. The server credits watch time
  // from these, so jumping ahead doesn't count as watching.
  useEffect(() => {
    const id = window.setInterval(() => {
      const v = el.current;
      if (v && !v.paused && Date.now() - lastSent.current > 9000) void report("timeupdate");
    }, 1000);
    // Save the position when the tab is hidden or closed (keepalive lets the request finish).
    const save = () => {
      const v = el.current;
      if (!v || v.currentTime < 1) return;
      void fetch(`${API}${url}`, { method: "POST", credentials: "include", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position: v.currentTime, event: "pause" }) }).catch(() => {});
    };
    const onHide = () => document.visibilityState === "hidden" && save();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", save);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", save);
      if (el.current) void report("pause");
    };
  }, [report, url]);

  const onLoaded = () => {
    const v = el.current;
    const pos = item.progress.position;
    // Resume where the student stopped (unless they had nearly finished).
    if (v && pos > 5 && pos < item.duration_seconds - 5) {
      v.currentTime = pos;
      setResumedAt(pos);
      window.setTimeout(() => setResumedAt(null), 5000);
    }
    void report("seek");
  };

  if (item.locked) {
    return (
      <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-xl bg-slate-900 text-center text-white">
        {item.thumbnail_url && <img src={media(item.thumbnail_url)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25 blur-sm" />}
        <Lock className="relative h-10 w-10 text-white/80" />
        <p className="relative font-semibold">This video is locked</p>
        <p className="relative max-w-sm px-4 text-sm text-white/70">Finish the previous video first — it unlocks automatically.</p>
      </div>
    );
  }
  if (!item.stream_url) {
    return (
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-xl bg-slate-900 text-white/70">
        <Film className="h-10 w-10" /> <p className="text-sm">This video isn't available yet.</p>
      </div>
    );
  }
  return (
    <div className="relative overflow-hidden rounded-xl bg-black shadow-lg shadow-violet-900/10">
      <video
        ref={el} controls controlsList="nodownload" preload="metadata" playsInline
        poster={media(item.thumbnail_url)} src={media(item.stream_url)}
        className="aspect-video w-full bg-black"
        onLoadedMetadata={onLoaded} onPlay={() => void report("play")} onPause={() => void report("pause")}
        onSeeked={() => void report("seek")} onEnded={() => { void report("ended"); onEnded?.(); }}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div className={cn("pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-xs font-medium text-white transition-opacity", resumedAt === null ? "opacity-0" : "opacity-100")} aria-live="polite">
        <RotateCcw className="h-3.5 w-3.5" /> Resumed from {fmtTime(resumedAt ?? 0)}
      </div>
    </div>
  );
}
