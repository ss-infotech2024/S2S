// Resources attached to one video (PDF notes, slides, documents, spreadsheets, ZIPs, images, and links to
// websites, GitHub or documentation). Each can be added, edited, reordered and deleted on its own; files
// are streamed to the API, which checks the extension and the file's content and stores it outside MongoDB.
import { FormEvent, useEffect, useState } from "react";
import {
  ArrowDown, ArrowUp, Download, ExternalLink, FileArchive, FileImage, FileSpreadsheet, FileText, Github, Globe, BookOpen, Paperclip, Pencil, Plus, Presentation, Trash2, UploadCloud, X,
} from "lucide-react";
import {
  listVideoResources, saveVideoResource, deleteVideoResource, reorderVideoResources, uploadResourceFile, openResourceFile,
  RESOURCE_TYPES, Row, VideoResource, ResourceType,
} from "./store";

const MAX_MB = 50;
const ICON: Record<ResourceType, typeof FileText> = {
  pdf: FileText, ppt: Presentation, doc: FileText, excel: FileSpreadsheet, zip: FileArchive, image: FileImage,
  website: Globe, github: Github, docs: BookOpen, other: Paperclip,
};
const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const typeInfo = (t: ResourceType) => RESOURCE_TYPES.find((x) => x.value === t)!;

