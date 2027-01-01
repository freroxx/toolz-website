import { type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ExpressiveCard } from "./ExpressiveCard";

/**
 * Port of toolz/ui/components/ExpressiveBars.kt + ExpressiveCatalogComponents.kt bars:
 * - ExpressiveTopAppBar (always surface-matched on scroll, hairline divider only)
 * - ToolzHorizontalFloatingToolbar
 * - ToolzVerticalFloatingToolbar
 * - ExpressiveFlexibleBottomAppBar
 * - ExpressiveBottomAppBarWithFab
 */

export interface ExpressiveTopAppBarProps {
  children: ReactNode;
  scrolled?: boolean;
  className?: string;
}

export function ExpressiveTopAppBar({
  children,
  scrolled = false,
  className,
}: ExpressiveTopAppBarProps) {
  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-[border-color] duration-200",
        "bg-[hsl(var(--md-surface))]",
        className,
      )}
      style={{
        borderBottom: scrolled
          ? "1px solid hsl(var(--md-outline-variant) / 0.45)"
          : "1px solid transparent",
      }}
    >
      {children}
    </header>
  );
}

export interface ToolzFloatingToolbarBarProps {
  children: ReactNode;
  orientation?: "horizontal" | "vertical";
  floatingGlass?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function ToolzHorizontalFloatingToolbar({
  children,
  floatingGlass = true,
  className,
  ariaLabel,
}: Omit<ToolzFloatingToolbarBarProps, "orientation">) {
  return (
    <div
      role={ariaLabel ? "toolbar" : undefined}
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[32px] p-1.5",
        floatingGlass ? "toolz-glass-floating" : "toolz-glass",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ToolzVerticalFloatingToolbar({
  children,
  floatingGlass = false,
  className,
  ariaLabel,
}: Omit<ToolzFloatingToolbarBarProps, "orientation">) {
  return (
    <div
      role={ariaLabel ? "toolbar" : undefined}
      aria-orientation="vertical"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex flex-col items-center gap-1.5 rounded-[32px] p-1.5",
        floatingGlass ? "toolz-glass-floating" : "toolz-glass",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ExpressiveFlexibleBottomAppBar({
  children,
  fab,
  className,
}: {
  children: ReactNode;
  fab?: ReactNode;
  className?: string;
}) {
  return (
    <ExpressiveCard
      floatingGlass
      shape="extraLarge"
      className={cn(
        "flex items-center justify-between gap-3 rounded-b-none rounded-t-[28px] px-4 py-3",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      {fab && <div className="shrink-0">{fab}</div>}
    </ExpressiveCard>
  );
}

export const ExpressiveBottomAppBarWithFab = ExpressiveFlexibleBottomAppBar;
