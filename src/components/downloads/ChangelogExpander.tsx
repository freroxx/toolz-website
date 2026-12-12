import type { ReactNode } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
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
  "mx-3 mb-3 rounded-[20px] bg-surface-container px-4 py-5 sm:mx-4 sm:mb-4 sm:px-5 sm:py-6";

/**
 * Height animation for changelog bodies. Spatial height uses the settled
 * (critically damped) spring so content never overshoots its final height;
 * opacity uses the effects tween. Reduced-motion users get an instant
 * mount/unmount with no height animation. The visible tonal inset sits
 * inside the height animator so its margins are part of the measured
 * auto height instead of appearing or disappearing with the mount.
 */
export function ChangelogExpander({ id, open, labelledBy, children }: ChangelogExpanderProps) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return open ? (
      <div id={id} role="region" aria-labelledby={labelledBy} className={INSET_CLASS}>
        {children}
      </div>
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
          <div className={INSET_CLASS}>{children}</div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

export default ChangelogExpander;
