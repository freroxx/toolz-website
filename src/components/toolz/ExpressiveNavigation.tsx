import { useState, type ReactNode } from "react";
import { AnimatePresence, m } from "framer-motion";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { ToolzExpressiveFab } from "./ExpressiveButtons";
import { DASH_MOTION, useToolzReducedMotion } from "./motion";
import { TOOLZ_FOCUS_RING } from "./tokens";
import { useToolzHaptics } from "./useToolzHaptics";

/**
 * Port of toolz/ui/components/ExpressiveNavigation.kt +
 * WideNavigationRail (ExpressiveCatalogComponents.kt).
 */

export interface ExpressiveNavItem {
  id: string;
  label: string;
  icon: string;
  count?: number;
}

export function ToolzWideNavigationRail({
  items,
  selectedId,
  onSelect,
  ariaLabel = "Navigation",
  collapsible = false,
  defaultExpanded = true,
  className,
}: {
  items: readonly ExpressiveNavItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const haptics = useToolzHaptics();

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "flex flex-col gap-1 transition-[width] duration-200",
        expanded ? "w-full" : "w-16 items-center",
        className,
      )}
    >
      {collapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse navigation rail" : "Expand navigation rail"}
          onClick={() => {
            haptics.tick();
            setExpanded((v) => !v);
          }}
          className={cn(
            "mb-2 inline-grid h-11 w-11 place-items-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface",
            TOOLZ_FOCUS_RING,
          )}
        >
          <Symbol name={expanded ? "menu_open" : "menu"} size={20} />
        </button>
      )}
      {items.map((item) => {
        const selected = item.id === selectedId;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={selected ? "true" : undefined}
            aria-label={item.label}
            onClick={() => {
              haptics.tick();
              onSelect(item.id);
            }}
            className={cn(
              "flex min-h-[48px] items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.98]",
              expanded ? "w-full text-left" : "w-12 justify-center px-0",
              selected
                ? "bg-primary-container font-semibold text-on-primary-container"
                : "text-on-surface-variant [@media(hover:hover)]:hover:bg-surface-container [@media(hover:hover)]:hover:text-on-surface",
              TOOLZ_FOCUS_RING,
            )}
          >
            <Symbol name={item.icon} size={20} filled={selected} className="shrink-0" />
            {expanded && (
              <>
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {item.count !== undefined && (
                  <span className="shrink-0 text-xs font-semibold tabular-nums opacity-75">
                    {item.count}
                  </span>
                )}
              </>
            )}
          </button>
        );
      })}
    </nav>
  );
}

export const ToolzNavigationRail = ToolzWideNavigationRail;

export interface ExpressiveNavigationBarProps {
  items: readonly ExpressiveNavItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  ariaLabel?: string;
  className?: string;
}

export function ExpressiveNavigationBar({
  items,
  selectedId,
  onSelect,
  ariaLabel = "Primary navigation",
  className,
}: ExpressiveNavigationBarProps) {
  const haptics = useToolzHaptics();
  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "toolz-glass flex items-center justify-around gap-1 rounded-[28px] p-1.5",
        className,
      )}
    >
      {items.map((item) => {
        const selected = item.id === selectedId;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={selected ? "true" : undefined}
            onClick={() => {
              haptics.tick();
              onSelect(item.id);
            }}
            className={cn(
              "flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px] px-3 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150",
              selected
                ? "bg-secondary-container text-on-secondary-container"
                : "text-on-surface-variant [@media(hover:hover)]:hover:text-on-surface",
              TOOLZ_FOCUS_RING,
            )}
          >
            <Symbol name={item.icon} size={20} filled={selected} />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

export interface ExpressiveFabMenuItem {
  label: string;
  icon: string;
  onClick: () => void;
}

/** Port of ExpressiveFabMenu (ExpressiveNavigation.kt). */
export function ExpressiveFabMenu({
  items,
  ariaLabel = "Toggle quick actions",
  className,
}: {
  items: readonly ExpressiveFabMenuItem[];
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const reduced = useToolzReducedMotion();
  const haptics = useToolzHaptics();

  return (
    <div className={cn("relative inline-flex flex-col items-end gap-2.5", className)}>
      <AnimatePresence>
        {open && (
          <m.div
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
            transition={DASH_MOTION.fast}
            className="flex flex-col items-end gap-2"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  haptics.click();
                  setOpen(false);
                  item.onClick();
                }}
                className={cn(
                  "toolz-glass inline-flex min-h-[48px] items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-semibold text-on-surface transition-transform active:scale-[0.96] [@media(hover:hover)]:hover:bg-surface-container-highest",
                  TOOLZ_FOCUS_RING,
                )}
              >
                <Symbol name={item.icon} size={18} className="text-primary-ink" />
                <span>{item.label}</span>
              </button>
            ))}
          </m.div>
        )}
      </AnimatePresence>

      <ToolzExpressiveFab
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((v) => !v)}
        icon={
          <Symbol
            name={open ? "close" : "add"}
            size={24}
            className={cn("transition-transform duration-200", open && "rotate-90")}
          />
        }
      />
    </div>
  );
}

/** Convenience container mimicking ToolzNavigationSuiteScaffold. */
export function ToolzNavigationSuiteScaffold({
  nav,
  children,
  className,
}: {
  nav: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-h-screen w-full toolz-bg-ambient text-on-surface", className)}>
      {nav}
      {children}
    </div>
  );
}
