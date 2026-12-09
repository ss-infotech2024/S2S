// components/site/TopCourses.tsx — "Industry-ready learning paths" on the home page
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpenCheck,
  BriefcaseBusiness,
  Check,
  Database,
  FolderGit2,
  Headset,
  Layers,
  Lightbulb,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { courses } from "@/data/courses";
import { learningPaths, type LearningPath, type LearningPathId } from "@/data/learningPaths";
import { cn } from "@/lib/utils";
import SectionHeading from "./SectionHeading";
import LearningPathArt from "./LearningPathArt";
import LearningPathCarousel from "./LearningPathCarousel";
import { Reveal, Stagger, StaggerItem } from "./Reveal";

interface TopCoursesProps {
  showViewAllButton?: boolean;
  limit?: number;
}

type PanelTab = "overview" | "curriculum" | "projects" | "careers";

const icons: Record<LearningPathId, LucideIcon> = {
  servicenow: Headset,
  n8n: Workflow,
  databricks: Database,
};

export default function TopCourses({ showViewAllButton = true, limit = 3 }: TopCoursesProps) {
  // `selected` outlives `open` so the panel keeps its content while it slides out
  const [selected, setSelected] = useState<LearningPath | null>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>("overview");

  const openPanel = (path: LearningPath, startTab: PanelTab) => {
    setSelected(path);
    setTab(startTab);
    setOpen(true);
  };

  // Deep links such as /#path-servicenow (used by the hero) open that path's panel
  const { hash, key } = useLocation();
  useEffect(() => {
    const id = hash.match(/^#path-(.+)$/)?.[1];
    const path = learningPaths.find((p) => p.id === id);
    if (path) openPanel(path, "overview");
  }, [hash, key]);

  return (
    <section id="courses" aria-labelledby="paths-heading" className="relative overflow-hidden bg-white py-14 md:py-16">
      {/* Faint tech grid + drifting glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.35]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgb(124 58 237 / 0.07) 1px, transparent 1px), linear-gradient(to bottom, rgb(124 58 237 / 0.07) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
          maskImage: "radial-gradient(ellipse 70% 55% at 50% 35%, #000 20%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 70% 55% at 50% 35%, #000 20%, transparent 75%)",
        }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="bg-glow absolute -left-24 top-16 h-72 w-72 rounded-full bg-emerald-200/30 blur-3xl" />
        <div className="bg-glow bg-glow-delay absolute -right-24 top-40 h-72 w-72 rounded-full bg-sky-200/35 blur-3xl" />
      </div>

      <div className="container relative max-w-6xl">
        <SectionHeading
          id="paths-heading"
          eyebrow="Featured Learning Paths"
          icon={Layers}
          title="Industry-ready"
          accent="learning paths"
          lead="Career paths built around the skills companies hire for today — development, data, cloud, AI, security and design, each taught hands-on."
        />

        {/* All 13 learning paths, auto-sliding */}
        <Reveal className="mb-12">
          <LearningPathCarousel />
        </Reveal>

        {/* Featured paths with a full curriculum panel (the hero links here, e.g. /#path-servicenow) */}
        <Reveal className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold tracking-tight text-foreground">Featured platform tracks</h3>
            <p className="text-sm text-muted-foreground">Three in-demand platforms, taught from the fundamentals to interview-ready projects.</p>
          </div>
        </Reveal>

        <Stagger className="grid gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {learningPaths.slice(0, limit).map((path) => (
            <StaggerItem
              key={path.id}
              id={`path-${path.id}`}
              className="h-full scroll-mt-24 md:last:col-span-2 md:last:mx-auto md:last:w-1/2 lg:last:col-span-1 lg:last:w-auto"
            >
              <PathCard path={path} onOpen={openPanel} />
            </StaggerItem>
          ))}
        </Stagger>

        {/* Every program we teach, straight from the course catalogue */}
        <Reveal className="mt-10 rounded-2xl border border-border bg-slate-50/80 p-5 backdrop-blur-sm sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="font-semibold text-foreground">Technologies we teach</h3>
              <p className="text-sm text-muted-foreground">{courses.length} programs across development, data, cloud and more.</p>
            </div>
            {showViewAllButton && (
              <Link to="/courses" className="btn-primary shrink-0">
                View all programs <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
          <ul className="mt-4 flex flex-wrap gap-2">
            {courses.map((c) => (
              <li key={c.id}>
                <Link
                  to={`/courses/${c.id}`}
                  className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3 py-1.5 text-xs font-medium text-foreground/80 transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary sm:text-sm"
                >
                  {c.title}
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{c.category}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>

      <PathPanel path={selected} open={open} onOpenChange={setOpen} tab={tab} onTabChange={setTab} />
    </section>
  );
}

function PathCard({ path, onOpen }: { path: LearningPath; onOpen: (p: LearningPath, tab: PanelTab) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const Icon = icons[path.id];

  // Cursor-following spotlight, driven by CSS variables (no re-render)
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      className="group relative h-full rounded-2xl bg-slate-200/80 p-px shadow-sm transition-shadow duration-500 hover:shadow-xl hover:shadow-slate-900/10"
    >
      {/* Gradient border that fades in on hover */}
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 rounded-2xl bg-gradient-to-br opacity-0 transition-opacity duration-500 group-hover:opacity-100",
          path.theme.gradient,
        )}
      />

      <article className="relative flex h-full flex-col overflow-hidden rounded-[15px] bg-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: `radial-gradient(320px circle at var(--mx, 50%) var(--my, 0%), ${path.theme.glow}, transparent 70%)` }}
        />

        {/* Banner */}
        <div className={cn("relative h-28 bg-gradient-to-br", path.theme.gradient)}>
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-20"
            style={{ backgroundImage: "radial-gradient(#fff 1px, transparent 1px)", backgroundSize: "14px 14px" }}
          />
          <LearningPathArt
            id={path.id}
            className="absolute inset-0 h-full w-full p-3 transition-transform duration-700 ease-out group-hover:scale-[1.04]"
          />
          <motion.span
            initial={{ scale: 0.6, rotate: -12, opacity: 0 }}
            whileInView={{ scale: 1, rotate: 0, opacity: 1 }}
            viewport={{ once: true }}
            transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.25 }}
            className="absolute -bottom-6 left-5 z-20 flex h-12 w-12 items-center justify-center rounded-xl bg-white shadow-lg shadow-slate-900/15 ring-1 ring-slate-100"
          >
            <Icon
              className={cn("h-6 w-6 transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110", path.theme.text)}
              aria-hidden="true"
            />
          </motion.span>
        </div>

        <div className="relative z-20 flex flex-1 flex-col p-5 pt-9">
          <h3 className="text-lg font-bold tracking-tight text-foreground">{path.name}</h3>
          <p className={cn("text-xs font-semibold", path.theme.text)}>{path.tagline}</p>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{path.intro}</p>

          <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-foreground/60">Key skills</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {path.keySkills.map((s) => (
              <li key={s} className={cn("rounded-full border px-2.5 py-1 text-[11px] font-medium", path.theme.soft)}>
                {s}
              </li>
            ))}
          </ul>

          <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-foreground/60">Career roles</p>
          <ul className="mt-1.5 space-y-1">
            {path.roles.map((r) => (
              <li key={r.title} className="flex items-center gap-2 text-sm text-foreground/80">
                <BriefcaseBusiness className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {r.title}
              </li>
            ))}
          </ul>

          <div className="mt-auto grid grid-cols-2 gap-2 pt-5">
            <button
              type="button"
              onClick={() => onOpen(path, "overview")}
              aria-label={`Learn more about the ${path.name} learning path`}
              className={cn(
                "inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r px-2 text-[13px] font-semibold text-white shadow-md transition duration-200 hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2",
                path.theme.gradient,
              )}
            >
              Learn More
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onOpen(path, "curriculum")}
              aria-label={`Explore the ${path.name} curriculum`}
              className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-xl border border-border bg-white px-2 text-[13px] font-semibold text-foreground transition duration-200 hover:-translate-y-0.5 hover:border-foreground/25 active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              Explore Curriculum
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}

