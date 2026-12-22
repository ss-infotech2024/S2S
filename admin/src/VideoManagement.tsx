// Video Management — learning videos per course, organised as Week → Module → sequence. Videos and MCQ
// assessments share one ordered sequence per module (reorder with the arrows); files are streamed to the
// API with upload progress, validated there, and stored outside MongoDB. Each video also has its own
// resources (VideoResources) and a student discussion (moderated on the Video Comments page).
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowDown, ArrowUp, CheckCircle2, CircleDashed, ClipboardList, Film, GraduationCap, ImageIcon, MessagesSquare, Paperclip, Pencil, Plus, Trash2, UploadCloud } from "lucide-react";
import { listRows, listLearning, saveVideo, deleteVideo, saveAssessment, reorderLearning, uploadLearningFile, apiUrl, Row, LearningItem } from "./store";
import VideoResources from "./VideoResources";

const VIDEO_TYPES = ["video/mp4", "video/webm"];
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_VIDEO_MB = 1024;
const KIND = { video: { label: "Video", icon: Film }, practice: { label: "Practice MCQ", icon: ClipboardList }, final: { label: "Final assessment", icon: GraduationCap } } as const;
export const fmtDuration = (s: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : "—");
const parseDuration = (v: string) => {
  const parts = v.trim().split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return NaN;
  return parts.reduce((t, n) => t * 60 + n, 0);
};
const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

/** Groups items into weeks → modules, keeping the sequence order. */
export function groupItems(items: LearningItem[]) {
  const weeks = new Map<number, Map<string, LearningItem[]>>();
  for (const it of [...items].sort((a, b) => a.week - b.week || a.module.localeCompare(b.module) || a.order - b.order)) {
    if (!weeks.has(it.week)) weeks.set(it.week, new Map());
    const mods = weeks.get(it.week)!;
    if (!mods.has(it.module)) mods.set(it.module, []);
    mods.get(it.module)!.push(it);
  }
  return weeks;
}

