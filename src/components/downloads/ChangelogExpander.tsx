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

/**
 * Height animation for changelog bodies. Spatial height uses the settled
 * (critically damped) spring so content never overshoots its final height;
 * opacity uses the effects tween. Reduced-motion users get an instant
 * mount/unmount with no height animation.
 */
export function ChangelogExpander({ id, open, labelledBy, children }: ChangelogExpanderProps) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return open ? (
      <div id={id} role="region" aria-labelledby={labelledBy}>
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
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}

export default ChangelogExpander;
