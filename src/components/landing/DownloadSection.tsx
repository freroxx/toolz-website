import { Link } from "react-router-dom";
import { m } from "framer-motion";
import { useLatestRelease } from "@/hooks/use-latest-release";
import { useGithubDownloads } from "@/hooks/use-github-downloads";
import { formatApkSize } from "@/lib/release";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { DASH_MOTION } from "@/lib/motion";
import DownloadCounter from "@/components/landing/DownloadCounter";

interface DownloadSectionProps {
  onOpenDownload: () => void;
}

export function DownloadSection({ onOpenDownload }: DownloadSectionProps) {
  const release = useLatestRelease();
  const { totalDownloads, isLoading: isDownloadsLoading } = useGithubDownloads();
  const primary =
    release.apks.find((a) => a.abi === release.detectedAbi) ?? release.apks[0];
  const size = primary ? formatApkSize(primary.sizeBytes) : "";

  return (
    <section
      aria-labelledby="download-block-heading"
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16"
    >
      <ExpressiveReveal>
        <div
          className="relative flex flex-col justify-between gap-6 overflow-hidden rounded-[36px] p-7 sm:p-11 lg:flex-row lg:items-center"
          style={{
            background: "hsl(var(--md-primary-container))",
            color: "hsl(var(--md-on-primary-container))",
          }}
        >
        <div className="relative z-10">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-black/15 px-3 py-1 text-xs font-bold">
            <Symbol name="download" size={14} filled />
            <span>
              {isDownloadsLoading ? (
                "Live release"
              ) : (
                <>
                  <DownloadCounter value={totalDownloads || 0} /> downloads
                </>
              )}
            </span>
          </div>
          <h2 id="download-block-heading" className="scroll-mt-28 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Install Toolz v{release.versionName}
          </h2>
          <p className="mt-2.5 max-w-xl text-sm opacity-90 sm:text-base">
            {primary
              ? `Recommended build for this device: ${primary.label}${size ? ` (${size})` : ""}. Signed release APK, Android 8.0+.`
              : "Signed release APKs for arm64-v8a, armeabi-v7a, x86_64, and x86."}
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-3">
          {primary ? (
            <m.a
              href={primary.downloadUrl}
              whileHover={{ y: -2, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={DASH_MOTION.fast}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-[22px] px-6 py-3 text-sm font-bold no-underline shadow-md"
              style={{
                background: "hsl(var(--md-primary))",
                color: "hsl(var(--md-on-primary))",
              }}
            >
              <Symbol name="download" size={20} filled />
              <span>Download {primary.label}</span>
            </m.a>
          ) : (
            <m.button
              type="button"
              whileHover={{ y: -2, scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              transition={DASH_MOTION.fast}
              onClick={onOpenDownload}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-[22px] px-6 py-3 text-sm font-bold shadow-md"
              style={{
                background: "hsl(var(--md-primary))",
                color: "hsl(var(--md-on-primary))",
              }}
            >
              <Symbol name="download" size={20} filled />
              <span>Choose APK build</span>
            </m.button>
          )}

          <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.96 }} transition={DASH_MOTION.fast}>
            <Link
              to="/downloads"
              className="inline-flex min-h-[52px] items-center gap-2 rounded-[22px] px-5 py-3 text-sm font-bold no-underline"
              style={{
                background: "hsl(var(--md-surface) / 0.25)",
                color: "hsl(var(--md-on-primary-container))",
              }}
            >
              <Symbol name="list_alt" size={18} />
              <span>All releases</span>
            </Link>
          </m.div>
        </div>
        </div>
      </ExpressiveReveal>
    </section>
  );
}

export default DownloadSection;