const tabs: { value: PanelTab; label: string; icon: LucideIcon }[] = [
  { value: "overview", label: "Overview", icon: Lightbulb },
  { value: "curriculum", label: "Curriculum", icon: BookOpenCheck },
  { value: "projects", label: "Projects", icon: FolderGit2 },
  { value: "careers", label: "Careers", icon: BriefcaseBusiness },
];

const tabMotion = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
} as const;

/** Sliding details panel with the full learning path. */
function PathPanel({
  path,
  open,
  onOpenChange,
  tab,
  onTabChange,
}: {
  path: LearningPath | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: PanelTab;
  onTabChange: (t: PanelTab) => void;
}) {
  if (!path) return null;
  const Icon = icons[path.id];
  const topicCount = path.curriculum.reduce((n, m) => n + m.topics.length, 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 border-l-0 p-0 sm:max-w-xl [&>button]:rounded-full [&>button]:bg-white/20 [&>button]:p-1.5 [&>button]:text-white [&>button]:opacity-100 [&>button]:hover:bg-white/30"
      >
        {/* Header */}
        <div className={cn("relative shrink-0 overflow-hidden bg-gradient-to-br px-6 pb-5 pt-7 text-white", path.theme.gradient)}>
          <LearningPathArt id={path.id} className="pointer-events-none absolute -right-8 top-0 h-32 w-80 opacity-30" />
          <div className="relative flex items-center gap-3 pr-8">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white shadow-md">
              <Icon className={cn("h-6 w-6", path.theme.text)} aria-hidden="true" />
            </span>
            <div>
              <SheetTitle className="text-xl font-bold text-white">{path.name} Learning Path</SheetTitle>
              <SheetDescription className="text-sm text-white/85">{path.tagline}</SheetDescription>
            </div>
          </div>
          <p className="relative mt-4 text-xs font-medium text-white/85">
            {path.curriculum.length} modules · {topicCount} topics · {path.projects.length} hands-on projects
          </p>
        </div>

        <Tabs value={tab} onValueChange={(v) => onTabChange(v as PanelTab)} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mx-4 mt-4 grid h-auto shrink-0 grid-cols-4 rounded-xl bg-slate-100 p-1">
            {tabs.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                className="flex flex-col gap-0.5 rounded-lg px-1 py-1.5 text-[11px] sm:flex-row sm:gap-1.5 sm:text-xs"
              >
                <t.icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
            <TabsContent value="overview" className="mt-0 focus-visible:ring-0 focus-visible:ring-offset-0">
              <motion.div key={`${path.id}-overview`} {...tabMotion}>
                <p className="text-sm leading-relaxed text-foreground/80">{path.overview}</p>
                <h4 className="mt-6 text-sm font-semibold text-foreground">Skills you'll build</h4>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {path.keySkills.map((s) => (
                    <li key={s} className="flex items-start gap-2 text-sm text-foreground/80">
                      <Check className={cn("mt-0.5 h-4 w-4 shrink-0", path.theme.text)} strokeWidth={3} aria-hidden="true" />
                      {s}
                    </li>
                  ))}
                </ul>
                <h4 className="mt-6 text-sm font-semibold text-foreground">Real-world examples</h4>
                <ul className="mt-2 space-y-2">
                  {path.useCases.map((u) => (
                    <li key={u} className="rounded-xl border border-border bg-slate-50 px-3.5 py-2.5 text-sm text-foreground/80">
                      {u}
                    </li>
                  ))}
                </ul>
              </motion.div>
            </TabsContent>

            <TabsContent value="curriculum" className="mt-0 focus-visible:ring-0 focus-visible:ring-offset-0">
              <ol className="relative space-y-3 before:absolute before:bottom-3 before:left-[15px] before:top-3 before:w-px before:bg-border">
                {path.curriculum.map((m, i) => (
                  <motion.li
                    key={`${path.id}-${m.title}`}
                    initial={{ opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
                    className="relative flex gap-3"
                  >
                    <span
                      className={cn(
                        "relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow-sm",
                        path.theme.gradient,
                      )}
                    >
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1 rounded-xl border border-border bg-white p-3.5">
                      <h4 className="text-sm font-semibold text-foreground">{m.title}</h4>
                      <ul className="mt-1.5 space-y-1">
                        {m.topics.map((t) => (
                          <li key={t} className="flex gap-2 text-[13px] leading-snug text-muted-foreground">
                            <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-foreground/30" aria-hidden="true" />
                            {t}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </motion.li>
                ))}
              </ol>
            </TabsContent>

            <TabsContent value="projects" className="mt-0 focus-visible:ring-0 focus-visible:ring-offset-0">
              <motion.div key={`${path.id}-projects`} {...tabMotion}>
                <p className="text-sm text-muted-foreground">Projects you build during the path, using realistic data and scenarios.</p>
                <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  {path.projects.map((p) => (
                    <li key={p} className="flex items-start gap-2.5 rounded-xl border border-border bg-white p-3 text-sm font-medium text-foreground/85">
                      <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border", path.theme.soft)}>
                        <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      {p}
                    </li>
                  ))}
                </ul>
              </motion.div>
            </TabsContent>

            <TabsContent value="careers" className="mt-0 focus-visible:ring-0 focus-visible:ring-offset-0">
              <motion.div key={`${path.id}-careers`} {...tabMotion}>
                <p className="text-sm text-muted-foreground">Roles this path prepares you to work towards.</p>
                <ul className="mt-4 space-y-2.5">
                  {path.roles.map((r) => (
                    <li key={r.title} className="flex gap-3 rounded-xl border border-border bg-white p-3.5">
                      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border", path.theme.soft)}>
                        <BriefcaseBusiness className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-foreground">{r.title}</span>
                        <span className="block text-sm text-muted-foreground">{r.description}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </TabsContent>
          </div>
        </Tabs>

        {/* Footer CTA */}
        <div className="shrink-0 border-t border-border bg-white px-6 py-4">
          <p className="mb-3 text-xs text-muted-foreground">Batch dates, duration and fees: ask our counsellors.</p>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/contact"
              onClick={() => onOpenChange(false)}
              className={cn(
                "inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-gradient-to-r px-4 text-sm font-semibold text-white shadow-md transition hover:-translate-y-0.5 active:scale-[0.98]",
                path.theme.gradient,
              )}
            >
              Enquire about {path.name} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {path.courseId && (
              <Link
                to={`/courses/${path.courseId}`}
                onClick={() => onOpenChange(false)}
                className="inline-flex h-10 items-center justify-center rounded-xl border border-border px-4 text-sm font-semibold text-foreground transition hover:-translate-y-0.5 hover:border-foreground/25 active:scale-[0.98]"
              >
                Course page
              </Link>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
