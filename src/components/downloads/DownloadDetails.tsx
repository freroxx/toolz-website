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
      <ExpressiveSectionHeader
        id="download-details-heading"
        title="Details"
        leadingIcon="info"
        accent
        className="mb-1.5"
      />
      <ExpressiveCard shape="extraLarge" className="divide-y divide-outline-variant/25">
        <ExpressiveSettingsRow
          icon="android"
          title={androidVersionLabel(minSdk)}
          subtitle={`API ${minSdk}+`}
          className="py-3"
        />
        <ExpressiveSettingsRow
          icon="balance"
          title={license}
          className="py-3"
        />
        <ExpressiveSettingsRow
          icon="inventory_2"
          title={packageId}
          className="py-3 [&_span]:break-all"
        />
        <div className="p-2">
          <ToolzExpressiveTextButton
            asChild
            size="sm"
            className={`w-full justify-between ${FOCUS_RING}`}
          >
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
              <span>Source on GitHub</span>
              <Symbol name="open_in_new" size={16} />
            </a>
          </ToolzExpressiveTextButton>
        </div>
      </ExpressiveCard>
    </section>
  );
}

export default DownloadDetails;
