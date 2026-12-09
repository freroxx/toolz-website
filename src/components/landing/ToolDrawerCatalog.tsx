import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { m, useReducedMotion } from "framer-motion";
import { allTools, categories, totalTools } from "@/lib/tools-catalog";
import { Symbol } from "@/components/ui/Symbol";
import { ExpressiveReveal } from "@/components/expressive/ExpressiveReveal";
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

// Derived once from the synced manifest so the fact row can never go stale.
const NETWORK_COUNT = allTools.filter((t) => t.requiresNetwork).length;
const OFFLINE_COUNT = allTools.length - NETWORK_COUNT;
const BETA_COUNT = allTools.filter((t) => t.beta).length;

// Track the CSS grid column count (2 below sm, 3 at sm, 4 at lg) so the
// inspector card can slot in directly under the selected tile's row instead
// of detaching from the selection at the top or bottom of the directory.
function useCatalogColumns() {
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

/**
 * The full tool directory, always visible: an M3 search bar, a category
 * rail, and an app-style tile grid synced from the app manifest. Tapping a
 * tile morphs it into its selected shape and opens an expressive detail
 * card directly under that tile's row, so the preview always sits next to
 * the pick that produced it. There is no inner scroll trap at any width:
 * the directory flows with the page.
 */
export function ToolDrawerCatalog() {
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [query, setQuery] = useState<string>("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(() => allTools[0]?.slug ?? null);
  const searchRef = useRef<HTMLInputElement>(null);
  const reduceMotion = useReducedMotion();
  const gridCols = useCatalogColumns();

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

  // Pick the first tool visible under the new category and the current
  // search, so an explicit filter click never stores a hidden selection.
  // The override lets Reset clear the query and the selection together.
  const chooseCategory = (catId: string, queryOverride?: string) => {
    setActiveCategory(catId);
    const q = (queryOverride ?? query).trim().toLowerCase();
    const first = allTools.find((tool) => {
      if (catId !== "all" && tool.categoryId !== catId) return false;
      if (!q) return true;
      return matchesToolQuery(tool, q);
    });
    setSelectedSlug(first?.slug ?? null);
  };

  // The inspector follows the first visible result when a search or filter
  // hides the picked tool, so the preview never contradicts the grid. An
  // empty result set previews nothing rather than a stale pick.
  const inspectorTool = filtered.find((t) => t.slug === selectedSlug) ?? filtered[0] ?? null;

  // Grid index after which the detail card renders: the last tile of the
  // inspector tool's row, so the card never leaves an orphan tile behind.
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

  return (
    <section
      id="catalog"
      tabIndex={-1}
      aria-labelledby="catalog-heading"
      className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 focus:outline-none sm:px-6 lg:py-24"
    >
      <ExpressiveReveal>
        <div>
          <h2
            id="catalog-heading"
            className="text-balance text-3xl font-extrabold leading-tight tracking-tight text-on-surface sm:text-4xl"
          >
            <span className="tabular-nums text-primary-ink">{totalTools}</span> tools, one
            dashboard.
          </h2>
          <p className="mt-3 max-w-2xl text-pretty text-base leading-relaxed text-on-surface-variant">
            The same grid as the app, synced tool by tool. Tap any tile to see what it does and
            whether it ever touches the network.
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
      </ExpressiveReveal>

      {/* Search and category rail */}
      <ExpressiveReveal delay={0.05}>
        <div className="mt-8">
          <label htmlFor="tool-catalog-search" className="sr-only">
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
              id="tool-catalog-search"
              type="search"
              enterKeyHint="search"
              aria-describedby="catalog-result-count"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${totalTools} tools…`}
              className="min-w-0 w-full bg-transparent text-base text-on-surface placeholder:text-on-surface-variant focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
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
            )}
          </div>

          <div
            role="group"
            aria-label="Filter tools by category"
            className="fade-edge-x scrollbar-none -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:px-1 lg:flex-wrap lg:[mask-image:none] lg:[-webkit-mask-image:none]"
          >
            <button
              type="button"
              aria-pressed={activeCategory === "all"}
              onClick={() => chooseCategory("all")}
              className={railButtonClass(activeCategory === "all")}
              style={railButtonStyle(activeCategory === "all")}
            >
              <Symbol
                name={activeCategory === "all" ? "check" : "apps"}
                size={16}
                filled={activeCategory === "all"}
              />
              <span className="tabular-nums">All ({totalTools})</span>
            </button>
            {categories.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseCategory(cat.id)}
                  className={railButtonClass(active)}
                  style={railButtonStyle(active)}
                >
                  <Symbol name={active ? "check" : cat.icon} size={16} filled={active} />
                  {cat.name}
                </button>
              );
            })}
          </div>
        </div>
      </ExpressiveReveal>

      <p
        id="catalog-result-count"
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
                setQuery("");
                chooseCategory("all", "");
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
                            <h3 className="min-w-0 text-lg font-bold leading-snug tracking-tight text-on-surface sm:text-xl">
                              {inspectorTool.name}
                            </h3>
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
    </section>
  );
}

export default ToolDrawerCatalog;
