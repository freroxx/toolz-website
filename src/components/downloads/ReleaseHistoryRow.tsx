import ChangelogView from "@/components/landing/ChangelogView";
import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveDisclosure,
  MorphingStatusPill,
} from "@/components/toolz";
import { formatApkSize, type ApkAsset } from "@/lib/release";
import { FOCUS_RING } from "./styles";

interface ReleaseHistoryRowProps {
  tagName: string;
  isPrerelease: boolean;
  publishedLabel: string;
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
    totalHits > 0 ? `${totalHits.toLocaleString()} downloads` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article>
      <ExpressiveDisclosure
        headingTag="h3"
        summaryClassName="min-h-[64px] rounded-none px-4 py-3 sm:px-5"
        contentClassName="px-4 pb-4 pt-0 sm:px-5 sm:pb-5"
        summary={
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-center gap-2">
              <span className="m3-title-medium m3-title-medium-emphasized truncate text-on-surface">
                {tagName}
              </span>
              {isPrerelease && (
                <MorphingStatusPill text="Pre-release" tone="tertiary" className="px-2 py-0.5 text-[11px]" />
              )}
            </span>
            {meta && (
              <span className="m3-body-small tabular-nums text-on-surface-variant">
                {meta}
              </span>
            )}
          </span>
        }
      >
        <div className="grid gap-3">
          {apks.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {apks.map((asset) => {
                const recommended = asset.abi === detectedAbi;
                const size = formatApkSize(asset.sizeBytes);
                return (
                  <li key={asset.abi} className="min-w-0">
                    <a
                      href={asset.downloadUrl}
                      className={`shape-morph-fast flex min-h-[56px] items-center justify-between gap-3 rounded-[18px] px-4 py-2.5 no-underline transition-[background-color,border-radius,transform] duration-200 active:scale-[0.98] active:rounded-[12px] motion-reduce:transition-none ${FOCUS_RING} ${
                        recommended
                          ? "bg-primary-container text-on-primary-container"
                          : "toolz-glass-compact text-on-surface [@media(hover:hover)]:hover:bg-surface-container-highest"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="m3-body-medium m3-body-medium-emphasized block truncate">
                          {asset.abi}
                        </span>
                        {size && (
                          <span className="m3-body-small block tabular-nums opacity-80">
                            {size}
                          </span>
                        )}
                      </span>
                      <Symbol name="download" size={18} filled={recommended} className="shrink-0" />
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="m3-body-small text-on-surface-variant">No APK files.</p>
          )}

          {body && (
            <ExpressiveCard compactGlass shape="medium" className="bg-surface-container/60 p-4">
              <ChangelogView raw={body} />
            </ExpressiveCard>
          )}
        </div>
      </ExpressiveDisclosure>
    </article>
  );
}

export default ReleaseHistoryRow;
