import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { m as motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowLeftRight, RefreshCw, Search, Trash2, WifiOff } from "lucide-react";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { cn } from "@/lib/utils";
import { DASH_MOTION } from "@/lib/motion";
import { Dialog } from "@/components/ui/dialog";
import {
  BRANDS,
  FALLBACK_IMG,
  MAX_COMPARE,
  PAGE_SIZE,
  buildSpecApiUrl,
  deviceKey,
  handleImgError,
  isInvalidSpecQuery,
  type CatalogResponse,
  type SpecPayload,
} from "@/components/spec/spec-data";
import { BTN_FILLED, BTN_OUTLINED, FOCUS } from "@/components/spec/spec-tokens";
import {
  BrandListItem,
  DeviceEntry,
  DeviceEntrySkeleton,
  FilterChip,
  SearchBar,
  StateCard,
} from "@/components/spec/spec-ui";
import { CompareDialog, SpecDetailsDialog } from "@/components/spec/spec-dialogs";

/* Server page size: 60 = two visual pages (PAGE_SIZE 30) per request. That
   halves round trips versus fetching one visual page at a time while
   keeping first paint light, since every payload carries full enriched
   specifications. The sentinel prefetches with an 800px margin, so the
   second visual page is usually already loaded when scrolling reaches it. */
