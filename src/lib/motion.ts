/**
 * DashMotion — M3 Expressive spring & tween presets matching the Android app.
 */

export const DASH_MOTION = {
  spatial: { type: "spring", damping: 24, stiffness: 280, mass: 0.9 } as const,
  fast: { type: "spring", damping: 20, stiffness: 650, mass: 0.65 } as const,
  settled: { type: "spring", damping: 32, stiffness: 380, mass: 1.0 } as const,
  effects: { duration: 0.22, ease: [0.4, 0, 0.2, 1] } as const,
};

// Backwards-compatible aliases used across existing components
export const SPRING_BOUNCY = DASH_MOTION.fast;
export const SPRING_STANDARD = DASH_MOTION.settled;
export const SPRING_SLOW = DASH_MOTION.spatial;
export const PRESS_SPRING = DASH_MOTION.fast;
export const ENTRANCE_SPRING = DASH_MOTION.spatial;
export const INDICATOR_SPRING = { type: "spring", stiffness: 500, damping: 32 } as const;
export const LAYOUT_SPRING = DASH_MOTION.spatial;
