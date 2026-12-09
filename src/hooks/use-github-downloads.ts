import { useQuery } from "@tanstack/react-query";

export interface GithubAsset {
  name: string;
  download_count: number;
  size: number;
  browser_download_url: string;
}

export interface GithubRelease {
  tag_name: string;
  name: string;
  body: string;
  prerelease: boolean;
  draft: boolean;
  published_at: string;
  assets: GithubAsset[];
  html_url: string;
}

async function fetchReleases(): Promise<GithubRelease[]> {
  try {
    const proxyRes = await fetch("/api/releases", { headers: { Accept: "application/json" } });
    if (proxyRes.ok) {
      const payload = await proxyRes.json();
      if (Array.isArray(payload?.releases)) {
        return payload.releases;
      }
    }
  } catch {
    /* fall through to direct GitHub in local dev */
  }
  const res = await fetch("https://api.github.com/repos/freroxx/toolz/releases", {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error("Failed to fetch releases");
  return res.json();
}

export function useGithubReleases() {
  return useQuery({
    queryKey: ["github-releases"],
    queryFn: fetchReleases,
    staleTime: 1000 * 60 * 10,
    retry: 1,
  });
}

export function useGithubDownloads() {
  const { data: releases, isLoading, isError, refetch, isFetching } = useGithubReleases();

  const safeReleases = Array.isArray(releases) ? releases : [];

  const totalDownloads = safeReleases.reduce((acc, release) => {
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const releaseDownloads = assets.reduce((sum, asset) => sum + (Number(asset.download_count) || 0), 0);
    return acc + releaseDownloads;
  }, 0);

  return {
    totalDownloads,
    isLoading,
    isError,
    isFetching,
    refetch,
    releases: safeReleases,
    data: totalDownloads // for backward compatibility with existing components
  };
}
