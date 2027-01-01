import {
  ExpressiveCard,
  ExpressiveSectionHeader,
} from "@/components/toolz";
import { androidVersionLabel } from "@/lib/release";

interface InstallGuidanceProps {
  minSdk: number;
}

const STEPS = [
  "Download the APK matching your phone.",
  "Open it from Files or browser downloads and allow installs if prompted.",
  "Tap Install or Update.",
] as const;

export function InstallGuidance({ minSdk }: InstallGuidanceProps) {
  return (
    <section aria-labelledby="install-guidance-heading">
      <ExpressiveSectionHeader
        id="install-guidance-heading"
        title="How to install"
        subtitle={androidVersionLabel(minSdk)}
        leadingIcon="install_mobile"
        accent
        className="mb-1.5"
      />
      <ExpressiveCard shape="extraLarge" className="p-4 sm:p-5">
        <ol className="grid gap-3.5">
          {STEPS.map((text, index) => (
            <li key={text} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="m3-label-medium m3-label-medium-emphasized grid h-6 w-6 shrink-0 place-items-center rounded-full bg-secondary-container tabular-nums text-on-secondary-container"
              >
                {index + 1}
              </span>
              <p className="m3-body-medium pt-0.5 text-on-surface-variant">{text}</p>
            </li>
          ))}
        </ol>
      </ExpressiveCard>
    </section>
  );
}

export default InstallGuidance;