export default function VideoResources({ video, onClose }: { video: Row; onClose: () => void }) {
  const [list, setList] = useState<VideoResource[] | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [msg, setMsg] = useState("");
  const say = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 4000); };
  const load = () => listVideoResources(video.id).then(setList).catch((e) => { setList([]); say(e.message); });
  useEffect(() => { load(); }, [video.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const move = async (i: number, dir: -1 | 1) => {
    if (!list) return;
    const next = [...list];
    const [it] = next.splice(i, 1);
    next.splice(i + dir, 0, it);
    setList(next);
    try { await reorderVideoResources(video.id, next.map((r) => r.id)); } catch (e) { say(e instanceof Error ? e.message : "Could not reorder"); load(); }
  };
  const remove = async (r: VideoResource) => {
    if (!confirm(`Delete the resource "${r.title}"?${r.file ? " Its file is removed too." : ""}`)) return;
    try { await deleteVideoResource(r.id); say("Resource deleted"); load(); } catch (e) { say(e instanceof Error ? e.message : "Could not delete"); }
  };
  const open = (r: VideoResource, download = false) => {
    if (r.source === "link" && r.url) window.open(r.url, "_blank", "noopener,noreferrer");
    else openResourceFile(r, download).catch((e) => say(e.message));
  };

  return (
    <div className="scrim" onClick={onClose}>
      <div className="panel wide" onClick={(e) => e.stopPropagation()}>
        <div className="lms-row res-head">
          <h3>Resources · {video.title}</h3>
          <button className="primary" onClick={() => setEditing({ type: "pdf", source: "file", title: "", description: "", url: "" })}><Plus size={15} /> Add resource</button>
          <button onClick={onClose} aria-label="Close"><X size={15} /></button>
        </div>
        <p className="crm-none">
          Students see these under the video, in this order: notes, slides, practice files, documentation and source code links.
          PDFs and images open in the browser; other files download. Files up to {MAX_MB} MB.
        </p>

        {!list && <p className="crm-none">Loading…</p>}
        {list && !list.length && <p className="empty">No resources yet. Select “Add resource” to attach notes, slides or useful links to this video.</p>}
        {list && !!list.length && (
          <ol className="learn-seq">
            {list.map((r, i) => {
              const Icon = ICON[r.type] ?? Paperclip;
              return (
                <li key={r.id} className={r.pending ? "muted" : ""}>
                  <span className="seq-no">{i + 1}</span>
                  <span className={`seq-icon res-ic t-${r.type}`}><Icon size={18} aria-hidden="true" /></span>
                  <span className="seq-main">
                    <b>{r.title}</b>
                    <span className="crm-none">
                      {r.type_label}
                      {r.source === "link" && r.url && <> · {new URL(r.url).hostname}</>}
                      {r.file && <> · {r.file.name} · {fmtSize(r.file.size)}</>}
                      {r.pending && <> · <em className="warn">no file uploaded — hidden from students</em></>}
                    </span>
                    {r.description && <span className="crm-none res-desc">{r.description}</span>}
                  </span>
                  <span className="seq-actions">
                    <button title="Move up" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button>
                    <button title="Move down" aria-label="Move down" disabled={i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button>
                    {(r.url || r.file) && <button onClick={() => open(r)} aria-label={`Open ${r.title}`}><ExternalLink size={14} /> Open</button>}
                    {r.file && <button onClick={() => open(r, true)} aria-label={`Download ${r.title}`}><Download size={14} /></button>}
                    <button onClick={() => setEditing(r)} aria-label={`Edit ${r.title}`}><Pencil size={14} /> Edit</button>
                    <button className="danger" onClick={() => remove(r)} aria-label={`Delete ${r.title}`}><Trash2 size={14} /></button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {msg && <p className="crm-none" role="status">{msg}</p>}
      </div>
      {editing && (
        <ResourceForm
          videoId={video.id} row={editing}
          onClose={() => setEditing(null)}
          onSaved={(m) => { setEditing(null); say(m); load(); }}
        />
      )}
    </div>
  );
}

function ResourceForm({ videoId, row, onClose, onSaved }: { videoId: string; row: Row; onClose: () => void; onSaved: (m: string) => void }) {
  const [v, setV] = useState<Row>({ ...row, url: row.url ?? "" });
  const [file, setFile] = useState<File | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [abort, setAbort] = useState<(() => void) | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const info = typeInfo(v.type);
  const linkOnly = info.ext === null;
  const source: "file" | "link" = linkOnly ? "link" : v.source;
  const set = (k: string, val: unknown) => setV((p) => ({ ...p, [k]: val }));
  const ext = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

  const pick = (f: File | undefined) => {
    setErr("");
    if (!f) return setFile(null);
    if (!info.ext?.includes(ext(f.name))) return setErr(`Choose a ${info.ext?.map((x) => `.${x}`).join(", ")} file for this type.`);
    if (f.size > MAX_MB * 1024 * 1024) return setErr(`The file is larger than ${MAX_MB} MB.`);
    setFile(f);
    if (!String(v.title).trim()) set("title", f.name.replace(/\.[^.]+$/, ""));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!String(v.title).trim()) return setErr("Enter a title.");
    if (source === "link" && !/^https?:\/\/\S+$/i.test(String(v.url).trim())) return setErr("Enter a full link starting with https://");
    if (source === "file" && !file && !row.file) return setErr("Choose the file to upload.");
    if (file && !info.ext?.includes(ext(file.name))) return setErr("The chosen file doesn't match the resource type.");
    setBusy(true);
    try {
      const saved = await saveVideoResource(videoId, { id: v.id ?? row.id, title: v.title, description: v.description, type: v.type, source, url: source === "link" ? String(v.url).trim() : undefined });
      if (source === "file" && file) {
        const job = uploadResourceFile(saved.id, file, setPct);
        setAbort(() => job.abort);
        setPct(0);
        try { await job.promise; } catch (error) {
          setBusy(false); setPct(null);
          // Keep the saved details; the admin can retry the upload from the same form.
          setV((p) => ({ ...p, id: saved.id }));
          return setErr(`Details saved, but the upload failed: ${error instanceof Error ? error.message : "try again"}`);
        }
      }
      onSaved(row.id ? "Resource updated" : "Resource added");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not save");
    }
    setBusy(false);
  };

  return (
    <div className="scrim" style={{ zIndex: 11 }} onClick={() => !busy && onClose()}>
      <form className="panel" onClick={(e) => e.stopPropagation()} onSubmit={submit} noValidate>
        <h3>{row.id ? "Edit resource" : "Add resource"}</h3>
        <label><span>Resource type <i>*</i></span>
          <select value={v.type} onChange={(e) => { set("type", e.target.value); setFile(null); }}>
            {RESOURCE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
        <label><span>Title <i>*</i></span><input value={v.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. HTML Notes" maxLength={200} /></label>
        <label>Short description<textarea rows={2} value={v.description ?? ""} onChange={(e) => set("description", e.target.value)} maxLength={1000} placeholder="What students will find in it" /></label>
        {!linkOnly && (
          <div className="segbtn" role="radiogroup" aria-label="Source">
            <button type="button" className={source === "file" ? "on" : ""} onClick={() => set("source", "file")}>Upload a file</button>
            <button type="button" className={source === "link" ? "on" : ""} onClick={() => set("source", "link")}>External link</button>
          </div>
        )}
        {source === "link" ? (
          <label><span>URL <i>*</i></span>
            <input type="url" value={v.url} onChange={(e) => set("url", e.target.value)} placeholder={v.type === "github" ? "https://github.com/user/repo" : "https://"} />
            {v.type === "github" && <em>Must be a github.com link.</em>}
          </label>
        ) : (
          <fieldset className="reqs upload-box">
            <legend>File ({info.ext?.map((x) => `.${x}`).join(", ")} · up to {MAX_MB} MB)</legend>
            {row.file && !file && <p className="crm-none">Current: {row.file.name} · {fmtSize(row.file.size)}</p>}
            <input type="file" accept={info.ext?.map((x) => `.${x}`).join(",")} onChange={(e) => pick(e.target.files?.[0])} aria-label="Resource file" />
            {file && <p className="crm-none">{file.name} · {fmtSize(file.size)}</p>}
            {pct !== null && (
              <div className="up-progress" role="status">
                <span>Uploading… {pct}%</span>
                <div className="pbar"><i style={{ width: `${pct}%` }} /></div>
              </div>
            )}
          </fieldset>
        )}
        {err && <b className="ferr">{err}</b>}
        <div className="row">
          <button type="button" onClick={() => { abort?.(); onClose(); }}>{busy ? "Cancel upload" : "Cancel"}</button>
          <button className="primary" disabled={busy}><UploadCloud size={15} /> {busy ? "Saving…" : row.id ? "Save resource" : "Add resource"}</button>
        </div>
      </form>
    </div>
  );
}
