import { useRef } from "react";
import { Link } from "react-router-dom";
import {
  motion,
  useMotionTemplate,
  useReducedMotion,
  useScroll,
  useTransform,
  type Variants,
} from "framer-motion";
import { ArrowRight, Award, BadgeCheck, Check, ChevronDown, MapPin } from "lucide-react";
import { individualImage, individualPlacements, formatLpa } from "@/data/placements";
import { certificatePhotos } from "@/data/certificates";
import { CountUp } from "./Reveal";
import { Magnetic, usePointerSprings, useTilt } from "./Interactive";

const ease = [0.22, 1, 0.36, 1] as const;

const copy: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.1 } },
};
const line: Variants = {
  hidden: { opacity: 0, y: 22, filter: "blur(6px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.7, ease } },
};
// Headline words rise out of a mask one after another
const words: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};
const word: Variants = {
  hidden: { y: "110%" },
  show: { y: "0%", transition: { duration: 0.75, ease } },
};

// Highest-package banner and a certificate hand-over photo, both real assets
const featured = individualPlacements[1];
const ceremony = certificatePhotos[0];

const headline = ["Practical", "IT", "training", "that", "turns", "skills", "into"];
const highlights = ["Live industry projects", "Mentor-led classroom & online batches", "Placement & interview support"];

