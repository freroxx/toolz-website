import { useEffect, useState } from "react";
import { appManifest } from "@/lib/tools-catalog";
import {
  builtInSkins,
  buildOfficialSkins,
  normaliseSkin,
  registerIconPresets,
  type SiteSkin,
} from "@/lib/skins";

// Upgrade the preset lookup with the manifest's tuned theme colours and
// tags (including presets newer than the seeded flat colours), then build
// the featured row and official preset skins from the same manifest every
// other catalog surface reads. Synchronous: a stored preset or featured
// selection resolves on first render, before the community feed lands.
registerIconPresets(appManifest.iconPresets);
const official = buildOfficialSkins(appManifest.skins, appManifest.iconPresets);
const baseSkins: SiteSkin[] =
  official.featured.length > 0 ? [...official.featured, ...official.presets] : builtInSkins;

interface SkinFeed {
  skins?: unknown;
  degraded?: boolean;
  count?: number;
}

interface FeedState {
  community: SiteSkin[];
  degraded: boolean;
  loading: boolean;
}

let cache: FeedState | null = null;
let inFlight: Promise<FeedState> | null = null;
// Bumped on refresh so a slow earlier fetch cannot write stale data into
// the cache after a newer one, or clear the newer in-flight pointer.
let generation = 0;

async function fetchSkins(): Promise<FeedState> {
  const res = await fetch("/api/skins", { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as SkinFeed | null;
  if (!res.ok || !data || !Array.isArray(data.skins)) {
    throw new Error("skins feed unavailable");
  }
  const community = data.skins
    .map((item) => normaliseSkin(item as Record<string, unknown>, "community"))
    .filter((skin): skin is SiteSkin => skin !== null);
  return { community, degraded: data.degraded === true, loading: false };
}

function load(): Promise<FeedState> {
  if (cache) return Promise.resolve(cache);
  if (!inFlight) {
    const gen = generation;
    const pending = fetchSkins()
      .then((state) => {
        if (gen === generation) cache = state;
        return state;
      })
      .finally(() => {
        if (inFlight === pending) inFlight = null;
      });
    inFlight = pending;
  }
  return inFlight;
}

/**
 * Published skins from the app's public feed. Fail-open: if `/api/skins` is
 * unreachable or degraded, the picker still shows the looks the app ships.
 */
export function useSkins() {
  const [state, setState] = useState<FeedState>(() =>
    cache ?? { community: [], degraded: false, loading: true }
  );
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((next) => {
        if (!cancelled) setState(next);
      })
      .catch(() => {
        if (!cancelled) setState({ community: [], degraded: true, loading: false });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const refresh = () => {
    generation += 1;
    cache = null;
    inFlight = null;
    setState((prev) => ({ ...prev, loading: true, degraded: false }));
    setReloadTick((t) => t + 1);
  };

  // Drop base ids, and de-duplicate within the feed itself: a repeated
  // id would render two tiles with the same React key for one skin.
  const seen = new Set(baseSkins.map((skin) => skin.id));
  const community: SiteSkin[] = [];
  for (const skin of state.community) {
    if (seen.has(skin.id)) continue;
    seen.add(skin.id);
    community.push(skin);
  }

  return {
    skins: [...baseSkins, ...community],
    featured: official.featured,
    presets: official.presets,
    community,
    included: baseSkins,
    loading: state.loading,
    degraded: state.degraded,
    refresh,
  };
}
