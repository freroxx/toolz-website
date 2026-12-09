import { Link } from "react-router-dom";
import { m } from "framer-motion";
import { useLatestRelease } from "@/hooks/use-latest-release";
import { formatApkSize } from "@/lib/release";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { PRESS_SPRING } from "@/lib/motion";

interface StartHereSectionProps {
  onOpenDownload: () => void;
}

export function StartHereSection({ onOpenDownload }: StartHereSectionProps) {
  const release = useLatestRelease();
  const primary =
    release.apks.find((a) => a.abi === release.detectedAbi) ?? release.apks[0];
  const size = primary ? formatApkSize(primary.sizeBytes) : "";
  const isMatch = Boolean(primary && primary.abi === release.detectedAbi);

  const hairline = "hsl(var(--md-outline-variant) / 0.35)";
  const detectedLine = release.isLoading
    ? "Checking the latest release for this device."
    : primary && isMatch
      ? `For this device: ${primary.label} build${size ? ` (${size})` : ""}.`
      : primary
        ? "Pick the build for your phone in the download dialog."
        : "Signed APKs are available for arm64-v8a, armeabi-v7a, x86_64 and x86.";

  return (
    <section
      id="start-here"
      tabIndex={-1}
      aria-labelledby="start-here-heading"
      className="mx-auto max-w-6xl scroll-mt-20 px-4 focus:outline-none sm:px-6"
    >
      <ExpressiveReveal>
        <div
          className="rounded-[28px] p-6 sm:p-10"
          style={{
            background: "hsl(var(--md-surface-container-low))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.4)",
          }}
        >
          <h2
            id="start-here-heading"
            className="font-display text-3xl font-extrabold leading-[1.12] tracking-[-0.016em] text-on-surface sm:text-4xl sm:leading-[1.08]"
          >
            New to Toolz? Install in a minute.
          </h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-on-surface-variant sm:text-base">
            Three steps, done once. After that, Toolz updates itself in-app.
          </p>

          <ol className="mt-4">
            <li style={{ borderColor: hairline }} className="flex min-w-0 gap-4 border-b py-5 sm:gap-5">
              <span
                aria-hidden="true"
                className="font-display grid h-11 w-11 shrink-0 place-items-center rounded-full text-base font-extrabold"
                style={{
                  background: "hsl(var(--md-primary))",
                  color: "hsl(var(--md-on-primary))",
                }}
              >
                1
              </span>
              <div className="min-w-0">
                <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-on-surface">
                  <Symbol name="download" size={20} className="shrink-0 text-primary-ink" filled />
                  <span>Download the APK for your phone</span>
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-on-surface-variant">
                  Tap Download below. The dialog picks the build matched to this device, and you
                  can switch architecture there if you need to.
                </p>
                <p
                  aria-live="polite"
                  className="mt-3 inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[16px] px-3 py-2 text-xs font-semibold text-on-surface"
                  style={{ background: "hsl(var(--md-surface-container-high))" }}
                >
                  <Symbol name="smartphone" size={16} className="shrink-0 text-primary-ink" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{detectedLine}</span>
                </p>
              </div>
            </li>

            <li style={{ borderColor: hairline }} className="flex min-w-0 gap-4 border-b py-5 sm:gap-5">
              <span
                aria-hidden="true"
                className="font-display grid h-11 w-11 shrink-0 place-items-center rounded-full text-base font-extrabold"
                style={{
                  background: "hsl(var(--md-surface-container-high))",
                  color: "hsl(var(--md-on-surface))",
                }}
              >
                2
              </span>
              <div className="min-w-0">
                <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-on-surface">
                  <Symbol name="settings" size={20} className="shrink-0 text-primary-ink" />
                  <span>Allow installs from your browser</span>
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-on-surface-variant">
                  Android asks once, usually when you open the downloaded file. Allow installs
                  from your browser or files app in Settings, then tap Install.
                </p>
              </div>
            </li>

            <li className="flex min-w-0 gap-4 py-5 sm:gap-5">
              <span
                aria-hidden="true"
                className="font-display grid h-11 w-11 shrink-0 place-items-center rounded-full text-base font-extrabold"
                style={{
                  background: "hsl(var(--md-surface-container-high))",
                  color: "hsl(var(--md-on-surface))",
                }}
              >
                3
              </span>
              <div className="min-w-0">
                <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-on-surface">
                  <Symbol name="widgets" size={20} className="shrink-0 text-primary-ink" />
                  <span>Open Toolz</span>
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-on-surface-variant">
                  No account, no ads. Open the app and start with any tool from the dashboard.
                </p>
              </div>
            </li>
          </ol>

          <div style={{ borderColor: hairline }} className="flex flex-wrap items-center gap-3 border-t pt-6">
            <m.button
              type="button"
              onClick={onOpenDownload}
              whileTap={{ scale: 0.96 }}
              transition={PRESS_SPRING}
              className="shape-morph-fast inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-full px-7 py-3.5 text-sm font-bold active:rounded-[8px] active:brightness-95 max-sm:flex-1 [@media(hover:hover)]:hover:brightness-[1.06]"
              style={{
                background: "hsl(var(--md-primary))",
                color: "hsl(var(--md-on-primary))",
              }}
            >
              <Symbol name="download" size={20} filled />
              <span>
                {release.isLoading || release.isError
                  ? "Download Toolz APK"
                  : `Download v${release.versionName} APK`}
              </span>
            </m.button>
            <Link
              to="/downloads"
              className="shape-morph-fast inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-surface-container-high px-6 py-3.5 text-sm font-semibold text-on-surface no-underline active:rounded-[8px] active:brightness-95 max-sm:flex-1 [@media(hover:hover)]:hover:bg-surface-container-highest"
              style={{ border: "1px solid hsl(var(--md-outline-variant) / 0.55)" }}
            >
              <Symbol name="list_alt" size={19} />
              <span>View all releases</span>
            </Link>
          </div>
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default StartHereSection;
