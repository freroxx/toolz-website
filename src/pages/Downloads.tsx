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
import DownloadCounter from "@/components/landing/DownloadCounter";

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

/** Generic guidance per ABI, rendered only for ABIs that ship in the
 * selected release. The selector component owns the options; the page
 * owns this sentence beside them. */
const ABI_GUIDANCE: Partial<Record<Abi, string>> = {
  "arm64-v8a": "arm64-v8a fits most Android phones today.",
  "armeabi-v7a": "Choose armeabi-v7a only for an older 32-bit device.",
  x86_64: "Choose x86_64 only for a 64-bit emulator.",
  x86: "Choose x86 only for a 32-bit emulator.",
};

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

  const detectedBuildPresent = latestApks.some((apk) => apk.abi === detectedAbi);
  const abiGuidanceText = latestApks
    .map((apk) => ABI_GUIDANCE[apk.abi])
    .filter(Boolean)
    .join(" ");

  const showStickyBar = Boolean(selectedApk && !isLoading && !isError);

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-12 lg:px-8 lg:pt-16"
      >
        {/* The page title stays a quiet line. The version in the hero below
            is the display object, so the title never competes with it. */}
        <ExpressiveReveal>
          <h1 className="m3-headline-medium m3-headline-medium-emphasized text-balance text-on-surface">
            Download Toolz
          </h1>
        </ExpressiveReveal>

        {isLoading ? (
          <>
            <p className="sr-only">Loading releases</p>
            <div
              aria-hidden="true"
              className="mt-6 flex flex-col sm:mt-8"
            >
              <div className="rounded-[40px] bg-surface-container-low p-6 sm:p-8 lg:p-12">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="h-14 w-56 animate-pulse rounded-full bg-surface-container-high sm:h-20 sm:w-72" />
                  <div className="h-6 w-16 animate-pulse rounded-full bg-surface-container-high" />
                </div>
                <div className="mt-5 h-4 w-2/3 max-w-md animate-pulse rounded-full bg-surface-container-high" />
                <div className="mt-10 h-7 w-52 animate-pulse rounded-full bg-surface-container-high sm:mt-11" />
                <div className="mt-4 grid gap-2.5 sm:mt-5 sm:grid-cols-2">
                  <div className="h-16 animate-pulse rounded-[20px] bg-surface-container" />
                  <div className="h-16 animate-pulse rounded-[20px] bg-surface-container" />
                </div>
                <div className="mt-8 h-16 w-full animate-pulse rounded-full bg-surface-container sm:w-96" />
              </div>
              <div className="mt-6 rounded-[32px] bg-surface-container-low px-6 py-6 sm:mt-8 sm:px-8 lg:px-12">
                <div className="h-7 w-56 animate-pulse rounded-full bg-surface-container-high" />
                <div className="mt-5 space-y-3">
                  <div className="h-4 w-full animate-pulse rounded-full bg-surface-container-high" />
                  <div className="h-4 w-5/6 animate-pulse rounded-full bg-surface-container-high" />
                  <div className="h-4 w-2/3 animate-pulse rounded-full bg-surface-container-high" />
                </div>
              </div>
              <div className="mt-14 flex flex-col gap-12 sm:mt-20 sm:gap-14 lg:mt-24 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-12 lg:gap-y-14">
                <div className="h-80 rounded-[28px] bg-surface-container-low sm:h-48 lg:col-start-1 lg:row-start-1 lg:h-52" />
                <div className="h-72 rounded-[28px] bg-surface-container-low md:mx-auto md:w-full md:max-w-2xl lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:mx-0 lg:max-w-none lg:h-96" />
                <div className="space-y-3 lg:col-start-1 lg:row-start-2">
                  <div className="h-16 animate-pulse rounded-[24px] bg-surface-container-low" />
                  <div className="h-16 animate-pulse rounded-[24px] bg-surface-container-low" />
                </div>
              </div>
            </div>
          </>
        ) : isError ? (
          <div className="mt-6 flex flex-col gap-6 rounded-[40px] bg-surface-container-low px-6 py-8 sm:mt-8 sm:p-10 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-error-container text-on-error-container">
                <Symbol name="error" size={22} />
              </span>
              <div className="min-w-0">
                <h2 className="m3-headline-small text-on-surface">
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
                className={`inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto ${FOCUS_RING}`}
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
                className={`inline-flex min-h-[56px] w-full items-center justify-center gap-2 rounded-full bg-surface-container px-5 py-2 text-sm font-medium text-on-surface no-underline sm:w-auto [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS_RING}`}
              >
                <Symbol name="open_in_new" size={18} />
                <span>GitHub Releases</span>
              </m.a>
            </div>
          </div>
        ) : safeReleases.length === 0 || !latestRelease ? (
          <div className="mt-6 rounded-[40px] bg-surface-container-low px-6 py-12 text-center sm:mt-8 sm:py-16">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
              <Symbol name="download" size={22} />
            </span>
            <h2 className="m3-headline-small mt-5 text-on-surface">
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
            {/* The hero is the download decision in one surface: the version
                at display size, one quiet meta line, the build choice, and
                the single filled download action. The changelog that used
                to live inside this surface now sits below it as its own
                tonal block, so the hero ends at the action. */}
            <ExpressiveReveal delay={0.04} className="mt-6 min-w-0 sm:mt-8">
              <section
                aria-labelledby="latest-release-heading"
                className="rounded-[40px] bg-surface-container-low p-6 sm:p-8 lg:p-12"
              >
                {/* The counter leads: one huge animated total, landed
                    exactly, with the sr-only final value for AT. */}
                <div className="min-w-0">
                  <p className="font-display text-on-surface">
                    {isDownloadsLoading ? (
                      <span className="block text-[clamp(3rem,12vw,6.5rem)] font-extrabold leading-none tracking-tight opacity-70">
                        Counting
                      </span>
                    ) : isDownloadsError ? (
                      <span className="block text-[clamp(2.5rem,10vw,5rem)] font-extrabold leading-none tracking-tight opacity-70">
                        Unavailable
                      </span>
                    ) : (
                      <>
                        <span className="sr-only">
                          {totalDownloads.toLocaleString()} total downloads
                        </span>
                        <span
                          aria-hidden="true"
                          className="block text-[clamp(3.5rem,14vw,7.5rem)] font-extrabold leading-none tracking-tight tabular-nums"
                        >
                          <DownloadCounter value={totalDownloads || 0} duration={2.2} />
                        </span>
                      </>
                    )}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-on-surface-variant sm:mt-3 sm:text-base">
                    {isDownloadsLoading
                      ? "Loading the total from GitHub"
                      : isDownloadsError
                        ? "GitHub download counts could not be loaded"
                        : "total downloads, live from GitHub"}
                  </p>
                </div>

                <div className="mt-8 flex flex-wrap items-start gap-x-4 gap-y-2 sm:mt-10">
                  <h2
                    id="latest-release-heading"
                    className="m3-display-medium m3-display-medium-emphasized min-w-0 text-on-surface [overflow-wrap:anywhere] [font-size:clamp(2rem,7vw,3.75rem)]"
                  >
                    {versionLabel}
                  </h2>
                  <span className="flex flex-wrap gap-2 pt-1.5 sm:pt-3 lg:pt-5">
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
                  <p className="mt-3 max-w-2xl text-sm leading-relaxed tabular-nums text-on-surface-variant sm:mt-4 sm:text-base">
                    {latestMeta}
                  </p>
                )}

                {selectedApk ? (
                  <>
                    <h3
                      id="abi-selector-heading"
                      className="m3-headline-medium m3-headline-medium-emphasized mt-9 text-on-surface sm:mt-11"
                    >
                      Choose your APK build
                    </h3>
                    <div className="mt-4 sm:mt-5">
                      <AbiSelector
                        apks={latestApks}
                        detectedAbi={detectedAbi}
                        selectedAbi={selectedApk.abi}
                        onSelect={setSelectedAbi}
                        headingId="abi-selector-heading"
                      />
                      {(detectedBuildPresent || abiGuidanceText) && (
                        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-on-surface-variant sm:mt-5">
                          {detectedBuildPresent && selectedApk && (
                            <>
                              This device was detected as{" "}
                              <strong className="font-semibold text-on-surface">
                                {detectedAbi}
                              </strong>
                              {selectedApk.abi === detectedAbi
                                ? ", and that build is selected."
                                : "."}{" "}
                            </>
                          )}
                          {abiGuidanceText}
                        </p>
                      )}
                    </div>

                    {/* One filled accent per viewport: the download. The
                        GitHub release link is a quiet tonal button that
                        never competes with it. */}
                    <div className="mt-8 flex flex-col gap-3 sm:mt-9 sm:flex-row sm:flex-wrap sm:items-center">
                      <m.a
                        href={selectedApk.downloadUrl}
                        whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                        transition={PRESS_SPRING}
                        className={`shape-morph-fast inline-flex min-h-16 w-full items-center justify-center gap-2.5 rounded-full bg-primary px-8 py-3.5 text-center text-base font-bold text-on-primary no-underline active:rounded-[8px] active:brightness-95 sm:w-auto ${FOCUS_RING}`}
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
                        className={`shape-morph-fast inline-flex min-h-[56px] items-center justify-center gap-2 rounded-full bg-surface-container px-6 py-3 text-sm font-semibold text-on-surface no-underline active:rounded-[8px] sm:text-base [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS_RING}`}
                      >
                        <span>GitHub release {versionLabel}</span>
                        <Symbol name="open_in_new" size={18} />
                      </m.a>
                    </div>
                  </>
                ) : (
                  <div className="mt-9 flex flex-col gap-4 rounded-[24px] bg-surface-container p-5 sm:mt-11 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <p className="max-w-md text-sm leading-relaxed text-on-surface-variant sm:text-base">
                      No APK downloads in this release. Published builds for
                      this release may be listed on GitHub.
                    </p>
                    <m.a
                      href={latestRelease.html_url || RELEASES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      whileTap={reduceMotion ? undefined : { scale: 0.96 }}
                      transition={PRESS_SPRING}
                      className={`inline-flex min-h-[56px] shrink-0 items-center justify-center gap-2 rounded-full bg-surface-container-high px-5 py-3 text-sm font-semibold text-on-surface no-underline [@media(hover:hover)]:hover:bg-surface-container-highest ${FOCUS_RING}`}
                    >
                      <span>GitHub release {versionLabel}</span>
                      <Symbol name="open_in_new" size={18} />
                    </m.a>
                  </div>
                )}
              </section>
            </ExpressiveReveal>

            {/* Latest changelog as its own expandable tonal block under the
                hero. Inner padding matches the hero so both surfaces share
                one text edge, and the smaller gap above it groups it with
                the download decision instead of the sections below. */}
            {latestRelease.body && (
              <ExpressiveReveal delay={0.06} className="mt-6 min-w-0 sm:mt-8">
                <section
                  aria-labelledby={latestChangelogButtonId}
                  className="rounded-[32px] bg-surface-container-low px-6 py-6 sm:px-8 sm:py-7 lg:px-12"
                >
                  <button
                    type="button"
                    id={latestChangelogButtonId}
                    aria-expanded={latestChangelogOpen}
                    aria-controls={latestChangelogId}
                    onClick={() => setLatestChangelogOpen((value) => !value)}
                    className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[16px] text-left ${FOCUS_RING}`}
                  >
                    <span className="m3-headline-small text-on-surface">
                      Changelog for {versionLabel}
                    </span>
                    <m.span
                      aria-hidden="true"
                      initial={false}
                      animate={{ rotate: latestChangelogOpen ? 180 : 0 }}
                      transition={reduceMotion ? { duration: 0 } : DASH_MOTION.fast}
                      className="grid h-10 w-10 shrink-0 place-items-center text-on-surface-variant"
                    >
                      <Symbol name="expand_more" size={22} />
                    </m.span>
                  </button>
                  <ChangelogExpander
                    id={latestChangelogId}
                    open={latestChangelogOpen}
                    labelledBy={latestChangelogButtonId}
                  >
                    <div className="max-w-[46rem]">
                      <ChangelogView raw={latestRelease.body} />
                    </div>
                  </ChangelogExpander>
                </section>
              </ExpressiveReveal>
            )}

            {/* Below the hero, sections separate by whitespace and tonal
                steps, not by a stack of identical bordered cards. DOM
                order is the job order on mobile and tablet (install,
                details, history); on desktop the grid places the details
                ledger in a sticky right rail beside install and history. */}
            <div className="mt-14 flex flex-col gap-12 sm:mt-20 sm:gap-14 lg:mt-24 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-12 lg:gap-y-14">
              <ExpressiveReveal
                delay={0.06}
                className="min-w-0 lg:col-start-1 lg:row-start-1"
              >
                <InstallGuidance minSdk={minSdk} />
              </ExpressiveReveal>

              <ExpressiveReveal
                delay={0.08}
                className={`min-w-0 md:mx-auto md:w-full md:max-w-2xl lg:col-start-2 lg:row-start-1 lg:mx-0 lg:max-w-none lg:self-start lg:sticky lg:top-24 ${
                  previousReleases.length > 0 ? "lg:row-span-2" : ""
                }`}
              >
                <DownloadDetails minSdk={minSdk} license={license} packageId={packageId} />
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
                        className="m3-headline-small m3-headline-small-emphasized text-on-surface"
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
                    <div className="mt-6 divide-y divide-outline-variant/40 border-y border-outline-variant/40">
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
