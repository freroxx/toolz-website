import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface ExpressiveLoadingIndicatorProps {
  /** Overall size in px. Official default is 48dp, range 24dp to 240dp. */
  size?: number;
  /**
   * "default": primary morphing shape on a secondary-container circle.
   * "contained": on-primary-container shape on a primary-container circle,
   * for use over other content, such as pull-to-refresh.
   */
  variant?: "default" | "contained";
  className?: string;
  /**
   * Accessible label announced via role="status". Pass an empty string when
   * a parent already provides the status role and label.
   */
  label?: string;
}

// Seven-shape morph sequence in the spirit of the M3 shape library shapes
// used by the official loading indicator. Every frame uses the same
// two-axis border-radius form so frames interpolate cleanly. Only
// border-radius (paint) and rotate (transform) are animated; the box size
// never changes, so there is no layout work.
const MORPH_RADII = [
  "50% 50% 50% 50% / 50% 50% 50% 50%",
  "30% 30% 30% 30% / 30% 30% 30% 30%",
  "62% 38% 38% 62% / 40% 60% 40% 60%",
  "50% 50% 14% 14% / 72% 72% 14% 14%",
  "38% 62% 62% 38% / 62% 38% 62% 38%",
  "22% 78% 22% 78% / 78% 22% 78% 22%",
  "14% 14% 50% 50% / 14% 14% 50% 50%",
  "50% 50% 50% 50% / 50% 50% 50% 50%",
] as const;

const LOOP_SECONDS = 1.75;
const MORPH_TIMES = MORPH_RADII.map((_, i) => i / (MORPH_RADII.length - 1));

/**
 * M3 Expressive loading indicator: a looping morph between seven rounded
 * shapes, rotating as it morphs, over a circular container.
 * Spec (m3.material.io, loading indicator): overall size 48dp with a 38dp
 * shape container (79%), active color primary on secondary-container by
 * default, on-primary-container on primary-container when contained.
 * For short indeterminate waits only (about 200ms to 5s), centered in the
 * loading area. Reduced-motion users get a static shape instead.
 */
export function ExpressiveLoadingIndicator({
  size = 48,
  variant = "default",
  className,
  label = "Loading",
}: ExpressiveLoadingIndicatorProps) {
  const reduceMotion = useReducedMotion();
  const contained = variant === "contained";
  // Official size range is 24dp to 240dp; clamp so callers stay in spec.
  const clampedSize = Math.min(240, Math.max(24, size));
  const containerSize = Math.round(clampedSize * (38 / 48));

  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: clampedSize, height: clampedSize }}
      role={label ? "status" : undefined}
      aria-hidden={label ? undefined : true}
    >
      {/* Live-region text, not aria-label: naming a role=status region
          with aria-label is announced inconsistently. */}
      {label ? <span className="sr-only">{label}</span> : null}
      <div
        aria-hidden="true"
        className="absolute rounded-full"
        style={{
          width: containerSize,
          height: containerSize,
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          background: contained
            ? "hsl(var(--md-primary-container))"
            : "hsl(var(--md-secondary-container))",
        }}
      />
      {reduceMotion ? (
        <div
          aria-hidden="true"
          className="absolute"
          style={{
            width: containerSize,
            height: containerSize,
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%) rotate(12deg)",
            borderRadius: MORPH_RADII[3],
            background: contained
              ? "hsl(var(--md-on-primary-container))"
              : "hsl(var(--md-primary))",
          }}
        />
      ) : (
        <motion.div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center"
          animate={{ rotate: 360 }}
          transition={{ duration: LOOP_SECONDS, repeat: Infinity, ease: "linear" }}
        >
          <motion.div
            style={{
              width: containerSize,
              height: containerSize,
              background: contained
                ? "hsl(var(--md-on-primary-container))"
                : "hsl(var(--md-primary))",
            }}
            animate={{ borderRadius: [...MORPH_RADII] }}
            transition={{
              duration: LOOP_SECONDS,
              repeat: Infinity,
              ease: "easeInOut",
              times: MORPH_TIMES,
            }}
          />
        </motion.div>
      )}
    </div>
  );
}

export default ExpressiveLoadingIndicator;
