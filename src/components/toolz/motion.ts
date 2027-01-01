/**
 * Motion helpers porting Toolz Android's BouncyClick.kt, ExpressiveShapes.kt
 * press morphing, and reduced-motion/performance guards.
 */

import { useReducedMotion } from "framer-motion";
import {
  DASH_MOTION,
  ENTRANCE_SPRING,
  EXPRESSIVE_CURVES,
  INDICATOR_SPRING,
  LAYOUT_SPRING,
  PRESS_SPRING,
  SPRING_BOUNCY,
  SPRING_SLOW,
  SPRING_STANDARD,
} from "@/lib/motion";

export {
  DASH_MOTION,
  ENTRANCE_SPRING,
  EXPRESSIVE_CURVES,
  INDICATOR_SPRING,
  LAYOUT_SPRING,
  PRESS_SPRING,
  SPRING_BOUNCY,
  SPRING_SLOW,
  SPRING_STANDARD,
};

/** Hook returning true when animations should simplify or stop. */
export function useToolzReducedMotion(): boolean {
  return Boolean(useReducedMotion());
}

/**
 * Returns framer-motion press props mimicking Modifier.bouncyClick().
 * Returns undefined props when disabled or under prefers-reduced-motion.
 */
export function useBouncyPress(enabled = true, scaleDown = 0.95) {
  const reduced = useToolzReducedMotion();
  if (!enabled || reduced) {
    return {
      whileTap: undefined,
      transition: undefined,
    };
  }
  return {
    whileTap: { scale: scaleDown },
    transition: PRESS_SPRING,
  };
}
