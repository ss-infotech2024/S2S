import { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { Link } from "react-router-dom";
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
  type Variants,
} from "framer-motion";
import {
  ArrowRight,
  Award,
  BadgeCheck,
  Bot,
  Braces,
  ChevronDown,
  Cloud,
  Code2,
  Database,
  Handshake,
  MapPin,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Workflow,
} from "lucide-react";
import { individualImage, individualPlacements, formatLpa } from "@/data/placements";
import { cn } from "@/lib/utils";
import { CountUp } from "./Reveal";
import { Magnetic, usePointerSprings, useTilt } from "./Interactive";
import LearningPathArt from "./LearningPathArt";

const AUTOPLAY_MS = 3000;
const ease = [0.22, 1, 0.36, 1] as const;

// Slide 1: ServiceNow poster (public/servicenow.jpg; a resized WebP copy lives in img/optimized).
// Bump ?v= whenever the poster is replaced so browsers don't keep the old one.
const SERVICENOW_POSTER = "/img/optimized/servicenow-poster.webp?v=3";

// Slide 2: certificate hand-over photo. The folder on disk is "Certificate Distribution"
// (capital C); spaces and parentheses are URL-encoded.
const CERTIFICATE_PHOTO = encodeURI("/Certificate Distribution/WhatsApp Image 2026-11-26 at 10.36.44 AM (3).jpeg");

// Slide 2 also shows the highest-package placement banner
const featured = individualPlacements[1];

type Slide = {
  id: "servicenow" | "brand" | "programs";
  label: string;
  /** Plain headline words; the `accent` words render in the gradient */
  headline: string;
  accent: string;
  text: string;
  points: string[];
  primary: { label: string; to: string };
  secondary: { label: string; to: string };
  /** Background colour wash for this slide */
  glow: string;
  accentText: string;
};

const slides: Slide[] = [
  {
    id: "servicenow",
    label: "Featured Path · ServiceNow",
    headline: "Build Your Career in",
    accent: "ServiceNow",
    text: "Explore enterprise IT workflows, ITSM, platform development and automation through practical, industry-oriented learning.",
    points: ["ITSM processes", "Flow Designer & scripting", "Hands-on projects"],
    primary: { label: "Explore ServiceNow", to: "/#path-servicenow" },
    secondary: { label: "Get Started", to: "/contact" },
    glow: "radial-gradient(55% 75% at 80% 20%, rgba(16,185,129,0.30), transparent 62%), radial-gradient(45% 60% at 5% 95%, rgba(20,184,166,0.22), transparent 60%)",
    accentText: "from-emerald-300 via-teal-200 to-cyan-200",
  },
  {
    id: "brand",
    label: "Skill 2 Success · Nagpur & Online",
    headline: "Practical IT training that turns skills into",
    accent: "careers.",
    text: "Mentor-led programs in Full Stack, Data Analytics, Python, Cloud and more — built around live projects, certification and dedicated placement support.",
    points: ["Live industry projects", "Classroom & online batches", "Placement support"],
    primary: { label: "Explore Programs", to: "/courses" },
    secondary: { label: "Talk to a Counsellor", to: "/contact" },
    glow: "radial-gradient(60% 80% at 85% 10%, rgba(217,70,239,0.30), transparent 60%), radial-gradient(50% 70% at 0% 100%, rgba(139,92,246,0.32), transparent 62%)",
    accentText: "from-fuchsia-300 via-pink-200 to-violet-200",
  },
  {
    id: "programs",
    label: "More Learning Opportunities",
    headline: "Learn Modern Technologies.",
    accent: "Build Real Skills.",
    text: "From workflow automation and data engineering to full-stack development, cloud and security — pick a path and learn it by building.",
    points: ["n8n & Databricks paths", "Full Stack, Cloud & Security", "Learn by building"],
    primary: { label: "View All Programs", to: "/courses" },
    secondary: { label: "Talk to a Counsellor", to: "/contact" },
    glow: "radial-gradient(55% 75% at 85% 15%, rgba(56,189,248,0.26), transparent 62%), radial-gradient(50% 70% at 0% 100%, rgba(99,102,241,0.32), transparent 62%)",
    accentText: "from-sky-300 via-indigo-200 to-violet-200",
  },
];

