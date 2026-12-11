// LMS Settings — image storage, screenshot limits, points, peer review, reviewer trust and weekly approval rules.
// Upload secrets are never entered here: they live in the backend environment (see the note on the page).
import { useEffect, useState, FormEvent } from "react";
import { getLmsSettings, saveLmsSettings, Row } from "./store";

type Providers = { cloudinary: boolean; imagekit: boolean };

function Num({ label, value, onChange, min = 0, max = 10000, hint }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; hint?: string }) {
  return (
    <label>{label}
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <em>{hint}</em>}
    </label>
  );
}

export default function LmsSettings() {
  const [s, setS] = useState<Row | null>(null);
  const [providers, setProviders] = useState<Providers>({ cloudinary: false, imagekit: false });
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const say = (m: string, ms = 3500) => { setToast(m); setTimeout(() => setToast(""), ms); };

  useEffect(() => {
    document.title = "LMS Settings · Skill Training Center Admin";
    getLmsSettings().then((r) => { setS(r.settings); setProviders(r.providers); }).catch((e) => say(`Could not load: ${e.message}`, 6000));
  }, []);

  const set = (group: string, key: string, value: unknown) => setS((p) => (p ? { ...p, [group]: { ...p[group], [key]: value } } : p));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { const r = await saveLmsSettings(s!); setS(r.settings); setProviders(r.providers); say("Settings saved"); }
    catch (err) { say(err instanceof Error ? err.message : "Could not save", 6000); }
    setBusy(false);
  };

  if (!s) return <><header className="bar"><h2>LMS Settings</h2></header><p className="crm-none">Loading…</p>{toast && <div className="toast">{toast}</div>}</>;
  const toggleType = (t: string) => {
    const list: string[] = s.peer_review.task_types;
    set("peer_review", "task_types", list.includes(t) ? list.filter((x) => x !== t) : [...list, t]);
  };

  return (
    <>
      <header className="bar"><h2>LMS Settings</h2></header>
      <form className="settings-grid" onSubmit={submit}>
        <section className="lms-box">
          <h3>Screenshot evidence &amp; image storage</h3>
          <label>Direct upload provider
            <select value={s.screenshots.provider} onChange={(e) => set("screenshots", "provider", e.target.value)}>
              <option value="none">None — GitHub screenshot links only</option>
              <option value="cloudinary" disabled={!providers.cloudinary}>Cloudinary{providers.cloudinary ? "" : " (credentials not set)"}</option>
              <option value="imagekit" disabled={!providers.imagekit}>ImageKit{providers.imagekit ? "" : " (credentials not set)"}</option>
            </select>
          </label>
          <p className="crm-none">
            Cloudinary: {providers.cloudinary ? "✅ configured" : "not configured"} · ImageKit: {providers.imagekit ? "✅ configured" : "not configured"}.
            For security, API secrets and private keys are set only in the backend <code>.env</code> (see <code>backend/.env.example</code>) — never in this panel.
          </p>
          <label className="check"><input type="checkbox" checked={s.screenshots.allow_github_links} onChange={(e) => set("screenshots", "allow_github_links", e.target.checked)} />Allow GitHub screenshot links</label>
          <div className="fgrid">
            <Num label="Maximum screenshots per task" min={1} max={20} value={s.screenshots.max_count} onChange={(n) => set("screenshots", "max_count", n)} />
            <Num label="Maximum image size (MB)" min={1} max={20} value={s.screenshots.max_size_mb} onChange={(n) => set("screenshots", "max_size_mb", n)} />
          </div>
        </section>

        <section className="lms-box">
          <h3>Points</h3>
          <p className="crm-none">Given only when the trainer approves. Each approval is counted once.</p>
          <div className="fgrid">
            <Num label="Approved daily task" value={s.points.daily} onChange={(n) => set("points", "daily", n)} />
            <Num label="Approved weekly assignment" value={s.points.weekly} onChange={(n) => set("points", "weekly", n)} />
            <Num label="Approved major project" value={s.points.project} onChange={(n) => set("points", "project", n)} />
            <Num label="Approved final project" value={s.points.final} onChange={(n) => set("points", "final", n)} />
            <Num label="Correct peer review (+)" value={s.points.review_correct} onChange={(n) => set("points", "review_correct", n)} />
            <Num label="Incorrect peer review (−)" value={s.points.review_incorrect} onChange={(n) => set("points", "review_incorrect", n)} hint="Deducted when the trainer confirms a review was wrong." />
          </div>
        </section>

        <section className="lms-box">
          <h3>Peer review</h3>
          <label className="check"><input type="checkbox" checked={s.peer_review.enabled} onChange={(e) => set("peer_review", "enabled", e.target.checked)} />Peer review is on</label>
          <div className="lms-row">
            {["daily", "weekly", "project", "final"].map((t) => (
              <label key={t} className="check"><input type="checkbox" checked={s.peer_review.task_types.includes(t)} onChange={() => toggleType(t)} />{t === "project" ? "Major projects" : t === "final" ? "Final project" : `${t[0].toUpperCase()}${t.slice(1)} tasks`}</label>
            ))}
          </div>
          <div className="fgrid">
            <Num label="Reviewers per submission" min={1} max={5} value={s.peer_review.reviewers_per_submission} onChange={(n) => set("peer_review", "reviewers_per_submission", n)} />
            <Num label="Review deadline (working days)" hint="Saturdays and Sundays are not counted." min={1} max={30} value={s.peer_review.deadline_days} onChange={(n) => set("peer_review", "deadline_days", n)} />
          </div>
          <label>If not enough classmates submitted the same task
            <select value={s.peer_review.fallback} onChange={(e) => set("peer_review", "fallback", e.target.value)}>
              <option value="course_peers">Use other students on the course</option>
              <option value="wait">Wait for more submissions (up to the deadline)</option>
              <option value="admin">Send straight to the trainer</option>
            </select>
          </label>
        </section>

        <section className="lms-box">
          <h3>Reviewer trust</h3>
          <p className="crm-none">Accuracy only changes when the trainer confirms whether a review was right. Nobody is suspended automatically.</p>
          <div className="fgrid">
            <Num label="Warning below accuracy (%)" min={0} max={100} value={s.trust.warning_threshold} onChange={(n) => set("trust", "warning_threshold", n)} />
            <Num label="Pause reviewing below accuracy (%)" min={0} max={100} value={s.trust.restriction_threshold} onChange={(n) => set("trust", "restriction_threshold", n)} />
            <Num label="Judged reviews before these apply" min={1} max={100} value={s.trust.min_judged_reviews} onChange={(n) => set("trust", "min_judged_reviews", n)} />
            <Num label="Flag for suspension after incorrect reviews" min={1} max={1000} value={s.trust.suspension_flag_incorrect} onChange={(n) => set("trust", "suspension_flag_incorrect", n)} hint="Flags the student for you to decide; does not suspend." />
          </div>
        </section>

        <section className="lms-box">
          <h3>Weekly approval</h3>
          <label className="check"><input type="checkbox" checked={s.weekly.require_peer_reviews} onChange={(e) => set("weekly", "require_peer_reviews", e.target.checked)} />Wait for peer reviews before a daily task can be approved</label>
          <label className="check"><input type="checkbox" checked={s.weekly.allow_bulk_approval} onChange={(e) => set("weekly", "allow_bulk_approval", e.target.checked)} />Allow bulk approval in Weekly Verification</label>
        </section>

        <section className="lms-box">
          <h3>Videos &amp; MCQs</h3>
          <p className="crm-none">Watch time is measured on the server, so skipping to the end doesn't count. Every reward is given once.</p>
          <div className="fgrid">
            <Num label="Points for completing a video" value={s.learning.video_points} onChange={(n) => set("learning", "video_points", n)} />
            <Num label="Required watch percentage" min={10} max={100} value={s.learning.video_watch_percent} onChange={(n) => set("learning", "video_watch_percent", n)} hint="A video counts as completed at this share of its length." />
            <Num label="Default points per practice question" value={s.learning.practice_points} onChange={(n) => set("learning", "practice_points", n)} hint="Each question can override this in MCQ Management." />
            <Num label="Points per correct final answer" value={s.learning.final_points_per_correct} onChange={(n) => set("learning", "final_points_per_correct", n)} hint="Given once per question, the first time it is answered correctly." />
          </div>
          <label className="check"><input type="checkbox" checked={s.learning.video_mandatory} onChange={(e) => set("learning", "video_mandatory", e.target.checked)} />Video completion is mandatory (later items in a module unlock after the videos before them, and all videos are needed for the certificate)</label>
          <label className="check"><input type="checkbox" checked={s.learning.final_required_for_certificate} onChange={(e) => set("learning", "final_required_for_certificate", e.target.checked)} />Passing the final assessment is required for the certificate</label>
          <p className="crm-none">Final assessments always allow {s.learning.final_max_attempts} attempts, at least {s.learning.final_gap_hours} hours apart (server time).</p>
        </section>

        <div className="row"><button className="primary" disabled={busy}>Save settings</button></div>
      </form>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
