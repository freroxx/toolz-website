import DownloadCounter from "@/components/landing/DownloadCounter";
import { Symbol } from "@/components/ui/Symbol";
import { androidVersionLabel } from "@/lib/release";
import { FOCUS_RING } from "./styles";

interface DownloadDetailsProps {
  totalDownloads: number;
  isDownloadsLoading: boolean;
  isDownloadsError: boolean;
  minSdk: number;
  license: string;
  packageId: string;
}

const REPO_URL = "https://github.com/freroxx/toolz";

export function DownloadDetails({
  totalDownloads,
  isDownloadsLoading,
  isDownloadsError,
  minSdk,
  license,
  packageId,
}: DownloadDetailsProps) {
  return (
    <section
      aria-labelledby="download-details-heading"
      className="rounded-[28px] border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6"
    >
      <h2
        id="download-details-heading"
        className="font-display text-lg font-bold text-on-surface"
      >
        Download details
      </h2>

      {/* Real total from the GitHub releases API. The animated count is
          decorative for assistive tech; the sr-only span carries the exact
          final total, which the animation always lands on. */}
      <div className="mt-4">
        <p className="text-3xl font-extrabold leading-none tracking-tight tabular-nums text-on-surface">
          {isDownloadsLoading ? (
            <span className="text-xl font-bold opacity-70">Counting</span>
          ) : isDownloadsError ? (
            <span className="text-xl font-bold opacity-70">Unavailable</span>
          ) : (
            <>
              <span className="sr-only">
                {totalDownloads.toLocaleString()} total downloads
              </span>
              <span aria-hidden="true">
                <DownloadCounter value={totalDownloads || 0} duration={2} />
              </span>
            </>
          )}
        </p>
        <p className="mt-1.5 text-sm text-on-surface-variant">
          {isDownloadsLoading
            ? "Loading the total from GitHub…"
            : isDownloadsError
              ? "GitHub download counts could not be loaded."
              : "Total downloads, live from GitHub"}
        </p>
      </div>

      <dl className="mt-5">
        <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant/40 py-3">
          <dt className="shrink-0 text-sm text-on-surface-variant">Requires</dt>
          <dd className="min-w-0 text-right text-sm font-medium text-on-surface">
            {androidVersionLabel(minSdk)} (API {minSdk})
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant/40 py-3">
          <dt className="shrink-0 text-sm text-on-surface-variant">License</dt>
          <dd className="min-w-0 text-right text-sm font-medium text-on-surface">
            {license}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant/40 py-3">
          <dt className="shrink-0 text-sm text-on-surface-variant">Package</dt>
          <dd className="min-w-0 break-all text-right text-sm font-medium text-on-surface">
            {packageId}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant/40 pt-3">
          <dt className="shrink-0 text-sm text-on-surface-variant">Source</dt>
          <dd className="min-w-0 text-right">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-[44px] max-w-full items-center gap-1.5 break-all rounded-[12px] text-sm font-medium text-primary-ink no-underline underline decoration-primary/30 underline-offset-4 [@media(hover:hover)]:hover:decoration-2 [@media(hover:hover)]:hover:decoration-primary ${FOCUS_RING}`}
            >
              <span className="min-w-0 break-all">github.com/freroxx/toolz</span>
              <Symbol name="open_in_new" size={16} className="shrink-0" />
            </a>
          </dd>
        </div>
      </dl>

      <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">
        Toolz is open source under {license}. Every APK on this page comes
        from a public release in that repository.
      </p>
    </section>
  );
}

export default DownloadDetails;