// Only programs genuinely offered on the site: course catalogue, learning paths and internship domains
const programTiles: { name: string; to: string; icon: ComponentType<{ className?: string }>; tint: string }[] = [
  { name: "n8n Automation", to: "/#path-n8n", icon: Workflow, tint: "from-rose-500 to-orange-400" },
  { name: "Databricks", to: "/courses/databricks", icon: Database, tint: "from-sky-500 to-indigo-600" },
  { name: "AI & Automation", to: "/contact", icon: Bot, tint: "from-violet-500 to-fuchsia-500" },
  { name: "Full-Stack Java", to: "/courses/fullstack-java", icon: Code2, tint: "from-blue-500 to-blue-700" },
  { name: "Data Analytics", to: "/courses/data-analytics", icon: TrendingUp, tint: "from-fuchsia-500 to-pink-500" },
  { name: "Python & DSA", to: "/courses/python-dsa", icon: Braces, tint: "from-amber-500 to-orange-500" },
  { name: "Microsoft Azure", to: "/courses/microsoft-azure", icon: Cloud, tint: "from-cyan-500 to-sky-600" },
  { name: "Cyber Security", to: "/courses/cyber-security", icon: ShieldCheck, tint: "from-emerald-500 to-teal-600" },
  { name: "Salesforce", to: "/courses/salesforce", icon: Handshake, tint: "from-indigo-500 to-blue-500" },
];

const copy: Variants = {
  hidden: { transition: { staggerChildren: 0.03, staggerDirection: -1 } },
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } },
};
const line: Variants = {
  hidden: { opacity: 0, y: 16, filter: "blur(6px)", transition: { duration: 0.25 } },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.6, ease } },
};
const words: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05 } },
};
const word: Variants = {
  hidden: { y: "110%", transition: { duration: 0.2 } },
  show: { y: "0%", transition: { duration: 0.65, ease } },
};

