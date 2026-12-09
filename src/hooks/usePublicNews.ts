import { useEffect, useState } from 'react';
import type { NewsItem } from '@/lib/news-schema';

/**
 * Public Toolz News feed (`GET /api/news?all=1` — published + time-valid,
 * no version filtering). Used by the home section and the /news page.
 * Distinguishes feed failure (`unavailable`) from a genuinely empty feed
 * so the UI can be honest about breakage.
 *
 * Shared module cache: home teaser + /news mount fetch once per page-load.
 * Polls the cheap `news-version` counter every 60 s and refetches only when
 * the generation (or next transition hint) moves — deletes/edits land
 * without a full reload.
 */
type CacheState = { items: NewsItem[]; v: number; transition: string | null; at: number };
let sharedCache: CacheState | null = null;
let sharedPromise: Promise<CacheState> | null = null;
// Only the newest fetch may write the shared cache; a slow earlier request
// (poll racing a manual refresh) must not resurrect stale items.
let feedSeq = 0;

async function fetchFeed(): Promise<CacheState> {
  const seq = ++feedSeq;
  // no-store: a heuristically-cached empty feed once made /news look
  // permanently empty; this payload is tiny, freshness wins.
  const res = await fetch('/api/news?all=1', { cache: 'no-store' });
  const data = (await res.json().catch(() => null)) as { news?: NewsItem[]; degraded?: boolean; v?: unknown; nextTransitionAt?: unknown } | null;
  if (!res.ok || !data || !Array.isArray(data.news) || data.degraded) throw new Error('unavailable');
  const v = typeof data.v === 'number' ? data.v : -1;
  const transition = typeof data.nextTransitionAt === 'string' ? data.nextTransitionAt : null;
  const state: CacheState = { items: data.news, v, transition, at: Date.now() };
  if (seq === feedSeq) sharedCache = state;
  return sharedCache ?? state;
}

function cachedFeed(): Promise<CacheState> {
  if (sharedCache) return Promise.resolve(sharedCache);
  if (!sharedPromise) {
    const pending = fetchFeed().finally(() => {
      if (sharedPromise === pending) sharedPromise = null;
    });
    sharedPromise = pending;
  }
  return sharedPromise;
}

export function usePublicNews(pollMs = 60_000) {
  const [items, setItems] = useState<NewsItem[]>(() => sharedCache?.items ?? []);
  const [loading, setLoading] = useState(() => sharedCache == null);
  const [unavailable, setUnavailable] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number>(() => sharedCache?.at ?? 0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    (async () => {
      try {
        const cached = await cachedFeed();
        if (cancelled) return;
        setItems(cached.items);
        setUpdatedAt(cached.at);
      } catch {
        if (!cancelled && sharedCache == null) setUnavailable(true);
        else if (!cancelled && sharedCache) { setItems(sharedCache.items); setUpdatedAt(sharedCache.at); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    // Poll the tiny version counter; refetch the full feed only on change.
    // Also wakes at nextTransitionAt so scheduled/expiring items flip on time.
    if (pollMs > 0) {
      timer = setInterval(async () => {
        try {
          const res = await fetch('/api/news?action=version', { cache: 'no-store' });
          const data = (await res.json().catch(() => null)) as { v?: unknown; nextTransitionAt?: unknown } | null;
          if (!res.ok || !data) return;
          const rv = typeof data.v === 'number' ? data.v : -1;
          const rt = typeof data.nextTransitionAt === 'string' ? data.nextTransitionAt : null;
          const cur = sharedCache;
          const changed = !cur || (rv >= 0 && rv !== cur.v) || rt !== cur.transition;
          // Scheduled transition due: the version counter doesn't move on time
          // transitions, so refetch when we pass the hinted time.
          const due = cur?.transition ? Date.parse(cur.transition) <= Date.now() : false;
          if (changed || due) {
            const fresh = await fetchFeed();
            if (!cancelled) { setItems(fresh.items); setUpdatedAt(fresh.at); setUnavailable(false); }
          }
        } catch { /* keep stale cache; next tick retries */ }
      }, pollMs);
    }
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [pollMs]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const fresh = await fetchFeed();
      setItems(fresh.items);
      setUpdatedAt(fresh.at);
      setUnavailable(false);
    } catch {
      // A failed retry must not replace a working cached list with the
      // error card; only a cache-less failure is "unavailable".
      if (sharedCache) {
        setItems(sharedCache.items);
        setUpdatedAt(sharedCache.at);
      } else {
        setUnavailable(true);
      }
    } finally {
      setRefreshing(false);
    }
  };

  return { items, loading, unavailable, updatedAt, refreshing, refresh };
}

export function formatNewsDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
