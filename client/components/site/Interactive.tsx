import { useEffect, useState, type ReactNode, type PointerEvent } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "framer-motion";

/** True on devices with a fine pointer (mouse/trackpad) — hover effects are skipped on touch. */
export function useFinePointer() {
  const [fine, setFine] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setFine(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return fine;
}

/**
 * Pointer position over an element as springs in the range -0.5…0.5.
 * Returns handlers to spread on the element. Stays at 0 for touch / reduced motion.
 */
export function usePointerSprings(stiffness = 140, damping = 18) {
  const reduce = useReducedMotion();
  const fine = useFinePointer();
  const enabled = fine && !reduce;
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness, damping });
  const sy = useSpring(y, { stiffness, damping });

  const handlers = enabled
    ? {
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          x.set((e.clientX - r.left) / r.width - 0.5);
          y.set((e.clientY - r.top) / r.height - 0.5);
        },
        onPointerLeave: () => {
          x.set(0);
          y.set(0);
        },
      }
    : {};

  return { x: sx, y: sy, handlers, enabled };
}

/** Maps pointer springs to a gentle 3D tilt (degrees). */
export function useTilt(px: MotionValue<number>, py: MotionValue<number>, max = 6) {
  const rotateY = useTransform(px, [-0.5, 0.5], [-max, max]);
  const rotateX = useTransform(py, [-0.5, 0.5], [max, -max]);
  return { rotateX, rotateY };
}

/** Wraps a CTA so it leans slightly toward the cursor. */
export function Magnetic({ children, strength = 10, className }: { children: ReactNode; strength?: number; className?: string }) {
  const { x, y, handlers } = usePointerSprings(220, 16);
  const tx = useTransform(x, (v) => v * strength * 2);
  const ty = useTransform(y, (v) => v * strength * 2);
  return (
    <motion.div {...handlers} style={{ x: tx, y: ty }} className={className}>
      {children}
    </motion.div>
  );
}
