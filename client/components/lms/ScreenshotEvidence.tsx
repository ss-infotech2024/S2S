// "Screenshots of your work": paste (Ctrl + V), drag and drop, or browse images. Each image uploads
// straight to Cloudinary (the student's own account from their profile, or the platform's) using
// parameters signed on the server — no secret ever reaches the browser. The server re-checks every
// image in that account before the submission is saved.
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ClipboardPaste, ImagePlus, Loader2, RefreshCw, Settings2, Trash2, UploadCloud } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ApiError, studentFetch, type LmsConfig, type Screenshot, type UploadSignature } from "@/lib/studentApi";

const TYPES = ["image/png", "image/jpeg", "image/webp"];
const ACCEPT = ".jpg,.jpeg,.png,.webp,image/png,image/jpeg,image/webp";

type Item = {
  key: string;
  preview: string;
  name: string;
  status: "uploading" | "done" | "error";
  progress: number;
  error?: string;
  file?: File;
  result?: Screenshot;
};

let seq = 0;
const nextKey = () => `shot-${Date.now()}-${seq++}`;

/** Uploads one image to the signed endpoint with progress events (fetch has no upload progress). */
function uploadWithProgress(sig: UploadSignature, file: File, onProgress: (pct: number) => void): Promise<Screenshot> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    Object.entries(sig.fields).forEach(([k, v]) => form.append(k, String(v)));
    if (sig.provider === "imagekit") form.append("fileName", file.name || "screenshot.png");
    form.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", sig.upload_url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new Error("Network error while uploading. Check your connection and try again."));
    xhr.onload = () => {
      let d: Record<string, any> = {};
      try { d = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status < 200 || xhr.status >= 300) return reject(new Error(d?.error?.message || d?.message || `Upload failed (HTTP ${xhr.status}).`));
      resolve(sig.provider === "cloudinary"
        ? { source: "upload", provider: "cloudinary", public_id: d.public_id, url: d.secure_url }
        : { source: "upload", provider: "imagekit", file_id: d.fileId, url: d.url });
    };
    xhr.send(form);
  });
}