export default function VideoManagement() {
  const [params, setParams] = useSearchParams();
  const [courses, setCourses] = useState<Row[]>([]);
  const [items, setItems] = useState<LearningItem[] | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [resourcesFor, setResourcesFor] = useState<LearningItem | null>(null);
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };
  const courseId = params.get("course") ?? "";
  const course = courses.find((c) => c.id === courseId);

  useEffect(() => {
    document.title = "Video Management · Skill Training Center Admin";
    listRows("courses").then((c) => {
      setCourses(c);
      if (!params.get("course") && c.length) setParams({ course: (c.find((x) => x.tasks_enabled) ?? c[0]).id }, { replace: true });
    }).catch((e) => say(e.message, 6000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const load = () => {
    if (!courseId) return;
    listLearning(courseId).then((r) => setItems(r.items)).catch((e) => { setItems([]); say(e.message, 6000); });
  };
  useEffect(() => { setItems(null); load(); }, [courseId]);

  const grouped = useMemo(() => groupItems(items ?? []), [items]);
  const videos = (items ?? []).filter((i) => i.kind === "video");
  const modulesByWeek = useMemo(() => {
    const m: Record<number, string[]> = {};
    (items ?? []).forEach((i) => { m[i.week] = [...new Set([...(m[i.week] ?? []), i.module])]; });
    return m;
  }, [items]);

  const move = async (list: LearningItem[], index: number, dir: -1 | 1) => {
    const next = [...list];
    const [it] = next.splice(index, 1);
    next.splice(index + dir, 0, it);
    try { await reorderLearning(courseId, next.map((x) => x.id)); load(); } catch (e) { say(e instanceof Error ? e.message : "Could not reorder", 6000); }
  };
  const togglePublish = async (it: LearningItem) => {
    try {
      if (it.kind === "video") await saveVideo({ id: it.id, published: !it.published });
      else await saveAssessment({ id: it.id, published: !it.published });
      say(it.published ? "Unpublished" : "Published"); load();
    } catch (e) { say(e instanceof Error ? e.message : "Could not update", 6000); }
  };
  const remove = async (it: LearningItem) => {
    if (!confirm(`Delete the video "${it.title}"? Its file, resources, comments and students' watch progress are removed. Points already earned stay in the history.`)) return;
    try { await deleteVideo(it.id); say("Video deleted"); load(); } catch (e) { say(e instanceof Error ? e.message : "Could not delete", 6000); }
  };
  const weekTitle = (n: number) => (course?.task_weeks ?? []).find((w: Row) => Number(w.number) === n)?.title ?? "";

  return (
    <>
      <header className="bar">
        <h2>Video Management <small>{items ? `${videos.length} videos · ${videos.filter((v) => v.published).length} published` : "Loading…"}</small></h2>
        <select value={courseId} onChange={(e) => setParams({ course: e.target.value })} aria-label="Course">
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
        <Link className="btn" to={`/mcqs?course=${courseId}`}>MCQ Management</Link>
        <button className="primary" disabled={!courseId} onClick={() => setEditing({ course_id: courseId, week: 1, module: "", title: "", description: "", duration_seconds: 0, published: false, comments_enabled: true })}>
          <Plus size={15} aria-hidden="true" /> Add video
        </button>
      </header>
      <p className="crm-none schedule-note">
        Each module is a sequence of videos and MCQ assessments. Use the arrows to set the order students follow — for example Video 1 → Practice MCQ → Video 2.
        Videos stream to students who are assigned this course and support seeking; points are given once, after the watch percentage set in LMS Settings.
      </p>

      {!items && <p className="crm-none">Loading…</p>}
      {items && !items.length && <p className="empty">No videos yet for this course. Select “Add video” to upload the first one.</p>}
      {[...grouped.entries()].map(([week, mods]) => (
        <section key={week} className="lms-box learn-week">
          <h3>Week {week}{weekTitle(week) ? ` · ${weekTitle(week)}` : ""}</h3>
          {[...mods.entries()].map(([mod, list]) => (
            <div key={mod} className="learn-module">
              <h4>{mod}</h4>
              <ol className="learn-seq">
                {list.map((it, i) => {
                  const K = KIND[it.kind];
                  return (
                    <li key={it.id} className={it.published ? "" : "muted"}>
                      <span className="seq-no">{i + 1}</span>
                      {it.kind === "video" && it.thumbnail_url
                        ? <img className="seq-thumb" src={apiUrl(it.thumbnail_url)} alt="" />
                        : <span className={`seq-icon k-${it.kind}`}><K.icon size={18} aria-hidden="true" /></span>}
                      <span className="seq-main">
                        <b>{it.title}</b>
                        <span className="crm-none">
                          {K.label}
                          {it.kind === "video" && <> · {fmtDuration(it.duration_seconds)} · {it.file ? fmtSize(it.file.size) : <em className="warn">no file uploaded</em>}</>}
                          {it.kind !== "video" && <> · {(it.questions ?? []).length} questions</>}
                        </span>
                      </span>
                      <span className={`tag${it.published ? " on" : ""}`}>{it.published ? "Published" : "Draft"}</span>
                      <span className="seq-actions">
                        <button title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => move(list, i, -1)}><ArrowUp size={14} /></button>
                        <button title="Move down" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(list, i, 1)}><ArrowDown size={14} /></button>
                        <button onClick={() => togglePublish(it)}>{it.published ? "Unpublish" : "Publish"}</button>
                        {it.kind === "video"
                          ? <>
                              <button onClick={() => setResourcesFor(it)} aria-label={`Resources for ${it.title}`}><Paperclip size={14} /> Resources</button>
                              <Link className="btn" to={`/video-comments?course=${courseId}&video=${it.id}`} aria-label={`Comments on ${it.title}`}><MessagesSquare size={14} /></Link>
                              <button onClick={() => setEditing(it)} aria-label={`Edit ${it.title}`}><Pencil size={14} /> Edit</button>
                              <button className="danger" onClick={() => remove(it)} aria-label={`Delete ${it.title}`}><Trash2 size={14} /></button>
                            </>
                          : <Link className="btn" to={`/mcqs?course=${courseId}&edit=${it.id}`}><Pencil size={14} /> Edit</Link>}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
        </section>
      ))}

      {editing && (
        <VideoForm
          row={editing}
          weeks={(course?.task_weeks ?? []).map((w: Row) => Number(w.number))}
          modules={modulesByWeek}
          onClose={() => setEditing(null)}
          onSaved={(m) => { say(m); load(); }}
          onDone={() => { setEditing(null); load(); }}
        />
      )}
      {resourcesFor && <VideoResources video={resourcesFor} onClose={() => setResourcesFor(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

type Upload = { pct: number; status: "idle" | "uploading" | "done" | "error"; error?: string; abort?: () => void };

function VideoForm({ row, weeks, modules, onClose, onSaved, onDone }: {
  row: Row; weeks: number[]; modules: Record<number, string[]>; onClose: () => void; onSaved: (m: string) => void; onDone: () => void;
}) {
  const [v, setV] = useState<Row>({ ...row, durationText: row.duration_seconds ? fmtDuration(row.duration_seconds) : "" });
  const [file, setFile] = useState<File | null>(null);
  const [thumb, setThumb] = useState<File | null>(null);
  const [videoUp, setVideoUp] = useState<Upload>({ pct: 0, status: "idle" });
  const [thumbUp, setThumbUp] = useState<Upload>({ pct: 0, status: "idle" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const thumbPreview = useMemo(() => (thumb ? URL.createObjectURL(thumb) : null), [thumb]);
  const fileInput = useRef<HTMLInputElement>(null);
  const set = (k: string, val: unknown) => setV((p) => ({ ...p, [k]: val }));
  const weekOptions = weeks.length ? weeks : Array.from({ length: 26 }, (_, i) => i + 1);

  const pickFile = (f: File | undefined) => {
    setErr("");
    if (!f) return;
    if (!VIDEO_TYPES.includes(f.type)) return setErr("Choose an MP4 or WebM video.");
    if (f.size > MAX_VIDEO_MB * 1024 * 1024) return setErr(`The video is larger than ${MAX_VIDEO_MB} MB.`);
    setFile(f);
    setVideoUp({ pct: 0, status: "idle" });
    // Read the duration from the file itself so the admin doesn't have to type it.
    const el = document.createElement("video");
    el.preload = "metadata";
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) setV((p) => ({ ...p, durationText: fmtDuration(Math.round(el.duration)) }));
      URL.revokeObjectURL(el.src);
    };
    el.src = URL.createObjectURL(f);
  };
  const pickThumb = (f: File | undefined) => {
    setErr("");
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type)) return setErr("The thumbnail must be a PNG, JPG or WebP image.");
    if (f.size > 5 * 1024 * 1024) return setErr("The thumbnail must be under 5 MB.");
    setThumb(f);
  };

  const runUpload = async (id: string, kind: "file" | "thumbnail", f: File, setUp: (u: Upload) => void) => {
    const job = uploadLearningFile(id, kind, f, (pct) => setUp({ pct, status: "uploading", abort: job.abort }));
    setUp({ pct: 0, status: "uploading", abort: job.abort });
    try { const r = await job.promise; setUp({ pct: 100, status: "done" }); return r; }
    catch (e) { setUp({ pct: 0, status: "error", error: e instanceof Error ? e.message : "Upload failed" }); return null; }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    const duration = v.durationText ? parseDuration(v.durationText) : 0;
    if (!String(v.title).trim()) return setErr("Enter a title.");
    if (!String(v.module).trim()) return setErr("Enter a module name (e.g. HTML Basics).");
    if (Number.isNaN(duration)) return setErr("Enter the duration as minutes:seconds, e.g. 12:30.");
    if (v.published && !file && !row.file) return setErr("Choose the video file before publishing.");
    setBusy(true);
    try {
      // 1. Details (always saved as a draft first, so a failed upload never publishes a broken video).
      const { durationText, file: _f, thumbnail_url, stream_url, ...rest } = v;
      // New videos and new files are saved as drafts until the upload succeeds; otherwise use the checkbox.
      const publishLater = !!v.published && (!!file || !row.id);
      let saved = await saveVideo({ ...rest, duration_seconds: duration, published: file || !row.id ? false : !!v.published });
      // 2. Files.
      if (file) { const r = await runUpload(saved.id, "file", file, setVideoUp); if (!r) { setBusy(false); onSaved("Details saved, but the video upload failed — retry it below."); setV((p) => ({ ...p, id: saved.id })); return; } saved = r; }
      if (thumb) { const r = await runUpload(saved.id, "thumbnail", thumb, setThumbUp); if (r) saved = r; }
      // 3. Publish if asked.
      if (publishLater) saved = await saveVideo({ id: saved.id, published: true });
      onSaved(row.id ? "Video updated" : "Video added");
      onDone();
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not save");
    }
    setBusy(false);
  };

  return (
    <div className="scrim" onClick={() => !busy && onClose()}>
      <form className="panel wide" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <h3>{row.id ? "Edit video" : "Add video"}</h3>
        <label><span>Title <i>*</i></span><input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. HTML Introduction" /></label>
        <label>Description<textarea rows={3} value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} /></label>
        <div className="fgrid">
          <label><span>Week <i>*</i></span>
            <select value={v.week} onChange={(e) => set("week", Number(e.target.value))}>{weekOptions.map((w) => <option key={w} value={w}>Week {w}</option>)}</select>
          </label>
          <label><span>Module <i>*</i></span>
            <input list="module-names" value={v.module} onChange={(e) => set("module", e.target.value)} placeholder="e.g. HTML Basics" />
            <datalist id="module-names">{(modules[v.week] ?? []).map((m) => <option key={m} value={m} />)}</datalist>
          </label>
          <label>Duration (min:sec)
            <input value={v.durationText} onChange={(e) => set("durationText", e.target.value)} placeholder="12:30" />
            <em>Filled in from the file when you choose one.</em>
          </label>
        </div>

        <fieldset className="reqs upload-box">
          <legend>Video file (MP4 or WebM, up to {MAX_VIDEO_MB} MB)</legend>
          {row.file && !file && <p className="crm-none">Current: {row.file.original_name || "video"} · {fmtSize(row.file.size)}</p>}
          {row.stream_url && !file && <video className="admin-preview" src={apiUrl(row.stream_url)} controls preload="metadata" />}
          <div className="lms-row">
            <input ref={fileInput} type="file" accept="video/mp4,video/webm" onChange={(e) => pickFile(e.target.files?.[0])} aria-label="Video file" />
          </div>
          {file && <p className="crm-none">{file.name} · {fmtSize(file.size)}</p>}
          <Progress up={videoUp} label="Video" onRetry={v.id && file ? () => runUpload(v.id, "file", file, setVideoUp).then((r) => r && onSaved("Video uploaded")) : undefined} />
        </fieldset>

        <fieldset className="reqs upload-box">
          <legend>Thumbnail (optional · PNG, JPG or WebP)</legend>
          <div className="lms-row">
            {(thumbPreview || row.thumbnail_url) ? <img className="thumb-preview" src={thumbPreview ?? apiUrl(row.thumbnail_url)} alt="Thumbnail preview" /> : <span className="thumb-preview empty"><ImageIcon size={18} /></span>}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => pickThumb(e.target.files?.[0])} aria-label="Thumbnail image" />
          </div>
          <Progress up={thumbUp} label="Thumbnail" />
        </fieldset>

        <label className="check"><input type="checkbox" checked={!!v.published} onChange={(e) => set("published", e.target.checked)} />Published (visible to assigned students)</label>
        <label className="check"><input type="checkbox" checked={v.comments_enabled !== false} onChange={(e) => set("comments_enabled", e.target.checked)} />Allow student comments on this video</label>
        {!row.id && <p className="crm-none">After saving, use “Resources” on the video to attach notes, slides and links.</p>}
        {err && <b className="ferr">{err}</b>}
        <div className="row">
          <button type="button" onClick={() => { videoUp.abort?.(); thumbUp.abort?.(); onClose(); }}>{busy ? "Cancel upload" : "Cancel"}</button>
          <button className="primary" disabled={busy}><UploadCloud size={15} /> {busy ? "Saving…" : row.id ? "Save video" : "Add video"}</button>
        </div>
      </form>
    </div>
  );
}

function Progress({ up, label, onRetry }: { up: Upload; label: string; onRetry?: () => void }) {
  if (up.status === "idle") return null;
  return (
    <div className="up-progress" role="status">
      <div className="lms-row">
        {up.status === "done" ? <CheckCircle2 size={15} className="ok" /> : up.status === "error" ? null : <CircleDashed size={15} className="spin" />}
        <span>{up.status === "error" ? `${label} upload failed: ${up.error}` : up.status === "done" ? `${label} uploaded` : `Uploading ${label.toLowerCase()}… ${up.pct}%`}</span>
        {up.status === "uploading" && up.abort && <button type="button" onClick={up.abort}>Cancel</button>}
        {up.status === "error" && onRetry && <button type="button" onClick={onRetry}>Retry</button>}
      </div>
      <div className="pbar"><i style={{ width: `${up.status === "done" ? 100 : up.pct}%` }} /></div>
    </div>
  );
}
