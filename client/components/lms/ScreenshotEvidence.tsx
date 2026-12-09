// Screenshot evidence for a task: upload images directly (Cloudinary / ImageKit via a server-made signature)
// or add GitHub screenshot links / a GitHub folder. Shows previews and lets the student remove items.
import { useRef, useState } from "react";
import { Github, ImagePlus, Loader2, Trash2, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ApiError, studentFetch, type LmsConfig, type Screenshot, type UploadSignature } from "@/lib/studentApi";

const TYPES = ["image/png", "image/jpeg", "image/webp"];

export default function ScreenshotEvidence({ base, config, value, onChange, required, error }: {
  /** /api/student/courses/:cid/tasks/:tid */
  base: string;
  config: LmsConfig | null;
  value: Screenshot[];
  onChange: (next: Screenshot[]) => void;
  required: boolean;
  error?: string;
}) {
  const uploadsOn = !!config && config.screenshots.provider !== "none";
  const linksOn = config?.screenshots.allow_github_links !== false;
  const max = config?.screenshots.max_count ?? 5;
  const maxMb = config?.screenshots.max_size_mb ?? 5;
  const [mode, setMode] = useState<"upload" | "github">(uploadsOn ? "upload" : "github");
  const [busy, setBusy] = useState(false);
  const [links, setLinks] = useState("");
  const [folder, setFolder] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const room = max - value.length;

  const add = (items: Screenshot[]) => {
    const seen = new Set(value.map((v) => v.url));
    onChange([...value, ...items.filter((i) => !seen.has(i.url))].slice(0, max));
  };

  const uploadOne = async (file: File): Promise<Screenshot> => {
    const sig = await studentFetch<UploadSignature>(`${base}/upload-signature`, { method: "POST" });
    const form = new FormData();
    form.append("file", file);
    Object.entries(sig.fields).forEach(([k, v]) => form.append(k, String(v)));
    if (sig.provider === "imagekit") form.append("fileName", file.name);
    const r = await fetch(sig.upload_url, { method: "POST", body: form });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.error?.message || d?.message || "Upload failed. Please try again.");
    return sig.provider === "cloudinary"
      ? { source: "upload", provider: "cloudinary", public_id: d.public_id, url: d.secure_url }
      : { source: "upload", provider: "imagekit", file_id: d.fileId, url: d.url };
  };

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    if (list.length > room) return toast.error(`You can add ${room} more screenshot${room === 1 ? "" : "s"} (maximum ${max}).`);
    for (const f of list) {
      if (!TYPES.includes(f.type)) return toast.error(`${f.name}: use PNG, JPG or WebP images.`);
      if (f.size > maxMb * 1024 * 1024) return toast.error(`${f.name} is larger than ${maxMb} MB.`);
    }
    setBusy(true);
    try {
      const done: Screenshot[] = [];
      for (const f of list) done.push(await uploadOne(f));
      add(done);
      toast.success(`${done.length} screenshot${done.length === 1 ? "" : "s"} uploaded`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
    }
    setBusy(false);
    if (fileInput.current) fileInput.current.value = "";
  };

  const checkLinks = async () => {
    const urls = links.split(/\s+/).map((x) => x.trim()).filter(Boolean);
    if (!urls.length && !folder.trim()) return toast.error("Paste screenshot links or a GitHub folder link first.");
    setBusy(true);
    try {
      const r = await studentFetch<{ screenshots: Screenshot[] }>(`${base}/screenshot-links`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls, folder_url: folder.trim() || undefined }),
      });
      if (r.screenshots.length > room) toast.message(`Only the first ${room} screenshot${room === 1 ? "" : "s"} were added (maximum ${max}).`);
      add(r.screenshots.slice(0, room));
      setLinks(""); setFolder("");
    } catch (e) {
      toast.error(e instanceof ApiError || e instanceof Error ? e.message : "Could not check the links.");
    }
    setBusy(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
          <ImagePlus className="h-4 w-4 text-slate-400" /> Screenshots of your work
          {required ? <span className="text-rose-600">*</span> : <span className="text-xs font-normal text-slate-400">(optional)</span>}
        </span>
        <span className="text-xs text-slate-500">{value.length}/{max} added</span>
      </div>

      {value.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {value.map((s) => (
            <li key={s.url} className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
              <a href={s.url} target="_blank" rel="noreferrer"><img src={s.url} alt="Screenshot preview" className="aspect-video w-full object-cover" loading="lazy" /></a>
              <span className="absolute left-1.5 top-1.5 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                {s.source === "github" ? "GitHub" : "Uploaded"}
              </span>
              <button
                type="button" onClick={() => onChange(value.filter((v) => v.url !== s.url))}
                className="absolute right-1.5 top-1.5 rounded-full bg-white/95 p-1 text-rose-600 shadow hover:bg-rose-50"
                aria-label="Remove screenshot"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {room > 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 p-3">
          {uploadsOn && linksOn && (
            <div className="mb-3 inline-flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
              <button type="button" onClick={() => setMode("upload")} className={cn("rounded-md px-3 py-1", mode === "upload" ? "bg-white text-primary shadow-sm" : "text-slate-600")}>Upload images</button>
              <button type="button" onClick={() => setMode("github")} className={cn("rounded-md px-3 py-1", mode === "github" ? "bg-white text-primary shadow-sm" : "text-slate-600")}>GitHub links</button>
            </div>
          )}
          {mode === "upload" && uploadsOn ? (
            <div className="text-center">
              <input ref={fileInput} type="file" accept={TYPES.join(",")} multiple className="hidden" onChange={(e) => void onFiles(e.target.files)} />
              <Button type="button" variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />} Choose images
              </Button>
              <p className="mt-1.5 text-xs text-slate-500">PNG, JPG or WebP · up to {maxMb} MB each · {room} more allowed</p>
            </div>
          ) : linksOn ? (
            <div className="space-y-2">
              <p className="text-xs text-slate-500">
                Push your screenshots to your GitHub repository (e.g. a <code>screenshots</code> folder), then paste the image links or the folder link. The repository must be public.
              </p>
              <textarea
                rows={2} value={links} onChange={(e) => setLinks(e.target.value)}
                placeholder="https://github.com/you/repo/blob/main/screenshots/home.png"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                aria-label="Screenshot links, one per line"
              />
              <input
                value={folder} onChange={(e) => setFolder(e.target.value)}
                placeholder="or a folder: https://github.com/you/repo/tree/main/screenshots"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                aria-label="GitHub screenshot folder link"
              />
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void checkLinks()}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Github className="mr-2 h-4 w-4" />} Check and add
              </Button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Screenshot upload is not available right now. Please contact your trainer.</p>
          )}
        </div>
      )}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}
