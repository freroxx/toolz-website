import ChangelogView from "@/components/landing/ChangelogView";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveDisclosure,
  ExpressiveSectionHeader,
  MorphingStatusPill,
} from "@/components/toolz";
import { ABI_HINT, formatApkSize, type ApkAsset } from "@/lib/release";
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
      <ExpressiveDisclosure
        headingTag="h3"
        summaryClassName="min-h-[76px] rounded-none px-5 py-4 sm:px-6 sm:py-5"
        contentClassName="px-4 pb-5 pt-0 sm:px-6 sm:pb-6"
        summary={
          <span className="block min-w-0">
            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
              <span className="m3-headline-small m3-headline-small-emphasized min-w-0 text-on-surface [overflow-wrap:anywhere]">
                {tagName}
              </span>
              {isPrerelease && (
                <MorphingStatusPill text="Pre-release" tone="tertiary" />
              )}
            </span>
            {meta && (
              <span className="m3-body-small mt-1 block truncate tabular-nums text-on-surface-variant">
                {meta}
              </span>
            )}
          </span>
        }
      >
        <ExpressiveCard
          compactGlass
          shape="large"
          className="bg-surface-container/75 p-4 sm:p-5"
        >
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
                    <a
                      href={asset.downloadUrl}
                      aria-label={`Download Toolz ${tagName} APK (${asset.abi}${
                        assetMeta ? `, ${assetMeta}` : ""
                      })${recommended ? ", recommended for this device" : ""}`}
                      className={`shape-morph-fast flex min-h-[76px] items-center justify-between gap-3 rounded-[20px] px-4 py-3.5 no-underline transition-[background-color,border-radius,transform] duration-200 active:scale-[0.98] active:rounded-[12px] motion-reduce:transition-none motion-reduce:active:scale-100 sm:px-5 ${FOCUS_RING} ${
                        recommended
                          ? "border border-primary/50 bg-primary-container text-on-primary-container [@media(hover:hover)]:hover:brightness-[1.03]"
                          : "toolz-glass-compact text-on-surface [@media(hover:hover)]:hover:bg-surface-container-highest"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="m3-title-medium m3-title-medium-emphasized flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="break-all">{asset.abi}</span>
                          {recommended && (
                            <MorphingStatusPill
                              icon="check"
                              text="Recommended"
                              tone="primary"
                              filled
                            />
                          )}
                        </span>
                        {assetMeta && (
                          <span
                            className={`m3-body-small mt-1 block tabular-nums ${
                              recommended
                                ? "text-on-primary-container opacity-90"
                                : "text-on-surface-variant"
                            }`}
                          >
                            {assetMeta}
                          </span>
                        )}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                          recommended
                            ? "bg-primary text-on-primary"
                            : "bg-surface-container-high text-on-surface-variant"
                        }`}
                      >
                        <Symbol name="download" size={18} filled={recommended} />
                      </span>
                    </a>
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
            <div className="mt-6 border-t border-outline-variant/30 pt-4">
              <ExpressiveSectionHeader
                as="div"
                title="Changelog"
                leadingIcon="article"
                className="mb-2 px-0"
              />
              <ChangelogView raw={body} />
            </div>
          )}
        </ExpressiveCard>
      </ExpressiveDisclosure>
    </article>
  );
}

export default ReleaseHistoryRow;