/** Home page hero: headline, CTAs and a pointer-reactive 3D collage of real placement + certificate imagery. */
export default function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });

  // Scroll: layers drift at different speeds and the copy eases away
  const yBack = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 60]);
  const yFront = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -50]);
  const copyY = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -60]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.8], [1, reduce ? 1 : 0.2]);

  // Pointer: collage tilts, layers parallax and a soft glow follows the cursor
  const { x, y, handlers } = usePointerSprings(90, 20);
  const { rotateX, rotateY } = useTilt(x, y, 6);
  const shiftBack = useTransform(x, [-0.5, 0.5], [12, -12]);
  const shiftFront = useTransform(x, [-0.5, 0.5], [-14, 14]);
  const shapesX = useTransform(x, [-0.5, 0.5], [-24, 24]);
  const shapesY = useTransform(y, [-0.5, 0.5], [-16, 16]);
  const glowX = useTransform(x, [-0.5, 0.5], [20, 80]);
  const glowY = useTransform(y, [-0.5, 0.5], [20, 80]);
  const glow = useMotionTemplate`radial-gradient(500px circle at ${glowX}% ${glowY}%, rgba(217,70,239,0.18), transparent 65%)`;

  return (
    <section
      ref={ref}
      {...handlers}
      className="relative isolate overflow-hidden text-white"
      style={{
        backgroundColor: "#1e0e3a",
        backgroundImage: [
          "radial-gradient(60% 80% at 85% 10%, rgba(217,70,239,0.28), transparent 60%)",
          "radial-gradient(50% 70% at 0% 100%, rgba(139,92,246,0.32), transparent 62%)",
          "linear-gradient(135deg, #1e0e3a 0%, #2d1554 55%, #4a2270 100%)",
        ].join(","),
      }}
    >
      {/* Grid pattern, cursor glow, drifting glows */}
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
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={{ background: glow }} />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="bg-glow absolute left-1/3 top-10 h-64 w-64 rounded-full bg-fuchsia-500/20 blur-3xl" />
        <div className="bg-glow bg-glow-delay absolute bottom-0 right-10 h-72 w-72 rounded-full bg-violet-500/25 blur-3xl" />
      </div>

      {/* Floating tech shapes (desktop only) */}
      <motion.div aria-hidden="true" style={{ x: shapesX, y: shapesY }} className="pointer-events-none absolute inset-0 -z-10 hidden lg:block">
        <span className="hero-float absolute left-[36%] top-[6%] rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-xs text-fuchsia-200/60">
          {"</>"}
        </span>
        <span className="hero-float absolute bottom-[12%] left-[47%] h-10 w-10 rounded-full border border-white/10" style={{ animationDelay: "-1.5s" }} />
        <span className="hero-float absolute bottom-[7%] right-[3%] rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-xs text-violet-200/60" style={{ animationDelay: "-3s" }}>
          {"{ }"}
        </span>
        <span className="hero-float absolute bottom-[9%] left-[3%] h-2 w-2 rounded-full bg-fuchsia-300/50" style={{ animationDelay: "-2s" }} />
      </motion.div>

      <div className="container grid items-center gap-10 py-12 md:py-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12 lg:py-16">
        {/* Copy */}
        <motion.div
          variants={copy}
          initial="hidden"
          animate="show"
          style={{ y: copyY, opacity: copyOpacity }}
          className="min-w-0 text-center lg:text-left"
        >
          <motion.span
            variants={line}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-fuchsia-100 sm:text-xs"
          >
            <MapPin className="h-3.5 w-3.5 text-fuchsia-300" aria-hidden="true" />
            Skill 2 Success · Nagpur & Online
          </motion.span>

          <motion.h1
            variants={words}
            className="mx-auto mt-5 max-w-xl text-[2rem] font-extrabold leading-[1.14] tracking-tight sm:text-5xl lg:mx-0 xl:text-[3.4rem]"
          >
            {headline.map((w) => (
              <span key={w} className="-mb-[0.18em] inline-block overflow-hidden pb-[0.18em] align-bottom">
                <motion.span variants={word} className="inline-block">
                  {w}&nbsp;
                </motion.span>
              </span>
            ))}
            <span className="-mb-[0.18em] inline-block overflow-hidden pb-[0.18em] align-bottom">
              <motion.span
                variants={word}
                className="inline-block bg-gradient-to-r from-fuchsia-300 via-pink-200 to-violet-200 bg-clip-text text-transparent"
              >
                careers.
              </motion.span>
            </span>
          </motion.h1>

          <motion.p variants={line} className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-violet-100/85 sm:text-base lg:mx-0">
            Mentor-led programs in Full Stack, Data Analytics, Python, Cloud and more — built around live projects,
            certification and dedicated placement support.
          </motion.p>

          <motion.ul variants={line} className="mt-5 hidden flex-wrap gap-x-5 gap-y-2 sm:flex sm:justify-center lg:justify-start">
            {highlights.map((h) => (
              <li key={h} className="flex items-center gap-2 text-sm font-medium text-white/85">
                <Check className="h-4 w-4 shrink-0 text-fuchsia-300" strokeWidth={3} aria-hidden="true" />
                {h}
              </li>
            ))}
          </motion.ul>

          <motion.div variants={line} className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <Magnetic>
              <Link
                to="/courses"
                className="group relative inline-flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-white px-6 text-sm font-semibold text-[#2b1450] shadow-lg shadow-black/25 transition duration-200 hover:shadow-xl hover:shadow-fuchsia-900/30 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#2b1450] sm:w-auto"
              >
                {/* light sweep on hover */}
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-fuchsia-200/60 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[300%] motion-reduce:hidden"
                />
                <span className="relative">Explore Programs</span>
                <ArrowRight className="relative h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
              </Link>
            </Magnetic>
            <Magnetic strength={6}>
              <Link
                to="/contact"
                className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-white/25 bg-white/5 px-6 text-sm font-semibold text-white backdrop-blur-sm transition duration-200 hover:border-white/50 hover:bg-white/10 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:w-auto"
              >
                Talk to a Counsellor
              </Link>
            </Magnetic>
          </motion.div>

          <motion.div
            variants={line}
            className="mx-auto mt-9 grid max-w-md grid-cols-3 divide-x divide-white/10 border-t border-white/10 pt-6 lg:mx-0"
          >
            {[
              { value: 60000, suffix: "+", label: "Students trained" },
              { value: 5000, suffix: "+", label: "Placements" },
            ].map((s) => (
              <div key={s.label} className="px-2 text-center first:pl-0 lg:text-left">
                <p className="text-xl font-extrabold sm:text-2xl">
                  <CountUp value={s.value} suffix={s.suffix} />
                </p>
                <p className="mt-0.5 text-xs text-violet-100/70">{s.label}</p>
              </div>
            ))}
            <div className="px-2 text-center lg:text-left">
              <p className="text-xl font-extrabold sm:text-2xl">Live</p>
              <p className="mt-0.5 text-xs text-violet-100/70">Classroom & online</p>
            </div>
          </motion.div>
        </motion.div>

        {/* Collage — every layer is positioned inside this box, so nothing can spill out */}
        <div className="relative mx-auto aspect-[6/5] w-full max-w-[520px]" style={{ perspective: 1100 }}>
          <motion.div style={{ rotateX, rotateY, transformStyle: "preserve-3d" }} className="absolute inset-0">
            <motion.div
              style={{ y: yBack, x: shiftBack, z: -20 }}
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.9, delay: 0.2, ease }}
              className="absolute left-0 top-0 h-[82%] w-[78%] overflow-hidden rounded-2xl shadow-2xl shadow-black/40 ring-1 ring-white/15"
            >
              <img
                src={ceremony.md}
                width={ceremony.width}
                height={ceremony.height}
                alt="A learner receiving a course completion certificate at SS Training Center"
                decoding="async"
                fetchPriority="high"
                className="h-full w-full object-cover"
              />
              <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#1e0e3a]/60 via-transparent to-transparent" />
              <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#2b1450] shadow">
                <Award className="h-3.5 w-3.5 text-fuchsia-600" aria-hidden="true" />
                Certified on completion
              </span>
            </motion.div>

            <motion.div style={{ y: yFront, x: shiftFront, z: 50 }} className="absolute bottom-0 right-0 w-[38%]">
              <motion.div
                initial={{ opacity: 0, y: 40, rotate: 0 }}
                animate={{ opacity: 1, y: 0, rotate: 3 }}
                transition={{ duration: 0.9, delay: 0.45, ease }}
                whileHover={{ rotate: 0, scale: 1.04 }}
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
              transition={{ duration: 0.7, delay: 0.75, ease }}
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
        </div>
      </div>

      {/* Scroll cue */}
      <a
        href="#batch-placements"
        aria-label="Scroll to placement highlights"
        className="absolute bottom-4 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45 transition hover:text-white/80 lg:flex"
      >
        Scroll
        <ChevronDown className="h-4 w-4 animate-bounce motion-reduce:animate-none" aria-hidden="true" />
      </a>
    </section>
  );
}