/** Home page hero: three auto-rotating slides (ServiceNow → brand message → other programs). */
export default function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [hovering, setHovering] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const playing = !hovering && !userPaused;

  const go = useCallback((i: number) => setIndex((i + slides.length) % slides.length), []);

  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => go(index + 1), AUTOPLAY_MS);
    return () => window.clearTimeout(t);
  }, [index, playing, go]);

  // Scroll: copy eases away as the hero leaves the viewport
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const copyY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -60]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.8], [1, reduce ? 1 : 0.2]);
  const visualY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 50]);

  // Pointer: visuals tilt, a soft glow follows the cursor
  const { x, y, handlers } = usePointerSprings(90, 20);
  const { rotateX, rotateY } = useTilt(x, y, 6);
  const shapesX = useTransform(x, [-0.5, 0.5], [-24, 24]);
  const shapesY = useTransform(y, [-0.5, 0.5], [-16, 16]);
  const glowX = useTransform(x, [-0.5, 0.5], [20, 80]);
  const glowY = useTransform(y, [-0.5, 0.5], [20, 80]);
  const cursorGlow = useMotionTemplate`radial-gradient(500px circle at ${glowX}% ${glowY}%, rgba(255,255,255,0.07), transparent 65%)`;

  return (
    <section
      ref={ref}
      {...handlers}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocusCapture={() => setHovering(true)}
      onBlurCapture={() => setHovering(false)}
      role="region"
      aria-roledescription="carousel"
      aria-label="Highlights"
      className="relative isolate overflow-hidden text-white"
      style={{ backgroundColor: "#1e0e3a", backgroundImage: "linear-gradient(135deg, #1a0d33 0%, #2a1450 55%, #43206a 100%)" }}
    >
      {/* Per-slide colour wash (cross-fades with the slide), grid, cursor glow */}
      {slides.map((s, i) => (
        <div
          key={s.id}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-1000 ease-out"
          style={{ backgroundImage: s.glow, opacity: i === index ? 1 : 0 }}
        />
      ))}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, #000 30%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(ellipse 70% 60% at 50% 40%, #000 30%, transparent 80%)",
        }}
      />
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{ background: cursorGlow }} />

      {/* Floating tech shapes (desktop only) */}
      <motion.div aria-hidden="true" style={{ x: shapesX, y: shapesY }} className="pointer-events-none absolute inset-0 -z-10 hidden lg:block">
        <span className="hero-float absolute left-[36%] top-[6%] rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-xs text-white/50">
          {"</>"}
        </span>
        <span className="hero-float absolute bottom-[12%] left-[47%] h-10 w-10 rounded-full border border-white/10" style={{ animationDelay: "-1.5s" }} />
        <span
          className="hero-float absolute bottom-[7%] right-[3%] rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-xs text-white/50"
          style={{ animationDelay: "-3s" }}
        >
          {"{ }"}
        </span>
      </motion.div>

      <div className="container grid items-center gap-10 pb-12 pt-10 md:pb-14 md:pt-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12 lg:py-14">
        {/* Copy: every slide shares one grid cell → constant height, no layout shift */}
        <motion.div style={{ y: copyY, opacity: copyOpacity }} className="min-w-0 text-center lg:text-left">
          <div className="grid">
            {slides.map((s, i) => (
              <SlideCopy key={s.id} slide={s} active={i === index} />
            ))}
          </div>

          {/* Controls */}
          <div className="mt-6 flex items-center justify-center gap-3 sm:mt-8 lg:justify-start">
            <div className="flex items-center gap-2" role="tablist" aria-label="Choose a slide">
              {slides.map((s, i) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  aria-label={`Slide ${i + 1}: ${s.label}`}
                  onClick={() => go(i)}
                  className="group flex h-8 items-center"
                >
                  <span
                    className={cn(
                      "relative block h-1.5 overflow-hidden rounded-full bg-white/20 transition-all duration-500",
                      i === index ? "w-12" : "w-6 group-hover:bg-white/40",
                    )}
                  >
                    {i === index && (
                      <span
                        key={`${index}-${playing}`}
                        className={cn("absolute inset-0 origin-left rounded-full bg-white", playing && "chapter-progress")}
                        style={{ animationDuration: `${AUTOPLAY_MS}ms` }}
                      />
                    )}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setUserPaused((v) => !v)}
              aria-label={userPaused ? "Resume slideshow" : "Pause slideshow"}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/5 text-white/80 transition hover:bg-white/15"
            >
              {userPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
          </div>
        </motion.div>

        {/* Visuals — one at a time inside a fixed-ratio box, so nothing can spill out */}
        <motion.div style={{ y: visualY }} className="relative mx-auto w-full max-w-[520px]">
          <div className="relative aspect-[6/5] w-full" style={{ perspective: 1100 }}>
            <motion.div style={{ rotateX, rotateY, transformStyle: "preserve-3d" }} className="absolute inset-0">
              <AnimatePresence initial mode="popLayout">
                {index === 0 && <ServiceNowVisual key="servicenow" x={x} />}
                {index === 1 && <BrandVisual key="brand" x={x} />}
                {index === 2 && <ProgramsVisual key="programs" />}
              </AnimatePresence>
            </motion.div>
          </div>
        </motion.div>
      </div>

      {/* Scroll cue */}
      <a
        href="#batch-placements"
        aria-label="Scroll to placement highlights"
        className="absolute bottom-3 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45 transition hover:text-white/80 lg:flex"
      >
        Scroll
        <ChevronDown className="h-4 w-4 animate-bounce motion-reduce:animate-none" aria-hidden="true" />
      </a>
    </section>
  );
}

