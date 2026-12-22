// YouTube-style discussion under a learning video: comments, one level of threaded replies, likes,
// edit/delete of your own comments, and reporting. Top-level comments load in pages as you scroll;
// replies load when a thread is opened. The server enforces ownership, access and duplicate likes.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Flag, Loader2, MessageSquare, MessageSquareOff, MoreVertical, Pencil, ThumbsUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { ApiError, studentFetch, type CommentsPage, type VideoComment } from "@/lib/studentApi";

const MAX = 2000;
const json = (method: string, body?: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const REASONS = [
  { value: "spam", label: "Spam or advertising" },
  { value: "abuse", label: "Harassment or bullying" },
  { value: "inappropriate", label: "Inappropriate content" },
  { value: "off_topic", label: "Off topic" },
  { value: "other", label: "Something else" },
];

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function timeAgo(iso: string) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, sec] of units) if (Math.abs(s) >= sec) return rtf.format(Math.round(s / sec), unit);
  return "just now";
}
const TONES = ["from-violet-600 to-fuchsia-500", "from-indigo-600 to-violet-500", "from-purple-700 to-pink-500", "from-fuchsia-600 to-rose-500", "from-violet-700 to-indigo-500"];
function Avatar({ name, initials, small }: { name?: string; initials?: string; small?: boolean }) {
  const tone = TONES[[...(name ?? "?")].reduce((n, ch) => n + ch.charCodeAt(0), 0) % TONES.length];
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-bold text-white", tone, small ? "h-7 w-7 text-[11px]" : "h-10 w-10 text-sm")}>
      {initials ?? "?"}
    </span>
  );
}
const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";

export default function VideoComments({ videoId, me, enabled: enabledProp, onAuthError }: {
  videoId: string; me: string; enabled: boolean; onAuthError: (e: unknown) => void;
}) {
  const [sort, setSort] = useState<"top" | "newest">("newest");
  const [items, setItems] = useState<VideoComment[] | null>(null);
  const [total, setTotal] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [enabled, setEnabled] = useState(enabledProp);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reporting, setReporting] = useState<VideoComment | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 401) onAuthError(e);
    else toast.error(e instanceof Error ? e.message : "Something went wrong.");
  }, [onAuthError]);

  const fetchPage = useCallback((offset: number) =>
    studentFetch<CommentsPage>(`/api/student/learning/videos/${videoId}/comments?sort=${sort}&offset=${offset}&limit=15`), [videoId, sort]);

  useEffect(() => {
    let active = true;
    setItems(null);
    fetchPage(0).then((p) => {
      if (!active) return;
      setItems(p.items); setTotal(p.total); setNext(p.next_offset); setEnabled(p.enabled !== false);
    }).catch((e) => { if (active) { fail(e); setItems([]); } });
    return () => { active = false; };
  }, [fetchPage, fail]);

  const loadMore = useCallback(async () => {
    if (next === null || loadingMore) return;
    setLoadingMore(true);
    try {
      const p = await fetchPage(next);
      // Skip anything already shown (new comments shift the pages).
      setItems((list) => [...(list ?? []), ...p.items.filter((c) => !(list ?? []).some((x) => x.id === c.id))]);
      setNext(p.next_offset); setTotal(p.total);
    } catch (e) { fail(e); }
    setLoadingMore(false);
  }, [next, loadingMore, fetchPage, fail]);

  // Lazy loading: fetch the next page when the end of the list scrolls into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || next === null) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && void loadMore(), { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, [next, loadMore]);

  const post = async (body: string, parentId?: string) => {
    const c = await studentFetch<VideoComment>(`/api/student/learning/videos/${videoId}/comments`, json("POST", { body, parent_id: parentId }));
    setTotal((t) => t + 1);
    if (!parentId) setItems((list) => [c, ...(list ?? [])]);
    return c;
  };
  const patch = (id: string, change: Partial<VideoComment>) => setItems((list) => list?.map((c) => (c.id === id ? { ...c, ...change } : c)) ?? list);
  const removeTop = (id: string, keptThread: boolean, counted = true) => {
    if (counted) setTotal((t) => Math.max(0, t - 1));
    if (keptThread) patch(id, { deleted: true, body: "", author: null, mine: false, liked: false, like_count: 0 });
    else setItems((list) => list?.filter((c) => c.id !== id) ?? list);
  };

  return (
    <section aria-labelledby="comments-heading" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h2 id="comments-heading" className="text-lg font-bold text-slate-900">{items ? `${total} Comment${total === 1 ? "" : "s"}` : "Comments"}</h2>
        <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm" role="radiogroup" aria-label="Sort comments">
          {(["newest", "top"] as const).map((s) => (
            <button key={s} type="button" role="radio" aria-checked={sort === s} onClick={() => setSort(s)}
              className={cn("rounded-md px-3 py-1 font-medium transition", sort === s ? "bg-white text-primary shadow-sm" : "text-slate-500 hover:text-slate-800")}>
              {s === "newest" ? "Newest" : "Top"}
            </button>
          ))}
        </div>
      </div>

      {enabled ? (
        <Composer me={me} className="mt-4" placeholder="Add a comment… ask a question or share a tip" onSubmit={(b) => post(b)} onError={fail} />
      ) : (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500"><MessageSquareOff className="h-4 w-4" /> Comments are turned off for this video.</p>
      )}

      {!items && (
        <div className="mt-6 space-y-5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex gap-3"><Skeleton className="h-10 w-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-3 w-40" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></div></div>
          ))}
        </div>
      )}
      {items && !items.length && (
        <div className="mt-6 rounded-lg border border-dashed border-slate-200 p-8 text-center">
          <MessageSquare className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-2 font-semibold text-slate-700">No comments yet</p>
          <p className="text-sm text-slate-500">{enabled ? "Be the first to ask a question or share what you learned." : "Nothing has been posted here."}</p>
        </div>
      )}
      {items && items.length > 0 && (
        <ul className="mt-6 space-y-6">
          {items.map((c) => (
            <CommentThread
              key={c.id} comment={c} me={me} enabled={enabled} videoId={videoId}
              onPost={post} onChange={(ch) => patch(c.id, ch)} onDeleted={(kept, counted) => removeTop(c.id, kept, counted)}
              onReport={setReporting} onError={fail} onReplyDeleted={() => setTotal((t) => Math.max(0, t - 1))}
            />
          ))}
        </ul>
      )}
      <div ref={sentinel} />
      {next !== null && items && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" size="sm" onClick={() => void loadMore()} disabled={loadingMore}>
            {loadingMore && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Load more comments
          </Button>
        </div>
      )}

      <ReportDialog comment={reporting} onClose={() => setReporting(null)} onError={fail} />
    </section>
  );
}

