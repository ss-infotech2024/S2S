import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, BadgeCheck, Building2, Expand, Trophy, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  combinedImage,
  combinedPlacements,
  formatLpa,
  individualImage,
  individualPlacements,
  placementSummary,
  type IndividualPlacement,
} from "@/data/placements";
import { CountUp, Reveal, Stagger, StaggerItem } from "./Reveal";
import SectionHeading from "./SectionHeading";
import Lightbox, { type LightboxItem } from "./Lightbox";

const ease = [0.22, 1, 0.36, 1] as const;

const batchItems: LightboxItem[] = combinedPlacements.map((c) => ({
  src: combinedImage(c.id).md,
  original: combinedImage(c.id).original,
  alt: `Batch placement banner congratulating ${c.students.join(", ")}`,
  caption: c.students.join(" · "),
}));

const individualItems: LightboxItem[] = individualPlacements.map((p) => ({
  src: individualImage(p.id).md,
  original: individualImage(p.id).original,
  alt: `Placement banner: ${p.name}, placed at ${p.company} with a ${formatLpa(p.lpa)} package`,
  caption: `${p.name} · ${p.company} · ${formatLpa(p.lpa)}`,
}));

/**
 * Batch placement banners (the four landscape "combined" banners) in a
 * contained 2×2 grid. Swipeable row on phones, grid from `md` up.
 */
export function BatchPlacementHighlights({ className }: { className?: string }) {
  const summary = useMemo(placementSummary, []);
  const [open, setOpen] = useState<number | null>(null);

  const stats = [
    { icon: Users, value: summary.studentCount, label: "Learners featured" },
    { icon: Building2, value: summary.companyCount, label: "Hiring companies" },
    { icon: Trophy, value: summary.highestLpa, prefix: "₹", suffix: " LPA", label: "Highest package" },
  ];

  return (
    <section
      id="batch-placements"
      aria-labelledby="batch-heading"
      className={cn("relative overflow-hidden bg-gradient-to-b from-violet-50/80 to-white py-14 md:py-16", className)}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="bg-glow absolute -right-24 -top-16 h-72 w-72 rounded-full bg-fuchsia-300/20 blur-3xl" />
      </div>

      <div className="container relative max-w-5xl">
        <SectionHeading
          id="batch-heading"
          align="left"
          eyebrow="Batch Placement Highlights"
          icon={BadgeCheck}
          title="Our learners are getting"
          accent="hired."
          lead="Every banner celebrates SS Training Center learners who turned practical, project-based training into job offers at companies like Oracle, PwC, Capgemini, HCLTech and Tech Mahindra."
        >
          {/* Figures counted from the banners themselves */}
          <dl className="grid shrink-0 grid-cols-3 gap-2 sm:gap-3">
            {stats.map((s) => (
              <div key={s.label} className="rounded-xl border border-violet-100 bg-white/90 px-3 py-2.5 text-center shadow-sm sm:px-4">
                <dt className="sr-only">{s.label}</dt>
                <dd className="text-lg font-extrabold leading-tight text-[#2b1450] sm:text-xl">
                  <CountUp value={s.value} prefix={s.prefix} suffix={s.suffix} />
                </dd>
                <dd aria-hidden="true" className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
                  {s.label}
                </dd>
              </div>
            ))}
          </dl>
        </SectionHeading>

        {/* Mobile: horizontal snap row (scrolls inside itself). md+: 2×2 grid. */}
        <Stagger className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-2 md:gap-6 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
          {combinedPlacements.map((c, i) => {
            const img = combinedImage(c.id);
            return (
              <StaggerItem key={c.id} className="w-[86%] shrink-0 snap-center sm:w-[70%] md:w-auto">
                <button
                  type="button"
                  onClick={() => setOpen(i)}
                  className="group block w-full rounded-2xl border border-violet-100 bg-white p-2 text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-violet-900/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                  aria-label={`View batch placement banner: ${c.students.join(", ")}`}
                >
                  <div className="relative aspect-[1672/941] overflow-hidden rounded-xl bg-violet-50">
                    <img
                      src={img.sm}
                      srcSet={`${img.sm} 960w, ${img.md} 1672w`}
                      sizes="(min-width: 768px) 560px, 86vw"
                      width={960}
                      height={540}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-contain transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                    />
                    <span className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#2b1450] opacity-0 shadow transition-opacity duration-300 group-hover:opacity-100">
                      <Expand className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="truncate px-2 pb-1 pt-2.5 text-xs font-medium text-muted-foreground">
                    {c.students.join(" · ")}
                  </p>
                </button>
              </StaggerItem>
            );
          })}
        </Stagger>

        <Reveal className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link to="/placements#stories" className="btn-primary">
            See every placement story <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Reveal>
      </div>

      <Lightbox items={batchItems} index={open} onChange={setOpen} label="Batch placement banner" />
    </section>
  );
}

type Variant = "home" | "full";

const HOME_LIMIT = 10;

/**
 * Individual student placement banners (portrait), the recruiter strip and a CTA.
 * `home` shows a teaser; `full` shows every banner with a company filter.
 */
