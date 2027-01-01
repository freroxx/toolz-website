import { createContext, useContext } from "react";
import { useToolzReducedMotion } from "./motion";

/**
 * Shared glass theme context & helpers (split out of glass.tsx for Vite HMR).
 */

export type GlassVariant = "none" | "inline" | "compact" | "elevated" | "floating";

export interface ToolzGlassContextValue {
  enabled: boolean;
  performanceMode: boolean;
}

export const ToolzGlassContext = createContext<ToolzGlassContextValue>({
  enabled: true,
  performanceMode: false,
});

export function useToolzGlass() {
  const ctx = useContext(ToolzGlassContext);
  const reduced = useToolzReducedMotion();
  return {
    enabled: ctx.enabled && !ctx.performanceMode,
    performanceMode: ctx.performanceMode,
    reducedMotion: reduced,
  };
}

/** Maps a glass variant to its tokenised class name. */
export function glassSurfaceClass(variant: GlassVariant, active = true): string {
  if (!active || variant === "none") return "";
  switch (variant) {
    case "compact":
      return "toolz-glass-compact";
    case "elevated":
      return "toolz-glass-elevated";
    case "floating":
      return "toolz-glass-floating";
    case "inline":
    default:
      return "toolz-glass";
  }
}

/** Computes a tint CSS expression mirroring Android glassSurfaceTint(). */
export function glassSurfaceTint(baseColorVar: string, percent = 80): string {
  const clamped = Math.min(100, Math.max(10, Math.round(percent)));
  return `color-mix(in srgb, ${baseColorVar} ${clamped}%, transparent)`;
}