const FETCH_SIZE = 60;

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
  // Visual paging over the loaded pages: reveal in PAGE_SIZE steps while
  // the server feeds 60 at a time. Reset whenever query or brand changes.
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [prevPagingKey, setPrevPagingKey] = useState(`${filter}|${debouncedSearch}`);
  const loadMoreRef = useRef<HTMLDivElement>(null);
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

  // Keep the query shareable / SEO-friendly without remounting the route.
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
      if (details || compareOpen) return;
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
  }, [details, compareOpen, focusSearchInput]);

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
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const q = debouncedSearch.trim();
      if (q && isInvalidSpecQuery(q)) {
        return {
          totalInRedis: 0,
          count: 0,
          total: 0,
          offset: pageParam,
          limit: FETCH_SIZE,
          query: q,
          autoEnriched: false,
          devices: [],
        } satisfies CatalogResponse;
      }
      const res = await fetch(
        buildSpecApiUrl({ q, brand, offset: pageParam, limit: FETCH_SIZE }),
        { signal }
      );
      if (!res.ok) throw new Error("Failed to fetch catalog");
      return (await res.json()) as CatalogResponse;
    },
    getNextPageParam: (lastPage, _pages, lastParam) => {
      if (lastPage.devices.length === 0) return undefined;
      const offset = typeof lastPage.offset === "number" ? lastPage.offset : lastParam;
      const next = offset + lastPage.devices.length;
      // Filtered total is authoritative when the API reports it. Without
      // one, a short page means the server ran out of matches.
      if (typeof lastPage.total === "number") return next < lastPage.total ? next : undefined;
      return lastPage.devices.length < FETCH_SIZE ? undefined : next;
    },
    staleTime: 60000,
  });

  const pages = useMemo(() => catalog?.pages ?? [], [catalog]);
  const lastPage = pages[pages.length - 1];

  // Flattened, deduped accumulation. Dedupe by device key so a device that
  // shifts across a page boundary can never render twice; the server
  // offset still advances by the raw page length (see getNextPageParam).
  const devices = useMemo(() => {
    const seen = new Set<string>();
    const out: SpecPayload[] = [];
    for (const page of pages) {
      for (const d of page.devices) {
        const key = deviceKey(d);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(d);
      }
    }
    return out;
  }, [pages]);

  const loadedCount = devices.length;
  // Filtered total before slicing (server truth for this query + brand).
  const total = typeof lastPage?.total === "number" ? lastPage.total : undefined;

  // Full index size for the hero. Remembered across searches (including
  // invalid ones, whose stub page reports 0) so the number never flashes
  // to a wrong value; only a real API value ever sets it.
  const [indexedTotal, setIndexedTotal] = useState<number | undefined>(undefined);
  useEffect(() => {
    const found = pages.find((p) => p.totalInRedis > 0)?.totalInRedis;
    if (typeof found === "number") setIndexedTotal(found);
  }, [pages]);

  // Dialogs and the tray keep working copies of device objects; resolve them
  // against everything loaded so far by key so appended pages and refetches
  // refresh their specs instead of leaving the snapshot taken at selection.
  const deviceByKey = useMemo(
    () => new Map(devices.map((d) => [deviceKey(d), d] as const)),
    [devices]
  );
  const detailsDevice = details ? (deviceByKey.get(deviceKey(details)) ?? details) : null;
  const compareDevices = useMemo(
    () => compareList.map((d) => deviceByKey.get(deviceKey(d)) ?? d),
    [compareList, deviceByKey]
  );

  // Reset visual paging when the query or brand changes, during render so
  // the old page size never paints a frame of the new result set. A
  // same-query refetch (data identity only) must not collapse a deep list.
  const pagingKey = `${filter}|${debouncedSearch}`;
  if (prevPagingKey !== pagingKey) {
    setPrevPagingKey(pagingKey);
    setVisibleCount(PAGE_SIZE);
  }

  const visibleDevices = useMemo(
    () => devices.slice(0, visibleCount),
    [devices, visibleCount]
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

  const resultsLabel =
    isError && !catalog
      ? "Couldn't load devices"
      : isLoading && !catalog
        ? "Loading…"
        : typeof total === "number" && total > 0
          ? visibleDevices.length === total
            ? `${total} devices`
            : `Showing ${visibleDevices.length} of ${total} devices`
          : loadedCount > PAGE_SIZE
            ? `Showing ${visibleDevices.length} of ${loadedCount} devices`
            : `${loadedCount} device${loadedCount === 1 ? "" : "s"}`;

  // Live announcements track the result total, filter, and query only. The
  // visible "Showing X of Y" count changes on every paged load, and putting
  // it in the live region would interrupt speech for every page appended.
  const liveResultsLabel =
    isError && !catalog
      ? "Couldn't load devices"
      : isLoading && !catalog
        ? "Loading devices"
        : `${total ?? loadedCount} device${(total ?? loadedCount) === 1 ? "" : "s"}${
            filter !== "All" ? `, ${filter}` : ""
          }${debouncedSearch ? `, for "${debouncedSearch}"` : ""}`;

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
    <div className="min-h-screen overflow-x-clip bg-surface font-sans text-on-surface">
      <ControlRailNav />
      <main id="main-content" className="mx-auto w-full max-w-[1360px] px-4 sm:px-6 lg:px-8">
        {/* Hero: one bold spend (the display headline), everything else
            quiet. The count is the real index size from the API. */}
        <section className="pb-10 pt-12 sm:pb-12 sm:pt-16">
          <div className="min-w-0 max-w-3xl">
            <h1 className="m3-display-medium m3-display-medium-emphasized text-balance text-on-surface">
              Find any phone and read every spec.
            </h1>
            <p className="m3-body-large mt-5 max-w-xl text-pretty text-on-surface-variant">
              Search real device hardware, open a complete datasheet, or line up three phones to
              see exactly what changes between them.
              {typeof indexedTotal === "number" && (
                <>
                  {" "}
                  <span className="m3-body-large-emphasized tabular-nums text-on-surface">
                    {indexedTotal.toLocaleString()} devices
                  </span>{" "}
                  indexed.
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
            <div className="sticky top-[65px] z-30 -mx-4 bg-surface px-4 pb-3 pt-3 sm:-mx-6 sm:px-6 lg:hidden">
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
              className="fade-edge-x mt-2 flex min-w-0 gap-2 overflow-x-auto px-1 pb-2 pt-1 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden"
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
              <div className="mt-8">
                <h3 className="m3-label-large text-on-surface-variant">Brand</h3>
                <ul className="mt-2 space-y-1">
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
              <p className="flex flex-wrap items-center gap-x-2 px-1 pb-5 pt-5 text-[14px] text-on-surface-variant lg:pt-0">
                <span className="font-medium tabular-nums text-on-surface">{resultsLabel}</span>
                {filter !== "All" && <span>· {filter}</span>}
                {debouncedSearch && <span>· “{debouncedSearch}”</span>}
                {lastPage?.autoEnriched && <span>· New match cached</span>}
              </p>
              <span className="sr-only" aria-live="polite">
                {liveResultsLabel}
              </span>

              <div className="min-h-[400px] pb-16">
                {isError && !catalog ? (
                  <StateCard
                    icon={<WifiOff size={24} />}
                    title="Couldn't load the catalog"
                    text="Check your connection and try again."
                  >
                    <button onClick={() => refetch()} className={cn(BTN_FILLED, "h-12 px-6")}>
                      <RefreshCw size={15} />
                      Try again
                    </button>
                  </StateCard>
                ) : isLoading && !catalog ? (
                  <>
                    <p className="sr-only">Loading devices</p>
                    <DeviceEntrySkeleton />
                  </>
                ) : loadedCount > 0 ? (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-1">
                      {visibleDevices.map((dev) => (
                        <DeviceEntry
                          key={deviceKey(dev)}
                          device={dev}
                          compareSelected={compareKeys.has(deviceKey(dev))}
                          compareDisabled={compareFull && !compareKeys.has(deviceKey(dev))}
                          onOpen={() => setDetails(dev)}
                          onToggleCompare={() => toggleCompare(dev)}
                        />
                      ))}
                    </div>
                    <div ref={loadMoreRef} className="pt-10">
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
                          <button
                            onClick={() => void fetchNextPage()}
                            className={cn(BTN_OUTLINED, "h-12 px-6")}
                          >
                            <RefreshCw size={15} />
                            Try again
                          </button>
                        </div>
                      ) : hasMore ? (
                        <div className="flex justify-center">
                          <button onClick={loadMore} className={cn(BTN_OUTLINED, "h-12 px-7")}>
                            {hasMoreVisible
                              ? `Show ${Math.min(PAGE_SIZE, loadedCount - visibleCount)} more`
                              : "Show more"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-4 px-1">
                          <span aria-hidden="true" className="h-px flex-1 bg-outline-variant/40" />
                          <p className="text-[14px] tabular-nums text-on-surface-variant">
                            End of catalog: {(total ?? loadedCount).toLocaleString()} devices
                          </p>
                          <span aria-hidden="true" className="h-px flex-1 bg-outline-variant/40" />
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <StateCard
                    icon={<Search size={24} />}
                    title={invalidQuery ? "That search can't run" : "No devices found"}
                    text={
                      invalidQuery
                        ? "The search contains characters a model name never has. Try a plain name like Galaxy S24 or Pixel 9."
                        : `No match for this search${filter !== "All" ? ` in ${filter}` : ""}. Try a different model name.`
                    }
                  >
                    {search && (
                      <button
                        onClick={clearSearchAndFocus}
                        className={cn(BTN_OUTLINED, "h-12 px-6")}
                      >
                        Clear search
                      </button>
                    )}
                    {filter !== "All" && (
                      <button onClick={() => setFilter("All")} className={cn(BTN_FILLED, "h-12 px-6")}>
                        Show all brands
                      </button>
                    )}
                  </StateCard>
                )}
              </div>
            </div>
          </div>
        </section>

        <p className="mb-10 mt-6 text-xs text-on-surface-variant">
          Specifications and device photos are provided by GSMArena and served through the spec
          API.
        </p>
      </main>
      <ColophonFooter />
      {/* Scroll room so the fixed compare tray never covers the footer at the bottom. */}
      {compareList.length > 0 && (
        <div aria-hidden="true" className="h-[calc(76px+env(safe-area-inset-bottom))] sm:h-[92px]" />
      )}

      {/* Compare tray */}
      <AnimatePresence>
        {compareList.length > 0 && (
          <motion.div
            initial={reduceMotion ? false : { y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
            transition={DASH_MOTION.spatial}
            className="pointer-events-none fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] flex justify-center sm:inset-x-0 sm:bottom-6"
          >
            <div className="pointer-events-auto flex w-full max-w-[540px] items-center gap-2 rounded-[28px] bg-surface-container-highest p-2 pl-3 shadow-lg sm:w-auto sm:max-w-none sm:rounded-full">
              <div className="flex shrink-0 items-center">
                {compareDevices.map((d, i) => (
                  <button
                    key={deviceKey(d)}
                    ref={(el) => {
                      if (el) trayRemoveRefs.current.set(deviceKey(d), el);
                      else trayRemoveRefs.current.delete(deviceKey(d));
                    }}
                    onClick={() => {
                      // This button unmounts itself on removal; land focus on
                      // the next avatar (or search when the tray empties).
                      const remaining = compareDevices.filter((x) => deviceKey(x) !== deviceKey(d));
                      const next = remaining[i] ?? remaining[remaining.length - 1];
                      if (next) trayRemoveRefs.current.get(deviceKey(next))?.focus({ preventScroll: true });
                      else focusSearchInput({ preventScroll: true });
                      toggleCompare(d);
                    }}
                    aria-label={`Remove ${d.matched_device} from compare`}
                    title={`Remove ${d.matched_device}`}
                    className={cn(
                      "relative -ml-2 h-11 w-11 overflow-hidden rounded-full border-2 border-surface-container-highest bg-white transition-colors duration-200 ease-out first:ml-0 [@media(hover:hover)]:hover:border-primary-container",
                      FOCUS
                    )}
                    style={{ zIndex: 10 - i }}
                  >
                    <img
                      src={d.image || FALLBACK_IMG}
                      alt=""
                      className="h-full w-full object-contain p-1"
                      loading="lazy"
                      decoding="async"
                      onError={handleImgError}
                    />
                  </button>
                ))}
              </div>

              <span className="shrink-0 text-[14px] font-medium tabular-nums">
                {compareList.length}/{MAX_COMPARE}
                <span className="ml-1.5 hidden font-normal text-on-surface-variant sm:inline">
                  {compareFull ? "Full" : compareList.length < 2 ? "Pick one more" : "selected"}
                </span>
              </span>

              <div className="ml-auto flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
                <button
                  onClick={() => setCompareList([])}
                  aria-label="Clear compare"
                  className={cn(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-colors duration-200 ease-out [@media(hover:hover)]:hover:bg-error/10 [@media(hover:hover)]:hover:text-error",
                    FOCUS
                  )}
                >
                  <Trash2 size={16} />
                </button>
                <button
                  data-compare-open="true"
                  onClick={() => compareList.length >= 2 && setCompareOpen(true)}
                  disabled={compareList.length < 2}
                  className={cn(BTN_FILLED, "h-11 flex-1 px-5 sm:flex-none")}
                >
                  <ArrowLeftRight size={15} />
                  Compare
                </button>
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
