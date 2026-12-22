// Learning resources for one video: notes, slides, documents, spreadsheets, ZIPs, images and links.
// PDFs and images preview in a dialog (fetched with the session cookie, so private files stay private);
// other files download; links open in a new tab.
import { useEffect, useState } from "react";
import {
  BookOpen, Download, ExternalLink, Eye, FileArchive, FileImage, FileSpreadsheet, FileText, FolderOpen, Github, Globe, Loader2, Paperclip, Presentation,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ApiError, resourceFileUrl, studentFetch, type VideoResource, type VideoResourceType } from "@/lib/studentApi";

const STYLE: Record<VideoResourceType, { icon: typeof FileText; tone: string }> = {
  pdf: { icon: FileText, tone: "bg-rose-50 text-rose-600" },
  ppt: { icon: Presentation, tone: "bg-orange-50 text-orange-600" },
  doc: { icon: FileText, tone: "bg-blue-50 text-blue-600" },
  excel: { icon: FileSpreadsheet, tone: "bg-emerald-50 text-emerald-600" },
  zip: { icon: FileArchive, tone: "bg-amber-50 text-amber-600" },
  image: { icon: FileImage, tone: "bg-fuchsia-50 text-fuchsia-600" },
  website: { icon: Globe, tone: "bg-sky-50 text-sky-600" },
  github: { icon: Github, tone: "bg-slate-100 text-slate-800" },
  docs: { icon: BookOpen, tone: "bg-violet-50 text-violet-600" },
  other: { icon: Paperclip, tone: "bg-slate-100 text-slate-600" },
};
const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

export default function VideoResources({ videoId, onAuthError }: { videoId: string; onAuthError: (e: unknown) => void }) {
  const [list, setList] = useState<VideoResource[] | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ r: VideoResource; src: string | null } | null>(null);

  useEffect(() => {
    let active = true;
    setList(null); setError("");
    studentFetch<VideoResource[]>(`/api/student/learning/videos/${videoId}/resources`)
      .then((d) => active && setList(d))
      .catch((e) => {
        if (!active) return;
        if (e instanceof ApiError && e.status === 401) onAuthError(e);
        setError(e instanceof Error ? e.message : "Could not load resources.");
        setList([]);
      });
    return () => { active = false; };
  }, [videoId, onAuthError]);

  // The preview is fetched as a blob with the session cookie and shown from a local object URL.
  const openPreview = async (r: VideoResource) => {
    setPreview({ r, src: null });
    try {
      const res = await fetch(resourceFileUrl(r), { credentials: "include" });
      if (!res.ok) throw new Error(res.status === 403 ? "You don't have access to this file." : "Could not open the file.");
      setPreview({ r, src: URL.createObjectURL(await res.blob()) });
    } catch (e) {
      setPreview(null);
      toast.error(e instanceof Error ? e.message : "Could not open the file.");
    }
  };
  const closePreview = () => {
    if (preview?.src) URL.revokeObjectURL(preview.src);
    setPreview(null);
  };

  return (
    <section aria-labelledby="resources-heading" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="resources-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <FolderOpen className="h-5 w-5 text-primary" /> Learning resources
        </h2>
        {list && list.length > 0 && <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-primary">{list.length}</span>}
      </div>

      {!list && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex gap-3 rounded-lg border border-slate-100 p-3"><Skeleton className="h-11 w-11 rounded-lg" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div></div>
          ))}
        </div>
      )}
      {list && !list.length && (
        <div className="mt-4 rounded-lg border border-dashed border-slate-200 p-6 text-center">
          <FolderOpen className="mx-auto h-7 w-7 text-slate-300" />
          <p className="mt-2 text-sm text-slate-500">{error || "No resources for this video yet. Your trainer may add notes and links later."}</p>
        </div>
      )}
      {list && list.length > 0 && (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {list.map((r) => {
            const s = STYLE[r.type] ?? STYLE.other;
            const Icon = s.icon;
            return (
              <li key={r.id} className="group flex flex-col gap-3 rounded-lg border border-slate-200 p-3 transition hover:border-primary/40 hover:shadow-sm">
                <div className="flex min-w-0 gap-3">
                  <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-lg", s.tone)}><Icon className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900" title={r.title}>{r.title}</p>
                    <p className="truncate text-xs text-slate-500">
                      {r.type_label}
                      {r.file && <>{r.type_label.toUpperCase() !== r.file.ext.toUpperCase() && <> · {r.file.ext.toUpperCase()}</>} · {fmtSize(r.file.size)}</>}
                      {r.url && <> · {host(r.url)}</>}
                    </p>
                    {r.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{r.description}</p>}
                  </div>
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  {r.source === "link" && r.url && (
                    <Button asChild size="sm" variant="outline" className="h-8">
                      <a href={r.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Open link</a>
                    </Button>
                  )}
                  {r.file && r.preview && (
                    <Button size="sm" variant="outline" className="h-8" onClick={() => void openPreview(r)}><Eye className="mr-1.5 h-3.5 w-3.5" /> Preview</Button>
                  )}
                  {r.file && (
                    <Button asChild size="sm" className="h-8">
                      <a href={resourceFileUrl(r, true)} download={r.file.name}><Download className="mr-1.5 h-3.5 w-3.5" /> Download</a>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!preview} onOpenChange={(o) => !o && closePreview()}>
        <DialogContent className="flex h-[90vh] max-w-5xl flex-col gap-3 p-4 sm:p-5">
          <div className="pr-8">
            <DialogTitle className="truncate">{preview?.r.title}</DialogTitle>
            <DialogDescription className="text-xs">{preview?.r.file?.name}</DialogDescription>
          </div>
          <div className="min-h-0 flex-1 overflow-auto rounded-lg bg-slate-100">
            {!preview?.src && <p className="flex h-full items-center justify-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Opening…</p>}
            {preview?.src && preview.r.preview === "pdf" && <iframe src={preview.src} title={preview.r.title} className="h-full w-full rounded-lg bg-white" />}
            {preview?.src && preview.r.preview === "image" && <img src={preview.src} alt={preview.r.title} className="mx-auto max-h-full object-contain" />}
          </div>
          {preview?.r.file && (
            <div className="flex justify-end">
              <Button asChild size="sm"><a href={resourceFileUrl(preview.r, true)} download={preview.r.file.name}><Download className="mr-1.5 h-4 w-4" /> Download</a></Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
