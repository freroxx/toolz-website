/**
 * DashMotion: framer-motion port of the Android DashMotion tokens.
 * Compose dampingRatio zeta converts as damping = 2 * zeta * sqrt(stiffness * mass);
 * mass is normalized to 1. Spatial tokens overshoot (position/scale/rotation),
 * effects are critically damped or tweened (color/opacity never overshoot).
 */

export const DASH_MOTION = {
  spatial: { type: "spring", damping: 33, stiffness: 400, mass: 1 } as const,
  fast: { type: "spring", damping: 37, stiffness: 800, mass: 1 } as const,
  settled: { type: "spring", damping: 39, stiffness: 380, mass: 1 } as const,
  effects: { duration: 0.22, ease: [0.4, 0, 0.2, 1] } as const,
};

// Backwards-compatible aliases used across existing components
export const SPRING_BOUNCY = DASH_MOTION.fast;
export const SPRING_STANDARD = DASH_MOTION.settled;
export const SPRING_SLOW = DASH_MOTION.spatial;
/** App bouncyClick: zeta 0.55 at StiffnessMediumLow (400), not fastSpatial. */
export const PRESS_SPRING = { type: "spring", damping: 22, stiffness: 400, mass: 1 } as const;
export const ENTRANCE_SPRING = DASH_MOTION.spatial;
export const INDICATOR_SPRING = DASH_MOTION.spatial;
export const LAYOUT_SPRING = DASH_MOTION.spatial;
