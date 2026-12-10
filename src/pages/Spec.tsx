import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { m as motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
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
  brandMatchesFilter,
  deviceKey,
  getBrand,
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
  FactRow,
  FilterChip,
  SearchBar,
  StateCard,
} from "@/components/spec/spec-ui";
import { CompareDialog, SpecDetailsDialog } from "@/components/spec/spec-dialogs";

/* ── Page ───────────────────────────────────────────────────────────────
   Reference-desk layout with three breakpoint states:
   - phones (<640px): sticky big search bar, scrolling brand chips, and a
     single column of compact device rows;
   - tablets (640–1023px): same controls, two-column entry cards;
   - desktop (≥1024px): sticky filter rail (search + vertical brand list +
     live catalog counts) beside a single column of wide reference rows. */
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
  // Paged rendering: mounting 700+ cards at once is what caused the lag.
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

  const { data, isLoading, isFetching, isError, refetch } = useQuery<CatalogResponse>({
    queryKey: ["specs", debouncedSearch],
    queryFn: async ({ signal }) => {
      const q = debouncedSearch.trim();
      if (q && isInvalidSpecQuery(q)) {
        return { totalInRedis: 0, count: 0, query: q, autoEnriched: false, devices: [] } satisfies CatalogResponse;
      }
      const res = await fetch(`/api/spec?json=1&q=${encodeURIComponent(q)}`, { signal });
      if (!res.ok) throw new Error("Failed to fetch catalog");
      return res.json();
    },
    staleTime: 60000,
  });

  const devices = useMemo(() => {
    const seen = new Set<string>();
    return (data?.devices ?? []).filter((d) => {
      const key = deviceKey(d);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [data]);

  // Dialogs and the tray keep working copies of device objects; resolve them
  // against the current catalog by key so a background refetch refreshes their
  // specs instead of leaving the snapshot taken when they were selected.
  const deviceByKey = useMemo(
    () => new Map(devices.map((d) => [deviceKey(d), d] as const)),
    [devices]
  );
  const detailsDevice = details ? (deviceByKey.get(deviceKey(details)) ?? details) : null;
  const compareDevices = useMemo(
    () => compareList.map((d) => deviceByKey.get(deviceKey(d)) ?? d),
    [compareList, deviceByKey]
  );

  const brandCounts = useMemo(() => {
    const counts = new Map<string, number>();
    devices.forEach((d) => {
      const b = getBrand(d.matched_device);
      counts.set(b, (counts.get(b) ?? 0) + 1);
      // Roll sub-brand counts up into the Xiaomi tab.
      if (b === "Redmi" || b === "Poco") {
        counts.set("Xiaomi", (counts.get("Xiaomi") ?? 0) + 1);
      }
    });
    return counts;
  }, [devices]);

  const filteredDevices = useMemo(() => {
    if (filter === "All") return devices;
    return devices.filter((dev) => brandMatchesFilter(getBrand(dev.matched_device), filter));
  }, [devices, filter]);

  // Reset paging when the query or brand changes, during render so the old
  // page size never paints a frame of the new result set. A same-query
  // refetch (data identity only) must not collapse a scrolled-deep list.
  const pagingKey = `${filter}|${debouncedSearch}`;
  if (prevPagingKey !== pagingKey) {
    setPrevPagingKey(pagingKey);
    setVisibleCount(PAGE_SIZE);
  }

  const visibleDevices = useMemo(
    () => filteredDevices.slice(0, visibleCount),
    [filteredDevices, visibleCount]
  );
  const hasMore = visibleCount < filteredDevices.length;

  // Auto-load the next page when the sentinel scrolls into view. The observer
  // is recreated after each page so a sentinel that stays within the margin
  // (very tall viewport) keeps loading instead of waiting for a re-crossing
  // that never comes; the button below remains the manual fallback.
  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || !hasMore) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount(Math.min(visibleCount + PAGE_SIZE, filteredDevices.length));
        }
      },
      { rootMargin: "800px 0px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, filteredDevices.length, visibleCount]);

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
    isError && !data
      ? "Couldn't load devices"
      : isLoading
        ? "Loading…"
        : filteredDevices.length > PAGE_SIZE
          ? `Showing ${visibleDevices.length} of ${filteredDevices.length} devices`
          : `${filteredDevices.length} device${filteredDevices.length === 1 ? "" : "s"}`;

  // Live announcements track the result total, filter, and query only. The
  // visible "Showing X of Y" count changes on every paged load, and putting
  // it in the live region would interrupt speech for every page appended.
  const liveResultsLabel =
    isError && !data
      ? "Couldn't load devices"
      : isLoading && !data
        ? "Loading devices"
        : `${filteredDevices.length} device${filteredDevices.length === 1 ? "" : "s"}${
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
        {/* Hero */}
        <section className="flex flex-col gap-6 pb-8 pt-10 sm:pb-10 sm:pt-14 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0 max-w-3xl">
            <h1
              className="text-balance font-display font-extrabold tracking-tight text-on-surface"
              style={{ fontSize: "clamp(2.25rem, 5vw, 3.5rem)", lineHeight: 1.06 }}
            >
              Find any phone and read every spec.
            </h1>
            <p className="mt-4 max-w-xl text-pretty text-[16px] leading-relaxed text-on-surface-variant">
              Search real device hardware, open a complete datasheet, or line up three phones to see
              exactly what changes between them.
              {typeof data?.totalInRedis === "number" && (
                <>
                  {" "}
                  <span className="font-medium tabular-nums text-on-surface">
                    {data.totalInRedis.toLocaleString()} devices
                  </span>{" "}
                  indexed.
                </>
              )}
            </p>
          </div>
          <div className="hidden shrink-0 rounded-[24px] bg-surface-container px-5 py-4 md:block">
            <ul className="space-y-2.5 text-[14px] text-on-surface-variant">
              <li className="flex items-center gap-2.5">
                <Search size={16} className="shrink-0" />
                <span>
                  Press{" "}
                  <kbd className="rounded-md border border-outline-variant px-1.5 py-0.5 text-[12px] font-medium text-on-surface">
                    /
                  </kbd>{" "}
                  to search
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <ArrowLeftRight size={16} className="shrink-0" />
                <span>Compare up to {MAX_COMPARE} devices</span>
              </li>
            </ul>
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
              {BRANDS.map((brand) => (
                <FilterChip
                  key={brand}
                  label={brand}
                  active={filter === brand}
                  count={brand === "All" ? devices.length || undefined : brandCounts.get(brand)}
                  onClick={() => setFilter(brand)}
                />
              ))}
            </div>

            {/* Desktop: sticky filter rail */}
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
              <div className="mt-7">
                <h3 className="text-[14px] font-medium text-on-surface-variant">Brand</h3>
                <ul className="mt-2 space-y-1">
                  {BRANDS.map((brand) => (
                    <li key={brand}>
                      <BrandListItem
                        label={brand}
                        active={filter === brand}
                        count={brand === "All" ? devices.length || undefined : brandCounts.get(brand)}
                        onClick={() => setFilter(brand)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-8 rounded-[24px] bg-surface-container p-5">
                <h3 className="font-display text-[16px] font-bold">Catalog</h3>
                <dl className="mt-2 divide-y divide-outline-variant/30">
                  {typeof data?.totalInRedis === "number" && (
                    <FactRow label="Indexed devices" value={data.totalInRedis.toLocaleString()} />
                  )}
                  <FactRow label="Showing" value={`${visibleDevices.length} of ${filteredDevices.length}`} />
                  <FactRow label="For compare" value={`${compareList.length}/${MAX_COMPARE}`} />
                </dl>
              </div>
            </aside>

            {/* Results column */}
            <div className="min-w-0 lg:col-start-2 lg:row-start-1">
              <p className="flex flex-wrap items-center gap-x-2 px-1 pb-5 pt-5 text-[14px] text-on-surface-variant lg:pt-0">
                <span className="font-medium tabular-nums text-on-surface">{resultsLabel}</span>
                {filter !== "All" && <span>· {filter}</span>}
                {debouncedSearch && <span>· “{debouncedSearch}”</span>}
                {data?.autoEnriched && <span>· New match cached</span>}
              </p>
              <span className="sr-only" aria-live="polite">
                {liveResultsLabel}
              </span>

              <div className="min-h-[400px] pb-16">
                {isError && !data ? (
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
                ) : isLoading && !data ? (
                  <>
                    <p className="sr-only">Loading devices</p>
                    <DeviceEntrySkeleton />
                  </>
                ) : filteredDevices.length > 0 ? (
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
                    {hasMore && (
                      <div ref={loadMoreRef} className="flex justify-center pt-10">
                        <button
                          onClick={() =>
                            setVisibleCount((c) => Math.min(c + PAGE_SIZE, filteredDevices.length))
                          }
                          className={cn(BTN_OUTLINED, "h-12 px-7")}
                        >
                          Show {Math.min(PAGE_SIZE, filteredDevices.length - visibleDevices.length)} more
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <StateCard
                    icon={<Search size={24} />}
                    title="No devices found"
                    text={`Try a different model name${
                      filter !== "All" ? ` or clear the ${filter} filter` : ""
                    }.`}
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
          Specifications and device photos © GSMArena. Served via <code className="font-mono">/api/spec</code>.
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
            <div className="pointer-events-auto flex w-full max-w-[540px] items-center gap-2 rounded-[28px] border border-outline-variant/50 bg-surface-container-highest p-2 pl-3 shadow-xl sm:w-auto sm:max-w-none sm:rounded-full">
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
                      "relative -ml-2 h-11 w-11 overflow-hidden rounded-full border-2 border-surface-container-highest bg-white transition-transform duration-200 ease-out active:scale-95 motion-reduce:active:scale-100 first:ml-0 [@media(hover:hover)]:hover:scale-105",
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
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition-[background-color,color,transform] duration-200 ease-out active:scale-95 motion-reduce:active:scale-100 [@media(hover:hover)]:hover:bg-error/10 [@media(hover:hover)]:hover:text-error",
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
