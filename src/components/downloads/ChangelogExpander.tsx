import type { ReactNode } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { ExpressiveCard } from "@/components/toolz";
import { DASH_MOTION } from "@/lib/motion";

interface ChangelogExpanderProps {
  /** Region id referenced by the controlling button's aria-controls. */
  id: string;
  open: boolean;
  /** Id of the controlling button, applied as the region's label. */
  labelledBy: string;
  children: ReactNode;
}

const INSET_CLASS =
  "mx-3 mb-3 bg-surface-container/75 px-4 py-5 sm:mx-4 sm:mb-4 sm:px-5 sm:py-6";

/**
 * Height animation for changelog bodies backed by ExpressiveCard.
 * Spatial height uses the settled spring; opacity uses the effects tween.
 */
export function ChangelogExpander({ id, open, labelledBy, children }: ChangelogExpanderProps) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return open ? (
      <ExpressiveCard
        compactGlass
        shape="large"
        id={id}
        role="region"
        aria-labelledby={labelledBy}
        className={INSET_CLASS}
      >
        {children}
      </ExpressiveCard>
    ) : null;
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          key="changelog-body"
          id={id}
          role="region"
          aria-labelledby={labelledBy}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{
            height: DASH_MOTION.settled,
            opacity: DASH_MOTION.effects,
          }}
          className="overflow-hidden"
        >
          <ExpressiveCard compactGlass shape="large" className={INSET_CLASS}>
            {children}
          </ExpressiveCard>
        </m.div>
      )}
    </AnimatePresence>
  );
}

export default ChangelogExpander;
