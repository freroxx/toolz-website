import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { m as motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Symbol } from "@/components/ui/Symbol";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { cn } from "@/lib/utils";
import { DASH_MOTION } from "@/lib/motion";
import { Dialog } from "@/components/ui/dialog";
import {
  ToolzExpressiveButton,
  ToolzExpressiveTextButton,
  ToolzOutlinedExpressiveButton,
} from "@/components/toolz";
import {
  AUTO_ENRICH_BACKOFF_MS,
  AUTO_ENRICH_CONCURRENCY,
  AUTO_ENRICH_RETRY_MS,
  AUTO_ENRICH_ROOT_MARGIN,
  AUTO_ENRICH_STAGGER_MS,
  BRANDS,
  FALLBACK_IMG,
  INDEX_PAGE_SIZE,
  MAX_COMPARE,
  PAGE_SIZE,
  buildDevicebotUrl,
  buildSpecApiUrl,
  countsAsNewIndexedSheet,
  deviceKey,
  handleImgError,
  indexKey,
  isInvalidSpecQuery,
  isSpecPayload,
  normalizeDeviceName,
  normalizeSourceSlug,
  payloadDevId,
  payloadMatchesIndex,
  shouldAutoEnrich,
  sourceSlug,
  type CatalogResponse,
  type DevicebotSuggestion,
  type IndexDeviceEntry,
  type SpecPayload,
} from "@/components/spec/spec-data";
import { FOCUS } from "@/components/spec/spec-tokens";
import {
  BrandListItem,
  DeviceEntrySkeleton,
  DeviceRow,
  FilterChip,
  SearchBar,
  StateCard,
  type AutoEnrichStatus,
} from "@/components/spec/spec-ui";
import {
  CompareDialog,
  DeviceEnrichmentDialog,
  SpecDetailsDialog,
} from "@/components/spec/spec-dialogs";

/* Server page size: 60 = two visual pages (PAGE_SIZE 30) per request. That
   halves round trips versus fetching one visual page at a time while
   keeping first paint light, since every payload carries full enriched
   specifications. The sentinel prefetches with an 800px margin, so the
   second visual page is usually already loaded when scrolling reaches it. */
const FETCH_SIZE = 60;

/* Staged paging: enriched spec sheets first (phase "specs", indexLimit 0
   so indexTotal is known from page 1), then raw index slices (phase
   "index") once the enriched set is exhausted. */
type PageParam = { phase: "specs" | "index"; specsOffset: number; indexOffset: number };

type IndexDetailsState = {
  entry: IndexDeviceEntry;
  status: "loading" | "error" | "suggestion";
  payload?: SpecPayload;
  errorMessage?: string;
  sourceUrl?: string;
  suggestions?: DevicebotSuggestion[];
};

type DevicebotEnvelope = { model: string; httpStatus: number; body: unknown };

type CombinedRow =
  | { kind: "spec"; device: SpecPayload }
  | { kind: "index"; entry: IndexDeviceEntry };

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

/* Data-saver connections skip background auto-enrichment entirely; the
   tap dialog stays the only load path (checked per pump start). */
function saveDataEnabled(): boolean {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return conn?.saveData === true;
}

function parseSuggestions(x: unknown): DevicebotSuggestion[] {
  if (!Array.isArray(x)) return [];
  const out: DevicebotSuggestion[] = [];
  for (const item of x) {
    if (!isRecord(item)) continue;
    if (typeof item.name !== "string" || !item.name.trim()) continue;
    if (typeof item.model !== "string" || !item.model.trim()) continue;
    out.push({
      name: item.name,
      model: item.model,
      source_url: typeof item.source_url === "string" ? item.source_url : "",
      image: typeof item.image === "string" ? item.image : "",
    });
  }
  return out;
}

function knownIndexTotal(lastPage: CatalogResponse, pages: CatalogResponse[]): number | undefined {
  if (typeof lastPage.indexTotal === "number") return lastPage.indexTotal;
  return [...pages].reverse().find((p) => typeof p.indexTotal === "number")?.indexTotal;
}

function nextPageParam(
  lastPage: CatalogResponse,
  pages: CatalogResponse[],
  lastParam: PageParam
): PageParam | undefined {
  if (lastParam.phase === "specs") {
    const specsNext =
      (typeof lastPage.offset === "number" ? lastPage.offset : lastParam.specsOffset) +
      lastPage.devices.length;
    const specsExhausted =
      lastPage.devices.length === 0 ||
      (typeof lastPage.total === "number"
        ? specsNext >= lastPage.total
        : lastPage.devices.length < FETCH_SIZE);
    if (!specsExhausted) {
      return { phase: "specs", specsOffset: specsNext, indexOffset: lastParam.indexOffset };
    }
    // Specs exhausted. A present indexTotal of 0 is a valid empty index:
    // end here with both counts. An absent indexTotal (undefined) means
    // the catalog lookup failed, which is retryable: probe the index
    // phase once instead of ending on specs alone.
    const idxTotal = knownIndexTotal(lastPage, pages);
    if (idxTotal === 0) return undefined;
    // Index-phase specs requests start deliberately beyond the end of
    // the specs set (raw fetched count, at least the known total when
    // there is one) so the server returns an empty specs slice instead
    // of re-sending the last specs page; dedupe by device key in the
    // flattened accumulation guards against duplicates regardless.
    const specsBeyondEnd =
      typeof lastPage.total === "number" ? Math.max(specsNext, lastPage.total) : specsNext;
    return { phase: "index", specsOffset: specsBeyondEnd, indexOffset: lastParam.indexOffset };
  }
  const rawIndexCount = Array.isArray(lastPage.indexDevices) ? lastPage.indexDevices.length : 0;
  if (rawIndexCount === 0) return undefined;
  const nextIndexOffset = lastParam.indexOffset + rawIndexCount;
  const idxTotal = knownIndexTotal(lastPage, pages);
  if (typeof idxTotal === "number") {
    return nextIndexOffset < idxTotal
      ? { phase: "index", specsOffset: lastParam.specsOffset, indexOffset: nextIndexOffset }
      : undefined;
  }
  // The single index probe also omitted indexTotal: catalog failure is
  // still unknown, so stop paging here. The end state falls back to
  // specs-only copy while the hero keeps any remembered index total.
  return undefined;
}

/* ── Page ───────────────────────────────────────────────────────────────
   Reference-desk layout with three breakpoint states:
   - phones (<640px): sticky big search bar, scrolling brand chips, and a
     single column of compact device rows;
   - tablets (640–1023px): same controls, two-column entry cards;
   - desktop (≥1024px): sticky filter rail (search + vertical brand list)
     beside a single column of wide reference rows.
   The catalog is server-paged: pages append by offset and are deduped by
   device key, and every count on screen comes from the API (filtered
   total, plus the full index size in the hero). */