function SlideCopy({ slide, active }: { slide: Slide; active: boolean }) {
  // One <h1> per page: the brand message; the other slides use <h2>
  const Heading = slide.id === "brand" ? motion.h1 : motion.h2;
  const accentWords = slide.accent.split(" ");
  return (
    <motion.div
      variants={copy}
      initial={slide.id === "servicenow" ? "hidden" : false}
      animate={active ? "show" : "hidden"}
      aria-hidden={!active}
      className={cn("col-start-1 row-start-1", !active && "pointer-events-none")}
      style={{ visibility: active ? "visible" : "hidden", transition: active ? "none" : "visibility 0s linear 0.4s" }}
    >
      <motion.span
        variants={line}
        className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/90 sm:text-xs"
      >
        {slide.id === "servicenow" ? (
          <Sparkles className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
        ) : slide.id === "brand" ? (
          <MapPin className="h-3.5 w-3.5 text-fuchsia-300" aria-hidden="true" />
        ) : (
          <Code2 className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
        )}
        {slide.label}
      </motion.span>

      <Heading
        variants={words}
        className="mx-auto mt-5 max-w-xl text-[2rem] font-extrabold leading-[1.14] tracking-tight sm:text-5xl lg:mx-0 xl:text-[3.25rem]"
      >
        {slide.headline.split(" ").map((w, i) => (
          <span key={`${w}-${i}`} className="-mb-[0.18em] inline-block overflow-hidden pb-[0.18em] align-bottom">
            <motion.span variants={word} className="inline-block">
              {w}&nbsp;
            </motion.span>
          </span>
        ))}
        {accentWords.map((w, i) => (
          <span key={`a-${w}-${i}`} className="-mb-[0.18em] inline-block overflow-hidden pb-[0.18em] align-bottom">
            <motion.span variants={word} className={cn("inline-block bg-gradient-to-r bg-clip-text text-transparent", slide.accentText)}>
              {w}
              {i < accentWords.length - 1 ? " " : ""}
            </motion.span>
          </span>
        ))}
      </Heading>

      <motion.p variants={line} className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-white/75 sm:text-base lg:mx-0">
        {slide.text}
      </motion.p>

      <motion.ul variants={line} className="mt-5 hidden flex-wrap gap-2 sm:flex sm:justify-center lg:justify-start">
        {slide.points.map((p) => (
          <li key={p} className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-medium text-white/85">
            {p}
          </li>
        ))}
      </motion.ul>

      <motion.div variants={line} className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
        <Magnetic>
          <Link
            to={slide.primary.to}
            tabIndex={active ? 0 : -1}
            className="group relative inline-flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-white px-6 text-sm font-semibold text-[#2b1450] shadow-lg shadow-black/25 transition duration-200 hover:shadow-xl active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#2b1450] sm:w-auto"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/70 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[300%] motion-reduce:hidden"
            />
            <span className="relative">{slide.primary.label}</span>
            <ArrowRight className="relative h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
          </Link>
        </Magnetic>
        <Magnetic strength={6}>
          <Link
            to={slide.secondary.to}
            tabIndex={active ? 0 : -1}
            className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-white/25 bg-white/5 px-6 text-sm font-semibold text-white backdrop-blur-sm transition duration-200 hover:border-white/50 hover:bg-white/10 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:w-auto"
          >
            {slide.secondary.label}
          </Link>
        </Magnetic>
      </motion.div>

      {slide.id === "brand" && (
        <motion.div variants={line} className="mx-auto mt-8 hidden max-w-md grid-cols-3 divide-x sm:grid divide-white/10 border-t border-white/10 pt-5 lg:mx-0">
          {[
            { value: 60000, suffix: "+", label: "Students trained" },
            { value: 5000, suffix: "+", label: "Placements" },
          ].map((s) => (
            <div key={s.label} className="px-2 text-center first:pl-0 lg:text-left">
              <p className="text-xl font-extrabold sm:text-2xl">
                <CountUp value={s.value} suffix={s.suffix} />
              </p>
              <p className="mt-0.5 text-xs text-white/60">{s.label}</p>
            </div>
          ))}
          <div className="px-2 text-center lg:text-left">
            <p className="text-xl font-extrabold sm:text-2xl">Live</p>
            <p className="mt-0.5 text-xs text-white/60">Classroom & online</p>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}

/** Shared enter/exit for a whole visual: soft scale + blur, nothing slides out of the box. */
const visualMotion = {
  initial: { opacity: 0, scale: 0.94, filter: "blur(8px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)", transition: { duration: 0.7, ease } },
  exit: { opacity: 0, scale: 1.03, filter: "blur(6px)", transition: { duration: 0.35 } },
};

function ServiceNowVisual({ x }: { x: MotionValue<number> }) {
  const shift = useTransform(x, [-0.5, 0.5], [-12, 12]);
  return (
    <motion.div {...visualMotion} className="absolute inset-0">
      {/* ServiceNow poster — frame has the poster's exact 800×1131 shape, so nothing is cropped */}
      <motion.div
        initial={{ clipPath: "inset(10% 10% 10% 10% round 20px)" }}
        animate={{ clipPath: "inset(0% 0% 0% 0% round 20px)" }}
        transition={{ duration: 0.9, ease }}
        style={{ z: -10 }}
        className="absolute left-[4%] top-0 h-full overflow-hidden rounded-[20px] shadow-2xl shadow-black/50 ring-1 ring-white/15"
      >
        <img
          src={SERVICENOW_POSTER}
          width={800}
          height={1131}
          alt="Ready to launch in ServiceNow — poster"
          decoding="async"
          fetchPriority="high"
          className="aspect-[800/1131] h-full w-auto object-contain"
        />
      </motion.div>

      {/* ServiceNow-style workflow card */}
      <motion.div style={{ x: shift, z: 60 }} className="absolute bottom-[6%] right-0 w-[50%]">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.25, ease }}
          className="overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 p-3 shadow-2xl shadow-black/40 ring-1 ring-white/20"
        >
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/85">Incident workflow</p>
          <LearningPathArt id="servicenow" className="mt-1 h-auto w-full" />
        </motion.div>
      </motion.div>

      {/* Skill chips */}
      <motion.div
        style={{ x: shift, z: 80 }}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, delay: 0.45, ease }}
        className="absolute right-[2%] top-[8%] flex flex-col items-end gap-2"
      >
        {["ITSM", "Flow Designer", "Service Catalog"].map((c, i) => (
          <span
            key={c}
            className="hero-float rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-700 shadow-lg shadow-black/25"
            style={{ animationDelay: `${-i * 1.2}s` }}
          >
            {c}
          </span>
        ))}
      </motion.div>
    </motion.div>
  );
}

