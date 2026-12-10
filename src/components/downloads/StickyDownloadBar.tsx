import { m, useReducedMotion } from "framer-motion";
import { Symbol } from "@/components/ui/Symbol";
import { androidVersionLabel } from "@/lib/release";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";
import { FOCUS_RING } from "./styles";

interface StickyDownloadBarProps {
  /** e.g. "v1.1.8" */
  versionLabel: string;
  abi: string;
  downloadUrl: string;
  /** Pre-formatted size, empty when the asset carries no size. */
  sizeLabel: string;
  minSdk: number;
}

/**
 * Mobile/tablet download shortcut for the currently selected latest APK.
 * Solid surface (no glass), safe-area padded, and hidden on short-landscape
 * screens where a bottom bar would eat too much viewport height. The page
 * reserves matching scroll space so the footer is never covered.
 */
export function StickyDownloadBar({
  versionLabel,
  abi,
  downloadUrl,
  sizeLabel,
  minSdk,
}: StickyDownloadBarProps) {
  const reduceMotion = useReducedMotion();
  const meta = [abi, sizeLabel, androidVersionLabel(minSdk)]
    .filter(Boolean)
    .join(" · ");
  const accessibleName = `Download Toolz ${versionLabel} APK (${[
    abi,
    sizeLabel,
  ]
    .filter(Boolean)
    .join(" · ")})`;

  const content = (
    <div
      className="border-t border-outline-variant/30 bg-surface-container px-4 pt-3 shadow-[0_-8px_24px_hsl(var(--md-shadow)/0.18)] sm:px-6"
      style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto flex w-full max-w-6xl items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-bold tabular-nums text-on-surface">
            Toolz {versionLabel}
          </p>
          <p className="truncate text-xs tabular-nums text-on-surface-variant">
            {meta}
          </p>
        </div>
        <m.a
          href={downloadUrl}
          aria-label={accessibleName}
          whileTap={reduceMotion ? undefined : { scale: 0.96 }}
          transition={PRESS_SPRING}
          className={`shape-morph-fast inline-flex min-h-[52px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-primary px-4 py-3 text-sm font-bold text-on-primary no-underline active:rounded-[8px] active:brightness-95 sm:px-5 ${FOCUS_RING}`}
        >
          <Symbol name="download" size={18} filled className="shrink-0" />
          <span>Download {abi}</span>
        </m.a>
      </div>
    </div>
  );

  if (reduceMotion) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-40 lg:hidden [@media(max-height:500px)]:hidden">
        {content}
      </div>
    );
  }

  return (
    <m.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        y: DASH_MOTION.settled,
        opacity: DASH_MOTION.effects,
      }}
      className="fixed inset-x-0 bottom-0 z-40 lg:hidden [@media(max-height:500px)]:hidden"
    >
      {content}
    </m.div>
  );
}

export default StickyDownloadBar;
