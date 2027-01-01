import { Symbol } from "@/components/ui/Symbol";
import {
  ExpressiveCard,
  ExpressiveSectionHeader,
  MorphingStatusPill,
} from "@/components/toolz";
import { androidVersionLabel } from "@/lib/release";

interface InstallGuidanceProps {
  minSdk: number;
}

const STEPS = [
  {
    icon: "download",
    title: "Download the APK",
    body: "Tap the download button for the latest release. Your browser downloads the APK file for the build you selected.",
  },
  {
    icon: "folder_open",
    title: "Open the downloaded file",
    body: "In your browser's downloads list or the Files app, tap the APK. Android may ask you to allow installs from that source. Allow it, then continue.",
  },
  {
    icon: "verified",
    title: "Install or update",
    body: "If Toolz is already installed, Android offers the newer APK as an update to the installed app. Otherwise, tap Install to finish.",
  },
] as const;

export function InstallGuidance({ minSdk }: InstallGuidanceProps) {
  return (
    <section aria-labelledby="install-guidance-heading">
      <ExpressiveCard shape="extraLarge" className="p-5 sm:p-6 lg:p-7">
        <ExpressiveSectionHeader
          id="install-guidance-heading"
          title="Install the APK"
          subtitle={`Direct install for ${androidVersionLabel(minSdk)} (API ${minSdk}) devices`}
          leadingIcon="install_mobile"
          accent
          className="px-0"
        />

        <ol className="mt-5 grid gap-3 sm:grid-cols-3 sm:gap-3.5">
          {STEPS.map((step, index) => (
            <li key={step.title} className="min-w-0">
              <ExpressiveCard
                compactGlass
                shape="large"
                className="flex h-full flex-col gap-3 bg-surface-container/60 p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <MorphingStatusPill text={`Step ${index + 1}`} tone="secondary" />
                  <span
                    aria-hidden="true"
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-surface-container-high text-primary-ink"
                  >
                    <Symbol name={step.icon} size={18} />
                  </span>
                </div>
                <div className="min-w-0">
                  <h3 className="m3-title-medium m3-title-medium-emphasized text-on-surface">
                    {step.title}
                  </h3>
                  <p className="m3-body-medium mt-1.5 leading-relaxed text-on-surface-variant">
                    {step.body}
                  </p>
                </div>
              </ExpressiveCard>
            </li>
          ))}
        </ol>
      </ExpressiveCard>
    </section>
  );
}

export default InstallGuidance;
