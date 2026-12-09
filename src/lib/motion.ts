/**
 * DashMotion: framer-motion port of the Android DashMotion tokens.
 * Compose dampingRatio zeta converts as damping = 2 * zeta * sqrt(stiffness * mass);
 * mass is normalized to 1. Spatial tokens overshoot (position/scale/rotation),
 * effects are critically damped or tweened (color/opacity never overshoot).
 *
 * Values audited against the official M3 motion physics tokens
 * (md.sys.motion.spring, expressive scheme, retrieved from m3.material.io):
 * fast spatial zeta 0.6 / stiffness 800, default spatial zeta 0.8 / 380,
 * slow spatial zeta 0.8 / 200; effects zeta 1.0 at stiffness
 * 3800 (fast), 1600 (default), 800 (slow). Converted damping values are
 * rounded to integers for framer-motion.
 */

export const DASH_MOTION = {
  // Default spatial (md.sys.motion.spring.default.spatial, expressive):
  // zeta 0.8 at stiffness 380, damping = 2 * 0.8 * sqrt(380) = 31.
  spatial: { type: "spring", damping: 31, stiffness: 380, mass: 1 } as const,
  // Fast spatial (md.sys.motion.spring.fast.spatial, expressive):
  // zeta 0.6 at stiffness 800, damping = 2 * 0.6 * sqrt(800) = 34.
  fast: { type: "spring", damping: 34, stiffness: 800, mass: 1 } as const,
  // Slow spatial (md.sys.motion.spring.slow.spatial, expressive):
  // zeta 0.8 at stiffness 200, damping = 2 * 0.8 * sqrt(200) = 23.
  slowSpatial: { type: "spring", damping: 23, stiffness: 200, mass: 1 } as const,
  // App-specific no-overshoot spatial variant at default stiffness.
  // The official scheme has no critically damped spatial token, so this
  // zeta 1.0 / 380 value is kept as the site's settled entrance spring.
  settled: { type: "spring", damping: 39, stiffness: 380, mass: 1 } as const,
  // Default effects as a tween matching the official web conversion curve
  // for expressive default effects (200ms, cubic-bezier(0.34, 0.80, 0.34, 1)).
  // The tween shape is kept for existing consumers; use the effects springs
  // below where a spring transition is preferred.
  effects: { duration: 0.2, ease: [0.34, 0.8, 0.34, 1] } as const,
  // Effects springs (md.sys.motion.spring.*.effects, expressive): zeta 1.0,
  // so color and opacity never overshoot. damping = 2 * sqrt(stiffness).
  fastEffects: { type: "spring", damping: 123, stiffness: 3800, mass: 1 } as const,
  defaultEffects: { type: "spring", damping: 80, stiffness: 1600, mass: 1 } as const,
  slowEffects: { type: "spring", damping: 57, stiffness: 800, mass: 1 } as const,
};

/** Official web conversion curves for the expressive spring tokens.
 * Use these for CSS transitions and non-interruptible animations where a
 * framer-motion spring cannot be used. Spatial curves overshoot with a
 * y2 above-the-line control point still ending at 1; effects curves never
 * exceed the target value. */
export const EXPRESSIVE_CURVES = {
  fastSpatial: { duration: 0.35, ease: [0.42, 1.67, 0.21, 0.9] } as const,
  defaultSpatial: { duration: 0.5, ease: [0.38, 1.21, 0.22, 1] } as const,
  slowSpatial: { duration: 0.65, ease: [0.39, 1.29, 0.35, 0.98] } as const,
  fastEffects: { duration: 0.15, ease: [0.31, 0.94, 0.34, 1] } as const,
  defaultEffects: { duration: 0.2, ease: [0.34, 0.8, 0.34, 1] } as const,
  slowEffects: { duration: 0.3, ease: [0.34, 0.88, 0.34, 1] } as const,
} as const;

// Backwards-compatible aliases used across existing components
export const SPRING_BOUNCY = DASH_MOTION.fast;
export const SPRING_STANDARD = DASH_MOTION.settled;
export const SPRING_SLOW = DASH_MOTION.spatial;
/** App bouncyClick scale tap: zeta 0.55 at StiffnessMediumLow (400).
 * Distinct from the official button shape-morph spring, which is fast
 * spatial (md.comp.button.pressed.container.corner-size aliases
 * md.sys.motion.spring.fast.spatial); CSS handles that morph with the
 * 350ms fast-spatial curve in index.css. */
export const PRESS_SPRING = { type: "spring", damping: 22, stiffness: 400, mass: 1 } as const;
export const ENTRANCE_SPRING = DASH_MOTION.spatial;
export const INDICATOR_SPRING = DASH_MOTION.spatial;
export const LAYOUT_SPRING = DASH_MOTION.spatial;
