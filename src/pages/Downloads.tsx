import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { useGithubDownloads, useGithubReleases } from "@/hooks/use-github-downloads";
import { ABI_HINT, abiFromAssetName, androidVersionLabel, detectAbi, formatApkSize, mapAssetsToApks, pickLatestRelease } from "@/lib/release";
import { appManifest } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import DownloadCounter from "@/components/landing/DownloadCounter";
import ChangelogView from "@/components/landing/ChangelogView";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
const PRESS =
  "transition-[background-color,color,transform] duration-200 ease-out active:scale-[0.97] motion-reduce:active:scale-100";

const Downloads = () => {
  const { data: releases, isLoading, isError, isFetching, refetch } = useGithubReleases();
  const { totalDownloads, isLoading: isDownloadsLoading, isError: isDownloadsError } = useGithubDownloads();
  const detectedAbi = detectAbi();
  const safeReleases = Array.isArray(releases)
    ? releases.filter((r) => !r.draft)
    : [];
  // "Latest" follows the shared definition used by the in-app update dialog:
  // newest stable when one exists, so a newer pre-release never wears both
  // the Latest and Pre-release badges at once.
  const latestTag = pickLatestRelease(safeReleases)?.tag_name;

  return (
    <div className="min-h-screen w-full bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:py-16">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-extrabold leading-tight tracking-tight text-balance sm:text-4xl">
              Releases and APK builds
            </h1>
            <p className="mt-2.5 max-w-xl text-pretty text-sm leading-relaxed text-on-surface-variant sm:text-base">
              {androidVersionLabel(appManifest.app.minSdk)} (API {appManifest.app.minSdk}). Recommended ABI for this device:{" "}
              <strong className="font-semibold text-on-surface">{detectedAbi}</strong>.
            </p>
            <div className="mt-6 inline-flex max-w-full items-center gap-4 rounded-[24px] border border-primary/20 bg-primary-container px-5 py-4 text-on-primary-container shadow-sm sm:rounded-[28px] sm:px-6">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary">
                <Symbol name="download" size={20} filled />
              </span>
              <div className="min-w-0">
                <p className="text-3xl font-extrabold leading-none tracking-tight tabular-nums sm:text-4xl">
                  {isDownloadsLoading ? (
                    <span className="text-xl font-bold opacity-70 sm:text-2xl">Counting</span>
                  ) : isDownloadsError ? (
                    <span className="text-xl font-bold opacity-70 sm:text-2xl">Unavailable</span>
                  ) : (
                    <>
                      <span className="sr-only">
                        {totalDownloads.toLocaleString()} total downloads
                      </span>
                      <span aria-hidden="true">
                        <DownloadCounter value={totalDownloads || 0} duration={2} />
                      </span>
                    </>
                  )}
                </p>
                <p className="mt-1.5 text-sm font-medium opacity-80">
                  {isDownloadsError ? "Live total could not be loaded" : "Total downloads, live from GitHub"}
                </p>
              </div>
            </div>
          </div>
          <a
            href="https://github.com/freroxx/toolz/releases"
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 self-start rounded-full border border-outline-variant/60 bg-surface-container px-5 py-2 text-sm font-medium text-on-surface no-underline sm:self-auto [@media(hover:hover)]:hover:bg-surface-container-high ${FOCUS} ${PRESS}`}
          >
            <Symbol name="open_in_new" size={18} />
            <span>GitHub Releases</span>
          </a>
        </div>

        <div className="mt-8 space-y-5 sm:mt-10 sm:space-y-6">
          {isLoading ? (
            <>
              <p className="sr-only">Loading releases</p>
              <div className="space-y-5 sm:space-y-6" aria-hidden="true">
                {[0, 1].map((n) => (
                  <div
                    key={n}
                    className="rounded-[28px] border border-outline-variant/50 bg-surface-container-low p-6 sm:p-8"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-7 w-32 animate-pulse rounded-full bg-surface-container-high" />
                      <div className="h-6 w-16 animate-pulse rounded-full bg-surface-container-high" />
                    </div>
                    <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
                      <div className="h-16 animate-pulse rounded-[16px] bg-surface-container" />
                      <div className="h-16 animate-pulse rounded-[16px] bg-surface-container" />
                    </div>
                    <div className="mt-6 space-y-2.5 border-t border-outline-variant/40 pt-5">
                      <div className="h-4 w-3/4 animate-pulse rounded-full bg-surface-container-high" />
                      <div className="h-4 w-1/2 animate-pulse rounded-full bg-surface-container-high" />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : isError ? (
            <div className="flex flex-col gap-5 rounded-[28px] bg-surface-container-low px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div className="flex items-start gap-4">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-error-container text-on-error-container">
                  <Symbol name="error" size={22} />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-on-surface">
                    Could not load GitHub releases
                  </h2>
                  <p className="mt-1 max-w-md text-sm leading-relaxed text-on-surface-variant">
                    Retry the request, or download directly from GitHub Releases.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => refetch()}
                disabled={isFetching}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 self-start rounded-full bg-primary px-5 py-2 text-sm font-semibold text-on-primary disabled:cursor-not-allowed disabled:opacity-60 sm:self-center ${FOCUS} ${PRESS}`}
              >
                <Symbol
                  name="refresh"
                  size={18}
                  className={isFetching ? "animate-spin motion-reduce:animate-none" : undefined}
                />
                <span>{isFetching ? "Retrying…" : "Retry"}</span>
              </button>
            </div>
          ) : safeReleases.length === 0 ? (
            <div className="rounded-[28px] bg-surface-container-low px-6 py-12 text-center sm:py-16">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-secondary-container text-on-secondary-container">
                <Symbol name="download" size={22} />
              </span>
              <h2 className="mt-4 font-display text-lg font-bold text-on-surface">
                No releases published yet
              </h2>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-on-surface-variant">
                Check back soon. Builds for {androidVersionLabel(appManifest.app.minSdk)} will appear here once published.
              </p>
            </div>
          ) : (
            safeReleases.map((rel) => {
              // One row per ABI, ordered by ABI_ORDER, via the shared helper
              // (duplicate-ABI assets collapse to the highest-download entry
              // instead of rendering indistinguishable duplicate rows).
              // totalHits still counts every APK asset, matching the counter.
              const apks = mapAssetsToApks(rel.assets ?? []);
              const totalHits = (rel.assets ?? [])
                .filter((a) => abiFromAssetName(a.name))
                .reduce((sum, a) => sum + (Number(a.download_count) || 0), 0);
              const published = rel.published_at ? new Date(rel.published_at) : null;
              const publishedLabel =
                published && !Number.isNaN(published.getTime())
                  ? published.toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })
                  : "";
              return (
                <article
                  key={rel.tag_name}
                  className={`rounded-[28px] border bg-surface-container-low p-5 sm:p-8 ${
                    rel.tag_name === latestTag ? "border-primary/40" : "border-outline-variant/55"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                      <h2 className="min-w-0 font-display text-2xl font-bold leading-tight text-on-surface [overflow-wrap:anywhere]">
                        {rel.tag_name}
                      </h2>
                      {rel.tag_name === latestTag && (
                        <span className="inline-flex h-6 items-center rounded-full bg-primary-container px-2.5 text-xs font-semibold text-on-primary-container">
                          Latest
                        </span>
                      )}
                      {rel.prerelease && (
                        <span className="inline-flex h-6 items-center rounded-full bg-tertiary-container px-2.5 text-xs font-semibold text-on-tertiary-container">
                          Pre-release
                        </span>
                      )}
                    </div>
                    <div className="text-sm tabular-nums text-on-surface-variant">
                      {publishedLabel}
                      {publishedLabel && totalHits > 0 ? " · " : ""}
                      {totalHits > 0 ? `${totalHits.toLocaleString()} downloads` : ""}
                    </div>
                  </div>

                  {apks.length > 0 ? (
                    <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                      {apks.map((asset) => {
                        const { abi } = asset;
                        const recommended = abi === detectedAbi;
                        const meta = [
                          formatApkSize(asset.sizeBytes),
                          ABI_HINT[abi],
                          asset.downloadCount > 0
                            ? `${asset.downloadCount.toLocaleString()} downloads`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ");
                        return (
                          <a
                            key={asset.abi}
                            href={asset.downloadUrl}
                            aria-label={`Download ${abi}${
                              recommended ? ", recommended for this device" : ""
                            }${meta ? `, ${meta}` : ""}`}
                            className={`flex min-h-[56px] items-center justify-between gap-3 rounded-[16px] px-4 py-3 no-underline ${PRESS} ${FOCUS} ${
                              recommended
                                ? "border border-primary/50 bg-primary-container/35 [@media(hover:hover)]:hover:bg-primary-container/50"
                                : "border border-outline-variant/40 bg-surface-container [@media(hover:hover)]:hover:bg-surface-container-high"
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-on-surface">
                                <span className="truncate">{asset.label}</span>
                                {recommended && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold leading-none text-on-primary">
                                    <Symbol name="check" size={12} />
                                    Recommended
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-xs tabular-nums text-on-surface-variant">
                                {meta}
                              </div>
                            </div>
                            <span
                              aria-hidden="true"
                              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${
                                recommended
                                  ? "bg-primary text-on-primary"
                                  : "bg-surface-container-highest text-on-surface-variant"
                              }`}
                            >
                              <Symbol name="download" size={18} />
                            </span>
                          </a>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-5 text-sm text-on-surface-variant">
                      No APK downloads in this release.
                    </p>
                  )}

                  {rel.body && (
                    <div className="mt-6 border-t border-outline-variant/40 pt-6">
                      <ChangelogView raw={rel.body} />
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </main>

      <ColophonFooter />
    </div>
  );
};

export default Downloads;
