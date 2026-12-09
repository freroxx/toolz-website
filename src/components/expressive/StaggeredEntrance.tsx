import { motion } from "framer-motion";
import { ReactNode } from "react";

interface Props {
  index: number;
  children: ReactNode;
  className?: string;
}

// Per-channel port of ExpressiveAnimations.kt: fade critically damped,
// slide/scale LowBouncy (zeta 0.8) at MediumLow / Low stiffness.
const FADE_SPRING = { type: "spring", damping: 40, stiffness: 400, mass: 1 } as const;
const SLIDE_SPRING = { type: "spring", damping: 32, stiffness: 400, mass: 1 } as const;
const SCALE_SPRING = { type: "spring", damping: 23, stiffness: 200, mass: 1 } as const;

/**
 * Port of ExpressiveAnimations.kt staggered entrance.
 * Wrap each item in its own StaggeredEntrance with a sequential index.
 * Delay is capped so long lists do not lag behind the scroll position.
 */
export function StaggeredEntrance({ index, children, className }: Props) {
  const delay = 0.05 + Math.min(Math.max(index, 0), 8) * 0.05;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 32, scale: 0.92 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        opacity: { ...FADE_SPRING, delay },
        y: { ...SLIDE_SPRING, delay },
        scale: { ...SCALE_SPRING, delay },
      }}
    >
      {children}
    </motion.div>
  );
}
