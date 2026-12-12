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
    <article>
      <h3 className="min-w-0">
        <button
          type="button"
          id={buttonId}
          aria-expanded={open}
          aria-controls={regionId}
          onClick={() => setOpen((value) => !value)}
          className={`flex min-h-[76px] w-full items-center gap-4 px-5 py-4 text-left sm:px-6 sm:py-5 [@media(hover:hover)]:hover:bg-surface-container ${FOCUS_RING}`}
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="m3-headline-medium m3-headline-medium-emphasized min-w-0 text-on-surface [overflow-wrap:anywhere]">
                {tagName}
              </span>
              {isPrerelease && (
                <span className="m3-label-medium m3-label-medium-emphasized inline-flex h-6 shrink-0 items-center rounded-full bg-tertiary-container px-2.5 text-on-tertiary-container">
                  Pre-release
                </span>
              )}
            </span>
            {meta && (
              <span className="m3-body-small mt-1.5 block truncate tabular-nums text-on-surface-variant">
                {meta}
              </span>
            )}
          </span>
          <m.span
            aria-hidden="true"
            initial={false}
            animate={{ rotate: open ? 180 : 0 }}
            transition={reduceMotion ? { duration: 0 } : DASH_MOTION.fast}
            className="shrink-0 text-on-surface-variant"
          >
            <Symbol name="expand_more" size={24} />
          </m.span>
        </button>
      </h3>

      <ChangelogExpander id={regionId} open={open} labelledBy={buttonId}>
        <div>
          {apks.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2 sm:gap-3.5">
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
                      className={`shape-morph-fast flex min-h-[76px] items-center justify-between gap-3 rounded-[20px] px-4 py-4 no-underline active:rounded-[12px] sm:px-5 ${FOCUS_RING} ${
                        recommended
                          ? "bg-primary-container"
                          : "bg-surface-container-high [@media(hover:hover)]:hover:bg-surface-container-highest"
                      }`}
                    >
                      <span className="min-w-0">
                        <span
                          className={`m3-title-medium m3-title-medium-emphasized flex flex-wrap items-center gap-x-2.5 gap-y-1.5 ${
                            recommended
                              ? "text-on-primary-container"
                              : "text-on-surface"
                          }`}
                        >
                          <span className="break-all">{asset.abi}</span>
                          {recommended && (
                            <span className="m3-label-medium m3-label-medium-emphasized inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 py-1 leading-none text-on-primary">
                              <Symbol name="check" size={12} />
                              Recommended
                            </span>
                          )}
                        </span>
                        {assetMeta && (
                          <span
                            className={`m3-body-small mt-1 block tabular-nums ${
                              recommended
                                ? "text-on-primary-container"
                                : "text-on-surface-variant"
                            }`}
                          >
                            {assetMeta}
                          </span>
                        )}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`grid h-11 w-11 shrink-0 place-items-center ${
                          recommended
                            ? "rounded-full bg-primary text-on-primary"
                            : "text-on-surface-variant"
                        }`}
                      >
                        <Symbol name="download" size={20} />
                      </span>
                    </m.a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="m3-body-medium text-on-surface-variant">
              No APK downloads in this release.
            </p>
          )}

          {body && (
            <div className="mt-8">
              <p className="m3-title-small m3-title-small-emphasized mb-3 text-on-surface">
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
