import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { m } from "framer-motion";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveCard } from "./ExpressiveCard";
import { ToolzExpressiveButton } from "./ExpressiveButtons";
import { ExpressiveContainedLoadingIndicator } from "./ExpressiveProgress";
import { DASH_MOTION, useToolzReducedMotion } from "./motion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Port of:
 * - ExpressiveStateSurface (ExpressiveExtras.kt)
 * - StaggeredEntrance (ExpressiveAnimations.kt)
 * - fadingEdges / horizontalFadingEdges (FadingEdge.kt)
 * - AutoMarqueeText (AutoMarqueeText.kt)
 * - expressivePillBorder (UniversalPillChrome.kt)
 * - ExpressiveAlertDialog (ExpressiveUnifiedComponents.kt)
 */

export interface ExpressiveStateSurfaceProps {
  title: string;
  description: ReactNode;
  icon?: string;
  isLoading?: boolean;
  isError?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  secondaryAction?: ReactNode;
  className?: string;
}

export function ExpressiveStateSurface({
  title,
  description,
  icon,
  isLoading = false,
  isError = false,
  actionLabel,
  onAction,
  secondaryAction,
  className,
}: ExpressiveStateSurfaceProps) {
  return (
    <ExpressiveCard
      compactGlass={!isError}
      glass={isError ? "none" : "compact"}
      shape="large"
      role={isError ? "alert" : "status"}
      className={cn(
        "flex flex-col items-center gap-3 px-6 py-10 text-center sm:px-8 sm:py-12",
        isError && "border-transparent bg-error-container/55 text-on-error-container",
        className,
      )}
    >
      {isLoading ? (
        <ExpressiveContainedLoadingIndicator size={44} label="" />
      ) : icon ? (
        <span
          aria-hidden="true"
          className={cn(
            "grid h-12 w-12 place-items-center rounded-full",
            isError
              ? "bg-error-container text-on-error-container"
              : "bg-secondary-container text-on-secondary-container",
          )}
        >
          <Symbol name={icon} size={24} />
        </span>
      ) : null}

      <h3 className="m3-title-medium m3-title-medium-emphasized text-balance">{title}</h3>
      <p
        className={cn(
          "max-w-md text-pretty text-sm leading-relaxed",
          isError ? "opacity-90" : "text-on-surface-variant",
        )}
      >
        {description}
      </p>

      {!isLoading && (actionLabel && onAction || secondaryAction) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
          {actionLabel && onAction && (
            <ToolzExpressiveButton size="sm" onClick={onAction}>
              {actionLabel}
            </ToolzExpressiveButton>
          )}
          {secondaryAction}
        </div>
      )}
    </ExpressiveCard>
  );
}

const hasIO = typeof window !== "undefined" && typeof window.IntersectionObserver === "function";

