import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import { allTools, categories, totalTools } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import ControlRailNav from "@/components/landing/ControlRailNav";
import ColophonFooter from "@/components/landing/ColophonFooter";
import { DASH_MOTION, PRESS_SPRING } from "@/lib/motion";

function matchesToolQuery(
  tool: { name: string; desc: string; categoryName: string },
  q: string,
) {
  return (
    tool.name.toLowerCase().includes(q) ||
    tool.desc.toLowerCase().includes(q) ||
    tool.categoryName.toLowerCase().includes(q)
  );
}

// Derived once from the synced manifest so the fact line can never go stale.
const NETWORK_COUNT = allTools.filter((t) => t.requiresNetwork).length;
const OFFLINE_COUNT = allTools.length - NETWORK_COUNT;
const BETA_COUNT = allTools.filter((t) => t.beta).length;

// Deep link state. Unknown values are ignored safely: an unknown category
// falls back to "all" and an unknown tool slug is treated as no pick, so a
// hand-edited or stale link still lands on a sensible catalog.
function readParam(name: string) {
  return new URLSearchParams(window.location.search).get(name);
}

function initialCategoryId(): string {
  const raw = readParam("cat");
  return raw && categories.some((c) => c.id === raw) ? raw : "all";
}

function initialToolSlug(): string | null {
  const raw = readParam("tool");
  return raw && allTools.some((t) => t.slug === raw) ? raw : null;
}

// Track the CSS grid column count (2 below sm, 3 at sm, 4 at lg) so the
// detail card can slot in directly under the selected tile row.
function useGridColumns() {
  const read = () =>
    window.matchMedia("(min-width: 1024px)").matches
      ? 4
      : window.matchMedia("(min-width: 640px)").matches
        ? 3
        : 2;
  const [cols, setCols] = useState<number>(() =>
    typeof window === "undefined" ? 2 : read(),
  );
  useEffect(() => {
    const lg = window.matchMedia("(min-width: 1024px)");
    const sm = window.matchMedia("(min-width: 640px)");
    const update = () => setCols(read());
    update();
    lg.addEventListener("change", update);
    sm.addEventListener("change", update);
    return () => {
      lg.removeEventListener("change", update);
      sm.removeEventListener("change", update);
    };
  }, []);
  return cols;
}

const railButtonClass = (active: boolean) =>
  `inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[20px] px-4 py-2 text-sm font-semibold leading-5 transition-[background-color,color,border-radius] duration-200 active:rounded-[14px] motion-reduce:transition-none focus-visible:outline-offset-[-3px] ${
    active
      ? "!rounded-full"
      : "bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-on-surface active:bg-surface-container-high"
  }`;

const railButtonStyle = (active: boolean) =>
  active
    ? {
        background: "hsl(var(--md-primary))",
        color: "hsl(var(--md-on-primary))",
      }
    : undefined;

/**
 * The full tool catalog at /tools: an M3 search bar, a category rail, and an
 * app style tile grid synced from the app manifest. Tapping a tile selects
 * it and opens a detail card directly under that tile row, so the preview
 * always sits next to the pick that produced it. There is no inner scroll
 * trap at any width: the catalog flows with the page.
 *
 * URL contract, synced with replaceState (never push):
 *   ?q=<trimmed search>   omitted when empty
 *   ?cat=<categoryId>     omitted for "all"
 *   ?tool=<slug>          only an explicit pick that is currently visible
 * Filters define the visible set. A tool pick outside that set is not
 * written and the preview falls back to the first visible tool, so a shared
 * link always describes what is on screen. replaceState keeps the back
 * button sane: it leaves the page instead of stepping through every
 * keystroke and tile tap.
 */
