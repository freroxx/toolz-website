import { useId, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { useGithubDownloads, useGithubReleases } from "@/hooks/use-github-downloads";
import {
  abiFromAssetName,
  androidVersionLabel,
  detectAbi,
  formatApkSize,
  mapAssetsToApks,
  pickLatestRelease,
  versionFromTag,
  type Abi,
  type RawRelease,
} from "@/lib/release";
import { appManifest } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import ChangelogView from "@/components/landing/ChangelogView";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";
import { AbiSelector } from "@/components/downloads/AbiSelector";
import { ChangelogExpander } from "@/components/downloads/ChangelogExpander";
import { DownloadDetails } from "@/components/downloads/DownloadDetails";
import { InstallGuidance } from "@/components/downloads/InstallGuidance";
import { ReleaseHistoryRow } from "@/components/downloads/ReleaseHistoryRow";
import { StickyDownloadBar } from "@/components/downloads/StickyDownloadBar";
import { FOCUS_RING } from "@/components/downloads/styles";

const RELEASES_URL = "https://github.com/freroxx/toolz/releases";

function formatPublishedLabel(iso: string | undefined): string {
  if (!iso) return "";
  const published = new Date(iso);
  if (Number.isNaN(published.getTime())) return "";
  return published.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** "v1.1.8" from a tag; falls back to the raw tag when it has no version. */
function displayVersion(tag: string): string {
  const version = versionFromTag(tag);
  return version ? `v${version}` : tag;
}

/** APK-asset downloads for one release (matches the shared counter helper). */
function apkDownloadTotal(release: RawRelease): number {
  return (release.assets ?? [])
    .filter((asset) => abiFromAssetName(asset.name))
    .reduce((sum, asset) => sum + (Number(asset.download_count) || 0), 0);
}

const Downloads = () => {
  const { data: releases, isLoading, isError, isFetching, refetch } = useGithubReleases();
  const {
    totalDownloads,
    isLoading: isDownloadsLoading,
    isError: isDownloadsError,
  } = useGithubDownloads();
  const reduceMotion = useReducedMotion();
  const [selectedAbi, setSelectedAbi] = useState<Abi | null>(null);
  const [latestChangelogOpen, setLatestChangelogOpen] = useState(true);
  const latestChangelogId = `latest-changelog-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const latestChangelogButtonId = `${latestChangelogId}-button`;

  const detectedAbi = detectAbi();
  const { minSdk, license, packageId } = appManifest.app;

  const safeReleases = Array.isArray(releases)
    ? releases.filter((release) => !release.draft)
    : [];
  // "Latest" follows the shared definition used by the in-app update dialog:
  // newest stable when one exists, so a newer pre-release never wears both
  // the Latest and Pre-release badges at once.
  const latestRelease = pickLatestRelease(safeReleases);
  const previousReleases = latestRelease
    ? safeReleases.filter((release) => release !== latestRelease)
    : safeReleases;

  const latestApks = latestRelease ? mapAssetsToApks(latestRelease.assets ?? []) : [];
  // Preselect this device's ABI when the release ships it; otherwise the
  // first build in ABI order. No "Recommended" marking is invented.
  const selectedApk =
    latestApks.find((apk) => apk.abi === selectedAbi) ??
    latestApks.find((apk) => apk.abi === detectedAbi) ??
    latestApks[0];

  const versionLabel = latestRelease
    ? displayVersion(latestRelease.tag_name ?? "")
    : "";
  const selectedSize = selectedApk ? formatApkSize(selectedApk.sizeBytes) : "";
  const primaryLabel = selectedApk
    ? `Download ${versionLabel} APK (${[selectedApk.abi, selectedSize]
        .filter(Boolean)
        .join(" · ")})`
    : "";
  const latestPublishedLabel = latestRelease
    ? formatPublishedLabel(latestRelease.published_at)
    : "";
  const latestHits = latestRelease ? apkDownloadTotal(latestRelease) : 0;
  const latestMeta = latestRelease
    ? [
        latestPublishedLabel ? `Published ${latestPublishedLabel}` : "",
        `${androidVersionLabel(minSdk)} (API ${minSdk})`,
        selectedSize ? `APK size ${selectedSize}` : "",
        latestHits > 0 ? `${latestHits.toLocaleString()} downloads` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const showStickyBar = Boolean(selectedApk && !isLoading && !isError);

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-12 lg:px-8 lg:pt-14"
      >
        {/* Page title is deliberately quieter than the version it leads to:
            the latest release, when loaded, is the larger display object. */}
        <ExpressiveReveal>
          <div className="min-w-0">
            <h1 className="m3-display-small m3-display-small-emphasized text-balance text-on-surface">
              Download Toolz
            </h1>
            <p className="mt-3 max-w-2xl text-pretty text-base leading-relaxed text-on-surface-variant">
              Releases are published on GitHub. Choose the APK build for
              your device below.
            </p>
          </div>
        </ExpressiveReveal>

        {isLoading ? (
          <>
            <p className="sr-only">Loading releases</p>
            <div
              aria-hidden="true"
              className="mt-8 flex flex-col gap-10 sm:mt-10 lg:mt-12"
            >
              <div className="rounded-[32px] bg-surface-container-low p-6 sm:p-8 md:p-10">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="h-10 w-44 animate-pulse rounded-full bg-surface-container-high sm:h-12 sm:w-56" />
                  <div className="h-6 w-16 animate-pulse rounded-full bg-surface-container-high" />
                </div>
                <div className="mt-5 h-4 w-2/3 max-w-md animate-pulse rounded-full bg-surface-container-high" />
                <div className="mt-9 h-5 w-48 animate-pulse rounded-full bg-surface-container-high" />
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  <div className="h-16 animate-pulse rounded-[20px] bg-surface-container" />
                  <div className="h-16 animate-pulse rounded-[20px] bg-surface-container" />
                </div>
                <div className="mt-6 h-14 w-full animate-pulse rounded-full bg-surface-container sm:w-96" />
              </div>
              <div className="flex flex-col gap-10 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-10 lg:gap-y-12">
                <div className="h-[300px] animate-pulse rounded-[28px] bg-surface-container-low md:mx-auto md:w-full md:max-w-xl lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:mx-0 lg:max-w-none lg:self-start" />
                <div className="h-44 animate-pulse rounded-[28px] bg-surface-container-low lg:col-start-1 lg:row-start-1" />
                <div className="space-y-3 lg:col-start-1 lg:row-start-2">
                  <div className="h-16 animate-pulse rounded-[24px] bg-surface-container-low" />
                  <div className="h-16 animate-pulse rounded-[24px] bg-surface-container-low" />
                </div>
              </div>
            </div>
          </>
        ) : isError ? (
          <div className="mt-8 flex flex-col gap-6 rounded-[32px] bg-surface-container-low px-6 py-8 sm:mt-10 sm:p-10 lg:mt-12 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-error-container text-on-error-container">
                <Symbol name="error" size={22} />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-xl font-bold text-on-surface sm:text-2xl">
                  Could not load GitHub releases
                </h2>
                <p className="mt-1.5 max-w-md text-sm leading-relaxed text-on-surface-variant sm:text-base">
                  GitHub did not return the release list, so APK builds and
                  the download total are unavailable here. Retry the request,
                  or open GitHub Releases. Published APKs are posted there.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0">
              <m.button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                whileTap={reduceMotion || isFetching ? undefined : { scale: 0.96 }}
                transition={PRESS_SPRING}
                className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${FOCUS_RING}`}
              >
                <Symbol
                  name="refresh"
                  size={18}
                  className={isFetching ? "animate-spin motion-reduce:animate-none" : undefined}
                />
                <span>{isFetching ? "Retrying…" : "Retry"}</span>
              </m.button>
              <m.a
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                transition={PRESS_SPRING}
                className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-surface-container px-5 py-2 text-sm font-medium text-on-surface no-underline sm:w-auto [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS_RING}`}
              >
                <Symbol name="open_in_new" size={18} />
                <span>GitHub Releases</span>
              </m.a>
            </div>
          </div>
        ) : safeReleases.length === 0 || !latestRelease ? (
          <div className="mt-8 rounded-[32px] bg-surface-container-low px-6 py-12 text-center sm:mt-10 sm:py-16 lg:mt-12">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
              <Symbol name="download" size={22} />
            </span>
            <h2 className="mt-5 font-display text-xl font-bold text-on-surface sm:text-2xl">
              No releases published yet
            </h2>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-on-surface-variant sm:text-base">
              Check back soon. Builds for {androidVersionLabel(minSdk)} will
              appear here once published.
            </p>
            <m.a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              whileTap={reduceMotion ? undefined : { scale: 0.96 }}
              transition={PRESS_SPRING}
              className={`mt-6 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-surface-container px-5 py-2.5 text-sm font-medium text-on-surface no-underline [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS_RING}`}
            >
              <span>All releases on GitHub</span>
              <Symbol name="open_in_new" size={16} />
            </m.a>
          </div>
        ) : (
          <>
            {/* Latest release as the hero object: it spans the full content
                width so the version, the build choice, and the changelog
                all have room. The details rail moves below it (see the
                grid after this hero) instead of competing beside it. */}
            <ExpressiveReveal delay={0.04} className="mt-8 min-w-0 sm:mt-10 lg:mt-12">
              <section
                aria-labelledby="latest-release-heading"
                className="rounded-[32px] bg-surface-container-low p-6 sm:p-8 md:p-10"
              >
                <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                  <h2
                    id="latest-release-heading"
                    className="m3-display-medium m3-display-medium-emphasized min-w-0 text-on-surface [overflow-wrap:anywhere]"
                  >
                    {versionLabel}
                  </h2>
                  <span className="flex flex-wrap gap-2 pt-2 sm:pt-3.5">
                    <span className="inline-flex h-6 items-center rounded-full bg-primary-container px-2.5 text-xs font-semibold text-on-primary-container">
                      Latest
                    </span>
                    {latestRelease.prerelease && (
                      <span className="inline-flex h-6 items-center rounded-full bg-tertiary-container px-2.5 text-xs font-semibold text-on-tertiary-container">
                        Pre-release
                      </span>
                    )}
                  </span>
                </div>
                {latestMeta && (
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed tabular-nums text-on-surface-variant sm:mt-4 sm:text-[15px]">
                    {latestMeta}
                  </p>
                )}

                {selectedApk ? (
                  <>
                    <h3
                      id="abi-selector-heading"
                      className="mt-8 font-display text-lg font-bold text-on-surface sm:mt-10 sm:text-xl"
                    >
                      Choose your APK build
                    </h3>
                    <div className="mt-4">
                      <AbiSelector
                        apks={latestApks}
                        detectedAbi={detectedAbi}
                        selectedAbi={selectedApk.abi}
                        onSelect={setSelectedAbi}
                        headingId="abi-selector-heading"
                      />
                    </div>

                    {/* One filled accent per viewport: the download. The
                        GitHub release link is a quiet tonal button that
                        never competes with it. */}
                    <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                      <m.a
                        href={selectedApk.downloadUrl}
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={PRESS_SPRING}
                        className={`shape-morph-fast inline-flex min-h-[56px] w-full items-center justify-center gap-2.5 rounded-full bg-primary px-7 py-3.5 text-center text-base font-bold text-on-primary no-underline active:rounded-[8px] active:brightness-95 sm:w-auto ${FOCUS_RING}`}
                      >
                        <Symbol name="download" size={20} filled className="shrink-0" />
                        {reduceMotion ? (
                          <span>{primaryLabel}</span>
                        ) : (
                          <m.span
                            key={selectedApk.abi}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={DASH_MOTION.effects}
                          >
                            {primaryLabel}
                          </m.span>
                        )}
                      </m.a>
                      <m.a
                        href={latestRelease.html_url || RELEASES_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={PRESS_SPRING}
                        className={`shape-morph-fast inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-surface-container px-5 py-3 text-sm font-semibold text-on-surface no-underline active:rounded-[8px] [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS_RING}`}
                      >
                        <span>GitHub release {versionLabel}</span>
                        <Symbol name="open_in_new" size={18} />
                      </m.a>
                    </div>
                  </>
                ) : (
                  <div className="mt-8 flex flex-col gap-4 rounded-[20px] bg-surface-container p-5 sm:mt-10 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <p className="text-sm leading-relaxed text-on-surface-variant sm:text-base">
                      No APK downloads in this release. Published builds for
                      this release may be listed on GitHub.
                    </p>
                    <m.a
                      href={latestRelease.html_url || RELEASES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                      transition={PRESS_SPRING}
                      className={`inline-flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-full bg-surface-container-high px-5 py-3 text-sm font-semibold text-on-surface no-underline [@media(hover:hover)]:hover:bg-surface-container-highest ${FOCUS_RING}`}
                    >
                      <span>GitHub release {versionLabel}</span>
                      <Symbol name="open_in_new" size={18} />
                    </m.a>
                  </div>
                )}

                {latestRelease.body && (
                  <div className="mt-8 border-t border-outline-variant/40 sm:mt-10">
                    <button
                      type="button"
                      id={latestChangelogButtonId}
                      aria-expanded={latestChangelogOpen}
                      aria-controls={latestChangelogId}
                      onClick={() => setLatestChangelogOpen((value) => !value)}
                      className={`flex min-h-[52px] w-full items-center justify-between gap-3 pt-2 text-left ${FOCUS_RING}`}
                    >
                      <span className="text-sm font-semibold text-on-surface sm:text-base">
                        Changelog for {versionLabel}
                      </span>
                      <m.span
                        aria-hidden="true"
                        initial={false}
                        animate={{ rotate: latestChangelogOpen ? 180 : 0 }}
                        transition={
                          reduceMotion ? { duration: 0 } : DASH_MOTION.fast
                        }
                        className="text-on-surface-variant"
                      >
                        <Symbol name="expand_more" size={20} />
                      </m.span>
                    </button>
                    <ChangelogExpander
                      id={latestChangelogId}
                      open={latestChangelogOpen}
                      labelledBy={latestChangelogButtonId}
                    >
                      <div className="max-w-[46rem] pb-2 pt-4">
                        <ChangelogView raw={latestRelease.body} />
                      </div>
                    </ChangelogExpander>
                  </div>
                )}
              </section>
            </ExpressiveReveal>

            {/* Below the hero: trust/details, install, then history, in
                page job order. On desktop the details card becomes a
                sticky rail beside install + history; on tablet it is a
                centered card at a calm measure in the single column; on
                mobile everything stacks in job order. Larger gaps here
                than inside the hero mark the section break. */}
            <div className="mt-10 flex flex-col gap-10 sm:mt-12 lg:mt-14 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-10 lg:gap-y-12">
              <ExpressiveReveal
                delay={0.08}
                className={`min-w-0 md:mx-auto md:w-full md:max-w-xl lg:mx-0 lg:max-w-none lg:col-start-2 lg:row-start-1 lg:self-start lg:sticky lg:top-24 ${
                  previousReleases.length > 0 ? "lg:row-span-2" : ""
                }`}
              >
                <DownloadDetails
                  totalDownloads={totalDownloads}
                  isDownloadsLoading={isDownloadsLoading}
                  isDownloadsError={isDownloadsError}
                  minSdk={minSdk}
                  license={license}
                  packageId={packageId}
                />
              </ExpressiveReveal>

              <ExpressiveReveal
                delay={0.06}
                className="min-w-0 lg:col-start-1 lg:row-start-1"
              >
                <InstallGuidance minSdk={minSdk} />
              </ExpressiveReveal>

              {previousReleases.length > 0 && (
                <ExpressiveReveal
                  delay={0.08}
                  className="min-w-0 lg:col-start-1 lg:row-start-2"
                >
                  <section aria-labelledby="previous-releases-heading">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                      <h2
                        id="previous-releases-heading"
                        className="font-display text-2xl font-bold tracking-tight text-on-surface sm:text-[28px]"
                      >
                        Previous releases
                      </h2>
                      <m.a
                        href={RELEASES_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={PRESS_SPRING}
                        className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-surface-container px-4 py-2 text-sm font-medium text-on-surface no-underline [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS_RING}`}
                      >
                        <span>All releases on GitHub</span>
                        <Symbol name="open_in_new" size={16} />
                      </m.a>
                    </div>
                    <div className="mt-5 space-y-3">
                      {previousReleases.map((release) => (
                        <ReleaseHistoryRow
                          key={release.tag_name}
                          tagName={release.tag_name}
                          isPrerelease={release.prerelease}
                          publishedLabel={formatPublishedLabel(
                            release.published_at
                          )}
                          totalHits={apkDownloadTotal(release)}
                          apks={mapAssetsToApks(release.assets ?? [])}
                          body={release.body ?? ""}
                          detectedAbi={detectedAbi}
                        />
                      ))}
                    </div>
                  </section>
                </ExpressiveReveal>
              )}
            </div>
          </>
        )}
      </main>

      <ColophonFooter />

      {showStickyBar && selectedApk && (
        <>
          <div
            aria-hidden="true"
            className="h-[calc(5.75rem+env(safe-area-inset-bottom))] lg:hidden [@media(max-height:500px)]:hidden"
          />
          <StickyDownloadBar
            versionLabel={versionLabel}
            abi={selectedApk.abi}
            downloadUrl={selectedApk.downloadUrl}
            sizeLabel={selectedSize}
            minSdk={minSdk}
          />
        </>
      )}
    </div>
  );
};

export default Downloads;
