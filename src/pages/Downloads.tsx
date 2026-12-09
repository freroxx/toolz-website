import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { useGithubDownloads, useGithubReleases } from "@/hooks/use-github-downloads";
import { abiFromAssetName, detectAbi, formatApkSize } from "@/lib/release";
import { appManifest } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import DownloadCounter from "@/components/landing/DownloadCounter";
import ChangelogView from "@/components/landing/ChangelogView";

const Downloads = () => {
  const { data: releases, isLoading, isError, refetch } = useGithubReleases();
  const { totalDownloads, isLoading: isDownloadsLoading } = useGithubDownloads();
  const detectedAbi = detectAbi();
  const safeReleases = Array.isArray(releases)
    ? releases.filter((r) => !r.draft)
    : [];

  return (
    <div className="min-h-screen w-full" style={{ background: "hsl(var(--md-surface))" }}>
      <ControlRailNav />

      <main id="main-content" className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl">
              Releases and APK builds
            </h1>
            <p className="mt-2 text-sm text-on-surface-variant sm:text-base">
              Android 8.0+ (API {appManifest.app.minSdk}). Recommended ABI for this device:{" "}
              <strong className="font-semibold text-on-surface">{detectedAbi}</strong>.
            </p>
            <div
              className="mt-5 inline-flex items-center gap-4 rounded-[28px] px-6 py-4"
              style={{
                background: "hsl(var(--md-primary-container))",
                color: "hsl(var(--md-on-primary-container))",
              }}
            >
              <Symbol name="download" size={34} filled />
              <div>
                <p className="text-4xl font-extrabold leading-none tracking-tight tabular-nums">
                  {isDownloadsLoading ? (
                    <span className="text-2xl font-bold opacity-70">Counting…</span>
                  ) : (
                    <DownloadCounter value={totalDownloads || 0} duration={2} />
                  )}
                </p>
                <p className="mt-1.5 text-sm font-semibold opacity-80">
                  Total downloads, live from GitHub
                </p>
              </div>
            </div>
          </div>
          <a
            href="https://github.com/freroxx/toolz/releases"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-4 py-2 text-sm font-medium no-underline"
            style={{
              background: "hsl(var(--md-surface-container))",
              color: "hsl(var(--md-on-surface))",
            }}
          >
            <Symbol name="open_in_new" size={18} />
            <span>GitHub Releases</span>
          </a>
        </div>

        <div className="mt-8 space-y-6">
          {isLoading ? (
            <div
              className="rounded-[28px] p-8 text-sm text-on-surface-variant"
              style={{ background: "hsl(var(--md-surface-container-low))" }}
            >
              Loading releases from /api/releases...
            </div>
          ) : isError ? (
            <div
              className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] p-8"
              style={{ background: "hsl(var(--md-surface-container-low))" }}
            >
              <div>
                <h2 className="text-base font-semibold text-on-surface">
                  Could not load GitHub releases
                </h2>
                <p className="mt-1 text-sm text-on-surface-variant">
                  Retry the request or download directly from GitHub Releases.
                </p>
              </div>
              <button
                type="button"
                onClick={() => refetch()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[16px] px-4 py-2 text-sm font-semibold"
                style={{
                  background: "hsl(var(--md-primary-container))",
                  color: "hsl(var(--md-on-primary-container))",
                }}
              >
                <Symbol name="refresh" size={18} />
                <span>Retry</span>
              </button>
            </div>
          ) : safeReleases.length === 0 ? (
            <div
              className="rounded-[28px] p-8 text-sm text-on-surface-variant"
              style={{ background: "hsl(var(--md-surface-container-low))" }}
            >
              No releases published yet.
            </div>
          ) : (
            safeReleases.map((rel, idx) => {
              const apks = (rel.assets ?? []).filter((a) => abiFromAssetName(a.name));
              const totalHits = apks.reduce((sum, a) => sum + (Number(a.download_count) || 0), 0);
              return (
                <article
                  key={rel.tag_name}
                  className="rounded-[28px] p-6 sm:p-8"
                  style={{
                    background: "hsl(var(--md-surface-container-low))",
                    border: "1px solid hsl(var(--md-outline-variant) / 0.55)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-2xl font-bold text-on-surface">{rel.tag_name}</h2>
                      {idx === 0 && (
                        <span
                          className="rounded-[32px] px-3 py-1 text-xs font-semibold"
                          style={{
                            background: "hsl(var(--md-primary-container))",
                            color: "hsl(var(--md-on-primary-container))",
                          }}
                        >
                          Latest
                        </span>
                      )}
                      {rel.prerelease && (
                        <span
                          className="rounded-[32px] px-3 py-1 text-xs font-semibold"
                          style={{
                            background: "hsl(var(--md-tertiary-container))",
                            color: "hsl(var(--md-on-tertiary-container))",
                          }}
                        >
                          Pre-release
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-on-surface-variant">
                      {rel.published_at
                        ? new Date(rel.published_at).toLocaleDateString("en-US", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })
                        : ""}
                      {totalHits > 0 ? ` · ${totalHits.toLocaleString()} downloads` : ""}
                    </div>
                  </div>

                  {apks.length > 0 && (
                    <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                      {apks.map((asset) => {
                        const abi = abiFromAssetName(asset.name);
                        const recommended = abi === detectedAbi;
                        const size = formatApkSize(asset.size);
                        return (
                          <a
                            key={asset.name}
                            href={asset.browser_download_url}
                            className="flex min-h-[56px] items-center justify-between gap-3 rounded-[16px] px-4 py-3 no-underline transition-colors hover:bg-surface-container-high"
                            style={{
                              background: recommended
                                ? "hsl(var(--md-primary-container) / 0.45)"
                                : "hsl(var(--md-surface-container))",
                              border: recommended
                                ? "1px solid hsl(var(--md-primary) / 0.5)"
                                : "1px solid hsl(var(--md-outline-variant) / 0.4)",
                            }}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-sm font-semibold text-on-surface">
                                <span className="truncate">{abi ?? asset.name}</span>
                                {recommended && (
                                  <span className="text-xs font-medium text-primary-ink">
                                    Recommended
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-on-surface-variant">
                                {size}
                                {asset.download_count > 0
                                  ? ` · ${asset.download_count.toLocaleString()} downloads`
                                  : ""}
                              </div>
                            </div>
                            <Symbol name="download" size={20} className="shrink-0 text-on-surface" />
                          </a>
                        );
                      })}
                    </div>
                  )}

                  {rel.body && (
                    <div
                      className="mt-5 border-t pt-5"
                      style={{ borderColor: "hsl(var(--md-outline-variant) / 0.4)" }}
                    >
                      <ChangelogView body={rel.body} />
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
