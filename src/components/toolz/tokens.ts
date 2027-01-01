/**
 * Design token constants mirrored from Toolz Android:
 * - ui/theme/Theme.kt (ToolzExpressiveShapes)
 * - ui/components/ExpressiveShapes.kt
 * - ui/liquidglass/engine/GlassAppearance.kt
 */

export const EXPRESSIVE_SHAPES = {
  extraSmall: "var(--toolz-shape-xs)",
  small: "var(--toolz-shape-sm)",
  medium: "var(--toolz-shape-md)",
  large: "var(--toolz-shape-lg)",
  extraLarge: "var(--toolz-shape-xl)",
  largeIncreased: "var(--toolz-shape-lg-inc)",
  extraLargeIncreased: "var(--toolz-shape-xl-inc)",
  extraExtraLarge: "var(--toolz-shape-xxl)",
  bouncy: "var(--toolz-shape-bouncy)",
  squircle: "var(--toolz-shape-squircle)",
  full: "var(--toolz-shape-full)",
  star: "var(--toolz-shape-star)",
  pebble: "var(--toolz-shape-pebble)",
  diamond: "var(--toolz-shape-diamond)",
  oval: "var(--toolz-shape-oval)",
} as const;

export type ExpressiveShapeKey = keyof typeof EXPRESSIVE_SHAPES;

export interface GlassAppearance {
  bevelPx: number;
  extrusionPx: number;
  strength: number;
  aberration: number;
  blurPx: number;
  lightAngleDeg: number;
  rimStrength: number;
}

export const DEFAULT_GLASS_APPEARANCE: GlassAppearance = {
  bevelPx: 20,
  extrusionPx: 6,
  strength: 100,
  aberration: 32,
  blurPx: 2,
  lightAngleDeg: 135,
  rimStrength: 1,
};

interface SizedAnchor {
  height: number;
  bevel: number;
  extrusion: number;
  strengthScale: number;
  aberrationScale: number;
}

const SIZED_ANCHORS: readonly SizedAnchor[] = [
  { height: 24, bevel: 5, extrusion: 2.0, strengthScale: 0.34, aberrationScale: 0.25 },
  { height: 32, bevel: 6, extrusion: 2.5, strengthScale: 0.45, aberrationScale: 0.35 },
  { height: 40, bevel: 8, extrusion: 3.0, strengthScale: 0.58, aberrationScale: 0.45 },
  { height: 56, bevel: 12, extrusion: 4.0, strengthScale: 0.80, aberrationScale: 0.65 },
  { height: 96, bevel: 20, extrusion: 6.0, strengthScale: 1.00, aberrationScale: 1.00 },
];

/** Port of GlassAppearance.sizedFor(height: Dp). */
export function sizedGlassAppearance(
  heightPx: number,
  base: GlassAppearance = DEFAULT_GLASS_APPEARANCE,
): GlassAppearance {
  const first = SIZED_ANCHORS[0];
  const last = SIZED_ANCHORS[SIZED_ANCHORS.length - 1];
  if (heightPx <= first.height) {
    return {
      ...base,
      bevelPx: first.bevel,
      extrusionPx: first.extrusion,
      strength: base.strength * first.strengthScale,
      aberration: base.aberration * first.aberrationScale,
    };
  }
  if (heightPx >= last.height) {
    return {
      ...base,
      bevelPx: last.bevel,
      extrusionPx: last.extrusion,
    };
  }
  for (let i = 0; i < SIZED_ANCHORS.length - 1; i++) {
    const lo = SIZED_ANCHORS[i];
    const hi = SIZED_ANCHORS[i + 1];
    if (heightPx <= hi.height) {
      const t = Math.min(1, Math.max(0, (heightPx - lo.height) / (hi.height - lo.height)));
      return {
        ...base,
        bevelPx: lo.bevel + (hi.bevel - lo.bevel) * t,
        extrusionPx: lo.extrusion + (hi.extrusion - lo.extrusion) * t,
        strength: base.strength * (lo.strengthScale + (hi.strengthScale - lo.strengthScale) * t),
        aberration: base.aberration * (lo.aberrationScale + (hi.aberrationScale - lo.aberrationScale) * t),
      };
    }
  }
  return base;
}

/** Shared focus ring matching Android bouncyClick focus border + WCAG AA. */
export const TOOLZ_FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))]";
