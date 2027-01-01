import { type ReactNode } from "react";
import { AnimatePresence, m } from "framer-motion";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveLoadingIndicator } from "@/components/expressive/ExpressiveLoadingIndicator";
import { useToolzReducedMotion } from "./motion";

/**
 * Port of toolz/ui/components/ExpressiveProgress.kt +
 * ExpressiveCatalogComponents.kt progress indicators +
 * FitnessExpressiveComponents.kt FluidWavyProgressIndicator.
 */

export { ExpressiveLoadingIndicator };

export interface ExpressiveContainedLoadingIndicatorProps {
  size?: number;
  label?: string;
  className?: string;
}

export function ExpressiveContainedLoadingIndicator({
  size = 48,
  label = "Loading",
  className,
}: ExpressiveContainedLoadingIndicatorProps) {
  return (
    <ExpressiveLoadingIndicator
      size={size}
      variant="contained"
      label={label}
      className={className}
    />
  );
}

/** Port of ExpressiveLoadingWheel (12 rotating spokes). */
export function ExpressiveLoadingWheel({
  size = 40,
  label = "Loading",
  className,
}: {
  size?: number;
  label?: string;
  className?: string;
}) {
  const reduced = useToolzReducedMotion();
  return (
    <div
      role={label ? "status" : undefined}
      aria-hidden={label ? undefined : true}
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
    >
      {label && <span className="sr-only">{label}</span>}
      <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
        {Array.from({ length: 12 }).map((_, i) => (
          <line
            key={i}
            x1="24"
            y1="6"
            x2="24"
            y2="13"
            stroke="hsl(var(--md-primary))"
            strokeWidth="3.5"
            strokeLinecap="round"
            transform={`rotate(${i * 30} 24 24)`}
            style={
              reduced
                ? { opacity: 0.2 + (i / 12) * 0.8 }
                : {
                    animation: "toolz-wheel-fade 1.2s linear infinite",
                    animationDelay: `${-(1.2 / 12) * (12 - i)}s`,
                  }
            }
          />
        ))}
      </svg>
    </div>
  );
}

/** Port of ExpressiveTypingDots. */
export function ExpressiveTypingDots({
  label = "Loading",
  className,
}: {
  label?: string;
  className?: string;
}) {
  const reduced = useToolzReducedMotion();
  return (
    <div
      role={label ? "status" : undefined}
      className={cn("inline-flex items-center gap-1.5 py-2", className)}
    >
      {label && <span className="sr-only">{label}</span>}
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-primary"
          style={
            reduced
              ? { opacity: 0.7 }
              : {
                  animation: "toolz-wheel-fade 0.9s ease-in-out infinite alternate",
                  animationDelay: `${i * 0.16}s`,
                }
          }
        />
      ))}
    </div>
  );
}

export interface WavyLinearProgressProps {
  /** 0..100 when determinate; omit for indeterminate. */
  progress?: number;
  className?: string;
  ariaLabel?: string;
  height?: number;
}

/** Port of ToolzWavyLinearProgressIndicator / FluidWavyProgressIndicator. */
export function ToolzWavyLinearProgressIndicator({
  progress,
  className,
  ariaLabel = "Progress",
  height = 8,
}: WavyLinearProgressProps) {
  const reduced = useToolzReducedMotion();
  const clamped = progress !== undefined ? Math.min(100, Math.max(0, progress)) : undefined;

  if (clamped === undefined) {
    return (
      <div
        role="progressbar"
        aria-label={ariaLabel}
        className={cn("relative w-full overflow-hidden rounded-full bg-surface-container-highest", className)}
        style={{ height }}
      >
        <div
          className={cn(
            "h-full w-2/5 rounded-full bg-primary",
            !reduced && "animate-pulse",
          )}
        />
      </div>
    );
  }

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn("relative w-full overflow-hidden rounded-full bg-surface-container-highest", className)}
      style={{ height }}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export interface WavyCircularProgressProps {
  /** 0..100 determinate progress. */
  progress: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
  ariaLabel?: string;
}

/** Port of ToolzWavyCircularProgressIndicator / ExpressiveThickWavyCircularProgressIndicator. */
export function ExpressiveThickWavyCircularProgressIndicator({
  progress,
  size = 52,
  strokeWidth = 6,
  className,
  ariaLabel = "Progress",
}: WavyCircularProgressProps) {
  const clamped = Math.min(100, Math.max(0, progress));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      className={cn("shrink-0 -rotate-90", className)}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="hsl(var(--md-surface-container-highest))"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="hsl(var(--md-primary))"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        className="transition-[stroke-dashoffset] duration-300 ease-out motion-reduce:transition-none"
      />
    </svg>
  );
}

export type StatusPillTone = "primary" | "secondary" | "tertiary" | "error" | "neutral";

export interface MorphingStatusPillProps {
  text: ReactNode;
  icon?: string;
  tone?: StatusPillTone;
  filled?: boolean;
  className?: string;
  keyValue?: string;
}

const PILL_TONES: Record<StatusPillTone, { tonal: string; filled: string }> = {
  primary: {
    tonal: "bg-primary-container/80 text-on-primary-container border-outline-variant/25",
    filled: "bg-primary text-on-primary border-transparent",
  },
  secondary: {
    tonal: "bg-secondary-container/85 text-on-secondary-container border-outline-variant/25",
    filled: "bg-secondary text-on-secondary border-transparent",
  },
  tertiary: {
    tonal: "bg-tertiary-container/80 text-on-tertiary-container border-outline-variant/25",
    filled: "bg-tertiary text-on-tertiary border-transparent",
  },
  error: {
    tonal: "bg-error-container text-on-error-container border-transparent",
    filled: "bg-[hsl(var(--md-error))] text-on-error border-transparent",
  },
  neutral: {
    tonal: "bg-surface-container-high text-on-surface-variant border-outline-variant/35",
    filled: "bg-on-surface text-surface border-transparent",
  },
};

/**
 * Port of MorphingStatusPill / ExpressiveStatePill (ExpressiveProgress.kt).
 * Uses sentence/title case (no shouty uppercase tracking).
 */
export function MorphingStatusPill({
  text,
  icon,
  tone = "neutral",
  filled = false,
  className,
  keyValue,
}: MorphingStatusPillProps) {
  const reduced = useToolzReducedMotion();
  const toneClass = filled ? PILL_TONES[tone].filled : PILL_TONES[tone].tonal;

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold leading-tight transition-colors duration-200",
        toneClass,
        className,
      )}
    >
      {reduced || !keyValue ? (
        <>
          {icon && <Symbol name={icon} size={14} filled={filled} />}
          <span>{text}</span>
        </>
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <m.span
            key={keyValue}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="inline-flex items-center gap-1.5"
          >
            {icon && <Symbol name={icon} size={14} filled={filled} />}
            <span>{text}</span>
          </m.span>
        </AnimatePresence>
      )}
    </span>
  );
}

export const ExpressiveStatePill = MorphingStatusPill;
