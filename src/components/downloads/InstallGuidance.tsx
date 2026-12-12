import { androidVersionLabel } from "@/lib/release";

interface InstallGuidanceProps {
  minSdk: number;
}

export function InstallGuidance({ minSdk }: InstallGuidanceProps) {
  const steps = [
    {
      title: "Download the APK",
      body: "Tap the download button for the latest release. Your browser downloads the APK file for the build you selected.",
    },
    {
      title: "Open the downloaded file",
      body: "In your browser's downloads list or the Files app, tap the APK. Android may ask you to allow installs from that source. Allow it, then continue.",
    },
    {
      title: "Install or update",
      body: "If Toolz is already installed, Android offers the newer APK as an update to the installed app. Otherwise, tap Install to finish.",
    },
  ];

  return (
    <section
      aria-labelledby="install-guidance-heading"
      className="rounded-[28px] bg-surface-container-low p-6 sm:p-7"
    >
      <h2
        id="install-guidance-heading"
        className="m3-title-large m3-title-large-emphasized text-on-surface"
      >
        Install the APK
      </h2>
      <p className="m3-body-medium mt-2 max-w-xl text-on-surface-variant">
        For {androidVersionLabel(minSdk)} (API {minSdk}) devices. The APK
        installs directly on the device.
      </p>

      <ol className="mt-7 grid gap-7 sm:grid-cols-3 sm:gap-8">
        {steps.map((step, index) => (
          <li key={step.title} className="relative flex min-w-0 gap-4 sm:flex-col sm:gap-4">
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute left-9 top-[13px] hidden h-px w-[calc(100%-0.5rem)] bg-outline-variant/40 sm:block"
              />
            )}
            <span
              aria-hidden="true"
              className="m3-label-large m3-label-large-emphasized relative grid h-7 w-7 shrink-0 place-items-center rounded-[8px] bg-secondary-container tabular-nums text-on-secondary-container"
            >
              {index + 1}
            </span>
            <span className="min-w-0">
              <span className="m3-title-medium m3-title-medium-emphasized block text-on-surface">
                {step.title}
              </span>
              <span className="m3-body-medium mt-1.5 block text-on-surface-variant">
                {step.body}
              </span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default InstallGuidance;
