import { useId, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import ChangelogView from "@/components/landing/ChangelogView";
import { Symbol } from "@/components/ui/Symbol";
import { ABI_HINT, formatApkSize, type ApkAsset } from "@/lib/release";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";
import { ChangelogExpander } from "./ChangelogExpander";
import { FOCUS_RING } from "./styles";

interface ReleaseHistoryRowProps {
  tagName: string;
  isPrerelease: boolean;
  /** Pre-formatted date from the page, empty when the API gave none. */
  publishedLabel: string;
  /** Sum of APK asset download_counts for this release, 0 when none. */
  totalHits: number;
  apks: ApkAsset[];
  body: string;
  detectedAbi: string;
}

export function ReleaseHistoryRow({
  tagName,
  isPrerelease,
  publishedLabel,
  totalHits,
  apks,
  body,
  detectedAbi,
}: ReleaseHistoryRowProps) {
  const [open, setOpen] = useState(false);
  const reduceMotion = useReducedMotion();
  const rawId = useId();
  const regionId = `release-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const buttonId = `${regionId}-button`;

  const meta = [
    publishedLabel,
    apks.length > 0
      ? `${apks.length} APK build${apks.length === 1 ? "" : "s"}`
      : "",
    totalHits > 0 ? `${totalHits.toLocaleString()} downloads` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className="rounded-[24px] bg-surface-container-low">
      <h3 className="min-w-0">
        <button
          type="button"
          id={buttonId}
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen((value) => !value)}
          className={`shape-morph-fast flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left sm:px-5 [@media(hover:hover)]:hover:bg-surface-container ${open ? "rounded-t-[24px]" : "rounded-[24px]"} ${FOCUS_RING}`}
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 font-display text-lg font-bold leading-tight text-on-surface [overflow-wrap:anywhere]">
                {tagName}
              </span>
              {isPrerelease && (
                <span className="inline-flex h-6 items-center rounded-full bg-tertiary-container px-2.5 text-xs font-semibold text-on-tertiary-container">
                  Pre-release
                </span>
              )}
            </span>
            {meta && (
              <span className="mt-1 block text-[13px] tabular-nums text-on-surface-variant">
                {meta}
              </span>
            )}
          </span>
          <m.span
            aria-hidden="true"
            initial={false}
            animate={{ rotate: open ? 180 : 0 }}
            transition={reduceMotion ? { duration: 0 } : DASH_MOTION.fast}
            className="grid h-10 w-10 shrink-0 place-items-center text-on-surface-variant"
          >
            <Symbol name="expand_more" size={24} />
          </m.span>
        </button>
      </h3>

      <ChangelogExpander id={regionId} open={open} labelledBy={buttonId}>
        <div className="mx-4 border-t border-outline-variant/25 pb-5 pt-5 sm:mx-5">
          {apks.length > 0 ? (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {apks.map((asset) => {
                const recommended = asset.abi === detectedAbi;
                const assetMeta = [
                  formatApkSize(asset.sizeBytes),
                  ABI_HINT[asset.abi],
                  asset.downloadCount > 0
                    ? `${asset.downloadCount.toLocaleString()} downloads`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={asset.abi} className="min-w-0">
                    <m.a
                      href={asset.downloadUrl}
                      whileTap={reduceMotion ? undefined : { scale: 0.98 }}
                      transition={PRESS_SPRING}
                      aria-label={`Download Toolz ${tagName} APK (${asset.abi}${
                        assetMeta ? `, ${assetMeta}` : ""
                      })${recommended ? ", recommended for this device" : ""}`}
                      className={`shape-morph-fast flex min-h-[64px] items-center justify-between gap-3 rounded-[20px] px-4 py-3 no-underline active:rounded-[12px] ${FOCUS_RING} ${
                        recommended
                          ? "bg-primary-container"
                          : "bg-surface-container [@media(hover:hover)]:hover:bg-surface-container-high"
                      }`}
                    >
                      <span className="min-w-0">
                        <span
                          className={`flex flex-wrap items-center gap-2 text-sm font-semibold ${
                            recommended
                              ? "text-on-primary-container"
                              : "text-on-surface"
                          }`}
                        >
                          <span className="break-all">{asset.abi}</span>
                          {recommended && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold leading-none text-on-primary">
                              <Symbol name="check" size={12} />
                              Recommended
                            </span>
                          )}
                        </span>
                        {assetMeta && (
                          <span
                            className={`mt-1 block text-xs tabular-nums ${
                              recommended
                                ? "text-on-primary-container/70"
                                : "text-on-surface-variant"
                            }`}
                          >
                            {assetMeta}
                          </span>
                        )}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`grid h-10 w-10 shrink-0 place-items-center ${
                          recommended
                            ? "rounded-full bg-primary text-on-primary"
                            : "text-on-surface-variant"
                        }`}
                      >
                        <Symbol name="download" size={18} />
                      </span>
                    </m.a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-on-surface-variant">
              No APK downloads in this release.
            </p>
          )}

          {body && (
            <div className="mt-7">
              <p className="mb-3 text-xs font-semibold text-on-surface-variant">
                Changelog
              </p>
              <ChangelogView raw={body} />
            </div>
          )}
        </div>
      </ChangelogExpander>
    </article>
  );
}

export default ReleaseHistoryRow;
