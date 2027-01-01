import { type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FadingEdgeScroll } from "./ExpressiveOverlays";

/**
 * Port of toolz/ui/components/ExpressiveLayouts.kt:
 * - ExpressiveCarousel (horizontal snap multi-browse with scroll-aware fade edges)
 * - ExpressiveListDetailPaneScaffold
 * - ExpressiveSupportingPaneScaffold
 */

export function ExpressiveCarousel({
  children,
  ariaLabel = "Carousel",
  className,
  trackClassName,
}: {
  children: ReactNode;
  ariaLabel?: string;
  className?: string;
  trackClassName?: string;
}) {
  return (
    <FadingEdgeScroll
      axis="x"
      edgeSize={22}
      role="region"
      ariaLabel={ariaLabel}
      tabIndex={0}
      className={cn("snap-x snap-mandatory scroll-px-4 overscroll-x-contain pb-2", className)}
    >
      <div className={cn("flex gap-4", trackClassName)}>{children}</div>
    </FadingEdgeScroll>
  );
}

export function ExpressiveListDetailPaneScaffold({
  navPane,
  listPane,
  detailPane,
  className,
}: {
  navPane?: ReactNode;
  listPane: ReactNode;
  detailPane?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid items-start gap-6 sm:gap-8 lg:gap-6",
        navPane
          ? "lg:grid-cols-[208px_minmax(0,1fr)_320px] xl:grid-cols-[232px_minmax(0,1fr)_352px]"
          : "lg:grid-cols-[minmax(0,1fr)_340px]",
        className,
      )}
    >
      {navPane}
      <div className="min-w-0">{listPane}</div>
      {detailPane}
    </div>
  );
}

export function ExpressiveSupportingPaneScaffold({
  mainPane,
  supportingPane,
  className,
}: {
  mainPane: ReactNode;
  supportingPane?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-10",
        supportingPane && "lg:grid-cols-[minmax(0,1fr)_250px]",
        className,
      )}
    >
      <div className="min-w-0">{mainPane}</div>
      {supportingPane}
    </div>
  );
}
