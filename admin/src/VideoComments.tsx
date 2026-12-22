// Video Comments — moderation of student discussions under learning videos. Filter by course, video and
// status (reported first is the usual queue); hide or restore a comment, dismiss its reports, or delete it
// (a top-level comment is deleted with its replies). Hidden comments disappear for students immediately.
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CornerDownRight, EyeOff, Eye, Flag, Heart, MessageSquare, Search, ShieldCheck, Trash2 } from "lucide-react";
import { listRows, listLearning, listVideoComments, moderateComment, deleteVideoComment, Row, ModeratedComment, LearningItem } from "./store";

const STATUSES = [
  { key: "reported", label: "Reported" },
  { key: "all", label: "All" },
  { key: "visible", label: "Visible" },
  { key: "hidden", label: "Hidden" },
  { key: "deleted", label: "Deleted by author" },
] as const;
const REASONS: Record<string, string> = { spam: "Spam", abuse: "Abusive / harassment", off_topic: "Off topic", inappropriate: "Inappropriate", other: "Other" };
const when = (v: string) => new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
const PAGE = 25;

export default function VideoComments() {
  const [params, setParams] = useSearchParams();
  const [courses, setCourses] = useState<Row[]>([]);
  const [videos, setVideos] = useState<LearningItem[]>([]);
  const [data, setData] = useState<{ total: number; counts: { reported: number; hidden: number }; next_offset: number | null; items: ModeratedComment[] } | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };
  const courseId = params.get("course") ?? "";
  const videoId = params.get("video") ?? "";
  const status = params.get("status") ?? (videoId ? "all" : "reported");
  const q = params.get("q") ?? "";
  const setParam = (k: string, v: string) => setParams((p) => { if (v) p.set(k, v); else p.delete(k); if (k === "course") p.delete("video"); return p; }, { replace: true });

  useEffect(() => {
    document.title = "Video Comments · Skill Training Center Admin";
    listRows("courses").then(setCourses).catch((e) => say(e.message));
  }, []);
  useEffect(() => {
    setVideos([]);
    if (courseId) listLearning(courseId).then((r) => setVideos(r.items.filter((i) => i.kind === "video"))).catch(() => setVideos([]));
  }, [courseId]);

  const query = (offset: number) => listVideoComments({ course_id: courseId || undefined, video_id: videoId || undefined, status, q: q || undefined, offset, limit: PAGE });
  const load = () => { setData(null); query(0).then(setData).catch((e) => { say(e.message); setData({ total: 0, counts: { reported: 0, hidden: 0 }, next_offset: null, items: [] }); }); };
  useEffect(() => { setSearch(q); load(); }, [courseId, videoId, status, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = async () => {
    if (data?.next_offset == null) return;
    const next = await query(data.next_offset);
    setData({ ...next, items: [...data.items, ...next.items] });
  };

  const act = async (c: ModeratedComment, action: "hide" | "restore" | "dismiss_reports" | "delete") => {
    let reason = "";
    if (action === "hide") {
      const r = prompt("Hide this comment from students? Optional note for the record (e.g. spam, abusive):", c.reports[0] ? REASONS[c.reports[0].reason] : "");
      if (r === null) return;
      reason = r;
    }
    if (action === "delete" && !confirm(`Permanently delete this comment${!c.parent_id && c.reply_count ? ` and its ${c.reply_count} repl${c.reply_count === 1 ? "y" : "ies"}` : ""}? This can't be undone.`)) return;
    setBusy(c.id);
    try {
      if (action === "delete") await deleteVideoComment(c.id);
      else await moderateComment(c.id, action, reason);
      say({ hide: "Comment hidden", restore: "Comment restored", dismiss_reports: "Reports dismissed", delete: "Comment deleted" }[action]);
      load();
    } catch (e) { say(e instanceof Error ? e.message : "Could not update"); }
    setBusy("");
  };

  return (
    <>
      <header className="bar">
        <h2>Video Comments <small>{data ? `${data.total} shown · ${data.counts.reported} reported · ${data.counts.hidden} hidden` : "Loading…"}</small></h2>
      </header>
      <section className="lms-box">
        <div className="crm-tools">
          <select value={courseId} onChange={(e) => setParam("course", e.target.value)} aria-label="Course">
            <option value="">All courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <select value={videoId} onChange={(e) => setParam("video", e.target.value)} aria-label="Video" disabled={!courseId}>
            <option value="">{courseId ? "All videos" : "Choose a course first"}</option>
            {videos.map((v) => <option key={v.id} value={v.id}>Week {v.week} · {v.title}</option>)}
          </select>
          <form className="crm-search" onSubmit={(e) => { e.preventDefault(); setParam("q", search.trim()); }}>
            <Search size={15} aria-hidden="true" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search comment text" aria-label="Search comments" />
          </form>
        </div>
        <div className="segbtn vc-status" role="tablist" aria-label="Status">
          {STATUSES.map((s) => (
            <button key={s.key} role="tab" aria-selected={status === s.key} className={status === s.key ? "on" : ""} onClick={() => setParam("status", s.key)}>
              {s.label}{s.key === "reported" && data?.counts.reported ? ` (${data.counts.reported})` : ""}
            </button>
          ))}
        </div>
      </section>

      {!data && <p className="crm-none">Loading…</p>}
      {data && !data.items.length && <p className="empty">{status === "reported" ? "No reported comments — nothing needs your attention." : "No comments match these filters."}</p>}
      <ul className="vc-list">
        {data?.items.map((c) => (
          <li key={c.id} className={`vc-card s-${c.status}${c.report_count ? " reported" : ""}`}>
            <div className="vc-top">
              <span className="av" aria-hidden="true">{c.author.name.slice(0, 1).toUpperCase()}</span>
              <span className="vc-who">
                <b>{c.author.name}</b> <span className="crm-none">{c.author.email}</span>
                <span className="crm-none">{when(c.created_at)}{c.edited_at ? " · edited" : ""} · {c.course.title} · Week {c.video.week ?? "—"} · {c.video.title}</span>
              </span>
              <span className={`tag${c.status === "visible" ? " on" : c.status === "hidden" ? " s-cancelled" : ""}`}>{c.status === "deleted" ? "Deleted by author" : c.status === "hidden" ? "Hidden" : "Visible"}</span>
            </div>
            {c.parent_id && <p className="vc-parent"><CornerDownRight size={13} aria-hidden="true" /> Reply to: “{c.parent_excerpt}”</p>}
            <p className="vc-body">{c.status === "deleted" ? <em>(text removed by the author — kept because it has replies)</em> : c.body}</p>
            {c.status === "hidden" && c.hidden_reason && <p className="crm-none">Hidden: {c.hidden_reason}</p>}
            <div className="vc-stats crm-none">
              <span><Heart size={13} /> {c.like_count}</span>
              {!c.parent_id && <span><MessageSquare size={13} /> {c.reply_count} repl{c.reply_count === 1 ? "y" : "ies"}</span>}
              {c.report_count > 0 && <span className="warn"><Flag size={13} /> {c.report_count} open report{c.report_count === 1 ? "" : "s"}</span>}
            </div>
            {c.reports.length > 0 && (
              <ul className="vc-reports">
                {c.reports.map((r) => (
                  <li key={r.id}><b>{REASONS[r.reason] ?? r.reason}</b> — {r.by}, {when(r.created_at)}{r.details ? `: “${r.details}”` : ""}</li>
                ))}
              </ul>
            )}
            <div className="seq-actions vc-actions">
              {c.status === "visible" && <button disabled={busy === c.id} onClick={() => act(c, "hide")}><EyeOff size={14} /> Hide</button>}
              {c.status === "hidden" && <button disabled={busy === c.id} onClick={() => act(c, "restore")}><Eye size={14} /> Restore</button>}
              {c.report_count > 0 && <button disabled={busy === c.id} onClick={() => act(c, "dismiss_reports")}><ShieldCheck size={14} /> Dismiss reports</button>}
              {!videoId && <button onClick={() => setParams((p) => { p.set("course", c.course.id); p.set("video", c.video.id); p.set("status", "all"); return p; })}>View this video’s discussion</button>}
              <button className="danger" disabled={busy === c.id} onClick={() => act(c, "delete")}><Trash2 size={14} /> Delete</button>
            </div>
          </li>
        ))}
      </ul>
      {data?.next_offset != null && <div className="pager"><button onClick={() => void more()}>Load more</button></div>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
