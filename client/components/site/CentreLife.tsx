import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowUpRight, CalendarDays, Expand, MapPin, Pause, Play } from "lucide-react";
import { centreActivities } from "@/data/centreActivities";
import { cn } from "@/lib/utils";
import Lightbox from "./Lightbox";
import { usePointerSprings, useTilt } from "./Interactive";
import { workshopPosters, PosterModal } from "./HorizontalSlider";

const AUTOPLAY_MS = 6500;
const ease = [0.22, 1, 0.36, 1] as const;

type Poster = (typeof workshopPosters)[number];

/**
 * "What's happening at the centre": a dark editorial panel with a chapter index
 * on the left and a 3D, pointer-tilted stack of real event photos on the right,
 * followed by a perspective rail of workshop posters.
 */
export default function CentreLife() {
  const sectionRef = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [poster, setPoster] = useState<Poster | null>(null);

  const total = centreActivities.length;
  const activity = centreActivities[index];
  const playing = !paused && !userPaused && !reduce && lightbox === null && poster === null;

  const go = useCallback((i: number) => setIndex((i + total) % total), [total]);

  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => go(index + 1), AUTOPLAY_MS);
    return () => window.clearTimeout(t);
  }, [index, playing, go]);

  // Panel eases from slightly inset/rounded to full as it scrolls in
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start end", "start 0.35"] });
  const scale = useTransform(scrollYProgress, [0, 1], [reduce ? 1 : 0.94, 1]);
  const headY = useTransform(scrollYProgress, [0, 1], [reduce ? 0 : 40, 0]);

  return (
    <section
      ref={sectionRef}
      id="centre-life"
      aria-labelledby="centre-heading"
      className="relative bg-white px-2 py-6 sm:px-4 md:py-10"
    >
      <motion.div
        style={{ scale }}
        className="relative overflow-hidden rounded-[1.75rem] bg-[#120a22] text-white shadow-2xl shadow-violet-950/30 sm:rounded-[2.25rem]"
      >
        <Backdrop />

        <div className="container relative max-w-6xl py-12 md:py-16">
          {/* Editorial header */}
          <motion.div style={{ y: headY }} className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-fuchsia-200">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-fuchsia-400 opacity-60 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-fuchsia-400" />
                </span>
                Centre Life
              </span>
              <h2 id="centre-heading" className="mt-4 text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl">
                What's happening{" "}
                <span className="bg-gradient-to-r from-fuchsia-300 via-pink-200 to-violet-200 bg-clip-text text-transparent">
                  at the centre
                </span>
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/65 sm:text-base">
                Industrial visits, technical sessions, placement drives and partnerships — a look inside the moments that
                shape our learners.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUserPaused((v) => !v)}
              className="hidden h-9 items-center gap-2 self-end rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 md:inline-flex"
              aria-label={userPaused ? "Resume autoplay" : "Pause autoplay"}
            >
              {userPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {userPaused ? "Play" : "Pause"}
            </button>
          </motion.div>

          {/* Chapters + 3D stage */}
          <div
            className="mt-8 grid gap-8 lg:mt-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-12"
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocusCapture={() => setPaused(true)}
            onBlurCapture={() => setPaused(false)}
          >
            <ChapterList index={index} onSelect={go} playing={playing} />
            <div className="min-w-0">
              <Stage activityIndex={index} onOpen={(i) => setLightbox(i)} />
              <AnimatePresence mode="wait">
                <motion.div
                  key={activity.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.4, ease }}
                  className="mt-5 lg:hidden"
                >
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-fuchsia-300 sm:hidden">{activity.kind}</p>
                  <p className="text-base font-bold sm:hidden">{activity.title}</p>
                  <p className="mb-2 flex items-center gap-1 text-xs text-white/55 sm:hidden">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    {activity.place}
                  </p>
                  <p className="text-sm leading-relaxed text-white/70">{activity.description}</p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          <PosterRail onOpen={setPoster} />
        </div>
      </motion.div>

      <Lightbox
        items={activity.photos.map((ph) => ({ src: ph.src, alt: ph.alt, caption: `${activity.title} · ${activity.place}` }))}
        index={lightbox}
        onChange={setLightbox}
        label={activity.title}
      />
      <PosterModal isOpen={poster !== null} onClose={() => setPoster(null)} card={poster} />
    </section>
  );
}

