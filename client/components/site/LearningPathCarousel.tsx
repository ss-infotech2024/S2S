// Continuously sliding carousel of the 13 learning paths (home page, "Industry-ready learning paths").
// A plain requestAnimationFrame marquee: the list is rendered twice and the offset wraps after one
// full set, so the loop never shows a gap or jumps. Hover / focus pauses it, arrows step one card,
// touch and mouse drag move it, and reduced-motion users get a still, manually navigable row.
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { carouselPaths, type CarouselPath } from "@/data/learningPathCarousel";
import { cn } from "@/lib/utils";

const SPEED = 38; // px per second
const GAP = 16; // px between cards
const STEP_MS = 450; // arrow animation duration

/** How many cards fit, by viewport width (a fraction shows part of the next card as a hint). */
const perView = (w: number) => (w < 480 ? 1.25 : w < 768 ? 2.2 : w < 1024 ? 3.2 : 4.2);

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

export default function LearningPathCarousel() {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [cardW, setCardW] = useState(260);
  const reduced = usePrefersReducedMotion();

  // Animation state lives in refs so the frame loop never re-renders React.
  // `pos` is a continuous position in px; what is drawn is pos wrapped into one set of cards.
  const pos = useRef(0);
  const hovering = useRef(false);
  const focused = useRef(false);
  const drag = useRef<{ x: number; start: number; moved: boolean } | null>(null);
  const tween = useRef<{ from: number; to: number; t0: number } | null>(null);

  const setWidth = (cardW + GAP) * carouselPaths.length;
  const wrap = useCallback((v: number) => ((v % setWidth) + setWidth) % setWidth, [setWidth]);
  const paint = useCallback(() => {
    if (track.current) track.current.style.transform = `translate3d(${-wrap(pos.current)}px,0,0)`;
  }, [wrap]);

  // Card width follows the carousel's own width.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      const n = perView(w);
      setCardW(Math.max(200, Math.floor((w - GAP * (Math.ceil(n) - 1)) / n)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Frame loop: auto-slide (unless paused or reduced motion) and run arrow tweens.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (tween.current) {
        const { from, to, t0 } = tween.current;
        const p = Math.min(1, (now - t0) / STEP_MS);
        pos.current = from + (to - from) * (1 - Math.pow(1 - p, 3)); // ease-out
        if (p === 1) tween.current = null;
      } else if (!reduced && !hovering.current && !focused.current && !drag.current && document.visibilityState === "visible") {
        pos.current += (SPEED * dt) / 1000;
      }
      paint();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reduced, wrap, paint]);

  /** Arrows: move by exactly one card, snapping to card edges. */
  const step = (dir: 1 | -1) => {
    const unit = cardW + GAP;
    const base = tween.current ? tween.current.to : pos.current;
    const target = (dir === 1 ? Math.floor(base / unit + 0.001) + 1 : Math.ceil(base / unit - 0.001) - 1) * unit;
    if (reduced) {
      tween.current = null;
      pos.current = target;
      paint();
      return;
    }
    tween.current = { from: pos.current, to: target, t0: performance.now() };
  };

  // Touch / mouse drag.
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    tween.current = null;
    drag.current = { x: e.clientX, start: pos.current, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 6) {
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (d.moved) {
      pos.current = d.start - dx;
      paint();
    }
  };
  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      // Ignore the click that follows a drag so cards don't open by accident.
      const swallow = (ev: Event) => { ev.preventDefault(); ev.stopPropagation(); };
      viewport.current?.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => viewport.current?.removeEventListener("click", swallow, { capture: true }), 0);
    }
  };

  const items = [...carouselPaths, ...carouselPaths];

  return (
    <div
      className="group/carousel relative"
      role="region"
      aria-roledescription="carousel"
      aria-label={`${carouselPaths.length} learning paths`}
      onMouseEnter={() => { hovering.current = true; }}
      onMouseLeave={() => { hovering.current = false; }}
      // Pause for keyboard focus only (a mouse click on an arrow shouldn't stop the motion).
      onFocus={(e) => { focused.current = e.target.matches(":focus-visible"); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) focused.current = false; }}
    >
      <div
        ref={viewport}
        className="relative cursor-grab touch-pan-y select-none overflow-hidden py-3 active:cursor-grabbing"
        style={{
          maskImage: "linear-gradient(to right, transparent, #000 4%, #000 96%, transparent)",
          WebkitMaskImage: "linear-gradient(to right, transparent, #000 4%, #000 96%, transparent)",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div ref={track} className="flex w-max will-change-transform" style={{ gap: GAP }}>
          {items.map((p, i) => (
            <PathCard key={`${p.id}-${i}`} path={p} width={cardW} copy={i >= carouselPaths.length} />
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-center gap-3">
        <ArrowButton dir="prev" onClick={() => step(-1)} />
        <p className="min-w-[9rem] text-center text-xs text-muted-foreground" aria-hidden="true">
          {reduced ? "Use the arrows to browse" : (
            <>
              <span className="hidden md:inline">Hover to pause · drag to browse</span>
              <span className="md:hidden">Swipe to browse</span>
            </>
          )}
        </p>
        <ArrowButton dir="next" onClick={() => step(1)} />
      </div>
    </div>
  );
}

function ArrowButton({ dir, onClick }: { dir: "prev" | "next"; onClick: () => void }) {
  const Icon = dir === "prev" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dir === "prev" ? "Previous learning path" : "Next learning path"}
      className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-white text-foreground/80 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary hover:shadow-md active:translate-y-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
    </button>
  );
}

function PathCard({ path, width, copy }: { path: CarouselPath; width: number; copy: boolean }) {
  return (
    <Link
      to={path.href}
      draggable={false}
      // The second copy exists only to make the loop seamless.
      aria-hidden={copy || undefined}
      tabIndex={copy ? -1 : undefined}
      aria-label={copy ? undefined : `${path.name} — ${path.subtitle}`}
      style={{ width }}
      className="group/card relative flex h-[168px] shrink-0 flex-col rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_14px_32px_-14px_rgba(76,29,149,0.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <div className="flex items-start justify-between">
        <LogoTile path={path} />
        <ArrowUpRight
          className="h-4 w-4 text-slate-300 transition duration-300 group-hover/card:-translate-y-0.5 group-hover/card:translate-x-0.5 group-hover/card:text-primary"
          aria-hidden="true"
        />
      </div>
      <h3 className="mt-auto text-[15px] font-semibold leading-snug tracking-tight text-foreground">{path.name}</h3>
      <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{path.subtitle}</p>
    </Link>
  );
}

/** A fixed-size tile so every logo, icon and image sits at the same visual weight. */
function LogoTile({ path }: { path: CarouselPath }) {
  const v = path.visual;
  return (
    <span
      className={cn(
        "flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl ring-1 transition-transform duration-300 group-hover/card:scale-105",
        path.tint,
      )}
    >
      {v.kind === "icon" && <v.icon className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
      {v.kind === "image" && (
        <img
          src={v.src}
          alt={v.alt}
          draggable={false}
          loading="lazy"
          className={v.fill ? "h-full w-full object-cover" : "h-8 w-8 object-contain"}
          style={v.zoom ? { transform: `scale(${v.zoom})` } : undefined}
        />
      )}
      {v.kind === "stack" && (
        <span className="grid grid-cols-2 gap-0.5 p-1">
          {v.logos.map((l, i) => (
            <img
              key={l.src}
              src={l.src}
              alt={l.alt}
              draggable={false}
              loading="lazy"
              className={cn("h-[17px] w-[17px] object-contain", i === 2 && "col-span-2 justify-self-center")}
            />
          ))}
        </span>
      )}
    </span>
  );
}