export default function PlacementsSection({ variant = "home" }: { variant?: Variant }) {
  const summary = useMemo(placementSummary, []);
  const [company, setCompany] = useState<string>("All");
  const [open, setOpen] = useState<number | null>(null);

  const list = useMemo(() => {
    const filtered =
      company === "All" ? individualPlacements : individualPlacements.filter((p) => p.company === company);
    return variant === "home" ? filtered.slice(0, HOME_LIMIT) : filtered;
  }, [company, variant]);

  return (
    <section id="stories" aria-labelledby="stories-heading" className="relative scroll-mt-20 overflow-hidden bg-white py-14 md:py-16">
      <div className="container relative max-w-6xl">
        <SectionHeading
          id="stories-heading"
          align="left"
          eyebrow="Student Placements"
          icon={Trophy}
          title="Individual placement"
          accent="stories"
          lead="Learners from our Data Analytics, Full Stack and programming batches, now working at the companies below. Tap a banner to view it in full."
        >
          {variant === "full" && (
            <div className="-mx-4 flex max-w-full gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:max-w-md md:flex-wrap md:justify-end md:px-0 [&::-webkit-scrollbar]:hidden">
              {["All", ...summary.companies].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCompany(c)}
                  aria-pressed={company === c}
                  className={cn(
                    "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                    company === c
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-white text-foreground/70 hover:border-primary/40 hover:text-primary",
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          )}
        </SectionHeading>

        <motion.ul layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
          <AnimatePresence mode="popLayout">
            {list.map((p, i) => (
              <motion.li
                key={p.id}
                layout
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                viewport={{ once: true, margin: "-40px" }}
                transition={{ duration: 0.45, delay: (i % 5) * 0.06, ease }}
              >
                <BannerCard placement={p} onOpen={() => setOpen(individualPlacements.indexOf(p))} />
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>

        {/* Recruiters */}
        <Reveal className="mt-12">
          <p className="text-center text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Where our learners got hired
          </p>
          <div className="marquee-mask mt-4 overflow-hidden">
            <ul className="marquee-track flex w-max gap-3">
              {[...summary.companies, ...summary.companies].map((c, i) => (
                <li
                  key={`${c}-${i}`}
                  aria-hidden={i >= summary.companies.length ? true : undefined}
                  className="flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-violet-100 bg-white px-4 text-sm font-semibold text-[#2b1450] shadow-sm"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-500" aria-hidden="true" />
                  {c}
                </li>
              ))}
            </ul>
          </div>
        </Reveal>

        {/* CTA */}
        <Reveal className="mt-10">
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#2b1450] via-violet-800 to-fuchsia-700 px-6 py-7 text-white shadow-xl shadow-violet-900/20 sm:px-10">
            <div aria-hidden="true" className="bg-glow absolute -right-10 -top-16 h-48 w-48 rounded-full bg-fuchsia-400/30 blur-3xl" />
            <div className="relative flex flex-col items-center justify-between gap-5 text-center md:flex-row md:text-left">
              <div>
                <h3 className="text-xl font-bold sm:text-2xl">Your name could be on the next banner.</h3>
                <p className="mt-1 text-sm text-white/80">
                  Industry-led training, live projects, resume reviews and mock interviews — under one roof.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap justify-center gap-3">
                <Link
                  to={variant === "home" ? "/placements#stories" : "/courses"}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#2b1450] shadow-md transition hover:-translate-y-0.5 hover:shadow-lg active:scale-[0.98]"
                >
                  {variant === "home" ? `View all ${individualPlacements.length} stories` : "Explore programs"}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/contact"
                  className="inline-flex h-11 items-center rounded-xl border border-white/30 px-5 text-sm font-semibold text-white transition hover:-translate-y-0.5 hover:bg-white/10 active:scale-[0.98]"
                >
                  Talk to a counsellor
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>

      <Lightbox items={individualItems} index={open} onChange={setOpen} label="Student placement banner" />
    </section>
  );
}

function BannerCard({ placement: p, onOpen }: { placement: IndividualPlacement; onOpen: () => void }) {
  const img = individualImage(p.id);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group block w-full overflow-hidden rounded-xl border border-violet-100 bg-white text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg hover:shadow-violet-900/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      aria-label={`View placement banner: ${p.name}, placed at ${p.company} with ${formatLpa(p.lpa)}`}
    >
      {/* Banners are exactly 2:3, so object-cover fills the frame without cropping */}
      <div className="relative aspect-[2/3] overflow-hidden bg-violet-50">
        <img
          src={img.sm}
          srcSet={`${img.sm} 480w, ${img.md} 960w`}
          sizes="(min-width: 1024px) 220px, (min-width: 640px) 33vw, 50vw"
          width={480}
          height={720}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]"
        />
      </div>
      <div className="flex flex-col gap-1 p-2.5 sm:p-3">
        <p className="truncate text-[13px] font-semibold text-foreground sm:text-sm">{p.name}</p>
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground">{p.company}</p>
          <span className="shrink-0 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-800">
            {p.lpa} LPA
          </span>
        </div>
      </div>
    </button>
  );
}
