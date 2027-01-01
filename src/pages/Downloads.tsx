import { useState } from "react";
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
import {
  ExpressiveCard,
  ExpressiveContainedLoadingIndicator,
  ExpressiveDisclosure,
  ExpressiveInfoBanner,
  ExpressiveMetricTile,
  ExpressiveSectionHeader,
  ExpressiveStateSurface,
  MorphingStatusPill,
  ToolzExpressiveButton,
  ToolzExpressiveTextButton,
  ToolzTonalExpressiveButton,
  ToolzWavyLinearProgressIndicator,
} from "@/components/toolz";
import ChangelogView from "@/components/landing/ChangelogView";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
import { AbiSelector } from "@/components/downloads/AbiSelector";
import { DownloadDetails } from "@/components/downloads/DownloadDetails";
import { ReleaseHistoryRow } from "@/components/downloads/ReleaseHistoryRow";
import { StickyDownloadBar } from "@/components/downloads/StickyDownloadBar";
import { InstallGuidance } from "@/components/downloads/InstallGuidance";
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

function displayVersion(tag: string): string {
  const version = versionFromTag(tag);
  return version ? `v${version}` : tag;
}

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
  const [selectedAbi, setSelectedAbi] = useState<Abi | null>(null);

  const detectedAbi = detectAbi();
  const { minSdk, license, packageId } = appManifest.app;

  const safeReleases = Array.isArray(releases)
    ? releases.filter((release) => !release.draft)
    : [];
  const latestRelease = pickLatestRelease(safeReleases);
  const previousReleases = latestRelease
    ? safeReleases.filter((release) => release !== latestRelease)
    : safeReleases;

  const latestApks = latestRelease ? mapAssetsToApks(latestRelease.assets ?? []) : [];
  const selectedApk =
    latestApks.find((apk) => apk.abi === selectedAbi) ??
    latestApks.find((apk) => apk.abi === detectedAbi) ??
    latestApks[0];

  const versionLabel = latestRelease
    ? displayVersion(latestRelease.tag_name ?? "")
    : "";
  const latestPublished = formatPublishedLabel(latestRelease?.published_at);
  const selectedSize = selectedApk ? formatApkSize(selectedApk.sizeBytes) : "";
  const primaryLabel = selectedApk
    ? `Download ${versionLabel} APK (${[selectedApk.abi, selectedSize]
        .filter(Boolean)
        .join(" · ")})`
    : "";

  const showStickyBar = Boolean(selectedApk && !isLoading && !isError);

  return (
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-12 lg:px-8 lg:pt-16"
      >
        <ExpressiveReveal>
          <div className="flex flex-wrap items-center gap-2">
            <MorphingStatusPill icon="android" text={androidVersionLabel(minSdk)} tone="secondary" />
            <MorphingStatusPill icon="balance" text={license} tone="neutral" />
            {latestPublished && (
              <MorphingStatusPill icon="schedule" text={`Updated ${latestPublished}`} tone="neutral" />
            )}
          </div>
          <h1 className="m3-headline-large m3-headline-large-emphasized mt-3.5 text-balance text-on-surface">
            Download Toolz
          </h1>
          <p className="m3-body-large mt-2 max-w-2xl text-pretty text-on-surface-variant">
            Signed Android APK builds published directly from GitHub Releases. Pick the ABI matching your phone to install or update.
          </p>
        </ExpressiveReveal>

        {isLoading ? (
          <ExpressiveCard
            shape="extraLargeIncreased"
            className="mt-6 flex flex-col items-center gap-5 px-6 py-16 text-center sm:mt-8 sm:px-10 sm:py-20"
            role="status"
          >
            <ExpressiveContainedLoadingIndicator size={56} label="" />
            <div className="max-w-sm">
              <p className="m3-title-large m3-title-large-emphasized text-on-surface">
                Loading releases
              </p>
              <p className="m3-body-medium mt-1.5 text-on-surface-variant">
                Fetching the latest APK builds and download count from GitHub.
              </p>
            </div>
            <div className="w-full max-w-xs">
              <ToolzWavyLinearProgressIndicator ariaLabel="Loading releases" height={6} />
            </div>
          </ExpressiveCard>
        ) : isError ? (
          <ExpressiveStateSurface
            className="mt-6 sm:mt-8"
            isError
            icon="error"
            title="Could not load GitHub releases"
            description="GitHub did not return the release list, so APK builds and the download total are unavailable here. Retry the request, or open GitHub Releases."
            actionLabel={isFetching ? "Retrying" : "Retry"}
            onAction={() => refetch()}
            secondaryAction={
              <ToolzTonalExpressiveButton asChild size="sm">
                <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                  <Symbol name="open_in_new" size={16} />
                  <span>GitHub Releases</span>
                </a>
              </ToolzTonalExpressiveButton>
            }
          />
        ) : safeReleases.length === 0 || !latestRelease ? (
          <ExpressiveStateSurface
            className="mt-6 sm:mt-8"
            icon="download"
            title="No releases published yet"
            description={`Check back soon. Builds for ${androidVersionLabel(minSdk)} will appear here once published.`}
            secondaryAction={
              <ToolzTonalExpressiveButton asChild size="sm">
                <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                  <span>All releases on GitHub</span>
                  <Symbol name="open_in_new" size={16} />
                </a>
              </ToolzTonalExpressiveButton>
            }
          />
        ) : (
          <>
            <ExpressiveReveal delay={0.04} className="mt-6 min-w-0 sm:mt-8">
              <ExpressiveCard
                shape="extraLargeIncreased"
                className="p-6 sm:p-8 lg:p-10"
              >
                <section aria-labelledby="latest-release-heading">
                  <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2
                          id="latest-release-heading"
                          className="m3-display-medium m3-display-medium-emphasized min-w-0 text-on-surface [overflow-wrap:anywhere] [font-size:clamp(2.25rem,7vw,4rem)]"
                        >
                          {versionLabel}
                        </h2>
                        <MorphingStatusPill icon="new_releases" text="Latest" tone="primary" filled />
                        {latestRelease.prerelease && (
                          <MorphingStatusPill text="Pre-release" tone="tertiary" />
                        )}
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-on-surface-variant sm:text-base">
                        {isDownloadsLoading
                          ? "Loading download total from GitHub"
                          : isDownloadsError
                            ? "GitHub download counts could not be loaded"
                            : "Total APK downloads across published releases, live from GitHub"}
                      </p>
                    </div>

                    <div className="min-w-0 lg:text-right">
                      <p className="font-display text-on-surface">
                        {isDownloadsLoading ? (
                          <span className="block text-[clamp(2.5rem,9vw,4.25rem)] font-extrabold leading-none tracking-tight opacity-70">
                            Counting
                          </span>
                        ) : isDownloadsError ? (
                          <span className="block text-[clamp(2rem,8vw,3.5rem)] font-extrabold leading-none tracking-tight opacity-70">
                            Unavailable
                          </span>
                        ) : (
                          <>
                            <span className="sr-only">
                              {totalDownloads.toLocaleString()} total downloads
                            </span>
                            <span
                              aria-hidden="true"
                              className="block text-[clamp(3rem,11vw,5.25rem)] font-extrabold leading-none tracking-tight tabular-nums text-primary-ink"
                            >
                              <DownloadCounter value={totalDownloads || 0} duration={2.2} />
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Real derived release metrics */}
                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3.5">
                    <ExpressiveMetricTile
                      icon="sell"
                      label="Current version"
                      value={versionLabel}
                    />
                    <ExpressiveMetricTile
                      icon="memory"
                      label="APK builds"
                      value={latestApks.length}
                    />
                    <ExpressiveMetricTile
                      icon="history"
                      label="Releases"
                      value={safeReleases.length}
                    />
                    <ExpressiveMetricTile
                      icon="download"
                      label="This release"
                      value={apkDownloadTotal(latestRelease).toLocaleString()}
                    />
                  </div>

                  {selectedApk ? (
                    <>
                      <ExpressiveSectionHeader
                        as="h3"
                        id="abi-selector-heading"
                        title="Choose your APK build"
                        subtitle={`Detected architecture: ${detectedAbi || "Select below"}`}
                        leadingIcon="developer_board"
                        accent
                        className="mt-8 px-0 sm:mt-9"
                      />
                      <div className="mt-3 sm:mt-4">
                        <AbiSelector
                          apks={latestApks}
                          detectedAbi={detectedAbi}
                          selectedAbi={selectedApk.abi}
                          onSelect={setSelectedAbi}
                          headingId="abi-selector-heading"
                        />
                      </div>

                      <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center">
                        <ToolzExpressiveButton asChild size="lg" glass className="w-full sm:w-auto">
                          <a href={selectedApk.downloadUrl}>
                            <Symbol name="download" size={20} filled className="shrink-0" />
                            <span>{primaryLabel}</span>
                          </a>
                        </ToolzExpressiveButton>
                        <ToolzTonalExpressiveButton asChild size="lg" glass className="w-full sm:w-auto">
                          <a
                            href={latestRelease.html_url || RELEASES_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span>GitHub release {versionLabel}</span>
                            <Symbol name="open_in_new" size={18} />
                          </a>
                        </ToolzTonalExpressiveButton>
                      </div>
                    </>
                  ) : (
                    <ExpressiveInfoBanner
                      className="mt-8"
                      tone="info"
                      icon="info"
                      title="No APK downloads in this release"
                      message="Published builds for this release may be listed directly on GitHub."
                      action={
                        <ToolzTonalExpressiveButton asChild size="sm">
                          <a
                            href={latestRelease.html_url || RELEASES_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span>GitHub release {versionLabel}</span>
                            <Symbol name="open_in_new" size={16} />
                          </a>
                        </ToolzTonalExpressiveButton>
                      }
                    />
                  )}
                </section>
              </ExpressiveCard>
            </ExpressiveReveal>

            {latestRelease.body && (
              <ExpressiveReveal delay={0.06} className="mt-6 min-w-0">
                <ExpressiveDisclosure
                  asCard
                  shape="extraLarge"
                  headingTag="h2"
                  summaryClassName="px-6 py-5 sm:px-8"
                  contentClassName="px-4 pb-5 sm:px-6 sm:pb-6"
                  summary={
                    <span className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-surface-container-high text-primary-ink"
                      >
                        <Symbol name="article" size={20} />
                      </span>
                      <span className="min-w-0">
                        <span className="m3-title-large m3-title-large-emphasized block text-on-surface">
                          Changelog for {versionLabel}
                        </span>
                        <span className="m3-body-small block text-on-surface-variant">
                          Expand to read release notes
                        </span>
                      </span>
                    </span>
                  }
                >
                  <ExpressiveCard
                    compactGlass
                    shape="large"
                    className="bg-surface-container/75 p-5 sm:p-6"
                  >
                    <div className="max-w-[46rem]">
                      <ChangelogView raw={latestRelease.body} />
                    </div>
                  </ExpressiveCard>
                </ExpressiveDisclosure>
              </ExpressiveReveal>
            )}

            <div className="mt-10 flex flex-col gap-8 sm:mt-12 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-x-8 lg:gap-y-10">
              <ExpressiveReveal delay={0.06} className="min-w-0 lg:col-start-1 lg:row-start-1">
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
                    <ExpressiveSectionHeader
                      id="previous-releases-heading"
                      title="Previous releases"
                      subtitle={`${previousReleases.length} archived ${previousReleases.length === 1 ? "release" : "releases"}`}
                      leadingIcon="history"
                      accent
                      className="mb-3 px-1"
                      trailing={
                        <ToolzExpressiveTextButton asChild size="sm">
                          <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                            <span>All releases</span>
                            <Symbol name="open_in_new" size={16} />
                          </a>
                        </ToolzExpressiveTextButton>
                      }
                    />
                    <ExpressiveCard
                      shape="extraLarge"
                      className="divide-y divide-outline-variant/35"
                    >
                      {previousReleases.map((release) => (
                        <ReleaseHistoryRow
                          key={release.tag_name}
                          tagName={release.tag_name}
                          isPrerelease={release.prerelease}
                          publishedLabel={formatPublishedLabel(release.published_at)}
                          totalHits={apkDownloadTotal(release)}
                          apks={mapAssetsToApks(release.assets ?? [])}
                          body={release.body ?? ""}
                          detectedAbi={detectedAbi}
                        />
                      ))}
                    </ExpressiveCard>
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
