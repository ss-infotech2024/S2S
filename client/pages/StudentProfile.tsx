// Student profile: account details and the student's own Cloudinary connection for screenshot uploads.
// The API secret is sent once to the server (which tests and encrypts it) and is never shown again.
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, CloudUpload, Eye, EyeOff, KeyRound, Loader2, PlugZap, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import Layout from "@/components/site/Layout";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ApiError, studentFetch, type CloudinaryStatus, type StudentProfile as Profile } from "@/lib/studentApi";

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
const dateText = (v: string | null) => (v ? new Date(v).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

export default function StudentProfile() {
  const navigate = useNavigate();
  const [student, setStudent] = useState<Profile | null>(null);
  const [cloud, setCloud] = useState<CloudinaryStatus | null>(null);
  const [form, setForm] = useState({ cloud_name: "", api_key: "", api_secret: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "test" | "remove">("");

  const onError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401) return navigate("/login", { replace: true });
    toast.error(e instanceof Error ? e.message : "Something went wrong.");
  };

  useEffect(() => {
    document.title = "My Profile · Skill Training Center";
    Promise.all([
      studentFetch<{ student: Profile }>("/api/student-auth/me"),
      studentFetch<CloudinaryStatus>("/api/student/cloudinary"),
    ]).then(([me, c]) => {
      setStudent(me.student);
      setCloud(c);
      setEditing(!c.configured);
      setForm((f) => ({ ...f, cloud_name: c.cloud_name }));
    }).catch(onError);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setFields({});
    setBusy("save");
    try {
      const next = await studentFetch<CloudinaryStatus>("/api/student/cloudinary", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, keep_key: !form.api_key && !!cloud?.configured }),
      });
      setCloud(next);
      setEditing(false);
      setForm({ cloud_name: next.cloud_name, api_key: "", api_secret: "" });
      toast.success("Cloudinary connected. You can now upload screenshots.");
    } catch (err) {
      if (err instanceof ApiError && err.body?.fields) setFields(err.body.fields as Record<string, string>);
      onError(err);
    }
    setBusy("");
  };

  const test = async () => {
    setBusy("test");
    try {
      setCloud(await studentFetch<CloudinaryStatus>("/api/student/cloudinary/test", { method: "POST" }));
      toast.success("Connection works.");
    } catch (err) {
      if (err instanceof ApiError && err.body && "status" in err.body) setCloud(err.body as unknown as CloudinaryStatus);
      onError(err);
    }
    setBusy("");
  };

  const remove = async () => {
    if (!confirm("Remove your Cloudinary connection? Screenshots you already submitted stay as they are.")) return;
    setBusy("remove");
    try {
      setCloud(await studentFetch<CloudinaryStatus>("/api/student/cloudinary", { method: "DELETE" }));
      setForm({ cloud_name: "", api_key: "", api_secret: "" });
      setEditing(true);
      toast.success("Cloudinary connection removed.");
    } catch (err) { onError(err); }
    setBusy("");
  };

  const ok = cloud?.configured && cloud.status === "ok";

  return (
    <Layout>
      <main className="min-h-[70vh] bg-slate-50">
        <div className="container max-w-3xl py-10">
          <Link to="/student-dashboard" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" /> Student Dashboard
          </Link>
          <header className="mt-4">
            <p className="text-sm font-semibold uppercase tracking-widest text-primary">My Profile</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{student?.name ?? "Loading…"}</h1>
            {student && <p className="mt-1 text-sm text-slate-600">Student ID {student.studentId} · {student.email}</p>}
          </header>

          <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="cloud-heading">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="cloud-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <CloudUpload className="h-5 w-5 text-primary" /> Cloudinary Configuration
                </h2>
                <p className="mt-1 max-w-xl text-sm text-slate-600">
                  Your task screenshots are uploaded to your own free Cloudinary account. Find these details in Cloudinary under
                  <span className="font-medium"> Settings → API Keys</span>.
                </p>
              </div>
              {cloud && (
                <span className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
                  ok ? "bg-emerald-100 text-emerald-800" : cloud.configured ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700",
                )}>
                  {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                  {ok ? "Connected" : cloud.configured ? "Connection failed" : "Not configured"}
                </span>
              )}
            </div>

            {!cloud && <p className="mt-6 flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}

            {cloud?.configured && !editing && (
              <div className="mt-6 space-y-4">
                <dl className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">Cloud name</dt><dd className="mt-0.5 font-semibold text-slate-900">{cloud.cloud_name}</dd></div>
                  <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">API key</dt><dd className="mt-0.5 font-semibold text-slate-900">{cloud.api_key}</dd></div>
                  <div className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">API secret</dt><dd className="mt-0.5 flex items-center gap-1 font-semibold text-slate-900"><KeyRound className="h-3.5 w-3.5 text-slate-400" /> Saved securely</dd></div>
                </dl>
                {cloud.verified_at && <p className="text-xs text-slate-500">Last verified {dateText(cloud.verified_at)}</p>}
                {cloud.last_error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{cloud.last_error}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => void test()} disabled={!!busy}>
                    {busy === "test" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />} Test Connection
                  </Button>
                  <Button type="button" variant="outline" onClick={() => { setEditing(true); setForm({ cloud_name: cloud.cloud_name, api_key: "", api_secret: "" }); }} disabled={!!busy}>
                    Update details
                  </Button>
                  <Button type="button" variant="ghost" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700" onClick={() => void remove()} disabled={!!busy}>
                    {busy === "remove" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />} Remove
                  </Button>
                </div>
              </div>
            )}

            {cloud && editing && (
              <form onSubmit={save} className="mt-6 space-y-4" noValidate>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">Cloud name <span className="text-rose-600">*</span></span>
                  <input className={input} value={form.cloud_name} onChange={(e) => setForm({ ...form, cloud_name: e.target.value })} placeholder="e.g. dxyz123ab" autoComplete="off" required />
                  {fields.cloud_name && <span className="mt-1 block text-xs text-rose-600">{fields.cloud_name}</span>}
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">API key <span className="text-rose-600">*</span></span>
                  <input className={input} value={form.api_key} onChange={(e) => setForm({ ...form, api_key: e.target.value.trim() })} inputMode="numeric" autoComplete="off"
                    placeholder={cloud.configured ? `Leave empty to keep ${cloud.api_key}` : "15-digit number"} />
                  {fields.api_key && <span className="mt-1 block text-xs text-rose-600">{fields.api_key}</span>}
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">API secret <span className="text-rose-600">*</span></span>
                  <span className="relative block">
                    <input className={cn(input, "pr-10")} type={showSecret ? "text" : "password"} value={form.api_secret} onChange={(e) => setForm({ ...form, api_secret: e.target.value.trim() })}
                      autoComplete="new-password" placeholder={cloud.configured ? "Leave empty to keep the saved secret" : "Your API secret"} />
                    <button type="button" onClick={() => setShowSecret(!showSecret)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100" aria-label={showSecret ? "Hide secret" : "Show secret"}>
                      {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </span>
                  {fields.api_secret && <span className="mt-1 block text-xs text-rose-600">{fields.api_secret}</span>}
                </label>
                <p className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  We test the connection before saving. Your API secret is encrypted on our server and never shown again — not even to you.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={!!busy}>
                    {busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />} Test &amp; Save
                  </Button>
                  {cloud.configured && <Button type="button" variant="outline" onClick={() => { setEditing(false); setFields({}); }} disabled={!!busy}>Cancel</Button>}
                </div>
              </form>
            )}
          </section>
        </div>
      </main>
    </Layout>
  );
}
