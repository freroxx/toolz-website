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
  ExpressiveSectionHeader,
  ExpressiveStateSurface,
  MorphingStatusPill,
  ToolzExpressiveButton,
  ToolzExpressiveTextButton,
  ToolzTonalExpressiveButton,
} from "@/components/toolz";
import ChangelogView from "@/components/landing/ChangelogView";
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

  const versionLabel = latestRelease ? displayVersion(latestRelease.tag_name ?? "") : "";
  const latestPublished = formatPublishedLabel(latestRelease?.published_at);
  const selectedSize = selectedApk ? formatApkSize(selectedApk.sizeBytes) : "";
  const primaryLabel = selectedApk
    ? `Download ${versionLabel} · ${[selectedApk.abi, selectedSize].filter(Boolean).join(" · ")}`
    : "";

  const showStickyBar = Boolean(selectedApk && !isLoading && !isError);

  return (
    <div className="toolz-bg-ambient min-h-screen w-full font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8 sm:px-6 lg:pt-12"
      >
        <h1 className="m3-display-small m3-display-small-emphasized text-on-surface">
          Downloads
        </h1>

        {isLoading ? (
          <ExpressiveCard
            shape="extraLarge"
            role="status"
            className="mt-6 flex flex-col items-center gap-4 px-6 py-16 text-center"
          >
            <ExpressiveContainedLoadingIndicator size={52} label="" />
            <p className="m3-title-medium text-on-surface-variant">Loading releases</p>
          </ExpressiveCard>
        ) : isError ? (
          <ExpressiveStateSurface
            className="mt-6"
            isError
            icon="error"
            title="Could not load releases"
            description="Retry, or open GitHub Releases directly."
            actionLabel={isFetching ? "Retrying" : "Retry"}
            onAction={() => refetch()}
            secondaryAction={
              <ToolzTonalExpressiveButton asChild size="sm">
                <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                  <span>GitHub Releases</span>
                  <Symbol name="open_in_new" size={16} />
                </a>
              </ToolzTonalExpressiveButton>
            }
          />
        ) : safeReleases.length === 0 || !latestRelease ? (
          <ExpressiveStateSurface
            className="mt-6"
            icon="download"
            title="No releases yet"
            description={`Builds for ${androidVersionLabel(minSdk)} appear here once published.`}
            secondaryAction={
              <ToolzTonalExpressiveButton asChild size="sm">
                <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                  <span>GitHub Releases</span>
                  <Symbol name="open_in_new" size={16} />
                </a>
              </ToolzTonalExpressiveButton>
            }
          />
        ) : (
          <>
            {/* Single calm download card */}
            <ExpressiveCard shape="extraLargeIncreased" className="mt-5 p-5 sm:p-8">
              <section aria-labelledby="latest-release-heading">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2
                        id="latest-release-heading"
                        className="m3-display-medium m3-display-medium-emphasized text-on-surface"
                      >
                        {versionLabel}
                      </h2>
                      <MorphingStatusPill text="Latest" tone="primary" filled />
                      {latestRelease.prerelease && (
                        <MorphingStatusPill text="Pre-release" tone="tertiary" />
                      )}
                    </div>
                    {latestPublished && (
                      <p className="m3-body-medium mt-1 text-on-surface-variant">
                        {latestPublished}
                      </p>
                    )}
                  </div>

                  {!isDownloadsLoading && !isDownloadsError && (
                    <div className="text-left sm:text-right">
                      <span className="sr-only">
                        {totalDownloads.toLocaleString()} total downloads
                      </span>
                      <span
                        aria-hidden="true"
                        className="block font-display text-3xl font-extrabold leading-none tabular-nums text-primary-ink sm:text-4xl"
                      >
                        <DownloadCounter value={totalDownloads || 0} duration={1.8} />
                      </span>
                      <span className="m3-body-small mt-1 block text-on-surface-variant">
                        downloads
                      </span>
                    </div>
                  )}
                </div>

                {selectedApk ? (
                  <>
                    <div className="mt-6">
                      <span id="abi-selector-heading" className="sr-only">
                        Choose APK build
                      </span>
                      <AbiSelector
                        apks={latestApks}
                        detectedAbi={detectedAbi}
                        selectedAbi={selectedApk.abi}
                        onSelect={setSelectedAbi}
                        headingId="abi-selector-heading"
                      />
                    </div>

                    <div className="mt-6 flex flex-wrap items-center gap-3">
                      <ToolzExpressiveButton asChild size="lg" glass className="w-full sm:w-auto">
                        <a href={selectedApk.downloadUrl}>
                          <Symbol name="download" size={20} filled />
                          <span>{primaryLabel}</span>
                        </a>
                      </ToolzExpressiveButton>
                      <ToolzExpressiveTextButton asChild size="md">
                        <a
                          href={latestRelease.html_url || RELEASES_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>GitHub</span>
                          <Symbol name="open_in_new" size={16} />
                        </a>
                      </ToolzExpressiveTextButton>
                    </div>
                  </>
                ) : (
                  <ExpressiveInfoBanner
                    className="mt-6"
                    tone="info"
                    icon="info"
                    message="No APK files attached to this release."
                    action={
                      <ToolzTonalExpressiveButton asChild size="sm">
                        <a
                          href={latestRelease.html_url || RELEASES_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>View on GitHub</span>
                          <Symbol name="open_in_new" size={16} />
                        </a>
                      </ToolzTonalExpressiveButton>
                    }
                  />
                )}
              </section>
            </ExpressiveCard>

            {/* Supporting sections: release notes + history on left, details + install on right */}
            <div className="mt-8 grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_310px]">
              <div className="grid min-w-0 gap-7">
                {latestRelease.body && (
                  <ExpressiveDisclosure
                    asCard
                    shape="extraLarge"
                    headingTag="h2"
                    summaryClassName="px-5 py-4"
                    contentClassName="px-5 pb-5 pt-0"
                    summary={
                      <span className="m3-title-medium m3-title-medium-emphasized text-on-surface">
                        Release notes · {versionLabel}
                      </span>
                    }
                  >
                    <div className="border-t border-outline-variant/25 pt-4">
                      <ChangelogView raw={latestRelease.body} />
                    </div>
                  </ExpressiveDisclosure>
                )}

                {previousReleases.length > 0 && (
                  <section aria-labelledby="previous-releases-heading">
                    <ExpressiveSectionHeader
                      id="previous-releases-heading"
                      title="Previous releases"
                      leadingIcon="history"
                      accent
                      className="mb-1.5"
                      trailing={
                        <ToolzExpressiveTextButton asChild size="sm">
                          <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
                            <span>All</span>
                            <Symbol name="open_in_new" size={15} />
                          </a>
                        </ToolzExpressiveTextButton>
                      }
                    />
                    <ExpressiveCard
                      shape="extraLarge"
                      className="divide-y divide-outline-variant/25"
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
                )}
              </div>

              <div className="grid min-w-0 gap-7 lg:sticky lg:top-24">
                <DownloadDetails minSdk={minSdk} license={license} packageId={packageId} />
                <InstallGuidance minSdk={minSdk} />
              </div>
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