export default function ScreenshotEvidence({ base, config, value, onChange, required, error, onBusyChange }: {
  /** /api/student/courses/:cid/tasks/:tid */
  base: string;
  config: LmsConfig | null;
  value: Screenshot[];
  onChange: (next: Screenshot[]) => void;
  required: boolean;
  error?: string;
  /** true while any image is still uploading (the form waits for it) */
  onBusyChange?: (busy: boolean) => void;
}) {
  const max = config?.screenshots.max_count ?? 5;
  const maxMb = config?.screenshots.max_size_mb ?? 5;
  const canUpload = !!config && config.screenshots.provider !== "none";
  const [items, setItems] = useState<Item[]>(() =>
    value.map((s) => ({ key: nextKey(), preview: s.url, name: "", status: "done", progress: 100, result: s })),
  );
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceKey = useRef<string | null>(null);
  const zone = useRef<HTMLDivElement>(null);

  // The parent only ever sees finished uploads, in the order shown.
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
    const done = items.filter((i) => i.status === "done" && i.result).map((i) => i.result!);
    const same = done.length === value.length && done.every((d, i) => d.url === value[i]?.url);
    if (!same) onChange(done);
    onBusyChange?.(items.some((i) => i.status === "uploading"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  useEffect(() => () => itemsRef.current.forEach((i) => i.file && URL.revokeObjectURL(i.preview)), []);

  const patch = (key: string, p: Partial<Item>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...p } : i)));

  const upload = useCallback(async (item: Item) => {
    try {
      const sig = await studentFetch<UploadSignature>(`${base}/upload-signature`, { method: "POST" });
      const result = await uploadWithProgress(sig, item.file!, (progress) => patch(item.key, { progress }));
      patch(item.key, { status: "done", progress: 100, result });
    } catch (e) {
      const msg = e instanceof ApiError || e instanceof Error ? e.message : "Upload failed.";
      patch(item.key, { status: "error", error: msg });
    }
  }, [base]);

  /** Validates and starts uploading files (optionally replacing one image). */
  const addFiles = useCallback((files: File[], replacing: string | null = null) => {
    setMessage("");
    if (!canUpload) { setMessage("Set up your Cloudinary account in your profile first."); return; }
    const valid: File[] = [];
    for (const f of files) {
      if (!TYPES.includes(f.type)) { setMessage(`${f.name || "That file"} isn't a JPG, PNG or WebP image.`); continue; }
      if (f.size > maxMb * 1024 * 1024) { setMessage(`${f.name || "That image"} is larger than ${maxMb} MB.`); continue; }
      valid.push(f);
    }
    if (!valid.length) return;
    const current = itemsRef.current;
    const room = max - current.length + (replacing ? 1 : 0);
    if (valid.length > room) setMessage(`You can add up to ${max} screenshots — ${room > 0 ? `only the first ${room} were added` : "remove one to add another"}.`);
    const fresh: Item[] = valid.slice(0, Math.max(0, room)).map((file) => ({
      key: nextKey(), file, name: file.name || "Pasted image", preview: URL.createObjectURL(file), status: "uploading", progress: 0,
    }));
    if (!fresh.length) return;
    setItems((list) => {
      if (!replacing) return [...list, ...fresh];
      const at = list.findIndex((i) => i.key === replacing);
      const old = list[at];
      if (old?.file) URL.revokeObjectURL(old.preview);
      const next = [...list];
      next.splice(at < 0 ? next.length : at, at < 0 ? 0 : 1, ...fresh);
      return next;
    });
    fresh.forEach((i) => void upload(i));
  }, [canUpload, max, maxMb, upload]);

  // Ctrl + V anywhere while the task panel is open.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      addFiles(files.map((f, i) => (f.name ? f : new File([f], `pasted-${Date.now()}-${i}.png`, { type: f.type }))));
      zone.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addFiles]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    addFiles(Array.from(e.dataTransfer.files));
  };
  const remove = (key: string) => setItems((list) => {
    const it = list.find((i) => i.key === key);
    if (it?.file) URL.revokeObjectURL(it.preview);
    return list.filter((i) => i.key !== key);
  });
  const retry = (it: Item) => { patch(it.key, { status: "uploading", progress: 0, error: undefined }); void upload({ ...it }); };
  const browse = (replacing: string | null = null) => { replaceKey.current = replacing; fileInput.current?.click(); };
  const notConfigured = !canUpload;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
          <ImagePlus className="h-4 w-4 text-slate-400" /> Screenshots of Your Work
          {required ? <span className="text-rose-600">*</span> : <span className="text-xs font-normal text-slate-400">(optional)</span>}
        </span>
        <span className="text-xs text-slate-500">{items.length}/{max} added</span>
      </div>

      {notConfigured ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="flex items-start gap-2 font-medium"><Settings2 className="mt-0.5 h-4 w-4 shrink-0" /> Connect your Cloudinary account to upload screenshots.</p>
          <p className="mt-1 text-xs text-amber-800">Add your Cloudinary cloud name, API key and API secret once in your profile. Your secret is stored encrypted and never shown again.</p>
          <Button asChild size="sm" variant="outline" className="mt-3 bg-white"><Link to="/student-dashboard/profile">Set up Cloudinary</Link></Button>
        </div>
      ) : (
        <div
          ref={zone}
          role="button"
          tabIndex={0}
          aria-label="Add screenshots: paste with Ctrl + V, drop images here, or press Enter to browse"
          onClick={() => browse()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), browse())}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={cn(
            "cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            dragging ? "border-primary bg-primary/5" : "border-slate-300 bg-slate-50/60 hover:border-primary/50 hover:bg-violet-50/40",
          )}
        >
          <UploadCloud className={cn("mx-auto h-7 w-7", dragging ? "text-primary" : "text-slate-400")} aria-hidden="true" />
          <p className="mt-2 text-sm text-slate-700">
            Paste your screenshots directly here using <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs font-semibold">Ctrl + V</kbd>, drag and drop images, or browse files to upload.
          </p>
          <div className="mt-3 flex items-center justify-center gap-2">
            <Button type="button" size="sm" variant="outline" className="bg-white" onClick={(e) => { e.stopPropagation(); browse(); }}>
              <ImagePlus className="mr-1.5 h-4 w-4" /> Browse Files
            </Button>
            <span className="hidden items-center gap-1 text-xs text-slate-500 sm:inline-flex"><ClipboardPaste className="h-3.5 w-3.5" /> or paste</span>
          </div>
          <p className="mt-2 text-xs text-slate-500">JPG, JPEG, PNG or WEBP · up to {maxMb} MB each · up to {max} screenshots</p>
        </div>
      )}
      <input
        ref={fileInput} type="file" accept={ACCEPT} multiple className="hidden" data-testid="screenshot-input"
        onChange={(e) => { addFiles(Array.from(e.target.files ?? []), replaceKey.current); replaceKey.current = null; e.target.value = ""; }}
      />

      {items.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Screenshot previews">
          {items.map((it, i) => (
            <li key={it.key} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <img src={it.preview} alt={`Screenshot ${i + 1}`} className={cn("aspect-video w-full object-cover", it.status !== "done" && "opacity-60")} />
              {it.status === "uploading" && (
                <div className="absolute inset-x-0 bottom-0 bg-white/90 px-2 py-1.5">
                  <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600"><span className="flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" /> Uploading</span><span>{it.progress}%</span></div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-primary transition-[width]" style={{ width: `${it.progress}%` }} /></div>
                </div>
              )}
              {it.status === "error" && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-rose-50/95 p-2 text-center">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  <p className="line-clamp-2 text-[11px] text-rose-700">{it.error}</p>
                  {it.file && <button type="button" onClick={() => retry(it)} className="rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-700 shadow-sm">Retry</button>}
                </div>
              )}
              {it.status === "done" && it.result?.source === "github" && (
                <span className="absolute left-1.5 top-1.5 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">GitHub</span>
              )}
              <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {!notConfigured && it.status !== "uploading" && (
                  <button type="button" onClick={() => browse(it.key)} className="rounded-full bg-white/95 p-1 text-slate-700 shadow hover:bg-slate-100" aria-label={`Replace screenshot ${i + 1}`}>
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                )}
                <button type="button" onClick={() => remove(it.key)} className="rounded-full bg-white/95 p-1 text-rose-600 shadow hover:bg-rose-50" aria-label={`Remove screenshot ${i + 1}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {message && <p className="text-xs text-amber-700" role="status">{message}</p>}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
