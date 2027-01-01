import { useId, useState, type ReactNode } from "react";
import { AnimatePresence, m } from "framer-motion";
import { cn } from "@/lib/utils";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveCard } from "./ExpressiveCard";
import { DASH_MOTION, useToolzReducedMotion } from "./motion";
import { TOOLZ_FOCUS_RING, type ExpressiveShapeKey } from "./tokens";
import { useToolzHaptics } from "./useToolzHaptics";

export interface ExpressiveDisclosureProps {
  /** Controlled open state. When omitted, component manages its own state. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Accessible header content (title, metadata, pills). */
  summary: ReactNode;
  /** Body content revealed when expanded. */
  children: ReactNode;
  /** Optional explicit id for aria-controls/region linking. */
  id?: string;
  /** Wrap inside an ExpressiveCard surface or render bare inside a grouped card. */
  asCard?: boolean;
  compactGlass?: boolean;
  shape?: ExpressiveShapeKey;
  /** Extra classes for the outer container. */
  className?: string;
  /** Extra classes for the clickable header button. */
  summaryClassName?: string;
  /** Extra classes for the expanded content region wrapper. */
  contentClassName?: string;
  /** Chevron size in px. */
  chevronSize?: number;
  /** Heading tag wrapping the toggle button for proper document outline. */
  headingTag?: "h2" | "h3" | "div";
  /** Optional accessible label override for the region. */
  regionLabel?: string;
}

/**
 * Reusable animated disclosure / accordion row built on Toolz M3 Expressive
 * motion (settled spatial height + effects opacity) and zero-blur rim glass.
 * Honors prefers-reduced-motion with instant mount/unmount.
 */
export function ExpressiveDisclosure({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  summary,
  children,
  id,
  asCard = false,
  compactGlass = true,
  shape = "large",
  className,
  summaryClassName,
  contentClassName,
  chevronSize = 22,
  headingTag: Heading = "div",
  regionLabel,
}: ExpressiveDisclosureProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const reduced = useToolzReducedMotion();
  const haptics = useToolzHaptics();
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const regionId = id ?? `disclosure-${reactId}`;
  const buttonId = `${regionId}-trigger`;

  const toggle = () => {
    haptics.tick();
    const next = !open;
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  const trigger = (
    <button
      type="button"
      id={buttonId}
      aria-expanded={open}
      aria-controls={regionId}
      onClick={toggle}
      className={cn(
        "flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[16px] px-4 py-3 text-left transition-colors duration-150 [@media(hover:hover)]:hover:bg-surface-container-high/55 active:bg-surface-container-high/80",
        TOOLZ_FOCUS_RING,
        summaryClassName,
      )}
    >
      <span className="min-w-0 flex-1">{summary}</span>
      <m.span
        aria-hidden="true"
        initial={false}
        animate={{ rotate: open ? 180 : 0 }}
        transition={reduced ? { duration: 0 } : DASH_MOTION.fast}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-on-surface-variant"
      >
        <Symbol name="expand_more" size={chevronSize} />
      </m.span>
    </button>
  );

  const regionBody = (
    <div
      className={cn(
        "px-4 pb-4 pt-1",
        contentClassName,
      )}
    >
      {children}
    </div>
  );

  const inner = (
    <>
      {Heading === "div" ? (
        trigger
      ) : (
        <Heading className="min-w-0">{trigger}</Heading>
      )}
      {reduced ? (
        open ? (
          <div
            id={regionId}
            role="region"
            aria-labelledby={regionLabel ? undefined : buttonId}
            aria-label={regionLabel}
          >
            {regionBody}
          </div>
        ) : null
      ) : (
        <AnimatePresence initial={false}>
          {open && (
            <m.div
              key="disclosure-panel"
              id={regionId}
              role="region"
              aria-labelledby={regionLabel ? undefined : buttonId}
              aria-label={regionLabel}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{
                height: DASH_MOTION.settled,
                opacity: DASH_MOTION.effects,
              }}
              className="overflow-hidden"
            >
              {regionBody}
            </m.div>
          )}
        </AnimatePresence>
      )}
    </>
  );

  if (asCard) {
    return (
      <ExpressiveCard
        compactGlass={compactGlass}
        shape={shape}
        className={className}
      >
        {inner}
      </ExpressiveCard>
    );
  }

  return <div className={cn("min-w-0", className)}>{inner}</div>;
}

export default ExpressiveDisclosure;
