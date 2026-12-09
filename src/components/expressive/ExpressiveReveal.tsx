import type { ReactNode } from "react";
import { m } from "framer-motion";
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
 * visibility when IntersectionObserver is unavailable (SSR, jsdom, crawlers).
 */
export function ExpressiveReveal({
  children,
  className,
  delay = 0,
}: ExpressiveRevealProps) {
  if (!hasIntersectionObserver) {
    return <div className={className}>{children}</div>;
  }

  return (
    <m.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ ...DASH_MOTION.spatial, delay }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export default ExpressiveReveal;