export default function Tools() {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategoryId);
  const [query, setQuery] = useState<string>(() => readParam("q") ?? "");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialToolSlug);
  const searchRef = useRef<HTMLInputElement>(null);
  const reduceMotion = useReducedMotion();
  const gridCols = useGridColumns();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allTools.filter((tool) => {
      if (activeCategory !== "all" && tool.categoryId !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return matchesToolQuery(tool, q);
    });
  }, [activeCategory, query]);

  const findFirstVisible = (catId: string, queryRaw: string) => {
    const q = queryRaw.trim().toLowerCase();
    return (
      allTools.find((tool) => {
        if (catId !== "all" && tool.categoryId !== catId) return false;
        if (!q) return true;
        return matchesToolQuery(tool, q);
      }) ?? null
    );
  };

  // Pick the first tool visible under the new category and the current
  // search, so an explicit filter click never stores a hidden selection.
  const pickCategory = (catId: string) => {
    setActiveCategory(catId);
    setSelectedSlug(findFirstVisible(catId, query)?.slug ?? null);
  };

  // Reset returns to the bare catalog: no query, no category, and no
  // explicit pick, so the URL clears too and the preview is the first tool.
  const resetFilters = () => {
    setQuery("");
    setActiveCategory("all");
    setSelectedSlug(null);
  };

  // The detail card follows the first visible result when a search or
  // filter hides the picked tool, so the preview never contradicts the
  // grid. An empty result set previews nothing rather than a stale pick.
  const inspectorTool =
    filtered.find((t) => t.slug === selectedSlug) ?? filtered[0] ?? null;

  const inspectorIndex = inspectorTool
    ? filtered.findIndex((t) => t.slug === inspectorTool.slug)
    : -1;
  const insertAfterIndex =
    inspectorIndex < 0
      ? -1
      : Math.min(
          filtered.length - 1,
          inspectorIndex - (inspectorIndex % gridCols) + gridCols - 1,
        );

  // Selection never scrolls the page, for pointer or keyboard alike. The
  // detail card moves to the pick in place (tiles glide via layout), so a
  // keyboard activation (event.detail 0) keeps focus and scroll position
  // in the grid instead of travelling to a detached panel.
  const chooseTool = (slug: string) => {
    setSelectedSlug(slug);
  };

  // Keep the current filters shareable without remounting the route,
  // following the Spec page pattern. Params this page does not own are
  // left untouched.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trimmed = query.trim();
    if (trimmed) params.set("q", trimmed);
    else params.delete("q");
    if (activeCategory !== "all") params.set("cat", activeCategory);
    else params.delete("cat");
    const visiblePick =
      selectedSlug && filtered.some((t) => t.slug === selectedSlug)
        ? selectedSlug
        : null;
    if (visiblePick) params.set("tool", visiblePick);
    else params.delete("tool");
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${qs ? `?${qs}` : ""}`,
    );
  }, [query, activeCategory, selectedSlug, filtered]);

  // "/" or Cmd/Ctrl+K focuses the catalog search. Never steal focus while
  // the user is typing in a field (there are no dialogs on this page).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable === true;
      if (typing || event.isComposing) return;
      // Plain "/" only: Cmd/Ctrl/Alt combos (e.g. browser quick find) keep
      // their native meaning instead of being hijacked into search focus.
      const isSearchShortcut =
        (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey);
      if (isSearchShortcut) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const railItems = [
    { id: "all", label: `All (${totalTools})`, icon: "apps" },
    ...categories.map((cat) => ({ id: cat.id, label: cat.name, icon: cat.icon })),
  ];

  return (
    <div className="min-h-screen overflow-x-clip bg-surface font-sans text-on-surface">
      <ControlRailNav />

      <main
        id="main-content"
        className="mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 lg:pt-14"
      >
        <div>
          <h1 className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl">
            <span className="tabular-nums text-primary-ink">{totalTools}</span> tools, one
            dashboard.
          </h1>
          <p className="mt-3 max-w-2xl text-pretty text-base leading-relaxed text-on-surface-variant">
            The same grid as the app, synced tool by tool. Tap any tile to see what it does and
            whether it ever touches the network. This page only describes the tools. To use
            them, open the Android app.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-on-surface-variant">
            <span className="tabular-nums">{categories.length}</span> categories,{" "}
            <span className="tabular-nums">{OFFLINE_COUNT}</span> fully offline,{" "}
            <span className="tabular-nums">{NETWORK_COUNT}</span> connect on tap
            {BETA_COUNT > 0 && (
              <>
                , <span className="tabular-nums">{BETA_COUNT}</span> in beta
              </>
            )}
            .
          </p>
        </div>

        <div className="mt-8">
          <label htmlFor="tools-search" className="sr-only">
            Search {totalTools} tools
          </label>
          <div
            className="group flex min-h-[56px] items-center gap-3 rounded-full bg-surface-container-high px-5 transition-[background-color,border-radius,box-shadow] duration-200 focus-within:rounded-[28px] focus-within:bg-surface-container-highest focus-within:shadow-[0_0_0_2px_hsl(var(--md-outline))] motion-reduce:transition-none"
            style={{
              border: "1px solid hsl(var(--md-outline-variant) / 0.45)",
            }}
          >
            <Symbol
              name="search"
              size={20}
              className="shrink-0 text-on-surface-variant transition-colors group-focus-within:text-on-surface"
            />
            <input
              ref={searchRef}
              id="tools-search"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="tools-result-count"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${totalTools} tools…`}
              className="min-w-0 w-full bg-transparent text-base text-on-surface placeholder:text-on-surface-variant focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? (
              <button
                type="button"
                onClick={(event) => {
                  setQuery("");
                  // The button unmounts once the query is empty; a keyboard
                  // user would lose focus to the body without this.
                  if (event.detail === 0) searchRef.current?.focus();
                }}
                aria-label="Clear search"
                className="-mr-3 grid h-11 w-11 shrink-0 place-items-center rounded-full text-on-surface-variant transition-[background-color,color,transform] duration-150 hover:bg-surface-container-highest hover:text-on-surface active:scale-90 motion-reduce:transition-none"
              >
                <Symbol name="close" size={16} />
              </button>
            ) : (
              <kbd className="mr-1 hidden shrink-0 rounded-md border border-outline-variant px-2 py-0.5 text-[12px] font-medium text-on-surface-variant sm:block">
                /
              </kbd>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter tools by category"
            className="fade-edge-x scrollbar-none -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-1 lg:flex-wrap lg:[mask-image:none] lg:[-webkit-mask-image:none]"
          >
            {railItems.map((item) => {
              const active = activeCategory === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => pickCategory(item.id)}
                  className={railButtonClass(active)}
                  style={railButtonStyle(active)}
                >
                  <Symbol name={active ? "check" : item.icon} size={16} filled={active} />
                  <span className="tabular-nums">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <p
          id="tools-result-count"
          className="mt-4 text-sm font-semibold leading-5 tabular-nums text-on-surface-variant"
          aria-live="polite"
        >
          Showing {filtered.length} of {totalTools} tools
          {activeCategory !== "all" &&
            ` in ${categories.find((c) => c.id === activeCategory)?.name ?? activeCategory}`}
          {query.trim() && ` matching “${query.trim()}”`}
        </p>

        {/* Tile grid with the detail card slotted under the selected row.
            Explicit minmax(0,1fr) tracks keep long tool names from forcing
            the grid wider than its container. */}
        <div className="mt-4 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-3 sm:grid-cols-[repeat(3,minmax(0,1fr))] lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          {filtered.length === 0 ? (
            <div
              className="col-span-full rounded-[28px] border border-dashed px-6 py-10 text-center"
              style={{ borderColor: "hsl(var(--md-outline-variant) / 0.6)" }}
            >
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-container-high text-on-surface-variant">
                <Symbol name="search_off" size={24} />
              </span>
              <p className="mt-3 text-sm font-semibold text-on-surface">
                No matching tools for &ldquo;{query}&rdquo;
              </p>
              <p className="mt-1 text-sm text-on-surface-variant">
                Try a different search or category.
              </p>
              <button
                type="button"
                onClick={(event) => {
                  resetFilters();
                  // Same focus loss as Clear search: this button unmounts
                  // when results return.
                  if (event.detail === 0) searchRef.current?.focus();
                }}
                className="mt-4 min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold leading-5 transition-[transform,border-radius] duration-150 active:scale-[0.97] motion-reduce:transition-none focus-visible:outline-offset-[-3px]"
                style={{
                  background: "hsl(var(--md-primary-container))",
                  color: "hsl(var(--md-on-primary-container))",
                }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            filtered.map((tool, index) => {
              const selected = inspectorTool?.slug === tool.slug;
              return (
                <Fragment key={tool.slug}>
                  <m.button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => chooseTool(tool.slug)}
                    layout={!reduceMotion}
                    whileTap={reduceMotion ? undefined : { scale: 0.97 }}
                    transition={{ layout: DASH_MOTION.spatial, scale: PRESS_SPRING }}
                    className={`group relative flex min-h-[124px] min-w-0 flex-col rounded-[24px] p-4 text-left transition-[background-color,color,border-radius] duration-200 active:rounded-[16px] motion-reduce:transition-none focus-visible:outline-offset-[-3px] ${
                      selected
                        ? ""
                        : "bg-surface-container-low text-on-surface hover:bg-surface-container active:bg-surface-container-high"
                    }`}
                    style={
                      selected
                        ? {
                            background: "hsl(var(--md-primary-container))",
                            color: "hsl(var(--md-on-primary-container))",
                          }
                        : undefined
                    }
                  >
                    <span
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-[16px] transition-[border-radius] duration-200 group-active:rounded-[12px] motion-reduce:transition-none"
                      style={{
                        background: `${tool.accent}22`,
                        color: tool.accent,
                      }}
                    >
                      <Symbol name={tool.icon} size={20} filled={selected} />
                    </span>
                    {selected && (
                      <m.span
                        initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ scale: PRESS_SPRING, opacity: DASH_MOTION.fastEffects }}
                        className="absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full"
                        style={{
                          background: "hsl(var(--md-primary))",
                          color: "hsl(var(--md-on-primary))",
                        }}
                      >
                        <Symbol name="check" size={14} filled />
                      </m.span>
                    )}
                    <span className="mt-auto min-w-0 pt-3">
                      <span
                        className={`block line-clamp-2 text-[15px] leading-5 tracking-[-0.01em] ${
                          selected ? "font-bold" : "font-semibold"
                        }`}
                      >
                        {tool.name}
                      </span>
                      <span className="mt-1 flex min-w-0 items-center gap-1.5">
                        <span className="min-w-0 truncate text-xs leading-4 opacity-75">
                          {tool.categoryName}
                        </span>
                        {tool.beta && (
                          <span
                            className="inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4"
                            style={{
                              background: "hsl(var(--md-tertiary-container))",
                              color: "hsl(var(--md-on-tertiary-container))",
                            }}
                          >
                            Beta
                          </span>
                        )}
                      </span>
                    </span>
                  </m.button>

                  {index === insertAfterIndex && inspectorTool && (
                    <div className="col-span-full min-w-0">
                      {/* Not a live region: it re-renders on every search
                          keystroke that changes the first result, and the
                          result count above already announces filters. */}
                      <m.div
                        key={inspectorTool.slug}
                        initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ y: DASH_MOTION.fast, opacity: DASH_MOTION.fastEffects }}
                        className="rounded-[28px] p-5 sm:p-6"
                        style={{
                          background: "hsl(var(--md-surface-container))",
                          border: "1px solid hsl(var(--md-outline-variant) / 0.4)",
                        }}
                      >
                        <div className="flex items-start gap-4">
                          <span
                            className="grid h-14 w-14 shrink-0 place-items-center rounded-[16px]"
                            style={{
                              background: `${inspectorTool.accent}22`,
                              color: inspectorTool.accent,
                            }}
                          >
                            <Symbol name={inspectorTool.icon} size={28} filled />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                              <h2 className="min-w-0 text-lg font-bold leading-snug tracking-tight text-on-surface sm:text-xl">
                                {inspectorTool.name}
                              </h2>
                              {inspectorTool.beta && (
                                <span
                                  className="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-semibold leading-4"
                                  style={{
                                    background: "hsl(var(--md-tertiary-container))",
                                    color: "hsl(var(--md-on-tertiary-container))",
                                  }}
                                >
                                  Beta
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[13px] leading-5 text-on-surface-variant">
                              {inspectorTool.categoryName}
                            </p>
                            <p className="mt-2 max-w-2xl text-pretty text-[15px] leading-6 text-on-surface-variant">
                              {inspectorTool.desc}
                            </p>
                            <div className="mt-4 flex flex-wrap items-center gap-2">
                              <span
                                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold leading-4"
                                style={{
                                  background: "hsl(var(--md-surface-container-high))",
                                  color: "hsl(var(--md-on-surface))",
                                }}
                              >
                                <Symbol
                                  name={inspectorTool.requiresNetwork ? "wifi" : "wifi_off"}
                                  size={14}
                                  filled={!inspectorTool.requiresNetwork}
                                />
                                {inspectorTool.requiresNetwork
                                  ? "Connects on tap"
                                  : "Offline"}
                              </span>
                              <span className="text-[13px] leading-5 text-on-surface-variant">
                                {inspectorTool.requiresNetwork
                                  ? "Connects to the network only when you use it."
                                  : "Works entirely on your phone, no connection needed."}
                              </span>
                            </div>
                          </div>
                        </div>
                      </m.div>
                    </div>
                  )}
                </Fragment>
              );
            })
          )}
        </div>
      </main>

      <ColophonFooter />
    </div>
  );
}