/* ---------- Composer ---------- */

function Composer({ me, onSubmit, onError, onCancel, placeholder, initial = "", autoFocus, small, className, submitLabel = "Comment" }: {
  me: string; onSubmit: (body: string) => Promise<unknown>; onError: (e: unknown) => void; onCancel?: () => void;
  placeholder: string; initial?: string; autoFocus?: boolean; small?: boolean; className?: string; submitLabel?: string;
}) {
  const [text, setText] = useState(initial);
  const [focused, setFocused] = useState(!!autoFocus);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const grow = () => { const el = area.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; } };
  useEffect(grow, [text]);
  useEffect(() => { if (autoFocus) area.current?.focus(); }, [autoFocus]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      await onSubmit(body);
      setText(""); setFocused(false); onCancel?.();
    } catch (err) { onError(err); }
    setBusy(false);
  };
  const cancel = () => { setText(initial); setFocused(false); onCancel?.(); };

  return (
    <form onSubmit={submit} className={cn("flex gap-3", className)}>
      <Avatar name={me} initials={initialsOf(me)} small={small} />
      <div className="min-w-0 flex-1">
        <textarea
          ref={area} rows={1} value={text} maxLength={MAX} placeholder={placeholder} aria-label={placeholder}
          onFocus={() => setFocused(true)} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit(); if (e.key === "Escape" && onCancel) cancel(); }}
          className="block w-full resize-none overflow-hidden border-0 border-b border-slate-300 bg-transparent px-0 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-0"
        />
        {(focused || text) && (
          <div className="mt-2 flex items-center justify-end gap-2">
            {text.length > MAX - 200 && <span className="mr-auto text-xs text-slate-400">{text.length}/{MAX}</span>}
            <Button type="button" variant="ghost" size="sm" onClick={cancel} disabled={busy}>Cancel</Button>
            <Button type="submit" size="sm" disabled={busy || !text.trim()}>{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{submitLabel}</Button>
          </div>
        )}
      </div>
    </form>
  );
}

/* ---------- One comment (and, for top-level comments, its replies) ---------- */