/** Port of StaggeredEntrance (ExpressiveAnimations.kt). */
export function StaggeredEntrance({
  index = 0,
  delayMs,
  children,
  className,
}: {
  index?: number;
  delayMs?: number;
  children: ReactNode;
  className?: string;
}) {
  const reduced = useToolzReducedMotion();
  if (reduced || !hasIO) {
    return <div className={className}>{children}</div>;
  }
  const delay = (delayMs ?? Math.min(index * 45, 220)) / 1000;
  return (
    <m.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{
        y: { ...DASH_MOTION.spatial, delay },
        opacity: { ...DASH_MOTION.effects, delay },
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export interface FadingEdgeScrollProps {
  axis?: "x" | "y";
  edgeSize?: number;
  children: ReactNode;
  className?: string;
  role?: string;
  ariaLabel?: string;
  tabIndex?: number;
}

/**
 * Scroll-aware multi-stop fading edges (port of FadingEdge.kt).
 * Each edge fades in only when there is overflow content in that direction.
 */
export function FadingEdgeScroll({
  axis = "x",
  edgeSize = 20,
  children,
  className,
  role,
  ariaLabel,
  tabIndex,
}: FadingEdgeScrollProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (axis === "x") {
      setEdges({
        start: el.scrollLeft > 2,
        end: el.scrollLeft + el.clientWidth < el.scrollWidth - 2,
      });
    } else {
      setEdges({
        start: el.scrollTop > 2,
        end: el.scrollTop + el.clientHeight < el.scrollHeight - 2,
      });
    }
  }, [axis]);

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    el.addEventListener("scroll", update, { passive: true });
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      ro?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [update]);

  const maskVars =
    axis === "x"
      ? ({
          "--fade-left": edges.start ? `${edgeSize}px` : "0px",
          "--fade-right": edges.end ? `${edgeSize}px` : "0px",
        } as React.CSSProperties)
      : ({
          "--fade-top": edges.start ? `${edgeSize}px` : "0px",
          "--fade-bottom": edges.end ? `${edgeSize}px` : "0px",
        } as React.CSSProperties);

  return (
    <div
      ref={ref}
      role={role}
      aria-label={ariaLabel}
      tabIndex={tabIndex}
      style={maskVars}
      className={cn(
        axis === "x"
          ? "toolz-fade-x overflow-x-auto overflow-y-hidden scrollbar-none"
          : "toolz-fade-y overflow-y-auto overflow-x-hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Port of AutoMarqueeText.kt: static when short or under reduced motion. */
export function AutoMarqueeText({
  text,
  threshold = 22,
  className,
}: {
  text: string;
  threshold?: number;
  className?: string;
}) {
  const reduced = useToolzReducedMotion();
  const trimmed = text.trim();
  const shouldMarquee = !reduced && trimmed.length > threshold;

  if (!shouldMarquee) {
    return <span className={cn("block truncate", className)}>{trimmed}</span>;
  }

  return (
    <span
      className={cn("toolz-marquee-wrap fade-edge-x block overflow-hidden whitespace-nowrap", className)}
      style={
        {
          "--toolz-marquee-distance": "28%",
          "--toolz-marquee-duration": `${Math.max(8, trimmed.length * 0.25)}s`,
        } as React.CSSProperties
      }
    >
      <span className="toolz-marquee-track pr-6">{trimmed}</span>
    </span>
  );
}

/** Port of UniversalPillChrome.kt expressivePillBorder. */
export function ExpressivePillBorder({
  active = false,
  spinning = false,
  className,
  children,
}: {
  active?: boolean;
  spinning?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-spinning={active && spinning ? "true" : "false"}
      className={cn(active && "toolz-pill-active-ring", className)}
    >
      {children}
    </div>
  );
}

export interface ExpressiveAlertDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  icon?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  destructive?: boolean;
  children?: ReactNode;
  maxWidthClassName?: string;
}

/** Port of ExpressiveAlertDialog (ExpressiveUnifiedComponents.kt). */
export function ExpressiveAlertDialog({
  open,
  onOpenChange,
  title,
  description,
  icon,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  destructive = false,
  children,
  maxWidthClassName = "max-w-md",
}: ExpressiveAlertDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "toolz-glass-elevated gap-0 rounded-[28px] border-0 p-6 shadow-2xl sm:rounded-[28px]",
          maxWidthClassName,
        )}
      >
        {icon && (
          <div className="mb-3 flex justify-center">
            <span
              className={cn(
                "grid h-12 w-12 place-items-center rounded-full",
                destructive
                  ? "bg-error-container text-on-error-container"
                  : "bg-secondary-container text-on-secondary-container",
              )}
            >
              <Symbol name={icon} size={24} />
            </span>
          </div>
        )}
        <DialogTitle className="m3-headline-small m3-headline-small-emphasized text-on-surface">
          {title}
        </DialogTitle>
        {description && (
          <DialogDescription className="mt-2 text-sm leading-relaxed text-on-surface-variant">
            {description}
          </DialogDescription>
        )}
        {children && <div className="mt-4">{children}</div>}
        {(onConfirm || cancelLabel) && (
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            {cancelLabel && (
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="min-h-[44px] rounded-full px-4 text-sm font-semibold text-on-surface-variant hover:bg-surface-container-highest hover:text-on-surface"
              >
                {cancelLabel}
              </button>
            )}
            {onConfirm && (
              <ToolzExpressiveButton
                size="sm"
                onClick={() => {
                  onConfirm();
                  onOpenChange(false);
                }}
                className={
                  destructive
                    ? "bg-[hsl(var(--md-error))] text-on-error"
                    : undefined
                }
              >
                {confirmLabel}
              </ToolzExpressiveButton>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
