import { createContext, useContext, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useToolzReducedMotion } from "./motion";

/**
 * Port of toolz/ui/liquidglass/LiquidGlassTheme.kt + MaterialGlassSurface.kt.
 *
 * Web adaptation honors antislop R-10 (backdrop-filter blur dose cap):
 * - "inline" / "compact" / "elevated" use zero-blur Fresnel rim + bevel + sheen
 *   matching Android's inline AGSL philosophy with fast GPU performance.
 * - "floating" applies backdrop-filter blur and is reserved strictly for at most
 *   1-2 pinned floating chrome elements (e.g., StickyDownloadBar).
 */

export type GlassVariant = "none" | "inline" | "compact" | "elevated" | "floating";

export interface ToolzGlassContextValue {
  enabled: boolean;
  performanceMode: boolean;
}

const ToolzGlassContext = createContext<ToolzGlassContextValue>({
  enabled: true,
  performanceMode: false,
});

export function ToolzGlassProvider({
  enabled = true,
  performanceMode = false,
  children,
}: {
  enabled?: boolean;
  performanceMode?: boolean;
  children: ReactNode;
}) {
  return (
    <ToolzGlassContext.Provider value={{ enabled, performanceMode }}>
      <div data-glass-mode={enabled && !performanceMode ? "on" : "off"} className="contents">
        {children}
      </div>
    </ToolzGlassContext.Provider>
  );
}

export function useToolzGlass() {
  const ctx = useContext(ToolzGlassContext);
  const reduced = useToolzReducedMotion();
  return {
    enabled: ctx.enabled && !ctx.performanceMode,
    performanceMode: ctx.performanceMode,
    reducedMotion: reduced,
  };
}

/**
 * Maps a glass variant to its tokenised class name.
 */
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

/**
 * Computes a tint CSS expression mirroring Android glassSurfaceTint().
 */
export function glassSurfaceTint(
  baseColorVar: string,
  percent = 80,
): string {
  const clamped = Math.min(100, Math.max(10, Math.round(percent)));
  return `color-mix(in srgb, ${baseColorVar} ${clamped}%, transparent)`;
}

export interface LiquidGlassDialogContainerProps {
  children: ReactNode;
  className?: string;
}

export function LiquidGlassDialogContainer({
  children,
  className,
}: LiquidGlassDialogContainerProps) {
  const { enabled } = useToolzGlass();
  return (
    <div
      className={cn(
        "rounded-[28px] text-on-surface",
        enabled
          ? "toolz-glass-elevated"
          : "border border-outline-variant/50 bg-surface-container-high shadow-lg",
        className,
      )}
    >
      {children}
    </div>
  );
}
