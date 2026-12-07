import { Link } from "react-router-dom";
import { useLatestRelease } from "@/hooks/use-latest-release";
import { formatApkSize } from "@/lib/release";
import { Symbol } from "@/components/ui/Symbol";

interface DownloadSectionProps {
  onOpenDownload: () => void;
}

export function DownloadSection({ onOpenDownload }: DownloadSectionProps) {
  const release = useLatestRelease();
  const primary =
    release.apks.find((a) => a.abi === release.detectedAbi) ?? release.apks[0];
  const size = primary ? formatApkSize(primary.sizeBytes) : "";

  return (
    <section
      aria-labelledby="download-block-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <div
        className="flex flex-col justify-between gap-6 rounded-[32px] p-6 sm:p-10 lg:flex-row lg:items-center"
        style={{
          background: "hsl(var(--md-primary-container))",
          color: "hsl(var(--md-on-primary-container))",
        }}
      >
        <div>
          <h2 id="download-block-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">
            Install Toolz v{release.versionName}
          </h2>
          <p className="mt-2 max-w-xl text-sm opacity-90 sm:text-base">
            {primary
              ? `Recommended build for this device: ${primary.label}${size ? ` (${size})` : ""}. Signed release APK, Android 12+.`
              : "Signed release APKs for arm64-v8a, armeabi-v7a, x86_64, and x86."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {primary ? (
            <a
              href={primary.downloadUrl}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[16px] px-6 py-3 text-sm font-semibold no-underline"
              style={{
                background: "hsl(var(--md-primary))",
                color: "hsl(var(--md-on-primary))",
              }}
            >
              <Symbol name="download" size={20} />
              <span>Download {primary.label}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={onOpenDownload}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-[16px] px-6 py-3 text-sm font-semibold"
              style={{
                background: "hsl(var(--md-primary))",
                color: "hsl(var(--md-on-primary))",
              }}
            >
              <Symbol name="download" size={20} />
              <span>Choose APK build</span>
            </button>
          )}

          <Link
            to="/downloads"
            className="inline-flex min-h-[48px] items-center gap-2 rounded-[16px] px-5 py-3 text-sm font-semibold no-underline"
            style={{
              background: "hsl(var(--md-surface) / 0.22)",
              color: "hsl(var(--md-on-primary-container))",
            }}
          >
            <Symbol name="list_alt" size={18} />
            <span>All releases</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export default DownloadSection;
