import type { ReactNode } from "react";
import { m, useReducedMotion } from "framer-motion";
import { DASH_MOTION } from "@/lib/motion";

interface ExpressiveRevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
}

const hasIntersectionObserver =
  typeof window !== "undefined" && typeof window.IntersectionObserver === "function";

/**
 * Scroll-triggered M3 Expressive entrance that degrades safely to immediate
 * visibility when IntersectionObserver is unavailable (SSR, jsdom, crawlers)
 * or when the user prefers reduced motion (no slide or scale, per M3
 * transition guidance). Spatial channels (y, scale) use the spatial spring;
 * opacity uses the effects tween so it never overshoots.
 */
export function ExpressiveReveal({
  children,
  className,
  delay = 0,
}: ExpressiveRevealProps) {
  const reduceMotion = useReducedMotion();
  if (!hasIntersectionObserver || reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <m.div
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.12, margin: "0px 0px 8% 0px" }}
      transition={{
        y: { ...DASH_MOTION.spatial, delay },
        scale: { ...DASH_MOTION.spatial, delay },
        opacity: { ...DASH_MOTION.effects, delay },
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export default ExpressiveReveal;