function CommentBody({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 320 || text.split("\n").length > 5;
  return (
    <div>
      <p className={cn("whitespace-pre-line break-words text-sm text-slate-800", long && !open && "line-clamp-4")}>{text}</p>
      {long && <button type="button" onClick={() => setOpen((o) => !o)} className="mt-0.5 text-xs font-semibold text-slate-500 hover:text-slate-800">{open ? "Show less" : "Read more"}</button>}
    </div>
  );
}

function CommentItem({ comment: c, me, enabled, small, onReply, onChange, onDelete, onReport, onError }: {
  comment: VideoComment; me: string; enabled: boolean; small?: boolean;
  onReply?: () => void; onChange: (ch: Partial<VideoComment>) => void; onDelete: () => void; onReport: () => void; onError: (e: unknown) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [liking, setLiking] = useState(false);

  const like = async () => {
    if (liking) return;
    const was = c.liked;
    setLiking(true);
    onChange({ liked: !was, like_count: c.like_count + (was ? -1 : 1) }); // optimistic
    try {
      const r = await studentFetch<{ liked: boolean; like_count: number }>(`/api/student/learning/comments/${c.id}/like`, json(was ? "DELETE" : "POST"));
      onChange({ liked: r.liked, like_count: r.like_count });
    } catch (e) {
      onChange({ liked: was, like_count: c.like_count });
      onError(e);
    }
    setLiking(false);
  };
  const save = async (body: string) => {
    const r = await studentFetch<VideoComment>(`/api/student/learning/comments/${c.id}`, json("PUT", { body }));
    onChange({ body: r.body, edited_at: r.edited_at });
  };

  if (c.deleted) {
    return (
      <div className="flex gap-3">
        <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400", small ? "h-7 w-7" : "h-10 w-10")}><Trash2 className="h-4 w-4" /></span>
        <p className="self-center text-sm italic text-slate-400">This comment was deleted.</p>
      </div>
    );
  }
  if (editing) {
    return <Composer me={me} small={small} initial={c.body} autoFocus placeholder="Edit your comment" submitLabel="Save" onSubmit={save} onError={onError} onCancel={() => setEditing(false)} />;
  }
  return (
    <div className="group flex gap-3">
      <Avatar name={c.author?.name} initials={c.author?.initials} small={small} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className={cn("font-semibold text-slate-900", c.mine && "rounded bg-violet-100 px-1.5 py-0.5 text-violet-800")}>{c.author?.name}{c.mine && " (you)"}</span>
          <span className="text-slate-400">{c.author?.role}</span>
          <time dateTime={c.created_at} title={new Date(c.created_at).toLocaleString("en-IN")} className="text-slate-500">{timeAgo(c.created_at)}</time>
          {c.edited_at && <span className="text-slate-400">(edited)</span>}
        </p>
        <div className="mt-1"><CommentBody text={c.body} /></div>
        <div className="mt-1 flex items-center gap-1 text-xs">
          <button type="button" onClick={() => void like()} aria-pressed={c.liked} aria-label={c.liked ? "Unlike" : "Like"}
            className={cn("flex items-center gap-1.5 rounded-full px-2 py-1 font-medium transition hover:bg-violet-50", c.liked ? "text-primary" : "text-slate-600")}>
            <ThumbsUp className={cn("h-4 w-4", c.liked && "fill-current")} /> {c.like_count > 0 && c.like_count}
          </button>
          {enabled && onReply && <button type="button" onClick={onReply} className="rounded-full px-3 py-1 font-semibold text-slate-600 hover:bg-slate-100">Reply</button>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" aria-label="More actions" className="ml-auto rounded-full p-1.5 text-slate-500 opacity-100 hover:bg-slate-100 sm:opacity-0 sm:focus:opacity-100 sm:group-hover:opacity-100"><MoreVertical className="h-4 w-4" /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {c.mine ? (
                <>
                  <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil className="mr-2 h-4 w-4" /> Edit</DropdownMenuItem>
                  <DropdownMenuItem onSelect={onDelete} className="text-rose-600 focus:text-rose-700"><Trash2 className="mr-2 h-4 w-4" /> Delete</DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onSelect={onReport}><Flag className="mr-2 h-4 w-4" /> Report</DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
}

function CommentThread({ comment: c, me, enabled, onPost, onChange, onDeleted, onReport, onError, onReplyDeleted }: {
  comment: VideoComment; me: string; enabled: boolean; videoId: string;
  onPost: (body: string, parentId?: string) => Promise<VideoComment>; onChange: (ch: Partial<VideoComment>) => void;
  onDeleted: (keptThread: boolean, counted?: boolean) => void; onReport: (c: VideoComment) => void; onError: (e: unknown) => void; onReplyDeleted: () => void;
}) {
  const [replying, setReplying] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [replies, setReplies] = useState<VideoComment[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReplies = async (offset = 0) => {
    setLoading(true);
    try {
      const p = await studentFetch<CommentsPage>(`/api/student/learning/comments/${c.id}/replies?offset=${offset}&limit=10`);
      setReplies((r) => (offset ? [...(r ?? []), ...p.items.filter((x) => !(r ?? []).some((y) => y.id === x.id))] : p.items));
      setNext(p.next_offset);
    } catch (e) { onError(e); }
    setLoading(false);
  };
  const toggle = () => {
    if (!open && !replies) void loadReplies();
    setOpen((o) => !o);
  };
  const reply = async (body: string) => {
    const r = await onPost(body, c.id);
    setReplies((list) => [...(list ?? []), r]);
    onChange({ reply_count: c.reply_count + 1 });
    setOpen(true);
  };
  const del = async (target: VideoComment) => {
    if (!confirm("Delete your comment permanently?")) return;
    try {
      const r = await studentFetch<{ kept_thread: boolean }>(`/api/student/learning/comments/${target.id}`, json("DELETE"));
      if (target.id === c.id) onDeleted(r.kept_thread);
      else {
        setReplies((list) => list?.filter((x) => x.id !== target.id) ?? list);
        onChange({ reply_count: Math.max(0, c.reply_count - 1) });
        onReplyDeleted();
        // A deleted comment disappears with its last reply (it was no longer counted).
        if (c.deleted && c.reply_count <= 1) onDeleted(false, false);
      }
      toast.success("Comment deleted");
    } catch (e) { onError(e); }
  };
  const patchReply = (id: string, ch: Partial<VideoComment>) => setReplies((list) => list?.map((x) => (x.id === id ? { ...x, ...ch } : x)) ?? list);

  return (
    <li>
      <CommentItem comment={c} me={me} enabled={enabled} onReply={() => setReplying("")} onChange={onChange} onDelete={() => void del(c)} onReport={() => onReport(c)} onError={onError} />
      <div className="ml-[52px]">
        {replying !== null && <Composer key={replying} me={me} small autoFocus initial={replying} className="mt-2" placeholder={`Reply to ${c.author?.name ?? "this comment"}…`} submitLabel="Reply" onSubmit={reply} onError={onError} onCancel={() => setReplying(null)} />}
        {c.reply_count > 0 && (
          <button type="button" onClick={toggle} className="mt-1 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-primary hover:bg-violet-50">
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />} {c.reply_count} repl{c.reply_count === 1 ? "y" : "ies"}
          </button>
        )}
        {open && (
          <ul className="mt-2 space-y-4">
            {replies?.map((r) => (
              <li key={r.id}>
                <CommentItem comment={r} me={me} enabled={enabled} small onReply={() => setReplying(r.author && !r.mine ? `@${r.author.name} ` : "")}
                  onChange={(ch) => patchReply(r.id, ch)} onDelete={() => void del(r)} onReport={() => onReport(r)} onError={onError} />
              </li>
            ))}
            {loading && <li className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading replies…</li>}
            {!loading && next !== null && (
              <li><button type="button" onClick={() => void loadReplies(next)} className="text-sm font-semibold text-primary hover:underline">Show more replies</button></li>
            )}
          </ul>
        )}
      </div>
    </li>
  );
}

/* ---------- Report ---------- */

function ReportDialog({ comment, onClose, onError }: { comment: VideoComment | null; onClose: () => void; onError: (e: unknown) => void }) {
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setReason(""); setDetails(""); }, [comment]);
  const submit = async () => {
    if (!comment || !reason) return;
    setBusy(true);
    try {
      const r = await studentFetch<{ already_reported: boolean }>(`/api/student/learning/comments/${comment.id}/report`, json("POST", { reason, details }));
      toast.success(r.already_reported ? "You've already reported this comment." : "Thanks — your trainer will review this comment.");
      onClose();
    } catch (e) { onError(e); }
    setBusy(false);
  };
  return (
    <Dialog open={!!comment} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle>Report comment</DialogTitle>
        <DialogDescription>Reports are anonymous to other students and go to your trainer for review.</DialogDescription>
        <div className="space-y-2" role="radiogroup" aria-label="Reason">
          {REASONS.map((r) => (
            <label key={r.value} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm", reason === r.value ? "border-primary bg-violet-50" : "border-slate-200 hover:border-primary/40")}>
              <input type="radio" name="report-reason" className="accent-violet-600" checked={reason === r.value} onChange={() => setReason(r.value)} /> {r.label}
            </label>
          ))}
        </div>
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={500} rows={2} placeholder="Anything else your trainer should know? (optional)"
          className="w-full rounded-lg border border-slate-200 p-2 text-sm focus:border-primary focus:outline-none" />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!reason || busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Report</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