/** Slow-drifting glows, a perspective floor grid and floating rings. */
function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div className="bg-glow absolute -left-20 -top-24 h-96 w-96 rounded-full bg-fuchsia-600/25 blur-3xl" />
      <div className="bg-glow bg-glow-delay absolute -bottom-32 right-0 h-[28rem] w-[28rem] rounded-full bg-violet-600/25 blur-3xl" />
      <div
        className="absolute inset-x-0 bottom-0 h-1/2 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
          backgroundSize: "56px 56px",
          transform: "perspective(600px) rotateX(60deg)",
          transformOrigin: "bottom",
          maskImage: "linear-gradient(to top, #000, transparent 85%)",
          WebkitMaskImage: "linear-gradient(to top, #000, transparent 85%)",
        }}
      />
      <div className="hero-float absolute right-[8%] top-16 h-16 w-16 rounded-full border border-white/10" />
      <div className="hero-float absolute left-[46%] top-1/3 h-3 w-3 rounded-full bg-fuchsia-300/40" style={{ animationDelay: "-2s" }} />
    </div>
  );
}

function ChapterList({ index, onSelect, playing }: { index: number; onSelect: (i: number) => void; playing: boolean }) {
  const chipsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.children[index] as HTMLElement | undefined;
    if (row && chip && row.offsetParent !== null) {
      row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2, behavior: "smooth" });
    }
  }, [index]);

  return (
    <>
      {/* Phones/tablets: swipeable chips */}
      <div ref={chipsRef} className="relative -mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
        {centreActivities.map((a, i) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onSelect(i)}
            aria-pressed={i === index}
            className={cn(
              "shrink-0 snap-start rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors",
              i === index ? "border-fuchsia-300/60 bg-white text-[#2b1450]" : "border-white/15 bg-white/5 text-white/75",
            )}
          >
            {a.kind}
          </button>
        ))}
      </div>

      {/* Desktop: numbered chapter index with an animated progress rail */}
      <ol className="hidden lg:block">
        {centreActivities.map((a, i) => {
          const active = i === index;
          return (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => onSelect(i)}
                onMouseEnter={() => onSelect(i)}
                aria-current={active}
                className="group relative flex w-full gap-4 rounded-2xl px-4 py-3.5 text-left transition-colors"
              >
                {active && (
                  <motion.span
                    layoutId="chapter-active"
                    className="absolute inset-0 rounded-2xl border border-white/10 bg-white/[0.07]"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                )}
                <span
                  className={cn(
                    "relative font-mono text-sm tabular-nums transition-colors",
                    active ? "text-fuchsia-300" : "text-white/35 group-hover:text-white/60",
                  )}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className={cn("block text-[11px] font-semibold uppercase tracking-[0.16em]", active ? "text-fuchsia-200" : "text-white/40")}>
                    {a.kind}
                  </span>
                  <span className={cn("block font-semibold transition-colors", active ? "text-white" : "text-white/60 group-hover:text-white/85")}>
                    {a.title}
                  </span>
                  <AnimatePresence initial={false}>
                    {active && (
                      <motion.span
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.35, ease }}
                        className="block overflow-hidden"
                      >
                        <span className="block pt-1.5 text-sm leading-relaxed text-white/65">{a.description}</span>
                        <span className="mt-3 block h-0.5 overflow-hidden rounded-full bg-white/10">
                          <span
                            key={`${a.id}-${playing}`}
                            className={cn("block h-full origin-left rounded-full bg-gradient-to-r from-fuchsia-400 to-violet-300", playing ? "chapter-progress" : "scale-x-0")}
                            style={{ animationDuration: `${AUTOPLAY_MS}ms` }}
                          />
                        </span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Three layered photos in 3D space that tilt with the pointer and re-deal on every chapter change. */
function Stage({ activityIndex, onOpen }: { activityIndex: number; onOpen: (photo: number) => void }) {
  const activity = centreActivities[activityIndex];
  const { x, y, handlers } = usePointerSprings();
  const { rotateX, rotateY } = useTilt(x, y, 7);
  // Layers drift against each other for extra depth
  const backX = useTransform(x, [-0.5, 0.5], [10, -10]);
  const frontX = useTransform(x, [-0.5, 0.5], [-8, 8]);
  const [main, second, third] = activity.photos;

  const deal = (delay: number, fromY = 30) => ({
    initial: { opacity: 0, y: fromY, clipPath: "inset(12% 12% 12% 12% round 18px)" },
    animate: { opacity: 1, y: 0, clipPath: "inset(0% 0% 0% 0% round 18px)" },
    exit: { opacity: 0, y: -16, transition: { duration: 0.25 } },
    transition: { duration: 0.7, delay, ease },
  });

  return (
    <div {...handlers} className="relative mx-auto w-full max-w-[600px]" style={{ perspective: 1200 }}>
      <motion.div style={{ rotateX, rotateY, transformStyle: "preserve-3d" }} className="relative aspect-[5/4] w-full sm:aspect-[4/3]">
        <AnimatePresence mode="popLayout" initial={false}>
          {/* back-right */}
          <motion.div key={`${activity.id}-3`} {...deal(0.12, 40)} style={{ x: backX, z: -70 }} className="absolute right-0 top-0 w-[38%]">
            <PhotoFrame photo={third} onClick={() => onOpen(2)} className={third.portrait ? "aspect-[3/4]" : "aspect-[4/3]"} dim />
          </motion.div>
          {/* back-left */}
          <motion.div key={`${activity.id}-2`} {...deal(0.06, 40)} style={{ x: backX, z: -35 }} className="absolute bottom-0 left-0 w-[44%]">
            <PhotoFrame photo={second} onClick={() => onOpen(1)} className={second.portrait ? "aspect-[3/4]" : "aspect-[4/3]"} dim />
          </motion.div>
          {/* front */}
          <motion.div key={`${activity.id}-1`} {...deal(0)} style={{ x: frontX, z: 40 }} className="absolute left-[9%] top-[13%] w-[74%]">
            <PhotoFrame photo={main} onClick={() => onOpen(0)} className="aspect-[16/10]" priority />
          </motion.div>
        </AnimatePresence>

        {/* Floating caption card */}
        <motion.div style={{ z: 80, x: frontX }} className="absolute bottom-[4%] right-[2%] z-10 hidden w-[52%] sm:block">
          <AnimatePresence mode="wait">
            <motion.div
              key={activity.id}
              initial={{ opacity: 0, y: 16, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.45, delay: 0.25, ease }}
              className="rounded-2xl border border-white/15 bg-white/95 p-3 text-[#2b1450] shadow-2xl shadow-black/40 sm:p-4"
            >
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-fuchsia-600">{activity.kind}</span>
              <p className="mt-0.5 text-sm font-bold leading-snug sm:text-base">{activity.title}</p>
              <p className="mt-1 flex items-start gap-1 text-[11px] leading-snug text-slate-500 sm:text-xs">
                <MapPin className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
                {activity.place}
              </p>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </div>
  );
}

function PhotoFrame({
  photo,
  onClick,
  className,
  dim,
  priority,
}: {
  photo: { src: string; alt: string };
  onClick: () => void;
  className: string;
  dim?: boolean;
  priority?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`View photo: ${photo.alt}`}
      className={cn(
        "group/photo relative block w-full overflow-hidden rounded-[18px] bg-white/10 shadow-2xl shadow-black/50 ring-1 ring-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300",
        className,
      )}
    >
      <img
        src={photo.src}
        alt={photo.alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover/photo:scale-105"
      />
      {dim && <span className="absolute inset-0 bg-[#120a22]/25 transition-opacity duration-300 group-hover/photo:opacity-0" />}
      <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/90 text-[#2b1450] opacity-0 shadow transition-opacity duration-300 group-hover/photo:opacity-100">
        <Expand className="h-3.5 w-3.5" aria-hidden="true" />
      </span>
    </button>
  );
}

/** Workshop & event posters on a perspective rail; each poster straightens and lifts on hover. */
function PosterRail({ onOpen }: { onOpen: (p: Poster) => void }) {
  return (
    <div className="mt-14 border-t border-white/10 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-fuchsia-200">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            Workshops & announcements
          </p>
          <h3 className="mt-1 text-lg font-bold">Free workshops, seminars and new batches</h3>
        </div>
        <p className="text-xs text-white/50">Tap a poster for the details</p>
      </div>

      <div className="-mx-4 mt-5 overflow-x-auto px-4 pb-4 [scrollbar-width:thin] sm:-mx-6 sm:px-6" style={{ perspective: 1400 }}>
        <ul className="flex w-max gap-4 py-2">
          {workshopPosters.map((p, i) => (
            <motion.li
              key={p.id}
              initial={{ opacity: 0, y: 30, rotateY: -18 }}
              whileInView={{ opacity: 1, y: 0, rotateY: -8 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.6, delay: Math.min(i, 6) * 0.06, ease }}
              whileHover={{ rotateY: 0, y: -8, scale: 1.03 }}
              style={{ transformStyle: "preserve-3d" }}
              className="w-40 shrink-0 sm:w-48"
            >
              <button
                type="button"
                onClick={() => onOpen(p)}
                aria-label={`${p.badgeLabel}: ${p.title} — view details`}
                className="group block w-full text-left focus-visible:outline-none"
              >
                <span className="relative block aspect-[4/5] overflow-hidden rounded-xl bg-white shadow-xl shadow-black/40 ring-1 ring-white/10 transition-shadow duration-300 group-hover:shadow-fuchsia-900/40 group-focus-visible:ring-2 group-focus-visible:ring-fuchsia-300">
                  <img src={p.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
                </span>
                <span className="mt-2.5 block text-[10px] font-bold uppercase tracking-[0.14em] text-fuchsia-200/90">{p.badgeLabel}</span>
                <span className="flex items-start justify-between gap-2 text-sm font-semibold leading-snug text-white/90">
                  <span className="line-clamp-2">{p.title}</span>
                  <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-white/40 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" aria-hidden="true" />
                </span>
              </button>
            </motion.li>
          ))}
        </ul>
      </div>
    </div>
  );
}
