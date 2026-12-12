import { Symbol } from "@/components/ui/Symbol";
import { androidVersionLabel } from "@/lib/release";
import { FOCUS_RING } from "./styles";

interface DownloadDetailsProps {
  minSdk: number;
  license: string;
  packageId: string;
}

const REPO_URL = "https://github.com/freroxx/toolz";

export function DownloadDetails({ minSdk, license, packageId }: DownloadDetailsProps) {
  return (
    <section
      aria-labelledby="download-details-heading"
      className="rounded-[28px] bg-surface-container-low p-6 sm:p-7"
    >
      <h2
        id="download-details-heading"
        className="m3-title-large m3-title-large-emphasized text-on-surface"
      >
        Download details
      </h2>

      <dl className="mt-2">
        <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant/10 py-3.5 sm:gap-6">
          <dt className="m3-body-medium shrink-0 text-on-surface-variant">Requires</dt>
          <dd className="m3-body-medium m3-body-medium-emphasized min-w-0 text-right tabular-nums text-on-surface">
            {androidVersionLabel(minSdk)} (API {minSdk})
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant/10 py-3.5 sm:gap-6">
          <dt className="m3-body-medium shrink-0 text-on-surface-variant">License</dt>
          <dd className="m3-body-medium m3-body-medium-emphasized min-w-0 text-right text-on-surface">
            {license}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant/10 py-3.5 sm:gap-6">
          <dt className="m3-body-medium shrink-0 text-on-surface-variant">Package</dt>
          <dd className="m3-body-medium m3-body-medium-emphasized min-w-0 break-all text-right text-on-surface">
            {packageId}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-outline-variant/10 py-3.5 sm:gap-6">
          <dt className="m3-body-medium shrink-0 text-on-surface-variant">Source</dt>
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

      <p className="m3-body-medium mt-5 text-on-surface-variant">
        Every APK on this page comes from a public release in that
        repository.
      </p>
    </section>
  );
}

export default DownloadDetails;