function BrandVisual({ x }: { x: MotionValue<number> }) {
  const shiftBack = useTransform(x, [-0.5, 0.5], [12, -12]);
  const shiftFront = useTransform(x, [-0.5, 0.5], [-14, 14]);
  return (
    <motion.div {...visualMotion} className="absolute inset-0">
      <motion.div
        style={{ x: shiftBack, z: -20 }}
        className="absolute left-0 top-0 aspect-square w-[72%] overflow-hidden rounded-2xl shadow-2xl shadow-black/40 ring-1 ring-white/15"
      >
        <img
          src={CERTIFICATE_PHOTO}
          width={1472}
          height={1472}
          alt="A learner receiving a certificate from a trainer at SS Training Center"
          decoding="async"
          className="h-full w-full object-cover"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#1e0e3a]/60 via-transparent to-transparent" />
        <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#2b1450] shadow">
          <Award className="h-3.5 w-3.5 text-fuchsia-600" aria-hidden="true" />
          Certified on completion
        </span>
      </motion.div>

      <motion.div style={{ x: shiftFront, z: 50 }} className="absolute bottom-0 right-0 w-[38%]">
        <motion.div
          initial={{ opacity: 0, y: 40, rotate: 0 }}
          animate={{ opacity: 1, y: 0, rotate: 3 }}
          transition={{ duration: 0.8, delay: 0.2, ease }}
          className="overflow-hidden rounded-xl bg-white p-1 shadow-2xl shadow-black/40"
        >
          <img
            src={individualImage(featured.id).sm}
            width={480}
            height={720}
            alt={`Placement banner: ${featured.name}, placed at ${featured.company} with ${formatLpa(featured.lpa)}`}
            decoding="async"
            className="aspect-[2/3] w-full rounded-lg object-cover"
          />
        </motion.div>
      </motion.div>

      <motion.div
        style={{ x: shiftFront, z: 80 }}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, delay: 0.4, ease }}
        className="absolute right-[2%] top-[6%]"
      >
        <div className="hero-float flex items-center gap-2.5 rounded-xl bg-white px-3 py-2 text-[#2b1450] shadow-xl shadow-black/30">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="leading-tight">
            <span className="block text-[11px] font-medium text-slate-500">Placed at {featured.company}</span>
            <span className="block text-sm font-extrabold">{formatLpa(featured.lpa)}</span>
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
}

function ProgramsVisual() {
  return (
    <motion.div {...visualMotion} className="absolute inset-0 flex items-center">
      <ul className="grid w-full grid-cols-3 gap-2.5 sm:gap-3">
        {programTiles.map((t, i) => (
          <motion.li
            key={t.name}
            initial={{ opacity: 0, y: 18, rotateX: -25 }}
            animate={{ opacity: 1, y: 0, rotateX: 0 }}
            transition={{ duration: 0.5, delay: 0.05 + i * 0.05, ease }}
            style={{ z: (i % 3) * 18 }}
          >
            <Link
              to={t.to}
              className="group flex aspect-[5/4] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.07] p-2 text-center backdrop-blur-sm transition duration-300 hover:-translate-y-1 hover:border-white/30 hover:bg-white/[0.12]"
            >
              <span
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg shadow-black/30 transition-transform duration-300 group-hover:scale-110 sm:h-11 sm:w-11",
                  t.tint,
                )}
              >
                <t.icon className="h-4 w-4 sm:h-5 sm:w-5" />
              </span>
              <span className="text-[11px] font-semibold leading-tight text-white/90 sm:text-xs">{t.name}</span>
            </Link>
          </motion.li>
        ))}
      </ul>
    </motion.div>
  );
}
