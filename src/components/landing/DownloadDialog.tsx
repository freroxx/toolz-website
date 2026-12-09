import { m } from "framer-motion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLatestRelease } from "@/hooks/use-latest-release";
import { useGithubDownloads } from "@/hooks/use-github-downloads";
import { androidVersionLabel, formatApkSize } from "@/lib/release";
import { appManifest } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";
import DownloadCounter from "@/components/landing/DownloadCounter";
import ChangelogView from "@/components/landing/ChangelogView";

interface DownloadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * M3 Expressive download sheet: recommended ABI build, other ABI chips,
 * live total download counter, and fading-edge scrollable release notes.
 */
const DownloadDialog = ({ open, onOpenChange }: DownloadDialogProps) => {
  const release = useLatestRelease();
  const { totalDownloads, isLoading: isDownloadsLoading, isError: isDownloadsError } = useGithubDownloads();

  const primary =
    release.apks.find((a) => a.abi === release.detectedAbi) ?? release.apks[0];
  const others = release.apks.filter((a) => a !== primary);
  const isMatch = primary && primary.abi === release.detectedAbi;
  const primarySize = primary ? formatApkSize(primary.sizeBytes) : "";
  // While loading, versionName is still the hook's last-resort fallback,
  // and on total error it may not describe any real release. Show it only
  // once a source has actually answered.
  const showVersion = !release.isLoading && !release.isError;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="inset-x-0 bottom-0 top-auto flex h-[92dvh] w-full max-w-xl translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-[28px] border-0 bg-transparent p-0 shadow-none focus:outline-none data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom sm:inset-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:h-auto sm:max-h-[86vh] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px] [&>button]:hidden">
        <m.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            y: DASH_MOTION.spatial,
            opacity: DASH_MOTION.effects,
          }}
          className="flex h-full w-full flex-col overflow-hidden"
          style={{
            background: "hsl(var(--md-surface-container-low))",
            border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
            borderRadius: "inherit",
          }}
        >
          {/* Header */}
          <div
            className="flex shrink-0 items-start justify-between gap-4 border-b px-6 pb-4 pt-6"
            style={{ borderColor: "hsl(var(--md-outline-variant) / 0.35)" }}
          >
            <div className="min-w-0">
              <DialogTitle asChild>
                <h2 className="font-display text-2xl font-extrabold leading-[1.15] tracking-[-0.014em] text-on-surface">
                  Download Toolz
                </h2>
              </DialogTitle>
              <DialogDescription className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-medium text-on-surface-variant">
                <span>{androidVersionLabel(appManifest.app.minSdk)} (API {appManifest.app.minSdk})</span>
                {showVersion && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">v{release.versionName}</span>
                  </>
                )}
                {!isDownloadsError && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 font-bold"
                      style={{
                        background: "hsl(var(--md-surface-container-high))",
                        color: "hsl(var(--md-on-surface))",
                      }}
                    >
                      <Symbol name="download" size={14} filled />
                      {isDownloadsLoading ? (
                        <>
                          <span className="sr-only">Loading download count</span>
                          <span aria-hidden="true">...</span>
                        </>
                      ) : (
                        <span>
                          <DownloadCounter value={totalDownloads || 0} /> downloads
                        </span>
                      )}
                    </span>
                  </>
                )}
              </DialogDescription>
            </div>
            <m.button
              type="button"
              whileTap={{ scale: 0.9 }}
              transition={PRESS_SPRING}
              onClick={() => onOpenChange(false)}
              aria-label="Close download sheet"
              className="shape-morph-fast grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-container text-on-surface-variant active:rounded-[8px] active:brightness-95 [@media(hover:hover)]:hover:bg-surface-container-high"
            >
              <Symbol name="close" size={20} />
            </m.button>
          </div>

          {/* Scrollable Body with fading edges */}
          <div className="fade-edge-y min-h-0 flex-1 overflow-y-auto px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
            <div className="space-y-8">
              {/* Primary build */}
              {release.isLoading ? (
                <div
                  className="h-[152px] animate-pulse rounded-[28px]"
                  style={{ background: "hsl(var(--md-surface-container-high))" }}
                />
              ) : primary ? (
                <div
                  className="rounded-[28px] p-6"
                  style={{
                    background: "hsl(var(--md-primary-container))",
                    color: "hsl(var(--md-on-primary-container))",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
                      style={{ background: "hsl(var(--md-on-primary-container) / 0.10)" }}
                    >
                      {isMatch && <Symbol name="check" size={13} />}
                      {isMatch ? "Recommended for this device" : "Latest release build"}
                    </span>
                    <span className="text-xs font-semibold opacity-80">Signed APK</span>
                  </div>

                  <p className="font-display mt-3 text-xl font-extrabold leading-snug tracking-[-0.01em]">{primary.label}</p>
                  <p className="mt-1 text-sm opacity-85">
                    {release.abiHint(primary.abi)}
                    {primarySize ? ` · ${primarySize}` : ""}
                  </p>

                  <m.a
                    href={primary.downloadUrl}
                    whileTap={{ scale: 0.97 }}
                    transition={PRESS_SPRING}
                    className="shape-morph-fast mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[20px] px-5 py-3.5 text-sm font-bold no-underline active:rounded-[8px] active:brightness-95 [@media(hover:hover)]:hover:brightness-[1.06]"
                    style={{
                      background: "hsl(var(--md-primary))",
                      color: "hsl(var(--md-on-primary))",
                    }}
                  >
                    <Symbol name="download" size={20} filled />
                    <span>Download v{release.versionName}</span>
                  </m.a>
                  <p className="mt-3 text-xs leading-relaxed opacity-85">
                    Android will ask you to allow installing from your browser. Toolz updates
                    itself in-app afterwards, checking a signed manifest first and failing closed
                    if it does not match.
                  </p>
                </div>
              ) : (
                <a
                  href={release.releasesPageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[52px] items-center gap-3 rounded-[22px] p-5 no-underline transition-[filter] duration-150 active:brightness-95 [@media(hover:hover)]:hover:brightness-105"
                  style={{
                    background: "hsl(var(--md-surface-container))",
                    color: "hsl(var(--md-on-surface-variant))",
                  }}
                >
                  <Symbol name="warning" size={20} className="shrink-0" />
                  <span className="text-sm">
                    Could not load release files.{" "}
                    <span className="font-bold underline" style={{ color: "hsl(var(--md-primary))" }}>
                      Open GitHub Releases
                    </span>
                  </span>
                </a>
              )}

              {/* Other ABI builds */}
              {others.length > 0 && (
                <section aria-labelledby="download-others-heading">
                  <h3
                    id="download-others-heading"
                    className="text-sm font-bold text-on-surface"
                  >
                    Other architectures
                  </h3>
                  <p className="mt-1 text-xs text-on-surface-variant">
                    Android rejects mismatched ABIs safely, so you can try another build if needed.
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {others.map((apk) => {
                      const size = formatApkSize(apk.sizeBytes);
                      return (
                        <m.a
                          key={apk.abi}
                          href={apk.downloadUrl}
                          whileTap={{ scale: 0.97 }}
                          transition={PRESS_SPRING}
                          className="shape-morph-fast flex min-h-[52px] items-center justify-between gap-3 rounded-[18px] bg-surface-container px-4 py-3 text-on-surface no-underline active:rounded-[8px] active:brightness-95 [@media(hover:hover)]:hover:bg-surface-container-high"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-sm font-bold">{apk.label}</div>
                            {size && (
                              <div className="text-xs text-on-surface-variant">{size}</div>
                            )}
                          </div>
                          <Symbol name="download" size={18} className="shrink-0 text-primary-ink" />
                        </m.a>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Release notes */}
              {release.changelog && (
                <section aria-labelledby="download-notes-heading">
                  <div className="flex items-center justify-between gap-2">
                    <h3 id="download-notes-heading" className="text-sm font-bold text-on-surface">
                      What&apos;s new in v{release.versionName}
                    </h3>
                    <a
                      href={release.releasesPageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] min-w-11 shrink-0 items-center justify-center gap-1 px-2 text-xs font-semibold no-underline transition-[filter] duration-150 active:brightness-90 [@media(hover:hover)]:hover:brightness-110"
                      style={{ color: "hsl(var(--md-primary))" }}
                    >
                      <span>GitHub</span>
                      <Symbol name="open_in_new" size={14} />
                    </a>
                  </div>
                  <div
                    className="mt-3 rounded-[22px] p-5 text-sm text-on-surface-variant"
                    style={{ background: "hsl(var(--md-surface-container))" }}
                  >
                    <ChangelogView markdown={release.changelog} />
                  </div>
                </section>
              )}
            </div>
          </div>
        </m.div>
      </DialogContent>
    </Dialog>
  );
};

export default DownloadDialog;