const SpecPage = () => {
  const reduceMotion = useReducedMotion();
  const [search, setSearch] = useState(
    () => new URLSearchParams(window.location.search).get("q") ?? ""
  );
  const [debouncedSearch, setDebouncedSearch] = useState(search.trim());
  const [filter, setFilter] = useState<string>("All");
  // Selected devices are stored as objects so they survive new searches.
  const [compareList, setCompareList] = useState<SpecPayload[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  // Set when the compare dialog closes because the tray dropped below 2 (or
  // was cleared): Radix would otherwise restore focus to the tray Compare
  // button, which is disabled at <2 or unmounting with the tray. The dialog's
  // onCloseAutoFocus turns this into a search-input landing instead.
  const compareFocusFallbackRef = useRef(false);
  const [diffOnly, setDiffOnly] = useState(false);
  const [details, setDetails] = useState<SpecPayload | null>(null);
  // On-demand enrichment of an index row: dialog state beside `details`,
  // plus payloads fetched through it (consulted by key map, rendered in
  // place of the index row they came from).
  const [indexDetails, setIndexDetails] = useState<IndexDetailsState | null>(null);
  const [enrichedExtras, setEnrichedExtras] = useState<SpecPayload[]>([]);
  const [extraOrigin, setExtraOrigin] = useState(() => new Map<string, string>());
  const [failedIndexKeys, setFailedIndexKeys] = useState(() => new Set<string>());
  const enrichmentOriginRef = useRef<string | null>(null);
  // Ref mirrors read by the enrichment dialog close handler, which can
  // fire after the extras state that produced its closure has moved on.
  const enrichedExtrasRef = useRef<SpecPayload[]>([]);
  enrichedExtrasRef.current = enrichedExtras;
  const extraOriginRef = useRef(extraOrigin);
  extraOriginRef.current = extraOrigin;
  // Auto-enrichment for index rows near the viewport: an IntersectionObserver
  // per row (400px root margin) queues bounded background fetches by devId
  // (max 2 concurrent, starts staggered 150ms) so searched devices gain
  // spec sheets (indexed server-side on success) without a click. There is
  // no session cap: the viewport bounds the work. A 429 pauses the pump
  // for 30s; hiding the tab aborts in-flight fetches and pauses the queue.
  // A retryable failure gets one retry after 6s while the row stays in the
  // DOM; rows queued/in-flight/retry-waiting report "loading" (a state set,
  // so the status line re-renders) until they upgrade or finally fail.
  // Data-saver connections skip the pump entirely. Everything is aborted
  // and cleared on paging-key change.
  const autoInFlightRef = useRef(new Map<string, AbortController>());
  const autoQueueRef = useRef<Array<{ entry: IndexDeviceEntry; pagingKey: string }>>([]);
  const autoActiveRef = useRef(0);
  const autoAttemptedRef = useRef(new Set<string>());
  const autoBackoffUntilRef = useRef(0);
  const autoBackoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoRetryTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const autoRetriedRef = useRef(new Set<string>());
  const autoLastStartRef = useRef(0);
  const autoStaggerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autoLoadingKeys, setAutoLoadingKeys] = useState<Set<string>>(() => new Set());
  const autoHiddenAbortRef = useRef(false);
  const autoObserverRef = useRef<IntersectionObserver | null>(null);
  const autoRowElementsRef = useRef(new Map<string, HTMLElement>());
  const autoRowRefCallbacksRef = useRef(new Map<string, (el: HTMLElement | null) => void>());
  const indexEntryByKeyRef = useRef(new Map<string, IndexDeviceEntry>());
  const failedIndexKeysRef = useRef(failedIndexKeys);
  failedIndexKeysRef.current = failedIndexKeys;
  const pagingKeyRef = useRef("");
  // Set only on an enrichment success hand-off to the datasheet dialog:
  // suppresses the enrichment close-focus restore, and asks the
  // datasheet dialog to focus its close button on open. Cleared once
  // the datasheet has mounted (effect below).
  const detailsHandoffRef = useRef(false);
  // Visual paging over the loaded pages: reveal in PAGE_SIZE steps while
  // the server feeds 60 at a time. Reset whenever query or brand changes.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [prevPagingKey, setPrevPagingKey] = useState(`${filter}|${debouncedSearch}`);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  // Mobile sticky search gains elevation only once it actually sticks.
  const [searchStuck, setSearchStuck] = useState(false);
  useEffect(() => {
    const onScroll = () => setSearchStuck(window.scrollY > 0);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  // One search input per breakpoint state (mobile/tablet vs desktop rail);
  // only the visible one is focusable, and focus helpers pick by viewport.
  const searchRefMobile = useRef<HTMLInputElement>(null);
  const searchRefDesktop = useRef<HTMLInputElement>(null);
  const trayRemoveRefs = useRef(new Map<string, HTMLButtonElement>());

  const focusSearchInput = useCallback(
    (opts?: { select?: boolean; preventScroll?: boolean }) => {
      const el = window.matchMedia("(min-width: 1024px)").matches
        ? searchRefDesktop.current
        : searchRefMobile.current;
      if (!el) return;
      if (opts?.preventScroll) el.focus({ preventScroll: true });
      else el.focus();
      if (opts?.select) el.select();
    },
    []
  );

  // Sync dialog device param for shareable deep links without remounting.
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (debouncedSearch) params.set("q", debouncedSearch);
    else params.delete("q");
    const qs = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }, [debouncedSearch]);

  // "/" or Cmd/Ctrl+K focuses the catalog search. Never steal focus while
  // a dialog is open or the user is typing in a field.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (details || compareOpen || indexDetails) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if (typing || event.isComposing) return;
      // Plain "/" only: Cmd/Ctrl/Alt combos (e.g. browser quick-find) keep
      // their native meaning instead of being hijacked into search focus.
      const isSearchShortcut =
        (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey);
      if (isSearchShortcut) {
        event.preventDefault();
        focusSearchInput({ select: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [details, compareOpen, indexDetails, focusSearchInput]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const brand = filter === "All" ? "" : filter;
  const invalidQuery =
    debouncedSearch.trim() !== "" && isInvalidSpecQuery(debouncedSearch.trim());

  // Server-paged catalog. A new query or brand is a new query key, so the
  // accumulation resets; pages append at offset = devices fetched so far.
  // Invalid queries short-circuit with an empty page (no fetch), exactly
  // as they did when the whole catalog came back in one response.
  const {
    data: catalog,
    isLoading,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    isError,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["specs", debouncedSearch, filter],
    initialPageParam: { phase: "specs", specsOffset: 0, indexOffset: 0 } satisfies PageParam,
    queryFn: async ({ pageParam, signal }) => {
      const param = pageParam as PageParam;
      const q = debouncedSearch.trim();
      if (q && isInvalidSpecQuery(q)) {
        return {
          totalInRedis: 0,
          count: 0,
          total: 0,
          offset: param.specsOffset,
          limit: FETCH_SIZE,
          query: q,
          autoEnriched: false,
          devices: [],
          indexTotal: 0,
          indexDevices: [],
        } satisfies CatalogResponse;
      }
      const url =
        param.phase === "specs"
          ? buildSpecApiUrl({
              q,
              brand,
              offset: param.specsOffset,
              limit: FETCH_SIZE,
              indexLimit: 0,
            })
          : // specsOffset is already beyond the end of the specs set by
            // the time the index phase starts, so this slice comes back
            // empty instead of re-sending the last specs page.
            buildSpecApiUrl({
              q,
              brand,
              offset: param.specsOffset,
              limit: FETCH_SIZE,
              indexOffset: param.indexOffset,
              indexLimit: INDEX_PAGE_SIZE,
            });
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error("Failed to fetch catalog");
      const data = (await res.json()) as CatalogResponse;
      return {
        ...data,
        devices: Array.isArray(data.devices) ? data.devices : [],
        indexDevices: Array.isArray(data.indexDevices) ? data.indexDevices : undefined,
      };
    },
    getNextPageParam: (lastPage, pages, lastParam) =>
      nextPageParam(lastPage, pages, lastParam as PageParam),
    staleTime: 60000,
  });

  const pages = useMemo(() => catalog?.pages ?? [], [catalog]);
  const lastPage = pages[pages.length - 1];

  // Flattened, deduped accumulation of enriched rows. Dedupe by device key
  // so a device that shifts across a page boundary can never render twice;
  // the server offset still advances by the raw page length (see
  // nextPageParam).
  const devices = useMemo(() => {
    const seen = new Set<string>();
    const out: SpecPayload[] = [];
    for (const page of pages) {
      for (const d of page.devices ?? []) {
        const key = deviceKey(d);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(d);
      }
    }
    return out;
  }, [pages]);

  // Raw index slices, deduped by index key (name + model token).
  const indexEntries = useMemo(() => {
    const seen = new Set<string>();
    const out: IndexDeviceEntry[] = [];
    for (const page of pages) {
      for (const e of page.indexDevices ?? []) {
        const key = indexKey(e);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(e);
      }
    }
    return out;
  }, [pages]);

  // Filtered totals before slicing (server truth for this query + brand):
  // enriched spec-sheet count, plus the index count once reported.
  const total = [...pages].reverse().find((p) => typeof p.total === "number")?.total;
  const indexTotal = [...pages]
    .reverse()
    .find((p) => typeof p.indexTotal === "number")?.indexTotal;

  // Combined rows: enriched first, then index rows. An index entry drops
  // its slot only when a loaded payload actually matches it; the enriched
  // flag alone never hides a row, so an enriched entry whose payload was
  // not loaded (brand divergence, partial loads) still renders as an
  // index row and its tap reaches the devicebot cache. Match lookup is
  // by precomputed maps (devId, source slug, normalized name) built once
  // per pass over the loaded payloads, never per-entry scans. A fetched
  // extra renders in place of the index row it was loaded from, matched
  // by match key or by origin.
  const combinedRows = useMemo<CombinedRow[]>(() => {
    const rows: CombinedRow[] = devices.map((device) => ({ kind: "spec", device }));

    type MatchMaps = {
      byDevId: Map<string, SpecPayload>;
      bySlug: Map<string, SpecPayload>;
      byName: Map<string, SpecPayload>;
    };
    const buildMatchMaps = (payloads: SpecPayload[]): MatchMaps => {
      const byDevId = new Map<string, SpecPayload>();
      const bySlug = new Map<string, SpecPayload>();
      const byName = new Map<string, SpecPayload>();
      for (const p of payloads) {
        const id = payloadDevId(p);
        if (id && /^\d+$/.test(id) && !byDevId.has(id)) byDevId.set(id, p);
        const slug = normalizeSourceSlug(sourceSlug(p.source_url ?? ""));
        if (slug && !bySlug.has(slug)) bySlug.set(slug, p);
        const name = normalizeDeviceName(p.matched_device ?? "");
        if (name && !byName.has(name)) byName.set(name, p);
      }
      return { byDevId, bySlug, byName };
    };
    const findIn = (maps: MatchMaps, entry: IndexDeviceEntry): SpecPayload | undefined => {
      const entryId = String(entry.devId ?? "").trim();
      if (entryId && /^\d+$/.test(entryId)) {
        const hit = maps.byDevId.get(entryId);
        if (hit) return hit;
      }
      const slug = normalizeSourceSlug(sourceSlug(entry.sourceUrl ?? ""));
      if (slug) {
        const hit = maps.bySlug.get(slug);
        if (hit) return hit;
      }
      const name = normalizeDeviceName(entry.name ?? "");
      if (name) {
        const hit = maps.byName.get(name);
        if (hit) return hit;
      }
      const modelSlug = normalizeSourceSlug(
        normalizeDeviceName(entry.model ?? "").replace(/\s+/g, "-")
      );
      if (modelSlug) {
        const hit = maps.bySlug.get(modelSlug);
        if (hit) return hit;
      }
      return undefined;
    };

    const deviceMaps = buildMatchMaps(devices);
    const extraMaps = buildMatchMaps(enrichedExtras);
    const extraByOrigin = new Map<string, SpecPayload>();
    for (const x of enrichedExtras) {
      const origin = extraOrigin.get(deviceKey(x));
      if (origin && !extraByOrigin.has(origin)) extraByOrigin.set(origin, x);
    }

    const usedExtraKeys = new Set<string>();
    for (const entry of indexEntries) {
      if (findIn(deviceMaps, entry)) continue;
      const originExtra = extraByOrigin.get(indexKey(entry));
      let extra: SpecPayload | undefined;
      if (originExtra && !usedExtraKeys.has(deviceKey(originExtra))) {
        extra = originExtra;
      } else {
        const hit = findIn(extraMaps, entry);
        if (hit && !usedExtraKeys.has(deviceKey(hit))) extra = hit;
      }
      if (extra) {
        usedExtraKeys.add(deviceKey(extra));
        rows.push({ kind: "spec", device: extra });
      } else {
        rows.push({ kind: "index", entry });
      }
    }
    return rows;
  }, [devices, indexEntries, enrichedExtras, extraOrigin]);

  const loadedCount = combinedRows.length;

  // Hero counts, remembered across searches (including invalid ones,
  // whose stub page reports 0) so the numbers never flash to a wrong
  // value; only real API values ever set them. Spec sheets come from
  // totalInRedis; the unfiltered index size is remembered separately so
  // a filtered indexTotal never poses as the whole catalog.
  const [indexedTotal, setIndexedTotal] = useState<number | undefined>(undefined);
  const [rememberedIndexTotal, setRememberedIndexTotal] = useState<number | undefined>(undefined);
  // Sheets indexed by enrichment in this session, on top of the last
  // server-reported total. Each new page response absorbs the delta (its
  // total already includes those writes), so the adjustment is recomputed
  // against the previous base instead of accumulating forever.
  const [indexedDelta, setIndexedDelta] = useState(0);
  const indexedBaseRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    const found = [...pages].reverse().find((p) => p.totalInRedis > 0)?.totalInRedis;
    if (typeof found === "number") {
      const prevBase = indexedBaseRef.current;
      indexedBaseRef.current = found;
      setIndexedTotal(found);
      if (prevBase !== undefined) {
        setIndexedDelta((d) => Math.max(0, prevBase + d - found));
      }
    }
    if (!debouncedSearch && filter === "All") {
      const foundIndex = pages.find((p) => typeof p.indexTotal === "number")?.indexTotal;
      if (typeof foundIndex === "number") setRememberedIndexTotal(foundIndex);
    }
  }, [pages, debouncedSearch, filter]);

  // Dialogs and the tray keep working copies of device objects; resolve them
  // against everything loaded so far by key so appended pages and refetches
  // refresh their specs instead of leaving the snapshot taken at selection.
  const deviceByKey = useMemo(() => {
    const map = new Map<string, SpecPayload>();
    for (const d of enrichedExtras) map.set(deviceKey(d), d);
    for (const d of devices) map.set(deviceKey(d), d);
    return map;
  }, [devices, enrichedExtras]);
  const detailsDevice = details ? (deviceByKey.get(deviceKey(details)) ?? details) : null;
  const compareDevices = useMemo(
    () => compareList.map((d) => deviceByKey.get(deviceKey(d)) ?? d),
    [compareList, deviceByKey]
  );

  // On-demand enrichment for the open index row. Keyed by model token,
  // manual retry only. The envelope keeps the model it was fetched for so
  // stale results landing after a suggestion swap are ignored.
  const devicebotKey = indexDetails?.entry.devId
    ? `id:${indexDetails.entry.devId}`
    : (indexDetails?.entry.model ?? "");
  const devicebotQuery = useQuery({
    queryKey: ["devicebot", devicebotKey],
    queryFn: async ({ signal, queryKey }) => {
      const model = String(queryKey[1] ?? "");
      const res = await fetch(
        model.startsWith("id:")
          ? buildDevicebotUrl("", model.slice(3))
          : buildDevicebotUrl(model),
        { signal },
      );
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      return { model, httpStatus: res.status, body } satisfies DevicebotEnvelope;
    },
    enabled: indexDetails !== null,
    retry: 0,
  });

  useEffect(() => {
    if (!indexDetails || indexDetails.status !== "loading") return;
    const originKey = enrichmentOriginRef.current ?? indexKey(indexDetails.entry);
    const markFailed = () =>
      setFailedIndexKeys((prev) => {
        if (prev.has(originKey)) return prev;
        const next = new Set(prev);
        next.add(originKey);
        return next;
      });
    if (devicebotQuery.isError) {
      markFailed();
      setIndexDetails((prev) =>
        prev && prev.status === "loading"
          ? { ...prev, status: "error", errorMessage: undefined, sourceUrl: undefined, suggestions: undefined }
          : prev
      );
      return;
    }
    const data = devicebotQuery.data;
    const expectedKey = indexDetails.entry.devId
      ? `id:${indexDetails.entry.devId}`
      : indexDetails.entry.model;
    if (!data || data.model !== expectedKey) return;
    const body = data.body;
    if (data.httpStatus >= 200 && data.httpStatus < 300 && isSpecPayload(body)) {
      const payload = body;
      const existing = deviceByKey.get(deviceKey(payload));
      if (!existing) {
        if (countsAsNewIndexedSheet(payload, false)) {
          setIndexedDelta((d) => d + 1);
        }
        setEnrichedExtras((prev) =>
          prev.some((p) => deviceKey(p) === deviceKey(payload)) ? prev : [...prev, payload]
        );
        setExtraOrigin((prev) => {
          const next = new Map(prev);
          next.set(deviceKey(payload), originKey);
          return next;
        });
      }
      setFailedIndexKeys((prev) => {
        if (!prev.has(originKey)) return prev;
        const next = new Set(prev);
        next.delete(originKey);
        return next;
      });
      detailsHandoffRef.current = true;
      setDetails(existing ?? payload);
      setIndexDetails(null);
      return;
    }
    if (data.httpStatus === 404) {
      const suggestions = isRecord(body) ? parseSuggestions(body.suggestions) : [];
      if (suggestions.length > 0) {
        setIndexDetails((prev) =>
          prev && prev.status === "loading"
            ? { ...prev, status: "suggestion", suggestions, errorMessage: undefined, sourceUrl: undefined }
            : prev
        );
        return;
      }
    }
    markFailed();
    const rec = isRecord(body) ? body : {};
    setIndexDetails((prev) =>
      prev && prev.status === "loading"
        ? {
            ...prev,
            status: "error",
            errorMessage: typeof rec.error === "string" ? rec.error : undefined,
            sourceUrl:
              typeof rec.source_url === "string" && rec.source_url ? rec.source_url : undefined,
            suggestions: undefined,
          }
        : prev
    );
  }, [devicebotQuery.data, devicebotQuery.isError, indexDetails, deviceByKey]);

  // The hand-off flag is consumed by the datasheet mount render; clear
  // it once that mount has committed so later opens keep Radix defaults.
  useEffect(() => {
    if (details && detailsHandoffRef.current) detailsHandoffRef.current = false;
  }, [details]);

  const openIndexEntry = useCallback((entry: IndexDeviceEntry) => {
    detailsHandoffRef.current = false;
    const key = indexKey(entry);
    enrichmentOriginRef.current = key;
    setFailedIndexKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    setIndexDetails({ entry, status: "loading" });
  }, []);

  // Open ?device=<devId>&name=<name> links directly into the device sheet.
  useEffect(() => {
    if (deepLinkHandledRef.current) return;
    deepLinkHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const rawId = (params.get("device") ?? params.get("id") ?? "").trim();
    const rawName = (params.get("name") ?? "").trim();
    if (/^\d{1,10}$/.test(rawId)) {
      openIndexEntry({
        name: rawName || `Device ${rawId}`,
        model: rawName || rawId,
        image: "",
        sourceUrl: "",
        enriched: false,
        devId: rawId,
      });
    } else if (rawName && !isInvalidSpecQuery(rawName)) {
      openIndexEntry({
        name: rawName,
        model: rawName,
        image: "",
        sourceUrl: "",
        enriched: false,
        devId: "",
      });
    }
  }, [openIndexEntry]);

  // Keep URL query params aligned with the open spec sheet without wiping on initial mount.
  const hadDialogOpenRef = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (detailsDevice) {
      hadDialogOpenRef.current = true;
      const devId = payloadDevId(detailsDevice);
      if (devId && /^\d{1,10}$/.test(devId)) params.set("device", devId);
      else params.delete("device");
      params.delete("id");
      if (detailsDevice.matched_device?.trim()) {
        params.set("name", detailsDevice.matched_device.trim());
      }
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    } else if (indexDetails) {
      hadDialogOpenRef.current = true;
    } else if (hadDialogOpenRef.current && (params.has("device") || params.has("id") || params.has("name"))) {
      hadDialogOpenRef.current = false;
      params.delete("device");
      params.delete("id");
      params.delete("name");
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    }
  }, [detailsDevice, indexDetails]);

  const retryIndexLoad = useCallback(() => {
    setIndexDetails((prev) =>
      prev
        ? { ...prev, status: "loading", errorMessage: undefined, sourceUrl: undefined, suggestions: undefined }
        : prev
    );
    void devicebotQuery.refetch();
  }, [devicebotQuery]);

  const openSuggestion = useCallback((suggestion: DevicebotSuggestion) => {
    // Attribute the refetch outcome (extra origin, failed badge) to the
    // suggestion row, not to the index row that produced the suggestions.
    detailsHandoffRef.current = false;
    const entry: IndexDeviceEntry = {
      name: suggestion.name,
      model: suggestion.model,
      image: suggestion.image,
      sourceUrl: suggestion.source_url,
      enriched: false,
      devId: "",
    };
    const key = indexKey(entry);
    enrichmentOriginRef.current = key;
    setFailedIndexKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    setIndexDetails({ entry, status: "loading" });
  }, []);

  // Reset visual paging and enrichment leftovers when the query or brand
  // changes, during render so the old page size never paints a frame of
  // the new result set. A same-query refetch (data identity only) must
  // not collapse a deep list. The enrichment dialog closes with its
  // entry, whose row may no longer be in the new results.
  const pagingKey = `${filter}|${debouncedSearch}`;
  pagingKeyRef.current = pagingKey;
  if (prevPagingKey !== pagingKey) {
    setPrevPagingKey(pagingKey);
    setVisibleCount(PAGE_SIZE);
    setEnrichedExtras([]);
    setExtraOrigin(new Map());
    setFailedIndexKeys(new Set());
    setIndexDetails(null);
    enrichmentOriginRef.current = null;
    for (const controller of autoInFlightRef.current.values()) controller.abort();
    autoInFlightRef.current.clear();
    autoQueueRef.current = [];
    autoAttemptedRef.current.clear();
    autoActiveRef.current = 0;
    autoBackoffUntilRef.current = 0;
    autoHiddenAbortRef.current = false;
    if (autoBackoffTimerRef.current !== null) {
      clearTimeout(autoBackoffTimerRef.current);
      autoBackoffTimerRef.current = null;
    }
    for (const timer of autoRetryTimersRef.current.values()) clearTimeout(timer);
    autoRetryTimersRef.current.clear();
    autoRetriedRef.current.clear();
    autoLastStartRef.current = 0;
    if (autoStaggerTimerRef.current !== null) {
      clearTimeout(autoStaggerTimerRef.current);
      autoStaggerTimerRef.current = null;
    }
    setAutoLoadingKeys(new Set());
    autoRowElementsRef.current.clear();
    autoRowRefCallbacksRef.current.clear();
  }

  const visibleRows = useMemo(
    () => combinedRows.slice(0, visibleCount),
    [combinedRows, visibleCount]
  );

  // Entry lookup for the auto-enrich observer, refreshed each render so an
  // intersection callback always resolves the current row object by key.
  indexEntryByKeyRef.current = new Map(
    visibleRows.flatMap((row) =>
      row.kind === "index" ? [[indexKey(row.entry), row.entry] as const] : []
    )
  );

  // Auto-enrichment pump: at most AUTO_ENRICH_CONCURRENCY by-id fetches in
  // flight, starts staggered 150ms apart, skipped on data-saver
  // connections. Paused while the tab is hidden and for 30s after a 429
  // (the throttled item returns to the front of the queue instead of
  // failing, and keeps its loading status through the backoff).
  // Successes land in the same extras pipeline as click-to-enrich, so the
  // row upgrades in place and the device is indexed server-side. A
  // retryable failure (network, 5xx, malformed payload; not 404) keeps
  // its loading status and gets exactly one retry 6s later if the row is
  // still in the DOM under the same paging key; the tap dialog remains
  // the manual retry path after that final failure.
  const pumpAutoEnrich = useCallback(() => {
    if (document.hidden) return;
    if (saveDataEnabled()) return;
    const now = Date.now();
    if (now < autoBackoffUntilRef.current) {
      if (autoBackoffTimerRef.current === null) {
        autoBackoffTimerRef.current = setTimeout(() => {
          autoBackoffTimerRef.current = null;
          pumpAutoEnrich();
        }, autoBackoffUntilRef.current - now);
      }
      return;
    }
    while (autoActiveRef.current < AUTO_ENRICH_CONCURRENCY) {
      if (autoQueueRef.current.length === 0) return;
      const staggerWait = AUTO_ENRICH_STAGGER_MS - (Date.now() - autoLastStartRef.current);
      if (autoLastStartRef.current > 0 && staggerWait > 0) {
        if (autoStaggerTimerRef.current === null) {
          autoStaggerTimerRef.current = setTimeout(() => {
            autoStaggerTimerRef.current = null;
            pumpAutoEnrich();
          }, staggerWait);
        }
        return;
      }
      const item = autoQueueRef.current.shift();
      if (!item) return;
      autoLastStartRef.current = Date.now();
      autoActiveRef.current += 1;
      const controller = new AbortController();
      const key = indexKey(item.entry);
      autoInFlightRef.current.set(key, controller);
      void (async () => {
        const markAutoFailed = () =>
          setFailedIndexKeys((prev) => {
            if (prev.has(key)) return prev;
            const next = new Set(prev);
            next.add(key);
            return next;
          });
        const clearAutoLoading = () =>
          setAutoLoadingKeys((prev) => {
            if (!prev.has(key)) return prev;
            const next = new Set(prev);
            next.delete(key);
            return next;
          });
        const handleFailure = (retryable: boolean) => {
          if (controller.signal.aborted || pagingKeyRef.current !== item.pagingKey) return;
          if (retryable && !autoRetriedRef.current.has(key)) {
            autoRetriedRef.current.add(key);
            const timer = setTimeout(() => {
              autoRetryTimersRef.current.delete(key);
              if (pagingKeyRef.current !== item.pagingKey) return;
              if (!autoRowElementsRef.current.has(key)) {
                markAutoFailed();
                clearAutoLoading();
                return;
              }
              if (saveDataEnabled()) {
                clearAutoLoading();
                return;
              }
              autoQueueRef.current.push(item);
              pumpAutoEnrich();
            }, AUTO_ENRICH_RETRY_MS);
            autoRetryTimersRef.current.set(key, timer);
            return;
          }
          markAutoFailed();
          clearAutoLoading();
        };
        try {
          const res = await fetch(buildDevicebotUrl(item.entry.model, item.entry.devId), {
            signal: controller.signal,
          });
          let body: unknown = null;
          try {
            body = await res.json();
          } catch {
            body = null;
          }
          if (controller.signal.aborted || pagingKeyRef.current !== item.pagingKey) return;
          if (res.status === 429) {
            autoBackoffUntilRef.current = Date.now() + AUTO_ENRICH_BACKOFF_MS;
            autoAttemptedRef.current.delete(key);
            autoQueueRef.current.unshift(item);
          } else if (res.status >= 200 && res.status < 300 && isSpecPayload(body)) {
            const payload = body;
            const alreadyLoaded = enrichedExtrasRef.current.some(
              (p) => deviceKey(p) === deviceKey(payload)
            );
            if (countsAsNewIndexedSheet(payload, alreadyLoaded)) {
              setIndexedDelta((d) => d + 1);
            }
            setEnrichedExtras((prev) =>
              prev.some((p) => deviceKey(p) === deviceKey(payload)) ? prev : [...prev, payload]
            );
            setExtraOrigin((prev) => {
              const next = new Map(prev);
              next.set(deviceKey(payload), key);
              return next;
            });
            setFailedIndexKeys((prev) => {
              if (!prev.has(key)) return prev;
              const next = new Set(prev);
              next.delete(key);
              return next;
            });
            clearAutoLoading();
          } else {
            handleFailure(res.status !== 404);
          }
        } catch {
          if (controller.signal.aborted) {
            // Hidden-tab abort: put the item back at the front of the queue
            // so the pump resumes it when the tab is visible again. A
            // paging-key abort lands here too, but the queue was cleared
            // and the paging key no longer matches, so nothing requeues.
            if (pagingKeyRef.current === item.pagingKey && autoHiddenAbortRef.current) {
              autoAttemptedRef.current.delete(key);
              autoQueueRef.current.unshift(item);
            }
          } else {
            handleFailure(true);
          }
        } finally {
          autoActiveRef.current = Math.max(0, autoActiveRef.current - 1);
          autoInFlightRef.current.delete(key);
          pumpAutoEnrich();
        }
      })();
    }
  }, []);

  const enqueueAutoEnrich = useCallback(
    (entry: IndexDeviceEntry) => {
      if (saveDataEnabled()) return;
      // Server says a sheet already exists for this row: skip the
      // background fetch (it would repeat on every reload). Tapping the
      // row still loads the sheet through the manual enrichment dialog.
      if (!shouldAutoEnrich(entry)) return;
      const key = indexKey(entry);
      if (failedIndexKeysRef.current.has(key)) return;
      if (autoAttemptedRef.current.has(key) || autoInFlightRef.current.has(key)) return;
      if (autoQueueRef.current.some((q) => indexKey(q.entry) === key)) return;
      autoAttemptedRef.current.add(key);
      autoQueueRef.current.push({ entry, pagingKey: pagingKeyRef.current });
      setAutoLoadingKeys((prev) => {
        if (prev.has(key)) return prev;
        const next = new Set(prev);
        next.add(key);
        return next;
      });
      pumpAutoEnrich();
    },
    [pumpAutoEnrich]
  );

  // One observer for the whole list. Each index row registers its article
  // element (data-auto-enrich carries the index key); crossing within
  // 400px of the viewport enqueues that row once and unobserves it.
  const ensureAutoObserver = useCallback(() => {
    if (autoObserverRef.current) return autoObserverRef.current;
    if (typeof IntersectionObserver === "undefined") return null;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const obs of entries) {
          if (!obs.isIntersecting) continue;
          observer.unobserve(obs.target);
          const key = (obs.target as HTMLElement).dataset.autoEnrich;
          if (!key) continue;
          const entry = indexEntryByKeyRef.current.get(key);
          if (entry) enqueueAutoEnrich(entry);
        }
      },
      { rootMargin: AUTO_ENRICH_ROOT_MARGIN }
    );
    autoObserverRef.current = observer;
    return observer;
  }, [enqueueAutoEnrich]);

  // Stable per-key ref callbacks so registering a row never churns on
  // re-render: the same callback identity observes once and unobserves on
  // unmount or when the row upgrades away from the index state.
  const getAutoRowRef = useCallback(
    (key: string) => {
      let callback = autoRowRefCallbacksRef.current.get(key);
      if (!callback) {
        callback = (el: HTMLElement | null) => {
          if (el) {
            autoRowElementsRef.current.set(key, el);
            const observer = ensureAutoObserver();
            if (observer) {
              observer.observe(el);
            } else {
              const entry = indexEntryByKeyRef.current.get(key);
              if (entry) enqueueAutoEnrich(entry);
            }
          } else {
            const prev = autoRowElementsRef.current.get(key);
            if (prev) autoObserverRef.current?.unobserve(prev);
            autoRowElementsRef.current.delete(key);
          }
        };
        autoRowRefCallbacksRef.current.set(key, callback);
      }
      return callback;
    },
    [ensureAutoObserver, enqueueAutoEnrich]
  );

  // Hidden tab: abort in-flight fetches (their items requeue at the front)
  // and hold the pump. Visible again: resume pumping the retained queue.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        autoHiddenAbortRef.current = true;
        for (const controller of autoInFlightRef.current.values()) controller.abort();
      } else {
        autoHiddenAbortRef.current = false;
        pumpAutoEnrich();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [pumpAutoEnrich]);

  useEffect(
    () => () => {
      autoObserverRef.current?.disconnect();
      autoObserverRef.current = null;
      if (autoBackoffTimerRef.current !== null) clearTimeout(autoBackoffTimerRef.current);
      if (autoStaggerTimerRef.current !== null) clearTimeout(autoStaggerTimerRef.current);
      for (const timer of autoRetryTimersRef.current.values()) clearTimeout(timer);
      autoRetryTimersRef.current.clear();
      for (const controller of autoInFlightRef.current.values()) controller.abort();
    },
    []
  );
  const hasMoreVisible = visibleCount < loadedCount;
  const hasMore = hasMoreVisible || hasNextPage === true;

  const loadMore = useCallback(() => {
    if (isFetchingNextPage || isFetchNextPageError) return;
    if (visibleCount < loadedCount) {
      setVisibleCount((c) => Math.min(c + PAGE_SIZE, loadedCount));
      return;
    }
    if (hasNextPage) void fetchNextPage();
  }, [isFetchingNextPage, isFetchNextPageError, visibleCount, loadedCount, hasNextPage, fetchNextPage]);

  // Auto-load when the sentinel scrolls into view: reveal the next visual
  // page, or fetch the next server page when everything loaded is shown.
  // The observer is recreated after each batch (loadMore identity changes
  // with visibleCount/loadedCount) so a sentinel that stays within the
  // margin keeps loading instead of waiting for a re-crossing that never
  // comes. A failed next-page fetch stops auto-loading; only the manual
  // retry below resumes it. The button remains the manual fallback.
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore || isFetchNextPageError) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "800px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore, hasMore, isFetchNextPageError]);

  const compareKeys = useMemo(() => new Set(compareList.map(deviceKey)), [compareList]);
  const compareFull = compareList.length >= MAX_COMPARE;

  const toggleCompare = (device: SpecPayload) => {
    const key = deviceKey(device);
    setCompareList((prev) =>
      prev.some((d) => deviceKey(d) === key)
        ? prev.filter((d) => deviceKey(d) !== key)
        : prev.length >= MAX_COMPARE
          ? prev
          : [...prev, device]
    );
  };

  /* Compare-dialog add slot: appends a searched payload when it is not
     already compared and the list is below the cap (same guards as
     toggleCompare, without the remove half). */
  const addDeviceToCompare = (device: SpecPayload) => {
    const key = deviceKey(device);
    setCompareList((prev) =>
      prev.some((d) => deviceKey(d) === key) || prev.length >= MAX_COMPARE
        ? prev
        : [...prev, device]
    );
  };

  /* Compare-dialog search: enriched segment only, unfiltered, first page.
     Payloads are filtered to the spec contract so the dialog never
     renders a partial device. */
  const searchDevicesForCompare = useCallback(async (q: string): Promise<SpecPayload[]> => {
    const query = q.trim();
    if (!query || isInvalidSpecQuery(query)) return [];
    const res = await fetch(
      buildSpecApiUrl({ q: query, brand: "", offset: 0, limit: 12, indexLimit: 0 })
    );
    if (!res.ok) throw new Error("Failed to search devices");
    const data = (await res.json()) as CatalogResponse;
    return (Array.isArray(data.devices) ? data.devices : []).filter(isSpecPayload);
  }, []);

  const openSpecDetails = (device: SpecPayload) => {
    detailsHandoffRef.current = false;
    setDetails(device);
  };

  const specSheetTotal = total ?? devices.length;
  // A numeric indexTotal (including a valid 0) reports both counts. The
  // specs-only copy below is reached only when indexTotal is absent
  // (undefined): the degraded catalog-failure case, where paging has
  // already stopped after the single index probe.
  const resultsLabel =
    isError && !catalog
      ? "Couldn't load devices"
      : isLoading && !catalog
        ? "Loading…"
        : typeof indexTotal === "number"
          ? `${specSheetTotal.toLocaleString()} spec sheets · ${indexTotal.toLocaleString()} devices indexed`
          : typeof total === "number" && total > 0
            ? visibleRows.length === total
              ? `${total.toLocaleString()} devices`
              : `Showing ${visibleRows.length.toLocaleString()} of ${total.toLocaleString()} devices`
            : loadedCount > PAGE_SIZE
              ? `Showing ${visibleRows.length.toLocaleString()} of ${loadedCount.toLocaleString()} devices`
              : `${loadedCount.toLocaleString()} device${loadedCount === 1 ? "" : "s"}`;

  // Live announcements track the result totals, filter, and query only.
  // The visible "Showing X of Y" count changes on every paged load, and
  // putting it in the live region would interrupt speech for every page
  // appended.
  const liveResultsLabel =
    isError && !catalog
      ? "Couldn't load devices"
      : isLoading && !catalog
        ? "Loading devices"
        : typeof indexTotal === "number"
          ? `${specSheetTotal.toLocaleString()} spec sheets, ${indexTotal.toLocaleString()} devices indexed${
              filter !== "All" ? `, ${filter}` : ""
            }${debouncedSearch ? `, for "${debouncedSearch}"` : ""}`
          : `${(total ?? devices.length).toLocaleString()} device${(total ?? devices.length) === 1 ? "" : "s"}${
              filter !== "All" ? `, ${filter}` : ""
            }${debouncedSearch ? `, for "${debouncedSearch}"` : ""}`;

  const endLabel =
    typeof indexTotal === "number"
      ? `End of catalog: ${specSheetTotal.toLocaleString()} spec sheets · ${indexTotal.toLocaleString()} devices indexed`
      : `End of catalog: ${(total ?? loadedCount).toLocaleString()} devices`;

  // Enrichment close: back to the enriched row if one replaced the index
  // row, else the index row itself, else search.
  const makeIndexCloseAutoFocus = (entry: IndexDeviceEntry) => (event: Event) => {
    event.preventDefault();
    // Enrichment handed off to the datasheet dialog: do not pull focus
    // back to the list behind it. The datasheet focuses on open instead.
    if (detailsHandoffRef.current) return;
    const entryKey = indexKey(entry);
    const extra = enrichedExtrasRef.current.find(
      (x) =>
        payloadMatchesIndex(x, entry) || extraOriginRef.current.get(deviceKey(x)) === entryKey
    );
    if (extra) {
      const opener = [...document.querySelectorAll<HTMLElement>("[data-spec-open]")].find(
        (el) => el.dataset.specOpen === deviceKey(extra)
      );
      if (opener) {
        opener.focus({ preventScroll: true });
        return;
      }
    }
    const key = indexKey(entry);
    const indexOpener = [...document.querySelectorAll<HTMLElement>("[data-index-open]")].find(
      (el) => el.getAttribute("data-index-open") === key
    );
    if (indexOpener) indexOpener.focus({ preventScroll: true });
    else focusSearchInput({ preventScroll: true });
  };

  const clearSearchMobile = () => {
    setSearch("");
    searchRefMobile.current?.focus();
  };
  const clearSearchDesktop = () => {
    setSearch("");
    searchRefDesktop.current?.focus();
  };
  const clearSearchAndFocus = () => {
    setSearch("");
    focusSearchInput();
  };

  return (
    <div className="toolz-bg-ambient min-h-screen overflow-x-clip font-sans text-on-surface">
      <ControlRailNav />
      <main id="main-content" className="mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-8">
        {/* Condensed hero: headline scale, one support line carrying the
            real counts from the API, nothing else. */}
        <section className="pb-4 pt-5 sm:pb-4 sm:pt-6">
          <div className="min-w-0 max-w-2xl">
            <h1 className="m3-headline-large m3-headline-large-emphasized text-balance text-on-surface">
              Find any phone and read every spec.
            </h1>
            <p className="m3-body-medium mt-1.5 max-w-xl text-pretty text-on-surface-variant">
              Open a complete datasheet, or line up three phones to see what changes.
              {typeof indexedTotal === "number" && (
                <>
                  {" "}
                  <span className="whitespace-nowrap">
                    <span className="m3-body-medium-emphasized tabular-nums text-on-surface">
                      {(indexedTotal + indexedDelta).toLocaleString()}
                    </span>{" "}
                    spec sheets
                  </span>{" "}
                  loaded
                  {typeof rememberedIndexTotal === "number" && (
                    <>
                      ,{" "}
                      <span className="whitespace-nowrap">
                        <span className="m3-body-medium-emphasized tabular-nums text-on-surface">
                          {rememberedIndexTotal.toLocaleString()}
                        </span>{" "}
                        devices
                      </span>{" "}
                      indexed
                    </>
                  )}
                  .
                </>
              )}
            </p>
          </div>
        </section>

        {/* Catalog */}
        <section id="catalog">
          <h2 className="sr-only">Device catalog</h2>
          <div className="relative lg:grid lg:grid-cols-[272px_minmax(0,1fr)] lg:items-start lg:gap-8 xl:grid-cols-[296px_minmax(0,1fr)] xl:gap-10">
            {/* Phones/tablets: sticky search only; brand chips scroll away. */}
            <div
              className={cn(
                "sticky top-[65px] z-30 -mx-4 bg-surface px-4 pb-2 pt-2 transition-shadow duration-200 ease-out motion-reduce:transition-none sm:-mx-6 sm:px-6 lg:hidden",
                searchStuck && "shadow-[0_8px_20px_hsl(var(--md-shadow)/0.25)]"
              )}
            >
              <SearchBar
                value={search}
                onChange={setSearch}
                onClear={clearSearchMobile}
                isFetching={isFetching}
                inputRef={searchRefMobile}
              />
            </div>
            <div
              role="group"
              aria-label="Filter by brand"
              className="fade-edge-x flex min-w-0 gap-1.5 overflow-x-auto px-1 pb-1.5 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden"
            >
              {BRANDS.map((brandName) => (
                <FilterChip
                  key={brandName}
                  label={brandName}
                  active={filter === brandName}
                  onClick={() => setFilter(brandName)}
                />
              ))}
            </div>

            {/* Desktop: sticky filter rail. Brand goes to the API now, so
                the rail carries no counts the server has not reported. */}
            <aside
              aria-label="Search and brand filters"
              className="custom-scrollbar hidden lg:sticky lg:col-start-1 lg:row-start-1 lg:top-[79px] lg:block lg:max-h-[calc(100dvh-79px-24px)] lg:overflow-y-auto lg:pb-8 lg:pr-2"
            >
              <SearchBar
                value={search}
                onChange={setSearch}
                onClear={clearSearchDesktop}
                isFetching={isFetching}
                inputRef={searchRefDesktop}
              />
              <div className="mt-4">
                <h3 className="m3-label-large text-on-surface-variant">Brand</h3>
                <ul className="mt-1">
                  {BRANDS.map((brandName) => (
                    <li key={brandName}>
                      <BrandListItem
                        label={brandName}
                        active={filter === brandName}
                        onClick={() => setFilter(brandName)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </aside>

            {/* Results column */}
            <div className="min-w-0 lg:col-start-2 lg:row-start-1">
              <p className="flex flex-wrap items-center gap-x-2 px-1 pb-2 pt-2 text-[14px] text-on-surface-variant lg:pt-0">
                <span className="font-medium tabular-nums text-on-surface">{resultsLabel}</span>
                {filter !== "All" && <span>· {filter}</span>}
                {debouncedSearch && <span>· “{debouncedSearch}”</span>}
                {lastPage?.autoEnriched && <span>· New match cached</span>}
              </p>
              <span className="sr-only" aria-live="polite">
                {liveResultsLabel}
              </span>

              <div className="min-h-[320px] pb-8">
                {isError && !catalog ? (
                  <StateCard
                    icon={<Symbol name="wifi_off" size={24} />}
                    title="Couldn't load the catalog"
                    text="Check your connection and try again."
                  >
                    <ToolzExpressiveButton size="md" onClick={() => refetch()}>
                      <Symbol name="refresh" size={16} />
                      <span>Try again</span>
                    </ToolzExpressiveButton>
                  </StateCard>
                ) : isLoading && !catalog ? (
                  <>
                    <p className="sr-only">Loading devices</p>
                    <DeviceEntrySkeleton />
                  </>
                ) : loadedCount > 0 || hasNextPage === true || isFetchingNextPage ? (
                  <>
                    {loadedCount === 0 && (
                      <>
                        <p className="sr-only">Loading devices</p>
                        <DeviceEntrySkeleton />
                      </>
                    )}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-1">
                      {visibleRows.map((row) => {
                        /* One component and one stable key per slot: an
                           auto-enriched row keeps its origin index key (and
                           its DOM nodes, including the focused button) when
                           it upgrades from index to spec. Server order is
                           rendered as returned, never re-sorted. */
                        if (row.kind === "spec") {
                          const origin = extraOrigin.get(deviceKey(row.device));
                          return (
                            <DeviceRow
                              key={origin ?? deviceKey(row.device)}
                              kind="spec"
                              device={row.device}
                              originIndexKey={origin}
                              compareSelected={compareKeys.has(deviceKey(row.device))}
                              compareDisabled={
                                compareFull && !compareKeys.has(deviceKey(row.device))
                              }
                              onOpen={() => openSpecDetails(row.device)}
                              onToggleCompare={() => toggleCompare(row.device)}
                            />
                          );
                        }
                        const rowKey = indexKey(row.entry);
                        const autoStatus: AutoEnrichStatus = failedIndexKeys.has(rowKey)
                          ? "failed"
                          : autoLoadingKeys.has(rowKey)
                            ? "loading"
                            : "idle";
                        return (
                          <DeviceRow
                            key={rowKey}
                            kind="index"
                            entry={row.entry}
                            failed={failedIndexKeys.has(rowKey)}
                            autoEnrichStatus={autoStatus}
                            rowRef={getAutoRowRef(rowKey)}
                            onOpen={() => openIndexEntry(row.entry)}
                          />
                        );
                      })}
                    </div>
                    <div ref={loadMoreRef} className="pt-6">
                      {isFetchingNextPage ? (
                        <p className="flex items-center justify-center gap-2.5 text-[14px] text-on-surface-variant">
                          <span
                            aria-hidden="true"
                            className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary motion-reduce:animate-none"
                          />
                          Loading more devices
                        </p>
                      ) : isFetchNextPageError ? (
                        <div className="flex flex-col items-center gap-3 text-center">
                          <p className="text-[14px] text-on-surface-variant">
                            Could not load more devices. The ones above are unaffected.
                          </p>
                          <ToolzOutlinedExpressiveButton
                            size="md"
                            onClick={() => void fetchNextPage()}
                          >
                            <Symbol name="refresh" size={16} />
                            <span>Try again</span>
                          </ToolzOutlinedExpressiveButton>
                        </div>
                      ) : hasMore ? (
                        <div className="flex justify-center">
                          <ToolzOutlinedExpressiveButton size="md" onClick={loadMore}>
                            {hasMoreVisible
                              ? `Show ${Math.min(PAGE_SIZE, loadedCount - visibleCount)} more`
                              : "Show more"}
                          </ToolzOutlinedExpressiveButton>
                        </div>
                      ) : (
                        <div className="flex items-center gap-4 px-1">
                          <span aria-hidden="true" className="h-px flex-1 bg-outline-variant/40" />
                          <p className="text-[14px] tabular-nums text-on-surface-variant">
                            {endLabel}
                          </p>
                          <span aria-hidden="true" className="h-px flex-1 bg-outline-variant/40" />
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <StateCard
                    icon={<Symbol name="search" size={24} />}
                    title={invalidQuery ? "That search can't run" : "No devices found"}
                    text={
                      invalidQuery
                        ? "The search contains characters a model name never has. Try a plain name like Galaxy S24 or Pixel 9."
                        : `No match for this search${filter !== "All" ? ` in ${filter}` : ""}. Try a different model name.`
                    }
                  >
                    {search && (
                      <ToolzOutlinedExpressiveButton size="md" onClick={clearSearchAndFocus}>
                        Clear search
                      </ToolzOutlinedExpressiveButton>
                    )}
                    {filter !== "All" && (
                      <ToolzExpressiveButton size="md" onClick={() => setFilter("All")}>
                        Show all brands
                      </ToolzExpressiveButton>
                    )}
                  </StateCard>
                )}
              </div>
            </div>
          </div>
        </section>

        <p className="mb-6 mt-4 text-xs text-on-surface-variant">
          Specifications and device photos are provided by GSMArena and served through the spec
          API.
        </p>
      </main>
      <ColophonFooter />
      {/* Scroll room so the fixed compare tray never covers the last rows
          or the footer: tray height (116px stacked below lg, 64px in one
          row at lg) + its bottom offset + breathing. */}
      {compareList.length > 0 && (
        <div
          aria-hidden="true"
          className="h-[calc(124px+max(0.75rem,env(safe-area-inset-bottom)))] lg:h-[calc(72px+max(0.75rem,env(safe-area-inset-bottom)))]"
        />
      )}

      {/* Compare tray */}
      <AnimatePresence>
        {compareList.length > 0 && (
          <motion.div
            initial={reduceMotion ? false : { y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
            transition={DASH_MOTION.spatial}
            className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] flex justify-center"
          >
            <div className="toolz-glass-floating pointer-events-auto flex w-full max-w-[560px] flex-col gap-2 rounded-[28px] p-2 lg:w-auto lg:max-w-none lg:flex-row lg:items-center">
              <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto px-0.5 py-0.5 [scrollbar-width:none] lg:overflow-visible [&::-webkit-scrollbar]:hidden">
                {compareDevices.map((d, i) => (
                  <div
                    key={deviceKey(d)}
                    className="flex h-11 shrink-0 items-center rounded-full bg-surface-container-highest"
                  >
                    <button
                      onClick={() => openSpecDetails(d)}
                      aria-label={`Open ${d.matched_device} specifications`}
                      title={d.matched_device}
                      className={cn(
                        "flex h-11 min-w-0 items-center gap-2 rounded-l-full pl-1.5 pr-1",
                        FOCUS,
                        "focus-visible:ring-offset-surface-container-highest"
                      )}
                    >
                      <img
                        src={d.image || FALLBACK_IMG}
                        alt=""
                        className="h-8 w-8 shrink-0 rounded-full bg-white object-contain p-0.5"
                        loading="lazy"
                        decoding="async"
                        onError={handleImgError}
                      />
                      <span className="max-w-[120px] truncate text-[13px] font-medium">
                        {d.matched_device}
                      </span>
                    </button>
                    <button
                      ref={(el) => {
                        if (el) trayRemoveRefs.current.set(deviceKey(d), el);
                        else trayRemoveRefs.current.delete(deviceKey(d));
                      }}
                      onClick={() => {
                        // This button unmounts itself on removal; land focus on
                        // the next chip remove button (or search when the tray empties).
                        const remaining = compareDevices.filter((x) => deviceKey(x) !== deviceKey(d));
                        const next = remaining[i] ?? remaining[remaining.length - 1];
                        if (next) trayRemoveRefs.current.get(deviceKey(next))?.focus({ preventScroll: true });
                        else focusSearchInput({ preventScroll: true });
                        toggleCompare(d);
                      }}
                      aria-label={`Remove ${d.matched_device} from compare`}
                      title={`Remove ${d.matched_device}`}
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-r-full text-on-surface-variant transition-colors duration-200 ease-out motion-reduce:transition-none active:bg-error/15 [@media(hover:hover)]:hover:bg-error/10 [@media(hover:hover)]:hover:text-error",
                        FOCUS,
                        "focus-visible:ring-offset-surface-container-highest"
                      )}
                    >
                      <Symbol name="close" size={16} />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex min-w-0 items-center gap-1.5 lg:gap-2">
                <span className="shrink-0 text-[14px] font-medium tabular-nums" aria-label={`${compareList.length} of ${MAX_COMPARE} devices selected`}>
                  {compareList.length}/{MAX_COMPARE}
                  <span className="ml-1.5 hidden font-normal text-on-surface-variant sm:inline" aria-hidden="true">
                    {compareFull ? "Full" : compareList.length < 2 ? "Pick one more" : "selected"}
                  </span>
                </span>
                <ToolzExpressiveTextButton
                  size="sm"
                  onClick={(event) => {
                    setCompareList([]);
                    if (event.detail === 0) focusSearchInput({ preventScroll: true });
                  }}
                  className="ml-auto h-11 px-3 text-on-surface-variant lg:ml-0 [@media(hover:hover)]:hover:bg-surface-container-highest [@media(hover:hover)]:hover:text-error"
                >
                  <Symbol name="delete" size={16} />
                  <span>Clear</span>
                </ToolzExpressiveTextButton>
                <ToolzExpressiveButton
                  data-compare-open="true"
                  size="sm"
                  onClick={() => compareList.length >= 2 && setCompareOpen(true)}
                  disabled={compareList.length < 2}
                  className="h-11 flex-1 px-4 lg:flex-none lg:px-5"
                >
                  <Symbol name="compare_arrows" size={16} />
                  <span>Compare {compareList.length}</span>
                </ToolzExpressiveButton>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* One shared datasheet dialog */}
      <Dialog open={details !== null} onOpenChange={(o) => !o && setDetails(null)}>
        {detailsDevice && (
          <SpecDetailsDialog
            device={detailsDevice}
            focusCloseOnOpen={detailsHandoffRef.current}
            compareSelected={compareKeys.has(deviceKey(detailsDevice))}
            compareDisabled={compareFull && !compareKeys.has(deviceKey(detailsDevice))}
            onToggleCompare={() => toggleCompare(detailsDevice)}
            onCloseAutoFocus={(event) => {
              // These dialogs open from state, not a Radix Trigger, and the
              // default focus return lands on <body>; go back to the card.
              event.preventDefault();
              const opener = [...document.querySelectorAll<HTMLElement>("[data-spec-open]")].find(
                (el) => el.dataset.specOpen === deviceKey(detailsDevice)
              );
              if (opener) opener.focus({ preventScroll: true });
              else focusSearchInput({ preventScroll: true });
            }}
          />
        )}
      </Dialog>

      <Dialog
        open={indexDetails !== null}
        onOpenChange={(o) => {
          if (!o) setIndexDetails(null);
        }}
      >
        {indexDetails && (
          <DeviceEnrichmentDialog
            entry={indexDetails.entry}
            status={indexDetails.status}
            errorMessage={indexDetails.errorMessage}
            sourceUrl={indexDetails.sourceUrl}
            suggestions={indexDetails.suggestions}
            onRetry={retryIndexLoad}
            onOpenSuggestion={openSuggestion}
            onCloseAutoFocus={makeIndexCloseAutoFocus(indexDetails.entry)}
          />
        )}
      </Dialog>

      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        {compareList.length >= 2 ? (
          <CompareDialog
            devices={compareDevices}
            diffOnly={diffOnly}
            setDiffOnly={setDiffOnly}
            onRemove={(device) => {
              toggleCompare(device);
              if (compareDevices.length <= 2) {
                compareFocusFallbackRef.current = true;
                setCompareOpen(false);
              }
            }}
            onClear={() => {
              compareFocusFallbackRef.current = true;
              setCompareList([]);
              setCompareOpen(false);
            }}
            onAddDevice={addDeviceToCompare}
            searchDevices={searchDevicesForCompare}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (compareFocusFallbackRef.current) {
                compareFocusFallbackRef.current = false;
                focusSearchInput({ preventScroll: true });
                return;
              }
              const opener = document.querySelector<HTMLElement>("[data-compare-open]");
              if (opener) opener.focus({ preventScroll: true });
              else focusSearchInput({ preventScroll: true });
            }}
          />
        ) : null}
      </Dialog>
    </div>
  );
};

export default SpecPage;
