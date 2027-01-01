import { Link } from "react-router-dom";
import { useLatestRelease } from "@/hooks/use-latest-release";
import { useGithubDownloads } from "@/hooks/use-github-downloads";
import { androidVersionLabel, formatApkSize } from "@/lib/release";
import { appManifest } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { ToolzExpressiveButton, ToolzTonalExpressiveButton } from "@/components/toolz";
import DownloadCounter from "@/components/landing/DownloadCounter";

interface DownloadSectionProps {
  onOpenDownload: () => void;
}

export function DownloadSection({ onOpenDownload }: DownloadSectionProps) {
  const release = useLatestRelease();
  const { totalDownloads, isLoading: isDownloadsLoading, isError: isDownloadsError } = useGithubDownloads();
  const primary =
    release.apks.find((a) => a.abi === release.detectedAbi) ?? release.apks[0];
  const isMatch = Boolean(primary && primary.abi === release.detectedAbi);
  const size = primary ? formatApkSize(primary.sizeBytes) : "";

  return (
    <section
      aria-labelledby="download-block-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <ExpressiveReveal>
        <div
          className="relative flex flex-col justify-between gap-6 overflow-hidden rounded-[28px] p-6 sm:p-10 lg:flex-row lg:items-center"
          style={{
            background: "hsl(var(--md-primary-container))",
            color: "hsl(var(--md-on-primary-container))",
          }}
        >
        <div className="relative z-10">
          <h2 id="download-block-heading" className="font-display scroll-mt-28 text-3xl font-extrabold leading-[1.12] tracking-[-0.016em] sm:text-4xl sm:leading-[1.08]">
            Install Toolz{release.isLoading || release.isError ? "" : ` v${release.versionName}`}
          </h2>
          <p className="mt-3 max-w-xl text-sm opacity-90 sm:text-base">
            {primary
              ? `${isMatch ? "Recommended build for this device" : "Latest release build"}: ${primary.label}${size ? ` (${size})` : ""}. Signed release APK, ${androidVersionLabel(appManifest.app.minSdk)}.`
              : "Signed release APKs for arm64-v8a, armeabi-v7a, x86_64, and x86."}
            {isDownloadsLoading || isDownloadsError ? null : (
              <>
                {" "}
                <DownloadCounter value={totalDownloads || 0} /> downloads and counting.
              </>
            )}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-3">
          {primary ? (
            <ToolzExpressiveButton asChild size="lg" glass className="max-sm:flex-1">
              <a href={primary.downloadUrl}>
                <Symbol name="download" size={20} filled />
                <span>Download {primary.label}</span>
              </a>
            </ToolzExpressiveButton>
          ) : (
            <ToolzExpressiveButton size="lg" glass onClick={onOpenDownload} className="max-sm:flex-1">
              <Symbol name="download" size={20} filled />
              <span>Choose APK build</span>
            </ToolzExpressiveButton>
          )}

          <ToolzTonalExpressiveButton
            asChild
            size="lg"
            glass
            className="max-sm:flex-1 bg-surface/25 text-on-primary-container"
          >
            <Link to="/downloads">
              <Symbol name="list_alt" size={18} />
              <span>All releases</span>
            </Link>
          </ToolzTonalExpressiveButton>
        </div>
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default DownloadSection;
