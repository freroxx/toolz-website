import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ToolzGlassContext, useToolzGlass } from "./glass-utils";

/**
 * Port of toolz/ui/liquidglass/LiquidGlassTheme.kt + MaterialGlassSurface.kt.
 *
 * Web adaptation honors antislop R-10 (backdrop-filter blur dose cap):
 * - "inline" / "compact" / "elevated" use zero-blur Fresnel rim + bevel + sheen
 *   matching Android's inline AGSL philosophy with fast GPU performance.
 * - "floating" applies backdrop-filter blur and is reserved strictly for at most
 *   1-2 pinned floating chrome elements (e.g., StickyDownloadBar).
 */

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
