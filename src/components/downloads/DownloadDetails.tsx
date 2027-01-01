import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveSectionHeader,
  ExpressiveSettingsRow,
  ToolzExpressiveTextButton,
} from "@/components/toolz";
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
    <section aria-labelledby="download-details-heading">
      <ExpressiveCard shape="extraLarge" className="p-5 sm:p-6">
        <ExpressiveSectionHeader
          id="download-details-heading"
          title="Download details"
          subtitle="Build metadata and source link"
          leadingIcon="info"
          accent
          className="px-0 pb-2"
        />

        <div className="mt-1 divide-y divide-outline-variant/30">
          <ExpressiveSettingsRow
            icon="android"
            title="Requires"
            subtitle={`${androidVersionLabel(minSdk)} (API ${minSdk})`}
            className="px-1 py-3"
          />
          <ExpressiveSettingsRow
            icon="balance"
            title="License"
            subtitle={license}
            className="px-1 py-3"
          />
          <ExpressiveSettingsRow
            icon="inventory_2"
            title="Package"
            subtitle={packageId}
            className="px-1 py-3 [&_span]:break-all"
          />
        </div>

        <div className="mt-4 border-t border-outline-variant/30 pt-3">
          <ToolzExpressiveTextButton
            asChild
            size="sm"
            className={`w-full justify-between ${FOCUS_RING}`}
          >
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
              <span className="flex min-w-0 items-center gap-2">
                <Symbol name="code" size={18} className="shrink-0" />
                <span className="truncate">github.com/freroxx/toolz</span>
              </span>
              <Symbol name="open_in_new" size={16} className="shrink-0" />
            </a>
          </ToolzExpressiveTextButton>
        </div>
      </ExpressiveCard>
    </section>
  );
}

export default DownloadDetails;
