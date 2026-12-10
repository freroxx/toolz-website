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
      body: "In your browser's downloads list or the Files app, tap the APK. Android may ask you to allow installs from that source — allow it, then continue.",
    },
    {
      title: "Install or update",
      body: "If Toolz is already installed, Android offers the newer APK as an update to the installed app. Otherwise, tap Install to finish.",
    },
  ];

  return (
    <section
      aria-labelledby="install-guidance-heading"
      className="rounded-[28px] border border-outline-variant/50 bg-surface-container-low p-5 sm:p-6"
    >
      <h2
        id="install-guidance-heading"
        className="font-display text-lg font-bold text-on-surface"
      >
        Install the APK
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-on-surface-variant">
        For {androidVersionLabel(minSdk)} (API {minSdk}) devices. The APK
        installs directly on the device.
      </p>

      <ol className="mt-5 grid gap-5 sm:grid-cols-3 sm:gap-4">
        {steps.map((step, index) => (
          <li key={step.title} className="flex min-w-0 gap-3.5">
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary-container text-sm font-bold text-on-secondary-container"
            >
              {index + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-on-surface">
                {step.title}
              </span>
              <span className="mt-1 block text-sm leading-relaxed text-on-surface-variant">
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
